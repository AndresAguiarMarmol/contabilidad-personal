const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const Calculations = require("../assets/js/financeCalculations.js");
const appJsSource = fs.readFileSync(path.join(__dirname, "..", "assets", "js", "app.js"), "utf8");

test("Spec 078 - RF-1: fusionarEstadoContable adopta la cuenta fijada del proveedor con updatedAt más reciente (no pisa con la antigua)", () => {
  const local = {
    accounts: [],
    transactions: [],
    budgets: [],
    goals: [],
    planAccounts: [],
    suppliers: [
      {
        id: "SUP-1",
        name: "Ripley",
        category: "Vivienda y Hogar",
        categoryCode: "5.1.01",
        paymentMethod: "credit",
        updatedAt: "2026-11-28T00:01:19.087Z"
      }
    ]
  };

  const remote = {
    accounts: [],
    transactions: [],
    budgets: [],
    goals: [],
    planAccounts: [],
    suppliers: [
      {
        id: "SUP-1",
        name: "Ripley",
        category: "Ropa & Cuidado Personal",
        categoryCode: "5.6.02",
        paymentMethod: "credit",
        updatedAt: "2027-01-01T14:30:00.000Z"
      }
    ]
  };

  // Remoto es más reciente -> debe ganar "Ropa & Cuidado Personal" (5.6.02)
  const mergedRemoteWins = Calculations.fusionarEstadoContable(local, remote);
  const sup1 = mergedRemoteWins.mergedState.suppliers.find(s => s.id === "SUP-1");
  assert.equal(sup1.category, "Ropa & Cuidado Personal", "La fusión LWW debe adoptar la categoría fijada más reciente del remoto");
  assert.equal(sup1.categoryCode, "5.6.02", "La fusión LWW debe adoptar el categoryCode más reciente del remoto");

  // Local es más reciente -> debe ganar la versión local
  const mergedLocalWins = Calculations.fusionarEstadoContable(remote, local);
  const sup2 = mergedLocalWins.mergedState.suppliers.find(s => s.id === "SUP-1");
  assert.equal(sup2.category, "Ropa & Cuidado Personal", "La fusión LWW debe conservar la categoría fijada más reciente local");
  assert.equal(sup2.categoryCode, "5.6.02");
});

test("Spec 078 - RF-1: deduplicarProveedores conserva la categoría y código del registro más reciente por updatedAt", () => {
  const list = [
    {
      id: "SUP-OLD",
      name: "Tottus S.A.",
      category: "5.1.01",
      categoryCode: "",
      updatedAt: "2026-11-25T22:10:43.983Z"
    },
    {
      id: "SUP-NEW",
      name: "Tottus",
      category: "Supermercado",
      categoryCode: "5.2.01.01",
      updatedAt: "2027-01-01T12:00:00.000Z"
    }
  ];

  const deduped = Calculations.deduplicarProveedores(list);
  assert.equal(deduped.length, 1);
  assert.equal(deduped[0].category, "Supermercado", "deduplicarProveedores debe preferir la categoría del registro más reciente");
  assert.equal(deduped[0].categoryCode, "5.2.01.01", "deduplicarProveedores debe preferir el categoryCode del registro más reciente");
});

test("Spec 078 - RF-2: resolverActualizacionProveedor con fijarPermanente=true reemplaza sin dejar categoryCode obsoleto", () => {
  const existing = {
    id: "SUP-2",
    name: "Casa Ideas",
    category: "Vivienda",
    categoryCode: "5.1.01",
    paymentMethod: "credit",
    updatedAt: "2026-11-25T00:00:00.000Z"
  };

  const res = Calculations.resolverActualizacionProveedor({
    proveedorExistente: existing,
    nuevoNombre: "Casa Ideas",
    cuentaSeleccionada: "Regalos",
    cuentaCodigo: "5.06.01.01",
    fijarPermanente: true,
    metodoPago: "debit"
  });

  assert.equal(res.mutado, true);
  assert.equal(res.proveedor.category, "Regalos");
  assert.equal(res.proveedor.categoryCode, "5.06.01.01");
  assert.equal(res.proveedor.paymentMethod, "debit");
  assert.ok(res.proveedor.updatedAt > existing.updatedAt);

  // Si se fija a una categoría sin código explícito, NO debe retener el código viejo "5.1.01"
  const resNoCode = Calculations.resolverActualizacionProveedor({
    proveedorExistente: existing,
    nuevoNombre: "Casa Ideas",
    cuentaSeleccionada: "Categoría Custom",
    cuentaCodigo: "",
    fijarPermanente: true
  });
  assert.equal(resNoCode.proveedor.category, "Categoría Custom");
  assert.equal(resNoCode.proveedor.categoryCode, "", "No debe retener el categoryCode obsoleto de la cuenta anterior");
});

test("Spec 078 - RF-3: app.js aplica la cuenta fijada usando resolverValorSelectorCategoria sin resetear #tx-check-pin-supplier en blur", () => {
  assert.ok(appJsSource.includes("lastAppliedSupplierCanon"),
    "app.js debe rastrear lastAppliedSupplierCanon para evitar que change/blur sobreescriba la cuenta elegida o desmarque el check");
  assert.ok(appJsSource.includes('id="tx-pinned-supplier-badge"'),
    "openTransactionModal debe mostrar el indicador visual #tx-pinned-supplier-badge cuando se aplica una cuenta fijada");
  assert.ok(appJsSource.includes("aplicarCuentaFijadaDeProveedor"),
    "app.js debe encapsular aplicarCuentaFijadaDeProveedor usando resolverValorSelectorCategoria");
});
