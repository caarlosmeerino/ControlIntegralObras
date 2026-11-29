import { useState } from 'react';
import { confirmar } from '../lib/dialogo.jsx';
import { useNavigate } from 'react-router-dom';
import { LayoutTemplate, Plus, Pencil, Trash2 } from '../components/ic.jsx';
import { useApp, useData } from '../lib/app.jsx';
import { put, del } from '../lib/api.js';
import { Loading, ErrorBox, Empty, Cabecera, IconoIniciales, Sheet, Field, confirmarSalida } from '../components/ui.jsx';
import ObraForm from '../components/ObraForm.jsx';
import * as f from '../lib/format.js';

function Renombrar({ p, onClose, onSaved }) {
  const { toast, toastError } = useApp();
  const [nombre, setNombre] = useState(p.nombre);
  const [desc, setDesc] = useState(p.descripcion || '');
  const cambios = nombre !== p.nombre || desc !== (p.descripcion || '');
  const guardar = async () => { try { await put(`/plantillas/${p.id}`, { nombre, descripcion: desc }); toast('Plantilla actualizada.'); onSaved(); onClose(); } catch (e) { toastError(e); } };
  return (
    <Sheet title="Editar plantilla" onClose={onClose} cambios={cambios}
      footer={<><button className="btn" onClick={() => confirmarSalida(cambios).then((ok) => ok && onClose())}>Cancelar</button><button className="btn primary" disabled={!nombre.trim()} onClick={guardar}>Guardar</button></>}>
      <div className="form-grid">
        <Field label="Nombre" full><input className="input" value={nombre} onChange={(e) => setNombre(e.target.value)} autoFocus /></Field>
        <Field label="Descripción" full><textarea className="input" value={desc} onChange={(e) => setDesc(e.target.value)} /></Field>
        <div className="full small muted">Para cambiar las fases o las piezas de la plantilla: crea un proyecto con ella, modifícalo y usa «Más → Guardar como plantilla → Sustituir».</div>
      </div>
    </Sheet>
  );
}

/** Plantillas de obra del usuario */
export default function Plantillas() {
  const { can, toast, toastError } = useApp();
  const nav = useNavigate();
  const { data, error, loading, reload } = useData('/plantillas');
  const [edit, setEdit] = useState(null);
  const [usar, setUsar] = useState(null);
  if (loading && !data) return <Loading />;
  if (error) return <ErrorBox error={error} retry={reload} />;
  const borrar = async (p) => {
    if (!await confirmar(`¿Eliminar la plantilla «${p.nombre}»?\n\nLos proyectos creados con ella no se borran.`)) return;
    try { await del(`/plantillas/${p.id}`); toast('Plantilla eliminada.'); reload(); } catch (e) { toastError(e); }
  };
  return (
    <>
      <Cabecera icono={<IconoIniciales icon={LayoutTemplate} color="" />} titulo="Plantillas de obra" sub={f.plural(data.length, 'plantilla')} />
      {!data.length ? (
        <div className="card"><Empty icon={LayoutTemplate} title="Todavía no hay plantillas">Abre un proyecto completo (fases, subfases, checklist y despiece) y pulsa «Más → Guardar como plantilla». Después podrás crear obras nuevas a partir de ella.</Empty></div>
      ) : (
        <div className="stack">
          {data.map((p) => (
            <div key={p.id} className="card plantilla-card">
              <div className="row" style={{ gap: 12, alignItems: 'flex-start' }}>
                <span className="icono-cab" style={{ width: 44, height: 44 }}><LayoutTemplate size={22} /></span>
                <div className="grow" style={{ minWidth: 0 }}>
                  <h2 style={{ fontSize: '1.05rem' }}>{p.nombre}</h2>
                  <div className="small muted">{p.resumen}</div>
                  {p.descripcion && <div className="small mt-s">{p.descripcion}</div>}
                  {p.fases?.length > 0 && <div className="chips mt-s">{p.fases.slice(0, 8).map((x, i) => <span key={i} className="badge">{i + 1}. {x}</span>)}</div>}
                  <div className="xs muted mt-s">Actualizada el {f.fecha(String(p.actualizado_en).slice(0, 10))}</div>
                </div>
              </div>
              {can('obras.editar') && (
                <div className="row wrap mt" style={{ gap: 8 }}>
                  <button className="btn primary sm" onClick={() => setUsar(p)}><Plus size={16} />Crear proyecto con esta plantilla</button>
                  <button className="btn sm" onClick={() => setEdit(p)}><Pencil size={15} />Editar</button>
                  <button className="btn sm danger" onClick={() => borrar(p)}><Trash2 size={15} />Eliminar</button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
      {edit && <Renombrar p={edit} onClose={() => setEdit(null)} onSaved={reload} />}
      {usar && <ObraForm plantillaInicial={String(usar.id)} onClose={() => setUsar(null)} onSaved={(o) => nav(`/obras/${o.id}`)} />}
    </>
  );
}
