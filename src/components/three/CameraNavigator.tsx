import { useEffect, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import type { Selectable } from '../../logic/info'

/**
 * Navegación libre del visor arquitectónico. Complementa a OrbitControls (que sigue siendo el único
 * sistema de órbita, paneo y zoom): aquí solo se añaden el teclado (WASD, Q/E, F, R, Escape),
 * el enfoque de elementos con vuelo suave y la distancia calculada desde el tamaño del objeto.
 *
 * Sin personajes ni física: la cámara se mueve libremente y solo se impide que baje de la altura mínima.
 */

/** Punto de impacto de un doble clic sobre la escena (coordenadas de mundo). */
export interface FocusHit {
  point: THREE.Vector3
  object: THREE.Object3D
  instanceId?: number
}

/** Enlace mutable entre la escena (que registra grupos y recibe dobles clics) y el navegador. */
export interface FocusLink {
  registry: Partial<Record<Selectable, THREE.Object3D | null>>
  focusHit: ((hit: FocusHit) => void) | null
}

export const createFocusLink = (): FocusLink => ({ registry: {}, focusHit: null })

/** Altura mínima de la cámara: evita atravesar el suelo con el teclado. */
const MIN_CAMERA_Y = 0.25
/** Duración del vuelo de enfoque, en segundos. */
const FLIGHT_SECONDS = 0.9
/** Distancia relativa para encuadrar una esfera de radio r en un campo de 45° (r / sen(22,5°)). */
const FIT = 2.6
/** Radio máximo del encuadre tras doble clic sobre superficies grandes (m). */
const DBL_CLICK_MAX_RADIUS = 12

const MOVE_KEYS = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyQ', 'KeyE']

type Ctl = {
  target: THREE.Vector3
  update: () => void
  addEventListener: (type: 'start', fn: () => void) => void
  removeEventListener: (type: 'start', fn: () => void) => void
}

interface Flight {
  t: number
  fromP: THREE.Vector3
  toP: THREE.Vector3
  fromT: THREE.Vector3
  toT: THREE.Vector3
}

const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2)

/** Radio de la esfera que envuelve un objeto (en coordenadas de mundo). */
function radiusOf(obj: THREE.Object3D, instanceId?: number): number {
  if (instanceId !== undefined && obj instanceof THREE.InstancedMesh) {
    const geo = obj.geometry
    if (!geo.boundingSphere) geo.computeBoundingSphere()
    const inst = new THREE.Matrix4()
    obj.getMatrixAt(instanceId, inst)
    const s = new THREE.Matrix4().multiplyMatrices(obj.matrixWorld, inst).getMaxScaleOnAxis()
    return Math.max(0.15, (geo.boundingSphere?.radius ?? 0.5) * s)
  }
  const box = new THREE.Box3().setFromObject(obj)
  if (box.isEmpty()) return 0.5
  return Math.max(0.15, box.getSize(new THREE.Vector3()).length() / 2)
}

interface NavigatorProps {
  link: FocusLink
  /** Elemento seleccionado en la interfaz (para F y el botón «Enfocar elemento»). */
  selected: Selectable | null
  /** Cambia cada vez que se pide enfocar el elemento seleccionado desde la interfaz. */
  focusNonce: number
  onSelect: (s: Selectable | null) => void
  /** Restaura la cámara al último preset elegido (tecla R). */
  onRestore: () => void
  /** Exportación PDF en curso: sin vuelos ni desplazamiento de teclado (la cámara la controla la exportación). */
  locked?: boolean
}

