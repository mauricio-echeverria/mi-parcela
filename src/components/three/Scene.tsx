import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { OrbitControls, Sky, ContactShadows, Html } from '@react-three/drei'
import { DIMENSIONS, POOL_LIGHT_COLORS } from '../../config/defaults'
import { BOTANICAL_INFO, BOTANICAL_PLANTER, botanicalPlants, botanicalCard, type BotanicalKind } from '../../logic/botanical'
import { rainTank, waterSimulation, waterStorageCard } from '../../logic/water'
import * as THREE from 'three'
import {
  visibleElements,
  computeAccess,
  computeFence,
  computeHouse,
  computeParking,
  computePool,
  computeServices,
  computeSolar,
  computeTrees,
  elementSize,
  futureZone,
  quinchoSize,
  rectCenter,
  worldFootprint,
  terraceConnector,
  walkwayFixtures,
  POOL_FENCE_HEIGHT,
  POOL_DOOR_WIDTH,
  BALIZA_HEIGHT,
  rectD,
  rectW,
  type Room,
  type WallSegment, type UpperFloorGeometry, computeUpperFloor, toWorld } from '../../logic/geometry'
import type { ElementId, ProjectState, Rect, ScenarioId, ViewMode } from '../../types'
import { computeFenceInfo, computePropertyInfo, fenceInfoCard, parkingDetailCards, quinchoInfoCard, type Card, type Measure, type Selectable } from '../../logic/info'
import { InfoPoint, type InfoCardData } from './InfoPoint'
import { DrainageElements, FlowArrows, RainSheet, drainageInfoPoints } from './Drainage3D'
import { captureBridge, type LabelPx } from '../../export/capture'
import { readinessProblems, SETTLED_FRAMES, type CameraPose, type SceneReport, type VisualState } from '../../export/protocol'
import { cameraMemory, constrainToOrbit, decideCamera, orbitLimits, type CameraCommand } from './cameraCommand'
import { busyMotions, reportMotion, useMotionId } from './motion'
import type { RainLevelId, SimResult } from '../../logic/drainage'
import { CameraNavigator, createFocusLink, type FocusHit, type FocusLink } from './CameraNavigator'
import { FEATURES } from '../../config/features'
import { PedestrianGateAssembly, PrecastRun, VehicleGateAssembly } from './PrecastFence'
import { barkTexture, concreteTexture, floorWoodTexture, gravelTexture, lawnTexture, pavingTexture, porcelainWoodTexture, stuccoTexture, woodTexture } from './textures'
import { LANDSCAPE_PLAN, SPECIES, landscapeInfoCard, type PlannedPlanter, type Species } from '../../logic/landscape'
import { ORCHARD_PLAN, type Growth } from '../../logic/orchard'
import { vehicleEnclosure, vehicleFenceCard } from '../../logic/vehicleFence'
import { loungeZone, unionBoundary } from '../../logic/poolLounge'
import { PoolLounge } from './PoolLounge'
import { PoolWater } from './PoolWater'
import { Orchard } from './Orchard'
import { TECH, techScreenCard, techScreenGeometry } from '../../logic/technical'
import { circulationFor } from '../../logic/circulation'
import { hashText, seeded } from './random'
import { VEG_SPECIES, isFlowering, leafFactor, QUALITY_CLUSTERS, QUALITY_WIND, type Quality, type Season, type VegSpecies } from '../../logic/vegetation'
import { QUINCHO_HEIGHTS, QUINCHO_LAYOUT, QUINCHO_LIGHTING, QUINCHO_MODE_LEVELS, QUINCHO_WALL_LENGTH, QUINCHO_WALL_HEIGHT, type QuinchoMode } from '../../logic/quincho'
import {
  GlassPane,
  GlowBox,
  GlowSphere,
  NightAnimator,
  NightLevelContext,
  NightLight,
  NightSky,
  useNightLevel,
  SunAndMoon,
  WhenNight,
  useTint,
  type NightLevel,
} from './Lighting'

export type CameraPreset = 'complex' | 'aerial' | 'facade' | 'techScreen' | 'frontGarden' | 'circulation' | 'access' | 'parking' | 'entrance' | 'gate' | 'gateInside' | 'pool' | 'quincho' | 'quinchoPool' | 'quinchoInside' | 'rear' | 'top' | 'housetop' | 'center' | 'human' | 'toolShed' | 'toolShedInside' | 'upperExterior' | 'upperTop' | 'bedroom' | 'bath' | 'wic' | 'terrace' | 'poolNight' | 'poolLounge' | 'poolWater' | 'water' | 'botanical' | 'orchard' | 'orchardTop' | 'orchardHuman' | 'free'

/** Cámaras interiores del segundo piso: sin cubierta, para ver los recintos. */
const UPPER_INTERIOR_PRESETS = new Set<CameraPreset>(['bedroom', 'bath', 'wic'])

interface Props {
  state: ProjectState
  scenarioId: ScenarioId
  view: ViewMode
  /** Modo día/noche. Cambiarlo no mueve la cámara ni reconstruye la escena. */
  night: boolean
  preset: CameraPreset
  /** Cambia en cada pulsación de un preset, aunque sea el mismo, para reaplicar la cámara. */
  nonce: number
  measures: Measure[]
  showMeasures: boolean
  /** Muestra los puntos informativos (botón «i») de la escena. */
  showInfo: boolean
  onSelect: (s: Selectable | null) => void
  /** Puerta del cierre de la piscina: abierta o cerrada (estado de la sesión, no se guarda). */
  poolDoorOpen: boolean
  onTogglePoolDoor: () => void
  /** Modo de iluminación del quincho; solo se ve de noche. */
  quinchoMode: QuinchoMode
  /** Puerta de la bodega: abierta o cerrada (sesión, no se guarda). La vista interior la abre sola. */
  toolDoorOpen: boolean
  onToggleToolDoor: () => void
  /** Planta visible: ambas, solo primer piso o solo segundo piso. */
  floorView?: FloorView
  /** Oculta las cubiertas (sin efecto en vista interior, que ya las oculta). */
  hideRoof?: boolean
  /** Terraza de descanso: inclinación de cada reposera (0 a 2) y estado de cada quitasol (sesión). */
  loungeRecline?: number[]
  umbrellaOpen?: boolean[]
  onToggleRecline?: (i: number) => void
  onToggleUmbrella?: (i: number) => void
  /** Puerta peatonal interior de la zona vehicular: abierta o cerrada (sesión; se cierra sola). */
  vehicleDoorOpen?: boolean
  onToggleVehicleDoor?: () => void
  /** Estación del paisajismo (sesión, no se guarda en el proyecto). */
  season?: Season
  /** Calidad gráfica de la vegetación: número de masas de follaje, viento y LOD. */
  quality?: Quality
  /** Elemento seleccionado: F y «Enfocar elemento» lo enfocan. */
  selected: Selectable | null
  /** Simulación de lluvia del terreno (null sin lluvia) y su etapa, capas y mejoras de drenaje. */
  rain: SimResult | null
  rainLevel?: RainLevelId
  rainStage: number
  rainLayer: boolean
  rainFlow: boolean
  drainageImproved: boolean
  /** Cambia cada vez que se pide enfocar el elemento seleccionado. */
  focusNonce: number
  /** Restaura la cámara al último preset (tecla R). */
  onRestore: () => void
  /** Huerto: etapa de crecimiento representada (sesión, no se guarda en el proyecto). */
  orchardGrowth?: Growth
  /** Huerto: muestra las líneas de riego por goteo (sesión; oculto por defecto). */
  showIrrigation?: boolean
  /** Exportación PDF: id de la solicitud de captura aplicada en este render (null fuera de la exportación). */
  captureToken?: string | null
  /** Exportación en curso: renderizado bajo demanda y navegación bloqueada. */
  exporting?: boolean
  /** Parámetros de lluvia tal como los pidió la exportación (la escena recibe la etapa ya acotada). */
  captureMeta?: { rainDepth: number; rainStage: number }
}

/** Renderizado durante la exportación: bajo demanda (por defecto) o continuo (?exportRender=continuo, para comparar). */
const EXPORT_FRAMELOOP: 'demand' | 'always' = new URLSearchParams(window.location.search).get('exportRender') === 'continuo' ? 'always' : 'demand'

/** Manejador de clic que selecciona un elemento sin propagar el evento a los de debajo. */
const pickHandler = (fn: (s: Selectable | null) => void, s: Selectable) => (e: { stopPropagation: () => void }) => {
  e.stopPropagation()
  fn(s)
}

/** Registra un grupo seleccionable para que F pueda enfocarlo. */
const focusRef = (link: FocusLink, id: Selectable) => (o: THREE.Object3D | null) => {
  link.registry[id] = o
}

const labelOffsetPlan = (side: Measure['side']) => ({
  x: side === 'left' ? -1.3 : side === 'right' ? 1.3 : 0,
  z: side === 'below' ? -1.1 : side === 'above' ? 1 : 0,
})

/** Cotas en 3D: línea con topes y etiqueta en metros. Coordenadas del plano, dentro del grupo espejado. */
function Measures({ measures }: { measures: Measure[] }) {
  return (
    <>
      {measures.map((m) => {
        const off = labelOffsetPlan(m.side)
        const mx = (m.a.x + m.b.x) / 2
        const mz = (m.a.z + m.b.z) / 2
        const len = Math.hypot(m.b.x - m.a.x, m.b.z - m.a.z)
        const ang = Math.atan2(m.b.z - m.a.z, m.b.x - m.a.x)
        const horiz = Math.abs(m.a.z - m.b.z) < 1e-6
        const tickS: [number, number, number] = horiz ? [0.025, 0.025, 1] : [1, 0.025, 0.025]
        const tick = (p: { x: number; z: number }, k: string) => (
          <Box key={k} p={[p.x, 0.3, p.z]} s={tickS} color="#1f2937" castShadow={false} receiveShadow={false} />
        )
        return (
          <group key={m.id}>
            <Box p={[mx, 0.3, mz]} s={[len, 0.025, 0.025]} rot={[0, -ang, 0]} color="#1f2937" castShadow={false} receiveShadow={false} />
            {tick(m.a, 'a')}
            {tick(m.b, 'b')}
            <Html position={[mx + off.x, 0.9, mz + off.z]} center>
              <div data-capture="cota" className="pointer-events-none whitespace-nowrap rounded bg-white/90 px-1.5 py-0.5 text-[11px] font-semibold text-slate-800 shadow-sm">
                {m.text}
              </div>
            </Html>
          </group>
        )
      })}
    </>
  )
}

const WALL_T = 0.22
const C = {
  frame: '#1f2328',
  glass: '#9cc7d8',
  roof: '#2b2f33',
  steel: '#d4d8dc',
  fence: '#15191e',
  mesh: '#9ca3af',
  tile: '#e5eef1',
  water: '#2aa3c8',
  basin: '#1d6f8c',
  stone: '#d8d3c7',
  post: '#7a5a3a',
  carPalette: ['#e5e7eb', '#1f2937', '#9ca3af', '#7f1d1d', '#1e3a8a'],
}

// ---------------------------------------------------------------------------
// Primitivos
// ---------------------------------------------------------------------------

interface BoxProps {
  p: [number, number, number]
  s: [number, number, number]
  color?: string
  map?: THREE.Texture
  opacity?: number
  emissive?: string
  emissiveIntensity?: number
  rot?: [number, number, number]
  metalness?: number
  roughness?: number
  castShadow?: boolean
  receiveShadow?: boolean
}

function Box({ p, s, color = '#ffffff', map, opacity = 1, emissive, emissiveIntensity = 0, rot, metalness = 0.05, roughness = 0.75, castShadow = true, receiveShadow = true }: BoxProps) {
  return (
    <mesh position={p} rotation={rot} castShadow={castShadow} receiveShadow={receiveShadow}>
      <boxGeometry args={s} />
      <meshStandardMaterial
        color={color}
        map={map ?? null}
        transparent={opacity < 1}
        opacity={opacity}
        emissive={emissive ?? '#000000'}
        emissiveIntensity={emissiveIntensity}
        metalness={metalness}
        roughness={roughness}
      />
    </mesh>
  )
}

/** Caja entre dos puntos del plano, con altura y grosor. Ejes locales del mundo. */
function SegmentBox({ a, b, y0, y1, t = WALL_T, color, map }: { a: { x: number; z: number }; b: { x: number; z: number }; y0: number; y1: number; t?: number; color: string; map?: THREE.Texture }) {
  const dx = b.x - a.x
  const dz = b.z - a.z
  const len = Math.hypot(dx, dz)
  if (len < 1e-6) return null
  const ang = Math.atan2(dz, dx)
  return (
    <Box p={[(a.x + b.x) / 2, (y0 + y1) / 2, (a.z + b.z) / 2]} s={[len, y1 - y0, t]} rot={[0, -ang, 0]} color={color} map={map} roughness={0.85} />
  )
}

/** Grupo posicionado en el terreno según la ubicación del elemento. Coordenadas locales desde la esquina. */
function Placed({ id, state, scenarioId, children }: { id: 'house' | 'pool' | 'quincho' | 'parking' | 'techRoom' | 'solarGround' | 'toolShed' | 'waterStorage'; state: ProjectState; scenarioId: ScenarioId; children: ReactNode }) {
  const sc = state.scenarios[scenarioId]
  const p = sc.layout[id]
  const { w, d } = elementSize(id, state.shared)
  return (
    <group position={[p.x, 0, p.z]} rotation={[0, (-p.rot * Math.PI) / 180, 0]}>
      <group position={[-w / 2, 0, -d / 2]}>{children}</group>
    </group>
  )
}

// ---------------------------------------------------------------------------
// Vehículos
// ---------------------------------------------------------------------------

/** Camioneta tipo SUV: carrocería baja, cabina acristalada, neumáticos con llanta y luces. Medidas aproximadas: 4,6 × 1,85 × 1,72 m. */
function Car({ color, len = 4.6, wid = 1.85 }: { color: string; len?: number; wid?: number }) {
  const wheelR = 0.36
  const top = 1.72
  return (
    <group>
      {/* Carrocería inferior */}
      <Box p={[0, 0.62, 0]} s={[wid, 0.64, len]} color={color} metalness={0.35} roughness={0.35} />
      {/* Cabina acristalada, retrasada respecto del capó */}
      <Box p={[0, 1.2, -len * 0.06]} s={[wid * 0.9, top - 0.94, len * 0.56]} color="#1f2a36" metalness={0.2} roughness={0.12} opacity={0.94} />
      {/* Techo y barras */}
      <Box p={[0, top + 0.02, -len * 0.06]} s={[wid * 0.92, 0.04, len * 0.58]} color={color} metalness={0.35} roughness={0.35} castShadow={false} />
      {/* Parachoques oscuros */}
      <Box p={[0, 0.42, len / 2 - 0.02]} s={[wid * 0.98, 0.26, 0.12]} color="#111827" roughness={0.8} />
      <Box p={[0, 0.42, -len / 2 + 0.02]} s={[wid * 0.98, 0.26, 0.12]} color="#111827" roughness={0.8} />
      {/* Ruedas con llanta */}
      {[
        [wid / 2 + 0.03, wheelR, len * 0.31],
        [-wid / 2 - 0.03, wheelR, len * 0.31],
        [wid / 2 + 0.03, wheelR, -len * 0.31],
        [-wid / 2 - 0.03, wheelR, -len * 0.31],
      ].map(([x, y, z], i) => (
        <group key={i} position={[x, y, z]}>
          <mesh rotation={[0, 0, Math.PI / 2]} castShadow>
            <cylinderGeometry args={[wheelR, wheelR, 0.24, 16]} />
            <meshStandardMaterial color="#111827" roughness={0.9} />
          </mesh>
          <mesh rotation={[0, 0, Math.PI / 2]} castShadow={false}>
            <cylinderGeometry args={[wheelR * 0.55, wheelR * 0.55, 0.26, 12]} />
            <meshStandardMaterial color="#9ca3af" metalness={0.6} roughness={0.4} />
          </mesh>
        </group>
      ))}
      {/* Faros delanteros y luces traseras */}
      {[wid * 0.36, -wid * 0.36].map((x) => (
        <GlowBox key={`f${x}`} p={[x, 0.82, len / 2 + 0.01]} s={[0.34, 0.12, 0.05]} color="#fff7d6" emissive="#fff1b8" day={0.3} night={1.6} />
      ))}
      {[wid * 0.36, -wid * 0.36].map((x) => (
        <GlowBox key={`t${x}`} p={[x, 0.82, -len / 2 - 0.01]} s={[0.34, 0.1, 0.05]} color="#b91c1c" emissive="#ef4444" day={0.2} night={1.2} />
      ))}
    </group>
  )
}

// ---------------------------------------------------------------------------
// Vivienda
// ---------------------------------------------------------------------------

/** Piezas del muro alrededor de las aberturas: bajo el antepecho, sobre el dintel y entre vanos. */
function wallPieces(seg: WallSegment, H: number) {
  const len = Math.hypot(seg.b.x - seg.a.x, seg.b.z - seg.a.z)
  const ux = (seg.b.x - seg.a.x) / len
  const uz = (seg.b.z - seg.a.z) / len
  const at = (t: number) => ({ x: seg.a.x + ux * t, z: seg.a.z + uz * t })
  const out: { a: { x: number; z: number }; b: { x: number; z: number }; y0: number; y1: number }[] = []
  let cursor = 0
  const opens = [...seg.openings].sort((p, q) => p.offset - q.offset)
  for (const o of opens) {
    const s = o.offset - o.width / 2
    const e = o.offset + o.width / 2
    if (s > cursor + 1e-6) out.push({ a: at(cursor), b: at(s), y0: 0, y1: H })
    if (o.sill > 0.01) out.push({ a: at(s), b: at(e), y0: 0, y1: o.sill })
    if (o.head < H - 0.01) out.push({ a: at(s), b: at(e), y0: o.head, y1: H })
    cursor = e
  }
  if (cursor < len - 1e-6) out.push({ a: at(cursor), b: at(len), y0: 0, y1: H })
  return out
}

/** Partición interior: bordes de recintos que no coinciden con el perímetro exterior. */
function partitionEdges(rooms: Room[], exterior: WallSegment[]) {
  const onExterior = (ax: number, az: number, bx: number, bz: number) =>
    exterior.some((w) => {
      const mx = (ax + bx) / 2
      const mz = (az + bz) / 2
      const horiz = Math.abs(w.a.z - w.b.z) < 1e-6 && Math.abs(az - w.a.z) < 1e-6 && Math.abs(bz - w.a.z) < 1e-6
      const vert = Math.abs(w.a.x - w.b.x) < 1e-6 && Math.abs(ax - w.a.x) < 1e-6 && Math.abs(bx - w.a.x) < 1e-6
      if (horiz) return mx >= Math.min(w.a.x, w.b.x) - 1e-3 && mx <= Math.max(w.a.x, w.b.x) + 1e-3
      if (vert) return mz >= Math.min(w.a.z, w.b.z) - 1e-3 && mz <= Math.max(w.a.z, w.b.z) + 1e-3
      return false
    })
  const seen = new Set<string>()
  const edges: { a: { x: number; z: number }; b: { x: number; z: number } }[] = []
  for (const r of rooms) {
    const { x0, z0, x1, z1 } = r.rect
    const candidates: [number, number, number, number][] = [
      [x0, z0, x1, z0],
      [x0, z1, x1, z1],
      [x0, z0, x0, z1],
      [x1, z0, x1, z1],
    ]
    for (const [ax, az, bx, bz] of candidates) {
      if (onExterior(ax, az, bx, bz)) continue
      const key = [ax, az, bx, bz].map((v) => v.toFixed(2)).join(',')
      const keyR = [bx, bz, ax, az].map((v) => v.toFixed(2)).join(',')
      if (seen.has(key) || seen.has(keyR)) continue
      seen.add(key)
      edges.push({ a: { x: ax, z: az }, b: { x: bx, z: bz } })
    }
  }
  return edges
}

/** Ventana o puerta con marco, vidrio o hoja de madera. */
function OpeningPanel({
  center,
  angle,
  width,
  y0,
  y1,
  kind,
}: {
  center: { x: number; z: number }
  angle: number
  width: number
  y0: number
  y1: number
  kind: 'glass' | 'slider' | 'door'
}) {
  const h = y1 - y0
  const mid = (y0 + y1) / 2
  const frame = 0.07
  return (
    <group position={[center.x, 0, center.z]} rotation={[0, -angle, 0]}>
      {kind === 'door' ? (
        <Box p={[0, mid, 0]} s={[width - 0.1, h - 0.05, 0.08]} color="#9a6b3f" map={woodTexture([1, 1])} roughness={0.7} />
      ) : (
        <group position={[0, mid, 0]}>
          <GlassPane width={width} height={h} color={C.glass} />
        </group>
      )}
      {/* Marco */}
      <Box p={[0, y1 - frame / 2, 0]} s={[width + 0.08, frame, 0.14]} color={C.frame} castShadow={false} />
      <Box p={[0, y0 + frame / 2, 0]} s={[width + 0.08, frame, 0.14]} color={C.frame} castShadow={false} />
      <Box p={[-width / 2 + frame / 2, mid, 0]} s={[frame, h, 0.14]} color={C.frame} castShadow={false} />
      <Box p={[width / 2 - frame / 2, mid, 0]} s={[frame, h, 0.14]} color={C.frame} castShadow={false} />
      {kind === 'slider' && <Box p={[0, mid, 0]} s={[0.05, h - 0.1, 0.1]} color={C.frame} castShadow={false} />}
    </group>
  )
}

/** Mobiliario esquemático por tipo de recinto, en coordenadas de la vivienda. */
function RoomFurniture({ room }: { room: Room }) {
  const { x0, z0, x1, z1 } = room.rect
  const w = x1 - x0
  const d = z1 - z0
  const cx = (x0 + x1) / 2
  const cz = (z0 + z1) / 2
  const floorMap = room.type === 'bathroom' || room.type === 'ensuite' || room.type === 'laundry' || room.type === 'entry' ? undefined : floorWoodTexture([1, 1])
  const floorColor = room.type === 'bathroom' || room.type === 'ensuite' ? '#e5eef1' : room.type === 'kitchen' ? '#ece6da' : room.type === 'laundry' ? '#e5e7eb' : '#ffffff'
  return (
    <group>
      <Box p={[cx, 0.02, cz]} s={[w - 0.06, 0.04, d - 0.06]} color={floorColor} map={floorMap} castShadow={false} />
      {(room.type === 'master' || room.type === 'bedroom') && (
        <>
          <Box p={[cx, 0.3, cz + d * 0.1]} s={[Math.min(1.8, w * 0.55), 0.45, Math.min(2.0, d * 0.6)]} color="#f3f1ec" castShadow={false} />
          <Box p={[cx, 0.62, cz - Math.min(2.0, d * 0.6) / 2 + d * 0.1 - 0.05]} s={[Math.min(1.8, w * 0.55), 0.6, 0.08]} color="#8b6b4a" castShadow={false} />
        </>
      )}
      {room.type === 'living' && (
        <>
          <Box p={[cx, 0.3, cz - d * 0.15]} s={[Math.min(2.6, w * 0.6), 0.55, 0.9]} color="#6b7f6c" castShadow={false} />
          <Box p={[cx, 0.7, cz - d * 0.15 - 0.4]} s={[Math.min(2.6, w * 0.6), 0.5, 0.15]} color="#6b7f6c" castShadow={false} />
          <Box p={[cx, 0.12, cz + 0.4]} s={[Math.min(2.2, w * 0.5), 0.02, Math.min(1.5, d * 0.45)]} color="#d8c9a8" castShadow={false} />
        </>
      )}
      {room.type === 'dining' && (
        <>
          <Box p={[cx, 0.74, cz]} s={[Math.min(1.8, w * 0.6), 0.05, Math.min(0.95, d * 0.5)]} color="#9a6b3f" map={woodTexture([1, 1])} castShadow={false} />
          {[-0.6, 0.6].map((dx) => [-0.45, 0.45].map((dz) => <Box key={`${dx}${dz}`} p={[cx + dx * (w / 4), 0.4, cz + dz * (d / 3)]} s={[0.4, 0.8, 0.4]} color="#e5e5e5" castShadow={false} />))}
        </>
      )}
      {room.type === 'kitchen' && (
        <>
          <Box p={[cx, 0.45, cz - d * 0.25]} s={[Math.max(0.6, w * 0.8), 0.9, 0.6]} color="#f5f5f4" castShadow={false} />
          <Box p={[cx, 0.92, cz - d * 0.25]} s={[Math.max(0.6, w * 0.8), 0.04, 0.65]} color="#3f3f46" castShadow={false} />
          <Box p={[cx, 0.45, cz + d * 0.1]} s={[Math.min(2.2, w * 0.5), 0.9, 0.85]} color="#f5f5f4" castShadow={false} />
          <Box p={[cx, 0.94, cz + d * 0.1]} s={[Math.min(2.4, w * 0.6), 0.05, 1.0]} color="#8b6b4a" map={woodTexture([1, 1])} castShadow={false} />
        </>
      )}
      {room.type === 'office' && <Box p={[cx, 0.74, cz]} s={[Math.min(1.4, w * 0.6), 0.04, 0.7]} color="#9a6b3f" map={woodTexture([1, 1])} castShadow={false} />}
      {(room.type === 'bathroom' || room.type === 'ensuite') && (
        <>
          <Box p={[x0 + 0.5, 0.3, cz]} s={[0.7, 0.55, Math.min(1.4, d * 0.6)]} color="#ffffff" castShadow={false} />
          <Box p={[x1 - 0.4, 0.22, z1 - 0.5]} s={[0.5, 0.45, 0.6]} color="#ffffff" castShadow={false} />
        </>
      )}
      {room.type === 'laundry' && <Box p={[cx, 0.45, cz]} s={[0.6, 0.9, 0.6]} color="#ffffff" castShadow={false} />}
      {room.type === 'entry' && <Box p={[cx, 0.25, z0 + 0.25]} s={[Math.min(0.9, w * 0.6), 0.5, 0.35]} color="#9a6b3f" map={woodTexture([1, 1])} castShadow={false} />}
      {(room.type === 'living' || room.type === 'dining' || room.type === 'kitchen' || room.type === 'master') && (
        <NightLight position={[cx, 2.2, cz]} peak={2.2} distance={9} />
      )}
    </group>
  )
}

