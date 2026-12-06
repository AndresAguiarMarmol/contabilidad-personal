// tests/split-partidas-plan-contable.test.js — Pruebas TDD para Spec 063
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const Calculations = require("../assets/js/financeCalculations.js");
const appContent = fs.readFileSync(path.join(__dirname, "..", "assets", "js", "app.js"), "utf-8");

test("Spec 063 - RF-1: renderSplitLines no muestra 'Concepto (ej. Aspiradora, TV...)' y usa el selector del Plan Contable como campo principal", () => {
  const renderMatch = appContent.match(/function\s+renderSplitLines\(\)\s*\{[\s\S]*?attachSplitLineEvents\(\);\s*\}/);
  assert.ok(renderMatch, "Debe existir function renderSplitLines() en app.js");
  const code = renderMatch[0];

  assert.equal(
    /Aspiradora/i.test(code),
    false,
    "renderSplitLines NO debe contener el texto/placeholder 'Concepto (ej. Aspiradora, TV...)'"
  );
  assert.equal(
    /class="split-input-desc/.test(code),
    false,
    "renderSplitLines no debe presentar el input libre de concepto en lugar de la cuenta del Plan Contable"
  );
  assert.match(
    code,
    /<select[^>]*split-select-target[^>]*flex-1/,
    "El selector de cuenta del Plan Contable (.split-select-target) debe ser el campo principal (flex-1) de cada partida"
  );
});

test("Spec 063 - RF-2: getSplitTargetOptionsHtml prioriza las cuentas del Plan Contable (Gastos/Ingresos y Bienes) antes que cuentas financieras", () => {
  const fnMatch = appContent.match(/function\s+getSplitTargetOptionsHtml\([\s\S]*?\n\s{4}\}/);
  assert.ok(fnMatch, "Debe existir getSplitTargetOptionsHtml() en app.js");
  const code = fnMatch[0];

  // Debe soportar cuentas de Ingresos cuando selectedType === "income"
  assert.match(
    code,
    /selectedType\s*===\s*["']income["']/,
    "getSplitTargetOptionsHtml debe ofrecer cuentas de Ingresos del Plan Contable cuando el movimiento sea de tipo ingreso"
  );

  // El optgroup de cuentas del Plan Contable (Gastos / Ingresos) debe aparecer ANTES que Cuentas Financieras / Tesorería
  const idxPlan = code.search(/Cuentas de Gastos|Plan Contable/i);
  const idxTesoreria = code.search(/Cuentas Financieras|Cuentas Receptores/i);
  assert.ok(idxPlan >= 0, "Debe incluir optgroup de cuentas del Plan Contable");
  assert.ok(idxTesoreria === -1 || idxPlan < idxTesoreria, "Las cuentas del Plan Contable deben aparecer antes que las cuentas financieras");
});

test("Spec 063 - RF-3: toggleSplit y btn-add-split-line asignan por defecto una cuenta válida del Plan Contable (plan:...)", () => {
  const toggleMatch = appContent.match(/toggleSplit\?\.addEventListener\("change"[\s\S]*?renderSplitLines\(\);/);
  assert.ok(toggleMatch, "Debe existir el listener de toggleSplit");
  assert.equal(
    /l\.target\s*=\s*firstDest\s*\?\s*`acc:/.test(toggleMatch[0]),
    false,
    "toggleSplit no debe preseleccionar una cuenta bancaria/tesorería (acc:...) antes que una cuenta del Plan Contable"
  );

  const addBtnMatch = appContent.match(/btn-add-split-line[\s\S]*?renderSplitLines\(\);/);
  assert.ok(addBtnMatch, "Debe existir el listener de #btn-add-split-line");
  assert.equal(
    /target:\s*defaultDest\s*\?\s*`acc:/.test(addBtnMatch[0]),
    false,
    "btn-add-split-line debe inicializar cada partida con una cuenta válida del Plan Contable (plan:...)"
  );
});

test("Spec 063 - RF-4: validarMovimientoSplit exige que cada partida tenga una cuenta contable válida o cuenta destino", () => {
  const accounts = [{ id: "ACC-1", name: "Banco", type: "bank", currentBalance: 100000 }];

  const txSinCuentaEnPartida = {
    amount: 50000,
    accountId: "ACC-1",
    description: "Compra dividida",
    splitLines: [
      { id: "1", amount: 30000, category: "Alimentación & Supermercado", categoryCode: "5.2.01" },
      { id: "2", amount: 20000 } // Sin category, sin categoryCode y sin targetAccountId
    ]
  };

  const resInvalido = Calculations.validarMovimientoSplit(txSinCuentaEnPartida, accounts);
  assert.equal(resInvalido.valida, false, "Debe rechazar una partida sin cuenta contable ni cuenta destino");
  assert.match(resInvalido.error, /cuenta/i);

  const txValida = {
    amount: 50000,
    accountId: "ACC-1",
    description: "Compra dividida",
    splitLines: [
      { id: "1", amount: 30000, category: "Alimentación & Supermercado", categoryCode: "5.2.01" },
      { id: "2", amount: 20000, category: "Salud & Bienestar", categoryCode: "5.4.01" }
    ]
  };

  const resValido = Calculations.validarMovimientoSplit(txValida, accounts);
  assert.equal(resValido.valida, true, "Debe aprobar partidas válidas vinculadas al Plan Contable");
});

test("Spec 063 - RF-2 (Metadatos de subcuentas): obtenerCategoriasDesdePlan expone isSubaccount y parentCode para jerarquía visual", () => {
  const catalog = Calculations.obtenerCatalogoPlanCuentas(
    [
      {
        id: "PLAN-SUB-1",
        code: "5.4.01.01",
        name: "Medicinas Yaneth",
        parentCode: "5.4.01",
        isSubaccount: true,
        classNumber: 5,
        classType: "expense",
        nature: "debit"
      }
    ],
    [],
    []
  );

  const splitCats = Calculations.obtenerCategoriasDesdePlan(catalog, "split");
  const sub = splitCats.find(c => c.code === "5.4.01.01");
  assert.ok(sub, "Las subcuentas personalizadas de Gastos deben aparecer en el selector de Split");
  assert.equal(sub.isSubaccount, true, "Debe exponer isSubaccount: true");
  assert.equal(sub.parentCode, "5.4.01", "Debe exponer parentCode");
});
