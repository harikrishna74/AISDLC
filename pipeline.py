"""
AISDLC Pipeline Runner
=======================
Runs the full AI-powered SDLC pipeline end-to-end:

  Main Agent → Requirements Agent → Architecture Agent
  → Design Agent → Implementation Agent → Testing Agent

Usage
-----
  # Full pipeline with mock ticket (no Azure/Stitch needed):
  python pipeline.py --mock

  # Full pipeline with a real Azure Boards ticket:
  python pipeline.py --ticket 1042

  # Run only up to a specific stage:
  python pipeline.py --mock --stop-after architecture

  # Skip code deployment (generate artefacts only):
  python pipeline.py --mock --no-deploy

External systems are accessed through MCP servers declared in .mcp.json
(Azure Boards → `ado`, Stitch → `stitch`, Git → `git`, draw.io → `draw-io`),
not via direct REST API calls.

Environment variables for a full run:
  ANTHROPIC_API_KEY   (always required)
  AZURE_PROJECT       (optional — scopes the `ado` MCP work-item queries)
  STITCH_API_KEY      (optional — auth for the `stitch` MCP server)
  GIT_AUTOCOMMIT      (optional — set true to commit generated code via git MCP)
Azure DevOps auth is handled by the `ado` MCP server (Azure CLI login),
so no PAT is needed here.
"""
from __future__ import annotations

import argparse
import json
import logging
import sys
import time
from pathlib import Path

# Allow imports from project root when run directly
sys.path.insert(0, str(Path(__file__).parent.parent))

from agents.main_agent import MainAgent
from agents.requirements_agent import RequirementsAgent
from agents.architecture_agent import ArchitectureAgent
from agents.design_agent import DesignAgent
from agents.implementation_agent import ImplementationAgent
from agents.testing_agent import TestingAgent

log = logging.getLogger("Pipeline")

STAGE_ORDER = [
    "main",
    "requirements",
    "architecture",
    "design",
    "implementation",
    "testing",
]


def run_pipeline(
    work_item_id: int | None = None,
    mock: bool = True,
    stop_after: str | None = None,
    deploy: bool = True,
) -> dict:
    context: dict = {}

    if mock:
        context["mock"] = True
        if work_item_id:
            context["work_item_id"] = work_item_id
    else:
        if not work_item_id:
            raise ValueError("Provide --ticket <id> for a real Azure Boards run.")
        context["work_item_id"] = work_item_id

    stages = [
        ("main",           MainAgent()),
        ("requirements",   RequirementsAgent()),
        ("architecture",   ArchitectureAgent()),
        ("design",         DesignAgent()),
        ("implementation", ImplementationAgent() if deploy else None),
        ("testing",        TestingAgent()         if deploy else None),
    ]

    pipeline_start = time.perf_counter()

    for stage_name, agent in stages:
        if agent is None:
            log.info("Skipping stage: %s (--no-deploy)", stage_name)
            continue

        stage_start = time.perf_counter()
        log.info("")
        log.info("▶ Starting stage: %s", stage_name.upper())

        try:
            context = agent.run(context)
        except Exception as exc:
            log.error("Stage '%s' failed: %s", stage_name, exc)
            context["pipeline_error"] = {"stage": stage_name, "error": str(exc)}
            break

        elapsed = time.perf_counter() - stage_start
        log.info("✓ Stage '%s' completed in %.1f s", stage_name, elapsed)

        if stop_after and stage_name == stop_after:
            log.info("Stopping after stage '%s' as requested.", stop_after)
            break

    total = time.perf_counter() - pipeline_start
    log.info("")
    log.info("=" * 60)
    log.info("  AISDLC Pipeline finished in %.1f s", total)
    log.info("  Status: %s", context.get("pipeline_status", "INCOMPLETE"))
    if "server_url" in context:
        log.info("  App URL: %s", context["server_url"])
    if "test_report_file" in context:
        log.info("  Test report: %s", context["test_report_file"])
    log.info("=" * 60)

    return context


def main() -> None:
    parser = argparse.ArgumentParser(
        description="AISDLC Pipeline — AI-powered Software Development Life Cycle"
    )
    group = parser.add_mutually_exclusive_group()
    group.add_argument("--mock", action="store_true", default=True,
                       help="Use a built-in mock Azure Boards ticket (default)")
    group.add_argument("--ticket", type=int, metavar="WORK_ITEM_ID",
                       help="Azure Boards work item ID to fetch")
    parser.add_argument("--stop-after", choices=STAGE_ORDER, metavar="STAGE",
                        help="Stop pipeline after this stage")
    parser.add_argument("--no-deploy", action="store_true",
                        help="Generate artefacts only; skip code generation and server start")
    parser.add_argument("--output-context", metavar="PATH",
                        help="Write final context dict to a JSON file")

    args = parser.parse_args()

    ctx = run_pipeline(
        work_item_id=args.ticket,
        mock=(args.ticket is None),
        stop_after=args.stop_after,
        deploy=not args.no_deploy,
    )

    if args.output_context:
        # Serialize safely (some values aren't JSON-serialisable)
        safe = {
            k: v for k, v in ctx.items()
            if isinstance(v, (str, int, float, bool, list, dict, type(None)))
        }
        Path(args.output_context).write_text(
            json.dumps(safe, indent=2), encoding="utf-8"
        )
        log.info("Context written → %s", args.output_context)


if __name__ == "__main__":
    logging.basicConfig(
        level=logging.INFO,
        format="%(asctime)s  [%(name)-22s]  %(levelname)s  %(message)s",
        datefmt="%H:%M:%S",
    )
    main()
