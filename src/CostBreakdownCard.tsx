import React from "react";

export interface CostBreakdown {
    cache_hit: boolean;
    model_selected: string;
    stages_usd: {
        "1_llm_inference": number;
        "2_embedding_generation": number;
        "3_vector_db_ops": number;
        "4_document_retrieval": number;
        "5_reranking": number;
        "6_context_processing": number;
        "7_kb_ingestion_and_infra": number;
    };
    total_cost_usd: number;
    unoptimised_baseline_usd: number;
    savings_percent: number;
}

export function CostBreakdownCard({ data }: { data: CostBreakdown | null }) {
    if (!data) {
        return (
            <div className="rounded-2xl border border-emerald-200 bg-white p-5 shadow-sm">
                <h3 className="text-sm font-semibold text-slate-900">
                    End-to-End Query Cost KPI
                </h3>
                <p className="mt-1.5 text-xs text-slate-500">
                    Ask a reimbursement question in the AI HR Assistant to inspect live
                    7-stage costs, semantic cache hits, and savings vs. baseline.
                </p>
            </div>
        );
    }

    const rows = [
        ["1. LLM Inference", data.stages_usd["1_llm_inference"]],
        ["2. Embeddings (MiniLM)", data.stages_usd["2_embedding_generation"]],
        ["3. Vector DB Ops", data.stages_usd["3_vector_db_ops"]],
        ["4. Document Retrieval", data.stages_usd["4_document_retrieval"]],
        ["5. Hybrid Reranking", data.stages_usd["5_reranking"]],
        ["6. Context Processing", data.stages_usd["6_context_processing"]],
        ["7. Ingestion & Infra", data.stages_usd["7_kb_ingestion_and_infra"]],
    ] as const;

    return (
        <div className="rounded-2xl border border-emerald-200 bg-white p-5 shadow-sm space-y-4">
            <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-slate-900">
                    Per-Query Cost Breakdown
                </h3>
                <span
                    className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${data.cache_hit
                            ? "bg-emerald-100 text-emerald-800"
                            : "bg-slate-100 text-slate-700"
                        }`}
                >
                    {data.cache_hit ? "Semantic Cache Hit" : data.model_selected}
                </span>
            </div>

            <div className="grid grid-cols-3 gap-2 rounded-xl bg-emerald-50/80 p-3 text-center">
                <div>
                    <div className="text-[11px] text-slate-500">Optimised</div>
                    <div className="text-sm font-bold text-emerald-700">
                        ${data.total_cost_usd.toFixed(6)}
                    </div>
                </div>
                <div>
                    <div className="text-[11px] text-slate-500">Baseline</div>
                    <div className="text-sm font-semibold text-slate-500 line-through">
                        ${data.unoptimised_baseline_usd.toFixed(6)}
                    </div>
                </div>
                <div>
                    <div className="text-[11px] text-slate-500">Saved</div>
                    <div className="text-sm font-bold text-emerald-700">
                        {data.savings_percent}%
                    </div>
                </div>
            </div>

            <div className="space-y-1.5 border-t border-slate-100 pt-3">
                {rows.map(([label, val]) => (
                    <div key={label} className="flex justify-between text-xs">
                        <span className="text-slate-600">{label}</span>
                        <span className="font-mono text-slate-800">${val.toFixed(6)}</span>
                    </div>
                ))}
            </div>
        </div>
    );
}