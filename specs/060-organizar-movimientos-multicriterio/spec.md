# Spec 060: Ordenamiento Multicriterio de Movimientos (Fecha, Proveedor, Categoría, Cuenta y Monto)

## 1. Contexto y Objetivo
Extender la organización cronológica de movimientos (Spec 059) para permitir que el usuario organice el Libro de Movimientos (`view-transactions`), el Detalle de Cuenta (`view-account-detail`) y la exportación CSV por cualquiera de los cinco criterios solicitados:
1. **Fecha** (`date`): Más recientes primero (`desc`) o más antiguos primero (`asc`).
2. **Proveedor / Beneficiario** (`supplier`): Alfabético `A → Z` (`asc`) o `Z → A` (`desc`), enviando los movimientos sin proveedor al final.
3. **Categoría** (`category`): Alfabético `A → Z` (`asc`) o `Z → A` (`desc`).
4. **Cuenta** (`account`): Alfabético por nombre real de la cuenta `A → Z` (`asc`) o `Z → A` (`desc`).
5. **Monto** (`amount`): Numérico de mayor a menor (`desc`) o menor a mayor (`asc`).

En todos los criterios no temporales, cualquier empate (por ejemplo, múltiples compras en el mismo proveedor o categoría) desempata automáticamente por **fecha más reciente primero**, manteniendo cada grupo ordenado cronológicamente.

---

## 2. Requisitos Funcionales (Formato EARS)

- **RF-1 (Función pura multicriterio `Calculations.ordenarTransacciones`):**
  **CUANDO** se invoque `Calculations.ordenarTransacciones(transactions, criterio = "date", direccion = "desc", accounts = [])`, **EL SISTEMA DEBERÁ** retornar una nueva copia ordenada (sin mutar el array original) aplicando el criterio indicado (`"date"`, `"supplier"`, `"category"`, `"account"`, `"amount"`) y la dirección (`"desc"` o `"asc"`), con comparación alfabética insensible a mayúsculas y tildes (`es`, `sensitivity: "base"`), ubicando los valores de texto vacíos al final, y desempatando por fecha más reciente (`date desc`), `updatedAt` e `id`.

- **RF-2 (Integración en `filtrarTransacciones` y `obtenerMovimientosDeCuenta`):**
  **CUANDO** se invoque `Calculations.filtrarTransacciones(transactions, filtros)` especificando `sortBy` / `txSortBy`, `sortOrder` / `txSortOrder` y opcionalmente `accounts`, **EL SISTEMA DEBERÁ** aplicar `ordenarTransacciones()` con esos parámetros (conservando `"date"` y `"desc"` por defecto).
  **CUANDO** se invoque `Calculations.obtenerMovimientosDeCuenta(transactions, accountId, direccion = "desc", sortBy = "date", accounts = [])`, **EL SISTEMA DEBERÁ** ordenar los movimientos de la cuenta por el criterio y dirección indicados.

- **RF-3 (Selector multicriterio y cabeceras ordenables en Libro de Movimientos):**
  **CUANDO** el usuario abra la vista de Movimientos (`index.html`), **EL SISTEMA DEBERÁ** presentar:
  1. En `#tx-sort-order`, las 10 combinaciones de ordenamiento por **Fecha**, **Proveedor**, **Categoría**, **Cuenta** y **Monto** (ascendente y descendente).
  2. Cabeceras interactivas clickeables en la tabla (`#th-tx-sort-date`, `#th-tx-sort-supplier`, `#th-tx-sort-category`, `#th-tx-sort-account`, `#th-tx-sort-amount`) con atributo `data-sort-field` e indicadores visuales (`↓`, `↑`, `↕`) sincronizados con el estado activo (`state.filters.txSortBy` y `state.filters.txSortOrder`).

- **RF-4 (Selector multicriterio y cabeceras ordenables en Detalle de Cuenta y Exportación CSV):**
  **CUANDO** el usuario abra el Detalle de Cuenta (`renderAccountDetailView`), **EL SISTEMA DEBERÁ** permitir organizar por **Fecha**, **Proveedor**, **Categoría** y **Monto** desde `#account-detail-sort` o haciendo clic en las cabeceras de columna.
  **CUANDO** el usuario exporte a CSV (`#btn-export-csv`), **EL SISTEMA DEBERÁ** pasar `accounts: state.accounts` junto con `state.filters` a `filtrarTransacciones()` para preservar exactamente el ordenamiento activo (incluido el orden por nombre de Cuenta).

---

## 3. Criterios de Aceptación
- Ordenar por **Proveedor** (`asc`/`desc`), **Categoría** (`asc`/`desc`), **Cuenta** (`asc`/`desc`), **Monto** (`desc`/`asc`) y **Fecha** (`desc`/`asc`) funciona con precisión determinista e inmutable.
- Movimientos sin proveedor quedan al final de la tabla al ordenar por Proveedor.
- Hacer clic sobre una cabecera cambia a ese criterio (con su dirección natural: `desc` en Fecha/Monto, `asc` en Proveedor/Categoría/Cuenta) o invierte la dirección si ya estaba activa, sincronizando el selector `#tx-sort-order`.
- 100% de la suite de pruebas (incluida Spec 059 e integridad sintáctica) en verde.
