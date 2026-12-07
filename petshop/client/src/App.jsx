import { Routes, Route, useLocation, useNavigate } from 'react-router-dom';
import { useEffect } from 'react';
import { useAuth } from './context';
import Header, { Footer } from './components/Layout';
import Home from './pages/Home';
import Shop from './pages/Shop';
import Cart from './pages/Cart';
import Services from './pages/Services';
import { Login, Register } from './pages/AuthPages';
import Account from './pages/Account';
import Admin from './pages/Admin';

// <Navigate> do react-router devolve uma Promise no efeito (quebra o unmount); usamos navigate() direto.
function Redirect({ to, state }) {
  const nav = useNavigate();
  useEffect(() => { nav(to, { replace: true, state }); }, [nav, to, state]);
  return null;
}

function Protected({ children, admin }) {
  const { user, ready } = useAuth();
  const loc = useLocation();
  if (!ready) return <p className="center muted">Carregando…</p>;
  if (!user) return <Redirect to="/entrar" state={{ from: loc.pathname }} />;
  if (admin && user.role !== 'admin') return <Redirect to="/" />;
  return children;
}

export default function App() {
  const { pathname } = useLocation();
  useEffect(() => { window.scrollTo(0, 0); }, [pathname]);
  return (
    <>
      <Header />
      <main>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/loja" element={<Shop />} />
          <Route path="/carrinho" element={<Cart />} />
          <Route path="/servicos" element={<Services />} />
          <Route path="/entrar" element={<Login />} />
          <Route path="/cadastro" element={<Register />} />
          <Route path="/conta" element={<Protected><Account /></Protected>} />
          <Route path="/admin" element={<Protected admin><Admin /></Protected>} />
          <Route path="*" element={<p className="center">Página não encontrada.</p>} />
        </Routes>
      </main>
      <Footer />
    </>
  );
}
