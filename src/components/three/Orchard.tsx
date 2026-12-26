// Huerto de árboles frutales (propuesta provisional, solo V2): árboles con estructura propia por especie,
// hojas, frutos y flores en instancias, alcorques con cobertura orgánica, senderos de gravilla y riego por goteo.
// Las dimensiones salen de src/logic/orchard.ts; aquí solo se representan.

import { useLayoutEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import type { ProjectState, ScenarioId } from '../../types'
import type { Selectable } from '../../logic/info'
import {
  EMITTER_OFFSET,
  GROWTH_FACTORS,
  ORCHARD_PLAN,
  ORCHARD_SPECIES,
  fruitVisibility,
  flowerVisibility,
  leafVisibility,
  orchardCard,
  orchardTrees,
  treeDims,
  type FruitShape,
  type Growth,
  type LeafShape,
  type OrchardSpecies,
  type Pipe,
  type Pt,
} from '../../logic/orchard'
import { QUALITY_WIND, type Quality, type Season } from '../../logic/vegetation'
import type { FocusLink } from './CameraNavigator'
import { InfoPoint, type InfoCardData } from './InfoPoint'
import { barkTexture, gravelTexture } from './textures'
import { hashText, seeded } from './random'

type V3 = [number, number, number]

/** Hojas sueltas sobre los racimos de follaje, por calidad. Los racimos dan la masa de la copa; las hojas, su forma. */
const LEAVES_BY_QUALITY: Record<Quality, number> = { bajo: 40, medio: 90, alto: 150 }
/** Racimos de follaje por calidad: más racimos y más pequeños dan una copa menos geométrica. */
const CLUSTERS_BY_QUALITY: Record<Quality, number> = { bajo: 20, medio: 34, alto: 56 }
const LEAF_SIZE: Record<LeafShape, number> = { elíptica: 0.2, lanceolada: 0.24, ovada: 0.22, lobulada: 0.36, estrecha: 0.17 }
const FRUITS_ADULT = 22
const FLOWERS_ADULT = 60
/** Diámetro del alcorque (cobertura orgánica) alrededor del tronco, en metros. */
const ALCORQUE_R = 0.9
const PIPE_HEIGHT = 0.08
const PIPE_RADIUS: Record<Pipe['kind'], number> = { principal: 0.035, secundaria: 0.025, lateral: 0.014 }
const PIPE_COLOR: Record<Pipe['kind'], string> = { principal: '#1d4e89', secundaria: '#2a6fb0', lateral: '#3b8ed0' }

// ---------------------------------------------------------------------------
// Geometrías y materiales compartidos
// ---------------------------------------------------------------------------

/** Cilindro unitario (radio 1, altura 1, centrado): cada segmento se escala desde aquí. */
let unitCylinderGeo: THREE.CylinderGeometry | null = null
function unitCylinder() {
  if (!unitCylinderGeo) unitCylinderGeo = new THREE.CylinderGeometry(1, 1, 1, 8, 1)
  return unitCylinderGeo
}

/** Racimo de follaje: esfera con deformación fija (no se crea por árbol). */
let blobGeo: THREE.BufferGeometry | null = null
function blobGeometry() {
  if (blobGeo) return blobGeo
  const g = new THREE.SphereGeometry(1, 12, 9)
  const pos = g.attributes.position as THREE.BufferAttribute
  const r = seeded(7)
  const v = new THREE.Vector3()
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i)
    v.multiplyScalar(0.82 + 0.3 * r())
    pos.setXYZ(i, v.x, v.y, v.z)
  }
  g.computeVertexNormals()
  blobGeo = g
  return g
}

let unitSphereGeo: THREE.SphereGeometry | null = null
function unitSphere() {
  if (!unitSphereGeo) unitSphereGeo = new THREE.SphereGeometry(1, 10, 8)
  return unitSphereGeo
}

