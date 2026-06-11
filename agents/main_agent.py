"""
Main Agent — AISDLC Pipeline Orchestrator
==========================================
Responsibilities
  1. Fetch a work item (ticket) from Azure DevOps Boards.
  2. Perform an initial high-level analysis of the ticket.
  3. Package the raw ticket data + analysis and hand off to
     the Requirements Agent.

Azure Boards access
  Tickets are fetched through the `ado` MCP server (declared in .mcp.json),
  NOT via the Azure DevOps REST API. Authentication is handled by the MCP
  server itself (Azure CLI login). The only configuration this agent needs is
  the project name (AZURE_PROJECT), and even that is optional — the MCP server
  prompts for / infers a project when omitted.

Environment variables
  AZURE_PROJECT     e.g. MyProject   (optional — used to scope WIQL queries)
  ANTHROPIC_API_KEY
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

# Allow imports from project root when run directly
sys.path.insert(0, str(Path(__file__).parent.parent))

from agents.base_agent import BaseAgent
from config.settings import ADO_MCP_SERVER, AZURE_PROJECT

# ─────────────────────────────────────────────────────────────────────────────
SYSTEM_PROMPT = """
You are the Main Orchestrator Agent in an AI-powered Software Development
Life Cycle (AISDLC) pipeline.

Your role:
- Receive a raw Azure DevOps work item (ticket) in JSON form.
- Perform an initial analysis: extract the intent, acceptance criteria,
  stakeholders, priority, and any ambiguities.
- Produce a structured handoff summary for the Requirements Agent.

