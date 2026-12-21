// Migraciones del estado guardado en LocalStorage.
// Regla: nunca se pierden valores que el usuario haya cambiado. Solo se reemplazan
// los valores que siguen iguales a los originales de la versión anterior.

import type { ProjectState, ScenarioId } from '../types'
import { DEFAULT_SCENARIOS, DISTRIBUTION_LAYOUTS, createDefaultState } from '../config/defaults'

/** Valores originales de la versión 1 (antes de la fase 2). */
const V1 = {
  house: { socialShare: 0.55, socialWingDepth: 6.5, privateWingDepth: 7.6 },
  deckWidth: 2,
  layout: {
    A: { house: { x: 24.35, z: 39.7 }, pool: { x: 34, z: 45 }, quincho: { x: 33, z: 56 }, parking: { x: 11.8, z: 15.5 }, techRoom: { x: 34, z: 35 } },
    B: { house: { x: 46.35, z: 42.7 }, pool: { x: 56, z: 48 }, quincho: { x: 56, z: 60 }, parking: { x: 17.8, z: 15.5 }, techRoom: { x: 56, z: 38 } },
  },
  gates: { A: { vehicle: 11.8, pedestrian: 24 }, B: { vehicle: 17.8, pedestrian: 46 } },
}

const near = (a: number, b: number) => Math.abs(a - b) < 1e-6

/** Migra un estado guardado en la versión 1 a la versión 2 sin perder configuraciones del usuario. */
export function migrateV1(saved: Record<string, any>): ProjectState {
  const next = structuredClone(saved) as ProjectState
  const defaults = createDefaultState()

  // Vivienda: solo si los parámetros siguen siendo los originales.
  const h = next.shared?.house
  if (h && near(h.socialShare, V1.house.socialShare) && near(h.socialWingDepth, V1.house.socialWingDepth) && near(h.privateWingDepth, V1.house.privateWingDepth)) {
    Object.assign(h, { socialShare: defaults.shared.house.socialShare, socialWingDepth: defaults.shared.house.socialWingDepth, privateWingDepth: defaults.shared.house.privateWingDepth })
  }

  // Piscina: el ancho de la terraza original era 2 m; se usa el nuevo valor solo si no fue cambiado.
  if (next.shared?.pool && near(next.shared.pool.deckWidth, V1.deckWidth)) {
    next.shared.pool.deckWidth = defaults.shared.pool.deckWidth
  }

  // Ubicaciones: se reemplazan solo si el usuario no movió los elementos.
  for (const id of ['A', 'B'] as const) {
    const sc = next.scenarios?.[id]
    if (!sc) continue
    const old = V1.layout[id]
    const unchanged = (Object.keys(old) as (keyof typeof old)[]).every((k) => {
      const p = sc.layout?.[k as keyof typeof sc.layout]
      return p && near(p.x, old[k].x) && near(p.z, old[k].z)
    })
    if (unchanged) {
      sc.layout = structuredClone(DEFAULT_SCENARIOS[id].layout)
      if (near(sc.vehicleGateX, V1.gates[id].vehicle)) sc.vehicleGateX = DEFAULT_SCENARIOS[id].vehicleGateX
      if (near(sc.pedestrianGateX, V1.gates[id].pedestrian)) sc.pedestrianGateX = DEFAULT_SCENARIOS[id].pedestrianGateX
    }
  }

  next.version = 2
  return next
}

/**
 * Versión 2 → 3: estacionamiento más cerca de la vivienda y portón peatonal alineado con la entrada.
 * Solo reemplaza valores que siguen iguales a los de la versión 2; lo que el usuario haya movido se conserva.
 */
const V2 = {
  parking: { A: { x: 11.8, z: 15.5 }, B: { x: 17.8, z: 15.5 } },
  pedestrian: { A: 24, B: 49 },
}

export function migrateV2(saved: Record<string, any>): ProjectState {
  const next = structuredClone(saved) as ProjectState
  for (const id of ['A', 'B'] as const) {
    const sc = next.scenarios?.[id]
    if (!sc) continue
    const parking = sc.layout?.parking
    if (parking && near(parking.x, V2.parking[id].x) && near(parking.z, V2.parking[id].z)) {
      sc.layout.parking = { ...structuredClone(DEFAULT_SCENARIOS[id].layout.parking) }
    }
    if (near(sc.pedestrianGateX, V2.pedestrian[id])) sc.pedestrianGateX = DEFAULT_SCENARIOS[id].pedestrianGateX
  }
  next.version = 3
  return next
}

/**
 * Versión 3 → 4: cierre de panderetas prefabricadas de hormigón, de 2 m de altura.
 * Solo cambia la altura y los tipos de cierre si siguen con los valores por defecto de la versión 3.
 */
/** Versión 5: el estacionamiento queda completamente techado (6 de 6) y el pasillo de maniobra cambia. */
export function migrateV4(saved: Record<string, any>): ProjectState {
  const next = structuredClone(saved) as ProjectState
  const parking = next.shared?.parking
  if (parking && parking.covered === 2) parking.covered = 6
  next.version = 5
  return next
}

export function migrateV3(saved: Record<string, any>): ProjectState {
  const next = structuredClone(saved) as ProjectState
  const fence = next.shared?.fence
  if (fence) {
    if (near(fence.height, 1.8)) fence.height = 2
    if (fence.frontType === 'metalico-decorativo') fence.frontType = 'hormigon-prefabricado'
    if (fence.sideType === 'malla-galvanizada') fence.sideType = 'hormigon-prefabricado'
  }
  next.version = 4
  return next
}