/** Contorno de hoja por forma. Longitud 1 en y; base en y = 0. */
function leafWidth(shape: LeafShape, u: number): number {
  const s = Math.sin(Math.PI * u)
  switch (shape) {
    case 'elíptica':
      return 0.42 * s
    case 'lanceolada':
      return 0.3 * Math.pow(s, 1.2)
    case 'ovada':
      return 0.5 * Math.pow(Math.sin(Math.PI * Math.pow(u, 0.7)), 1)
    case 'lobulada':
      return 0.55 * Math.sqrt(s) * (0.45 + 0.55 * Math.abs(Math.sin(Math.PI * 2.5 * u)))
    case 'estrecha':
      return 0.2 * Math.pow(s, 1.5)
  }
}

const leafGeos = new Map<LeafShape, THREE.BufferGeometry>()
function leafGeometry(shape: LeafShape): THREE.BufferGeometry {
  let g = leafGeos.get(shape)
  if (g) return g
  const outline = new THREE.Shape()
  const N = 14
  for (let i = 0; i <= N; i++) {
    const u = i / N
    const w = leafWidth(shape, u)
    if (i === 0) outline.moveTo(w, u)
    else outline.lineTo(w, u)
  }
  for (let i = N; i >= 0; i--) {
    const u = i / N
    outline.lineTo(-leafWidth(shape, u), u)
  }
  g = new THREE.ShapeGeometry(outline)
  // Centrado en el origen para que la rotación gire la hoja alrededor de su centro.
  g.translate(0, -0.5, 0)
  leafGeos.set(shape, g)
  return g
}

let blobMatShared: THREE.MeshStandardMaterial | null = null
function blobMaterial() {
  if (!blobMatShared) blobMatShared = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.85 })
  return blobMatShared
}

let leafMatShared: THREE.MeshStandardMaterial | null = null
function leafMaterial() {
  if (!leafMatShared) leafMatShared = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.75, side: THREE.DoubleSide })
  return leafMatShared
}

const barkMats = new Map<string, THREE.MeshStandardMaterial>()
function barkMaterial(color: string) {
  let m = barkMats.get(color)
  if (!m) {
    m = new THREE.MeshStandardMaterial({ map: barkTexture([1, 2]), color, roughness: 0.95 })
    barkMats.set(color, m)
  }
  return m
}

const colorMats = new Map<string, THREE.MeshStandardMaterial>()
function colorMaterial(color: string, roughness = 0.6) {
  const key = `${color}|${roughness}`
  let m = colorMats.get(key)
  if (!m) {
    m = new THREE.MeshStandardMaterial({ color, roughness })
    colorMats.set(key, m)
  }
  return m
}

/** Escala no uniforme de cada fruto según su forma (la forma se distingue en 3D, no solo por el color). */
const FRUIT_SCALE: Record<FruitShape, V3> = {
  esfera: [1, 1, 1],
  oval: [0.8, 1.25, 0.8],
  achatada: [1.15, 0.8, 1.15],
  pera: [0.75, 1.35, 0.75],
  elipsoide: [0.9, 1.4, 0.9],
}

// ---------------------------------------------------------------------------
// Generación de cada árbol (estructura, copa, hojas, frutos y flores)
// ---------------------------------------------------------------------------

interface Seg {
  a: V3
  b: V3
  r: number
}

interface Slot {
  p: THREE.Vector3
  q: THREE.Quaternion
  s: number
  /** Número estable entre 0 y 1: el elemento se ve si rank < visibilidad. */
  rank: number
  tone: number
}

interface TreeBuild {
  height: number
  rot: number
  trunks: Seg[]
  /** Racimos de follaje (masa de la copa). */
  clumps: Slot[]
  /** Hojas sobre la superficie de los racimos (forma de la especie). */
  leaves: Slot[]
  fruits: Slot[]
  flowers: Slot[]
}

/** Punto uniforme dentro de una esfera, con radio ρ = U^(1/3) para repartir el volumen. */
function ballPoint(R: () => number): [number, number, number] {
  const phi = Math.acos(2 * R() - 1)
  const th = R() * Math.PI * 2
  const rho = Math.cbrt(R())
  return [Math.sin(phi) * Math.cos(th) * rho, Math.cos(phi) * rho, Math.sin(phi) * Math.sin(th) * rho]
}

