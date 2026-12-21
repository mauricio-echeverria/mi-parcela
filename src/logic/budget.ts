// Estimación de costos en CLP. Son valores referenciales, no cotizaciones comerciales.
//
// Estructura del cálculo:
//   1. Cada partida tiene cantidad × precio unitario (precios editables en `state.prices`).
//   2. Las partidas se agrupan en seis bloques: terreno, construcción de la vivienda,
//      obras exteriores, servicios e instalaciones, honorarios y permisos, y reserva.
//   3. Los honorarios se calculan solo sobre edificaciones (vivienda, piscina, quincho, ampliaciones).
//   4. La reserva para imprevistos se calcula sobre todo lo construido y los servicios, sin el terreno.
//   5. Las áreas de caminos y de entrada vehicular se miden como unión geométrica, para no cobrar
//      dos veces las zonas que se superponen. El césped se descuenta de lo ya pavimentado o construido.

import type { PriceKey, ProjectState, ScenarioId, StageId } from '../types'
import { computeAccess, computeFence, computePool, computeHouse, quinchoSize, rectArea, unionArea, worldFootprint, activeElements } from './geometry'

export type BudgetCategory =
  | 'Terreno'
  | 'Vivienda'
  | 'Piscina'
  | 'Quincho'
  | 'Estacionamientos'
  | 'Cierre perimetral'
  | 'Energía solar'
  | 'Agua y saneamiento'
  | 'Jardines y caminos'
  | 'Ampliaciones'
  | 'Arquitectura y permisos'
  | 'Imprevistos'

export type BudgetGroup = 'terreno' | 'construccion' | 'obras' | 'servicios' | 'honorarios' | 'reserva'

export const GROUP_LABELS: Record<BudgetGroup, string> = {
  terreno: 'Costo del terreno',
  construccion: 'Construcción de la vivienda',
  obras: 'Obras exteriores',
  servicios: 'Servicios e instalaciones',
  honorarios: 'Honorarios y permisos',
  reserva: 'Reserva para imprevistos',
}

const CATEGORY_GROUP: Record<BudgetCategory, BudgetGroup> = {
  Terreno: 'terreno',
  Vivienda: 'construccion',
  Piscina: 'obras',
  Quincho: 'obras',
  Estacionamientos: 'obras',
  'Cierre perimetral': 'obras',
  'Jardines y caminos': 'obras',
  Ampliaciones: 'obras',
  'Energía solar': 'servicios',
  'Agua y saneamiento': 'servicios',
  'Arquitectura y permisos': 'honorarios',
  Imprevistos: 'reserva',
}

export interface BudgetLine {
  id: string
  category: BudgetCategory
  group: BudgetGroup
  label: string
  stage: StageId
  qty: number
  unit: string
  unitPrice: number
  priceKey?: PriceKey
  total: number
  /** Supuesto o nota sobre cómo se calculó la cantidad. */
  note?: string
}

export interface Budget {
  lines: BudgetLine[]
  byCategory: { category: BudgetCategory; total: number }[]
  byGroup: Record<BudgetGroup, number>
  byStage: Record<StageId, number>
  subtotal: number
  /** Inversión total: suma de todos los grupos activos. */
  total: number
  assumptions: string[]
  /** Superficie de césped efectivamente cobrada, descontando lo pavimentado y construido. */
  lawnCharged: number
  lawnConfigured: number
}

const FINISH_FACTOR = { economica: 0.9, media: 1, superior: 1.25 } as const

