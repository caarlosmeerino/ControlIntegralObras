// Plantillas de obra y duplicado: «foto» de las fases, subfases, checklist y despiece de una obra,
// con las fechas guardadas como días desde el inicio para poder colocarlas en otra fecha.

const DIA = 86400000;
const offset = (base, f) => (base && f ? Math.round((new Date(f) - new Date(base)) / DIA) : null);
const sumar = (base, n) => (base && n !== null && n !== undefined ? new Date(new Date(base).getTime() + n * DIA).toISOString().slice(0, 10) : null);

export async function fotoObra(db, obraId) {
  const { rows: etapas } = await db.query('SELECT * FROM etapas WHERE obra_id=$1 ORDER BY orden', [obraId]);
  const ids = etapas.map((e) => e.id);
  const { rows: subfases } = ids.length ? await db.query('SELECT * FROM subfases WHERE etapa_id = ANY($1) ORDER BY orden, id', [ids]) : { rows: [] };
  const { rows: tareas } = ids.length ? await db.query('SELECT * FROM etapa_tareas WHERE etapa_id = ANY($1) ORDER BY orden, id', [ids]) : { rows: [] };
  const { rows: piezas } = await db.query('SELECT * FROM piezas WHERE obra_id=$1 ORDER BY padre_id NULLS FIRST, marca', [obraId]);
  const fechas = [...etapas.map((e) => e.fecha_inicio), ...subfases.map((s) => s.fecha_inicio)].filter(Boolean).sort();
  const base = fechas[0] || null;
  const idxEtapa = new Map(etapas.map((e, i) => [e.id, i]));
  return {
    base,
    etapas: etapas.map((e) => ({
      nombre: e.nombre, ini: offset(base, e.fecha_inicio), fin: offset(base, e.fecha_fin),
      tareas: tareas.filter((t) => t.etapa_id === e.id && !t.subfase_id).map((t) => t.texto),
      subfases: subfases.filter((s) => s.etapa_id === e.id).map((s) => ({
        nombre: s.nombre, tipo: s.tipo, ini: offset(base, s.fecha_inicio), fin: offset(base, s.fecha_fin),
        tareas: tareas.filter((t) => t.subfase_id === s.id).map((t) => t.texto),
      })),
    })),
    piezas: piezas.map((p) => ({
      ref: p.id, padre: p.padre_id, etapa: p.etapa_id != null ? idxEtapa.get(p.etapa_id) ?? null : null,
      marca: p.marca, elemento: p.elemento, perfil: p.perfil, plano: p.plano, peso_unitario_kg: Number(p.peso_unitario_kg),
      cantidad: p.cantidad, observaciones: p.observaciones, m2_unitario: Number(p.m2_unitario), ml_unitario: Number(p.ml_unitario), catalogo_id: p.catalogo_id,
    })),
  };
}

export const resumenFoto = (d) => {
  const nSub = d.etapas.reduce((s, e) => s + e.subfases.length, 0);
  const kg = d.piezas.reduce((s, p) => s + p.peso_unitario_kg * p.cantidad, 0);
  return `${d.etapas.length} ${d.etapas.length === 1 ? 'fase' : 'fases'}${nSub ? ` · ${nSub} subfases` : ''} · ${d.piezas.length} ${d.piezas.length === 1 ? 'pieza' : 'piezas'}${kg ? ` · ${new Intl.NumberFormat('es-ES', { maximumFractionDigits: 0 }).format(kg)} kg` : ''}`;
};

/**
 * Añade a una obra las fases y el despiece de una foto. inicio = fecha desde la que se colocan
 * (null → sin fechas). Las fases se añaden detrás de las que ya tenga la obra; las marcas repetidas se renombran.
 */
export async function aplicarFoto(db, obraId, d, inicio, { usuarioCatalogo } = {}) {
  const { rows: [m] } = await db.query('SELECT COALESCE(MAX(orden),0) n FROM etapas WHERE obra_id=$1', [obraId]);
  const nuevasEtapas = [];
  for (const [i, e] of d.etapas.entries()) {
    const { rows: [et] } = await db.query('INSERT INTO etapas (obra_id, orden, nombre, fecha_inicio, fecha_fin) VALUES ($1,$2,$3,$4,$5) RETURNING id',
      [obraId, m.n + i + 1, e.nombre, sumar(inicio, e.ini), sumar(inicio, e.fin)]);
    nuevasEtapas.push(et.id);
    let orden = 0;
    for (const t of e.tareas || []) await db.query('INSERT INTO etapa_tareas (etapa_id, orden, texto) VALUES ($1,$2,$3)', [et.id, ++orden, t]);
    for (const [k, s] of (e.subfases || []).entries()) {
      const { rows: [sf] } = await db.query('INSERT INTO subfases (etapa_id, orden, nombre, tipo, fecha_inicio, fecha_fin) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id',
        [et.id, k + 1, s.nombre, s.tipo, sumar(inicio, s.ini), sumar(inicio, s.fin)]);
      for (const t of s.tareas || []) await db.query('INSERT INTO etapa_tareas (etapa_id, subfase_id, orden, texto) VALUES ($1,$2,$3,$4)', [et.id, sf.id, ++orden, t]);
    }
  }
  const { rows: usadas } = await db.query('SELECT marca FROM piezas WHERE obra_id=$1', [obraId]);
  const marcas = new Set(usadas.map((x) => x.marca));
  const libre = (mk) => { let x = mk; let n = 2; while (marcas.has(x)) x = `${mk}-${n++}`; marcas.add(x); return x; };
  const nuevoId = new Map();
  for (const p of d.piezas) {
    // Una pieza propia del registro solo se enlaza si es del mismo usuario (o normalizada)
    let catalogo = p.catalogo_id || null;
    if (catalogo && usuarioCatalogo) {
      const { rows: [ok] } = await db.query('SELECT 1 FROM catalogo_piezas WHERE id=$1 AND (NOT personalizada OR propietario_id=$2)', [catalogo, usuarioCatalogo]);
      if (!ok) catalogo = null;
    }
    const { rows: [n] } = await db.query(`INSERT INTO piezas (obra_id, marca, elemento, perfil, plano, peso_unitario_kg, cantidad, observaciones, m2_unitario, ml_unitario, catalogo_id, etapa_id, padre_id)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) RETURNING id`,
    [obraId, libre(p.marca), p.elemento || 'otro', p.perfil || '', p.plano || '', p.peso_unitario_kg || 0, p.cantidad || 1, p.observaciones || '',
      p.m2_unitario || 0, p.ml_unitario || 0, catalogo, p.etapa != null ? nuevasEtapas[p.etapa] ?? null : null, p.padre ? nuevoId.get(p.padre) ?? null : null]);
    nuevoId.set(p.ref, n.id);
  }
  await db.query(`UPDATE obras SET fecha_inicio = (SELECT MIN(fecha_inicio) FROM etapas WHERE obra_id=$1),
                  fecha_entrega = (SELECT MAX(fecha_fin) FROM etapas WHERE obra_id=$1) WHERE id=$1`, [obraId]);
  return { fases: d.etapas.length, piezas: d.piezas.length };
}
