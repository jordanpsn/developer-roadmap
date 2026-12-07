import { useEffect, useState, useCallback } from 'react';
import { api, money, fmtDate } from '../api';
import { Msg } from '../components/Layout';

const ORDER_STATUS = ['pendente', 'confirmado', 'em preparo', 'pronto', 'entregue', 'cancelado'];
const APPT_STATUS = ['agendado', 'concluido', 'faltou', 'cancelado'];
const today = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);

function Dashboard() {
  const [s, setS] = useState(null);
  useEffect(() => { api('/admin/stats').then(setS); }, []);
  if (!s) return <p className="muted">Carregando…</p>;
  return (
    <>
      <div className="grid stats">
        <div className="card stat"><span>Pedidos pendentes</span><strong>{s.ordersPending}</strong></div>
        <div className="card stat"><span>Faturamento do mês</span><strong>{money(s.revenueMonth)}</strong></div>
        <div className="card stat"><span>Agendamentos hoje</span><strong>{s.appointmentsToday}</strong></div>
        <div className="card stat"><span>Clientes</span><strong>{s.customers}</strong></div>
      </div>
      <h3>Estoque baixo</h3>
      {s.lowStock.length === 0 ? <p className="muted">Tudo certo com o estoque.</p> :
        <ul className="plain card">{s.lowStock.map((p) => <li key={p.id}>{p.name} — <strong>{p.stock}</strong> un.</li>)}</ul>}
    </>
  );
}

function Orders() {
  const [rows, setRows] = useState([]);
  const load = useCallback(() => api('/admin/orders').then(setRows), []);
  useEffect(() => { load(); }, [load]);
  return (
    <div className="list">
      {rows.length === 0 && <p className="muted">Nenhum pedido.</p>}
      {rows.map((o) => (
        <div className="card" key={o.id}>
          <div className="row between">
            <strong>#{o.id} · {o.customer_name} {o.customer_phone && <span className="muted">({o.customer_phone})</span>}</strong>
            <select value={o.status} onChange={async (e) => { await api(`/admin/orders/${o.id}/status`, { method: 'PUT', body: { status: e.target.value } }); load(); }}>
              {ORDER_STATUS.map((s) => <option key={s}>{s}</option>)}
            </select>
          </div>
          <ul className="plain">{o.items.map((i) => <li key={i.id}>{i.qty}× {i.name}</li>)}</ul>
          <div className="muted">{o.delivery === 'entrega' ? `Entrega: ${o.address}` : 'Retirada'} · {o.payment} · {o.created_at} {o.notes && `· "${o.notes}"`}</div>
          <strong>{money(o.total)}</strong>
        </div>
      ))}
    </div>
  );
}

function Appointments() {
  const [date, setDate] = useState(today());
  const [rows, setRows] = useState([]);
  const load = useCallback(() => api('/admin/appointments?date=' + date).then(setRows), [date]);
  useEffect(() => { load(); }, [load]);
  return (
    <>
      <label className="inline-label">Dia <input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></label>
      <div className="list">
        {rows.length === 0 && <p className="muted">Nenhum agendamento neste dia.</p>}
        {rows.map((a) => (
          <div className="card row between" key={a.id}>
            <div><strong>{a.time}</strong> · {a.service_name} — {a.pet_name}<br />
              <span className="muted">{a.customer_name} {a.customer_phone && `· ${a.customer_phone}`} {a.notes && `· "${a.notes}"`}</span></div>
            <select value={a.status} onChange={async (e) => { await api(`/admin/appointments/${a.id}/status`, { method: 'PUT', body: { status: e.target.value } }); load(); }}>
              {APPT_STATUS.map((s) => <option key={s}>{s}</option>)}
            </select>
          </div>
        ))}
      </div>
    </>
  );
}

