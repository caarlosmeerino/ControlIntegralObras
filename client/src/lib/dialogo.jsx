// Cuadros de confirmación propios de la aplicación (en lugar de los avisos nativos del navegador).
// Uso:  if (!(await confirmar('¿Eliminar «X»?\n\nNo se puede deshacer.'))) return;
//       await confirmar({ titulo, detalle, aceptar: 'Eliminar', peligro: true, escribir: 'ELIMINAR' })
import { useEffect, useRef, useState } from 'react';
import { AlertTriangle } from '../components/ic.jsx';

let abrir = null;          // lo registra <Dialogos/>
const cola = [];           // por si se piden antes de montar

/** Muestra un cuadro de confirmación y resuelve true (aceptar) o false (cancelar) */
export function confirmar(opts) {
  const o = typeof opts === 'string' ? deTexto(opts) : { ...opts };
  return new Promise((resolve) => { const p = { ...o, resolve }; if (abrir) abrir(p); else cola.push(p); });
}

/** «¿Eliminar X?\n\nDetalle…» → título, detalle, botón y si es peligroso */
function deTexto(t) {
  const [titulo, ...resto] = String(t).split('\n\n');
  const verbo = (titulo.match(/^¿\s*(Eliminar|Quitar|Cerrar sesión|Confirmar|Reabrir|Salir)/i) || [])[1];
  const peligro = /eliminar|quitar|perder|borrar/i.test(t);
  return { titulo, detalle: resto.join('\n\n'), aceptar: verbo ? verbo[0].toUpperCase() + verbo.slice(1) : 'Aceptar', peligro };
}

export function Dialogos() {
  const [d, setD] = useState(null);
  const [texto, setTexto] = useState('');
  const btn = useRef(); const campo = useRef();
  useEffect(() => {
    abrir = (p) => { setTexto(''); setD(p); };
    while (cola.length) abrir(cola.shift());
    return () => { abrir = null; };
  }, []);
  const cerrar = (ok) => { d?.resolve(ok); setD(null); };
  const puede = !d?.escribir || texto.trim().toUpperCase() === d.escribir;
  useEffect(() => {
    if (!d) return undefined;
    const t = setTimeout(() => (d.escribir ? campo.current : btn.current)?.focus(), 30);
    const k = (e) => { if (e.key === 'Escape') { e.stopPropagation(); cerrar(false); } };
    document.addEventListener('keydown', k, true);
    return () => { clearTimeout(t); document.removeEventListener('keydown', k, true); };
  }, [d]);
  if (!d) return null;
  return (
    <div className="dialogo-capa" onMouseDown={(e) => e.target === e.currentTarget && cerrar(false)}>
      <div className="dialogo" role="alertdialog" aria-modal="true" aria-labelledby="dlg-t" aria-describedby="dlg-d">
        <div className="dialogo-cuerpo">
          {d.peligro && <span className="dialogo-icono"><AlertTriangle size={20} /></span>}
          <div className="grow" style={{ minWidth: 0 }}>
            <h2 id="dlg-t">{d.titulo}</h2>
            {d.detalle && <p id="dlg-d">{d.detalle}</p>}
            {d.escribir && (
              <label className="dialogo-escribir">
                <span>Para confirmar, escribe <b>{d.escribir}</b></span>
                <input ref={campo} className="input" value={texto} onChange={(e) => setTexto(e.target.value)} autoCapitalize="characters" autoComplete="off"
                  onKeyDown={(e) => { if (e.key === 'Enter' && puede) cerrar(true); }} />
              </label>
            )}
          </div>
        </div>
        <div className="dialogo-pie">
          <button type="button" className="btn" onClick={() => cerrar(false)} ref={d.peligro && !d.escribir ? btn : undefined}>{d.cancelar || 'Cancelar'}</button>
          <button type="button" className={`btn ${d.peligro ? 'peligro' : 'primary'}`} disabled={!puede} onClick={() => cerrar(true)} ref={!d.peligro && !d.escribir ? btn : undefined}>{d.aceptar || 'Aceptar'}</button>
        </div>
      </div>
    </div>
  );
}
