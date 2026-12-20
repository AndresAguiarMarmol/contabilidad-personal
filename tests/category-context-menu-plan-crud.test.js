const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const Calculations = require("../assets/js/financeCalculations.js");

const htmlContent = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf-8");
const appJsSource = fs.readFileSync(path.join(__dirname, "..", "assets", "js", "app.js"), "utf-8");

const mockCatalog = [
  { id: "sys-5.2.01", code: "5.2.01", name: "Alimentación & Supermercado", classNumber: 5, isSystem: true, balance: 0, periodMovement: 0 },
  { id: "plan-regalos", code: "5.06.01.01", name: "Regalos", parentCode: "5.06.01", isSubaccount: true, classNumber: 5, isSystem: false, balance: 0, periodMovement: 0 },
  { id: "plan-con-mov", code: "5.8.01", name: "Suscripciones IA", classNumber: 5, isSystem: false, balance: 0, periodMovement: 25000 },
  { id: "sys-4.1.01", code: "4.1.01", name: "Sueldos y Salarios", classNumber: 4, isSystem: true, balance: 0, periodMovement: 0 }
];

test("Spec 070 - RF-1: resolverAccionesCrudCuentaContable determina acciones CRUD, padre sugerido y protección de borrado", () => {
  assert.equal(typeof Calculations.resolverAccionesCrudCuentaContable, "function",
    "Calculations debe exportar resolverAccionesCrudCuentaContable");

  // 1. Cuenta base del sistema: editable, sirve como padre de subcuentas, no eliminable
  const resSys = Calculations.resolverAccionesCrudCuentaContable("5.2.01", mockCatalog, "expense");
  assert.equal(resSys.selectedAccount.code, "5.2.01");
  assert.equal(resSys.defaultClassNumber, 5);
  assert.equal(resSys.suggestedParentCode, "5.2.01");
  assert.equal(resSys.canEdit, true);
  assert.equal(resSys.canDelete, false, "Una cuenta base del sistema no debe poder eliminarse");
  assert.ok(resSys.deleteReason);

  // 2. Subcuenta personalizada sin movimientos: editable y eliminable; su padre sugerido es su parentCode
  const resSub = Calculations.resolverAccionesCrudCuentaContable("5.06.01.01", mockCatalog, "expense");
  assert.equal(resSub.selectedAccount.id, "plan-regalos");
  assert.equal(resSub.suggestedParentCode, "5.06.01");
  assert.equal(resSub.canEdit, true);
  assert.equal(resSub.canDelete, true, "Una subcuenta personalizada sin movimientos debe ser eliminable");

  // 3. Cuenta personalizada CON movimientos en el período: protegida contra borrado
  const resUsed = Calculations.resolverAccionesCrudCuentaContable("5.8.01", mockCatalog, "expense");
  assert.equal(resUsed.canEdit, true);
  assert.equal(resUsed.canDelete, false, "Una cuenta con movimientos no debe poder eliminarse");

  // 4. Tipo ingreso: clase por defecto debe ser 4
  const resInc = Calculations.resolverAccionesCrudCuentaContable("4.1.01", mockCatalog, "income");
  assert.equal(resInc.defaultClassNumber, 4);
  assert.equal(resInc.selectedAccount.code, "4.1.01");
});

test("Spec 070 - RF-2 & RF-3: index.html incluye #category-plan-context-menu dentro de #app-modal y submodal #app-submodal", () => {
  const modalStart = htmlContent.indexOf('id="app-modal"');
  const modalEnd = htmlContent.indexOf("</dialog>", modalStart);
  assert.ok(modalStart !== -1 && modalEnd > modalStart, "Debe existir <dialog id=\"app-modal\">");
  const appModalBlock = htmlContent.slice(modalStart, modalEnd);

  assert.ok(appModalBlock.includes('id="category-plan-context-menu"'),
    "#category-plan-context-menu debe vivir dentro de #app-modal para renderizarse en el top-layer");
  assert.ok(appModalBlock.includes('id="ctx-plan-create"'), "Debe existir opción Crear Cuenta (#ctx-plan-create)");
  assert.ok(appModalBlock.includes('id="ctx-plan-create-sub"'), "Debe existir opción Crear Subcuenta (#ctx-plan-create-sub)");
  assert.ok(appModalBlock.includes('id="ctx-plan-edit"'), "Debe existir opción Editar Cuenta (#ctx-plan-edit)");
  assert.ok(appModalBlock.includes('id="ctx-plan-view-all"'), "Debe existir opción Ver/Gestionar Catálogo (#ctx-plan-view-all)");
  assert.ok(appModalBlock.includes('id="ctx-plan-delete"'), "Debe existir opción Eliminar Cuenta (#ctx-plan-delete)");

  assert.ok(htmlContent.includes('id="app-submodal"'), "Debe existir <dialog id=\"app-submodal\"> para CRUD sin perder el formulario de movimiento");
  assert.ok(htmlContent.includes('id="submodal-title"') && htmlContent.includes('id="submodal-body"'),
    "#app-submodal debe incluir #submodal-title y #submodal-body");
});

test("Spec 070 - RF-2, RF-3 & RF-4: app.js vincula contextmenu en Categoría/Cuenta Contable y refresca el selector sin cerrar #app-modal", () => {
  assert.ok(appJsSource.includes("abrirMenuContextualCuentaContable"),
    "app.js debe implementar abrirMenuContextualCuentaContable");
  assert.ok(appJsSource.includes("cerrarMenuContextualCuentaContable"),
    "app.js debe implementar cerrarMenuContextualCuentaContable");
  assert.ok(appJsSource.includes("openPlanCatalogCrudSubmodal"),
    "app.js debe implementar openPlanCatalogCrudSubmodal para lectura/gestión rápida en submodal");
  assert.ok(appJsSource.includes("useSubmodal"),
    "openPlanAccountModal debe soportar apertura en #app-submodal sin sobrescribir #app-modal");
  assert.ok(appJsSource.includes('id="btn-category-crud-menu"'),
    "openTransactionModal debe incluir acceso rápido #btn-category-crud-menu además de clic derecho");
});
