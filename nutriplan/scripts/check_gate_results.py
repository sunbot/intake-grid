#!/usr/bin/env python3
"""Validate a fresh VSTest TRX report for one required backend project."""
import argparse
import sys
import xml.etree.ElementTree as ET
from pathlib import Path

AUDIT_ONLY = {
    ("NutriPlan.Infrastructure.Tests.MatchingBenchmark", "Match_the_benchmark_lines_and_write_the_report"),
    ("NutriPlan.Infrastructure.Tests.LogVsRecipeComparison", "Compare_recipe_and_logging_matches"),
}
DATABASE_CLASSES = {
    "Infrastructure": "NutriPlan.Infrastructure.Tests.PostgresIntegrationTests",
    "Api": "NutriPlan.Api.Tests.AuthAndIsolationTests",
}


def verify(path, suite):
    root = ET.parse(path).getroot()
    methods = {}
    for test in root.findall(".//{*}UnitTest"):
        method = test.find("{*}TestMethod")
        if method is not None:
            methods[test.get("id")] = (method.get("className", "").split(",")[0], method.get("name", ""))
    results = root.findall(".//{*}UnitTestResult")
    if not results:
        raise ValueError("no executed test results")
    passed = skipped = database_passed = 0
    problems = []
    for result in results:
        name = result.get("testName", "<unnamed>")
        cls, method = methods.get(result.get("testId"), ("", ""))
        outcome = result.get("outcome")
        if outcome == "Passed":
            passed += 1
            if cls == DATABASE_CLASSES.get(suite):
                database_passed += 1
        elif outcome == "NotExecuted" and suite == "Infrastructure" and (cls, method) in AUDIT_ONLY:
            skipped += 1
        else:
            problems.append(f"{name}: {outcome}")
    if problems:
        raise ValueError("non-passing required tests: " + "; ".join(problems))
    if not passed:
        raise ValueError("no passing tests")
    if suite in DATABASE_CLASSES and not database_passed:
        raise ValueError("no passing PostgreSQL/owner-isolation tests")
    return passed, skipped, database_passed


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("report", type=Path)
    parser.add_argument("suite", choices=["Domain", "Application", "Infrastructure", "Api"])
    args = parser.parse_args()
    try:
        passed, skipped, db = verify(args.report, args.suite)
    except (OSError, ET.ParseError, ValueError) as error:
        print(f"{args.suite}: FAILED: {error}", file=sys.stderr)
        return 1
    print(f"{args.suite}: {passed} passed, {skipped} expected opt-in audit skips, {db} passing DB/isolation tests")
    return 0


if __name__ == "__main__":
    sys.exit(main())
