# Roadmap

## Hecho (v0.1.0)

- Dos escenarios de terreno con configuración compartida.
- Vivienda en L con recintos y muros con vanos.
- Plano 2D con cotas, medición y arrastre de elementos.
- Vista 3D con cámara aérea, de suelo y cenital.
- Vistas interior y nocturna.
- Presupuesto en CLP con precios editables, honorarios y reserva.
- Comparador de escenarios.
- Etapas de construcción activables.
- Validaciones básicas.
- Guardado en LocalStorage, importación y exportación JSON, captura de imágenes y restauración.

## Próximas versiones

### v0.2 · Precisión de la geometría
- Muros interiores entre recintos (hoy solo hay muros exteriores).
- Cubierta inclinada en las alas, con la pendiente configurable.
- Rotación de elementos desde la interfaz (hoy el campo existe pero no se edita).
- Edición de vanos (tamaño y posición) desde el panel.

### v0.3 · Energía
- Simulación simple de generación según orientación, inclinación y latitud.
- Dimensionamiento de baterías según consumo diario configurable.
- Vista de sombras proyectadas de los paneles sobre la cubierta.

### v0.4 · Presupuesto
- Importar y exportar precios desde un archivo CSV.
- Escenarios de precio (económico, medio, superior) con un selector.
- Historial de versiones del presupuesto.

### v0.5 · Paisaje y entorno
- Vegetación con especies y costos asociados.
- Modelado del terreno con pendiente y movimiento de tierra.
- Vistas de la calle y del acceso.

### Futuro
- Modelos 3D reales para mobiliario y accesorios.
- Exportación a PDF con planos y presupuesto.
- Visualización de la propiedad por etapas (animación).
- Modo de múltiples propuestas para la misma parcela.

## Pendiente de decisión

- Si la interfaz debe ser multiidioma o solo en español.
- Si se requiere un backend para compartir proyectos (fuera del alcance de la primera versión).
