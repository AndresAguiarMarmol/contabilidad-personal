// tests/sort-transactions-by-date.test.js — Pruebas TDD para Spec 059
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const Calculations = require("../assets/js/financeCalculations.js");
const htmlContent = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf-8");
const appContent = fs.readFileSync(path.join(__dirname, "..", "assets", "js", "app.js"), "utf-8");

test("Spec 059 - RF-1: ordenarTransaccionesPorFecha ordena inmutablemente en modo desc (por defecto) y asc con desempate estable", () => {
  assert.equal(typeof Calculations.ordenarTransaccionesPorFecha, "function", "Debe existir Calculations.ordenarTransaccionesPorFecha");

  const txs = [
    { id: "TX-1", date: "2026-11-15T00:00:00.000Z", updatedAt: "2026-11-15T10:00:00.000Z", description: "Medio" },
    { id: "TX-2", date: "2026-12-01T00:00:00.000Z", updatedAt: "2026-12-01T09:00:00.000Z", description: "Más reciente 1" },
    { id: "TX-3", date: "2026-10-05T00:00:00.000Z", updatedAt: "2026-10-05T08:00:00.000Z", description: "Más antiguo" },
    { id: "TX-4", date: "2026-12-01T00:00:00.000Z", updatedAt: "2026-12-01T14:00:00.000Z", description: "Más reciente 2 (desempate)" }
  ];

  const originalIds = txs.map(t => t.id);

  const desc = Calculations.ordenarTransaccionesPorFecha(txs, "desc");
  assert.deepEqual(
    desc.map(t => t.id),
    ["TX-4", "TX-2", "TX-1", "TX-3"],
    "En orden descendente debe ordenar de más reciente a más antiguo y desempatar por updatedAt descendente"
  );

  const asc = Calculations.ordenarTransaccionesPorFecha(txs, "asc");
  assert.deepEqual(
    asc.map(t => t.id),
    ["TX-3", "TX-1", "TX-2", "TX-4"],
    "En orden ascendente debe ordenar de más antiguo a más reciente y desempatar por updatedAt ascendente"
  );

  // Inmutabilidad del array original
  assert.deepEqual(txs.map(t => t.id), originalIds, "No debe mutar el array original");
});

test("Spec 059 - RF-1 (Defensivo): ordenarTransaccionesPorFecha maneja fechas nulas, vacías o inválidas sin errores", () => {
  const txs = [
    { id: "TX-INVALID", date: "fecha-rota", description: "Inválida" },
    { id: "TX-OK", date: "2026-11-20T00:00:00.000Z", description: "Válida" },
    { id: "TX-EMPTY", date: "", description: "Vacía" }
  ];

  const desc = Calculations.ordenarTransaccionesPorFecha(txs, "desc");
  assert.equal(desc[0].id, "TX-OK", "La fecha válida debe ubicarse antes que fechas inválidas o vacías en orden descendente");
  assert.equal(desc.length, 3);
});

test("Spec 059 - RF-2: filtrarTransacciones siempre devuelve resultados organizados por fecha (desc por defecto y soporte asc)", () => {
  const unorderedTxs = [
    { id: "TX-OLD", date: "2026-11-02T00:00:00.000Z", type: "expense", description: "Supermercado", category: "Alimentación", accountId: "ACC-1", amount: 10000 },
    { id: "TX-NEW", date: "2026-11-29T00:00:00.000Z", type: "expense", description: "Farmacia", category: "Salud", accountId: "ACC-1", amount: 15000 },
    { id: "TX-MID", date: "2026-11-15T00:00:00.000Z", type: "expense", description: "Café", category: "Ocio", accountId: "ACC-1", amount: 5000 }
  ];

  const defaultSorted = Calculations.filtrarTransacciones(unorderedTxs, { type: "expense" });
  assert.deepEqual(
    defaultSorted.map(t => t.id),
    ["TX-NEW", "TX-MID", "TX-OLD"],
    "filtrarTransacciones debe ordenar por fecha descendente por defecto"
  );

  const ascSorted = Calculations.filtrarTransacciones(unorderedTxs, { type: "expense", txSortOrder: "asc" });
  assert.deepEqual(
    ascSorted.map(t => t.id),
    ["TX-OLD", "TX-MID", "TX-NEW"],
    "filtrarTransacciones debe respetar txSortOrder: 'asc'"
  );
});

test("Spec 059 - RF-3: obtenerMovimientosDeCuenta soporta ordenamiento descendente y ascendente por fecha", () => {
  const txs = [
    { id: "TX-A", date: "2026-11-10T00:00:00.000Z", accountId: "ACC-1", type: "expense", amount: 5000 },
    { id: "TX-B", date: "2026-11-25T00:00:00.000Z", accountId: "ACC-1", type: "income", amount: 20000 },
    { id: "TX-C", date: "2026-11-01T00:00:00.000Z", accountId: "ACC-1", type: "expense", amount: 3000 }
  ];

  const desc = Calculations.obtenerMovimientosDeCuenta(txs, "ACC-1", "desc");
  assert.deepEqual(desc.map(t => t.id), ["TX-B", "TX-A", "TX-C"]);

  const asc = Calculations.obtenerMovimientosDeCuenta(txs, "ACC-1", "asc");
  assert.deepEqual(asc.map(t => t.id), ["TX-C", "TX-A", "TX-B"]);
});

test("Spec 059 - RF-4 y RF-5: index.html y app.js exponen selector de orden por fecha, cabecera Fecha ordenable y ordenamiento en Dashboard", () => {
  assert.ok(htmlContent.includes('id="tx-sort-order"'), "index.html debe incluir selector #tx-sort-order en el Libro de Movimientos");
  assert.ok(htmlContent.includes('id="th-tx-sort-date"'), "index.html debe incluir cabecera interactiva #th-tx-sort-date en la columna Fecha");
  assert.ok(appContent.includes("txSortOrder"), "app.js debe mantener estado txSortOrder en state.filters");
  assert.ok(appContent.includes("ordenarTransaccionesPorFecha"), "app.js debe invocar ordenarTransaccionesPorFecha para garantizar orden cronológico");
  assert.ok(appContent.includes("account-detail-sort"), "app.js debe incluir control de orden por fecha en el Detalle de Cuenta");
});
