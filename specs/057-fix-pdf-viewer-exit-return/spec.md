# Especificación 057: Corrección de Retorno y Cierre Definitivo del Visor de Comprobantes PDF (SDD)

## 1. Visión General del Problema y Causa Raíz
Al visualizar el comprobante PDF de un movimiento (sea desde el Libro de Movimientos, Detalle de Cuenta o el modal de edición de transacciones), al intentar salir pulsando "Volver", resultaba imposible retornar al movimiento. El visor de comprobante permanecía renderizado de forma persistente e inamovible al pie de la página, mostrando permanentemente:
1. El botón de volver (`#btn-close-pdf-modal`)
2. El icono y nombre del comprobante (`#pdf-modal-filename`)
3. El botón para descargar el comprobante (`#btn-download-pdf-modal`)

### Causa Raíz Identificada
El elemento `<dialog id="modal-pdf-viewer">` tenía asignadas directamente las clases utilitarias de Tailwind `.flex` y `.flex-col`.
En el estándar CSS y la cascada de estilos:
- La regla de hoja de estilo de autor `.flex { display: flex; }` tiene precedencia sobre la regla de hoja de estilo del agente de usuario (navegador) `dialog:not([open]) { display: none; }`.
- En navegadores móviles como WebKit (Safari en iPhone / iOS), al llamar a `modal.close()`, se eliminaba el atributo `open`, pero el elemento conservaba `display: flex;`.
- Al perder el estado modal de capa superior (`top layer`), el elemento caía directamente en el flujo normal del documento HTML (justo tras el pie de página global `#app-footer`), renderizándose permanentemente al pie de página con un tamaño de `92vh`.
- Cualquier intento posterior de pulsar "Volver" ejecutaba `if (modal && modal.open) modal.close()`, pero como `modal.open` ya era `false`, no ocurría ninguna acción y el usuario quedaba atrapado ("sin manera de salir de allí").

---

## 2. Requisitos del Sistema (Formato EARS)

### RF-1: Ocultamiento Estricto de Diálogos Cerrados en CSS
- **Siempre que** cualquier elemento `<dialog>` no posea el atributo `open` (`dialog:not([open])`),
- **el sistema deberá** forzar `display: none !important;` en la hoja de estilos global (`styles.css`), impidiendo que clases utilitarias de autor como `.flex` mantengan visible el diálogo fuera del estado modal.

### RF-2: Eliminación de Clase Flex Directa en el Elemento Dialog
- **En el archivo** `index.html`,
- **el sistema deberá** remover las clases `flex flex-col` directamente de `<dialog id="modal-pdf-viewer">`, e incluir un contenedor hijo interno `<div class="flex flex-col w-full h-full overflow-hidden">` que gestione la disposición de la cabecera y el visor.
- **Adicionalmente**, el elemento `<dialog id="modal-pdf-viewer">` iniciará con la clase `hidden` para garantizar invisibilidad absoluta fuera de su apertura.

### RF-3: Manejo Seguro de Apertura y Cierre en JavaScript
- **Cuando** se invoque `abrirComprobantePdf(dataUrl, fileName)`:
  - **el sistema deberá** remover la clase `hidden` de `modal-pdf-viewer` y ejecutar `modal.showModal()`.
- **Cuando** se invoque `cerrarVisorPdfModal()`:
  - **el sistema deberá** limpiar el `src` del iframe a `about:blank`, revocar la URL del blob activo, invocar `modal.close()` si estaba abierto, y agregar la clase `hidden` al elemento modal para garantizar que desaparezca inmediatamente tanto visual como funcionalmente.

### RF-4: Multi-Mecanismo de Retorno y Salida Accesible
- **Mientras** el visor de PDF esté abierto:
  - **el sistema deberá** permitir el cierre mediante:
    1. El botón de retorno primario con texto "Volver" (`#btn-close-pdf-modal`), con soporte para eventos `click` y `touchend`.
    2. El botón de cierre con icono "X" en la cabecera (`#btn-close-pdf-modal-x`).
    3. El enlace de cierre rápido inferior (`#btn-quick-back-pdf-bottom`).
    4. La tecla `Escape` o acción de retroceso nativa del sistema (evento `cancel`).
    5. Clic / toque sobre el fondo oscuro exterior (`backdrop`).

### RF-5: Preservación del Estado del Movimiento Previo
- **Cuando** el usuario cierre el visor de comprobantes PDF habiendo ingresado desde el modal de edición/registro de movimiento (`openTransactionModal`),
- **el sistema deberá** restaurar inmediatamente la visibilidad e interactividad del formulario del movimiento sin recargar la página ni perder datos ingresados.

---

## 3. Criterios de Aceptación
1. `styles.css` contiene la regla `dialog:not([open]) { display: none !important; }`.
2. `index.html` no tiene `flex` directamente en la etiqueta `<dialog id="modal-pdf-viewer">`.
3. `modal-pdf-viewer` se oculta completamente al salir y no aparece al pie de página.
4. El botón "Volver" y el botón "X" cierran el visor instantáneamente tanto en PC como en iPhone / móvil.
5. Pasa el 100% de la suite de pruebas unitarias sin regresiones.
