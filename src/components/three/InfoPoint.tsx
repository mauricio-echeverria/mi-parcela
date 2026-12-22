// Punto informativo reutilizable de la escena: un botón "i" con ficha compacta de solo lectura.
// Se usa para el cierre de panderetas y podrá reutilizarse en otros sectores de la propiedad.

import { useState } from 'react'
import { Html } from '@react-three/drei'

export interface InfoRow {
  label: string
  value: string
}

export interface InfoCardData {
  title: string
  description: string
  traits?: InfoRow[]
  dimensions?: InfoRow[]
  note?: string
  /** Esquema opcional del módulo: ancho, altura total y cantidad de placas. */
  schematic?: { module: number; height: number; plates: number }
  /** Acción opcional de la ficha, por ejemplo «Ver demostración». */
  action?: { label: string; run: () => void }
}

/** Esquema simple de un módulo de hormigón con sus medidas (referencia). */
function ModuleSchematic({ module, height, plates }: { module: number; height: number; plates: number }) {
  const W = 180
  const H = 150
  const pad = 22
  const plateH = (H - 2 * pad) / plates
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="mx-auto h-auto w-full max-w-[200px]" role="img" aria-label="Esquema del módulo de hormigón">
      <rect x={pad} y={pad} width={W - 2 * pad} height={H - 2 * pad} fill="#ececE6" stroke="#64748b" strokeWidth="1" />
      {Array.from({ length: plates - 1 }, (_, i) => (
        <line key={i} x1={pad} x2={W - pad} y1={pad + plateH * (i + 1)} y2={pad + plateH * (i + 1)} stroke="#7d7d78" strokeWidth="1" />
      ))}
      <line x1={pad} x2={W - pad} y1={H - 10} y2={H - 10} stroke="#1f2937" strokeWidth="1" />
      <text x={W / 2} y={H - 1} textAnchor="middle" fontSize="10" fill="#1f2937">{`${module.toLocaleString('es-CL')} m`}</text>
      <line x1={pad - 8} x2={pad - 8} y1={pad} y2={H - pad} stroke="#1f2937" strokeWidth="1" />
      <text x={pad - 12} y={H / 2} textAnchor="middle" fontSize="10" fill="#1f2937" transform={`rotate(-90 ${pad - 12} ${H / 2})`}>
        {`${height.toLocaleString('es-CL')} m`}
      </text>
    </svg>
  )
}

/** Punto informativo en una posición de la escena. `position` está en coordenadas del plano. */
export function InfoPoint({ position, card }: { position: [number, number, number]; card: InfoCardData }) {
  const [open, setOpen] = useState(false)
  return (
    <Html position={position} center zIndexRange={[20, 0]}>
      <div className="relative" data-capture="info">
        <button
          type="button"
          aria-label={`Información: ${card.title}`}
          aria-expanded={open}
          onClick={(e) => {
            e.stopPropagation()
            setOpen((v) => !v)
          }}
          className="pointer-events-auto flex h-6 w-6 items-center justify-center rounded-full border border-slate-700 bg-white text-xs font-semibold italic text-slate-800 shadow-md hover:bg-slate-100"
        >
          i
        </button>
        {open && (
          <div
            role="dialog"
            aria-label={card.title}
            className="pointer-events-auto absolute left-8 top-0 max-h-[70vh] w-72 overflow-y-auto rounded-lg border border-slate-200 bg-white p-3 text-left text-[11px] text-slate-800 shadow-xl"
            onPointerDown={(e) => e.stopPropagation()}
          >
            <div className="mb-1 flex items-start justify-between gap-2">
              <div className="text-xs font-semibold">{card.title}</div>
              <button type="button" aria-label="Cerrar ficha" onClick={() => setOpen(false)} className="text-slate-500 hover:text-slate-900">
                ✕
              </button>
            </div>
            <p className="mb-2 text-slate-600">{card.description}</p>
            {card.schematic && <ModuleSchematic {...card.schematic} />}
            {card.traits && card.traits.length > 0 && (
              <dl className="mt-2 space-y-1">
                {card.traits.map((r) => (
                  <div key={r.label} className="flex justify-between gap-3 border-b border-slate-100 pb-0.5">
                    <dt className="text-slate-500">{r.label}</dt>
                    <dd className="text-right font-medium">{r.value}</dd>
                  </div>
                ))}
              </dl>
            )}
            {card.dimensions && card.dimensions.length > 0 && (
              <>
                <div className="mt-2 text-[10px] font-semibold uppercase tracking-wide text-slate-500">Dimensiones</div>
                <dl className="mt-1 space-y-1">
                  {card.dimensions.map((r) => (
                    <div key={r.label} className="flex justify-between gap-3 border-b border-slate-100 pb-0.5">
                      <dt className="text-slate-500">{r.label}</dt>
                      <dd className="text-right font-medium">{r.value}</dd>
                    </div>
                  ))}
                </dl>
              </>
            )}
            {card.action && (
              <button
                type="button"
                onClick={card.action.run}
                className="mt-2 w-full rounded-md bg-slate-900 px-2 py-1 text-[11px] font-medium text-white hover:bg-slate-700"
              >
                {card.action.label}
              </button>
            )}
            {card.note && <p className="mt-2 text-[10px] italic text-slate-500">{card.note}</p>}
          </div>
        )}
      </div>
    </Html>
  )
}
