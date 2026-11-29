import { useMemo, useState } from 'react';
import { confirmar } from '../lib/dialogo.jsx';
import { Plus, Trash2, X, LayoutTemplate } from './ic.jsx';
import { useApp, useData } from '../lib/app.jsx';
import { post, put, del } from '../lib/api.js';
import { Sheet, Field, Selector, confirmarSalida } from './ui.jsx';
import * as f from '../lib/format.js';
import ClientePicker from './ClientePicker.jsx';
import CiudadPicker from './CiudadPicker.jsx';
import DireccionPicker from './DireccionPicker.jsx';

const TIPOS = [['fabricacion', 'Fabricación'], ['montaje', 'Montaje'], ['otro', 'Otro']];
const subPorDefecto = (ini = '', fin = '') => [
  { nombre: 'Fabricación', tipo: 'fabricacion', fecha_inicio: ini, fecha_fin: fin },
  { nombre: 'Montaje en obra', tipo: 'montaje', fecha_inicio: '', fecha_fin: '' },
];
const nuevaFase = (i, ini = '') => ({ nombre: `Fase ${i}`, fecha_inicio: ini, fecha_fin: '', subfases: subPorDefecto(ini) });
const desdeObra = (e) => ({
  id: e.id, nombre: e.nombre, fecha_inicio: e.fecha_inicio || '', fecha_fin: e.fecha_fin || '', tareas: e.tareas_total || 0,
  subfases: (e.subfases || []).map((s) => ({ id: s.id, nombre: s.nombre, tipo: s.tipo, fecha_inicio: s.fecha_inicio || '', fecha_fin: s.fecha_fin || '' })),
});
const rango = (subs) => {
  const ini = subs.map((s) => s.fecha_inicio).filter(Boolean).sort()[0];
  const fin = subs.map((s) => s.fecha_fin).filter(Boolean).sort().pop();
  return ini || fin ? `${ini ? f.fecha(ini) : '…'} → ${fin ? f.fecha(fin) : '…'}` : 'Sin fechas';
};

