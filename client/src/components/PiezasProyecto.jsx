import { useEffect, useState } from 'react';
import { confirmar } from '../lib/dialogo.jsx';
import { Plus, PackagePlus, ChevronLeft, Check, Layers, CornerDownRight } from './ic.jsx';
import { useApp, useData } from '../lib/app.jsx';
import { get, post, put, del, qs } from '../lib/api.js';
import { Loading, Sheet, Field, Stepper, Empty, Selector, confirmarSalida } from './ui.jsx';
import IconoPieza, { FAMILIAS } from './IconoPieza.jsx';
import { ListaFabricadas, PiezaPropiaForm, pesoTxt } from './Registro.jsx';
import * as f from '../lib/format.js';

export const PASOS = [
  { campo: 'material_recibido', label: 'Material', corto: 'Falta material' },
  { campo: 'fecha_fabricacion', label: 'Fabricada', corto: 'Por fabricar' },
  { campo: 'fecha_expedicion', label: 'En obra', corto: 'En taller' },
  { campo: 'fecha_montaje', label: 'Montada', corto: 'Por montar' },
];
/** Estado resumido para la lista */
export function estadoPieza(p) {
  if (p.fecha_montaje) return { txt: 'Montada', tone: 'ok' };
  if (p.fecha_expedicion) return { txt: 'En obra · por montar', tone: 'info' };
  if (p.fecha_fabricacion) return { txt: 'Fabricada', tone: 'info' };
  if (p.material_recibido) return { txt: 'Por fabricar', tone: 'warn' };
  return { txt: 'Falta material', tone: 'idle' };
}

/** Sumatorio por unidad: kg siempre; metros lineales y m² de las piezas que se miden así */
export function totales(lista) {
  const kg = lista.reduce((s, p) => s + Number(p.peso_total_kg ?? p.kg ?? p.peso_unitario_kg * p.cantidad), 0);
  const ml = lista.reduce((s, p) => s + Number(p.ml_unitario || 0) * p.cantidad, 0);
  const m2 = lista.reduce((s, p) => s + Number(p.m2_unitario || 0) * p.cantidad, 0);
  const ud = lista.reduce((s, p) => s + p.cantidad, 0);
  return { kg, ml, m2, ud, n: lista.length };
}
export const TotalesTxt = ({ t }) => (
  <span className="totales">
    <span>{f.plural(t.n, 'marca')} · {f.num(t.ud)} ud</span>
    <b>{f.kg(t.kg)}</b>
    {t.ml > 0 && <b>{f.num(t.ml, 2)} m</b>}
    {t.m2 > 0 && <b>{f.num(t.m2, 2)} m²</b>}
  </span>
);
/** Piezas principales seguidas de las piezas que llevan dentro */
export function ordenar(lista) {
  const ids = new Set(lista.map((p) => p.id));
  const out = [];
  for (const p of lista.filter((x) => !x.padre_id || !ids.has(x.padre_id))) {
    out.push(p);
    for (const h of lista.filter((x) => x.padre_id === p.id)) out.push(h);
  }
  return out;
}

const ELEMENTO = { ipe: 'viga', ipn: 'viga', upn: 'viga', upe: 'viga', hea: 'pilar', heb: 'pilar', hem: 'pilar', correa_c: 'correa', correa_z: 'correa', omega: 'correa', placa: 'placa', l: 'arriostramiento', lu: 'arriostramiento' };
const PREFIJO = { viga: 'V', pilar: 'P', correa: 'C', placa: 'PL', arriostramiento: 'A' };

function siguienteMarca(piezas, familia) {
  const pre = PREFIJO[ELEMENTO[familia]] || 'M';
  const usadas = new Set(piezas.map((p) => p.marca));
  for (let i = 1; i < 999; i++) { const m = `${pre}-${String(i).padStart(2, '0')}`; if (!usadas.has(m)) return m; }
  return `${pre}-${Date.now() % 1000}`;
}

