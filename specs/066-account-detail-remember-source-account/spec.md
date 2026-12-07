# Spec 066 — Memorizar y Fijar Cuenta Activa al Crear Movimiento desde Detalles de Cuenta

**Estado:** En desarrollo  
**Fecha:** 2026-12-07  
**Módulos afectados:** `assets/js/financeCalculations.js`, `assets/js/app.js`, `sw.js`, `memory.md`  
**Pruebas:** `tests/account-detail-remember-source-account.test.js`, `tests/account-details.test.js`, `tests/account-transactions-context-menu.test.js`, `tests/syntax-integrity.test.js`

---

## 1. Problema Detectado (Causa Raíz)

Cuando el usuario se encuentra dentro de **Detalles de Cuenta** (por ejemplo, **Tarjeta de Crédito ITAU**) y solicita registrar un nuevo movimiento:
1. `openTransactionModal(initialType, txToEdit)` en `assets/js/app.js` no aceptaba un parámetro `preselectedAccountId` ni consultaba el contexto activo (`state.currentView === "account-detail"` y `state.selectedAccountId`).
2. `renderAccountDetailView()` y `#ctx-tx-new` dependían de un `setTimeout(..., 50)` posterior para asignar `sel.value = account.id`, generando condiciones de carrera con la inicialización de moneda/pestañas y mostrando igualmente el selector desplegable de **Cuenta de Pago / Origen** como si el usuario tuviera que volver a elegirla.
3. Si el usuario pulsaba el botón superior **"Nuevo Movimiento"** (`#btn-quick-new-tx`) mientras estaba en Detalles de Cuenta, ni siquiera se preseleccionaba la cuenta activa.

---

## 2. Requisitos Funcionales (Formato EARS)

- **RF-066-1 (Resolución Pura del Contexto de Cuenta):**  
  *El sistema deberá* proveer la función pura `Calculations.resolverCuentaContextoMovimiento({ preselectedAccountId, currentView, selectedAccountId, txToEdit, accounts })` que determine la cuenta inicial (`accountId`, `account`), si proviene de un contexto fijado (`isLockedContext`) y el medio de pago sugerido (`suggestedPaymentMethod`: `"credit"` para `credit_card`, `"cash"` para `cash`, `"debit"` para `bank`, `"transfer"` para `wallet`/`savings`).
- **RF-066-2 (Memorización Inmediata sin `setTimeout`):**  
  *Cuando* se abra `openTransactionModal(initialType, txToEdit, preselectedAccountId)` desde Detalles de Cuenta (`#btn-account-screen-new-tx`, `#btn-screen-empty-tx`, `#ctx-tx-new` o `#btn-quick-new-tx` con `state.currentView === "account-detail"`), *el sistema deberá* renderizar la opción de la cuenta activa directamente con `selected`, actualizar el título del modal (`Registrar Movimiento · <Nombre Cuenta>`), ajustar el medio de pago y la moneda (ej. BTC 8 decimales) de inmediato y sin `setTimeout`.
- **RF-066-3 (Ocultamiento del Selector Redundante con Opción de Cambio):**  
  *Cuando* `isLockedContext` sea verdadero (nuevo movimiento abierto desde Detalles de Cuenta), *el sistema deberá* ocultar el desplegable `#tx-input-account` (manteniendo su valor seleccionado para la lógica y envío del formulario) y mostrar en su lugar un distintivo fijo `#tx-locked-account-badge` con el nombre de la cuenta memorizada y un enlace discreto `#btn-unlock-source-account` ("Cambiar") por si el usuario deseara cambiarla manualmente.
- **RF-066-4 (Comportamiento Intacto fuera de Detalles de Cuenta y en Edición):**  
  *Cuando* el usuario cree un movimiento desde el Dashboard o Libro de Movimientos, o edite un movimiento existente (`txToEdit`), *el sistema deberá* mantener visible el selector `#tx-input-account` como siempre.

---

## 3. Criterios de Aceptación

1. `resolverCuentaContextoMovimiento` resuelve correctamente prioridad: `txToEdit` > `preselectedAccountId` > `state.currentView === "account-detail"` (`selectedAccountId`) > primera cuenta.
2. En Detalles de Tarjeta de Crédito ITAU, `isLockedContext` es `true` y `suggestedPaymentMethod` es `"credit"`.
3. `openTransactionModal` acepta `preselectedAccountId`, renderiza `<option ... selected>`, muestra `#tx-locked-account-badge` y elimina los hacks `setTimeout(..., 50)` en `renderAccountDetailView` y `#ctx-tx-new`.
4. Toda la suite de pruebas (incluyendo `tests/syntax-integrity.test.js`) aprueba al 100%.
