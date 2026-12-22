# Spec 072 — Módulo de Conciliación Bancaria mediante Estado de Cuenta PDF Mensual

**Estado:** En desarrollo  
**Fecha:** 2026-12-21  
**Módulos afectados:** `assets/js/financeCalculations.js`, `index.html`, `assets/js/app.js`, `sw.js`, `memory.md`  
**Pruebas:** `tests/bank-reconciliation-pdf.test.js`, `tests/syntax-integrity.test.js`

---

## 1. Objetivo

Incorporar un módulo dedicado de **Conciliación Bancaria** que permita conciliar una cuenta específica (cuenta bancaria, billetera o tarjeta de crédito) tomando como insumo el **PDF del estado de cuenta bancario del mes**, comparando automáticamente sus cargos y abonos contra los movimientos registrados en la aplicación, detectando coincidencias exactas y por desfase bancario, y permitiendo importar en un clic los movimientos faltantes o corregir discrepancias.

---

## 2. Requisitos Funcionales (Formato EARS)

- **RF-072-1 (Parser de Estado de Cuenta Bancario PDF — `parsearEstadoCuentaBancario`):**  
  *Cuando* se entregue el texto extraído de un estado de cuenta bancario PDF (de 1 o múltiples páginas), *el sistema deberá* extraer:
  - Período mensual (`periodMonth` en formato `YYYY-MM`), `saldoInicial` y `saldoFinal` si figuran en el documento.
  - Lista estructurada de movimientos (`movimientosBanco`: `{ id, date, description, amount, type: "expense"|"income", balanceAfter }`), soportando fechas completas (`DD/MM/YYYY`, `YYYY-MM-DD`), fechas cortas (`DD/MM`, `04 DIC`), montos con separadores de miles/decimales y determinación automática de Cargo vs Abono mediante signo, aritmética del saldo corriente (`prevBalance ± amount === balanceAfter`) y palabras clave bancarias.
- **RF-072-2 (Motor de Conciliación 1 a 1 — `conciliarMovimientosBancarios`):**  
  *Cuando* el usuario concilie una cuenta y mes específico, *el sistema deberá* emparejar 1 a 1 los movimientos del banco contra los movimientos de la cuenta en la app (incluyendo ingresos, gastos, transferencias origen/destino y partidas split), clasificando los resultados en:
  - `conciliados` (coincidencia exacta o dentro de la ventana de tolerancia de días configurable, por defecto ±3 días).
  - `soloEnBanco` (movimientos presentes en el PDF bancario y ausentes en la app).
  - `soloEnApp` (movimientos registrados en la app para esa cuenta y mes que no figuran en el estado de cuenta).
  Calculando además el resumen de cuadratura (`porcentajeConciliacion`, totales de cargos/abonos, `diferenciaNeta`, `diferenciaSaldoFinal` y `estadoConciliacion`).
- **RF-072-3 (Exportación de Informe de Conciliación CSV — `exportarConciliacionCSV`):**  
  *Cuando* el usuario solicite exportar la conciliación, *el sistema deberá* generar un archivo CSV compatible con Excel (UTF-8) con el detalle completo de conciliados, faltantes en app y sobrantes en app.
- **RF-072-4 (Conciliación Integrada dentro de Cada Cuenta — Sin Módulo Separado):**  
  *El sistema deberá* exponer la conciliación **exclusivamente dentro de las opciones de cada cuenta** (botón **Conciliar PDF** `#btn-account-screen-reconcile` dentro de Detalles de Cuenta y botón rápido `.btn-card-reconcile-account` en cada tarjeta de Cuentas & Billeteras), sin añadir un módulo independiente en el menú lateral. La sub-vista `#view-reconciliation` operará contextualmente sobre la cuenta activa (manteniendo resaltado *Cuentas & Billeteras* en la navegación), incluirá el botón `#btn-back-to-account-detail` para regresar a los movimientos de esa cuenta, y permitirá cargar el PDF mensual (hasta 20 páginas con `reconstruirLineasDesdeItemsPdf` + fallback OCR o texto pegado), filtrar por pestañas, **importar en 1 clic** movimientos faltantes con inferencia de proveedor/categoría, editar/eliminar movimientos sobrantes y exportar el reporte CSV.

---

## 3. Criterios de Aceptación

1. `parsearEstadoCuentaBancario` extrae correctamente fechas completas y cortas (`DD/MM`), detecta `saldoInicial`/`saldoFinal` y distingue Cargos vs Abonos usando el saldo corriente incluso cuando el PDF no muestra signo negativo.
2. `conciliarMovimientosBancarios` concilia movimientos exactos, movimientos con desfase de 1–3 días (ej. compra de fin de semana contabilizada el lunes) y transferencias multidivisa/destino, dejando exactamente los faltantes en `soloEnBanco` y los no respaldados en `soloEnApp`.
3. `exportarConciliacionCSV` produce un CSV estructurado con las 3 categorías y el resumen.
4. `index.html` y `assets/js/app.js` NO exponen módulo separado en el sidebar (`data-nav-view="reconciliation"`), integran la conciliación dentro de las opciones de la cuenta (`#btn-account-screen-reconcile` y `.btn-card-reconcile-account`) con botón de retorno `#btn-back-to-account-detail`, carga de PDF multipágina, importación 1-clic y exportación CSV.
5. Toda la suite de pruebas (incluyendo `tests/syntax-integrity.test.js`) aprueba al 100%.
