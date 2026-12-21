/**
 * i18n.js — Módulo de Internacionalización y Terminología Neutra para ContaPro (Spec 062)
 * Soporta Español Neutro Internacional ("es") e Inglés ("en").
 * Compatible con navegador (window.ContaPersonal.I18n) y Node.js (module.exports).
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else {
    root.ContaPersonal = root.ContaPersonal || {};
    root.ContaPersonal.I18n = factory();
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {

  const SUPPORTED_LANGUAGES = [
    { code: "es", label: "Español (Neutro Internacional)" },
    { code: "en", label: "English (International)" }
  ];

  const TRANSLATIONS = {
    es: {
      // Navegación
      "nav.dashboard": "Dashboard Patrimonial",
      "nav.accounts": "Cuentas & Billeteras",
      "nav.chartOfAccounts": "Plan de Cuentas",
      "nav.transactions": "Movimientos",
      "nav.reconciliation": "Conciliación Bancaria",
      "nav.budgets": "Presupuestos & Metas",
      "nav.reports": "Reportes Contables",
      "nav.settings": "Configuración",
      "nav.sync": "Sincronizar",
      "nav.newTx": "Nuevo Movimiento",
      "nav.menu": "Menú",

      // Títulos y subtítulos de vistas
      "view.dashboard.title": "Dashboard Patrimonial",
      "view.dashboard.subtitle": "Resumen de patrimonio neto, ingresos y gastos",
      "view.accounts.title": "Cuentas & Billeteras",
      "view.accounts.subtitle": "Gestión de bancos, efectivo, tarjetas y ahorros",
      "view.accountDetail.title": "Detalle de Cuenta",
      "view.accountDetail.subtitle": "Historial completo de movimientos y resumen de cuenta",
      "view.chartOfAccounts.title": "Plan de Cuentas",
      "view.chartOfAccounts.subtitle": "Catálogo contable estructurado bajo estándar internacional (IFRS)",
      "view.transactions.title": "Libro de Movimientos",
      "view.transactions.subtitle": "Historial de ingresos, gastos y transferencias",
      "view.budgets.title": "Presupuestos & Metas",
      "view.budgets.subtitle": "Límites de gasto mensual y objetivos de ahorro personal",
      "view.reports.title": "Reportes Contables",
      "view.reports.subtitle": "Balance General Clasificado y Estado de Resultados (IFRS)",
      "view.settings.title": "Configuración y Respaldos",
      "view.settings.subtitle": "Moneda base, idioma, respaldos y sincronización en la nube",
      "view.currencies.title": "Monedas y Tasas de Cambio",
      "view.currencies.subtitle": "Administración de moneda base y tipos de cambio",
      "view.suppliers.title": "Directorio de Proveedores",
      "view.suppliers.subtitle": "Comercios frecuentes y cuentas contables asociadas",

      // KPIs Dashboard
      "kpi.netWorth": "Patrimonio Neto Total",
      "kpi.monthIncome": "Ingresos del Mes",
      "kpi.monthExpense": "Gastos del Mes",
      "kpi.savingsRate": "Tasa de Ahorro",
      "kpi.assetsVsDebt": "Activos vs Deudas",
      "kpi.incomeSub": "Salarios y servicios",
      "kpi.expenseSub": "Gastos cotidianos",
      "kpi.savingsSub": "Balance neto del mes",
      "dash.budgetStatus": "Estado de Presupuestos Mensuales",
      "dash.viewBudgets": "Ver presupuestos →",
      "dash.expenseDist": "Distribución de Gastos",
      "dash.currentMonth": "Mes Actual",
      "dash.recentTx": "Últimos Movimientos",
      "dash.viewAll": "Ver todos →",

      // Preferencias Regionales
      "settings.regional.title": "Preferencias Regionales (Moneda Base e Idioma)",
      "settings.regional.subtitle": "Personaliza tu moneda principal de consolidación y el idioma de la aplicación",
      "settings.regional.baseCurrencyLabel": "Moneda Base Principal",
      "settings.regional.baseCurrencyHint": "Todas las métricas, reportes y el patrimonio neto se consolidan en esta moneda.",
      "settings.regional.languageLabel": "Idioma de la Aplicación",
      "settings.regional.languageHint": "Alterna entre Español Neutro Internacional e Inglés al instante.",

      // Botones comunes
      "btn.exportCsv": "Exportar CSV",
      "btn.backToSettings": "Volver a Configuración",
      "btn.newCurrency": "Nueva Moneda",
      "btn.newAccount": "Nueva Cuenta",
      "btn.save": "Guardar",
      "btn.cancel": "Cancelar",

      // Clases contables
      "class.1": "ACTIVOS",
      "class.2": "PASIVOS",
      "class.3": "PATRIMONIO NETO",
      "class.4": "INGRESOS",
      "class.5": "GASTOS"
    },

    en: {
      // Navigation
      "nav.dashboard": "Dashboard",
      "nav.accounts": "Accounts & Wallets",
      "nav.chartOfAccounts": "Chart of Accounts",
      "nav.transactions": "Transactions",
      "nav.reconciliation": "Bank Reconciliation",
      "nav.budgets": "Budgets & Goals",
      "nav.reports": "Financial Reports",
      "nav.settings": "Settings",
      "nav.sync": "Sync",
      "nav.newTx": "New Transaction",
      "nav.menu": "Menu",

      // View Titles & Subtitles
      "view.dashboard.title": "Dashboard",
      "view.dashboard.subtitle": "Overview of net worth, income and expenses",
      "view.accounts.title": "Accounts & Wallets",
      "view.accounts.subtitle": "Manage banks, cash, credit cards and savings",
      "view.accountDetail.title": "Account Detail",
      "view.accountDetail.subtitle": "Full transaction history and account summary",
      "view.chartOfAccounts.title": "Chart of Accounts",
      "view.chartOfAccounts.subtitle": "Structured personal accounting catalog (IFRS standard)",
      "view.transactions.title": "Transactions Ledger",
      "view.transactions.subtitle": "History of income, expenses and transfers",
      "view.budgets.title": "Budgets & Savings Goals",
      "view.budgets.subtitle": "Monthly spending limits and personal savings targets",
      "view.reports.title": "Financial Reports",
      "view.reports.subtitle": "Classified Balance Sheet & Income Statement (IFRS)",
      "view.settings.title": "Settings & Backups",
      "view.settings.subtitle": "Base currency, language, backups and cloud sync",
      "view.currencies.title": "Currencies & Exchange Rates",
      "view.currencies.subtitle": "Base currency and multi-currency exchange rates",
      "view.suppliers.title": "Merchants & Payees",
      "view.suppliers.subtitle": "Frequent merchants and linked expense accounts",

      // Dashboard KPIs
      "kpi.netWorth": "Total Net Worth",
      "kpi.monthIncome": "Monthly Income",
      "kpi.monthExpense": "Monthly Expenses",
      "kpi.savingsRate": "Savings Rate",
      "kpi.assetsVsDebt": "Assets vs Liabilities",
      "kpi.incomeSub": "Salary & services",
      "kpi.expenseSub": "Living expenses",
      "kpi.savingsSub": "Monthly net balance",
      "dash.budgetStatus": "Monthly Budgets Status",
      "dash.viewBudgets": "View budgets →",
      "dash.expenseDist": "Expense Breakdown",
      "dash.currentMonth": "Current Month",
      "dash.recentTx": "Recent Transactions",
      "dash.viewAll": "View all →",

      // Regional Preferences
      "settings.regional.title": "Regional Preferences (Base Currency & Language)",
      "settings.regional.subtitle": "Choose your primary reporting currency and display language",
      "settings.regional.baseCurrencyLabel": "Primary Base Currency",
      "settings.regional.baseCurrencyHint": "All net worth metrics, totals and financial reports consolidate into this currency.",
      "settings.regional.languageLabel": "App Language",
      "settings.regional.languageHint": "Switch instantly between Neutral Spanish and English.",

      // Common buttons
      "btn.exportCsv": "Export CSV",
      "btn.backToSettings": "Back to Settings",
      "btn.newCurrency": "New Currency",
      "btn.newAccount": "New Account",
      "btn.save": "Save",
      "btn.cancel": "Cancel",

      // Account Classes
      "class.1": "ASSETS",
      "class.2": "LIABILITIES",
      "class.3": "EQUITY",
      "class.4": "INCOME",
      "class.5": "EXPENSES"
    }
  };

  // Traducción de cuentas base del sistema (por ID o código base) para idioma inglés
  const SYSTEM_ACCOUNT_NAMES_EN = {
    "P-1-1-01": "Cash on Hand",
    "P-1-1-02": "Checking & Debit Bank Accounts",
    "P-1-1-03": "Digital Wallets (Apps)",
    "P-1-2-01": "Savings Funds & Term Deposits",
    "P-1-2-02": "Financial Investments & Mutual Funds",
    "P-1-3-01": "Real Estate & Primary Home",
    "P-1-3-02": "Vehicles & Personal Mobility",
    "P-1-3-03": "Technology & Equipment",
    "P-1-3-04": "Home Furniture & Appliances",
    "P-2-1-01": "Credit Cards",
    "P-2-1-02": "Credit Lines & Overdrafts",
    "P-2-1-03": "Personal & Family Loans",
    "P-2-2-01": "Mortgages",
    "P-2-2-02": "Auto & Consumer Loans",
    "P-3-1-01": "Opening Net Equity",
    "P-3-2-01": "Accumulated Savings & Retained Surplus",
    "P-3-2-02": "Current Period Net Result",
    "P-4-1-01": "Salary & Wages",
    "P-4-1-02": "Professional Fees & Freelance",
    "P-4-1-03": "Bonuses & Commissions",
    "P-4-2-01": "Investment Returns & Interest",
    "P-4-2-02": "Rental Income",
    "P-4-3-01": "Other Income & Refunds",
    "P-5-1-01": "Housing & Utilities (Rent, Power, Water, Gas)",
    "P-5-2-01": "Food & Groceries",
    "P-5-3-01": "Transport & Fuel",
    "P-5-4-01": "Health & Wellness (Insurance, Pharmacy, Sports)",
    "P-5-5-01": "Education & Courses",
    "P-5-6-01": "Leisure, Dining & Entertainment",
    "P-5-6-02": "Clothing & Personal Care",
    "P-5-7-01": "Bank Fees, Commissions & Interest"
  };

  function normalizarIdioma(lang) {
    const code = String(lang || "es").toLowerCase().trim().slice(0, 2);
    return TRANSLATIONS[code] ? code : "es";
  }

  function t(key, lang = "es", fallback = "") {
    const code = normalizarIdioma(lang);
    const dict = TRANSLATIONS[code] || TRANSLATIONS.es;
    if (dict[key] !== undefined) return dict[key];
    if (TRANSLATIONS.es[key] !== undefined) return TRANSLATIONS.es[key];
    return fallback || key;
  }

  function traducirNombreCuenta(acc, lang = "es") {
    if (!acc || typeof acc !== "object") return "";
    const code = normalizarIdioma(lang);
    if (code === "es") return acc.name || "";
    // Solo traducir cuentas del sistema no renombradas manualmente por el usuario
    if (acc.isSystem && acc.id && SYSTEM_ACCOUNT_NAMES_EN[acc.id]) {
      return SYSTEM_ACCOUNT_NAMES_EN[acc.id];
    }
    return acc.name || "";
  }

  function aplicarIdiomaDOM(lang = "es") {
    if (typeof document === "undefined") return;
    const code = normalizarIdioma(lang);
    document.documentElement.lang = code;
    document.querySelectorAll("[data-i18n]").forEach((el) => {
      const key = el.getAttribute("data-i18n");
      if (!key) return;
      const val = t(key, code);
      if (val && val !== key) {
        el.textContent = val;
      }
    });
    const settingsNavSpan = document.querySelector('#sidebar button[data-nav-view="settings"] span');
    if (settingsNavSpan) {
      settingsNavSpan.textContent = t("nav.settings", code);
    }
  }

  return {
    SUPPORTED_LANGUAGES,
    TRANSLATIONS,
    SYSTEM_ACCOUNT_NAMES_EN,
    normalizarIdioma,
    t,
    traducirNombreCuenta,
    aplicarIdiomaDOM
  };
});
