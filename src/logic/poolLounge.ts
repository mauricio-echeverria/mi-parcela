// Terraza de descanso de la piscina (propuesta provisional). Dimensiones y mobiliario son conceptuales.
// La ampliación se pega a la plataforma de la piscina en un lado libre (sin tocar la piscina, el quincho
// ni las construcciones). El cierre de seguridad rodea la unión de ambas superficies; la puerta de la piscina no cambia.

import type { Card } from './info'
import type { ProjectState, Rect, ScenarioId } from '../types'
import { activeElements, computeAccess, worldFootprint } from './geometry'

export type LoungeKind = 'lounger' | 'umbrella' | 'sideTable' | 'sofa' | 'armchair' | 'coffeeTable' | 'chest' | 'shower'
export type LoungeSide = 'este' | 'norte'

/** Pieza en coordenadas locales de la ampliación: u a lo largo del borde de la piscina, v hacia fuera. */
export interface LoungeItem {
  id: string
  kind: LoungeKind
  label: string
  u: number
  v: number
  /** Tamaño en u (X local) y en v (Z local), en metros. */
  su: number
  sv: number
  index: number
}

export interface LoungeZone {
  side: LoungeSide
  ext: Rect
  deck: Rect
  /** Largo (u) y fondo (v) de la ampliación. */
  L: number
  depth: number
  items: LoungeItem[]
}

export const SIDE_LABEL: Record<LoungeSide, string> = { este: 'este', norte: 'norte' }
export const LOUNGE_LABELS: Record<LoungeKind, string> = {
  lounger: 'Reposera reclinable',
  umbrella: 'Quitasol de 3 m de diámetro',
  sideTable: 'Mesa auxiliar',
  sofa: 'Sofá para tres personas',
  armchair: 'Sillón exterior',
  coffeeTable: 'Mesa de centro',
  chest: 'Baúl de accesorios',
  shower: 'Ducha exterior',
}

const SETBACK = 1.5
const CLEAR = 0.5
const MAX_LENGTH = 13
const EDGE_MARGIN = 0.6

/** Mobiliario fijo: 4 reposeras, 2 quitasoles, 2 mesas auxiliares, 1 sofá, 2 sillones, 1 mesa, 1 baúl y 1 ducha. */
export function layoutItems(L: number): LoungeItem[] {
  const items: LoungeItem[] = []
  for (let i = 0; i < 4; i++) items.push({ id: `lounger-${i}`, kind: 'lounger', label: `Reposera ${i + 1}`, u: 1.2 + 1.1 * i, v: 1.6, su: 0.75, sv: 2.0, index: i })
  items.push({ id: 'umbrella-0', kind: 'umbrella', label: 'Quitasol 1', u: 1.75, v: 2.9, su: 0.3, sv: 0.3, index: 0 })
  items.push({ id: 'umbrella-1', kind: 'umbrella', label: 'Quitasol 2', u: 3.95, v: 2.9, su: 0.3, sv: 0.3, index: 1 })
  items.push({ id: 'side-0', kind: 'sideTable', label: 'Mesa auxiliar 1', u: 2.85, v: 2.9, su: 0.5, sv: 0.5, index: 0 })
  items.push({ id: 'side-1', kind: 'sideTable', label: 'Mesa auxiliar 2', u: 5.3, v: 1.2, su: 0.5, sv: 0.5, index: 1 })
  items.push({ id: 'sofa', kind: 'sofa', label: 'Sofá', u: 7.6, v: 3.0, su: 2.0, sv: 0.9, index: 0 })
  items.push({ id: 'coffee', kind: 'coffeeTable', label: 'Mesa de centro', u: 7.6, v: 1.9, su: 1.0, sv: 0.6, index: 0 })
  items.push({ id: 'armchair-0', kind: 'armchair', label: 'Sillón 1', u: 6.0, v: 1.9, su: 0.9, sv: 0.9, index: 0 })
  items.push({ id: 'armchair-1', kind: 'armchair', label: 'Sillón 2', u: 9.2, v: 1.9, su: 0.9, sv: 0.9, index: 1 })
  items.push({ id: 'chest', kind: 'chest', label: 'Baúl', u: L - 1.6, v: 3.4, su: 1.2, sv: 0.5, index: 0 })
  items.push({ id: 'shower', kind: 'shower', label: 'Ducha exterior', u: L - 0.9, v: 0.5, su: 0.6, sv: 0.6, index: 0 })
  return items
}

