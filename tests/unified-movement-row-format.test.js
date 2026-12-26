const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const Calculations = require("../assets/js/financeCalculations.js");
const appJsSource = fs.readFileSync(path.join(__dirname, "..", "assets", "js", "app.js"), "utf8");
const htmlContent = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");

test("Spec 074 - RF-1: formatearFechaNaturalMovimiento formatea '21 de diciembre' sin desfase horario e incluye año si difiere", () => {
  assert.equal(typeof Calculations.formatearFechaNaturalMovimiento, "function",
    "Calculations debe exportar formatearFechaNaturalMovimiento");

  assert.equal(
    Calculations.formatearFechaNaturalMovimiento("2026-12-21T00:00:00.000Z", "es-ES", 2026),
    "21 de diciembre"
  );
  assert.equal(
    Calculations.formatearFechaNaturalMovimiento("2026-11-27", "es-ES", 2026),
    "27 de noviembre"
  );
  assert.equal(
    Calculations.formatearFechaNaturalMovimiento("2025-11-27T00:00:00.000Z", "es-ES", 2026),
    "27 de noviembre de 2025"
  );
  assert.equal(
    Calculations.formatearFechaNaturalMovimiento("2026-12-04T12:00:00.000Z", "es-ES", 2026),
    "4 de diciembre"
  );
});

test("Spec 074 - RF-2: resolverEstiloVisualMovimiento organiza Categoría (L1), Cuenta (L2) y Proveedor/Detalle (L3) con icono circular", () => {
  assert.equal(typeof Calculations.resolverEstiloVisualMovimiento, "function",
    "Calculations debe exportar resolverEstiloVisualMovimiento");

  const accounts = [
    { id: "ACC-1", name: "Banco Estado - Corriente", currency: "CLP", type: "bank" },
    { id: "ACC-2", name: "SSO BDV", currency: "VES", type: "bank" }
  ];

  const expenseStyle = Calculations.resolverEstiloVisualMovimiento({
    id: "TX-1",
    type: "expense",
    category: "Casa, jardín",
    accountId: "ACC-1",
    supplier: "Casa Ideas",
    description: "Compra lámpara",
    amount: 5490
  }, accounts);

  assert.equal(expenseStyle.primaryTitle, "Casa, jardín");
  assert.equal(expenseStyle.accountLine, "Banco Estado - Corriente");
  assert.ok(expenseStyle.detailLine.includes("Casa Ideas"));
  assert.equal(expenseStyle.icon, "home");
  assert.ok(expenseStyle.bgColor.startsWith("#"));
  assert.equal(expenseStyle.signPrefix, "-");

  const incomeStyle = Calculations.resolverEstiloVisualMovimiento({
    id: "TX-2",
    type: "income",
    category: "Intereses, dividendos",
    accountId: "ACC-2",
    supplier: "SSO",
    description: "Intereses",
    amount: 130
  }, accounts);

  assert.equal(incomeStyle.primaryTitle, "Intereses, dividendos");
  assert.equal(incomeStyle.accountLine, "SSO BDV");
  assert.ok(incomeStyle.detailLine.includes("SSO"));
  assert.equal(incomeStyle.icon, "percent");
  assert.equal(incomeStyle.signPrefix, "");

  const transferStyle = Calculations.resolverEstiloVisualMovimiento({
    id: "TX-3",
    type: "transfer",
    accountId: "ACC-1",
    toAccountId: "ACC-2",
    description: "Ahorro mensual",
    amount: 10000
  }, accounts);

  assert.equal(transferStyle.primaryTitle, "Transferencia");
  assert.ok(transferStyle.accountLine.includes("Banco Estado - Corriente"));
  assert.ok(transferStyle.accountLine.includes("SSO BDV"));
  assert.equal(transferStyle.icon, "arrow-left-right");
});

test("Spec 074 - RF-3: renderUnifiedMovementRowHtml unifica el formato anexo en Dashboard, Movimientos, Detalle de Cuenta y Conciliación", () => {
  assert.ok(appJsSource.includes("function renderUnifiedMovementRowHtml"),
    "app.js debe definir el renderizador unificado renderUnifiedMovementRowHtml");
  assert.ok(appJsSource.includes("unified-movement-row"),
    "El renderizador unificado debe aplicar la clase .unified-movement-row");

  // Confirmar invocación en las 4 vistas donde se presentan movimientos
  const callMatches = appJsSource.match(/renderUnifiedMovementRowHtml\(/g) || [];
  assert.ok(callMatches.length >= 5,
    `renderUnifiedMovementRowHtml debe definirse y usarse en Dashboard, Movimientos, Detalle de Cuenta y Conciliación (encontradas ${callMatches.length} ocurrencias)`);

  // Confirmar que Dashboard incluye acceso Mostrar más / Ver todos y Libro de Movimientos conserva barra ordenable
  assert.ok(htmlContent.includes('id="dash-recent-transactions"'));
  assert.ok(htmlContent.includes('id="transactions-table-body"'));
  assert.ok(htmlContent.includes('id="th-tx-sort-supplier"'));
});
