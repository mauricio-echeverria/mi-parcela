// Iluminación día/noche. Un único nivel (0 = día, 1 = noche) se interpola cada frame y alimenta
// luces, materiales emisivos, color del fondo y color del pasto. No se reconstruye la escena
// ni la cámara: solo cambian valores. Las luces puntuales de noche están siempre montadas
// (con intensidad 0 de día) para que el número de luces no cambie y no haya recompilación de shaders.

import { createContext, useContext, useMemo, useRef, type ReactNode, type RefObject } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { Stars } from '@react-three/drei'
import * as THREE from 'three'

export interface NightLevel {
  current: number
}

export const NightLevelContext = createContext<NightLevel>({ current: 0 })

export function useNightLevel() {
  return useContext(NightLevelContext)
}

/** Velocidad de la transición (1/s, aproximación exponencial). ~0.8 s para completar el cambio. */
const SPEED = 3.5
const DAY_BG = new THREE.Color('#dfe8ee')
const NIGHT_BG = new THREE.Color('#0b1020')
const SUN = new THREE.Color('#fff6e6')
const MOON = new THREE.Color('#9fb4ff')
const HEMI_SKY_DAY = new THREE.Color('#ffffff')
const HEMI_SKY_NIGHT = new THREE.Color('#2a3656')
const HEMI_GROUND_DAY = new THREE.Color('#8c7f6a')
const HEMI_GROUND_NIGHT = new THREE.Color('#1a1f2e')

/** Avanza el nivel hacia el objetivo y actualiza el fondo. Debe montarse una sola vez dentro del Canvas. */
export function NightAnimator({ night, level }: { night: boolean; level: NightLevel }) {
  const scene = useThree((s) => s.scene)
  const target = useRef(night)
  target.current = night
  useFrame((_, dt) => {
    const goal = target.current ? 1 : 0
    const diff = goal - level.current
    level.current = Math.abs(diff) < 0.001 ? goal : level.current + diff * Math.min(1, dt * SPEED)
    if (!(scene.background instanceof THREE.Color)) scene.background = new THREE.Color()
    ;(scene.background as THREE.Color).copy(DAY_BG).lerp(NIGHT_BG, level.current)
  })
  return null
}

/** Sol de día; luna de noche. Misma luz direccional con sombras, cambia de color e intensidad. */
export function SunAndMoon({ width, depth }: { width: number; depth: number }) {
  const level = useNightLevel()
  const dir = useRef<THREE.DirectionalLight>(null)
  const hemi = useRef<THREE.HemisphereLight>(null)
  const sc = useMemo(() => ({ x: width * 0.5, y: width * 0.9, z: depth * 0.3 }), [width, depth])
  useFrame(() => {
    const k = level.current
    if (dir.current) {
      dir.current.intensity = 1.9 + (0.7 - 1.9) * k
      dir.current.color.copy(SUN).lerp(MOON, k)
    }
    if (hemi.current) {
      hemi.current.intensity = 0.8 + (0.5 - 0.8) * k
      hemi.current.color.copy(HEMI_SKY_DAY).lerp(HEMI_SKY_NIGHT, k)
      hemi.current.groundColor.copy(HEMI_GROUND_DAY).lerp(HEMI_GROUND_NIGHT, k)
    }
  })
  return (
    <>
      <hemisphereLight ref={hemi} args={['#ffffff', '#8c7f6a', 0.8]} />
      <directionalLight
        ref={dir}
        position={[sc.x, sc.y, sc.z]}
        intensity={1.9}
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-camera-left={-width * 0.5}
        shadow-camera-right={width * 1.5}
        shadow-camera-top={depth * 1.5}
        shadow-camera-bottom={-depth * 0.5}
        shadow-camera-far={400}
      />
    </>
  )
}

