import { techScreenGeometry } from '../../logic/technical'
import { circulationFor } from '../../logic/circulation'
import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { captureBridge, inspectPlanSvg } from '../../export/capture'
import { readinessProblems } from '../../export/protocol'
import {
  visibleElements,
  computeAccess,
  computeFence,
  computeHouse,
  computeParking,
  computePool,
  computeServices,
  computeSolar,
  computeTrees,
  elementSize,
  futureZone,
  computeUpperFloor,
  quinchoSize,
  rectD,
  rectW,
  toWorld,
  toWorldRect,
  worldFootprint,
  type Room,
} from '../../logic/geometry'
import type { ElementId, Placement, ProjectState, Rect, ScenarioId } from '../../types'
import type { Measure, Selectable } from '../../logic/info'
import { computeManeuvers } from '../../logic/info'
import { VEHICLES } from '../../logic/maneuver'
import { FEATURES } from '../../config/features'
import { DIMENSIONS } from '../../config/defaults'
import { LANDSCAPE_PLAN, SPECIES } from '../../logic/landscape'
import { BOTANICAL_PLANTER } from '../../logic/botanical'
import { ORCHARD_PLAN, ORCHARD_SPECIES, isOrchardTree, orchardTreeIndex, orchardTrees, treeDims, type Growth, type OrchardGroup, type Pipe } from '../../logic/orchard'

/** Color de cada trayectoria de maniobra en el plano. */
const MANEUVER_COLORS: Record<'car' | 'suv' | 'pickup', string> = { car: '#2563eb', suv: '#059669', pickup: '#dc2626' }

interface Props {
  state: ProjectState
  scenarioId: ScenarioId
  onMove: (id: ElementId, p: Placement) => void
  measures: Measure[]
  showMeasures: boolean
  selected: Selectable | null
  onSelect: (s: Selectable | null) => void
  /** Huerto: etapa de crecimiento (tamaño de copas) y líneas de riego visibles. */
  orchardGrowth?: Growth
  showIrrigation?: boolean
  /** Exportación PDF: id de la solicitud de captura aplicada en este render (null fuera de la exportación). */
  captureToken?: string | null
}

/** Margen alrededor del terreno, en metros, para cotas y textos. */
const PAD = 12
const SNAP = 0.5
const snap = (v: number) => Math.round(v / SNAP) * SNAP

const COLORS = {
  lawn: '#eef3e6',
  lawnEdge: '#3f4a3c',
  house: '#f4f1ea',
  houseSocial: '#fbf8f1',
  houseWall: '#1f2937',
  deck: '#e8d9bf',
  water: '#9ad7ea',
  waterLine: '#5fb3d3',
  pathPed: '#e9e1cf',
  driveway: '#cfc6b4',
  roof: '#2b2f33',
  quincho: '#f1e4cc',
  parking: '#c9ced4',
  car: '#334155',
  carGlass: '#8fb8cc',
  fenceFront: '#1f2937',
  fenceSide: '#6b7280',
  tree: '#4d7c0f',
  shrub: '#84a548',
  well: '#0ea5e9',
  septic: '#a16207',
  panel: '#1d3557',
  futureFill: 'rgba(245, 158, 11, 0.08)',
  future: '#b45309',
  dim: '#334155',
}

/** Desplazamiento de la etiqueta de una cota, en metros de plano. */
function labelOffset(side: Measure['side']): { x: number; z: number } {
  switch (side) {
    case 'above':
      return { x: 0, z: 1 }
    case 'below':
      return { x: 0, z: -1.1 }
    case 'left':
      return { x: -1.3, z: 0 }
    case 'right':
      return { x: 1.3, z: 0 }
  }
}

/** Copa por grupo de especies en el plano: cítricos perennes en verde oscuro; caducifolios en tonos claros. */
const ORCHARD_CROWN: Record<OrchardGroup, string> = { 'cítricos': '#3f7d3a', caducifolios: '#8fae62', semicaducifolios: '#9aa35a' }
const ORCHARD_PIPE: Record<Pipe['kind'], { color: string; width: number }> = {
  principal: { color: '#1d4e89', width: 0.22 },
  secundaria: { color: '#2a6fb0', width: 0.16 },
  lateral: { color: '#3b8ed0', width: 0.09 },
}

/** Huerto en el plano: suelo con cobertura orgánica, senderos, alcorques, copas según la etapa y, si se pide, riego. */
function OrchardLayer({ scenarioId, growth, showIrrigation, pick }: { scenarioId: ScenarioId; growth: Growth; showIrrigation: boolean; pick: (s: Selectable) => (e: React.MouseEvent) => void }) {
  const plan = ORCHARD_PLAN[scenarioId]
  const trees = orchardTrees(scenarioId)
  const f = plan.frame
  return (
    <g>
      <rect x={f.x0} y={f.z0} width={f.x1 - f.x0} height={f.z1 - f.z0} fill="#8b6f57" fillOpacity={0.5} onClick={pick('orchard')} style={{ cursor: 'pointer' }} />
      {plan.paths.map((r, i) => (
        <rect key={`op${i}`} x={r.x0} y={r.z0} width={r.x1 - r.x0} height={r.z1 - r.z0} fill="#d9d2c3" />
      ))}
      {trees.map((t) => (
        <circle key={`oa${t.id}`} cx={t.x} cy={t.z} r={0.9} fill="#4a3526" opacity={0.7} />
      ))}
      {showIrrigation && (
        <g fill="none" strokeLinecap="round" strokeLinejoin="round">
          {plan.pipes.map((p, i) => (
            <polyline key={`opp${i}`} points={p.points.map((q) => `${q.x},${q.z}`).join(' ')} stroke={ORCHARD_PIPE[p.kind].color} strokeWidth={ORCHARD_PIPE[p.kind].width} />
          ))}
          {plan.valves.map((v, i) => (
            <rect key={`opv${i}`} x={v.x - 0.4} y={v.z - 0.4} width={0.8} height={0.8} fill={v.kind === 'general' ? '#dc2626' : '#f59e0b'} stroke="#1f2937" strokeWidth={0.06} />
          ))}
          {trees.flatMap((t) =>
            [-0.7, 0.7].map((dx, k) => <circle key={`oe${t.id}-${k}`} cx={t.x + dx} cy={t.z} r={0.14} fill="#0b3d91" />),
          )}
        </g>
      )}
      {trees.map((t) => {
        const sp = ORCHARD_SPECIES[t.species]
        const d = treeDims(sp, growth)
        return (
          <g key={`ot${t.id}`} onClick={pick(`orchard:${t.id}`)} style={{ cursor: 'pointer' }}>
            <circle cx={t.x} cy={t.z} r={d.crown} fill={ORCHARD_CROWN[sp.group]} opacity={0.85} />
            <circle cx={t.x} cy={t.z} r={0.22} fill="#3f2d1f" />
          </g>
        )
      })}
    </g>
  )
}

