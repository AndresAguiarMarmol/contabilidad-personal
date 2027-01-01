# memory.md — Memoria del proyecto

Registro de todo lo que debe preservarse entre sesiones de trabajo: arquitectura de datos, decisiones técnicas tomadas e historial de cambios.
**Los agentes deben leer este archivo antes de empezar y actualizarlo al terminar cada tarea** (ver `AGENTS.md`).

---

## 1. Estructura de datos y persistencia

### A. Persistencia en `localStorage` (Modo Offline / Local por defecto)
- **Aislamiento Multi-Usuario por UID (Spec 024):** Todas las claves de almacenamiento contable privado se particionan y prefijan dinámicamente con el UID del usuario autenticado (`finance_${uid}_accounts_data`, `finance_${uid}_transactions_data`, `finance_${uid}_budgets_data`, `finance_${uid}_goals_data`, `finance_${uid}_plan_accounts_data`, `finance_${uid}_currencies_data`, `finance_${uid}_deleted_*`) mediante la función pura `Calculations.obtenerClaveStorage(claveBase, uid)` y `Storage.resolveKey()`. Esto garantiza confidencialidad y aislamiento total entre diferentes usuarios (ej. esposos/familiares) que compartan el mismo dispositivo o navegador. Al cerrar sesión o conmutar de usuario, el puntero activo se restablece y se purgan las memorias para evitar cualquier lectura o fusión cruzada.
- **Estado Inicial Limpio (Spec 022):** Todas las semillas de prueba (`INITIAL_ACCOUNTS`, `INITIAL_TRANSACTIONS`, `INITIAL_BUDGETS`, `INITIAL_GOALS`) quedan vacías `[]` por defecto. `Storage` y `Calculations.purgarDatosDemoLocales` descartan automáticamente registros demo históricos (`ACC-001`..`005`, `TX-2026-001`..`012`, etc.) al cargar datos locales para garantizar un inicio 100% limpio para usuarios reales. Se preserva intacto el catálogo contable base (Plan de Cuentas chileno, Clases 1 a 5 con balance $0) y las monedas referenciales (`CLP`, `USD`, `EUR`, `ARS`).
- **Clave:** `finance_accounts_data` (o `finance_${uid}_accounts_data`)
  - Array de objetos `Account`: `id`, `name`, `type` (`"bank"` | `"cash"` | `"wallet"` | `"savings"` | `"credit_card"`), `initialBalance`, `currentBalance`, `currency`, `color`, `icon`, `cutoffDay` (entero opcional `1..31` para fecha de corte mensual en tarjetas de crédito, Spec 077), `isExcludedFromTotal`, `updatedAt` (timestamp ISO de última modificación, Spec 035).
- **Clave:** `finance_transactions_data`
  - Array de objetos `Transaction`: `id`, `date`, `type` (`"income"` | `"expense"` | `"transfer"`), `accountId`, `toAccountId`, `category`, `categoryCode` (código contable del plan, ej. `5.2.01`), `amount`, `description`, `supplier` (nombre del proveedor/comercio o beneficiario, Spec 033), `invoicePdf` (Data URL en base64 del comprobante/factura en formato PDF, Spec 033), `invoiceName` (nombre del archivo PDF, Spec 033), `paymentMethod`, `isRecurring`, `isSplit` (booleano opcional), `splitLines` (array de partidas: `{ id, description, amount, category, categoryCode, targetAccountId }`), `updatedAt` (Spec 035).
- **Clave:** `finance_budgets_data`
  - Array de objetos `Budget`: `id`, `category`, `limitAmount`, `spentAmount`, `month`.
- **Clave:** `finance_goals_data`
  - Array de objetos `SavingsGoal`: `id`, `title`, `targetAmount`, `currentAmount`, `deadlineDate`, `color`.
- **Clave:** `finance_plan_accounts_data`
  - Array de objetos `AccountPlanItem` personalizados: `id`, `code`, `name`, `parentCode` (código de la cuenta base padre para subcuentas), `isSubaccount` (booleano), `classNumber` (1..5), `classType`, `groupName`, `nature` ("debit" | "credit"), `balance`, `periodMovement`, `isSystem`, `updatedAt` (timestamp ISO de última modificación, Spec 051). Sincronización bidireccional determinista mediante Last-Write-Wins (LWW) en `fusionarEstadoContable` garantizando correspondencia y coherencia exacta de nombres y atributos entre PC y teléfonos móviles.
- **Claves de Lápidas (Tombstones - Spec 016, Spec 017 & Spec 025):**
  - `finance_deleted_accounts_data`: Array de IDs de cuentas financieras eliminadas (`deletedAccounts`).
  - `finance_deleted_plan_accounts_data`: Array de códigos e IDs de subcuentas eliminadas.
  - `finance_deleted_budgets_data`: Array de IDs de presupuestos eliminados.
  - `finance_deleted_goals_data`: Array de IDs de metas eliminadas.
  - `finance_deleted_transactions_data`: Array de IDs de transacciones eliminadas (`deletedTransactions`).
- **Clave:** `finance_currencies_data` (Spec 018 & Spec 042)
  - Array de objetos `CurrencyItem`: `code` (código ISO 3-5 caracteres en mayúsculas), `name`, `symbol`, `rateToCLP` (número positivo indicando valor de 1 unidad en CLP), `isBase` (booleano, `true` solo para `CLP`), `updatedAt` (ISO timestamp). Monedas iniciales: `CLP` (base 1.0), `USD`, `EUR`, `ARS`, `VEB`, `BTC`. Sincronización multi-dispositivo determinista mediante Last-Write-Wins (LWW) en `fusionarEstadoContable` garantizando coherencia matemática del Patrimonio Neto entre PC y teléfonos móviles.
- **Clave:** `finance_suppliers_data` (Spec 039 & Spec 041)
  - Array de objetos `Supplier`: `id` (`"SUP-..."`), `name`, `category`, `categoryCode`, `paymentMethod`, `notes`, `createdAt`, `updatedAt`. Directorio maestro para autocompletado y sugerencia inteligente de categorías en movimientos. Deduplicación canónica estricta (sin duplicados por tildes, mayúsculas, signos o sufijos legales tipo S.A./SpA) mediante `Calculations.canonicalizarNombreProveedor` y `Calculations.deduplicarProveedores`.
- **Clave:** `finance_deleted_suppliers_data` (Spec 039 & Spec 041)
  - Array de IDs de proveedores eliminados (`deletedSuppliers`) para evitar su resurrección en la sincronización en la nube.
- **Clave:** `finance_theme`
  - Valores: `"dark"` | `"light"`. Gestiona el modo de color persistido en `<html>`.
- **Clave:** `finance_language` (Spec 062)
  - Valores: `"es"` (Español Neutro Internacional) | `"en"` (English). Gestiona el idioma de interfaz y traducción de cuentas base del sistema.
- **Clave:** `finance_auth_session` (Spec 021)
  - Objeto de sesión de Firebase Authentication: `uid`, `email`, `idToken`, `refreshToken`, `expiresAt` (timestamp ms), `emailVerified` (booleano, Spec 040).
- **Clave:** `finance_device_id` (Spec 053)
  - Identificador persistente y único de hardware/navegador (`dev_<uuid_o_random>`) para el licenciamiento personal.
- **Clave:** `finance_trial_start_date` (Spec 053)
  - Marca de tiempo numérica (`ms`) registrada en el primer inicio de la app para el cómputo de los 7 días de prueba gratuita.
- **Clave:** `finance_license_token` (Spec 053)
  - Token Base64 de activación offline generado y emitido por "Halterofilia Pro - Administrador de Licencias".
- **Clave:** `finance_license_payload` (Spec 053)
  - Objeto con metadatos validados de la licencia activa: `deviceId`, `email`, `exp`, `timestamp`.
- **Clave:** `finance_biometric_credential` (Spec 040)
  - Credencial local para Reconocimiento Facial y autenticación biométrica (`enabled`, `userEmail`, `userUid`, `credentialId`, `registeredAt`). Permite inicio de sesión rápido mediante Face ID (WebAuthn / sensor de plataforma) o escáner facial con cámara frontal.
- **Clave:** `finance_remote_db_config`
  - Objeto con `provider` (`"firebase"` | `"supabase"` | `"none"`), `projectId`, `apiKey`, `authDomain`, `storageBucket`, `url`, `anonKey`.

### B. Base de Datos Real en la Nube (Supabase PostgreSQL)
- **Script SQL:** `schema.sql` (tablas: `accounts`, `categories`, `transactions`, `budgets`, `savings_goals`).
- **Adaptador:** `assets/js/dbAdapter.js` universal compatible con navegador y pruebas.

### C. Base de Datos en la Nube y Alojamiento con Firebase (Cloud Firestore & Hosting)
- **Proyecto:** `mi-propia-contabilidad`
- **Servicios:** Cloud Firestore (colecciones: `workspaces`, `accounts`, `transactions`, `budgets`, `goals`, `planAccounts`, `backups`) y Firebase Hosting (`mi-propia-contabilidad.web.app`).
- **Sincronización Multi-Dispositivo (Spec 015):** Persistencia y consolidación en el documento `workspaces/main` con fusión bidireccional determinista de transacciones, recálculo atómico de balances contables y auto-sync en segundo plano al arrancar, mutar datos y cambiar de visibilidad/foco en móviles y PC.
- **Reglas de Seguridad:** `firestore.rules` (`rules_version = '2'`) configuradas para permitir operaciones de lectura y escritura directas para las colecciones del proyecto y endpoints REST (`workspaces`, `accounts`, `transactions`, `budgets`, `goals`, `planAccounts`, `backups`) en modo personal/desarrollo mediante Web API Key, verificadas y compiladas sin errores mediante dry-run de Firebase CLI.
- **Adaptador:** `assets/js/dbAdapter.js` REST API con serialización pura `toFirestoreFields`/`fromFirestoreFields`, prueba de conexión, sincronización bidireccional y almacenamiento de respaldos completos en Firestore.

---

## 2. Decisiones vigentes

- **Corrección de Conciliación Bancaria PDF y Soporte Integral BancoEstado (Spec 080):**
  - **Contrato Unificado en `parsearEstadoCuentaBancario()` (`assets/js/financeCalculations.js`):** Ahora devuelve de forma coherente `movimientosBanco` junto a su alias `movimientos`, `periodMonth` junto a `periodoDetectado` y `bancoDetectado` (reconociendo BancoEstado/CuentaRUT y principales bancos chilenos e internacionales), ignorando fechas de `"Fecha de Emisión/Impresión"` al identificar el mes de la cartola.
  - **Parser Robusto para Cartolas BancoEstado:** Soporta fechas `DD/Dic`, `DD/MM/YY`, `DD-MM-YY`, `DD-Dic-26`, `N° Operación` antes o después de la fecha, columnas vacías con guion `-`, filas envueltas en 2 líneas, agrupación estricta de columnas derechas sin texto alfabético intermedio (evitando confundir números de operación con montos) y post-pasada por saldo corriente para cartolas ascendentes y descendentes.
  - **Integración Corregida en `assets/js/app.js`:** `procesarTextoEstadoCuenta()` lee `movimientosBanco || movimientos` y sincroniza `periodMonth || periodoDetectado`; `renderReconciliationView()` invoca `Calculations.conciliarMovimientosBancarios({ account, month, bankMovements, appTransactions, saldoFinalBanco, toleranceDays })` con la firma de objeto correcta y desempaqueta `txRef` para renderizado y edición exacta de filas conciliadas y sobrantes.
  - Suite TDD Red-Green en `tests/fix-bank-reconciliation-bancoestado-pdf.test.js` (4/4 aprobadas; **393/393 pruebas totales en verde**, incluida integridad sintáctica).

- **Blindaje Anti-Desaparición de Movimientos ante Cuota `localStorage` y Race Condition en Auto-Sync (Spec 079):**
  - **Compactación Segura de Comprobantes PDF (`Calculations.compactarTransaccionesParaStorage` en `assets/js/financeCalculations.js`):** Cuando el peso serializado de transacciones supera el límite de `localStorage` (~5 MB por acumulación de `invoicePdf` en base64), poda progresivamente solo el campo `invoicePdf` de los movimientos más antiguos primero sin eliminar jamás ningún registro de transacción.
  - **Persistencia Resiliente ante `QuotaExceededError` (`Storage.saveTransactions` en `assets/js/storage.js`):** Eliminado el `catch (e) {}` silencioso que dejaba `localStorage` sin el movimiento nuevo mientras se mostraba en memoria; ahora reintenta automáticamente con compactación progresiva de PDFs viejos hasta persistir el 100% de las transacciones y devuelve booleano de éxito.
  - **Lectura Post-Fetch en Sincronización Bidireccional (`DbAdapter.syncBidirectional` en `assets/js/dbAdapter.js`):** Relee el estado local fresco (`readFreshLocalState()`) **después** de que responde `await this.fetchRemoteWorkspace(config)`, evitando que una sincronización en vuelo sobreescriba con una fotografía previa un movimiento recién guardado.
  - **Guardia de Estado en Memoria (`triggerAutoSync` en `assets/js/app.js`):** Antes de reemplazar `state.transactions` con `res.mergedState.transactions`, preserva cualquier movimiento activo en memoria no presente aún en el merge ni en `deletedTransactions` (`unsyncedInMemoryTxs`), persiste en `Storage`, recalcula saldos/presupuestos y encola una subida inmediata (`hasPendingSync = true`).
  - Suite TDD Red-Green en `tests/fix-transaction-vanishing-sync-quota.test.js` (4/4 aprobadas; **389/389 pruebas totales en verde**, incluida integridad sintáctica).

- **Corrección de Fijación Permanente Proveedor–Cuenta Contable (Sync LWW, Deduplicación y Selección Exacta — Spec 078):**
  - **Fusión LWW Real de Proveedores (`fusionarEstadoContable` y `deduplicarProveedores` en `assets/js/financeCalculations.js`):** Corregido el bug por el cual `bestCategory = existing.category || s.category` sobrescribía las cuentas recién fijadas al sincronizar entre PC, Firestore e iPhone o al deduplicar registros canónicos. Ahora prevalecen siempre la `category`, `categoryCode` y `paymentMethod` del registro con `updatedAt` más reciente.
  - **Limpieza de Código Obsoleto al Fijar (`resolverActualizacionProveedor`):** Al marcar `fijarPermanente: true`, se reemplazan limpiamente `category` y `categoryCode` (sin arrastrar códigos viejos de la cuenta anterior) y se estampa siempre un nuevo `updatedAt` ISO para garantizar propagación en la nube.
  - **Autoselección Exacta sin Reseteo Accidental (`aplicarCuentaFijadaDeProveedor` en `assets/js/app.js`):** Reemplazado el bucle frágil `includes` de `onSupplierChanged()` por `resolverValorSelectorCategoria()` + `resolverCategoriaPlan()` (resolviendo subcuentas con `↳`, tildes y registros antiguos con el código guardado en `category`), con `lastAppliedSupplierCanon` para evitar que eventos `change`/blur sobrescriban la categoría elegida o desmarquen `#tx-check-pin-supplier` antes de guardar, auto-ajuste de pestaña `Gasto`/`Ingreso`, indicador visual `#tx-pinned-supplier-badge` y toast de confirmación al fijar.
  - Suite TDD Red-Green en `tests/fix-supplier-account-pinning-sync.test.js` (4/4 aprobadas; **385/385 pruebas totales en verde**, incluida integridad sintáctica).

- **Tarjetas de Crédito — Fecha de Corte, Imputación por Ciclo Mensual, Monto Actual / Total y Ajuste Histórico de Saldos (Spec 077):**
  - **Campo `cutoffDay` (`1..31`) en Modelo y Formularios:** Soportado en `validarNuevaCuenta`, `validarEdicionCuenta`, `crearCuentaObjeto` y en los modales de creación/edición de cuentas (`#acc-input-cutoff-day` / `#acc-edit-input-cutoff-day`, visible al elegir `credit_card`), sincronizado en `localStorage` y Cloud Firestore.
  - **Imputación Mensual Respetando Fecha de Corte (`Calculations.obtenerMesImputacionMovimiento`):** Para compras en tarjetas de crédito con `cutoffDay`, toda transacción realizada después del día de corte efectivo del mes (`day > min(cutoffDay, díasDelMes)`) se imputa automáticamente al mes siguiente (`YYYY-MM`). Aplicado en `calcularBalanceMes` (Dashboard mensual), `calcularGastoCategoriaMes`/`sincronizarPresupuestosConTransacciones` (Presupuestos), `filtrarTransacciones` (`current_month`/`last_month`) y `generarEstadoResultados` (Reportes), además de aviso en vivo `#tx-billing-month-hint` al registrar movimientos y badge `Ciclo MMM YYYY` en filas afectadas.
  - **Ficha de Tarjeta con `Monto actual`, `Antes del corte (Mes pasado)` y `Monto total` (`Calculations.calcularSaldosCorteTarjeta`):** Particiona el histórico real de la tarjeta alrededor de `fechaUltimoCorte`, aplicando abonos/pagos posteriores al corte primero a la deuda cerrada previa (FIFO) de modo que **siempre** se cumple `montoTotal === montoActual + montoAntesCorte === saldoHistorico`. Presentado tanto en las tarjetas de *Cuentas & Billeteras* como en el panel `#credit-card-cutoff-summary` de *Detalles de Cuenta*.
  - **Ajuste Histórico de Saldos (`Calculations.ajustarSaldosTarjetasDesdeHistorico`):** Normaliza saldos iniciales positivos heredados en tarjetas de crédito y recalcula los saldos contra el 100% del histórico de movimientos automáticamente al iniciar (`loadStateFromStorage`) y bajo demanda desde el botón `#btn-account-recalc-balance` (*"Ajustar Saldo"*).
  - Suite TDD Red-Green en `tests/credit-card-cutoff-billing-balances.test.js` (5/5 aprobadas; 380/380 pruebas totales en verde, incluida integridad sintáctica).

- **Pantalla de Cuenta con Gráfico de Evolución de Saldo Arriba y Movimientos Abajo (Spec 076):**
  - **Serie Diaria Exacta de Saldo (`Calculations.calcularSerieSaldoCuentaUltimosDias`):** Reconstruye el saldo cierre de cada día calendario durante los últimos `7`, `15`, `30` o `90` días partiendo de `initialBalance` y aplicando ingresos, gastos, transferencias (origen y destino con `toAmount`) y partidas Split sin desfase horario UTC; calcula coordenadas, guías, línea de cero condicional, `linePathD` y `areaPathD` SVG sin divisiones por cero (`NaN`).
  - **Layout Vertical en `#view-account-detail` (`assets/js/app.js`):** Arriba se presenta la tarjeta principal `#account-balance-chart-card` integrando identidad de la cuenta, saldo actual, variación del período, selector de rango (`#account-chart-range-tabs`: `7D`/`15D`/`30D`/`90D`), gráfico SVG de área/línea interactivo (`#account-balance-chart-svg`, con cursor hover/touch y lectura en vivo `#account-chart-hover-detail`) y franja compacta de Abonos/Cargos/Movimientos; inmediatamente debajo se presentan los filtros y el listado de movimientos en **Formato Anexo** (Spec 074).
  - Suite TDD Red-Green en `tests/account-detail-balance-chart-layout.test.js` (3/3 aprobadas; 375/375 pruebas totales en verde, incluida integridad sintáctica).

- **Blindaje de Actualización PWA en iOS/iPhone y Auto-Reparación de Contenedor de Movimientos (Spec 075):**
  - **Service Worker Inmune a Caché HTTP de iOS (`sw.js` `contapersonal-v63`):** En `install` precarga cada recurso usando `new Request(url, { cache: "reload" })` para impedir que iOS Safari copie scripts/HTML antiguos desde su caché HTTP de disco al nuevo caché del SW; en `activate` ejecuta `self.clients.claim()` dentro de `e.waitUntil()`; en `fetch` usa `new Request(e.request.url, { cache: "no-cache" })` y respaldo offline `caches.match(..., { ignoreSearch: true })`.
  - **Versionado de Activos y Auto-Recarga en iPhone (`index.html`):** Todos los scripts JS y `styles.css` llevan parámetro `?v=63`; el registro del SW usa `{ updateViaCache: 'none' }`, verifica actualizaciones al volver a primer plano (`visibilitychange`) y recarga automáticamente una sola vez (con guardia `sessionStorage`) cuando se activa un nuevo controlador (`controllerchange`).
  - **Auto-Reparación de DOM Transitorio (`ensureUnifiedTransactionsContainer` en `assets/js/app.js`):** Si iPhone llega a ejecutar el nuevo `app.js` sobre un `index.html` cacheado con `<tbody id="transactions-table-body">`, reemplaza automáticamente la tabla antigua por el contenedor unificado `<div>` con barra ordenable antes de renderizar el Formato Anexo.
  - **Cabeceras de Hosting (`firebase.json`):** Añadidas reglas `Cache-Control: no-cache, no-store, must-revalidate` para `/sw.js`, `/`, `/index.html`, `/assets/js/**` y `/assets/css/**`.
  - Suite TDD Red-Green en `tests/ios-pwa-cache-busting-auto-update.test.js` (4/4 aprobadas; 372/372 pruebas totales en verde, incluida integridad sintáctica).

- **Formato Unificado de Movimientos ("Formato Anexo" de 3 Líneas) en Toda la App (Spec 074):**
  - **Fecha Natural sin Desfase Horario (`Calculations.formatearFechaNaturalMovimiento`):** Extrae directamente `YYYY-MM-DD` sin desplazamiento UTC y formatea como `"21 de diciembre"` / `"27 de noviembre"` en el año actual (añadiendo `"de YYYY"` cuando pertenece a otro año) con soporte ES/EN.
  - **Estilos Semánticos y Jerarquía de 3 Líneas (`Calculations.resolverEstiloVisualMovimiento`):** Asigna deterministamente ícono Lucide y color circular de categoría (`44×44px` con insignia verde de confirmación), ubicando Categoría/Cuenta Contable (`primaryTitle`) en Línea 1 izquierda y Monto coloreado (verde ingresos, rojo negativo gastos, azul transferencias) en Línea 1 derecha con tipografía destacada (`15px–16px` bold); Cuenta financiera en Línea 2 izquierda y Fecha natural en Línea 2 derecha (`13px` muted); Proveedor/Concepto en Línea 3 izquierda y acciones discretas (PDF, editar, eliminar, menú o registrar conciliación) a la derecha (`13px` muted).
  - **Componente Único en Todas las Vistas (`renderUnifiedMovementRowHtml` en `assets/js/app.js`):** Aplicado de forma homogénea en **Dashboard (Últimos Movimientos + enlace Mostrar más)**, **Libro de Movimientos** (con barra de ordenamiento rápido multicriterio), **Detalles de Cuenta** y **Conciliación Bancaria**, preservando menú contextual, visor PDF, desglose Split y filtros.
  - Suite TDD Red-Green en `tests/unified-movement-row-format.test.js` (3/3 aprobadas; `tests/transactions-supplier-column.test.js` actualizado; 368/368 pruebas totales en verde, incluida integridad sintáctica).

- **Gráfico de Torta SVG Interactivo para Distribución de Gastos en el Dashboard (Spec 073):**
  - **Cálculo Puro y Geometría SVG (`Calculations.calcularDatosGraficoTortaGastos` y `PALETA_GRAFICO_TORTA_GASTOS`):** Calcula los sectores circulares ordenados descendentemente (`pathD`, ángulos `0°–360°`, porcentajes a 1 decimal, coordenadas de etiqueta interna `labelX`/`labelY`, manejo exacto de categoría única 100% con `isFullCircle: true` y consolidación automática de colas largas en `"Otros gastos"` cuando superan `maxSlices = 7`).
  - **Sustitución en el Dashboard (`assets/js/app.js`):** Reemplaza las antiguas barras horizontales de `#dash-category-distribution` por un gráfico de torta SVG sin dependencias externas (`#dash-expense-pie-chart`, 100% offline PWA), con porcentajes visibles sobre sectores amplios (`>= 8%`), indicador de detalle interactivo (`#dash-pie-active-detail`) y leyenda sincronizada (`#dash-expense-pie-legend`) con resaltado interactivo por hover y clic/tap en modo claro y oscuro.
  - Suite TDD Red-Green en `tests/dashboard-expenses-pie-chart.test.js` (4/4 aprobadas; 365/365 pruebas totales en verde, incluida integridad sintáctica).

- **Módulo de Conciliación Bancaria con PDF de Estado de Cuenta Mensual (Spec 072):**
  - **Parser Universal de Cartolas Bancarias (`Calculations.parsearEstadoCuentaBancario`):** Extrae banco emisor, período mensual (`YYYY-MM`), saldo inicial, saldo final y lista normalizada de movimientos desde el texto reconstruido de PDFs multipágina (o texto pegado manualmente cuando el PDF tiene clave). Soporta fechas completas (`DD/MM/YYYY`, `YYYY-MM-DD`) y fechas cortas (`DD/MM`, `DD MES` resolviendo año/mes desde la cabecera o filtro), importes chilenos (`$1.234.567`) e internacionales (`1,234.56`), y distingue con precisión **Cargos (`expense`) vs Abonos (`income`)** mediante signos explícitos, seguimiento algebraico del **saldo corriente** fila a fila (`saldoAnterior - monto ≈ saldoPosterior` vs `saldoAnterior + monto ≈ saldoPosterior`) y heurísticas semánticas (`COMPRA`, `COMISIÓN`, `GIRO` vs `ABONO`, `SUELDO`, `DEPÓSITO`).
  - **Motor de Conciliación 1-a-1 (`Calculations.conciliarMovimientosBancarios`):** Empareja los movimientos del PDF contra las transacciones de la cuenta en el mes seleccionado (incluyendo transferencias salientes como cargos y transferencias recibidas usando `toAmount`/`amount` como abonos). Prioriza coincidencias exactas (misma fecha, monto y tipo) y luego tolera desfases bancarios configurables (`0`, `±3` o `±5` días), evitando duplicados y separando limpiamente `conciliados`, `soloEnBanco` (faltantes), `soloEnApp` (no reflejados o duplicados) y KPIs (`porcentajeConciliacion`, `diferenciaNeta`).
  - **Exportación CSV (`Calculations.exportarConciliacionCSV`):** Genera planilla UTF-8 con BOM y separador `;` lista para Excel con cada partida clasificada (`CONCILIADO`, `SOLO EN BANCO`, `SOLO EN APP`).
  - **Integración Contextual dentro de Cada Cuenta (`index.html` y `assets/js/app.js`):** Sin módulo independiente en el menú lateral; la conciliación vive dentro de las opciones permitidas de cada cuenta: botón **Conciliar PDF** (`#btn-account-screen-reconcile`) en Detalles de Cuenta y botón rápido `.btn-card-reconcile-account` junto a Editar/Eliminar en cada tarjeta de *Cuentas & Billeteras*. La sub-vista `#view-reconciliation` (`openAccountReconciliation(accountId)`) mantiene resaltada la sección *Cuentas & Billeteras*, fija la cuenta activa en `#reconcile-active-account-badge` con botón directo `#btn-back-to-account-detail` (*"Volver a <Cuenta>"*), soporta lectura multipágina de PDFs (`extraerTextoDesdePdf(dataUrl, { maxPages: 20, maxOcrPages: 5 })`) con fallback OCR y panel opcional de pegado manual para PDFs con contraseña, tarjetas KPI, pestañas de filtro (`Todos`, `Conciliados`, `Solo en Banco`, `Solo en App`), **importación en 1 clic** (individual o masiva) de cargos/abonos omitidos con inferencia automática de proveedor y categoría (Spec 071), recálculo de balances/presupuestos y sincronización automática con Cloud Firestore, además de edición/eliminación rápida de partidas sobrantes.
  - Suite TDD Red-Green en `tests/bank-reconciliation-pdf.test.js` (5/5 aprobadas; 361/361 pruebas totales en verde, incluida integridad sintáctica).

- **Afinación Profunda de Detección de Monto Total y Proveedor en Facturas y Boletas (Spec 071):**
  - **Corrección de Bug Silencioso (`formatCurrency` → `formatMoney`):** En `procesarTextoYAutocompletar()` (`assets/js/app.js`), se llamaba a `formatCurrency(datos.monto)` (inexistente), provocando un `ReferenceError` silencioso cada vez que se detectaba el monto y abortando la carga automática de Proveedor, Descripción, Medio de Pago, Categoría y el banner de confirmación. Reemplazado por `formatMoney(datos.monto, activeAcc?.currency)` con herencia automática de la cuenta/medio de pago fijados para el proveedor en `state.suppliers`.
  - **Extracción de PDF con Reconstrucción de Líneas + Fallback OCR (`assets/js/app.js`):** `reconstruirLineasDesdeItemsPdf()` agrupa los ítems de PDF.js por coordenada Y (`transform[5]`) y ordena por X (`transform[4]`) para preservar los saltos de línea reales de la factura (en vez de colapsar todo con `join(" ")`); si el PDF es escaneado (`< 20` chars), renderiza la página a `scale: 2.0` y aplica OCR Tesseract automáticamente.
  - **Preprocesamiento OCR de Fotos en Alta Resolución (`prepararCanvasParaOcr`):** Mantiene la copia PDF liviana (`800px`) para Firestore pero genera un canvas OCR dedicado de hasta `1800px` en escala de grises con realce de contraste (`1.35x`) para leer boletas térmicas con nitidez.
  - **Motor de Puntuación para Monto Total y Detección de Proveedor (`assets/js/financeCalculations.js`):**
    - `parsearMontoComprobante()` puntúa candidatos priorizando totales finales sobre `TOTAL NETO`, ignorando `SUBTOTAL`, `IVA`, `DESCUENTO`, `VUELTO`, `TOTAL ARTICULOS`, RUTs y folios; soporta monto en la línea siguiente, ruido OCR (`T0TAL`, espacios en separadores `8 . 750`), decimales internacionales (`USD 45.90`) y fallback por importes con signo `$`.
    - `inferirProveedorComprobante(texto, proveedoresGuardados)` prioriza coincidencias contra el catálogo propio del usuario (`state.suppliers`), amplía el diccionario de comercios a 85+ marcas, reconoce rótulos explícitos (`RAZÓN SOCIAL:`, `EMISOR:`, `PROVEEDOR:`) antes del bloque de receptor/cliente, escanea hasta 14 líneas de cabecera para razones sociales y aplica fallback inteligente de cabecera comercial limpia.
  - Suite TDD Red-Green en `tests/enhanced-invoice-ocr-extraction.test.js` (5/5 aprobadas; 356/356 pruebas totales en verde, incluida integridad sintáctica).

- **Menú Contextual (Clic Derecho) con CRUD de Cuentas Contables desde Registrar Movimiento (Spec 070):**
  - **Resolución Pura de Elegibilidad CRUD (`Calculations.resolverAccionesCrudCuentaContable`):** Identifica la cuenta contable seleccionada en `#tx-input-category`, determina la clase por defecto (`4` para ingresos, `5` para gastos), calcula el `suggestedParentCode` para crear subcuentas y evalúa `canEdit` / `canDelete` respetando las protecciones de `puedeEliminarCuentaPlan()`.
  - **Menú Contextual en Top-Layer Independiente (`index.html`, `styles.css` y `assets/js/app.js`):** Implementado como `<dialog id="category-plan-context-menu">` independiente abierto mediante `.showModal()` con `inset: auto !important; margin: 0 !important; animation: none !important; transform: none !important;` y `::backdrop` transparente (además `@keyframes modal-enter` termina en `transform: none`), evitando que el `transform` y `overflow` de `#app-modal` desplacen o recorten el menú fuera de pantalla. Activado con **clic derecho** sobre `#tx-input-category`, `#col-category` o partidas Split (`.split-select-target`), long-press táctil en móvil o mediante el botón `#btn-category-crud-menu` (*"CRUD"*). Ofrece: **Nueva Cuenta Contable**, **Nueva Subcuenta aquí**, **Editar Cuenta Seleccionada**, **Ver / Gestionar Catálogo** y **Eliminar Cuenta Seleccionada**.
  - **Submodal Apilado sin Perder Datos del Movimiento (`<dialog id="app-submodal">`):** Las operaciones de Crear, Editar y Ver/Gestionar Catálogo (`openPlanCatalogCrudSubmodal` y `openPlanAccountModal(..., { useSubmodal: true })`) se abren sobre `<dialog id="app-submodal">` encima de `#app-modal`, manteniendo intactos monto, fecha, proveedor, cuenta y comprobante PDF. Al guardar o eliminar, `#tx-input-category` se refresca al instante y autoselecciona la cuenta creada/editada, sincronizando con Cloud Firestore.
  - Suite TDD Red-Green en `tests/category-context-menu-plan-crud.test.js` (4/4 aprobadas; 351/351 pruebas totales en verde, incluida integridad sintáctica).

- **Pantalla de Presentación "ContaPro" en Degradado de Verdes Dólar Americano (Spec 069):**
  - **Identidad Financiera Universal (`index.html`):** Sustituido el esquema tricolor anterior (Spec 055) en `#app-splash-screen` por un degradado continuo de verdes que se inicia en **Verde Dólar Americano (`#85BB65`)** y transita hacia tonos esmeralda (`#4ADE80` → `#10B981` → `#059669`), aplicado sobre el título `#splash-brand-title` (`ContaPro`) con `background-clip: text` y `-webkit-background-clip: text` (compatible con Safari iOS y Chromium) y brillo verde sutil (`drop-shadow`).
  - **Barra Decorativa Coherente:** `#splash-brand-bar` debajo del título adopta el mismo degradado continuo de verdes.
  - Suite TDD Red-Green en `tests/splash-contapro-dollar-green-gradient.test.js` (3/3 aprobadas; `tests/hide-plan-codes-splash-contapro.test.js` actualizado; 347/347 pruebas totales en verde, incluida integridad sintáctica).

