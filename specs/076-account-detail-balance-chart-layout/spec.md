# Spec 076 — Pantalla de Cuenta con Gráfico de Evolución de Saldo Arriba y Movimientos Abajo

**Estado:** Implementado  
**Fecha:** 2026-12-26  
**Módulos afectados:** `assets/js/financeCalculations.js`, `assets/js/app.js`, `index.html`, `sw.js`, `memory.md`  
**Pruebas:** `tests/account-detail-balance-chart-layout.test.js`, `tests/syntax-integrity.test.js`

---

## 1. Objetivo

Reorganizar la vista de cada cuenta (`#view-account-detail`) siguiendo un diseño financiero claro de lectura vertical:
1. **Arriba:** Tarjeta principal de la cuenta integrando el saldo actual, variación del período y un **Gráfico SVG interactivo de Evolución de Saldo de los Últimos Días** (`7D`, `15D`, `30D`, `90D`), sin dependencias externas (100% operativo offline en PWA), con inspección interactiva por día en PC y móvil.
2. **Abajo:** El listado de **Movimientos de la Cuenta** en el **Formato Anexo** unificado (Spec 074), conservando búsqueda, filtros, ordenamiento multicriterio, menú contextual, visor PDF y opciones propias de la cuenta (Editar, Eliminar, Conciliar PDF, Nuevo Movimiento).

---

## 2. Requisitos Funcionales (Formato EARS)

- **RF-076-1 (Cálculo Puro de Serie Diaria de Saldo — `calcularSerieSaldoCuentaUltimosDias`):**  
  *Cuando* se solicite la evolución diaria de saldo de una cuenta para los últimos `N` días (`7`, `15`, `30` o `90`), *el sistema deberá* reconstruir el saldo cierre de cada día calendario desde `initialBalance` aplicando exactamente todos los ingresos, gastos, transferencias (origen y destino con `toAmount`) y partidas Split hasta cada día, devolviendo:
  - `points` (`{ date, label, balance, delta, x, y }`), `minBalance`, `maxBalance`, `startBalance`, `endBalance`, `periodDelta`, `linePathD` y `areaPathD` (trazos SVG listos para renderizar).
- **RF-076-2 (Layout Vertical Arriba Gráfico / Abajo Movimientos — `renderAccountDetailView`):**  
  *Cuando* el usuario abra una cuenta en `#view-account-detail`, *el sistema deberá* renderizar primero la tarjeta superior `#account-balance-chart-card` con el gráfico SVG `#account-balance-chart-svg`, selector de días (`#account-chart-range-tabs`: `7`, `15`, `30`, `90`), detalle interactivo por punto (`#account-chart-hover-detail`) y resumen compacto de abonos/cargos; e inmediatamente debajo los filtros y la lista de movimientos en Formato Anexo.

---

## 3. Criterios de Aceptación

1. `calcularSerieSaldoCuentaUltimosDias` produce exactamente `N` puntos diarios consecutivos (sin desfase horario UTC) cuyo último punto coincide con el saldo contable real de la cuenta a esa fecha (incluyendo ingresos, gastos, transferencias y splits).
2. Cuando no hay movimientos en la ventana de días, el gráfico genera una línea horizontal estable con `startBalance === endBalance` sin divisiones por cero (`NaN`).
3. En `renderAccountDetailView()`, el bloque del gráfico `#account-balance-chart-card` aparece estructuralmente **antes** (arriba) que el bloque de movimientos `.account-tx-row` / `tableContent`.
4. Toda la suite de pruebas (incluyendo `tests/syntax-integrity.test.js`) aprueba al 100%.
