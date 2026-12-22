import { test } from 'node:test'
import assert from 'node:assert/strict'
import { CaptureSession } from '../../src/export/session.ts'
import { CaptureAbort, CaptureFatal } from '../../src/export/channel.ts'
import { FakeScene, presetPose, rng, visual } from './fakeScene.ts'
import type { VisualState } from '../../src/export/protocol.ts'

/** Render lento: aplicación del estado entre 0 y 150 ms, cuadros de 5 a 40 ms y cuadros largos de 250 ms. */
function slowScene(seed: number, extra: Partial<ConstructorParameters<typeof FakeScene>[0]> = {}) {
  const r = rng(seed)
  return new FakeScene({
    commitDelay: () => r() * 150,
    frameMs: () => (r() < 0.08 ? 250 : 5 + r() * 35),
    cameraFrames: 3,
    ...extra,
  })
}

const SEQUENCE: Partial<VisualState>[] = [
  { preset: 'aerial' },
  { preset: 'top' },
  { view: '2d', preset: null },
  { preset: 'complex' },
  { preset: 'aerial' , night: true },
  { preset: 'gate' },
  { preset: 'access' },
  { preset: 'entrance' },
  { preset: 'parking', night: true },
  { preset: 'wic', floorView: 'upper', hideRoof: true },
  { preset: 'terrace', floorView: 'upper' },
  { scenarioId: 'B', preset: 'gate' },
  { scenarioId: 'B', preset: 'access' },
  { scenarioId: 'B', preset: 'top', rainLevel: 'intense', rainLayer: true },
  { scenarioId: 'B', preset: 'aerial', rainLevel: 'intense' },
]

/** Cámara que muestra la imagen capturada (contenido de la imagen simulada). */
const cameraInImage = (content: string) => content.split(':')[2]

test('sincronización: con render lento, cada imagen corresponde a la cámara y al estado de su solicitud', async () => {
  const scene = slowScene(1)
  const session = new CaptureSession(scene.host(), { timeoutMs: 5000, maxAttempts: 2 })
  try {
    for (const step of SEQUENCE) {
      const expected = visual(step)
      const { img, record } = await session.capture('Prueba', JSON.stringify(step), expected)
      assert.ok(img, `sin imagen: ${record.problems.join('; ')}`)
      assert.equal(record.result, 'correcta')
      const grab = scene.grabs.at(-1)!
      assert.equal(grab.requestId, record.requestId)
      if (expected.view === '3d') {
        assert.equal(cameraInImage(grab.content), presetPose(expected.preset!, expected.scenarioId).pos.join(','), `imagen con otra cámara en ${record.label}`)
        assert.deepEqual(record.cameraEffective, record.cameraExpected)
        assert.ok(grab.content.includes(`:${expected.night ? 1 : 0}:`), 'día/noche sin terminar al capturar')
      } else {
        assert.ok(grab.content.startsWith('2d:'))
      }
      assert.deepEqual(record.effectiveState, expected)
    }
    assert.equal(session.records.filter((r) => r.result !== 'correcta').length, 0)
  } finally {
    scene.stop()
  }
})

test('control: con la misma escena lenta, una espera fija captura imágenes de la solicitud anterior', async () => {
  // Reproduce el método anterior (escribir, esperar un tiempo fijo, capturar lo que haya) para demostrar que la
  // escena simulada sí provoca capturas congeladas; la prueba anterior pasa porque la sesión no depende del tiempo.
  const scene = slowScene(1)
  const host = scene.host()
  let wrong = 0
  try {
    for (const [i, step] of SEQUENCE.entries()) {
      const expected = visual(step)
      const id = `fijo-${i}`
      host.channel.open(id, expected)
      host.write(expected, id)
      await new Promise((r) => setTimeout(r, 60))
      const applied = scene.applied
      const ok =
        applied?.id === id &&
        (expected.view === '2d' || scene.camera.pos.join(',') === presetPose(expected.preset!, expected.scenarioId).pos.join(','))
      if (!ok) wrong++
    }
  } finally {
    scene.stop()
  }
  assert.ok(wrong >= 3, `la espera fija debería fallar varias veces en esta escena (fallos: ${wrong})`)
})

