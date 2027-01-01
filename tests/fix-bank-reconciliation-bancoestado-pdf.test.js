const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const Calculations = require("../assets/js/financeCalculations.js");
const appJsSource = fs.readFileSync(path.join(__dirname, "..", "assets", "js", "app.js"), "utf8");

test("Spec 080 - RF-1: parsearEstadoCuentaBancario expone movimientos, movimientosBanco, periodMonth, periodoDetectado y bancoDetectado ignorando Fecha de Emisión", () => {
  const cartolaBancoEstado = `
    BancoEstado
    Cartola Mensual Cuenta Corriente
    Fecha de Emisión: 01/01/2027
    Periodo: 01/12/2026 al 31/12/2026
    Saldo Anterior: $ 500.000
    Fecha       N° Operación  Descripción                       Cargos      Abonos      Saldo
    02/12/2026  00123456      ABONO REMUNERACION                -           1.000.000   1.500.000
    04/12/2026  00123499      COMPRA REDCOMPRA CASA IDEAS       5.490       -           1.494.510
    Saldo Final: $ 1.494.510
  `;

  // Incluso si opciones.month viene en 2027-01 (mes actual al abrir la app), el PDF de Diciembre 2026 debe detectarse como 2026-12
  const parsed = Calculations.parsearEstadoCuentaBancario(cartolaBancoEstado, { month: "2027-01" });

  assert.equal(parsed.bancoDetectado, "BancoEstado", "Debe identificar BancoEstado");
  assert.equal(parsed.periodMonth, "2026-12", "Debe detectar 2026-12 desde Periodo e ignorar Fecha de Emisión 01/01/2027");
  assert.equal(parsed.periodoDetectado, "2026-12", "Debe exponer alias periodoDetectado");
  assert.ok(Array.isArray(parsed.movimientos), "Debe exponer alias parsed.movimientos");
  assert.equal(parsed.movimientos.length, 2, "Debe detectar los 2 movimientos con columna vacía '-'");
  assert.equal(parsed.movimientosBanco.length, 2);

  assert.equal(parsed.movimientos[0].type, "income");
  assert.equal(parsed.movimientos[0].amount, 1000000);
  assert.equal(parsed.movimientos[0].balanceAfter, 1500000);

  assert.equal(parsed.movimientos[1].type, "expense");
  assert.equal(parsed.movimientos[1].amount, 5490);
  assert.equal(parsed.movimientos[1].balanceAfter, 1494510);
});

test("Spec 080 - RF-2: parsearEstadoCuentaBancario soporta formatos BancoEstado (DD/Dic, DD/MM/YY, N° operación antes/después, orden descendente y filas en 2 líneas)", () => {
  const cartolaVariada = `
    BANCO DEL ESTADO DE CHILE - CUENTA CORRIENTE
    ESTADO DE CUENTA DICIEMBRE 2026
    FECHA   OPERACION   DESCRIPCION                    CARGOS    ABONOS    SALDO
    27/Dic  000912      COMPRA POS CASA IDEAS          $ 5.490   -         $ 140.390
    21/12/26 000845     ABONO INTERESES DIVIDENDOS     -         $ 130.000 $ 145.880
    000701  15/12/26    COMPRA SUPERMERCADO LIDER      $ 45.990            $ 15.880
    10-Dic-26           TRANSFERENCIA ELECTRONICA
                        A JUAN PEREZ                   $ 20.000            $ 61.870
  `;

  const parsed = Calculations.parsearEstadoCuentaBancario(cartolaVariada, { month: "2026-12" });

  assert.equal(parsed.bancoDetectado, "BancoEstado");
  assert.equal(parsed.periodMonth, "2026-12");
  assert.equal(parsed.movimientosBanco.length, 4, "Debe extraer los 4 movimientos en distintos formatos BancoEstado");

  // 27/Dic: Cargo 5.490 (saldo pasó de 145.880 a 140.390 en orden descendente)
  assert.equal(parsed.movimientosBanco[0].date, "2026-12-27");
  assert.equal(parsed.movimientosBanco[0].amount, 5490);
  assert.equal(parsed.movimientosBanco[0].type, "expense");

  // 21/12/26: Abono 130.000 (saldo pasó de 15.880 a 145.880)
  assert.equal(parsed.movimientosBanco[1].date, "2026-12-21");
  assert.equal(parsed.movimientosBanco[1].amount, 130000);
  assert.equal(parsed.movimientosBanco[1].type, "income");

  // 15/12/26 con N° Operación antes de la fecha: Cargo 45.990 (saldo bajó de 61.870 a 15.880)
  assert.equal(parsed.movimientosBanco[2].date, "2026-12-15");
  assert.equal(parsed.movimientosBanco[2].amount, 45990);
  assert.equal(parsed.movimientosBanco[2].type, "expense");

  // 10-Dic-26 envuelto en 2 líneas: Cargo 20.000
  assert.equal(parsed.movimientosBanco[3].date, "2026-12-10");
  assert.equal(parsed.movimientosBanco[3].amount, 20000);
  assert.equal(parsed.movimientosBanco[3].type, "expense");
});

test("Spec 080 - RF-2b: N° operación pequeño a la izquierda NO se confunde con monto cuando no hay columna de saldo", () => {
  const cartolaSinSaldo = `
    BancoEstado - Movimientos Diciembre 2026
    05/12/2026  1234  COMPRA REDCOMPRA FARMACIA CRUZ VERDE  $ 18.990
    08/12/2026  1235  ABONO TRANSFERENCIA RECIBIDA          $ 50.000
  `;
  const parsed = Calculations.parsearEstadoCuentaBancario(cartolaSinSaldo, { month: "2026-12" });
  assert.equal(parsed.movimientosBanco.length, 2);
  assert.equal(parsed.movimientosBanco[0].amount, 18990, "No debe tomar el N° operación 1234 como monto");
  assert.equal(parsed.movimientosBanco[0].type, "expense");
  assert.equal(parsed.movimientosBanco[1].amount, 50000, "No debe tomar el N° operación 1235 como monto");
  assert.equal(parsed.movimientosBanco[1].type, "income");
});

test("Spec 080 - RF-3: app.js usa movimientosBanco/movimientos y llama conciliarMovimientosBancarios con objeto de parámetros válido", () => {
  const fnIdx = appJsSource.indexOf("function renderReconciliationView()");
  const nextFnIdx = appJsSource.indexOf("function initReconciliationEvents()", fnIdx);
  assert.ok(fnIdx > 0 && nextFnIdx > fnIdx);
  const snippet = appJsSource.slice(fnIdx, nextFnIdx);

  assert.ok(
    snippet.includes("bankMovements:") && snippet.includes("appTransactions:"),
    "renderReconciliationView debe invocar conciliarMovimientosBancarios con objeto { account, month, bankMovements, appTransactions, ... }"
  );

  const procIdx = appJsSource.indexOf("function procesarTextoEstadoCuenta(");
  assert.ok(procIdx > 0);
  const procSnippet = appJsSource.slice(procIdx, procIdx + 1400);
  assert.ok(
    procSnippet.includes("movimientosBanco"),
    "procesarTextoEstadoCuenta debe leer parsed.movimientosBanco (con fallback a parsed.movimientos)"
  );
});