- **Preservación de Categoría / Cuenta Contable al Editar Movimientos (Spec 068):**
  - **Causa Raíz Resuelta:** En `openTransactionModal()` (`assets/js/app.js`), las `<option>` de `#tx-input-category` usan `value="${c.code || c.name}"` (código contable, ej. `"5.2.01"` o `"5.06.01.01"`), pero al cargar `txToEdit` se asignaba `selCategory.value = txToEdit.category` (el nombre legible), dejando el `<select>` en blanco (`selectedIndex = -1`) y obligando a volver a elegir la cuenta en cada edición.
  - **Resolución Pura con Fallback (`Calculations.resolverValorSelectorCategoria`):** Nueva función pura en `assets/js/financeCalculations.js` que empareja primero por `tx.categoryCode`, luego por nombre/etiqueta (`tx.category`) normalizando mayúsculas, acentos y prefijo `↳` de subcuentas, y entrega un fallback seguro `{ fallbackValue, fallbackLabel }` si la categoría histórica/eliminada ya no existe en el catálogo activo.
  - **Preselección y Edición Libre (`assets/js/app.js`):** Al abrir un movimiento en edición, `#tx-input-category` muestra seleccionada su cuenta contable actual (inyectando opción fallback temporal si es histórica) y permite conservarla o cambiarla libremente por cualquier cuenta del Plan Contable.
  - Suite TDD Red-Green en `tests/edit-transaction-preserve-category.test.js` (4/4 pruebas aprobadas; 344/344 pruebas totales en verde, incluida integridad sintáctica).

- **Persistencia de Licencia Inmune a Actualizaciones de la App (Spec 067):**
  - **SHA-256 Universal Puro (`LicenseManager.computarHashSHA256JS`):** Implementación RFC 6234 pura en JavaScript como respaldo cuando `crypto.subtle` no está disponible (ej. apertura local `file://` o HTTP LAN), evitando que `resolverEstadoLicenciaPersistida()` descarte licencias válidas por fallback incompatibles al probar o modificar la app.
  - **Redundancia Local en Cookie Persistente (`assets/js/storage.js`):** `saveDeviceId()` y `saveLicenseToken()` espejan los valores en cookies persistentes (`contapro_device_id`, `contapro_license_token`, `SameSite=Lax`), auto-recuperándolos en `localStorage` si se limpian parcialmente durante una actualización PWA.
  - **Respaldo y Restauración Automática de Licencia en Cloud Firestore (`dbAdapter.js`, `financeCalculations.js` y `app.js`):** `fusionarEstadoContable()` fusiona `licenseData` (`{ token, payload, deviceId, email, updatedAt }`) sin sobrescribir nunca una licencia vigente con `null` y priorizando licencias vitalicias o de mayor vigencia. Al activar una licencia se sincroniza automáticamente a `workspaces/{uid}`, y tras cualquier actualización/reinstalación `restaurarLicenciaDesdeNube()` verifica criptográficamente el token recibido (por `deviceId` o por coincidencia con el correo autenticado `authenticatedEmail`), adopta el `deviceId` firmado y desbloquea la app al instante.
  - Suite TDD Red-Green en `tests/license-persistence-across-updates.test.js` (4/4 pruebas aprobadas; 340/340 pruebas totales en verde, incluida integridad sintáctica).

- **Memorización de Cuenta Activa al Crear Movimiento desde Detalles de Cuenta (Spec 066):**
  - **Resolución Pura del Contexto (`Calculations.resolverCuentaContextoMovimiento`):** Función pura en `assets/js/financeCalculations.js` que determina la cuenta inicial, el indicador `isLockedContext` y el medio de pago sugerido (`credit` para `credit_card`, `cash` para `cash`, `debit` para `bank`, `transfer` para `wallet`/`savings`). Prioridad: `txToEdit` (edición libre) > `preselectedAccountId` (explícito) > vista activa `account-detail` (`state.selectedAccountId`) > primera cuenta.
  - **UX Sin Selector Redundante en Detalles de Cuenta (`assets/js/app.js`):** Al abrir `openTransactionModal(initialType, txToEdit, preselectedAccountId)` desde Detalles de Cuenta (botón *"Nuevo Movimiento en esta Cuenta"*, estado vacío, menú contextual o botón rápido superior mientras `state.currentView === "account-detail"`), se eliminan los hacks `setTimeout(..., 50)`, se preselecciona la cuenta de inmediato con `<option ... selected>`, se adapta el título (`Registrar Movimiento · <Cuenta>`), se oculta el desplegable redundante mostrando la tarjeta fija `#tx-locked-account-badge` con botón discreto *"Cambiar"* (`#btn-unlock-source-account`), se sugiere automáticamente el medio de pago acorde al tipo de cuenta y se actualiza al instante la moneda/precisión del campo Monto.
  - Suite TDD Red-Green en `tests/account-detail-remember-source-account.test.js` (4/4 pruebas aprobadas; 336/336 pruebas totales en verde, incluida integridad sintáctica).

- **Precisión de hasta 8 Decimales para Cuentas y Movimientos en BTC (Spec 065):**
  - **Eliminación de Bloqueo `>= 1` en Formularios (`assets/js/app.js`):** Reemplazado `min="1"` y `min="0.01"` por `min="0.00000001"` (`step="any"`, 1 satoshi) en `#tx-input-amount`, `.split-input-amount`, `#tx-fx-to-amount`, `#budget-input-limit`, `#goal-input-target` y `#contribute-input-amount`. En `openTransactionModal()`, `updateAmountFieldForAccount()` adapta dinámicamente la etiqueta (`Monto Total (BTC · hasta 8 dec.) *`) y placeholder (`Ej. 0.00050000`) según la moneda de la cuenta seleccionada.
  - **Utilidades Puras Cripto y Exactitud al Satoshi (`assets/js/financeCalculations.js`):** Incorporadas `esMonedaCrypto()`, `obtenerDecimalesMoneda()`, `normalizarMontoMoneda()` (redondeo `1e8` libre de deriva IEEE-754) y `formatearInputDecimal()` (evita notación científica `"1e-8"` en inputs y displays). `recalcularBalancesCuentas()`, `aplicarTransaccionEnCuentas()`, `aplicarMovimientoSplitEnCuentas()`, `validarMovimientoSplit()` (diferencia con precisión `1e-8`) y `calcularConversionMoneda()` (8 decimales cuando destino es cripto, exponiendo `targetAmount` y alias `toAmount`) operan con exactitud hasta 8 decimales.
  - **Visualización Coherente por Moneda de Cuenta:** `formatMoney()`, `renderDashboard()`, `renderAccountDetailView()` (incluyendo `tx.toAmount` en transferencias recibidas), `updateSplitBalanceBar()`, confirmación de borrado y toasts muestran ahora los importes en la moneda real de la cuenta (`account.currency`) con hasta 8 decimales sin notación científica.
  - Suite TDD Red-Green en `tests/btc-eight-decimals-precision.test.js` (5/5 pruebas aprobadas; 332/332 pruebas totales en verde, incluida integridad sintáctica).

- **Corrección de Persistencia de Licencia al Recargar y Reporte de Errores (Spec 064):**
  - **Causa Raíz Resuelta:** En `initLicensing()` (`assets/js/app.js`), la app leía únicamente `Storage.getLicenseToken()` y lo enviaba como `{ trialStartDate, token, deviceId }` a `LicenseManager.obtenerEstadoLicencia()`, el cual evalúa exclusivamente `licensePayload`. Como nunca leía `Storage.getLicensePayload()` ni re-validaba el token al iniciar, toda licencia activada se perdía inmediatamente al recargar o reabrir la PWA y regresaba a estado Trial/Expirado.
  - **Resolución y Auto-reparación Criptográfica (`LicenseManager.resolverEstadoLicenciaPersistida`):** Nuevo método asíncrono en `assets/js/license.js` que re-verifica el token persistido contra el `deviceId` actual al arrancar, auto-repara `Storage.saveLicensePayload(payload)` (incluso si solo existía `finance_license_token` de activaciones previas), y descarta payloads obsoletos si el token expiró o pertenece a otro dispositivo. `initLicensing()` además realiza una pre-evaluación sincrónica inmediata cuando existe payload local para evitar cualquier destello de "Trial" en la cabecera.
  - **Blindaje de Validación y Errores Visibles:** `validarTokenLicencia()` depura caracteres Unicode invisibles frecuentes al copiar desde WhatsApp (`\u200B-\u200F`, `\uFEFF`). `obtenerEstadoLicencia()` normaliza `exp` numérico y verifica coincidencia de `deviceId`. Los formularios `#form-settings-activate-license` y `#form-trial-lock-activate` ahora muestran el motivo real (`res.error || res.razon`) con toast `"error"` (corrigiendo `"danger"` / `res.razon`) y construyen `licenseStatus` mediante `LicenseManager.obtenerEstadoLicencia(...)`, desplegando la vigencia exacta (`Licencia Vitalicia Activa` o `Licencia Activa (Nd)`) en Configuración.
  - Suite de pruebas TDD Red-Green en `tests/license-persistence-activation.test.js` (5/5 pruebas aprobadas; 327/327 pruebas totales en verde, incluida integridad sintáctica).

- **Partidas de Movimientos Split Basadas en Cuentas Válidas del Plan Contable (Spec 063):**
  - **Eliminación de Concepto Libre `"Aspiradora..."` en Split:** En `renderSplitLines()` (`assets/js/app.js`), se eliminó el campo de texto libre `"Concepto (ej. Aspiradora, TV...)"` y se promueve como campo principal (`flex-1`) el selector de **Cuenta del Plan Contable** (`.split-select-target`), acompañado del monto y el botón eliminar.
  - **Priorización y Limpieza Contable (`getSplitTargetOptionsHtml`):** Muestra en primer lugar las cuentas válidas del Plan Contable (Gastos Clase 5 + Bienes y Activos Fijos Clase 1.3 para gastos; Ingresos Clase 4 para ingresos), incluyendo subcuentas personalizadas indentadas con `↳`, sin códigos numéricos en pantalla (Spec 055) y respetando el idioma activo (Spec 062). Las cuentas financieras/tesorería quedan al final como grupo opcional.
  - **Inicialización y Validación Estricta:** Al activar Split (`toggleSplit`) o añadir una nueva partida (`#btn-add-split-line`), se asigna por defecto una cuenta válida del Plan Contable (`plan:...`) acorde al tipo de movimiento (actualizándose también al conmutar Gasto/Ingreso en `updateFormTabs`). Al guardar, el nombre de la cuenta contable elegida se asigna a `category` y `description` (sin redundancia visual en el desglose del Libro de Movimientos), y `Calculations.validarMovimientoSplit()` exige que toda partida esté vinculada a una cuenta contable válida o cuenta destino.
  - Suite de pruebas TDD Red-Green en `tests/split-partidas-plan-contable.test.js` (5/5 pruebas aprobadas; 322/322 pruebas totales en verde, incluida integridad sintáctica).

- **Universalización Comercial — Moneda Base Configurable, Nombres Neutros en Español y Multi-idioma ES/EN (Spec 062):**
  - **Respaldo Seguro de Base de Datos:** Creado respaldo completo local de Cloud Firestore (`mi-propia-contabilidad`, 2 colecciones, 11 documentos: 4 workspaces + 7 backups, 716.3 KB) en `backups/` y añadido `.gitignore` excluyendo `backups/` y `*.backup.json` para garantizar que ningún dato financiero privado se suba al repositorio público de GitHub.
  - **Moneda Base Dinámica Elegible (`assets/js/financeCalculations.js`):**
    - `CURRENCIES_CATALOG_GLOBAL` expone las 12 principales divisas internacionales (`USD`, `EUR`, `CLP`, `MXN`, `COP`, `ARS`, `PEN`, `BRL`, `GBP`, `UYU`, `CAD`, `CHF`).
    - `obtenerMonedaBase(currenciesList)` resuelve dinámicamente la divisa activa con `isBase: true` (retrocompatible con `CLP` si no hay ninguna marcada).
    - `establecerMonedaBase(currenciesList, nuevoCodigoBase)` cambia la moneda base (añadiéndola desde el catálogo global si no existía), fija su tasa en `1.0` y recalcula proporcionalmente las tasas de cambio de todas las demás divisas con `updatedAt` ISO para sincronización LWW.
    - `calcularPatrimonioNeto`, `calcularConversionMoneda`, `generarBalanceGeneral`, `fusionarEstadoContable` (garantizando exactamente una sola moneda `isBase: true`), `formatMoney` y los reportes contables utilizan dinámicamente la moneda base elegida en lugar de `CLP` fijo.
  - **Nombres Neutros en Español e Internacionalización (`assets/js/i18n.js`):**
    - Neutralizados localismos chilenos en `CATALOGO_PLAN_CUENTAS_PERSONAL_BASE` (`Cuentas Bancarias (Corriente y Débito)`, `Líneas de Crédito y Sobregiros`, `Mobiliario y Equipamiento del Hogar`) y en UI (`IFRS` en reportes, sin referencias exclusivas a "normativa chilena" o "Pesos Chilenos" fijos).
    - Nuevo módulo `assets/js/i18n.js` con soporte para Español Neutro Internacional (`es`) e Inglés (`en`), traducción del DOM (`aplicarIdiomaDOM`) y traducción automática de cuentas base del sistema (`traducirNombreCuenta`) preservando los nombres de cuentas personalizadas.
    - Persistencia de idioma en `Storage` (`finance_language`: `getLanguage()` / `saveLanguage()`).
  - **Preferencias Regionales en UI (`index.html` y `assets/js/app.js`):** Nueva tarjeta `#settings-regional-section` en Configuración con `#settings-base-currency` y `#settings-language-select`, más selector rápido `#currencies-base-select` y cabeceras dinámicas en la vista de Monedas.
  - Suite de pruebas unitarias TDD Red-Green en `tests/universal-currency-i18n.test.js` (6/6 aprobadas; 317/317 pruebas totales en verde, incluida integridad sintáctica de los 8 scripts JS).

- **Corrección de Desfase de Fechas por Zona Horaria — Calendario Sin Desplazamiento UTC (Spec 061):**
  - **Causa Raíz Resuelta:** Al guardar un movimiento desde `<input type="date">` (`"2026-12-04"`), `new Date(dateVal).toISOString()` almacenaba medianoche UTC (`"2026-12-04T00:00:00.000Z"`). Al formatear `formatDate()` sin `timeZone: "UTC"` en zonas horarias `UTC-3` (Chile/Argentina), `00:00 UTC` retrocedía 3 horas hacia las `21:00` del día anterior (`03 dic 2026`). Además, `new Date().toISOString().slice(0, 10)` saltaba al día siguiente después de las 21:00 hora local.
  - **Utilidades Puras en `assets/js/financeCalculations.js`:**
    - `formatearFechaCalendario(isoStr, locale = "es-ES")`: Extrae año, mes y día directamente del prefijo `YYYY-MM-DD` y formatea con `Date.UTC(..., 12, 0, 0)` y `timeZone: "UTC"`, corrigiendo automáticamente tanto registros históricos ya guardados en `T00:00:00.000Z` como registros nuevos.
    - `normalizarFechaContable(rawDate)`: Guarda fechas contables a mediodía UTC (`YYYY-MM-DDT12:00:00.000Z`), inmune a desplazamientos horarios en todas las zonas (`UTC-11` a `UTC+11`) y compatible con `.slice(0, 10)`.
    - `obtenerFechaLocalISO()`: Obtiene `"YYYY-MM-DD"` desde el reloj local para el valor por defecto "hoy" al crear o duplicar movimientos.
    - `ordenarTransaccionesPorFecha()` y `ordenarTransacciones()` comparan fechas por día calendario UTC (`parsearDiaCalendarioUtcMs`) para que registros históricos `T00:00:00Z` y nuevos `T12:00:00Z` del mismo día empaten limpiamente y desempaten por `updatedAt`.
  - Suite de pruebas unitarias TDD Red-Green en `tests/date-timezone-fix.test.js` (5/5 pruebas aprobadas; 310/310 pruebas totales en verde, incluida integridad sintáctica).

- **Ordenamiento Multicriterio de Movimientos: Fecha, Proveedor, Categoría, Cuenta y Monto (Spec 060):**
  - **Función Pura General (`Calculations.ordenarTransacciones`):** Ordena inmutablemente listas de transacciones según el criterio (`"date"`, `"supplier"`, `"category"`, `"account"`, `"amount"`) y dirección (`"desc"` o `"asc"`), resolviendo el nombre real de las cuentas desde `accounts`, comparando textos en español de forma insensible a mayúsculas/acentos (`es`, `sensitivity: "base"`), enviando valores de texto vacíos siempre al final y desempatando cualquier grupo por fecha más reciente (`date desc`), `updatedAt` e `id`.
  - **Integración Completa:** `Calculations.filtrarTransacciones()` acepta `txSortBy`/`sortBy`, `txSortOrder`/`sortOrder` y `accounts`; `Calculations.obtenerMovimientosDeCuenta()` soporta dirección y criterio multicriterio; la exportación CSV (`#btn-export-csv`) respeta el orden activo incluyendo nombres de cuenta.
  - **UI Interactiva en Libro de Movimientos y Detalle de Cuenta:** El selector `#tx-sort-order` en `index.html` ofrece las 10 combinaciones agrupadas (Fecha, Proveedor, Categoría, Cuenta y Monto, asc/desc) y las 5 cabeceras de columna (`#th-tx-sort-date`, `#th-tx-sort-supplier`, `#th-tx-sort-category`, `#th-tx-sort-account`, `#th-tx-sort-amount`) son clickeables con indicadores visuales sincronizados (`↓`, `↑`, `↕`). En Detalle de Cuenta (`renderAccountDetailView`), `#account-detail-sort` y las cabeceras permiten ordenar por Fecha, Proveedor, Categoría y Monto.
  - Suite de pruebas unitarias TDD Red-Green en `tests/sort-transactions-multicriteria.test.js` (6/6 pruebas aprobadas; 305/305 pruebas totales en verde, incluida integridad sintáctica).

- **Organización Cronológica de Movimientos por Fecha (Spec 059):**
  - **Función Pura Determinista (`Calculations.ordenarTransaccionesPorFecha`):** Ordena inmutablemente listas de transacciones por `tx.date` en orden `"desc"` (más recientes primero, por defecto) o `"asc"` (más antiguos primero), tolerando fechas inválidas o ausentes y desempatando de forma determinista por `updatedAt` e `id`.
  - **Garantía Transversal en Filtrado, Cuentas, Dashboard y Persistencia:** `Calculations.filtrarTransacciones()` ordena siempre el resultado por fecha (`filtros.sortOrder || filtros.txSortOrder || "desc"`), asegurando coherencia tanto en la tabla del Libro de Movimientos como en la exportación CSV. `Calculations.obtenerMovimientosDeCuenta(transactions, accountId, direccion)` soporta dirección `"desc"` y `"asc"`. `loadStateFromStorage()`, `openTransactionModal()` (estándar y split), `fusionarEstadoContable()` y `renderDashboard()` mantienen y presentan los movimientos siempre ordenados por fecha.
  - **Controles Interactivos de Ordenamiento en UI:** El Libro de Movimientos (`index.html`) incorpora el selector `#tx-sort-order` (*"Fecha: Más recientes ↓"* / *"Fecha: Más antiguos ↑"*) y la cabecera clickeable `#th-tx-sort-date` con indicador `#tx-sort-date-indicator`. La vista de Detalle de Cuenta (`renderAccountDetailView`) incluye sus equivalentes `#account-detail-sort` y `#th-account-detail-sort-date`.
  - Suite de pruebas unitarias TDD Red-Green en `tests/sort-transactions-by-date.test.js` (5/5 pruebas aprobadas; 299/299 pruebas totales en verde, incluida integridad sintáctica).

- **Resolución Segura de Lápidas en Plan de Cuentas y Recreación de Códigos (Spec 058):**
  - **Causa Raíz Resuelta:** Al eliminar una cuenta/subcuenta del Plan de Cuentas, se registraba tanto su `id` único como su código contable reutilizable (`target.code`, ej. `5.06.01.01`) en `deletedPlanAccounts`, subiéndolo a Cloud Firestore. Al volver a crear una nueva subcuenta bajo el mismo padre, `generarSiguienteCodigoSubcuenta()` sugería nuevamente ese mismo código (`5.06.01.01` - *Regalos*). Aunque `openPlanAccountModal` retiraba el código de `deletedPlanAccounts` localmente, segundos después `triggerAutoSync()` descargaba `remote.deletedPlanAccounts` de Firestore y `fusionarEstadoContable()` realizaba una unión ciega de lápidas (`new Set([...localDeletedPlan, ...remoteDeletedPlan])`), eliminando automáticamente la cuenta recién creada.
  - **Saneamiento en `fusionarEstadoContable()` (`assets/js/financeCalculations.js`):** Se separan `localDeletedPlanSet` y `remoteDeletedPlanSet` mediante `resolverVigenciaCuentaPlan()`. Si una cuenta activa en un dispositivo NO tiene su `id` exacto eliminado en el otro lado, pero colisiona únicamente con una lápida heredada por código contable (`p.code`), y la cuenta es nueva (`createdAt` presente) o tiene timestamp (`updatedAt`/`createdAt`) estrictamente posterior al `updatedAt` del workspace del otro lado, la cuenta prevalece y purga `p.code` de `mergedState.deletedPlanAccounts`, saneando automáticamente Cloud Firestore. Las eliminaciones por `id` exacto y las pruebas de Spec 016 y Spec 051 continúan respetándose íntegramente.
  - **Lápidas por ID Único (`assets/js/app.js`):** Al eliminar una cuenta del plan que posee `target.id`, se guarda únicamente su identificador único (`target.id`) en `state.deletedPlanAccounts` para evitar envenenar códigos contables reutilizables en futuras creaciones. Al crear una cuenta nueva en `openPlanAccountModal`, se estampan `createdAt` y `updatedAt` (ISO) y se incluye autogeneración de código de respaldo cuando el campo oculto de código (Spec 055) está vacío para cuentas principales.
  - Suite de pruebas unitarias TDD Red-Green en `tests/plan-account-recreation-sync.test.js` con 5/5 pruebas aprobadas (286/286 pruebas totales en verde en el proyecto).

- **Blindaje y Retorno Seguro del Visor de Comprobantes PDF (Spec 057):**
  - **Causa Raíz Resuelta:** En navegadores móviles WebKit (iOS Safari) y Chromium, las clases utilitarias de flexbox (`class="... flex flex-col ..."`) aplicadas directamente sobre `<dialog id="modal-pdf-viewer">` prevalecen por especificidad de autor sobre la regla por defecto del User-Agent (`dialog:not([open]) { display: none; }`). Al invocar `modal.close()`, el diálogo pierde su pseudo-estado `[open]` y sale de la capa superior (*top-layer*), pero mantiene `display: flex;`, renderizándose como bloque estático al final del DOM visual (por debajo de `#app-footer` al pie de página). Como `modal.open` ya es `false`, pulsar repetidamente "Volver" no producía ningún efecto, bloqueando al usuario sin retorno.
  - **Blindaje CSS Defensivo:** En `styles.css` se declara `dialog:not([open]) { display: none !important; }` y `dialog[open]#modal-pdf-viewer { display: flex !important; flex-direction: column; }`, asegurando que ningún diálogo cerrado pueda renderizarse en el flujo normal bajo ninguna circunstancia.
  - **Desacoplamiento Estructural y Clase `hidden`:** En `index.html` se removieron las clases `flex flex-col` del elemento raíz `<dialog>` y se agregó la clase `hidden`. Los contenedores de flexbox se delegaron a un `<div>` hijo interno.
  - **Ciclo de Vida en JavaScript (`app.js`):**
    - `abrirComprobantePdf()` remueve la clase `hidden` de forma imperativa antes de llamar a `modal.showModal()`.
    - `cerrarVisorPdfModal()` limpia el `src` del iframe a `"about:blank"`, revoca el Blob URL activo, ejecuta `modal.close()` si está abierto y añade `hidden` a la lista de clases del diálogo.
    - Se agregaron escuchadores para eventos `click` y `touchend` en el botón "Volver" (`#btn-close-pdf-modal`), botón "X" de cierre superior (`#btn-close-pdf-modal-x`), botón rápido inferior (`#btn-quick-back-pdf-bottom`), evento nativo `cancel` (tecla Escape) y clic en el backdrop exterior del diálogo.
  - Suite de pruebas unitarias TDD Red-Green en `tests/pdf-viewer-exit-return.test.js` con 5/5 pruebas aprobadas (281/281 pruebas totales en verde en el proyecto).

- **Asociación de Proveedor con Cuenta Contable y Checkbox de Permanencia (Spec 056):**
  - **Sugerencia Automática en el Registro:** Al tipear o seleccionar un proveedor en el modal de transacciones (`#tx-input-supplier`), la app localiza el proveedor mediante búsqueda canónica/insensible a mayúsculas (`Calculations.buscarProveedorPorNombre`) y autoselecciona de inmediato su cuenta contable o subcuenta asociada (`category` y `categoryCode`) en `#tx-input-category`, así como su medio de pago habitual.
  - **Modificación Libre y Checkbox de Permanencia (`#tx-check-pin-supplier`):** El usuario puede modificar libremente la cuenta contable de la transacción para compras esporádicas o casuales. Un checkbox interactivo *"Recordar y fijar esta cuenta permanentemente para este proveedor"* controla la persistencia de la regla:
    - **Si está marcado (`true`):** Al guardar el movimiento, la asociación del proveedor en `state.suppliers` se actualiza inmediatamente a la nueva cuenta contable y código (`categoryCode`), actualizando su `updatedAt` (ISO), persistiendo en `Storage.saveSuppliers()` y sincronizando en segundo plano.
    - **Si está desmarcado (`false`):** La transacción puntual se registra en la cuenta elegida, pero el proveedor en el catálogo conserva intacta su asociación predeterminada previa (ej. comprar vestuario en *Tottus* sin alterar que su cuenta habitual sea *Alimentación / Supermercado*).
  - **Soporte Íntegro de Subcuentas Personalizadas:** El catálogo de cuentas del selector y del modal de proveedores (`openSupplierModal`) expone todas las cuentas y subcuentas creadas en el Plan de Cuentas (ej. *Doctor Simi* con *Medicinas Yaneth* `5.2.03.01`), garantizando emparejamiento exacto por código y nombre.
  - **Funciones Puras:** `Calculations.buscarProveedorPorNombre`, `Calculations.asociarProveedorConCuenta` y `Calculations.resolverActualizacionProveedor`.
  - Suite de pruebas unitarias TDD Red-Green en `tests/asociar-proveedor-cuenta-permanencia.test.js` con 6/6 pruebas aprobadas (276/276 pruebas totales del proyecto).

- **Ocultamiento de Numeración del Plan de Cuentas en Displays y Splash Screen Inicial "ContaPro" (Spec 055):**
  - **Ocultamiento Visual de Códigos en UI:** Se preservan íntegros los códigos (`acc.code`) y la jerarquía contable en la lógica interna, rollup y base de datos, pero se ocultan visualmente en todos los displays:
    - En la tabla del Catálogo Contable (`renderChartOfAccounts`), se remueve la columna `<th>Código</th>` y la celda `<td>` del código. La relación jerárquica se visualiza limpiamente mediante sangría e indicador gráfico `↳` junto a la insignia `Subcuenta`.
    - En los KPIs contables superiores se eliminan los prefijos numéricos (`Activos`, `Pasivos`, `Patrimonio`, `Ingresos`, `Gastos`).
    - En las secciones y títulos de clases contables se eliminan las insignias circulares numéricas y los textos "CLASE X:" (`ACTIVOS`, `PASIVOS`, `PATRIMONIO NETO`, `INGRESOS`, `GASTOS`).
    - En el selector de filtro por clase y en el modal de edición se eliminan los prefijos numéricos de las opciones y se oculta el campo de código contable en la UI (`class="hidden"`).
    - En los reportes de Balance General y Estado de Resultados se ocultan las etiquetas de código junto a los nombres de cuenta.
  - **Splash Screen Inicial "ContaPro" Tricolor:**
    - Se añade en `index.html` la pantalla de carga `#app-splash-screen` fijada en pantalla completa (`z-[9999]`) con fondo oscuro `bg-slate-950`.
    - Despliega en el centro y con tipografía grande y destacada la palabra **"ContaPro"**: "Con" en Amarillo (`#FACC15`), "ta" en Azul (`#2563EB`) y "Pro" en Rojo (`#DC2626`), acompañada de una barra tricolor y texto sutil de inicialización.
    - Al completar la evaluación inicial en `startApp()`, `dismissSplashScreen()` desvanece suavemente el splash screen (`opacity-0` con transición CSS) antes de dar paso a la pantalla principal o puerta de autenticación.
  - Suite de pruebas unitarias TDD Red-Green en `tests/hide-plan-codes-splash-contapro.test.js` con 5/5 pruebas aprobadas (270/270 pruebas totales del proyecto).

- **Footer Fijo Inferior y Optimización de Escala Visual en iPhone (Spec 054):**
  - **Fijación Inferior Permanente (`#app-footer`):** El pie de página se reubica fuera del contenedor scrolleable `<main>`, situándose como hermano posterior directo en la columna principal de la ventana. De este modo, la cabecera permanece fija arriba, las vistas scrollean en el centro y el footer permanece siempre visible y anclado al fondo de la pantalla sin moverse ni esconderse con el scroll del contenido.
  - **Zona Segura y Ergonomía Compacta:** Se mantiene la clase `.footer-safe` para respetar `env(safe-area-inset-bottom)` de iOS y se optimiza su padding a `py-2 sm:py-2.5 px-3 sm:px-4` con efecto backdrop blur sutil (`bg-white/95 dark:bg-slate-900/95`), impidiendo que reste espacio útil a las vistas.
  - **Escala Visual Móvil Optimizada en iPhone:** Para resolver la sobredimensión visual en iPhone, se establece en `styles.css` una escala base para viewports $\le 640\text{px}$ mediante `html { font-size: 14px; -webkit-text-size-adjust: 100%; text-size-adjust: 100%; }`. Esto compacta de forma natural fuentes, paddings, gaps y tarjetas en un 12.5% en móvil, brindando de inmediato la nitidez y proporción que el usuario lograba al reducir el zoom manualmente.
  - **Blindaje contra Auto-Zoom en Formularios iOS:** Se normaliza `font-size: 16px !important` en inputs, selects y textareas para pantallas $\le 640\text{px}$, impidiendo que iOS Safari fuerce auto-zoom al enfocar cualquier campo de texto.
  - **Adaptación en Inicio (`#auth-gate-screen`):** Se adapta el isotipo de bienvenida a `w-12 h-12 sm:w-14 sm:h-14` para una apertura armónica en smartphones.
  - Suite de pruebas unitarias TDD Red-Green en `tests/fixed-footer-mobile-scale.test.js` con 5/5 pruebas aprobadas (265/265 pruebas totales del proyecto).

- **Sistema de Licenciamiento Personal Offline, Trial de 7 Días e Integración Halterofilia (Spec 053):**
  - **Filosofía Offline y Zero-Knowledge:** La validación de licencias y el cómputo del período de prueba se ejecutan 100% de manera local y en el navegador del usuario, sin llamadas a endpoints remotos ni servidores de licencias de terceros.
  - **Identificador de Dispositivo (`finance_device_id`):** Generado de forma persistente (`dev_<uuid_o_random>`) en el primer inicio y almacenado en `Storage`. Cada solicitud de licencia queda matemáticamente amarrada al identificador del dispositivo.
  - **Evaluación Gratuita de 7 Días:** Al abrir la aplicación por primera vez se estampa `finance_trial_start_date` (`Date.now()`). Durante 7 días continuos (`604.800.000 ms`), el usuario goza del 100% de las funcionalidades sin restricciones.
  - **Modal de Bloqueo Infranqueable (`#modal-trial-lock`):** Si transcurren los 7 días sin haber registrado un token legítimo, la aplicación despliega un `<dialog>` bloqueante no descartable (`modal.oncancel = (e) => e.preventDefault()`), impidiendo operar hasta ingresar el token de activación.
  - **Cadena Canónica y Canal WhatsApp:** Tanto en el modal de bloqueo como en Configuración se expone la cadena `REQ|<DeviceID>|<correo>` con botón de copia en un clic y enlace directo preformateado a WhatsApp (`+56933395447`).
  - **Validación Criptográfica Local (SHA-256):** El token emitido por la app externa *"Halterofilia Pro - Administrador de Licencias"* es validado mediante Web Crypto API (`crypto.subtle`) o `node:crypto` con la sal secreta maestra `"Halterofilia-SuperSecret-Salt-2026"`. Soporta licencias perpetuas (`exp: -1` o $\ge 9999$ días) y temporales.
  - **Indicadores Visuales en la UI:** Badge reactivo en la cabecera móvil y desktop (`#header-license-badge-container`), y sección de gestión y activación en Configuración (`#settings-license-section`). Visible permanentemente tanto en pantallas móviles verticales (iPhone portrait sin `hidden sm:flex`) con texto compacto (`Trial: Xd` / `Activa`), como en pantallas de escritorio y modo apaisado / horizontal (`Trial: Xd restantes` / `Licencia Activa`).
  - Suite de pruebas unitarias TDD Red-Green en `tests/licensing-trial-halterofilia.test.js` con 8/8 pruebas aprobadas (260/260 pruebas totales del proyecto).