test('confirmaciones de solicitudes anteriores: se rechazan y se cuentan, sin afectar las capturas', async () => {
  const scene = slowScene(2, { carelessConfirm: true })
  const session = new CaptureSession(scene.host(), { timeoutMs: 5000, maxAttempts: 2 })
  try {
    for (const step of SEQUENCE.slice(0, 8)) {
      const { record } = await session.capture('Prueba', 'x', visual(step))
      assert.equal(record.result, 'correcta')
      assert.equal(scene.grabs.at(-1)!.requestId, record.requestId)
    }
    assert.ok(session.staleConfirmations > 0, 'la escena descuidada debería haber enviado confirmaciones antiguas')
  } finally {
    scene.stop()
  }
})

test('plazo vencido: la solicitud perdida se reintenta una vez con un id nuevo', async () => {
  const scene = slowScene(3, { dropRequests: new Set([1]) })
  const session = new CaptureSession(scene.host(), { timeoutMs: 2000, maxAttempts: 2 })
  try {
    const { img, record } = await session.capture('Prueba', 'acceso', visual({ preset: 'access' }))
    assert.ok(img, JSON.stringify(record.attempts))
    assert.equal(record.result, 'correcta')
    assert.equal(record.attempts.length, 2)
    assert.match(record.attempts[0].problems[0], /no confirmó/)
    assert.notEqual(record.attempts[0].requestId, record.attempts[1].requestId)
    assert.ok(record.warnings.some((w) => w.includes('reintento')))
  } finally {
    scene.stop()
  }
})

test('error persistente: se informa explícitamente y no se sustituye por la captura anterior', async () => {
  const scene = slowScene(4, { dropRequests: new Set([2, 3]) })
  const session = new CaptureSession(scene.host(), { timeoutMs: 2000, maxAttempts: 2 })
  try {
    const first = await session.capture('Prueba', 'portones', visual({ preset: 'gate' }))
    assert.equal(first.record.result, 'correcta')
    const failed = await session.capture('Prueba', 'acceso', visual({ preset: 'access' }))
    assert.equal(failed.img, null)
    assert.equal(failed.record.result, 'error')
    assert.equal(failed.record.attempts.length, 2)
    assert.match(failed.record.problems.join(' '), /no confirmó/)
    // La siguiente captura vuelve a funcionar y muestra su propia cámara.
    const next = await session.capture('Prueba', 'estacionamiento', visual({ preset: 'parking' }))
    assert.equal(next.record.result, 'correcta')
    assert.equal(cameraInImage(scene.grabs.at(-1)!.content), presetPose('parking', 'A').pos.join(','))
  } finally {
    scene.stop()
  }
})

test('imagen congelada: el renderizador devuelve la misma imagen con otra cámara y se rechaza', async () => {
  const scene = slowScene(5, { frozenRenderer: true })
  const session = new CaptureSession(scene.host(), { timeoutMs: 5000, maxAttempts: 2 })
  try {
    assert.equal((await session.capture('Prueba', 'portones', visual({ preset: 'gate' }))).record.result, 'correcta')
    const frozen = await session.capture('Prueba', 'acceso', visual({ preset: 'access' }))
    assert.equal(frozen.record.result, 'error')
    assert.equal(frozen.img, null)
    assert.match(frozen.record.problems.join(' '), /imagen congelada/)
  } finally {
    scene.stop()
  }
})

test('duplicado intencional: la misma solicitud se reutiliza sin volver a renderizar', async () => {
  const scene = slowScene(6)
  const session = new CaptureSession(scene.host(), { timeoutMs: 5000, maxAttempts: 2 })
  try {
    const a = await session.capture('Portada', 'aérea', visual({ preset: 'aerial' }))
    const writes = scene.writes
    const b = await session.capture('Resumen', 'aérea', visual({ preset: 'aerial' }))
    assert.equal(b.record.result, 'reutilizada')
    assert.equal(b.record.reusedFrom, a.record.requestId)
    assert.equal(b.img, a.img)
    assert.equal(scene.writes, writes, 'no debería volver a pedir la escena')
  } finally {
    scene.stop()
  }
})