/** Cubierta de un ala: un plano con pendiente suave, más alto en el fondo que en el frente. */
function ShedRoof({ rect, H, color }: { rect: { x0: number; z0: number; x1: number; z1: number }; H: number; color: string }) {
  const slope = (7 * Math.PI) / 180
  const w = rect.x1 - rect.x0 + 0.6
  const d = rect.z1 - rect.z0 + 0.6
  const cx = (rect.x0 + rect.x1) / 2
  const cz = (rect.z0 + rect.z1) / 2
  // El centro se eleva para que el borde del frente quede justo por encima de los muros.
  return <Box p={[cx, H + 0.25 + (d / 2) * Math.sin(slope), cz]} s={[w, 0.2, d]} rot={[-slope, 0, 0]} color={color} metalness={0.35} roughness={0.5} />
}

/** Jardinera de hormigón oscuro con arbustos bajos. Coordenadas locales de la vivienda. */
function Planter({ x, z, w = 2.2 }: { x: number; z: number; w?: number }) {
  return (
    <group position={[x, 0, z]}>
      <Box p={[0, 0.22, 0]} s={[w, 0.44, 0.55]} color="#3f3f46" castShadow={false} />
      <Box p={[0, 0.46, 0]} s={[w - 0.1, 0.04, 0.45]} color="#4b3b2b" castShadow={false} />
      {[-0.7, 0, 0.7].map((dx, k) => (
        <mesh key={k} position={[(dx * w) / 2.2, 0.75 + (k % 2) * 0.1, 0]} castShadow={false}>
          <icosahedronGeometry args={[0.34, 0]} />
          <meshStandardMaterial color={k % 2 ? '#7a9b5a' : '#5f8a4a'} roughness={0.95} flatShading />
        </mesh>
      ))}
    </group>
  )
}

// ---------------------------------------------------------------------------
// Segundo piso parcial (propuesta; dimensiones provisionales, sin cálculo estructural)
// Coordenadas locales de la vivienda. Los niveles son absolutos: el piso del segundo nivel
// queda en F = altura de muro de planta baja + espesor de losa.
// ---------------------------------------------------------------------------

export type FloorView = 'all' | 'ground' | 'upper'

type RR = { x0: number; z0: number; x1: number; z1: number }

const UPPER_MAT = {
  slab: '#d9d6cf',
  tile: '#e5eef1',
  fabric: '#5b6470',
  steel: '#9aa3ab',
  dark: '#2b2f33',
  white: '#f5f5f4',
  wood: '#a57a4d',
}

/** Caja definida por un rectángulo en planta y un intervalo vertical. */
function RectBox({ r, y0, y1, color, map, opacity, castShadow = true }: { r: RR; y0: number; y1: number; color: string; map?: THREE.Texture; opacity?: number; castShadow?: boolean }) {
  return (
    <Box
      p={[(r.x0 + r.x1) / 2, (y0 + y1) / 2, (r.z0 + r.z1) / 2]}
      s={[r.x1 - r.x0, y1 - y0, r.z1 - r.z0]}
      color={color}
      map={map}
      opacity={opacity}
      castShadow={castShadow}
    />
  )
}

/** Rectángulo menos un hueco: devuelve las piezas que cubren el resto (para el forjado con escalera). */
function slabAround(outer: RR, hole: RR | null): RR[] {
  if (!hole) return [outer]
  const out: RR[] = []
  if (hole.z0 > outer.z0) out.push({ x0: outer.x0, z0: outer.z0, x1: outer.x1, z1: hole.z0 })
  if (hole.z1 < outer.z1) out.push({ x0: outer.x0, z0: hole.z1, x1: outer.x1, z1: outer.z1 })
  if (hole.x0 > outer.x0) out.push({ x0: outer.x0, z0: hole.z0, x1: hole.x0, z1: hole.z1 })
  if (hole.x1 < outer.x1) out.push({ x0: hole.x1, z0: hole.z0, x1: outer.x1, z1: hole.z1 })
  return out
}

/** Tramos de un eje entre a y b, dejando libres los huecos de paso. */
function wallSpans(a: number, b: number, gaps: [number, number][]): [number, number][] {
  const out: [number, number][] = []
  let c = a
  for (const [g0, g1] of [...gaps].sort((p, q) => p[0] - q[0])) {
    if (g0 > c + 1e-6) out.push([c, g0])
    c = Math.max(c, g1)
  }
  if (c < b - 1e-6) out.push([c, b])
  return out
}

/** Muros exteriores del segundo piso con sus aberturas. Privacidad: ventana alta hacia la calle; ventanal hacia el dormitorio; puerta a la terraza. */
function upperWalls(fp: RR): WallSegment[] {
  const { x0, z0, x1, z1 } = fp
  return [
    // Sur (calle y vecinos): ventana del baño alta y ventana de circulación
    { a: { x: x0, z: z0 }, b: { x: x1, z: z0 }, openings: [{ offset: 1.5, width: 0.9, sill: 1.5, head: 2.2 }, { offset: 5.5, width: 1.6, sill: 1.0, head: 2.2 }] },
    // Este (jardín y piscina): ventanal panorámico del dormitorio
    { a: { x: x1, z: z0 }, b: { x: x1, z: z1 }, openings: [{ offset: 3.75, width: 4.6, sill: 0.4, head: 2.5 }] },
    // Norte (terraza): puerta corredera del dormitorio a la terraza
    { a: { x: x1, z: z1 }, b: { x: x0, z: z1 }, openings: [{ offset: 2.5, width: 3.0, sill: 0.02, head: 2.4 }] },
    // Oeste (vecino): ventana alta del baño
    { a: { x: x0, z: z1 }, b: { x: x0, z: z0 }, openings: [{ offset: 4.75, width: 0.9, sill: 1.2, head: 2.2 }] },
  ]
}

/** Hueco del forjado para la escalera: desde el arribo hasta el punto donde el tramo supera el nivel de la planta baja. */
function stairHole(u: UpperFloorGeometry, H: number): RR {
  const s = u.stair
  const rise = (H + DIMENSIONS.upperFloorSlab) / DIMENSIONS.stairRisers
  const idx = Math.floor(H / rise)
  const zCut = s.z1 - idx * DIMENSIONS.stairTread + 0.1
  return { x0: s.x0, z0: s.z0, x1: s.x1, z1: zCut }
}

/** Escalera interior: escalones de madera con guarda de vidrio al lado abierto. Sube desde la base (planta baja) al arribo (segundo piso). */
function StairCore({ u, F }: { u: UpperFloorGeometry; F: number }) {
  const n = DIMENSIONS.stairRisers
  const rise = F / n
  const tread = DIMENSIONS.stairTread
  const s = u.stair
  const cx = (s.x0 + s.x1) / 2
  const steps = Array.from({ length: n }, (_, i) => {
    const z1 = s.z1 - i * tread
    return { i, z0: z1 - tread, z1, top: (i + 1) * rise }
  })
  return (
    <group>
      {steps.map((st) => (
        <Box key={`st${st.i}`} p={[cx, st.top / 2, (st.z0 + st.z1) / 2]} s={[s.x1 - s.x0, st.top, tread]} color="#b89470" map={woodTexture([1, 1])} />
      ))}
      {steps.map((st) => (
        <group key={`gd${st.i}`}>
          <Box p={[s.x1 + 0.02, st.top + 0.5, (st.z0 + st.z1) / 2]} s={[0.03, 1.0, tread]} color={C.glass} opacity={0.35} castShadow={false} />
          <Box p={[s.x1 + 0.02, st.top + 1.02, (st.z0 + st.z1) / 2]} s={[0.05, 0.05, tread]} color={UPPER_MAT.steel} castShadow={false} />
        </group>
      ))}
    </group>
  )
}

/** Terraza privada en voladizo: piso de madera, barandas de vidrio hasta 1,10 m (sin huecos) y columnas metálicas conceptuales. */
function UpperTerrace({ u, F }: { u: UpperFloorGeometry; F: number }) {
  const t = u.terrace
  const slab = DIMENSIONS.upperFloorSlab
  const railH = 1.1
  const cx = (t.x0 + t.x1) / 2
  const cz = (t.z0 + t.z1) / 2
  const north: RR = { x0: t.x0, z0: t.z1 - 0.03, x1: t.x1, z1: t.z1 }
  const west: RR = { x0: t.x0, z0: t.z0, x1: t.x0 + 0.03, z1: t.z1 }
  const east: RR = { x0: t.x1 - 0.03, z0: t.z0, x1: t.x1, z1: t.z1 }
  return (
    <group>
      <RectBox r={t} y0={F - slab} y1={F} color={UPPER_MAT.wood} map={woodTexture([3, 1])} />
      {[north, west, east].map((g, i) => (
        <group key={`rl${i}`}>
          <RectBox r={g} y0={F} y1={F + railH} color={C.glass} opacity={0.35} castShadow={false} />
          <RectBox r={g} y0={F + railH} y1={F + railH + 0.05} color={UPPER_MAT.steel} castShadow={false} />
        </group>
      ))}
      {u.columns.map((c, i) => (
        <Box key={`col${i}`} p={[c.x, (F - slab) / 2, c.z]} s={[0.14, F - slab, 0.14]} color={UPPER_MAT.steel} metalness={0.4} roughness={0.5} />
      ))}
      {/* Mobiliario exterior: dos sillones y mesa auxiliar */}
      <Box p={[cx - 1.0, F + 0.25, cz]} s={[0.8, 0.5, 0.8]} color={UPPER_MAT.fabric} castShadow={false} />
      <Box p={[cx + 1.0, F + 0.25, cz]} s={[0.8, 0.5, 0.8]} color={UPPER_MAT.fabric} castShadow={false} />
      <Box p={[cx, F + 0.3, cz]} s={[0.6, 0.6, 0.6]} color={UPPER_MAT.wood} map={woodTexture([1, 1])} castShadow={false} />
      <NightLight position={[cx, F + 1.9, cz]} peak={1.4} distance={6} />
    </group>
  )
}

/** Mobiliario del segundo piso: dormitorio, baño y walking closet. Coordenadas absolutas (y desde el nivel del piso F). */
function UpperFurniture({ u, F }: { u: UpperFloorGeometry; F: number }) {
  const fp = u.footprint
  const { x0, z0, x1, z1 } = fp
  const bx = x0 + 3
  const bzC = z0 + 1.25 + (z1 - z0 - 1.25) / 2
  const wood = woodTexture([1, 1])
  const floorWood = floorWoodTexture([1, 1])
  const bedroom = u.rooms.find((r) => r.kind === 'bedroom')
  const bath = u.rooms.find((r) => r.kind === 'bath')
  const closet = u.rooms.find((r) => r.kind === 'closet')
  const circ = u.rooms.filter((r) => r.kind === 'circulation')
  const hole = stairHole(u, F - DIMENSIONS.upperFloorSlab)
  return (
    <group>
      {/* Pisos de cada recinto (la circulación respeta el hueco de la escalera) */}
      {bedroom && <RectBox r={bedroom.rect} y0={F} y1={F + 0.02} color="#ffffff" map={floorWood} castShadow={false} />}
      {closet && <RectBox r={closet.rect} y0={F} y1={F + 0.02} color="#ffffff" map={floorWood} castShadow={false} />}
      {bath && <RectBox r={bath.rect} y0={F} y1={F + 0.02} color={UPPER_MAT.tile} castShadow={false} />}
      {circ.flatMap((r) => {
        const inside = hole.x0 >= r.rect.x0 && hole.x1 <= r.rect.x1 && hole.z0 >= r.rect.z0 && hole.z1 <= r.rect.z1
        return slabAround(r.rect, inside ? hole : null).map((p, i) => <RectBox key={`${r.id}${i}`} r={p} y0={F} y1={F + 0.02} color="#ffffff" map={floorWood} castShadow={false} />)
      })}

      {/* Dormitorio principal */}
      <Box p={[bx + 1.1, F + 0.2, bzC]} s={[2.0, 0.4, 1.9]} color="#e7e2d8" castShadow={false} />
      <Box p={[bx + 1.1, F + 0.45, bzC]} s={[1.9, 0.15, 1.8]} color={UPPER_MAT.white} castShadow={false} />
      <Box p={[bx + 0.1, F + 0.7, bzC]} s={[0.08, 0.9, 1.9]} color="#8b6b4a" map={wood} castShadow={false} />
      {[-1.4, 1.4].map((dz, i) => (
        <Box key={`vl${i}`} p={[bx + 0.3, F + 0.25, bzC + dz]} s={[0.45, 0.5, 0.45]} color="#8b6b4a" map={wood} castShadow={false} />
      ))}
      <Box p={[bx + 2.6, F + 0.012, bzC]} s={[2.2, 0.01, 1.6]} color="#d8c9a8" castShadow={false} />
      <Box p={[x0 + 7.3, F + 1.15, z0 + 1.32]} s={[1.2, 0.7, 0.04]} color="#111418" castShadow={false} />
      <Box p={[x0 + 7.2, F + 0.3, bzC + 1.0]} s={[0.85, 0.6, 0.85]} color={UPPER_MAT.fabric} castShadow={false} />
      {[z0 + 1.55, z0 + 5.95].map((cz, i) => (
        <Box key={`cu${i}`} p={[x1 - 0.15, F + 1.2, cz]} s={[0.1, 2.4, 0.4]} color="#e9e4da" castShadow={false} />
      ))}
      <Box p={[bx + 1.2, F + 2.22, z1 - 0.2]} s={[0.95, 0.3, 0.25]} color={UPPER_MAT.white} castShadow={false} />
      {bedroom && <NightLight position={[x0 + 5.5, F + 2.2, bzC]} peak={2.2} distance={9} />}

      {/* Baño privado: ducha, lavamanos doble e inodoro */}
      <Box p={[x0 + 0.55, F + 0.03, z0 + 0.55]} s={[1.0, 0.06, 1.0]} color={UPPER_MAT.white} castShadow={false} />
      <Box p={[x0 + 0.55, F + 1.0, z0 + 1.05]} s={[1.0, 2.0, 0.02]} color={C.glass} opacity={0.35} castShadow={false} />
      <Box p={[x0 + 0.3, F + 0.45, z0 + 2.0]} s={[0.6, 0.9, 1.6]} color={UPPER_MAT.white} castShadow={false} />
      <Box p={[x0 + 0.3, F + 0.92, z0 + 2.0]} s={[0.62, 0.04, 1.6]} color="#3f3f46" castShadow={false} />
      {[1.5, 2.5].map((dz, i) => (
        <Box key={`lv${i}`} p={[x0 + 0.3, F + 0.96, z0 + dz]} s={[0.45, 0.06, 0.45]} color={UPPER_MAT.white} castShadow={false} />
      ))}
      <Box p={[x0 + 2.4, F + 0.22, z0 + 0.5]} s={[0.5, 0.44, 0.7]} color={UPPER_MAT.white} castShadow={false} />
      {bath && <NightLight position={[x0 + 1.5, F + 2.1, z0 + 1.5]} peak={1.6} distance={5} />}

      {/* Walking closet: armario, isla con cajoneras, zapatero y espejo */}
      <Box p={[x0 + 0.3, F + 1.1, z0 + 4.5]} s={[0.6, 2.2, 2.6]} color="#8b6b4a" map={wood} castShadow={false} />
      <Box p={[x0 + 1.6, F + 0.4, z0 + 4.5]} s={[0.8, 0.8, 1.6]} color="#8b6b4a" map={wood} castShadow={false} />
      <Box p={[x0 + 2.6, F + 0.15, z0 + 3.8]} s={[0.35, 0.3, 1.2]} color="#3f3f46" castShadow={false} />
      <Box p={[x0 + 1.5, F + 1.2, z0 + 3.1]} s={[1.2, 1.2, 0.03]} color="#cfd8dc" metalness={0.6} roughness={0.2} castShadow={false} />
      {closet && <NightLight position={[x0 + 1.5, F + 2.2, z0 + 5.0]} peak={1.2} distance={4} />}
      {circ[0] && <NightLight position={[x0 + 5.5, F + 2.2, z0 + 0.7]} peak={1.2} distance={5} />}
    </group>
  )
}

/** Volumen del segundo piso: forjado con hueco, muros, tabiques, aberturas, mobiliario, terraza y cubierta. */
function UpperVolume({ u, H, wallColor, roofColor, stucco, showRoof, onSelect }: { u: UpperFloorGeometry; H: number; wallColor: string; roofColor: string; stucco: THREE.Texture; showRoof: boolean; onSelect: (s: Selectable | null) => void }) {
  const slab = DIMENSIONS.upperFloorSlab
  const UH = DIMENSIONS.upperFloorHeight
  const F = H + slab
  const fp = u.footprint
  const { x0, z0, x1, z1 } = fp
  const walls = useMemo(() => upperWalls(fp), [fp])
  const hole = useMemo(() => stairHole(u, H), [u, H])
  const slabs = useMemo(() => slabAround(fp, hole), [fp, hole])
  // Tabiques: baño y walking closet hacia el área de circulación y el dormitorio.
  const partitions: { a: { x: number; z: number }; b: { x: number; z: number } }[] = [
    ...wallSpans(z0, z1, [[z0 + 0.35, z0 + 1.15], [z0 + 3.6, z0 + 4.5]]).map(([p0, p1]) => ({ a: { x: x0 + 3, z: p0 }, b: { x: x0 + 3, z: p1 } })),
    ...wallSpans(x0 + 3, x1, [[x0 + 5.6, x0 + 6.5]]).map(([p0, p1]) => ({ a: { x: p0, z: z0 + 1.25 }, b: { x: p1, z: z0 + 1.25 } })),
    { a: { x: x0, z: z0 + 3 }, b: { x: x0 + 3, z: z0 + 3 } },
  ]
  return (
    <group onClick={pickHandler(onSelect, 'upperFloor')}>
      {/* Forjado de entrepiso con hueco de escalera */}
      {slabs.map((p, i) => (
        <RectBox key={`sl${i}`} r={p} y0={H} y1={F} color={UPPER_MAT.slab} />
      ))}

      {/* Muros exteriores con aberturas */}
      {walls.flatMap((seg, si) =>
        wallPieces(seg, UH).map((pc, pi) => (
          <SegmentBox key={`uw${si}-${pi}`} a={pc.a} b={pc.b} y0={F + pc.y0} y1={F + pc.y1} color={wallColor} t={WALL_T} map={stucco} />
        )),
      )}
      {walls.flatMap((seg, si) => {
        const len = Math.hypot(seg.b.x - seg.a.x, seg.b.z - seg.a.z)
        const ux = (seg.b.x - seg.a.x) / len
        const uz = (seg.b.z - seg.a.z) / len
        const ang = Math.atan2(uz, ux)
        return seg.openings.map((o, oi) => (
          <OpeningPanel
            key={`uo${si}-${oi}`}
            center={{ x: seg.a.x + ux * o.offset, z: seg.a.z + uz * o.offset }}
            angle={ang}
            width={o.width}
            y0={F + o.sill}
            y1={F + o.head}
            kind={o.width >= 2.5 ? 'slider' : 'glass'}
          />
        ))
      })}

      {/* Tabiques interiores */}
      {partitions.map((e, i) => (
        <SegmentBox key={`upt${i}`} a={e.a} b={e.b} y0={F} y1={F + UH - 0.1} t={0.12} color="#f7f5f0" />
      ))}

      {/* Lamas de madera en la fachada sur, junto a la ventana de circulación (detalle de carpintería) */}
      <Box p={[x0 + 7.15, F + UH / 2, z0 - 0.13]} s={[1.4, UH - 0.2, 0.04]} color={UPPER_MAT.wood} map={woodTexture([6, 1])} castShadow={false} />

      <UpperFurniture u={u} F={F} />
      <UpperTerrace u={u} F={F} />
      {showRoof && <ShedRoof rect={fp} H={F + UH} color={roofColor} />}
    </group>
  )
}


function House({ state, scenarioId, view, floor = 'all', hideRoof = false, onSelect }: { state: ProjectState; scenarioId: ScenarioId; view: ViewMode; floor?: FloorView; hideRoof?: boolean; onSelect: (s: Selectable | null) => void }) {
  const sh = state.shared
  const h = computeHouse(sh.house)
  const interior = view === 'interior'
  const H = sh.house.wallHeight
  const wallColor = sh.materials.facadeColor
  const roofColor = sh.materials.roofColor
  const partitions = useMemo(() => partitionEdges(h.rooms, h.exteriorWalls), [h])
  const solar = computeSolar(sh)
  const slatTex = woodTexture([6, 1])
  const stucco = stuccoTexture([3, 1])
  // Segundo piso parcial: geometría y visibilidad por planta (la cubierta se oculta en vista interior o por opción).
  const u = useMemo(() => computeUpperFloor(sh.house), [sh.house])
  const showGround = floor !== 'upper'
  const showRoofs = !interior && !hideRoof && floor !== 'upper'
  const showUpper = u.enabled && floor !== 'ground'
  const showUpperRoof = !interior && !hideRoof && floor !== 'ground'
  const groundPrivateRoof = u.enabled ? { x0: h.privateWing.x0, z0: h.privateWing.z0, x1: h.privateWing.x1, z1: u.footprint.z0 } : h.privateWing

  return (
    <Placed id="house" state={state} scenarioId={scenarioId}>
      {/* Plataforma de la vivienda */}
      <Box p={[h.w / 2, -0.06, h.d / 2]} s={[h.w + 0.6, 0.12, h.d + 0.6]} color="#c9c3b6" castShadow={false} />

      {showGround && (
        <>
      {/* Muros exteriores con aberturas reales */}
      {h.exteriorWalls.flatMap((seg, si) =>
        wallPieces(seg, H).map((pc, pi) => (
          <SegmentBox key={`ew${si}-${pi}`} a={pc.a} b={pc.b} y0={pc.y0} y1={pc.y1} color={wallColor} t={WALL_T} map={stucco} />
        )),
      )}

      {/* Aberturas: ventanales, ventanas y puertas */}
      {h.exteriorWalls.flatMap((seg, si) => {
        const len = Math.hypot(seg.b.x - seg.a.x, seg.b.z - seg.a.z)
        const ux = (seg.b.x - seg.a.x) / len
        const uz = (seg.b.z - seg.a.z) / len
        const ang = Math.atan2(uz, ux)
        return seg.openings.map((o, oi) => {
          const c = { x: seg.a.x + ux * o.offset, z: seg.a.z + uz * o.offset }
          const kind: 'glass' | 'slider' | 'door' = o.door ? 'door' : o.width >= 2.5 ? 'slider' : 'glass'
          return (
            <OpeningPanel
              key={`op${si}-${oi}`}
              center={c}
              angle={ang}
              width={o.width}
              y0={o.sill}
              y1={o.head}
              kind={kind}
            />
          )
        })
      })}

      {/* Tablas de madera en la fachada de acceso (calle) */}
      <Box p={[h.entrance.x + 2.8, H / 2, -0.15]} s={[3.2, H - 0.2, 0.05]} color="#a57a4d" map={slatTex} castShadow={false} />
      {/* Fachada de la distribución V2: marquesina, marco de la puerta, canaletas y bajadas */}
      {state.distribution === 'V2' && <FacadeDetails h={h} H={H} />}

      {/* Tabiques interiores */}
      {partitions.map((e, i) => {
        const dx = e.b.x - e.a.x
        const dz = e.b.z - e.a.z
        const len = Math.hypot(dx, dz)
        if (len < 0.2) return null
        return (
          <SegmentBox key={`pt${i}`} a={e.a} b={e.b} y0={0} y1={H - 0.1} t={0.12} color="#f7f5f0" />
        )
      })}

      {/* Mobiliario y pisos */}
      {h.rooms.map((r) => (
        <RoomFurniture key={r.id} room={r} />
      ))}

        </>
      )}

      {/* Cubiertas metálicas inclinadas con alero (ocultas en vista interior, al ocultar la cubierta o en la planta alta) */}
      {showRoofs && (
        <>
          <ShedRoof rect={h.socialWing} H={H} color={roofColor} />
          <ShedRoof rect={groundPrivateRoof} H={H} color={roofColor} />
        </>
      )}

      {/* Escalera interior (planta baja a segundo piso): visible en todas las plantas */}
      {u.enabled && <StairCore u={u} F={H + DIMENSIONS.upperFloorSlab} />}

      {/* Segundo piso parcial: forjado, muros, dormitorio, baño, walking closet, terraza y cubierta propia */}
      {showUpper && (
        <UpperVolume u={u} H={H} wallColor={wallColor} roofColor={roofColor} stucco={stucco} showRoof={showUpperRoof} onSelect={onSelect} />
      )}

      {/* Iluminación de noche: luminaria de acceso, aplique sobre la puerta y uplights de fachada */}
      {/* El frente de calle está en z negativo en coordenadas de la vivienda */}
      <GlowBox p={[h.entrance.x, 2.45, -0.2]} s={[0.5, 0.1, 0.08]} color="#fff4d6" emissive="#ffd9a0" day={0.1} night={2.4} />
      <NightLight position={[h.entrance.x, 2.6, -1.0]} peak={5} distance={9} />
      {[h.entrance.x - 5, h.entrance.x + 5].map((x, i) => (
        <NightLight key={`fc${i}`} position={[x, 0.4, -1.0]} peak={3.5} distance={10} />
      ))}

      {/* Jardineras decorativas junto a la fachada de acceso */}
      {[h.entrance.x - 4.6, h.entrance.x + 4.6].map((x, i) => (
        <Planter key={`jd${i}`} x={x} z={-0.5} />
      ))}

      {/* Paneles en la cubierta de la casa */}
      {!interior &&
        FEATURES.solar &&
        solar.host === 'house' &&
        solar.panels.map((pn, i) => (
          <group key={`pv${i}`} position={[pn.x, solar.baseHeight, pn.z]} rotation={[(sh.solar.tilt * Math.PI) / 180, 0, 0]}>
            <mesh castShadow>
              <boxGeometry args={[1.134, 0.05, 2.278]} />
              <meshStandardMaterial color="#1d3557" metalness={0.5} roughness={0.2} />
            </mesh>
          </group>
        ))}
    </Placed>
  )
}

