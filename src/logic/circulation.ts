// Red de circulación peatonal de la distribución V2 (propuesta provisional).
// Sendero principal de hormigón (1,5 m) desde el portón peatonal hasta la entrada, y senderos secundarios
// de gravilla estabilizada (1,2 m) que conectan la red con la bodega, el recinto técnico y la piscina.
// Los secundarios se trazan con búsqueda de ruta sobre una cuadrícula de 0,5 m: evitan construcciones,
// vehículos, huerto y reservas, penalizan los giros y pueden partir de la entrada o de un tramo ya trazado.

import type { ProjectState, Rect, ScenarioConfig, ScenarioId } from '../types'
import { activeElements, computeAccess, computeHouse, rect, rectD, rectW, subtractRects, toWorld, worldFootprint, type AccessLayout } from './geometry'
import { techScreenGeometry } from './technical'
import { ORCHARD_PLAN } from './orchard'
import { DIMENSIONS } from '../config/defaults'

export const CIRC = {
  mainWidth: DIMENSIONS.mainPathWidth,
  secondaryWidth: 1.2,
  /** Separación mínima entre un sendero secundario y cualquier construcción, pavimento o cierre. */
  clearance: 0.3,
  /** Distancia del punto de llegada al borde del destino. */
  arrivalOffset: 1.0,
  /** Resolución de la búsqueda de ruta. */
  cell: 0.5,
  /** Costo adicional de cada giro (en metros equivalentes): favorece recorridos simples. */
  turnCost: 1.0,
} as const

export interface SecondaryPath {
  id: string
  label: string
  rects: Rect[]
  centerline: { x: number; z: number }[]
  length: number
}

export interface CirculationLayout {
  access: AccessLayout
  /** Sendero principal de hormigón (portón peatonal → entrada). */
  main: { rects: Rect[]; length: number }
  secondary: SecondaryPath[]
  /** Destinos que no se pudieron conectar con el trazado actual. */
  unreachable: string[]
}

type Pt = { x: number; z: number }

function polylineLength(pts: Pt[]): number {
  let len = 0
  for (let i = 1; i < pts.length; i++) len += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z)
  return len
}

/** Rectángulos de un recorrido ortogonal de ancho dado (los extremos se solapan en las esquinas). */
export function polylineRects(pts: Pt[], width: number): Rect[] {
  const hw = width / 2
  const out: Rect[] = []
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1]
    const b = pts[i]
    out.push(rect(Math.min(a.x, b.x) - hw, Math.min(a.z, b.z) - hw, Math.max(a.x, b.x) + hw, Math.max(a.z, b.z) + hw))
  }
  return out
}

function overlaps(r: Rect, o: Rect, c: number): boolean {
  return r.x0 < o.x1 + c && r.x1 > o.x0 - c && r.z0 < o.z1 + c && r.z1 > o.z0 - c
}

/** Quita los puntos intermedios alineados para obtener un recorrido de pocos tramos. */
function simplify(pts: Pt[]): Pt[] {
  if (pts.length <= 2) return pts
  const out: Pt[] = [pts[0]]
  for (let i = 1; i < pts.length - 1; i++) {
    const a = out[out.length - 1]
    const b = pts[i]
    const c = pts[i + 1]
    const collinear = Math.abs((b.x - a.x) * (c.z - b.z) - (b.z - a.z) * (c.x - b.x)) < 1e-6
    if (!collinear) out.push(b)
  }
  out.push(pts[pts.length - 1])
  return out
}

/** Cola de prioridad mínima (montículo binario) para la búsqueda de ruta. */
class MinHeap {
  private cost: number[] = []
  private node: number[] = []
  get size() {
    return this.node.length
  }
  push(c: number, n: number) {
    this.cost.push(c)
    this.node.push(n)
    let i = this.node.length - 1
    while (i > 0) {
      const p = (i - 1) >> 1
      if (this.cost[p] <= this.cost[i]) break
      ;[this.cost[p], this.cost[i]] = [this.cost[i], this.cost[p]]
      ;[this.node[p], this.node[i]] = [this.node[i], this.node[p]]
      i = p
    }
  }
  pop(): [number, number] {
    const top: [number, number] = [this.cost[0], this.node[0]]
    const lc = this.cost.pop() as number
    const ln = this.node.pop() as number
    if (this.node.length > 0) {
      this.cost[0] = lc
      this.node[0] = ln
      let i = 0
      for (;;) {
        const l = 2 * i + 1
        const r = l + 1
        let m = i
        if (l < this.node.length && this.cost[l] < this.cost[m]) m = l
        if (r < this.node.length && this.cost[r] < this.cost[m]) m = r
        if (m === i) break
        ;[this.cost[m], this.cost[i]] = [this.cost[i], this.cost[m]]
        ;[this.node[m], this.node[i]] = [this.node[i], this.node[m]]
        i = m
      }
    }
    return top
  }
}

