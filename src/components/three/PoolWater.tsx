// Agua de la piscina: vaso con fondo, paredes y escalones sumergidos; superficie con shader propio
// (Fresnel, reflejos del entorno, ondulación animada, impactos de lluvia y perturbación de las boquillas);
// cáusticas sobre fondo y paredes; halo de las luminarias sumergidas de noche.
// Coordenadas locales al grupo de la piscina (ver Pool en Scene.tsx).
// Modelo: superficie a 0,05 m y fondo a -1,60 m (profundidad modelada de 1,65 m; no es un dato de proyecto).

import { useEffect, useMemo, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { useNightLevel } from './Lighting'
import { reportMotion, useMotionId } from './motion'
import { getWaterTextures } from './waterTextures'
import type { Quality } from '../../logic/vegetation'
import type { RainLevelId } from '../../logic/drainage'
import type { Rect } from '../../types'

export const WATER_TOP = 0.05
export const BASIN_FLOOR = -1.6
const DEPTH = WATER_TOP - BASIN_FLOOR
/** Tamaño de un módulo de cáusticas (m) y de una baldosa (m). */
const CAUSTIC_TILE = 1.8
const TILE_SIZE = 0.4
const QUARTER = Math.PI / 2

/** Parámetros por nivel de calidad. Los reflejos se renuevan cada `every` cuadros (y al cambiar día/noche); con `cube` 0 no se renderizan. */
export const WATER_QUALITY: Record<Quality, { cube: number; every: number; rings: number; normalLayers: number; wallCaustics: boolean; caustic2: boolean; wind: boolean; nozzles: boolean }> = {
  bajo: { cube: 0, every: 1, rings: 0, normalLayers: 1, wallCaustics: false, caustic2: false, wind: false, nozzles: false },
  medio: { cube: 128, every: 20, rings: 1, normalLayers: 2, wallCaustics: true, caustic2: false, wind: true, nozzles: true },
  alto: { cube: 256, every: 6, rings: 2, normalLayers: 2, wallCaustics: true, caustic2: true, wind: true, nozzles: true },
}

/** Intensidad de lluvia (0 a 1): densidad y amplitud de los impactos. */
export const RAIN_INTENSITY: Record<RainLevelId, number> = { none: 0, light: 0.3, moderate: 0.65, intense: 1 }

const SHALLOW = new THREE.Color('#5fd6e6')
const DEEP = new THREE.Color('#0d6f8c')
const SKY_DAY = new THREE.Color('#dfe8ee')
const SKY_NIGHT = new THREE.Color('#0b1020')
const BODY_TINT = new THREE.Color('#2fc6d6')
const WHITE = new THREE.Color('#ffffff')

const VERT = /* glsl */ `
varying vec3 vWorld;
varying vec2 vLocal;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorld = wp.xyz;
  vLocal = position.xz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`

const FRAG = /* glsl */ `
uniform float uTime;
uniform sampler2D uNormal;
uniform samplerCube uEnv;
uniform float uUseEnv;
uniform vec3 uSkyDay;
uniform vec3 uSkyNight;
uniform float uNight;
uniform float uRain;
uniform float uRings;
uniform float uNormalLayers;
uniform vec3 uTint;
uniform vec3 uLampColor;
uniform float uLampOn;
uniform vec2 uLamps[4];
uniform vec2 uNozzles[2];
uniform float uNozzleAmp;
uniform vec3 uSunDir;
uniform vec2 uWind;
uniform float uWindAmp;
varying vec3 vWorld;
varying vec2 vLocal;

float hash12(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
vec2 hash22(vec2 p) { return vec2(hash12(p), hash12(p + vec2(19.19, 7.73))); }

// Impactos de gota en una capa de celdas: cada celda tiene una gota con su propio instante.
// Devuelve la pendiente que el anillo aporta a la normal. La densidad depende de la lluvia.
vec2 rainLayer(vec2 p, float s, float seed, float rate) {
  vec2 g = p / s;
  vec2 id = floor(g);
  vec2 h = hash22(id + seed);
  vec2 c = (id + 0.3 + 0.4 * h) * s;
  float alive = step(hash12(id * 1.7 + seed + 3.1), uRain);
  float age = fract(uTime * rate + hash12(id + seed * 2.3));
  float R = age * 0.28 * s;
  float w = 0.024 + 0.03 * age;
  vec2 d = p - c;
  float r = length(d) + 1e-4;
  float e = r - R;
  float ring = exp(-(e * e) / (w * w)) * (1.0 - age) * alive;
  return (d / r) * (-2.0 * e / (w * w)) * ring * 0.0025;
}

void main() {
  float t = uTime;
  // Dos capas de normales que se desplazan contra el viento: ondulación suave, sin olas grandes.
  vec2 uvA = vLocal * 0.45 + uWind * t * 0.02 * (0.6 + uWindAmp);
  vec2 uvB = vLocal * 0.8 + vec2(0.37, 0.21) - uWind * t * 0.03;
  vec2 n = (texture2D(uNormal, uvA).xy * 2.0 - 1.0) * 0.5;
  n += (texture2D(uNormal, uvB).xy * 2.0 - 1.0) * 0.5 * step(1.5, uNormalLayers);
  n *= 0.22;
  // Perturbación cerca de las boquillas de retorno.
  for (int i = 0; i < 2; i++) {
    vec2 d = vLocal - uNozzles[i];
    float r = length(d) + 1e-4;
    float amp = uNozzleAmp * exp(-r * 1.6);
    n += (d / r) * (14.0 * cos(r * 14.0 - t * 5.0)) * amp * 0.004;
  }
  // Impactos de lluvia.
  n += rainLayer(vLocal, 0.8, 1.0, 0.22) * step(0.5, uRings);
  n += rainLayer(vLocal * 1.7 + 0.4, 0.8, 5.0, 0.31) * step(1.5, uRings);

  vec3 N = normalize(vec3(n.x, 1.0, n.y));
  vec3 V = normalize(cameraPosition - vWorld);
  vec3 R = reflect(-V, N);
  float ndv = max(dot(N, V), 0.0);
  float F = 0.02 + 0.98 * pow(1.0 - ndv, 5.0);

  vec3 sky = mix(uSkyDay, uSkyNight, uNight) * (0.85 + 0.15 * R.y);
  vec3 env = uUseEnv > 0.5 ? textureCube(uEnv, R).rgb : sky;

  // Absorción: el agua tiñe la vista de turquesa; de noche entra menos luz natural.
  vec3 body = uTint * (1.0 - 0.45 * uNight);
  vec3 col = body * (1.0 - 0.5 * F) + env * (0.05 + 0.3 * F);

  // Brillo del sol (solo de día) y halo de las luminarias sumergidas.
  float glint = pow(max(dot(R, normalize(uSunDir)), 0.0), 320.0) * (1.0 - uNight) * 1.8;
  col += vec3(1.0, 0.97, 0.9) * glint;
  float lampAcc = 0.0;
  for (int i = 0; i < 4; i++) {
    vec2 d = vLocal - uLamps[i];
    lampAcc += exp(-dot(d, d) * 0.35);
  }
  col += uLampColor * lampAcc * 0.16 * uLampOn * uNight;

  float alpha = clamp(0.42 + 0.45 * F, 0.0, 0.9);
  gl_FragColor = vec4(pow(max(col, vec3(0.0)), vec3(1.0 / 2.2)), alpha);
}
`

interface Props {
  /** Rectángulo del agua en coordenadas locales de la piscina. */
  water: Rect
  lighting: boolean
  lampColor: string
  quality: Quality
  rainLevel: RainLevelId
  /** Dirección hacia el sol en el marco de la escena. */
  sunDir: [number, number, number]
}

function causticFloorMaterial(map: THREE.Texture, opacity: number) {
  return new THREE.MeshBasicMaterial({ map, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity, toneMapped: false })
}

export function PoolWater({ water, lighting, lampColor, quality, rainLevel, sunDir }: Props) {
  const cfg = WATER_QUALITY[quality]
  const level = useNightLevel()
  const motion = useMotionId()
  const { gl, scene } = useThree()
  const tex = useMemo(() => getWaterTextures(), [])
  // Se usan números (no el objeto) como dependencias: el objeto se recrea en cada render de la escena.
  const { x0, z0, x1, z1 } = water
  const w = x1 - x0
  const h = z1 - z0
  const cx = (x0 + x1) / 2
  const cz = (z0 + z1) / 2
  const lc = useMemo(() => new THREE.Color(lampColor), [lampColor])

  // Reflejos del entorno: cubo renderizado desde el centro del agua, con renovación espaciada.
  const cube = useMemo(() => new THREE.WebGLCubeRenderTarget(cfg.cube || 16), [cfg.cube])
  const cubeCam = useMemo(() => new THREE.CubeCamera(0.1, 300, cube), [cube])
  useEffect(() => () => cube.dispose(), [cube])

  // Superficie: plano horizontal en coordenadas locales centradas.
  const surfGeo = useMemo(() => {
    const g = new THREE.PlaneGeometry(w, h)
    g.rotateX(-QUARTER)
    return g
  }, [w, h])
  useEffect(() => () => surfGeo.dispose(), [surfGeo])

  const lamps = useMemo(() => {
    const ins = 0.45
    return [
      [x0 + ins, z0 + ins],
      [x1 - ins, z0 + ins],
      [x0 + ins, z1 - ins],
      [x1 - ins, z1 - ins],
    ].map(([x, z]) => new THREE.Vector2(x - cx, z - cz))
  }, [x0, z0, x1, z1, cx, cz])

  // Boquillas de retorno en la pared este (las dos de la zona de descanso del lado opuesto).
  const nozzles = useMemo(
    () => [new THREE.Vector2(x1 - 0.04 - cx, z0 + 1.0 - cz), new THREE.Vector2(x1 - 0.04 - cx, z1 - 1.0 - cz)],
    [x1, z0, z1, cx, cz],
  )

  const surfMat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: VERT,
        fragmentShader: FRAG,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        uniforms: {
          uTime: { value: 0 },
          uNormal: { value: tex.normal },
          uEnv: { value: cube.texture },
          uUseEnv: { value: cfg.cube > 0 ? 1 : 0 },
          uSkyDay: { value: new THREE.Vector3(SKY_DAY.r, SKY_DAY.g, SKY_DAY.b) },
          uSkyNight: { value: new THREE.Vector3(SKY_NIGHT.r, SKY_NIGHT.g, SKY_NIGHT.b) },
          uNight: { value: 0 },
          uRain: { value: 0 },
          uRings: { value: cfg.rings },
          uNormalLayers: { value: cfg.normalLayers },
          uTint: { value: new THREE.Vector3(BODY_TINT.r, BODY_TINT.g, BODY_TINT.b) },
          uLampColor: { value: new THREE.Vector3(lc.r, lc.g, lc.b) },
          uLampOn: { value: 0 },
          uLamps: { value: lamps },
          uNozzles: { value: nozzles },
          uNozzleAmp: { value: cfg.nozzles ? 1 : 0 },
          uSunDir: { value: new THREE.Vector3(0, 1, 0) },
          uWind: { value: new THREE.Vector2(1, 0) },
          uWindAmp: { value: 0 },
        },
      }),
    // Solo se crea de nuevo si cambian la calidad, el terreno o el color; los valores animados van en useFrame.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [tex, cube, cfg, lamps, nozzles],
  )
  useEffect(() => () => surfMat.dispose(), [surfMat])

  // Materiales del vaso (baldosas) y de las paredes con absorción por profundidad.
  const floorMat = useMemo(() => {
    const t = tex.tile.clone()
    t.repeat.set(w / TILE_SIZE, h / TILE_SIZE)
    t.needsUpdate = true
    return new THREE.MeshStandardMaterial({ map: t, roughness: 0.55, metalness: 0 })
  }, [tex, w, h])
  const wallMat = useMemo(() => {
    const t = tex.tile.clone()
    t.needsUpdate = true
    return new THREE.MeshStandardMaterial({ map: t, vertexColors: true, roughness: 0.5, metalness: 0, side: THREE.DoubleSide })
  }, [tex])
  const stepMat = useMemo(() => {
    const t = tex.tile.clone()
    t.repeat.set(0.35 / TILE_SIZE, h / TILE_SIZE)
    t.needsUpdate = true
    return new THREE.MeshStandardMaterial({ map: t, roughness: 0.5, metalness: 0 })
  }, [tex, h])
  useEffect(() => () => { floorMat.dispose(); wallMat.dispose(); stepMat.dispose() }, [floorMat, wallMat, stepMat])

  // Paredes: geometría de color (absorción) y geometría de cáusticas (apagadas con la profundidad).
  const walls = useMemo(() => {
    const make = (len: number, px: number, pz: number, ry: number) => {
      const g = new THREE.PlaneGeometry(len, DEPTH)
      g.translate(0, BASIN_FLOOR + DEPTH / 2, 0)
      const pos = g.attributes.position
      const colors = new Float32Array(pos.count * 3)
      const fade = new Float32Array(pos.count * 3)
      for (let i = 0; i < pos.count; i++) {
        const t = Math.min(1, Math.max(0, (WATER_TOP - pos.getY(i)) / DEPTH))
        const c = SHALLOW.clone().lerp(DEEP, t)
        colors[i * 3] = c.r
        colors[i * 3 + 1] = c.g
        colors[i * 3 + 2] = c.b
        const k = Math.pow(1 - t, 1.2)
        fade[i * 3] = fade[i * 3 + 1] = fade[i * 3 + 2] = k
      }
      const color = g.clone()
      g.setAttribute('color', new THREE.BufferAttribute(colors, 3))
      color.setAttribute('color', new THREE.BufferAttribute(fade, 3))
      return { geo: g, causticGeo: color, px, pz, ry, len }
    }
    return [
      make(w, cx, z0, 0), // sur
      make(w, cx, z1, Math.PI), // norte
      make(h, x0, cz, QUARTER), // oeste
      make(h, x1, cz, -QUARTER), // este
    ]
  }, [w, h, cx, cz, x0, z0, x1, z1])
  useEffect(() => () => walls.forEach((x) => { x.geo.dispose(); x.causticGeo.dispose() }), [walls])

  // Cáusticas: capas aditivas que se desplazan sobre el fondo y las paredes.
  const causticA = useMemo(() => {
    const t = tex.caustic.clone()
    t.repeat.set(w / CAUSTIC_TILE, h / CAUSTIC_TILE)
    t.needsUpdate = true
    return t
  }, [tex, w, h])
  const causticB = useMemo(() => {
    const t = tex.caustic.clone()
    t.repeat.set((w / CAUSTIC_TILE) * 1.4, (h / CAUSTIC_TILE) * 1.4)
    t.needsUpdate = true
    return t
  }, [tex, w, h])
  const causticFloorA = useMemo(() => causticFloorMaterial(causticA, 0.5), [causticA])
  const causticFloorB = useMemo(() => causticFloorMaterial(causticB, 0.3), [causticB])
  const causticWallMats = useMemo(
    () =>
      walls.map((x) => {
        const t = tex.caustic.clone()
        t.repeat.set(x.len / CAUSTIC_TILE, DEPTH / CAUSTIC_TILE)
        t.needsUpdate = true
        const m = causticFloorMaterial(t, 0.3)
        m.vertexColors = true
        return m
      }),
    [walls, tex],
  )
  useEffect(
    () => () => {
      causticFloorA.dispose()
      causticFloorB.dispose()
      causticWallMats.forEach((m) => m.dispose())
    },
    [causticFloorA, causticFloorB, causticWallMats],
  )

  // Halo de las luminarias sumergidas: planos aditivos sobre el fondo, bajo cada luminaria.
  const glowMat = useMemo(() => {
    const m = causticFloorMaterial(tex.glow, 0)
    m.color.copy(lc)
    return m
  }, [tex, lc])
  useEffect(() => () => glowMat.dispose(), [glowMat])

  // Estado animado.
  const frame = useRef(0)
  const rainCur = useRef(0)
  const lastCubeNight = useRef(-1)
  const surf = useRef<THREE.Mesh>(null)
  const floorCausticA = useRef<THREE.Mesh>(null)
  const floorCausticB = useRef<THREE.Mesh>(null)
  const glowGroup = useRef<THREE.Group>(null)
  const sun = useMemo(() => new THREE.Vector3(), [])
  const rainTarget = RAIN_INTENSITY[rainLevel]

  useFrame((state, dt) => {
    const t = state.clock.elapsedTime
    const k = level.current
    rainCur.current += (rainTarget - rainCur.current) * Math.min(1, dt * 1.5)
    reportMotion(motion, 'lluvia sobre el agua', rainTarget - rainCur.current)
    const u = surfMat.uniforms
    u.uTime.value = t
    u.uNight.value = k
    u.uRain.value = rainCur.current
    u.uLampOn.value = lighting ? 1 : 0
    u.uLampColor.value.set(lc.r, lc.g, lc.b)
    u.uSunDir.value.copy(sun.set(sunDir[0], sunDir[1], sunDir[2]).normalize())
    // Viento suave: la dirección cambia despacio y la intensidad varía sin brusquedad.
    const th = 0.6 + 0.5 * Math.sin(t * 0.03)
    u.uWind.value.set(Math.cos(th), Math.sin(th))
    u.uWindAmp.value = cfg.wind ? 0.5 + 0.5 * Math.sin(t * 0.07 + 1.3) : 0

    // Reflejos: la superficie se oculta mientras se renderiza el cubo, para no reflejarse a sí misma.
    if (cfg.cube > 0) {
      frame.current++
      const changedDayNight = Math.abs(k - lastCubeNight.current) > 0.05
      if ((frame.current % cfg.every === 0 || changedDayNight) && surf.current) {
        // Sin recalcular sombras en cada cara del cubo: se usa el mapa de sombras del cuadro anterior.
        const autoUpdate = gl.shadowMap.autoUpdate
        gl.shadowMap.autoUpdate = false
        surf.current.visible = false
        cubeCam.update(gl, scene)
        surf.current.visible = true
        gl.shadowMap.autoUpdate = autoUpdate
        lastCubeNight.current = k
      }
    }

    // Cáusticas: de día con el sol; de noche con el color de las luminarias. La lluvia las atenúa.
    const dim = 1 - 0.35 * rainCur.current
    const dayOpacity = 0.5 * (1 - k) + (lighting ? 0.35 : 0) * k
    causticFloorA.opacity = dayOpacity * dim
    causticFloorA.color.copy(WHITE).lerp(lc, k)
    causticA.offset.set(t * 0.012, t * 0.008)
    causticFloorB.opacity = (0.3 * (1 - k) + (lighting ? 0.2 : 0) * k) * dim
    causticFloorB.color.copy(WHITE).lerp(lc, k)
    causticB.offset.set(-t * 0.009, t * 0.011)
    causticWallMats.forEach((m, i) => {
      m.opacity = (0.3 * (1 - k) + (lighting ? 0.25 : 0) * k) * dim
      m.color.copy(WHITE).lerp(lc, k)
      if (m.map) m.map.offset.set(t * 0.01 + i * 0.13, t * 0.006)
    })
    glowMat.opacity = lighting ? 0.9 * k : 0
    if (glowGroup.current) glowGroup.current.visible = lighting && k > 0.01
  })

  return (
    <group>
      {/* Fondo de baldosas y cáusticas encima */}
      <mesh position={[cx, BASIN_FLOOR, cz]} rotation={[-QUARTER, 0, 0]} receiveShadow material={floorMat}>
        <planeGeometry args={[w, h]} />
      </mesh>
      <mesh ref={floorCausticA} position={[cx, BASIN_FLOOR + 0.006, cz]} rotation={[-QUARTER, 0, 0]} renderOrder={1} material={causticFloorA}>
        <planeGeometry args={[w, h]} />
      </mesh>
      {cfg.caustic2 && (
        <mesh ref={floorCausticB} position={[cx, BASIN_FLOOR + 0.007, cz]} rotation={[-QUARTER, 0, 0]} renderOrder={1} material={causticFloorB}>
          <planeGeometry args={[w, h]} />
        </mesh>
      )}
      {/* Paredes con absorción por profundidad */}
      {walls.map((x, i) => (
        <group key={`wl${i}`} position={[x.px, 0, x.pz]} rotation={[0, x.ry, 0]}>
          <mesh geometry={x.geo} material={wallMat} receiveShadow />
          {cfg.wallCaustics && <mesh geometry={x.causticGeo} material={causticWallMats[i]} position={[0, 0, 0.004]} renderOrder={1} />}
        </group>
      ))}
      {/* Escalones sumergidos en la entrada (lado oeste) */}
      {[
        { a: x0, b: x0 + 0.35, top: -0.35 },
        { a: x0 + 0.35, b: x0 + 0.7, top: -0.7 },
      ].map((s, i) => {
        const hgt = s.top - BASIN_FLOOR
        return (
          <mesh key={`st${i}`} position={[(s.a + s.b) / 2, BASIN_FLOOR + hgt / 2, cz]} receiveShadow material={stepMat}>
            <boxGeometry args={[s.b - s.a, hgt, h]} />
          </mesh>
        )
      })}
      {/* Halo de luminarias sumergidas */}
      <group ref={glowGroup}>
        {lamps.map((p, i) => (
          <mesh key={`gl${i}`} position={[p.x + cx, BASIN_FLOOR + 0.01, p.y + cz]} rotation={[-QUARTER, 0, 0]} renderOrder={2} material={glowMat}>
            <planeGeometry args={[1.8, 1.8]} />
          </mesh>
        ))}
      </group>
      {/* Boquillas de retorno y skimmer (conceptuales) */}
      {[z0 + 1.0, z1 - 1.0].map((z, i) => (
        <group key={`bq${i}`}>
          <mesh position={[x1 - 0.04, -0.22, z]} rotation={[0, 0, QUARTER]}>
            <cylinderGeometry args={[0.05, 0.05, 0.08, 14]} />
            <meshStandardMaterial color="#e5e7eb" metalness={0.4} roughness={0.35} />
          </mesh>
          <mesh position={[x1 - 0.02, -0.22, z]}>
            <boxGeometry args={[0.02, 0.1, 0.1]} />
            <meshStandardMaterial color="#cbd5e1" metalness={0.4} roughness={0.4} />
          </mesh>
        </group>
      ))}
      <mesh position={[x0 + 1.2, -0.12, z1 - 0.03]}>
        <boxGeometry args={[0.5, 0.22, 0.06]} />
        <meshStandardMaterial color="#2b3137" metalness={0.3} roughness={0.5} />
      </mesh>
      {/* Desagüe de fondo con rejilla */}
      <mesh position={[cx, BASIN_FLOOR + 0.012, cz]} rotation={[-QUARTER, 0, 0]}>
        <circleGeometry args={[0.2, 20]} />
        <meshStandardMaterial color="#1f2327" metalness={0.5} roughness={0.5} />
      </mesh>
      {/* Superficie transparente, sobre el fondo */}
      <mesh ref={surf} geometry={surfGeo} material={surfMat} position={[cx, WATER_TOP, cz]} renderOrder={3} />
      {/* Cubo de reflejos (calidad media y alta) */}
      {cfg.cube > 0 && <primitive object={cubeCam} position={[cx, 1.2, cz]} />}
    </group>
  )
}
