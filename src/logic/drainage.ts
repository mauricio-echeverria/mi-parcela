import type { ProjectState, Rect, ScenarioId } from '../types'
import { DIMENSIONS } from '../config/defaults'
import { v2Surfaces } from './circulation'
import { computeAccess, computeHouse, computeUpperFloor, poolEnclosure, rectArea, rectD, rectW, subtractRects, toWorldRect, worldFootprint } from './geometry'
import type { Card } from './info'

/**
 * Drenaje y comportamiento de la parcela frente a lluvias intensas.
 *
 * MODELO CONCEPTUAL. No es un estudio hidráulico validado: no hay levantamiento topográfico,
 * no se modela la red de drenaje pública ni la saturación del suelo. Sirve para comparar, de forma
 * explícita y reproducible, dónde podría acumularse agua con y sin las mejoras propuestas.
 *
 * Supuestos (todos explícitos y editables aquí):
 * - Malla de 0,5 m sobre el predio. Pendiente natural supuesta hacia la calle (0,5 % en A, 0,4 % en B), usada
 *   solo en la hidráulica: la escena 3D dibuja el terreno plano, y la diferencia de cota (unos 25 cm en 50 m)
 *   no se muestra. Sin levantamiento topográfico, los sectores bajos son los que deducen de esta pendiente.
 * - Lluvia uniforme sobre la superficie no cubierta. Las cubiertas de vivienda y quincho no reciben lluvia
 *   directa: vierten en su perímetro (sin mejoras) o a la jardinera de lluvia (con mejoras, por tubería enterrada).
 * - Infiltración por superficie con capacidad inicial que decae hacia la mitad en unos 30 min (Horton simplificado).
- El jardín de lluvia es una depresión de 0,20 m: retiene el agua hasta que se llena y desborda por el vertedero.
 * - Escorrentía por diferencia de cota de agua entre celdas vecinas; los muros (cierre, casa, quincho, piscina)
 *   bloquean el flujo. Los portones y la salida de drenaje son los únicos puntos de intercambio con la calle.
 * - La altura de agua en la calle depende de la intensidad (supuesto, no medido).
 */

export const CELL = 0.5

export type RainLevelId = 'none' | 'light' | 'moderate' | 'intense'

export const RAIN_LEVELS: Record<RainLevelId, { label: string; mmPerH: number; streetHead: number; description: string }> = {
  none: { label: 'Sin lluvia', mmPerH: 0, streetHead: 0, description: 'Sin precipitación.' },
  light: { label: 'Leve', mmPerH: 5, streetHead: 0, description: '5 mm/h. Calle sin lámina de agua.' },
  moderate: { label: 'Moderada', mmPerH: 15, streetHead: 0.02, description: '15 mm/h. Calle con 2 cm de lámina de agua (supuesto).' },
  intense: { label: 'Intensa', mmPerH: 40, streetHead: 0.05, description: '40 mm/h. Calle con 5 cm de lámina de agua (supuesto).' },
}

export const RAIN_ORDER: RainLevelId[] = ['none', 'light', 'moderate', 'intense']
export const RAIN_DEPTH = { default: 60, min: 10, max: 120, step: 5 } as const

/** Valores de trabajo del modelo. Cambiarlos cambia los resultados; por eso se documentan en DESIGN_DECISIONS. */
export const HYDRO = {
  /** Capacidad inicial de infiltración por superficie (mm/h). */
  infiltration: { lawn: 20, gravel: 60, concrete: 0, permeable: 60, rainGarden: 80, channel: 0 },
  /** Constante de decaimiento (h) y fracción residual de la infiltración. */
  decayH: 0.5,
  residual: 0.5,
  /** Pendiente de acondicionamiento alrededor de la vivienda y del quincho, y ancho de la franja (m). */
  gradingSlope: 0.02,
  gradingWidth: 2,
  /** Jardín de lluvia: depresión de retención bajo el nivel del terreno (m). */
  bowlDepth: 0.2,
  /** Vertedero: el hueco del borde queda esta cantidad más bajo que el resto del borde (m). */
  gapDrop: 0.02,
  /** Pendiente de la ruta de excedentes hacia la calle (m/m). */
  channelSlope: 0.01,
  /** Capacidad conceptual de la rejilla de drenaje (mm/h equivalentes por celda). */
  grateMmPerH: 120,
  /** Altura de piso de la vivienda sobre el terreno (m, propuesta). */
  floorHeight: 0.2,
  /** Número de pasos temporales por evento y barridos de escorrentía por paso. */
  steps: 120,
  sweeps: 4,
  flowCoeff: 0.2,
  stages: 6,
} as const

