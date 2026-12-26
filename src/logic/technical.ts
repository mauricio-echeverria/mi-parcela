// Recinto técnico de equipos (propuesta provisional, solo distribución V2).
// Oculta el almacenamiento de agua (bombas, reserva potable y estanque de lluvia) desde el acceso y la vivienda.
// El estanque, sus capacidades y sus conexiones no cambian: el recinto se alrededor de la huella existente.

import type { ProjectState, Rect, ScenarioId } from '../types'
import { activeElements, computeAccess, rect, rectD, rectW, rectsOverlap, worldFootprint } from './geometry'
import { DIMENSIONS } from '../config/defaults'
import { rainTank } from './water'
import { ORCHARD_PLAN } from './orchard'
import type { Card, Measure } from './info'

export const TECH = {
  /** Espacio de servicio libre entre el equipo y el cerramiento, en los cuatro costados (referencial). */
  serviceMargin: 0.8,
  /** Altura referencial del cerramiento. */
  height: 2.2,
  /** Puerta de mantenimiento en la cara norte, frente a la sala de bombas. */
  gateWidth: 1.2,
  /** Jardinera exterior adosada a la cara sur, cuando hay espacio. */
  planterDepth: 0.6,
  planterHeight: 0.5,
  /** Separación mínima para circular entre el cerramiento y un camino o construcción. */
  passage: 0.8,
  /** Espacio de mantenimiento mínimo frente a la cara norte (puerta) hasta cualquier construcción. */
  maintenanceNorth: 2.0,
  /** Separación mínima al cierre perimetral. */
  fenceClearance: 1.0,
} as const

export interface TechScreenGeometry {
  /** Equipo existente, sin cambios. */
  equipment: Rect
  /** Recinto exterior del cerramiento (equipo + espacio de servicio). */
  screen: Rect
  /** Puerta de mantenimiento en la cara norte. */
  gate: { x0: number; x1: number; z: number }
  /** Jardinera exterior en la cara sur. */
  planter: Rect
  /** Sala de bombas y filtros (acceso de mantenimiento). */
  pumpRoom: Rect
}

export function techScreenGeometry(state: ProjectState, scenarioId: ScenarioId): TechScreenGeometry {
  const sc = state.scenarios[scenarioId]
  const equipment = worldFootprint('waterStorage', state.shared, sc)[0]
  const m = TECH.serviceMargin
  const screen = rect(equipment.x0 - m, equipment.z0 - m, equipment.x1 + m, equipment.z1 + m)
  const pumpRoom = rect(equipment.x0, equipment.z0, equipment.x0 + 1.5, equipment.z1)
  const cx = pumpRoom.x0 + 0.75
  const gate = { x0: cx - TECH.gateWidth / 2, x1: cx + TECH.gateWidth / 2, z: screen.z1 }
  const planter = rect(screen.x0, screen.z0 - TECH.planterDepth, screen.x1, screen.z0)
  return { equipment, screen, gate, planter, pumpRoom }
}

/**
 * Revisa el recinto técnico: dentro del terreno, con espacio de servicio y sin invadir caminos,
 * construcciones, huerto ni reservas. Devuelve observaciones (vacío si cumple).
 */
export function techScreenIssues(state: ProjectState, scenarioId: ScenarioId): string[] {
  if (state.distribution !== 'V2') return []
  const sc = state.scenarios[scenarioId]
  const g = techScreenGeometry(state, scenarioId)
  const access = computeAccess(state.shared, sc)
  const others: Rect[] = [
    ...activeElements(state.shared)
      .filter((id) => id !== 'waterStorage')
      .flatMap((id) => worldFootprint(id, state.shared, sc)),
    ...access.driveway,
    ...access.apron,
    ...access.paths.flatMap((p) => p.rects),
    ORCHARD_PLAN[scenarioId].frame,
  ]
  const issues: string[] = []
  const s = g.screen
  if (s.x0 < TECH.fenceClearance || s.z0 < TECH.fenceClearance || s.x1 > sc.width - TECH.fenceClearance || s.z1 > sc.depth - TECH.fenceClearance) {
    issues.push(`Recinto técnico: a menos de ${TECH.fenceClearance} m del cierre o fuera del terreno`)
  }
  for (const r of others) {
    const gap = Math.max(r.x0 - s.x1, s.x0 - r.x1, r.z0 - s.z1, s.z0 - r.z1)
    if (rectsOverlap(r, s, 0.01)) issues.push('Recinto técnico: se superpone con una construcción, camino u huerto')
    else if (gap < TECH.passage) issues.push(`Recinto técnico: a ${gap.toFixed(1)} m de un camino o construcción (mínimo ${TECH.passage} m)`)
  }
  for (const r of sc.reserved) {
    const rr = { x0: r.x0, z0: r.z0, x1: r.x1, z1: r.z1 }
    if (rectsOverlap(rr, s, 0.01)) issues.push('Recinto técnico: dentro de un área reservada para ampliación')
  }
  // Mantenimiento: espacio libre frente a la puerta norte hasta la vivienda.
  const house = worldFootprint('house', state.shared, sc)
  for (const h of house) {
    const overlapX = Math.min(h.x1, g.screen.x1) - Math.max(h.x0, g.screen.x0)
    if (overlapX > 0 && h.z0 > g.screen.z1) {
      const free = h.z0 - g.screen.z1
      if (free < TECH.maintenanceNorth) issues.push(`Recinto técnico: ${free.toFixed(1)} m hasta la vivienda frente a la puerta (mínimo ${TECH.maintenanceNorth} m)`)
    }
  }
  return issues
}

