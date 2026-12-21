# AGENTS.md — Reglas de desarrollo de Mi Parcela

Documento principal de reglas para cualquier agente de desarrollo (Claude Code u otro) que trabaje en este proyecto. `CLAUDE.md` remite a este archivo y solo agrega notas operativas de Claude Code.

Antes de cualquier cambio, leer este archivo, `PROJECT_CONTEXT.md` y `DESIGN_DECISIONS.md`.

## 1. Propósito

Mi Parcela es un proyecto personal de diseño y visualización arquitectónica. Evoluciona según las decisiones del propietario. Sirve para diseñar una vivienda, verla en 2D y 3D, analizar su distribución y conocer sus dimensiones reales antes de avanzar hacia planificación constructiva o financiera.

El diseño es conceptual y evolutivo. **No es un plano profesional aprobado para construcción.**

## 2. Escenarios obligatorios

El proyecto mantiene siempre dos escenarios, funcionales en todas las etapas:

| Escenario | Nombre visible | Identificador interno | Dimensiones iniciales | Perímetro inicial |
|---|---|---|---|---|
| A | Media hectárea (5.000 m²) | `A` | 50 × 100 m | 300 m |
| B | Una hectárea (10.000 m²) | `B` | 100 × 100 m | 400 m |

El identificador interno sigue siendo `A`/`B` porque cambiarlo afectaría la persistencia guardada. Un cambio de identificador exige una migración y una decisión registrada en `DESIGN_DECISIONS.md`.

## 3. Regla principal de sincronización

- La vivienda y sus características arquitectónicas son **compartidas** por ambos escenarios (`ProjectState.shared`).
- Un cambio solicitado por el propietario se aplica en **ambos** escenarios, salvo que indique expresamente que corresponde a uno solo.
- Ejemplos: si la casa pasa de 150 a 200 m², ambos terrenos muestran 200 m². Un dormitorio nuevo, un cambio de piscina, de fachada o de paneles solares se aplica en ambos.
- No implementar dos versiones separadas de la misma vivienda. Usar componentes, geometrías y configuración compartidas.
- Las dimensiones físicas de las construcciones compartidas **no** cambian automáticamente al cambiar de terreno. Un terreno más grande no agranda la casa.

## 4. Características independientes por terreno

Cada escenario puede tener su propia configuración de: dimensiones del terreno, orientación, ubicación de la vivienda, piscina, quincho y estacionamientos, caminos, accesos, jardines, vegetación, distribución de áreas libres y longitud del cierre perimetral.

Esas configuraciones viven en `ScenarioConfig` (`layout`, `vehicleGateX`, `pedestrianGateX`, dimensiones). Si un cambio afecta solo a un terreno, documentar el motivo en `DESIGN_DECISIONS.md` y en el resumen de la entrega.

### 4.2 Drenaje y lluvias intensas (regla permanente)

- Toda modificación de la parcela (construcciones, pavimentos, cotas, cierre, accesos, jardines o plantaciones) debe considerar el drenaje. Antes de cerrar el cambio, revisar la simulación de lluvia (`src/logic/drainage.ts`) con intensidad moderada e intensa, y `drainageIssues`, en **ambos** terrenos.
- Ninguna descarga hacia terrenos vecinos ni hacia la piscina. Los excedentes salen solo a la calle, por la ruta controlada o por los portones.
- Mantener al menos 1 m entre el jardín de lluvia y el recinto de la piscina, y no invadir áreas reservadas para ampliación.
- Los parámetros de drenaje son supuestos de trabajo explícitos. No se presentan como estudio hidráulico validado.

### 4.1 Distribuciones independientes por terreno (regla permanente)

- Compartir componentes arquitectónicos **no** significa compartir posiciones, orientaciones ni distribuciones.
- Cada terreno tiene su propia distribución, aprovechando sus dimensiones y características. No replicar en B las coordenadas de A, ni usar posiciones proporcionales al tamaño del terreno como único criterio.
- Al incorporar una construcción o funcionalidad nueva, analizar la mejor ubicación en cada terreno por separado y revisar la distribución completa antes de elegir una posición.
- Compartido: modelos de vivienda, superficie y distribución interior, piscina, quincho, capacidad de cuatro estacionamientos techados, portones, panderetas de hormigón, materiales e iluminación. Pueden tener configuración física distinta por terreno (orientación de estacionamientos, disposición de módulos).
- Cambios de ubicación en un terreno no se trasladan al otro.
- Validar cada terreno de forma independiente: límites, superposiciones, circulación, distancias, accesibilidad, trayectorias vehiculares, integración vivienda–piscina–quincho, continuidad del cierre y áreas libres.
- Cada terreno declara sus áreas reservadas para ampliaciones (`reserved`); no pueden solaparse con construcciones ni salir del terreno.
- La validación de maniobras revisa los cuatro cajones con cada tipo de vehículo, con los pilares traseros como obstáculos.
- Las distribuciones no son definitivas: deben poder reorganizarse al incorporar nuevos elementos.
- Conservar las distribuciones anteriores como referencia (V1 — Original).

