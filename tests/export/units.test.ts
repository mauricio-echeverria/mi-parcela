import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readinessProblems, stateMismatches, cameraProblem, type SceneReport } from '../../src/export/protocol.ts'
import { CaptureAbort, CaptureFatal, CaptureTimeout, RequestChannel } from '../../src/export/channel.ts'
import { colorDistance, colorSignature, COLOR_TOLERANCE, emptinessProblem, judgeDuplicate, statsFromGray, hamming, type CaptureFingerprint } from '../../src/export/validate.ts'
import { constrainToOrbit, decideCamera, orbitLimits } from '../../src/components/three/cameraCommand.ts'
import { runWithRestore } from '../../src/export/orchestrate.ts'
import { visual } from './fakeScene.ts'

const pose = { pos: [10, 5, -20] as [number, number, number], target: [0, 1, 0] as [number, number, number], up: [0, 1, 0] as [number, number, number] }
const fwd = (() => {
  const d = [pose.target[0] - pose.pos[0], pose.target[1] - pose.pos[1], pose.target[2] - pose.pos[2]]
  const l = Math.hypot(...d)
  return d.map((v) => v / l) as [number, number, number]
})()

function report(over: Partial<SceneReport> = {}): SceneReport {
  return {
    requestId: 'r1',
    kind: '3d',
    state: visual(),
    camera: { expected: pose, effective: pose, forward: fwd },
    nightLevel: 0,
    busy: [],
    measureLabels: 4,
    measuresExpected: 4,
    infoPoints: 0,
    framesSettled: 3,
    ...over,
  }
}

// --- Protocolo -------------------------------------------------------------------------------------------------

test('protocolo: un informe correcto no tiene problemas', () => {
  assert.deepEqual(readinessProblems(visual(), 'r1', report()), [])
})

test('protocolo: un informe de una solicitud anterior nunca sirve', () => {
  const p = readinessProblems(visual(), 'r2', report())
  assert.equal(p.length, 1)
  assert.match(p[0], /r1/)
})

test('protocolo: detecta cada campo del estado visual que no coincide', () => {
  const fields: [string, unknown][] = [
    ['scenarioId', 'B'], ['distribution', 'V1'], ['preset', 'aerial'], ['floorView', 'upper'], ['hideRoof', true],
    ['night', true], ['rainLevel', 'intense'], ['rainLayer', true], ['rainImproved', true], ['season', 'invierno'],
    ['quality', 'alto'], ['showMeasures', false], ['showInfo', true], ['quinchoMode', 'ambiente'], ['umbrellaOpen', [false, false]],
  ]
  for (const [k, v] of fields) {
    const mism = stateMismatches(visual(), visual({ [k]: v }))
    assert.equal(mism.length, 1, k)
    assert.ok(mism[0].startsWith(`${k}:`), k)
  }
})

test('protocolo: en 2D solo cuentan terreno, distribución, vista y cotas', () => {
  const exp = visual({ view: '2d', preset: null })
  assert.deepEqual(stateMismatches(exp, { ...exp, night: true, preset: 'aerial' }), [])
  assert.equal(stateMismatches(exp, { ...exp, scenarioId: 'B' }).length, 1)
})

test('protocolo: cámara fuera de tolerancia (posición, objetivo, orientación, vertical)', () => {
  const ok = { expected: pose, effective: pose, forward: fwd }
  assert.equal(cameraProblem(ok, 'facade'), null)
  assert.match(cameraProblem({ ...ok, effective: { ...pose, pos: [10, 5, -19] } }, 'facade')!, /posición/)
  assert.match(cameraProblem({ ...ok, effective: { ...pose, target: [0, 1, 0.5] } }, 'facade')!, /objetivo/)
  assert.match(cameraProblem({ ...ok, forward: [1, 0, 0] }, 'facade')!, /orientación/)
  assert.match(cameraProblem({ ...ok, effective: { ...pose, up: [0, 0, -1] } }, 'facade')!, /vertical/)
  assert.match(cameraProblem({ ...ok, expected: null }, 'facade')!, /no tiene posición/)
  assert.equal(cameraProblem({ ...ok, expected: null }, 'free'), null)
})

