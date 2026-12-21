# Spec 071 — Afinación Profunda de Detección de Monto Total y Proveedor en Facturas y Boletas (PDF + OCR)

**Estado:** En desarrollo  
**Fecha:** 2026-12-21  
**Módulos afectados:** `assets/js/financeCalculations.js`, `assets/js/app.js`, `sw.js`, `memory.md`  
**Pruebas:** `tests/enhanced-invoice-ocr-extraction.test.js`, `tests/pdf-data-extraction.test.js`, `tests/syntax-integrity.test.js`

---

## 1. Diagnóstico de Causas Raíz

Al leer facturas/boletas (PDF o foto), la app pocas veces lograba detectar el **Monto Total** y el **Proveedor** debido a 5 fallos combinados:

1. **Error fatal silencioso en `procesarTextoYAutocompletar()` (`assets/js/app.js` línea 4752):**  
   Se invocaba `formatCurrency(datos.monto)` (función inexistente; el nombre real es `formatMoney`). Cada vez que el monto **sí** era detectado, se lanzaba `ReferenceError`, abortando silenciosamente el llenado de **Proveedor**, **Descripción**, **Medio de Pago**, **Categoría** y el banner de confirmación.
2. **Pérdida de saltos de línea en `extraerTextoDesdePdf()` (`assets/js/app.js` línea 896):**  
   `content.items.map(i => i.str).join(" ")` colapsaba toda la página en una sola línea. Si el PDF contenía la palabra `"SUBTOTAL"`, la heurística descartaba toda la página; además, los PDFs escaneados (solo imagen) devolvían `""` sin intentar OCR.
3. **Baja resolución previa al OCR (`convertirImagenAPdf()`):**  
   La foto de cámara se reducía a `maxDim = 800px` antes de pasársela a Tesseract.js, dejando los números y cabeceras térmicas ilegibles.
4. **Heurística rígida en `parsearMontoComprobante()`:**  
   Se detenía en el primer match (tomando `"TOTAL NETO"` antes del `"TOTAL"` final con IVA), no detectaba montos en la línea siguiente al rótulo (`TOTAL A PAGAR\n$ 45.990`), no toleraba errores OCR (`T0TAL`, espacios dentro de miles `18 . 990`) ni montos decimales internacionales (`$45.50`, `USD 12.99`), y no tenía fallback por importes con signo `$`.
5. **Heurística limitada en `inferirProveedorComprobante()`:**  
   No consultaba el catálogo propio de proveedores del usuario (`state.suppliers`), tenía pocos comercios precargados, solo revisaba 5 líneas buscando `S.A./SpA/Ltda` y no extraía cabeceras limpias ni rótulos `EMISOR:` / `RAZÓN SOCIAL:` de comercios locales.

---

## 2. Requisitos Funcionales (Formato EARS)

- **RF-071-1 (Eliminación de `formatCurrency` y Autocompletado Completo):**  
  *Cuando* `procesarTextoYAutocompletar(texto)` detecte campos de un comprobante, *el sistema deberá* formatear el monto con `formatMoney()`, completar todos los campos (Fecha, Monto, Proveedor, Descripción, Medio de Pago y Categoría) sin excepciones silenciosas, y aprovechar la categoría/medio de pago fijados del proveedor si existe en `state.suppliers`.
- **RF-071-2 (Reconstrucción de Líneas PDF + Fallback OCR en PDF Escaneado):**  
  *Cuando* `extraerTextoDesdePdf(dataUrl)` lea un PDF, *el sistema deberá* reconstruir saltos de línea reales a partir de las coordenadas `transform[5]` / `hasEOL` de PDF.js (`reconstruirLineasPdfItems`) y, si el texto extraído es insuficiente (`< 20` caracteres), renderizar la página en canvas a alta escala (`scale: 2.0`) y aplicar OCR automáticamente.
- **RF-071-3 (Canvas de Alta Resolución y Preprocesamiento para OCR de Fotos):**  
  *Cuando* el usuario tome o suba una foto de comprobante, *el sistema deberá* conservar el PDF liviano (`800px`) para Firestore pero generar un canvas OCR dedicado de alta resolución (`hasta 1800px`) en escala de grises con realce de contraste para Tesseract.js.
- **RF-071-4 (Motor de Puntuación para Monto Total — `parsearMontoComprobante`):**  
  *El sistema deberá* puntuar candidatos priorizando totales finales (`TOTAL A PAGAR`, `MONTO TOTAL`, `TOTAL BOLETA`, `TOTAL FACTURA`, `TOTAL GENERAL`, `GRAN TOTAL`, `GRAND TOTAL`, `TOTAL $`, `TOTAL` independiente) sobre `TOTAL NETO`, ignorando `SUBTOTAL`, `IVA`, `DESCUENTO`, `VUELTO`, `CAMBIO`, `TOTAL ARTICULOS/ITEMS`, RUTs y folios; soportar monto en la línea siguiente, ruido OCR (`T0TAL`, espacios en separadores `18 . 990`), decimales (`45.50`, `45.990,50`) y fallback por importes monetarios con símbolo (`$`, `USD`, `CLP`, `€`).
- **RF-071-5 (Detección Afinada de Proveedor — `inferirProveedorComprobante`):**  
  *El sistema deberá* aceptar opcionalmente `proveedoresGuardados` (`state.suppliers`) con prioridad sobre el catálogo ampliado de comercios, soportar rótulos explícitos (`EMISOR:`, `RAZÓN SOCIAL:`, `PROVEEDOR:`, `COMERCIO:`), inspeccionar hasta las primeras 14 líneas para razones sociales o nombres comerciales prominentes excluyendo texto boilerplate (SII, boleta, factura, RUT, fecha, dirección, folio) y filtrar bloques de receptor/cliente.

---

## 3. Criterios de Aceptación

1. Ninguna ocurrencia de `formatCurrency` existe en `assets/js/app.js`.
2. Facturas con `TOTAL NETO` + `IVA` + `TOTAL`, montos en la línea siguiente (`TOTAL A PAGAR\n$ 18.750`), PDFs colapsados en una sola línea con `SUBTOTAL`, ruido OCR (`T0TAL $ 8 . 750`) y montos decimales (`USD 45.90`) devuelven el monto total exacto.
3. Proveedores guardados por el usuario (ej. `"Doctor Simi"`, `"Panadería Don Pepe"`), comercios ampliados (`Sodimac`, `Homecenter`, `Oxxo`, `Amazon`, `Starbucks`, `Chilquinta`, etc.), razones sociales en líneas 6–12 y rótulos `RAZÓN SOCIAL:` / cabeceras limpias son detectados con precisión.
4. Toda la suite de pruebas (incluyendo `tests/pdf-data-extraction.test.js` y `tests/syntax-integrity.test.js`) aprueba al 100%.
