import { useState } from 'react';
import { confirmar } from '../lib/dialogo.jsx';
import { useParams, Link } from 'react-router-dom';
import { ChevronLeft, CheckCircle2, Circle, Plus, Trash2, RotateCcw, AlertTriangle, Hammer, Truck, ListChecks } from '../components/ic.jsx';
import { useApp, useData } from '../lib/app.jsx';
import { post, put, del } from '../lib/api.js';
import { Loading, ErrorBox, Status, Ring, Cabecera } from '../components/ui.jsx';
import { estadoEtapa } from '../lib/obra.js';
import PiezasProyecto from '../components/PiezasProyecto.jsx';
import IconoPieza from '../components/IconoPieza.jsx';
import * as f from '../lib/format.js';

const dias = (a, b) => Math.round((new Date(b) - new Date(a)) / 86400000);
const CAMPO = { fabricacion: 'fecha_fabricacion', montaje: 'fecha_montaje' };
const VERBO = { fabricacion: 'Fabricada', montaje: 'Montada' };
const ICONO = { fabricacion: Hammer, montaje: Truck, otro: ListChecks };

/** Tareas escritas a mano (de la fase o de una subfase) y campo para añadir */
function Tareas({ tareas, editar, onMarcar, onQuitar, onAñadir, placeholder }) {
  const [nueva, setNueva] = useState('');
  const enviar = (ev) => { ev.preventDefault(); const t = nueva.split('\n').map((x) => x.trim()).filter(Boolean); if (t.length) { onAñadir(t); setNueva(''); } };
  return (
    <>
      {tareas.length > 0 && (
        <div className="checklist">
          {tareas.map((t) => (
            <div key={t.id} className={`check-item ${t.hecha ? 'hecha' : ''}`}>
              <button type="button" className="check-btn" onClick={() => editar && onMarcar(t)} disabled={!editar} aria-label={t.hecha ? `Desmarcar ${t.texto}` : `Marcar ${t.texto}`}>
                {t.hecha ? <CheckCircle2 size={26} /> : <Circle size={26} />}
              </button>
              <div className="grow">
                <div className="check-texto">{t.texto}</div>
                {t.pendiente && <div className="tarea-pendiente">Guardada en el móvil · se enviará al volver la conexión</div>}
                {t.hecha && t.hecha_en && <div className="xs muted">{f.fechaHora(t.hecha_en)}{t.hecha_por_nombre ? ` · ${t.hecha_por_nombre}` : ''}</div>}
              </div>
              {editar && <button type="button" className="btn ghost icon" onClick={() => onQuitar(t)} aria-label={`Quitar ${t.texto}`}><Trash2 size={17} className="muted" /></button>}
            </div>
          ))}
        </div>
      )}
      {editar && (
        <form className="check-nueva" onSubmit={enviar}>
          <Plus size={20} className="muted" />
          <input className="grow" value={nueva} onChange={(ev) => setNueva(ev.target.value)} placeholder={placeholder || 'Añadir tarea…'} aria-label="Nueva tarea" enterKeyHint="done" />
          {nueva.trim() && <button className="btn sm primary">Añadir</button>}
        </form>
      )}
    </>
  );
}

/** Checklist automático: cada pieza de la fase con su casilla (fabricada / montada) */
function ChecklistPiezas({ piezas, tipo, editar, onMarcar }) {
  const campo = CAMPO[tipo];
  if (!piezas.length) return <div className="small muted check-vacio">Sin piezas asignadas a esta fase. Asígnalas en el despiece («Piezas de esta fase», abajo).</div>;
  return (
    <div className="checklist">
      {piezas.map((p) => {
        const hecha = !!p[campo];
        return (
          <div key={p.id} className={`check-item ${hecha ? 'hecha' : ''} ${p.padre_id ? 'check-hija' : ''}`}>
            <button type="button" className="check-btn" disabled={!editar} onClick={() => onMarcar(p, campo, !hecha)} aria-label={`${hecha ? 'Desmarcar' : 'Marcar'} ${p.marca} como ${VERBO[tipo].toLowerCase()}`}>
              {hecha ? <CheckCircle2 size={26} /> : <Circle size={26} />}
            </button>
            <IconoPieza familia={p.familia || 'propia'} size={30} />
            <div className="grow" style={{ minWidth: 0 }}>
              <div className="check-texto"><b className="marca">{p.marca}</b> · {p.nombre || 'Pieza'}</div>
              <div className="xs muted">{p.cantidad} ud{p.ml_unitario ? ` × ${f.num(p.ml_unitario, 2)} m` : ''}{p.m2_unitario ? ` × ${f.num(p.m2_unitario, 2)} m²` : ''}{hecha ? ` · ${VERBO[tipo].toLowerCase()} el ${f.fecha(p[campo])}` : ''}</div>
            </div>
          </div>
        );
      })}
    </div>
  );
}

