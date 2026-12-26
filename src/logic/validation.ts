// Validaciones básicas de la propuesta en cada terreno.

import { computeManeuvers } from './info'
import { orchardIssues } from './orchard'
import { techScreenIssues } from './technical'
import { circulationFor } from './circulation'
import { VEHICLES } from './maneuver'
import { quinchoLayoutIssues } from './quincho'
import type { ElementId, ProjectState, Rect, ScenarioId } from '../types'
import {
  ELEMENT_LABELS,
  computeHouse,
  rectArea,
  activeElements,
  computeAccess,
  computeFence,
  computeParking,
  quinchoSize,
  computeSolar,
  elementSize,
  rect,
  rectsOverlap,
  rectInside,
  toWorldRect,
  worldFootprint,
} from './geometry'

export interface Issue {
  level: 'error' | 'warning'
  message: string
  elements?: ElementId[]
}

/** Distancia mínima recomendada entre construcciones y el deslinde. */
const SETBACK = 1.5

/** Distancia libre entre dos rectángulos (0 si se tocan o se solapan). */
function rectGap(a: Rect, b: Rect): number {
  const dx = Math.max(b.x0 - a.x1, a.x0 - b.x1, 0)
  const dz = Math.max(b.z0 - a.z1, a.z0 - b.z1, 0)
  return Math.hypot(dx, dz)
}

/** Separaciones orientativas entre construcciones (m). No son restricciones normativas. */
const CLEARANCE = {
  poolCirculation: 1.5,
  parkingToHouse: 3,
  poolToQuincho: 1.5,
}