/** Cota de agua (m) desde la que se considera charco visible y desde la que cuenta como zona de riesgo. */
export const WET_DEPTH = 0.02
export const RISK_DEPTH = 0.05

/** Terraza del segundo piso (voladizo sobre el jardín): superficie construida en el plano del terreno. */
function upperTerraceRects(state: ProjectState, scenarioId: ScenarioId): Rect[] {
  const up = computeUpperFloor(state.shared.house)
  if (!up.enabled) return []
  const h = computeHouse(state.shared.house)
  return [toWorldRect(up.terrace, state.scenarios[scenarioId].layout.house, h.w, h.d)]
}

/**
 * Rejilla de intercepción en la cara posterior (aguas arriba) de vivienda, quincho y piscina: franja de 1 m que recoge
 * el escurrimiento del lote antes de llegar a la construcción y lo conduce por drenaje enterrado.
 */
export function interceptRects(state: ProjectState, scenarioId: ScenarioId): Rect[] {
  const sc = state.scenarios[scenarioId]
  const house = worldFootprint('house', state.shared, sc)
  const quincho = worldFootprint('quincho', state.shared, sc)
  const pool = poolEnclosure(state.shared, sc).deck
  // Cara posterior (aguas arriba) de cada construcción que recibe agua de la pendiente
  const strips = [...house, ...quincho, pool].map((q) => ({ x0: q.x0, z0: q.z1, x1: q.x1, z1: q.z1 + 1 }))
  const cutters = [...house, ...quincho, pool, ...worldFootprint('parking', state.shared, sc), ...worldFootprint('toolShed', state.shared, sc), ...worldFootprint('waterStorage', state.shared, sc), ...upperTerraceRects(state, scenarioId)]
  return subtractRects(strips, cutters)
}

export const KIND = { lawn: 0, gravel: 1, concrete: 2, permeable: 3, rainGarden: 4, grate: 5, channel: 6 } as const
const KIND_INFILTRATION = [HYDRO.infiltration.lawn, HYDRO.infiltration.gravel, HYDRO.infiltration.concrete, HYDRO.infiltration.permeable, HYDRO.infiltration.rainGarden, 0, HYDRO.infiltration.channel]

export const ZONES = [
  { id: 0, label: 'Vivienda (perímetro)' },
  { id: 1, label: 'Quincho (perímetro)' },
  { id: 2, label: 'Piscina (borde del cierre)' },
  { id: 3, label: 'Estacionamiento' },
  { id: 4, label: 'Entrada vehicular' },
  { id: 5, label: 'Entrada peatonal' },
  { id: 6, label: 'Senderos' },
  { id: 7, label: 'Cierre perimetral (panderetas)' },
  { id: 8, label: 'Jardines y áreas verdes' },
  { id: 9, label: 'Jardín de lluvia (retención esperada)' },
] as const

/** Plan de drenaje propio de cada terreno. Ubicado a partir de su distribución, no copiado de otro terreno. */
export interface DrainagePlan {
  /** Pendiente natural supuesta hacia la calle (m/m). Sin levantamiento topográfico: valor de trabajo. */
  slopeToStreet: number
  /** Jardín de lluvia: retención e infiltración. Recibe las bajadas de cubiertas por tubería enterrada. */
  rainGarden: Rect
  /** Hueco del borde del jardín por donde sale el excedente (vertedero). */
  gap: Rect
  /** Ruta de excedentes: canal revestido desde el vertedero hasta la calle. */
  channel: Rect
}

export const DRAINAGE_PLAN: Record<ScenarioId, DrainagePlan> = {
  A: {
    slopeToStreet: 0.005,
    rainGarden: { x0: 30, z0: 5, x1: 41, z1: 13 },
    gap: { x0: 34.5, z0: 4, x1: 35.5, z1: 5 },
    channel: { x0: 34, z0: 0, x1: 36, z1: 4 },
  },
  B: {
    slopeToStreet: 0.004,
    rainGarden: { x0: 62, z0: 5, x1: 76, z1: 13 },
    gap: { x0: 68.5, z0: 4, x1: 69.5, z1: 5 },
    channel: { x0: 68, z0: 0, x1: 70, z1: 4 },
  },
}