// ---------------------------------------------------------------------------
// Piscina y quincho
// ---------------------------------------------------------------------------

const FENCE_COLOR = '#2b2f33'

/** Barrotes verticales del cierre (sin travesaños), en una sola malla instanciada. */
function BarField({ bars, height }: { bars: { x: number; z: number }[]; height: number }) {
  const ref = useRef<THREE.InstancedMesh>(null)
  useLayoutEffect(() => {
    const m = ref.current
    if (!m) return
    const o = new THREE.Object3D()
    bars.forEach((b, i) => {
      o.position.set(b.x, height / 2 + 0.02, b.z)
      o.updateMatrix()
      m.setMatrixAt(i, o.matrix)
    })
    m.instanceMatrix.needsUpdate = true
  }, [bars, height])
  return (
    <instancedMesh ref={ref} args={[undefined, undefined, bars.length]} castShadow={false}>
      <boxGeometry args={[0.022, height, 0.022]} />
      <meshStandardMaterial color={FENCE_COLOR} metalness={0.5} roughness={0.4} />
    </instancedMesh>
  )
}

/** Batiente de la puerta: se abre hacia el exterior (hacia la vivienda) y gira alrededor de la bisagra. */
function PoolDoor({ z0, width, height, open, onToggle, swing = -1 }: { z0: number; width: number; height: number; open: boolean; onToggle: () => void; /** Sentido del giro: -1 para la piscina; +1 abre hacia el lado opuesto. */ swing?: 1 | -1 }) {
  const ref = useRef<THREE.Group>(null)
  const target = open ? swing * (Math.PI / 2) * 0.92 : 0
  const motion = useMotionId()
  useFrame((_, dt) => {
    if (!ref.current) return
    ref.current.rotation.y += (target - ref.current.rotation.y) * Math.min(1, dt * 4)
    reportMotion(motion, 'puerta', target - ref.current.rotation.y)
  })
  const n = Math.round(width / 0.12)
  const bars = Array.from({ length: n }, (_, k) => ((k + 0.5) * width) / n)
  return (
    <group ref={ref} position={[0, 0, z0]} onClick={(e) => { e.stopPropagation(); onToggle() }}>
      {bars.map((s, k) => (
        <Box key={`pb${k}`} p={[0, height / 2 + 0.02, s]} s={[0.022, height, 0.022]} color={FENCE_COLOR} metalness={0.5} roughness={0.4} castShadow={false} />
      ))}
      {[0.02, width - 0.02].map((s, k) => (
        <Box key={`pe${k}`} p={[0, height / 2 + 0.02, s]} s={[0.04, height, 0.04]} color={FENCE_COLOR} metalness={0.5} roughness={0.4} castShadow={false} />
      ))}
      {/* Tirador exterior a 1,00 m y pestillo interior a 1,40 m, fuera del alcance desde el exterior */}
      <Box p={[-0.06, 1.0, width * 0.82]} s={[0.03, 0.03, 0.14]} color="#c9ccd0" metalness={0.8} roughness={0.3} castShadow={false} />
      <Box p={[0.05, 1.4, width * 0.82]} s={[0.05, 0.1, 0.06]} color="#c9ccd0" metalness={0.7} roughness={0.3} castShadow={false} />
    </group>
  )
}

/** Cierre de seguridad: cuatro lados del borde de la terraza, con una única abertura (la puerta). */
function PoolFence({ w, d, doorOpen, onToggleDoor, segments }: { w: number; d: number; doorOpen: boolean; onToggleDoor: () => void; segments?: { a: { x: number; z: number }; b: { x: number; z: number } }[] }) {
  const H = POOL_FENCE_HEIGHT
  const z0 = d / 2 - POOL_DOOR_WIDTH / 2
  const z1 = d / 2 + POOL_DOOR_WIDTH / 2
  // Contorno generico (terraza ampliada): barrotes y postes a lo largo de cada tramo; la puerta queda en el lado oeste.
  const genericBars = useMemo(() => {
    if (!segments) return null
    const out: { x: number; z: number }[] = []
    const pitch = 0.12
    for (const g of segments) {
      const horiz = Math.abs(g.a.z - g.b.z) < 1e-6
      if (horiz) {
        const x0 = Math.min(g.a.x, g.b.x)
        const x1 = Math.max(g.a.x, g.b.x)
        for (let x = x0 + pitch / 2; x < x1; x += pitch) out.push({ x, z: g.a.z })
      } else {
        const z0s = Math.min(g.a.z, g.b.z)
        const z1s = Math.max(g.a.z, g.b.z)
        const onDoorLine = Math.abs(g.a.x) < 1e-6
        for (let z = z0s + pitch / 2; z < z1s; z += pitch) {
          if (onDoorLine && z > z0 - 0.03 && z < z1 + 0.03) continue
          out.push({ x: g.a.x, z })
        }
      }
    }
    return out
  }, [segments, z0, z1])
  const genericPosts = useMemo(() => {
    if (!segments) return null
    const out: { x: number; z: number }[] = [{ x: 0, z: z0 }, { x: 0, z: z1 }]
    for (const g of segments) {
      const len = Math.hypot(g.b.x - g.a.x, g.b.z - g.a.z)
      const n = Math.max(1, Math.round(len / 1.5))
      for (let i = 0; i <= n; i++) {
        const t = i / n
        const p = { x: g.a.x + (g.b.x - g.a.x) * t, z: g.a.z + (g.b.z - g.a.z) * t }
        if (Math.abs(p.x) < 1e-6 && p.z > z0 - 0.03 && p.z < z1 + 0.03) continue
        out.push(p)
      }
    }
    return out
  }, [segments, z0, z1])
  const bars = useMemo(() => {
    if (genericBars) return genericBars
    const out: { x: number; z: number }[] = []
    const step = 0.12
    for (let x = step; x < w - 0.05; x += step) {
      out.push({ x, z: 0 })
      out.push({ x, z: d })
    }
    for (let z = step; z < d - 0.05; z += step) {
      out.push({ x: w, z })
      if (z < z0 || z > z1) out.push({ x: 0, z })
    }
    return out
  }, [w, d, z0, z1, genericBars])
  const posts = useMemo(() => {
    if (genericPosts) return genericPosts
    const out: { x: number; z: number }[] = [
      { x: 0, z: 0 },
      { x: w, z: 0 },
      { x: 0, z: d },
      { x: w, z: d },
      { x: 0, z: z0 },
      { x: 0, z: z1 },
    ]
    for (let x = 1.5; x < w - 0.5; x += 1.5) {
      out.push({ x, z: 0 })
      out.push({ x, z: d })
    }
    for (let z = 1.5; z < d - 0.5; z += 1.5) {
      out.push({ x: w, z })
      if (z < z0 - 0.3 || z > z1 + 0.3) out.push({ x: 0, z })
    }
    return out
  }, [w, d, z0, z1, genericPosts])
  return (
    <group>
      <BarField bars={bars} height={H} />
      {posts.map((q, i) => (
        <group key={`pp${i}`} position={[q.x, 0, q.z]}>
          <Box p={[0, H / 2 + 0.05, 0]} s={[0.07, H + 0.1, 0.07]} color={FENCE_COLOR} metalness={0.5} roughness={0.4} castShadow={false} />
          <Box p={[0, 0.03, 0]} s={[0.2, 0.06, 0.2]} color="#6b7077" castShadow={false} />
        </group>
      ))}
      {/* Bisagras de la puerta, en el poste de la bisagra */}
      {[0.3, 1.2].map((y) => (
        <Box key={`bh${y}`} p={[-0.04, y, z0]} s={[0.05, 0.12, 0.04]} color="#c9ccd0" metalness={0.8} roughness={0.3} castShadow={false} />
      ))}
      <PoolDoor z0={z0} width={POOL_DOOR_WIDTH} height={H} open={doorOpen} onToggle={onToggleDoor} />
    </group>
  )
}

/** Cierre interior de la zona vehicular (V2): reja lateral y transversal con su puerta peatonal. Mismo diseño que la piscina. */
function VehicleFence({ state, scenarioId, doorOpen, onToggleDoor, showInfo = true }: { state: ProjectState; scenarioId: ScenarioId; doorOpen: boolean; onToggleDoor: () => void; showInfo?: boolean }) {
  const enc = useMemo(() => vehicleEnclosure(state, scenarioId), [state, scenarioId])
  const H = DIMENSIONS.vehicleFenceHeight
  const gap = DIMENSIONS.vehicleFenceBottomGap
  const { bars, posts } = useMemo(() => {
    const bars: { x: number; z: number }[] = []
    const posts: { x: number; z: number }[] = []
    if (!enc) return { bars, posts }
    const pitch = DIMENSIONS.vehicleFenceBarClear + 0.022
    for (const r of enc.runs) {
      if (r.kind !== 'reja') continue
      const x0 = Math.min(r.a.x, r.b.x)
      const x1 = Math.max(r.a.x, r.b.x)
      const z0 = Math.min(r.a.z, r.b.z)
      const z1 = Math.max(r.a.z, r.b.z)
      if (Math.abs(r.a.z - r.b.z) < 1e-6) {
        for (let x = x0 + pitch / 2; x < x1; x += pitch) bars.push({ x, z: r.a.z })
      } else {
        for (let z = z0 + pitch / 2; z < z1; z += pitch) bars.push({ x: r.a.x, z })
      }
      const count = Math.max(1, Math.round(r.length / DIMENSIONS.vehicleFencePostSpacing))
      for (let i = 0; i <= count; i++) {
        const t = i / count
        posts.push({ x: r.a.x + (r.b.x - r.a.x) * t, z: r.a.z + (r.b.z - r.a.z) * t })
      }
    }
    return { bars, posts }
  }, [enc])
  if (!enc) return null
  const door = enc.door
  const vehicleCard = vehicleFenceCard(state, scenarioId)
  return (
    <group>
      <group position={[0, gap, 0]}>
        <BarField bars={bars} height={H - gap} />
      </group>
      {posts.map((q, i) => (
        <group key={`vp${i}`} position={[q.x, 0, q.z]}>
          <Box p={[0, H / 2 + 0.05, 0]} s={[0.07, H + 0.1, 0.07]} color={FENCE_COLOR} metalness={0.5} roughness={0.4} castShadow={false} />
          <Box p={[0, 0.03, 0]} s={[0.2, 0.06, 0.2]} color="#6b7077" castShadow={false} />
        </group>
      ))}
      {showInfo && <InfoPoint
        position={[enc.lateralX + 0.3, H + 0.5, enc.runs[0] ? enc.runs[0].b.z / 2 : 2]}
        card={{
          title: vehicleCard.title,
          description: 'Separa la zona vehicular del jardín: reja de 1,50 m con puerta peatonal de 1,20 m, cerrada por defecto.',
          traits: vehicleCard.rows,
          note: 'Propuesta provisional. Dimensiones y materiales por confirmar en diseño de detalle.',
        }}
      />}
      {door && (
        <group position={[enc.lateralX, 0, 0]}>
          <PoolDoor z0={door.z0} width={door.width} height={H} open={doorOpen} onToggle={onToggleDoor} swing={enc.side === 'oeste' ? 1 : -1} />
          <NightLight position={[0.5, 2.6, (door.z0 + door.z1) / 2]} peak={0.8} distance={6} color="#ffe2b0" />
        </group>
      )}
    </group>
  )
}

/** Luminaria emisiva de intensidad regulada por el modo del quincho (y por el nivel día/noche). */
function ModeLamp({ p, r, color, emissive, base, mult }: { p: [number, number, number]; r: number; color: string; emissive: string; base: number; mult: number }) {
  const ref = useRef<THREE.MeshStandardMaterial>(null)
  const level = useNightLevel()
  const multRef = useRef(mult)
  multRef.current = mult
  useFrame(() => {
    if (ref.current) ref.current.emissiveIntensity = base * multRef.current * level.current
  })
  return (
    <mesh position={p} castShadow={false}>
      <sphereGeometry args={[r, 14, 10]} />
      <meshStandardMaterial ref={ref} color={color} emissive={emissive} emissiveIntensity={0} />
    </mesh>
  )
}

/** Tira o banda emisiva regulada por el modo del quincho. */
function ModeStrip({ p, s, color, emissive, base, mult }: { p: [number, number, number]; s: [number, number, number]; color: string; emissive: string; base: number; mult: number }) {
  const ref = useRef<THREE.MeshStandardMaterial>(null)
  const level = useNightLevel()
  const multRef = useRef(mult)
  multRef.current = mult
  useFrame(() => {
    if (ref.current) ref.current.emissiveIntensity = base * multRef.current * level.current
  })
  return (
    <mesh position={p} castShadow={false}>
      <boxGeometry args={s} />
      <meshStandardMaterial ref={ref} color={color} emissive={emissive} emissiveIntensity={0} />
    </mesh>
  )
}

/** Luz puntual compartida por un grupo de luminarias, regulada por el modo. */
function ModeLight({ position, color, peak, distance, mult }: { position: [number, number, number]; color: string; peak: number; distance: number; mult: number }) {
  const level = useNightLevel()
  const ref = useRef<THREE.PointLight>(null)
  const multRef = useRef(mult)
  multRef.current = mult
  useFrame(() => {
    if (ref.current) ref.current.intensity = peak * multRef.current * level.current
  })
  return <pointLight ref={ref} position={position} color={color} intensity={0} distance={distance} decay={2} />
}

// ---------------------------------------------------------------------------
// Almacenamiento de agua y rincón botánico (propuestas)
// ---------------------------------------------------------------------------

/** Almacenamiento de agua: reserva potable, estanque de lluvia con nivel de referencia (60 mm) y sala de bombas. */
function WaterStorage({ state, scenarioId }: { state: ProjectState; scenarioId: ScenarioId }) {
  const { w, d } = elementSize('waterStorage', state.shared)
  const tank = rainTank(scenarioId)
  const sim = waterSimulation(state, scenarioId)
  const potD = DIMENSIONS.waterPotableDiameter
  const potH = DIMENSIONS.waterPotableHeight
  const pumpW = 1.5
  const plinth = 0.15
  const potX = pumpW + potD / 2
  const rainX = pumpW + potD + 0.3 + tank.diameter / 2
  const level = Math.min(1, sim.at60 / tank.liters)
  return (
    <Placed id="waterStorage" state={state} scenarioId={scenarioId}>
      <Box p={[w / 2, plinth / 2, d / 2]} s={[w + 0.3, plinth, d + 0.3]} color="#c9c3b6" castShadow={false} />
      {/* Sala de bombas y filtros */}
      <Box p={[pumpW / 2, 1.2, d / 2]} s={[pumpW, 2.4, d]} color="#f3f1ec" castShadow={false} />
      <Box p={[pumpW / 2, 1.0, d + 0.02]} s={[0.9, 2.0, 0.04]} color="#8b6b4a" map={woodTexture([1, 1])} castShadow={false} />
      <Box p={[pumpW / 2, 2.5, d / 2]} s={[pumpW + 0.2, 0.1, d + 0.2]} color={UPPER_MAT.slab} castShadow={false} />
      <ModeLamp p={[pumpW / 2, 2.2, d / 2]} r={0.1} color="#fff4d6" emissive="#ffd9a0" base={0.1} mult={3} />
      {/* Reserva potable */}
      <mesh position={[potX, plinth + potH / 2, d / 2]} castShadow>
        <cylinderGeometry args={[potD / 2, potD / 2, potH, 32]} />
        <meshStandardMaterial color="#e0f2fe" roughness={0.4} />
      </mesh>
      {/* Estanque de lluvia y nivel de referencia (lluvia de 60 mm) */}
      <mesh position={[rainX, plinth + tank.height / 2, d / 2]} castShadow>
        <cylinderGeometry args={[tank.diameter / 2, tank.diameter / 2, tank.height, 40]} />
        <meshStandardMaterial color="#4b5d52" roughness={0.5} transparent opacity={0.4} depthWrite={false} />
      </mesh>
      <mesh position={[rainX, plinth + (tank.height * level) / 2, d / 2]}>
        <cylinderGeometry args={[tank.diameter / 2 - 0.03, tank.diameter / 2 - 0.03, Math.max(0.01, tank.height * level), 40]} />
        <meshStandardMaterial color="#38bdf8" transparent opacity={0.6} roughness={0.2} />
      </mesh>
      {/* Bajada de lluvia desde la cubierta, por el costado del estanque */}
      <mesh position={[rainX, 1.5, d - 0.05]} castShadow>
        <cylinderGeometry args={[0.05, 0.05, 2.9, 12]} />
        <meshStandardMaterial color="#9aa3ab" metalness={0.4} roughness={0.4} />
      </mesh>
    </Placed>
  )
}


/** Fachada de acceso (V2): marquesina metálica, marco de madera de la puerta, canaleta y bajadas de aguas lluvias. Coordenadas locales de la vivienda. */
function FacadeDetails({ h, H }: { h: ReturnType<typeof computeHouse>; H: number }) {
  const ex = h.entrance.x
  const metal = '#2f3439'
  const wood = useMemo(() => woodTexture([1, 2]), [])
  const doorW = 1.0
  const doorH = 2.2
  const canopyY = 2.65
  const frontZ = -0.13
  const gutterZ = -0.3
  const sw = h.socialWing
  const gutterLen = sw.x1 - sw.x0
  return (
    <>
      {/* Marquesina de acceso con voladizo hacia la calle y soportes metálicos */}
      <Box p={[ex, canopyY, -0.8]} s={[3.2, 0.1, 1.6]} color={metal} metalness={0.4} roughness={0.5} castShadow={false} />
      <Box p={[ex - 1.5, canopyY / 2, -1.55]} s={[0.08, canopyY, 0.08]} color={metal} metalness={0.4} roughness={0.5} castShadow={false} />
      <Box p={[ex + 1.5, canopyY / 2, -1.55]} s={[0.08, canopyY, 0.08]} color={metal} metalness={0.4} roughness={0.5} castShadow={false} />
      {/* Marco de madera alrededor de la puerta */}
      <Box p={[ex - doorW / 2 - 0.05, doorH / 2, frontZ]} s={[0.1, doorH, 0.06]} color="#a57a4d" map={wood} castShadow={false} />
      <Box p={[ex + doorW / 2 + 0.05, doorH / 2, frontZ]} s={[0.1, doorH, 0.06]} color="#a57a4d" map={wood} castShadow={false} />
      <Box p={[ex, doorH + 0.07, frontZ]} s={[doorW + 0.2, 0.14, 0.06]} color="#a57a4d" map={wood} castShadow={false} />
      {/* Canaleta de aguas lluvias bajo el alero y bajadas en los extremos */}
      <Box p={[(sw.x0 + sw.x1) / 2, H + 0.02, gutterZ]} s={[gutterLen, 0.12, 0.14]} color={metal} metalness={0.4} roughness={0.5} castShadow={false} />
      {[sw.x0 + 0.3, sw.x1 - 0.3].map((x, i) => (
        <mesh key={`bj${i}`} position={[x, H / 2, gutterZ]} castShadow={false}>
          <cylinderGeometry args={[0.05, 0.05, H, 10]} />
          <meshStandardMaterial color={metal} metalness={0.4} roughness={0.5} />
        </mesh>
      ))}
    </>
  )
}

