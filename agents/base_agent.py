"""
Base Agent — shared foundation for all AISDLC agents.
Every agent inherits from this class and gets:
  - A configured Anthropic client
  - Structured logging
  - A standard .run() interface
  - File read/write helpers
"""
from __future__ import annotations

import json
import logging
import textwrap
from abc import ABC, abstractmethod
from datetime import datetime
from pathlib import Path

import anthropic

from agents.mcp_client import mcp
from config.settings import ANTHROPIC_API_KEY, CLAUDE_MODEL, MAX_TOKENS

# ─── Logger setup ─────────────────────────────────────────────────────────────
logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s  [%(name)s]  %(levelname)s  %(message)s",
    datefmt="%H:%M:%S",
)


class BaseAgent(ABC):
    """Abstract base for every AISDLC agent."""

    # Subclasses set these
    name: str = "BaseAgent"
    emoji: str = "🤖"

    def __init__(self) -> None:
        self.log = logging.getLogger(self.name)
        self.client = anthropic.Anthropic(api_key=ANTHROPIC_API_KEY)
        self.model = CLAUDE_MODEL
        self.max_tokens = MAX_TOKENS
        # Shared MCP gateway — agents reach Azure Boards, Stitch, Git and
        # draw.io through MCP servers (see agents/mcp_client.py) rather than
        # calling those REST APIs directly.
        self.mcp = mcp

    # ── Core interface ────────────────────────────────────────────────────────

    @abstractmethod
    def run(self, context: dict) -> dict:
        """
        Execute the agent's job.

        Parameters
        ----------
        context : dict
            Data handed to this agent from the previous step in the pipeline.

        Returns
        -------
        dict
            Updated context to pass to the next agent.
        """

    # ── Claude helpers ────────────────────────────────────────────────────────

    def ask_claude(
        self,
        system_prompt: str,
        user_message: str,
        *,
        temperature: float = 0.3,
    ) -> str:
        """Send a single-turn message to Claude and return the text response."""
        self.log.info("Calling Claude…")
        response = self.client.messages.create(
            model=self.model,
            max_tokens=self.max_tokens,
            system=system_prompt,
            messages=[{"role": "user", "content": user_message}],
        )
        text = "".join(
            block.text for block in response.content if block.type == "text"
        )
        self.log.info("Claude responded (%d chars).", len(text))
        return text

    def ask_claude_json(
        self,
        system_prompt: str,
        user_message: str,
    ) -> dict | list:
        """Ask Claude to return JSON and parse it automatically."""
        raw = self.ask_claude(
            system_prompt + "\n\nRespond ONLY with valid JSON — no markdown fences.",
            user_message,
        )
        try:
            return json.loads(raw)
        except json.JSONDecodeError:
            # Strip accidental fences and retry
            cleaned = raw.strip().removeprefix("```json").removeprefix("```").removesuffix("```").strip()
            return json.loads(cleaned)

    # ── File helpers ──────────────────────────────────────────────────────────

    @staticmethod
    def read_file(path: Path | str) -> str:
        p = Path(path)
        if not p.exists():
            return ""
        return p.read_text(encoding="utf-8")

    @staticmethod
    def write_file(path: Path | str, content: str) -> None:
        p = Path(path)
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_text(content, encoding="utf-8")

    # ── Logging helpers ───────────────────────────────────────────────────────

    def banner(self, message: str) -> None:
        width = 70
        self.log.info("")
        self.log.info("=" * width)
        self.log.info("  %s %s  %s", self.emoji, self.name.upper(), self.emoji)
        self.log.info("  %s", message)
        self.log.info("=" * width)

    @staticmethod
    def timestamp() -> str:
        return datetime.now().strftime("%Y-%m-%d %H:%M:%S")
