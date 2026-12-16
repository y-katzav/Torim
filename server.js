import express from 'express';
import session from 'cookie-session';
import { OAuth2Client } from 'google-auth-library';
import { DatabaseSync } from 'node:sqlite';

const E = process.env, DEMO = E.DEMO === '1';
if (!E.SESSION_SECRET) throw new Error('SESSION_SECRET חסר');
const db = new DatabaseSync('data.db');
db.exec(`
CREATE TABLE IF NOT EXISTS business(id INTEGER PRIMARY KEY, owner TEXT UNIQUE, name TEXT);
CREATE TABLE IF NOT EXISTS service(id INTEGER PRIMARY KEY, business INT, name TEXT, price REAL, minutes INT);
CREATE TABLE IF NOT EXISTS booking(id INTEGER PRIMARY KEY, service INT, business INT, client TEXT, client_name TEXT,
 starts INT, ends INT, price REAL, fee REAL, status TEXT, token TEXT, tokef TEXT, charge_id TEXT, consent_at INT);`);
const one = (q, ...a) => db.prepare(q).get(...a);
const all = (q, ...a) => db.prepare(q).all(...a);
const run = (q, ...a) => db.prepare(q).run(...a);

// 5% מהעסקה, ולכל היותר 100 ₪ (תקרת דמי הביטול בעסקת מכר מרחוק)
const feeOf = price => Math.round(Math.min(price * 0.05, 100) * 100) / 100;
const clash = (biz, s, e) => one("SELECT 1 FROM booking WHERE business=? AND status='confirmed' AND starts<? AND ends>?", biz, e, s);

async function hyp(params, raw = '') {
  const q = new URLSearchParams({ ...params, Masof: E.HYP_MASOF, PassP: E.HYP_PASSP });
  const res = await fetch(`https://pay.hyp.co.il/p/?${q}${raw && '&' + raw}`, { signal: AbortSignal.timeout(20000) });
  return (await res.text()).trim();
}

// חיוב דמי הביטול. מעבר הסטטוס לפני החיוב מונע חיוב כפול
async function chargeFee(b, reason) {
  const lock = run("UPDATE booking SET status='charging' WHERE id=? AND status='confirmed'", b.id);
  if (!lock.changes) return 'לא ניתן לבטל את התור הזה';
  let status = 'fee_failed', id = null;
  try {
    if (DEMO) { status = reason; id = 'demo'; }
    else {
      const r = new URLSearchParams(await hyp({ action: 'soft', Amount: b.fee, CC: b.token, Token: 'True',
        Tmonth: b.tokef.slice(2), Tyear: b.tokef.slice(0, 2), UserId: '000000000', ClientName: b.client_name,
        email: b.client, Info: `דמי ביטול תור ${b.id}`, SendHesh: 'True', UTF8: 'True', UTF8out: 'True', Coin: 1 }));
      if (r.get('CCode') === '0') { status = reason; id = r.get('Id'); }
    }
  } catch (err) { console.error('charge', b.id, err.message); status = 'fee_unknown'; } // לבדוק בפורטל HYP
  run('UPDATE booking SET status=?, charge_id=? WHERE id=?', status, id, b.id);
}

const app = express();
app.use(express.json());
app.use(session({ keys: [E.SESSION_SECRET], sameSite: 'lax', httpOnly: true, secure: E.BASE_URL.startsWith('https'), maxAge: 7 * 864e5 }));
app.use(express.static('public'));
const auth = (req, res, next) => req.session.user ? next() : res.status(401).json({ error: 'צריך להתחבר' });
const fail = (res, error) => res.status(400).json({ error });
const mine = req => one('SELECT * FROM business WHERE owner=?', req.session.user.email);

app.get('/api/config', (req, res) => res.json({ clientId: E.GOOGLE_CLIENT_ID, user: req.session.user || null }));
app.post('/api/login', async (req, res) => {
  try {
    const t = await new OAuth2Client().verifyIdToken({ idToken: req.body.credential, audience: E.GOOGLE_CLIENT_ID });
    const p = t.getPayload();
    if (!p.email_verified) throw new Error();
    req.session.user = { email: p.email, name: p.name }; res.json({});
  } catch { fail(res, 'ההתחברות נכשלה'); }
});
app.post('/api/logout', (req, res) => { req.session = null; res.json({}); });

app.get('/api/business/:id', (req, res) => {
  const b = one('SELECT id,name FROM business WHERE id=?', req.params.id);
  if (!b) return res.status(404).json({ error: 'העסק לא נמצא' });
  res.json({ ...b, services: all('SELECT * FROM service WHERE business=?', b.id).map(s => ({ ...s, fee: feeOf(s.price) })) });
});

