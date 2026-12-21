import type { ReactNode } from 'react'
import { CELL, RAIN_DEPTH, RAIN_LEVELS, RAIN_ORDER, ZONES, type RainLevelId, type SimResult } from '../../logic/drainage'

export interface RainPanelProps {
  level: RainLevelId
  onLevel: (l: RainLevelId) => void
  depthMm: number
  onDepth: (mm: number) => void
  improved: boolean
  onImproved: (b: boolean) => void
  stage: number
  onStage: (i: number) => void
  layer: boolean
  onLayer: (b: boolean) => void
  flow: boolean
  onFlow: (b: boolean) => void
  onTopView: () => void
  sim: SimResult | null
  onClose: () => void
}

const RISK_STYLE: Record<'Bajo' | 'Moderado' | 'Alto', string> = {
  Bajo: 'bg-emerald-100 text-emerald-800',
  Moderado: 'bg-amber-100 text-amber-800',
  Alto: 'bg-red-100 text-red-800',
}

const pct = (part: number, total: number) => (total > 0 ? `${Math.round((100 * part) / total)} %` : '—')
const m3 = (depthSum: number) => `${(depthSum * CELL * CELL).toLocaleString('es-CL', { maximumFractionDigits: 1 })} m³`

function Toggle({ on, onChange, children }: { on: boolean; onChange: (b: boolean) => void; children: ReactNode }) {
  return (
    <button
      onClick={() => onChange(!on)}
      aria-pressed={on}
      className={`flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-xs transition-colors ${on ? 'bg-slate-900 font-semibold text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'}`}
    >
      {children}
      <span aria-hidden="true">{on ? 'Sí' : 'No'}</span>
    </button>
  )
}

export function RainPanel(p: RainPanelProps) {
  const sim = p.sim
  const lvl = RAIN_LEVELS[p.level]
  const stageTimes = sim?.stageTimesH ?? []
  const minutes = stageTimes[p.stage] !== undefined ? Math.round(stageTimes[p.stage] * 60) : 0
  const b = sim?.balance
  return (
    <div className="max-h-[70vh] w-[300px] overflow-y-auto rounded-xl bg-white/95 p-3 text-[11px] text-slate-700 shadow-lg backdrop-blur">
      <div className="mb-2 flex items-start justify-between gap-2">
        <div>
          <div className="text-[13px] font-semibold text-slate-900">Lluvia y drenaje</div>
          <div className="text-[10px] text-slate-500">Simulación conceptual, no es un estudio hidráulico validado.</div>
        </div>
        <button onClick={p.onClose} aria-label="Cerrar panel de lluvia" className="rounded px-1.5 text-slate-500 hover:bg-slate-100">
          ×
        </button>
      </div>

      <div className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-slate-500">Intensidad</div>
      <div className="mb-2 grid grid-cols-2 gap-1">
        {RAIN_ORDER.map((id) => (
          <button
            key={id}
            onClick={() => p.onLevel(id)}
            aria-pressed={p.level === id}
            className={`rounded-lg px-2 py-1.5 transition-colors ${p.level === id ? 'bg-slate-900 font-semibold text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'}`}
          >
            {RAIN_LEVELS[id].label}
          </button>
        ))}
      </div>
      <p className="mb-2 text-[10px] text-slate-500">{lvl.description}</p>

      <label className="mb-1 flex items-center justify-between text-[10px] font-semibold uppercase tracking-wide text-slate-500">
        Precipitación acumulada
        <span className="normal-case text-slate-700">{p.level === 'none' ? '—' : `${p.depthMm} mm`}</span>
      </label>
      <input
        type="range"
        min={RAIN_DEPTH.min}
        max={RAIN_DEPTH.max}
        step={RAIN_DEPTH.step}
        value={p.depthMm}
        disabled={p.level === 'none'}
        onChange={(e) => p.onDepth(Number(e.target.value))}
        aria-label="Precipitación acumulada en milímetros"
        className="mb-2 w-full"
      />

      <label className="mb-1 flex items-center justify-between text-[10px] font-semibold uppercase tracking-wide text-slate-500">
        Progreso del evento
        <span className="normal-case text-slate-700">{sim ? `minuto ${minutes} de ${Math.round(sim.durationH * 60)}` : '—'}</span>
      </label>
      <input
        type="range"
        min={0}
        max={sim ? stageTimes.length - 1 : 0}
        step={1}
        value={p.stage}
        disabled={!sim}
        onChange={(e) => p.onStage(Number(e.target.value))}
        aria-label="Etapa del evento de lluvia"
        className="mb-3 w-full"
      />

      <div className="mb-3 flex flex-col gap-1">
        <Toggle on={p.improved} onChange={p.onImproved}>
          Terreno con mejoras de drenaje
        </Toggle>
        <Toggle on={p.flow} onChange={p.onFlow}>
          Dirección del flujo
        </Toggle>
        <Toggle on={p.layer} onChange={p.onLayer}>
          Capa de acumulación
        </Toggle>
        <button onClick={p.onTopView} className="mt-1 rounded-lg border border-slate-300 px-2.5 py-1.5 text-left text-xs text-slate-700 hover:bg-slate-50">
          Ver vista cenital con la capa
        </button>
      </div>

      {sim && b && (
        <>
          <div className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-slate-500">Profundidad máxima por zona</div>
          <table className="mb-2 w-full">
            <tbody>
              {sim.zones
                .filter((z) => z.cells > 0)
                .map((z) => {
                  const label = ZONES.find((zz) => zz.id === z.id)?.label ?? ''
                  const retention = z.id === 9
                  return (
                    <tr key={z.id} className="border-t border-slate-100">
                      <td className="py-1 pr-1">{label}</td>
                      <td className="whitespace-nowrap py-1 pr-1 text-right tabular-nums">{(z.maxDepth * 100).toFixed(1)} cm</td>
                      <td className="py-1 text-right">
                        <span className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${retention ? 'bg-sky-100 text-sky-800' : RISK_STYLE[z.risk]}`}>
                          {retention ? 'Esperado' : z.risk}
                        </span>
                      </td>
                    </tr>
                  )
                })}
            </tbody>
          </table>
          <div className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-slate-500">Balance del evento</div>
          <ul className="space-y-0.5">
            <li>Agua de lluvia (incluye techos): {m3(b.input - b.streetIn)}</li>
            <li>Infiltra: {pct(b.infiltrated, b.input)}</li>
            <li>Captada por rejilla: {pct(b.drained, b.input)}</li>
            <li>Sale a la calle: {m3(b.streetOut)}</li>
            <li>Ingresa desde la calle: {m3(b.streetIn)}</li>
            <li>Queda acumulada al final: {m3(b.stored)}</li>
            <li className="text-slate-500">Error de balance: {b.errorPct.toFixed(2)} %</li>
          </ul>
        </>
      )}
    </div>
  )
}