- **Totalización Jerárquica de Cuentas Padre en el Plan de Cuentas (Rollup) (Spec 052):**
  - **Consolidación Jerárquica Bottom-Up:** En `Calculations.obtenerCatalogoPlanCuentas`, toda cuenta que posea subcuentas (enlazadas por `parentCode` o prefijo de código `parent.code + "."`) totaliza automáticamente la sumatoria de los montos de sus cuentas hijas:
    - Cuentas nominales (Clases 4 y 5): `parent.periodMovement = parent_directo.periodMovement + sum(hijos.periodMovement)`.
    - Cuentas de balance (Clases 1, 2 y 3): `parent.balance = parent_directo.balance + sum(hijos.balance)`.
    - Ejemplo: si una cuenta padre tiene 3 hijos con valores 1, 2 y 3, la cuenta padre refleja exactamente 6 (más movimientos directos si existieran).
  - **Consolidación Multinivel:** El cálculo se procesa en orden de profundidad decreciente, consolidando sub-subcuentas en sus padres inmediatos y sucesivamente hacia las cuentas raíz.
  - **Blindaje contra Doble Contabilización en Resúmenes:** En `Calculations.calcularResumenPlanCuentas`, los totales de cada clase suman únicamente las cuentas raíz principales (que ya totalizan a sus hijas), impidiendo que el total general de la clase duplique el monto.
  - **Blindaje en Balance General:** En `Calculations.generarBalanceGeneral`, se ignoran cuentas padre consolidadas para evitar duplicaciones con las cuentas financieras y subcuentas imputables.
  - Suite de pruebas unitarias TDD Red-Green en `tests/plan-accounts-hierarchical-rollup.test.js` con 5/5 pruebas aprobadas (252/252 pruebas totales del proyecto).

- **Sincronización Bidireccional Determinista del Plan de Cuentas (LWW con Timestamp `updatedAt`) (Spec 051):**
  - **Resolución Last-Write-Wins (LWW) en Plan de Cuentas:** Incorporación del campo `updatedAt` (ISO 8601) en cada cuenta y subcuenta del plan (`AccountPlanItem`) al crearse o editarse en `openPlanAccountModal`.
  - **Fusión Bidireccional Inteligente (`fusionarEstadoContable`):** En lugar de la sobreescritura local incondicional previa, se comparan las marcas temporales `local.updatedAt` vs `remote.updatedAt`. Si la versión remota es posterior o posee timestamp frente a una local sin él, se adoptan los atributos remotos actualizados y se activa la bandera `hasPlanAccountsUpdated = true`.
  - **Detección Activa de Cambios Remotos:** `hasChangesFromRemote` incluye `hasPlanAccountsUpdated`, disparando el refresco del catálogo en pantalla y la persistencia en `localStorage`.
  - **Disparador Seguro de Sincronización:** Tanto la creación/edición como la eliminación de cuentas del plan ahora invocan `triggerAutoSync({ notify: false })`, beneficiándose de la cola desatendida y control de concurrencia.
  - **Unificación de Cuenta `5.1.01`:** La cuenta `5.1.01` adopta el nombre canónico `"Alquileres, Gastos Comunes, Jardinería, Reparaciones"` con timestamp actualizado tanto en el PC como en la nube y el teléfono.
  - Suite de pruebas unitarias TDD Red-Green en `tests/plan-accounts-sync-lww.test.js` con 4/4 pruebas aprobadas (247/247 pruebas totales del proyecto).

- **Blindaje contra Stop-Words y Coherencia de Clase en Asignación de Movimientos al Plan de Cuentas (Spec 050):**
  - **Exclusión de Palabras Genéricas (Stop-Words):** La función `matchCategory` en `obtenerCatalogoPlanCuentas` filtra palabras vacías (`"otros"`, `"otras"`, `"para"`, `"como"`, `"todo"`, `"este"`, etc.), impidiendo que categorías genéricas como *"Otros Ingresos"* contaminen erróneamente subcuentas específicas como *"Productos para la Piel, Cremas, Perfumes y otros"* (`5.6.02.03`).
  - **Coherencia Estricta de Clase:** Un movimiento de tipo `expense` (Gasto) con `categoryCode` de Clase 4 (Ingresos) no intenta compararse por similitud en subcuentas de Clase 5; en caso de falta de código válido, se deriva a Gastos Imprevistos/Varios (`5.7.01`).
  - **Saneamiento Realizado en Firestore y Local:**
    - `TX-1795644643983` ($10.930, "Muni Mercado", Tottus S.A.): Reclasificada a `5.2.01.01 Supermercado`.
    - `TX-1795824079087` ($5.997, "Adornos Navideños"): Reclasificada a `5.1.01.04 Reparaciones Casa`.
    - Cuentas `5.1.01` ("Luz") y `5.6.02.03` ("Productos para la Piel...") reflejan saldo exacto de **$0** al no poseer movimientos vivos asociados.

- **Menú Contextual con CRUD y Duplicación de Movimientos en Cuentas y Billeteras (Spec 049):**
  - **Interacción Multi-Dispositivo (Decisión 1.a):** Permite invocar el menú contextual flotante `#tx-context-menu` mediante clic derecho (`contextmenu`) en PC, pulsación prolongada (*long press* $\ge 500\text{ms}$) en móviles/tablets y botón de acciones dedicado (`...` con clase `.btn-tx-actions-menu`) en la nueva columna de acciones.
  - **Alcance Homogéneo (Decisión 2.a):** Se habilita tanto en la vista de **Detalle de Cuenta & Movimientos** (`#view-account-detail`) dentro de "Cuentas y Billeteras" como en el libro global de **Movimientos** (`#view-transactions`).
  - **Operaciones CRUD Integrales y Duplicación (Decisión 3.Si):** El menú incorpora acciones directas:
    - ✏️ **Editar Movimiento:** Abre `openTransactionModal(tx.type, tx)` cargando el registro.
    - 📑 **Duplicar Registro:** Abre la planilla en modo duplicado (fecha de hoy, comprobante limpio y listo para editar/guardar sin alterar original).
    - 📄 **Ver Factura / Boleta (PDF):** Abre el visor in-app (Spec 047) si la transacción posee comprobante.
    - ➕ **Nuevo Movimiento:** Abre la planilla con la cuenta activa preseleccionada.
    - 🗑️ **Eliminar Movimiento:** Ejecuta `solicitarEliminarTransaccion(tx.id)` con confirmación y recálculo contable.
  - **Posicionamiento Adaptativo y Cierre:** Ajusta automáticamente sus coordenadas al tamaño del viewport para nunca desbordar la pantalla, cerrándose al hacer clic fuera, scroll o presionar `Escape`.

- **Opción de Duplicar Movimiento en Modal de Edición (Spec 048):**
  - **Desvinculación Segura de ID:** Al visualizar o editar cualquier transacción (gasto, ingreso, transferencia o split) en el modal `openTransactionModal`, el botón `#btn-duplicate-tx` desvincula la referencia al movimiento original (`txToEdit = null`), asegurando que al enviar el formulario se genere una entidad con nuevo ID (`TX-...`) insertada mediante `unshift` sin alterar ni sobrescribir el registro original.
  - **Fecha del Día por Defecto (Decisión 1.a):** El campo de fecha se inicializa con la fecha actual del día (`YYYY-MM-DD`), manteniéndose 100% editable por el usuario.
  - **Limpieza de Comprobante Adjunto (Decisión 2.b):** Se limpian `invoicePdf` e `invoiceName` (`null`) y se oculta el contenedor de preview para evitar arrastrar facturas ajenas y permitir adjuntar un nuevo comprobante si aplica.
  - **Preservación de Concepto (Decisión 3.a):** Se mantiene exactamente la descripción original para agilidad en gastos frecuentes.
  - **Función Pura de Clonación:** Se implementa `Calculations.clonarMovimiento(txOriginal, opciones)` con soporte completo para clonación de partidas en movimientos divididos (`splitLines`).
  - **Recálculo Contable Integral:** Al guardar la nueva transacción duplicada, se ejecutan `recalcularBalancesCuentas` y `sincronizarPresupuestosConTransacciones`, persistiendo en `Storage` y sincronizando a Firestore.

- **Visor Integrado de Comprobantes PDF (In-App PDF Viewer Modal) con Retorno Garantizado en iOS / iPhone (Spec 047):**
  - **Problema en iOS PWA:** En iPhones y iPads ejecutando la PWA en modo pantalla completa / Standalone (agregada a la pantalla de inicio), no existen barras de navegación, pestañas ni botón "Atrás" del navegador Safari. La implementación previa con `window.open` o navegación directa a `data:application/pdf` abría el PDF nativo ocupando toda la pantalla y atrapaba al usuario sin posibilidad de regresar a la aplicación, obligándolo a cerrar y reiniciar la app.
  - **Solución Arquitectural In-App:** Se reemplaza la apertura en ventana externa por un modal nativo en el DOM (`<dialog id="modal-pdf-viewer">`) con cabecera fija (*sticky*), botón de retorno prominente `#btn-close-pdf-modal` con tamaño táctil $\ge 44\text{px}$, nombre del archivo (`#pdf-modal-filename`), botón de descarga directa (`#btn-download-pdf-modal`), botón para compartir mediante Web Share API (`#btn-share-pdf-modal`), barra de salida flotante inferior (`#btn-quick-back-pdf-bottom`) y renderizado mediante `<iframe>` (`#pdf-viewer-frame`).
  - **Gestión de Memoria y Rendimiento:** La apertura convierte el `dataUrl` base64 a un objeto `Blob` y genera un `blob:` URL local mediante `URL.createObjectURL()`, evitando la sobrecarga de strings base64 pesados en WebKit. Al cerrar el modal con `cerrarVisorPdfModal()`, se revoca inmediatamente el Blob URL con `URL.revokeObjectURL()` y se limpia el `src` del iframe a `about:blank`, evitando fugas de memoria.
  - **Soporte Universal en Vistas:** Se asegura la vinculación tanto en la tabla principal de Movimientos (`renderTransactions`) como en la tabla de Detalle de Cuenta (`renderAccountDetailView`).

- **Dinamismo Estricto de Cuentas Nominales y Purgado de Saldos Residuales (Spec 046):**
  - **Naturaleza Contable Nominal (Clases 4 y 5):** Las cuentas de Ingresos (Clase 4) y Gastos (Clase 5) son transitorias de resultados. No poseen saldos iniciales ni estáticos. Su movimiento del período (`periodMovement`) se calcula **estricta y dinámicamente** sumando las transacciones reales vivas del período.
  - **Neutralización de Residuos:** `obtenerCatalogoPlanCuentas` y `fusionarEstadoContable` fuerzan `periodMovement = 0` y `balance = 0` para cuentas de Clases 4 y 5 antes de acumular transacciones, descartando cualquier valor congelado histórico (como los $35.000 demo en `5.3.01` y $408.000 demo en `5.1.01`).
  - **Prioridad por Código Contable:** La asignación de movimientos prioriza `tx.categoryCode` exacto antes de realizar búsquedas por nombre difuso de categoría.
  - **Saneamiento Automático:** Se implementa `Calculations.sanearCuentasPlanNominales()` ejecutado en `loadStateFromStorage` y sincronizado a Firestore.

- **Botón y Vista Dedicada para Base de Datos en la Nube (Spec 045):**
  - **Modularización Completa de Configuración:** Siguiendo la línea de las Specs 043 y 044, se reemplazó el formulario embebido de Firebase Cloud Firestore en `#view-settings` por una tarjeta de acceso `#settings-cloud-db-section` con el botón `#btn-settings-open-cloud-db` (`data-nav-view="cloud-db"`).
  - **Vista Dedicada `#view-cloud-db`:** Centraliza en pantalla completa la gestión de credenciales (Project ID, Web API Key, Auth Domain, Storage Bucket), botones de prueba, respaldo, sincronización y descarga forzada (`force-pull`). Incluye botón de retorno "Volver a Configuración" (`data-nav-view="settings"`).
  - **Sub-vista Asociada:** `switchView` mantiene activo el menú de "Configuración" en la barra lateral mientras el usuario opera en `cloud-db`.

- **Modularización de Configuración y Retiro de Supabase (Spec 044):**
  - **Retiro de Opción Supabase:** Se eliminó de la interfaz de usuario de Configuración (`#view-settings`) el formulario/bloque "Conexión a Base de Datos Real (Supabase PostgreSQL)", consolidando la nube únicamente a través de Firebase Firestore (`mi-propia-contabilidad`).
  - **Navegación Modular por Botones a Vistas Dedicadas:** Las tablas embebidas que sobrecargaban la vista de Configuración se reemplazaron por tarjetas de acceso con botones dedicados:
    1. *Monedas Soportadas y Tasas de Cambio:* Botón `#btn-settings-open-currencies` (`data-nav-view="currencies"`) que abre la vista `#view-currencies`.
    2. *Directorio de Proveedores / Beneficiarios:* Botón `#btn-settings-open-suppliers` (`data-nav-view="suppliers"`) que abre la vista `#view-suppliers`.
  - **Retorno Intuitivo y Mapeo de Subvistas:** Ambas vistas dedicadas cuentan con botón de "Volver a Configuración" (`data-nav-view="settings"`) y `switchView` mantiene activo y resaltado el ítem de "Configuración" en la barra lateral mientras se navega en `chart-of-accounts`, `currencies` y `suppliers`.

- **Reubicación de "Plan de Cuentas" del Menú Principal a "Configuración" (Spec 043):**
  - **Simplificación del Menú Principal:** Se retira el botón de "Plan de Cuentas" (`chart-of-accounts`) de la navegación lateral principal (`#sidebar nav`), dejando únicamente los accesos operativos cotidianos: Dashboard, Cuentas & Billeteras, Movimientos, Presupuestos & Metas, Reportes y Configuración.
  - **Tarjeta Dedicada en Configuración:** En la vista de Configuración (`#view-settings`), se incorpora la sección `#settings-plan-accounts-section` con icono representativo, badge "Clases 1 a 5 · CRUD", descripción y botones interactivos (`#btn-settings-open-chart` y enlace) para acceder al catálogo maestro contable.
  - **Navegación Coherente y Botón de Retorno:** Al abrir el Plan de Cuentas desde Configuración, `switchView` marca activo el menú "Configuración" en el sidebar. En la barra de herramientas de `renderChartOfAccounts`, se añade el botón "Volver a Configuración" (`data-nav-view="settings"`) para regresar con un solo clic.
  - Actualización de versión del Service Worker a `contapersonal-v26` en `sw.js`.
  - Suite de pruebas unitarias TDD Red-Green en `tests/plan-accounts-in-settings.test.js` con 4/4 pruebas aprobadas (210/210 pruebas totales del proyecto).

- **Sincronización LWW de Divisas, Coherencia de Patrimonio Neto y Pull Periódico Multi-Dispositivo (Spec 042):**
  - **Resolución de la Discrepancia de $46.150.000$ CLP en Patrimonio Neto:**
    - Causa identificada: Cuentas en Bitcoin (`Ledger BTC` $0.45$ BTC + `Binance BTC` $0.26$ BTC = $0.71$ BTC). Con BTC a $65.000.000$ CLP/BTC en la PC, su valor era $0.71 \times 65.000.000 = \$46.150.000$ CLP, dando un Patrimonio Neto de $\$291.234.129$ CLP. En el teléfono móvil, la divisa BTC figuraba con tasa $0$ (o demo $10^{-8}$), arrojando $\$245.084.129$ CLP ($\$291.234.129 - \$46.150.000$).
    - En `fusionarEstadoContable`, las divisas locales sobrescribían ciegamente las remotas sin comparar `updatedAt`, y `hasChangesFromRemote` omitía la verificación de divisas.
    - Se implementó resolución Last-Write-Wins (LWW) en divisas: la marca `updatedAt` más reciente prevalece, y en caso de empate o ausencia, tasas reales configuradas ($> 10^{-6}$) vencen sobre valores demo o nulos. Se activa `hasCurrenciesUpdated` e integra en `hasChangesFromRemote`.
    - En `app.js` (`triggerAutoSync`), se asegura la persistencia en `Storage.saveCurrencies` de la tabla de monedas fusionada.
  - **Sondeo Periódico en Segundo Plano (Live Multi-Dispositivo):**
    - Se agregó en `app.js` un intervalo periódico cada 20 segundos (`setInterval`) que ejecuta `triggerAutoSync({ notify: false })` mientras la ventana está activa (`!document.hidden`). De este modo, los nuevos movimientos registrados en el teléfono aparecen automáticamente en la pantalla de la PC sin que el usuario tenga que recargar la página o cambiar de pestaña.
  - **Protección Dura contra la Cuota 1MB de Cloud Firestore:**
    - Se ajustó el umbral de `sanearWorkspaceParaNube` a 700.000 bytes (en `financeCalculations.js` y `dbAdapter.js`), compensando el overhead de serialización REST de Firestore y garantizando que el documento jamás sea rechazado con error HTTP 400.
  - **Consolidación en la Nube:** Restauración y consolidación de las 23 cuentas, 8 transacciones, 4 proveedores y divisas en `workspaces/KI6tXa4E2WP6o9LBOi7yvuwO9J73` y `workspaces/main`.
  - Actualización de versión del Service Worker a `contapersonal-v25` en `sw.js`.
  - Suite de pruebas unitarias TDD Red-Green en `tests/currency-sync-networth.test.js` con 5/5 pruebas aprobadas (206/206 pruebas totales del proyecto).

- **Fiabilidad de Sincronización Multi-Transacción Móvil y Deduplicación Estricta de Proveedores (Spec 041):**
  - **Deduplicación Canónica de Proveedores:**
    - `Calculations.canonicalizarNombreProveedor(name)`: Transforma cualquier denominación comercial a una clave canónica sin tildes/diacríticos (NFD), sin puntuación, sin sufijos legales o societarios (`S.A.`, `SpA`, `Ltda.`, `Limitada`, `EIRL`, `Inc`, `LLC`, `SA`) y con espacios normalizados (ej. `"Supermercados Líder S.A."` $\rightarrow$ `"supermercados lider"`, `"Líder"` y `"Lider"` $\rightarrow$ `"lider"`).
    - `Calculations.deduplicarProveedores(suppliersList)`: Consolida listas de proveedores fusionando registros que compartan clave canónica o ID, reteniendo el nombre de mejor formato, acumulando categoría contable/método de pago/notas y adoptando la marca `updatedAt` más reciente.
    - `Calculations.fusionarEstadoContable`: Indexa proveedores tanto por ID como por nombre canónico. Si un dispositivo crea un proveedor con ID distinto para el mismo comercio, se fusionan en un único registro sin crear duplicados.
    - Formularios (`form-new-tx` y `openSupplierModal`) y carga inicial (`loadStateFromStorage`): Evalúan la clave canónica antes de insertar un nuevo proveedor, enriqueciendo los existentes y saneando proactivamente la base de datos local ante duplicados históricos preexistentes.
    - Extracción OCR / Foto: Si la lectura del comprobante detecta un proveedor que coincide canónicamente con uno existente, adopta de inmediato el nombre preferido registrado por el usuario.
  - **Fiabilidad en Sincronización Móvil a PC:**
    - **Cola de Sincronización Desatendida (`hasPendingSync`):** En `triggerAutoSync`, cuando se registran múltiples transacciones en rápida sucesión en el móvil mientras una sincronización previa está en curso (`isSyncing === true`), se activa `hasPendingSync = true`, disparando automáticamente la sincronización pendiente al culminar la anterior para asegurar que ningún movimiento quede rezagado.
    - **Protección y Saneamiento contra Cuota 1MB de Cloud Firestore:**
      - Compresión fotográfica optimizada en cámara (`convertirFotoAPdf`) a dimensión máxima 800px y calidad JPEG 0.58, produciendo comprobantes de 30-50KB con total legibilidad.
      - `Calculations.sanearWorkspaceParaNube(workspaceData, maxBytes = 900000)`: Integrado en `DbAdapter.saveRemoteWorkspace`, recorta progresivamente los comprobantes pesados (`invoicePdf`) de transacciones antiguas si el JSON total excede 900KB, preservando intactos el nombre de archivo (`invoiceName`), proveedor, montos y metadatos contables para garantizar que Cloud Firestore jamás rechace el documento por exceso de tamaño (límite 1MB).
      - Validación estricta del resultado de guardado en `DbAdapter.syncBidirectional` reportando fallos reales sin falsos positivos de sincronización.
  - Actualización de versión del Service Worker a `contapersonal-v24` en `sw.js`.
  - Suite de pruebas unitarias TDD Red-Green en `tests/sync-transactions-suppliers-dedup.test.js` con 6/6 pruebas aprobadas (201/201 pruebas totales del proyecto).

- **Reconocimiento Facial, Validación de Usuario Nuevo por Correo y Renombrado a Configuración (Spec 040):**
  - **Reconocimiento Facial Híbrido (WebAuthn Platform + Escáner Cámara):** En el Auth Gate (`#auth-gate-screen`) se habilita el botón `#btn-gate-biometric-login` que permite desbloquear la aplicación mediante Face ID / Windows Hello Face (vía WebAuthn nativo) o mediante el escáner facial interactivo `#modal-face-scanner` con cámara frontal, óvalo de encuadre y animación holográfica. En Configuración se añade la tarjeta para vincular/desvincular la credencial biométrica (`Storage.saveBiometricCredential`).
  - **Validación Obligatoria de Nuevos Usuarios por Correo Electrónico:** Al registrarse (`signUpUser`), la app dispara automáticamente `DbAdapter.sendEmailVerification` vía Firebase Auth REST API (`sendOobCode` con `requestType: "VERIFY_EMAIL"`). El acceso a la contabilidad permanece restringido mientras el correo figure sin confirmar (`emailVerified: false`), desplegando el panel `#gate-email-verification-panel` con botones para comprobar en vivo (`#btn-check-email-verification` vía `lookupUserData`) y reenviar el enlace (`#btn-resend-verification-email`).
  - **Renombrado Definitivo a "Configuración":** El menú lateral y el encabezado reemplazan la etiqueta y título "Base de Datos & Ajustes" por "Configuración", unificando bases de datos, monedas, proveedores, biometría y respaldos bajo una denominación estándar y clara.
  - Suite de pruebas unitarias TDD Red-Green en `tests/facial-email-config.test.js` con 5/5 pruebas aprobadas (195/195 pruebas totales del proyecto).

- **Archivo de Proveedores / Beneficiarios y Autocompletado Inteligente en Movimientos (Spec 039):**
  - **Catálogo Maestro de Proveedores:** Conversión del campo de texto libre a un directorio estructurado con modelo `Supplier` (`id`, `name`, `category`, `categoryCode`, `paymentMethod`, `notes`, `createdAt`, `updatedAt`).
  - **Autocompletado con `<datalist id="suppliers-datalist">`:** El input `#tx-input-supplier` en el modal de transacciones se vincula a un datalist reactivo generado desde `state.suppliers`. Al seleccionar o tipear un comercio conocido, sugiere y autoselecciona automáticamente la categoría de gasto habitual y el medio de pago asociado.
  - **Auto-Registro Desatendido y Auto-Extracción:** Al guardar cualquier movimiento con un proveedor no registrado, la aplicación lo incorpora automáticamente al archivo de proveedores. Si el usuario ya cuenta con movimientos históricos, se realiza una auto-extracción inicial con `Calculations.extraerProveedoresDesdeTransacciones` deduciendo la categoría y forma de pago más habitual.
  - **Directorio de Gestión en Configuración:** Incorporación de tabla interactiva en Settings (`#settings-suppliers-table-body`) con modal para crear/editar (`openSupplierModal`), eliminar (`eliminarProveedor`), y contador en vivo.
  - **Sincronización Bidireccional y Lápidas:** Fusión determinista LWW en `fusionarEstadoContable`, persistencia aislada por UID en `Storage`, lápidas `deletedSuppliers` para evitar resurrección y sincronización transparente con Cloud Firestore.
  - Suite de pruebas unitarias TDD Red-Green en `tests/suppliers-catalog.test.js` con 6/6 pruebas aprobadas (190/190 pruebas totales del proyecto).

- **Columna Explícita de Proveedor/Beneficiario en Libro de Movimientos y Detalle de Cuenta (Spec 038):**
  - **Cabecera y Tablas:** Incorporación de la columna `<th>Proveedor / Beneficiario</th>` en `#transactions-table` (`index.html`) y en la tabla de Detalle de Cuenta (`view-account-detail`), brindando visibilidad inmediata al comercio, emisor o beneficiario de la transacción.
  - **Celdas Dedicadas:** En `renderTransactions()` y `renderAccountDetailView()`, cada movimiento despliega su celda `<td>` con icono de comercio (`store`) y texto truncado con tooltip completo, o un guión estilizado `—` cuando no aplica.
  - **Buscador Multicampo:** `Calculations.filtrarTransacciones()` en `financeCalculations.js` evalúa en vivo `tx.supplier`, permitiendo al usuario filtrar movimientos instantáneamente al tipear el nombre del proveedor en `#tx-search` o en el buscador de la cuenta.
  - Suite de pruebas unitarias TDD Red-Green en `tests/transactions-supplier-column.test.js` con 4/4 pruebas aprobadas (184/184 pruebas totales del proyecto).

- **Replicación Fiable Multi-Dispositivo de Saldos de Cuentas y Forzado de Descarga desde la Nube (Spec 037):**
  - **Conciliación Inteligente en Empate de Timestamps:** En `fusionarEstadoContable`, ante empate o ausencia de `updatedAt` individual entre cuentas con saldo diferente:
    1. Si el saldo local es $0$ y el saldo remoto es no nulo (`localInitial === 0 && remoteInitial !== 0`), se adopta la cuenta remota (`hasAccountsUpdated = true`), garantizando que dispositivos secundarios (móviles/teléfonos) adopten inmediatamente los saldos configurados en la PC.
    2. Si el timestamp del documento de workspace remoto es más reciente que el local (`remoteWsTime > localWsTime`), se adopta la versión remota.
    3. Si la cuenta local posee un saldo recién editado en el dispositivo activo y el remoto es $0$, se preserva la versión local (blindaje de Spec 036).
  - **Robustez de Red en `fetchRemoteWorkspace`:** Cuando `fetch` experimenta fallas de red, timeouts o errores HTTP distintos de 404, retorna un objeto `{ error: true, message: ... }` en vez de `null`. `DbAdapter.syncBidirectional` detecta el error y aborta inmediatamente sin ejecutar `saveRemoteWorkspace`, impidiendo que reconexiones móviles o caídas de señal sobrescriban la nube con datos locales vacíos.
  - **Función de Descarga Forzada (`DbAdapter.forcePullFromRemote`):** Permite a los usuarios desde la sección de Configuración (`#btn-firebase-force-pull`) forzar una descarga completa del estado almacenado en Firestore, recalculando automáticamente todos los saldos y actualizando la interfaz y el almacenamiento local al instante.
  - **Consistencia en Mutación de Cuentas:** `openAccountModal`, `openAccountEditModal` y `solicitarEliminarCuentaFinanciera` ahora invocan `triggerAutoSync({ notify: false })` en lugar de llamadas directas desatendidas a `DbAdapter.syncBidirectional()`, asegurando sincronización ordenada con control de concurrencia (`isSyncing`).
  - **Caché PWA:** Actualizada la versión del Service Worker a `contapersonal-v20` en `sw.js` con activación inmediata para invalidar cachés antiguas en iPhone / iOS Safari.
  - Suite de pruebas unitarias TDD Red-Green en `tests/account-sync-mobile.test.js` con 6/6 pruebas aprobadas (180/180 pruebas totales del proyecto).

- **Blindaje de Saldos Locales contra Sobreescritura en Sincronización y Precisión Decimal Cripto (Spec 036):**
  - **Eliminación de Fallback Global en Timestamps:** En `fusionarEstadoContable`, se eliminó el fallback que asignaba erróneamente `remote.updatedAt` del documento completo a cuentas remotas individuales sin marca de tiempo, evitando que cuentas remotas obsoletas de saldo $0$ parecieran más recientes que la edición local activa.
  - **Precedencia Local Estricta en Empates:** Ante ausencia o empate de marcas de tiempo (`localTime >= remoteTime`), la versión local prevalece íntegramente (`{ ...a, ...existing }`), garantizando que modificaciones locales recién guardadas por el usuario (ej. $0.45$ BTC en Ledger) jamás sean reemplazadas por saldos antiguos de la nube durante el auto-sync.
  - **Soporte de Precisión Decimal para Criptomonedas:** `formatMoney` en `app.js` identifica divisas cripto (`BTC`, `ETH`, `SAT` o con `isCrypto`) y permite hasta 8 decimales (`maximumFractionDigits: 8`) sin truncar a 2 decimales ni redondear importes fraccionarios a cero.
  - Suite de pruebas unitarias TDD Red-Green en `tests/crypto-balance-protection.test.js` con 4/4 pruebas aprobadas (174/174 pruebas totales del proyecto).

- **Sincronización Multi-Dispositivo con Precedencia Temporal y Replicación Íntegra de Saldos (Spec 035):**
  - **Resolución Last-Write-Wins (LWW) en Cuentas y Entidades:** Incorporación del campo `updatedAt` (ISO 8601) en cada cuenta financiera (`Account`) al crearse (`crearCuentaObjeto`) o editarse (`openAccountEditModal`), así como en transacciones, presupuestos y metas.
  - **Fusión Bidireccional Inteligente (`fusionarEstadoContable`):** Cuando una cuenta existe en el dispositivo local y en la nube remota, se comparan sus marcas temporales. Si la versión remota es posterior (o posee `updatedAt` ante una local sin él), la versión remota y su nuevo saldo inicial prevalecen íntegramente. Si ambas carecen de timestamp y los saldos difieren, se adopta el saldo remoto actualizado desde la nube.
  - **Recálculo Atómico y Detección Exhaustiva:** Los balances actuales (`currentBalance`) se reconstruyen deterministamente a partir del saldo inicial resuelto y las transacciones mediante `recalcularBalancesCuentas`. `hasChangesFromRemote` detecta activamente mutaciones en cuentas existentes (`hasAccountsUpdated`), permitiendo que dispositivos secundarios (como iPhone o PC) refresquen su interfaz de inmediato y notifiquen al usuario con *"Sincronización exitosa: saldos y datos actualizados desde la nube."*
  - Suite de pruebas unitarias TDD Red-Green en `tests/account-balance-sync.test.js` con 6/6 pruebas aprobadas (170/170 pruebas totales del proyecto).

- **Extracción Automática de Datos desde Comprobantes PDF / Fotos y Autocompletado (Spec 034):**
  - **Lectura Inteligente de Comprobantes Digitales y Escaneados:** Integración cliente-side de `PDF.js` (para PDFs con flujo de texto digital) y `Tesseract.js` (para OCR de fotos y comprobantes escaneados sin capas de texto nativo), procesando directamente en el navegador del usuario sin enviar archivos a servidores externos ni incurrir en costos de APIs terceras.
  - **Funciones Puras de Detección Semántica (`financeCalculations.js`):**
    - `parsearFechaComprobante(texto)`: Reconoce fechas numéricas (`DD/MM/YYYY`, `DD-MM-YYYY`, `YYYY-MM-DD`) y textuales en español (*23 de noviembre de 2026*), convirtiendo a formato estándar `YYYY-MM-DD`.
    - `parsearMontoComprobante(texto)`: Identifica palabras clave de total (`TOTAL A PAGAR`, `TOTAL VENTA`, `MONTO TOTAL`, `TOTAL:`) descartando subtotales para extraer el valor final con exactitud matemática.
    - `inferirProveedorComprobante(texto)`: Identifica proveedores y cadenas habituales chilenas e internacionales (*Enel*, *CGE*, *Aguas Andinas*, *Líder*, *Walmart*, *Falabella*, *Ripley*, *Copec*, *Shell*, *Jumbo*, *Santa Isabel*, *Uber*, etc.) y detecta razones sociales (*S.A.*, *SpA*, *Ltda.*).
    - `inferirMedioPagoComprobante(texto)`: Identifica `debit`, `credit`, `transfer` o `cash`.
    - `inferirCategoriaComprobante(texto, proveedor, catalogo)`: Mapea términos del comprobante hacia cuentas de gastos (Clase 5) del Plan de Cuentas activo.
    - `extraerDatosDesdeTextoComprobante(texto, catalogo)`: Consolida los 5 campos en un único objeto estructurado.
  - **Autocompletado Reactivo con Banner de Validación:** Al adjuntar un PDF o tomar una foto en el modal de transacciones, los campos del formulario (`#tx-input-date`, `#tx-input-amount`, `#tx-input-supplier`, `#tx-input-method`, `#tx-input-category` y `#tx-input-desc`) se autocompletan instantáneamente y se despliega el banner `#tx-auto-extracted-banner` para que el usuario revise y confirme antes de guardar en la base de datos y Firestore.
  - Suite de pruebas unitarias TDD Red-Green en `tests/pdf-data-extraction.test.js` con 7/7 pruebas aprobadas (164/164 pruebas totales del proyecto).

