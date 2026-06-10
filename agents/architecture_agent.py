"""
Architecture Agent — AISDLC Pipeline
======================================
Responsibilities
  1. Read requirements.md produced by the Requirements Agent.
  2. Design the high-level and low-level architecture.
  3. Document all Architecture Decision Records (ADRs).
  4. Write `architecture/architecture.md`.
  5. Pass an architecture summary to the Design Agent.
"""
from __future__ import annotations

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent.parent))

from agents.base_agent import BaseAgent
from config.settings import ARCHITECTURE_FILE, REQUIREMENTS_FILE

# ─────────────────────────────────────────────────────────────────────────────
SYSTEM_PROMPT = """
You are the Architecture Agent in an AI-powered SDLC pipeline.

Given a requirements document, produce a thorough architectural specification
in Markdown. Follow this exact structure:

# Architecture: {system_name}

## Architecture Overview
One paragraph: the chosen architectural style (microservices, monolith,
event-driven, etc.) and the core rationale.

## System Context Diagram (Text)
ASCII/text diagram showing the system and its external actors/systems.

## Component Architecture
Sub-sections per major component:
### Component: <Name>
- **Purpose**: what it does
- **Technology**: chosen tech and why
- **Interfaces**: APIs / events it exposes
- **Dependencies**: other components it calls

## Data Architecture
- Data models (entity list with key fields)
- Storage decisions (DB type, why)
- Data flow narrative

## API Design
List of key API endpoints with method, path, request/response shape.

## Infrastructure & Deployment
- Hosting target (localhost, cloud, container)
- CI/CD approach
- Environment config strategy

## Security Architecture
- Auth/authz approach
- Data sensitivity and protection measures

## Architecture Decision Records (ADRs)
For each significant decision:
### ADR-001: <Short title>
- **Status**: Proposed | Accepted | Deprecated
- **Context**: why a decision was needed
- **Decision**: what was decided
- **Consequences**: trade-offs accepted

## Technology Stack Summary
Table: Layer | Technology | Version | Reason

## Non-Functional Considerations
How the architecture addresses performance, scalability, maintainability,
observability.

## Open Architecture Questions
Unresolved items that need team input.

Respond with the Markdown document ONLY.
""".strip()


class ArchitectureAgent(BaseAgent):
    name = "ArchitectureAgent"
    emoji = "🏗️"

    def run(self, context: dict) -> dict:
        self.banner("Designing system architecture")

        # Prefer in-memory copy; fall back to reading file from disk
        requirements_md = context.get("requirements_md") or self.read_file(
            REQUIREMENTS_FILE
        )
        if not requirements_md:
            raise FileNotFoundError(
                f"requirements.md not found at {REQUIREMENTS_FILE}. "
                "Run RequirementsAgent first."
            )

        user_msg = (
            "Here is the requirements document:\n\n"
            + requirements_md
            + "\n\nPlease produce the full architecture.md document."
        )

        architecture_md = self.ask_claude(SYSTEM_PROMPT, user_msg)

        # Persist
        self.write_file(ARCHITECTURE_FILE, architecture_md)
        self.log.info("architecture.md written → %s", ARCHITECTURE_FILE)

        # Compact summary for Design Agent
        summary_prompt = (
            "Summarise the following architecture document in ≤ 250 words, "
            "focusing on component boundaries, tech choices, and key APIs. "
            "Plain text only.\n\n" + architecture_md
        )
        summary = self.ask_claude(
            "You are a concise technical writer.", summary_prompt
        )

        context["architecture_md"] = architecture_md
        context["architecture_summary"] = summary
        context["architecture_file"] = str(ARCHITECTURE_FILE)

        self.log.info(
            "Architecture summary: %s…", summary[:120].replace("\n", " ")
        )
        return context


if __name__ == "__main__":
    from agents.main_agent import MainAgent
    from agents.requirements_agent import RequirementsAgent

    ctx = MainAgent().run({"mock": True})
    ctx = RequirementsAgent().run(ctx)
    ctx = ArchitectureAgent().run(ctx)
    print(ctx["architecture_md"][:3000])
