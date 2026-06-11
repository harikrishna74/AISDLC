"""
AISDLC Configuration Settings
"""
import os
from pathlib import Path
from dotenv import load_dotenv

# Load environment variables from .env file
BASE_DIR = Path(__file__).parent.parent
load_dotenv(BASE_DIR / ".env")

# ─── Base Paths ───────────────────────────────────────────────────
OUTPUTS_DIR = BASE_DIR / "outputs"
DESIGNS_DIR = OUTPUTS_DIR / "designs"
ARCHITECTURE_DIR = OUTPUTS_DIR / "architecture"
TESTS_DIR = OUTPUTS_DIR / "tests"

REQUIREMENTS_FILE = OUTPUTS_DIR / "requirements.md"
ARCHITECTURE_FILE = ARCHITECTURE_DIR / "architecture.md"
DESIGN_FILE = DESIGNS_DIR / "design_spec.md"
TEST_REPORT_FILE = TESTS_DIR / "test_report.md"

# ─── Anthropic / Claude ───────────────────────────────────────────
ANTHROPIC_API_KEY = os.getenv("ANTHROPIC_API_KEY", "")
CLAUDE_MODEL = "claude-sonnet-4-20250514"
MAX_TOKENS = 8192

# ─── MCP servers ──────────────────────────────────────────────────
# Agents reach external systems through the MCP servers declared in
# .mcp.json instead of calling REST APIs directly. These constants are the
# server *names* as they appear under "mcpServers" in .mcp.json.
MCP_CONFIG_FILE = BASE_DIR / ".mcp.json"
ADO_MCP_SERVER = os.getenv("ADO_MCP_SERVER", "ado")        # Azure Boards / DevOps
STITCH_MCP_SERVER = os.getenv("STITCH_MCP_SERVER", "stitch")
GIT_MCP_SERVER = os.getenv("GIT_MCP_SERVER", "git")
DRAWIO_MCP_SERVER = os.getenv("DRAWIO_MCP_SERVER", "draw-io")

# ─── Azure DevOps (via the `ado` MCP server) ──────────────────────
# Only the project name is needed now — authentication is handled by the
# Azure DevOps MCP server (Azure CLI login), not by a PAT in this code.
AZURE_PROJECT = os.getenv("AZURE_PROJECT", "")
# Kept for backward compatibility with any older scripts; no longer used by
# the agents themselves.
AZURE_ORG_URL = os.getenv("AZURE_ORG_URL", "")
AZURE_PAT = os.getenv("AZURE_PAT", "")

# ─── Stitch (via the `stitch` MCP server) ─────────────────────────
STITCH_API_KEY = os.getenv("STITCH_API_KEY", "")   # consumed by .mcp.json header
STITCH_PROJECT_TITLE = os.getenv("STITCH_PROJECT_TITLE", "AISDLC Design")
STITCH_DEVICE_TYPE = os.getenv("STITCH_DEVICE_TYPE", "DESKTOP")

# ─── Git (via the `git` MCP server) ───────────────────────────────
# When true, the Implementation Agent commits generated code via the git MCP.
GIT_AUTOCOMMIT = os.getenv("GIT_AUTOCOMMIT", "false").lower() in ("1", "true", "yes")

# ─── Local Dev Server ─────────────────────────────────────────────
LOCAL_HOST = "127.0.0.1"
LOCAL_PORT = 8000
APP_DIR = BASE_DIR / "app"                        # where generated code lands