// Formulário genérico para produtos e serviços
function CrudTable({ kind, fields, empty, columns }) {
  const [rows, setRows] = useState([]);
  const [f, setF] = useState(null);
  const [err, setErr] = useState('');
  const load = useCallback(() => api(`/admin/${kind}`).then(setRows), [kind]);
  useEffect(() => { load(); }, [load]);
  async function save(e) {
    e.preventDefault(); setErr('');
    try {
      await api(f.id ? `/admin/${kind}/${f.id}` : `/admin/${kind}`, { method: f.id ? 'PUT' : 'POST', body: f });
      setF(null); load();
    } catch (e) { setErr(e.message); }
  }
  if (f) return (
    <form className="card form" onSubmit={save}>
      {fields.map(([k, label, type]) => (
        <label key={k}>{label}
          {type === 'textarea' ? <textarea rows="2" value={f[k] ?? ''} onChange={(e) => setF({ ...f, [k]: e.target.value })} />
            : <input required={k === 'name'} type={type || 'text'} step={type === 'number' ? '0.01' : undefined} value={f[k] ?? ''} onChange={(e) => setF({ ...f, [k]: e.target.value })} />}
        </label>
      ))}
      <label className="check"><input type="checkbox" checked={!!f.active} onChange={(e) => setF({ ...f, active: e.target.checked ? 1 : 0 })} /> Ativo (visível no site)</label>
      <Msg error={err} />
      <div className="row"><button className="btn">Salvar</button><button type="button" className="btn ghost" onClick={() => setF(null)}>Cancelar</button></div>
    </form>
  );
  return (
    <>
      <button className="btn" onClick={() => setF({ ...empty })}>+ Novo</button>
      <div className="table-wrap"><table>
        <thead><tr>{columns.map(([, h]) => <th key={h}>{h}</th>)}<th /></tr></thead>
        <tbody>{rows.map((r) => (
          <tr key={r.id} className={r.active ? '' : 'inactive'}>
            {columns.map(([k, , fmt]) => <td key={k}>{fmt ? fmt(r[k]) : r[k]}</td>)}
            <td><button className="btn sm ghost" onClick={() => setF(r)}>Editar</button></td>
          </tr>))}</tbody>
      </table></div>
    </>
  );
}

function Customers() {
  const [rows, setRows] = useState([]);
  useEffect(() => { api('/admin/customers').then(setRows); }, []);
  return (
    <div className="table-wrap"><table>
      <thead><tr><th>Nome</th><th>E-mail</th><th>Telefone</th><th>Pets</th><th>Pedidos</th></tr></thead>
      <tbody>{rows.map((c) => <tr key={c.id}><td>{c.name}</td><td>{c.email}</td><td>{c.phone}</td><td>{c.pets}</td><td>{c.orders}</td></tr>)}</tbody>
    </table></div>
  );
}

export default function Admin() {
  const [tab, setTab] = useState('dash');
  const tabs = [['dash', '📊 Resumo'], ['orders', '🛍️ Pedidos'], ['appts', '📅 Agenda'], ['products', '📦 Produtos'], ['services', '✂️ Serviços'], ['customers', '👥 Clientes']];
  return (
    <div className="container section">
      <h1>Painel administrativo</h1>
      <div className="chips tabs">{tabs.map(([k, l]) => <button key={k} className={tab === k ? 'chip on' : 'chip'} onClick={() => setTab(k)}>{l}</button>)}</div>
      {tab === 'dash' && <Dashboard />}
      {tab === 'orders' && <Orders />}
      {tab === 'appts' && <Appointments />}
      {tab === 'products' && <CrudTable key="p" kind="products" empty={{ name: '', category: '', description: '', price: 0, stock: 0, emoji: '🐾', active: 1 }}
        fields={[['name', 'Nome'], ['category', 'Categoria'], ['description', 'Descrição', 'textarea'], ['price', 'Preço (R$)', 'number'], ['stock', 'Estoque', 'number'], ['emoji', 'Emoji / ícone']]}
        columns={[['emoji', ''], ['name', 'Produto'], ['category', 'Categoria'], ['price', 'Preço', money], ['stock', 'Estoque']]} />}
      {tab === 'services' && <CrudTable key="s" kind="services" empty={{ name: '', description: '', price: 0, duration_min: 60, emoji: '✂️', active: 1 }}
        fields={[['name', 'Nome'], ['description', 'Descrição', 'textarea'], ['price', 'Preço (R$)', 'number'], ['duration_min', 'Duração (min)', 'number'], ['emoji', 'Emoji / ícone']]}
        columns={[['emoji', ''], ['name', 'Serviço'], ['price', 'Preço', money], ['duration_min', 'Duração (min)']]} />}
      {tab === 'customers' && <Customers />}
    </div>
  );
}