- **Registro de Proveedor, Factura/Boleta PDF y Conversión de Fotos en Transacciones (Spec 033):**
  - **Campo Proveedor en Base de Datos y Modelo (`supplier`):** Incorporación de columna `supplier TEXT` en `schema.sql` y campo reactivo en el objeto `Transaction`. En el formulario de movimientos se integra el campo interactivo `#tx-input-supplier`, normalizado mediante la función pura `Calculations.normalizarProveedor`, permitiendo asociar compras y gastos al comercio o beneficiario correspondiente (ej. *Supermercado Líder*, *Enel*, *Falabella*).
  - **Campo Factura/Boleta en Base de Datos y Modelo (`invoicePdf` / `invoiceName`):** Incorporación de columnas `invoice_pdf TEXT` e `invoice_name TEXT` en `schema.sql` y persistencia en `localStorage` y Cloud Firestore (`workspaces/{uid}`). En el Libro de Movimientos y Detalle de Cuenta se presenta el botón interactivo `.btn-view-invoice` con icono PDF para abrir o descargar el documento.
  - **Captura con Cámara y Conversión Óptima a PDF:** Desde el modal de movimientos, el botón "Tomar Foto" (`#btn-camera-invoice`) activa la cámara con `capture="environment"`. La imagen se redimensiona en canvas (máximo 1200px con compresión JPEG 0.75) reduciendo un peso típico de cámara de 8-10MB a menos de 200KB, y se compila a PDF con jsPDF o contenedor estándar antes de adjuntarse a la transacción, garantizando total legibilidad sin saturar cuotas de almacenamiento.
  - Suite de pruebas unitarias TDD Red-Green en `tests/proveedor-factura-pdf.test.js` con 6/6 pruebas aprobadas (157/157 pruebas totales del proyecto).
- **Header de Aplicación en 2 Líneas para Ergonomía Móvil y Zonas Seguras (Spec 032):**
  - **Estructura en Dos Líneas (`flex-col`):** La barra superior `<header>` se organiza verticalmente en dos filas independientes para evitar saturación horizontal y cortes en pantallas reducidas de smartphones (iPhone):
    1. **Línea 1 (Superior):** Aloja la identidad corporativa permanente (*ContaPersonal — Finanzas Personales*) con isotipo a la izquierda y el widget de sesión/usuario (`#auth-user-widget`) a la derecha.
    2. **Línea 2 (Inferior):** Aloja el contexto de la vista activa (`#page-title` y `#page-subtitle` ahora visibles en móvil) a la izquierda, y los botones de acción rápida (`#btn-quick-sync`, `#btn-quick-new-tx` y `#btn-open-sidebar` de menú) a la derecha, con división visual sutil.
  - **Altura Dinámica Adaptativa:** La cabecera expande su altura de forma fluida preservando `padding-top: env(safe-area-inset-top)` mediante `.header-safe` y `flex-shrink-0`, eliminando cualquier riesgo de solapamiento con el notch o Dynamic Island.
  - Suite de pruebas unitarias TDD Red-Green en `tests/header-two-lines.test.js` con 4/4 pruebas aprobadas (151/151 pruebas totales del proyecto).
- **Estabilidad y Visibilidad de Header y Footer en iPhone / iOS Safari (Spec 031):**
  - **Meta Viewport con Zonas Seguras:** Se configuró `<meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover">` para habilitar el uso de variables de entorno de safe areas en WebKit.
  - **Viewport Dinámico (`100dvh` y `-webkit-fill-available`):** Se definió en `styles.css` para `html`, `body` y `#app-container`, impidiendo que el contenedor de la aplicación exceda el área visible de la pantalla cuando la barra de navegación o de herramientas de Safari se expande.
  - **Zona Segura y Ergonomía del Header (`.header-safe`):** El elemento `<header>` incorpora `padding-top: env(safe-area-inset-top)` y `min-height: calc(4rem + env(safe-area-inset-top))`, garantizando que la barra superior no quede solapada bajo el notch o Dynamic Island. En pantallas móviles estrechas ($\le 390\text{px}$), `#btn-quick-new-tx` y `#btn-quick-sync` presentan presentación compacta con solo iconos visibles, asegurando un ancho total del header inferior a 300px sin wrapping ni desbordes.
  - **Zona Segura y Contención de Scroll para el Footer (`.footer-safe` y `.main-scroll-safe`):** El contenedor `<main>` incorpora `-webkit-overflow-scrolling: touch` y `overscroll-behavior-y: contain`. El pie de página `#app-footer` incluye `padding-bottom: max(1.5rem, calc(1rem + env(safe-area-inset-bottom)))`, asegurando que al desplazarse al final de las vistas quede completamente visible por encima de la barra de inicio o herramientas de iOS.
  - Suite de pruebas unitarias TDD Red-Green en `tests/ios-viewport-header-footer.test.js` con 4/4 pruebas aprobadas (147/147 pruebas totales del proyecto).
- **Header de Aplicación con Identidad de Marca y Menú a la Derecha (Spec 030):**
  - **Identidad de Marca a la Izquierda:** La barra superior `<header>` muestra en su lateral izquierdo la marca permanente *ContaPersonal* con isotipo de billetera en gradiente y el subtítulo *Finanzas Personales*, preservando `#page-title` y `#page-subtitle` en el DOM para trazabilidad visual.
  - **Botón de Menú a la Derecha e Interacción Híbrida:** El botón de navegación `#btn-open-sidebar` se ubica en el extremo derecho de las acciones rápidas del header. En móviles abre el drawer de navegación y en desktop (`>= 768px`) permite alternar la visibilidad de la barra lateral (`md:hidden`), adaptándose a la ergonomía de una sola mano.
  - Suite de pruebas unitarias TDD Red-Green en `tests/header-layout.test.js` con 3/3 pruebas aprobadas (143/143 pruebas totales del proyecto).
- **Ergonomía Móvil en Cuentas Bancarias y Billeteras (Spec 029):**
  - **Cuadrícula de 2 Columnas en Móvil:** El contenedor `#accounts-grid` se configura con `grid-cols-2 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 sm:gap-4`, permitiendo desplegar 2 tarjetas de cuenta por fila en iPhone en vista vertical.
  - **Proporción y Padding Compacto (`.account-card`):** Se adaptan las tarjetas a `p-3 sm:p-5`, iconos de cabecera `w-7 h-7 sm:w-10 sm:h-10`, botones de acción rápida de edición/eliminación `p-1 sm:p-1.5` y saldos tipográficos con `truncate` (`text-sm sm:text-xl font-bold tabular-nums`), garantizando lectura limpia, sin desbordes y permitiendo visualizar entre 4 y 6 cuentas de una sola vez sin scroll excesivo.
  - Suite de pruebas unitarias TDD Red-Green en `tests/accounts-responsive.test.js` con 3/3 pruebas aprobadas (140/140 pruebas totales del proyecto).
- **Ergonomía Móvil del Dashboard y Alineación Inferior del Footer (Spec 028):**
  - **Cuadrícula Compacta de 2 Columnas en Móvil:** El contenedor de métricas clave del Dashboard (`dash-net-worth`, `dash-month-income`, `dash-month-expense`, `dash-savings-rate`) y de alertas de presupuestos (`dash-budget-progress-list`) se configura con `grid-cols-2 sm:grid-cols-2 lg:grid-cols-4` y padding responsivo `p-3 sm:p-5`, permitiendo ver 2 tarjetas por fila de un vistazo en iPhone vertical sin ocupar toda la pantalla.
  - **Fijación Inferior del Footer (Sticky Bottom en PC):** El contenedor `<main>` adopta `flex flex-col min-h-0` y `#app-footer` incorpora `mt-auto flex-shrink-0`. Con vistas de contenido corto en pantallas panorámicas de PC, el pie de página se asienta de forma natural al ras del borde inferior de la ventana en lugar de situarse en el centro vertical.
  - Suite de pruebas unitarias TDD Red-Green en `tests/dashboard-responsive-footer.test.js` con 4/4 pruebas aprobadas (137/137 pruebas totales del proyecto).
- **Pie de Página Formal: Créditos, Versión y Contacto (Spec 027):**
  - **Identidad y Versión en Footer:** Inclusión de bloque de pie de página (`#app-footer`) al final del contenedor de vistas de la aplicación y en la pantalla de bienvenida/autenticación (`#auth-gate-screen`), detallando autoría (*Análisis y Diseño: Andres Aguiar*), versión y ciudad (*Versión: V1.0 — Santiago de Chile*).
  - **Enlace Directo y Seguro a WhatsApp:** Hipervínculo interactivo hacia `https://wa.me/56933395447` con `target="_blank" rel="noopener noreferrer"`, preservando el estado de la sesión de la app sin recargas y garantizando accesibilidad en modo claro y oscuro.
  - Suite de pruebas unitarias TDD Red-Green en `tests/footer-credits.test.js` con 4/4 pruebas aprobadas (133/133 pruebas totales del proyecto).
- **Edición de Saldo Inicial en Cuentas Financieras y Recálculo Determinista (Spec 026):**
  - **Campo Saldo Inicial en Modal de Edición:** En `openAccountEditModal` (`#form-edit-account`), se añade el campo interactivo `#acc-edit-input-balance` precargado con `account.initialBalance` (o su valor absoluto en tarjetas de crédito), con etiquetas y ayudas contextuales reactivas según el tipo de cuenta.
  - **Validación y Normalización de Saldo Inicial:** Se extiende `Calculations.validarEdicionCuenta` para validar que `initialBalance` sea numérico y finito, y se implementa `Calculations.normalizarSaldoInicialCuenta(type, initialBalance)` que preserva activos y convierte automáticamente los importes positivos en tarjetas de crédito a deuda negativa contable.
  - **Recálculo Atómico de Saldos:** Al guardar la edición, el sistema recalcula deterministamente el `currentBalance` de las cuentas con `Calculations.recalcularBalancesCuentas(state.accounts, state.transactions)`, manteniendo intacto el historial de transacciones, actualizando los indicadores patrimoniales y persistiendo en `localStorage` y Cloud Firestore.
  - Suite de pruebas unitarias TDD Red-Green en `tests/account-initial-balance-edit.test.js` con 5/5 pruebas aprobadas (129/129 pruebas totales del proyecto).
- **CRUD Completo de Movimientos en el Libro de Movimientos y Recálculo Contable (Spec 025):**
  - **Edición y Eliminación en Fila:** En la tabla del Libro de Movimientos (`#view-transactions`), se agrega la columna de "Acciones" con botones accesibles e identificados para Editar (`.btn-edit-tx`) y Eliminar (`.btn-delete-tx`) cada transacción.
  - **Recálculo Determinista de Balances (`recalcularBalancesCuentas`):** Al editar o eliminar un movimiento (estándar o dividido en split), no se aplican diferenciales frágiles acumulativos. En su lugar, la función pura `Calculations.recalcularBalancesCuentas(cuentas, transacciones)` reconstruye atómica y deterministamente el `currentBalance` de cada cuenta a partir de su `initialBalance` y la totalidad de los movimientos cronológicos restantes, garantizando ausencia absoluta de descuadres de centavos.
  - **Lápidas de Movimientos (`deletedTransactions`) y Prevención de Resurrección:** Toda transacción eliminada genera una lápida en `finance_deleted_transactions_data` (particionada por UID). Durante la sincronización bidireccional (`fusionarEstadoContable` y `DbAdapter.syncBidirectional`), las lápidas remotas y locales se unifican y cualquier movimiento marcado es purgado activamente, evitando que transacciones eliminadas en un dispositivo o sesión vuelvan a aparecer tras sincronizar con Cloud Firestore.
  - **Sincronización Reactiva con Presupuestos:** Toda modificación o supresión de movimientos actualiza en tiempo real los montos gastados en los presupuestos del mes (`sincronizarPresupuestosConTransacciones`) y persiste el estado en `localStorage` y en la nube.
  - Suite de pruebas unitarias TDD Red-Green en `tests/transactions-crud.test.js` con 5/5 pruebas aprobadas (124/124 pruebas totales del proyecto).
- **Aislamiento Estricto Multi-Usuario por UID en Almacenamiento Local y Sync en la Nube (Spec 024):**
  - **Partición por UID en `localStorage` (Namespacing):** Todas las claves privadas (`accounts`, `transactions`, `budgets`, `goals`, `planAccounts`, `currencies` y lápidas de eliminación `deleted*`) son derivadas dinámicamente mediante la función pura `Calculations.obtenerClaveStorage(claveBase, uid)` bajo el patrón `finance_${uid}_${claveBase}`.
  - **Conmutación Limpia de Sesión:** `Storage.setActiveUid(uid)` fija el espacio activo para lecturas y escrituras. Al cerrar sesión (`solicitarCierreSesion`), se restablece `Storage.setActiveUid(null)`, se purgan todas las entidades en la memoria activa (`state`) y se bloquea la app con `#auth-gate-screen`, impidiendo cualquier fuga de datos al usuario que inicie sesión a continuación en el mismo dispositivo o navegador.
  - **Auto-Sync Blindado y Descontaminación Segura:** `DbAdapter.syncBidirectional()` valida la existencia de una sesión autenticada con UID antes de sincronizar. Sincroniza únicamente el almacenamiento del usuario activo con su documento privado `workspaces/{uid}` en Cloud Firestore. Las lápidas de eliminación son 100% independientes por UID, lo que permite a cada usuario eliminar cuentas mezcladas por error en su perfil sin que se eliminen ni afecten en el perfil del otro usuario.
  - Suite de pruebas unitarias TDD Red-Green en `tests/user-isolation.test.js` con 5/5 pruebas aprobadas (119/119 pruebas totales del proyecto).
- **Buscador y Filtrado en Tiempo Real de Cuentas Financieras (Spec 023):**
  - **Barra de Búsqueda Permanente:** En la cabecera de la sección "Cuentas Bancarias, Billeteras y Tarjetas" (`#view-accounts`), se incorpora una barra de búsqueda siempre visible (`#accounts-search-input`) con icono de lupa, botón de limpieza (`#btn-clear-accounts-search`) y contador dinámico de resultados.
  - **Filtrado Reactivo e Insensible a Diacríticos:** Implementada la función pura `Calculations.filtrarCuentasFinancieras(cuentas, termino)` que normaliza textos con NFD para eliminar tildes y acentos, buscando por nombre de la cuenta, tipo de cuenta (en español o clave técnica) y código de divisa (`CLP`, `USD`, `EUR`, `ARS`).
  - **Manejo de Estado Sin Coincidencias:** Si el término de búsqueda no arroja resultados, se presenta el panel `#accounts-empty-search` con mensaje contextual y botón para restablecer la búsqueda en un clic.
  - **Preservación Operativa:** Las tarjetas de cuentas filtradas conservan toda la interactividad (ingreso a Detalle de Cuenta al hacer clic, edición modal y eliminación en cascada con salvaguardas).
  - Suite de pruebas unitarias TDD Red-Green en `tests/accounts-search.test.js` con 6/6 pruebas aprobadas (114/114 pruebas totales del proyecto).
- **Acceso Obligatorio con Firebase Authentication (Auth Gate) y Limpieza Total de Datos (Spec 022):**
  - **Bloqueo Completo sin Sesión (Auth Gate Screen):** El contenedor principal de la aplicación (`#app-container`) permanece oculto por defecto (`hidden`) mientras no exista una sesión válida y confirmada con Firebase Authentication (`puedeAccederApp(state.authSession)`).
  - En su lugar, se despliega a pantalla completa `#auth-gate-screen` con tarjeta centrada corporativa y pestañas para Iniciar Sesión o Crear Cuenta (con validación de contraseña $\ge 6$ caracteres y formato de correo electrónico).
  - Al autenticarse exitosamente (o registrarse), se desbloquea `#app-container`, se oculta `#auth-gate-screen`, se cargan los datos y se dispara la auto-sincronización con el workspace privado (`workspaces/{uid}`) en Cloud Firestore.
  - Al cerrar sesión (`solicitarCierreSesion`), se limpian las credenciales de sesión en `Storage` y el estado en memoria, y se regresa inmediatamente a la pantalla completa de bloqueo `#auth-gate-screen`.
  - **Limpieza Total de Semillas y Datos Demo:** Se vacían completamente `INITIAL_ACCOUNTS = []`, `INITIAL_TRANSACTIONS = []`, `INITIAL_BUDGETS = []` e `INITIAL_GOALS = []`. La función pura `purgarDatosDemoLocales` filtra y remueve cualquier dato demo residual en navegadores locales, garantizando que cada usuario arranque limpio con sus datos reales.
  - Se adapta la acción del botón `#btn-reset-demo` a "Limpiar Datos", permitiendo al usuario purgar datos locales cuando lo requiera.
  - Suite de pruebas unitarias TDD Red-Green en `tests/auth-gate.test.js` con 5/5 pruebas aprobadas (108/108 pruebas totales del proyecto).
- **Autenticación con Firebase Authentication y Aislamiento por UID en Cloud Firestore (Spec 021):**
  - Implementa registro (Sign Up) e inicio de sesión (Sign In) mediante **Firebase Authentication (Email y Contraseña)** consumiendo de forma nativa la API REST de Google Identity Toolkit v1 (`identitytoolkit.googleapis.com` y `securetoken.googleapis.com`), garantizando universalidad y portabilidad sin bundlers ni dependencias pesadas.
  - **Aislamiento Multi-Usuario por UID:** Cada usuario autenticado sincroniza su patrimonio contable en la ruta privada `workspaces/{uid}` de Cloud Firestore. Las peticiones REST a Firestore envían el token JWT con el encabezado `Authorization: Bearer <idToken>`.
  - **Reglas de Seguridad Blindadas (`firestore.rules`):** La regla para `workspaces/{userId}` exige estrictamente `allow read, write: if request.auth != null && request.auth.uid == userId;`, protegiendo la confidencialidad de los datos. Se preserva `workspaces/main` para modo de desarrollo o usuarios locales no autenticados, y se eliminó el comodín global `{document=**}`.
  - **Experiencia Híbrida Offline-First:** La app permite operar localmente con `localStorage`. En la cabecera superior se ubica el widget interactivo `#auth-user-widget`, que conmuta entre el botón "Iniciar Sesión" y el avatar del usuario con su correo truncado y botón "Cerrar Sesión". Modal accesible `#auth-modal` con pestañas para Login y Registro, validación de contraseñas de al menos 6 caracteres y mapeo de errores de Firebase en español amigable.
  - **Refresco Automático de Tokens:** Si el token expira o le quedan menos de 5 minutos de vigencia, `getValidAuthToken()` utiliza el `refreshToken` para renovar la credencial de forma transparente y persistir la sesión actualizada en `finance_auth_session`.
  - Suite de pruebas unitarias TDD Red-Green en `tests/auth.test.js` con 5/5 pruebas aprobadas (103/103 pruebas totales del proyecto).
- **Módulo de Reportes Contables y Financieros — Balance General y Ganancias y Pérdidas (Spec 020):**
  - Implementa el menú **Reportes** incrustado en la barra vertical de navegación (`#sidebar nav`), accesible desde el botón `data-nav-view="reports"` con icono `file-bar-chart` e insignia "Chile".
  - Genera los 2 reportes contables indispensables conforme a la legislación chilena y Principios Contables Generalmente Aceptados / IFRS para Pymes:
    1. **Balance General Clasificado (Estado de Situación Financiera):** Presenta activos clasificados en Activo Circulante (cuentas bancarias, efectivo, billeteras y ahorros líquidos) y Activo No Circulante / Fijo (inmuebles, vehículos, mobiliario, tecnología); pasivos clasificados en Pasivo Circulante (tarjetas de crédito, sobregiros bancarios) y Pasivo a Largo Plazo (créditos hipotecarios y automotrices); y Patrimonio Neto (capital acumulado y Resultado del Ejercicio). Garantiza **estricta cuadratura contable** ($\text{Total Activos} = \text{Total Pasivos} + \text{Total Patrimonio}$, descuadre = $0) y emite certificación visual de cuadratura.
    2. **Estado de Ganancias y Pérdidas (Estado de Resultados):** Discrimina Ingresos Operacionales (laborales y honorarios) de Ingresos No Operacionales (inversiones y rendimientos); y Gastos Operacionales de Vida (alimentación, vivienda, servicios, etc.) de Gastos Financieros (intereses, comisiones bancarias). Reporta el Resultado Neto del Ejercicio (Superávit o Déficit) y la Tasa de Ahorro relativa del período.
  - **Selector de Períodos Contables:** Soporta conmutación rápida entre **Mes Actual**, **Año Comercial Completo** (Enero a Diciembre) y **Rango Personalizado** con selectores de fecha Desde/Hasta.
  - **Consolidación Multidivisa en CLP:** Convierte los saldos de cuentas en moneda extranjera (`USD`, `EUR`, `ARS`, etc.) a Pesos Chilenos (CLP) según las tasas vigentes de la tabla de monedas (`currencies`), emitiendo una sección formal de Notas a los Estados Financieros detallando las tasas de conversión aplicadas.
  - **Exportación Dual y Formato Impresión:**
    - Botón **Imprimir / Guardar PDF** con reglas `@media print` en `assets/css/styles.css` que ocultan la navegación, cabecera de la app y controles de pantalla, renderizando una hoja contable ejecutiva limpia y solemne.
    - Botón **Exportar CSV** que genera archivos con encabezados normativos, codificación UTF-8 con BOM (`\uFEFF`) para apertura directa en Microsoft Excel, formateado según RFC 4180.
  - Suite de pruebas unitarias TDD Red-Green en `tests/reports.test.js` con 6/6 pruebas aprobadas (98/98 pruebas totales del proyecto).
- **Persistencia, Precedencia y Edición Total de Cuentas Originarias del Plan de Cuentas (Spec 019):** Resuelve el problema donde la modificación de cuentas contables originarias de la app (`CATALOGO_PLAN_CUENTAS_PERSONAL_BASE`) se revertía a su versión estática original de fábrica al refrescar la aplicación o regenerar el catálogo. La función pura `Calculations.obtenerCatalogoPlanCuentas()` implementa un *merge* reactivo: si `cuentasPersonalizadas` contiene una cuenta con el mismo `id` (`P-...`), `code` o `baseCode`, dicha personalización sustituye a la cuenta base en `catalogo`. Permite al usuario editar todos los campos (Nombre, Rubro/Grupo, Naturaleza y Código Contable) en `openPlanAccountModal`, preservando `baseCode` para evitar duplicaciones. Los cambios se reflejan de inmediato en los selectores de categorías de movimientos (Gasto, Ingreso, Split), filtros de transacciones y presupuestos. Si se modifica una cuenta financiera originaria vinculada, se sincronizan bidireccionalmente sus atributos entre el almacén `accounts` y el Plan de Cuentas.
- **Gestión Multidivisa, CRUD de Monedas y Tasa Referente Heredable (Spec 018):** Habilita en la configuración del sistema (`view-settings`) la tabla interactiva de monedas soportadas (`CLP`, `USD`, `EUR`, `ARS` y nuevas divisas personalizadas) con su tasa de cambio referente respecto al Peso Chileno (CLP), donde 1 unidad de divisa equivale a $X$ CLP (ej. 1 USD = 950 CLP, 1 EUR = 1020 CLP). La moneda base `CLP` posee tasa fija 1.0 y no puede ser eliminada. Permite crear, editar y eliminar divisas (bloqueando eliminación si están asociadas a cuentas financieras existentes). Al realizar transferencias entre cuentas con diferentes divisas, el modal despliega dinámicamente el panel `#transfer-fx-panel` calculando en vivo el monto a acreditar en destino y la tasa referente (incluyendo cálculo cruzado pasando por CLP en transferencias entre divisas extranjeras, ej. USD a EUR). Tanto el monto en destino como la tasa son bidireccionalmente editables en la transacción. Al guardar, el movimiento persiste `toAmount` y `exchangeRate`, y el valor colocado es **heredado de inmediato a la tabla de monedas del sistema**, actualizando su tasa referente en `localStorage` y auto-sincronizando en segundo plano con Cloud Firestore. En la consolidación patrimonial (KPIs del Dashboard y cálculo de Patrimonio Neto), todos los saldos en moneda extranjera se valorizan a CLP según la tasa vigente de la tabla de monedas, mientras que las tarjetas individuales y tablas de movimientos muestran los saldos en sus monedas nativas.
- **CRUD Completo de Cuentas Financieras (Tesorería), Purga en Cascada y Prevención de Resurrección (Spec 017):** Habilita acciones accesibles de edición y eliminación para todas las cuentas financieras de tesorería creadas con la app (`ACC-001` a `ACC-005`) o creadas posteriormente, tanto desde las tarjetas de "Cuentas & Billeteras", como en la cabecera de la vista de Detalle de Cuenta (`view-account-detail`) y desde las filas vinculadas del Plan de Cuentas (`view-chart-of-accounts`). Incluye salvaguarda de protección que impide la eliminación si es la única cuenta activa restante en el sistema (`state.accounts.length <= 1`). Para cuentas con historial de transacciones, aplica la Opción A con advertencia y confirmación para purgar en cascada la cuenta junto con todos sus movimientos asociados mediante la función pura `Calculations.purgarMovimientosDeCuenta`. Registra lápidas persistentes `deletedAccounts` en `localStorage` y en `workspaces/main` de Firestore para garantizar que no resuciten durante la auto-sincronización multi-dispositivo.
- **Lápidas de Eliminación y Precedencia Local en Sincronización Multi-Dispositivo (Spec 016):** Resuelve el problema distribuido donde entidades eliminadas localmente (subcuentas del plan contable como `1.1.02.02`, presupuestos mensuales y metas de ahorro) reaparecían resucitadas tras sincronizar con Firebase, y donde modificaciones locales a atributos de cuentas eran sobreescritas por versiones remotas desactualizadas. La arquitectura implementa lápidas persistentes (`deletedPlanAccounts`, `deletedBudgets`, `deletedGoals`) que se conservan en `localStorage` y en `workspaces/main` de Firestore. Durante la fusión (`fusionarEstadoContable`), los eliminados se unifican y cualquier entidad eliminada se descarta activamente tanto de la copia local como de la remota. Para entidades activas, los atributos locales tienen precedencia (`{ ...remoto, ...local }`) y el nombre en el catálogo contable se sincroniza con la cuenta financiera vinculada (`obtenerCatalogoPlanCuentas`). Si el usuario decide recrear deliberadamente una cuenta con el mismo código en el futuro, se retira de la lista de lápidas permitiendo su alta limpia.
- **Sincronización Bidireccional Multi-Dispositivo con Firebase Firestore (Spec 015):** Resuelve la sincronización concurrente entre PC, iPhone y otros dispositivos móviles/escritorio. La arquitectura persiste el estado consolidado en `workspaces/main` de Cloud Firestore mediante API REST y ejecuta la función pura `Calculations.fusionarEstadoContable(localState, remoteState)` para unir transacciones sin duplicados por ID, combinando cuentas, presupuestos, metas y subcuentas, recalculando atómicamente el `currentBalance` de cada cuenta en base a todos los movimientos combinados (incluyendo splits). La sincronización es automática al arrancar la app (`startApp`), inmediata en segundo plano al registrar cualquier movimiento/cuenta/meta, reactiva al volver a la pestaña o app móvil (`visibilitychange`/`focus`), y manual vía botón de cabecera `#btn-quick-sync` con spinner animado y toasts informativos.
- **Integración con Firebase Cloud Firestore y Hosting (Spec 014):** Soporte para base de datos en la nube y alojamiento en Firebase (`mi-propia-contabilidad`). La arquitectura implementa un adaptador desacoplado en `assets/js/dbAdapter.js` vía API REST de Google Firestore v1, lo cual garantiza compatibilidad directa tanto en navegador web (HTTP/HTTPS y `file:///`) como en pruebas automatizadas con Node.js, sin añadir dependencias externas pesadas ni exigir bundlers de compilación. Incluye validadores y serializadores de tipos nativos Firestore (`toFirestoreFields`, `fromFirestoreFields`), prueba de conectividad en vivo con diagnóstico inteligente (detecta si Firestore requiere inicialización en Firebase Console y provee enlace directo), sincronización de las 5 entidades contables (`accounts`, `transactions`, `budgets`, `goals`, `planAccounts`) y persistencia de copias de respaldo completas JSON en la colección `backups` con metadata y estadísticas. La seguridad está blindada con `firestore.rules` declarativas y compiladas con éxito vía dry-run.
- **Cuentas Secundarias (Subcuentas) en el Plan de Cuentas (Spec 013):** Permite crear subcuentas secundarias dependientes de cualquier Cuenta Base del catálogo contable (`parentCode`). Al seleccionar una cuenta base en la planilla modal o mediante el botón de acción rápida `+ Subcuenta` (`btn-add-subaccount`) en las filas del Plan de Cuentas, el sistema calcula de forma determinista el siguiente código numérico correlativo mediante la función pura `Calculations.generarSiguienteCodigoSubcuenta` (ej. `5.1.01.01`, `5.1.01.02`), heredando automáticamente la clase contable, el rubro y la naturaleza deudora/acreedora del padre. En la tabla del Plan de Cuentas, las subcuentas se presentan indentadas jerárquicamente con conector visual `↳` y badge `Subcuenta de [parentCode]`, e integradas de inmediato a las categorías de movimientos y presupuestos.
- **Enlace de Categorías con el Plan de Cuentas Contable (Spec 012):** El campo "Categorías" de nuevos movimientos, filtros del Libro de Movimientos y el formulario de Presupuestos Mensuales emana de forma 100% reactiva y dinámica del catálogo maestro del Plan de Cuentas (`Calculations.obtenerCategoriasDesdePlan`). Para movimientos de gasto se ofrecen las cuentas de la Clase 5 (Gastos); para ingresos, las cuentas de la Clase 4 (Ingresos); y para movimientos divididos (Split), se permite imputar partidas a cuentas de gasto (Clase 5) o a bienes personales/activos fijos del hogar (Clase 1.3: Mobiliario, Computación, Inmuebles, Vehículos), además de cuentas financieras de tesorería. Toda transacción guarda tanto el nombre amigable de la categoría como su código contable normalizado (`categoryCode`), el cual se visualiza en la tabla de movimientos.
- **Repositorio Oficial en GitHub:** Alojado y sincronizado en `https://github.com/AndresAguiarMarmol/contabilidad-personal` en la rama `main`, con tracking remoto activo y sincronización de todas las especificaciones implementadas.
- **Plan de Cuentas Contable Personal Integral (5 Clases Contables: Activos, Pasivos, Patrimonio, Ingresos y Gastos):** Acceso directo desde el botón "Plan de Cuentas" (`folder-tree`, insignia `CRUD`) en `#sidebar nav`. Implementa la estructura contable completa orientada a finanzas personales y familiares: Clase 1 (Activos: disponible, inversiones y bienes patrimoniales), Clase 2 (Pasivos: tarjetas y deudas a corto y largo plazo), Clase 3 (Patrimonio Neto: capital inicial y ahorro acumulado), Clase 4 (Ingresos: laborales, inversiones y reembolsos) y Clase 5 (Gastos: vivienda, alimentación, transporte, salud, educación, ocio y financieros). Tablero de 6 KPIs consolidados (Total Activos, Total Pasivos, Patrimonio Neto, Ingresos Período, Gastos Período, Resultado Operativo), selector reactivo de clase, buscador en vivo, y modales interactivos para alta y edición de cuentas contables con validación de unicidad y preservación de cuentas del sistema.
- **Pantalla Adicional de Detalle y Movimientos de Cuenta (`view-account-detail`):** La selección de cualquier cuenta en "Cuentas & Billeteras" navega a una pantalla adicional dedicada dentro del enrutador SPA. La pantalla presenta cabecera completa con identidad de la cuenta (icono, color, tipo, moneda y saldo contable destacado), botón de retorno directo "← Volver a Cuentas & Billeteras", 3 tarjetas KPI acumuladas (Total Abonos, Total Cargos y Conteo de Movimientos), buscador textual y filtro de tipo interno, tabla cronológica con soporte de partidas split e impacto relativo (`+` / `-`), y botón para crear un movimiento preseleccionando dicha cuenta.
- **Respaldo y Restauración Integral JSON:** Permite descargar un backup completo de toda la información contable (cuentas, transacciones split, presupuestos y metas) con versión y timestamp. Validación de integridad mediante la función pura `validarBackupJSON()` antes de sobreescribir `localStorage`, con diálogo de confirmación informando la cantidad exacta de registros a restaurar.
- **Filtros Multidimensionales y Exportación CSV (RFC 4180 con UTF-8 BOM):** Filtrado reactivo en el Libro de Movimientos por búsqueda textual, tipo de transacción, cuenta financiera, categoría y rango de fechas (mes actual, mes anterior, últimos 3 meses o rango personalizado con selectores de fecha). Exportación de los movimientos filtrados a formato CSV estándar con cabecera BOM (`\uFEFF`) para compatibilidad directa con Microsoft Excel, incluyendo el desglose pormenorizado de partidas de movimientos divididos (split).
- **Gestión de Metas de Ahorro Personal:** Implementada en `<dialog id="app-modal">`. Permite crear y editar metas (título, monto objetivo, monto ahorrado inicial, fecha límite y color). Tarjetas interactivas con cálculo de porcentaje, monto faltante o insignia de logro `🏆 ¡Meta Cumplida!`. Modal de aporte rápido `openContributeGoalModal()` para sumar fondos periódicos a una meta. Acciones de edición y eliminación con persistencia en `finance_goals_data`.
- **Gestión de Presupuestos Mensuales por Categoría:** Implementada en `<dialog id="app-modal">`. Permite crear y editar límites mensuales por categoría, detectando en tiempo real el gasto del mes desde las transacciones (estándar y partidas split). Semáforos visuales de alerta: verde ($\le 75\%$), amarillo ($76\% - 100\%$) y rojo ($> 100\%$ sobregiro). Acciones de edición de límite y eliminación con persistencia en `finance_budgets_data`.
- **Movimientos Divididos (Split Transactions):** Permite desglosar un pago global (ej. tarjeta de crédito) en múltiples partidas que afectan de forma atómica a diferentes cuentas patrimoniales/activos o categorías de gasto. Aplica principio de cuadratura contable estricta en tiempo real ($\sum \text{líneas} = \text{monto total}$). Bloquea guardado ante descuadres numéricos o montos no positivos. Las funciones puras `validarMovimientoSplit()` y `aplicarMovimientoSplitEnCuentas()` garantizan inmutabilidad y atomicidad.
- **Planilla Interactiva de Nuevas Cuentas Financieras:** Implementada dentro del `<dialog id="app-modal">` nativo. Permite dar de alta cuentas de tipo Banco, Efectivo, Billetera Digital, Ahorro/Inversión y Tarjeta de Crédito, asignando color, icono y moneda. Si es tarjeta de crédito con saldo positivo ingresado, se registra automáticamente como deuda contable negativa.
- **Planilla Interactiva de Nuevos Movimientos:** Implementada en `<dialog id="app-modal">` nativo. Conmutación reactiva entre Gasto, Ingreso y Transferencia. Integra de inmediato cualquier cuenta nueva creada y soporta modo Split.
- **Validación e Inmutabilidad (`financeCalculations.js`):** Funciones puras `validarNuevaCuenta()`, `crearCuentaObjeto()`, `validarTransaccion()`, `aplicarTransaccionEnCuentas()`, `validarMovimientoSplit()`, `aplicarMovimientoSplitEnCuentas()`, `validarPresupuesto()`, `calcularGastoCategoriaMes()`, `sincronizarPresupuestosConTransacciones()`, `validarMetaAhorro()`, `calcularProgresoMeta()`, `aplicarAporteMeta()`, `validarBackupJSON()`, `filtrarTransacciones()`, `generarTransaccionesCSV()`, `obtenerMovimientosDeCuenta()`, `calcularResumenCuenta()`, `clasificarPlanDeCuentas()`, `validarEdicionCuenta()`, `puedeEliminarCuenta()`, `obtenerCatalogoPlanCuentas()`, `calcularResumenPlanCuentas()`, `validarCuentaPlan()`, `puedeEliminarCuentaPlan()`, `obtenerCategoriasDesdePlan()`, `resolverCategoriaPlan()` y `generarSiguienteCodigoSubcuenta()` probadas con `node --test` (62/62 pruebas en verde).
- **Arranque Universal sin CORS:** Scripts universales bajo `window.ContaPersonal` y orden de carga secuencial en `index.html` (compatible con `file:///` y HTTP).
- **Enfoque Exclusivo:** Contabilidad y Finanzas Personales/Familiares (sin inventario comercial ni pedidos).

