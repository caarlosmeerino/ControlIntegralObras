// Fases (etapas) con subfases y checklist automático a partir del despiece.
//
// Checklist de una fase = tareas escritas a mano + una casilla por cada pieza asignada a la fase
// en cada subfase de fabricación («Fabricada») y de montaje («Montada»).
// Si la fase no tiene subfases, cada pieza cuenta con las dos casillas.

const TIPOS = ['fabricacion', 'montaje', 'otro'];
export const CAMPO_TIPO = { fabricacion: 'fecha_fabricacion', montaje: 'fecha_montaje' };

/** Subfases por defecto de una fase nueva */
export const subfasesPorDefecto = (ini = null, fin = null) => [
  { nombre: 'Fabricación', tipo: 'fabricacion', fecha_inicio: ini, fecha_fin: fin },
  { nombre: 'Montaje en obra', tipo: 'montaje', fecha_inicio: ini, fecha_fin: fin },
];

/** Adivina el tipo por el nombre si no viene indicado */
export function tipoSubfase(nombre, tipo) {
  if (TIPOS.includes(tipo)) return tipo;
  const n = String(nombre || '').toLowerCase();
  if (/fabric|taller|corte|sold/.test(n)) return 'fabricacion';
  if (/mont|obra|instal|erecc/.test(n)) return 'montaje';
  return 'otro';
}

/** Subfases, progreso y piezas de un conjunto de fases */
export async function detalleEtapas(db, etapaIds) {
  if (!etapaIds.length) return { subfases: [], progreso: new Map() };
  const [{ rows: subfases }, { rows: tareas }, { rows: piezas }] = await Promise.all([
    db.query('SELECT * FROM subfases WHERE etapa_id = ANY($1) ORDER BY etapa_id, orden, id', [etapaIds]),
    db.query('SELECT id, etapa_id, subfase_id, hecha FROM etapa_tareas WHERE etapa_id = ANY($1)', [etapaIds]),
    db.query('SELECT id, etapa_id, fecha_fabricacion, fecha_montaje FROM piezas WHERE etapa_id = ANY($1)', [etapaIds]),
  ]);
  const progreso = new Map();
  const sumar = (k, total, hechas) => { const p = progreso.get(k) || { total: 0, hechas: 0 }; p.total += total; p.hechas += hechas; progreso.set(k, p); };
  for (const id of etapaIds) progreso.set(id, { total: 0, hechas: 0 });
  for (const t of tareas) { sumar(t.etapa_id, 1, t.hecha ? 1 : 0); if (t.subfase_id) sumar(`s${t.subfase_id}`, 1, t.hecha ? 1 : 0); }
  for (const p of piezas) {
    const subs = subfases.filter((s) => s.etapa_id === p.etapa_id && CAMPO_TIPO[s.tipo]);
    if (!subs.length && !subfases.some((s) => s.etapa_id === p.etapa_id)) {
      sumar(p.etapa_id, 2, (p.fecha_fabricacion ? 1 : 0) + (p.fecha_montaje ? 1 : 0));
    }
    for (const s of subs) { const h = p[CAMPO_TIPO[s.tipo]] ? 1 : 0; sumar(p.etapa_id, 1, h); sumar(`s${s.id}`, 1, h); }
  }
  return {
    subfases: subfases.map((s) => ({ ...s, tareas_total: progreso.get(`s${s.id}`)?.total || 0, tareas_hechas: progreso.get(`s${s.id}`)?.hechas || 0 })),
    progreso,
  };
}

/** Añade a cada fase sus subfases y el progreso (tareas_total / tareas_hechas incluyen las piezas) */
export async function conSubfases(db, etapas) {
  const { subfases, progreso } = await detalleEtapas(db, etapas.map((e) => e.id));
  return etapas.map((e) => ({ ...e, subfases: subfases.filter((s) => s.etapa_id === e.id),
    tareas_total: progreso.get(e.id)?.total || 0, tareas_hechas: progreso.get(e.id)?.hechas || 0 }));
}

/** Guarda las subfases de una fase (crea, actualiza y quita) y ajusta las fechas de la fase */
export async function guardarSubfases(db, etapaId, lista) {
  if (!Array.isArray(lista)) return;
  const ids = lista.map((s) => s.id).filter(Boolean);
  await db.query('DELETE FROM subfases WHERE etapa_id=$1 AND NOT (id = ANY($2::int[]))', [etapaId, ids]);
  for (const [i, s] of lista.entries()) {
    const vals = [i + 1, s.nombre, tipoSubfase(s.nombre, s.tipo), s.fecha_inicio || null, s.fecha_fin || null];
    const { rowCount } = s.id ? await db.query('UPDATE subfases SET orden=$1, nombre=$2, tipo=$3, fecha_inicio=$4, fecha_fin=$5 WHERE id=$6 AND etapa_id=$7', [...vals, s.id, etapaId]) : { rowCount: 0 };
    if (!rowCount) await db.query('INSERT INTO subfases (orden, nombre, tipo, fecha_inicio, fecha_fin, etapa_id) VALUES ($1,$2,$3,$4,$5,$6)', [...vals, etapaId]);
  }
  if (lista.length) {
    await db.query(`UPDATE etapas SET fecha_inicio = COALESCE((SELECT MIN(fecha_inicio) FROM subfases WHERE etapa_id=$1), fecha_inicio),
      fecha_fin = COALESCE((SELECT MAX(fecha_fin) FROM subfases WHERE etapa_id=$1), fecha_fin) WHERE id=$1`, [etapaId]);
  }
}
