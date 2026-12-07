const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Calculations = require('../assets/js/financeCalculations.js');

const appJsSource = fs.readFileSync(path.join(__dirname, '..', 'assets', 'js', 'app.js'), 'utf8');

const mockAccounts = [
  { id: 'acc-banco', name: 'Cuenta Corriente Banco', type: 'bank', currency: 'CLP', currentBalance: 500000 },
  { id: 'acc-itau-tc', name: 'Tarjeta de Crédito ITAU', type: 'credit_card', currency: 'CLP', currentBalance: -120000 },
  { id: 'acc-cash', name: 'Efectivo Billetera', type: 'cash', currency: 'CLP', currentBalance: 45000 },
  { id: 'acc-btc', name: 'Wallet Ledger BTC', type: 'wallet', currency: 'BTC', currentBalance: 0.05 }
];

test('Spec 066 - RF-1: resolverCuentaContextoMovimiento memoriza cuenta activa al abrir desde Detalles de Cuenta (Tarjeta de Crédito ITAU)', () => {
  assert.equal(typeof Calculations.resolverCuentaContextoMovimiento, 'function');

  // Caso 1: Botón explícito "Nuevo Movimiento en esta Cuenta" con preselectedAccountId
  const resDirect = Calculations.resolverCuentaContextoMovimiento({
    preselectedAccountId: 'acc-itau-tc',
    currentView: 'account-detail',
    selectedAccountId: 'acc-itau-tc',
    txToEdit: null,
    accounts: mockAccounts
  });

  assert.equal(resDirect.accountId, 'acc-itau-tc');
  assert.equal(resDirect.account.name, 'Tarjeta de Crédito ITAU');
  assert.equal(resDirect.isLockedContext, true, 'Debe marcar el contexto como cuenta fijada/memorizada');
  assert.equal(resDirect.suggestedPaymentMethod, 'credit', 'Para tarjeta de crédito debe sugerir medio de pago credit');

  // Caso 2: Botón global "Nuevo Movimiento" presionado mientras currentView === "account-detail"
  const resFromView = Calculations.resolverCuentaContextoMovimiento({
    preselectedAccountId: null,
    currentView: 'account-detail',
    selectedAccountId: 'acc-itau-tc',
    txToEdit: null,
    accounts: mockAccounts
  });

  assert.equal(resFromView.accountId, 'acc-itau-tc');
  assert.equal(resFromView.isLockedContext, true, 'Debe recordar automáticamente la cuenta del detalle activo');
});

test('Spec 066 - RF-1 & RF-4: resolverCuentaContextoMovimiento mantiene selector libre en Dashboard/Movimientos y en edición', () => {
  // Desde Dashboard sin cuenta preseleccionada
  const resDashboard = Calculations.resolverCuentaContextoMovimiento({
    preselectedAccountId: null,
    currentView: 'dashboard',
    selectedAccountId: 'acc-itau-tc', // aunque haya visitado antes una cuenta, ya no está en account-detail
    txToEdit: null,
    accounts: mockAccounts
  });

  assert.equal(resDashboard.isLockedContext, false, 'En Dashboard no debe bloquear la cuenta origen');
  assert.equal(resDashboard.accountId, 'acc-banco');

  // Editando un movimiento existente dentro de account-detail
  const resEdit = Calculations.resolverCuentaContextoMovimiento({
    preselectedAccountId: null,
    currentView: 'account-detail',
    selectedAccountId: 'acc-itau-tc',
    txToEdit: { id: 'tx-1', accountId: 'acc-cash', paymentMethod: 'cash' },
    accounts: mockAccounts
  });

  assert.equal(resEdit.isLockedContext, false, 'Al editar un movimiento, el selector debe permanecer editable');
  assert.equal(resEdit.accountId, 'acc-cash');
  assert.equal(resEdit.suggestedPaymentMethod, 'cash');
});

test('Spec 066 - RF-1: resolverCuentaContextoMovimiento sugiere el medio de pago coherente según tipo de cuenta', () => {
  const resCash = Calculations.resolverCuentaContextoMovimiento({
    preselectedAccountId: 'acc-cash',
    accounts: mockAccounts
  });
  assert.equal(resCash.suggestedPaymentMethod, 'cash');

  const resBank = Calculations.resolverCuentaContextoMovimiento({
    preselectedAccountId: 'acc-banco',
    accounts: mockAccounts
  });
  assert.equal(resBank.suggestedPaymentMethod, 'debit');

  const resWallet = Calculations.resolverCuentaContextoMovimiento({
    preselectedAccountId: 'acc-btc',
    accounts: mockAccounts
  });
  assert.equal(resWallet.suggestedPaymentMethod, 'transfer');
});

test('Spec 066 - RF-2 & RF-3: app.js pasa account.id a openTransactionModal sin setTimeout y muestra badge de cuenta memorizada', () => {
  assert.ok(
    appJsSource.includes('function openTransactionModal(initialType = "expense", txToEdit = null, preselectedAccountId = null)'),
    'openTransactionModal debe aceptar preselectedAccountId como tercer parámetro'
  );
  assert.ok(
    appJsSource.includes('openTransactionModal("expense", null, account.id)'),
    'renderAccountDetailView debe pasar account.id directamente a openTransactionModal sin setTimeout'
  );
  assert.ok(
    appJsSource.includes('id="tx-locked-account-badge"'),
    'Debe mostrar #tx-locked-account-badge cuando la cuenta viene memorizada desde Detalles de Cuenta'
  );
  assert.ok(
    appJsSource.includes('id="btn-unlock-source-account"'),
    'Debe ofrecer botón opcional #btn-unlock-source-account para cambiar la cuenta si el usuario lo desea'
  );
  assert.ok(
    appJsSource.includes('resolverCuentaContextoMovimiento'),
    'openTransactionModal debe utilizar Calculations.resolverCuentaContextoMovimiento'
  );
});
