import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { confirmar, Dialogos } from './dialogo.jsx';
import { get, post, setUnauthorizedHandler, sincronizar, pendientes } from './api.js';
import { precargar, borrarCopiaLocal, ultimaPrecarga } from './offline.js';
import { CheckCircle2, AlertTriangle, Info, X } from '../components/ic.jsx';

const Ctx = createContext(null);
export const useApp = () => useContext(Ctx);

export function AppProvider({ children }) {
  const [user, setUser] = useState(undefined); // undefined = cargando, null = sin sesión
  const [toasts, setToasts] = useState([]);
  const [online, setOnline] = useState(navigator.onLine);
  const [cola, setCola] = useState(pendientes().length);
  const [precarga, setPrecarga] = useState(ultimaPrecarga());
  const [tema, setTemaState] = useState(() => { try { return localStorage.getItem('cio-tema') || 'auto'; } catch { return 'auto'; } });
  const id = useRef(0);

  const toast = useCallback((msg, type = 'ok', ms = 4200) => {
    const k = ++id.current;
    setToasts((t) => [...t, { k, msg, type }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.k !== k)), ms);
  }, []);
  const toastError = useCallback((e) => toast(e?.message || String(e), 'error', 6500), [toast]);

  const cargarUsuario = useCallback(async () => {
    try {
      const r = await get('/auth/me'); setUser(r.user);
      try { localStorage.setItem('cio-usuario', JSON.stringify(r.user)); } catch { /* */ }
    } catch (e) {
      // Sin conexión: se entra con el último usuario que inició sesión en este móvil
      if (e.status === 0) { try { const u = JSON.parse(localStorage.getItem('cio-usuario') || 'null'); if (u) { setUser(u); return; } } catch { /* */ } }
      setUser(null);
    }
  }, []);

  useEffect(() => { cargarUsuario(); setUnauthorizedHandler(() => setUser(null)); }, [cargarUsuario]);

  useEffect(() => {
    let avisado = false;
    const sync = async () => {
      if (!pendientes().length) return;
      const r = await sincronizar();
      if (r.enviados) toast(`Conexión recuperada: ${r.enviados} ${r.enviados === 1 ? 'cambio guardado sin conexión se ha enviado' : 'cambios guardados sin conexión se han enviado'}.`);
      r.errores.forEach((m) => toast(m, 'error', 9000));
    };
    const on = () => { setOnline(true); avisado = false; sync().then(() => precargar({ forzar: true })); };
    const off = () => setOnline(false);
    const upd = () => setCola(pendientes().length);
    const enc = () => { if (!avisado && !navigator.onLine) { avisado = true; toast('Sin conexión: los cambios se guardan en el móvil y se enviarán solos al volver la cobertura.', 'info', 6000); } };
    const pre = () => setPrecarga(ultimaPrecarga());
    window.addEventListener('online', on); window.addEventListener('offline', off); window.addEventListener('cio-outbox', upd);
    window.addEventListener('cio-encolado', enc); window.addEventListener('cio-precarga', pre);
    if (navigator.onLine) sync();
    // Reintento periódico (cobertura intermitente sin evento «online»)
    const t = setInterval(() => { if (pendientes().length) sync(); }, 20000);
    return () => {
      window.removeEventListener('online', on); window.removeEventListener('offline', off); window.removeEventListener('cio-outbox', upd);
      window.removeEventListener('cio-encolado', enc); window.removeEventListener('cio-precarga', pre); clearInterval(t);
    };
  }, [toast]);

  // Descarga previa para trabajar sin conexión: al entrar y cada 10 minutos
  useEffect(() => {
    if (!user) return undefined;
    const go = () => precargar().catch(() => {});
    const t0 = setTimeout(go, 2500);
    const t = setInterval(go, 10 * 60 * 1000);
    return () => { clearTimeout(t0); clearInterval(t); };
  }, [user]);

  const setTema = (t) => {
    setTemaState(t);
    try { if (t === 'auto') localStorage.removeItem('cio-tema'); else localStorage.setItem('cio-tema', t); } catch { /* */ }
    if (t === 'auto') delete document.documentElement.dataset.theme; else document.documentElement.dataset.theme = t;
  };

  const logout = async () => {
    const n = pendientes().length;
    if (n && !await confirmar(`Hay ${n} cambio(s) hechos sin conexión que aún no se han enviado. Si cierras sesión ahora se perderán.\n\n¿Cerrar sesión igualmente?`)) return;
    if (n) { try { localStorage.removeItem('cio-cola-v2'); } catch { /* */ } }
    await post('/auth/logout').catch(() => {});
    try { localStorage.removeItem('cio-usuario'); } catch { /* */ }
    await borrarCopiaLocal();
    setUser(null);
  };
  const can = useCallback((...p) => !!user && p.some((x) => user.permisos.includes(x)), [user]);

  const actualizarSinConexion = useCallback(async () => {
    if (!navigator.onLine) return toast('Sin conexión: no se pueden descargar datos ahora.', 'error');
    await sincronizar(); const ok = await precargar({ forzar: true });
    toast(ok ? 'Datos descargados: puedes trabajar sin conexión.' : 'La descarga para usar sin conexión no está disponible en este navegador.', ok ? 'ok' : 'info');
  }, [toast]);
  const value = useMemo(() => ({ user, setUser, can, logout, toast, toastError, online, cola, precarga, actualizarSinConexion, tema, setTema, recargarUsuario: cargarUsuario }),
    [user, can, toast, toastError, online, cola, precarga, actualizarSinConexion, tema, cargarUsuario]);
  const Icon = { ok: CheckCircle2, error: AlertTriangle, info: Info };
  return (
    <Ctx.Provider value={value}>
      {children}
      <Dialogos />
      <div className="toasts" role="status" aria-live="polite">
        {toasts.map((t) => {
          const I = Icon[t.type] || Info;
          return (
            <div key={t.k} className={`toast ${t.type}`}>
              <I size={22} style={{ flex: 'none', color: t.type === 'error' ? 'var(--bad)' : t.type === 'info' ? 'var(--info)' : 'var(--ok)' }} />
              <div className="grow">{t.msg}</div>
              <button className="btn ghost sm icon" style={{ minHeight: 28, width: 28 }} aria-label="Cerrar" onClick={() => setToasts((x) => x.filter((y) => y.k !== t.k))}><X size={16} /></button>
            </div>
          );
        })}
      </div>
    </Ctx.Provider>
  );
}

/** Hook de carga de datos con estado de carga/error y recarga */
export function useData(path, deps = []) {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(true);
  const [n, setN] = useState(0);
  useEffect(() => {
    if (!path) { setLoading(false); return; }
    const ac = new AbortController();
    setLoading(true);
    get(path, { signal: ac.signal }).then((d) => { setData(d); setError(null); }).catch((e) => { if (e.name !== 'AbortError') setError(e); }).finally(() => setLoading(false));
    return () => ac.abort();
  }, [path, n, ...deps]);
  useEffect(() => {
    const re = () => setN((x) => x + 1);
    window.addEventListener('cio-sincronizado', re);
    return () => window.removeEventListener('cio-sincronizado', re);
  }, []);
  return { data, error, loading, reload: () => setN((x) => x + 1), setData };
}
