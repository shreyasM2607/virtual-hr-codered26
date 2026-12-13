import React from 'react'

export type QueryDiagnostics = {
  provider: string
  model: string
  cache_hit: boolean
  usage?: {
    provider?: string
    input_tokens?: number
    visible_output_tokens?: number
    thinking_tokens?: number
    billable_output_tokens?: number
    total_tokens?: number
    estimated_cost_usd?: number
  }
  performance?: {
    response_time_ms?: number
    embedding_time_ms?: number
    cache_lookup_time_ms?: number
    retrieval_time_ms?: number
    reranking_time_ms?: number
    prompt_preparation_time_ms?: number
    llm_generation_time_ms?: number
  }
}

function formatMs(value: number | undefined): string {
  return typeof value === 'number' && Number.isFinite(value) ? `${value.toFixed(1)} ms` : '—'
}

function formatUsd(value: number | undefined): string {
  return typeof value === 'number' && Number.isFinite(value) ? `$${value.toFixed(6)}` : '—'
}

function Metric({ label, value, strong = false }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className="rounded-xl bg-slate-50 px-3 py-3">
      <p className="text-[11px] font-medium text-slate-500">{label}</p>
      <p className={`mt-1 break-words tabular-nums ${strong ? 'text-lg font-bold text-emerald-700' : 'text-sm font-semibold text-slate-800'}`}>
        {value}
      </p>
    </div>
  )
}

export function CostBreakdownCard({ data }: { data: QueryDiagnostics | null }) {
  if (!data) {
    return (
      <aside className="panel h-fit space-y-3 p-5">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">Query insights</h2>
          <p className="mt-1 text-xs leading-relaxed text-slate-500">
            Details for your latest HR policy question will appear here, including API cost,
            token usage, cache status, and processing time.
          </p>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <Metric label="Estimated API cost" value="—" strong />
          <Metric label="Response time" value="—" />
        </div>
        <p className="text-xs text-slate-400">Waiting for your first question.</p>
      </aside>
    )
  }

  const usage = data.usage ?? {}
  const performance = data.performance ?? {}
  const stages = [
    ['Question embedding', performance.embedding_time_ms],
    ['Semantic cache lookup', performance.cache_lookup_time_ms],
    ['Vector retrieval', performance.retrieval_time_ms],
    ['CrossEncoder reranking', performance.reranking_time_ms],
    ['Prompt preparation', performance.prompt_preparation_time_ms],
    ['LLM generation', performance.llm_generation_time_ms],
  ] as const

  return (
    <aside className="panel h-fit space-y-4 p-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">Latest query insights</h2>
          <p className="mt-1 text-xs text-slate-500">Measured by the VirtualHR backend</p>
        </div>
        <span className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] font-semibold ${data.cache_hit ? 'bg-emerald-100 text-emerald-800' : 'bg-indigo-50 text-indigo-700'}`}>
          {data.cache_hit ? 'Cache hit' : 'LLM response'}
        </span>
      </div>

      <div className="grid grid-cols-2 gap-2">
        <Metric label="Estimated API cost" value={formatUsd(usage.estimated_cost_usd)} strong />
        <Metric label="Response time" value={formatMs(performance.response_time_ms)} />
      </div>

      <section className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-xs font-semibold text-slate-800">Model information</h3>
          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-600">
            {data.provider || usage.provider || 'Unknown provider'}
          </span>
        </div>
        <p className="break-all rounded-lg border border-slate-100 px-3 py-2 text-xs text-slate-600">
          {data.model || 'Model not reported'}
        </p>
      </section>

      <section className="space-y-2">
        <h3 className="text-xs font-semibold text-slate-800">Token usage</h3>
        <div className="grid grid-cols-2 gap-2">
          <Metric label="Input tokens" value={String(usage.input_tokens ?? 0)} />
          <Metric label="Visible output" value={String(usage.visible_output_tokens ?? 0)} />
          <Metric label="Thinking tokens" value={String(usage.thinking_tokens ?? 0)} />
          <Metric label="Total tokens" value={String(usage.total_tokens ?? 0)} />
        </div>
      </section>

      <section className="space-y-2 border-t border-slate-100 pt-3">
        <h3 className="text-xs font-semibold text-slate-800">Processing time</h3>
        <div className="space-y-2">
          {stages.map(([label, value]) => (
            <div key={label} className="flex items-center justify-between gap-3 text-xs">
              <span className="text-slate-600">{label}</span>
              <span className="shrink-0 font-mono text-slate-800">{formatMs(value)}</span>
            </div>
          ))}
        </div>
      </section>

      <p className="text-[11px] leading-relaxed text-slate-400">
        API cost is an estimate for the LLM request. Embedding, retrieval, and reranking times
        are local processing measurements and are not included in that API cost.
      </p>
    </aside>
  )
}
