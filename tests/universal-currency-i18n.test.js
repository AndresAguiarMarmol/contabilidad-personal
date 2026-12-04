// tests/universal-currency-i18n.test.js — Pruebas TDD para Spec 062 (Universalización: Moneda Base + Nombres Neutros + Multi-idioma)
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const Calculations = require("../assets/js/financeCalculations.js");
const htmlContent = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf-8");
const appContent = fs.readFileSync(path.join(__dirname, "..", "assets", "js", "app.js"), "utf-8");

test("Spec 062 - RF-1: obtenerMonedaBase detecta la moneda isBase activa y CURRENCIES_CATALOG_GLOBAL expone divisas internacionales", () => {
  assert.equal(typeof Calculations.obtenerMonedaBase, "function", "Debe existir Calculations.obtenerMonedaBase");
  assert.ok(Array.isArray(Calculations.CURRENCIES_CATALOG_GLOBAL), "Debe existir CURRENCIES_CATALOG_GLOBAL");

  const codes = Calculations.CURRENCIES_CATALOG_GLOBAL.map(c => c.code);
  for (const code of ["USD", "EUR", "CLP", "MXN", "COP", "ARS", "PEN", "BRL", "GBP"]) {
    assert.ok(codes.includes(code), `El catálogo global debe incluir la moneda ${code}`);
  }

  const baseUsd = Calculations.obtenerMonedaBase([
    { code: "CLP", name: "Peso Chileno", symbol: "$", rateToCLP: 0.00105, isBase: false },
    { code: "USD", name: "Dólar Estadounidense", symbol: "US$", rateToCLP: 1.0, isBase: true }
  ]);
  assert.equal(baseUsd.code, "USD");
  assert.equal(baseUsd.isBase, true);
});

test("Spec 062 - RF-2: establecerMonedaBase recalcula proporcionalmente las tasas y agrega moneda global si no existía", () => {
  assert.equal(typeof Calculations.establecerMonedaBase, "function", "Debe existir Calculations.establecerMonedaBase");

  const initial = [
    { code: "CLP", name: "Peso Chileno", symbol: "$", rateToCLP: 1.0, isBase: true },
    { code: "USD", name: "Dólar Estadounidense", symbol: "US$", rateToCLP: 950.0, isBase: false },
    { code: "EUR", name: "Euro", symbol: "€", rateToCLP: 1020.0, isBase: false }
  ];

  // Cambiar moneda base a USD
  const rebasedUsd = Calculations.establecerMonedaBase(initial, "USD");
  const usd = rebasedUsd.find(c => c.code === "USD");
  const clp = rebasedUsd.find(c => c.code === "CLP");
  const eur = rebasedUsd.find(c => c.code === "EUR");

  assert.equal(usd.isBase, true);
  assert.equal(usd.rateToCLP, 1.0);
  assert.equal(clp.isBase, false);
  assert.ok(Math.abs(clp.rateToCLP - (1 / 950)) < 0.0001, "CLP debe quedar en ~1/950 respecto a USD");
  assert.equal(eur.isBase, false);
  assert.ok(Math.abs(eur.rateToCLP - (1020 / 950)) < 0.001, "EUR debe quedar en ~1020/950 respecto a USD");

  // Cambiar a una moneda nueva del catálogo global (MXN) que no estaba en initial
  const rebasedMxn = Calculations.establecerMonedaBase(initial, "MXN");
  const mxn = rebasedMxn.find(c => c.code === "MXN");
  assert.ok(mxn, "Debe agregar automáticamente MXN desde el catálogo global");
  assert.equal(mxn.isBase, true);
  assert.equal(mxn.rateToCLP, 1.0);
  assert.equal(rebasedMxn.filter(c => c.isBase).length, 1, "Solo debe haber exactamente una moneda con isBase: true");
});

test("Spec 062 - RF-3: calcularPatrimonioNeto, calcularConversionMoneda y generarBalanceGeneral usan la moneda base activa (ej. USD)", () => {
  const currenciesUsdBase = [
    { code: "USD", name: "Dólar Estadounidense", symbol: "US$", rateToCLP: 1.0, isBase: true },
    { code: "EUR", name: "Euro", symbol: "€", rateToCLP: 1.1, isBase: false }
  ];

  const accounts = [
    { id: "ACC-1", name: "Checking USD", type: "bank", currentBalance: 1000, currency: "USD", isExcludedFromTotal: false },
    { id: "ACC-2", name: "Savings EUR", type: "savings", currentBalance: 500, currency: "EUR", isExcludedFromTotal: false }
  ];

  // 1000 USD + (500 EUR * 1.1) = 1550 USD
  const nw = Calculations.calcularPatrimonioNeto(accounts, currenciesUsdBase);
  assert.equal(nw.baseCurrency, "USD");
  assert.equal(Math.round(nw.assets), 1550);
  assert.equal(Math.round(nw.netWorth), 1550);

  // Conversión USD -> EUR (110 USD / 1.1 = 100 EUR)
  const conv = Calculations.calcularConversionMoneda(110, "USD", "EUR", currenciesUsdBase);
  assert.equal(Math.round(conv.targetAmount), 100);

  // Balance General en USD
  const catalog = Calculations.obtenerCatalogoPlanCuentas([], accounts, []);
  const balance = Calculations.generarBalanceGeneral(accounts, catalog, [], { currencies: currenciesUsdBase });
  assert.equal(balance.monedaReporte, "USD");
  assert.equal(Math.round(balance.activos.circulante.total), 1550);
  assert.ok(balance.notasCambiarias.some(n => n.message.includes("USD")), "La nota cambiaria debe expresar la tasa en la moneda base USD");
});

