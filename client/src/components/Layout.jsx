import { useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  WifiOff, RefreshCw, CloudDownload, CalendarDays, Boxes, Users, HardHat, UserRound, Moon, Sun, DatabaseBackup, LogOut,
  LayoutTemplate, Checklist, PanelCerrar, PanelAbrir, ChevronRight, X, UsuariosIco, Menu,
} from './ic.jsx';
import * as Ic from './iconos.jsx';
import { bloquearScroll } from './ui.jsx';
import { useApp, useData } from '../lib/app.jsx';
import { obraRetrasada, ACTIVAS } from '../lib/obra.js';
import { ROLES } from '../lib/format.js';

const iniciales = (n) => String(n || '?').split(' ').map((x) => x[0]).slice(0, 2).join('').toUpperCase();
const hace = (t) => {
  if (!t) return 'sin descargar';
  const m = Math.round((Date.now() - t) / 60000);
  return m < 1 ? 'ahora mismo' : m < 60 ? `hace ${m} min` : m < 1440 ? `hace ${Math.round(m / 60)} h` : `hace ${Math.round(m / 1440)} d`;
};
const leerPlegado = () => { try { return localStorage.getItem('cio-menu-plegado') === '1'; } catch { return false; } };

/** Secciones del menú (principales y de gestión), con avisos */
function useSecciones() {
  const { can, cola } = useApp();
  const loc = useLocation();
  const { data: obras } = useData('/obras');
  const retraso = (obras || []).filter((o) => ACTIVAS.includes(o.estado) && obraRetrasada(o)).length;
  const en = (...p) => p.some((x) => loc.pathname.startsWith(x));
  const principales = [
    { to: '/', label: 'Planning', icon: CalendarDays, on: loc.pathname === '/' || en('/planning', '/clientes', '/obras'), aviso: retraso ? `${retraso} con retraso` : '' },
    { to: '/pendiente', label: 'Pendiente', icon: Checklist, on: en('/pendiente'), aviso: cola ? `${cola} sin enviar` : '' },
    { to: '/piezas', label: 'Piezas', icon: Boxes, on: en('/piezas') },
    ...(can('personal.ver') ? [{ to: '/empleados', label: 'Empleados', icon: HardHat, on: en('/empleados') }] : []),
  ];
  const gestion = [
    { to: '/plantillas', label: 'Plantillas', icon: LayoutTemplate, on: en('/plantillas') },
    ...(can('usuarios.admin') ? [{ to: '/usuarios', label: 'Usuarios', icon: UsuariosIco, on: en('/usuarios') }] : []),
    ...(can('sistema.admin') ? [{ to: '/sistema', label: 'Copias de seguridad', icon: DatabaseBackup, on: en('/sistema') }] : []),
  ];
  return { principales, gestion };
}

function Enlace({ s, plegado, onClick }) {
  return (
    <NavLink to={s.to} className={`nav-item ${s.on ? 'on' : ''}`} aria-current={s.on ? 'page' : undefined} title={plegado ? s.label : undefined} onClick={onClick}>
      <span className="nav-ico"><s.icon size={21} />{s.aviso && <i className="nav-punto" aria-hidden="true" />}</span>
      <span className="nav-txt">{s.label}</span>
      {s.aviso && !plegado && <span className="nav-aviso">{s.aviso}</span>}
    </NavLink>
  );
}

/** Acciones de cuenta: datos sin conexión, modo oscuro, mi cuenta y salir */
function Utilidades({ plegado, onIr }) {
  const { user, logout, tema, setTema, precarga, actualizarSinConexion } = useApp();
  const oscuro = tema === 'dark' || (tema === 'auto' && window.matchMedia?.('(prefers-color-scheme: dark)').matches);
  const [bajando, setBajando] = useState(false);
  return (
    <>
      <button type="button" className="nav-item" title={plegado ? 'Datos sin conexión' : undefined}
        onClick={async () => { setBajando(true); await actualizarSinConexion(); setBajando(false); }}>
        <span className="nav-ico"><CloudDownload size={21} /></span>
        <span className="nav-txt nav-dos">Datos sin conexión<small>{bajando ? "Descargando…" : precarga ? `Actualizados ${hace(precarga)}` : "Toca para descargar"}</small></span>
      </button>
      <button type="button" className="nav-item" onClick={() => setTema(oscuro ? 'light' : 'dark')} title={plegado ? (oscuro ? 'Modo claro' : 'Modo oscuro') : undefined}>
        <span className="nav-ico">{oscuro ? <Sun size={21} /> : <Moon size={21} />}</span>
        <span className="nav-txt">Modo oscuro</span>
        {!plegado && <span className={`interruptor ${oscuro ? 'on' : ''}`} aria-hidden="true"><i /></span>}
      </button>
      <div className="nav-usuario">
        <button type="button" className="nav-yo" onClick={() => onIr('/perfil')} title={plegado ? `${user.nombre} · Mi cuenta` : 'Mi cuenta'}>
          <span className="avatar-nav">{iniciales(user.nombre)}</span>
          <span className="nav-txt"><b>{user.nombre}</b><small>{ROLES[user.rol]}</small></span>
        </button>
        <button type="button" className="nav-salir" onClick={logout} aria-label="Cerrar sesión" title="Cerrar sesión"><LogOut size={19} /></button>
      </div>
    </>
  );
}

