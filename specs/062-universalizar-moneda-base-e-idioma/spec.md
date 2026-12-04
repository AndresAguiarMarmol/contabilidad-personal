# Spec 062: Universalización de ContaPro — Moneda Base Configurable, Nombres Neutros en Español y Multi-idioma (ES / EN)

## 1. Contexto y Objetivo
A fin de universalizar la aplicación para su distribución comercial internacional en Google Play / tiendas de aplicaciones:
1. **Respaldo previo de BD:** Respaldar de forma segura todas las colecciones actuales de Cloud Firestore (`mi-propia-contabilidad`) en disco local excluido de Git (`.gitignore`).
2. **Moneda base elegible por el usuario:** Desacoplar la dependencia fija de `CLP` para que cualquier usuario pueda elegir su moneda base funcional (`USD`, `EUR`, `CLP`, `MXN`, `COP`, `ARS`, `PEN`, `BRL`, `GBP`, `UYU`, `CAD`, `CHF`, o una moneda personalizada) recalculando proporcionalmente las tasas cambiarias de todas las divisas y valorizando Patrimonio Neto, Dashboard, Reportes y conversiones en la moneda base elegida.
3. **Nombres neutros en español y soporte multi-idioma (`es` / `en`):** Neutralizar los localismos chilenos en el catálogo base del Plan de Cuentas y textos de interfaz, e incorporar el módulo `assets/js/i18n.js` para alternar dinámicamente entre **Español Neutro Internacional (`es`)** e **Inglés (`en`)**.

---

## 2. Requisitos Funcionales (Formato EARS)

- **RF-1 (Catálogo global de monedas y obtención de moneda base activa):**
  **CUANDO** se invoque `Calculations.obtenerMonedaBase(currenciesList)`, **EL SISTEMA DEBERÁ** devolver la moneda marcada con `isBase: true` (o `CLP` por retrocompatibilidad si no hay ninguna marcada). Además, **DEBERÁ** exponer `Calculations.CURRENCIES_CATALOG_GLOBAL` con las principales divisas internacionales (`USD`, `EUR`, `CLP`, `MXN`, `COP`, `ARS`, `PEN`, `BRL`, `GBP`, `UYU`, `CAD`, `CHF`).

- **RF-2 (Cambio y recálculo proporcional de Moneda Base):**
  **CUANDO** se invoque `Calculations.establecerMonedaBase(currenciesList, nuevoCodigoBase)`, **EL SISTEMA DEBERÁ** retornar una nueva lista inmutable donde la moneda `nuevoCodigoBase` (creándola automáticamente desde `CURRENCIES_CATALOG_GLOBAL` si aún no existe en la lista) tenga `isBase: true` y tasa `1.0`, todas las demás monedas tengan `isBase: false` y sus tasas recalculadas proporcionalmente (`tasaAnterior / tasaPivote`), y `updatedAt` actualizado en ISO para propagarse vía LWW en Firestore.

- **RF-3 (Cálculos contables y reportes valorizados en la Moneda Base activa):**
  **CUANDO** se ejecuten `calcularPatrimonioNeto`, `calcularConversionMoneda`, `generarBalanceGeneral` o `generarEstadoResultados`, **EL SISTEMA DEBERÁ** utilizar dinámicamente la moneda base activa (`obtenerMonedaBase(currenciesList).code`) en lugar de `"CLP"` fijo, manteniendo 100% de retrocompatibilidad cuando la base es `CLP`.

- **RF-4 (Nombres neutros en español y módulo multi-idioma `assets/js/i18n.js`):**
  **CUANDO** el usuario consulte el catálogo base del Plan de Cuentas o los reportes, **EL SISTEMA DEBERÁ** mostrar terminología contable neutra internacional (sin localismos exclusivos de Chile como "normativa chilena" o "Cuenta Vista").
  **CUANDO** el usuario seleccione idioma `es` (Español Neutro) o `en` (English) a través de `I18n`, **EL SISTEMA DEBERÁ** traducir etiquetas clave de navegación, vistas, KPIs y cuentas base del Plan de Cuentas (`I18n.t(key, lang)` y `I18n.traducirNombreCuenta(acc, lang)`), preservando intactos los nombres de cuentas personalizadas del usuario.

- **RF-5 (Preferencias Regionales en Configuración, Monedas y Persistencia):**
  **CUANDO** el usuario abra **Configuración** (`view-settings`) o **Monedas** (`view-currencies`), **EL SISTEMA DEBERÁ** ofrecer un selector de **Moneda Base Principal** (`#settings-base-currency` / `#currencies-base-select`) y un selector de **Idioma** (`#settings-language-select`), persistiendo el idioma en `Storage` (`getLanguage` / `saveLanguage`), actualizando `formatMoney` y las cabeceras dinámicas de monedas (`#currencies-base-badge`, `#currencies-base-subtitle`, `#currencies-th-rate`), y sincronizando la elección de moneda base sin conflictos en `fusionarEstadoContable()`.

---

## 3. Criterios de Aceptación
- Cambiar la moneda base de `CLP` (1) a `USD` (950) deja a `USD` como `isBase: true, rateToCLP: 1`, `CLP` como `isBase: false, rateToCLP: ~0.001053` y `EUR` (antes 1020) como `~1.0737`.
- `calcularPatrimonioNeto` con base `USD` consolida cuentas en `USD` y `EUR` expresadas en `USD` y retorna `baseCurrency: "USD"`.
- `I18n.t("nav.dashboard", "en")` devuelve `"Dashboard"` y `I18n.traducirNombreCuenta({ id: "P-5-2-01", name: "Alimentación & Supermercado", isSystem: true }, "en")` devuelve `"Food & Groceries"`.
- 100% de las pruebas previas (incluyendo Spec 018, Spec 020 y Spec 042) + nuevas pruebas de Spec 062 + integridad sintáctica en verde.
