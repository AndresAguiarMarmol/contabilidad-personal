# Especificación 056: Asociación Proveedor ↔ Cuenta Contable con Checkbox de Permanencia (SDD)

## 1. Visión General y Contexto
En la gestión contable cotidiana de finanzas personales, los usuarios recurren con frecuencia a los mismos comercios y proveedores de servicios. Cada proveedor suele asociarse a un rubro o cuenta de gasto o ingreso específica. Por ejemplo:
- *Tottus* → *Alimentación / Mercado / Supermercado*
- *Doctor Simi* → *Medicinas Yaneth* (subcuenta personalizada de salud/farmacia)
- *Enel* → *Electricidad / Servicios Básicos*

Sin embargo, en compras ocasionales un usuario puede adquirir un artículo que corresponda a otra cuenta distinta (ej. comprar ropa o electrodomésticos en Tottus en lugar de alimentos). Por lo tanto:
1. La aplicación debe autocompletar la cuenta contable predeterminada al indicar el proveedor.
2. El usuario debe poder modificar la cuenta en el formulario de la transacción.
3. Se debe incluir un checkbox de control explícito (**"Recordar / fijar esta cuenta para este proveedor"**):
   - Si se marca el check al guardar, la nueva cuenta se fija **permanentemente** para ese proveedor en el catálogo de proveedores.
   - Si no se marca el check, la compra se registra puntualmente en la cuenta seleccionada, **respetando la regla fija previa** del proveedor sin sobreescribirla.

---

## 2. Requisitos del Sistema (Formato EARS)

### RF-1: Asociación y Sugerencia de Cuenta Contable por Proveedor
- **Cuándo** el usuario escriba o seleccione un proveedor en el campo `#tx-input-supplier` del modal de transacción (`openTransactionModal`),
- **el sistema deberá** buscar el proveedor en `state.suppliers` (mediante comparación insensible a mayúsculas, minúsculas y tildes).
- **Si** el proveedor tiene una cuenta contable o subcuenta asociada (`category` o `categoryCode`),
- **el sistema deberá** seleccionar automáticamente dicha cuenta en `#tx-input-category` y marcar el método de pago habitual si está definido.

### RF-2: Modificación Dinámica de la Cuenta en la Transacción
- **Mientras** el formulario de transacción esté abierto,
- **el sistema deberá** permitir al usuario modificar libremente la cuenta contable seleccionada en `#tx-input-category`.

### RF-3: Checkbox de Fijación y Permanencia en el Formulario
- **Mientras** el modal de transacción esté visible en pantalla (para tipos gasto o ingreso),
- **el sistema deberá** presentar un checkbox interactivo `#tx-check-pin-supplier` con la etiqueta *"Recordar / fijar esta cuenta para este proveedor"*.
- **Por defecto**, este checkbox iniciará desmarcado (`checked = false`) para evitar sobrescrituras accidentales.

### RF-4: Resolución al Guardar (Permanencia vs Transacción Puntual)
- **Cuando** el usuario envíe el formulario de la transacción:
  - **Si** el checkbox `#tx-check-pin-supplier` está marcado (`true`):
    - **el sistema deberá** actualizar permanentemente el registro del proveedor en `state.suppliers` con la cuenta contable seleccionada (`category` con el nombre y `categoryCode` con el código contable resuelto), actualizando su marca de tiempo `updatedAt` (ISO), persistiendo en `Storage.saveSuppliers()` y disparando auto-sincronización.
  - **Si** el checkbox `#tx-check-pin-supplier` no está marcado (`false`):
    - **Si** el proveedor ya existía previamente en el catálogo:
      - **el sistema deberá** preservar intacta su asociación previa en `state.suppliers` (no sobrescribir su cuenta habitual con la compra esporádica).
    - **Si** el proveedor es nuevo (no existía previamente):
      - **el sistema deberá** registrar el nuevo proveedor en `state.suppliers` asociándole la cuenta seleccionada en el movimiento.

### RF-5: Soporte Total de Subcuentas Personalizadas en la Asociación
- **Dondequiera** que se liste el catálogo de cuentas para asociar a proveedores (en `#tx-input-category` y en `#sup-input-category` de `openSupplierModal`),
- **el sistema deberá** incluir todas las cuentas y subcuentas del Plan de Cuentas (Clases 4 y 5, así como cuentas de bienes/activos aplicables), permitiendo enlazar nombres y códigos de subcuentas personalizadas (ej. *Medicinas Yaneth*).

### RF-6: Funciones Puras en `Calculations`
- **El módulo** `assets/js/financeCalculations.js` deberá proveer funciones puras testables:
  - `buscarProveedorPorNombre(proveedores, nombre)`
  - `asociarProveedorConCuenta(proveedor, cuentaOpciones)`
  - `resolverActualizacionProveedor({ proveedorExistente, nuevoNombre, cuentaSeleccionada, cuentaCodigo, fijarPermanente, metodoPago })`

---

## 3. Criterios de Aceptación
1. Al escribir "Tottus", `#tx-input-category` cambia automáticamente a "Alimentación / Supermercado" (o la cuenta que tenga asignada).
2. Si el usuario cambia la cuenta a "Ropa y Calzado" SIN marcar el checkbox, la transacción se guarda con "Ropa y Calzado", pero Tottus mantiene su asociación a "Alimentación / Supermercado".
3. Si el usuario cambia la cuenta a "Ropa y Calzado" Y MARCA el checkbox, la transacción se guarda y el proveedor Tottus queda permanentemente actualizado con "Ropa y Calzado".
4. Admite subcuentas personalizadas como "Medicinas Yaneth" tanto por nombre como por código correlativo.
5. Pasa el 100% de la suite de pruebas unitarias sin regresiones.
