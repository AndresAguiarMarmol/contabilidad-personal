const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const Calculations = require("../assets/js/financeCalculations.js");
const htmlContent = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf-8");
const appJsSource = fs.readFileSync(path.join(__dirname, "..", "assets", "js", "app.js"), "utf-8");

const mockCartolaBancoChile = `
BANCO DE CHILE
CARTOLA MENSUAL CUENTA CORRIENTE
PERIODO: 01/12/2026 AL 31/12/2026
SALDO ANTERIOR: $ 1.000.000
FECHA DESCRIPCION CARGOS ABONOS SALDO
02/12/2026 ABONO REMUNERACION EMPRESA SPA 1.500.000 2.500.000
04/12/2026 COMPRA REDCOMPRA SODIMAC 8.750 2.491.250
05/12/2026 COMPRA SUPERMERCADO LIDER 45.990 2.445.260
10/12/2026 COMISION MANTENCION CUENTA 5.990 2.439.270
15/12/2026 TRANSFERENCIA RECIBIDA JUAN PEREZ 50.000 2.489.270
SALDO FINAL: $ 2.489.270
`;

test("Spec 072 - RF-1: parsearEstadoCuentaBancario extrae saldos, periodo y distingue cargos vs abonos usando el saldo corriente", () => {
  assert.equal(typeof Calculations.parsearEstadoCuentaBancario, "function",
    "Calculations debe exportar parsearEstadoCuentaBancario");

  const parsed = Calculations.parsearEstadoCuentaBancario(mockCartolaBancoChile, { month: "2026-12" });

  assert.equal(parsed.periodMonth, "2026-12");
  assert.equal(parsed.saldoInicial, 1000000);
  assert.equal(parsed.saldoFinal, 2489270);
  assert.equal(parsed.movimientosBanco.length, 5, "Debe extraer exactamente los 5 movimientos de la cartola");

  // 1. Abono remuneración (+1.500.000 -> saldo subió de 1.000.000 a 2.500.000)
  assert.equal(parsed.movimientosBanco[0].date, "2026-12-02");
  assert.equal(parsed.movimientosBanco[0].amount, 1500000);
  assert.equal(parsed.movimientosBanco[0].type, "income");

  // 2. Cargo Sodimac (-8.750 -> saldo bajó a 2.491.250)
  assert.equal(parsed.movimientosBanco[1].date, "2026-12-04");
  assert.equal(parsed.movimientosBanco[1].amount, 8750);
  assert.equal(parsed.movimientosBanco[1].type, "expense");

  // 4. Cargo comisión (-5.990)
  assert.equal(parsed.movimientosBanco[3].amount, 5990);
  assert.equal(parsed.movimientosBanco[3].type, "expense");

  // 5. Transferencia recibida (+50.000)
  assert.equal(parsed.movimientosBanco[4].amount, 50000);
  assert.equal(parsed.movimientosBanco[4].type, "income");

  assert.equal(parsed.totalAbonosBanco, 1550000);
  assert.equal(parsed.totalCargosBanco, 60730);
});

test("Spec 072 - RF-1: parsearEstadoCuentaBancario soporta fechas cortas (DD/MM y DD MES) y signos explícitos en tarjeta/cuenta", () => {
  const cartolaCorta = `
    BANCO ITAU — ESTADO DE CUENTA DICIEMBRE 2026
    03/12 FARMACIAS CRUZ VERDE -14.500
    07 DIC UBER TRIP -6.200
    12/12 PAGO TARJETA RECIBIDO +200.000
  `;
  const parsed = Calculations.parsearEstadoCuentaBancario(cartolaCorta, {
    month: "2026-12",
    accountType: "credit_card"
  });

  assert.equal(parsed.movimientosBanco.length, 3);
  assert.equal(parsed.movimientosBanco[0].date, "2026-12-03");
  assert.equal(parsed.movimientosBanco[0].type, "expense");
  assert.equal(parsed.movimientosBanco[0].amount, 14500);

  assert.equal(parsed.movimientosBanco[1].date, "2026-12-07");
  assert.equal(parsed.movimientosBanco[1].type, "expense");
  assert.equal(parsed.movimientosBanco[1].amount, 6200);

  assert.equal(parsed.movimientosBanco[2].date, "2026-12-12");
  assert.equal(parsed.movimientosBanco[2].type, "income");
  assert.equal(parsed.movimientosBanco[2].amount, 200000);
});

