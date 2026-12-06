# Spec 064 — Corrección de Persistencia de Licencia al Recargar y Reporte de Errores de Activación

**Estado:** En desarrollo  
**Fecha:** 2026-12-05  
**Módulos afectados:** `assets/js/license.js`, `assets/js/app.js`, `sw.js`, `memory.md`  
**Pruebas:** `tests/license-persistence-activation.test.js`, `tests/licensing-trial-halterofilia.test.js`, `tests/syntax-integrity.test.js`

---

## 1. Problema Detectado (Causa Raíz)

El usuario activó su licencia 3 veces consecutivas con tokens válidos y la aplicación seguía volviendo al modo Trial/Expirado tras recargar o reabrir:

1. **Pérdida de licencia al inicializar (`assets/js/app.js` -> `initLicensing()`):**
   - `initLicensing()` leía únicamente `Storage.getLicenseToken()` y lo enviaba bajo la propiedad `{ trialStartDate, token, deviceId }` a `LicenseManager.obtenerEstadoLicencia(...)`.
   - `LicenseManager.obtenerEstadoLicencia(params)` en `assets/js/license.js` evalúa exclusivamente `params.licensePayload`, ignorando `params.token` y sin re-validar el token persistido.
   - Al nunca leer `Storage.getLicensePayload()` ni re-validar `Storage.getLicenseToken()`, la activación solo vivía en memoria durante la sesión actual y desaparecía por completo al recargar la PWA.
2. **Errores de validación ocultos (`assets/js/app.js`):**
   - Los formularios `#form-settings-activate-license` y `#form-trial-lock-activate` consultaban `res.razon` en lugar de `res.error` (propiedad real devuelta por `validarTokenLicencia`) y usaban tipo de toast `"danger"` en vez de `"error"`.
3. **Estado de licencia incompleto tras activar:**
   - Al activar un token, se construía manualmente un objeto `licenseStatus` sin `label`, `isPerpetual`, `activo` ni `diasRestantes`, en lugar de derivarlo desde `LicenseManager.obtenerEstadoLicencia(...)`.
4. **Caracteres invisibles al pegar desde WhatsApp:**
   - `validarTokenLicencia()` eliminaba espacios en blanco (`\s+`), pero no caracteres Unicode de ancho cero (`\u200B-\u200F`, `\uFEFF`) frecuentemente inyectados al copiar mensajes desde WhatsApp móvil.

---

## 2. Requisitos Funcionales (Formato EARS)

- **RF-064-1 (Resolución y Auto-reparación al Arranque):**  
  *Cuando* la aplicación inicializa el sistema de licencias (`initLicensing()`), *el sistema deberá* leer tanto `Storage.getLicenseToken()` como `Storage.getLicensePayload()`, resolver y re-validar criptográficamente el token persistido contra el `deviceId` actual mediante `LicenseManager.resolverEstadoLicenciaPersistida(...)`, auto-reparar `Storage.saveLicensePayload(payload)` si el token es válido y mantener el estado `licenciado: true` tras cualquier recarga o reapertura.
- **RF-064-2 (Consistencia en `obtenerEstadoLicencia`):**  
  *Cuando* `LicenseManager.obtenerEstadoLicencia(params)` reciba un `licensePayload` válido (vitalicio `-1`, `>= 2500` días o `exp > now`, incluso si `exp` es string numérico), *el sistema deberá* verificar correspondencia de `deviceId` (si ambos están presentes) y retornar `{ activo: true, esTrial: false, licenciado: true, expirado: false, isPerpetual, diasRestantes, label, badgeClass }`.
- **RF-064-3 (Saneamiento de Tokens Pegados desde Mensajería):**  
  *Cuando* `LicenseManager.validarTokenLicencia(token, deviceId)` reciba un token con comillas, saltos de línea, espacios o caracteres invisibles Unicode (`\u200B-\u200F`, `\uFEFF`), *el sistema deberá* depurarlos antes de decodificar Base64 y verificar la firma SHA-256.
- **RF-064-4 (Reporte Preciso de Errores y Estado Post-Activación):**  
  *Cuando* el usuario envíe un token en Configuración (`#form-settings-activate-license`) o en el Modal de Bloqueo (`#form-trial-lock-activate`), *si* la validación falla, *el sistema deberá* mostrar `res.error || res.razon` (usando `showToast(..., "error")`); *si* es válido, *deberá* persistir tanto el token limpio como el payload, calcular `licenseStatus` con `LicenseManager.obtenerEstadoLicencia(...)` y mostrar el detalle de vigencia (`licenseStatus.label`) en Configuración.

---

## 3. Criterios de Aceptación

1. Activar un token (perpetuo o temporal) y simular recarga completa conserva `licenciado: true` y `expirado: false`, incluso si solo existe `finance_license_token` en `localStorage`.
2. Un token expirado o perteneciente a otro `deviceId` almacenado en `localStorage` no falsifica un estado licenciado y limpia el payload obsoleto.
3. Tokens pegados con caracteres invisibles de WhatsApp (`\u200B`, `\uFEFF`, saltos de línea) validan correctamente.
4. Todas las pruebas unitarias previas y nuevas (incluyendo `tests/licensing-trial-halterofilia.test.js` y `tests/syntax-integrity.test.js`) pasan al 100%.
