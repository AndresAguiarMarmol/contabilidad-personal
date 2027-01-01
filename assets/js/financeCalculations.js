/**
 * financeCalculations.js — Lógica de cálculo financiero puro para Contabilidad Personal
 * Desacoplado del DOM para permitir testing unitario y ejecución universal en navegador y Node.js.
 */

(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    // Entorno Node.js / CommonJS
    module.exports = factory();
  } else {
    // Entorno Navegador
    root.ContaPersonal = root.ContaPersonal || {};
    root.ContaPersonal.Calculations = factory();
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {

  const TIPOS_CUENTA_VALIDOS = ["bank", "cash", "wallet", "savings", "credit_card"];

  const CONFIG_CUENTA_DEFECTO = {
    bank: { icon: "building-2", color: "#2563eb", label: "Cuenta Bancaria" },
    cash: { icon: "wallet", color: "#16a34a", label: "Efectivo" },
    wallet: { icon: "smartphone", color: "#0284c7", label: "Billetera Digital" },
    savings: { icon: "piggy-bank", color: "#7c3aed", label: "Ahorro / Inversión" },
    credit_card: { icon: "credit-card", color: "#e11d48", label: "Tarjeta de Crédito" }
  };

  /**
   * Catálogo global de divisas internacionales soportadas (Spec 062)
   * Tasas referenciales expresadas respecto a 1 USD para facilitar el rebasing inicial.
   */
  const CURRENCIES_CATALOG_GLOBAL = [
    { code: "USD", name: "Dólar Estadounidense", symbol: "US$", refPerUsd: 1.0, decimals: 2 },
    { code: "EUR", name: "Euro", symbol: "€", refPerUsd: 0.92, decimals: 2 },
    { code: "CLP", name: "Peso Chileno", symbol: "$", refPerUsd: 950.0, decimals: 0 },
    { code: "MXN", name: "Peso Mexicano", symbol: "MX$", refPerUsd: 17.5, decimals: 2 },
    { code: "COP", name: "Peso Colombiano", symbol: "COL$", refPerUsd: 4000.0, decimals: 0 },
    { code: "ARS", name: "Peso Argentino", symbol: "AR$", refPerUsd: 1000.0, decimals: 2 },
    { code: "PEN", name: "Sol Peruano", symbol: "S/", refPerUsd: 3.75, decimals: 2 },
    { code: "BRL", name: "Real Brasileño", symbol: "R$", refPerUsd: 5.1, decimals: 2 },
    { code: "GBP", name: "Libra Esterlina", symbol: "£", refPerUsd: 0.79, decimals: 2 },
    { code: "UYU", name: "Peso Uruguayo", symbol: "$U", refPerUsd: 39.5, decimals: 2 },
    { code: "CAD", name: "Dólar Canadiense", symbol: "CA$", refPerUsd: 1.37, decimals: 2 },
    { code: "CHF", name: "Franco Suizo", symbol: "CHF", refPerUsd: 0.88, decimals: 2 }
  ];

  /**
   * Catálogo base de monedas con tasas cambiarias referenciales respecto a la moneda base (Spec 018 / Spec 062)
   */
  const CURRENCIES_BASE = [
    { code: "CLP", name: "Peso Chileno", symbol: "$", rateToCLP: 1.0, isBase: true },
    { code: "USD", name: "Dólar Estadounidense", symbol: "US$", rateToCLP: 950.0, isBase: false },
    { code: "EUR", name: "Euro", symbol: "€", rateToCLP: 1020.0, isBase: false },
    { code: "ARS", name: "Peso Argentino", symbol: "AR$", rateToCLP: 0.95, isBase: false }
  ];

  /**
   * Obtiene la moneda base activa dentro de un catálogo de monedas (Spec 062)
   * @param {Array} currenciesList
   * @returns {{ code: string, name: string, symbol: string, rateToCLP: number, isBase: boolean }}
   */
  function obtenerMonedaBase(currenciesList = []) {
    const list = Array.isArray(currenciesList) && currenciesList.length > 0
      ? currenciesList
      : CURRENCIES_BASE;
    const explicitBase = list.find(c => c && c.isBase === true && c.code);
    if (explicitBase) {
      return {
        ...explicitBase,
        code: String(explicitBase.code).toUpperCase(),
        rateToCLP: 1.0,
        isBase: true
      };
    }
    const clpFallback = list.find(c => c && String(c.code || "").toUpperCase() === "CLP");
    if (clpFallback) {
      return { ...clpFallback, code: "CLP", rateToCLP: 1.0, isBase: true };
    }
    const first = list[0] || CURRENCIES_BASE[0];
    return {
      ...first,
      code: String(first.code || "CLP").toUpperCase(),
      rateToCLP: 1.0,
      isBase: true
    };
  }

  /**
   * Cambia la moneda base del usuario recalculando proporcionalmente todas las tasas de cambio (Spec 062)
   * Si la moneda solicitada pertenece a CURRENCIES_CATALOG_GLOBAL y no estaba aún en la lista, la añade automáticamente.
   * @param {Array} currenciesList Lista actual de monedas
   * @param {string} nuevoCodigoBase Código ISO de la nueva moneda base (ej. "USD", "EUR", "MXN")
   * @returns {Array} Nueva lista inmutable de monedas rebasada con updatedAt actualizado
   */
  function establecerMonedaBase(currenciesList = [], nuevoCodigoBase = "USD") {
    const targetCode = String(nuevoCodigoBase || "CLP").trim().toUpperCase();
    const baseList = (Array.isArray(currenciesList) && currenciesList.length > 0
      ? currenciesList
      : CURRENCIES_BASE).map(c => ({ ...c, code: String(c.code || "").trim().toUpperCase() }));

    const currentBase = obtenerMonedaBase(baseList);
    const nowIso = new Date().toISOString();

    // Si ya es la moneda base actual, asegurar consistencia de flags y tasa 1.0
    const existingTarget = baseList.find(c => c.code === targetCode);
    if (existingTarget && currentBase.code === targetCode) {
      return baseList.map(c => ({
        ...c,
        isBase: c.code === targetCode,
        rateToCLP: c.code === targetCode ? 1.0 : Number(c.rateToCLP || 1.0),
        updatedAt: nowIso
      }));
    }

    // Determinar tasa pivote (cuántas unidades de la base anterior vale 1 unidad de targetCode)
    let pivotRate = existingTarget ? Number(existingTarget.rateToCLP || 0) : 0;
    const globalTarget = CURRENCIES_CATALOG_GLOBAL.find(g => g.code === targetCode);

    if (pivotRate <= 0) {
      // Estimar pivote mediante USD en el catálogo global si existe
      const globalCurrentBase = CURRENCIES_CATALOG_GLOBAL.find(g => g.code === currentBase.code);
      if (globalTarget && globalCurrentBase && globalTarget.refPerUsd > 0) {
        // 1 unidad de target = (globalCurrentBase.refPerUsd / globalTarget.refPerUsd) unidades de currentBase
        pivotRate = globalCurrentBase.refPerUsd / globalTarget.refPerUsd;
      } else {
        pivotRate = 1.0;
      }
    }

    const updatedList = baseList.map(c => {
      if (c.code === targetCode) {
        return {
          ...c,
          rateToCLP: 1.0,
          isBase: true,
          updatedAt: nowIso
        };
      }
      const oldRate = c.code === currentBase.code ? 1.0 : (Number(c.rateToCLP) || 1.0);
      const newRate = Number((oldRate / pivotRate).toFixed(6));
      return {
        ...c,
        rateToCLP: newRate > 0 ? newRate : 1.0,
        isBase: false,
        updatedAt: nowIso
      };
    });

    if (!existingTarget) {
      updatedList.unshift({
        code: targetCode,
        name: globalTarget ? globalTarget.name : targetCode,
        symbol: globalTarget ? globalTarget.symbol : targetCode,
        rateToCLP: 1.0,
        isBase: true,
        updatedAt: nowIso
      });
    }

    return updatedList;
  }

  /**
   * Calcula el patrimonio neto consolidado valorizado en la moneda base activa (Spec 018 & Spec 062)
   * @param {Array} accounts 
   * @param {Array} currenciesList 
   * @returns {{ assets: number, liabilities: number, netWorth: number, baseCurrency: string }}
   */
  function calcularPatrimonioNeto(accounts, currenciesList = []) {
    let assets = 0;
    let liabilities = 0;

    const currList = Array.isArray(currenciesList) && currenciesList.length > 0
      ? currenciesList
      : CURRENCIES_BASE;

    const baseCurr = obtenerMonedaBase(currList);
    const baseCode = baseCurr.code;

    if (!Array.isArray(accounts)) {
      return { assets: 0, liabilities: 0, netWorth: 0, baseCurrency: baseCode };
    }

    const getRate = (currCode) => {
      const upper = (currCode || baseCode).toUpperCase();
      if (upper === baseCode) return 1.0;
      const found = currList.find(c => (c.code || "").toUpperCase() === upper);
      return found ? Number(found.rateToCLP || 1.0) : 1.0;
    };

    accounts.forEach((acc) => {
      if (acc.isExcludedFromTotal) return;
      const bal = Number(acc.currentBalance) || 0;
      const rate = getRate(acc.currency);
      const balInBase = bal * rate;

      if (acc.type === "credit_card" || balInBase < 0) {
        liabilities += Math.abs(balInBase);
      } else {
        assets += balInBase;
      }
    });

    return {
      assets,
      liabilities,
      netWorth: assets - liabilities,
      baseCurrency: baseCode
    };
  }

  /**
   * Calcula los totales de ingresos, gastos, saldo neto y tasa de ahorro.
   * Si se recibe `options = { accounts, month }` (Spec 077), filtra por el mes de imputación
   * respetando la fecha de corte de cada tarjeta de crédito.
   * @param {Array} transactions 
   * @param {Object|null} [options=null] { accounts?: Array, month?: string }
   * @returns {{ income: number, expense: number, netSavings: number, savingsRate: number, categoryExpenses: Object }}
   */
  function calcularBalanceMes(transactions, options = null) {
    let income = 0;
    let expense = 0;
    const categoryExpenses = {};

    if (!Array.isArray(transactions)) {
      return { income: 0, expense: 0, netSavings: 0, savingsRate: 0, categoryExpenses: {} };
    }

    const filterMonth = options && options.month ? String(options.month).slice(0, 7) : "";
    const accountsForCutoff = options && Array.isArray(options.accounts) ? options.accounts : [];

    transactions.forEach((tx) => {
      if (filterMonth) {
        const txMonth = obtenerMesImputacionMovimiento(tx, accountsForCutoff);
        if (txMonth !== filterMonth) return;
      }
      const amt = Number(tx.amount) || 0;
      if (tx.type === "income") {
        income += amt;
      } else if (tx.type === "expense") {
        if (tx.isSplit && Array.isArray(tx.splitLines)) {
          let totalExpenseInLines = 0;
          tx.splitLines.forEach((line) => {
            const lineAmt = Number(line.amount) || 0;
            if (!line.targetAccountId) {
              totalExpenseInLines += lineAmt;
              const cat = line.category || "Otros";
              categoryExpenses[cat] = (categoryExpenses[cat] || 0) + lineAmt;
            }
          });
          expense += totalExpenseInLines;
        } else {
          expense += amt;
          const cat = tx.category || "Otros";
          categoryExpenses[cat] = (categoryExpenses[cat] || 0) + amt;
        }
      }
    });

    const netSavings = income - expense;
    const savingsRate = income > 0 ? Math.max(0, Math.round((netSavings / income) * 100)) : 0;

    return {
      income,
      expense,
      netSavings,
      savingsRate,
      categoryExpenses
    };
  }

  /**
   * Determina el porcentaje de ejecución y el semáforo de un presupuesto
   * @param {number} spentAmount 
   * @param {number} limitAmount 
   * @returns {{ percentage: number, status: 'optimal' | 'warning' | 'exceeded' }}
   */
  function calcularEjecucionPresupuesto(spentAmount, limitAmount) {
    const spent = Number(spentAmount) || 0;
    const limit = Number(limitAmount) || 1;
    const percentage = Math.round((spent / limit) * 100);

    let status = "optimal";
    if (percentage > 100) {
      status = "exceeded";
    } else if (percentage > 75) {
      status = "warning";
    }

    return {
      percentage,
      status
    };
  }

  /**
   * Determina si un código de moneda corresponde a una criptomoneda (Spec 065)
   * @param {string} currencyCode
   * @param {Array} [currenciesList]
   * @returns {boolean}
   */
  function esMonedaCrypto(currencyCode, currenciesList = []) {
    const code = String(currencyCode || "").trim().toUpperCase();
    if (!code) return false;
    if (code === "BTC" || code === "ETH" || code === "SAT" || code === "LTC" || code === "SOL") {
      return true;
    }
    if (Array.isArray(currenciesList)) {
      const found = currenciesList.find(c => c && String(c.code || "").trim().toUpperCase() === code);
      if (found && found.isCrypto) return true;
    }
    return false;
  }

  /**
   * Retorna la precisión decimal recomendada para una moneda (8 para BTC/crypto, 0 para CLP/COP/JPY, 2 estándar) (Spec 065)
   * @param {string} currencyCode
   * @param {Array} [currenciesList]
   * @returns {number}
   */
  function obtenerDecimalesMoneda(currencyCode, currenciesList = []) {
    const code = String(currencyCode || "").trim().toUpperCase();
    if (esMonedaCrypto(code, currenciesList)) return 8;
    const zeroDecimalCodes = new Set(["CLP", "COP", "PYG", "JPY", "KRW"]);
    if (zeroDecimalCodes.has(code)) return 0;
    return 2;
  }

  /**
   * Normaliza un monto eliminando ruido de punto flotante binario preservando hasta 8 decimales (satoshis) (Spec 065)
   * @param {number|string} monto
   * @param {string} [currencyCode]
   * @param {Array} [currenciesList]
   * @returns {number}
   */
  function normalizarMontoMoneda(monto, currencyCode = null, currenciesList = []) {
    const num = Number(monto);
    if (!Number.isFinite(num)) return 0;
    const factor = 1e8;
    const rounded = Math.round((num + Number.EPSILON * (num >= 0 ? 1 : -1)) * factor) / factor;
    return Object.is(rounded, -0) ? 0 : rounded;
  }

  /**
   * Convierte un número decimal a cadena plana sin notación científica (evita "1e-8" en inputs de 1 satoshi) (Spec 065)
   * @param {number|string} valor
   * @param {number} [maxDecimals=8]
   * @returns {string}
   */
  function formatearInputDecimal(valor, maxDecimals = 8) {
    if (valor === null || valor === undefined || valor === "") return "";
    const num = Number(valor);
    if (!Number.isFinite(num)) return "";
    if (num === 0) return "0";
    const dec = Math.max(0, Math.min(8, Number(maxDecimals) || 8));
    return num.toFixed(dec).replace(/\.?0+$/, "");
  }

  /**
   * Valida los campos obligatorios de un movimiento financiero (RF-4)
   * @param {Object} tx 
   * @returns {{ valida: boolean, error?: string }}
   */
  function validarTransaccion(tx) {
    if (!tx || typeof tx !== "object") {
      return { valida: false, error: "Datos de transacción inválidos." };
    }

    const amount = Number(tx.amount);
    if (isNaN(amount) || amount <= 0) {
      return { valida: false, error: "El monto debe ser un número mayor a cero." };
    }

    if (!tx.description || typeof tx.description !== "string" || tx.description.trim() === "") {
      return { valida: false, error: "La descripción del movimiento no puede estar vacía." };
    }

    if (!tx.accountId) {
      return { valida: false, error: "Debes seleccionar una cuenta de origen." };
    }

    if (tx.type === "transfer") {
      if (!tx.toAccountId) {
        return { valida: false, error: "Debes seleccionar una cuenta de destino para la transferencia." };
      }
      if (tx.accountId === tx.toAccountId) {
        return { valida: false, error: "La cuenta de destino debe ser distinta a la cuenta de origen." };
      }
    }

    if (tx.supplier !== undefined && tx.supplier !== null && typeof tx.supplier !== "string") {
      return { valida: false, error: "El proveedor debe ser un texto válido." };
    }

    if (tx.invoicePdf !== undefined && tx.invoicePdf !== null && typeof tx.invoicePdf !== "string") {
      return { valida: false, error: "El comprobante debe ser un archivo o enlace válido." };
    }

    return { valida: true };
  }

  /**
   * Normaliza y valida el nombre del proveedor o beneficiario (Spec 033)
   * @param {string|null|undefined} supplier 
   * @returns {string|null} Cadena limpia o null
   */
  function normalizarProveedor(supplier) {
    if (typeof supplier !== "string") return null;
    const trimmed = supplier.trim();
    return trimmed.length > 0 ? trimmed : null;
  }

  /**
   * Transforma el nombre de un proveedor a su forma canónica para búsquedas y anti-duplicados (Spec 041)
   * Elimina diacríticos, sufijos legales (S.A., SpA, Ltda), puntuación y espacios redundantes
   * @param {string|null|undefined} name
   * @returns {string} Clave canónica en minúsculas
   */
  function canonicalizarNombreProveedor(name) {
    if (typeof name !== "string") return "";
    let clean = name.trim().toLowerCase();
    if (!clean) return "";
    // Quitar diacríticos / acentos (NFD)
    clean = clean.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    // Limpiar signos de puntuación comunes excepto espacios y alfanuméricos
    clean = clean.replace(/[,;.:\-_/\\()"'!¡?¿]/g, " ");
    // Colapsar espacios temporales
    clean = clean.replace(/\s+/g, " ").trim();
    // Remover sufijos empresariales/legales comunes al final
    clean = clean.replace(/\b(s\s*a|spa|ltda|limitada|eirl|inc|corp|llc)\b$/i, "").trim();
    // Re-limpiar espacios residuales
    clean = clean.replace(/\s+/g, " ").trim();
    return clean;
  }

  /**
   * Crea y normaliza un objeto Proveedor para el Archivo de Proveedores (Spec 039)
   * @param {Object} datos 
   * @returns {Object}
   */
  function crearProveedorObjeto(datos = {}) {
    const rawName = typeof datos.name === "string" ? datos.name.trim() : "";
    const id = datos.id && typeof datos.id === "string" && datos.id.startsWith("SUP-")
      ? datos.id
      : `SUP-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
    const nowIso = new Date().toISOString();

    return {
      id,
      name: rawName,
      category: typeof datos.category === "string" ? datos.category.trim() : "",
      categoryCode: typeof datos.categoryCode === "string" ? datos.categoryCode.trim() : "",
      paymentMethod: typeof datos.paymentMethod === "string" ? datos.paymentMethod.trim() : "",
      notes: typeof datos.notes === "string" ? datos.notes.trim() : "",
      createdAt: datos.createdAt || nowIso,
      updatedAt: datos.updatedAt || nowIso
    };
  }

  /**
   * Deduplica una lista de proveedores consolidando duplicados canónicos y unificando atributos (Spec 041)
   * @param {Array} suppliersList
   * @returns {Array} Lista deduplicada sin repeticiones de nombre canónico ni ID
   */
  function deduplicarProveedores(suppliersList = []) {
    if (!Array.isArray(suppliersList)) return [];
    const map = new Map();

    suppliersList.forEach(s => {
      if (!s || typeof s !== "object") return;
      const rawName = typeof s.name === "string" ? s.name.trim() : "";
      if (!rawName) return;

      const canonKey = canonicalizarNombreProveedor(rawName) || rawName.toLowerCase();
      if (!map.has(canonKey)) {
        map.set(canonKey, { ...s, name: rawName });
      } else {
        const existing = map.get(canonKey);
        // Preferir el nombre con mejor formato (con tildes o mayor longitud)
        const bestName = (rawName.length > existing.name.length || /[\u00C0-\u017F]/.test(rawName))
          ? rawName
          : existing.name;
        const timeExisting = existing.updatedAt ? new Date(existing.updatedAt).getTime() : 0;
        const timeNew = s.updatedAt ? new Date(s.updatedAt).getTime() : 0;
        const newWins = timeNew > timeExisting;
        const primary = newWins ? s : existing;
        const secondary = newWins ? existing : s;

        const bestCategory = primary.category || secondary.category || "";
        const bestCategoryCode = primary.category
          ? (primary.categoryCode !== undefined ? primary.categoryCode : "")
          : (primary.categoryCode || secondary.categoryCode || "");
        const bestPaymentMethod = primary.paymentMethod || secondary.paymentMethod || "";
        const bestNotes = primary.notes || secondary.notes || "";
        const bestUpdatedAt = newWins ? s.updatedAt : existing.updatedAt;

        map.set(canonKey, {
          ...existing,
          name: bestName,
          category: bestCategory,
          categoryCode: bestCategoryCode,
          paymentMethod: bestPaymentMethod,
          notes: bestNotes,
          updatedAt: bestUpdatedAt
        });
      }
    });

    return Array.from(map.values());
  }

  /**
   * Busca un proveedor por nombre con comparación insensible a mayúsculas, minúsculas, espacios y tildes (Spec 056)
   * @param {Array} proveedores
   * @param {string} nombre
   * @returns {Object|null}
   */
  function buscarProveedorPorNombre(proveedores = [], nombre = "") {
    if (!Array.isArray(proveedores) || typeof nombre !== "string") return null;
    const trimmed = nombre.trim();
    if (!trimmed) return null;

    const queryLower = trimmed.toLowerCase();
    const canonQuery = typeof canonicalizarNombreProveedor === "function"
      ? canonicalizarNombreProveedor(trimmed)
      : queryLower;

    // 1. Coincidencia exacta o minúsculas directa
    const directMatch = proveedores.find(s => s && typeof s.name === "string" && s.name.trim().toLowerCase() === queryLower);
    if (directMatch) return directMatch;

    // 2. Coincidencia canónica (sin tildes, signos, normalizado)
    const canonMatch = proveedores.find(s => {
      if (!s || typeof s.name !== "string") return false;
      const k = typeof canonicalizarNombreProveedor === "function"
        ? canonicalizarNombreProveedor(s.name)
        : s.name.trim().toLowerCase();
      return k === canonQuery;
    });

    return canonMatch || null;
  }

  /**
   * Asocia una cuenta contable (o subcuenta) a un proveedor y actualiza su timestamp (Spec 056)
   * @param {Object} proveedor
   * @param {Object} cuentaOpciones { category, categoryCode }
   * @returns {Object} Copia actualizada del proveedor
   */
  function asociarProveedorConCuenta(proveedor = {}, cuentaOpciones = {}) {
    if (!proveedor || typeof proveedor !== "object") return proveedor;
    const cat = typeof cuentaOpciones.category === "string" ? cuentaOpciones.category.trim() : (proveedor.category || "");
    const code = typeof cuentaOpciones.categoryCode === "string" ? cuentaOpciones.categoryCode.trim() : (proveedor.categoryCode || "");

    return {
      ...proveedor,
      category: cat,
      categoryCode: code,
      updatedAt: new Date().toISOString()
    };
  }

  /**
   * Resuelve si crear, actualizar permanentemente o preservar la asociación de un proveedor (Spec 056)
   * @param {Object} params
   * @returns {{ proveedor: Object, mutado: boolean, esNuevo: boolean }}
   */
  function resolverActualizacionProveedor({
    proveedorExistente = null,
    nuevoNombre = "",
    cuentaSeleccionada = "",
    cuentaCodigo = "",
    fijarPermanente = false,
    metodoPago = ""
  } = {}) {
    const rawName = String(nuevoNombre || "").trim();
    const cat = String(cuentaSeleccionada || "").trim();
    const code = String(cuentaCodigo || "").trim();
    const method = String(metodoPago || "").trim();

    // CASO A: Proveedor no existe previamente -> Se crea nuevo
    if (!proveedorExistente) {
      const nuevo = crearProveedorObjeto({
        name: rawName,
        category: cat,
        categoryCode: code,
        paymentMethod: method
      });
      return { proveedor: nuevo, mutado: true, esNuevo: true };
    }

    // CASO B: Proveedor ya existe
    if (fijarPermanente) {
      // El usuario dio check para lograr su permanencia -> Actualizar permanentemente (Spec 056 & Spec 078)
      const hasNewCat = Boolean(cat);
      const nextCategory = hasNewCat ? cat : (proveedorExistente.category || "");
      const nextCategoryCode = hasNewCat ? code : (code || proveedorExistente.categoryCode || "");
      const nextMethod = method || proveedorExistente.paymentMethod || "";
      const actualizado = {
        ...proveedorExistente,
        category: nextCategory,
        categoryCode: nextCategoryCode,
        paymentMethod: nextMethod,
        updatedAt: new Date().toISOString()
      };
      return { proveedor: actualizado, mutado: true, esNuevo: false };
    }

    // CASO C: Check NO marcado -> Si el existente no tenía categoría, enriquecer suavemente; si ya tenía, PRESERVARLA
    if (!proveedorExistente.category && cat) {
      const actualizado = {
        ...proveedorExistente,
        category: cat,
        categoryCode: code,
        paymentMethod: method || proveedorExistente.paymentMethod,
        updatedAt: new Date().toISOString()
      };
      return { proveedor: actualizado, mutado: true, esNuevo: false };
    }

    // Preservar íntegro sin mutar
    return { proveedor: { ...proveedorExistente }, mutado: false, esNuevo: false };
  }

  /**
   * Extrae proveedores únicos a partir de las transacciones históricas y los fusiona con los existentes (Spec 039 & Spec 041)
   * @param {Array} transactions 
   * @param {Array} currentSuppliers 
   * @returns {Array}
   */
  function extraerProveedoresDesdeTransacciones(transactions = [], currentSuppliers = []) {
    const txList = Array.isArray(transactions) ? transactions : [];
    const supList = Array.isArray(currentSuppliers) ? currentSuppliers : [];

    const map = new Map();

    supList.forEach(s => {
      if (s && s.name && typeof s.name === "string") {
        const key = canonicalizarNombreProveedor(s.name) || s.name.trim().toLowerCase();
        if (key) map.set(key, { ...s });
      }
    });

    txList.forEach(tx => {
      if (!tx || typeof tx !== "object") return;
      const rawSup = tx.supplier || tx.payee;
      if (typeof rawSup !== "string") return;
      const trimmed = rawSup.trim();
      if (!trimmed) return;

      const key = canonicalizarNombreProveedor(trimmed) || trimmed.toLowerCase();
      if (!map.has(key)) {
        const nuevo = crearProveedorObjeto({
          name: trimmed,
          category: tx.category || "",
          categoryCode: tx.categoryCode || "",
          paymentMethod: tx.paymentMethod || ""
        });
        map.set(key, nuevo);
      } else {
        const existing = map.get(key);
        if (!existing.category && tx.category) {
          existing.category = tx.category.trim();
        }
        if (!existing.categoryCode && tx.categoryCode) {
          existing.categoryCode = tx.categoryCode.trim();
        }
        if (!existing.paymentMethod && tx.paymentMethod) {
          existing.paymentMethod = tx.paymentMethod.trim();
        }
      }
    });

    return deduplicarProveedores(Array.from(map.values()));
  }

  /**
   * Genera un nombre de archivo estándar para comprobantes y facturas/boletas PDF (Spec 033)
   * @param {string} txDesc 
   * @param {string} date 
   * @param {string} [extension="pdf"] 
   * @returns {string}
   */
  function generarNombreComprobante(txDesc, date, extension = "pdf") {
    const cleanDate = date ? String(date).split("T")[0] : new Date().toISOString().split("T")[0];
    let slug = "";
    if (txDesc && typeof txDesc === "string") {
      slug = txDesc
        .trim()
        .toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/[^a-z0-9]+/g, "_")
        .replace(/^_+|_+$/g, "");
    }
    const ext = extension ? extension.replace(/^\./, "").toLowerCase() : "pdf";
    return slug ? `comprobante_${slug}_${cleanDate}.${ext}` : `comprobante_${cleanDate}.${ext}`;
  }

  // ========================================================
  // MOTOR DE EXTRACCIÓN SEMÁNTICA DESDE COMPROBANTES (SPEC 034)
  // ========================================================

  const MESES_ES = {
    enero: "01", ene: "01",
    febrero: "02", feb: "02",
    marzo: "03", mar: "03",
    abril: "04", abr: "04",
    mayo: "05", may: "05",
    junio: "06", jun: "06",
    julio: "07", jul: "07",
    agosto: "08", ago: "08",
    septiembre: "09", sep: "09", sept: "09",
    octubre: "10", oct: "10",
    noviembre: "11", nov: "11",
    diciembre: "12", dic: "12"
  };

  /**
   * Extrae y normaliza fechas en formatos chilenos e internacionales a YYYY-MM-DD (Spec 034 / RF-1)
   * @param {string} texto 
   * @returns {string|null}
   */
  function parsearFechaComprobante(texto) {
    if (!texto || typeof texto !== "string") return null;

    // 1. Formato DD/MM/YYYY o DD-MM-YYYY o DD.MM.YYYY
    const ddmmyyyy = texto.match(/\b([0-2]?[0-9]|3[01])[\/\-\.](0?[1-9]|1[0-2])[\/\-\.](20\d\d)\b/);
    if (ddmmyyyy) {
      const d = ddmmyyyy[1].padStart(2, "0");
      const m = ddmmyyyy[2].padStart(2, "0");
      const y = ddmmyyyy[3];
      return `${y}-${m}-${d}`;
    }

    // 2. Formato YYYY-MM-DD o YYYY/MM/DD
    const yyyymmdd = texto.match(/\b(20\d\d)[\/\-\.](0?[1-9]|1[0-2])[\/\-\.]([0-2]?[0-9]|3[01])\b/);
    if (yyyymmdd) {
      const y = yyyymmdd[1];
      const m = yyyymmdd[2].padStart(2, "0");
      const d = yyyymmdd[3].padStart(2, "0");
      return `${y}-${m}-${d}`;
    }

    // 3. Formato textual en español: "23 de Noviembre de 2026"
    const textDate = texto.match(/\b([0-2]?[0-9]|3[01])\s+(?:de\s+)?([a-záéíóúñ]{3,12})(?:\s+de)?\s+(20\d\d)\b/i);
    if (textDate) {
      const d = textDate[1].padStart(2, "0");
      const rawMonth = textDate[2].toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
      const m = MESES_ES[rawMonth];
      const y = textDate[3];
      if (m) {
        return `${y}-${m}-${d}`;
      }
    }

    return null;
  }

  /**
   * Normaliza un token numérico monetario de comprobantes (miles con . o ,, decimales internacionales) (Spec 071)
   * @param {string} rawNum
   * @returns {number|null}
   */
  function parsearNumeroMonetarioComprobante(rawNum) {
    if (!rawNum || typeof rawNum !== "string") return null;
    let cleaned = rawNum
      .replace(/(?:US\$|USD|CLP|EUR|MXN|COP|ARS|S\/|\$|€)/gi, "")
      .replace(/\s+/g, "")
      .trim();

    if (!cleaned || !/\d/.test(cleaned)) return null;
    // Descartar códigos de barras o secuencias exageradamente largas sin separadores
    if (/^\d{10,}$/.test(cleaned)) return null;

    const dotMatches = cleaned.match(/\./g) || [];
    const commaMatches = cleaned.match(/,/g) || [];

    if (dotMatches.length > 0 && commaMatches.length > 0) {
      // Ambos separadores: el último actúa como decimal
      if (cleaned.lastIndexOf(".") < cleaned.lastIndexOf(",")) {
        cleaned = cleaned.replace(/\./g, "").replace(",", ".");
      } else {
        cleaned = cleaned.replace(/,/g, "");
      }
    } else if (dotMatches.length > 1) {
      // Múltiples puntos -> separador de miles (ej. 1.250.000)
      cleaned = cleaned.replace(/\./g, "");
    } else if (commaMatches.length > 1) {
      // Múltiples comas -> separador de miles (ej. 1,250,000)
      cleaned = cleaned.replace(/,/g, "");
    } else if (dotMatches.length === 1) {
      const [intPart, decPart] = cleaned.split(".");
      if (decPart.length === 3 && intPart.length >= 1 && intPart.length <= 3) {
        // 8.750 / 45.990 -> miles
        cleaned = intPart + decPart;
      }
      // Si decPart tiene 1 o 2 dígitos (45.90 / 12.5), se conserva como decimal
    } else if (commaMatches.length === 1) {
      const [intPart, decPart] = cleaned.split(",");
      if (decPart.length === 3 && intPart.length >= 1 && intPart.length <= 3) {
        cleaned = intPart + decPart;
      } else {
        cleaned = `${intPart}.${decPart}`;
      }
    }

    const num = Number(cleaned);
    if (!Number.isFinite(num) || num <= 0 || num > 500000000) return null;
    return Math.round(num * 100) / 100;
  }

  /**
   * Extrae importes monetarios limpios desde un segmento de texto descartando RUTs, fechas, horas, folios y porcentajes (Spec 071)
   * @param {string} segmento
   * @param {boolean} [requireCurrencySymbol=false]
   * @returns {number[]}
   */
  function extraerMontosDeSegmentoComprobante(segmento, requireCurrencySymbol = false) {
    if (!segmento || typeof segmento !== "string") return [];
    // Limpiar ruido no monetario antes de extraer cifras
    let clean = segmento
      .replace(/\b\d{1,2}\.?\d{3}\.?\d{3}\s*-\s*[0-9kK]\b/g, " ") // RUT chileno
      .replace(/\b(?:20\d{2}[\/\-\.]\d{1,2}[\/\-\.]\d{1,2}|\d{1,2}[\/\-\.]\d{1,2}[\/\-\.]20\d{2})\b/g, " ") // Fechas
      .replace(/\b\d{1,2}:\d{2}(?::\d{2})?\b/g, " ") // Horas
      .replace(/\b\d+(?:[.,]\d+)?\s*%/g, " ") // Porcentajes (ej. 19%)
      .replace(/\b(?:n[°ºo]?\.?|folio|boleta|factura|doc\.?|ticket|caja|terminal|autoriz\w*)\s*#?:?\s*\d+\b/gi, " ")
      // Unir espacios OCR alrededor de separadores de miles/decimales (ej. "8 . 750" -> "8.750")
      .replace(/(\d)\s*([.,])\s*(\d{2,3})\b/g, "$1$2$3");

    const regex = requireCurrencySymbol
      ? /(?:US\$|USD|CLP|EUR|MXN|COP|ARS|S\/|\$|€)\s*([0-9]{1,3}(?:[.,][0-9]{3})+(?:[.,][0-9]{1,2})?|[0-9]{1,9}(?:[.,][0-9]{1,2})?)/gi
      : /(?:(?:US\$|USD|CLP|EUR|MXN|COP|ARS|S\/|\$|€)\s*)?([0-9]{1,3}(?:[.,][0-9]{3})+(?:[.,][0-9]{1,2})?|[0-9]{2,9}(?:[.,][0-9]{1,2})?)/gi;

    const results = [];
    let m;
    while ((m = regex.exec(clean)) !== null) {
      const parsed = parsearNumeroMonetarioComprobante(m[1]);
      if (parsed !== null) {
        results.push(parsed);
      }
    }
    return results;
  }

  /**
   * Extrae el importe total monetario de un comprobante con motor de puntuación y tolerancia OCR (Spec 034 & Spec 071)
   * @param {string} texto 
   * @returns {number|null}
   */
  function parsearMontoComprobante(texto) {
    if (!texto || typeof texto !== "string") return null;

    // Normalizar errores frecuentes de OCR en la palabra TOTAL (T0TAL, TOTAI, TOTA1)
    const textoNorm = texto.replace(/\bT[0O]TA[LI1]\b/gi, "TOTAL");
    const lineas = textoNorm.split(/\r?\n/);

    const candidates = [];

    const patterns = [
      // Prioridad 1 (100): Rótulos explícitos de Total Final
      {
        score: 100,
        regex: /\b(?:total\s+a\s+pagar|monto\s+total(?:\s+a\s+pagar)?|total\s+boleta|total\s+factura|total\s+documento|total\s+general|gran\s+total|grand\s+total|total\s+venta|total\s+compra|total\s+bruto|total\s+pagado|valor\s+total|importe\s+total|saldo\s+total|neto\s+a\s+pagar|amount\s+due|total\s+due|total\s+(?:clp|usd|eur|mxn|cop|ars)|total\s*\$)/gi
      },
      // Prioridad 2 (80): "TOTAL" independiente (no subtotal, no neto/iva/descuento/cantidad) o "A PAGAR" / "PAGADO"
      {
        score: 80,
        regex: /(?<!sub[\s-]*)\b(?:total(?!\s+(?:neto|exento|afecto|iva|impuesto|descuento|dcto|art[ií]culos?|items?|[ií]tems?|unidades|productos?|cuotas?|bultos?|peso|puntos|ahorro))|a\s+pagar|monto\s+pagado|pagado\s+tarjeta|pago\s+tarjeta|pagado)\b/gi
      },
      // Prioridad 3 (55): "TOTAL NETO" / "MONTO NETO" solo como respaldo si no hay total final
      {
        score: 55,
        regex: /\b(?:total\s+neto|monto\s+neto)\b/gi
      }
    ];

    const stopLabelRegex = /\b(?:vuelto|cambio|efectivo|pago\s+con|su\s+pago|iva|descuento|dcto|subtotal|sub[\s-]*total|neto|exento|propina)\b/i;

    for (let i = 0; i < lineas.length; i++) {
      const linea = lineas[i];
      if (!linea || !linea.trim()) continue;

      for (const pat of patterns) {
        pat.regex.lastIndex = 0;
        let match;
        while ((match = pat.regex.exec(linea)) !== null) {
          const afterKeyword = linea.slice(match.index + match[0].length);
          // Recortar si en la misma línea viene luego otro campo (ej. "TOTAL $ 119.000 EFECTIVO $ 120.000")
          const nextStopIdx = afterKeyword.search(stopLabelRegex);
          const scopedSegment = nextStopIdx >= 0 ? afterKeyword.slice(0, nextStopIdx) : afterKeyword;

          const montosEnLinea = extraerMontosDeSegmentoComprobante(scopedSegment, false);
          if (montosEnLinea.length > 0) {
            // Si hay varios en el segmento, el primero inmediatamente tras el rótulo es el importe del rótulo
            candidates.push({
              amount: montosEnLinea[0],
              score: pat.score,
              lineIndex: i,
              matchIndex: match.index
            });
          } else {
            // Buscar en la siguiente línea (o subsiguiente si hay línea en blanco / solo "$")
            for (let look = 1; look <= 2 && (i + look) < lineas.length; look++) {
              const nextLine = (lineas[i + look] || "").trim();
              if (!nextLine) continue;
              if (stopLabelRegex.test(nextLine) || /\b(?:fecha|hora|rut|r\.u\.t|folio|gracias|vuelto)\b/i.test(nextLine)) {
                break;
              }
              const montosNext = extraerMontosDeSegmentoComprobante(nextLine, false);
              if (montosNext.length > 0) {
                candidates.push({
                  amount: montosNext[0],
                  score: pat.score - 2,
                  lineIndex: i + look,
                  matchIndex: 0
                });
                break;
              }
              // Si la línea siguiente tenía texto largo que no era solo símbolo de moneda, detener búsqueda
              if (!/^(?:US\$|USD|CLP|EUR|\$|€|:|-)+$/i.test(nextLine)) {
                break;
              }
            }
          }
        }
      }
    }

    if (candidates.length > 0) {
      candidates.sort((a, b) => {
        if (b.score !== a.score) return b.score - a.score;
        if (b.lineIndex !== a.lineIndex) return b.lineIndex - a.lineIndex;
        return b.matchIndex - a.matchIndex;
      });
      return candidates[0].amount;
    }

    // Fallback final: cuando OCR degradó completamente la palabra TOTAL, buscar el mayor importe con símbolo de moneda
    // excluyendo líneas de subtotal, IVA, vuelto, efectivo recibido o descuentos
    const excludeFallbackLine = /\b(?:subtotal|sub[\s-]*total|iva|impuesto|descuento|dcto|vuelto|cambio|efectivo|rut|r\.u\.t|folio)\b/i;
    const currencyAmounts = [];
    for (const linea of lineas) {
      if (!linea || excludeFallbackLine.test(linea)) continue;
      const found = extraerMontosDeSegmentoComprobante(linea, true);
      currencyAmounts.push(...found);
    }
    if (currencyAmounts.length > 0) {
      return Math.max(...currencyAmounts);
    }

    return null;
  }

  /**
   * Infiere el nombre del comercio o proveedor a partir del texto del comprobante y catálogo propio (Spec 034 & Spec 071)
   * @param {string} texto
   * @param {Array} [proveedoresGuardados=[]]
   * @returns {string|null}
   */
  function inferirProveedorComprobante(texto, proveedoresGuardados = []) {
    if (!texto || typeof texto !== "string") return null;

    const normalizarTextoBusqueda = (s) => String(s || "")
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/\s+/g, " ")
      .trim();

    const textoNorm = normalizarTextoBusqueda(texto);

    // 1. Prioridad máxima: coincidencia con el catálogo de proveedores propios del usuario (Spec 071)
    if (Array.isArray(proveedoresGuardados) && proveedoresGuardados.length > 0) {
      const sortedSuppliers = proveedoresGuardados
        .filter(s => s && typeof s.name === "string" && s.name.trim().length >= 3)
        .map(s => ({
          name: s.name.trim(),
          norm: normalizarTextoBusqueda(s.name),
          canon: canonicalizarNombreProveedor(s.name)
        }))
        .sort((a, b) => b.norm.length - a.norm.length);

      for (const sup of sortedSuppliers) {
        const candidates = [sup.norm, sup.canon].filter(c => c && c.length >= 3);
        for (const needle of candidates) {
          const escaped = needle.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
          const wordRe = new RegExp(`(?:^|[^a-z0-9])${escaped}(?:$|[^a-z0-9])`, "i");
          if (wordRe.test(textoNorm)) {
            return sup.name;
          }
        }
      }
    }

    // 2. Catálogo ampliado de comercios conocidos (ordenado de más específico a más general)
    const comercios = [
      { key: "farmacias ahumada", name: "Farmacias Ahumada" },
      { key: "farmacias knop", name: "Farmacias Knop" },
      { key: "express de lider", name: "Express de Líder" },
      { key: "supermercado lider", name: "Líder" },
      { key: "aguas andinas", name: "Aguas Andinas" },
      { key: "santa isabel", name: "Santa Isabel" },
      { key: "mercado libre", name: "Mercado Libre" },
      { key: "clinica alemana", name: "Clínica Alemana" },
      { key: "clinica las condes", name: "Clínica Las Condes" },
      { key: "autopista central", name: "Autopista Central" },
      { key: "costanera norte", name: "Costanera Norte" },
      { key: "vespucio norte", name: "Vespucio Norte" },
      { key: "vespucio sur", name: "Vespucio Sur" },
      { key: "pronto copec", name: "Pronto Copec" },
      { key: "mayorista 10", name: "Mayorista 10" },
      { key: "cruz verde", name: "Cruz Verde" },
      { key: "cruz blanca", name: "Cruz Blanca" },
      { key: "doctor simi", name: "Doctor Simi" },
      { key: "dr. simi", name: "Doctor Simi" },
      { key: "dr simi", name: "Doctor Simi" },
      { key: "ok market", name: "OK Market" },
      { key: "uber eats", name: "Uber Eats" },
      { key: "burger king", name: "Burger King" },
      { key: "papa john", name: "Papa John's" },
      { key: "juan maestro", name: "Juan Maestro" },
      { key: "uc christus", name: "UC Christus" },
      { key: "prime video", name: "Prime Video" },
      { key: "la polar", name: "La Polar" },
      { key: "homecenter", name: "Sodimac" },
      { key: "integramedica", name: "Integramédica" },
      { key: "salcobrand", name: "Salcobrand" },
      { key: "falabella", name: "Falabella" },
      { key: "cencosud", name: "Cencosud" },
      { key: "pedidosya", name: "PedidosYa" },
      { key: "chilquinta", name: "Chilquinta" },
      { key: "abastible", name: "Abastible" },
      { key: "metrogas", name: "Metrogas" },
      { key: "petrobras", name: "Petrobras" },
      { key: "movistar", name: "Movistar" },
      { key: "starbucks", name: "Starbucks" },
      { key: "mcdonald", name: "McDonald's" },
      { key: "casaideas", name: "Casaideas" },
      { key: "aliexpress", name: "AliExpress" },
      { key: "microsoft", name: "Microsoft" },
      { key: "banmedica", name: "Banmédica" },
      { key: "redsalud", name: "RedSalud" },
      { key: "consalud", name: "Consalud" },
      { key: "starlink", name: "Starlink" },
      { key: "sodimac", name: "Sodimac" },
      { key: "unimarc", name: "Unimarc" },
      { key: "lipigas", name: "Lipigas" },
      { key: "walmart", name: "Walmart Chile" },
      { key: "acuenta", name: "Acuenta" },
      { key: "colmena", name: "Colmena" },
      { key: "netflix", name: "Netflix" },
      { key: "spotify", name: "Spotify" },
      { key: "castano", name: "Castaño" },
      { key: "domino", name: "Domino's" },
      { key: "cabify", name: "Cabify" },
      { key: "tottus", name: "Tottus" },
      { key: "ripley", name: "Ripley" },
      { key: "essbio", name: "Essbio" },
      { key: "tricot", name: "Tricot" },
      { key: "amazon", name: "Amazon" },
      { key: "disney", name: "Disney+" },
      { key: "google", name: "Google" },
      { key: "openai", name: "OpenAI" },
      { key: "subway", name: "Subway" },
      { key: "doggis", name: "Doggis" },
      { key: "aramco", name: "Aramco" },
      { key: "lider", name: "Líder" },
      { key: "jumbo", name: "Jumbo" },
      { key: "paris", name: "Paris" },
      { key: "copec", name: "Copec" },
      { key: "shell", name: "Shell" },
      { key: "entel", name: "Entel" },
      { key: "claro", name: "Claro" },
      { key: "gasco", name: "Gasco" },
      { key: "esval", name: "Esval" },
      { key: "saesa", name: "Saesa" },
      { key: "mundo", name: "Mundo" },
      { key: "hites", name: "Hites" },
      { key: "rappi", name: "Rappi" },
      { key: "apple", name: "Apple" },
      { key: "adobe", name: "Adobe" },
      { key: "shein", name: "Shein" },
      { key: "enel", name: "Enel" },
      { key: "easy", name: "Easy" },
      { key: "uber", name: "Uber" },
      { key: "didi", name: "DiDi" },
      { key: "oxxo", name: "Oxxo" },
      { key: "alvi", name: "Alvi" },
      { key: "bupa", name: "Bupa" },
      { key: "zara", name: "Zara" },
      { key: "ikea", name: "Ikea" },
      { key: "temu", name: "Temu" },
      { key: "cge", name: "CGE" },
      { key: "wom", name: "WOM" },
      { key: "vtr", name: "VTR" },
      { key: "gtd", name: "GTD" },
      { key: "kfc", name: "KFC" }
    ];

    // Priorizar "Líder" si aparece junto a "Walmart" (compatibilidad Spec 034)
    if (/(?:^|[^a-z0-9])lider(?:$|[^a-z0-9])/i.test(textoNorm)) {
      return "Líder";
    }

    for (const c of comercios) {
      const escaped = c.key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const re = c.key.length <= 4
        ? new RegExp(`(?:^|[^a-z0-9])${escaped}(?:$|[^a-z0-9])`, "i")
        : new RegExp(escaped, "i");
      if (re.test(textoNorm)) {
        return c.name;
      }
    }

    const limpiarNombreEmisor = (raw) => String(raw || "")
      .replace(/r\.?u\.?t\.?\s*:?.*$/i, "")
      .replace(/\b(?:boleta|factura)\s+electr[oó]nica.*$/i, "")
      .replace(/^[\s\-:|*#]+|[\s\-:|*#]+$/g, "")
      .replace(/\s+/g, " ")
      .trim();

    const lineas = texto.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
    // Detener búsqueda antes del bloque de receptor/cliente (SEÑOR(ES), RECEPTOR, CLIENTE)
    const receptorIdx = lineas.findIndex(l => /^(?:se[nñ]or(?:es|\(es\))?|receptor|cliente|comprador|facturar\s+a)\s*[:]/i.test(l));
    const lineasEmisor = receptorIdx > 0 ? lineas.slice(0, receptorIdx) : lineas.slice(0, 14);

    // 3. Rótulos explícitos de emisor / razón social
    for (const l of lineasEmisor) {
      const labelMatch = l.match(/^(?:raz[oó]n\s+social|nombre\s+o\s+raz[oó]n\s+social|emisor|proveedor|comercio|establecimiento)\s*[:\-]\s*(.+)$/i);
      if (labelMatch && labelMatch[1]) {
        const cleaned = limpiarNombreEmisor(labelMatch[1]);
        if (cleaned.length >= 3 && /[a-zA-ZáéíóúñÁÉÍÓÚÑ]{3,}/.test(cleaned)) {
          return cleaned;
        }
      }
    }

    // 4. Heurística de cabecera: razones sociales (S.A., SpA, Ltda, EIRL, etc.) o prefijos comerciales
    const boilerplateLine = /\b(?:boleta|factura|electr[oó]nica|nota\s+de\s+(?:cr[eé]dito|d[eé]bito)|gu[ií]a\s+de\s+despacho|s\.?i\.?i\.?|timbre|resoluci[oó]n|fecha|hora|folio|giro\s*:|direcci[oó]n\s*:|casa\s+matriz|sucursal|tel[eé]fono|fono\s*:|www\.|https?:|@|total|subtotal|iva\b|vuelto|efectivo|tarjeta|gracias|comuna\s*:|ciudad\s*:|regi[oó]n\s*:)\b/i;
    const legalOrBrandRe = /\b(?:s\.?a\.?|spa|s\.p\.a\.?|ltda\.?|limitada|e\.?i\.?r\.?l\.?|s\.?r\.?l\.?|s\.?a\.?c\.?|inc\.?|llc|comercial|inversiones|distribuidora|importadora|servicios|sociedad|supermercado|farmacia|ferreter[ií]a|restaurante|cafeter[ií]a|panader[ií]a|cl[ií]nica|veterinaria)\b/i;

    for (const l of lineasEmisor.slice(0, 14)) {
      if (legalOrBrandRe.test(l) && !boilerplateLine.test(l)) {
        const cleaned = limpiarNombreEmisor(l);
        if (cleaned.length >= 3 && cleaned.length <= 80 && /[a-zA-ZáéíóúñÁÉÍÓÚÑ]{3,}/.test(cleaned)) {
          return cleaned;
        }
      }
    }

    // 5. Fallback inteligente: primera línea prominente de cabecera que no sea RUT, dirección ni boilerplate
    const addressOrMetaRe = /^(?:r\.?u\.?t\.?|n[°ºo]\.?|av\.?|avenida|calle|pasaje|pje\.?|camino|parcela|piso|local|oficina|depto|santiago|valpara[ií]so|concepci[oó]n|chile|caja|vendedor|cajero|terminal|ticket|recibo|comprobante|copia|original)\b/i;
    for (const l of lineasEmisor.slice(0, 8)) {
      if (boilerplateLine.test(l) || addressOrMetaRe.test(l)) continue;
      const cleaned = limpiarNombreEmisor(l);
      if (cleaned.length < 4 || cleaned.length > 65) continue;
      const letters = (cleaned.match(/[a-zA-ZáéíóúñÁÉÍÓÚÑ]/g) || []).length;
      if (letters >= 4 && (letters / cleaned.length) >= 0.55) {
        return cleaned;
      }
    }

    return null;
  }

  /**
   * Infiere el medio de pago utilizado a partir del texto (Spec 034 / RF-1)
   * @param {string} texto 
   * @returns {"debit"|"credit"|"transfer"|"cash"|null}
   */
  function inferirMedioPagoComprobante(texto) {
    if (!texto || typeof texto !== "string") return null;
    const t = texto.toLowerCase();

    if (t.includes("debito") || t.includes("débito") || t.includes("redcompra") || t.includes("cuenta corriente")) {
      return "debit";
    }
    if (t.includes("credito") || t.includes("crédito") || t.includes("visa") || t.includes("mastercard") || t.includes("amex") || t.includes("magna")) {
      return "credit";
    }
    if (t.includes("transferencia") || t.includes("tef")) {
      return "transfer";
    }
    if (t.includes("efectivo") || t.includes("cash")) {
      return "cash";
    }

    return null;
  }

  /**
   * Infiere la categoría contable del gasto desde el texto y proveedor (Spec 034 / RF-1)
   * @param {string} texto 
   * @param {string|null} proveedor 
   * @param {Array} catalogo 
   * @returns {{ code: string, name: string }}
   */
  function inferirCategoriaComprobante(texto, proveedor, catalogo) {
    const combined = `${texto || ""} ${proveedor || ""}`.toLowerCase();

    let searchTerms = [];
    if (/luz|enel|cge|electricidad|energia|aguas andinas|esval|essbio|agua potable|gas|metrogas|gasco|lipigas|abastible/i.test(combined)) {
      searchTerms = ["servicios basicos", "luz", "agua", "gas", "electricidad"];
    } else if (/lider|líder|supermercado|jumbo|unimarc|santa isabel|tottus|abarrotes|alimentos/i.test(combined)) {
      searchTerms = ["alimentacion", "supermercado", "comida"];
    } else if (/copec|shell|petrobras|combustible|bencina|gasolina/i.test(combined)) {
      searchTerms = ["combustible", "transporte", "vehiculo"];
    } else if (/farmacia|ahumada|cruz verde|salcobrand|salud|medicamento|medico|clinica/i.test(combined)) {
      searchTerms = ["salud", "farmacia", "medico"];
    } else if (/falabella|ripley|paris|zara|h&m|vestuario|ropa|calzado/i.test(combined)) {
      searchTerms = ["vestuario", "ropa", "calzado", "tienda"];
    } else if (/movistar|entel|claro|wom|vtr|internet|telefonia|celular/i.test(combined)) {
      searchTerms = ["internet", "telefonia", "comunicacion", "servicios"];
    } else if (/restaurante|cafe|bar|comida rapida|mcdonalds|burger|starbucks/i.test(combined)) {
      searchTerms = ["restaurante", "salidas", "ocio", "alimentacion"];
    }

    if (Array.isArray(catalogo) && catalogo.length > 0) {
      for (const term of searchTerms) {
        const found = catalogo.find(item => {
          if (item.classNumber !== 5) return false;
          const nameClean = (item.name || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
          return nameClean.includes(term);
        });
        if (found) return found;
      }
      const primerGasto = catalogo.find(item => item.classNumber === 5);
      if (primerGasto) return primerGasto;
    }

    return { code: "5.1.01", name: "Servicios Básicos (Luz, Agua, Gas)" };
  }

  /**
   * Consolida la extracción semántica desde el texto de un comprobante (Spec 034 & Spec 071)
   * @param {string} texto 
   * @param {Array} catalogo 
   * @param {Array} [proveedoresGuardados=[]]
   * @returns {{ fecha: string|null, monto: number|null, proveedor: string|null, tipoPago: string|null, categoria: string|null, categoriaCodigo: string|null }}
   */
  function extraerDatosDesdeTextoComprobante(texto, catalogo, proveedoresGuardados = []) {
    if (!texto || typeof texto !== "string") {
      return { fecha: null, monto: null, proveedor: null, tipoPago: null, categoria: null, categoriaCodigo: null };
    }

    const fecha = parsearFechaComprobante(texto);
    const monto = parsearMontoComprobante(texto);
    const proveedor = inferirProveedorComprobante(texto, proveedoresGuardados);
    const tipoPago = inferirMedioPagoComprobante(texto);
    const catObj = inferirCategoriaComprobante(texto, proveedor, catalogo);

    return {
      fecha,
      monto,
      proveedor,
      tipoPago,
      categoria: catObj ? catObj.name : null,
      categoriaCodigo: catObj ? catObj.code : null
    };
  }

  /**
   * Aplica el impacto de un movimiento en las cuentas de forma atómica e inmutable (RF-5, RF-6, RF-7)
   * @param {Array} accounts 
   * @param {Object} tx 
   * @returns {Array} Nueva lista de cuentas con saldos actualizados
   */
  function aplicarTransaccionEnCuentas(accounts, tx) {
    if (!Array.isArray(accounts)) return [];
    const amount = Number(tx.amount) || 0;

    return accounts.map((acc) => {
      const updated = { ...acc };

      if (tx.type === "expense") {
        if (updated.id === tx.accountId) {
          updated.currentBalance = normalizarMontoMoneda((Number(updated.currentBalance) || 0) - amount, updated.currency);
        }
      } else if (tx.type === "income") {
        if (updated.id === tx.accountId) {
          updated.currentBalance = normalizarMontoMoneda((Number(updated.currentBalance) || 0) + amount, updated.currency);
        }
      } else if (tx.type === "transfer") {
        if (updated.id === tx.accountId) {
          updated.currentBalance = normalizarMontoMoneda((Number(updated.currentBalance) || 0) - amount, updated.currency);
        }
        if (updated.id === tx.toAccountId) {
          const credited = tx.toAmount !== undefined && tx.toAmount !== null && !isNaN(Number(tx.toAmount))
            ? Number(tx.toAmount)
            : amount;
          updated.currentBalance = normalizarMontoMoneda((Number(updated.currentBalance) || 0) + credited, updated.currency);
        }
      }

      return updated;
    });
  }

  /**
   * Valida los datos para crear o editar una moneda soportada (Spec 018 / RF-2)
   * @param {Object} datos 
   * @param {Array} monedasExistentes 
   * @param {string} codigoActual 
   * @returns {{ valida: boolean, error?: string }}
   */
  function validarMoneda(datos, monedasExistentes = [], codigoActual = "") {
    if (!datos || typeof datos !== "object") {
      return { valida: false, error: "Datos de moneda inválidos." };
    }

    const { code, name, symbol, rateToCLP } = datos;

    if (!code || typeof code !== "string" || !/^[A-Za-z]{2,5}$/.test(code.trim())) {
      return { valida: false, error: "El código de moneda debe tener entre 2 y 5 letras (ej. USD, EUR, UF)." };
    }

    const codeUpper = code.trim().toUpperCase();
    const currActualUpper = (codigoActual || "").trim().toUpperCase();

    const existeDuplicado = Array.isArray(monedasExistentes) && monedasExistentes.some((m) => {
      const mCode = (m.code || "").trim().toUpperCase();
      if (currActualUpper && mCode === currActualUpper) return false;
      return mCode === codeUpper;
    });

    if (existeDuplicado) {
      return { valida: false, error: `Ya existe una moneda registrada con el código "${codeUpper}".` };
    }

    if (!name || typeof name !== "string" || name.trim().length === 0) {
      return { valida: false, error: "El nombre de la moneda es obligatorio." };
    }

    if (!symbol || typeof symbol !== "string" || symbol.trim().length === 0) {
      return { valida: false, error: "El símbolo de la moneda es obligatorio." };
    }

    const rateNum = Number(rateToCLP);
    if (isNaN(rateNum) || rateNum <= 0) {
      return { valida: false, error: "La tasa de cambio respecto a la moneda base debe ser un número mayor a cero." };
    }

    return { valida: true };
  }

  /**
   * Calcula la conversión cambiaria entre dos monedas arbitrarias respecto a la moneda base activa (Spec 018 & Spec 062)
   * @param {number} amount Monto en moneda origen
   * @param {string} fromCode Código ISO moneda origen
   * @param {string} toCode Código ISO moneda destino
   * @param {Array} currenciesList Lista de monedas con tasas respecto a la moneda base
   * @param {number|null} customRate Tasa personalizada opcional
   * @returns {{ sourceAmount: number, targetAmount: number, effectiveRate: number, fromCurrency: string, toCurrency: string }}
   */
  function calcularConversionMoneda(amount, fromCode, toCode, currenciesList = [], customRate = null) {
    const amt = Number(amount) || 0;
    const currList = Array.isArray(currenciesList) && currenciesList.length > 0
      ? currenciesList
      : CURRENCIES_BASE;
    const baseCode = obtenerMonedaBase(currList).code;

    const fromUpper = (fromCode || baseCode).toUpperCase();
    const toUpper = (toCode || baseCode).toUpperCase();

    if (fromUpper === toUpper) {
      return {
        sourceAmount: amt,
        targetAmount: amt,
        toAmount: amt,
        effectiveRate: 1.0,
        fromCurrency: fromUpper,
        toCurrency: toUpper
      };
    }

    const findRate = (code) => {
      if (code === baseCode) return 1.0;
      const found = currList.find((c) => (c.code || "").toUpperCase() === code);
      return found ? Number(found.rateToCLP || 1.0) : 1.0;
    };

    let rateFrom = findRate(fromUpper);
    let rateTo = findRate(toUpper);

    // Si se pasa customRate explícito:
    if (customRate !== null && customRate !== undefined && !isNaN(Number(customRate)) && Number(customRate) > 0) {
      const cr = Number(customRate);
      if (fromUpper === baseCode) {
        rateTo = cr;
      } else if (toUpper === baseCode) {
        rateFrom = cr;
      }
    }

    // Conversión estándar vía moneda base:
    const targetAmount = (amt * rateFrom) / rateTo;

    // Tasa efectiva representativa
    let effectiveRate = 1.0;
    if (fromUpper === baseCode) {
      effectiveRate = rateTo;
    } else if (toUpper === baseCode) {
      effectiveRate = rateFrom;
    } else {
      effectiveRate = rateFrom / rateTo;
    }

    const targetDecimals = esMonedaCrypto(toUpper, currList) ? 8 : 4;
    const rateDecimals = (esMonedaCrypto(fromUpper, currList) || esMonedaCrypto(toUpper, currList) || effectiveRate < 1) ? 8 : 4;
    const targetRounded = Number(targetAmount.toFixed(targetDecimals));
    const rateRounded = Number(effectiveRate.toFixed(rateDecimals));

    return {
      sourceAmount: amt,
      targetAmount: targetRounded,
      toAmount: targetRounded,
      effectiveRate: rateRounded,
      fromCurrency: fromUpper,
      toCurrency: toUpper
    };
  }

  /**
   * Valida los datos requeridos para crear una nueva cuenta financiera (Spec 003 / RF-2)
   * @param {Object} datos 
   * @param {Array} cuentasExistentes 
   * @returns {{ valida: boolean, error?: string }}
   */
  function validarNuevaCuenta(datos, cuentasExistentes = []) {
    if (!datos || typeof datos !== "object") {
      return { valida: false, error: "Datos de cuenta inválidos." };
    }

    if (!datos.name || typeof datos.name !== "string" || datos.name.trim() === "") {
      return { valida: false, error: "El nombre de la cuenta no puede estar vacío." };
    }

    const nombreLimpio = datos.name.trim().toLowerCase();
    const existeDuplicado = cuentasExistentes.some((c) => (c.name || "").trim().toLowerCase() === nombreLimpio);
    if (existeDuplicado) {
      return { valida: false, error: "Ya existe una cuenta financiera con este nombre." };
    }

    if (!datos.type || !TIPOS_CUENTA_VALIDOS.includes(datos.type)) {
      return { valida: false, error: "Tipo de cuenta no soportado. Selecciona un tipo válido." };
    }

    if (datos.cutoffDay !== undefined && datos.cutoffDay !== null && String(datos.cutoffDay).trim() !== "") {
      const cutNum = Number(datos.cutoffDay);
      if (!Number.isInteger(cutNum) || cutNum < 1 || cutNum > 31) {
        return { valida: false, error: "La fecha de corte debe ser un día válido entre 1 y 31." };
      }
    }

    return { valida: true };
  }

  /**
   * Construye un objeto Account normalizado con valores por defecto (Spec 003 / RF-3, RF-4 & Spec 077)
   * @param {Object} datos 
   * @returns {Object} Objeto Account
   */
  function crearCuentaObjeto(datos) {
    const type = datos.type || "bank";
    const defaultConfig = CONFIG_CUENTA_DEFECTO[type] || CONFIG_CUENTA_DEFECTO.bank;

    let balance = Number(datos.initialBalance) || 0;
    // En tarjetas de crédito, si el saldo se ingresa positivo representa deuda, por ende se registra negativo
    if (type === "credit_card" && balance > 0) {
      balance = -Math.abs(balance);
    }

    let normalizedCutoffDay = null;
    if (type === "credit_card" && datos.cutoffDay !== undefined && datos.cutoffDay !== null && String(datos.cutoffDay).trim() !== "") {
      const parsedCut = parseInt(datos.cutoffDay, 10);
      if (Number.isInteger(parsedCut) && parsedCut >= 1 && parsedCut <= 31) {
        normalizedCutoffDay = parsedCut;
      }
    }

    return {
      id: datos.id || `ACC-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      name: (datos.name || "Nueva Cuenta").trim(),
      type: type,
      initialBalance: balance,
      currentBalance: balance,
      currency: datos.currency || "CLP",
      color: datos.color || defaultConfig.color,
      icon: datos.icon || defaultConfig.icon,
      cutoffDay: normalizedCutoffDay,
      isExcludedFromTotal: Boolean(datos.isExcludedFromTotal),
      updatedAt: datos.updatedAt || new Date().toISOString()
    };
  }

  /**
   * Valida un movimiento tipo Split verificando cabecera, arreglo de líneas y cuadratura contable (Spec 004 / RF-1, RF-2, RF-3)
   * @param {Object} tx 
   * @param {Array} accounts 
   * @returns {{ valida: boolean, error?: string, sumLines?: number, difference?: number }}
   */
  function validarMovimientoSplit(tx, accounts = []) {
    if (!tx || typeof tx !== "object") {
      return { valida: false, error: "Datos de transacción inválidos." };
    }

    const totalAmount = Number(tx.amount);
    if (isNaN(totalAmount) || totalAmount <= 0) {
      return { valida: false, error: "El monto total debe ser un número mayor a cero." };
    }

    if (!tx.accountId) {
      return { valida: false, error: "Debes seleccionar una cuenta pagadora u origen." };
    }

    if (!Array.isArray(tx.splitLines) || tx.splitLines.length < 2) {
      return { valida: false, error: "Un movimiento dividido debe contener al menos 2 partidas." };
    }

    let sumLines = 0;
    for (let i = 0; i < tx.splitLines.length; i++) {
      const line = tx.splitLines[i];
      if (!line || typeof line !== "object") {
        return { valida: false, error: `La partida #${i + 1} no es válida.` };
      }

      const lineAmount = Number(line.amount);
      if (isNaN(lineAmount) || lineAmount <= 0) {
        return { valida: false, error: `La partida #${i + 1} debe tener un monto mayor a cero.` };
      }

      const hasValidAccount = Boolean(
        (typeof line.category === "string" && line.category.trim().length > 0) ||
        (typeof line.categoryCode === "string" && line.categoryCode.trim().length > 0) ||
        (typeof line.targetAccountId === "string" && line.targetAccountId.trim().length > 0)
      );
      if (!hasValidAccount) {
        return { valida: false, error: `La partida #${i + 1} debe seleccionar una cuenta válida del Plan Contable.` };
      }

      if (line.targetAccountId && line.targetAccountId === tx.accountId) {
        return { valida: false, error: `La cuenta de destino no puede ser igual a la cuenta de origen en la partida #${i + 1}.` };
      }

      sumLines += lineAmount;
    }

    const difference = Math.round((totalAmount - sumLines) * 1e8) / 1e8;
    if (Math.abs(difference) >= 1e-8) {
      return {
        valida: false,
        error: `La suma de las partidas (${formatearInputDecimal(sumLines, 8)}) no cuadra con el monto total (${formatearInputDecimal(totalAmount, 8)}). Diferencia: ${formatearInputDecimal(difference, 8)}.`,
        sumLines: normalizarMontoMoneda(sumLines),
        difference
      };
    }

    return {
      valida: true,
      sumLines: normalizarMontoMoneda(sumLines),
      difference: 0
    };
  }

  /**
   * Aplica el impacto de un movimiento split de forma atómica e inmutable (Spec 004 / RF-4)
   * @param {Array} accounts 
   * @param {Object} tx 
   * @returns {Array} Nueva lista de cuentas con saldos recalculados
   */
  function aplicarMovimientoSplitEnCuentas(accounts, tx) {
    if (!Array.isArray(accounts)) return [];
    const totalAmount = Number(tx.amount) || 0;

    const balanceDeltas = new Map();

    // Origen resta el monto total
    if (tx.accountId) {
      balanceDeltas.set(tx.accountId, (balanceDeltas.get(tx.accountId) || 0) - totalAmount);
    }

    // Líneas con cuenta destino suman a sus respectivas cuentas
    if (Array.isArray(tx.splitLines)) {
      tx.splitLines.forEach(line => {
        if (line && line.targetAccountId) {
          const lAmount = Number(line.amount) || 0;
          balanceDeltas.set(
            line.targetAccountId,
            (balanceDeltas.get(line.targetAccountId) || 0) + lAmount
          );
        }
      });
    }

    return accounts.map(acc => {
      if (balanceDeltas.has(acc.id)) {
        const delta = balanceDeltas.get(acc.id);
        return {
          ...acc,
          currentBalance: normalizarMontoMoneda((Number(acc.currentBalance) || 0) + delta, acc.currency)
        };
      }
      return { ...acc };
    });
  }

  /**
   * Valida los datos requeridos para un presupuesto mensual (Spec 005 / RF-2)
   * @param {Object} datos 
   * @returns {{ valida: boolean, error?: string }}
   */
  function validarPresupuesto(datos) {
    if (!datos || typeof datos !== "object") {
      return { valida: false, error: "Datos de presupuesto inválidos." };
    }

    if (!datos.category || typeof datos.category !== "string" || datos.category.trim() === "") {
      return { valida: false, error: "Debes seleccionar una categoría válida." };
    }

    const limit = Number(datos.limitAmount);
    if (isNaN(limit) || limit <= 0) {
      return { valida: false, error: "El monto límite debe ser un número mayor a cero." };
    }

    return { valida: true };
  }

  /**
   * Calcula el gasto acumulado de una categoría en un mes determinado (Spec 005 / RF-3)
   * @param {Array} transactions 
   * @param {string} category 
   * @param {string} month YYYY-MM
   * @returns {number}
   */
  function calcularGastoCategoriaMes(transactions, category, month, accounts = []) {
    if (!Array.isArray(transactions) || !category) return 0;
    const mesPrefijo = month ? String(month).slice(0, 7) : "";
    const accList = Array.isArray(accounts) ? accounts : [];

    let total = 0;
    transactions.forEach(tx => {
      if (tx.type !== "expense") return;
      if (mesPrefijo && tx.date) {
        const txMonth = accList.length > 0
          ? obtenerMesImputacionMovimiento(tx, accList)
          : String(tx.date).slice(0, 7);
        if (txMonth !== mesPrefijo) return;
      }

      if (tx.isSplit && Array.isArray(tx.splitLines)) {
        tx.splitLines.forEach(line => {
          if (!line.targetAccountId && line.category === category) {
            total += Number(line.amount) || 0;
          }
        });
      } else {
        if (tx.category === category) {
          total += Number(tx.amount) || 0;
        }
      }
    });

    return total;
  }

  /**
   * Sincroniza los montos gastados de una lista de presupuestos a partir de las transacciones (Spec 005 / RF-3 & Spec 077)
   * @param {Array} budgets 
   * @param {Array} transactions 
   * @param {Array} [accounts=[]] Cuentas para respetar fechas de corte de tarjetas de crédito
   * @returns {Array} Nueva lista de presupuestos con spentAmount actualizado
   */
  function sincronizarPresupuestosConTransacciones(budgets, transactions, accounts = []) {
    if (!Array.isArray(budgets)) return [];
    return budgets.map(b => {
      const gasto = calcularGastoCategoriaMes(transactions, b.category, b.month, accounts);
      return {
        ...b,
        spentAmount: gasto
      };
    });
  }

  /**
   * Valida los datos requeridos para una meta de ahorro (Spec 006 / RF-2)
   * @param {Object} datos 
   * @returns {{ valida: boolean, error?: string }}
   */
  function validarMetaAhorro(datos) {
    if (!datos || typeof datos !== "object") {
      return { valida: false, error: "Datos de meta de ahorro inválidos." };
    }

    if (!datos.title || typeof datos.title !== "string" || datos.title.trim() === "") {
      return { valida: false, error: "El título de la meta no puede estar vacío." };
    }

    const target = Number(datos.targetAmount);
    if (isNaN(target) || target <= 0) {
      return { valida: false, error: "El monto objetivo debe ser un número mayor a cero." };
    }

    return { valida: true };
  }

  /**
   * Calcula el porcentaje de avance, monto restante y estado de cumplimiento (Spec 006 / RF-3)
   * @param {number} currentAmount 
   * @param {number} targetAmount 
   * @returns {{ percentage: number, remainingAmount: number, isCompleted: boolean }}
   */
  function calcularProgresoMeta(currentAmount, targetAmount) {
    const target = Number(targetAmount) || 1;
    const current = Number(currentAmount) || 0;
    const percentage = Math.round((current / target) * 100);
    const remainingAmount = Math.max(0, target - current);
    const isCompleted = current >= target;

    return {
      percentage,
      remainingAmount,
      isCompleted
    };
  }

  /**
   * Aplica un aporte a una meta de ahorro de forma inmutable (Spec 006 / RF-4)
   * @param {Object} goal 
   * @param {number} contributionAmount 
   * @returns {Object} Nueva meta con saldo incrementado
   */
  function aplicarAporteMeta(goal, contributionAmount) {
    if (!goal || typeof goal !== "object") {
      throw new Error("Meta inválida.");
    }

    const aporte = Number(contributionAmount);
    if (isNaN(aporte) || aporte <= 0) {
      throw new Error("El monto del aporte debe ser un número mayor a cero.");
    }

    return {
      ...goal,
      currentAmount: (Number(goal.currentAmount) || 0) + aporte
    };
  }

  /**
   * Valida la estructura y coherencia de un backup JSON (Spec 007 / RF-2)
   * @param {Object} backupData 
   * @returns {{ valida: boolean, error?: string, counts?: Object }}
   */
  function validarBackupJSON(backupData) {
    if (!backupData || typeof backupData !== "object") {
      return { valida: false, isValid: false, error: "El archivo no contiene un objeto JSON válido." };
    }

    if (!Array.isArray(backupData.accounts) || !Array.isArray(backupData.transactions)) {
      return { valida: false, isValid: false, error: "El backup debe contener las colecciones de cuentas y transacciones." };
    }

    const counts = {
      accounts: backupData.accounts.length,
      transactions: backupData.transactions.length,
      budgets: Array.isArray(backupData.budgets) ? backupData.budgets.length : 0,
      goals: Array.isArray(backupData.goals) ? backupData.goals.length : 0
    };

    return {
      valida: true,
      isValid: true,
      counts
    };
  }

  /**
   * Filtra una lista de transacciones por múltiples dimensiones (Spec 007 / RF-4)
   * @param {Array} transactions 
   * @param {Object} filtros 
   * @returns {Array} Transacciones filtradas
   */
  /**
   * Retorna la fecha local de calendario en formato YYYY-MM-DD sin desplazamiento UTC (Spec 061)
   * @param {Date} [refDate] Fecha de referencia (por defecto, ahora)
   * @returns {string} Ej. "2026-12-04"
   */
  function obtenerFechaLocalISO(refDate = new Date()) {
    const d = (refDate instanceof Date && !isNaN(refDate.getTime())) ? refDate : new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
  }

  /**
   * Normaliza una fecha contable a mediodía UTC (YYYY-MM-DDT12:00:00.000Z) para evitar
   * desplazamientos de día en cualquier zona horaria (Spec 061)
   * @param {string|Date} rawDate Fecha de entrada (ej. "2026-12-04" o ISO existente)
   * @param {Date} [refDate] Fecha local de respaldo cuando rawDate está vacío
   * @returns {string} ISO normalizado a T12:00:00.000Z
   */
  function normalizarFechaContable(rawDate, refDate = new Date()) {
    if (typeof rawDate === "string" && rawDate.trim()) {
      const m = rawDate.trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
      if (m) {
        return `${m[1]}-${m[2]}-${m[3]}T12:00:00.000Z`;
      }
      const parsed = new Date(rawDate.trim());
      if (!isNaN(parsed.getTime())) {
        return `${obtenerFechaLocalISO(parsed)}T12:00:00.000Z`;
      }
    } else if (rawDate instanceof Date && !isNaN(rawDate.getTime())) {
      return `${obtenerFechaLocalISO(rawDate)}T12:00:00.000Z`;
    }
    return `${obtenerFechaLocalISO(refDate)}T12:00:00.000Z`;
  }

  /**
   * Formatea una fecha calendario (YYYY-MM-DD o ISO) sin desplazamiento de zona horaria (Spec 061)
   * Garantiza que "2026-12-04T00:00:00.000Z" o "2026-12-04" siempre se muestre como 04 dic 2026
   * @param {string|Date} isoStr Fecha a formatear
   * @param {string} [locale="es-ES"] Configuración regional
   * @returns {string} Fecha legible o "-"
   */
  function formatearFechaCalendario(isoStr, locale = "es-ES") {
    if (!isoStr) return "-";
    if (typeof isoStr === "string") {
      const m = isoStr.trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
      if (m) {
        const year = Number(m[1]);
        const month = Number(m[2]);
        const day = Number(m[3]);
        const utcDate = new Date(Date.UTC(year, month - 1, day, 12, 0, 0));
        if (!isNaN(utcDate.getTime())) {
          return utcDate.toLocaleDateString(locale, {
            day: "2-digit",
            month: "short",
            year: "numeric",
            timeZone: "UTC"
          });
        }
      }
    }
    const fallback = new Date(isoStr);
    if (isNaN(fallback.getTime())) return "-";
    return fallback.toLocaleDateString(locale, {
      day: "2-digit",
      month: "short",
      year: "numeric",
      timeZone: "UTC"
    });
  }

  function parsearDiaCalendarioUtcMs(raw) {
    if (!raw) return 0;
    if (typeof raw === "string") {
      const m = raw.trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
      if (m) {
        return Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
      }
    }
    const ms = new Date(raw).getTime();
    return isNaN(ms) ? 0 : ms;
  }

  /**
   * Ordena inmutablemente una lista de transacciones por fecha con desempate estable (Spec 059 & Spec 061)
   * @param {Array} transactions Lista de transacciones
   * @param {string} direccion "desc" (más recientes primero, default) | "asc" (más antiguos primero)
   * @returns {Array} Nueva lista ordenada cronológicamente
   */
  function ordenarTransaccionesPorFecha(transactions, direccion = "desc") {
    if (!Array.isArray(transactions)) return [];
    const asc = String(direccion || "desc").toLowerCase().trim() === "asc";

    const parseTime = (raw) => {
      if (!raw) return 0;
      const ms = new Date(raw).getTime();
      return isNaN(ms) ? 0 : ms;
    };

    return transactions.slice().sort((a, b) => {
      const timeA = parsearDiaCalendarioUtcMs(a && a.date);
      const timeB = parsearDiaCalendarioUtcMs(b && b.date);
      if (timeA !== timeB) {
        return asc ? (timeA - timeB) : (timeB - timeA);
      }

      const updA = parseTime(a && a.updatedAt);
      const updB = parseTime(b && b.updatedAt);
      if (updA !== updB) {
        return asc ? (updA - updB) : (updB - updA);
      }

      const idA = String((a && a.id) || "");
      const idB = String((b && b.id) || "");
      return asc ? idA.localeCompare(idB) : idB.localeCompare(idA);
    });
  }

  /**
   * Ordena inmutablemente una lista de transacciones por criterio multicriterio (Spec 060)
   * Criterios soportados: "date" | "supplier" | "category" | "account" | "amount"
   * @param {Array} transactions Lista de transacciones
   * @param {string} criterio "date" | "supplier" | "category" | "account" | "amount"
   * @param {string} direccion "desc" | "asc"
   * @param {Array} accounts Catálogo de cuentas para resolver el nombre al ordenar por "account"
   * @returns {Array} Nueva lista ordenada
   */
  function ordenarTransacciones(transactions, criterio = "date", direccion = "desc", accounts = []) {
    if (!Array.isArray(transactions)) return [];
    const field = String(criterio || "date").toLowerCase().trim();
    const dir = String(direccion || "desc").toLowerCase().trim() === "asc" ? "asc" : "desc";
    if (field === "date") {
      return ordenarTransaccionesPorFecha(transactions, dir);
    }

    const asc = dir === "asc";
    const accNameMap = new Map();
    if (Array.isArray(accounts)) {
      accounts.forEach((a) => {
        if (a && a.id) accNameMap.set(a.id, String(a.name || "").trim());
      });
    }

    const parseTime = (raw) => {
      if (!raw) return 0;
      const ms = new Date(raw).getTime();
      return isNaN(ms) ? 0 : ms;
    };

    const compareStringsEmptyLast = (valA, valB) => {
      const strA = String(valA || "").trim();
      const strB = String(valB || "").trim();
      if (!strA && !strB) return 0;
      if (!strA) return 1;
      if (!strB) return -1;
      const cmp = strA.localeCompare(strB, "es", { sensitivity: "base", numeric: true });
      return asc ? cmp : -cmp;
    };

    const resolveAccountLabel = (tx) => {
      if (!tx) return "";
      const primary = accNameMap.get(tx.accountId) || tx.accountName || tx.accountId || "";
      if (tx.type === "transfer" && tx.toAccountId) {
        const dest = accNameMap.get(tx.toAccountId) || tx.toAccountId;
        return `${primary} → ${dest}`;
      }
      return primary;
    };

    const resolveCategoryLabel = (tx) => {
      if (!tx) return "";
      if (tx.type === "transfer") return "Transferencia";
      return String(tx.category || "").trim();
    };

    return transactions.slice().sort((a, b) => {
      let primaryCmp = 0;

      if (field === "supplier") {
        primaryCmp = compareStringsEmptyLast(a && a.supplier, b && b.supplier);
      } else if (field === "category") {
        primaryCmp = compareStringsEmptyLast(resolveCategoryLabel(a), resolveCategoryLabel(b));
      } else if (field === "account") {
        primaryCmp = compareStringsEmptyLast(resolveAccountLabel(a), resolveAccountLabel(b));
      } else if (field === "amount") {
        const amtA = Number(a && a.amount) || 0;
        const amtB = Number(b && b.amount) || 0;
        primaryCmp = asc ? (amtA - amtB) : (amtB - amtA);
      }

      if (primaryCmp !== 0) return primaryCmp;

      // Desempate estable: fecha calendario más reciente primero dentro de cada grupo (Spec 060 & Spec 061)
      const timeA = parsearDiaCalendarioUtcMs(a && a.date);
      const timeB = parsearDiaCalendarioUtcMs(b && b.date);
      if (timeA !== timeB) return timeB - timeA;

      const updA = parseTime(a && a.updatedAt);
      const updB = parseTime(b && b.updatedAt);
      if (updA !== updB) return updB - updA;

      const idA = String((a && a.id) || "");
      const idB = String((b && b.id) || "");
      return idB.localeCompare(idA);
    });
  }

  function filtrarTransacciones(transactions, filtros = {}) {
    if (!Array.isArray(transactions)) return [];

    const type = filtros.type || filtros.txType || "all";
    const accountId = filtros.accountId || filtros.txAccount || "all";
    const category = filtros.category || filtros.txCategory || "all";
    const search = filtros.search || filtros.txSearch || "";
    const dateRange = filtros.dateRange || filtros.txDateRange || "all";
    const startDate = filtros.startDate || filtros.txStartDate || "";
    const endDate = filtros.endDate || filtros.txEndDate || "";
    const referenceDate = filtros.referenceDate || null;
    const sortBy = filtros.sortBy || filtros.txSortBy || "date";
    const sortOrder = filtros.sortOrder || filtros.txSortOrder || "desc";
    const accounts = Array.isArray(filtros.accounts) ? filtros.accounts : [];

    const query = search ? search.trim().toLowerCase() : "";
    const ref = referenceDate ? new Date(referenceDate) : new Date();
    const currentMonthPrefix = ref.toISOString().slice(0, 7);

    // Calcular mes anterior
    const prevMonthDate = new Date(ref.getFullYear(), ref.getMonth() - 1, 1);
    const prevMonthPrefix = prevMonthDate.toISOString().slice(0, 7);

    // Fecha límite para 3 meses
    const ninetyDaysAgo = new Date(ref.getTime() - (90 * 24 * 60 * 60 * 1000));

    const filtradas = transactions.filter(tx => {
      // Filtro por tipo
      if (type && type !== "all" && tx.type !== type) {
        return false;
      }

      // Filtro por cuenta
      if (accountId && accountId !== "all") {
        if (tx.accountId !== accountId && tx.toAccountId !== accountId) {
          return false;
        }
      }

      // Filtro por categoría
      if (category && category !== "all") {
        const matchMainCat = tx.category === category;
        const matchSplitCat = tx.isSplit && Array.isArray(tx.splitLines) && tx.splitLines.some(l => l.category === category);
        if (!matchMainCat && !matchSplitCat) {
          return false;
        }
      }

      // Filtro por texto de búsqueda (descripción, categoría, proveedor/beneficiario y partidas split)
      if (query) {
        const desc = (tx.description || "").toLowerCase();
        const cat = (tx.category || "").toLowerCase();
        const supp = (tx.supplier || "").toLowerCase();
        const splitText = tx.isSplit && Array.isArray(tx.splitLines)
          ? tx.splitLines.map(l => (l.description || '') + ' ' + (l.category || '')).join(' ').toLowerCase()
          : "";
        if (!desc.includes(query) && !cat.includes(query) && !supp.includes(query) && !splitText.includes(query)) {
          return false;
        }
      }

      // Filtro por rango de fechas (respetando fecha de corte de tarjetas de crédito - Spec 077)
      if (dateRange && dateRange !== "all") {
        const txDateStr = (tx.date || "").slice(0, 10);
        const txEffectiveMonth = accounts.length > 0
          ? obtenerMesImputacionMovimiento(tx, accounts)
          : txDateStr.slice(0, 7);
        if (dateRange === "current_month") {
          if (!tx.date || txEffectiveMonth !== currentMonthPrefix) return false;
        } else if (dateRange === "last_month") {
          if (!tx.date || txEffectiveMonth !== prevMonthPrefix) return false;
        } else if (dateRange === "last_3_months") {
          if (!tx.date || new Date(tx.date) < ninetyDaysAgo) return false;
        } else if (dateRange === "custom") {
          if (startDate && txDateStr < startDate) return false;
          if (endDate && txDateStr > endDate) return false;
        }
      }

      return true;
    });

    return ordenarTransacciones(filtradas, sortBy, sortOrder, accounts);
  }

  /**
   * Genera el contenido de una planilla CSV (RFC 4180) con BOM UTF-8 (Spec 007 / RF-5)
   * @param {Array} transactions 
   * @param {Array} accounts 
   * @returns {string} Contenido CSV
   */
  function generarTransaccionesCSV(transactions, accounts = []) {
    const accMap = new Map();
    if (Array.isArray(accounts)) {
      accounts.forEach(a => accMap.set(a.id, a.name));
    }

    const typeLabels = {
      expense: "Gasto",
      income: "Ingreso",
      transfer: "Transferencia"
    };

    const methodLabels = {
      credit: "Tarjeta de Crédito",
      debit: "Tarjeta de Débito",
      transfer: "Transferencia Bancaria",
      cash: "Efectivo"
    };

    const escapeCsv = (val) => {
      if (val === null || val === undefined) return '""';
      const str = String(val);
      if (str.includes('"') || str.includes(',') || str.includes('\n') || str.includes('\r')) {
        return `"${str.replace(/"/g, '""')}"`;
      }
      return `"${str}"`;
    };

    const headers = [
      "Fecha",
      "Tipo",
      "Concepto",
      "Categoría",
      "Cuenta",
      "Medio de Pago",
      "Monto",
      "Es Split",
      "Detalle Partidas"
    ];

    const rows = [headers.join(",")];

    if (Array.isArray(transactions)) {
      transactions.forEach(tx => {
        const dateStr = (tx.date || "").slice(0, 10);
        const tipo = typeLabels[tx.type] || tx.type || "Gasto";
        const concepto = tx.description || "";
        const categoria = tx.category || "Otros";
        const cuenta = accMap.get(tx.accountId) || "Cuenta";
        const medio = methodLabels[tx.paymentMethod] || tx.paymentMethod || "Otro";
        const signedAmount = tx.type === "expense" ? -Math.abs(tx.amount) : tx.amount;
        const isSplitStr = tx.isSplit ? "SI" : "NO";

        let detallePartidas = "";
        if (tx.isSplit && Array.isArray(tx.splitLines)) {
          detallePartidas = tx.splitLines.map(l => {
            const destAcc = l.targetAccountId ? (accMap.get(l.targetAccountId) || l.targetAccountId) : "";
            const destInfo = destAcc ? ` → ${destAcc}` : ` (${l.category || ''})`;
            return `${l.description || 'Partida'}${destInfo}: $${l.amount}`;
          }).join("; ");
        }

        const row = [
          escapeCsv(dateStr),
          escapeCsv(tipo),
          escapeCsv(concepto),
          escapeCsv(categoria),
          escapeCsv(cuenta),
          escapeCsv(medio),
          signedAmount,
          escapeCsv(isSplitStr),
          escapeCsv(detallePartidas)
        ];

        rows.push(row.join(","));
      });
    }

    // BOM UTF-8 para visualización automática en Excel en Windows
    return "\uFEFF" + rows.join("\r\n");
  }

  /**
   * Obtiene y ordena todos los movimientos asociados a una cuenta (Spec 008, Spec 059 & Spec 060)
   * @param {Array} transactions 
   * @param {string} accountId 
   * @param {string} direccion "desc" (default) | "asc"
   * @param {string} sortBy "date" (default) | "supplier" | "category" | "account" | "amount"
   * @param {Array} accounts Catálogo opcional de cuentas
   * @returns {Array} Movimientos asociados ordenados
   */
  function obtenerMovimientosDeCuenta(transactions, accountId, direccion = "desc", sortBy = "date", accounts = []) {
    if (!Array.isArray(transactions) || !accountId) return [];
    const filtrados = transactions.filter((tx) => {
      if (tx.accountId === accountId) return true;
      if (tx.toAccountId === accountId) return true;
      if (Boolean(tx.isSplit && Array.isArray(tx.splitLines))) {
        return tx.splitLines.some((l) => l.targetAccountId === accountId);
      }
      return false;
    });
    return ordenarTransacciones(filtrados, sortBy, direccion, accounts);
  }

  /**
   * Calcula el resumen financiero (abonos, cargos, neto y total) de una cuenta específica (Spec 008 / RF-2, RF-6)
   * @param {Array} transactions 
   * @param {string} accountId 
   * @returns {Object} Resumen { totalAbonos, totalCargos, neto, cantidadMovimientos }
   */
  function calcularResumenCuenta(transactions, accountId) {
    if (!Array.isArray(transactions) || !accountId) {
      return { totalAbonos: 0, totalCargos: 0, neto: 0, cantidadMovimientos: 0 };
    }

    const movimientos = obtenerMovimientosDeCuenta(transactions, accountId);
    let totalAbonos = 0;
    let totalCargos = 0;

    movimientos.forEach((tx) => {
      const isSplit = Boolean(tx.isSplit && Array.isArray(tx.splitLines));

      if (isSplit) {
        if (tx.accountId === accountId) {
          totalCargos += Number(tx.amount) || 0;
        }
        tx.splitLines.forEach((line) => {
          if (line.targetAccountId === accountId) {
            totalAbonos += Number(line.amount) || 0;
          }
        });
      } else if (tx.type === "income") {
        if (tx.accountId === accountId) {
          totalAbonos += Number(tx.amount) || 0;
        }
      } else if (tx.type === "expense") {
        if (tx.accountId === accountId) {
          totalCargos += Number(tx.amount) || 0;
        }
      } else if (tx.type === "transfer") {
        if (tx.accountId === accountId) {
          totalCargos += Number(tx.amount) || 0;
        }
        if (tx.toAccountId === accountId) {
          const credited = tx.toAmount !== undefined && tx.toAmount !== null && !isNaN(Number(tx.toAmount))
            ? Number(tx.toAmount)
            : Number(tx.amount) || 0;
          totalAbonos += credited;
        }
      }
    });

    return {
      totalAbonos,
      totalCargos,
      neto: totalAbonos - totalCargos,
      cantidadMovimientos: movimientos.length
    };
  }

  /**
   * Clasifica las cuentas en grupos contables (Activos y Pasivos), asigna códigos y calcula subtotales (Spec 010 / RF-2, RF-3)
   * @param {Array} accounts 
   * @returns {Object} { activos, pasivos, totalActivos, totalPasivos, patrimonioNeto }
   */
  function clasificarPlanDeCuentas(accounts) {
    if (!Array.isArray(accounts)) {
      return {
        activos: { grupo: "1. ACTIVOS", cuentas: [], subtotal: 0 },
        pasivos: { grupo: "2. PASIVOS", cuentas: [], subtotal: 0 },
        totalActivos: 0,
        totalPasivos: 0,
        patrimonioNeto: 0
      };
    }

    const activosList = [];
    const pasivosList = [];
    let totalActivos = 0;
    let totalPasivos = 0;

    let idxCash = 1;
    let idxBank = 1;
    let idxWallet = 1;
    let idxSavings = 1;
    let idxCredit = 1;
    let idxOther = 1;

    accounts.forEach((acc) => {
      const isCredit = acc.type === "credit_card";
      let codigo = acc.codigoContable;

      if (!codigo) {
        if (acc.type === "cash") {
          codigo = `1.1.01.${String(idxCash++).padStart(2, "0")}`;
        } else if (acc.type === "bank") {
          codigo = `1.1.02.${String(idxBank++).padStart(2, "0")}`;
        } else if (acc.type === "wallet") {
          codigo = `1.1.03.${String(idxWallet++).padStart(2, "0")}`;
        } else if (acc.type === "savings") {
          codigo = `1.2.01.${String(idxSavings++).padStart(2, "0")}`;
        } else if (acc.type === "credit_card") {
          codigo = `2.1.01.${String(idxCredit++).padStart(2, "0")}`;
        } else {
          codigo = `1.3.01.${String(idxOther++).padStart(2, "0")}`;
        }
      }

      const balance = Number(acc.currentBalance) || 0;
      const cuentaEnriquecida = {
        ...acc,
        codigoContable: codigo,
        grupoContable: isCredit ? "2. Pasivos" : "1. Activos"
      };

      if (isCredit) {
        pasivosList.push(cuentaEnriquecida);
        if (!acc.isExcludedFromTotal) {
          totalPasivos += Math.abs(balance);
        }
      } else {
        activosList.push(cuentaEnriquecida);
        if (!acc.isExcludedFromTotal) {
          totalActivos += balance;
        }
      }
    });

    activosList.sort((a, b) => (a.codigoContable || "").localeCompare(b.codigoContable || ""));
    pasivosList.sort((a, b) => (a.codigoContable || "").localeCompare(b.codigoContable || ""));

    return {
      activos: {
        grupo: "1. ACTIVOS (Disponibles e Inversiones)",
        cuentas: activosList,
        subtotal: totalActivos
      },
      pasivos: {
        grupo: "2. PASIVOS (Obligaciones y Tarjetas de Crédito)",
        cuentas: pasivosList,
        subtotal: totalPasivos
      },
      totalActivos,
      totalPasivos,
      patrimonioNeto: totalActivos - totalPasivos
    };
  }

  /**
   * Valida los datos modificados de una cuenta bancaria/billetera (Spec 010 / RF-5)
   * @param {Object} datosCuenta 
   * @param {Array} cuentasExistentes 
   * @param {string} cuentaIdActual 
   * @returns {Object} { valida, error }
   */
  function validarEdicionCuenta(datosCuenta, cuentasExistentes = [], cuentaIdActual = "") {
    if (!datosCuenta || typeof datosCuenta !== "object") {
      return { valida: false, error: "Datos de cuenta inválidos." };
    }

    const { name, type } = datosCuenta;

    if (!name || typeof name !== "string" || name.trim().length === 0) {
      return { valida: false, error: "El nombre de la cuenta es obligatorio." };
    }

    const tiposValidos = ["bank", "cash", "wallet", "savings", "credit_card"];
    if (!tiposValidos.includes(type)) {
      return { valida: false, error: "Tipo de cuenta no soportado." };
    }

    const nombreNormalizado = name.trim().toLowerCase();
    const nombreDuplicado = cuentasExistentes.some((acc) => {
      if (cuentaIdActual && acc.id === cuentaIdActual) return false;
      return (acc.name || "").trim().toLowerCase() === nombreNormalizado;
    });

    if (nombreDuplicado) {
      return { valida: false, error: `Ya existe otra cuenta registrada con el nombre "${name.trim()}".` };
    }

    if (datosCuenta.initialBalance !== undefined && datosCuenta.initialBalance !== null) {
      const rawBal = datosCuenta.initialBalance;
      if (typeof rawBal === "string" && rawBal.trim() === "") {
        return { valida: false, error: "El saldo inicial debe ser un número válido." };
      }
      const num = Number(rawBal);
      if (isNaN(num) || !isFinite(num)) {
        return { valida: false, error: "El saldo inicial debe ser un número válido." };
      }
    }

    if (datosCuenta.cutoffDay !== undefined && datosCuenta.cutoffDay !== null && String(datosCuenta.cutoffDay).trim() !== "") {
      const cutNum = Number(datosCuenta.cutoffDay);
      if (!Number.isInteger(cutNum) || cutNum < 1 || cutNum > 31) {
        return { valida: false, error: "La fecha de corte debe ser un día válido entre 1 y 31." };
      }
    }

    return { valida: true };
  }

  /**
   * Normaliza el saldo inicial según las reglas contables de la aplicación (Spec 026 / RF-4)
   * En tarjetas de crédito, un saldo inicial positivo representa deuda por lo que se convierte a negativo.
   * @param {string} type 
   * @param {number|string} initialBalance 
   * @returns {number}
   */
  function normalizarSaldoInicialCuenta(type, initialBalance) {
    let balance = Number(initialBalance) || 0;
    if (type === "credit_card" && balance > 0) {
      balance = -Math.abs(balance);
    }
    return balance;
  }

  /**
   * Determina si una cuenta tiene transacciones asociadas y cuántas (Spec 010 / RF-6)
   * @param {string} cuentaId 
   * @param {Array} transactions 
   * @returns {Object} { tieneMovimientos, cantidadMovimientos }
   */
  function puedeEliminarCuenta(cuentaId, transactions = []) {
    if (!cuentaId || !Array.isArray(transactions)) {
      return { tieneMovimientos: false, cantidadMovimientos: 0 };
    }

    const conteo = transactions.filter((tx) => {
      if (tx.accountId === cuentaId || tx.toAccountId === cuentaId) return true;
      if (Boolean(tx.isSplit && Array.isArray(tx.splitLines))) {
        return tx.splitLines.some((l) => l.targetAccountId === cuentaId);
      }
      return false;
    }).length;

    return {
      tieneMovimientos: conteo > 0,
      cantidadMovimientos: conteo
    };
  }

  /**
   * Elimina inmutablemente todas las transacciones asociadas a una cuenta financiera (directas, transferencias y splits) (Spec 017 / RF-4)
   * @param {string} accountId ID de la cuenta a purgar
   * @param {Array} transactions Lista de transacciones
   * @returns {Array} Nueva lista de transacciones sin los movimientos vinculados a la cuenta
   */
  function purgarMovimientosDeCuenta(accountId, transactions = []) {
    if (!accountId || !Array.isArray(transactions)) {
      return Array.isArray(transactions) ? transactions.slice() : [];
    }

    return transactions.filter((tx) => {
      if (!tx) return false;
      if (tx.accountId === accountId) return false;
      if (tx.toAccountId === accountId) return false;
      if (Boolean(tx.isSplit && Array.isArray(tx.splitLines))) {
        const afectaCuenta = tx.splitLines.some((l) => l && l.targetAccountId === accountId);
        if (afectaCuenta) return false;
      }
      return true;
    });
  }

  // ========================================================
  // PLAN DE CUENTAS ORIENTADO A CONTABILIDAD PERSONAL (SPEC 011)
  // ========================================================
  const CATALOGO_PLAN_CUENTAS_PERSONAL_BASE = [
    // CLASE 1: ACTIVOS
    { id: "P-1-1-01", code: "1.1.01", name: "Efectivo y Caja", classNumber: 1, classType: "asset", groupName: "1.1 Activo Circulante / Disponible", nature: "debit", isSystem: true, icon: "banknote" },
    { id: "P-1-1-02", code: "1.1.02", name: "Cuentas Bancarias (Corriente y Débito)", classNumber: 1, classType: "asset", groupName: "1.1 Activo Circulante / Disponible", nature: "debit", isSystem: true, icon: "landmark" },
    { id: "P-1-1-03", code: "1.1.03", name: "Billeteras Digitales (Apps)", classNumber: 1, classType: "asset", groupName: "1.1 Activo Circulante / Disponible", nature: "debit", isSystem: true, icon: "wallet" },
    { id: "P-1-2-01", code: "1.2.01", name: "Fondos de Ahorro y Depósitos a Plazo", classNumber: 1, classType: "asset", groupName: "1.2 Inversiones y Ahorro Líquido", nature: "debit", isSystem: true, icon: "trending-up" },
    { id: "P-1-2-02", code: "1.2.02", name: "Inversiones Financieras y Fondos Mutuos", classNumber: 1, classType: "asset", groupName: "1.2 Inversiones y Ahorro Líquido", nature: "debit", isSystem: true, icon: "line-chart" },
    { id: "P-1-3-01", code: "1.3.01", name: "Inmuebles y Vivienda Propia", classNumber: 1, classType: "asset", groupName: "1.3 Bienes y Activos Fijos Personales", nature: "debit", isSystem: true, icon: "home" },
    { id: "P-1-3-02", code: "1.3.02", name: "Vehículos y Movilidad Personal", classNumber: 1, classType: "asset", groupName: "1.3 Bienes y Activos Fijos Personales", nature: "debit", isSystem: true, icon: "car" },
    { id: "P-1-3-03", code: "1.3.03", name: "Tecnología, Computación y Equipamiento", classNumber: 1, classType: "asset", groupName: "1.3 Bienes y Activos Fijos Personales", nature: "debit", isSystem: true, icon: "laptop" },
    { id: "P-1-3-04", code: "1.3.04", name: "Mobiliario y Equipamiento del Hogar", classNumber: 1, classType: "asset", groupName: "1.3 Bienes y Activos Fijos Personales", nature: "debit", isSystem: true, icon: "armchair" },

    // CLASE 2: PASIVOS
    { id: "P-2-1-01", code: "2.1.01", name: "Tarjetas de Crédito", classNumber: 2, classType: "liability", groupName: "2.1 Pasivo Circulante / Corto Plazo", nature: "credit", isSystem: true, icon: "credit-card" },
    { id: "P-2-1-02", code: "2.1.02", name: "Líneas de Crédito y Sobregiros", classNumber: 2, classType: "liability", groupName: "2.1 Pasivo Circulante / Corto Plazo", nature: "credit", isSystem: true, icon: "alert-circle" },
    { id: "P-2-1-03", code: "2.1.03", name: "Préstamos Familiares y de Terceros", classNumber: 2, classType: "liability", groupName: "2.1 Pasivo Circulante / Corto Plazo", nature: "credit", isSystem: true, icon: "users" },
    { id: "P-2-2-01", code: "2.2.01", name: "Créditos Hipotecarios", classNumber: 2, classType: "liability", groupName: "2.2 Pasivo a Largo Plazo", nature: "credit", isSystem: true, icon: "building" },
    { id: "P-2-2-02", code: "2.2.02", name: "Créditos Automotrices y de Consumo", classNumber: 2, classType: "liability", groupName: "2.2 Pasivo a Largo Plazo", nature: "credit", isSystem: true, icon: "file-text" },

    // CLASE 3: PATRIMONIO NETO
    { id: "P-3-1-01", code: "3.1.01", name: "Patrimonio Neto Inicial", classNumber: 3, classType: "equity", groupName: "3.1 Capital y Fondos Propios", nature: "credit", isSystem: true, icon: "shield" },
    { id: "P-3-2-01", code: "3.2.01", name: "Ahorros y Excedentes Acumulados", classNumber: 3, classType: "equity", groupName: "3.2 Resultados y Ahorro Histórico", nature: "credit", isSystem: true, icon: "piggy-bank" },
    { id: "P-3-2-02", code: "3.2.02", name: "Resultado Operativo del Ejercicio", classNumber: 3, classType: "equity", groupName: "3.2 Resultados y Ahorro Histórico", nature: "credit", isSystem: true, icon: "award" },

    // CLASE 4: INGRESOS
    { id: "P-4-1-01", code: "4.1.01", name: "Sueldo y Salario", classNumber: 4, classType: "income", groupName: "4.1 Ingresos Laborales y Profesionales", nature: "credit", isSystem: true, icon: "briefcase" },
    { id: "P-4-1-02", code: "4.1.02", name: "Honorarios y Trabajos Freelance", classNumber: 4, classType: "income", groupName: "4.1 Ingresos Laborales y Profesionales", nature: "credit", isSystem: true, icon: "cpu" },
    { id: "P-4-1-03", code: "4.1.03", name: "Bonos, Gratificaciones y Comisiones", classNumber: 4, classType: "income", groupName: "4.1 Ingresos Laborales y Profesionales", nature: "credit", isSystem: true, icon: "sparkles" },
    { id: "P-4-2-01", code: "4.2.01", name: "Rendimientos e Inversiones Financieras", classNumber: 4, classType: "income", groupName: "4.2 Rendimientos de Capital", nature: "credit", isSystem: true, icon: "trending-up" },
    { id: "P-4-2-02", code: "4.2.02", name: "Rentas y Alquileres Cobrados", classNumber: 4, classType: "income", groupName: "4.2 Rendimientos de Capital", nature: "credit", isSystem: true, icon: "key" },
    { id: "P-4-3-01", code: "4.3.01", name: "Otros Ingresos / Reembolsos y Devoluciones", classNumber: 4, classType: "income", groupName: "4.3 Otros Ingresos", nature: "credit", isSystem: true, icon: "plus-circle" },

    // CLASE 5: GASTOS
    { id: "P-5-1-01", code: "5.1.01", name: "Vivienda & Servicios (Alquiler, Luz, Agua, Gas)", classNumber: 5, classType: "expense", groupName: "5.1 Vivienda y Hogar", nature: "debit", isSystem: true, icon: "home" },
    { id: "P-5-2-01", code: "5.2.01", name: "Alimentación & Supermercado", classNumber: 5, classType: "expense", groupName: "5.2 Alimentación y Consumo", nature: "debit", isSystem: true, icon: "shopping-cart" },
    { id: "P-5-3-01", code: "5.3.01", name: "Transporte & Combustible", classNumber: 5, classType: "expense", groupName: "5.3 Transporte y Movilidad", nature: "debit", isSystem: true, icon: "car" },
    { id: "P-5-4-01", code: "5.4.01", name: "Salud & Bienestar (Seguro, Farmacia, Deporte)", classNumber: 5, classType: "expense", groupName: "5.4 Salud y Bienestar", nature: "debit", isSystem: true, icon: "heart-pulse" },
    { id: "P-5-5-01", code: "5.5.01", name: "Educación & Cursos", classNumber: 5, classType: "expense", groupName: "5.5 Educación y Desarrollo", nature: "debit", isSystem: true, icon: "book-open" },
    { id: "P-5-6-01", code: "5.6.01", name: "Ocio, Salidas & Restaurantes", classNumber: 5, classType: "expense", groupName: "5.6 Ocio y Estilo de Vida", nature: "debit", isSystem: true, icon: "utensils" },
    { id: "P-5-6-02", code: "5.6.02", name: "Ropa & Cuidado Personal", classNumber: 5, classType: "expense", groupName: "5.6 Ocio y Estilo de Vida", nature: "debit", isSystem: true, icon: "shirt" },
    { id: "P-5-7-01", code: "5.7.01", name: "Gastos Financieros, Comisiones e Intereses", classNumber: 5, classType: "expense", groupName: "5.7 Financieros e Imprevistos", nature: "debit", isSystem: true, icon: "credit-card" }
  ];

  function sanearCuentasPlanNominales(cuentasPlan = []) {
    if (!Array.isArray(cuentasPlan)) return [];
    return cuentasPlan.map(c => {
      if (!c) return c;
      const classNum = Number(c.classNumber);
      if (classNum === 4 || classNum === 5) {
        return {
          ...c,
          balance: 0,
          periodMovement: 0
        };
      }
      return { ...c };
    });
  }

  function obtenerCatalogoPlanCuentas(cuentasPersonalizadas = [], cuentasFinancieras = [], transacciones = []) {
    // Clonar catálogo base
    const catalogo = CATALOGO_PLAN_CUENTAS_PERSONAL_BASE.map(item => ({ ...item, balance: 0, periodMovement: 0 }));

    // Integrar y sobrescribir cuentas personalizadas del usuario (Spec 019 & Spec 046)
    if (Array.isArray(cuentasPersonalizadas)) {
      cuentasPersonalizadas.forEach(p => {
        if (!p) return;
        // Buscar coincidencia en catálogo base por ID, por código base previo o por código actual
        const targetIdx = catalogo.findIndex(c =>
          (p.id && c.id === p.id) ||
          (p.baseCode && c.code === p.baseCode) ||
          (p.code && c.code === p.code)
        );

        const classNum = Number(p.classNumber) || (targetIdx >= 0 ? catalogo[targetIdx].classNumber : 1);
        const isNominal = classNum === 4 || classNum === 5;
        const safeBalance = isNominal ? 0 : (Number(p.balance) || 0);
        const safePeriodMovement = isNominal ? 0 : (Number(p.periodMovement) || 0);

        if (targetIdx >= 0) {
          // Sobrescribir cuenta base originaria con la personalización del usuario
          catalogo[targetIdx] = {
            ...catalogo[targetIdx],
            ...p,
            id: p.id || catalogo[targetIdx].id,
            code: p.code || catalogo[targetIdx].code,
            name: p.name || catalogo[targetIdx].name,
            groupName: p.groupName || catalogo[targetIdx].groupName,
            nature: p.nature || catalogo[targetIdx].nature,
            classNumber: classNum,
            classType: p.classType || catalogo[targetIdx].classType,
            balance: safeBalance,
            periodMovement: safePeriodMovement,
            isSystem: false
          };
        } else {
          catalogo.push({
            ...p,
            classNumber: classNum,
            balance: safeBalance,
            periodMovement: safePeriodMovement
          });
        }
      });
    }

    // Integrar cuentas financieras reales vinculadas
    if (Array.isArray(cuentasFinancieras)) {
      cuentasFinancieras.forEach((acc, idx) => {
        const isCredit = acc.type === "credit_card";
        const isSavings = acc.type === "savings";
        const isWallet = acc.type === "wallet";
        const isCash = acc.type === "cash";

        const parentCode = isCredit ? "2.1.01" : isSavings ? "1.2.01" : isWallet ? "1.1.03" : isCash ? "1.1.01" : "1.1.02";
        const classNum = isCredit ? 2 : 1;
        const classType = isCredit ? "liability" : "asset";
        const groupName = isCredit ? "2.1 Pasivo Circulante / Corto Plazo" : (isSavings ? "1.2 Inversiones y Ahorro Líquido" : "1.1 Activo Circulante / Disponible");
        const balance = isCredit ? Math.abs(Number(acc.currentBalance) || 0) : (Number(acc.currentBalance) || 0);
        const customCode = acc.codigoContable ? String(acc.codigoContable).trim() : null;

        // Verificar si ya existe en catálogo
        const existingIdx = catalogo.findIndex(c =>
          c.financialAccountId === acc.id ||
          (customCode && c.code === customCode) ||
          c.name.toLowerCase() === acc.name.toLowerCase()
        );

        if (existingIdx >= 0) {
          catalogo[existingIdx].name = acc.name;
          if (customCode) catalogo[existingIdx].code = customCode;
          catalogo[existingIdx].balance = balance;
          catalogo[existingIdx].financialAccountId = acc.id;
          catalogo[existingIdx].color = acc.color || catalogo[existingIdx].color;
          catalogo[existingIdx].icon = acc.icon || catalogo[existingIdx].icon;
        } else {
          const subCode = customCode || `${parentCode}.${String(idx + 1).padStart(2, "0")}`;
          catalogo.push({
            id: `PLAN-ACC-${acc.id}`,
            code: subCode,
            name: acc.name,
            classNumber: classNum,
            classType: classType,
            groupName: groupName,
            nature: isCredit ? "credit" : "debit",
            balance: balance,
            periodMovement: 0,
            financialAccountId: acc.id,
            isSystem: false,
            color: acc.color,
            icon: acc.icon
          });
        }
      });
    }

    // Acumular movimientos de transacciones
    if (Array.isArray(transacciones)) {
      const STOP_WORDS_CAT = new Set([
        "otros", "otras", "otro", "otra", "para", "como", "todo", "toda", "todos", "todas",
        "este", "esta", "estos", "estas", "cual", "cuales", "desde", "hasta", "sobre",
        "entre", "hacia", "cada", "unos", "unas", "algun", "alguna", "algunos", "algunas",
        "personal", "generales", "general", "varios", "varias"
      ]);

      const matchCategory = (accName, catStr) => {
        const cleanA = (accName || "").toLowerCase().replace(/&/g, "y").replace(/[^a-záéíóúüñ0-9]/g, " ").replace(/\s+/g, " ").trim();
        const cleanC = (catStr || "").toLowerCase().replace(/&/g, "y").replace(/[^a-záéíóúüñ0-9]/g, " ").replace(/\s+/g, " ").trim();
        if (!cleanA || !cleanC) return false;
        if (cleanA === cleanC) return true;
        if (cleanA.length >= 6 && cleanC.length >= 6 && (cleanA.includes(cleanC) || cleanC.includes(cleanA))) return true;

        const wordsA = cleanA.split(" ").filter(w => w.length > 3 && !STOP_WORDS_CAT.has(w));
        const wordsC = cleanC.split(" ").filter(w => w.length > 3 && !STOP_WORDS_CAT.has(w));
        if (wordsA.length === 0 || wordsC.length === 0) return false;

        return wordsA.some(w => wordsC.includes(w));
      };

      transacciones.forEach(tx => {
        const amount = Number(tx.amount) || 0;
        if (amount <= 0) return;

        if (tx.type === "income") {
          const catCode = (tx.categoryCode || "").trim();
          const catName = tx.category || "";
          const isCodeExpense = catCode.startsWith("5.");
          let target = (catCode && !isCodeExpense) ? catalogo.find(c => c.classNumber === 4 && c.code === catCode) : null;
          if (!target && !isCodeExpense) {
            target = catalogo.find(c => c.classNumber === 4 && matchCategory(c.name, catName));
          }
          if (target) {
            target.periodMovement = (Number(target.periodMovement) || 0) + amount;
          } else {
            const genericIncome = catalogo.find(c => c.code === "4.3.01");
            if (genericIncome) genericIncome.periodMovement = (Number(genericIncome.periodMovement) || 0) + amount;
          }
        } else if (tx.type === "expense") {
          if (Boolean(tx.isSplit && Array.isArray(tx.splitLines))) {
            tx.splitLines.forEach(l => {
              const lineAmt = Number(l.amount) || 0;
              if (lineAmt <= 0) return;
              const lineCode = (l.categoryCode || "").trim();
              const lineCatName = l.category || "";
              const isLineIncome = lineCode.startsWith("4.");
              let target = (lineCode && !isLineIncome) ? catalogo.find(c => (c.classNumber === 5 || c.classNumber === 1) && c.code === lineCode) : null;
              if (!target && !isLineIncome) {
                target = catalogo.find(c => (c.classNumber === 5 || c.classNumber === 1) && matchCategory(c.name, lineCatName));
              }
              if (target) {
                target.periodMovement = (Number(target.periodMovement) || 0) + lineAmt;
              } else {
                const genericExpense = catalogo.find(c => c.code === "5.7.01");
                if (genericExpense) genericExpense.periodMovement = (Number(genericExpense.periodMovement) || 0) + lineAmt;
              }
            });
          } else {
            const catCode = (tx.categoryCode || "").trim();
            const catName = tx.category || "";
            const isCodeIncome = catCode.startsWith("4.");
            let target = (catCode && !isCodeIncome) ? catalogo.find(c => c.classNumber === 5 && c.code === catCode) : null;
            if (!target && !isCodeIncome) {
              target = catalogo.find(c => c.classNumber === 5 && matchCategory(c.name, catName));
            }
            if (target) {
              target.periodMovement = (Number(target.periodMovement) || 0) + amount;
            } else {
              const genericExpense = catalogo.find(c => c.code === "5.7.01");
              if (genericExpense) genericExpense.periodMovement = (Number(genericExpense.periodMovement) || 0) + amount;
            }
          }
        }
      });
    }

    // Consolidación jerárquica de cuentas padre (Spec 052)
    // Toda cuenta padre totaliza la sumatoria de los montos de sus cuentas hijas
    const obtenerPadreInmediato = (cuenta, lista) => {
      if (cuenta.parentCode) {
        const p = lista.find(c => c.code === cuenta.parentCode);
        if (p) return p;
      }
      const code = String(cuenta.code || "");
      const parts = code.split(".");
      for (let i = parts.length - 1; i >= 1; i--) {
        const cand = parts.slice(0, i).join(".");
        const p = lista.find(c => c.code === cand);
        if (p) return p;
      }
      return null;
    };

    // Ordenar de mayor profundidad a menor para consolidación bottom-up
    const cuentasOrdenadasPorProfundidad = [...catalogo].sort((a, b) => {
      const depthA = String(a.code || "").split(".").length;
      const depthB = String(b.code || "").split(".").length;
      return depthB - depthA;
    });

    cuentasOrdenadasPorProfundidad.forEach(cuenta => {
      const padre = obtenerPadreInmediato(cuenta, catalogo);
      if (padre && padre !== cuenta) {
        padre.periodMovement = (Number(padre.periodMovement) || 0) + (Number(cuenta.periodMovement) || 0);
        padre.balance = (Number(padre.balance) || 0) + (Number(cuenta.balance) || 0);
      }
    });

    // Ordenar jerárquicamente por código contable
    catalogo.sort((a, b) => String(a.code || "").localeCompare(String(b.code || ""), undefined, { numeric: true, sensitivity: 'base' }));

    return catalogo;
  }

  function calcularResumenPlanCuentas(catalogo = []) {
    if (!Array.isArray(catalogo)) {
      return { totalAssets: 0, totalLiabilities: 0, netWorth: 0, totalIncome: 0, totalExpenses: 0, netResult: 0 };
    }

    let totalAssets = 0;
    let totalLiabilities = 0;
    let totalIncome = 0;
    let totalExpenses = 0;

    const esCuentaHija = (acc) => {
      return catalogo.some(p => p !== acc && (
        (acc.parentCode && p.code === acc.parentCode) ||
        (acc.code && p.code && acc.code.startsWith(p.code + "."))
      ));
    };

    catalogo.forEach((c) => {
      // Omitir cuentas hijas en la sumatoria global porque su valor ya está consolidado en su cuenta padre (Spec 052)
      if (esCuentaHija(c)) return;

      const bal = Number(c.balance) || 0;
      const mov = Number(c.periodMovement) || 0;
      if (c.classNumber === 1) totalAssets += bal;
      else if (c.classNumber === 2) totalLiabilities += bal;
      else if (c.classNumber === 4) totalIncome += mov;
      else if (c.classNumber === 5) totalExpenses += mov;
    });

    return {
      totalAssets,
      totalLiabilities,
      netWorth: totalAssets - totalLiabilities,
      totalIncome,
      totalExpenses,
      netResult: totalIncome - totalExpenses
    };
  }

  function validarCuentaPlan(datos, catalogoExistente = [], idActual = null) {
    if (!datos || typeof datos !== "object") {
      return { valida: false, error: "Datos de cuenta contable inválidos." };
    }

    const code = (datos.code || "").trim();
    if (!code) {
      return { valida: false, error: "El código contable es obligatorio (ej. 1.1.04 o 5.2.05)." };
    }

    const name = (datos.name || "").trim();
    if (!name) {
      return { valida: false, error: "El nombre de la cuenta contable es obligatorio." };
    }

    const classNum = Number(datos.classNumber);
    if (![1, 2, 3, 4, 5].includes(classNum)) {
      return { valida: false, error: "La clase contable debe ser un número del 1 al 5." };
    }

    // Validación jerárquica de Subcuenta (Spec 013 / RF-4)
    if (datos.parentCode && typeof datos.parentCode === "string" && datos.parentCode.trim()) {
      const parentCode = datos.parentCode.trim();
      const prefix = `${parentCode}.`;
      if (!code.startsWith(prefix) || code === prefix) {
        return {
          valida: false,
          error: `El código de la subcuenta debe comenzar con el prefijo de la cuenta padre "${parentCode}." (ej. ${parentCode}.01).`
        };
      }
    }

    if (Array.isArray(catalogoExistente)) {
      const codeLower = code.toLowerCase();
      const nameLower = name.toLowerCase();

      const dupCode = catalogoExistente.some(c => (idActual ? c.id !== idActual : true) && (c.code || "").toLowerCase() === codeLower);
      if (dupCode) {
        return { valida: false, error: `Ya existe una cuenta con el código "${code}".` };
      }

      const dupName = catalogoExistente.some(c => (idActual ? c.id !== idActual : true) && (c.name || "").toLowerCase() === nameLower && c.classNumber === classNum);
      if (dupName) {
        return { valida: false, error: `Ya existe una cuenta con el nombre "${name}" en esta clase contable.` };
      }
    }

    return { valida: true };
  }

  /**
   * Genera y sugiere el siguiente código numérico correlativo disponible para una subcuenta
   * @param {string} parentCode Código de la cuenta base padre (ej. "5.1.01")
   * @param {Array} catalogoExistente 
   * @returns {string} Código sugerido (ej. "5.1.01.01")
   */
  function generarSiguienteCodigoSubcuenta(parentCode = "", catalogoExistente = []) {
    if (!parentCode || typeof parentCode !== "string") return "";
    const pCode = parentCode.trim();
    const prefix = `${pCode}.`;
    const catalogo = Array.isArray(catalogoExistente) && catalogoExistente.length > 0
      ? catalogoExistente
      : CATALOGO_PLAN_CUENTAS_PERSONAL_BASE;

    let maxCorrelativo = 0;
    catalogo.forEach(item => {
      const c = String(item.code || "").trim();
      if (c.startsWith(prefix) || (item.parentCode && String(item.parentCode).trim() === pCode)) {
        const suffix = c.slice(prefix.length);
        const num = parseInt(suffix, 10);
        if (!isNaN(num) && num > maxCorrelativo) {
          maxCorrelativo = num;
        }
      }
    });

    const nextNum = maxCorrelativo + 1;
    return `${prefix}${String(nextNum).padStart(2, "0")}`;
  }

  function puedeEliminarCuentaPlan(cuenta) {
    if (!cuenta || typeof cuenta !== "object") {
      return { puede: false, motivo: "Cuenta no especificada." };
    }
    if (cuenta.isSystem) {
      return { puede: false, motivo: "Es una cuenta base del sistema y no puede eliminarse." };
    }
    if (cuenta.financialAccountId) {
      return { puede: false, motivo: "Esta cuenta está enlazada a una cuenta financiera activa." };
    }
    if ((Number(cuenta.balance) || 0) !== 0) {
      return { puede: false, motivo: "La cuenta posee saldo contable pendiente." };
    }
    if ((Number(cuenta.periodMovement) || 0) > 0) {
      return { puede: false, motivo: "La cuenta posee movimientos acumulados en el período." };
    }
    return { puede: true };
  }

  // ========================================================
  // ENLACE DE CATEGORÍAS CON EL PLAN DE CUENTAS (SPEC 012)
  // ========================================================

  /**
   * Obtiene las categorías disponibles a partir del catálogo del Plan de Cuentas Contable
   * @param {Array} catalogoPlan 
   * @param {string} tipo "expense" | "income" | "split" | "all"
   * @returns {Array<{ id, code, name, label, classNumber, classType, groupName, icon }>}
   */
  function obtenerCategoriasDesdePlan(catalogoPlan = [], tipo = "all") {
    const catalogo = (Array.isArray(catalogoPlan) && catalogoPlan.length > 0)
      ? catalogoPlan
      : CATALOGO_PLAN_CUENTAS_PERSONAL_BASE;

    const tipoNorm = String(tipo || "all").toLowerCase().trim();

    const filtradas = catalogo.filter((cuenta) => {
      const clsNum = Number(cuenta.classNumber) || 0;
      const code = String(cuenta.code || "");

      if (tipoNorm === "expense") {
        return clsNum === 5 || cuenta.classType === "expense";
      }

      if (tipoNorm === "income") {
        return clsNum === 4 || cuenta.classType === "income";
      }

      if (tipoNorm === "split") {
        // En un split se pueden asignar líneas a Gastos (Clase 5)
        // o a Bienes / Activos fijos personales adquiridos (Clase 1.3: Mobiliario, Tecnología, Inmuebles, Vehículos)
        if (clsNum === 5 || cuenta.classType === "expense") return true;
        if (clsNum === 1 && code.startsWith("1.3")) return true;
        return false;
      }

      // "all" o cualquier otro: incluir todas las cuentas de resultados (4 y 5) y activos amortizables/bienes (1.3)
      return clsNum === 5 || clsNum === 4 || (clsNum === 1 && code.startsWith("1.3"));
    });

    // Ordenar por código contable
    const ordenadas = [...filtradas].sort((a, b) => String(a.code || "").localeCompare(String(b.code || "")));

    return ordenadas.map((c) => ({
      id: c.id,
      code: c.code,
      name: c.name,
      label: `${c.code} · ${c.name}`,
      parentCode: c.parentCode || null,
      isSubaccount: Boolean(c.isSubaccount || c.parentCode || (c.code && String(c.code).split(".").length > 3)),
      isSystem: Boolean(c.isSystem),
      classNumber: c.classNumber,
      classType: c.classType,
      groupName: c.groupName,
      icon: c.icon || "tag"
    }));
  }

  /**
   * Resuelve y valida una categoría contra el catálogo del Plan de Cuentas Contable
   * @param {string} valor Código (ej: "5.1.01"), nombre (ej: "Alimentación") o label combinado
   * @param {Array} catalogoPlan 
   * @returns {Object|null} { code, name, label, classNumber, classType }
   */
  function resolverCategoriaPlan(valor = "", catalogoPlan = []) {
    if (!valor || typeof valor !== "string" || !valor.trim()) {
      return null;
    }

    const catalogo = (Array.isArray(catalogoPlan) && catalogoPlan.length > 0)
      ? catalogoPlan
      : CATALOGO_PLAN_CUENTAS_PERSONAL_BASE;

    const texto = valor.trim().toLowerCase();

    // 1. Coincidencia exacta por código
    const porCodigo = catalogo.find(c => String(c.code || "").trim().toLowerCase() === texto);
    if (porCodigo) {
      return {
        code: porCodigo.code,
        name: porCodigo.name,
        label: `${porCodigo.code} · ${porCodigo.name}`,
        classNumber: porCodigo.classNumber,
        classType: porCodigo.classType
      };
    }

    // Normalizador de texto para comparar nombres flexibles
    const normalizar = (str) =>
      String(str || "")
        .toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/&/g, "y")
        .replace(/[^a-z0-9]/g, "");

    const normBuscado = normalizar(texto);

    // 2. Coincidencia por nombre normalizado
    const porNombre = catalogo.find(c => {
      const normItem = normalizar(c.name);
      return normItem === normBuscado;
    });
    if (porNombre) {
      return {
        code: porNombre.code,
        name: porNombre.name,
        label: `${porNombre.code} · ${porNombre.name}`,
        classNumber: porNombre.classNumber,
        classType: porNombre.classType
      };
    }

    // 3. Coincidencia si el texto contiene el código contable (ej: "5.1.01 · Vivienda")
    const porContenidoCodigo = catalogo.find(c => {
      const code = String(c.code || "").trim().toLowerCase();
      return code && texto.includes(code);
    });
    if (porContenidoCodigo) {
      return {
        code: porContenidoCodigo.code,
        name: porContenidoCodigo.name,
        label: `${porContenidoCodigo.code} · ${porContenidoCodigo.name}`,
        classNumber: porContenidoCodigo.classNumber,
        classType: porContenidoCodigo.classType
      };
    }

    // 4. Coincidencia parcial si el nombre de la cuenta contiene el texto buscado
    const porParcial = catalogo.find(c => {
      const normItem = normalizar(c.name);
      return normItem.includes(normBuscado) || normBuscado.includes(normItem);
    });
    if (porParcial) {
      return {
        code: porParcial.code,
        name: porParcial.name,
        label: `${porParcial.code} · ${porParcial.name}`,
        classNumber: porParcial.classNumber,
        classType: porParcial.classType
      };
    }

    return null;
  }

  /**
   * Fusiona bidireccionalmente el estado contable local con el estado remoto de Firestore (Spec 015 / RF-1)
   * @param {Object} localState Estado local { accounts, transactions, budgets, goals, planAccounts }
   * @param {Object} remoteState Estado remoto de la nube { accounts, transactions, budgets, goals, planAccounts }
   * @returns {Object} { mergedState, hasChangesFromRemote, newTransactionsFromRemote }
   */
  function fusionarEstadoContable(localState, remoteState) {
    const local = localState && typeof localState === "object" ? localState : {};
    const remote = remoteState && typeof remoteState === "object" ? remoteState : {};

    const localTxs = Array.isArray(local.transactions) ? local.transactions : [];
    const remoteTxs = Array.isArray(remote.transactions) ? remote.transactions : [];

    const localAccs = Array.isArray(local.accounts) ? local.accounts : [];
    const remoteAccs = Array.isArray(remote.accounts) ? remote.accounts : [];

    const localBudgets = Array.isArray(local.budgets) ? local.budgets : [];
    const remoteBudgets = Array.isArray(remote.budgets) ? remote.budgets : [];

    const localGoals = Array.isArray(local.goals) ? local.goals : [];
    const remoteGoals = Array.isArray(remote.goals) ? remote.goals : [];

    const localPlan = Array.isArray(local.planAccounts) ? local.planAccounts : [];
    const remotePlan = Array.isArray(remote.planAccounts) ? remote.planAccounts : [];

    // Listas de eliminados (Tombstones - Spec 016 & Spec 058)
    const localDeletedPlan = Array.isArray(local.deletedPlanAccounts) ? local.deletedPlanAccounts : [];
    const remoteDeletedPlan = Array.isArray(remote.deletedPlanAccounts) ? remote.deletedPlanAccounts : [];
    const localDeletedPlanSet = new Set(localDeletedPlan);
    const remoteDeletedPlanSet = new Set(remoteDeletedPlan);
    const deletedPlanSet = new Set([...localDeletedPlan, ...remoteDeletedPlan]);

    const localDeletedBudgets = Array.isArray(local.deletedBudgets) ? local.deletedBudgets : [];
    const remoteDeletedBudgets = Array.isArray(remote.deletedBudgets) ? remote.deletedBudgets : [];
    const deletedBudgetsSet = new Set([...localDeletedBudgets, ...remoteDeletedBudgets]);

    const localDeletedGoals = Array.isArray(local.deletedGoals) ? local.deletedGoals : [];
    const remoteDeletedGoals = Array.isArray(remote.deletedGoals) ? remote.deletedGoals : [];
    const deletedGoalsSet = new Set([...localDeletedGoals, ...remoteDeletedGoals]);

    const localDeletedAccounts = Array.isArray(local.deletedAccounts) ? local.deletedAccounts : [];
    const remoteDeletedAccounts = Array.isArray(remote.deletedAccounts) ? remote.deletedAccounts : [];
    const deletedAccountsSet = new Set([...localDeletedAccounts, ...remoteDeletedAccounts]);

    const localDeletedTxs = Array.isArray(local.deletedTransactions) ? local.deletedTransactions : [];
    const remoteDeletedTxs = Array.isArray(remote.deletedTransactions) ? remote.deletedTransactions : [];
    const deletedTxsSet = new Set([...localDeletedTxs, ...remoteDeletedTxs]);

    const localSuppliers = Array.isArray(local.suppliers) ? local.suppliers : [];
    const remoteSuppliers = Array.isArray(remote.suppliers) ? remote.suppliers : [];
    const localDeletedSuppliers = Array.isArray(local.deletedSuppliers) ? local.deletedSuppliers : [];
    const remoteDeletedSuppliers = Array.isArray(remote.deletedSuppliers) ? remote.deletedSuppliers : [];
    const deletedSuppliersSet = new Set([...localDeletedSuppliers, ...remoteDeletedSuppliers]);

    // 1. Fusionar transacciones sin duplicados por ID (excluyendo lápidas de eliminación - Spec 025 y resolución temporal - Spec 035)
    const txMap = new Map();
    let newTxsFromRemote = 0;
    let hasTransactionsUpdated = false;
    const localTxIdSet = new Set(localTxs.map(t => t.id));

    localTxs.forEach(t => {
      if (t && t.id && !deletedTxsSet.has(t.id)) txMap.set(t.id, { ...t });
    });

    remoteTxs.forEach(t => {
      if (!t || !t.id || deletedTxsSet.has(t.id)) return;
      if (!txMap.has(t.id)) {
        txMap.set(t.id, { ...t });
        if (!localTxIdSet.has(t.id)) {
          newTxsFromRemote++;
        }
      } else {
        const existing = txMap.get(t.id);
        const localTime = existing.updatedAt ? new Date(existing.updatedAt).getTime() : 0;
        const remoteTime = t.updatedAt ? new Date(t.updatedAt).getTime() : 0;
        if (remoteTime > localTime) {
          txMap.set(t.id, { ...existing, ...t });
          hasTransactionsUpdated = true;
        } else {
          txMap.set(t.id, { ...t, ...existing });
        }
      }
    });

    const mergedTransactions = ordenarTransaccionesPorFecha(Array.from(txMap.values()), "desc");

    // 2. Fusionar cuentas sin duplicados por ID con resolución temporal LWW (Spec 035 & Spec 037)
    let hasAccountsUpdated = false;
    const accMap = new Map();
    localAccs.forEach(a => {
      if (a && a.id && !deletedAccountsSet.has(a.id)) accMap.set(a.id, { ...a });
    });

    const localWsTime = local.updatedAt ? new Date(local.updatedAt).getTime() : 0;
    const remoteWsTime = remote.updatedAt ? new Date(remote.updatedAt).getTime() : 0;

    remoteAccs.forEach(a => {
      if (!a || !a.id || deletedAccountsSet.has(a.id)) return;
      if (!accMap.has(a.id)) {
        accMap.set(a.id, { ...a });
      } else {
        const existing = accMap.get(a.id);
        const localTime = existing.updatedAt ? new Date(existing.updatedAt).getTime() : 0;
        const remoteTime = a.updatedAt ? new Date(a.updatedAt).getTime() : 0;

        let resolved;
        if (remoteTime > localTime) {
          // Solo si la cuenta remota tiene timestamp individual legítimamente más reciente
          resolved = { ...existing, ...a };
          hasAccountsUpdated = true;
        } else if (localTime > remoteTime) {
          // Versión local es legítimamente más reciente
          resolved = { ...a, ...existing };
        } else {
          // localTime === remoteTime (ambos iguales o ausentes sin timestamp individual)
          const localInitial = Number(existing.initialBalance || 0);
          const remoteInitial = Number(a.initialBalance || 0);

          if (localInitial === 0 && remoteInitial !== 0) {
            // El dispositivo local (ej. móvil recién sincronizado) tiene saldo inicial 0, 
            // mientras que el remoto (ej. PC) tiene saldo configurado: adopta el saldo remoto
            resolved = { ...existing, ...a };
            hasAccountsUpdated = true;
          } else if (remoteWsTime > localWsTime && localInitial !== remoteInitial) {
            // El workspace remoto fue guardado después que el local y los saldos difieren
            resolved = { ...existing, ...a };
            hasAccountsUpdated = true;
          } else {
            // Ante cualquier otra situación, prevalece la versión local
            resolved = { ...a, ...existing };
          }
        }
        // Proteger cutoffDay ante clientes antiguos sin la propiedad (Spec 077)
        const resolvedCut = parseInt(resolved.cutoffDay, 10);
        if (resolved.type === "credit_card" && !(Number.isInteger(resolvedCut) && resolvedCut >= 1 && resolvedCut <= 31)) {
          const fallbackCut = [existing.cutoffDay, a.cutoffDay]
            .map(v => parseInt(v, 10))
            .find(n => Number.isInteger(n) && n >= 1 && n <= 31);
          if (fallbackCut && (resolved.cutoffDay === undefined || (existing.cutoffDay === undefined || a.cutoffDay === undefined))) {
            resolved.cutoffDay = fallbackCut;
          }
        }
        accMap.set(a.id, resolved);
      }
    });

    // Aplicar configuración por defecto de corte si aplica y recalcular balance histórico exacto (Spec 025, Spec 035 & Spec 077)
    const syncedAccBase = aplicarCortePorDefectoTarjetas(Array.from(accMap.values())).accounts;
    const mergedAccounts = ajustarSaldosTarjetasDesdeHistorico(syncedAccBase, mergedTransactions).accounts;

    // 3. Fusionar presupuestos con resolución temporal LWW (Spec 035)
    let hasBudgetsUpdated = false;
    const budgetMap = new Map();
    localBudgets.forEach(b => {
      if (b && b.id && !deletedBudgetsSet.has(b.id)) budgetMap.set(b.id, { ...b });
    });
    remoteBudgets.forEach(b => {
      if (!b || !b.id || deletedBudgetsSet.has(b.id)) return;
      if (!budgetMap.has(b.id)) {
        budgetMap.set(b.id, { ...b });
      } else {
        const existing = budgetMap.get(b.id);
        const localTime = existing.updatedAt ? new Date(existing.updatedAt).getTime() : 0;
        const remoteTime = b.updatedAt ? new Date(b.updatedAt).getTime() : 0;
        if (remoteTime > localTime) {
          budgetMap.set(b.id, { ...existing, ...b });
          hasBudgetsUpdated = true;
        } else {
          budgetMap.set(b.id, { ...b, ...existing });
        }
      }
    });
    const mergedBudgets = Array.from(budgetMap.values());

    // 4. Fusionar metas de ahorro con resolución temporal LWW (Spec 035)
    let hasGoalsUpdated = false;
    const goalMap = new Map();
    localGoals.forEach(g => {
      if (g && g.id && !deletedGoalsSet.has(g.id)) goalMap.set(g.id, { ...g });
    });
    remoteGoals.forEach(g => {
      if (!g || !g.id || deletedGoalsSet.has(g.id)) return;
      if (!goalMap.has(g.id)) {
        goalMap.set(g.id, { ...g });
      } else {
        const existing = goalMap.get(g.id);
        const localTime = existing.updatedAt ? new Date(existing.updatedAt).getTime() : 0;
        const remoteTime = g.updatedAt ? new Date(g.updatedAt).getTime() : 0;
        if (remoteTime > localTime) {
          goalMap.set(g.id, { ...existing, ...g });
          hasGoalsUpdated = true;
        } else {
          const currentAmount = Math.max(Number(existing.currentAmount || 0), Number(g.currentAmount || 0));
          goalMap.set(g.id, { ...g, ...existing, currentAmount });
        }
      }
    });
    const mergedGoals = Array.from(goalMap.values());

    // 5. Fusionar plan de cuentas personalizado con resolución LWW y saneamiento de lápidas obsoletas de código (Spec 051 & Spec 058)
    let hasPlanAccountsUpdated = false;
    const planMap = new Map();

    const resolverVigenciaCuentaPlan = (p, ownDeletedSet, otherDeletedSet, otherWsTime) => {
      if (!p || (!p.id && !p.code)) return { activa: false, purgarCodigo: false };
      if ((p.id && ownDeletedSet.has(p.id)) || (p.code && ownDeletedSet.has(p.code))) {
        return { activa: false, purgarCodigo: false };
      }
      // Si el otro dispositivo eliminó esta instancia exacta por su ID único, respetar la eliminación
      if (p.id && otherDeletedSet.has(p.id)) {
        return { activa: false, purgarCodigo: false };
      }
      // Si el otro dispositivo solo tiene una lápida heredada por código contable (NO por este ID único):
      // una cuenta recién creada (con createdAt) o editada posteriormente al workspace remoto supera y purga la lápida obsoleta
      if (p.code && otherDeletedSet.has(p.code)) {
        const updatedTime = p.updatedAt ? new Date(p.updatedAt).getTime() : 0;
        const createdTime = p.createdAt ? new Date(p.createdAt).getTime() : 0;
        const pTime = Math.max(isNaN(updatedTime) ? 0 : updatedTime, isNaN(createdTime) ? 0 : createdTime);
        const superaPorTimestamp = otherWsTime > 0 && pTime > otherWsTime;
        const esNuevaCuentaConIdPropio = Boolean(p.createdAt);
        if (esNuevaCuentaConIdPropio || superaPorTimestamp) {
          return { activa: true, purgarCodigo: true };
        }
        return { activa: false, purgarCodigo: false };
      }
      return { activa: true, purgarCodigo: false };
    };

    localPlan.forEach(p => {
      const estado = resolverVigenciaCuentaPlan(p, localDeletedPlanSet, remoteDeletedPlanSet, remoteWsTime);
      if (estado.activa) {
        const key = p.code || p.id;
        planMap.set(key, { ...p });
        if (estado.purgarCodigo && p.code) {
          deletedPlanSet.delete(p.code);
        }
      }
    });

    remotePlan.forEach(p => {
      const estado = resolverVigenciaCuentaPlan(p, remoteDeletedPlanSet, localDeletedPlanSet, localWsTime);
      if (!estado.activa) return;
      if (estado.purgarCodigo && p.code) {
        deletedPlanSet.delete(p.code);
      }
      const key = p.code || p.id;
      if (!planMap.has(key)) {
        planMap.set(key, { ...p });
        hasPlanAccountsUpdated = true;
      } else {
        const existing = planMap.get(key);
        const localTime = existing.updatedAt ? new Date(existing.updatedAt).getTime() : 0;
        const remoteTime = p.updatedAt ? new Date(p.updatedAt).getTime() : 0;
        if (remoteTime > localTime) {
          planMap.set(key, { ...existing, ...p });
          hasPlanAccountsUpdated = true;
        } else {
          planMap.set(key, { ...p, ...existing });
        }
      }
    });
    const mergedPlanAccounts = sanearCuentasPlanNominales(Array.from(planMap.values()));

    // 6. Fusionar tabla de monedas con LWW y detección de cambios (Spec 018, Spec 036 & Spec 042)
    let hasCurrenciesUpdated = false;
    const localCurrencies = Array.isArray(local.currencies) ? local.currencies : [];
    const remoteCurrencies = Array.isArray(remote.currencies) ? remote.currencies : [];

    const currencyMap = new Map();
    if (localCurrencies.length === 0 && remoteCurrencies.length === 0) {
      CURRENCIES_BASE.forEach(c => currencyMap.set(c.code.toUpperCase(), { ...c }));
    } else {
      localCurrencies.forEach(c => {
        if (c && c.code) {
          currencyMap.set(c.code.toUpperCase(), { ...c });
        }
      });

      remoteCurrencies.forEach(rc => {
        if (!rc || !rc.code) return;
        const key = rc.code.toUpperCase();
        if (!currencyMap.has(key)) {
          currencyMap.set(key, { ...rc });
          hasCurrenciesUpdated = true;
        } else {
          const lc = currencyMap.get(key);
          const localTime = lc.updatedAt ? new Date(lc.updatedAt).getTime() : 0;
          const remoteTime = rc.updatedAt ? new Date(rc.updatedAt).getTime() : 0;
          const localRate = Number(lc.rateToCLP) || 0;
          const remoteRate = Number(rc.rateToCLP) || 0;

          // Criterio de resolución Last-Write-Wins (LWW) y rescate de tasas válidas:
          // 1. Si remoteTime > localTime -> gana remota
          // 2. Si timestamps empatan o no existen, pero la remota tiene una tasa positiva configurada (> 1e-6) y la local tiene 0 o demo (<= 1e-6) -> gana remota
          const remoteWins = remoteTime > localTime ||
            (remoteTime === localTime && (localRate <= 1e-6 && remoteRate > 1e-6));

          const localWins = localTime > remoteTime ||
            (localTime === remoteTime && (remoteRate <= 1e-6 && localRate > 1e-6));

          if (remoteWins) {
            if (localRate !== remoteRate || lc.name !== rc.name || lc.symbol !== rc.symbol || Boolean(lc.isBase) !== Boolean(rc.isBase)) {
              hasCurrenciesUpdated = true;
            }
            currencyMap.set(key, { ...lc, ...rc });
          } else if (localWins) {
            currencyMap.set(key, { ...rc, ...lc });
          } else {
            const bestRate = localRate > 0 ? localRate : (remoteRate > 0 ? remoteRate : 1.0);
            currencyMap.set(key, { ...rc, ...lc, rateToCLP: bestRate });
          }
        }
      });

      // Garantizar exactamente una moneda base activa (Spec 062)
      const allMerged = Array.from(currencyMap.values());
      const baseCandidates = allMerged.filter(c => c && c.isBase === true);
      if (baseCandidates.length === 0) {
        if (!currencyMap.has("CLP")) {
          currencyMap.set("CLP", { code: "CLP", name: "Peso Chileno", symbol: "$", rateToCLP: 1.0, isBase: true });
        } else {
          const clpItem = currencyMap.get("CLP");
          currencyMap.set("CLP", { ...clpItem, isBase: true, rateToCLP: 1.0 });
        }
      } else if (baseCandidates.length > 1) {
        // Si hay más de una moneda marcada como base, prevalece la actualizada más recientemente
        baseCandidates.sort((a, b) => {
          const ta = a.updatedAt ? new Date(a.updatedAt).getTime() : 0;
          const tb = b.updatedAt ? new Date(b.updatedAt).getTime() : 0;
          return tb - ta;
        });
        const winnerCode = String(baseCandidates[0].code).toUpperCase();
        currencyMap.forEach((val, k) => {
          currencyMap.set(k, {
            ...val,
            isBase: k === winnerCode,
            rateToCLP: k === winnerCode ? 1.0 : val.rateToCLP
          });
        });
      }
    }
    const mergedCurrencies = Array.from(currencyMap.values());

    // 7. Fusionar archivo de proveedores con resolución temporal LWW y deduplicación canónica (Spec 039 & Spec 041)
    let hasSuppliersUpdated = false;
    const supById = new Map();
    const supByCanon = new Map();

    localSuppliers.forEach(s => {
      if (s && s.id && !deletedSuppliersSet.has(s.id)) {
        supById.set(s.id, { ...s });
        const cKey = canonicalizarNombreProveedor(s.name);
        if (cKey) supByCanon.set(cKey, s.id);
      }
    });

    remoteSuppliers.forEach(s => {
      if (!s || !s.id || deletedSuppliersSet.has(s.id)) return;
      const cKey = canonicalizarNombreProveedor(s.name);
      const existingId = supById.has(s.id) ? s.id : (cKey && supByCanon.has(cKey) ? supByCanon.get(cKey) : null);

      if (!existingId) {
        supById.set(s.id, { ...s });
        if (cKey) supByCanon.set(cKey, s.id);
      } else {
        const existing = supById.get(existingId);
        const localTime = existing.updatedAt ? new Date(existing.updatedAt).getTime() : 0;
        const remoteTime = s.updatedAt ? new Date(s.updatedAt).getTime() : 0;
        const bestName = (s.name && (s.name.length > existing.name.length || /[\u00C0-\u017F]/.test(s.name)))
          ? s.name
          : existing.name;

        if (remoteTime > localTime) {
          // Remoto es más reciente -> prevalece su cuenta contable fijada (Spec 078)
          const remoteHasCat = Boolean(s.category || s.categoryCode);
          supById.set(existingId, {
            ...existing,
            ...s,
            id: existingId,
            name: bestName,
            category: remoteHasCat ? (s.category || "") : (existing.category || ""),
            categoryCode: remoteHasCat ? (s.categoryCode || "") : (existing.categoryCode || ""),
            paymentMethod: s.paymentMethod || existing.paymentMethod || "",
            notes: s.notes || existing.notes || ""
          });
          hasSuppliersUpdated = true;
        } else {
          // Local es más reciente o igual -> prevalece la cuenta contable fijada local (Spec 078)
          const localHasCat = Boolean(existing.category || existing.categoryCode);
          supById.set(existingId, {
            ...s,
            ...existing,
            id: existingId,
            name: bestName,
            category: localHasCat ? (existing.category || "") : (s.category || ""),
            categoryCode: localHasCat ? (existing.categoryCode || "") : (s.categoryCode || ""),
            paymentMethod: existing.paymentMethod || s.paymentMethod || "",
            notes: existing.notes || s.notes || ""
          });
        }
      }
    });

    const mergedSuppliers = deduplicarProveedores(Array.from(supById.values()));

    // Fusión determinista de licencia personal (Spec 067): nunca pisa una licencia vigente con null;
    // prioriza licencia perpetua (-1) y luego mayor fecha de expiración.
    const normalizeLic = (lic) => (lic && typeof lic === "object" && typeof lic.token === "string" && lic.token.trim() ? lic : null);
    const localLic = normalizeLic(local.licenseData);
    const remoteLic = normalizeLic(remote.licenseData);
    let mergedLicenseData = null;
    let hasLicenseUpdatedFromRemote = false;

    if (localLic && !remoteLic) {
      mergedLicenseData = localLic;
    } else if (!localLic && remoteLic) {
      mergedLicenseData = remoteLic;
      hasLicenseUpdatedFromRemote = true;
    } else if (localLic && remoteLic) {
      const getExpScore = (lic) => {
        const p = lic.payload || {};
        const expNum = p.exp !== undefined && p.exp !== null ? Number(p.exp) : 0;
        if (p.isPerpetual || expNum === -1) return Number.MAX_SAFE_INTEGER;
        return Number.isFinite(expNum) ? expNum : 0;
      };
      const localScore = getExpScore(localLic);
      const remoteScore = getExpScore(remoteLic);
      if (remoteScore > localScore) {
        mergedLicenseData = remoteLic;
        hasLicenseUpdatedFromRemote = remoteLic.token !== localLic.token;
      } else if (localScore > remoteScore) {
        mergedLicenseData = localLic;
      } else {
        const localTs = localLic.updatedAt ? new Date(localLic.updatedAt).getTime() : 0;
        const remoteTs = remoteLic.updatedAt ? new Date(remoteLic.updatedAt).getTime() : 0;
        if (remoteTs > localTs && remoteLic.token !== localLic.token) {
          mergedLicenseData = remoteLic;
          hasLicenseUpdatedFromRemote = true;
        } else {
          mergedLicenseData = localLic;
        }
      }
    }

    const hasNewAccounts = mergedAccounts.length > localAccs.length;
    const hasNewBudgets = mergedBudgets.length > localBudgets.length;
    const hasNewGoals = mergedGoals.length > localGoals.length;
    const hasNewPlan = mergedPlanAccounts.length > localPlan.length;
    const hasNewSuppliers = mergedSuppliers.length > localSuppliers.length;
    const hasChangesFromRemote = Boolean(
      newTxsFromRemote > 0 ||
      hasNewAccounts ||
      hasAccountsUpdated ||
      hasTransactionsUpdated ||
      hasNewBudgets ||
      hasBudgetsUpdated ||
      hasNewGoals ||
      hasGoalsUpdated ||
      hasNewPlan ||
      hasPlanAccountsUpdated ||
      hasCurrenciesUpdated ||
      hasNewSuppliers ||
      hasSuppliersUpdated ||
      hasLicenseUpdatedFromRemote
    );

    const mergedStateObj = {
      accounts: mergedAccounts,
      transactions: mergedTransactions,
      budgets: mergedBudgets,
      goals: mergedGoals,
      planAccounts: mergedPlanAccounts,
      currencies: mergedCurrencies,
      suppliers: mergedSuppliers,
      deletedAccounts: Array.from(deletedAccountsSet),
      deletedTransactions: Array.from(deletedTxsSet),
      deletedPlanAccounts: Array.from(deletedPlanSet),
      deletedBudgets: Array.from(deletedBudgetsSet),
      deletedGoals: Array.from(deletedGoalsSet),
      deletedSuppliers: Array.from(deletedSuppliersSet)
    };
    if (mergedLicenseData) {
      mergedStateObj.licenseData = mergedLicenseData;
    }

    return {
      mergedState: mergedStateObj,
      hasChangesFromRemote,
      newTransactionsFromRemote: newTxsFromRemote,
      hasPlanAccountsUpdated
    };
  }

  /**
   * Sanea y comprime el payload del workspace para no exceder la cuota estricta de 1MB de Cloud Firestore (Spec 041)
   * Si el JSON excede el umbral seguro de bytes, recorta gradualmente los PDFs embebidos (invoicePdf)
   * de las transacciones más antiguas, preservando intactos sus metadatos contables (invoiceName, proveedor, fecha, montos).
   * @param {Object} workspaceData
   * @param {number} [maxBytes=700000] Umbral de bytes de seguridad (< 1,048,576 bytes con overhead de Firestore)
   * @returns {Object} Copia saneada del workspace
   */
  function sanearWorkspaceParaNube(workspaceData = {}, maxBytes = 700000) {
    if (!workspaceData || typeof workspaceData !== "object") return workspaceData;

    const txs = Array.isArray(workspaceData.transactions)
      ? workspaceData.transactions.map(t => ({ ...t }))
      : [];

    const copy = {
      ...workspaceData,
      transactions: txs
    };

    let currentLength = JSON.stringify(copy).length;
    if (currentLength <= maxBytes) {
      return copy;
    }

    // Purgar PDFs de las transacciones más antiguas hacia las más recientes hasta entrar en el límite
    for (let i = copy.transactions.length - 1; i >= 0; i--) {
      if (currentLength <= maxBytes) break;
      const tx = copy.transactions[i];
      if (tx.invoicePdf && typeof tx.invoicePdf === "string" && tx.invoicePdf.length > 500) {
        tx.invoicePdf = null;
        currentLength = JSON.stringify(copy).length;
      }
    }

    return copy;
  }

  // ========================================================
  // MÓDULO DE REPORTES CONTABLES Y FINANCIEROS (SPEC 020)
  // ========================================================

  /**
   * Genera el Balance General Clasificado según normativa contable chilena (IFRS Pymes)
   * Clasifica en Activo Circulante, Activo Fijo, Pasivo Circulante, Pasivo Largo Plazo y Patrimonio Neto,
   * garantizando cuadratura estricta: Total Activos === Total Pasivos + Total Patrimonio
   * 
   * @param {Array} accounts Lista de cuentas financieras (bancos, billeteras, tarjetas)
   * @param {Array} planCatalog Catálogo de cuentas del plan contable
   * @param {Array} transactions Lista de transacciones para calcular el resultado del período
   * @param {Object} options Opciones { currencies, startDate, endDate, cutoffDate }
   * @returns {Object} Balance General estructurado y cuadrado
   */
  function generarBalanceGeneral(accounts = [], planCatalog = [], transactions = [], options = {}) {
    const accList = Array.isArray(accounts) ? accounts : [];
    const catalog = Array.isArray(planCatalog) ? planCatalog : [];
    const txList = Array.isArray(transactions) ? transactions : [];

    const currList = Array.isArray(options.currencies) && options.currencies.length > 0
      ? options.currencies
      : CURRENCIES_BASE;

    const baseCode = (options.baseCurrency && String(options.baseCurrency).trim().toUpperCase())
      || obtenerMonedaBase(currList).code;

    const getRate = (currCode) => {
      const upper = (currCode || baseCode).toUpperCase();
      if (upper === baseCode) return 1.0;
      const found = currList.find(c => (c.code || "").toUpperCase() === upper);
      return found ? Number(found.rateToCLP || 1.0) : 1.0;
    };

    const notasCambiarias = [];
    const usedCurrencies = new Set();

    // 1. Clasificación de Activos y Pasivos Circulantes desde las Cuentas Financieras
    const cuentasActivoCirculante = [];
    const cuentasPasivoCirculante = [];
    let totalActivoCirculante = 0;
    let totalPasivoCirculante = 0;

    accList.forEach(acc => {
      if (acc.isExcludedFromTotal) return;
      const balOriginal = Number(acc.currentBalance) || 0;
      const curr = (acc.currency || baseCode).toUpperCase();
      const rate = getRate(curr);
      const balCLP = balOriginal * rate;

      if (curr !== baseCode && !usedCurrencies.has(curr)) {
        usedCurrencies.add(curr);
        notasCambiarias.push({
          currency: curr,
          rateToCLP: rate,
          message: `1 ${curr} = ${rate.toLocaleString("es-ES", { minimumFractionDigits: 2, maximumFractionDigits: 4 })} ${baseCode}`
        });
      }

      if (acc.type === "credit_card" || balCLP < 0) {
        // Deuda de tarjeta o sobregiro bancario -> Pasivo Circulante
        const deudaCLP = Math.abs(balCLP);
        cuentasPasivoCirculante.push({
          id: acc.id,
          name: acc.name,
          type: acc.type,
          currency: curr,
          originalBalance: balOriginal,
          balanceCLP: deudaCLP,
          code: "2.1.01"
        });
        totalPasivoCirculante += deudaCLP;
      } else {
        // Saldo positivo en banco, efectivo, billetera o ahorro -> Activo Circulante
        cuentasActivoCirculante.push({
          id: acc.id,
          name: acc.name,
          type: acc.type,
          currency: curr,
          originalBalance: balOriginal,
          balanceCLP: balCLP,
          code: acc.type === "cash" ? "1.1.01" : (acc.type === "savings" ? "1.2.01" : "1.1.02")
        });
        totalActivoCirculante += balCLP;
      }
    });

    // 2. Incorporar cuentas del Plan Contable (Bienes, Inmuebles, Deudas a Largo Plazo, Capital)
    const cuentasActivoFijo = [];
    let totalActivoFijo = 0;

    const cuentasPasivoLargoPlazo = [];
    let totalPasivoLargoPlazo = 0;

    const cuentasPatrimonio = [];
    let totalCapitalDeclarado = 0;

    const tieneHijos = (acc) => catalog.some(other => other !== acc && (
      (other.parentCode && other.parentCode === acc.code) ||
      (other.code && acc.code && other.code.startsWith(acc.code + "."))
    ));

    catalog.forEach(item => {
      // Ignorar si está enlazada a una cuenta financiera ya computada en cuentasActivoCirculante o cuentasPasivoCirculante
      if (item.financialAccountId && accList.some(a => a.id === item.financialAccountId)) {
        return;
      }
      // Ignorar cuentas padre que totalizan a cuentas hijas para evitar doble contabilización en el Balance General (Spec 052)
      if (tieneHijos(item)) {
        return;
      }

      const bal = Number(item.balance) || 0;
      const clsNum = Number(item.classNumber) || 0;
      const code = String(item.code || "").trim();

      // Activos Fijos / No Circulantes (Clase 1.3: Inmuebles, Vehículos, Mobiliario, Tecnología)
      if (clsNum === 1 && code.startsWith("1.3")) {
        cuentasActivoFijo.push({
          id: item.id,
          name: item.name,
          code: item.code,
          balanceCLP: bal
        });
        totalActivoFijo += bal;
      } else if (clsNum === 1 && (code.startsWith("1.1") || code.startsWith("1.2")) && !item.financialAccountId) {
        // Cuentas contables de activo circulante sin cuenta financiera directa
        if (bal !== 0) {
          cuentasActivoCirculante.push({
            id: item.id,
            name: item.name,
            code: item.code,
            balanceCLP: bal
          });
          totalActivoCirculante += bal;
        }
      }

      // Pasivos a Largo Plazo (Clase 2.2: Créditos Hipotecarios, Automotrices)
      if (clsNum === 2 && code.startsWith("2.2")) {
        const deuda = Math.abs(bal);
        cuentasPasivoLargoPlazo.push({
          id: item.id,
          name: item.name,
          code: item.code,
          balanceCLP: deuda
        });
        totalPasivoLargoPlazo += deuda;
      } else if (clsNum === 2 && code.startsWith("2.1") && !item.financialAccountId) {
        // Pasivos circulantes contables adicionales
        if (bal !== 0) {
          const deuda = Math.abs(bal);
          cuentasPasivoCirculante.push({
            id: item.id,
            name: item.name,
            code: item.code,
            balanceCLP: deuda
          });
          totalPasivoCirculante += deuda;
        }
      }

      // Patrimonio (Clase 3: Capital inicial, Reservas, Aportes)
      if (clsNum === 3) {
        cuentasPatrimonio.push({
          id: item.id,
          name: item.name,
          code: item.code,
          balanceCLP: bal
        });
        totalCapitalDeclarado += bal;
      }
    });

    const totalActivos = totalActivoCirculante + totalActivoFijo;
    const totalPasivos = totalPasivoCirculante + totalPasivoLargoPlazo;

    // 3. Resultado del Ejercicio (si se especifican fechas o transacciones)
    let resultadoEjercicio = 0;
    if (txList.length > 0 && (options.startDate || options.endDate)) {
      const er = generarEstadoResultados(txList, catalog, options);
      resultadoEjercicio = er.resultadoNeto;
    }

    // 4. Determinación del Total Patrimonio y Cuadratura Contable
    // Patrimonio Neto = Total Activos - Total Pasivos
    const patrimonioNetoContable = totalActivos - totalPasivos;

    let totalPatrimonio = 0;
    if (totalCapitalDeclarado !== 0) {
      if (totalCapitalDeclarado === patrimonioNetoContable) {
        totalPatrimonio = totalCapitalDeclarado;
      } else {
        totalPatrimonio = patrimonioNetoContable;
      }
    } else {
      totalPatrimonio = patrimonioNetoContable;
    }

    const diferenciaCuadratura = totalActivos - (totalPasivos + totalPatrimonio);
    const estaCuadrado = Math.abs(diferenciaCuadratura) < 0.001;

    return {
      fechaCorte: options.endDate || options.cutoffDate || obtenerFechaLocalISO(),
      monedaReporte: baseCode,
      activos: {
        circulante: {
          cuentas: cuentasActivoCirculante,
          total: totalActivoCirculante
        },
        fijo: {
          cuentas: cuentasActivoFijo,
          total: totalActivoFijo
        },
        total: totalActivos
      },
      pasivos: {
        circulante: {
          cuentas: cuentasPasivoCirculante,
          total: totalPasivoCirculante
        },
        largoPlazo: {
          cuentas: cuentasPasivoLargoPlazo,
          total: totalPasivoLargoPlazo
        },
        total: totalPasivos
      },
      patrimonio: {
        cuentas: cuentasPatrimonio,
        capitalDeclarado: totalCapitalDeclarado,
        resultadoEjercicio,
        total: totalPatrimonio
      },
      cuadratura: {
        totalActivos,
        totalPasivoMasPatrimonio: totalPasivos + totalPatrimonio,
        diferencia: Math.round(diferenciaCuadratura * 100) / 100,
        estaCuadrado
      },
      notasCambiarias
    };
  }

  /**
   * Genera el Estado de Resultados (Ganancias y Pérdidas) para un período dado
   * Discrimina ingresos operacionales y no operacionales, gastos de vida y gastos financieros.
   * 
   * @param {Array} transactions Lista de transacciones
   * @param {Array} planCatalog Catálogo de cuentas del plan contable
   * @param {Object} options { startDate, endDate, currencies }
   * @returns {Object} Estado de Resultados
   */
  function generarEstadoResultados(transactions = [], planCatalog = [], options = {}) {
    const txList = Array.isArray(transactions) ? transactions : [];
    const startDate = options.startDate ? String(options.startDate).slice(0, 10) : "";
    const endDate = options.endDate ? String(options.endDate).slice(0, 10) : "";
    const accountsForCutoff = Array.isArray(options.accounts) ? options.accounts : [];
    const isSingleMonthRange = Boolean(
      startDate && endDate &&
      startDate.slice(0, 7) === endDate.slice(0, 7) &&
      startDate.endsWith("-01") &&
      parseInt(endDate.slice(8, 10), 10) >= 28
    );
    const targetMonth = isSingleMonthRange ? startDate.slice(0, 7) : "";

    const txFiltradas = txList.filter(tx => {
      if (tx.type === "transfer") return false;
      const txDate = String(tx.date || "").slice(0, 10);
      if (isSingleMonthRange && accountsForCutoff.length > 0) {
        const effMonth = obtenerMesImputacionMovimiento(tx, accountsForCutoff);
        return effMonth === targetMonth;
      }
      if (startDate && txDate < startDate) return false;
      if (endDate && txDate > endDate) return false;
      return true;
    });

    let totalIngresosOperacionales = 0;
    let totalIngresosNoOperacionales = 0;

    let totalGastosOperacionales = 0;
    let totalGastosFinancieros = 0;

    const ingresosAgrupados = new Map();
    const ingresosNoOpAgrupados = new Map();
    const gastosOpAgrupados = new Map();
    const gastosFinAgrupados = new Map();

    const sumarCategoria = (mapa, key, code, name, amount) => {
      const amt = Number(amount) || 0;
      if (!mapa.has(key)) {
        mapa.set(key, { code: code || "", name: name || key, amount: 0 });
      }
      mapa.get(key).amount += amt;
    };

    txFiltradas.forEach(tx => {
      const amt = Number(tx.amount) || 0;
      if (tx.type === "income") {
        const catCode = String(tx.categoryCode || "").trim();
        const catName = tx.category || "Ingreso Sin Categoría";
        const isNoOp = catCode.startsWith("4.2") || /inversión|rendimiento|dividendo|arriendo|capital/i.test(catName);

        if (isNoOp) {
          totalIngresosNoOperacionales += amt;
          sumarCategoria(ingresosNoOpAgrupados, catName, catCode, catName, amt);
        } else {
          totalIngresosOperacionales += amt;
          sumarCategoria(ingresosAgrupados, catName, catCode, catName, amt);
        }
      } else if (tx.type === "expense") {
        if (tx.isSplit && Array.isArray(tx.splitLines) && tx.splitLines.length > 0) {
          tx.splitLines.forEach(line => {
            const lineAmt = Number(line.amount) || 0;
            const lineCode = String(line.categoryCode || "").trim();
            const lineCat = line.category || tx.category || "Gasto Varios";
            const isFin = lineCode.startsWith("5.7") || /financiero|inter[eé]s|comisi[oó]n|cr[eé]dito/i.test(lineCat);

            if (isFin) {
              totalGastosFinancieros += lineAmt;
              sumarCategoria(gastosFinAgrupados, lineCat, lineCode, lineCat, lineAmt);
            } else {
              totalGastosOperacionales += lineAmt;
              sumarCategoria(gastosOpAgrupados, lineCat, lineCode, lineCat, lineAmt);
            }
          });
        } else {
          const catCode = String(tx.categoryCode || "").trim();
          const catName = tx.category || "Gasto Sin Categoría";
          const isFin = catCode.startsWith("5.7") || /financiero|inter[eé]s|comisi[oó]n|cr[eé]dito/i.test(catName);

          if (isFin) {
            totalGastosFinancieros += amt;
            sumarCategoria(gastosFinAgrupados, catName, catCode, catName, amt);
          } else {
            totalGastosOperacionales += amt;
            sumarCategoria(gastosOpAgrupados, catName, catCode, catName, amt);
          }
        }
      }
    });

    const totalIngresos = totalIngresosOperacionales + totalIngresosNoOperacionales;
    const totalGastos = totalGastosOperacionales + totalGastosFinancieros;
    const resultadoNeto = totalIngresos - totalGastos;
    const esSuperavit = resultadoNeto >= 0;
    const tasaAhorro = totalIngresos > 0 ? Math.round(((resultadoNeto) / totalIngresos) * 1000) / 10 : 0;

    return {
      periodo: {
        startDate,
        endDate
      },
      ingresos: {
        operacionales: Array.from(ingresosAgrupados.values()),
        operacionalesTotal: totalIngresosOperacionales,
        noOperacionales: Array.from(ingresosNoOpAgrupados.values()),
        noOperacionalesTotal: totalIngresosNoOperacionales,
        total: totalIngresos
      },
      gastos: {
        operacionales: Array.from(gastosOpAgrupados.values()),
        operacionalesTotal: totalGastosOperacionales,
        financieros: Array.from(gastosFinAgrupados.values()),
        financierosTotal: totalGastosFinancieros,
        total: totalGastos
      },
      resultadoNeto,
      esSuperavit,
      tasaAhorro
    };
  }

  /**
   * Genera el archivo CSV con BOM UTF-8 (\uFEFF) para exportación a Excel
   * Cumple con RFC 4180
   * 
   * @param {string} tipoReporte "balance" | "income_statement" | "resultados"
   * @param {Object} dataReporte Objeto de datos con { titulo, periodo, fechaEmision, filas }
   * @returns {string} Contenido CSV en formato UTF-8
   */
  function generarReporteCSV(tipoReporte, dataReporte = {}) {
    const BOM = "\uFEFF";
    const escapeCSV = (val) => {
      if (val === null || val === undefined) return '""';
      const str = String(val);
      if (str.includes(",") || str.includes('"') || str.includes("\n") || str.includes("\r") || str.includes(";")) {
        return `"${str.replace(/"/g, '""')}"`;
      }
      return `"${str}"`;
    };

    const lineas = [];
    const titulo = dataReporte.titulo || (tipoReporte === "balance" ? "Balance General Clasificado" : "Estado de Resultados");
    const periodo = dataReporte.periodo || "";
    const fechaEmision = dataReporte.fechaEmision || new Date().toISOString().slice(0, 10);

    lineas.push([escapeCSV("SISTEMA DE CONTABILIDAD PERSONAL Y GESTIÓN PATRIMONIAL")].join(","));
    lineas.push([escapeCSV(`REPORTE: ${titulo}`)].join(","));
    if (periodo) {
      lineas.push([escapeCSV(`PERÍODO: ${periodo}`)].join(","));
    }
    lineas.push([escapeCSV(`FECHA DE EMISIÓN: ${fechaEmision}`), escapeCSV("MONEDA BASE: CLP")].join(","));
    lineas.push(""); // Línea en blanco

    // Encabezados de columnas
    lineas.push([escapeCSV("SECCIÓN"), escapeCSV("RUBRO / CUENTA"), escapeCSV("MONTO (CLP)")].join(","));

    if (Array.isArray(dataReporte.filas)) {
      dataReporte.filas.forEach(f => {
        lineas.push([
          escapeCSV(f.seccion || ""),
          escapeCSV(f.rubro || f.cuenta || ""),
          Number(f.monto || 0).toString()
        ].join(","));
      });
    }

    return BOM + lineas.join("\r\n");
  }

  // ========================================================
  // MÓDULO DE AUTENTICACIÓN FIREBASE AUTH (SPEC 021)
  // ========================================================

  /**
   * Valida sintácticamente las credenciales de correo y contraseña
   * @param {string} email
   * @param {string} password
   * @param {boolean} isSignUp
   * @returns {{ valida: boolean, error?: string, email?: string, password?: string }}
   */
  function validarCredencialesAuth(email, password, isSignUp = false) {
    if (!email || typeof email !== "string" || !email.trim()) {
      return { valida: false, valido: false, error: "Ingresa un correo electrónico válido." };
    }

    const cleanEmail = email.trim().toLowerCase();
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(cleanEmail)) {
      return { valida: false, valido: false, error: "Ingresa un correo electrónico válido." };
    }

    if (!password || typeof password !== "string") {
      return { valida: false, valido: false, error: "Ingresa tu contraseña." };
    }

    if (isSignUp && password.length < 6) {
      return { valida: false, valido: false, error: "La contraseña debe tener al menos 6 caracteres." };
    }

    return {
      valida: true,
      valido: true,
      email: cleanEmail,
      password
    };
  }

  /**
   * Traduce códigos de error técnicos de Firebase Authentication a mensajes comprensibles en español
   * @param {string} errorCode
   * @returns {string} Mensaje traducido
   */
  function traducirErrorFirebaseAuth(errorCode = "") {
    const code = String(errorCode || "").trim().toUpperCase();

    if (code.includes("EMAIL_EXISTS")) {
      return "El correo electrónico ya se encuentra registrado. Intenta iniciar sesión con tu contraseña.";
    }
    if (code.includes("INVALID_LOGIN_CREDENTIALS") || code.includes("EMAIL_NOT_FOUND") || code.includes("INVALID_PASSWORD")) {
      return "Credenciales inválidas. Verifica tu correo electrónico y tu contraseña.";
    }
    if (code.includes("WEAK_PASSWORD")) {
      return "La contraseña es muy débil. Debe tener al menos 6 caracteres.";
    }
    if (code.includes("INVALID_EMAIL")) {
      return "El formato del correo electrónico ingresado no es válido.";
    }
    if (code.includes("USER_DISABLED")) {
      return "Esta cuenta de usuario ha sido deshabilitada por el administrador.";
    }
    if (code.includes("TOO_MANY_ATTEMPTS_TRY_LATER")) {
      return "Demasiados intentos fallidos. Por seguridad, espera unos minutos antes de intentar nuevamente.";
    }
    if (code.includes("OPERATION_NOT_ALLOWED")) {
      return "El método de autenticación por correo y contraseña no está habilitado en Firebase Console.";
    }
    if (code.includes("CONFIGURATION_NOT_FOUND") || code.includes("PROJECT_NOT_FOUND")) {
      return "Firebase Authentication no está inicializado en tu proyecto 'mi-propia-contabilidad'. Debes activarlo en Firebase Console -> Authentication haciendo clic en 'Comenzar' (Get Started) y habilitando el proveedor 'Correo electrónico/contraseña'.";
    }

    return `Error de autenticación: ${errorCode || "No fue posible completar la operación."}`;
  }

  /**
   * Construye el cuerpo JSON adecuado para los endpoints REST de Firebase Auth
   * @param {"signUp" | "signIn" | "refresh"} type
   * @param {string} email
   * @param {string} password
   * @param {string} refreshToken
   * @returns {Object} Payload
   */
  function construirPayloadAuth(type, email, password, refreshToken) {
    if (type === "refresh") {
      return {
        grant_type: "refresh_token",
        refresh_token: refreshToken || ""
      };
    }

    return {
      email: email ? String(email).trim().toLowerCase() : "",
      password: password ? String(password) : "",
      returnSecureToken: true
    };
  }

  /**
   * Extrae y normaliza el objeto de sesión desde la respuesta REST de Firebase Auth
   * @param {Object} apiResponse
   * @param {number} currentTimestampMs
   * @returns {{ uid: string, email: string, idToken: string, refreshToken: string, expiresAt: number }}
   */
  function extraerSesionAuth(apiResponse = {}, currentTimestampMs = Date.now()) {
    const uid = apiResponse.localId || apiResponse.user_id || "";
    const email = apiResponse.email || "";
    const idToken = apiResponse.idToken || apiResponse.id_token || "";
    const refreshToken = apiResponse.refreshToken || apiResponse.refresh_token || "";
    const expiresInSec = Number(apiResponse.expiresIn || apiResponse.expires_in || 3600);
    const expiresAt = currentTimestampMs + (expiresInSec * 1000);

    return {
      uid,
      email,
      idToken,
      refreshToken,
      expiresAt,
      emailVerified: Boolean(apiResponse.emailVerified)
    };
  }

  /**
   * Construye el payload para solicitar el envío del correo de verificación (Spec 040)
   * @param {string} idToken
   * @returns {{ requestType: string, idToken: string }}
   */
  function construirPayloadEmailVerification(idToken) {
    return {
      requestType: "VERIFY_EMAIL",
      idToken: typeof idToken === "string" ? idToken.trim() : ""
    };
  }

  /**
   * Determina si el token JWT actual está expirado o próximo a vencer
   * @param {Object} session
   * @param {number} currentTimestampMs
   * @param {number} thresholdSeconds Umbral de seguridad en segundos (defecto: 300s = 5 min)
   * @returns {boolean}
   */
  function esTokenExpirado(session, currentTimestampMs = Date.now(), thresholdSeconds = 300) {
    if (!session || !session.idToken || !session.expiresAt) return true;
    const safetyMarginMs = Number(thresholdSeconds || 300) * 1000;
    return currentTimestampMs >= (session.expiresAt - safetyMarginMs);
  }

  /**
   * Determina si un usuario cumple con los requisitos para acceder a la aplicación (Spec 021 & Spec 040)
   * @param {Object|null} authSession
   * @param {number} currentTimestampMs
   * @param {Object} options { requireEmailVerification: boolean }
   * @returns {boolean}
   */
  function puedeAccederApp(authSession, currentTimestampMs = Date.now(), options = {}) {
    if (!authSession || typeof authSession !== "object") return false;
    if (typeof authSession.uid !== "string" || !authSession.uid.trim()) return false;
    if (typeof authSession.idToken !== "string" || !authSession.idToken.trim()) return false;
    if (options && options.requireEmailVerification && authSession.emailVerified === false) {
      return false;
    }
    return true;
  }

  /**
   * Genera el estado contable inicial limpio para un usuario recién autenticado
   * @param {string} uid
   * @param {string} email
   * @returns {Object}
   */
  function crearEstadoInicialLimpio(uid = "", email = "") {
    return {
      uid: typeof uid === "string" ? uid : "",
      email: typeof email === "string" ? email : "",
      accounts: [],
      transactions: [],
      budgets: [],
      goals: [],
      planAccounts: [],
      currencies: CURRENCIES_BASE.map(c => ({ ...c })),
      deletedAccounts: [],
      deletedPlanAccounts: [],
      deletedBudgets: [],
      deletedGoals: []
    };
  }

  /**
   * Purga registros semilla de prueba o demostración de listas locales
   * @param {Array} list
   * @param {string} type
   * @returns {Array}
   */
  function purgarDatosDemoLocales(list = [], type = "accounts") {
    if (!Array.isArray(list)) return [];

    const demoIdsRegex = /^(ACC-00\d|TX-2026-0\d+|BUD-00\d|GOAL-00\d)$/i;
    const demoExactIds = new Set([
      "ACC-001", "ACC-002", "ACC-003", "ACC-004", "ACC-005",
      "BUD-001", "BUD-002", "BUD-003", "BUD-004",
      "GOAL-001", "GOAL-002"
    ]);

    return list.filter(item => {
      if (!item || typeof item !== "object") return false;
      const id = String(item.id || "").trim();
      if (demoExactIds.has(id) || demoIdsRegex.test(id)) return false;

      const name = String(item.name || item.title || item.description || "");
      if (name.includes("(Demo)")) return false;

      return true;
    });
  }

  /**
   * Normaliza una cadena para búsquedas insensibles a mayúsculas y diacríticos (Spec 023)
   * @param {string} texto
   * @returns {string}
   */
  function normalizarTextoBusqueda(texto = "") {
    return String(texto || "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .trim();
  }

  /**
   * Filtra un conjunto de cuentas financieras en base a un término de búsqueda (Spec 023)
   * @param {Array} cuentas
   * @param {string} termino
   * @returns {Array} Cuentas filtradas
   */
  function filtrarCuentasFinancieras(cuentas = [], termino = "") {
    if (!Array.isArray(cuentas)) return [];
    const termNorm = normalizarTextoBusqueda(termino);
    if (!termNorm) return [...cuentas];

    const typeLabels = {
      bank: "cuenta bancaria banco corriente vista",
      cash: "efectivo caja billetera efectivo",
      wallet: "billetera digital mercadopago mach prepago",
      savings: "ahorro inversion deposito fondo mutuo",
      credit_card: "tarjeta de credito pasivo deuda visa mastercard"
    };

    return cuentas.filter(acc => {
      if (!acc || typeof acc !== "object") return false;
      const nameNorm = normalizarTextoBusqueda(acc.name);
      const currNorm = normalizarTextoBusqueda(acc.currency);
      const typeKeyNorm = normalizarTextoBusqueda(acc.type);
      const typeLabelNorm = normalizarTextoBusqueda(typeLabels[acc.type] || "");

      return (
        nameNorm.includes(termNorm) ||
        currNorm.includes(termNorm) ||
        typeKeyNorm.includes(termNorm) ||
        typeLabelNorm.includes(termNorm)
      );
    });
  }

  // ========================================================
  // SPEC 024: AISLAMIENTO MULTI-USUARIO POR UID (NAMESPACING)
  // ========================================================
  const GLOBAL_STORAGE_KEYS = new Set([
    "finance_theme",
    "finance_remote_db_config",
    "finance_auth_session"
  ]);

  function obtenerClaveStorage(claveBase, uid) {
    if (!claveBase || typeof claveBase !== "string") return "";
    // Claves globales de configuración del navegador/dispositivo
    if (GLOBAL_STORAGE_KEYS.has(claveBase)) {
      return claveBase;
    }
    const cleanUid = (typeof uid === "string" && uid.trim().length > 0) ? uid.trim() : null;
    if (!cleanUid) {
      return claveBase.startsWith("finance_") ? claveBase : `finance_${claveBase}`;
    }
    const suffix = claveBase.startsWith("finance_") ? claveBase.slice("finance_".length) : claveBase;
    return `finance_${cleanUid}_${suffix}`;
  }

  // ========================================================
  // SPEC 025: CRUD MOVIMIENTOS - RECÁLCULO DETERMINISTA DE BALANCES
  // ========================================================
  function recalcularBalancesCuentas(cuentas, transacciones) {
    if (!Array.isArray(cuentas)) return [];
    const txs = Array.isArray(transacciones) ? transacciones : [];

    return cuentas.map(acc => {
      if (!acc || typeof acc !== "object") return acc;
      let balance = Number(acc.initialBalance || 0);

      txs.forEach(tx => {
        if (!tx || typeof tx !== "object") return;
        const amt = Number(tx.amount || 0);

        if (tx.isSplit && Array.isArray(tx.splitLines)) {
          if (tx.accountId === acc.id) {
            balance -= amt;
          }
          tx.splitLines.forEach(line => {
            if (line && line.targetAccountId === acc.id) {
              balance += Number(line.amount || 0);
            }
          });
        } else if (tx.type === "expense" && tx.accountId === acc.id) {
          balance -= amt;
        } else if (tx.type === "income" && tx.accountId === acc.id) {
          balance += amt;
        } else if (tx.type === "transfer") {
          if (tx.accountId === acc.id) balance -= amt;
          if (tx.toAccountId === acc.id) {
            const credited = tx.toAmount !== undefined && tx.toAmount !== null && !isNaN(Number(tx.toAmount))
              ? Number(tx.toAmount)
              : amt;
            balance += credited;
          }
        }
      });

      return {
        ...acc,
        currentBalance: normalizarMontoMoneda(balance, acc.currency)
      };
    });
  }

  /**
   * Clona un movimiento existente desvinculando su ID previo para crear una nueva transacción (Spec 048)
   * Aplica fecha de hoy por defecto (Decisión 1.a), limpia comprobante adjunto (Decisión 2.b)
   * y preserva la descripción exacta (Decisión 3.a) y demás atributos contables.
   * @param {Object} txOriginal Transacción origen
   * @param {Object} opciones Opciones de sobreescritura (date, keepInvoice, etc.)
   * @returns {Object} Nueva transacción clonada lista para editar o guardar
   */
  function clonarMovimiento(txOriginal, opciones = {}) {
    if (!txOriginal || typeof txOriginal !== "object") return null;

    const todayIso = new Date().toISOString();
    const clonedDate = opciones.date || todayIso;
    const newId = opciones.id || `TX-${Date.now()}`;

    let clonedSplitLines = undefined;
    if (txOriginal.isSplit && Array.isArray(txOriginal.splitLines)) {
      clonedSplitLines = txOriginal.splitLines.map((line, idx) => ({
        ...line,
        id: `SPL-${Date.now()}-${idx + 1}`
      }));
    }

    return {
      ...txOriginal,
      id: newId,
      date: clonedDate,
      invoicePdf: opciones.keepInvoice ? txOriginal.invoicePdf : null,
      invoiceName: opciones.keepInvoice ? txOriginal.invoiceName : null,
      isSplit: Boolean(txOriginal.isSplit),
      splitLines: clonedSplitLines,
      updatedAt: todayIso
    };
  }

  /**
   * Resuelve la cuenta origen y el medio de pago sugerido al abrir el modal de movimiento (Spec 066).
   * Cuando se abre desde Detalles de Cuenta (o con preselectedAccountId explícito) sin txToEdit,
   * memoriza y fija la cuenta activa para no volver a pedirla al usuario.
   * @param {Object} params
   * @returns {{ accountId: string|null, account: Object|null, isLockedContext: boolean, suggestedPaymentMethod: string|null }}
   */
  function resolverCuentaContextoMovimiento(params = {}) {
    const {
      preselectedAccountId = null,
      currentView = null,
      selectedAccountId = null,
      txToEdit = null,
      accounts = []
    } = params;

    const list = Array.isArray(accounts) ? accounts : [];
    const findAcc = (id) => (id ? list.find(a => a && a.id === id) || null : null);

    const inferPaymentMethod = (acc) => {
      if (!acc) return null;
      if (acc.type === "credit_card") return "credit";
      if (acc.type === "cash") return "cash";
      if (acc.type === "bank") return "debit";
      if (acc.type === "wallet" || acc.type === "savings") return "transfer";
      return null;
    };

    if (txToEdit && typeof txToEdit === "object") {
      const editAcc = findAcc(txToEdit.accountId) || list[0] || null;
      return {
        accountId: editAcc ? editAcc.id : (txToEdit.accountId || null),
        account: editAcc,
        isLockedContext: false,
        suggestedPaymentMethod: txToEdit.paymentMethod || inferPaymentMethod(editAcc)
      };
    }

    if (preselectedAccountId) {
      const preAcc = findAcc(preselectedAccountId);
      if (preAcc) {
        return {
          accountId: preAcc.id,
          account: preAcc,
          isLockedContext: true,
          suggestedPaymentMethod: inferPaymentMethod(preAcc)
        };
      }
    }

    if (currentView === "account-detail" && selectedAccountId) {
      const viewAcc = findAcc(selectedAccountId);
      if (viewAcc) {
        return {
          accountId: viewAcc.id,
          account: viewAcc,
          isLockedContext: true,
          suggestedPaymentMethod: inferPaymentMethod(viewAcc)
        };
      }
    }

    const fallbackAcc = list[0] || null;
    return {
      accountId: fallbackAcc ? fallbackAcc.id : null,
      account: fallbackAcc,
      isLockedContext: false,
      suggestedPaymentMethod: inferPaymentMethod(fallbackAcc)
    };
  }

  /**
   * Resuelve el `value` exacto de una `<option>` en #tx-input-category para una transacción en edición (Spec 068).
   * Busca primero por `categoryCode`, luego por nombre/etiqueta (insensible a mayúsculas, acentos y prefijo `↳`),
   * y si la cuenta fue eliminada o es legacy entrega un fallback seguro para no dejar el selector en blanco.
   * @param {Object} tx
   * @param {Array} opcionesCategorias
   * @returns {{ matched: boolean, value?: string, option?: Object, fallbackValue?: string, fallbackLabel?: string }}
   */
  function resolverValorSelectorCategoria(tx, opcionesCategorias = []) {
    if (!tx || typeof tx !== "object") {
      return { matched: false };
    }

    const opts = Array.isArray(opcionesCategorias) ? opcionesCategorias : [];
    const norm = (str) => String(str || "")
      .replace(/^[↳\-\s]+/, "")
      .trim()
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "");

    const rawCode = tx.categoryCode !== undefined && tx.categoryCode !== null ? String(tx.categoryCode).trim() : "";
    const rawCat = tx.category !== undefined && tx.category !== null ? String(tx.category).trim() : "";
    const codeNorm = rawCode.toLowerCase();
    const catNorm = norm(rawCat);

    // 1. Coincidencia exacta por código contable (categoryCode)
    if (codeNorm) {
      const byCode = opts.find(o => o && o.code && String(o.code).trim().toLowerCase() === codeNorm);
      if (byCode) {
        return { matched: true, value: byCode.code || byCode.name, option: byCode };
      }
    }

    // 2. Coincidencia por nombre/etiqueta o código guardado en tx.category
    if (catNorm) {
      const byExactName = opts.find(o => {
        if (!o) return false;
        const oCode = o.code ? String(o.code).trim().toLowerCase() : "";
        const oName = norm(o.name);
        const oLabel = norm(o.label);
        return (oCode && oCode === rawCat.toLowerCase()) || oName === catNorm || oLabel === catNorm;
      });
      if (byExactName) {
        return { matched: true, value: byExactName.code || byExactName.name, option: byExactName };
      }
    }

    // 3. Fallback si la categoría histórica o eliminada no está en el catálogo activo
    if (rawCode || rawCat) {
      return {
        matched: false,
        fallbackValue: rawCode || rawCat,
        fallbackLabel: rawCat || rawCode
      };
    }

    return { matched: false };
  }

  /**
   * Resuelve la cuenta seleccionada y elegibilidad de acciones CRUD para el menú contextual de Cuentas Contables (Spec 070).
   * @param {string|null} selectedCodeOrName Código, ID o nombre seleccionado en #tx-input-category
   * @param {Array} fullCatalog Catálogo completo de cuentas contables
   * @param {string} [movementType="expense"] Tipo de movimiento activo ("expense" | "income" | "split")
   * @returns {{ selectedAccount: Object|null, defaultClassNumber: number, suggestedParentCode: string|null, canEdit: boolean, canDelete: boolean, deleteReason: string|null }}
   */
  function resolverAccionesCrudCuentaContable(selectedCodeOrName, fullCatalog = [], movementType = "expense") {
    const catalog = Array.isArray(fullCatalog) ? fullCatalog : [];
    const defaultClassNumber = movementType === "income" ? 4 : 5;
    const raw = selectedCodeOrName !== undefined && selectedCodeOrName !== null
      ? String(selectedCodeOrName).trim()
      : "";
    const rawLower = raw.toLowerCase();

    let selectedAccount = null;
    if (rawLower) {
      selectedAccount = catalog.find(c => c && c.code && String(c.code).trim().toLowerCase() === rawLower)
        || catalog.find(c => c && c.id && String(c.id).trim().toLowerCase() === rawLower)
        || catalog.find(c => c && c.name && String(c.name).trim().toLowerCase() === rawLower)
        || null;
    }

    let suggestedParentCode = null;
    if (selectedAccount) {
      suggestedParentCode = selectedAccount.parentCode
        ? String(selectedAccount.parentCode)
        : (selectedAccount.code ? String(selectedAccount.code) : null);
    }

    const canEdit = Boolean(selectedAccount);
    const deleteCheck = selectedAccount
      ? puedeEliminarCuentaPlan(selectedAccount)
      : { puede: false, motivo: "Selecciona una cuenta contable para eliminar." };

    return {
      selectedAccount,
      defaultClassNumber,
      suggestedParentCode,
      canEdit,
      canDelete: Boolean(deleteCheck && deleteCheck.puede),
      deleteReason: (deleteCheck && !deleteCheck.puede) ? (deleteCheck.motivo || "No se puede eliminar esta cuenta.") : null
    };
  }

  // ========================================================
  // MÓDULO DE CONCILIACIÓN BANCARIA CON PDF MENSUAL (SPEC 072)
  // ========================================================

  /**
   * Parsea el texto extraído del PDF de un estado de cuenta bancario mensual (Spec 072 / RF-1).
   * Soporta cartolas de bancos chilenos e internacionales (fechas DD/MM/YYYY, YYYY-MM-DD, DD/MM, DD MES),
   * detecta saldo inicial/final y distingue cargos vs abonos mediante signo, saldo corriente y palabras clave.
   * @param {string} textoPdf
   * @param {Object} [opciones]
   * @param {string} [opciones.month] Mes de referencia "YYYY-MM"
   * @param {string} [opciones.accountType] Tipo de cuenta ("bank" | "credit_card" | etc.)
   * @returns {Object}
   */
  function parsearEstadoCuentaBancario(textoPdf, opciones = {}) {
    if (!textoPdf || typeof textoPdf !== "string") {
      return {
        bancoDetectado: null,
        periodMonth: opciones.month || null,
        periodoDetectado: opciones.month || null,
        saldoInicial: null,
        saldoFinal: null,
        movimientosBanco: [],
        movimientos: [],
        totalCargosBanco: 0,
        totalAbonosBanco: 0
      };
    }

    const lineas = textoPdf.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
    const nowYear = new Date().getFullYear();

    // 0. Detectar nombre del banco emisor desde las primeras líneas (Spec 080)
    const headerSample = lineas.slice(0, 30).join(" ");
    const bankPatterns = [
      { re: /banco\s*(?:del\s*)?estado|bancoestado|cuenta\s*rut/i, name: "BancoEstado" },
      { re: /banco\s+de\s+chile|bancochile/i, name: "Banco de Chile" },
      { re: /banco\s+ita[uú]|\bita[uú]\b/i, name: "Banco Itaú" },
      { re: /santander/i, name: "Banco Santander" },
      { re: /\bbci\b|banco\s+de\s+cr[eé]dito\s+e\s+inversiones/i, name: "Banco BCI" },
      { re: /scotiabank/i, name: "Scotiabank" },
      { re: /banco\s+falabella|\bfalabella\b/i, name: "Banco Falabella" },
      { re: /banco\s+ripley/i, name: "Banco Ripley" },
      { re: /banco\s+bice/i, name: "Banco BICE" },
      { re: /banco\s+security/i, name: "Banco Security" },
      { re: /banco\s+consorcio/i, name: "Banco Consorcio" },
      { re: /banco\s+de\s+venezuela|\bbdv\b/i, name: "Banco de Venezuela" },
      { re: /banesco/i, name: "Banesco" },
      { re: /mercantil/i, name: "Mercantil" },
      { re: /mercado\s*pago/i, name: "Mercado Pago" },
      { re: /\btenpo\b/i, name: "Tenpo" },
      { re: /\bmach\b/i, name: "MACH" },
      { re: /bbva/i, name: "BBVA" }
    ];
    let bancoDetectado = null;
    for (const bp of bankPatterns) {
      if (bp.re.test(headerSample)) {
        bancoDetectado = bp.name;
        break;
      }
    }

    // 1. Detectar período (año y mes) desde encabezado ignorando "Fecha de emisión / impresión" (Spec 080)
    const optionMonth = (opciones.month && /^\d{4}-\d{2}$/.test(opciones.month)) ? opciones.month : null;
    const emissionLineRe = /\b(?:fecha\s+(?:de\s+)?(?:emisi[oó]n|impresi[oó]n|generaci[oó]n|consulta)|emitid[oa]\s+el|impres[oa]\s+el)\b/i;
    const periodContextRe = /\b(?:per[ií]odo|desde|hasta|cartola|estado\s+de\s+cuenta|resumen|mes|movimientos)\b/i;

    const extractPeriodFromHeaderLine = (l) => {
      if (!l || emissionLineRe.test(l)) return null;
      const isoMatch = l.match(/\b(20\d{2})[-/](0[1-9]|1[0-2])\b/);
      if (isoMatch) return `${isoMatch[1]}-${isoMatch[2]}`;
      const dmy4Match = l.match(/\b(?:0?[1-9]|[12]\d|3[01])[\/\-\.](0?[1-9]|1[0-2])[\/\-\.](20\d{2})\b/);
      if (dmy4Match) return `${dmy4Match[2]}-${dmy4Match[1].padStart(2, "0")}`;
      const dmy2Match = l.match(/\b(?:0?[1-9]|[12]\d|3[01])[\/\-\.](0?[1-9]|1[0-2])[\/\-\.](2\d|3\d)\b/);
      if (dmy2Match) return `20${dmy2Match[2]}-${dmy2Match[1].padStart(2, "0")}`;
      const mesTextoMatch = l.match(/\b(enero|ene|febrero|feb|marzo|mar|abril|abr|mayo|may|junio|jun|julio|jul|agosto|ago|septiembre|sept|sep|octubre|oct|noviembre|nov|diciembre|dic)\s+(?:de\s+)?(20\d{2})\b/i);
      if (mesTextoMatch) {
        const mKey = mesTextoMatch[1].toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
        const mm = MESES_ES[mKey];
        if (mm) return `${mesTextoMatch[2]}-${mm}`;
      }
      return null;
    };

    let headerPeriodMonth = null;
    const headerLines = lineas.slice(0, 30);
    // Prioridad 1: líneas explícitas de período / estado de cuenta
    for (const l of headerLines) {
      if (!periodContextRe.test(l)) continue;
      const detected = extractPeriodFromHeaderLine(l);
      if (detected) {
        headerPeriodMonth = detected;
        break;
      }
    }
    // Prioridad 2: cualquier línea de cabecera que no sea fecha de emisión/impresión ni fila de movimiento
    if (!headerPeriodMonth) {
      for (const l of headerLines.slice(0, 15)) {
        const detected = extractPeriodFromHeaderLine(l);
        if (detected) {
          headerPeriodMonth = detected;
          break;
        }
      }
    }

    let periodMonth = headerPeriodMonth || optionMonth || null;
    let fallbackYear = periodMonth ? Number(periodMonth.slice(0, 4)) : nowYear;

    // 2. Detectar saldo inicial y saldo final del estado de cuenta
    let saldoInicial = null;
    let saldoFinal = null;

    const parseSignedBalance = (segment) => {
      const m = segment.match(/(-?)\s*(?:US\$|USD|CLP|EUR|\$|€)?\s*([0-9]{1,3}(?:[.,][0-9]{3})+(?:[.,][0-9]{1,2})?|[0-9]+(?:[.,][0-9]{1,2})?)\s*(-?)/);
      if (!m) return null;
      const val = parsearNumeroMonetarioComprobante(m[2]);
      if (val === null) return null;
      return (m[1] === "-" || m[3] === "-") ? -val : val;
    };

    for (const l of lineas) {
      if (saldoInicial === null && /\b(?:saldo\s+(?:anterior|inicial|apertura)|beginning\s+balance|previous\s+balance)\b/i.test(l)) {
        const after = l.replace(/^.*?\b(?:saldo\s+(?:anterior|inicial|apertura)|beginning\s+balance|previous\s+balance)\b\s*:?/i, "");
        const val = parseSignedBalance(after);
        if (val !== null) saldoInicial = val;
      }
      if (/\b(?:saldo\s+(?:final|actual|al\s+cierre|cierre|disponible|contable)|ending\s+balance|closing\s+balance)\b/i.test(l)) {
        const after = l.replace(/^.*?\b(?:saldo\s+(?:final|actual|al\s+cierre|cierre|disponible|contable)|ending\s+balance|closing\s+balance)\b\s*:?/i, "");
        const val = parseSignedBalance(after);
        if (val !== null) saldoFinal = val;
      }
    }

    // 3. Parsear líneas de movimientos bancarios (con soporte integral BancoEstado y bancos internacionales - Spec 080)
    const skipLineRe = /^(?:fecha\b|saldo\s+(?:anterior|inicial|final|actual|disponible|contable)|total\s+(?:cargos|abonos|movimientos|general)|p[aá]gina\s+\d|periodo|per[ií]odo|cartola|estado\s+de\s+cuenta|resumen|n[°º]\s*cuenta|sucursal|ejecutivo|r\.?u\.?t|emitid[oa]|impres[oa])/i;
    const incomeKeywordRe = /\b(?:abono|dep[oó]sito|transferencia\s+recibida|tef\s+recibida|sueldo|remuneraci[oó]n|devoluci[oó]n|reembolso|reversa|inter[eé]s(?:es)?|dividendo(?:s)?|rescate|pago\s+recibido|pago\s+tarjeta\s+recibido|cr[eé]dito\s+a\s+favor|bonificaci[oó]n|ingreso|haber)\b/i;
    const expenseKeywordRe = /\b(?:compra|cargo|giro|retiro|comisi[oó]n|mantenci[oó]n|redcompra|pos\b|pac\b|pat\b|cheque|impuesto|cuota|tef\s+a\b|transferencia\s+enviada|transferencia\s+electr[oó]nica|pago\s+autom[aá]tico|debe)\b/i;
    const nonMoneyPrefixRe = /\b(?:cuota|local|suc(?:ursal)?|n[°º]|no\.|num|caja|pos|doc(?:umento)?|bol(?:eta)?|fact(?:ura)?|operaci[oó]n|op\.?)\s*$/i;

    const matchDateAtStart = (text) => {
      // A. DD/MM/YYYY o DD-MM-YYYY o DD.MM.YYYY (tolerando espacios alrededor del separador)
      let m = text.match(/^([0-2]?\d|3[01])\s*[\/\-\.]\s*(0?[1-9]|1[0-2])\s*[\/\-\.]\s*(20\d{2})(?:\s+|$)/);
      if (m) {
        const dd = Number(m[1]), mm = Number(m[2]);
        if (dd >= 1 && dd <= 31 && mm >= 1 && mm <= 12) {
          return {
            iso: `${m[3]}-${String(mm).padStart(2, "0")}-${String(dd).padStart(2, "0")}`,
            rest: text.slice(m[0].length).trim()
          };
        }
      }
      // B. YYYY-MM-DD o YYYY/MM/DD
      m = text.match(/^(20\d{2})\s*[\/\-\.]\s*(0?[1-9]|1[0-2])\s*[\/\-\.]\s*([0-2]?\d|3[01])(?:\s+|$)/);
      if (m) {
        const mm = Number(m[2]), dd = Number(m[3]);
        if (dd >= 1 && dd <= 31 && mm >= 1 && mm <= 12) {
          return {
            iso: `${m[1]}-${String(mm).padStart(2, "0")}-${String(dd).padStart(2, "0")}`,
            rest: text.slice(m[0].length).trim()
          };
        }
      }
      // C. DD/MM/YY o DD-MM-YY o DD.MM.YY (año 2 dígitos típico en BancoEstado)
      m = text.match(/^([0-2]?\d|3[01])\s*[\/\-\.]\s*(0?[1-9]|1[0-2])\s*[\/\-\.]\s*(\d{2})(?:\s+|$)/);
      if (m) {
        const dd = Number(m[1]), mm = Number(m[2]), yy = Number(m[3]);
        if (dd >= 1 && dd <= 31 && mm >= 1 && mm <= 12 && yy >= 15 && yy <= 45) {
          return {
            iso: `20${m[3]}-${String(mm).padStart(2, "0")}-${String(dd).padStart(2, "0")}`,
            rest: text.slice(m[0].length).trim()
          };
        }
      }
      // D. Fecha textual: "27/Dic", "07 DIC", "10-Dic-26", "07 DIC 2026", "04 de diciembre 2026"
      m = text.match(/^([0-2]?\d|3[01])(?:\s+de\s+|[\s\/\-]+)(ene|enero|feb|febrero|mar|marzo|abr|abril|may|mayo|jun|junio|jul|julio|ago|agosto|sep|sept|septiembre|oct|octubre|nov|noviembre|dic|diciembre)(?:(?:\s+de\s+|[\s\/\-]+)(20\d{2}|\d{2}))?(?:\s+|$)/i);
      if (m) {
        const dd = Number(m[1]);
        const mKey = m[2].toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
        const mm = MESES_ES[mKey];
        if (mm && dd >= 1 && dd <= 31) {
          let yr = String(fallbackYear);
          if (m[3]) {
            yr = m[3].length === 2 ? `20${m[3]}` : m[3];
          }
          return {
            iso: `${yr}-${mm}-${String(dd).padStart(2, "0")}`,
            rest: text.slice(m[0].length).trim()
          };
        }
      }
      // E. Fecha corta numérica DD/MM o DD-MM
      m = text.match(/^([0-2]?\d|3[01])\s*[\/\-]\s*(0?[1-9]|1[0-2])(?:\s+|$)/);
      if (m) {
        const dd = Number(m[1]), mm = Number(m[2]);
        if (dd >= 1 && dd <= 31 && mm >= 1 && mm <= 12) {
          return {
            iso: `${fallbackYear}-${String(mm).padStart(2, "0")}-${String(dd).padStart(2, "0")}`,
            rest: text.slice(m[0].length).trim()
          };
        }
      }
      return null;
    };

    const extractLeadingDate = (line) => {
      const direct = matchDateAtStart(line);
      if (direct) return direct;
      // Permitir N° de operación / correlativo al inicio de la fila antes de la fecha (ej. "000701  15/12/26  COMPRA...")
      const prefixOp = line.match(/^(\d{1,12})\s+(.+)$/);
      if (prefixOp) {
        const afterPrefix = matchDateAtStart(prefixOp[2]);
        if (afterPrefix) return afterPrefix;
      }
      return null;
    };

    // Extraer tokens monetarios y guiones de columna vacía ("-") con posiciones exactas
    const extractTrailingNumbers = (rest) => {
      const cleanRest = rest
        .replace(/\b\d{1,2}\.?\d{3}\.?\d{3}-[0-9kK]\b/g, " ")
        .replace(/(\d)\s*([.,])\s*(\d{2,3})\b/g, "$1$2$3");

      // Combinar detección de montos y guiones de columna vacía rodeados de espacios
      const tokenRe = /(?:^|\s)([-–—])(?=\s|$)|([+-]?)\s*(US\$|USD|CLP|EUR|\$|€)?\s*([0-9]{1,3}(?:[.,][0-9]{3})+(?:[.,][0-9]{1,2})?|[0-9]+(?:[.,][0-9]{1,2})?)([+-]?)/g;
      const matches = [];
      let m;
      while ((m = tokenRe.exec(cleanRest)) !== null) {
        if (m[1]) {
          // Guion de columna vacía ("-")
          const dashOffset = m[0].indexOf(m[1]);
          const startIdx = m.index + dashOffset;
          matches.push({
            value: 0,
            isZero: true,
            isDash: true,
            sign: null,
            hasCurrencyOrThousands: false,
            index: startIdx,
            endIndex: startIdx + m[1].length,
            raw: m[1]
          });
          continue;
        }
        const rawDigits = m[4];
        const isZero = /^0+(?:[.,]0+)?$/.test(rawDigits);
        const parsed = isZero ? 0 : parsearNumeroMonetarioComprobante(rawDigits);
        if (parsed === null && !isZero) continue;

        // Validar que el signo "-" no haya sido un guion suelto separado por >= 2 espacios
        let sign = null;
        if (m[5] === "-") sign = "-";
        else if (m[5] === "+") sign = "+";
        else if (m[2] === "-" || m[2] === "+") {
          sign = m[2];
        }

        const hasCurrencyOrThousands = Boolean(m[3]) || /[.,]\d{3}\b/.test(rawDigits) || /[.,]\d{2}$/.test(rawDigits);
        matches.push({
          value: parsed,
          isZero,
          isDash: false,
          sign,
          hasCurrencyOrThousands,
          index: m.index,
          endIndex: m.index + m[0].length,
          raw: m[0]
        });
      }
      return { cleanRest, matches };
    };

    const parseMovementFromLine = (l, dateInfo, currentRunningBalance) => {
      const { cleanRest, matches } = extractTrailingNumbers(dateInfo.rest);
      const nonZeroMatches = matches.filter(x => !x.isZero && !x.isDash && x.value > 0);
      if (nonZeroMatches.length === 0) return null;

      // Agrupar exclusivamente los tokens numéricos/guiones contiguos del bloque derecho (sin texto alfabético intermedio)
      const lastNumIdx = matches.map(x => !x.isDash).lastIndexOf(true);
      if (lastNumIdx < 0) return null;

      const rightCluster = [matches[lastNumIdx]];
      for (let k = lastNumIdx - 1; k >= 0; k--) {
        const prev = matches[k];
        const next = rightCluster[0];
        const between = cleanRest.slice(prev.endIndex, next.startIndex);
        if (/[a-zA-ZÀ-ÿ]/.test(between)) break;
        // Evitar incluir un número pequeño precedido por "LOCAL ", "CUOTA ", "N° "
        const beforePrev = cleanRest.slice(Math.max(0, prev.index - 16), prev.index);
        if (!prev.isDash && !prev.hasCurrencyOrThousands && nonMoneyPrefixRe.test(beforePrev)) break;
        rightCluster.unshift(prev);
      }

      const tail = rightCluster.slice(-3);
      let amount = null;
      let explicitSign = null;
      let balanceAfter = null;
      let firstMoneyIndex = tail[0].index;

      if (tail.length >= 3 && (tail[0].isZero || tail[1].isZero) && !(tail[0].isZero && tail[1].isZero) && !tail[2].isDash) {
        // Patrón clásico 3 columnas: CARGO | ABONO | SALDO (con 0 o "-" en la columna vacía)
        const cargoTok = tail[0];
        const abonoTok = tail[1];
        const saldoTok = tail[2];
        balanceAfter = saldoTok.sign === "-" ? -saldoTok.value : saldoTok.value;
        if (!cargoTok.isZero) {
          amount = cargoTok.value;
          explicitSign = "-";
        } else {
          amount = abonoTok.value;
          explicitSign = "+";
        }
        firstMoneyIndex = cargoTok.index;
      } else {
        const rightNonDash = rightCluster.filter(x => !x.isDash);
        if (rightNonDash.length >= 2) {
          const prevTok = rightNonDash[rightNonDash.length - 2];
          const lastTok = rightNonDash[rightNonDash.length - 1];
          const candAmount = prevTok.value;
          const candBalance = lastTok.sign === "-" ? -lastTok.value : lastTok.value;

          let isAmountAndBalance = false;
          if (currentRunningBalance !== null && !prevTok.isZero) {
            if (Math.abs((currentRunningBalance - candAmount) - candBalance) <= 1.5 ||
                Math.abs((currentRunningBalance + candAmount) - candBalance) <= 1.5) {
              isAmountAndBalance = true;
            }
          }
          if (!isAmountAndBalance && !prevTok.isZero && !lastTok.sign && !prevTok.sign &&
              (prevTok.hasCurrencyOrThousands || lastTok.hasCurrencyOrThousands || candBalance > candAmount)) {
            isAmountAndBalance = true;
          }

          if (isAmountAndBalance) {
            amount = candAmount;
            explicitSign = prevTok.sign;
            balanceAfter = candBalance;
            firstMoneyIndex = prevTok.index;
          } else {
            const target = rightNonDash.filter(x => !x.isZero && x.value > 0).pop() || nonZeroMatches[nonZeroMatches.length - 1];
            amount = target.value;
            explicitSign = target.sign;
            firstMoneyIndex = target.index;
          }
        } else {
          const target = nonZeroMatches[nonZeroMatches.length - 1];
          amount = target.value;
          explicitSign = target.sign;
          firstMoneyIndex = target.index;
        }
      }

      if (!amount || amount <= 0) return null;

      let description = cleanRest.slice(0, firstMoneyIndex)
        .replace(/^\d{4,12}\s+/, "") // limpiar N° de operación inicial en descripción
        .replace(/[\s\-:|]+$/g, "")
        .trim();
      if (!description) {
        description = dateInfo.rest.replace(/[0-9.,$+\-]+/g, " ").replace(/\s+/g, " ").trim() || "Movimiento bancario";
      }

      // Determinar Cargo ("expense") vs Abono ("income")
      let type = "expense";
      let typeConfirmed = false;
      if (explicitSign === "-") {
        type = "expense";
        typeConfirmed = true;
      } else if (explicitSign === "+") {
        type = "income";
        typeConfirmed = true;
      } else if (currentRunningBalance !== null && balanceAfter !== null) {
        const diffSub = Math.abs((currentRunningBalance - amount) - balanceAfter);
        const diffAdd = Math.abs((currentRunningBalance + amount) - balanceAfter);
        if (diffAdd < diffSub && diffAdd <= 1.5) {
          type = "income";
          typeConfirmed = true;
        } else if (diffSub <= 1.5) {
          type = "expense";
          typeConfirmed = true;
        } else {
          type = incomeKeywordRe.test(description) && !expenseKeywordRe.test(description) ? "income" : "expense";
        }
      } else {
        type = incomeKeywordRe.test(description) && !expenseKeywordRe.test(description) ? "income" : "expense";
      }

      return {
        date: dateInfo.iso,
        description,
        amount: normalizarMontoMoneda(amount),
        type,
        typeConfirmed,
        balanceAfter,
        rawLine: l
      };
    };

    const movimientosBanco = [];
    let runningBalance = saldoInicial;

    for (let i = 0; i < lineas.length; i++) {
      const l = lineas[i];
      if (skipLineRe.test(l)) continue;

      const dateInfo = extractLeadingDate(l);
      if (!dateInfo) continue;

      let parsedRow = dateInfo.rest ? parseMovementFromLine(l, dateInfo, runningBalance) : null;

      // Soporte para movimientos envueltos en 2 líneas visuales (ej. descripción en línea 1 y monto en línea 2)
      if (!parsedRow && i + 1 < lineas.length) {
        const nextLine = lineas[i + 1];
        if (nextLine && !skipLineRe.test(nextLine) && !extractLeadingDate(nextLine)) {
          const combinedRest = `${dateInfo.rest} ${nextLine}`.trim();
          const combinedRow = parseMovementFromLine(`${l} ${nextLine}`, { iso: dateInfo.iso, rest: combinedRest }, runningBalance);
          if (combinedRow) {
            parsedRow = combinedRow;
            i++;
          }
        }
      }

      if (!parsedRow) continue;

      if (parsedRow.balanceAfter !== null) {
        runningBalance = parsedRow.balanceAfter;
      } else if (runningBalance !== null) {
        runningBalance = parsedRow.type === "income"
          ? (runningBalance + parsedRow.amount)
          : (runningBalance - parsedRow.amount);
      }

      movimientosBanco.push({
        id: `BANK-${movimientosBanco.length + 1}`,
        date: parsedRow.date,
        description: parsedRow.description,
        amount: parsedRow.amount,
        type: parsedRow.type,
        balanceAfter: parsedRow.balanceAfter,
        rawLine: parsedRow.rawLine,
        _typeConfirmed: parsedRow.typeConfirmed
      });
    }

    // Post-pasada de verificación por saldo corriente (soporta cartolas ascendentes y descendentes como BancoEstado)
    if (movimientosBanco.length >= 2) {
      const isDescending = movimientosBanco[0].date > movimientosBanco[movimientosBanco.length - 1].date;
      for (let k = 0; k < movimientosBanco.length; k++) {
        const row = movimientosBanco[k];
        if (row._typeConfirmed || row.balanceAfter === null) continue;
        const prevChron = isDescending ? movimientosBanco[k + 1] : movimientosBanco[k - 1];
        if (!prevChron || prevChron.balanceAfter === null) continue;
        const prevBal = prevChron.balanceAfter;
        const diffAdd = Math.abs((prevBal + row.amount) - row.balanceAfter);
        const diffSub = Math.abs((prevBal - row.amount) - row.balanceAfter);
        if (diffAdd < diffSub && diffAdd <= 1.5) {
          row.type = "income";
        } else if (diffSub <= 1.5) {
          row.type = "expense";
        }
      }
    }

    // Limpiar propiedad interna auxiliar
    movimientosBanco.forEach(m => { delete m._typeConfirmed; });

    // Si aún no teníamos periodMonth (o no había encabezado explícito), inferir del mes mayoritario de los movimientos
    if ((!headerPeriodMonth && movimientosBanco.length > 0 && !optionMonth) || (!periodMonth && movimientosBanco.length > 0)) {
      const monthCounts = {};
      movimientosBanco.forEach(m => {
        const ym = m.date.slice(0, 7);
        monthCounts[ym] = (monthCounts[ym] || 0) + 1;
      });
      periodMonth = Object.entries(monthCounts).sort((a, b) => b[1] - a[1])[0][0];
    }

    let totalCargosBanco = 0;
    let totalAbonosBanco = 0;
    movimientosBanco.forEach(m => {
      if (m.type === "income") totalAbonosBanco += m.amount;
      else totalCargosBanco += m.amount;
    });

    return {
      bancoDetectado,
      periodMonth: periodMonth || null,
      periodoDetectado: periodMonth || null,
      saldoInicial,
      saldoFinal,
      movimientosBanco,
      movimientos: movimientosBanco,
      totalCargosBanco: normalizarMontoMoneda(totalCargosBanco),
      totalAbonosBanco: normalizarMontoMoneda(totalAbonosBanco)
    };
  }

  /**
   * Concilia 1 a 1 los movimientos del PDF bancario contra los movimientos registrados en la app para una cuenta y mes (Spec 072 / RF-2).
   * @param {Object} params
   * @returns {Object} Resultado completo con conciliados, soloEnBanco, soloEnApp y resumen
   */
  function conciliarMovimientosBancarios(params = {}) {
    const {
      account = null,
      month = null,
      bankMovements = [],
      appTransactions = [],
      saldoFinalBanco = null,
      toleranceDays = 3,
      amountTolerance = 0.01
    } = params;

    const accountId = account ? account.id : null;
    const targetMonth = (month && /^\d{4}-\d{2}$/.test(month)) ? month : null;
    const maxDayLag = Math.max(0, Number(toleranceDays) || 0);
    const amtTol = Math.max(0.00000001, Number(amountTolerance) || 0.01);

    const toDayMs = (isoStr) => {
      const m = String(isoStr || "").match(/^(\d{4})-(\d{2})-(\d{2})/);
      if (!m) return null;
      return Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
    };

    const tokenize = (str) => new Set(
      String(str || "")
        .toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/[^a-z0-9\s]/g, " ")
        .split(/\s+/)
        .filter(w => w.length >= 3)
    );

    const textSimilarity = (a, b) => {
      const setA = tokenize(a);
      const setB = tokenize(b);
      if (setA.size === 0 || setB.size === 0) return 0;
      let shared = 0;
      setA.forEach(w => { if (setB.has(w)) shared++; });
      return shared / Math.max(setA.size, setB.size);
    };

    // Normalizar movimientos de la app que impactan esta cuenta específica
    const appEntriesAll = [];
    (Array.isArray(appTransactions) ? appTransactions : []).forEach(tx => {
      if (!tx || typeof tx !== "object" || !accountId) return;
      const dateStr = String(tx.date || "").slice(0, 10);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return;

      if (tx.isSplit && Array.isArray(tx.splitLines)) {
        if (tx.accountId === accountId) {
          appEntriesAll.push({
            id: tx.id,
            date: dateStr,
            amount: normalizarMontoMoneda(tx.amount),
            direction: tx.type === "income" ? "income" : "expense",
            description: tx.description || "Movimiento Split",
            supplier: tx.supplier || "",
            category: tx.category || "Varios (Split)",
            txRef: tx
          });
        } else {
          tx.splitLines.forEach((line, idx) => {
            if (line && line.targetAccountId === accountId) {
              appEntriesAll.push({
                id: `${tx.id}#${idx + 1}`,
                txId: tx.id,
                date: dateStr,
                amount: normalizarMontoMoneda(line.amount),
                direction: "income",
                description: line.description || tx.description || "Partida Split",
                supplier: tx.supplier || "",
                category: line.category || tx.category || "",
                txRef: tx
              });
            }
          });
        }
      } else if (tx.type === "expense" && tx.accountId === accountId) {
        appEntriesAll.push({
          id: tx.id,
          date: dateStr,
          amount: normalizarMontoMoneda(tx.amount),
          direction: "expense",
          description: tx.description || "",
          supplier: tx.supplier || "",
          category: tx.category || "",
          txRef: tx
        });
      } else if (tx.type === "income" && tx.accountId === accountId) {
        appEntriesAll.push({
          id: tx.id,
          date: dateStr,
          amount: normalizarMontoMoneda(tx.amount),
          direction: "income",
          description: tx.description || "",
          supplier: tx.supplier || "",
          category: tx.category || "",
          txRef: tx
        });
      } else if (tx.type === "transfer") {
        if (tx.accountId === accountId) {
          appEntriesAll.push({
            id: tx.id,
            date: dateStr,
            amount: normalizarMontoMoneda(tx.amount),
            direction: "expense",
            description: tx.description || "Transferencia enviada",
            supplier: tx.supplier || "",
            category: tx.category || "Transferencia",
            txRef: tx
          });
        } else if (tx.toAccountId === accountId) {
          const credited = (tx.toAmount !== undefined && tx.toAmount !== null && !isNaN(Number(tx.toAmount)))
            ? Number(tx.toAmount)
            : Number(tx.amount);
          appEntriesAll.push({
            id: tx.id,
            date: dateStr,
            amount: normalizarMontoMoneda(credited),
            direction: "income",
            description: tx.description || "Transferencia recibida",
            supplier: tx.supplier || "",
            category: tx.category || "Transferencia",
            txRef: tx
          });
        }
      }
    });

    // Filtrar al mes seleccionado (con ventana de bordes ±maxDayLag para cruces de fin de mes)
    let monthStartMs = null;
    let monthEndMs = null;
    if (targetMonth) {
      const [yr, mo] = targetMonth.split("-").map(Number);
      monthStartMs = Date.UTC(yr, mo - 1, 1);
      monthEndMs = Date.UTC(yr, mo, 0);
    }

    const bankList = (Array.isArray(bankMovements) ? bankMovements : []).filter(m => {
      if (!m || !m.date || !(Number(m.amount) > 0)) return false;
      if (!targetMonth) return true;
      return String(m.date).slice(0, 7) === targetMonth;
    });

    const appEntriesInWindow = appEntriesAll.filter(e => {
      if (!targetMonth) return true;
      const ms = toDayMs(e.date);
      if (ms === null) return false;
      const lagMs = maxDayLag * 86400000;
      return ms >= (monthStartMs - lagMs) && ms <= (monthEndMs + lagMs);
    });

    const usedAppIds = new Set();
    const matchedBankIds = new Set();
    const conciliados = [];

    const findBestAppMatch = (bankMov, exactDateOnly) => {
      const bankMs = toDayMs(bankMov.date);
      if (bankMs === null) return null;

      let best = null;
      for (const appEntry of appEntriesInWindow) {
        if (usedAppIds.has(appEntry.id)) continue;
        if (appEntry.direction !== bankMov.type) continue;
        if (Math.abs(appEntry.amount - bankMov.amount) > amtTol) continue;

        const appMs = toDayMs(appEntry.date);
        if (appMs === null) continue;
        const dayDiff = Math.round(Math.abs(bankMs - appMs) / 86400000);

        if (exactDateOnly && dayDiff !== 0) continue;
        if (!exactDateOnly && (dayDiff === 0 || dayDiff > maxDayLag)) continue;

        const sim = textSimilarity(bankMov.description, `${appEntry.description} ${appEntry.supplier}`);
        const score = (100 - dayDiff * 10) + sim * 20;

        if (!best || score > best.score) {
          best = { appEntry, dayDiff, similarity: Number(sim.toFixed(2)), score };
        }
      }
      return best;
    };

    // Pasada 1: Coincidencias exactas (mismo día + mismo monto + mismo sentido)
    bankList.forEach(bankMov => {
      const hit = findBestAppMatch(bankMov, true);
      if (hit) {
        usedAppIds.add(hit.appEntry.id);
        matchedBankIds.add(bankMov.id);
        conciliados.push({
          bankMovement: bankMov,
          appTransaction: hit.appEntry,
          dayDiff: 0,
          matchType: "exact",
          similarity: hit.similarity
        });
      }
    });

    // Pasada 2: Coincidencias por tolerancia de fecha bancaria (±1 a ±toleranceDays)
    if (maxDayLag > 0) {
      bankList.forEach(bankMov => {
        if (matchedBankIds.has(bankMov.id)) return;
        const hit = findBestAppMatch(bankMov, false);
        if (hit) {
          usedAppIds.add(hit.appEntry.id);
          matchedBankIds.add(bankMov.id);
          conciliados.push({
            bankMovement: bankMov,
            appTransaction: hit.appEntry,
            dayDiff: hit.dayDiff,
            matchType: "date_tolerance",
            similarity: hit.similarity
          });
        }
      });
    }

    const soloEnBanco = bankList.filter(b => !matchedBankIds.has(b.id));
    // Solo en App: únicamente movimientos estrictamente dentro del targetMonth que no fueron conciliados
    const soloEnApp = appEntriesInWindow.filter(e => {
      if (usedAppIds.has(e.id)) return false;
      if (targetMonth && e.date.slice(0, 7) !== targetMonth) return false;
      return true;
    });

    let totalCargosBanco = 0, totalAbonosBanco = 0;
    bankList.forEach(m => { if (m.type === "income") totalAbonosBanco += m.amount; else totalCargosBanco += m.amount; });

    const appStrictMonth = appEntriesAll.filter(e => !targetMonth || e.date.slice(0, 7) === targetMonth);
    let totalCargosApp = 0, totalAbonosApp = 0;
    appStrictMonth.forEach(e => { if (e.direction === "income") totalAbonosApp += e.amount; else totalCargosApp += e.amount; });

    const netoBanco = normalizarMontoMoneda(totalAbonosBanco - totalCargosBanco);
    const netoApp = normalizarMontoMoneda(totalAbonosApp - totalCargosApp);
    const diferenciaNeta = normalizarMontoMoneda(netoBanco - netoApp);

    const porcentajeConciliacion = bankList.length > 0
      ? Math.round((conciliados.length / bankList.length) * 100)
      : (soloEnApp.length === 0 ? 100 : 0);

    const diferenciaSaldoFinal = (saldoFinalBanco !== null && saldoFinalBanco !== undefined && account)
      ? normalizarMontoMoneda(Number(saldoFinalBanco) - Number(account.currentBalance || 0))
      : null;

    const estadoConciliacion = (soloEnBanco.length === 0 && soloEnApp.length === 0 && bankList.length > 0)
      ? "conciliada"
      : "con_diferencias";

    return {
      conciliados,
      soloEnBanco,
      soloEnApp,
      resumen: {
        totalBanco: bankList.length,
        totalApp: appStrictMonth.length,
        cantidadConciliados: conciliados.length,
        cantidadSoloEnBanco: soloEnBanco.length,
        cantidadSoloEnApp: soloEnApp.length,
        porcentajeConciliacion,
        totalCargosBanco: normalizarMontoMoneda(totalCargosBanco),
        totalAbonosBanco: normalizarMontoMoneda(totalAbonosBanco),
        netoBanco,
        totalCargosApp: normalizarMontoMoneda(totalCargosApp),
        totalAbonosApp: normalizarMontoMoneda(totalAbonosApp),
        netoApp,
        diferenciaNeta,
        saldoFinalBanco: saldoFinalBanco !== null && saldoFinalBanco !== undefined ? Number(saldoFinalBanco) : null,
        saldoAppActual: account ? normalizarMontoMoneda(account.currentBalance || 0) : null,
        diferenciaSaldoFinal,
        estadoConciliacion
      }
    };
  }

  /**
   * Exporta el resultado de conciliación bancaria en formato CSV listo para Excel (Spec 072 / RF-3).
   * @param {Object} resultado
   * @param {Object} [account]
   * @param {string} [month]
   * @returns {string}
   */
  function exportarConciliacionCSV(resultado, account = {}, month = "") {
    const esc = (v) => `"${String(v === undefined || v === null ? "" : v).replace(/"/g, '""')}"`;
    const rows = [
      ["Cuenta", account?.name || "", "Moneda", account?.currency || "", "Periodo", month || ""].map(esc).join(","),
      ["Estado", "Fecha Banco", "Fecha App", "Tipo", "Descripción Banco", "Descripción App", "Monto", "Observación"].map(esc).join(",")
    ];

    (resultado?.conciliados || []).forEach(c => {
      const b = c.bankMovement || {};
      const a = c.appTransaction || {};
      const obs = c.matchType === "exact" ? "Coincidencia exacta" : `Desfase bancario (${c.dayDiff}d)`;
      rows.push([
        "CONCILIADO",
        b.date || "",
        a.date || "",
        b.type === "income" ? "Abono" : "Cargo",
        b.description || "",
        a.description || "",
        b.amount ?? "",
        obs
      ].map(esc).join(","));
    });

    (resultado?.soloEnBanco || []).forEach(b => {
      rows.push([
        "SOLO EN BANCO",
        b.date || "",
        "",
        b.type === "income" ? "Abono" : "Cargo",
        b.description || "",
        "",
        b.amount ?? "",
        "Faltante en la aplicación"
      ].map(esc).join(","));
    });

    (resultado?.soloEnApp || []).forEach(a => {
      rows.push([
        "SOLO EN APP",
        "",
        a.date || "",
        a.direction === "income" ? "Abono" : "Cargo",
        "",
        a.description || "",
        a.amount ?? "",
        "Sin respaldo en el PDF del banco"
      ].map(esc).join(","));
    });

    if (resultado?.resumen) {
      rows.push("");
      rows.push([
        "RESUMEN",
        `Conciliación: ${resultado.resumen.porcentajeConciliacion ?? 0}%`,
        `Diferencia Neta: ${resultado.resumen.diferenciaNeta ?? 0}`
      ].map(esc).join(","));
    }

    return "\uFEFF" + rows.join("\r\n");
  }

  // ========================================================
  // SPEC 073: GRÁFICO DE TORTA PARA DISTRIBUCIÓN DE GASTOS
  // ========================================================
  const PALETA_GRAFICO_TORTA_GASTOS = [
    "#10b981", // Esmeralda
    "#3b82f6", // Azul
    "#f59e0b", // Ámbar
    "#f43f5e", // Coral / Rosa
    "#8b5cf6", // Violeta
    "#06b6d4", // Cian
    "#f97316", // Naranja
    "#ec4899", // Magenta
    "#14b8a6", // Verde Azulado
    "#64748b"  // Pizarra (Otros)
  ];

  /**
   * Calcula los sectores geométricos (SVG) para el gráfico de torta de gastos del Dashboard (Spec 073).
   * @param {Object<string, number>} categoryExpenses Mapa { [categoria]: monto }
   * @param {Object} [options] { maxSlices, radius, cx, cy, palette }
   * @returns {{ total: number, categoryCount: number, slices: Array<Object> }}
   */
  function calcularDatosGraficoTortaGastos(categoryExpenses, options = {}) {
    const maxSlices = Math.max(2, Number(options.maxSlices) || 7);
    const radius = Number(options.radius) || 92;
    const cx = Number(options.cx) || 110;
    const cy = Number(options.cy) || 110;
    const palette = Array.isArray(options.palette) && options.palette.length > 0
      ? options.palette
      : PALETA_GRAFICO_TORTA_GASTOS;

    if (!categoryExpenses || typeof categoryExpenses !== "object") {
      return { total: 0, categoryCount: 0, slices: [] };
    }

    const entries = Object.entries(categoryExpenses)
      .map(([category, rawAmt]) => ({
        category: String(category || "Otros").trim() || "Otros",
        amount: Number(rawAmt)
      }))
      .filter((item) => Number.isFinite(item.amount) && item.amount > 0)
      .sort((a, b) => b.amount - a.amount);

    const total = entries.reduce((sum, item) => sum + item.amount, 0);
    if (total <= 0 || entries.length === 0) {
      return { total: 0, categoryCount: 0, slices: [] };
    }

    let consolidated = entries.map((e) => ({ ...e, isOthers: false, groupedCount: 1 }));
    if (consolidated.length > maxSlices) {
      const keepCount = maxSlices - 1;
      const head = consolidated.slice(0, keepCount);
      const tail = consolidated.slice(keepCount);
      const tailSum = tail.reduce((sum, item) => sum + item.amount, 0);
      consolidated = [
        ...head,
        {
          category: "Otros gastos",
          amount: tailSum,
          isOthers: true,
          groupedCount: tail.length
        }
      ];
    }

    const degToRad = (deg) => ((deg - 90) * Math.PI) / 180;
    const roundCoord = (n) => Number(n.toFixed(2));
    let currentAngle = 0;

    const slices = consolidated.map((item, idx) => {
      const ratio = item.amount / total;
      const sweep = ratio * 360;
      const startAngle = Number(currentAngle.toFixed(4));
      const endAngle = idx === consolidated.length - 1 ? 360 : Number((currentAngle + sweep).toFixed(4));
      const midAngle = (startAngle + endAngle) / 2;
      currentAngle = endAngle;

      const percentage = Math.round(ratio * 1000) / 10;
      const isFullCircle = consolidated.length === 1 || ratio >= 0.9999;
      const color = item.isOthers ? "#64748b" : palette[idx % (palette.length - 1 || 1)];

      let pathD = "";
      if (isFullCircle) {
        const topY = roundCoord(cy - radius);
        const botY = roundCoord(cy + radius);
        pathD = `M ${cx} ${topY} A ${radius} ${radius} 0 1 1 ${cx} ${botY} A ${radius} ${radius} 0 1 1 ${cx} ${topY} Z`;
      } else {
        const startRad = degToRad(startAngle);
        const endRad = degToRad(endAngle);
        const x1 = roundCoord(cx + radius * Math.cos(startRad));
        const y1 = roundCoord(cy + radius * Math.sin(startRad));
        const x2 = roundCoord(cx + radius * Math.cos(endRad));
        const y2 = roundCoord(cy + radius * Math.sin(endRad));
        const largeArc = sweep > 180 ? 1 : 0;
        pathD = `M ${cx} ${cy} L ${x1} ${y1} A ${radius} ${radius} 0 ${largeArc} 1 ${x2} ${y2} Z`;
      }

      const labelRadius = isFullCircle ? 0 : radius * 0.63;
      const midRad = degToRad(midAngle);
      const labelX = roundCoord(cx + labelRadius * Math.cos(midRad));
      const labelY = roundCoord(cy + labelRadius * Math.sin(midRad));

      return {
        index: idx,
        category: item.category,
        amount: item.amount,
        percentage,
        color,
        startAngle,
        endAngle,
        midAngle,
        pathD,
        labelX,
        labelY,
        isFullCircle,
        isOthers: Boolean(item.isOthers),
        groupedCount: item.groupedCount
      };
    });

      return {
      total,
      categoryCount: entries.length,
      slices
    };
  }

  // ========================================================
  // SPEC 074: FORMATO UNIFICADO DE MOVIMIENTOS (FORMATO ANEXO)
  // ========================================================
  const MESES_NATURALES_ES = [
    "enero", "febrero", "marzo", "abril", "mayo", "junio",
    "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"
  ];
  const MESES_NATURALES_EN = [
    "January", "February", "March", "April", "May", "June",
    "July", "August", "September", "October", "November", "December"
  ];

  /**
   * Formatea una fecha contable en formato natural sin desfase horario ("21 de diciembre", "27 de noviembre").
   * Si pertenece a un año distinto al año de referencia, incluye el año explícito.
   * @param {string} isoStr Fecha ISO o YYYY-MM-DD
   * @param {string} [locale="es-ES"]
   * @param {number|null} [referenceYear=null]
   * @returns {string}
   */
  function formatearFechaNaturalMovimiento(isoStr, locale = "es-ES", referenceYear = null) {
    if (!isoStr) return "—";
    const match = String(isoStr).trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (!match) return formatearFechaCalendario(isoStr, locale);

    const year = parseInt(match[1], 10);
    const monthIdx = parseInt(match[2], 10) - 1;
    const day = parseInt(match[3], 10);
    if (monthIdx < 0 || monthIdx > 11 || day < 1 || day > 31) {
      return formatearFechaCalendario(isoStr, locale);
    }

    const refYear = Number.isFinite(Number(referenceYear)) && Number(referenceYear) > 0
      ? Number(referenceYear)
      : new Date().getFullYear();
    const isEn = String(locale || "").toLowerCase().startsWith("en");

    if (isEn) {
      const mName = MESES_NATURALES_EN[monthIdx];
      return year !== refYear ? `${mName} ${day}, ${year}` : `${mName} ${day}`;
    }

    const mName = MESES_NATURALES_ES[monthIdx];
    return year !== refYear ? `${day} de ${mName} de ${year}` : `${day} de ${mName}`;
  }

  /**
   * Resuelve icono circular, color semántico y la jerarquía de 3 líneas del Formato Anexo (Spec 074):
   * - Línea 1 izq: Categoría / Cuenta Contable (primaryTitle) | der: Monto con color y signo
   * - Línea 2 izq: Cuenta financiera (accountLine)            | der: Fecha natural
   * - Línea 3 izq: Proveedor / Beneficiario o Concepto (detailLine)
   * @param {Object} tx Movimiento
   * @param {Array<Object>} [accounts=[]] Catálogo de cuentas
   * @param {Object} [options={}] { contextAccount, isAbonoOverride }
   */
  function resolverEstiloVisualMovimiento(tx, accounts = [], options = {}) {
    const safeTx = tx || {};
    const accList = Array.isArray(accounts) ? accounts : [];
    const contextAccount = options.contextAccount || null;
    const isSplit = Boolean(safeTx.isSplit && Array.isArray(safeTx.splitLines) && safeTx.splitLines.length > 0);
    const isIncome = safeTx.type === "income";
    const isTransfer = safeTx.type === "transfer";

    const originAcc = accList.find(a => a && a.id === safeTx.accountId) || contextAccount || null;
    const destAcc = safeTx.toAccountId ? accList.find(a => a && a.id === safeTx.toAccountId) : null;

    // 1. Línea 1 izquierda: Categoría / Cuenta Contable
    const primaryTitle = isTransfer
      ? "Transferencia"
      : (isSplit
        ? (safeTx.category || "Varios (Split)")
        : (safeTx.category || (isIncome ? "Ingreso" : "Gasto")));

    // 2. Línea 2 izquierda: Cuenta financiera
    const accountLine = (isTransfer && destAcc)
      ? `${originAcc ? originAcc.name : "Cuenta"} → ${destAcc.name}`
      : (originAcc ? originAcc.name : (safeTx.accountName || "Cuenta"));

    // 3. Línea 3 izquierda: Proveedor / Beneficiario y/o descripción
    const supplierClean = String(safeTx.supplier || "").trim();
    const descClean = String(safeTx.description || "").trim();
    let detailLine = "";
    if (supplierClean && descClean) {
      const sLow = supplierClean.toLowerCase();
      const dLow = descClean.toLowerCase();
      if (dLow === sLow || dLow === `pago ${sLow}` || dLow.includes(sLow)) {
        detailLine = supplierClean;
      } else {
        detailLine = `${supplierClean} · ${descClean}`;
      }
    } else {
      detailLine = supplierClean || descClean || "";
    }

    // 4. Icono y color circular semántico según categoría / tipo
    const catNorm = `${primaryTitle} ${detailLine}`
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase();

    let icon = "receipt";
    let bgColor = "#38bdf8"; // Sky blue por defecto

    if (isSplit) {
      icon = "split";
      bgColor = "#7c3aed"; // Violeta
    } else if (isTransfer) {
      icon = "arrow-left-right";
      bgColor = "#3b82f6"; // Azul
    } else if (isIncome) {
      if (/(interes|dividendo|rendimiento|inversion|rentabilidad)/.test(catNorm)) {
        icon = "percent";
        bgColor = "#f5b82e"; // Amarillo / Dorado (igual a referencia)
      } else if (/(sueldo|salario|nomina|remuneracion|honorario)/.test(catNorm)) {
        icon = "briefcase";
        bgColor = "#10b981"; // Esmeralda
      } else {
        icon = "trending-up";
        bgColor = "#10b981";
      }
    } else {
      if (/(casa|jardin|hogar|vivienda|arriendo|alquiler|hipoteca|mobiliario|ferreteria|sodimax|homecenter)/.test(catNorm)) {
        icon = "home";
        bgColor = "#38bdf8"; // Celeste (igual a referencia)
      } else if (/(supermercado|alimentacion|comida|restaurante|cafe|mercado|despensa|lider|jumbo|tottus)/.test(catNorm)) {
        icon = "shopping-cart";
        bgColor = "#f97316"; // Naranja
      } else if (/(transporte|combustible|bencina|gasolina|auto|uber|taxi|peaje|metro|viaje|vuelo)/.test(catNorm)) {
        icon = "car";
        bgColor = "#6366f1"; // Índigo
      } else if (/(salud|farmacia|medicina|medico|clinica|doctor|hospital|dental)/.test(catNorm)) {
        icon = "heart-pulse";
        bgColor = "#f43f5e"; // Rosa
      } else if (/(servicio|luz|agua|gas|internet|telefono|electricidad|enel|entel|movistar|wom)/.test(catNorm)) {
        icon = "zap";
        bgColor = "#eab308"; // Ámbar
      } else if (/(educacion|colegio|universidad|curso|libro)/.test(catNorm)) {
        icon = "graduation-cap";
        bgColor = "#a855f7"; // Púrpura
      } else if (/(entretenimiento|ocio|cine|netflix|spotify|suscripcion|streaming|juego)/.test(catNorm)) {
        icon = "film";
        bgColor = "#ec4899"; // Magenta
      } else if (/(regalo|vestuario|ropa|compra|tecnologia|calzado|tienda)/.test(catNorm)) {
        icon = "shopping-bag";
        bgColor = "#14b8a6"; // Teal
      } else if (/(banco|comision|impuesto|seguro|tarjeta|financ)/.test(catNorm)) {
        icon = "landmark";
        bgColor = "#64748b"; // Pizarra
      } else {
        icon = "receipt";
        bgColor = "#38bdf8";
      }
    }

    // 5. Signo y color del monto
    let signPrefix = "-";
    let amountColorClass = "text-rose-600 dark:text-rose-500";
    if (options.isAbonoOverride === true) {
      signPrefix = "";
      amountColorClass = "text-emerald-600 dark:text-emerald-400";
    } else if (options.isAbonoOverride === false) {
      signPrefix = "-";
      amountColorClass = "text-rose-600 dark:text-rose-500";
    } else if (isIncome) {
      signPrefix = "";
      amountColorClass = "text-emerald-600 dark:text-emerald-400";
    } else if (isTransfer) {
      signPrefix = "↔ ";
      amountColorClass = "text-blue-600 dark:text-blue-400";
    }

    const showVerifiedBadge = Boolean(
      safeTx.reconciledFromPdf || safeTx.invoicePdf || (!isIncome && !isTransfer)
    );

    return {
      icon,
      bgColor,
      primaryTitle,
      accountLine,
      detailLine,
      signPrefix,
      amountColorClass,
      showVerifiedBadge
    };
  }

  // ========================================================
  // SPEC 076: SERIE HISTÓRICA DE SALDO DIARIO DE CUENTA (ÚLTIMOS N DÍAS)
  // ========================================================
  /**
   * Reconstruye la evolución diaria del saldo de una cuenta durante los últimos N días,
   * generando coordenadas y trazos SVG listos para renderizado responsivo sin dependencias.
   * @param {Object} account Cuenta financiera { id, initialBalance, currentBalance, currency, type }
   * @param {Array<Object>} transactions Transacciones completas
   * @param {Object} [options={}] { days = 30, endDate = null, locale = "es-ES", width = 640, height = 190 }
   */
  function calcularSerieSaldoCuentaUltimosDias(account, transactions = [], options = {}) {
    const days = Math.max(2, Math.min(365, Math.round(Number(options.days) || 30)));
    const width = Number(options.width) || 640;
    const height = Number(options.height) || 190;
    const padLeft = 14;
    const padRight = 14;
    const padTop = 18;
    const padBottom = 26;
    const locale = options.locale || "es-ES";

    const endDateRaw = (options.endDate && /^\d{4}-\d{2}-\d{2}/.test(String(options.endDate)))
      ? String(options.endDate).slice(0, 10)
      : obtenerFechaLocalISO();

    const [ey, em, ed] = endDateRaw.split("-").map(Number);
    const endUtcMs = Date.UTC(ey, em - 1, ed, 12, 0, 0);
    const DAY_MS = 86400000;

    const formatUtcDay = (ms) => {
      const d = new Date(ms);
      const y = d.getUTCFullYear();
      const m = String(d.getUTCMonth() + 1).padStart(2, "0");
      const day = String(d.getUTCDate()).padStart(2, "0");
      return `${y}-${m}-${day}`;
    };

    const dateKeys = [];
    for (let i = days - 1; i >= 0; i--) {
      dateKeys.push(formatUtcDay(endUtcMs - i * DAY_MS));
    }
    const startDateIso = dateKeys[0];
    const endDateIso = dateKeys[dateKeys.length - 1];

    const currency = account?.currency || "CLP";
    let runningBalance = Number(account?.initialBalance || 0);
    const dailyDeltas = Object.create(null);

    const txs = Array.isArray(transactions) ? transactions : [];
    const accId = account?.id;

    if (accId) {
      txs.forEach((tx) => {
        if (!tx || typeof tx !== "object") return;
        const rawDate = String(tx.date || "").slice(0, 10);
        if (!/^\d{4}-\d{2}-\d{2}$/.test(rawDate)) return;
        if (rawDate > endDateIso) return;

        let delta = 0;
        const amt = Number(tx.amount || 0);

        if (tx.isSplit && Array.isArray(tx.splitLines)) {
          if (tx.accountId === accId) delta -= amt;
          tx.splitLines.forEach((line) => {
            if (line && line.targetAccountId === accId) {
              delta += Number(line.amount || 0);
            }
          });
        } else if (tx.type === "expense" && tx.accountId === accId) {
          delta -= amt;
        } else if (tx.type === "income" && tx.accountId === accId) {
          delta += amt;
        } else if (tx.type === "transfer") {
          if (tx.accountId === accId) delta -= amt;
          if (tx.toAccountId === accId) {
            const credited = tx.toAmount !== undefined && tx.toAmount !== null && !isNaN(Number(tx.toAmount))
              ? Number(tx.toAmount)
              : amt;
            delta += credited;
          }
        }

        if (delta === 0) return;
        if (rawDate < startDateIso) {
          runningBalance += delta;
        } else {
          dailyDeltas[rawDate] = (dailyDeltas[rawDate] || 0) + delta;
        }
      });
    }

    const rawPoints = dateKeys.map((day) => {
      const delta = Number(dailyDeltas[day] || 0);
      runningBalance = normalizarMontoMoneda(runningBalance + delta, currency);
      return {
        date: day,
        label: formatearFechaNaturalMovimiento(day, locale, ey),
        balance: runningBalance,
        delta: normalizarMontoMoneda(delta, currency)
      };
    });

    const balances = rawPoints.map((p) => p.balance);
    const minBalance = Math.min(...balances);
    const maxBalance = Math.max(...balances);
    const startBalance = rawPoints[0]?.balance ?? 0;
    const endBalance = rawPoints[rawPoints.length - 1]?.balance ?? 0;
    const periodDelta = normalizarMontoMoneda(endBalance - startBalance, currency);

    const plotW = width - padLeft - padRight;
    const plotH = height - padTop - padBottom;
    const baselineY = Number((height - padBottom).toFixed(2));
    const range = maxBalance - minBalance;
    const yPad = range > 0 ? range * 0.1 : 1;
    const yMin = range > 0 ? minBalance - yPad : minBalance - 1;
    const yMax = range > 0 ? maxBalance + yPad : maxBalance + 1;

    const round2 = (n) => Number(n.toFixed(2));
    const mapY = (val) => {
      if (range === 0) return round2(padTop + plotH * 0.45);
      const norm = (val - yMin) / (yMax - yMin);
      return round2(padTop + plotH * (1 - norm));
    };

    const stepX = rawPoints.length > 1 ? plotW / (rawPoints.length - 1) : 0;
    const points = rawPoints.map((p, idx) => ({
      ...p,
      index: idx,
      x: round2(padLeft + idx * stepX),
      y: mapY(p.balance)
    }));

    const linePathD = points
      .map((p, i) => `${i === 0 ? "M" : "L"} ${p.x} ${p.y}`)
      .join(" ");
    const firstPt = points[0];
    const lastPt = points[points.length - 1];
    const areaPathD = (firstPt && lastPt)
      ? `${linePathD} L ${lastPt.x} ${baselineY} L ${firstPt.x} ${baselineY} Z`
      : "";

    const zeroLineY = (minBalance < 0 && maxBalance > 0) ? mapY(0) : null;

    return {
      days,
      startDate: startDateIso,
      endDate: endDateIso,
      points,
      minBalance,
      maxBalance,
      startBalance,
      endBalance,
      periodDelta,
      linePathD,
      areaPathD,
      baselineY,
      zeroLineY,
      viewBoxWidth: width,
      viewBoxHeight: height
    };
  }

  // ========================================================
  // SPEC 077: TARJETAS DE CRÉDITO — FECHA DE CORTE, IMPUTACIÓN MENSUAL Y AJUSTE HISTÓRICO
  // ========================================================
  function obtenerDiasEnMes(year, month1Based) {
    return new Date(Date.UTC(year, month1Based, 0)).getUTCDate();
  }

  function formatearAnioMes(year, month1Based) {
    return `${year}-${String(month1Based).padStart(2, "0")}`;
  }

  function formatearFechaISO(year, month1Based, day) {
    return `${year}-${String(month1Based).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  }

  /**
   * Determina el mes contable / de facturación ("YYYY-MM") al que corresponde un movimiento,
   * respetando la fecha de corte (`cutoffDay`) si pertenece a una tarjeta de crédito (Spec 077 / RF-2).
   * - Compras en día <= corte: pertenecen al mes actual.
   * - Compras en día > corte: se imputan al mes siguiente.
   * @param {Object} tx
   * @param {Array<Object>} [accounts=[]]
   * @returns {string} "YYYY-MM" o ""
   */
  function normalizarDiaCalendario(rawDate) {
    if (!rawDate) return "";
    const str = String(rawDate).trim();
    const iso = str.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
    if (iso) {
      return `${iso[1]}-${String(iso[2]).padStart(2, "0")}-${String(iso[3]).padStart(2, "0")}`;
    }
    const dmy = str.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})/);
    if (dmy) {
      return `${dmy[3]}-${String(dmy[2]).padStart(2, "0")}-${String(dmy[1]).padStart(2, "0")}`;
    }
    return str.slice(0, 10);
  }

  /**
   * Asigna la fecha de corte conocida por defecto para tarjetas que aún no tienen `cutoffDay`
   * configurado (ej. Tarjeta Crédito Itaú -> día 25), sin sobrescribir cambios manuales del usuario (Spec 077).
   * @param {Array<Object>} accounts
   * @returns {{ accounts: Array<Object>, mutated: boolean }}
   */
  function aplicarCortePorDefectoTarjetas(accounts = []) {
    if (!Array.isArray(accounts)) return { accounts: [], mutated: false };
    let mutated = false;
    const updated = accounts.map((acc) => {
      if (!acc || typeof acc !== "object") return acc;
      if (acc.type === "credit_card") {
        const hasValidCutoff = Number.isInteger(parseInt(acc.cutoffDay, 10)) &&
          parseInt(acc.cutoffDay, 10) >= 1 &&
          parseInt(acc.cutoffDay, 10) <= 31;
        const isItauCard = acc.id === "ACC-1795380893795-188" || /ita[uú]/i.test(String(acc.name || ""));
        if (!hasValidCutoff && isItauCard) {
          mutated = true;
          return {
            ...acc,
            cutoffDay: 25,
            updatedAt: acc.updatedAt || new Date().toISOString()
          };
        }
      }
      return acc;
    });
    return { accounts: updated, mutated };
  }

  function obtenerMesImputacionMovimiento(tx, accounts = []) {
    if (!tx || !tx.date) return "";
    const normDay = normalizarDiaCalendario(tx.date);
    const match = normDay.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!match) return String(tx.date).slice(0, 7);

    const year = parseInt(match[1], 10);
    const month = parseInt(match[2], 10);
    const day = parseInt(match[3], 10);

    if (tx.type === "transfer") {
      return formatearAnioMes(year, month);
    }

    const accList = Array.isArray(accounts) ? accounts : [];
    const acc = accList.find(a => a && a.id === tx.accountId);
    const cutoffDay = acc && acc.type === "credit_card" ? parseInt(acc.cutoffDay, 10) : NaN;

    if (Number.isInteger(cutoffDay) && cutoffDay >= 1 && cutoffDay <= 31) {
      const effectiveCutoff = Math.min(cutoffDay, obtenerDiasEnMes(year, month));
      if (day > effectiveCutoff) {
        const nextMonth = month === 12 ? 1 : month + 1;
        const nextYear = month === 12 ? year + 1 : year;
        return formatearAnioMes(nextYear, nextMonth);
      }
    }

    return formatearAnioMes(year, month);
  }

  /**
   * Calcula para una Tarjeta de Crédito:
   * - fechaUltimoCorte y fechaProximoCorte según cutoffDay (1..31)
   * - montoActual: saldo neto generado DESPUÉS del último corte (ciclo abierto actual)
   * - montoAntesCorte: saldo pendiente ANTES o EN el último corte (mes pasado / facturado)
   * - montoTotal: sumatoria exacta de montoActual + montoAntesCorte (= saldo histórico de la tarjeta)
   * Los pagos/abonos posteriores al corte cancelan primero la deuda previa al corte (orden FIFO).
   * @param {Object} account
   * @param {Array<Object>} [transactions=[]]
   * @param {Object} [options={}] { referenceDate?: string }
   */
  function calcularSaldosCorteTarjeta(account, transactions = [], options = {}) {
    const currency = account?.currency || "CLP";
    const refRaw = (options.referenceDate && /^\d{4}-\d{2}-\d{2}/.test(String(options.referenceDate)))
      ? String(options.referenceDate).slice(0, 10)
      : obtenerFechaLocalISO();
    const [ry, rm, rd] = refRaw.split("-").map(Number);

    const parsedCut = parseInt(account?.cutoffDay, 10);
    const hasCutoffDay = Number.isInteger(parsedCut) && parsedCut >= 1 && parsedCut <= 31;

    let fechaUltimoCorte = "";
    let fechaProximoCorte = "";

    if (hasCutoffDay) {
      const effCurrent = Math.min(parsedCut, obtenerDiasEnMes(ry, rm));
      if (rd >= effCurrent) {
        fechaUltimoCorte = formatearFechaISO(ry, rm, effCurrent);
        const ny = rm === 12 ? ry + 1 : ry;
        const nm = rm === 12 ? 1 : rm + 1;
        fechaProximoCorte = formatearFechaISO(ny, nm, Math.min(parsedCut, obtenerDiasEnMes(ny, nm)));
      } else {
        const py = rm === 1 ? ry - 1 : ry;
        const pm = rm === 1 ? 12 : rm - 1;
        fechaUltimoCorte = formatearFechaISO(py, pm, Math.min(parsedCut, obtenerDiasEnMes(py, pm)));
        fechaProximoCorte = formatearFechaISO(ry, rm, effCurrent);
      }
    } else {
      // Sin fecha de corte configurada: toma fin del mes anterior como último corte
      const py = rm === 1 ? ry - 1 : ry;
      const pm = rm === 1 ? 12 : rm - 1;
      fechaUltimoCorte = formatearFechaISO(py, pm, obtenerDiasEnMes(py, pm));
      fechaProximoCorte = formatearFechaISO(ry, rm, obtenerDiasEnMes(ry, rm));
    }

    const baseInitial = normalizarSaldoInicialCuenta(account?.type || "credit_card", account?.initialBalance || 0);
    let preCutoffNet = baseInitial;
    let postCutoffCharges = 0;
    let postCutoffPayments = 0;
    let cantidadAntesCorte = 0;
    let cantidadDespuesCorte = 0;

    const accId = account?.id;
    const txs = Array.isArray(transactions) ? transactions : [];

    if (accId) {
      txs.forEach((tx) => {
        if (!tx || typeof tx !== "object") return;
        const txDate = normalizarDiaCalendario(tx.date);
        const amt = Number(tx.amount || 0);
        let delta = 0;

        if (tx.isSplit && Array.isArray(tx.splitLines)) {
          if (tx.accountId === accId) delta -= amt;
          tx.splitLines.forEach((line) => {
            if (line && line.targetAccountId === accId) {
              delta += Number(line.amount || 0);
            }
          });
        } else if (tx.type === "expense" && tx.accountId === accId) {
          delta -= amt;
        } else if (tx.type === "income" && tx.accountId === accId) {
          delta += amt;
        } else if (tx.type === "transfer") {
          if (tx.accountId === accId) delta -= amt;
          if (tx.toAccountId === accId) {
            const credited = tx.toAmount !== undefined && tx.toAmount !== null && !isNaN(Number(tx.toAmount))
              ? Number(tx.toAmount)
              : amt;
            delta += credited;
          }
        }

        if (delta === 0) return;

        if (!txDate || txDate <= fechaUltimoCorte) {
          preCutoffNet += delta;
          cantidadAntesCorte++;
        } else {
          if (delta < 0) {
            postCutoffCharges += delta;
          } else {
            postCutoffPayments += delta;
          }
          cantidadDespuesCorte++;
        }
      });
    }

    // Aplicar abonos/pagos posteriores al corte primero a la deuda cerrada antes del corte (FIFO)
    const unpaidPreDebt = preCutoffNet < 0 ? -preCutoffNet : 0;
    const appliedToPre = Math.min(postCutoffPayments, unpaidPreDebt);
    const remainingPostPayments = postCutoffPayments - appliedToPre;

    const montoAntesCorte = normalizarMontoMoneda(preCutoffNet + appliedToPre, currency);
    const montoActual = normalizarMontoMoneda(postCutoffCharges + remainingPostPayments, currency);
    const montoTotal = normalizarMontoMoneda(montoAntesCorte + montoActual, currency);

    return {
      hasCutoffDay,
      cutoffDay: hasCutoffDay ? parsedCut : null,
      fechaUltimoCorte,
      fechaProximoCorte,
      montoAntesCorte,
      montoActual,
      montoTotal,
      cantidadAntesCorte,
      cantidadDespuesCorte
    };
  }

  /**
   * Ajusta y sanea los saldos de todas las cuentas (especialmente tarjetas de crédito)
   * de acuerdo con su saldo inicial normalizado y el histórico completo de movimientos (Spec 077 / RF-4).
   * @param {Array<Object>} accounts
   * @param {Array<Object>} transactions
   * @returns {{ accounts: Array<Object>, adjustedCount: number, changes: Array<Object> }}
   */
  function ajustarSaldosTarjetasDesdeHistorico(accounts = [], transactions = []) {
    if (!Array.isArray(accounts)) return { accounts: [], adjustedCount: 0, changes: [] };

    const normalized = accounts.map((acc) => {
      if (!acc || typeof acc !== "object") return acc;
      if (acc.type === "credit_card") {
        const normInit = normalizarSaldoInicialCuenta("credit_card", acc.initialBalance || 0);
        return { ...acc, initialBalance: normInit };
      }
      return { ...acc };
    });

    const recalculated = recalcularBalancesCuentas(normalized, transactions);
    const changes = [];

    recalculated.forEach((rec, idx) => {
      const orig = accounts[idx];
      if (!orig || !rec) return;
      const balDiff = Math.abs(Number(rec.currentBalance || 0) - Number(orig.currentBalance || 0));
      const initDiff = Math.abs(Number(rec.initialBalance || 0) - Number(orig.initialBalance || 0));
      if (balDiff > 1e-8 || initDiff > 1e-8) {
        if (orig.type === "credit_card") {
          changes.push({
            id: rec.id,
            name: rec.name,
            previousBalance: Number(orig.currentBalance || 0),
            newBalance: Number(rec.currentBalance || 0)
          });
        }
        rec.updatedAt = new Date().toISOString();
      }
    });

    return {
      accounts: recalculated,
      adjustedCount: changes.length,
      changes
    };
  }

  /**
   * Compacta un listado de transacciones para cumplir con la cuota de localStorage
   * podando progresivamente los comprobantes PDF (`invoicePdf`) de los movimientos
   * más antiguos primero, sin eliminar jamás ningún registro de transacción (Spec 079).
   * @param {Array<Object>} transactions
   * @param {number} [maxBytes=3200000]
   * @returns {{ transactions: Array<Object>, prunedPdfCount: number }}
   */
  function compactarTransaccionesParaStorage(transactions = [], maxBytes = 3200000) {
    if (!Array.isArray(transactions)) {
      return { transactions: [], prunedPdfCount: 0 };
    }
    const limit = Number.isFinite(Number(maxBytes)) ? Math.max(0, Number(maxBytes)) : 3200000;
    const cloned = transactions.map((t) => (t && typeof t === "object" ? { ...t } : t));

    if (limit > 0 && JSON.stringify(cloned).length <= limit) {
      return { transactions: cloned, prunedPdfCount: 0 };
    }

    const parseTs = (val) => {
      if (!val) return 0;
      const ms = new Date(val).getTime();
      return Number.isFinite(ms) ? ms : 0;
    };

    const candidates = [];
    cloned.forEach((tx, idx) => {
      if (tx && typeof tx === "object" && typeof tx.invoicePdf === "string" && tx.invoicePdf.length > 0) {
        candidates.push({
          idx,
          dateMs: parseTs(tx.date),
          updatedMs: parseTs(tx.updatedAt)
        });
      }
    });

    // Ordenar más antiguos primero (fecha ascendente, luego updatedAt ascendente, luego índice descendente)
    candidates.sort((a, b) => {
      if (a.dateMs !== b.dateMs) return a.dateMs - b.dateMs;
      if (a.updatedMs !== b.updatedMs) return a.updatedMs - b.updatedMs;
      return b.idx - a.idx;
    });

    let prunedPdfCount = 0;
    for (let i = 0; i < candidates.length; i++) {
      if (limit > 0 && JSON.stringify(cloned).length <= limit) break;
      cloned[candidates[i].idx].invoicePdf = null;
      prunedPdfCount++;
    }

    return {
      transactions: cloned,
      prunedPdfCount
    };
  }

  return {
    recalcularBalancesCuentas,
    compactarTransaccionesParaStorage,
    calcularPatrimonioNeto,
    calcularBalanceMes,
    PALETA_GRAFICO_TORTA_GASTOS,
    calcularDatosGraficoTortaGastos,
    formatearFechaNaturalMovimiento,
    resolverEstiloVisualMovimiento,
    calcularSerieSaldoCuentaUltimosDias,
    obtenerMesImputacionMovimiento,
    aplicarCortePorDefectoTarjetas,
    calcularSaldosCorteTarjeta,
    ajustarSaldosTarjetasDesdeHistorico,
    calcularEjecucionPresupuesto,
    validarTransaccion,
    aplicarTransaccionEnCuentas,
    validarNuevaCuenta,
    crearCuentaObjeto,
    validarMovimientoSplit,
    aplicarMovimientoSplitEnCuentas,
    validarPresupuesto,
    calcularGastoCategoriaMes,
    sincronizarPresupuestosConTransacciones,
    validarMetaAhorro,
    calcularProgresoMeta,
    aplicarAporteMeta,
    validarBackupJSON,
    obtenerFechaLocalISO,
    normalizarFechaContable,
    formatearFechaCalendario,
    ordenarTransaccionesPorFecha,
    ordenarTransacciones,
    filtrarTransacciones,
    generarTransaccionesCSV,
    obtenerMovimientosDeCuenta,
    resolverCuentaContextoMovimiento,
    calcularResumenCuenta,
    clasificarPlanDeCuentas,
    normalizarProveedor,
    canonicalizarNombreProveedor,
    crearProveedorObjeto,
    deduplicarProveedores,
    buscarProveedorPorNombre,
    asociarProveedorConCuenta,
    resolverActualizacionProveedor,
    extraerProveedoresDesdeTransacciones,
    generarNombreComprobante,
    parsearFechaComprobante,
    parsearMontoComprobante,
    inferirProveedorComprobante,
    inferirMedioPagoComprobante,
    inferirCategoriaComprobante,
    extraerDatosDesdeTextoComprobante,
    validarEdicionCuenta,
    normalizarSaldoInicialCuenta,
    puedeEliminarCuenta,
    purgarMovimientosDeCuenta,
    CURRENCIES_CATALOG_GLOBAL,
    CURRENCIES_BASE,
    esMonedaCrypto,
    obtenerDecimalesMoneda,
    normalizarMontoMoneda,
    formatearInputDecimal,
    obtenerMonedaBase,
    establecerMonedaBase,
    validarMoneda,
    calcularConversionMoneda,
    CATALOGO_PLAN_CUENTAS_PERSONAL_BASE,
    obtenerCatalogoPlanCuentas,
    calcularResumenPlanCuentas,
    validarCuentaPlan,
    puedeEliminarCuentaPlan,
    obtenerCategoriasDesdePlan,
    resolverCategoriaPlan,
    resolverValorSelectorCategoria,
    resolverAccionesCrudCuentaContable,
    generarSiguienteCodigoSubcuenta,
    fusionarEstadoContable,
    sanearWorkspaceParaNube,
    generarBalanceGeneral,
    generarEstadoResultados,
    generarReporteCSV,
    parsearEstadoCuentaBancario,
    conciliarMovimientosBancarios,
    exportarConciliacionCSV,
    validarCredencialesAuth,
    traducirErrorFirebaseAuth,
    construirPayloadAuth,
    construirPayloadEmailVerification,
    extraerSesionAuth,
    esTokenExpirado,
    puedeAccederApp,
    crearEstadoInicialLimpio,
    purgarDatosDemoLocales,
    filtrarCuentasFinancieras,
    obtenerClaveStorage,
    sanearCuentasPlanNominales,
    clonarMovimiento
  };
});
