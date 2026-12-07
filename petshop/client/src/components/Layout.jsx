import { NavLink, Link, useNavigate } from 'react-router-dom';
import { useState } from 'react';
import { useAuth, useCart } from '../context';
import { SHOP } from '../config';

export default function Header() {
  const { user, logout } = useAuth();
  const { count } = useCart();
  const nav = useNavigate();
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);
  return (
    <header className="header">
      <div className="container bar">
        <Link to="/" className="logo" onClick={close}>🐾 {SHOP.name}</Link>
        <button className="burger" aria-label="Menu" onClick={() => setOpen(!open)}>☰</button>
        <nav className={open ? 'nav open' : 'nav'} onClick={close}>
          <NavLink to="/" end>Início</NavLink>
          <NavLink to="/loja">Loja</NavLink>
          <NavLink to="/servicos">Banho &amp; Tosa</NavLink>
          {user?.role === 'admin' && <NavLink to="/admin">Painel</NavLink>}
          {user ? (
            <>
              <NavLink to="/conta">Minha conta</NavLink>
              <button className="link" onClick={() => { logout(); nav('/'); }}>Sair</button>
            </>
          ) : (
            <NavLink to="/entrar">Entrar</NavLink>
          )}
          <NavLink to="/carrinho" className="cart-link">🛒 {count > 0 && <span className="badge">{count}</span>}</NavLink>
        </nav>
      </div>
    </header>
  );
}

export function Footer() {
  return (
    <footer className="footer">
      <div className="container foot">
        <div><strong>🐾 {SHOP.name}</strong><p>{SHOP.tagline}</p></div>
        <div><strong>Contato</strong><p>{SHOP.phone}<br />{SHOP.address}<br />{SHOP.hours}</p></div>
        <div>
          <a className="btn wa" href={`https://wa.me/${SHOP.whatsapp}`} target="_blank" rel="noreferrer">💬 Fale pelo WhatsApp</a>
        </div>
      </div>
    </footer>
  );
}

export function Msg({ error, ok }) {
  if (!error && !ok) return null;
  return <div className={error ? 'alert err' : 'alert ok'} role="alert">{error || ok}</div>;
}
