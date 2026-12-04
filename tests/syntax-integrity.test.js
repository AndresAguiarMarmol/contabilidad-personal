// tests/syntax-integrity.test.js — Verificación automática de sintaxis válida para todos los scripts del proyecto
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const ROOT_DIR = path.join(__dirname, "..");
const JS_FILES = [
  "assets/js/app.js",
  "assets/js/financeCalculations.js",
  "assets/js/i18n.js",
  "assets/js/storage.js",
  "assets/js/dbAdapter.js",
  "assets/js/license.js",
  "assets/js/mockData.js",
  "sw.js"
];

for (const relPath of JS_FILES) {
  test(`Integridad sintáctica: ${relPath} debe compilar sin errores de sintaxis (SyntaxError)`, () => {
    const absPath = path.join(ROOT_DIR, relPath);
    const code = fs.readFileSync(absPath, "utf-8");
    assert.doesNotThrow(
      () => new vm.Script(code, { filename: relPath }),
      `El archivo ${relPath} contiene un error de sintaxis que impediría el arranque de la app`
    );
  });
}

test("Arranque defensivo: startApp() protege dismissSplashScreen() dentro de un bloque finally", () => {
  const appCode = fs.readFileSync(path.join(ROOT_DIR, "assets/js/app.js"), "utf-8");
  assert.match(
    appCode,
    /function\s+startApp\(\)\s*\{\s*try\s*\{[\s\S]*?finally\s*\{\s*dismissSplashScreen\(\);/m,
    "startApp() debe garantizar la ejecución de dismissSplashScreen() en un bloque finally para evitar pantallas congeladas"
  );
});