function randomQuat(R: () => number, flat = false) {
  const e = new THREE.Euler(flat ? -Math.PI / 2 + (R() - 0.5) * 0.5 : R() * Math.PI, R() * Math.PI, R() * Math.PI)
  return new THREE.Quaternion().setFromEuler(e)
}

function buildTree(sp: OrchardSpecies, growth: Growth, seed: number, quality: Quality): TreeBuild {
  const R = seeded(seed * 7919 + hashText(sp.id))
  const dims = treeDims(sp, growth)
  const h = dims.height * (0.92 + 0.16 * R())
  const r = dims.crown * (0.92 + 0.16 * R())
  const rot = R() * Math.PI * 2
  const trunkR = 0.045 * GROWTH_FACTORS[growth].trunk + 0.012
  const trunks: Seg[] = []
  // Centros de copa (x, y, z, radio) desde los que se distribuyen las hojas y los frutos.
  const clusters: { x: number; y: number; z: number; rad: number }[] = []
  let leafRegion: 'ball' | 'vase' | 'pyramid' | 'flat' = 'ball'

  switch (sp.crownShape) {
    case 'multitallo': {
      // Granado: tres tallos desde la base, con copa en cada uno.
      for (let k = 0; k < sp.stems; k++) {
        const a = (k / sp.stems) * Math.PI * 2 + R() * 0.5
        const bx = Math.cos(a) * 0.14
        const bz = Math.sin(a) * 0.14
        const tx = Math.cos(a) * r * 0.42
        const tz = Math.sin(a) * r * 0.42
        const ty = h * 0.78
        trunks.push({ a: [bx, 0, bz], b: [tx * 0.6, h * 0.42, tz * 0.6], r: trunkR })
        trunks.push({ a: [tx * 0.6, h * 0.42, tz * 0.6], b: [tx, ty, tz], r: trunkR * 0.8 })
        clusters.push({ x: tx, y: ty + r * 0.15, z: tz, rad: r * 0.62 })
      }
      break
    }
    case 'abierta': {
      // Higuera: varios troncos bajos y copa ancha y achatada.
      leafRegion = 'flat'
      for (let k = 0; k < sp.stems; k++) {
        const a = (k / sp.stems) * Math.PI * 2 + R() * 0.6
        const tx = Math.cos(a) * r * 0.35
        const tz = Math.sin(a) * r * 0.35
        trunks.push({ a: [Math.cos(a) * 0.1, 0, Math.sin(a) * 0.1], b: [tx, h * 0.55, tz], r: trunkR * 1.2 })
      }
      clusters.push({ x: 0, y: h * 0.58, z: 0, rad: r * 0.9 })
      break
    }
    case 'piramidal': {
      // Peral: eje central recto y ramas cortas que se acortan hacia arriba.
      leafRegion = 'pyramid'
      trunks.push({ a: [0, 0, 0], b: [0, h * 0.95, 0], r: trunkR })
      for (let k = 0; k < 4; k++) {
        const a = (k / 4) * Math.PI * 2 + R() * 0.4
        const y = h * (0.32 + 0.14 * k)
        const len = r * (0.8 - 0.12 * k)
        trunks.push({ a: [0, y, 0], b: [Math.cos(a) * len, y + h * 0.08, Math.sin(a) * len], r: trunkR * 0.7 })
      }
      clusters.push({ x: 0, y: h * 0.65, z: 0, rad: r * 0.85 })
      break
    }
    case 'vaso': {
      // Duraznero: tronco corto y tres ramas principales que abren la copa en vaso.
      leafRegion = 'vase'
      trunks.push({ a: [0, 0, 0], b: [0, h * 0.36, 0], r: trunkR * 1.2 })
      for (let k = 0; k < 3; k++) {
        const a = (k / 3) * Math.PI * 2 + R() * 0.5
        trunks.push({ a: [0, h * 0.36, 0], b: [Math.cos(a) * r * 0.7, h * 0.8, Math.sin(a) * r * 0.7], r: trunkR })
      }
      clusters.push({ x: 0, y: h * 0.72, z: 0, rad: r * 0.8 })
      break
    }
    default: {
      // Globosa: tronco corto y tres ramas principales que forman una copa redondeada.
      trunks.push({ a: [0, 0, 0], b: [0, h * 0.4, 0], r: trunkR * 1.3 })
      for (let k = 0; k < 3; k++) {
        const a = (k / 3) * Math.PI * 2 + R() * 0.5
        trunks.push({ a: [0, h * 0.4, 0], b: [Math.cos(a) * r * 0.5, h * 0.72, Math.sin(a) * r * 0.5], r: trunkR })
      }
      clusters.push({ x: 0, y: h * 0.7, z: 0, rad: r * 0.8 })
    }
  }

  const leafCount = LEAVES_BY_QUALITY[quality]
  const blobR = r * (sp.leafShape === 'lobulada' ? 0.36 : sp.leafShape === 'estrecha' ? 0.26 : 0.3)
  const pick = (u: number) => clusters[Math.min(clusters.length - 1, Math.floor(u * clusters.length))]

  /** Punto de la copa según la región de la especie. */
  const crownPoint = (): { p: THREE.Vector3; outer: boolean } => {
    const c = pick(R())
    if (leafRegion === 'pyramid') {
      // Cono: el radio disminuye hacia arriba.
      const y = h * 0.3 + R() * h * 0.66
      const rr = r * (1 - (y - h * 0.3) / (h * 0.8)) * 0.95
      const th = R() * Math.PI * 2
      const rad = rr * Math.sqrt(R())
      return { p: new THREE.Vector3(Math.cos(th) * rad, y, Math.sin(th) * rad), outer: rad > rr * 0.8 }
    }
    if (leafRegion === 'flat') {
      const b = ballPoint(R)
      return { p: new THREE.Vector3(b[0] * r * 1.15 + c.x, c.y + b[1] * r * 0.4, b[2] * r * 1.15 + c.z), outer: Math.hypot(b[0], b[2]) > 0.7 }
    }
    const b = ballPoint(R)
    let x = c.x + b[0] * c.rad
    let y = c.y + b[1] * c.rad * 0.85
    let z = c.z + b[2] * c.rad
    if (leafRegion === 'vase') {
      // Copa en vaso: el centro bajo la copa queda abierto.
      const dxz = Math.hypot(x, z)
      if (y < h * 0.62 && dxz < r * 0.5) {
        x *= 1.6
        z *= 1.6
      }
    }
    return { p: new THREE.Vector3(x, y, z), outer: Math.hypot(b[0], b[1], b[2]) > 0.8 }
  }

  const clumps: Slot[] = Array.from({ length: CLUSTERS_BY_QUALITY[quality] }, () => {
    const { p } = crownPoint()
    return { p, q: new THREE.Quaternion(), s: blobR * (0.8 + 0.4 * R()), rank: R(), tone: R() }
  })
  // Cada hoja cuelga de un racimo: aparece o desaparece con él (sin huecos al cambiar la estación).
  const leaves: Slot[] = Array.from({ length: leafCount }, () => {
    const c = clumps[Math.min(clumps.length - 1, Math.floor(R() * clumps.length))]
    const d = ballPoint(R)
    const len = Math.hypot(d[0], d[1], d[2]) || 1
    const p = c.p.clone().add(new THREE.Vector3(d[0] / len, d[1] / len, d[2] / len).multiplyScalar(c.s * 0.95))
    return { p, q: randomQuat(R, leafRegion === 'flat'), s: LEAF_SIZE[sp.leafShape] * (0.85 + 0.3 * R()), rank: c.rank, tone: R() }
  })

  const fruitSpec = sp.fruit
  const fruits: Slot[] = []
  if (fruitSpec) {
    for (let i = 0; i < FRUITS_ADULT; i++) {
      // Los frutos prefieren la parte exterior de la copa y cuelgan bajo el follaje.
      let c = crownPoint()
      for (let k = 0; k < 4 && !c.outer; k++) c = crownPoint()
      const p = c.p
      p.y -= 0.12
      fruits.push({ p, q: new THREE.Quaternion(), s: fruitSpec.modelDiameter / 2 * (0.9 + 0.2 * R()), rank: R(), tone: 0 })
    }
  }

  const flowers: Slot[] = []
  if (sp.flowerColor) {
    for (let i = 0; i < FLOWERS_ADULT; i++) {
      const { p } = crownPoint()
      flowers.push({ p, q: new THREE.Quaternion(), s: 0.035 * (0.8 + 0.4 * R()), rank: R(), tone: 0 })
    }
  }
  return { height: h, rot, trunks, clumps, leaves, fruits, flowers }
}

