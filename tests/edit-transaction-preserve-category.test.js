const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Calculations = require('../assets/js/financeCalculations.js');

const appJsSource = fs.readFileSync(path.join(__dirname, '..', 'assets', 'js', 'app.js'), 'utf8');

const opcionesGasto = [
  { code: '5.1.01', name: 'Vivienda y Servicios Básicos', label: 'Vivienda y Servicios Básicos' },
  { code: '5.2.01', name: 'Alimentación & Supermercado', label: 'Alimentación & Supermercado' },
  { code: '5.06.01.01', name: 'Regalos', label: '↳ Regalos' },
  { code: '5.2.03.01', name: 'Medicinas Yaneth', label: '↳ Medicinas Yaneth' }
];

test('Spec 068 - RF-1: resolverValorSelectorCategoria resuelve por categoryCode exacto (incluyendo subcuentas)', () => {
  assert.equal(typeof Calculations.resolverValorSelectorCategoria, 'function',
    'Calculations debe exportar resolverValorSelectorCategoria');

  const resBase = Calculations.resolverValorSelectorCategoria(
    { category: 'Alimentación & Supermercado', categoryCode: '5.2.01' },
    opcionesGasto
  );
  assert.equal(resBase.matched, true);
  assert.equal(resBase.value, '5.2.01');

  const resSub = Calculations.resolverValorSelectorCategoria(
    { category: 'Regalos', categoryCode: '5.06.01.01' },
    opcionesGasto
  );
  assert.equal(resSub.matched, true);
  assert.equal(resSub.value, '5.06.01.01');
});

test('Spec 068 - RF-1: resolverValorSelectorCategoria resuelve registros históricos sin categoryCode por nombre (insensible a acentos/prefijo)', () => {
  // Sin categoryCode, solo nombre
  const resSinCodigo = Calculations.resolverValorSelectorCategoria(
    { category: 'Alimentacion & Supermercado', categoryCode: null },
    opcionesGasto
  );
  assert.equal(resSinCodigo.matched, true);
  assert.equal(resSinCodigo.value, '5.2.01');

  // Subcuenta con prefijo ↳ en label pero nombre limpio en tx.category
  const resSubSinCodigo = Calculations.resolverValorSelectorCategoria(
    { category: 'Medicinas Yaneth' },
    opcionesGasto
  );
  assert.equal(resSubSinCodigo.matched, true);
  assert.equal(resSubSinCodigo.value, '5.2.03.01');
});

test('Spec 068 - RF-3: resolverValorSelectorCategoria devuelve fallback seguro si la cuenta ya no existe en las opciones activas', () => {
  const resLegacy = Calculations.resolverValorSelectorCategoria(
    { category: 'Categoría Histórica Eliminada', categoryCode: '5.99.99' },
    opcionesGasto
  );
  assert.equal(resLegacy.matched, false);
  assert.equal(resLegacy.fallbackValue, '5.99.99');
  assert.equal(resLegacy.fallbackLabel, 'Categoría Histórica Eliminada');
});

test('Spec 068 - RF-2: openTransactionModal en app.js utiliza resolverValorSelectorCategoria y no asigna ciegamente selCategory.value = txToEdit.category', () => {
  assert.ok(
    appJsSource.includes('resolverValorSelectorCategoria'),
    'app.js debe invocar Calculations.resolverValorSelectorCategoria al cargar txToEdit'
  );
  assert.ok(
    !appJsSource.includes('if (selCategory && txToEdit.category) {\n          selCategory.value = txToEdit.category;') &&
    !appJsSource.includes('if (selCategory && txToEdit.category) {\r\n          selCategory.value = txToEdit.category;'),
    'No debe asignar ciegamente txToEdit.category (nombre) a un selector cuyos values son códigos contables'
  );
});