const r = (x0: number, z0: number, x1: number, z1: number): Rect => ({ x0, z0, x1, z1 })
const inRect = (x: number, z: number, q: Rect) => x >= q.x0 && x < q.x1 && z >= q.z0 && z < q.z1
/** Distancia de un punto a un rectángulo (0 si está dentro). */
function distTo(x: number, z: number, q: Rect) {
  const dx = Math.max(q.x0 - x, 0, x - q.x1)
  const dz = Math.max(q.z0 - z, 0, z - q.z1)
  return Math.hypot(dx, dz)
}
const expandRect = (q: Rect, m: number): Rect => r(q.x0 - m, q.z0 - m, q.x1 + m, q.z1 + m)

export interface Model {
  nx: number
  nz: number
  n: number
  improved: boolean
  /** 1 si la celda es muro o cubierta (no recibe ni transmite agua). */
  wall: Uint8Array
  kind: Uint8Array
  /** 1 si la celda intercambia agua con la calle (portón o salida de drenaje). */
  boundary: Uint8Array
  elev: Float32Array
  /** Cota de referencia de cada punto de la calle (el agua de la calle se mide desde aquí). */
  datum: Float32Array
  /** Vecino transitable (4 direcciones: +x, -x, +z, -z) o -1. */
  nbr: Int32Array
  /** Celdas que reciben el agua de las cubiertas. */
  roofTargets: Int32Array
  roofArea: number
  zone: Uint8Array
  /** Celdas con lluvia directa (no cubiertas). */
  rainCells: number
  /** Rectángulos de referencia (para información). */
  refs: { house: Rect[]; quincho: Rect[]; pool: Rect; parking: Rect[]; apron: Rect[]; driveway: Rect[]; paths: Rect[] }
}