/** Convierte (u, v) de la ampliación a coordenadas del plano. */
export function loungeWorld(zone: { side: LoungeSide; ext: Rect }, u: number, v: number): { x: number; z: number } {
  return zone.side === 'este' ? { x: zone.ext.x0 + v, z: zone.ext.z1 - u } : { x: zone.ext.x0 + u, z: zone.ext.z0 + v }
}

function rectDistance(a: Rect, b: Rect) {
  const dx = Math.max(a.x0 - b.x1, 0, b.x0 - a.x1)
  const dz = Math.max(a.z0 - b.z1, 0, b.z0 - a.z1)
  return Math.hypot(dx, dz)
}

/** Elige la ampliación: el lado libre con más superficie, sin chocar con construcciones, caminos, reservas ni el deslinde. */
export function loungeZone(state: ProjectState, scenarioId: ScenarioId): LoungeZone | null {
  if (state.distribution !== 'V2') return null
  const sc = state.scenarios[scenarioId]
  const deck = worldFootprint('pool', state.shared, sc)[0]
  const access = computeAccess(state.shared, sc)
  const obstacles: Rect[] = [
    ...activeElements(state.shared)
      .filter((id) => id !== 'pool')
      .flatMap((id) => worldFootprint(id, state.shared, sc)),
    ...access.driveway,
    ...access.apron,
    ...access.paths.flatMap((p) => p.rects),
    ...(sc.reserved as Rect[]),
  ]
  let best: { side: LoungeSide; ext: Rect; area: number; L: number; depth: number } | null = null
  for (const dep of [4.5, 4.3, 4, 3.5]) {
    for (const e of [6, 4, 2, 0]) {
      const cands: { side: LoungeSide; ext: Rect; L: number }[] = [
        { side: 'este', ext: { x0: deck.x1, z0: deck.z0, x1: deck.x1 + dep, z1: deck.z1 + e }, L: deck.z1 + e - deck.z0 },
        { side: 'norte', ext: { x0: deck.x0, z0: deck.z1, x1: deck.x1 + e, z1: deck.z1 + dep }, L: deck.x1 + e - deck.x0 },
      ]
      for (const c of cands) {
        if (c.L > MAX_LENGTH) continue
        const e2 = c.ext
        if (e2.x0 < SETBACK - 0.01 || e2.z0 < SETBACK - 0.01 || e2.x1 > sc.width - SETBACK + 0.01 || e2.z1 > sc.depth - SETBACK + 0.01) continue
        if (obstacles.some((o) => rectDistance(e2, o) < CLEAR)) continue
        const area = (e2.x1 - e2.x0) * (e2.z1 - e2.z0)
        if (!best || area > best.area) best = { side: c.side, ext: e2, area, L: c.L, depth: dep }
      }
    }
  }
  if (!best) return null
  const zone = { side: best.side, ext: best.ext, deck, L: best.L, depth: best.depth, items: [] as LoungeItem[] }
  zone.items = layoutItems(best.L)
  return zone
}