---

## 3. Historial de cambios

- **2027-01-01 — Spec 080: Corrección de Conciliación Bancaria PDF y Soporte Completo para Cartolas BancoEstado (SDD):**
  - Creada especificación formal `specs/080-fix-bank-reconciliation-bancoestado-pdf/spec.md` (formato EARS).
  - Diseñada e implementada la suite TDD Red-Green en `tests/fix-bank-reconciliation-bancoestado-pdf.test.js` (4 pruebas cubriendo contrato `movimientos`/`movimientosBanco`, `bancoDetectado`, ignorado de Fecha de Emisión, formatos BancoEstado `DD/Dic` / `DD/MM/YY` / guiones `-` / orden descendente / 2 líneas / N° operación e invocación correcta en `app.js`, alcanzando **393/393 pruebas totales en verde**).
  - Actualizado `assets/js/financeCalculations.js`: Reforzado `parsearEstadoCuentaBancario()` con detección de banco, período real sin interferencia de fecha de emisión, fechas cortas/2-dígitos/barra-mes, columna vacía `-`, adyacencia estricta derecha y post-pasada descendente.
  - Actualizado `assets/js/app.js`: Corregida lectura de `parsed.movimientosBanco`, sincronización de `periodMonth`, llamada con objeto a `conciliarMovimientosBancarios(...)` y desempaquetado `txRef` en `renderReconciliationView()`.
  - Actualizados `sw.js` e `index.html` a versión `v69` y publicado en GitHub + Firebase Hosting (`mi-propia-contabilidad.web.app`).

- **2027-01-01 — Spec 079: Blindaje Anti-Desaparición de Movimientos (Cuota `localStorage` con PDFs + Race Condition en Auto-Sync — SDD):**
  - Creada especificación formal `specs/079-fix-transaction-vanishing-sync-quota/spec.md` (formato EARS).
  - Diseñada e implementada la suite TDD Red-Green en `tests/fix-transaction-vanishing-sync-quota.test.js` (4 pruebas cubriendo `compactarTransaccionesParaStorage`, recuperación ante `QuotaExceededError` en `Storage.saveTransactions`, lectura post-fetch en `DbAdapter.syncBidirectional` y protección `unsyncedInMemoryTxs` en `triggerAutoSync`, alcanzando **389/389 pruebas totales en verde**).
  - Actualizado `assets/js/financeCalculations.js`: Añadida y exportada `compactarTransaccionesParaStorage()`.
  - Actualizado `assets/js/storage.js`: Reemplazado `catch (e) {}` silencioso en `saveTransactions()` por reintento automático con poda progresiva de PDFs más antiguos.
  - Actualizado `assets/js/dbAdapter.js`: Movida lectura de estado local (`readFreshLocalState()`) a después de `await this.fetchRemoteWorkspace(config)` en `syncBidirectional()`.
  - Actualizado `assets/js/app.js`: Añadida protección `unsyncedInMemoryTxs` en `triggerAutoSync()` con re-encolado automático de sincronización.
  - Actualizados `sw.js` e `index.html` a versión `v68` y publicado en GitHub + Firebase Hosting (`mi-propia-contabilidad.web.app`).

- **2027-01-01 — Spec 078: Corrección de Fijación Permanente Proveedor–Cuenta Contable (Sync LWW, Deduplicación y Selección Exacta — SDD):**
  - Creada especificación formal `specs/078-fix-supplier-account-pinning-sync/spec.md` (formato EARS).
  - Diseñada e implementada la suite TDD Red-Green en `tests/fix-supplier-account-pinning-sync.test.js` (4 pruebas cubriendo LWW en `fusionarEstadoContable`, `deduplicarProveedores`, limpieza de `categoryCode` obsoleto en `resolverActualizacionProveedor` e integración modal, alcanzando **385/385 pruebas totales en verde**).
  - Actualizado `assets/js/financeCalculations.js`: Corregida prioridad por `updatedAt` en `fusionarEstadoContable` y `deduplicarProveedores`, y reemplazo limpio de `category`/`categoryCode` con timestamp fresco en `resolverActualizacionProveedor`.
  - Actualizado `assets/js/app.js`: Creada `aplicarCuentaFijadaDeProveedor()` usando `resolverValorSelectorCategoria()`, protección `lastAppliedSupplierCanon` contra reseteo en `change`/blur, re-aplicación en `updateFormTabs`, indicador `#tx-pinned-supplier-badge` y toast de confirmación al fijar.
  - Actualizados `sw.js` e `index.html` a versión `v67` y publicado en GitHub + Firebase Hosting (`mi-propia-contabilidad.web.app`).

- **2026-12-28 — Spec 077 (Ajuste Tarjeta Itaú Corte Día 25): Configuración de Corte por Defecto y Blindaje en Sync (SDD):**
  - Añadida `Calculations.aplicarCortePorDefectoTarjetas()` (y `normalizarDiaCalendario()`) en `assets/js/financeCalculations.js` para preconfigurar `cutoffDay = 25` en **Tarjeta Crédito Itaú** (`ACC-1795380893795-188` / `/ita[uú]/i`) cuando aún no tenía corte asignado, clasificando todos sus movimientos de Noviembre y Diciembre realizados hasta el 25 en **Antes del corte (Mes pasado)** y los posteriores al 25 en **Monto actual**.
  - Protegido `cutoffDay` dentro de `fusionarEstadoContable()` para evitar que dispositivos con caché previa sin ese campo sobrescriban una fecha de corte válida; reforzado `loadStateFromStorage()` y `triggerAutoSync()` en `assets/js/app.js` + conteo explícito de movimientos en cada tarjeta de `#credit-card-cutoff-summary`.
  - Suite TDD actualizada (`tests/credit-card-cutoff-billing-balances.test.js`, 6/6 aprobadas; **381/381 pruebas totales en verde**), versión PWA bumped a `v66` y publicado en GitHub + Firebase Hosting (`mi-propia-contabilidad.web.app`).

- **2026-12-28 — Spec 077: Tarjetas de Crédito — Fecha de Corte, Imputación por Ciclo Mensual, Monto Actual / Monto Total y Ajuste Histórico de Saldos (SDD):**
  - Creada especificación formal `specs/077-credit-card-cutoff-billing-balances/spec.md` (formato EARS).
  - Diseñada e implementada la suite TDD Red-Green en `tests/credit-card-cutoff-billing-balances.test.js` (5 pruebas cubriendo validación/creación de `cutoffDay`, imputación mensual en Balance/Presupuestos/Filtros, cálculo exacto `Monto actual + Antes del corte = Monto total` con pagos FIFO, ajuste histórico de saldos e integración UI, alcanzando 380/380 pruebas totales en verde).
  - Actualizado `assets/js/financeCalculations.js`: Añadidas `obtenerMesImputacionMovimiento()`, `calcularSaldosCorteTarjeta()`, `ajustarSaldosTarjetasDesdeHistorico()`, soporte `cutoffDay` en validación/creación e imputación por corte en `calcularBalanceMes`, `calcularGastoCategoriaMes`, `sincronizarPresupuestosConTransacciones`, `filtrarTransacciones` y `generarEstadoResultados`.
  - Actualizado `assets/js/app.js`: Campos de Fecha de Corte en `openAccountModal` y `openAccountEditModal`, ficha de Tarjeta de Crédito con **Monto actual**, **Antes del corte (Mes pasado)** y **Monto total** en *Cuentas & Billeteras* y *Detalles de Cuenta*, aviso dinámico `#tx-billing-month-hint` al registrar movimientos, badge de ciclo de facturación y ajuste histórico automático al iniciar (`loadStateFromStorage`) + botón `#btn-account-recalc-balance`.
  - Actualizados `sw.js` e `index.html` a versión `v65` y publicado en GitHub + Firebase Hosting (`mi-propia-contabilidad.web.app`).

- **2026-12-26 — Spec 076: Pantalla de Cuenta con Gráfico de Saldo de los Últimos Días Arriba y Movimientos Abajo (SDD):**
  - Creada especificación formal `specs/076-account-detail-balance-chart-layout/spec.md` (formato EARS).
  - Diseñada e implementada la suite TDD Red-Green en `tests/account-detail-balance-chart-layout.test.js` (3 pruebas cubriendo reconstrucción diaria exacta con movimientos previos/transferencias/splits, caso sin movimientos sin `NaN` y orden vertical arriba gráfico / abajo movimientos, alcanzando 375/375 pruebas totales en verde).
  - Actualizado `assets/js/financeCalculations.js`: Añadida `calcularSerieSaldoCuentaUltimosDias()`.
  - Actualizado `assets/js/app.js`: Rediseñada `renderAccountDetailView()` con tarjeta superior `#account-balance-chart-card` (gráfico SVG interactivo `#account-balance-chart-svg`, selector `7D/15D/30D/90D`, inspección hover/touch por día y franja compacta de Abonos/Cargos/Movimientos) y abajo los filtros y movimientos en Formato Anexo.
  - Actualizados `sw.js` e `index.html` a versión `v64` y publicado en GitHub + Firebase Hosting (`mi-propia-contabilidad.web.app`).

- **2026-12-26 — Spec 075: Blindaje de Actualización PWA en iOS/iPhone y Auto-Reparación de Contenedor de Movimientos (SDD):**
  - Creada especificación formal `specs/075-ios-pwa-cache-busting-auto-update/spec.md` (formato EARS).
  - Diseñada e implementada la suite TDD Red-Green en `tests/ios-pwa-cache-busting-auto-update.test.js` (4 pruebas unitarias, alcanzando 372/372 pruebas totales en verde).
  - Actualizado `sw.js` (`contapersonal-v63`): precarga con `cache: "reload"`, red Network-First con `cache: "no-cache"`, `self.clients.claim()` dentro de `e.waitUntil()` y fallback offline con `ignoreSearch: true`.
  - Actualizado `index.html`: versionado `?v=63` en `styles.css` y scripts JS, registro SW con `updateViaCache: 'none'`, comprobación en `visibilitychange` y auto-recarga segura en `controllerchange`.
  - Actualizado `assets/js/app.js`: añadida `ensureUnifiedTransactionsContainer()` en `renderTransactions()` para auto-reparar cualquier `<TBODY>` cacheado en iPhone.
  - Actualizado `firebase.json`: cabeceras `Cache-Control` sin caché agresiva para `sw.js`, `index.html`, JS y CSS.

- **2026-12-26 — Spec 074: Formato Unificado de Movimientos ("Formato Anexo" de 3 Líneas) en Dashboard y Todas las Vistas (SDD):**
  - Creada especificación formal `specs/074-unified-movement-row-format/spec.md` (formato EARS).
  - Diseñada e implementada la suite TDD Red-Green en `tests/unified-movement-row-format.test.js` (3 pruebas cubriendo formato natural de fecha `"21 de diciembre"`, resolución visual de 3 líneas con icono circular y uso unificado en las 4 vistas de movimientos; actualizado `tests/transactions-supplier-column.test.js`; alcanzando 368/368 pruebas totales en verde).
  - Actualizado `assets/js/financeCalculations.js`: Añadidas `formatearFechaNaturalMovimiento()` y `resolverEstiloVisualMovimiento()`.
  - Actualizado `index.html` y `assets/js/app.js`: Creado `renderUnifiedMovementRowHtml()` con icono circular `44×44px`, Línea 1 bold `15px–16px` (Categoría | Monto), Línea 2 `13px` (Cuenta | Fecha natural) y Línea 3 `13px` (Proveedor/Concepto | Acciones), aplicado en Dashboard (`renderDashboard` + botón *"Mostrar más"*), Libro de Movimientos (`renderTransactions` + chips de ordenamiento rápido), Detalles de Cuenta (`renderAccountDetailView`) y Conciliación Bancaria (`renderReconciliationView`).
  - Actualizado `sw.js`: Versión de caché bumped a `contapersonal-v62`.

- **2026-12-26 — Spec 073: Gráfico de Torta SVG Interactivo para Distribución de Gastos en el Dashboard (SDD):**
  - Creada especificación formal `specs/073-dashboard-expenses-pie-chart/spec.md` (formato EARS).
  - Diseñada e implementada la suite TDD Red-Green en `tests/dashboard-expenses-pie-chart.test.js` (4 pruebas unitarias cubriendo cobertura exacta de 360° y paths SVG, caso de 1 sola categoría 100%, estado vacío, consolidación de colas en `"Otros gastos"` e integración en `renderDashboard`, alcanzando 365/365 pruebas totales en verde).
  - Actualizado `assets/js/financeCalculations.js`: Añadidas `PALETA_GRAFICO_TORTA_GASTOS` y `calcularDatosGraficoTortaGastos()`.
  - Actualizado `assets/js/app.js`: Sustituida la lista de barras horizontales de `#dash-category-distribution` en `renderDashboard()` por el gráfico de torta SVG interactivo `#dash-expense-pie-chart`, panel de detalle `#dash-pie-active-detail` y leyenda sincronizada `#dash-expense-pie-legend`.
  - Actualizado `sw.js`: Versión de caché bumped a `contapersonal-v61`.

- **2026-12-21 — Spec 072 (Ajuste UX): Conciliación Bancaria Integrada Dentro de las Opciones de Cada Cuenta (SDD):**
  - Eliminado el módulo separado de conciliación (`data-nav-view="reconciliation"`) del menú lateral en `index.html`.
  - Integrado el acceso directo a conciliación dentro de las opciones de cada cuenta: botón **Conciliar PDF** (`#btn-account-screen-reconcile`) en Detalles de Cuenta y botón rápido `.btn-card-reconcile-account` junto a Editar/Eliminar en cada tarjeta de *Cuentas & Billeteras*.
  - Convertida `#view-reconciliation` en sub-vista contextual de la cuenta activa (`openAccountReconciliation`), mostrando la ficha fija `#reconcile-active-account-badge`, manteniendo resaltada *Cuentas & Billeteras* en el sidebar e incluyendo botón de retorno directo `#btn-back-to-account-detail` (*"Volver a <Cuenta>"*).
  - Actualizada `tests/bank-reconciliation-pdf.test.js` (361/361 pruebas totales en verde) y caché PWA bumped a `contapersonal-v60`.

- **2026-12-21 — Spec 072: Módulo de Conciliación Bancaria con PDF de Estado de Cuenta Mensual (SDD):**
  - Creada especificación formal `specs/072-bank-reconciliation-pdf-module/spec.md` (formato EARS).
  - Diseñada e implementada la suite TDD Red-Green en `tests/bank-reconciliation-pdf.test.js` (5 pruebas unitarias cubriendo extracción con saldo corriente, fechas cortas/signos explícitos, conciliación 1-a-1 con tolerancia ±3 días y transferencias, exportación CSV e integración HTML/JS, alcanzando 361/361 pruebas totales en verde).
  - Actualizado `assets/js/financeCalculations.js`: Añadidas las funciones puras `parsearEstadoCuentaBancario`, `conciliarMovimientosBancarios` y `exportarConciliacionCSV`.
  - Actualizado `index.html`: Añadido ítem de navegación `Conciliación Bancaria` (`data-nav-view="reconciliation"`) y vista completa `#view-reconciliation` con zona drag-and-drop de PDF, panel de pegado manual para PDFs protegidos, KPIs, pestañas de filtro y tabla interactiva.
  - Actualizado `assets/js/app.js`: Añadido botón directo `#btn-account-screen-reconcile` en Detalles de Cuenta, soporte multipágina `{ maxPages: 20, maxOcrPages: 5 }` en `extraerTextoDesdePdf`, controlador completo `renderReconciliationView()` con importación individual/masiva en 1 clic (con inferencia automática de proveedor/categoría, recálculo de saldos y auto-sync Firestore), revisión en modal, edición/eliminación de partidas sobrantes y descarga CSV.
  - Actualizado `sw.js`: Versión de caché bumped a `contapersonal-v59`.

- **2026-12-21 — Spec 071: Afinación Profunda de Detección de Monto Total y Proveedor en Facturas y Boletas (SDD):**
  - Creada especificación formal `specs/071-enhanced-invoice-ocr-extraction/spec.md` (formato EARS).
  - Diseñada e implementada la suite TDD Red-Green en `tests/enhanced-invoice-ocr-extraction.test.js` (5 pruebas unitarias cubriendo priorización TOTAL vs TOTAL NETO/IVA/VUELTO, monto en línea siguiente, ruido OCR `T0TAL` y espacios en miles, decimales internacionales USD/EUR, fallback con `$`, detección contra catálogo propio del usuario `state.suppliers`, rótulos `RAZÓN SOCIAL:`/cabeceras locales y eliminación de `formatCurrency`, alcanzando 356/356 pruebas totales en verde).
  - Actualizado `assets/js/financeCalculations.js`: Nuevos helpers `parsearNumeroMonetarioComprobante` y `extraerMontosDeSegmentoComprobante`, motor de puntuación en `parsearMontoComprobante`, detección enriquecida con catálogo propio + 85+ comercios + rótulos emisor/cabeceras en `inferirProveedorComprobante` y propagación de `proveedoresGuardados` en `extraerDatosDesdeTextoComprobante`.
  - Actualizado `assets/js/app.js`: Corregido `ReferenceError` de `formatCurrency` → `formatMoney` en `procesarTextoYAutocompletar()`, herencia de categoría/medio de pago de proveedores guardados, reconstrucción de líneas reales PDF (`reconstruirLineasDesdeItemsPdf`) + fallback OCR para PDFs escaneados, y preprocesamiento OCR en alta resolución + contraste (`prepararCanvasParaOcr`).
  - Actualizado `sw.js`: Versión de caché bumped a `contapersonal-v58`.

- **2026-12-20 — Spec 070 (Hotfix Auto-Creación DOM + Posicionamiento): Menú CRUD Inmune a `index.html`/`styles.css` Cacheados (SDD):**
  - **Causa Raíz:** (1) `inset: auto !important;` en `styles.css` bloqueaba los valores inline `menu.style.left`/`top`; (2) si `index.html` estaba en caché del navegador/SW (`v54`/`v55`), `document.getElementById("category-plan-context-menu")` devolvía `null` o el antiguo `<div>` sin `.showModal()`; (3) el listener global `document.addEventListener("click")` competía con el cierre del propio `<dialog>`.
  - **Solución:** Creados `ensureCategoryCrudMenuDialog()` y `ensureSubmodalDialog()` en `assets/js/app.js` para autocrear/actualizar ambos `<dialog>` directamente sobre `document.body` con estilos defensivos y listeners idempotentes; eliminado `!important` de `inset: auto` en `assets/css/styles.css` y aplicado `setProperty("left"/"top", ..., "important")` en `abrirMenuContextualCuentaContable()`.
  - Suite completa **351/351 pruebas en verde** (incluida integridad sintáctica) y caché PWA bumped a `contapersonal-v57`.

- **2026-12-20 — Spec 070 (Hotfix Top-Layer): Corrección de Visibilidad del Menú Contextual CRUD de Cuentas Contables (SDD):**
  - **Causa Raíz:** `@keyframes modal-enter` terminaba en `transform: scale(1) translateY(0)` con `forwards`, convirtiendo a `<dialog id="app-modal">` en containing-block de hijos `position: fixed`; al asignar coordenadas de viewport (`clientX`, `clientY`) al menú contextual dentro de `#app-modal`, quedaba posicionado fuera del ancho del diálogo y recortado por su `overflow`.
  - **Solución:** Promovido `#category-plan-context-menu` a `<dialog>` nativo independiente abierto vía `.showModal()` encima de `#app-modal` (con `inset: auto !important; margin: 0 !important; animation: none !important; transform: none !important;` y `::backdrop` transparente en `assets/css/styles.css`), cambiado `modal-enter` final a `transform: none` y añadido soporte de clic derecho también en partidas Split (`.split-select-target`).
  - Pruebas actualizadas en `tests/category-context-menu-plan-crud.test.js` (4/4 aprobadas; 351/351 pruebas totales en verde) y caché PWA bumped a `contapersonal-v56`.

- **2026-12-20 — Spec 070: Menú Contextual (Clic Derecho) con CRUD de Cuentas Contables en Registrar Movimiento (SDD):**
  - Creada especificación formal `specs/070-category-context-menu-plan-crud/spec.md` (formato EARS).
  - Diseñada e implementada la suite TDD Red-Green en `tests/category-context-menu-plan-crud.test.js` (3 pruebas unitarias cubriendo `resolverAccionesCrudCuentaContable`, montaje de `#category-plan-context-menu` en top-layer dentro de `#app-modal`, existencia de `#app-submodal` y enlaces en `app.js`, alcanzando 350/350 pruebas totales en verde).
  - Actualizado `index.html`: Incorporados `#category-plan-context-menu` dentro de `#app-modal` y el diálogo secundario apilado `<dialog id="app-submodal">`.
  - Actualizado `assets/js/financeCalculations.js`: Nueva función pura `resolverAccionesCrudCuentaContable()`.
  - Actualizado `assets/js/app.js`: Implementados `abrirMenuContextualCuentaContable`, `cerrarMenuContextualCuentaContable`, `eliminarCuentaContableConConfirmacion`, `openPlanCatalogCrudSubmodal`, soporte `useSubmodal`/`onSaved` en `openPlanAccountModal` y eventos `contextmenu` / long-press / `#btn-category-crud-menu` en `#col-category` con refresco instantáneo del selector sin perder los datos del movimiento.
  - Actualizado `sw.js`: Versión de caché bumped a `contapersonal-v55`.

- **2026-12-14 — Spec 069: Pantalla de Presentación "ContaPro" con Degradado de Verdes Dólar Americano (SDD):**
  - Creada especificación formal `specs/069-splash-contapro-dollar-green-gradient/spec.md` (formato EARS).
  - Diseñada e implementada la suite TDD Red-Green en `tests/splash-contapro-dollar-green-gradient.test.js` (3 pruebas unitarias verificando degradado `linear-gradient` iniciado en `#85BB65`, soporte `-webkit-background-clip: text`, eliminación de tricolor previo y barra `#splash-brand-bar`, alcanzando 347/347 pruebas totales en verde).
  - Actualizado `index.html`: Título `#splash-brand-title` (`ContaPro`) y barra `#splash-brand-bar` con degradado `linear-gradient(90deg, #85BB65 0%, #4ADE80 38%, #10B981 72%, #059669 100%)`.
  - Actualizado `tests/hide-plan-codes-splash-contapro.test.js`: Alineada la aserción de color del splash con Spec 069.
  - Actualizado `sw.js`: Versión de caché bumped a `contapersonal-v54`.

- **2026-12-08 — Spec 068: Preservar y Mostrar Categoría / Cuenta Contable al Editar Movimientos (SDD):**
  - Creada especificación formal `specs/068-edit-transaction-preserve-category/spec.md` (formato EARS).
  - Diseñada e implementada la suite TDD Red-Green en `tests/edit-transaction-preserve-category.test.js` (4 pruebas unitarias cubriendo emparejamiento por `categoryCode`, subcuentas personalizadas, registros históricos sin `categoryCode`, fallback seguro para cuentas eliminadas y contrato de `openTransactionModal`, alcanzando 344/344 pruebas totales en verde).
  - Actualizado `assets/js/financeCalculations.js`: Nueva función pura `resolverValorSelectorCategoria()`.
  - Actualizado `assets/js/app.js`: Precarga correcta de `#tx-input-category` en `openTransactionModal()` usando `resolverValorSelectorCategoria()` con opción fallback si es histórica.
  - Actualizado `sw.js`: Versión de caché bumped a `contapersonal-v53`.

- **2026-12-08 — Spec 067: Persistencia de Licencia Inmune a Actualizaciones de la App (SDD):**
  - Creada especificación formal `specs/067-license-persistence-across-updates/spec.md` (formato EARS).
  - Diseñada e implementada la suite TDD Red-Green en `tests/license-persistence-across-updates.test.js` (4 pruebas unitarias cubriendo `computarHashSHA256JS` RFC 6234 idéntico a `node:crypto`, restauración por correo autenticado tras regenerar `deviceId`, fusión/restauración de `licenseData` en `fusionarEstadoContable` y contratos de respaldo en `storage.js`, `dbAdapter.js` y `app.js`, alcanzando 340/340 pruebas totales en verde).
  - Actualizado `assets/js/license.js`: Nuevo `computarHashSHA256JS` como fallback real de SHA-256 fuera de HTTPS, y soporte opcional de `authenticatedEmail` en `validarTokenLicencia` y `resolverEstadoLicenciaPersistida` con adopción de `deviceIdAdoptado`.
  - Actualizado `assets/js/storage.js`: Respaldo redundante en cookies persistentes (`contapro_device_id`, `contapro_license_token`) y nuevo helper `getLicenseData()`.
  - Actualizado `assets/js/financeCalculations.js` y `assets/js/dbAdapter.js`: Fusión determinista y sincronización de `licenseData` en Cloud Firestore (`workspaces/{uid}`).
  - Actualizado `assets/js/app.js`: Nueva función `restaurarLicenciaDesdeNube()`, sincronización automática al activar licencia y paso de `authenticatedEmail` en `initLicensing()` y formularios de activación.
  - Actualizado `sw.js`: Versión de caché bumped a `contapersonal-v52`.

- **2026-12-07 — Spec 066: Memorizar y Fijar Cuenta Activa al Crear Movimiento desde Detalles de Cuenta (SDD):**
  - Creada especificación formal `specs/066-account-detail-remember-source-account/spec.md` (formato EARS).
  - Diseñada e implementada la suite TDD Red-Green en `tests/account-detail-remember-source-account.test.js` (4 pruebas unitarias verificando memorización desde botón de detalle y vista activa `account-detail`, selector editable en Dashboard/edición, sugerencia de medio de pago por tipo de cuenta y contrato de `openTransactionModal`/`#tx-locked-account-badge`, alcanzando 336/336 pruebas totales en verde).
  - Actualizado `assets/js/financeCalculations.js`: Nueva función pura `resolverCuentaContextoMovimiento()`.
  - Actualizado `assets/js/app.js`: `openTransactionModal(initialType, txToEdit, preselectedAccountId)` memoriza y fija la cuenta activa mediante `#tx-locked-account-badge` con enlace opcional `#btn-unlock-source-account` ("Cambiar"), preselecciona el medio de pago y elimina los `setTimeout(..., 50)` de `renderAccountDetailView()` y `#ctx-tx-new`.
  - Actualizado `sw.js`: Versión de caché bumped a `contapersonal-v51`.

- **2026-12-07 — Spec 065: Precisión de hasta 8 Decimales para Cuentas y Movimientos en BTC (SDD):**
  - Creada especificación formal `specs/065-btc-eight-decimals-precision/spec.md` (formato EARS).
  - Diseñada e implementada la suite TDD Red-Green en `tests/btc-eight-decimals-precision.test.js` (5 pruebas unitarias cubriendo helpers cripto, formateo sin notación científica de 1 satoshi `0.00000001`, validación y recálculo de saldos BTC a 8 decimales, splits con cuadratura al satoshi, conversión FX hacia BTC con 8 decimales y eliminación de `min="1"` en `app.js`, alcanzando 332/332 pruebas totales en verde).
  - Actualizado `assets/js/financeCalculations.js`: Nuevas funciones `esMonedaCrypto`, `obtenerDecimalesMoneda`, `normalizarMontoMoneda`, `formatearInputDecimal`; precisión `1e8` en `recalcularBalancesCuentas`, `aplicarTransaccionEnCuentas`, `aplicarMovimientoSplitEnCuentas` y `validarMovimientoSplit`; 8 decimales + alias `toAmount` en `calcularConversionMoneda`.
  - Actualizado `assets/js/app.js`: Reemplazo de `min="1"` / `min="0.01"` por `min="0.00000001"`, adaptación dinámica de etiqueta/placeholder para BTC en `openTransactionModal`, eliminación de notación científica en `formatMoney` e inputs de edición, y paso de `account.currency` en Detalle de Cuenta, Dashboard, barra Split y toasts.
  - Actualizado `sw.js`: Versión de caché bumped a `contapersonal-v50`.

- **2026-12-05 — Spec 064: Corrección de Persistencia de Licencia al Recargar y Reporte de Errores (SDD):**
  - Creada especificación formal `specs/064-fix-license-persistence-activation/spec.md` (formato EARS).
  - Diseñada e implementada la suite TDD Red-Green en `tests/license-persistence-activation.test.js` (5 pruebas unitarias cubriendo restauración de licencia perpetua y anual al recargar sin `licensePayload`, rechazo de token de otro dispositivo, soporte de `exp` en string numérico, limpieza de caracteres invisibles de WhatsApp y verificación de `initLicensing()`/`res.error` en `app.js`, alcanzando 327/327 pruebas totales en verde).
  - Actualizado `assets/js/license.js`: Saneamiento de caracteres invisibles Unicode (`[\u200B-\u200F\uFEFF]`) en `validarTokenLicencia()`, validación de `deviceId` y coerción numérica de `exp` en `obtenerEstadoLicencia()`, y nuevo método `resolverEstadoLicenciaPersistida()`.
  - Actualizado `assets/js/app.js`: Corrección de `initLicensing()` para leer `getLicenseToken()` y `getLicensePayload()` y re-validar/auto-reparar al arrancar sin parpadeo visual; corrección de reportes de error (`res.error`, toast `"error"`) y cálculo consistente de `licenseStatus` en `#form-settings-activate-license`, `#form-trial-lock-activate` y `renderLicenseSettings()`.
  - Actualizado `sw.js`: Versión de caché bumped a `contapersonal-v49`.

- **2026-12-05 — Spec 063: Partidas de Movimientos Split Basadas en Cuentas Válidas del Plan Contable (SDD):**
  - Creada especificación formal `specs/063-split-partidas-plan-contable/spec.md` (formato EARS).
  - Diseñada e implementada la suite TDD Red-Green en `tests/split-partidas-plan-contable.test.js` (5 pruebas unitarias verificando eliminación de `"Concepto (ej. Aspiradora, TV...)"`, priorización del Plan Contable para Gastos/Ingresos/Bienes, valor inicial en cuenta válida `plan:...`, validación contable obligatoria en `validarMovimientoSplit` y metadatos `isSubaccount`/`parentCode` en `obtenerCategoriasDesdePlan`, alcanzando 322/322 pruebas totales en verde).
  - Actualizado `assets/js/financeCalculations.js`: Validación de cuenta contable válida o cuenta destino por partida en `validarMovimientoSplit()` y exposición de `parentCode`, `isSubaccount` e `isSystem` en `obtenerCategoriasDesdePlan()`.
  - Actualizado `assets/js/app.js`: Refactor de `renderSplitLines()`, `getSplitTargetOptionsHtml()`, `toggleSplit`, `#btn-add-split-line`, `updateFormTabs()`, guardado `parsedSplitLines` y desglose limpio en `renderTransactions()`.
  - Actualizado `sw.js`: Versión de caché bumped a `contapersonal-v48`.

