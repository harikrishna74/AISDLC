"""
Implementation Agent — AISDLC Pipeline
========================================
Responsibilities
  1. Read requirements.md, architecture.md, and design_spec.md.
  2. Generate complete, runnable application code.
  3. Write the code into the `app/` folder.
  4. Start a local dev server at http://127.0.0.1:8000.
  5. Hand the running app URL over to the Testing Agent.

Code generation strategy
  - Claude generates each file in sequence: backend → frontend → config.
  - Files are written to disk immediately after generation.
  - A subprocess starts the local server.
"""
from __future__ import annotations

import json
import os
import re
import signal
import subprocess
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent.parent))

from agents.base_agent import BaseAgent
from agents.mcp_client import MCPError
from config.settings import (
    APP_DIR,
    ARCHITECTURE_FILE,
    BASE_DIR,
    DESIGN_FILE,
    GIT_AUTOCOMMIT,
    GIT_MCP_SERVER,
    LOCAL_HOST,
    LOCAL_PORT,
    REQUIREMENTS_FILE,
)

# ─────────────────────────────────────────────────────────────────────────────
PLANNER_PROMPT = """
You are the Implementation Agent planner in an AI-powered SDLC pipeline.

Given requirements, architecture, and design specs, produce a file manifest
for the application. Respond ONLY with JSON:

{
  "tech_stack": {
    "backend": "<framework>",
    "frontend": "<framework or vanilla>",
    "build_tool": "<tool or none>"
  },
  "files": [
    {
      "path": "<relative path from app/>",
      "description": "<what this file does>",
      "generate_prompt": "<detailed prompt for Claude to generate this file>"
    }
  ],
  "start_command": "<shell command to start the dev server from app/ dir>",
  "health_check_url": "http://127.0.0.1:8000/"
}
""".strip()

FILE_GEN_PROMPT = """
You are an expert software engineer implementing a file as part of an
AI-powered SDLC pipeline.

Generate the COMPLETE, RUNNABLE content for this file.
Rules:
  - No placeholders, no TODOs, no pseudo-code.
  - Use modern, idiomatic code for the chosen stack.
  - Include all imports and dependencies.
  - For HTML/CSS/JS files, inline everything in one file unless told otherwise.
  - Comments only where they add real value.
  - Respond with the raw file content ONLY — no markdown fences, no explanation.
""".strip()


