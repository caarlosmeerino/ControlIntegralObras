import { StrictMode, Suspense, lazy } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AppProvider, useApp } from './lib/app.jsx';
import Layout from './components/Layout.jsx';
import { Loading } from './components/ui.jsx';
import Login from './pages/Login.jsx';
import Inicio from './pages/Inicio.jsx';
import './styles.css';

const P = {
  Cliente: lazy(() => import('./pages/Cliente.jsx')), Obra: lazy(() => import('./pages/ObraDetalle.jsx')), Fase: lazy(() => import('./pages/Fase.jsx')),
  Planning: lazy(() => import('./pages/Planning.jsx')), Registro: lazy(() => import('./components/Registro.jsx')),
  Empleados: lazy(() => import('./pages/Empleados.jsx')), Pendiente: lazy(() => import('./pages/Pendiente.jsx')), Plantillas: lazy(() => import('./pages/Plantillas.jsx')), Usuarios: lazy(() => import('./pages/Usuarios.jsx')), Sistema: lazy(() => import('./pages/Sistema.jsx')), Perfil: lazy(() => import('./pages/Perfil.jsx')),
};

function Guard({ perm, children }) {
  const { can } = useApp();
  if (perm && !can(...perm)) return <div className="banner bad">Tu perfil no tiene acceso a este apartado.</div>;
  return children;
}

function Root() {
  const { user } = useApp();
  if (user === undefined) return <Loading />;
  if (!user) return <Login />;
  const r = (path, El, perm) => <Route path={path} element={<Guard perm={perm}><Suspense fallback={<Loading />}><El /></Suspense></Guard>} />;
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<Inicio />} />
        {r('clientes/:nombre', P.Cliente, ['obras.ver'])}
        {r('obras/:id', P.Obra, ['obras.ver'])}
        {r('obras/:id/fases/:faseId', P.Fase, ['obras.ver'])}
        {r('planning/:anio/:semana', P.Planning, ['obras.ver'])}
        {r('piezas', P.Registro, ['piezas.ver'])}
        {r('empleados', P.Empleados, ['personal.ver'])}
        {r('pendiente', P.Pendiente, ['obras.ver'])}
        {r('plantillas', P.Plantillas, ['obras.ver'])}
        {r('usuarios', P.Usuarios, ['usuarios.admin'])}
        {r('sistema', P.Sistema, ['sistema.admin'])}
        {r('perfil', P.Perfil)}
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}

createRoot(document.getElementById('root')).render(
  <StrictMode><AppProvider><BrowserRouter><Root /></BrowserRouter></AppProvider></StrictMode>
);

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => {}));
}
