import { useEffect, useMemo, useRef, useState } from 'react';
import { confirmar } from '../lib/dialogo.jsx';
import { Plus, ChevronRight, X, Layers } from './ic.jsx';
import { useApp } from '../lib/app.jsx';
import { get, post, put, del, qs } from '../lib/api.js';
import { Sheet, Field, Selector, Empty, BotonMas, Cabecera, Tabs, confirmarSalida } from './ui.jsx';
import { Lupa } from './iconos.jsx';
import IconoPieza, { FAMILIAS, GRUPOS, UNIDAD } from './IconoPieza.jsx';
import * as f from '../lib/format.js';

export const pesoTxt = (p) => `${f.num(p.peso, p.peso < 10 ? 2 : 1)} ${UNIDAD[p.unidad]}`;

/** Buscador del registro: texto + familia, con iconos de sección */
export function ListaRegistro({ onElegir, accesorio, autoFocus, recargar = 0, modo }) {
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
    const t = setTimeout(() => get(`/catalogo${qs({ q: q.trim(), ...(familia === 'propia' ? { propias: 1 } : { familia }), ...(modo === 'perfiles' ? { perfiles: 1 } : {}), limite: 400 })}`, { signal: ac.signal }).then(setItems).catch(() => {}), 160);
    return () => { clearTimeout(t); ac.abort(); };
  }, [q, familia, recargar, portada]);
  const ORDEN = GRUPOS.flatMap(([, fs]) => fs);
  const grupos = useMemo(() => {
    const m = new Map();
    for (const p of items || []) { const k = p.personalizada ? 'propia' : p.familia; (m.get(k) || m.set(k, []).get(k)).push(p); }
    const pos = (k) => (k === 'propia' ? -1 : ORDEN.indexOf(k) === -1 ? 999 : ORDEN.indexOf(k));
    return [...m.entries()].sort((a, b) => pos(a[0]) - pos(b[0])).map(([k, ps]) => [k === 'propia' ? 'Piezas fabricadas' : FAMILIAS[k] || k, ps]);
  }, [items]);
  const n = Object.fromEntries(cuentas.map((c) => [c.familia, c.n]));
  return (
    <>
      <div className="picker-buscar" style={{ margin: '0 0 10px' }}>
        <Lupa size={18} />
        <input ref={ref} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar perfil: IPE 300, tubo 100x100, chapa 10…" aria-label="Buscar perfil" type="search" />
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
          {modo !== 'perfiles' && n.propia > 0 && <button type="button" className="ficha-familia propia" onClick={() => setFamilia('propia')}><IconoPieza familia="propia" size={44} /><b>Piezas fabricadas</b><span>{n.propia}</span></button>}
          {GRUPOS.map(([g, fs]) => (
            <div key={g}>
              <div className="picker-letra">{g}</div>
              <div className="fichas-familia">
                {fs.filter((k) => n[k]).map((k) => (
                  <button key={k} type="button" className="ficha-familia" onClick={() => setFamilia(k)}>
                    <IconoPieza familia={k} size={44} /><b>{FAMILIAS[k]}</b><span>{n[k]} perfiles</span>
                  </button>
                ))}
              </div>
            </div>
          ))}
        </>
      ) : !items ? <div className="spinner" /> : !items.length ? <Empty title="No hay nada con esa búsqueda" /> : grupos.map(([g, ps]) => (
        <div key={g}>
          <div className="picker-letra">{g}</div>
          <div className="picker-grupo">
            {ps.map((p) => (
              <button key={p.id} type="button" className="picker-fila" onClick={() => onElegir?.(p)}>
                <IconoPieza familia={p.familia} />
                <span className="grow" style={{ minWidth: 0 }}>
                  <span className="picker-nombre">{p.designacion}</span>
                  <span className="picker-sub">{[pesoTxt(p), p.dimensiones, p.norma, p.n_componentes ? `lleva ${p.n_componentes} ${p.n_componentes === 1 ? 'perfil' : 'perfiles'}` : ''].filter(Boolean).join(' · ')}</span>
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

/** Lista de piezas fabricadas (para el catálogo y para elegir al añadir a una obra) */
export function ListaFabricadas({ onElegir, recargar = 0, autoFocus, accesorio }) {
  const [q, setQ] = useState('');
  const [items, setItems] = useState(null);
  const ref = useRef();
  useEffect(() => { if (autoFocus) setTimeout(() => ref.current?.focus(), 320); }, [autoFocus]);
  useEffect(() => {
    const ac = new AbortController();
    const t = setTimeout(() => get(`/catalogo${qs({ propias: 1, q: q.trim(), limite: 1000 })}`, { signal: ac.signal }).then(setItems).catch(() => {}), 140);
    return () => { clearTimeout(t); ac.abort(); };
  }, [q, recargar]);
  return (
    <>
      <div className="picker-buscar" style={{ margin: '0 0 10px' }}>
        <Lupa size={18} />
        <input ref={ref} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar pieza fabricada" aria-label="Buscar pieza fabricada" type="search" />
      </div>
      {!items ? <div className="spinner" /> : !items.length ? (
        <Empty title={q.trim() ? `Nada coincide con «${q}»` : 'Todavía no hay piezas fabricadas'}>{!q.trim() && 'Crea la primera con «Nueva pieza»: su nombre, cómo se mide y los perfiles que lleva.'}</Empty>
      ) : (
        <div className="picker-grupo">
          {items.map((p) => (
            <button key={p.id} type="button" className="picker-fila" onClick={() => onElegir?.(p)}>
              <IconoPieza familia="propia" />
              <span className="grow" style={{ minWidth: 0 }}>
                <span className="picker-nombre">{p.designacion}</span>
                <span className="picker-sub">{[`${f.num(p.peso, 2)} ${p.unidad === 'm' ? 'kg/ml' : p.unidad === 'm2' ? 'kg/m²' : 'kg/ud'}`, p.dimensiones ? `pieza de ${p.dimensiones}` : '', p.n_componentes ? `lleva ${p.n_componentes} ${p.n_componentes === 1 ? 'perfil' : 'perfiles'}` : 'sin perfiles'].filter(Boolean).join(' · ')}</span>
              </span>
              {accesorio ? accesorio(p) : <ChevronRight size={18} className="muted" />}
            </button>
          ))}
        </div>
      )}
    </>
  );
}

const UNIDADES = [
  { value: 'ud', label: 'Kg (por pieza)', sub: 'Se cuenta por piezas; cada pieza pesa X kg', por: 'pieza', peso: 'kg por pieza' },
  { value: 'm', label: 'Metro lineal', sub: 'Se mide en metros (barandillas, correas armadas…)', por: 'metro lineal', peso: 'kg por metro lineal' },
  { value: 'm2', label: 'M²', sub: 'Se mide en m² (forjados, rejillas, cerramientos…)', por: 'm²', peso: 'kg por m²' },
];
/** Peso que aporta un perfil a la pieza: (kg/m × metros, kg/m² × m², o kg/ud) × cantidad */
const pesoComp = (c) => (c.unidad === 'ud' ? Number(c.peso) : Number(c.peso) * (f.parseNum(String(c.medida)) || 0)) * (f.parseNum(String(c.cantidad)) || 0);

/** Alta / edición de una pieza fabricada: nombre, unidad, dimensiones y perfiles que lleva (peso calculado) */
export function PiezaPropiaForm({ pieza, onClose, onSaved }) {
  const { toast, toastError } = useApp();
  const [d, setD] = useState(pieza
    ? { ...pieza, unidad: 'm', peso: String(pieza.peso).replace('.', ','), longitud: (String(pieza.dimensiones || '').match(/^\s*([\d.,]+)\s*m\b/) || [])[1] || '' }
    : { designacion: '', familia: 'propia', unidad: 'm', peso: '', dimensiones: '', longitud: '' });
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
  const U = UNIDADES.find((x) => x.value === d.unidad) || UNIDADES[0];
  const pesoPieza = (comps || []).reduce((s, c) => s + pesoComp(c), 0); // peso total de la pieza con sus perfiles
  const conPerfiles = (comps || []).length > 0;
  const longitud = f.parseNum(String(d.longitud || '')) || 0;
  const calculado = longitud > 0 ? pesoPieza / longitud : 0;         // kg por metro lineal de la pieza
  const pesoFinal = conPerfiles ? calculado : (f.parseNum(d.peso) || 0);
  const cambios = inicial !== null && JSON.stringify({ d, comps }) !== inicial;
  const salir = () => { confirmarSalida(cambios).then((ok) => { if (ok) onClose(); }); };
  const setC = (i, k, v) => setComps(comps.map((x, j) => (j === i ? { ...x, [k]: v } : x)));
  const guardar = async () => {
    if (!d.designacion.trim()) return toastError(new Error('Escribe el nombre de la pieza.'));
    if (conPerfiles && !longitud) return toastError(new Error('Indica la longitud de la pieza (m) para calcular su peso por metro lineal.'));
    try {
      const body = { designacion: d.designacion, familia: 'propia', unidad: 'm', dimensiones: longitud ? `${String(d.longitud).trim()} m` : '', peso: Math.round(pesoFinal * 1000) / 1000 };
      const r = pieza ? await put(`/catalogo/${pieza.id}`, body) : await post('/catalogo', body);
      if (comps && (comps.length || pieza)) {
        await put(`/catalogo/${r.id}/componentes`, { componentes: comps.map((c) => ({ hijo_id: c.hijo_id, cantidad: f.parseNum(String(c.cantidad)) || 1, medida: f.parseNum(String(c.medida)) || 0 })) });
      }
      toast(pieza ? 'Pieza actualizada.' : `«${r.designacion}» creada: ${f.num(pesoFinal, 2)} kg/ml.`); onSaved?.(r); onClose();
    } catch (e) { toastError(e); }
  };
  const borrar = async () => {
    if (!await confirmar(`¿Eliminar la pieza «${pieza.designacion}»?\n\nLas piezas ya añadidas a proyectos no se borran.`)) return;
    try { await del(`/catalogo/${pieza.id}`); toast('Pieza eliminada.'); onSaved?.(null); onClose(); } catch (e) { toastError(e); }
  };
  return (
    <Sheet title={pieza ? 'Editar pieza' : 'Nueva pieza'} onClose={onClose} cambios={cambios}
      footer={<>{pieza && <button className="btn danger" onClick={borrar}>Eliminar</button>}<span className="grow hide-m" /><button className="btn" onClick={salir}>Cancelar</button><button className="btn primary" onClick={guardar}>Guardar</button></>}>
      <div className="form-grid">
        <Field label="Nombre de la pieza" full><input className="input" value={d.designacion} onChange={(e) => setD({ ...d, designacion: e.target.value })} placeholder="Ej.: Pórtico P-1, Barandilla tipo A, Placa base 300x300" autoFocus={!pieza} /></Field>
        <Field label="Longitud de la pieza" full hint="Se usa para pasar el peso total de la pieza a kg por metro lineal.">
          <label className="medida"><input className="input" inputMode="decimal" value={d.longitud} onChange={(e) => setD({ ...d, longitud: e.target.value })} placeholder="Ej.: 6" /><em>m</em></label>
        </Field>

        <div className="form-seccion full">Perfiles que lleva</div>
        <div className="full">
          <div className="small muted mb-s">Indica todos los perfiles que lleva <b>la pieza completa</b>: cuántos y de qué longitud. El peso total se divide entre la longitud de la pieza para obtener los kg por metro lineal.</div>
          {comps === null ? <div className="spinner" /> : (
            <div className="comps-lista">
              {comps.map((c, i) => (
                <div key={i} className="comp-item">
                  <IconoPieza familia={c.familia} size={34} />
                  <div className="grow" style={{ minWidth: 0 }}>
                    <div className="strong small">{c.designacion} <span className="muted xs">· {pesoTxt(c)}</span></div>
                    <div className="comp-campos">
                      <label><span>Cantidad</span><input className="input" inputMode="decimal" value={c.cantidad} onChange={(e) => setC(i, 'cantidad', e.target.value)} /></label>
                      {c.unidad !== 'ud' && <label><span>{c.unidad === 'm' ? 'Longitud de cada uno (m)' : 'Superficie de cada uno (m²)'}</span><input className="input" inputMode="decimal" value={c.medida} onChange={(e) => setC(i, 'medida', e.target.value)} placeholder={c.unidad === 'm' ? '6,00' : '1,00'} /></label>}
                    </div>
                    <div className="xs muted">{c.unidad === 'm' && f.parseNum(String(c.medida)) ? `${f.num((f.parseNum(String(c.cantidad)) || 0) * f.parseNum(String(c.medida)), 2)} m · ` : ''}<b>{f.num(pesoComp(c), 2)} kg</b></div>
                  </div>
                  <button type="button" className="btn ghost icon" onClick={() => setComps(comps.filter((_, j) => j !== i))} aria-label={`Quitar ${c.designacion}`}><X size={17} /></button>
                </div>
              ))}
              <button type="button" className="btn" onClick={() => setElegir(true)}><Plus size={17} />Añadir perfil que lleva</button>
            </div>
          )}
        </div>

        <div className="full peso-calculado">
          {conPerfiles && <><span className="pc-linea">Peso de la pieza</span><span className="pc-valor">{f.num(pesoPieza, 2)} kg</span>
            <span className="pc-linea">Longitud de la pieza</span><span className="pc-valor">{longitud ? `${f.num(longitud, 2)} m` : '—'}</span></>}
          <span>Peso por metro lineal</span>
          {conPerfiles ? <b>{longitud ? `${f.num(calculado, 2)} kg/ml` : '—'}</b> : (
            <label className="medida"><input className="input" inputMode="decimal" value={d.peso} onChange={(e) => setD({ ...d, peso: e.target.value })} placeholder="0" aria-label="Peso en kg por metro lineal" /><em>kg/ml</em></label>
          )}
          <small>{conPerfiles ? (longitud ? `${f.num(pesoPieza, 2)} kg ÷ ${f.num(longitud, 2)} m = ${f.num(calculado, 2)} kg/ml` : 'Indica la longitud de la pieza para calcular los kg por metro lineal.') : 'Sin perfiles: escribe a mano los kg por metro lineal.'}</small>
        </div>
      </div>
      {elegir && (
        <Sheet title="¿Qué perfil lleva?" onClose={() => setElegir(false)} wide>
          <ListaRegistro modo="perfiles" autoFocus onElegir={(h) => { setComps([...comps, { hijo_id: h.id, designacion: h.designacion, familia: h.familia, unidad: h.unidad, peso: h.peso, cantidad: '1', medida: '' }]); setElegir(false); }} />
        </Sheet>
      )}
    </Sheet>
  );
}

/** Pantalla «Piezas»: piezas fabricadas (vuestras) y perfiles (listado universal) */
export default function Registro() {
  const { can } = useApp();
  const [tab, setTab] = useState('piezas');
  const [form, setForm] = useState(null);
  const [n, setN] = useState(0);
  return (
    <>
      <Cabecera icono={<IconoPieza familia="propia" size={56} />} titulo="Piezas" sub={tab === 'piezas' ? 'Piezas fabricadas a partir de perfiles' : 'Perfiles normalizados con su peso'}
        acciones={can('piezas.editar') && tab === 'piezas' && <BotonMas texto="Nueva pieza" onClick={() => setForm({})} />} />
      <Tabs value={tab} onChange={setTab} tabs={[{ id: 'piezas', label: 'Piezas fabricadas' }, { id: 'perfiles', label: 'Perfiles' }]} />
      {tab === 'piezas'
        ? <ListaFabricadas recargar={n} onElegir={(p) => (can('piezas.editar') ? setForm(p) : null)} />
        : <ListaRegistro modo="perfiles" recargar={n} accesorio={(p) => <span className="muted xs">{p.norma}</span>} />}
      {form && <PiezaPropiaForm pieza={form.id ? form : null} onClose={() => setForm(null)} onSaved={() => setN((x) => x + 1)} />}
    </>
  );
}