/** Alta y edición de proyecto: nombre y cliente, ubicación, fases con subfases y fechas, o desde una plantilla. */
export default function ObraForm({ obra, cliente = '', plantillaInicial = '', onClose, onSaved, onEliminado }) {
  const { toast, toastError, can } = useApp();
  const [d, setD] = useState(() => obra
    ? { ...obra }
    : { codigo: '', nombre: '', cliente, ciudad: '', provincia: '', direccion: '', codigo_postal: '', lat: null, lng: null, estado: 'en_curso', observaciones: '' });
  const [fases, setFases] = useState(() => (obra?.etapas?.length ? obra.etapas.map(desdeObra) : [nuevaFase(1, f.hoyISO())]));
  const [plantilla, setPlantilla] = useState(plantillaInicial);
  const [inicioPlantilla, setInicioPlantilla] = useState(f.hoyISO());
  const { data: plantillas } = useData(obra ? null : '/plantillas');
  const [busy, setBusy] = useState(false);
  const inicial = useMemo(() => JSON.stringify({ d, fases }), []);
  const cambios = JSON.stringify({ d, fases }) !== inicial || !!plantilla;
  const s = (k) => (e) => setD({ ...d, [k]: e.target.value });
  const setFase = (i, cambio) => setFases(fases.map((x, j) => (j === i ? { ...x, ...cambio } : x)));
  const setSub = (i, k, cambio) => setFase(i, { subfases: fases[i].subfases.map((y, m) => (m === k ? { ...y, ...cambio } : y)) });

  const salir = () => { confirmarSalida(cambios).then((ok) => { if (ok) onClose(); }); };
  const guardar = async (e) => {
    e?.preventDefault();
    if (!d.nombre.trim() || !d.cliente.trim()) return toastError(new Error('Indica al menos el nombre del proyecto y el cliente.'));
    for (const x of fases) {
      if (!x.subfases.length && x.fecha_inicio && x.fecha_fin && x.fecha_fin < x.fecha_inicio) return toastError(new Error(`En «${x.nombre}» la fecha de fin es anterior a la de inicio.`));
      const mala = x.subfases.find((y) => y.fecha_inicio && y.fecha_fin && y.fecha_fin < y.fecha_inicio);
      if (mala) return toastError(new Error(`En «${x.nombre} · ${mala.nombre}» la fecha de fin es anterior a la de inicio.`));
    }
    setBusy(true);
    try {
      const { solo_texto: _manual, etapas: _e, resumen: _r, ...datos } = d;
      const body = { ...datos };
      if (plantilla) Object.assign(body, { plantilla_id: Number(plantilla), plantilla_inicio: inicioPlantilla || null, etapas: [] });
      else body.etapas = fases.map(({ tareas: _t, ...x }, i) => ({ ...x, nombre: x.nombre.trim() || `Fase ${i + 1}`, subfases: x.subfases.map((y) => ({ ...y, nombre: y.nombre.trim() || 'Subfase' })) }));
      const r = obra ? await put(`/obras/${obra.id}`, body) : await post('/obras', body);
      toast(obra ? 'Proyecto actualizado.' : `Proyecto ${r.codigo} creado${plantilla ? ' desde la plantilla' : ''}.`);
      onSaved?.(r); onClose();
    } catch (er) { toastError(er); } finally { setBusy(false); }
  };
  const eliminar = async () => {
    if (!await confirmar(`¿Eliminar el proyecto «${obra.nombre}»?\n\nSe borrarán también sus fases, checklist, despiece, equipo, planos y documentos. No se puede deshacer.`)) return;
    try { await del(`/obras/${obra.id}`); toast('Proyecto eliminado.'); onClose(); onEliminado?.(); } catch (er) { toastError(er); }
  };

  return (
    <Sheet title={obra ? 'Editar proyecto' : 'Nuevo proyecto'} onClose={onClose} cambios={cambios}
      footer={<><button className="btn" onClick={salir}>Cancelar</button><button className="btn primary" disabled={busy} onClick={guardar}>{obra ? 'Guardar' : 'Crear proyecto'}</button></>}>
      <form className="form-grid" onSubmit={guardar}>
        <div className="form-seccion full" style={{ marginTop: 0 }}>Proyecto</div>
        <Field label="Nombre del proyecto" full><input className="input" value={d.nombre} onChange={s('nombre')} placeholder="Ej.: Nave industrial Plaza" autoFocus={!obra} /></Field>
        <Field label="Cliente" full><ClientePicker value={d.cliente} onChange={(c) => setD({ ...d, cliente: c })} /></Field>

        <div className="form-seccion full">Ubicación de la obra</div>
        <Field label="Dirección" full hint="Al elegirla se rellenan la ciudad, el código postal y la ubicación para Google Maps.">
          <DireccionPicker value={d} onChange={(v) => setD({ ...d, ...v })} />
        </Field>
        <Field label="Ciudad" full><CiudadPicker value={{ ciudad: d.ciudad, provincia: d.provincia }}
          onChange={(c) => setD({ ...d, ...c, ...(c.ciudad !== d.ciudad ? { lat: null, lng: null, codigo_postal: '' } : {}) })} /></Field>

        <div className="form-seccion full">Fases y fechas</div>
        {!obra && plantillas?.length > 0 && (
          <Field label="Empezar desde una plantilla (opcional)" full>
            <Selector titulo="Plantilla" value={plantilla} onChange={setPlantilla} placeholder="Sin plantilla: crear las fases a mano"
              options={[{ value: '', label: 'Sin plantilla', sub: 'Crear las fases a mano' }, ...plantillas.map((p) => ({ value: String(p.id), label: p.nombre, sub: p.resumen }))]} />
          </Field>
        )}
        {plantilla ? (
          <div className="full plantilla-elegida">
            <LayoutTemplate size={20} />
            <div className="grow">
              <b>Se copiarán las fases, subfases, checklist y despiece de la plantilla.</b>
              <div className="small muted">Las fechas se colocan a partir del día de inicio, manteniendo la duración de cada fase. Luego puedes cambiar lo que quieras.</div>
              <label className="fecha-plantilla"><span>Día de inicio</span><input type="date" className="input" value={inicioPlantilla} onChange={(e) => setInicioPlantilla(e.target.value)} /></label>
            </div>
          </div>
        ) : (
          <div className="full fases-editor">
            {fases.map((x, i) => (
              <div key={i} className="fase-item">
                <div className="row" style={{ gap: 8 }}>
                  <span className="fase-num">{i + 1}</span>
                  <input className="input fase-nombre" value={x.nombre} onChange={(e) => setFase(i, { nombre: e.target.value })} placeholder={`Fase ${i + 1}`} aria-label={`Nombre de la fase ${i + 1}`} />
                  {fases.length > 1 && <button type="button" className="btn ghost icon danger" onClick={async () => { if (x.id && !await confirmar(`¿Quitar «${x.nombre}»? Se borrarán sus subfases y su checklist.`)) return; setFases(fases.filter((_, j) => j !== i)); }} aria-label={`Quitar ${x.nombre}`}><Trash2 size={18} /></button>}
                </div>
                {x.subfases.length ? (
                  <>
                    <div className="subfases-lista">
                      {x.subfases.map((y, k) => (
                        <div key={k} className="subfase-item">
                          <div className="row" style={{ gap: 6 }}>
                            <input className="input subfase-nombre" value={y.nombre} onChange={(e) => setSub(i, k, { nombre: e.target.value })} aria-label="Nombre de la subfase" />
                            <button type="button" className="btn ghost icon" onClick={() => setFase(i, { subfases: x.subfases.filter((_, m) => m !== k) })} aria-label={`Quitar ${y.nombre}`}><X size={17} /></button>
                          </div>
                          <div className="fase-fechas">
                            <label><span>Inicio</span><input type="date" className="input" value={y.fecha_inicio} onChange={(e) => setSub(i, k, { fecha_inicio: e.target.value })} /></label>
                            <label><span>Fin</span><input type="date" className="input" value={y.fecha_fin} min={y.fecha_inicio || undefined} onChange={(e) => setSub(i, k, { fecha_fin: e.target.value })} /></label>
                          </div>
                          <div className="subfase-tipo"><span>Checklist automático:</span>
                            <Selector titulo="Checklist automático de la subfase" value={y.tipo} onChange={(v) => setSub(i, k, { tipo: v })} options={TIPOS.map(([v, l]) => ({ value: v, label: v === 'fabricacion' ? 'Piezas fabricadas' : v === 'montaje' ? 'Piezas montadas' : 'Ninguno (solo tareas)', sub: v === 'fabricacion' ? 'Una casilla «Fabricada» por cada pieza de la fase' : v === 'montaje' ? 'Una casilla «Montada» por cada pieza de la fase' : 'Solo las tareas que escribas a mano' }))} />
                          </div>
                        </div>
                      ))}
                    </div>
                    <div className="xs muted">Fase completa: {rango(x.subfases)}</div>
                  </>
                ) : (
                  <div className="fase-fechas">
                    <label><span>Inicio</span><input type="date" className="input" value={x.fecha_inicio} onChange={(e) => setFase(i, { fecha_inicio: e.target.value })} /></label>
                    <label><span>Fin</span><input type="date" className="input" value={x.fecha_fin} min={x.fecha_inicio || undefined} onChange={(e) => setFase(i, { fecha_fin: e.target.value })} /></label>
                  </div>
                )}
                <div className="row wrap" style={{ gap: 6 }}>
                  <button type="button" className="btn sm" onClick={() => setFase(i, { subfases: [...x.subfases, { nombre: x.subfases.length ? 'Nueva subfase' : 'Fabricación', tipo: x.subfases.length ? 'otro' : 'fabricacion', fecha_inicio: x.subfases.length ? (x.subfases[x.subfases.length - 1].fecha_fin || '') : x.fecha_inicio, fecha_fin: x.subfases.length ? '' : x.fecha_fin }] })}><Plus size={16} />Subfase</button>
                  {!x.subfases.length && <button type="button" className="btn sm" onClick={() => setFase(i, { subfases: subPorDefecto(x.fecha_inicio, x.fecha_fin) })}>Fabricación + montaje</button>}
                </div>
              </div>
            ))}
            <button type="button" className="btn añadir-fase" onClick={() => { const u = fases[fases.length - 1]; const fin = u ? (u.subfases.map((y) => y.fecha_fin).filter(Boolean).sort().pop() || u.fecha_fin) : ''; setFases([...fases, nuevaFase(fases.length + 1, fin || '')]); }}><Plus size={18} />Añadir fase</button>
          </div>
        )}

        {obra && <>
          <div className="form-seccion full">Otros</div>
          <Field label="Estado"><Selector titulo="Estado del proyecto" value={d.estado} onChange={(v) => setD({ ...d, estado: v })} options={Object.entries(f.ESTADOS_OBRA).map(([k, v]) => [k, v.label])} /></Field>
          <Field label="Código"><input className="input mono" value={d.codigo} onChange={s('codigo')} /></Field>
        </>}
        <Field label="Notas" full><textarea className="input" value={d.observaciones || ''} onChange={s('observaciones')} /></Field>
        {obra && can('obras.editar') && (
          <div className="full zona-peligro">
            <button type="button" className="btn danger" onClick={eliminar}><Trash2 size={17} />Eliminar proyecto</button>
          </div>
        )}
      </form>
    </Sheet>
  );
}
