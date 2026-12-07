import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, money } from '../api';
import { useAuth } from '../context';
import { Msg } from '../components/Layout';

const todayStr = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);

export default function Services() {
  const { user } = useAuth();
  const [services, setServices] = useState([]);
  const [pets, setPets] = useState([]);
  const [f, setF] = useState({ service_id: '', pet_id: '', date: '', time: '', notes: '' });
  const [slots, setSlots] = useState(null);
  const [err, setErr] = useState('');
  const [ok, setOk] = useState('');

  useEffect(() => { api('/services').then(setServices); }, []);
  useEffect(() => { if (user) api('/pets').then(setPets); }, [user]);
  useEffect(() => {
    setSlots(null);
    if (f.date) api('/availability?date=' + f.date).then((r) => setSlots(r.slots)).catch((e) => setErr(e.message));
  }, [f.date]);

  const set = (k) => (e) => setF({ ...f, [k]: e.target.value, ...(k === 'date' ? { time: '' } : {}) });

  async function submit(e) {
    e.preventDefault(); setErr(''); setOk('');
    try {
      await api('/appointments', { method: 'POST', body: { ...f, pet_id: Number(f.pet_id), service_id: Number(f.service_id) } });
      setOk('Agendamento confirmado! Veja em Minha conta.');
      setF({ ...f, time: '', notes: '' });
      api('/availability?date=' + f.date).then((r) => setSlots(r.slots));
    } catch (e) { setErr(e.message); }
  }

  return (
    <div className="container section">
      <h1>Banho &amp; Tosa</h1>
      <div className="grid">
        {services.map((s) => (
          <button key={s.id} className={'card service pick' + (+f.service_id === s.id ? ' on' : '')} onClick={() => setF({ ...f, service_id: String(s.id) })}>
            <div className="emoji">{s.emoji}</div><h3>{s.name}</h3>
            <p className="muted">{s.description}</p>
            <strong>{money(s.price)}</strong> <span className="muted">· {s.duration_min} min</span>
          </button>
        ))}
      </div>

      <h2>Agendar</h2>
      {!user ? (
        <p className="card">Para agendar, <Link to="/entrar" state={{ from: '/servicos' }}>entre</Link> ou <Link to="/cadastro" state={{ from: '/servicos' }}>crie sua conta</Link>.</p>
      ) : pets.length === 0 ? (
        <p className="card">Cadastre seu pet primeiro em <Link to="/conta">Minha conta</Link>.</p>
      ) : (
        <form className="card form" onSubmit={submit}>
          <label>Serviço
            <select required value={f.service_id} onChange={set('service_id')}>
              <option value="">Selecione…</option>{services.map((s) => <option key={s.id} value={s.id}>{s.name} — {money(s.price)}</option>)}
            </select>
          </label>
          <label>Pet
            <select required value={f.pet_id} onChange={set('pet_id')}>
              <option value="">Selecione…</option>{pets.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </label>
          <label>Data<input required type="date" min={todayStr()} value={f.date} onChange={set('date')} /></label>
          {f.date && (
            <div>
              <span className="lbl">Horário</span>
              {slots === null ? <p className="muted">Buscando horários…</p> : slots.length === 0 ? <p className="muted">Sem horários nesta data (fechamos aos domingos).</p> :
                <div className="chips">{slots.map((t) => <button type="button" key={t} className={f.time === t ? 'chip on' : 'chip'} onClick={() => setF({ ...f, time: t })}>{t}</button>)}</div>}
            </div>
          )}
          <label>Observações<textarea rows="2" value={f.notes} onChange={set('notes')} placeholder="Alergias, temperamento, tipo de tosa…" /></label>
          <Msg error={err} ok={ok} />
          <button className="btn" disabled={!f.time}>Confirmar agendamento</button>
        </form>
      )}
    </div>
  );
}
