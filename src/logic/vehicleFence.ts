// Cierre interior de la zona vehicular (propuesta provisional, solo distribución V2).
// Separa el acceso vehicular, el estacionamiento y su maniobra del resto de la parcela, de modo que las
// mascotas no entren a la zona de vehículos. Toda la geometría sale del acceso y del estacionamiento de
// cada terreno; no hay coordenadas fijas. Dimensiones provisionales: confirmar en diseño de detalle.

import { DIMENSIONS } from '../config/defaults'
import type { ProjectState, Rect, ScenarioId } from '../types'
import { activeElements, computeAccess, computeFence, worldFootprint } from './geometry'
import type { Card, Measure } from './info'

export interface FenceRun {
  id: string
  label: string
  /** Extremos del tramo en coordenadas del plano. */
  a: { x: number; z: number }
  b: { x: number; z: number }
  length: number
  kind: 'reja' | 'puerta'
}

export interface VehicleEnclosure {
  /** Lado de la reja en el que queda el estacionamiento: la zona vehicular está en ese lado. */
  side: 'oeste' | 'este'
  /** Posición de la reja lateral (x) y del tramo transversal (z). */
  lateralX: number
  rearZ: number
  /** Zona vehicular cerrada: desde el portón hasta el perímetro. */
  zone: Rect
  parking: Rect
  door: { x: number; z0: number; z1: number; width: number } | null
  runs: FenceRun[]
  /** Longitud de la reja sin contar la puerta. */
  fenceLength: number
}

function bbox(rects: Rect[]): Rect | null {
  if (!rects.length) return null
  return {
    x0: Math.min(...rects.map((r) => r.x0)),
    z0: Math.min(...rects.map((r) => r.z0)),
    x1: Math.max(...rects.map((r) => r.x1)),
    z1: Math.max(...rects.map((r) => r.z1)),
  }
}

function rectDistance(a: Rect, b: Rect) {
  const dx = Math.max(a.x0 - b.x1, 0, b.x0 - a.x1)
  const dz = Math.max(a.z0 - b.z1, 0, b.z0 - a.z1)
  return Math.hypot(dx, dz)
}

/** Distancia de un tramo (segmento axis-aligned) a un rectángulo. */
function segmentDistance(a: { x: number; z: number }, b: { x: number; z: number }, r: Rect) {
  const seg: Rect = { x0: Math.min(a.x, b.x), z0: Math.min(a.z, b.z), x1: Math.max(a.x, b.x), z1: Math.max(a.z, b.z) }
  return rectDistance(seg, r)
}

/** Cálculo del cierre. Devuelve null en distribuciones sin zona vehicular definida (V1). */
export function vehicleEnclosure(state: ProjectState, scenarioId: ScenarioId): VehicleEnclosure | null {
  if (state.distribution !== 'V2') return null
  const sc = state.scenarios[scenarioId]
  const access = computeAccess(state.shared, sc)
  const park = bbox(worldFootprint('parking', state.shared, sc))
  const drive = bbox(access.driveway)
  if (!park || !drive) return null
  // Reja lateral: en el borde del acceso que da al estacionamiento.
  // El estacionamiento queda al lado del acceso hacia el que está su centro.
  const side: 'oeste' | 'este' = (park.x0 + park.x1) / 2 < (drive.x0 + drive.x1) / 2 ? 'oeste' : 'este'
  const W = sc.width
  const lateralX = side === 'oeste' ? drive.x1 : drive.x0
  const northmost = Math.max(park.z1, ...access.apron.map((r) => r.z1))
  const rearZ = northmost + DIMENSIONS.vehicleFenceRearOffset
  const zone: Rect = side === 'oeste' ? { x0: 0, z0: 0, x1: lateralX, z1: rearZ } : { x0: lateralX, z0: 0, x1: W, z1: rearZ }

  // Puerta peatonal: en el sendero del estacionamiento que llega a la reja.
  const pathRect = access.paths
    .filter((p) => p.id === 'estacionamiento')
    .flatMap((p) => p.rects)
    .find((r) => (side === 'oeste' ? Math.abs(r.x0 - lateralX) < 0.3 : Math.abs(r.x1 - lateralX) < 0.3))
  const dw = DIMENSIONS.vehicleDoorWidth
  let door: VehicleEnclosure['door'] = null
  if (pathRect) {
    const zc = (pathRect.z0 + pathRect.z1) / 2
    door = { x: lateralX, z0: zc - dw / 2, z1: zc + dw / 2, width: dw }
  }

  const runs: FenceRun[] = []
  const lat = (z0: number, z1: number, id: string, label: string): FenceRun => ({
    id,
    label,
    a: { x: lateralX, z: z0 },
    b: { x: lateralX, z: z1 },
    length: z1 - z0,
    kind: 'reja',
  })
  if (door) {
    runs.push(lat(0, door.z0, 'lat1', 'Reja lateral, desde el portón hasta la puerta'))
    runs.push({ id: 'puerta', label: 'Puerta peatonal interior', a: { x: lateralX, z: door.z0 }, b: { x: lateralX, z: door.z1 }, length: dw, kind: 'puerta' })
    runs.push(lat(door.z1, rearZ, 'lat2', 'Reja lateral, desde la puerta hasta el fondo'))
  } else {
    runs.push(lat(0, rearZ, 'lat1', 'Reja lateral completa'))
  }
  runs.push({
    id: 'trans',
    label: 'Reja transversal posterior',
    a: { x: zone.x0, z: rearZ },
    b: { x: zone.x1, z: rearZ },
    length: zone.x1 - zone.x0,
    kind: 'reja',
  })
  const fenceLength = runs.filter((r) => r.kind === 'reja').reduce((s, r) => s + r.length, 0)
  return { side, lateralX, rearZ, zone, parking: park, door, runs, fenceLength }
}