/** Muestra su contenido solo en día o solo en noche (cambio al cruzar la mitad de la transición). */
export function WhenNight({ night, children }: { night: boolean; children: ReactNode }) {
  const level = useNightLevel()
  const ref = useRef<THREE.Group>(null)
  useFrame(() => {
    if (ref.current) ref.current.visible = night ? level.current > 0.5 : level.current <= 0.5
  })
  return <group ref={ref}>{children}</group>
}

/** Cielo estrellado del modo noche. */
export function NightSky() {
  return (
    <WhenNight night>
      <Stars radius={150} depth={60} count={1400} factor={3} saturation={0} fade speed={0} />
    </WhenNight>
  )
}

/** Hace variar la emisión de un material entre día y noche. */
export function useGlow(mat: RefObject<THREE.MeshStandardMaterial | null>, day: number, night: number) {
  const level = useNightLevel()
  useFrame(() => {
    if (mat.current) mat.current.emissiveIntensity = day + (night - day) * level.current
  })
}

/** Hace variar el color base de un material entre día y noche (por ejemplo, el pasto). */
export function useTint(mat: RefObject<THREE.MeshStandardMaterial | null>, day: string, night: string) {
  const level = useNightLevel()
  const dayC = useMemo(() => new THREE.Color(day), [day])
  const nightC = useMemo(() => new THREE.Color(night), [night])
  useFrame(() => {
    if (mat.current) mat.current.color.copy(dayC).lerp(nightC, level.current)
  })
}

/** Luz puntual cálida que solo se enciende de noche. Siempre montada para mantener constante el número de luces. */
export function NightLight({
  position,
  color = '#ffd9a0',
  peak,
  distance = 9,
}: {
  position: [number, number, number]
  color?: string
  peak: number
  distance?: number
}) {
  const level = useNightLevel()
  const ref = useRef<THREE.PointLight>(null)
  useFrame(() => {
    if (ref.current) ref.current.intensity = peak * level.current
  })
  return <pointLight ref={ref} position={position} color={color} intensity={0} distance={distance} decay={2} />
}

/** Caja con emisión que cambia entre día y noche (luminarias, bandas de luz). */
export function GlowBox({
  p,
  s,
  color,
  emissive,
  day = 0,
  night = 2,
}: {
  p: [number, number, number]
  s: [number, number, number]
  color: string
  emissive: string
  day?: number
  night?: number
}) {
  const ref = useRef<THREE.MeshStandardMaterial>(null)
  useGlow(ref, day, night)
  return (
    <mesh position={p} castShadow={false}>
      <boxGeometry args={s} />
      <meshStandardMaterial ref={ref} color={color} emissive={emissive} emissiveIntensity={day} roughness={0.4} />
    </mesh>
  )
}

/** Esfera luminosa (luminaria perimetral). */
export function GlowSphere({
  p,
  r,
  color,
  emissive,
  day = 0.4,
  night = 3,
}: {
  p: [number, number, number]
  r: number
  color: string
  emissive: string
  day?: number
  night?: number
}) {
  const ref = useRef<THREE.MeshStandardMaterial>(null)
  useGlow(ref, day, night)
  return (
    <mesh position={p} castShadow={false}>
      <sphereGeometry args={[r, 10, 8]} />
      <meshStandardMaterial ref={ref} color={color} emissive={emissive} emissiveIntensity={day} />
    </mesh>
  )
}

/** Vidrio de ventana: se ilumina desde dentro al anochecer. */
export function GlassPane({ width, height, color, opacity = 0.42 }: { width: number; height: number; color: string; opacity?: number }) {
  const ref = useRef<THREE.MeshStandardMaterial>(null)
  useGlow(ref, 0, 0.9)
  return (
    <mesh>
      <boxGeometry args={[width, height, 0.05]} />
      <meshStandardMaterial ref={ref} color={color} transparent opacity={opacity} roughness={0.05} metalness={0.1} emissive="#ffcf8a" emissiveIntensity={0} />
    </mesh>
  )
}
