import { FEATURES } from '../config/features'
// Lógica geométrica pura (sin React ni Three.js).
// Cada elemento se describe en coordenadas locales con su huella en [0, w] × [0, d];
// su ubicación (Placement) indica el centro de la huella en el terreno y su rotación.

import { DIMENSIONS } from '../config/defaults'
import { FRONT_APRON } from './maneuver'
import type {
  ElementId,
  HouseConfig,
  Placement,
  ProjectState,
  Rect,
  ScenarioConfig,
  ScenarioId,
  SharedConfig,
  SolarConfig,
} from '../types'

export const rect = (x0: number, z0: number, x1: number, z1: number): Rect => ({
  x0: Math.min(x0, x1),
  z0: Math.min(z0, z1),
  x1: Math.max(x0, x1),
  z1: Math.max(z0, z1),
})

export const rectW = (r: Rect) => r.x1 - r.x0
export const rectD = (r: Rect) => r.z1 - r.z0
export const rectArea = (r: Rect) => rectW(r) * rectD(r)
export const rectCenter = (r: Rect) => ({ x: (r.x0 + r.x1) / 2, z: (r.z0 + r.z1) / 2 })

export function rectsOverlap(a: Rect, b: Rect, tolerance = 0.01): boolean {
  return a.x0 < b.x1 - tolerance && a.x1 > b.x0 + tolerance && a.z0 < b.z1 - tolerance && a.z1 > b.z0 + tolerance
}

export function rectInside(inner: Rect, outer: Rect, tolerance = 0.01): boolean {
  return (
    inner.x0 >= outer.x0 - tolerance &&
    inner.z0 >= outer.z0 - tolerance &&
    inner.x1 <= outer.x1 + tolerance &&
    inner.z1 <= outer.z1 + tolerance
  )
}

export function boundsOf(rects: Rect[]): Rect {
  return rects.reduce(
    (acc, r) => rect(Math.min(acc.x0, r.x0), Math.min(acc.z0, r.z0), Math.max(acc.x1, r.x1), Math.max(acc.z1, r.z1)),
    rects[0] ?? rect(0, 0, 0, 0),
  )
}

/** Convierte un punto local de un elemento a coordenadas del terreno. */
export function toWorld(p: { x: number; z: number }, placement: Placement, w: number, d: number) {
  const qx = p.x - w / 2
  const qz = p.z - d / 2
  const a = (placement.rot * Math.PI) / 180
  const cos = Math.round(Math.cos(a))
  const sin = Math.round(Math.sin(a))
  return { x: placement.x + qx * cos - qz * sin, z: placement.z + qx * sin + qz * cos }
}

export function toWorldRect(r: Rect, placement: Placement, w: number, d: number): Rect {
  const a = toWorld({ x: r.x0, z: r.z0 }, placement, w, d)
  const b = toWorld({ x: r.x1, z: r.z1 }, placement, w, d)
  return rect(a.x, a.z, b.x, b.z)
}

// ---------------------------------------------------------------------------
// Vivienda en L
// ---------------------------------------------------------------------------

export type RoomType =
  | 'living'
  | 'dining'
  | 'kitchen'
  | 'office'
  | 'laundry'
  | 'entry'
  | 'master'
  | 'bedroom'
  | 'bathroom'
  | 'ensuite'
  | 'corridor'

export interface Room {
  id: string
  name: string
  type: RoomType
  rect: Rect
}

export interface WallOpening {
  /** Distancia desde el inicio del muro al centro de la abertura. */
  offset: number
  width: number
  sill: number
  head: number
  door?: boolean
}

export interface WallSegment {
  a: { x: number; z: number }
  b: { x: number; z: number }
  openings: WallOpening[]
}

export interface HouseGeometry {
  w: number
  d: number
  socialWing: Rect
  privateWing: Rect
  rooms: Room[]
  exteriorWalls: WallSegment[]
  entrance: { x: number; z: number }
  /** Punto exterior frente al living, hacia la piscina y el quincho. */
  gardenDoor: { x: number; z: number }
}

interface RowSpec {
  depth: number
  rooms: { name: string; type: RoomType; weight: number }[]
}

/** Divide una franja en recintos proporcionales a su peso. Eje 'x': la franja corre a lo largo de x. */
function splitRow(
  rooms: RowSpec['rooms'],
  axis: 'x' | 'z',
  start: number,
  length: number,
  crossFrom: number,
  crossTo: number,
  idPrefix: string,
): Room[] {
  const total = rooms.reduce((s, r) => s + r.weight, 0) || 1
  let cursor = start
  return rooms.map((r, i) => {
    const len = (length * r.weight) / total
    const rr =
      axis === 'x' ? rect(cursor, crossFrom, cursor + len, crossTo) : rect(crossFrom, cursor, crossTo, cursor + len)
    cursor += len
    return { id: `${idPrefix}-${i}`, name: r.name, type: r.type, rect: rr }
  })
}

