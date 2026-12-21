import { useEffect, useMemo } from 'react'
import * as THREE from 'three'
import { DRAINAGE_PLAN, CELL, depthClass, interceptRects, type SimResult } from '../../logic/drainage'
import type { ProjectState, Rect, ScenarioId } from '../../types'
import { computeAccess, worldFootprint } from '../../logic/geometry'
import { drainageCards } from '../../logic/drainage'
import type { InfoCardData } from './InfoPoint'
import type { Card } from '../../logic/info'

/**
 * Capas 3D de la simulación de lluvia y de los elementos de drenaje propuestos.
 * Todo se dibuja en coordenadas del plano (dentro del grupo espejado de la escena).
 *
 * Alturas (m): césped 0; gravilla 0,04; pavimento 0,04–0,055; lámina de agua 0,08;
 * capa cenital 0,095; flechas de flujo 0,11. Las capas están separadas para evitar parpadeos.
 */

const Y_WATER = 0.08
const Y_LAYER = 0.095
const Y_ARROWS = 0.11

/** Textura RGBA de la malla: fila 0 corresponde al borde norte (z máximo), como la orientación del plano. */
function buildTexture(sim: SimResult, depth: Float32Array, layer: boolean): THREE.DataTexture {
  const { nx, nz } = sim
  const { wall } = sim.model
  const data = new Uint8Array(nx * nz * 4)
  for (let iz = 0; iz < nz; iz++) {
    for (let ix = 0; ix < nx; ix++) {
      const c = iz * nx + ix
      const row = nz - 1 - iz
      const p = (row * nx + ix) * 4
      const d = depth[c]
      if (wall[c] || d < 0.005) {
        data[p + 3] = 0
        continue
      }
      if (layer) {
        // Mapa cenital: verde < 2 cm, amarillo 2–5 cm, rojo ≥ 5 cm (depthClass)
        const k = depthClass(d)
        const col = k === 0 ? [34, 197, 94] : k === 1 ? [250, 204, 21] : [239, 68, 68]
        data[p] = col[0]
        data[p + 1] = col[1]
        data[p + 2] = col[2]
        data[p + 3] = k === 0 ? 120 : k === 1 ? 170 : 210
      } else {
        // Lámina de agua: azul cuya opacidad crece con la profundidad (saturada a 15 cm, para no tapar el terreno)
        data[p] = 56
        data[p + 1] = 120
        data[p + 2] = 220
        data[p + 3] = Math.round(Math.min(150, 45 + (d / 0.15) * 105))
      }
    }
  }
  const tex = new THREE.DataTexture(data, nx, nz, THREE.RGBAFormat)
  tex.magFilter = THREE.LinearFilter
  tex.minFilter = THREE.LinearFilter
  tex.needsUpdate = true
  return tex
}

/** Lámina de agua (o mapa cenital por clases) sobre todo el predio, a partir de una etapa del evento. */
export function RainSheet({ sim, stage, layer }: { sim: SimResult; stage: number; layer: boolean }) {
  const W = sim.nx * CELL
  const D = sim.nz * CELL
  const tex = useMemo(() => buildTexture(sim, sim.stages[stage], layer), [sim, stage, layer])
  useEffect(() => () => tex.dispose(), [tex])
  return (
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[W / 2, layer ? Y_LAYER : Y_WATER, D / 2]} renderOrder={layer ? 3 : 2}>
      <planeGeometry args={[W, D]} />
      <meshBasicMaterial map={tex} transparent depthWrite={false} side={THREE.DoubleSide} toneMapped={false} />
    </mesh>
  )
}

/** Flechas azules del flujo neto, en las celdas con escorrentía significativa. */
export function FlowArrows({ sim }: { sim: SimResult }) {
  const arrows = useMemo(() => {
    const { nx, nz, flowX, flowZ, model } = sim
    let max = 0
    for (let c = 0; c < nx * nz; c++) max = Math.max(max, Math.hypot(flowX[c], flowZ[c]))
    const list: { x: number; z: number; dx: number; dz: number }[] = []
    if (max <= 0) return list
    const step = 5
    for (let iz = 0; iz < nz; iz += step) {
      for (let ix = 0; ix < nx; ix += step) {
        const c = iz * nx + ix
        if (model.wall[c]) continue
        const m = Math.hypot(flowX[c], flowZ[c])
        if (m < 0.25 * max) continue
        list.push({ x: (ix + 0.5) * CELL, z: (iz + 0.5) * CELL, dx: flowX[c] / m, dz: flowZ[c] / m })
      }
    }
    return list
  }, [sim])

  const geometry = useMemo(() => {
    // Cono horizontal: el eje +z se orienta con lookAt hacia la dirección del flujo
    const g = new THREE.ConeGeometry(0.18, 0.7, 6)
    g.rotateX(Math.PI / 2)
    return g
  }, [])
  useEffect(() => () => geometry.dispose(), [geometry])

  const mesh = useMemo(() => {
    const im = new THREE.InstancedMesh(geometry, new THREE.MeshBasicMaterial({ color: '#1d4ed8', transparent: true, opacity: 0.9, depthWrite: false }), Math.max(1, arrows.length))
    const dummy = new THREE.Object3D()
    arrows.forEach((a, i) => {
      dummy.position.set(a.x, Y_ARROWS, a.z)
      dummy.lookAt(a.x + a.dx, Y_ARROWS, a.z + a.dz)
      dummy.updateMatrix()
      im.setMatrixAt(i, dummy.matrix)
    })
    im.count = arrows.length
    im.instanceMatrix.needsUpdate = true
    return im
  }, [arrows, geometry])
  useEffect(() => () => mesh.dispose(), [mesh])

  return <primitive object={mesh} />
}