export function CameraNavigator({ link, selected, focusNonce, onSelect, onRestore, locked = false }: NavigatorProps) {
  const camera = useThree((s) => s.camera)
  const controls = useThree((s) => s.controls) as unknown as Ctl | null
  const keys = useRef(new Set<string>())
  const vel = useRef(new THREE.Vector3())
  const flight = useRef<Flight | null>(null)
  // Últimos valores de las props para los manejadores de eventos globales.
  const latest = useRef({ selected, onSelect, onRestore })
  useEffect(() => {
    latest.current = { selected, onSelect, onRestore }
  })

  const cancelFlight = () => {
    flight.current = null
  }

  /** Vuelo suave hacia un punto, conservando la dirección actual de la mirada. */
  const flyTo = (center: THREE.Vector3, radius: number) => {
    if (!controls) return
    const from = controls.target.clone()
    const dir = camera.position.clone().sub(from)
    if (dir.lengthSq() < 1e-6) dir.set(0, 0.35, 1)
    dir.normalize()
    // Distancia proporcional al tamaño del objeto: un tornillo y una casa no se encuadran igual.
    const dist = THREE.MathUtils.clamp(radius * FIT, 0.9, 140)
    const toP = center.clone().addScaledVector(dir, dist)
    if (toP.y < MIN_CAMERA_Y) toP.y = MIN_CAMERA_Y
    flight.current = { t: 0, fromP: camera.position.clone(), toP, fromT: from, toT: center.clone() }
  }

  const focusObject = (obj: THREE.Object3D) => {
    const box = new THREE.Box3().setFromObject(obj)
    if (box.isEmpty()) return
    const center = box.getCenter(new THREE.Vector3())
    flyTo(center, radiusOf(obj))
  }

  const focusSelected = () => {
    const sel = latest.current.selected
    const obj = sel ? link.registry[sel] : null
    if (obj) focusObject(obj)
  }

  // Doble clic sobre cualquier geometría: enfoca el punto tocado, con distancia según el objeto tocado.
  useEffect(() => {
    link.focusHit = (hit) => {
      if (!controls) return
      // Un doble clic sobre una superficie grande (césped, terreno) no debe alejar la cámara a toda la parcela:
      // el radio se limita; los elementos pequeños conservan su tamaño real.
      flyTo(hit.point.clone(), Math.min(radiusOf(hit.object, hit.instanceId), DBL_CLICK_MAX_RADIUS))
    }
    return () => {
      link.focusHit = null
    }
  }, [link, controls, camera])

  // Enfoque pedido desde la interfaz (botón «Enfocar elemento»).
  useEffect(() => {
    if (focusNonce > 0) focusSelected()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusNonce])

  // Teclado. Se ignora mientras el foco esté en campos de texto o con teclas modificadoras (atajos del sistema).
  useEffect(() => {
    const typing = (t: EventTarget | null) =>
      t instanceof HTMLElement && (t.isContentEditable || t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT')
    const down = (e: KeyboardEvent) => {
      if (typing(e.target) || e.ctrlKey || e.metaKey || e.altKey) return
      if (MOVE_KEYS.includes(e.code)) {
        e.preventDefault()
        keys.current.add(e.code)
        cancelFlight()
        return
      }
      if (e.repeat) return
      if (e.code === 'KeyF') {
        focusSelected()
      } else if (e.code === 'KeyR') {
        cancelFlight()
        latest.current.onRestore()
      } else if (e.code === 'Escape') {
        cancelFlight()
        latest.current.onSelect(null)
      }
    }
    const up = (e: KeyboardEvent) => keys.current.delete(e.code)
    const clear = () => keys.current.clear()
    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    window.addEventListener('blur', clear)
    return () => {
      window.removeEventListener('keydown', down)
      window.removeEventListener('keyup', up)
      window.removeEventListener('blur', clear)
      keys.current.clear()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [link, controls, camera])

  // Cualquier arrastre con el ratón cancela un vuelo en curso.
  useEffect(() => {
    if (!controls) return
    controls.addEventListener('start', cancelFlight)
    return () => controls.removeEventListener('start', cancelFlight)
  }, [controls])

  useFrame((_, dt) => {
    if (!controls) return
    if (locked) {
      flight.current = null
      keys.current.clear()
      vel.current.set(0, 0, 0)
      return
    }
    const step = Math.min(dt, 0.05)
    const tgt = controls.target

    if (flight.current) {
      const f = flight.current
      f.t = Math.min(1, f.t + step / FLIGHT_SECONDS)
      const k = easeInOut(f.t)
      camera.position.lerpVectors(f.fromP, f.toP, k)
      tgt.lerpVectors(f.fromT, f.toT, k)
      if (f.t >= 1) flight.current = null
    }

    // Desplazamiento de teclado, relativo a la mirada horizontal de la cámara, con aceleración suave.
    const pressed = keys.current
    const want = new THREE.Vector3()
    if (pressed.size > 0) {
      const fwd = new THREE.Vector3()
      camera.getWorldDirection(fwd)
      fwd.y = 0
      if (fwd.lengthSq() > 1e-6) fwd.normalize()
      const right = new THREE.Vector3().crossVectors(fwd, new THREE.Vector3(0, 1, 0)).normalize()
      want.addScaledVector(fwd, (pressed.has('KeyW') ? 1 : 0) - (pressed.has('KeyS') ? 1 : 0))
      want.addScaledVector(right, (pressed.has('KeyD') ? 1 : 0) - (pressed.has('KeyA') ? 1 : 0))
      want.y += (pressed.has('KeyE') ? 1 : 0) - (pressed.has('KeyQ') ? 1 : 0)
      if (want.lengthSq() > 0) {
        // Velocidad según la distancia al punto de mirada: fina cerca, rápida desde lejos.
        const dist = camera.position.distanceTo(tgt)
        want.normalize().multiplyScalar(THREE.MathUtils.clamp(dist * 0.6, 0.25, 60))
      }
    }
    vel.current.lerp(want, 1 - Math.exp(-10 * step))
    if (vel.current.lengthSq() > 1e-8) {
      const d = vel.current.clone().multiplyScalar(step)
      camera.position.add(d)
      tgt.add(d)
    }

    // Altura mínima: la cámara no atraviesa el suelo; el punto de mirada sube con ella.
    if (camera.position.y < MIN_CAMERA_Y) {
      const lift = MIN_CAMERA_Y - camera.position.y
      camera.position.y += lift
      tgt.y += lift
    }
    controls.update()
  })

  return null
}
