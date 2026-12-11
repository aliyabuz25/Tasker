// OpenAI-compatible mock for tests: /v1/models, /v1/chat/completions (tool call from the prompt), /v1/audio/transcriptions.
// Key: test-key-123. Port: MOCK_PORT or 18777.
import http from 'node:http';
http.createServer((req, res) => {
  const chunks = []; req.on('data', c => chunks.push(c)); req.on('end', () => {
    const body = Buffer.concat(chunks);
    res.setHeader('content-type', 'application/json');
    if (req.headers.authorization !== 'Bearer test-key-123') { res.statusCode = 401; return res.end('{"error":"bad key"}'); }
    if (req.url.endsWith('/models')) return res.end(JSON.stringify({ data: [{ id: 'mock-small' }, { id: 'mock-large' }, { id: 'whisper-1' }] }));
    if (req.url.endsWith('/audio/transcriptions')) {
      const s = body.toString('latin1');
      if (!/multipart\/form-data/.test(req.headers['content-type'] || '') || !s.includes('name="file"')) { res.statusCode = 400; return res.end('{"error":"no file"}'); }
      const lang = (s.match(/name="language"\r\n\r\n(\w+)/) || [])[1] || '';
      return res.end(JSON.stringify({ text: lang === 'ru' ? 'Рашад завтра проверить склад' : 'Rəşad sabah saat 15:00-a qədər depo sayımını bitirsin' }));
    }
    const j = JSON.parse(body.toString() || '{}'); const sys = j.messages[0].content, raw = j.messages[1].content;
    // a photo comes as [{type:'text'}, {type:'image_url'}]: answer with the tasks "seen" on the paper
    const user = Array.isArray(raw) ? raw.filter(p => p.type === 'text').map(p => p.text).join('\n') : raw;
    if (Array.isArray(raw) && raw.some(p => p.type === 'image_url' && /^data:image\/(jpeg|png|webp);base64,/.test(p.image_url?.url || ''))) {
      if (!sys.includes('A PHOTO comes with this message')) { res.statusCode = 400; return res.end('{"error":"no photo rule"}'); }
      const ids = [...sys.matchAll(/- ([0-9a-f-]{8,}): ([^\n(\[]+)/g)].filter(m => user.toLowerCase().includes(m[2].trim().split(' ')[0].toLowerCase().slice(0, 4)) && !m[0].includes('[sender]')).map(m => m[1]);
      const t = (title, subtasks = []) => ({ title, subtasks, assignee_ids: ids, due_at: null, remind_at: null, priority: 'normal' });
      return res.end(JSON.stringify({ model: j.model, choices: [{ message: { tool_calls: [{ function: { name: 'create_task_draft', arguments: JSON.stringify({ tasks: [t('Süd al'), t('Anbarı say', ['un', 'şəkər']), t('Banka zəng et')] }) } }] } }] }));
    }
    globalThis.hits = (globalThis.hits || 0) + 1;
    if (user.includes('#down')) { res.statusCode = 503; return res.end('{"error":"overloaded"}'); }        // always failing provider
    if (user.includes('#flaky') && globalThis.hits % 2) { res.statusCode = 502; return res.end('{}'); }  // fails every other call
    const ids = [...sys.matchAll(/- ([0-9a-f-]{8,}|u\d): ([^\n(\[]+)/g)].filter(m => user.toLowerCase().includes(m[2].trim().split(' ')[0].toLowerCase().slice(0, 4)) && !m[0].includes('[sender]')).map(m => m[1]);
    // clarify flow: "#ask" -> one question; the answer (history holds the question) -> full task
    if (user.includes('#ask')) return res.end(JSON.stringify({ model: j.model, choices: [{ message: { tool_calls: [{ function: { name: 'create_task_draft', arguments: JSON.stringify({ tasks: [], edits: [], reply: 'Nəyi xatırladım?' }) } }] } }] }));
    if (sys.includes('Leyla: Nəyi xatırladım?')) return res.end(JSON.stringify({ model: j.model, choices: [{ message: { tool_calls: [{ function: { name: 'create_task_draft', arguments: JSON.stringify({ tasks: [{ title: 'MOCK combined: ' + user.slice(0, 30), assignee_ids: ids, due_at: null, remind_at: null, priority: 'normal' }] }) } }] } }] }));
    const one = (u, who) => ({ title: 'MOCK: ' + u.slice(0, 40), assignee_ids: who, due_at: null, remind_at: null, priority: 'normal' });
    const lines = user.split('\n').filter(Boolean);
    // several lines -> new list shape { tasks: [...] }; one line -> old single shape (both must work)
    const firstOf = id => (sys.split('\n').find(x => x.startsWith(`- ${id}: `)) || '').slice(id.length + 4).trim().split(' ')[0].toLowerCase().slice(0, 4) || '#';
    const args = lines.length > 1 ? { tasks: lines.map(l => one(l, ids.filter(id => l.toLowerCase().includes(firstOf(id))))) } : one(user, ids);
    res.end(JSON.stringify({ model: j.model, choices: [{ message: { tool_calls: [{ function: { name: 'create_task_draft', arguments: JSON.stringify(args) } }] } }] }));
  });
}).listen(Number(process.env.MOCK_PORT || 18777), '0.0.0.0', () => console.log('mock on', process.env.MOCK_PORT || 18777));
