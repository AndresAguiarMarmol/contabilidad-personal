# Spec 073 — Gráfico de Torta para Distribución de Gastos en el Dashboard

**Estado:** Implementado  
**Fecha:** 2026-12-26  
**Módulos afectados:** `assets/js/financeCalculations.js`, `assets/js/app.js`, `sw.js`, `memory.md`  
**Pruebas:** `tests/dashboard-expenses-pie-chart.test.js`, `tests/syntax-integrity.test.js`

---

## 1. Objetivo

Sustituir la actual lista de barras horizontales en la tarjeta **Distribución de Gastos** del Dashboard (`#dash-category-distribution`) por un **gráfico de torta (Pie Chart) SVG interactivo**, sin dependencias externas (100% operativo offline en PWA), con leyenda sincronizada por categoría, porcentajes, totales formateados en la moneda base y soporte completo para modo claro/oscuro y dispositivos móviles.

---

## 2. Requisitos Funcionales (Formato EARS)

- **RF-073-1 (Cálculo Puro de Sectores del Gráfico de Torta — `calcularDatosGraficoTortaGastos`):**  
  *Cuando* se reciban los gastos agrupados por categoría (`categoryExpenses`), *el sistema deberá* calcular una lista ordenada descendentemente de sectores (`slices`) con:
  - `category`, `amount`, `percentage` (1 decimal), `color` (paleta de alto contraste), `startAngle`, `endAngle`, `midAngle`, `pathD` (trazo SVG de sector circular), `labelX`, `labelY` y bandera `isFullCircle` para el caso de una sola categoría (100%).
  - Filtrado automático de categorías con monto `<= 0` o no numérico.
  - Agrupación automática de colas largas en `"Otros gastos"` cuando las categorías superan `maxSlices` (por defecto `7`), evitando sectores ilegibles.
- **RF-073-2 (Sustitución en el Dashboard — `renderDashboard`):**  
  *Cuando* se renderice el Dashboard, *el sistema deberá* dibujar dentro de `#dash-category-distribution` el gráfico de torta SVG (`#dash-expense-pie-chart`) con sectores interactivos (`.dash-pie-slice`), porcentajes visibles en sectores amplios (`>= 8%`), indicador de detalle interactivo (`#dash-pie-active-detail`) y leyenda lateral/inferior (`#dash-expense-pie-legend`) con colores, montos y porcentajes en reemplazo definitivo de las antiguas barras horizontales.
- **RF-073-3 (Interactividad Sincronizada y Estado Vacío):**  
  *Cuando* el usuario pase el cursor o toque un sector de la torta o un ítem de la leyenda, *el sistema deberá* resaltar ambos de forma sincronizada y mostrar en `#dash-pie-active-detail` el nombre de la categoría, su monto formateado y porcentaje. *Cuando* no existan gastos registrados (`total <= 0`), *el sistema deberá* mostrar un estado vacío claro sin errores SVG.

---

## 3. Criterios de Aceptación

1. `calcularDatosGraficoTortaGastos` retorna `slices` con ángulos que cubren exactamente `0°` a `360°`, `percentage` sumando ~`100%` y trazos SVG válidos (`M ... A ... Z`).
2. Cuando hay una única categoría con gasto, `isFullCircle === true` y `percentage === 100`.
3. Cuando hay más de `maxSlices` categorías (ej. 10), las principales se conservan y el resto se consolida en `"Otros gastos"` con la suma exacta del total.
4. `assets/js/app.js` renderiza `#dash-expense-pie-chart` y `#dash-expense-pie-legend` en `renderDashboard()` usando `Calculations.calcularDatosGraficoTortaGastos`, eliminando las antiguas barras horizontales de `#dash-category-distribution`.
5. Toda la suite de pruebas (incluyendo `tests/syntax-integrity.test.js`) aprueba al 100%.
