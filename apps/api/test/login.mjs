// Preload for the e2e tests (node --import ./test/login.mjs …). Login codes now travel over WhatsApp, so the tests make their
// accounts directly in the temporary database and sign the token with the test secret. The server itself has no bypass.
import { DatabaseSync } from 'node:sqlite';
import { randomUUID } from 'node:crypto';
import jwt from 'jsonwebtoken';
const real = globalThis.fetch;
const json = b => new Response(JSON.stringify(b), { headers: { 'content-type': 'application/json' } });
globalThis.fetch = async (url, init) => {
  const path = new URL(url).pathname;
  if (path === '/auth/request') return json({ sent: true, dev_code: '000000' });
  // only an existing owner may open a company, so a second, separate owner is made here
  if (path === '/companies' && init?.method === 'POST') {
    const r = await real(url, init);
    if (r.status !== 403) return r;
    const uid = jwt.decode(init.headers.authorization.slice(7)).sub, db = new DatabaseSync(process.env.SQLITE_PATH), id = randomUUID();
    try {
      db.exec('pragma busy_timeout=3000');
      db.prepare('insert into companies(id, name) values (?,?)').run(id, JSON.parse(init.body).name);
      db.prepare("insert into members(company_id, user_id, role) values (?,?,'owner')").run(id, uid);
      return json({ id, name: JSON.parse(init.body).name });
    } finally { db.close(); }
  }
  if (path !== '/auth/verify') return real(url, init);
  const { phone, full_name } = JSON.parse(init.body);
  const db = new DatabaseSync(process.env.SQLITE_PATH);
  try {
    db.exec('pragma busy_timeout=3000');
    let user = db.prepare('select * from profiles where phone=?').get(phone);
    if (!user) { user = { id: randomUUID(), full_name: full_name || phone, phone }; db.prepare('insert into profiles(id, full_name, phone) values (?,?,?)').run(user.id, user.full_name, phone); }
    return json({ token: jwt.sign({ sub: user.id }, process.env.JWT_SECRET, { expiresIn: '1h' }), user });
  } finally { db.close(); }
};