export function Plan2D({ state, scenarioId, onMove, measures, showMeasures, selected, onSelect, orchardGrowth = 'adultos', showIrrigation = false, captureToken = null }: Props) {
  const sc = state.scenarios[scenarioId]
  const shared = state.shared
  const W = sc.width
  const D = sc.depth
  const svgRef = useRef<SVGSVGElement>(null)

  // Exportación PDF: confirma la solicitud cuando el SVG ya muestra el terreno, la distribución y las cotas pedidas.
  useLayoutEffect(() => {
    if (!captureToken) return
    let raf = 0
    const check = () => {
      const ch = captureBridge.channel
      const svg = svgRef.current
      if (!svg || ch.current?.id !== captureToken) return
      const report = inspectPlanSvg(svg, ch.current.expected)
      const problems = readinessProblems(ch.current.expected, captureToken, report)
      ch.progress(captureToken, problems)
      if (problems.length) raf = requestAnimationFrame(check)
      else ch.confirm(report)
    }
    raf = requestAnimationFrame(check)
    return () => cancelAnimationFrame(raf)
  })
  const [drag, setDrag] = useState<{ id: ElementId; grabX: number; grabZ: number } | null>(null)
  const [measure, setMeasure] = useState<{ a?: { x: number; z: number }; b?: { x: number; z: number } }>({})
  const [measuring, setMeasuring] = useState(false)
  const [zoom, setZoom] = useState<'lot' | 'site'>('site')

  const geo = useMemo(() => {
    const house = computeHouse(shared.house)
    const parking = computeParking(shared, sc.parkingAisle)
    const access = computeAccess(shared, sc)
    const fence = computeFence(sc)
    const solar = computeSolar(shared)
    const services = computeServices(shared, sc)
    const trees = computeTrees(shared, sc)
    const pool = computePool(shared)
    const future = futureZone(shared, sc)
    return { house, parking, access, fence, solar, services, trees, pool, future }
  }, [shared, sc])

  /** Ventana visible del plano (en coordenadas de pantalla del SVG). */
  const viewBox = useMemo(() => {
    if (zoom === 'lot') return { x: -PAD, y: -PAD, w: W + 2 * PAD, h: D + 2 * PAD }
    const rs = [
      ...visibleElements(shared).flatMap((id) => worldFootprint(id, shared, sc)),
      ...geo.access.driveway,
      ...geo.access.paths.flatMap((p) => p.rects),
    ]
    const minX = Math.min(...rs.map((r) => r.x0), ...geo.fence.gates.map((g) => g.x0)) - 7
    const maxX = Math.max(...rs.map((r) => r.x1), ...geo.fence.gates.map((g) => g.x1)) + 7
    const maxZ = Math.max(...rs.map((r) => r.z1)) + 7
    const minZ = -6
    return { x: minX, y: D - maxZ, w: maxX - minX, h: maxZ - minZ }
  }, [zoom, W, D, shared, sc, geo])

  /** Coordenadas del terreno a partir de un evento del puntero, considerando el ajuste 'meet'. */
  const toPlan = (clientX: number, clientY: number) => {
    const el = svgRef.current
    if (!el) return { x: 0, z: 0 }
    const r = el.getBoundingClientRect()
    const scale = Math.min(r.width / viewBox.w, r.height / viewBox.h)
    const offX = (r.width - viewBox.w * scale) / 2
    const offY = (r.height - viewBox.h * scale) / 2
    const x = viewBox.x + (clientX - r.left - offX) / scale
    const yScreen = viewBox.y + (clientY - r.top - offY) / scale
    return { x, z: D - yScreen }
  }

  const beginDrag = (id: ElementId, e: React.PointerEvent) => {
    if (measuring) return
    e.stopPropagation()
    const p = toPlan(e.clientX, e.clientY)
    const cur = sc.layout[id]
    setDrag({ id, grabX: p.x - cur.x, grabZ: p.z - cur.z })
    ;(e.target as Element).setPointerCapture?.(e.pointerId)
  }

  const onPointerMove = (e: React.PointerEvent) => {
    if (!drag) return
    const p = toPlan(e.clientX, e.clientY)
    onMove(drag.id, { ...sc.layout[drag.id], x: snap(p.x - drag.grabX), z: snap(p.z - drag.grabZ) })
  }

  const sel = (s: Selectable) => (e: React.MouseEvent) => {
    e.stopPropagation()
    onSelect(s)
  }

  const onCanvasClick = (e: React.MouseEvent) => {
    if (!measuring) {
      onSelect(null)
      return
    }
    const p = toPlan(e.clientX, e.clientY)
    const pt = { x: snap(p.x), z: snap(p.z) }
    setMeasure((m) => (!m.a || m.b ? { a: pt } : { a: m.a, b: pt }))
  }

  const footprints = visibleElements(shared).map((id) => ({ id, rects: worldFootprint(id, shared, sc) }))
  /** Rectángulos del mundo que ocupa cada elemento seleccionable. */
  const sw = () => footprints.find((f) => f.id === 'house')?.rects ?? []
  const selectionRects = (s: Selectable): Rect[] => {
    if (isOrchardTree(s)) {
      const t = orchardTrees(scenarioId)[orchardTreeIndex(s)]
      if (!t) return []
      const r = treeDims(ORCHARD_SPECIES[t.species], orchardGrowth).crown
      return [{ x0: t.x - r, z0: t.z - r, x1: t.x + r, z1: t.z + r }]
    }
    switch (s) {
      case 'orchard':
        return state.distribution === 'V2' ? [ORCHARD_PLAN[scenarioId].frame] : []
      case 'house':
        return sw()
      case 'paths':
        return [...geo.access.driveway, ...geo.access.paths.flatMap((p) => p.rects)]
      case 'future':
        return geo.future ? [geo.future] : []
      case 'upperFloor': {
        const u = computeUpperFloor(shared.house)
        return u.enabled ? [toWorldRect(u.footprint, sc.layout.house, house.w, house.d)] : []
      }
      case 'techScreen':
        return state.distribution === 'V2' ? [techScreenGeometry(state, scenarioId).screen] : []
      default:
        return worldFootprint(s, shared, sc)
    }
  }
  const measured = measure.a && measure.b ? Math.hypot(measure.b.x - measure.a.x, measure.b.z - measure.a.z) : null

  /** Texto orientado correctamente dentro del grupo invertido (z crece hacia arriba). */
  const Label = ({ x, z, size, children, weight = 500, color = '#0f172a', anchor = 'middle' }: { x: number; z: number; size: number; children: React.ReactNode; weight?: number; color?: string; anchor?: 'middle' | 'start' | 'end' }) => (
    <text
      x={x}
      y={z}
      transform={`translate(${x} ${z}) scale(1 -1) translate(${-x} ${-z})`}
      fontSize={size}
      fontWeight={weight}
      fill={color}
      textAnchor={anchor}
      dominantBaseline="middle"
      style={{ pointerEvents: 'none', fontFamily: 'system-ui, sans-serif' }}
    >
      {children}
    </text>
  )

  const house = geo.house
  const hp = sc.layout.house
  const houseW = house.w
  const houseD = house.d
  const hWorld = (x: number, z: number) => toWorld({ x, z }, hp, houseW, houseD)
  const roomRect = (r: Room) => toWorldRect(r.rect, hp, houseW, houseD)

  const poolPlace = sc.layout.pool
  const poolW = geo.pool.w
  const poolD = geo.pool.d
  const poolWorld = (x: number, z: number) => toWorld({ x, z }, poolPlace, poolW, poolD)
  const poolRect = (r: { x0: number; z0: number; x1: number; z1: number }) => {
    const a = poolWorld(r.x0, r.z0)
    const b = poolWorld(r.x1, r.z1)
    return { x0: Math.min(a.x, b.x), z0: Math.min(a.z, b.z), x1: Math.max(a.x, b.x), z1: Math.max(a.z, b.z) }
  }
  const quinchoPlace = sc.layout.quincho
  const q = quinchoSize(shared.quincho.area)
  const quinchoWorld = (x: number, z: number) => toWorld({ x, z }, quinchoPlace, q.w, q.d)

  const parkingPlace = sc.layout.parking
  const parking = geo.parking
  const parkingWorld = (x: number, z: number) => toWorld({ x, z }, parkingPlace, parking.w, parking.d)
  const parkingRect = (r: { x0: number; z0: number; x1: number; z1: number }) => {
    const a = parkingWorld(r.x0, r.z0)
    const b = parkingWorld(r.x1, r.z1)
    return { x0: Math.min(a.x, b.x), z0: Math.min(a.z, b.z), x1: Math.max(a.x, b.x), z1: Math.max(a.z, b.z) }
  }

  const carWidth = 1.8
  const carLength = 4.3
  const gates = geo.fence.gates

  return (
    <div className="flex h-full flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-slate-600">
        <div className="text-xs text-slate-500">Selecciona un elemento para ver su ficha · arrastra para mover · cuadrícula de 0,5 m</div>
        <div className="flex items-center gap-2">
          <div className="flex rounded-md border border-slate-300 bg-white p-0.5">
            {(['site', 'lot'] as const).map((z) => (
              <button
                key={z}
                onClick={() => setZoom(z)}
                className={`rounded px-2 py-0.5 ${zoom === z ? 'bg-slate-900 text-white' : 'text-slate-600'}`}
              >
                {z === 'site' ? 'Zona de la vivienda' : 'Terreno completo'}
              </button>
            ))}
          </div>
          <button
            className={`rounded-md border px-2 py-1 ${measuring ? 'border-amber-500 bg-amber-50 text-amber-800' : 'border-slate-300 bg-white'}`}
            onClick={() => {
              setMeasuring((m) => !m)
              setMeasure({})
            }}
          >
            {measuring ? 'Medición activa (clic en dos puntos)' : 'Medir distancia'}
          </button>
          {measured !== null && <span>Distancia: <b>{measured.toFixed(2)} m</b></span>}
        </div>
      </div>

      <div className="relative min-h-0 flex-1 overflow-hidden rounded-xl border border-slate-200 bg-[#f7f5ef]">
        <svg
          ref={svgRef}
          data-capture-request={captureToken ?? undefined}
          data-scenario={scenarioId}
          data-distribution={state.distribution}
          data-show-measures={showMeasures ? '1' : '0'}
          data-measures-expected={showMeasures ? measures.length : 0}
          viewBox={`${viewBox.x} ${viewBox.y} ${viewBox.w} ${viewBox.h}`}
          preserveAspectRatio="xMidYMid meet"
          className={`h-full w-full select-none ${measuring ? 'cursor-crosshair' : drag ? 'cursor-grabbing' : ''}`}
          onPointerMove={onPointerMove}
          onPointerUp={() => setDrag(null)}
          onPointerLeave={() => setDrag(null)}
          onClick={onCanvasClick}
        >
          <g transform={`translate(0 ${D}) scale(1 -1)`}>
            {/* 1. Terreno y césped */}
            <rect x={0} y={0} width={W} height={D} fill={COLORS.lawn} stroke={COLORS.lawnEdge} strokeWidth={0.35} />
            <rect x={0.8} y={0.8} width={W - 1.6} height={D - 1.6} fill="none" stroke={COLORS.shrub} strokeWidth={0.3} strokeDasharray="0.6 0.8" />
            {/* Áreas reservadas para ampliaciones futuras (distribución activa) */}
            {sc.reserved.map((r) => (
              <rect key={r.id} x={r.x0} y={r.z0} width={r.x1 - r.x0} height={r.z1 - r.z0} fill="#a3c48a" fillOpacity={0.22} stroke="#4d7c3a" strokeWidth={0.3} strokeDasharray="1 0.6" />
            ))}

            {/* 2. Zona de ampliación futura (referencia, no construida) */}
            {geo.future && (
              <rect
                x={geo.future.x0}
                y={geo.future.z0}
                width={rectW(geo.future)}
                height={rectD(geo.future)}
                fill={COLORS.futureFill}
                stroke={COLORS.future}
                strokeWidth={0.2}
                strokeDasharray="0.8 0.5"
              />
            )}

            {/* 3. Pavimentos: acceso vehicular y caminos peatonales */}
            {geo.access.apron.map((r, i) => (
              <rect key={`ap${i}`} x={r.x0} y={r.z0} width={rectW(r)} height={rectD(r)} fill="#d9d6cc" />
            ))}
            {geo.access.driveway.map((r, i) => (
              <rect key={`dw${i}`} x={r.x0} y={r.z0} width={rectW(r)} height={rectD(r)} fill={COLORS.driveway} />
            ))}
            {geo.access.paths.flatMap((p) =>
              p.rects.map((r, i) => (
                <rect key={`${p.id}${i}`} x={r.x0} y={r.z0} width={rectW(r)} height={rectD(r)} fill={COLORS.pathPed} />
              )),
            )}
            {/* V2: senderos secundarios de gravilla y recinto técnico (cerramiento con base de hormigón) */}
            {state.distribution === 'V2' &&
              circulationFor(state, scenarioId).secondary.flatMap((p) =>
                p.rects.map((r, i) => <rect key={`${p.id}${i}`} x={r.x0} y={r.z0} width={rectW(r)} height={rectD(r)} fill="#c9b28a" />),
              )}
            {state.distribution === 'V2' && (() => {
              const t = techScreenGeometry(state, scenarioId)
              return (
                <g>
                  <rect x={t.screen.x0} y={t.screen.z0} width={rectW(t.screen)} height={rectD(t.screen)} fill="#bdb7aa" stroke="#2f3439" strokeWidth={0.12} />
                  <rect x={t.equipment.x0} y={t.equipment.z0} width={rectW(t.equipment)} height={rectD(t.equipment)} fill="none" stroke="#2f3439" strokeWidth={0.08} strokeDasharray="0.4 0.3" />
                </g>
              )
            })()}

            {/* 4. Vegetación: cerco vivo y árboles con copa real (~2,6 m de diámetro) */}
            {shared.vegetation.hedge && state.distribution !== 'V2' &&
              geo.fence.segments.map((s, i) => (
                <line key={`hedge${i}`} x1={s.a.x} y1={s.a.z + (s.a.z === 0 ? 0.6 : s.a.z === D ? -0.6 : 0)} x2={s.b.x} y2={s.b.z + (s.b.z === 0 ? 0.6 : s.b.z === D ? -0.6 : 0)} stroke={COLORS.shrub} strokeWidth={0.6} strokeLinecap="round" opacity={0.45} />
              ))}
            {/* Paisajismo V2: jardineras y copas de la propuesta; V1 conserva los árboles originales */}
            {state.distribution === 'V2' &&
              LANDSCAPE_PLAN[scenarioId].planters.map((p, i) => (
                <rect key={`pj${i}`} x={p.x0} y={p.z0} width={p.x1 - p.x0} height={p.z1 - p.z0} fill="#b5afa2" />
              ))}
            {(state.distribution === 'V2'
              ? LANDSCAPE_PLAN[scenarioId].trees.map((t) => ({ x: t.x, z: t.z, s: SPECIES[t.species].crownAdult / 1.3 }))
              : geo.trees
            ).map((t, i) => (
              <g key={`t${i}`}>
                <circle cx={t.x} cy={t.z} r={1.3 * t.s} fill={COLORS.tree} opacity={0.8} />
                <circle cx={t.x} cy={t.z} r={0.25} fill="#3f2d1f" />
              </g>
            ))}

            {/* 4b. Huerto de árboles frutales (propuesta, solo V2) */}
            {state.distribution === 'V2' && <OrchardLayer scenarioId={scenarioId} growth={orchardGrowth} showIrrigation={showIrrigation} pick={sel} />}

            {/* 5. Vivienda: ala social y ala privada */}
            {geo.house.rooms.length > 0 && (
              <>
                {(() => {
                  const sw = [geo.house.socialWing, geo.house.privateWing].map((r) => toWorldRect(r, hp, houseW, houseD))
                  return (
                    <>
                      <path
                        d={houseOutline(house, hp, houseW, houseD)}
                        fill={COLORS.house}
                        stroke={COLORS.houseWall}
                        strokeWidth={0.35}
                        strokeLinejoin="miter"
                      />
                      <rect x={sw[0].x0} y={sw[0].z0} width={rectW(sw[0])} height={rectD(sw[0])} fill={COLORS.houseSocial} opacity={0.9} />
                      {house.rooms.map((r) => {
                        const rr = roomRect(r)
                        return (
                          <rect
                            key={r.id}
                            x={rr.x0 + 0.05}
                            y={rr.z0 + 0.05}
                            width={rectW(rr) - 0.1}
                            height={rectD(rr) - 0.1}
                            fill="none"
                            stroke="#94a3b8"
                            strokeWidth={0.08}
                          />
                        )
                      })}
                      {/* Ventanales hacia la terraza: línea gruesa azul claro sobre el muro norte del ala social */}
                      {house.exteriorWalls
                        .filter((w) => w.openings.some((o) => !o.door && o.width >= 2.5))
                        .map((w, i) => {
                          const a = hWorld(w.a.x, w.a.z)
                          const b = hWorld(w.b.x, w.b.z)
                          return <line key={`gw${i}`} x1={a.x} y1={a.z} x2={b.x} y2={b.z} stroke="#7dd3fc" strokeWidth={0.5} />
                        })}
                      {/* Segundo piso parcial (propuesta): huella superior punteada y terraza en voladizo */}
                      {(() => {
                        const up = computeUpperFloor(shared.house)
                        if (!up.enabled) return null
                        const uf = toWorldRect(up.footprint, hp, houseW, houseD)
                        const tr = toWorldRect(up.terrace, hp, houseW, houseD)
                        return (
                          <g>
                            <rect x={uf.x0} y={uf.z0} width={rectW(uf)} height={rectD(uf)} fill="none" stroke="#5b4636" strokeWidth={0.22} strokeDasharray="0.9 0.5" />
                            <rect x={tr.x0} y={tr.z0} width={rectW(tr)} height={rectD(tr)} fill="#e7d3b5" opacity={0.75} stroke="#7c5c35" strokeWidth={0.15} />
                          </g>
                        )
                      })()}
                    </>
                  )
                })()}
              </>
            )}

            {/* 6. Piscina: terraza (huella total), agua y escalones */}
            {footprints
              .filter((f) => f.id === 'pool')
              .map(() => {
                const deck = { x0: 0, z0: 0, x1: poolW, z1: poolD }
                const dr = poolRect(deck)
                const wr = poolRect(geo.pool.water)
                return (
                  <g key="pool" onPointerDown={(e) => beginDrag('pool', e)} onClick={sel('pool')} style={{ cursor: measuring ? 'crosshair' : 'move' }}>
                    <rect x={dr.x0} y={dr.z0} width={rectW(dr)} height={rectD(dr)} fill={COLORS.deck} stroke="#7c5c35" strokeWidth={0.2} />
                    <rect x={wr.x0} y={wr.z0} width={rectW(wr)} height={rectD(wr)} fill={COLORS.water} stroke={COLORS.waterLine} strokeWidth={0.25} />
                    {Array.from({ length: 3 }, (_, k) => {
                      const zz = wr.z0 + ((k + 1) * rectD(wr)) / 4
                      return <line key={k} x1={wr.x0 + 0.4} y1={zz} x2={wr.x1 - 0.4} y2={zz} stroke="#ffffff" strokeWidth={0.12} opacity={0.6} />
                    })}
                    {geo.pool.steps.map((s, i) => {
                      const sr = poolRect(s)
                      return <rect key={`st${i}`} x={sr.x0} y={sr.z0} width={rectW(sr)} height={rectD(sr)} fill="#f8fafc" stroke="#94a3b8" strokeWidth={0.08} />
                    })}
                    {Array.from({ length: shared.pool.loungers }, (_, i) => {
                      const step = shared.pool.loungers > 1 ? Math.min(1.6, (poolD - 2.4) / (shared.pool.loungers - 1)) : 0
                      const c = poolWorld(poolW - 1.2, 1.2 + i * step)
                      return <rect key={`lg${i}`} x={c.x - 0.45} y={c.z - 0.9} width={0.9} height={1.8} fill="#ffffff" stroke="#64748b" strokeWidth={0.08} />
                    })}
                    <Label x={(wr.x0 + wr.x1) / 2} z={(wr.z0 + wr.z1) / 2} size={0.9} color="#0c4a6e" weight={600}>
                      Piscina {shared.pool.length}×{shared.pool.width} m
                    </Label>
                  </g>
                )
              })}

            {/* 7. Quincho: cubierta, parrilla, mesón y mesa con sillas */}
            {footprints
              .filter((f) => f.id === 'quincho')
              .map(() => {
                const qr = { x0: 0, z0: 0, x1: q.w, z1: q.d }
                const r = (() => {
                  const a = quinchoWorld(qr.x0, qr.z0)
                  const b = quinchoWorld(qr.x1, qr.z1)
                  return { x0: Math.min(a.x, b.x), z0: Math.min(a.z, b.z), x1: Math.max(a.x, b.x), z1: Math.max(a.z, b.z) }
                })()
                const qc = quinchoWorld(q.w / 2, q.d / 2)
                const sub = (x: number, z: number, w: number, d: number) => {
                  const a = quinchoWorld(x, z)
                  return { x: a.x - w / 2, z: a.z - d / 2 }
                }
                const tableN = Math.max(2, Math.round(shared.quincho.diningSeats / 2))
                return (
                  <g key="quincho" onPointerDown={(e) => beginDrag('quincho', e)} onClick={sel('quincho')} style={{ cursor: measuring ? 'crosshair' : 'move' }}>
                    <rect x={r.x0} y={r.z0} width={rectW(r)} height={rectD(r)} fill={COLORS.quincho} stroke="#8b6b3e" strokeWidth={0.2} />
                    <rect x={r.x0 + 0.3} y={r.z0 + 0.3} width={rectW(r) - 0.6} height={rectD(r) - 0.6} fill="none" stroke="#8b6b3e" strokeWidth={0.08} strokeDasharray="0.4 0.3" />
                    <rect x={qc.x - 1.1} y={qc.z - 0.45} width={2.2} height={0.9} fill="#a16207" stroke="#5c3d1a" strokeWidth={0.06} />
                    {Array.from({ length: tableN }, (_, i) => {
                      const s1 = sub(q.w / 2 - 0.9 + (i * 1.8) / Math.max(1, tableN - 1), q.d / 2 - 0.8, 0.45, 0.45)
                      const s2 = sub(q.w / 2 - 0.9 + (i * 1.8) / Math.max(1, tableN - 1), q.d / 2 + 0.8, 0.45, 0.45)
                      return (
                        <g key={`ch${i}`}>
                          <rect x={s1.x} y={s1.z} width={0.45} height={0.45} fill="#fef3c7" stroke="#8b6b3e" strokeWidth={0.05} />
                          <rect x={s2.x} y={s2.z} width={0.45} height={0.45} fill="#fef3c7" stroke="#8b6b3e" strokeWidth={0.05} />
                        </g>
                      )
                    })}
                    {shared.quincho.grill && (() => {
                      const g = sub(0.7, q.d - 0.9, 1.2, 0.6)
                      return <rect x={g.x} y={g.z} width={1.2} height={0.6} fill="#374151" />
                    })()}
                    {shared.quincho.counter && (() => {
                      const m = sub(q.w - 1.2, q.d - 0.8, 1.6, 0.5)
                      return <rect x={m.x} y={m.z} width={1.6} height={0.5} fill="#e5e7eb" stroke="#6b7280" strokeWidth={0.05} />
                    })()}
                    <Label x={qc.x} z={qc.z + q.d / 2 - 0.9} size={0.7} color="#78350f" weight={600}>
                      Quincho {shared.quincho.area} m²
                    </Label>
                  </g>
                )
              })}

            {/* 8. Estacionamientos: plazas, vehículos a escala real y cubierta */}
            {footprints
              .filter((f) => f.id === 'parking')
              .map(() => {
                const aisle = parkingRect(parking.aisle)
                return (
                  <g key="parking" onPointerDown={(e) => beginDrag('parking', e)} onClick={sel('parking')} style={{ cursor: measuring ? 'crosshair' : 'move' }}>
                    <rect x={aisle.x0} y={aisle.z0} width={rectW(aisle)} height={rectD(aisle)} fill={COLORS.parking} opacity={0.6} />
                    {parking.slots.map((s, i) => {
                      const sr = parkingRect(s.rect)
                      const cx = (sr.x0 + sr.x1) / 2
                      const cz = (sr.z0 + sr.z1) / 2
                      return (
                        <g key={`slot${i}`}>
                          <rect x={sr.x0} y={sr.z0} width={rectW(sr)} height={rectD(sr)} fill={COLORS.parking} stroke="#64748b" strokeWidth={0.1} />
                          {i < shared.parking.spaces && (
                            <g>
                              <rect x={cx - carWidth / 2} y={cz - carLength / 2} width={carWidth} height={carLength} rx={0.5} fill={COLORS.car} />
                              <rect x={cx - carWidth / 2 + 0.2} y={cz - carLength / 2 + 1.0} width={carWidth - 0.4} height={1.1} fill={COLORS.carGlass} />
                            </g>
                          )}
                          <Label x={cx} z={sr.z0 + 0.5} size={0.6} color="#334155">
                            {i + 1}
                          </Label>
                        </g>
                      )
                    })}
                    {parking.carport && (() => {
                      const cp = parkingRect(parking.carport)
                      return <rect x={cp.x0} y={cp.z0} width={rectW(cp)} height={rectD(cp)} fill="none" stroke={COLORS.roof} strokeWidth={0.25} strokeDasharray="0.6 0.3" />
                    })()}
                    {/* Trayectorias de referencia (entrada al primer y al último cajón), una por tipo de vehículo */}
                    {computeManeuvers(state, scenarioId)
                      .filter((m) => m.path && (m.slot === 0 || m.slot === parking.slots.length - 1))
                      .map((m) => (
                        <polyline
                          key={`mv-${m.vehicle}-${m.slot}`}
                          points={(m.path ?? []).map((q) => {
                            const pt = parkingWorld(q.c.x, q.c.z)
                            return `${pt.x},${pt.z}`
                          }).join(' ')}
                          fill="none"
                          stroke={MANEUVER_COLORS[m.vehicle]}
                          strokeWidth={0.12}
                          strokeDasharray="0.5 0.3"
                          opacity={0.9}
                          pointerEvents="none"
                        />
                      ))}
                    <Label x={(aisle.x0 + aisle.x1) / 2} z={(aisle.z0 + aisle.z1) / 2} size={0.7} color="#475569">
                      {`Pasillo de maniobra ${sc.parkingAisle} m`}
                    </Label>
                    <Label x={(aisle.x0 + aisle.x1) / 2} z={(aisle.z0 + aisle.z1) / 2 + 1.3} size={0.5} color="#475569">
                      {VEHICLES.map((v) => v.label).join(' · ')}
                    </Label>
                  </g>
                )
              })}

            {/* 9b. Bodega de herramientas y mantenimiento (propuesta) */}
            {footprints
              .filter((f) => f.id === 'toolShed')
              .map((f) => {
                const r = f.rects[0]
                return (
                  <g key="tool" onPointerDown={(e) => beginDrag('toolShed', e)} onClick={sel('toolShed')} style={{ cursor: measuring ? 'crosshair' : 'move' }}>
                    <rect x={r.x0} y={r.z0} width={rectW(r)} height={rectD(r)} fill="#e2e8f0" stroke="#1e293b" strokeWidth={0.14} />
                    <line x1={r.x0} y1={r.z0} x2={r.x1} y2={r.z1} stroke="#94a3b8" strokeWidth={0.05} />
                    <line x1={r.x1} y1={r.z0} x2={r.x0} y2={r.z1} stroke="#94a3b8" strokeWidth={0.05} />
                    <Label x={(r.x0 + r.x1) / 2} z={(r.z0 + r.z1) / 2} size={0.55} color="#1e293b">
                      Bodega
                    </Label>
                  </g>
                )
              })}

            {/* 9a. Almacenamiento de agua: reserva potable y estanque de lluvia (propuesta) */}
            {footprints
              .filter((f) => f.id === 'waterStorage')
              .map((f) => {
                const r = f.rects[0]
                return (
                  <g key="water" onPointerDown={(e) => beginDrag('waterStorage', e)} onClick={sel('waterStorage')} style={{ cursor: measuring ? 'crosshair' : 'move' }}>
                    <rect x={r.x0} y={r.z0} width={rectW(r)} height={rectD(r)} fill="#dbeafe" stroke="#1e3a8a" strokeWidth={0.14} />
                    <circle cx={r.x0 + 2.5} cy={(r.z0 + r.z1) / 2} r={1} fill="#e0f2fe" stroke="#1e3a8a" strokeWidth={0.08} />
                    <circle cx={r.x1 - 1.9} cy={(r.z0 + r.z1) / 2} r={1.5} fill="#64748b" stroke="#1e3a8a" strokeWidth={0.08} />
                    <Label x={(r.x0 + r.x1) / 2} z={r.z0 - 0.9} size={0.55} color="#1e3a8a">
                      Agua
                    </Label>
                  </g>
                )
              })}

            {/* 9c. Rincón botánico (propuesta, solo V2) */}
            {house && geo && state.distribution === 'V2' && (
              <>
                <rect x={BOTANICAL_PLANTER[scenarioId].x0} y={BOTANICAL_PLANTER[scenarioId].z0} width={BOTANICAL_PLANTER[scenarioId].x1 - BOTANICAL_PLANTER[scenarioId].x0} height={BOTANICAL_PLANTER[scenarioId].z1 - BOTANICAL_PLANTER[scenarioId].z0} fill="#86efac" stroke="#14532d" strokeWidth={0.16} />
                <Label x={(BOTANICAL_PLANTER[scenarioId].x0 + BOTANICAL_PLANTER[scenarioId].x1) / 2} z={BOTANICAL_PLANTER[scenarioId].z1 + 0.8} size={0.5} color="#14532d">
                  Rincón botánico
                </Label>
              </>
            )}

            {/* 9. Sala técnica */}
            {footprints
              .filter((f) => f.id === 'techRoom')
              .map((f) => {
                const r = f.rects[0]
                return (
                  <g key="tech" onPointerDown={(e) => beginDrag('techRoom', e)} onClick={sel('techRoom')} style={{ cursor: measuring ? 'crosshair' : 'move' }}>
                    <rect x={r.x0} y={r.z0} width={rectW(r)} height={rectD(r)} fill="#cbd5e1" stroke="#334155" strokeWidth={0.12} />
                    {rectW(r) >= 2.5 && (
                      <Label x={(r.x0 + r.x1) / 2} z={(r.z0 + r.z1) / 2} size={0.55} color="#1e293b">
                        Técnica
                      </Label>
                    )}
                  </g>
                )
              })}

            {/* 10. Paneles solares: sobre la cubierta o en el terreno */}
            {FEATURES.solar && geo.solar.panels.length > 0 &&
              (() => {
                const host = geo.solar.host
                const hostId = host === 'house' ? 'house' : host === 'parking' ? 'parking' : 'solarGround'
                const hostPlacement = sc.layout[hostId]
                const hostSize = elementSize(hostId, shared)
                return geo.solar.panels.map((pn, i) => {
                  const c = toWorld({ x: pn.x, z: pn.z }, hostPlacement, hostSize.w, hostSize.d)
                  const pw = DIMENSIONS.panelWidth
                  const pl = DIMENSIONS.panelLength * Math.cos((shared.solar.tilt * Math.PI) / 180)
                  return <rect key={`pv${i}`} x={c.x - pw / 2} y={c.z - pl / 2} width={pw} height={pl} fill={COLORS.panel} fillOpacity={0.72} stroke="#93c5fd" strokeWidth={0.05} />
                })
              })()}

            {/* 10b. Etiquetas de la vivienda, sobre paneles y cubierta */}
                <Label x={hWorld(house.socialWing.x1 / 2, house.socialWing.z1 - 0.7).x} z={hWorld(house.socialWing.x1 / 2, house.socialWing.z1 - 0.7).z} size={0.8} color="#374151" weight={700}>
                  ALA SOCIAL
                </Label>
                <Label x={hWorld(house.privateWing.x1 / 2, house.privateWing.z1 - 0.7).x} z={hWorld(house.privateWing.x1 / 2, house.privateWing.z1 - 0.7).z} size={0.8} color="#374151" weight={700}>
                  ALA PRIVADA
                </Label>
                {house.rooms
                  .filter((r) => (r.type === 'living' || r.type === 'master') && rectW(r.rect) >= 3.5)
                  .map((r) => {
                    const c = hWorld((r.rect.x0 + r.rect.x1) / 2, (r.rect.z0 + r.rect.z1) / 2 - 0.3)
                    return (
                      <Label key={r.id} x={c.x} z={c.z} size={0.65} color="#4b5563">
                        {r.name}
                      </Label>
                    )
                  })}

            {/* 11. Cierre: frontal con portones y laterales */}
            {geo.fence.segments.map((s, i) => (
              <line
                key={`f${i}`}
                x1={s.a.x}
                y1={s.a.z}
                x2={s.b.x}
                y2={s.b.z}
                stroke={s.kind === 'front' ? COLORS.fenceFront : COLORS.fenceSide}
                strokeWidth={s.kind === 'front' ? 0.5 : 0.3}
                strokeDasharray={s.kind === 'side' ? '1 0.6' : undefined}
              />
            ))}
            {gates.map((g, i) => (
              <g key={`g${i}`}>
                <line x1={g.x0} y1={0} x2={g.x1} y2={0} stroke="#f59e0b" strokeWidth={1.1} />
                <Label x={(g.x0 + g.x1) / 2} z={3.4} size={0.9} color="#b45309" weight={700}>
                  {g.kind === 'vehicle' ? 'Portón vehicular' : 'Acceso peatonal'}
                </Label>
              </g>
            ))}

            {/* 12. Servicios */}
            {FEATURES.waterWell && <circle cx={geo.services.well.x} cy={geo.services.well.z} r={0.9} fill={COLORS.well} />}
            <rect x={geo.services.septic.x - 1.2} y={geo.services.septic.z - 0.8} width={2.4} height={1.6} fill={COLORS.septic} opacity={0.6} />

            {/* 12b. Zona de clic para vivienda, caminos y ampliación futura */}
            <g fill="transparent" stroke="none">
              {[...sw(), ...geo.access.driveway, ...geo.access.paths.flatMap((p) => p.rects)].map((r, i) => (
                <rect key={`hit${i}`} x={r.x0} y={r.z0} width={rectW(r)} height={rectD(r)} onClick={sel(i < sw().length ? 'house' : 'paths')} style={{ cursor: 'pointer' }} />
              ))}
              {geo.future && <rect x={geo.future.x0} y={geo.future.z0} width={rectW(geo.future)} height={rectD(geo.future)} onClick={sel('future')} style={{ cursor: 'pointer' }} />}
            </g>

            {/* 12c. Contorno de la selección */}
            {selected && selectionRects(selected).map((r, i) => (
              <rect key={`sel${i}`} x={r.x0} y={r.z0} width={rectW(r)} height={rectD(r)} fill="none" stroke="#f59e0b" strokeWidth={0.45} strokeDasharray="1 0.6" style={{ pointerEvents: 'none' }} />
            ))}

            {/* 12d. Cotas arquitectónicas */}
            {showMeasures &&
              measures.map((m) => {
                const horiz = Math.abs(m.a.z - m.b.z) < 1e-6
                const t = 0.5
                const mx = (m.a.x + m.b.x) / 2
                const mz = (m.a.z + m.b.z) / 2
                return (
                  <g key={`m-${m.id}`} data-capture="cota" style={{ pointerEvents: 'none' }} stroke={COLORS.dim} strokeWidth={0.12}>
                    <line x1={m.a.x} y1={m.a.z} x2={m.b.x} y2={m.b.z} />
                    {horiz ? (
                      <>
                        <line x1={m.a.x} y1={m.a.z - t} x2={m.a.x} y2={m.a.z + t} />
                        <line x1={m.b.x} y1={m.b.z - t} x2={m.b.x} y2={m.b.z + t} />
                      </>
                    ) : (
                      <>
                        <line x1={m.a.x - t} y1={m.a.z} x2={m.a.x + t} y2={m.a.z} />
                        <line x1={m.b.x - t} y1={m.b.z} x2={m.b.x + t} y2={m.b.z} />
                      </>
                    )}
                    <Label x={mx + labelOffset(m.side).x} z={mz + labelOffset(m.side).z} size={0.95} color={COLORS.dim} weight={600}>
                      {m.text}
                    </Label>
                  </g>
                )
              })}

            {/* 13. Medición */}
            {measure.a && <circle cx={measure.a.x} cy={measure.a.z} r={0.5} fill="#f59e0b" />}
            {measure.a && measure.b && (
              <>
                <line x1={measure.a.x} y1={measure.a.z} x2={measure.b.x} y2={measure.b.z} stroke="#f59e0b" strokeWidth={0.3} strokeDasharray="1 0.6" />
                <circle cx={measure.b.x} cy={measure.b.z} r={0.5} fill="#f59e0b" />
              </>
            )}
          </g>

          {/* Textos de calle, cotas y norte (fuera del grupo invertido, en coordenadas de pantalla) */}
          <g fontFamily="system-ui, sans-serif" fill={COLORS.dim}>
            {/* Calle: borde inferior del terreno */}
            <rect x={-PAD + 1} y={D + 0.8} width={W + 2 * PAD - 2} height={1.8} fill="#94a3b8" opacity={0.35} />
            <text x={W / 2} y={D + 1.85} fontSize={1.3} textAnchor="middle" dominantBaseline="middle" fontWeight={700} fill="#334155">
              CALLE (frente del terreno)
            </text>
            {/* Norte */}
            <g transform={`translate(${W + 6} 4)`}>
              <circle r={2.6} fill="#ffffff" stroke="#334155" strokeWidth={0.12} />
              <path d="M0 -2.1 L0.9 0.9 L0 0.3 L-0.9 0.9 Z" fill="#334155" />
              <text y={-3.6} fontSize={1.4} textAnchor="middle" fontWeight={700}>N</text>
            </g>
          </g>
        </svg>

      </div>
    </div>
  )
}

/** Contorno en L de la vivienda como un único trazo, con coordenadas del terreno. */
function houseOutline(
  house: ReturnType<typeof computeHouse>,
  placement: Placement,
  w: number,
  d: number,
): string {
  const sx = house.socialWing
  const pw = house.privateWing
  // Vértices de la L en sentido horario, en coordenadas locales.
  const pts = [
    { x: sx.x0, z: sx.z0 },
    { x: sx.x1, z: sx.z0 },
    { x: sx.x1, z: sx.z1 },
    { x: pw.x1, z: sx.z1 },
    { x: pw.x1, z: pw.z1 },
    { x: pw.x0, z: pw.z1 },
    { x: pw.x0, z: sx.z0 + 0 },
  ]
  // Ajuste: el ala privada arranca en x0 y la L cierra sobre el borde del ala social.
  const world = pts.map((p) => toWorld(p, placement, w, d))
  return 'M' + world.map((p) => `${p.x} ${p.z}`).join(' L') + ' Z'
}
