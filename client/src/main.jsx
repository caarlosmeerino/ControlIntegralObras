import { StrictMode, Suspense, lazy } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AppProvider, useApp } from './lib/app.jsx';
import Layout from './components/Layout.jsx';
import { Loading } from './components/ui.jsx';
import Login from './pages/Login.jsx';
import Inicio from './pages/Inicio.jsx';
import './styles.css';

// Pantallas que se cargan al abrirlas (y que se descargan por adelantado para usarlas sin conexión)
const PANTALLAS = {
  Cliente: () => import('./pages/Cliente.jsx'), Obra: () => import('./pages/ObraDetalle.jsx'), Fase: () => import('./pages/Fase.jsx'),
  Planning: () => import('./pages/Planning.jsx'), Registro: () => import('./components/Registro.jsx'),
  Empleados: () => import('./pages/Empleados.jsx'), Pendiente: () => import('./pages/Pendiente.jsx'), Plantillas: () => import('./pages/Plantillas.jsx'),
  Usuarios: () => import('./pages/Usuarios.jsx'), Sistema: () => import('./pages/Sistema.jsx'), Perfil: () => import('./pages/Perfil.jsx'),
};
const P = Object.fromEntries(Object.entries(PANTALLAS).map(([k, f]) => [k, lazy(f)]));
/** Descarga todas las pantallas para que la app funcione entera sin conexión */
export async function precargarPantallas() {
  await Promise.all(Object.values(PANTALLAS).map((f) => f().catch(() => null)));
  // Todo lo que ha cargado la app (código, estilos, letra) se guarda para abrirla sin conexión
  if (!('caches' in window)) return;
  const urls = [...new Set(performance.getEntriesByType('resource').map((e) => e.name)
    .filter((u) => { try { const x = new URL(u); return x.origin === location.origin && (x.pathname.startsWith('/assets/') || x.pathname === '/municipios.json'); } catch { return false; } }))];
  const c = await caches.open('cio-v3');
  await Promise.all(urls.map((u) => c.match(u).then((r) => r || c.add(u)).catch(() => null)));
}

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
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
    // Con conexión, se descargan todas las pantallas (el service worker las guarda)
    setTimeout(() => { if (navigator.onLine) navigator.serviceWorker.ready.then(() => precargarPantallas()); }, 3000);
  });
}
