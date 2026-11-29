import { useState } from 'react';
import { confirmar } from '../lib/dialogo.jsx';
import { useNavigate } from 'react-router-dom';
import { MoreHorizontal, Copy, LayoutTemplate, ListPlus, Trash2 } from './ic.jsx';
import { useApp, useData } from '../lib/app.jsx';
import { post, put, del } from '../lib/api.js';
import { ActionSheet, Sheet, Field, Selector, confirmarSalida } from './ui.jsx';
import { urlCliente } from '../lib/obra.js';
import * as f from '../lib/format.js';

/** Duplicar la obra */
function Duplicar({ obra, onClose }) {
  const { toast, toastError } = useApp();
  const nav = useNavigate();
  const [nombre, setNombre] = useState(`${obra.nombre} (copia)`);
  const [fechas, setFechas] = useState('mismas');
  const [inicio, setInicio] = useState(f.hoyISO());
  const [busy, setBusy] = useState(false);
  const ir = async () => {
    setBusy(true);
    try {
      const n = await post(`/obras/${obra.id}/duplicar`, { nombre, inicio: fechas === 'nuevas' ? inicio : undefined });
      toast(`Proyecto duplicado: ${n.codigo}.`); onClose(); nav(`/obras/${n.id}`);
    } catch (e) { toastError(e); } finally { setBusy(false); }
  };
  return (
    <Sheet title="Duplicar proyecto" onClose={onClose}
      footer={<><button className="btn" onClick={onClose}>Cancelar</button><button className="btn primary" disabled={busy || !nombre.trim()} onClick={ir}><Copy size={17} />Duplicar</button></>}>
      <div className="form-grid">
        <Field label="Nombre del nuevo proyecto" full><input className="input" value={nombre} onChange={(e) => setNombre(e.target.value)} autoFocus /></Field>
        <Field label="Fechas" full>
          <Selector titulo="Fechas" value={fechas} onChange={setFechas} options={[
            { value: 'mismas', label: 'Las mismas fechas', sub: obra.fecha_inicio ? `Empieza el ${f.fecha(obra.fecha_inicio)}` : '' },
            { value: 'nuevas', label: 'Empezar otro día', sub: 'Se mueven todas las fases manteniendo su duración' }]} />
        </Field>
        {fechas === 'nuevas' && <Field label="Día de inicio"><input type="date" className="input" value={inicio} onChange={(e) => setInicio(e.target.value)} /></Field>}
        <div className="full small muted">Se copian los datos, la ubicación, las fases y subfases, el checklist (sin marcar), el despiece (con las piezas que llevan dentro, sin estados) y el equipo. No se copian planos ni documentos.</div>
      </div>
    </Sheet>
  );
}

/** Guardar la obra como plantilla (nueva o sustituyendo una existente) */
function GuardarPlantilla({ obra, onClose }) {
  const { toast, toastError } = useApp();
  const { data: plantillas } = useData('/plantillas');
  const [destino, setDestino] = useState('');
  const [nombre, setNombre] = useState(obra.nombre);
  const cambios = !!destino || nombre !== obra.nombre;
  const guardar = async () => {
    try {
      if (destino) { await put(`/plantillas/${destino}`, { obra_id: obra.id }); toast('Plantilla actualizada con este proyecto.'); }
      else { const p = await post('/plantillas', { obra_id: obra.id, nombre }); toast(`Plantilla «${p.nombre}» guardada: ${p.resumen}.`); }
      onClose();
    } catch (e) { toastError(e); }
  };
  return (
    <Sheet title="Guardar como plantilla" onClose={onClose} cambios={cambios}
      footer={<><button className="btn" onClick={() => confirmarSalida(cambios).then((ok) => ok && onClose())}>Cancelar</button><button className="btn primary" disabled={!destino && !nombre.trim()} onClick={guardar}><LayoutTemplate size={17} />Guardar plantilla</button></>}>
      <div className="form-grid">
        <div className="full small muted">La plantilla guarda las fases y subfases (con su duración), el checklist y el despiece de piezas. Sirve para crear próximas obras más rápido y modificarlas después.</div>
        {plantillas?.length > 0 && (
          <Field label="Guardar en" full>
            <Selector titulo="Guardar en" value={destino} onChange={setDestino} options={[{ value: '', label: 'Plantilla nueva' }, ...plantillas.map((p) => ({ value: String(p.id), label: `Sustituir «${p.nombre}»`, sub: p.resumen }))]} />
          </Field>
        )}
        {!destino && <Field label="Nombre de la plantilla" full><input className="input" value={nombre} onChange={(e) => setNombre(e.target.value)} placeholder="Ej.: Nave industrial tipo" autoFocus /></Field>}
      </div>
    </Sheet>
  );
}

