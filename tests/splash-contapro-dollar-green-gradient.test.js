const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const htmlContent = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf-8");

function getSplashBlock() {
  const start = htmlContent.indexOf('id="app-splash-screen"');
  const end = htmlContent.indexOf('id="auth-gate-screen"', start);
  assert.ok(start !== -1 && end > start, "Debe existir el bloque #app-splash-screen en index.html");
  return htmlContent.slice(start, end);
}

test("Spec 069 - RF-1: Título ContaPro en #app-splash-screen usa degradado de verdes iniciado en verde dólar americano (#85BB65)", () => {
  const splash = getSplashBlock();

  assert.match(splash, /ContaPro/, "El splash debe contener el texto continuo 'ContaPro'");
  assert.match(splash, /linear-gradient\([^)]*#85BB65/i, "El degradado debe iniciar con verde dólar americano (#85BB65)");
  assert.match(splash, /background-clip:\s*text/i, "Debe aplicar background-clip: text para colorear las letras con degradado");
  assert.match(splash, /-webkit-background-clip:\s*text/i, "Debe incluir -webkit-background-clip: text para Safari/iOS");
  assert.match(splash, /#10B981|#059669/i, "El degradado debe transitar hacia verdes esmeralda");
});

test("Spec 069 - RF-2: #app-splash-screen elimina los colores tricolor previos (amarillo, azul y rojo)", () => {
  const splash = getSplashBlock();

  assert.equal(splash.includes("#FACC15"), false, "No debe conservar el amarillo #FACC15 en el splash");
  assert.equal(splash.includes("#2563EB"), false, "No debe conservar el azul #2563EB en el splash");
  assert.equal(splash.includes("#DC2626"), false, "No debe conservar el rojo #DC2626 en el splash");
});

test("Spec 069 - RF-2 & RF-3: La barra decorativa inferior también utiliza degradado de verdes y mantiene estructura full-screen", () => {
  const splash = getSplashBlock();

  assert.match(splash, /fixed\s+inset-0/, "Debe conservar cobertura de pantalla completa");
  assert.ok(splash.includes('id="splash-brand-bar"'), "Debe incluir barra decorativa #splash-brand-bar con degradado de verdes");
});
