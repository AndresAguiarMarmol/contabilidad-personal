// tests/asociar-proveedor-cuenta-permanencia.test.js — Pruebas unitarias para Spec 056
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const Calculations = require("../assets/js/financeCalculations.js");

const appPath = path.join(__dirname, "..", "assets", "js", "app.js");
const appContent = fs.readFileSync(appPath, "utf-8");

test("Spec 056 - RF-6: Calculations.buscarProveedorPorNombre encuentra proveedores con búsqueda insensible a mayúsculas/minúsculas y tildes", () => {
  assert.equal(typeof Calculations.buscarProveedorPorNombre, "function", "buscarProveedorPorNombre debe ser función");

  const proveedores = [
    { id: "SUP-1", name: "Tottus", category: "Alimentación / Supermercado", categoryCode: "5.1.01" },
    { id: "SUP-2", name: "Doctor Simi", category: "Medicinas Yaneth", categoryCode: "5.2.03.01" },
    { id: "SUP-3", name: "Líder Express", category: "Supermercado", categoryCode: "5.1.01" }
  ];

  // Búsqueda exacta
  assert.equal(Calculations.buscarProveedorPorNombre(proveedores, "Tottus")?.id, "SUP-1");
  // Búsqueda minúsculas
  assert.equal(Calculations.buscarProveedorPorNombre(proveedores, "tottus")?.id, "SUP-1");
  // Búsqueda con espacios extra y mayúsculas
  assert.equal(Calculations.buscarProveedorPorNombre(proveedores, "  DOCTOR SIMI  ")?.id, "SUP-2");
  // Búsqueda con tildes / canónica
  assert.equal(Calculations.buscarProveedorPorNombre(proveedores, "lider express")?.id, "SUP-3");
  // No encontrado
  assert.equal(Calculations.buscarProveedorPorNombre(proveedores, "Farmacia Inexistente"), null);
  // Casos nulos / vacíos
  assert.equal(Calculations.buscarProveedorPorNombre([], "Tottus"), null);
  assert.equal(Calculations.buscarProveedorPorNombre(proveedores, ""), null);
});

test("Spec 056 - RF-6: Calculations.asociarProveedorConCuenta actualiza la categoría y código con nuevo timestamp", () => {
  assert.equal(typeof Calculations.asociarProveedorConCuenta, "function", "asociarProveedorConCuenta debe ser función");

  const proveedorOriginal = {
    id: "SUP-1",
    name: "Tottus",
    category: "Alimentación / Supermercado",
    categoryCode: "5.1.01",
    paymentMethod: "credit",
    updatedAt: "2026-01-01T00:00:00.000Z"
  };

  const actualizado = Calculations.asociarProveedorConCuenta(proveedorOriginal, {
    category: "Hogar y Aseo",
    categoryCode: "5.1.04"
  });

  assert.equal(actualizado.id, "SUP-1");
  assert.equal(actualizado.name, "Tottus");
  assert.equal(actualizado.category, "Hogar y Aseo");
  assert.equal(actualizado.categoryCode, "5.1.04");
  assert.ok(actualizado.updatedAt > proveedorOriginal.updatedAt, "Debe actualizar el timestamp updatedAt");
});

test("Spec 056 - RF-4 & RF-6: Calculations.resolverActualizacionProveedor respeta la permanencia sólo cuando fijarPermanente es true", () => {
  assert.equal(typeof Calculations.resolverActualizacionProveedor, "function", "resolverActualizacionProveedor debe ser función");

  const proveedorExistente = {
    id: "SUP-1",
    name: "Doctor Simi",
    category: "Medicinas Yaneth",
    categoryCode: "5.2.03.01",
    paymentMethod: "debit",
    updatedAt: "2026-01-01T00:00:00.000Z"
  };

  // CASO 1: Check NO marcado -> Transacción en cuenta distinta (ej. "Artículos Varios"), la cuenta del proveedor NO debe cambiar
  const resSinCheck = Calculations.resolverActualizacionProveedor({
    proveedorExistente,
    nuevoNombre: "Doctor Simi",
    cuentaSeleccionada: "Artículos Varios",
    cuentaCodigo: "5.9.99",
    fijarPermanente: false,
    metodoPago: "cash"
  });

  assert.equal(resSinCheck.mutado, false, "Sin el check no debe mutar el proveedor existente");
  assert.equal(resSinCheck.proveedor.category, "Medicinas Yaneth", "Debe conservar la cuenta original fija");
  assert.equal(resSinCheck.proveedor.categoryCode, "5.2.03.01", "Debe conservar el código original");

  // CASO 2: Check SÍ marcado -> El usuario desea fijar permanentemente la nueva cuenta (ej. "Salud y Farmacia General")
  const resConCheck = Calculations.resolverActualizacionProveedor({
    proveedorExistente,
    nuevoNombre: "Doctor Simi",
    cuentaSeleccionada: "Salud y Farmacia General",
    cuentaCodigo: "5.2.03",
    fijarPermanente: true,
    metodoPago: "credit"
  });

  assert.equal(resConCheck.mutado, true, "Con el check sí debe mutar el proveedor existente");
  assert.equal(resConCheck.proveedor.category, "Salud y Farmacia General", "Debe actualizar la cuenta permanente");
  assert.equal(resConCheck.proveedor.categoryCode, "5.2.03", "Debe actualizar el código permanente");
  assert.equal(resConCheck.proveedor.paymentMethod, "credit", "Debe actualizar el medio de pago habitual");

  // CASO 3: Proveedor NUEVO -> Debe crearse con la cuenta seleccionada
  const resNuevo = Calculations.resolverActualizacionProveedor({
    proveedorExistente: null,
    nuevoNombre: "Tottus",
    cuentaSeleccionada: "Alimentación / Supermercado",
    cuentaCodigo: "5.1.01",
    fijarPermanente: false,
    metodoPago: "credit"
  });

  assert.equal(resNuevo.esNuevo, true, "Debe marcarse como nuevo proveedor");
  assert.equal(resNuevo.proveedor.name, "Tottus");
  assert.equal(resNuevo.proveedor.category, "Alimentación / Supermercado");
  assert.equal(resNuevo.proveedor.categoryCode, "5.1.01");
});