class ImplementationAgent(BaseAgent):
    name = "ImplementationAgent"
    emoji = "⚙️"

    _server_process: subprocess.Popen | None = None

    # ── Planning ──────────────────────────────────────────────────────────────

    def _plan(self, requirements_md: str, architecture_md: str, design_spec_md: str) -> dict:
        self.log.info("Planning file manifest…")
        context_block = (
            "=== REQUIREMENTS ===\n"
            + requirements_md[:4000]
            + "\n\n=== ARCHITECTURE ===\n"
            + architecture_md[:4000]
            + "\n\n=== DESIGN SPEC ===\n"
            + design_spec_md[:4000]
        )
        return self.ask_claude_json(PLANNER_PROMPT, context_block)

    # ── Code generation ───────────────────────────────────────────────────────

    def _generate_file(self, file_spec: dict, context_block: str) -> str:
        user_msg = (
            f"File to generate: {file_spec['path']}\n"
            f"Description: {file_spec['description']}\n\n"
            f"Detailed instructions:\n{file_spec['generate_prompt']}\n\n"
            "Project context (requirements + architecture + design):\n"
            + context_block
        )
        return self.ask_claude(FILE_GEN_PROMPT, user_msg)

    def _write_all_files(self, plan: dict, context_block: str) -> list[Path]:
        written: list[Path] = []
        for file_spec in plan["files"]:
            rel_path = file_spec["path"].lstrip("/")
            abs_path = APP_DIR / rel_path
            self.log.info("Generating %s …", rel_path)
            content = self._generate_file(file_spec, context_block)
            self.write_file(abs_path, content)
            self.log.info("  ✓ Written (%d chars)", len(content))
            written.append(abs_path)
        return written

    # ── Server management ─────────────────────────────────────────────────────

    def _start_server(self, start_command: str) -> subprocess.Popen:
        self.log.info("Starting dev server: %s", start_command)
        proc = subprocess.Popen(
            start_command,
            shell=True,
            cwd=str(APP_DIR),
            stdout=subprocess.PIPE,
            stderr=subprocess.STDOUT,
            preexec_fn=os.setsid,
        )
        # Give the server a moment to boot
        time.sleep(3)
        if proc.poll() is not None:
            out = proc.stdout.read().decode() if proc.stdout else ""
            raise RuntimeError(
                f"Dev server exited immediately.\nOutput:\n{out}"
            )
        self.log.info("Dev server running (PID %s)", proc.pid)
        ImplementationAgent._server_process = proc
        return proc

    @staticmethod
    def stop_server() -> None:
        proc = ImplementationAgent._server_process
        if proc:
            os.killpg(os.getpgid(proc.pid), signal.SIGTERM)
            ImplementationAgent._server_process = None

    # ── Dependency installation ───────────────────────────────────────────────

    def _install_deps(self, plan: dict) -> None:
        tech = plan.get("tech_stack", {})
        backend = tech.get("backend", "").lower()
        if "flask" in backend or "fastapi" in backend or "django" in backend:
            reqs_path = APP_DIR / "requirements.txt"
            if reqs_path.exists():
                self.log.info("Installing Python dependencies…")
                subprocess.run(
                    [sys.executable, "-m", "pip", "install", "-r", str(reqs_path),
                     "--break-system-packages", "-q"],
                    check=True,
                )
        if (APP_DIR / "package.json").exists():
            self.log.info("Installing npm dependencies…")
            subprocess.run(["npm", "install", "--prefix", str(APP_DIR), "--silent"], check=True)

    # ── Version control (via the `git` MCP server) ────────────────────────────

    def _git_commit(self, written: list[Path]) -> str | None:
        """
        Stage and commit the generated files through the `git` MCP server.
        Opt-in via GIT_AUTOCOMMIT. Returns a short status string or None.
        """
        if not written:
            return None
        if not self.mcp.has_server(GIT_MCP_SERVER):
            self.log.warning(
                "git MCP server '%s' not in .mcp.json — skipping commit.", GIT_MCP_SERVER
            )
            return None

        repo_path = str(BASE_DIR)
        # Paths relative to the repo root, as git expects.
        rel_files = [str(p.relative_to(BASE_DIR)) for p in written]
        try:
            self.mcp.call_tool(
                GIT_MCP_SERVER, "git_add", {"repo_path": repo_path, "files": rel_files}
            )
            self.mcp.call_tool(
                GIT_MCP_SERVER,
                "git_commit",
                {
                    "repo_path": repo_path,
                    "message": f"AISDLC: generate application code ({len(rel_files)} files)",
                },
            )
        except MCPError as exc:
            self.log.warning("git MCP commit failed: %s", exc)
            return None

        self.log.info("Committed %d generated files via git MCP.", len(rel_files))
        return f"committed {len(rel_files)} files"

    # ── Main ──────────────────────────────────────────────────────────────────

    def run(self, context: dict) -> dict:
        self.banner("Generating application code & starting local server")

        requirements_md = context.get("requirements_md") or self.read_file(REQUIREMENTS_FILE)
        architecture_md = context.get("architecture_md") or self.read_file(ARCHITECTURE_FILE)
        design_spec_md = context.get("design_spec_md") or self.read_file(DESIGN_FILE)

        for label, doc in [
            ("requirements.md", requirements_md),
            ("architecture.md", architecture_md),
            ("design_spec.md", design_spec_md),
        ]:
            if not doc:
                raise FileNotFoundError(f"{label} is missing. Run prior agents first.")

        context_block = (
            "=== REQUIREMENTS ===\n" + requirements_md[:3000]
            + "\n\n=== ARCHITECTURE ===\n" + architecture_md[:3000]
            + "\n\n=== DESIGN SPEC ===\n" + design_spec_md[:3000]
        )

        # 1. Plan
        plan = self._plan(requirements_md, architecture_md, design_spec_md)
        self.log.info(
            "Plan: %d files, stack=%s, start_command=%s",
            len(plan.get("files", [])),
            plan.get("tech_stack"),
            plan.get("start_command"),
        )
        plan_path = APP_DIR / "_aisdlc_plan.json"
        self.write_file(plan_path, json.dumps(plan, indent=2))

        # 2. Generate code
        written = self._write_all_files(plan, context_block)

        # 2b. Commit generated code through the git MCP server (opt-in).
        git_status = None
        if GIT_AUTOCOMMIT:
            git_status = self._git_commit(written)

        # 3. Install dependencies
        try:
            self._install_deps(plan)
        except Exception as exc:
            self.log.warning("Dependency installation failed: %s", exc)

        # 4. Start server
        try:
            proc = self._start_server(plan.get("start_command", f"python -m http.server {LOCAL_PORT}"))
            server_url = plan.get("health_check_url", f"http://{LOCAL_HOST}:{LOCAL_PORT}/")
        except Exception as exc:
            self.log.error("Could not start server: %s", exc)
            server_url = f"http://{LOCAL_HOST}:{LOCAL_PORT}/"
            proc = None

        self.log.info("✅ Application available at %s", server_url)

        context["app_dir"] = str(APP_DIR)
        context["implementation_plan"] = plan
        context["generated_files"] = [str(p) for p in written]
        context["git_commit"] = git_status
        context["server_url"] = server_url
        context["server_process"] = proc

        return context


if __name__ == "__main__":
    from agents.architecture_agent import ArchitectureAgent
    from agents.design_agent import DesignAgent
    from agents.main_agent import MainAgent
    from agents.requirements_agent import RequirementsAgent

    ctx = MainAgent().run({"mock": True})
    ctx = RequirementsAgent().run(ctx)
    ctx = ArchitectureAgent().run(ctx)
    ctx = DesignAgent().run(ctx)
    ctx = ImplementationAgent().run(ctx)
    print("Server running at:", ctx["server_url"])
