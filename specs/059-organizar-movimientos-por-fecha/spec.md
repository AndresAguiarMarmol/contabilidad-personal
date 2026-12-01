# Spec 059: Organización Cronológica de Movimientos por Fecha

## 1. Contexto y Objetivo
Actualmente los movimientos en el Libro de Movimientos (`view-transactions`) y en el resumen de Últimos Movimientos del Dashboard no garantizan orden cronológico estricto por fecha:
- `Calculations.filtrarTransacciones()` filtra sin ordenar por fecha.
- Al crear un movimiento con fecha retroactiva o al editar la fecha de un movimiento existente, el registro permanece en la posición de inserción (`unshift` o índice anterior) en lugar de ubicarse en su posición cronológica real.
- El usuario no dispone de un control directo para alternar el orden cronológico (más recientes primero vs. más antiguos primero).

---

## 2. Requisitos Funcionales (Formato EARS)

- **RF-1 (Función pura determinista de ordenamiento por fecha):**
  **CUANDO** se invoque `Calculations.ordenarTransaccionesPorFecha(transactions, direccion = "desc")`, **EL SISTEMA DEBERÁ** retornar una nueva lista ordenada sin mutar el array original, ordenando por `tx.date` en orden descendente (`"desc"`, más recientes primero) o ascendente (`"asc"`, más antiguos primero), manejando fechas ausentes o inválidas sin lanzar excepciones y desempatando movimientos con la misma fecha mediante `updatedAt` e `id`.

- **RF-2 (Ordenamiento garantizado en filtrado y exportación CSV):**
  **CUANDO** se invoque `Calculations.filtrarTransacciones(transactions, filtros)`, **EL SISTEMA DEBERÁ** aplicar el ordenamiento cronológico por fecha usando `filtros.sortOrder || filtros.txSortOrder || "desc"` antes de retornar el resultado, garantizando coherencia tanto en la tabla principal como en la exportación CSV.

- **RF-3 (Soporte bidireccional en Detalle de Cuenta):**
  **CUANDO** se invoque `Calculations.obtenerMovimientosDeCuenta(transactions, accountId, direccion = "desc")`, **EL SISTEMA DEBERÁ** ordenar los movimientos asociados a la cuenta usando `ordenarTransaccionesPorFecha()` respetando la dirección solicitada (`"desc"` o `"asc"`).

- **RF-4 (Controles interactivos de orden en UI):**
  **CUANDO** el usuario visualice el Libro de Movimientos (`view-transactions`) o el Detalle de Cuenta (`view-account-detail`), **EL SISTEMA DEBERÁ** ofrecer:
  1. Un selector explícito de orden cronológico (`#tx-sort-order` en Movimientos y `#account-detail-sort` en Detalle de Cuenta) con las opciones *"Fecha: Más recientes primero"* (`desc`) y *"Fecha: Más antiguos primero"* (`asc`).
  2. Una cabecera interactiva en la columna **Fecha** (`#th-tx-sort-date` y `#th-account-detail-sort-date`) con indicador direccional (`↓` / `↑`) que permita alternar el orden con un solo clic/toque.

- **RF-5 (Coherencia global al cargar, guardar, editar y en Dashboard):**
  **CUANDO** se cargue el estado desde `Storage`, se cree un nuevo movimiento (estándar o split), se edite la fecha de uno existente, se fusione estado en la nube (`fusionarEstadoContable`) o se rendericen los "Últimos Movimientos" del Dashboard, **EL SISTEMA DEBERÁ** mantener y presentar las transacciones organizadas cronológicamente por fecha.

---

## 3. Criterios de Aceptación
- Registrar una transacción con fecha pasada (ej. 15/11) estando ya registrados movimientos del 01/12 la ubica debajo de los del 01/12 en orden `"desc"` y arriba en orden `"asc"`.
- Cambiar entre `"desc"` y `"asc"` desde el selector o haciendo clic en la cabecera **Fecha** reordena inmediatamente la tabla y actualiza el indicador visual.
- 100% de la suite de pruebas del proyecto (incluyendo integridad sintáctica) en verde.