const DIRS: [number, number][] = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
]

/**
 * Búsqueda de ruta de costo mínimo (con penalización de giros) desde cualquiera de los orígenes
 * hasta cualquiera de las metas. Las celdas bloqueadas no se atraviesan.
 */
function shortestRoute(blocked: Uint8Array, nx: number, nz: number, sources: number[], goals: Set<number>): number[] | null {
  const cell = CIRC.cell
  const nStates = nx * nz * 4
  const dist = new Float64Array(nStates).fill(Infinity)
  const prev = new Int32Array(nStates).fill(-1)
  const heap = new MinHeap()
  for (const s of sources) {
    for (let d = 0; d < 4; d++) {
      const st = s * 4 + d
      dist[st] = 0
      heap.push(0, st)
    }
  }
  let found = -1
  while (heap.size > 0) {
    const [c, st] = heap.pop()
    if (c > dist[st]) continue
    const cellIdx = st >> 2
    const d = st & 3
    if (goals.has(cellIdx)) {
      found = st
      break
    }
    const i = cellIdx % nx
    const j = Math.floor(cellIdx / nx)
    for (let nd = 0; nd < 4; nd++) {
      const ni = i + DIRS[nd][0]
      const nj = j + DIRS[nd][1]
      if (ni < 0 || nj < 0 || ni >= nx || nj >= nz) continue
      const ncell = nj * nx + ni
      if (blocked[ncell]) continue
      const turn = nd !== d ? CIRC.turnCost : 0
      const nc = c + cell + turn
      const nst = ncell * 4 + nd
      if (nc < dist[nst]) {
        dist[nst] = nc
        prev[nst] = st
        heap.push(nc, nst)
      }
    }
  }
  if (found < 0) return null
  const path: number[] = []
  let cur = found
  while (cur >= 0) {
    path.push(cur >> 2)
    cur = prev[cur]
  }
  return path.reverse()
}

