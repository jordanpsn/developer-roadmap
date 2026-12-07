import { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { api, getToken, setToken } from './api';

const Auth = createContext(null);
const Cart = createContext(null);
export const useAuth = () => useContext(Auth);
export const useCart = () => useContext(Cart);

export function Providers({ children }) {
  const [user, setUser] = useState(null);
  const [ready, setReady] = useState(!getToken());
  const [items, setItems] = useState(() => JSON.parse(localStorage.getItem('petshop_cart') || '[]'));

  useEffect(() => {
    if (getToken()) api('/me').then(setUser).catch(() => setToken(null)).finally(() => setReady(true));
  }, []);
  useEffect(() => { localStorage.setItem('petshop_cart', JSON.stringify(items)); }, [items]);

  const login = useCallback((r) => { setToken(r.token); setUser(r.user); }, []);
  const logout = useCallback(() => { setToken(null); setUser(null); }, []);

  const add = (p, qty = 1) => setItems((cur) => {
    const found = cur.find((i) => i.id === p.id);
    const q = Math.min((found?.qty || 0) + qty, p.stock);
    if (found) return cur.map((i) => (i.id === p.id ? { ...i, qty: q, stock: p.stock, price: p.price } : i));
    return [...cur, { id: p.id, name: p.name, emoji: p.emoji, price: p.price, stock: p.stock, qty: q }];
  });
  const setQty = (id, qty) => setItems((cur) =>
    cur.flatMap((i) => (i.id !== id ? [i] : qty <= 0 ? [] : [{ ...i, qty: Math.min(qty, i.stock) }])));
  const clear = () => setItems([]);
  const count = items.reduce((s, i) => s + i.qty, 0);
  const subtotal = items.reduce((s, i) => s + i.qty * i.price, 0);

  return (
    <Auth.Provider value={{ user, setUser, ready, login, logout }}>
      <Cart.Provider value={{ items, add, setQty, clear, count, subtotal }}>{children}</Cart.Provider>
    </Auth.Provider>
  );
}
