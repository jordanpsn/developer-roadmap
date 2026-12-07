import { useEffect, useState } from 'react';
import { api, money } from '../api';
import { useCart } from '../context';

export function ProductCard({ p }) {
  const { add, items } = useCart();
  const inCart = items.find((i) => i.id === p.id)?.qty || 0;
  const out = p.stock <= 0;
  return (
    <div className="card product">
      <div className="emoji big">{p.emoji}</div>
      <span className="tag">{p.category}</span>
      <h3>{p.name}</h3>
      <p className="muted">{p.description}</p>
      <div className="price-row">
        <strong>{money(p.price)}</strong>
        <button className="btn sm" disabled={out || inCart >= p.stock} onClick={() => add(p)}>
          {out ? 'Esgotado' : inCart >= p.stock ? 'Máx. no carrinho' : 'Adicionar'}
        </button>
      </div>
    </div>
  );
}

export default function Shop() {
  const [products, setProducts] = useState(null);
  const [cats, setCats] = useState([]);
  const [cat, setCat] = useState('');
  const [q, setQ] = useState('');
  const [err, setErr] = useState('');

  useEffect(() => { api('/categories').then(setCats).catch(() => {}); }, []);
  useEffect(() => {
    const t = setTimeout(() => {
      const qs = new URLSearchParams({ ...(cat && { category: cat }), ...(q && { q }) });
      api('/products?' + qs).then(setProducts).catch((e) => setErr(e.message));
    }, 250);
    return () => clearTimeout(t);
  }, [cat, q]);

  return (
    <div className="container section">
      <h1>Loja</h1>
      <div className="filters">
        <input type="search" placeholder="Buscar produto…" value={q} onChange={(e) => setQ(e.target.value)} />
        <div className="chips">
          <button className={!cat ? 'chip on' : 'chip'} onClick={() => setCat('')}>Todos</button>
          {cats.map((c) => <button key={c} className={cat === c ? 'chip on' : 'chip'} onClick={() => setCat(c)}>{c}</button>)}
        </div>
      </div>
      {err && <p className="alert err">{err}</p>}
      {!products ? <p className="muted">Carregando…</p> : products.length === 0 ? <p className="muted">Nenhum produto encontrado.</p> :
        <div className="grid">{products.map((p) => <ProductCard key={p.id} p={p} />)}</div>}
    </div>
  );
}