export function computeBudget(state: ProjectState, scenarioId: ScenarioId): Budget {
  const { shared, prices } = state
  const sc = state.scenarios[scenarioId]
  const enabled = state.stages.enabled
  const lines: BudgetLine[] = []
  const add = (
    category: BudgetCategory,
    stage: StageId,
    label: string,
    qty: number,
    unit: string,
    unitPrice: number,
    priceKey?: PriceKey,
    note?: string,
  ) => {
    if (qty <= 0) return
    lines.push({
      id: `${category}-${label}`,
      category,
      group: CATEGORY_GROUP[category],
      label,
      stage,
      qty,
      unit,
      unitPrice,
      priceKey,
      total: Math.round(qty * unitPrice),
      note,
    })
  }
  const r1 = (n: number) => Math.round(n * 10) / 10

  // Geometría de referencia
  const fence = computeFence(sc)
  const access = computeAccess(shared, sc)
  const house = computeHouse(shared.house)
  const pool = computePool(shared)
  const quincho = quinchoSize(shared.quincho.area)
  const pavedRects = [...access.driveway, ...access.paths.flatMap((p) => p.rects)]
  const pavedArea = unionArea(pavedRects)
  const builtArea = activeElements(shared)
    .filter((id) => id !== 'parking')
    .flatMap((id) => worldFootprint(id, shared, sc))
    .reduce((s, r) => s + rectArea(r), 0)
  const plotArea = sc.width * sc.depth
  const lawnAvailable = Math.max(0, plotArea - builtArea - pavedArea)
  const lawnCharged = Math.min(shared.vegetation.lawnArea, lawnAvailable)

  // 1. Terreno
  add('Terreno', 1, `Terreno ${sc.width} × ${sc.depth} m`, plotArea, 'm²', sc.landPricePerM2, undefined, 'Precio de referencia por m² del terreno.')

  // 2. Cierre perimetral
  const frontKey: PriceKey =
    shared.fence.frontType === 'metalico-decorativo'
      ? 'fenceFrontDecorative'
      : shared.fence.frontType === 'muro-mixto'
        ? 'fenceFrontWall'
        : 'fenceFrontMesh'
  const sideKey: PriceKey = shared.fence.sideType === 'metalico' ? 'fenceSideMetal' : 'fenceSideMesh'
  add('Cierre perimetral', 2, 'Cierre frontal (sin vanos de portones)', r1(fence.frontLength), 'ml', prices[frontKey], frontKey, 'Frente menos el ancho de portón y acceso peatonal.')
  add('Cierre perimetral', 2, 'Cierre lateral y fondo', r1(fence.sideLength), 'ml', prices[sideKey], sideKey, 'Dos laterales y el fondo.')
  add('Cierre perimetral', 2, 'Portón vehicular eléctrico', 1, 'u', prices.vehicleGate, 'vehicleGate')
  add('Cierre perimetral', 2, 'Acceso peatonal', 1, 'u', prices.pedestrianGate, 'pedestrianGate')
  add('Cierre perimetral', 2, 'Cámaras de seguridad', shared.fence.cameras, 'u', prices.camera, 'camera')
  const lights = Math.ceil(fence.perimeter / Math.max(5, shared.fence.lightSpacing))
  add('Cierre perimetral', 2, 'Luminarias perimetrales', lights, 'u', prices.securityLight, 'securityLight', `Una cada ${shared.fence.lightSpacing} m del perímetro.`)

  // 3. Urbanización y servicios
  add('Agua y saneamiento', 3, 'Pozo y sistema de agua', 1, 'gl', prices.well, 'well')
  add('Agua y saneamiento', 3, 'Fosa séptica y drenes', 1, 'gl', prices.septic, 'septic')
  add('Agua y saneamiento', 3, 'Empalme eléctrico', 1, 'gl', prices.electricalConnection, 'electricalConnection')
  const drivewayArea = unionArea(access.driveway)
  add('Jardines y caminos', 3, 'Camino vehicular (maicillo)', r1(drivewayArea), 'm²', prices.drivewayPerM2, 'drivewayPerM2', 'Unión geométrica del acceso desde el portón.')

  // 4. Vivienda
  const sysKey: PriceKey =
    shared.materials.system === 'madera' ? 'houseMadera' : shared.materials.system === 'sip' ? 'houseSip' : 'houseMetalcon'
  const houseUnit = prices[sysKey] * FINISH_FACTOR[shared.materials.finish]
  add(
    'Vivienda',
    4,
    `Vivienda ${shared.house.area} m² (${systemLabel(shared.materials.system)})`,
    r1(rectsArea(house.socialWing, house.privateWing)),
    'm²',
    houseUnit,
    sysKey,
    `Precio todo incluido de obra gruesa y terminaciones. Acabado ${shared.materials.finish}.`,
  )

  // 5. Energía solar
  const s = shared.solar
  add('Energía solar', 5, `Paneles ${s.panelWatts} W`, s.panels, 'u', prices.solarPanel, 'solarPanel')
  add('Energía solar', 5, 'Estructura e instalación', s.panels, 'u', prices.solarStructurePerPanel, 'solarStructurePerPanel')
  add('Energía solar', 5, 'Inversor híbrido', s.inverterKw, 'kW', prices.inverterPerKw, 'inverterPerKw')
  add('Energía solar', 5, 'Baterías de litio', s.batteryKwh, 'kWh', prices.batteryPerKwh, 'batteryPerKwh')
  if (s.gridTie) add('Energía solar', 5, 'Conexión a la red', 1, 'gl', prices.gridConnection, 'gridConnection')
  add('Energía solar', 5, 'Sala técnica', 1, 'u', prices.techRoom, 'techRoom')

  // 6. Piscina y quincho
  const waterArea = pool.waterArea
  add('Piscina', 6, `Espejo de agua ${shared.pool.length} × ${shared.pool.width} m`, waterArea, 'm²', prices.poolPerM2, 'poolPerM2')
  add('Piscina', 6, `Terraza perimetral ${r1(pool.w)} × ${r1(pool.d)} m (total)`, r1(pool.deckArea), 'm²', prices.poolDeckPerM2, 'poolDeckPerM2', 'Área de la terraza sin contar el agua.')
  add('Piscina', 6, 'Sala de filtrado y equipos', 1, 'gl', prices.poolEquipment, 'poolEquipment')
  if (shared.pool.lighting) add('Piscina', 6, 'Iluminación subacuática', 1, 'gl', prices.poolLighting, 'poolLighting')
  add('Piscina', 6, 'Reposeras', shared.pool.loungers, 'u', prices.lounger, 'lounger')
  add('Quincho', 6, `Quincho techado ${r1(quincho.w)} × ${r1(quincho.d)} m`, shared.quincho.area, 'm²', prices.quinchoPerM2, 'quinchoPerM2')
  if (shared.quincho.grill) add('Quincho', 6, 'Parrilla', 1, 'u', prices.grill, 'grill')
  if (shared.quincho.counter) add('Quincho', 6, 'Mesón', 1, 'u', prices.counter, 'counter')

  // 7. Estacionamientos y jardines
  const covered = Math.min(shared.parking.covered, shared.parking.spaces)
  add('Estacionamientos', 7, 'Estacionamientos techados', covered, 'u', prices.parkingCovered, 'parkingCovered', 'Incluye cubierta metálica.')
  add('Estacionamientos', 7, 'Estacionamientos exteriores', shared.parking.spaces - covered, 'u', prices.parkingOpen, 'parkingOpen')
  add('Jardines y caminos', 7, 'Césped', r1(lawnCharged), 'm²', prices.lawnPerM2, 'lawnPerM2', `Configurado ${shared.vegetation.lawnArea} m²; se cobra solo lo que no está pavimentado ni construido.`)
  add('Jardines y caminos', 7, 'Árboles', shared.vegetation.trees, 'u', prices.tree, 'tree')
  const pathArea = unionArea(access.paths.flatMap((p) => p.rects))
  add('Jardines y caminos', 7, 'Caminos peatonales', r1(pathArea), 'm²', prices.pathPerM2, 'pathPerM2', 'Unión geométrica de los caminos (sin doble conteo).')
  if (shared.vegetation.hedge)
    add('Jardines y caminos', 7, 'Cerco vivo perimetral', r1(fence.frontLength + fence.sideLength), 'ml', prices.hedgePerM, 'hedgePerM')

  // 8. Ampliaciones (solo si la etapa está activa)
  add('Ampliaciones', 8, 'Ampliación de la vivienda', shared.future.houseExtensionArea, 'm²', prices.futureExtensionPerM2, 'futureExtensionPerM2')
  const extraCover = Math.min(shared.future.extraCoveredSpaces, shared.parking.spaces - covered)
  add('Ampliaciones', 8, 'Techar estacionamientos adicionales', extraCover, 'u', prices.parkingCovered - prices.parkingOpen, undefined, 'Diferencia entre estacionamiento techado y exterior.')

  // Honorarios: sobre edificaciones incluidas en etapas activas
  const buildingCats = ['Vivienda', 'Piscina', 'Quincho', 'Ampliaciones']
  const works = lines
    .filter((l) => enabled[l.stage] && buildingCats.includes(l.category))
    .reduce((acc, l) => acc + l.total, 0)
  if (works > 0)
    add('Arquitectura y permisos', 4, `Arquitectura, cálculo y permisos (${prices.architecturePct}% de edificaciones)`, 1, 'gl', (works * prices.architecturePct) / 100, 'architecturePct', 'Base: vivienda, piscina, quincho y ampliaciones.')

  // Reserva: sobre todo lo construido y los servicios, sin el terreno
  const activeLines = lines.filter((l) => enabled[l.stage])
  const subtotal = activeLines.reduce((acc, l) => acc + l.total, 0)
  const nonLand = activeLines.filter((l) => l.group !== 'terreno').reduce((acc, l) => acc + l.total, 0)
  const contingency = Math.round((nonLand * prices.contingencyPct) / 100)
  if (contingency > 0)
    lines.push({
      id: 'imprevistos',
      category: 'Imprevistos',
      group: 'reserva',
      label: `Reserva para imprevistos (${prices.contingencyPct}% de lo construido y servicios)`,
      stage: 8,
      qty: 1,
      unit: 'gl',
      unitPrice: contingency,
      priceKey: 'contingencyPct',
      total: contingency,
    })

  const byStage = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0, 7: 0, 8: 0 } as Record<StageId, number>
  const byGroup: Record<BudgetGroup, number> = { terreno: 0, construccion: 0, obras: 0, servicios: 0, honorarios: 0, reserva: 0 }
  const categories = new Map<BudgetCategory, number>()
  for (const l of lines) {
    if (l.id !== 'imprevistos' && !enabled[l.stage]) continue
    if (l.id !== 'imprevistos') byStage[l.stage] += l.total
    byGroup[l.group] += l.total
    categories.set(l.category, (categories.get(l.category) ?? 0) + l.total)
  }

  const assumptions = [
    `Terreno: ${sc.width} × ${sc.depth} m a ${formatPlain(sc.landPricePerM2)} CLP/m² (referencia).`,
    `Vivienda: ${shared.house.area} m² a ${formatPlain(houseUnit)} CLP/m² (${systemLabel(shared.materials.system)}, acabado ${shared.materials.finish}). Incluye obra gruesa, terminaciones y instalaciones interiores.`,
    `Piscina: se cobra el espejo de agua (${waterArea} m²) y la terraza perimetral por separado (${r1(pool.deckArea)} m²). No se suman dos veces.`,
    `Caminos y entrada vehicular: unión geométrica; no se cobran dos veces las zonas que se superponen.`,
    `Césped: ${r1(lawnCharged)} m² cobrados de ${shared.vegetation.lawnArea} m² configurados, descontando lo pavimentado y construido.`,
    `Honorarios de arquitectura y permisos: ${prices.architecturePct}% sobre edificaciones (vivienda, piscina, quincho y ampliaciones).`,
    `Reserva para imprevistos: ${prices.contingencyPct}% sobre lo construido y servicios, sin el terreno.`,
    `Ampliaciones y etapa 8: solo se cuentan si la etapa está activa.`,
    `Todos los precios son estimaciones conceptuales en CLP, no cotizaciones comerciales.`,
  ]

  return {
    lines,
    byCategory: [...categories.entries()].map(([category, total]) => ({ category, total })),
    byGroup,
    byStage,
    subtotal,
    total: subtotal + contingency,
    assumptions,
    lawnCharged,
    lawnConfigured: shared.vegetation.lawnArea,
  }
}

function rectsArea(...rs: { x0: number; z0: number; x1: number; z1: number }[]) {
  return rs.reduce((s, r) => s + rectArea(r), 0)
}

export function systemLabel(s: string) {
  return s === 'sip' ? 'paneles SIP' : s === 'madera' ? 'madera' : 'Metalcon'
}

const clp = new Intl.NumberFormat('es-CL', { style: 'currency', currency: 'CLP', maximumFractionDigits: 0 })
export const formatCLP = (n: number) => clp.format(Math.round(n))
const formatPlain = (n: number) => new Intl.NumberFormat('es-CL', { maximumFractionDigits: 0 }).format(Math.round(n))

export function formatCompactCLP(n: number) {
  if (Math.abs(n) >= 1_000_000) return `$${(n / 1_000_000).toLocaleString('es-CL', { maximumFractionDigits: 1 })} MM`
  return formatCLP(n)
}
