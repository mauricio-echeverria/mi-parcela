// Rincón botánico: jardinera de 3 × 2 m con dos monsteras, una alocasia y un árbol de jade.
// Propuesta provisional: posiciones fijas por terreno, solo para la distribución V2.

import { v2Surfaces } from './circulation'
import type { ProjectState, Rect, ScenarioId } from '../types'
import { activeElements, computeAccess, worldFootprint } from './geometry'
import type { Card } from './info'

/** Rincón botánico: jardinera de 3 × 2 m con dos monsteras, una alocasia y un árbol de jade. */
export const BOTANICAL_PLANTER: Record<ScenarioId, Rect> = {
  A: { x0: 26, z0: 27, x1: 29, z1: 29 },
  B: { x0: 64.5, z0: 34.5, x1: 67.5, z1: 36.5 },
}

export type BotanicalKind = 'monstera' | 'alocasia' | 'jade'

export const BOTANICAL_INFO: Record<BotanicalKind, { name: string; latin: string; light: string; water: string; size: string; pets: string }> = {
  monstera: {
    name: 'Monstera',
    latin: 'Monstera deliciosa',
    light: 'Luz indirecta brillante; sin sol directo de mediodía',
    water: 'Moderado; dejar secar los primeros 3 cm del sustrato',
    size: 'Hasta 1,5 m en jardinera',
    pets: 'Tóxica si la mastican: oxalatos de calcio, irritación de boca y vómitos',
  },
  alocasia: {
    name: 'Alocasia («manto de Eva»)',
    latin: 'Alocasia spp. (especie por confirmar)',
    light: 'Luz indirecta; humedad alta',
    water: 'Constante sin encharcar',
    size: 'Hasta 1 m',
    pets: 'Tóxica: oxalatos de calcio; muy irritante si la mastican',
  },
  jade: {
    name: 'Árbol de jade',
    latin: 'Crassula ovata',
    light: 'Sol parcial o directo; mejor con algo de sombra en verano',
    water: 'Escaso; regar cuando el sustrato esté seco',
    size: '0,6 a 1,2 m',
    pets: 'Tóxico para mascotas: vómitos, letargo y falta de coordinación si lo consumen',
  },
}

/** Plantas del rincón: posiciones derivadas de la jardinera. */
export function botanicalPlants(scenarioId: ScenarioId): { kind: BotanicalKind; x: number; z: number }[] {
  const p = BOTANICAL_PLANTER[scenarioId]
  return [
    { kind: 'monstera', x: p.x0 + 0.5, z: p.z0 + 0.5 },
    { kind: 'monstera', x: p.x0 + 2.4, z: p.z0 + 0.5 },
    { kind: 'alocasia', x: p.x0 + 0.5, z: p.z0 + 1.5 },
    { kind: 'jade', x: p.x0 + 2.4, z: p.z0 + 1.5 },
  ]
}

function distRects(a: Rect, b: Rect): number {
  const dx = Math.max(a.x0 - b.x1, 0, b.x0 - a.x1)
  const dz = Math.max(a.z0 - b.z1, 0, b.z0 - a.z1)
  return Math.hypot(dx, dz)
}

/** Revisa la jardinera: dentro del terreno, lejos de construcciones, caminos y reservas. */
export function botanicalIssues(state: ProjectState, scenarioId: ScenarioId): string[] {
  if (state.distribution !== 'V2') return []
  const sc = state.scenarios[scenarioId]
  const access = computeAccess(state.shared, sc)
  const constructions: Rect[] = [
    ...activeElements(state.shared).flatMap((id) => worldFootprint(id, state.shared, sc)),
    ...access.driveway,
    ...access.apron,
    ...access.paths.flatMap((p) => p.rects),
    ...v2Surfaces(state, scenarioId).all,
  ]
  const planter = BOTANICAL_PLANTER[scenarioId]
  const issues: string[] = []
  if (!(planter.x0 >= 0 && planter.z0 >= 0 && planter.x1 <= sc.width && planter.z1 <= sc.depth)) issues.push('Rincón botánico fuera del terreno.')
  for (const c of constructions) {
    if (distRects(planter, c) < 0.3) issues.push('Rincón botánico junto a una construcción o camino.')
  }
  for (const q of sc.reserved as Rect[]) {
    if (distRects(planter, q) <= 0) issues.push('Rincón botánico dentro de un área reservada.')
  }
  return issues
}

export function botanicalCard(state: ProjectState, scenarioId: ScenarioId): Card {
  const issues = botanicalIssues(state, scenarioId)
  return {
    title: 'Rincón botánico',
    rows: [
      { label: 'Jardinera', value: '3 × 2 m, elevada 0,50 m' },
      { label: 'Plantas', value: '2 monsteras, 1 alocasia («manto de Eva», especie por confirmar) y 1 árbol de jade' },
      { label: 'Validación de ubicación', value: issues.length === 0 ? 'Sin interferencias' : issues.join(' ') },
    ],
    groups: [
      {
        title: 'Advertencia',
        rows: [{ label: 'Toxicidad', value: 'Monstera, alocasia y jade son tóxicas si las mastican los perros. Ubicar fuera de su alcance.' }],
      },
    ],
  }
}
