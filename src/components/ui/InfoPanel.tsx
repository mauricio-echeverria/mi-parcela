import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { Card, Row, PropertyInfo, PropertySummary, Selectable } from '../../logic/info'
import { FEATURES } from '../../config/features'

/**
 * Información de solo lectura. Todo se obtiene de PropertyInfo (calculado desde la configuración),
 * sin formularios de edición. Las secciones se agrupan por categoría y se pliegan individualmente.
 */

export function RowsList({ rows }: { rows: Row[] }) {
  return (
    <dl className="grid grid-cols-[1fr_auto] gap-x-3 gap-y-1 text-xs">
      {rows.map((r) => (
        <div key={r.label} className="contents">
          <dt className="text-slate-600">{r.label}</dt>
          <dd className="text-right font-medium tabular-nums text-slate-900">{r.value}</dd>
        </div>
      ))}
    </dl>
  )
}

function CardBody({ card }: { card: Card }) {
  return (
    <div className="space-y-3">
      <RowsList rows={card.rows} />
      {card.groups?.map((g) => (
        <div key={g.title}>
          <div className="mb-1 text-[11px] font-semibold text-slate-500">{g.title}</div>
          <RowsList rows={g.rows} />
        </div>
      ))}
    </div>
  )
}

/** Sección plegable. Si queda resaltada (selección en escena), se abre y se lleva a la vista. */
function Collapsible({
  id,
  title,
  highlighted = false,
  defaultOpen = true,
  nested = false,
  children,
}: {
  id: string
  title: string
  highlighted?: boolean
  defaultOpen?: boolean
  nested?: boolean
  children: ReactNode
}) {
  const [open, setOpen] = useState(defaultOpen)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (highlighted) {
      setOpen(true)
      ref.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
    }
  }, [highlighted])
  return (
    <div
      ref={ref}
      id={`info-${id}`}
      className={`${nested ? 'py-1.5 pl-2' : 'border-t border-slate-200 py-2'} ${
        highlighted ? 'rounded-md bg-amber-50 ring-1 ring-amber-300' : ''
      }`}
    >
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className={`flex w-full items-center justify-between text-left font-semibold text-slate-600 ${
          nested ? 'text-[11px] text-slate-700' : 'text-xs uppercase tracking-wider'
        }`}
      >
        {title}
        <span className={`text-slate-400 transition-transform ${open ? 'rotate-90' : ''}`}>›</span>
      </button>
      {open && <div className="mt-2">{children}</div>}
    </div>
  )
}

const SEGMENT_COLORS = ['bg-slate-700', 'bg-emerald-600', 'bg-sky-500', 'bg-amber-500', 'bg-violet-500', 'bg-rose-500', 'bg-teal-600', 'bg-orange-500']

const fmtArea = (v: number) => `${v.toLocaleString('es-CL', { maximumFractionDigits: 1 })} m²`