test('protocolo: espera la transición día/noche y las animaciones; cotas según lo que entra en la imagen', () => {
  const night = visual({ night: true })
  assert.match(readinessProblems(night, 'r1', report({ state: night, nightLevel: 0.6 })).join(), /día\/noche/)
  assert.deepEqual(readinessProblems(night, 'r1', report({ state: night, nightLevel: 1 })), [])
  assert.match(readinessProblems(visual(), 'r1', report({ busy: ['puerta de la bodega'] })).join(), /puerta de la bodega/)
  // 3D: las cotas de la imagen salen de la lista de la escena; las etiquetas HTML de la interfaz no bloquean.
  assert.deepEqual(readinessProblems(visual(), 'r1', report({ measureLabels: 2 })), [])
  assert.deepEqual(readinessProblems(visual(), 'r1', report({ infoPoints: 2 })), [])
  const clean = visual({ showMeasures: false })
  assert.match(readinessProblems(clean, 'r1', report({ state: clean, measuresExpected: 4 })).join(), /cotas/)
  assert.deepEqual(readinessProblems(clean, 'r1', report({ state: clean, measuresExpected: 0, measureLabels: 3 })), [])
  assert.match(readinessProblems(visual(), 'r1', report({ measuresExpected: 0 })).join(), /cotas/)
  // 2D: las cotas son parte del SVG capturado y se cuentan.
  const plan = visual({ view: '2d', preset: null })
  assert.match(readinessProblems(plan, 'r1', report({ kind: '2d', state: plan, measureLabels: 2, measuresExpected: 4 })).join(), /cotas del plano: 2 de 4/)
  assert.deepEqual(readinessProblems(plan, 'r1', report({ kind: '2d', state: plan, measureLabels: 4, measuresExpected: 4 })), [])
})

// --- Canal -----------------------------------------------------------------------------------------------------

test('canal: confirma solo la solicitud activa y cuenta las antiguas', async () => {
  const ch = new RequestChannel<unknown, { requestId: string }>()
  ch.open('a', null)
  ch.open('b', null)
  assert.equal(ch.confirm({ requestId: 'a' }), false)
  assert.equal(ch.staleConfirmations, 1)
  const waiting = ch.wait('b', 1000)
  assert.equal(ch.confirm({ requestId: 'b' }), true)
  assert.equal((await waiting).requestId, 'b')
})

test('canal: plazo vencido con el último motivo informado por la escena', async () => {
  const ch = new RequestChannel<unknown, { requestId: string }>()
  ch.open('a', null)
  ch.progress('a', ['cámara a 3 m'])
  await assert.rejects(ch.wait('a', 30), (e: unknown) => e instanceof CaptureTimeout && /cámara a 3 m/.test(e.message))
})

test('canal: cancelación y fallo (desmontaje) rechazan la espera al momento', async () => {
  const ch = new RequestChannel<unknown, { requestId: string }>()
  ch.open('a', null)
  const ctrl = new AbortController()
  const w = ch.wait('a', 60_000, ctrl.signal)
  ctrl.abort()
  await assert.rejects(w, CaptureAbort)
  ch.open('b', null)
  const w2 = ch.wait('b', 60_000)
  ch.fail(new Error('desmontada'))
  await assert.rejects(w2, /desmontada/)
})

// --- Validación de imágenes ------------------------------------------------------------------------------------

const gray = (fn: (i: number) => number) => Array.from({ length: 576 }, (_, i) => fn(i))

test('validación: imagen uniforme o negra de día es defectuosa', () => {
  assert.match(emptinessProblem(statsFromGray(gray(() => 0)), false)!, /uniforme/)
  assert.match(emptinessProblem(statsFromGray(gray((i) => (i % 2 ? 6 : 18))), false)!, /negra/)
  assert.equal(emptinessProblem(statsFromGray(gray((i) => (i % 7) * 30)), false), null)
})

test('validación: una escena nocturna oscura con luces es correcta; un lienzo negro no', () => {
  // Media muy baja, pero con algunas luces encendidas: noche bien iluminada.
  const nightWithLights = statsFromGray(gray((i) => (i % 97 === 0 ? 220 : 8)))
  assert.ok(nightWithLights.mean < 15)
  assert.equal(emptinessProblem(nightWithLights, true), null)
  assert.match(emptinessProblem(statsFromGray(gray(() => 0)), true)!, /uniforme/)
})