export function buildModel(state: ProjectState, scenarioId: ScenarioId, improved: boolean): Model {
  const sc = state.scenarios[scenarioId]
  const shared = state.shared
  const plan = DRAINAGE_PLAN[scenarioId]
  const access = computeAccess(shared, sc)
  const house = worldFootprint('house', shared, sc)
  const quincho = worldFootprint('quincho', shared, sc)
  const parking = worldFootprint('parking', shared, sc)
  const pool = poolEnclosure(shared, sc).deck
  const paths = access.paths.flatMap((p) => p.rects)
  const extra = v2Surfaces(state, scenarioId)
  const nx = Math.round(sc.width / CELL)
  const nz = Math.round(sc.depth / CELL)
  const n = nx * nz
  const wall = new Uint8Array(n)
  const kind = new Uint8Array(n)
  const boundary = new Uint8Array(n)
  const elev = new Float32Array(n)
  const datum = new Float32Array(n)
  const zone = new Uint8Array(n)
  const gapZ = (plan.gap.z0 + plan.gap.z1) / 2
  const gapElev = plan.slopeToStreet * gapZ - HYDRO.gapDrop
  const roofRects = [...house, ...quincho]
  const intercept = improved ? interceptRects(state, scenarioId) : []
  const apronRects = access.apron
  const vg = DIMENSIONS.vehicleGateWidth / 2
  const pg = DIMENSIONS.pedestrianGateWidth / 2

  for (let iz = 0; iz < nz; iz++) {
    for (let ix = 0; ix < nx; ix++) {
      const c = iz * nx + ix
      const x = (ix + 0.5) * CELL
      const z = (iz + 0.5) * CELL
      if (roofRects.some((q) => inRect(x, z, q)) || inRect(x, z, pool)) {
        wall[c] = 1
        zone[c] = 255
        continue
      }
      // Superficies base
      let k: number = KIND.lawn
      if (access.driveway.some((q) => inRect(x, z, q))) k = KIND.gravel
      if (access.apron.some((q) => inRect(x, z, q)) || paths.some((q) => inRect(x, z, q)) || parking.some((q) => inRect(x, z, q))) k = KIND.concrete
      // V2: gravilla de senderos secundarios y base de hormigón del recinto técnico
      if (extra.gravel.some((q) => inRect(x, z, q))) k = KIND.gravel
      if (extra.concrete.some((q) => inRect(x, z, q))) k = KIND.concrete
      if (improved && (access.apron.some((q) => inRect(x, z, q)) || parking.some((q) => inRect(x, z, q)))) k = KIND.permeable
      if (improved && inRect(x, z, plan.rainGarden)) k = KIND.rainGarden
      if (improved && inRect(x, z, plan.channel)) k = KIND.channel
      // Rejilla de drenaje: franja de 0,5 m en el borde de la calzada hacia la calle de cada zona de maniobra
      if (improved && apronRects.some((q) => x >= q.x0 && x < q.x1 && z >= q.z0 && z < q.z0 + 0.5)) k = KIND.grate
      if (intercept.some((q) => inRect(x, z, q))) k = KIND.grate
      kind[c] = k

      // Cotas: pendiente natural hacia la calle; con mejoras, pendiente de acondicionamiento
      // alrededor de vivienda y quincho, depresión del jardín de lluvia y canal hacia la calle.
      let e = plan.slopeToStreet * z
      if (improved) {
        const dRoof = Math.min(...roofRects.map((q) => distTo(x, z, q)))
        if (dRoof < HYDRO.gradingWidth) e += HYDRO.gradingSlope * (HYDRO.gradingWidth - dRoof)
        if (inRect(x, z, plan.rainGarden)) e -= HYDRO.bowlDepth
        if (inRect(x, z, plan.gap)) e = gapElev
        if (inRect(x, z, plan.channel)) e = gapElev - HYDRO.channelSlope * (gapZ - z)
      }
      elev[c] = e

      // Salida hacia la calle: portones (siempre) y salida de drenaje (con mejoras)
      if (iz === 0) {
        if (Math.abs(x - sc.vehicleGateX) <= vg || Math.abs(x - sc.pedestrianGateX) <= pg) boundary[c] = 1
      }
      if (improved && iz === 0 && inRect(x, z, plan.channel)) boundary[c] = 1
      if (boundary[c]) datum[c] = e

      // Zonas de análisis (prioridad en el orden de ZONES)
      let zn = 8
      if (house.some((q) => distTo(x, z, q) < 1.5)) zn = 0
      else if (quincho.some((q) => distTo(x, z, q) < 1.5)) zn = 1
      else if (distTo(x, z, pool) < 1) zn = 2
      else if (parking.some((q) => inRect(x, z, q))) zn = 3
      else if (Math.abs(x - sc.vehicleGateX) < 3 && z < 3) zn = 4
      else if (Math.abs(x - sc.pedestrianGateX) < 3 && z < 3) zn = 5
      else if (improved && kind[c] === KIND.rainGarden) zn = 9
      else if (paths.some((q) => inRect(x, z, q))) zn = 6
      else if (ix === 0 || ix === nx - 1 || iz === nz - 1 || (iz === 0 && !boundary[c])) zn = 7
      zone[c] = zn
    }
  }

  const nbr = new Int32Array(4 * n).fill(-1)
  const rainCells = []
  for (let iz = 0; iz < nz; iz++) {
    for (let ix = 0; ix < nx; ix++) {
      const c = iz * nx + ix
      if (wall[c]) continue
      rainCells.push(c)
      if (ix < nx - 1 && !wall[c + 1]) nbr[4 * c] = c + 1
      if (ix > 0 && !wall[c - 1]) nbr[4 * c + 1] = c - 1
      if (iz < nz - 1 && !wall[c + nx]) nbr[4 * c + 2] = c + nx
      if (iz > 0 && !wall[c - nx]) nbr[4 * c + 3] = c - nx
    }
  }

  // Cubiertas: vierten en el perímetro (sin mejoras) o a la jardinera de lluvia (con mejoras)
  const targets: number[] = []
  for (let iz = 0; iz < nz; iz++) {
    for (let ix = 0; ix < nx; ix++) {
      const c = iz * nx + ix
      if (wall[c]) continue
      const x = (ix + 0.5) * CELL
      const z = (iz + 0.5) * CELL
      if (improved) {
        if (kind[c] === KIND.rainGarden) targets.push(c)
      } else if (roofRects.some((q) => distTo(x, z, q) > 0 && distTo(x, z, q) <= CELL * 1.5)) {
        targets.push(c)
      }
    }
  }
  const roofArea = roofRects.reduce((s, q) => s + rectArea(q), 0)
  const refs = { house, quincho, pool, parking, apron: access.apron, driveway: access.driveway, paths }
  return { nx, nz, n, improved, wall, kind, boundary, elev, datum, nbr, roofTargets: Int32Array.from(targets), roofArea, zone, rainCells: rainCells.length, refs }
}