function SummaryBlock({ s }: { s: PropertySummary }) {
  const segTotal = s.segments.reduce((sum, seg) => sum + seg.area, 0)
  const denom = Math.max(s.lotArea, segTotal) || 1
  const bedrooms = s.levels.ground.bedrooms + s.levels.upper.bedrooms
  const baths = s.levels.ground.baths + s.levels.upper.baths
  const mismatch = bedrooms !== s.levels.configured.bedrooms || baths !== s.levels.configured.baths
  return (
    <section className="space-y-3 border-b border-slate-200 pb-3">
      <div className="grid grid-cols-2 gap-2 text-xs">
        <Stat label="Terreno" value={fmtArea(s.lotArea)} />
        <Stat label="Construida" value={fmtArea(s.builtArea)} />
        <Stat label="Ocupada" value={`${fmtArea(s.occupiedArea)} · ${s.occupancyPct.toFixed(1)} %`} />
        <Stat label="Libre" value={fmtArea(s.freeArea)} />
      </div>

      <div>
        <div className="mb-1 text-[11px] font-semibold text-slate-500">Huella por elemento (% del terreno)</div>
        <div className="flex h-3 w-full overflow-hidden rounded-full bg-slate-100" role="img" aria-label="Distribución de la superficie del terreno">
          {s.segments.map((seg, i) => (
            <div key={seg.id} className={SEGMENT_COLORS[i % SEGMENT_COLORS.length]} style={{ width: `${(seg.area / denom) * 100}%` }} title={`${seg.label}: ${fmtArea(seg.area)}`} />
          ))}
        </div>
        <ul className="mt-2 space-y-0.5 text-[11px] text-slate-600">
          {s.segments.map((seg, i) => (
            <li key={seg.id} className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5">
                <span className={`inline-block h-2 w-2 rounded-sm ${SEGMENT_COLORS[i % SEGMENT_COLORS.length]}`} />
                {seg.label}
              </span>
              <span className="tabular-nums">
                {fmtArea(seg.area)} · {((seg.area / denom) * 100).toFixed(1)} %
              </span>
            </li>
          ))}
        </ul>
      </div>

      <div>
        <div className="mb-1 text-[11px] font-semibold text-slate-500">Dormitorios y baños por nivel</div>
        <dl className="grid grid-cols-[1fr_auto_auto] gap-x-3 gap-y-0.5 text-xs">
          <dt />
          <dd className="text-[10px] uppercase text-slate-500">Dorm.</dd>
          <dd className="text-[10px] uppercase text-slate-500">Baños</dd>
          <dt className="text-slate-600">Primer piso</dt>
          <dd className="tabular-nums">{s.levels.ground.bedrooms}</dd>
          <dd className="tabular-nums">{s.levels.ground.baths}</dd>
          <dt className="text-slate-600">Segundo piso</dt>
          <dd className="tabular-nums">{s.levels.upper.bedrooms}</dd>
          <dd className="tabular-nums">{s.levels.upper.baths}</dd>
          <dt className="font-medium text-slate-800">Total en recintos</dt>
          <dd className="font-medium tabular-nums">{bedrooms}</dd>
          <dd className="font-medium tabular-nums">{baths}</dd>
          <dt className="text-slate-600">Configurado</dt>
          <dd className="tabular-nums">{s.levels.configured.bedrooms}</dd>
          <dd className="tabular-nums">{s.levels.configured.baths}</dd>
        </dl>
        {mismatch && (
          <p className="mt-1.5 rounded-md bg-amber-50 px-2 py-1 text-[11px] leading-snug text-amber-800">
            Los recintos no coinciden con la configuración. El segundo piso suma un dormitorio y un baño que el primer piso ya cubre como dormitorio principal y baño en suite: revisar antes de decidir.
          </p>
        )}
      </div>
    </section>
  )
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg bg-slate-50 px-2.5 py-1.5">
      <div className="text-[10px] uppercase tracking-wide text-slate-500">{label}</div>
      <div className="font-semibold tabular-nums text-slate-900">{value}</div>
    </div>
  )
}

/** Sección de la categoría que corresponde a cada elemento seleccionable. */
function sectionKey(sel: Selectable | null): string | null {
  if (!sel) return null
  if (sel === 'house' || sel === 'upperFloor') return 'house'
  if (sel === 'solarGround') return 'solar'
  if (sel.startsWith('orchard')) return 'orchard'
  return sel
}

interface InfoPanelProps {
  info: PropertyInfo
  open: boolean
  onToggle: () => void
  /** Elemento seleccionado en la escena o en el plano; se resalta su sección. */
  selected?: Selectable | null
}

