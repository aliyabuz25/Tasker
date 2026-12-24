// OpenAI-compatible mock for tests: /v1/models, /v1/chat/completions (tool call from the prompt), /v1/audio/transcriptions.
// Key: test-key-123. Port: MOCK_PORT or 18777.
import http from 'node:http';
http.createServer((req, res) => {
  const chunks = []; req.on('data', c => chunks.push(c)); req.on('end', () => {
    const body = Buffer.concat(chunks);
    res.setHeader('content-type', 'application/json');
    if (req.url.startsWith('/translate')) {   // the keyless translator; "#free-down": it refuses
      const q = new URLSearchParams(body.toString()).getAll('q');
      if (q.some(t => t.includes('#free-down'))) { res.statusCode = 429; return res.end('{}'); }
      return res.end(JSON.stringify(q.map(t => t.includes('#skip') ? ['', 'az'] : t.startsWith('Already') ? ['Reworded', 'en'] : ['FREE ' + t, 'az'])));
    }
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
      const ids = [...sys.matchAll(/- ([0-9a-f-]{8,}|p\d+): ([^\n(\[]+)/g)].filter(m => user.toLowerCase().includes(m[2].trim().split(' ')[0].toLowerCase().slice(0, 4)) && !m[0].includes('[sender]')).map(m => m[1]);
      const t = (title, subtasks = []) => ({ title, subtasks, assignee_ids: ids, due_at: null, remind_at: null, priority: 'normal' });
      return res.end(JSON.stringify({ model: j.model, choices: [{ message: { tool_calls: [{ function: { name: 'create_task_draft', arguments: JSON.stringify({ tasks: [t('Süd al'), t('Anbarı say', ['un', 'şəkər']), t('Banka zəng et')] }) } }] } }] }));
    }
    if (sys.startsWith('You translate short')) return res.end(JSON.stringify({ model: j.model, choices: [{ message: { tool_calls: [{ function: { name: 'create_task_draft', arguments: JSON.stringify({ reply: '', tasks: [{ title: 'translation', assignee_ids: [], subtasks: user.split('\n').filter(l => !l.includes('#skip')).map(l => l.replace('| ', '| XX ')).reverse() }] }) } }] } }] }));
    if (sys.startsWith('You break one job')) return res.end(JSON.stringify({ model: j.model, choices: [{ message: { tool_calls: [{ function: { name: 'create_task_draft', arguments: JSON.stringify({ reply: 'Olur.', tasks: [{ title: 'x', subtasks: ['Yer ayırt', 'Listeyi çıkar', 'Malzemeyi topla'] }] }) } }] } }] }));
    if (sys.startsWith('You correct speech')) {   // "#wild": an answer that has nothing to do with what was heard
      if (user.includes('#down')) { res.statusCode = 400; return res.end('{"error":"no"}'); }
      const reply = user.includes('#wild') ? 'Bakıda hava bu gün çox gözəldir, gəzməyə çıxmaq olar' : (user.split('\n').at(-1) + (sys.includes('Rəşad Məmmədov') ? '.' : ''));
      return res.end(JSON.stringify({ model: j.model, choices: [{ message: { tool_calls: [{ function: { name: 'create_task_draft', arguments: JSON.stringify({ reply, tasks: [] }) } }] } }] }));
    }
    if (user.includes('#spoken')) return res.end(JSON.stringify({ model: j.model, choices: [{ message: { tool_calls: [{ function: { name: 'create_task_draft', arguments: JSON.stringify({ tasks: [], reply: sys.includes('THIS MESSAGE WAS SPOKEN') ? (sys.match(/also heard:\n- (.*)/) || [])[1] || 'spoken' : 'typed' }) } }] } }] }));
    globalThis.hits = (globalThis.hits || 0) + 1;
    if (user.includes('#down')) { res.statusCode = 503; return res.end('{"error":"overloaded"}'); }        // always failing provider
    if (user.includes('#flaky') && (globalThis.flaky = (globalThis.flaky || 0) + 1) % 2) { res.statusCode = 502; return res.end('{}'); }  // fails every other call
    const ids = [...sys.matchAll(/- ([0-9a-f-]{8,}|[up]\d+): ([^\n(\[]+)/g)].filter(m => user.toLowerCase().includes(m[2].trim().split(' ')[0].toLowerCase().slice(0, 4)) && !m[0].includes('[sender]')).map(m => m[1]);
    // clarify flow: "#ask" -> one question; the answer (history holds the question) -> full task
    if (user.includes('#ask')) return res.end(JSON.stringify({ model: j.model, choices: [{ message: { tool_calls: [{ function: { name: 'create_task_draft', arguments: JSON.stringify({ tasks: [], edits: [], reply: 'Nəyi xatırladım?' }) } }] } }] }));
    if (sys.includes('Leyla: Nəyi xatırladım?')) return res.end(JSON.stringify({ model: j.model, choices: [{ message: { tool_calls: [{ function: { name: 'create_task_draft', arguments: JSON.stringify({ tasks: [{ title: 'MOCK combined: ' + user.slice(0, 30), assignee_ids: ids, due_at: null, remind_at: null, priority: 'normal' }] }) } }] } }] }));
    const one = (u, who) => ({ title: 'MOCK: ' + u.slice(0, 40), assignee_ids: who, due_at: null, remind_at: null, priority: 'normal' });
    // "#answer {json}": exactly this answer; {{Title}} becomes the id of that open task, {{@Name}} of that member, {{!Note}} of that saved reminder
    if (user.includes('#answer')) {
      const idOf = n => (n[0] === '@' ? sys.match(new RegExp(`- ([0-9a-f-]{36}|[ptr]\\d+): ${n.slice(1)}`)) : n[0] === '!' ? sys.match(new RegExp(`- ([0-9a-f-]{36}|[ptr]\\d+): ${n.slice(1)} · [A-Z]`)) : sys.match(new RegExp(`- ([0-9a-f-]{36}|[ptr]\\d+): ${n} · [0-9a-fp-]`)))?.[1] || 'missing';
      return res.end(JSON.stringify({ model: j.model, choices: [{ message: { tool_calls: [{ function: { name: 'create_task_draft', arguments: user.slice(user.indexOf('#answer') + 7).replace(/\{\{(.+?)\}\}/g, (_, n) => idOf(n)) } }] } }] }));
    }
    // the current answer shape: a task with two reminders, a separate reminder, a reminder for an open task
    if (user.includes('#kinds')) {
      const at = h => new Date(Date.now() + h * 3600e3).toISOString(), me = (sys.match(/- ([0-9a-f-]{36}|[ptr]\d+): [^\n]*\[sender\]/) || [])[1], open = (sys.match(/- ([0-9a-f-]{36}|[ptr]\d+): Sayım /) || [])[1];
      return res.end(JSON.stringify({ model: j.model, choices: [{ message: { tool_calls: [{ function: { name: 'create_task_draft', arguments: JSON.stringify({ reply: 'Hazırdır.', tasks: [
        { kind: 'task', title: 'Teklif', assignee_ids: ids, due_at: at(48), priority: 'normal', reminders: [{ remind_at: at(47), repeat: null, user_ids: [me] }, { remind_at: at(24), repeat: null }] },
        { kind: 'reminder', title: 'İlaç iç', assignee_ids: [], due_at: at(5), duration_min: 30, subtasks: ['su al'], priority: 'normal', reminders: [{ remind_at: at(3), repeat: { every: 'day', count: 3 } }] },
        { kind: 'reminder', title: 'Sayım', assignee_ids: [], due_at: null, priority: 'normal', reminders: [{ remind_at: at(2), repeat: null }], task_id: open },
        { kind: 'task', title: 'Sade', assignee_ids: [], due_at: at(30), priority: 'normal', reminders: [] }] }) } }] } }] }));
    }
    const lines = user.split('\n').filter(Boolean);
    // several lines -> new list shape { tasks: [...] }; one line -> old single shape (both must work)
    const firstOf = id => (sys.split('\n').find(x => x.startsWith(`- ${id}: `)) || '').slice(id.length + 4).trim().split(' ')[0].toLowerCase().slice(0, 4) || '#';
    const args = lines.length > 1 ? { tasks: lines.map(l => one(l, ids.filter(id => l.toLowerCase().includes(firstOf(id))))) } : one(user, ids);
    res.end(JSON.stringify({ model: j.model, choices: [{ message: { tool_calls: [{ function: { name: 'create_task_draft', arguments: JSON.stringify(args) } }] } }] }));
  });
}).listen(Number(process.env.MOCK_PORT || 18777), '0.0.0.0', () => console.log('mock on', process.env.MOCK_PORT || 18777));