/** Calcula la circulación de un terreno. En V1 no hay senderos secundarios (distribución de referencia). */
export function computeCirculation(state: ProjectState, scenarioId: ScenarioId): CirculationLayout {
  const sc: ScenarioConfig = state.scenarios[scenarioId]
  const access = computeAccess(state.shared, sc)
  const pedestrian = access.paths.find((p) => p.id === 'peatonal')
  const mainCenter = pedestrian?.centerline ?? []
  const main = { rects: pedestrian?.rects ?? [], length: polylineLength(mainCenter) }
  if (state.distribution !== 'V2') return { access, main, secondary: [], unreachable: [] }

  // Punto de llegada desde la calle: la entrada de la vivienda (misma definición que computeAccess).
  const house = computeHouse(state.shared.house)
  const hp = sc.layout.house
  const entrance = toWorld({ x: house.entrance.x, z: house.entrance.z - 0.6 }, hp, house.w, house.d)

  const tech = techScreenGeometry(state, scenarioId)
  const targets = [
    { id: 'techRoom', label: 'Recinto técnico de equipos', rect: tech.screen },
    { id: 'pool', label: 'Piscina', rect: worldFootprint('pool', state.shared, sc)[0] },
    { id: 'toolShed', label: 'Bodega de herramientas', rect: worldFootprint('toolShed', state.shared, sc)[0] },
  ]
  const houseRects = worldFootprint('house', state.shared, sc)
  const solids: Rect[] = [
    ...activeElements(state.shared)
      .filter((id) => id !== 'waterStorage' && id !== 'house')
      .flatMap((id) => worldFootprint(id, state.shared, sc)),
    tech.screen,
    ...access.driveway,
    ...access.apron,
    ORCHARD_PLAN[scenarioId].frame,
    ...sc.reserved.map((r) => rect(r.x0, r.z0, r.x1, r.z1)),
  ]
  const W = sc.width
  const D = sc.depth
  const half = CIRC.secondaryWidth / 2
  const cell = CIRC.cell
  const nx = Math.ceil(W / cell)
  const nz = Math.ceil(D / cell)

  // Celdas bloqueadas: el recorrido (ancho 1,2 m) centrado en la celda no puede tocar un obstáculo.
  const blocked = new Uint8Array(nx * nz)
  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++) {
      const cx = (i + 0.5) * cell
      const cz = (j + 0.5) * cell
      const swath = rect(cx - half, cz - half, cx + half, cz + half)
      const outside = swath.x0 < 0.3 || swath.z0 < 0.3 || swath.x1 > W - 0.3 || swath.z1 > D - 0.3
      const hitsHouse = houseRects.some((h) => overlaps(swath, h, 0))
      const hitsSolid = solids.some((s) => overlaps(swath, s, CIRC.clearance))
      if (outside || hitsHouse || hitsSolid) blocked[j * nx + i] = 1
    }
  }

  const secondary: SecondaryPath[] = []
  const unreachable: string[] = []
  // Orígenes de la red: la entrada y cada vértice de los senderos ya trazados.
  const networkPts: Pt[] = [entrance]
  const cellOf = (p: Pt) => Math.min(nz - 1, Math.max(0, Math.floor(p.z / cell))) * nx + Math.min(nx - 1, Math.max(0, Math.floor(p.x / cell)))

  for (const t of targets) {
    const R = t.rect
    const cx = (R.x0 + R.x1) / 2
    const cz = (R.z0 + R.z1) / 2
    const o = CIRC.arrivalOffset
    const arrivals: Pt[] = [
      { x: R.x0 - o, z: cz },
      { x: R.x1 + o, z: cz },
      { x: cx, z: R.z0 - o },
      { x: cx, z: R.z1 + o },
    ].filter((p) => p.x - half > 0.3 && p.x + half < W - 0.3 && p.z - half > 0.3 && p.z + half < D - 0.3)

    const goals = new Map<number, Pt>()
    for (const a of arrivals) goals.set(cellOf(a), a)
    const sources = Array.from(new Set(networkPts.map(cellOf)))
    const route = shortestRoute(blocked, nx, nz, sources, new Set(goals.keys()))
    if (!route) {
      unreachable.push(t.label)
      continue
    }
    const endCell = route[route.length - 1]
    const arrival = goals.get(endCell) as Pt
    // El origen real es el punto de la red más cercano a la celda de inicio.
    const startCell = route[0]
    const startPt =
      networkPts
        .filter((p) => cellOf(p) === startCell)
        .at(0) ?? { x: (startCell % nx + 0.5) * cell, z: (Math.floor(startCell / nx) + 0.5) * cell }
    const centers: Pt[] = route.map((c) => ({ x: ((c % nx) + 0.5) * cell, z: (Math.floor(c / nx) + 0.5) * cell }))
    const poly = simplify([startPt, ...centers.slice(1, -1), arrival])
    const rects = polylineRects(poly, CIRC.secondaryWidth)
    secondary.push({
      id: `secundario-${t.id}`,
      label: t.label,
      rects: subtractRects(rects, main.rects),
      centerline: poly,
      length: polylineLength(poly),
    })
    networkPts.push(...poly)
  }
  return { access, main, secondary, unreachable }
}

/** Superficies de circulación en m² y metros lineales (para la ficha y el PDF). */
export function circulationSummary(layout: CirculationLayout) {
  const mainArea = layout.main.rects.reduce((s, r) => s + rectW(r) * rectD(r), 0)
  const secArea = layout.secondary.reduce((s, p) => s + p.rects.reduce((a, r) => a + rectW(r) * rectD(r), 0), 0)
  const secLength = layout.secondary.reduce((s, p) => s + p.length, 0)
  return {
    mainLength: layout.main.length,
    mainArea,
    secondaryLength: secLength,
    secondaryArea: secArea,
    secondaryCount: layout.secondary.length,
  }
}

const CIRC_CACHE = new WeakMap<ProjectState, Partial<Record<ScenarioId, CirculationLayout>>>()

/** Circulación calculada una vez por estado del proyecto (el trazado es costoso). */
export function circulationFor(state: ProjectState, scenarioId: ScenarioId): CirculationLayout {
  let perState = CIRC_CACHE.get(state)
  if (!perState) {
    perState = {}
    CIRC_CACHE.set(state, perState)
  }
  let layout = perState[scenarioId]
  if (!layout) {
    layout = computeCirculation(state, scenarioId)
    perState[scenarioId] = layout
  }
  return layout
}

/**
 * Superficies nuevas de la distribución V2 que no son caminos del acceso: gravilla de los senderos
 * secundarios y base de hormigón del recinto técnico. Vacío en V1.
 */
export function v2Surfaces(state: ProjectState, scenarioId: ScenarioId): { gravel: Rect[]; concrete: Rect[]; all: Rect[] } {
  if (state.distribution !== 'V2') return { gravel: [], concrete: [], all: [] }
  const gravel = circulationFor(state, scenarioId).secondary.flatMap((p) => p.rects)
  const concrete = [techScreenGeometry(state, scenarioId).screen]
  return { gravel, concrete, all: [...gravel, ...concrete] }
}
