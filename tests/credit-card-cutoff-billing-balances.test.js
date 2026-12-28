const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const Calculations = require("../assets/js/financeCalculations.js");
const appJsSource = fs.readFileSync(path.join(__dirname, "..", "assets", "js", "app.js"), "utf8");

test("Spec 077 - RF-1: validarNuevaCuenta, validarEdicionCuenta y crearCuentaObjeto soportan Fecha de Corte (cutoffDay 1..31) en tarjetas", () => {
  const invalidaAlta = Calculations.validarNuevaCuenta({
    name: "Visa Oro",
    type: "credit_card",
    initialBalance: 0,
    cutoffDay: 35
  }, []);
  assert.equal(invalidaAlta.valida, false, "Debe rechazar cutoffDay > 31");

  const invalidaCero = Calculations.validarNuevaCuenta({
    name: "Visa Oro",
    type: "credit_card",
    initialBalance: 0,
    cutoffDay: 0
  }, []);
  assert.equal(invalidaCero.valida, false, "Debe rechazar cutoffDay < 1");

  const valida = Calculations.validarNuevaCuenta({
    name: "Visa ITAU",
    type: "credit_card",
    initialBalance: 50000,
    cutoffDay: 20
  }, []);
  assert.equal(valida.valida, true);

  const card = Calculations.crearCuentaObjeto({
    name: "Visa ITAU",
    type: "credit_card",
    initialBalance: 50000,
    cutoffDay: 20
  });
  assert.equal(card.cutoffDay, 20, "La tarjeta creada debe conservar cutoffDay = 20");
  assert.equal(card.initialBalance, -50000, "Saldo inicial positivo en tarjeta debe normalizarse a deuda negativa");
});

test("Spec 077 - RF-2: obtenerMesImputacionMovimiento, calcularBalanceMes, presupuestos y filtros respetan la fecha de corte", () => {
  assert.equal(typeof Calculations.obtenerMesImputacionMovimiento, "function",
    "Calculations debe exportar obtenerMesImputacionMovimiento");

  const accounts = [
    { id: "ACC-TC", name: "Tarjeta ITAU", type: "credit_card", currency: "CLP", cutoffDay: 20, initialBalance: 0 },
    { id: "ACC-BK", name: "Banco Estado", type: "bank", currency: "CLP", initialBalance: 500000 }
  ];

  // Compras en la tarjeta respecto al corte día 20
  const txNov25 = { id: "T1", date: "2026-11-25T12:00:00.000Z", type: "expense", accountId: "ACC-TC", category: "Supermercado", amount: 40000 };
  const txDec15 = { id: "T2", date: "2026-12-15T12:00:00.000Z", type: "expense", accountId: "ACC-TC", category: "Supermercado", amount: 30000 };
  const txDec20 = { id: "T3", date: "2026-12-20T12:00:00.000Z", type: "expense", accountId: "ACC-TC", category: "Transporte", amount: 10000 };
  const txDec22 = { id: "T4", date: "2026-12-22T12:00:00.000Z", type: "expense", accountId: "ACC-TC", category: "Supermercado", amount: 60000 };
  const txDec26Bank = { id: "T5", date: "2026-12-26T12:00:00.000Z", type: "expense", accountId: "ACC-BK", category: "Supermercado", amount: 25000 };

  assert.equal(Calculations.obtenerMesImputacionMovimiento(txNov25, accounts), "2026-12", "Compra 25 Nov (post corte 20 Nov) entra en 2026-12");
  assert.equal(Calculations.obtenerMesImputacionMovimiento(txDec15, accounts), "2026-12", "Compra 15 Dic (antes de corte 20 Dic) entra en 2026-12");
  assert.equal(Calculations.obtenerMesImputacionMovimiento(txDec20, accounts), "2026-12", "Compra el mismo día 20 Dic entra en 2026-12");
  assert.equal(Calculations.obtenerMesImputacionMovimiento(txDec22, accounts), "2027-01", "Compra 22 Dic (después de corte 20 Dic) pasa a 2027-01");
  assert.equal(Calculations.obtenerMesImputacionMovimiento(txDec26Bank, accounts), "2026-12", "Cuenta bancaria normal mantiene mes calendario 2026-12");

  const txs = [txNov25, txDec15, txDec20, txDec22, txDec26Bank];

  // Balance del mes 2026-12 debe sumar T1(40k) + T2(30k) + T3(10k) + T5(25k) = 105k (excluyendo T4 de 60k que va a 2027-01)
  const balDic = Calculations.calcularBalanceMes(txs, { accounts, month: "2026-12" });
  assert.equal(balDic.expense, 105000);

  const balEne = Calculations.calcularBalanceMes(txs, { accounts, month: "2027-01" });
  assert.equal(balEne.expense, 60000);

  // Presupuesto de Supermercado en 2026-12: T1(40k) + T2(30k) + T5(25k) = 95k
  const gastoSuperDic = Calculations.calcularGastoCategoriaMes(txs, "Supermercado", "2026-12", accounts);
  assert.equal(gastoSuperDic, 95000);

  // Filtro current_month en Dic 2026 incluye T1, T2, T3, T5 y excluye T4
  const filtradasDic = Calculations.filtrarTransacciones(txs, {
    dateRange: "current_month",
    referenceDate: "2026-12-28T12:00:00.000Z",
    accounts
  });
  assert.deepEqual(filtradasDic.map(t => t.id).sort(), ["T1", "T2", "T3", "T5"]);
});