/** Transformación de un segmento de tronco entre dos puntos (cilindro unitario). */
function segmentTransform(a: V3, b: V3) {
  const from = new THREE.Vector3(...a)
  const to = new THREE.Vector3(...b)
  const dir = to.clone().sub(from)
  const len = dir.length()
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize())
  const mid = from.clone().add(to).multiplyScalar(0.5)
  return { pos: mid, q, len }
}

function TrunkSegment({ seg, color }: { seg: Seg; color: string }) {
  const t = useMemo(() => segmentTransform(seg.a, seg.b), [seg])
  return <mesh geometry={unitCylinder()} material={barkMaterial(color)} position={t.pos} quaternion={t.q} scale={[seg.r, t.len, seg.r]} castShadow />
}

// ---------------------------------------------------------------------------
// Árbol del huerto
// ---------------------------------------------------------------------------

function OrchardTree({
  index,
  x,
  z,
  species,
  growth,
  season,
  quality,
  onSelect,
  link,
}: {
  index: number
  x: number
  z: number
  species: string
  growth: Growth
  season: Season
  quality: Quality
  onSelect: (s: Selectable | null) => void
  link: FocusLink
}) {
  const sp = ORCHARD_SPECIES[species]
  const id: Selectable = `orchard:${index}`
  const tree = useMemo(() => buildTree(sp, growth, index + 1, quality), [sp, growth, index, quality])
  const clumpRef = useRef<THREE.InstancedMesh>(null)
  const leafRef = useRef<THREE.InstancedMesh>(null)
  const fruitRef = useRef<THREE.InstancedMesh>(null)
  const flowerRef = useRef<THREE.InstancedMesh>(null)
  const windRef = useRef<THREE.Group>(null)

  const [c1, c2] = sp.leafColors[season]
  const leafVis = leafVisibility(sp, season) * GROWTH_FACTORS[growth].leaves
  const fruitVis = fruitVisibility(sp, season, growth)
  const flowerVis = flowerVisibility(sp, season, growth)
  const fruitShape = sp.fruit ? FRUIT_SCALE[sp.fruit.shape] : null

  // Colores y visibilidad por estación y etapa: un solo cambio de matrices por actualización.
  useLayoutEffect(() => {
    const m = new THREE.Matrix4()
    const col = new THREE.Color()
    const a = new THREE.Color(c1)
    const b = new THREE.Color(c2)
    const clump = clumpRef.current
    if (clump) {
      tree.clumps.forEach((c, i) => {
        const on = c.rank < leafVis
        const s = on ? c.s : 0
        m.compose(c.p, c.q, new THREE.Vector3(s, s, s))
        clump.setMatrixAt(i, m)
        clump.setColorAt(i, col.copy(a).lerp(b, c.tone))
      })
      clump.instanceMatrix.needsUpdate = true
      if (clump.instanceColor) clump.instanceColor.needsUpdate = true
    }
    const leaf = leafRef.current
    if (leaf) {
      tree.leaves.forEach((l, i) => {
        const on = l.rank < leafVis
        const s = on ? l.s : 0
        m.compose(l.p, l.q, new THREE.Vector3(s, s, s))
        leaf.setMatrixAt(i, m)
        // Las hojas son un poco más claras que el racimo, para que se distingan de cerca.
        leaf.setColorAt(i, col.copy(a).lerp(b, l.tone).offsetHSL(0, 0, 0.04))
      })
      leaf.instanceMatrix.needsUpdate = true
      if (leaf.instanceColor) leaf.instanceColor.needsUpdate = true
    }
    const fruit = fruitRef.current
    if (fruit && fruitShape) {
      tree.fruits.forEach((f, i) => {
        const on = f.rank < fruitVis
        const k = on ? f.s : 0
        m.compose(f.p, f.q, new THREE.Vector3(fruitShape[0] * k, fruitShape[1] * k, fruitShape[2] * k))
        fruit.setMatrixAt(i, m)
      })
      fruit.instanceMatrix.needsUpdate = true
    }
    const fl = flowerRef.current
    if (fl) {
      tree.flowers.forEach((f, i) => {
        const on = f.rank < flowerVis
        const k = on ? f.s : 0
        m.compose(f.p, f.q, new THREE.Vector3(k, k, k))
        fl.setMatrixAt(i, m)
      })
      fl.instanceMatrix.needsUpdate = true
    }
  }, [tree, c1, c2, leafVis, fruitVis, flowerVis, fruitShape])

  const wind = QUALITY_WIND[quality]
  const seed = index + 1
  useFrame((state) => {
    const g = windRef.current
    if (!g) return
    const t = state.clock.elapsedTime
    g.rotation.z = wind ? Math.sin(t * 0.9 + seed) * 0.01 : 0
    g.rotation.x = wind ? Math.cos(t * 0.7 + seed * 1.3) * 0.008 : 0
  })

  return (
    <group
      position={[x, 0, z]}
      rotation={[0, tree.rot, 0]}
      ref={(o) => {
        link.registry[id] = o
      }}
      onClick={(e) => {
        e.stopPropagation()
        onSelect(id)
      }}
    >
      {tree.trunks.map((s, k) => (
        <TrunkSegment key={`tr${k}`} seg={s} color={sp.trunk} />
      ))}
      <group ref={windRef}>
        <instancedMesh ref={clumpRef} args={[blobGeometry(), blobMaterial(), tree.clumps.length]} castShadow={quality !== 'bajo'} />
        <instancedMesh ref={leafRef} args={[leafGeometry(sp.leafShape), leafMaterial(), tree.leaves.length]} castShadow={false} />
        {sp.fruit && (
          <instancedMesh ref={fruitRef} args={[unitSphere(), colorMaterial(sp.fruit.color, 0.45), tree.fruits.length]} castShadow />
        )}
        {sp.flowerColor && (
          <instancedMesh ref={flowerRef} args={[unitSphere(), colorMaterial(sp.flowerColor, 0.7), tree.flowers.length]} />
        )}
      </group>
    </group>
  )
}

