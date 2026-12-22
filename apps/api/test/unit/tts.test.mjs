import test from 'node:test';
import assert from 'node:assert/strict';
import { pickVoice, speechText, TTS_MAX, TTS_VOICES } from '../../src/tts.js';

test('speech text drops emoji, markdown and arrows', () => {
  assert.equal(speechText('Tapşırıq hazırdır: “Hesabat” → Rəşad\n🗓 23.12 15:00 · ⏰ 14:30\nTəsdiqləyin.'),
    'Tapşırıq hazırdır: Hesabat, Rəşad. 23.12 15:00, 14:30. Təsdiqləyin.');
  assert.equal(speechText('**Salam!** 🎉'), 'Salam!');
  assert.equal(speechText(null), '');
});
test('speech text is limited in length', () => assert.ok(speechText('söz '.repeat(2000)).length <= TTS_MAX));
test('voice follows the app language', () => {
  assert.equal(pickVoice('tr'), TTS_VOICES.tr);
  assert.equal(pickVoice('ru'), TTS_VOICES.ru);
  assert.equal(pickVoice('xx'), TTS_VOICES.az);
});
