// Paisajismo mediterráneo moderado (propuesta provisional). Solo aplica a la distribución V2.
// Posiciones fijas por terreno, en coordenadas del plano (x este, z norte; la calle está en z = 0).
// La validación comprueba la distancia de cada copa a construcciones, caminos, portones, reservas y cierres.

import type { ScenarioConfig, ProjectState, ScenarioId, ElementId, Rect } from '../types'
import { activeElements, computeAccess, walkwayFixtures, worldFootprint } from './geometry'
import { VEG_SPECIES, speciesRows, type VegSpecies } from './vegetation'
import type { Card } from './info'
import { ORCHARD_PLAN } from './orchard'
import { v2Surfaces } from './circulation'

export type Species = 'olivo' | 'algarrobo' | 'granado' | 'laurel'
/** Lavanda excluida: es tóxica para perros (ASPCA), y las jardineras están en zonas de paseo. */
export type PlanterPlant = 'gramineas' | 'romero'

/** Especies de árboles de la propuesta, leídas del catálogo de vegetación. */
export const SPECIES: Record<Species, VegSpecies> = {
  olivo: VEG_SPECIES.olivo,
  algarrobo: VEG_SPECIES.algarrobo,
  granado: VEG_SPECIES.granado,
  laurel: VEG_SPECIES.laurel,
}

export type Zone = 'acceso peatonal' | 'jardín delantero' | 'jardín lateral' | 'jardín posterior' | 'fachada' | 'descanso'

export interface PlannedTree {
  species: Species
  x: number
  z: number
  zone: Zone
  /** Árbol protagonista: lleva iluminación ornamental de noche. */
  protagonist?: boolean
}

export interface PlannedPlanter {
  x0: number
  z0: number
  x1: number
  z1: number
  zone: Zone
  plants: PlanterPlant[]
}

/** Propuesta por terreno. Cada terreno tiene su propia disposición; no se replica entre A y B. */
export const LANDSCAPE_PLAN: Record<ScenarioId, { trees: PlannedTree[]; planters: PlannedPlanter[] }> = {
  // Media hectárea: 7 árboles y 3 jardineras. El fondo queda libre para futuras construcciones.
  A: {
    trees: [
      { species: 'olivo', x: 18.5, z: 6.5, zone: 'acceso peatonal' },
      { species: 'olivo', x: 29.5, z: 6.0, zone: 'acceso peatonal' },
      { species: 'algarrobo', x: 38.0, z: 17.0, zone: 'jardín delantero', protagonist: true },
      { species: 'granado', x: 7.0, z: 42.0, zone: 'jardín lateral' },
      // Fondo: fuera del huerto de árboles frutales (franja entre la vivienda y el huerto).
      { species: 'olivo', x: 7.0, z: 66.5, zone: 'jardín posterior' },
      { species: 'olivo', x: 12.5, z: 70.0, zone: 'jardín posterior' },
      { species: 'laurel', x: 4.5, z: 60.0, zone: 'jardín posterior' },
    ],
    planters: [
      { x0: 14.0, z0: 34.2, x1: 17.0, z1: 35.2, zone: 'acceso peatonal', plants: ['romero', 'gramineas'] },
      // Jardín delantero: franja baja junto al cierre, con gramíneas y romero (sin especies tóxicas para perros).
      { x0: 34.0, z0: 3.0, x1: 40.0, z1: 4.6, zone: 'jardín delantero', plants: ['gramineas', 'romero'] },
      { x0: 33.0, z0: 30.2, x1: 39.0, z1: 31.0, zone: 'fachada', plants: ['romero', 'gramineas'] },
      { x0: 46.5, z0: 36.0, x1: 49.5, z1: 37.0, zone: 'descanso', plants: ['romero'] },
    ],
  },
  // Una hectárea: 10 árboles en pequeños grupos y 3 jardineras. Jardines amplios y continuos al oeste (reserva).
  B: {
    trees: [
      { species: 'olivo', x: 44.35, z: 6.0, zone: 'acceso peatonal' },
      { species: 'olivo', x: 56.5, z: 7.0, zone: 'acceso peatonal' },
      { species: 'algarrobo', x: 62.0, z: 14.0, zone: 'jardín delantero', protagonist: true },
      { species: 'granado', x: 80.0, z: 33.0, zone: 'jardín lateral' },
      { species: 'granado', x: 88.5, z: 36.0, zone: 'jardín lateral' },
      // Fondo: fuera del huerto de árboles frutales (franja este).
      { species: 'olivo', x: 80.5, z: 74.0, zone: 'jardín posterior' },
      { species: 'olivo', x: 80.5, z: 80.5, zone: 'jardín posterior' },
      { species: 'olivo', x: 84.5, z: 77.0, zone: 'jardín posterior' },
      { species: 'laurel', x: 90.0, z: 88.0, zone: 'jardín posterior' },
      { species: 'laurel', x: 94.0, z: 84.5, zone: 'jardín posterior' },
    ],
    planters: [
      { x0: 43.0, z0: 34.0, x1: 45.0, z1: 35.0, zone: 'acceso peatonal', plants: ['romero', 'gramineas'] },
      { x0: 60.0, z0: 3.0, x1: 66.0, z1: 4.6, zone: 'jardín delantero', plants: ['gramineas', 'romero'] },
      { x0: 56.0, z0: 31.4, x1: 62.0, z1: 32.2, zone: 'fachada', plants: ['romero', 'gramineas'] },
      { x0: 76.0, z0: 36.0, x1: 79.0, z1: 37.0, zone: 'descanso', plants: ['romero'] },
    ],
  },
}

