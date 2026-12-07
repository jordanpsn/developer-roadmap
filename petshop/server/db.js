import { DatabaseSync } from 'node:sqlite';
import bcrypt from 'bcryptjs';

export const db = new DatabaseSync(process.env.DB_FILE || 'petshop.db');
db.exec('PRAGMA foreign_keys = ON');

db.exec(`
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY, name TEXT NOT NULL, email TEXT UNIQUE NOT NULL,
  phone TEXT, password_hash TEXT NOT NULL, role TEXT NOT NULL DEFAULT 'customer'
);
CREATE TABLE IF NOT EXISTS pets (
  id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL, species TEXT NOT NULL, breed TEXT, size TEXT DEFAULT 'M',
  birthdate TEXT, notes TEXT
);
CREATE TABLE IF NOT EXISTS vaccines (
  id INTEGER PRIMARY KEY, pet_id INTEGER NOT NULL REFERENCES pets(id) ON DELETE CASCADE,
  name TEXT NOT NULL, date TEXT NOT NULL, next_date TEXT
);
CREATE TABLE IF NOT EXISTS products (
  id INTEGER PRIMARY KEY, name TEXT NOT NULL, category TEXT NOT NULL, description TEXT,
  price REAL NOT NULL, stock INTEGER NOT NULL DEFAULT 0, emoji TEXT DEFAULT '🐾', active INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS services (
  id INTEGER PRIMARY KEY, name TEXT NOT NULL, description TEXT, price REAL NOT NULL,
  duration_min INTEGER NOT NULL DEFAULT 60, emoji TEXT DEFAULT '✂️', active INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS orders (
  id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id),
  status TEXT NOT NULL DEFAULT 'pendente', total REAL NOT NULL, delivery TEXT NOT NULL DEFAULT 'retirada',
  address TEXT, payment TEXT NOT NULL DEFAULT 'pix', notes TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS order_items (
  id INTEGER PRIMARY KEY, order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  product_id INTEGER NOT NULL, name TEXT NOT NULL, price REAL NOT NULL, qty INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS appointments (
  id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id),
  pet_id INTEGER NOT NULL REFERENCES pets(id), service_id INTEGER NOT NULL REFERENCES services(id),
  date TEXT NOT NULL, time TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'agendado', notes TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
`);

// Seed
if (db.prepare('SELECT COUNT(*) c FROM users').get().c === 0) {
  const adminEmail = process.env.ADMIN_EMAIL || 'admin@petshop.com';
  const adminPass = process.env.ADMIN_PASSWORD || 'admin123';
  db.prepare('INSERT INTO users (name,email,phone,password_hash,role) VALUES (?,?,?,?,?)')
    .run('Administrador', adminEmail, '', bcrypt.hashSync(adminPass, 10), 'admin');

  const ps = db.prepare('INSERT INTO products (name,category,description,price,stock,emoji) VALUES (?,?,?,?,?,?)');
  [
    ['Ração Premium Cães Adultos 15kg', 'Ração', 'Alimento completo para cães adultos de porte médio e grande.', 189.9, 30, '🐕'],
    ['Ração Premium Gatos Castrados 10kg', 'Ração', 'Controle de peso e saúde urinária.', 169.9, 25, '🐈'],
    ['Ração Filhotes 3kg', 'Ração', 'Nutrição para crescimento saudável.', 74.9, 40, '🐶'],
    ['Petisco Bifinho Carne 500g', 'Petiscos', 'Macio e saboroso, ideal para adestramento.', 24.9, 60, '🦴'],
    ['Osso Natural Defumado', 'Petiscos', 'Mastigável de longa duração.', 12.5, 80, '🍖'],
    ['Bolinha de Borracha', 'Brinquedos', 'Resistente, ótima para brincar de buscar.', 14.9, 50, '🎾'],
    ['Arranhador para Gatos', 'Brinquedos', 'Poste com sisal e base estável.', 89.9, 15, '🐱'],
    ['Coleira Ajustável M', 'Acessórios', 'Nylon reforçado com fecho de segurança.', 29.9, 35, '🦮'],
    ['Cama Confort G', 'Acessórios', 'Cama macia e lavável.', 119.9, 12, '🛏️'],
    ['Shampoo Neutro 500ml', 'Higiene', 'Para peles sensíveis, pH balanceado.', 32.9, 45, '🧴'],
    ['Antipulgas Comprimido', 'Saúde', 'Proteção por 3 meses. Consulte o veterinário.', 79.9, 20, '💊'],
    ['Areia Higiênica 4kg', 'Higiene', 'Alta absorção e controle de odor.', 22.9, 70, '📦'],
  ].forEach((p) => ps.run(...p));

  const ss = db.prepare('INSERT INTO services (name,description,price,duration_min,emoji) VALUES (?,?,?,?,?)');
  [
    ['Banho', 'Banho completo com shampoo adequado e secagem.', 50, 60, '🛁'],
    ['Tosa Higiênica', 'Corte de pelos em regiões íntimas, patas e barriga.', 40, 30, '✂️'],
    ['Banho e Tosa', 'Banho completo e tosa na máquina ou tesoura.', 90, 90, '💈'],
    ['Corte de Unhas', 'Corte e lixa das unhas com todo cuidado.', 20, 30, '💅'],
    ['Hidratação', 'Hidratação profunda dos pelos.', 45, 30, '💧'],
  ].forEach((s) => ss.run(...s));
}

export function tx(fn) {
  db.exec('BEGIN');
  try { const r = fn(); db.exec('COMMIT'); return r; }
  catch (e) { db.exec('ROLLBACK'); throw e; }
}