export function computeHouse(house: HouseConfig): HouseGeometry {
  const area = Math.max(60, house.area)
  const dA = house.socialWingDepth
  const dB = house.privateWingDepth
  const La = Math.max(dB + 2, (area * house.socialShare) / dA)
  const Lb = Math.max(4, (area * (1 - house.socialShare)) / dB)

  const socialWing = rect(0, 0, La, dA)
  const privateWing = rect(0, dA, dB, dA + Lb)

  // Ala social: franja trasera (hacia la calle) y franja delantera (hacia el jardín).
  const backDepth = Math.min(2.8, dA * 0.43)
  const ensuite = house.bathrooms >= 2
  const generalBaths = Math.max(0, house.bathrooms - (ensuite ? 1 : 0))
  // Un baño general va al ala privada; los restantes (si hay) como baño de visitas en el ala social.
  const privateBaths = Math.min(1, generalBaths)
  const guestBaths = generalBaths - privateBaths

  const backRow: RowSpec['rooms'] = [
    { name: 'Logia', type: 'laundry', weight: 1 },
    { name: 'Acceso', type: 'entry', weight: 1.1 },
    ...Array.from({ length: guestBaths }, (_, i) => ({
      name: guestBaths > 1 ? `Baño visitas ${i + 1}` : 'Baño visitas',
      type: 'bathroom' as RoomType,
      weight: 0.7,
    })),
    { name: 'Oficina', type: 'office', weight: 1.4 },
  ]
  const frontRow: RowSpec['rooms'] = [
    { name: 'Cocina con isla', type: 'kitchen', weight: 1.1 },
    { name: 'Comedor', type: 'dining', weight: 1 },
    { name: 'Living', type: 'living', weight: 1.6 },
  ]

  const rooms: Room[] = [
    ...splitRow(backRow, 'x', 0, La, 0, backDepth, 'sb'),
    ...splitRow(frontRow, 'x', 0, La, backDepth, dA, 'sf'),
  ]

  // Ala privada: dos franjas de recintos con pasillo central.
  const corridor = 1.0
  const colW = (dB - corridor) / 2
  const west: RowSpec['rooms'] = [{ name: 'Dormitorio principal', type: 'master', weight: 1.6 }]
  if (ensuite) west.push({ name: 'Baño en suite', type: 'ensuite', weight: 0.6 })
  const east: RowSpec['rooms'] = []
  for (let i = 0; i < privateBaths; i++) east.push({ name: 'Baño', type: 'bathroom', weight: 0.55 })
  const sum = (rs: RowSpec['rooms']) => rs.reduce((s, r) => s + r.weight, 0)
  for (let i = 2; i <= Math.max(1, house.bedrooms); i++) {
    const target = sum(west) <= sum(east) ? west : east
    target.push({ name: `Dormitorio ${i}`, type: 'bedroom', weight: 1 })
  }
  rooms.push(...splitRow(west, 'z', dA, Lb, 0, colW, 'pw'))
  rooms.push({ id: 'pc', name: 'Pasillo', type: 'corridor', rect: rect(colW, dA, colW + corridor, dA + Lb) })
  rooms.push(...splitRow(east, 'z', dA, Lb, colW + corridor, dB, 'pe'))

  // Muros exteriores con vanos. Los vanos se reparten por recinto.
  const winFor = (type: RoomType, garden: boolean): Omit<WallOpening, 'offset'> | null => {
    if (type === 'corridor') return null
    if (type === 'bathroom' || type === 'ensuite' || type === 'laundry')
      return { width: 0.8, sill: 1.5, head: 2.1 }
    if (garden && (type === 'living' || type === 'dining' || type === 'kitchen'))
      return { width: 2.8, sill: 0.05, head: 2.3, door: type === 'living' }
    if (type === 'entry') return { width: 1.0, sill: 0, head: 2.2, door: true }
    return { width: 1.6, sill: 0.9, head: 2.2 }
  }
  const openingsAlong = (axis: 'x' | 'z', from: number, to: number, filter: (r: Room) => boolean, garden: boolean) => {
    const res: WallOpening[] = []
    for (const r of rooms.filter(filter)) {
      const a = axis === 'x' ? r.rect.x0 : r.rect.z0
      const b = axis === 'x' ? r.rect.x1 : r.rect.z1
      const lo = Math.max(a, from)
      const hi = Math.min(b, to)
      const spec = winFor(r.type, garden)
      if (!spec || hi - lo < spec.width + 0.4) continue
      res.push({ ...spec, offset: (lo + hi) / 2 - from })
    }
    return res
  }

  const exteriorWalls: WallSegment[] = [
    // Fachada sur del ala social (calle): acceso, oficina, logia.
    {
      a: { x: 0, z: 0 },
      b: { x: La, z: 0 },
      openings: openingsAlong('x', 0, La, (r) => r.rect.z0 === 0, false),
    },
    // Fachada este del ala social.
    { a: { x: La, z: 0 }, b: { x: La, z: dA }, openings: [{ offset: dA * 0.62, width: 2.2, sill: 0.05, head: 2.3 }] },
    // Fachada norte del ala social hacia el patio (ventanales).
    {
      a: { x: dB, z: dA },
      b: { x: La, z: dA },
      openings: openingsAlong('x', dB, La, (r) => r.rect.z1 === dA, true),
    },
    // Fachada este del ala privada (hacia el patio).
    {
      a: { x: dB, z: dA },
      b: { x: dB, z: dA + Lb },
      openings: openingsAlong('z', dA, dA + Lb, (r) => Math.abs(r.rect.x1 - dB) < 1e-6, false),
    },
    // Fachada norte del ala privada.
    { a: { x: 0, z: dA + Lb }, b: { x: dB, z: dA + Lb }, openings: [] },
    // Fachada oeste completa.
    {
      a: { x: 0, z: 0 },
      b: { x: 0, z: dA + Lb },
      openings: openingsAlong('z', 0, dA + Lb, (r) => r.rect.x0 === 0 && r.rect.z0 >= dA - 1e-6, false),
    },
  ]

  const entryRoom = rooms.find((r) => r.type === 'entry')!
  const livingRoom = rooms.find((r) => r.type === 'living')!

  return {
    w: Math.max(La, dB),
    d: dA + Lb,
    socialWing,
    privateWing,
    rooms,
    exteriorWalls,
    entrance: { x: rectCenter(entryRoom.rect).x, z: 0 },
    gardenDoor: { x: rectCenter(livingRoom.rect).x, z: dA },
  }
}

// ---------------------------------------------------------------------------
// Otros elementos
// ---------------------------------------------------------------------------

export function quinchoSize(area: number) {
  const d = Math.sqrt(Math.max(6, area) / 1.2)
  return { w: Math.max(6, area) / d, d }
}

/**
 * Piscina en coordenadas locales. `water` es el espejo de agua (8 × 4 m por defecto);
 * `deck` es la huella total incluida la terraza perimetral.
 * Los escalones se ubican en el lado oeste del agua, de cara a la casa.
 */