### 4.3 Exportación PDF y registro de secciones (regla permanente)

- El dossier PDF se genera desde `src/export/` y se alimenta de `EXPORT_SECTIONS` en `src/export/sections.ts`. Es el **registro dinámico de secciones**: cada elemento nuevo del proyecto (por ejemplo, un buzón, un generador o un equipo de seguridad) debe agregarse a ese registro con su título, su aplicabilidad por terreno, sus capturas y sus datos (`facts`), en el mismo cambio en que se incorpora al modelo.
- Los datos de la ficha de cada sección salen de la misma fuente que el panel y las fichas (`computePropertyInfo`, `drainageCards`, etc.). No se copian cifras en el generador.
- Cada sección indica su estado (confirmada, provisional o pendiente), según la sección 11. No convertir una propuesta en decisión dentro del PDF.
- El PDF es un anteproyecto conceptual: debe identificarse como tal en cada página y no incluir presupuestos ni precios.
- Cada terreno se exporta con su propia distribución (sección 4.1).

## 5. Características actuales

Son iniciales y pueden evolucionar. No tratarlas como definitivas salvo que aparezcan como confirmadas en `DESIGN_DECISIONS.md`.

- Casa moderna en L: 150 m² en planta baja y segundo piso parcial de 50 m² (propuesta, dimensiones provisionales) sobre el ala privada, destinado al dormitorio principal. Estructura conceptual; el cálculo estructural y la validación sísmica están pendientes.
- Piscina de 8 × 4 m de agua con terraza perimetral. Iluminación nocturna con color elegido (azul, blanco cálido, ámbar o verde; propuesta): luz de agua, puntos bajo el agua, franja LED en el borde y luminarias en el cierre.
- Almacenamiento de agua (propuesta): reserva potable de 5.000 L y estanque de lluvia de 10.000 L (media hectárea) o 20.000 L (una hectárea), con bombas y filtros por definir.
- Vegetación (propuesta provisional): catálogo en `src/logic/vegetation.ts`. Estación (primavera, verano, otoño, invierno) y calidad (bajo, medio, alto) son controles de sesión. La floración y el color cambian solo en la estación de cada especie; las caducas pierden casi todas las hojas en invierno. Los árboles usan variación por ejemplar y viento suave desde calidad media; a más de 110 m se dibuja la mitad del follaje.
- Cierre interior de la zona vehicular (propuesta, solo V2): reja de 1,50 m, acero galvanizado negro antracita, barrotes cada 5 cm libres, postes cada 2,5 m y separación inferior de 0,10 m. Separa el acceso vehicular y el estacionamiento del jardín, con una puerta peatonal de 1,20 m en el sendero del estacionamiento (cerrada por defecto, cierre automático, pestillo). Se calcula desde el acceso y el estacionamiento de cada terreno (`src/logic/vehicleFence.ts`).
- Rincón botánico (propuesta, solo V2): jardinera de 3 × 2 m con dos monsteras, una alocasia («manto de Eva», especie por confirmar) y un árbol de jade. Plantas tóxicas para perros: ubicar fuera de su alcance.
- Agua de la piscina (propuesta provisional, ambas distribuciones): vaso de 8 × 4 m con fondo y paredes de baldosas, escalones sumergidos en la entrada y superficie transparente con reflejos del entorno, ondulación suave, impactos de lluvia y boquillas conceptuales. Calidad de agua bajo, medio y alto (`src/components/three/PoolWater.tsx`, `waterTextures.ts`). Sin cambio de medidas ni de distribución.
- Terraza de descanso de la piscina (propuesta provisional, V2): ampliación de la plataforma de la piscina de hasta 13 m de largo, sin tocar el agua de 8 × 4 m. A: ampliación al este, 4,3 m de profundidad, reja nueva de 20,6 m. B: ampliación al norte, 4,5 m de profundidad, reja nueva de 13,0 m. Mobiliario: 4 reposeras reclinables con marco negro y cojines beige, 2 quitasoles de unos 3 m, 2 mesas auxiliares, sofá de 3 plazas, 2 sillones, mesa de centro, baúl y ducha exterior. Quitasoles y reposeras se operan en 3D; los quitasoles se cierran solos con lluvia intensa. Dimensiones provisionales; cámara «Terraza de descanso» (`src/logic/poolLounge.ts`, `src/components/three/PoolLounge.tsx`).
- Quincho de 30 m².
- Cuatro estacionamientos, todos techados (decisión del propietario; antes seis).
- Energía solar fotovoltaica: 14 paneles de 570 W, 7,98 kWp.
- Cierre perimetral completo, portón vehicular y acceso peatonal.
- Jardines y áreas verdes.
- Bodega de herramientas y mantenimiento de 6 × 4 m (propuesta, dimensiones provisionales; sin combustibles almacenados).

No considerar definitivas las habitaciones, superficies, materiales ni características que el propietario no haya confirmado.

## 6. Prioridades

1. Diseño arquitectónico.
2. Calidad visual 3D.
3. Distribución de espacios.
4. Dimensiones realistas.
5. Visualización 2D.
6. Experiencia de navegación.
7. Coherencia entre ambos escenarios.