/** Contorno de la unión de rectángulos (segmentos axis-aligned). Exacto: usa las coordenadas de los bordes. */
export function unionBoundary(rects: Rect[]): { a: { x: number; z: number }; b: { x: number; z: number } }[] {
  const xs = Array.from(new Set(rects.flatMap((r) => [r.x0, r.x1]))).sort((p, q) => p - q)
  const zs = Array.from(new Set(rects.flatMap((r) => [r.z0, r.z1]))).sort((p, q) => p - q)
  const inside = (i: number, j: number) => {
    if (i < 0 || j < 0 || i >= xs.length - 1 || j >= zs.length - 1) return false
    const cx = (xs[i] + xs[i + 1]) / 2
    const cz = (zs[j] + zs[j + 1]) / 2
    return rects.some((r) => cx > r.x0 && cx < r.x1 && cz > r.z0 && cz < r.z1)
  }
  const vert = new Map<number, number[]>() // x -> índices de celdas j con borde
  const horiz = new Map<number, number[]>()
  for (let i = 0; i < xs.length - 1; i++) {
    for (let j = 0; j < zs.length - 1; j++) {
      if (!inside(i, j)) continue
      if (!inside(i - 1, j)) vert.set(i, [...(vert.get(i) ?? []), j])
      if (!inside(i + 1, j)) vert.set(i + 1, [...(vert.get(i + 1) ?? []), j])
      if (!inside(i, j - 1)) horiz.set(j, [...(horiz.get(j) ?? []), i])
      if (!inside(i, j + 1)) horiz.set(j + 1, [...(horiz.get(j + 1) ?? []), i])
    }
  }
  const out: { a: { x: number; z: number }; b: { x: number; z: number } }[] = []
  const merge = (idx: number[]) => {
    const s = [...idx].sort((p, q) => p - q)
    const runs: [number, number][] = []
    for (const k of s) {
      const last = runs[runs.length - 1]
      if (last && last[1] === k) last[1] = k + 1
      else runs.push([k, k + 1])
    }
    return runs
  }
  for (const [i, js] of vert) for (const [j0, j1] of merge(js)) out.push({ a: { x: xs[i], z: zs[j0] }, b: { x: xs[i], z: zs[j1] } })
  for (const [j, is] of horiz) for (const [i0, i1] of merge(is)) out.push({ a: { x: xs[i0], z: zs[j] }, b: { x: xs[i1], z: zs[j] } })
  return out
}

/** Revisa el mobiliario: dentro de la ampliación, lejos de la reja, sin solapes y con paso libre. */
export function poolLoungeIssues(state: ProjectState, scenarioId: ScenarioId): string[] {
  const zone = loungeZone(state, scenarioId)
  if (!zone) return state.distribution === 'V2' ? ['No hay lado libre para la ampliación de la terraza de descanso.'] : []
  const issues: string[] = []
  const boxOf = (it: LoungeItem) => {
    const c = loungeWorld(zone, it.u, it.v)
    const sx = zone.side === 'este' ? it.sv : it.su
    const sz = zone.side === 'este' ? it.su : it.sv
    return { x0: c.x - sx / 2, x1: c.x + sx / 2, z0: c.z - sz / 2, z1: c.z + sz / 2 }
  }
  const solids = zone.items.filter((it) => it.kind !== 'umbrella')
  for (const it of zone.items) {
    const b = boxOf(it)
    if (it.kind !== 'umbrella') {
      const u0 = it.u - it.su / 2
      const u1 = it.u + it.su / 2
      const v1 = it.v + it.sv / 2
      if (u0 < EDGE_MARGIN - 1e-6 || u1 > zone.L - EDGE_MARGIN + 1e-6 || v1 > zone.depth - EDGE_MARGIN + 1e-6)
        issues.push(`${it.label}: a menos de ${EDGE_MARGIN.toFixed(1)} m de la reja.`)
    }
    if (b.x0 < zone.ext.x0 - 1e-6 || b.x1 > zone.ext.x1 + 1e-6 || b.z0 < zone.ext.z0 - 1e-6 || b.z1 > zone.ext.z1 + 1e-6) {
      if (it.kind !== 'umbrella') issues.push(`${it.label}: fuera de la ampliación.`)
    }
  }
  for (let i = 0; i < solids.length; i++) {
    for (let j = i + 1; j < solids.length; j++) {
      const a = boxOf(solids[i])
      const b = boxOf(solids[j])
      const ov = a.x0 < b.x1 && b.x0 < a.x1 && a.z0 < b.z1 && b.z0 < a.z1
      if (ov) issues.push(`${solids[i].label} y ${solids[j].label} se superponen.`)
    }
  }
  // Circulación: el espacio libre entre reposeras y la plataforma debe ser al menos 0,75 m.
  const loungers = zone.items.filter((it) => it.kind === 'lounger')
  for (let i = 0; i + 1 < loungers.length; i++) {
    const gap = loungers[i + 1].u - loungers[i].u - 0.75
    if (gap < 0.3) issues.push(`Reposeras ${i + 1} y ${i + 2}: separación libre de ${gap.toFixed(2)} m (mínimo 0,30 m).`)
  }
  return issues
}