export function computePool(shared: SharedConfig) {
  const { length, width, deckWidth } = shared.pool
  const w = length + 2 * deckWidth
  const d = width + 2 * deckWidth
  const water = rect(deckWidth, deckWidth, deckWidth + length, deckWidth + width)
  const stepDepth = 0.35
  return {
    w,
    d,
    water,
    deck: rect(0, 0, w, d),
    waterArea: length * width,
    deckArea: w * d - length * width,
    steps: [
      rect(water.x0 - stepDepth, water.z0, water.x0, water.z1),
      rect(water.x0 - 2 * stepDepth, water.z0, water.x0 - stepDepth, water.z1),
    ],
    equipment: rect(w - Math.min(1.6, deckWidth * 0.8) - 0.1, d - 1.3, w - 0.1, d - 0.1),
  }
}

/**
 * Conector de terraza entre la plataforma de la piscina y el quincho (solo distribución V2).
 * El quincho puede quedar al este, oeste, norte o sur de la plataforma; se usa el primer lado con hueco de 0,1 a 3 m
 * y solape. Coordenadas locales de la plataforma. `length` es el ancho del hueco y `area` su superficie (m²).
 */
export function terraceConnector(state: ProjectState, scenarioId: ScenarioId) {
  if (state.distribution !== 'V2') return null
  const sc = state.scenarios[scenarioId]
  const pool = computePool(state.shared)
  const q = quinchoSize(state.shared.quincho.area)
  const px0 = sc.layout.pool.x - pool.w / 2
  const pz0 = sc.layout.pool.z - pool.d / 2
  const px1 = px0 + pool.w
  const pz1 = pz0 + pool.d
  const qx0 = sc.layout.quincho.x - q.w / 2
  const qz0 = sc.layout.quincho.z - q.d / 2
  const qx1 = qx0 + q.w
  const qz1 = qz0 + q.d
  const span = (a0: number, a1: number, b0: number, b1: number) => [Math.max(a0, b0), Math.min(a1, b1)] as const
  // Cada candidato: hueco (gap) entre ambos rectángulos y solape (over) a lo largo del lado común.
  const candidates: { gap: number; over: number; x0: number; z0: number; x1: number; z1: number }[] = []
  const [zO0, zO1] = span(pz0, pz1, qz0, qz1)
  const [xO0, xO1] = span(px0, px1, qx0, qx1)
  if (qx0 >= px1) candidates.push({ gap: qx0 - px1, over: zO1 - zO0, x0: px1, z0: zO0, x1: qx0, z1: zO1 })
  if (qx1 <= px0) candidates.push({ gap: px0 - qx1, over: zO1 - zO0, x0: qx1, z0: zO0, x1: px0, z1: zO1 })
  if (qz0 >= pz1) candidates.push({ gap: qz0 - pz1, over: xO1 - xO0, x0: xO0, z0: pz1, x1: xO1, z1: qz0 })
  if (qz1 <= pz0) candidates.push({ gap: pz0 - qz1, over: xO1 - xO0, x0: xO0, z0: qz1, x1: xO1, z1: pz0 })
  const hit = candidates.find((c) => c.gap > 0.1 && c.gap <= 3 && c.over > 0)
  if (!hit) return null
  const r = rect(hit.x0 - px0, hit.z0 - pz0, hit.x1 - px0, hit.z1 - pz0)
  return { rect: r, length: hit.gap, area: hit.gap * hit.over }
}

/**
 * Área de la unión de varios rectángulos (sin contar dos veces las superposiciones).
 * Aproximación por malla de 0,25 m, suficiente para presupuestos conceptuales.
 */
export function unionArea(rects: Rect[], cell = 0.25): number {
  if (rects.length === 0) return 0
  const b = boundsOf(rects)
  const nx = Math.ceil(rectW(b) / cell)
  const nz = Math.ceil(rectD(b) / cell)
  let count = 0
  for (let i = 0; i < nx; i++) {
    const x = b.x0 + (i + 0.5) * cell
    for (let k = 0; k < nz; k++) {
      const z = b.z0 + (k + 0.5) * cell
      if (rects.some((r) => x >= r.x0 && x <= r.x1 && z >= r.z0 && z <= r.z1)) count++
    }
  }
  return count * cell * cell
}

export function computeParking(shared: SharedConfig, aisle: number = DIMENSIONS.parkingAisle) {
  const { spaces, covered } = shared.parking
  const n = Math.max(1, spaces)
  const sw = DIMENSIONS.parkingSpaceWidth
  const sd = DIMENSIONS.parkingSpaceDepth
  const margin = DIMENSIONS.parkingMargin
  const w = n * sw + 2 * margin
  const d = sd + aisle
  const slots = Array.from({ length: n }, (_, i) => ({
    rect: rect(margin + i * sw, aisle, margin + (i + 1) * sw, d),
    covered: i < Math.min(covered, n),
  }))
  const coveredCount = Math.min(covered, n)
  // Con todos los cajones techados, la cubierta es una sola estructura continua sobre la fila de cajones.
  const carport =
    coveredCount >= n ? rect(0, aisle, w, d) : coveredCount > 0 ? rect(margin, aisle, margin + coveredCount * sw, d) : null
  return {
    w,
    d,
    aisle: rect(0, 0, w, aisle),
    slots,
    carport,
  }
}

/** Número de módulos prefabricados de un tramo de longitud dada (al menos uno). */
export function precastModules(length: number) {
  return Math.max(1, Math.round(length / DIMENSIONS.precastModule))
}

const PANEL_GAP = 0.02

export function panelFootprint(solar: SolarConfig, onGround: boolean) {
  const along = DIMENSIONS.panelWidth + PANEL_GAP
  const proj = DIMENSIONS.panelLength * Math.cos((solar.tilt * Math.PI) / 180)
  // En suelo se deja distancia entre filas para evitar sombras; en techo, separación mínima de mantención.
  const pitch = onGround ? proj + DIMENSIONS.panelLength * Math.sin((solar.tilt * Math.PI) / 180) * 1.6 + 0.4 : proj + 0.3
  return { along, proj, pitch }
}

