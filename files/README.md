# AISDLC — AI-Powered Software Development Life Cycle

A multi-agent pipeline that automates the entire SDLC using Claude AI,
Azure DevOps Boards, and Stitch MCP.

```
Azure Boards Ticket
      │
      ▼
┌─────────────────┐
│   Main Agent    │  Fetches & analyses the ticket
└────────┬────────┘
         │  ticket_analysis
         ▼
┌─────────────────────┐
│ Requirements Agent  │  → outputs/requirements.md
└────────┬────────────┘
         │  requirements.md
         ▼
┌─────────────────────┐
│ Architecture Agent  │  → outputs/architecture/architecture.md
└────────┬────────────┘
         │  architecture.md
         ▼
┌─────────────────┐
│  Design Agent   │  → outputs/designs/design_spec.md
│  (Stitch MCP)   │     + per-screen Stitch outputs
└────────┬────────┘
         │  design_spec.md
         ▼
┌──────────────────────────┐
│  Implementation Agent    │  → app/ (full codebase)
│  (generates + deploys)   │     http://127.0.0.1:8000
└────────┬─────────────────┘
         │  server_url
         ▼
┌─────────────────┐
│  Testing Agent  │  → outputs/tests/test_report.md
└─────────────────┘
```

## Quick Start

### 1. Install dependencies
```bash
cd AISDLC
pip install -r requirements.txt
```

### 2. Configure environment
```bash
cp .env.example .env
# Edit .env and set your ANTHROPIC_API_KEY (minimum required)
```

### 3. Run with mock ticket (no Azure needed)
```bash
python pipeline.py --mock
```

### 4. Run with a real Azure Boards ticket
```bash
# Set AZURE_ORG_URL, AZURE_PROJECT, AZURE_PAT in .env first
python pipeline.py --ticket 1042
```

### 5. Run only part of the pipeline
```bash
# Generate requirements and architecture only (no code deploy)
python pipeline.py --mock --stop-after architecture

# Generate all artefacts but skip code deployment
python pipeline.py --mock --no-deploy
```

### 6. Run a single agent standalone
```bash
python agents/main_agent.py          # fetch & analyse ticket
python agents/requirements_agent.py  # generate requirements.md
python agents/architecture_agent.py  # generate architecture.md
python agents/design_agent.py        # generate design_spec.md
python agents/testing_agent.py       # test http://127.0.0.1:8000
```

## Output Files

| File | Agent | Description |
|------|-------|-------------|
| `outputs/requirements.md` | Requirements Agent | Full requirements document |
| `outputs/architecture/architecture.md` | Architecture Agent | System architecture + ADRs |
| `outputs/designs/design_spec.md` | Design Agent | UI/UX specification |
| `outputs/designs/<screen>.json` | Design Agent | Stitch MCP visual outputs |
| `app/` | Implementation Agent | Generated application code |
| `outputs/tests/test_report.md` | Testing Agent | Test results + recommendations |

## Environment Variables

| Variable | Required | Description |
|----------|----------|-------------|
| `ANTHROPIC_API_KEY` | ✅ Always | Your Anthropic API key |
| `AZURE_ORG_URL` | Live tickets only | `https://dev.azure.com/YOUR_ORG` |
| `AZURE_PROJECT` | Live tickets only | Azure DevOps project name |
| `AZURE_PAT` | Live tickets only | Personal Access Token |
| `STITCH_MCP_ENDPOINT` | Optional | Stitch design generation endpoint |
| `STITCH_API_KEY` | Optional | Stitch API key |

## Agent Reference

### Main Agent (`agents/main_agent.py`)
- Fetches Azure DevOps work items via REST API
- Supports WIQL queries for batch ticket processing
- Falls back to a mock ticket for local development
- Outputs structured `ticket_analysis` JSON

### Requirements Agent (`agents/requirements_agent.py`)
- Produces FRs, NFRs, user stories, AC, constraints, risks
- Writes `outputs/requirements.md`
- Generates a concise summary for downstream agents

### Architecture Agent (`agents/architecture_agent.py`)
- Designs component architecture, data model, APIs
- Documents decisions as ADRs
- Writes `outputs/architecture/architecture.md`

### Design Agent (`agents/design_agent.py`)
- Creates full UI/UX spec with color palette, typography, screen specs
- Generates Stitch MCP prompts per screen
- Calls Stitch API for visual mockup generation
- Writes `outputs/designs/design_spec.md`

### Implementation Agent (`agents/implementation_agent.py`)
- Plans file manifest based on full context
- Generates complete, runnable application code
- Installs dependencies automatically
- Starts local dev server

### Testing Agent (`agents/testing_agent.py`)
- Smoke tests (reachability, HTTP status, content-type)
- Performance check (response time < 2 s)
- Accessibility heuristics (lang, ARIA, alt text, title)
- AI-generated functional tests mapped to requirements
- Writes `outputs/tests/test_report.md`