/** Recinto técnico (V2): cerramiento antracita con listones de madera, puerta de mantenimiento al norte, jardinera al sur y luz de servicio. */
function TechScreen({ state, scenarioId, season }: { state: ProjectState; scenarioId: ScenarioId; season: Season }) {
  const g = techScreenGeometry(state, scenarioId)
  const s = g.screen
  const w = s.x1 - s.x0
  const d = s.z1 - s.z0
  const cx = (s.x0 + s.x1) / 2
  const cz = (s.z0 + s.z1) / 2
  const H = TECH.height
  const metal = '#2f3439'
  const slat = useMemo(() => woodTexture([1, 3]), [])
  const sides: { a: [number, number]; b: [number, number]; horizontal: boolean; north: boolean }[] = [
    { a: [s.x0, s.z0], b: [s.x1, s.z0], horizontal: true, north: false },
    { a: [s.x1, s.z0], b: [s.x1, s.z1], horizontal: false, north: false },
    { a: [s.x1, s.z1], b: [s.x0, s.z1], horizontal: true, north: true },
    { a: [s.x0, s.z1], b: [s.x0, s.z0], horizontal: false, north: false },
  ]
  const slatY = 0.15 + (H - 0.3) / 2
  const slatH = H - 0.3
  const pitch = 0.2
  const posts: [number, number][] = []
  const slats: ReactNode[] = []
  const rails: ReactNode[] = []
  sides.forEach((sd, si) => {
    const len = sd.horizontal ? Math.abs(sd.b[0] - sd.a[0]) : Math.abs(sd.b[1] - sd.a[1])
    const n = Math.max(1, Math.ceil(len / 1.2))
    for (let k = 0; k < n; k++) {
      const t = k / n
      posts.push([sd.a[0] + (sd.b[0] - sd.a[0]) * t, sd.a[1] + (sd.b[1] - sd.a[1]) * t])
    }
    const count = Math.floor((len - 0.2) / pitch) + 1
    for (let k = 0; k < count; k++) {
      const off = 0.1 + k * pitch
      const x = sd.horizontal ? sd.a[0] + Math.sign(sd.b[0] - sd.a[0]) * off : sd.a[0]
      const z = sd.horizontal ? sd.a[1] : sd.a[1] + Math.sign(sd.b[1] - sd.a[1]) * off
      if (sd.north && x > g.gate.x0 - 0.05 && x < g.gate.x1 + 0.05) continue
      slats.push(
        <Box
          key={`sl${si}-${k}`}
          p={[x, slatY, z]}
          s={sd.horizontal ? [0.12, slatH, 0.05] : [0.05, slatH, 0.12]}
          color="#a57a4d"
          map={slat}
          castShadow={false}
        />,
      )
    }
    const mx = (sd.a[0] + sd.b[0]) / 2
    const mz = (sd.a[1] + sd.b[1]) / 2
    rails.push(
      <Box key={`rl${si}`} p={[mx, H - 0.05, mz]} s={sd.horizontal ? [len + 0.08, 0.1, 0.1] : [0.1, 0.1, len + 0.08]} color={metal} metalness={0.4} roughness={0.5} castShadow={false} />,
    )
  })
  const gatePosts = [g.gate.x0, g.gate.x1].map((x, i) => (
    <Box key={`gp${i}`} p={[x, H / 2, g.gate.z]} s={[0.08, H, 0.08]} color={metal} metalness={0.4} roughness={0.5} castShadow={false} />
  ))
  const pl = g.planter
  const plW = pl.x1 - pl.x0
  const plCx = (pl.x0 + pl.x1) / 2
  const plCz = (pl.z0 + pl.z1) / 2
  const rom = VEG_SPECIES.romero
  const gram = VEG_SPECIES.gramineas
  const plantCount = Math.max(2, Math.round(plW / 1.2))
  return (
    <group>
      {/* Losa de hormigón con pendiente al drenaje, bajo el equipo y el espacio de servicio */}
      <Box p={[cx, 0.05, cz]} s={[w, 0.1, d]} color="#bdb7aa" roughness={0.9} castShadow={false} receiveShadow />
      {posts.map(([x, z], i) => (
        <Box key={`po${i}`} p={[x, H / 2, z]} s={[0.08, H, 0.08]} color={metal} metalness={0.4} roughness={0.5} castShadow={false} />
      ))}
      {slats}
      {rails}
      {gatePosts}
      {/* Cubierta de listones con separación para ventilación natural: oculta el equipo también desde arriba */}
      {Array.from({ length: Math.floor(d / 0.22) + 1 }, (_, k) => (
        <Box key={`tl${k}`} p={[cx, H + 0.02, s.z0 + 0.11 + k * 0.22]} s={[w + 0.1, 0.05, 0.1]} color="#a57a4d" map={slat} castShadow={false} />
      ))}
      {/* Puerta de mantenimiento con listones de madera */}
      <Box p={[(g.gate.x0 + g.gate.x1) / 2, slatY, g.gate.z]} s={[g.gate.x1 - g.gate.x0, slatH, 0.06]} color="#8b6b4a" map={slat} castShadow={false} />
      {/* Jardinera exterior en la cara sur: romero y gramíneas */}
      <Box p={[plCx, TECH.planterHeight / 2, plCz]} s={[plW, TECH.planterHeight, TECH.planterDepth]} color="#6b6a64" roughness={0.9} castShadow={false} />
      <Box p={[plCx, TECH.planterHeight + 0.01, plCz]} s={[plW - 0.08, 0.02, TECH.planterDepth - 0.08]} color="#d8d2c4" castShadow={false} />
      {Array.from({ length: plantCount }, (_, i) => {
        const x = pl.x0 + ((i + 0.5) * plW) / plantCount
        return i % 2 === 0 ? (
          <mesh key={`rm${i}`} position={[x, TECH.planterHeight + 0.22, plCz]} scale={[1, 0.8, 1]} castShadow={false}>
            <sphereGeometry args={[0.2, 10, 8]} />
            <meshStandardMaterial color={rom.foliage[season][0]} roughness={0.95} />
          </mesh>
        ) : (
          <mesh key={`gm${i}`} position={[x, TECH.planterHeight + 0.3, plCz]} castShadow={false}>
            <coneGeometry args={[0.06, 0.5, 5]} />
            <meshStandardMaterial color={gram.foliage[season][1]} roughness={0.95} />
          </mesh>
        )
      })}
      {/* Iluminación de servicio dentro del recinto, sobre la sala de bombas */}
      <ModeLamp
        p={[(g.pumpRoom.x0 + g.pumpRoom.x1) / 2, H - 0.25, (g.pumpRoom.z0 + g.pumpRoom.z1) / 2]}
        r={0.08}
        color="#fff4d6"
        emissive="#ffd9a0"
        base={0.1}
        mult={3}
      />
    </group>
  )
}

/** Sendero principal de hormigón (V2): losas con juntas decorativas cada 1,5 m y bordes definidos. */
function ConcretePath({ rects }: { rects: Rect[] }) {
  const JOINT = 1.5
  return (
    <group>
      {rects.map((r, i) => {
        const cxr = (r.x0 + r.x1) / 2
        const czr = (r.z0 + r.z1) / 2
        const w = r.x1 - r.x0
        const d = r.z1 - r.z0
        const along = d >= w
        const len = along ? d : w
        const n = Math.max(0, Math.ceil(len / JOINT) - 1)
        return (
          <group key={i}>
            <Box p={[cxr, 0.03, czr]} s={[w, 0.05, d]} color="#cfcac0" roughness={0.9} castShadow={false} receiveShadow />
            {Array.from({ length: n }, (_, k) => {
              const t = (k + 1) * JOINT
              return along ? (
                <Box key={`j${k}`} p={[cxr, 0.0585, r.z0 + t]} s={[w - 0.1, 0.006, 0.02]} color="#8d887e" castShadow={false} />
              ) : (
                <Box key={`j${k}`} p={[r.x0 + t, 0.0585, czr]} s={[0.02, 0.006, d - 0.1]} color="#8d887e" castShadow={false} />
              )
            })}
            {(along ? [r.x0 + 0.03, r.x1 - 0.03] : [r.z0 + 0.03, r.z1 - 0.03]).map((o, k) =>
              along ? (
                <Box key={`e${k}`} p={[o, 0.04, czr]} s={[0.06, 0.08, d]} color="#e5e0d6" castShadow={false} />
              ) : (
                <Box key={`e${k}`} p={[cxr, 0.04, o]} s={[w, 0.08, 0.06]} color="#e5e0d6" castShadow={false} />
              ),
            )}
          </group>
        )
      })}
    </group>
  )
}

/** Planta del rincón botánico, modelo esquemático por especie. */
/** Hoja de monstera: forma acorazonada con hendiduras laterales. Base en (0,0), punta en (0,1). */
let monsteraLeaf: THREE.ShapeGeometry | null = null
function monsteraLeafGeometry() {
  if (monsteraLeaf) return monsteraLeaf
  const s = new THREE.Shape()
  s.moveTo(0, 0)
  s.bezierCurveTo(0.45, -0.12, 0.62, 0.35, 0.42, 0.78)
  s.bezierCurveTo(0.3, 0.98, 0.1, 1.0, 0, 0.9)
  s.bezierCurveTo(-0.1, 1.0, -0.3, 0.98, -0.42, 0.78)
  s.bezierCurveTo(-0.62, 0.35, -0.45, -0.12, 0, 0)
  for (const [y, side] of [
    [0.3, 1],
    [0.48, -1],
    [0.66, 1],
  ] as const) {
    const hole = new THREE.Path()
    hole.moveTo(side * 0.42, y)
    hole.lineTo(side * 0.08, y + 0.03)
    hole.lineTo(side * 0.08, y + 0.05)
    hole.lineTo(side * 0.42, y + 0.02)
    s.holes.push(hole)
  }
  monsteraLeaf = new THREE.ShapeGeometry(s, 8)
  return monsteraLeaf
}

/** Hoja de alocasia: forma de flecha con lóbulos basales. Base en (0,0), punta en (0,1). */
let arrowLeaf: THREE.ShapeGeometry | null = null
function arrowLeafGeometry() {
  if (arrowLeaf) return arrowLeaf
  const s = new THREE.Shape()
  s.moveTo(0, 1)
  s.quadraticCurveTo(0.35, 0.7, 0.3, 0.05)
  s.quadraticCurveTo(0.18, 0.1, 0, 0.02)
  s.quadraticCurveTo(-0.18, 0.1, -0.3, 0.05)
  s.quadraticCurveTo(-0.35, 0.7, 0, 1)
  arrowLeaf = new THREE.ShapeGeometry(s, 8)
  return arrowLeaf
}

function BotanicalPlant({ kind, x, z, y }: { kind: BotanicalKind; x: number; z: number; y: number }) {
  if (kind === 'monstera') {
    // Pecíolos largos con hojas hendidas; la hoja gira en torno al tallo.
    const leaves = [
      { a: 0.2, tilt: 0.9, len: 0.42, c: '#2f6b3a' },
      { a: 1.5, tilt: 1.0, len: 0.36, c: '#3d7d46' },
      { a: 2.8, tilt: 0.8, len: 0.46, c: '#2f6b3a' },
      { a: 4.1, tilt: 1.1, len: 0.32, c: '#3d7d46' },
      { a: 5.3, tilt: 0.95, len: 0.4, c: '#356f3f' },
    ]
    return (
      <group position={[x, y, z]}>
        <mesh position={[0, 0.3, 0]} castShadow={false}>
          <cylinderGeometry args={[0.02, 0.025, 0.6, 8]} />
          <meshStandardMaterial color="#5b4a3a" />
        </mesh>
        {leaves.map((l, i) => (
          <group key={i} position={[0, 0.6 + i * 0.04, 0]} rotation={[0, l.a, 0]}>
            <group rotation={[l.tilt, 0, 0]}>
              <mesh position={[0, l.len * 0.5, 0]} castShadow={false}>
                <cylinderGeometry args={[0.008, 0.01, l.len, 5]} />
                <meshStandardMaterial color="#4a6b3a" />
              </mesh>
              <mesh position={[0, l.len, 0]} rotation={[0, 0, 0]} scale={[l.len * 1.5, l.len * 1.5, 1]} castShadow={false}>
                <primitive object={monsteraLeafGeometry()} attach="geometry" />
                <meshStandardMaterial color={l.c} roughness={0.7} side={THREE.DoubleSide} />
              </mesh>
            </group>
          </group>
        ))}
      </group>
    )
  }
  if (kind === 'alocasia') {
    return (
      <group position={[x, y, z]}>
        {[0, 2.1, 4.2].map((a, i) => (
          <group key={i} rotation={[0, a, 0]}>
            <group rotation={[0.35, 0, 0]}>
              <mesh position={[0, 0.3, 0]} castShadow={false}>
                <cylinderGeometry args={[0.01, 0.014, 0.6, 5]} />
                <meshStandardMaterial color="#4f6b3f" />
              </mesh>
              <mesh position={[0, 0.6, 0]} scale={[0.32, 0.32, 1]} castShadow={false}>
                <primitive object={arrowLeafGeometry()} attach="geometry" />
                <meshStandardMaterial color={i % 2 ? '#2f5a3a' : '#3c6b47'} roughness={0.6} side={THREE.DoubleSide} />
              </mesh>
            </group>
          </group>
        ))}
      </group>
    )
  }
  // Árbol de jade: tronco leñoso con ramas y hojas gruesas y redondeadas.
  const leafPos: [number, number, number][] = [
    [0.05, 0.55, 0.02],
    [0.14, 0.5, 0.06],
    [-0.12, 0.52, -0.04],
    [0.02, 0.66, -0.1],
    [-0.08, 0.68, 0.08],
    [0.16, 0.62, -0.04],
    [-0.16, 0.6, -0.02],
    [0.08, 0.76, 0.02],
  ]
  return (
    <group position={[x, y, z]}>
      <mesh position={[0, 0.2, 0]}>
        <cylinderGeometry args={[0.03, 0.05, 0.4, 8]} />
        <meshStandardMaterial color="#6b4f3a" />
      </mesh>
      <mesh position={[0.05, 0.42, 0]} rotation={[0, 0, -0.5]}>
        <cylinderGeometry args={[0.018, 0.026, 0.25, 6]} />
        <meshStandardMaterial color="#6b4f3a" />
      </mesh>
      {leafPos.map(([px, py, pz], i) => (
        <mesh key={i} position={[px, py, pz]} scale={[0.09, 0.055, 0.08]} castShadow={false}>
          <sphereGeometry args={[1, 10, 8]} />
          <meshStandardMaterial color={i % 3 ? '#5f8a52' : '#6d9a5e'} roughness={0.7} />
        </mesh>
      ))}
    </group>
  )
}

/** Rincón botánico: jardinera elevada de 3 × 2 m con sus cuatro plantas. */
function BotanicalCorner({ scenarioId }: { scenarioId: ScenarioId }) {
  const p = BOTANICAL_PLANTER[scenarioId]
  const cx = (p.x0 + p.x1) / 2
  const cz = (p.z0 + p.z1) / 2
  const w = p.x1 - p.x0
  const d = p.z1 - p.z0
  const plants = botanicalPlants(scenarioId)
  return (
    <group>
      <Box p={[cx, 0.25, cz]} s={[w, 0.5, d]} color="#3f3f46" castShadow={false} />
      <Box p={[cx, 0.51, cz]} s={[w - 0.08, 0.02, d - 0.08]} color="#4b3b2b" castShadow={false} />
      {plants.map((pl, i) => (
        <BotanicalPlant key={i} kind={pl.kind} x={pl.x} z={pl.z} y={0.52} />
      ))}
    </group>
  )
}

function botanicalInfoCard(kind: BotanicalKind): InfoCardData {
  const b = BOTANICAL_INFO[kind]
  return {
    title: b.name,
    description: b.latin,
    dimensions: [{ label: 'Tamaño', value: b.size }],
    traits: [
      { label: 'Luz', value: b.light },
      { label: 'Riego', value: b.water },
    ],
    note: b.pets,
  }
}

/** Convierte una ficha de la lógica en el formato del punto informativo, con una descripción propia. */
function cardInfo(c: Card, description: string): InfoCardData {
  return {
    title: c.title,
    description,
    dimensions: c.rows,
    traits: (c.groups ?? []).flatMap((g) => g.rows),
    note: 'Valores de trabajo: no es un diseño de obra.',
  }
}

interface LoungeProps {
  recline: number[]
  umbrellaOpen: boolean[]
  onToggleRecline: (i: number) => void
  onToggleUmbrella: (i: number) => void
}

function Pool({ state, scenarioId, doorOpen, onToggleDoor, lounge, quality, rainLevel, sunDir }: { state: ProjectState; scenarioId: ScenarioId; doorOpen: boolean; onToggleDoor: () => void; lounge: LoungeProps; quality: Quality; rainLevel: RainLevelId; sunDir: [number, number, number] }) {
  const p = computePool(state.shared)
  const loungeZ = useMemo(() => loungeZone(state, scenarioId), [state, scenarioId])
  const deckWorld = worldFootprint('pool', state.shared, state.scenarios[scenarioId])[0]
  const origin = { x: deckWorld.x0, z: deckWorld.z0 }
  const loungeSegs = useMemo(
    () => (loungeZ ? unionBoundary([loungeZ.deck, loungeZ.ext]).map((g) => ({ a: { x: g.a.x - origin.x, z: g.a.z - origin.z }, b: { x: g.b.x - origin.x, z: g.b.z - origin.z } })) : undefined),
    [loungeZ, origin.x, origin.z],
  )
  const deckMap = pavingTexture([2, 2])
  const { water, deck } = p
  // Conector de terraza hacia el quincho (solo V2): la plataforma queda continua.
  const connector = terraceConnector(state, scenarioId)
  // Terraza como anillo alrededor del agua
  const ring = [
    { x0: deck.x0, z0: deck.z0, x1: deck.x1, z1: water.z0 }, // sur
    { x0: deck.x0, z0: water.z1, x1: deck.x1, z1: deck.z1 }, // norte
    { x0: deck.x0, z0: water.z0, x1: water.x0, z1: water.z1 }, // oeste
    { x0: water.x1, z0: water.z0, x1: deck.x1, z1: water.z1 }, // este
  ]
  return (
    <Placed id="pool" state={state} scenarioId={scenarioId}>
      {ring.map((r, i) => (
        <Box key={i} p={[(r.x0 + r.x1) / 2, 0.08, (r.z0 + r.z1) / 2]} s={[r.x1 - r.x0, 0.16, r.z1 - r.z0]} color="#f5f2ea" map={deckMap} castShadow={false} />
      ))}
      {connector && (
        <Box
          p={[(connector.rect.x0 + connector.rect.x1) / 2, 0.08, (connector.rect.z0 + connector.rect.z1) / 2]}
          s={[connector.rect.x1 - connector.rect.x0, 0.16, connector.rect.z1 - connector.rect.z0]}
          color="#f5f2ea"
          map={deckMap}
          castShadow={false}
        />
      )}
      {/* Vaso y agua: fondo, paredes, escalones sumergidos y superficie con shader (PoolWater) */}
      <PoolWater
        water={water}
        lighting={state.shared.pool.lighting}
        lampColor={POOL_LIGHT_COLORS[state.shared.pool.lightColor].color}
        quality={quality}
        rainLevel={rainLevel}
        sunDir={sunDir}
      />
      {/* Bordes (coping) */}
      {[
        { p: [(water.x0 + water.x1) / 2, 0.12, water.z0 - 0.06] as [number, number, number], s: [water.x1 - water.x0 + 0.2, 0.06, 0.14] as [number, number, number] },
        { p: [(water.x0 + water.x1) / 2, 0.12, water.z1 + 0.06] as [number, number, number], s: [water.x1 - water.x0 + 0.2, 0.06, 0.14] as [number, number, number] },
        { p: [water.x0 - 0.06, 0.12, (water.z0 + water.z1) / 2] as [number, number, number], s: [0.14, 0.06, water.z1 - water.z0] as [number, number, number] },
        { p: [water.x1 + 0.06, 0.12, (water.z0 + water.z1) / 2] as [number, number, number], s: [0.14, 0.06, water.z1 - water.z0] as [number, number, number] },
      ].map((c, i) => (
        <Box key={`cop${i}`} p={c.p} s={c.s} color={C.steel} metalness={0.2} roughness={0.4} castShadow={false} />
      ))}
      {/* Escalones de acceso */}
      {p.steps.map((s, i) => (
        <Box key={`stp${i}`} p={[(s.x0 + s.x1) / 2, 0.05 - i * 0.04, (s.z0 + s.z1) / 2]} s={[s.x1 - s.x0, 0.1, s.z1 - s.z0]} color="#f8fafc" castShadow={false} />
      ))}
      {/* Terraza de descanso: mobiliario detallado sobre la ampliación */}
      {loungeZ && (
        <PoolLounge zone={loungeZ} origin={origin} recline={lounge.recline} umbrellaOpen={lounge.umbrellaOpen} onToggleRecline={lounge.onToggleRecline} onToggleUmbrella={lounge.onToggleUmbrella} />
      )}
      {/* Reposeras de respaldo (sin ampliación, p. ej. V1) */}
      {!loungeZ && Array.from({ length: state.shared.pool.loungers }, (_, i) => {
        const step = state.shared.pool.loungers > 1 ? Math.min(1.6, (p.d - 2.4) / (state.shared.pool.loungers - 1)) : 0
        const z = 1.2 + i * step
        return (
          <group key={`lg${i}`} position={[p.w - 1.2, 0.2, z]}>
            <Box p={[0, 0, 0]} s={[0.7, 0.14, 1.9]} color="#ffffff" castShadow={false} />
            <Box p={[0, 0.22, -0.85]} s={[0.7, 0.42, 0.12]} color="#ffffff" castShadow={false} />
          </group>
        )
      })}
      {/* Sala de filtrado */}
      <Box p={[p.equipment.x0 + 0.7, 0.6, p.equipment.z0 + 0.6]} s={[1.4, 1.2, 1.2]} color="#e5e7eb" castShadow={false} />
      {state.shared.pool.lighting && (() => {
        // Iluminación nocturna: luz de agua, puntos bajo el agua en las esquinas y franja LED en el borde (color elegido).
        const lc = POOL_LIGHT_COLORS[state.shared.pool.lightColor].color
        const cxw = (water.x0 + water.x1) / 2
        const czw = (water.z0 + water.z1) / 2
        const ins = 0.45
        return (
          <>
            <ModeLight position={[cxw, 0.4, czw]} color={lc} peak={3} distance={9} mult={1} />
            {[
              [water.x0 + ins, water.z0 + ins],
              [water.x1 - ins, water.z0 + ins],
              [water.x0 + ins, water.z1 - ins],
              [water.x1 - ins, water.z1 - ins],
            ].map(([ux, uz], i) => (
              <ModeLamp key={`uw${i}`} p={[ux, -0.3, uz]} r={0.12} color={lc} emissive={lc} base={0.2} mult={3} />
            ))}
            <ModeStrip p={[cxw, 0.14, water.z0 - 0.02]} s={[water.x1 - water.x0, 0.03, 0.03]} color={lc} emissive={lc} base={0.1} mult={3} />
            <ModeStrip p={[cxw, 0.14, water.z1 + 0.02]} s={[water.x1 - water.x0, 0.03, 0.03]} color={lc} emissive={lc} base={0.1} mult={3} />
            <ModeStrip p={[water.x0 - 0.02, 0.14, czw]} s={[0.03, 0.03, water.z1 - water.z0]} color={lc} emissive={lc} base={0.1} mult={3} />
            <ModeStrip p={[water.x1 + 0.02, 0.14, czw]} s={[0.03, 0.03, water.z1 - water.z0]} color={lc} emissive={lc} base={0.1} mult={3} />
            {/* Cierre de seguridad: luminaria en cada esquina de la terraza, a la altura del cierre */}
            {[
              [deck.x0 + 0.05, deck.z0 + 0.05],
              [deck.x1 - 0.05, deck.z0 + 0.05],
              [deck.x0 + 0.05, deck.z1 - 0.05],
              [deck.x1 - 0.05, deck.z1 - 0.05],
            ].map(([fx, fz], i) => (
              <ModeLamp key={`fl${i}`} p={[fx, 1.1, fz]} r={0.07} color="#fff4d6" emissive="#ffd9a0" base={0.15} mult={3} />
            ))}
          </>
        )
      })()}
      {/* Cierre de seguridad independiente, sobre el borde de la terraza */}
      <PoolFence w={p.w} d={p.d} doorOpen={doorOpen} onToggleDoor={onToggleDoor} segments={loungeSegs} />
      {/* Aro salvavidas y pértiga de rescate, junto al cierre, en el lado interior */}
      <mesh position={[1.6, 1.0, p.d - 0.2]} castShadow={false}>
        <torusGeometry args={[0.18, 0.035, 10, 24]} />
        <meshStandardMaterial color="#e11d48" roughness={0.5} />
      </mesh>
      <mesh position={[p.w - 0.35, 1.1, p.d - 0.35]} castShadow={false}>
        <cylinderGeometry args={[0.025, 0.025, 2.2, 8]} />
        <meshStandardMaterial color="#e5e7eb" metalness={0.4} roughness={0.4} />
      </mesh>
      {/* Desagües con rejilla antientrapamiento, al ras de la terraza */}
      {[p.w / 2 - 2.2, p.w / 2 + 2.2].map((x, i) => (
        <Box key={`dg${i}`} p={[x, 0.1, 0.45]} s={[0.6, 0.02, 0.4]} color="#1f2327" metalness={0.5} roughness={0.5} castShadow={false} />
      ))}
    </Placed>
  )
}

/** Silla de comedor: asiento de madera, cuatro patas metálicas y respaldo en el lado exterior. `facing` apunta al respaldo. */
function DiningChair({ c, facing }: { c: { x0: number; z0: number; x1: number; z1: number }; facing: [number, number] }) {
  const cx = (c.x0 + c.x1) / 2
  const cz = (c.z0 + c.z1) / 2
  const vertical = facing[0] !== 0
  return (
    <group>
      <Box p={[cx, 0.45, cz]} s={[0.42, 0.05, 0.42]} color="#c08a52" map={woodTexture([1, 1])} castShadow={false} />
      {[-0.18, 0.18].flatMap((ox) =>
        [-0.18, 0.18].map((oz) => (
          <Box key={`${ox}${oz}`} p={[cx + ox, 0.22, cz + oz]} s={[0.03, 0.44, 0.03]} color="#3a3f46" metalness={0.5} roughness={0.45} castShadow={false} />
        )),
      )}
      <Box
        p={[cx + facing[0] * 0.19, 0.7, cz + facing[1] * 0.19]}
        s={vertical ? [0.03, 0.5, 0.42] : [0.42, 0.5, 0.03]}
        color="#c08a52"
        map={woodTexture([1, 1])}
        castShadow={false}
      />
    </group>
  )
}

/**
 * Quincho de 6 × 5 m (30 m²), junto a la piscina. Coordenadas locales según src/logic/quincho.ts:
 * x = 0 es el frente abierto hacia la piscina, x = 6 el muro posterior parcial (cocina y parrilla).
 * Medidas y distribución provisionales.
 */