export function solarGroundSize(solar: SolarConfig) {
  const n = Math.max(1, solar.panels)
  const cols = Math.min(n, 7)
  const rows = Math.ceil(n / cols)
  const f = panelFootprint(solar, true)
  return { w: cols * f.along + 0.6, d: (rows - 1) * f.pitch + f.proj + 0.6, cols, rows }
}

export interface PanelPlacement {
  /** Centro del panel en coordenadas locales del elemento anfitrión. */
  x: number
  z: number
}

/** Distribuye paneles en una superficie rectangular local. Devuelve los ubicados y la capacidad. */
export function layoutPanels(surface: Rect, solar: SolarConfig, onGround: boolean) {
  const f = panelFootprint(solar, onGround)
  const margin = onGround ? 0.3 : 0.4
  const usableW = rectW(surface) - 2 * margin
  const usableD = rectD(surface) - 2 * margin
  const cols = Math.max(0, Math.floor(usableW / f.along))
  const rows = usableD >= f.proj ? 1 + Math.max(0, Math.floor((usableD - f.proj) / f.pitch)) : 0
  const capacity = cols * rows
  const placed: PanelPlacement[] = []
  const count = Math.min(solar.panels, capacity)
  const usedCols = Math.min(cols, count)
  const startX = surface.x0 + margin + (usableW - usedCols * f.along) / 2
  for (let i = 0; i < count; i++) {
    const c = i % Math.max(1, cols)
    const r = Math.floor(i / Math.max(1, cols))
    placed.push({
      x: startX + c * f.along + f.along / 2,
      z: surface.z0 + margin + r * f.pitch + f.proj / 2,
    })
  }
  return { placed, capacity }
}

export interface SolarLayout {
  host: 'house' | 'parking' | 'solarGround'
  panels: PanelPlacement[]
  capacity: number
  /** Altura de la superficie de apoyo. */
  baseHeight: number
}

export function computeSolar(shared: SharedConfig): SolarLayout {
  const { solar } = shared
  if (solar.location === 'roof-house') {
    const h = computeHouse(shared.house)
    // Se usa la cubierta del ala social, que es la más extensa y despejada.
    const res = layoutPanels(h.socialWing, solar, false)
    return { host: 'house', panels: res.placed, capacity: res.capacity, baseHeight: shared.house.wallHeight + 0.45 }
  }
  if (solar.location === 'roof-parking') {
    const p = computeParking(shared)
    if (!p.carport) return { host: 'parking', panels: [], capacity: 0, baseHeight: 2.6 }
    const res = layoutPanels(p.carport, solar, false)
    return { host: 'parking', panels: res.placed, capacity: res.capacity, baseHeight: 2.75 }
  }
  const g = solarGroundSize(solar)
  const res = layoutPanels(rect(0, 0, g.w, g.d), solar, true)
  return { host: 'solarGround', panels: res.placed, capacity: res.capacity, baseHeight: 0.6 }
}

// ---------------------------------------------------------------------------
// Huellas de todos los elementos
// ---------------------------------------------------------------------------

export function elementSize(id: ElementId, shared: SharedConfig, parkingAisle: number = DIMENSIONS.parkingAisle): { w: number; d: number } {
  switch (id) {
    case 'house': {
      const h = computeHouse(shared.house)
      return { w: h.w, d: h.d }
    }
    case 'pool': {
      const p = computePool(shared)
      return { w: p.w, d: p.d }
    }
    case 'quincho':
      return quinchoSize(shared.quincho.area)
    case 'parking': {
      const p = computeParking(shared, parkingAisle)
      return { w: p.w, d: p.d }
    }
    case 'techRoom':
      return { w: DIMENSIONS.techRoomWidth, d: DIMENSIONS.techRoomDepth }
    case 'toolShed':
      return { w: DIMENSIONS.toolShedWidth, d: DIMENSIONS.toolShedDepth }
    case 'waterStorage':
      return { w: DIMENSIONS.waterStorageWidth, d: DIMENSIONS.waterStorageDepth }
    case 'solarGround': {
      const g = solarGroundSize(shared.solar)
      return { w: g.w, d: g.d }
    }
  }
}

/** Huella local (puede ser varios rectángulos, como la casa en L). */
export function localFootprint(id: ElementId, shared: SharedConfig, parkingAisle: number = DIMENSIONS.parkingAisle): Rect[] {
  if (id === 'house') {
    const h = computeHouse(shared.house)
    return [h.socialWing, h.privateWing]
  }
  const { w, d } = elementSize(id, shared, parkingAisle)
  return [rect(0, 0, w, d)]
}

export function worldFootprint(id: ElementId, shared: SharedConfig, scenario: ScenarioConfig): Rect[] {
  const { w, d } = elementSize(id, shared, scenario.parkingAisle)
  return localFootprint(id, shared, scenario.parkingAisle).map((r) => toWorldRect(r, scenario.layout[id], w, d))
}

export const ELEMENT_LABELS: Record<ElementId, string> = {
  house: 'Vivienda',
  pool: 'Piscina',
  quincho: 'Quincho',
  parking: 'Estacionamientos',
  techRoom: 'Sala técnica',
  solarGround: 'Paneles en terreno',
  toolShed: 'Bodega de herramientas',
  waterStorage: 'Almacenamiento de agua',
}

/** Elementos que se muestran: los activos, excluyendo la energía solar mientras FEATURES.solar esté desactivado. */
export function visibleElements(shared: SharedConfig): ElementId[] {
  return activeElements(shared).filter((id) => FEATURES.solar || (id !== 'techRoom' && id !== 'solarGround'))
}

export function activeElements(shared: SharedConfig): ElementId[] {
  const ids: ElementId[] = ['house', 'pool', 'quincho', 'parking', 'techRoom', 'toolShed', 'waterStorage']
  if (shared.solar.location === 'ground') ids.push('solarGround')
  return ids
}

