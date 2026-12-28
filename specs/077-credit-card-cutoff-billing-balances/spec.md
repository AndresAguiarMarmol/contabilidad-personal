# Spec 077 — Tarjetas de Crédito: Fecha de Corte, Imputación por Ciclo Mensual, Monto Actual / Total y Ajuste Histórico de Saldos

**Estado:** Implementado  
**Fecha:** 2026-12-28  
**Módulos afectados:** `assets/js/financeCalculations.js`, `assets/js/app.js`, `index.html`, `sw.js`, `memory.md`  
**Pruebas:** `tests/credit-card-cutoff-billing-balances.test.js`, `tests/syntax-integrity.test.js`

---

## 1. Objetivo

Dotar a las **Tarjetas de Crédito** (`type: "credit_card"`) de gestión contable real por ciclo de facturación:
1. **Campo `Fecha de Corte` (`cutoffDay`, día `1..31`)** editable al crear o editar cualquier tarjeta de crédito y sincronizado con la nube.
2. **Imputación mensual respetando la fecha de corte (`obtenerMesImputacionMovimiento`):** las compras realizadas después del día de corte se imputan automáticamente al mes siguiente en Dashboard, Presupuestos, Filtros Mensuales y Estado de Resultados; las realizadas hasta el día de corte se imputan al mes en curso.
3. **Ficha de Tarjeta de Crédito con `Monto actual` y `Monto total` (`calcularSaldosCorteTarjeta`):**
   - **Monto actual:** corresponde a los movimientos posteriores al último corte (ciclo abierto actual).
   - **Antes del corte (Mes pasado):** corresponde al saldo acumulado hasta la fecha del último corte (descontando pagos/abonos posteriores aplicados en orden FIFO a la deuda facturada previa).
   - **Monto total:** sumatoria exacta de `Monto actual + Antes del corte` (siempre igual al saldo histórico consolidado de la tarjeta).
4. **Ajuste automático de saldos de tarjetas de crédito según histórico de movimientos (`ajustarSaldosTarjetasDesdeHistorico`):** normaliza saldos iniciales positivos heredados de deuda y recalcula deterministamente el saldo real de cada tarjeta contra todos sus movimientos históricos al cargar la app, editar la cuenta, mutar movimientos o sincronizar.

---

## 2. Requisitos Funcionales (Formato EARS)

- **RF-077-1 (Campo Fecha de Corte `cutoffDay` en Modelo y Formularios):**  
  *Cuando* el usuario cree o edite una cuenta de tipo `credit_card`, *el sistema deberá* habilitar el campo numérico **Fecha de Corte (día del mes 1–31)** (`#acc-input-cutoff-day` / `#acc-edit-input-cutoff-day`), validarlo en `validarNuevaCuenta` y `validarEdicionCuenta`, y persistirlo como `cutoffDay` en `Account`.
- **RF-077-2 (Imputación al Mes Correspondiente según Fecha de Corte — `obtenerMesImputacionMovimiento`):**  
  *Cuando* un movimiento pertenezca a una tarjeta de crédito con `cutoffDay` configurado y su fecha calendario sea posterior al día de corte efectivo del mes (`day > min(cutoffDay, díasDelMes)`), *el sistema deberá* imputarlo al mes siguiente (`YYYY-MM`), aplicándose en `calcularBalanceMes`, `calcularGastoCategoriaMes`, `sincronizarPresupuestosConTransacciones`, `filtrarTransacciones` (`current_month`/`last_month`) y `generarEstadoResultados`.
- **RF-077-3 (Ficha de Tarjeta con `Monto actual`, `Antes del corte` y `Monto total` — `calcularSaldosCorteTarjeta`):**  
  *Cuando* se muestre una tarjeta de crédito (en *Cuentas & Billeteras* y en *Detalles de Cuenta*), *el sistema deberá* calcular y presentar:
  - **Monto actual** (movimientos después del último corte).
  - **Antes del corte (Mes pasado)** (saldo acumulado hasta la última fecha de corte menos pagos aplicados).
  - **Monto total** (`Monto actual + Antes del corte`).
- **RF-077-4 (Ajuste Histórico de Saldos de Tarjetas de Crédito — `ajustarSaldosTarjetasDesdeHistorico`):**  
  *Cuando* la aplicación cargue el estado local o sincronice datos, *el sistema deberá* ajustar automáticamente el `currentBalance` de todas las tarjetas de crédito en función de su saldo inicial normalizado y el 100% de su histórico de movimientos, ofreciendo además un botón de recálculo inmediato en la ficha de la tarjeta.

---

## 3. Criterios de Aceptación

1. `validarNuevaCuenta` y `validarEdicionCuenta` aceptan `cutoffDay` entero entre `1` y `31` y rechazan valores fuera de rango (`0`, `32`). `crearCuentaObjeto` persiste `cutoffDay` en tarjetas de crédito.
2. Con `cutoffDay = 20`: una compra el `2026-12-18` se imputa a `"2026-12"`, una compra el `2026-12-20` se imputa a `"2026-12"`, y una compra el `2026-12-21` o `2026-12-28` se imputa a `"2027-01"`.
3. `calcularSaldosCorteTarjeta` cumple siempre `montoTotal === montoActual + montoAntesCorte === saldoHistoricoTotal`, tanto sin pagos como con pagos parciales o totales posteriores al corte.
4. `ajustarSaldosTarjetasDesdeHistorico` corrige saldos desactualizados o `initialBalance` positivos heredados en tarjetas de crédito de acuerdo con el histórico completo de movimientos.
5. Toda la suite de pruebas (incluyendo `tests/syntax-integrity.test.js`) aprueba al 100%.