/** Añadir a esta obra las fases y piezas de una plantilla */
export function AplicarPlantilla({ obra, onClose, onHecho }) {
  const { toast, toastError } = useApp();
  const { data: plantillas } = useData('/plantillas');
  const [pl, setPl] = useState('');
  const [inicio, setInicio] = useState(obra.fecha_entrega || obra.fecha_inicio || f.hoyISO());
  const aplicar = async () => {
    try { const r = await post(`/plantillas/${pl}/aplicar`, { obra_id: obra.id, inicio }); toast(r.mensaje); onClose(); onHecho?.(); } catch (e) { toastError(e); }
  };
  return (
    <Sheet title="Añadir desde plantilla" onClose={onClose}
      footer={<><button className="btn" onClick={onClose}>Cancelar</button><button className="btn primary" disabled={!pl} onClick={aplicar}><ListPlus size={17} />Añadir al proyecto</button></>}>
      {plantillas && !plantillas.length ? <div className="small muted">Todavía no tienes plantillas. Abre un proyecto completo y usa «Guardar como plantilla».</div> : (
        <div className="form-grid">
          <Field label="Plantilla" full>
            <Selector titulo="Plantilla" value={pl} onChange={setPl} placeholder="Elegir plantilla…" options={(plantillas || []).map((p) => ({ value: String(p.id), label: p.nombre, sub: p.resumen }))} />
          </Field>
          <Field label="Las fases empiezan el"><input type="date" className="input" value={inicio} onChange={(e) => setInicio(e.target.value)} /></Field>
          <div className="full small muted">Se añaden detrás de las fases que ya tiene el proyecto. Si alguna marca de pieza ya existe, se renombra (p. ej. V-01-2). Después puedes cambiar lo que quieras.</div>
        </div>
      )}
    </Sheet>
  );
}

/** Botón «⋯» de la ficha de obra con duplicar, plantillas y eliminar */
export default function AccionesObra({ obra, onCambio }) {
  const { can, toast, toastError } = useApp();
  const nav = useNavigate();
  const [menu, setMenu] = useState(false);
  const [hoja, setHoja] = useState(null);
  if (!can('obras.editar')) return null;
  const eliminar = async () => {
    if (!await confirmar(`¿Eliminar el proyecto «${obra.nombre}»?\n\nSe borrarán también sus fases, checklist, despiece, equipo, planos y documentos. No se puede deshacer.`)) return;
    try { await del(`/obras/${obra.id}`); toast('Proyecto eliminado.'); nav(urlCliente(obra.cliente)); } catch (e) { toastError(e); }
  };
  return (
    <>
      <button type="button" className="btn-mas secundario" onClick={() => setMenu(true)} aria-label="Más acciones" title="Más acciones"><MoreHorizontal size={19} /><span className="txt">Más</span></button>
      {menu && (
        <ActionSheet onClose={() => setMenu(false)} titulo={obra.nombre} opciones={[
          { value: 'dup', label: 'Duplicar proyecto', sub: 'Copia con fases, despiece y equipo', icon: Copy, onClick: () => setHoja('dup') },
          { value: 'pl', label: 'Guardar como plantilla', sub: 'Para crear próximas obras más rápido', icon: LayoutTemplate, onClick: () => setHoja('pl') },
          { value: 'ap', label: 'Añadir desde plantilla', sub: 'Fases y piezas de una plantilla', icon: ListPlus, onClick: () => setHoja('ap') },
          { value: 'del', label: 'Eliminar proyecto', icon: Trash2, danger: true, onClick: eliminar },
        ]} />
      )}
      {hoja === 'dup' && <Duplicar obra={obra} onClose={() => setHoja(null)} />}
      {hoja === 'pl' && <GuardarPlantilla obra={obra} onClose={() => setHoja(null)} />}
      {hoja === 'ap' && <AplicarPlantilla obra={obra} onClose={() => setHoja(null)} onHecho={onCambio} />}
    </>
  );
}