test('validación: huella perceptual estable y distancia de Hamming', () => {
  const a = statsFromGray(gray((i) => (i * 37) % 255)).phash
  assert.equal(a.length, 144)
  assert.equal(hamming(a, a), 0)
  const b = statsFromGray(gray((i) => 255 - ((i * 37) % 255))).phash
  assert.ok(hamming(a, b) > 200)
})

test('validación: duplicados según el contexto (intencional, sutil, inesperado y congelado)', () => {
  const ph = 'a'.repeat(144)
  const fp = (id: string, over: Partial<ReturnType<typeof visual>>, p = pose): CaptureFingerprint => ({ requestId: id, label: id, state: visual(over), pose: p, phash: ph })
  const aerial = fp('1', { preset: 'aerial' })
  assert.equal(judgeDuplicate(fp('2', { preset: 'aerial' }), [aerial]).kind, 'intentional')
  assert.equal(judgeDuplicate(fp('2', { preset: 'aerial', rainImproved: true }), [aerial]).kind, 'minor')
  const other = { ...pose, pos: [40, 5, -20] as [number, number, number] }
  const v = judgeDuplicate(fp('2', { preset: 'access' }, other), [aerial])
  assert.equal(v.kind, 'unexpected')
  if (v.kind === 'unexpected') assert.equal(v.frozen, true)
  const night = judgeDuplicate(fp('3', { preset: 'aerial', night: true }), [aerial, { ...fp('x', { preset: 'top' }, other), phash: 'f'.repeat(144) }])
  assert.equal(night.kind, 'unexpected')
  if (night.kind === 'unexpected') assert.equal(night.frozen, false)
  assert.equal(judgeDuplicate({ ...fp('4', { preset: 'pool' }, other), phash: 'b'.repeat(144) }, [aerial]).kind, 'none')
})

test('validación: una capa de color con la misma luminancia no es la misma imagen', () => {
  // Césped (90, 140, 60) y la capa de acumulación verde sobre él: luminancia casi igual, color distinto.
  const rgba = (r: number, g: number, b: number) => Uint8Array.from({ length: 32 * 18 * 4 }, (_, i) => [r, g, b, 255][i % 4])
  const lawn = colorSignature(rgba(90, 140, 60), 32, 18)
  const layer = colorSignature(rgba(64, 158, 76), 32, 18)
  assert.equal(lawn.length, 8 * 6 * 6)
  assert.equal(colorDistance(lawn, lawn), 0)
  assert.ok(colorDistance(lawn, layer) > COLOR_TOLERANCE)
  const ph = 'a'.repeat(144)
  const top = { requestId: '1', label: 'cenital', state: visual({ preset: 'top' }), pose, phash: ph, color: lawn }
  const withLayer = { requestId: '2', label: 'capa', state: visual({ preset: 'top', rainLayer: true }), pose, phash: ph, color: layer }
  assert.equal(judgeDuplicate(withLayer, [top]).kind, 'none')
  // La misma capa sin color visible sigue siendo un duplicado inesperado (capa no dibujada).
  assert.equal(judgeDuplicate({ ...withLayer, color: lawn }, [top]).kind, 'unexpected')
})

test('validación: la misma cámara interior en el otro terreno es una diferencia sutil, no un error', () => {
  const ph = 'c'.repeat(144)
  const poseA = { pos: [20, 4, -30] as [number, number, number], target: [21, 4, -31] as [number, number, number], up: [0, 1, 0] as [number, number, number] }
  const poseB = { pos: [55, 4, -60] as [number, number, number], target: [56, 4, -61] as [number, number, number], up: [0, 1, 0] as [number, number, number] }
  const wicA = { requestId: '1', label: 'wic A', state: visual({ preset: 'wic', scenarioId: 'A' }), pose: poseA, phash: ph }
  const wicB = { requestId: '2', label: 'wic B', state: visual({ preset: 'wic', scenarioId: 'B' }), pose: poseB, phash: ph }
  assert.equal(judgeDuplicate(wicB, [wicA]).kind, 'minor')
  // Otra cámara en el otro terreno con la misma imagen sí es un error.
  const bathB = { ...wicB, state: visual({ preset: 'bath', scenarioId: 'B' }) }
  assert.equal(judgeDuplicate(bathB, [wicA]).kind, 'unexpected')
  // Y la misma cámara en el otro terreno, pero de noche, también.
  assert.equal(judgeDuplicate({ ...wicB, state: visual({ preset: 'wic', scenarioId: 'B', night: true }) }, [wicA]).kind, 'unexpected')
})

