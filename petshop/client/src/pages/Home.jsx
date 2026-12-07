import { Link } from 'react-router-dom';
import { useEffect, useState } from 'react';
import { api, money } from '../api';
import { SHOP } from '../config';
import { ProductCard } from './Shop';

export default function Home() {
  const [products, setProducts] = useState([]);
  const [services, setServices] = useState([]);
  useEffect(() => {
    api('/products').then((p) => setProducts(p.slice(0, 4))).catch(() => {});
    api('/services').then(setServices).catch(() => {});
  }, []);
  return (
    <>
      <section className="hero">
        <div className="container hero-in">
          <div>
            <h1>{SHOP.tagline}</h1>
            <p>Banho, tosa, rações, acessórios e muito mais. Agende online e receba em casa ou retire na loja.</p>
            <div className="row">
              <Link className="btn" to="/servicos">Agendar banho e tosa</Link>
              <Link className="btn ghost" to="/loja">Ver produtos</Link>
            </div>
          </div>
          <div className="hero-art" aria-hidden>🐶🐱</div>
        </div>
      </section>

      <section className="container section">
        <h2>Nossos serviços</h2>
        <div className="grid">
          {services.map((s) => (
            <Link to="/servicos" key={s.id} className="card service">
              <div className="emoji">{s.emoji}</div>
              <h3>{s.name}</h3><p className="muted">{s.description}</p>
              <strong>a partir de {money(s.price)}</strong>
            </Link>
          ))}
        </div>
      </section>

      <section className="container section">
        <h2>Destaques da loja</h2>
        <div className="grid">{products.map((p) => <ProductCard key={p.id} p={p} />)}</div>
        <p className="center"><Link className="btn ghost" to="/loja">Ver todos os produtos</Link></p>
      </section>

      <section className="container section perks">
        <div className="card"><span>🚚</span><h3>Entrega</h3><p className="muted">Grátis acima de {money(SHOP.freeShippingFrom)}.</p></div>
        <div className="card"><span>📅</span><h3>Agendamento online</h3><p className="muted">Escolha dia e horário sem ligar.</p></div>
        <div className="card"><span>💉</span><h3>Carteirinha digital</h3><p className="muted">Controle vacinas dos seus pets.</p></div>
      </section>
    </>
  );
}