/** Paso 2: cuántas, de qué longitud o superficie, y peso calculado */
function Configurar({ obraId, pieza, item, piezas, etapas = [], etapaInicial, padre, onClose, onVolver, onSaved, onDentro }) {
  const { toast, toastError } = useApp();
  const cat = item; // pieza del registro
  const unidad = cat?.unidad || (pieza?.ml_unitario ? 'm' : pieza?.m2_unitario ? 'm2' : 'ud');
  const pesoBase = cat ? Number(cat.peso) : (unidad === 'm' && pieza.ml_unitario ? pieza.peso_unitario_kg / pieza.ml_unitario : unidad === 'm2' && pieza.m2_unitario ? pieza.peso_unitario_kg / pieza.m2_unitario : pieza.peso_unitario_kg);
  const [marca, setMarca] = useState(pieza?.marca || (padre ? (() => { const u = new Set(piezas.map((x) => x.marca)); let n = 1; while (u.has(`${padre.marca}.${n}`)) n++; return `${padre.marca}.${n}`; })() : siguienteMarca(piezas, cat?.familia)));
  const [cantidad, setCantidad] = useState(pieza?.cantidad || 1);
  const [medida, setMedida] = useState(pieza ? String((unidad === 'm' ? pieza.ml_unitario : unidad === 'm2' ? pieza.m2_unitario : 0) || '').replace('.', ',')
    : (unidad === 'm' && (String(cat?.dimensiones || '').match(/^\s*([\d.,]+)\s*m\b/) || [])[1]) || '');
  const [plano, setPlano] = useState(pieza?.plano || '');
  const [obs, setObs] = useState(pieza?.observaciones || '');
  const [etapa, setEtapa] = useState(pieza ? (pieza.etapa_id || '') : (etapaInicial || ''));
  const [estado, setEstado] = useState(() => Object.fromEntries(PASOS.map((x) => [x.campo, pieza?.[x.campo] || null])));
  const cambiarPaso = (i) => {
    // Marcar un paso marca también los anteriores; desmarcarlo quita los siguientes
    const hoy = f.hoyISO(); const marcado = !!estado[PASOS[i].campo];
    setEstado(Object.fromEntries(PASOS.map((x, j) => [x.campo, marcado ? (j < i ? estado[x.campo] : null) : (j <= i ? estado[x.campo] || hoy : estado[x.campo])])));
  };
  const [busy, setBusy] = useState(false);
  const [perfiles, setPerfiles] = useState([]);
  useEffect(() => { if (cat?.id) get(`/catalogo/${cat.id}/componentes`).then(setPerfiles).catch(() => {}); }, [cat?.id]);
  const foto = JSON.stringify({ marca, cantidad, medida, plano, obs, etapa, estado });
  const [inicial] = useState(foto);
  const cambios = !pieza || foto !== inicial;
  const salir = () => { confirmarSalida(cambios).then((ok) => { if (ok) onClose(); }); };
  const med = f.parseNum(medida) || 0;
  const pesoUd = unidad === 'ud' ? pesoBase : pesoBase * med;
  const guardar = async () => {
    if (unidad !== 'ud' && !med) return toastError(new Error(unidad === 'm' ? 'Indica la longitud de cada pieza en metros.' : 'Indica la superficie de cada pieza en m².'));
    setBusy(true);
    try {
      const body = {
        obra_id: obraId, marca, cantidad, plano, observaciones: obs,
        elemento: pieza?.elemento || ELEMENTO[cat?.familia] || 'otro', perfil: pieza?.perfil || cat?.designacion || '',
        peso_unitario_kg: Math.round(pesoUd * 1000) / 1000, ml_unitario: unidad === 'm' ? med : 0, m2_unitario: unidad === 'm2' ? med : 0,
        catalogo_id: cat?.id || pieza?.catalogo_id || null,
        etapa_id: padre ? padre.etapa_id : (etapa || null),
        padre_id: padre?.id || undefined,
        ...estado,
      };
      if (pieza) await put(`/piezas/${pieza.id}`, body); else await post('/piezas', body);
      toast(pieza ? `${marca} actualizada.` : `${marca} añadida: ${f.kg(pesoUd * cantidad)}.`);
      onSaved(); onClose();
    } catch (e) { toastError(e); } finally { setBusy(false); }
  };
  const borrar = async () => {
    const hijas = piezas.filter((x) => x.padre_id === pieza.id).length;
    if (!await confirmar(`¿Eliminar ${pieza.marca} del proyecto?${hijas ? `\n\nSe eliminarán también las ${hijas} piezas que lleva dentro.` : ''}`)) return;
    try { await del(`/piezas/${pieza.id}`); toast(`${pieza.marca} quitada.`); onSaved(); onClose(); } catch (e) { toastError(e); }
  };
  const nombre = cat?.designacion || pieza?.catalogo_nombre || pieza?.perfil || pieza?.marca;
  const familia = cat?.familia || pieza?.familia || 'propia';
  return (
    <Sheet title={pieza ? `Pieza ${pieza.marca}` : padre ? `Pieza dentro de ${padre.marca}` : 'Añadir al proyecto'} onClose={onClose} cambios={cambios}
      footer={<>{pieza ? <button className="btn danger" onClick={borrar}>Eliminar</button> : <button className="btn" onClick={() => { confirmarSalida(cambios).then((ok) => { if (ok) onVolver(); }); }}><ChevronLeft size={18} />Volver</button>}
        <button className="btn primary" disabled={busy} onClick={guardar}>{pieza ? 'Guardar' : 'Añadir'}</button></>}>
      <div className="stack">
        <div className="row" style={{ gap: 14 }}>
          <IconoPieza familia={familia} size={56} />
          <div className="grow"><div className="strong" style={{ fontSize: '1.15rem' }}>{nombre}</div><div className="muted small">{FAMILIAS[familia] || ''} · {pesoTxt({ peso: pesoBase, unidad })}</div></div>
        </div>
        {perfiles.length > 0 && (
          <div className="perfiles-pieza">
            <div className="seccion-mini"><Layers size={14} />Perfiles que lleva la pieza{cat?.dimensiones ? ` (${cat.dimensiones})` : ''}</div>
            {perfiles.map((c) => <div key={c.id} className="small">{f.num(c.cantidad, Number.isInteger(Number(c.cantidad)) ? 0 : 2)} × {c.designacion}{Number(c.medida) ? ` de ${f.num(c.medida, 2)} ${c.unidad === 'm2' ? 'm²' : 'm'}` : ''}</div>)}
          </div>
        )}
        {padre && <div className="aviso-info"><CornerDownRight size={17} />Va dentro de {padre.marca}{padre.etapa_id ? ', en su misma fase' : ''}.</div>}

        <div className="form-grid">
          <Field label="Marca"><input className="input mono" value={marca} onChange={(e) => setMarca(e.target.value.toUpperCase())} /></Field>
          <Field label="Plano (opcional)"><input className="input" value={plano} onChange={(e) => setPlano(e.target.value)} placeholder="E-101" /></Field>
          {etapas.length > 0 && !padre && !pieza?.padre_id && (
            <Field label="Fase en la que se usa" full>
              <Selector titulo="Fase" value={etapa} onChange={setEtapa}
                options={[{ value: '', label: 'Sin fase asignada' }, ...etapas.map((e) => ({ value: e.id, label: `${e.orden}. ${e.nombre}`, sub: e.fecha_inicio ? `${f.fecha(e.fecha_inicio)} → ${f.fecha(e.fecha_fin)}` : '' }))]} />
            </Field>
          )}
          <Field label="Cantidad" full><Stepper value={cantidad} onChange={setCantidad} min={1} max={9999} /></Field>
          {unidad !== 'ud' && (
            <Field label={unidad === 'm' ? 'Longitud de cada pieza' : 'Superficie de cada pieza'} full>
              <label className="medida"><input className="input" inputMode="decimal" value={medida} onChange={(e) => setMedida(e.target.value)} placeholder={unidad === 'm' ? 'Ej.: 6,5' : 'Ej.: 1,2'} autoFocus={!pieza} /><em>{unidad === 'm' ? 'm' : 'm²'}</em></label>
            </Field>
          )}
          <Field label="Estado de la pieza" full>
            <div className="pasos-pieza">
              {PASOS.map((x, i) => (
                <button key={x.campo} type="button" className={`paso-pieza ${estado[x.campo] ? 'on' : ''}`} onClick={() => cambiarPaso(i)} aria-pressed={!!estado[x.campo]}>
                  <span className="paso-check">{estado[x.campo] ? <Check size={14} strokeWidth={3} /> : i + 1}</span>
                  <span><b>{x.label}</b><small>{estado[x.campo] ? f.fecha(estado[x.campo]) : 'Pendiente'}</small></span>
                </button>
              ))}
            </div>
          </Field>
          <Field label="Observaciones" full><input className="input" value={obs} onChange={(e) => setObs(e.target.value)} /></Field>
        </div>
        <div className="peso-total">
          <div><span>Cada pieza</span><b>{f.kg(pesoUd)}</b></div>
          <div><span>Total ({cantidad} ud)</span><b>{f.kg(pesoUd * cantidad)}</b></div>
        </div>
      </div>
    </Sheet>
  );
}

