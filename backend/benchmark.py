"""Compare the HR assistant's baseline and optimized chat paths.

Baseline: semantic cache OFF and cross-encoder reranking OFF.
Optimized: normal application path; expected to hit the existing semantic cache.

Run from the backend folder while the FastAPI server is running:
    python benchmark.py
"""

import json
import statistics
import time
import urllib.error
import urllib.request
import uuid

API_URL = "http://localhost:8000/chat"
QUESTION = "How many casual leave days do employees get?"
ROUNDS = 3


def send_chat(baseline: bool) -> dict:
    payload = {
        "question": QUESTION,
        "session_id": str(uuid.uuid4()),
        "benchmark_mode": "baseline" if baseline else "optimized",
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

    elapsed_ms = (time.perf_counter() - started) * 1000
    result = json.loads(body)
    result["client_response_time_ms"] = elapsed_ms
    return result


def summarize(label: str, results: list[dict]) -> dict:
    times = [item["client_response_time_ms"] for item in results]
    costs = [
        float(item.get("usage", {}).get("estimated_cost_usd", 0) or 0)
        for item in results
    ]
    hits = sum(1 for item in results if item.get("cache_hit") is True)
    return {
        "mode": label,
        "runs": len(results),
        "average_response_ms": round(statistics.mean(times), 2),
        "median_response_ms": round(statistics.median(times), 2),
        "min_response_ms": round(min(times), 2),
        "max_response_ms": round(max(times), 2),
        "total_estimated_api_cost_usd": round(sum(costs), 10),
        "average_estimated_api_cost_usd": round(statistics.mean(costs), 10),
        "cache_hits": hits,
    }


def main() -> None:
    print(f"Question: {QUESTION}")
    print(f"Running {ROUNDS} paired trials. Baseline calls Gemini/Groq; optimized should use cache.\n")

    baseline_results = []
    optimized_results = []

    for index in range(1, ROUNDS + 1):
        print(f"Trial {index}/{ROUNDS}: baseline...", flush=True)
        baseline_results.append(send_chat(baseline=True))

        print(f"Trial {index}/{ROUNDS}: optimized...", flush=True)
        optimized_results.append(send_chat(baseline=False))

    baseline = summarize("baseline (no cache, no reranking)", baseline_results)
    optimized = summarize("optimized (semantic cache enabled)", optimized_results)

    print("\n=== RESULTS ===")
    print(json.dumps({"baseline": baseline, "optimized": optimized}, indent=2))

    latency_saved = (
        (baseline["average_response_ms"] - optimized["average_response_ms"])
        / baseline["average_response_ms"] * 100
    ) if baseline["average_response_ms"] else 0
    cost_saved = (
        (baseline["average_estimated_api_cost_usd"] - optimized["average_estimated_api_cost_usd"])
        / baseline["average_estimated_api_cost_usd"] * 100
    ) if baseline["average_estimated_api_cost_usd"] else 0

    print("\n=== COMPARISON ===")
    print(f"Average latency reduction: {latency_saved:.2f}%")
    print(f"Average per-request API cost reduction: {cost_saved:.2f}%")
    if optimized["cache_hits"] != ROUNDS:
        print(
            "WARNING: Not every optimized request was a cache hit. "
            "Do not treat this as a full cache-hit benchmark."
        )
    if optimized["total_estimated_api_cost_usd"] > 0:
        print(
            "NOTE: Some optimized requests called the LLM instead of using "
            "the cache; inspect cache_hits above."
        )

    print("\n=== ANSWER QUALITY REVIEW ===")
    print("Baseline answers:")
    for index, item in enumerate(baseline_results, start=1):
        print(f"  {index}. {item.get('answer', '<no answer>')}")
        print(f"     Sources: {item.get('sources', [])}")
    print("Optimized cached answer:")
    print(f"  {optimized_results[0].get('answer', '<no answer>')}")
    print(f"  Sources: {optimized_results[0].get('sources', [])}")

    report = {
        "question": QUESTION,
        "rounds": ROUNDS,
        "baseline": baseline,
        "optimized": optimized,
        "latency_reduction_percent": round(latency_saved, 2),
        "api_cost_reduction_percent": round(cost_saved, 2),
        "baseline_answers": [item.get("answer") for item in baseline_results],
        "optimized_answer": optimized_results[0].get("answer"),
    }
    with open("benchmark_results.json", "w", encoding="utf-8") as output_file:
        json.dump(report, output_file, indent=2, ensure_ascii=False)
    print("\nSaved report to benchmark_results.json")


if __name__ == "__main__":
    main()
