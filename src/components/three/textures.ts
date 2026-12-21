// Texturas procedurales generadas en canvas. No requieren archivos ni descargas externas.

import * as THREE from 'three'

const cache = new Map<string, THREE.CanvasTexture>()

function canvasTexture(key: string, size: number, draw: (ctx: CanvasRenderingContext2D, s: number) => void, repeat: [number, number]) {
  const hit = cache.get(key)
  if (hit) return hit
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')!
  draw(ctx, size)
  const tex = new THREE.CanvasTexture(canvas)
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping
  tex.repeat.set(repeat[0], repeat[1])
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 4
  cache.set(key, tex)
  return tex
}

/** Tablas de madera verticales. */
export function woodTexture(repeat: [number, number] = [1, 1]) {
  return canvasTexture(
    'wood',
    256,
    (ctx, s) => {
      ctx.fillStyle = '#b08457'
      ctx.fillRect(0, 0, s, s)
      const planks = 8
      for (let i = 0; i < planks; i++) {
        const x = (i * s) / planks
        ctx.fillStyle = i % 2 ? '#a57a4d' : '#b98d5f'
        ctx.fillRect(x, 0, s / planks, s)
        ctx.fillStyle = 'rgba(60,35,15,0.35)'
        ctx.fillRect(x, 0, 2, s)
        for (let k = 0; k < 40; k++) {
          ctx.fillStyle = `rgba(90,55,25,${0.05 + Math.random() * 0.08})`
          ctx.fillRect(x + Math.random() * (s / planks), Math.random() * s, 1, 10 + Math.random() * 40)
        }
      }
    },
    repeat,
  )
}

/** Pasto con ruido verde. */
export function lawnTexture(repeat: [number, number]) {
  return canvasTexture(
    'lawn',
    256,
    (ctx, s) => {
      ctx.fillStyle = '#8fae6b'
      ctx.fillRect(0, 0, s, s)
      // Manchas suaves de tono: evitan una superficie uniforme a distancia.
      for (let i = 0; i < 14; i++) {
        const x = Math.random() * s
        const y = Math.random() * s
        const r = 30 + Math.random() * 60
        const g = ctx.createRadialGradient(x, y, 0, x, y, r)
        const light = Math.random() < 0.5
        g.addColorStop(0, light ? 'rgba(170,200,110,0.18)' : 'rgba(70,100,50,0.16)')
        g.addColorStop(1, 'rgba(0,0,0,0)')
        ctx.fillStyle = g
        ctx.fillRect(x - r, y - r, r * 2, r * 2)
      }
      for (let i = 0; i < 2600; i++) {
        const g = 120 + Math.floor(Math.random() * 60)
        ctx.fillStyle = `rgba(${60 + Math.random() * 30},${g},${50 + Math.random() * 20},0.35)`
        ctx.fillRect(Math.random() * s, Math.random() * s, 2, 2)
      }
    },
    repeat,
  )
}

/** Corteza: surcos verticales irregulares y grietas. Se tiñe con el color de cada especie. */
export function barkTexture(repeat: [number, number]) {
  return canvasTexture(
    'bark',
    256,
    (ctx, s) => {
      ctx.fillStyle = '#8a7a68'
      ctx.fillRect(0, 0, s, s)
      for (let i = 0; i < 60; i++) {
        const x = Math.random() * s
        const w = 2 + Math.random() * 6
        const v = 90 + Math.floor(Math.random() * 70)
        ctx.fillStyle = `rgba(${v},${v - 14},${v - 30},${0.25 + Math.random() * 0.35})`
        ctx.beginPath()
        ctx.moveTo(x, 0)
        for (let y = 0; y <= s; y += 16) ctx.lineTo(x + (Math.random() - 0.5) * 5, y)
        ctx.lineTo(x + w, s)
        ctx.lineTo(x + w + (Math.random() - 0.5) * 4, 0)
        ctx.fill()
      }
      for (let i = 0; i < 90; i++) {
        ctx.fillStyle = `rgba(40,30,22,${0.25 + Math.random() * 0.3})`
        ctx.fillRect(Math.random() * s, Math.random() * s, 1 + Math.random() * 2, 6 + Math.random() * 18)
      }
    },
    repeat,
  )
}

/** Gravilla o maicillo para caminos vehiculares y de jardín. */
export function gravelTexture(repeat: [number, number]) {
  return canvasTexture(
    'gravel',
    256,
    (ctx, s) => {
      ctx.fillStyle = '#c9b28a'
      ctx.fillRect(0, 0, s, s)
      for (let i = 0; i < 2200; i++) {
        const v = 150 + Math.floor(Math.random() * 90)
        ctx.fillStyle = `rgba(${v},${v - 20},${v - 50},0.55)`
        ctx.fillRect(Math.random() * s, Math.random() * s, 2, 2)
      }
    },
    repeat,
  )
}

/** Asfalto o pavimento de estacionamiento. */
export function asphaltTexture(repeat: [number, number]) {
  return canvasTexture(
    'asphalt',
    256,
    (ctx, s) => {
      ctx.fillStyle = '#5b6066'
      ctx.fillRect(0, 0, s, s)
      for (let i = 0; i < 2500; i++) {
        const v = 70 + Math.floor(Math.random() * 60)
        ctx.fillStyle = `rgba(${v},${v},${v + 4},0.5)`
        ctx.fillRect(Math.random() * s, Math.random() * s, 1.5, 1.5)
      }
    },
    repeat,
  )
}