function Quincho({ state, scenarioId, mode }: { state: ProjectState; scenarioId: ScenarioId; mode: QuinchoMode }) {
  const lv = QUINCHO_MODE_LEVELS[mode]
  const q = quinchoSize(state.shared.quincho.area)
  const L = QUINCHO_LAYOUT
  const H = QUINCHO_HEIGHTS
  const steel = '#3a3f46'
  const wood = '#a87850'
  const cx = (r: { x0: number; x1: number }) => (r.x0 + r.x1) / 2
  const cz = (r: { z0: number; z1: number }) => (r.z0 + r.z1) / 2
  // Pendiente de la cubierta: sube desde el frente (eave) hasta el muro posterior (ridge)
  const span = q.w + 0.6
  const tilt = Math.atan((H.ridge - H.eave) / span)
  const roofY = (H.eave + H.ridge) / 2 + 0.07
  const cover = (r: { x0: number; x1: number; z0: number; z1: number }) => [cx(r), cz(r)] as const
  const chairs = L.chairs.map((c) => {
    const [x, z] = cover(c)
    const facing: [number, number] = x > q.w / 2 ? [1, 0] : x < q.w / 2 - 1 ? [-1, 0] : z < q.d / 2 ? [0, -1] : [0, 1]
    return { c, facing }
  })
  return (
    <Placed id="quincho" state={state} scenarioId={scenarioId}>
      {/* Piso: porcelanato exterior antideslizante con apariencia de madera, con conexión a la terraza de la piscina */}
      <Box p={[q.w / 2, 0.02, q.d / 2]} s={[q.w, 0.04, q.d]} color="#c39665" map={porcelainWoodTexture([3, 2.5])} castShadow={false} roughness={0.7} />
      <Box p={[-0.75, 0.02, q.d / 2]} s={[1.5, 0.04, 1.4]} color="#c39665" map={porcelainWoodTexture([1.5, 1.4])} castShadow={false} roughness={0.7} />

      {/* Pilares: acero antracita con revestimiento de madera en la parte visible */}
      {L.posts.map((p, i) => {
        const x = cx(p)
        const z = cz(p)
        return (
          <group key={`pst${i}`}>
            <Box p={[x, H.eave / 2 + 0.05, z]} s={[0.08, H.eave + 0.1, 0.08]} color={steel} metalness={0.5} roughness={0.45} castShadow={false} />
            <Box p={[x, 1.2, z]} s={[0.2, 2.4, 0.2]} color={wood} map={woodTexture([1, 3])} castShadow={false} />
          </group>
        )
      })}
      {/* Vigas: frontal, posterior y laterales */}
      <Box p={[0.1, H.eave - 0.04, q.d / 2]} s={[0.12, 0.14, q.d]} color={steel} metalness={0.5} roughness={0.45} castShadow={false} />
      <Box p={[q.w - 0.1, H.ridge - 0.07, q.d / 2]} s={[0.12, 0.14, q.d]} color={steel} metalness={0.5} roughness={0.45} castShadow={false} />
      {[0.1, q.d - 0.1].map((z) => (
        <Box key={`lb${z}`} p={[q.w / 2, (H.eave + H.ridge) / 2 - 0.04, z]} s={[span, 0.14, 0.12]} rot={[0, 0, tilt]} color={steel} metalness={0.5} roughness={0.45} castShadow={false} />
      ))}

      {/* Cubierta metálica oscura con pendiente y cielo interior de madera */}
      <Box p={[q.w / 2, roofY, q.d / 2]} s={[span, 0.12, q.d + 0.6]} rot={[0, 0, tilt]} color="#4a5059" metalness={0.2} roughness={0.6} />
      <Box p={[q.w / 2, roofY - 0.1, q.d / 2]} s={[span - 0.1, 0.02, q.d + 0.4]} rot={[0, 0, tilt]} color="#c8a27a" map={woodTexture([3, 2])} castShadow={false} roughness={0.8} />

      {/* Muro posterior parcial, sobre la zona de cocina */}
      <Box p={[cx(L.wall), H.ceiling / 2 + 0.05, cz({ z0: 0, z1: QUINCHO_WALL_LENGTH })]} s={[0.14, QUINCHO_WALL_HEIGHT, QUINCHO_WALL_LENGTH]} color="#f1efe9" map={stuccoTexture([2, 2])} castShadow={false} />

      {/* Mesón con muebles inferiores, despensa, frigobar y parrilla empotrada */}
      <Box p={[cx(L.counter), 0.42, cz(L.counter)]} s={[L.counter.x1 - L.counter.x0, 0.84, L.counter.z1 - L.counter.z0]} color="#e7e5e4" roughness={0.6} />
      {[0.6, 1.2, 1.8, 2.4, 3.0].map((z) => (
        <Box key={`door${z}`} p={[L.counter.x0 - 0.005, 0.42, z]} s={[0.01, 0.7, 0.01]} color="#9ca3af" castShadow={false} />
      ))}
      <Box p={[cx(L.counter), 0.87, cz(L.counter)]} s={[L.counter.x1 - L.counter.x0 + 0.04, 0.05, L.counter.z1 - L.counter.z0 + 0.04]} color="#d6d3cd" roughness={0.3} metalness={0.1} />
      {/* Parrilla empotrada: marco de acero, refractario y rejilla metálica */}
      <Box p={[cx(L.grill), 0.885, cz(L.grill)]} s={[L.grill.x1 - L.grill.x0, 0.05, L.grill.z1 - L.grill.z0]} color="#2f2f2f" metalness={0.5} roughness={0.5} castShadow={false} />
      <Box p={[cx(L.grill), 0.9, cz(L.grill)]} s={[L.grill.x1 - L.grill.x0 - 0.06, 0.03, L.grill.z1 - L.grill.z0 - 0.06]} color="#7c4a2d" roughness={0.9} castShadow={false} />
      {[0, 1, 2, 3, 4].map((k) => (
        <Box key={`gr${k}`} p={[cx(L.grill), 0.93, L.grill.z0 + 0.12 + k * 0.15]} s={[L.grill.x1 - L.grill.x0 - 0.08, 0.02, 0.03]} color="#9ca3af" metalness={0.7} roughness={0.35} castShadow={false} />
      ))}
      {/* Lavaplatos empotrado y grifería */}
      <Box p={[cx(L.sink), 0.9, cz(L.sink)]} s={[L.sink.x1 - L.sink.x0, 0.02, L.sink.z1 - L.sink.z0]} color="#cbd5e1" metalness={0.8} roughness={0.2} castShadow={false} />
      <Box p={[L.sink.x0 - 0.03, 1.05, cz(L.sink)]} s={[0.03, 0.3, 0.03]} color="#c9ccd0" metalness={0.8} roughness={0.25} castShadow={false} />
      <Box p={[L.sink.x0 + 0.07, 1.19, cz(L.sink)]} s={[0.2, 0.03, 0.03]} color="#c9ccd0" metalness={0.8} roughness={0.25} castShadow={false} />
      {/* Campana con proporciones realistas y chimenea hasta la cubierta */}
      <Box p={[cx(L.hood), 2.0, cz(L.hood)]} s={[L.hood.x1 - L.hood.x0, 0.3, L.hood.z1 - L.hood.z0]} color={steel} metalness={0.5} roughness={0.45} castShadow={false} />
      <Box p={[cx(L.hood), 1.83, cz(L.hood)]} s={[L.hood.x1 - L.hood.x0 + 0.02, 0.03, L.hood.z1 - L.hood.z0 + 0.02]} color="#262a30" castShadow={false} />
      <Box p={[cx(L.chimney), 3.0, cz(L.chimney)]} s={[L.chimney.x1 - L.chimney.x0, 1.7, L.chimney.z1 - L.chimney.z0]} color={steel} metalness={0.5} roughness={0.45} castShadow={false} />
      {/* Refrigerador y despensa */}
      <Box p={[cx(L.fridge), 0.9, cz(L.fridge)]} s={[L.fridge.x1 - L.fridge.x0, 1.8, L.fridge.z1 - L.fridge.z0]} color="#d1d5db" metalness={0.4} roughness={0.3} />
      <Box p={[L.fridge.x0 - 0.02, 1.2, cz(L.fridge)]} s={[0.03, 0.5, 0.03]} color="#9ca3af" metalness={0.7} roughness={0.3} castShadow={false} />
      <Box p={[cx(L.pantry), 1.1, cz(L.pantry)]} s={[L.pantry.x1 - L.pantry.x0, 2.2, L.pantry.z1 - L.pantry.z0]} color={wood} map={woodTexture([1, 2])} />
      {/* Televisión montada sobre el mesón, bajo la cubierta */}
      <Box p={[cx(L.tv), 1.8, cz(L.tv)]} s={[0.05, 0.6, L.tv.z1 - L.tv.z0]} color="#0b0f14" roughness={0.2} metalness={0.2} castShadow={false} />

      {/* Mesa rectangular de madera con patas metálicas */}
      <Box p={[cx(L.table), 0.75, cz(L.table)]} s={[L.table.x1 - L.table.x0, 0.05, L.table.z1 - L.table.z0]} color="#9a6b3f" map={woodTexture([1, 2.6])} />
      {[
        [L.table.x0 + 0.1, L.table.z0 + 0.1],
        [L.table.x1 - 0.1, L.table.z0 + 0.1],
        [L.table.x0 + 0.1, L.table.z1 - 0.1],
        [L.table.x1 - 0.1, L.table.z1 - 0.1],
      ].map(([x, z], i) => (
        <Box key={`tl${i}`} p={[x, 0.37, z]} s={[0.06, 0.72, 0.06]} color={steel} metalness={0.5} roughness={0.45} castShadow={false} />
      ))}
      {chairs.map(({ c, facing }, i) => (
        <DiningChair key={`ch${i}`} c={c} facing={facing} />
      ))}

      {/* Luminarias colgantes sobre el comedor */}
      {L.pendantZ.map((z) => (
        <group key={`pd${z}`}>
          <Box p={[L.pendantX, H.ceiling - 0.25, z]} s={[0.01, 0.4, 0.01]} color="#1f2327" castShadow={false} />
          <ModeLamp p={[L.pendantX, H.ceiling - 0.52, z]} r={0.1} color="#fff4d6" emissive="#ffd9a0" base={2.5} mult={lv.pendants} />
        </group>
      ))}
      {/* Cielo con franjas cálidas y luz indirecta sobre el muro posterior */}
      <ModeStrip p={[0.25, H.eave - 0.12, q.d / 2]} s={[0.06, 0.03, q.d - 1]} color="#fff4d6" emissive="#ffd9a0" base={1.6} mult={lv.ambient} />
      <ModeStrip p={[q.w - 0.25, H.ridge - 0.14, q.d / 2]} s={[0.06, 0.03, q.d - 1]} color="#fff4d6" emissive="#ffd9a0" base={1.6} mult={lv.ambient} />
      <ModeStrip p={[q.w - 0.12, 2.45, cz({ z0: 0, z1: QUINCHO_WALL_LENGTH })]} s={[0.02, 0.03, QUINCHO_WALL_LENGTH - 0.4]} color="#fff4d6" emissive="#ffd9a0" base={1.2} mult={lv.ambient} />
      {/* Focos generales en el cielo: seis, repartidos sobre la zona de circulación */}
      {Array.from({ length: QUINCHO_LIGHTING.generalCount }, (_, i) => {
        const col = i % 3
        const row = Math.floor(i / 3)
        return (
          <ModeLamp
            key={`gf${i}`}
            p={[(q.w * (col + 1)) / 4, H.eave - 0.1, q.d * (row === 0 ? 0.3 : 0.7)]}
            r={0.06}
            color="#fff1d6"
            emissive="#ffe0b0"
            base={3}
            mult={lv.general}
          />
        )
      })}
      <ModeLight position={[q.w / 2, 2.4, q.d / 2]} peak={4} distance={10} color="#ffb86b" mult={lv.general} />
      {/* Iluminación funcional de cocina y parrilla, 4.000 K */}
      {[0.8, 1.8, 2.7].slice(0, QUINCHO_LIGHTING.kitchenCount).map((z, i) => (
        <ModeLamp key={`kf${i}`} p={[5.55, H.eave - 0.1, z]} r={0.06} color="#ffe6cc" emissive="#ffe2c0" base={3} mult={lv.kitchen} />
      ))}
      <ModeLight position={[5.4, 2.3, 2.1]} peak={2} distance={3.5} color="#ffe7c2" mult={lv.kitchen} />
      {/* Balizas bajas en el frente, hacia la terraza */}
      {[0.6, q.d - 0.6].slice(0, QUINCHO_LIGHTING.exteriorCount).map((z, i) => (
        <group key={`qb${i}`}>
          <Box p={[-0.6, 0.3, z]} s={[0.07, 0.6, 0.07]} color="#2b2f33" castShadow={false} />
          <GlowBox p={[-0.6, 0.62, z]} s={[0.12, 0.04, 0.12]} color="#2b2f33" emissive="#ffc27a" day={0} night={1.5} />
        </group>
      ))}
    </Placed>
  )
}

// ---------------------------------------------------------------------------
// Estacionamientos, sala técnica, paneles en terreno
// ---------------------------------------------------------------------------

/**
 * Estacionamiento: 6 cajones de 2,8 × 5,5 m, pasillo de maniobra de 10,5 m y cubierta continua sobre los cajones.
 * Hormigón para el pasillo y los cajones (la gravilla queda solo en el acceso). Columnas metálicas negras
 * detrás de los cajones, fuera de la zona de maniobra y de apertura de puertas. Medidas provisionales,
 * validadas con src/logic/maneuver.ts.
 */
function Parking({ state, scenarioId }: { state: ProjectState; scenarioId: ScenarioId }) {
  const aisle = state.scenarios[scenarioId].parkingAisle
  const p = computeParking(state.shared, aisle)
  const W = p.w
  const D = p.d
  const sw = DIMENSIONS.parkingSpaceWidth
  const sd = DIMENSIONS.parkingSpaceDepth
  const margin = DIMENSIONS.parkingMargin
  const clear = DIMENSIONS.carportClearance
  const rise = DIMENSIONS.carportRise
  const roofT = DIMENSIONS.carportRoofThickness
  const cov = p.carport
  const structure = '#1f2327'
  const roofColor = '#3d434b'
  const slopeAngle = Math.atan(rise / sd)
  const rearZ = D + 0.12
  const columns = Array.from({ length: state.shared.parking.spaces + 1 }, (_, k) => margin + k * sw)
  const concreteAisle = concreteTexture([W / 3, aisle / 3])
  const concreteSlab = concreteTexture([sw / 2, sd / 2])
  return (
    <Placed id="parking" state={state} scenarioId={scenarioId}>
      {/* Pasillo de maniobra: hormigón gris medio, distinto de los cajones */}
      <Box p={[W / 2, 0.02, aisle / 2]} s={[W, 0.04, aisle]} color="#a7a49c" map={concreteAisle} castShadow={false} roughness={0.9} />
      {/* Cajones: hormigón gris claro */}
      {p.slots.map((s, i) => (
        <Box
          key={`slab${i}`}
          p={[(s.rect.x0 + s.rect.x1) / 2, 0.03, (s.rect.z0 + s.rect.z1) / 2]}
          s={[sw, 0.06, sd]}
          color="#cfccc4"
          map={concreteSlab}
          castShadow={false}
          roughness={0.85}
        />
      ))}

      {/* Cordón perimetral del conjunto */}
      <Box p={[0.04, 0.07, D / 2]} s={[0.08, 0.14, D]} color="#d8d3c7" castShadow={false} />
      <Box p={[W - 0.04, 0.07, D / 2]} s={[0.08, 0.14, D]} color="#d8d3c7" castShadow={false} />

      {/* Líneas de demarcación de cada cajón */}
      {p.slots.map((s, i) => {
        const cx = (s.rect.x0 + s.rect.x1) / 2
        const zMid = (s.rect.z0 + s.rect.z1) / 2
        const len = s.rect.z1 - s.rect.z0
        return (
          <group key={`sl${i}`}>
            <Box p={[s.rect.x0, 0.065, zMid]} s={[0.05, 0.02, len]} color="#f5f5f4" castShadow={false} />
            {i === p.slots.length - 1 && <Box p={[s.rect.x1, 0.065, zMid]} s={[0.05, 0.02, len]} color="#f5f5f4" castShadow={false} />}
            <Box p={[cx, 0.065, s.rect.z1 - 0.2]} s={[sw, 0.02, 0.05]} color="#f5f5f4" castShadow={false} />
            <group position={[cx, 0.02, zMid]}>
              <Car color={C.carPalette[i % C.carPalette.length]} len={4.4} wid={1.8} />
            </group>
          </group>
        )
      })}

      {/* Jardineras ornamentales detrás de la cubierta, fuera de la zona de maniobra */}
      {[W * 0.25, W * 0.75].map((bx, i) => (
        <group key={`bed${i}`} position={[bx, 0, D + 1.1]}>
          <Box p={[0, 0.2, 0]} s={[2.4, 0.4, 0.7]} color="#4b4a46" castShadow={false} />
          <Box p={[0, 0.41, 0]} s={[2.3, 0.03, 0.6]} color="#4b3b2b" castShadow={false} />
          {[-0.8, 0, 0.8].map((dx, k) => (
            <mesh key={k} position={[dx, 0.6 + (k % 2) * 0.1, 0]} castShadow={false}>
              <icosahedronGeometry args={[0.32, 0]} />
              <meshStandardMaterial color={k % 2 ? '#7a9b5a' : '#5f8a4a'} roughness={0.95} flatShading />
            </mesh>
          ))}
        </group>
      ))}

      {cov && (
        <>
          {/* Columnas metálicas negras mate detrás de los cajones (fuera de la maniobra y de las puertas) */}
          {columns.map((x, k) => (
            <Box key={`col${k}`} p={[x, clear / 2, rearZ]} s={[0.14, clear, 0.14]} color={structure} metalness={0.2} roughness={0.85} castShadow={false} />
          ))}
          {/* Viga trasera y canaleta: el agua baja hacia atrás y sale por las bajadas de las columnas */}
          <Box p={[W / 2, clear - 0.06, rearZ]} s={[W + 0.2, 0.12, 0.16]} color={structure} metalness={0.2} roughness={0.85} castShadow={false} />
          <Box p={[W / 2, clear - 0.12, D + 0.3]} s={[W + 0.2, 0.1, 0.16]} color={roofColor} metalness={0.5} roughness={0.5} castShadow={false} />
          {columns.map((x, k) => (
            <Box key={`bj${k}`} p={[x + 0.1, clear / 2 - 0.05, D + 0.3]} s={[0.06, clear - 0.2, 0.06]} color={roofColor} metalness={0.5} roughness={0.5} castShadow={false} />
          ))}
          {/* Cubierta metálica con pendiente: el borde frontal queda más alto que el trasero */}
          <Box
            p={[W / 2, clear + rise / 2 + 0.1, (aisle - 0.2 + D + 0.25) / 2]}
            s={[W + 0.4, roofT, D + 0.25 - (aisle - 0.2)]}
            rot={[slopeAngle, 0, 0]}
            color={roofColor}
            metalness={0.5}
            roughness={0.5}
          />
          {/* Estructura frontal sin columnas: la viga delantera apoya la cubierta sobre el pasillo */}
          <Box p={[W / 2, clear + rise - 0.06, aisle - 0.15]} s={[W + 0.2, 0.12, 0.16]} color={structure} metalness={0.2} roughness={0.85} castShadow={false} />
          {/* Banda de luz cálida integrada bajo la cubierta */}
          <GlowBox p={[W / 2, clear + rise - 0.12, aisle + sd / 2]} s={[W * 0.8, 0.03, 0.14]} color="#fff4d6" emissive="#ffd9a0" day={0.15} night={2.8} />
          <NightLight position={[W / 2, clear - 0.4, aisle + sd / 2]} peak={2.5} distance={9} />
        </>
      )}
    </Placed>
  )
}

/** Ficha del punto «i» de la bodega: los datos salen del mismo `Card` que usa la ficha de selección. */
function upperInfoCard(c: Card): InfoCardData {
  return {
    title: c.title,
    description: 'Segundo piso parcial para el dormitorio principal. Propuesta conceptual con dimensiones provisionales; la estructura requiere cálculo profesional y validación sísmica.',
    dimensions: c.rows,
    traits: (c.groups ?? []).flatMap((g) => g.rows),
    note: 'Valores de trabajo: no es un diseño de obra.',
  }
}

function toolShedInfoCard(c: Card): InfoCardData {
  return {
    title: c.title,
    description: 'Bodega de herramientas y mantenimiento. Propuesta conceptual con dimensiones provisionales. Sin almacenamiento de combustibles.',
    dimensions: c.rows,
    traits: (c.groups ?? []).flatMap((g) => g.rows),
    note: 'Valores de trabajo: no es un diseño de obra.',
  }
}

// ---------------------------------------------------------------------------
// Bodega de herramientas y mantenimiento (propuesta; dimensiones provisionales)
// Coordenadas locales: origen en la esquina trasera-izquierda, frente (puerta) en z = d.
// ---------------------------------------------------------------------------

const TOOL = {
  wall: '#d6d2ca',
  frame: '#2b2f33',
  steel: '#9aa3ab',
  louver: '#3b4148',
  slab: '#c9c6bf',
  pegboard: '#c8b48c',
  wood: '#8b6b4a',
  green: '#2e6b3d',
  red: '#b91c1c',
  orange: '#ea580c',
  bin: ['#1d4ed8', '#f59e0b', '#15803d', '#6b7280'],
}

/** Hoja de la puerta doble. `dir` indica hacia dónde abre (1 o -1, según el lado de la bisagra). */
function ToolDoorLeaf({ hingeX, z, y0, leafW, height, dir, open, onToggle }: { hingeX: number; z: number; y0: number; leafW: number; height: number; dir: 1 | -1; open: boolean; onToggle: () => void }) {
  const ref = useRef<THREE.Group>(null)
  // Abre hacia fuera (hacia +z): la bisagra izquierda gira en un sentido y la derecha en el contrario.
  const target = open ? -dir * (Math.PI / 2) * 0.92 : 0
  const motion = useMotionId()
  useFrame((_, dt) => {
    if (!ref.current) return
    ref.current.rotation.y += (target - ref.current.rotation.y) * Math.min(1, dt * 4)
    reportMotion(motion, 'puerta de la bodega', target - ref.current.rotation.y)
  })
  return (
    <group ref={ref} position={[hingeX, y0, z]} onClick={(e) => { e.stopPropagation(); onToggle() }}>
      <Box p={[(dir * leafW) / 2, height / 2, 0]} s={[leafW, height, 0.05]} color={TOOL.frame} metalness={0.3} roughness={0.5} castShadow={false} />
      {[0.25, 0.5, 0.75].map((f) => (
        <Box key={f} p={[(dir * leafW) / 2, height * f, 0.03]} s={[leafW - 0.12, 0.02, 0.01]} color="#4b5563" castShadow={false} />
      ))}
      <Box p={[dir * (leafW - 0.12), 1.0, 0.05]} s={[0.03, 0.2, 0.04]} color="#c9ccd0" metalness={0.8} roughness={0.3} castShadow={false} />
    </group>
  )
}

/** Un carro de tipo cortacésped: chasis, asiento, plataforma de corte y cuatro ruedas. */
function RideMower({ x, z }: { x: number; z: number }) {
  const wheel = (wx: number, wz: number, r: number) => (
    <mesh key={`${wx}-${wz}`} position={[x + wx, r, z + wz]} rotation={[0, 0, Math.PI / 2]} castShadow={false}>
      <cylinderGeometry args={[r, r, 0.12, 14]} />
      <meshStandardMaterial color="#111318" roughness={0.9} />
    </mesh>
  )
  return (
    <group>
      <Box p={[x, 0.42, z]} s={[0.9, 0.18, 1.6]} color={TOOL.green} roughness={0.6} />
      <Box p={[x, 0.7, z - 0.25]} s={[0.75, 0.22, 0.9]} color={TOOL.green} roughness={0.6} />
      <Box p={[x, 0.9, z - 0.4]} s={[0.36, 0.14, 0.38]} color="#111827" roughness={0.8} />
      <Box p={[x, 1.0, z + 0.2]} s={[0.04, 0.4, 0.04]} color="#111827" castShadow={false} />
      <Box p={[x, 0.12, z + 0.05]} s={[0.8, 0.12, 0.9]} color="#374151" metalness={0.4} roughness={0.5} />
      {wheel(-0.48, -0.5, 0.26)}
      {wheel(0.48, -0.5, 0.26)}
      {wheel(-0.4, 0.62, 0.16)}
      {wheel(0.4, 0.62, 0.16)}
    </group>
  )
}

/** Cortacésped de empuje con manillar y cuerpo de chapa. */
function PushMower({ x, z }: { x: number; z: number }) {
  return (
    <group>
      <Box p={[x, 0.14, z]} s={[0.5, 0.1, 0.55]} color={TOOL.red} roughness={0.5} />
      <Box p={[x, 0.6, z + 0.3]} s={[0.04, 1.0, 0.04]} color="#374151" castShadow={false} />
      <Box p={[x, 1.1, z + 0.3]} s={[0.5, 0.04, 0.04]} color="#374151" castShadow={false} />
      {[[-0.22, -0.22], [0.22, -0.22], [-0.22, 0.22], [0.22, 0.22]].map(([dx, dz], k) => (
        <mesh key={k} position={[x + dx, 0.09, z + dz]} rotation={[0, 0, Math.PI / 2]} castShadow={false}>
          <cylinderGeometry args={[0.09, 0.09, 0.05, 10]} />
          <meshStandardMaterial color="#111318" roughness={0.9} />
        </mesh>
      ))}
    </group>
  )
}