// ---------------------------------------------------------------------------
// Riego por goteo (conceptual)
// ---------------------------------------------------------------------------

/** Tubería entre dos puntos del plano, a poca altura sobre el suelo. */
function PipeSegment({ a, b, r, color }: { a: Pt; b: Pt; r: number; color: string }) {
  const t = useMemo(() => segmentTransform([a.x, PIPE_HEIGHT, a.z], [b.x, PIPE_HEIGHT, b.z]), [a, b])
  return <mesh geometry={unitCylinder()} material={colorMaterial(color, 0.4)} position={t.pos} quaternion={t.q} scale={[r, t.len, r]} castShadow={false} />
}

function Irrigation({ scenarioId }: { scenarioId: ScenarioId }) {
  const plan = ORCHARD_PLAN[scenarioId]
  const trees = orchardTrees(scenarioId)
  const emitter = colorMaterial('#0b3d91', 0.5)
  return (
    <group>
      {plan.pipes.map((p, i) =>
        p.points.slice(1).map((b, k) => (
          <PipeSegment key={`pp${i}-${k}`} a={p.points[k]} b={b} r={PIPE_RADIUS[p.kind]} color={PIPE_COLOR[p.kind]} />
        )),
      )}
      {plan.valves.map((v, i) => (
        <mesh key={`vl${i}`} position={[v.x, 0.16, v.z]} castShadow={false}>
          <boxGeometry args={[0.28, 0.2, 0.28]} />
          <meshStandardMaterial color={v.kind === 'general' ? '#dc2626' : '#f59e0b'} roughness={0.5} />
        </mesh>
      ))}
      {trees.flatMap((t) =>
        [-EMITTER_OFFSET, EMITTER_OFFSET].map((dx, k) => (
          <mesh key={`em${t.id}-${k}`} position={[t.x + dx, 0.1, t.z]} geometry={unitSphere()} material={emitter} scale={0.045} castShadow={false} />
        )),
      )}
    </group>
  )
}