// ---------------------------------------------------------------------------
// Accesos, caminos y cierre
// ---------------------------------------------------------------------------

/** Camino en L entre dos puntos, como rectángulos de ancho dado. */
export function lPath(from: { x: number; z: number }, to: { x: number; z: number }, width: number): Rect[] {
  const hw = width / 2
  const corner = { x: from.x, z: to.z }
  const out: Rect[] = []
  if (Math.abs(corner.z - from.z) > 0.01) out.push(rect(from.x - hw, from.z, from.x + hw, corner.z + Math.sign(corner.z - from.z) * hw))
  if (Math.abs(to.x - corner.x) > 0.01) out.push(rect(corner.x - hw, corner.z - hw, to.x, corner.z + hw))
  return out
}

export interface AccessLayout {
  driveway: Rect[]
  /** Maniobra frontal pavimentada delante de los primeros cajones (conjunto girado). */
  apron: Rect[]
  /** Punto de llegada al pasillo de maniobra del estacionamiento. */
  parkingAccess: { x: number; z: number }
  paths: { id: string; rects: Rect[]; centerline?: Pt[]; length?: number }[]
}

/**
 * Partes de `a` que no quedan cubiertas por `b`. Devuelve rectángulos disjuntos entre sí.
 * Se usa para que dos pavimentos no ocupen el mismo lugar (evita z-fighting).
 */
export function subtractRect(a: Rect, b: Rect): Rect[] {
  if (!rectsOverlap(a, b, 1e-6)) return [a]
  const out: Rect[] = []
  const x0 = Math.max(a.x0, b.x0)
  const x1 = Math.min(a.x1, b.x1)
  const z0 = Math.max(a.z0, b.z0)
  const z1 = Math.min(a.z1, b.z1)
  if (z0 > a.z0) out.push(rect(a.x0, a.z0, a.x1, z0))
  if (z1 < a.z1) out.push(rect(a.x0, z1, a.x1, a.z1))
  if (x0 > a.x0) out.push(rect(a.x0, z0, x0, z1))
  if (x1 < a.x1) out.push(rect(x1, z0, a.x1, z1))
  return out.filter((r) => rectW(r) > 1e-6 && rectD(r) > 1e-6)
}

export function subtractRects(list: Rect[], cutters: Rect[]): Rect[] {
  let out = list
  for (const c of cutters) out = out.flatMap((r) => subtractRect(r, c))
  return out
}

export function computeAccess(shared: SharedConfig, scenario: ScenarioConfig): AccessLayout {
  const { w: pw, d: pd } = elementSize('parking', shared, scenario.parkingAisle)
  const parking = computeParking(shared, scenario.parkingAisle)
  const aisle = toWorldRect(parking.aisle, scenario.layout.parking, pw, pd)
  // El camino vehicular sube desde el portón hasta el borde más cercano del pasillo de maniobra.
  const gx = scenario.vehicleGateX
  const aisleMidZ = (aisle.z0 + aisle.z1) / 2
  // Conjunto girado: el carril entra por el extremo sur del pasillo, y el acceso peatonal sale por el lado exterior del pasillo (hacia la casa).
  const longitudinal = scenario.layout.parking.rot !== 0
  const aligned = longitudinal ? gx >= aisle.x0 && gx <= aisle.x1 : gx >= aisle.x0 + 2 && gx <= aisle.x1 - 2
  const targetX = aligned ? gx : Math.min(Math.max(gx, aisle.x0 + 2), aisle.x1 - 2)
  const outerX = (aisle.x0 + aisle.x1) / 2 > scenario.layout.parking.x ? aisle.x1 + 0.6 : aisle.x0 - 0.6
  const parkingAccess = longitudinal ? { x: outerX, z: aisle.z1 - 2.5 } : { x: targetX, z: aisleMidZ }
  const driveway = aligned
    ? [rect(gx - DIMENSIONS.drivewayWidth / 2, 0, gx + DIMENSIONS.drivewayWidth / 2, aisle.z0)]
    : lPath({ x: gx, z: 0 }, { x: targetX, z: longitudinal ? aisle.z0 : aisleMidZ }, DIMENSIONS.drivewayWidth)

  const house = computeHouse(shared.house)
  const hp = scenario.layout.house
  const entrance = toWorld({ x: house.entrance.x, z: house.entrance.z - 0.6 }, hp, house.w, house.d)
  const garden = toWorld({ x: house.gardenDoor.x, z: house.gardenDoor.z + 0.6 }, hp, house.w, house.d)
  const pathW = DIMENSIONS.pathWidth

  // Sendero peatonal: poligonal de eje (calle → portón → entrada), usada para las balizas.
  const pedCenterline: Pt[] = [{ x: scenario.pedestrianGateX, z: 0 }, { x: scenario.pedestrianGateX, z: entrance.z }, entrance]
  // Ruta al quincho: calculada para no atravesar el recinto de la piscina.
  const quinchoPath = quinchoRoute(shared, scenario, garden)

  const apron = longitudinal ? [toWorldRect(FRONT_APRON, scenario.layout.parking, pw, pd)] : []
  // Superficies disjuntas: la gravilla cede el espacio a la maniobra de hormigón y a los demás pavimentos.
  const quinchoFoot = worldFootprint('quincho', shared, scenario)[0]
  const parkingFoot = worldFootprint('parking', shared, scenario)
  const cutters = [...apron, ...parkingFoot, quinchoFoot]
  const drivewayClean = subtractRects(driveway, apron)
  const pedestrianRects = subtractRects(lPath({ x: scenario.pedestrianGateX, z: 0 }, entrance, DIMENSIONS.mainPathWidth), cutters)
  // El camino de estacionamiento cede al peatonal donde se cruzan (junto a la entrada).
  const parkingPathRects = subtractRects(lPath(entrance, parkingAccess, pathW), [...cutters, ...pedestrianRects])
  return {
    driveway: drivewayClean,
    apron,
    parkingAccess,
    paths: [
      { id: 'peatonal', rects: pedestrianRects, centerline: pedCenterline },
      { id: 'quincho', rects: subtractRects(quinchoPath.rects, [...cutters, ...pedestrianRects, ...parkingPathRects]), length: quinchoPath.length },
      { id: 'estacionamiento', rects: parkingPathRects },
    ],
  }
}