export interface ZoneResult {
  id: number
  label: string
  cells: number
  maxDepth: number
  wetArea: number
  risk: 'Bajo' | 'Moderado' | 'Alto'
}

export interface SimResult {
  scenarioId: ScenarioId
  improved: boolean
  rain: RainLevelId
  depthMm: number
  durationH: number
  nx: number
  nz: number
  /** Profundidad de agua (m) en cada etapa de la lluvia; la última es el final del evento. */
  stages: Float32Array[]
  stageTimesH: number[]
  /** Profundidad máxima durante el evento por celda. */
  maxDepth: Float32Array
  /** Dirección neta del flujo acumulado (suma de caudales salientes en x y z, unidades de celda). */
  flowX: Float32Array
  flowZ: Float32Array
  peakDepth: number
  zones: ZoneResult[]
  balance: { input: number; infiltrated: number; drained: number; streetIn: number; streetOut: number; stored: number; errorPct: number }
  model: Model
}

/** Clase de acumulación para la capa cenital. */
export function depthClass(d: number): 0 | 1 | 2 {
  if (d >= RISK_DEPTH) return 2
  if (d >= WET_DEPTH) return 1
  return 0
}

function riskOf(d: number): 'Bajo' | 'Moderado' | 'Alto' {
  if (d >= 0.1) return 'Alto'
  if (d >= 0.03) return 'Moderado'
  return 'Bajo'
}

