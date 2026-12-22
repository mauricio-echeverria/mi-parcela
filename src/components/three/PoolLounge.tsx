// Terraza de descanso de la piscina: mobiliario detallado en coordenadas locales de la piscina.
// Las reposeras se reclinan y los quitasoles se abren o cierran con un toque (estado de sesión).

import { useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { loungeWorld, type LoungeItem, type LoungeZone } from '../../logic/poolLounge'
import { NightLight, useNightLevel } from './Lighting'
import { reportMotion, useMotionId } from './motion'

const FRAME = '#1f2326'
const CUSHION = '#d9c8a6'
const CUSHION_DARK = '#c4b08c'
const FABRIC_UMBRELLA = '#efe6d2'
const TEAK = '#8a6a48'
const STONE = '#d6d2c8'
export const RECLINE_ANGLES = [0, 0.5, 0.95] as const

function M({ p, s, c, r, metalness = 0.1, rot }: { p: [number, number, number]; s: [number, number, number]; c: string; r?: number; metalness?: number; rot?: [number, number, number] }) {
  return (
    <mesh position={p} scale={s} rotation={rot} castShadow={false} receiveShadow={false}>
      <boxGeometry args={[1, 1, 1]} />
      <meshStandardMaterial color={c} roughness={r ?? 0.75} metalness={metalness} />
    </mesh>
  )
}

/** Reposera reclinable: estructura negra, respaldo articulado y cojines beige. Toque: cambia la inclinación. */
function Lounger({ level, onClick }: { level: number; onClick: () => void }) {
  const back = useRef<THREE.Group>(null)
  const target = RECLINE_ANGLES[level % RECLINE_ANGLES.length]
  const motion = useMotionId()
  useFrame((_, dt) => {
    if (!back.current) return
    back.current.rotation.x += (target - back.current.rotation.x) * Math.min(1, dt * 5)
    reportMotion(motion, 'reposera', target - back.current.rotation.x)
  })
  return (
    <group onClick={(e) => { e.stopPropagation(); onClick() }}>
      {/* Bastidor: largueros y patas */}
      <M p={[-0.33, 0.18, 0]} s={[0.04, 0.04, 2.0]} c={FRAME} metalness={0.5} />
      <M p={[0.33, 0.18, 0]} s={[0.04, 0.04, 2.0]} c={FRAME} metalness={0.5} />
      {[-0.9, 0.9].flatMap((z) => [-0.33, 0.33].map((x) => <M key={`${x}${z}`} p={[x, 0.09, z]} s={[0.04, 0.18, 0.04]} c={FRAME} metalness={0.5} />))}
      {/* Asiento fijo (pies) */}
      <M p={[0, 0.3, 0.5]} s={[0.7, 0.07, 1.0]} c={CUSHION} />
      <M p={[0, 0.27, 0.5]} s={[0.66, 0.03, 0.96]} c={CUSHION_DARK} />
      {/* Respaldo articulado en la bisagra (z = 0) */}
      <group ref={back} position={[0, 0.3, 0]}>
        <M p={[0, 0.05, -0.5]} s={[0.7, 0.08, 1.0]} c={CUSHION} />
        <M p={[0, 0.005, -0.5]} s={[0.66, 0.03, 0.96]} c={CUSHION_DARK} />
      </group>
    </group>
  )
}

/** Quitasol de 3 m: poste, plato y tela que se abre (radio 1,5 m) o se cierra (espiga). */
function Umbrella({ open, onClick }: { open: boolean; onClick: () => void }) {
  const canopy = useRef<THREE.Group>(null)
  const motion = useMotionId()
  useFrame((_, dt) => {
    const g = canopy.current
    if (!g) return
    const k = Math.min(1, dt * 6)
    const sxz = open ? 1 : 0.2
    const sy = open ? 1 : 2.4
    g.scale.x += (sxz - g.scale.x) * k
    g.scale.z += (sxz - g.scale.z) * k
    g.scale.y += (sy - g.scale.y) * k
    reportMotion(motion, 'quitasol', Math.abs(sxz - g.scale.x) + Math.abs(sy - g.scale.y))
  })
  return (
    <group onClick={(e) => { e.stopPropagation(); onClick() }}>
      <mesh position={[0, 1.1, 0]} castShadow={false}>
        <cylinderGeometry args={[0.03, 0.03, 2.2, 10]} />
        <meshStandardMaterial color={FRAME} metalness={0.5} roughness={0.4} />
      </mesh>
      <mesh position={[0, 0.03, 0]} castShadow={false}>
        <cylinderGeometry args={[0.22, 0.22, 0.06, 14]} />
        <meshStandardMaterial color={FRAME} metalness={0.5} roughness={0.4} />
      </mesh>
      <group ref={canopy} position={[0, 2.05, 0]}>
        <mesh castShadow={false}>
          <coneGeometry args={[1.5, 0.5, 16, 1, true]} />
          <meshStandardMaterial color={FABRIC_UMBRELLA} side={THREE.DoubleSide} roughness={0.9} />
        </mesh>
      </group>
    </group>
  )
}

/** Sofá exterior de tres plazas: base negra, cojines de asiento y respaldo, sin bloques simples. */
function Sofa() {
  return (
    <group>
      {[-0.5, -0.12, 0.27].map((x, i) => (
        <M key={`base${i}`} p={[x + 0.12, 0.18, 0]} s={[0.6, 0.3, 0.8]} c={FRAME} metalness={0.3} />
      ))}
      {[-0.66, 0.66].map((x) => (
        <M key={`arm${x}`} p={[x, 0.42, 0]} s={[0.08, 0.2, 0.8]} c={FRAME} metalness={0.3} />
      ))}
      {[-0.6, 0, 0.6].map((x) => (
        <M key={`seat${x}`} p={[x, 0.36, -0.02]} s={[0.56, 0.1, 0.74]} c={CUSHION} />
      ))}
      <M p={[0, 0.7, 0.36]} s={[1.9, 0.5, 0.16]} c={CUSHION_DARK} />
      {[-0.6, 0, 0.6].map((x) => (
        <M key={`back${x}`} p={[x, 0.55, 0.3]} s={[0.56, 0.3, 0.12]} c={CUSHION} />
      ))}
    </group>
  )
}

function Armchair() {
  return (
    <group>
      <M p={[0, 0.18, 0]} s={[0.7, 0.3, 0.7]} c={FRAME} metalness={0.3} />
      <M p={[0, 0.36, -0.02]} s={[0.66, 0.1, 0.66]} c={CUSHION} />
      <M p={[0, 0.6, 0.3]} s={[0.66, 0.42, 0.12]} c={CUSHION_DARK} />
      {[-0.36, 0.36].map((x) => (
        <M key={`arm${x}`} p={[x, 0.44, 0]} s={[0.08, 0.2, 0.66]} c={FRAME} metalness={0.3} />
      ))}
    </group>
  )
}

function CoffeeTable() {
  return (
    <group>
      <M p={[0, 0.36, 0]} s={[1.0, 0.04, 0.6]} c={STONE} r={0.4} />
      <M p={[0, 0.17, 0]} s={[0.7, 0.32, 0.4]} c={FRAME} metalness={0.3} />
    </group>
  )
}

function SideTable() {
  return (
    <group>
      <mesh position={[0, 0.36, 0]} castShadow={false}>
        <cylinderGeometry args={[0.25, 0.25, 0.04, 20]} />
        <meshStandardMaterial color={STONE} roughness={0.4} />
      </mesh>
      <mesh position={[0, 0.18, 0]} castShadow={false}>
        <cylinderGeometry args={[0.03, 0.04, 0.36, 10]} />
        <meshStandardMaterial color={FRAME} metalness={0.5} roughness={0.4} />
      </mesh>
      <mesh position={[0, 0.02, 0]} castShadow={false}>
        <cylinderGeometry args={[0.18, 0.18, 0.03, 16]} />
        <meshStandardMaterial color={FRAME} metalness={0.5} roughness={0.4} />
      </mesh>
    </group>
  )
}

/** Baúl de madera con listones, tapa y manijas. */
function Chest() {
  return (
    <group>
      <M p={[0, 0.2, 0]} s={[1.2, 0.4, 0.5]} c={TEAK} />
      {[-0.4, 0, 0.4].map((x) => (
        <M key={`sl${x}`} p={[x, 0.2, 0.256]} s={[0.02, 0.36, 0.01]} c="#6e5034" />
      ))}
      <M p={[0, 0.41, 0]} s={[1.22, 0.04, 0.52]} c={TEAK} />
      <M p={[0, 0.3, 0.27]} s={[0.12, 0.02, 0.02]} c="#c9ccd0" metalness={0.8} r={0.3} />
    </group>
  )
}

/** Ducha exterior: base de piedra, poste, rociador y grifo a 1,0 m. */
function Shower() {
  return (
    <group>
      <mesh position={[0, 0.02, 0]} castShadow={false}>
        <cylinderGeometry args={[0.36, 0.36, 0.04, 20]} />
        <meshStandardMaterial color={STONE} roughness={0.5} />
      </mesh>
      <mesh position={[0, 1.1, 0]} castShadow={false}>
        <cylinderGeometry args={[0.025, 0.025, 2.2, 10]} />
        <meshStandardMaterial color="#b8bcc2" metalness={0.8} roughness={0.25} />
      </mesh>
      <mesh position={[0, 2.2, 0.08]} rotation={[0.35, 0, 0]} castShadow={false}>
        <cylinderGeometry args={[0.12, 0.12, 0.03, 18]} />
        <meshStandardMaterial color="#b8bcc2" metalness={0.8} roughness={0.25} />
      </mesh>
      <mesh position={[0.08, 1.0, 0]} castShadow={false}>
        <boxGeometry args={[0.12, 0.05, 0.05]} />
        <meshStandardMaterial color="#b8bcc2" metalness={0.8} roughness={0.25} />
      </mesh>
    </group>
  )
}

/** Franja cálida indirecta en el borde exterior de la ampliación. */
function WarmEdge({ zone, origin }: { zone: LoungeZone; origin: { x: number; z: number } }) {
  const level = useNightLevel()
  const mat = useRef<THREE.MeshStandardMaterial>(null)
  useFrame(() => {
    if (mat.current) mat.current.emissiveIntensity = 0.9 * level.current
  })
  const e = zone.ext
  const lx = e.x0 - origin.x
  const lz = e.z0 - origin.z
  const w = e.x1 - e.x0
  const d = e.z1 - e.z0
  const strip = 0.05
  const edges: [number, number, number, number][] = [
    // [cx, cz, sx, sz] en coordenadas locales: borde exterior (lado lejano a la piscina y extremos)
    [lx + w - strip / 2 - 0.1, lz + d / 2, strip, d - 0.2],
    [lx + w / 2, lz + d - strip / 2 - 0.1, w - 0.2, strip],
    [lx + w / 2, lz + strip / 2 + 0.1, w - 0.2, strip],
  ]
  return (
    <>
      {edges.map(([cx, cz, sx, sz], i) => (
        <mesh key={i} position={[cx, 0.02, cz]} castShadow={false}>
          <boxGeometry args={[sx, 0.03, sz]} />
          <meshStandardMaterial ref={i === 0 ? mat : undefined} color="#ffe2b0" emissive="#ffc77a" emissiveIntensity={0} />
        </mesh>
      ))}
    </>
  )
}

interface PoolLoungeProps {
  zone: LoungeZone
  origin: { x: number; z: number }
  recline: number[]
  umbrellaOpen: boolean[]
  onToggleRecline: (i: number) => void
  onToggleUmbrella: (i: number) => void
}

export function PoolLounge({ zone, origin, recline, umbrellaOpen, onToggleRecline, onToggleUmbrella }: PoolLoungeProps) {
  const rot = zone.side === 'este' ? Math.PI / 2 : 0
  const pieces = zone.items.map((it: LoungeItem) => {
    const c = loungeWorld(zone, it.u, it.v)
    return { it, x: c.x - origin.x, z: c.z - origin.z }
  })
  // Pavimento de la ampliación: mismo nivel que la plataforma.
  const e = zone.ext
  return (
    <group>
      <mesh position={[e.x0 + (e.x1 - e.x0) / 2 - origin.x, 0.08, e.z0 + (e.z1 - e.z0) / 2 - origin.z]} castShadow={false} receiveShadow>
        <boxGeometry args={[e.x1 - e.x0, 0.16, e.z1 - e.z0]} />
        <meshStandardMaterial color="#f5f2ea" roughness={0.85} />
      </mesh>
      <WarmEdge zone={zone} origin={origin} />
      {pieces.map(({ it, x, z }) => {
        const r = it.kind === 'lounger' ? rot : rot
        return (
          <group key={it.id} position={[x, 0, z]} rotation={[0, r, 0]}>
            {it.kind === 'lounger' && <Lounger level={recline[it.index] ?? 0} onClick={() => onToggleRecline(it.index)} />}
            {it.kind === 'umbrella' && <Umbrella open={umbrellaOpen[it.index] ?? true} onClick={() => onToggleUmbrella(it.index)} />}
            {it.kind === 'sideTable' && <SideTable />}
            {it.kind === 'sofa' && <Sofa />}
            {it.kind === 'armchair' && <Armchair />}
            {it.kind === 'coffeeTable' && <CoffeeTable />}
            {it.kind === 'chest' && <Chest />}
            {it.kind === 'shower' && <Shower />}
          </group>
        )
      })}
      {/* Iluminación puntual: zona social, reposeras y ducha. Solo de noche. */}
      {pieces
        .filter(({ it }) => it.id === 'sofa' || it.id === 'shower' || it.id === 'lounger-1' || it.id === 'lounger-2')
        .map(({ it, x, z }) => (
          <NightLight key={`nl${it.id}`} position={[x, 2.4, z]} color="#ffd9a0" peak={0.7} distance={6} />
        ))}
    </group>
  )
}