export default function Layout() {
  const { user, online, cola } = useApp();
  const loc = useLocation();
  const nav = useNavigate();
  const { principales, gestion } = useSecciones();
  const [plegado, setPlegado] = useState(leerPlegado);
  const [panel, setPanel] = useState(false);
  useEffect(() => { setPanel(false); window.scrollTo(0, 0); }, [loc.pathname]);
  useEffect(() => {
    if (!panel) return undefined;
    const k = (e) => e.key === 'Escape' && setPanel(false);
    document.addEventListener('keydown', k); bloquearScroll(1);
    return () => { document.removeEventListener('keydown', k); bloquearScroll(-1); };
  }, [panel]);
  const plegar = () => { const v = !plegado; setPlegado(v); try { localStorage.setItem('cio-menu-plegado', v ? '1' : '0'); } catch { /* */ } };
  const ir = (to) => { setPanel(false); nav(to); };
  const actual = [...principales, ...gestion].find((s) => s.on);

  return (
    <div className={`app app-nav ${plegado ? 'plegado' : ''}`}>
      {/* ---------- Ordenador: menú lateral ---------- */}
      <aside className="lateral no-print" aria-label="Menú principal">
        <div className="lat-cab">
          <NavLink to="/" className="lat-marca" aria-label="Inicio" title="Control Integral">
            <span className="app-icon"><Ic.PerfilH size={19} /></span>
            <span className="nav-txt"><b>Control Integral</b><small>Obras</small></span>
          </NavLink>
          <button type="button" className="lat-plegar" onClick={plegar} aria-label={plegado ? 'Desplegar menú' : 'Plegar menú'} title={plegado ? 'Desplegar menú' : 'Plegar menú'}>
            {plegado ? <ChevronRight size={16} strokeWidth={2.4} /> : <PanelCerrar size={17} />}
          </button>
        </div>
        <nav className="lat-grupo">{principales.map((s) => <Enlace key={s.to} s={s} plegado={plegado} />)}</nav>
        <div className="lat-sep" />
        <nav className="lat-grupo">
          {!plegado && <div className="lat-titulo">Gestión</div>}
          {gestion.map((s) => <Enlace key={s.to} s={s} plegado={plegado} />)}
        </nav>
        <div className="grow" />
        <div className="lat-grupo"><Utilidades plegado={plegado} onIr={ir} /></div>
      </aside>

      {/* ---------- Móvil: barra flotante de cristal ---------- */}
      <header className="flotante no-print">
        <button type="button" className="flot-menu" onClick={() => setPanel(true)} aria-label="Abrir el menú completo" aria-expanded={panel}>
          <Menu size={22} />{cola > 0 && <i className="nav-punto" aria-hidden="true" />}
        </button>
        <nav className="flot-nav" aria-label="Secciones">
          {principales.map((s) => (
            <NavLink key={s.to} to={s.to} className={`flot-item ${s.on ? 'on' : ''}`} aria-current={s.on ? 'page' : undefined} aria-label={s.label}>
              <span className="nav-ico"><s.icon size={21} />{s.aviso && <i className="nav-punto" aria-hidden="true" />}</span>
              <span className="flot-txt">{s.label}</span>
            </NavLink>
          ))}
        </nav>
        <NavLink to="/perfil" className={`flot-yo ${loc.pathname.startsWith('/perfil') ? 'on' : ''}`} aria-label="Mi cuenta">
          <span className="avatar-nav">{iniciales(user.nombre)}</span>
        </NavLink>
      </header>
      {panel && (
        <div className="cajon-capa" onMouseDown={(e) => e.target === e.currentTarget && setPanel(false)}>
          <aside className="cajon" role="dialog" aria-modal="true" aria-label="Menú">
            <div className="lat-cab">
              <NavLink to="/" className="lat-marca" onClick={() => setPanel(false)}>
                <span className="app-icon"><Ic.PerfilH size={19} /></span>
                <span className="nav-txt"><b>Control Integral</b><small>Obras</small></span>
              </NavLink>
              <button type="button" className="btn ghost icon cajon-cerrar" onClick={() => setPanel(false)} aria-label="Cerrar el menú"><X size={20} /></button>
            </div>
            <nav className="lat-grupo">{principales.map((s) => <Enlace key={s.to} s={s} onClick={() => setPanel(false)} />)}</nav>
            <div className="lat-sep" />
            <nav className="lat-grupo">
              <div className="lat-titulo">Gestión</div>
              {gestion.map((s) => <Enlace key={s.to} s={s} onClick={() => setPanel(false)} />)}
              <button type="button" className={`nav-item ${loc.pathname.startsWith('/perfil') ? 'on' : ''}`} onClick={() => ir('/perfil')}><span className="nav-ico"><UserRound size={20} /></span><span className="nav-txt">Mi cuenta y contraseña</span></button>
            </nav>
            <div className="grow" />
            <div className="lat-grupo"><Utilidades onIr={ir} /></div>
          </aside>
        </div>
      )}

      <div className="principal">
        {(!online || cola > 0) && (
          <div className={`offline ${online ? 'enviando' : ''}`} role="status">
            {!online ? <WifiOff size={16} /> : <RefreshCw size={16} className="girando" />}
            <span>{!online ? 'Sin conexión' : 'Enviando cambios…'}{cola > 0 ? ` · ${cola} ${cola === 1 ? 'cambio pendiente' : 'cambios pendientes'} de enviar` : ' · los cambios se guardan en el móvil'}</span>
          </div>
        )}
        <main className="content"><Outlet /></main>
      </div>
    </div>
  );
}