- **2026-12-04 — Spec 062: Respaldo de BD Firestore y Universalización (Moneda Base Configurable + Nombres Neutros + Multi-idioma ES/EN) (SDD):**
  - Generado respaldo completo de Cloud Firestore (`mi-propia-contabilidad`: 2 colecciones, 11 documentos, 716.3 KB) en `backups/firestore_mi-propia-contabilidad_2026-12-04T22-24-36.json` y creado `.gitignore` excluyendo `backups/` para proteger los datos privados fuera de GitHub.
  - Creada especificación formal `specs/062-universalizar-moneda-base-e-idioma/spec.md` (formato EARS).
  - Creado módulo universal de internacionalización `assets/js/i18n.js` con soporte para Español Neutro Internacional (`es`) e Inglés (`en`), traducción de DOM y traducción de cuentas base del Plan de Cuentas.
  - Diseñada e implementada la suite TDD Red-Green en `tests/universal-currency-i18n.test.js` (6 pruebas aprobadas) y añadida verificación sintáctica de `assets/js/i18n.js` en `tests/syntax-integrity.test.js` (317/317 pruebas totales en verde).
  - Actualizado `assets/js/financeCalculations.js`: Exportados `CURRENCIES_CATALOG_GLOBAL`, `obtenerMonedaBase` y `establecerMonedaBase`; desacoplados de `CLP` fijo `calcularPatrimonioNeto`, `calcularConversionMoneda`, `generarBalanceGeneral` y `fusionarEstadoContable`; neutralizados localismos chilenos en `CATALOGO_PLAN_CUENTAS_PERSONAL_BASE`.
  - Actualizado `assets/js/storage.js`: Añadida clave `finance_language` con `getLanguage()` y `saveLanguage()`.
  - Actualizados `index.html` y `assets/js/app.js`: Incorporada sección de Preferencias Regionales (`#settings-base-currency` y `#settings-language-select`), selector rápido `#currencies-base-select` y cabeceras dinámicas en Monedas, `formatMoney` y reportes dinámicos según moneda base activa, y carga de `assets/js/i18n.js`.
  - Actualizado `sw.js`: Añadido `./assets/js/i18n.js` al caché y versión bumped a `contapersonal-v47`.

- **2026-12-04 — Spec 061: Corrección de Desfase de Fechas por Zona Horaria (Calendario Sin Desplazamiento UTC) (SDD):**
  - Creada especificación formal `specs/061-fix-timezone-date-shift/spec.md` (formato EARS).
  - Diseñada e implementada la suite de pruebas unitarias TDD Red-Green en `tests/date-timezone-fix.test.js` (5 pruebas unitarias verificando formateo exacto sin desfase UTC-3 para registros históricos `T00:00:00.000Z`, normalización segura a `T12:00:00.000Z`, fecha local sin salto después de las 21:00, empate de día calendario en ordenamiento e integración en `app.js`, alcanzando 310/310 pruebas totales en verde).
  - Actualizado `assets/js/financeCalculations.js`: Implementadas y exportadas `obtenerFechaLocalISO`, `normalizarFechaContable` y `formatearFechaCalendario`; unificada la comparación de día calendario en `ordenarTransaccionesPorFecha` y `ordenarTransacciones`.
  - Actualizado `assets/js/app.js`: `formatDate()` delega en `Calculations.formatearFechaCalendario` con `timeZone: "UTC"` (corrigiendo inmediatamente los movimientos ya existentes como SODIMAX $8.750 del 04 de diciembre); `openTransactionModal()` usa `Calculations.obtenerFechaLocalISO()` para el valor por defecto "hoy" (nuevo y duplicado) y `Calculations.normalizarFechaContable(dateVal)` al guardar movimientos estándar y split.
  - Actualizado `sw.js`: Versión de caché bumped a `contapersonal-v46`.

- **2026-12-01 — Spec 060: Ordenamiento Multicriterio de Movimientos por Fecha, Proveedor, Categoría, Cuenta y Monto (SDD):**
  - Creada especificación formal `specs/060-organizar-movimientos-multicriterio/spec.md` (formato EARS).
  - Diseñada e implementada la suite de pruebas unitarias TDD Red-Green en `tests/sort-transactions-multicriteria.test.js` (6 pruebas unitarias verificando ordenamiento por Proveedor con vacíos al final, Categoría, nombre real de Cuenta, Monto asc/desc, integración en `filtrarTransacciones`/`obtenerMovimientosDeCuenta` y presencia de controles/cabeceras UI, alcanzando 305/305 pruebas totales en verde).
  - Actualizado `assets/js/financeCalculations.js`: Implementada y exportada `ordenarTransacciones(transactions, criterio, direccion, accounts)`; integradas las opciones `txSortBy`/`sortBy` y `accounts` en `filtrarTransacciones` y `obtenerMovimientosDeCuenta`.
  - Actualizado `index.html`: Ampliado `#tx-sort-order` con las 10 combinaciones por Fecha, Proveedor, Categoría, Cuenta y Monto (asc/desc) y habilitadas cabeceras clickeables en las 5 columnas (`#th-tx-sort-date`, `#th-tx-sort-supplier`, `#th-tx-sort-category`, `#th-tx-sort-account`, `#th-tx-sort-amount`) con indicadores visuales.
  - Actualizado `assets/js/app.js`: Añadido `state.filters.txSortBy`, sincronización reactiva de indicadores de columna y selector en `renderTransactions`, soporte multicriterio en `renderAccountDetailView` (`#account-detail-sort` y cabeceras clickeables) y paso de `accounts` en la exportación CSV (`#btn-export-csv`).
  - Actualizado `tests/transactions-supplier-column.test.js` para admitir el marcado interno de indicadores de ordenamiento dentro de `<th>`.
  - Actualizado `sw.js`: Versión de caché bumped a `contapersonal-v45`.

- **2026-12-01 — Spec 059: Organización Cronológica de Movimientos por Fecha (SDD):**
  - Creada especificación formal `specs/059-organizar-movimientos-por-fecha/spec.md` (formato EARS).
  - Diseñada e implementada la suite de pruebas unitarias TDD Red-Green en `tests/sort-transactions-by-date.test.js` (5 pruebas unitarias verificando `ordenarTransaccionesPorFecha`, manejo defensivo de fechas inválidas, ordenamiento en `filtrarTransacciones`, orden asc/desc en `obtenerMovimientosDeCuenta` y presencia de controles UI, alcanzando 299/299 pruebas totales en verde).
  - Actualizado `assets/js/financeCalculations.js`: Implementada y exportada `ordenarTransaccionesPorFecha(transactions, direccion = "desc")`; integrada en `filtrarTransacciones`, `obtenerMovimientosDeCuenta` y `fusionarEstadoContable`.
  - Actualizado `index.html`: Incorporado selector `#tx-sort-order` en la barra de filtros del Libro de Movimientos y cabecera interactiva `#th-tx-sort-date` con indicador `#tx-sort-date-indicator`.
  - Actualizado `assets/js/app.js`: Añadido estado `state.filters.txSortOrder`, ordenamiento automático al cargar (`loadStateFromStorage`), al guardar/editar movimientos estándar y split (`openTransactionModal`), en los Últimos Movimientos del Dashboard (`renderDashboard`), y controles interactivos `#tx-sort-order`, `#th-tx-sort-date`, `#account-detail-sort` y `#th-account-detail-sort-date`.
  - Actualizado `sw.js`: Versión de caché bumped a `contapersonal-v44`.

- **2026-12-01 — Hotfix de Arranque y Blindaje Sintáctico (`app.js`):**
  - Corregido error de sintaxis (`SyntaxError`) introducido por dos bloques duplicados sin cerrar en `assets/js/app.js` (líneas 211 y 6715) que impedían la carga del script y dejaban congelada la pantalla de inicio "ContaPro".
  - Protegido `startApp()` en `assets/js/app.js` mediante `try / catch / finally { dismissSplashScreen(); }` para garantizar que el splash screen siempre se desvanezca incluso ante cualquier excepción de arranque.
  - Creada suite automatizada permanente `tests/syntax-integrity.test.js` (8 pruebas con `node:vm`) que valida la compilación sintáctica de todos los archivos JS del proyecto (`app.js`, `financeCalculations.js`, `storage.js`, `dbAdapter.js`, `license.js`, `mockData.js`, `sw.js`) en cada ejecución de pruebas (294/294 pruebas totales en verde).
  - Actualizado `sw.js`: Versión de caché bumped a `contapersonal-v43`.

- **2026-12-01 — Spec 058: Corrección de Desaparición de Cuentas Recién Creadas en Plan de Cuentas por Lápidas Remotas (SDD):**
  - Creada especificación formal `specs/058-fix-plan-account-tombstone-recreation/spec.md` (formato EARS).
  - Diseñada e implementada la suite de pruebas unitarias TDD Red-Green en `tests/plan-account-recreation-sync.test.js` (5 pruebas unitarias verificando supervivencia de `5.06.01.01 - Regalos` frente a lápida remota de código, tolerancia ante desfase de reloj móvil, simetría remota, respeto estricto de eliminaciones por ID exacto y limpieza de `deletedPlanAccounts`, alcanzando 286/286 pruebas totales en verde).
  - Actualizado `assets/js/financeCalculations.js`: Implementada función `resolverVigenciaCuentaPlan()` dentro de `fusionarEstadoContable()` para distinguir lápidas de instancia por `id` único frente a lápidas heredadas por código reutilizable (`code`), purgando códigos obsoletos de `mergedState.deletedPlanAccounts` al recrear cuentas.
  - Actualizado `assets/js/app.js`: Al eliminar cuentas con ID único se registra solo `target.id` en `deletedPlanAccounts` (sin envenenar `target.code`); al crear cuentas en `openPlanAccountModal` se registran `createdAt` y `updatedAt` (ISO), y se añade autogeneración de código correlativo de respaldo para cuentas principales con campo de código oculto.
  - Actualizado `sw.js`: Versión de caché bumped a `contapersonal-v42`.

- **2026-11-30 — Spec 057: Corrección de Retorno y Cierre Definitivo del Visor de Comprobantes PDF (SDD):**
  - Creada especificación formal `specs/057-fix-pdf-viewer-exit-return/spec.md` (formato EARS).
  - Diseñada e implementada la suite de pruebas unitarias TDD Red-Green en `tests/pdf-viewer-exit-return.test.js` (5 pruebas unitarias verificando la regla de cierre forzado `dialog:not([open]) { display: none !important; }` en CSS, estructura limpia sin flex directo y con clase `hidden` en `index.html`, gestión de `hidden` en `app.js` y escuchadores multitáctiles de retorno, alcanzando 281/281 pruebas en verde en el proyecto).
  - Actualizado `assets/css/styles.css`: Regla defensiva `dialog:not([open]) { display: none !important; }` y `dialog[open]#modal-pdf-viewer { display: flex !important; flex-direction: column; }`.
  - Actualizado `index.html`: Eliminadas clases `flex flex-col` de `<dialog id="modal-pdf-viewer">`, agregada clase inicial `hidden`, estructura interna envuelta en contenedor flex y agregado botón de cierre `X` en la cabecera (`#btn-close-pdf-modal-x`).
  - Actualizado `assets/js/app.js`: Remoción de clase `hidden` en `abrirComprobantePdf`, adición obligatoria de `hidden` y reseteo de iframe en `cerrarVisorPdfModal`, y soporte de salida mediante `click`/`touchend` en `#btn-close-pdf-modal`, `#btn-close-pdf-modal-x`, `#btn-quick-back-pdf-bottom`, backdrop click y evento nativo `cancel`.
  - Actualizado `sw.js`: Versión de caché bumped a `contapersonal-v41`.

- **2026-11-29 — Spec 056: Asociación Proveedor ↔ Cuenta Contable con Checkbox de Permanencia (SDD):**
  - Creada especificación formal `specs/056-asociar-proveedor-cuenta-fijar-permanencia/spec.md` (formato EARS).
  - Diseñada e implementada la suite de pruebas unitarias TDD Red-Green en `tests/asociar-proveedor-cuenta-permanencia.test.js` (6 pruebas unitarias verificando búsqueda canónica de proveedores, asociación de cuenta y código con actualización de timestamps, resolución estricta de permanencia condicionada al checkbox, renderizado de `#tx-check-pin-supplier` y los casos de uso reales 'Tottus con Mercado' y 'Doctor Simi con Medicinas Yaneth', alcanzando 276/276 pruebas en verde).
  - Actualizado `assets/js/financeCalculations.js`:
    - Implementadas y exportadas las funciones puras `buscarProveedorPorNombre`, `asociarProveedorConCuenta` y `resolverActualizacionProveedor`.
  - Actualizado `assets/js/app.js`:
    - Incorporado el checkbox `#tx-check-pin-supplier` debajo de la categoría en el modal de transacciones (`openTransactionModal`).
    - Actualizado el listener `onSupplierChanged` para autoseleccionar tanto cuentas base como subcuentas en `#tx-input-category` por código o nombre exacto al ingresar el proveedor.
    - Actualizado el envío del formulario de transacciones para resolver la permanencia en `state.suppliers` mediante `resolverActualizacionProveedor`.
    - Actualizado `openSupplierModal` para cargar el catálogo completo de cuentas/subcuentas y persistir `categoryCode` y `category`.
  - Actualizado `sw.js`: Versión de caché bumped a `contapersonal-v40`.

- **2026-11-29 — Spec 055: Ocultar numeración en displays del Plan de Cuentas y Splash Screen ContaPro Tricolor (SDD):**
  - Creada especificación formal `specs/055-hide-plan-codes-splash-contapro/spec.md` (formato EARS).
  - Diseñada e implementada la suite de pruebas unitarias TDD Red-Green en `tests/hide-plan-codes-splash-contapro.test.js` (5 pruebas unitarias verificando la existencia del splash screen `#app-splash-screen` con "ContaPro" en Amarillo, Azul y Rojo, función `dismissSplashScreen()` en `app.js`, remoción de la columna `<th>Código</th>` y celdas de código en `renderChartOfAccounts()`, eliminación de prefijos numéricos en KPIs y títulos de clases, y ocultamiento de códigos en el modal de edición, alcanzando 270/270 pruebas totales en verde).
  - Actualizado `index.html`:
    - Incorporado `#app-splash-screen` con animación de carga y palabra "ContaPro" con "Con" en Amarillo (`#FACC15`), "ta" en Azul (`#2563EB`) y "Pro" en Rojo (`#DC2626`) junto a barra tricolor decorativa.
    - Actualizada la insignia del Plan de Cuentas en Configuración a "Catálogo Contable · CRUD" sin mención numérica a clases.
  - Actualizado `assets/js/app.js`:
    - Removida columna `Código` de la tabla del Plan de Cuentas; el árbol de jerarquía se visualiza con `↳` y badge "Subcuenta".
    - Eliminados prefijos numéricos en KPIs (`Activos`, `Pasivos`, etc.), títulos de clase y selector de filtro.
    - Ocultado el campo de código contable en el modal `openPlanAccountModal` (`class="hidden"`) preservando su correlativo interno.
    - Ocultadas etiquetas de código en los reportes de Balance General y Estado de Resultados.
    - Implementada y enlazada la función `dismissSplashScreen()` en `startApp()` para una transición fluida al iniciar la app.
  - Actualizado `sw.js`: Versión de caché bumped a `contapersonal-v39`.

- **2026-11-28 — Spec 054: Footer Fijo Inferior y Optimización de Escala Visual en iPhone (SDD):**
  - Creada especificación formal `specs/054-fixed-footer-iphone-scale/spec.md` (formato EARS).
  - Diseñada e implementada la suite de pruebas unitarias TDD Red-Green en `tests/fixed-footer-mobile-scale.test.js` (5 pruebas unitarias verificando que `#app-footer` se ubica tras `</main>`, mantiene `flex-shrink-0` y `footer-safe`, declara escala móvil de 14px y `text-size-adjust: 100%` en `styles.css`, normaliza tamaño de inputs a 16px para evitar auto-zoom de Safari, y redimensiona responsivamente el isotipo de inicio en `index.html`, alcanzando 265/265 pruebas totales en verde).
  - Actualizado `index.html`:
    - Reubicado `#app-footer` fuera del contenedor `<main>`, fijándolo de forma permanente al pie de la aplicación con padding compacto (`py-2 sm:py-2.5 px-3 sm:px-4`).
    - Ajustado el isotipo y contenedor de `#auth-gate-screen` a `w-12 h-12 sm:w-14 sm:h-14` para evitar sobredimensión en la pantalla de bienvenida.
  - Actualizado `assets/css/styles.css`:
    - Incorporada media query `@media screen and (max-width: 640px)` con `html { font-size: 14px; -webkit-text-size-adjust: 100%; text-size-adjust: 100%; }`.
    - Blindado el auto-zoom de iOS Safari fijando `font-size: 16px !important` en inputs, selects y textareas para dispositivos móviles.
  - Actualizada la versión del Service Worker a `contapersonal-v38` en `sw.js`.

- **2026-11-28 — Spec 053 (Fix): Visibilidad Móvil del Indicador de Licencia en iPhone Modo Vertical (SDD):**
  - Identificada la causa de la desaparición del indicador en iPhone vertical: la presencia de la clase `hidden sm:flex` que ocultaba el badge en resoluciones `< 640px` (móviles verticales) y sólo lo desplegaba al girar a horizontal (`>= 640px`).
  - Creada función pura `LicenseManager.generarHtmlBadgeLicencia(status)` en `assets/js/license.js` con clases `flex items-center` universales (sin `hidden sm:flex`) y etiquetas responsivas:
    - Móvil vertical (`sm:hidden`): `Trial: Xd` / `Activa` / `Expirado`.
    - Horizontal y PC (`hidden sm:inline`): `Trial: Xd restantes` / `Licencia Activa` / `Trial Vencido`.
  - Enriquecido `generarEnlaceWhatsApp` para admitir polimorfismo de argumentos (`cadenaSolicitud` o `deviceId, email`).
  - Ajustado `renderAuthWidget` en `assets/js/app.js` (`max-w-[70px] sm:max-w-[120px] md:max-w-[150px]`) para asegurar que el badge y el perfil de usuario convivan armoniosamente sin saltos de línea ni desbordes en pantallas compactas ($\le 375\text{px}$).
  - Creada prueba TDD en `tests/licensing-trial-halterofilia.test.js` verificando ausencia de `hidden sm:flex` y presencia de textos responsivos (8/8 pruebas en verde, 260/260 totales del proyecto).
  - Actualizada la versión del Service Worker a `contapersonal-v37` en `sw.js`.

- **2026-11-28 — Spec 053: Licenciamiento Personal Offline, Trial de 7 Días e Integración Halterofilia (SDD):**
  - Creada especificación formal `specs/053-licensing-trial-halterofilia/spec.md` (formato EARS).
  - Diseñada e implementada la suite de pruebas unitarias TDD Red-Green en `tests/licensing-trial-halterofilia.test.js` (7 pruebas unitarias verificando cómputo de días restantes, detección de vencimiento, formato canónico de solicitud REQ, enlace de WhatsApp, generación y validación de tokens legítimos, rechazo de firmas alteradas o falsificadas, rechazo de tokens vencidos y rechazo de tokens de otros dispositivos, alcanzando 259/259 pruebas totales en verde).
  - Creado módulo de criptografía y validación de licencias `assets/js/license.js` con soporte universal para `crypto.subtle` y `node:crypto`, utilizando la sal maestra secreta `"Halterofilia-SuperSecret-Salt-2026"`.
  - Actualizado `assets/js/storage.js` incorporando las claves y métodos de persistencia para `DEVICE_ID`, `TRIAL_START_DATE`, `LICENSE_TOKEN` y `LICENSE_PAYLOAD`.
  - Actualizado `index.html` con contenedor de badge en cabecera `#header-license-badge-container`, sección de licencia en Configuración `#settings-license-section`, modal de bloqueo de prueba `#modal-trial-lock` y carga secuencial de `assets/js/license.js`.
  - Integrado en `assets/js/app.js`:
    - Métodos reactivos `initLicensing()`, `renderLicenseBadge()`, `renderLicenseSettings()`, `evaluarBloqueoTrial()` y listeners de eventos para activación y copia de código.
    - Llamada a `renderLicenseSettings()` en `renderSettings()`, evaluación de bloqueo en `switchView()` y arranque en `startApp()`.
  - Actualizada la versión del Service Worker a `contapersonal-v36` en `sw.js` incorporando `assets/js/license.js` en los activos cacheados offline.

- **2026-11-28 — Spec 052: Totalización Jerárquica de Cuentas Padre en el Plan de Cuentas (Rollup) (SDD):**
  - Creada especificación formal `specs/052-plan-accounts-hierarchical-rollup/spec.md` (formato EARS).
  - Diseñada e implementada la suite de pruebas unitarias TDD Red-Green en `tests/plan-accounts-hierarchical-rollup.test.js` (5 pruebas unitarias verificando que cuenta padre con 3 hijos de 1, 2 y 3 contiene 6, acumulación con directos previos, balance en activos de Clase 1, soporte multinivel y no duplicación en `calcularResumenPlanCuentas`, alcanzando 252/252 pruebas en verde).
  - Corregido `assets/js/financeCalculations.js`:
    - Incorporado algoritmo bottom-up en `obtenerCatalogoPlanCuentas` que propaga recursivamente `periodMovement` y `balance` desde cuentas hijas a sus cuentas padre inmediatas.
    - Actualizado `calcularResumenPlanCuentas` para sumar únicamente cuentas de nivel superior (raíz), evitando duplicaciones en las tarjetas de totales por clase.
    - Ajustado `generarBalanceGeneral` para excluir cuentas padre consolidadas de la lista detallada y prevenir doble conteo en reportes contables.
  - Actualizada la versión del Service Worker a `contapersonal-v35` en `sw.js`.

- **2026-11-28 — Spec 051: Sincronización Bidireccional Determinista del Plan de Cuentas (LWW) y Unificación de Cuenta 5.1.01 (SDD):**
  - Creada especificación formal `specs/051-plan-accounts-sync-lww/spec.md` (formato EARS).
  - Diseñada e implementada la suite de pruebas unitarias TDD Red-Green en `tests/plan-accounts-sync-lww.test.js` (4 pruebas unitarias verificando resolución LWW ante timestamps remotos más recientes, precedencia local ante timestamps más antiguos o iguales, migración heredada sin timestamp local, e inmunidad ante lápidas de eliminación, alcanzando 247/247 pruebas totales en verde).
  - Corregido `assets/js/financeCalculations.js`:
    - Implementada comparación LWW (`localTime` vs `remoteTime`) en `fusionarEstadoContable` para cuentas del catálogo.
    - Activada la bandera `hasPlanAccountsUpdated` e integrada en `hasChangesFromRemote` para reactividad en la interfaz y persistencia local.
  - Actualizado `assets/js/app.js`:
    - Incorporado timestamp `updatedAt` al crear o actualizar cuentas en `openPlanAccountModal`.
    - Sustituidas llamadas desatendidas a `DbAdapter.syncBidirectional()` por `triggerAutoSync({ notify: false })` en creación, edición y eliminación de cuentas del plan.
    - Saneada y unificada la cuenta `5.1.01` en `loadStateFromStorage` con el nombre canónico `"Alquileres, Gastos Comunes, Jardinería, Reparaciones"` y timestamp fresco.
  - Actualizada la versión del Service Worker a `contapersonal-v34` en `sw.js`.

- **2026-11-28 — Spec 050: Blindaje de Asignación Contable contra Stop-Words y Coherencia de Clase (SDD):**
  - Creada especificación formal `specs/050-fix-nominal-accounts-matching/spec.md` (formato EARS).
  - Diseñada e implementada la suite de pruebas unitarias TDD Red-Green en `tests/nominal-accounts-matching.test.js` (3 pruebas unitarias verificando que stop-words como "otros" no activen subcuentas indebidas, que gastos con código de ingreso no infecten cuentas específicas de clase 5, y que tras reclasificación `5.1.01` y `5.6.02.03` permanezcan en $0, elevando la suite completa a 243/243 pruebas en verde).
  - Corregido `assets/js/financeCalculations.js`:
    - Incorporado conjunto `STOP_WORDS_CAT` en `obtenerCatalogoPlanCuentas` para depurar tokens genéricos antes de comparar.
    - Implementada verificación de coherencia de clase en transacciones de gasto e ingreso evitando desbordamientos cruzados entre Clases 4 y 5.
  - Actualizado `assets/js/app.js`: añadida autorreparación preventiva en `loadStateFromStorage` para transacciones cacheadas.
  - Saneamiento ejecutado exitosamente en Cloud Firestore (`workspaces/KI6tXa4E2WP6o9LBOi7yvuwO9J73`):
    - `TX-1795644643983` ($10.930, "Muni Mercado", Tottus S.A.) asignada a `5.2.01.01 Supermercado`.
    - `TX-1795824079087` ($5.997, "Adornos Navideños") asignada a `5.1.01.04 Reparaciones Casa`.
    - Cuentas `5.1.01` ("Luz") y `5.6.02.03` ("Productos para la Piel...") verificadas con saldo $0 exacto.
  - Actualizada la versión del Service Worker a `contapersonal-v33` en `sw.js`.
  - Verificación global con `node --test tests/*.test.js`: 243/243 pruebas pasando al 100% sin regresiones.

- **2026-11-27 — Spec 049: Menú Contextual con CRUD y Duplicación de Movimientos en Cuentas y Billeteras (SDD):**
  - Creada especificación formal `specs/049-account-transactions-context-menu/spec.md` (formato EARS).
  - Diseñada e implementada la suite de pruebas unitarias TDD Red-Green en `tests/account-transactions-context-menu.test.js` (5 pruebas unitarias verificando componente `#tx-context-menu` en `index.html`, funciones adaptativas `abrirMenuContextualMovimiento` y `cerrarMenuContextualMovimiento`, listeners de `contextmenu` y botón `...` en `renderAccountDetailView`, soporte en `renderTransactions`, despacho de acciones CRUD/duplicación y cierre con Escape/click/scroll, elevando la suite completa a 240/240 pruebas en verde).
  - Actualizado `index.html`: incorporado el menú flotante `#tx-context-menu` con opciones de edición, duplicación, PDF, nuevo movimiento y eliminación.
  - Actualizado `assets/js/app.js`:
    - Implementadas `abrirMenuContextualMovimiento` (con ajuste dinámico a límites del viewport) y `cerrarMenuContextualMovimiento`.
    - Actualizado `renderAccountDetailView`: añadida columna de Acciones en cabecera y filas, clase `account-tx-row`, botón `.btn-tx-actions-menu`, y vinculados listeners de clic derecho, long-press táctil y botón de opciones.
    - Actualizado `renderTransactions`: vinculados listeners de clic derecho en filas del libro de movimientos.
    - Enlazadas las acciones en `setupGlobalEvents` con apertura directa de modales y recálculo contable.
  - Actualizada la versión del Service Worker a `contapersonal-v32` en `sw.js`.
  - Verificación global con `node --test tests/*.test.js`: 240/240 pruebas pasando al 100% sin regresiones.

- **2026-11-27 — Spec 048: Opción de Duplicar Movimiento en Modal de Edición (SDD):**
  - Creada especificación formal `specs/048-duplicate-transaction/spec.md` (formato EARS).
  - Diseñada e implementada la suite de pruebas unitarias TDD Red-Green en `tests/duplicate-transaction.test.js` (5 pruebas unitarias verificando función pura `clonarMovimiento`, inicialización con fecha de hoy por defecto, limpieza de comprobante adjunto, soporte en movimientos split, renderizado condicional de `#btn-duplicate-tx` y transición reactiva del formulario a nuevo registro sin alterar el original, elevando la suite completa a 235/235 pruebas en verde).
  - Implementada en `assets/js/financeCalculations.js` la función pura `clonarMovimiento` exportada para su consumo en la app y tests.
  - Actualizado `assets/js/app.js`:
    - Incorporado el botón `#btn-duplicate-tx` ("Duplicar" con icono `copy`) en el pie del modal de edición de transacciones.
    - Vinculado evento de clic que desvincula `txToEdit = null`, actualiza el título del modal a `"Registrar Nuevo Movimiento (Copia)"`, cambia el botón a `"Guardar Movimiento"`, oculta el botón duplicar, inicializa la fecha con el día actual, limpia el comprobante anterior y emite notificación informativa.
    - El formulario se mantiene 100% editable hasta que el usuario decida guardar el nuevo registro.
  - Actualizada la versión del Service Worker a `contapersonal-v31` en `sw.js`.
  - Verificación global con `node --test tests/*.test.js`: 235/235 pruebas pasando al 100% sin regresiones.

- **2026-11-27 — Spec 047: Visor Integrado de Comprobantes PDF con Retorno Garantizado en iOS / iPhone (SDD):**
  - Creada especificación formal `specs/047-in-app-pdf-viewer/` (`spec.md` en formato EARS).
  - Diseñada e implementada la suite de pruebas unitarias TDD Red-Green en `tests/pdf-viewer-modal.test.js` (5 pruebas unitarias verificando `<dialog id="modal-pdf-viewer">` con controles requeridos en `index.html`, botón de retorno con etiqueta visible y touch target $\ge 44\text{px}$, `abrirComprobantePdf` modal in-app en `assets/js/app.js`, listeners de cierre y liberación de memoria, y vinculación de `.btn-view-invoice` en `renderAccountDetailView`, elevando la suite completa a 230/230 pruebas en verde).
  - Actualizado `index.html`: incorporado el diálogo `<dialog id="modal-pdf-viewer">` con su cabecera sticky, botón de retorno `#btn-close-pdf-modal`, visor `#pdf-viewer-frame`, descarga, compartir y barra flotante de regreso rápido para pantallas móviles.
  - Actualizado `assets/js/app.js`:
    - Reemplazada la implementación legacy de `abrirComprobantePdf` por la apertura reactiva in-app mediante Blob URL local (`URL.createObjectURL`), vinculación a Web Share API y función `cerrarVisorPdfModal()` con revocación de memoria (`URL.revokeObjectURL`).
    - Enlazados los eventos de cierre táctil en `setupGlobalEvents`.
    - Vinculados los botones `.btn-view-invoice` en `renderAccountDetailView` para permitir visualización homogénea en detalles de cuenta.
  - Actualizada la versión del Service Worker a `contapersonal-v30` en `sw.js`.
  - Verificación global con `node --test tests/*.test.js`: 230/230 pruebas pasando al 100% sin regresiones.

- **2026-11-26 — Spec 046: Dinamismo Estricto de Cuentas Nominales en Plan de Cuentas y Purgado de Saldos Residuales (SDD):**
  - Creada especificación formal `specs/046-dynamic-nominal-accounts-plan/` (`spec.md` en formato EARS).
  - Diseñada e implementada la suite de pruebas unitarias TDD Red-Green en `tests/plan-accounts-dynamic-movements.test.js` (5 pruebas unitarias verificando neutralización a 0 de saldos residuales en cuentas de Clase 4 y 5, acumulación dinámica exclusiva de transacciones vivas, prioridad estricta de `categoryCode` sobre búsqueda difusa, función de saneamiento `sanearCuentasPlanNominales`, y persistencia limpia sin saldos congelados en `openPlanAccountModal`, elevando la suite completa a 225/225 pruebas en verde).
  - Corregido `assets/js/financeCalculations.js`:
    - Incorporada función pura `sanearCuentasPlanNominales` y exportada en la interfaz pública.
    - `obtenerCatalogoPlanCuentas`: garantiza `balance = 0` y `periodMovement = 0` para cuentas de Clase 4 y 5 antes de acumular transacciones, y evalúa `tx.categoryCode` prioritariamente.
    - `fusionarEstadoContable`: sanea automáticamente `mergedPlanAccounts` durante la sincronización multi-dispositivo.
  - Corregido `assets/js/app.js`:
    - `openPlanAccountModal`: evita congelar `periodMovement` en cuentas nominales.
    - `loadStateFromStorage`: ejecuta saneamiento proactivo de `state.planAccounts` y persiste cambios limpios.
  - Saneamiento ejecutado exitosamente en Cloud Firestore (`workspaces/KI6tXa4E2WP6o9LBOi7yvuwO9J73`), neutralizando a $0 los $35.000 de `5.3.01` y $408.000 de `5.1.01`.
  - Actualizada la versión del Service Worker a `contapersonal-v29` en `sw.js`.
  - Verificación global con `node --test tests/*.test.js`: 225/225 pruebas pasando al 100% sin regresiones.

- **2026-11-26 — Spec 045: Botón y Vista Dedicada para Base de Datos en la Nube (Firebase Cloud Firestore) (SDD):**
  - Creada especificación formal `specs/045-cloud-db-button-view/` (`spec.md` en formato EARS).
  - Diseñada e implementada la suite de pruebas unitarias TDD Red-Green en `tests/cloud-db-modular-view.test.js` (5 pruebas unitarias verificando presencia de tarjeta y botón `#btn-settings-open-cloud-db` en `#view-settings`, vista dedicada `#view-cloud-db` con botón de retorno a `settings`, preservación intacta de controles e inputs de Firestore, registro de `cloud-db` en `VIEW_METADATA` y mapeo de sub-vista a `settings` en `switchView`, elevando la suite a 220/220 pruebas en verde).
  - Actualizado `index.html`: sustituido el bloque embebido de Firestore en `#view-settings` por la tarjeta `#settings-cloud-db-section`, e incorporada la sección `<section id="view-cloud-db">` con su cabecera de retorno y controles de nube.
  - Actualizado `assets/js/app.js`: añadida `"cloud-db"` a `VIEW_METADATA`, incorporada en `switchView` como sub-vista de `settings`, añadida a `renderActiveView()`, y actualización sincronizada del badge `#settings-cloud-db-badge`.
  - Actualizada la versión del Service Worker a `contapersonal-v28` en `sw.js`.
  - Verificación global con `node --test tests/*.test.js`: 220/220 pruebas pasando al 100% sin regresiones.

