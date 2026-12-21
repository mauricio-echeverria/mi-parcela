import type { ReactNode } from 'react'
import type { ProjectApi } from '../../state/store'
import type { ElementId, ScenarioId } from '../../types'
import { ELEMENT_LABELS } from '../../logic/geometry'

interface Props {
  api: ProjectApi
  scenarioId: ScenarioId
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-2 border-b border-slate-200 pb-4">
      <h3 className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">{title}</h3>
      <div className="space-y-2">{children}</div>
    </section>
  )
}

function Num({
  label,
  value,
  onChange,
  step = 1,
  min,
  max,
  unit,
}: {
  label: string
  value: number
  onChange: (v: number) => void
  step?: number
  min?: number
  max?: number
  unit?: string
}) {
  return (
    <label className="flex items-center justify-between gap-2 text-sm">
      <span className="text-slate-700">{label}</span>
      <span className="flex items-center gap-1">
        <input
          type="number"
          className="w-24 rounded border border-slate-300 px-2 py-1 text-right tabular-nums"
          value={Number.isFinite(value) ? value : 0}
          step={step}
          min={min}
          max={max}
          onChange={(e) => {
            const n = Number(e.target.value)
            if (Number.isFinite(n)) onChange(n)
          }}
        />
        {unit && <span className="w-10 text-xs text-slate-500">{unit}</span>}
      </span>
    </label>
  )
}

function Sel<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: { v: T; l: string }[]; onChange: (v: T) => void }) {
  return (
    <label className="flex items-center justify-between gap-2 text-sm">
      <span className="text-slate-700">{label}</span>
      <select className="rounded border border-slate-300 px-2 py-1" value={value} onChange={(e) => onChange(e.target.value as T)}>
        {options.map((o) => (
          <option key={o.v} value={o.v}>
            {o.l}
          </option>
        ))}
      </select>
    </label>
  )
}

function Chk({ label, value, onChange }: { label: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex items-center justify-between gap-2 text-sm">
      <span className="text-slate-700">{label}</span>
      <input type="checkbox" checked={value} onChange={(e) => onChange(e.target.checked)} />
    </label>
  )
}