/** Baldosas de pavimento para caminos peatonales y piso interior. */
export function pavingTexture(repeat: [number, number], tone: '#e7e2d6' | '#cfd6dc' = '#e7e2d6') {
  return canvasTexture(
    `paving-${tone}`,
    256,
    (ctx, s) => {
      ctx.fillStyle = tone
      ctx.fillRect(0, 0, s, s)
      ctx.strokeStyle = 'rgba(90,85,75,0.35)'
      ctx.lineWidth = 3
      ctx.strokeRect(0, 0, s, s)
    },
    repeat,
  )
}

/** Madera de piso interior, con tono algo más claro. */
export function floorWoodTexture(repeat: [number, number]) {
  return canvasTexture(
    'floorwood',
    256,
    (ctx, s) => {
      const strips = 12
      for (let i = 0; i < strips; i++) {
        ctx.fillStyle = i % 2 ? '#c99a6a' : '#bd8c5c'
        ctx.fillRect((i * s) / strips, 0, s / strips, s)
      }
    },
    repeat,
  )
}

/** Porcelanato exterior antideslizante con apariencia de madera: tablones con juntas finas y grano sutil. */
export function porcelainWoodTexture(repeat: [number, number]) {
  return canvasTexture(
    'porcelainwood',
    512,
    (ctx, s) => {
      const planks = 8
      const ph = s / planks
      for (let i = 0; i < planks; i++) {
        const tone = i % 2 ? '#b98a5a' : '#c39665'
        ctx.fillStyle = tone
        ctx.fillRect(0, i * ph, s, ph)
        // Vetas suaves con variación por tablón
        for (let k = 0; k < 14; k++) {
          ctx.fillStyle = `rgba(90,55,25,${0.05 + ((k * 37 + i * 11) % 7) * 0.01})`
          const y = i * ph + ((k * 53) % 100) / 100 * ph
          ctx.fillRect(0, y, s, 1.2)
        }
        // Junta entre tablones y junta de cabecera desplazada
        ctx.fillStyle = '#6b4a2e'
        ctx.fillRect(0, i * ph, s, 2)
        const head = ((i * 97) % 180) / 180 * s
        ctx.fillRect(head, i * ph, 2, ph)
      }
    },
    repeat,
  )
}

/** Estuco de fachada: base blanca con granulado fino, sin patrones repetidos visibles. */
export function stuccoTexture(repeat: [number, number]) {
  return canvasTexture(
    'stucco',
    256,
    (ctx, s) => {
      ctx.fillStyle = '#f1efe9'
      ctx.fillRect(0, 0, s, s)
      for (let k = 0; k < 2400; k++) {
        const g = 200 + Math.floor(Math.random() * 45)
        ctx.fillStyle = `rgba(${g},${g - 2},${g - 6},${0.05 + Math.random() * 0.1})`
        ctx.fillRect(Math.random() * s, Math.random() * s, 1 + Math.random() * 2, 1 + Math.random() * 2)
      }
    },
    repeat,
  )
}

/** Hormigón prefabricado liso y gris claro: grano fino, manchas suaves y líneas tenues de encofrado. */
export function concreteTexture(repeat: [number, number]) {
  const base = canvasTexture(
    'concrete',
    256,
    (ctx, s) => {
      ctx.fillStyle = '#e8e8e2'
      ctx.fillRect(0, 0, s, s)
      for (let k = 0; k < 900; k++) {
        const v = Math.random()
        ctx.fillStyle = v > 0.5 ? `rgba(255,255,255,${0.05 + Math.random() * 0.08})` : `rgba(90,90,85,${0.03 + Math.random() * 0.05})`
        ctx.fillRect(Math.random() * s, Math.random() * s, 1 + Math.random() * 2, 1 + Math.random() * 2)
      }
      ctx.fillStyle = 'rgba(120,120,115,0.12)'
      for (let y = 0; y < s; y += s / 4) ctx.fillRect(0, y, s, 1.5)
    },
    [1, 1],
  )
  const key = `concrete:${repeat[0].toFixed(2)}:${repeat[1].toFixed(2)}`
  const hit = cache.get(key)
  if (hit) return hit
  const tex = base.clone()
  tex.repeat.set(repeat[0], repeat[1])
  tex.needsUpdate = true
  cache.set(key, tex)
  return tex
}

/** Rótulo discreto sobre fondo transparente (por ejemplo, un nombre sobre un elemento). */
export function labelTexture(text: string) {
  const key = `label:${text}`
  const hit = cache.get(key)
  if (hit) return hit
  const canvas = document.createElement('canvas')
  canvas.width = 512
  canvas.height = 128
  const ctx = canvas.getContext('2d')!
  ctx.clearRect(0, 0, 512, 128)
  ctx.fillStyle = '#e5e7eb'
  ctx.font = '600 84px system-ui, sans-serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  // La escena se refleja en z (scale -1), así que el texto se dibuja espejado para leerse desde la calle.
  ctx.save()
  ctx.translate(512, 0)
  ctx.scale(-1, 1)
  ctx.fillText(text, 256, 68)
  ctx.restore()
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 4
  cache.set(key, tex)
  return tex
}
