const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const Calculations = require("../assets/js/financeCalculations.js");

const htmlContent = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf-8");
const cssContent = fs.readFileSync(path.join(__dirname, "..", "assets", "css", "styles.css"), "utf-8");
const appJsSource = fs.readFileSync(path.join(__dirname, "..", "assets", "js", "app.js"), "utf8");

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

test("Spec 070 - RF-2 & RF-3: index.html define <dialog id=\"category-plan-context-menu\"> en top-layer independiente y <dialog id=\"app-submodal\">", () => {
  // #category-plan-context-menu debe ser un <dialog> propio (no atrapado por el transform/overflow de #app-modal)
  assert.match(htmlContent, /<dialog[^>]*id="category-plan-context-menu"/i,
    "#category-plan-context-menu debe ser un <dialog> independiente en top-layer para no quedar recortado por #app-modal");

  const menuStart = htmlContent.indexOf('id="category-plan-context-menu"');
  const menuEnd = htmlContent.indexOf("</dialog>", menuStart);
  assert.ok(menuStart !== -1 && menuEnd > menuStart);
  const menuBlock = htmlContent.slice(menuStart, menuEnd);

  assert.ok(menuBlock.includes('id="ctx-plan-create"'), "Debe existir opción Crear Cuenta (#ctx-plan-create)");
  assert.ok(menuBlock.includes('id="ctx-plan-create-sub"'), "Debe existir opción Crear Subcuenta (#ctx-plan-create-sub)");
  assert.ok(menuBlock.includes('id="ctx-plan-edit"'), "Debe existir opción Editar Cuenta (#ctx-plan-edit)");
  assert.ok(menuBlock.includes('id="ctx-plan-view-all"'), "Debe existir opción Ver/Gestionar Catálogo (#ctx-plan-view-all)");
  assert.ok(menuBlock.includes('id="ctx-plan-delete"'), "Debe existir opción Eliminar Cuenta (#ctx-plan-delete)");

  assert.ok(htmlContent.includes('id="app-submodal"'), "Debe existir <dialog id=\"app-submodal\"> para CRUD sin perder el formulario de movimiento");
  assert.ok(htmlContent.includes('id="submodal-title"') && htmlContent.includes('id="submodal-body"'),
    "#app-submodal debe incluir #submodal-title y #submodal-body");
});

test("Spec 070 - RF-2 (CSS Top-Layer): styles.css evita containing-block/clipping y no bloquea left/top con inset !important", () => {
  assert.ok(cssContent.includes("dialog#category-plan-context-menu"),
    "styles.css debe estilizar dialog#category-plan-context-menu con posicionamiento viewport limpio");
  assert.match(cssContent, /dialog#category-plan-context-menu[\s\S]*?inset:\s*auto;/i,
    "dialog#category-plan-context-menu debe usar inset: auto sin !important para que menu.style.left/top posicionen en (clientX, clientY)");
  assert.equal(/dialog#category-plan-context-menu[\s\S]*?inset:\s*auto\s*!important/i.test(cssContent), false,
    "No debe usar inset: auto !important porque anula menu.style.left y menu.style.top");
  assert.match(cssContent, /@keyframes\s+modal-enter[\s\S]*?transform:\s*none/i,
    "modal-enter debe terminar en transform: none para no atrapar elementos fixed dentro de diálogos");
});

test("Spec 070 - RF-2, RF-3 & RF-4: app.js autocrea/actualiza dialogos CRUD (inmune a index.html cacheado) y abre con showModal()", () => {
  assert.ok(appJsSource.includes("function ensureCategoryCrudMenuDialog()"),
    "app.js debe implementar ensureCategoryCrudMenuDialog() para garantizar el <dialog> aunque index.html esté cacheado");
  assert.ok(appJsSource.includes("function ensureSubmodalDialog()"),
    "app.js debe implementar ensureSubmodalDialog() para garantizar #app-submodal aunque index.html esté cacheado");

  const fnStart = appJsSource.indexOf("function abrirMenuContextualCuentaContable");
  const fnEnd = appJsSource.indexOf("function eliminarCuentaContableConConfirmacion", fnStart);
  assert.ok(fnStart !== -1 && fnEnd > fnStart);
  const fnBody = appJsSource.slice(fnStart, fnEnd);

  assert.ok(fnBody.includes("ensureCategoryCrudMenuDialog()"),
    "abrirMenuContextualCuentaContable debe usar ensureCategoryCrudMenuDialog()");
  assert.ok(fnBody.includes("menu.showModal"),
    "abrirMenuContextualCuentaContable debe abrir el <dialog> menú con menu.showModal() para mostrarse encima de #app-modal");
  assert.ok(appJsSource.includes("cerrarMenuContextualCuentaContable"),
    "app.js debe implementar cerrarMenuContextualCuentaContable");
  assert.ok(appJsSource.includes("openPlanCatalogCrudSubmodal"),
    "app.js debe implementar openPlanCatalogCrudSubmodal para lectura/gestión rápida en submodal");
  assert.ok(appJsSource.includes("useSubmodal"),
    "openPlanAccountModal debe soportar apertura en #app-submodal sin sobrescribir #app-modal");
  assert.ok(appJsSource.includes('id="btn-category-crud-menu"'),
    "openTransactionModal debe incluir acceso rápido #btn-category-crud-menu además de clic derecho");
});