- **2026-11-26 — Spec 044: Modularización de Configuración (Monedas, Proveedores y Retiro de Supabase) (SDD):**
  - Creada especificación formal `specs/044-settings-buttons-remove-supabase/` (`spec.md` en formato EARS).
  - Diseñada e implementada la suite de pruebas unitarias TDD Red-Green en `tests/settings-modular-sections.test.js` (5 pruebas unitarias verificando retiro de bloques Supabase, existencia de tarjetas y botones hacia `currencies` y `suppliers`, existencia de vistas dedicadas con botones de retorno a `settings`, y asociación de `currencies` y `suppliers` como sub-vistas de `settings` en `switchView` y `VIEW_METADATA`).
  - Actualizado `index.html`: eliminada la sección "Conexión a Base de Datos Real (Supabase PostgreSQL)", reemplazadas las tablas embebidas de divisas y proveedores por tarjetas de acceso con botones (`#btn-settings-open-currencies`, `#btn-settings-open-suppliers`), e incorporadas las vistas dedicadas `#view-currencies` y `#view-suppliers` con botones "Volver a Configuración".
  - Actualizado `assets/js/app.js`: registradas las vistas `currencies` y `suppliers` en `VIEW_METADATA`, incluidas en `switchView` (destacando el menú `settings` en el sidebar), y conectadas en `renderActiveView()`.
  - Actualizada la versión del Service Worker a `contapersonal-v27` en `sw.js`.
  - Verificación global con `node --test tests/*.test.js`: 215/215 pruebas pasando al 100% sin regresiones.

- **2026-11-26 — Spec 043: Reubicación de "Plan de Cuentas" del Menú Principal a "Configuración" (SDD):**
  - Creada especificación formal `specs/043-move-plan-accounts-to-settings/` (`spec.md` en formato EARS).
  - Diseñada e implementada la suite de pruebas unitarias TDD Red-Green en `tests/plan-accounts-in-settings.test.js` (4 pruebas unitarias verificando la ausencia de `chart-of-accounts` en el sidebar nav, presencia de la tarjeta interactiva en `#view-settings`, marcación de `settings` como menú activo durante la visualización del catálogo contable, y presencia del botón de retorno "Volver a Configuración" en la toolbar, elevando la suite completa a 210/210 pruebas en verde).
  - Actualizado `index.html`: retirado el botón de Plan de Cuentas del menú lateral e incorporada la tarjeta `#settings-plan-accounts-section` en `#view-settings`.
  - Actualizado `assets/js/app.js`: adaptado `switchView` para asociar `chart-of-accounts` con el ítem de navegación `settings`, e incorporado el botón de retorno rápido a Configuración en `renderChartOfAccounts`.
  - Actualizada la versión del Service Worker a `contapersonal-v26` en `sw.js`.
  - Verificación global con `node --test tests/*.test.js`: 210/210 pruebas pasando al 100% sin regresiones.

- **2026-11-26 — Spec 042: Sincronización LWW de Divisas, Coherencia de Patrimonio Neto y Pull Periódico Multi-Dispositivo (SDD):**
  - Creada especificación formal `specs/042-currency-sync-networth/` (`spec.md` en formato EARS).
  - Diseñada e implementada la suite de pruebas unitarias TDD Red-Green en `tests/currency-sync-networth.test.js` (5 pruebas unitarias verificando resolución LWW en monedas, adopción de tasas reales frente a demo, cuadratura matemática exacta de los $46.150.000$ CLP correspondientes a los 0.71 BTC a $65.000.000$ CLP/BTC, saneamiento seguro bajo 700KB para Firestore, y fusión con recálculo de saldos de las transacciones del teléfono móvil, elevando la suite completa a 206/206 pruebas en verde).
  - Corregido `assets/js/financeCalculations.js` (`fusionarEstadoContable`): incorporada resolución LWW con `updatedAt` y comparación de tasas en divisas, detección de cambios `hasCurrenciesUpdated` integrada en `hasChangesFromRemote`, y ajustado el umbral por defecto de `sanearWorkspaceParaNube` a 700.000 bytes.
  - Corregido `assets/js/dbAdapter.js`: ajuste de `sanearWorkspaceParaNube` a 700.000 bytes en `saveRemoteWorkspace`.
  - Corregido `assets/js/storage.js`: eliminada errata sintáctica de barra diagonal en `DB_CONFIG`.
  - Actualizado `assets/js/app.js`: incorporación de sondeo periódico en segundo plano cada 20 segundos para sincronizar automáticamente cambios entre dispositivos en vivo cuando la app está visible, y persistencia de divisas en `Storage.saveCurrencies` tras el merge.
  - Consolidado y restaurado el documento remoto en Firestore (`workspaces/KI6tXa4E2WP6o9LBOi7yvuwO9J73` y `workspaces/main`) con las 23 cuentas, los 8 movimientos (incluidos los 3 del móvil), los 4 proveedores deduplicados y las divisas con BTC a $65.000.000$ CLP.
  - Actualizada la versión del Service Worker a `contapersonal-v25` en `sw.js`.
  - Verificación global con `node --test tests/*.test.js`: 206/206 pruebas pasando al 100% sin regresiones.

- **2026-11-25 — Spec 041: Fiabilidad de Sincronización Multi-Transacción Móvil y Deduplicación Estricta de Proveedores (SDD):**
  - Creada especificación formal `specs/041-sync-transactions-suppliers-dedup/` (`spec.md` en formato EARS, `plan.md`, `tasks.md`).
  - Diseñada e implementada la suite de pruebas unitarias TDD Red-Green en `tests/sync-transactions-suppliers-dedup.test.js` (6 pruebas unitarias verificando normalización canónica, deduplicación de proveedores, fusión bidireccional por ID y nombre canónico, saneamiento del tamaño de workspace para respetar el límite de 1MB de Firestore, cola `hasPendingSync` en `triggerAutoSync`, elevando la suite completa a 201/201 pruebas en verde).
  - Implementadas en `assets/js/financeCalculations.js` las funciones puras `canonicalizarNombreProveedor(name)`, `deduplicarProveedores(suppliersList)` y `sanearWorkspaceParaNube(workspaceData, maxBytes = 900000)`, y actualizada `fusionarEstadoContable` para indexar y fusionar proveedores por ID y clave canónica unificada.
  - Actualizado `assets/js/dbAdapter.js` integrando `sanearWorkspaceParaNube` en `saveRemoteWorkspace` y validando estrictamente el resultado en `syncBidirectional` para impedir falsos positivos.
  - Actualizado `assets/js/app.js` incorporando la bandera `hasPendingSync` en `triggerAutoSync` para que las transacciones cargadas en ráfaga no se pierdan, control anti-duplicados canónico en la carga de transacciones y configuración, auto-resolución de OCR a proveedores existentes, saneamiento automático en `loadStateFromStorage` y compresión de fotos de comprobantes a 800px / JPEG 0.58 (~30-50KB).
  - Actualizada la versión del Service Worker a `contapersonal-v24` en `sw.js`.
  - Verificación global con `node --test tests/*.test.js`: 201/201 pruebas pasando al 100% sin regresiones.

- **2026-11-25 — Spec 040: Reconocimiento Facial, Validación de Usuario Nuevo por Correo y Renombrado a Configuración (SDD):**
  - Creada especificación formal `specs/040-facial-email-config/` (`spec.md` en formato EARS, `plan.md`, `tasks.md`).
  - Diseñada e implementada la suite de pruebas unitarias TDD Red-Green en `tests/facial-email-config.test.js` (5 pruebas verificando persistencia biométrica en `Storage`, botón y flujo de Reconocimiento Facial / Face ID, payload de verificación y control `puedeAccederApp`, métodos `sendEmailVerification`/`lookupUserData` en `DbAdapter`, y renombrado de "Base de Datos & Ajustes" a "Configuración", elevando la suite completa a 195/195 pruebas en verde).
  - Implementadas en `assets/js/financeCalculations.js` las funciones puras `construirPayloadEmailVerification` y parametrizada `puedeAccederApp`.
  - Implementados en `assets/js/storage.js` los métodos `getBiometricCredential`, `saveBiometricCredential` y `clearBiometricCredential`.
  - Implementados en `assets/js/dbAdapter.js` los métodos `sendEmailVerification` y `lookupUserData`, disparando el envío automático tras el registro de usuario.
  - Actualizado `index.html` renombrando "Base de Datos & Ajustes" a "Configuración" en la navegación lateral, incorporando el botón `#btn-gate-biometric-login`, el panel de verificación `#gate-email-verification-panel`, la tarjeta de biometría en Configuración y el modal `#modal-face-scanner`.
  - Actualizado `assets/js/app.js` con `VIEW_METADATA.settings.title = "Configuración"`, controladores de Reconocimiento Facial (WebAuthn y cámara) y validación de correo.
  - Actualizada la versión del Service Worker a `contapersonal-v23` en `sw.js`.
  - Verificación global con `node --test tests/*.test.js`: 195/195 pruebas pasando al 100% sin regresiones.

- **2026-11-24 — Spec 039: Archivo de Proveedores y Autocompletado Inteligente en Movimientos (SDD):**
  - Creada especificación formal e implementada suite de pruebas unitarias TDD Red-Green en `tests/suppliers-catalog.test.js` (6 pruebas cubriendo `crearProveedorObjeto`, `extraerProveedoresDesdeTransacciones`, persistencia en `Storage.getSuppliers`/`saveSuppliers`, fusión LWW con lápidas `deletedSuppliers` en `fusionarEstadoContable`, vinculación `<datalist id="suppliers-datalist">` en `#tx-input-supplier`, y sección de administración en Configuración, elevando la suite completa a 190/190 pruebas en verde).
  - Implementadas en `assets/js/financeCalculations.js` las funciones puras `crearProveedorObjeto` y `extraerProveedoresDesdeTransacciones`, y actualizada `fusionarEstadoContable` para soportar `suppliers` y `deletedSuppliers`.
  - Implementados en `assets/js/storage.js` los métodos `getSuppliers`, `saveSuppliers`, `getDeletedSuppliers`, `saveDeletedSuppliers` con aislamiento dinámico por UID y soporte en respaldos JSON.
  - Actualizado `assets/js/dbAdapter.js` para persistir `suppliers` y `deletedSuppliers` en Firestore y sincronizar bidireccionalmente.
  - Actualizado `index.html` con tarjeta de Directorio de Proveedores en Configuración y adaptado `assets/js/app.js` con autocompletado inteligente de categoría/medio de pago en `#tx-input-supplier`, auto-registro al guardar movimientos y CRUD de proveedores en Configuración.
  - Actualizada la versión del Service Worker a `contapersonal-v22` en `sw.js`.
  - Verificación global con `node --test tests/*.test.js`: 190/190 pruebas pasando al 100% sin regresiones.

- **2026-11-24 — Spec 038: Columna Explícita de Proveedor/Beneficiario en Libro de Movimientos y Detalle de Cuenta (SDD):**
  - Creada especificación formal e implementada suite de pruebas unitarias TDD Red-Green en `tests/transactions-supplier-column.test.js` (4 pruebas verificando cabecera de tabla en `index.html`, celdas de proveedor con icono y colspan=8 en `app.js`, tabla de Detalle de Cuenta, y búsqueda textual por proveedor en `filtrarTransacciones`, elevando la suite completa a 184/184 pruebas en verde).
  - Añadida columna `Proveedor / Beneficiario` en la tabla de `#view-transactions` en `index.html`.
  - Adaptado `renderTransactions` y `renderAccountDetailView` en `assets/js/app.js` para renderizar la columna dedicada con icono `store`.
  - Habilitada la búsqueda por proveedor en `Calculations.filtrarTransacciones` en `assets/js/financeCalculations.js` y actualizado el placeholder de `#tx-search`.
  - Actualizada la versión del Service Worker a `contapersonal-v21` en `sw.js`.
  - Verificación global con `node --test tests/*.test.js`: 184/184 pruebas pasando al 100% sin regresiones.
- **2026-11-24 — Spec 037: Replicación Fiable Multi-Dispositivo de Saldos de Cuentas y Forzado de Descarga desde la Nube (SDD):**
  - Creada especificación formal e implementada suite de pruebas unitarias TDD Red-Green en `tests/account-sync-mobile.test.js` (6 pruebas verificando adopción remota de saldos no nulos cuando el móvil tiene 0, resolución por timestamp de workspace, preservación de ediciones locales legítimas, aborto seguro de sync ante caídas de red, y método `forcePullFromRemote`, elevando la suite completa a 180/180 pruebas en verde).
  - Refactorizada la función pura `fusionarEstadoContable` en `assets/js/financeCalculations.js` para resolver empates de marcas de tiempo favoreciendo saldos configurados sobre ceros por defecto y considerando timestamps del workspace remoto.
  - Robustecido `DbAdapter.fetchRemoteWorkspace` y `DbAdapter.syncBidirectional` en `assets/js/dbAdapter.js` para distinguir entre documento inexistente (404) y fallos de red/autorización, evitando sobrescrituras accidentales.
  - Implementado `DbAdapter.forcePullFromRemote` y agregado botón `#btn-firebase-force-pull` en `index.html` y `assets/js/app.js` para permitir al usuario forzar la descarga y sobreescritura limpia desde la nube en caso de discrepancias de caché en móviles.
  - Unificada la invocación de auto-sincronización en creación, edición y eliminación de cuentas mediante `triggerAutoSync({ notify: false })`.
  - Actualizada la versión del Service Worker a `contapersonal-v20` en `sw.js`.
  - Verificación global con `node --test tests/*.test.js`: 180/180 pruebas pasando al 100% sin regresiones.
- **2026-11-24 — Spec 036: Blindaje de Saldos Locales contra Sobreescritura en Sincronización y Precisión Decimal Cripto (SDD):**
  - Creada especificación formal `specs/036-blindaje-saldos-decimales-btc/` (`spec.md` en formato EARS, `plan.md`, `tasks.md`).
  - Diseñada e implementada la suite de pruebas unitarias TDD Red-Green en `tests/crypto-balance-protection.test.js` (4 pruebas verificando que una modificación local de 0.45 BTC no sea pisada por saldo remoto 0, prevalencia local ante empate o ausencia de timestamps, recálculo de punto flotante en criptomonedas y soporte de hasta 8 decimales en `formatMoney`, elevando la suite completa a 174/174 pruebas en verde).
  - Corregida en `assets/js/financeCalculations.js` la función pura `fusionarEstadoContable` eliminando la herencia errónea del timestamp del documento completo sobre cuentas remotas individuales y asegurando prevalencia local ante empate.
  - Actualizado `formatMoney` en `assets/js/app.js` para detectar criptomonedas (`BTC`, `ETH`, `SAT`) y desplegar hasta 8 decimales significativos sin truncar a cero.
  - Actualizado el Service Worker `sw.js` a la versión de caché `contapersonal-v19`.

- **2026-11-24 — Spec 035: Sincronización Multi-Dispositivo con Precedencia Temporal y Replicación de Saldos (SDD):**
  - Creada especificación formal `specs/035-sincronizacion-saldos-cuentas/` (`spec.md` en formato EARS, `plan.md`, `tasks.md`).
  - Diseñada e implementada la suite de pruebas unitarias TDD Red-Green en `tests/account-balance-sync.test.js` (6 pruebas cubriendo estampado de `updatedAt` en `crearCuentaObjeto`, precedencia remota sobre local por timestamp, precedencia ante cuentas legacy sin timestamp, adopción de saldos actualizados y recálculo determinista con transacciones combinadas, alcanzando 170/170 pruebas en verde).
  - Implementada en `assets/js/financeCalculations.js` la resolución temporal LWW y la detección exhaustiva de mutaciones de cuentas (`hasAccountsUpdated`) en `fusionarEstadoContable`.
  - Actualizado `assets/js/app.js` en `openAccountEditModal` (`account.updatedAt = new Date().toISOString()`), `form-new-account` y transacciones.
  - Actualizado `assets/js/dbAdapter.js` con retroalimentación contextual de sincronización.
  - Actualizado el Service Worker `sw.js` a la versión de caché `contapersonal-v18`.

- **2026-11-23 — Spec 034: Extracción de Datos desde Factura / Boleta PDF y Autocompletado de Campos (SDD):**
  - Creada especificación formal `specs/034-extraccion-datos-pdf-factura/` (`spec.md` en formato EARS, `plan.md`, `tasks.md`).
  - Diseñada e implementada la suite de pruebas unitarias TDD Red-Green en `tests/pdf-data-extraction.test.js` (7 pruebas cubriendo parseo de fecha, importe total descartando subtotales, inferencia de proveedor, medio de pago, categoría en el plan de cuentas, consolidación y presencia de librerías y componentes UI, alcanzando 164/164 pruebas en verde).
  - Implementadas en `assets/js/financeCalculations.js` las funciones puras `parsearFechaComprobante`, `parsearMontoComprobante`, `inferirProveedorComprobante`, `inferirMedioPagoComprobante`, `inferirCategoriaComprobante` y `extraerDatosDesdeTextoComprobante`.
  - Integradas las librerías CDN `PDF.js` y `Tesseract.js` en `index.html`.
  - Integrada la extracción cliente-side (`extraerTextoDesdePdf`, `extraerTextoDesdeImagen`) y autocompletado reactivo en `openTransactionModal` de `assets/js/app.js` con banner informativo `#tx-auto-extracted-banner`.
  - Actualizado el Service Worker `sw.js` a la versión de caché `contapersonal-v17`.

- **2026-11-23 — Spec 033: Registro de Proveedor, Factura/Boleta PDF y Conversión de Fotos en Transacciones (SDD):**
  - Creada especificación formal `specs/033-proveedor-factura-boleta-pdf/` (`spec.md` en formato EARS, `plan.md`, `tasks.md`).
  - Diseñada e implementada la suite de pruebas unitarias TDD Red-Green en `tests/proveedor-factura-pdf.test.js` (6 pruebas verificando columnas en `schema.sql`, funciones puras `normalizarProveedor` y `generarNombreComprobante` en `financeCalculations.js`, validación defensiva en `validarTransaccion`, controles en `openTransactionModal` de `app.js` y renderizado de proveedor y botón PDF en `renderTransactionsTable`, elevando la suite completa a 157/157 pruebas en verde).
  - Actualizado `schema.sql` con columnas `supplier`, `invoice_pdf` e `invoice_name`.
  - Integrada librería jsPDF en `index.html`.
  - Implementado en `app.js` el campo de proveedor, captura de foto con cámara móvil (`capture="environment"`), compresión en canvas, compilación de PDF, vista previa y visor de documentos.
  - Actualizada la versión del Service Worker a `contapersonal-v16` en `sw.js`.
  - Verificación global con `node --test tests/*.test.js`: 157/157 pruebas pasando al 100% sin regresiones.
