from __future__ import annotations

import argparse
import json
import os
import sys
from pathlib import Path

from app.evals.runner import run_langsmith_evaluations, run_local_evaluations


def _print_local_report(report: dict) -> None:
    print(f"\nRoundReady Evaluation Report (mode=local, cases={report['caseCount']})")
    print("-" * 74)
    for case in report["results"]:
        status = "PASS" if case["score"] >= 1.0 else "FAIL"
        print(f"[{status}] {case['category']:<5} | {case['score']:.2f} | {case['id']}")
        if status == "FAIL":
            for ev in case["evaluators"]:
                if ev["score"] < 1.0:
                    print(f"       -> {ev['key']}: {ev['comment']}")
    print("-" * 74)
    print(
        f"RAG avg:   {report['ragScore']:.2f} (threshold >= {report['thresholds']['rag']:.2f})\n"
        f"Agent avg: {report['agentScore']:.2f} (threshold >= {report['thresholds']['agent']:.2f})\n"
        f"Result:    {'PASSED' if report['passed'] else 'FAILED (regression detected)'}"
    )


def main() -> None:
    parser = argparse.ArgumentParser(description="Run RoundReady RAG & agent evaluations.")
    parser.add_argument("--mode", choices=["local", "langsmith"], default="local")
    parser.add_argument("--dataset", type=Path, default=None, help="Optional custom dataset JSON path.")
    parser.add_argument("--dataset-name", default="roundready-eval-v1")
    parser.add_argument("--prefix", default="roundready-baseline")
    parser.add_argument("--json-out", type=Path, default=None)
    parser.add_argument(
        "--rag-min-score",
        type=float,
        default=float(os.environ.get("RAG_MIN_EVAL_SCORE", "0.85")),
    )
    parser.add_argument(
        "--agent-min-score",
        type=float,
        default=float(os.environ.get("AGENT_MIN_EVAL_SCORE", "1.0")),
    )
    args = parser.parse_args()

    if args.mode == "local":
        # Keep --mode local truly offline, fast, and free of stray LangSmith trace uploads.
        os.environ["LANGSMITH_TRACING"] = "false"
        os.environ["PROMPT_REGISTRY_SOURCE"] = "local"
        from app.config import settings

        settings.langsmith_tracing = False
        settings.prompt_registry_source = "local"

        report = run_local_evaluations(
            dataset_path=args.dataset,
            rag_min_score=args.rag_min_score,
            agent_min_score=args.agent_min_score,
        )
        _print_local_report(report)
        if args.json_out:
            args.json_out.write_text(json.dumps(report, indent=2), encoding="utf-8")
        if not report["passed"]:
            sys.exit(1)
        return

    try:
        summary = run_langsmith_evaluations(
            dataset_name=args.dataset_name,
            experiment_prefix=args.prefix,
            dataset_path=args.dataset,
        )
    except RuntimeError as exc:
        print(f"ERROR: {exc}", file=sys.stderr)
        sys.exit(2)

    print(
        f"LangSmith experiment '{summary['experimentName']}' uploaded "
        f"for dataset '{summary['datasetName']}' ({summary['caseCount']} cases)."
    )


if __name__ == "__main__":
    main()