test("Spec 077 - RF-3: calcularSaldosCorteTarjeta calcula Monto actual (post último corte), Antes del corte y Monto total exactos", () => {
  assert.equal(typeof Calculations.calcularSaldosCorteTarjeta, "function",
    "Calculations debe exportar calcularSaldosCorteTarjeta");

  const card = {
    id: "ACC-TC",
    name: "Tarjeta ITAU",
    type: "credit_card",
    currency: "CLP",
    cutoffDay: 20,
    initialBalance: -20000
  };

  const txsSinPago = [
    // Antes del corte del 20 Dic: deuda inicial (-20k) + compra 10 Dic (-80k) = -100k
    { id: "M1", date: "2026-12-10T12:00:00.000Z", type: "expense", accountId: "ACC-TC", amount: 80000 },
    // Después del corte del 20 Dic: compra 23 Dic (-35k) + compra 27 Dic (-15k) = -50k
    { id: "M2", date: "2026-12-23T12:00:00.000Z", type: "expense", accountId: "ACC-TC", amount: 35000 },
    { id: "M3", date: "2026-12-27T12:00:00.000Z", type: "expense", accountId: "ACC-TC", amount: 15000 }
  ];

  const corteSinPago = Calculations.calcularSaldosCorteTarjeta(card, txsSinPago, { referenceDate: "2026-12-28" });
  assert.equal(corteSinPago.fechaUltimoCorte, "2026-12-20");
  assert.equal(corteSinPago.fechaProximoCorte, "2027-01-20");
  assert.equal(corteSinPago.montoAntesCorte, -100000, "Antes del corte debe reflejar -100.000");
  assert.equal(corteSinPago.montoActual, -50000, "Monto actual (después del último corte) debe reflejar -50.000");
  assert.equal(corteSinPago.montoTotal, -150000, "Monto total debe ser la sumatoria exacta (-150.000)");
  assert.equal(corteSinPago.montoTotal, corteSinPago.montoActual + corteSinPago.montoAntesCorte);

  // Caso con pago posterior al corte que cancela el mes pasado (-100k)
  const txsConPago = [
    ...txsSinPago,
    { id: "M4", date: "2026-12-25T12:00:00.000Z", type: "transfer", accountId: "ACC-BK", toAccountId: "ACC-TC", amount: 100000 }
  ];
  const corteConPago = Calculations.calcularSaldosCorteTarjeta(card, txsConPago, { referenceDate: "2026-12-28" });
  assert.equal(corteConPago.montoAntesCorte, 0, "El pago de 100k salda primero el monto antes del corte");
  assert.equal(corteConPago.montoActual, -50000, "El monto actual tras el corte permanece intacto en -50k");
  assert.equal(corteConPago.montoTotal, -50000, "Monto total = 0 + (-50k) = -50k");
});

