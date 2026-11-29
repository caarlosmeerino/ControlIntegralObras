import { useEffect, useMemo, useRef, useState } from 'react';
import { Plus, ChevronRight, X, Layers } from 'lucide-react';
import { useApp } from '../lib/app.jsx';
import { get, post, put, del, qs } from '../lib/api.js';
import { Sheet, Field, Selector, Empty, BotonMas, Cabecera, confirmarSalida } from './ui.jsx';
import { Lupa } from './iconos.jsx';
import IconoPieza, { FAMILIAS, GRUPOS, UNIDAD } from './IconoPieza.jsx';
import * as f from '../lib/format.js';

export const pesoTxt = (p) => `${f.num(p.peso, p.peso < 10 ? 2 : 1)} ${UNIDAD[p.unidad]}`;

/** Buscador del registro: texto + familia, con iconos de sección */
export function ListaRegistro({ onElegir, accesorio, autoFocus, recargar = 0 }) {
  const [q, setQ] = useState('');
  const [familia, setFamilia] = useState('');
  const [items, setItems] = useState(null);
  const ref = useRef();
  useEffect(() => { if (autoFocus) setTimeout(() => ref.current?.focus(), 320); }, [autoFocus]);
  const [cuentas, setCuentas] = useState([]);
  const portada = !q.trim() && !familia;
  useEffect(() => { get('/catalogo/familias').then(setCuentas).catch(() => {}); }, [recargar]);
  useEffect(() => {
    if (portada) { setItems([]); return undefined; }
    setItems(null);
    const ac = new AbortController();
    const t = setTimeout(() => get(`/catalogo${qs({ q: q.trim(), ...(familia === 'propia' ? { propias: 1 } : { familia }), limite: 400 })}`, { signal: ac.signal }).then(setItems).catch(() => {}), 160);
    return () => { clearTimeout(t); ac.abort(); };
  }, [q, familia, recargar, portada]);
  const ORDEN = GRUPOS.flatMap(([, fs]) => fs);
  const grupos = useMemo(() => {
    const m = new Map();
    for (const p of items || []) { const k = p.personalizada ? 'propia' : p.familia; (m.get(k) || m.set(k, []).get(k)).push(p); }
    const pos = (k) => (k === 'propia' ? -1 : ORDEN.indexOf(k) === -1 ? 999 : ORDEN.indexOf(k));
    return [...m.entries()].sort((a, b) => pos(a[0]) - pos(b[0])).map(([k, ps]) => [k === 'propia' ? 'Mis piezas' : FAMILIAS[k] || k, ps]);
  }, [items]);
  const n = Object.fromEntries(cuentas.map((c) => [c.familia, c.n]));
  return (
    <>
      <div className="picker-buscar" style={{ margin: '0 0 10px' }}>
        <Lupa size={18} />
        <input ref={ref} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar: IPE 300, tubo 100x100, chapa 10…" aria-label="Buscar pieza" type="search" />
      </div>
      <div className="familias">
        <button type="button" className={`chip ${!familia ? 'on' : ''}`} onClick={() => setFamilia('')}>Todas</button>
        {GRUPOS.flatMap(([, fs]) => fs).map((k) => (
          <button key={k} type="button" className={`chip chip-icono ${familia === k ? 'on' : ''}`} onClick={() => setFamilia(familia === k ? '' : k)}>
            <IconoPieza familia={k} size={22} />{FAMILIAS[k]}
          </button>
        ))}
      </div>
      {portada ? (
        <>
          {n.propia > 0 && <button type="button" className="ficha-familia propia" onClick={() => setFamilia('propia')}><IconoPieza familia="propia" size={44} /><b>Mis piezas</b><span>{n.propia}</span></button>}
          {GRUPOS.map(([g, fs]) => (
            <div key={g}>
              <div className="picker-letra">{g}</div>
              <div className="fichas-familia">
                {fs.filter((k) => n[k]).map((k) => (
                  <button key={k} type="button" className="ficha-familia" onClick={() => setFamilia(k)}>
                    <IconoPieza familia={k} size={44} /><b>{FAMILIAS[k]}</b><span>{n[k]} piezas</span>
                  </button>
                ))}
              </div>
            </div>
          ))}
        </>
      ) : !items ? <div className="spinner" /> : !items.length ? <Empty title="No hay piezas con esa búsqueda" /> : grupos.map(([g, ps]) => (
        <div key={g}>
          <div className="picker-letra">{g}</div>
          <div className="picker-grupo">
            {ps.map((p) => (
              <button key={p.id} type="button" className="picker-fila" onClick={() => onElegir?.(p)}>
                <IconoPieza familia={p.familia} />
                <span className="grow" style={{ minWidth: 0 }}>
                  <span className="picker-nombre">{p.designacion}</span>
                  <span className="picker-sub">{[pesoTxt(p), p.dimensiones, p.norma, p.n_componentes ? `lleva ${p.n_componentes} ${p.n_componentes === 1 ? 'pieza' : 'piezas'}` : ''].filter(Boolean).join(' · ')}</span>
                </span>
                {accesorio ? accesorio(p) : <ChevronRight size={18} className="muted" />}
              </button>
            ))}
          </div>
        </div>
      ))}
    </>
  );
}

