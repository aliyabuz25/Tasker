import test from 'node:test';
import assert from 'node:assert/strict';
import { otpCode, encryptKey, decryptKey, isEncrypted, checkEndpoint, isPrivateIp } from '../../src/security.js';

test('otp is 6 digits from crypto', () => { for (let i = 0; i < 200; i++) assert.match(otpCode(), /^[1-9]\d{5}$/); });
test('AI key round-trips and is not stored in clear', () => {
  process.env.AI_KEY_SECRET = 'unit-test-secret';
  const c = encryptKey('sk-ant-secret-value');
  assert.ok(isEncrypted(c)); assert.ok(!c.includes('secret-value'));
  assert.equal(decryptKey(c), 'sk-ant-secret-value');
  assert.notEqual(encryptKey('same'), encryptKey('same'));          // random IV
  assert.equal(decryptKey('legacy-plain'), 'legacy-plain');
  assert.equal(encryptKey(null), null);
});
test('private addresses are recognised', () => {
  for (const ip of ['127.0.0.1', '10.1.2.3', '172.20.0.5', '192.168.1.1', '169.254.169.254', '100.64.0.1', '::1', 'fd00::1', '::ffff:10.0.0.1']) assert.ok(isPrivateIp(ip), ip);
  for (const ip of ['1.1.1.1', '104.18.0.1', '2606:4700::1111']) assert.ok(!isPrivateIp(ip), ip);
});
test('checkEndpoint blocks internal targets unless allowed', async () => {
  const lookup = async h => [{ address: h === 'evil.example' ? '169.254.169.254' : '93.184.216.34' }];
  await assert.rejects(checkEndpoint('http://169.254.169.254/latest', { lookup }), /daxili şəbəkə/);
  await assert.rejects(checkEndpoint('https://evil.example/v1', { lookup }), /daxili şəbəkə/);
  await assert.rejects(checkEndpoint('http://localhost:11434/v1', { lookup: async () => [{ address: '127.0.0.1' }] }), /daxili/);
  await assert.rejects(checkEndpoint('file:///etc/passwd', { lookup }), /http/);
  await checkEndpoint('https://api.anthropic.com', { lookup });
  await checkEndpoint('http://host.docker.internal:11434/v1', { lookup: async () => [{ address: '172.17.0.1' }], allowPrivate: true });
});
test('push endpoints limited to real push services', async () => {
  const { allowedEndpoint } = await import('../../src/push.js');
  for (const ok of ['https://fcm.googleapis.com/fcm/send/x', 'https://updates.push.services.mozilla.com/wpush/v2/x', 'https://web.push.apple.com/x', 'https://wns2-db5p.notify.windows.com/w/?token=x']) assert.ok(allowedEndpoint(ok), ok);
  for (const bad of ['http://fcm.googleapis.com/x', 'https://169.254.169.254/', 'https://evil.example/fcm.googleapis.com', 'https://fcm.googleapis.com.evil.io/x', 'not a url']) assert.ok(!allowedEndpoint(bad), bad);
});
