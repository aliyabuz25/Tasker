import test from 'node:test';
import assert from 'node:assert/strict';
import { isNoise, soundsLike } from '../../src/parse.js';
test('what a recogniser writes for silence is not speech', () => {
  for (const t of ['', ' ... ', 'Altyazı M.K.', 'İzlediğiniz için teşekkür ederim.', '[Music]', 'Субтитры сделал DimaTorzok', 'Thank you for watching!']) assert.equal(isNoise(t), true, t);
  for (const t of ['Anbar sayımı', 'Musiqi avadanlığını sabah yoxla', 'Altıda görüş', 'Altyazı hazırla', 'İzlədiyimiz videonu göndər', 'Thank Rashad for the report']) assert.equal(isNoise(t), false, t);
});
test('a mended text must be the same words', () => {
  assert.ok(soundsLike('Sabah 14:00-da sertifikat imtahanım var.', ['sabah on dörddə sertifika imtahanım var']));
  assert.ok(soundsLike('Rəşad hesabatı hazırlasın.', ['Rəşat hesabat hazırlasın']));
  assert.equal(soundsLike('Bu gün hava çox yaxşıdır, dostum', ['Rəşad hesabatı hazırlasın']), '');
  assert.equal(soundsLike('Rəşad', ['Rəşad hesabatı sabah hazırlasın və göndərsin']), '');
});
test('the day that was said stays', () => {
  assert.equal(soundsLike('Səhər saat 11-də görüş eləyək.', ['sabah saat ondakı görüşü yox on birdə eləyək']), '');
  assert.equal(soundsLike('Görüş saat 11-də olsun.', ['sabah görüş saat on birdə olsun']), '');
  assert.ok(soundsLike('Sabah saat 11-də görüş eləyək.', ['sabah saat ondakı görüşü yox on birdə eləyək']));
  assert.ok(soundsLike('Позвони клиенту в четверг.', ['позвони клиенту завтра нет в четверг']));
});