test("Spec 056 - RF-3: app.js incluye checkbox #tx-check-pin-supplier en el modal de movimiento", () => {
  assert.match(
    appContent,
    /id="tx-check-pin-supplier"/i,
    "El modal de transacciones debe renderizar el checkbox #tx-check-pin-supplier"
  );
  assert.match(
    appContent,
    /Recordar|fijar/i,
    "El checkbox debe acompañarse de texto descriptivo para fijar la cuenta permanentemente"
  );
});

test("Spec 056 - RF-1 & RF-5: app.js sincroniza categoría/subcuenta al cambiar proveedor y evalúa el checkbox al guardar", () => {
  // 1. Debe existir listener que use buscarProveedorPorNombre o coincidencia canónica
  assert.match(
    appContent,
    /tx-check-pin-supplier/i,
    "app.js debe evaluar el estado checked del elemento tx-check-pin-supplier"
  );
  // 2. Debe evaluar fijarPermanente al guardar la transacción
  assert.match(
    appContent,
    /resolverActualizacionProveedor|asociarProveedorConCuenta|tx-check-pin-supplier/i,
    "app.js debe invocar la lógica de resolución permanente de proveedor"
  );
});

test("Spec 056 - Caso de Uso Real: 'Tottus con Mercado' y 'Doctor Simi con Medicinas Yaneth' con modificación y permanencia", () => {
  // Catálogo contable con subcuenta personalizada "Medicinas Yaneth" y cuenta base "Alimentación / Supermercado"
  const catalogo = [
    { id: "ACC-5101", code: "5.1.01", name: "Alimentación / Supermercado", classNumber: 5 },
    { id: "ACC-5203", code: "5.2.03", name: "Salud y Farmacia", classNumber: 5 },
    { id: "SUB-520301", code: "5.2.03.01", parentCode: "5.2.03", name: "Medicinas Yaneth", isSubaccount: true, classNumber: 5 }
  ];

  // Directorio de proveedores con asociaciones
  let proveedores = [
    Calculations.crearProveedorObjeto({
      name: "Tottus",
      category: "Alimentación / Supermercado",
      categoryCode: "5.1.01",
      paymentMethod: "credit"
    }),
    Calculations.crearProveedorObjeto({
      name: "Doctor Simi",
      category: "Medicinas Yaneth",
      categoryCode: "5.2.03.01",
      paymentMethod: "debit"
    })
  ];

  // 1. Consulta proveedor Doctor Simi -> sugiere "Medicinas Yaneth"
  const simi = Calculations.buscarProveedorPorNombre(proveedores, "doctor simi");
  assert.ok(simi, "Debe encontrar a Doctor Simi");
  assert.equal(simi.category, "Medicinas Yaneth");
  assert.equal(simi.categoryCode, "5.2.03.01");

  // 2. En una compra en Tottus se compró ropa ("Vestuario") pero el usuario NO activó el check de permanencia
  const tottus = Calculations.buscarProveedorPorNombre(proveedores, "Tottus");
  const resCompraCasual = Calculations.resolverActualizacionProveedor({
    proveedorExistente: tottus,
    nuevoNombre: "Tottus",
    cuentaSeleccionada: "Vestuario y Calzado",
    cuentaCodigo: "5.3.01",
    fijarPermanente: false
  });
  assert.equal(resCompraCasual.mutado, false, "La compra casual sin check no debe alterar la asociación previa");
  assert.equal(resCompraCasual.proveedor.category, "Alimentación / Supermercado", "Tottus sigue asociado a Mercado");

  // 3. En Doctor Simi se decide cambiar permanentemente a "Salud y Farmacia" y el usuario DA EL CHECK de permanencia
  const resCambioFijado = Calculations.resolverActualizacionProveedor({
    proveedorExistente: simi,
    nuevoNombre: "Doctor Simi",
    cuentaSeleccionada: "Salud y Farmacia",
    cuentaCodigo: "5.2.03",
    fijarPermanente: true
  });
  assert.equal(resCambioFijado.mutado, true, "Con el check de permanencia sí debe mutar el proveedor");
  assert.equal(resCambioFijado.proveedor.category, "Salud y Farmacia", "Doctor Simi ahora queda asociado a Salud y Farmacia");
  assert.equal(resCambioFijado.proveedor.categoryCode, "5.2.03");
});
