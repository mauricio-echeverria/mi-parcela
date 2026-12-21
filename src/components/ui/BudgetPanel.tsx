import { useMemo, useState } from 'react'
import type { ProjectApi } from '../../state/store'
import { PRICE_META, STAGE_LABELS } from '../../config/defaults'
import { GROUP_LABELS, computeBudget, formatCLP, type BudgetGroup } from '../../logic/budget'
import type { PriceKey, ScenarioId, StageId } from '../../types'

interface Props {
  api: ProjectApi
  scenarioId: ScenarioId
}

const SCENARIOS: ScenarioId[] = ['A', 'B']

export function BudgetPanel({ api, scenarioId }: Props) {
  const { state, setPrice, setStage } = api
  const [tab, setTab] = useState<'resumen' | 'precios' | 'etapas'>('resumen')
  const budgets = useMemo(
    () => Object.fromEntries(SCENARIOS.map((id) => [id, computeBudget(state, id)])) as Record<ScenarioId, ReturnType<typeof computeBudget>>,
    [state],
  )

  return (
    <div className="flex h-full flex-col gap-3 text-sm">
      <div className="flex gap-1 rounded-lg bg-slate-100 p-1 text-xs font-medium">
        {(['resumen', 'precios', 'etapas'] as const).map((t) => (
          <button
            key={t}
            onClick={() => setTab(t)}
            className={`flex-1 rounded-md px-2 py-1.5 capitalize ${tab === t ? 'bg-white shadow-sm' : 'text-slate-600'}`}
          >
            {t}
          </button>
        ))}
      </div>

      {tab === 'resumen' && (
        <div className="min-h-0 flex-1 space-y-4 overflow-auto">
          <div className="grid grid-cols-2 gap-2">
            {SCENARIOS.map((id) => (
              <div key={id} className="rounded-lg border border-slate-200 bg-white p-3">
                <div className="text-xs text-slate-500">
                  {state.scenarios[id].name} · {state.scenarios[id].width}×{state.scenarios[id].depth} m
                </div>
                <div className="mt-1 text-lg font-semibold tabular-nums">{formatCLP(budgets[id].total)}</div>
                <div className="text-[11px] text-slate-500">Inversión total</div>
              </div>
            ))}
          </div>

          {SCENARIOS.map((id) => (
            <div key={id}>
              <div className="mb-1 text-xs font-semibold text-slate-600">Desglose por grupo · {state.scenarios[id].name}</div>
              <table className="w-full text-xs">
                <tbody>
                  {(Object.keys(GROUP_LABELS) as BudgetGroup[]).map((g) => (
                    <tr key={g} className="border-b border-slate-100">
                      <td className="py-1">{GROUP_LABELS[g]}</td>
                      <td className="py-1 text-right tabular-nums">{formatCLP(budgets[id].byGroup[g])}</td>
                    </tr>
                  ))}
                  <tr>
                    <td className="py-1 font-semibold">Inversión total</td>
                    <td className="py-1 text-right font-semibold tabular-nums">{formatCLP(budgets[id].total)}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          ))}

          <div>
            <div className="mb-1 text-xs font-semibold text-slate-600">Detalle de partidas · {state.scenarios[scenarioId].name}</div>
            <table className="w-full text-[11px]">
              <thead>
                <tr className="text-left text-slate-500">
                  <th className="py-1">Partida</th>
                  <th className="text-right">Cant.</th>
                  <th className="text-right">Total</th>
                </tr>
              </thead>
              <tbody>
                {budgets[scenarioId].lines.map((l) => (
                  <tr key={l.id} className="border-t border-slate-100 align-top" title={l.note}>
                    <td className="py-1 pr-2">
                      {l.label}
                      {l.note && <div className="text-[10px] text-slate-400">{l.note}</div>}
                    </td>
                    <td className="text-right tabular-nums">
                      {Number.isInteger(l.qty) ? l.qty : l.qty.toFixed(1)} {l.unit}
                    </td>
                    <td className="text-right tabular-nums">{formatCLP(l.total)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="rounded-lg bg-slate-50 p-3">
            <div className="mb-1 text-xs font-semibold text-slate-600">Supuestos del cálculo</div>
            <ul className="list-disc space-y-1 pl-4 text-[11px] leading-relaxed text-slate-600">
              {budgets[scenarioId].assumptions.map((a, i) => (
                <li key={i}>{a}</li>
              ))}
            </ul>
          </div>
        </div>
      )}

      {tab === 'precios' && (
        <div className="min-h-0 flex-1 space-y-2 overflow-auto">
          {Object.entries(PRICE_META).map(([key, meta]) => (
            <label key={key} className="flex items-center justify-between gap-2">
              <span className="text-xs text-slate-700">
                {meta.label} <span className="text-slate-400">({meta.unit})</span>
              </span>
              <input
                type="number"
                className="w-28 rounded border border-slate-300 px-2 py-1 text-right text-xs tabular-nums"
                value={state.prices[key as PriceKey]}
                step={key.endsWith('Pct') ? 1 : 1000}
                onChange={(e) => {
                  const n = Number(e.target.value)
                  if (Number.isFinite(n) && n >= 0) setPrice(key as PriceKey, n)
                }}
              />
            </label>
          ))}
        </div>
      )}

      {tab === 'etapas' && (
        <div className="min-h-0 flex-1 space-y-2 overflow-auto">
          <p className="text-xs text-slate-500">Activa o desactiva etapas. El presupuesto y la escena se actualizan.</p>
          {(Object.keys(STAGE_LABELS) as unknown as StageId[]).map((n) => {
            const id = Number(n) as StageId
            return (
              <label key={id} className="flex items-center justify-between rounded-lg border border-slate-200 bg-white px-3 py-2">
                <span>
                  <span className="mr-2 text-xs text-slate-400">{id}.</span>
                  {STAGE_LABELS[id]}
                </span>
                <input type="checkbox" checked={state.stages.enabled[id]} onChange={(e) => setStage(id, e.target.checked)} />
              </label>
            )
          })}
          <div className="pt-2 text-xs text-slate-500">
            Presupuesto acumulado de etapas activas (A): <b className="tabular-nums">{formatCLP(budgets.A.total)}</b>
          </div>
        </div>
      )}
    </div>
  )
}
