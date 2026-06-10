"""
Requirements Agent — AISDLC Pipeline
======================================
Responsibilities
  1. Receive the ticket analysis from the Main Agent.
  2. Deep-dive into functional requirements, non-functional requirements,
     user stories, edge cases, and constraints.
  3. Write a well-structured `requirements.md` in the outputs folder.
  4. Pass the requirements summary forward to the Architecture Agent.
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent.parent))

from agents.base_agent import BaseAgent
from config.settings import REQUIREMENTS_FILE

# ─────────────────────────────────────────────────────────────────────────────
SYSTEM_PROMPT = """
You are the Requirements Agent in an AI-powered SDLC pipeline.

Given a structured ticket analysis from the Main Agent, your job is to
produce a detailed, implementation-ready requirements document in Markdown.

The document MUST include these sections exactly:

# Requirements: {ticket_title}

## Overview
One paragraph: what are we building and why.

## Stakeholders
Bullet list of roles/people and their primary concern.

## Functional Requirements
Numbered list of precise, testable functional requirements (FR-001, FR-002 …).

## Non-Functional Requirements
Numbered list (NFR-001, NFR-002 …): performance, security, scalability,
accessibility, browser support, etc.

## User Stories
Format: As a <role>, I want to <action>, so that <benefit>.
Group by epic if applicable.

## Acceptance Criteria
Map each AC to the relevant FR/NFR. Use a checklist (- [ ] …).

## Constraints & Assumptions
Bullet list of known constraints (tech stack, timeline, infra) and
assumptions made in the absence of information.

## Open Questions / Risks
Bullet list of unresolved ambiguities that need stakeholder clarification.

## Glossary
Short definitions for domain-specific terms.

Keep language precise and avoid jargon. Every requirement must be
independently verifiable. Respond with the Markdown document ONLY.
""".strip()


class RequirementsAgent(BaseAgent):
    name = "RequirementsAgent"
    emoji = "📋"

    def _build_prompt(self, ticket_analysis: dict) -> str:
        return (
            "Here is the ticket analysis from the Main Agent.\n\n"
            f"```json\n{json.dumps(ticket_analysis, indent=2)}\n```\n\n"
            "Please produce the full requirements.md document."
        )

    def run(self, context: dict) -> dict:
        self.banner("Generating requirements document")

        analysis = context.get("ticket_analysis")
        if not analysis:
            raise ValueError("No 'ticket_analysis' in context. Run MainAgent first.")

        prompt = self._build_prompt(analysis)
        requirements_md = self.ask_claude(SYSTEM_PROMPT, prompt)

        # Persist to disk
        self.write_file(REQUIREMENTS_FILE, requirements_md)
        self.log.info("requirements.md written → %s", REQUIREMENTS_FILE)

        # Extract a brief summary for downstream agents
        summary_prompt = (
            "Summarise the following requirements document in ≤ 200 words, "
            "focusing on the most important FRs and NFRs. "
            "Respond with plain text only.\n\n" + requirements_md
        )
        summary = self.ask_claude(
            "You are a concise technical writer.", summary_prompt
        )

        context["requirements_md"] = requirements_md
        context["requirements_summary"] = summary
        context["requirements_file"] = str(REQUIREMENTS_FILE)

        self.log.info("Requirements summary: %s…", summary[:120].replace("\n", " "))
        return context


if __name__ == "__main__":
    # Quick test with a mock ticket
    from agents.main_agent import MainAgent

    ctx = MainAgent().run({"mock": True})
    ctx = RequirementsAgent().run(ctx)
    print(ctx["requirements_md"][:2000])