function distToRect(x: number, z: number, r: Rect): number {
  const dx = Math.max(r.x0 - x, 0, x - r.x1)
  const dz = Math.max(r.z0 - z, 0, z - r.z1)
  return Math.hypot(dx, dz)
}

/** Obstáculos del terreno: construcciones, accesos, caminos, reservas y puntos del sendero. */
function obstacles(state: ProjectState, scenarioId: ScenarioId) {
  const sc: ScenarioConfig = state.scenarios[scenarioId]
  const access = computeAccess(state.shared, sc)
  const constructions: Rect[] = [
    ...activeElements(state.shared).flatMap((id: ElementId) => worldFootprint(id, state.shared, sc)),
    ...access.driveway,
    ...access.apron,
    ...access.paths.flatMap((p) => p.rects),
    // El huerto de árboles frutales es otra plantación: los árboles de paisajismo no deben invadirlo.
    ...(state.distribution === 'V2' ? [ORCHARD_PLAN[scenarioId].frame] : []),
    // V2: senderos secundarios y recinto técnico (cerramiento y base)
    ...v2Surfaces(state, scenarioId).all,
  ]
  const reserved = sc.reserved.map((r) => ({ x0: r.x0, z0: r.z0, x1: r.x1, z1: r.z1 }) as Rect)
  const peatonal = access.paths.find((p) => p.id === 'peatonal')
  const balizas = peatonal?.centerline ? walkwayFixtures(peatonal.centerline).fixtures : []
  return { sc, constructions, reserved, balizas }
}

/**
 * Revisa cada árbol y cada jardinera de la propuesta de un terreno.
 * Devuelve la lista de interferencias o distancias insuficientes (vacía si todo cumple).
 */
