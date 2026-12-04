# Spec 061: Corrección de Desfase de Fechas por Zona Horaria (Calendario Sin Desplazamiento UTC)

## 1. Contexto y Problema Reportado
En zonas horarias con desplazamiento negativo respecto a UTC (como Chile/Argentina `UTC-3`), los movimientos registrados con una fecha calendario determinada (por ejemplo, **SODIMAX por $8.750 con fecha `04 de diciembre`**) aparecían en el listado de movimientos con **un día menos (`03 de diciembre`)**.

### Causa Raíz Identificada
1. Al guardar un movimiento, `<input type="date">` entrega `"2026-12-04"`. El código hacía `new Date("2026-12-04").toISOString()`, que JavaScript interpreta como **medianoche UTC** (`"2026-12-04T00:00:00.000Z"`).
2. Al renderizar la fecha en `formatDate(isoStr)` (`assets/js/app.js`), se ejecutaba `new Date("2026-12-04T00:00:00.000Z").toLocaleDateString("es-ES", ...)` **sin `timeZone: "UTC"`**. En `UTC-3`, `00:00 UTC` del 4 de diciembre corresponde a las `21:00` del **3 de diciembre**, mostrando siempre el día anterior.
3. Adicionalmente, al prellenar el campo de fecha con "hoy" (`new Date().toISOString().slice(0, 10)`), después de las 21:00 hora local (`UTC-3`) saltaba al día siguiente en UTC.

---

## 2. Requisitos Funcionales (Formato EARS)

- **RF-1 (Formateo de fecha calendario inmune a zona horaria):**
  **CUANDO** se invoque `Calculations.formatearFechaCalendario(isoStr, locale = "es-ES")` (y `formatDate` en `app.js`) con cualquier representación ISO que inicie con `YYYY-MM-DD` (incluyendo registros históricos ya guardados como `"2026-12-04T00:00:00.000Z"`, cadenas simples `"2026-12-04"` o mediodía UTC `"2026-12-04T12:00:00.000Z"`), **EL SISTEMA DEBERÁ** extraer el año, mes y día calendario exactos y formatear con `timeZone: "UTC"`, garantizando que `"2026-12-04T00:00:00.000Z"` se muestre SIEMPRE como **04 dic 2026** sin importar la zona horaria del dispositivo.

- **RF-2 (Normalización segura a mediodía UTC al guardar movimientos):**
  **CUANDO** se invoque `Calculations.normalizarFechaContable(dateVal)` al registrar o editar movimientos (estándar o split) desde `<input type="date">`, **EL SISTEMA DEBERÁ** almacenar la fecha como `"YYYY-MM-DDT12:00:00.000Z"`, preservando intacto el prefijo calendario `YYYY-MM-DD` y evitando que ningún desplazamiento horario (`UTC-11` a `UTC+11`) cambie el día calendario.

- **RF-3 (Fecha local real para el valor por defecto "hoy"):**
  **CUANDO** se abra el modal de nuevo movimiento o se duplique un movimiento en `app.js`, **EL SISTEMA DEBERÁ** obtener la fecha de hoy mediante `Calculations.obtenerFechaLocalISO()` (usando los componentes locales `getFullYear()`, `getMonth() + 1`, `getDate()`), evitando saltos al día siguiente después de las 21:00 horas locales.

- **RF-4 (Coherencia de ordenamiento entre registros históricos `T00:00:00Z` y nuevos `T12:00:00Z`):**
  **CUANDO** `Calculations.ordenarTransaccionesPorFecha()` o `Calculations.ordenarTransacciones()` comparen dos movimientos del mismo día calendario (uno histórico en `T00:00:00.000Z` y uno nuevo en `T12:00:00.000Z`), **EL SISTEMA DEBERÁ** tratarlos como pertenecientes al mismo día calendario y desempatar determinísticamente por `updatedAt` e `id`.

---

## 3. Criterios de Aceptación
- El movimiento histórico `"2026-12-04T00:00:00.000Z"` (ej. SODIMAX $8.750) se formatea exactamente como `04 dic 2026` (nunca `03 dic 2026`) incluso bajo `TZ=America/Santiago` (`UTC-3`).
- `normalizarFechaContable("2026-12-04")` devuelve `"2026-12-04T12:00:00.000Z"`.
- `obtenerFechaLocalISO(new Date(2026, 11, 4, 22, 30, 0))` devuelve `"2026-12-04"` (no `"2026-12-05"`).
- Dos movimientos del `2026-12-04` (uno `T00:00:00.000Z` con `updatedAt` posterior y otro `T12:00:00.000Z` con `updatedAt` anterior) se ordenan por `updatedAt` sin que la diferencia artificial de hora UTC altere el orden.
- 100% de la suite de pruebas (incluida integridad sintáctica) en verde.
