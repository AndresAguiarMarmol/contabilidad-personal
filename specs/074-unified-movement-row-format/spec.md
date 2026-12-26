# Spec 074 — Formato Unificado de Movimientos (Estilo Tarjeta de 3 Líneas) en Dashboard y Todas las Vistas

**Estado:** Implementado  
**Fecha:** 2026-12-26  
**Módulos afectados:** `assets/js/financeCalculations.js`, `index.html`, `assets/js/app.js`, `tests/transactions-supplier-column.test.js`, `sw.js`, `memory.md`  
**Pruebas:** `tests/unified-movement-row-format.test.js`, `tests/transactions-supplier-column.test.js`, `tests/syntax-integrity.test.js`

---

## 1. Objetivo

Estandarizar la representación visual de cada movimiento financiero en **toda la aplicación** siguiendo exactamente el **Formato Anexo** solicitado por el usuario (tipografía, pesos, colores, icono circular y posición de cada dato en línea):
- **Izquierda:** Icono circular colorido (`44×44px`) con ícono blanco según categoría/tipo y opcional insignia verde de verificación en la esquina inferior derecha.
- **Línea 1 (principal, bold `15px–16px`):** Categoría / Cuenta Contable a la izquierda | Monto formateado y coloreado (verde para ingresos, rojo con signo negativo para gastos, azul para transferencias) a la derecha.
- **Línea 2 (secundaria, muted `13px`):** Cuenta financiera a la izquierda (truncada con puntos suspensivos si excede el ancho) | Fecha en formato natural legible (`"21 de diciembre"`, `"27 de noviembre"`) alineada a la derecha.
- **Línea 3 (terciaria, muted `13px`):** Proveedor / Beneficiario (y/o concepto descriptivo) a la izquierda | Acciones rápidas discretas (comprobante PDF, editar, eliminar o registrar en conciliación) a la derecha cuando aplique.

Este formato único se aplica consistentemente en:
1. **Dashboard — Últimos Movimientos** (`#dash-recent-transactions`)
2. **Libro de Movimientos** (`#view-transactions`)
3. **Detalles de Cuenta** (`#view-account-detail`)
4. **Conciliación Bancaria** (`#view-reconciliation`)

---

## 2. Requisitos Funcionales (Formato EARS)

- **RF-074-1 (Formato Natural de Fecha sin Desfase Horario — `formatearFechaNaturalMovimiento`):**  
  *Cuando* se formatee la fecha de un movimiento, *el sistema deberá* extraer directamente el día calendario (`YYYY-MM-DD`, inmune a zona horaria UTC) y presentarla en español natural como `"21 de diciembre"` o `"27 de noviembre"` cuando pertenezca al año en curso (y con año explícito `"27 de noviembre de 2025"` cuando corresponda a un año distinto).
- **RF-074-2 (Resolución Visual de Movimiento — `resolverEstiloVisualMovimiento`):**  
  *Cuando* se prepare un movimiento para renderizado, *el sistema deberá* determinar de forma determinista el icono Lucide, color circular de categoría/tipo, título principal (Categoría / Cuenta Contable o Transferencia), subtítulo de cuenta financiera y línea de proveedor/detalle, garantizando coherencia entre ingresos, gastos, transferencias y movimientos Split.
- **RF-074-3 (Componente Unificado en Todas las Vistas de Movimientos — `renderUnifiedMovementRowHtml`):**  
  *El sistema deberá* utilizar `renderUnifiedMovementRowHtml()` (con la clase `.unified-movement-row`) en el Dashboard (`renderDashboard`), Libro de Movimientos (`renderTransactions`), Detalles de Cuenta (`renderAccountDetailView`) y Conciliación Bancaria (`renderReconciliationView`), preservando íntegramente el ordenamiento multicriterio (Spec 060), filtros, búsqueda por proveedor, menú contextual (Spec 049), visor PDF (Spec 057), desglose de partidas Split y edición/eliminación.

---

## 3. Criterios de Aceptación

1. `Calculations.formatearFechaNaturalMovimiento("2026-12-21T00:00:00.000Z", "es-ES", 2026)` devuelve `"21 de diciembre"` sin desfase de día; para un año distinto (`2025`) incluye el año (`"21 de diciembre de 2025"`).
2. `Calculations.resolverEstiloVisualMovimiento` asigna colores/iconos semánticos, coloca Categoría en `primaryTitle`, Cuenta en `accountLine` y Proveedor/Concepto en `detailLine`.
3. Las 4 vistas donde se muestran movimientos (`renderDashboard`, `renderTransactions`, `renderAccountDetailView`, `renderReconciliationView`) utilizan el formato unificado `renderUnifiedMovementRowHtml` con jerarquía tipográfica `text-[15px]`/`text-[13px]` y alineación en 3 líneas.
4. Toda la suite de pruebas (incluyendo `tests/syntax-integrity.test.js`) aprueba al 100%.