test("Spec 077 - RF-4: ajustarSaldosTarjetasDesdeHistorico corrige saldos desactualizados e initialBalance positivo en tarjetas", () => {
  assert.equal(typeof Calculations.ajustarSaldosTarjetasDesdeHistorico, "function",
    "Calculations debe exportar ajustarSaldosTarjetasDesdeHistorico");

  const cuentasDescuadradas = [
    { id: "ACC-TC1", name: "ITAU", type: "credit_card", currency: "CLP", initialBalance: 30000, currentBalance: 999999 },
    { id: "ACC-TC2", name: "CMR", type: "credit_card", currency: "CLP", initialBalance: 0, currentBalance: -1000 },
    { id: "ACC-BK1", name: "Banco", type: "bank", currency: "CLP", initialBalance: 200000, currentBalance: 200000 }
  ];

  const txs = [
    { id: "X1", date: "2026-12-05", type: "expense", accountId: "ACC-TC1", amount: 45000 },
    { id: "X2", date: "2026-12-12", type: "transfer", accountId: "ACC-BK1", toAccountId: "ACC-TC1", amount: 25000 },
    { id: "X3", date: "2026-12-15", type: "expense", accountId: "ACC-TC2", amount: 60000 }
  ];

  const ajuste = Calculations.ajustarSaldosTarjetasDesdeHistorico(cuentasDescuadradas, txs);
  assert.equal(ajuste.adjustedCount, 2, "Debe detectar y corregir las 2 tarjetas descuadradas");

  const tc1 = ajuste.accounts.find(a => a.id === "ACC-TC1");
  const tc2 = ajuste.accounts.find(a => a.id === "ACC-TC2");
  const bk1 = ajuste.accounts.find(a => a.id === "ACC-BK1");

  // TC1: deuda inicial normalizada (-30k) - gasto (45k) + pago (25k) = -50k
  assert.equal(tc1.initialBalance, -30000);
  assert.equal(tc1.currentBalance, -50000);
  // TC2: 0 - 60k = -60k
  assert.equal(tc2.currentBalance, -60000);
  // BK1: 200k - 25k = 175k
  assert.equal(bk1.currentBalance, 175000);
});

test("Spec 077 - UI: app.js integra campo Fecha de Corte, ficha con Monto actual / Monto total y ajuste histórico automático", () => {
  assert.ok(appJsSource.includes('id="acc-input-cutoff-day"'),
    "openAccountModal debe incluir campo #acc-input-cutoff-day");
  assert.ok(appJsSource.includes('id="acc-edit-input-cutoff-day"'),
    "openAccountEditModal debe incluir campo #acc-edit-input-cutoff-day");
  assert.ok(appJsSource.includes("calcularSaldosCorteTarjeta"),
    "app.js debe invocar calcularSaldosCorteTarjeta en la ficha de Tarjeta de Crédito");
  assert.ok(appJsSource.includes("Monto actual") && appJsSource.includes("Monto total"),
    "La ficha de la Tarjeta de Crédito debe mostrar los campos Monto actual y Monto total");
  assert.ok(appJsSource.includes("ajustarSaldosTarjetasDesdeHistorico"),
    "app.js debe ajustar automáticamente los saldos de tarjetas desde el histórico");
});

