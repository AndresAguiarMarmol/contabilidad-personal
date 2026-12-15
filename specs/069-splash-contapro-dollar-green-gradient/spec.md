# Spec 069 — Pantalla de Presentación "ContaPro" con Degradado de Verdes Dólar Americano

**Estado:** En desarrollo  
**Fecha:** 2026-12-14  
**Módulos afectados:** `index.html`, `tests/hide-plan-codes-splash-contapro.test.js`, `sw.js`, `memory.md`  
**Pruebas:** `tests/splash-contapro-dollar-green-gradient.test.js`, `tests/hide-plan-codes-splash-contapro.test.js`, `tests/syntax-integrity.test.js`

---

## 1. Objetivo

Evolucionar los colores del título **"ContaPro"** y la barra decorativa en la pantalla de presentación (`#app-splash-screen` en `index.html`, originalmente tricolor en Spec 055) hacia un **degradado continuo de verdes que se inicia en el verde característico del dólar americano (`#85BB65`)**, reforzando una identidad visual financiera y universal coherente con la app.

---

## 2. Requisitos Funcionales (Formato EARS)

- **RF-069-1 (Degradado Continuo de Verdes desde Verde Dólar Americano):**  
  *Cuando* se despliegue `#app-splash-screen`, *el título* **"ContaPro"** (`#splash-brand-title`) *deberá* renderizarse como una palabra continua con un `linear-gradient` horizontal de verdes que inicie exactamente en verde dólar americano (`#85BB65`) y transite hacia tonos esmeralda (`#4ADE80` → `#10B981` → `#059669`), usando `background-clip: text` y `-webkit-background-clip: text` con relleno transparente compatible con Safari iOS y Chromium.
- **RF-069-2 (Coherencia de la Barra Decorativa):**  
  *La barra decorativa* ubicada debajo del título **"ContaPro"** *deberá* sustituir los bloques tricolor (amarillo/azul/rojo) por el mismo degradado continuo de verdes iniciado en `#85BB65`.
- **RF-069-3 (Preservación del Ciclo de Vida del Splash):**  
  *El sistema deberá* mantener intactos `#app-splash-screen`, sus clases de pantalla completa (`fixed inset-0 z-[9999] bg-slate-950`) y su desvanecimiento defensivo mediante `dismissSplashScreen()`.

---

## 3. Criterios de Aceptación

1. `#app-splash-screen` contiene el texto continuo `ContaPro` con degradado `linear-gradient` iniciado en `#85BB65` y soporte `-webkit-background-clip: text`.
2. Se eliminan los colores tricolor previos (`#FACC15`, `#2563EB`, `#DC2626`) del bloque `#app-splash-screen`.
3. La barra decorativa inferior utiliza el mismo degradado de verdes.
4. Toda la suite de pruebas (incluyendo `tests/hide-plan-codes-splash-contapro.test.js` actualizado y `tests/syntax-integrity.test.js`) aprueba al 100%.
