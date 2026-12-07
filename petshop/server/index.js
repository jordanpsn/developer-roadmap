import express from 'express';
import cors from 'cors';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import crypto from 'node:crypto';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { db, tx } from './db.js';

const SECRET = process.env.JWT_SECRET || crypto.randomBytes(32).toString('hex');
if (!process.env.JWT_SECRET) console.warn('[aviso] JWT_SECRET não definido: sessões serão invalidadas ao reiniciar.');
const PORT = process.env.PORT || 3001;
const SLOT_CAPACITY = Number(process.env.SLOT_CAPACITY || 2);
const OPEN_SLOTS = ['09:00','09:30','10:00','10:30','11:00','11:30','13:00','13:30','14:00','14:30','15:00','15:30','16:00','16:30','17:00'];

const app = express();
app.use(cors());
app.use(express.json({ limit: '100kb' }));

// ---------- helpers ----------
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const bad = (res, msg, code = 400) => res.status(code).json({ error: msg });
const sign = (u) => jwt.sign({ id: u.id, role: u.role }, SECRET, { expiresIn: '7d' });
const pub = (u) => ({ id: u.id, name: u.name, email: u.email, phone: u.phone, role: u.role });

function auth(req, res, next) {
  const h = req.headers.authorization || '';
  try {
    const p = jwt.verify(h.replace('Bearer ', ''), SECRET);
    const u = db.prepare('SELECT * FROM users WHERE id=?').get(p.id);
    if (!u) return bad(res, 'Sessão inválida', 401);
    req.user = u; next();
  } catch { bad(res, 'Faça login para continuar', 401); }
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
app.post('/api/auth/register', limit, wrap((req, res) => {
  const name = str(req.body.name, 100), email = str(req.body.email, 120).toLowerCase(), phone = str(req.body.phone, 30);
  const password = req.body.password || '';
  if (!name || !/^\S+@\S+\.\S+$/.test(email)) return bad(res, 'Nome e e-mail válidos são obrigatórios');
  if (password.length < 6) return bad(res, 'A senha deve ter ao menos 6 caracteres');
  if (db.prepare('SELECT 1 FROM users WHERE email=?').get(email)) return bad(res, 'E-mail já cadastrado', 409);
  const r = db.prepare('INSERT INTO users (name,email,phone,password_hash) VALUES (?,?,?,?)')
    .run(name, email, phone, bcrypt.hashSync(password, 10));
  const u = db.prepare('SELECT * FROM users WHERE id=?').get(r.lastInsertRowid);
  res.status(201).json({ token: sign(u), user: pub(u) });
}));

app.post('/api/auth/login', limit, wrap((req, res) => {
  const u = db.prepare('SELECT * FROM users WHERE email=?').get(str(req.body.email, 120).toLowerCase());
  if (!u || !bcrypt.compareSync(req.body.password || '', u.password_hash)) return bad(res, 'E-mail ou senha incorretos', 401);
  res.json({ token: sign(u), user: pub(u) });
}));

app.get('/api/me', auth, (req, res) => res.json(pub(req.user)));
app.put('/api/me', auth, wrap((req, res) => {
  const name = str(req.body.name, 100) || req.user.name, phone = str(req.body.phone, 30);
  db.prepare('UPDATE users SET name=?, phone=? WHERE id=?').run(name, phone, req.user.id);
  res.json(pub(db.prepare('SELECT * FROM users WHERE id=?').get(req.user.id)));
}));

// ---------- público ----------
app.get('/api/products', (req, res) => {
  const { category, q } = req.query;
  let sql = 'SELECT * FROM products WHERE active=1';
  const args = [];
  if (category) { sql += ' AND category=?'; args.push(String(category)); }
  if (q) { sql += ' AND (name LIKE ? OR description LIKE ?)'; args.push(`%${q}%`, `%${q}%`); }
  res.json(db.prepare(sql + ' ORDER BY name').all(...args));
});
app.get('/api/categories', (_req, res) =>
  res.json(db.prepare('SELECT DISTINCT category FROM products WHERE active=1 ORDER BY category').all().map((r) => r.category)));
app.get('/api/services', (_req, res) => res.json(db.prepare('SELECT * FROM services WHERE active=1 ORDER BY id').all()));

app.get('/api/availability', (req, res) => {
  const { date } = req.query;
  if (!isDate(date)) return bad(res, 'Data inválida');
  const d = new Date(date + 'T12:00:00');
  if (d.getDay() === 0) return res.json({ date, slots: [] }); // domingo fechado
  const taken = db.prepare("SELECT time, COUNT(*) c FROM appointments WHERE date=? AND status!='cancelado' GROUP BY time").all(date);
  const map = Object.fromEntries(taken.map((t) => [t.time, t.c]));
  const today = new Date().toISOString().slice(0, 10), nowT = new Date().toTimeString().slice(0, 5);
  const slots = OPEN_SLOTS.filter((t) => (map[t] || 0) < SLOT_CAPACITY && !(date < today || (date === today && t <= nowT)));
  res.json({ date, slots });
});

// ---------- pets ----------
const ownPet = (id, user) => {
  const p = db.prepare('SELECT * FROM pets WHERE id=?').get(id);
  return p && (p.user_id === user.id || user.role === 'admin') ? p : null;
};
const petBody = (b) => ({
  name: str(b.name, 60), species: ['cachorro', 'gato', 'outro'].includes(b.species) ? b.species : 'cachorro',
  breed: str(b.breed, 60), size: ['P', 'M', 'G'].includes(b.size) ? b.size : 'M',
  birthdate: isDate(b.birthdate) ? b.birthdate : null, notes: str(b.notes, 500),
});

app.get('/api/pets', auth, (req, res) => {
  const pets = db.prepare('SELECT * FROM pets WHERE user_id=? ORDER BY name').all(req.user.id);
  const vq = db.prepare('SELECT * FROM vaccines WHERE pet_id=? ORDER BY date DESC');
  res.json(pets.map((p) => ({ ...p, vaccines: vq.all(p.id) })));
});
app.post('/api/pets', auth, wrap((req, res) => {
  const p = petBody(req.body);
  if (!p.name) return bad(res, 'Informe o nome do pet');
  const r = db.prepare('INSERT INTO pets (user_id,name,species,breed,size,birthdate,notes) VALUES (?,?,?,?,?,?,?)')
    .run(req.user.id, p.name, p.species, p.breed, p.size, p.birthdate, p.notes);
  res.status(201).json({ id: Number(r.lastInsertRowid), ...p, vaccines: [] });
}));
app.put('/api/pets/:id', auth, wrap((req, res) => {
  if (!ownPet(req.params.id, req.user)) return bad(res, 'Pet não encontrado', 404);
  const p = petBody(req.body);
  if (!p.name) return bad(res, 'Informe o nome do pet');
  db.prepare('UPDATE pets SET name=?,species=?,breed=?,size=?,birthdate=?,notes=? WHERE id=?')
    .run(p.name, p.species, p.breed, p.size, p.birthdate, p.notes, req.params.id);
  res.json({ ok: true });
}));
app.delete('/api/pets/:id', auth, wrap((req, res) => {
  if (!ownPet(req.params.id, req.user)) return bad(res, 'Pet não encontrado', 404);
  const used = db.prepare("SELECT 1 FROM appointments WHERE pet_id=? AND status='agendado'").get(req.params.id);
  if (used) return bad(res, 'Cancele os agendamentos deste pet antes de removê-lo', 409);
  tx(() => {
    db.prepare('DELETE FROM appointments WHERE pet_id=?').run(req.params.id);
    db.prepare('DELETE FROM pets WHERE id=?').run(req.params.id);
  });
  res.json({ ok: true });
}));
app.post('/api/pets/:id/vaccines', auth, wrap((req, res) => {
  if (!ownPet(req.params.id, req.user)) return bad(res, 'Pet não encontrado', 404);
  const name = str(req.body.name, 80);
  if (!name || !isDate(req.body.date)) return bad(res, 'Informe vacina e data');
  const next = isDate(req.body.next_date) ? req.body.next_date : null;
  const r = db.prepare('INSERT INTO vaccines (pet_id,name,date,next_date) VALUES (?,?,?,?)').run(req.params.id, name, req.body.date, next);
  res.status(201).json({ id: Number(r.lastInsertRowid), name, date: req.body.date, next_date: next });
}));
app.delete('/api/vaccines/:id', auth, wrap((req, res) => {
  const v = db.prepare('SELECT * FROM vaccines WHERE id=?').get(req.params.id);
  if (!v || !ownPet(v.pet_id, req.user)) return bad(res, 'Não encontrado', 404);
  db.prepare('DELETE FROM vaccines WHERE id=?').run(v.id);
  res.json({ ok: true });
}));

// ---------- agendamentos ----------
const APPT_SQL = `SELECT a.*, p.name pet_name, s.name service_name, s.price service_price, u.name customer_name, u.phone customer_phone
  FROM appointments a JOIN pets p ON p.id=a.pet_id JOIN services s ON s.id=a.service_id JOIN users u ON u.id=a.user_id`;

app.get('/api/appointments', auth, (req, res) =>
  res.json(db.prepare(APPT_SQL + ' WHERE a.user_id=? ORDER BY a.date DESC, a.time DESC').all(req.user.id)));

app.post('/api/appointments', auth, wrap((req, res) => {
  const { pet_id, service_id, date, time } = req.body;
  if (!isDate(date) || !OPEN_SLOTS.includes(time)) return bad(res, 'Data ou horário inválido');
  const pet = db.prepare('SELECT * FROM pets WHERE id=? AND user_id=?').get(pet_id, req.user.id);
  const svc = db.prepare('SELECT * FROM services WHERE id=? AND active=1').get(service_id);
  if (!pet || !svc) return bad(res, 'Pet ou serviço inválido');
  const result = tx(() => {
    const c = db.prepare("SELECT COUNT(*) c FROM appointments WHERE date=? AND time=? AND status!='cancelado'").get(date, time).c;
    const d = new Date(date + 'T12:00:00');
    const past = date + 'T' + time < new Date().toISOString().slice(0, 16);
    if (d.getDay() === 0 || past || c >= SLOT_CAPACITY) return null;
    return db.prepare('INSERT INTO appointments (user_id,pet_id,service_id,date,time,notes) VALUES (?,?,?,?,?,?)')
      .run(req.user.id, pet.id, svc.id, date, time, str(req.body.notes, 300));
  });
  if (!result) return bad(res, 'Horário indisponível. Escolha outro.', 409);
  res.status(201).json({ id: Number(result.lastInsertRowid) });
}));

app.post('/api/appointments/:id/cancel', auth, wrap((req, res) => {
  const a = db.prepare('SELECT * FROM appointments WHERE id=? AND user_id=?').get(req.params.id, req.user.id);
  if (!a) return bad(res, 'Agendamento não encontrado', 404);
  if (a.status !== 'agendado') return bad(res, 'Este agendamento não pode ser cancelado');
  db.prepare("UPDATE appointments SET status='cancelado' WHERE id=?").run(a.id);
  res.json({ ok: true });
}));

// ---------- pedidos ----------
const ORDER_STATUS = ['pendente', 'confirmado', 'em preparo', 'pronto', 'entregue', 'cancelado'];

app.post('/api/orders', auth, wrap((req, res) => {
  const items = Array.isArray(req.body.items) ? req.body.items : [];
  if (!items.length) return bad(res, 'Carrinho vazio');
  const delivery = req.body.delivery === 'entrega' ? 'entrega' : 'retirada';
  const address = str(req.body.address, 250);
  if (delivery === 'entrega' && !address) return bad(res, 'Informe o endereço de entrega');
  const payment = ['pix', 'cartao', 'dinheiro'].includes(req.body.payment) ? req.body.payment : 'pix';
  try {
    const id = tx(() => {
      let total = 0; const lines = [];
      for (const it of items) {
        const qty = Math.floor(Number(it.qty));
        const p = db.prepare('SELECT * FROM products WHERE id=? AND active=1').get(it.product_id);
        if (!p || !(qty > 0) || qty > 99) throw new Error('Item inválido no carrinho');
        if (p.stock < qty) throw new Error(`Estoque insuficiente para "${p.name}" (restam ${p.stock})`);
        total += p.price * qty; lines.push([p, qty]);
      }
      const fee = delivery === 'entrega' && total < 150 ? 12 : 0;
      total = Math.round((total + fee) * 100) / 100;
      const r = db.prepare('INSERT INTO orders (user_id,total,delivery,address,payment,notes) VALUES (?,?,?,?,?,?)')
        .run(req.user.id, total, delivery, delivery === 'entrega' ? address : null, payment, str(req.body.notes, 300));
      for (const [p, qty] of lines) {
        db.prepare('INSERT INTO order_items (order_id,product_id,name,price,qty) VALUES (?,?,?,?,?)').run(r.lastInsertRowid, p.id, p.name, p.price, qty);
        db.prepare('UPDATE products SET stock=stock-? WHERE id=?').run(qty, p.id);
      }
      return Number(r.lastInsertRowid);
    });
    res.status(201).json({ id });
  } catch (e) { bad(res, e.message, 409); }
}));

const withItems = (orders) => {
  const q = db.prepare('SELECT * FROM order_items WHERE order_id=?');
  return orders.map((o) => ({ ...o, items: q.all(o.id) }));
};
app.get('/api/orders', auth, (req, res) =>
  res.json(withItems(db.prepare('SELECT * FROM orders WHERE user_id=? ORDER BY id DESC').all(req.user.id))));

// ---------- admin ----------
const adm = [auth, admin];

app.get('/api/admin/stats', ...adm, (_req, res) => {
  const today = new Date().toISOString().slice(0, 10);
  res.json({
    ordersPending: db.prepare("SELECT COUNT(*) c FROM orders WHERE status='pendente'").get().c,
    revenueMonth: db.prepare("SELECT COALESCE(SUM(total),0) s FROM orders WHERE status!='cancelado' AND strftime('%Y-%m',created_at)=strftime('%Y-%m','now')").get().s,
    appointmentsToday: db.prepare("SELECT COUNT(*) c FROM appointments WHERE date=? AND status='agendado'").get(today).c,
    customers: db.prepare("SELECT COUNT(*) c FROM users WHERE role='customer'").get().c,
    lowStock: db.prepare('SELECT id,name,stock FROM products WHERE active=1 AND stock<=5 ORDER BY stock').all(),
  });
});

const prodBody = (b) => ({
  name: str(b.name, 120), category: str(b.category, 40), description: str(b.description, 500),
  price: Number(b.price), stock: Math.floor(Number(b.stock)), emoji: str(b.emoji, 8) || '🐾',
  active: b.active === 0 || b.active === false ? 0 : 1,
});
const prodOk = (p) => p.name && p.category && p.price >= 0 && Number.isFinite(p.price) && p.stock >= 0;

app.get('/api/admin/products', ...adm, (_req, res) => res.json(db.prepare('SELECT * FROM products ORDER BY name').all()));
app.post('/api/admin/products', ...adm, wrap((req, res) => {
  const p = prodBody(req.body);
  if (!prodOk(p)) return bad(res, 'Dados do produto inválidos');
  const r = db.prepare('INSERT INTO products (name,category,description,price,stock,emoji,active) VALUES (?,?,?,?,?,?,?)')
    .run(p.name, p.category, p.description, p.price, p.stock, p.emoji, p.active);
  res.status(201).json({ id: Number(r.lastInsertRowid) });
}));
app.put('/api/admin/products/:id', ...adm, wrap((req, res) => {
  const p = prodBody(req.body);
  if (!prodOk(p)) return bad(res, 'Dados do produto inválidos');
  db.prepare('UPDATE products SET name=?,category=?,description=?,price=?,stock=?,emoji=?,active=? WHERE id=?')
    .run(p.name, p.category, p.description, p.price, p.stock, p.emoji, p.active, req.params.id);
  res.json({ ok: true });
}));
app.delete('/api/admin/products/:id', ...adm, wrap((req, res) => {
  db.prepare('UPDATE products SET active=0 WHERE id=?').run(req.params.id); // preserva histórico de pedidos
  res.json({ ok: true });
}));

app.get('/api/admin/services', ...adm, (_req, res) => res.json(db.prepare('SELECT * FROM services ORDER BY name').all()));
const svcBody = (b) => ({
  name: str(b.name, 80), description: str(b.description, 300), price: Number(b.price),
  duration_min: Math.floor(Number(b.duration_min)) || 60, emoji: str(b.emoji, 8) || '✂️', active: b.active === 0 || b.active === false ? 0 : 1,
});
app.post('/api/admin/services', ...adm, wrap((req, res) => {
  const s = svcBody(req.body);
  if (!s.name || !(s.price >= 0)) return bad(res, 'Dados do serviço inválidos');
  const r = db.prepare('INSERT INTO services (name,description,price,duration_min,emoji,active) VALUES (?,?,?,?,?,?)')
    .run(s.name, s.description, s.price, s.duration_min, s.emoji, s.active);
  res.status(201).json({ id: Number(r.lastInsertRowid) });
}));
app.put('/api/admin/services/:id', ...adm, wrap((req, res) => {
  const s = svcBody(req.body);
  if (!s.name || !(s.price >= 0)) return bad(res, 'Dados do serviço inválidos');
  db.prepare('UPDATE services SET name=?,description=?,price=?,duration_min=?,emoji=?,active=? WHERE id=?')
    .run(s.name, s.description, s.price, s.duration_min, s.emoji, s.active, req.params.id);
  res.json({ ok: true });
}));

app.get('/api/admin/orders', ...adm, (_req, res) => {
  const rows = db.prepare('SELECT o.*, u.name customer_name, u.phone customer_phone FROM orders o JOIN users u ON u.id=o.user_id ORDER BY o.id DESC LIMIT 200').all();
  res.json(withItems(rows));
});
app.put('/api/admin/orders/:id/status', ...adm, wrap((req, res) => {
  const { status } = req.body;
  if (!ORDER_STATUS.includes(status)) return bad(res, 'Status inválido');
  const o = db.prepare('SELECT * FROM orders WHERE id=?').get(req.params.id);
  if (!o) return bad(res, 'Pedido não encontrado', 404);
  tx(() => {
    if (status === 'cancelado' && o.status !== 'cancelado') { // devolve estoque
      for (const it of db.prepare('SELECT * FROM order_items WHERE order_id=?').all(o.id))
        db.prepare('UPDATE products SET stock=stock+? WHERE id=?').run(it.qty, it.product_id);
    }
    db.prepare('UPDATE orders SET status=? WHERE id=?').run(status, o.id);
  });
  res.json({ ok: true });
}));

app.get('/api/admin/appointments', ...adm, (req, res) => {
  const { date } = req.query;
  const rows = date && isDate(date)
    ? db.prepare(APPT_SQL + ' WHERE a.date=? ORDER BY a.time').all(date)
    : db.prepare(APPT_SQL + " WHERE a.date>=date('now','-1 day') ORDER BY a.date, a.time LIMIT 300").all();
  res.json(rows);
});
app.put('/api/admin/appointments/:id/status', ...adm, wrap((req, res) => {
  if (!['agendado', 'concluido', 'cancelado', 'faltou'].includes(req.body.status)) return bad(res, 'Status inválido');
  db.prepare('UPDATE appointments SET status=? WHERE id=?').run(req.body.status, req.params.id);
  res.json({ ok: true });
}));

app.get('/api/admin/customers', ...adm, (_req, res) =>
  res.json(db.prepare(`SELECT u.id,u.name,u.email,u.phone,
    (SELECT COUNT(*) FROM pets WHERE user_id=u.id) pets,
    (SELECT COUNT(*) FROM orders WHERE user_id=u.id) orders
    FROM users u WHERE role='customer' ORDER BY name`).all()));

// ---------- front-end estático (produção) ----------
const dist = path.join(path.dirname(fileURLToPath(import.meta.url)), '../client/dist');
if (fs.existsSync(dist)) {
  app.use(express.static(dist));
  app.get(/^\/(?!api).*/, (_req, res) => res.sendFile(path.join(dist, 'index.html')));
}

app.use('/api', (_req, res) => bad(res, 'Rota não encontrada', 404));
app.use((err, _req, res, _next) => { console.error(err); bad(res, 'Erro interno do servidor', 500); });

app.listen(PORT, () => console.log(`API do Petshop em http://localhost:${PORT}`));
