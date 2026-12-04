// tests/date-timezone-fix.test.js — Pruebas TDD para Spec 061 (Corrección de Desfase de Fechas por Zona Horaria)
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const Calculations = require("../assets/js/financeCalculations.js");
const appContent = fs.readFileSync(path.join(__dirname, "..", "assets", "js", "app.js"), "utf-8");

test("Spec 061 - RF-1: formatearFechaCalendario muestra el día exacto (04 dic 2026) para registros históricos T00:00:00.000Z y YYYY-MM-DD sin desfase UTC-3", () => {
  assert.equal(typeof Calculations.formatearFechaCalendario, "function", "Debe existir Calculations.formatearFechaCalendario");

  // Caso reportado por el usuario: SODIMAX 8750 del 04 de diciembre guardado históricamente como T00:00:00.000Z
  const resHistorico = Calculations.formatearFechaCalendario("2026-12-04T00:00:00.000Z", "es-ES");
  assert.match(resHistorico, /^0?4\b.*dic.*2026/i, `Debe mostrar 04 dic 2026 y nunca 03 dic 2026 (obtenido: "${resHistorico}")`);

  const resSoloFecha = Calculations.formatearFechaCalendario("2026-12-04", "es-ES");
  assert.match(resSoloFecha, /^0?4\b.*dic.*2026/i, `Debe mostrar 04 dic 2026 para fecha YYYY-MM-DD (obtenido: "${resSoloFecha}")`);

  const resMediodia = Calculations.formatearFechaCalendario("2026-12-04T12:00:00.000Z", "es-ES");
  assert.match(resMediodia, /^0?4\b.*dic.*2026/i, `Debe mostrar 04 dic 2026 para fecha T12:00:00.000Z (obtenido: "${resMediodia}")`);

  assert.equal(Calculations.formatearFechaCalendario(""), "-");
  assert.equal(Calculations.formatearFechaCalendario(null), "-");
});

test("Spec 061 - RF-2: normalizarFechaContable guarda YYYY-MM-DD como T12:00:00.000Z inmune a desplazamientos horarios", () => {
  assert.equal(typeof Calculations.normalizarFechaContable, "function", "Debe existir Calculations.normalizarFechaContable");

  assert.equal(Calculations.normalizarFechaContable("2026-12-04"), "2026-12-04T12:00:00.000Z");
  assert.equal(Calculations.normalizarFechaContable("2026-12-04T00:00:00.000Z"), "2026-12-04T12:00:00.000Z");
  assert.equal(Calculations.normalizarFechaContable("2026-01-01"), "2026-01-01T12:00:00.000Z");

  // Sin fecha explícita, usa la fecha local de referencia (ej. 04 dic a las 22:30 hora local NO debe saltar al 05 dic)
  const localNight = new Date(2026, 11, 4, 22, 30, 0);
  assert.equal(Calculations.normalizarFechaContable("", localNight), "2026-12-04T12:00:00.000Z");
});

test("Spec 061 - RF-3: obtenerFechaLocalISO devuelve la fecha calendario local sin saltar de día después de las 21:00 UTC-3", () => {
  assert.equal(typeof Calculations.obtenerFechaLocalISO, "function", "Debe existir Calculations.obtenerFechaLocalISO");

  const localNight = new Date(2026, 11, 4, 23, 45, 0); // 04 de diciembre 23:45 hora local
  assert.equal(Calculations.obtenerFechaLocalISO(localNight), "2026-12-04");

  const localMorning = new Date(2026, 0, 5, 1, 15, 0); // 05 de enero 01:15 hora local
  assert.equal(Calculations.obtenerFechaLocalISO(localMorning), "2026-01-05");
});

test("Spec 061 - RF-4: ordenarTransaccionesPorFecha trata T00:00:00.000Z y T12:00:00.000Z del mismo día como misma fecha calendario", () => {
  const txs = [
    { id: "TX-NEW-EARLIER", date: "2026-12-04T12:00:00.000Z", updatedAt: "2026-12-04T10:00:00.000Z" },
    { id: "TX-OLD-LATER", date: "2026-12-04T00:00:00.000Z", updatedAt: "2026-12-04T18:00:00.000Z" },
    { id: "TX-PREV-DAY", date: "2026-12-03T12:00:00.000Z", updatedAt: "2026-12-03T20:00:00.000Z" }
  ];

  const sorted = Calculations.ordenarTransaccionesPorFecha(txs, "desc");
  assert.deepEqual(
    sorted.map(t => t.id),
    ["TX-OLD-LATER", "TX-NEW-EARLIER", "TX-PREV-DAY"],
    "Dos movimientos del 04/12 deben empatar en fecha calendario y desempatar por updatedAt"
  );
});

test("Spec 061 - RF-1/RF-2/RF-3 (Integración app.js): formatDate delega en formatearFechaCalendario y openTransactionModal usa normalizarFechaContable y obtenerFechaLocalISO", () => {
  assert.ok(appContent.includes("formatearFechaCalendario"), "app.js debe usar formatearFechaCalendario en formatDate");
  assert.ok(appContent.includes("normalizarFechaContable"), "app.js debe usar normalizarFechaContable al guardar movimientos");
  assert.ok(appContent.includes("obtenerFechaLocalISO"), "app.js debe usar obtenerFechaLocalISO para la fecha por defecto de hoy");
  assert.equal(
    /date:\s*dateVal\s*\?\s*new Date\(dateVal\)\.toISOString\(\)/.test(appContent),
    false,
    "app.js no debe convertir dateVal con new Date(dateVal).toISOString() que genera T00:00:00.000Z desfasado"
  );
});
