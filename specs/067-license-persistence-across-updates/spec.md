# Spec 067 — Persistencia de Licencia Inmune a Actualizaciones de la Aplicación (SHA-256 Universal + Redundancia Local + Sync en Nube)

**Estado:** En desarrollo  
**Fecha:** 2026-12-08  
**Módulos afectados:** `assets/js/license.js`, `assets/js/storage.js`, `assets/js/financeCalculations.js`, `assets/js/dbAdapter.js`, `assets/js/app.js`, `sw.js`, `memory.md`  
**Pruebas:** `tests/license-persistence-across-updates.test.js`, `tests/license-persistence-activation.test.js`, `tests/licensing-trial-halterofilia.test.js`, `tests/sync-merge.test.js`, `tests/syntax-integrity.test.js`

---

## 1. Problema Detectado (Causa Raíz)

Cada vez que el usuario modifica, actualiza o redespliega la aplicación (por ejemplo al probar en local sin HTTPS, limpiar datos de sitio para refrescar la PWA, reinstalar la PWA en móvil o recargar tras un despliegue), la app volvía a solicitar la actualización de la licencia pese a contar con una licencia válida:

1. **Fallback SHA-256 incompatible fuera de HTTPS (`assets/js/license.js`):**  
   Cuando el navegador no expone `crypto.subtle` (ej. abriendo `index.html` vía `file://` o IP LAN `http://192.168.x.x`), `computarHashSHA256()` devolvía `'fallback_...'` en vez de un hash SHA-256 real. Al ejecutarse `resolverEstadoLicenciaPersistida()` en el arranque, la firma fallaba y `app.js` ejecutaba `Storage.saveLicensePayload(null)`, borrando la licencia válida.
2. **Almacenamiento único en `localStorage` sin respaldo redundante (`assets/js/storage.js`):**  
   Si una actualización de la PWA o limpieza de caché afectaba `localStorage`, se perdían `finance_device_id` y `finance_license_token`, generándose un `deviceId` nuevo al azar.
3. **Ausencia de sincronización de licencia en el workspace de Firestore (`dbAdapter.js` y `financeCalculations.js`):**  
   Al actualizar/reinstalar la app y volver a iniciar sesión, Cloud Firestore restauraba cuentas, movimientos, presupuestos, metas y proveedores, pero nunca respaldaba ni restauraba `licenseData`.
4. **Bloqueo por cambio de `deviceId` para el mismo correo autenticado (`assets/js/license.js`):**  
   Si el `deviceId` se regeneraba tras limpiar el navegador, incluso el token legítimo firmado para el correo autenticado del propio usuario era rechazado por desajuste de `deviceId`.

---

## 2. Requisitos Funcionales (Formato EARS)

- **RF-067-1 (SHA-256 Universal Puro en JavaScript):**  
  *Cuando* `node:crypto` y `crypto.subtle` no estén disponibles (ej. `file://` o HTTP LAN), *el sistema deberá* calcular el digest SHA-256 real (RFC 6234) mediante `LicenseManager.computarHashSHA256JS(str)`, produciendo un hash hexadecimal de 64 caracteres idéntico a Web Crypto y Node.js.
- **RF-067-2 (Redundancia Local en Cookie Persistente):**  
  *Cuando* se guarde `deviceId` o `licenseToken` en `Storage`, *el sistema deberá* espejarlos en cookies persistentes (`SameSite=Lax`, larga duración) y recuperarlos automáticamente en `getDeviceId()` / `getLicenseToken()` si `localStorage` se vacía tras una actualización.
- **RF-067-3 (Respaldo y Restauración de `licenseData` en Cloud Firestore):**  
  *Cuando* el usuario active una licencia o sincronice con Cloud Firestore (`syncBidirectional` / `forcePullFromRemote`), *el sistema deberá* incluir y fusionar `licenseData` (`{ token, payload, deviceId, email, updatedAt }`) en `fusionarEstadoContable()` sin sobrescribir nunca una licencia vigente por `null`, restaurando automáticamente la licencia verificada criptográficamente tras cualquier actualización o reinstalación.
- **RF-067-4 (Validación Criptográfica Compatible con Correo Autenticado):**  
  *Cuando* `validarTokenLicencia(token, currentDeviceId, salt, authenticatedEmail)` o `resolverEstadoLicenciaPersistida({ ..., authenticatedEmail })` reciban el correo autenticado del usuario actual, *el sistema deberá* verificar obligatoriamente la firma SHA-256 y la vigencia temporal, y aceptar la titularidad si coincide `deviceId` **o** coincide `authenticatedEmail` (adoptando `payload.deviceId` en almacenamiento local para blindar futuras recargas offline). Sin `authenticatedEmail`, se mantiene estrictamente la validación por `deviceId`.

---

## 3. Criterios de Aceptación

1. `LicenseManager.computarHashSHA256JS("hola")` coincide carácter por carácter con `node:crypto` SHA-256.
2. Un token válido emitido para `andres@correo.com` con un `deviceId` previo es aceptado cuando el mismo usuario autenticado (`authenticatedEmail = "andres@correo.com"`) actualiza o reinstala la app, mientras sigue siendo rechazado si el correo es distinto o no se provee correo autenticado.
3. `fusionarEstadoContable()` preserva `licenseData` remota cuando el dispositivo local se limpió tras una actualización, y prioriza licencias perpetuas o de mayor vigencia.
4. `app.js` y `dbAdapter.js` respaldan `licenseData` al activar y la restauran automáticamente tras `triggerAutoSync()` y `forcePullFromRemote()`.
5. Toda la suite de pruebas (incluyendo `tests/syntax-integrity.test.js`) aprueba al 100%.