export interface FenceSegment {
  kind: 'front' | 'side'
  a: { x: number; z: number }
  b: { x: number; z: number }
}

/** Cierre perimetral completo, con vanos para el portón vehicular y el acceso peatonal. */
export function computeFence(scenario: ScenarioConfig) {
  const { width: W, depth: D } = scenario
  const vg = DIMENSIONS.vehicleGateWidth
  const pg = DIMENSIONS.pedestrianGateWidth
  const gates = [
    { kind: 'vehicle' as const, x0: scenario.vehicleGateX - vg / 2, x1: scenario.vehicleGateX + vg / 2 },
    { kind: 'pedestrian' as const, x0: scenario.pedestrianGateX - pg / 2, x1: scenario.pedestrianGateX + pg / 2 },
  ].sort((a, b) => a.x0 - b.x0)

  const openings = [...gates].sort((a, b) => a.x0 - b.x0)
  const segments: FenceSegment[] = []
  let cursor = 0
  for (const g of openings) {
    if (g.x0 > cursor + 0.01) segments.push({ kind: 'front', a: { x: cursor, z: 0 }, b: { x: Math.min(g.x0, W), z: 0 } })
    cursor = Math.max(cursor, g.x1)
  }
  if (cursor < W - 0.01) segments.push({ kind: 'front', a: { x: cursor, z: 0 }, b: { x: W, z: 0 } })
  segments.push({ kind: 'side', a: { x: W, z: 0 }, b: { x: W, z: D } })
  segments.push({ kind: 'side', a: { x: W, z: D }, b: { x: 0, z: D } })
  segments.push({ kind: 'side', a: { x: 0, z: D }, b: { x: 0, z: 0 } })

  const frontLength = W - openings.reduce((s, g) => s + (Math.min(g.x1, W) - Math.max(g.x0, 0)), 0)
  const sideLength = 2 * D + W
  return { segments, gates, frontLength, sideLength, perimeter: 2 * (W + D) }
}

/** Ubicación automática de los servicios básicos (pozo, fosa, empalme). */
export function computeServices(shared: SharedConfig, scenario: ScenarioConfig) {
  const house = worldFootprint('house', shared, scenario)
  const hb = boundsOf(house)
  const clampX = (x: number) => Math.min(Math.max(x, 2), scenario.width - 2)
  const clampZ = (z: number) => Math.min(Math.max(z, 2), scenario.depth - 2)
  return {
    well: { x: clampX(scenario.width - 5), z: clampZ(8) },
    septic: { x: clampX(hb.x0 - 6), z: clampZ((hb.z0 + hb.z1) / 2 + 2) },
    pole: { x: clampX(scenario.vehicleGateX + DIMENSIONS.vehicleGateWidth / 2 + 2), z: 0.8 },
  }
}

/** Árboles distribuidos sobre el perímetro interior, evitando construcciones y accesos. */
export function computeTrees(shared: SharedConfig, scenario: ScenarioConfig) {
  const n = Math.max(0, Math.round(shared.vegetation.trees))
  if (n === 0) return []
  const { width: W, depth: D } = scenario
  const inset = 3
  const blockers: Rect[] = [
    ...activeElements(shared).flatMap((id) => worldFootprint(id, shared, scenario)),
    ...computeAccess(shared, scenario).driveway,
    rect(scenario.vehicleGateX - 5, 0, scenario.vehicleGateX + 5, 8),
    rect(scenario.pedestrianGateX - 3, 0, scenario.pedestrianGateX + 3, 6),
  ]
  // Recorrido del perímetro interior: lateral este, fondo, lateral oeste, frente.
  const loop = [
    { x: inset, z: inset },
    { x: W - inset, z: inset },
    { x: W - inset, z: D - inset },
    { x: inset, z: D - inset },
  ]
  const perim = 2 * (W - 2 * inset + D - 2 * inset)
  const pts: { x: number; z: number; s: number }[] = []
  const tries = n * 3
  for (let i = 0; i < tries && pts.length < n; i++) {
    let t = ((i + 0.5) / tries) * perim
    let p = loop[0]
    for (let k = 0; k < 4; k++) {
      const a = loop[k]
      const b = loop[(k + 1) % 4]
      const len = Math.hypot(b.x - a.x, b.z - a.z)
      if (t <= len) {
        p = { x: a.x + ((b.x - a.x) * t) / len, z: a.z + ((b.z - a.z) * t) / len }
        break
      }
      t -= len
    }
    const probe = rect(p.x - 2, p.z - 2, p.x + 2, p.z + 2)
    if (blockers.some((b) => rectsOverlap(b, probe))) continue
    if (pts.some((q) => Math.hypot(q.x - p.x, q.z - p.z) < 3.5)) continue
    pts.push({ ...p, s: 0.8 + ((i * 7919) % 100) / 250 })
  }
  return pts
}

/**
 * Zona reservada para la ampliación futura de la vivienda (lado oeste del ala privada).
 * Es solo una referencia gráfica: no se construye ni se cuenta como superficie actual.
 */
export function futureZone(shared: SharedConfig, scenario: ScenarioConfig): Rect | null {
  const area = shared.future.houseExtensionArea
  if (area <= 0) return null
  const depth = 5
  const width = area / depth
  const house = computeHouse(shared.house)
  const p = scenario.layout.house
  const a = toWorld({ x: -width, z: 0 }, p, house.w, house.d)
  const b = toWorld({ x: 0, z: depth }, p, house.w, house.d)
  return rect(a.x, a.z, b.x, b.z)
}

// ---------------------------------------------------------------------------
// Exterior: ruta al quincho, cierre de seguridad de la piscina y balizas del sendero (propuesta provisional).
// ---------------------------------------------------------------------------