// --- Cámara (CameraRig) ----------------------------------------------------------------------------------------

test('cámara: sin controles todavía se espera y la orden no se consume', () => {
  assert.equal(decideCamera(null, { preset: 'complex', nonce: 1 }, false, true), 'wait')
})

test('cámara: de 2D a 3D una orden nueva coloca el preset aunque haya cámara guardada (fallo de la página 6)', () => {
  // Antes: la cenital quedaba guardada al pasar a 2D y, al volver, se restauraba en lugar de «Conjunto».
  const last = { preset: 'top', nonce: 4 }
  assert.equal(decideCamera(last, { preset: 'complex', nonce: 5 }, true, true), 'preset')
})

test('cámara: cambio solo de terreno o remontaje sin orden nueva restaura la cámara guardada', () => {
  const last = { preset: 'facade', nonce: 7 }
  assert.equal(decideCamera(last, { preset: 'facade', nonce: 7 }, true, true), 'restore')
  assert.equal(decideCamera(last, { preset: 'facade', nonce: 7 }, true, false), 'preset')
})

test('cámara: el mismo preset pedido de nuevo (exportaciones consecutivas, tecla R) se vuelve a colocar', () => {
  const last = { preset: 'aerial', nonce: 9 }
  assert.equal(decideCamera(last, { preset: 'aerial', nonce: 10 }, true, true), 'preset')
})

// --- Restauración --------------------------------------------------------------------------------------------

function fakeDriver() {
  const calls: string[] = []
  return {
    calls,
    driver: {
      snapshot: () => ({ escenario: 'A', vista: '3d' }),
      start: () => {
        calls.push('start')
        return 'sesión'
      },
      finish: async (original: { escenario: string }, session: string) => {
        calls.push(`finish:${original.escenario}:${session}`)
        return ['aviso']
      },
    },
  }
}

test('restauración: se ejecuta una vez tras terminar bien, y entrega sus avisos', async () => {
  const { calls, driver } = fakeDriver()
  let warnings: string[] = []
  const r = await runWithRestore(driver, undefined, async () => 'pdf', (_r, w) => (warnings = w))
  assert.equal(r, 'pdf')
  assert.deepEqual(calls, ['start', 'finish:A:sesión'])
  assert.deepEqual(warnings, ['aviso'])
})

for (const [name, error] of [
  ['cancelación', new CaptureAbort()],
  ['error de captura', new Error('captura fallida')],
  ['plazo vencido', new CaptureTimeout(1000, [])],
  ['error del PDF', new TypeError('jsPDF falló')],
  ['remontaje', new CaptureFatal('La aplicación se reinició')],
] as const) {
  test(`restauración: también tras ${name}, y el error se propaga`, async () => {
    const { calls, driver } = fakeDriver()
    await assert.rejects(
      runWithRestore(driver, undefined, async () => {
        throw error
      }),
      (e: unknown) => e === error,
    )
    assert.deepEqual(calls, ['start', 'finish:A:sesión'])
  })
}

test('cámara: la cenital efectiva coincide con la medida en el navegador (límite polar de OrbitControls)', () => {
  // Terreno A (50 × 100): preset cenital en coordenadas del mundo y cámara efectiva medida en Chrome.
  const top = { pos: [25, 105, -50.01] as [number, number, number], target: [25, 0, -50] as [number, number, number], up: [0, 0, -1] as [number, number, number] }
  const c = constrainToOrbit(top, orbitLimits(100))
  const measured = [25, 104.97900117608411, -52.09986001232326]
  assert.ok(Math.hypot(...c.pos.map((v, i) => v - measured[i])) < 1e-6, c.pos.join(','))
  // Una vista oblicua normal no cambia.
  const facade = { pos: [30, 4.5, -10] as [number, number, number], target: [20, 1.6, -27] as [number, number, number], up: [0, 1, 0] as [number, number, number] }
  const f = constrainToOrbit(facade, orbitLimits(100)).pos
  assert.ok(Math.hypot(...f.map((v, i) => v - facade.pos[i])) < 1e-9)
})
