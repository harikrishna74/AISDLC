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

# ─── Azure DevOps ─────────────────────────────────────────────────
AZURE_ORG_URL = os.getenv("AZURE_ORG_URL", "https://dev.azure.com/YOUR_ORG")
AZURE_PROJECT = os.getenv("AZURE_PROJECT", "YOUR_PROJECT")
AZURE_PAT = os.getenv("AZURE_PAT", "")          # Personal Access Token

# ─── Local Dev Server ─────────────────────────────────────────────
LOCAL_HOST = "127.0.0.1"
LOCAL_PORT = 8000
APP_DIR = BASE_DIR / "app"                        # where generated code lands

# ─── Stitch MCP (Design Agent) ────────────────────────────────────
STITCH_MCP_ENDPOINT = os.getenv("STITCH_MCP_ENDPOINT", "")
STITCH_API_KEY = os.getenv("STITCH_API_KEY", "")
