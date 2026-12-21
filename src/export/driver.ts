import { captureBridge, rasterizeSvg, type CameraState } from './capture'
import type { ExportDriver, ExportState } from './pdf'

/**
 * Driver de la aplicación para la exportación: cambia el estado con las mismas órdenes que usa la interfaz,
 * espera a que la escena termine de dibujarse y restaura el estado y la cámara del usuario al final.
 */
export interface AppAccess {
  /** Estado actual de la aplicación (última render). */
  read(): ExportState
  /** Aplica un cambio parcial y lo confirma en el DOM de inmediato. */
  write(patch: Partial<ExportState>): void
  /** Contenedor del visor, donde está el plano 2D. */
  root(): HTMLElement | null
}

/** Espera (con sondeo) a que aparezca un elemento; falla si no aparece a tiempo. */
async function waitFor<T>(get: () => T | null, timeoutMs: number, what: string): Promise<T> {
  const start = performance.now()
  for (;;) {
    const value = get()
    if (value) return value
    if (performance.now() - start > timeoutMs) throw new Error(`${what} no apareció a tiempo.`)
    await wait(100)
  }
}

const wait = (ms: number) => new Promise<void>((r) => window.setTimeout(r, ms))
const frame = () => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r())))

const waitForScene = (timeoutMs: number) => waitFor(() => captureBridge.grab, timeoutMs, 'La escena 3D')

export function createAppDriver(access: AppAccess): ExportDriver {
  let savedCamera: CameraState | null = null
  const settle = async (view: string) => {
    await frame()
    await wait(120)
    if (view !== '2d') {
      await waitForScene(20000)
      // Un cuadro más para que la cámara y el sombreado queden estables antes de capturar.
      await frame()
      await wait(450)
    } else {
      await waitFor(() => access.root()?.querySelector('svg') ?? null, 8000, 'El plano 2D')
      await frame()
    }
  }
  return {
    snapshot() {
      savedCamera = captureBridge.camera?.get() ?? null
      return access.read()
    },
    async apply(patch) {
      const before = access.read()
      access.write(patch)
      await settle(patch.view ?? access.read().view)
      // El paso día/noche se anima cuadro a cuadro: se espera a que termine antes de capturar.
      if (patch.night !== undefined && patch.night !== before.night && (patch.view ?? before.view) !== '2d') {
        await wait(1500)
        await frame()
      }
    },
    async grabScene(scale) {
      const grab = captureBridge.grab
      if (!grab) throw new Error('La escena 3D no está disponible.')
      const result = grab(scale)
      if (!result) throw new Error('La escena 3D no entregó imagen.')
      return result
    },
    async grabPlan(scale) {
      const svgs = Array.from(access.root()?.querySelectorAll('svg') ?? [])
      let best: SVGSVGElement | null = null
      let bestArea = 0
      for (const svg of svgs) {
        const r = svg.getBoundingClientRect()
        if (r.width * r.height > bestArea) {
          best = svg
          bestArea = r.width * r.height
        }
      }
      if (!best) throw new Error(`El plano 2D no está disponible (SVG encontrados: ${svgs.length}).`)
      return rasterizeSvg(best, scale)
    },
    async restore(original) {
      access.write(original)
      await settle(original.view)
      if (original.view !== '2d' && savedCamera) captureBridge.camera?.set(savedCamera)
    },
  }
}
