const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Calculations = require('../assets/js/financeCalculations.js');

const appJsSource = fs.readFileSync(path.join(__dirname, '..', 'assets', 'js', 'app.js'), 'utf8');

test('Spec 065 - RF-2: helpers puros reconocen BTC con 8 decimales y formatean satoshis sin notación científica', () => {
  assert.equal(typeof Calculations.esMonedaCrypto, 'function');
  assert.equal(typeof Calculations.obtenerDecimalesMoneda, 'function');
  assert.equal(typeof Calculations.normalizarMontoMoneda, 'function');
  assert.equal(typeof Calculations.formatearInputDecimal, 'function');

  assert.equal(Calculations.esMonedaCrypto('BTC'), true);
  assert.equal(Calculations.esMonedaCrypto('btc'), true);
  assert.equal(Calculations.esMonedaCrypto('USD'), false);

  assert.equal(Calculations.obtenerDecimalesMoneda('BTC'), 8);
  assert.equal(Calculations.obtenerDecimalesMoneda('CLP'), 0);
  assert.equal(Calculations.obtenerDecimalesMoneda('USD'), 2);

  // 1 satoshi = 0.00000001 BTC no debe convertirse a "1e-8"
  assert.equal(Calculations.formatearInputDecimal(0.00000001, 8), '0.00000001');
  assert.equal(Calculations.formatearInputDecimal(0.00125000, 8), '0.00125');
  assert.equal(Calculations.formatearInputDecimal(0.12345678, 8), '0.12345678');

  // Normalización elimina ruido de punto flotante binario preservando 8 decimales
  assert.equal(Calculations.normalizarMontoMoneda(0.00000001 + 0.00000002, 'BTC'), 0.00000003);
  assert.equal(Calculations.normalizarMontoMoneda(0.45 - 0.05, 'BTC'), 0.4);
});

test('Spec 065 - RF-3: validarTransaccion y recalcularBalancesCuentas aceptan y calculan exactamente fracciones BTC hasta 8 decimales (< 1)', () => {
  const tx1 = {
    id: 'TX-BTC-1',
    type: 'income',
    amount: 0.00000001, // 1 satoshi
    description: 'Faucet / Micro ingreso BTC',
    accountId: 'ACC-BTC'
  };
  const tx2 = {
    id: 'TX-BTC-2',
    type: 'income',
    amount: 0.00543219,
    description: 'Compra parcial BTC',
    accountId: 'ACC-BTC'
  };
  const tx3 = {
    id: 'TX-BTC-3',
    type: 'expense',
    amount: 0.00123456,
    description: 'Pago comisión red',
    accountId: 'ACC-BTC'
  };

  assert.equal(Calculations.validarTransaccion(tx1).valida, true, 'Debe aceptar 0.00000001 BTC');
  assert.equal(Calculations.validarTransaccion(tx2).valida, true, 'Debe aceptar 0.00543219 BTC');

  const cuentas = [
    { id: 'ACC-BTC', name: 'Wallet BTC', type: 'wallet', currency: 'BTC', initialBalance: 0.00000002, currentBalance: 0 }
  ];

  const recalculadas = Calculations.recalcularBalancesCuentas(cuentas, [tx1, tx2, tx3]);
  // 0.00000002 + 0.00000001 + 0.00543219 - 0.00123456 = 0.00419766
  assert.equal(recalculadas[0].currentBalance, 0.00419766, 'El saldo BTC debe ser exacto a 8 decimales sin deriva IEEE-754');
});

