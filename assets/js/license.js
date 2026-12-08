/**
 * license.js — Sistema de Licenciamiento y Seguridad Offline (Zero-Knowledge)
 * Período de Prueba de 7 días, validación criptográfica de tokens y bloqueo estricto offline.
 * Compatible con la App servidora "Halterofilia Pro - Administrador de Licencias" (Spec 053).
 */

(function (root, factory) {
  if (typeof define === 'function' && define.amd) {
    define([], factory);
  } else if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.LicenseManager = factory();
  }
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // Constantes maestras de licenciamiento (Ecosistema Halterofilia)
  const TRIAL_DAYS = 7;
  const TRIAL_DURATION_MS = TRIAL_DAYS * 24 * 60 * 60 * 1000; // 604,800,000 ms
  const LICENSE_SALT = "Halterofilia-SuperSecret-Salt-2026";
  const CONTACT_PHONE = "+56933395447";

  /**
   * Genera un identificador único persistente para el dispositivo
   * @returns {string} Formato dev_<uuid>
   */
  function generarDeviceId() {
    if (typeof crypto !== 'undefined' && crypto.randomUUID) {
      return `dev_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
    }
    const rand = Math.random().toString(36).substring(2, 10) + Math.random().toString(36).substring(2, 10);
    return `dev_${Date.now().toString(36)}_${rand}`;
  }

  /**
   * Genera la cadena canónica de solicitud de activación
   * Formato: REQ|<DeviceID>|<correo>
   * @param {string} deviceId 
   * @param {string} email 
   * @returns {string}
   */
  function generarCadenaSolicitud(deviceId, email) {
    const dId = (deviceId || 'dev_unknown').trim().toLowerCase();
    const mail = (email || 'usuario@contapersonal.cl').trim().toLowerCase();
    return `REQ|${dId}|${mail}`;
  }

  /**
   * Genera el enlace directo a WhatsApp con el mensaje de solicitud precargado
   * Soporta tanto cadenaSolicitud ("REQ|...") como (deviceId, email)
   * @param {string} cadenaSolicitudOrDeviceId 
   * @param {string} [email] 
   * @returns {string} URL https://wa.me/...
   */
  function generarEnlaceWhatsApp(cadenaSolicitudOrDeviceId, email) {
    let reqString = cadenaSolicitudOrDeviceId;
    if (email !== undefined || (typeof reqString === "string" && !reqString.startsWith("REQ|"))) {
      reqString = generarCadenaSolicitud(cadenaSolicitudOrDeviceId, email);
    }
    const cleanPhone = CONTACT_PHONE.replace(/[^0-9]/g, '');
    const mensaje = `Hola Andres, solicito la activacion de mi licencia de ContaPersonal:\n\n${reqString}\n\nMuchas gracias!`;
    return `https://wa.me/${cleanPhone}?text=${encodeURIComponent(mensaje)}`;
  }

  /**
   * Implementación pura en JavaScript de SHA-256 (RFC 6234) para entornos sin crypto.subtle (file://, HTTP LAN) (Spec 067)
   * @param {string} rawStr
   * @returns {string} Hash hexadecimal de 64 caracteres
   */
  function computarHashSHA256JS(rawStr) {
    const str = String(rawStr === undefined || rawStr === null ? '' : rawStr);
    // Codificación UTF-8 universal
    const bytes = [];
    for (let i = 0; i < str.length; i++) {
      let c = str.charCodeAt(i);
      if (c < 0x80) {
        bytes.push(c);
      } else if (c < 0x800) {
        bytes.push(0xc0 | (c >> 6), 0x80 | (c & 0x3f));
      } else if (c >= 0xd800 && c <= 0xdbff && i + 1 < str.length) {
        const next = str.charCodeAt(++i);
        const cp = 0x10000 + ((c - 0xd800) << 10) + (next - 0xdc00);
        bytes.push(
          0xf0 | (cp >> 18),
          0x80 | ((cp >> 12) & 0x3f),
          0x80 | ((cp >> 6) & 0x3f),
          0x80 | (cp & 0x3f)
        );
      } else {
        bytes.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 0x3f), 0x80 | (c & 0x3f));
      }
    }

    const bitLen = bytes.length * 8;
    bytes.push(0x80);
    while ((bytes.length % 64) !== 56) bytes.push(0);
    const highBits = Math.floor(bitLen / 0x100000000);
    const lowBits = bitLen >>> 0;
    bytes.push(
      (highBits >>> 24) & 0xff, (highBits >>> 16) & 0xff, (highBits >>> 8) & 0xff, highBits & 0xff,
      (lowBits >>> 24) & 0xff, (lowBits >>> 16) & 0xff, (lowBits >>> 8) & 0xff, lowBits & 0xff
    );

    const K = [
      0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
      0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
      0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
      0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
      0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
      0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
      0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
      0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
    ];

    let h0 = 0x6a09e667, h1 = 0xbb67ae85, h2 = 0x3c6ef372, h3 = 0xa54ff53a;
    let h4 = 0x510e527f, h5 = 0x9b05688c, h6 = 0x1f83d9ab, h7 = 0x5be0cd19;

    const rotr = (n, x) => (x >>> n) | (x << (32 - n));
    const w = new Array(64);

    for (let offset = 0; offset < bytes.length; offset += 64) {
      for (let i = 0; i < 16; i++) {
        w[i] = ((bytes[offset + i * 4] << 24) |
          (bytes[offset + i * 4 + 1] << 16) |
          (bytes[offset + i * 4 + 2] << 8) |
          bytes[offset + i * 4 + 3]) >>> 0;
      }
      for (let i = 16; i < 64; i++) {
        const s0 = rotr(7, w[i - 15]) ^ rotr(18, w[i - 15]) ^ (w[i - 15] >>> 3);
        const s1 = rotr(17, w[i - 2]) ^ rotr(19, w[i - 2]) ^ (w[i - 2] >>> 10);
        w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
      }

      let a = h0, b = h1, c = h2, d = h3, e = h4, f = h5, g = h6, h = h7;
      for (let i = 0; i < 64; i++) {
        const S1 = rotr(6, e) ^ rotr(11, e) ^ rotr(25, e);
        const ch = (e & f) ^ ((~e) & g);
        const temp1 = (h + S1 + ch + K[i] + w[i]) >>> 0;
        const S0 = rotr(2, a) ^ rotr(13, a) ^ rotr(22, a);
        const maj = (a & b) ^ (a & c) ^ (b & c);
        const temp2 = (S0 + maj) >>> 0;

        h = g; g = f; f = e;
        e = (d + temp1) >>> 0;
        d = c; c = b; b = a;
        a = (temp1 + temp2) >>> 0;
      }

      h0 = (h0 + a) >>> 0; h1 = (h1 + b) >>> 0; h2 = (h2 + c) >>> 0; h3 = (h3 + d) >>> 0;
      h4 = (h4 + e) >>> 0; h5 = (h5 + f) >>> 0; h6 = (h6 + g) >>> 0; h7 = (h7 + h) >>> 0;
    }

    return [h0, h1, h2, h3, h4, h5, h6, h7]
      .map(v => v.toString(16).padStart(8, '0'))
      .join('');
  }

  /**
   * Computa el hash SHA-256 de una cadena UTF-8
   * Soporta entorno Node.js (crypto), Navegador HTTPS (crypto.subtle) y fallback SHA-256 JS puro (Spec 067)
   * @param {string} rawStr
   * @returns {Promise<string>} Hash hexadecimal de 64 caracteres
   */
  async function computarHashSHA256(rawStr) {
    // Entorno Node.js (Pruebas unitarias)
    if (typeof process !== 'undefined' && process.versions && process.versions.node) {
      try {
        const cryptoNode = require('node:crypto');
        return cryptoNode.createHash('sha256').update(rawStr, 'utf8').digest('hex');
      } catch (e) {
        // Fallback a Web Crypto / JS puro
      }
    }

    // Entorno Navegador seguro (Web Crypto API)
    if (typeof crypto !== 'undefined' && crypto.subtle) {
      const encoder = new TextEncoder();
      const dataBuffer = encoder.encode(rawStr);
      const hashBuffer = await crypto.subtle.digest('SHA-256', dataBuffer);
      const hashArray = Array.from(new Uint8Array(hashBuffer));
      return hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
    }

    // Fallback SHA-256 RFC 6234 real para entornos file:// o HTTP LAN (Spec 067)
    return computarHashSHA256JS(rawStr);
  }

  /**
   * Computa la firma criptográfica SHA-256 de un payload de licencia
   * Concatenación canónica: "${deviceId}|${email}|${exp}|${salt}"
   * @param {string} deviceId 
   * @param {string} email 
   * @param {number|string} exp Timestamp de expiración o -1 para licencia perpetua
   * @param {string} [salt] Sal maestra
   * @param {string} [delimiter] Delimitador (| o :)
   * @returns {Promise<string>} Hash hexadecimal SHA-256
   */
  async function computarFirmaLicencia(deviceId, email, exp, salt = LICENSE_SALT, delimiter = '|') {
    const dId = (deviceId || '').trim().toLowerCase();
    const mail = (email || '').trim().toLowerCase();
    const expVal = (exp !== undefined && exp !== null) ? exp.toString().trim() : '-1';
    const canonicalData = `${dId}${delimiter}${mail}${delimiter}${expVal}${delimiter}${salt}`;
    return await computarHashSHA256(canonicalData);
  }

  /**
   * Genera un token de activación codificado en Base64 con firma SHA-256 (Servidor Halterofilia)
   * @param {string} deviceId 
   * @param {string} email 
   * @param {number} [diasValidez=365] Días de validez (-1 para vitalicia/perpetua)
   * @param {string} [salt]
   * @returns {Promise<string>} Token en Base64
   */
  async function generarTokenLicencia(deviceId, email, diasValidez = 365, salt = LICENSE_SALT) {
    const dId = (deviceId || '').trim().toLowerCase();
    const mail = (email || '').trim().toLowerCase();
    const exp = (diasValidez === -1 || diasValidez >= 9999) ? -1 : (Date.now() + diasValidez * 24 * 60 * 60 * 1000);
    const signature = await computarFirmaLicencia(dId, mail, exp, salt);

    const payload = {
      deviceId: dId,
      email: mail,
      exp: exp,
      signature: signature
    };

    const jsonStr = JSON.stringify(payload);
    if (typeof Buffer !== 'undefined') {
      return Buffer.from(jsonStr, 'utf8').toString('base64');
    }
    return btoa(unescape(encodeURIComponent(jsonStr)));
  }

  /**
   * Valida un token de activación Base64 de forma 100% offline
   * @param {string} tokenBase64 
   * @param {string} [currentDeviceId] Device ID actual para verificar pertenencia
   * @param {string} [salt]
   * @returns {Promise<{ valido: boolean, error?: string, payload?: object }>}
   */
  async function validarTokenLicencia(tokenBase64, currentDeviceId = null, salt = LICENSE_SALT, authenticatedEmail = null) {
    if (!tokenBase64 || typeof tokenBase64 !== 'string') {
      return { valido: false, error: 'Token de activación no proporcionado o formato inválido.' };
    }

    let cleanToken = tokenBase64.replace(/[\u200B-\u200F\uFEFF]/g, '').trim();
    if ((cleanToken.startsWith('"') && cleanToken.endsWith('"')) ||
      (cleanToken.startsWith("'") && cleanToken.endsWith("'"))) {
      cleanToken = cleanToken.slice(1, -1).trim();
    }
    cleanToken = cleanToken.replace(/\s+/g, '');

    let jsonStr = '';
    try {
      if (typeof Buffer !== 'undefined') {
        jsonStr = Buffer.from(cleanToken, 'base64').toString('utf8');
      } else {
        jsonStr = decodeURIComponent(escape(atob(cleanToken)));
      }
    } catch (err) {
      return { valido: false, error: 'El formato del token no es una cadena Base64 válida.' };
    }

    let payload;
    try {
      payload = JSON.parse(jsonStr);
    } catch (err) {
      return { valido: false, error: 'El contenido del token no es un JSON estructurado.' };
    }

    if (!payload || typeof payload !== 'object') {
      return { valido: false, error: 'Payload de licencia nulo o incorrecto.' };
    }

    const { deviceId, email, exp, signature } = payload;

    if (!deviceId || !email || exp === undefined || !signature) {
      return { valido: false, error: 'El token carece de los campos obligatorios (deviceId, email, exp, signature).' };
    }

    const dId = (deviceId || '').trim().toLowerCase();
    const mail = (email || '').trim().toLowerCase();
    const curDevId = (currentDeviceId || '').trim().toLowerCase();
    const authMail = (authenticatedEmail || '').trim().toLowerCase();

    // 1. Validar vinculación con el dispositivo receptor o con el correo autenticado del titular (Spec 053 & Spec 067)
    const deviceMatches = !curDevId || dId === curDevId;
    const emailMatches = Boolean(authMail && mail && mail === authMail);
    if (!deviceMatches && !emailMatches) {
      return {
        valido: false,
        error: `Token emitido para otro dispositivo (${deviceId}). Tu Device ID actual es: ${currentDeviceId}.`
      };
    }

    // 2. Validar expiración temporal
    const expNum = typeof exp === 'string' ? parseInt(exp, 10) : exp;
    const isPerpetual = expNum === -1 || expNum >= (Date.now() + 2500 * 24 * 60 * 60 * 1000);
    if (!isPerpetual && expNum < Date.now()) {
      const expDate = new Date(expNum).toLocaleDateString('es-CL');
      return { valido: false, error: `Esta licencia expiró el ${expDate}.` };
    }

    // 3. Validar autenticidad de la firma SHA-256 offline
    const expVal = (exp !== undefined && exp !== null) ? exp.toString().trim() : '-1';
    const rawDevId = (deviceId || '').trim();
    const rawEmail = (email || '').trim();

    const candidateSignatures = [
      await computarHashSHA256(`${dId}|${mail}|${expVal}|${salt}`),
      await computarHashSHA256(`${rawDevId}|${rawEmail}|${expVal}|${salt}`),
      await computarHashSHA256(`${dId}:${mail}:${expVal}:${salt}`),
      await computarHashSHA256(`${rawDevId}:${rawEmail}:${expVal}:${salt}`)
    ];

    const sigClean = signature.trim().toLowerCase();
    const isSignatureValid = candidateSignatures.some(cand => cand.toLowerCase() === sigClean);

    if (!isSignatureValid) {
      return { valido: false, error: 'Firma criptográfica inválida. El token ha sido alterado o es apócrifo.' };
    }

    return {
      valido: true,
      matchedByEmail: !deviceMatches && emailMatches,
      payload: {
        deviceId: dId,
        email: mail,
        exp: expNum,
        isPerpetual: isPerpetual,
        expirationDate: isPerpetual ? 'Perpetua' : new Date(expNum).toISOString()
      }
    };
  }

  /**
   * Evalúa el estado actual de licenciamiento y prueba del dispositivo
   * @param {Object} params
   * @param {string} params.deviceId Identificador del dispositivo
   * @param {number} [params.trialStartDate] Timestamp en ms del inicio del trial
   * @param {string} [params.licenseToken] Token de licencia persistido
   * @param {Object} [params.licensePayload] Payload decodificado si ya fue validado
   * @param {number} [params.now] Timestamp actual
   * @returns {Object} Estado de licencia estructurado
   */
  function obtenerEstadoLicencia(params = {}) {
    const now = params.now || Date.now();
    const { deviceId, trialStartDate, licensePayload } = params;

    // Si hay una licencia activa con payload válido y coherente con el dispositivo
    if (licensePayload && typeof licensePayload === 'object') {
      const curDev = (deviceId || '').trim().toLowerCase();
      const payDev = licensePayload.deviceId ? String(licensePayload.deviceId).trim().toLowerCase() : '';
      const deviceMatches = !curDev || !payDev || curDev === payDev;

      const expNum = (licensePayload.exp !== undefined && licensePayload.exp !== null)
        ? Number(licensePayload.exp)
        : NaN;
      const isPerpetual = Boolean(
        licensePayload.isPerpetual ||
        expNum === -1 ||
        (!Number.isNaN(expNum) && expNum >= (now + 2500 * 24 * 60 * 60 * 1000))
      );
      const expValido = isPerpetual || (!Number.isNaN(expNum) && expNum > now);

      if (deviceMatches && expValido) {
        let diasRestantes = -1;
        if (!isPerpetual && expNum > now) {
          diasRestantes = Math.ceil((expNum - now) / (24 * 60 * 60 * 1000));
        }
        return {
          activo: true,
          esTrial: false,
          licenciado: true,
          expirado: false,
          isPerpetual,
          diasRestantes,
          payload: licensePayload,
          label: isPerpetual ? 'Licencia Vitalicia Activa' : `Licencia Activa (${diasRestantes}d)`,
          badgeClass: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/80 dark:text-emerald-300'
        };
      }
    }

    // Modo Trial (Período de prueba de 7 días)
    const start = trialStartDate || now;
    const elapsed = now - start;
    const remainingMs = TRIAL_DURATION_MS - elapsed;
    const diasRestantes = Math.max(0, Math.ceil(remainingMs / (24 * 60 * 60 * 1000)));
    const trialExpirado = remainingMs <= 0;

    if (!trialExpirado) {
      return {
        activo: true,
        esTrial: true,
        licenciado: false,
        expirado: false,
        diasRestantes,
        label: `Trial: ${diasRestantes}d restantes`,
        badgeClass: diasRestantes <= 2
          ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/80 dark:text-amber-300'
          : 'bg-indigo-100 text-indigo-800 dark:bg-indigo-950/80 dark:text-indigo-300'
      };
    }

    // Trial expirado sin licencia
    return {
      activo: false,
      esTrial: true,
      licenciado: false,
      expirado: true,
      diasRestantes: 0,
      label: 'Período de Prueba Expirado',
      badgeClass: 'bg-rose-100 text-rose-800 dark:bg-rose-950/80 dark:text-rose-300'
    };
  }

  /**
   * Resuelve y re-valida criptográficamente el estado de licencia persistido al arrancar (Spec 064).
   * Si existe un token guardado, lo re-verifica contra el deviceId actual para auto-reparar el payload
   * o descartar licencias expiradas/de otro dispositivo.
   * @param {Object} params
   * @returns {Promise<Object>} Estado completo con payload y banderas de sincronización local
   */
  async function resolverEstadoLicenciaPersistida(params = {}) {
    const now = params.now || Date.now();
    const deviceId = params.deviceId || null;
    const trialStartDate = params.trialStartDate;
    const licenseToken = params.licenseToken || params.token || null;
    const authenticatedEmail = params.authenticatedEmail || null;
    let resolvedPayload = params.licensePayload || null;
    let payloadActualizado = false;
    let tokenInvalidoError = null;
    let deviceIdAdoptado = null;
    let effectiveDeviceId = deviceId;

    if (licenseToken && typeof licenseToken === 'string' && licenseToken.trim()) {
      const validacion = await validarTokenLicencia(licenseToken, deviceId, LICENSE_SALT, authenticatedEmail);
      if (validacion.valido && validacion.payload) {
        resolvedPayload = validacion.payload;
        payloadActualizado = true;
        if (validacion.matchedByEmail && validacion.payload.deviceId) {
          deviceIdAdoptado = validacion.payload.deviceId;
          effectiveDeviceId = validacion.payload.deviceId;
        }
      } else {
        resolvedPayload = null;
        tokenInvalidoError = validacion.error || 'Token de activación persistido inválido o expirado.';
      }
    }

    const estado = obtenerEstadoLicencia({
      deviceId: effectiveDeviceId,
      trialStartDate,
      licenseToken,
      licensePayload: resolvedPayload,
      now
    });

    return {
      ...estado,
      payload: resolvedPayload,
      payloadActualizado,
      deviceIdAdoptado,
      tokenInvalidoError
    };
  }

  /**
   * Genera el HTML responsivo para el indicador de licencia en el header.
   * Totalmente visible en iPhone y dispositivos móviles en modo vertical (sin hidden sm:flex),
   * adaptando el texto con clases responsivas compactas para evitar desbordes.
   * @param {Object} status - Objeto de estado { licenciado, expirado, diasRestantes }
   * @returns {string} Fragmento HTML
   */
  function generarHtmlBadgeLicencia(status) {
    if (!status) return '';

    if (status.licenciado) {
      const badgeTitle = status.label || 'Licencia Personal Activa';
      return `
        <div class="flex items-center gap-1 sm:gap-1.5 px-2 sm:px-2.5 py-0.5 sm:py-1 rounded-full text-[11px] sm:text-xs font-semibold bg-emerald-100 text-emerald-800 dark:bg-emerald-950/80 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 shadow-sm cursor-pointer hover:opacity-90 transition-opacity flex-shrink-0" data-nav-view="settings" title="${badgeTitle}">
          <i data-lucide="shield-check" class="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 flex-shrink-0"></i>
          <span class="hidden sm:inline">Licencia Activa</span>
          <span class="sm:hidden">Activa</span>
        </div>
      `.trim();
    }

    if (status.expirado) {
      return `
        <div class="flex items-center gap-1 sm:gap-1.5 px-2 sm:px-2.5 py-0.5 sm:py-1 rounded-full text-[11px] sm:text-xs font-bold bg-rose-100 text-rose-800 dark:bg-rose-950/80 dark:text-rose-300 border border-rose-200 dark:border-rose-800 shadow-sm animate-pulse cursor-pointer flex-shrink-0" data-nav-view="settings" title="Período de prueba vencido">
          <i data-lucide="shield-alert" class="w-3.5 h-3.5 text-rose-600 dark:text-rose-400 flex-shrink-0"></i>
          <span class="hidden sm:inline">Trial Vencido</span>
          <span class="sm:hidden">Expirado</span>
        </div>
      `.trim();
    }

    const dias = status.diasRestantes !== undefined ? status.diasRestantes : 7;
    return `
      <div class="flex items-center gap-1 sm:gap-1.5 px-2 sm:px-2.5 py-0.5 sm:py-1 rounded-full text-[11px] sm:text-xs font-semibold bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300 border border-indigo-200/80 dark:border-indigo-800/80 shadow-sm cursor-pointer hover:opacity-90 transition-opacity flex-shrink-0" data-nav-view="settings" title="Período de prueba gratuito">
        <i data-lucide="clock" class="w-3.5 h-3.5 text-indigo-500 flex-shrink-0"></i>
        <span class="hidden sm:inline">Trial: ${dias}d restantes</span>
        <span class="sm:hidden">Trial: ${dias}d</span>
      </div>
    `.trim();
  }

  return {
    TRIAL_DAYS,
    TRIAL_DURATION_MS,
    LICENSE_SALT,
    CONTACT_PHONE,
    generarDeviceId,
    generarCadenaSolicitud,
    generarEnlaceWhatsApp,
    computarHashSHA256JS,
    computarHashSHA256,
    computarFirmaLicencia,
    generarTokenLicencia,
    validarTokenLicencia,
    obtenerEstadoLicencia,
    resolverEstadoLicenciaPersistida,
    generarHtmlBadgeLicencia
  };
}));