/** Revisión del cierre: continuidad, espacio de maniobra, puerta y separación de construcciones. */
export function vehicleFenceIssues(state: ProjectState, scenarioId: ScenarioId): string[] {
  const enc = vehicleEnclosure(state, scenarioId)
  if (!enc) return []
  const sc = state.scenarios[scenarioId]
  const issues: string[] = []
  const W = sc.width
  const D = sc.depth
  const { lateralX, rearZ, zone, parking } = enc
  const clear = DIMENSIONS.vehicleFenceClearance

  // Dentro del terreno.
  for (const r of enc.runs) {
    if (r.a.x < 0 || r.a.x > W || r.b.x < 0 || r.b.x > W || r.a.z < 0 || r.b.z < 0 || r.a.z > D || r.b.z > D) issues.push(`${r.label}: fuera del terreno.`)
  }

  // Continuidad: la reja lateral arranca en un tramo de la fachada a la calle y la transversal llega al perímetro.
  const access = computeAccess(state.shared, sc)
  const fence = computeFence(sc)
  const onStreet = fence.segments.some(
    (s) => s.kind === 'front' && Math.abs(s.a.z) < 0.01 && Math.abs(s.b.z) < 0.01 && (Math.abs(s.a.x - lateralX) < 0.01 || Math.abs(s.b.x - lateralX) < 0.01),
  )
  if (!onStreet) issues.push('La reja lateral no conecta con la fachada a la calle en el borde del portón.')
  const farX = enc.side === 'oeste' ? 0 : W
  const onPerimeter = fence.segments.some(
    (s) => s.kind === 'side' && Math.abs(s.a.x - farX) < 0.01 && Math.abs(s.b.x - farX) < 0.01 && Math.min(s.a.z, s.b.z) <= rearZ && Math.max(s.a.z, s.b.z) >= rearZ,
  )
  if (!onPerimeter) issues.push('La reja transversal no llega al cierre perimetral.')

  // Portón vehicular dentro de la zona vehicular (la reja no deja el jardín frente al portón).
  const gx0 = sc.vehicleGateX - DIMENSIONS.vehicleGateWidth / 2
  const gx1 = sc.vehicleGateX + DIMENSIONS.vehicleGateWidth / 2
  if (gx0 < zone.x0 - 0.01 || gx1 > zone.x1 + 0.01) issues.push('El portón vehicular queda fuera de la zona vehicular cerrada.')

  // Espacio de maniobra: la reja no entra en el estacionamiento ni se acerca a él.
  const sep = enc.side === 'oeste' ? lateralX - parking.x1 : parking.x0 - lateralX
  if (sep < clear) issues.push(`La reja lateral queda a ${sep.toFixed(2)} m del estacionamiento (mínimo ${clear.toFixed(2)} m).`)
  const sepRear = rearZ - parking.z1
  if (sepRear < clear) issues.push(`La reja transversal queda a ${sepRear.toFixed(2)} m del estacionamiento (mínimo ${clear.toFixed(2)} m).`)

  // Separación de construcciones (excluidos el estacionamiento, el acceso vehicular y su sendero).
  const constructions = [
    ...activeElements(state.shared)
      .filter((id) => id !== 'parking')
      .flatMap((id) => worldFootprint(id, state.shared, sc)),
    ...access.paths.filter((p) => p.id !== 'estacionamiento').flatMap((p) => p.rects),
  ]
  for (const r of enc.runs.filter((x) => x.kind === 'reja')) {
    for (const c of constructions) {
      if (segmentDistance(r.a, r.b, c) < clear) issues.push(`${r.label}: a menos de ${clear.toFixed(2)} m de una construcción.`)
    }
  }

  // Puerta: sin paso libre de cierre, con sendero del mismo ancho y con barrido hacia el jardín.
  if (!enc.door) {
    issues.push('No hay sendero de estacionamiento para ubicar la puerta peatonal interior.')
  } else {
    const d = enc.door
    const sweep: Rect =
      enc.side === 'oeste'
        ? { x0: lateralX, z0: d.z0, x1: lateralX + d.width, z1: d.z1 }
        : { x0: lateralX - d.width, z0: d.z0, x1: lateralX, z1: d.z1 }
    for (const c of [...constructions, parking]) {
      if (rectDistance(sweep, c) <= 0.001 && !(c.x0 >= sweep.x0 - 0.01 && c.x1 <= sweep.x1 + 0.01 && c.z0 >= sweep.z0 - 0.01 && c.z1 <= sweep.z1 + 0.01)) {
        issues.push('El barrido de la puerta peatonal toca una construcción.')
        break
      }
    }
    if (d.z0 < 0 || d.z1 > rearZ) issues.push('La puerta peatonal queda fuera del tramo de reja lateral.')
  }
  return issues
}

