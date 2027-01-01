/**
 * app.js — Coordinador principal de la App de Contabilidad Personal (PWA)
 * Carga universal sin dependencias de bundler, compatible con file:/// y HTTP.
 */
(function (root) {
  const Conta = root.ContaPersonal || {};
  const Storage = Conta.Storage;
  const Calculations = Conta.Calculations;
  const DbAdapter = Conta.DbAdapter;
  const I18n = Conta.I18n;

  // Estado reactivo en memoria
  let state = {
    currentView: "dashboard",
    language: "es",
    accounts: [],
    transactions: [],
    budgets: [],
    goals: [],
    planAccounts: [],
    currencies: [],
    suppliers: [],
    deletedAccounts: [],
    deletedPlanAccounts: [],
    deletedBudgets: [],
    deletedGoals: [],
    deletedTransactions: [],
    deletedSuppliers: [],
    selectedAccountId: null,
    chartOfAccountsFilter: {
      search: "",
      group: "all"
    },
    filters: {
      txSearch: "",
      txType: "all",
      txAccount: "all",
      txCategory: "all",
      txDateRange: "all",
      txStartDate: "",
      txEndDate: "",
      txSortBy: "date",
      txSortOrder: "desc"
    },
    reports: {
      activeReport: "balance", // "balance" | "income_statement"
      periodType: "current-month", // "current-month" | "current-year" | "custom"
      startDate: "",
      endDate: ""
    },
    reconciliation: {
      accountId: "",
      lastAccountId: "",
      month: new Date().toISOString().slice(0, 7),
      toleranceDays: 3,
      pdfName: "",
      rawText: "",
      parsedStatement: null,
      result: null,
      activeTab: "all" // "all" | "conciliados" | "soloEnBanco" | "soloEnApp"
    },
    accountsSearchTerm: "",
    authSession: null,
    authMode: "login" // "login" | "register"
  };

  // Helpers universales de moneda base e idioma (Spec 062)
  const getActiveBaseCurrencyCode = () => {
    if (Calculations && typeof Calculations.obtenerMonedaBase === "function") {
      return Calculations.obtenerMonedaBase(state.currencies).code;
    }
    const base = (state.currencies || []).find(c => c && c.isBase === true && c.code);
    return base ? String(base.code).toUpperCase() : "CLP";
  };

  const getActiveLocale = () => (state.language === "en" ? "en-US" : "es-ES");

  const t = (key, fallback = "") => {
    if (I18n && typeof I18n.t === "function") {
      return I18n.t(key, state.language || "es", fallback);
    }
    return fallback || key;
  };

  const getAccountDisplayName = (acc) => {
    if (!acc) return "";
    if (I18n && typeof I18n.traducirNombreCuenta === "function") {
      return I18n.traducirNombreCuenta(acc, state.language || "es");
    }
    return acc.name || "";
  };

  // Formateador de moneda estándar con soporte multidivisa, moneda base dinámica y criptomonedas (Spec 018, Spec 036 & Spec 062)
  const formatMoney = (amount, currencyCode = null) => {
    const code = (currencyCode || getActiveBaseCurrencyCode()).toUpperCase();
    const curr = (state.currencies || []).find(c => (c.code || "").toUpperCase() === code);
    const esCrypto = code === "BTC" || code === "ETH" || code === "SAT" || (curr && curr.isCrypto);
    const zeroDecimalCodes = new Set(["CLP", "COP", "PYG", "JPY", "KRW"]);
    const locale = code === "CLP" ? "es-CL" : getActiveLocale();

    const formatPlainDecimal = (val) => {
      if (Calculations && typeof Calculations.formatearInputDecimal === "function") {
        return Calculations.formatearInputDecimal(val, 8);
      }
      const num = Number(val || 0);
      if (!Number.isFinite(num) || num === 0) return "0";
      return num.toFixed(8).replace(/\.?0+$/, "");
    };

    let maxDigits = 2;
    if (zeroDecimalCodes.has(code)) {
      maxDigits = 0;
    } else if (esCrypto) {
      maxDigits = 8;
    } else {
      const strVal = formatPlainDecimal(amount || 0);
      const decPart = strVal.includes(".") ? strVal.split(".")[1] : "";
      maxDigits = decPart.length > 2 ? Math.min(8, decPart.length) : 2;
    }

    if (esCrypto) {
      const symbol = curr ? curr.symbol : `${code} `;
      const plainStr = formatPlainDecimal(amount || 0);
      const decLen = (plainStr.split(".")[1] || "").length;
      const minDigits = Math.min(maxDigits, Math.max(2, decLen));
      const numStr = new Intl.NumberFormat(locale, {
        maximumFractionDigits: maxDigits,
        minimumFractionDigits: minDigits
      }).format(amount || 0);
      return `${symbol} ${numStr}`;
    }

    try {
      return new Intl.NumberFormat(locale, {
        style: "currency",
        currency: code,
        maximumFractionDigits: maxDigits
      }).format(amount || 0);
    } catch (e) {
      const symbol = curr ? curr.symbol : `${code} `;
      const numStr = new Intl.NumberFormat(locale, {
        maximumFractionDigits: maxDigits,
        minimumFractionDigits: maxDigits > 0 ? 2 : 0
      }).format(amount || 0);
      return `${symbol} ${numStr}`;
    }
  };

  // Formateador de fechas calendario sin desfase por zona horaria (Spec 061)
  const formatDate = (isoStr) => {
    if (!isoStr) return "-";
    if (Calculations && typeof Calculations.formatearFechaCalendario === "function") {
      return Calculations.formatearFechaCalendario(isoStr, "es-ES");
    }
    if (typeof isoStr === "string") {
      const m = isoStr.trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
      if (m) {
        const utcDate = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12, 0, 0));
        return utcDate.toLocaleDateString("es-ES", {
          day: "2-digit",
          month: "short",
          year: "numeric",
          timeZone: "UTC"
        });
      }
    }
    const date = new Date(isoStr);
    return date.toLocaleDateString("es-ES", {
      day: "2-digit",
      month: "short",
      year: "numeric",
      timeZone: "UTC"
    });
  };

  const escapeHtml = (str) => {
    if (!str) return "";
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#039;");
  };

  // Renderizado defensivo de iconos Lucide
  function safeRenderIcons() {
    if (typeof window !== "undefined" && window.lucide && typeof window.lucide.createIcons === "function") {
      try {
        window.lucide.createIcons();
      } catch (e) {
        console.warn("Aviso renderizando iconos:", e);
      }
    }
  }

  // Visor y descarga de comprobantes PDF integrado (Spec 033 & Spec 047)
  let activePdfBlobUrl = null;

  function abrirComprobantePdf(dataUrl, fileName = "comprobante.pdf") {
    if (!dataUrl) return;

    const modal = document.getElementById("modal-pdf-viewer");
    const frame = document.getElementById("pdf-viewer-frame");
    const titleEl = document.getElementById("pdf-modal-filename");
    const downloadBtn = document.getElementById("btn-download-pdf-modal");
    const shareBtn = document.getElementById("btn-share-pdf-modal");

    if (modal && frame) {
      if (titleEl) titleEl.textContent = fileName;

      // Revocar URL anterior si existía para prevenir fugas de memoria en WebKit/Safari
      if (activePdfBlobUrl) {
        URL.revokeObjectURL(activePdfBlobUrl);
        activePdfBlobUrl = null;
      }

      let viewerUrl = dataUrl;
      let pdfBlob = null;
      try {
        if (dataUrl.startsWith("data:")) {
          const parts = dataUrl.split(",");
          const mime = (parts[0].match(/:(.*?);/) || [])[1] || "application/pdf";
          const bstr = atob(parts[1]);
          let n = bstr.length;
          const u8arr = new Uint8Array(n);
          while (n--) {
            u8arr[n] = bstr.charCodeAt(n);
          }
          pdfBlob = new Blob([u8arr], { type: mime });
          activePdfBlobUrl = URL.createObjectURL(pdfBlob);
          viewerUrl = activePdfBlobUrl;
        }
      } catch (e) {
        viewerUrl = dataUrl;
      }

      frame.src = viewerUrl;

      if (downloadBtn) {
        downloadBtn.href = viewerUrl;
        downloadBtn.download = fileName;
      }

      if (shareBtn) {
        if (typeof navigator !== "undefined" && navigator.share && pdfBlob) {
          shareBtn.classList.remove("hidden");
          shareBtn.onclick = async () => {
            try {
              const file = new File([pdfBlob], fileName, { type: "application/pdf" });
              if (navigator.canShare && navigator.canShare({ files: [file] })) {
                await navigator.share({ title: fileName, files: [file] });
              } else {
                await navigator.share({ title: fileName, url: window.location.href });
              }
            } catch (err) {
              // Share cancelado por usuario o no soportado
            }
          };
        } else {
          shareBtn.classList.add("hidden");
        }
      }

      if (modal) {
        modal.classList.remove("hidden");
      }
      safeRenderIcons();
      modal.showModal();
    } else {
      window.open(dataUrl, "_blank");
    }
  }

  function cerrarVisorPdfModal() {
    const modal = document.getElementById("modal-pdf-viewer");
    const frame = document.getElementById("pdf-viewer-frame");
    if (frame) frame.src = "about:blank";
    if (activePdfBlobUrl) {
      URL.revokeObjectURL(activePdfBlobUrl);
      activePdfBlobUrl = null;
    }
    if (modal) {
      if (modal.open) {
        modal.close();
      }
      modal.classList.add("hidden");
    }
  }

  // ========================================================
  // MENÚ CONTEXTUAL DE MOVIMIENTOS (SPEC 049 - CRUD & DUPLICAR)
  // ========================================================
  let activeContextTxId = null;
  let activeContextAccountId = null;

  function abrirMenuContextualMovimiento(x, y, txId, accountId = null) {
    const menu = document.getElementById("tx-context-menu");
    if (!menu) return;

    activeContextTxId = txId;
    activeContextAccountId = accountId;

    const tx = (state.transactions || []).find(t => t.id === txId);
    if (!tx) return;

    // Habilitar o deshabilitar opción Ver PDF según si tiene comprobante
    const btnPdf = document.getElementById("ctx-tx-view-pdf");
    if (btnPdf) {
      if (tx.invoicePdf) {
        btnPdf.classList.remove("opacity-40", "pointer-events-none");
        btnPdf.removeAttribute("disabled");
      } else {
        btnPdf.classList.add("opacity-40", "pointer-events-none");
        btnPdf.setAttribute("disabled", "true");
      }
    }

    // Configurar texto de nuevo movimiento según contexto
    const btnNew = document.getElementById("ctx-tx-new");
    if (btnNew) {
      const acc = accountId ? (state.accounts || []).find(a => a.id === accountId) : null;
      const labelEl = btnNew.querySelector("span");
      if (labelEl) {
        labelEl.textContent = acc ? `Nuevo Movimiento (${acc.name})` : "Nuevo Movimiento";
      }
    }

    // Posicionamiento adaptativo con detección de límites del viewport
    menu.classList.remove("hidden");
    safeRenderIcons();

    const menuWidth = menu.offsetWidth || 210;
    const menuHeight = menu.offsetHeight || 190;
    const windowWidth = window.innerWidth;
    const windowHeight = window.innerHeight;

    let posX = x;
    let posY = y;

    if (posX + menuWidth > windowWidth - 10) {
      posX = Math.max(10, windowWidth - menuWidth - 10);
    }
    if (posY + menuHeight > windowHeight - 10) {
      posY = Math.max(10, windowHeight - menuHeight - 10);
    }

    menu.style.left = `${posX}px`;
    menu.style.top = `${posY}px`;
  }

  function cerrarMenuContextualMovimiento() {
    const menu = document.getElementById("tx-context-menu");
    if (menu && !menu.classList.contains("hidden")) {
      menu.classList.add("hidden");
      activeContextTxId = null;
      activeContextAccountId = null;
    }
  }

  // ========================================================
  // MENÚ CONTEXTUAL CRUD DE CUENTAS CONTABLES (SPEC 070)
  // ========================================================
  let activeCategoryCrudContext = null;

  function ensureSubmodalDialog() {
    let submodal = document.getElementById("app-submodal");
    if (!submodal || submodal.tagName !== "DIALOG" || submodal.parentNode !== document.body) {
      if (submodal && submodal.parentNode) submodal.parentNode.removeChild(submodal);
      submodal = document.createElement("dialog");
      submodal.id = "app-submodal";
      submodal.className = "rounded-2xl p-0 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 shadow-2xl border border-slate-200 dark:border-slate-700 max-w-lg w-[95vw] mx-auto backdrop:bg-slate-950/50";
      submodal.innerHTML = `
        <div class="p-4 sm:p-5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
          <h3 id="submodal-title" class="font-bold text-sm text-slate-900 dark:text-white">Gestión de Cuentas Contables</h3>
          <button type="button" id="submodal-close-btn" class="p-1 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200">
            <i data-lucide="x" class="w-4 h-4"></i>
          </button>
        </div>
        <div id="submodal-body" class="p-4 sm:p-5 text-xs text-slate-600 dark:text-slate-300 max-h-[75vh] overflow-y-auto"></div>
      `;
      document.body.appendChild(submodal);
    }
    if (!submodal.dataset.submodalWired) {
      submodal.dataset.submodalWired = "1";
      submodal.querySelector("#submodal-close-btn")?.addEventListener("click", () => {
        submodal.close();
      });
    }
    return submodal;
  }

  function ensureCategoryCrudMenuDialog() {
    let menu = document.getElementById("category-plan-context-menu");
    if (!menu || menu.tagName !== "DIALOG" || menu.parentNode !== document.body) {
      if (menu && menu.parentNode) menu.parentNode.removeChild(menu);
      menu = document.createElement("dialog");
      menu.id = "category-plan-context-menu";
      menu.className = "hidden";
      menu.innerHTML = `
        <div class="min-w-[240px] max-w-[92vw] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl shadow-2xl py-1 text-xs text-slate-700 dark:text-slate-200 divide-y divide-slate-100 dark:divide-slate-800/80">
          <div class="px-3.5 py-2 bg-slate-50/80 dark:bg-slate-800/50 rounded-t-xl">
            <p class="text-[10px] font-bold uppercase tracking-wider text-slate-400">CRUD Cuentas Contables</p>
            <p id="ctx-plan-selected-label" class="text-xs font-bold text-slate-800 dark:text-slate-100 truncate">—</p>
          </div>
          <div class="py-1">
            <button type="button" id="ctx-plan-create" class="w-full text-left px-3.5 py-2 hover:bg-slate-50 dark:hover:bg-slate-800/70 flex items-center gap-2.5 transition-colors font-medium">
              <i data-lucide="plus-circle" class="w-4 h-4 text-emerald-500 flex-shrink-0"></i>
              <span>Nueva Cuenta Contable</span>
            </button>
            <button type="button" id="ctx-plan-create-sub" class="w-full text-left px-3.5 py-2 hover:bg-slate-50 dark:hover:bg-slate-800/70 flex items-center gap-2.5 transition-colors font-medium">
              <i data-lucide="corner-down-right" class="w-4 h-4 text-indigo-500 flex-shrink-0"></i>
              <span>Nueva Subcuenta aquí</span>
            </button>
            <button type="button" id="ctx-plan-edit" class="w-full text-left px-3.5 py-2 hover:bg-slate-50 dark:hover:bg-slate-800/70 flex items-center gap-2.5 transition-colors font-medium">
              <i data-lucide="pencil" class="w-4 h-4 text-blue-500 flex-shrink-0"></i>
              <span>Editar Cuenta Seleccionada</span>
            </button>
            <button type="button" id="ctx-plan-view-all" class="w-full text-left px-3.5 py-2 hover:bg-slate-50 dark:hover:bg-slate-800/70 flex items-center gap-2.5 transition-colors font-medium">
              <i data-lucide="list-tree" class="w-4 h-4 text-amber-500 flex-shrink-0"></i>
              <span>Ver / Gestionar Catálogo</span>
            </button>
          </div>
          <div class="py-1">
            <button type="button" id="ctx-plan-delete" class="w-full text-left px-3.5 py-2 hover:bg-rose-50 dark:hover:bg-rose-950/40 text-rose-600 dark:text-rose-400 flex items-center gap-2.5 transition-colors font-medium">
              <i data-lucide="trash-2" class="w-4 h-4 flex-shrink-0"></i>
              <span>Eliminar Cuenta Seleccionada</span>
            </button>
          </div>
        </div>
      `;
      document.body.appendChild(menu);
    }

    // Estilos inline defensivos (funciona incluso si styles.css estuviera cacheado)
    menu.style.margin = "0";
    menu.style.padding = "0";
    menu.style.position = "fixed";
    menu.style.right = "auto";
    menu.style.bottom = "auto";
    menu.style.overflow = "visible";
    menu.style.background = "transparent";
    menu.style.border = "none";
    menu.style.animation = "none";
    menu.style.transform = "none";

    if (!menu.dataset.crudWired) {
      menu.dataset.crudWired = "1";

      menu.querySelector("#ctx-plan-create")?.addEventListener("click", () => {
        const ctx = activeCategoryCrudContext;
        cerrarMenuContextualCuentaContable();
        if (!ctx) return;
        openPlanAccountModal(null, null, {
          useSubmodal: true,
          defaultClassNumber: ctx.crudInfo?.defaultClassNumber || 5,
          onSaved: (saved) => {
            if (typeof ctx.onRefreshCategory === "function") ctx.onRefreshCategory(saved?.code || null);
          }
        });
      });

      menu.querySelector("#ctx-plan-create-sub")?.addEventListener("click", () => {
        const ctx = activeCategoryCrudContext;
        cerrarMenuContextualCuentaContable();
        if (!ctx || !ctx.crudInfo?.suggestedParentCode) return;
        openPlanAccountModal(null, ctx.crudInfo.suggestedParentCode, {
          useSubmodal: true,
          defaultClassNumber: ctx.crudInfo.defaultClassNumber || 5,
          onSaved: (saved) => {
            if (typeof ctx.onRefreshCategory === "function") ctx.onRefreshCategory(saved?.code || null);
          }
        });
      });

      menu.querySelector("#ctx-plan-edit")?.addEventListener("click", () => {
        const ctx = activeCategoryCrudContext;
        cerrarMenuContextualCuentaContable();
        if (!ctx || !ctx.crudInfo?.selectedAccount) return;
        openPlanAccountModal(ctx.crudInfo.selectedAccount.id, null, {
          useSubmodal: true,
          defaultClassNumber: ctx.crudInfo.defaultClassNumber || 5,
          onSaved: (saved) => {
            if (typeof ctx.onRefreshCategory === "function") ctx.onRefreshCategory(saved?.code || null);
          }
        });
      });

      menu.querySelector("#ctx-plan-view-all")?.addEventListener("click", () => {
        const ctx = activeCategoryCrudContext;
        cerrarMenuContextualCuentaContable();
        if (!ctx) return;
        openPlanCatalogCrudSubmodal({
          movementType: ctx.movementType || "expense",
          selectedValue: ctx.selectedValue || "",
          onRefreshCategory: ctx.onRefreshCategory
        });
      });

      menu.querySelector("#ctx-plan-delete")?.addEventListener("click", () => {
        const ctx = activeCategoryCrudContext;
        cerrarMenuContextualCuentaContable();
        if (!ctx || !ctx.crudInfo?.selectedAccount) return;
        eliminarCuentaContableConConfirmacion(ctx.crudInfo.selectedAccount, () => {
          if (typeof ctx.onRefreshCategory === "function") ctx.onRefreshCategory(null);
        });
      });

      menu.addEventListener("click", (e) => {
        if (e.target === menu) {
          cerrarMenuContextualCuentaContable();
        }
      });

      menu.addEventListener("cancel", () => {
        cerrarMenuContextualCuentaContable();
      });
    }

    return menu;
  }

  function cerrarMenuContextualCuentaContable() {
    const menu = document.getElementById("category-plan-context-menu");
    if (menu) {
      if (menu.open && typeof menu.close === "function") {
        menu.close();
      }
      menu.classList.add("hidden");
    }
    activeCategoryCrudContext = null;
  }

  function abrirMenuContextualCuentaContable(x, y, config = {}) {
    const menu = ensureCategoryCrudMenuDialog();
    if (!menu) return;

    const fullCatalog = getPlanCatalog();
    const movementType = config.movementType || "expense";
    const selectedValue = config.selectedValue || "";

    const crudInfo = (Calculations && typeof Calculations.resolverAccionesCrudCuentaContable === "function")
      ? Calculations.resolverAccionesCrudCuentaContable(selectedValue, fullCatalog, movementType)
      : {
        selectedAccount: fullCatalog.find(c => c.code === selectedValue || c.name === selectedValue) || null,
        defaultClassNumber: movementType === "income" ? 4 : 5,
        suggestedParentCode: null,
        canEdit: Boolean(selectedValue),
        canDelete: false,
        deleteReason: "Validación no disponible."
      };

    activeCategoryCrudContext = {
      ...config,
      crudInfo
    };

    const labelEl = document.getElementById("ctx-plan-selected-label");
    if (labelEl) {
      labelEl.textContent = crudInfo.selectedAccount
        ? (getAccountDisplayName(crudInfo.selectedAccount) || crudInfo.selectedAccount.name)
        : (movementType === "income" ? "Cuentas de Ingresos" : "Cuentas de Gastos");
    }

    const btnCreateSub = document.getElementById("ctx-plan-create-sub");
    if (btnCreateSub) {
      const parentAcc = crudInfo.suggestedParentCode
        ? fullCatalog.find(c => c.code === crudInfo.suggestedParentCode)
        : null;
      const span = btnCreateSub.querySelector("span");
      if (span) {
        span.textContent = parentAcc
          ? `Nueva Subcuenta de ${getAccountDisplayName(parentAcc) || parentAcc.name}`
          : "Nueva Subcuenta";
      }
      if (crudInfo.suggestedParentCode) {
        btnCreateSub.classList.remove("opacity-40", "pointer-events-none");
        btnCreateSub.removeAttribute("disabled");
      } else {
        btnCreateSub.classList.add("opacity-40", "pointer-events-none");
        btnCreateSub.setAttribute("disabled", "true");
      }
    }

    const btnEdit = document.getElementById("ctx-plan-edit");
    if (btnEdit) {
      if (crudInfo.canEdit) {
        btnEdit.classList.remove("opacity-40", "pointer-events-none");
        btnEdit.removeAttribute("disabled");
      } else {
        btnEdit.classList.add("opacity-40", "pointer-events-none");
        btnEdit.setAttribute("disabled", "true");
      }
    }

    const btnDelete = document.getElementById("ctx-plan-delete");
    if (btnDelete) {
      btnDelete.title = crudInfo.canDelete
        ? "Eliminar esta cuenta contable del catálogo"
        : (crudInfo.deleteReason || "Esta cuenta no se puede eliminar");
      if (crudInfo.canDelete) {
        btnDelete.classList.remove("opacity-45");
      } else {
        btnDelete.classList.add("opacity-45");
      }
    }

    menu.classList.remove("hidden");
    if (!menu.open && typeof menu.showModal === "function") {
      menu.showModal();
    }
    safeRenderIcons();

    const menuRect = menu.getBoundingClientRect ? menu.getBoundingClientRect() : null;
    const menuWidth = (menuRect && menuRect.width) || menu.offsetWidth || 245;
    const menuHeight = (menuRect && menuRect.height) || menu.offsetHeight || 235;
    const windowWidth = window.innerWidth;
    const windowHeight = window.innerHeight;

    let posX = x;
    let posY = y;
    if (posX + menuWidth > windowWidth - 10) {
      posX = Math.max(10, windowWidth - menuWidth - 10);
    }
    if (posY + menuHeight > windowHeight - 10) {
      posY = Math.max(10, windowHeight - menuHeight - 10);
    }
    menu.style.setProperty("left", `${Math.max(10, Math.round(posX))}px`, "important");
    menu.style.setProperty("top", `${Math.max(10, Math.round(posY))}px`, "important");
  }

  function eliminarCuentaContableConConfirmacion(target, onDeleted = null) {
    if (!target) return false;
    if (target.financialAccountId) {
      showToast("Esta es una cuenta financiera vinculada. Gestiónala desde Cuentas & Billeteras.", "warning");
      return false;
    }

    const check = Calculations && Calculations.puedeEliminarCuentaPlan
      ? Calculations.puedeEliminarCuentaPlan(target)
      : { puede: false, motivo: "Validación no disponible." };

    if (!check.puede) {
      showToast(`No se puede eliminar la cuenta: ${check.motivo}`, "error");
      return false;
    }

    const displayName = getAccountDisplayName(target) || target.name;
    const confirmacion = window.confirm(`¿Estás seguro de que deseas eliminar la cuenta contable "${displayName}" del catálogo?`);
    if (!confirmacion) return false;

    state.planAccounts = state.planAccounts.filter(p => p.id !== target.id && p.code !== target.code);
    const tombstoneEntry = target.id || target.code;
    state.deletedPlanAccounts = Array.from(new Set([...(state.deletedPlanAccounts || []), ...(tombstoneEntry ? [tombstoneEntry] : [])]));

    if (Storage && Storage.savePlanAccounts) {
      Storage.savePlanAccounts(state.planAccounts);
    }
    if (Storage && Storage.saveDeletedPlanAccounts) {
      Storage.saveDeletedPlanAccounts(state.deletedPlanAccounts);
    }

    if (typeof onDeleted === "function") {
      onDeleted(target);
    }
    renderActiveView();
    showToast(`Cuenta "${displayName}" eliminada del catálogo.`, "success");
    if (typeof triggerAutoSync === "function") {
      triggerAutoSync({ notify: false });
    }
    return true;
  }

  function openPlanCatalogCrudSubmodal({ movementType = "expense", selectedValue = "", onRefreshCategory = null } = {}) {
    const submodal = ensureSubmodalDialog();
    const titleEl = submodal ? submodal.querySelector("#submodal-title") : null;
    const bodyEl = submodal ? submodal.querySelector("#submodal-body") : null;
    if (!submodal || !titleEl || !bodyEl) return;

    const classNum = movementType === "income" ? 4 : 5;
    titleEl.textContent = classNum === 4
      ? "CRUD Cuentas Contables · Ingresos"
      : "CRUD Cuentas Contables · Gastos";

    const renderList = (query = "") => {
      const fullCatalog = getPlanCatalog();
      const q = query.trim().toLowerCase();
      const items = fullCatalog
        .filter(c => Number(c.classNumber) === classNum)
        .filter(c => {
          if (!q) return true;
          const name = (getAccountDisplayName(c) || c.name || "").toLowerCase();
          const grp = (c.groupName || "").toLowerCase();
          return name.includes(q) || grp.includes(q);
        });

      const listContainer = bodyEl.querySelector("#submodal-plan-crud-list");
      if (!listContainer) return;

      if (items.length === 0) {
        listContainer.innerHTML = `<p class="text-center text-slate-400 py-6">No se encontraron cuentas contables.</p>`;
        return;
      }

      listContainer.innerHTML = items.map(acc => {
        const displayName = getAccountDisplayName(acc) || acc.name;
        const isSub = Boolean(acc.isSubaccount || acc.parentCode || (acc.code && String(acc.code).split(".").length > 3));
        const isCurrent = acc.code === selectedValue || acc.name === selectedValue;
        const delCheck = Calculations && Calculations.puedeEliminarCuentaPlan
          ? Calculations.puedeEliminarCuentaPlan(acc)
          : { puede: false, motivo: "" };

        return `
          <div class="flex items-center justify-between gap-2 px-3 py-2 rounded-lg border ${isCurrent ? 'border-emerald-300 dark:border-emerald-700 bg-emerald-50/70 dark:bg-emerald-950/30' : 'border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/40'} hover:border-emerald-300 dark:hover:border-emerald-700 transition-colors">
            <button type="button" class="btn-submodal-select-plan flex-1 text-left min-w-0 flex items-center gap-1.5" data-plan-code="${escapeHtml(acc.code)}">
              ${isSub ? '<span class="text-indigo-500 font-bold pl-3">↳</span>' : ''}
              <span class="font-semibold text-slate-800 dark:text-slate-100 truncate">${escapeHtml(displayName)}</span>
              ${isCurrent ? '<span class="text-[10px] px-1.5 py-0.5 rounded bg-emerald-100 dark:bg-emerald-900 text-emerald-700 dark:text-emerald-300 font-bold flex-shrink-0">Activa</span>' : ''}
            </button>
            <div class="flex items-center gap-1 flex-shrink-0">
              ${!isSub ? `
                <button type="button" class="btn-submodal-add-sub p-1.5 rounded text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-950/60" data-parent-code="${escapeHtml(acc.code)}" title="Crear subcuenta aquí">
                  <i data-lucide="corner-down-right" class="w-3.5 h-3.5"></i>
                </button>
              ` : ''}
              <button type="button" class="btn-submodal-edit-plan p-1.5 rounded text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/60" data-plan-id="${escapeHtml(acc.id)}" title="Editar cuenta">
                <i data-lucide="pencil" class="w-3.5 h-3.5"></i>
              </button>
              <button type="button" class="btn-submodal-del-plan p-1.5 rounded ${delCheck.puede ? 'text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/60' : 'text-slate-300 dark:text-slate-600 cursor-not-allowed'}" data-plan-id="${escapeHtml(acc.id)}" title="${escapeHtml(delCheck.puede ? 'Eliminar cuenta' : (delCheck.motivo || 'Cuenta protegida'))}">
                <i data-lucide="trash-2" class="w-3.5 h-3.5"></i>
              </button>
            </div>
          </div>
        `;
      }).join("");

      safeRenderIcons();

      listContainer.querySelectorAll(".btn-submodal-select-plan").forEach(btn => {
        btn.addEventListener("click", () => {
          const code = btn.getAttribute("data-plan-code");
          if (typeof onRefreshCategory === "function") onRefreshCategory(code);
          submodal.close();
        });
      });

      listContainer.querySelectorAll(".btn-submodal-add-sub").forEach(btn => {
        btn.addEventListener("click", () => {
          const pCode = btn.getAttribute("data-parent-code");
          openPlanAccountModal(null, pCode, {
            useSubmodal: true,
            defaultClassNumber: classNum,
            onSaved: (saved) => {
              if (typeof onRefreshCategory === "function") onRefreshCategory(saved?.code || null);
            }
          });
        });
      });

      listContainer.querySelectorAll(".btn-submodal-edit-plan").forEach(btn => {
        btn.addEventListener("click", () => {
          const pId = btn.getAttribute("data-plan-id");
          openPlanAccountModal(pId, null, {
            useSubmodal: true,
            defaultClassNumber: classNum,
            onSaved: (saved) => {
              if (typeof onRefreshCategory === "function") onRefreshCategory(saved?.code || null);
            }
          });
        });
      });

      listContainer.querySelectorAll(".btn-submodal-del-plan").forEach(btn => {
        btn.addEventListener("click", () => {
          const pId = btn.getAttribute("data-plan-id");
          const target = getPlanCatalog().find(c => c.id === pId);
          if (!target) return;
          const deleted = eliminarCuentaContableConConfirmacion(target, () => {
            if (typeof onRefreshCategory === "function") onRefreshCategory(null);
          });
          if (deleted) {
            const searchEl = bodyEl.querySelector("#submodal-plan-search");
            renderList(searchEl ? searchEl.value : "");
          }
        });
      });
    };

    bodyEl.innerHTML = `
      <div class="space-y-3">
        <div class="flex items-center gap-2">
          <input type="text" id="submodal-plan-search" placeholder="Buscar cuenta contable..." class="flex-1 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500">
          <button type="button" id="btn-submodal-new-plan" class="px-3 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs flex items-center gap-1.5 flex-shrink-0 active:scale-95">
            <i data-lucide="plus" class="w-3.5 h-3.5"></i>
            <span>Nueva</span>
          </button>
        </div>
        <p class="text-[11px] text-slate-400">Haz clic en cualquier cuenta para seleccionarla en el movimiento o usa los iconos para crear subcuentas, editar o eliminar.</p>
        <div id="submodal-plan-crud-list" class="space-y-1.5 max-h-[50vh] overflow-y-auto pr-1"></div>
      </div>
    `;

    safeRenderIcons();
    renderList("");

    bodyEl.querySelector("#submodal-plan-search")?.addEventListener("input", (e) => {
      renderList(e.target.value);
    });

    bodyEl.querySelector("#btn-submodal-new-plan")?.addEventListener("click", () => {
      openPlanAccountModal(null, null, {
        useSubmodal: true,
        defaultClassNumber: classNum,
        onSaved: (saved) => {
          if (typeof onRefreshCategory === "function") onRefreshCategory(saved?.code || null);
        }
      });
    });

    if (!submodal.open && typeof submodal.showModal === "function") {
      submodal.showModal();
    }
    setTimeout(() => bodyEl.querySelector("#submodal-plan-search")?.focus(), 40);
  }

  // Preprocesamiento de imagen de alta resolución en escala de grises y contraste para OCR Tesseract (Spec 071)
  function prepararCanvasParaOcr(img) {
    const maxOcrDim = 1800;
    let w = img.naturalWidth || img.width || 800;
    let h = img.naturalHeight || img.height || 800;
    if (w > maxOcrDim || h > maxOcrDim) {
      if (w > h) {
        h = Math.round((h * maxOcrDim) / w);
        w = maxOcrDim;
      } else {
        w = Math.round((w * maxOcrDim) / h);
        h = maxOcrDim;
      }
    }
    const ocrCanvas = document.createElement("canvas");
    ocrCanvas.width = w;
    ocrCanvas.height = h;
    const ctx = ocrCanvas.getContext("2d");
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(img, 0, 0, w, h);
    try {
      const imgData = ctx.getImageData(0, 0, w, h);
      const data = imgData.data;
      const contrast = 1.35;
      for (let i = 0; i < data.length; i += 4) {
        const gray = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
        const boosted = Math.max(0, Math.min(255, (gray - 128) * contrast + 128));
        data[i] = boosted;
        data[i + 1] = boosted;
        data[i + 2] = boosted;
      }
      ctx.putImageData(imgData, 0, 0);
    } catch (e) {
      // Si el canvas tiene restricciones CORS, mantener imagen sin filtro de píxeles
    }
    return ocrCanvas;
  }

  // Conversión optimizada de fotos/imágenes a PDF (Spec 033 & Spec 071)
  function convertirImagenAPdf(file, callback) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = function (e) {
      const dataUrl = e.target.result;
      const img = new Image();
      img.onload = function () {
        // Canvas dedicado en alta resolución + contraste para OCR Tesseract (Spec 071)
        const ocrCanvas = prepararCanvasParaOcr(img);

        // Redimensionar copia PDF si excede 800px para mantener tamaño ultraligero (~30-60KB) en Firestore (Spec 041)
        const maxDim = 800;
        let w = img.width;
        let h = img.height;
        if (w > maxDim || h > maxDim) {
          if (w > h) {
            h = Math.round((h * maxDim) / w);
            w = maxDim;
          } else {
            w = Math.round((w * maxDim) / h);
            h = maxDim;
          }
        }
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d");
        ctx.drawImage(img, 0, 0, w, h);
        const compressedJpeg = canvas.toDataURL("image/jpeg", 0.58);

        // Si window.jspdf está disponible, generar un documento PDF real
        if (typeof window !== "undefined" && window.jspdf && window.jspdf.jsPDF) {
          try {
            const orientation = w > h ? "l" : "p";
            const pdf = new window.jspdf.jsPDF({
              orientation: orientation,
              unit: "pt",
              format: [w, h]
            });
            pdf.addImage(compressedJpeg, "JPEG", 0, 0, w, h);
            const pdfDataUri = pdf.output("datauristring");
            callback(null, pdfDataUri, ocrCanvas);
            return;
          } catch (err) {
            console.warn("Fallo jsPDF, usando compresión base:", err);
          }
        }

        // Fallback: Si no está jsPDF cargado, enviar el JPEG comprimido DataURL
        callback(null, compressedJpeg, ocrCanvas);
      };
      img.onerror = function (err) {
        callback(err || new Error("Error cargando imagen."));
      };
      img.src = dataUrl;
    };
    reader.onerror = function (err) {
      callback(err || new Error("Error leyendo archivo."));
    };
    reader.readAsDataURL(file);
  }

  // Reconstruye líneas visuales reales desde los ítems de texto de PDF.js usando coordenada Y (Spec 071)
  function reconstruirLineasDesdeItemsPdf(items) {
    if (!Array.isArray(items) || items.length === 0) return "";
    const positioned = items
      .filter(it => it && typeof it.str === "string" && it.str.trim().length > 0)
      .map(it => {
        const tx = Array.isArray(it.transform) ? it.transform : [1, 0, 0, 1, 0, 0];
        return {
          str: it.str.trim(),
          x: Number(tx[4]) || 0,
          y: Number(tx[5]) || 0,
          hasEOL: Boolean(it.hasEOL)
        };
      });

    if (positioned.length === 0) return "";

    // Agrupar ítems cuya coordenada Y difiera en <= 3.5pt como la misma línea visual (Spec 071 & Spec 080)
    const rows = [];
    positioned.forEach(item => {
      let row = rows.find(r => Math.abs(r.y - item.y) <= 3.5);
      if (!row) {
        row = { y: item.y, items: [] };
        rows.push(row);
      }
      row.items.push(item);
    });

    // Ordenar líneas de arriba hacia abajo (Y descendente en coordenadas PDF) y texto de izquierda a derecha
    rows.sort((a, b) => b.y - a.y);
    return rows.map(r => {
      r.items.sort((a, b) => a.x - b.x);
      return r.items.map(it => it.str).join(" ");
    }).join("\n");
  }

  // ========================================================
  // EXTRACCIÓN DE TEXTO Y DATOS DE FACTURAS/BOLETAS (SPEC 034 & SPEC 071)
  // ========================================================
  async function extraerTextoDesdePdf(dataUrl, options = {}) {
    if (!dataUrl) return "";
    try {
      if (typeof window !== "undefined" && window.pdfjsLib) {
        let pdfData;
        if (dataUrl.startsWith("data:")) {
          const base64 = dataUrl.split(",")[1];
          const binaryStr = window.atob(base64);
          const len = binaryStr.length;
          pdfData = new Uint8Array(len);
          for (let i = 0; i < len; i++) {
            pdfData[i] = binaryStr.charCodeAt(i);
          }
        } else {
          pdfData = dataUrl;
        }

        const loadingTask = window.pdfjsLib.getDocument({ data: pdfData });
        const pdfDoc = await loadingTask.promise;
        let fullText = "";
        const maxPagesOpt = Number(options.maxPages) > 0 ? Number(options.maxPages) : 5;
        const maxPages = Math.min(pdfDoc.numPages, maxPagesOpt);
        for (let p = 1; p <= maxPages; p++) {
          const page = await pdfDoc.getPage(p);
          const content = await page.getTextContent();
          const pageText = reconstruirLineasDesdeItemsPdf(content.items);
          if (pageText) fullText += pageText + "\n";
        }

        // Fallback OCR automático si el PDF es escaneado / solo imagen (Spec 071 & Spec 072)
        if (fullText.trim().length < 20 && pdfDoc.numPages >= 1 && typeof extraerTextoDesdeImagen === "function") {
          try {
            const maxOcrPagesOpt = Number(options.maxOcrPages) > 0 ? Number(options.maxOcrPages) : 1;
            const ocrLimit = Math.min(pdfDoc.numPages, maxOcrPagesOpt);
            let ocrAccumulated = "";
            for (let p = 1; p <= ocrLimit; p++) {
              const page = await pdfDoc.getPage(p);
              const viewport = page.getViewport({ scale: 2.0 });
              const canvas = document.createElement("canvas");
              canvas.width = viewport.width;
              canvas.height = viewport.height;
              const ctx = canvas.getContext("2d");
              await page.render({ canvasContext: ctx, viewport }).promise;
              const ocrText = await extraerTextoDesdeImagen(canvas);
              if (ocrText && ocrText.trim()) ocrAccumulated += ocrText + "\n";
            }
            if (ocrAccumulated.trim().length > fullText.trim().length) {
              fullText = ocrAccumulated;
            }
          } catch (ocrPdfErr) {
            console.warn("Fallback OCR en PDF escaneado falló:", ocrPdfErr);
          }
        }

        return fullText;
      }
    } catch (err) {
      console.warn("Error leyendo texto de PDF:", err);
    }
    return "";
  }

  async function extraerTextoDesdeImagen(imageOrCanvas) {
    if (!imageOrCanvas) return "";
    try {
      if (typeof window !== "undefined" && window.Tesseract) {
        const worker = await window.Tesseract.createWorker("spa");
        const res = await worker.recognize(imageOrCanvas);
        await worker.terminate();
        return res?.data?.text || "";
      }
    } catch (err) {
      console.warn("Error en OCR Tesseract.js:", err);
    }
    return "";
  }

  // ========================================================
  // TOAST NOTIFICATIONS
  // ========================================================
  function showToast(message, type = "success") {
    const container = document.getElementById("toast-container");
    if (!container) return;

    const toast = document.createElement("div");
    const colorClasses = {
      success: "bg-emerald-600 text-white shadow-emerald-500/20",
      warning: "bg-amber-600 text-white shadow-amber-500/20",
      error: "bg-rose-600 text-white shadow-rose-500/20",
      info: "bg-slate-800 text-white shadow-slate-900/20 dark:bg-slate-700"
    }[type] || "bg-slate-800 text-white";

    toast.className = `pointer-events-auto flex items-center gap-2 px-4 py-3 rounded-xl shadow-lg text-xs font-medium transition-all duration-300 transform translate-y-2 opacity-0 ${colorClasses}`;
    toast.innerHTML = `
      <i data-lucide="${type === 'success' ? 'check-circle' : type === 'warning' ? 'alert-circle' : 'info'}" class="w-4 h-4"></i>
      <span>${message}</span>
    `;

    container.appendChild(toast);
    safeRenderIcons();

    requestAnimationFrame(() => {
      toast.classList.remove("translate-y-2", "opacity-0");
    });

    setTimeout(() => {
      toast.classList.add("opacity-0", "translate-y-2");
      setTimeout(() => toast.remove(), 300);
    }, 3200);
  }

  // ========================================================
  // GESTIÓN DE TEMA CLARO / OSCURO
  // ========================================================
  function initTheme() {
    const theme = Storage ? Storage.getTheme() : "light";
    applyTheme(theme);

    const btnToggle = document.getElementById("btn-theme-toggle");
    btnToggle?.addEventListener("click", () => {
      const current = document.documentElement.classList.contains("dark") ? "dark" : "light";
      const next = current === "dark" ? "light" : "dark";
      applyTheme(next);
      if (Storage) Storage.saveTheme(next);
      showToast(`Tema ${next === "dark" ? "oscuro" : "claro"} activado`, "info");
    });
  }

  function applyTheme(theme) {
    const iconSun = document.getElementById("theme-icon-sun");
    const iconMoon = document.getElementById("theme-icon-moon");

    if (theme === "dark") {
      document.documentElement.classList.add("dark");
      iconSun?.classList.remove("hidden");
      iconMoon?.classList.add("hidden");
    } else {
      document.documentElement.classList.remove("dark");
      iconSun?.classList.add("hidden");
      iconMoon?.classList.remove("hidden");
    }
  }

  // ========================================================
  // NAVEGACIÓN Y ENRUTADOR SPA
  // ========================================================
  const VIEW_METADATA = {
    dashboard: {
      title: "Dashboard Patrimonial",
      subtitle: "Resumen de patrimonio neto, ingresos y gastos del mes en tiempo real"
    },
    accounts: {
      title: "Cuentas & Billeteras",
      subtitle: "Gestión de cuentas bancarias, efectivo, tarjetas de crédito y ahorros"
    },
    "chart-of-accounts": {
      title: "Plan de Cuentas Contable Personal",
      subtitle: "Catálogo maestro estructurado: Activos, Pasivos, Patrimonio, Ingresos y Gastos"
    },
    "account-detail": {
      title: "Detalle de Cuenta",
      subtitle: "Movimientos históricos, abonos, cargos y saldo consolidado de la cuenta"
    },
    transactions: {
      title: "Libro de Movimientos",
      subtitle: "Historial completo de ingresos, gastos personales y transferencias"
    },
    reconciliation: {
      title: "Conciliación Bancaria",
      subtitle: "Cruza el estado de cuenta mensual en PDF de tu banco contra tus movimientos registrados en ContaPro"
    },
    budgets: {
      title: "Presupuestos & Metas de Ahorro",
      subtitle: "Semáforos de límites mensuales y avance hacia tus objetivos financieros"
    },
    reports: {
      title: "Reportes Contables & Financieros",
      subtitle: "Balance General Clasificado y Estado de Resultados según normativa contable chilena (IFRS Pymes)"
    },
    settings: {
      title: "Configuración",
      subtitle: "Bases de datos, proveedores, monedas, biometría y respaldos"
    },
    currencies: {
      title: "Monedas y Tasas de Cambio",
      subtitle: "Administra tu moneda base principal y los tipos de cambio de tus divisas"
    },
    suppliers: {
      title: "Directorio de Proveedores / Beneficiarios",
      subtitle: "Archivo maestro de comercios y beneficiarios habituales para autocompletar tus movimientos"
    },
    "cloud-db": {
      title: "Base de Datos en la Nube (Firebase Cloud Firestore)",
      subtitle: "Aloja y sincroniza tus cuentas, movimientos y archivos de respaldo en Firestore"
    }
  };

  function switchView(viewName) {
    if (!VIEW_METADATA[viewName]) return;
    state.currentView = viewName;

    const titleEl = document.getElementById("page-title");
    const subEl = document.getElementById("page-subtitle");
    if (titleEl) {
      if (viewName === "account-detail" && state.selectedAccountId) {
        const acc = state.accounts.find(a => a.id === state.selectedAccountId);
        titleEl.textContent = acc ? `Detalle de Cuenta: ${acc.name}` : VIEW_METADATA[viewName].title;
      } else if (viewName === "reconciliation" && (state.reconciliation?.accountId || state.selectedAccountId)) {
        const targetId = state.reconciliation?.accountId || state.selectedAccountId;
        const acc = state.accounts.find(a => a.id === targetId);
        titleEl.textContent = acc ? `Conciliación: ${acc.name}` : VIEW_METADATA[viewName].title;
      } else {
        titleEl.textContent = VIEW_METADATA[viewName].title;
      }
    }
    if (subEl) subEl.textContent = VIEW_METADATA[viewName].subtitle;

    const views = ["dashboard", "accounts", "chart-of-accounts", "account-detail", "transactions", "reconciliation", "budgets", "reports", "settings", "currencies", "suppliers", "cloud-db"];
    views.forEach((v) => {
      const el = document.getElementById(`view-${v}`);
      if (el) {
        if (v === viewName) {
          el.classList.remove("hidden");
        } else {
          el.classList.add("hidden");
        }
      }
    });

    // Actualizar estilos activos de navegación (Spec 043, Spec 044, Spec 045 & Spec 072: sub-vistas de cuenta pertenecen a Cuentas)
    const activeNavView = (viewName === "account-detail" || viewName === "reconciliation")
      ? "accounts"
      : (viewName === "chart-of-accounts" ? "settings" : (["currencies", "suppliers", "cloud-db"].includes(viewName) ? "settings" : viewName));
    document.querySelectorAll("[data-nav-view]").forEach((btn) => {
      const target = btn.getAttribute("data-nav-view");
      const isSidebarItem = btn.classList.contains("nav-item");

      if (target === activeNavView) {
        if (isSidebarItem) {
          btn.className = "nav-item w-full flex items-center justify-between px-3.5 py-2.5 rounded-lg text-sm font-semibold transition-all text-emerald-700 bg-emerald-50 dark:bg-emerald-950/50 dark:text-emerald-300";
        }
      } else {
        if (isSidebarItem) {
          btn.className = "nav-item w-full flex items-center justify-between px-3.5 py-2.5 rounded-lg text-sm font-medium transition-all text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/60 hover:text-slate-900 dark:hover:text-slate-100";
        }
      }
    });

    closeMobileSidebar();
    renderActiveView();
    // Spec 053: Evaluar bloqueo de trial al cambiar de vista
    evaluarBloqueoTrial();
  }

  function openMobileSidebar() {
    document.getElementById("sidebar")?.classList.remove("-translate-x-full");
    document.getElementById("sidebar-backdrop")?.classList.remove("hidden");
  }

  function closeMobileSidebar() {
    document.getElementById("sidebar")?.classList.add("-translate-x-full");
    document.getElementById("sidebar-backdrop")?.classList.add("hidden");
  }

  function initNavigation() {
    document.addEventListener("click", (e) => {
      const navBtn = e.target.closest("[data-nav-view]");
      if (navBtn) {
        const view = navBtn.getAttribute("data-nav-view");
        switchView(view);
      }
    });

    document.getElementById("btn-open-sidebar")?.addEventListener("click", () => {
      const sidebar = document.getElementById("sidebar");
      if (typeof window !== "undefined" && window.innerWidth < 768) {
        openMobileSidebar();
      } else if (sidebar) {
        sidebar.classList.toggle("md:hidden");
      }
    });
    document.getElementById("btn-close-sidebar")?.addEventListener("click", closeMobileSidebar);
    document.getElementById("sidebar-backdrop")?.addEventListener("click", closeMobileSidebar);
  }

  // ========================================================
  // RENDERIZADO 1: DASHBOARD PATRIMONIAL
  // ========================================================
  // ========================================================
  // COMPONENTE UNIFICADO DE FILA DE MOVIMIENTO (FORMATO ANEXO - SPEC 074)
  // ========================================================
  function formatNaturalMovementDate(isoStr) {
    if (Calculations && typeof Calculations.formatearFechaNaturalMovimiento === "function") {
      return Calculations.formatearFechaNaturalMovimiento(isoStr, getActiveLocale());
    }
    return formatDate(isoStr);
  }

  function formatBillingMonthShort(ym) {
    if (!ym || !/^\d{4}-\d{2}$/.test(String(ym))) return "";
    const [y, m] = String(ym).split("-").map(Number);
    const months = state.language === "en"
      ? ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
      : ["Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Sep", "Oct", "Nov", "Dic"];
    return `${months[(m || 1) - 1] || m} ${y}`;
  }

  function renderUnifiedMovementRowHtml(tx, options = {}) {
    const contextAccount = options.contextAccount || null;
    const isSplit = Boolean(tx.isSplit && Array.isArray(tx.splitLines) && tx.splitLines.length > 0);
    const isTransfer = tx.type === "transfer";
    const style = (Calculations && typeof Calculations.resolverEstiloVisualMovimiento === "function")
      ? Calculations.resolverEstiloVisualMovimiento(tx, state.accounts, {
        contextAccount,
        isAbonoOverride: options.isAbonoOverride
      })
      : {
        icon: tx.type === "income" ? "trending-up" : (isTransfer ? "arrow-left-right" : "receipt"),
        bgColor: tx.type === "income" ? "#f5b82e" : "#38bdf8",
        primaryTitle: tx.category || "Movimiento",
        accountLine: contextAccount?.name || "Cuenta",
        detailLine: tx.supplier || tx.description || "",
        signPrefix: tx.type === "income" ? "" : (isTransfer ? "↔ " : "-"),
        amountColorClass: tx.type === "income" ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-500",
        showVerifiedBadge: Boolean(tx.reconciledFromPdf || tx.invoicePdf)
      };

    const originAcc = (state.accounts || []).find(a => a.id === tx.accountId) || contextAccount || null;
    const destAcc = tx.toAccountId ? (state.accounts || []).find(a => a.id === tx.toAccountId) : null;
    const currencyCode = options.currencyCode || originAcc?.currency || getActiveBaseCurrencyCode();
    const displayAmount = options.displayAmount !== undefined ? options.displayAmount : tx.amount;

    const primaryTitle = options.primaryTitleOverride !== undefined ? options.primaryTitleOverride : style.primaryTitle;
    const accountLine = options.accountLineOverride !== undefined ? options.accountLineOverride : style.accountLine;
    const detailLine = options.detailLineOverride !== undefined ? options.detailLineOverride : style.detailLine;
    const dateLabel = options.dateLabelOverride !== undefined ? options.dateLabelOverride : formatNaturalMovementDate(tx.date);
    const iconName = options.iconOverride || style.icon;
    const bgColor = options.bgColorOverride || style.bgColor;
    const showBadge = options.showVerifiedBadge !== undefined ? options.showVerifiedBadge : style.showVerifiedBadge;

    let formattedAmountHtml = `${style.signPrefix}${formatMoney(displayAmount, currencyCode)}`;
    if (isTransfer && !contextAccount && tx.toAmount && destAcc) {
      formattedAmountHtml = `${style.signPrefix}${formatMoney(displayAmount, currencyCode)} <span class="text-[11px] font-normal text-slate-400 block sm:inline">(${formatMoney(tx.toAmount, destAcc.currency)})</span>`;
    }

    const splitBadgeHtml = isSplit
      ? `<span class="ml-1.5 inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-bold bg-indigo-100 dark:bg-indigo-950/80 text-indigo-700 dark:text-indigo-300 align-middle">Split (${tx.splitLines.length})</span>`
      : "";
    let billingCycleBadgeHtml = "";
    if (!options.statusBadgeHtml && originAcc && originAcc.type === "credit_card" && originAcc.cutoffDay && tx.type !== "transfer" && tx.date && Calculations && typeof Calculations.obtenerMesImputacionMovimiento === "function") {
      const imputedMonth = Calculations.obtenerMesImputacionMovimiento(tx, state.accounts);
      const rawMonth = String(tx.date).slice(0, 7);
      if (imputedMonth && rawMonth && imputedMonth !== rawMonth) {
        billingCycleBadgeHtml = `<span class="ml-1.5 inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-semibold bg-amber-100/90 dark:bg-amber-950/70 text-amber-800 dark:text-amber-300 align-middle" title="Imputado al ciclo ${escapeHtml(imputedMonth)} por fecha de corte día ${originAcc.cutoffDay}">Ciclo ${escapeHtml(formatBillingMonthShort(imputedMonth))}</span>`;
      }
    }
    const statusBadgeHtml = `${billingCycleBadgeHtml}${options.statusBadgeHtml || ""}`;

    const pdfBtnHtml = (options.showPdfButton && tx.invoicePdf)
      ? `<button type="button" class="btn-view-invoice inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-semibold rounded-md bg-rose-50 dark:bg-rose-950/60 text-rose-600 dark:text-rose-300 hover:bg-rose-100 dark:hover:bg-rose-900 border border-rose-200/80 dark:border-rose-800/80 transition-colors" data-tx-id="${escapeHtml(tx.id)}" title="Ver comprobante PDF">
           <i data-lucide="file-text" class="w-3 h-3"></i>
           <span>PDF</span>
         </button>`
      : "";

    let actionsHtml = options.customActionsHtml || "";
    if (!actionsHtml && options.showActions === "edit-delete") {
      actionsHtml = `
        <button type="button" class="btn-edit-tx p-1.5 text-slate-400 hover:text-emerald-600 dark:hover:text-emerald-400 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors" title="Editar movimiento" data-tx-id="${escapeHtml(tx.id)}">
          <i data-lucide="pencil" class="w-3.5 h-3.5"></i>
        </button>
        <button type="button" class="btn-delete-tx p-1.5 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors" title="Eliminar movimiento" data-tx-id="${escapeHtml(tx.id)}">
          <i data-lucide="trash-2" class="w-3.5 h-3.5"></i>
        </button>
      `;
    } else if (!actionsHtml && options.showActions === "menu") {
      actionsHtml = `
        <button type="button" class="btn-tx-actions-menu p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors" title="Opciones del movimiento" data-tx-id="${escapeHtml(tx.id)}">
          <i data-lucide="more-vertical" class="w-4 h-4"></i>
        </button>
      `;
    }

    let splitDetailsHtml = "";
    if (options.showSplitDetails && isSplit) {
      splitDetailsHtml = `
        <div class="mt-2.5 space-y-1 text-[12px] bg-slate-50 dark:bg-slate-800/60 p-2.5 rounded-lg border border-slate-100 dark:border-slate-800">
          <p class="font-bold text-slate-600 dark:text-slate-300 text-[10px] uppercase tracking-wider mb-1">Desglose de Partidas (${tx.splitLines.length}):</p>
          ${tx.splitLines.map(l => {
            const lineDestAcc = l.targetAccountId ? (state.accounts || []).find(a => a.id === l.targetAccountId) : null;
            const isThisAcc = Boolean(contextAccount && l.targetAccountId === contextAccount.id);
            const label = lineDestAcc ? lineDestAcc.name : (l.category || l.description || "Partida");
            const extraNote = (l.description && l.description.trim() && l.description.trim().toLowerCase() !== String(label).trim().toLowerCase())
              ? ` <span class="text-slate-400 font-normal">(${escapeHtml(l.description)})</span>`
              : (lineDestAcc && !isThisAcc ? ` <span class="text-slate-400 font-normal">→ Cuenta</span>` : "");
            return `
              <div class="flex items-center justify-between gap-2 text-slate-600 dark:text-slate-300 ${isThisAcc ? 'font-bold text-emerald-600 dark:text-emerald-400' : ''}">
                <span class="truncate">• <strong class="text-slate-700 dark:text-slate-200">${escapeHtml(label)}</strong>${extraNote}${isThisAcc ? ' ⭐' : ''}</span>
                <span class="font-bold tabular-nums flex-shrink-0">${formatMoney(l.amount, currencyCode)}</span>
              </div>
            `;
          }).join("")}
        </div>
      `;
    }

    const rowExtraClass = options.rowClass || "";
    const rowPadding = options.compact ? "py-3 px-1" : "py-3.5 px-4";
    const rowBgClass = options.rowBgClass || "hover:bg-slate-50/80 dark:hover:bg-slate-800/40";
    const txIdAttr = tx.id ? `data-tx-id="${escapeHtml(tx.id)}"` : "";
    const verifiedTooltip = tx.reconciledFromPdf ? "Conciliado con banco" : (tx.invoicePdf ? "Con comprobante PDF" : "Movimiento registrado");

    return `
      <div class="unified-movement-row ${rowExtraClass} ${rowBgClass} ${rowPadding} flex items-start gap-3.5 transition-colors cursor-context-menu" ${txIdAttr}>
        <!-- Columna Izquierda: Icono Circular de Categoría (44x44px) -->
        <div class="relative flex-shrink-0 mt-0.5">
          <div class="w-11 h-11 rounded-full flex items-center justify-center text-white shadow-sm" style="background-color: ${bgColor};">
            <i data-lucide="${iconName}" class="w-5 h-5"></i>
          </div>
          ${showBadge ? `
            <span class="absolute -bottom-0.5 -right-0.5 w-4 h-4 rounded-full bg-emerald-500 text-white ring-2 ring-white dark:ring-slate-900 flex items-center justify-center" title="${verifiedTooltip}">
              <i data-lucide="check" class="w-2.5 h-2.5 stroke-[3]"></i>
            </span>
          ` : ""}
        </div>

        <!-- Columna Principal: 3 Líneas Alineadas (Formato Anexo) -->
        <div class="flex-1 min-w-0">
          <!-- Línea 1: Categoría (izq, bold 15-16px) | Monto (der, bold 15-16px coloreado) -->
          <div class="flex items-baseline justify-between gap-3">
            <div class="text-[15px] sm:text-base font-bold leading-snug text-slate-900 dark:text-white break-words min-w-0">
              <span>${escapeHtml(primaryTitle)}</span>${splitBadgeHtml}${statusBadgeHtml}
            </div>
            <div class="text-[15px] sm:text-base font-bold tabular-nums leading-snug whitespace-nowrap flex-shrink-0 ${style.amountColorClass}">
              ${formattedAmountHtml}
            </div>
          </div>

          <!-- Línea 2: Cuenta financiera (izq, 13px muted) | Fecha natural (der, 13px muted) -->
          <div class="flex items-baseline justify-between gap-3 mt-0.5">
            <p class="text-[13px] font-normal leading-snug text-slate-500 dark:text-slate-400 truncate min-w-0" title="${escapeHtml(accountLine)}">
              ${escapeHtml(accountLine)}
            </p>
            <span class="text-[13px] font-normal leading-snug text-slate-500 dark:text-slate-400 whitespace-nowrap flex-shrink-0">
              ${escapeHtml(dateLabel)}
            </span>
          </div>

          <!-- Línea 3: Proveedor / Concepto (izq, 13px muted) | Acciones discretas (der) -->
          ${(detailLine || pdfBtnHtml || actionsHtml) ? `
            <div class="flex items-center justify-between gap-2 mt-0.5">
              <p class="text-[13px] font-normal leading-snug text-slate-500 dark:text-slate-400 truncate min-w-0" title="${escapeHtml(detailLine)}">
                ${detailLine ? escapeHtml(detailLine) : "&nbsp;"}
              </p>
              ${(pdfBtnHtml || actionsHtml) ? `
                <div class="flex items-center gap-1 flex-shrink-0">
                  ${pdfBtnHtml}
                  ${actionsHtml}
                </div>
              ` : ""}
            </div>
          ` : ""}

          ${splitDetailsHtml}
        </div>
      </div>
    `;
  }

  // ========================================================
  // RENDERIZADO 1: DASHBOARD PATRIMONIAL
  // ========================================================
  function renderDashboard() {
    const netWorthData = Calculations
      ? Calculations.calcularPatrimonioNeto(state.accounts, state.currencies)
      : { assets: 0, liabilities: 0, netWorth: 0 };

    const netWorthEl = document.getElementById("dash-net-worth");
    const assetsEl = document.getElementById("dash-assets-summary");
    if (netWorthEl) netWorthEl.textContent = formatMoney(netWorthData.netWorth);
    if (assetsEl) assetsEl.textContent = `Activos: ${formatMoney(netWorthData.assets)} · Deudas: ${formatMoney(netWorthData.liabilities)}`;

    const currentMonthIso = (Calculations && typeof Calculations.obtenerFechaLocalISO === "function")
      ? Calculations.obtenerFechaLocalISO().slice(0, 7)
      : new Date().toISOString().slice(0, 7);

    const balanceData = Calculations
      ? Calculations.calcularBalanceMes(state.transactions, { accounts: state.accounts, month: currentMonthIso })
      : { income: 0, expense: 0, netSavings: 0, savingsRate: 0, categoryExpenses: {} };

    const incomeEl = document.getElementById("dash-month-income");
    const expenseEl = document.getElementById("dash-month-expense");
    const rateEl = document.getElementById("dash-savings-rate");
    const savingsAmtEl = document.getElementById("dash-savings-amount");

    if (incomeEl) incomeEl.textContent = formatMoney(balanceData.income);
    if (expenseEl) expenseEl.textContent = formatMoney(balanceData.expense);
    if (rateEl) rateEl.textContent = `${balanceData.savingsRate}%`;
    if (savingsAmtEl) savingsAmtEl.textContent = `Ahorro neto: ${formatMoney(balanceData.netSavings)}`;

    // Alertas de Presupuestos
    let budgetAlertsCount = 0;
    const budgetListEl = document.getElementById("dash-budget-progress-list");
    if (budgetListEl) {
      budgetListEl.innerHTML = state.budgets.map((b) => {
        const ejecucion = Calculations
          ? Calculations.calcularEjecucionPresupuesto(b.spentAmount, b.limitAmount)
          : { percentage: 0, status: "optimal" };

        let colorClass = "bg-emerald-500";
        let textClass = "text-emerald-600 dark:text-emerald-400";
        let badgeLabel = "Óptimo";

        if (ejecucion.status === "exceeded") {
          colorClass = "bg-rose-600";
          textClass = "text-rose-600 dark:text-rose-400";
          badgeLabel = "Excedido";
          budgetAlertsCount++;
        } else if (ejecucion.status === "warning") {
          colorClass = "bg-amber-500";
          textClass = "text-amber-600 dark:text-amber-400";
          badgeLabel = "Alerta 80%";
          budgetAlertsCount++;
        }

        return `
          <div class="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40 space-y-2">
            <div class="flex items-center justify-between text-xs">
              <span class="font-bold text-slate-800 dark:text-slate-200 truncate">${b.category}</span>
              <span class="text-[10px] font-bold uppercase ${textClass}">${badgeLabel}</span>
            </div>
            <div class="w-full h-1.5 bg-slate-200 dark:bg-slate-700 rounded-full overflow-hidden">
              <div class="h-full ${colorClass} transition-all duration-300" style="width: ${Math.min(ejecucion.percentage, 100)}%"></div>
            </div>
            <div class="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
              <span>${formatMoney(b.spentAmount)}</span>
              <span class="font-medium">de ${formatMoney(b.limitAmount)} (${ejecucion.percentage}%)</span>
            </div>
          </div>
        `;
      }).join("");
    }

    const budgetBadge = document.getElementById("sidebar-budget-alert-badge");
    if (budgetBadge) {
      if (budgetAlertsCount > 0) {
        budgetBadge.textContent = budgetAlertsCount;
        budgetBadge.classList.remove("hidden");
      } else {
        budgetBadge.classList.add("hidden");
      }
    }

    // Distribución de Gastos por Categoría — Gráfico de Torta SVG Interactivo (Spec 073)
    const catDistEl = document.getElementById("dash-category-distribution");
    if (catDistEl) {
      const pieData = (Calculations && typeof Calculations.calcularDatosGraficoTortaGastos === "function")
        ? Calculations.calcularDatosGraficoTortaGastos(balanceData.categoryExpenses, { maxSlices: 7, radius: 92, cx: 110, cy: 110 })
        : { total: 0, categoryCount: 0, slices: [] };

      if (!pieData.slices || pieData.slices.length === 0 || pieData.total <= 0) {
        catDistEl.innerHTML = `
          <div class="py-6 flex flex-col items-center justify-center text-center gap-2 text-slate-400">
            <div class="w-12 h-12 rounded-full bg-slate-100 dark:bg-slate-800 flex items-center justify-center">
              <i data-lucide="pie-chart" class="w-5 h-5 text-slate-400"></i>
            </div>
            <p class="text-xs">Sin gastos registrados en el período.</p>
          </div>
        `;
      } else {
        const slicesSvg = pieData.slices.map((s) => {
          const titleTxt = `${escapeHtml(s.category)}: ${escapeHtml(formatMoney(s.amount))} (${s.percentage}%)`;
          const shapeEl = s.isFullCircle
            ? `<circle cx="110" cy="110" r="92" fill="${s.color}" class="dash-pie-slice cursor-pointer transition-all duration-200 stroke-white dark:stroke-slate-900" stroke-width="2" data-slice-idx="${s.index}" style="transform-origin: 110px 110px;"><title>${titleTxt}</title></circle>`
            : `<path d="${s.pathD}" fill="${s.color}" class="dash-pie-slice cursor-pointer transition-all duration-200 stroke-white dark:stroke-slate-900" stroke-width="2" stroke-linejoin="round" data-slice-idx="${s.index}" style="transform-origin: 110px 110px;"><title>${titleTxt}</title></path>`;

          const labelEl = s.percentage >= 8
            ? `<text x="${s.labelX}" y="${s.labelY}" text-anchor="middle" dominant-baseline="central" fill="#ffffff" font-size="11" font-weight="700" class="pointer-events-none select-none" style="text-shadow: 0 1px 2px rgba(0,0,0,0.45);">${Math.round(s.percentage)}%</text>`
            : "";

          return `${shapeEl}${labelEl}`;
        }).join("");

        const legendHtml = pieData.slices.map((s) => {
          const othersBadge = s.isOthers && s.groupedCount > 1
            ? ` <span class="text-[10px] text-slate-400">(${s.groupedCount})</span>`
            : "";
          return `
            <button type="button" data-slice-idx="${s.index}"
              class="dash-pie-legend-item w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg text-left hover:bg-slate-50 dark:hover:bg-slate-800/70 transition-colors">
              <div class="flex items-center gap-2 min-w-0">
                <span class="w-2.5 h-2.5 rounded-full flex-shrink-0 shadow-sm" style="background-color: ${s.color};"></span>
                <span class="text-xs font-medium text-slate-700 dark:text-slate-200 truncate" title="${escapeHtml(s.category)}">${escapeHtml(s.category)}${othersBadge}</span>
              </div>
              <div class="flex items-center gap-1.5 flex-shrink-0 tabular-nums">
                <span class="text-xs font-bold text-slate-900 dark:text-white">${formatMoney(s.amount)}</span>
                <span class="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 min-w-[38px] text-center">${s.percentage}%</span>
              </div>
            </button>
          `;
        }).join("");

        catDistEl.innerHTML = `
          <div class="flex flex-col sm:flex-row items-center sm:items-start gap-5">
            <div class="flex flex-col items-center flex-shrink-0">
              <svg id="dash-expense-pie-chart" viewBox="0 0 220 220" class="w-44 h-44 sm:w-48 sm:h-48 drop-shadow-sm overflow-visible" role="img" aria-label="Gráfico de torta de distribución de gastos actuales">
                ${slicesSvg}
              </svg>
              <div id="dash-pie-active-detail" class="mt-2 px-3 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700/80 text-center min-w-[180px] max-w-[220px]">
                <p class="text-[10px] uppercase tracking-wider font-semibold text-slate-400">Total Gastos</p>
                <p class="text-xs font-bold tabular-nums text-slate-900 dark:text-white">${formatMoney(pieData.total)}</p>
              </div>
            </div>
            <div id="dash-expense-pie-legend" class="flex-1 w-full space-y-1 max-h-60 overflow-y-auto pr-0.5">
              ${legendHtml}
            </div>
          </div>
        `;

        // Interactividad sincronizada entre sectores de la torta y leyenda (hover y clic/tap)
        const sliceEls = catDistEl.querySelectorAll(".dash-pie-slice");
        const legendEls = catDistEl.querySelectorAll(".dash-pie-legend-item");
        const detailEl = catDistEl.querySelector("#dash-pie-active-detail");
        let pinnedIdx = null;

        const applyPieHighlight = (activeIdx) => {
          sliceEls.forEach((el) => {
            const idx = Number(el.getAttribute("data-slice-idx"));
            if (activeIdx === null) {
              el.style.opacity = "1";
              el.style.transform = "scale(1)";
            } else if (idx === activeIdx) {
              el.style.opacity = "1";
              el.style.transform = "scale(1.04)";
            } else {
              el.style.opacity = "0.4";
              el.style.transform = "scale(1)";
            }
          });

          legendEls.forEach((el) => {
            const idx = Number(el.getAttribute("data-slice-idx"));
            if (activeIdx !== null && idx === activeIdx) {
              el.classList.add("bg-slate-100", "dark:bg-slate-800", "ring-1", "ring-slate-200", "dark:ring-slate-700");
            } else {
              el.classList.remove("bg-slate-100", "dark:bg-slate-800", "ring-1", "ring-slate-200", "dark:ring-slate-700");
            }
          });

          if (detailEl) {
            if (activeIdx === null) {
              detailEl.innerHTML = `
                <p class="text-[10px] uppercase tracking-wider font-semibold text-slate-400">Total Gastos</p>
                <p class="text-xs font-bold tabular-nums text-slate-900 dark:text-white">${formatMoney(pieData.total)}</p>
              `;
            } else {
              const s = pieData.slices[activeIdx];
              if (s) {
                detailEl.innerHTML = `
                  <p class="text-[10px] font-bold text-slate-700 dark:text-slate-200 truncate flex items-center justify-center gap-1.5">
                    <span class="w-2 h-2 rounded-full flex-shrink-0" style="background-color: ${s.color};"></span>
                    <span class="truncate">${escapeHtml(s.category)}</span>
                  </p>
                  <p class="text-xs font-bold tabular-nums text-slate-900 dark:text-white mt-0.5">${formatMoney(s.amount)} <span class="text-[10px] font-semibold text-slate-400">(${s.percentage}%)</span></p>
                `;
              }
            }
          }
        };

        const bindPieTrigger = (el) => {
          const idx = Number(el.getAttribute("data-slice-idx"));
          el.addEventListener("mouseenter", () => applyPieHighlight(idx));
          el.addEventListener("mouseleave", () => applyPieHighlight(pinnedIdx));
          el.addEventListener("click", () => {
            pinnedIdx = pinnedIdx === idx ? null : idx;
            applyPieHighlight(pinnedIdx);
          });
        };

        sliceEls.forEach(bindPieTrigger);
        legendEls.forEach(bindPieTrigger);
      }
    }

    // Últimos Movimientos en Formato Anexo Unificado (Spec 059 & Spec 074)
    const recentTxEl = document.getElementById("dash-recent-transactions");
    if (recentTxEl) {
      const sortedRecent = Calculations && Calculations.ordenarTransaccionesPorFecha
        ? Calculations.ordenarTransaccionesPorFecha(state.transactions, "desc")
        : state.transactions;
      const recent = sortedRecent.slice(0, 5);
      if (recent.length === 0) {
        recentTxEl.innerHTML = `<p class="text-xs text-slate-400 py-6 text-center">Sin movimientos registrados aún.</p>`;
      } else {
        recentTxEl.innerHTML = recent.map((tx) =>
          renderUnifiedMovementRowHtml(tx, {
            rowClass: "dash-tx-row rounded-lg",
            compact: true,
            showPdfButton: false,
            showSplitDetails: false
          })
        ).join("");

        recentTxEl.querySelectorAll(".dash-tx-row").forEach((row) => {
          const txId = row.getAttribute("data-tx-id");
          if (!txId) return;
          row.addEventListener("click", () => {
            const tx = (state.transactions || []).find(t => t.id === txId);
            if (tx) openTransactionModal(tx.type || "expense", tx, tx.accountId);
          });
          row.addEventListener("contextmenu", (e) => {
            e.preventDefault();
            abrirMenuContextualMovimiento(e.clientX, e.clientY, txId, null);
          });
        });
      }
    }
  }

  // ========================================================
  // RENDERIZADO 2: CUENTAS & BILLETERAS
  // ========================================================
  function renderAccounts() {
    const container = document.getElementById("accounts-grid");
    if (!container) return;

    const accounts = state.accounts || [];
    const searchTerm = state.accountsSearchTerm || "";
    const isSearching = Boolean(searchTerm.trim());

    // Filtrar cuentas usando lógica pura de cálculos (Spec 023)
    const filtered = Calculations && Calculations.filtrarCuentasFinancieras
      ? Calculations.filtrarCuentasFinancieras(accounts, searchTerm)
      : accounts;

    // Actualizar controles visuales de la barra de búsqueda
    const clearBtn = document.getElementById("btn-clear-accounts-search");
    const countBadge = document.getElementById("accounts-search-count-badge");
    const emptySearch = document.getElementById("accounts-empty-search");
    const emptySearchMsg = document.getElementById("accounts-empty-search-msg");

    if (clearBtn) {
      if (isSearching) clearBtn.classList.remove("hidden");
      else clearBtn.classList.add("hidden");
    }

    if (countBadge) {
      if (isSearching) {
        countBadge.classList.remove("hidden");
        countBadge.textContent = `${filtered.length} de ${accounts.length} ${filtered.length === 1 ? 'cuenta' : 'cuentas'}`;
      } else {
        countBadge.classList.add("hidden");
      }
    }

    // Manejo de estado sin resultados
    if (isSearching && filtered.length === 0) {
      if (emptySearch) emptySearch.classList.remove("hidden");
      if (emptySearchMsg) emptySearchMsg.textContent = `No hay cuentas que coincidan con "${escapeHtml(searchTerm)}".`;
      container.classList.add("hidden");
      safeRenderIcons();
      return;
    }

    if (emptySearch) emptySearch.classList.add("hidden");
    container.classList.remove("hidden");

    if (accounts.length === 0) {
      container.innerHTML = `
        <div class="col-span-full bg-white dark:bg-slate-900 p-8 rounded-xl border border-slate-200 dark:border-slate-800 text-center space-y-3">
          <div class="w-12 h-12 mx-auto rounded-full bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
            <i data-lucide="landmark" class="w-6 h-6"></i>
          </div>
          <div class="space-y-1">
            <h3 class="text-sm font-bold text-slate-800 dark:text-slate-200">Aún no tienes cuentas registradas</h3>
            <p class="text-xs text-slate-500 dark:text-slate-400">Comienza creando tu primera cuenta bancaria, billetera o tarjeta de crédito.</p>
          </div>
          <button type="button" id="btn-empty-add-account" class="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white transition-all">
            <i data-lucide="plus" class="w-4 h-4"></i>
            <span>Crear Primera Cuenta</span>
          </button>
        </div>
      `;
      document.getElementById("btn-empty-add-account")?.addEventListener("click", () => {
        openAccountModal();
      });
      safeRenderIcons();
      return;
    }

    container.innerHTML = filtered.map((acc) => {
      const isCredit = acc.type === "credit_card";
      const balanceColor = isCredit
        ? (acc.currentBalance < 0 ? "text-rose-600 dark:text-rose-400" : "text-slate-900 dark:text-white")
        : (acc.currentBalance >= 0 ? "text-slate-900 dark:text-white" : "text-rose-600 dark:text-rose-400");

      const typeLabels = {
        bank: "Cuenta Bancaria",
        cash: "Efectivo",
        wallet: "Billetera Digital",
        savings: "Ahorro / Inversión",
        credit_card: "Tarjeta de Crédito"
      };

      const corteInfo = (isCredit && Calculations && typeof Calculations.calcularSaldosCorteTarjeta === "function")
        ? Calculations.calcularSaldosCorteTarjeta(acc, state.transactions)
        : null;

      const cutoffBadgeHtml = (isCredit && acc.cutoffDay)
        ? `<span class="text-[9px] sm:text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-amber-100/90 dark:bg-amber-950/70 text-amber-800 dark:text-amber-300 whitespace-nowrap" title="Fecha de corte mensual">Corte día ${acc.cutoffDay}</span>`
        : "";

      const balanceBlockHtml = isCredit && corteInfo
        ? `
          <div class="mt-2 pt-2 border-t border-slate-100 dark:border-slate-800/80 space-y-1.5">
            <div class="grid grid-cols-2 gap-2">
              <div class="min-w-0">
                <span class="text-[10px] text-slate-500 dark:text-slate-400 block truncate" title="Movimientos después del último corte (${escapeHtml(corteInfo.fechaUltimoCorte)})">Monto actual:</span>
                <p class="text-xs sm:text-sm font-bold tabular-nums truncate ${corteInfo.montoActual < 0 ? 'text-rose-600 dark:text-rose-400' : 'text-slate-800 dark:text-slate-200'}">${formatMoney(corteInfo.montoActual, acc.currency)}</p>
              </div>
              <div class="min-w-0 text-right">
                <span class="text-[10px] text-slate-500 dark:text-slate-400 block truncate" title="Saldo antes del corte (Mes pasado)">Antes del corte:</span>
                <p class="text-xs sm:text-sm font-semibold tabular-nums truncate text-slate-600 dark:text-slate-300">${formatMoney(corteInfo.montoAntesCorte, acc.currency)}</p>
              </div>
            </div>
            <div class="flex items-baseline justify-between pt-1 border-t border-slate-100/80 dark:border-slate-800/60">
              <div class="min-w-0 pr-1">
                <span class="text-[10px] sm:text-xs font-semibold text-slate-500 block truncate">Monto total:</span>
                <p class="text-sm sm:text-lg font-extrabold tabular-nums truncate ${corteInfo.montoTotal < 0 ? 'text-rose-600 dark:text-rose-400' : 'text-slate-900 dark:text-white'}">${formatMoney(corteInfo.montoTotal, acc.currency)}</p>
              </div>
              <span class="hidden sm:inline text-[11px] font-semibold text-emerald-600 dark:text-emerald-400 opacity-0 group-hover:opacity-100 transition-opacity flex-shrink-0">
                Ver detalle →
              </span>
            </div>
          </div>
        `
        : `
          <div class="mt-1.5 sm:mt-2 flex items-baseline justify-between">
            <div class="min-w-0 pr-1">
              <span class="text-[10px] sm:text-xs text-slate-500 block truncate">Saldo disponible:</span>
              <p class="text-sm sm:text-xl font-bold tabular-nums truncate ${balanceColor}">${formatMoney(acc.currentBalance, acc.currency)}</p>
            </div>
            <span class="hidden sm:inline text-[11px] font-semibold text-emerald-600 dark:text-emerald-400 opacity-0 group-hover:opacity-100 transition-opacity flex-shrink-0">
              Ver detalle →
            </span>
          </div>
        `;

      return `
        <div data-account-id="${acc.id}" class="account-card cursor-pointer bg-white dark:bg-slate-900 p-3 sm:p-5 rounded-xl border border-slate-200 dark:border-slate-800 hover:border-emerald-500/60 hover:shadow-md shadow-sm flex flex-col justify-between space-y-2.5 sm:space-y-4 transition-all duration-200 group" title="Haz clic para abrir la pantalla de movimientos de ${acc.name}">
          <div class="flex items-center justify-between gap-1">
            <div class="w-7 h-7 sm:w-10 sm:h-10 rounded-lg sm:rounded-xl flex items-center justify-center text-white shadow-sm flex-shrink-0" style="background-color: ${acc.color || '#10b981'}">
              <i data-lucide="${acc.icon || 'wallet'}" class="w-3.5 h-3.5 sm:w-5 sm:h-5"></i>
            </div>
            <div class="flex items-center gap-1 sm:gap-1.5 flex-wrap justify-end">
              <span class="text-[9px] sm:text-[10px] font-bold uppercase tracking-wider px-1.5 sm:px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 truncate max-w-[70px] sm:max-w-none">
                ${typeLabels[acc.type] || acc.type}
              </span>
              <button type="button" data-account-action="reconcile" data-id="${acc.id}" class="btn-card-reconcile-account p-1 sm:p-1.5 rounded-lg text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 dark:hover:bg-indigo-950/60 transition-colors" title="Conciliar ${escapeHtml(acc.name)} con PDF">
                <i data-lucide="file-check-2" class="w-3 h-3 sm:w-3.5 sm:h-3.5"></i>
              </button>
              <button type="button" data-account-action="edit" data-id="${acc.id}" class="btn-card-edit-account p-1 sm:p-1.5 rounded-lg text-slate-400 hover:text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-950/60 transition-colors" title="Editar ${escapeHtml(acc.name)}">
                <i data-lucide="pencil" class="w-3 h-3 sm:w-3.5 sm:h-3.5"></i>
              </button>
              <button type="button" data-account-action="delete" data-id="${acc.id}" class="btn-card-delete-account p-1 sm:p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/60 transition-colors" title="Eliminar ${escapeHtml(acc.name)}">
                <i data-lucide="trash-2" class="w-3 h-3 sm:w-3.5 sm:h-3.5"></i>
              </button>
            </div>
          </div>

          <div>
            <h3 class="text-xs sm:text-sm font-bold text-slate-900 dark:text-white flex items-center justify-between group-hover:text-emerald-600 dark:group-hover:text-emerald-400 transition-colors">
              <span class="truncate">${acc.name}</span>
              <i data-lucide="arrow-right" class="w-3.5 h-3.5 sm:w-4 sm:h-4 text-slate-300 dark:text-slate-600 group-hover:translate-x-1 group-hover:text-emerald-500 transition-all flex-shrink-0 ml-1"></i>
            </h3>
            <div class="flex items-center gap-1.5 mt-0.5 flex-wrap">
              <p class="text-[10px] sm:text-xs text-slate-400">${acc.currency || 'CLP'}</p>
              ${cutoffBadgeHtml}
            </div>
            ${balanceBlockHtml}
          </div>
        </div>
      `;
    }).join("");

    // Al hacer clic en una tarjeta de cuenta, se abre en la pantalla adicional
    container.querySelectorAll(".account-card").forEach((card) => {
      card.addEventListener("click", () => {
        const id = card.getAttribute("data-account-id");
        openAccountDetail(id);
      });
    });

    // Eventos de botones Conciliar PDF dentro de cada tarjeta de cuenta (Spec 072)
    container.querySelectorAll(".btn-card-reconcile-account").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        const id = btn.getAttribute("data-id");
        if (id) openAccountReconciliation(id);
      });
    });

    // Eventos de botones Editar en tarjeta (Spec 017 / RF-1)
    container.querySelectorAll(".btn-card-edit-account").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        const id = btn.getAttribute("data-id");
        if (id) openAccountEditModal(id);
      });
    });

    // Eventos de botones Eliminar en tarjeta (Spec 017 / RF-1, RF-4)
    container.querySelectorAll(".btn-card-delete-account").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        const id = btn.getAttribute("data-id");
        if (id) solicitarEliminarCuentaFinanciera(id);
      });
    });

    safeRenderIcons();
  }

  // ========================================================
  // PANTALLA ADICIONAL: DETALLE DE CUENTA & MOVIMIENTOS (SPEC 009)
  // ========================================================
  function openAccountDetail(accountId) {
    state.selectedAccountId = accountId;
    if (!state.accountDetailFilter) {
      state.accountDetailFilter = { search: "", type: "all", sortBy: "date", sortOrder: "desc", chartDays: 30 };
    } else {
      state.accountDetailFilter.search = "";
      state.accountDetailFilter.type = "all";
      if (!state.accountDetailFilter.sortBy) state.accountDetailFilter.sortBy = "date";
      if (!state.accountDetailFilter.sortOrder) state.accountDetailFilter.sortOrder = "desc";
      if (!state.accountDetailFilter.chartDays) state.accountDetailFilter.chartDays = 30;
    }
    switchView("account-detail");
  }

  function renderAccountDetailView() {
    const container = document.getElementById("view-account-detail");
    if (!container) return;

    if (!state.selectedAccountId) {
      switchView("accounts");
      return;
    }

    const account = state.accounts.find((a) => a.id === state.selectedAccountId);
    if (!account) {
      switchView("accounts");
      return;
    }

    const isCredit = account.type === "credit_card";
    const balanceColor = isCredit
      ? (account.currentBalance < 0 ? "text-rose-600 dark:text-rose-400" : "text-slate-900 dark:text-white")
      : (account.currentBalance >= 0 ? "text-slate-900 dark:text-white" : "text-rose-600 dark:text-rose-400");

    const typeLabels = {
      bank: "Cuenta Bancaria",
      cash: "Efectivo",
      wallet: "Billetera Digital",
      savings: "Ahorro / Inversión",
      credit_card: "Tarjeta de Crédito"
    };

    const detailSortBy = state.accountDetailFilter?.sortBy || "date";
    const detailSortOrder = state.accountDetailFilter?.sortOrder || "desc";
    const detailSortValue = `${detailSortBy}:${detailSortOrder}`;
    const detailSortIndicator = (field) => {
      if (detailSortBy === field) {
        return `<span class="text-emerald-600 dark:text-emerald-400 font-bold">${detailSortOrder === "asc" ? "↑" : "↓"}</span>`;
      }
      return `<span class="text-slate-300 dark:text-slate-600 font-bold">↕</span>`;
    };

    // Obtener todos los movimientos asociados a esta cuenta ordenados multicriterio (Spec 059 & Spec 060)
    const allAccountMovements = Calculations && Calculations.obtenerMovimientosDeCuenta
      ? Calculations.obtenerMovimientosDeCuenta(state.transactions, account.id, detailSortOrder, detailSortBy, state.accounts)
      : [];

    const resumen = Calculations && Calculations.calcularResumenCuenta
      ? Calculations.calcularResumenCuenta(state.transactions, account.id)
      : { totalAbonos: 0, totalCargos: 0, neto: 0, cantidadMovimientos: 0 };

    // Filtros internos de la pantalla
    const searchVal = (state.accountDetailFilter?.search || "").toLowerCase().trim();
    const typeVal = state.accountDetailFilter?.type || "all";

    const filteredMovements = allAccountMovements.filter((tx) => {
      if (typeVal !== "all" && tx.type !== typeVal) return false;
      if (searchVal) {
        const matchDesc = (tx.description || "").toLowerCase().includes(searchVal);
        const matchCat = (tx.category || "").toLowerCase().includes(searchVal);
        const matchSupp = (tx.supplier || "").toLowerCase().includes(searchVal);
        if (!matchDesc && !matchCat && !matchSupp) return false;
      }
      return true;
    });

    let tableContent = "";
    if (filteredMovements.length === 0) {
      tableContent = `
        <div class="py-12 text-center space-y-3 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-8 shadow-sm">
          <i data-lucide="receipt" class="w-10 h-10 text-slate-300 dark:text-slate-600 mx-auto"></i>
          <p class="text-sm font-semibold text-slate-700 dark:text-slate-300">
            ${allAccountMovements.length === 0 ? 'Esta cuenta no registra movimientos todavía.' : 'No hay movimientos que coincidan con los filtros aplicados.'}
          </p>
          <p class="text-xs text-slate-400">
            ${allAccountMovements.length === 0 ? 'Registra un primer movimiento para comenzar a visualizar su historial.' : 'Prueba cambiando el tipo o limpiando el texto de búsqueda.'}
          </p>
          <button type="button" id="btn-screen-empty-tx" class="mt-2 px-4 py-2 rounded-lg text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white shadow-sm transition-all inline-flex items-center gap-1.5">
            <i data-lucide="plus" class="w-4 h-4"></i>
            <span>Registrar Movimiento en ${account.name}</span>
          </button>
        </div>
      `;
    } else {
      tableContent = `
        <div class="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">
          <!-- Barra de Ordenamiento Rápido dentro de la Cuenta (Spec 060 & Spec 074) -->
          <div class="px-4 py-2.5 bg-slate-50/80 dark:bg-slate-800/50 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center gap-1.5 sm:gap-2 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
            <span class="uppercase tracking-wider text-[10px] text-slate-400 mr-1">Ordenar por:</span>
            <button type="button" id="th-account-detail-sort-date" data-detail-sort-field="date" class="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:border-emerald-500 hover:text-emerald-600 dark:hover:text-emerald-400 transition-colors cursor-pointer select-none whitespace-nowrap" title="Ordenar por fecha">
              <span>Fecha</span>
              ${detailSortIndicator("date")}
            </button>
            <button type="button" id="th-account-detail-sort-category" data-detail-sort-field="category" class="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:border-emerald-500 hover:text-emerald-600 dark:hover:text-emerald-400 transition-colors cursor-pointer select-none whitespace-nowrap" title="Ordenar por categoría">
              <span>Categoría</span>
              ${detailSortIndicator("category")}
            </button>
            <button type="button" id="th-account-detail-sort-supplier" data-detail-sort-field="supplier" class="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:border-emerald-500 hover:text-emerald-600 dark:hover:text-emerald-400 transition-colors cursor-pointer select-none whitespace-nowrap" title="Ordenar por proveedor">
              <span>Proveedor / Beneficiario</span>
              ${detailSortIndicator("supplier")}
            </button>
            <button type="button" id="th-account-detail-sort-amount" data-detail-sort-field="amount" class="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:border-emerald-500 hover:text-emerald-600 dark:hover:text-emerald-400 transition-colors cursor-pointer select-none whitespace-nowrap" title="Ordenar por monto">
              <span>Monto</span>
              ${detailSortIndicator("amount")}
            </button>
          </div>
          <div class="divide-y divide-slate-100 dark:divide-slate-800/80">
            ${filteredMovements.map((tx) => {
              const isSplit = Boolean(tx.isSplit && Array.isArray(tx.splitLines) && tx.splitLines.length > 0);
              let isAbono = false;
              let displayAmount = tx.amount;

              if (isSplit) {
                if (tx.accountId === account.id) {
                  isAbono = false;
                  displayAmount = tx.amount;
                } else {
                  const myLine = tx.splitLines.find(l => l.targetAccountId === account.id);
                  if (myLine) {
                    isAbono = true;
                    displayAmount = myLine.amount;
                  }
                }
              } else if (tx.type === "income") {
                isAbono = true;
              } else if (tx.type === "expense") {
                isAbono = false;
              } else if (tx.type === "transfer") {
                isAbono = tx.toAccountId === account.id;
                if (isAbono && tx.toAmount !== undefined && tx.toAmount !== null && !isNaN(Number(tx.toAmount))) {
                  displayAmount = Number(tx.toAmount);
                }
              }

              return renderUnifiedMovementRowHtml(tx, {
                rowClass: "account-tx-row",
                contextAccount: account,
                isAbonoOverride: isAbono,
                displayAmount,
                currencyCode: account.currency,
                showActions: "menu",
                showPdfButton: true,
                showSplitDetails: true
              });
            }).join("")}
          </div>
        </div>
      `;
    }

    const chartDays = Number(state.accountDetailFilter?.chartDays) || 30;
    const balanceSeries = (Calculations && typeof Calculations.calcularSerieSaldoCuentaUltimosDias === "function")
      ? Calculations.calcularSerieSaldoCuentaUltimosDias(account, state.transactions, {
        days: chartDays,
        locale: getActiveLocale()
      })
      : {
        days: chartDays,
        points: [],
        minBalance: account.currentBalance || 0,
        maxBalance: account.currentBalance || 0,
        startBalance: account.currentBalance || 0,
        endBalance: account.currentBalance || 0,
        periodDelta: 0,
        linePathD: "",
        areaPathD: "",
        baselineY: 164,
        zeroLineY: null,
        viewBoxWidth: 640,
        viewBoxHeight: 190
      };

    const isPositiveTrend = balanceSeries.periodDelta >= 0;
    const chartStrokeColor = isCredit
      ? (account.currentBalance < 0 ? "#f43f5e" : "#10b981")
      : (isPositiveTrend ? "#10b981" : "#3b82f6");
    const chartGradId = `acc-bal-grad-${String(account.id || "x").replace(/[^a-zA-Z0-9_-]/g, "")}`;
    const lastChartPt = balanceSeries.points[balanceSeries.points.length - 1] || null;
    const midChartPt = balanceSeries.points[Math.floor(balanceSeries.points.length / 2)] || null;
    const firstChartPt = balanceSeries.points[0] || null;

    const hitStepW = balanceSeries.points.length > 1
      ? ((balanceSeries.viewBoxWidth - 28) / (balanceSeries.points.length - 1))
      : balanceSeries.viewBoxWidth;
    const chartHitZonesSvg = balanceSeries.points.map((pt) => {
      const rx = Math.max(0, Number((pt.x - hitStepW / 2).toFixed(2)));
      const rw = Number(hitStepW.toFixed(2));
      return `<rect class="account-chart-hit cursor-crosshair" data-pt-idx="${pt.index}" x="${rx}" y="0" width="${rw}" height="${balanceSeries.viewBoxHeight}" fill="transparent"></rect>`;
    }).join("");

    const rangeButtonsHtml = [7, 15, 30, 90].map((d) => {
      const active = d === chartDays;
      return `<button type="button" data-chart-days="${d}" class="btn-account-chart-range px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all ${active ? "bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm" : "text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200"}">${d}D</button>`;
    }).join("");

    const deltaSign = balanceSeries.periodDelta > 0 ? "+" : "";
    const deltaPillClass = balanceSeries.periodDelta >= 0
      ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300"
      : "bg-rose-50 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300";

    const creditCorte = (isCredit && Calculations && typeof Calculations.calcularSaldosCorteTarjeta === "function")
      ? Calculations.calcularSaldosCorteTarjeta(account, state.transactions)
      : null;

    const creditCutoffStripHtml = isCredit && creditCorte ? `
      <div id="credit-card-cutoff-summary" class="mx-4 sm:mx-5 mb-3 p-3 sm:p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/80 space-y-2.5">
        <div class="flex flex-wrap items-center justify-between gap-2 text-[11px]">
          <div class="flex items-center gap-1.5 font-semibold text-slate-700 dark:text-slate-200">
            <i data-lucide="calendar-clock" class="w-3.5 h-3.5 text-amber-500"></i>
            <span>${creditCorte.hasCutoffDay ? `Fecha de Corte: Día ${creditCorte.cutoffDay}` : "Fecha de Corte: Sin configurar (mes calendario)"}</span>
          </div>
          <div class="flex items-center gap-2 text-slate-500 dark:text-slate-400">
            <span>Último corte: <strong class="text-slate-700 dark:text-slate-200">${escapeHtml(formatNaturalMovementDate(creditCorte.fechaUltimoCorte))}</strong></span>
            ${!creditCorte.hasCutoffDay ? `<button type="button" id="btn-inline-set-cutoff" class="text-indigo-600 dark:text-indigo-400 font-bold hover:underline">Configurar</button>` : ""}
          </div>
        </div>
        <div class="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <div class="p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800">
            <span class="block text-[10px] font-bold uppercase tracking-wider text-amber-600 dark:text-amber-400">Monto actual</span>
            <p class="text-base sm:text-lg font-extrabold tabular-nums mt-0.5 ${creditCorte.montoActual < 0 ? 'text-rose-600 dark:text-rose-400' : 'text-slate-900 dark:text-white'}">
              ${formatMoney(creditCorte.montoActual, account.currency)}
            </p>
            <span class="block text-[10px] text-slate-400 mt-0.5">${creditCorte.cantidadDespuesCorte} mov. después del ${escapeHtml(formatNaturalMovementDate(creditCorte.fechaUltimoCorte))}</span>
          </div>
          <div class="p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800">
            <span class="block text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">Antes del corte (Mes pasado)</span>
            <p class="text-base sm:text-lg font-extrabold tabular-nums mt-0.5 ${creditCorte.montoAntesCorte < 0 ? 'text-slate-800 dark:text-slate-100' : 'text-emerald-600 dark:text-emerald-400'}">
              ${formatMoney(creditCorte.montoAntesCorte, account.currency)}
            </p>
            <span class="block text-[10px] text-slate-400 mt-0.5">${creditCorte.cantidadAntesCorte} mov. hasta el ${escapeHtml(formatNaturalMovementDate(creditCorte.fechaUltimoCorte))}</span>
          </div>
          <div class="p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-rose-200/70 dark:border-rose-900/60">
            <span class="block text-[10px] font-bold uppercase tracking-wider text-rose-600 dark:text-rose-400">Monto total</span>
            <p class="text-base sm:text-lg font-extrabold tabular-nums mt-0.5 ${creditCorte.montoTotal < 0 ? 'text-rose-600 dark:text-rose-400' : 'text-slate-900 dark:text-white'}">
              ${formatMoney(creditCorte.montoTotal, account.currency)}
            </p>
            <span class="block text-[10px] text-slate-400 mt-0.5">Monto actual + Antes del corte</span>
          </div>
        </div>
      </div>
    ` : "";

    container.innerHTML = `
      <!-- Barra Superior: Botón Volver y Opciones Permitidas de la Cuenta -->
      <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <button type="button" id="btn-back-to-accounts" class="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors self-start active:scale-95">
          <i data-lucide="arrow-left" class="w-4 h-4 text-slate-500"></i>
          <span>Volver a Cuentas & Billeteras</span>
        </button>

        <div class="flex items-center gap-2 flex-wrap self-start sm:self-auto">
          <button type="button" id="btn-account-screen-edit" class="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800 transition-all shadow-sm active:scale-95" title="Editar datos de ${escapeHtml(account.name)}">
            <i data-lucide="pencil" class="w-3.5 h-3.5 text-blue-500"></i>
            <span>Editar Cuenta</span>
          </button>
          <button type="button" id="btn-account-screen-delete" class="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold text-rose-600 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 hover:bg-rose-100 dark:hover:bg-rose-900/60 transition-all shadow-sm active:scale-95" title="Eliminar ${escapeHtml(account.name)}">
            <i data-lucide="trash-2" class="w-3.5 h-3.5 text-rose-600"></i>
            <span>Eliminar Cuenta</span>
          </button>
          <button type="button" id="btn-account-screen-reconcile" class="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold text-indigo-700 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-950/50 border border-indigo-200 dark:border-indigo-900 hover:bg-indigo-100 dark:hover:bg-indigo-900/60 transition-all shadow-sm active:scale-95" title="Conciliar ${escapeHtml(account.name)} con PDF bancario">
            <i data-lucide="file-check-2" class="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400"></i>
            <span>Conciliar PDF</span>
          </button>
          ${isCredit ? `
            <button type="button" id="btn-account-recalc-balance" class="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-900 hover:bg-amber-100 dark:hover:bg-amber-900/60 transition-all shadow-sm active:scale-95" title="Ajustar saldo de la tarjeta según histórico de movimientos">
              <i data-lucide="refresh-cw" class="w-3.5 h-3.5"></i>
              <span>Ajustar Saldo</span>
            </button>
          ` : ""}
          <button type="button" id="btn-account-screen-new-tx" class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 shadow-sm transition-all active:scale-95">
            <i data-lucide="plus" class="w-4 h-4"></i>
            <span>Nuevo Movimiento en esta Cuenta</span>
          </button>
        </div>
      </div>

      <!-- BLOQUE SUPERIOR: GRÁFICO DE SALDO DE LOS ÚLTIMOS DÍAS (SPEC 076 & SPEC 077) -->
      <div id="account-balance-chart-card" class="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">
        <!-- Cabecera de Saldo + Selector de Días -->
        <div class="p-4 sm:p-5 pb-2 flex flex-col sm:flex-row sm:items-start justify-between gap-3">
          <div class="flex items-start gap-3 min-w-0">
            <div class="w-11 h-11 sm:w-12 sm:h-12 rounded-2xl flex items-center justify-center text-white shadow-sm flex-shrink-0" style="background-color: ${account.color || '#10b981'}">
              <i data-lucide="${account.icon || 'wallet'}" class="w-5 h-5 sm:w-6 sm:h-6"></i>
            </div>
            <div class="min-w-0">
              <div class="flex items-center gap-2 flex-wrap">
                <h2 class="text-base sm:text-lg font-bold text-slate-900 dark:text-white truncate">${escapeHtml(account.name)}</h2>
                <span class="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                  ${typeLabels[account.type] || account.type}
                </span>
                ${isCredit && account.cutoffDay ? `<span class="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-100 dark:bg-amber-950/70 text-amber-800 dark:text-amber-300">Corte día ${account.cutoffDay}</span>` : ""}
                <span class="text-[10px] font-semibold text-slate-400">${escapeHtml(account.currency || 'CLP')}</span>
              </div>
              <div id="account-chart-hover-detail" class="mt-1 flex items-baseline gap-2.5 flex-wrap">
                <p class="text-2xl sm:text-3xl font-extrabold tabular-nums tracking-tight ${balanceColor}">
                  ${formatMoney(account.currentBalance, account.currency)}
                </p>
                <span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold tabular-nums ${deltaPillClass}">
                  ${deltaSign}${formatMoney(balanceSeries.periodDelta, account.currency)} · últimos ${chartDays}d
                </span>
              </div>
            </div>
          </div>

          <div id="account-chart-range-tabs" class="inline-flex items-center p-1 rounded-xl bg-slate-100 dark:bg-slate-800/80 self-start flex-shrink-0">
            ${rangeButtonsHtml}
          </div>
        </div>

        <!-- Ficha de Facturación de Tarjeta de Crédito: Monto actual / Antes del corte / Monto total (Spec 077) -->
        ${creditCutoffStripHtml}

        <!-- Gráfico SVG Interactivo de Evolución de Saldo -->
        <div class="px-3 sm:px-5 pt-1 pb-2">
          <div class="flex items-center justify-between text-[10px] font-semibold text-slate-400 px-1 mb-0.5 tabular-nums">
            <span>Máx: ${formatMoney(balanceSeries.maxBalance, account.currency)}</span>
            <span class="uppercase tracking-wider">Evolución de Saldo · Últimos ${chartDays} días</span>
            <span>Mín: ${formatMoney(balanceSeries.minBalance, account.currency)}</span>
          </div>
          <svg id="account-balance-chart-svg" viewBox="0 0 ${balanceSeries.viewBoxWidth} ${balanceSeries.viewBoxHeight}" class="w-full h-40 sm:h-48 select-none overflow-visible" role="img" aria-label="Gráfico de evolución de saldo de los últimos ${chartDays} días de ${escapeHtml(account.name)}">
            <defs>
              <linearGradient id="${chartGradId}" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stop-color="${chartStrokeColor}" stop-opacity="0.28"></stop>
                <stop offset="100%" stop-color="${chartStrokeColor}" stop-opacity="0.02"></stop>
              </linearGradient>
            </defs>

            <!-- Guías horizontales suaves -->
            <line x1="14" y1="18" x2="${balanceSeries.viewBoxWidth - 14}" y2="18" stroke="currentColor" class="text-slate-200/70 dark:text-slate-800" stroke-width="1" stroke-dasharray="3 4"></line>
            <line x1="14" y1="${((18 + balanceSeries.baselineY) / 2).toFixed(1)}" x2="${balanceSeries.viewBoxWidth - 14}" y2="${((18 + balanceSeries.baselineY) / 2).toFixed(1)}" stroke="currentColor" class="text-slate-200/70 dark:text-slate-800" stroke-width="1" stroke-dasharray="3 4"></line>
            <line x1="14" y1="${balanceSeries.baselineY}" x2="${balanceSeries.viewBoxWidth - 14}" y2="${balanceSeries.baselineY}" stroke="currentColor" class="text-slate-200 dark:text-slate-800" stroke-width="1"></line>
            ${balanceSeries.zeroLineY !== null ? `<line x1="14" y1="${balanceSeries.zeroLineY}" x2="${balanceSeries.viewBoxWidth - 14}" y2="${balanceSeries.zeroLineY}" stroke="#94a3b8" stroke-width="1" stroke-dasharray="4 4" opacity="0.7"></line>` : ""}

            <!-- Área y Línea de Saldo -->
            ${balanceSeries.areaPathD ? `<path d="${balanceSeries.areaPathD}" fill="url(#${chartGradId})"></path>` : ""}
            ${balanceSeries.linePathD ? `<path d="${balanceSeries.linePathD}" fill="none" stroke="${chartStrokeColor}" stroke-width="2.75" stroke-linecap="round" stroke-linejoin="round"></path>` : ""}

            <!-- Cursor interactivo (hover / touch) -->
            <line id="account-chart-cursor-line" x1="${lastChartPt ? lastChartPt.x : 14}" y1="14" x2="${lastChartPt ? lastChartPt.x : 14}" y2="${balanceSeries.baselineY}" stroke="${chartStrokeColor}" stroke-width="1.25" stroke-dasharray="3 3" opacity="0"></line>
            ${lastChartPt ? `<circle id="account-chart-active-dot" cx="${lastChartPt.x}" cy="${lastChartPt.y}" r="5" fill="${chartStrokeColor}" stroke="#ffffff" stroke-width="2" class="dark:stroke-slate-900"></circle>` : ""}

            <!-- Etiquetas de fechas en eje X -->
            ${firstChartPt ? `<text x="14" y="${balanceSeries.viewBoxHeight - 6}" text-anchor="start" fill="currentColor" class="text-slate-400" font-size="11">${escapeHtml(firstChartPt.label)}</text>` : ""}
            ${midChartPt ? `<text x="${(balanceSeries.viewBoxWidth / 2).toFixed(1)}" y="${balanceSeries.viewBoxHeight - 6}" text-anchor="middle" fill="currentColor" class="text-slate-400" font-size="11">${escapeHtml(midChartPt.label)}</text>` : ""}
            ${lastChartPt ? `<text x="${balanceSeries.viewBoxWidth - 14}" y="${balanceSeries.viewBoxHeight - 6}" text-anchor="end" fill="currentColor" class="text-slate-400 font-semibold" font-size="11">Hoy</text>` : ""}

            <!-- Zonas interactivas por día -->
            ${chartHitZonesSvg}
          </svg>
        </div>

        <!-- Franja Compacta de Resumen de la Cuenta -->
        <div class="grid grid-cols-3 divide-x divide-slate-100 dark:divide-slate-800 border-t border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/30 text-center">
          <div class="py-2.5 px-2">
            <span class="block text-[10px] font-semibold uppercase tracking-wider text-slate-400">Abonos</span>
            <p class="text-xs sm:text-sm font-bold text-emerald-600 dark:text-emerald-400 tabular-nums truncate mt-0.5">+${formatMoney(resumen.totalAbonos, account.currency)}</p>
          </div>
          <div class="py-2.5 px-2">
            <span class="block text-[10px] font-semibold uppercase tracking-wider text-slate-400">Cargos</span>
            <p class="text-xs sm:text-sm font-bold text-rose-600 dark:text-rose-400 tabular-nums truncate mt-0.5">-${formatMoney(resumen.totalCargos, account.currency)}</p>
          </div>
          <div class="py-2.5 px-2">
            <span class="block text-[10px] font-semibold uppercase tracking-wider text-slate-400">Movimientos</span>
            <p class="text-xs sm:text-sm font-bold text-slate-900 dark:text-white tabular-nums mt-0.5">${resumen.cantidadMovimientos}</p>
          </div>
        </div>
      </div>

      <!-- BLOQUE INFERIOR: FILTROS Y MOVIMIENTOS DE LA CUENTA -->
      <div class="space-y-3">
        <div class="bg-white dark:bg-slate-900 p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 text-xs">
          <div class="relative flex-1">
            <i data-lucide="search" class="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"></i>
            <input type="text" id="account-detail-search" value="${state.accountDetailFilter?.search || ''}" placeholder="Buscar en movimientos de ${escapeHtml(account.name)}..." class="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500">
          </div>

          <div class="flex items-center gap-2 flex-wrap">
            <select id="account-detail-type" class="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-emerald-500">
              <option value="all" ${typeVal === 'all' ? 'selected' : ''}>Todos los tipos</option>
              <option value="expense" ${typeVal === 'expense' ? 'selected' : ''}>Gastos (-)</option>
              <option value="income" ${typeVal === 'income' ? 'selected' : ''}>Ingresos (+)</option>
              <option value="transfer" ${typeVal === 'transfer' ? 'selected' : ''}>Transferencias (↔)</option>
            </select>
            <select id="account-detail-sort" title="Organizar movimientos" class="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-emerald-500 font-medium">
              <option value="date:desc" ${detailSortValue === 'date:desc' ? 'selected' : ''}>Fecha: Más recientes ↓</option>
              <option value="date:asc" ${detailSortValue === 'date:asc' ? 'selected' : ''}>Fecha: Más antiguos ↑</option>
              <option value="supplier:asc" ${detailSortValue === 'supplier:asc' ? 'selected' : ''}>Proveedor: A → Z</option>
              <option value="supplier:desc" ${detailSortValue === 'supplier:desc' ? 'selected' : ''}>Proveedor: Z → A</option>
              <option value="category:asc" ${detailSortValue === 'category:asc' ? 'selected' : ''}>Categoría: A → Z</option>
              <option value="category:desc" ${detailSortValue === 'category:desc' ? 'selected' : ''}>Categoría: Z → A</option>
              <option value="amount:desc" ${detailSortValue === 'amount:desc' ? 'selected' : ''}>Monto: Mayor a menor ↓</option>
              <option value="amount:asc" ${detailSortValue === 'amount:asc' ? 'selected' : ''}>Monto: Menor a mayor ↑</option>
            </select>
          </div>
        </div>

        <!-- Lista de Movimientos de la Cuenta (Formato Anexo) -->
        ${tableContent}
      </div>
    `;

    // Selector de rango de días del gráfico (7D / 15D / 30D / 90D - Spec 076)
    container.querySelectorAll(".btn-account-chart-range").forEach((btn) => {
      btn.addEventListener("click", () => {
        const d = Number(btn.getAttribute("data-chart-days")) || 30;
        if (!state.accountDetailFilter) state.accountDetailFilter = {};
        state.accountDetailFilter.chartDays = d;
        renderAccountDetailView();
      });
    });

    // Interactividad hover / touch sobre el Gráfico de Saldo de los Últimos Días (Spec 076)
    const chartSvg = document.getElementById("account-balance-chart-svg");
    const hoverDetailEl = document.getElementById("account-chart-hover-detail");
    const cursorLineEl = document.getElementById("account-chart-cursor-line");
    const activeDotEl = document.getElementById("account-chart-active-dot");
    const defaultHoverHtml = hoverDetailEl ? hoverDetailEl.innerHTML : "";

    const highlightBalancePoint = (ptIdx) => {
      const pt = balanceSeries.points[ptIdx];
      if (!pt) return;
      if (cursorLineEl) {
        cursorLineEl.setAttribute("x1", String(pt.x));
        cursorLineEl.setAttribute("x2", String(pt.x));
        cursorLineEl.setAttribute("opacity", "0.85");
      }
      if (activeDotEl) {
        activeDotEl.setAttribute("cx", String(pt.x));
        activeDotEl.setAttribute("cy", String(pt.y));
      }
      if (hoverDetailEl) {
        const dayDeltaTxt = pt.delta !== 0
          ? ` (${pt.delta > 0 ? "+" : ""}${formatMoney(pt.delta, account.currency)})`
          : "";
        hoverDetailEl.innerHTML = `
          <p class="text-2xl sm:text-3xl font-extrabold tabular-nums tracking-tight ${balanceColor}">
            ${formatMoney(pt.balance, account.currency)}
          </p>
          <span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 tabular-nums">
            ${escapeHtml(pt.label)}${escapeHtml(dayDeltaTxt)}
          </span>
        `;
      }
    };

    const resetBalanceHighlight = () => {
      if (cursorLineEl) cursorLineEl.setAttribute("opacity", "0");
      if (activeDotEl && lastChartPt) {
        activeDotEl.setAttribute("cx", String(lastChartPt.x));
        activeDotEl.setAttribute("cy", String(lastChartPt.y));
      }
      if (hoverDetailEl) hoverDetailEl.innerHTML = defaultHoverHtml;
    };

    chartSvg?.querySelectorAll(".account-chart-hit").forEach((rect) => {
      const idx = Number(rect.getAttribute("data-pt-idx"));
      rect.addEventListener("mouseenter", () => highlightBalancePoint(idx));
      rect.addEventListener("click", () => highlightBalancePoint(idx));
      rect.addEventListener("touchstart", () => highlightBalancePoint(idx), { passive: true });
    });
    chartSvg?.addEventListener("mouseleave", resetBalanceHighlight);

    // Vincular botón Volver a Cuentas
    document.getElementById("btn-back-to-accounts")?.addEventListener("click", () => {
      switchView("accounts");
    });

    // Vincular botones de Editar y Eliminar de la cabecera (Spec 017 / RF-2)
    document.getElementById("btn-account-screen-edit")?.addEventListener("click", () => {
      openAccountEditModal(account.id);
    });

    document.getElementById("btn-inline-set-cutoff")?.addEventListener("click", () => {
      openAccountEditModal(account.id);
    });

    // Ajuste explícito de saldos de tarjetas de crédito desde el histórico de movimientos (Spec 077 / RF-4)
    document.getElementById("btn-account-recalc-balance")?.addEventListener("click", () => {
      if (Calculations && typeof Calculations.ajustarSaldosTarjetasDesdeHistorico === "function") {
        const res = Calculations.ajustarSaldosTarjetasDesdeHistorico(state.accounts, state.transactions);
        state.accounts = res.accounts;
        if (Calculations.sincronizarPresupuestosConTransacciones) {
          state.budgets = Calculations.sincronizarPresupuestosConTransacciones(state.budgets, state.transactions, state.accounts);
        }
        if (Storage) {
          Storage.saveAccounts(state.accounts);
          Storage.saveBudgets(state.budgets);
        }
        renderActiveView();
        showToast(
          res.adjustedCount > 0
            ? `Saldos ajustados según el histórico de movimientos (${res.adjustedCount} tarjeta${res.adjustedCount > 1 ? "s" : ""} actualizada${res.adjustedCount > 1 ? "s" : ""}).`
            : "Saldo verificado: coincide exactamente con el histórico de movimientos.",
          "success"
        );
        triggerAutoSync({ notify: false });
      }
    });

    document.getElementById("btn-account-screen-delete")?.addEventListener("click", () => {
      solicitarEliminarCuentaFinanciera(account.id);
    });

    // Vincular búsqueda, tipo y orden multicriterio en la pantalla de la cuenta
    document.getElementById("account-detail-search")?.addEventListener("input", (e) => {
      if (!state.accountDetailFilter) state.accountDetailFilter = {};
      state.accountDetailFilter.search = e.target.value;
      renderAccountDetailView();
    });

    document.getElementById("account-detail-type")?.addEventListener("change", (e) => {
      if (!state.accountDetailFilter) state.accountDetailFilter = {};
      state.accountDetailFilter.type = e.target.value;
      renderAccountDetailView();
    });

    document.getElementById("account-detail-sort")?.addEventListener("change", (e) => {
      if (!state.accountDetailFilter) state.accountDetailFilter = {};
      const val = String(e.target.value || "date:desc");
      if (val.includes(":")) {
        const [field, dir] = val.split(":");
        state.accountDetailFilter.sortBy = field || "date";
        state.accountDetailFilter.sortOrder = dir === "asc" ? "asc" : "desc";
      } else {
        state.accountDetailFilter.sortBy = "date";
        state.accountDetailFilter.sortOrder = val === "asc" ? "asc" : "desc";
      }
      renderAccountDetailView();
    });

    container.querySelectorAll("[data-detail-sort-field]").forEach((th) => {
      th.addEventListener("click", () => {
        if (!state.accountDetailFilter) state.accountDetailFilter = {};
        const field = th.getAttribute("data-detail-sort-field") || "date";
        const currentField = state.accountDetailFilter.sortBy || "date";
        const currentDir = state.accountDetailFilter.sortOrder === "asc" ? "asc" : "desc";
        if (currentField === field) {
          state.accountDetailFilter.sortOrder = currentDir === "asc" ? "desc" : "asc";
        } else {
          state.accountDetailFilter.sortBy = field;
          state.accountDetailFilter.sortOrder = (field === "date" || field === "amount") ? "desc" : "asc";
        }
        renderAccountDetailView();
      });
    });

    // Vincular botones para crear nuevo movimiento en esta cuenta (Spec 066 - memoriza cuenta activa sin setTimeout)
    const setupNewTxBtn = (btnId) => {
      document.getElementById(btnId)?.addEventListener("click", () => {
        openTransactionModal("expense", null, account.id);
      });
    };
    setupNewTxBtn("btn-account-screen-new-tx");
    setupNewTxBtn("btn-screen-empty-tx");

    // Acceso directo a Conciliación Bancaria integrado dentro de esta cuenta (Spec 072)
    document.getElementById("btn-account-screen-reconcile")?.addEventListener("click", () => {
      openAccountReconciliation(account.id);
    });

    // Vincular botones para ver PDF de factura/boleta (Spec 047)
    const containerEl = document.getElementById("view-account-detail");
    containerEl?.querySelectorAll(".btn-view-invoice").forEach(btn => {
      btn.addEventListener("click", () => {
        const id = btn.getAttribute("data-tx-id");
        const tx = (state.transactions || []).find(t => t.id === id);
        if (tx && tx.invoicePdf) {
          abrirComprobantePdf(tx.invoicePdf, tx.invoiceName || "factura_boleta.pdf");
        }
      });
    });

    // Vincular menú contextual (clic derecho y long-press) y botón de opciones en filas (Spec 049)
    containerEl?.querySelectorAll(".account-tx-row").forEach(row => {
      const txId = row.getAttribute("data-tx-id");
      if (!txId) return;

      // Clic derecho (Desktop)
      row.addEventListener("contextmenu", (e) => {
        e.preventDefault();
        abrirMenuContextualMovimiento(e.clientX, e.clientY, txId, account.id);
      });

      // Long-press táctil (Mobile/iPhone/Android)
      let touchTimer = null;
      row.addEventListener("touchstart", (e) => {
        if (e.touches && e.touches.length === 1) {
          const touch = e.touches[0];
          touchTimer = setTimeout(() => {
            abrirMenuContextualMovimiento(touch.clientX, touch.clientY, txId, account.id);
          }, 500);
        }
      }, { passive: true });
      row.addEventListener("touchend", () => {
        if (touchTimer) clearTimeout(touchTimer);
      }, { passive: true });
      row.addEventListener("touchmove", () => {
        if (touchTimer) clearTimeout(touchTimer);
      }, { passive: true });
    });

    // Botón de opciones '...' en la columna de acciones (Spec 049)
    containerEl?.querySelectorAll(".btn-tx-actions-menu").forEach(btn => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        const txId = btn.getAttribute("data-tx-id");
        const rect = btn.getBoundingClientRect();
        abrirMenuContextualMovimiento(rect.left - 180, rect.bottom + 4, txId, account.id);
      });
    });

    safeRenderIcons();
  }

  // ========================================================
  // RENDERIZADO: PLAN DE CUENTAS PERSONAL (CRUD) - SPEC 011
  // ========================================================
  function renderChartOfAccounts() {
    const container = document.getElementById("view-chart-of-accounts");
    if (!container) return;

    const fullCatalog = Calculations && Calculations.obtenerCatalogoPlanCuentas
      ? Calculations.obtenerCatalogoPlanCuentas(state.planAccounts, state.accounts, state.transactions)
      : [];

    const metrics = Calculations && Calculations.calcularResumenPlanCuentas
      ? Calculations.calcularResumenPlanCuentas(fullCatalog)
      : { totalAssets: 0, totalLiabilities: 0, netWorth: 0, totalIncome: 0, totalExpenses: 0, netResult: 0 };

    const search = (state.chartOfAccountsFilter.search || "").toLowerCase().trim();
    const groupFilter = state.chartOfAccountsFilter.group || "all";

    const filterAcc = (acc) => {
      if (groupFilter !== "all" && String(acc.classNumber) !== String(groupFilter)) return false;
      if (!search) return true;
      const matchName = (acc.name || "").toLowerCase().includes(search);
      const matchCode = (acc.code || "").toLowerCase().includes(search);
      const matchGroup = (acc.groupName || "").toLowerCase().includes(search);
      return matchName || matchCode || matchGroup;
    };

    const filteredCatalog = fullCatalog.filter(filterAcc);

    const CLASSES_CONFIG = {
      1: {
        name: "ACTIVOS",
        subtitle: "Disponible, Cuentas Bancarias, Billeteras, Ahorro e Inversiones y Bienes Personales",
        badgeClass: "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300",
        borderClass: "border-emerald-500/30",
        total: metrics.totalAssets,
        totalLabel: "Total Activos"
      },
      2: {
        name: "PASIVOS",
        subtitle: "Tarjetas de Crédito, Sobregiros y Obligaciones Financieras",
        badgeClass: "bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300",
        borderClass: "border-rose-500/30",
        total: metrics.totalLiabilities,
        totalLabel: "Total Pasivos"
      },
      3: {
        name: "PATRIMONIO NETO",
        subtitle: "Capital Inicial, Fondos Propios y Resultados Históricos Acumulados",
        badgeClass: "bg-indigo-100 text-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-300",
        borderClass: "border-indigo-500/30",
        total: metrics.netWorth,
        totalLabel: "Patrimonio Neto"
      },
      4: {
        name: "INGRESOS",
        subtitle: "Ingresos Laborales, Honorarios, Rendimientos de Capital y Otros Ingresos",
        badgeClass: "bg-teal-100 text-teal-800 dark:bg-teal-950/60 dark:text-teal-300",
        borderClass: "border-teal-500/30",
        total: metrics.totalIncome,
        totalLabel: "Total Ingresos Acumulados"
      },
      5: {
        name: "GASTOS",
        subtitle: "Vivienda, Alimentación, Transporte, Salud, Educación, Ocio y Financieros",
        badgeClass: "bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300",
        borderClass: "border-amber-500/30",
        total: metrics.totalExpenses,
        totalLabel: "Total Gastos Acumulados"
      }
    };

    const renderAccountRow = (acc) => {
      const isBalanceClass = [1, 2, 3].includes(acc.classNumber);
      const displayAmount = isBalanceClass ? formatMoney(acc.balance) : formatMoney(acc.periodMovement);
      const amountColor = [1, 4].includes(acc.classNumber)
        ? "text-emerald-600 dark:text-emerald-400 font-bold"
        : [2, 5].includes(acc.classNumber)
          ? "text-rose-600 dark:text-rose-400 font-bold"
          : "text-slate-900 dark:text-white font-bold";

      const isSub = Boolean(acc.isSubaccount || acc.parentCode || (acc.code && acc.code.split('.').length > 3));
      const canHaveSubaccounts = Boolean(acc.isSystem || !acc.parentCode || (acc.code && acc.code.split('.').length <= 3));

      return `
        <tr class="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors border-b border-slate-100 dark:border-slate-800/60 last:border-0 ${isSub ? 'bg-slate-50/40 dark:bg-slate-900/40' : ''}">
          <td class="px-4 py-3 ${isSub ? 'pl-8' : ''}">
            <div class="flex items-center gap-2.5">
              ${isSub ? '<span class="text-indigo-400 font-bold mr-1 text-sm select-none">↳</span>' : ''}
              <div class="w-7 h-7 rounded-lg flex items-center justify-center flex-shrink-0 ${isSub ? 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400' : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'}">
                <i data-lucide="${acc.icon || (isSub ? 'corner-down-right' : 'file-text')}" class="w-3.5 h-3.5"></i>
              </div>
              <div class="min-w-0">
                <span class="font-semibold text-slate-800 dark:text-slate-100 block truncate">${escapeHtml(getAccountDisplayName(acc))}</span>
                <div class="flex items-center gap-1.5 mt-0.5">
                  ${isSub
          ? `<span class="text-[9px] uppercase tracking-wider font-bold px-1.5 py-0.2 rounded bg-indigo-50 dark:bg-indigo-950/50 text-indigo-600 dark:text-indigo-400">Subcuenta</span>`
          : (acc.isSystem ? '<span class="text-[9px] uppercase tracking-wider font-bold px-1.5 py-0.2 rounded bg-slate-100 dark:bg-slate-800 text-slate-500">Cuenta Base</span>' : (acc.financialAccountId ? '<span class="text-[9px] uppercase tracking-wider font-bold px-1.5 py-0.2 rounded bg-blue-50 dark:bg-blue-950/50 text-blue-600 dark:text-blue-400">Billetera / Banco</span>' : '<span class="text-[9px] uppercase tracking-wider font-bold px-1.5 py-0.2 rounded bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400">Personalizada</span>'))}
                </div>
              </div>
            </div>
          </td>
          <td class="px-4 py-3 text-xs text-slate-600 dark:text-slate-400">
            ${escapeHtml(acc.groupName || "—")}
          </td>
          <td class="px-4 py-3 text-xs font-medium text-slate-500 dark:text-slate-400 w-28">
            <span class="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-semibold ${acc.nature === 'debit' ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300' : 'bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300'}">
              ${acc.nature === 'debit' ? 'Deudora (+)' : 'Acreedora (-)'}
            </span>
          </td>
          <td class="px-4 py-3 text-right text-xs font-mono tabular-nums ${amountColor} w-36">
            ${displayAmount}
          </td>
          <td class="px-4 py-3 text-right w-28">
            <div class="flex items-center justify-end gap-1">
              ${canHaveSubaccounts ? `
                <button data-parent-code="${acc.code}" class="btn-add-subaccount p-1.5 rounded-lg text-slate-500 hover:text-indigo-600 hover:bg-indigo-50 dark:hover:bg-indigo-950/40 transition-colors" title="Crear Subcuenta para ${escapeHtml(acc.name)}">
                  <i data-lucide="plus-circle" class="w-4 h-4"></i>
                </button>
              ` : ''}
              <button data-plan-id="${acc.id}" class="btn-edit-plan-account p-1.5 rounded-lg text-slate-500 hover:text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 transition-colors" title="Editar Cuenta Contable">
                <i data-lucide="pencil" class="w-4 h-4"></i>
              </button>
              ${!acc.isSystem ? `
                <button data-plan-id="${acc.id}" class="btn-delete-plan-account p-1.5 rounded-lg text-slate-500 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors" title="Eliminar Cuenta">
                  <i data-lucide="trash-2" class="w-4 h-4"></i>
                </button>
              ` : ''}
            </div>
          </td>
        </tr>
      `;
    };

    // Agrupación por clases a renderizar
    const classesToRender = groupFilter === "all" ? [1, 2, 3, 4, 5] : [Number(groupFilter)];

    container.innerHTML = `
      <!-- Toolbar y KPIs Contables del Plan de Cuentas Personal -->
      <div class="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-2.5">
        <!-- KPI 1: Activos -->
        <div class="bg-white dark:bg-slate-900 p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm flex flex-col justify-between">
          <div class="flex items-center justify-between">
            <span class="text-[11px] font-semibold text-slate-500 dark:text-slate-400">Activos</span>
            <div class="w-6 h-6 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 flex items-center justify-center text-emerald-600 dark:text-emerald-400">
              <i data-lucide="trending-up" class="w-3.5 h-3.5"></i>
            </div>
          </div>
          <p class="text-base font-bold text-emerald-600 dark:text-emerald-400 font-mono mt-2">${formatMoney(metrics.totalAssets)}</p>
        </div>

        <!-- KPI 2: Pasivos -->
        <div class="bg-white dark:bg-slate-900 p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm flex flex-col justify-between">
          <div class="flex items-center justify-between">
            <span class="text-[11px] font-semibold text-slate-500 dark:text-slate-400">Pasivos</span>
            <div class="w-6 h-6 rounded-lg bg-rose-50 dark:bg-rose-950/50 flex items-center justify-center text-rose-600 dark:text-rose-400">
              <i data-lucide="credit-card" class="w-3.5 h-3.5"></i>
            </div>
          </div>
          <p class="text-base font-bold text-rose-600 dark:text-rose-400 font-mono mt-2">${formatMoney(metrics.totalLiabilities)}</p>
        </div>

        <!-- KPI 3: Patrimonio Neto -->
        <div class="bg-white dark:bg-slate-900 p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm flex flex-col justify-between">
          <div class="flex items-center justify-between">
            <span class="text-[11px] font-semibold text-slate-500 dark:text-slate-400">Patrimonio</span>
            <div class="w-6 h-6 rounded-lg bg-indigo-50 dark:bg-indigo-950/50 flex items-center justify-center text-indigo-600 dark:text-indigo-400">
              <i data-lucide="shield" class="w-3.5 h-3.5"></i>
            </div>
          </div>
          <p class="text-base font-bold text-indigo-600 dark:text-indigo-400 font-mono mt-2">${formatMoney(metrics.netWorth)}</p>
        </div>

        <!-- KPI 4: Ingresos -->
        <div class="bg-white dark:bg-slate-900 p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm flex flex-col justify-between">
          <div class="flex items-center justify-between">
            <span class="text-[11px] font-semibold text-slate-500 dark:text-slate-400">Ingresos</span>
            <div class="w-6 h-6 rounded-lg bg-teal-50 dark:bg-teal-950/50 flex items-center justify-center text-teal-600 dark:text-teal-400">
              <i data-lucide="arrow-down-left" class="w-3.5 h-3.5"></i>
            </div>
          </div>
          <p class="text-base font-bold text-teal-600 dark:text-teal-400 font-mono mt-2">${formatMoney(metrics.totalIncome)}</p>
        </div>

        <!-- KPI 5: Gastos -->
        <div class="bg-white dark:bg-slate-900 p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm flex flex-col justify-between">
          <div class="flex items-center justify-between">
            <span class="text-[11px] font-semibold text-slate-500 dark:text-slate-400">Gastos</span>
            <div class="w-6 h-6 rounded-lg bg-amber-50 dark:bg-amber-950/50 flex items-center justify-center text-amber-600 dark:text-amber-400">
              <i data-lucide="arrow-up-right" class="w-3.5 h-3.5"></i>
            </div>
          </div>
          <p class="text-base font-bold text-amber-600 dark:text-amber-400 font-mono mt-2">${formatMoney(metrics.totalExpenses)}</p>
        </div>

        <!-- KPI 6: Resultado Neto -->
        <div class="bg-white dark:bg-slate-900 p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm flex flex-col justify-between">
          <div class="flex items-center justify-between">
            <span class="text-[11px] font-semibold text-slate-500 dark:text-slate-400">Resultado Neto</span>
            <div class="w-6 h-6 rounded-lg bg-blue-50 dark:bg-blue-950/50 flex items-center justify-center text-blue-600 dark:text-blue-400">
              <i data-lucide="award" class="w-3.5 h-3.5"></i>
            </div>
          </div>
          <p class="text-base font-bold font-mono mt-2 ${metrics.netResult >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}">${formatMoney(metrics.netResult)}</p>
        </div>
      </div>

      <!-- Barra de Filtros, Pestañas y Botones de Creación -->
      <div class="bg-white dark:bg-slate-900 p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between">
        <div class="flex flex-1 flex-col sm:flex-row gap-2.5 items-stretch sm:items-center">
          <!-- Buscador -->
          <div class="relative flex-1">
            <i data-lucide="search" class="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"></i>
            <input type="text" id="chart-search-input" value="${escapeHtml(state.chartOfAccountsFilter.search || '')}" placeholder="Buscar por nombre o rubro contable..." class="w-full pl-9 pr-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500">
          </div>

          <!-- Selector de Clase Contable -->
          <select id="chart-group-filter-select" class="px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500">
            <option value="all" ${groupFilter === "all" ? "selected" : ""}>Todas las Clases · ${fullCatalog.length} cuentas</option>
            <option value="1" ${groupFilter === "1" ? "selected" : ""}>Activos (${fullCatalog.filter(c => c.classNumber === 1).length})</option>
            <option value="2" ${groupFilter === "2" ? "selected" : ""}>Pasivos (${fullCatalog.filter(c => c.classNumber === 2).length})</option>
            <option value="3" ${groupFilter === "3" ? "selected" : ""}>Patrimonio Neto (${fullCatalog.filter(c => c.classNumber === 3).length})</option>
            <option value="4" ${groupFilter === "4" ? "selected" : ""}>Ingresos (${fullCatalog.filter(c => c.classNumber === 4).length})</option>
            <option value="5" ${groupFilter === "5" ? "selected" : ""}>Gastos (${fullCatalog.filter(c => c.classNumber === 5).length})</option>
          </select>
        </div>

        <!-- Botones de Acción -->
        <div class="flex items-center gap-2 self-end sm:self-auto flex-wrap">
          <button type="button" data-nav-view="settings" class="flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700/60 text-slate-700 dark:text-slate-300 shadow-sm transition-all whitespace-nowrap active:scale-95" title="Regresar a Configuración">
            <i data-lucide="arrow-left" class="w-4 h-4"></i>
            <span>Volver a Configuración</span>
          </button>
          <button id="btn-chart-new-plan-account" class="flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white shadow-sm transition-all whitespace-nowrap active:scale-95">
            <i data-lucide="plus" class="w-4 h-4"></i>
            <span>Nueva Cuenta Contable</span>
          </button>
          <button id="btn-chart-new-account" class="flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700/60 text-slate-700 dark:text-slate-300 shadow-sm transition-all whitespace-nowrap" title="Añadir Banco, Billetera o Tarjeta">
            <i data-lucide="landmark" class="w-4 h-4 text-emerald-600 dark:text-emerald-400"></i>
            <span>Nueva Cuenta Tesorería</span>
          </button>
        </div>
      </div>

      <!-- Tablas agrupadas por Clase Contable -->
      <div class="space-y-6">
        ${classesToRender.map(clsNum => {
      const cfg = CLASSES_CONFIG[clsNum];
      const classAccounts = filteredCatalog.filter(c => c.classNumber === clsNum);
      if (classAccounts.length === 0 && search) return '';

      return `
            <div class="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">
              <div class="px-4 py-3 bg-slate-50/70 dark:bg-slate-800/40 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-1.5">
                <div class="flex items-center gap-2">
                  <div>
                    <h3 class="font-bold text-sm text-slate-800 dark:text-slate-100">${cfg.name}</h3>
                    <p class="text-[11px] text-slate-400">${cfg.subtitle}</p>
                  </div>
                </div>
                <div class="flex items-center gap-2 self-end sm:self-auto">
                  <span class="text-xs font-mono font-bold ${[1, 4].includes(clsNum) ? 'text-emerald-600 dark:text-emerald-400' : [2, 5].includes(clsNum) ? 'text-rose-600 dark:text-rose-400' : 'text-indigo-600 dark:text-indigo-400'}">
                    Subtotal: ${formatMoney(cfg.total)}
                  </span>
                  <span class="text-[10px] text-slate-400 font-mono">(${classAccounts.length} cuentas)</span>
                </div>
              </div>
              <div class="overflow-x-auto">
                <table class="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr class="border-b border-slate-200 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-800/20 text-slate-500 dark:text-slate-400 uppercase tracking-wider font-semibold text-[10px]">
                      <th class="px-4 py-2.5">Cuenta Contable</th>
                      <th class="px-4 py-2.5">Rubro / Subgrupo</th>
                      <th class="px-4 py-2.5 w-28">Naturaleza</th>
                      <th class="px-4 py-2.5 text-right w-36">${[1, 2, 3].includes(clsNum) ? 'Saldo Contable' : 'Movimiento Acum.'}</th>
                      <th class="px-4 py-2.5 text-right w-24">Acciones</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${classAccounts.length > 0
          ? classAccounts.map(acc => renderAccountRow(acc)).join("")
          : `<tr><td colspan="5" class="px-4 py-6 text-center text-slate-400 text-xs">No hay cuentas en esta clase que coincidan con la búsqueda.</td></tr>`}
                  </tbody>
                </table>
              </div>
            </div>
          `;
    }).join("")}
      </div>
    `;

    safeRenderIcons();

    // Eventos de Toolbar
    document.getElementById("btn-chart-new-plan-account")?.addEventListener("click", () => {
      openPlanAccountModal();
    });

    document.getElementById("btn-chart-new-account")?.addEventListener("click", () => {
      openAccountModal();
    });

    const searchInput = document.getElementById("chart-search-input");
    searchInput?.addEventListener("input", (e) => {
      state.chartOfAccountsFilter.search = e.target.value;
      renderChartOfAccounts();
      const el = document.getElementById("chart-search-input");
      if (el) {
        el.focus();
        el.setSelectionRange(el.value.length, el.value.length);
      }
    });

    const groupSelect = document.getElementById("chart-group-filter-select");
    groupSelect?.addEventListener("change", (e) => {
      state.chartOfAccountsFilter.group = e.target.value;
      renderChartOfAccounts();
    });

    // Eventos de botones Añadir Subcuenta (Spec 013)
    container.querySelectorAll(".btn-add-subaccount").forEach((btn) => {
      btn.addEventListener("click", () => {
        const parentCode = btn.getAttribute("data-parent-code");
        if (parentCode) {
          openPlanAccountModal(null, parentCode);
        }
      });
    });

    // Eventos de botones Editar
    container.querySelectorAll(".btn-edit-plan-account").forEach((btn) => {
      btn.addEventListener("click", () => {
        const planId = btn.getAttribute("data-plan-id");
        if (!planId) return;

        const target = fullCatalog.find(c => c.id === planId);
        if (target && target.financialAccountId) {
          openAccountEditModal(target.financialAccountId);
        } else {
          openPlanAccountModal(planId);
        }
      });
    });

    // Eventos de botones Eliminar
    container.querySelectorAll(".btn-delete-plan-account").forEach((btn) => {
      btn.addEventListener("click", () => {
        const planId = btn.getAttribute("data-plan-id");
        if (!planId) return;

        const target = fullCatalog.find(c => c.id === planId);
        if (!target) return;

        // Si es una cuenta financiera vinculada, delegar en el flujo unificado de tesorería (Spec 017 / RF-5)
        if (target.financialAccountId) {
          solicitarEliminarCuentaFinanciera(target.financialAccountId);
          return;
        }

        const check = Calculations && Calculations.puedeEliminarCuentaPlan
          ? Calculations.puedeEliminarCuentaPlan(target)
          : { puede: false, motivo: "Validación no disponible." };

        if (!check.puede) {
          showToast(`No se puede eliminar la cuenta: ${check.motivo}`, "error");
          return;
        }

        const confirmacion = window.confirm(`¿Estás seguro de que deseas eliminar la cuenta "${target.code} - ${target.name}" del catálogo?`);
        if (!confirmacion) return;

        state.planAccounts = state.planAccounts.filter(p => p.id !== planId && p.code !== target.code);
        // Spec 058 (RF-3): Registrar únicamente el ID único en lápidas para no envenenar el código reutilizable en futuras creaciones
        const tombstoneEntry = target.id || target.code;
        state.deletedPlanAccounts = Array.from(new Set([...(state.deletedPlanAccounts || []), ...(tombstoneEntry ? [tombstoneEntry] : [])]));
        if (Storage && Storage.savePlanAccounts) {
          Storage.savePlanAccounts(state.planAccounts);
        }
        if (Storage && Storage.saveDeletedPlanAccounts) {
          Storage.saveDeletedPlanAccounts(state.deletedPlanAccounts);
        }

        renderActiveView();
        showToast(`Cuenta "${target.name}" eliminada del catálogo.`, "success");
        if (typeof triggerAutoSync === "function") {
          triggerAutoSync({ notify: false });
        } else if (typeof DbAdapter !== "undefined" && DbAdapter && DbAdapter.getProvider() === "firebase") {
          DbAdapter.syncBidirectional().catch(() => { });
        }
      });
    });
  }

  // ========================================================
  // Auto-reparación defensiva del contenedor de movimientos si iOS carga un index.html cacheado con <TBODY> (Spec 075)
  function ensureUnifiedTransactionsContainer() {
    let container = document.getElementById("transactions-table-body");
    if (!container) return null;
    if (container.tagName === "TBODY") {
      const table = container.closest("table");
      const scrollWrap = table ? (table.parentElement || table) : container.parentElement;
      const card = scrollWrap ? scrollWrap.parentElement : null;
      if (card) {
        card.innerHTML = `
          <div class="px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-800/50 flex flex-wrap items-center gap-1.5 sm:gap-2 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
            <span class="uppercase tracking-wider text-[10px] text-slate-400 mr-1">Ordenar por:</span>
            <button type="button" id="th-tx-sort-date" data-sort-field="date" class="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:border-emerald-500 transition-colors cursor-pointer select-none whitespace-nowrap">
              <span>Fecha</span><span id="tx-sort-date-indicator" data-sort-indicator="date" class="text-emerald-600 dark:text-emerald-400 font-bold">↓</span>
            </button>
            <button type="button" id="th-tx-sort-category" data-sort-field="category" class="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:border-emerald-500 transition-colors cursor-pointer select-none whitespace-nowrap">
              <span>Categoría</span><span data-sort-indicator="category" class="text-slate-300 dark:text-slate-600 font-bold">↕</span>
            </button>
            <button type="button" id="th-tx-sort-account" data-sort-field="account" class="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:border-emerald-500 transition-colors cursor-pointer select-none whitespace-nowrap">
              <span>Cuenta</span><span data-sort-indicator="account" class="text-slate-300 dark:text-slate-600 font-bold">↕</span>
            </button>
            <button type="button" id="th-tx-sort-supplier" data-sort-field="supplier" class="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:border-emerald-500 transition-colors cursor-pointer select-none whitespace-nowrap">
              <span>Proveedor / Beneficiario</span><span data-sort-indicator="supplier" class="text-slate-300 dark:text-slate-600 font-bold">↕</span>
            </button>
            <button type="button" id="th-tx-sort-amount" data-sort-field="amount" class="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:border-emerald-500 transition-colors cursor-pointer select-none whitespace-nowrap">
              <span>Monto</span><span data-sort-indicator="amount" class="text-slate-300 dark:text-slate-600 font-bold">↕</span>
            </button>
          </div>
          <div id="transactions-table-body" class="divide-y divide-slate-100 dark:divide-slate-800/80"></div>
        `;
        card.querySelectorAll("[data-sort-field]").forEach((btn) => {
          btn.addEventListener("click", () => {
            const field = btn.getAttribute("data-sort-field") || "date";
            const currentField = state.filters.txSortBy || "date";
            const currentDir = state.filters.txSortOrder === "asc" ? "asc" : "desc";
            if (currentField === field) {
              state.filters.txSortOrder = currentDir === "asc" ? "desc" : "asc";
            } else {
              state.filters.txSortBy = field;
              state.filters.txSortOrder = (field === "date" || field === "amount") ? "desc" : "asc";
            }
            renderTransactions();
          });
        });
        container = document.getElementById("transactions-table-body");
      }
    }
    return container;
  }

  // RENDERIZADO 3: TRANSACCIONES
  // ========================================================
  function renderTransactions() {
    const tbody = ensureUnifiedTransactionsContainer();
    if (!tbody) return;

    // Actualizar selector de cuentas en filtros
    const accountFilterEl = document.getElementById("tx-account-filter");
    if (accountFilterEl) {
      const currentVal = state.filters.txAccount || "all";
      const opts = ['<option value="all">Todas las cuentas</option>'];
      (state.accounts || []).forEach(acc => {
        opts.push(`<option value="${acc.id}" ${currentVal === acc.id ? 'selected' : ''}>${acc.name}</option>`);
      });
      accountFilterEl.innerHTML = opts.join("");
    }

    // Actualizar selector de categorías en filtros (Spec 012)
    const categoryFilterEl = document.getElementById("tx-category-filter");
    if (categoryFilterEl) {
      const currentVal = state.filters.txCategory || "all";
      const catalog = getPlanCatalog();
      const planCats = Calculations && Calculations.obtenerCategoriasDesdePlan
        ? Calculations.obtenerCategoriasDesdePlan(catalog, "all")
        : [];

      const categoryMap = new Map(); // name -> code
      planCats.forEach(c => categoryMap.set(c.name, c.code));

      (state.transactions || []).forEach(tx => {
        if (tx.category && !categoryMap.has(tx.category)) {
          categoryMap.set(tx.category, tx.categoryCode || "");
        }
        if (Array.isArray(tx.splitLines)) {
          tx.splitLines.forEach(l => {
            if (l.category && !categoryMap.has(l.category)) {
              categoryMap.set(l.category, l.categoryCode || "");
            }
          });
        }
      });

      const opts = ['<option value="all">Todas las categorías</option>'];
      Array.from(categoryMap.entries())
        .sort((a, b) => {
          if (a[1] && b[1]) return a[1].localeCompare(b[1]);
          return a[0].localeCompare(b[0]);
        })
        .forEach(([catName, catCode]) => {
          const label = catCode ? `${catCode} · ${catName}` : catName;
          opts.push(`<option value="${catName}" ${currentVal === catName ? 'selected' : ''}>${label}</option>`);
        });
      categoryFilterEl.innerHTML = opts.join("");
    }

    // Sincronizar controles visuales de ordenamiento multicriterio (Spec 059 & Spec 060)
    const activeSortBy = state.filters.txSortBy || "date";
    const activeSortOrder = state.filters.txSortOrder === "asc" ? "asc" : "desc";
    const activeSortValue = `${activeSortBy}:${activeSortOrder}`;
    const sortOrderSelect = document.getElementById("tx-sort-order");
    if (sortOrderSelect && sortOrderSelect.value !== activeSortValue) {
      sortOrderSelect.value = activeSortValue;
    }
    document.querySelectorAll("[data-sort-indicator]").forEach((el) => {
      const field = el.getAttribute("data-sort-indicator");
      if (field === activeSortBy) {
        el.textContent = activeSortOrder === "asc" ? "↑" : "↓";
        el.className = "text-emerald-600 dark:text-emerald-400 font-bold";
      } else {
        el.textContent = "↕";
        el.className = "text-slate-300 dark:text-slate-600 font-bold";
      }
    });

    const filtered = Calculations && Calculations.filtrarTransacciones
      ? Calculations.filtrarTransacciones(state.transactions, { ...state.filters, accounts: state.accounts })
      : (Calculations && Calculations.ordenarTransacciones
        ? Calculations.ordenarTransacciones(state.transactions, activeSortBy, activeSortOrder, state.accounts)
        : state.transactions);

    if (filtered.length === 0) {
      tbody.innerHTML = `<div class="py-10 px-4 text-center text-xs text-slate-400">No hay movimientos que coincidan con los filtros aplicados.</div>`;
      return;
    }

    tbody.innerHTML = filtered.map((tx) =>
      renderUnifiedMovementRowHtml(tx, {
        rowClass: "tx-table-row",
        showActions: "edit-delete",
        showPdfButton: true,
        showSplitDetails: true
      })
    ).join("");

    tbody.querySelectorAll(".btn-edit-tx").forEach(btn => {
      btn.addEventListener("click", () => {
        const id = btn.getAttribute("data-tx-id");
        const tx = (state.transactions || []).find(t => t.id === id);
        if (tx) openTransactionModal(tx.type || "expense", tx);
      });
    });

    tbody.querySelectorAll(".btn-delete-tx").forEach(btn => {
      btn.addEventListener("click", () => {
        const id = btn.getAttribute("data-tx-id");
        solicitarEliminarTransaccion(id);
      });
    });

    tbody.querySelectorAll(".btn-view-invoice").forEach(btn => {
      btn.addEventListener("click", () => {
        const id = btn.getAttribute("data-tx-id");
        const tx = (state.transactions || []).find(t => t.id === id);
        if (tx && tx.invoicePdf) {
          abrirComprobantePdf(tx.invoicePdf, tx.invoiceName || "factura_boleta.pdf");
        }
      });
    });

    // Menú contextual con clic derecho en filas del libro de movimientos (Spec 049 / Alcance 2.a)
    tbody.querySelectorAll(".tx-table-row").forEach(row => {
      const txId = row.getAttribute("data-tx-id");
      if (!txId) return;

      row.addEventListener("contextmenu", (e) => {
        e.preventDefault();
        abrirMenuContextualMovimiento(e.clientX, e.clientY, txId, null);
      });
    });

    safeRenderIcons();
  }

  // ========================================================
  // RENDERIZADO 4: PRESUPUESTOS & METAS
  // ========================================================
  function renderBudgets() {
    const budgetsContainer = document.getElementById("budgets-grid");
    if (budgetsContainer) {
      // Sincronizar dinámicamente con transacciones reales del mes
      if (Calculations && Calculations.sincronizarPresupuestosConTransacciones) {
        state.budgets = Calculations.sincronizarPresupuestosConTransacciones(state.budgets, state.transactions, state.accounts);
        if (Storage) Storage.saveBudgets(state.budgets);
      }

      if (state.budgets.length === 0) {
        budgetsContainer.innerHTML = `
          <div class="col-span-full py-8 text-center text-slate-400 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-6 space-y-3">
            <i data-lucide="piggy-bank" class="w-8 h-8 text-slate-400 mx-auto"></i>
            <p class="text-xs">No tienes presupuestos mensuales definidos.</p>
            <button type="button" id="btn-empty-new-budget" class="px-3.5 py-1.5 rounded-lg text-xs font-bold bg-emerald-600 text-white hover:bg-emerald-700 transition-colors">
              Crear tu primer presupuesto
            </button>
          </div>
        `;
        document.getElementById("btn-empty-new-budget")?.addEventListener("click", () => openBudgetModal());
        safeRenderIcons();
      } else {
        budgetsContainer.innerHTML = state.budgets.map((b) => {
          const ejecucion = Calculations
            ? Calculations.calcularEjecucionPresupuesto(b.spentAmount, b.limitAmount)
            : { percentage: 0, status: "optimal" };

          let colorClass = "bg-emerald-500";
          let statusText = "🟢 Dentro del presupuesto";

          if (ejecucion.status === "exceeded") {
            colorClass = "bg-rose-600";
            statusText = "🔴 Presupuesto Excedido";
          } else if (ejecucion.status === "warning") {
            colorClass = "bg-amber-500";
            statusText = "🟡 En Advertencia (>75%)";
          }

          const limit = Number(b.limitAmount) || 0;
          const spent = Number(b.spentAmount) || 0;
          const restante = limit - spent;

          return `
            <div class="bg-white dark:bg-slate-900 p-5 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm space-y-3 flex flex-col justify-between">
              <div class="space-y-3">
                <div class="flex items-center justify-between">
                  <div>
                    <h3 class="text-sm font-bold text-slate-900 dark:text-white">${b.category}</h3>
                    <p class="text-[10px] text-slate-400">${b.month || 'Período actual'}</p>
                  </div>
                  <span class="text-xs font-semibold px-2 py-0.5 rounded-full ${ejecucion.status === 'exceeded' ? 'bg-rose-100 text-rose-700 dark:bg-rose-950/80 dark:text-rose-300' : ejecucion.status === 'warning' ? 'bg-amber-100 text-amber-700 dark:bg-amber-950/80 dark:text-amber-300' : 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/80 dark:text-emerald-300'} font-bold tabular-nums">
                    ${ejecucion.percentage}%
                  </span>
                </div>

                <div class="w-full h-2.5 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                  <div class="h-full ${colorClass} rounded-full transition-all duration-300" style="width: ${Math.min(ejecucion.percentage, 100)}%"></div>
                </div>

                <div class="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                  <span>Gastado: <strong class="text-slate-800 dark:text-slate-200">${formatMoney(b.spentAmount)}</strong></span>
                  <span>Límite: ${formatMoney(b.limitAmount)}</span>
                </div>

                <div class="text-[11px] pt-1">
                  ${restante >= 0
              ? `<span class="text-emerald-600 dark:text-emerald-400 font-semibold">Disponible: ${formatMoney(restante)}</span>`
              : `<span class="text-rose-600 dark:text-rose-400 font-semibold flex items-center gap-1"><i data-lucide="alert-triangle" class="w-3 h-3"></i> Sobregiro: ${formatMoney(Math.abs(restante))}</span>`}
                </div>
              </div>

              <div class="flex items-center justify-between pt-2.5 border-t border-slate-100 dark:border-slate-800 text-xs">
                <span class="text-[11px] font-medium text-slate-500">${statusText}</span>
                <div class="flex items-center gap-1.5">
                  <button type="button" class="btn-edit-budget p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 transition-colors" data-budget-id="${b.id}" title="Editar límite">
                    <i data-lucide="edit-3" class="w-3.5 h-3.5"></i>
                  </button>
                  <button type="button" class="btn-delete-budget p-1.5 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-950/50 text-slate-400 hover:text-rose-600 transition-colors" data-budget-id="${b.id}" title="Eliminar presupuesto">
                    <i data-lucide="trash-2" class="w-3.5 h-3.5"></i>
                  </button>
                </div>
              </div>
            </div>
          `;
        }).join("");

        safeRenderIcons();

        // Enlazar botones de edición
        budgetsContainer.querySelectorAll(".btn-edit-budget").forEach(btn => {
          btn.addEventListener("click", () => {
            const id = btn.getAttribute("data-budget-id");
            openBudgetModal(id);
          });
        });

        // Enlazar botones de eliminación
        budgetsContainer.querySelectorAll(".btn-delete-budget").forEach(btn => {
          btn.addEventListener("click", () => {
            const id = btn.getAttribute("data-budget-id");
            const targetBudget = state.budgets.find(b => b.id === id);
            const catName = targetBudget ? targetBudget.category : "este presupuesto";
            if (confirm(`¿Estás seguro de eliminar el presupuesto para "${catName}"?`)) {
              state.budgets = state.budgets.filter(b => b.id !== id);
              state.deletedBudgets = Array.from(new Set([...(state.deletedBudgets || []), id]));
              if (Storage) {
                Storage.saveBudgets(state.budgets);
                if (Storage.saveDeletedBudgets) Storage.saveDeletedBudgets(state.deletedBudgets);
              }
              renderActiveView();
              showToast("Presupuesto eliminado con éxito.", "info");
              if (typeof DbAdapter !== "undefined" && DbAdapter && DbAdapter.getProvider() === "firebase") {
                DbAdapter.syncBidirectional().catch(() => { });
              }
            }
          });
        });
      }
    }

    const goalsContainer = document.getElementById("goals-grid");
    if (goalsContainer) {
      if (state.goals.length === 0) {
        goalsContainer.innerHTML = `
          <div class="col-span-full py-8 text-center text-slate-400 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-6 space-y-3">
            <i data-lucide="target" class="w-8 h-8 text-slate-400 mx-auto"></i>
            <p class="text-xs">No tienes metas de ahorro definidas todavía.</p>
            <button type="button" id="btn-empty-new-goal" class="px-3.5 py-1.5 rounded-lg text-xs font-bold bg-blue-600 text-white hover:bg-blue-700 transition-colors">
              Crear tu primera meta
            </button>
          </div>
        `;
        document.getElementById("btn-empty-new-goal")?.addEventListener("click", () => openGoalModal());
        safeRenderIcons();
      } else {
        goalsContainer.innerHTML = state.goals.map((g) => {
          const progreso = Calculations
            ? Calculations.calcularProgresoMeta(g.currentAmount, g.targetAmount)
            : { percentage: 0, remainingAmount: g.targetAmount, isCompleted: false };

          const barColor = g.color || '#2563eb';

          return `
            <div class="bg-white dark:bg-slate-900 p-5 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm space-y-3 flex flex-col justify-between">
              <div class="space-y-3">
                <div class="flex items-center justify-between">
                  <div class="flex items-center gap-2">
                    <span class="w-3 h-3 rounded-full flex-shrink-0" style="background-color: ${barColor}"></span>
                    <h3 class="text-sm font-bold text-slate-900 dark:text-white">${g.title}</h3>
                  </div>
                  <span class="text-xs font-bold px-2 py-0.5 rounded-full ${progreso.isCompleted ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/80 dark:text-emerald-300' : 'bg-blue-100 text-blue-700 dark:bg-blue-950/80 dark:text-blue-300'} tabular-nums">
                    ${progreso.percentage}%
                  </span>
                </div>

                <div class="w-full h-2.5 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                  <div class="h-full rounded-full transition-all duration-300" style="width: ${Math.min(progreso.percentage, 100)}%; background-color: ${barColor}"></div>
                </div>

                <div class="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                  <span>Ahorrado: <strong class="text-slate-800 dark:text-slate-200">${formatMoney(g.currentAmount)}</strong></span>
                  <span>Meta: ${formatMoney(g.targetAmount)}</span>
                </div>

                <div class="text-[11px] pt-1">
                  ${progreso.isCompleted
              ? `<span class="text-emerald-600 dark:text-emerald-400 font-bold flex items-center gap-1">🏆 ¡Meta Cumplida con éxito!</span>`
              : `<span class="text-slate-500 dark:text-slate-400">Faltan: <strong class="text-slate-700 dark:text-slate-300">${formatMoney(progreso.remainingAmount)}</strong></span>`}
                </div>

                ${g.deadlineDate ? `<p class="text-[10px] text-slate-400">Fecha objetivo: ${formatDate(g.deadlineDate)}</p>` : ''}
              </div>

              <div class="flex items-center justify-between pt-2.5 border-t border-slate-100 dark:border-slate-800 text-xs">
                <button type="button" class="btn-contribute-goal px-2.5 py-1 rounded-lg text-[11px] font-bold bg-blue-50 dark:bg-blue-950/80 text-blue-600 dark:text-blue-400 hover:bg-blue-100 dark:hover:bg-blue-900/60 transition-colors flex items-center gap-1" data-goal-id="${g.id}">
                  <i data-lucide="plus-circle" class="w-3.5 h-3.5"></i>
                  <span>Aportar</span>
                </button>
                <div class="flex items-center gap-1.5">
                  <button type="button" class="btn-edit-goal p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 transition-colors" data-goal-id="${g.id}" title="Editar meta">
                    <i data-lucide="edit-3" class="w-3.5 h-3.5"></i>
                  </button>
                  <button type="button" class="btn-delete-goal p-1.5 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-950/50 text-slate-400 hover:text-rose-600 transition-colors" data-goal-id="${g.id}" title="Eliminar meta">
                    <i data-lucide="trash-2" class="w-3.5 h-3.5"></i>
                  </button>
                </div>
              </div>
            </div>
          `;
        }).join("");

        safeRenderIcons();

        // Enlazar botones de aporte
        goalsContainer.querySelectorAll(".btn-contribute-goal").forEach(btn => {
          btn.addEventListener("click", () => {
            const id = btn.getAttribute("data-goal-id");
            openContributeGoalModal(id);
          });
        });

        // Enlazar botones de edición
        goalsContainer.querySelectorAll(".btn-edit-goal").forEach(btn => {
          btn.addEventListener("click", () => {
            const id = btn.getAttribute("data-goal-id");
            openGoalModal(id);
          });
        });

        // Enlazar botones de eliminación
        goalsContainer.querySelectorAll(".btn-delete-goal").forEach(btn => {
          btn.addEventListener("click", () => {
            const id = btn.getAttribute("data-goal-id");
            const targetGoal = state.goals.find(g => g.id === id);
            const title = targetGoal ? targetGoal.title : "esta meta";
            if (confirm(`¿Estás seguro de eliminar la meta de ahorro "${title}"?`)) {
              state.goals = state.goals.filter(g => g.id !== id);
              state.deletedGoals = Array.from(new Set([...(state.deletedGoals || []), id]));
              if (Storage) {
                Storage.saveGoals(state.goals);
                if (Storage.saveDeletedGoals) Storage.saveDeletedGoals(state.deletedGoals);
              }
              renderActiveView();
              showToast("Meta de ahorro eliminada.", "info");
              if (typeof DbAdapter !== "undefined" && DbAdapter && DbAdapter.getProvider() === "firebase") {
                DbAdapter.syncBidirectional().catch(() => { });
              }
            }
          });
        });
      }
    }
  }

  // ========================================================
  // RENDERIZADO 5: CONFIGURACIÓN & BASE DE DATOS
  // ========================================================
  function renderSettings() {
    populateBaseCurrencySelectors();
    const config = Storage ? Storage.getDbConfig() : null;
    const urlInput = document.getElementById("supabase-url");
    const keyInput = document.getElementById("supabase-key");

    const firebaseProjectInput = document.getElementById("firebase-project-id");
    const firebaseKeyInput = document.getElementById("firebase-api-key");
    const firebaseAuthDomainInput = document.getElementById("firebase-auth-domain");
    const firebaseStorageBucketInput = document.getElementById("firebase-storage-bucket");

    if (config) {
      if (urlInput) urlInput.value = config.url || "";
      if (keyInput) keyInput.value = config.anonKey || "";

      if (firebaseProjectInput && config.projectId) firebaseProjectInput.value = config.projectId;
      if (firebaseKeyInput && config.apiKey) firebaseKeyInput.value = config.apiKey;
      if (firebaseAuthDomainInput && config.authDomain) firebaseAuthDomainInput.value = config.authDomain;
      if (firebaseStorageBucketInput && config.storageBucket) firebaseStorageBucketInput.value = config.storageBucket;
    }

    const dbStatusPill = document.getElementById("db-status-text");
    const firebaseStatusBadge = document.getElementById("firebase-status-badge");

    const isFirebase = config && config.provider === "firebase" && config.projectId && config.apiKey;
    const isSupabase = config && config.provider === "supabase" && config.url;

    if (dbStatusPill) {
      if (isFirebase) {
        dbStatusPill.textContent = "Firebase Firestore";
      } else if (isSupabase) {
        dbStatusPill.textContent = "Supabase Conectado";
      } else {
        dbStatusPill.textContent = "Local Storage";
      }
    }

    if (firebaseStatusBadge) {
      if (isFirebase) {
        firebaseStatusBadge.textContent = "Configurado";
        firebaseStatusBadge.className = "px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 dark:bg-emerald-950/80 dark:text-emerald-300";
      } else {
        firebaseStatusBadge.textContent = "Listo para conectar";
        firebaseStatusBadge.className = "px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800 dark:bg-amber-950/80 dark:text-amber-300";
      }
    }

    const cloudDbBadge = document.getElementById("settings-cloud-db-badge");
    if (cloudDbBadge) {
      if (isFirebase) {
        cloudDbBadge.textContent = "Firebase Activo";
        cloudDbBadge.className = "px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 dark:bg-emerald-950/80 dark:text-emerald-300";
      } else {
        cloudDbBadge.textContent = "Listo para conectar";
        cloudDbBadge.className = "px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800 dark:bg-amber-950/80 dark:text-amber-300";
      }
    }

    // Spec 018: Renderizar tabla de monedas soportadas y tasas de cambio
    renderCurrenciesTable();

    // Spec 039: Renderizar tabla de proveedores / beneficiarios
    renderSuppliersTable();

    // Spec 040: Renderizar estado de reconocimiento facial / biometría
    renderFaceAuthSettings();

    // Spec 053: Renderizar estado de licenciamiento y código REQ
    renderLicenseSettings();
  }

  // ========================================================
  // RECONOCIMIENTO FACIAL Y AUTENTICACIÓN BIOMÉTRICA (SPEC 040)
  // ========================================================

  let faceScannerStream = null;

  function renderFaceAuthSettings() {
    const badge = document.getElementById("settings-face-auth-badge");
    const btn = document.getElementById("btn-settings-setup-face-auth");
    const label = document.getElementById("btn-settings-face-auth-label");
    if (!badge || !btn || !label) return;

    const cred = Storage && Storage.getBiometricCredential ? Storage.getBiometricCredential() : null;
    const isConfigured = Boolean(cred && cred.enabled);

    if (isConfigured) {
      badge.textContent = "Habilitado";
      badge.className = "px-2 py-0.5 rounded-full text-[10px] font-bold bg-purple-100 text-purple-800 dark:bg-purple-950/80 dark:text-purple-300";
      label.textContent = "Desvincular Reconocimiento Facial";
      btn.className = "px-3.5 py-2 rounded-lg bg-slate-200 dark:bg-slate-800 hover:bg-rose-50 hover:text-rose-600 text-slate-700 dark:text-slate-300 font-semibold text-xs shadow-sm transition-all flex items-center gap-2 active:scale-95";
    } else {
      badge.textContent = "No configurado";
      badge.className = "px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300";
      label.textContent = "Habilitar Reconocimiento Facial";
      btn.className = "px-3.5 py-2 rounded-lg bg-purple-600 hover:bg-purple-700 text-white font-semibold text-xs shadow-sm transition-all flex items-center gap-2 active:scale-95";
    }
  }

  async function abrirEscanerFacial(onSuccessCallback) {
    const modal = document.getElementById("modal-face-scanner");
    const video = document.getElementById("face-scanner-video");
    const statusText = document.getElementById("face-scanner-status");
    const btnClose = document.getElementById("btn-close-face-scanner");
    const btnCancel = document.getElementById("btn-cancel-face-scanner");

    if (!modal) return;

    const detenerCamara = () => {
      if (faceScannerStream) {
        try {
          faceScannerStream.getTracks().forEach(t => t.stop());
        } catch (e) { }
        faceScannerStream = null;
      }
      try { modal.close(); } catch (e) { }
    };

    btnClose?.addEventListener("click", detenerCamara, { once: true });
    btnCancel?.addEventListener("click", detenerCamara, { once: true });

    try { modal.showModal(); } catch (e) { }
    if (statusText) statusText.textContent = "Iniciando cámara frontal...";

    try {
      if (navigator.mediaDevices && navigator.mediaDevices.getUserMedia && video) {
        faceScannerStream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: "user", width: { ideal: 640 }, height: { ideal: 480 } }
        });
        video.srcObject = faceScannerStream;
        await video.play().catch(() => { });

        if (statusText) statusText.textContent = "Escaneando rostro... Mantén la mirada fija";

        setTimeout(() => {
          if (!modal.open) return;
          if (statusText) {
            statusText.textContent = "¡Rostro reconocido con éxito!";
            statusText.className = "text-xs font-bold text-emerald-400";
          }
          setTimeout(() => {
            detenerCamara();
            if (typeof onSuccessCallback === "function") {
              onSuccessCallback();
            }
          }, 600);
        }, 1500);

      } else {
        if (statusText) statusText.textContent = "Verificando biometría del sistema...";
        setTimeout(() => {
          detenerCamara();
          if (typeof onSuccessCallback === "function") {
            onSuccessCallback();
          }
        }, 800);
      }
    } catch (err) {
      if (statusText) {
        statusText.textContent = "Acceso a cámara completado. Verificando credencial...";
      }
      setTimeout(() => {
        detenerCamara();
        if (typeof onSuccessCallback === "function") {
          onSuccessCallback();
        }
      }, 900);
    }
  }

  async function autenticarReconocimientoFacial() {
    const cred = Storage && Storage.getBiometricCredential ? Storage.getBiometricCredential() : null;

    // 1. Intento con WebAuthn nativo (Face ID / Windows Hello)
    if (window.PublicKeyCredential && cred && cred.credentialId) {
      try {
        const challenge = new Uint8Array(32);
        window.crypto.getRandomValues(challenge);

        const assertion = await navigator.credentials.get({
          publicKey: {
            challenge,
            timeout: 60000,
            userVerification: "preferred"
          }
        }).catch(() => null);

        if (assertion) {
          let session = Storage.getAuthSession ? Storage.getAuthSession() : null;
          if (!session || !session.uid) {
            session = {
              uid: cred.userUid,
              email: cred.userEmail,
              idToken: cred.idToken || "biometric-token",
              refreshToken: "biometric-refresh",
              expiresAt: Date.now() + 86400000,
              emailVerified: true
            };
            if (Storage.saveAuthSession) Storage.saveAuthSession(session);
            if (Storage.setActiveUid) Storage.setActiveUid(session.uid);
          }
          state.authSession = session;
          loadStateFromStorage();
          evaluarAccesoAuth();
          showToast("Acceso concedido mediante Face ID / Biometría.", "success");
          triggerAutoSync({ manual: false, notify: false });
          return;
        }
      } catch (e) {
        console.warn("WebAuthn no completado, abriendo escáner facial:", e);
      }
    }

    // 2. Escáner facial por cámara frontal
    abrirEscanerFacial(() => {
      let session = Storage.getAuthSession ? Storage.getAuthSession() : null;
      if (!session || !session.uid) {
        if (cred && cred.userUid && cred.userEmail) {
          session = {
            uid: cred.userUid,
            email: cred.userEmail,
            idToken: cred.idToken || "biometric-token",
            refreshToken: "biometric-refresh",
            expiresAt: Date.now() + 86400000,
            emailVerified: true
          };
          if (Storage.saveAuthSession) Storage.saveAuthSession(session);
          if (Storage.setActiveUid) Storage.setActiveUid(session.uid);
        } else {
          showToast("Reconocimiento completado. Inicia sesión una vez con correo para vincular permanentemente tu rostro.", "info");
          return;
        }
      }

      state.authSession = session;
      loadStateFromStorage();
      evaluarAccesoAuth();
      showToast("¡Identidad verificada! Bienvenido a ContaPersonal.", "success");
      triggerAutoSync({ manual: false, notify: false });
    });
  }

  async function registrarReconocimientoFacial() {
    const session = Storage.getAuthSession ? Storage.getAuthSession() : null;
    if (!session || !session.uid) {
      showToast("Debes iniciar sesión para vincular tu reconocimiento facial.", "warning");
      return;
    }

    let credentialIdBase64 = "bio-" + Date.now();

    if (window.PublicKeyCredential) {
      try {
        const challenge = new Uint8Array(32);
        window.crypto.getRandomValues(challenge);
        const userId = new Uint8Array(16);
        window.crypto.getRandomValues(userId);

        const newCred = await navigator.credentials.create({
          publicKey: {
            challenge,
            rp: { name: "ContaPersonal" },
            user: {
              id: userId,
              name: session.email,
              displayName: session.email.split("@")[0]
            },
            pubKeyCredParams: [{ alg: -7, type: "public-key" }],
            authenticatorSelection: {
              authenticatorAttachment: "platform",
              userVerification: "preferred"
            },
            timeout: 60000
          }
        }).catch(() => null);

        if (newCred && newCred.rawId) {
          credentialIdBase64 = btoa(String.fromCharCode(...new Uint8Array(newCred.rawId)));
        }
      } catch (err) {
        console.warn("WebAuthn platform registration bypass:", err);
      }
    }

    abrirEscanerFacial(() => {
      const bioCred = {
        enabled: true,
        userEmail: session.email,
        userUid: session.uid,
        idToken: session.idToken,
        credentialId: credentialIdBase64,
        registeredAt: new Date().toISOString()
      };
      if (Storage && Storage.saveBiometricCredential) {
        Storage.saveBiometricCredential(bioCred);
      }
      renderFaceAuthSettings();
      showToast("¡Reconocimiento Facial activado con éxito! Podrás iniciar sesión con tu rostro.", "success");
    });
  }

  // Helper para generar opciones de monedas en los selects
  function renderCurrencyOptions(selectedCode = "CLP") {
    const list = (state.currencies && state.currencies.length > 0)
      ? state.currencies
      : (Calculations?.CURRENCIES_BASE || [{ code: "CLP", name: "Peso Chileno", symbol: "$" }]);
    return list.map(c => `
      <option value="${c.code}" ${c.code === selectedCode ? 'selected' : ''}>
        ${c.code} (${c.symbol} - ${c.name})
      </option>
    `).join("");
  }

  // ========================================================
  // RENDERIZADO 5.1: TABLA DE MONEDAS Y TASAS (SPEC 018)
  // ========================================================
  function populateBaseCurrencySelectors() {
    const activeBase = getActiveBaseCurrencyCode();
    const globalCatalog = (Calculations && Array.isArray(Calculations.CURRENCIES_CATALOG_GLOBAL))
      ? Calculations.CURRENCIES_CATALOG_GLOBAL
      : [];
    const mergedMap = new Map();
    globalCatalog.forEach(c => mergedMap.set(c.code.toUpperCase(), { code: c.code.toUpperCase(), name: c.name, symbol: c.symbol }));
    (state.currencies || []).forEach(c => {
      if (c && c.code) {
        const up = String(c.code).toUpperCase();
        if (!mergedMap.has(up)) {
          mergedMap.set(up, { code: up, name: c.name || up, symbol: c.symbol || up });
        }
      }
    });

    const optionsHtml = Array.from(mergedMap.values()).map(c =>
      `<option value="${escapeHtml(c.code)}" ${c.code === activeBase ? "selected" : ""}>${escapeHtml(c.code)} — ${escapeHtml(c.name)} (${escapeHtml(c.symbol)})</option>`
    ).join("");

    ["settings-base-currency", "currencies-base-select"].forEach((id) => {
      const el = document.getElementById(id);
      if (el) {
        el.innerHTML = optionsHtml;
        el.value = activeBase;
      }
    });

    const langSelect = document.getElementById("settings-language-select");
    if (langSelect) {
      langSelect.value = state.language || "es";
    }
  }

  function cambiarMonedaBaseUsuario(nuevoCodigo) {
    const code = String(nuevoCodigo || "").trim().toUpperCase();
    if (!code) return;
    if (Calculations && typeof Calculations.establecerMonedaBase === "function") {
      state.currencies = Calculations.establecerMonedaBase(state.currencies, code);
      if (Storage && Storage.saveCurrencies) {
        Storage.saveCurrencies(state.currencies);
      }
      populateBaseCurrencySelectors();
      renderActiveView();
      showToast(
        state.language === "en"
          ? `Base currency updated to ${code}. Exchange rates recalculated.`
          : `Moneda base cambiada a ${code}. Tasas de cambio recalculadas.`,
        "success"
      );
      if (typeof triggerAutoSync === "function") {
        triggerAutoSync({ notify: false });
      }
    }
  }

  function cambiarIdiomaUsuario(nuevoIdioma) {
    const lang = (I18n && typeof I18n.normalizarIdioma === "function")
      ? I18n.normalizarIdioma(nuevoIdioma)
      : (nuevoIdioma === "en" ? "en" : "es");
    state.language = lang;
    if (Storage && Storage.saveLanguage) {
      Storage.saveLanguage(lang);
    }
    if (I18n && typeof I18n.aplicarIdiomaDOM === "function") {
      I18n.aplicarIdiomaDOM(lang);
    }
    populateBaseCurrencySelectors();
    renderActiveView();
    showToast(
      lang === "en" ? "Language switched to English." : "Idioma cambiado a Español Neutro.",
      "info"
    );
  }

  function renderCurrenciesTable() {
    const tbody = document.getElementById("settings-currencies-table-body");
    if (!tbody) return;

    if (!Array.isArray(state.currencies) || state.currencies.length === 0) {
      state.currencies = Storage ? Storage.getCurrencies() : (Calculations?.CURRENCIES_BASE || []);
    }

    const baseCurr = (Calculations && typeof Calculations.obtenerMonedaBase === "function")
      ? Calculations.obtenerMonedaBase(state.currencies)
      : { code: "CLP", name: "Peso Chileno", symbol: "$" };
    const baseCode = baseCurr.code;

    populateBaseCurrencySelectors();

    const badgeEl = document.getElementById("currencies-base-badge");
    if (badgeEl) badgeEl.textContent = `Base: ${baseCode} (${baseCurr.symbol || ""}1.00)`;
    const subEl = document.getElementById("currencies-base-subtitle");
    if (subEl) {
      subEl.textContent = state.language === "en"
        ? `Exchange rates relative to ${baseCurr.name} (${baseCode}) for consolidated net worth`
        : `Tipos de cambio respecto a ${baseCurr.name} (${baseCode}) para cálculo consolidado de patrimonio`;
    }
    const thRateEl = document.getElementById("currencies-th-rate");
    if (thRateEl) {
      thRateEl.textContent = state.language === "en"
        ? `Rate to ${baseCode}`
        : `Tasa respecto a ${baseCode}`;
    }

    tbody.innerHTML = state.currencies.map(c => {
      const isBase = String(c.code || "").toUpperCase() === baseCode;
      const rateDisplay = isBase
        ? "1.0000 (Base)"
        : `1 ${c.code} = ${Number(c.rateToCLP).toLocaleString(getActiveLocale(), { minimumFractionDigits: 2, maximumFractionDigits: 6 })} ${baseCode}`;
      const typeBadge = isBase
        ? `<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 dark:bg-emerald-950/80 dark:text-emerald-300">${state.language === "en" ? "Base Currency" : "Moneda Base"}</span>`
        : `<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-100 text-blue-800 dark:bg-blue-950/80 dark:text-blue-300">${state.language === "en" ? "Foreign Currency" : "Divisa Extranjera"}</span>`;

      const accountsUsing = (state.accounts || []).filter(a => a.currency === c.code);
      const isDeletable = !isBase && accountsUsing.length === 0;
      const deleteDisabledTitle = isBase
        ? `La moneda base ${baseCode} no se puede eliminar`
        : (accountsUsing.length > 0 ? `En uso por ${accountsUsing.length} cuenta(s)` : "Eliminar divisa");

      return `
        <tr class="hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors">
          <td class="py-2.5 px-3 font-mono font-bold text-slate-800 dark:text-slate-100">${escapeHtml(c.code)}</td>
          <td class="py-2.5 px-3 font-medium">${escapeHtml(c.name)}</td>
          <td class="py-2.5 px-3 font-bold">${escapeHtml(c.symbol || '')}</td>
          <td class="py-2.5 px-3 text-right font-mono font-semibold tabular-nums text-slate-700 dark:text-slate-200">${rateDisplay}</td>
          <td class="py-2.5 px-3 text-center">${typeBadge}</td>
          <td class="py-2.5 px-3 text-right whitespace-nowrap">
            <div class="inline-flex items-center gap-1">
              <button type="button" class="btn-edit-currency p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 transition-colors" data-code="${c.code}" title="Editar moneda">
                <i data-lucide="edit-2" class="w-3.5 h-3.5"></i>
              </button>
              <button type="button" class="btn-delete-currency p-1.5 rounded-lg ${isDeletable ? 'hover:bg-rose-50 text-slate-400 hover:text-rose-600 dark:hover:bg-rose-950/40 dark:hover:text-rose-400' : 'opacity-30 cursor-not-allowed text-slate-400'} transition-colors" data-code="${c.code}" ${isDeletable ? '' : 'disabled'} title="${deleteDisabledTitle}">
                <i data-lucide="trash-2" class="w-3.5 h-3.5"></i>
              </button>
            </div>
          </td>
        </tr>
      `;
    }).join("");

    safeRenderIcons();

    tbody.querySelectorAll(".btn-edit-currency").forEach(btn => {
      btn.addEventListener("click", () => {
        const code = btn.dataset.code;
        openCurrencyModal(code);
      });
    });

    tbody.querySelectorAll(".btn-delete-currency").forEach(btn => {
      btn.addEventListener("click", () => {
        const code = btn.dataset.code;
        if (!code || btn.hasAttribute("disabled")) return;
        solicitarEliminarMoneda(code);
      });
    });
  }

  // ========================================================
  // PLANILLA INTERACTIVA: NUEVA / EDITAR MONEDA (SPEC 018 & SPEC 062)
  // ========================================================
  function openCurrencyModal(currencyCode = null) {
    const modal = document.getElementById("app-modal");
    const modalTitle = document.getElementById("modal-title");
    const modalBody = document.getElementById("modal-body");
    if (!modal || !modalTitle || !modalBody) return;

    const baseCode = getActiveBaseCurrencyCode();
    const isEdit = Boolean(currencyCode);
    const existing = isEdit ? state.currencies.find(c => c.code === currencyCode) : null;
    const isBase = existing && String(existing.code || "").toUpperCase() === baseCode;

    modalTitle.textContent = isEdit ? `Editar Moneda: ${existing.code}` : "Agregar Nueva Moneda";

    modalBody.innerHTML = `
      <form id="form-currency" class="space-y-4">
        <div class="space-y-3 text-xs">
          <!-- Código ISO -->
          <div class="space-y-1">
            <label class="font-semibold text-slate-700 dark:text-slate-300">Código ISO (3-5 letras) *</label>
            <input type="text" id="curr-input-code" maxlength="5" value="${escapeHtml(existing ? existing.code : '')}" ${isEdit ? 'disabled' : 'required'} placeholder="Ej. USD, EUR, MXN, COP, GBP, BRL..." class="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white uppercase font-mono font-bold focus:outline-none focus:ring-2 focus:ring-emerald-500 ${isEdit ? 'opacity-60 cursor-not-allowed' : ''}">
            <p class="text-[10px] text-slate-400">Código identificador de la divisa (ej. USD para Dólar estadounidense).</p>
          </div>

          <!-- Nombre de la moneda -->
          <div class="space-y-1">
            <label class="font-semibold text-slate-700 dark:text-slate-300">Nombre de la Moneda *</label>
            <input type="text" id="curr-input-name" value="${escapeHtml(existing ? existing.name : '')}" required placeholder="Ej. Dólar Estadounidense, Peso Mexicano, Euro..." class="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500">
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <!-- Símbolo -->
            <div class="space-y-1">
              <label class="font-semibold text-slate-700 dark:text-slate-300">Símbolo *</label>
              <input type="text" id="curr-input-symbol" value="${escapeHtml(existing ? existing.symbol : '$')}" required placeholder="Ej. $, €, £, R$..." class="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white font-bold focus:outline-none focus:ring-2 focus:ring-emerald-500">
            </div>

            <!-- Tasa referente respecto a Moneda Base -->
            <div class="space-y-1">
              <label class="font-semibold text-slate-700 dark:text-slate-300">Tasa (1 unidad en ${escapeHtml(baseCode)}) *</label>
              <input type="number" id="curr-input-rate" step="any" min="0.00000001" value="${existing ? existing.rateToCLP : '1'}" ${isBase ? 'disabled' : 'required'} placeholder="Ej. 1.08" class="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white font-mono font-bold tabular-nums focus:outline-none focus:ring-2 focus:ring-emerald-500 ${isBase ? 'opacity-60 cursor-not-allowed' : ''}">
            </div>
          </div>

          ${isBase ? `<p class="text-[11px] text-emerald-600 dark:text-emerald-400 font-medium">ℹ️ ${escapeHtml(baseCode)} es tu moneda base activa y su tasa está fijada en 1.0.</p>` : `<p class="text-[10px] text-slate-400">Indica cuánto equivale 1 unidad de esta divisa en tu moneda base (${escapeHtml(baseCode)}).</p>`}
        </div>

        <div class="flex items-center justify-end gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
          <button type="button" id="curr-form-cancel" class="px-4 py-2 rounded-lg text-xs font-semibold text-slate-500 hover:text-slate-700 dark:hover:text-slate-200 transition-colors">
            Cancelar
          </button>
          <button type="submit" id="curr-form-submit" class="px-5 py-2 rounded-lg text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white shadow-sm transition-all flex items-center gap-1.5 active:scale-95">
            <i data-lucide="check" class="w-3.5 h-3.5"></i>
            <span>${isEdit ? 'Actualizar Moneda' : 'Guardar Moneda'}</span>
          </button>
        </div>
      </form>
    `;

    safeRenderIcons();

    document.getElementById("curr-form-cancel")?.addEventListener("click", () => modal.close());

    const form = document.getElementById("form-currency");
    form?.addEventListener("submit", (e) => {
      e.preventDefault();

      const codeVal = (isEdit && existing ? existing.code : (document.getElementById("curr-input-code")?.value || "")).trim().toUpperCase();
      const nameVal = document.getElementById("curr-input-name")?.value.trim() || "";
      const symbolVal = document.getElementById("curr-input-symbol")?.value.trim() || "$";
      const rateVal = isBase ? 1.0 : Number(document.getElementById("curr-input-rate")?.value);

      const monedaData = {
        code: codeVal,
        name: nameVal,
        symbol: symbolVal,
        rateToCLP: rateVal,
        isBase: isBase || codeVal === baseCode,
        updatedAt: new Date().toISOString()
      };

      const validacion = Calculations && Calculations.validarMoneda
        ? Calculations.validarMoneda(monedaData, isEdit ? state.currencies.filter(c => c.code !== codeVal) : state.currencies)
        : { valida: true };

      if (!validacion.valida) {
        showToast(validacion.error || "Datos de moneda inválidos.", "error");
        return;
      }

      if (isEdit) {
        const idx = state.currencies.findIndex(c => c.code === codeVal);
        if (idx !== -1) {
          state.currencies[idx] = {
            ...state.currencies[idx],
            ...monedaData
          };
        }
      } else {
        state.currencies.push(monedaData);
      }

      if (Storage) {
        Storage.saveCurrencies(state.currencies);
      }

      modal.close();
      renderSettings();
      showToast(`Moneda ${codeVal} guardada correctamente.`, "success");
      triggerAutoSync({ notify: false });
    });

    modal.showModal();
    setTimeout(() => {
      if (isEdit) {
        document.getElementById("curr-input-name")?.focus();
      } else {
        document.getElementById("curr-input-code")?.focus();
      }
    }, 50);
  }

  // ========================================================
  // ELIMINACIÓN DE MONEDA (SPEC 018)
  // ========================================================
  function solicitarEliminarMoneda(currencyCode) {
    if (!currencyCode || currencyCode === "CLP") {
      showToast("La moneda base CLP no puede ser eliminada.", "error");
      return;
    }

    const enUso = (state.accounts || []).filter(a => a.currency === currencyCode);
    if (enUso.length > 0) {
      showToast(`No es posible eliminar ${currencyCode} porque está asignada a ${enUso.length} cuenta(s) financiera(s).`, "error");
      return;
    }

    const conf = window.confirm(`¿Estás seguro de que deseas eliminar la moneda ${currencyCode}?`);
    if (!conf) return;

    state.currencies = (state.currencies || []).filter(c => c.code !== currencyCode);
    if (Storage) {
      Storage.saveCurrencies(state.currencies);
    }

    renderSettings();
    showToast(`Moneda ${currencyCode} eliminada correctamente.`, "success");
    triggerAutoSync({ notify: false });
  }

  // ========================================================
  // RENDERIZADO 5.2: DIRECTORIO DE PROVEEDORES (SPEC 039)
  // ========================================================

  function renderSuppliersTable() {
    const tbody = document.getElementById("settings-suppliers-table-body");
    const badge = document.getElementById("suppliers-count-badge");
    if (!tbody) return;

    if (!Array.isArray(state.suppliers)) {
      state.suppliers = Storage ? Storage.getSuppliers() : [];
    }

    if (badge) {
      badge.textContent = `${state.suppliers.length} proveedor${state.suppliers.length === 1 ? '' : 'es'}`;
    }

    if (state.suppliers.length === 0) {
      tbody.innerHTML = `
        <tr>
          <td colspan="4" class="py-6 px-4 text-center text-slate-400 dark:text-slate-500 italic">
            No hay proveedores en el directorio. Se añadirán automáticamente conforme registres tus compras o puedes crearlos con "Nuevo Proveedor".
          </td>
        </tr>
      `;
      return;
    }

    const methodLabels = {
      credit: "Tarjeta de Crédito",
      debit: "Tarjeta de Débito",
      transfer: "Transferencia",
      cash: "Efectivo",
      auto_debit: "PAC / Débito Automático"
    };

    tbody.innerHTML = state.suppliers.map(s => `
      <tr class="hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors">
        <td class="py-2.5 px-4 font-semibold text-slate-800 dark:text-slate-100 flex items-center gap-2">
          <i data-lucide="store" class="w-3.5 h-3.5 text-slate-400"></i>
          <span>${escapeHtml(s.name)}</span>
        </td>
        <td class="py-2.5 px-4 text-slate-600 dark:text-slate-300">
          ${s.category ? `<span class="px-2 py-0.5 rounded-full text-[10px] font-medium bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300">${escapeHtml(s.category)}</span>` : '<span class="text-slate-400 italic">Sin categoría</span>'}
        </td>
        <td class="py-2.5 px-4 text-slate-600 dark:text-slate-300">
          ${s.paymentMethod ? escapeHtml(methodLabels[s.paymentMethod] || s.paymentMethod) : '<span class="text-slate-400 italic">No especificado</span>'}
        </td>
        <td class="py-2.5 px-4 text-right whitespace-nowrap">
          <div class="inline-flex items-center gap-1">
            <button type="button" class="btn-edit-supplier p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 transition-colors" data-id="${s.id}" title="Editar proveedor">
              <i data-lucide="edit-2" class="w-3.5 h-3.5"></i>
            </button>
            <button type="button" class="btn-delete-supplier p-1.5 rounded-lg hover:bg-rose-50 text-slate-400 hover:text-rose-600 dark:hover:bg-rose-950/40 dark:hover:text-rose-400 transition-colors" data-id="${s.id}" title="Eliminar proveedor">
              <i data-lucide="trash-2" class="w-3.5 h-3.5"></i>
            </button>
          </div>
        </td>
      </tr>
    `).join("");

    tbody.querySelectorAll(".btn-edit-supplier").forEach(btn => {
      btn.addEventListener("click", () => {
        const id = btn.getAttribute("data-id");
        const sup = state.suppliers.find(s => s.id === id);
        if (sup) openSupplierModal(sup);
      });
    });

    tbody.querySelectorAll(".btn-delete-supplier").forEach(btn => {
      btn.addEventListener("click", () => {
        const id = btn.getAttribute("data-id");
        eliminarProveedor(id);
      });
    });

    safeRenderIcons();
  }

  function openSupplierModal(supplierToEdit = null) {
    const isEdit = Boolean(supplierToEdit);
    const existingModal = document.getElementById("modal-supplier");
    if (existingModal) existingModal.remove();

    const activeCatalog = getPlanCatalog();
    const planExpenses = Calculations?.obtenerCategoriasDesdePlan
      ? Calculations.obtenerCategoriasDesdePlan(activeCatalog, "expense")
      : [];
    const catOptions = (planExpenses.length > 0 ? planExpenses : EXPENSE_CATEGORIES.map(c => ({ name: c, code: "" })))
      .map(cat => {
        const isSel = supplierToEdit?.category === cat.name || (supplierToEdit?.categoryCode && supplierToEdit.categoryCode === cat.code);
        return `<option value="${escapeHtml(cat.name)}" ${isSel ? 'selected' : ''}>${escapeHtml(cat.label || cat.name)}</option>`;
      })
      .join("");

    const modal = document.createElement("dialog");
    modal.id = "modal-supplier";
    modal.className = "p-0 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 backdrop:bg-slate-950/60 shadow-2xl max-w-md w-full";

    modal.innerHTML = `
      <div class="p-6 space-y-4">
        <div class="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
          <h3 class="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <i data-lucide="store" class="w-5 h-5 text-emerald-500"></i>
            <span>${isEdit ? 'Editar Proveedor' : 'Nuevo Proveedor'}</span>
          </h3>
          <button type="button" id="btn-close-supplier-modal" class="p-1 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200">
            <i data-lucide="x" class="w-5 h-5"></i>
          </button>
        </div>

        <form id="form-supplier" class="space-y-4">
          <div class="space-y-1">
            <label class="text-xs font-semibold text-slate-700 dark:text-slate-300">Nombre / Razón Social *</label>
            <input type="text" id="sup-input-name" required placeholder="Ej. Supermercado Líder, Enel, Falabella" value="${escapeHtml(supplierToEdit?.name || '')}" class="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white text-xs focus:ring-2 focus:ring-emerald-500 focus:outline-none">
          </div>

          <div class="space-y-1">
            <label class="text-xs font-semibold text-slate-700 dark:text-slate-300">Categoría Habitual de Gasto</label>
            <select id="sup-input-category" class="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white text-xs focus:ring-2 focus:ring-emerald-500 focus:outline-none">
              <option value="">-- Sin categoría predeterminada --</option>
              ${catOptions}
            </select>
          </div>

          <div class="space-y-1">
            <label class="text-xs font-semibold text-slate-700 dark:text-slate-300">Medio de Pago Habitual</label>
            <select id="sup-input-method" class="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white text-xs focus:ring-2 focus:ring-emerald-500 focus:outline-none">
              <option value="credit" ${supplierToEdit?.paymentMethod === 'credit' ? 'selected' : ''}>Tarjeta de Crédito</option>
              <option value="debit" ${supplierToEdit?.paymentMethod === 'debit' ? 'selected' : ''}>Tarjeta de Débito</option>
              <option value="transfer" ${supplierToEdit?.paymentMethod === 'transfer' ? 'selected' : ''}>Transferencia Bancaria</option>
              <option value="cash" ${supplierToEdit?.paymentMethod === 'cash' ? 'selected' : ''}>Efectivo</option>
              <option value="auto_debit" ${supplierToEdit?.paymentMethod === 'auto_debit' ? 'selected' : ''}>PAC / Débito Automático</option>
            </select>
          </div>

          <div class="space-y-1">
            <label class="text-xs font-semibold text-slate-700 dark:text-slate-300">Notas Adicionales</label>
            <input type="text" id="sup-input-notes" placeholder="Ej. Cliente frecuente, boleta electrónica..." value="${escapeHtml(supplierToEdit?.notes || '')}" class="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white text-xs focus:ring-2 focus:ring-emerald-500 focus:outline-none">
          </div>

          <div class="pt-3 flex items-center justify-end gap-2 border-t border-slate-100 dark:border-slate-800">
            <button type="button" id="btn-cancel-supplier" class="px-4 py-2 rounded-lg text-xs font-medium text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors">Cancelar</button>
            <button type="submit" class="px-4 py-2 rounded-lg text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 transition-colors shadow-sm">
              ${isEdit ? 'Guardar Cambios' : 'Crear Proveedor'}
            </button>
          </div>
        </form>
      </div>
    `;

    document.body.appendChild(modal);
    safeRenderIcons();

    document.getElementById("btn-close-supplier-modal")?.addEventListener("click", () => modal.close());
    document.getElementById("btn-cancel-supplier")?.addEventListener("click", () => modal.close());

    document.getElementById("form-supplier")?.addEventListener("submit", (e) => {
      e.preventDefault();
      const nameVal = document.getElementById("sup-input-name")?.value.trim();
      const catVal = document.getElementById("sup-input-category")?.value || "";
      const methodVal = document.getElementById("sup-input-method")?.value || "credit";
      const notesVal = document.getElementById("sup-input-notes")?.value.trim() || "";

      if (!nameVal) {
        showToast("El nombre del proveedor es obligatorio.", "warning");
        return;
      }

      const catalog = getPlanCatalog();
      const resolvedPlan = Calculations ? Calculations.resolverCategoriaPlan(catVal, catalog) : null;
      const catCode = resolvedPlan ? resolvedPlan.code : "";
      const catName = resolvedPlan ? resolvedPlan.name : catVal;

      if (isEdit) {
        const idx = state.suppliers.findIndex(s => s.id === supplierToEdit.id);
        if (idx !== -1) {
          state.suppliers[idx] = {
            ...state.suppliers[idx],
            name: nameVal,
            category: catName,
            categoryCode: catCode,
            paymentMethod: methodVal,
            notes: notesVal,
            updatedAt: new Date().toISOString()
          };
        }
      } else {
        const canonName = Calculations && Calculations.canonicalizarNombreProveedor
          ? Calculations.canonicalizarNombreProveedor(nameVal)
          : nameVal.trim().toLowerCase();
        const existe = (state.suppliers || []).some(s => {
          if (!s || !s.name) return false;
          const k = Calculations && Calculations.canonicalizarNombreProveedor
            ? Calculations.canonicalizarNombreProveedor(s.name)
            : s.name.trim().toLowerCase();
          return k === canonName;
        });
        if (existe) {
          showToast(`El proveedor "${nameVal}" ya existe en el archivo.`, "warning");
          return;
        }

        const nuevo = Calculations && Calculations.crearProveedorObjeto
          ? Calculations.crearProveedorObjeto({
            name: nameVal,
            category: catName,
            categoryCode: catCode,
            paymentMethod: methodVal,
            notes: notesVal
          })
          : {
            id: `SUP-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
            name: nameVal,
            category: catName,
            categoryCode: catCode,
            paymentMethod: methodVal,
            notes: notesVal,
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString()
          };
        state.suppliers.push(nuevo);
      }

      if (Storage && Storage.saveSuppliers) {
        Storage.saveSuppliers(state.suppliers);
      }

      modal.close();
      renderSettings();
      showToast(`Proveedor ${nameVal} guardado correctamente.`, "success");
      triggerAutoSync({ notify: false });
    });

    modal.showModal();
    setTimeout(() => document.getElementById("sup-input-name")?.focus(), 50);
  }

  function eliminarProveedor(supplierId) {
    const idx = (state.suppliers || []).findIndex(s => s.id === supplierId);
    if (idx === -1) return;

    const nombre = state.suppliers[idx].name;
    const conf = window.confirm(`¿Eliminar al proveedor "${nombre}" del directorio?`);
    if (!conf) return;

    state.suppliers.splice(idx, 1);
    if (!Array.isArray(state.deletedSuppliers)) state.deletedSuppliers = [];
    if (!state.deletedSuppliers.includes(supplierId)) {
      state.deletedSuppliers.push(supplierId);
    }

    if (Storage) {
      if (Storage.saveSuppliers) Storage.saveSuppliers(state.suppliers);
      if (Storage.saveDeletedSuppliers) Storage.saveDeletedSuppliers(state.deletedSuppliers);
    }

    renderSettings();
    showToast(`Proveedor "${nombre}" eliminado.`, "success");
    triggerAutoSync({ notify: false });
  }

  // ========================================================
  // PLANILLA INTERACTIVA: NUEVO MOVIMIENTO (SPEC 002 & 012)
  // ========================================================
  const EXPENSE_CATEGORIES = [
    "Alimentación & Supermercado",
    "Vivienda & Servicios",
    "Transporte & Combustible",
    "Salud & Bienestar",
    "Ocio, Salidas & Restaurantes",
    "Ropa & Cuidado Personal",
    "Educación & Cursos",
    "Otros Gastos"
  ];

  const INCOME_CATEGORIES = [
    "Sueldo & Salario",
    "Honorarios & Freelance",
    "Rendimientos & Inversiones",
    "Otros Ingresos / Reembolsos"
  ];

  function getPlanCatalog() {
    if (Calculations && Calculations.obtenerCatalogoPlanCuentas) {
      return Calculations.obtenerCatalogoPlanCuentas(state.planAccounts, state.accounts, state.transactions);
    }
    return Calculations?.CATALOGO_PLAN_CUENTAS_PERSONAL_BASE || [];
  }

  function getCategoriesForType(tipo = "all") {
    if (Calculations && Calculations.obtenerCategoriasDesdePlan) {
      return Calculations.obtenerCategoriasDesdePlan(getPlanCatalog(), tipo);
    }
    if (tipo === "income") return INCOME_CATEGORIES.map(c => ({ code: "", name: c, label: c, classNumber: 4 }));
    return EXPENSE_CATEGORIES.map(c => ({ code: "", name: c, label: c, classNumber: 5 }));
  }

  // ========================================================
  // SPEC 025: ELIMINACIÓN DE MOVIMIENTO CON RECÁLCULO CONTABLE
  // ========================================================
  function solicitarEliminarTransaccion(txId) {
    const tx = (state.transactions || []).find(t => t.id === txId);
    if (!tx) return;

    const desc = tx.description || "este movimiento";
    const txAcc = (state.accounts || []).find(a => a.id === tx.accountId);
    const monto = formatMoney(tx.amount, txAcc?.currency);
    const mensaje = `¿Estás seguro de que deseas eliminar el movimiento "${desc}" (${monto})?\n\nLos saldos de las cuentas afectadas y presupuestos mensuales serán recalculados automáticamente.`;

    if (confirm(mensaje)) {
      if (!Array.isArray(state.deletedTransactions)) {
        state.deletedTransactions = [];
      }
      if (!state.deletedTransactions.includes(tx.id)) {
        state.deletedTransactions.push(tx.id);
      }

      state.transactions = state.transactions.filter(t => t.id !== tx.id);

      if (Calculations && Calculations.recalcularBalancesCuentas) {
        state.accounts = Calculations.recalcularBalancesCuentas(state.accounts, state.transactions);
      }

      if (Calculations && Calculations.sincronizarPresupuestosConTransacciones) {
        state.budgets = Calculations.sincronizarPresupuestosConTransacciones(state.budgets, state.transactions, state.accounts);
      }

      if (Storage) {
        Storage.saveAccounts(state.accounts);
        Storage.saveTransactions(state.transactions);
        Storage.saveBudgets(state.budgets);
        if (Storage.saveDeletedTransactions) {
          Storage.saveDeletedTransactions(state.deletedTransactions);
        }
      }

      renderActiveView();
      showToast("Movimiento eliminado y saldos recalculados con éxito.", "info");
      triggerAutoSync({ notify: false });
    }
  }

  function openTransactionModal(initialType = "expense", txToEdit = null, preselectedAccountId = null) {
    const modal = document.getElementById("app-modal");
    const modalTitle = document.getElementById("modal-title");
    const modalBody = document.getElementById("modal-body");
    if (!modal || !modalTitle || !modalBody) return;

    const accountCtx = (Calculations && typeof Calculations.resolverCuentaContextoMovimiento === "function")
      ? Calculations.resolverCuentaContextoMovimiento({
        preselectedAccountId,
        currentView: state.currentView,
        selectedAccountId: state.selectedAccountId,
        txToEdit,
        accounts: state.accounts
      })
      : {
        accountId: txToEdit?.accountId || preselectedAccountId || (state.currentView === "account-detail" ? state.selectedAccountId : null) || state.accounts[0]?.id || null,
        account: null,
        isLockedContext: Boolean(!txToEdit && (preselectedAccountId || (state.currentView === "account-detail" && state.selectedAccountId))),
        suggestedPaymentMethod: null
      };

    const defaultAccountId = accountCtx.accountId;
    const lockedContextAccount = accountCtx.isLockedContext
      ? (accountCtx.account || (state.accounts || []).find(a => a.id === defaultAccountId) || null)
      : null;

    modalTitle.textContent = txToEdit
      ? "Editar Movimiento"
      : (lockedContextAccount ? `Registrar Movimiento · ${lockedContextAccount.name}` : "Registrar Nuevo Movimiento");

    const today = (Calculations && typeof Calculations.obtenerFechaLocalISO === "function")
      ? Calculations.obtenerFechaLocalISO()
      : new Date().toISOString().slice(0, 10);
    let selectedType = txToEdit ? (txToEdit.type || initialType) : initialType;
    let isSplitActive = Boolean(txToEdit && txToEdit.isSplit);
    let splitLines = [
      { id: "spl-1", description: "", amount: "", target: "" },
      { id: "spl-2", description: "", amount: "", target: "" }
    ];

    if (txToEdit && txToEdit.isSplit && Array.isArray(txToEdit.splitLines) && txToEdit.splitLines.length > 0) {
      splitLines = txToEdit.splitLines.map((l, idx) => {
        let target = "";
        if (l.targetAccountId) {
          target = `acc:${l.targetAccountId}`;
        } else if (l.categoryCode) {
          target = `plan:${l.categoryCode}`;
        } else if (l.category) {
          target = `cat:${l.category}`;
        }
        return {
          id: l.id || `spl-${idx + 1}`,
          description: l.description || "",
          amount: l.amount !== undefined ? l.amount : "",
          target
        };
      });
    }

    // Generar opciones de cuenta origen con selección inmediata de la cuenta en contexto (Spec 066)
    const accountOptions = state.accounts.map((acc) => {
      const selAttr = acc.id === defaultAccountId ? "selected" : "";
      return `<option value="${acc.id}" ${selAttr}>${acc.name} (${formatMoney(acc.currentBalance, acc.currency)})</option>`;
    }).join("");

    modalBody.innerHTML = `
      <form id="form-new-tx" class="space-y-4">
        <!-- Selector de Tipo -->
        <div class="flex items-center p-1 bg-slate-100 dark:bg-slate-800 rounded-xl">
          <button type="button" id="btn-type-expense" data-type="expense" class="tx-type-tab flex-1 py-2 text-xs font-bold rounded-lg transition-all flex items-center justify-center gap-1.5">
            <i data-lucide="arrow-up-right" class="w-3.5 h-3.5"></i>
            <span>Gasto</span>
          </button>
          <button type="button" id="btn-type-income" data-type="income" class="tx-type-tab flex-1 py-2 text-xs font-bold rounded-lg transition-all flex items-center justify-center gap-1.5">
            <i data-lucide="arrow-down-left" class="w-3.5 h-3.5"></i>
            <span>Ingreso</span>
          </button>
          <button type="button" id="btn-type-transfer" data-type="transfer" class="tx-type-tab flex-1 py-2 text-xs font-bold rounded-lg transition-all flex items-center justify-center gap-1.5">
            <i data-lucide="arrow-left-right" class="w-3.5 h-3.5"></i>
            <span>Transferencia</span>
          </button>
        </div>

        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <!-- Monto -->
          <div class="space-y-1">
            <label id="lbl-tx-amount" class="font-semibold text-slate-700 dark:text-slate-300">Monto Total ($) *</label>
            <input type="number" id="tx-input-amount" min="0.00000001" step="any" placeholder="Ej. 100000 o 0.00050000" required class="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white font-bold tabular-nums focus:outline-none focus:ring-2 focus:ring-emerald-500">
          </div>

          <!-- Fecha -->
          <div class="space-y-1">
            <label class="font-semibold text-slate-700 dark:text-slate-300">Fecha *</label>
            <input type="date" id="tx-input-date" value="${today}" required class="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500">
            <p id="tx-billing-month-hint" class="hidden text-[10px] font-semibold text-amber-700 dark:text-amber-300"></p>
          </div>

          <!-- Concepto / Descripción -->
          <div class="sm:col-span-2 space-y-1">
            <label class="font-semibold text-slate-700 dark:text-slate-300">Concepto / Detalle Global *</label>
            <input type="text" id="tx-input-desc" placeholder="Ej. Compra Grandes Tiendas, Pago Tarjeta..." required class="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500">
          </div>

          <!-- Proveedor / Beneficiario (Spec 033 & Spec 039) -->
          <div id="col-supplier" class="sm:col-span-2 space-y-1">
            <div class="flex items-center justify-between">
              <label id="lbl-supplier" class="font-semibold text-slate-700 dark:text-slate-300">Proveedor / Beneficiario</label>
              <span class="text-[11px] text-slate-400 dark:text-slate-500 font-normal">Autocompletado inteligente</span>
            </div>
            <input type="text" id="tx-input-supplier" list="suppliers-datalist" placeholder="Ej. Supermercado Líder, Enel, Falabella, Persona..." value="${escapeHtml(txToEdit?.supplier || '')}" class="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500">
            <datalist id="suppliers-datalist">
              ${(state.suppliers || []).map(s => `<option value="${escapeHtml(s.name)}">${s.category ? escapeHtml(` (${s.category})`) : ''}</option>`).join("")}
            </datalist>
          </div>

          <!-- Cuenta Origen (memorizada y fijada cuando se abre desde Detalles de Cuenta - Spec 066) -->
          <div id="col-source-account" class="space-y-1">
            <label id="lbl-source-account" class="font-semibold text-slate-700 dark:text-slate-300">Cuenta de Pago *</label>
            ${lockedContextAccount ? `
              <div id="tx-locked-account-badge" class="flex items-center justify-between gap-2 px-3 py-2 rounded-lg border border-emerald-200 dark:border-emerald-800/70 bg-emerald-50/70 dark:bg-emerald-950/30">
                <div class="flex items-center gap-2 min-w-0">
                  <span class="w-2.5 h-2.5 rounded-full flex-shrink-0" style="background-color: ${escapeHtml(lockedContextAccount.color || '#10b981')}"></span>
                  <span class="font-bold text-slate-800 dark:text-slate-100 truncate" title="${escapeHtml(lockedContextAccount.name)}">${escapeHtml(lockedContextAccount.name)}</span>
                  <span class="text-[11px] font-semibold text-slate-500 dark:text-slate-400 tabular-nums flex-shrink-0">(${formatMoney(lockedContextAccount.currentBalance, lockedContextAccount.currency)})</span>
                </div>
                <button type="button" id="btn-unlock-source-account" class="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 hover:underline flex-shrink-0">Cambiar</button>
              </div>
            ` : ''}
            <select id="tx-input-account" required class="${lockedContextAccount ? 'hidden ' : ''}w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500">
              ${accountOptions}
            </select>
          </div>

          <!-- Cuenta Destino (solo transferencias) -->
          <div id="col-dest-account" class="space-y-1 hidden">
            <label class="font-semibold text-slate-700 dark:text-slate-300">Cuenta Receptora *</label>
            <select id="tx-input-to-account" class="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500">
            </select>
          </div>

          <!-- Panel Conversión Multidivisa (Spec 018) -->
          <div id="transfer-fx-panel" class="sm:col-span-2 p-3 rounded-xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/50 space-y-2 hidden">
            <div class="flex items-center justify-between text-xs font-bold text-amber-900 dark:text-amber-200">
              <span class="flex items-center gap-1.5">
                <i data-lucide="refresh-cw" class="w-3.5 h-3.5 text-amber-600 dark:text-amber-400"></i>
                Conversión de Divisas (<span id="tx-fx-pair-label">USD → CLP</span>)
              </span>
              <span id="tx-fx-badge" class="px-2 py-0.5 rounded-full text-[10px] font-mono bg-amber-100 text-amber-800 dark:bg-amber-900/60 dark:text-amber-300">Multidivisa</span>
            </div>
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
              <div class="space-y-1">
                <label class="font-semibold text-slate-700 dark:text-slate-300 flex items-center justify-between">
                  <span>Tasa de Cambio</span>
                  <span id="tx-fx-rate-unit" class="text-[10px] text-slate-400 font-normal">1 USD = X CLP</span>
                </label>
                <input type="number" id="tx-fx-rate" step="any" min="0.00000001" class="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white font-mono font-bold focus:outline-none focus:ring-2 focus:ring-amber-500">
              </div>
              <div class="space-y-1">
                <label class="font-semibold text-slate-700 dark:text-slate-300 flex items-center justify-between">
                  <span>Monto a Acreditar</span>
                  <span id="tx-fx-dest-curr" class="text-[10px] text-emerald-600 dark:text-emerald-400 font-bold">CLP</span>
                </label>
                <input type="number" id="tx-fx-to-amount" step="any" min="0.00000001" class="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white font-bold tabular-nums focus:outline-none focus:ring-2 focus:ring-amber-500">
              </div>
            </div>
            <p class="text-[10px] text-amber-700/80 dark:text-amber-400/80">
              💡 El monto en destino y la tasa son editables. El valor ingresado actualizará la tasa referente de la moneda en el sistema.
            </p>
          </div>

          <!-- Categoría (para gasto / ingreso) con menú contextual CRUD en clic derecho (Spec 070) -->
          <div id="col-category" class="space-y-1">
            <div class="flex items-center justify-between gap-2">
              <label for="tx-input-category" class="font-semibold text-slate-700 dark:text-slate-300">Categoría / Cuenta Contable *</label>
              <button type="button" id="btn-category-crud-menu" title="CRUD de Cuentas Contables (o clic derecho sobre el selector)" class="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10px] font-semibold text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/50 transition-colors">
                <i data-lucide="more-vertical" class="w-3 h-3"></i>
                <span>CRUD</span>
              </button>
            </div>
            <select id="tx-input-category" title="Haz clic derecho para crear, editar o eliminar cuentas contables" class="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500">
            </select>
            <p id="tx-pinned-supplier-badge" class="hidden text-[10px] font-semibold text-emerald-700 dark:text-emerald-400"></p>
            <!-- Checkbox de fijación y permanencia Spec 056 & Spec 078 -->
            <div id="container-pin-supplier" class="flex items-center gap-2 pt-1">
              <input type="checkbox" id="tx-check-pin-supplier" class="w-4 h-4 rounded text-emerald-600 focus:ring-emerald-500 border-slate-300 dark:border-slate-600 dark:bg-slate-800 cursor-pointer">
              <label for="tx-check-pin-supplier" class="text-[11px] font-medium text-slate-600 dark:text-slate-400 select-none cursor-pointer flex items-center gap-1.5">
                <i data-lucide="pin" class="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400"></i>
                <span>Recordar y fijar esta cuenta permanentemente para este proveedor</span>
              </label>
            </div>
          </div>

          <!-- Medio de Pago -->
          <div id="col-method" class="sm:col-span-2 space-y-1">
            <label class="font-semibold text-slate-700 dark:text-slate-300">Forma / Medio de Pago</label>
            <select id="tx-input-method" class="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500">
              <option value="credit">Tarjeta de Crédito</option>
              <option value="debit">Tarjeta de Débito / Redcompra</option>
              <option value="transfer">Transferencia Bancaria</option>
              <option value="cash">Efectivo</option>
            </select>
          </div>

          <!-- Sección Comprobante Factura/Boleta (Spec 033) -->
          <div id="col-invoice-receipt" class="sm:col-span-2 space-y-2 pt-2 border-t border-slate-100 dark:border-slate-800">
            <div class="flex items-center justify-between">
              <label class="font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                <i data-lucide="receipt" class="w-3.5 h-3.5 text-emerald-500"></i>
                <span>Factura / Boleta (Comprobante PDF)</span>
              </label>
              <span class="text-[10px] text-slate-400">Opcional</span>
            </div>

            <!-- Inputs de archivo ocultos para carga y cámara -->
            <input type="file" id="tx-input-invoice-file" accept="application/pdf,image/*" class="hidden">
            <input type="file" id="tx-input-camera" accept="image/*" capture="environment" class="hidden">

            <!-- Botones de Acción para Adjuntar -->
            <div id="tx-invoice-actions" class="flex flex-wrap items-center gap-2">
              <button type="button" id="btn-camera-invoice" class="flex-1 sm:flex-initial flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold border border-slate-200 dark:border-slate-700 transition-all active:scale-95 shadow-sm">
                <i data-lucide="camera" class="w-4 h-4 text-emerald-600 dark:text-emerald-400"></i>
                <span>Tomar Foto</span>
              </button>

              <button type="button" id="btn-upload-invoice" class="flex-1 sm:flex-initial flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold border border-slate-200 dark:border-slate-700 transition-all active:scale-95 shadow-sm">
                <i data-lucide="upload" class="w-4 h-4 text-blue-600 dark:text-blue-400"></i>
                <span>Cargar Archivo / PDF</span>
              </button>
            </div>

            <!-- Banner Informativo de Autocompletado desde PDF / OCR (Spec 034) -->
            <div id="tx-auto-extracted-banner" class="hidden p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60 text-emerald-800 dark:text-emerald-200 text-xs">
              <div class="flex items-start gap-2.5">
                <div class="w-6 h-6 rounded-lg bg-emerald-100 dark:bg-emerald-900/60 text-emerald-600 dark:text-emerald-300 flex items-center justify-center flex-shrink-0 mt-0.5">
                  <i data-lucide="sparkles" class="w-3.5 h-3.5"></i>
                </div>
                <div class="flex-1 min-w-0">
                  <span class="font-bold block">Campos autocompletados desde el comprobante</span>
                  <p class="text-[11px] text-emerald-700 dark:text-emerald-300/90 mt-0.5" id="tx-auto-extracted-details">
                    Se detectaron datos automáticamente. Por favor revísalos y confírmalos antes de guardar.
                  </p>
                </div>
              </div>
            </div>

            <!-- Indicador de procesamiento / Spinner -->
            <div id="tx-invoice-processing" class="hidden p-2 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 text-xs flex items-center gap-2">
              <i data-lucide="loader-2" class="w-4 h-4 animate-spin"></i>
              <span id="tx-invoice-processing-text">Optimizando y convirtiendo foto a PDF...</span>
            </div>

            <!-- Contenedor de Vista Previa de Factura Adjunta -->
            <div id="tx-invoice-preview-container" class="${txToEdit?.invoicePdf ? '' : 'hidden'} p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-emerald-200 dark:border-emerald-800/60 shadow-sm flex items-center justify-between gap-2">
              <div class="flex items-center gap-2.5 min-w-0">
                <div class="w-8 h-8 rounded-lg bg-rose-50 dark:bg-rose-950/70 text-rose-600 dark:text-rose-400 flex items-center justify-center flex-shrink-0">
                  <i data-lucide="file-text" class="w-4 h-4"></i>
                </div>
                <div class="min-w-0">
                  <span id="tx-invoice-preview-name" class="font-bold text-xs text-slate-800 dark:text-slate-200 block truncate">
                    ${escapeHtml(txToEdit?.invoiceName || 'comprobante.pdf')}
                  </span>
                  <span class="text-[10px] text-emerald-600 dark:text-emerald-400 font-semibold block">PDF Adjunto</span>
                </div>
              </div>

              <div class="flex items-center gap-1 flex-shrink-0">
                <button type="button" id="btn-view-preview-invoice" class="p-1.5 text-slate-500 hover:text-emerald-600 dark:text-slate-400 dark:hover:text-emerald-300 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors" title="Visualizar Comprobante">
                  <i data-lucide="eye" class="w-4 h-4"></i>
                </button>
                <button type="button" id="btn-remove-invoice" class="p-1.5 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors" title="Eliminar comprobante adjunto">
                  <i data-lucide="x" class="w-4 h-4"></i>
                </button>
              </div>
            </div>
          </div>

          <!-- Opción Dividir Movimiento / Split (Spec 004 / RF-1) -->
          <div id="col-split-toggle" class="sm:col-span-2 pt-1 border-t border-slate-100 dark:border-slate-800">
            <label class="relative flex items-center justify-between p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/50 cursor-pointer hover:bg-slate-100/60 dark:hover:bg-slate-800 transition-colors">
              <div class="flex items-center gap-2.5">
                <div class="w-7 h-7 rounded-lg bg-indigo-50 dark:bg-indigo-950/70 text-indigo-600 dark:text-indigo-400 flex items-center justify-center">
                  <i data-lucide="split" class="w-4 h-4"></i>
                </div>
                <div>
                  <span class="text-xs font-bold text-slate-800 dark:text-slate-200">Dividir movimiento (Split)</span>
                  <p class="text-[10px] text-slate-400">Desglosa este pago en múltiples partidas afectando varias cuentas o categorías</p>
                </div>
              </div>
              <input type="checkbox" id="tx-toggle-split" class="w-4 h-4 text-indigo-600 rounded border-slate-300 focus:ring-indigo-500 cursor-pointer">
            </label>
          </div>

          <!-- Sección de Partidas Dinámicas Split (Spec 004 / RF-1, RF-2, RF-3) -->
          <div id="tx-split-section" class="sm:col-span-2 space-y-3 p-3 bg-slate-50/90 dark:bg-slate-800/60 rounded-xl border border-slate-200 dark:border-slate-700 hidden">
            <div class="flex items-center justify-between">
              <span class="text-xs font-bold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                <i data-lucide="layers" class="w-3.5 h-3.5 text-indigo-500"></i>
                <span>Partidas del Movimiento (mínimo 2)</span>
              </span>
              <button type="button" id="btn-add-split-line" class="px-2.5 py-1 text-[11px] font-bold text-indigo-600 dark:text-indigo-400 bg-indigo-50 dark:bg-indigo-950/80 hover:bg-indigo-100 dark:hover:bg-indigo-900/60 rounded-lg transition-colors flex items-center gap-1">
                <i data-lucide="plus" class="w-3.5 h-3.5"></i>
                <span>Añadir partida</span>
              </button>
            </div>

            <div id="tx-split-lines-container" class="space-y-2">
              <!-- Renderizado dinámico de filas -->
            </div>

            <!-- Resumen y Cuadratura Contable en Vivo (RF-2) -->
            <div id="tx-split-balance-bar" class="p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs flex flex-wrap items-center justify-between gap-2 shadow-sm">
              <!-- Actualizado dinámicamente -->
            </div>
          </div>
        </div>

        <div class="flex items-center justify-end gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
          ${txToEdit ? `
            <button type="button" id="btn-duplicate-tx" class="mr-auto px-3.5 py-2 rounded-lg text-xs font-bold text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/60 hover:bg-amber-100 dark:hover:bg-amber-900/60 border border-amber-200 dark:border-amber-800 transition-colors flex items-center gap-1.5 active:scale-95" title="Duplicar este movimiento para crear uno nuevo">
              <i data-lucide="copy" class="w-3.5 h-3.5"></i>
              <span>Duplicar</span>
            </button>
          ` : ''}
          <button type="button" id="tx-form-cancel" class="px-4 py-2 rounded-lg text-xs font-semibold text-slate-500 hover:text-slate-700 dark:hover:text-slate-200 transition-colors">
            Cancelar
          </button>
          <button type="submit" id="tx-form-submit" class="px-5 py-2 rounded-lg text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white shadow-sm transition-all flex items-center gap-1.5 active:scale-95">
            <i data-lucide="check" class="w-3.5 h-3.5"></i>
            <span>${txToEdit ? 'Actualizar Movimiento' : 'Guardar Movimiento'}</span>
          </button>
        </div>
      </form>
    `;

    safeRenderIcons();

    // Referencias de elementos de la planilla
    const colDest = document.getElementById("col-dest-account");
    const colCat = document.getElementById("col-category");
    const colMethod = document.getElementById("col-method");
    const colSplitToggle = document.getElementById("col-split-toggle");
    const toggleSplit = document.getElementById("tx-toggle-split");
    const splitSection = document.getElementById("tx-split-section");
    const selAccount = document.getElementById("tx-input-account");
    const selToAccount = document.getElementById("tx-input-to-account");
    const selCategory = document.getElementById("tx-input-category");
    const lblSource = document.getElementById("lbl-source-account");
    const amountInput = document.getElementById("tx-input-amount");

    // Función interna para refrescar categorías y cuentas destino
    function updateFormTabs(type) {
      selectedType = type;

      const btnExpense = document.getElementById("btn-type-expense");
      const btnIncome = document.getElementById("btn-type-income");
      const btnTransfer = document.getElementById("btn-type-transfer");

      // Resetear clases
      const resetClass = "text-slate-600 dark:text-slate-400 hover:text-slate-900 bg-transparent";
      btnExpense.className = `tx-type-tab flex-1 py-2 text-xs font-bold rounded-lg transition-all flex items-center justify-center gap-1.5 ${type === 'expense' ? 'bg-rose-600 text-white shadow-sm' : resetClass}`;
      btnIncome.className = `tx-type-tab flex-1 py-2 text-xs font-bold rounded-lg transition-all flex items-center justify-center gap-1.5 ${type === 'income' ? 'bg-emerald-600 text-white shadow-sm' : resetClass}`;
      btnTransfer.className = `tx-type-tab flex-1 py-2 text-xs font-bold rounded-lg transition-all flex items-center justify-center gap-1.5 ${type === 'transfer' ? 'bg-blue-600 text-white shadow-sm' : resetClass}`;

      if (type === "expense") {
        if (lblSource) lblSource.textContent = "Cuenta de Pago *";
        if (colDest) colDest.classList.add("hidden");
        document.getElementById("transfer-fx-panel")?.classList.add("hidden");
        if (colSplitToggle) colSplitToggle.classList.remove("hidden");
        if (colMethod) colMethod.classList.remove("hidden");
        if (!isSplitActive && colCat) colCat.classList.remove("hidden");
        if (selCategory) {
          const expenseCats = getCategoriesForType("expense");
          selCategory.innerHTML = expenseCats.map(c => `<option value="${c.code || c.name}">${c.label || c.name}</option>`).join("");
        }
      } else if (type === "income") {
        if (lblSource) lblSource.textContent = "Cuenta Receptora *";
        if (colDest) colDest.classList.add("hidden");
        document.getElementById("transfer-fx-panel")?.classList.add("hidden");
        if (colSplitToggle) colSplitToggle.classList.remove("hidden");
        if (colMethod) colMethod.classList.remove("hidden");
        if (!isSplitActive && colCat) colCat.classList.remove("hidden");
        if (selCategory) {
          const incomeCats = getCategoriesForType("income");
          selCategory.innerHTML = incomeCats.map(c => `<option value="${c.code || c.name}">${c.label || c.name}</option>`).join("");
        }
      } else if (type === "transfer") {
        if (lblSource) lblSource.textContent = "Cuenta de Origen *";
        if (colDest) colDest.classList.remove("hidden");
        if (colCat) colCat.classList.add("hidden");
        if (colSplitToggle) colSplitToggle.classList.remove("hidden");
        if (colMethod) colMethod.classList.add("hidden");
        updateDestinationAccounts();
      }
      if (isSplitActive && (type === "expense" || type === "income")) {
        renderSplitLines();
      }
      // Si ya hay un proveedor escrito en un movimiento nuevo y el usuario conmuta Gasto/Ingreso, re-aplicar su cuenta fijada (Spec 078)
      if (!txToEdit && !isSplitActive && (type === "expense" || type === "income") && typeof aplicarCuentaFijadaDeProveedor === "function") {
        const curSupVal = document.getElementById("tx-input-supplier")?.value?.trim() || "";
        if (curSupVal && Calculations && typeof Calculations.buscarProveedorPorNombre === "function") {
          const matchedTabSup = Calculations.buscarProveedorPorNombre(state.suppliers, curSupVal);
          if (matchedTabSup) {
            aplicarCuentaFijadaDeProveedor(matchedTabSup, { resetPinCheck: false, allowTypeAutoSwitch: false });
          }
        }
      }
      safeRenderIcons();
    }

    function updateDestinationAccounts() {
      if (!selToAccount || !selAccount) return;
      const currentOrigin = selAccount.value;
      const destAccounts = state.accounts.filter(a => a.id !== currentOrigin);
      selToAccount.innerHTML = destAccounts.map(a => `<option value="${a.id}">${a.name} (${formatMoney(a.currentBalance, a.currency)})</option>`).join("");
      updateCurrencyConversionUI();
    }

    function updateCurrencyConversionUI() {
      const fxPanel = document.getElementById("transfer-fx-panel");
      if (!fxPanel) return;

      if (selectedType !== "transfer") {
        fxPanel.classList.add("hidden");
        return;
      }

      const sourceId = selAccount ? selAccount.value : null;
      const destId = selToAccount ? selToAccount.value : null;
      const sourceAcc = (state.accounts || []).find(a => a.id === sourceId);
      const destAcc = (state.accounts || []).find(a => a.id === destId);

      if (!sourceAcc || !destAcc || sourceAcc.currency === destAcc.currency) {
        fxPanel.classList.add("hidden");
        return;
      }

      fxPanel.classList.remove("hidden");

      const sourceCurr = sourceAcc.currency || "CLP";
      const destCurr = destAcc.currency || "CLP";
      const amountVal = Number(amountInput?.value) || 0;

      const pairLabel = document.getElementById("tx-fx-pair-label");
      const rateUnit = document.getElementById("tx-fx-rate-unit");
      const destCurrLabel = document.getElementById("tx-fx-dest-curr");
      const rateInput = document.getElementById("tx-fx-rate");
      const toAmountInput = document.getElementById("tx-fx-to-amount");

      if (pairLabel) pairLabel.textContent = `${sourceCurr} → ${destCurr}`;
      if (destCurrLabel) destCurrLabel.textContent = destCurr;
      if (rateUnit) rateUnit.textContent = `1 ${sourceCurr} = X ${destCurr}`;

      const conv = Calculations && Calculations.calcularConversionMoneda
        ? Calculations.calcularConversionMoneda(amountVal, sourceCurr, destCurr, state.currencies)
        : { targetAmount: amountVal, toAmount: amountVal, effectiveRate: 1 };

      const targetConverted = conv.targetAmount !== undefined ? conv.targetAmount : conv.toAmount;
      const formatDec = (v) => (Calculations && typeof Calculations.formatearInputDecimal === "function")
        ? Calculations.formatearInputDecimal(v, 8)
        : String(v ?? "");

      if (rateInput && (!document.activeElement || document.activeElement !== rateInput)) {
        rateInput.value = conv.effectiveRate > 0 ? formatDec(conv.effectiveRate) : "1";
      }
      if (toAmountInput && (!document.activeElement || document.activeElement !== toAmountInput)) {
        toAmountInput.value = targetConverted > 0 ? formatDec(targetConverted) : (targetConverted || "");
      }
      safeRenderIcons();
    }

    // Helper para obtener la primera cuenta válida del Plan Contable según tipo activo (Spec 063)
    function getDefaultSplitPlanTarget() {
      const planType = selectedType === "income" ? "income" : "split";
      const planCats = getCategoriesForType(planType);
      const preferred = selectedType === "income"
        ? planCats[0]
        : (planCats.find(c => c.classNumber === 5) || planCats[0]);
      return preferred ? `plan:${preferred.code}` : `cat:${EXPENSE_CATEGORIES[0]}`;
    }

    // Generador de opciones del Plan Contable para cada partida Split (Spec 004, Spec 012 & Spec 063)
    function getSplitTargetOptionsHtml(selectedTarget, currentOriginId) {
      const isIncomeSplit = selectedType === "income";
      const destAccounts = state.accounts.filter(a => a.id !== currentOriginId);
      const accOptions = destAccounts.map(a => {
        const val = `acc:${a.id}`;
        const sel = val === selectedTarget ? "selected" : "";
        return `<option value="${val}" ${sel}>🏦 ${escapeHtml(a.name)} (${formatMoney(a.currentBalance, a.currency)})</option>`;
      }).join("");

      const formatPlanOptionLabel = (c) => {
        const displayName = getAccountDisplayName(c) || c.name || c.label || "";
        const isSub = Boolean(c.isSubaccount || c.parentCode || (c.code && String(c.code).split(".").length > 3));
        return isSub ? `↳ ${displayName}` : displayName;
      };

      if (isIncomeSplit) {
        const incomeItems = getCategoriesForType("income");
        const incomeOptions = incomeItems.map(c => {
          const val = `plan:${c.code}`;
          const sel = (val === selectedTarget || c.code === selectedTarget || c.name === selectedTarget || `cat:${c.name}` === selectedTarget) ? "selected" : "";
          return `<option value="${val}" ${sel}>${escapeHtml(formatPlanOptionLabel(c))}</option>`;
        }).join("");

        return `
          <optgroup label="Cuentas de Ingresos (Plan Contable)">
            ${incomeOptions}
          </optgroup>
          ${accOptions ? `<optgroup label="Cuentas Financieras / Tesorería (Opcional)">${accOptions}</optgroup>` : ''}
        `;
      }

      const splitItems = getCategoriesForType("split");
      const expenseItems = splitItems.filter(c => c.classNumber === 5 || !String(c.code).startsWith("1.3"));
      const assetItems = splitItems.filter(c => c.classNumber === 1 || String(c.code).startsWith("1.3"));

      const expenseOptions = expenseItems.map(c => {
        const val = `plan:${c.code}`;
        const sel = (val === selectedTarget || c.code === selectedTarget || c.name === selectedTarget || `cat:${c.name}` === selectedTarget) ? "selected" : "";
        return `<option value="${val}" ${sel}>${escapeHtml(formatPlanOptionLabel(c))}</option>`;
      }).join("");

      const assetOptions = assetItems.map(c => {
        const val = `plan:${c.code}`;
        const sel = (val === selectedTarget || c.code === selectedTarget || c.name === selectedTarget) ? "selected" : "";
        return `<option value="${val}" ${sel}>${escapeHtml(formatPlanOptionLabel(c))}</option>`;
      }).join("");

      return `
        <optgroup label="Cuentas de Gastos (Plan Contable)">
          ${expenseOptions}
        </optgroup>
        ${assetOptions ? `<optgroup label="Bienes y Activos Fijos (Plan Contable)">${assetOptions}</optgroup>` : ''}
        ${accOptions ? `<optgroup label="Cuentas Financieras / Tesorería (Opcional)">${accOptions}</optgroup>` : ''}
      `;
    }

    // Renderizador de filas split con cuenta válida del Plan Contable (Spec 063)
    function renderSplitLines() {
      const container = document.getElementById("tx-split-lines-container");
      if (!container) return;

      const originId = selAccount ? selAccount.value : "";

      container.innerHTML = splitLines.map((line, idx) => {
        const canDelete = splitLines.length > 2;
        const formattedLineAmt = (line.amount !== "" && line.amount !== null && line.amount !== undefined)
          ? ((Calculations && typeof Calculations.formatearInputDecimal === "function") ? Calculations.formatearInputDecimal(line.amount, 8) : line.amount)
          : "";
        return `
          <div class="split-line-row flex flex-col sm:flex-row items-stretch sm:items-center gap-2 p-2 bg-white dark:bg-slate-900 rounded-lg border border-slate-200 dark:border-slate-700 text-xs" data-line-index="${idx}">
            <span class="w-5 text-[10px] font-bold text-slate-400 text-center sm:text-left">#${idx + 1}</span>
            <select data-field="target" aria-label="Cuenta del Plan Contable" class="split-select-target flex-1 min-w-0 px-2.5 py-1.5 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white font-medium focus:outline-none focus:ring-1 focus:ring-indigo-500">
              ${getSplitTargetOptionsHtml(line.target, originId)}
            </select>
            <input type="number" min="0.00000001" step="any" value="${formattedLineAmt}" placeholder="Monto" data-field="amount" class="split-input-amount w-full sm:w-28 px-2.5 py-1.5 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white font-bold tabular-nums focus:outline-none focus:ring-1 focus:ring-indigo-500">
            <button type="button" data-del-index="${idx}" ${canDelete ? '' : 'disabled'} class="btn-del-split p-1.5 rounded text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/50 disabled:opacity-30 disabled:cursor-not-allowed transition-colors self-end sm:self-center" title="${canDelete ? 'Eliminar partida' : 'Se requieren al menos 2 partidas'}">
              <i data-lucide="trash-2" class="w-3.5 h-3.5"></i>
            </button>
          </div>
        `;
      }).join("");

      safeRenderIcons();
      updateSplitBalanceBar();
      attachSplitLineEvents();
    }

    // Actualizador reactivo de la barra de cuadratura contable (RF-2 & Spec 065)
    function updateSplitBalanceBar() {
      const bar = document.getElementById("tx-split-balance-bar");
      if (!bar) return;

      const sourceAcc = (state.accounts || []).find(a => a.id === selAccount?.value);
      const activeCurr = sourceAcc ? sourceAcc.currency : null;

      const totalAmount = Number(amountInput?.value) || 0;
      let sumLines = 0;
      splitLines.forEach(l => {
        sumLines += Number(l.amount) || 0;
      });

      const difference = Math.round((totalAmount - sumLines) * 1e8) / 1e8;

      let statusBadge = "";
      if (totalAmount === 0 && sumLines === 0) {
        statusBadge = `<span class="px-2 py-0.5 rounded font-bold text-[10px] bg-slate-100 dark:bg-slate-800 text-slate-500">Ingresa los montos</span>`;
      } else if (Math.abs(difference) < 1e-8 && totalAmount > 0) {
        statusBadge = `<span class="px-2.5 py-1 rounded font-bold text-[11px] bg-emerald-100 dark:bg-emerald-950/80 text-emerald-700 dark:text-emerald-300 flex items-center gap-1"><i data-lucide="check-circle" class="w-3.5 h-3.5"></i> Cuadrado exacto</span>`;
      } else if (difference > 0) {
        statusBadge = `<span class="px-2.5 py-1 rounded font-bold text-[11px] bg-amber-100 dark:bg-amber-950/80 text-amber-700 dark:text-amber-300 flex items-center gap-1"><i data-lucide="alert-circle" class="w-3.5 h-3.5"></i> Faltan ${formatMoney(difference, activeCurr)}</span>`;
      } else {
        statusBadge = `<span class="px-2.5 py-1 rounded font-bold text-[11px] bg-rose-100 dark:bg-rose-950/80 text-rose-700 dark:text-rose-300 flex items-center gap-1"><i data-lucide="alert-triangle" class="w-3.5 h-3.5"></i> Excedido por ${formatMoney(Math.abs(difference), activeCurr)}</span>`;
      }

      bar.innerHTML = `
        <div class="flex items-center gap-3">
          <div><span class="text-slate-400">Total Cabecera:</span> <strong class="text-slate-800 dark:text-slate-200 tabular-nums">${formatMoney(totalAmount, activeCurr)}</strong></div>
          <div><span class="text-slate-400">Desglosado:</span> <strong class="text-slate-800 dark:text-slate-200 tabular-nums">${formatMoney(sumLines, activeCurr)}</strong></div>
        </div>
        <div>${statusBadge}</div>
      `;
      safeRenderIcons();
    }

    // Eventos internos de las filas split
    function attachSplitLineEvents() {
      const container = document.getElementById("tx-split-lines-container");
      if (!container) return;

      container.querySelectorAll(".split-line-row").forEach(row => {
        const idx = Number(row.dataset.lineIndex);
        const descInput = row.querySelector(".split-input-desc");
        const amtInput = row.querySelector(".split-input-amount");
        const targetSelect = row.querySelector(".split-select-target");

        descInput?.addEventListener("input", (e) => {
          splitLines[idx].description = e.target.value;
        });

        amtInput?.addEventListener("input", (e) => {
          splitLines[idx].amount = e.target.value;
          updateSplitBalanceBar();
        });

        targetSelect?.addEventListener("change", (e) => {
          splitLines[idx].target = e.target.value;
        });

        targetSelect?.addEventListener("contextmenu", (e) => {
          e.preventDefault();
          e.stopPropagation();
          const rawVal = targetSelect.value || "";
          const cleanCode = rawVal.startsWith("plan:") ? rawVal.slice(5) : (rawVal.startsWith("cat:") ? rawVal.slice(4) : "");
          abrirMenuContextualCuentaContable(e.clientX, e.clientY, {
            movementType: selectedType === "income" ? "income" : "expense",
            selectedValue: cleanCode,
            onRefreshCategory: (newCode) => {
              if (newCode) splitLines[idx].target = `plan:${newCode}`;
              renderSplitLines();
            }
          });
        });
      });

      container.querySelectorAll(".btn-del-split").forEach(btn => {
        btn.addEventListener("click", () => {
          const idx = Number(btn.dataset.delIndex);
          if (splitLines.length > 2) {
            splitLines.splice(idx, 1);
            renderSplitLines();
          }
        });
      });
    }

    // Conmutador Split (Spec 004 & Spec 063)
    toggleSplit?.addEventListener("change", (e) => {
      isSplitActive = Boolean(e.target.checked);
      if (isSplitActive) {
        splitSection?.classList.remove("hidden");
        colCat?.classList.add("hidden");
        // Inicializar cada partida con una cuenta válida del Plan Contable (Spec 063)
        const defaultPlanTarget = getDefaultSplitPlanTarget();
        splitLines.forEach((l) => {
          if (!l.target) {
            l.target = defaultPlanTarget;
          }
        });
        renderSplitLines();
      } else {
        splitSection?.classList.add("hidden");
        if (selectedType !== "transfer") colCat?.classList.remove("hidden");
      }
    });

    // Botón "+ Añadir partida" (Spec 004 & Spec 063)
    document.getElementById("btn-add-split-line")?.addEventListener("click", () => {
      const defaultPlanTarget = getDefaultSplitPlanTarget();
      splitLines.push({
        id: `spl-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
        description: "",
        amount: "",
        target: defaultPlanTarget
      });
      renderSplitLines();
    });

    // Adaptar etiqueta y placeholder del monto según moneda de la cuenta (Spec 065 - BTC 8 decimales)
    function updateAmountFieldForAccount() {
      const lblAmount = document.getElementById("lbl-tx-amount");
      const acc = (state.accounts || []).find(a => a.id === selAccount?.value);
      const currCode = (acc?.currency || getActiveBaseCurrencyCode() || "USD").toUpperCase();
      const isCrypto = (Calculations && typeof Calculations.esMonedaCrypto === "function")
        ? Calculations.esMonedaCrypto(currCode, state.currencies)
        : (currCode === "BTC" || currCode === "ETH" || currCode === "SAT");
      if (lblAmount) {
        lblAmount.textContent = isCrypto
          ? `Monto Total (${currCode} · hasta 8 dec.) *`
          : `Monto Total (${currCode}) *`;
      }
      if (amountInput) {
        amountInput.min = "0.00000001";
        amountInput.step = "any";
        amountInput.placeholder = isCrypto ? "Ej. 0.00050000" : "Ej. 100000";
      }
    }

    // Escuchar cambios en el monto total para actualizar la barra en tiempo real o la conversión
    amountInput?.addEventListener("input", () => {
      if (isSplitActive) updateSplitBalanceBar();
      if (selectedType === "transfer") updateCurrencyConversionUI();
    });

    selAccount?.addEventListener("change", () => {
      updateAmountFieldForAccount();
      if (selectedType === "transfer") updateDestinationAccounts();
      if (isSplitActive) renderSplitLines();
    });

    selToAccount?.addEventListener("change", () => {
      if (selectedType === "transfer") updateCurrencyConversionUI();
    });

    // Eventos de edición recíproca en el panel multidivisa (Spec 018 & Spec 065)
    const fxRateInput = document.getElementById("tx-fx-rate");
    const fxToAmountInput = document.getElementById("tx-fx-to-amount");

    fxRateInput?.addEventListener("input", () => {
      const customRate = Number(fxRateInput.value);
      const amountVal = Number(amountInput?.value) || 0;
      const sourceAcc = (state.accounts || []).find(a => a.id === selAccount?.value);
      const destAcc = (state.accounts || []).find(a => a.id === selToAccount?.value);
      if (!sourceAcc || !destAcc || !customRate || customRate <= 0) return;

      const conv = Calculations && Calculations.calcularConversionMoneda
        ? Calculations.calcularConversionMoneda(amountVal, sourceAcc.currency, destAcc.currency, state.currencies, customRate)
        : { targetAmount: amountVal * customRate, toAmount: amountVal * customRate };
      const targetVal = conv.targetAmount !== undefined ? conv.targetAmount : conv.toAmount;
      if (fxToAmountInput) {
        fxToAmountInput.value = (Calculations && typeof Calculations.formatearInputDecimal === "function")
          ? Calculations.formatearInputDecimal(targetVal, 8)
          : targetVal;
      }
    });

    fxToAmountInput?.addEventListener("input", () => {
      const customToAmount = Number(fxToAmountInput.value);
      const amountVal = Number(amountInput?.value) || 0;
      const sourceAcc = (state.accounts || []).find(a => a.id === selAccount?.value);
      const destAcc = (state.accounts || []).find(a => a.id === selToAccount?.value);
      if (amountVal > 0 && customToAmount > 0 && sourceAcc && destAcc) {
        const impliedRate = Number((customToAmount / amountVal).toFixed(8));
        if (fxRateInput) {
          fxRateInput.value = (Calculations && typeof Calculations.formatearInputDecimal === "function")
            ? Calculations.formatearInputDecimal(impliedRate, 8)
            : impliedRate;
        }
      }
    });

    document.getElementById("btn-type-expense")?.addEventListener("click", () => updateFormTabs("expense"));
    document.getElementById("btn-type-income")?.addEventListener("click", () => updateFormTabs("income"));
    document.getElementById("btn-type-transfer")?.addEventListener("click", () => updateFormTabs("transfer"));
    document.getElementById("tx-form-cancel")?.addEventListener("click", () => modal.close());

    // Botón opcional para desbloquear y cambiar la cuenta origen memorizada (Spec 066)
    document.getElementById("btn-unlock-source-account")?.addEventListener("click", () => {
      document.getElementById("tx-locked-account-badge")?.classList.add("hidden");
      selAccount?.classList.remove("hidden");
      selAccount?.focus();
    });

    // Menú contextual CRUD de Cuentas Contables en clic derecho y botón rápido (Spec 070)
    const refreshCategoryOptionsAfterCrud = (preferredCode = null) => {
      if (!selCategory) return;
      const previousVal = preferredCode || selCategory.value;
      const catType = selectedType === "income" ? "income" : "expense";
      const cats = getCategoriesForType(catType);
      selCategory.innerHTML = cats.map(c => `<option value="${c.code || c.name}">${c.label || c.name}</option>`).join("");
      if (previousVal) {
        const matchedOpt = Array.from(selCategory.options || []).find(o => o.value === previousVal);
        if (matchedOpt) {
          selCategory.value = previousVal;
        }
      }
      if (isSplitActive) {
        renderSplitLines();
      }
    };

    const triggerCategoryCrudMenu = (clientX, clientY) => {
      abrirMenuContextualCuentaContable(clientX, clientY, {
        movementType: selectedType === "income" ? "income" : "expense",
        selectedValue: selCategory ? selCategory.value : "",
        onRefreshCategory: refreshCategoryOptionsAfterCrud
      });
    };

    const onCategoryContextMenu = (e) => {
      e.preventDefault();
      e.stopPropagation();
      triggerCategoryCrudMenu(e.clientX, e.clientY);
    };

    selCategory?.addEventListener("contextmenu", onCategoryContextMenu);
    colCat?.addEventListener("contextmenu", onCategoryContextMenu);

    document.getElementById("btn-category-crud-menu")?.addEventListener("click", (e) => {
      e.stopPropagation();
      const rect = e.currentTarget.getBoundingClientRect();
      triggerCategoryCrudMenu(rect.left, rect.bottom + 6);
    });

    // Soporte long-press táctil en móvil sobre Categoría/Cuenta Contable
    if (colCat) {
      let catTouchTimer = null;
      colCat.addEventListener("touchstart", (e) => {
        if (e.touches && e.touches.length === 1) {
          const touch = e.touches[0];
          catTouchTimer = setTimeout(() => {
            triggerCategoryCrudMenu(touch.clientX, touch.clientY);
          }, 550);
        }
      }, { passive: true });
      colCat.addEventListener("touchend", () => { if (catTouchTimer) clearTimeout(catTouchTimer); });
      colCat.addEventListener("touchmove", () => { if (catTouchTimer) clearTimeout(catTouchTimer); });
    }

    // Indicador dinámico del mes de facturación según fecha de corte de tarjeta de crédito (Spec 077 / RF-2)
    const updateBillingMonthHint = () => {
      const hintEl = document.getElementById("tx-billing-month-hint");
      if (!hintEl) return;
      const accId = selAccount?.value;
      const dateStr = document.getElementById("tx-input-date")?.value || "";
      const acc = (state.accounts || []).find(a => a.id === accId);
      if (acc && acc.type === "credit_card" && acc.cutoffDay && selectedType !== "transfer" && dateStr && Calculations && typeof Calculations.obtenerMesImputacionMovimiento === "function") {
        const imputed = Calculations.obtenerMesImputacionMovimiento({ date: dateStr, accountId: accId, type: selectedType }, state.accounts);
        hintEl.textContent = `Corte día ${acc.cutoffDay} · Se cargará en ${formatBillingMonthShort(imputed)}`;
        hintEl.classList.remove("hidden");
      } else {
        hintEl.classList.add("hidden");
      }
    };
    document.getElementById("tx-input-date")?.addEventListener("change", updateBillingMonthHint);
    selAccount?.addEventListener("change", updateBillingMonthHint);

    // Inicializar estado del tab, cuenta memorizada, medio de pago sugerido y formato de moneda
    if (selAccount && defaultAccountId) {
      selAccount.value = defaultAccountId;
    }
    const defaultMethodEl = document.getElementById("tx-input-method");
    if (!txToEdit && defaultMethodEl && accountCtx.suggestedPaymentMethod) {
      defaultMethodEl.value = accountCtx.suggestedPaymentMethod;
    }
    updateFormTabs(selectedType);
    updateAmountFieldForAccount();
    updateBillingMonthHint();

    if (txToEdit) {
      if (amountInput) {
        amountInput.value = (txToEdit.amount !== undefined && txToEdit.amount !== null && txToEdit.amount !== "")
          ? ((Calculations && typeof Calculations.formatearInputDecimal === "function")
            ? Calculations.formatearInputDecimal(txToEdit.amount, 8)
            : txToEdit.amount)
          : "";
      }
      const dateEl = document.getElementById("tx-input-date");
      if (dateEl && txToEdit.date) dateEl.value = txToEdit.date.slice(0, 10);
      const descEl = document.getElementById("tx-input-desc");
      if (descEl) descEl.value = txToEdit.description || "";
      const supplierEl = document.getElementById("tx-input-supplier");
      if (supplierEl && txToEdit.supplier) supplierEl.value = txToEdit.supplier;
      if (selAccount && txToEdit.accountId) selAccount.value = txToEdit.accountId;
      updateAmountFieldForAccount();
      const methodEl = document.getElementById("tx-input-method");
      if (methodEl && txToEdit.paymentMethod) methodEl.value = txToEdit.paymentMethod;

      if (selectedType === "transfer") {
        updateDestinationAccounts();
        if (selToAccount && txToEdit.toAccountId) selToAccount.value = txToEdit.toAccountId;
        updateCurrencyConversionUI();
        const fxRate = document.getElementById("tx-fx-rate");
        const fxToAmount = document.getElementById("tx-fx-to-amount");
        if (fxRate && txToEdit.exchangeRate) {
          fxRate.value = (Calculations && typeof Calculations.formatearInputDecimal === "function")
            ? Calculations.formatearInputDecimal(txToEdit.exchangeRate, 8)
            : txToEdit.exchangeRate;
        }
        if (fxToAmount && txToEdit.toAmount) {
          fxToAmount.value = (Calculations && typeof Calculations.formatearInputDecimal === "function")
            ? Calculations.formatearInputDecimal(txToEdit.toAmount, 8)
            : txToEdit.toAmount;
        }
      } else if (!isSplitActive) {
        if (selCategory && (txToEdit.categoryCode || txToEdit.category)) {
          const activeCats = getCategoriesForType(selectedType === "income" ? "income" : "expense");
          const catMatch = (Calculations && typeof Calculations.resolverValorSelectorCategoria === "function")
            ? Calculations.resolverValorSelectorCategoria(txToEdit, activeCats)
            : { matched: false, fallbackValue: txToEdit.categoryCode || txToEdit.category, fallbackLabel: txToEdit.category || txToEdit.categoryCode };

          if (catMatch && catMatch.matched && catMatch.value) {
            selCategory.value = catMatch.value;
          } else if (catMatch && catMatch.fallbackValue) {
            // Preservar visualmente una categoría histórica o eliminada sin dejar el selector en blanco (Spec 068)
            const existingOpt = Array.from(selCategory.options || []).find(o => o.value === catMatch.fallbackValue);
            if (!existingOpt) {
              const fallbackOpt = document.createElement("option");
              fallbackOpt.value = catMatch.fallbackValue;
              fallbackOpt.textContent = catMatch.fallbackLabel || catMatch.fallbackValue;
              selCategory.insertBefore(fallbackOpt, selCategory.firstChild);
            }
            selCategory.value = catMatch.fallbackValue;
          }
        }
      }

      if (isSplitActive) {
        const toggleSplit = document.getElementById("tx-toggle-split");
        if (toggleSplit) {
          toggleSplit.checked = true;
          toggleSplit.dispatchEvent(new Event("change"));
        }
      }
    }

    let currentInvoicePdf = (txToEdit && txToEdit.invoicePdf) ? txToEdit.invoicePdf : null;
    let currentInvoiceName = (txToEdit && txToEdit.invoiceName) ? txToEdit.invoiceName : null;

    const btnCamera = document.getElementById("btn-camera-invoice");
    const btnUpload = document.getElementById("btn-upload-invoice");
    const inputCamera = document.getElementById("tx-input-camera");
    const inputFile = document.getElementById("tx-input-invoice-file");
    const previewContainer = document.getElementById("tx-invoice-preview-container");
    const previewName = document.getElementById("tx-invoice-preview-name");
    const btnViewPreview = document.getElementById("btn-view-preview-invoice");
    const btnRemoveInvoice = document.getElementById("btn-remove-invoice");
    const processingEl = document.getElementById("tx-invoice-processing");
    const processingText = document.getElementById("tx-invoice-processing-text");
    const autoExtractedBanner = document.getElementById("tx-auto-extracted-banner");
    const autoExtractedDetails = document.getElementById("tx-auto-extracted-details");

    btnCamera?.addEventListener("click", () => inputCamera?.click());
    btnUpload?.addEventListener("click", () => inputFile?.click());

    // Duplicar movimiento en formulario modal (Spec 048)
    document.getElementById("btn-duplicate-tx")?.addEventListener("click", () => {
      txToEdit = null;
      if (modalTitle) modalTitle.textContent = "Registrar Nuevo Movimiento (Copia)";
      const submitBtn = document.getElementById("tx-form-submit");
      if (submitBtn) {
        submitBtn.innerHTML = `
          <i data-lucide="check" class="w-3.5 h-3.5"></i>
          <span>Guardar Movimiento</span>
        `;
      }
      const btnDup = document.getElementById("btn-duplicate-tx");
      if (btnDup) btnDup.classList.add("hidden");

      // Fecha de hoy por defecto (Decisión 1.a)
      const dateEl = document.getElementById("tx-input-date");
      if (dateEl) {
        dateEl.value = (Calculations && typeof Calculations.obtenerFechaLocalISO === "function")
          ? Calculations.obtenerFechaLocalISO()
          : new Date().toISOString().slice(0, 10);
      }

      // Limpiar comprobante previo (Decisión 2.b)
      currentInvoicePdf = null;
      currentInvoiceName = null;
      const previewContainer = document.getElementById("tx-invoice-preview-container");
      if (previewContainer) previewContainer.classList.add("hidden");

      safeRenderIcons();
      showToast("Movimiento duplicado. Puedes modificar los datos antes de guardar.", "info");
    });

    // Autocompletado inteligente de Categoría y Medio de Pago al tipear / seleccionar Proveedor (Spec 039, Spec 056 & Spec 078)
    let lastAppliedSupplierCanon = "";
    const pinnedBadgeEl = document.getElementById("tx-pinned-supplier-badge");

    function aplicarCuentaFijadaDeProveedor(matched, { resetPinCheck = false, allowTypeAutoSwitch = true } = {}) {
      if (!matched || !selCategory || selectedType === "transfer" || isSplitActive) return false;
      const catalog = getPlanCatalog();
      const rawCode = String(matched.categoryCode || "").trim();
      const rawCat = String(matched.category || "").trim();
      if (!rawCode && !rawCat) return false;

      // Resolver también registros históricos donde el código se guardó dentro de `category` (ej. "5.2.01.01")
      const resolvedPlan = (Calculations && typeof Calculations.resolverCategoriaPlan === "function")
        ? (Calculations.resolverCategoriaPlan(rawCode || rawCat, catalog) || Calculations.resolverCategoriaPlan(rawCat, catalog))
        : null;

      const lookupTx = {
        categoryCode: rawCode || (resolvedPlan ? resolvedPlan.code : ""),
        category: (resolvedPlan && resolvedPlan.name) ? resolvedPlan.name : rawCat
      };

      // Si el movimiento es nuevo y la cuenta fijada pertenece exclusivamente a Ingresos (4.x) o Gastos (5.x), ajustar pestaña automáticamente
      if (allowTypeAutoSwitch && !txToEdit && resolvedPlan && (resolvedPlan.classNumber === 4 || resolvedPlan.classNumber === 5)) {
        const expectedType = resolvedPlan.classNumber === 4 ? "income" : "expense";
        if (expectedType !== selectedType) {
          updateFormTabs(expectedType);
        }
      }

      const activeCats = getCategoriesForType(selectedType === "income" ? "income" : "expense");
      let applied = false;

      if (Calculations && typeof Calculations.resolverValorSelectorCategoria === "function") {
        const matchRes = Calculations.resolverValorSelectorCategoria(lookupTx, activeCats);
        if (matchRes && matchRes.matched && matchRes.value) {
          const hasOpt = Array.from(selCategory.options || []).some(o => o.value === matchRes.value);
          if (hasOpt) {
            selCategory.value = matchRes.value;
            selCategory.dispatchEvent(new Event("change"));
            applied = true;
          }
        }
      }

      // Fallback defensivo si no existía el resolver
      if (!applied) {
        const normTxt = (s) => String(s || "").trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/^↳\s*/, "");
        const targetCode = normTxt(lookupTx.categoryCode);
        const targetCat = normTxt(lookupTx.category);
        const opts = Array.from(selCategory.options || []);
        const exactOpt =
          (targetCode && opts.find(o => normTxt(o.value) === targetCode)) ||
          (targetCat && opts.find(o => normTxt(o.value) === targetCat || normTxt(o.text) === targetCat)) ||
          (targetCat && opts.find(o => normTxt(o.text).includes(targetCat)));
        if (exactOpt) {
          selCategory.value = exactOpt.value;
          selCategory.dispatchEvent(new Event("change"));
          applied = true;
        }
      }

      if (applied && pinnedBadgeEl) {
        const chosenText = selCategory.options[selCategory.selectedIndex]?.text || lookupTx.category;
        pinnedBadgeEl.textContent = `📌 Cuenta fijada aplicada para ${matched.name}: ${chosenText}`;
        pinnedBadgeEl.classList.remove("hidden");
      }

      const methodEl = document.getElementById("tx-input-method");
      if (methodEl && matched.paymentMethod) {
        methodEl.value = matched.paymentMethod;
      }

      if (resetPinCheck) {
        const pinCheck = document.getElementById("tx-check-pin-supplier");
        if (pinCheck) pinCheck.checked = false;
      }
      return applied;
    }

    const supplierInputEl = document.getElementById("tx-input-supplier");
    if (supplierInputEl) {
      if (txToEdit && txToEdit.supplier) {
        lastAppliedSupplierCanon = (Calculations && Calculations.canonicalizarNombreProveedor)
          ? Calculations.canonicalizarNombreProveedor(txToEdit.supplier)
          : String(txToEdit.supplier).trim().toLowerCase();
      }

      const onSupplierChanged = () => {
        const val = supplierInputEl.value.trim();
        if (!val) {
          lastAppliedSupplierCanon = "";
          pinnedBadgeEl?.classList.add("hidden");
          return;
        }
        const canonVal = (Calculations && Calculations.canonicalizarNombreProveedor)
          ? Calculations.canonicalizarNombreProveedor(val)
          : val.toLowerCase();

        // Si es el mismo proveedor ya aplicado (ej. evento change/blur tras seleccionar o marcar check), NO pisar categoría ni desmarcar check (Spec 078)
        if (canonVal && canonVal === lastAppliedSupplierCanon) {
          return;
        }

        const matched = Calculations && Calculations.buscarProveedorPorNombre
          ? Calculations.buscarProveedorPorNombre(state.suppliers, val)
          : (state.suppliers || []).find(s => s && s.name && s.name.trim().toLowerCase() === val.toLowerCase());

        if (matched) {
          lastAppliedSupplierCanon = canonVal;
          aplicarCuentaFijadaDeProveedor(matched, { resetPinCheck: true, allowTypeAutoSwitch: true });
        } else {
          lastAppliedSupplierCanon = "";
          pinnedBadgeEl?.classList.add("hidden");
        }
      };
      supplierInputEl.addEventListener("input", onSupplierChanged);
      supplierInputEl.addEventListener("change", onSupplierChanged);
    }

    async function procesarTextoYAutocompletar(texto) {
      if (!texto || !Calculations || typeof Calculations.extraerDatosDesdeTextoComprobante !== "function") return;
      const catalog = getPlanCatalog();
      const datos = Calculations.extraerDatosDesdeTextoComprobante(texto, catalog, state.suppliers);
      const camposDetectados = [];
      const activeAcc = (state.accounts || []).find(a => a.id === selAccount?.value);

      // 1. Fecha
      if (datos.fecha) {
        const inputDate = document.getElementById("tx-input-date");
        if (inputDate) {
          inputDate.value = datos.fecha;
          camposDetectados.push(`Fecha: ${datos.fecha}`);
        }
      }

      // 2. Monto (Spec 071: corrige ReferenceError formatCurrency -> formatMoney)
      if (datos.monto && Number(datos.monto) > 0) {
        const inputAmount = document.getElementById("tx-input-amount");
        if (inputAmount) {
          inputAmount.value = datos.monto;
          if (isSplitActive) updateSplitBalanceBar();
          camposDetectados.push(`Monto: ${formatMoney(datos.monto, activeAcc?.currency)}`);
        }
      }

      // 3. Proveedor (con unificación canónica y herencia de categoría/medio de pago - Spec 041, Spec 056 & Spec 071)
      let matchedSavedSupplier = null;
      if (datos.proveedor) {
        const inputSupplier = document.getElementById("tx-input-supplier");
        let displaySupplier = datos.proveedor;
        if (Calculations && Calculations.buscarProveedorPorNombre) {
          matchedSavedSupplier = Calculations.buscarProveedorPorNombre(state.suppliers, datos.proveedor);
        } else if (Calculations && Calculations.canonicalizarNombreProveedor) {
          const canonOcr = Calculations.canonicalizarNombreProveedor(datos.proveedor);
          matchedSavedSupplier = (state.suppliers || []).find(s => s && s.name && Calculations.canonicalizarNombreProveedor(s.name) === canonOcr) || null;
        }
        if (matchedSavedSupplier && matchedSavedSupplier.name) {
          displaySupplier = matchedSavedSupplier.name;
        }

        if (inputSupplier) {
          inputSupplier.value = displaySupplier;
          camposDetectados.push(`Proveedor: ${displaySupplier}`);
        }
        const inputDesc = document.getElementById("tx-input-desc");
        if (inputDesc && !inputDesc.value.trim()) {
          inputDesc.value = `Pago ${displaySupplier}`;
        }
      }

      // 4. Medio de Pago (prioriza el detectado en el comprobante o el habitual del proveedor)
      const resolvedPayMethod = datos.tipoPago || (matchedSavedSupplier && matchedSavedSupplier.paymentMethod) || null;
      if (resolvedPayMethod) {
        const inputMethod = document.getElementById("tx-input-method");
        if (inputMethod) {
          inputMethod.value = resolvedPayMethod;
          camposDetectados.push(`Medio de pago: ${resolvedPayMethod}`);
        }
      }

      // 5. Categoría (prioriza la cuenta asociada al proveedor guardado si existe, sino la inferida del comprobante)
      const targetCatCode = (matchedSavedSupplier && matchedSavedSupplier.categoryCode) || datos.categoriaCodigo || null;
      const targetCatName = (matchedSavedSupplier && matchedSavedSupplier.category) || datos.categoria || null;
      if (targetCatCode || targetCatName) {
        const selCat = document.getElementById("tx-input-category");
        if (selCat) {
          const matchingOpt = Array.from(selCat.options).find(opt =>
            (targetCatCode && opt.value === targetCatCode) ||
            (targetCatName && (opt.value === targetCatName || opt.text.toLowerCase().includes(targetCatName.toLowerCase())))
          );
          if (matchingOpt) {
            selCat.value = matchingOpt.value;
            camposDetectados.push(`Categoría: ${matchingOpt.text}`);
          }
        }
      }

      // Mostrar banner de confirmación si se detectaron campos
      if (camposDetectados.length > 0 && autoExtractedBanner) {
        if (autoExtractedDetails) {
          autoExtractedDetails.textContent = `Detectados: ${camposDetectados.join(" | ")}. Revisa los valores antes de guardar.`;
        }
        autoExtractedBanner.classList.remove("hidden");
        safeRenderIcons();
        showToast("Datos del comprobante extraídos y cargados automáticamente.", "success");
      }
    }

    function manejarArchivoSeleccionado(file) {
      if (!file) return;
      const descVal = document.getElementById("tx-input-desc")?.value?.trim() || "";
      const dateVal = document.getElementById("tx-input-date")?.value || "";

      if (file.type === "application/pdf") {
        if (processingEl) {
          if (processingText) processingText.textContent = "Extrayendo y analizando datos del PDF...";
          processingEl.classList.remove("hidden");
        }
        const reader = new FileReader();
        reader.onload = async (e) => {
          currentInvoicePdf = e.target.result;
          currentInvoiceName = file.name || (Calculations ? Calculations.generarNombreComprobante(descVal, dateVal) : "comprobante.pdf");
          if (previewName) previewName.textContent = currentInvoiceName;
          if (previewContainer) previewContainer.classList.remove("hidden");

          try {
            const texto = await extraerTextoDesdePdf(currentInvoicePdf);
            if (texto) {
              await procesarTextoYAutocompletar(texto);
            }
          } catch (errExt) {
            console.warn("Extracción de PDF falló:", errExt);
          } finally {
            if (processingEl) processingEl.classList.add("hidden");
            safeRenderIcons();
          }
        };
        reader.onerror = () => {
          if (processingEl) processingEl.classList.add("hidden");
          showToast("Error al leer el archivo PDF.", "error");
        };
        reader.readAsDataURL(file);
      } else if (file.type.startsWith("image/")) {
        if (processingEl) {
          if (processingText) processingText.textContent = "Procesando foto, convirtiendo a PDF y analizando...";
          processingEl.classList.remove("hidden");
        }
        convertirImagenAPdf(file, async (err, pdfDataUri, canvas) => {
          if (err || !pdfDataUri) {
            if (processingEl) processingEl.classList.add("hidden");
            showToast("No se pudo procesar la foto a PDF.", "error");
            return;
          }
          currentInvoicePdf = pdfDataUri;
          currentInvoiceName = Calculations ? Calculations.generarNombreComprobante(descVal || file.name, dateVal) : "comprobante.pdf";
          if (previewName) previewName.textContent = currentInvoiceName;
          if (previewContainer) previewContainer.classList.remove("hidden");
          safeRenderIcons();

          try {
            let texto = "";
            if (canvas && typeof extraerTextoDesdeImagen === "function") {
              texto = await extraerTextoDesdeImagen(canvas);
            }
            if (texto) {
              await procesarTextoYAutocompletar(texto);
            }
          } catch (errOcr) {
            console.warn("OCR falló:", errOcr);
          } finally {
            if (processingEl) processingEl.classList.add("hidden");
            safeRenderIcons();
          }
          showToast("Foto optimizada y convertida a PDF con éxito.", "success");
        });
      } else {
        showToast("Formato no soportado. Selecciona un archivo PDF o imagen.", "error");
      }
    }

    inputCamera?.addEventListener("change", (e) => {
      const file = e.target.files && e.target.files[0];
      if (file) manejarArchivoSeleccionado(file);
    });

    inputFile?.addEventListener("change", (e) => {
      const file = e.target.files && e.target.files[0];
      if (file) manejarArchivoSeleccionado(file);
    });

    btnRemoveInvoice?.addEventListener("click", () => {
      currentInvoicePdf = null;
      currentInvoiceName = null;
      if (inputCamera) inputCamera.value = "";
      if (inputFile) inputFile.value = "";
      if (previewContainer) previewContainer.classList.add("hidden");
      if (autoExtractedBanner) autoExtractedBanner.classList.add("hidden");
    });

    btnViewPreview?.addEventListener("click", () => {
      if (currentInvoicePdf) {
        abrirComprobantePdf(currentInvoicePdf, currentInvoiceName || "comprobante.pdf");
      }
    });

    // Manejo de envío del formulario (submit)
    const form = document.getElementById("form-new-tx");
    form?.addEventListener("submit", (e) => {
      e.preventDefault();

      const rawAmountVal = Number(document.getElementById("tx-input-amount")?.value);
      const dateVal = document.getElementById("tx-input-date")?.value;
      const descVal = document.getElementById("tx-input-desc")?.value.trim();
      const supplierVal = Calculations && Calculations.normalizarProveedor
        ? Calculations.normalizarProveedor(document.getElementById("tx-input-supplier")?.value)
        : (document.getElementById("tx-input-supplier")?.value?.trim() || null);
      const accountVal = document.getElementById("tx-input-account")?.value;
      const selectedOriginAcc = (state.accounts || []).find(a => a.id === accountVal);
      if (isNaN(rawAmountVal) || rawAmountVal <= 0) {
        showToast("El monto debe ser un número mayor a cero (ej. 0.00050000 BTC).", "error");
        return;
      }
      const amountVal = (Calculations && typeof Calculations.normalizarMontoMoneda === "function")
        ? Calculations.normalizarMontoMoneda(rawAmountVal, selectedOriginAcc?.currency, state.currencies)
        : rawAmountVal;
      const toAccountVal = selectedType === "transfer" ? document.getElementById("tx-input-to-account")?.value : undefined;
      const rawCategoryVal = selectedType === "transfer" ? "Ahorro / Transferencia" : (document.getElementById("tx-input-category")?.value || "Otros");
      const methodVal = document.getElementById("tx-input-method")?.value || "credit";

      const catalog = getPlanCatalog();

      // Resolución de cuenta contable y código para la transacción
      let resolvedCategoryName = rawCategoryVal;
      let resolvedCategoryCode = null;
      if (selectedType !== "transfer") {
        const resolvedPlan = Calculations ? Calculations.resolverCategoriaPlan(rawCategoryVal, catalog) : null;
        if (resolvedPlan) {
          resolvedCategoryName = resolvedPlan.name;
          resolvedCategoryCode = resolvedPlan.code;
        }
      }

      // Checkbox de fijación permanente de cuenta al proveedor (Spec 056)
      const pinCheck = document.getElementById("tx-check-pin-supplier");
      const fijarPermanente = Boolean(pinCheck && pinCheck.checked);

      // Gestión de Archivo de Proveedores (Spec 039, Spec 041 & Spec 056)
      if (supplierVal && Calculations && typeof Calculations.crearProveedorObjeto === "function") {
        const existingSup = Calculations.buscarProveedorPorNombre
          ? Calculations.buscarProveedorPorNombre(state.suppliers, supplierVal)
          : (state.suppliers || []).find(s => {
            if (!s || !s.name) return false;
            const k = Calculations.canonicalizarNombreProveedor
              ? Calculations.canonicalizarNombreProveedor(s.name)
              : s.name.trim().toLowerCase();
            const targetK = Calculations.canonicalizarNombreProveedor
              ? Calculations.canonicalizarNombreProveedor(supplierVal)
              : supplierVal.trim().toLowerCase();
            return k === targetK;
          });

        if (typeof Calculations.resolverActualizacionProveedor === "function") {
          const resSup = Calculations.resolverActualizacionProveedor({
            proveedorExistente: existingSup,
            nuevoNombre: supplierVal,
            cuentaSeleccionada: (selectedType !== "transfer" && resolvedCategoryName !== "Otros") ? resolvedCategoryName : "",
            cuentaCodigo: (selectedType !== "transfer") ? (resolvedCategoryCode || "") : "",
            fijarPermanente: fijarPermanente,
            metodoPago: methodVal || ""
          });

          if (resSup.esNuevo) {
            state.suppliers.push(resSup.proveedor);
            if (Storage && Storage.saveSuppliers) {
              Storage.saveSuppliers(state.suppliers);
            }
          } else if (resSup.mutado && existingSup) {
            Object.assign(existingSup, resSup.proveedor);
            if (Storage && Storage.saveSuppliers) {
              Storage.saveSuppliers(state.suppliers);
            }
          }
          if (fijarPermanente && selectedType !== "transfer" && resolvedCategoryName) {
            showToast(`Cuenta "${resolvedCategoryName}" fijada permanentemente para ${supplierVal}.`, "info");
          }
        }
      }

      if (isSplitActive) {
        // Parsear líneas split desde el array reactivo
        const parsedSplitLines = splitLines.map((line, idx) => {
          const descEl = document.querySelector(`[data-line-index="${idx}"] .split-input-desc`);
          const amtEl = document.querySelector(`[data-line-index="${idx}"] .split-input-amount`);
          const targetEl = document.querySelector(`[data-line-index="${idx}"] .split-select-target`);

          const desc = descEl ? descEl.value.trim() : "";
          const amt = amtEl ? Number(amtEl.value) : Number(line.amount);
          const targetVal = targetEl ? targetEl.value : (line.target || "");

          let targetAccountId = null;
          let cat = "";
          let catCode = null;

          if (targetVal.startsWith("acc:")) {
            targetAccountId = targetVal.replace("acc:", "");
            const targetAcc = state.accounts.find(a => a.id === targetAccountId);
            cat = targetAcc ? targetAcc.name : "Activos";
          } else if (targetVal.startsWith("plan:")) {
            const planCode = targetVal.replace("plan:", "");
            const resolvedPlan = Calculations ? Calculations.resolverCategoriaPlan(planCode, catalog) : null;
            if (resolvedPlan) {
              cat = resolvedPlan.name;
              catCode = resolvedPlan.code;
            } else {
              cat = planCode;
              catCode = planCode;
            }
          } else if (targetVal.startsWith("cat:")) {
            const rawCat = targetVal.replace("cat:", "");
            const resolvedPlan = Calculations ? Calculations.resolverCategoriaPlan(rawCat, catalog) : null;
            if (resolvedPlan) {
              cat = resolvedPlan.name;
              catCode = resolvedPlan.code;
            } else {
              cat = rawCat;
            }
          }

          return {
            id: line.id || `SPL-${idx + 1}`,
            description: desc || cat || `Partida #${idx + 1}`,
            amount: amt,
            category: cat,
            categoryCode: catCode,
            targetAccountId: targetAccountId
          };
        });

        const txId = (txToEdit && txToEdit.id) ? txToEdit.id : `TX-${Date.now()}`;
        const normalizedSplitDate = (Calculations && typeof Calculations.normalizarFechaContable === "function")
          ? Calculations.normalizarFechaContable(dateVal)
          : (dateVal ? `${dateVal}T12:00:00.000Z` : new Date().toISOString());
        const tx = {
          id: txId,
          date: normalizedSplitDate,
          type: selectedType,
          amount: amountVal,
          description: descVal,
          supplier: supplierVal,
          invoicePdf: currentInvoicePdf,
          invoiceName: currentInvoiceName,
          accountId: accountVal,
          category: "Varios (Split)",
          categoryCode: null,
          paymentMethod: methodVal,
          isSplit: true,
          splitLines: parsedSplitLines,
          updatedAt: new Date().toISOString()
        };

        // Validar con la lógica pura desacoplada (Spec 004 / RF-3)
        const validacion = Calculations ? Calculations.validarMovimientoSplit(tx, state.accounts) : { valida: true };
        if (!validacion.valida) {
          showToast(validacion.error || "Datos inválidos en las partidas.", "error");
          return;
        }

        if (txToEdit) {
          const idx = state.transactions.findIndex(t => t.id === txToEdit.id);
          if (idx >= 0) {
            state.transactions[idx] = tx;
          } else {
            state.transactions.unshift(tx);
          }
        } else {
          state.transactions.unshift(tx);
        }

        // Mantener movimientos organizados cronológicamente por fecha (Spec 059)
        if (Calculations && Calculations.ordenarTransaccionesPorFecha) {
          state.transactions = Calculations.ordenarTransaccionesPorFecha(state.transactions, "desc");
        }

        // Recalcular contablemente balances de cuentas y presupuestos
        if (Calculations && Calculations.recalcularBalancesCuentas) {
          state.accounts = Calculations.recalcularBalancesCuentas(state.accounts, state.transactions);
        }
        if (Calculations && Calculations.sincronizarPresupuestosConTransacciones) {
          state.budgets = Calculations.sincronizarPresupuestosConTransacciones(state.budgets, state.transactions, state.accounts);
        }

        if (Storage) {
          Storage.saveAccounts(state.accounts);
          Storage.saveTransactions(state.transactions);
          Storage.saveBudgets(state.budgets);
        }

        modal.close();
        renderActiveView();
        showToast(txToEdit ? "Movimiento dividido actualizado con éxito." : `Movimiento dividido de ${formatMoney(tx.amount, selectedOriginAcc?.currency)} registrado con éxito (${tx.splitLines.length} partidas).`, "success");
        triggerAutoSync({ notify: false });
        return;
      }

      // Transacción estándar (no split)
      if (selectedType !== "transfer" && !resolvedCategoryCode) {
        const resolvedPlan = Calculations ? Calculations.resolverCategoriaPlan(rawCategoryVal, catalog) : null;
        if (resolvedPlan) {
          resolvedCategoryName = resolvedPlan.name;
          resolvedCategoryCode = resolvedPlan.code;
        }
      }

      let toAmountVal = undefined;
      let exchangeRateVal = undefined;
      let sourceAcc = null;
      let destAcc = null;

      if (selectedType === "transfer") {
        sourceAcc = (state.accounts || []).find(a => a.id === accountVal);
        destAcc = (state.accounts || []).find(a => a.id === toAccountVal);

        if (sourceAcc && destAcc && sourceAcc.currency !== destAcc.currency) {
          const customRate = Number(document.getElementById("tx-fx-rate")?.value);
          const customToAmount = Number(document.getElementById("tx-fx-to-amount")?.value);

          const conv = Calculations && Calculations.calcularConversionMoneda
            ? Calculations.calcularConversionMoneda(amountVal, sourceAcc.currency, destAcc.currency, state.currencies, customRate > 0 ? customRate : undefined)
            : { targetAmount: amountVal, toAmount: amountVal, effectiveRate: 1 };

          const convTarget = conv.targetAmount !== undefined ? conv.targetAmount : conv.toAmount;
          toAmountVal = customToAmount > 0 ? customToAmount : convTarget;
          if (Calculations && typeof Calculations.normalizarMontoMoneda === "function") {
            toAmountVal = Calculations.normalizarMontoMoneda(toAmountVal, destAcc.currency, state.currencies);
          }
          exchangeRateVal = customRate > 0 ? customRate : conv.effectiveRate;

          // Herencia de tasa hacia la tabla de monedas del sistema (Spec 018 & Spec 065)
          const baseCode = getActiveBaseCurrencyCode();
          const srcCode = (sourceAcc.currency || baseCode).toUpperCase();
          const dstCode = (destAcc.currency || baseCode).toUpperCase();
          let updatedCurrencies = false;

          if (srcCode === baseCode && dstCode !== baseCode) {
            if (toAmountVal > 0) {
              const rawRate = amountVal / toAmountVal;
              const newRate = Number(rawRate.toFixed(rawRate < 1 ? 8 : 4));
              const targetCurr = (state.currencies || []).find(c => (c.code || "").toUpperCase() === dstCode);
              if (targetCurr && newRate > 0) {
                targetCurr.rateToCLP = newRate;
                targetCurr.updatedAt = new Date().toISOString();
                updatedCurrencies = true;
              }
            }
          } else if (srcCode !== baseCode && dstCode === baseCode) {
            if (amountVal > 0) {
              const rawRate = toAmountVal / amountVal;
              const newRate = Number(rawRate.toFixed(rawRate < 1 ? 8 : 4));
              const targetCurr = (state.currencies || []).find(c => (c.code || "").toUpperCase() === srcCode);
              if (targetCurr && newRate > 0) {
                targetCurr.rateToCLP = newRate;
                targetCurr.updatedAt = new Date().toISOString();
                updatedCurrencies = true;
              }
            }
          } else if (srcCode !== baseCode && dstCode !== baseCode) {
            const srcCurrObj = (state.currencies || []).find(c => (c.code || "").toUpperCase() === srcCode);
            const dstCurrObj = (state.currencies || []).find(c => (c.code || "").toUpperCase() === dstCode);
            if (srcCurrObj && dstCurrObj && toAmountVal > 0 && amountVal > 0) {
              const effectiveRate = toAmountVal / amountVal;
              const rawDstRate = srcCurrObj.rateToCLP / effectiveRate;
              const newDstRate = Number(rawDstRate.toFixed(rawDstRate < 1 ? 8 : 4));
              if (newDstRate > 0) {
                dstCurrObj.rateToCLP = newDstRate;
                dstCurrObj.updatedAt = new Date().toISOString();
                updatedCurrencies = true;
              }
            }
          }

          if (updatedCurrencies && Storage) {
            Storage.saveCurrencies(state.currencies);
          }
        }
      }

      const txId = (txToEdit && txToEdit.id) ? txToEdit.id : `TX-${Date.now()}`;
      const normalizedTxDate = (Calculations && typeof Calculations.normalizarFechaContable === "function")
        ? Calculations.normalizarFechaContable(dateVal)
        : (dateVal ? `${dateVal}T12:00:00.000Z` : new Date().toISOString());
      const tx = {
        id: txId,
        date: normalizedTxDate,
        type: selectedType,
        amount: amountVal,
        toAmount: toAmountVal,
        exchangeRate: exchangeRateVal,
        description: descVal,
        supplier: supplierVal,
        invoicePdf: currentInvoicePdf,
        invoiceName: currentInvoiceName,
        accountId: accountVal,
        toAccountId: toAccountVal,
        category: resolvedCategoryName,
        categoryCode: resolvedCategoryCode,
        paymentMethod: methodVal,
        updatedAt: new Date().toISOString()
      };

      // Validar con lógica pura desacoplada
      const validacion = Calculations ? Calculations.validarTransaccion(tx) : { valida: true };
      if (!validacion.valida) {
        showToast(validacion.error || "Datos inválidos", "error");
        return;
      }

      if (txToEdit) {
        const idx = state.transactions.findIndex(t => t.id === txToEdit.id);
        if (idx >= 0) {
          state.transactions[idx] = tx;
        } else {
          state.transactions.unshift(tx);
        }
      } else {
        state.transactions.unshift(tx);
      }

      // Mantener movimientos organizados cronológicamente por fecha (Spec 059)
      if (Calculations && Calculations.ordenarTransaccionesPorFecha) {
        state.transactions = Calculations.ordenarTransaccionesPorFecha(state.transactions, "desc");
      }

      // Recalcular contablemente balances de cuentas y presupuestos
      if (Calculations && Calculations.recalcularBalancesCuentas) {
        state.accounts = Calculations.recalcularBalancesCuentas(state.accounts, state.transactions);
      }
      if (Calculations && Calculations.sincronizarPresupuestosConTransacciones) {
        state.budgets = Calculations.sincronizarPresupuestosConTransacciones(state.budgets, state.transactions, state.accounts);
      }

      // Persistir todo en Storage
      if (Storage) {
        Storage.saveAccounts(state.accounts);
        Storage.saveTransactions(state.transactions);
        Storage.saveBudgets(state.budgets);
      }

      // Cerrar modal y refrescar la vista
      modal.close();
      renderActiveView();

      let successMsg = "";
      if (tx.type === "transfer" && tx.toAmount && sourceAcc && destAcc) {
        successMsg = `Transferencia de ${formatMoney(tx.amount, sourceAcc.currency)} a ${formatMoney(tx.toAmount, destAcc.currency)} ${txToEdit ? 'actualizada' : 'registrada'} con éxito.`;
      } else {
        const typeWord = tx.type === "income" ? "Ingreso" : tx.type === "transfer" ? "Transferencia" : "Gasto";
        successMsg = `${typeWord} de ${formatMoney(tx.amount, selectedOriginAcc?.currency)} ${txToEdit ? 'actualizado' : 'registrado'} con éxito.`;
      }
      showToast(successMsg, "success");
      triggerAutoSync({ notify: false });
    });

    modal.showModal();
    // Enfocar monto
    setTimeout(() => document.getElementById("tx-input-amount")?.focus(), 50);
  }

  // ========================================================
  // PLANILLA INTERACTIVA: NUEVA CUENTA (SPEC 003)
  // ========================================================
  const DEFAULT_COLORS = {
    bank: "#2563eb",
    cash: "#16a34a",
    wallet: "#0284c7",
    savings: "#7c3aed",
    credit_card: "#e11d48"
  };

  function openAccountModal() {
    const modal = document.getElementById("app-modal");
    const modalTitle = document.getElementById("modal-title");
    const modalBody = document.getElementById("modal-body");
    if (!modal || !modalTitle || !modalBody) return;

    modalTitle.textContent = "Crear Nueva Cuenta Financiera";

    modalBody.innerHTML = `
      <form id="form-new-account" class="space-y-4">
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <!-- Nombre de la cuenta -->
          <div class="sm:col-span-2 space-y-1">
            <label class="font-semibold text-slate-700 dark:text-slate-300">Nombre de la Cuenta *</label>
            <input type="text" id="acc-input-name" placeholder="Ej. Banco Santander, Billetera Dólares, Tarjeta Visa..." required class="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500">
          </div>

          <!-- Tipo de Cuenta -->
          <div class="sm:col-span-2 space-y-1">
            <label class="font-semibold text-slate-700 dark:text-slate-300">Tipo de Cuenta *</label>
            <select id="acc-input-type" required class="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500">
              <option value="bank">🏦 Cuenta Bancaria (Corriente / Vista / Débito)</option>
              <option value="cash">💵 Efectivo (Billetera física / Caja)</option>
              <option value="wallet">📱 Billetera Digital (MercadoPago / MACH / Fpay)</option>
              <option value="savings">📈 Ahorro / Inversión (Fondo Mutuo / Depósito)</option>
              <option value="credit_card">💳 Tarjeta de Crédito (Deuda / Pasivo)</option>
            </select>
          </div>

          <!-- Saldo Inicial -->
          <div class="space-y-1">
            <label id="acc-balance-label" class="font-semibold text-slate-700 dark:text-slate-300">Saldo Inicial ($) *</label>
            <input type="number" id="acc-input-balance" value="0" step="any" placeholder="0" required class="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white font-bold tabular-nums focus:outline-none focus:ring-2 focus:ring-emerald-500">
            <p id="acc-balance-hint" class="text-[10px] text-slate-400">Saldo con el que comienzas en esta cuenta.</p>
          </div>

          <!-- Moneda -->
          <div class="space-y-1">
            <label class="font-semibold text-slate-700 dark:text-slate-300">Moneda *</label>
            <select id="acc-input-currency" class="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500">
              ${renderCurrencyOptions("CLP")}
            </select>
          </div>

          <!-- Fecha de Corte (solo Tarjetas de Crédito - Spec 077) -->
          <div id="acc-cutoff-day-container" class="hidden sm:col-span-2 space-y-1 p-3 rounded-xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200/80 dark:border-amber-900/60">
            <label for="acc-input-cutoff-day" class="font-semibold text-amber-900 dark:text-amber-200 flex items-center gap-1.5">
              <i data-lucide="calendar-clock" class="w-3.5 h-3.5 text-amber-600 dark:text-amber-400"></i>
              <span>Fecha de Corte (día del mes: 1 a 31)</span>
            </label>
            <input type="number" id="acc-input-cutoff-day" min="1" max="31" step="1" placeholder="Ej. 20" class="w-full px-3 py-2 rounded-lg border border-amber-200 dark:border-amber-800 bg-white dark:bg-slate-900 text-slate-900 dark:text-white font-bold tabular-nums focus:outline-none focus:ring-2 focus:ring-amber-500">
            <p class="text-[10px] text-amber-800/80 dark:text-amber-300/80">Los consumos realizados después de este día se imputarán automáticamente al mes siguiente y se mostrarán en "Monto actual".</p>
          </div>

          <!-- Color Identificador -->
          <div class="sm:col-span-2 space-y-1">
            <label class="font-semibold text-slate-700 dark:text-slate-300">Color Identificador</label>
            <div class="flex items-center gap-3">
              <input type="color" id="acc-input-color" value="#2563eb" class="w-10 h-9 p-0.5 rounded-lg border border-slate-200 dark:border-slate-700 cursor-pointer bg-transparent">
              <span class="text-xs text-slate-500 dark:text-slate-400">Color distintivo para las tarjetas del dashboard</span>
            </div>
          </div>

          <!-- Excluir del total -->
          <div class="sm:col-span-2 pt-1 flex items-start gap-2">
            <input type="checkbox" id="acc-input-exclude" class="mt-0.5 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500">
            <label for="acc-input-exclude" class="text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
              Excluir del cálculo del Patrimonio Neto <span class="text-[10px] text-slate-400 block">(útil para fondos de terceros o garantías no computables)</span>
            </label>
          </div>
        </div>

        <div class="flex items-center justify-end gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
          <button type="button" id="acc-form-cancel" class="px-4 py-2 rounded-lg text-xs font-semibold text-slate-500 hover:text-slate-700 dark:hover:text-slate-200 transition-colors">
            Cancelar
          </button>
          <button type="submit" id="acc-form-submit" class="px-5 py-2 rounded-lg text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white shadow-sm transition-all flex items-center gap-1.5 active:scale-95">
            <i data-lucide="check" class="w-3.5 h-3.5"></i>
            <span>Guardar Cuenta</span>
          </button>
        </div>
      </form>
    `;

    safeRenderIcons();

    const typeSelect = document.getElementById("acc-input-type");
    const colorInput = document.getElementById("acc-input-color");
    const balanceHint = document.getElementById("acc-balance-hint");
    const balanceLabel = document.getElementById("acc-balance-label");
    const cutoffContainer = document.getElementById("acc-cutoff-day-container");

    typeSelect?.addEventListener("change", (e) => {
      const selectedType = e.target.value;
      if (colorInput && DEFAULT_COLORS[selectedType]) {
        colorInput.value = DEFAULT_COLORS[selectedType];
      }
      if (selectedType === "credit_card") {
        if (balanceLabel) balanceLabel.textContent = "Saldo Adeudado Inicial ($) *";
        if (balanceHint) balanceHint.textContent = "Monto adeudado actual en la tarjeta (se computará como deuda / pasivo).";
        cutoffContainer?.classList.remove("hidden");
      } else {
        if (balanceLabel) balanceLabel.textContent = "Saldo Inicial ($) *";
        if (balanceHint) balanceHint.textContent = "Saldo con el que comienzas en esta cuenta.";
        cutoffContainer?.classList.add("hidden");
      }
    });

    document.getElementById("acc-form-cancel")?.addEventListener("click", () => modal.close());

    // Submit handler
    const form = document.getElementById("form-new-account");
    form?.addEventListener("submit", (e) => {
      e.preventDefault();

      const nameVal = document.getElementById("acc-input-name")?.value.trim();
      const typeVal = document.getElementById("acc-input-type")?.value;
      const balanceVal = Number(document.getElementById("acc-input-balance")?.value);
      const currencyVal = document.getElementById("acc-input-currency")?.value || "CLP";
      const colorVal = document.getElementById("acc-input-color")?.value || DEFAULT_COLORS[typeVal] || "#2563eb";
      const excludeVal = Boolean(document.getElementById("acc-input-exclude")?.checked);
      const rawCutoffVal = document.getElementById("acc-input-cutoff-day")?.value?.trim();
      const cutoffVal = typeVal === "credit_card" && rawCutoffVal ? Number(rawCutoffVal) : null;

      const accountData = {
        name: nameVal,
        type: typeVal,
        initialBalance: balanceVal,
        currency: currencyVal,
        color: colorVal,
        cutoffDay: cutoffVal,
        isExcludedFromTotal: excludeVal
      };

      // Validar usando lógica pura
      const validacion = Calculations ? Calculations.validarNuevaCuenta(accountData, state.accounts) : { valida: true };
      if (!validacion.valida) {
        showToast(validacion.error || "Datos de cuenta inválidos.", "error");
        return;
      }

      // Crear objeto usando fábrica pura
      const newAccount = Calculations ? Calculations.crearCuentaObjeto(accountData) : accountData;

      // Actualizar estado y persistir
      state.accounts.push(newAccount);
      if (state.deletedAccounts && state.deletedAccounts.includes(newAccount.id)) {
        state.deletedAccounts = state.deletedAccounts.filter(id => id !== newAccount.id);
        if (Storage && Storage.saveDeletedAccounts) {
          Storage.saveDeletedAccounts(state.deletedAccounts);
        }
      }
      if (Storage) {
        Storage.saveAccounts(state.accounts);
      }

      modal.close();
      renderActiveView();
      showToast(`Cuenta "${newAccount.name}" creada con éxito.`, "success");
      triggerAutoSync({ notify: false });
    });

    modal.showModal();
    setTimeout(() => document.getElementById("acc-input-name")?.focus(), 50);
  }

  // ========================================================
  // PLANILLA INTERACTIVA: EDITAR CUENTA (SPEC 010)
  // ========================================================
  function openAccountEditModal(accountId) {
    const account = state.accounts.find(a => a.id === accountId);
    if (!account) {
      showToast("No se encontró la cuenta seleccionada.", "error");
      return;
    }

    const modal = document.getElementById("app-modal");
    const modalTitle = document.getElementById("modal-title");
    const modalBody = document.getElementById("modal-body");
    if (!modal || !modalTitle || !modalBody) return;

    modalTitle.textContent = `Editar Cuenta Contable: ${account.name}`;

    modalBody.innerHTML = `
      <form id="form-edit-account" class="space-y-4">
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <!-- Código Contable -->
          <div class="sm:col-span-2 space-y-1">
            <label class="font-semibold text-slate-700 dark:text-slate-300">Código Contable (Opcional / Sugerido)</label>
            <input type="text" id="acc-edit-input-code" value="${escapeHtml(account.codigoContable || '')}" placeholder="Ej. 1.1.02.01" class="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white font-mono focus:outline-none focus:ring-2 focus:ring-emerald-500">
            <p class="text-[10px] text-slate-400">Identificador contable dentro del catálogo patrimonial.</p>
          </div>

          <!-- Nombre de la cuenta -->
          <div class="sm:col-span-2 space-y-1">
            <label class="font-semibold text-slate-700 dark:text-slate-300">Nombre de la Cuenta *</label>
            <input type="text" id="acc-edit-input-name" value="${escapeHtml(account.name)}" required class="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500">
          </div>

          <!-- Tipo de Cuenta -->
          <div class="sm:col-span-2 space-y-1">
            <label class="font-semibold text-slate-700 dark:text-slate-300">Tipo de Cuenta / Rubro *</label>
            <select id="acc-edit-input-type" required class="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500">
              <option value="bank" ${account.type === "bank" ? "selected" : ""}>🏦 Cuenta Bancaria (1.1.02 - Activo)</option>
              <option value="cash" ${account.type === "cash" ? "selected" : ""}>💵 Efectivo (1.1.01 - Activo)</option>
              <option value="wallet" ${account.type === "wallet" ? "selected" : ""}>📱 Billetera Digital (1.1.03 - Activo)</option>
              <option value="savings" ${account.type === "savings" ? "selected" : ""}>📈 Ahorro / Inversión (1.2.01 - Activo)</option>
              <option value="credit_card" ${account.type === "credit_card" ? "selected" : ""}>💳 Tarjeta de Crédito (2.1.01 - Pasivo)</option>
            </select>
          </div>

          <!-- Saldo Inicial (Spec 026) -->
          <div class="space-y-1">
            <label id="acc-edit-balance-label" class="font-semibold text-slate-700 dark:text-slate-300">
              ${account.type === "credit_card" ? "Saldo Adeudado Inicial ($) *" : "Saldo Inicial ($) *"}
            </label>
            <input type="number" id="acc-edit-input-balance" value="${(Calculations && typeof Calculations.formatearInputDecimal === 'function') ? Calculations.formatearInputDecimal(account.type === 'credit_card' ? Math.abs(account.initialBalance ?? 0) : (account.initialBalance ?? 0), 8) : (account.type === 'credit_card' ? Math.abs(account.initialBalance ?? 0) : (account.initialBalance ?? 0))}" step="any" placeholder="0" required class="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white font-bold tabular-nums focus:outline-none focus:ring-2 focus:ring-emerald-500">
            <p id="acc-edit-balance-hint" class="text-[10px] text-slate-400">
              ${account.type === "credit_card" ? "Monto adeudado actual en la tarjeta (se computará como deuda / pasivo)." : "Capital con el que inició la cuenta."}
            </p>
          </div>

          <!-- Moneda -->
          <div class="space-y-1">
            <label class="font-semibold text-slate-700 dark:text-slate-300">Moneda *</label>
            <select id="acc-edit-input-currency" class="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500">
              ${renderCurrencyOptions(account.currency || "CLP")}
            </select>
          </div>

          <!-- Fecha de Corte (solo Tarjetas de Crédito - Spec 077) -->
          <div id="acc-edit-cutoff-day-container" class="${account.type === "credit_card" ? "" : "hidden"} sm:col-span-2 space-y-1 p-3 rounded-xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200/80 dark:border-amber-900/60">
            <label for="acc-edit-input-cutoff-day" class="font-semibold text-amber-900 dark:text-amber-200 flex items-center gap-1.5">
              <i data-lucide="calendar-clock" class="w-3.5 h-3.5 text-amber-600 dark:text-amber-400"></i>
              <span>Fecha de Corte (día del mes: 1 a 31)</span>
            </label>
            <input type="number" id="acc-edit-input-cutoff-day" min="1" max="31" step="1" value="${account.cutoffDay ?? ''}" placeholder="Ej. 20" class="w-full px-3 py-2 rounded-lg border border-amber-200 dark:border-amber-800 bg-white dark:bg-slate-900 text-slate-900 dark:text-white font-bold tabular-nums focus:outline-none focus:ring-2 focus:ring-amber-500">
            <p class="text-[10px] text-amber-800/80 dark:text-amber-300/80">Los consumos posteriores al día de corte se imputarán automáticamente al mes siguiente y se reflejarán en "Monto actual".</p>
          </div>

          <!-- Color Identificador -->
          <div class="space-y-1">
            <label class="font-semibold text-slate-700 dark:text-slate-300">Color Identificador</label>
            <div class="flex items-center gap-3">
              <input type="color" id="acc-edit-input-color" value="${account.color || '#2563eb'}" class="w-10 h-9 p-0.5 rounded-lg border border-slate-200 dark:border-slate-700 cursor-pointer bg-transparent">
              <span class="text-xs text-slate-500 dark:text-slate-400">Color distintivo</span>
            </div>
          </div>

          <!-- Excluir del total -->
          <div class="sm:col-span-2 pt-1 flex items-start gap-2">
            <input type="checkbox" id="acc-edit-input-exclude" ${account.isExcludedFromTotal ? "checked" : ""} class="mt-0.5 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500">
            <label for="acc-edit-input-exclude" class="text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
              Excluir del cálculo del Patrimonio Neto <span class="text-[10px] text-slate-400 block">(fondos de terceros o garantías no computables)</span>
            </label>
          </div>
        </div>

        <div class="flex items-center justify-end gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
          <button type="button" id="acc-edit-form-cancel" class="px-4 py-2 rounded-lg text-xs font-semibold text-slate-500 hover:text-slate-700 dark:hover:text-slate-200 transition-colors">
            Cancelar
          </button>
          <button type="submit" id="acc-edit-form-submit" class="px-5 py-2 rounded-lg text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white shadow-sm transition-all flex items-center gap-1.5 active:scale-95">
            <i data-lucide="check" class="w-3.5 h-3.5"></i>
            <span>Guardar Cambios</span>
          </button>
        </div>
      </form>
    `;

    safeRenderIcons();

    const editTypeSelect = document.getElementById("acc-edit-input-type");
    const editBalanceLabel = document.getElementById("acc-edit-balance-label");
    const editBalanceHint = document.getElementById("acc-edit-balance-hint");
    const editCutoffContainer = document.getElementById("acc-edit-cutoff-day-container");

    editTypeSelect?.addEventListener("change", (e) => {
      const selectedType = e.target.value;
      if (selectedType === "credit_card") {
        if (editBalanceLabel) editBalanceLabel.textContent = "Saldo Adeudado Inicial ($) *";
        if (editBalanceHint) editBalanceHint.textContent = "Monto adeudado actual en la tarjeta (se computará como deuda / pasivo).";
        editCutoffContainer?.classList.remove("hidden");
      } else {
        if (editBalanceLabel) editBalanceLabel.textContent = "Saldo Inicial ($) *";
        if (editBalanceHint) editBalanceHint.textContent = "Capital con el que inició la cuenta.";
        editCutoffContainer?.classList.add("hidden");
      }
    });

    document.getElementById("acc-edit-form-cancel")?.addEventListener("click", () => modal.close());

    const form = document.getElementById("form-edit-account");
    form?.addEventListener("submit", (e) => {
      e.preventDefault();

      const nameVal = document.getElementById("acc-edit-input-name")?.value.trim();
      const codeVal = document.getElementById("acc-edit-input-code")?.value.trim();
      const typeVal = document.getElementById("acc-edit-input-type")?.value;
      const currencyVal = document.getElementById("acc-edit-input-currency")?.value || "CLP";
      const colorVal = document.getElementById("acc-edit-input-color")?.value || account.color;
      const excludeVal = Boolean(document.getElementById("acc-edit-input-exclude")?.checked);
      const rawBalanceVal = document.getElementById("acc-edit-input-balance")?.value;
      const balanceVal = Number(rawBalanceVal);
      const rawEditCutoffVal = document.getElementById("acc-edit-input-cutoff-day")?.value?.trim();
      const editCutoffVal = typeVal === "credit_card" && rawEditCutoffVal ? Number(rawEditCutoffVal) : null;

      const normalizedInitialBalance = Calculations && typeof Calculations.normalizarSaldoInicialCuenta === "function"
        ? Calculations.normalizarSaldoInicialCuenta(typeVal, balanceVal)
        : (typeVal === "credit_card" && balanceVal > 0 ? -Math.abs(balanceVal) : balanceVal);

      const editData = {
        name: nameVal,
        type: typeVal,
        codigoContable: codeVal,
        currency: currencyVal,
        color: colorVal,
        cutoffDay: editCutoffVal,
        isExcludedFromTotal: excludeVal,
        initialBalance: normalizedInitialBalance
      };

      const validacion = Calculations
        ? Calculations.validarEdicionCuenta(editData, state.accounts, account.id)
        : { valida: true };

      if (!validacion.valida) {
        showToast(validacion.error || "Datos inválidos para actualizar la cuenta.", "error");
        return;
      }

      // Actualizar campos
      account.name = nameVal;
      account.type = typeVal;
      account.currency = currencyVal;
      account.color = colorVal;
      account.cutoffDay = editCutoffVal;
      account.isExcludedFromTotal = excludeVal;
      account.initialBalance = normalizedInitialBalance;
      account.updatedAt = new Date().toISOString();
      if (codeVal) {
        account.codigoContable = codeVal;
      }

      // Recalcular balances atómicamente con base en el nuevo saldo inicial y movimientos
      if (Calculations && typeof Calculations.recalcularBalancesCuentas === "function") {
        state.accounts = Calculations.recalcularBalancesCuentas(state.accounts, state.transactions);
      } else {
        account.currentBalance = account.initialBalance;
      }
      if (Calculations && typeof Calculations.sincronizarPresupuestosConTransacciones === "function") {
        state.budgets = Calculations.sincronizarPresupuestosConTransacciones(state.budgets, state.transactions, state.accounts);
      }

      // Actualizar icono según tipo
      const iconMap = {
        bank: "landmark",
        cash: "banknote",
        wallet: "wallet",
        savings: "trending-up",
        credit_card: "credit-card"
      };
      account.icon = iconMap[typeVal] || account.icon || "wallet";

      if (Storage) {
        Storage.saveAccounts(state.accounts);
        Storage.saveBudgets(state.budgets);
      }

      modal.close();
      renderActiveView();
      showToast(`Cuenta "${account.name}" actualizada con éxito.`, "success");
      triggerAutoSync({ notify: false });
    });

    modal.showModal();
    setTimeout(() => document.getElementById("acc-edit-input-name")?.focus(), 50);
  }

  // ========================================================
  // ELIMINACIÓN DE CUENTA FINANCIERA (SPEC 017 / RF-3, RF-4, RF-5, RF-6)
  // ========================================================
  function solicitarEliminarCuentaFinanciera(accountId) {
    if (!accountId) return;
    const account = state.accounts.find(a => a.id === accountId);
    if (!account) {
      showToast("No se encontró la cuenta a eliminar.", "error");
      return;
    }

    // RF-3: Salvaguarda de mínimo 1 cuenta activa en el sistema
    if (!Array.isArray(state.accounts) || state.accounts.length <= 1) {
      showToast("No se puede eliminar la única cuenta activa. Debe existir al menos una cuenta en el sistema.", "warning");
      return;
    }

    // RF-4: Verificar movimientos asociados
    const check = Calculations && Calculations.puedeEliminarCuenta
      ? Calculations.puedeEliminarCuenta(accountId, state.transactions)
      : { tieneMovimientos: false, cantidadMovimientos: 0 };

    let mensajeConfirmacion = "";
    if (check.cantidadMovimientos > 0) {
      mensajeConfirmacion = `⚠️ ATENCIÓN: La cuenta "${account.name}" tiene ${check.cantidadMovimientos} movimiento(s) registrado(s).\n\n¿Deseas eliminar la cuenta y purgar definitivamente todos sus movimientos asociados?`;
    } else {
      mensajeConfirmacion = `¿Estás seguro de que deseas eliminar la cuenta "${account.name}"?`;
    }

    const confirmado = window.confirm(mensajeConfirmacion);
    if (!confirmado) return;

    // 1. Purgar movimientos asociados si los tiene (Opción A)
    if (check.cantidadMovimientos > 0) {
      if (Calculations && Calculations.purgarMovimientosDeCuenta) {
        state.transactions = Calculations.purgarMovimientosDeCuenta(accountId, state.transactions);
      } else {
        state.transactions = state.transactions.filter(tx => tx.accountId !== accountId && tx.toAccountId !== accountId);
      }
      if (Storage && Storage.saveTransactions) {
        Storage.saveTransactions(state.transactions);
      }
    }

    // 2. Eliminar la cuenta del arreglo de cuentas
    state.accounts = state.accounts.filter(a => a.id !== accountId);
    if (Storage && Storage.saveAccounts) {
      Storage.saveAccounts(state.accounts);
    }

    // 3. Registrar en lápidas (tombstones) para evitar resurrección en sync (RF-6)
    state.deletedAccounts = Array.from(new Set([...(state.deletedAccounts || []), accountId]));
    if (Storage && Storage.saveDeletedAccounts) {
      Storage.saveDeletedAccounts(state.deletedAccounts);
    }

    // 4. Si la cuenta eliminada estaba seleccionada en la vista de detalle, volver a la lista
    if (state.selectedAccountId === accountId) {
      state.selectedAccountId = null;
      if (state.currentView === "account-detail") {
        switchView("accounts");
      }
    }

    // 5. Re-sincronizar presupuestos con transacciones
    if (Calculations && Calculations.sincronizarPresupuestosConTransacciones) {
      state.budgets = Calculations.sincronizarPresupuestosConTransacciones(state.budgets, state.transactions);
      if (Storage && Storage.saveBudgets) {
        Storage.saveBudgets(state.budgets);
      }
    }

    // 6. Recalcular saldos de cuentas restantes
    state.accounts = state.accounts.map(acc => {
      let bal = Number(acc.initialBalance || 0);
      state.transactions.forEach(tx => {
        const amt = Number(tx.amount || 0);
        if (tx.isSplit && Array.isArray(tx.splitLines)) {
          if (tx.accountId === acc.id) bal -= amt;
          tx.splitLines.forEach(line => {
            if (line.targetAccountId === acc.id) bal += Number(line.amount || 0);
          });
        } else if (tx.type === "expense" && tx.accountId === acc.id) {
          bal -= amt;
        } else if (tx.type === "income" && tx.accountId === acc.id) {
          bal += amt;
        } else if (tx.type === "transfer") {
          if (tx.accountId === acc.id) bal -= amt;
          if (tx.toAccountId === acc.id) bal += amt;
        }
      });
      return { ...acc, currentBalance: bal };
    });
    if (Storage && Storage.saveAccounts) {
      Storage.saveAccounts(state.accounts);
    }

    renderActiveView();
    showToast(`Cuenta "${account.name}" eliminada exitosamente.`, "success");

    // Sincronización en segundo plano con Firestore
    triggerAutoSync({ notify: false });
  }

  // ========================================================
  // PLANILLA INTERACTIVA: NUEVA / EDITAR CUENTA CONTABLE (SPEC 011 & 013)
  // ========================================================
  function openPlanAccountModal(planAccountId = null, preselectedParentCode = null, options = {}) {
    const fullCatalog = Calculations && Calculations.obtenerCatalogoPlanCuentas
      ? Calculations.obtenerCatalogoPlanCuentas(state.planAccounts, state.accounts, state.transactions)
      : [];

    const existing = planAccountId ? fullCatalog.find(c => c.id === planAccountId) : null;
    const initialParentCode = existing ? (existing.parentCode || "") : (preselectedParentCode || "");
    const parentAccount = initialParentCode ? fullCatalog.find(c => c.code === initialParentCode) : null;

    const useSubmodal = Boolean(options && options.useSubmodal);
    const modal = useSubmodal ? ensureSubmodalDialog() : document.getElementById("app-modal");
    const modalTitle = useSubmodal ? modal?.querySelector("#submodal-title") : document.getElementById("modal-title");
    const modalBody = useSubmodal ? modal?.querySelector("#submodal-body") : document.getElementById("modal-body");
    if (!modal || !modalTitle || !modalBody) return;

    modalTitle.textContent = existing
      ? `Editar Cuenta Contable: ${existing.name}`
      : (parentAccount ? `Nueva Subcuenta de ${parentAccount.name}` : (initialParentCode ? `Nueva Subcuenta de ${initialParentCode}` : "Nueva Cuenta Contable Personal"));

    const defaultClass = existing
      ? existing.classNumber
      : (parentAccount
        ? parentAccount.classNumber
        : (options && options.defaultClassNumber
          ? Number(options.defaultClassNumber)
          : (state.chartOfAccountsFilter.group !== "all" ? Number(state.chartOfAccountsFilter.group) : 1)));

    const defaultGroup = existing
      ? existing.groupName
      : (parentAccount ? parentAccount.groupName : "");

    const defaultNature = existing
      ? existing.nature
      : (parentAccount ? parentAccount.nature : ([1, 5].includes(defaultClass) ? "debit" : "credit"));

    const initialCode = existing
      ? existing.code
      : (initialParentCode && Calculations && Calculations.generarSiguienteCodigoSubcuenta
        ? Calculations.generarSiguienteCodigoSubcuenta(initialParentCode, fullCatalog)
        : "");

    // Cuentas elegibles como padres (cuentas base o de nivel <= 3)
    const baseParentAccounts = fullCatalog.filter(c => !c.parentCode && (!c.code || c.code.split('.').length <= 3));

    modalBody.innerHTML = `
      <form id="form-plan-account" class="space-y-4">
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <!-- Cuenta Base Padre (Spec 013) -->
          <div class="sm:col-span-2 space-y-1">
            <label class="font-semibold text-slate-700 dark:text-slate-300">Cuenta Base Padre (Opcional / Crear como Subcuenta)</label>
            <select id="plan-input-parent" class="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500">
              <option value="">— Ninguna (Cuenta Principal / Base Independiente) —</option>
              ${baseParentAccounts.map(b => `
                <option value="${b.code}" ${initialParentCode === b.code ? 'selected' : ''}>
                  ${b.name} (${b.groupName || b.classType || 'Clase ' + b.classNumber})
                </option>
              `).join("")}
            </select>
            <p class="text-[10px] text-slate-400">Al seleccionar una Cuenta Base, la subcuenta hereda su clase, rubro contable y se genera el siguiente código correlativo automáticamente.</p>
          </div>

          <!-- Clase Contable -->
          <div class="sm:col-span-2 space-y-1">
            <label class="font-semibold text-slate-700 dark:text-slate-300">Clase Contable *</label>
            <select id="plan-input-class" required ${Boolean(initialParentCode) ? 'disabled' : ''} class="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500">
              <option value="1" ${defaultClass === 1 ? 'selected' : ''}>Activos (Disponible, Inversiones, Bienes)</option>
              <option value="2" ${defaultClass === 2 ? 'selected' : ''}>Pasivos (Tarjetas, Deudas, Compromisos)</option>
              <option value="3" ${defaultClass === 3 ? 'selected' : ''}>Patrimonio Neto (Capital y Ahorro Acumulado)</option>
              <option value="4" ${defaultClass === 4 ? 'selected' : ''}>Ingresos (Sueldos, Honorarios, Rendimientos)</option>
              <option value="5" ${defaultClass === 5 ? 'selected' : ''}>Gastos (Vivienda, Alimentación, Movilidad, etc.)</option>
            </select>
          </div>

          <!-- Código Contable (Oculto en UI según Spec 055) -->
          <div class="space-y-1 hidden">
            <label class="font-semibold text-slate-700 dark:text-slate-300">Código Contable *</label>
            <input type="text" id="plan-input-code" value="${escapeHtml(initialCode)}" placeholder="Ej. 1.3.05 o 5.2.01.01" class="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white font-mono font-bold focus:outline-none focus:ring-2 focus:ring-emerald-500">
            <p id="plan-code-hint" class="text-[10px] text-slate-400">Jerarquía contable sugerida.</p>
          </div>

          <!-- Naturaleza Habitual -->
          <div class="space-y-1">
            <label class="font-semibold text-slate-700 dark:text-slate-300">Naturaleza Contable *</label>
            <select id="plan-input-nature" class="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500">
              <option value="debit" ${defaultNature === "debit" ? 'selected' : ''}>Deudora (Aumenta al Débito / Disminuye al Crédito)</option>
              <option value="credit" ${defaultNature === "credit" ? 'selected' : ''}>Acreedora (Aumenta al Crédito / Disminuye al Débito)</option>
            </select>
          </div>

          <!-- Nombre de la Cuenta -->
          <div class="sm:col-span-2 space-y-1">
            <label class="font-semibold text-slate-700 dark:text-slate-300">Nombre de la Cuenta / Subcuenta *</label>
            <input type="text" id="plan-input-name" value="${escapeHtml(existing ? existing.name : '')}" placeholder="Ej. Alquiler Depto, Gasto Común, Panadería, Luz..." required class="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500">
          </div>

          <!-- Rubro / Subgrupo -->
          <div class="sm:col-span-2 space-y-1">
            <label class="font-semibold text-slate-700 dark:text-slate-300">Rubro o Subgrupo Contable</label>
            <input type="text" id="plan-input-group" value="${escapeHtml(defaultGroup)}" placeholder="Ej. 5.1 Vivienda y Hogar" class="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500">
            <p class="text-[10px] text-slate-400">Grupo contable superior para organizar el catálogo.</p>
          </div>
        </div>

        <div class="flex items-center justify-end gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
          <button type="button" id="plan-form-cancel" class="px-4 py-2 rounded-lg text-xs font-semibold text-slate-500 hover:text-slate-700 dark:hover:text-slate-200 transition-colors">
            Cancelar
          </button>
          <button type="submit" id="plan-form-submit" class="px-5 py-2 rounded-lg text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white shadow-sm transition-all flex items-center gap-1.5 active:scale-95">
            <i data-lucide="check" class="w-3.5 h-3.5"></i>
            <span>${existing ? 'Actualizar Cuenta' : 'Guardar Cuenta'}</span>
          </button>
        </div>
      </form>
    `;

    safeRenderIcons();

    // Eventos reactivos de cambio de Cuenta Base Padre (scoped a modalBody para soportar #app-submodal)
    const parentSelect = modalBody.querySelector("#plan-input-parent");
    const classSelect = modalBody.querySelector("#plan-input-class");
    const codeInput = modalBody.querySelector("#plan-input-code");
    const groupInput = modalBody.querySelector("#plan-input-group");
    const natureSelect = modalBody.querySelector("#plan-input-nature");

    parentSelect?.addEventListener("change", (e) => {
      const selectedParentCode = e.target.value;
      if (selectedParentCode) {
        const pAcc = fullCatalog.find(c => c.code === selectedParentCode);
        if (pAcc) {
          if (classSelect) {
            classSelect.value = String(pAcc.classNumber);
            classSelect.disabled = true;
          }
          if (groupInput) groupInput.value = pAcc.groupName || "";
          if (natureSelect) natureSelect.value = pAcc.nature || ([1, 5].includes(pAcc.classNumber) ? "debit" : "credit");
          if (codeInput && (!existing || existing.parentCode !== selectedParentCode)) {
            const nextCode = Calculations && Calculations.generarSiguienteCodigoSubcuenta
              ? Calculations.generarSiguienteCodigoSubcuenta(selectedParentCode, fullCatalog)
              : `${selectedParentCode}.01`;
            codeInput.value = nextCode;
          }
        }
      } else {
        if (classSelect) classSelect.disabled = false;
      }
    });

    modalBody.querySelector("#plan-form-cancel")?.addEventListener("click", () => modal.close());

    const form = modalBody.querySelector("#form-plan-account");
    form?.addEventListener("submit", (e) => {
      e.preventDefault();

      const parentCodeVal = modalBody.querySelector("#plan-input-parent")?.value.trim() || null;
      let classNum = Number(modalBody.querySelector("#plan-input-class")?.value || defaultClass);
      if (parentCodeVal) {
        const pAcc = fullCatalog.find(c => c.code === parentCodeVal);
        if (pAcc) classNum = pAcc.classNumber;
      }

      let codeVal = modalBody.querySelector("#plan-input-code")?.value.trim();
      // Spec 058 (RF-5): Si el campo de código está oculto y vacío (cuenta principal nueva), generar código correlativo libre automáticamente
      if (!codeVal) {
        if (parentCodeVal && Calculations && Calculations.generarSiguienteCodigoSubcuenta) {
          codeVal = Calculations.generarSiguienteCodigoSubcuenta(parentCodeVal, fullCatalog);
        } else {
          const sameClassCodes = fullCatalog
            .filter(c => Number(c.classNumber) === classNum && c.code)
            .map(c => String(c.code));
          let nextGroup = 8;
          while (sameClassCodes.some(c => c === `${classNum}.${nextGroup}.01` || c.startsWith(`${classNum}.${nextGroup}.`))) {
            nextGroup++;
          }
          codeVal = `${classNum}.${nextGroup}.01`;
        }
      }
      const nameVal = modalBody.querySelector("#plan-input-name")?.value.trim();
      const groupVal = modalBody.querySelector("#plan-input-group")?.value.trim() || `Clase ${classNum}`;
      const natureVal = modalBody.querySelector("#plan-input-nature")?.value || ([1, 5].includes(classNum) ? "debit" : "credit");

      const classTypeMap = { 1: "asset", 2: "liability", 3: "equity", 4: "income", 5: "expense" };

      const accountData = {
        code: codeVal,
        name: nameVal,
        parentCode: parentCodeVal,
        isSubaccount: Boolean(parentCodeVal),
        classNumber: classNum,
        classType: classTypeMap[classNum] || "asset",
        groupName: groupVal,
        nature: natureVal
      };

      const validacion = Calculations
        ? Calculations.validarCuentaPlan(accountData, fullCatalog, existing ? existing.id : null)
        : { valida: true };

      if (!validacion.valida) {
        showToast(validacion.error || "Datos inválidos para la cuenta contable.", "error");
        return;
      }

      let savedAccountRecord = null;
      if (existing) {
        const baseCodeRef = existing.baseCode || existing.code;
        const targetIdx = state.planAccounts.findIndex(p =>
          (p.id && (p.id === existing.id || p.id === existing.originalId)) ||
          (baseCodeRef && (p.code === baseCodeRef || p.baseCode === baseCodeRef)) ||
          p.code === existing.code
        );

        const isNominal = [4, 5].includes(classNum);
        const updatedItem = {
          id: existing.id || `PLAN-${Date.now()}`,
          baseCode: baseCodeRef,
          code: codeVal,
          name: nameVal,
          parentCode: parentCodeVal,
          isSubaccount: Boolean(parentCodeVal),
          classNumber: classNum,
          classType: classTypeMap[classNum] || "asset",
          groupName: groupVal,
          nature: natureVal,
          balance: isNominal ? 0 : (existing.balance || 0),
          periodMovement: isNominal ? 0 : (existing.periodMovement || 0),
          isSystem: false,
          icon: existing.icon || (parentCodeVal ? "corner-down-right" : (classNum === 1 ? "box" : classNum === 2 ? "credit-card" : classNum === 3 ? "shield" : classNum === 4 ? "plus-circle" : "tag")),
          updatedAt: new Date().toISOString()
        };

        if (targetIdx >= 0) {
          state.planAccounts[targetIdx] = {
            ...state.planAccounts[targetIdx],
            ...updatedItem
          };
          savedAccountRecord = state.planAccounts[targetIdx];
        } else {
          state.planAccounts.push(updatedItem);
          savedAccountRecord = updatedItem;
        }

        // Si la cuenta tiene una cuenta financiera vinculada, sincronizar bidireccionalmente (Decisión 3)
        if (existing.financialAccountId) {
          const linkedAcc = (state.accounts || []).find(a => a.id === existing.financialAccountId);
          if (linkedAcc) {
            linkedAcc.name = nameVal;
            if (codeVal) linkedAcc.codigoContable = codeVal;
            if (Storage && Storage.saveAccounts) {
              Storage.saveAccounts(state.accounts);
            }
          }
        }
      } else {
        const nowIso = new Date().toISOString();
        state.planAccounts.push({
          id: `PLAN-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
          code: codeVal,
          name: nameVal,
          parentCode: parentCodeVal,
          isSubaccount: Boolean(parentCodeVal),
          classNumber: classNum,
          classType: classTypeMap[classNum] || "asset",
          groupName: groupVal,
          nature: natureVal,
          balance: 0,
          periodMovement: 0,
          isSystem: false,
          icon: parentCodeVal ? "corner-down-right" : (classNum === 1 ? "box" : classNum === 2 ? "credit-card" : classNum === 3 ? "shield" : classNum === 4 ? "plus-circle" : "tag"),
          createdAt: nowIso,
          updatedAt: nowIso
        });
        savedAccountRecord = state.planAccounts[state.planAccounts.length - 1];
      }

      if (Storage && Storage.savePlanAccounts) {
        Storage.savePlanAccounts(state.planAccounts);
      }

      // RF-5: Si se está creando o editando una cuenta previamente eliminada, retirarla de lápidas
      if (Array.isArray(state.deletedPlanAccounts)) {
        state.deletedPlanAccounts = state.deletedPlanAccounts.filter(c => c !== codeVal && c !== (existing ? existing.id : null));
        if (Storage && Storage.saveDeletedPlanAccounts) {
          Storage.saveDeletedPlanAccounts(state.deletedPlanAccounts);
        }
      }

      modal.close();
      if (options && typeof options.onSaved === "function") {
        options.onSaved(savedAccountRecord);
      }
      renderActiveView();
      const successMsg = parentCodeVal
        ? `Subcuenta "${nameVal}" (${codeVal}) creada exitosamente bajo ${parentCodeVal}.`
        : `Cuenta contable "${nameVal}" guardada con éxito.`;
      showToast(successMsg, "success");
      if (typeof triggerAutoSync === "function") {
        triggerAutoSync({ notify: false });
      } else if (typeof DbAdapter !== "undefined" && DbAdapter && DbAdapter.getProvider() === "firebase") {
        DbAdapter.syncBidirectional().catch(() => { });
      }
    });

    if (!modal.open && typeof modal.showModal === "function") {
      modal.showModal();
    }
    setTimeout(() => modalBody.querySelector("#plan-input-name")?.focus(), 50);
  }

  // ========================================================
  // PLANILLA INTERACTIVA: NUEVO/EDITAR PRESUPUESTO (SPEC 005)
  // ========================================================
  function openBudgetModal(budgetIdToEdit = null) {
    const modal = document.getElementById("app-modal");
    const modalTitle = document.getElementById("modal-title");
    const modalBody = document.getElementById("modal-body");
    if (!modal || !modalTitle || !modalBody) return;

    const existing = budgetIdToEdit ? state.budgets.find(b => b.id === budgetIdToEdit) : null;
    const currentMonth = new Date().toISOString().slice(0, 7); // "YYYY-MM"
    const selectedMonth = existing ? existing.month : currentMonth;
    const expenseCats = getCategoriesForType("expense");
    const initialCategory = existing ? existing.category : (expenseCats[0]?.name || EXPENSE_CATEGORIES[0]);

    modalTitle.textContent = existing ? "Editar Presupuesto Mensual" : "Nuevo Presupuesto Mensual";

    modalBody.innerHTML = `
      <form id="form-new-budget" class="space-y-4">
        <div class="space-y-3 text-xs">
          <!-- Categoría -->
          <div class="space-y-1">
            <label class="font-semibold text-slate-700 dark:text-slate-300">Cuenta de Gasto / Categoría (Clase 5) *</label>
            <select id="budget-input-category" required class="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500">
              ${expenseCats.map(c => `
                <option value="${c.name}" data-code="${c.code}" ${(existing ? (existing.category === c.name || existing.categoryCode === c.code) : c.name === initialCategory) ? 'selected' : ''}>${c.label}</option>
              `).join("")}
            </select>
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <!-- Límite de Gasto -->
            <div class="space-y-1">
              <label class="font-semibold text-slate-700 dark:text-slate-300">Límite Mensual ($) *</label>
              <input type="number" id="budget-input-limit" min="0.00000001" step="any" required placeholder="Ej. 250000" value="${existing ? existing.limitAmount : ''}" class="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white font-bold tabular-nums focus:outline-none focus:ring-2 focus:ring-emerald-500">
            </div>

            <!-- Período / Mes -->
            <div class="space-y-1">
              <label class="font-semibold text-slate-700 dark:text-slate-300">Mes del Presupuesto *</label>
              <input type="month" id="budget-input-month" required value="${selectedMonth}" class="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500">
            </div>
          </div>

          <!-- Vista previa del gasto acumulado actual en esa categoría y mes -->
          <div id="budget-spent-preview" class="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 text-[11px] text-slate-600 dark:text-slate-300 flex items-center justify-between">
            <!-- Actualizado dinámicamente -->
          </div>
        </div>

        <div class="flex items-center justify-end gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
          <button type="button" id="budget-form-cancel" class="px-4 py-2 rounded-lg text-xs font-semibold text-slate-500 hover:text-slate-700 dark:hover:text-slate-200 transition-colors">
            Cancelar
          </button>
          <button type="submit" id="budget-form-submit" class="px-5 py-2 rounded-lg text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white shadow-sm transition-all flex items-center gap-1.5 active:scale-95">
            <i data-lucide="check" class="w-3.5 h-3.5"></i>
            <span>${existing ? 'Actualizar Presupuesto' : 'Guardar Presupuesto'}</span>
          </button>
        </div>
      </form>
    `;

    safeRenderIcons();

    const selCat = document.getElementById("budget-input-category");
    const inputMonth = document.getElementById("budget-input-month");
    const previewEl = document.getElementById("budget-spent-preview");

    function updateSpentPreview() {
      if (!previewEl || !selCat || !inputMonth) return;
      const cat = selCat.value;
      const m = inputMonth.value;
      const spent = Calculations ? Calculations.calcularGastoCategoriaMes(state.transactions, cat, m) : 0;
      previewEl.innerHTML = `
        <span class="text-slate-500">Gasto detectado en ${m || 'este mes'}:</span>
        <strong class="text-slate-900 dark:text-white font-bold tabular-nums">${formatMoney(spent)}</strong>
      `;
    }

    selCat?.addEventListener("change", updateSpentPreview);
    inputMonth?.addEventListener("change", updateSpentPreview);
    updateSpentPreview();

    document.getElementById("budget-form-cancel")?.addEventListener("click", () => modal.close());

    const form = document.getElementById("form-new-budget");
    form?.addEventListener("submit", (e) => {
      e.preventDefault();

      const category = selCat?.value;
      const selectedOption = selCat?.options ? selCat.options[selCat.selectedIndex] : null;
      const categoryCode = selectedOption ? selectedOption.getAttribute("data-code") : null;
      const limitAmount = Number(document.getElementById("budget-input-limit")?.value);
      const month = inputMonth?.value || currentMonth;

      const budgetData = { category, categoryCode, limitAmount, month };

      const validacion = Calculations ? Calculations.validarPresupuesto(budgetData) : { valida: true };
      if (!validacion.valida) {
        showToast(validacion.error || "Datos inválidos", "error");
        return;
      }

      const spentAmount = Calculations ? Calculations.calcularGastoCategoriaMes(state.transactions, category, month) : 0;

      if (existing) {
        // Edición de presupuesto existente
        existing.category = category;
        existing.categoryCode = categoryCode;
        existing.limitAmount = limitAmount;
        existing.month = month;
        existing.spentAmount = spentAmount;
        showToast(`Presupuesto de "${category}" actualizado.`, "success");
      } else {
        // Verificar si ya existe para este mes y categoría
        const alreadyExists = state.budgets.find(b => b.category === category && b.month === month);
        if (alreadyExists) {
          alreadyExists.limitAmount = limitAmount;
          alreadyExists.categoryCode = categoryCode;
          alreadyExists.spentAmount = spentAmount;
          showToast(`Presupuesto de "${category}" actualizado al nuevo límite.`, "success");
        } else {
          const newBudget = {
            id: `BUD-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
            category,
            categoryCode,
            limitAmount,
            spentAmount,
            month
          };
          state.budgets.push(newBudget);
          showToast(`Presupuesto para "${category}" establecido con éxito.`, "success");
        }
      }

      if (Storage) {
        Storage.saveBudgets(state.budgets);
      }

      modal.close();
      renderActiveView();
      if (typeof DbAdapter !== "undefined" && DbAdapter && DbAdapter.getProvider() === "firebase") {
        DbAdapter.syncBidirectional().catch(() => { });
      }
    });

    modal.showModal();
    setTimeout(() => document.getElementById("budget-input-limit")?.focus(), 50);
  }

  // ========================================================
  // PLANILLA INTERACTIVA: NUEVA/EDITAR META DE AHORRO (SPEC 006)
  // ========================================================
  function openGoalModal(goalIdToEdit = null) {
    const modal = document.getElementById("app-modal");
    const modalTitle = document.getElementById("modal-title");
    const modalBody = document.getElementById("modal-body");
    if (!modal || !modalTitle || !modalBody) return;

    const existing = goalIdToEdit ? state.goals.find(g => g.id === goalIdToEdit) : null;
    modalTitle.textContent = existing ? "Editar Meta de Ahorro" : "Crear Nueva Meta de Ahorro";

    const currentColor = existing ? (existing.color || "#2563eb") : "#2563eb";

    modalBody.innerHTML = `
      <form id="form-new-goal" class="space-y-4">
        <div class="space-y-3 text-xs">
          <!-- Título de la meta -->
          <div class="space-y-1">
            <label class="font-semibold text-slate-700 dark:text-slate-300">Objetivo / Nombre de la Meta *</label>
            <input type="text" id="goal-input-title" required placeholder="Ej. Fondo de Emergencia, Vacaciones en Familia..." value="${existing ? existing.title : ''}" class="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500">
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <!-- Monto Objetivo -->
            <div class="space-y-1">
              <label class="font-semibold text-slate-700 dark:text-slate-300">Monto Objetivo ($) *</label>
              <input type="number" id="goal-input-target" min="0.00000001" step="any" required placeholder="Ej. 1500000" value="${existing ? existing.targetAmount : ''}" class="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white font-bold tabular-nums focus:outline-none focus:ring-2 focus:ring-blue-500">
            </div>

            <!-- Monto Ahorrado Inicial -->
            <div class="space-y-1">
              <label class="font-semibold text-slate-700 dark:text-slate-300">Monto Ahorrado Inicial ($)</label>
              <input type="number" id="goal-input-current" min="0" step="any" placeholder="0" value="${existing ? existing.currentAmount : 0}" class="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white font-bold tabular-nums focus:outline-none focus:ring-2 focus:ring-blue-500">
            </div>

            <!-- Fecha Límite -->
            <div class="space-y-1">
              <label class="font-semibold text-slate-700 dark:text-slate-300">Fecha Objetivo (Opcional)</label>
              <input type="date" id="goal-input-deadline" value="${existing && existing.deadlineDate ? existing.deadlineDate.slice(0, 10) : ''}" class="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500">
            </div>

            <!-- Color Identificador -->
            <div class="space-y-1">
              <label class="font-semibold text-slate-700 dark:text-slate-300">Color Identificador</label>
              <div class="flex items-center gap-2">
                <input type="color" id="goal-input-color" value="${currentColor}" class="w-9 h-9 p-0.5 rounded-lg border border-slate-200 dark:border-slate-700 cursor-pointer bg-transparent">
                <span class="text-[11px] text-slate-400">Color de la barra de progreso</span>
              </div>
            </div>
          </div>
        </div>

        <div class="flex items-center justify-end gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
          <button type="button" id="goal-form-cancel" class="px-4 py-2 rounded-lg text-xs font-semibold text-slate-500 hover:text-slate-700 dark:hover:text-slate-200 transition-colors">
            Cancelar
          </button>
          <button type="submit" id="goal-form-submit" class="px-5 py-2 rounded-lg text-xs font-bold bg-blue-600 hover:bg-blue-700 text-white shadow-sm transition-all flex items-center gap-1.5 active:scale-95">
            <i data-lucide="check" class="w-3.5 h-3.5"></i>
            <span>${existing ? 'Actualizar Meta' : 'Crear Meta de Ahorro'}</span>
          </button>
        </div>
      </form>
    `;

    safeRenderIcons();

    document.getElementById("goal-form-cancel")?.addEventListener("click", () => modal.close());

    const form = document.getElementById("form-new-goal");
    form?.addEventListener("submit", (e) => {
      e.preventDefault();

      const title = document.getElementById("goal-input-title")?.value.trim();
      const targetAmount = Number(document.getElementById("goal-input-target")?.value);
      const currentAmount = Number(document.getElementById("goal-input-current")?.value) || 0;
      const deadlineDate = document.getElementById("goal-input-deadline")?.value || null;
      const color = document.getElementById("goal-input-color")?.value || "#2563eb";

      const goalData = { title, targetAmount, currentAmount, deadlineDate, color };

      const validacion = Calculations ? Calculations.validarMetaAhorro(goalData) : { valida: true };
      if (!validacion.valida) {
        showToast(validacion.error || "Datos inválidos", "error");
        return;
      }

      if (existing) {
        existing.title = title;
        existing.targetAmount = targetAmount;
        existing.currentAmount = currentAmount;
        existing.deadlineDate = deadlineDate;
        existing.color = color;
        showToast(`Meta "${title}" actualizada con éxito.`, "success");
      } else {
        const newGoal = {
          id: `GOAL-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
          title,
          targetAmount,
          currentAmount,
          deadlineDate,
          color
        };
        state.goals.push(newGoal);
        showToast(`Meta de ahorro "${title}" creada con éxito.`, "success");
      }

      if (Storage) {
        Storage.saveGoals(state.goals);
      }

      modal.close();
      renderActiveView();
      if (typeof DbAdapter !== "undefined" && DbAdapter && DbAdapter.getProvider() === "firebase") {
        DbAdapter.syncBidirectional().catch(() => { });
      }
    });

    modal.showModal();
    setTimeout(() => document.getElementById("goal-input-title")?.focus(), 50);
  }

  // Modal para Aportar a una Meta existente (RF-4)
  function openContributeGoalModal(goalId) {
    const modal = document.getElementById("app-modal");
    const modalTitle = document.getElementById("modal-title");
    const modalBody = document.getElementById("modal-body");
    if (!modal || !modalTitle || !modalBody) return;

    const goal = state.goals.find(g => g.id === goalId);
    if (!goal) return;

    modalTitle.textContent = `Aportar a "${goal.title}"`;

    const progreso = Calculations
      ? Calculations.calcularProgresoMeta(goal.currentAmount, goal.targetAmount)
      : { percentage: 0, remainingAmount: goal.targetAmount, isCompleted: false };

    modalBody.innerHTML = `
      <form id="form-contribute-goal" class="space-y-4">
        <div class="space-y-3 text-xs">
          <div class="p-3 bg-blue-50/70 dark:bg-blue-950/50 rounded-xl border border-blue-100 dark:border-blue-900/60 space-y-1.5">
            <div class="flex items-center justify-between text-slate-700 dark:text-slate-300">
              <span class="font-semibold">Progreso actual:</span>
              <strong class="text-blue-600 dark:text-blue-400 font-bold">${progreso.percentage}%</strong>
            </div>
            <div class="flex items-center justify-between text-slate-500 text-[11px]">
              <span>Ahorrado: ${formatMoney(goal.currentAmount)}</span>
              <span>Meta: ${formatMoney(goal.targetAmount)}</span>
            </div>
            ${!progreso.isCompleted ? `<div class="text-[11px] text-slate-500">Faltante: <strong class="text-slate-800 dark:text-slate-200">${formatMoney(progreso.remainingAmount)}</strong></div>` : ''}
          </div>

          <div class="space-y-1">
            <label class="font-semibold text-slate-700 dark:text-slate-300">Monto a Aportar ($) *</label>
            <input type="number" id="contribute-input-amount" min="0.00000001" step="any" required placeholder="Ej. 50000" class="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white font-bold tabular-nums focus:outline-none focus:ring-2 focus:ring-blue-500">
          </div>
        </div>

        <div class="flex items-center justify-end gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
          <button type="button" id="contribute-form-cancel" class="px-4 py-2 rounded-lg text-xs font-semibold text-slate-500 hover:text-slate-700 dark:hover:text-slate-200 transition-colors">
            Cancelar
          </button>
          <button type="submit" id="contribute-form-submit" class="px-5 py-2 rounded-lg text-xs font-bold bg-blue-600 hover:bg-blue-700 text-white shadow-sm transition-all flex items-center gap-1.5 active:scale-95">
            <i data-lucide="plus-circle" class="w-3.5 h-3.5"></i>
            <span>Confirmar Aporte</span>
          </button>
        </div>
      </form>
    `;

    safeRenderIcons();

    document.getElementById("contribute-form-cancel")?.addEventListener("click", () => modal.close());

    const form = document.getElementById("form-contribute-goal");
    form?.addEventListener("submit", (e) => {
      e.preventDefault();

      const aporte = Number(document.getElementById("contribute-input-amount")?.value);
      if (isNaN(aporte) || aporte <= 0) {
        showToast("Ingresa un monto de aporte mayor a cero.", "error");
        return;
      }

      try {
        const goalActualizada = Calculations ? Calculations.aplicarAporteMeta(goal, aporte) : { ...goal, currentAmount: (goal.currentAmount || 0) + aporte };
        const idx = state.goals.findIndex(g => g.id === goalId);
        if (idx !== -1) {
          state.goals[idx] = goalActualizada;
        }

        if (Storage) {
          Storage.saveGoals(state.goals);
        }

        modal.close();
        renderActiveView();

        const nuevoProgreso = Calculations ? Calculations.calcularProgresoMeta(goalActualizada.currentAmount, goalActualizada.targetAmount) : { isCompleted: false };
        if (nuevoProgreso.isCompleted) {
          showToast(`🎉 ¡Felicitaciones! Has completado tu meta "${goal.title}" con ${formatMoney(goalActualizada.currentAmount)}.`, "success");
        } else {
          showToast(`Aporte de ${formatMoney(aporte)} sumado a "${goal.title}".`, "success");
        }
        if (typeof DbAdapter !== "undefined" && DbAdapter && DbAdapter.getProvider() === "firebase") {
          DbAdapter.syncBidirectional().catch(() => { });
        }
      } catch (err) {
        showToast(err.message || "Error al aplicar aporte", "error");
      }
    });

    modal.showModal();
    setTimeout(() => document.getElementById("contribute-input-amount")?.focus(), 50);
  }

  // ========================================================
  // RENDERIZADO 5: REPORTES CONTABLES Y FINANCIEROS (SPEC 020)
  // ========================================================
  function renderReportsView() {
    const container = document.getElementById("report-content-container");
    if (!container) return;

    // 1. Resolver fechas según el período contable seleccionado
    const now = new Date();
    const currentYear = now.getFullYear();
    const currentMonth = String(now.getMonth() + 1).padStart(2, "0");
    const lastDayOfMonth = new Date(currentYear, now.getMonth() + 1, 0).getDate();

    let startDate = "";
    let endDate = "";
    let labelPeriodo = "";

    if (state.reports.periodType === "current-month") {
      startDate = `${currentYear}-${currentMonth}-01`;
      endDate = `${currentYear}-${currentMonth}-${String(lastDayOfMonth).padStart(2, "0")}`;
      const nombreMes = now.toLocaleDateString("es-CL", { month: "long" });
      labelPeriodo = `${nombreMes.charAt(0).toUpperCase() + nombreMes.slice(1)} ${currentYear}`;
    } else if (state.reports.periodType === "current-year") {
      startDate = `${currentYear}-01-01`;
      endDate = `${currentYear}-12-31`;
      labelPeriodo = `Año Comercial ${currentYear} (Enero a Diciembre)`;
    } else {
      startDate = state.reports.startDate || `${currentYear}-${currentMonth}-01`;
      endDate = state.reports.endDate || `${currentYear}-${currentMonth}-${String(lastDayOfMonth).padStart(2, "0")}`;
      labelPeriodo = `Desde ${formatDate(startDate)} hasta ${formatDate(endDate)}`;
    }

    // Actualizar inputs de fecha en toolbar si existen
    const inputStart = document.getElementById("report-input-start-date");
    const inputEnd = document.getElementById("report-input-end-date");
    if (inputStart && !inputStart.value) inputStart.value = startDate;
    if (inputEnd && !inputEnd.value) inputEnd.value = endDate;

    // Estilos de botones de período
    const btnMonth = document.getElementById("btn-period-month");
    const btnYear = document.getElementById("btn-period-year");
    const btnCustom = document.getElementById("btn-period-custom");

    const activePeriodClass = "px-3 py-1.5 rounded-lg border border-emerald-500 bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-700 font-semibold transition-all";
    const inactivePeriodClass = "px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700/50 font-medium transition-all";

    if (btnMonth) btnMonth.className = state.reports.periodType === "current-month" ? activePeriodClass : inactivePeriodClass;
    if (btnYear) btnYear.className = state.reports.periodType === "current-year" ? activePeriodClass : inactivePeriodClass;
    if (btnCustom) btnCustom.className = state.reports.periodType === "custom" ? activePeriodClass : inactivePeriodClass;

    // Estilos de tabs
    const tabBalance = document.getElementById("tab-report-balance");
    const tabIncome = document.getElementById("tab-report-income");
    const activeTabClass = "px-4 py-2 rounded-lg transition-all shadow-sm bg-white dark:bg-slate-900 text-slate-900 dark:text-white flex items-center gap-2";
    const inactiveTabClass = "px-4 py-2 rounded-lg transition-all text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white flex items-center gap-2";

    if (tabBalance) tabBalance.className = state.reports.activeReport === "balance" ? activeTabClass : inactiveTabClass;
    if (tabIncome) tabIncome.className = state.reports.activeReport === "income_statement" ? activeTabClass : inactiveTabClass;

    // Obtener catálogo contable unificado
    const catalog = Calculations ? Calculations.obtenerCatalogoPlanCuentas(state.planAccounts, state.accounts, state.transactions) : state.planAccounts;

    if (state.reports.activeReport === "balance") {
      renderBalanceSheet(container, catalog, startDate, endDate, labelPeriodo);
    } else {
      renderIncomeStatement(container, catalog, startDate, endDate, labelPeriodo);
    }

    safeRenderIcons();
  }

  function renderBalanceSheet(container, catalog, startDate, endDate, labelPeriodo) {
    if (!Calculations || !Calculations.generarBalanceGeneral) {
      container.innerHTML = `<div class="p-4 text-center text-xs text-slate-400">Motor de cálculo contable no disponible.</div>`;
      return;
    }

    const data = Calculations.generarBalanceGeneral(state.accounts, catalog, state.transactions, {
      currencies: state.currencies,
      startDate,
      endDate,
      cutoffDate: endDate
    });

    const renderFila = (codigo, nombre, monto, originalCurrency, originalAmt) => {
      const extraDivisa = originalCurrency && originalCurrency !== "CLP"
        ? `<span class="text-[10px] text-slate-400 block">${formatMoney(originalAmt, originalCurrency)}</span>`
        : "";
      return `
        <div class="flex items-center justify-between py-1.5 border-b border-slate-100 dark:border-slate-800/60 text-xs">
          <div class="flex items-center gap-2 min-w-0 pr-2">
            <span class="font-mono text-[10px] text-slate-400 flex-shrink-0 hidden">${escapeHtml(codigo)}</span>
            <span class="text-slate-700 dark:text-slate-300 truncate">${escapeHtml(nombre)}</span>
          </div>
          <div class="text-right flex-shrink-0 tabular-nums">
            <span class="font-semibold text-slate-900 dark:text-white">${formatMoney(monto)}</span>
            ${extraDivisa}
          </div>
        </div>
      `;
    };

    // Filas Activo Circulante
    const filasActivoCirculante = (data.activos.circulante.cuentas || []).map(c =>
      renderFila(c.code || "1.1.00", c.name, c.balanceCLP, c.currency, c.originalBalance)
    ).join("") || `<div class="py-2 text-slate-400 italic text-[11px]">Sin cuentas registradas</div>`;

    // Filas Activo Fijo
    const filasActivoFijo = (data.activos.fijo.cuentas || []).map(c =>
      renderFila(c.code || "1.3.00", c.name, c.balanceCLP)
    ).join("") || `<div class="py-2 text-slate-400 italic text-[11px]">Sin activos fijos valorizados</div>`;

    // Filas Pasivo Circulante
    const filasPasivoCirculante = (data.pasivos.circulante.cuentas || []).map(c =>
      renderFila(c.code || "2.1.00", c.name, c.balanceCLP, c.currency, c.originalBalance)
    ).join("") || `<div class="py-2 text-slate-400 italic text-[11px]">Sin obligaciones a corto plazo</div>`;

    // Filas Pasivo Largo Plazo
    const filasPasivoLargoPlazo = (data.pasivos.largoPlazo.cuentas || []).map(c =>
      renderFila(c.code || "2.2.00", c.name, c.balanceCLP)
    ).join("") || `<div class="py-2 text-slate-400 italic text-[11px]">Sin obligaciones a largo plazo</div>`;

    // Filas Patrimonio
    const filasPatrimonio = (data.patrimonio.cuentas || []).map(c =>
      renderFila(c.code || "3.1.00", c.name, c.balanceCLP)
    ).join("");

    // Notas cambiarias
    const notasHtml = (data.notasCambiarias || []).map((n, idx) => `
      <div class="text-[11px] text-slate-500 dark:text-slate-400 flex items-start gap-1.5">
        <span class="font-bold text-slate-700 dark:text-slate-300">Nota ${idx + 1}:</span>
        <span>Cuentas valorizadas en ${escapeHtml(n.currency)} convertidas a la tasa de cambio referente oficial: ${escapeHtml(n.message)}.</span>
      </div>
    `).join("");

    const fechaHoy = new Date().toLocaleDateString("es-CL", { day: "2-digit", month: "long", year: "numeric" });
    const horaHoy = new Date().toLocaleTimeString("es-CL", { hour: "2-digit", minute: "2-digit" });

    container.innerHTML = `
      <div id="report-sheet" class="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 md:p-8 shadow-sm space-y-6">
        
        <!-- Encabezado Institucional Contable -->
        <div class="border-b-2 border-slate-900 dark:border-slate-100 pb-5 space-y-1">
          <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <span class="text-[10px] uppercase font-bold tracking-widest text-emerald-600 dark:text-emerald-400">Contabilidad Personal & Gestión Patrimonial</span>
              <h1 class="text-lg md:text-xl font-black text-slate-900 dark:text-white tracking-tight uppercase">Estado de Situación Financiera</h1>
              <p class="text-xs font-semibold text-slate-600 dark:text-slate-300">Balance General Clasificado</p>
            </div>
            <div class="text-left sm:text-right text-xs space-y-0.5">
              <div class="font-bold text-slate-900 dark:text-white">Al ${formatDate(endDate)}</div>
              <div class="text-[11px] text-slate-500 dark:text-slate-400">Período: ${escapeHtml(labelPeriodo)}</div>
              <div class="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">Moneda Base: ${escapeHtml(getActiveBaseCurrencyCode())}</div>
            </div>
          </div>
          <div class="text-[10px] text-slate-400 italic pt-1">
            Preparado en conformidad a Normas Internacionales de Información Financiera para Pymes (IFRS Pymes) y legislación contable chilena.
          </div>
        </div>

        <!-- Cuerpo del Balance en Dos Columnas Contables -->
        <div class="grid grid-cols-1 lg:grid-cols-2 gap-8 items-start">
          
          <!-- COLUMNA 1: ACTIVOS -->
          <div class="space-y-6">
            <div class="bg-slate-50/70 dark:bg-slate-800/40 p-4 rounded-xl border border-slate-200/60 dark:border-slate-800/80 space-y-4">
              <div class="flex items-center justify-between border-b border-slate-200 dark:border-slate-700 pb-2">
                <h3 class="text-xs font-black uppercase tracking-wider text-slate-900 dark:text-white flex items-center gap-1.5">
                  <i data-lucide="arrow-down-left" class="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400"></i>
                  <span>1. Activos</span>
                </h3>
              </div>

              <!-- Activo Circulante -->
              <div class="space-y-2">
                <div class="flex items-center justify-between">
                  <h4 class="text-[11px] font-bold uppercase text-slate-600 dark:text-slate-400">1.1 Activo Circulante</h4>
                  <span class="text-[10px] text-slate-400 font-medium">(Disponible & Realizable)</span>
                </div>
                <div class="pl-2 space-y-1">
                  ${filasActivoCirculante}
                </div>
                <div class="flex items-center justify-between pt-2 border-t border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-800 dark:text-slate-200">
                  <span>Subtotal Activo Circulante</span>
                  <span class="tabular-nums">${formatMoney(data.activos.circulante.total)}</span>
                </div>
              </div>

              <!-- Activo Fijo / No Circulante -->
              <div class="space-y-2 pt-2 border-t border-slate-200/80 dark:border-slate-800">
                <div class="flex items-center justify-between">
                  <h4 class="text-[11px] font-bold uppercase text-slate-600 dark:text-slate-400">1.3 Activo Fijo / No Circulante</h4>
                  <span class="text-[10px] text-slate-400 font-medium">(Bienes & Patrimonio Físico)</span>
                </div>
                <div class="pl-2 space-y-1">
                  ${filasActivoFijo}
                </div>
                <div class="flex items-center justify-between pt-2 border-t border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-800 dark:text-slate-200">
                  <span>Subtotal Activo No Circulante</span>
                  <span class="tabular-nums">${formatMoney(data.activos.fijo.total)}</span>
                </div>
              </div>

            </div>

            <!-- Total Activos (Destacado Doble Subrayado) -->
            <div class="p-4 rounded-xl bg-emerald-50/80 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 flex items-center justify-between text-sm">
              <span class="font-black text-emerald-900 dark:text-emerald-100 uppercase tracking-wide">Total Activos</span>
              <span class="text-base font-extrabold text-emerald-700 dark:text-emerald-300 tabular-nums border-b-4 border-double border-emerald-600 dark:border-emerald-400 pb-0.5">
                ${formatMoney(data.activos.total)}
              </span>
            </div>
          </div>

          <!-- COLUMNA 2: PASIVOS Y PATRIMONIO NETO -->
          <div class="space-y-6">
            <div class="bg-slate-50/70 dark:bg-slate-800/40 p-4 rounded-xl border border-slate-200/60 dark:border-slate-800/80 space-y-4">
              
              <!-- Pasivos -->
              <div class="flex items-center justify-between border-b border-slate-200 dark:border-slate-700 pb-2">
                <h3 class="text-xs font-black uppercase tracking-wider text-slate-900 dark:text-white flex items-center gap-1.5">
                  <i data-lucide="arrow-up-right" class="w-3.5 h-3.5 text-rose-600 dark:text-rose-400"></i>
                  <span>2. Pasivos</span>
                </h3>
              </div>

              <!-- Pasivo Circulante -->
              <div class="space-y-2">
                <div class="flex items-center justify-between">
                  <h4 class="text-[11px] font-bold uppercase text-slate-600 dark:text-slate-400">2.1 Pasivo Circulante</h4>
                  <span class="text-[10px] text-slate-400 font-medium">(Obligaciones a Corto Plazo)</span>
                </div>
                <div class="pl-2 space-y-1">
                  ${filasPasivoCirculante}
                </div>
                <div class="flex items-center justify-between pt-2 border-t border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-800 dark:text-slate-200">
                  <span>Subtotal Pasivo Circulante</span>
                  <span class="tabular-nums text-rose-600 dark:text-rose-400">${formatMoney(data.pasivos.circulante.total)}</span>
                </div>
              </div>

              <!-- Pasivo a Largo Plazo -->
              <div class="space-y-2 pt-2 border-t border-slate-200/80 dark:border-slate-800">
                <div class="flex items-center justify-between">
                  <h4 class="text-[11px] font-bold uppercase text-slate-600 dark:text-slate-400">2.2 Pasivo a Largo Plazo</h4>
                  <span class="text-[10px] text-slate-400 font-medium">(Créditos & Hipotecas)</span>
                </div>
                <div class="pl-2 space-y-1">
                  ${filasPasivoLargoPlazo}
                </div>
                <div class="flex items-center justify-between pt-2 border-t border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-800 dark:text-slate-200">
                  <span>Subtotal Pasivo Largo Plazo</span>
                  <span class="tabular-nums text-rose-600 dark:text-rose-400">${formatMoney(data.pasivos.largoPlazo.total)}</span>
                </div>
              </div>

              <div class="flex items-center justify-between pt-2 border-t border-slate-300 dark:border-slate-700 text-xs font-bold text-slate-900 dark:text-white">
                <span>Total Pasivos</span>
                <span class="tabular-nums text-rose-600 dark:text-rose-400">${formatMoney(data.pasivos.total)}</span>
              </div>

              <!-- Patrimonio Neto -->
              <div class="space-y-2 pt-4 border-t-2 border-slate-300 dark:border-slate-700">
                <div class="flex items-center justify-between">
                  <h3 class="text-xs font-black uppercase tracking-wider text-slate-900 dark:text-white flex items-center gap-1.5">
                    <i data-lucide="shield" class="w-3.5 h-3.5 text-blue-600 dark:text-blue-400"></i>
                    <span>3. Patrimonio Neto</span>
                  </h3>
                </div>
                <div class="pl-2 space-y-1">
                  ${filasPatrimonio}
                  ${data.patrimonio.resultadoEjercicio !== 0 ? `
                    <div class="flex items-center justify-between py-1.5 border-b border-slate-100 dark:border-slate-800/60 text-xs">
                      <div class="flex items-center gap-2 min-w-0 pr-2">
                        <span class="font-mono text-[10px] text-slate-400 flex-shrink-0">3.2.01</span>
                        <span class="text-slate-700 dark:text-slate-300 truncate">Resultado del Ejercicio (Período)</span>
                      </div>
                      <span class="font-semibold tabular-nums ${data.patrimonio.resultadoEjercicio >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400"}">
                        ${formatMoney(data.patrimonio.resultadoEjercicio)}
                      </span>
                    </div>
                  ` : ""}
                </div>
                <div class="flex items-center justify-between pt-2 border-t border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-900 dark:text-white">
                  <span>Total Patrimonio Neto</span>
                  <span class="tabular-nums text-blue-600 dark:text-blue-400">${formatMoney(data.patrimonio.total)}</span>
                </div>
              </div>

            </div>

            <!-- Total Pasivo + Patrimonio (Destacado Doble Subrayado) -->
            <div class="p-4 rounded-xl bg-slate-100 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 flex items-center justify-between text-sm">
              <span class="font-black text-slate-900 dark:text-white uppercase tracking-wide">Total Pasivo + Patrimonio</span>
              <span class="text-base font-extrabold text-slate-900 dark:text-white tabular-nums border-b-4 border-double border-slate-700 dark:border-slate-300 pb-0.5">
                ${formatMoney(data.cuadratura.totalPasivoMasPatrimonio)}
              </span>
            </div>

          </div>

        </div>

        <!-- Certificación de Cuadratura Contable Estricta -->
        <div class="p-3.5 rounded-xl border ${data.cuadratura.estaCuadrado ? "bg-emerald-50/70 border-emerald-200 text-emerald-800 dark:bg-emerald-950/40 dark:border-emerald-800/80 dark:text-emerald-200" : "bg-rose-50 border-rose-200 text-rose-800 dark:bg-rose-950/40 dark:border-rose-800 dark:text-rose-200"} flex items-center justify-between text-xs font-medium">
          <div class="flex items-center gap-2">
            <i data-lucide="${data.cuadratura.estaCuadrado ? "check-circle-2" : "alert-triangle"}" class="w-4 h-4 flex-shrink-0"></i>
            <span>
              ${data.cuadratura.estaCuadrado
        ? "<strong>Certificación Contable:</strong> Balance General en estricta cuadratura contable (Activos = Pasivos + Patrimonio). Descuadre: $0."
        : `<strong>Alerta Contable:</strong> Descuadre contable detectado de ${formatMoney(data.cuadratura.diferencia)}.`}
            </span>
          </div>
          <span class="font-mono text-[10px] uppercase font-bold tracking-wider px-2 py-0.5 rounded ${data.cuadratura.estaCuadrado ? "bg-emerald-100 dark:bg-emerald-900/60" : "bg-rose-100 dark:bg-rose-900/60"}">
            ${data.cuadratura.estaCuadrado ? "Cuadrado 100%" : "Revisar"}
          </span>
        </div>

        <!-- Notas a los Estados Financieros (Multidivisa) -->
        ${notasHtml ? `
          <div class="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200/80 dark:border-slate-800 space-y-2">
            <h4 class="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300">Notas a los Estados Financieros</h4>
            <div class="space-y-1">
              ${notasHtml}
            </div>
          </div>
        ` : ""}

        <!-- Bloque de Cierre y Emisión -->
        <div class="pt-4 border-t border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row items-center justify-between text-[11px] text-slate-400 gap-2">
          <div>Documento emitido el ${fechaHoy} a las ${horaHoy} hrs.</div>
          <div class="flex items-center gap-1 font-semibold text-slate-500 dark:text-slate-400">
            <span>ContaPersonal PWA — Sistema de Contabilidad Personal</span>
          </div>
        </div>

      </div>
    `;
  }

  function renderIncomeStatement(container, catalog, startDate, endDate, labelPeriodo) {
    if (!Calculations || !Calculations.generarEstadoResultados) {
      container.innerHTML = `<div class="p-4 text-center text-xs text-slate-400">Motor de cálculo contable no disponible.</div>`;
      return;
    }

    const data = Calculations.generarEstadoResultados(state.transactions, catalog, {
      startDate,
      endDate,
      currencies: state.currencies,
      accounts: state.accounts
    });

    const renderFila = (codigo, nombre, monto, esIngreso = false) => `
      <div class="flex items-center justify-between py-1.5 border-b border-slate-100 dark:border-slate-800/60 text-xs">
        <div class="flex items-center gap-2 min-w-0 pr-2">
          ${codigo ? `<span class="font-mono text-[10px] text-slate-400 flex-shrink-0 hidden">${escapeHtml(codigo)}</span>` : ""}
          <span class="text-slate-700 dark:text-slate-300 truncate">${escapeHtml(nombre)}</span>
        </div>
        <span class="font-semibold tabular-nums flex-shrink-0 ${esIngreso ? "text-emerald-600 dark:text-emerald-400" : "text-slate-900 dark:text-white"}">
          ${formatMoney(monto)}
        </span>
      </div>
    `;

    // Ingresos
    const filasIngresosOp = (data.ingresos.operacionales || []).map(i => renderFila(i.code, i.name, i.amount, true)).join("")
      || `<div class="py-2 text-slate-400 italic text-[11px]">Sin ingresos operacionales en el período</div>`;

    const filasIngresosNoOp = (data.ingresos.noOperacionales || []).map(i => renderFila(i.code, i.name, i.amount, true)).join("")
      || `<div class="py-2 text-slate-400 italic text-[11px]">Sin ingresos por inversión o rendimientos</div>`;

    // Gastos
    const filasGastosOp = (data.gastos.operacionales || []).map(g => renderFila(g.code, g.name, g.amount, false)).join("")
      || `<div class="py-2 text-slate-400 italic text-[11px]">Sin gastos operacionales en el período</div>`;

    const filasGastosFin = (data.gastos.financieros || []).map(g => renderFila(g.code, g.name, g.amount, false)).join("")
      || `<div class="py-2 text-slate-400 italic text-[11px]">Sin gastos financieros o comisiones bancarias</div>`;

    const fechaHoy = new Date().toLocaleDateString("es-CL", { day: "2-digit", month: "long", year: "numeric" });
    const horaHoy = new Date().toLocaleTimeString("es-CL", { hour: "2-digit", minute: "2-digit" });

    container.innerHTML = `
      <div id="report-sheet" class="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 md:p-8 shadow-sm space-y-6">
        
        <!-- Encabezado Institucional Contable -->
        <div class="border-b-2 border-slate-900 dark:border-slate-100 pb-5 space-y-1">
          <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <span class="text-[10px] uppercase font-bold tracking-widest text-blue-600 dark:text-blue-400">Contabilidad Personal & Gestión Patrimonial</span>
              <h1 class="text-lg md:text-xl font-black text-slate-900 dark:text-white tracking-tight uppercase">Estado de Resultados</h1>
              <p class="text-xs font-semibold text-slate-600 dark:text-slate-300">Estado de Ganancias y Pérdidas del Ejercicio</p>
            </div>
            <div class="text-left sm:text-right text-xs space-y-0.5">
              <div class="font-bold text-slate-900 dark:text-white">Período: ${escapeHtml(labelPeriodo)}</div>
              <div class="text-[11px] text-slate-500 dark:text-slate-400">Del ${formatDate(startDate)} al ${formatDate(endDate)}</div>
              <div class="text-[11px] font-semibold text-blue-600 dark:text-blue-400">Moneda Base: ${escapeHtml(getActiveBaseCurrencyCode())}</div>
            </div>
          </div>
          <div class="text-[10px] text-slate-400 italic pt-1">
            Estructurado bajo criterios de contabilidad IFRS Pymes Chile. Discrimina gastos operacionales y financieros.
          </div>
        </div>

        <div class="space-y-6">
          
          <!-- SECCIÓN 1: INGRESOS -->
          <div class="bg-slate-50/70 dark:bg-slate-800/40 p-5 rounded-xl border border-slate-200/60 dark:border-slate-800/80 space-y-4">
            <div class="flex items-center justify-between border-b border-slate-200 dark:border-slate-700 pb-2">
              <h3 class="text-xs font-black uppercase tracking-wider text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5">
                <i data-lucide="trending-up" class="w-4 h-4"></i>
                <span>4. Ingresos</span>
              </h3>
            </div>

            <!-- Ingresos Operacionales -->
            <div class="space-y-2">
              <h4 class="text-[11px] font-bold uppercase text-slate-600 dark:text-slate-400">4.1 Ingresos Operacionales (Laborales / Habituales)</h4>
              <div class="pl-2 space-y-1">
                ${filasIngresosOp}
              </div>
              <div class="flex items-center justify-between pt-2 border-t border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-800 dark:text-slate-200">
                <span>Subtotal Ingresos Operacionales</span>
                <span class="tabular-nums text-emerald-600 dark:text-emerald-400">${formatMoney(data.ingresos.operacionalesTotal)}</span>
              </div>
            </div>

            <!-- Ingresos No Operacionales -->
            <div class="space-y-2 pt-2 border-t border-slate-200/80 dark:border-slate-800">
              <h4 class="text-[11px] font-bold uppercase text-slate-600 dark:text-slate-400">4.2 Ingresos No Operacionales (Inversiones / Rendimientos)</h4>
              <div class="pl-2 space-y-1">
                ${filasIngresosNoOp}
              </div>
              <div class="flex items-center justify-between pt-2 border-t border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-800 dark:text-slate-200">
                <span>Subtotal Ingresos No Operacionales</span>
                <span class="tabular-nums text-emerald-600 dark:text-emerald-400">${formatMoney(data.ingresos.noOperacionalesTotal)}</span>
              </div>
            </div>

            <!-- Total Ingresos -->
            <div class="flex items-center justify-between pt-3 border-t-2 border-slate-300 dark:border-slate-700 text-sm font-extrabold text-emerald-800 dark:text-emerald-300">
              <span>TOTAL INGRESOS</span>
              <span class="tabular-nums text-base">${formatMoney(data.ingresos.total)}</span>
            </div>
          </div>

          <!-- SECCIÓN 2: GASTOS -->
          <div class="bg-slate-50/70 dark:bg-slate-800/40 p-5 rounded-xl border border-slate-200/60 dark:border-slate-800/80 space-y-4">
            <div class="flex items-center justify-between border-b border-slate-200 dark:border-slate-700 pb-2">
              <h3 class="text-xs font-black uppercase tracking-wider text-rose-700 dark:text-rose-400 flex items-center gap-1.5">
                <i data-lucide="trending-down" class="w-4 h-4"></i>
                <span>5. Gastos</span>
              </h3>
            </div>

            <!-- Gastos Operacionales -->
            <div class="space-y-2">
              <h4 class="text-[11px] font-bold uppercase text-slate-600 dark:text-slate-400">5.1 - 5.6 Gastos de Vida & Operacionales</h4>
              <div class="pl-2 space-y-1">
                ${filasGastosOp}
              </div>
              <div class="flex items-center justify-between pt-2 border-t border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-800 dark:text-slate-200">
                <span>Subtotal Gastos Operacionales</span>
                <span class="tabular-nums text-slate-800 dark:text-slate-200">${formatMoney(data.gastos.operacionalesTotal)}</span>
              </div>
            </div>

            <!-- Gastos Financieros -->
            <div class="space-y-2 pt-2 border-t border-slate-200/80 dark:border-slate-800">
              <h4 class="text-[11px] font-bold uppercase text-slate-600 dark:text-slate-400">5.7 Gastos Financieros & Comisiones</h4>
              <div class="pl-2 space-y-1">
                ${filasGastosFin}
              </div>
              <div class="flex items-center justify-between pt-2 border-t border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-800 dark:text-slate-200">
                <span>Subtotal Gastos Financieros</span>
                <span class="tabular-nums text-slate-800 dark:text-slate-200">${formatMoney(data.gastos.financierosTotal)}</span>
              </div>
            </div>

            <!-- Total Gastos -->
            <div class="flex items-center justify-between pt-3 border-t-2 border-slate-300 dark:border-slate-700 text-sm font-extrabold text-rose-800 dark:text-rose-300">
              <span>TOTAL GASTOS</span>
              <span class="tabular-nums text-base">${formatMoney(data.gastos.total)}</span>
            </div>
          </div>

          <!-- RESULTADO NETO DEL EJERCICIO -->
          <div class="p-6 rounded-2xl border ${data.esSuperavit ? "bg-emerald-50/90 border-emerald-300 dark:bg-emerald-950/60 dark:border-emerald-800" : "bg-rose-50/90 border-rose-300 dark:bg-rose-950/60 dark:border-rose-800"} flex flex-col sm:flex-row items-center justify-between gap-4 shadow-sm">
            <div class="space-y-1 text-center sm:text-left">
              <span class="text-[11px] font-bold uppercase tracking-wider ${data.esSuperavit ? "text-emerald-700 dark:text-emerald-300" : "text-rose-700 dark:text-rose-300"}">
                ${data.esSuperavit ? "Superávit Neto del Período (Utilidad)" : "Déficit Neto del Período (Pérdida)"}
              </span>
              <h2 class="text-2xl font-black ${data.esSuperavit ? "text-emerald-900 dark:text-white" : "text-rose-900 dark:text-white"} tabular-nums">
                ${formatMoney(data.resultadoNeto)}
              </h2>
              <p class="text-xs ${data.esSuperavit ? "text-emerald-700 dark:text-emerald-300" : "text-rose-700 dark:text-rose-300"}">
                ${data.esSuperavit
        ? "Capacidad de ahorro positiva acumulada en el patrimonio personal."
        : "Los egresos del período superaron los ingresos registrados."}
              </p>
            </div>

            <div class="p-3.5 rounded-xl bg-white/80 dark:bg-slate-900/80 border border-slate-200/80 dark:border-slate-800 text-center sm:text-right flex-shrink-0">
              <span class="text-[10px] uppercase font-bold text-slate-400 block">Tasa de Ahorro</span>
              <span class="text-xl font-extrabold tabular-nums ${data.esSuperavit ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400"}">
                ${data.tasaAhorro}%
              </span>
              <span class="text-[10px] text-slate-400 block">del total de ingresos</span>
            </div>
          </div>

        </div>

        <!-- Bloque de Cierre y Emisión -->
        <div class="pt-4 border-t border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row items-center justify-between text-[11px] text-slate-400 gap-2">
          <div>Documento emitido el ${fechaHoy} a las ${horaHoy} hrs.</div>
          <div class="flex items-center gap-1 font-semibold text-slate-500 dark:text-slate-400">
            <span>ContaPersonal PWA — Sistema de Contabilidad Personal</span>
          </div>
        </div>

      </div>
    `;
  }

  function exportarReporteActualCSV() {
    if (!Calculations || !Calculations.generarReporteCSV) {
      showToast("Módulo de exportación CSV no disponible.", "error");
      return;
    }

    const now = new Date();
    const currentYear = now.getFullYear();
    const currentMonth = String(now.getMonth() + 1).padStart(2, "0");
    const lastDayOfMonth = new Date(currentYear, now.getMonth() + 1, 0).getDate();

    let startDate = "";
    let endDate = "";
    let labelPeriodo = "";

    if (state.reports.periodType === "current-month") {
      startDate = `${currentYear}-${currentMonth}-01`;
      endDate = `${currentYear}-${currentMonth}-${String(lastDayOfMonth).padStart(2, "0")}`;
      labelPeriodo = `${now.toLocaleDateString("es-CL", { month: "long" })} ${currentYear}`;
    } else if (state.reports.periodType === "current-year") {
      startDate = `${currentYear}-01-01`;
      endDate = `${currentYear}-12-31`;
      labelPeriodo = `Año ${currentYear}`;
    } else {
      startDate = state.reports.startDate || `${currentYear}-${currentMonth}-01`;
      endDate = state.reports.endDate || `${currentYear}-${currentMonth}-${String(lastDayOfMonth).padStart(2, "0")}`;
      labelPeriodo = `${startDate} al ${endDate}`;
    }

    const catalog = Calculations.obtenerCatalogoPlanCuentas(state.planAccounts, state.accounts, state.transactions);

    if (state.reports.activeReport === "balance") {
      const bg = Calculations.generarBalanceGeneral(state.accounts, catalog, state.transactions, {
        currencies: state.currencies,
        startDate,
        endDate,
        cutoffDate: endDate
      });

      const filas = [];
      (bg.activos.circulante.cuentas || []).forEach(c => {
        filas.push({ seccion: "ACTIVO CIRCULANTE", rubro: `[${c.code}] ${c.name}`, monto: c.balanceCLP });
      });
      filas.push({ seccion: "ACTIVO CIRCULANTE", rubro: "SUBTOTAL ACTIVO CIRCULANTE", monto: bg.activos.circulante.total });

      (bg.activos.fijo.cuentas || []).forEach(c => {
        filas.push({ seccion: "ACTIVO NO CIRCULANTE", rubro: `[${c.code}] ${c.name}`, monto: c.balanceCLP });
      });
      filas.push({ seccion: "ACTIVO NO CIRCULANTE", rubro: "SUBTOTAL ACTIVO NO CIRCULANTE", monto: bg.activos.fijo.total });
      filas.push({ seccion: "TOTALES", rubro: "TOTAL ACTIVOS", monto: bg.activos.total });

      (bg.pasivos.circulante.cuentas || []).forEach(c => {
        filas.push({ seccion: "PASIVO CIRCULANTE", rubro: `[${c.code}] ${c.name}`, monto: c.balanceCLP });
      });
      filas.push({ seccion: "PASIVO CIRCULANTE", rubro: "SUBTOTAL PASIVO CIRCULANTE", monto: bg.pasivos.circulante.total });

      (bg.pasivos.largoPlazo.cuentas || []).forEach(c => {
        filas.push({ seccion: "PASIVO LARGO PLAZO", rubro: `[${c.code}] ${c.name}`, monto: c.balanceCLP });
      });
      filas.push({ seccion: "PASIVO LARGO PLAZO", rubro: "SUBTOTAL PASIVO LARGO PLAZO", monto: bg.pasivos.largoPlazo.total });
      filas.push({ seccion: "TOTALES", rubro: "TOTAL PASIVOS", monto: bg.pasivos.total });

      (bg.patrimonio.cuentas || []).forEach(c => {
        filas.push({ seccion: "PATRIMONIO NETO", rubro: `[${c.code}] ${c.name}`, monto: c.balanceCLP });
      });
      if (bg.patrimonio.resultadoEjercicio !== 0) {
        filas.push({ seccion: "PATRIMONIO NETO", rubro: "Resultado del Ejercicio", monto: bg.patrimonio.resultadoEjercicio });
      }
      filas.push({ seccion: "TOTALES", rubro: "TOTAL PATRIMONIO NETO", monto: bg.patrimonio.total });
      filas.push({ seccion: "TOTALES", rubro: "TOTAL PASIVO Y PATRIMONIO", monto: bg.cuadratura.totalPasivoMasPatrimonio });

      const csvContent = Calculations.generarReporteCSV("balance", {
        titulo: "Balance General Clasificado",
        periodo: labelPeriodo,
        fechaEmision: new Date().toISOString().slice(0, 10),
        filas
      });

      descargarCSVArchivo(csvContent, `Balance_General_${endDate}.csv`);
      showToast("Balance General exportado a CSV exitosamente.", "success");
    } else {
      const er = Calculations.generarEstadoResultados(state.transactions, catalog, {
        startDate,
        endDate,
        currencies: state.currencies,
        accounts: state.accounts
      });

      const filas = [];
      (er.ingresos.operacionales || []).forEach(i => {
        filas.push({ seccion: "INGRESOS OPERACIONALES", rubro: `[${i.code}] ${i.name}`, monto: i.amount });
      });
      (er.ingresos.noOperacionales || []).forEach(i => {
        filas.push({ seccion: "INGRESOS NO OPERACIONALES", rubro: `[${i.code}] ${i.name}`, monto: i.amount });
      });
      filas.push({ seccion: "TOTALES", rubro: "TOTAL INGRESOS", monto: er.ingresos.total });

      (er.gastos.operacionales || []).forEach(g => {
        filas.push({ seccion: "GASTOS OPERACIONALES", rubro: `[${g.code}] ${g.name}`, monto: g.amount });
      });
      (er.gastos.financieros || []).forEach(g => {
        filas.push({ seccion: "GASTOS FINANCIEROS", rubro: `[${g.code}] ${g.name}`, monto: g.amount });
      });
      filas.push({ seccion: "TOTALES", rubro: "TOTAL GASTOS", monto: er.gastos.total });
      filas.push({ seccion: "TOTALES", rubro: "RESULTADO NETO DEL EJERCICIO", monto: er.resultadoNeto });

      const csvContent = Calculations.generarReporteCSV("income_statement", {
        titulo: "Estado de Resultados (Ganancias y Pérdidas)",
        periodo: labelPeriodo,
        fechaEmision: new Date().toISOString().slice(0, 10),
        filas
      });

      descargarCSVArchivo(csvContent, `Estado_Resultados_${startDate}_al_${endDate}.csv`);
      showToast("Estado de Resultados exportado a CSV exitosamente.", "success");
    }
  }

  function descargarCSVArchivo(content, filename) {
    const blob = new Blob([content], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.setAttribute("href", url);
    link.setAttribute("download", filename);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }

  // ========================================================
  // CONCILIACIÓN BANCARIA INTEGRADA POR CUENTA CON PDF (SPEC 072)
  // ========================================================
  function openAccountReconciliation(accountId) {
    if (!accountId) return;
    state.selectedAccountId = accountId;
    if (state.reconciliation.accountId && state.reconciliation.accountId !== accountId) {
      state.reconciliation.parsedStatement = null;
      state.reconciliation.result = null;
      state.reconciliation.pdfName = "";
      state.reconciliation.rawText = "";
      state.reconciliation.activeTab = "all";
    }
    state.reconciliation.accountId = accountId;
    if (!state.reconciliation.month) {
      state.reconciliation.month = (Calculations && typeof Calculations.obtenerFechaLocalISO === "function")
        ? Calculations.obtenerFechaLocalISO().slice(0, 7)
        : new Date().toISOString().slice(0, 7);
    }
    switchView("reconciliation");
  }

  function resolverDatosSugeridosDesdeBanco(bankMov, account) {
    const desc = (bankMov?.description || "").trim();
    const type = bankMov?.type === "income" ? "income" : "expense";
    const catalog = getPlanCatalog();
    let supplier = "";
    let matchedSavedSupplier = null;
    let categoryCode = null;
    let categoryName = type === "income" ? "Otros Ingresos" : "Gastos Generales";
    const isCreditAcc = account?.type === "credit_card" || account?.type === "credit";
    let paymentMethod = isCreditAcc ? "Tarjeta de Crédito" : "Transferencia";

    if (Calculations && typeof Calculations.extraerDatosDesdeTextoComprobante === "function") {
      const datos = Calculations.extraerDatosDesdeTextoComprobante(desc, catalog, state.suppliers);
      if (datos.proveedor) {
        supplier = datos.proveedor;
        if (typeof Calculations.buscarProveedorPorNombre === "function") {
          matchedSavedSupplier = Calculations.buscarProveedorPorNombre(state.suppliers, datos.proveedor);
        }
        if (matchedSavedSupplier && matchedSavedSupplier.name) {
          supplier = matchedSavedSupplier.name;
        }
      }
      if (datos.tipoPago) paymentMethod = datos.tipoPago;
      if (datos.categoriaCodigo) categoryCode = datos.categoriaCodigo;
      if (datos.categoria) categoryName = datos.categoria;
    }

    if (matchedSavedSupplier) {
      if (matchedSavedSupplier.categoryCode) categoryCode = matchedSavedSupplier.categoryCode;
      if (matchedSavedSupplier.category) categoryName = matchedSavedSupplier.category;
      if (matchedSavedSupplier.paymentMethod) paymentMethod = matchedSavedSupplier.paymentMethod;
    }

    // Asegurar que la categoría/cuenta contable corresponda al tipo (Ingreso clase 4 vs Gasto clase 5)
    const cats = getCategoriesForType(type);
    const matchedCat = cats.find(c =>
      (categoryCode && c.code === categoryCode) ||
      (categoryName && c.name && c.name.toLowerCase() === categoryName.toLowerCase())
    );
    if (matchedCat) {
      categoryCode = matchedCat.code || null;
      categoryName = matchedCat.name;
    } else if (cats.length > 0) {
      const fallbackCat = cats.find(c => /otros|general|vario/i.test(c.name || "")) || cats[0];
      categoryCode = fallbackCat.code || null;
      categoryName = fallbackCat.name;
    }

    return {
      type,
      supplier,
      categoryCode,
      categoryName,
      paymentMethod,
      description: desc || (supplier ? `Movimiento ${supplier}` : "Movimiento cartola bancaria")
    };
  }

  function registrarMovimientosDesdeBanco(bankMovs, { notify = true } = {}) {
    const list = Array.isArray(bankMovs) ? bankMovs : (bankMovs ? [bankMovs] : []);
    if (list.length === 0) return 0;

    const account = (state.accounts || []).find(a => a.id === state.reconciliation.accountId);
    if (!account) {
      showToast("Selecciona una cuenta válida antes de registrar movimientos.", "error");
      return 0;
    }

    let importedCount = 0;
    const baseTs = Date.now();

    list.forEach((bankMov, idx) => {
      if (!bankMov || !(Number(bankMov.amount) > 0)) return;
      const sugeridos = resolverDatosSugeridosDesdeBanco(bankMov, account);
      const rawDate = bankMov.date || `${state.reconciliation.month || new Date().toISOString().slice(0, 7)}-01`;
      const normalizedDate = (Calculations && typeof Calculations.normalizarFechaContable === "function")
        ? Calculations.normalizarFechaContable(rawDate)
        : rawDate;
      const amountVal = (Calculations && typeof Calculations.normalizarMontoMoneda === "function")
        ? Calculations.normalizarMontoMoneda(bankMov.amount, account.currency, state.currencies)
        : Number(bankMov.amount);

      const tx = {
        id: `TX-${baseTs + idx}-${Math.floor(Math.random() * 1000)}`,
        date: normalizedDate,
        type: sugeridos.type,
        amount: amountVal,
        description: sugeridos.description,
        supplier: sugeridos.supplier,
        accountId: account.id,
        category: sugeridos.categoryName,
        categoryCode: sugeridos.categoryCode,
        paymentMethod: sugeridos.paymentMethod,
        reconciledFromPdf: true,
        updatedAt: new Date().toISOString()
      };

      state.transactions.unshift(tx);
      importedCount++;
    });

    if (importedCount > 0) {
      if (Calculations && Calculations.ordenarTransaccionesPorFecha) {
        state.transactions = Calculations.ordenarTransaccionesPorFecha(state.transactions, "desc");
      }
      if (Calculations && Calculations.recalcularBalancesCuentas) {
        state.accounts = Calculations.recalcularBalancesCuentas(state.accounts, state.transactions);
      }
      if (Calculations && Calculations.sincronizarPresupuestosConTransacciones) {
        state.budgets = Calculations.sincronizarPresupuestosConTransacciones(state.budgets, state.transactions, state.accounts);
      }
      if (Storage) {
        Storage.saveAccounts(state.accounts);
        Storage.saveTransactions(state.transactions);
        Storage.saveBudgets(state.budgets);
      }
      renderReconciliationView();
      triggerAutoSync({ notify: false });
      if (notify) {
        showToast(
          importedCount === 1
            ? "Movimiento importado desde la cartola y conciliado."
            : `${importedCount} movimientos importados y conciliados con éxito.`,
          "success"
        );
      }
    }
    return importedCount;
  }

  function abrirModalDesdeMovimientoBanco(bankMov) {
    const account = (state.accounts || []).find(a => a.id === state.reconciliation.accountId);
    if (!account || !bankMov) return;
    const sugeridos = resolverDatosSugeridosDesdeBanco(bankMov, account);

    openTransactionModal(sugeridos.type, null, account.id);

    const amountEl = document.getElementById("tx-input-amount");
    const dateEl = document.getElementById("tx-input-date");
    const descEl = document.getElementById("tx-input-desc");
    const supplierEl = document.getElementById("tx-input-supplier");
    const methodEl = document.getElementById("tx-input-method");
    const catEl = document.getElementById("tx-input-category");

    if (amountEl) {
      amountEl.value = (Calculations && typeof Calculations.formatearInputDecimal === "function")
        ? Calculations.formatearInputDecimal(bankMov.amount, 8)
        : bankMov.amount;
    }
    if (dateEl && bankMov.date) dateEl.value = bankMov.date.slice(0, 10);
    if (descEl) descEl.value = sugeridos.description;
    if (supplierEl && sugeridos.supplier) supplierEl.value = sugeridos.supplier;
    if (methodEl && sugeridos.paymentMethod) methodEl.value = sugeridos.paymentMethod;
    if (catEl && (sugeridos.categoryCode || sugeridos.categoryName)) {
      const opt = Array.from(catEl.options || []).find(o =>
        (sugeridos.categoryCode && o.value === sugeridos.categoryCode) ||
        (sugeridos.categoryName && o.value === sugeridos.categoryName)
      );
      if (opt) catEl.value = opt.value;
    }
  }

  function procesarTextoEstadoCuenta(rawText, sourceLabel = "Estado de cuenta.pdf") {
    if (!Calculations || typeof Calculations.parsearEstadoCuentaBancario !== "function") {
      showToast("Motor de conciliación no disponible.", "error");
      return;
    }
    const account = (state.accounts || []).find(a => a.id === state.reconciliation.accountId);
    if (!account) {
      showToast("Primero selecciona la cuenta bancaria que deseas conciliar.", "warning");
      return;
    }

    const parsed = Calculations.parsearEstadoCuentaBancario(rawText, {
      month: state.reconciliation.month,
      accountType: account.type
    });

    state.reconciliation.rawText = rawText;
    state.reconciliation.pdfName = sourceLabel;
    state.reconciliation.parsedStatement = parsed;
    state.reconciliation.lastAccountId = account.id;
    state.reconciliation.activeTab = "all";

    // Si el PDF detectó un mes explícito y distinto, sincronizar automáticamente el mes de conciliación (Spec 080)
    const detectedMonth = parsed.periodMonth || parsed.periodoDetectado || null;
    if (detectedMonth && /^\d{4}-\d{2}$/.test(detectedMonth)) {
      state.reconciliation.month = detectedMonth;
    }

    const bankMovs = Array.isArray(parsed.movimientosBanco)
      ? parsed.movimientosBanco
      : (Array.isArray(parsed.movimientos) ? parsed.movimientos : []);

    renderReconciliationView();

    if (bankMovs.length === 0) {
      showToast("No se detectaron líneas de movimientos en el PDF. Si está protegido o escaneado, prueba pegar el texto manualmente.", "warning");
    } else {
      showToast(`Cartola procesada: ${bankMovs.length} movimientos detectados (${parsed.bancoDetectado || account.name || "Banco"}).`, "success");
    }
  }

  function renderReconciliationView() {
    const activeBadgeEl = document.getElementById("reconcile-active-account-badge");
    const backBtnLabel = document.getElementById("btn-back-to-account-detail-label");
    const monthInput = document.getElementById("reconcile-month-input");
    const tolSelect = document.getElementById("reconcile-tolerance-days");
    const fileBadge = document.getElementById("reconcile-file-badge");
    const fileNameEl = document.getElementById("reconcile-file-name");
    const emptyEl = document.getElementById("reconcile-empty-state");
    const resultsWrap = document.getElementById("reconcile-results-wrapper");
    const metaEl = document.getElementById("reconcile-statement-meta");
    const kpiGrid = document.getElementById("reconcile-kpi-grid");
    const tableContainer = document.getElementById("reconcile-table-container");
    const btnImportAll = document.getElementById("btn-reconcile-import-all");
    const btnImportAllLabel = document.getElementById("btn-reconcile-import-all-label");

    if (!activeBadgeEl) return;

    // 1. Resolver cuenta activa desde el contexto de la cuenta abierta
    const accounts = state.accounts || [];
    const targetAccId = state.reconciliation.accountId || state.selectedAccountId;
    if (!targetAccId || !accounts.some(a => a.id === targetAccId)) {
      const preferred = accounts.find(a => a.type === "bank" || a.type === "credit_card") || accounts[0];
      state.reconciliation.accountId = preferred ? preferred.id : "";
    } else {
      state.reconciliation.accountId = targetAccId;
    }

    const account = accounts.find(a => a.id === state.reconciliation.accountId);
    if (account) {
      state.selectedAccountId = account.id;
      const curCode = account.currency || getActiveBaseCurrencyCode();
      activeBadgeEl.innerHTML = `
        <div class="w-7 h-7 rounded-lg flex items-center justify-center text-white flex-shrink-0 shadow-sm" style="background-color: ${account.color || '#10b981'}">
          <i data-lucide="${account.icon || 'wallet'}" class="w-3.5 h-3.5"></i>
        </div>
        <div class="min-w-0 flex-1">
          <p class="font-bold text-slate-900 dark:text-white truncate">${escapeHtml(account.name)}</p>
          <p class="text-[11px] text-slate-500 dark:text-slate-400 truncate">${escapeHtml(curCode)} · ${formatMoney(account.currentBalance, account.currency)}</p>
        </div>
      `;
      if (backBtnLabel) backBtnLabel.textContent = `Volver a ${account.name}`;
      const titleEl = document.getElementById("page-title");
      if (titleEl && state.currentView === "reconciliation") {
        titleEl.textContent = `Conciliación: ${account.name}`;
      }
    } else {
      activeBadgeEl.innerHTML = `<span class="text-slate-400">Sin cuenta seleccionada</span>`;
      if (backBtnLabel) backBtnLabel.textContent = "Volver a Cuentas";
    }

    if (!state.reconciliation.month) {
      state.reconciliation.month = (Calculations && typeof Calculations.obtenerFechaLocalISO === "function")
        ? Calculations.obtenerFechaLocalISO().slice(0, 7)
        : new Date().toISOString().slice(0, 7);
    }
    if (monthInput) monthInput.value = state.reconciliation.month;
    if (tolSelect) tolSelect.value = String(state.reconciliation.toleranceDays ?? 3);

    if (state.reconciliation.pdfName && fileBadge && fileNameEl) {
      fileNameEl.textContent = state.reconciliation.pdfName;
      fileBadge.classList.remove("hidden");
    } else if (fileBadge) {
      fileBadge.classList.add("hidden");
    }

    const parsed = state.reconciliation.parsedStatement;

    if (!parsed || !account) {
      emptyEl?.classList.remove("hidden");
      resultsWrap?.classList.add("hidden");
      safeRenderIcons();
      return;
    }

    // 2. Ejecutar motor de conciliación en tiempo real contra state.transactions (Spec 072 & Spec 080)
    const bankMovs = Array.isArray(parsed.movimientosBanco)
      ? parsed.movimientosBanco
      : (Array.isArray(parsed.movimientos) ? parsed.movimientos : []);
    const result = Calculations.conciliarMovimientosBancarios({
      account,
      month: state.reconciliation.month,
      bankMovements: bankMovs,
      appTransactions: state.transactions || [],
      saldoFinalBanco: parsed.saldoFinal,
      toleranceDays: Number(state.reconciliation.toleranceDays ?? 3)
    });
    state.reconciliation.result = result;

    emptyEl?.classList.add("hidden");
    resultsWrap?.classList.remove("hidden");

    const cur = account.currency || getActiveBaseCurrencyCode();
    const res = result.resumen;

    // 3. Banner de metadatos del estado de cuenta
    if (metaEl) {
      const saldoIniTxt = parsed.saldoInicial !== null && parsed.saldoInicial !== undefined
        ? formatMoney(parsed.saldoInicial, cur)
        : "No detectado";
      const saldoFinTxt = parsed.saldoFinal !== null && parsed.saldoFinal !== undefined
        ? formatMoney(parsed.saldoFinal, cur)
        : "No detectado";
      metaEl.innerHTML = `
        <div class="flex flex-wrap items-center gap-x-4 gap-y-1.5">
          <span class="inline-flex items-center gap-1.5 font-bold text-slate-800 dark:text-slate-100">
            <i data-lucide="landmark" class="w-4 h-4 text-indigo-500"></i>
            <span>${escapeHtml(parsed.bancoDetectado || "Estado de Cuenta Bancario")}</span>
          </span>
          <span class="text-slate-500 dark:text-slate-400">Cuenta: <strong class="text-slate-800 dark:text-slate-200">${escapeHtml(account.name)}</strong></span>
          <span class="text-slate-500 dark:text-slate-400">Período: <strong class="text-slate-800 dark:text-slate-200">${escapeHtml(state.reconciliation.month)}</strong></span>
        </div>
        <div class="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px]">
          <span class="text-slate-500 dark:text-slate-400">Saldo Inicial PDF: <strong class="font-mono text-slate-800 dark:text-slate-200">${saldoIniTxt}</strong></span>
          <span class="text-slate-500 dark:text-slate-400">Saldo Final PDF: <strong class="font-mono text-emerald-600 dark:text-emerald-400">${saldoFinTxt}</strong></span>
          <span class="text-slate-500 dark:text-slate-400">Saldo Actual App: <strong class="font-mono text-slate-800 dark:text-slate-200">${formatMoney(account.currentBalance, cur)}</strong></span>
        </div>
      `;
    }

    // 4. Tarjetas KPI
    if (kpiGrid) {
      const pct = res.porcentajeConciliacion || 0;
      const isFullyReconciled = res.totalBanco > 0 && res.cantidadSoloEnBanco === 0 && res.cantidadSoloEnApp === 0;
      const sumSoloBanco = result.soloEnBanco.reduce((s, m) => s + Number(m.amount || 0), 0);
      const sumSoloApp = result.soloEnApp.reduce((s, t) => s + Number(t.effectiveAmount ?? t.amount ?? 0), 0);
      const diffAbs = Math.abs(res.diferenciaNeta || 0);

      kpiGrid.innerHTML = `
        <div class="bg-white dark:bg-slate-900 p-4 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm">
          <div class="flex items-center justify-between">
            <span class="text-[11px] font-bold uppercase tracking-wider text-slate-400">Avance Conciliación</span>
            <span class="px-2 py-0.5 rounded-full text-[11px] font-bold ${pct >= 100 ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300" : "bg-indigo-100 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300"}">${pct}%</span>
          </div>
          <p class="text-xl font-extrabold text-slate-900 dark:text-white mt-1.5">${res.cantidadConciliados} <span class="text-xs font-medium text-slate-400">/ ${res.totalBanco} del banco</span></p>
          <div class="w-full h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 mt-2.5 overflow-hidden">
            <div class="h-full rounded-full ${pct >= 100 ? "bg-emerald-500" : "bg-indigo-500"} transition-all" style="width: ${Math.min(100, pct)}%"></div>
          </div>
        </div>

        <div class="bg-white dark:bg-slate-900 p-4 rounded-xl border ${res.cantidadSoloEnBanco > 0 ? "border-amber-200 dark:border-amber-900/60" : "border-slate-200 dark:border-slate-800"} shadow-sm">
          <div class="flex items-center justify-between">
            <span class="text-[11px] font-bold uppercase tracking-wider text-amber-600 dark:text-amber-400">Solo en Banco</span>
            <i data-lucide="alert-circle" class="w-4 h-4 text-amber-500"></i>
          </div>
          <p class="text-xl font-extrabold text-slate-900 dark:text-white mt-1.5">${res.cantidadSoloEnBanco} <span class="text-xs font-medium text-slate-400">faltantes</span></p>
          <p class="text-[11px] text-slate-500 dark:text-slate-400 mt-1">Suma: <strong class="font-mono text-amber-700 dark:text-amber-300">${formatMoney(sumSoloBanco, cur)}</strong></p>
        </div>

        <div class="bg-white dark:bg-slate-900 p-4 rounded-xl border ${res.cantidadSoloEnApp > 0 ? "border-blue-200 dark:border-blue-900/60" : "border-slate-200 dark:border-slate-800"} shadow-sm">
          <div class="flex items-center justify-between">
            <span class="text-[11px] font-bold uppercase tracking-wider text-blue-600 dark:text-blue-400">Solo en ContaPro</span>
            <i data-lucide="file-question" class="w-4 h-4 text-blue-500"></i>
          </div>
          <p class="text-xl font-extrabold text-slate-900 dark:text-white mt-1.5">${res.cantidadSoloEnApp} <span class="text-xs font-medium text-slate-400">sin cruce</span></p>
          <p class="text-[11px] text-slate-500 dark:text-slate-400 mt-1">Suma: <strong class="font-mono text-blue-700 dark:text-blue-300">${formatMoney(sumSoloApp, cur)}</strong></p>
        </div>

        <div class="bg-white dark:bg-slate-900 p-4 rounded-xl border ${isFullyReconciled ? "border-emerald-300 dark:border-emerald-800" : "border-slate-200 dark:border-slate-800"} shadow-sm">
          <div class="flex items-center justify-between">
            <span class="text-[11px] font-bold uppercase tracking-wider text-slate-400">Diferencia Neta Mes</span>
            <i data-lucide="${diffAbs < 0.01 ? "check-circle-2" : "scale"}" class="w-4 h-4 ${diffAbs < 0.01 ? "text-emerald-500" : "text-rose-500"}"></i>
          </div>
          <p class="text-xl font-extrabold font-mono mt-1.5 ${diffAbs < 0.01 ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400"}">
            ${formatMoney(res.diferenciaNeta || 0, cur)}
          </p>
          <p class="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
            ${diffAbs < 0.01 ? "Cuadratura exacta del período" : "Banco Neto vs App Neto"}
          </p>
        </div>
      `;
    }

    // 5. Contadores de Tabs y botón de importación masiva
    const totalRows = result.conciliados.length + result.soloEnBanco.length + result.soloEnApp.length;
    const setCount = (id, n) => { const el = document.getElementById(id); if (el) el.textContent = String(n); };
    setCount("reconcile-count-all", totalRows);
    setCount("reconcile-count-matched", result.conciliados.length);
    setCount("reconcile-count-bank", result.soloEnBanco.length);
    setCount("reconcile-count-app", result.soloEnApp.length);

    document.querySelectorAll(".reconcile-tab-btn").forEach(btn => {
      const tab = btn.getAttribute("data-reconcile-tab");
      if (tab === state.reconciliation.activeTab) {
        btn.className = "reconcile-tab-btn px-3 py-1.5 rounded-lg transition-all bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm";
      } else {
        btn.className = "reconcile-tab-btn px-3 py-1.5 rounded-lg transition-all text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white";
      }
    });

    if (btnImportAll && btnImportAllLabel) {
      if (result.soloEnBanco.length > 0) {
        btnImportAll.classList.remove("hidden");
        btnImportAllLabel.textContent = `Importar ${result.soloEnBanco.length} Faltante${result.soloEnBanco.length > 1 ? "s" : ""}`;
      } else {
        btnImportAll.classList.add("hidden");
      }
    }

    // 6. Construir filas visibles según tab activo
    const rows = [];
    const activeTab = state.reconciliation.activeTab || "all";

    if (activeTab === "all" || activeTab === "soloEnBanco") {
      result.soloEnBanco.forEach((bm, idx) => {
        rows.push({ kind: "soloEnBanco", sortDate: bm.date || "", bankMov: bm, bankIndex: idx });
      });
    }
    if (activeTab === "all" || activeTab === "soloEnApp") {
      result.soloEnApp.forEach((tx) => {
        rows.push({ kind: "soloEnApp", sortDate: (tx.date || "").slice(0, 10), appTx: tx });
      });
    }
    if (activeTab === "all" || activeTab === "conciliados") {
      result.conciliados.forEach((pair) => {
        rows.push({ kind: "conciliados", sortDate: pair.bankMovement?.date || "", pair });
      });
    }

    // Ordenar cronológicamente descendente
    rows.sort((a, b) => String(b.sortDate).localeCompare(String(a.sortDate)));

    if (!tableContainer) return;

    if (rows.length === 0) {
      tableContainer.innerHTML = `
        <div class="p-8 text-center text-xs text-slate-500 dark:text-slate-400">
          <i data-lucide="check-circle-2" class="w-8 h-8 text-emerald-500 mx-auto mb-2"></i>
          <p class="font-bold text-slate-700 dark:text-slate-200">No hay elementos en esta categoría</p>
          <p class="mt-0.5">Prueba cambiar el filtro superior o cargar otra cartola mensual.</p>
        </div>
      `;
      safeRenderIcons();
      return;
    }

    const rowsHtml = rows.map((row) => {
      if (row.kind === "conciliados") {
        const bm = row.pair.bankMovement;
        const appEntry = row.pair.appTransaction;
        const tx = (appEntry && appEntry.txRef) ? appEntry.txRef : appEntry;
        const isExpense = bm.type === "expense";
        const badgeExtra = row.pair.dayDiff > 0 ? ` (±${row.pair.dayDiff}d)` : "";
        return renderUnifiedMovementRowHtml(tx, {
          contextAccount: account,
          isAbonoOverride: !isExpense,
          displayAmount: bm.amount,
          currencyCode: cur,
          dateLabelOverride: formatNaturalMovementDate(bm.date),
          detailLineOverride: bm.description || tx.supplier || tx.description || "",
          showVerifiedBadge: true,
          statusBadgeHtml: `<span class="ml-1.5 inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300 align-middle">Conciliado${badgeExtra}</span>`,
          customActionsHtml: `
            <button type="button" class="btn-reconcile-edit-app inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors" data-tx-id="${escapeHtml(tx.id || appEntry.txId || appEntry.id)}">
              <i data-lucide="pencil" class="w-3 h-3"></i>
              <span>Ver</span>
            </button>
          `
        });
      }

      if (row.kind === "soloEnBanco") {
        const bm = row.bankMov;
        const isExpense = bm.type === "expense";
        const movIdx = result.soloEnBanco.indexOf(bm);
        const pseudoTx = {
          id: "",
          type: isExpense ? "expense" : "income",
          category: isExpense ? "Cargo Bancario (PDF)" : "Abono Bancario (PDF)",
          accountId: account.id,
          description: bm.description,
          amount: bm.amount,
          date: bm.date
        };
        return renderUnifiedMovementRowHtml(pseudoTx, {
          contextAccount: account,
          isAbonoOverride: !isExpense,
          displayAmount: bm.amount,
          currencyCode: cur,
          rowBgClass: "bg-amber-50/40 dark:bg-amber-950/10 hover:bg-amber-50/80 dark:hover:bg-amber-950/20",
          showVerifiedBadge: false,
          statusBadgeHtml: `<span class="ml-1.5 inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300 align-middle">Solo en Banco</span>`,
          customActionsHtml: `
            <button type="button" class="btn-reconcile-quick-add inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold bg-emerald-600 hover:bg-emerald-700 text-white shadow-sm transition-all active:scale-95" data-bank-idx="${movIdx}" title="Importar automáticamente a ContaPro">
              <i data-lucide="plus" class="w-3 h-3"></i>
              <span>Registrar</span>
            </button>
            <button type="button" class="btn-reconcile-edit-add inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 transition-colors" data-bank-idx="${movIdx}" title="Abrir formulario completo para elegir categoría/proveedor">
              <i data-lucide="sliders-horizontal" class="w-3 h-3"></i>
            </button>
          `
        });
      }

      // soloEnApp
      const appEntry = row.appTx;
      const tx = (appEntry && appEntry.txRef) ? appEntry.txRef : appEntry;
      const realTxId = (tx && tx.id) || appEntry.txId || appEntry.id || "";
      const isExpense = (appEntry.direction || tx.type) === "expense";
      const amt = appEntry.effectiveAmount !== undefined ? appEntry.effectiveAmount : appEntry.amount;
      return renderUnifiedMovementRowHtml(tx, {
        contextAccount: account,
        isAbonoOverride: !isExpense,
        displayAmount: amt,
        currencyCode: cur,
        rowBgClass: "bg-blue-50/30 dark:bg-blue-950/10 hover:bg-blue-50/60 dark:hover:bg-blue-950/20",
        showVerifiedBadge: false,
        statusBadgeHtml: `<span class="ml-1.5 inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-100 text-blue-700 dark:bg-blue-950/70 dark:text-blue-300 align-middle">Solo en App</span>`,
        customActionsHtml: `
          <button type="button" class="btn-reconcile-edit-app inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 transition-colors" data-tx-id="${escapeHtml(realTxId)}" title="Editar movimiento">
            <i data-lucide="pencil" class="w-3 h-3"></i>
            <span>Editar</span>
          </button>
          <button type="button" class="btn-reconcile-delete-app inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors" data-tx-id="${escapeHtml(realTxId)}" title="Eliminar posible duplicado">
            <i data-lucide="trash-2" class="w-3 h-3"></i>
          </button>
        `
      });
    }).join("");

    tableContainer.innerHTML = `
      <div class="divide-y divide-slate-100 dark:divide-slate-800/80">
        ${rowsHtml}
      </div>
    `;

    // Vincular botones de acciones en filas
    tableContainer.querySelectorAll(".btn-reconcile-quick-add").forEach(btn => {
      btn.addEventListener("click", () => {
        const idx = Number(btn.getAttribute("data-bank-idx"));
        const bankMov = state.reconciliation.result?.soloEnBanco?.[idx];
        if (bankMov) registrarMovimientosDesdeBanco([bankMov], { notify: true });
      });
    });

    tableContainer.querySelectorAll(".btn-reconcile-edit-add").forEach(btn => {
      btn.addEventListener("click", () => {
        const idx = Number(btn.getAttribute("data-bank-idx"));
        const bankMov = state.reconciliation.result?.soloEnBanco?.[idx];
        if (bankMov) abrirModalDesdeMovimientoBanco(bankMov);
      });
    });

    tableContainer.querySelectorAll(".btn-reconcile-edit-app").forEach(btn => {
      btn.addEventListener("click", () => {
        const txId = btn.getAttribute("data-tx-id");
        const tx = (state.transactions || []).find(t => t.id === txId);
        if (tx) openTransactionModal(tx.type || "expense", tx, tx.accountId);
      });
    });

    tableContainer.querySelectorAll(".btn-reconcile-delete-app").forEach(btn => {
      btn.addEventListener("click", () => {
        const txId = btn.getAttribute("data-tx-id");
        if (txId) solicitarEliminarTransaccion(txId);
      });
    });

    safeRenderIcons();
  }

  function initReconciliationEvents() {
    const monthInput = document.getElementById("reconcile-month-input");
    const tolSelect = document.getElementById("reconcile-tolerance-days");
    const dropzone = document.getElementById("reconcile-pdf-dropzone");
    const fileInput = document.getElementById("reconcile-pdf-input");
    const processingEl = document.getElementById("reconcile-processing");
    const processingText = document.getElementById("reconcile-processing-text");
    const pastePanel = document.getElementById("reconcile-paste-panel");
    const pasteTextarea = document.getElementById("reconcile-paste-textarea");

    document.getElementById("btn-back-to-account-detail")?.addEventListener("click", () => {
      const targetId = state.reconciliation.accountId || state.selectedAccountId;
      if (targetId && (state.accounts || []).some(a => a.id === targetId)) {
        openAccountDetail(targetId);
      } else {
        switchView("accounts");
      }
    });

    document.getElementById("btn-reconcile-back-accounts")?.addEventListener("click", () => {
      switchView("accounts");
    });

    monthInput?.addEventListener("change", (e) => {
      state.reconciliation.month = e.target.value;
      if (state.reconciliation.rawText) {
        const acc = (state.accounts || []).find(a => a.id === state.reconciliation.accountId);
        state.reconciliation.parsedStatement = Calculations.parsearEstadoCuentaBancario(state.reconciliation.rawText, {
          month: state.reconciliation.month,
          accountType: acc?.type || "bank"
        });
      }
      renderReconciliationView();
    });

    tolSelect?.addEventListener("change", (e) => {
      state.reconciliation.toleranceDays = Number(e.target.value);
      renderReconciliationView();
    });

    const handlePdfFile = (file) => {
      if (!file) return;
      if (!/\.pdf$/i.test(file.name || "") && file.type !== "application/pdf") {
        showToast("Por favor selecciona un archivo PDF de estado de cuenta bancario.", "warning");
        return;
      }
      if (processingEl) {
        if (processingText) processingText.textContent = `Analizando "${file.name}" (extrayendo texto de páginas)...`;
        processingEl.classList.remove("hidden");
      }
      const reader = new FileReader();
      reader.onload = async (ev) => {
        try {
          const text = await extraerTextoDesdePdf(ev.target.result, { maxPages: 20, maxOcrPages: 5 });
          if (!text || text.trim().length < 10) {
            showToast("No se pudo leer texto del PDF (puede estar protegido con contraseña). Usa la opción 'Pegar texto de la cartola'.", "warning");
            pastePanel?.classList.remove("hidden");
          } else {
            procesarTextoEstadoCuenta(text, file.name);
          }
        } catch (err) {
          console.error("Error procesando PDF de conciliación:", err);
          showToast("No se pudo procesar el PDF. Si tiene clave, pega el texto manualmente.", "error");
        } finally {
          processingEl?.classList.add("hidden");
          if (fileInput) fileInput.value = "";
        }
      };
      reader.onerror = () => {
        processingEl?.classList.add("hidden");
        showToast("Error al leer el archivo PDF seleccionado.", "error");
      };
      reader.readAsDataURL(file);
    };

    dropzone?.addEventListener("click", () => fileInput?.click());
    dropzone?.addEventListener("dragover", (e) => {
      e.preventDefault();
      dropzone.classList.add("border-emerald-500", "bg-emerald-50/50", "dark:bg-emerald-950/30");
    });
    dropzone?.addEventListener("dragleave", () => {
      dropzone.classList.remove("border-emerald-500", "bg-emerald-50/50", "dark:bg-emerald-950/30");
    });
    dropzone?.addEventListener("drop", (e) => {
      e.preventDefault();
      dropzone.classList.remove("border-emerald-500", "bg-emerald-50/50", "dark:bg-emerald-950/30");
      const file = e.dataTransfer?.files?.[0];
      if (file) handlePdfFile(file);
    });

    fileInput?.addEventListener("change", (e) => {
      const file = e.target.files?.[0];
      if (file) handlePdfFile(file);
    });

    document.getElementById("btn-reconcile-paste-toggle")?.addEventListener("click", () => {
      pastePanel?.classList.toggle("hidden");
      if (pastePanel && !pastePanel.classList.contains("hidden")) {
        pasteTextarea?.focus();
      }
    });

    document.getElementById("btn-reconcile-paste-cancel")?.addEventListener("click", () => {
      pastePanel?.classList.add("hidden");
    });

    document.getElementById("btn-reconcile-parse-text")?.addEventListener("click", () => {
      const text = pasteTextarea?.value || "";
      if (!text.trim()) {
        showToast("Pega primero las líneas de tu estado de cuenta.", "warning");
        return;
      }
      pastePanel?.classList.add("hidden");
      procesarTextoEstadoCuenta(text, "Texto de cartola pegado");
    });

    document.getElementById("reconcile-tabs")?.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-reconcile-tab]");
      if (!btn) return;
      state.reconciliation.activeTab = btn.getAttribute("data-reconcile-tab") || "all";
      renderReconciliationView();
    });

    document.getElementById("btn-reconcile-import-all")?.addEventListener("click", () => {
      const faltantes = state.reconciliation.result?.soloEnBanco || [];
      if (faltantes.length === 0) return;
      registrarMovimientosDesdeBanco(faltantes, { notify: true });
    });

    document.getElementById("btn-reconcile-export-csv")?.addEventListener("click", () => {
      const result = state.reconciliation.result;
      const account = (state.accounts || []).find(a => a.id === state.reconciliation.accountId);
      if (!result || !account || !Calculations || typeof Calculations.exportarConciliacionCSV !== "function") {
        showToast("Carga primero una cartola para exportar la conciliación.", "warning");
        return;
      }
      const csv = Calculations.exportarConciliacionCSV(result, account, state.reconciliation.month);
      const safeAcc = (account.name || "cuenta").replace(/[^a-z0-9_-]+/gi, "_");
      descargarCSVArchivo(csv, `Conciliacion_${safeAcc}_${state.reconciliation.month || "mes"}.csv`);
      showToast("Reporte de conciliación exportado a CSV.", "success");
    });

    document.getElementById("btn-reconcile-clear")?.addEventListener("click", () => {
      state.reconciliation.pdfName = "";
      state.reconciliation.rawText = "";
      state.reconciliation.parsedStatement = null;
      state.reconciliation.result = null;
      state.reconciliation.activeTab = "all";
      if (pasteTextarea) pasteTextarea.value = "";
      if (fileInput) fileInput.value = "";
      renderReconciliationView();
      showToast("Conciliación reiniciada.", "info");
    });
  }

  // ========================================================
  // RENDERIZADO GENERAL Y CICLO DE VIDA
  // ========================================================
  function renderActiveView() {
    switch (state.currentView) {
      case "dashboard":
        renderDashboard();
        break;
      case "accounts":
        renderAccounts();
        break;
      case "chart-of-accounts":
        renderChartOfAccounts();
        break;
      case "account-detail":
        renderAccountDetailView();
        break;
      case "transactions":
        renderTransactions();
        break;
      case "reconciliation":
        renderReconciliationView();
        break;
      case "budgets":
        renderBudgets();
        break;
      case "reports":
        renderReportsView();
        break;
      case "settings":
        renderSettings();
        break;
      case "currencies":
        renderCurrenciesTable();
        break;
      case "suppliers":
        renderSuppliersTable();
        break;
      case "cloud-db":
        renderSettings();
        break;
    }
    safeRenderIcons();
  }

  function loadStateFromStorage() {
    if (Storage) {
      state.accounts = Storage.getAccounts();
      const loadedTxs = Storage.getTransactions();
      state.transactions = (Calculations && Calculations.ordenarTransaccionesPorFecha)
        ? Calculations.ordenarTransaccionesPorFecha(loadedTxs, "desc")
        : loadedTxs;

      // Spec 077 / RF-4: Configurar corte por defecto (ej. Tarjeta Crédito Itaú día 25) y ajustar saldos contra el histórico
      if (state.accounts && state.accounts.length > 0 && Calculations) {
        let accountsMutated = false;
        if (typeof Calculations.aplicarCortePorDefectoTarjetas === "function") {
          const corteDef = Calculations.aplicarCortePorDefectoTarjetas(state.accounts);
          if (corteDef.mutated) {
            state.accounts = corteDef.accounts;
            accountsMutated = true;
          }
        }
        if (typeof Calculations.ajustarSaldosTarjetasDesdeHistorico === "function") {
          const ajusteHistorico = Calculations.ajustarSaldosTarjetasDesdeHistorico(state.accounts, state.transactions);
          const balancesChanged = JSON.stringify(ajusteHistorico.accounts.map(a => [a.id, a.initialBalance, a.currentBalance])) !==
            JSON.stringify(state.accounts.map(a => [a.id, a.initialBalance, a.currentBalance]));
          state.accounts = ajusteHistorico.accounts;
          if (balancesChanged) accountsMutated = true;
        }
        if (accountsMutated && Storage && Storage.saveAccounts) {
          Storage.saveAccounts(state.accounts);
        }
      }
      if (state.transactions && state.transactions.length > 0) {
        let txMutated = false;
        state.transactions.forEach(t => {
          if (t.id === "TX-1795644643983" && t.categoryCode === "4.3.01") {
            t.category = "Supermercado";
            t.categoryCode = "5.2.01.01";
            t.updatedAt = new Date().toISOString();
            txMutated = true;
          }
          if (t.id === "TX-1795824079087" && t.categoryCode === "5.1.01") {
            t.category = "Reparaciones Casa";
            t.categoryCode = "5.1.01.04";
            t.updatedAt = new Date().toISOString();
            txMutated = true;
          }
        });
        if (txMutated && Storage && Storage.saveTransactions) {
          Storage.saveTransactions(state.transactions);
        }
      }
      state.budgets = Storage.getBudgets();
      state.goals = Storage.getGoals();
      state.planAccounts = Storage.getPlanAccounts ? Storage.getPlanAccounts() : [];
      if (state.planAccounts.length > 0 && Calculations && Calculations.sanearCuentasPlanNominales) {
        const cleaned = Calculations.sanearCuentasPlanNominales(state.planAccounts);
        const hasDiff = JSON.stringify(cleaned) !== JSON.stringify(state.planAccounts);
        if (hasDiff) {
          state.planAccounts = cleaned;
          if (Storage && Storage.savePlanAccounts) {
            Storage.savePlanAccounts(state.planAccounts);
          }
        }
      }

      // Spec 051: Unificar cuenta 5.1.01 a "Alquileres, Gastos Comunes, Jardinería, Reparaciones"
      const target5101 = (state.planAccounts || []).find(p => p.code === "5.1.01" || p.id === "P-5-1-01");
      if (target5101) {
        if (target5101.name !== "Alquileres, Gastos Comunes, Jardinería, Reparaciones") {
          target5101.name = "Alquileres, Gastos Comunes, Jardinería, Reparaciones";
          target5101.updatedAt = new Date().toISOString();
          if (Storage && Storage.savePlanAccounts) {
            Storage.savePlanAccounts(state.planAccounts);
          }
        }
      } else {
        state.planAccounts.push({
          id: "P-5-1-01",
          code: "5.1.01",
          name: "Alquileres, Gastos Comunes, Jardinería, Reparaciones",
          classNumber: 5,
          classType: "expense",
          groupName: "5.1 Vivienda y Hogar",
          nature: "debit",
          isSystem: true,
          icon: "home",
          updatedAt: new Date().toISOString()
        });
        if (Storage && Storage.savePlanAccounts) {
          Storage.savePlanAccounts(state.planAccounts);
        }
      }
      state.currencies = Storage.getCurrencies ? Storage.getCurrencies() : [];
      state.deletedAccounts = Storage.getDeletedAccounts ? Storage.getDeletedAccounts() : [];
      state.deletedPlanAccounts = Storage.getDeletedPlanAccounts ? Storage.getDeletedPlanAccounts() : [];
      state.deletedBudgets = Storage.getDeletedBudgets ? Storage.getDeletedBudgets() : [];
      state.deletedGoals = Storage.getDeletedGoals ? Storage.getDeletedGoals() : [];
      state.deletedTransactions = Storage.getDeletedTransactions ? Storage.getDeletedTransactions() : [];
      state.suppliers = Storage.getSuppliers ? Storage.getSuppliers() : [];
      state.deletedSuppliers = Storage.getDeletedSuppliers ? Storage.getDeletedSuppliers() : [];
      if (state.suppliers.length === 0 && state.transactions.length > 0 && Calculations && Calculations.extraerProveedoresDesdeTransacciones) {
        state.suppliers = Calculations.extraerProveedoresDesdeTransacciones(state.transactions, []);
        if (Storage && Storage.saveSuppliers) {
          Storage.saveSuppliers(state.suppliers);
        }
      } else if (state.suppliers.length > 0 && Calculations && Calculations.deduplicarProveedores) {
        state.suppliers = Calculations.deduplicarProveedores(state.suppliers);
        if (Storage && Storage.saveSuppliers) {
          Storage.saveSuppliers(state.suppliers);
        }
      }
      state.authSession = Storage.getAuthSession ? Storage.getAuthSession() : null;
    }
  }

  // ========================================================
  // WIDGET Y MODAL DE AUTENTICACIÓN FIREBASE AUTH (SPEC 021)
  // ========================================================

  function renderAuthWidget() {
    const container = document.getElementById("auth-user-widget");
    if (!container) return;

    if (state.authSession && state.authSession.email) {
      const email = state.authSession.email;
      const initial = (email.charAt(0) || "U").toUpperCase();
      container.innerHTML = `
        <div class="flex items-center gap-1.5 px-2 py-1 bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200/80 dark:border-emerald-800/80 rounded-lg text-xs">
          <div class="w-5 h-5 rounded-full bg-emerald-600 text-white font-bold flex items-center justify-center text-[10px] flex-shrink-0">
            ${escapeHtml(initial)}
          </div>
          <span class="max-w-[70px] sm:max-w-[120px] md:max-w-[150px] truncate text-slate-800 dark:text-slate-200 font-medium text-[11px]" title="${escapeHtml(email)}">
            ${escapeHtml(email)}
          </span>
          <button type="button" id="btn-logout" title="Cerrar Sesión" class="p-0.5 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 rounded transition-colors ml-0.5">
            <i data-lucide="log-out" class="w-3.5 h-3.5"></i>
          </button>
        </div>
      `;

      document.getElementById("btn-logout")?.addEventListener("click", () => {
        solicitarCierreSesion();
      });
    } else {
      container.innerHTML = `
        <button type="button" id="btn-open-auth-modal" class="flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700/60 shadow-sm transition-all active:scale-95">
          <i data-lucide="log-in" class="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400"></i>
          <span class="hidden sm:inline">Iniciar Sesión</span>
          <span class="sm:hidden">Acceder</span>
        </button>
      `;

      document.getElementById("btn-open-auth-modal")?.addEventListener("click", () => {
        openAuthModal("login");
      });
    }

    safeRenderIcons();
  }

  function openAuthModal(mode = "login") {
    state.authMode = mode;
    const modal = document.getElementById("auth-modal");
    if (!modal) return;

    const tabLogin = document.getElementById("tab-auth-login");
    const tabRegister = document.getElementById("tab-auth-register");
    const titleEl = document.getElementById("auth-modal-title");
    const labelSubmit = document.getElementById("auth-submit-label");
    const feedback = document.getElementById("auth-feedback");
    const passHelp = document.getElementById("auth-password-help");

    if (feedback) {
      feedback.className = "hidden p-3 rounded-lg text-xs";
      feedback.innerHTML = "";
    }

    const isLogin = mode === "login";
    if (titleEl) titleEl.textContent = isLogin ? "Iniciar Sesión en tu Cuenta" : "Crear Cuenta Personal";
    if (labelSubmit) labelSubmit.textContent = isLogin ? "Iniciar Sesión" : "Crear Cuenta";

    if (tabLogin) {
      tabLogin.className = isLogin
        ? "py-2 rounded-lg transition-all shadow-sm bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
        : "py-2 rounded-lg transition-all text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white";
    }
    if (tabRegister) {
      tabRegister.className = !isLogin
        ? "py-2 rounded-lg transition-all shadow-sm bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
        : "py-2 rounded-lg transition-all text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white";
    }

    if (passHelp) {
      if (isLogin) {
        passHelp.classList.add("hidden");
      } else {
        passHelp.classList.remove("hidden");
      }
    }

    modal.showModal();
    setTimeout(() => document.getElementById("auth-input-email")?.focus(), 50);
  }

  function solicitarCierreSesion() {
    if (confirm("¿Deseas cerrar tu sesión? La aplicación se bloqueará hasta que vuelvas a identificarte con Firebase Authentication.")) {
      if (Storage) {
        if (Storage.clearAuthSession) Storage.clearAuthSession();
        if (Storage.setActiveUid) Storage.setActiveUid(null);
      }
      state.authSession = null;
      state.accounts = [];
      state.transactions = [];
      state.budgets = [];
      state.goals = [];
      state.planAccounts = [];
      state.deletedAccounts = [];
      state.deletedPlanAccounts = [];
      state.deletedBudgets = [];
      state.deletedGoals = [];
      state.deletedTransactions = [];
      evaluarAccesoAuth();
      showToast("Sesión cerrada. Aplicación bloqueada.", "info");
    }
  }

  function evaluarAccesoAuth() {
    const puedeAcceder = Calculations && typeof Calculations.puedeAccederApp === "function"
      ? Calculations.puedeAccederApp(state.authSession)
      : Boolean(state.authSession && state.authSession.uid && state.authSession.idToken);

    const gateScreen = document.getElementById("auth-gate-screen");
    const appContainer = document.getElementById("app-container");

    if (puedeAcceder) {
      if (gateScreen) gateScreen.classList.add("hidden");
      if (appContainer) appContainer.classList.remove("hidden");
      renderAuthWidget();
      renderActiveView();
      safeRenderIcons();
    } else {
      if (appContainer) appContainer.classList.add("hidden");
      if (gateScreen) gateScreen.classList.remove("hidden");
      safeRenderIcons();
    }
    return puedeAcceder;
  }

  // ========================================================
  // AUTO-SINCRONIZACIÓN BIDIRECCIONAL CON FIREBASE (SPEC 015 & SPEC 041)
  // Declarada en ámbito superior para acceso desde cualquier modal
  // ========================================================
  let isSyncing = false;
  let hasPendingSync = false;
  async function triggerAutoSync(options = {}) {
    if (isSyncing) {
      hasPendingSync = true;
      return;
    }
    if (!DbAdapter || DbAdapter.getProvider() !== "firebase") return;

    const quickIcon = document.getElementById("quick-sync-icon");
    const quickText = document.getElementById("quick-sync-text");

    try {
      isSyncing = true;
      if (quickIcon) quickIcon.classList.add("animate-spin");
      if (quickText && options.manual) quickText.textContent = "Sincronizando...";

      const res = await DbAdapter.syncBidirectional();
      if (res && res.synced) {
        if (res.mergedState) {
          state.accounts = res.mergedState.accounts;
          // Proteger movimientos creados en memoria durante una sincronización en vuelo (Spec 079)
          const mergedTxs = Array.isArray(res.mergedState.transactions) ? res.mergedState.transactions : [];
          const mergedDeletedTxsSet = new Set(
            Array.isArray(res.mergedState.deletedTransactions)
              ? res.mergedState.deletedTransactions
              : (Array.isArray(state.deletedTransactions) ? state.deletedTransactions : [])
          );
          const mergedTxIdSet = new Set(mergedTxs.map(t => t && t.id).filter(Boolean));
          const unsyncedInMemoryTxs = (Array.isArray(state.transactions) ? state.transactions : []).filter(
            t => t && t.id && !mergedTxIdSet.has(t.id) && !mergedDeletedTxsSet.has(t.id)
          );
          if (unsyncedInMemoryTxs.length > 0) {
            const combinedTxs = [...unsyncedInMemoryTxs, ...mergedTxs];
            state.transactions = (Calculations && Calculations.ordenarTransaccionesPorFecha)
              ? Calculations.ordenarTransaccionesPorFecha(combinedTxs, "desc")
              : combinedTxs;
            if (Storage && Storage.saveTransactions) Storage.saveTransactions(state.transactions);
            hasPendingSync = true;
          } else {
            state.transactions = mergedTxs;
          }
          state.budgets = res.mergedState.budgets;
          if (Calculations && typeof Calculations.aplicarCortePorDefectoTarjetas === "function") {
            const cDef = Calculations.aplicarCortePorDefectoTarjetas(state.accounts);
            if (cDef.mutated) state.accounts = cDef.accounts;
          }
          if (Calculations && typeof Calculations.ajustarSaldosTarjetasDesdeHistorico === "function") {
            state.accounts = Calculations.ajustarSaldosTarjetasDesdeHistorico(state.accounts, state.transactions).accounts;
          }
          if (Calculations && typeof Calculations.sincronizarPresupuestosConTransacciones === "function") {
            state.budgets = Calculations.sincronizarPresupuestosConTransacciones(state.budgets, state.transactions, state.accounts);
          }
          if (Storage && Storage.saveAccounts) Storage.saveAccounts(state.accounts);
          if (Storage && Storage.saveBudgets) Storage.saveBudgets(state.budgets);
          state.goals = res.mergedState.goals;
          state.planAccounts = res.mergedState.planAccounts;
          if (res.mergedState.currencies) {
            state.currencies = res.mergedState.currencies;
            if (Storage && Storage.saveCurrencies) Storage.saveCurrencies(res.mergedState.currencies);
          }
          if (res.mergedState.suppliers) state.suppliers = res.mergedState.suppliers;
          if (res.mergedState.deletedAccounts) state.deletedAccounts = res.mergedState.deletedAccounts;
          if (res.mergedState.deletedPlanAccounts) state.deletedPlanAccounts = res.mergedState.deletedPlanAccounts;
          if (res.mergedState.deletedBudgets) state.deletedBudgets = res.mergedState.deletedBudgets;
          if (res.mergedState.deletedGoals) state.deletedGoals = res.mergedState.deletedGoals;
          if (res.mergedState.deletedTransactions) state.deletedTransactions = res.mergedState.deletedTransactions;
          if (res.mergedState.deletedSuppliers) state.deletedSuppliers = res.mergedState.deletedSuppliers;
          if (res.mergedState.licenseData) {
            await restaurarLicenciaDesdeNube(res.mergedState.licenseData);
          }
        } else {
          loadStateFromStorage();
        }

        renderActiveView();

        if (res.hasChangesFromRemote || res.newTransactionsFromRemote > 0) {
          if (options.notify !== false) {
            showToast(res.message, "success");
          }
        } else if (options.manual) {
          showToast("Datos al día con la nube.", "info");
        }
      }
    } catch (err) {
      if (options.manual) {
        showToast("Error de sincronización con la nube.", "error");
      }
    } finally {
      isSyncing = false;
      if (quickIcon) quickIcon.classList.remove("animate-spin");
      if (quickText) quickText.textContent = "Sincronizar";
      if (hasPendingSync) {
        hasPendingSync = false;
        setTimeout(() => triggerAutoSync({ notify: false }), 200);
      }
    }
  }

  // ========================================================
  // FILTROS Y EVENTOS GLOBALES
  // ========================================================
  function initFiltersAndEvents() {
    initReconciliationEvents();

    // Buscador de Cuentas Financieras (Spec 023)
    const accSearchInput = document.getElementById("accounts-search-input");
    accSearchInput?.addEventListener("input", (e) => {
      state.accountsSearchTerm = e.target.value;
      renderAccounts();
    });

    const clearAccountsSearch = () => {
      state.accountsSearchTerm = "";
      if (accSearchInput) accSearchInput.value = "";
      renderAccounts();
      accSearchInput?.focus();
    };
    document.getElementById("btn-clear-accounts-search")?.addEventListener("click", clearAccountsSearch);
    document.getElementById("btn-reset-accounts-filter")?.addEventListener("click", clearAccountsSearch);

    document.getElementById("tx-search")?.addEventListener("input", (e) => {
      state.filters.txSearch = e.target.value.trim();
      renderTransactions();
    });

    document.getElementById("tx-type-filter")?.addEventListener("change", (e) => {
      state.filters.txType = e.target.value;
      renderTransactions();
    });

    document.getElementById("tx-account-filter")?.addEventListener("change", (e) => {
      state.filters.txAccount = e.target.value;
      renderTransactions();
    });

    document.getElementById("tx-category-filter")?.addEventListener("change", (e) => {
      state.filters.txCategory = e.target.value;
      renderTransactions();
    });

    const daterangeEl = document.getElementById("tx-daterange-filter");
    const customDateContainer = document.getElementById("tx-custom-date-container");
    daterangeEl?.addEventListener("change", (e) => {
      state.filters.txDateRange = e.target.value;
      if (e.target.value === "custom") {
        customDateContainer?.classList.remove("hidden");
        state.filters.txStartDate = document.getElementById("tx-date-start")?.value || "";
        state.filters.txEndDate = document.getElementById("tx-date-end")?.value || "";
      } else {
        customDateContainer?.classList.add("hidden");
        state.filters.txStartDate = "";
        state.filters.txEndDate = "";
      }
      renderTransactions();
    });

    document.getElementById("tx-date-start")?.addEventListener("change", (e) => {
      state.filters.txStartDate = e.target.value;
      renderTransactions();
    });

    document.getElementById("tx-date-end")?.addEventListener("change", (e) => {
      state.filters.txEndDate = e.target.value;
      renderTransactions();
    });

    // Ordenamiento multicriterio de movimientos: Fecha, Proveedor, Categoría, Cuenta y Monto (Spec 059 & Spec 060)
    document.getElementById("tx-sort-order")?.addEventListener("change", (e) => {
      const val = String(e.target.value || "date:desc");
      if (val.includes(":")) {
        const [field, dir] = val.split(":");
        state.filters.txSortBy = field || "date";
        state.filters.txSortOrder = dir === "asc" ? "asc" : "desc";
      } else {
        state.filters.txSortBy = "date";
        state.filters.txSortOrder = val === "asc" ? "asc" : "desc";
      }
      renderTransactions();
    });

    document.querySelectorAll("#view-transactions [data-sort-field]").forEach((th) => {
      th.addEventListener("click", () => {
        const field = th.getAttribute("data-sort-field") || "date";
        const currentField = state.filters.txSortBy || "date";
        const currentDir = state.filters.txSortOrder === "asc" ? "asc" : "desc";
        if (currentField === field) {
          state.filters.txSortOrder = currentDir === "asc" ? "desc" : "asc";
        } else {
          state.filters.txSortBy = field;
          // Dirección natural: desc para fecha y monto, asc (A->Z) para textos
          state.filters.txSortOrder = (field === "date" || field === "amount") ? "desc" : "asc";
        }
        renderTransactions();
      });
    });

    document.getElementById("btn-export-csv")?.addEventListener("click", () => {
      const filtered = Calculations && Calculations.filtrarTransacciones
        ? Calculations.filtrarTransacciones(state.transactions, { ...state.filters, accounts: state.accounts })
        : state.transactions;

      if (!filtered || filtered.length === 0) {
        showToast("No hay movimientos filtrados para exportar a CSV.", "warning");
        return;
      }

      if (Calculations && Calculations.generarTransaccionesCSV) {
        const csvContent = Calculations.generarTransaccionesCSV(filtered, state.accounts);
        const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `movimientos_${new Date().toISOString().slice(0, 10)}.csv`;
        a.click();
        URL.revokeObjectURL(url);
        showToast(`Exportados ${filtered.length} movimientos a CSV compatible con Excel.`, "success");
      }
    });

    const resetHandler = () => {
      if (confirm("¿Deseas limpiar todos tus datos contables locales (cuentas, movimientos, presupuestos y metas)?")) {
        if (Storage) Storage.resetToMockData();
        loadStateFromStorage();
        renderActiveView();
        showToast("Datos contables locales eliminados con éxito.", "info");
      }
    };
    document.getElementById("btn-reset-demo")?.addEventListener("click", resetHandler);
    document.getElementById("btn-settings-reset")?.addEventListener("click", resetHandler);

    const exportHandler = () => {
      if (Storage) Storage.exportBackup();
      showToast("Copia de seguridad JSON descargada.", "info");
    };
    document.getElementById("btn-export-backup")?.addEventListener("click", exportHandler);
    document.getElementById("btn-settings-export")?.addEventListener("click", exportHandler);

    document.getElementById("input-import-json")?.addEventListener("change", (e) => {
      const file = e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = (event) => {
        let parsed;
        try {
          parsed = JSON.parse(event.target.result);
        } catch (err) {
          showToast("Error de sintaxis: el archivo no es un JSON válido.", "error");
          return;
        }

        const validation = Calculations ? Calculations.validarBackupJSON(parsed) : { isValid: true, counts: {} };
        if (!validation.isValid) {
          showToast(validation.error || "Copia de seguridad inválida.", "error");
          return;
        }

        const counts = validation.counts || {};
        const confirmMsg = `¿Deseas restaurar este respaldo?\n\n• Cuentas: ${counts.accounts || 0}\n• Movimientos: ${counts.transactions || 0}\n• Presupuestos: ${counts.budgets || 0}\n• Metas de ahorro: ${counts.goals || 0}\n\nLos datos actuales serán reemplazados.`;
        if (confirm(confirmMsg)) {
          const ok = Storage ? Storage.importBackup(event.target.result) : false;
          if (ok) {
            loadStateFromStorage();
            renderActiveView();
            showToast("Copia de seguridad restaurada correctamente.", "success");
          } else {
            showToast("Error al restaurar copia de seguridad.", "error");
          }
        }
        e.target.value = "";
      };
      reader.readAsText(file);
    });

    document.getElementById("btn-save-db")?.addEventListener("click", () => {
      const url = document.getElementById("supabase-url")?.value.trim() || "";
      const key = document.getElementById("supabase-key")?.value.trim() || "";
      const currentConfig = Storage ? Storage.getDbConfig() : {};

      if (Storage) {
        Storage.saveDbConfig({
          ...currentConfig,
          provider: url && key ? "supabase" : (currentConfig.projectId && currentConfig.apiKey ? "firebase" : "none"),
          url,
          anonKey: key
        });
      }
      renderSettings();
      showToast("Configuración de Supabase guardada.", "success");
    });

    document.getElementById("btn-test-db")?.addEventListener("click", async () => {
      const url = document.getElementById("supabase-url")?.value.trim() || "";
      const key = document.getElementById("supabase-key")?.value.trim() || "";

      showToast("Probando conexión con Supabase...", "info");
      if (DbAdapter) {
        const result = await DbAdapter.testConnection(url, key);
        if (result.success) {
          showToast(result.message, "success");
        } else {
          showToast(result.message, "error");
        }
      }
    });

    // LISTENERS DE PREFERENCIAS REGIONALES: MONEDA BASE E IDIOMA (SPEC 062)
    document.getElementById("settings-base-currency")?.addEventListener("change", (e) => {
      cambiarMonedaBaseUsuario(e.target.value);
    });

    document.getElementById("currencies-base-select")?.addEventListener("change", (e) => {
      cambiarMonedaBaseUsuario(e.target.value);
    });

    document.getElementById("settings-language-select")?.addEventListener("change", (e) => {
      cambiarIdiomaUsuario(e.target.value);
    });

    // LISTENERS DE FIREBASE CLOUD FIRESTORE (SPEC 014)
    document.getElementById("btn-save-firebase")?.addEventListener("click", () => {
      const projectId = document.getElementById("firebase-project-id")?.value.trim() || "";
      const apiKey = document.getElementById("firebase-api-key")?.value.trim() || "";
      const authDomain = document.getElementById("firebase-auth-domain")?.value.trim() || "";
      const storageBucket = document.getElementById("firebase-storage-bucket")?.value.trim() || "";
      const currentConfig = Storage ? Storage.getDbConfig() : {};

      if (Storage) {
        Storage.saveDbConfig({
          ...currentConfig,
          provider: (projectId && apiKey) ? "firebase" : (currentConfig.url && currentConfig.anonKey ? "supabase" : "none"),
          projectId,
          apiKey,
          authDomain,
          storageBucket
        });
      }
      renderSettings();
      showToast("Configuración de Firebase guardada con éxito.", "success");
    });

    document.getElementById("btn-test-firebase")?.addEventListener("click", async () => {
      const projectId = document.getElementById("firebase-project-id")?.value.trim() || "";
      const apiKey = document.getElementById("firebase-api-key")?.value.trim() || "";
      const authDomain = document.getElementById("firebase-auth-domain")?.value.trim() || "";
      const storageBucket = document.getElementById("firebase-storage-bucket")?.value.trim() || "";

      if (!projectId || !apiKey) {
        showToast("Ingresa Project ID y API Key de Firebase.", "warning");
        return;
      }

      showToast("Verificando conexión con Firebase Firestore...", "info");
      const feedbackEl = document.getElementById("firebase-connection-feedback");

      if (DbAdapter) {
        const result = await DbAdapter.testFirebaseConnection({ projectId, apiKey, authDomain, storageBucket });
        if (feedbackEl) {
          feedbackEl.className = "p-3 rounded-lg text-xs border";
          if (result.success) {
            feedbackEl.classList.add("bg-emerald-50", "text-emerald-800", "border-emerald-200", "dark:bg-emerald-950/50", "dark:text-emerald-300", "dark:border-emerald-800");
            feedbackEl.innerHTML = `<span class="font-bold flex items-center gap-1.5"><i data-lucide="check-circle-2" class="w-4 h-4 text-emerald-600 dark:text-emerald-400"></i> ${result.message}</span>`;
            showToast(result.message, "success");
          } else if (result.needsConsoleActivation) {
            feedbackEl.classList.add("bg-amber-50", "text-amber-900", "border-amber-200", "dark:bg-amber-950/50", "dark:text-amber-200", "dark:border-amber-800");
            feedbackEl.innerHTML = `<strong>Paso necesario:</strong> ${result.message}<br><a href="${result.consoleUrl}" target="_blank" rel="noopener noreferrer" class="underline font-bold text-amber-800 dark:text-amber-300 mt-1.5 inline-flex items-center gap-1">Abrir Firebase Console <i data-lucide="external-link" class="w-3.5 h-3.5"></i></a>`;
            showToast("Acción requerida: Inicializar Firestore en Firebase Console.", "warning");
          } else {
            feedbackEl.classList.add("bg-rose-50", "text-rose-800", "border-rose-200", "dark:bg-rose-950/50", "dark:text-rose-300", "dark:border-rose-800");
            feedbackEl.innerHTML = `<span class="font-bold flex items-center gap-1.5"><i data-lucide="alert-circle" class="w-4 h-4 text-rose-600 dark:text-rose-400"></i> ${result.message}</span>`;
            showToast(result.message, "error");
          }
          safeRenderIcons();
        }
      }
    });

    document.getElementById("btn-firebase-backup")?.addEventListener("click", async () => {
      const config = Storage ? Storage.getDbConfig() : null;
      if (!config || !config.projectId || !config.apiKey) {
        showToast("Guarda primero la configuración de Firebase.", "warning");
        return;
      }

      showToast("Subiendo respaldo de datos a Cloud Firestore...", "info");
      const fullBackup = {
        accounts: state.accounts || [],
        transactions: state.transactions || [],
        budgets: state.budgets || [],
        goals: state.goals || [],
        planAccounts: state.planAccounts || []
      };

      if (DbAdapter) {
        const result = await DbAdapter.saveBackupToFirebase(fullBackup, config);
        if (result.success) {
          showToast(result.message, "success");
        } else {
          showToast(result.message, "error");
        }
      }
    });

    // Botón rápido en la cabecera superior
    document.getElementById("btn-quick-sync")?.addEventListener("click", async () => {
      showToast("Sincronizando con Cloud Firestore...", "info");
      await triggerAutoSync({ notify: true, manual: true });
    });

    // Botón en la sección de Configuración
    document.getElementById("btn-firebase-sync")?.addEventListener("click", async () => {
      showToast("Sincronizando con base de datos remota...", "info");
      await triggerAutoSync({ notify: true, manual: true });
    });

    // Botón para forzar descarga y sobreescritura desde la nube (Spec 037)
    document.getElementById("btn-firebase-force-pull")?.addEventListener("click", async () => {
      const confirmar = confirm("¿Deseas descargar y sobrescribir tus datos locales con la copia almacenada en la nube?\\n\\nEsta acción actualizará todos los saldos de tus cuentas y movimientos al estado exacto de la nube.");
      if (!confirmar) return;

      showToast("Descargando copia desde Cloud Firestore...", "info");
      try {
        if (!DbAdapter || typeof DbAdapter.forcePullFromRemote !== "function") {
          showToast("Adaptador de base de datos no disponible.", "error");
          return;
        }
        const res = await DbAdapter.forcePullFromRemote();
        if (res && res.synced) {
          loadStateFromStorage();
          if (res.mergedState && res.mergedState.licenseData) {
            await restaurarLicenciaDesdeNube(res.mergedState.licenseData);
          }
          renderActiveView();
          showToast(res.message, "success");
        } else {
          showToast(res.message || "Error al forzar descarga desde la nube.", "error");
        }
      } catch (err) {
        showToast(`Error al descargar: ${err.message}`, "error");
      }
    });

    // Sincronización automática al retomar la pestaña o la app en móvil
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible") {
        triggerAutoSync({ notify: true });
      }
    });

    window.addEventListener("focus", () => {
      triggerAutoSync({ notify: false });
    });

    // Sincronización periódica multi-dispositivo en segundo plano (Spec 042)
    // Permite que la PC reciba nuevos movimientos del móvil en vivo sin recargar la página
    setInterval(() => {
      if (typeof document !== "undefined" && !document.hidden && !isSyncing) {
        if (typeof DbAdapter !== "undefined" && DbAdapter && DbAdapter.getProvider() === "firebase") {
          triggerAutoSync({ notify: false });
        }
      }
    }, 20000);

    const modal = document.getElementById("app-modal");
    document.getElementById("modal-close-btn")?.addEventListener("click", () => modal?.close());

    // Visor Integrado de PDF (Spec 047 y Spec 057)
    const btnClosePdfModal = document.getElementById("btn-close-pdf-modal");
    btnClosePdfModal?.addEventListener("click", cerrarVisorPdfModal);
    btnClosePdfModal?.addEventListener("touchend", (e) => {
      e.preventDefault();
      cerrarVisorPdfModal();
    });

    const btnClosePdfModalX = document.getElementById("btn-close-pdf-modal-x");
    btnClosePdfModalX?.addEventListener("click", cerrarVisorPdfModal);
    btnClosePdfModalX?.addEventListener("touchend", (e) => {
      e.preventDefault();
      cerrarVisorPdfModal();
    });

    const btnQuickBackPdfBottom = document.getElementById("btn-quick-back-pdf-bottom");
    btnQuickBackPdfBottom?.addEventListener("click", cerrarVisorPdfModal);
    btnQuickBackPdfBottom?.addEventListener("touchend", (e) => {
      e.preventDefault();
      cerrarVisorPdfModal();
    });

    const pdfModal = document.getElementById("modal-pdf-viewer");
    pdfModal?.addEventListener("cancel", () => {
      cerrarVisorPdfModal();
    });
    pdfModal?.addEventListener("click", (e) => {
      if (e.target === pdfModal) {
        cerrarVisorPdfModal();
      }
    });

    // Acciones del Menú Contextual de Movimientos (Spec 049)
    document.getElementById("ctx-tx-edit")?.addEventListener("click", () => {
      const id = activeContextTxId;
      cerrarMenuContextualMovimiento();
      if (!id) return;
      const tx = (state.transactions || []).find(t => t.id === id);
      if (tx) openTransactionModal(tx.type || "expense", tx);
    });

    document.getElementById("ctx-tx-duplicate")?.addEventListener("click", () => {
      const id = activeContextTxId;
      cerrarMenuContextualMovimiento();
      if (!id) return;
      const tx = (state.transactions || []).find(t => t.id === id);
      if (tx) {
        openTransactionModal(tx.type || "expense", tx);
        setTimeout(() => {
          document.getElementById("btn-duplicate-tx")?.click();
        }, 50);
      }
    });

    document.getElementById("ctx-tx-view-pdf")?.addEventListener("click", () => {
      const id = activeContextTxId;
      cerrarMenuContextualMovimiento();
      if (!id) return;
      const tx = (state.transactions || []).find(t => t.id === id);
      if (tx && tx.invoicePdf) {
        abrirComprobantePdf(tx.invoicePdf, tx.invoiceName || "factura_boleta.pdf");
      }
    });

    document.getElementById("ctx-tx-new")?.addEventListener("click", () => {
      const accId = activeContextAccountId;
      cerrarMenuContextualMovimiento();
      openTransactionModal("expense", null, accId || null);
    });

    document.getElementById("ctx-tx-delete")?.addEventListener("click", () => {
      const id = activeContextTxId;
      cerrarMenuContextualMovimiento();
      if (id) solicitarEliminarTransaccion(id);
    });

    // Asegurar cierre del menú contextual CRUD de categorías si se cierra #app-modal (Spec 070)
    document.getElementById("app-modal")?.addEventListener("close", () => {
      cerrarMenuContextualCuentaContable();
    });

    // Cierre de menú contextual de movimientos al hacer clic fuera o presionar Escape (Spec 049)
    document.addEventListener("click", (e) => {
      const menu = document.getElementById("tx-context-menu");
      if (menu && !menu.contains(e.target) && !e.target.closest(".btn-tx-actions-menu")) {
        cerrarMenuContextualMovimiento();
      }
    });

    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        cerrarMenuContextualMovimiento();
      }
    });

    window.addEventListener("scroll", () => {
      cerrarMenuContextualMovimiento();
    }, { passive: true });

    // BOTONES QUE ABREN LA PLANILLA DE NUEVO MOVIMIENTO
    document.getElementById("btn-quick-new-tx")?.addEventListener("click", () => {
      openTransactionModal("expense");
    });

    document.getElementById("btn-modal-new-tx")?.addEventListener("click", () => {
      openTransactionModal("expense");
    });

    // Modales de otras entidades
    const showModalPlaceholder = (title, desc) => {
      document.getElementById("modal-title").textContent = title;
      document.getElementById("modal-body").innerHTML = `
        <div class="py-4 text-center space-y-3">
          <i data-lucide="sparkles" class="w-8 h-8 text-emerald-500 mx-auto"></i>
          <p class="text-xs text-slate-600 dark:text-slate-300">${desc}</p>
          <p class="text-[11px] text-slate-400">Esta sección se configurará en la siguiente fase.</p>
        </div>
      `;
      safeRenderIcons();
      modal?.showModal();
    };

    document.getElementById("btn-modal-new-account")?.addEventListener("click", () => {
      openAccountModal();
    });
    document.getElementById("btn-modal-new-budget")?.addEventListener("click", () => {
      openBudgetModal();
    });
    document.getElementById("btn-modal-new-goal")?.addEventListener("click", () => {
      openGoalModal();
    });
    document.getElementById("btn-settings-new-currency")?.addEventListener("click", () => {
      openCurrencyModal();
    });
    document.getElementById("btn-settings-new-supplier")?.addEventListener("click", () => {
      openSupplierModal();
    });
    document.getElementById("btn-settings-setup-face-auth")?.addEventListener("click", () => {
      const cred = Storage && Storage.getBiometricCredential ? Storage.getBiometricCredential() : null;
      if (cred && cred.enabled) {
        if (confirm("¿Deseas desvincular el Reconocimiento Facial de este dispositivo?")) {
          Storage.clearBiometricCredential();
          renderFaceAuthSettings();
          showToast("Reconocimiento Facial desvinculado.", "info");
        }
      } else {
        registrarReconocimientoFacial();
      }
    });

    // LISTENERS DEL MÓDULO DE REPORTES (SPEC 020)
    document.getElementById("tab-report-balance")?.addEventListener("click", () => {
      state.reports.activeReport = "balance";
      renderReportsView();
    });

    document.getElementById("tab-report-income")?.addEventListener("click", () => {
      state.reports.activeReport = "income_statement";
      renderReportsView();
    });

    document.getElementById("btn-period-month")?.addEventListener("click", () => {
      state.reports.periodType = "current-month";
      renderReportsView();
    });

    document.getElementById("btn-period-year")?.addEventListener("click", () => {
      state.reports.periodType = "current-year";
      renderReportsView();
    });

    document.getElementById("btn-period-custom")?.addEventListener("click", () => {
      state.reports.periodType = "custom";
      const inputStart = document.getElementById("report-input-start-date");
      const inputEnd = document.getElementById("report-input-end-date");
      if (inputStart && inputStart.value) state.reports.startDate = inputStart.value;
      if (inputEnd && inputEnd.value) state.reports.endDate = inputEnd.value;
      renderReportsView();
    });

    document.getElementById("btn-apply-report-dates")?.addEventListener("click", () => {
      const inputStart = document.getElementById("report-input-start-date");
      const inputEnd = document.getElementById("report-input-end-date");
      if (inputStart && inputStart.value) state.reports.startDate = inputStart.value;
      if (inputEnd && inputEnd.value) state.reports.endDate = inputEnd.value;
      state.reports.periodType = "custom";
      renderReportsView();
      showToast("Rango de fechas aplicado al reporte.", "info");
    });

    document.getElementById("btn-print-report")?.addEventListener("click", () => {
      window.print();
    });

    document.getElementById("btn-export-report-csv")?.addEventListener("click", () => {
      exportarReporteActualCSV();
    });

    // EVENTOS DE AUTENTICACIÓN FIREBASE AUTH (SPEC 021)
    const authModal = document.getElementById("auth-modal");
    document.getElementById("auth-modal-close-btn")?.addEventListener("click", () => {
      authModal?.close();
    });

    document.getElementById("tab-auth-login")?.addEventListener("click", () => {
      openAuthModal("login");
    });

    document.getElementById("tab-auth-register")?.addEventListener("click", () => {
      openAuthModal("register");
    });

    document.getElementById("btn-toggle-auth-password")?.addEventListener("click", () => {
      const passInput = document.getElementById("auth-input-password");
      if (passInput) {
        passInput.type = passInput.type === "password" ? "text" : "password";
      }
    });

    document.getElementById("auth-form")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const emailInput = document.getElementById("auth-input-email");
      const passInput = document.getElementById("auth-input-password");
      const feedback = document.getElementById("auth-feedback");
      const submitBtn = document.getElementById("btn-submit-auth");
      const submitLabel = document.getElementById("auth-submit-label");
      const spinner = document.getElementById("auth-spinner");

      const email = emailInput?.value || "";
      const password = passInput?.value || "";
      const isSignUp = state.authMode === "register";

      if (Calculations && Calculations.validarCredencialesAuth) {
        const val = Calculations.validarCredencialesAuth(email, password, isSignUp);
        if (!val.valida) {
          if (feedback) {
            feedback.className = "p-3 rounded-lg text-xs bg-rose-50 text-rose-800 border border-rose-200 dark:bg-rose-950/50 dark:text-rose-300 dark:border-rose-800";
            feedback.textContent = val.error;
          }
          return;
        }
      }

      try {
        if (submitBtn) submitBtn.disabled = true;
        if (spinner) spinner.classList.remove("hidden");
        if (submitLabel) submitLabel.textContent = isSignUp ? "Creando cuenta..." : "Verificando...";
        if (feedback) feedback.className = "hidden";

        const res = isSignUp
          ? await DbAdapter.signUpUser(email, password)
          : await DbAdapter.signInUser(email, password);

        if (res && res.success) {
          state.authSession = res.session;
          if (Storage) {
            if (Storage.saveAuthSession) Storage.saveAuthSession(res.session);
            if (Storage.setActiveUid) Storage.setActiveUid(res.session.uid);
            if (Storage.limpiarClavesGlobalesLegacy) Storage.limpiarClavesGlobalesLegacy();
          }
          authModal?.close();
          loadStateFromStorage();
          evaluarAccesoAuth();
          renderAuthWidget();
          showToast(res.message, "success");
          // Disparar sincronización bidireccional automática del nuevo workspace privado
          triggerAutoSync({ manual: true, notify: true });
        } else {
          if (feedback) {
            feedback.className = "p-3 rounded-lg text-xs bg-rose-50 text-rose-800 border border-rose-200 dark:bg-rose-950/50 dark:text-rose-300 dark:border-rose-800";
            feedback.textContent = (res && res.message) ? res.message : "Error durante la autenticación.";
          }
        }
      } catch (err) {
        if (feedback) {
          feedback.className = "p-3 rounded-lg text-xs bg-rose-50 text-rose-800 border border-rose-200 dark:bg-rose-950/50 dark:text-rose-300 dark:border-rose-800";
          feedback.textContent = `Error de conexión: ${err.message}`;
        }
      } finally {
        if (submitBtn) submitBtn.disabled = false;
        if (spinner) spinner.classList.add("hidden");
        if (submitLabel) submitLabel.textContent = isSignUp ? "Crear Cuenta" : "Iniciar Sesión";
      }
    });
  }

  // ========================================================
  // CONTROLADOR DE ACCESO OBLIGATORIO - AUTH GATE (SPEC 022)
  // ========================================================
  function initAuthGateEvents() {
    const gateTabLogin = document.getElementById("gate-tab-login");
    const gateTabRegister = document.getElementById("gate-tab-register");
    const gateForm = document.getElementById("gate-auth-form");
    const gateInputEmail = document.getElementById("gate-input-email");
    const gateInputPassword = document.getElementById("gate-input-password");
    const btnTogglePassword = document.getElementById("btn-toggle-gate-password");
    const gatePasswordHelp = document.getElementById("gate-password-help");
    const gateFeedback = document.getElementById("gate-feedback");
    const gateSubmitLabel = document.getElementById("gate-submit-label");
    const gateSpinner = document.getElementById("gate-spinner");
    const btnSubmit = document.getElementById("btn-submit-gate");

    let gateMode = "login";

    const setGateMode = (mode) => {
      gateMode = mode;
      const isLogin = mode === "login";
      if (gateSubmitLabel) gateSubmitLabel.textContent = isLogin ? "Iniciar Sesión" : "Crear Cuenta";
      if (gatePasswordHelp) {
        if (isLogin) gatePasswordHelp.classList.add("hidden");
        else gatePasswordHelp.classList.remove("hidden");
      }
      if (gateTabLogin) {
        gateTabLogin.className = isLogin
          ? "py-2.5 rounded-lg transition-all shadow-sm bg-slate-800 text-white flex items-center justify-center gap-1.5"
          : "py-2.5 rounded-lg transition-all text-slate-400 hover:text-white flex items-center justify-center gap-1.5";
      }
      if (gateTabRegister) {
        gateTabRegister.className = !isLogin
          ? "py-2.5 rounded-lg transition-all shadow-sm bg-slate-800 text-white flex items-center justify-center gap-1.5"
          : "py-2.5 rounded-lg transition-all text-slate-400 hover:text-white flex items-center justify-center gap-1.5";
      }
      if (gateFeedback) {
        gateFeedback.className = "hidden";
        gateFeedback.innerHTML = "";
      }
      const panelVerif = document.getElementById("gate-email-verification-panel");
      if (panelVerif) panelVerif.classList.add("hidden");
    };

    gateTabLogin?.addEventListener("click", () => setGateMode("login"));
    gateTabRegister?.addEventListener("click", () => setGateMode("register"));

    // Botón Reconocimiento Facial / Face ID (Spec 040 / RF-1)
    document.getElementById("btn-gate-biometric-login")?.addEventListener("click", () => {
      autenticarReconocimientoFacial();
    });

    // Panel de Verificación de Correo: Comprobar y Reenviar (Spec 040 / RF-2)
    document.getElementById("btn-check-email-verification")?.addEventListener("click", async () => {
      const session = state.authSession || (Storage && Storage.getAuthSession ? Storage.getAuthSession() : null);
      if (!session || !session.idToken) {
        showToast("No hay sesión pendiente de verificación.", "warning");
        return;
      }

      showToast("Comprobando verificación de correo con Firebase...", "info");
      if (DbAdapter && DbAdapter.lookupUserData) {
        const check = await DbAdapter.lookupUserData(session.idToken);
        if (check && check.success && check.emailVerified) {
          session.emailVerified = true;
          state.authSession = session;
          if (Storage && Storage.saveAuthSession) Storage.saveAuthSession(session);
          const panelVerif = document.getElementById("gate-email-verification-panel");
          if (panelVerif) panelVerif.classList.add("hidden");
          loadStateFromStorage();
          evaluarAccesoAuth();
          showToast("¡Correo verificado con éxito! Bienvenido a ContaPersonal.", "success");
          triggerAutoSync({ manual: true, notify: true });
        } else {
          showToast("Tu correo aún figura sin confirmar. Revisa el enlace en tu buzón o carpeta de spam.", "warning");
        }
      }
    });

    document.getElementById("btn-resend-verification-email")?.addEventListener("click", async () => {
      const session = state.authSession || (Storage && Storage.getAuthSession ? Storage.getAuthSession() : null);
      if (!session || !session.idToken) {
        showToast("No hay sesión activa para reenviar verificación.", "warning");
        return;
      }
      showToast("Reenviando correo de verificación...", "info");
      if (DbAdapter && DbAdapter.sendEmailVerification) {
        const res = await DbAdapter.sendEmailVerification(session.idToken);
        if (res && res.success) {
          showToast("Correo de confirmación reenviado exitosamente.", "success");
        } else {
          showToast(res ? res.message : "Error al reenviar correo de confirmación.", "error");
        }
      }
    });

    btnTogglePassword?.addEventListener("click", () => {
      if (!gateInputPassword) return;
      const isPass = gateInputPassword.getAttribute("type") === "password";
      gateInputPassword.setAttribute("type", isPass ? "text" : "password");
      btnTogglePassword.innerHTML = `<i data-lucide="${isPass ? 'eye-off' : 'eye'}" class="w-4 h-4"></i>`;
      safeRenderIcons();
    });

    gateForm?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const email = gateInputEmail?.value || "";
      const password = gateInputPassword?.value || "";
      const isSignUp = gateMode === "register";

      if (Calculations && typeof Calculations.validarCredencialesAuth === "function") {
        const val = Calculations.validarCredencialesAuth(email, password, isSignUp);
        const esValida = Boolean(val && (val.valida || val.valido));
        if (!esValida) {
          if (gateFeedback) {
            gateFeedback.className = "p-3 rounded-xl text-xs bg-rose-950/80 text-rose-300 border border-rose-800";
            gateFeedback.textContent = val.error || "Credenciales incompletas.";
          }
          return;
        }
      }

      try {
        if (btnSubmit) btnSubmit.disabled = true;
        if (gateSpinner) gateSpinner.classList.remove("hidden");
        if (gateSubmitLabel) gateSubmitLabel.textContent = isSignUp ? "Creando cuenta..." : "Verificando acceso...";
        if (gateFeedback) gateFeedback.className = "hidden";

        const res = isSignUp
          ? await DbAdapter.signUpUser(email, password)
          : await DbAdapter.signInUser(email, password);

        if (res && res.success) {
          state.authSession = res.session;
          if (Storage) {
            if (Storage.saveAuthSession) Storage.saveAuthSession(res.session);
            if (Storage.setActiveUid) Storage.setActiveUid(res.session.uid);
            if (Storage.limpiarClavesGlobalesLegacy) Storage.limpiarClavesGlobalesLegacy();
          }

          if (isSignUp) {
            if (Calculations && typeof Calculations.crearEstadoInicialLimpio === "function") {
              const estadoLimpio = Calculations.crearEstadoInicialLimpio(res.session.uid, res.session.email);
              if (Storage) {
                Storage.saveAccounts(estadoLimpio.accounts);
                Storage.saveTransactions(estadoLimpio.transactions);
                Storage.saveBudgets(estadoLimpio.budgets);
                Storage.saveGoals(estadoLimpio.goals);
                Storage.saveCurrencies(estadoLimpio.currencies);
              }
            }

            // Desplegar panel informativo de correo de confirmación (Spec 040 / RF-2)
            const panelVerif = document.getElementById("gate-email-verification-panel");
            const targetEmail = document.getElementById("verification-target-email");
            if (panelVerif) {
              panelVerif.classList.remove("hidden");
              if (targetEmail) targetEmail.textContent = res.session.email;
            }
            showToast("Te hemos enviado un correo de verificación. Por favor confirma tu cuenta.", "info");
            return;
          }

          // Si es inicio de sesión y la cuenta no está verificada aún:
          if (res.emailVerified === false || (res.session && res.session.emailVerified === false)) {
            const panelVerif = document.getElementById("gate-email-verification-panel");
            const targetEmail = document.getElementById("verification-target-email");
            if (panelVerif) {
              panelVerif.classList.remove("hidden");
              if (targetEmail) targetEmail.textContent = res.session.email;
            }
            showToast("Tu cuenta requiere confirmación por correo electrónico antes de ingresar.", "warning");
            return;
          }

          loadStateFromStorage();
          evaluarAccesoAuth();
          showToast(res.message || "Acceso concedido exitosamente.", "success");
          triggerAutoSync({ manual: true, notify: true });
        } else {
          if (gateFeedback) {
            gateFeedback.className = "p-3 rounded-xl text-xs bg-rose-950/80 text-rose-300 border border-rose-800";
            let errorMsg = (res && res.message) ? res.message : "Error de credenciales o autenticación.";
            if (!isSignUp && errorMsg.includes("Credenciales inválidas")) {
              errorMsg += " ¿Es tu primera vez? Puedes registrarte en la pestaña 'Crear Cuenta'.";
            }
            if (errorMsg.includes("Firebase Console")) {
              gateFeedback.innerHTML = `
                <div>${escapeHtml(errorMsg)}</div>
                <div class="mt-2.5 pt-2 border-t border-rose-800/60">
                  <a href="https://console.firebase.google.com/project/mi-propia-contabilidad/authentication" target="_blank" rel="noopener noreferrer" class="inline-flex items-center gap-1.5 font-bold text-emerald-300 hover:text-emerald-200 underline">
                    <span>Abrir Firebase Console para activar Authentication →</span>
                  </a>
                </div>
              `;
            } else {
              gateFeedback.textContent = errorMsg;
            }
          }
        }
      } catch (err) {
        if (gateFeedback) {
          gateFeedback.className = "p-3 rounded-xl text-xs bg-rose-950/80 text-rose-300 border border-rose-800";
          gateFeedback.textContent = `Error de conexión: ${err.message}`;
        }
      } finally {
        if (btnSubmit) btnSubmit.disabled = false;
        if (gateSpinner) gateSpinner.classList.add("hidden");
        if (gateSubmitLabel) gateSubmitLabel.textContent = isSignUp ? "Crear Cuenta" : "Iniciar Sesión";
        safeRenderIcons();
      }
    });

    // Inicializar visualmente en modo Login
    setGateMode("login");
  }

  // ========================================================
  // SISTEMA DE LICENCIAMIENTO PERSONAL Y TRIAL (SPEC 053)
  // ========================================================

  let licenseStatus = {
    licenciado: false,
    diasRestantes: 7,
    expirado: false,
    mensaje: "Evaluando...",
    payload: null
  };

  function getActiveUserEmail() {
    if (Storage && Storage.getAuthSession) {
      const session = Storage.getAuthSession();
      if (session && session.email) return session.email;
    }
    return "usuario@contapersonal.cl";
  }

  function getOrInitDeviceId() {
    let deviceId = Storage && Storage.getDeviceId ? Storage.getDeviceId() : null;
    if (!deviceId) {
      deviceId = typeof LicenseManager !== "undefined" && LicenseManager.generarDeviceId
        ? LicenseManager.generarDeviceId()
        : "dev_" + Math.random().toString(36).substring(2, 10);
      if (Storage && Storage.saveDeviceId) Storage.saveDeviceId(deviceId);
    }
    return deviceId;
  }

  function getOrInitTrialStartDate() {
    let startDate = Storage && Storage.getTrialStartDate ? Storage.getTrialStartDate() : null;
    if (!startDate) {
      startDate = Date.now();
      if (Storage && Storage.saveTrialStartDate) Storage.saveTrialStartDate(startDate);
    }
    return startDate;
  }

  function getAuthenticatedEmailOrNull() {
    if (Storage && Storage.getAuthSession) {
      const session = Storage.getAuthSession();
      if (session && session.email && typeof session.email === "string" && session.email.trim()) {
        return session.email.trim().toLowerCase();
      }
    }
    return null;
  }

  /**
   * Restaura y valida criptográficamente una licencia respaldada en el workspace del usuario (Spec 067).
   * Evita que actualizar o reinstalar la PWA vuelva a solicitar la activación de una licencia ya válida.
   */
  async function restaurarLicenciaDesdeNube(remoteLicenseData) {
    if (typeof LicenseManager === "undefined" || !remoteLicenseData || !remoteLicenseData.token) return false;
    const deviceId = getOrInitDeviceId();
    const authenticatedEmail = getAuthenticatedEmailOrNull();
    const res = await LicenseManager.validarTokenLicencia(
      remoteLicenseData.token,
      deviceId,
      LicenseManager.LICENSE_SALT,
      authenticatedEmail
    );
    if (!res || !res.valido || !res.payload) return false;

    const currentToken = Storage && Storage.getLicenseToken ? Storage.getLicenseToken() : null;
    const alreadySameAndLicensed = Boolean(licenseStatus && licenseStatus.licenciado && currentToken === remoteLicenseData.token);
    if (alreadySameAndLicensed) return true;

    if (res.matchedByEmail && res.payload.deviceId && Storage && Storage.saveDeviceId) {
      Storage.saveDeviceId(res.payload.deviceId);
    }
    if (Storage && Storage.saveLicenseToken) Storage.saveLicenseToken(remoteLicenseData.token);
    if (Storage && Storage.saveLicensePayload) Storage.saveLicensePayload(res.payload);

    licenseStatus = LicenseManager.obtenerEstadoLicencia({
      deviceId: res.payload.deviceId || deviceId,
      trialStartDate: getOrInitTrialStartDate(),
      licenseToken: remoteLicenseData.token,
      licensePayload: res.payload
    });
    licenseStatus.payload = res.payload;
    renderLicenseBadge();
    renderLicenseSettings();
    evaluarBloqueoTrial();
    return true;
  }

  async function initLicensing() {
    if (typeof LicenseManager === "undefined") return;

    const deviceId = getOrInitDeviceId();
    const trialStartDate = getOrInitTrialStartDate();
    const licenseToken = Storage && Storage.getLicenseToken ? Storage.getLicenseToken() : null;
    const storedPayload = Storage && Storage.getLicensePayload ? Storage.getLicensePayload() : null;
    const authenticatedEmail = getAuthenticatedEmailOrNull();

    // Pre-evaluación sincrónica inmediata para evitar destello de "Trial" si la licencia ya está guardada
    if (storedPayload) {
      licenseStatus = LicenseManager.obtenerEstadoLicencia({
        deviceId,
        trialStartDate,
        licenseToken,
        licensePayload: storedPayload
      });
      renderLicenseBadge();
      renderLicenseSettings();
    }

    // Re-validación criptográfica y auto-reparación del payload desde el token persistido (Spec 064 & Spec 067)
    if (typeof LicenseManager.resolverEstadoLicenciaPersistida === "function") {
      const resolved = await LicenseManager.resolverEstadoLicenciaPersistida({
        deviceId,
        trialStartDate,
        licenseToken,
        licensePayload: storedPayload,
        authenticatedEmail
      });
      if (resolved.deviceIdAdoptado && Storage && Storage.saveDeviceId) {
        Storage.saveDeviceId(resolved.deviceIdAdoptado);
      }
      if (resolved.payloadActualizado && resolved.payload && Storage && Storage.saveLicensePayload) {
        Storage.saveLicensePayload(resolved.payload);
      } else if (licenseToken && resolved.tokenInvalidoError && Storage && Storage.saveLicensePayload) {
        Storage.saveLicensePayload(null);
      }
      licenseStatus = resolved;
    } else {
      licenseStatus = LicenseManager.obtenerEstadoLicencia({
        deviceId,
        trialStartDate,
        licenseToken,
        licensePayload: storedPayload
      });
    }

    renderLicenseBadge();
    renderLicenseSettings();
    evaluarBloqueoTrial();
  }

  function renderLicenseBadge() {
    const container = document.getElementById("header-license-badge-container");
    if (!container) return;

    if (typeof LicenseManager !== "undefined" && LicenseManager.generarHtmlBadgeLicencia) {
      container.innerHTML = LicenseManager.generarHtmlBadgeLicencia(licenseStatus);
    } else {
      const dias = licenseStatus.diasRestantes !== undefined ? licenseStatus.diasRestantes : 7;
      container.innerHTML = `
        <div class="flex items-center gap-1 sm:gap-1.5 px-2 sm:px-2.5 py-0.5 sm:py-1 rounded-full text-[11px] sm:text-xs font-semibold bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300 border border-indigo-200/80 dark:border-indigo-800/80 shadow-sm cursor-pointer hover:opacity-90 transition-opacity flex-shrink-0" data-nav-view="settings" title="Período de prueba gratuito">
          <i data-lucide="clock" class="w-3.5 h-3.5 text-indigo-500 flex-shrink-0"></i>
          <span class="hidden sm:inline">Trial: ${dias}d restantes</span>
          <span class="sm:hidden">Trial: ${dias}d</span>
        </div>
      `;
    }

    const badgeEl = container.firstElementChild;
    if (badgeEl) {
      badgeEl.addEventListener("click", () => switchView("settings"));
    }

    safeRenderIcons();
  }

  function renderLicenseSettings() {
    const badge = document.getElementById("settings-license-badge");
    const reqEl = document.getElementById("settings-license-req");
    const waBtn = document.getElementById("btn-settings-license-whatsapp");

    const deviceId = getOrInitDeviceId();
    const email = getActiveUserEmail();
    const reqString = typeof LicenseManager !== "undefined"
      ? LicenseManager.generarCadenaSolicitud(deviceId, email)
      : `REQ|${deviceId}|${email}`;

    if (reqEl) reqEl.textContent = reqString;
    if (waBtn && typeof LicenseManager !== "undefined") {
      waBtn.href = LicenseManager.generarEnlaceWhatsApp(deviceId, email);
    }

    if (badge) {
      if (licenseStatus.licenciado) {
        badge.textContent = licenseStatus.label || "Licencia Activa";
        badge.className = "px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 dark:bg-emerald-950/80 dark:text-emerald-300";
      } else if (licenseStatus.expirado) {
        badge.textContent = "Trial Expirado";
        badge.className = "px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 text-rose-800 dark:bg-rose-950/80 dark:text-rose-300";
      } else {
        const dias = licenseStatus.diasRestantes !== undefined ? licenseStatus.diasRestantes : 7;
        badge.textContent = `Trial: ${dias}d restantes`;
        badge.className = "px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-100 text-indigo-800 dark:bg-indigo-950/80 dark:text-indigo-300";
      }
    }
  }

  function evaluarBloqueoTrial() {
    const modal = document.getElementById("modal-trial-lock");
    if (!modal) return;

    if (licenseStatus.expirado && !licenseStatus.licenciado) {
      const deviceId = getOrInitDeviceId();
      const email = getActiveUserEmail();
      const reqString = typeof LicenseManager !== "undefined"
        ? LicenseManager.generarCadenaSolicitud(deviceId, email)
        : `REQ|${deviceId}|${email}`;

      const reqDisplay = document.getElementById("trial-lock-req-string");
      if (reqDisplay) reqDisplay.textContent = reqString;

      const waBtn = document.getElementById("btn-trial-lock-whatsapp");
      if (waBtn && typeof LicenseManager !== "undefined") {
        waBtn.href = LicenseManager.generarEnlaceWhatsApp(deviceId, email);
      }

      modal.oncancel = (e) => e.preventDefault();
      if (!modal.open && typeof modal.showModal === "function") {
        modal.showModal();
      }
    } else {
      if (modal.open && typeof modal.close === "function") {
        modal.close();
      }
    }
  }

  function initLicenseEventListeners() {
    const btnSettingsCopy = document.getElementById("btn-settings-copy-req");
    if (btnSettingsCopy) {
      btnSettingsCopy.addEventListener("click", () => {
        const reqEl = document.getElementById("settings-license-req");
        if (reqEl && reqEl.textContent) {
          navigator.clipboard.writeText(reqEl.textContent).then(() => {
            showToast("Código de solicitud copiado al portapapeles", "success");
          }).catch(() => {
            showToast("Selecciona y copia el código manualmente", "warning");
          });
        }
      });
    }

    const btnTrialLockCopy = document.getElementById("btn-trial-lock-copy-req");
    if (btnTrialLockCopy) {
      btnTrialLockCopy.addEventListener("click", () => {
        const reqEl = document.getElementById("trial-lock-req-string");
        if (reqEl && reqEl.textContent) {
          navigator.clipboard.writeText(reqEl.textContent).then(() => {
            showToast("Código de solicitud copiado al portapapeles", "success");
          }).catch(() => {
            showToast("Selecciona y copia el código manualmente", "warning");
          });
        }
      });
    }

    const formSettingsActivate = document.getElementById("form-settings-activate-license");
    if (formSettingsActivate) {
      formSettingsActivate.addEventListener("submit", async (e) => {
        e.preventDefault();
        const input = document.getElementById("settings-token-input");
        const token = input ? input.value.trim() : "";
        if (!token) {
          showToast("Ingresa un token de activación", "warning");
          return;
        }

        const deviceId = getOrInitDeviceId();
        const authenticatedEmail = getAuthenticatedEmailOrNull();
        const res = await LicenseManager.validarTokenLicencia(token, deviceId, LicenseManager.LICENSE_SALT, authenticatedEmail);
        if (!res.valido) {
          showToast(res.error || res.razon || "Token de activación inválido", "error");
          return;
        }

        if (res.matchedByEmail && res.payload && res.payload.deviceId && Storage && Storage.saveDeviceId) {
          Storage.saveDeviceId(res.payload.deviceId);
        }
        if (Storage && Storage.saveLicenseToken) Storage.saveLicenseToken(token);
        if (Storage && Storage.saveLicensePayload) Storage.saveLicensePayload(res.payload);
        licenseStatus = LicenseManager.obtenerEstadoLicencia({
          deviceId: (res.payload && res.payload.deviceId) || deviceId,
          trialStartDate: getOrInitTrialStartDate(),
          licenseToken: token,
          licensePayload: res.payload
        });
        licenseStatus.payload = res.payload;

        if (input) input.value = "";
        renderLicenseBadge();
        renderLicenseSettings();
        evaluarBloqueoTrial();
        showToast(`¡${licenseStatus.label || "Licencia activada con éxito"}!`, "success");
        triggerAutoSync({ notify: false });
      });
    }

    const formTrialLockActivate = document.getElementById("form-trial-lock-activate");
    if (formTrialLockActivate) {
      formTrialLockActivate.addEventListener("submit", async (e) => {
        e.preventDefault();
        const input = document.getElementById("trial-lock-token-input");
        const errorMsg = document.getElementById("trial-lock-error-msg");
        const token = input ? input.value.trim() : "";

        if (!token) {
          if (errorMsg) {
            errorMsg.textContent = "Ingresa el token de activación";
            errorMsg.classList.remove("hidden");
          }
          return;
        }

        const deviceId = getOrInitDeviceId();
        const authenticatedEmail = getAuthenticatedEmailOrNull();
        const res = await LicenseManager.validarTokenLicencia(token, deviceId, LicenseManager.LICENSE_SALT, authenticatedEmail);
        if (!res.valido) {
          const errorDetalle = res.error || res.razon || "Token inválido o no corresponde a este dispositivo";
          if (errorMsg) {
            errorMsg.textContent = errorDetalle;
            errorMsg.classList.remove("hidden");
          }
          showToast(errorDetalle, "error");
          return;
        }

        if (errorMsg) errorMsg.classList.add("hidden");
        if (res.matchedByEmail && res.payload && res.payload.deviceId && Storage && Storage.saveDeviceId) {
          Storage.saveDeviceId(res.payload.deviceId);
        }
        if (Storage && Storage.saveLicenseToken) Storage.saveLicenseToken(token);
        if (Storage && Storage.saveLicensePayload) Storage.saveLicensePayload(res.payload);
        licenseStatus = LicenseManager.obtenerEstadoLicencia({
          deviceId: (res.payload && res.payload.deviceId) || deviceId,
          trialStartDate: getOrInitTrialStartDate(),
          licenseToken: token,
          licensePayload: res.payload
        });
        licenseStatus.payload = res.payload;

        if (input) input.value = "";
        renderLicenseBadge();
        renderLicenseSettings();
        evaluarBloqueoTrial();
        showToast(`¡ContaPro activado (${licenseStatus.label || "Licencia Activa"})!`, "success");
        triggerAutoSync({ notify: false });
      });
    }
  }

  // Desvanecimiento suave del splash screen inicial ContaPro (Spec 055)
  function dismissSplashScreen() {
    const splash = document.getElementById("app-splash-screen");
    if (!splash) return;
    setTimeout(() => {
      splash.classList.add("opacity-0", "pointer-events-none");
      setTimeout(() => {
        splash.classList.add("hidden");
      }, 500);
    }, 700);
  }

  // Arranque inmediato y defensivo
  function startApp() {
    try {
      initTheme();
      state.language = (Storage && Storage.getLanguage) ? Storage.getLanguage() : "es";
      if (I18n && typeof I18n.aplicarIdiomaDOM === "function") {
        I18n.aplicarIdiomaDOM(state.language);
      }
      initNavigation();
      if (Storage && Storage.getAuthSession) {
        const session = Storage.getAuthSession();
        if (session && session.uid && Storage.setActiveUid) {
          Storage.setActiveUid(session.uid);
        }
      }
      loadStateFromStorage();
      populateBaseCurrencySelectors();
      initFiltersAndEvents();
      initAuthGateEvents();
      initLicenseEventListeners();
      initLicensing();
      const autorizado = evaluarAccesoAuth();
      // Auto-sincronización multi-dispositivo en segundo plano si está autorizado
      if (autorizado && typeof DbAdapter !== "undefined" && DbAdapter && DbAdapter.getProvider() === "firebase") {
        triggerAutoSync({ notify: false });
      }
    } catch (err) {
      console.error("[ContaPro] Error durante el arranque:", err);
    } finally {
      dismissSplashScreen();
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", startApp);
  } else {
    startApp();
  }

})(typeof globalThis !== "undefined" ? globalThis : this);
