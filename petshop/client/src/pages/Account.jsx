import { useEffect, useState, useCallback } from 'react';
import { api, money, fmtDate } from '../api';
import { useAuth } from '../context';
import { Msg } from '../components/Layout';

const EMPTY = { name: '', species: 'cachorro', breed: '', size: 'M', birthdate: '', notes: '' };
const ICON = { cachorro: '🐶', gato: '🐱', outro: '🐾' };

function PetForm({ initial, onSave, onCancel }) {
  const [f, setF] = useState({ ...EMPTY, ...initial, birthdate: initial?.birthdate || '' });
  const [err, setErr] = useState('');
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  async function submit(e) {
    e.preventDefault(); setErr('');
    try { await onSave(f); } catch (e) { setErr(e.message); }
  }
  return (
    <form className="card form" onSubmit={submit}>
      <label>Nome<input required value={f.name} onChange={set('name')} /></label>
      <div className="row2">
        <label>Espécie<select value={f.species} onChange={set('species')}><option value="cachorro">Cachorro</option><option value="gato">Gato</option><option value="outro">Outro</option></select></label>
        <label>Porte<select value={f.size} onChange={set('size')}><option value="P">Pequeno</option><option value="M">Médio</option><option value="G">Grande</option></select></label>
      </div>
      <div className="row2">
        <label>Raça<input value={f.breed || ''} onChange={set('breed')} /></label>
        <label>Nascimento<input type="date" value={f.birthdate} onChange={set('birthdate')} /></label>
      </div>
      <label>Observações<textarea rows="2" value={f.notes || ''} onChange={set('notes')} /></label>
      <Msg error={err} />
      <div className="row"><button className="btn">Salvar</button><button type="button" className="btn ghost" onClick={onCancel}>Cancelar</button></div>
    </form>
  );
}

function Vaccines({ pet, reload }) {
  const [v, setV] = useState({ name: '', date: '', next_date: '' });
  const [err, setErr] = useState('');
  const today = new Date().toISOString().slice(0, 10);
  async function add(e) {
    e.preventDefault(); setErr('');
    try { await api(`/pets/${pet.id}/vaccines`, { method: 'POST', body: v }); setV({ name: '', date: '', next_date: '' }); reload(); }
    catch (e) { setErr(e.message); }
  }
  return (
    <div className="vacc">
      <h4>💉 Carteirinha de vacinas</h4>
      {pet.vaccines.length === 0 && <p className="muted">Nenhuma vacina registrada.</p>}
      <ul>
        {pet.vaccines.map((x) => (
          <li key={x.id}>
            <span><strong>{x.name}</strong> — {fmtDate(x.date)}{x.next_date && <> · reforço {fmtDate(x.next_date)} {x.next_date < today && <span className="tag warn">atrasada</span>}</>}</span>
            <button className="link" onClick={async () => { await api('/vaccines/' + x.id, { method: 'DELETE' }); reload(); }}>remover</button>
          </li>
        ))}
      </ul>
      <form className="inline" onSubmit={add}>
        <input required placeholder="Vacina" value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} />
        <input required type="date" title="Data" value={v.date} onChange={(e) => setV({ ...v, date: e.target.value })} />
        <input type="date" title="Próximo reforço" value={v.next_date} onChange={(e) => setV({ ...v, next_date: e.target.value })} />
        <button className="btn sm">Adicionar</button>
      </form>
      <Msg error={err} />
    </div>
  );
}

