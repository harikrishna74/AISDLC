"""
Design Agent — AISDLC Pipeline
================================
Responsibilities
  1. Read `architecture/architecture.md`.
  2. Generate a detailed UI/UX design specification.
  3. Call the Stitch MCP to produce visual design artefacts.
  4. Write `designs/design_spec.md` and save Stitch outputs.
  5. Pass a design summary to the Implementation Agent.

Stitch MCP Integration
  Stitch is a Figma-compatible design-generation MCP.
  Set STITCH_MCP_ENDPOINT and STITCH_API_KEY in your environment.
  If Stitch is unavailable, the agent falls back to a detailed
  text-based design specification.
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

import requests

sys.path.insert(0, str(Path(__file__).parent.parent))

from agents.base_agent import BaseAgent
from config.settings import (
    ARCHITECTURE_FILE,
    DESIGN_FILE,
    DESIGNS_DIR,
    STITCH_API_KEY,
    STITCH_MCP_ENDPOINT,
)

# ─────────────────────────────────────────────────────────────────────────────
DESIGN_SPEC_PROMPT = """
You are the Design Agent in an AI-powered SDLC pipeline.

Given the system architecture document, produce a complete UI/UX design
specification in Markdown. Your output will be used by:
  (a) the Stitch MCP to generate visual mockups, and
  (b) the Implementation Agent to build the frontend.

Structure your document as follows:

# Design Specification: {system_name}

## Design Principles
3–5 guiding principles specific to this product (not generic UX platitudes).

## Brand & Visual Identity
- Color palette (primary, secondary, accent, background, text) — hex values
- Typography (display font, body font, code font) — with scale (h1–h6, body, caption)
- Iconography style
- Spacing system (base unit and scale)
- Border radius, shadow, motion tokens

## Information Architecture
Site map / screen hierarchy as a tree.

## Screen Specifications
For each major screen:
### Screen: <Name>
- **URL / Route**: 
- **Purpose**: 
- **Layout**: (describe grid, sections)
- **Key Components**: list UI components needed
- **States**: loading, empty, error, success
- **User Actions**: what the user can do

## Component Library
List of reusable components with props and variants.

## Interaction & Motion Design
Key animations and transitions.

## Accessibility Requirements
WCAG level target, specific considerations.

## Responsive Breakpoints
Table: Breakpoint | Min-width | Layout changes

## Stitch MCP Prompts
For each screen, provide a ready-to-use Stitch generation prompt:
```stitch
Screen: <name>
Style: <style description>
Components: <list>
Colors: <palette>
Layout: <description>
```

Respond with the Markdown document ONLY.
""".strip()

STITCH_SYSTEM = """
You are producing a compact Stitch MCP API payload.
Extract all Stitch prompts from the design spec and return JSON:
{
  "screens": [
    {
      "name": "<screen name>",
      "prompt": "<stitch prompt text>",
      "width": 1440,
      "height": 900
    }
  ]
}
Respond with JSON ONLY.
""".strip()


class DesignAgent(BaseAgent):
    name = "DesignAgent"
    emoji = "🎨"

    # ── Stitch MCP ────────────────────────────────────────────────────────────

    def _call_stitch(self, screen: dict) -> dict | None:
        """
        Call the Stitch MCP API for a single screen.
        Returns the response dict or None if unavailable.
        """
        if not STITCH_MCP_ENDPOINT:
            return None
        try:
            resp = requests.post(
                STITCH_MCP_ENDPOINT,
                headers={
                    "Authorization": f"Bearer {STITCH_API_KEY}",
                    "Content-Type": "application/json",
                },
                json={
                    "prompt": screen["prompt"],
                    "width": screen.get("width", 1440),
                    "height": screen.get("height", 900),
                },
                timeout=60,
            )
            resp.raise_for_status()
            return resp.json()
        except Exception as exc:
            self.log.warning("Stitch MCP call failed for '%s': %s", screen["name"], exc)
            return None

    def _generate_stitch_designs(self, design_spec_md: str) -> list[dict]:
        """
        Parse design spec for Stitch prompts and call the MCP for each screen.
        Returns list of {name, stitch_result} dicts.
        """
        self.log.info("Extracting Stitch prompts from design spec…")
        payload = self.ask_claude_json(
            STITCH_SYSTEM,
            "Design spec:\n\n" + design_spec_md,
        )
        screens = payload.get("screens", [])
        results = []
        for screen in screens:
            self.log.info("Generating Stitch design for screen: %s", screen["name"])
            result = self._call_stitch(screen)
            results.append({"name": screen["name"], "prompt": screen["prompt"], "stitch_result": result})
            if result:
                # Save individual screen output
                out_path = DESIGNS_DIR / f"{screen['name'].lower().replace(' ', '_')}.json"
                self.write_file(out_path, json.dumps(result, indent=2))
                self.log.info("  ✓ Saved → %s", out_path)
            else:
                self.log.info("  ⚠ Stitch unavailable — prompt saved for manual use")
        return results

    # ── Main ──────────────────────────────────────────────────────────────────

    def run(self, context: dict) -> dict:
        self.banner("Creating UI/UX design specification")

        architecture_md = context.get("architecture_md") or self.read_file(
            ARCHITECTURE_FILE
        )
        if not architecture_md:
            raise FileNotFoundError(
                f"architecture.md not found at {ARCHITECTURE_FILE}. "
                "Run ArchitectureAgent first."
            )

        # 1. Generate design spec
        design_spec_md = self.ask_claude(
            DESIGN_SPEC_PROMPT,
            "Architecture document:\n\n" + architecture_md,
        )
        self.write_file(DESIGN_FILE, design_spec_md)
        self.log.info("design_spec.md written → %s", DESIGN_FILE)

        # 2. Stitch MCP calls (per-screen visual generation)
        stitch_results = []
        if STITCH_MCP_ENDPOINT:
            stitch_results = self._generate_stitch_designs(design_spec_md)
            self.log.info(
                "Stitch generated %d screens (%d successful).",
                len(stitch_results),
                sum(1 for r in stitch_results if r["stitch_result"]),
            )
        else:
            self.log.warning(
                "STITCH_MCP_ENDPOINT not configured — skipping visual generation. "
                "Set the env var to enable Stitch."
            )

        # 3. Compact summary for Implementation Agent
        summary = self.ask_claude(
            "You are a concise technical writer.",
            "Summarise this design spec in ≤ 200 words for a developer. "
            "Emphasise component names, layout, and color tokens.\n\n" + design_spec_md,
        )

        context["design_spec_md"] = design_spec_md
        context["design_summary"] = summary
        context["stitch_results"] = stitch_results
        context["design_file"] = str(DESIGN_FILE)

        self.log.info("Design summary: %s…", summary[:120].replace("\n", " "))
        return context


if __name__ == "__main__":
    from agents.architecture_agent import ArchitectureAgent
    from agents.main_agent import MainAgent
    from agents.requirements_agent import RequirementsAgent

    ctx = MainAgent().run({"mock": True})
    ctx = RequirementsAgent().run(ctx)
    ctx = ArchitectureAgent().run(ctx)
    ctx = DesignAgent().run(ctx)
    print(ctx["design_spec_md"][:3000])