/** Una fase del proyecto: subfases con fechas, checklist (piezas + tareas) y confirmación */
export default function Fase() {
  const { id, faseId } = useParams();
  const { can, toast, toastError } = useApp();
  const { data: e, error, loading, reload, setData } = useData(`/etapas/${faseId}`);
  const [busy, setBusy] = useState(false);
  if (loading && !e) return <Loading />;
  if (error) return <ErrorBox error={error} retry={reload} />;
  const editar = can('obras.editar', 'fases.editar');
  const editarPiezas = can('piezas.editar');
  const estado = estadoEtapa(e);
  const hoy = f.hoyISO();
  const pct = e.completada ? 100 : e.tareas_total ? (e.tareas_hechas / e.tareas_total) * 100 : 0;
  const piezasPrincipales = e.piezas;

  const marcar = async (t) => {
    setData({ ...e, tareas: e.tareas.map((x) => (x.id === t.id ? { ...x, hecha: !x.hecha } : x)) });
    try { await put(`/etapas/tareas/${t.id}`, { hecha: !t.hecha }); reload(); } catch (er) { toastError(er); reload(); }
  };
  const añadir = async (textos, subfase_id) => { try { await post(`/etapas/${e.id}/tareas`, { textos, subfase_id }); reload(); } catch (er) { toastError(er); } };
  const quitar = async (t) => { try { await del(`/etapas/tareas/${t.id}`); reload(); } catch (er) { toastError(er); } };
  const marcarPieza = async (p, campo, si) => {
    setData({ ...e, piezas: e.piezas.map((x) => (x.id === p.id ? { ...x, [campo]: si ? hoy : null } : x)) });
    try { await put(`/piezas/${p.id}`, { [campo]: si ? hoy : null }); reload(); } catch (er) { toastError(er); reload(); }
  };
  const completarSub = async (s, si) => {
    try { await put(`/etapas/subfases/${s.id}/completar`, { completada: si }); toast(si ? `«${s.nombre}» terminada.` : `«${s.nombre}» reabierta.`); reload(); } catch (er) { toastError(er); }
  };
  const completar = async (si) => {
    const pendientes = e.tareas_total - e.tareas_hechas;
    if (si && pendientes && !await confirmar(`Quedan ${pendientes} casilla(s) sin marcar en el checklist. ¿Confirmar igualmente que la fase está terminada?`)) return;
    setBusy(true);
    try { await put(`/etapas/${e.id}/completar`, { completada: si }); toast(si ? `«${e.nombre}» confirmada como terminada.` : `«${e.nombre}» reabierta.`); reload(); }
    catch (er) { toastError(er); } finally { setBusy(false); }
  };

  let plazo = '';
  if (e.completada) plazo = `Terminada el ${f.fecha(e.completada_en)}${e.completada_por_nombre ? ` · ${e.completada_por_nombre}` : ''}`;
  else if (estado === 'retrasado') plazo = `Debía terminar el ${f.fecha(e.fecha_fin)} · ${f.plural(dias(e.fecha_fin, hoy), 'día')} de retraso`;
  else if (e.fecha_inicio && hoy < e.fecha_inicio) plazo = `Empieza en ${f.plural(dias(hoy, e.fecha_inicio), 'día')}`;
  else if (e.fecha_fin) plazo = `Quedan ${f.plural(dias(hoy, e.fecha_fin), 'día')}`;
  const generales = e.tareas.filter((t) => !t.subfase_id);

  return (
    <>
      <Link to={`/obras/${id}`} className="volver"><ChevronLeft size={20} />{e.obra_nombre}</Link>
      <Cabecera icono={<Ring value={pct} size={56} tone={estado === 'retrasado' ? 'bad' : estado === 'terminado' ? 'ok' : undefined} />} titulo={e.nombre}
        sub={<>Fase {e.orden} · {f.fecha(e.fecha_inicio)} → {f.fecha(e.fecha_fin)}{plazo && <><br />{plazo}</>}</>}
        estado={<><Status estado={estado} small />{e.tareas_total > 0 && <span className="badge">{e.tareas_hechas}/{e.tareas_total} hecho</span>}</>} />

      {estado === 'retrasado' && <div className="banner bad"><AlertTriangle size={20} />La fecha de fin ha pasado y la fase no está confirmada como terminada.</div>}

      {e.subfases.length > 0 ? e.subfases.map((s) => {
        const I = ICONO[s.tipo] || ListChecks;
        const est = s.completada || e.completada ? 'terminado' : s.fecha_fin && s.fecha_fin < hoy ? 'retrasado' : s.fecha_inicio && s.fecha_inicio <= hoy ? 'en_curso' : 'pendiente';
        return (
          <div key={s.id} className="card mb subfase-card">
            <div className="card-head">
              <div className="row" style={{ gap: 12, alignItems: 'flex-start' }}>
                <span className={`subfase-icono ${s.tipo}`}><I size={19} /></span>
                <div><h2>{s.nombre}</h2><p>{s.fecha_inicio || s.fecha_fin ? `${f.fecha(s.fecha_inicio)} → ${f.fecha(s.fecha_fin)}` : 'Sin fechas'} · {s.tareas_hechas}/{s.tareas_total} hecho</p></div>
              </div>
              <Status estado={est} small />
            </div>
            {CAMPO[s.tipo] && <ChecklistPiezas piezas={piezasPrincipales} tipo={s.tipo} editar={editarPiezas && !e.completada} onMarcar={marcarPieza} />}
            <Tareas tareas={e.tareas.filter((t) => t.subfase_id === s.id)} editar={editar} onMarcar={marcar} onQuitar={quitar} onAñadir={(t) => añadir(t, s.id)}
              placeholder={`Añadir tarea a ${s.nombre.toLowerCase()}…`} />
            {editar && !e.completada && (
              <div className="subfase-pie">
                {s.completada
                  ? <button className="btn sm" onClick={() => completarSub(s, false)}><RotateCcw size={16} />Reabrir {s.nombre.toLowerCase()}</button>
                  : <button className="btn sm" onClick={() => completarSub(s, true)}><CheckCircle2 size={16} />{s.nombre} terminada</button>}
              </div>
            )}
          </div>
        );
      }) : (
        <div className="card mb">
          <div className="card-head"><div><h2>Checklist de piezas</h2><p>Fabricación y montaje de las piezas de esta fase</p></div></div>
          <div className="duo-check">
            <div><div className="seccion-mini"><Hammer size={15} />Fabricación</div><ChecklistPiezas piezas={piezasPrincipales} tipo="fabricacion" editar={editarPiezas && !e.completada} onMarcar={marcarPieza} /></div>
            <div><div className="seccion-mini"><Truck size={15} />Montaje</div><ChecklistPiezas piezas={piezasPrincipales} tipo="montaje" editar={editarPiezas && !e.completada} onMarcar={marcarPieza} /></div>
          </div>
          <div className="xs muted mt-s">Puedes dividir esta fase en subfases (fabricación, montaje…) con sus fechas desde «Editar» en el proyecto.</div>
        </div>
      )}

      <div className="card mb">
        <div className="card-head"><div><h2>Otras tareas</h2><p>{generales.length ? `${generales.filter((t) => t.hecha).length} de ${generales.length} hechas` : 'Tareas generales de la fase'}</p></div></div>
        <Tareas tareas={generales} editar={editar} onMarcar={marcar} onQuitar={quitar} onAñadir={(t) => añadir(t, null)} />
      </div>

      <div className="mb"><PiezasProyecto obraId={e.obra_id} etapaId={e.id} etapas={e.hermanas || []} onCambio={reload} /></div>

      {editar && (e.completada ? (
        <button className="btn xl" disabled={busy} onClick={() => completar(false)}><RotateCcw size={20} />Reabrir fase</button>
      ) : (
        <button className="btn xl ok" disabled={busy} onClick={() => completar(true)}><CheckCircle2 size={22} />Confirmar fase terminada</button>
      ))}

      {e.hermanas?.length > 1 && (
        <div className="fases-nav mt">
          {e.hermanas.map((h) => <Link key={h.id} to={`/obras/${id}/fases/${h.id}`} className={`chip ${h.id === e.id ? 'on' : ''}`}>{h.orden}. {h.nombre}</Link>)}
        </div>
      )}
    </>
  );
}
