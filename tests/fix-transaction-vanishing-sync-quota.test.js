const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const Calculations = require("../assets/js/financeCalculations.js");
const Storage = require("../assets/js/storage.js");
const DbAdapter = require("../assets/js/dbAdapter.js");
const appJsSource = fs.readFileSync(path.join(__dirname, "..", "assets", "js", "app.js"), "utf8");

test("Spec 079 - RF-1: compactarTransaccionesParaStorage poda PDFs más antiguos sin borrar jamás transacciones", () => {
  assert.equal(typeof Calculations.compactarTransaccionesParaStorage, "function",
    "Calculations debe exportar compactarTransaccionesParaStorage");

  const bigPdf = "data:application/pdf;base64," + "A".repeat(40000);
  const txs = [
    { id: "TX-NEW", date: "2027-01-01", description: "Movimiento Banco de Venezuela", amount: 500, invoicePdf: bigPdf },
    { id: "TX-MID", date: "2026-12-15", description: "Compra dic", amount: 200, invoicePdf: bigPdf },
    { id: "TX-OLD", date: "2026-11-10", description: "Compra nov", amount: 100, invoicePdf: bigPdf }
  ];

  const res = Calculations.compactarTransaccionesParaStorage(txs, 55000);
  assert.equal(res.transactions.length, 3, "Nunca debe eliminar registros de transacciones");
  assert.ok(res.prunedPdfCount >= 2, "Debe podar los PDFs más antiguos para cumplir la cuota");
  assert.equal(res.transactions.find(t => t.id === "TX-OLD").invoicePdf, null, "El PDF más antiguo debe podarse primero");
  assert.equal(res.transactions.find(t => t.id === "TX-NEW").invoicePdf, bigPdf, "El PDF más reciente debe conservarse mientras quepa");
});

test("Spec 079 - RF-2: Storage.saveTransactions sobrevive a QuotaExceededError podando PDFs viejos y guarda el nuevo movimiento", () => {
  const store = new Map();
  const MAX_CHARS = 50000;
  const mockLS = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => {
      if (String(v).length > MAX_CHARS) {
        const err = new Error("QuotaExceededError");
        err.name = "QuotaExceededError";
        throw err;
      }
      store.set(k, String(v));
    },
    removeItem: (k) => store.delete(k)
  };

  const prevWindow = globalThis.window;
  globalThis.window = { localStorage: mockLS };
  try {
    Storage.setActiveUid("uid-bdv-quota");
    const bigPdf = "data:application/pdf;base64," + "B".repeat(35000);
    const oldTxs = [
      { id: "TX-OLD-1", date: "2026-11-01", type: "expense", accountId: "ACC-BDV", amount: 100, description: "Antiguo", invoicePdf: bigPdf }
    ];
    Storage.saveTransactions(oldTxs);
    assert.equal(Storage.getTransactions().length, 1);

    // Ahora agregamos un nuevo movimiento con otro PDF que hace superar MAX_CHARS
    const newTxs = [
      { id: "TX-BDV-NEW", date: "2027-01-01", type: "expense", accountId: "ACC-BDV", amount: 250, description: "Pago BDV", invoicePdf: bigPdf },
      ...oldTxs
    ];
    const ok = Storage.saveTransactions(newTxs);
    assert.equal(ok, true, "saveTransactions debe recuperarse de QuotaExceededError y devolver true");

    const saved = Storage.getTransactions();
    assert.equal(saved.length, 2, "Ambos movimientos deben quedar persistidos en localStorage");
    assert.ok(saved.some(t => t.id === "TX-BDV-NEW"), "El nuevo movimiento de Banco de Venezuela NO debe perderse");
  } finally {
    Storage.setActiveUid(null);
    if (prevWindow === undefined) delete globalThis.window;
    else globalThis.window = prevWindow;
  }
});

test("Spec 079 - RF-3: DbAdapter.syncBidirectional no pierde un movimiento guardado mientras fetchRemoteWorkspace estaba en vuelo", async () => {
  const store = new Map();
  const mockLS = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k)
  };

  const prevWindow = globalThis.window;
  globalThis.window = { localStorage: mockLS };

  const origFetchRemote = DbAdapter.fetchRemoteWorkspace;
  const origSaveRemote = DbAdapter.saveRemoteWorkspace;
  let uploadedPayload = null;

  try {
    Storage.setActiveUid("uid-bdv-race");
    Storage.saveAuthSession({ uid: "uid-bdv-race", email: "user@test.com", idToken: "tok" });
    Storage.saveAccounts([
      { id: "ACC-BDV", name: "Banco de Venezuela (Cta Cte)", type: "bank", currency: "VEB", initialBalance: 1000, currentBalance: 1000 }
    ]);
    Storage.saveTransactions([
      { id: "TX-EXIST", date: "2026-12-20", type: "expense", accountId: "ACC-BDV", amount: 100, description: "Previo" }
    ]);

    // Simulamos un fetchRemoteWorkspace lento: MIENTRAS está en vuelo, el usuario guarda un movimiento nuevo en Banco de Venezuela
    DbAdapter.fetchRemoteWorkspace = async () => {
      await new Promise((r) => setTimeout(r, 15));
      const current = Storage.getTransactions();
      Storage.saveTransactions([
        { id: "TX-BDV-INFLIGHT", date: "2027-01-01", type: "expense", accountId: "ACC-BDV", amount: 350, description: "Transferencia BDV nueva", updatedAt: "2027-01-01T15:20:00.000Z" },
        ...current
      ]);
      return {
        accounts: [{ id: "ACC-BDV", name: "Banco de Venezuela (Cta Cte)", type: "bank", currency: "VEB", initialBalance: 1000, currentBalance: 900 }],
        transactions: [{ id: "TX-EXIST", date: "2026-12-20", type: "expense", accountId: "ACC-BDV", amount: 100, description: "Previo" }],
        budgets: [], goals: [], planAccounts: [], currencies: [], suppliers: [],
        deletedAccounts: [], deletedTransactions: [], deletedPlanAccounts: [], deletedBudgets: [], deletedGoals: [], deletedSuppliers: []
      };
    };

    DbAdapter.saveRemoteWorkspace = async (payload) => {
      uploadedPayload = payload;
      return { success: true };
    };

    const res = await DbAdapter.syncBidirectional({
      provider: "firebase",
      projectId: "mi-propia-contabilidad",
      apiKey: "test-key"
    });

    assert.equal(res.synced, true);
    assert.ok(
      res.mergedState.transactions.some(t => t.id === "TX-BDV-INFLIGHT"),
      "mergedState debe conservar el movimiento creado en Banco de Venezuela mientras sync estaba en vuelo"
    );
    assert.ok(
      Storage.getTransactions().some(t => t.id === "TX-BDV-INFLIGHT"),
      "Storage local debe conservar el movimiento recién creado"
    );
    assert.ok(
      uploadedPayload && uploadedPayload.transactions.some(t => t.id === "TX-BDV-INFLIGHT"),
      "El payload subido a Firestore debe incluir el movimiento recién creado"
    );
  } finally {
    DbAdapter.fetchRemoteWorkspace = origFetchRemote;
    DbAdapter.saveRemoteWorkspace = origSaveRemote;
    Storage.setActiveUid(null);
    if (prevWindow === undefined) delete globalThis.window;
    else globalThis.window = prevWindow;
  }
});

test("Spec 079 - RF-4: triggerAutoSync en app.js protege movimientos en memoria creados durante sincronización", () => {
  assert.ok(appJsSource.includes("unsyncedInMemoryTxs"),
    "triggerAutoSync debe preservar movimientos en memoria no presentes aún en res.mergedState");
});
