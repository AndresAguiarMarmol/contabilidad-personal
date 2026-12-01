# Spec 058: Corrección de Desaparición de Cuentas Recién Creadas en Plan de Cuentas (Lápidas Remotas en Sincronización)

## 1. Contexto y Problema Reportado
Al crear una subcuenta o cuenta en el Plan de Cuentas con un código contable que fue utilizado y eliminado en el pasado (por ejemplo, `5.06.01.01 - Regalos`), la cuenta aparece inicialmente en pantalla con notificación de éxito, pero desaparece automáticamente a los pocos segundos.

### Causa Raíz Identificada
1. **Envenenamiento de código reutilizable en `deletedPlanAccounts`:** Al eliminar una cuenta del Plan de Cuentas (`assets/js/app.js`), la aplicación registraba tanto su `id` único (`PLAN-...`) como su código contable reutilizable (`target.code`, ej. `"5.06.01.01"`) en `deletedPlanAccounts`, y sincronizaba esa lista a Cloud Firestore.
2. **Unión ciega de lápidas durante la sincronización bidireccional:** Cuando el usuario vuelve a crear una cuenta bajo el mismo padre, `generarSiguienteCodigoSubcuenta()` vuelve a sugerir `"5.06.01.01"`. Aunque `openPlanAccountModal` remueve `"5.06.01.01"` de `state.deletedPlanAccounts` localmente, inmediatamente después dispara `triggerAutoSync()` → `DbAdapter.syncBidirectional()` → `Calculations.fusionarEstadoContable(localState, remoteState)`.
3. En `fusionarEstadoContable()`, se hacía una unión incondicional `new Set([...localDeletedPlan, ...remoteDeletedPlan])`, resucitando la lápida antigua `"5.06.01.01"` desde Firestore y descartando la cuenta recién creada en `localPlan`, sobrescribiendo finalmente el estado local y borrando `"Regalos"` de la vista.

---

## 2. Requisitos Funcionales (Formato EARS)

- **RF-1 (Preservación de cuenta recreada frente a lápida remota de código):**
  **CUANDO** `Calculations.fusionarEstadoContable(localState, remoteState)` fusione una cuenta del Plan de Cuentas viva en uno de los lados (ausente de la lista de eliminados de su propio lado) cuyo `id` único NO figure en la lista de eliminados del otro lado, pero cuyo `code` SÍ figure como lápida heredada en el otro lado, **Y** la cuenta posea `createdAt` o un timestamp (`updatedAt`/`createdAt`) estrictamente posterior al `updatedAt` del workspace del otro lado, **EL SISTEMA DEBERÁ** conservar la cuenta activa en `mergedState.planAccounts` y purgar `p.code` de `mergedState.deletedPlanAccounts` para sanear permanentemente la nube.

- **RF-2 (Respeto estricto de eliminaciones legítimas por ID — Compatibilidad Spec 016 y Spec 051):**
  **CUANDO** una cuenta del Plan de Cuentas tenga su `id` exacto registrado en `deletedPlanAccounts` (local o remoto), o sea una cuenta antigua sin `createdAt` ni timestamp posterior al workspace que la eliminó, **EL SISTEMA DEBERÁ** continuar descartándola en la fusión e impedir su resurrección.

- **RF-3 (No envenenar códigos contables reutilizables al eliminar cuentas personalizadas):**
  **CUANDO** el usuario elimine una cuenta o subcuenta personalizada del Plan de Cuentas que posea un identificador único (`target.id`), **EL SISTEMA DEBERÁ** registrar únicamente su identificador único (`target.id`) en `state.deletedPlanAccounts` (sin bloquear el código contable reutilizable `target.code` para futuras creaciones). Solo si una cuenta carece de `id` se usará `target.code` como respaldo.

- **RF-4 (Estampado de `createdAt` y `updatedAt` en nuevas cuentas del Plan):**
  **CUANDO** el usuario cree una nueva cuenta o subcuenta en `openPlanAccountModal`, **EL SISTEMA DEBERÁ** registrar los timestamps ISO `createdAt` y `updatedAt` en el objeto persistido en `state.planAccounts`, además de limpiar `codeVal` de `state.deletedPlanAccounts`.

- **RF-5 (Autogeneración de código de respaldo para cuentas principales con campo oculto):**
  **CUANDO** el usuario cree una cuenta principal (sin cuenta padre seleccionada) en el modal donde `#plan-input-code` está oculto por Spec 055, **EL SISTEMA DEBERÁ** generar automáticamente un código contable correlativo válido para la clase seleccionada si el campo está vacío, evitando bloqueos silenciosos de validación HTML5.

---

## 3. Criterios de Aceptación y Pruebas
- Crear `5.06.01.01 - Regalos` cuando Firestore todavía contiene `deletedPlanAccounts: ["5.06.01.01", "PLAN-OLD-1"]` y `updatedAt` anterior: tras `fusionarEstadoContable()`, la cuenta `"Regalos"` permanece en `mergedState.planAccounts` y `"5.06.01.01"` queda purgada de `mergedState.deletedPlanAccounts`.
- Crear `5.06.01.01 - Regalos` incluso con un ligero desfase de reloj del dispositivo móvil (`createdAt` presente y `id` nuevo no presente en `remote.deletedPlanAccounts`): la cuenta sobrevive y purga la lápida obsoleta de código.
- Eliminar posteriormente `"Regalos"` por su nuevo `id`: se propaga la eliminación al otro dispositivo sin volver a bloquear el código `"5.06.01.01"`.
- Las pruebas preexistentes de Spec 016 (`tests/sync-merge.test.js`) y Spec 051 (`tests/plan-accounts-sync-lww.test.js`) y el 100% de la suite total deben mantenerse en verde.
