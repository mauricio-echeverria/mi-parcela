// Cierre perimetral de panderetas prefabricadas de hormigón y sus accesos.
// Un único conjunto de componentes para los cuatro lados y ambos terrenos.
// Medidas: DIMENSIONS en src/config/defaults.ts (provisionales, ver DESIGN_DECISIONS.md).

import { useRef } from 'react'
import * as THREE from 'three'
import { useFrame } from '@react-three/fiber'
import { DIMENSIONS } from '../../config/defaults'
import { precastModules } from '../../logic/geometry'
import { concreteTexture } from './textures'
import { GlowBox, NightLight } from './Lighting'

export const PRECAST = {
  concrete: '#ececE6',
  /** Pilares de acceso: gris claro un poco más claro que las panderetas, con remate moderno. */
  accessConcrete: '#d4d0c6',
  cap: '#e6e6e1',
  /** Remate metálico de los pilares de acceso (antracita, no negro absoluto). */
  accessCap: '#4a4f57',
  joint: '#7d7d78',
  /** Antracita con reflejos moderados: se evita el negro absoluto que oculta los perfiles. */
  metal: '#7a818b',
  metalFrame: '#5c626b',
  metalProfile: '#8a919b',
  track: '#5d636c',
  handle: '#c9ccd0',
  lock: '#2b2f35',
}

interface Pt {
  x: number
  z: number
}

function Solid({
  p,
  s,
  color,
  map,
  roughness = 0.9,
  metalness = 0,
  castShadow = true,
}: {
  p: [number, number, number]
  s: [number, number, number]
  color: string
  map?: THREE.Texture
  roughness?: number
  metalness?: number
  castShadow?: boolean
}) {
  return (
    <mesh position={p} castShadow={castShadow} receiveShadow>
      <boxGeometry args={s} />
      <meshStandardMaterial color={color} map={map ?? null} roughness={roughness} metalness={metalness} />
    </mesh>
  )
}

/** Poste modular de una pandereta: pilar prefabricado con capitel discreto. */
function Pillar({ x, height }: { x: number; height: number }) {
  const p = DIMENSIONS.precastPillar
  return (
    <group position={[x, 0, 0]}>
      <Solid p={[0, height / 2, 0]} s={[p, height, p]} color={PRECAST.concrete} map={concreteTexture([0.5, height / 2])} />
      <Solid p={[0, height + 0.03, 0]} s={[p + 0.04, 0.06, p + 0.04]} color={PRECAST.cap} roughness={0.8} castShadow={false} />
    </group>
  )
}

/**
 * Tramo recto del cierre entre a y b: postes modulares cada ~2 m y panderetas de 0,50 m apiladas entre ellos.
 * Las panderetas llegan a la cara del poste, sin huecos. Las juntas horizontales se marcan con una línea fina.
 */
export function PrecastRun({ a, b, height }: { a: Pt; b: Pt; height: number }) {
  const L = Math.hypot(b.x - a.x, b.z - a.z)
  if (L < 1e-6) return null
  const ang = Math.atan2(b.z - a.z, b.x - a.x)
  const n = precastModules(L)
  const m = L / n
  const rows = Math.max(1, Math.round(height / DIMENSIONS.precastPlateHeight))
  const rowH = height / rows
  const panelLen = m - DIMENSIONS.precastPillar
  const panelMap = concreteTexture([Math.max(0.5, panelLen / 2), rowH / 2])
  const t = DIMENSIONS.precastThickness
  return (
    <group position={[a.x, 0, a.z]} rotation={[0, -ang, 0]}>
      {Array.from({ length: n + 1 }, (_, k) => (
        <Pillar key={`pl${k}`} x={k * m} height={height} />
      ))}
      {Array.from({ length: n }, (_, k) =>
        Array.from({ length: rows }, (_, r) => (
          <Solid key={`pd${k}-${r}`} p={[(k + 0.5) * m, rowH * (r + 0.5), 0]} s={[panelLen, rowH, t]} color={PRECAST.concrete} map={panelMap} roughness={0.85} />
        )),
      )}
      {/* Juntas horizontales entre placas */}
      {Array.from({ length: n }, (_, k) =>
        Array.from({ length: rows - 1 }, (_, r) => (
          <Solid key={`jt${k}-${r}`} p={[(k + 0.5) * m, rowH * (r + 1), t / 2 + 0.004]} s={[panelLen, 0.01, 0.008]} color={PRECAST.joint} castShadow={false} />
        )),
      )}
    </group>
  )
}

