# Spec 068 — Preservar y Mostrar la Categoría / Cuenta Contable al Editar un Movimiento

**Estado:** En desarrollo  
**Fecha:** 2026-12-08  
**Módulos afectados:** `assets/js/financeCalculations.js`, `assets/js/app.js`, `sw.js`, `memory.md`  
**Pruebas:** `tests/edit-transaction-preserve-category.test.js`, `tests/transactions-crud.test.js`, `tests/category-plan-link.test.js`, `tests/syntax-integrity.test.js`

---

## 1. Problema Detectado (Causa Raíz)

Al editar un movimiento existente en `openTransactionModal()` (`assets/js/app.js`):
1. El selector `#tx-input-category` se construye con `<option value="${c.code || c.name}">${c.label || c.name}</option>` (donde el `value` es el código contable, p. ej. `"5.2.01"` o `"5.06.01.01"`).
2. Al precargar `txToEdit` (líneas 4064–4066), el código ejecutaba `selCategory.value = txToEdit.category` (el nombre legible, p. ej. `"Alimentación & Supermercado"` o `"Regalos"`), ignorando `txToEdit.categoryCode`.
3. Al no existir ninguna `<option>` con `value === txToEdit.category`, el navegador dejaba el `<select>` en blanco (`selectedIndex = -1`), borrando visualmente la categoría/cuenta contable y obligando al usuario a seleccionarla de nuevo en cada edición.

---

## 2. Requisitos Funcionales (Formato EARS)

- **RF-068-1 (Resolución Pura del Valor de Selector de Categoría):**  
  *El sistema deberá* proveer `Calculations.resolverValorSelectorCategoria(tx, opcionesCategorias)` en `assets/js/financeCalculations.js`, buscando coincidencia en orden de prioridad:
  1. Por `tx.categoryCode` contra `opt.code` (insensible a mayúsculas/espacios).
  2. Por `tx.category` contra `opt.name`, `opt.label` o `opt.code` (exacta e insensible a mayúsculas/acentos y prefijos jerárquicos `↳`).
  3. Si la transacción proviene de una cuenta/categoría histórica o eliminada que no aparece en las opciones activas, retornar `{ matched: false, fallbackValue, fallbackLabel }` para preservarla visiblemente.
- **RF-068-2 (Preselección y Edición Libre en `openTransactionModal`):**  
  *Cuando* el usuario edite un movimiento (`txToEdit`, sea gasto o ingreso no-split), *el sistema deberá* preseleccionar automáticamente en `#tx-input-category` la categoría/cuenta contable actual del movimiento (incluso en subcuentas personalizadas o registros históricos sin `categoryCode`) y permitir cambiarla libremente por cualquier otra cuenta del Plan Contable al guardar.
- **RF-068-3 (Respaldo Visual para Categorías Legacy/Eliminadas):**  
  *Si* la categoría/cuenta contable del movimiento editado no existe en la lista actual de `#tx-input-category`, *el sistema deberá* inyectar una opción temporal seleccionada al inicio del selector con su nombre/código original, evitando que el campo aparezca vacío y permitiendo conservarla o reemplazarla.

---

## 3. Criterios de Aceptación

1. Editar un movimiento con `categoryCode: "5.2.01"` y `category: "Alimentación & Supermercado"` selecciona exactamente el valor `"5.2.01"` en `#tx-input-category`.
2. Editar un movimiento en una subcuenta personalizada (ej. `5.06.01.01` - `Regalos`) selecciona exactamente `"5.06.01.01"`.
3. Editar un movimiento histórico que solo tenga `category` (sin `categoryCode`, incluso con diferencias de acentos/mayúsculas o prefijo `↳`) resuelve correctamente su código contable actual.
4. Editar un movimiento cuya categoría no exista en las opciones activas nunca queda en blanco (inyecta opción fallback preservando la categoría hasta que el usuario decida cambiarla).
5. Toda la suite de pruebas (incluyendo `tests/syntax-integrity.test.js`) aprueba al 100%.
