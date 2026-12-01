// tests/sort-transactions-multicriteria.test.js — Pruebas TDD para Spec 060
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const Calculations = require("../assets/js/financeCalculations.js");
const htmlContent = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf-8");
const appContent = fs.readFileSync(path.join(__dirname, "..", "assets", "js", "app.js"), "utf-8");

const mockAccounts = [
  { id: "ACC-1", name: "Banco Estado" },
  { id: "ACC-2", name: "Efectivo Billetera" },
  { id: "ACC-3", name: "Santander Crédito" }
];

const mockTxs = [
  { id: "TX-1", date: "2026-11-10T00:00:00.000Z", supplier: "Tottus", category: "Supermercado", accountId: "ACC-3", amount: 45000, type: "expense" },
  { id: "TX-2", date: "2026-11-25T00:00:00.000Z", supplier: "Doctor Simi", category: "Medicinas Yaneth", accountId: "ACC-1", amount: 12000, type: "expense" },
  { id: "TX-3", date: "2026-11-20T00:00:00.000Z", supplier: "", category: "Alimentación", accountId: "ACC-2", amount: 85000, type: "expense" },
  { id: "TX-4", date: "2026-11-28T00:00:00.000Z", supplier: "Tottus", category: "Alimentación", accountId: "ACC-1", amount: 30000, type: "expense" }
];

test("Spec 060 - RF-1: ordenarTransacciones ordena por Proveedor (A-Z y Z-A) dejando vacíos al final y desempatando por fecha reciente", () => {
  assert.equal(typeof Calculations.ordenarTransacciones, "function", "Debe existir Calculations.ordenarTransacciones");

  const asc = Calculations.ordenarTransacciones(mockTxs, "supplier", "asc", mockAccounts);
  // Doctor Simi primero, luego los dos Tottus (TX-4 del 28/11 antes que TX-1 del 10/11), luego sin proveedor al final
  assert.deepEqual(
    asc.map(t => t.id),
    ["TX-2", "TX-4", "TX-1", "TX-3"],
    "Orden por proveedor ascendente debe ubicar A->Z, desempatar Tottus por fecha reciente y dejar vacíos al final"
  );

  const desc = Calculations.ordenarTransacciones(mockTxs, "supplier", "desc", mockAccounts);
  // Tottus primero (TX-4 luego TX-1), luego Doctor Simi, luego sin proveedor al final
  assert.deepEqual(
    desc.map(t => t.id),
    ["TX-4", "TX-1", "TX-2", "TX-3"],
    "Orden por proveedor descendente debe ubicar Z->A y mantener vacíos al final"
  );
});

test("Spec 060 - RF-1: ordenarTransacciones ordena por Categoría (A-Z y Z-A)", () => {
  const asc = Calculations.ordenarTransacciones(mockTxs, "category", "asc", mockAccounts);
  // Alimentación (TX-4 del 28/11, TX-3 del 20/11), Medicinas Yaneth (TX-2), Supermercado (TX-1)
  assert.deepEqual(
    asc.map(t => t.id),
    ["TX-4", "TX-3", "TX-2", "TX-1"]
  );

  const desc = Calculations.ordenarTransacciones(mockTxs, "category", "desc", mockAccounts);
  assert.deepEqual(
    desc.map(t => t.id),
    ["TX-1", "TX-2", "TX-4", "TX-3"]
  );
});

test("Spec 060 - RF-1: ordenarTransacciones ordena por nombre de Cuenta (A-Z y Z-A)", () => {
  const asc = Calculations.ordenarTransacciones(mockTxs, "account", "asc", mockAccounts);
  // Banco Estado (TX-4 del 28/11, TX-2 del 25/11), Efectivo Billetera (TX-3), Santander Crédito (TX-1)
  assert.deepEqual(
    asc.map(t => t.id),
    ["TX-4", "TX-2", "TX-3", "TX-1"]
  );

  const desc = Calculations.ordenarTransacciones(mockTxs, "account", "desc", mockAccounts);
  assert.deepEqual(
    desc.map(t => t.id),
    ["TX-1", "TX-3", "TX-4", "TX-2"]
  );
});

test("Spec 060 - RF-1: ordenarTransacciones ordena por Monto (Mayor a menor y Menor a mayor)", () => {
  const desc = Calculations.ordenarTransacciones(mockTxs, "amount", "desc", mockAccounts);
  assert.deepEqual(
    desc.map(t => t.id),
    ["TX-3", "TX-1", "TX-4", "TX-2"],
    "Monto descendente: 85000, 45000, 30000, 12000"
  );

  const asc = Calculations.ordenarTransacciones(mockTxs, "amount", "asc", mockAccounts);
  assert.deepEqual(
    asc.map(t => t.id),
    ["TX-2", "TX-4", "TX-1", "TX-3"],
    "Monto ascendente: 12000, 30000, 45000, 85000"
  );
});

test("Spec 060 - RF-2: filtrarTransacciones y obtenerMovimientosDeCuenta soportan txSortBy / sortBy multicriterio", () => {
  const byAmount = Calculations.filtrarTransacciones(mockTxs, {
    txSortBy: "amount",
    txSortOrder: "desc",
    accounts: mockAccounts
  });
  assert.deepEqual(byAmount.map(t => t.id), ["TX-3", "TX-1", "TX-4", "TX-2"]);

  const byAccount = Calculations.filtrarTransacciones(mockTxs, {
    txSortBy: "account",
    txSortOrder: "asc",
    accounts: mockAccounts
  });
  assert.deepEqual(byAccount.map(t => t.id), ["TX-4", "TX-2", "TX-3", "TX-1"]);

  const accMovsByAmount = Calculations.obtenerMovimientosDeCuenta(mockTxs, "ACC-1", "asc", "amount", mockAccounts);
  assert.deepEqual(accMovsByAmount.map(t => t.id), ["TX-2", "TX-4"], "En ACC-1: 12000 antes que 30000");
});

test("Spec 060 - RF-3 y RF-4: index.html y app.js exponen selector y cabeceras ordenables para Fecha, Proveedor, Categoría, Cuenta y Monto", () => {
  for (const opt of ["date:desc", "date:asc", "supplier:asc", "supplier:desc", "category:asc", "category:desc", "account:asc", "account:desc", "amount:desc", "amount:asc"]) {
    assert.ok(htmlContent.includes(`value="${opt}"`), `index.html debe incluir la opción de orden "${opt}" en #tx-sort-order`);
  }
  for (const thId of ["th-tx-sort-date", "th-tx-sort-supplier", "th-tx-sort-category", "th-tx-sort-account", "th-tx-sort-amount"]) {
    assert.ok(htmlContent.includes(`id="${thId}"`), `index.html debe incluir la cabecera ordenable #${thId}`);
  }
  assert.ok(appContent.includes("txSortBy"), "app.js debe gestionar state.filters.txSortBy");
  assert.ok(appContent.includes("ordenarTransacciones"), "app.js debe integrarse con ordenamiento multicriterio");
});