/** Cotas del cierre: un texto por tramo, con su longitud. */
export function vehicleFenceMeasures(state: ProjectState, scenarioId: ScenarioId): Measure[] {
  const enc = vehicleEnclosure(state, scenarioId)
  if (!enc) return []
  return enc.runs.map((r) => ({
    id: `vf-${r.id}`,
    a: r.a,
    b: r.b,
    text: `${r.kind === 'puerta' ? 'Puerta' : 'Reja'} ${r.length.toFixed(2).replace('.', ',')} m`,
    side: r.id === 'trans' ? 'above' : enc.side === 'oeste' ? 'right' : 'left',
  }))
}

/** Ficha del cierre para el inspector y el PDF. */
export function vehicleFenceCard(state: ProjectState, scenarioId: ScenarioId): Card {
  const enc = vehicleEnclosure(state, scenarioId)
  const fmt = (v: number) => `${v.toFixed(2).replace('.', ',')} m`
  if (!enc) {
    return {
      title: 'Cierre de la zona vehicular',
      rows: [{ label: 'Estado', value: 'No aplica: la zona vehicular de esta distribución no tiene propuesta de cierre.' }],
    }
  }
  const issues = vehicleFenceIssues(state, scenarioId)
  return {
    title: 'Cierre de la zona vehicular (propuesta)',
    rows: [
      { label: 'Estado', value: 'Propuesta provisional; dimensiones por confirmar en diseño de detalle' },
      { label: 'Longitud de reja (sin puerta)', value: fmt(enc.fenceLength) },
      { label: 'Puerta peatonal interior', value: enc.door ? `${fmt(DIMENSIONS.vehicleDoorWidth)} libres, cierre automático y pestillo` : 'Sin sendero para ubicarla' },
      { label: 'Altura', value: fmt(DIMENSIONS.vehicleFenceHeight) },
      { label: 'Material y color', value: 'Acero galvanizado, negro antracita (mismo diseño de la reja de la piscina)' },
      { label: 'Barrotes', value: `Verticales, separación libre de ${Math.round(DIMENSIONS.vehicleFenceBarClear * 100)} cm (referencial)` },
      { label: 'Postes', value: `Cada ${fmt(DIMENSIONS.vehicleFencePostSpacing)}, con base de hormigón` },
      { label: 'Separación inferior', value: `${fmt(DIMENSIONS.vehicleFenceBottomGap)} nominal; se ajusta a la pendiente del terreno en obra` },
      { label: 'Seguridad', value: 'Sin travesaños ni elementos horizontales que faciliten trepar; sin arbustos como barrera' },
      { label: 'Estanques de agua', value: 'Fuera de la zona vehicular; mantenimiento desde el jardín' },
      { label: 'Validación', value: issues.length === 0 ? 'Continuidad, maniobra y puerta sin observaciones' : `${issues.length} observaciones` },
    ],
    groups: [
      {
        title: 'Tramos',
        rows: enc.runs.map((r) => ({ label: r.label, value: fmt(r.length) })),
      },
    ],
  }
}