/** Interior de la bodega: estanterías, panel organizador, banco de trabajo, máquinas y mangueras. */
function ToolShedInterior({ H, w, d }: { H: number; w: number; d: number }) {
  const ringX = w - 0.2
  return (
    <group>
      {/* Estanterías del muro izquierdo, con cajas de almacenamiento y jardinería */}
      {[0.6, 1.2, 1.8].map((y) => (
        <Box key={`sh${y}`} p={[0.3, y, 1.25]} s={[0.5, 0.03, 1.7]} color={TOOL.steel} metalness={0.6} roughness={0.4} castShadow={false} />
      ))}
      {[0.4, 2.1].map((z) => (
        <Box key={`up${z}`} p={[0.25, 1.1, z]} s={[0.03, 2.2, 0.03]} color={TOOL.steel} metalness={0.6} roughness={0.4} castShadow={false} />
      ))}
      <Box p={[0.25, 0.72, 0.75]} s={[0.36, 0.22, 0.5]} color={TOOL.bin[0]} castShadow={false} />
      <Box p={[0.25, 0.72, 1.45]} s={[0.36, 0.22, 0.5]} color={TOOL.bin[1]} castShadow={false} />
      <Box p={[0.25, 1.32, 1.0]} s={[0.36, 0.25, 0.5]} color={TOOL.bin[2]} castShadow={false} />
      <Box p={[0.25, 1.92, 0.9]} s={[0.36, 0.2, 0.6]} color={TOOL.bin[3]} castShadow={false} />
      {/* Escalera de aluminio apoyada en el muro izquierdo */}
      <Box p={[0.12, 1.2, 2.55]} s={[0.04, 2.4, 0.04]} color="#c0c6cc" metalness={0.7} roughness={0.35} castShadow={false} />
      <Box p={[0.12, 1.2, 3.45]} s={[0.04, 2.4, 0.04]} color="#c0c6cc" metalness={0.7} roughness={0.35} castShadow={false} />
      {[0.4, 0.8, 1.2, 1.6, 2.0, 2.3].map((y) => (
        <Box key={`ld${y}`} p={[0.12, y, 3.0]} s={[0.04, 0.03, 0.9]} color="#c0c6cc" metalness={0.7} roughness={0.35} castShadow={false} />
      ))}
      {/* Panel organizador de herramientas (muro trasero) con herramientas colgadas */}
      <Box p={[4.5, 1.65, 0.07]} s={[2.4, 0.9, 0.03]} color={TOOL.pegboard} roughness={0.9} castShadow={false} />
      {[3.7, 4.2, 4.7, 5.2].map((x, k) => (
        <group key={`tool${x}`}>
          <Box p={[x, 1.6 + (k % 2) * 0.1, 0.2]} s={[0.025, 1.0 - (k % 2) * 0.2, 0.025]} color={TOOL.steel} castShadow={false} />
          <Box p={[x, 1.1 + (k % 2) * 0.1, 0.2]} s={[0.16, 0.03, 0.02]} color={TOOL.frame} castShadow={false} />
        </group>
      ))}
      {/* Banco de trabajo (muro trasero, lado derecho) */}
      <Box p={[4.5, 0.9, 0.35]} s={[2.4, 0.05, 0.6]} color={TOOL.wood} map={woodTexture([2, 1])} roughness={0.7} />
      {[3.4, 5.6].map((x) =>
        [0.15, 0.55].map((z) => <Box key={`bl${x}${z}`} p={[x, 0.43, z]} s={[0.05, 0.86, 0.05]} color={TOOL.frame} castShadow={false} />),
      )}
      <Box p={[4.5, 0.7, 0.6]} s={[1.6, 0.3, 0.02]} color="#6b5440" castShadow={false} />
      {/* Tractor cortacésped: centrado con la puerta, para salir sin maniobras */}
      <RideMower x={2.92} z={2.3} />
      {/* Cortacésped tradicional, hidrolavadora y desbrozadora contra el muro derecho */}
      <PushMower x={5.15} z={0.95} />
      <Box p={[4.85, 0.32, 2.7]} s={[0.45, 0.4, 0.5]} color={TOOL.orange} roughness={0.5} />
      <mesh position={[4.85, 0.04, 2.3]} rotation={[Math.PI / 2, 0, 0]} castShadow={false}>
        <torusGeometry args={[0.2, 0.02, 6, 18]} />
        <meshStandardMaterial color="#1f2937" roughness={0.8} />
      </mesh>
      <Box p={[ringX - 0.05, 0.62, 1.9]} s={[0.035, 1.2, 0.035]} color="#111827" castShadow={false} />
      <Box p={[ringX - 0.05, 0.1, 1.9]} s={[0.22, 0.16, 0.22]} color={TOOL.red} castShadow={false} />
      {/* Carretilla junto a la puerta */}
      <Box p={[4.95, 0.42, 3.45]} s={[0.6, 0.28, 0.8]} color="#4b5563" roughness={0.6} />
      <mesh position={[4.95, 0.18, 3.95]} rotation={[0, 0, Math.PI / 2]} castShadow={false}>
        <cylinderGeometry args={[0.18, 0.18, 0.08, 14]} />
        <meshStandardMaterial color="#111318" roughness={0.9} />
      </mesh>
      <Box p={[4.95, 0.45, 2.9]} s={[0.5, 0.03, 0.03]} color={TOOL.steel} castShadow={false} />
      {/* Mangueras enrolladas colgadas del muro derecho */}
      {[0.4, 3.2].map((z) => (
        <mesh key={`hose${z}`} position={[w - 0.12, 1.6, z]} rotation={[0, Math.PI / 2, 0]} castShadow={false}>
          <torusGeometry args={[0.22, 0.025, 6, 18]} />
          <meshStandardMaterial color={TOOL.orange} roughness={0.7} />
        </mesh>
      ))}
      {/* Balde con herramientas de jardinería */}
      <mesh position={[0.6, 0.25, 3.75]} castShadow={false}>
        <cylinderGeometry args={[0.16, 0.13, 0.5, 14]} />
        <meshStandardMaterial color="#374151" roughness={0.6} />
      </mesh>
      <Box p={[0.6, 0.72, 3.75]} s={[0.03, 0.6, 0.03]} color={TOOL.wood} castShadow={false} />
      <Box p={[0.6, 0.66, 3.75]} s={[0.16, 0.03, 0.03]} color={TOOL.steel} castShadow={false} />
      {/* Iluminación LED de cielo (circuito no prioritario) */}
      <ModeStrip p={[1.5, H - 0.3, d / 2]} s={[0.1, 0.04, d - 0.6]} color="#fff7e0" emissive="#fff3d0" base={2.2} mult={1} />
      <ModeStrip p={[4.5, H - 0.3, d / 2]} s={[0.1, 0.04, d - 0.6]} color="#fff7e0" emissive="#fff3d0" base={2.2} mult={1} />
      <ModeLight position={[w / 2, H - 0.45, d / 2]} color="#ffe9c4" peak={1.4} distance={7} mult={1} />
    </group>
  )
}

function ToolShed({ state, scenarioId, doorOpen, onToggleDoor }: { state: ProjectState; scenarioId: ScenarioId; doorOpen: boolean; onToggleDoor: () => void }) {
  const { w, d } = elementSize('toolShed', state.shared)
  const H = DIMENSIONS.toolShedHeight
  const rise = DIMENSIONS.toolShedFloorRise
  const dw = DIMENSIONS.toolShedDoorWidth
  const dh = DIMENSIONS.toolShedDoorHeight
  const T = 0.15
  const x0 = (w - dw) / 2
  const x1 = x0 + dw
  const wallH = H - rise
  const wallMid = rise + wallH / 2
  // Cubierta: pendiente de ~4° hacia el frente, con canaleta en el borde delantero.
  const slope = Math.atan(0.35 / (d + 0.6))
  const concrete = concreteTexture([w / 3, d / 3])
  const studs = [0, 1, 2, 3, 4, 5, 6].map((k) => k * (w / 6))
  const sideStuds = [0, 1, 2, 3, 4].map((k) => k * (d / 4))
  return (
    <Placed id="toolShed" state={state} scenarioId={scenarioId}>
      {/* Losa de hormigón elevada y delantal de acceso del tractor */}
      <Box p={[w / 2, rise / 2, d / 2]} s={[w, rise, d]} color={TOOL.slab} map={concrete} roughness={0.9} />
      <Box p={[w / 2, rise / 2, d + 0.5]} s={[dw + 1.2, rise, 1.0]} color={TOOL.slab} map={concrete} roughness={0.9} />
      {/* Rejilla de canaleta frente a la puerta: recoge el agua que escurre del frente */}
      <Box p={[w / 2, rise + 0.01, d + 0.95]} s={[dw + 0.9, 0.02, 0.22]} color="#3f4650" metalness={0.6} roughness={0.5} castShadow={false} />
      {/* Muros de panel sobre estructura Metalcon */}
      <Box p={[w / 2, wallMid, T / 2]} s={[w, wallH, T]} color={TOOL.wall} roughness={0.85} />
      <Box p={[T / 2, wallMid, d / 2]} s={[T, wallH, d]} color={TOOL.wall} roughness={0.85} />
      <Box p={[w - T / 2, wallMid, d / 2]} s={[T, wallH, d]} color={TOOL.wall} roughness={0.85} />
      <Box p={[x0 / 2, wallMid, d - T / 2]} s={[x0, wallH, T]} color={TOOL.wall} roughness={0.85} />
      <Box p={[(x1 + w) / 2, wallMid, d - T / 2]} s={[w - x1, wallH, T]} color={TOOL.wall} roughness={0.85} />
      <Box p={[w / 2, (rise + dh + H) / 2, d - T / 2]} s={[dw, H - rise - dh, T]} color={TOOL.wall} roughness={0.85} />
      {/* Montantes Metalcon vistos desde el exterior */}
      {studs.map((x) => (
        <Box key={`bs${x}`} p={[x, wallMid, -0.05]} s={[0.06, wallH, 0.04]} color={TOOL.steel} metalness={0.5} roughness={0.4} castShadow={false} />
      ))}
      {sideStuds.map((z) => (
        <group key={`ss${z}`}>
          <Box p={[-0.05, wallMid, z]} s={[0.04, wallH, 0.06]} color={TOOL.steel} metalness={0.5} roughness={0.4} castShadow={false} />
          <Box p={[w + 0.05, wallMid, z]} s={[0.04, wallH, 0.06]} color={TOOL.steel} metalness={0.5} roughness={0.4} castShadow={false} />
        </group>
      ))}
      {[x0, x1].map((x) => (
        <Box key={`fs${x}`} p={[x, wallMid, d + 0.05]} s={[0.06, wallH, 0.04]} color={TOOL.steel} metalness={0.5} roughness={0.4} castShadow={false} />
      ))}
      {/* Rejillas de ventilación natural: cara posterior y muro lateral derecho */}
      {[H - 0.5, H - 0.4, H - 0.3].map((y) => (
        <Box key={`vb${y}`} p={[w / 2, y, -0.02]} s={[w - 0.9, 0.035, 0.03]} color={TOOL.louver} castShadow={false} />
      ))}
      {[H - 0.5, H - 0.4, H - 0.3].map((y) => (
        <Box key={`vs${y}`} p={[w + 0.02, y, d / 2]} s={[0.03, 0.035, d - 0.9]} color={TOOL.louver} castShadow={false} />
      ))}
      {/* Cubierta metálica antracita con pendiente y canaleta frontal */}
      <Box
        p={[w / 2, H - 0.02, d / 2]}
        s={[w + 0.6, 0.12, d + 0.6]}
        rot={[slope, 0, 0]}
        color={TOOL.frame}
        metalness={0.35}
        roughness={0.5}
      />
      <Box p={[w / 2, H - 0.22, d + 0.32]} s={[w + 0.6, 0.1, 0.12]} color="#374151" metalness={0.5} roughness={0.5} />
      {/* Puerta doble, 2,40 m libres */}
      <ToolDoorLeaf hingeX={x0} z={d - T / 2 + 0.02} y0={rise} leafW={dw / 2} height={dh} dir={1} open={doorOpen} onToggle={onToggleDoor} />
      <ToolDoorLeaf hingeX={x1} z={d - T / 2 + 0.02} y0={rise} leafW={dw / 2} height={dh} dir={-1} open={doorOpen} onToggle={onToggleDoor} />
      {/* Luminaria exterior con sensor de movimiento, sobre la puerta */}
      <ModeStrip p={[w / 2, dh + rise + 0.12, d + 0.14]} s={[0.5, 0.05, 0.12]} color="#fff3d6" emissive="#ffe9b8" base={2.6} mult={1} />
      <Box p={[w / 2 + 0.45, dh + rise + 0.2, d + 0.04]} s={[0.08, 0.08, 0.06]} color="#111318" castShadow={false} />
      <ModeLight position={[w / 2, dh + rise, d + 1.2]} color="#ffe3b0" peak={0.7} distance={5} mult={1} />
      {doorOpen && <ToolShedInterior H={H} w={w} d={d} />}
    </Placed>
  )
}

function TechRoom({ state, scenarioId }: { state: ProjectState; scenarioId: ScenarioId }) {
  const { w, d } = elementSize('techRoom', state.shared)
  return (
    <Placed id="techRoom" state={state} scenarioId={scenarioId}>
      <Box p={[w / 2, 1.2, d / 2]} s={[w, 2.4, d]} color="#e5e7eb" />
      <Box p={[w / 2, 2.45, d / 2]} s={[w + 0.2, 0.1, d + 0.2]} color={C.roof} metalness={0.15} roughness={0.6} />
      <Box p={[w / 2, 0.95, 0.02]} s={[0.9, 1.9, 0.04]} color="#9a6b3f" map={woodTexture([1, 1])} castShadow={false} />
      {[0.5, 1.2].map((y) => (
        <Box key={y} p={[w - 0.02, y + 0.9, d / 2]} s={[0.04, 0.2, d * 0.5]} color="#6b7280" castShadow={false} />
      ))}
    </Placed>
  )
}

function SolarGround({ state, scenarioId }: { state: ProjectState; scenarioId: ScenarioId }) {
  const solar = computeSolar(state.shared)
  if (solar.host !== 'solarGround') return null
  const { w, d } = elementSize('solarGround', state.shared)
  const tilt = (state.shared.solar.tilt * Math.PI) / 180
  return (
    <Placed id="solarGround" state={state} scenarioId={scenarioId}>
      <Box p={[w / 2, 0.3, d / 2]} s={[w * 0.9, 0.04, d * 0.9]} color="#71717a" castShadow={false} />
      {solar.panels.map((pn, i) => (
        <group key={i} position={[pn.x, solar.baseHeight, pn.z]} rotation={[tilt, 0, 0]}>
          <mesh castShadow>
            <boxGeometry args={[1.134, 0.05, 2.278]} />
            <meshStandardMaterial color="#1d3557" metalness={0.5} roughness={0.2} />
          </mesh>
        </group>
      ))}
    </Placed>
  )
}

// ---------------------------------------------------------------------------
// Entorno: terreno, cierre, vegetación, luces
// ---------------------------------------------------------------------------

// ---------------------------------------------------------------------------
// Paisajismo (V2): árboles con corteza, follaje en instancias y variación por ejemplar
// ---------------------------------------------------------------------------

/** Masa de hojas compartida: icosaedro con deformación fija (no se crea por árbol). */
let clumpGeo: THREE.BufferGeometry | null = null
function clumpGeometry() {
  if (clumpGeo) return clumpGeo
  // Esfera indexada: las normales se suavizan y no quedan facetas visibles.
  const g = new THREE.SphereGeometry(1, 12, 9)
  const pos = g.attributes.position as THREE.BufferAttribute
  const r = seeded(7)
  const v = new THREE.Vector3()
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i)
    v.multiplyScalar(0.8 + 0.35 * r())
    v.y *= 0.8
    pos.setXYZ(i, v.x, v.y, v.z)
  }
  g.computeVertexNormals()
  clumpGeo = g
  return g
}

let foliageMat: THREE.MeshStandardMaterial | null = null
function sharedFoliageMaterial() {
  if (!foliageMat) foliageMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.85 })
  return foliageMat
}

let flowerGeo: THREE.BufferGeometry | null = null
function flowerGeometry() {
  if (!flowerGeo) flowerGeo = new THREE.SphereGeometry(1, 6, 4)
  return flowerGeo
}
const flowerMats = new Map<string, THREE.MeshStandardMaterial>()
function flowerMaterial(color: string) {
  let m = flowerMats.get(color)
  if (!m) {
    m = new THREE.MeshStandardMaterial({ color, roughness: 0.6 })
    flowerMats.set(color, m)
  }
  return m
}

const barkMats = new Map<string, THREE.MeshStandardMaterial>()
function barkMaterial(trunk: string) {
  let m = barkMats.get(trunk)
  if (!m) {
    m = new THREE.MeshStandardMaterial({ map: barkTexture([1, 2]), color: trunk, roughness: 0.95 })
    barkMats.set(trunk, m)
  }
  return m
}

interface Clump {
  pos: THREE.Vector3
  rot: THREE.Euler
  size: number
  rank: number
  tone: number
  light: number
}

/** Geometría de un árbol: tamaño, rotación y copa propios de cada ejemplar. */
function buildTree(sp: VegSpecies, seed: number, count: number) {
  const R = seeded(seed * 7919 + hashText(sp.id))
  const h = sp.heightModel * (0.92 + 0.16 * R())
  const r = sp.crownAdult * (0.9 + 0.2 * R())
  const pivot = h * 0.5
  const crownY = h * 0.78
  const clumps: Clump[] = Array.from({ length: count }, () => {
    const phi = Math.acos(2 * R() - 1)
    const th = R() * Math.PI * 2
    const rho = 0.3 + 0.7 * Math.cbrt(R())
    const dx = Math.sin(phi) * Math.cos(th)
    const dy = Math.cos(phi)
    const dz = Math.sin(phi) * Math.sin(th)
    return {
      pos: new THREE.Vector3(dx * r * rho, crownY + dy * r * 0.85 * rho - pivot, dz * r * rho),
      rot: new THREE.Euler(R() * Math.PI, R() * Math.PI, R() * Math.PI),
      size: r * (0.26 + 0.14 * R()),
      rank: R(),
      tone: R(),
      light: (R() - 0.5) * 0.08,
    }
  })
  const branches = [0, 1, 2, 3, 4].map((k) => ({
    a: seed * 1.7 + k * 1.26 + R(),
    t: 0.5 + 0.12 * R() + k * 0.05,
    len: r * (0.5 + 0.12 * R()),
    y: h * (0.4 + k * 0.08),
  }))
  return { h, r, pivot, rot: R() * Math.PI * 2, clumps, branches }
}

/** Árbol ornamental: tronco con corteza, ramas, copa en instancias y floración solo en su estación. */
function OrnamentalTree({ species, x, z, seed, protagonist, season, quality }: { species: Species; x: number; z: number; seed: number; protagonist?: boolean; season: Season; quality: Quality }) {
  const sp = SPECIES[species]
  const count = QUALITY_CLUSTERS[quality]
  const tree = useMemo(() => buildTree(sp, seed, count), [sp, seed, count])
  const bark = barkMaterial(sp.trunk)
  const windRef = useRef<THREE.Group>(null)
  const foliageRef = useRef<THREE.InstancedMesh>(null)
  const flowerRef = useRef<THREE.InstancedMesh>(null)
  const flowering = isFlowering(sp, season)
  const leaves = leafFactor(sp, season)
  const flowerCount = Math.ceil(count / 3)

  // Colores y visibilidad por estación. Las caducas muestran menos hojas en invierno.
  useLayoutEffect(() => {
    const m = foliageRef.current
    if (!m) return
    const [c1, c2] = sp.foliage[season]
    const a = new THREE.Color(c1)
    const b = new THREE.Color(c2)
    const mat = new THREE.Matrix4()
    const col = new THREE.Color()
    const q = new THREE.Quaternion()
    tree.clumps.forEach((c, i) => {
      const s = c.rank < leaves ? c.size : 0
      q.setFromEuler(c.rot)
      mat.compose(c.pos, q, new THREE.Vector3(s, s, s))
      m.setMatrixAt(i, mat)
      col.copy(a).lerp(b, c.tone).offsetHSL(0, 0, c.light)
      m.setColorAt(i, col)
    })
    m.instanceMatrix.needsUpdate = true
    if (m.instanceColor) m.instanceColor.needsUpdate = true
    const f = flowerRef.current
    if (f && sp.flowerColor) {
      tree.clumps.slice(0, flowerCount).forEach((c, i) => {
        const s = c.size * 0.22
        mat.compose(c.pos.clone().multiplyScalar(1.12), new THREE.Quaternion(), new THREE.Vector3(s, s, s))
        f.setMatrixAt(i, mat)
      })
      f.instanceMatrix.needsUpdate = true
    }
  }, [tree, season, leaves, sp, flowerCount])

  const wind = QUALITY_WIND[quality]
  const worldPos = useMemo(() => new THREE.Vector3(), [])
  useFrame((state) => {
    const g = windRef.current
    if (g) {
      const t = state.clock.elapsedTime
      g.rotation.z = wind ? Math.sin(t * 0.9 + seed) * 0.012 : 0
      g.rotation.x = wind ? Math.cos(t * 0.7 + seed * 1.3) * 0.008 : 0
    }
    // LOD por distancia: a más de 110 m se dibuja la mitad de las masas de follaje.
    const m = foliageRef.current
    if (m && g) {
      g.getWorldPosition(worldPos)
      const full = tree.clumps.length
      const d = state.camera.position.distanceTo(worldPos)
      m.count = d > 110 ? Math.ceil(full / 2) : full
    }
  })

  return (
    <group position={[x, 0, z]} rotation={[0, tree.rot, 0]}>
      <mesh position={[0, tree.h * 0.3, 0]} castShadow material={bark}>
        <cylinderGeometry args={[0.05, 0.15, tree.h * 0.6, 10, 3]} />
      </mesh>
      {tree.branches.map((b, k) => (
        <group key={`br${k}`} position={[0, b.y, 0]} rotation={[0, b.a, b.t]}>
          <mesh position={[0, b.len / 2, 0]} castShadow material={bark}>
            <cylinderGeometry args={[0.02, 0.05, b.len, 6]} />
          </mesh>
        </group>
      ))}
      <group ref={windRef} position={[0, tree.pivot, 0]}>
        <instancedMesh ref={foliageRef} args={[clumpGeometry(), sharedFoliageMaterial(), tree.clumps.length]} castShadow />
        {sp.flowerColor && (
          <instancedMesh ref={flowerRef} args={[flowerGeometry(), flowerMaterial(sp.flowerColor), flowerCount]} visible={flowering} />
        )}
      </group>
      {protagonist && <NightLight position={[0.6, 0.5, 0.3]} peak={1.6} distance={9} color="#ffe2b0" />}
    </group>
  )
}

/** Jardinera ornamental: cuerpo de hormigón, gravilla decorativa y plantas puntuales según la estación. */
function LandscapePlanter({ p, season }: { p: PlannedPlanter; season: Season }) {
  const w = p.x1 - p.x0
  const d = p.z1 - p.z0
  const cx = (p.x0 + p.x1) / 2
  const cz = (p.z0 + p.z1) / 2
  const gravel = gravelTexture([1, 1])
  const plants = p.plants.flatMap((kind, ki) => {
    const n = kind === 'romero' ? 2 : kind === 'gramineas' ? 5 : 6
    return Array.from({ length: n }, (_, i) => ({ kind, x: p.x0 + 0.3 + ((i + 0.5) * (w - 0.6)) / n, z: cz + (ki % 2 ? 0.12 : -0.12) }))
  })
  const gram = VEG_SPECIES.gramineas
  const rom = VEG_SPECIES.romero
  return (
    <group>
      <Box p={[cx, 0.22, cz]} s={[w, 0.44, d]} color="#6b6a64" roughness={0.9} castShadow={false} />
      <Box p={[cx, 0.455, cz]} s={[w - 0.08, 0.03, d - 0.08]} color="#d8d2c4" map={gravel} castShadow={false} />
      {plants.map((q, i) =>
        q.kind === 'gramineas' ? (
          <mesh key={`pl${i}`} position={[q.x, 0.7, q.z]} castShadow={false}>
            <coneGeometry args={[0.07, 0.5, 5]} />
            <meshStandardMaterial color={gram.foliage[season][1]} roughness={0.95} />
          </mesh>
        ) : (
          <mesh key={`pl${i}`} position={[q.x, 0.7, q.z]} scale={[1, 0.8, 1]} castShadow={false}>
            <sphereGeometry args={[0.32, 12, 9]} />
            <meshStandardMaterial color={rom.foliage[season][0]} roughness={0.95} />
          </mesh>
        ),
      )}
    </group>
  )
}