test('Spec 065 - RF-3: validarMovimientoSplit cuadra exactamente a 8 decimales en BTC y detecta descuadre de 1 satoshi', () => {
  const accounts = [
    { id: 'ACC-BTC', name: 'Wallet BTC', type: 'wallet', currency: 'BTC', currentBalance: 0.5 }
  ];

  const txCuadrado = {
    id: 'TX-SPLIT-BTC-OK',
    type: 'expense',
    accountId: 'ACC-BTC',
    amount: 0.00010000,
    isSplit: true,
    splitLines: [
      { id: '1', category: 'Servicios', categoryCode: '5.1.01', amount: 0.00006543 },
      { id: '2', category: 'Comisiones', categoryCode: '5.5.01', amount: 0.00003457 }
    ]
  };

  const resOk = Calculations.validarMovimientoSplit(txCuadrado, accounts);
  assert.equal(resOk.valida, true, `Split BTC cuadrado al satoshi debe aprobar: ${resOk.error}`);

  const txDescuadrado = {
    ...txCuadrado,
    id: 'TX-SPLIT-BTC-BAD',
    splitLines: [
      { id: '1', category: 'Servicios', categoryCode: '5.1.01', amount: 0.00006543 },
      { id: '2', category: 'Comisiones', categoryCode: '5.5.01', amount: 0.00003456 } // faltan 0.00000001 BTC (1 satoshi)
    ]
  };

  const resBad = Calculations.validarMovimientoSplit(txDescuadrado, accounts);
  assert.equal(resBad.valida, false, 'Un descuadre de 1 satoshi (0.00000001 BTC) debe detectarse como inválido');
  assert.equal(resBad.difference, 0.00000001);
});

test('Spec 065 - RF-3: calcularConversionMoneda hacia BTC conserva 8 decimales y expone targetAmount y toAmount', () => {
  const currencies = [
    { code: 'USD', rateToCLP: 1.0, isBase: true },
    { code: 'BTC', rateToCLP: 95000.0, isBase: false, isCrypto: true }
  ];

  // Convertir $10 USD a BTC -> 10 / 95000 = 0.00010526315... -> 0.00010526 BTC (8 decimales, NO 0.0001)
  const conv = Calculations.calcularConversionMoneda(10, 'USD', 'BTC', currencies);
  assert.equal(conv.targetAmount, 0.00010526, 'Debe conservar los 8 decimales de BTC en targetAmount');
  assert.equal(conv.toAmount, 0.00010526, 'Debe exponer toAmount alineado con targetAmount');

  // Convertir $1 USD a BTC -> 1 / 95000 = 0.00001053 BTC (con toFixed(4) daba 0!)
  const convSmall = Calculations.calcularConversionMoneda(1, 'USD', 'BTC', currencies);
  assert.equal(convSmall.targetAmount, 0.00001053, 'Montos pequeños convertidos a BTC no deben truncarse a 0');
});

test('Spec 065 - RF-1 & RF-4: app.js elimina min="1" y min="0.01" en montos de movimientos/splits/FX y formatea BTC con moneda de cuenta', () => {
  // Ningún input de monto debe exigir min="1"
  assert.ok(!appJsSource.includes('id="tx-input-amount" min="1"'), '#tx-input-amount no debe exigir min="1"');
  assert.ok(!appJsSource.includes('id="tx-fx-to-amount" step="any" min="0.01"'), '#tx-fx-to-amount no debe exigir min="0.01"');
  assert.ok(!appJsSource.includes('min="1" step="any" value="${line.amount'), 'Las líneas Split no deben exigir min="1"');
  assert.ok(!appJsSource.includes('id="budget-input-limit" min="1"'), '#budget-input-limit no debe exigir min="1"');
  assert.ok(!appJsSource.includes('id="goal-input-target" min="1"'), '#goal-input-target no debe exigir min="1"');
  assert.ok(!appJsSource.includes('id="contribute-input-amount" min="1"'), '#contribute-input-amount no debe exigir min="1"');

  // Debe usar min="0.00000001" para soportar satoshis (8 decimales)
  assert.ok(appJsSource.includes('id="tx-input-amount" min="0.00000001"'), '#tx-input-amount debe permitir desde 0.00000001');
  assert.ok(appJsSource.includes('id="tx-fx-to-amount" step="any" min="0.00000001"'), '#tx-fx-to-amount debe permitir desde 0.00000001');

  // Detalle de cuenta debe pasar account.currency al formatear movimientos (compatible con renderUnifiedMovementRowHtml Spec 074)
  assert.ok(
    appJsSource.includes('formatMoney(displayAmount, account.currency)') ||
    (appJsSource.includes('currencyCode: account.currency') && appJsSource.includes('formatMoney(displayAmount, currencyCode)')),
    'renderAccountDetailView debe formatear los movimientos con account.currency'
  );
});