/** Separación aproximada de las balizas del sendero (2,5 a 3 m). */
export const WALKWAY_SPACING_TARGET = 2.75
/** Distancia de cada baliza al eje del sendero (el sendero tiene 1,2 m de ancho). */
export const BALIZA_OFFSET = 0.9
export const BALIZA_HEIGHT = 0.6
export const POOL_FENCE_HEIGHT = 1.5
export const POOL_DOOR_WIDTH = 1.0
/** Mitad del ancho de circulación peatonal: los obstáculos se inflan con este margen. */
const ROUTE_HALF = 0.6
const ROUTE_CELL = 0.3

type Pt = { x: number; z: number }

const routeCache = new Map<string, { rects: Rect[]; length: number }>()

/**
 * Ruta peatonal desde `from` hasta el borde del quincho, sin atravesar la vivienda, la piscina (con su cierre),
 * el estacionamiento ni la sala técnica. Búsqueda en rejilla de 0,3 m; los tramos rectos se devuelven como rectángulos de 1,2 m.
 */
export function quinchoRoute(shared: SharedConfig, scenario: ScenarioConfig, from: Pt): { rects: Rect[]; length: number } {
  const key = JSON.stringify([shared, scenario.layout, scenario.width, scenario.depth, scenario.parkingAisle, from])
  const cached = routeCache.get(key)
  if (cached) return cached

  const W = scenario.width
  const D = scenario.depth
  const nx = Math.round(W / ROUTE_CELL) + 1
  const nz = Math.round(D / ROUTE_CELL) + 1
  const cellPos = (idx: number) => ({ x: (idx % nx) * ROUTE_CELL, z: Math.floor(idx / nx) * ROUTE_CELL })
  const quincho = worldFootprint('quincho', shared, scenario)[0]
  const obstacles: Rect[] = []
  for (const id of ['house', 'pool', 'parking', 'techRoom', 'toolShed', 'waterStorage'] as ElementId[]) {
    for (const r of worldFootprint(id, shared, scenario)) {
      obstacles.push({ x0: r.x0 - ROUTE_HALF, z0: r.z0 - ROUTE_HALF, x1: r.x1 + ROUTE_HALF, z1: r.z1 + ROUTE_HALF })
    }
  }
  const blocked = new Uint8Array(nx * nz)
  for (let k = 0; k < nz; k++) {
    for (let i = 0; i < nx; i++) {
      const idx = k * nx + i
      const p = cellPos(idx)
      const outside = p.x < 0 || p.z < 0 || p.x > W || p.z > D
      const inside = obstacles.some((r) => p.x >= r.x0 && p.x <= r.x1 && p.z >= r.z0 && p.z <= r.z1)
      if (outside || inside) blocked[idx] = 1
    }
  }
  // Inicio y llegada quedan libres aunque estén junto a un muro.
  const startIdx = Math.round(from.z / ROUTE_CELL) * nx + Math.round(from.x / ROUTE_CELL)
  for (let idx = 0; idx < blocked.length; idx++) {
    const p = cellPos(idx)
    if (Math.hypot(p.x - from.x, p.z - from.z) < 0.9) blocked[idx] = 0
  }
  const isTarget = (idx: number) => {
    const p = cellPos(idx)
    const dx = Math.max(quincho.x0 - p.x, 0, p.x - quincho.x1)
    const dz = Math.max(quincho.z0 - p.z, 0, p.z - quincho.z1)
    return !blocked[idx] && Math.hypot(dx, dz) <= 0.35
  }
  const prev = new Int32Array(nx * nz).fill(-2)
  const queue: number[] = [startIdx]
  prev[startIdx] = -1
  let goal = -1
  for (let qi = 0; qi < queue.length && goal < 0; qi++) {
    const cur = queue[qi]
    if (isTarget(cur)) {
      goal = cur
      break
    }
    const i = cur % nx
    const k = Math.floor(cur / nx)
    for (const [di, dk] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const ni = i + di
      const nk = k + dk
      if (ni < 0 || nk < 0 || ni >= nx || nk >= nz) continue
      const nidx = nk * nx + ni
      if (blocked[nidx] || prev[nidx] !== -2) continue
      prev[nidx] = cur
      queue.push(nidx)
    }
  }
  const result = { rects: [] as Rect[], length: 0 }
  if (goal >= 0) {
    const pts: number[] = []
    for (let c = goal; c !== -1; c = prev[c]) pts.unshift(c)
    result.length = (pts.length - 1) * ROUTE_CELL
    // Agrupar tramos rectos consecutivos (mismo paso en la rejilla) en un rectángulo de 1,2 m de ancho.
    const step = (a: number, b: number) => b - a
    let runStart = 0
    for (let j = 2; j <= pts.length; j++) {
      const last = j === pts.length
      const turn = !last && step(pts[j - 2], pts[j - 1]) !== step(pts[j - 1], pts[j])
      if (last || turn) {
        const a = cellPos(pts[runStart])
        const b = cellPos(pts[j - 1])
        const horizontal = Math.abs(b.z - a.z) < 1e-9
        result.rects.push(
          horizontal
            ? rect(Math.min(a.x, b.x) - ROUTE_HALF, a.z - ROUTE_HALF, Math.max(a.x, b.x) + ROUTE_HALF, a.z + ROUTE_HALF)
            : rect(a.x - ROUTE_HALF, Math.min(a.z, b.z) - ROUTE_HALF, a.x + ROUTE_HALF, Math.max(a.z, b.z) + ROUTE_HALF),
        )
        runStart = j - 1
      }
    }
  }
  routeCache.set(key, result)
  return result
}