/** Paisajismo de la distribución V2: solo la propuesta de cada terreno. */
function Landscape({ scenarioId, season, quality }: { scenarioId: ScenarioId; season: Season; quality: Quality }) {
  const plan = LANDSCAPE_PLAN[scenarioId]
  return (
    <group>
      {plan.trees.map((t, i) => (
        <OrnamentalTree key={`lt${i}`} species={t.species} x={t.x} z={t.z} seed={i + 1} protagonist={t.protagonist} season={season} quality={quality} />
      ))}
      {plan.planters.map((p, i) => (
        <LandscapePlanter key={`lp${i}`} p={p} season={season} />
      ))}
    </group>
  )
}

function Terrain({ state, scenarioId, onSelect, link, season, quality, vehicleDoorOpen, onToggleVehicleDoor, showInfo = true }: { state: ProjectState; scenarioId: ScenarioId; onSelect: (s: Selectable | null) => void; link: FocusLink; season: Season; quality: Quality; vehicleDoorOpen: boolean; onToggleVehicleDoor: () => void; showInfo?: boolean }) {
  const sc = state.scenarios[scenarioId]
  const access = computeAccess(state.shared, sc)
  const fence = computeFence(sc)
  const trees = computeTrees(state.shared, sc)
  const services = computeServices(state.shared, sc)
  const future = futureZone(state.shared, sc)
  const { width: W, depth: D } = sc
  const fenceH = state.shared.fence.height
  const lightCount = Math.max(2, Math.ceil(fence.perimeter / Math.max(5, state.shared.fence.lightSpacing)))
  const cameras = Math.max(0, state.shared.fence.cameras)
  const lawnMap = lawnTexture([W / 8, D / 8])
  const gravelMap = gravelTexture([1, 1])
  const pavingMap = pavingTexture([1, 1])
  // V2: paisajismo propio por terreno. V1 conserva la vegetación original como referencia.
  const legacyVegetation = state.distribution !== 'V2'
  const hedge = legacyVegetation && state.shared.vegetation.hedge
  const lawnRef = useRef<THREE.MeshStandardMaterial>(null)
  useTint(lawnRef, '#ffffff', '#7b9a6c')
  const pedestrian = access.paths.find((pth) => pth.id === 'peatonal')
  const walkway = pedestrian?.centerline ? walkwayFixtures(pedestrian.centerline) : null

  return (
    <group>
      {/* Pasto */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[W / 2, 0, D / 2]} receiveShadow>
        <planeGeometry args={[W, D]} />
        <meshStandardMaterial ref={lawnRef} map={lawnMap} color="#ffffff" roughness={1} />
      </mesh>

      {/* Entorno de calle (representación conceptual): calzada frente al terreno, zona de aproximación
          vehicular entre la calle y el portón, y superficie peatonal frente a la puerta.
          No se asume una vereda real en el futuro terreno. */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[W / 2, 0.012, -7]} receiveShadow>
        <planeGeometry args={[W + 40, 14]} />
        <meshStandardMaterial color="#4b5058" roughness={0.95} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[W / 2, 0.014, -0.3]} receiveShadow>
        <planeGeometry args={[W + 40, 0.12]} />
        <meshStandardMaterial color="#cfcac0" roughness={0.8} />
      </mesh>
      {fence.gates
        .filter((g) => g.kind === 'vehicle')
        .map((g, i) => (
          <mesh key={`apr${i}`} rotation={[-Math.PI / 2, 0, 0]} position={[(g.x0 + g.x1) / 2, 0.022, -3]} receiveShadow>
            <planeGeometry args={[g.x1 - g.x0 + 5, 6]} />
            <meshStandardMaterial map={pavingMap} color="#cfc9bd" roughness={0.9} />
          </mesh>
        ))}
      {fence.gates
        .filter((g) => g.kind === 'pedestrian')
        .map((g, i) => {
          const x0 = g.x0 - 0.9
          const x1 = g.x1 + 0.9
          return (
            <mesh key={`pvd${i}`} rotation={[-Math.PI / 2, 0, 0]} position={[(x0 + x1) / 2, 0.026, -0.8]} receiveShadow>
              <planeGeometry args={[x1 - x0, 1.6]} />
              <meshStandardMaterial map={pavingMap} color="#e7e2d6" roughness={0.9} />
            </mesh>
          )
        })}

      {/* Zona de ampliación futura (referencia) */}
      {future && (
        <group ref={focusRef(link, 'future')} onClick={pickHandler(onSelect, 'future')}>
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[(future.x0 + future.x1) / 2, 0.02, (future.z0 + future.z1) / 2]}>
            <planeGeometry args={[rectW(future), rectD(future)]} />
            <meshStandardMaterial color="#f59e0b" transparent opacity={0.18} roughness={1} />
          </mesh>
        </group>
      )}

      {/* Acceso vehicular y caminos peatonales */}
      <group ref={focusRef(link, 'paths')} onClick={pickHandler(onSelect, 'paths')}>
        {access.apron.map((r, i) => (
          <Box key={`ap${i}`} p={[rectCenter(r).x, 0.02, rectCenter(r).z]} s={[rectW(r), 0.04, rectD(r)]} color="#b9b5ab" castShadow={false} receiveShadow />
        ))}
        {access.driveway.map((r, i) => (
          <Box key={`dw${i}`} p={[rectCenter(r).x, 0.02, rectCenter(r).z]} s={[rectW(r), 0.04, rectD(r)]} color="#c9b28a" map={gravelMap} castShadow={false} receiveShadow />
        ))}
        {/* Bordes de hormigón del acceso vehicular, en ambos lados de la gravilla */}
        {access.driveway.flatMap((r, i) => {
          const c = rectCenter(r)
          const w = rectW(r)
          const d = rectD(r)
          const edge = 0.14
          const along = d >= w
          const offs = along ? [r.x0 - edge / 2, r.x1 + edge / 2] : [r.z0 - edge / 2, r.z1 + edge / 2]
          return offs.map((o, k) =>
            along ? (
              <Box key={`dwe${i}-${k}`} p={[o, 0.07, c.z]} s={[edge, 0.14, d + edge]} color="#d6d3cb" map={pavingMap} castShadow={false} receiveShadow />
            ) : (
              <Box key={`dwe${i}-${k}`} p={[c.x, 0.07, o]} s={[w + edge, 0.14, edge]} color="#d6d3cb" map={pavingMap} castShadow={false} receiveShadow />
            ),
          )
        })}
        {access.paths.map((pth) =>
          pth.id === 'peatonal' && state.distribution === 'V2' ? (
            <ConcretePath key="peatonal" rects={pth.rects} />
          ) : (
            <group key={pth.id}>
              {pth.rects.map((r, i) => (
                <Box key={`${pth.id}${i}`} p={[rectCenter(r).x, 0.03, rectCenter(r).z]} s={[rectW(r), 0.05, rectD(r)]} color="#e7e2d6" map={pavingMap} castShadow={false} receiveShadow />
              ))}
            </group>
          ),
        )}
        {/* V2: senderos secundarios de gravilla estabilizada (bodega, recinto técnico y piscina) */}
        {state.distribution === 'V2' &&
          circulationFor(state, scenarioId).secondary.map((pth) => (
            <group key={pth.id}>
              {pth.rects.map((r, i) => (
                <Box key={`${pth.id}${i}`} p={[rectCenter(r).x, 0.03, rectCenter(r).z]} s={[rectW(r), 0.05, rectD(r)]} color="#c9b28a" map={gravelMap} castShadow={false} receiveShadow />
              ))}
            </group>
          ))}
      </group>

      {/* Cierre perimetral de panderetas prefabricadas de hormigón, con sus accesos */}
      {fence.segments.map((sg, i) => (
        <PrecastRun key={`fs${i}`} a={sg.a} b={sg.b} height={fenceH} />
      ))}
      {fence.gates.map((g, i) =>
        g.kind === 'vehicle' ? (
          <VehicleGateAssembly key={`gate${i}`} x0={g.x0} x1={g.x1} height={fenceH} />
        ) : (
          <PedestrianGateAssembly key={`gate${i}`} x0={g.x0} x1={g.x1} height={fenceH} />
        ),
      )}

      {/* Cámaras de seguridad sobre postes */}
      {Array.from({ length: cameras }, (_, i) => {
        const t = (i + 1) / (cameras + 1)
        const x = fence.frontLength > 0 ? t * W : W / 2
        return (
          <group key={`cam${i}`} position={[x, 0, 0.6]}>
            <Box p={[0, 2.3, 0]} s={[0.08, 2.3, 0.08]} color={C.fence} castShadow={false} />
            <Box p={[0.15, 2.55, 0.1]} s={[0.25, 0.18, 0.18]} color="#111827" castShadow={false} />
            <GlowSphere p={[0.28, 2.55, 0.1]} r={0.03} color="#ef4444" emissive="#ef4444" day={0.6} night={2} />
          </group>
        )
      })}

      {/* Paisajismo propio de la distribución V2 */}
      {!legacyVegetation && <Landscape scenarioId={scenarioId} season={season} quality={quality} />}
      <VehicleFence state={state} scenarioId={scenarioId} doorOpen={vehicleDoorOpen} onToggleDoor={onToggleVehicleDoor} showInfo={showInfo} />

      {/* Árboles de distintos tamaños (solo V1, referencia histórica) */}
      {legacyVegetation && trees.map((t, i) => (
        <group key={`tree${i}`} position={[t.x, 0, t.z]} scale={t.s}>
          <mesh position={[0, 1, 0]} castShadow>
            <cylinderGeometry args={[0.12, 0.18, 2, 8]} />
            <meshStandardMaterial color="#5b4636" roughness={0.9} />
          </mesh>
          <mesh position={[0, 2.6, 0]} castShadow>
            <icosahedronGeometry args={[1.2, 1]} />
            <meshStandardMaterial color={i % 3 === 0 ? '#3f6b2e' : i % 3 === 1 ? '#4d7c3a' : '#355e2a'} roughness={0.9} flatShading />
          </mesh>
          <mesh position={[0.55, 3.4, 0.3]} castShadow>
            <icosahedronGeometry args={[0.8, 1]} />
            <meshStandardMaterial color={i % 2 ? '#4d7c3a' : '#3f6b2e'} roughness={0.9} flatShading />
          </mesh>
        </group>
      ))}

      {/* Cerco vivo: arbustos a lo largo del perímetro, hacia adentro del cierre */}
      {hedge &&
        fence.segments.flatMap((s2, si) => {
          const len = Math.hypot(s2.b.x - s2.a.x, s2.b.z - s2.a.z)
          const n = Math.max(2, Math.floor(len / 1.4))
          const isBack = s2.kind === 'side' && s2.a.z === D && s2.b.z === D
          const isVertical = s2.a.x === s2.b.x
          return Array.from({ length: n }, (_, k) => {
            const t = (k + 0.5) / n
            const x = s2.a.x + (s2.b.x - s2.a.x) * t
            const z = s2.a.z + (s2.b.z - s2.a.z) * t
            let px = x
            let pz = z
            if (s2.kind === 'front') pz = z + 0.9
            else if (isBack) pz = D - 0.9
            else if (isVertical) px = s2.a.x === 0 ? 0.9 : W - 0.9
            return (
              <mesh key={`hd${si}-${k}`} position={[px, 0.5, pz]} castShadow>
                <sphereGeometry args={[0.42 + ((k * 7 + si * 3) % 5) * 0.06, 8, 6]} />
                <meshStandardMaterial color="#6f9a3e" roughness={0.95} />
              </mesh>
            )
          })
        })}

      {/* Servicios básicos */}
      {FEATURES.waterWell && (
        <mesh position={[services.well.x, 0.5, services.well.z]} castShadow>
          <cylinderGeometry args={[0.7, 0.7, 1, 16]} />
          <meshStandardMaterial color="#38bdf8" />
        </mesh>
      )}
      <Box p={[services.septic.x, 0.06, services.septic.z]} s={[2.4, 0.12, 1.6]} color="#8b6b3e" castShadow={false} />

      {/* Vegetación decorativa baja junto al acceso peatonal, sin cruzar el sendero */}
      {legacyVegetation && [-1.7, 1.7].map((dx, i) => (
        <group key={`pgv${i}`} position={[sc.pedestrianGateX + dx, 0, 1.6]}>
          <Box p={[0, 0.25, 0]} s={[1.1, 0.5, 0.6]} color="#4b4a46" castShadow={false} />
          <Box p={[0, 0.51, 0]} s={[1.0, 0.03, 0.5]} color="#4b3b2b" castShadow={false} />
          {[-0.3, 0.3].map((z, k) => (
            <mesh key={k} position={[0, 0.75 + k * 0.05, z]} castShadow={false}>
              <icosahedronGeometry args={[0.3, 0]} />
              <meshStandardMaterial color={k ? '#7a9b5a' : '#5f8a4a'} roughness={0.95} flatShading />
            </mesh>
          ))}
        </group>
      ))}

      {/* Balizas peatonales: 60 cm, alternadas a ambos lados del sendero, separación de 2,5 a 3 m.
          Emisión solo de noche; una fuente puntual compartida cada cuatro balizas, no una por baliza. */}
      {(walkway?.fixtures ?? []).map((f, i) => (
        <group key={`bol${i}`} position={[f.x, 0, f.z]}>
          <Box p={[0, BALIZA_HEIGHT / 2, 0]} s={[0.07, BALIZA_HEIGHT, 0.07]} color="#2b2f33" castShadow={false} />
          <GlowBox p={[0, BALIZA_HEIGHT + 0.02, 0]} s={[0.12, 0.04, 0.12]} color="#2b2f33" emissive="#ffc27a" day={0} night={1.8} />
          {i % 4 === 0 && <NightLight position={[0, 0.5, 0]} peak={1.2} distance={5} color="#ffc27a" />}
        </group>
      ))}

      {/* Luminarias perimetrales discretas; una de cada tres ilumina el suelo cercano */}
      {Array.from({ length: lightCount }, (_, i) => {
        const perim = 2 * (W + D)
        let s = (i / lightCount) * perim
        let x = 0
        let z = 0
        if (s < W) {
          x = s
          z = 0.5
        } else if ((s -= W) < D) {
          x = W - 0.5
          z = s
        } else if ((s -= D) < W) {
          x = W - s
          z = D - 0.5
        } else {
          s -= W
          x = 0.5
          z = D - s
        }
        return (
          <group key={`pl${i}`} position={[x, 0, z]}>
            <GlowSphere p={[0, 2.6, 0]} r={0.16} color="#fff7d6" emissive="#fff1b8" day={0.4} night={3} />
            {i % 3 === 0 && <NightLight position={[0, 2.5, 0]} peak={5} distance={12} color="#ffe8b0" />}
          </group>
        )
      })}

      <ContactShadows position={[0, 0.01, 0]} opacity={0.3} scale={Math.max(W, D) * 1.2} blur={2.4} far={20} />
    </group>
  )
}

// ---------------------------------------------------------------------------
// Cámaras preestablecidas
// ---------------------------------------------------------------------------

type V3 = [number, number, number]

/**
 * El plano usa x hacia el este y z hacia el norte, lo que en Three.js daría una imagen en espejo.
 * La escena se dibuja dentro de un grupo con escala z = -1, y las cámaras se convierten con el mismo criterio.
 */
const toWorldCam = (v: V3): V3 => [v[0], v[1], -v[2]]

function presetCamera(preset: CameraPreset, state: ProjectState, scenarioId: ScenarioId): { pos: V3; target: V3; up?: V3 } | null {
  const sc = state.scenarios[scenarioId]
  const hp = sc.layout.house
  const pool = sc.layout.pool
  const q = sc.layout.quincho
  const dist = Math.max(sc.width, sc.depth)
  switch (preset) {
    case 'complex': {
      // Encuadre inicial: todo el conjunto construido de la distribución activa, desde el lado de la calle.
      // La distancia depende de la extensión del conjunto, para que un terreno de 100 m no quede minúsculo.
      const rs = ['house', 'pool', 'quincho', 'parking', 'toolShed'].flatMap((id) => worldFootprint(id as ElementId, state.shared, sc))
      const x0 = Math.min(...rs.map((r) => r.x0))
      const x1 = Math.max(...rs.map((r) => r.x1))
      const z0 = Math.min(...rs.map((r) => r.z0))
      const z1 = Math.max(...rs.map((r) => r.z1))
      const cx = (x0 + x1) / 2
      const cz = (z0 + z1) / 2
      const k = Math.max(Math.max(x1 - x0, z1 - z0), 30) * 1.2
      return { pos: [cx - 0.5 * k, 0.72 * k, cz - 0.95 * k], target: [cx, 0.8, cz] }
    }
    case 'aerial':
      return { pos: [sc.width / 2, dist * 0.75, sc.depth / 2 - dist * 0.72], target: [sc.width / 2, 0, sc.depth / 2] }
    case 'facade':
      return { pos: [hp.x + 9, 4.5, hp.z - 17], target: [hp.x, 1.6, hp.z] }
    case 'frontGarden':
      // Jardín delantero (V2): nivel humano dentro del terreno, por encima del cierre frontal.
      return { pos: [44, 2.0, 11], target: [28, 1.4, 31] }
    case 'techScreen': {
      // Recinto técnico (V2): desde la calle y el acceso peatonal, con el cerramiento y la jardinera visibles.
      const t = techScreenGeometry(state, scenarioId).screen
      const cx = (t.x0 + t.x1) / 2
      return { pos: [cx + 6, 2.6, t.z0 - 9], target: [cx, 1.2, (t.z0 + t.z1) / 2] }
    }
    case 'circulation':
      // Senderos (V2): vista cenital oblicua del frente y de la red de caminos.
      return { pos: [sc.width / 2, 58, 24], target: [sc.width / 2, 0, 30] }
    case 'access':
      return { pos: [sc.vehicleGateX + 6, 2.2, -4], target: [sc.vehicleGateX, 1.2, 22] }
    case 'parking': {
      // Primer plano del estacionamiento desde la calle: espacios techados y abiertos, con la cubierta visible.
      // Desde la calle, al costado del conjunto (válido para cualquier orientación del estacionamiento).
      const pk = sc.layout.parking
      // Conjunto longitudinal (girado): vista lateral desde el pasillo de maniobra, que queda del lado de la piscina/casa.
      // A (rot 90) tiene el pasillo al este; B (rot 270), al oeste.
      if (pk.rot !== 0) {
        const side = pk.rot === 90 ? 1 : -1
        return { pos: [pk.x + side * 13, 2.8, pk.z], target: [pk.x, 1.0, pk.z] }
      }
      return { pos: [pk.x + 6, 3.2, pk.z - 16], target: [pk.x, 1.0, pk.z + 1] }
    }
    case 'entrance': {
      // Primer plano del acceso principal: puerta, aplique, pasillo peatonal y portón peatonal.
      const h = computeHouse(state.shared.house)
      const ex = hp.x - h.w / 2 + h.entrance.x
      const ez = hp.z - h.d / 2
      return { pos: [ex + 3, 2.2, ez - 6], target: [ex, 1.5, ez + 0.5] }
    }
    case 'gate': {
      // Acceso vehicular desde la calle: portón corredizo, pilares iluminados y cierre de hormigón a ambos lados.
      const gx = sc.vehicleGateX
      return { pos: [gx + 1, 3.4, -13], target: [gx, 1.0, 0] }
    }
    case 'gateInside':
      // Acceso vehicular desde el interior del terreno, mirando hacia la calle.
      return { pos: [sc.vehicleGateX + 1, 1.7, 11], target: [sc.vehicleGateX, 1.2, 0.5] }
    case 'poolWater':
      // Agua de la piscina desde la terraza, casi a ras de superficie: fondo, escalones y reflejos a la vista.
      return { pos: [pool.x - 2.6, 1.1, pool.z + 3.4], target: [pool.x + 0.8, -0.2, pool.z - 0.2] }
    case 'pool':
      return { pos: [pool.x - 3, 4.5, pool.z + 12], target: [pool.x, 0.4, pool.z] }
    case 'poolLounge': {
      // Terraza de descanso: desde el lado exterior de la ampliación, con la piscina y el mobiliario a la vista.
      const lz = loungeZone(state, scenarioId)
      if (!lz) return null
      const e = lz.ext
      const cx = (e.x0 + e.x1) / 2
      const cz = (e.z0 + e.z1) / 2
      const outX = lz.side === 'este' ? 1 : 0
      const outZ = lz.side === 'norte' ? 1 : 0
      return { pos: [cx + outX * 8 - (lz.side === 'norte' ? 5 : 0), 4.2, cz + outZ * 8], target: [cx - outX * 1.5, 0.4, cz - outZ * 1.5] }
    }
    case 'poolNight':
      // Nocturna: desde la esquina de la terraza, con el agua iluminada en primer plano
      return { pos: [pool.x - 7, 3.2, pool.z + 8], target: [pool.x + 1, 0.2, pool.z] }
    case 'water': {
      const wsl = sc.layout.waterStorage
      return { pos: [wsl.x - 3, 3.2, wsl.z + 11], target: [wsl.x, 1.2, wsl.z] }
    }
    case 'orchard':
    case 'orchardTop':
    case 'orchardHuman': {
      // Huerto (solo V2): la posición sale del plano del huerto de cada terreno.
      if (state.distribution !== 'V2') return null
      const f = ORCHARD_PLAN[scenarioId].frame
      const w = f.x1 - f.x0
      const d = f.z1 - f.z0
      const cx = (f.x0 + f.x1) / 2
      const cz = (f.z0 + f.z1) / 2
      const dist = Math.max(w, d)
      if (preset === 'orchard') return { pos: [cx - 0.35 * w, 0.55 * dist + 6, f.z0 - 0.5 * dist], target: [cx, 1, cz] }
      if (preset === 'orchardTop') return { pos: [cx, dist * 1.3 + 4, cz + 0.01], target: [cx, 0, cz], up: [0, 0, 1] }
      // Nivel humano en el eje del sendero central, mirando hacia el fondo del huerto.
      const mid = Math.floor(ORCHARD_PLAN[scenarioId].cols.length / 2)
      const xc = (ORCHARD_PLAN[scenarioId].cols[mid - 1] + ORCHARD_PLAN[scenarioId].cols[mid]) / 2
      return { pos: [xc, 1.65, f.z0 - 4], target: [xc, 1.5, cz + 2] }
    }
    case 'botanical': {
      const bp = BOTANICAL_PLANTER[sc.id]
      return { pos: [(bp.x0 + bp.x1) / 2 - 2.8, 1.8, (bp.z0 + bp.z1) / 2 + 4], target: [(bp.x0 + bp.x1) / 2, 0.8, (bp.z0 + bp.z1) / 2] }
    }
    case 'quincho':
      return { pos: [q.x + 2, 5, q.z + 11], target: [q.x, 1.2, q.z] }
    case 'quinchoPool': {
      // Desde la piscina, mirando al frente abierto del quincho (coordenadas locales: x = 0 es el frente)
      const qs = quinchoSize(state.shared.quincho.area)
      const ox = q.x - qs.w / 2
      const oz = q.z - qs.d / 2
      return { pos: [ox - 4.5, 2.1, oz + 2.5], target: [ox + 3, 1.3, oz + 2.5] }
    }
    case 'toolShed':
    case 'toolShedInside': {
      // Frente de la bodega según su orientación: la puerta mira hacia el área verde de acceso del tractor.
      const ts = sc.layout.toolShed
      const th = (-ts.rot * Math.PI) / 180
      const fx = Math.sin(th)
      const fz = Math.cos(th)
      if (preset === 'toolShedInside') return { pos: [ts.x + fx * 5.5, 1.6, ts.z + fz * 5.5], target: [ts.x - fx * 0.5, 1.1, ts.z - fz * 0.5] }
      return { pos: [ts.x + fx * 12 - fz * 3, 2.8, ts.z + fz * 12 + fx * 3], target: [ts.x, 1.3, ts.z] }
    }
    case 'upperExterior':
    case 'upperTop':
    case 'bedroom':
    case 'bath':
    case 'wic':
    case 'terrace': {
      // Segundo piso: coordenadas locales de la vivienda, convertidas al plano del terreno.
      const h = computeHouse(state.shared.house)
      const u = computeUpperFloor(state.shared.house)
      const F = state.shared.house.wallHeight + DIMENSIONS.upperFloorSlab
      const L = (x: number, z: number, y: number): V3 => {
        const w = toWorld({ x, z }, hp, h.w, h.d)
        return [w.x, y, w.z]
      }
      const fp = u.footprint
      const cx = (fp.x0 + fp.x1) / 2
      const cz = (fp.z0 + fp.z1) / 2
      const bzC = fp.z0 + 1.25 + (fp.z1 - fp.z0 - 1.25) / 2
      switch (preset) {
        case 'upperExterior':
          // Desde el jardín posterior, del lado de la terraza y la piscina.
          return { pos: L(fp.x1 + 10, fp.z1 + 12, F + 5), target: L(cx, cz, F + 1.5) }
        case 'upperTop': {
          const c = L(cx, cz, 0)
          return { pos: [c[0], 30, c[2] + 0.01], target: [c[0], 0, c[2]], up: [0, 0, 1] }
        }
        case 'bedroom':
          return { pos: L(fp.x1 - 0.4, fp.z0 + 1.6, F + 1.5), target: L(fp.x0 + 4.1, bzC, F + 0.7) }
        case 'bath':
          return { pos: L(fp.x0 + 2.95, fp.z0 + 0.35, F + 1.5), target: L(fp.x0 + 0.5, fp.z0 + 2.3, F + 0.9) }
        case 'wic':
          return { pos: L(fp.x0 + 2.9, fp.z0 + 5.9, F + 1.5), target: L(fp.x0 + 0.6, fp.z0 + 3.6, F + 1.0) }
        case 'terrace':
          return { pos: L(fp.x0 + 2.6, fp.z1 + 0.4, F + 1.6), target: L(fp.x0 + 6.5, fp.z1 + 2.0, F + 0.9) }
      }
      return null
    }
    case 'quinchoInside': {
      // Interior: desde la esquina abierta hacia la parrilla y el mesón
      const qs = quinchoSize(state.shared.quincho.area)
      const ox = q.x - qs.w / 2
      const oz = q.z - qs.d / 2
      return { pos: [ox + 0.5, 1.5, oz + 4.6], target: [ox + 5.5, 1.0, oz + 1.8] }
    }
    case 'rear':
      return { pos: [hp.x - 8, 7, hp.z + 26], target: [hp.x, 1.5, hp.z] }
    case 'top':
      // Cenital de todo el terreno, con el norte del plano hacia arriba de la pantalla.
      return { pos: [sc.width / 2, dist * 1.05, sc.depth / 2 + 0.01], target: [sc.width / 2, 0, sc.depth / 2], up: [0, 0, 1] }
    case 'housetop':
      // Cenital centrada en la vivienda (vista interior).
      return { pos: [hp.x, 40, hp.z + 0.01], target: [hp.x, 0, hp.z], up: [0, 0, 1] }
    case 'center':
      return { pos: [hp.x + 12, 14, hp.z - 24], target: [hp.x, 1, hp.z] }
    case 'human':
      // Nivel humano: ojos a 1,65 m, desde el acceso vehicular hacia la vivienda. Sin personaje.
      return { pos: [sc.vehicleGateX + 3, 1.65, 8], target: [hp.x, 1.65, hp.z] }
    case 'free':
      return null
  }
}