export function ConfigPanel({ api, scenarioId }: Props) {
  const { state, set, setPlacement } = api
  const s = state.shared
  const sc = state.scenarios[scenarioId]

  const placement = (id: ElementId, axis: 'x' | 'z', v: number) =>
    setPlacement(scenarioId, id, { ...sc.layout[id], [axis]: v })

  return (
    <div className="space-y-4 text-sm">
      <Section title={`Terreno (${sc.name})`}>
        <Num label="Frente (ancho)" value={sc.width} unit="m" min={20} onChange={(v) => set(`scenarios.${scenarioId}.width`, v)} />
        <Num label="Fondo" value={sc.depth} unit="m" min={20} onChange={(v) => set(`scenarios.${scenarioId}.depth`, v)} />
        <Num label="Precio del terreno" value={sc.landPricePerM2} unit="CLP/m²" step={500} min={0} onChange={(v) => set(`scenarios.${scenarioId}.landPricePerM2`, v)} />
        <Num label="Acceso vehicular (x)" value={sc.vehicleGateX} unit="m" step={0.5} min={0} max={sc.width} onChange={(v) => set(`scenarios.${scenarioId}.vehicleGateX`, v)} />
        <Num label="Acceso peatonal (x)" value={sc.pedestrianGateX} unit="m" step={0.5} min={0} max={sc.width} onChange={(v) => set(`scenarios.${scenarioId}.pedestrianGateX`, v)} />
      </Section>

      <Section title="Vivienda">
        <Num label="Superficie" value={s.house.area} unit="m²" min={60} step={5} onChange={(v) => set('shared.house.area', v)} />
        <Num label="Dormitorios" value={s.house.bedrooms} min={1} max={6} onChange={(v) => set('shared.house.bedrooms', v)} />
        <Num label="Baños" value={s.house.bathrooms} min={1} max={4} onChange={(v) => set('shared.house.bathrooms', v)} />
        <Num label="Ala social" value={Math.round(s.house.socialShare * 100)} unit="%" min={35} max={70} onChange={(v) => set('shared.house.socialShare', v / 100)} />
        <Num label="Altura de muros" value={s.house.wallHeight} unit="m" step={0.1} min={2.4} max={4} onChange={(v) => set('shared.house.wallHeight', v)} />
      </Section>

      <Section title="Materiales">
        <Sel
          label="Sistema constructivo"
          value={s.materials.system}
          options={[
            { v: 'metalcon', l: 'Metalcon' },
            { v: 'madera', l: 'Madera' },
            { v: 'sip', l: 'Paneles SIP' },
          ]}
          onChange={(v) => set('shared.materials.system', v)}
        />
        <Sel
          label="Terminación"
          value={s.materials.finish}
          options={[
            { v: 'economica', l: 'Económica' },
            { v: 'media', l: 'Media' },
            { v: 'superior', l: 'Superior' },
          ]}
          onChange={(v) => set('shared.materials.finish', v)}
        />
        <label className="flex items-center justify-between gap-2 text-sm">
          <span className="text-slate-700">Color de fachada</span>
          <input type="color" value={s.materials.facadeColor} onChange={(e) => set('shared.materials.facadeColor', e.target.value)} />
        </label>
        <label className="flex items-center justify-between gap-2 text-sm">
          <span className="text-slate-700">Color de cubierta</span>
          <input type="color" value={s.materials.roofColor} onChange={(e) => set('shared.materials.roofColor', e.target.value)} />
        </label>
        <Chk label="Acentos en madera" value={s.materials.woodAccents} onChange={(v) => set('shared.materials.woodAccents', v)} />
      </Section>

      <Section title="Piscina y quincho">
        <Num label="Piscina largo" value={s.pool.length} unit="m" min={3} step={0.5} onChange={(v) => set('shared.pool.length', v)} />
        <Num label="Piscina ancho" value={s.pool.width} unit="m" min={2} step={0.5} onChange={(v) => set('shared.pool.width', v)} />
        <Num label="Reposeras" value={s.pool.loungers} min={0} max={12} onChange={(v) => set('shared.pool.loungers', v)} />
        <Chk label="Iluminación de piscina" value={s.pool.lighting} onChange={(v) => set('shared.pool.lighting', v)} />
        <Num label="Superficie quincho" value={s.quincho.area} unit="m²" min={10} step={5} onChange={(v) => set('shared.quincho.area', v)} />
        <Chk label="Parrilla" value={s.quincho.grill} onChange={(v) => set('shared.quincho.grill', v)} />
        <Chk label="Mesón" value={s.quincho.counter} onChange={(v) => set('shared.quincho.counter', v)} />
      </Section>

      <Section title="Estacionamientos y cierre">
        <Num label="Estacionamientos" value={s.parking.spaces} min={1} max={12} onChange={(v) => set('shared.parking.spaces', v)} />
        <Num label="Techados" value={s.parking.covered} min={0} max={s.parking.spaces} onChange={(v) => set('shared.parking.covered', v)} />
        <Sel
          label="Cierre frontal"
          value={s.fence.frontType}
          options={[
            { v: 'metalico-decorativo', l: 'Metálico decorativo' },
            { v: 'malla-galvanizada', l: 'Malla galvanizada' },
            { v: 'muro-mixto', l: 'Muro mixto' },
          ]}
          onChange={(v) => set('shared.fence.frontType', v)}
        />
        <Sel
          label="Cierre lateral y fondo"
          value={s.fence.sideType}
          options={[
            { v: 'malla-galvanizada', l: 'Malla galvanizada' },
            { v: 'metalico', l: 'Metálico' },
          ]}
          onChange={(v) => set('shared.fence.sideType', v)}
        />
        <Num label="Cámaras" value={s.fence.cameras} min={0} max={20} onChange={(v) => set('shared.fence.cameras', v)} />
        <Chk label="Cerco vivo" value={s.vegetation.hedge} onChange={(v) => set('shared.vegetation.hedge', v)} />
        <Num label="Árboles" value={s.vegetation.trees} min={0} max={80} onChange={(v) => set('shared.vegetation.trees', v)} />
      </Section>

      <Section title="Energía solar">
        <Num label="Paneles" value={s.solar.panels} min={0} max={60} onChange={(v) => set('shared.solar.panels', v)} />
        <Num label="Potencia por panel" value={s.solar.panelWatts} unit="W" step={10} onChange={(v) => set('shared.solar.panelWatts', v)} />
        <Num label="Inversor" value={s.solar.inverterKw} unit="kW" min={1} step={0.5} onChange={(v) => set('shared.solar.inverterKw', v)} />
        <Num label="Baterías" value={s.solar.batteryKwh} unit="kWh" min={0} step={2.5} onChange={(v) => set('shared.solar.batteryKwh', v)} />
        <Chk label="Conexión a la red" value={s.solar.gridTie} onChange={(v) => set('shared.solar.gridTie', v)} />
        <Sel
          label="Ubicación"
          value={s.solar.location}
          options={[
            { v: 'roof-house', l: 'Techo de la casa' },
            { v: 'roof-parking', l: 'Cubierta de estacionamiento' },
            { v: 'ground', l: 'Instalación en terreno' },
          ]}
          onChange={(v) => set('shared.solar.location', v)}
        />
        <Num label="Inclinación" value={s.solar.tilt} unit="°" min={0} max={60} onChange={(v) => set('shared.solar.tilt', v)} />
        <Num label="Orientación (0 = norte)" value={s.solar.azimuth} unit="°" min={-90} max={90} onChange={(v) => set('shared.solar.azimuth', v)} />
      </Section>

      <Section title="Ubicación de elementos">
        {(['pool', 'quincho', 'parking', 'house'] as ElementId[]).map((id) => (
          <div key={id} className="space-y-1">
            <div className="text-xs font-medium text-slate-600">{ELEMENT_LABELS[id]}</div>
            <div className="flex gap-2">
              <Num label="x" value={Math.round(sc.layout[id].x * 10) / 10} unit="m" step={0.5} onChange={(v) => placement(id, 'x', v)} />
              <Num label="z" value={Math.round(sc.layout[id].z * 10) / 10} unit="m" step={0.5} onChange={(v) => placement(id, 'z', v)} />
            </div>
          </div>
        ))}
      </Section>

      <Section title="Ampliaciones futuras">
        <Num label="Ampliación de vivienda" value={s.future.houseExtensionArea} unit="m²" min={0} onChange={(v) => set('shared.future.houseExtensionArea', v)} />
        <Num label="Estacionamientos a techar" value={s.future.extraCoveredSpaces} min={0} onChange={(v) => set('shared.future.extraCoveredSpaces', v)} />
      </Section>
    </div>
  )
}