/** Alta / edición de una pieza propia del registro */
/** Peso de un componente por cada pieza: (peso/ud) o (peso/m · metros) × cantidad */
const pesoComp = (c) => (c.unidad === 'ud' ? Number(c.peso) : Number(c.peso) * (f.parseNum(String(c.medida)) || 0)) * (f.parseNum(String(c.cantidad)) || 0);

export function PiezaPropiaForm({ pieza, onClose, onSaved }) {
  const { toast, toastError } = useApp();
  const [d, setD] = useState(pieza ? { ...pieza, peso: String(pieza.peso).replace('.', ',') } : { designacion: '', familia: 'propia', unidad: 'ud', peso: '', dimensiones: '' });
  const [comps, setComps] = useState(pieza ? null : []);
  const [elegir, setElegir] = useState(false);
  const [inicial, setInicial] = useState(null);
  useEffect(() => {
    if (!pieza) { setInicial(JSON.stringify({ d, comps: [] })); return; }
    get(`/catalogo/${pieza.id}/componentes`).then((l) => {
      const c = l.map((x) => ({ ...x, cantidad: String(x.cantidad).replace('.', ','), medida: x.medida ? String(x.medida).replace('.', ',') : '' }));
      setComps(c); setInicial(JSON.stringify({ d, comps: c }));
    }).catch(() => setComps([]));
  }, []);
  const cambios = inicial !== null && JSON.stringify({ d, comps }) !== inicial;
  const salir = () => { if (confirmarSalida(cambios)) onClose(); };
  const setC = (i, k, v) => setComps(comps.map((x, j) => (j === i ? { ...x, [k]: v } : x)));
  const guardar = async () => {
    try {
      const body = { ...d, peso: f.parseNum(d.peso) };
      const r = pieza ? await put(`/catalogo/${pieza.id}`, body) : await post('/catalogo', body);
      if (comps && (comps.length || pieza)) {
        await put(`/catalogo/${r.id}/componentes`, { componentes: comps.map((c) => ({ hijo_id: c.hijo_id, cantidad: f.parseNum(String(c.cantidad)) || 1, medida: f.parseNum(String(c.medida)) || 0 })) });
      }
      toast(pieza ? 'Pieza actualizada.' : `«${r.designacion}» añadida al registro.`); onSaved?.(r); onClose();
    } catch (e) { toastError(e); }
  };
  const borrar = async () => {
    if (!window.confirm(`¿Eliminar «${pieza.designacion}» del registro?\n\nLas piezas ya añadidas a proyectos no se borran.`)) return;
    try { await del(`/catalogo/${pieza.id}`); toast('Pieza eliminada del registro.'); onSaved?.(null); onClose(); } catch (e) { toastError(e); }
  };
  const pesoPropio = d.unidad === 'ud' ? (f.parseNum(d.peso) || 0) : 0;
  const pesoTotal = pesoPropio + (comps || []).reduce((s, c) => s + pesoComp(c), 0);
  return (
    <Sheet title={pieza ? 'Editar pieza' : 'Nueva pieza'} onClose={onClose} cambios={cambios}
      footer={<>{pieza && <button className="btn danger" onClick={borrar}>Eliminar</button>}<span className="grow hide-m" /><button className="btn" onClick={salir}>Cancelar</button><button className="btn primary" onClick={guardar}>Guardar</button></>}>
      <div className="form-grid">
        <div className="full row" style={{ gap: 14 }}><IconoPieza familia={d.familia} size={56} /><div className="muted small">Se guardará en el registro para usarla en cualquier proyecto.</div></div>
        <Field label="Nombre de la pieza" full><input className="input" value={d.designacion} onChange={(e) => setD({ ...d, designacion: e.target.value })} placeholder="Ej.: Viga V-1 con pletinas, Placa base 300x300x20" autoFocus={!pieza} /></Field>
        <Field label="Tipo"><Selector titulo="Tipo de pieza" value={d.familia} onChange={(v) => setD({ ...d, familia: v })} options={Object.entries(FAMILIAS).map(([k, v]) => ({ value: k, label: v }))} /></Field>
        <Field label="Se mide por"><Selector titulo="Unidad de medida" value={d.unidad} onChange={(v) => setD({ ...d, unidad: v })} options={[{ value: 'ud', label: 'Unidad', sub: 'Peso de cada pieza' }, { value: 'm', label: 'Metro lineal', sub: 'Peso por metro (perfiles, tubos)' }, { value: 'm2', label: 'Metro cuadrado', sub: 'Peso por m² (chapas, rejillas)' }]} /></Field>
        <Field label={`Peso (${UNIDAD[d.unidad]})`}><input className="input" inputMode="decimal" value={d.peso} onChange={(e) => setD({ ...d, peso: e.target.value })} placeholder="0" /></Field>
        <Field label="Dimensiones (opcional)"><input className="input" value={d.dimensiones} onChange={(e) => setD({ ...d, dimensiones: e.target.value })} placeholder="300 × 300 × 20 mm" /></Field>

        <div className="form-seccion full">Piezas que lleva</div>
        <div className="full">
          <div className="small muted mb-s">Por ejemplo, una viga que lleva pletinas o cartelas. Al añadirla a un proyecto se crean también estas piezas, multiplicadas por la cantidad.</div>
          {comps === null ? <div className="spinner" /> : (
            <div className="comps-lista">
              {comps.map((c, i) => (
                <div key={i} className="comp-item">
                  <IconoPieza familia={c.familia} size={34} />
                  <div className="grow" style={{ minWidth: 0 }}>
                    <div className="strong small">{c.designacion}</div>
                    <div className="comp-campos">
                      <label><span>Cantidad por pieza</span><input className="input" inputMode="decimal" value={c.cantidad} onChange={(e) => setC(i, 'cantidad', e.target.value)} /></label>
                      {c.unidad !== 'ud' && <label><span>{c.unidad === 'm' ? 'Longitud (m)' : 'Superficie (m²)'}</span><input className="input" inputMode="decimal" value={c.medida} onChange={(e) => setC(i, 'medida', e.target.value)} placeholder="0,30" /></label>}
                    </div>
                    <div className="xs muted">{f.kg(pesoComp(c))} por pieza</div>
                  </div>
                  <button type="button" className="btn ghost icon" onClick={() => setComps(comps.filter((_, j) => j !== i))} aria-label={`Quitar ${c.designacion}`}><X size={17} /></button>
                </div>
              ))}
              <button type="button" className="btn" onClick={() => setElegir(true)}><Layers size={17} />Añadir pieza que lleva</button>
              {comps.length > 0 && <div className="small mt-s">Peso total de cada pieza completa: <b>{f.kg(pesoTotal)}</b>{d.unidad !== 'ud' ? ' (más el peso por medida de la pieza principal)' : ''}</div>}
            </div>
          )}
        </div>
      </div>
      {elegir && (
        <Sheet title="¿Qué pieza lleva?" onClose={() => setElegir(false)} wide>
          <ListaRegistro autoFocus onElegir={(h) => { if (pieza && h.id === pieza.id) return; setComps([...comps, { hijo_id: h.id, designacion: h.designacion, familia: h.familia, unidad: h.unidad, peso: h.peso, cantidad: '1', medida: '' }]); setElegir(false); }} />
        </Sheet>
      )}
    </Sheet>
  );
}

/** Pantalla «Registro de piezas» */
export default function Registro() {
  const { can } = useApp();
  const [form, setForm] = useState(null);
  const [n, setN] = useState(0);
  return (
    <>
      <Cabecera icono={<IconoPieza familia="heb" size={56} />} titulo="Registro de piezas" sub="Perfiles normalizados y piezas propias"
        acciones={can('piezas.editar') && <BotonMas texto="Nueva pieza" onClick={() => setForm({})} />} />
      <ListaRegistro recargar={n} onElegir={(p) => (p.personalizada && can('piezas.editar') ? setForm(p) : null)}
        accesorio={(p) => (p.personalizada ? <span className="badge info">Propia</span> : <span className="muted xs">{p.norma}</span>)} />
      {form && <PiezaPropiaForm pieza={form.id ? form : null} onClose={() => setForm(null)} onSaved={() => setN((x) => x + 1)} />}
    </>
  );
}
