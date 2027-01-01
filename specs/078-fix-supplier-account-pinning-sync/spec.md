# Spec 078 — Corrección de Fijación Permanente Proveedor–Cuenta Contable (Sync LWW, Deduplicación y Selección Exacta)

**Estado:** Implementado  
**Fecha:** 2027-01-01  
**Módulos afectados:** `assets/js/financeCalculations.js`, `assets/js/app.js`, `index.html`, `sw.js`, `memory.md`  
**Pruebas:** `tests/fix-supplier-account-pinning-sync.test.js`, `tests/asociar-proveedor-cuenta-permanencia.test.js`, `tests/sync-transactions-suppliers-dedup.test.js`, `tests/syntax-integrity.test.js`

---

## 1. Diagnóstico de Causa Raíz

Al marcar el check *"Recordar y fijar esta cuenta permanentemente para este proveedor"* (`#tx-check-pin-supplier`), la asociación se perdía o no se aplicaba en movimientos posteriores debido a 4 defectos combinados:
1. **Sobrescritura en Sync (`fusionarEstadoContable`):** Al fusionar proveedores entre dispositivos (`PC` ↔ `Firestore` ↔ `iPhone`), se calculaba `bestCategory = existing.category || s.category` ignorando `remoteTime > localTime`, por lo que cualquier dispositivo con la cuenta antigua sobrescribía la nueva cuenta recién fijada y la re-subía a la nube.
2. **Pérdida en Deduplicación (`deduplicarProveedores`):** Cuando existían dos registros canónicos del mismo proveedor, se conservaba siempre `existing.category` en lugar de la entrada con `updatedAt` más reciente.
3. **Código obsoleto al re-fijar (`resolverActualizacionProveedor`):** `categoryCode: code || proveedorExistente.categoryCode` podía conservar un `categoryCode` viejo cuando se cambiaba a una cuenta sin código explícito, y el timestamp podía no actualizarse si solo cambiaba la intención de fijación.
4. **Reseteo del checkbox y emparejamiento frágil en el modal (`onSupplierChanged` en `app.js`):**
   - El evento `change` al perder foco volvía a disparar `onSupplierChanged()` sobre el mismo proveedor, sobrescribiendo la cuenta elegida por el usuario y desmarcando `pinCheck.checked = false` antes de guardar.
   - La búsqueda de `<option>` usaba `optText.includes(targetCat)` dentro de un solo bucle en vez de `resolverValorSelectorCategoria()`, fallando con subcuentas (`↳`), tildes o nombres parciales, y no re-aplicaba la cuenta fijada al cambiar de pestaña `Gasto`/`Ingreso`.

---

## 2. Requisitos Funcionales (Formato EARS)

- **RF-078-1 (Fusión LWW Real en `fusionarEstadoContable` y `deduplicarProveedores`):**  
  *Cuando* se fusionen o deduplicen dos versiones de un mismo proveedor, *el sistema deberá* tomar `category`, `categoryCode` y `paymentMethod` de la versión con `updatedAt` más reciente (usando la otra solo como respaldo si el ganador tiene el campo vacío).
- **RF-078-2 (Actualización Limpia en `resolverActualizacionProveedor`):**  
  *Cuando* `fijarPermanente === true` y se provea una nueva cuenta (`cuentaSeleccionada` o `cuentaCodigo`), *el sistema deberá* reemplazar limpiamente `category` y `categoryCode` sin heredar códigos obsoletos de la cuenta anterior, y estampar siempre un nuevo `updatedAt` ISO.
- **RF-078-3 (Autoselección Exacta sin Reseteo Accidental en `openTransactionModal`):**  
  *Cuando* el usuario escriba o seleccione un proveedor existente en `#tx-input-supplier`, *el sistema deberá*:
  - Aplicar su cuenta contable fijada mediante `Calculations.resolverValorSelectorCategoria()` (prioridad: código exacto → nombre normalizado sin tildes/`↳` → parcial), soportando también proveedores históricos donde el código quedó guardado en `category` (ej. `"5.2.01.01"`).
  - Evitar re-ejecutar el autollenado y **no desmarcar** `#tx-check-pin-supplier` cuando el proveedor canónico no cambió (eventos `change`/blur redundantes).
  - Re-aplicar la cuenta fijada al conmutar pestaña `Gasto`/`Ingreso` si el usuario no ha modificado manualmente la categoría, y mostrar confirmación visual (`#tx-pinned-supplier-badge`).

---

## 3. Criterios de Aceptación

1. En `fusionarEstadoContable`, si `remote` tiene `updatedAt` más reciente con una cuenta fijada distinta a `local`, el proveedor fusionado adopta la `category` y `categoryCode` remotas (y viceversa cuando `local` es más reciente).
2. En `deduplicarProveedores`, ante dos registros del mismo proveedor, prevalecen la `category` y `categoryCode` del registro con `updatedAt` más reciente.
3. En `resolverActualizacionProveedor` con `fijarPermanente: true`, cambiar de una cuenta con código a otra actualiza ambos campos sin retener el `categoryCode` previo.
4. `app.js` usa `resolverValorSelectorCategoria` en `onSupplierChanged`, guarda `lastAppliedSupplierCanon` para no pisar el check ni la cuenta en `change`/blur, y muestra `#tx-pinned-supplier-badge`.
5. Toda la suite de pruebas (incluyendo `tests/asociar-proveedor-cuenta-permanencia.test.js`, `tests/sync-transactions-suppliers-dedup.test.js` y `tests/syntax-integrity.test.js`) aprueba al 100%.
