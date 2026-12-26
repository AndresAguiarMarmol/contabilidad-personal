# Spec 075 — Blindaje de Actualización PWA en iOS/iPhone y Auto-Reparación de Contenedor de Movimientos

**Estado:** Implementado  
**Fecha:** 2026-12-26  
**Módulos afectados:** `sw.js`, `index.html`, `assets/js/app.js`, `firebase.json`, `memory.md`  
**Pruebas:** `tests/ios-pwa-cache-busting-auto-update.test.js`, `tests/syntax-integrity.test.js`

---

## 1. Problema Detectado

Al actualizar la interfaz de movimientos (Spec 074), en PC los cambios se reflejaron de inmediato, pero en **iPhone (iOS Safari / PWA en Pantalla de Inicio)** continuaban apareciendo los movimientos en el formato antiguo debido a tres factores combinados del ciclo de caché de WebKit en iOS:
1. `sw.js` ejecutaba `cache.addAll()` y `fetch(e.request)` con el modo de caché HTTP por defecto, por lo que iOS Safari devolvía copias obsoletas de `index.html` y `assets/js/app.js` desde su caché HTTP de disco.
2. Las etiquetas `<script>` y `<link>` en `index.html` no llevaban parámetro de versión (`?v=...`) para invalidar la caché HTTP de Safari.
3. El registro del Service Worker en `index.html` no usaba `{ updateViaCache: 'none' }`, no verificaba actualizaciones al volver a primer plano (`visibilitychange`) ni recargaba automáticamente al activarse un nuevo controlador (`controllerchange`).

---

## 2. Requisitos Funcionales (Formato EARS)

- **RF-075-1 (Service Worker Inmune a Caché HTTP Obsoleta en iOS — `sw.js`):**  
  *Cuando* se instale o intercepte una solicitud GET del mismo origen, *el Service Worker deberá* solicitar los activos con `cache: "reload"` en instalación y `cache: "no-cache"` en red, ejecutar `self.clients.claim()` dentro de `e.waitUntil()` al activar, y usar `ignoreSearch: true` como respaldo offline en `caches.match()`.
- **RF-075-2 (Cache-Busting y Auto-Actualización PWA — `index.html`):**  
  *El sistema deberá* versionar los recursos JS/CSS en `index.html` con parámetro `?v=63` (sincronizado con `CACHE_NAME`), registrar `./sw.js` con `{ updateViaCache: "none" }`, disparar `reg.update()` al recuperar visibilidad (`visibilitychange`) y recargar una sola vez de forma segura al dispararse `controllerchange`.
- **RF-075-3 (Auto-Reparación Defensiva en `renderTransactions` — `assets/js/app.js`):**  
  *Si* una sesión transitoria en móvil carga el nuevo `app.js` sobre un `index.html` previo cuyo `#transactions-table-body` aún sea `<TBODY>`, *el sistema deberá* reemplazar automáticamente la antigua `<table>` por el contenedor unificado `<div>` con barra ordenable antes de renderizar el Formato Anexo.
- **RF-075-4 (Cabeceras de No-Caché para Hosting — `firebase.json`):**  
  *El archivo* `firebase.json` *deberá* configurar `Cache-Control: no-cache, no-store, must-revalidate` para `sw.js`, `index.html` y `assets/js/**`.

---

## 3. Criterios de Aceptación

1. `sw.js` usa `cache: "reload"` / `cache: "no-cache"`, `ignoreSearch: true` y `self.clients.claim()` dentro de `e.waitUntil()`.
2. `index.html` versiona `app.js` y `financeCalculations.js` con `?v=`, registra el SW con `updateViaCache: 'none'`, escucha `controllerchange` y `visibilitychange`.
3. `app.js` incluye auto-reparación `ensureUnifiedTransactionsContainer()` en `renderTransactions()`.
4. Toda la suite de pruebas (incluyendo `tests/syntax-integrity.test.js`) aprueba al 100%.
