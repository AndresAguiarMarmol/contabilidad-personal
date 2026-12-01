// tests/plan-account-recreation-sync.test.js — Pruebas TDD para Spec 058
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const Calculations = require("../assets/js/financeCalculations.js");
const appPath = path.join(__dirname, "..", "assets", "js", "app.js");
const appContent = fs.readFileSync(appPath, "utf-8");

test("Spec 058 - RF-1: Cuenta recién creada (5.06.01.01 - Regalos) sobrevive a lápida remota heredada del mismo código y limpia deletedPlanAccounts", () => {
  const localState = {
    accounts: [],
    transactions: [],
    budgets: [],
    goals: [],
    planAccounts: [
      {
        id: "PLAN-1796128200000-412",
        code: "5.06.01.01",
        name: "Regalos",
        parentCode: "5.06.01",
        isSubaccount: true,
        classNumber: 5,
        classType: "expense",
        groupName: "5.6 Ocio y Estilo de Vida",
        nature: "debit",
        balance: 0,
        periodMovement: 0,
        isSystem: false,
        createdAt: "2026-12-01T12:30:00.000Z",
        updatedAt: "2026-12-01T12:30:00.000Z"
      }
    ],
    deletedPlanAccounts: ["PLAN-OLD-999"]
  };

  const remoteState = {
    updatedAt: "2026-12-01T12:00:00.000Z",
    accounts: [],
    transactions: [],
    budgets: [],
    goals: [],
    planAccounts: [],
    deletedPlanAccounts: ["5.06.01.01", "PLAN-OLD-999"]
  };

  const res = Calculations.fusionarEstadoContable(localState, remoteState);
  const regalos = res.mergedState.planAccounts.find(p => p.code === "5.06.01.01");

  assert.ok(regalos, "La cuenta recién creada 5.06.01.01 (Regalos) DEBE sobrevivir a la sincronización");
  assert.equal(regalos.name, "Regalos");
  assert.equal(regalos.id, "PLAN-1796128200000-412");
  assert.equal(
    res.mergedState.deletedPlanAccounts.includes("5.06.01.01"),
    false,
    "La lápida de código obsoleta '5.06.01.01' debe purgarse de deletedPlanAccounts para sanear Firestore"
  );
  assert.equal(
    res.mergedState.deletedPlanAccounts.includes("PLAN-OLD-999"),
    true,
    "La lápida del ID antiguo 'PLAN-OLD-999' debe conservarse para evitar que resucite la cuenta vieja"
  );
});

test("Spec 058 - RF-1 (Reloj desfasado): Cuenta nueva con createdAt e ID nuevo sobrevive aunque el reloj local esté ligeramente atrasado respecto a remote.updatedAt", () => {
  const localState = {
    accounts: [],
    transactions: [],
    budgets: [],
    goals: [],
    planAccounts: [
      {
        id: "PLAN-NEW-IPHONE-777",
        code: "5.06.01.01",
        name: "Regalos",
        parentCode: "5.06.01",
        isSubaccount: true,
        classNumber: 5,
        classType: "expense",
        createdAt: "2026-12-01T12:28:00.000Z",
        updatedAt: "2026-12-01T12:28:00.000Z"
      }
    ],
    deletedPlanAccounts: []
  };

  const remoteState = {
    updatedAt: "2026-12-01T12:30:00.000Z",
    accounts: [],
    transactions: [],
    budgets: [],
    goals: [],
    planAccounts: [],
    deletedPlanAccounts: ["5.06.01.01", "PLAN-OLD-111"]
  };

  const res = Calculations.fusionarEstadoContable(localState, remoteState);
  const regalos = res.mergedState.planAccounts.find(p => p.code === "5.06.01.01");

  assert.ok(regalos, "La cuenta con ID nuevo y createdAt debe sobrevivir incluso si el reloj local tiene leve desfase");
  assert.equal(regalos.id, "PLAN-NEW-IPHONE-777");
  assert.equal(res.mergedState.deletedPlanAccounts.includes("5.06.01.01"), false);
});