export function simulateRain(state: ProjectState, scenarioId: ScenarioId, rain: RainLevelId, depthMm: number, improved: boolean): SimResult {
  const model = buildModel(state, scenarioId, improved)
  const { nx, nz, n, nbr, wall, kind, boundary, elev, datum, roofTargets, roofArea, zone } = model
  const lvl = RAIN_LEVELS[rain]
  const h = new Float64Array(n)
  const maxH = new Float32Array(n)
  const out = new Float64Array(4 * n)
  const sOut = new Float64Array(n)
  const inflow = new Float64Array(n)
  const fluxE = new Float32Array(n)
  const fluxW = new Float32Array(n)
  const fluxN = new Float32Array(n)
  const fluxS = new Float32Array(n)
  const lot = Int32Array.from(Array.from({ length: n }, (_, c) => c).filter((c) => !wall[c]))
  const cellArea = CELL * CELL
  const ws = lvl.streetHead
  const stages: Float32Array[] = []
  const stageTimesH: number[] = []

  const durationH = lvl.mmPerH > 0 ? depthMm / lvl.mmPerH : 0
  const steps = lvl.mmPerH > 0 ? HYDRO.steps : 0
  const dt = steps ? durationH / steps : 0
  const stageSteps = new Set<number>()
  for (let k = 1; k <= HYDRO.stages; k++) stageSteps.add(Math.round((k * steps) / HYDRO.stages) - 1)

  let rainVol = 0
  let infiltrated = 0
  let drained = 0
  let streetIn = 0
  let streetOut = 0

  const route = () => {
    out.fill(0)
    sOut.fill(0)
    inflow.fill(0)
    for (let li = 0; li < lot.length; li++) {
      const c = lot[li]
      const w = elev[c] + h[c]
      let sum = 0
      for (let d = 0; d < 4; d++) {
        const m = nbr[4 * c + d]
        if (m < 0) continue
        const dw = w - (elev[m] + h[m])
        if (dw > 0) {
          const q = HYDRO.flowCoeff * dw
          out[4 * c + d] = q
          sum += q
        }
      }
      if (boundary[c]) {
        const dw = w - (datum[c] + ws)
        if (dw > 0) {
          sOut[c] = HYDRO.flowCoeff * dw
          sum += sOut[c]
        } else if (dw < 0) {
          inflow[c] = HYDRO.flowCoeff * -dw
        }
      }
      if (sum > 0) {
        const cap = h[c] * 0.9
        if (sum > cap) {
          const s = cap / sum
          for (let d = 0; d < 4; d++) out[4 * c + d] *= s
          sOut[c] *= s
        }
      }
    }
    for (let li = 0; li < lot.length; li++) {
      const c = lot[li]
      for (let d = 0; d < 4; d++) {
        const q = out[4 * c + d]
        if (q <= 0) continue
        const m = nbr[4 * c + d]
        h[c] -= q
        h[m] += q
        if (d === 0) fluxE[c] += q
        else if (d === 1) fluxW[c] += q
        else if (d === 2) fluxN[c] += q
        else fluxS[c] += q
      }
      if (sOut[c] > 0) {
        h[c] -= sOut[c]
        streetOut += sOut[c] * cellArea
      }
      if (inflow[c] > 0) {
        h[c] += inflow[c]
        streetIn += inflow[c] * cellArea
      }
    }
  }

  for (let s = 0; s < steps; s++) {
    const t = (s + 0.5) * dt
    // Lluvia directa sobre las superficies no cubiertas
    const add = (lvl.mmPerH * dt) / 1000
    for (let li = 0; li < lot.length; li++) h[lot[li]] += add
    rainVol += add * lot.length * cellArea
    // Cubiertas: volumen de la lluvia que cae sobre vivienda y quincho
    if (roofTargets.length) {
      const roofVol = (lvl.mmPerH * dt) / 1000 * roofArea
      const perCell = roofVol / roofTargets.length / cellArea
      for (let i = 0; i < roofTargets.length; i++) h[roofTargets[i]] += perCell
      rainVol += roofVol
    }
    // Infiltración que decae con el tiempo, y rejilla de drenaje
    const decay = HYDRO.residual + (1 - HYDRO.residual) * Math.exp(-t / HYDRO.decayH)
    for (let li = 0; li < lot.length; li++) {
      const c = lot[li]
      const k = kind[c]
      if (k === KIND.grate) {
        const q = Math.min(h[c], (HYDRO.grateMmPerH * dt) / 1000)
        h[c] -= q
        drained += q * cellArea
        continue
      }
      const f = KIND_INFILTRATION[k] * decay
      const q = Math.min(h[c], (f * dt) / 1000)
      h[c] -= q
      infiltrated += q * cellArea
    }
    for (let sw = 0; sw < HYDRO.sweeps; sw++) route()
    for (let c = 0; c < n; c++) if (h[c] > maxH[c]) maxH[c] = h[c]
    if (stageSteps.has(s)) {
      stages.push(Float32Array.from(h))
      stageTimesH.push((s + 1) * dt)
    }
  }

  let stored = 0
  for (let li = 0; li < lot.length; li++) stored += h[lot[li]] * cellArea
  const balanceInput = rainVol + streetIn
  const output = infiltrated + drained + streetOut + stored
  const errorPct = balanceInput > 0 ? (100 * Math.abs(balanceInput - output)) / balanceInput : 0

  // Dirección neta del flujo acumulado y estadísticas por zona
  const flowX = new Float32Array(n)
  const flowZ = new Float32Array(n)
  let peak = 0
  for (let c = 0; c < n; c++) {
    flowX[c] = fluxE[c] - fluxW[c]
    flowZ[c] = fluxN[c] - fluxS[c]
    if (maxH[c] > peak) peak = maxH[c]
  }
  const zones: ZoneResult[] = ZONES.map((z) => {
    let cells = 0
    let max = 0
    let wet = 0
    for (let c = 0; c < n; c++) {
      if (zone[c] !== z.id) continue
      cells++
      if (maxH[c] > max) max = maxH[c]
      if (maxH[c] >= WET_DEPTH) wet++
    }
    return { id: z.id, label: z.label, cells, maxDepth: max, wetArea: wet * cellArea, risk: riskOf(max) }
  })

  return {
    scenarioId,
    improved,
    rain,
    depthMm,
    durationH,
    nx,
    nz,
    stages,
    stageTimesH,
    maxDepth: maxH,
    flowX,
    flowZ,
    peakDepth: peak,
    zones,
    balance: { input: balanceInput, infiltrated, drained, streetIn, streetOut, stored, errorPct },
    model,
  }
}

