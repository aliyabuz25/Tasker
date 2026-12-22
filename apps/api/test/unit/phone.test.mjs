import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanPhone, profileByPhone } from '../../src/phone.js';

test('every way to write one number gives the same number', () => {
  for (const p of ['+90 532 123 45 67', '0532 123 45 67', '532-123-45-67', '905321234567', '0090 532 1234567', '+90 (0532) 123 45 67']) assert.equal(cleanPhone(p), '+905321234567', p);
  for (const p of ['+994 50 123 45 67', '050 123 45 67', '501234567', '994501234567', '00994501234567', '+994 050 123 45 67']) assert.equal(cleanPhone(p), '+994501234567', p);
  assert.equal(cleanPhone('+49 1512 3456789'), '+4915123456789');
});
test('a wrong number is refused instead of saved', () => {
  for (const p of ['', null, 'Rəşad', '12345', '+90 532 123', '+994 50 123 45 6', '01512 3456789']) assert.equal(cleanPhone(p), '', String(p));
});
test('an account saved with an old spelling is still found', async () => {
  const rows = [{ id: 1, phone: '0532 123 45 67' }, { id: 2, phone: '+994501234567' }];
  const c = { query: async (q, a) => ({ rows: a.length ? rows.filter(r => r.phone === a[0]) : rows }) };
  assert.equal((await profileByPhone(c, '+905321234567')).id, 1);
  assert.equal((await profileByPhone(c, '+994501234567')).id, 2);
  assert.equal(await profileByPhone(c, '+905550000000'), undefined);
});