export function validateScenario(state: ProjectState, scenarioId: ScenarioId): Issue[] {
  const { shared } = state
  const sc = state.scenarios[scenarioId]
  const issues: Issue[] = []
  const plot = rect(0, 0, sc.width, sc.depth)
  const inner = rect(SETBACK, SETBACK, sc.width - SETBACK, sc.depth - SETBACK)
  const ids = activeElements(shared)
  const prints = new Map(ids.map((id) => [id, worldFootprint(id, shared, sc)]))

  // Fuera del terreno o pegado al deslinde.
  for (const id of ids) {
    const rects = prints.get(id)!
    if (!rects.every((r) => rectInside(r, plot))) {
      issues.push({ level: 'error', message: `${ELEMENT_LABELS[id]} queda fuera del terreno.`, elements: [id] })
    } else if (!rects.every((r) => rectInside(r, inner))) {
      issues.push({
        level: 'warning',
        message: `${ELEMENT_LABELS[id]} está a menos de ${SETBACK} m del deslinde.`,
        elements: [id],
      })
    }
  }

  // Superposiciones entre elementos.
  for (let i = 0; i < ids.length; i++) {
    for (let j = i + 1; j < ids.length; j++) {
      const a = ids[i]
      const b = ids[j]
      const hit = prints.get(a)!.some((ra) => prints.get(b)!.some((rb) => rectsOverlap(ra, rb)))
      if (!hit) continue
      const poolOnBuilding = (a === 'pool' || b === 'pool') && [a, b].some((x) => x === 'house' || x === 'quincho' || x === 'techRoom')
      issues.push({
        level: 'error',
        message: poolOnBuilding
          ? `La piscina se superpone con ${ELEMENT_LABELS[a === 'pool' ? b : a].toLowerCase()}.`
          : `${ELEMENT_LABELS[a]} se superpone con ${ELEMENT_LABELS[b].toLowerCase()}.`,
        elements: [a, b],
      })
    }
  }

  // Acceso vehicular.
  const access = computeAccess(shared, sc)
  const parking = computeParking(shared, sc.parkingAisle)
  const { w: pw, d: pd } = elementSize('parking', shared, sc.parkingAisle)
  const slots = parking.slots.map((s) => toWorldRect(s.rect, sc.layout.parking, pw, pd))
  if ([...access.driveway, ...access.apron].some((d) => slots.some((s) => rectsOverlap(d, s)))) {
    issues.push({
      level: 'error',
      message: 'El camino vehicular cruza los estacionamientos: el pasillo de maniobra debe quedar hacia el portón.',
      elements: ['parking'],
    })
  }
  for (const id of ids) {
    if (id === 'parking') continue
    if ([...access.driveway, ...access.apron].some((d) => prints.get(id)!.some((r) => rectsOverlap(d, r)))) {
      issues.push({
        level: 'error',
        message: `El acceso vehicular está bloqueado por ${ELEMENT_LABELS[id].toLowerCase()}.`,
        elements: [id, 'parking'],
      })
    }
  }
  const aisle = toWorldRect(parking.aisle, sc.layout.parking, pw, pd)
  const aisleDepth = Math.min(aisle.x1 - aisle.x0, aisle.z1 - aisle.z0)
  if (aisleDepth < sc.parkingAisle - 0.01) {
    issues.push({ level: 'warning', message: `El pasillo de maniobra es menor a ${sc.parkingAisle} m.`, elements: ['parking'] })
  }
  const qs = quinchoSize(shared.quincho.area)
  for (const msg of quinchoLayoutIssues(qs.w, qs.d)) {
    issues.push({ level: 'warning', message: `Quincho: ${msg}.`, elements: ['quincho'] })
  }
  const failing = computeManeuvers(state, scenarioId).filter((m) => !m.feasible)
  if (failing.length) {
    const list = failing.map((m) => `${VEHICLES.find((v) => v.id === m.vehicle)?.label.toLowerCase()} en cajón ${m.slot + 1}`)
    issues.push({ level: 'warning', message: `Maniobra no validada: ${list.join('; ')}.`, elements: ['parking'] })
  }

  // Separaciones entre construcciones y áreas reservadas (cada terreno, por separado).
  const rectsOf = (id: ElementId) => prints.get(id) ?? []
  const pairGap = (a: ElementId, b: ElementId) => {
    let best = Infinity
    for (const ra of rectsOf(a)) for (const rb of rectsOf(b)) best = Math.min(best, rectGap(ra, rb))
    return best
  }
  const check = (a: ElementId, b: ElementId, min: number, message: string) => {
    if (!ids.includes(a) || !ids.includes(b)) return
    if (pairGap(a, b) < min - 0.01) issues.push({ level: 'warning', message, elements: [a, b] })
  }
  check('parking', 'house', CLEARANCE.parkingToHouse, `El estacionamiento queda a menos de ${CLEARANCE.parkingToHouse} m de la vivienda.`)
  check('pool', 'house', CLEARANCE.poolCirculation, `La circulación entre la piscina y la vivienda es menor a ${CLEARANCE.poolCirculation} m.`)
  check('pool', 'quincho', CLEARANCE.poolToQuincho, `La terraza entre la piscina y el quincho es menor a ${CLEARANCE.poolToQuincho} m.`)
  for (const area of sc.reserved) {
    const r = rect(area.x0, area.z0, area.x1, area.z1)
    if (!rectInside(r, plot)) issues.push({ level: 'error', message: `${area.label} queda fuera del terreno.` })
    for (const id of ids) {
      if (rectsOf(id).some((p) => rectsOverlap(p, r))) {
        issues.push({ level: 'warning', message: `${area.label} se superpone con ${ELEMENT_LABELS[id].toLowerCase()}.`, elements: [id] })
      }
    }
  }
  if (shared.parking.spaces < 1) {
    issues.push({ level: 'warning', message: 'No hay estacionamientos definidos.', elements: ['parking'] })
  }

  // Cierre perimetral.
  const fence = computeFence(sc)
  for (const g of fence.gates) {
    if (g.x0 < 0 || g.x1 > sc.width) {
      issues.push({
        level: 'error',
        message: `El ${g.kind === 'vehicle' ? 'portón vehicular' : 'acceso peatonal'} queda fuera del frente: el cierre quedaría incompleto.`,
      })
    }
  }
  const [g1, g2] = fence.gates
  if (g1 && g2 && g1.x1 > g2.x0) {
    issues.push({ level: 'error', message: 'El portón vehicular y el acceso peatonal se superponen.' })
  }
  if (!state.stages.enabled[2]) {
    issues.push({ level: 'warning', message: 'La etapa de cierre perimetral está desactivada: el terreno quedaría abierto.' })
  }

  // Energía solar.
  const solar = computeSolar(shared)
  if (solar.capacity < shared.solar.panels) {
    const where =
      shared.solar.location === 'roof-house'
        ? 'la cubierta de la casa'
        : shared.solar.location === 'roof-parking'
          ? 'la cubierta del estacionamiento'
          : 'la instalación en terreno'
    issues.push({
      level: 'warning',
      message: `En ${where} caben ${solar.capacity} paneles de ${shared.solar.panels}. Cambia la ubicación, la inclinación o techa más estacionamientos.`,
    })
  }
  const kwp = (shared.solar.panels * shared.solar.panelWatts) / 1000
  if (kwp > shared.solar.inverterKw * 1.3) {
    issues.push({
      level: 'warning',
      message: `La potencia instalada (${kwp.toFixed(2)} kWp) supera en más de 30% al inversor (${shared.solar.inverterKw} kW).`,
    })
  }
  if (Math.abs(shared.solar.azimuth) > 60) {
    issues.push({ level: 'warning', message: 'Los paneles se alejan más de 60° del norte: la generación cae de forma importante.' })
  }

  // La superficie construida debe coincidir con la configuración.
  const built = computeHouse(shared.house)
  const builtArea = rectArea(built.socialWing) + rectArea(built.privateWing)
  if (Math.abs(builtArea - shared.house.area) > 0.5) {
    issues.push({
      level: 'error',
      message: `La superficie construida (${builtArea.toFixed(1)} m²) no coincide con la configurada (${shared.house.area} m²).`,
      elements: ['house'],
    })
  }

  // Coherencia del programa de la vivienda.
  const minArea = 45 + shared.house.bedrooms * 14 + shared.house.bathrooms * 5
  if (shared.house.area < minArea) {
    issues.push({
      level: 'warning',
      message: `${shared.house.area} m² es poco para ${shared.house.bedrooms} dormitorios y ${shared.house.bathrooms} baños (mínimo sugerido ${minArea} m²).`,
      elements: ['house'],
    })
  }

  for (const message of orchardIssues(state, scenarioId)) issues.push({ level: 'warning', message, elements: ['orchard'] as never })
  // V2: recinto técnico (espacio de servicio, distancias) y senderos secundarios (destinos alcanzables)
  for (const message of techScreenIssues(state, scenarioId)) issues.push({ level: 'warning', message, elements: ['waterStorage'] as never })
  for (const label of circulationFor(state, scenarioId).unreachable) issues.push({ level: 'warning', message: `Sendero secundario: sin recorrido hasta ${label.toLowerCase()}`, elements: [] as never })

  return issues
}