export function InfoPanel({ info, open, onToggle, selected = null }: InfoPanelProps) {
  if (!open) {
    return (
      <aside className="flex w-10 shrink-0 flex-col items-center border-l border-slate-200 bg-white py-3">
        <button onClick={onToggle} className="rounded-md border border-slate-300 px-1.5 py-2 text-[11px] text-slate-700 hover:bg-slate-50" title="Mostrar información">
          Info
        </button>
      </aside>
    )
  }
  const hl = sectionKey(selected)
  const houseCard = info.house
  const upper = info.cards.upperFloor
  const groupRows = (card: Card, title: string) => card.groups?.find((g) => g.title === title)?.rows ?? []
  const terraceRows = [
    ...upper.rows.filter((r) => r.label === 'Terraza'),
    ...groupRows(upper, 'Equipamiento').filter((r) => r.label === 'Terraza'),
  ]

  return (
    <aside className="flex w-72 shrink-0 flex-col border-l border-slate-200 bg-white">
      <div className="flex items-center justify-between border-b border-slate-200 px-4 py-2.5">
        <span className="text-sm font-semibold">Información de la propiedad</span>
        <button onClick={onToggle} className="rounded-md px-2 py-0.5 text-xs text-slate-600 hover:bg-slate-100">
          Ocultar
        </button>
      </div>
      <div className="min-h-0 flex-1 overflow-auto px-4 pb-6">
        <div className="pt-3">
          <SummaryBlock s={info.summary} />
        </div>

        <div className="pt-1 text-[10px] font-semibold uppercase tracking-widest text-slate-400">Terreno</div>
        <Collapsible id="lot" title={info.lot.title} defaultOpen={false}>
          <CardBody card={info.lot} />
        </Collapsible>

        <div className="pt-2 text-[10px] font-semibold uppercase tracking-widest text-slate-400">Vivienda</div>
        <Collapsible id="house" title={houseCard.title} highlighted={hl === 'house'}>
          <div className="space-y-1">
            <Collapsible id="house-general" title="Información general" nested>
              <RowsList rows={houseCard.rows} />
            </Collapsible>
            <Collapsible id="house-ground" title="Primer piso" nested>
              <div className="space-y-2">
                {houseCard.groups?.filter((g) => g.title.startsWith('Ala')).map((g) => (
                  <div key={g.title}>
                    <div className="mb-1 text-[11px] font-semibold text-slate-500">{g.title}</div>
                    <RowsList rows={g.rows} />
                  </div>
                ))}
              </div>
            </Collapsible>
            <Collapsible id="house-upper" title="Segundo piso" nested defaultOpen={false}>
              <CardBody card={upper} />
            </Collapsible>
            <Collapsible id="house-rooms" title="Recintos" nested defaultOpen={false}>
              <RowsList rows={groupRows(houseCard, 'Recintos')} />
            </Collapsible>
            <Collapsible id="house-terrace" title="Terraza" nested defaultOpen={false}>
              <RowsList rows={terraceRows} />
            </Collapsible>
          </div>
        </Collapsible>

        <div className="pt-2 text-[10px] font-semibold uppercase tracking-widest text-slate-400">Exterior</div>
        <Collapsible id="pool" title={info.pool.title} highlighted={hl === 'pool'}>
          <CardBody card={info.pool} />
        </Collapsible>
        <Collapsible id="quincho" title={info.quincho.title} highlighted={hl === 'quincho'}>
          <CardBody card={info.quincho} />
        </Collapsible>
        <Collapsible id="poolLounge" title={info.poolLounge.title} defaultOpen={false}>
          <CardBody card={info.poolLounge} />
        </Collapsible>
        <Collapsible id="fence" title={info.fence.title} defaultOpen={false}>
          <CardBody card={info.fence} />
        </Collapsible>
        <Collapsible id="landscape" title={info.landscape.title} defaultOpen={false}>
          <CardBody card={info.landscape} />
        </Collapsible>
        <Collapsible id="orchard" title={info.orchard.title} highlighted={hl === 'orchard'} defaultOpen={false}>
          <CardBody card={info.orchard} />
        </Collapsible>

        <div className="pt-2 text-[10px] font-semibold uppercase tracking-widest text-slate-400">Accesos</div>
        <Collapsible id="vehicleFence" title={info.vehicleFence.title} defaultOpen={false}>
          <CardBody card={info.vehicleFence} />
        </Collapsible>
        <Collapsible id="parking" title={info.parking.title} highlighted={hl === 'parking'}>
          <CardBody card={info.parking} />
        </Collapsible>

        <div className="pt-2 text-[10px] font-semibold uppercase tracking-widest text-slate-400">Servicios técnicos</div>
        <Collapsible id="toolShed" title={info.cards.toolShed.title} highlighted={hl === 'toolShed'} defaultOpen={false}>
          <CardBody card={info.cards.toolShed} />
        </Collapsible>
        <Collapsible id="waterStorage" title={info.cards.waterStorage.title} highlighted={hl === 'waterStorage'} defaultOpen={false}>
          <CardBody card={info.cards.waterStorage} />
        </Collapsible>
        {FEATURES.solar && (
          <Collapsible id="solar" title={info.solar.title} highlighted={hl === 'solar'} defaultOpen={false}>
            <CardBody card={info.solar} />
          </Collapsible>
        )}

        <p className="mt-4 text-[11px] leading-relaxed text-slate-500">
          Medidas en metros y superficies en metros cuadrados. Los valores se calculan desde la configuración del proyecto y se actualizan con cada cambio.
        </p>
      </div>
    </aside>
  )
}

/** Ficha contextual del elemento seleccionado, sobre la escena. */
export function SelectionCard({ card, onClose, children }: { card: Card; onClose: () => void; children?: ReactNode }) {
  return (
    <div className="absolute left-3 top-3 z-10 max-h-[80%] w-64 overflow-auto rounded-xl border border-slate-200 bg-white/95 p-3 text-slate-900 shadow-lg backdrop-blur">
      <div className="mb-2 flex items-center justify-between">
        <span className="text-sm font-semibold">{card.title}</span>
        <button onClick={onClose} aria-label="Cerrar ficha" className="rounded px-1.5 text-lg leading-none text-slate-500 hover:bg-slate-100">
          ×
        </button>
      </div>
      <CardBody card={card} />
      {children}
    </div>
  )
}