/** Cierre de seguridad de la piscina: sigue el borde exterior de la terraza (recinto 11 × 7 m) en los cuatro lados, sin aberturas salvo la puerta. */
export function poolEnclosure(shared: SharedConfig, scenario: ScenarioConfig) {
  const deck = worldFootprint('pool', shared, scenario)[0]
  const w = rectW(deck)
  const d = rectD(deck)
  const zc = (deck.z0 + deck.z1) / 2
  return {
    deck,
    width: w,
    depth: d,
    area: w * d,
    perimeter: 2 * (w + d),
    height: POOL_FENCE_HEIGHT,
    // La puerta se abre hacia el exterior, en el lado de la vivienda (oeste).
    door: { side: 'west' as const, x: deck.x0, z0: zc - POOL_DOOR_WIDTH / 2, z1: zc + POOL_DOOR_WIDTH / 2, width: POOL_DOOR_WIDTH },
  }
}

/** Balizas del sendero peatonal: alternadas a ambos lados, separación 2,5 a 3 m según la longitud del recorrido. */
export function walkwayFixtures(centerline: Pt[]) {
  let length = 0
  for (let i = 1; i < centerline.length; i++) length += Math.hypot(centerline[i].x - centerline[i - 1].x, centerline[i].z - centerline[i - 1].z)
  const n = Math.max(2, Math.round(length / WALKWAY_SPACING_TARGET))
  const spacing = length / n
  const fixtures: { x: number; z: number; side: 1 | -1 }[] = []
  for (let k = 0; k < n; k++) {
    let s = (k + 0.5) * spacing
    for (let i = 1; i < centerline.length; i++) {
      const a = centerline[i - 1]
      const b = centerline[i]
      const seg = Math.hypot(b.x - a.x, b.z - a.z)
      if (s <= seg || i === centerline.length - 1) {
        const t = seg > 0 ? Math.min(1, s / seg) : 0
        const x = a.x + (b.x - a.x) * t
        const z = a.z + (b.z - a.z) * t
        // Normal al tramo: hacia el lado izquierdo o derecho, alternado.
        const ux = seg > 0 ? (b.x - a.x) / seg : 0
        const uz = seg > 0 ? (b.z - a.z) / seg : 0
        const side = k % 2 === 0 ? 1 : -1
        fixtures.push({ x: x + -uz * BALIZA_OFFSET * side, z: z + ux * BALIZA_OFFSET * side, side })
        break
      }
      s -= seg
    }
  }
  return { fixtures, length, spacing }
}

// ---------------------------------------------------------------------------
// Segundo piso parcial (propuesta; dimensiones provisionales)
// Ocupa el extremo norte del ala privada. Coordenadas de la vivienda (origen en la esquina suroeste).
// ---------------------------------------------------------------------------

export type UpperRoomKind = 'bedroom' | 'closet' | 'bath' | 'circulation'

export interface UpperRoom {
  id: string
  name: string
  kind: UpperRoomKind
  rect: Rect
}

export interface UpperFloorGeometry {
  enabled: boolean
  /** Huella del volumen superior (proyección sobre el primer piso). */
  footprint: Rect
  rooms: UpperRoom[]
  /** Escalera: tramo en el pasillo de la planta baja, de la base (z mayor) al arribo (z menor). */
  stair: Rect
  stairRun: number
  /** Terraza privada, en voladizo hacia el norte del volumen. */
  terrace: Rect
  /** Apoyos conceptuales de la terraza (columnas metálicas). */
  columns: Pt[]
  area: number
  terraceArea: number
  stairArea: number
  circulationArea: number
}

export function computeUpperFloor(house: HouseConfig): UpperFloorGeometry {
  const h = computeHouse(house)
  const pw = h.privateWing
  const W = DIMENSIONS.upperFloorWidth
  const D = DIMENSIONS.upperFloorDepth
  const x0 = pw.x0
  const z1 = pw.z1
  const z0 = z1 - D
  const enabled = house.upperFloor && pw.x1 - pw.x0 >= W - 1e-6 && pw.z1 - pw.z0 >= D - 1e-6
  const footprint = rect(x0, z0, x0 + W, z1)
  const rooms: UpperRoom[] = [
    { id: 'uf-bed', name: 'Dormitorio principal', kind: 'bedroom', rect: rect(x0 + 3, z0 + 1.25, x0 + 8, z1) },
    { id: 'uf-bath', name: 'Baño privado', kind: 'bath', rect: rect(x0, z0, x0 + 3, z0 + 3) },
    { id: 'uf-wic', name: 'Walking closet', kind: 'closet', rect: rect(x0, z0 + 3, x0 + 3, z0 + 6) },
    { id: 'uf-circ', name: 'Escalera y circulación', kind: 'circulation', rect: rect(x0 + 3, z0, x0 + 8, z0 + 1.25) },
    { id: 'uf-circ2', name: 'Circulación', kind: 'circulation', rect: rect(x0, z0 + 6, x0 + 3, z1) },
  ]
  // La escalera sube desde la base (norte) hasta el arribo, en el pasillo de la ala privada (ancho 1 m).
  const run = DIMENSIONS.stairRisers * DIMENSIONS.stairTread
  const colX = x0 + (pw.x1 - pw.x0 - 1) / 2
  const arrival = z0 + 0.6
  const stair = rect(colX, arrival, colX + DIMENSIONS.stairWidth, arrival + run)
  const terrace = rect(x0 + 2, z1, x0 + 2 + DIMENSIONS.terraceWidth, z1 + DIMENSIONS.terraceDepth)
  const columns: Pt[] = [
    { x: terrace.x0 + 0.15, z: terrace.z1 - 0.15 },
    { x: terrace.x1 - 0.15, z: terrace.z1 - 0.15 },
  ]
  const area = enabled ? rectArea(footprint) : 0
  return {
    enabled,
    footprint,
    rooms: enabled ? rooms : [],
    stair,
    stairRun: run,
    terrace,
    columns,
    area,
    terraceArea: enabled ? rectArea(terrace) : 0,
    stairArea: enabled ? DIMENSIONS.stairWidth * run : 0,
    circulationArea: enabled ? rooms.filter((r) => r.kind === 'circulation').reduce((s, r) => s + rectArea(r.rect), 0) : 0,
  }
}