test("Spec 072 - RF-2: conciliarMovimientosBancarios empareja exactos, tolera desfase bancario (±3d) y separa faltantes/sobrantes", () => {
  assert.equal(typeof Calculations.conciliarMovimientosBancarios, "function",
    "Calculations debe exportar conciliarMovimientosBancarios");

  const parsed = Calculations.parsearEstadoCuentaBancario(mockCartolaBancoChile, { month: "2026-12" });
  const account = { id: "ACC-CHILE", name: "Banco de Chile", type: "bank", currency: "CLP", currentBalance: 2495260 };

  const appTransactions = [
    // Exacto: remuneración 02/12
    { id: "TX-1", accountId: "ACC-CHILE", type: "income", date: "2026-12-02T12:00:00.000Z", amount: 1500000, description: "Sueldo Diciembre" },
    // Exacto: Sodimac 04/12
    { id: "TX-2", accountId: "ACC-CHILE", type: "expense", date: "2026-12-04T12:00:00.000Z", amount: 8750, description: "Compra materiales", supplier: "Sodimac" },
    // Tolerancia fecha (+2 días): usuario registró Líder el 03/12 pero banco lo cargó el 05/12
    { id: "TX-3", accountId: "ACC-CHILE", type: "expense", date: "2026-12-03T12:00:00.000Z", amount: 45990, description: "Supermercado", supplier: "Líder" },
    // Transferencia recibida en esta cuenta (toAccountId === ACC-CHILE) el 15/12 -> coincide con abono de 50.000
    { id: "TX-4", accountId: "ACC-OTRA", toAccountId: "ACC-CHILE", type: "transfer", date: "2026-12-15T12:00:00.000Z", amount: 50000, description: "Transferencia Juan" },
    // Sobrante SOLO EN APP (no existe en el PDF del banco)
    { id: "TX-5", accountId: "ACC-CHILE", type: "expense", date: "2026-12-18T12:00:00.000Z", amount: 12000, description: "Gasto duplicado en app" },
    // Movimiento de OTRA cuenta (no debe interferir)
    { id: "TX-6", accountId: "ACC-OTRA", type: "expense", date: "2026-12-10T12:00:00.000Z", amount: 5990, description: "Comisión otra cuenta" }
  ];

  const resultado = Calculations.conciliarMovimientosBancarios({
    account,
    month: "2026-12",
    bankMovements: parsed.movimientosBanco,
    appTransactions,
    saldoFinalBanco: parsed.saldoFinal,
    toleranceDays: 3
  });

  // 4 conciliados (1.500.000, 8.750, 45.990 con desfase 2d, 50.000 transferencia recibida)
  assert.equal(resultado.conciliados.length, 4, "Debe conciliar 4 movimientos (3 exactos + 1 por tolerancia de fecha)");
  const liderMatch = resultado.conciliados.find(c => c.bankMovement.amount === 45990);
  assert.ok(liderMatch, "Debe emparejar Líder $45.990");
  assert.equal(liderMatch.matchType, "date_tolerance");
  assert.equal(liderMatch.dayDiff, 2);

  // 1 solo en banco: Comisión mantención $5.990
  assert.equal(resultado.soloEnBanco.length, 1, "Debe detectar la comisión de $5.990 faltante en la app");
  assert.equal(resultado.soloEnBanco[0].amount, 5990);

  // 1 solo en app: Gasto duplicado $12.000
  assert.equal(resultado.soloEnApp.length, 1, "Debe detectar el gasto de $12.000 sin respaldo en el banco");
  assert.equal(resultado.soloEnApp[0].id, "TX-5");

  assert.equal(resultado.resumen.estadoConciliacion, "con_diferencias");
  assert.equal(resultado.resumen.porcentajeConciliacion, 80); // 4 de 5 movimientos bancarios
});

test("Spec 072 - RF-3: exportarConciliacionCSV genera reporte CSV estructurado", () => {
  assert.equal(typeof Calculations.exportarConciliacionCSV, "function",
    "Calculations debe exportar exportarConciliacionCSV");

  const csv = Calculations.exportarConciliacionCSV({
    conciliados: [{
      bankMovement: { date: "2026-12-04", description: "SODIMAC", type: "expense", amount: 8750 },
      appTransaction: { date: "2026-12-04", description: "Materiales", amount: 8750 },
      matchType: "exact",
      dayDiff: 0
    }],
    soloEnBanco: [{ date: "2026-12-10", description: "COMISION MANTENCION", type: "expense", amount: 5990 }],
    soloEnApp: [{ date: "2026-12-18", description: "Gasto duplicado", direction: "expense", amount: 12000 }],
    resumen: { porcentajeConciliacion: 50, diferenciaNeta: 6010 }
  }, { name: "Banco de Chile", currency: "CLP" }, "2026-12");

  assert.ok(csv.includes("CONCILIADO"), "El CSV debe incluir filas CONCILIADO");
  assert.ok(csv.includes("SOLO EN BANCO"), "El CSV debe incluir filas SOLO EN BANCO");
  assert.ok(csv.includes("SOLO EN APP"), "El CSV debe incluir filas SOLO EN APP");
  assert.ok(csv.includes("COMISION MANTENCION"));
});

test("Spec 072 - RF-4: Conciliación integrada dentro de cada Cuenta (sin módulo separado en el menú lateral)", () => {
  assert.ok(!htmlContent.includes('data-nav-view="reconciliation"'),
    "index.html NO debe mostrar un módulo aparte de conciliación en el menú lateral");
  assert.ok(htmlContent.includes('id="view-reconciliation"'),
    "index.html debe incluir la sub-vista #view-reconciliation");
  assert.ok(htmlContent.includes('id="btn-back-to-account-detail"'),
    "La vista de conciliación debe incluir botón #btn-back-to-account-detail para volver a la cuenta");
  assert.ok(htmlContent.includes('id="reconcile-pdf-input"'),
    "La vista de conciliación debe incluir selector de archivo PDF #reconcile-pdf-input");
  assert.ok(appJsSource.includes("function renderReconciliationView"),
    "app.js debe implementar renderReconciliationView");
  assert.ok(appJsSource.includes("function openAccountReconciliation"),
    "app.js debe implementar openAccountReconciliation para abrir la conciliación de una cuenta específica");
  assert.ok(appJsSource.includes('id="btn-account-screen-reconcile"'),
    "Detalles de Cuenta debe ofrecer la opción #btn-account-screen-reconcile");
  assert.ok(appJsSource.includes("btn-card-reconcile-account"),
    "Las opciones de cada tarjeta de cuenta deben incluir acceso directo .btn-card-reconcile-account");
});
