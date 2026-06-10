#!/usr/bin/env python3
"""
Query Azure DevOps MCP to get tickets
"""
import subprocess
import json
import sys

# Run the MCP in a way that we can query it
result = subprocess.run(
    ["npx", "-y", "@azure-devops/mcp", "Infinite-Talent", "list-work-items"],
    capture_output=True,
    text=True,
    timeout=30
)

print("STDOUT:")
print(result.stdout)
print("\nSTDERR:")
print(result.stderr)
print(f"\nReturn code: {result.returncode}")
