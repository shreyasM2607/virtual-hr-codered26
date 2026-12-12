"""Compare retrieval with and without CrossEncoder reranking.

Both modes bypass semantic caching, retrieve the same top-10 candidates,
prepare a prompt, and call the same LLM fallback path. The only intended
pipeline difference is whether the CrossEncoder reorders candidates.

Run from the backend folder while the FastAPI server is running:
    python benchmark_reranking.py
"""

import json
import statistics
import time
import urllib.error
import urllib.request
import uuid
from pathlib import Path

API_URL = "http://localhost:8000/chat"
QUESTIONS = [
    "How many casual leave days do employees get?",
    "How often can employees work from home?",
    "Can unused earned leave be carried forward?",
]


def send_chat(question: str, mode: str) -> dict:
    payload = {
        "question": question,
        "session_id": str(uuid.uuid4()),
        "benchmark_mode": mode,
    }
    request = urllib.request.Request(
        API_URL,
        data=json.dumps(payload).encode("utf-8"),
        headers={"Content-Type": "application/json"},
        method="POST",
    )

    started = time.perf_counter()
    try:
        with urllib.request.urlopen(request, timeout=120) as response:
            body = response.read().decode("utf-8")
    except urllib.error.HTTPError as error:
        detail = error.read().decode("utf-8", errors="replace")
        raise RuntimeError(f"API returned HTTP {error.code}: {detail}") from error
    except urllib.error.URLError as error:
        raise RuntimeError(
            f"Could not reach {API_URL}. Is the FastAPI backend running? {error}"
        ) from error

    result = json.loads(body)
    result["client_response_time_ms"] = (time.perf_counter() - started) * 1000

    # Fail loudly if a request accidentally used the semantic cache.
    if result.get("cache_hit") is True:
        raise RuntimeError(
            f"{mode} unexpectedly hit semantic cache for: {question!r}. "
            "Stop the benchmark and check backend benchmark-mode handling."
        )
    return result


def summarize(results: list[dict], label: str) -> dict:
    times = [float(item["client_response_time_ms"]) for item in results]
    costs = [
        float(item.get("usage", {}).get("estimated_cost_usd", 0) or 0)
        for item in results
    ]
    retrieval_times = [
        float(item.get("performance", {}).get("retrieval_time_ms", 0) or 0)
        for item in results
    ]
    reranking_times = [
        float(item.get("performance", {}).get("reranking_time_ms", 0) or 0)
        for item in results
    ]
    return {
        "mode": label,
        "runs": len(results),
        "average_response_ms": round(statistics.mean(times), 2),
        "median_response_ms": round(statistics.median(times), 2),
        "average_retrieval_ms": round(statistics.mean(retrieval_times), 2),
        "average_reranking_ms": round(statistics.mean(reranking_times), 2),
        "total_estimated_api_cost_usd": round(sum(costs), 10),
        "average_estimated_api_cost_usd": round(statistics.mean(costs), 10),
        "cache_hits": sum(item.get("cache_hit") is True for item in results),
    }


def main() -> None:
    no_rerank_results = []
    rerank_results = []
    per_question = []

    print("Reranking benchmark: cache bypassed in BOTH modes.")
    print("No-rerank = top 3 Chroma results; rerank = CrossEncoder top 3.")
    print(f"Questions: {len(QUESTIONS)}; total LLM calls: {len(QUESTIONS) * 2}\n")

    for index, question in enumerate(QUESTIONS, start=1):
        print(f"Question {index}/{len(QUESTIONS)}: {question}", flush=True)

        print("  Running without reranking...", flush=True)
        no_rerank = send_chat(question, "rerank_off")
        no_rerank_results.append(no_rerank)

        print("  Running with CrossEncoder reranking...", flush=True)
        reranked = send_chat(question, "rerank_on")
        rerank_results.append(reranked)

        per_question.append({
            "question": question,
            "without_reranking": {
                "answer": no_rerank.get("answer"),
                "sources": no_rerank.get("sources", []),
                "response_ms": round(no_rerank["client_response_time_ms"], 2),
                "retrieval_ms": no_rerank.get("performance", {}).get("retrieval_time_ms", 0),
                "reranking_ms": no_rerank.get("performance", {}).get("reranking_time_ms", 0),
                "estimated_api_cost_usd": no_rerank.get("usage", {}).get("estimated_cost_usd", 0),
            },
            "with_reranking": {
                "answer": reranked.get("answer"),
                "sources": reranked.get("sources", []),
                "response_ms": round(reranked["client_response_time_ms"], 2),
                "retrieval_ms": reranked.get("performance", {}).get("retrieval_time_ms", 0),
                "reranking_ms": reranked.get("performance", {}).get("reranking_time_ms", 0),
                "estimated_api_cost_usd": reranked.get("usage", {}).get("estimated_cost_usd", 0),
            },
        })

    no_rerank_summary = summarize(no_rerank_results, "without CrossEncoder reranking")
    rerank_summary = summarize(rerank_results, "with CrossEncoder reranking")

    response_change_percent = (
        (no_rerank_summary["average_response_ms"] - rerank_summary["average_response_ms"])
        / no_rerank_summary["average_response_ms"] * 100
    ) if no_rerank_summary["average_response_ms"] else 0

    extra_cost = (
        rerank_summary["total_estimated_api_cost_usd"]
        - no_rerank_summary["total_estimated_api_cost_usd"]
    )

    report = {
        "questions": QUESTIONS,
        "comparison": {
            "without_reranking": no_rerank_summary,
            "with_reranking": rerank_summary,
            "response_time_change_percent": round(response_change_percent, 2),
            "api_cost_difference_usd": round(extra_cost, 10),
            "note": (
                "Both modes bypass semantic cache and call the LLM. "
                "Answer quality must be reviewed against the HR policy sources; "
                "latency and source differences alone do not prove correctness."
            ),
        },
        "per_question_results": per_question,
    }

    print("\n=== SUMMARY ===")
    print(json.dumps(report["comparison"], indent=2, ensure_ascii=False))
    print("\n=== ANSWERS AND SOURCES FOR QUALITY REVIEW ===")
    print(json.dumps(per_question, indent=2, ensure_ascii=False))

    output_path = Path("benchmark_reranking_results.json")
    output_path.write_text(
        json.dumps(report, indent=2, ensure_ascii=False),
        encoding="utf-8",
    )
    print(f"\nSaved report to {output_path.resolve()}")


if __name__ == "__main__":
    main()