test("Spec 077 (ITAU Corte 25): movimientos de Nov/Dic previos al 25 van a 'Antes del corte', post-25 a 'Monto actual' y sync protege cutoffDay", () => {
  assert.equal(typeof Calculations.aplicarCortePorDefectoTarjetas, "function",
    "Calculations debe exportar aplicarCortePorDefectoTarjetas");

  // 1. Migración segura: Tarjeta Credito Itau sin cutoffDay recibe día 25 automáticamente
  const rawAccounts = [
    { id: "ACC-1795380893795-188", name: "Tarjeta Credito Itau", type: "credit_card", currency: "CLP", initialBalance: 0, currentBalance: -65760 }
  ];
  const migrated = Calculations.aplicarCortePorDefectoTarjetas(rawAccounts);
  assert.equal(migrated.mutated, true);
  assert.equal(migrated.accounts[0].cutoffDay, 25, "Tarjeta Credito Itau debe quedar configurada con Fecha de Corte día 25");

  // No debe sobreescribir si el usuario eligió otro día explícito (ej. día 28)
  const customCard = [{ ...migrated.accounts[0], cutoffDay: 28 }];
  const kept = Calculations.aplicarCortePorDefectoTarjetas(customCard);
  assert.equal(kept.mutated, false);
  assert.equal(kept.accounts[0].cutoffDay, 28);

  // 2. Escenario real Nov/Dic antes del 25 + movimiento post-25 en fecha 2026-12-28
  const itauCard = migrated.accounts[0];
  const txsItau = [
    { id: "I1", date: "2026-11-22T00:00:00.000Z", type: "expense", accountId: itauCard.id, amount: 12080 },
    { id: "I2", date: "2026-11-24T00:00:00.000Z", type: "expense", accountId: itauCard.id, amount: 14590 },
    { id: "I3", date: "2026-11-25T00:00:00.000Z", type: "expense", accountId: itauCard.id, amount: 39090 },
    { id: "I4", date: "2026-12-10T12:00:00.000Z", type: "expense", accountId: itauCard.id, amount: 80000 },
    { id: "I5", date: "2026-12-24T12:00:00.000Z", type: "expense", accountId: itauCard.id, amount: 20000 },
    { id: "I6", date: "2026-12-27T12:00:00.000Z", type: "expense", accountId: itauCard.id, amount: 15000 }
  ];

  const corte = Calculations.calcularSaldosCorteTarjeta(itauCard, txsItau, { referenceDate: "2026-12-28" });
  assert.equal(corte.fechaUltimoCorte, "2026-12-25");
  // Nov (65.760) + Dic antes del 25 (100.000) = -165.760 en Antes del corte
  assert.equal(corte.montoAntesCorte, -165760);
  assert.equal(corte.cantidadAntesCorte, 5);
  // Post 25 (27 Dic) = -15.000 en Monto actual
  assert.equal(corte.montoActual, -15000);
  assert.equal(corte.cantidadDespuesCorte, 1);
  // Monto total = -180.760
  assert.equal(corte.montoTotal, -180760);

  // 3. fusionarEstadoContable NO debe perder cutoffDay=25 si el remoto viene de un cliente anterior sin esa propiedad
  const localState = {
    accounts: [{ ...itauCard, cutoffDay: 25, updatedAt: "2026-12-28T13:00:00.000Z" }],
    transactions: txsItau,
    budgets: [], goals: [], planAccounts: []
  };
  const remoteOlderSchema = {
    accounts: [{ id: itauCard.id, name: itauCard.name, type: "credit_card", currency: "CLP", initialBalance: 0, currentBalance: -180760, updatedAt: "2026-12-28T13:05:00.000Z" }],
    transactions: txsItau,
    budgets: [], goals: [], planAccounts: []
  };
  const merged = Calculations.fusionarEstadoContable(localState, remoteOlderSchema);
  const mergedItau = merged.mergedState.accounts.find(a => a.id === itauCard.id);
  assert.equal(mergedItau.cutoffDay, 25, "fusionarEstadoContable debe preservar cutoffDay=25 cuando el otro extremo no trae el campo");
  assert.equal(mergedItau.currentBalance, -180760, "El saldo total debe cuadrar exactamente con el histórico");
});
