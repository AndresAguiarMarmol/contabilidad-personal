# Spec 070 — Menú Contextual (Botón Derecho) con CRUD de Cuentas Contables desde Registrar Movimiento

**Estado:** En desarrollo  
**Fecha:** 2026-12-20  
**Módulos afectados:** `index.html`, `assets/js/financeCalculations.js`, `assets/js/app.js`, `sw.js`, `memory.md`  
**Pruebas:** `tests/category-context-menu-plan-crud.test.js`, `tests/plan-accounts-custom.test.js`, `tests/subaccounts-plan.test.js`, `tests/syntax-integrity.test.js`

---

## 1. Objetivo

Permitir que, al estar en el modal **Registrar Movimiento** (o Editar Movimiento), al hacer **clic derecho** (o pulsar el botón de acciones rápidas `⋮` / long-press en móvil) sobre el campo **Categoría / Cuenta Contable** (`#tx-input-category` / `#col-category`), se despliegue un menú contextual con el **CRUD completo de Cuentas Contables** (Crear cuenta, Crear subcuenta, Consultar/Gestionar catálogo, Editar cuenta seleccionada y Eliminar cuenta seleccionada) sin cerrar ni perder los datos ya digitados en el movimiento actual.

---

## 2. Requisitos Funcionales (Formato EARS)

- **RF-070-1 (Resolución Pura de Elegibilidad CRUD):**  
  *El sistema deberá* proveer `Calculations.resolverAccionesCrudCuentaContable(selectedCodeOrName, fullCatalog, movementType)` en `assets/js/financeCalculations.js` para identificar la cuenta seleccionada, determinar la clase contable por defecto (`4` para ingreso, `5` para gasto), calcular el `suggestedParentCode` para crear subcuentas, y evaluar `canEdit` y `canDelete` (con `deleteReason` basado en `puedeEliminarCuentaPlan`).
- **RF-070-2 (Menú Contextual en Top-Layer Independiente `<dialog id="category-plan-context-menu">`):**  
  *Cuando* el usuario haga clic derecho (`contextmenu`) sobre `#tx-input-category`, `#col-category` o una partida Split (`.split-select-target`), o pulse `#btn-category-crud-menu` / long-press en móvil, *el sistema deberá* prevenir el menú nativo del navegador y desplegar `<dialog id="category-plan-context-menu">` mediante `.showModal()` (en top-layer nativo independiente por encima de `#app-modal`, con `inset: auto !important; margin: 0 !important; animation: none !important; transform: none !important;` y `::backdrop` transparente para evitar cualquier recorte o desplazamiento por el `transform`/`overflow` de `#app-modal`) con las acciones:
  - **Nueva Cuenta Contable** (`#ctx-plan-create`)
  - **Nueva Subcuenta** (`#ctx-plan-create-sub`)
  - **Editar Cuenta Seleccionada** (`#ctx-plan-edit`)
  - **Ver / Gestionar Catálogo** (`#ctx-plan-view-all`)
  - **Eliminar Cuenta Seleccionada** (`#ctx-plan-delete`)
- **RF-070-3 (Submodal Apilado sin Perder Datos del Movimiento):**  
  *Cuando* el usuario elija Crear, Editar o Ver/Gestionar Catálogo desde el menú contextual, *el sistema deberá* abrir un diálogo secundario nativo `<dialog id="app-submodal">` por encima de `<dialog id="app-modal">`, preservando intactos todos los campos ya rellenados en Registrar Movimiento (monto, fecha, descripción, proveedor, cuenta y comprobante PDF).
- **RF-070-4 (Refresco y Autoselección Inmediata en `#tx-input-category`):**  
  *Cuando* el usuario cree, edite o elimine una cuenta contable desde este CRUD, *el sistema deberá* persistir el cambio en `Storage`, sincronizar en segundo plano con Firestore, actualizar instantáneamente las opciones de `#tx-input-category` en el modal abierto y autoseleccionar la cuenta recién creada o editada.

---

## 3. Criterios de Aceptación

1. `resolverAccionesCrudCuentaContable` identifica cuentas base y subcuentas, protege cuentas del sistema o con movimientos en `canDelete` y sugiere clase `4` (ingresos) o `5` (gastos).
2. `index.html` define `#category-plan-context-menu` dentro de `<dialog id="app-modal">` y el diálogo secundario `<dialog id="app-submodal">`.
3. `app.js` enlaza el evento `contextmenu` sobre `#tx-input-category` / `#col-category`, soporta `openPlanAccountModal` en `#app-submodal` con callback `onSaved`, incluye visor/gestor de catálogo en `#app-submodal` y refresca `#tx-input-category` sin cerrar `#app-modal`.
4. Toda la suite de pruebas (incluyendo `tests/syntax-integrity.test.js`) aprueba al 100%.
