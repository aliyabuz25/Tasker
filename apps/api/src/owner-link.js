// For an owner who cannot sign in because WhatsApp is not linked (the code goes there). Run on the server:
//   node src/owner-link.js                         lists the owners; with only one, makes a link for that person
//   node src/owner-link.js +905321234567           a link for this owner
//   node src/owner-link.js +905321234567 "Ad Soyad"   adds this number as an owner first, if it is not one yet
// The link works once and for one hour. Whoever can run this can already read the database, so it opens no new door.
import { createHash, randomBytes } from 'node:crypto';
import { createDb, uuid, nowIso } from './db.js';
import { cleanPhone, profileByPhone } from './phone.js';

const [rawPhone, rawName] = process.argv.slice(2);
const stop = msg => { console.error(msg); process.exit(1); };
const phone = rawPhone ? cleanPhone(rawPhone) : '', name = String(rawName || '').trim();
if (rawPhone && !phone) stop('This phone number is not usable. Write it with the country code: +905321234567');

const db = createDb(process.env.SQLITE_PATH || './data/leyla.sqlite');
const result = await db.tx(null, async c => {
  const owners = (await c.query(`select p.id, p.full_name, p.phone, m.company_id, co.name as company from members m
    join profiles p on p.id=m.user_id join companies co on co.id=m.company_id where m.role='owner' and coalesce(p.phone,'') not like 'guest-%' order by co.created_at, p.created_at`, [])).rows;
  if (!owners.length) return { error: 'There is no owner yet. Open the site: it starts with the setup.' };
  const list = owners.map(o => `  ${o.phone}  ${o.full_name} (${o.company})`).join('\n');
  let who = phone ? owners.find(o => cleanPhone(o.phone) === phone) : owners.length === 1 ? owners[0] : null, added = false;
  if (!who && !phone) return { error: `Several owners. Run again with one of the numbers:\n${list}` };
  if (!who) {
    if (name.length < 2) return { error: `${phone} is not an owner. To add it as one, write the name too:\n  node src/owner-link.js ${phone} "Ad Soyad"\nOwners now:\n${list}` };
    const company = owners[0];
    const p = await profileByPhone(c, phone)
      || (await c.query('insert into profiles(id, full_name, phone) values ($1,$2,$3) returning *', [uuid(), name, phone])).rows[0];
    await c.query(`insert into members(company_id,user_id,role) values ($1,$2,'owner') on conflict (company_id,user_id) do update set role='owner'`, [company.company_id, p.id]);
    who = { ...p, company_id: company.company_id, company: company.company };
    added = true;
  }
  const token = randomBytes(32).toString('base64url');
  await c.query(`insert into login_links(user_id,company_id,created_by,hash,expires_at) values ($1,$2,$1,$3,$4)
    on conflict (user_id) do update set company_id=excluded.company_id, created_by=excluded.created_by, hash=excluded.hash, expires_at=excluded.expires_at`,
    [who.id, who.company_id, createHash('sha256').update(token).digest('hex'), nowIso(3600e3)]);
  return { who, added, token };
});
if (result.error) stop(result.error);
console.log(`${result.added ? 'Added as owner: ' : 'Owner: '}${result.who.full_name}, ${result.who.phone} (${result.who.company})
Open this on your site within one hour (works once):
  ${(process.env.PUBLIC_URL || 'https://YOUR-SITE').replace(/\/+$/, '')}/#invite=${result.token}`);
process.exit(0);
