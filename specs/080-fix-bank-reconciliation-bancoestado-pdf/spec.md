# Spec 080 — Corrección de Conciliación Bancaria PDF y Soporte Completo para Cartolas BancoEstado

**Estado:** Implementado  
**Fecha:** 2027-01-01  
**Módulos afectados:** `assets/js/financeCalculations.js`, `assets/js/app.js`, `index.html`, `sw.js`, `memory.md`  
**Pruebas:** `tests/fix-bank-reconciliation-bancoestado-pdf.test.js`, `tests/bank-reconciliation-pdf.test.js`, `tests/syntax-integrity.test.js`

---

## 1. Diagnóstico de Causa Raíz

Al cargar un estado de cuenta PDF (ej. **BancoEstado** de diciembre) en la vista de Conciliación Bancaria, la aplicación mostraba sistemáticamente el aviso falso *"No se detectaron líneas de movimientos en el PDF. Si está protegido o escaneado, prueba pegar el texto manualmente."* por tres defectos combinados:

1. **Desajuste de contrato entre `parsearEstadoCuentaBancario` y `procesarTextoEstadoCuenta` (`app.js`):**  
   `Calculations.parsearEstadoCuentaBancario()` devolvía `{ periodMonth, movimientosBanco, saldoInicial, saldoFinal, ... }`, pero `app.js` leía `parsed.movimientos`, `parsed.periodoDetectado` y `parsed.bancoDetectado` (todos `undefined`), provocando que `!parsed.movimientos || parsed.movimientos.length === 0` fuera **siempre verdadero** aunque el PDF tuviera decenas de movimientos extraídos.
2. **Firma incompatible al invocar `conciliarMovimientosBancarios` en `renderReconciliationView()` (`app.js`):**  
   `app.js` invocaba `Calculations.conciliarMovimientosBancarios(parsed.movimientos, state.transactions, { accountId, month, toleranceDays })` con 3 argumentos posicionales, cuando la función recibe un único objeto `{ account, month, bankMovements, appTransactions, saldoFinalBanco, toleranceDays }`, dejando el motor de conciliación sin cuenta ni movimientos.
3. **Formatos específicos de cartolas PDF de BancoEstado (Chile):**  
   - Fechas con barra y mes textual (`04/Dic`, `04/DIC/2026`), año en 2 dígitos (`04/12/26`, `04-12-26`), o líneas precedidas por número de operación.
   - Columnas vacías representadas con guion `-` (`5.490  -  140.390` o `-  300.000  440.390`) donde el guion de columna vacía se malinterpretaba como signo negativo del saldo siguiente.
   - Números de operación (`001234`) al inicio de la línea que se confundían con `[MONTO, SALDO]` cuando no se validaba adyacencia sin texto intermedio.
   - Cartolas en orden cronológico inverso (más recientes arriba) y encabezados con `"Fecha de Emisión: 01/01/2027"` que interferían con la detección del período real (`2026-12`).
   - Movimientos envueltos en 2 líneas visuales tras extracción con PDF.js.

---

## 2. Requisitos Funcionales (Formato EARS)

- **RF-080-1 (Contrato Unificado de `parsearEstadoCuentaBancario`):**  
  *Cuando* se analice un estado de cuenta PDF, *el sistema deberá* devolver consistentemente `movimientosBanco` y su alias `movimientos`, `periodMonth` y `periodoDetectado`, además de `bancoDetectado`, priorizando el período real de la cartola sobre fechas de emisión/impresión del documento.
- **RF-080-2 (Soporte Integral de Formatos BancoEstado y Bancos Chilenos/Internacionales):**  
  *Cuando* la cartola contenga fechas `DD/Dic`, `DD/MM/YY`, `DD-MM-YY`, `DD/MM`, números de operación previos o posteriores a la fecha, columnas vacías con `-`, filas divididas en dos líneas u orden cronológico descendente, *el sistema deberá* extraer cada movimiento con su fecha ISO exacta, monto normalizado y sentido (`expense`/`income`) sin confundir números de operación con importes.
- **RF-080-3 (Integración Exacta en `app.js`):**  
  *Cuando* `procesarTextoEstadoCuenta()` y `renderReconciliationView()` ejecuten el análisis y cruce bancario, *el sistema deberá* leer `movimientosBanco || movimientos`, sincronizar `periodMonth || periodoDetectado` e invocar `Calculations.conciliarMovimientosBancarios({ account, month, bankMovements, appTransactions, saldoFinalBanco, toleranceDays })` con el contrato correcto.
- **RF-080-4 (Compatibilidad hacia atrás):**  
  *Todas* las pruebas previas de conciliación (`tests/bank-reconciliation-pdf.test.js`) e integridad sintáctica deberán seguir aprobando al 100%.

---

## 3. Criterios de Aceptación

1. Una cartola realista de **BancoEstado** de diciembre 2026 (con `Fecha Emisión: 01/01/2027`, fechas `DD/Dic` y `DD/MM/26`, columnas con `-`, número de operación y filas envueltas) extrae el 100% de sus movimientos, detecta `bancoDetectado: "BancoEstado"` y `periodMonth: "2026-12"`.
2. `parsearEstadoCuentaBancario` expone tanto `movimientosBanco` como `movimientos` (y `periodMonth` / `periodoDetectado`).
3. `app.js` invoca `conciliarMovimientosBancarios` con el objeto de parámetros correcto y muestra correctamente las tarjetas KPI, filas conciliadas, faltantes y sobrantes.
4. Toda la suite de pruebas (`tests/*.test.js`) aprueba sin regresiones.
