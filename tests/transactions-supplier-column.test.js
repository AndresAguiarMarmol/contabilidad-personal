// tests/transactions-supplier-column.test.js — Pruebas unitarias para Spec 038: Columna Proveedor en Libro de Movimientos
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const indexPath = path.join(__dirname, "..", "index.html");
const indexContent = fs.readFileSync(indexPath, "utf-8");

const appPath = path.join(__dirname, "..", "assets", "js", "app.js");
const appContent = fs.readFileSync(appPath, "utf-8");

const Calculations = require("../assets/js/financeCalculations.js");

test("Spec 038 - RF-1: index.html incluye control de Proveedor / Beneficiario en el Libro de Movimientos", () => {
  // Compatible con Formato Anexo unificado (Spec 074) y ordenamiento multicriterio (Spec 060)
  assert.match(
    indexContent,
    /id="th-tx-sort-supplier"[\s\S]*?Proveedor(?:\s*\/\s*Beneficiario)?/i,
    "El Libro de Movimientos en index.html debe incluir el control ordenable de Proveedor / Beneficiario"
  );
});

test("Spec 038 - RF-2: app.js renderiza el Proveedor / Beneficiario en renderTransactions (Formato Anexo Spec 074)", () => {
  assert.ok(
    appContent.includes("renderUnifiedMovementRowHtml") && appContent.includes("resolverEstiloVisualMovimiento"),
    "renderTransactions debe mostrar tx.supplier a través del renderizador unificado renderUnifiedMovementRowHtml"
  );
  assert.ok(
    appContent.includes("No hay movimientos que coincidan con los filtros aplicados."),
    "renderTransactions debe conservar el mensaje de lista vacía"
  );
});

test("Spec 038 - RF-3: app.js incluye ordenamiento y visualización de Proveedor en Detalle de Cuenta (renderAccountDetailView)", () => {
  assert.match(
    appContent,
    /id="th-account-detail-sort-supplier"[\s\S]*?Proveedor(?:\s*\/\s*Beneficiario)?/i,
    "renderAccountDetailView debe incluir el control de Proveedor / Beneficiario"
  );
});

test("Spec 038 - RF-4: Calculations.filtrarTransacciones busca por nombre de Proveedor", () => {
  const txs = [
    { id: "tx-1", description: "Compra de víveres", supplier: "Supermercado Líder", category: "Alimentación", amount: 45000, type: "expense" },
    { id: "tx-2", description: "Carga de combustible", supplier: "Copec", category: "Transporte", amount: 30000, type: "expense" },
    { id: "tx-3", description: "Pago de servicios", supplier: "Enel Distribución", category: "Vivienda", amount: 28000, type: "expense" }
  ];

  // Búsqueda por coincidencia parcial de proveedor
  const resLider = Calculations.filtrarTransacciones(txs, { search: "Líder" });
  assert.equal(resLider.length, 1);
  assert.equal(resLider[0].id, "tx-1");

  const resCopec = Calculations.filtrarTransacciones(txs, { search: "copec" });
  assert.equal(resCopec.length, 1);
  assert.equal(resCopec[0].id, "tx-2");

  const resEnel = Calculations.filtrarTransacciones(txs, { search: "enel" });
  assert.equal(resEnel.length, 1);
  assert.equal(resEnel[0].id, "tx-3");
});
