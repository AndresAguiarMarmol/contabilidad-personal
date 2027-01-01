# Spec 079 — Blindaje Anti-Desaparición de Movimientos (Cuota `localStorage` con PDFs + Race Condition en Auto-Sync)

**Estado:** Implementado  
**Fecha:** 2027-01-01  
**Módulos afectados:** `assets/js/financeCalculations.js`, `assets/js/storage.js`, `assets/js/dbAdapter.js`, `assets/js/app.js`, `index.html`, `sw.js`, `memory.md`  
**Pruebas:** `tests/fix-transaction-vanishing-sync-quota.test.js`, `tests/syntax-integrity.test.js`

---

## 1. Diagnóstico de Causa Raíz

Un movimiento recién creado aparecía inmediatamente en pantalla (desde `state.transactions` en memoria) y **desaparecía segundos después** al finalizar `triggerAutoSync()` debido a dos fallos combinados:
1. **Fallo silencioso por cuota de `localStorage` (`QuotaExceededError`) en `Storage.saveTransactions()`:**  
   Los comprobantes PDF (`invoicePdf` en base64) acumulados en las transacciones pueden superar el límite de ~5 MB de `localStorage`. Al ocurrir `QuotaExceededError`, el bloque vacío `catch (e) {}` tragaba el error sin guardar el nuevo movimiento en `localStorage`. Segundos después, `DbAdapter.syncBidirectional()` leía el `localStorage` antiguo (sin el nuevo movimiento), fusionaba con Firestore (que tampoco lo tenía aún), devolvía `mergedState` sin ese movimiento y sobrescribía `state.transactions`, haciéndolo desaparecer de la pantalla.
2. **Condición de carrera (*stale snapshot*) en `DbAdapter.syncBidirectional()`:**  
   `syncBidirectional()` leía `localState` desde `Storage` **antes** de `await this.fetchRemoteWorkspace(config)`. Si una sincronización en segundo plano ya estaba en curso (al abrir/enfocar la app) mientras el usuario grababa un nuevo movimiento, al terminar la petición de red la fusión usaba la fotografía vieja de `localState` (sin el nuevo movimiento), sobrescribía `localStorage` y `state.transactions`, eliminando el registro recién creado.

---

## 2. Requisitos Funcionales (Formato EARS)

- **RF-079-1 (Compactación Segura de PDFs para Almacenamiento Local — `compactarTransaccionesParaStorage`):**  
  *Cuando* la lista de transacciones supere la cuota de almacenamiento local, *el sistema deberá* podar progresivamente los campos `invoicePdf` comenzando por los movimientos más antiguos hasta entrar en el límite, **sin eliminar jamás ningún registro de transacción**.
- **RF-079-2 (Persistencia Resiliente ante `QuotaExceededError` — `Storage.saveTransactions`):**  
  *Cuando* `localStorage.setItem` lance `QuotaExceededError`, *el sistema deberá* reintentar automáticamente compactando los PDFs más antiguos (y en último extremo solo los PDFs) hasta persistir el 100% de las transacciones en `localStorage`.
- **RF-079-3 (Lectura Post-Fetch en `DbAdapter.syncBidirectional`):**  
  *Cuando* `syncBidirectional()` reciba la respuesta de `fetchRemoteWorkspace()`, *el sistema deberá* releer `Storage` **después** de la petición asíncrona de red para capturar cualquier movimiento guardado mientras el sync estaba en vuelo antes de ejecutar `fusionarEstadoContable()`.
- **RF-079-4 (Protección de Estado en Memoria en `triggerAutoSync`):**  
  *Antes* de sobrescribir `state.transactions` con `res.mergedState.transactions`, *el sistema deberá* verificar que ningún movimiento creado en memoria durante la sincronización (y no eliminado) se pierda, re-fusionándolo y encolando una subida inmediata si faltara.

---

## 3. Criterios de Aceptación

1. `Calculations.compactarTransaccionesParaStorage` reduce el tamaño JSON podando primero los `invoicePdf` más antiguos y conserva el 100% de las transacciones.
2. `Storage.saveTransactions` persiste correctamente un nuevo movimiento incluso cuando `localStorage.setItem` rechaza el primer intento con `QuotaExceededError` debido a PDFs pesados acumulados.
3. Si se guarda un nuevo movimiento en *Banco de Venezuela* mientras `fetchRemoteWorkspace` está en vuelo, `DbAdapter.syncBidirectional` lo conserva en `mergedState`, en `Storage` y en el payload enviado a Firestore.
4. `app.js` protege `state.transactions` en `triggerAutoSync` contra cualquier pérdida durante sincronizaciones concurrentes.
5. Toda la suite de pruebas (incluyendo `tests/syntax-integrity.test.js`) aprueba al 100%.