Output format (JSON):
{
  "ticket_id":          "<string>",
  "ticket_title":       "<string>",
  "ticket_type":        "Feature | Bug | Task | Epic",
  "priority":           "Critical | High | Medium | Low",
  "description_raw":    "<original description>",
  "intent":             "<one-sentence goal>",
  "acceptance_criteria": ["<criterion 1>", "..."],
  "stakeholders":       ["<name or role>"],
  "ambiguities":        ["<open question>"],
  "tags":               ["<tag>"],
  "analysis_notes":     "<free-form notes for the Requirements Agent>"
}
""".strip()


class MainAgent(BaseAgent):
    name = "MainAgent"
    emoji = "🎯"

    # ── Azure Boards helpers (via the `ado` MCP server) ───────────────────────

    def _ado_args(self, **extra) -> dict:
        """Build tool arguments, attaching the project only when configured."""
        args = dict(extra)
        if AZURE_PROJECT:
            args["project"] = AZURE_PROJECT
        return args

    def fetch_ticket(self, work_item_id: int) -> dict:
        """Fetch a single work item from Azure Boards via the `ado` MCP server."""
        self.log.info("Fetching Azure Boards ticket #%s via MCP …", work_item_id)
        result = self.mcp.call_tool(
            ADO_MCP_SERVER,
            "wit_get_work_item",
            self._ado_args(id=int(work_item_id), expand="all"),
        )
        return self._normalize_work_item(result)

    def fetch_tickets_by_query(self, wiql: str) -> list[dict]:
        """
        Run a WIQL query through the `ado` MCP server and return the matching
        work items (fully expanded).

        Example WIQL:
            SELECT [System.Id] FROM WorkItems
            WHERE [System.TeamProject] = 'MyProject'
            AND [System.State] = 'Active'
        """
        self.log.info("Running WIQL query via MCP …")
        result = self.mcp.call_tool(
            ADO_MCP_SERVER,
            "wit_query_by_wiql",
            self._ado_args(wiql=wiql),
        )
        ids = self._extract_ids(result)
        self.log.info("WIQL matched %d work item(s).", len(ids))
        return [self.fetch_ticket(wid) for wid in ids]

    @staticmethod
    def _normalize_work_item(result: object) -> dict:
        """Coerce an MCP work-item payload into the {id, fields} shape agents expect."""
        if isinstance(result, list):
            result = result[0] if result else {}
        if not isinstance(result, dict):
            raise ValueError(f"Unexpected work item payload from MCP: {result!r}")
        # ado MCP already returns {id, fields, ...}; pass through unchanged.
        return result

    @staticmethod
    def _extract_ids(result: object) -> list[int]:
        """Pull work-item IDs out of a WIQL MCP response (shape varies slightly)."""
        if isinstance(result, dict):
            rows = result.get("workItems") or result.get("workitems") or []
        elif isinstance(result, list):
            rows = result
        else:
            rows = []
        ids: list[int] = []
        for row in rows:
            if isinstance(row, dict) and "id" in row:
                ids.append(int(row["id"]))
            elif isinstance(row, int):
                ids.append(row)
        return ids

    # ── Simulate a ticket (used when Azure is not configured) ─────────────────

    @staticmethod
    def mock_ticket(work_item_id: int = 1001) -> dict:
        """Return a realistic fake ticket for local testing."""
        return {
            "id": work_item_id,
            "fields": {
                "System.Title": "Build AI-powered SDLC Dashboard",
                "System.Description": (
                    "Create a web application that integrates AI agents "
                    "into every phase of the software development lifecycle. "
                    "The dashboard should show pipeline status, agent outputs, "
                    "and allow stakeholders to approve/reject each stage. "
                    "Must support Azure DevOps integration and be deployable "
                    "on localhost for demos."
                ),
                "System.WorkItemType": "Feature",
                "Microsoft.VSTS.Common.Priority": 1,
                "System.AssignedTo": {"displayName": "Hari Bheemavarapu"},
                "System.Tags": "AI; SDLC; Dashboard; Azure",
                "Microsoft.VSTS.Common.AcceptanceCriteria": (
                    "- Dashboard loads in < 2 seconds\n"
                    "- All 5 agent stages are visible with status indicators\n"
                    "- Clicking a stage shows its output markdown\n"
                    "- Azure Boards ticket is pulled automatically on start\n"
                    "- Responsive on desktop and tablet"
                ),
                "System.State": "Active",
                "System.AreaPath": "AISDLC\\Frontend",
            },
        }

    # ── Analysis ──────────────────────────────────────────────────────────────

    def analyze_ticket(self, raw_ticket: dict) -> dict:
        """Send raw ticket JSON to Claude for structured analysis."""
        user_msg = (
            "Here is the raw Azure DevOps work item JSON. "
            "Analyze it and return the structured JSON output.\n\n"
            f"```json\n{json.dumps(raw_ticket, indent=2)}\n```"
        )
        return self.ask_claude_json(SYSTEM_PROMPT, user_msg)

    # ── Main entry point ──────────────────────────────────────────────────────

    def run(self, context: dict) -> dict:
        """
        Parameters
        ----------
        context : dict
            Expects one of:
              - {"work_item_id": <int>}   → fetch from Azure Boards
              - {"mock": True}            → use built-in test ticket
              - {"raw_ticket": <dict>}    → ticket already fetched

        Returns
        -------
        dict
            context enriched with "ticket_analysis" key.
        """
        self.banner("Fetching & analyzing Azure Boards ticket")

        if context.get("mock"):
            raw = self.mock_ticket(context.get("work_item_id", 1001))
            self.log.info("Using mock ticket #%s", raw["id"])
        elif "raw_ticket" in context:
            raw = context["raw_ticket"]
        else:
            wid = context.get("work_item_id")
            if not wid:
                raise ValueError("Provide 'work_item_id' or set 'mock': True in context.")
            raw = self.fetch_ticket(wid)

        analysis = self.analyze_ticket(raw)
        self.log.info(
            "Ticket analysed → '%s' [%s / %s]",
            analysis.get("ticket_title"),
            analysis.get("ticket_type"),
            analysis.get("priority"),
        )

        context["raw_ticket"] = raw
        context["ticket_analysis"] = analysis
        return context


if __name__ == "__main__":
    result = MainAgent().run({"mock": True})
    print(json.dumps(result["ticket_analysis"], indent=2))