function FilaPieza({ p, hijas = 0, onClick }) {
  return (
    <button type="button" className={`lista-fila pieza-fila ${p.padre_id ? 'pieza-hija' : ''}`} onClick={onClick}>
      {p.padre_id && <CornerDownRight size={16} className="muted" style={{ flex: 'none' }} />}
      <IconoPieza familia={p.familia || 'propia'} size={p.padre_id ? 32 : undefined} />
      <span className="grow" style={{ minWidth: 0, textAlign: 'left' }}>
        <span className="lista-titulo"><span className="marca">{p.marca}</span> · {p.catalogo_nombre || p.perfil || f.ELEMENTOS[p.elemento]}</span>
        <span className="lista-sub">{p.cantidad} ud{p.ml_unitario ? ` × ${f.num(p.ml_unitario, 2)} m = ${f.num(p.ml_unitario * p.cantidad, 2)} m` : ''}{p.m2_unitario ? ` × ${f.num(p.m2_unitario, 2)} m² = ${f.num(p.m2_unitario * p.cantidad, 2)} m²` : ''}{p.plano ? ` · plano ${p.plano}` : ''}{hijas ? ` · lleva ${f.plural(hijas, 'pieza')}` : ''}</span>
        <span className={`badge ${estadoPieza(p).tone} mt-s`}>{estadoPieza(p).txt}</span>
      </span>
      <b className="num">{p.peso_total_kg < 10 ? `${f.num(p.peso_total_kg, 2)} kg` : f.kg(p.peso_total_kg)}</b>
    </button>
  );
}