test("Spec 062 - RF-3 (Sync): fusionarEstadoContable respeta el cambio remoto/local de moneda base sin forzar doble isBase", () => {
  const local = {
    currencies: [
      { code: "CLP", name: "Peso Chileno", symbol: "$", rateToCLP: 1.0, isBase: true, updatedAt: "2026-12-01T10:00:00.000Z" },
      { code: "USD", name: "Dólar Estadounidense", symbol: "US$", rateToCLP: 950.0, isBase: false, updatedAt: "2026-12-01T10:00:00.000Z" }
    ]
  };
  const remote = {
    currencies: [
      { code: "CLP", name: "Peso Chileno", symbol: "$", rateToCLP: 0.001053, isBase: false, updatedAt: "2026-12-04T15:00:00.000Z" },
      { code: "USD", name: "Dólar Estadounidense", symbol: "US$", rateToCLP: 1.0, isBase: true, updatedAt: "2026-12-04T15:00:00.000Z" }
    ]
  };

  const res = Calculations.fusionarEstadoContable(local, remote);
  const bases = res.mergedState.currencies.filter(c => c.isBase);
  assert.equal(bases.length, 1, "Tras fusionar solo debe existir una moneda base");
  assert.equal(bases[0].code, "USD", "La moneda base más reciente (USD) debe prevalecer");
});

test("Spec 062 - RF-4: Módulo I18n existe, soporta Español Neutro (es) e Inglés (en) y traduce cuentas base", () => {
  const i18nPath = path.join(__dirname, "..", "assets", "js", "i18n.js");
  assert.equal(fs.existsSync(i18nPath), true, "Debe existir assets/js/i18n.js");

  const I18n = require(i18nPath);
  assert.equal(typeof I18n.t, "function", "I18n debe exportar t(key, lang)");
  assert.equal(typeof I18n.traducirNombreCuenta, "function", "I18n debe exportar traducirNombreCuenta(acc, lang)");

  assert.equal(I18n.t("nav.dashboard", "en"), "Dashboard");
  assert.equal(I18n.t("nav.transactions", "en"), "Transactions");
  assert.match(I18n.t("nav.settings", "es"), /Configuración/i);

  const translatedAcc = I18n.traducirNombreCuenta({ id: "P-5-2-01", code: "5.2.01", name: "Alimentación & Supermercado", isSystem: true }, "en");
  assert.equal(translatedAcc, "Food & Groceries");

  // Cuenta personalizada del usuario no debe ser sobrescrita por traducciones base
  const customAcc = I18n.traducirNombreCuenta({ id: "PLAN-CUSTOM-1", code: "5.2.01.01", name: "Medicinas Yaneth", isSystem: false }, "en");
  assert.equal(customAcc, "Medicinas Yaneth");

  // Catálogo base usa nombres neutros (sin 'Cuenta Vista' ni 'normativa chilena')
  const bankBase = Calculations.CATALOGO_PLAN_CUENTAS_PERSONAL_BASE.find(c => c.code === "1.1.02");
  assert.ok(bankBase && !/Vista/i.test(bankBase.name), "1.1.02 debe usar nombre neutro en español sin el localismo chileno 'Vista'");
});

test("Spec 062 - RF-5: index.html y app.js exponen selectores de Moneda Base e Idioma y cargan i18n.js", () => {
  assert.ok(htmlContent.includes('assets/js/i18n.js'), "index.html debe cargar assets/js/i18n.js");
  assert.ok(htmlContent.includes('id="settings-base-currency"'), "index.html debe incluir selector #settings-base-currency en Configuración");
  assert.ok(htmlContent.includes('id="settings-language-select"'), "index.html debe incluir selector #settings-language-select en Configuración");
  assert.ok(htmlContent.includes('id="currencies-base-select"'), "index.html debe incluir selector #currencies-base-select en vista Monedas");
  assert.ok(appContent.includes("getActiveBaseCurrencyCode"), "app.js debe resolver dinámicamente la moneda base activa");
  assert.ok(appContent.includes("establecerMonedaBase"), "app.js debe invocar establecerMonedaBase al cambiar moneda base");
});
