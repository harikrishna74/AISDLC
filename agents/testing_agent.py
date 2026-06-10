"""
Testing Agent — AISDLC Pipeline
=================================
Responsibilities
  1. Receive the running server URL and the requirements/architecture context.
  2. Generate and run a test suite covering:
       - Smoke tests (server reachability, HTTP status codes)
       - Functional tests (mapped to each FR in requirements.md)
       - Accessibility check (basic a11y heuristics via response parsing)
       - Performance check (response time thresholds)
  3. Write `outputs/tests/test_report.md` with results.
  4. Return a pass/fail summary and optionally feed failures back to the
     Implementation Agent for a fix loop.
"""
from __future__ import annotations

import json
import sys
import time
from dataclasses import dataclass, field
from pathlib import Path
from typing import Literal

import requests

sys.path.insert(0, str(Path(__file__).parent.parent))

from agents.base_agent import BaseAgent
from config.settings import REQUIREMENTS_FILE, TEST_REPORT_FILE

Status = Literal["PASS", "FAIL", "SKIP", "WARN"]


# ─────────────────────────────────────────────────────────────────────────────
@dataclass
class TestResult:
    name: str
    category: str
    status: Status
    detail: str = ""
    duration_ms: float = 0.0


@dataclass
class TestSuite:
    results: list[TestResult] = field(default_factory=list)

    def add(self, result: TestResult) -> None:
        self.results.append(result)

    @property
    def passed(self) -> int:
        return sum(1 for r in self.results if r.status == "PASS")

    @property
    def failed(self) -> int:
        return sum(1 for r in self.results if r.status == "FAIL")

    @property
    def warnings(self) -> int:
        return sum(1 for r in self.results if r.status == "WARN")

    @property
    def overall(self) -> Status:
        return "FAIL" if self.failed else ("WARN" if self.warnings else "PASS")


REPORT_PROMPT = """
You are the Testing Agent in an AI-powered SDLC pipeline.

Given the requirements document and a list of raw test results (JSON),
produce a professional test report in Markdown.

Structure:
# Test Report: {system_name}

## Executive Summary
One paragraph: overall status, pass rate, critical findings.

## Test Results by Category
For each category, a table:
| Test | Status | Duration | Notes |
|------|--------|----------|-------|

## Failed Tests — Root Cause Analysis
For each FAIL, hypothesise the root cause and suggest a fix.

## Warnings
Brief notes on warnings.

## Coverage Analysis
Which functional requirements (FR-xxx) were covered vs not covered.

## Recommendations
Prioritised list of actions before releasing this build.

## Next Steps
What the Implementation Agent should fix in the next iteration.

Respond with the Markdown document ONLY.
""".strip()


