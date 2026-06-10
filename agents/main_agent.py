"""
Main Agent — AISDLC Pipeline Orchestrator
==========================================
Responsibilities
  1. Fetch a work item (ticket) from Azure DevOps Boards.
  2. Perform an initial high-level analysis of the ticket.
  3. Package the raw ticket data + analysis and hand off to
     the Requirements Agent.

Environment variables required
  AZURE_ORG_URL   e.g. https://dev.azure.com/myorg
  AZURE_PROJECT   e.g. MyProject
  AZURE_PAT       Personal Access Token with Work Items read scope
  ANTHROPIC_API_KEY
"""
from __future__ import annotations

import base64
import json
import sys
from pathlib import Path

# Allow imports from project root when run directly
sys.path.insert(0, str(Path(__file__).parent.parent))

import requests

from agents.base_agent import BaseAgent
from config.settings import AZURE_ORG_URL, AZURE_PAT, AZURE_PROJECT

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

    # ── Azure Boards helpers ──────────────────────────────────────────────────

    def _auth_header(self) -> dict:
        token = base64.b64encode(f":{AZURE_PAT}".encode()).decode()
        return {
            "Authorization": f"Basic {token}",
            "Content-Type": "application/json",
        }

    def fetch_ticket(self, work_item_id: int) -> dict:
        """Fetch a single work item from Azure DevOps Boards."""
        url = (
            f"{AZURE_ORG_URL}/{AZURE_PROJECT}/_apis/wit/workitems"
            f"/{work_item_id}?$expand=all&api-version=7.1"
        )
        self.log.info("Fetching Azure Boards ticket #%s …", work_item_id)
        resp = requests.get(url, headers=self._auth_header(), timeout=30)
        resp.raise_for_status()
        return resp.json()

    def fetch_tickets_by_query(self, wiql: str) -> list[dict]:
        """
        Run a WIQL query and return the matching work items.

        Example WIQL:
            SELECT [System.Id] FROM WorkItems
            WHERE [System.TeamProject] = 'MyProject'
            AND [System.State] = 'Active'
        """
        query_url = (
            f"{AZURE_ORG_URL}/{AZURE_PROJECT}/_apis/wit/wiql?api-version=7.1"
        )
        resp = requests.post(
            query_url,
            headers=self._auth_header(),
            json={"query": wiql},
            timeout=30,
        )
        resp.raise_for_status()
        ids = [item["id"] for item in resp.json().get("workItems", [])]
        return [self.fetch_ticket(wid) for wid in ids]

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