/** Controles de órbita (drei) tal como los usa la escena. */
interface OrbitLike {
  target: THREE.Vector3
  update: () => void
  enableDamping: boolean
}

/** Cámara de un preset en coordenadas del mundo (null si el preset no tiene posición fija, p. ej. «libre»). */
function presetWorldPose(preset: CameraPreset, state: ProjectState, scenarioId: ScenarioId): CameraPose | null {
  const cam = presetCamera(preset, state, scenarioId)
  if (!cam) return null
  return { pos: toWorldCam(cam.pos), target: toWorldCam(cam.target), up: cam.up ? toWorldCam(cam.up) : [0, 1, 0] }
}

/** Cámara que se obtiene al colocar el preset con los controles de órbita (límites de ángulo y distancia). */
function expectedPresetPose(preset: CameraPreset, state: ProjectState, scenarioId: ScenarioId): CameraPose | null {
  const pose = presetWorldPose(preset, state, scenarioId)
  const sc = state.scenarios[scenarioId]
  return pose ? constrainToOrbit(pose, orbitLimits(Math.max(sc.width, sc.depth))) : null
}

/**
 * Coloca la cámara de forma inmediata y exacta. Se anula antes la inercia de OrbitControls: con el
 * amortiguamiento activo, un giro pendiente del usuario seguiría moviendo la cámara después de colocarla.
 */
function placeCamera(camera: THREE.Camera, controls: OrbitLike, pose: CameraPose) {
  const damping = controls.enableDamping
  controls.enableDamping = false
  controls.update()
  camera.position.set(...pose.pos)
  camera.up.set(...pose.up)
  controls.target.set(...pose.target)
  controls.update()
  controls.enableDamping = damping
  if (camera instanceof THREE.PerspectiveCamera) camera.updateProjectionMatrix()
}

/** Última cámara de cada terreno y última orden aplicada: viven fuera del componente (ver cameraCommand.ts). */
const savedCameras = cameraMemory.saved

function CameraRig({ state, scenarioId, preset, nonce }: { state: ProjectState; scenarioId: ScenarioId; preset: CameraPreset; nonce: number }) {
  const camera = useThree((s) => s.camera)
  const controls = useThree((s) => s.controls) as unknown as OrbitLike | null
  useEffect(() => {
    // Una orden nueva coloca siempre la cámara del preset (también al volver de 2D y en el PDF); la misma
    // orden (cambio solo de terreno o escena montada de nuevo) restaura la cámara guardada del terreno.
    // Sin controles todavía (primer render tras montar) se espera: la orden no se consume.
    const incoming: CameraCommand = { preset, nonce }
    const action = decideCamera(cameraMemory.lastApplied, incoming, Boolean(controls), Boolean(savedCameras[scenarioId]))
    if (action === 'wait' || !controls) return
    cameraMemory.lastApplied = incoming
    if (action === 'restore') placeCamera(camera, controls, savedCameras[scenarioId]!)
    else {
      const pose = presetWorldPose(preset, state, scenarioId)
      if (pose) placeCamera(camera, controls, pose)
    }
    // Guarda la cámara del terreno que se abandona (también al desmontar la escena).
    return () => {
      savedCameras[scenarioId] = {
        pos: camera.position.toArray() as V3,
        target: controls.target.toArray() as V3,
        up: camera.up.toArray() as V3,
      }
    }
    // Solo se reaplica al cambiar de preset, al pulsarlo de nuevo, al cambiar de terreno o al montar los controles.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [preset, nonce, scenarioId, camera, controls])
  return null
}

/**
 * Sincronización con la exportación PDF (ver AGENTS.md, «Arquitectura de captura del PDF»).
 * Cada cuadro, mientras haya una solicitud activa con el mismo id que recibió esta escena en sus props, compara
 * el estado aplicado y dibujado (terreno, distribución, cámara, piso, cubierta, día/noche, lluvia, capas,
 * estación, calidad, cotas, puntos «i», animaciones) con lo solicitado. Confirma solo tras varios cuadros
 * seguidos correctos. La captura vuelve a verificar en el mismo instante en que lee el lienzo.
 */
function CaptureSync({ token, visual, measures, state, scenarioId }: { token: string | null; visual: VisualState; measures: Measure[]; state: ProjectState; scenarioId: ScenarioId }) {
  const gl = useThree((s) => s.gl)
  const scene = useThree((s) => s.scene)
  const camera = useThree((s) => s.camera)
  const controls = useThree((s) => s.controls) as unknown as OrbitLike | null
  const invalidate = useThree((s) => s.invalidate)
  const level = useNightLevel()
  const settled = useRef(0)
  // Props del último render confirmado por React (el bucle de cuadros y la captura leen esto, no el estado de la app).
  const live = useRef({ token, visual, measures, state, scenarioId })
  useLayoutEffect(() => {
    live.current = { token, visual, measures, state, scenarioId }
    settled.current = 0
    if (token) invalidate()
  })

  const inspect = (): SceneReport => {
    const l = live.current
    const root = gl.domElement.parentElement?.parentElement ?? gl.domElement
    const target = controls ? (controls.target.toArray() as V3) : ([Number.NaN, Number.NaN, Number.NaN] as V3)
    return {
      requestId: l.token ?? '',
      kind: '3d',
      state: l.visual,
      camera: {
        expected: l.visual.preset ? expectedPresetPose(l.visual.preset as CameraPreset, l.state, l.scenarioId) : null,
        effective: { pos: camera.position.toArray() as V3, target, up: camera.up.toArray() as V3 },
        forward: camera.getWorldDirection(new THREE.Vector3()).toArray() as V3,
      },
      nightLevel: level.current,
      busy: busyMotions(),
      measureLabels: root.querySelectorAll('[data-capture="cota"]').length,
      measuresExpected: l.measures.length,
      infoPoints: root.querySelectorAll('[data-capture="info"]').length,
      framesSettled: settled.current,
    }
  }

  useFrame(() => {
    const ch = captureBridge.channel
    const cur = ch.current
    if (!cur || cur.id !== live.current.token) {
      settled.current = 0
      return
    }
    const report = inspect()
    const problems = readinessProblems(cur.expected, cur.id, report)
    ch.progress(cur.id, problems)
    settled.current = problems.length ? 0 : settled.current + 1
    if (settled.current >= SETTLED_FRAMES) ch.confirm({ ...report, framesSettled: settled.current })
    // Con renderizado bajo demanda, la escena sigue dibujando mientras la solicitud no esté confirmada.
    else invalidate()
  })

  useEffect(() => {
    captureBridge.camera = {
      get: () => ({ pos: camera.position.toArray(), target: controls ? controls.target.toArray() : [0, 0, 0], up: camera.up.toArray() }),
      set: (s) => {
        if (controls) placeCamera(camera, controls, { pos: s.pos as V3, target: s.target as V3, up: s.up as V3 })
        invalidate()
      },
    }
    captureBridge.grab = (scale: number, requestId: string) => {
      // Solo se captura la solicitud que esta escena tiene aplicada.
      if (live.current.token !== requestId) return null
      const prev = gl.getPixelRatio()
      gl.setPixelRatio(scale)
      gl.render(scene, camera)
      const width = gl.domElement.width
      const height = gl.domElement.height
      const url = gl.domElement.toDataURL('image/jpeg', 0.9)
      const report = inspect()
      // Cotas: se descartan las que quedan detrás de la cámara, fuera del cuadro o demasiado lejos para una vista
      // cercana (en un primer plano, la cota de un lindero a 50 m aparecería flotando en el horizonte).
      const reach = controls ? camera.position.distanceTo(controls.target) : 50
      const maxDist = Math.max(25, reach * 3)
      const labels: LabelPx[] = []
      let dropped = 0
      const pc = camera as THREE.PerspectiveCamera
      for (const m of live.current.measures) {
        const off = labelOffsetPlan(m.side)
        const world = new THREE.Vector3(...toWorldCam([(m.a.x + m.b.x) / 2 + off.x, 0.9, (m.a.z + m.b.z) / 2 + off.z]))
        const inView = world.clone().applyMatrix4(camera.matrixWorldInverse)
        const ndc = world.clone().project(camera)
        if (inView.z > -(pc.near ?? 0.1) || world.distanceTo(camera.position) > maxDist || Math.abs(ndc.x) > 1 || Math.abs(ndc.y) > 1) {
          dropped++
          continue
        }
        labels.push({ text: m.text, x: ((ndc.x + 1) / 2) * width, y: ((1 - ndc.y) / 2) * height })
      }
      gl.setPixelRatio(prev)
      gl.render(scene, camera)
      return { url, width, height, labels, dropped, report: { ...report, framesSettled: settled.current } }
    }
    return () => {
      captureBridge.grab = null
      captureBridge.camera = null
    }
    // inspect lee refs; se registra de nuevo solo si cambian el renderizador, la cámara o los controles.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gl, scene, camera, controls, invalidate])
  return null
}

// ---------------------------------------------------------------------------
// Escena
// ---------------------------------------------------------------------------

export function Scene({ state, scenarioId, view, night, preset, nonce, measures, showMeasures, showInfo, onSelect, poolDoorOpen, onTogglePoolDoor, toolDoorOpen, onToggleToolDoor, floorView = 'all', hideRoof = false, season = 'verano', quality = 'medio', vehicleDoorOpen = false, onToggleVehicleDoor = () => {}, loungeRecline = [0, 0, 0, 0], umbrellaOpen = [true, true], onToggleRecline = () => {}, onToggleUmbrella = () => {}, quinchoMode, selected, focusNonce, onRestore, rain, rainLevel = 'none', rainStage, rainLayer, rainFlow, drainageImproved, captureToken = null, exporting = false, captureMeta, orchardGrowth = 'adultos', showIrrigation = false }: Props) {
  const [link] = useState<FocusLink>(createFocusLink)
  const sc = state.scenarios[scenarioId]
  const fenceCardData = useMemo(() => fenceInfoCard(computeFenceInfo(state, scenarioId)), [state, scenarioId])
  const toolShedCardData = useMemo(() => toolShedInfoCard(computePropertyInfo(state, scenarioId).cards.toolShed), [state, scenarioId])
  const waterCardData = useMemo(() => cardInfo(waterStorageCard(state, scenarioId), 'Reserva potable de 5.000 L y estanque de lluvia. Propuesta conceptual con dimensiones provisionales; sin cálculo hidráulico.'), [state, scenarioId])
  const techCardData = useMemo(() => cardInfo(techScreenCard(state, scenarioId), 'Cerramiento de servicio que oculta los equipos de agua desde el acceso y la vivienda. Dimensiones provisionales; el estanque no se modifica.'), [state, scenarioId])
  const upperCardData = useMemo(() => upperInfoCard(computePropertyInfo(state, scenarioId).cards.upperFloor), [state, scenarioId])
  // Punto informativo del segundo piso: frente del volumen superior, a la altura del piso alto.
  const upperInfoPos = useMemo<[number, number, number]>(() => {
    const hh = computeHouse(state.shared.house)
    const uf = computeUpperFloor(state.shared.house).footprint
    const w = toWorld({ x: uf.x0 + 5.5, z: uf.z0 - 1.0 }, sc.layout.house, hh.w, hh.d)
    return [w.x, state.shared.house.wallHeight + DIMENSIONS.upperFloorSlab + 1.5, w.z]
  }, [state, sc])
  // Ancla del punto informativo del cierre: centro del tramo frontal más largo, desde el interior del terreno.
  const fenceAnchor = useMemo<[number, number, number]>(() => {
    const segs = computeFence(sc).segments
    const front = segs.filter((s) => s.kind === 'front')
    const pool = front.length ? front : segs
    const best = pool.reduce((a, b) => (Math.hypot(b.b.x - b.a.x, b.b.z - b.a.z) > Math.hypot(a.b.x - a.a.x, a.b.z - a.a.z) ? b : a))
    return [(best.a.x + best.b.x) / 2, 1.3, 1.4]
  }, [sc])
  const bg = night ? '#0b1020' : '#dfe8ee'
  const ids = visibleElements(state.shared)
  const target = useMemo<V3>(() => [sc.width / 2, 0.8, sc.depth / 2], [sc.width, sc.depth])
  // Nivel día/noche compartido: se anima dentro del Canvas sin reconstruir la escena.
  const [level] = useState<NightLevel>(() => ({ current: night ? 1 : 0 }))
  const sceneView = view === '3d' || view === 'interior'
  // Límites de los controles de órbita: los mismos que usa la verificación de cámara de la exportación.
  const orbit = orbitLimits(Math.max(sc.width, sc.depth))
  // Estado visual que esta escena tiene aplicado (lo compara CaptureSync con la solicitud de la exportación).
  const visual: VisualState = {
    scenarioId,
    distribution: state.distribution,
    view: '3d',
    preset,
    floorView,
    hideRoof,
    night,
    rainLevel,
    rainDepth: captureMeta?.rainDepth ?? 0,
    rainImproved: drainageImproved,
    rainLayer,
    rainFlow,
    rainStage: captureMeta?.rainStage ?? rainStage,
    season,
    quality,
    showMeasures,
    showInfo,
    quinchoMode,
    umbrellaOpen,
    orchardGrowth,
    irrigation: showIrrigation,
  }

  return (
    <Canvas
      shadows
      camera={{ fov: 45, near: 0.1, far: 2000 }}
      gl={{ antialias: true, preserveDrawingBuffer: true }}
      frameloop={exporting ? EXPORT_FRAMELOOP : 'always'}
      style={{ background: bg }}
      onPointerMissed={() => onSelect(null)}
    >
      <NightLevelContext.Provider value={level}>
        <NightAnimator night={night} level={level} />
        <group scale={[1, 1, -1]} onDoubleClick={(e) => { e.stopPropagation(); link.focusHit?.(e as unknown as FocusHit) }}>
          <SunAndMoon width={sc.width} depth={sc.depth} />
          {sceneView && (
            <WhenNight night={false}>
              <Sky sunPosition={[100, 40, 60]} />
            </WhenNight>
          )}
          {sceneView && <NightSky />}

          <Terrain state={state} scenarioId={scenarioId} onSelect={onSelect} link={link} season={season} quality={quality} vehicleDoorOpen={vehicleDoorOpen} onToggleVehicleDoor={onToggleVehicleDoor} showInfo={showInfo && sceneView} />
          <Orchard state={state} scenarioId={scenarioId} season={season} quality={quality} growth={orchardGrowth} showIrrigation={showIrrigation} showInfo={showInfo && sceneView} onSelect={onSelect} link={link} />
          <group ref={focusRef(link, 'house')} onClick={pickHandler(onSelect, 'house')}>
            <House state={state} scenarioId={scenarioId} view={view} floor={floorView} hideRoof={hideRoof || UPPER_INTERIOR_PRESETS.has(preset)} onSelect={onSelect} />
          </group>
          {ids.includes('pool') && (
            <group ref={focusRef(link, 'pool')} onClick={pickHandler(onSelect, 'pool')}>
              <Pool state={state} scenarioId={scenarioId} doorOpen={poolDoorOpen} onToggleDoor={onTogglePoolDoor} lounge={{ recline: loungeRecline, umbrellaOpen, onToggleRecline, onToggleUmbrella }} quality={quality} rainLevel={rainLevel} sunDir={[sc.width * 0.5, sc.width * 0.9, -sc.depth * 0.3]} />
            </group>
          )}
          {ids.includes('quincho') && (
            <group ref={focusRef(link, 'quincho')} onClick={pickHandler(onSelect, 'quincho')}>
              <Quincho state={state} scenarioId={scenarioId} mode={quinchoMode} />
            </group>
          )}
          {ids.includes('parking') && (
            <group ref={focusRef(link, 'parking')} onClick={pickHandler(onSelect, 'parking')}>
              <Parking state={state} scenarioId={scenarioId} />
            </group>
          )}
          {ids.includes('techRoom') && (
            <group ref={focusRef(link, 'techRoom')} onClick={pickHandler(onSelect, 'techRoom')}>
              <TechRoom state={state} scenarioId={scenarioId} />
            </group>
          )}
          {ids.includes('solarGround') && (
            <group ref={focusRef(link, 'solarGround')} onClick={pickHandler(onSelect, 'solarGround')}>
              <SolarGround state={state} scenarioId={scenarioId} />
            </group>
          )}
          {ids.includes('toolShed') && (
            <group ref={focusRef(link, 'toolShed')} onClick={pickHandler(onSelect, 'toolShed')}>
              <ToolShed state={state} scenarioId={scenarioId} doorOpen={toolDoorOpen || preset === 'toolShedInside'} onToggleDoor={onToggleToolDoor} />
            </group>
          )}
          {ids.includes('waterStorage') && (
            <group ref={focusRef(link, 'waterStorage')} onClick={pickHandler(onSelect, 'waterStorage')}>
              <WaterStorage state={state} scenarioId={scenarioId} />
            </group>
          )}
          {state.distribution === 'V2' && ids.includes('waterStorage') && (
            <group ref={focusRef(link, 'techScreen')} onClick={pickHandler(onSelect, 'techScreen')}>
              <TechScreen state={state} scenarioId={scenarioId} season={season} />
            </group>
          )}
          {state.distribution === 'V2' && (
            <>
              <BotanicalCorner scenarioId={scenarioId} />
            </>
          )}
          {/* Las etiquetas HTML de cota (drei) pueden perderse en la carrera de desmontaje del ciclo 3D → 2D → 3D de la
              exportación: se vuelven a montar al entrar y al salir del modo exportación. */}
          {showMeasures && <Measures key={exporting ? 'cotas-exportacion' : 'cotas'} measures={measures} />}
          {/* Drenaje: elementos propuestos (solo con mejoras) y simulación de lluvia (aparte del día y la noche) */}
          {drainageImproved && <DrainageElements state={state} scenarioId={scenarioId} />}
          {rain && <RainSheet sim={rain} stage={rainStage} layer={rainLayer} />}
          {rain && rainFlow && <FlowArrows sim={rain} />}
          {drainageImproved && showInfo && sceneView &&
            drainageInfoPoints(state, scenarioId).map((pt, i) => <InfoPoint key={`dr${i}`} position={pt.position} card={pt.card} />)}
          {showInfo && sceneView && <InfoPoint position={fenceAnchor} card={fenceCardData} />}
          {showInfo && sceneView && ids.includes('waterStorage') && (
            <InfoPoint position={[sc.layout.waterStorage.x, 3.1, sc.layout.waterStorage.z + 3]} card={waterCardData} />
          )}
          {showInfo && sceneView && state.distribution === 'V2' && ids.includes('waterStorage') && (
            <InfoPoint position={[(techScreenGeometry(state, scenarioId).screen.x0 + techScreenGeometry(state, scenarioId).screen.x1) / 2, 2.8, techScreenGeometry(state, scenarioId).screen.z1 + 2.2]} card={techCardData} />
          )}
          {showInfo && sceneView && state.distribution === 'V2' && (
            <>
              <InfoPoint position={[(BOTANICAL_PLANTER[scenarioId].x0 + BOTANICAL_PLANTER[scenarioId].x1) / 2, 1.5, BOTANICAL_PLANTER[scenarioId].z1 + 1.0]} card={cardInfo(botanicalCard(state, scenarioId), 'Jardinera elevada 3 × 2 m con dos monsteras, una alocasia y un árbol de jade. Propuesta provisional.')} />
              {botanicalPlants(scenarioId).map((pl, i) => (
                <InfoPoint key={`bp${i}`} position={[pl.x, 1.5, pl.z]} card={botanicalInfoCard(pl.kind)} />
              ))}
            </>
          )}
          {showInfo && sceneView && floorView !== 'ground' && computeUpperFloor(state.shared.house).enabled && (
            <InfoPoint position={upperInfoPos} card={upperCardData} />
          )}
          {showInfo && sceneView && ids.includes('toolShed') && (
            <InfoPoint position={[sc.layout.toolShed.x + Math.sin((-sc.layout.toolShed.rot * Math.PI) / 180) * 3.2, 1.5, sc.layout.toolShed.z + Math.cos((-sc.layout.toolShed.rot * Math.PI) / 180) * 3.2]} card={toolShedCardData} />
          )}
      {/* Puntos informativos del estacionamiento: acceso, cajones, área de maniobras y cubierta */}
      {showInfo &&
        sceneView &&
        (() => {
          const cards = parkingDetailCards(state, scenarioId)
          const at: [number, number, number][] = [
            [cards.anchors[0].x, 1.2, cards.anchors[0].z],
            [cards.anchors[1].x, 1.2, cards.anchors[1].z],
            [cards.anchors[2].x, 1.2, cards.anchors[2].z],
            [cards.anchors[3].x, DIMENSIONS.carportClearance + 0.5, cards.anchors[3].z],
          ]
          const data = [cards.access, cards.parking, cards.maneuver, cards.roof]
          return data.map((c, i) => <InfoPoint key={`pk${i}`} position={at[i]} card={c} />)
        })()}
      {/* Punto informativo del quincho, junto a su frente sur (lateral abierto) */}
      {showInfo && sceneView && (() => {
        const qs = quinchoSize(state.shared.quincho.area)
        const ox = sc.layout.quincho.x - qs.w / 2
        const oz = sc.layout.quincho.z - qs.d / 2
        return <InfoPoint position={[ox + qs.w / 2, 1.5, oz - 0.6]} card={quinchoInfoCard(state.shared)} />
      })()}
      {/* Punto informativo «Paisajismo», junto al árbol protagonista (V2) */}
      {showInfo && sceneView && state.distribution === 'V2' && (() => {
        const pr = LANDSCAPE_PLAN[scenarioId].trees.find((t) => t.protagonist)
        if (!pr) return null
        return <InfoPoint position={[pr.x, SPECIES[pr.species].heightModel + 1.4, pr.z]} card={landscapeInfoCard(state, scenarioId)} />
      })()}
        </group>

        <CameraRig state={state} scenarioId={scenarioId} preset={preset} nonce={nonce} />
        <CaptureSync token={captureToken} visual={visual} measures={showMeasures ? measures : []} state={state} scenarioId={scenarioId} />
        <OrbitControls
          makeDefault
          target={toWorldCam(target)}
          minPolarAngle={orbit.minPolar}
          maxPolarAngle={orbit.maxPolar}
          minDistance={orbit.minDistance}
          maxDistance={orbit.maxDistance}
          enableDamping
          dampingFactor={0.08}
        />
        <CameraNavigator link={link} selected={selected} focusNonce={focusNonce} onSelect={onSelect} onRestore={onRestore} locked={exporting} />
      </NightLevelContext.Provider>
    </Canvas>
  )
}