/**
 * Versión 5 → 6: se agregan las distribuciones V1 y V2.
 * La V1 conserva las posiciones que el usuario tenga guardadas en el terreno; la V2 usa los valores por defecto.
 */
export function migrateV5(saved: Record<string, any>): ProjectState {
  const next = structuredClone(saved) as ProjectState
  const v1: Record<string, unknown> = {}
  for (const id of ['A', 'B'] as ScenarioId[]) {
    const sc = next.scenarios?.[id]
    v1[id] = {
      layout: sc?.layout ? structuredClone(sc.layout) : structuredClone(DISTRIBUTION_LAYOUTS.V1[id].layout),
      vehicleGateX: sc?.vehicleGateX ?? DISTRIBUTION_LAYOUTS.V1[id].vehicleGateX,
      pedestrianGateX: sc?.pedestrianGateX ?? DISTRIBUTION_LAYOUTS.V1[id].pedestrianGateX,
      reserved: [],
      parkingAisle: DISTRIBUTION_LAYOUTS.V1[id].parkingAisle,
    }
  }
  next.distribution = 'V1'
  next.distributions = {
    V1: v1 as ProjectState['distributions']['V1'],
    V2: structuredClone(DISTRIBUTION_LAYOUTS.V2),
  }
  next.version = 6
  return next
}

/**
 * Versión 6 → 7: V2 pasa a ser la distribución inicial y se reemplazan sus posiciones por las nuevas
 * (separaciones revisadas, áreas reservadas). V1 no se modifica.
 */
/**
 * Versión 7 → 8: la distribución V2 cambia la orientación y la posición de los estacionamientos
 * (fila longitudinal, pasillo de 6 m). Se reemplazan las posiciones guardadas de V2. V1 no se modifica.
 */
/**
 * Versión 8 → 9: la capacidad de estacionamientos baja de 6 a 4 cajones techados.
 * Solo cambia el valor por defecto anterior (6); cualquier otro valor guardado se conserva.
 */
export function migrateV8(saved: Record<string, any>): ProjectState {
  const next = structuredClone(saved) as ProjectState
  const parking = next.shared?.parking
  if (parking && parking.spaces === 6) {
    parking.spaces = 4
    parking.covered = Math.min(parking.covered, 4)
  }
  next.version = 9
  return next
}

export function migrateV7(saved: Record<string, any>): ProjectState {
  const next = structuredClone(saved) as ProjectState
  next.distributions = { ...next.distributions, V2: structuredClone(DISTRIBUTION_LAYOUTS.V2) }
  next.version = 8
  return next
}

export function migrateV6(saved: Record<string, any>): ProjectState {
  const next = structuredClone(saved) as ProjectState
  next.distribution = 'V2'
  next.distributions = { ...next.distributions, V2: structuredClone(DISTRIBUTION_LAYOUTS.V2) }
  next.version = 7
  return next
}

/**
 * Versión 9 → 10: incorpora la bodega de herramientas (`toolShed`) en las posiciones de cada distribución y terreno.
 * Solo agrega la posición que falta; no cambia las demás posiciones guardadas.
 */
export function migrateV9(saved: Record<string, any>): ProjectState {
  const next = structuredClone(saved) as ProjectState
  const ids: ScenarioId[] = ['A', 'B']
  for (const dist of ['V1', 'V2'] as const) {
    const byScenario = next.distributions?.[dist]
    if (!byScenario) continue
    for (const id of ids) {
      const layout = byScenario[id]?.layout
      if (layout && !layout.toolShed) layout.toolShed = structuredClone(DISTRIBUTION_LAYOUTS[dist][id].layout.toolShed)
    }
  }
  for (const id of ids) {
    const layout = next.scenarios?.[id]?.layout
    if (layout && !layout.toolShed) layout.toolShed = structuredClone(DISTRIBUTION_LAYOUTS[next.distribution ?? 'V2'][id].layout.toolShed)
  }
  next.version = 10
  return next
}

/** Versión 10 → 11: incorpora el segundo piso parcial (`house.upperFloor`), activo por defecto. */
/** Versión 11 → 12: color de la iluminación de la piscina (`pool.lightColor`), azul por defecto. */
export function migrateV11(saved: Record<string, any>): ProjectState {
  const next = structuredClone(saved) as ProjectState
  if (next.shared?.pool && next.shared.pool.lightColor === undefined) next.shared.pool.lightColor = 'azul'
  next.version = 12
  return next
}

/** Versión 12 → 13: incorpora el almacenamiento de agua (`waterStorage`) en las posiciones de cada distribución y terreno. */
export function migrateV12(saved: Record<string, any>): ProjectState {
  const next = structuredClone(saved) as ProjectState
  const ids: ScenarioId[] = ['A', 'B']
  for (const dist of ['V1', 'V2'] as const) {
    const byScenario = next.distributions?.[dist]
    if (!byScenario) continue
    for (const id of ids) {
      const layout = byScenario[id]?.layout
      if (layout && !layout.waterStorage) layout.waterStorage = structuredClone(DISTRIBUTION_LAYOUTS[dist][id].layout.waterStorage)
    }
  }
  for (const id of ids) {
    const layout = next.scenarios?.[id]?.layout
    if (layout && !layout.waterStorage) layout.waterStorage = structuredClone(DISTRIBUTION_LAYOUTS[next.distribution ?? 'V2'][id].layout.waterStorage)
  }
  next.version = 13
  return next
}

export function migrateV10(saved: Record<string, any>): ProjectState {
  const next = structuredClone(saved) as ProjectState
  if (next.shared?.house && next.shared.house.upperFloor === undefined) next.shared.house.upperFloor = true
  next.version = 11
  return next
}