Postergado: presupuestos, cotizaciones, simulaciones financieras, costos constructivos detallados y configuraciones técnicas avanzadas visibles.

La lógica financiera existente se conserva en el código (`src/logic/budget.ts`, `src/components/ui/BudgetPanel.tsx`) pero fuera de la interfaz principal, hasta que el propietario decida retomarla. No eliminarla.

## 7. Interfaz de usuario

- La propiedad es la protagonista. Interfaz limpia, visual y minimalista.
- Conservar: selector de terreno, vistas 2D, 3D, interior y nocturna, controles de cámara, exportación de imágenes y PDF, control "Mostrar medidas", ficha contextual de selección y panel informativo plegable de solo lectura.
- Evitar formularios de configuración permanentes, paneles extensos y elementos que reduzcan innecesariamente el área de visualización.
- Los textos para el usuario van en español.

## 8. Dimensiones y medidas

- Unidad del mundo 3D y del plano: **metros**. Superficies en m², montos en CLP.
- Todos los elementos deben tener dimensiones coherentes con su representación visual.
- Superficies, largos, anchos, alturas, perímetros, distancias, cantidades y superficies ocupadas/libres se obtienen **de una sola fuente**: `src/logic/info.ts` (`computePropertyInfo`), que lee la configuración y las geometrías.
- Las vistas 2D, 3D y las fichas deben usar esa misma fuente. No escribir valores a mano en textos ni duplicar cálculos.
- Un elemento nuevo debe incorporar su propia información dimensional (ficha, panel y, si corresponde, cotas) en el mismo cambio.
- No inventar dimensiones ni dejar valores inconsistentes. Si un dato no está definido (por ejemplo, la profundidad de la piscina), mostrarlo como "No definida", no como un número supuesto.

## 9. Calidad visual

- Estética arquitectónica moderna, realista y funcional.
- Mejorar progresivamente modelos, fachadas, texturas, materiales, iluminación, sombras, vegetación, agua, mobiliario y vehículos.
- Evitar representaciones básicas o caricaturescas.
- No cambiar el estilo arquitectónico sin autorización del propietario.

## 10. Metodología de trabajo

**Antes de modificar:**
- Leer `AGENTS.md`, `PROJECT_CONTEXT.md` y `DESIGN_DECISIONS.md`.
- Revisar el diseño actual e identificar los componentes afectados.
- Determinar si el cambio es compartido o específico de un escenario.

**Durante la implementación:**
- Reutilizar componentes existentes. Arquitectura modular. Sin duplicación de código.
- Preservar las funcionalidades existentes.
- Implementar solo lo solicitado. No aprovechar una solicitud puntual para cambios adicionales.

**Después de implementar:**
- Validar media hectárea (A) y una hectárea (B).
- Verificar las vistas 2D y 3D afectadas, con capturas cuando el cambio sea visual.
- Verificar dimensiones, fichas y panel.
- Comprobar que no haya superposiciones involuntarias.
- Ejecutar `npm run typecheck` y `npm run build`. El proyecto no tiene suite de pruebas automatizadas; si se agrega una, documentarla aquí.
- Actualizar solo los documentos afectados.

## 11. Registro de decisiones

Se distinguen cuatro estados en `DESIGN_DECISIONS.md`:

- **Confirmado:** lo aprobado por el propietario.
- **Propuesta pendiente:** requiere aprobación antes de considerarse decisión.
- **Temporal:** valor de trabajo que se reemplazará.
- **Futuro:** funcionalidad planificada, no implementada.

No convertir una propuesta en decisión definitiva sin aprobación. Si una ambigüedad afecta significativamente al diseño, consultar antes de implementar.

## 12. Documentación

| Archivo | Contenido |
|---|---|
| `AGENTS.md` | Reglas generales (este archivo). |
| `CLAUDE.md` | Notas operativas para Claude Code; remite a este archivo. |
| `PROJECT_CONTEXT.md` | Estado actual del proyecto. |
| `DESIGN_DECISIONS.md` | Decisiones arquitectónicas y su estado. |
| `ROADMAP.md` | Etapas pendientes. |
| `CHANGELOG.md` | Historial de modificaciones. |
| `README.md` | Uso de la aplicación y comandos. |

Evitar duplicar contenido entre archivos. Actualizar solo los afectados por cada cambio.

## 13. Seguridad de cambios

- No eliminar funcionalidades existentes sin autorización.
- No reconstruir el proyecto salvo solicitud expresa.
- **No hacer commit, merge ni push sin autorización explícita.**
- No incorporar dependencias innecesarias.
- No modificar la persistencia sin considerar las configuraciones guardadas; si el esquema cambia, subir `STATE_VERSION` y escribir la migración en `src/state/migrations.ts`.
- No agregar habitaciones ni construcciones nuevas sin autorización.

## 14. Criterio de finalización

Un cambio arquitectónico compartido no se considera terminado hasta haberse aplicado y comprobado en **ambos** escenarios. Si afecta solo a uno, documentar el motivo.
