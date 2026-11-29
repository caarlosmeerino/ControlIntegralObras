import { useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { ChevronLeft, ChevronRight, Pencil, MapPin, Navigation, CalendarDays, CheckCircle2 } from '../components/ic.jsx';
import { useApp, useData } from '../lib/app.jsx';
import { Loading, ErrorBox, Tabs, Status, Bar, BotonMas, Cabecera, IconoIniciales } from '../components/ui.jsx';
import PiezasProyecto from '../components/PiezasProyecto.jsx';
import EquipoObra from '../components/EquipoObra.jsx';
import { ArchivosObra } from '../components/Archivos.jsx';
import ObraForm from '../components/ObraForm.jsx';
import { DireccionPulsable } from '../components/Mapa.jsx';
import AccionesObra from '../components/AccionesObra.jsx';
import { useNavigate } from 'react-router-dom';
import { urlCliente, estadoEtapa, obraRetrasada, colorCliente } from '../lib/obra.js';
import * as f from '../lib/format.js';

/** Fases creadas en el proyecto: cada una abre su checklist */
function Fases({ obra, onEditar }) {
  const etapas = obra.etapas || [];
  const hechas = etapas.filter((e) => e.completada).length;
  return (
    <div className="card">
      <div className="card-head">
        <div><h2>Fases</h2><p>{etapas.length ? `${hechas} de ${etapas.length} terminadas` : 'Sin fases'}</p></div>
        {onEditar && <button className="btn sm" onClick={onEditar}><Pencil size={15} />Editar fases</button>}
      </div>
      {!etapas.length ? <div className="muted small">Pulsa «Editar fases» para crearlas.</div> : (
        <div className="lista lista-plana">
          {etapas.map((e) => {
            const est = estadoEtapa(e);
            const pct = e.tareas_total ? (e.tareas_hechas / e.tareas_total) * 100 : e.completada ? 100 : 0;
            return (
              <Link key={e.id} to={`/obras/${obra.id}/fases/${e.id}`} className="lista-fila fase-fila">
                <span className={`fase-num ${f.ESTADOS[est].tone}`}>{e.completada ? <CheckCircle2 size={16} /> : e.orden}</span>
                <div className="grow" style={{ minWidth: 0 }}>
                  <div className="lista-titulo">{e.nombre}</div>
                  <div className="lista-sub"><CalendarDays size={13} style={{ verticalAlign: -2 }} /> {f.fecha(e.fecha_inicio)} → {f.fecha(e.fecha_fin)}{e.tareas_total ? ` · checklist ${e.tareas_hechas}/${e.tareas_total}` : ''}</div>
                  <div className="row" style={{ gap: 10, marginTop: 8 }}>
                    <Status estado={est} small />
                    {e.tareas_total > 0 && <div className="grow"><Bar value={pct} tone={est === 'retrasado' ? 'bad' : pct >= 100 ? 'ok' : ''} /></div>}
                  </div>
                </div>
                <ChevronRight size={18} className="muted" />
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default function ObraDetalle() {
  const { id } = useParams();
  const { can } = useApp();
  const [tab, setTab] = useState('resumen');
  const [edit, setEdit] = useState(false);
  const nav = useNavigate();
  const { data: o, error, loading, reload } = useData(`/obras/${id}`);
  if (loading && !o) return <Loading />;
  if (error) return <ErrorBox error={error} retry={reload} />;
  const hayUbicacion = o.direccion || o.ciudad;
  const retrasada = obraRetrasada(o);
  return (
    <>
      <Link to={urlCliente(o.cliente)} className="volver"><ChevronLeft size={20} />{o.cliente || 'Sin cliente'}</Link>
      <Cabecera icono={<IconoIniciales texto={o.nombre} color={colorCliente(o.nombre)} />} titulo={o.nombre}
        sub={<>{[o.codigo, o.ciudad].filter(Boolean).join(' · ')}{o.fecha_inicio && <><br />{f.fecha(o.fecha_inicio)} → {f.fecha(o.fecha_entrega)}</>}</>}
        estado={retrasada ? <Status estado="retrasado" small /> : <Status estado={o.estado} map={f.ESTADOS_OBRA} small />}
        acciones={<>
          {hayUbicacion && <DireccionPulsable obra={o} titulo={o.nombre} className="btn-mas secundario" ariaLabel="Cómo llegar y ver en el mapa"><Navigation size={18} /><span className="txt">Cómo llegar</span></DireccionPulsable>}
          <AccionesObra obra={o} onCambio={reload} />
          {can('obras.editar') && <BotonMas texto="Editar" icon={Pencil} onClick={() => setEdit(true)} />}
        </>} />

      <Tabs ancho value={tab} onChange={setTab} tabs={[
        { id: 'resumen', label: 'Resumen' }, { id: 'piezas', label: 'Piezas' }, { id: 'equipo', label: 'Equipo' }, { id: 'planos', label: 'Planos' }, { id: 'docs', label: 'Documentos' },
      ]} />

      {tab === 'resumen' && (
        <div className="stack">
          <Fases obra={o} onEditar={can('obras.editar') ? () => setEdit(true) : null} />
          <div className="card">
            <h2 className="mb">Datos del proyecto</h2>
            <dl className="kv">
              <dt>Cliente</dt><dd>{o.cliente || '—'}</dd>
              <dt>Dirección</dt>
              <dd>
                {hayUbicacion ? (
                  <DireccionPulsable obra={o} titulo={o.nombre}>
                    <MapPin size={16} /><span>{[o.direccion, [o.codigo_postal, o.ciudad].filter(Boolean).join(' '), o.provincia && o.provincia !== o.ciudad ? o.provincia : ''].filter(Boolean).join(', ')}</span>
                  </DireccionPulsable>
                ) : '—'}
              </dd>
              <dt>Piezas</dt><dd>{f.plural(o.resumen.n_piezas, 'marca')} · <b>{f.kg(o.resumen.kg_unicos)}</b>{o.ml_despiece > 0 ? <> · <b>{f.num(o.ml_despiece, 2)} m</b></> : ''}{o.m2_despiece > 0 ? <> · <b>{f.num(o.m2_despiece, 2)} m²</b></> : ''}</dd>
              {o.observaciones && <><dt>Notas</dt><dd>{o.observaciones}</dd></>}
            </dl>
          </div>
        </div>
      )}
      {tab === 'piezas' && <PiezasProyecto obraId={o.id} etapas={o.etapas || []} />}
      {tab === 'equipo' && <EquipoObra obraId={o.id} />}
      {tab === 'planos' && <ArchivosObra obraId={o.id} solo={['plano']} />}
      {tab === 'docs' && <ArchivosObra obraId={o.id} solo={['documento', 'foto']} />}
      {edit && <ObraForm obra={o} onClose={() => setEdit(false)} onSaved={reload} onEliminado={() => nav(urlCliente(o.cliente))} />}
    </>
  );
}
