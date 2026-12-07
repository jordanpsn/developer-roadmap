import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api, money } from '../api';
import { useAuth, useCart } from '../context';
import { Msg } from '../components/Layout';
import { SHOP } from '../config';

export default function Cart() {
  const { items, setQty, clear, subtotal } = useCart();
  const { user } = useAuth();
  const nav = useNavigate();
  const [delivery, setDelivery] = useState('retirada');
  const [address, setAddress] = useState('');
  const [payment, setPayment] = useState('pix');
  const [notes, setNotes] = useState('');
  const [err, setErr] = useState('');
  const [done, setDone] = useState(null);
  const [busy, setBusy] = useState(false);

  const fee = delivery === 'entrega' && subtotal < SHOP.freeShippingFrom ? SHOP.shippingFee : 0;
  const total = subtotal + fee;

  async function submit() {
    if (!user) return nav('/entrar', { state: { from: '/carrinho' } });
    setErr(''); setBusy(true);
    try {
      const r = await api('/orders', { method: 'POST', body: { items: items.map((i) => ({ product_id: i.id, qty: i.qty })), delivery, address, payment, notes } });
      clear(); setDone(r.id);
    } catch (e) { setErr(e.message); } finally { setBusy(false); }
  }

  if (done) return (
    <div className="container section narrow center">
      <div className="emoji big">🎉</div><h1>Pedido #{done} recebido!</h1>
      <p>Entraremos em contato para confirmar. Acompanhe em <Link to="/conta">Minha conta</Link>.</p>
      <a className="btn wa" target="_blank" rel="noreferrer" href={`https://wa.me/${SHOP.whatsapp}?text=${encodeURIComponent(`Olá! Fiz o pedido #${done} no site.`)}`}>Avisar pelo WhatsApp</a>
    </div>
  );

  if (!items.length) return (
    <div className="container section center"><h1>Carrinho vazio</h1><p><Link className="btn" to="/loja">Ir às compras</Link></p></div>
  );

  return (
    <div className="container section two-col">
      <div>
        <h1>Carrinho</h1>
        {items.map((i) => (
          <div className="cart-row card" key={i.id}>
            <span className="emoji">{i.emoji}</span>
            <div className="grow"><strong>{i.name}</strong><div className="muted">{money(i.price)}</div></div>
            <div className="qty">
              <button onClick={() => setQty(i.id, i.qty - 1)} aria-label="Diminuir">−</button>
              <span>{i.qty}</span>
              <button onClick={() => setQty(i.id, i.qty + 1)} disabled={i.qty >= i.stock} aria-label="Aumentar">+</button>
            </div>
            <strong className="w90">{money(i.price * i.qty)}</strong>
          </div>
        ))}
      </div>
      <aside className="card summary">
        <h2>Resumo</h2>
        <label>Recebimento
          <select value={delivery} onChange={(e) => setDelivery(e.target.value)}>
            <option value="retirada">Retirar na loja</option>
            <option value="entrega">Entrega em casa</option>
          </select>
        </label>
        {delivery === 'entrega' && <label>Endereço<input value={address} onChange={(e) => setAddress(e.target.value)} placeholder="Rua, número, bairro" /></label>}
        <label>Pagamento
          <select value={payment} onChange={(e) => setPayment(e.target.value)}>
            <option value="pix">Pix</option><option value="cartao">Cartão (na entrega/retirada)</option><option value="dinheiro">Dinheiro</option>
          </select>
        </label>
        <label>Observações<textarea rows="2" value={notes} onChange={(e) => setNotes(e.target.value)} /></label>
        <div className="line"><span>Subtotal</span><span>{money(subtotal)}</span></div>
        {delivery === 'entrega' && <div className="line"><span>Frete</span><span>{fee ? money(fee) : 'Grátis'}</span></div>}
        <div className="line total"><span>Total</span><span>{money(total)}</span></div>
        <Msg error={err} />
        <button className="btn block" disabled={busy} onClick={submit}>{user ? (busy ? 'Enviando…' : 'Finalizar pedido') : 'Entrar para finalizar'}</button>
      </aside>
    </div>
  );
}