class TestingAgent(BaseAgent):
    name = "TestingAgent"
    emoji = "🧪"

    # ── HTTP helpers ──────────────────────────────────────────────────────────

    def _get(self, url: str, timeout: int = 10) -> tuple[requests.Response | None, float]:
        start = time.perf_counter()
        try:
            resp = requests.get(url, timeout=timeout)
            ms = (time.perf_counter() - start) * 1000
            return resp, ms
        except Exception:
            ms = (time.perf_counter() - start) * 1000
            return None, ms

    # ── Smoke tests ───────────────────────────────────────────────────────────

    def _smoke_tests(self, server_url: str, suite: TestSuite) -> None:
        self.log.info("Running smoke tests…")
        resp, ms = self._get(server_url)
        if resp is None:
            suite.add(TestResult("Server reachable", "Smoke", "FAIL",
                                 f"Could not connect to {server_url}", ms))
            return
        suite.add(TestResult("Server reachable", "Smoke",
                             "PASS" if resp.status_code < 400 else "FAIL",
                             f"HTTP {resp.status_code}", ms))
        # Response time
        suite.add(TestResult("Response time < 2000 ms", "Performance",
                             "PASS" if ms < 2000 else "WARN",
                             f"{ms:.0f} ms", ms))
        # Content-Type
        ct = resp.headers.get("Content-Type", "")
        suite.add(TestResult("HTML content-type returned", "Smoke",
                             "PASS" if "html" in ct else "WARN",
                             ct, ms))

    # ── Accessibility quick-check ─────────────────────────────────────────────

    def _a11y_check(self, server_url: str, suite: TestSuite) -> None:
        self.log.info("Running accessibility checks…")
        resp, ms = self._get(server_url)
        if resp is None or resp.status_code >= 400:
            suite.add(TestResult("Accessibility fetch", "Accessibility", "SKIP",
                                 "Page not reachable", ms))
            return
        html = resp.text.lower()
        checks = [
            ("lang attribute on <html>", 'lang="' in html or "lang='" in html),
            ("Skip-to-main link present", 'skip' in html and 'main' in html),
            ("Alt text on images (heuristic)", 'alt="' in html or "alt='" in html or "<img" not in html),
            ("ARIA landmarks present", any(x in html for x in
                                           ["role=\"main\"", "role='main'", "<main", "aria-label"])),
            ("<title> present", "<title>" in html),
        ]
        for name, passed in checks:
            suite.add(TestResult(name, "Accessibility",
                                 "PASS" if passed else "WARN", "", ms))

    # ── AI-generated functional tests ─────────────────────────────────────────

    def _ai_functional_tests(
        self,
        server_url: str,
        requirements_md: str,
        suite: TestSuite,
    ) -> None:
        self.log.info("Generating AI-driven functional test plan…")
        test_plan = self.ask_claude_json(
            "You are a QA engineer generating test cases. "
            "Given requirements and a base URL, return JSON:\n"
            '{"tests": [{"name": "...", "url": "...", '
            '"expected_status": 200, "expected_content": "keyword to find in body"}]}',
            f"Base URL: {server_url}\n\nRequirements:\n" + requirements_md[:3000],
        )
        for tc in test_plan.get("tests", []):
            url = tc.get("url", server_url)
            resp, ms = self._get(url)
            if resp is None:
                suite.add(TestResult(tc["name"], "Functional", "FAIL",
                                     "Connection error", ms))
                continue
            status_ok = resp.status_code == tc.get("expected_status", 200)
            keyword = tc.get("expected_content", "")
            content_ok = (not keyword) or (keyword.lower() in resp.text.lower())
            status: Status = "PASS" if (status_ok and content_ok) else "FAIL"
            suite.add(TestResult(
                tc["name"], "Functional", status,
                f"HTTP {resp.status_code}" + (f" | missing '{keyword}'" if not content_ok else ""),
                ms,
            ))

    # ── Report generation ─────────────────────────────────────────────────────

    def _generate_report(self, suite: TestSuite, requirements_md: str) -> str:
        results_json = json.dumps(
            [
                {
                    "name": r.name,
                    "category": r.category,
                    "status": r.status,
                    "detail": r.detail,
                    "duration_ms": round(r.duration_ms, 1),
                }
                for r in suite.results
            ],
            indent=2,
        )
        user_msg = (
            f"Test suite overall: {suite.overall} "
            f"({suite.passed} PASS, {suite.failed} FAIL, {suite.warnings} WARN)\n\n"
            f"Test results:\n```json\n{results_json}\n```\n\n"
            f"Requirements:\n{requirements_md[:3000]}"
        )
        return self.ask_claude(REPORT_PROMPT, user_msg)

    # ── Main ──────────────────────────────────────────────────────────────────

    def run(self, context: dict) -> dict:
        self.banner("Running test suite")

        server_url = context.get("server_url", f"http://127.0.0.1:8000/")
        requirements_md = context.get("requirements_md") or self.read_file(REQUIREMENTS_FILE)

        suite = TestSuite()

        self._smoke_tests(server_url, suite)
        self._a11y_check(server_url, suite)
        if requirements_md:
            self._ai_functional_tests(server_url, requirements_md, suite)

        self.log.info(
            "Test suite complete: %d PASS | %d FAIL | %d WARN",
            suite.passed, suite.failed, suite.warnings,
        )

        report_md = self._generate_report(suite, requirements_md or "")
        self.write_file(TEST_REPORT_FILE, report_md)
        self.log.info("Test report written → %s", TEST_REPORT_FILE)

        context["test_suite"] = suite
        context["test_report_md"] = report_md
        context["test_report_file"] = str(TEST_REPORT_FILE)
        context["tests_passed"] = suite.passed
        context["tests_failed"] = suite.failed
        context["pipeline_status"] = suite.overall

        if suite.failed > 0:
            self.log.warning(
                "%d tests failed. Review %s for details.", suite.failed, TEST_REPORT_FILE
            )
        else:
            self.log.info("✅ All tests passed! Pipeline complete.")

        return context


if __name__ == "__main__":
    # Stand-alone smoke test against whatever is running on localhost
    ctx = {"server_url": "http://127.0.0.1:8000/"}
    ctx = TestingAgent().run(ctx)
    print(ctx["test_report_md"][:3000])
