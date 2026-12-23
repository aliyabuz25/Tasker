// Voice: /transcribe through an OpenAI-compatible STT (mock), voice flag on messages. Needs DEV_SHOW_OTP=1, AI_ALLOW_PRIVATE=1
// and the mock (node test/mock-ai.mjs) reachable at MOCK_URL (default http://127.0.0.1:18777/v1).
const API = process.env.API || 'http://localhost:3000', MOCK = process.env.MOCK_URL || 'http://127.0.0.1:18777/v1';
const call = async (method, path, body, token) => {
  const r = await fetch(API + path, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: 'Bearer ' + token } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, body: await r.json().catch(() => ({})) };
};
const ok = (cond, msg) => { if (!cond) { console.error('FAIL:', msg); process.exit(1); } console.log('ok  ', msg); };
const sfx = Date.now().toString().slice(-6);
const { body: rq } = await call('POST', '/auth/request', { phone: '+99451' + sfx + '1' });
const t = (await call('POST', '/auth/verify', { phone: '+99451' + sfx + '1', code: rq.dev_code, full_name: 'Voice Owner' })).body.token;
const co = (await call('POST', '/companies', { name: 'Voice ' + sfx }, t)).body;
await call('POST', `/companies/${co.id}/members`, { full_name: 'Rəşad Məmmədov', phone: '+99451' + sfx + '2' }, t);
await call('POST', `/companies/${co.id}/members`, { full_name: 'Leyla Həsənova', phone: '+99451' + sfx + '3' }, t);
const audio = Buffer.alloc(4000, 7).toString('base64');

ok((await call('POST', '/transcribe', { audio, mime: 'audio/webm', lang: 'az' }, t)).status === 501, 'no STT configured → clear 501');
let st = (await call('GET', '/transcribe/status', null, t)).body;
ok(st.server === false && /Groq/.test(st.hint), 'status: no STT → mic explains before recording');
// chat AI in Anthropic format (like GhostCLI) + separate "Səs" settings
await call('PUT', `/companies/${co.id}/ai`, { provider: 'anthropic', base_url: 'https://ghostcli.cloud', api_key: 'gcli_testtesttest', model: 'claude-sonnet-5-5' }, t);
ok((await call('POST', '/transcribe', { audio, mime: 'audio/webm', lang: 'az' }, t)).status === 501, 'Anthropic-format AI alone cannot transcribe');
ok((await call('POST', `/companies/${co.id}/stt/test`, { preset: 'custom', base_url: MOCK, api_key: 'test-key-123', model: 'whisper-1' }, t)).body.ok === true, 'Səs: Yoxla works against the STT endpoint');
ok((await call('PUT', `/companies/${co.id}/stt`, { preset: 'custom', base_url: MOCK, api_key: 'test-key-123', model: 'whisper-1' }, t)).status === 200, 'Səs settings saved');
const sg = (await call('GET', `/companies/${co.id}/stt`, null, t)).body;
ok(sg.active === 'stt' && sg.has_key && !JSON.stringify(sg).includes('test-key-123'), 'Səs key masked, active');
st = (await call('GET', '/transcribe/status', null, t)).body;
ok(st.server === true && st.source === 'stt', 'status: STT ready');
const tr = await call('POST', '/transcribe', { audio, mime: 'audio/webm', lang: 'az' }, t);
ok(tr.status === 200 && tr.body.text.startsWith('Rəşad'), 'voice works with Anthropic AI + separate STT key');
await call('PUT', `/companies/${co.id}/stt`, { clear_key: true }, t);
await call('PUT', `/companies/${co.id}/ai`, { provider: 'openai', base_url: MOCK, api_key: 'test-key-123', model: 'mock-small' }, t);
const r = await call('POST', '/transcribe', { audio, mime: 'audio/webm', lang: 'az' }, t);
ok(r.status === 200 && r.body.text.startsWith('Rəşad sabah'), 'az audio → transcript');
ok((await call('POST', '/transcribe', { audio, mime: 'audio/webm', lang: 'ru' }, t)).body.text.includes('Рашад'), 'language is passed to STT');
ok((await call('POST', '/transcribe', { audio: '', lang: 'az' }, t)).status === 400, 'empty audio refused');
const m = await call('POST', '/messages', { body: r.body.text, voice: true }, t);
ok(m.status === 200 && m.body[0].kind === 'voice' && m.body[1].proposal_state === 'pending', 'voice transcript → voice message + draft');
const multi = await call('POST', '/messages', { body: 'Rəşad depo sayımı\nLeyla vitrin' }, t);
ok(multi.status === 200 && multi.body.length === 3 && multi.body.slice(1).every(c => c.proposal.source === 'ai' && c.proposal.assignee_ids.length === 1 && c.proposal.batch_n === 2), 'AI list answer → 2 AI cards');
const down = await call('POST', '/messages', { body: 'Rəşad depo sayımı etsin #down' }, t);
const dc = down.body[1]?.proposal;
ok(down.status === 200 && dc.source === 'rules' && /cəhd/.test(dc.ai_error || ''), 'provider down → retried, rule card with clear AI error: ' + dc?.ai_error);
const flaky = await call('POST', '/messages', { body: 'Rəşad vitrini yeniləsin #flaky' }, t);
ok(flaky.body[1]?.proposal?.source === 'ai', 'one 502 then success → AI card after retry');
// misheard words: every hearing goes to the AI, and only a text that fits them is taken
const fix = async heard => (await call('POST', '/transcribe/fix', { heard, lang: 'az' }, t)).body;
const f1 = await fix(['Rəşat anbar sayımını sabah onda', 'Rəşad anbar sayımını sabah 10:00']);
ok(f1.mended && f1.text === 'Rəşad anbar sayımını sabah 10:00.', 'misheard words are mended with the other hearing and the member names');
ok((await fix(['Rəşad vitrini yoxlasın #wild'])).text === 'Rəşad vitrini yoxlasın #wild', 'an answer that is not what was said is dropped');
ok((await fix(['Rəşad vitrini yoxlasın #down'])).mended === false, 'AI down → the words stay as they were heard');
ok((await call('POST', '/transcribe/fix', { heard: [] }, t)).status === 400, 'nothing heard → refused');
const sp = async x => (await call('POST', '/messages', { body: '#spoken bir', ...x }, t)).body[1].body;
ok(await sp({ voice: true, heard: ['#spoken iki'] }) === '#spoken iki' && await sp({}) === 'typed', 'the planner knows a spoken message and sees the other hearing');
// AI asks when the WHAT is missing, then reads the answer together with the request
const q = await call('POST', '/messages', { body: 'Rəşada 3 gün xatırlatma yarat #ask' }, t);
ok(q.body[1] && !q.body[1].proposal && q.body[1].body === 'Nəyi xatırladım?', 'missing WHAT → one question, no card');
const a = await call('POST', '/messages', { body: 'anbar hesabatını' }, t);
ok(a.body[1]?.proposal?.title?.startsWith('MOCK combined'), 'answer + earlier request → one task card');
console.log('ALL PASSED');
