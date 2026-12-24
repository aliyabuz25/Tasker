// One spelling per phone number, so a person added as "0532 123 45 67" can sign in as "+90 532 123 45 67".
// Local Turkish (10 digits, 5…) and Azerbaijani (9 digits) mobile numbers get their country code. '' = not a usable number.
export function cleanPhone(raw) {
  const s = String(raw || '').trim(), d = s.replace(/\D/g, '');
  let n = d;
  if (!s.startsWith('+')) {
    if (d.startsWith('00')) n = d.slice(2);
    else {
      const local = d.replace(/^0/, '');
      if (/^5\d{9}$/.test(local)) n = '90' + local;
      else if (/^(10|50|51|55|60|70|77|99)\d{7}$/.test(local)) n = '994' + local;
      else if (d.startsWith('0')) return '';   // a local number of another country: the country code is missing
    }
  }
  n = n.replace(/^(90|994)0(?=\d{9})/, '$1');   // "+90 0532 …"
  if (/^90/.test(n) && n.length !== 12) return '';
  if (/^994/.test(n) && n.length !== 12) return '';
  return n.length >= 9 && n.length <= 15 ? '+' + n : '';
}

// Somebody who skipped the sign-in, and the people they add, are kept apart from real accounts: their numbers are stored
// as "guest-<who skipped>:<number>", so a guest can never reach, or prepare a way into, the account of a real number.
export const isGuest = phone => String(phone || '').startsWith('guest-');
export const guestSpace = phone => isGuest(phone) ? phone.slice(0, phone.indexOf(':') + 1) : '';

// Accounts made before this rule may hold another spelling, so those are compared too.
export async function profileByPhone(c, phone) {
  const exact = (await c.query('select * from profiles where phone=$1', [phone])).rows[0];
  if (exact || !phone) return exact;
  return (await c.query('select * from profiles order by created_at', [])).rows.find(p => !isGuest(p.phone) && cleanPhone(p.phone) === phone);
}