- **2026-11-22 — Spec 032: Header de Aplicación en 2 Líneas (SDD):**
  - Creada especificación formal `specs/032-header-dos-lineas/` (`spec.md` en formato EARS, `plan.md`, `tasks.md`).
  - Diseñada e implementada la suite de pruebas unitarias TDD Red-Green en `tests/header-two-lines.test.js` (4 pruebas verificando estructura flex-col de 2 filas, marca institucional + auth widget en Fila 1, título de vista + acciones y menú en Fila 2, y visibilidad permanente de `#page-title` en móvil, elevando la suite completa a 151/151 pruebas en verde).
  - Actualizado `index.html` organizando `<header>` en dos filas y adaptado [styles.css](file:///d:/Carpetas/Desarrollos/Desarrollos%20WEB/Contabilidad%20Personal/assets/css/styles.css).
  - Actualizada la versión del Service Worker a `contapersonal-v15` en `sw.js`.
  - Verificación global con `node --test tests/*.test.js`: 151/151 pruebas pasando al 100% sin regresiones.
- **2026-11-22 — Spec 031: Estabilidad y Visibilidad de Header y Footer en iPhone (iOS Safari) (SDD):**
  - Creada especificación formal `specs/031-viewport-ios-header-footer/` (`spec.md` en formato EARS, `plan.md`, `tasks.md`).
  - Diseñada e implementada la suite de pruebas unitarias TDD Red-Green en `tests/ios-viewport-header-footer.test.js` (4 pruebas verificando `viewport-fit=cover`, soporte `100dvh` / `-webkit-fill-available`, `.header-safe` con `env(safe-area-inset-top)`, optimización de botones móviles en `<header>`, y `.footer-safe` con `env(safe-area-inset-bottom)` y `main-scroll-safe`, elevando la suite completa a 147/147 pruebas en verde).
  - Actualizado `index.html` y `assets/css/styles.css` con viewport dinámico, clases seguras e insets para iPhone.
  - Actualizada la versión del Service Worker a `contapersonal-v14` en `sw.js`.
  - Verificación global con `node --test tests/*.test.js`: 147/147 pruebas pasando al 100% sin regresiones.
- **2026-11-22 — Spec 030: Header de Aplicación con Identidad de Marca y Menú a la Derecha (SDD):**
  - Creada especificación formal `specs/030-header-marca-menu-derecha/` (`spec.md` en formato EARS, `plan.md`, `tasks.md`).
  - Diseñada e implementada la suite de pruebas unitarias TDD Red-Green en `tests/header-layout.test.js` (3 pruebas verificando marca "ContaPersonal" y subtítulo "Finanzas Personales" a la izquierda, botón `#btn-open-sidebar` a la derecha con texto "Menú" y preservación de selectores `#page-title` y `#page-subtitle`, elevando la suite completa a 143/143 pruebas en verde).
  - Actualizado `index.html` reestructurando `<header>` con branding a la izquierda y menú a la derecha, y adaptado `assets/js/app.js` en `initNavigation()` para soportar drawer en móvil y alternancia de sidebar en PC.
  - Actualizada la versión del Service Worker a `contapersonal-v13` en `sw.js`.
  - Verificación global con `node --test tests/*.test.js`: 143/143 pruebas pasando al 100% sin regresiones.
- **2026-11-22 — Spec 029: Ergonomía Móvil de Cuentas Financieras (2 por Fila en iPhone) (SDD):**
  - Creada especificación formal `specs/029-ergonomia-cuentas-movil/` (`spec.md` en formato EARS, `plan.md`, `tasks.md`).
  - Diseñada e implementada la suite de pruebas unitarias TDD Red-Green en `tests/accounts-responsive.test.js` (3 pruebas verificando cuadrícula responsiva `grid-cols-2` en `#accounts-grid`, padding adaptado `p-3 sm:p-5` y proporciones de iconos `w-7 h-7 sm:w-10 sm:h-10`, elevando la suite completa a 140/140 pruebas en verde).
  - Actualizado `index.html` en `#accounts-grid` para 2 columnas por fila en móviles y `assets/js/app.js` en `renderAccounts()` compactando botones, badges, iconos y saldos sin desbordes.
  - Actualizada la versión del Service Worker a `contapersonal-v12` en `sw.js`.
  - Verificación global con `node --test tests/*.test.js`: 140/140 pruebas pasando al 100% sin regresiones.
- **2026-11-22 — Spec 028: Ergonomía Móvil del Dashboard y Alineación Inferior del Footer (SDD):**
  - Creada especificación formal `specs/028-ergonomia-dashboard-footer/` (`spec.md` en formato EARS, `plan.md`, `tasks.md`).
  - Diseñada e implementada la suite de pruebas unitarias TDD Red-Green en `tests/dashboard-responsive-footer.test.js` (4 pruebas verificando cuadrícula de 2 columnas en móvil `grid-cols-2`, compactación de tarjetas `p-3 sm:p-5`, cuadrícula responsiva de presupuestos y layout flexbox con `mt-auto` en `#app-footer` y `flex-col` en `<main>`, elevando la suite completa a 137/137 pruebas en verde).
  - Actualizado `index.html` ajustando el grid y dimensiones de métricas en `#view-dashboard` para visualización de 2 por fila en iPhone y aplicando `mt-auto` + `flex flex-col` para garantizar el posicionamiento inferior del footer en PC.
  - Actualizada la versión del Service Worker a `contapersonal-v11` en `sw.js`.
  - Verificación global con `node --test tests/*.test.js`: 137/137 pruebas pasando al 100% sin regresiones.
- **2026-11-22 — Spec 027: Footer de Créditos, Versión y Contacto (SDD):**
  - Creada especificación formal `specs/027-footer-creditos/` (`spec.md` en formato EARS, `plan.md`, `tasks.md`).
  - Diseñada e implementada la suite de pruebas unitarias TDD Red-Green en `tests/footer-credits.test.js` (4 pruebas exhaustivas verificando autoría "Análisis y Diseño: Andres Aguiar", versión "V1.0 — Santiago de Chile", enlace funcional y seguro a WhatsApp `https://wa.me/56933395447`, y presencia en `#app-footer` y `#auth-gate-screen`, elevando la suite completa a 133/133 pruebas en verde).
  - Incorporado en `index.html` el elemento semántico `<footer id="app-footer">` al final de `<main>` y el bloque correspondiente en `#auth-gate-screen` con diseño responsive Tailwind para temas claro y oscuro.
  - Actualizada la versión del Service Worker a `contapersonal-v10` en `sw.js`.
  - Verificación global con `node --test tests/*.test.js`: 133/133 pruebas pasando al 100% sin regresiones.
- **2026-11-22 — Spec 026: Edición de Saldo Inicial en Cuentas Financieras (SDD):**
  - Creada especificación formal `specs/026-edicion-saldo-inicial-cuentas/` (`spec.md` aprobada en formato EARS, `plan.md`, `tasks.md`).
  - Diseñada e implementada la suite de pruebas unitarias TDD Red-Green en `tests/account-initial-balance-edit.test.js` (5 pruebas exhaustivas verificando validación de saldo inicial en `validarEdicionCuenta`, normalización de pasivo en `normalizarSaldoInicialCuenta`, recálculo inmediato en cuentas sin movimientos y en cuentas con movimientos mixtos de ingresos/gastos/transferencias, y tratamiento de tarjetas de crédito, elevando la suite completa a 129/129 pruebas en verde).
  - Implementada en `assets/js/financeCalculations.js` la función pura `normalizarSaldoInicialCuenta(type, initialBalance)` y extendida `validarEdicionCuenta`.
  - Actualizado `assets/js/app.js` en `openAccountEditModal` para incluir `#acc-edit-input-balance` con ayuda y etiqueta contextual reactiva, conectando el recálculo atómico de balances con `recalcularBalancesCuentas`, persistencia en `Storage.saveAccounts` y auto-sincronización con Firestore.
  - Actualizada la versión del Service Worker a `contapersonal-v9` en `sw.js`.
  - Verificación global con `node --test tests/*.test.js`: 129/129 pruebas pasando al 100% sin regresiones.
- **2026-11-22 — Spec 025: CRUD Completo de Movimientos en Libro de Movimientos (SDD):**
  - Creada especificación formal `specs/025-crud-movimientos/` (`spec.md` en formato EARS, `plan.md`, `tasks.md`).
  - Diseñada e implementada la suite de pruebas unitarias TDD Red-Green en `tests/transactions-crud.test.js` (5 pruebas exhaustivas verificando recálculo contable de saldos `recalcularBalancesCuentas` con ingresos, gastos, transferencias y splits, edición de movimientos con ajuste contable en cuentas involucradas, eliminación de movimientos con restauración de fondos, prevención de resurrección de transacciones eliminadas mediante lápidas `deletedTransactions` en `fusionarEstadoContable`, y robustez ante listas vacías o valores nulos, elevando la suite completa a 124/124 pruebas en verde).
  - Implementada en `assets/js/financeCalculations.js` la función pura `recalcularBalancesCuentas(cuentas, transacciones)` y adaptada `fusionarEstadoContable` para consolidar lápidas de movimientos eliminados.
  - Implementado en `assets/js/storage.js` el soporte para `DELETED_TRANSACTIONS` (`finance_deleted_transactions_data`), con sus métodos `getDeletedTransactions()` y `saveDeletedTransactions(list)`, e integrado en respaldos JSON y reinicios de datos.
  - Actualizado `assets/js/dbAdapter.js` para persistir `deletedTransactions` en el documento del workspace en Cloud Firestore y respetar las lápidas en la sincronización bidireccional.
  - Agregada en `index.html` la columna `<th class="py-3 px-4 text-center">Acciones</th>` en la tabla `#transactions-table-body`.
  - Actualizado `assets/js/app.js` en `renderTransactions()` para renderizar los botones de acción rápida Editar (`.btn-edit-tx`) y Eliminar (`.btn-delete-tx`), adaptado `openTransactionModal()` para edición con precarga y recálculo de balances, e implementado `solicitarEliminarTransaccion(txId)` con diálogo de confirmación, registro de lápida y reajuste automático de saldos y presupuestos.
  - Actualizada la versión del Service Worker a `contapersonal-v8` en `sw.js`.
  - Verificación global con `node --test tests/*.test.js`: 124/124 pruebas pasando al 100% sin regresiones.
- **2026-11-22 — Spec 024: Aislamiento Estricto Multi-Usuario por UID en Almacenamiento Local y Sync en la Nube (SDD):**
  - Creada especificación formal `specs/024-aislamiento-multi-usuario-uid/` (`spec.md` aprobada en formato EARS, `plan.md`, `tasks.md`).
  - Diseñada e implementada la suite de pruebas unitarias TDD Red-Green en `tests/user-isolation.test.js` (5 pruebas unitarias cubriendo derivación pura de claves `obtenerClaveStorage`, partición por UID activo en `Storage`, independencia de cuentas y lápidas entre usuarios en un mismo dispositivo, purga al cerrar sesión y salvaguarda en `DbAdapter.syncBidirectional`, elevando la suite completa a 119/119 pruebas en verde).
  - Implementada en `assets/js/financeCalculations.js` la función pura `obtenerClaveStorage(claveBase, uid)` distinguiendo claves globales (`finance_theme`, `finance_auth_session`, `finance_remote_db_config`) de claves de patrimonio contable personal.
  - Implementada en `assets/js/storage.js` la resolución dinámica de claves `resolveKey`, gestión de `activeUserUid`, `setActiveUid`, `getActiveUid`, `limpiarClavesGlobalesLegacy` y adaptación de todos los métodos de lectura/escritura (`accounts`, `transactions`, `budgets`, `goals`, `planAccounts`, `currencies`, `deleted*`).
  - Actualizado `assets/js/app.js` en `solicitarCierreSesion()` para purgar completamente la memoria activa (`state`) y resetear el UID activo en `Storage`, y en los manejadores de autenticación (Login y Registro) para fijar el UID activo y purgar claves legacy previas a cargar datos y sincronizar con Firestore.
  - Actualizado `assets/js/dbAdapter.js` en `syncBidirectional()` para verificar la presencia de sesión con UID válido y asegurar la sincronización exclusiva sobre `workspaces/{uid}`.
  - Actualizada la versión del Service Worker a `contapersonal-v7` en `sw.js`.
  - Verificación global con `node --test tests/*.test.js`: 119/119 pruebas pasando al 100% sin regresiones.
- **2026-11-22 — Spec 023: Buscador y Filtro de Cuentas Financieras, Billeteras y Tarjetas (SDD):**
  - Creada especificación formal `specs/023-buscador-cuentas-financieras/` (`spec.md` aprobada en formato EARS, `plan.md`, `tasks.md`).
  - Diseñada e implementada la suite de pruebas unitarias TDD Red-Green en `tests/accounts-search.test.js` (6 pruebas unitarias cubriendo retorno completo con término vacío, coincidencia por nombre, insensibilidad a tildes/mayúsculas, búsqueda por tipo de cuenta, búsqueda por código de divisa, array vacío sin coincidencias y robustez ante datos corruptos o anómalos, elevando la suite completa a 114/114 pruebas en verde).
  - Implementada en `assets/js/financeCalculations.js` la función pura `filtrarCuentasFinancieras(cuentas, termino)` y la utilidad `normalizarTextoBusqueda()`.
  - Agregada en `index.html` la barra de búsqueda permanente en `#view-accounts` con `#accounts-search-input`, icono `search`, botón de limpieza `#btn-clear-accounts-search`, insignia de conteo `#accounts-search-count-badge` y el contenedor interactivo de estado vacío `#accounts-empty-search` con botón de restauración rápida.
  - Conectados en `assets/js/app.js` los eventos reactivos en `initFiltersAndEvents()`, controlando la visibilidad del botón de limpieza, contador de cuentas filtradas y preservando los listeners de navegación a detalle de cuenta, edición y borrado.
  - Actualizada la versión del Service Worker a `contapersonal-v6` en `sw.js`.
  - Verificación global con `node --test tests/*.test.js`: 114/114 pruebas pasando al 100% sin regresiones.
- **2026-11-21 — Diagnóstico y Manejo de CONFIGURATION_NOT_FOUND en Firebase Auth (Spec 022):**
  - Mapeado el error `CONFIGURATION_NOT_FOUND` de Google Identity Toolkit en `traducirErrorFirebaseAuth` de `assets/js/financeCalculations.js` para indicar con precisión que el servicio Authentication debe ser inicializado en Firebase Console y habilitado el método de Correo/contraseña.
  - Incorporado en `assets/js/app.js` un enlace interactivo directo hacia la consola de Firebase del proyecto (`https://console.firebase.google.com/project/mi-propia-contabilidad/authentication`) para guiar la activación en 1 clic.
  - Verificación global con `node --test tests/*.test.js`: 108/108 pruebas en verde.
- **2026-11-21 — Corrección de Validación de Credenciales en Auth Gate (Spec 022):**
  - Corregida discrepancia de nomenclatura en `assets/js/financeCalculations.js` (`validarCredencialesAuth` ahora retorna tanto `valida` como `valido: true/false` para compatibilidad total con ambos modales).
  - Corregida condición de evaluación defensiva en `assets/js/app.js` (`const esValida = Boolean(val && (val.valida || val.valido))`) que causaba que credenciales válidas fueran interceptadas indebidamente antes de la petición REST.
  - Asegurada inicialización visual en modo Login al cargar la app mediante llamada explícita a `setGateMode("login")`.
  - Clarificado el texto de ayuda en `index.html` a `ℹ Requisito para cuentas nuevas: mínimo 6 caracteres.` y añadido mensaje orientativo para usuarios no registrados.
  - Actualizada la versión de caché a `contapersonal-v5` en `sw.js` para invalidación inmediata de caché del navegador.
  - Verificación global con `node --test tests/*.test.js`: 108/108 pruebas en verde.
- **2026-11-21 — Spec 022: Acceso Obligatorio con Firebase Authentication (Auth Gate) y Limpieza Total de Datos (SDD):**
  - Creada especificación formal `specs/022-auth-gate-limpieza-datos/` (`spec.md` en formato EARS, `plan.md`, `tasks.md`).
  - Diseñada e implementada la suite de pruebas unitarias TDD Red-Green en `tests/auth-gate.test.js` (5 pruebas unitarias cubriendo `puedeAccederApp`, `crearEstadoInicialLimpio`, `purgarDatosDemoLocales` y verificación de semillas demo vacías, elevando la suite completa a 108/108 pruebas en verde).
  - Implementadas en `assets/js/financeCalculations.js` las funciones puras `puedeAccederApp`, `crearEstadoInicialLimpio` y `purgarDatosDemoLocales`.
  - Vaciadas en `assets/js/mockData.js` las semillas demo (`INITIAL_ACCOUNTS = []`, `INITIAL_TRANSACTIONS = []`, `INITIAL_BUDGETS = []`, `INITIAL_GOALS = []`).
  - Actualizado `assets/js/storage.js` para purgar de forma transparente y reactiva cualquier registro demo local remanente, y añadido el método `limpiarTodoElEstadoLocal()`.
  - Agregada en `index.html` la pantalla corporativa completa de bloqueo `#auth-gate-screen` con formulario central de Login / Registro y envoltorio de aislamiento `#app-container` con clase `hidden` inicial.
  - Implementadas en `assets/js/app.js` las funciones `evaluarAccesoAuth()` e `initAuthGateEvents()`, conmutando la visibilidad del contenedor de la aplicación únicamente tras una validación exitosa de sesión de Firebase Authentication y bloqueando de inmediato ante el cierre de sesión.
  - Verificación global con `node --test tests/*.test.js`: 108/108 pruebas pasando al 100% sin regresiones.
- **2026-11-21 — Spec 021: Autenticación con Firebase Authentication y Aislamiento por UID en Cloud Firestore (SDD):**
  - Creada especificación formal `specs/021-firebase-authentication/` (`spec.md` en formato EARS, `plan.md`, `tasks.md`).
  - Diseñada e implementada la suite de pruebas unitarias TDD Red-Green en `tests/auth.test.js` (5 pruebas unitarias cubriendo validación sintáctica de credenciales, traducción de errores estándar de Firebase a español, construcción de payloads REST, extracción normalizada de sesión y verificación de expiración de tokens, elevando la suite completa a 103/103 pruebas en verde).
  - Implementadas en `assets/js/financeCalculations.js` las funciones puras `validarCredencialesAuth`, `traducirErrorFirebaseAuth`, `construirPayloadAuth`, `extraerSesionAuth` y `esTokenExpirado`.
  - Implementados en `assets/js/storage.js` los métodos `getAuthSession()`, `saveAuthSession(session)` y `clearAuthSession()` con persistencia en `finance_auth_session`.
  - Implementados en `assets/js/dbAdapter.js` los métodos asíncronos `signUpUser()`, `signInUser()`, `refreshUserToken()` y `getValidAuthToken()`.
  - Actualizados `fetchRemoteWorkspace()` y `saveRemoteWorkspace()` para aislar el espacio de datos en `workspaces/{uid}` y enviar el token Bearer en el encabezado de autorización.
  - Delegada al subagente especialista `firestore-rules-author` la actualización y verificación de `firestore.rules`, restringiendo `workspaces/{userId}` a `request.auth.uid == userId` y validando la compilación sintáctica exitosa con `npx firebase deploy --only firestore:rules --dry-run`.
  - Agregado en `index.html` el widget de usuario `#auth-user-widget` en la cabecera superior y el modal interactivo `#auth-modal` con pestañas para Iniciar Sesión y Crear Cuenta, conmutación de visibilidad de contraseña y feedback amigable.
  - Conectados en `assets/js/app.js` los flujos reactivos de inicio de sesión, registro, cierre de sesión y auto-sincronización con el workspace privado en Cloud Firestore.
  - Verificación global con `node --test tests/*.test.js`: 103/103 pruebas pasando al 100% sin regresiones.
- **2026-11-20 — Spec 020: Módulo de Reportes Contables y Financieros — Balance General y Ganancias y Pérdidas (SDD):**
  - Creada especificación formal `specs/020-modulo-reportes-financieros/` (`spec.md` en formato EARS, `plan.md`, `tasks.md`).
  - Diseñada e implementada la suite de pruebas unitarias TDD Red-Green en `tests/reports.test.js` (6 pruebas unitarias exhaustivas para `generarBalanceGeneral`, valoración multidivisa a CLP, `generarEstadoResultados` con discriminación operacional/financiera, soporte de partidas split, concordancia contable entre estados y `generarReporteCSV` con BOM UTF-8, elevando la suite completa del proyecto a 98/98 pruebas en verde).
  - Implementadas en `assets/js/financeCalculations.js` las funciones puras `generarBalanceGeneral`, `generarEstadoResultados` y `generarReporteCSV`.
  - Agregado en `index.html` el botón de navegación "Reportes" (`file-bar-chart`) en el sidebar vertical `#sidebar nav` y el contenedor de vista `#view-reports` con selector de pestañas (Balance General Clasificado vs Estado de Ganancias y Pérdidas), selector de períodos contables (Mes Actual, Año Completo, Personalizado), inputs de rango y botones de acción "Imprimir / Guardar PDF" y "Exportar CSV".
  - Agregadas en `assets/css/styles.css` las reglas de impresión ejecutiva `@media print` para ocultar la barra de herramientas y la interfaz de usuario, permitiendo imprimir o exportar a PDF con formato limpio contable.
  - Implementados en `assets/js/app.js` la ruta SPA `reports`, `renderReportsView()`, `renderBalanceSheet()`, `renderIncomeStatement()` y la exportación y descarga dinámica de archivos CSV con BOM UTF-8 y RFC 4180.
  - Verificación global con `node --test tests/*.test.js`: 98/98 pruebas pasando al 100% sin regresiones.
- **2026-11-20 — Spec 019: Persistencia y Precedencia en Modificación de Cuentas Originarias del Plan de Cuentas (SDD):**
  - Creada especificación formal `specs/019-persistencia-edicion-cuentas-originarias/` (`spec.md` en formato EARS, `plan.md`, `tasks.md`).
  - Diseñada e implementada la suite de pruebas unitarias TDD Red-Green en `tests/plan-accounts-custom.test.js` (5 pruebas unitarias exhaustivas para sobrescritura de cuentas base originarias, cambio de código contable sin duplicados, propagación inmediata a categorías de gastos/ingresos, respeto de `codigoContable` en cuentas financieras y preservación en fusión multi-dispositivo, elevando la suite completa del proyecto a 92/92 pruebas en verde).
  - Modificada la función pura `obtenerCatalogoPlanCuentas()` en `assets/js/financeCalculations.js` para aplicar un *merge* reactivo donde las cuentas personalizadas sustituyen los valores estáticos de las cuentas base originarias coincidentes por `id`, `code` o `baseCode`, y respetan el `codigoContable` asignado a cuentas financieras vinculadas.
  - Habilitada en `openPlanAccountModal()` de `assets/js/app.js` la edición de todos los campos (Nombre, Rubro/Grupo, Naturaleza, Código Contable) de cuentas originarias, preservando `baseCode` para evitar duplicaciones y sincronizando bidireccionalmente con `state.accounts` en cuentas de tesorería vinculadas.
  - Verificación global con `node --test tests/*.test.js`: 92/92 pruebas pasando al 100% sin regresiones.
- **2026-11-19 — Spec 018: Gestión Multidivisa, CRUD de Monedas y Transferencias con Tasa Referente Heredable (SDD):**
  - Creada especificación formal `specs/018-crud-monedas-tasas-cambio/` (`spec.md` en formato EARS, `plan.md`, `tasks.md`).
  - Diseñada e implementada la suite de pruebas unitarias TDD Red-Green en `tests/currencies.test.js` (7 pruebas unitarias exhaustivas cubriendo catálogo base, validación de divisas, cálculo de conversiones directas/inversas/cruzadas, acreditación de `toAmount` en transferencias, consolidación de patrimonio neto con valorización a CLP, fusión de monedas en auto-sync multi-dispositivo y herencia de tasas, elevando la suite completa del proyecto a 87/87 pruebas en verde).
  - Implementadas en `assets/js/financeCalculations.js` las funciones puras `validarMoneda`, `calcularConversionMoneda` y la lista inmutable `CURRENCIES_BASE`. Actualizados `calcularPatrimonioNeto`, `aplicarTransaccionEnCuentas`, `calcularResumenCuenta` y `fusionarEstadoContable` para soportar multidivisa y acreditación atómica de `toAmount`.
  - Implementada en `assets/js/storage.js` y `assets/js/dbAdapter.js` la persistencia y sincronización de `currencies` en `localStorage` (`finance_currencies_data`), en copias de respaldo JSON y en el documento consolidado `workspaces/main` de Cloud Firestore.
  - Añadida sección `#settings-currencies-section` en `index.html` con tabla de monedas soportadas y tasas referentes respecto a CLP.
  - Implementado en `assets/js/app.js`:
    - `renderCurrenciesTable()` en la vista de Configuración con badges de tipo, tasas referentes y acciones de edición y eliminación segura.
    - Modal `openCurrencyModal(code)` para altas y ediciones de monedas.
    - `solicitarEliminarMoneda(code)` con protección estricta para la moneda base CLP y validación de cuentas activas en uso.
    - Población dinámica de opciones de moneda en los modales de creación y edición de cuentas (`renderCurrencyOptions`).
    - Detección automática de transferencias multidivisa en `openTransactionModal` con panel interactivo `#transfer-fx-panel`, cálculo en vivo de monto a acreditar y tasa referente, edición recíproca bidireccional y herencia automática de la tasa hacia la tabla de monedas del sistema al confirmar el movimiento.
    - Formato multidivisa elegante en `formatMoney` y visualización de transferencias multidivisa en el Libro de Movimientos (`amountDisplay`).
  - Verificación global con `node --test tests/*.test.js`: 87/87 pruebas pasando con éxito sin regresiones.
- **2026-11-19 — Spec 017: Habilitación de CRUD Completo en Cuentas Financieras (Tesorería) y Prevención de Resurrección (SDD):**
  - Creada especificación formal `specs/017-crud-cuentas-financieras-tesoreria/` (`spec.md` en formato EARS, `plan.md`, `tasks.md`).
  - Diseñada e implementada la suite de pruebas unitarias TDD Red-Green en `tests/accounts.test.js` y `tests/sync-merge.test.js` (3 nuevas pruebas unitarias exhaustivas para purga en cascada de transacciones asociadas y lápidas en sincronización remota, elevando la suite completa del proyecto a 80/80 pruebas en verde).
  - Implementada en `assets/js/financeCalculations.js` la función pura `purgarMovimientosDeCuenta(accountId, transactions)` y la integración de lápidas `deletedAccounts` en `fusionarEstadoContable(localState, remoteState)`.
  - Implementada en `assets/js/storage.js` y `assets/js/dbAdapter.js` la persistencia y sincronización de `deletedAccounts` en `localStorage` y en el documento consolidado `workspaces/main` de Cloud Firestore.
  - Integradas en `assets/js/app.js` las acciones directas de Editar y Eliminar en cada tarjeta de "Cuentas & Billeteras" (con `stopPropagation`), en la cabecera de la vista de Detalle de Cuenta (`view-account-detail`), y desbloqueado el botón de eliminar en el Plan de Cuentas delegando en la función unificada `solicitarEliminarCuentaFinanciera(accountId)`.
  - Implementada la salvaguarda de cuenta mínima activa (`length <= 1`), confirmación con conteo de movimientos y purga en cascada (Opción A), recálculo de saldos de cuentas restantes y auto-sync en segundo plano con Firestore.
- **2026-11-19 — Spec 016: Eliminación Definitiva de Cuentas Contables y Prevención de Resurrección en la Sincronización (SDD):**
  - Creada especificación formal `specs/016-eliminacion-definitiva-tombstones-sync/` (`spec.md` en formato EARS, `plan.md`, `tasks.md`).
  - Diseñada e implementada la suite de pruebas unitarias TDD Red-Green en `tests/sync-merge.test.js` (5 nuevas pruebas unitarias exhaustivas para RF-2 y RF-6, elevando la suite completa del proyecto a 77/77 pruebas en verde).
  - Implementada en `assets/js/financeCalculations.js` la supresión activa de entidades eliminadas en `fusionarEstadoContable(localState, remoteState)` mediante unión y filtrado por lápidas (`deletedPlanAccounts`, `deletedBudgets`, `deletedGoals`), garantizando que cuentas eliminadas (como `1.1.02.02`) no resuciten al auto-sincronizar.
  - Implementada la precedencia local de atributos `{ ...remoto, ...local }` en cuentas y actualización de nombres en `obtenerCatalogoPlanCuentas()`.
  - Implementados en `assets/js/storage.js` y `assets/js/dbAdapter.js` los métodos de persistencia y serialización de lápidas en `localStorage` y en el documento `workspaces/main` de Firestore.
  - Integrado en `assets/js/app.js` el registro inmediato de eliminaciones con disparo automático de `syncBidirectional()` en segundo plano, y la reactivación limpia al recrear deliberadamente una cuenta con el mismo código contable.
  - Verificación global con `node --test tests/*.test.js`: 77/77 pruebas en verde sin regresiones.
- **2026-11-18 — Spec 015: Sincronización Bidireccional Multi-Dispositivo con Firebase Firestore (SDD):**
  - Creada especificación formal `specs/015-sincronizacion-bidireccional-firebase/` (`spec.md` en formato EARS, `plan.md`, `tasks.md`).
  - Diseñada e implementada la suite `tests/sync-merge.test.js` con metodología TDD Red-Green (5 pruebas unitarias exhaustivas, elevando la suite a 72/72 pruebas totales en verde en el proyecto).
  - Implementada en `assets/js/financeCalculations.js` la función pura `fusionarEstadoContable(localState, remoteState)` con unión de transacciones sin duplicados, recálculo atómico de balances de cuentas y combinación de presupuestos, metas y subcuentas del plan contable.
  - Implementados en `assets/js/dbAdapter.js` los métodos `fetchRemoteWorkspace()`, `saveRemoteWorkspace()` y `syncBidirectional()` sobre el documento consolidado `workspaces/main` de Firestore con fallback para migrar automáticamente copias previas de la colección `backups`.
  - Integrada la sincronización automática (Auto-Sync) en `assets/js/app.js`: se dispara silenciosamente al arrancar la app, inmediatamente tras registrar cada movimiento o cambio de cuenta/presupuesto/meta, y al reanudar la app en el móvil (`visibilitychange`/`focus`).
  - Añadido botón interactivo `#btn-quick-sync` en la cabecera superior con icono de nube y animación de sincronización en curso.
  - Actualizado el Service Worker a `contapersonal-v3` en `sw.js` para asegurar refresco inmediato en iOS Safari y navegadores móviles.
- **2026-11-18 — Actualización de Reglas de Seguridad en Cloud Firestore (`firestore.rules`):**
  - Actualizado el archivo `firestore.rules` (`rules_version = '2'`) para habilitar lectura y escritura en las colecciones del sistema (`accounts`, `transactions`, `budgets`, `goals`, `planAccounts`, `backups`) y comodín global, adaptado al modelo de consumo de la PWA vía API REST de Firestore con Web API Key (desarrollo personal sin sesión interactiva de Firebase Auth obligatoria).
  - Compilación y verificación sintáctica ejecutada exitosamente mediante dry-run de Firebase CLI (`npx firebase deploy --only firestore:rules --dry-run`), confirmando 0 errores de sintaxis CEL y compatibilidad total para despliegue.
- **2026-11-17 — Spec 014: Integración de Base de Datos y Alojamiento con Firebase (Cloud Firestore & Hosting) (SDD):**
  - Creada especificación formal `specs/014-integracion-firebase-firestore/` (`spec.md` en formato EARS, `plan.md`, `tasks.md`).
  - Verificado e instalado Firebase CLI (`firebase-tools@15.36.0`) y configurados `.firebaserc` y `firebase.json` asociados al proyecto `mi-propia-contabilidad`.
  - Invocado el subagente especialista `firestore-rules-author` para generar `firestore.rules` declarativas de nivel de producción, con compilación dry-run validada con 0 advertencias y 0 errores.
  - Diseñada e implementada la suite `tests/firebase-db.test.js` con metodología TDD Red-Green (5 pruebas unitarias exhaustivas, elevando la suite a 67/67 pruebas totales en verde en el proyecto).
  - Implementadas en `assets/js/dbAdapter.js` las funciones puras y asíncronas: `toFirestoreFields()`, `fromFirestoreFields()`, `prepareBackupDocument()`, `isFirebaseConfigured()`, `testFirebaseConnection()`, `saveBackupToFirebase()` y `syncAll()`.
  - Corregido endpoint de diagnóstico en `DbAdapter.testFirebaseConnection` para consultar la colección estructurada `/documents/accounts` con soporte nativo de CORS (resolviendo error de navegador `Failed to fetch`).
  - Integrado en `index.html` y `assets/js/app.js` el panel interactivo de Firebase en la sección de Configuración (`#view-settings`), permitiendo guardar credenciales, probar conectividad en vivo, subir respaldos completos a Firestore y sincronizar datos con feedback visual y toasts.
  - Sincronizado y publicado en el repositorio de GitHub (`main`).
- **2026-11-12 — Spec 013: Creación de Cuentas Secundarias (Subcuentas) a Cuentas Base (SDD):**
  - Creada especificación formal `specs/013-cuentas-secundarias-plan/` (`spec.md` en formato EARS, `plan.md`, `tasks.md`).
  - Diseñada e implementada la suite `tests/subaccounts-plan.test.js` con metodología TDD Red-Green (5 pruebas unitarias exhaustivas, 62/62 pruebas totales en verde en el proyecto).
  - Implementadas en `assets/js/financeCalculations.js`: `generarSiguienteCodigoSubcuenta(parentCode, catalogo)` y validación jerárquica de prefijo en `validarCuentaPlan()`.
  - Integrada en `assets/js/app.js`: botón rápido de acción `+ Subcuenta` (`btn-add-subaccount`) en las filas de Cuentas Base en el Plan de Cuentas; selector reactivo de "Cuenta Base Padre" en `openPlanAccountModal` con cálculo automático del siguiente código correlativo y herencia de clase, rubro y naturaleza; renderizado indentado jerárquico con conector `↳` y badge `Subcuenta de [parentCode]`; disponibilidad automática en selectores de nuevos movimientos y presupuestos.
  - Sincronizado y publicado en el repositorio de GitHub (`main`).
- **2026-11-12 — Spec 012: Enlace de Categorías de Movimientos con el Plan de Cuentas Contable (SDD):**
  - Creada especificación formal `specs/012-enlazar-categorias-plan-cuentas/` (`spec.md` en formato EARS, `plan.md`, `tasks.md`).
  - Diseñada e implementada la suite `tests/category-plan-link.test.js` con metodología TDD Red-Green (5 pruebas unitarias exhaustivas, 57/57 pruebas totales en verde en el proyecto).
  - Implementadas en `assets/js/financeCalculations.js`: `obtenerCategoriasDesdePlan(catalogo, tipo)` y `resolverCategoriaPlan(valor, catalogo)`.
  - Integrado en `assets/js/app.js`: modal de nuevo movimiento (`openTransactionModal`) enlazado a cuentas de Clase 5 (Gastos) y Clase 4 (Ingresos); repetidor de partidas Split enlazado a Clase 5 (Gastos) y Clase 1.3 (Bienes/Activos Fijos); guardado y persistencia de `category` y `categoryCode`; visualización de código contable en la tabla de transacciones; filtro `#tx-category-filter` y selector de presupuestos `#budget-input-category` alimentados del catálogo contable.
  - Sincronizado y publicado en el repositorio de GitHub (`main`).
- **2026-11-12 — Infraestructura: Creación y Sincronización del Repositorio en GitHub:**
  - Creado repositorio público `contabilidad-personal` en GitHub bajo la cuenta del usuario (`AndresAguiarMarmol`).
  - Configurado el origen remoto hacia `https://github.com/AndresAguiarMarmol/contabilidad-personal.git`.
  - Publicada y sincronizada la rama `main` con todo el historial de desarrollo y las 11 especificaciones SDD (52/52 pruebas unitarias en verde).
- **2026-11-12 — Spec 011: Plan de Cuentas Orientado a Contabilidad Personal (SDD):**
  - Creada especificación formal `specs/011-plan-de-cuentas-personal/` (`spec.md` en formato EARS, `plan.md`, `tasks.md`).
  - Diseñada e implementada la suite `tests/personal-chart-of-accounts.test.js` con metodología TDD Red-Green (5 pruebas unitarias exhaustivas, 52/52 pruebas totales en verde en el proyecto).
  - Implementadas en `assets/js/financeCalculations.js`: catálogo base `CATALOGO_PLAN_CUENTAS_PERSONAL_BASE` (Clase 1 Activos, Clase 2 Pasivos, Clase 3 Patrimonio, Clase 4 Ingresos, Clase 5 Gastos), `obtenerCatalogoPlanCuentas()`, `calcularResumenPlanCuentas()`, `validarCuentaPlan()` y `puedeEliminarCuentaPlan()`.
  - Añadida persistencia de cuentas del plan contable en `assets/js/storage.js` (`finance_plan_accounts_data`) y respaldo/restauración JSON.
  - Conectado el botón "Plan de Cuentas" en `#sidebar nav` con la vista integral `view-chart-of-accounts`.
  - Desarrollada interfaz con 6 KPIs superiores, selector de clase contable (Todas, 1. Activos, 2. Pasivos, 3. Patrimonio, 4. Ingresos, 5. Gastos), buscador en tiempo real, tablas jerárquicas y modal interactivo para crear y editar cuentas (`openPlanAccountModal`).
- **2026-11-12 — Spec 010: Plan de Cuentas (CRUD) en Menú Vertical (SDD):**
  - Creada especificación formal `specs/010-plan-de-cuentas-crud/` (`spec.md` en formato EARS, `plan.md`, `tasks.md`).
  - Diseñada e implementada la suite `tests/chart-of-accounts.test.js` con metodología TDD Red-Green (3 pruebas unitarias exhaustivas, 47/47 pruebas totales en verde en el proyecto).
  - Implementadas en `assets/js/financeCalculations.js` las funciones puras `clasificarPlanDeCuentas()`, `validarEdicionCuenta()` y `puedeEliminarCuenta()`.
  - Añadido botón de navegación "Plan de Cuentas" en `#sidebar nav` (`index.html`) con insignia `CRUD`, icono `folder-tree`, ubicado inmediatamente debajo de "Cuentas & Billeteras".
  - Creada en `index.html` la sección `<section id="view-chart-of-accounts">` con integración completa en el enrutador SPA (`switchView()`).
  - Desarrollada la vista interactiva con 3 KPIs superiores (Total Activos, Total Pasivos, Patrimonio Neto), buscador en vivo, filtro por grupo contable y tablas estructuradas por rubro.
  - Implementado modal interactivo de edición (`openAccountEditModal`) y flujo de borrado con validación de integridad referencial contra transacciones vinculadas.
  - Sincronización reactiva con `state.accounts`, `Storage.saveAccounts()` y el resto de las vistas de la app.
- **2026-11-09 — Spec 009: Pantalla Adicional de Detalle y Movimientos de Cuenta (SDD):**
  - Creada especificación formal `specs/009-pantalla-detalle-cuenta/` (`spec.md` en formato EARS, `plan.md`, `tasks.md`).
  - Actualizada la suite `tests/account-details.test.js` (44/44 pruebas totales en verde en el proyecto).
  - Creada en `index.html` la nueva sección `<section id="view-account-detail">` para navegación limpia a pantalla completa.
  - Implementado en `assets/js/app.js` el enrutamiento hacia la pantalla adicional (`openAccountDetail`), botón "← Volver a Cuentas & Billeteras", ficha de cabecera con saldo, tarjetas KPI de abonos/cargos, barra de filtros interna y tabla de movimientos asociados con desglose split.
  - Comprobado funcionamiento en el navegador y verificado en tests automatizados.
- **2026-11-09 — Spec 008: Visualización de Movimientos y KPIs por Cuenta Seleccionada (SDD):**
  - Creada especificación formal `specs/008-movimientos-por-cuenta/` (`spec.md` en formato EARS, `plan.md`, `tasks.md`).
  - Diseñada e implementada la suite `tests/account-details.test.js` con metodología TDD Red-Green (2 pruebas unitarias exhaustivas, 43/43 pruebas totales en verde en el proyecto).
  - Implementadas en `assets/js/financeCalculations.js` las funciones puras `obtenerMovimientosDeCuenta()` y `calcularResumenCuenta()`.
  - Actualizado `index.html` incorporando el contenedor reactivo `#account-detail-container` debajo de la cuadrícula de cuentas.
  - Desarrollada en `assets/js/app.js` la interactividad de selección en tarjetas de cuentas (`state.selectedAccountId`), con anillo de foco, badge de estado activo y renderizado del panel de detalle con 3 KPIs y tabla cronológica de movimientos (soporta gastos, ingresos, transferencias y partidas de pagos divididos split con impacto relativo `+` o `-`).
  - Verificado en el navegador con Chrome DevTools (selección de múltiples cuentas, tarjeta de crédito y cuentas de activo split, cierre y deselección con 0 errores de consola).
- **2026-11-09 — Spec 007: Respaldo Integral JSON y Filtros Avanzados con Exportación CSV (SDD):**
  - Creada especificación formal `specs/007-backup-filtros-csv/` (`spec.md` en formato EARS, `plan.md`, `tasks.md`).
  - Diseñada e implementada la suite `tests/backup-and-export.test.js` con metodología TDD Red-Green (4 pruebas unitarias exhaustivas, 41/41 pruebas totales en verde en el proyecto).
  - Implementadas en `assets/js/financeCalculations.js` las funciones puras `validarBackupJSON()`, `generarTransaccionesCSV()` y `filtrarTransacciones()`.
  - Añadida barra de filtros multidimensionales en `view-transactions` (`index.html`) con selectores de tipo, cuenta, categoría, rango temporal y selector condicional de fechas personalizadas.
  - Implementada en `assets/js/app.js` la reactividad de filtros en tiempo real y el botón de exportación CSV con descarga directa compatible con Microsoft Excel (UTF-8 BOM y detalle split).
  - Implementada la validación previa de respaldo JSON e importación con confirmación de conteo de entidades.
  - Verificado en el navegador con Chrome DevTools (búsqueda, filtros por cuenta/categoría/fechas, exportación CSV y backup JSON con 0 errores de consola).
- **2026-11-09 — Spec 006: Gestión de Metas de Ahorro Personal (SDD):**
  - Creada especificación formal `specs/006-metas-ahorro/` (`spec.md` en formato EARS, `plan.md`, `tasks.md`).
  - Diseñada e implementada la suite `tests/goals.test.js` con metodología TDD Red-Green (6 pruebas unitarias, 37/37 pruebas totales en verde en el proyecto).
  - Implementadas en `assets/js/financeCalculations.js` las funciones puras `validarMetaAhorro()`, `calcularProgresoMeta()` y `aplicarAporteMeta()`.
  - Desarrollada la planilla modal interactiva `openGoalModal()` en `assets/js/app.js` conectada al botón `btn-modal-new-goal`.
  - Desarrollado el modal de aporte rápido `openContributeGoalModal()` para registrar incrementos de ahorro directamente en cada meta.
  - Mejorado el renderizado en `renderBudgets()` (`goals-grid`) con barras de progreso coloreadas, monto restante/meta cumplida y botones de aporte, edición y eliminación.
  - Verificado en el navegador con Chrome DevTools (creación de meta, aporte al 100% con insignia de logro, edición y eliminación limpia con 0 errores de consola).
- **2026-11-09 — Spec 005: Gestión de Presupuestos Mensuales por Categoría (SDD):**
  - Creada especificación formal `specs/005-gestion-presupuestos/` (`spec.md` en formato EARS, `plan.md`, `tasks.md`).
  - Diseñada e implementada la suite `tests/budgets.test.js` con metodología TDD Red-Green (6 pruebas unitarias, 31/31 pruebas totales en verde en el proyecto).
  - Implementadas en `assets/js/financeCalculations.js` las funciones puras `validarPresupuesto()`, `calcularGastoCategoriaMes()` y `sincronizarPresupuestosConTransacciones()`.
  - Desarrollada la planilla interactiva modal `openBudgetModal()` en `assets/js/app.js` con selector de categoría, monto límite, mes de vigencia y vista previa en tiempo real del gasto detectado.
  - Mejorado el renderizado en `renderBudgets()` con semáforo porcentual, saldo disponible / sobregiro, y botones de edición y eliminación reactivos.
  - Conectado el botón `btn-modal-new-budget` y verificado en el navegador con Chrome DevTools (creación, cambio de semáforo a amarillo/rojo y eliminación limpia con 0 errores de consola).
- **2026-11-09 — Spec 004: Movimientos Divididos (Split) con Afectación Multicuenta (SDD):**
  - Creada especificación formal `specs/004-movimientos-split/` (`spec.md` en formato EARS, `plan.md`, `tasks.md`).
  - Diseñada e implementada la suite `tests/split-transactions.test.js` con metodología TDD Red-Green (9 pruebas unitarias, 25/25 pruebas totales en verde en el proyecto).
  - Implementadas en `assets/js/financeCalculations.js` las funciones puras `validarMovimientoSplit()` y `aplicarMovimientoSplitEnCuentas()`, y adaptado `calcularBalanceMes()` para el cálculo granular por partidas.
  - Desarrollada la interfaz reactiva en la planilla de Nuevo Movimiento (`assets/js/app.js`): toggle Split, repetidor dinámico de partidas, selectores mixtos (Cuentas Receptores/Activos y Categorías), botones de añadir/eliminar partida (mínimo 2) y barra de cuadratura en tiempo real.
  - Actualizado el historial de movimientos y dashboard para visualizar el badge 'Split (N)' y el desglose de cada partida.
  - Verificado en el navegador mediante Chrome DevTools con el caso real de compra con tarjeta de crédito de $1.000.000 (Aspiradora $80.000 para 'Activos del Hogar' y Televisor $920.000 para 'Electrónica y Computación'), con actualización atómica de saldos y 0 errores de consola.
- **2026-11-09 — Spec 003: Planilla y Creación de Nuevas Cuentas Financieras (SDD):**
  - Creada especificación formal `specs/003-crear-cuenta-financiera/` (`spec.md` en EARS, `plan.md`, `tasks.md`).
  - Implementadas en `assets/js/financeCalculations.js` las funciones puras `validarNuevaCuenta()` y `crearCuentaObjeto()`.
  - Creada suite `tests/accounts.test.js` con 5 pruebas unitarias (16 pruebas totales en verde en el proyecto).
  - Diseñada e implementada la planilla interactiva completa en `assets/js/app.js` con selectores de tipo, saldo inicial, color identificador, moneda y exclusión de patrimonio.
  - Conectada al botón "+ Nueva Cuenta", actualizando de forma reactiva la cuadrícula de cuentas, el Dashboard y haciéndola disponible de inmediato en la planilla de Nuevos Movimientos.
  - Verificada en vivo con Chrome DevTools con 0 errores de consola.
- **2026-11-09 — Spec 002: Planilla de Registro de Nuevos Movimientos (SDD):**
  - Implementada planilla interactiva de ingresos, gastos y transferencias con suite `tests/transactions.test.js`.
- **2026-11-09 — Spec 001: Corrección de Arranque Universal y Resiliencia (SDD):**
  - Creado `docs/constitution.md` y resuelto problema de CORS en `file:///`.
- **2026-11-09:** Refactor integral a Contabilidad Personal pura sin inventario.