test('imagen diurna negra: se rechaza y se reintenta', async () => {
  const scene = slowScene(7, { blackRequests: new Set([1]) })
  const session = new CaptureSession(scene.host(), { timeoutMs: 5000, maxAttempts: 2 })
  try {
    const { record } = await session.capture('Prueba', 'fachada', visual({ preset: 'facade' }))
    assert.equal(record.result, 'correcta')
    assert.equal(record.attempts.length, 2)
    assert.match(record.attempts[0].problems.join(' '), /imagen vacía/)
  } finally {
    scene.stop()
  }
})

test('cambio de terreno y transición 2D → 3D: la cámara del terreno nuevo, no la anterior', async () => {
  const scene = slowScene(8, { cameraFrames: 6 })
  const session = new CaptureSession(scene.host(), { timeoutMs: 5000, maxAttempts: 2 })
  try {
    await session.capture('Prueba', 'cenital A', visual({ preset: 'top' }))
    await session.capture('Prueba', 'plano A', visual({ view: '2d', preset: null }))
    // Tras el plano, la escena 3D vuelve a montarse: la cámara tarda el doble en llegar.
    const r = await session.capture('Prueba', 'conjunto A', visual({ preset: 'complex' }))
    assert.equal(r.record.result, 'correcta')
    assert.equal(cameraInImage(scene.grabs.at(-1)!.content), presetPose('complex', 'A').pos.join(','))
    const b = await session.capture('Prueba', 'conjunto B', visual({ scenarioId: 'B', preset: 'complex' }))
    assert.equal(b.record.result, 'correcta')
    assert.equal(cameraInImage(scene.grabs.at(-1)!.content), presetPose('complex', 'B').pos.join(','))
  } finally {
    scene.stop()
  }
})

test('cancelación: aborta la espera en curso sin capturar', async () => {
  const scene = slowScene(9, { dropRequests: new Set([1]) })
  const ctrl = new AbortController()
  const session = new CaptureSession(scene.host(), { timeoutMs: 60_000, maxAttempts: 2, signal: ctrl.signal })
  try {
    setTimeout(() => ctrl.abort(), 100)
    const t0 = performance.now()
    await assert.rejects(session.capture('Prueba', 'x', visual({ preset: 'pool' })), CaptureAbort)
    assert.ok(performance.now() - t0 < 2000, 'la cancelación no debe esperar el plazo')
    assert.equal(scene.grabs.length, 0)
  } finally {
    scene.stop()
  }
})

test('remontaje de la aplicación durante la exportación: se aborta sin reintentar', async () => {
  const scene = slowScene(10, { dropRequests: new Set([1]) })
  const session = new CaptureSession(scene.host(), { timeoutMs: 60_000, maxAttempts: 2 })
  try {
    setTimeout(() => {
      scene.epochValue++
      scene.channel.fail(new Error('La aplicación se desmontó durante la exportación.'))
    }, 100)
    await assert.rejects(session.capture('Prueba', 'x', visual({ preset: 'pool' })), CaptureFatal)
  } finally {
    scene.stop()
  }
})

test('exportaciones consecutivas: la segunda sesión obtiene las mismas cámaras y no acepta restos de la primera', async () => {
  const scene = slowScene(11)
  try {
    const cams: string[][] = []
    for (let run = 0; run < 2; run++) {
      const session = new CaptureSession(scene.host(), { timeoutMs: 5000, maxAttempts: 2 })
      const got: string[] = []
      for (const step of SEQUENCE.slice(0, 9)) {
        const { record } = await session.capture('Prueba', 'x', visual(step))
        assert.equal(record.result, 'correcta')
        assert.equal(scene.grabs.at(-1)!.requestId, record.requestId)
        got.push(scene.grabs.at(-1)!.content)
      }
      // Restauración al final de cada exportación (como driver.finish).
      assert.deepEqual(await session.restore(visual({ preset: 'complex' })), [])
      cams.push(got)
    }
    assert.deepEqual(cams[0], cams[1])
  } finally {
    scene.stop()
  }
})