test("Spec 058 - RF-1 (Simetría remota): Cuenta recién creada en el otro dispositivo (remote) supera lápida de código obsoleta en local", () => {
  const localState = {
    updatedAt: "2026-12-01T10:00:00.000Z",
    accounts: [],
    transactions: [],
    budgets: [],
    goals: [],
    planAccounts: [],
    deletedPlanAccounts: ["5.06.01.01", "PLAN-OLD-111"]
  };

  const remoteState = {
    updatedAt: "2026-12-01T12:30:00.000Z",
    accounts: [],
    transactions: [],
    budgets: [],
    goals: [],
    planAccounts: [
      {
        id: "PLAN-REMOTE-NEW-888",
        code: "5.06.01.01",
        name: "Regalos",
        parentCode: "5.06.01",
        isSubaccount: true,
        classNumber: 5,
        classType: "expense",
        createdAt: "2026-12-01T12:30:00.000Z",
        updatedAt: "2026-12-01T12:30:00.000Z"
      }
    ],
    deletedPlanAccounts: ["PLAN-OLD-111"]
  };

  const res = Calculations.fusionarEstadoContable(localState, remoteState);
  const regalos = res.mergedState.planAccounts.find(p => p.code === "5.06.01.01");

  assert.ok(regalos, "La cuenta nueva creada en el otro dispositivo debe importarse y no ser borrada por lápida de código local obsoleta");
  assert.equal(regalos.name, "Regalos");
  assert.equal(res.mergedState.deletedPlanAccounts.includes("5.06.01.01"), false);
});

test("Spec 058 - RF-2: Eliminación legítima por ID exacto sigue borrando la cuenta aunque tenga createdAt", () => {
  const localState = {
    accounts: [],
    transactions: [],
    budgets: [],
    goals: [],
    planAccounts: [
      {
        id: "PLAN-REGALOS-123",
        code: "5.06.01.01",
        name: "Regalos",
        parentCode: "5.06.01",
        isSubaccount: true,
        classNumber: 5,
        createdAt: "2026-12-01T12:00:00.000Z",
        updatedAt: "2026-12-01T12:00:00.000Z"
      }
    ],
    deletedPlanAccounts: []
  };

  const remoteState = {
    updatedAt: "2026-12-01T12:15:00.000Z",
    accounts: [],
    transactions: [],
    budgets: [],
    goals: [],
    planAccounts: [],
    deletedPlanAccounts: ["PLAN-REGALOS-123"]
  };

  const res = Calculations.fusionarEstadoContable(localState, remoteState);
  const encontrada = res.mergedState.planAccounts.find(p => p.id === "PLAN-REGALOS-123");

  assert.equal(encontrada, undefined, "Si el ID exacto fue eliminado en el otro dispositivo, la cuenta debe purgarse");
  assert.equal(res.mergedState.deletedPlanAccounts.includes("PLAN-REGALOS-123"), true);
});

test("Spec 058 - RF-3 y RF-4: app.js registra createdAt al crear cuenta y no envenena el código reutilizable en deletedPlanAccounts al eliminar cuentas con ID", () => {
  const deleteBlockMatch = appContent.match(/\.btn-delete-plan-account[\s\S]*?Storage\.saveDeletedPlanAccounts/);
  assert.ok(deleteBlockMatch, "Debe existir el flujo de eliminación de cuenta en app.js");
  assert.equal(
    /deletedPlanAccounts\s*=\s*Array\.from\(new Set\(\[\.\.\.\(state\.deletedPlanAccounts \|\| \[\]\),\s*target\.code,\s*target\.id\]\)\)/.test(deleteBlockMatch[0]),
    false,
    "Al eliminar una cuenta con ID único no debe envenenarse target.code en deletedPlanAccounts"
  );

  const createBlockMatch = appContent.match(/state\.planAccounts\.push\(\{[\s\S]*?updatedAt:/);
  assert.ok(createBlockMatch, "Debe existir la creación de cuenta en state.planAccounts");
  assert.ok(
    createBlockMatch[0].includes("createdAt"),
    "Al crear una cuenta nueva en el Plan de Cuentas debe registrarse createdAt"
  );
});
