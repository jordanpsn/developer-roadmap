import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { api } from '../api';
import { useAuth } from '../context';
import { Msg } from '../components/Layout';

function Form({ mode }) {
  const reg = mode === 'register';
  const { login } = useAuth();
  const nav = useNavigate();
  const loc = useLocation();
  const [f, setF] = useState({ name: '', email: '', phone: '', password: '' });
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  async function submit(e) {
    e.preventDefault(); setErr(''); setBusy(true);
    try {
      const r = await api(reg ? '/auth/register' : '/auth/login', { method: 'POST', body: f });
      login(r);
      nav(loc.state?.from || (r.user.role === 'admin' ? '/admin' : '/conta'), { replace: true });
    } catch (e) { setErr(e.message); } finally { setBusy(false); }
  }

  return (
    <div className="container section narrow">
      <form className="card form" onSubmit={submit}>
        <h1>{reg ? 'Criar conta' : 'Entrar'}</h1>
        {reg && <label>Nome<input required value={f.name} onChange={set('name')} autoComplete="name" /></label>}
        <label>E-mail<input required type="email" value={f.email} onChange={set('email')} autoComplete="email" /></label>
        {reg && <label>Telefone / WhatsApp<input value={f.phone} onChange={set('phone')} autoComplete="tel" /></label>}
        <label>Senha<input required type="password" minLength={reg ? 6 : 1} value={f.password} onChange={set('password')} autoComplete={reg ? 'new-password' : 'current-password'} /></label>
        <Msg error={err} />
        <button className="btn block" disabled={busy}>{reg ? 'Cadastrar' : 'Entrar'}</button>
        <p className="muted center">{reg ? <>Já tem conta? <Link to="/entrar" state={loc.state}>Entrar</Link></> : <>Novo por aqui? <Link to="/cadastro" state={loc.state}>Criar conta</Link></>}</p>
      </form>
    </div>
  );
}
export const Login = () => <Form mode="login" />;
export const Register = () => <Form mode="register" />;
