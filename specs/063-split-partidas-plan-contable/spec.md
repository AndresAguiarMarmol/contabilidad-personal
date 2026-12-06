# Spec 063: Partidas de Movimientos Split Basadas en Cuentas Válidas del Plan Contable

## 1. Contexto y Problema Reportado
Al activar la opción **Dividir movimiento (Split)** en el formulario de Nuevo Movimiento, la sección **"Partidas del Movimiento (mínimo 2)"** mostraba como primer campo un cuadro de texto libre con el placeholder `"Concepto (ej. Aspiradora, TV...)"` y preseleccionaba por defecto una cuenta bancaria en el selector de destino, en lugar de permitir elegir directamente una **cuenta válida del Plan Contable** para cada partida.

---

## 2. Requisitos Funcionales (Formato EARS)

- **RF-1 (Selector de Cuenta del Plan Contable como campo principal de cada partida Split):**
  **CUANDO** el usuario active el modo Split en `openTransactionModal` (`renderSplitLines`), **EL SISTEMA DEBERÁ** omitir el campo de texto libre `"Concepto (ej. Aspiradora, TV...)"` y presentar directamente el selector de **Cuenta del Plan Contable** (`.split-select-target` con ancho principal `flex-1`), seguido del campo de **Monto** (`.split-input-amount`) y el botón de eliminar partida.

- **RF-2 (Catálogo contable priorizado, limpio y sensible al tipo de movimiento):**
  **CUANDO** se generen las opciones del selector de cada partida (`getSplitTargetOptionsHtml`), **EL SISTEMA DEBERÁ**:
  1. Mostrar en primer lugar las **cuentas válidas del Plan Contable** (incluyendo subcuentas personalizadas marcadas con `↳`, sin códigos numéricos en pantalla conforme a Spec 055 y traducidas según idioma activo conforme a Spec 062):
     - Para **Gastos (`expense`)**: Cuentas de Gastos (Clase 5) primero y Bienes / Activos Fijos (Clase 1.3) después.
     - Para **Ingresos (`income`)**: Cuentas de Ingresos (Clase 4).
  2. Mantener las **Cuentas Financieras / Tesorería** como grupo secundario opcional al final para preservar compatibilidad con movimientos mixtos hacia activos (Spec 004).

- **RF-3 (Valor inicial por defecto en cuenta del Plan Contable):**
  **CUANDO** el usuario active Split (`toggleSplit`) o pulse **"+ Añadir partida"** (`#btn-add-split-line`), **EL SISTEMA DEBERÁ** inicializar el destino de cada nueva partida con una cuenta válida del Plan Contable (`plan:...`) correspondiente al tipo de movimiento activo, y refrescar el listado si se cambia entre Gasto e Ingreso.

- **RF-4 (Resolución automática de descripción y validación contable de partidas):**
  **CUANDO** se guarde un movimiento Split (`parsedSplitLines`), **EL SISTEMA DEBERÁ** asignar el nombre de la cuenta contable seleccionada como `category`, su código interno como `categoryCode`, y usar el nombre de la cuenta como `description` de la partida (evitando redundancias visuales en el desglose del Libro de Movimientos).
  **CUANDO** `Calculations.validarMovimientoSplit(tx, accounts)` valide las partidas, **EL SISTEMA DEBERÁ** exigir que cada partida tenga asignada una cuenta válida del Plan Contable (`category` o `categoryCode`) o una cuenta financiera destino (`targetAccountId`).

---

## 3. Criterios de Aceptación
- El código de `app.js` no contiene el placeholder `"Concepto (ej. Aspiradora, TV...)"` en `renderSplitLines`.
- Al abrir Split en un gasto o ingreso, cada fila presenta un selector con cuentas válidas del Plan de Cuentas (incluyendo subcuentas personalizadas) y el campo de monto.
- `validarMovimientoSplit` rechaza partidas que carezcan de cuenta contable y de cuenta destino.
- 100% de la suite de pruebas (incluyendo `tests/split-transactions.test.js` e integridad sintáctica) en verde.
