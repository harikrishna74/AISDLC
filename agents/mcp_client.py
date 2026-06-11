"""
MCP Client — the single gateway every AISDLC agent uses to talk to external
systems (Azure Boards, Stitch, Git, draw.io) **through MCP servers** instead of
calling their REST APIs directly.

Why this exists
---------------
Previously each agent hand-rolled `requests` calls against Azure DevOps and
Stitch HTTP endpoints (PATs, bearer tokens, URL building, pagination…). That
logic now lives in the configured MCP servers. Agents just call:

    from agents.mcp_client import mcp
    work_item = mcp.call_tool("ado", "wit_get_work_item", {"id": 1042})

Server definitions are read from `.mcp.json` at the project root, so the same
servers the IDE/Claude uses are the ones the pipeline uses.

Transports supported
--------------------
  * stdio  — servers launched via a command (e.g. `npx @azure-devops/mcp …`)
  * http   — remote streamable-HTTP servers (e.g. Stitch, draw.io)

Each `call_tool` opens a fresh short-lived session, runs the tool, and tears the
session down. That keeps this helper safe to call from the synchronous agent
pipeline without managing a long-lived async event loop.
"""
from __future__ import annotations

import asyncio
import json
import logging
import os
from pathlib import Path
from typing import Any

from mcp import ClientSession, StdioServerParameters
from mcp.client.stdio import stdio_client
from mcp.client.streamable_http import streamablehttp_client

log = logging.getLogger("MCPClient")

# Project root = parent of the `agents/` directory.
_PROJECT_ROOT = Path(__file__).resolve().parent.parent
_DEFAULT_CONFIG = _PROJECT_ROOT / ".mcp.json"

# Placeholders that, if found in .mcp.json, are resolved from the environment.
_ENV_PLACEHOLDERS = {
    "YOUR_STITCH_API_KEY_HERE": "STITCH_API_KEY",
}


class MCPError(RuntimeError):
    """Raised when an MCP server is missing, unreachable, or a tool call fails."""


class MCPClient:
    """Synchronous facade over MCP servers defined in `.mcp.json`."""

    def __init__(self, config_path: Path | str | None = None) -> None:
        self.config_path = Path(config_path or _DEFAULT_CONFIG)
        self._servers: dict[str, dict] = self._load_servers()

    # ── Config loading ────────────────────────────────────────────────────────

    def _load_servers(self) -> dict[str, dict]:
        if not self.config_path.exists():
            log.warning("No .mcp.json found at %s — MCP calls will fail.", self.config_path)
            return {}
        data = json.loads(self.config_path.read_text(encoding="utf-8"))
        return data.get("mcpServers", {})

    def has_server(self, server: str) -> bool:
        return server in self._servers

    def _resolve_env(self, value: str) -> str:
        """Replace known placeholders in config values with env-var contents."""
        for placeholder, env_var in _ENV_PLACEHOLDERS.items():
            if placeholder in value:
                value = value.replace(placeholder, os.getenv(env_var, ""))
        return value

    # ── Public API ────────────────────────────────────────────────────────────

    def call_tool(self, server: str, tool: str, arguments: dict | None = None) -> Any:
        """
        Call `tool` on the named MCP `server` with `arguments`.

        Returns the tool's result already unwrapped: JSON content is parsed into
        Python objects, plain text is returned as a string, and a single result
        is unwrapped from its list. Raises `MCPError` on any failure.
        """
        if server not in self._servers:
            raise MCPError(
                f"MCP server '{server}' is not defined in {self.config_path.name}. "
                f"Available: {', '.join(self._servers) or 'none'}"
            )
        return asyncio.run(self._call_tool_async(server, tool, arguments or {}))

    def list_tools(self, server: str) -> list[str]:
        """Return the names of the tools the named server exposes."""
        if server not in self._servers:
            raise MCPError(f"MCP server '{server}' is not defined.")
        return asyncio.run(self._list_tools_async(server))

    # ── Async machinery ───────────────────────────────────────────────────────

    async def _open_session(self, server: str):
        """Async context manager yielding an initialized ClientSession."""
        cfg = self._servers[server]
        transport = cfg.get("type", "stdio" if "command" in cfg else "http")

        if "command" in cfg and transport not in ("http", "sse"):
            params = StdioServerParameters(
                command=cfg["command"],
                args=cfg.get("args", []),
                # Inherit the agent's environment (Azure CLI creds, PATs, etc.)
                env={**os.environ, **cfg.get("env", {})},
            )
            return _StdioSessionCtx(params)

        url = self._resolve_env(cfg["url"])
        headers = {k: self._resolve_env(v) for k, v in cfg.get("headers", {}).items()}
        return _HttpSessionCtx(url, headers)

    async def _call_tool_async(self, server: str, tool: str, arguments: dict) -> Any:
        ctx = await self._open_session(server)
        try:
            async with ctx as session:
                result = await session.call_tool(tool, arguments)
        except Exception as exc:  # noqa: BLE001 — surface a uniform error type
            raise MCPError(f"MCP '{server}.{tool}' failed: {exc}") from exc

        if getattr(result, "isError", False):
            raise MCPError(f"MCP '{server}.{tool}' returned an error: {self._render(result)}")
        return self._unwrap(result)

    async def _list_tools_async(self, server: str) -> list[str]:
        ctx = await self._open_session(server)
        async with ctx as session:
            tools = await session.list_tools()
        return [t.name for t in tools.tools]

    # ── Result handling ───────────────────────────────────────────────────────

    @staticmethod
    def _render(result: Any) -> str:
        parts = []
        for block in getattr(result, "content", []) or []:
            parts.append(getattr(block, "text", str(block)))
        return "\n".join(parts)

    @classmethod
    def _unwrap(cls, result: Any) -> Any:
        """Turn a CallToolResult into plain Python (parse JSON where possible)."""
        # Prefer structured content when the server provides it.
        structured = getattr(result, "structuredContent", None)
        if structured:
            return structured

        parsed: list[Any] = []
        for block in getattr(result, "content", []) or []:
            text = getattr(block, "text", None)
            if text is None:
                continue
            try:
                parsed.append(json.loads(text))
            except (json.JSONDecodeError, TypeError):
                parsed.append(text)

        if not parsed:
            return None
        return parsed[0] if len(parsed) == 1 else parsed


class _StdioSessionCtx:
    """Async-with helper that wires stdio_client → ClientSession."""

    def __init__(self, params: StdioServerParameters) -> None:
        self._params = params

    async def __aenter__(self) -> ClientSession:
        self._transport = stdio_client(self._params)
        read, write = await self._transport.__aenter__()
        self._session = ClientSession(read, write)
        await self._session.__aenter__()
        await self._session.initialize()
        return self._session

    async def __aexit__(self, *exc) -> None:
        await self._session.__aexit__(*exc)
        await self._transport.__aexit__(*exc)


class _HttpSessionCtx:
    """Async-with helper that wires streamablehttp_client → ClientSession."""

    def __init__(self, url: str, headers: dict[str, str]) -> None:
        self._url = url
        self._headers = headers

    async def __aenter__(self) -> ClientSession:
        self._transport = streamablehttp_client(self._url, headers=self._headers or None)
        read, write, _ = await self._transport.__aenter__()
        self._session = ClientSession(read, write)
        await self._session.__aenter__()
        await self._session.initialize()
        return self._session

    async def __aexit__(self, *exc) -> None:
        await self._session.__aexit__(*exc)
        await self._transport.__aexit__(*exc)


# Shared singleton — import this everywhere.
mcp = MCPClient()
