# Spec 065 — Precisión de hasta 8 Decimales para Cuentas y Movimientos en BTC

**Estado:** En desarrollo  
**Fecha:** 2026-12-07  
**Módulos afectados:** `assets/js/financeCalculations.js`, `assets/js/app.js`, `sw.js`, `memory.md`  
**Pruebas:** `tests/btc-eight-decimals-precision.test.js`, `tests/crypto-balance-protection.test.js`, `tests/currencies.test.js`, `tests/split-transactions.test.js`, `tests/syntax-integrity.test.js`

---

## 1. Problema Detectado (Causa Raíz)

Al registrar o gestionar movimientos en una cuenta denominada en **BTC (Bitcoin)**:
1. **Inputs bloqueados en `>= 1`:** En `assets/js/app.js`, los campos numéricos `#tx-input-amount` (línea 3330), `.split-input-amount` (línea 3762), `#budget-input-limit`, `#goal-input-target` y `#contribute-input-amount` tenían `min="1"`, y `#tx-fx-to-amount` tenía `min="0.01"`. La validación nativa HTML5 impedía guardar cualquier fracción de BTC menor a `1` (ej. `0.0025`, `0.00000001` BTC / 1 satoshi).
2. **Truncamiento en conversiones FX y splits:**
   - `calcularConversionMoneda()` redondeaba `targetAmount` y `effectiveRate` a `.toFixed(4)`, destruyendo los últimos 4 decimales de BTC (ej. $10 USD a BTC quedaba en `0.0001` en vez de `0.00010526`). Además `app.js` leía `conv.toAmount` mientras la función retornaba `targetAmount`.
   - `validarMovimientoSplit()` y `updateSplitBalanceBar()` redondeaban diferencias a 2 decimales (`* 100 / 100`), impidiendo cuadrar splits en fracciones de BTC menores a `0.01`.
3. **Notación científica y moneda ausente en vistas:**
   - En JavaScript, `String(0.00000001)` produce `"1e-8"`, afectando el cálculo de decimales en `formatMoney()` y los valores precargados en `<input type="number">`.
   - Vistas como `renderAccountDetailView()`, `renderDashboard()`, `updateSplitBalanceBar()` y toasts de confirmación llamaban a `formatMoney(tx.amount)` sin pasar `account.currency`, mostrando `$0` para montos en BTC.

---

## 2. Requisitos Funcionales (Formato EARS)

- **RF-065-1 (Inputs sin bloqueo `>= 1`):**  
  *Cuando* el usuario ingrese un monto en transacciones, partidas split, transferencias multidivisa, presupuestos o metas, *el sistema deberá* admitir montos positivos desde `0.00000001` (`min="0.00000001" step="any"`), permitiendo trabajar con hasta 8 decimales en BTC sin exigir valores `>= 1`.
- **RF-065-2 (Helpers Puros de Precisión Cripto):**  
  *El sistema deberá* proveer en `financeCalculations.js` funciones puras: `esMonedaCrypto(code, currencies)`, `obtenerDecimalesMoneda(code, currencies)`, `normalizarMontoMoneda(monto, code, currencies)` y `formatearInputDecimal(valor, maxDecimals = 8)` (sin notación científica para satoshis como `0.00000001`).
- **RF-065-3 (Exactitud al Satoshi en Balances, Splits y Conversiones FX):**  
  *Cuando* se recalculen saldos (`recalcularBalancesCuentas`, `aplicarTransaccionEnCuentas`, `aplicarMovimientoSplitEnCuentas`), se validen movimientos Split (`validarMovimientoSplit`) o se calculen conversiones con BTC (`calcularConversionMoneda`), *el sistema deberá* preservar hasta 8 decimales exactos sin deriva IEEE-754 ni truncamiento a 2 o 4 decimales.
- **RF-065-4 (Visualización en Moneda Real de la Cuenta):**  
  *Cuando* se muestren movimientos de una cuenta BTC en el Detalle de Cuenta, Dashboard, barra Split, confirmación de borrado o toasts, *el sistema deberá* formatear los importes con la moneda real de la cuenta (`account.currency`) y hasta 8 decimales sin notación científica.

---

## 3. Criterios de Aceptación

1. Ningún campo de monto de transacción, split o transferencia FX en `app.js` mantiene `min="1"` o `min="0.01"`.
2. `validarTransaccion`, `recalcularBalancesCuentas`, `validarMovimientoSplit` y `calcularConversionMoneda` operan exactamente con 8 decimales (`0.00000001` BTC / 1 satoshi) sin errores de redondeo.
3. `formatearInputDecimal(0.00000001)` devuelve `"0.00000001"` (nunca `"1e-8"`).
4. Toda la suite de pruebas (incluyendo `tests/crypto-balance-protection.test.js`, `tests/currencies.test.js`, `tests/split-transactions.test.js` y `tests/syntax-integrity.test.js`) aprueba al 100%.