/** Validación del plan de drenaje de un terreno: nada fuera del predio, sobre construcciones ni en áreas reservadas. */
export function drainageIssues(state: ProjectState, scenarioId: ScenarioId): string[] {
  const sc = state.scenarios[scenarioId]
  const plan = DRAINAGE_PLAN[scenarioId]
  const access = computeAccess(state.shared, sc)
  const built = [
    ...worldFootprint('house', state.shared, sc),
    ...worldFootprint('quincho', state.shared, sc),
    ...worldFootprint('parking', state.shared, sc),
    ...worldFootprint('toolShed', state.shared, sc),
    ...worldFootprint('waterStorage', state.shared, sc),
    ...upperTerraceRects(state, scenarioId),
    poolEnclosure(state.shared, sc).deck,
    ...access.driveway,
    ...access.apron,
    ...access.paths.flatMap((p) => p.rects),
    ...v2Surfaces(state, scenarioId).all,
  ]
  const reserved = sc.reserved
  const issues: string[] = []
  const overlaps = (a: Rect, b: Rect) => a.x0 < b.x1 && b.x0 < a.x1 && a.z0 < b.z1 && b.z0 < a.z1
  const inside = (a: Rect) => a.x0 >= 0 && a.z0 >= 0 && a.x1 <= sc.width && a.z1 <= sc.depth
  const check = (name: string, q: Rect) => {
    if (!inside(q)) issues.push(`${name} sale del predio.`)
    if (built.some((b) => overlaps(q, b))) issues.push(`${name} se superpone con una construcción o pavimento.`)
    if (reserved.some((rv) => overlaps(q, rv))) issues.push(`${name} invade un área reservada para ampliación.`)
  }
  check('La jardinera de lluvia', plan.rainGarden)
  check('La ruta de excedentes', plan.channel)
  // Margen de 1 m alrededor del jardín: sin contacto con el recinto de la piscina
  if (overlaps(expandRect(plan.rainGarden, 1), poolEnclosure(state.shared, sc).deck)) issues.push('El jardín de lluvia queda a menos de 1 m de la piscina.')
  if (overlaps(plan.channel, poolEnclosure(state.shared, sc).deck)) issues.push('La ruta de excedentes se acerca a la piscina.')
  if (plan.channel.z0 !== 0) issues.push('La ruta de excedentes debe terminar en la calle (z = 0).')
  const gateHalf = [DIMENSIONS.vehicleGateWidth / 2, DIMENSIONS.pedestrianGateWidth / 2]
  const gates = [sc.vehicleGateX, sc.pedestrianGateX]
  if (gates.some((gx, i) => gx + gateHalf[i] >= plan.channel.x0 && gx - gateHalf[i] <= plan.channel.x1)) issues.push('La salida de excedentes coincide con un portón.')
  return issues
}

