const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const Calculations = require("../assets/js/financeCalculations.js");
const appJsSource = fs.readFileSync(path.join(__dirname, "..", "assets", "js", "app.js"), "utf8");

test("Spec 073 - RF-1: calcularDatosGraficoTortaGastos genera sectores SVG ordenados que cubren 360°", () => {
  assert.equal(typeof Calculations.calcularDatosGraficoTortaGastos, "function",
    "Calculations debe exportar calcularDatosGraficoTortaGastos");

  const data = Calculations.calcularDatosGraficoTortaGastos({
    Transporte: 50000,
    Alimentación: 150000,
    Servicios: 100000,
    Cero: 0,
    Negativo: -200
  });

  assert.equal(data.total, 300000);
  assert.equal(data.slices.length, 3, "Debe descartar montos <= 0 y devolver 3 categorías");
  assert.equal(data.slices[0].category, "Alimentación");
  assert.equal(data.slices[0].percentage, 50);
  assert.equal(data.slices[1].category, "Servicios");
  assert.equal(data.slices[2].category, "Transporte");

  assert.equal(data.slices[0].startAngle, 0);
  assert.ok(Math.abs(data.slices[data.slices.length - 1].endAngle - 360) < 0.01,
    "Los sectores deben cubrir exactamente 360°");

  data.slices.forEach((s) => {
    assert.ok(s.color && s.color.startsWith("#"), "Cada sector debe tener un color hexadecimal");
    assert.ok(s.pathD && s.pathD.startsWith("M ") && s.pathD.includes(" A ") && s.pathD.endsWith(" Z"),
      `Sector ${s.category} debe incluir un path SVG de cuña válido`);
    assert.equal(s.isFullCircle, false);
  });
});

test("Spec 073 - RF-1: calcularDatosGraficoTortaGastos maneja una sola categoría (100% círculo completo) y estado vacío", () => {
  const single = Calculations.calcularDatosGraficoTortaGastos({ Arriendo: 450000 });
  assert.equal(single.total, 450000);
  assert.equal(single.slices.length, 1);
  assert.equal(single.slices[0].percentage, 100);
  assert.equal(single.slices[0].isFullCircle, true, "Con 1 sola categoría debe marcar isFullCircle=true");

  const empty = Calculations.calcularDatosGraficoTortaGastos({});
  assert.equal(empty.total, 0);
  assert.deepEqual(empty.slices, []);
});

test("Spec 073 - RF-1: calcularDatosGraficoTortaGastos consolida colas largas en 'Otros gastos' respetando maxSlices", () => {
  const expenses = {};
  for (let i = 1; i <= 10; i++) {
    expenses[`Cat ${i}`] = i * 1000;
  }

  const data = Calculations.calcularDatosGraficoTortaGastos(expenses, { maxSlices: 7 });
  assert.equal(data.total, 55000);
  assert.equal(data.slices.length, 7, "Debe limitar a 7 sectores (top 6 + Otros gastos)");
  const last = data.slices[6];
  assert.equal(last.category, "Otros gastos");
  assert.equal(last.isOthers, true);
  assert.equal(last.groupedCount, 4);
  assert.equal(last.amount, 1000 + 2000 + 3000 + 4000);
});

test("Spec 073 - RF-2 y RF-3: renderDashboard sustituye las barras horizontales por el gráfico de torta SVG interactivo", () => {
  assert.ok(appJsSource.includes("calcularDatosGraficoTortaGastos"),
    "app.js debe invocar calcularDatosGraficoTortaGastos en renderDashboard");
  assert.ok(appJsSource.includes('id="dash-expense-pie-chart"'),
    "renderDashboard debe renderizar el SVG #dash-expense-pie-chart");
  assert.ok(appJsSource.includes('id="dash-expense-pie-legend"'),
    "renderDashboard debe renderizar la leyenda #dash-expense-pie-legend");
  assert.ok(appJsSource.includes('id="dash-pie-active-detail"'),
    "renderDashboard debe incluir detalle interactivo #dash-pie-active-detail");
  assert.ok(appJsSource.includes("dash-pie-slice"),
    "El gráfico de torta debe renderizar sectores interactivos .dash-pie-slice");
});
