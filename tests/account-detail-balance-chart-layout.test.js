const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const Calculations = require("../assets/js/financeCalculations.js");
const appJsSource = fs.readFileSync(path.join(__dirname, "..", "assets", "js", "app.js"), "utf8");

test("Spec 076 - RF-1: calcularSerieSaldoCuentaUltimosDias reconstruye saldo diario exacto incluyendo movimientos previos, transferencias y splits", () => {
  assert.equal(typeof Calculations.calcularSerieSaldoCuentaUltimosDias, "function",
    "Calculations debe exportar calcularSerieSaldoCuentaUltimosDias");

  const account = { id: "ACC-1", name: "Banco Estado", currency: "CLP", initialBalance: 100000 };
  const txs = [
    // Movimiento anterior a la ventana de 7 días (2026-12-20 .. 2026-12-26)
    { id: "TX-0", date: "2026-12-10T12:00:00.000Z", type: "income", accountId: "ACC-1", amount: 50000 },
    // Día 2026-12-22: gasto
    { id: "TX-1", date: "2026-12-22T12:00:00.000Z", type: "expense", accountId: "ACC-1", amount: 20000 },
    // Día 2026-12-24: transferencia recibida con toAmount
    { id: "TX-2", date: "2026-12-24T12:00:00.000Z", type: "transfer", accountId: "ACC-USD", toAccountId: "ACC-1", amount: 10, toAmount: 10000 },
    // Día 2026-12-26: gasto split desde ACC-1
    { id: "TX-3", date: "2026-12-26T12:00:00.000Z", type: "expense", accountId: "ACC-1", amount: 15000, isSplit: true, splitLines: [{ amount: 15000, category: "Hogar" }] }
  ];

  const serie = Calculations.calcularSerieSaldoCuentaUltimosDias(account, txs, {
    days: 7,
    endDate: "2026-12-26"
  });

  assert.equal(serie.points.length, 7, "Debe retornar exactamente 7 puntos diarios consecutivos");
  assert.equal(serie.points[0].date, "2026-12-20");
  assert.equal(serie.points[0].balance, 150000, "Saldo inicial en ventana debe incluir movimientos previos (100k + 50k)");
  assert.equal(serie.points[2].date, "2026-12-22");
  assert.equal(serie.points[2].balance, 130000, "Tras gasto de 20k el saldo debe ser 130k");
  assert.equal(serie.points[4].date, "2026-12-24");
  assert.equal(serie.points[4].balance, 140000, "Tras transferencia recibida de 10k el saldo debe ser 140k");
  assert.equal(serie.points[6].date, "2026-12-26");
  assert.equal(serie.points[6].balance, 125000, "Saldo final tras split de 15k debe ser 125k");

  assert.equal(serie.startBalance, 150000);
  assert.equal(serie.endBalance, 125000);
  assert.equal(serie.periodDelta, -25000);
  assert.ok(serie.linePathD.startsWith("M ") && !serie.linePathD.includes("NaN"), "linePathD debe ser un path SVG válido sin NaN");
  assert.ok(serie.areaPathD.startsWith("M ") && serie.areaPathD.endsWith(" Z") && !serie.areaPathD.includes("NaN"), "areaPathD debe cerrar el área SVG sin NaN");
});

test("Spec 076 - RF-1: calcularSerieSaldoCuentaUltimosDias maneja cuentas sin movimientos (línea plana sin NaN)", () => {
  const account = { id: "ACC-FLAT", name: "Ahorro", currency: "USD", initialBalance: 500 };
  const serie = Calculations.calcularSerieSaldoCuentaUltimosDias(account, [], {
    days: 15,
    endDate: "2026-12-26"
  });

  assert.equal(serie.points.length, 15);
  assert.equal(serie.minBalance, 500);
  assert.equal(serie.maxBalance, 500);
  assert.equal(serie.periodDelta, 0);
  assert.ok(!serie.linePathD.includes("NaN"), "No debe producir NaN cuando minBalance === maxBalance");
  assert.ok(!serie.areaPathD.includes("NaN"), "areaPathD no debe producir NaN en línea plana");
});

test("Spec 076 - RF-2: renderAccountDetailView presenta arriba el Gráfico de Saldo de los Últimos Días y abajo los Movimientos", () => {
  assert.ok(appJsSource.includes("calcularSerieSaldoCuentaUltimosDias"),
    "app.js debe invocar calcularSerieSaldoCuentaUltimosDias");
  assert.ok(appJsSource.includes('id="account-balance-chart-card"'),
    "renderAccountDetailView debe incluir la tarjeta #account-balance-chart-card");
  assert.ok(appJsSource.includes('id="account-balance-chart-svg"'),
    "renderAccountDetailView debe incluir el gráfico SVG #account-balance-chart-svg");
  assert.ok(appJsSource.includes('id="account-chart-range-tabs"'),
    "renderAccountDetailView debe permitir elegir ventana de días (#account-chart-range-tabs)");

  const detailFnStart = appJsSource.indexOf("function renderAccountDetailView()");
  const detailFnEnd = appJsSource.indexOf("function renderChartOfAccounts()", detailFnStart);
  const detailSource = appJsSource.slice(detailFnStart, detailFnEnd);

  const chartPos = detailSource.indexOf('id="account-balance-chart-card"');
  const movementsPos = detailSource.indexOf("${tableContent}");
  assert.ok(chartPos > -1 && movementsPos > -1 && chartPos < movementsPos,
    "En renderAccountDetailView el Gráfico de Saldo debe renderizarse ARRIBA de los movimientos (${tableContent})");
});
