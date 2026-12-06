const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const License = require('../assets/js/license.js');

const appJsPath = path.join(__dirname, '..', 'assets', 'js', 'app.js');
const appJsSource = fs.readFileSync(appJsPath, 'utf8');

test('Spec 064 - RF-1: resolverEstadoLicenciaPersistida restaura licencia perpetua al recargar aunque falte licensePayload', async () => {
  assert.equal(typeof License.resolverEstadoLicenciaPersistida, 'function',
    'LicenseManager debe exportar resolverEstadoLicenciaPersistida');

  const deviceId = 'dev_andres_iphone';
  const email = 'andres@contapro.app';
  const trialStartDate = Date.now() - (30 * 24 * 60 * 60 * 1000); // Trial vencido hace 23 días
  const token = await License.generarTokenLicencia(deviceId, email, -1);

  // Simula recarga donde solo se tiene el token guardado (sin payload en cache)
  const estado = await License.resolverEstadoLicenciaPersistida({
    deviceId,
    trialStartDate,
    licenseToken: token,
    licensePayload: null
  });

  assert.equal(estado.licenciado, true, 'Debe restaurar la licencia como activa');
  assert.equal(estado.activo, true);
  assert.equal(estado.expirado, false, 'No debe marcarse como expirada');
  assert.equal(estado.isPerpetual, true);
  assert.equal(estado.payloadActualizado, true, 'Debe indicar que el payload fue reconstruido para persistir');
  assert.equal(estado.payload.deviceId, deviceId);
  assert.equal(estado.label, 'Licencia Vitalicia Activa');
});

test('Spec 064 - RF-1: resolverEstadoLicenciaPersistida restaura licencia anual (365d) y rechaza token de otro dispositivo', async () => {
  const deviceId = 'dev_pc_principal';
  const email = 'usuario@contapro.app';
  const trialStartDate = Date.now() - (15 * 24 * 60 * 60 * 1000);
  const token = await License.generarTokenLicencia(deviceId, email, 365);

  const estadoOk = await License.resolverEstadoLicenciaPersistida({
    deviceId,
    trialStartDate,
    licenseToken: token,
    licensePayload: null
  });

  assert.equal(estadoOk.licenciado, true);
  assert.equal(estadoOk.expirado, false);
  assert.equal(estadoOk.isPerpetual, false);
  assert.ok(estadoOk.diasRestantes >= 364 && estadoOk.diasRestantes <= 366);

  // Si el mismo token se intenta usar en otro dispositivo, debe invalidar incluso un payload antiguo
  const estadoOtroDispositivo = await License.resolverEstadoLicenciaPersistida({
    deviceId: 'dev_otro_equipo',
    trialStartDate,
    licenseToken: token,
    licensePayload: { deviceId, email, exp: -1, isPerpetual: true }
  });

  assert.equal(estadoOtroDispositivo.licenciado, false, 'No debe aceptar token de otro dispositivo');
  assert.equal(estadoOtroDispositivo.expirado, true);
  assert.ok(estadoOtroDispositivo.tokenInvalidoError, 'Debe reportar el motivo del rechazo');
});

test('Spec 064 - RF-2: obtenerEstadoLicencia soporta exp como string numérico y protege contra desajuste de deviceId', () => {
  const now = Date.now();
  const futureExpStr = String(now + 45 * 24 * 60 * 60 * 1000);

  const estadoValido = License.obtenerEstadoLicencia({
    deviceId: 'dev_abc',
    trialStartDate: now - 20 * 24 * 60 * 60 * 1000,
    licensePayload: {
      deviceId: 'DEV_ABC',
      email: 'user@mail.com',
      exp: futureExpStr,
      isPerpetual: false
    },
    now
  });

  assert.equal(estadoValido.licenciado, true, 'Debe aceptar exp numérico en string');
  assert.equal(estadoValido.expirado, false);
  assert.equal(estadoValido.diasRestantes, 45);

  const estadoMismatch = License.obtenerEstadoLicencia({
    deviceId: 'dev_diferente',
    trialStartDate: now - 20 * 24 * 60 * 60 * 1000,
    licensePayload: {
      deviceId: 'dev_abc',
      email: 'user@mail.com',
      exp: -1,
      isPerpetual: true
    },
    now
  });

  assert.equal(estadoMismatch.licenciado, false, 'Debe rechazar payload cuyo deviceId no coincide');
  assert.equal(estadoMismatch.expirado, true);
});

test('Spec 064 - RF-3: validarTokenLicencia tolera caracteres invisibles de WhatsApp, comillas y saltos de línea', async () => {
  const deviceId = 'dev_whatsapp_copy';
  const email = 'andres@gmail.com';
  const cleanToken = await License.generarTokenLicencia(deviceId, email, 365);

  // Inyectar caracteres invisibles Unicode frecuentes al copiar desde WhatsApp (ZWSP, BOM, LRM, saltos de línea)
  const mid = Math.floor(cleanToken.length / 2);
  const dirtyToken = `\uFEFF"\n\u200B${cleanToken.slice(0, mid)}\u200E \n ${cleanToken.slice(mid)}\u200C"\u200F`;

  const res = await License.validarTokenLicencia(dirtyToken, deviceId);
  assert.equal(res.valido, true, `Debe aceptar token limpio de caracteres invisibles. Error recibido: ${res.error}`);
  assert.equal(res.payload.deviceId, deviceId);
});

test('Spec 064 - RF-1 & RF-4: app.js persiste/re-valida licencia en initLicensing y reporta res.error en fallos', () => {
  const initStart = appJsSource.indexOf('async function initLicensing()');
  const initEnd = appJsSource.indexOf('function renderLicenseBadge()', initStart);
  assert.ok(initStart !== -1 && initEnd > initStart, 'Debe existir initLicensing() en app.js');

  const initBody = appJsSource.slice(initStart, initEnd);
  assert.ok(
    initBody.includes('getLicensePayload') &&
    (initBody.includes('resolverEstadoLicenciaPersistida') || initBody.includes('validarTokenLicencia')),
    'initLicensing() debe leer getLicensePayload() y re-validar el token persistido al iniciar'
  );

  const listenersStart = appJsSource.indexOf('function initLicenseEventListeners()');
  const listenersEnd = appJsSource.indexOf('function dismissSplashScreen()', listenersStart);
  assert.ok(listenersStart !== -1 && listenersEnd > listenersStart);
  const listenersBody = appJsSource.slice(listenersStart, listenersEnd);

  assert.ok(listenersBody.includes('res.error'), 'Los formularios de activación deben mostrar res.error en caso de fallo');
  assert.ok(!listenersBody.includes('"danger"'), 'showToast debe usar "error" y no "danger"');
  assert.ok(
    listenersBody.includes('LicenseManager.obtenerEstadoLicencia'),
    'Tras activar el token, licenseStatus debe calcularse con LicenseManager.obtenerEstadoLicencia'
  );
});