/** Pilar principal de acceso: hormigón liso, remate superior moderno y luz cálida integrada. */
export function AccessPillar({
  x,
  height,
  width,
  intercom = false,
}: {
  x: number
  height: number
  width: number
  intercom?: boolean
}) {
  const h = height + 0.35
  return (
    <group position={[x, 0, 0]}>
      <Solid p={[0, h / 2, 0]} s={[width, h, width]} color={PRECAST.accessConcrete} map={concreteTexture([0.5, h / 2])} roughness={0.8} />
      {/* Remate: losa saliente y junta oscura inferior */}
      <Solid p={[0, h + 0.03, 0]} s={[width + 0.1, 0.06, width + 0.1]} color={PRECAST.accessCap} roughness={0.5} metalness={0.2} castShadow={false} />
      <Solid p={[0, h - 0.02, 0]} s={[width + 0.02, 0.012, width + 0.02]} color={PRECAST.metalFrame} castShadow={false} />
      {/* Ranura de luz cálida en la cara interior del pilar */}
      <GlowBox p={[0, height - 0.25, width / 2 + 0.006]} s={[0.04, 0.9, 0.01]} color="#fff4d6" emissive="#ffd9a0" day={0} night={2.4} />
      <NightLight position={[0, height + 0.05, width / 2 + 0.9]} peak={2.2} distance={7} />
      {intercom && (
        <>
          {/* Videoportero y timbre, a altura de mano */}
          <Solid p={[0, 1.25, width / 2 + 0.012]} s={[0.14, 0.24, 0.02]} color="#15171a" roughness={0.5} castShadow={false} />
          <GlowBox p={[0, 1.36, width / 2 + 0.024]} s={[0.07, 0.03, 0.005]} color="#dbeafe" emissive="#bfdbfe" day={0.2} night={1.6} />
          <Solid p={[0, 1.1, width / 2 + 0.014]} s={[0.05, 0.05, 0.01]} color="#d1d5db" roughness={0.4} metalness={0.5} castShadow={false} />
        </>
      )}
    </group>
  )
}

/**
 * Hoja horizontal moderna: panel opaco, perfiles horizontales continuos y marco estructural.
 * Oculta la vista directa al interior. El eje local x va a lo largo del portón.
 */
function HorizontalLeaf({ x0, x1, height, profileStep }: { x0: number; x1: number; height: number; profileStep: number }) {
  const w = x1 - x0
  const cx = (x0 + x1) / 2
  const f = 0.06
  const profiles: number[] = []
  for (let y = profileStep; y < height - 0.1; y += profileStep) profiles.push(y)
  return (
    <group>
      {/* Panel opaco de fondo, que impide ver el interior */}
      <Solid p={[cx, height / 2, 0.04]} s={[w - 0.02, height - 0.02, 0.05]} color={PRECAST.metal} roughness={0.6} metalness={0.1} />
      {/* Perfiles horizontales continuos */}
      {profiles.map((y) => (
        <Solid key={`pf${y.toFixed(2)}`} p={[cx, y, 0.085]} s={[w - 0.04, 0.05, 0.03]} color={PRECAST.metalProfile} roughness={0.5} metalness={0.3} castShadow={false} />
      ))}
      {/* Marco estructural */}
      <Solid p={[cx, height - f / 2, 0.08]} s={[w, f, 0.08]} color={PRECAST.metalFrame} roughness={0.5} metalness={0.3} />
      <Solid p={[cx, f / 2, 0.08]} s={[w, f, 0.08]} color={PRECAST.metalFrame} roughness={0.5} metalness={0.3} />
      <Solid p={[x0 + f / 2, height / 2, 0.08]} s={[f, height, 0.08]} color={PRECAST.metalFrame} roughness={0.5} metalness={0.3} />
      <Solid p={[x1 - f / 2, height / 2, 0.08]} s={[f, height, 0.08]} color={PRECAST.metalFrame} roughness={0.5} metalness={0.3} />
      {/* Luz integrada bajo el marco superior, en la cara interior */}
      <GlowBox p={[cx, height - 0.1, 0.1]} s={[w * 0.9, 0.015, 0.01]} color="#fff4d6" emissive="#ffd9a0" day={0} night={1.4} />
    </group>
  )
}

/** Riel inferior y rodamientos de la guía corredera, fijos. Cubren la carrera completa de la hoja. */
function Track({ x0, x1 }: { x0: number; x1: number }) {
  const w = x1 - x0
  const left = x0 - w - 0.6
  const right = x1 + 0.15
  return (
    <group>
      <Solid p={[(left + right) / 2, 0.03, 0.06]} s={[right - left, 0.04, 0.1]} color={PRECAST.track} roughness={0.6} metalness={0.4} castShadow={false} />
      {[x0 + 0.25, x1 - 0.25].map((x) => (
        <Solid key={`rod${x}`} p={[x, 0.08, 0.06]} s={[0.14, 0.1, 0.12]} color="#6b7280" roughness={0.5} metalness={0.6} castShadow={false} />
      ))}
    </group>
  )
}