export default function Account() {
  const { user, setUser } = useAuth();
  const [tab, setTab] = useState('pets');
  const [pets, setPets] = useState([]);
  const [appts, setAppts] = useState([]);
  const [orders, setOrders] = useState([]);
  const [editing, setEditing] = useState(null); // null | 'new' | pet
  const [profile, setProfile] = useState({ name: user.name, phone: user.phone || '' });
  const [msg, setMsg] = useState({});

  const load = useCallback(() => {
    api('/pets').then(setPets); api('/appointments').then(setAppts); api('/orders').then(setOrders);
  }, []);
  useEffect(() => { load(); }, [load]);

  async function savePet(f) {
    if (editing === 'new') await api('/pets', { method: 'POST', body: f });
    else await api('/pets/' + editing.id, { method: 'PUT', body: f });
    setEditing(null); load();
  }
  async function delPet(p) {
    if (!confirm(`Remover ${p.name}?`)) return;
    try { await api('/pets/' + p.id, { method: 'DELETE' }); load(); } catch (e) { setMsg({ error: e.message }); }
  }
  async function cancel(a) {
    if (!confirm('Cancelar este agendamento?')) return;
    try { await api(`/appointments/${a.id}/cancel`, { method: 'POST' }); load(); } catch (e) { setMsg({ error: e.message }); }
  }
  async function saveProfile(e) {
    e.preventDefault();
    try { setUser(await api('/me', { method: 'PUT', body: profile })); setMsg({ ok: 'Dados atualizados.' }); } catch (e) { setMsg({ error: e.message }); }
  }

  return (
    <div className="container section">
      <h1>Olá, {user.name.split(' ')[0]}!</h1>
      <div className="chips tabs">
        {[['pets', '🐾 Meus pets'], ['appts', '📅 Agendamentos'], ['orders', '🛍️ Pedidos'], ['me', '👤 Meus dados']].map(([k, l]) =>
          <button key={k} className={tab === k ? 'chip on' : 'chip'} onClick={() => { setTab(k); setMsg({}); }}>{l}</button>)}
      </div>
      <Msg {...msg} />

      {tab === 'pets' && (editing ? <PetForm initial={editing === 'new' ? null : editing} onSave={savePet} onCancel={() => setEditing(null)} /> : (
        <>
          <button className="btn" onClick={() => setEditing('new')}>+ Cadastrar pet</button>
          <div className="grid pets">
            {pets.map((p) => (
              <div className="card" key={p.id}>
                <div className="pet-head"><span className="emoji">{ICON[p.species]}</span>
                  <div><h3>{p.name}</h3><span className="muted">{p.breed || 'SRD'} · porte {p.size}{p.birthdate && ` · nasc. ${fmtDate(p.birthdate)}`}</span></div></div>
                {p.notes && <p className="muted">{p.notes}</p>}
                <Vaccines pet={p} reload={load} />
                <div className="row"><button className="btn sm ghost" onClick={() => setEditing(p)}>Editar</button><button className="btn sm danger" onClick={() => delPet(p)}>Remover</button></div>
              </div>
            ))}
          </div>
          {pets.length === 0 && <p className="muted">Você ainda não cadastrou nenhum pet.</p>}
        </>
      ))}

      {tab === 'appts' && (appts.length === 0 ? <p className="muted">Nenhum agendamento.</p> : (
        <div className="list">{appts.map((a) => (
          <div className="card row between" key={a.id}>
            <div><strong>{a.service_name}</strong> para {a.pet_name}<br /><span className="muted">{fmtDate(a.date)} às {a.time} · {money(a.service_price)}</span></div>
            <div className="row"><span className={'tag st-' + a.status}>{a.status}</span>
              {a.status === 'agendado' && <button className="btn sm danger" onClick={() => cancel(a)}>Cancelar</button>}</div>
          </div>))}</div>
      ))}

      {tab === 'orders' && (orders.length === 0 ? <p className="muted">Nenhum pedido ainda.</p> : (
        <div className="list">{orders.map((o) => (
          <div className="card" key={o.id}>
            <div className="row between"><strong>Pedido #{o.id}</strong><span className={'tag st-' + o.status.replace(' ', '')}>{o.status}</span></div>
            <ul className="plain">{o.items.map((i) => <li key={i.id}>{i.qty}× {i.name} — {money(i.price * i.qty)}</li>)}</ul>
            <div className="row between muted"><span>{o.created_at.slice(0, 10).split('-').reverse().join('/')} · {o.delivery}</span><strong>{money(o.total)}</strong></div>
          </div>))}</div>
      ))}

      {tab === 'me' && (
        <form className="card form narrow-form" onSubmit={saveProfile}>
          <label>Nome<input required value={profile.name} onChange={(e) => setProfile({ ...profile, name: e.target.value })} /></label>
          <label>E-mail<input disabled value={user.email} /></label>
          <label>Telefone<input value={profile.phone} onChange={(e) => setProfile({ ...profile, phone: e.target.value })} /></label>
          <button className="btn">Salvar</button>
        </form>
      )}
    </div>
  );
}
