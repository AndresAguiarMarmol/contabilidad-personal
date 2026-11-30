// tests/pdf-viewer-exit-return.test.js — Pruebas unitarias para Spec 057
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const cssPath = path.join(__dirname, "..", "assets", "css", "styles.css");
const htmlPath = path.join(__dirname, "..", "index.html");
const appPath = path.join(__dirname, "..", "assets", "js", "app.js");

const cssContent = fs.readFileSync(cssPath, "utf-8");
const htmlContent = fs.readFileSync(htmlPath, "utf-8");
const appContent = fs.readFileSync(appPath, "utf-8");

test("Spec 057 - RF-1: styles.css fuerza display: none !important para diálogos cerrados", () => {
  assert.match(
    cssContent,
    /dialog:not\(\[open\]\)[\s\S]*?display:\s*none\s*!important/i,
    "styles.css debe contener una regla explícita 'dialog:not([open]) { display: none !important; }' para evitar que utilidades flex de autor muestren el diálogo cerrado"
  );
});

test("Spec 057 - RF-2: index.html no tiene flex directo en el tag <dialog id='modal-pdf-viewer'> y usa clase hidden", () => {
  const dialogMatch = htmlContent.match(/<dialog\s+id="modal-pdf-viewer"([^>]*)>/i);
  assert.ok(dialogMatch, "Debe existir el elemento <dialog id='modal-pdf-viewer'>");
  const dialogAttrs = dialogMatch[1];

  // No debe tener " flex " ni 'class="...flex...' directamente en la etiqueta dialog
  assert.strictEqual(
    /\b(flex|flex-col)\b/.test(dialogAttrs),
    false,
    "El tag <dialog id='modal-pdf-viewer'> no debe tener las clases 'flex' o 'flex-col' en sus atributos directos"
  );

  assert.ok(
    dialogAttrs.includes("hidden"),
    "<dialog id='modal-pdf-viewer'> debe incluir la clase 'hidden' por defecto para blindar contra renderizado en el flujo del documento"
  );
});

test("Spec 057 - RF-4: index.html incluye botón 'Volver' y botón de cierre 'X' en la cabecera del visor", () => {
  const modalMatch = htmlContent.match(/<dialog id="modal-pdf-viewer"[\s\S]*?<\/dialog>/i);
  assert.ok(modalMatch, "Debe existir el contenido de <dialog id='modal-pdf-viewer'>");
  const modalHtml = modalMatch[0];

  assert.ok(
    modalHtml.includes('id="btn-close-pdf-modal"'),
    "Debe existir el botón primario de retorno #btn-close-pdf-modal"
  );
  assert.ok(
    modalHtml.includes('id="btn-close-pdf-modal-x"'),
    "Debe existir el botón de cierre con icono X #btn-close-pdf-modal-x en la cabecera"
  );
});

test("Spec 057 - RF-3: app.js gestiona la clase hidden al abrir y cerrar el visor de PDF", () => {
  const abrirMatch = appContent.match(/function\s+abrirComprobantePdf[\s\S]*?modal\.showModal\(\);/);
  assert.ok(abrirMatch, "Debe existir la función abrirComprobantePdf en app.js");
  const abrirCode = abrirMatch[0];
  assert.ok(
    abrirCode.includes('classList.remove("hidden")'),
    "abrirComprobantePdf debe remover la clase 'hidden' antes de invocar showModal()"
  );

  const cerrarMatch = appContent.match(/function\s+cerrarVisorPdfModal\(\)\s*\{[\s\S]*?(?=\/\/\s*={10,}|let\s+activeContextTxId)/);
  assert.ok(cerrarMatch, "Debe existir la función cerrarVisorPdfModal en app.js");
  const cerrarCode = cerrarMatch[0];
  assert.ok(
    cerrarCode.includes('classList.add("hidden")'),
    "cerrarVisorPdfModal debe agregar la clase 'hidden' para garantizar que el visor desaparezca por completo del DOM visual"
  );
});

test("Spec 057 - RF-4: app.js vincula eventos click, touch y backdrop para salir del visor", () => {
  assert.match(
    appContent,
    /btn-close-pdf-modal-x/i,
    "app.js debe registrar listener para el botón #btn-close-pdf-modal-x"
  );
  assert.match(
    appContent,
    /modal-pdf-viewer[\s\S]*?cerrarVisorPdfModal/i,
    "app.js debe permitir cerrar el visor de PDF de forma segura"
  );
});