/** Ficha técnica de los elementos de drenaje propuestos, con dimensiones de la misma fuente geométrica. */
export function drainageCards(state: ProjectState, scenarioId: ScenarioId): Record<'garden' | 'route' | 'grate' | 'roof' | 'grading' | 'permeable', Card> {
  const sc = state.scenarios[scenarioId]
  const plan = DRAINAGE_PLAN[scenarioId]
  const access = computeAccess(state.shared, sc)
  const num = (v: number, d = 1) => v.toLocaleString('es-CL', { minimumFractionDigits: d, maximumFractionDigits: d })
  const gw = rectW(plan.rainGarden)
  const gd = rectD(plan.rainGarden)
  const garden = gw * gd
  const chLen = rectD(plan.channel)
  const apronArea = access.apron.reduce((s, q) => s + rectArea(q), 0)
  const parkingArea = worldFootprint('parking', state.shared, sc).reduce((s, q) => s + rectArea(q), 0)
  const grateLen = access.apron.reduce((m, q) => Math.max(m, rectW(q)), 0)
  const houseRects = worldFootprint('house', state.shared, sc)
  const quinchoRects = worldFootprint('quincho', state.shared, sc)
  const roofArea = [...houseRects, ...quinchoRects].reduce((s, q) => s + rectArea(q), 0)
  // Perímetro de cubierta (media de los perímetros de los rectángulos, como estimación de la longitud de alero)
  const roofPerimeter = [...houseRects, ...quinchoRects].reduce((s, q) => s + 2 * (rectW(q) + rectD(q)), 0) / 2
  return {
    garden: {
      title: 'Jardín de lluvia (propuesta)',
      rows: [
        { label: 'Dimensiones', value: `${num(gw)} × ${num(gd)} m` },
        { label: 'Superficie', value: `${num(garden)} m²` },
        { label: 'Profundidad de retención', value: `${num(HYDRO.bowlDepth * 100, 0)} cm bajo el terreno` },
        { label: 'Capacidad de retención (conceptual)', value: `${num(garden * HYDRO.bowlDepth, 1)} m³` },
        { label: 'Función', value: 'Recibe las bajadas de la vivienda y el quincho por tubería enterrada; infiltra el agua.' },
        { label: 'Materiales', value: 'Sustrato permeable, grava de fondo, vegetación tolerante a humedad y sequía (propuesta).' },
      ],
    },
    route: {
      title: 'Ruta controlada de excedentes (propuesta)',
      rows: [
        { label: 'Longitud del canal', value: `${num(chLen)} m` },
        { label: 'Ancho', value: `${num(rectW(plan.channel))} m` },
        { label: 'Pendiente propuesta', value: `${num(HYDRO.channelSlope * 100)} %` },
        { label: 'Vertedero', value: `Hueco de ${num(rectW(plan.gap))} m en el borde sur del jardín, ${num(HYDRO.gapDrop * 100, 0)} cm más bajo que el borde` },
        { label: 'Materiales', value: 'Canal de hormigón revestido con cubierta de piedra; salida con sombrero a la calle.' },
        { label: 'Función', value: 'Lleva el excedente del vertedero de la jardinera hasta la calle. No descarga en terrenos vecinos ni en la piscina.' },
      ],
    },
    grate: {
      title: 'Rejillas de drenaje (propuesta)',
      rows: [
        { label: 'Longitud', value: `${num(grateLen)} m` },
        { label: 'Ancho', value: '0,50 m' },
        { label: 'Pendiente de la superficie', value: '0,5 % hacia la rejilla' },
        { label: 'Capacidad conceptual', value: `${num(HYDRO.grateMmPerH, 0)} mm/h equivalentes por celda` },
        { label: 'Cara posterior de la vivienda', value: `${num(interceptRects(state, scenarioId).reduce((s, q) => s + rectW(q), 0))} m de rejilla de intercepción (1 m de ancho)` },
        { label: 'Función', value: 'Recoge la escorrentía de la calzada de maniobra y del lote antes de llegar a la vivienda, y la conduce a la ruta de excedentes.' },
        { label: 'Material', value: 'Rejilla de acero galvanizado o fundición, marco de hormigón.' },
      ],
    },
    roof: {
      title: 'Bajadas y canaletas de cubierta (propuesta)',
      rows: [
        { label: 'Superficie de cubierta (vivienda y quincho)', value: `${num(roofArea)} m²` },
        { label: 'Bajadas', value: `${Math.max(2, Math.ceil(roofPerimeter / 8))} (una cada 8 m de perímetro de cubierta) · Ø 110 mm` },
        { label: 'Canaletas', value: 'Perfil metálico de 150 mm con pendiente de 0,5 %' },
        { label: 'Destino', value: 'Tubería enterrada hasta la jardinera de lluvia' },
        { label: 'Función', value: 'Evita que el agua de los techos caiga contra los muros o las fundaciones.' },
      ],
    },
    grading: {
      title: 'Pendiente de acondicionamiento (propuesta)',
      rows: [
        { label: 'Franja', value: `${num(HYDRO.gradingWidth)} m alrededor de vivienda y quincho` },
        { label: 'Pendiente', value: `${num(HYDRO.gradingSlope * 100)} % alejándose del edificio` },
        { label: 'Altura de piso de la vivienda', value: `${num(HYDRO.floorHeight * 100, 0)} cm sobre el terreno (propuesta)` },
        { label: 'Función', value: 'Hace que el agua se aleje de la construcción antes de llegar a los muros.' },
      ],
    },
    permeable: {
      title: 'Pavimento permeable (propuesta)',
      rows: [
        { label: 'Superficie', value: `${num(parkingArea + apronArea)} m² (estacionamiento y maniobra frontal)` },
        { label: 'Material', value: 'Hormigón drenante o adoquín permeable con base granular.' },
        { label: 'Capacidad de infiltración (conceptual)', value: `${num(HYDRO.infiltration.permeable, 0)} mm/h` },
        { label: 'Función', value: 'Reduce la escorrentía de la calzada; la base granular retiene el agua antes de infiltrar.' },
      ],
    },
  }
}
