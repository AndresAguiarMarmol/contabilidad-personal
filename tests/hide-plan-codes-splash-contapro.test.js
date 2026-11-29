// tests/hide-plan-codes-splash-contapro.test.js — Pruebas unitarias para Spec 055
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const htmlPath = path.join(__dirname, "..", "index.html");
const appJsPath = path.join(__dirname, "..", "assets", "js", "app.js");
const htmlContent = fs.readFileSync(htmlPath, "utf-8");
const appJsContent = fs.readFileSync(appJsPath, "utf-8");

test("Spec 055 - RF-6 & RF-7: index.html contiene #app-splash-screen con 'ContaPro' en Amarillo, Azul y Rojo", () => {
  // 1. Debe existir el splash screen
  assert.match(
    htmlContent,
    /id="app-splash-screen"[^>]*class="[^"]*fixed\s+inset-0/i,
    "Debe existir el elemento #app-splash-screen con fixed inset-0 para cubrir la pantalla al cargar"
  );

  // 2. Debe contener la palabra ContaPro
  assert.match(
    htmlContent,
    /ContaPro/i,
    "El splash debe mostrar la palabra ContaPro"
  );

  // 3. Debe incluir los 3 colores (Amarillo, Azul, Rojo) mediante clases y/o estilos
  assert.ok(
    htmlContent.includes("#FACC15") || htmlContent.includes("text-yellow") || htmlContent.includes("bg-yellow"),
    "El splash debe incluir el color Amarillo (#FACC15 o yellow)"
  );
  assert.ok(
    htmlContent.includes("#2563EB") || htmlContent.includes("text-blue") || htmlContent.includes("bg-blue"),
    "El splash debe incluir el color Azul (#2563EB o blue)"
  );
  assert.ok(
    htmlContent.includes("#DC2626") || htmlContent.includes("#EF4444") || htmlContent.includes("text-red") || htmlContent.includes("bg-red"),
    "El splash debe incluir el color Rojo (#DC2626 o red)"
  );
});

test("Spec 055 - RF-8: app.js incluye función para desvanecer el splash screen tras cargar", () => {
  assert.match(
    appJsContent,
    /function\s+dismissSplashScreen/i,
    "app.js debe definir la función dismissSplashScreen para ocultar suavemente el splash"
  );
  assert.match(
    appJsContent,
    /dismissSplashScreen\(\)/i,
    "dismissSplashScreen debe ser invocada durante el arranque de la app"
  );
});

test("Spec 055 - RF-1: renderChartOfAccounts no incluye la columna 'Código' en la tabla", () => {
  // Extraer el bloque de renderChartOfAccounts
  const match = appJsContent.match(/function\s+renderChartOfAccounts\(\)[\s\S]*?safeRenderIcons\(\);/);
  assert.ok(match, "Debe existir la función renderChartOfAccounts");
  const chartCode = match[0];

  // No debe existir <th>Código</th>
  assert.strictEqual(
    /<th[^>]*>Código<\/th>/i.test(chartCode),
    false,
    "renderChartOfAccounts no debe contener la cabecera <th>Código</th>"
  );

  // No debe renderizar el código de la cuenta en td directo
  assert.strictEqual(
    chartCode.includes("${escapeHtml(acc.code)}"),
    false,
    "No debe mostrar directamente acc.code en las celdas de la tabla del plan"
  );
});

test("Spec 055 - RF-2 & RF-3: renderChartOfAccounts no expone números correlativos en KPIs ni nombres de clase", () => {
  const match = appJsContent.match(/function\s+renderChartOfAccounts\(\)[\s\S]*?safeRenderIcons\(\);/);
  assert.ok(match, "Debe existir la función renderChartOfAccounts");
  const chartCode = match[0];

  // KPIs sin números
  assert.strictEqual(chartCode.includes(">1. Activos<"), false, "KPI no debe tener '1. Activos'");
  assert.strictEqual(chartCode.includes(">2. Pasivos<"), false, "KPI no debe tener '2. Pasivos'");
  assert.strictEqual(chartCode.includes(">3. Patrimonio<"), false, "KPI no debe tener '3. Patrimonio'");
  assert.strictEqual(chartCode.includes(">4. Ingresos<"), false, "KPI no debe tener '4. Ingresos'");
  assert.strictEqual(chartCode.includes(">5. Gastos<"), false, "KPI no debe tener '5. Gastos'");

  // Nombres de clase sin "CLASE X:"
  assert.strictEqual(chartCode.includes('name: "CLASE 1: ACTIVOS"'), false, "No debe incluir 'CLASE 1:'");
  assert.strictEqual(chartCode.includes('name: "CLASE 2: PASIVOS"'), false, "No debe incluir 'CLASE 2:'");
  assert.strictEqual(chartCode.includes('name: "CLASE 3: PATRIMONIO NETO"'), false, "No debe incluir 'CLASE 3:'");
  assert.strictEqual(chartCode.includes('name: "CLASE 4: INGRESOS"'), false, "No debe incluir 'CLASE 4:'");
  assert.strictEqual(chartCode.includes('name: "CLASE 5: GASTOS"'), false, "No debe incluir 'CLASE 5:'");
});

test("Spec 055 - RF-4: openPlanAccountModal no expone códigos en su título de edición", () => {
  assert.strictEqual(
    appJsContent.includes("Editar Cuenta Contable: ${existing.code}"),
    false,
    "El título de edición no debe exponer el código numérico"
  );
});
