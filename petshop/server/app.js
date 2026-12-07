import express from 'express';
import cors from 'cors';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import crypto from 'node:crypto';
import { all, get, run, tx, ready } from './db.js';

if (process.env.VERCEL && !process.env.JWT_SECRET) throw new Error('Defina JWT_SECRET nas variáveis de ambiente da Vercel');
const SECRET = process.env.JWT_SECRET || crypto.randomBytes(32).toString('hex');
if (!process.env.JWT_SECRET) console.warn('[aviso] JWT_SECRET não definido: sessões serão invalidadas ao reiniciar.');
const SLOT_CAPACITY = Number(process.env.SLOT_CAPACITY || 2);
const OPEN_SLOTS = ['09:00','09:30','10:00','10:30','11:00','11:30','13:00','13:30','14:00','14:30','15:00','15:30','16:00','16:30','17:00'];

const app = express();
app.use(cors());
app.use(express.json({ limit: '100kb' }));
app.use('/api', (_req, _res, next) => ready.then(() => next(), next)); // garante schema/seed

// ---------- helpers ----------
// "Hoje" e "agora" no fuso do petshop (o servidor da Vercel roda em UTC).
const TZ = process.env.SHOP_TZ || 'America/Sao_Paulo';
const brNow = () => {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: TZ, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).formatToParts(new Date()).map((x) => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}` };
};
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const bad = (res, msg, code = 400) => res.status(code).json({ error: msg });
const sign = (u) => jwt.sign({ id: u.id, role: u.role }, SECRET, { expiresIn: '7d' });
const pub = (u) => ({ id: u.id, name: u.name, email: u.email, phone: u.phone, role: u.role });

async function auth(req, res, next) {
  const h = req.headers.authorization || '';
  try {
    const p = jwt.verify(h.replace('Bearer ', ''), SECRET);
    const u = await get('SELECT * FROM users WHERE id=?', [p.id]);
    if (!u) return bad(res, 'Sessão inválida', 401);
    req.user = u; next();
  } catch (e) { bad(res, 'Faça login para continuar', 401); }
}
const admin = (req, res, next) => (req.user.role === 'admin' ? next() : bad(res, 'Acesso restrito', 403));
const isDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s || '') && !isNaN(new Date(s));
const str = (v, max = 200) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

// rate limit simples para login/registro
const hits = new Map();
function limit(req, res, next) {
  const k = req.ip, now = Date.now();
  const arr = (hits.get(k) || []).filter((t) => now - t < 60_000);
  if (arr.length >= 20) return bad(res, 'Muitas tentativas. Aguarde um minuto.', 429);
  arr.push(now); hits.set(k, arr); next();
}

// ---------- auth ----------
app.post('/api/auth/register', limit, wrap(async (req, res) => {
  const name = str(req.body.name, 100), email = str(req.body.email, 120).toLowerCase(), phone = str(req.body.phone, 30);
  const password = req.body.password || '';
  if (!name || !/^\S+@\S+\.\S+$/.test(email)) return bad(res, 'Nome e e-mail válidos são obrigatórios');
  if (password.length < 6) return bad(res, 'A senha deve ter ao menos 6 caracteres');
  if (await get('SELECT 1 FROM users WHERE email=?', [email])) return bad(res, 'E-mail já cadastrado', 409);
  const r = await run('INSERT INTO users (name,email,phone,password_hash) VALUES (?,?,?,?)', [name, email, phone, bcrypt.hashSync(password, 10)]);
  const u = await get('SELECT * FROM users WHERE id=?', [r.id]);
  res.status(201).json({ token: sign(u), user: pub(u) });
}));

app.post('/api/auth/login', limit, wrap(async (req, res) => {
  const u = await get('SELECT * FROM users WHERE email=?', [str(req.body.email, 120).toLowerCase()]);
  if (!u || !bcrypt.compareSync(req.body.password || '', u.password_hash)) return bad(res, 'E-mail ou senha incorretos', 401);
  res.json({ token: sign(u), user: pub(u) });
}));

app.get('/api/me', auth, (req, res) => res.json(pub(req.user)));
app.put('/api/me', auth, wrap(async (req, res) => {
  const name = str(req.body.name, 100) || req.user.name, phone = str(req.body.phone, 30);
  await run('UPDATE users SET name=?, phone=? WHERE id=?', [name, phone, req.user.id]);
  res.json(pub(await get('SELECT * FROM users WHERE id=?', [req.user.id])));
}));

// ---------- público ----------
app.get('/api/products', wrap(async (req, res) => {
  const { category, q } = req.query;
  let sql = 'SELECT * FROM products WHERE active=1';
  const args = [];
  if (category) { sql += ' AND category=?'; args.push(String(category)); }
  if (q) { sql += ' AND (name LIKE ? OR description LIKE ?)'; args.push(`%${q}%`, `%${q}%`); }
  res.json(await all(sql + ' ORDER BY name', args));
}));
app.get('/api/categories', wrap(async (_req, res) =>
  res.json((await all('SELECT DISTINCT category FROM products WHERE active=1 ORDER BY category')).map((r) => r.category))));
app.get('/api/services', wrap(async (_req, res) => res.json(await all('SELECT * FROM services WHERE active=1 ORDER BY id'))));

app.get('/api/availability', wrap(async (req, res) => {
  const { date } = req.query;
  if (!isDate(date)) return bad(res, 'Data inválida');
  const d = new Date(date + 'T12:00:00');
  if (d.getDay() === 0) return res.json({ date, slots: [] }); // domingo fechado
  const taken = await all("SELECT time, COUNT(*) c FROM appointments WHERE date=? AND status!='cancelado' GROUP BY time", [date]);
  const map = Object.fromEntries(taken.map((t) => [t.time, t.c]));
  const now = brNow();
  const slots = OPEN_SLOTS.filter((t) => (map[t] || 0) < SLOT_CAPACITY && !(date < now.date || (date === now.date && t <= now.time)));
  res.json({ date, slots });
}));

// ---------- pets ----------
const ownPet = async (id, user) => {
  const p = await get('SELECT * FROM pets WHERE id=?', [id]);
  return p && (p.user_id === user.id || user.role === 'admin') ? p : null;
};
const petBody = (b) => ({
  name: str(b.name, 60), species: ['cachorro', 'gato', 'outro'].includes(b.species) ? b.species : 'cachorro',
  breed: str(b.breed, 60), size: ['P', 'M', 'G'].includes(b.size) ? b.size : 'M',
  birthdate: isDate(b.birthdate) ? b.birthdate : null, notes: str(b.notes, 500),
});

app.get('/api/pets', auth, wrap(async (req, res) => {
  const pets = await all('SELECT * FROM pets WHERE user_id=? ORDER BY name', [req.user.id]);
  for (const p of pets) p.vaccines = await all('SELECT * FROM vaccines WHERE pet_id=? ORDER BY date DESC', [p.id]);
  res.json(pets);
}));
app.post('/api/pets', auth, wrap(async (req, res) => {
  const p = petBody(req.body);
  if (!p.name) return bad(res, 'Informe o nome do pet');
  const r = await run('INSERT INTO pets (user_id,name,species,breed,size,birthdate,notes) VALUES (?,?,?,?,?,?,?)',
    [req.user.id, p.name, p.species, p.breed, p.size, p.birthdate, p.notes]);
  res.status(201).json({ id: r.id, ...p, vaccines: [] });
}));
app.put('/api/pets/:id', auth, wrap(async (req, res) => {
  if (!(await ownPet(req.params.id, req.user))) return bad(res, 'Pet não encontrado', 404);
  const p = petBody(req.body);
  if (!p.name) return bad(res, 'Informe o nome do pet');
  await run('UPDATE pets SET name=?,species=?,breed=?,size=?,birthdate=?,notes=? WHERE id=?',
    [p.name, p.species, p.breed, p.size, p.birthdate, p.notes, req.params.id]);
  res.json({ ok: true });
}));
app.delete('/api/pets/:id', auth, wrap(async (req, res) => {
  if (!(await ownPet(req.params.id, req.user))) return bad(res, 'Pet não encontrado', 404);
  if (await get("SELECT 1 FROM appointments WHERE pet_id=? AND status='agendado'", [req.params.id]))
    return bad(res, 'Cancele os agendamentos deste pet antes de removê-lo', 409);
  await tx(async (t) => {
    await run('DELETE FROM appointments WHERE pet_id=?', [req.params.id], t);
    await run('DELETE FROM vaccines WHERE pet_id=?', [req.params.id], t);
    await run('DELETE FROM pets WHERE id=?', [req.params.id], t);
  });
  res.json({ ok: true });
}));
app.post('/api/pets/:id/vaccines', auth, wrap(async (req, res) => {
  if (!(await ownPet(req.params.id, req.user))) return bad(res, 'Pet não encontrado', 404);
  const name = str(req.body.name, 80);
  if (!name || !isDate(req.body.date)) return bad(res, 'Informe vacina e data');
  const next = isDate(req.body.next_date) ? req.body.next_date : null;
  const r = await run('INSERT INTO vaccines (pet_id,name,date,next_date) VALUES (?,?,?,?)', [req.params.id, name, req.body.date, next]);
  res.status(201).json({ id: r.id, name, date: req.body.date, next_date: next });
}));
app.delete('/api/vaccines/:id', auth, wrap(async (req, res) => {
  const v = await get('SELECT * FROM vaccines WHERE id=?', [req.params.id]);
  if (!v || !(await ownPet(v.pet_id, req.user))) return bad(res, 'Não encontrado', 404);
  await run('DELETE FROM vaccines WHERE id=?', [v.id]);
  res.json({ ok: true });
}));

// ---------- agendamentos ----------
const APPT_SQL = `SELECT a.*, p.name pet_name, s.name service_name, s.price service_price, u.name customer_name, u.phone customer_phone
  FROM appointments a JOIN pets p ON p.id=a.pet_id JOIN services s ON s.id=a.service_id JOIN users u ON u.id=a.user_id`;

app.get('/api/appointments', auth, wrap(async (req, res) =>
  res.json(await all(APPT_SQL + ' WHERE a.user_id=? ORDER BY a.date DESC, a.time DESC', [req.user.id]))));

app.post('/api/appointments', auth, wrap(async (req, res) => {
  const { pet_id, service_id, date, time } = req.body;
  if (!isDate(date) || !OPEN_SLOTS.includes(time)) return bad(res, 'Data ou horário inválido');
  const pet = await get('SELECT * FROM pets WHERE id=? AND user_id=?', [pet_id, req.user.id]);
  const svc = await get('SELECT * FROM services WHERE id=? AND active=1', [service_id]);
  if (!pet || !svc) return bad(res, 'Pet ou serviço inválido');
  const now = brNow();
  const result = await tx(async (t) => {
    const c = (await get("SELECT COUNT(*) c FROM appointments WHERE date=? AND time=? AND status!='cancelado'", [date, time], t)).c;
    const past = date < now.date || (date === now.date && time <= now.time);
    if (new Date(date + 'T12:00:00').getDay() === 0 || past || c >= SLOT_CAPACITY) return null;
    return run('INSERT INTO appointments (user_id,pet_id,service_id,date,time,notes) VALUES (?,?,?,?,?,?)',
      [req.user.id, pet.id, svc.id, date, time, str(req.body.notes, 300)], t);
  });
  if (!result) return bad(res, 'Horário indisponível. Escolha outro.', 409);
  res.status(201).json({ id: result.id });
}));

app.post('/api/appointments/:id/cancel', auth, wrap(async (req, res) => {
  const a = await get('SELECT * FROM appointments WHERE id=? AND user_id=?', [req.params.id, req.user.id]);
  if (!a) return bad(res, 'Agendamento não encontrado', 404);
  if (a.status !== 'agendado') return bad(res, 'Este agendamento não pode ser cancelado');
  await run("UPDATE appointments SET status='cancelado' WHERE id=?", [a.id]);
  res.json({ ok: true });
}));

// ---------- pedidos ----------
const ORDER_STATUS = ['pendente', 'confirmado', 'em preparo', 'pronto', 'entregue', 'cancelado'];
const FREE_SHIPPING = Number(process.env.FREE_SHIPPING_FROM || 150), SHIPPING_FEE = Number(process.env.SHIPPING_FEE || 12);

app.post('/api/orders', auth, wrap(async (req, res) => {
  const items = Array.isArray(req.body.items) ? req.body.items : [];
  if (!items.length) return bad(res, 'Carrinho vazio');
  const delivery = req.body.delivery === 'entrega' ? 'entrega' : 'retirada';
  const address = str(req.body.address, 250);
  if (delivery === 'entrega' && !address) return bad(res, 'Informe o endereço de entrega');
  const payment = ['pix', 'cartao', 'dinheiro'].includes(req.body.payment) ? req.body.payment : 'pix';
  try {
    const id = await tx(async (t) => {
      let total = 0; const lines = [];
      for (const it of items) {
        const qty = Math.floor(Number(it.qty));
        const p = await get('SELECT * FROM products WHERE id=? AND active=1', [it.product_id], t);
        if (!p || !(qty > 0) || qty > 99) throw new Error('Item inválido no carrinho');
        if (p.stock < qty) throw new Error(`Estoque insuficiente para "${p.name}" (restam ${p.stock})`);
        total += p.price * qty; lines.push([p, qty]);
      }
      const fee = delivery === 'entrega' && total < FREE_SHIPPING ? SHIPPING_FEE : 0;
      total = Math.round((total + fee) * 100) / 100;
      const r = await run('INSERT INTO orders (user_id,total,delivery,address,payment,notes) VALUES (?,?,?,?,?,?)',
        [req.user.id, total, delivery, delivery === 'entrega' ? address : null, payment, str(req.body.notes, 300)], t);
      for (const [p, qty] of lines) {
        await run('INSERT INTO order_items (order_id,product_id,name,price,qty) VALUES (?,?,?,?,?)', [r.id, p.id, p.name, p.price, qty], t);
        const u = await run('UPDATE products SET stock=stock-? WHERE id=? AND stock>=?', [qty, p.id, qty], t);
        if (!u.changes) throw new Error(`Estoque insuficiente para "${p.name}"`);
      }
      return r.id;
    });
    res.status(201).json({ id });
  } catch (e) { bad(res, e.message, 409); }
}));

const withItems = async (orders) => {
  for (const o of orders) o.items = await all('SELECT * FROM order_items WHERE order_id=?', [o.id]);
  return orders;
};
app.get('/api/orders', auth, wrap(async (req, res) =>
  res.json(await withItems(await all('SELECT * FROM orders WHERE user_id=? ORDER BY id DESC', [req.user.id])))));

// ---------- admin ----------
const adm = [auth, admin];

app.get('/api/admin/stats', ...adm, wrap(async (_req, res) => {
  res.json({
    ordersPending: (await get("SELECT COUNT(*) c FROM orders WHERE status='pendente'")).c,
    revenueMonth: (await get("SELECT COALESCE(SUM(total),0) s FROM orders WHERE status!='cancelado' AND strftime('%Y-%m',created_at)=strftime('%Y-%m','now')")).s,
    appointmentsToday: (await get("SELECT COUNT(*) c FROM appointments WHERE date=? AND status='agendado'", [brNow().date])).c,
    customers: (await get("SELECT COUNT(*) c FROM users WHERE role='customer'")).c,
    lowStock: await all('SELECT id,name,stock FROM products WHERE active=1 AND stock<=5 ORDER BY stock'),
  });
}));

const prodBody = (b) => ({
  name: str(b.name, 120), category: str(b.category, 40), description: str(b.description, 500),
  price: Number(b.price), stock: Math.floor(Number(b.stock)), emoji: str(b.emoji, 8) || '🐾',
  active: b.active === 0 || b.active === false ? 0 : 1,
});
const prodOk = (p) => p.name && p.category && p.price >= 0 && Number.isFinite(p.price) && p.stock >= 0;

app.get('/api/admin/products', ...adm, wrap(async (_req, res) => res.json(await all('SELECT * FROM products ORDER BY name'))));
app.post('/api/admin/products', ...adm, wrap(async (req, res) => {
  const p = prodBody(req.body);
  if (!prodOk(p)) return bad(res, 'Dados do produto inválidos');
  const r = await run('INSERT INTO products (name,category,description,price,stock,emoji,active) VALUES (?,?,?,?,?,?,?)',
    [p.name, p.category, p.description, p.price, p.stock, p.emoji, p.active]);
  res.status(201).json({ id: r.id });
}));
app.put('/api/admin/products/:id', ...adm, wrap(async (req, res) => {
  const p = prodBody(req.body);
  if (!prodOk(p)) return bad(res, 'Dados do produto inválidos');
  await run('UPDATE products SET name=?,category=?,description=?,price=?,stock=?,emoji=?,active=? WHERE id=?',
    [p.name, p.category, p.description, p.price, p.stock, p.emoji, p.active, req.params.id]);
  res.json({ ok: true });
}));
app.delete('/api/admin/products/:id', ...adm, wrap(async (req, res) => {
  await run('UPDATE products SET active=0 WHERE id=?', [req.params.id]); // preserva histórico de pedidos
  res.json({ ok: true });
}));

app.get('/api/admin/services', ...adm, wrap(async (_req, res) => res.json(await all('SELECT * FROM services ORDER BY name'))));
const svcBody = (b) => ({
  name: str(b.name, 80), description: str(b.description, 300), price: Number(b.price),
  duration_min: Math.floor(Number(b.duration_min)) || 60, emoji: str(b.emoji, 8) || '✂️', active: b.active === 0 || b.active === false ? 0 : 1,
});
app.post('/api/admin/services', ...adm, wrap(async (req, res) => {
  const s = svcBody(req.body);
  if (!s.name || !(s.price >= 0)) return bad(res, 'Dados do serviço inválidos');
  const r = await run('INSERT INTO services (name,description,price,duration_min,emoji,active) VALUES (?,?,?,?,?,?)',
    [s.name, s.description, s.price, s.duration_min, s.emoji, s.active]);
  res.status(201).json({ id: r.id });
}));
app.put('/api/admin/services/:id', ...adm, wrap(async (req, res) => {
  const s = svcBody(req.body);
  if (!s.name || !(s.price >= 0)) return bad(res, 'Dados do serviço inválidos');
  await run('UPDATE services SET name=?,description=?,price=?,duration_min=?,emoji=?,active=? WHERE id=?',
    [s.name, s.description, s.price, s.duration_min, s.emoji, s.active, req.params.id]);
  res.json({ ok: true });
}));

app.get('/api/admin/orders', ...adm, wrap(async (_req, res) => {
  res.json(await withItems(await all('SELECT o.*, u.name customer_name, u.phone customer_phone FROM orders o JOIN users u ON u.id=o.user_id ORDER BY o.id DESC LIMIT 200')));
}));
app.put('/api/admin/orders/:id/status', ...adm, wrap(async (req, res) => {
  const { status } = req.body;
  if (!ORDER_STATUS.includes(status)) return bad(res, 'Status inválido');
  await tx(async (t) => {
    const o = await get('SELECT * FROM orders WHERE id=?', [req.params.id], t);
    if (!o) throw Object.assign(new Error('Pedido não encontrado'), { code404: true });
    if (status === 'cancelado' && o.status !== 'cancelado') // devolve estoque
      for (const it of await all('SELECT * FROM order_items WHERE order_id=?', [o.id], t))
        await run('UPDATE products SET stock=stock+? WHERE id=?', [it.qty, it.product_id], t);
    await run('UPDATE orders SET status=? WHERE id=?', [status, o.id], t);
  }).then(() => res.json({ ok: true }), (e) => (e.code404 ? bad(res, e.message, 404) : Promise.reject(e)));
}));

app.get('/api/admin/appointments', ...adm, wrap(async (req, res) => {
  const { date } = req.query;
  res.json(date && isDate(date)
    ? await all(APPT_SQL + ' WHERE a.date=? ORDER BY a.time', [date])
    : await all(APPT_SQL + " WHERE a.date>=date('now','-1 day') ORDER BY a.date, a.time LIMIT 300"));
}));
app.put('/api/admin/appointments/:id/status', ...adm, wrap(async (req, res) => {
  if (!['agendado', 'concluido', 'cancelado', 'faltou'].includes(req.body.status)) return bad(res, 'Status inválido');
  await run('UPDATE appointments SET status=? WHERE id=?', [req.body.status, req.params.id]);
  res.json({ ok: true });
}));

app.get('/api/admin/customers', ...adm, wrap(async (_req, res) =>
  res.json(await all(`SELECT u.id,u.name,u.email,u.phone,
    (SELECT COUNT(*) FROM pets WHERE user_id=u.id) pets,
    (SELECT COUNT(*) FROM orders WHERE user_id=u.id) orders
    FROM users u WHERE role='customer' ORDER BY name`))));

app.use('/api', (_req, res) => bad(res, 'Rota não encontrada', 404));
app.use((err, _req, res, _next) => { console.error(err); bad(res, 'Erro interno do servidor', 500); });

export default app;
