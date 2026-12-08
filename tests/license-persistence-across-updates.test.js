const { test } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const License = require('../assets/js/license.js');
const Calculations = require('../assets/js/financeCalculations.js');

const appJsSource = fs.readFileSync(path.join(__dirname, '..', 'assets', 'js', 'app.js'), 'utf8');
const dbAdapterSource = fs.readFileSync(path.join(__dirname, '..', 'assets', 'js', 'dbAdapter.js'), 'utf8');
const storageSource = fs.readFileSync(path.join(__dirname, '..', 'assets', 'js', 'storage.js'), 'utf8');

test('Spec 067 - RF-1: computarHashSHA256JS produce SHA-256 real RFC 6234 idéntico a node:crypto (compatible con file:// y HTTP LAN)', () => {
  assert.equal(typeof License.computarHashSHA256JS, 'function',
    'LicenseManager debe exportar computarHashSHA256JS para entornos sin crypto.subtle');

  const samples = [
    '',
    'abc',
    'dev_123456|andres@gmail.com|-1|Halterofilia-SuperSecret-Salt-2026',
    'Prueba con acentos ñ áéíóú y símbolos €$₿'
  ];

  for (const s of samples) {
    const expected = crypto.createHash('sha256').update(s, 'utf8').digest('hex');
    const actual = License.computarHashSHA256JS(s);
    assert.equal(actual, expected, `SHA-256 JS debe coincidir exactamente para: "${s}"`);
  }
});

test('Spec 067 - RF-4: validarTokenLicencia y resolverEstadoLicenciaPersistida aceptan token legítimo del mismo correo autenticado tras regenerar deviceId', async () => {
  const oldDeviceId = 'dev_antes_actualizacion';
  const newDeviceId = 'dev_despues_reinstalar';
  const email = 'andres@contapro.app';
  const token = await License.generarTokenLicencia(oldDeviceId, email, -1);

  // Sin correo autenticado, sigue rechazando otro dispositivo (mantiene seguridad Spec 053)
  const resSinAuth = await License.validarTokenLicencia(token, newDeviceId);
  assert.equal(resSinAuth.valido, false, 'Sin correo autenticado debe seguir rechazando otro deviceId');

  // Con correo autenticado DISTINTO, también rechaza
  const resOtroEmail = await License.validarTokenLicencia(token, newDeviceId, License.LICENSE_SALT, 'intruso@otro.com');
  assert.equal(resOtroEmail.valido, false, 'Con correo autenticado distinto debe rechazar el token');

  // Con el MISMO correo autenticado y firma SHA-256 legítima, restaura la licencia y adopta el deviceId firmado
  const resMismoEmail = await License.validarTokenLicencia(token, newDeviceId, License.LICENSE_SALT, email.toUpperCase());
  assert.equal(resMismoEmail.valido, true, `Debe aceptar token legítimo del mismo usuario autenticado: ${resMismoEmail.error}`);
  assert.equal(resMismoEmail.payload.deviceId, oldDeviceId);
  assert.equal(resMismoEmail.matchedByEmail, true);

  // resolverEstadoLicenciaPersistida con authenticatedEmail restaura licencia y reporta deviceIdAdoptado
  const resolved = await License.resolverEstadoLicenciaPersistida({
    deviceId: newDeviceId,
    trialStartDate: Date.now() - 30 * 24 * 60 * 60 * 1000,
    licenseToken: token,
    licensePayload: null,
    authenticatedEmail: email
  });

  assert.equal(resolved.licenciado, true);
  assert.equal(resolved.expirado, false);
  assert.equal(resolved.deviceIdAdoptado, oldDeviceId);
});

test('Spec 067 - RF-3: fusionarEstadoContable preserva y restaura licenseData desde la nube tras limpiar almacenamiento local', () => {
  const remoteLicense = {
    token: 'eyJkZXZpY2VJZCI6ImRldl8xMjMiLCJlbWFpbCI6ImFuZHJlc0BtYWlsLmNvbSIsImV4cCI6LTEsInNpZ25hdHVyZSI6ImFiYyJ9',
    payload: { deviceId: 'dev_123', email: 'andres@mail.com', exp: -1, isPerpetual: true },
    deviceId: 'dev_123',
    email: 'andres@mail.com',
    updatedAt: '2026-12-08T10:00:00.000Z'
  };

  // Dispositivo recién actualizado/limpio sin licenseData local recibe la licencia desde Firestore
  const fusionRestore = Calculations.fusionarEstadoContable(
    { accounts: [], transactions: [], licenseData: null },
    { accounts: [], transactions: [], licenseData: remoteLicense }
  );

  assert.deepEqual(fusionRestore.mergedState.licenseData, remoteLicense,
    'Debe restaurar licenseData remota cuando el local no la tiene');
  assert.equal(fusionRestore.hasChangesFromRemote, true);

  // Si el local tiene licencia vitalicia y el remoto tiene una temporal de 30 días, prevalece la vitalicia
  const localPerpetual = { ...remoteLicense };
  const remoteTemp = {
    token: 'temp_token',
    payload: { deviceId: 'dev_123', email: 'andres@mail.com', exp: Date.now() + 30 * 86400000, isPerpetual: false },
    deviceId: 'dev_123',
    email: 'andres@mail.com',
    updatedAt: '2026-12-08T12:00:00.000Z'
  };

  const fusionPreferPerpetual = Calculations.fusionarEstadoContable(
    { accounts: [], transactions: [], licenseData: localPerpetual },
    { accounts: [], transactions: [], licenseData: remoteTemp }
  );

  assert.equal(fusionPreferPerpetual.mergedState.licenseData.token, localPerpetual.token,
    'Una licencia vitalicia nunca debe ser pisada por una temporal');
});

test('Spec 067 - RF-2 & RF-3: Storage, DbAdapter y app.js respaldan y restauran licencia entre actualizaciones', () => {
  assert.ok(storageSource.includes('contapro_device_id') && storageSource.includes('contapro_license_token'),
    'storage.js debe espejar deviceId y licenseToken en cookie persistente de respaldo');
  assert.ok(dbAdapterSource.includes('licenseData'),
    'dbAdapter.js debe sincronizar licenseData en Cloud Firestore (syncBidirectional, saveRemoteWorkspace y forcePullFromRemote)');
  assert.ok(appJsSource.includes('restaurarLicenciaDesdeNube'),
    'app.js debe restaurar y verificar licenseData al completar sincronización con Firestore');
  assert.ok(appJsSource.includes('authenticatedEmail'),
    'app.js debe pasar el correo autenticado al validar/resolver licencias para soportar actualizaciones de PWA');
});
