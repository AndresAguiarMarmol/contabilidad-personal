const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const Calculations = require("../assets/js/financeCalculations.js");
const appJsSource = fs.readFileSync(path.join(__dirname, "..", "assets", "js", "app.js"), "utf-8");

test("Spec 071 - RF-4: parsearMontoComprobante prioriza TOTAL final sobre TOTAL NETO, IVA, SUBTOTAL y VUELTO", () => {
  const facturaSii = `
    COMERCIAL FERRETERIA CENTRAL SPA
    R.U.T.: 76.543.210-K
    FACTURA ELECTRONICA N° 00048291
    FECHA: 18/12/2026
    SUBTOTAL: $ 100.000
    TOTAL NETO: $ 100.000
    IVA 19%: $ 19.000
    TOTAL: $ 119.000
    EFECTIVO: $ 120.000
    VUELTO: $ 1.000
  `;
  assert.equal(Calculations.parsearMontoComprobante(facturaSii), 119000,
    "Debe elegir el TOTAL final ($119.000) y no TOTAL NETO ($100.000) ni EFECTIVO ($120.000)");
});

test("Spec 071 - RF-4: parsearMontoComprobante detecta monto en la línea siguiente, ruido OCR y espacios en miles", () => {
  const boletaMultilinea = `
    SUPERMERCADO UNIMARC
    BOLETA ELECTRONICA
    TOTAL ARTICULOS: 4
    TOTAL A PAGAR
    $ 18.750
    GRACIAS POR SU COMPRA
  `;
  assert.equal(Calculations.parsearMontoComprobante(boletaMultilinea), 18750,
    "Debe detectar el monto ubicado en la línea siguiente a TOTAL A PAGAR e ignorar TOTAL ARTICULOS: 4");

  const ocrRuidoso = `
    SODIMAC S.A.
    T0TAL $ 8 . 750
  `;
  assert.equal(Calculations.parsearMontoComprobante(ocrRuidoso), 8750,
    "Debe tolerar error OCR T0TAL y espacios alrededor del punto separador de miles");

  // Texto en una sola línea (PDF sin saltos) que contiene SUBTOTAL y luego TOTAL
  const pdfUnaLinea = "EMPRESA DEMO SPA R.U.T. 76.111.222-3 SUBTOTAL $ 20.000 IVA 19% $ 3.800 TOTAL A PAGAR $ 23.800 GRACIAS";
  assert.equal(Calculations.parsearMontoComprobante(pdfUnaLinea), 23800,
    "No debe descartar el documento completo si SUBTOTAL y TOTAL vienen en la misma línea");
});

test("Spec 071 - RF-4: parsearMontoComprobante soporta decimales internacionales (USD/EUR) y fallback con signo $ sin palabra TOTAL", () => {
  const reciboUsd = `
    AMAZON WEB SERVICES
    Invoice Date: 2026-12-10
    Subtotal: $40.00
    Tax: $5.90
    Grand Total: USD 45.90
  `;
  assert.equal(Calculations.parsearMontoComprobante(reciboUsd), 45.9,
    "Debe preservar centavos exactos en facturas USD/internacionales");

  const ticketSinPalabraTotal = `
    CAFETERIA DEL BARRIO
    RUT 77.222.333-4
    Cafe Latte $ 3.200
    Medialuna $ 1.800
    PAGADO TARJETA $ 5.000
  `;
  assert.equal(Calculations.parsearMontoComprobante(ticketSinPalabraTotal), 5000,
    "Cuando OCR omite la palabra TOTAL, debe detectar el importe principal con símbolo $ ignorando RUT");
});

test("Spec 071 - RF-5: inferirProveedorComprobante prioriza proveedores guardados, lee rótulos EMISOR/RAZÓN SOCIAL y cabeceras locales", () => {
  const misProveedores = [
    { id: "SUP-1", name: "Doctor Simi", category: "Farmacia" },
    { id: "SUP-2", name: "Panadería La Espiga", category: "Alimentación" }
  ];

  // 1. Coincidencia con catálogo propio del usuario (incluso con diferencias de tilde/mayúsculas)
  const ticketLocal = `
    BOLETA ELECTRONICA N° 9912
    PANADERIA LA ESPIGA
    AV. PROVIDENCIA 1234
    TOTAL $ 4.500
  `;
  assert.equal(Calculations.inferirProveedorComprobante(ticketLocal, misProveedores), "Panadería La Espiga",
    "Debe reconocer proveedores registrados por el usuario en su catálogo");

  // 2. Rótulo explícito RAZÓN SOCIAL / EMISOR en factura formal
  const facturaFormal = `
    R.U.T.: 76.987.654-3
    FACTURA ELECTRONICA
    N° 001234
    S.I.I. - SANTIAGO CENTRO
    RAZON SOCIAL: SERVICIOS VETERINARIOS SAN LUCAS LTDA.
    GIRO: CLINICA VETERINARIA
    SEÑOR(ES): JUAN PEREZ
    TOTAL: $ 35.000
  `;
  const provFormal = Calculations.inferirProveedorComprobante(facturaFormal, []);
  assert.ok(provFormal && /veterinarios san lucas/i.test(provFormal),
    `Debe detectar el emisor tras RAZON SOCIAL aunque aparezca en línea 5+. Recibido: ${provFormal}`);

  // 3. Comercio nuevo sin sufijo S.A./SpA en la cabecera de un ticket térmico
  const ticketNuevo = `
    BOLETA ELECTRONICA
    RUT: 77.444.555-2
    FERRETERIA EL MARTILLO FELIZ
    AV. IRARRAZAVAL 2210, NUNOA
    FECHA: 20/12/2026
    TOTAL: $ 12.400
  `;
  const provNuevo = Calculations.inferirProveedorComprobante(ticketNuevo, []);
  assert.ok(provNuevo && /martillo feliz/i.test(provNuevo),
    `Debe inferir el nombre comercial limpio desde la cabecera del ticket. Recibido: ${provNuevo}`);

  // 4. extraerDatosDesdeTextoComprobante propaga proveedoresGuardados
  const consolidado = Calculations.extraerDatosDesdeTextoComprobante(ticketLocal, [], misProveedores);
  assert.equal(consolidado.proveedor, "Panadería La Espiga");
  assert.equal(consolidado.monto, 4500);
});

test("Spec 071 - RF-1, RF-2 & RF-3: app.js corrige formatCurrency->formatMoney, reconstruye líneas PDF y mejora preprocesamiento OCR", () => {
  assert.equal(appJsSource.includes("formatCurrency("), false,
    "app.js NO debe llamar a formatCurrency (inexistente, causaba ReferenceError abortando Proveedor y Categoría)");
  assert.ok(appJsSource.includes("prepararCanvasParaOcr"),
    "app.js debe preprocesar fotos en alta resolución + contraste (prepararCanvasParaOcr) antes de Tesseract");
  assert.ok(appJsSource.includes("reconstruirLineasDesdeItemsPdf"),
    "app.js debe reconstruir líneas reales de PDF.js por coordenada Y en lugar de colapsar todo con join(' ')");
  assert.ok(appJsSource.includes("extraerDatosDesdeTextoComprobante(texto, catalog, state.suppliers)"),
    "app.js debe pasar state.suppliers al motor de extracción de comprobantes");
});