// ---------------------------------------------------------------------------
// Huerto completo
// ---------------------------------------------------------------------------

function toInfoCard(state: ProjectState, scenarioId: ScenarioId): InfoCardData {
  const c = orchardCard(state, scenarioId)
  return {
    title: c.title,
    description: 'Propuesta provisional de huerto frutal. Especies y distribución conceptuales; el riego requiere cálculo hidráulico.',
    dimensions: c.rows,
    traits: (c.groups ?? []).flatMap((g) => g.rows),
    note: 'Valores de trabajo: no es un diseño de obra ni una simulación agrícola validada.',
  }
}

export function Orchard({
  state,
  scenarioId,
  season,
  quality,
  growth,
  showIrrigation,
  showInfo,
  onSelect,
  link,
}: {
  state: ProjectState
  scenarioId: ScenarioId
  season: Season
  quality: Quality
  growth: Growth
  showIrrigation: boolean
  showInfo: boolean
  onSelect: (s: Selectable | null) => void
  link: FocusLink
}) {
  const gravel = useMemo(() => gravelTexture([1, 1]), [])
  if (state.distribution !== 'V2') return null
  const plan = ORCHARD_PLAN[scenarioId]
  const f = plan.frame
  const cx = (f.x0 + f.x1) / 2
  const cz = (f.z0 + f.z1) / 2
  const trees = orchardTrees(scenarioId)
  const pick = (e: { stopPropagation: () => void }) => {
    e.stopPropagation()
    onSelect('orchard')
  }

  return (
    <group
      ref={(o) => {
        link.registry.orchard = o
      }}
    >
      {/* Suelo del huerto: cobertura orgánica en lugar de césped */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[cx, 0.02, cz]} receiveShadow onClick={pick}>
        <planeGeometry args={[f.x1 - f.x0, f.z1 - f.z0]} />
        <meshStandardMaterial color="#6e5440" roughness={1} />
      </mesh>

      {/* Senderos de gravilla: acceso desde la vivienda, perímetro, centro y entre filas */}
      {plan.paths.map((r, i) => (
        <mesh key={`hp${i}`} position={[(r.x0 + r.x1) / 2, 0.03, (r.z0 + r.z1) / 2]} receiveShadow castShadow={false}>
          <boxGeometry args={[r.x1 - r.x0, 0.05, r.z1 - r.z0]} />
          <meshStandardMaterial color="#d9d2c3" map={gravel} roughness={0.95} />
        </mesh>
      ))}

      {/* Alcorques: anillo de borde y cobertura orgánica circular alrededor de cada árbol */}
      {trees.map((t) => (
        <mesh key={`alc${t.id}`} rotation={[-Math.PI / 2, 0, 0]} position={[t.x, 0.045, t.z]} receiveShadow>
          <circleGeometry args={[ALCORQUE_R, 24]} />
          <meshStandardMaterial color="#4a3526" roughness={1} />
        </mesh>
      ))}

      {trees.map((t) => (
        <OrchardTree
          key={`ot${t.id}`}
          index={t.id}
          x={t.x}
          z={t.z}
          species={t.species}
          growth={growth}
          season={season}
          quality={quality}
          onSelect={onSelect}
          link={link}
        />
      ))}

      {showIrrigation && <Irrigation scenarioId={scenarioId} />}

      {showInfo && <InfoPoint position={[f.x0 - 1.2, 1.6, f.z0 - 1.2]} card={toInfoCard(state, scenarioId)} />}
    </group>
  )
}