/** Ficha del recinto técnico: dimensiones, materiales y equipamiento. */
export function techScreenCard(state: ProjectState, scenarioId: ScenarioId): Card {
  const g = techScreenGeometry(state, scenarioId)
  const tank = rainTank(scenarioId)
  const issues = techScreenIssues(state, scenarioId)
  const w = rectW(g.screen)
  const d = rectD(g.screen)
  return {
    title: 'Recinto técnico de equipos (dimensiones provisionales)',
    rows: [
      { label: 'Dimensiones exteriores', value: `${w.toFixed(1).replace('.', ',')} m × ${d.toFixed(1).replace('.', ',')} m × ${TECH.height.toFixed(2).replace('.', ',')} m (referencial)` },
      { label: 'Superficie cerrada', value: `${(w * d).toFixed(1).replace('.', ',')} m²` },
      { label: 'Equipo protegido', value: `${rectW(g.equipment).toFixed(1).replace('.', ',')} m × ${rectD(g.equipment).toFixed(1).replace('.', ',')} m: reserva potable de ${DIMENSIONS.waterPotableLiters.toLocaleString('es-CL')} L y estanque de lluvia de ${tank.liters.toLocaleString('es-CL')} L` },
      { label: 'Espacio de servicio', value: `${TECH.serviceMargin.toFixed(1).replace('.', ',')} m en los cuatro costados` },
      { label: 'Puerta de mantenimiento', value: `${TECH.gateWidth.toFixed(1).replace('.', ',')} m, cara norte, frente a la sala de bombas` },
      { label: 'Validación', value: issues.length === 0 ? 'Sin interferencias' : `${issues.length} observaciones` },
    ],
    groups: [
      {
        title: 'Materiales y terminaciones',
        rows: [
          { label: 'Estructura', value: 'Perfiles metálicos color antracita, cada 1,2 m' },
          { label: 'Cerramiento', value: 'Listones de madera tratada (apariencia de madera), con separación para ventilación natural' },
          { label: 'Base', value: 'Losa de hormigón con pendiente hacia el drenaje, sin acumulación de agua' },
          { label: 'Jardinera exterior', value: `${rectW(g.planter).toFixed(1).replace('.', ',')} m × ${TECH.planterDepth.toFixed(1).replace('.', ',')} m, ${TECH.planterHeight.toFixed(1).replace('.', ',')} m de alto, con romero y gramíneas` },
        ],
      },
      {
        title: 'Equipamiento',
        rows: [
          { label: 'Iluminación', value: 'Luminaria de servicio interior, activada por el modo noche' },
          { label: 'Equipos', value: 'Bombas y filtros, reserva potable y estanque de lluvia (sin cambios de capacidad ni conexiones)' },
          { label: 'Generador', value: 'No incorporado al modelo. Si se instala, requiere ventilación, evacuación de gases y distancias propias; no va dentro de este recinto' },
        ],
      },
    ],
  }
}

/** Cotas del recinto técnico (se muestran con el control de medidas). */
export function techScreenMeasures(state: ProjectState, scenarioId: ScenarioId): Measure[] {
  if (state.distribution !== 'V2') return []
  const s = techScreenGeometry(state, scenarioId).screen
  const fmt = (n: number) => `${n.toFixed(1).replace('.', ',')} m`
  return [
    { id: 'tech-w', a: { x: s.x0, z: s.z1 + 1.6 }, b: { x: s.x1, z: s.z1 + 1.6 }, text: `Recinto técnico ${fmt(rectW(s))}`, side: 'above' },
    { id: 'tech-d', a: { x: s.x1 + 1.6, z: s.z0 }, b: { x: s.x1 + 1.6, z: s.z1 }, text: `Recinto técnico ${fmt(rectD(s))}`, side: 'right' },
  ]
}