/** Piezas del proyecto (pestaña) o de una fase concreta (etapaId) */
export default function PiezasProyecto({ obraId, etapas = [], etapaId = null, onCambio }) {
  const { can } = useApp();
  const { data: todas, loading, reload } = useData(`/piezas${qs({ obra_id: obraId })}`);
  const data = todas && etapaId ? todas.filter((p) => p.etapa_id === Number(etapaId)) : todas;
  const [paso, setPaso] = useState(null); // null | 'buscar' | { item } | { pieza } (+ padre)
  const recargar = () => { reload(); onCambio?.(); };
  const [nueva, setNueva] = useState(false);
  if (loading && !data) return <Loading />;
  const piezas = data || [];
  const T = totales(piezas);
  const nHijas = (p) => piezas.filter((x) => x.padre_id === p.id).length;
  const fila = (p) => <FilaPieza key={p.id} p={p} hijas={nHijas(p)} onClick={() => editar && setPaso({ pieza: p })} />;
  const editar = can('piezas.editar');
  return (
    <div className="stack">
      <div className="card">
        <div className="card-head">
          <div><h2>{etapaId ? 'Piezas de esta fase' : 'Piezas del proyecto'}</h2><p><TotalesTxt t={T} /></p></div>
          {editar && <button className="btn primary" onClick={() => setPaso('buscar')}><Plus size={18} />Añadir pieza</button>}
        </div>
        {!piezas.length ? <Empty title={etapaId ? 'Esta fase aún no tiene piezas' : 'Todavía no hay piezas'}>Añade piezas fabricadas o crea una nueva a partir de perfiles.</Empty> : etapaId || !etapas.length ? (
          <div className="lista lista-plana">
            {ordenar(piezas).map(fila)}
          </div>
        ) : (
          [...etapas.map((e) => ({ id: e.id, titulo: `${e.orden}. ${e.nombre}` })), { id: null, titulo: 'Sin fase asignada' }].map((g) => {
            const del_ = piezas.filter((p) => (p.etapa_id || null) === g.id);
            if (!del_.length) return null;
            return (
              <div key={g.id ?? 'sin'} className="grupo-piezas">
                <div className="grupo-cab"><span>{g.titulo}</span><TotalesTxt t={totales(del_)} /></div>
                <div className="lista lista-plana">
                  {ordenar(del_).map(fila)}
                </div>
              </div>
            );
          })
        )}
      </div>

      {(paso === 'buscar' || paso?.buscar) && (
        <Sheet title="Elegir pieza fabricada" onClose={() => setPaso(null)} wide>
          <button type="button" className="picker-fila crear-pieza" onClick={() => setNueva(true)}>
            <span className="avatar-cliente nuevo"><PackagePlus size={20} /></span>
            <span className="grow"><span className="picker-nombre">Crear una pieza nueva</span><span className="picker-sub">Con los perfiles que lleva; queda guardada para otras obras</span></span>
          </button>
          <ListaFabricadas autoFocus onElegir={(item) => setPaso({ item })} />
        </Sheet>
      )}
      {paso?.item && <Configurar obraId={obraId} item={paso.item} padre={paso.padre} piezas={todas || []} etapas={etapas} etapaInicial={etapaId} onClose={() => setPaso(null)} onVolver={() => setPaso(paso.padre ? { buscar: true, padre: paso.padre } : 'buscar')} onSaved={recargar} />}
      {paso?.pieza && <Configurar obraId={obraId} pieza={paso.pieza} item={paso.pieza.catalogo_id ? { id: paso.pieza.catalogo_id, familia: paso.pieza.familia, designacion: paso.pieza.catalogo_nombre, unidad: paso.pieza.catalogo_unidad, peso: paso.pieza.catalogo_peso } : null}
        piezas={todas || []} etapas={etapas} onClose={() => setPaso(null)} onSaved={recargar} />}
      {nueva && <PiezaPropiaForm onClose={() => setNueva(false)} onSaved={(item) => { if (item) setPaso({ item, padre: paso?.padre }); }} />}
    </div>
  );
}