export function landscapeIssues(state: ProjectState, scenarioId: ScenarioId): string[] {
  const plan = LANDSCAPE_PLAN[scenarioId]
  const { sc, constructions, reserved, balizas } = obstacles(state, scenarioId)
  const W = sc.width
  const D = sc.depth
  const issues: string[] = []
  plan.trees.forEach((t, i) => {
    const sp = SPECIES[t.species]
    const label = `${sp.name} ${i + 1}`
    // Copa: distancia mínima al borde de cualquier construcción, camino o reserva.
    const need = sp.crownAdult + 1.5
    for (const r of constructions) {
      const d = distToRect(t.x, t.z, r)
      if (d < need) issues.push(`${label}: a ${d.toFixed(1)} m de una construcción o camino (mínimo ${need.toFixed(1)} m)`)
    }
    for (const r of reserved) {
      if (distToRect(t.x, t.z, r) < sp.crownAdult) issues.push(`${label}: dentro o junto a un área reservada para ampliación`)
    }
    // Cierre perimetral: copa a al menos 2 m del cierre.
    const toFence = Math.min(t.x, W - t.x, t.z, D - t.z)
    if (toFence < sp.crownAdult + 2) issues.push(`${label}: a ${toFence.toFixed(1)} m del cierre (mínimo ${(sp.crownAdult + 2).toFixed(1)} m)`)
    // Sendero: no sobre una baliza.
    for (const b of balizas) {
      if (Math.hypot(b.x - t.x, b.z - t.z) < 1.5) issues.push(`${label}: junto a una baliza del sendero`)
    }
  })
  plan.planters.forEach((p, i) => {
    const r = { x0: p.x0, z0: p.z0, x1: p.x1, z1: p.z1 }
    if (r.x0 < 0 || r.z0 < 0 || r.x1 > W || r.z1 > D) issues.push(`Jardinera ${i + 1}: fuera del terreno`)
    for (const c of constructions) {
      const sep = Math.max(c.x0 - r.x1, r.x0 - c.x1, c.z0 - r.z1, r.z0 - c.z1)
      if (sep < 0.3) issues.push(`Jardinera ${i + 1}: junto a una construcción o camino`)
    }
    for (const q of reserved) {
      if (!(r.x1 < q.x0 || r.x0 > q.x1 || r.z1 < q.z0 || r.z0 > q.z1)) issues.push(`Jardinera ${i + 1}: dentro de un área reservada`)
    }
  })
  return issues
}

export function landscapeSummary(scenarioId: ScenarioId) {
  const plan = LANDSCAPE_PLAN[scenarioId]
  const counts = new Map<Species, number>()
  for (const t of plan.trees) counts.set(t.species, (counts.get(t.species) ?? 0) + 1)
  const zones = Array.from(new Set([...plan.trees.map((t) => t.zone), ...plan.planters.map((p) => p.zone)]))
  return { trees: plan.trees.length, planters: plan.planters.length, counts, zones }
}

/** Ficha del punto informativo «Paisajismo». Datos de la propuesta, sin precios. */
export function landscapeInfoCard(state: ProjectState, scenarioId: ScenarioId) {
  const s = landscapeSummary(scenarioId)
  const speciesRowsOut = Array.from(s.counts.entries()).map(([id, n]) => ({
    label: `${SPECIES[id].name} (${SPECIES[id].latin})`,
    value: `${n} · ${SPECIES[id].role}`,
  }))
  const issues = landscapeIssues(state, scenarioId)
  return {
    title: 'Paisajismo',
    description:
      'Jardín de inspiración mediterránea, con pocos árboles bien ubicados, áreas verdes despejadas y jardineras puntuales. Propuesta provisional.',
    traits: [
      { label: 'Cantidad de árboles', value: String(s.trees) },
      { label: 'Jardineras', value: `${s.planters}: gravilla, gramíneas y romero` },
      { label: 'Zonas de plantación', value: s.zones.join(', ') },
      ...speciesRowsOut,
      { label: 'Validación de distancias', value: issues.length === 0 ? 'Sin interferencias' : `${issues.length} observaciones` },
    ],
    dimensions: Array.from(s.counts.keys()).map((id) => ({
      label: `${SPECIES[id].name}, altura adulta`,
      value: SPECIES[id].heightAdult,
    })),
    note: 'Especies, ubicaciones y tamaños son propuestas provisionales. Validar según suelo, riego, exposición y tamaño adulto real.',
  }
}

/** Ficha por especie para el inspector: agrupa los ejemplares de cada especie. */
export function landscapeCard(state: ProjectState, scenarioId: ScenarioId): Card {
  const s = landscapeSummary(scenarioId)
  const plan = LANDSCAPE_PLAN[scenarioId]
  const issues = landscapeIssues(state, scenarioId)
  const planters = plan.planters.map((p) => p.plants.length)
  return {
    title: 'Jardines y vegetación',
    rows: [
      { label: 'Árboles', value: String(s.trees) },
      { label: 'Jardineras', value: `${s.planters} (${planters.join(', ')} plantas tipo)` },
      { label: 'Validación de distancias', value: issues.length === 0 ? 'Sin interferencias' : `${issues.length} observaciones` },
    ],
    groups: Array.from(s.counts.entries()).map(([id, n]) => ({
      title: `${SPECIES[id].name}, ${n} ejemplar${n > 1 ? 'es' : ''}`,
      rows: speciesRows(SPECIES[id], n),
    })),
  }
}