/**
 * Portón vehicular corredizo de 5 m libres. Un clic abre o cierra la hoja: se desplaza por el riel
 * hacia el lado de la calle (representación conceptual del movimiento, no del mecanismo real).
 */
export function SlidingGate({ x0, x1, height }: { x0: number; x1: number; height: number }) {
  const leaf = useRef<THREE.Group>(null)
  const wantOpen = useRef(false)
  const pos = useRef(0)
  const w = x1 - x0
  useFrame(() => {
    pos.current += ((wantOpen.current ? 1 : 0) - pos.current) * 0.08
    if (leaf.current) leaf.current.position.set(-pos.current * (w + 0.4), 0, -pos.current * 0.35)
  })
  return (
    <group>
      <Track x0={x0} x1={x1} />
      <group
        ref={leaf}
        onClick={(e) => {
          e.stopPropagation()
          wantOpen.current = !wantOpen.current
        }}
      >
        <HorizontalLeaf x0={x0} x1={x1} height={height} profileStep={0.3} />
      </group>
      {/* Motor eléctrico: caja discreta sobre el suelo, detrás del portón */}
      <Solid p={[x1 + 0.9, 0.2, 0.9]} s={[0.5, 0.4, 0.3]} color="#2b2e33" roughness={0.6} metalness={0.3} castShadow={false} />
    </group>
  )
}

/**
 * Acceso peatonal independiente de 1,20 m: mismo lenguaje horizontal, marco, manilla, cerradura y bisagras.
 * Un clic lo abre hacia el interior del terreno (giro sobre la bisagra del lado izquierdo).
 */
export function PedestrianLeaf({ x0, x1, height }: { x0: number; x1: number; height: number }) {
  const w = x1 - x0
  const pivot = useRef<THREE.Group>(null)
  const wantOpen = useRef(false)
  const ang = useRef(0)
  useFrame(() => {
    ang.current += ((wantOpen.current ? 1 : 0) - ang.current) * 0.08
    if (pivot.current) pivot.current.rotation.y = -ang.current * 1.45
  })
  return (
    <group position={[x0, 0, 0]}>
      {/* Bisagras visibles en el lado de la hoja */}
      <Solid p={[0.01, 0.35, 0.09]} s={[0.025, 0.1, 0.03]} color={PRECAST.metalFrame} roughness={0.5} metalness={0.3} castShadow={false} />
      <Solid p={[0.01, height - 0.35, 0.09]} s={[0.025, 0.1, 0.03]} color={PRECAST.metalFrame} roughness={0.5} metalness={0.3} castShadow={false} />
      <group
        ref={pivot}
        onClick={(e) => {
          e.stopPropagation()
          wantOpen.current = !wantOpen.current
        }}
      >
        <HorizontalLeaf x0={0} x1={w} height={height} profileStep={0.3} />
        {/* Manilla y cerradura en el lado libre de la hoja */}
        <Solid p={[w - 0.14, 1.0, 0.16]} s={[0.03, 0.5, 0.04]} color={PRECAST.handle} roughness={0.3} metalness={0.8} castShadow={false} />
        <Solid p={[w - 0.14, 0.9, 0.135]} s={[0.07, 0.12, 0.02]} color={PRECAST.lock} roughness={0.5} metalness={0.4} castShadow={false} />
        <mesh position={[w - 0.14, 0.9, 0.148]} castShadow={false}>
          <circleGeometry args={[0.008, 10]} />
          <meshStandardMaterial color="#111827" roughness={0.5} />
        </mesh>
      </group>
    </group>
  )
}

/** Acceso vehicular completo: pilares principales con luz, portón horizontal y riel. Coordenadas del terreno. */
export function VehicleGateAssembly({ x0, x1, height }: { x0: number; x1: number; height: number }) {
  const pw = 0.45
  return (
    <group>
      <SlidingGate x0={x0} x1={x1} height={height} />
      {[x0 - 0.25, x1 + 0.25].map((x) => (
        <AccessPillar key={`vp${x}`} x={x} height={height} width={pw} />
      ))}
    </group>
  )
}

/** Acceso peatonal independiente de 1,20 m, con pilares propios, timbre y luz. */
export function PedestrianGateAssembly({ x0, x1, height }: { x0: number; x1: number; height: number }) {
  return (
    <group>
      <PedestrianLeaf x0={x0} x1={x1} height={height} />
      <AccessPillar x={x0 - 0.2} height={height} width={0.32} />
      <AccessPillar x={x1 + 0.2} height={height} width={0.32} intercom />
    </group>
  )
}