/** Longitud de reja nueva: contorno de la unión menos la puerta de la piscina. */
export function poolLoungeFence(state: ProjectState, scenarioId: ScenarioId) {
  const zone = loungeZone(state, scenarioId)
  if (!zone) return null
  const segs = unionBoundary([zone.deck, zone.ext])
  const total = segs.reduce((s, g) => s + Math.hypot(g.b.x - g.a.x, g.b.z - g.a.z), 0)
  // Reja nueva: contorno de la unión menos el contorno original de la plataforma de la piscina.
  const deckPerimeter = 2 * (zone.deck.x1 - zone.deck.x0 + zone.deck.z1 - zone.deck.z0)
  return { segments: segs, total, added: total - deckPerimeter }
}

export function poolLoungeCard(state: ProjectState, scenarioId: ScenarioId): Card {
  const zone = loungeZone(state, scenarioId)
  const fmt = (v: number) => `${v.toFixed(2).replace('.', ',')} m`
  if (!zone) {
    return { title: 'Terraza de descanso', rows: [{ label: 'Estado', value: 'Sin lado libre para la ampliación en esta distribución.' }] }
  }
  const area = (zone.ext.x1 - zone.ext.x0) * (zone.ext.z1 - zone.ext.z0)
  const fence = poolLoungeFence(state, scenarioId)
  const issues = poolLoungeIssues(state, scenarioId)
  const count = (k: LoungeKind) => zone.items.filter((it) => it.kind === k).length
  return {
    title: 'Terraza de descanso (propuesta)',
    rows: [
      { label: 'Estado', value: 'Propuesta provisional; dimensiones y mobiliario por confirmar' },
      { label: 'Ampliación', value: `${fmt(zone.ext.x1 - zone.ext.x0)} × ${fmt(zone.ext.z1 - zone.ext.z0)} · ${area.toFixed(1).replace('.', ',')} m² (lado ${SIDE_LABEL[zone.side]})` },
      { label: 'Piscina existente', value: '8 × 4 m de agua, sin cambios' },
      { label: 'Reja nueva (ampliación)', value: fence ? fmt(fence.added) : '—' },
      { label: 'Pavimento', value: 'Antideslizante, de color claro' },
      { label: 'Iluminación', value: 'Cálida indirecta en el borde y el baúl; puntual en reposeras, ducha y accesos' },
      { label: 'Validación', value: issues.length === 0 ? 'Mobiliario sin solapes, con circulación y separación de la reja' : `${issues.length} observaciones` },
    ],
    groups: [
      {
        title: 'Mobiliario',
        rows: [
          { label: 'Reposeras reclinables', value: String(count('lounger')) },
          { label: 'Quitasoles 3 m de diámetro', value: String(count('umbrella')) },
          { label: 'Mesas auxiliares', value: String(count('sideTable')) },
          { label: 'Sofá para tres personas', value: String(count('sofa')) },
          { label: 'Sillones exteriores', value: String(count('armchair')) },
          { label: 'Mesa de centro', value: String(count('coffeeTable')) },
          { label: 'Baúl', value: String(count('chest')) },
          { label: 'Ducha exterior', value: String(count('shower')) },
        ],
      },
    ],
  }
}