// צד נותן השירות
app.post('/api/business', auth, (req, res) => {
  const name = String(req.body.name || '').trim();
  if (!name) return fail(res, 'חסר שם עסק');
  run('INSERT INTO business(owner,name) VALUES(?,?) ON CONFLICT(owner) DO UPDATE SET name=excluded.name', req.session.user.email, name);
  res.json({});
});
app.post('/api/service', auth, (req, res) => {
  const b = mine(req), { name, price, minutes } = req.body;
  if (!b || !name || !(price > 0) || !(minutes > 0)) return fail(res, 'פרטי שירות לא תקינים');
  run('INSERT INTO service(business,name,price,minutes) VALUES(?,?,?,?)', b.id, String(name), +price, +minutes);
  res.json({});
});
app.get('/api/me', auth, (req, res) => {
  const b = mine(req);
  const q = 'SELECT k.id,k.starts,k.fee,k.status,k.client_name,s.name service,z.name business FROM booking k JOIN service s ON s.id=k.service JOIN business z ON z.id=k.business WHERE k.status!=\'pending\' AND ';
  res.json({ business: b || null,
    bookings: all(q + 'k.client=? ORDER BY k.starts', req.session.user.email),
    incoming: b ? all(q + 'k.business=? ORDER BY k.starts', b.id) : [] });
});

// צד הלקוח
app.post('/api/book', auth, async (req, res) => {
  const s = one('SELECT * FROM service WHERE id=?', req.body.service);
  const starts = Date.parse(req.body.starts), u = req.session.user;
  if (!s || !(starts > Date.now())) return fail(res, 'בחרו שירות ומועד עתידי');
  if (!req.body.consent) return fail(res, 'יש לאשר את תנאי הביטול');
  const ends = starts + s.minutes * 60000, fee = feeOf(s.price);
  if (clash(s.business, starts, ends)) return fail(res, 'המועד תפוס');
  const { lastInsertRowid: id } = run('INSERT INTO booking(service,business,client,client_name,starts,ends,price,fee,status,consent_at) VALUES(?,?,?,?,?,?,?,?,?,?)',
    s.id, s.business, u.email, u.name, starts, ends, s.price, fee, DEMO ? 'confirmed' : 'pending', Date.now());
  if (DEMO) return res.json({ url: '/?done=1' });
  // J5: תפיסת מסגרת לשמירת הכרטיס, בלי חיוב
  const signed = await hyp({ action: 'APISign', What: 'SIGN', KEY: E.HYP_KEY, Sign: 'True', J5: 'True', MoreData: 'True',
    Amount: fee, Order: String(id), Info: `שמירת כרטיס לתור ${id}`, ClientName: u.name, email: u.email,
    UTF8: 'True', UTF8out: 'True', Coin: 1, Tash: 1, PageLang: 'HEB' });
  if (!signed.includes('signature=')) { console.error('SIGN', signed); return fail(res, 'שגיאה בחיבור לסליקה'); }
  res.json({ url: `https://pay.hyp.co.il/p/?${signed}` });
});

// כתובת ההצלחה שמגדירים בפורטל HYP
app.get('/hyp/success', async (req, res) => {
  try {
    const raw = req.originalUrl.split('?')[1] || '', q = new URLSearchParams(raw);
    const b = one("SELECT * FROM booking WHERE id=? AND status='pending'", q.get('Order'));
    const v = new URLSearchParams(await hyp({ action: 'APISign', What: 'VERIFY', KEY: E.HYP_KEY }, raw));
    if (!b || v.get('CCode') !== '0' || q.get('CCode') !== '700' || +q.get('Amount') !== b.fee) throw new Error('verify ' + q.get('CCode'));
    const t = new URLSearchParams(await hyp({ action: 'getToken', TransId: q.get('Id'), allowFalse: 'True' }));
    if (!t.get('Token')) throw new Error('token ' + t.get('CCode'));
    if (clash(b.business, b.starts, b.ends)) return res.redirect('/?done=taken');
    run("UPDATE booking SET status='confirmed', token=?, tokef=? WHERE id=?", t.get('Token'), t.get('Tokef'), b.id);
    res.redirect('/?done=1');
  } catch (err) { console.error(err.message); res.redirect('/?done=0'); }
});

// לקוח מבטל: נגבים 5%. ספק מבטל: בלי חיוב. אי הגעה: הספק מחייב אחרי מועד התור
app.post('/api/booking/:id/:action', auth, async (req, res) => {
  const b = one('SELECT * FROM booking WHERE id=?', req.params.id), a = req.params.action;
  const isClient = b?.client === req.session.user.email, isOwner = b && mine(req)?.id === b.business;
  let error;
  if (a === 'cancel' && isClient && b.starts > Date.now()) error = await chargeFee(b, 'cancelled_paid');
  else if (a === 'noshow' && isOwner && b.starts < Date.now()) error = await chargeFee(b, 'noshow_paid');
  else if (a === 'release' && isOwner) run("UPDATE booking SET status='cancelled_free' WHERE id=? AND status='confirmed'", b.id);
  else return fail(res, 'הפעולה לא אפשרית');
  error ? fail(res, error) : res.json({});
});

app.listen(3000, () => console.log(E.BASE_URL));
