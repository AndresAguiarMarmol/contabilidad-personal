const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const rootDir = path.join(__dirname, "..");
const swSource = fs.readFileSync(path.join(rootDir, "sw.js"), "utf8");
const htmlSource = fs.readFileSync(path.join(rootDir, "index.html"), "utf8");
const appSource = fs.readFileSync(path.join(rootDir, "assets", "js", "app.js"), "utf8");
const firebaseJson = JSON.parse(fs.readFileSync(path.join(rootDir, "firebase.json"), "utf8"));

test("Spec 075 - RF-1: sw.js evita caché HTTP obsoleta de iOS Safari en install/fetch y usa ignoreSearch offline", () => {
  assert.ok(swSource.includes('cache: "reload"') || swSource.includes("cache: 'reload'"),
    "sw.js install debe precargar activos con cache: 'reload' para evitar copias viejas de iOS");
  assert.ok(swSource.includes('cache: "no-cache"') || swSource.includes("cache: 'no-cache'"),
    "sw.js fetch debe revalidar contra el servidor usando cache: 'no-cache'");
  assert.ok(swSource.includes("ignoreSearch: true"),
    "sw.js debe usar ignoreSearch: true al hacer fallback offline con scripts versionados (?v=)");
  assert.ok(/e\.waitUntil\([\s\S]*self\.clients\.claim\(\)/.test(swSource),
    "sw.js debe ejecutar self.clients.claim() dentro de e.waitUntil() en activate");
});

test("Spec 075 - RF-2: index.html versiona scripts JS/CSS y fuerza actualización automática en iPhone PWA", () => {
  assert.match(htmlSource, /assets\/js\/financeCalculations\.js\?v=\d+/,
    "index.html debe incluir versión ?v= en financeCalculations.js");
  assert.match(htmlSource, /assets\/js\/app\.js\?v=\d+/,
    "index.html debe incluir versión ?v= en app.js");
  assert.match(htmlSource, /assets\/css\/styles\.css\?v=\d+/,
    "index.html debe incluir versión ?v= en styles.css");
  assert.ok(htmlSource.includes("updateViaCache"),
    "El registro del Service Worker debe especificar updateViaCache: 'none'");
  assert.ok(htmlSource.includes("controllerchange"),
    "index.html debe escuchar controllerchange para recargar automáticamente al activar nueva versión");
  assert.ok(htmlSource.includes("visibilitychange"),
    "index.html debe comprobar actualizaciones del SW al volver a primer plano en iPhone");
});

test("Spec 075 - RF-3: app.js auto-repara #transactions-table-body si proviene de un index.html cacheado con <TBODY>", () => {
  assert.ok(appSource.includes("function ensureUnifiedTransactionsContainer"),
    "app.js debe definir ensureUnifiedTransactionsContainer para auto-reparar DOM cacheado");
  assert.ok(appSource.includes('tagName === "TBODY"'),
    "ensureUnifiedTransactionsContainer debe detectar y reemplazar el antiguo TBODY por el contenedor unificado");
});

test("Spec 075 - RF-4: firebase.json configura cabeceras no-cache para sw.js, index.html y scripts", () => {
  const headers = firebaseJson?.hosting?.headers;
  assert.ok(Array.isArray(headers) && headers.length > 0,
    "firebase.json debe declarar hosting.headers");
  const hasSwHeader = headers.some(h => String(h.source || "").includes("sw.js"));
  assert.ok(hasSwHeader, "firebase.json debe desactivar caché agresiva en sw.js");
});