/** Superficie de un rectángulo del plano, plana y por encima del suelo. */
function Patch({ r, y, h, color, roughness = 0.9 }: { r: Rect; y: number; h: number; color: string; roughness?: number }) {
  const w = r.x1 - r.x0
  const d = r.z1 - r.z0
  return (
    <mesh position={[(r.x0 + r.x1) / 2, y, (r.z0 + r.z1) / 2]} receiveShadow castShadow={false}>
      <boxGeometry args={[w, h, d]} />
      <meshStandardMaterial color={color} roughness={roughness} />
    </mesh>
  )
}

/** Elementos de drenaje propuestos (solo con mejoras): jardín de lluvia, ruta de excedentes y rejilla. */
export function DrainageElements({ state, scenarioId }: { state: ProjectState; scenarioId: ScenarioId }) {
  const plan = DRAINAGE_PLAN[scenarioId]
  const sc = state.scenarios[scenarioId]
  const access = useMemo(() => computeAccess(state.shared, sc), [state.shared, sc])
  const g = plan.rainGarden
  const border = 0.3
  const grateRects = access.apron.map((q) => ({ x0: q.x0, z0: q.z0, x1: q.x1, z1: q.z0 + 0.5 }))
  return (
    <group>
      {/* Jardín de lluvia: sustrato y borde de piedra. La depresión de 20 cm no es visible en el terreno plano del modelo. */}
      <Patch r={g} y={0.03} h={0.02} color="#4b5e3a" roughness={1} />
      <Patch r={{ x0: g.x0, z0: g.z0, x1: g.x1, z1: g.z0 + border }} y={0.06} h={0.04} color="#9ca3af" />
      <Patch r={{ x0: g.x0, z0: g.z1 - border, x1: g.x1, z1: g.z1 }} y={0.06} h={0.04} color="#9ca3af" />
      <Patch r={{ x0: g.x0, z0: g.z0, x1: g.x0 + border, z1: g.z1 }} y={0.06} h={0.04} color="#9ca3af" />
      <Patch r={{ x0: g.x1 - border, z0: g.z0, x1: g.x1, z1: g.z1 }} y={0.06} h={0.04} color="#9ca3af" />
      {/* Ruta controlada de excedentes: canal revestido hasta la calle */}
      <Patch r={plan.channel} y={0.025} h={0.05} color="#a8a29e" roughness={0.7} />
      {/* Rejillas: borde de la calzada de maniobra y cara posterior de la vivienda */}
      {[...grateRects, ...interceptRects(state, scenarioId)].map((r, i) => (
        <Patch key={`gr${i}`} r={r} y={0.07} h={0.02} color="#3f3f46" roughness={0.5} />
      ))}
    </group>
  )
}

/** Puntos «i» de los elementos de drenaje propuestos. Dimensiones y textos salen de `drainageCards`. */
/** Convierte una ficha de drenaje a la forma del punto «i»: la función es la descripción, los materiales son rasgos. */
function toInfoCard(c: Card): InfoCardData {
  const fn = c.rows.find((r) => r.label === 'Función')?.value ?? ''
  const mat = c.rows.find((r) => r.label === 'Materiales' || r.label === 'Material')?.value
  return {
    title: c.title,
    description: fn,
    dimensions: c.rows.filter((r) => r.label !== 'Función' && r.label !== 'Materiales' && r.label !== 'Material'),
    traits: mat ? [{ label: 'Materiales', value: mat }] : undefined,
    note: 'Propuesta conceptual. No es un diseño de obra ni un cálculo hidráulico validado.',
  }
}

export function drainageInfoPoints(state: ProjectState, scenarioId: ScenarioId): { position: [number, number, number]; card: InfoCardData }[] {
  const plan = DRAINAGE_PLAN[scenarioId]
  const sc = state.scenarios[scenarioId]
  const access = computeAccess(state.shared, sc)
  const cards = drainageCards(state, scenarioId)
  const cx = (r: Rect) => (r.x0 + r.x1) / 2
  const cz = (r: Rect) => (r.z0 + r.z1) / 2
  const house = worldFootprint('house', state.shared, sc)
  const hb = house.reduce((a, q) => ({ x0: Math.min(a.x0, q.x0), z0: Math.min(a.z0, q.z0), x1: Math.max(a.x1, q.x1), z1: Math.max(a.z1, q.z1) }))
  const park = worldFootprint('parking', state.shared, sc)[0]
  const grate = access.apron[0]
  return [
    { position: [cx(plan.rainGarden), 1.1, cz(plan.rainGarden)], card: toInfoCard(cards.garden) },
    { position: [cx(plan.channel), 0.6, cz(plan.channel)], card: toInfoCard(cards.route) },
    ...(grate ? [{ position: [cx(grate), 0.6, grate.z0 + 0.25] as [number, number, number], card: toInfoCard(cards.grate) }] : []),
    { position: [hb.x0 - 1.2, 0.6, cz(hb)], card: toInfoCard(cards.grading) },
    { position: [cx(hb), 3.4, cz(hb)], card: toInfoCard(cards.roof) },
    ...(park ? [{ position: [cx(park), 1.2, cz(park)] as [number, number, number], card: toInfoCard(cards.permeable) }] : []),
  ]
}
