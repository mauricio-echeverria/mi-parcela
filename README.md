# Mi Parcela

Visualizador web local para planificar de forma conceptual una vivienda con piscina, quincho, estacionamiento cubierto y elementos de paisajismo en una parcela. Permite comparar dos terrenos en 3D, revisar medidas y puntos informativos, simular lluvia y drenaje, y exportar un dossier PDF.

> **Planificación conceptual.** Las dimensiones son provisionales y no reemplazan un proyecto de arquitectura, un cálculo estructural ni una validación normativa. Ver [Estado y limitaciones](#estado-y-limitaciones).

## Tecnologías

- React 19 y TypeScript 5.9.
- Vite 8 como servidor de desarrollo y empaquetador.
- Three.js 0.187 con @react-three/fiber 9 y @react-three/drei 10 para la escena 3D.
- Tailwind CSS 4 para la interfaz.
- jsPDF 4 para generar el dossier PDF en el navegador.

No requiere backend, base de datos, servicios externos ni credenciales. Los modelos 3D son procedurales (geometría generada en código y texturas canvas); no hay archivos de modelos binarios en el repositorio.

## Requisitos

- Node.js 20.19 o superior (o 22.12 o superior).
- npm.
- Un navegador con WebGL (Chrome, Edge, Firefox o Safari recientes).

## Instalación y ejecución local

Con el script incluido (instala dependencias si faltan, verifica Node y abre el navegador):

```bash
./levantar.sh
```

Opciones del script: `--reinstalar` (reinstala dependencias), `--puerto N` (puerto distinto de 5173) y `--build` (solo genera la versión de producción).

Manualmente:

```bash
npm install
npm run dev
```

Luego abrir http://localhost:5173.

## Comandos

| Comando | Qué hace |
| --- | --- |
| `npm run dev` | Servidor de desarrollo en el puerto 5173. |
| `npm run typecheck` | Verificación de tipos (`tsc -b`). |
| `npm run build` | Verificación de tipos y build de producción en `dist/`. |
| `npm run preview` | Sirve la versión de producción generada. |
| `./levantar.sh` | Instala, verifica Node y levanta el servidor de desarrollo. |

No hay suite de pruebas automatizadas. Las validaciones del proyecto son `typecheck`, `build` y revisión visual de las vistas.

## Escenarios

Ambos terrenos comparten la configuración de la vivienda y de los elementos, pero cada uno tiene su propia distribución de áreas libres, accesos y estacionamiento.

| Escenario | Terreno | Distribución |
| --- | --- | --- |
| **Media hectárea** (A) | 50 × 100 m | V2 (inicial), con vivienda en L hacia la calle, quincho al norte de la piscina y estacionamiento junto al cierre occidental. |
| **Una hectárea** (B) | 100 × 100 m | V2 (inicial), con vivienda centrada en el frente, piscina y quincho al este y franja oeste reservada. |

La distribución V1 se conserva solo como referencia.

## Funcionalidades implementadas

**Escena 3D y navegación**

- Cámaras por categoría (conjunto, aérea, fachada, piscina, quincho, acceso, estacionamiento, bodega, segundo piso, terrazas, agua, rincón botánico, nivel humano y cenital).
- Día y noche, calidad gráfica (bajo, medio y alto), estaciones de vegetación y selector de planta (ambas, primer o segundo piso).
- Interior de la vivienda sin techos y cubierta oculta.
- Controles de la barra superior: **Medidas** (regla) y **Puntos de información** («i»), independientes y guardados en el navegador.

**Vivienda y elementos**

- Vivienda en L de 200 m² con segundo piso parcial propuesto.
- Piscina de 8 × 4 m con terraza perimetral, cierre de seguridad con puerta y luces configurables.
- Agua de la piscina con superficie transparente, reflejos del entorno, ondulación, impactos de lluvia, cáusticas, escalones sumergidos y halo de luminarias de noche.
- Terraza de descanso con 4 reposeras reclinables, 2 quitasoles, sofá, sillones, mesas, baúl y ducha exterior.
- Quincho de 30 m² con interior de reunión y ambiente.
- Estacionamiento para cuatro vehículos techado, con maniobras validadas.
- Cierre interior de la zona vehicular con puerta peatonal.
- Bodega de herramientas, almacenamiento de agua, rincón botánico y paisajismo mediterráneo.

**Lluvia y drenaje**

- Simulación de lluvia leve, moderada e intensa sobre una malla de 0,5 m, con balance de masa y dos planes de drenaje propuestos por terreno.

**Plano 2D**

- Plano con cotas, medición manual y arrastre de elementos. Las cotas siguen el interruptor **Medidas**.

**Exportación**

- **Exportar imagen**: captura PNG de la escena 3D o SVG del plano 2D, con o sin medidas según la vista actual.
- **Exportar PDF**: dossier de anteproyecto conceptual con capturas, datos y medidas. Las medidas se incluyen siempre, independientemente del interruptor visual.

**Interfaz**

- Navegador de cámaras, panel de información plegable con resumen del terreno y fichas por elemento.

**Presupuesto**

- La lógica financiera existe en `src/logic/budget.ts` y `src/components/ui/BudgetPanel.tsx`, pero **está oculta de la interfaz principal** por decisión del propietario. Se conserva en el código para retomarla más adelante.

## Persistencia

- El estado del proyecto se guarda en `localStorage` con la clave `mi-parcela:v1`.
- Las preferencias de **Medidas** y **Puntos de información** se guardan en `miParcela.medidas` y `miParcela.puntosInfo` (valor `1` o `0`). Por defecto ambas están activadas.
- Los controles de lluvia, puerta, cámara y calidad son estado de la sesión y no se guardan.
- No hay exportación ni importación de archivos JSON en la versión actual.

## Estructura del proyecto

```
AGENTS.md              reglas permanentes del proyecto
CLAUDE.md              notas operativas (comandos, capturas, PDF)
PROJECT_CONTEXT.md     contexto y estado actual
DESIGN_DECISIONS.md    decisiones confirmadas, propuestas y temporales
CHANGELOG.md           registro de cambios
ROADMAP.md             próximas versiones
levantar.sh            arranque local con verificaciones
src/
  config/              valores por defecto, dimensiones y precios de referencia
  logic/               geometría, maniobras, lluvia y drenaje, vegetación,
                       validaciones, presupuesto (sin React ni Three.js)
  state/               estado central, migraciones y persistencia
  export/              generación del PDF y control de capturas
  components/
    plan2d/            plano 2D (SVG)
    three/             escena 3D (React Three Fiber): vivienda, piscina, agua,
                       quincho, paisajismo, drenaje y cámaras
    ui/                paneles de información, lluvia, exportación y configuración
  App.tsx              barra superior, cámaras y estado de la interfaz
  types.ts             tipos del dominio
public/                favicon
```

Antes de hacer cambios, leer [AGENTS.md](AGENTS.md) y [PROJECT_CONTEXT.md](PROJECT_CONTEXT.md).

## Estado actual y limitaciones

- **Versión:** 0.1.0 (publicación inicial). Ver [CHANGELOG.md](CHANGELOG.md) para el detalle de los cambios.
- **Conceptual:** dimensiones, materiales, mobiliario y equipamiento son provisionales y están marcados como tales en la interfaz y en el PDF.
- **Seguridad:** el cierre de la piscina y las rejas son propuestas conceptuales. No reemplazan una cubierta certificada ni la validación profesional.
- **Presupuesto y costos:** oculto de la interfaz principal; no hay precios en las nuevas propuestas.
- **Profundidad de la piscina:** no definida como dato de proyecto. El agua usa el fondo modelado (1,65 m) solo como representación visual.
- **Drenaje:** el modelo no incluye la ampliación pavimentada de la terraza de descanso ni simula rebalse de la piscina.
- **Rendimiento:** el agua usa un cubo de reflejos que se renueva con poca frecuencia. Las mediciones de este proyecto se hicieron con renderizado por software; no reflejan el rendimiento en una GPU real.
- **Pozo de agua:** oculto porque el sistema de agua no está definido.
- **Advertencias de validación conocidas:** el segundo piso parcial duplica el dormitorio principal y el baño en suite de la planta baja; la interfaz lo advierte y el propietario debe decidir.
- **Sin pruebas automatizadas:** la validación es por tipos, build y revisión visual.

## Advertencia

Las dimensiones de la vivienda y de los elementos son referenciales. Cualquier decisión de construcción debe validarse con un arquitecto, un calculista y proveedores competentes.
