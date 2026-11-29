// Fases del proyecto: detalle, confirmación de fin, checklist y planning semanal
import { Router } from 'express';
import { many, one, q } from '../db.js';
import { wrap, bad, notFound, str, date } from '../http.js';
import { requirePerm } from '../auth.js';
import { audit } from '../audit.js';
import { obraPropia, idsObrasPropias, etapaPropia, tareaPropia, piezaPropia, trabajadorPropio } from '../propiedad.js';
import { conSubfases, detalleEtapas, CAMPO_TIPO } from '../services/fases.js';

async function subfasePropia(req, id) {
  const s = await one(`SELECT s.* FROM subfases s JOIN etapas e ON e.id=s.etapa_id JOIN obras o ON o.id=e.obra_id
    WHERE s.id=$1 AND o.propietario_id=$2`, [Number(id) || 0, req.user.id]);
  if (!s) throw notFound('No se ha encontrado la subfase.');
  return s;
}

const r = Router();

const conTareas = `SELECT e.*, o.codigo AS obra_codigo, o.nombre AS obra_nombre, o.cliente, o.ciudad, o.estado AS obra_estado,
  u.nombre AS completada_por_nombre,
  (SELECT COUNT(*)::int FROM etapa_tareas t WHERE t.etapa_id=e.id) AS tareas_total,
  (SELECT COUNT(*)::int FROM etapa_tareas t WHERE t.etapa_id=e.id AND t.hecha) AS tareas_hechas
  FROM etapas e JOIN obras o ON o.id=e.obra_id LEFT JOIN usuarios u ON u.id=e.completada_por`;

// Planning: fases que se solapan con un rango de fechas, con sus tareas pendientes.
// Si la semana es la actual o futura, se añaden las fases atrasadas sin terminar (arrastradas).
r.get('/planning', requirePerm('obras.ver'), wrap(async (req, res) => {
  const desde = date(req.query.desde, 'desde'); const hasta = date(req.query.hasta, 'hasta');
  if (!desde || !hasta) throw bad('Indica el rango de fechas.');
  const etapas = await many(`${conTareas}
    WHERE o.propietario_id=$3 AND o.estado NOT IN ('cancelada') AND COALESCE(e.fecha_inicio, e.fecha_fin) <= $2 AND COALESCE(e.fecha_fin, e.fecha_inicio) >= $1
    ORDER BY COALESCE(e.fecha_inicio, e.fecha_fin), o.nombre, e.orden`, [desde, hasta, req.user.id]);
  const arrastradas = await many(`${conTareas}
    WHERE o.propietario_id=$2 AND o.estado NOT IN ('cancelada','terminada') AND NOT e.completada AND e.fecha_fin < $1 AND $3::date >= CURRENT_DATE
    ORDER BY e.fecha_fin, o.nombre, e.orden`, [desde, req.user.id, hasta]);
  const todas = await conSubfases({ query: q }, [...etapas, ...arrastradas.map((e) => ({ ...e, arrastrada: true }))]);
  const pend = todas.length ? await many(`SELECT id, etapa_id, subfase_id, texto FROM etapa_tareas WHERE etapa_id = ANY($1) AND NOT hecha ORDER BY orden, id`, [todas.map((e) => e.id)]) : [];
  const piezasPend = todas.length ? await many(`SELECT p.id, p.etapa_id, p.marca, p.cantidad, p.fecha_fabricacion, p.fecha_montaje, COALESCE(cp.designacion, p.perfil) AS nombre
    FROM piezas p LEFT JOIN catalogo_piezas cp ON cp.id=p.catalogo_id WHERE p.etapa_id = ANY($1) ORDER BY p.marca`, [todas.map((e) => e.id)]) : [];
  const salida = [];
  for (const e of todas) {
    const base = { ...e, pendientes: pend.filter((t) => t.etapa_id === e.id && !t.subfase_id) };
    const subs = e.subfases.filter((s) => s.fecha_inicio || s.fecha_fin);
    if (!subs.length || req.query.agrupar === 'fases') {
      salida.push({ ...base, pendientes: pend.filter((t) => t.etapa_id === e.id) });
      continue;
    }
    // Una fila por subfase con sus fechas; la clave «sub» identifica la fila
    for (const s of subs) {
      const dentro = s.fecha_fin && s.fecha_inicio ? (s.fecha_inicio <= hasta && s.fecha_fin >= desde) : true;
      const atrasada = !s.completada && !e.completada && s.fecha_fin && s.fecha_fin < desde && hasta >= new Date().toISOString().slice(0, 10);
      if (!dentro && !atrasada) continue;
      const campo = CAMPO_TIPO[s.tipo];
      salida.push({ ...base, sub: s.id, subfase_nombre: s.nombre, subfase_tipo: s.tipo, nombre: `${e.nombre} · ${s.nombre}`,
        fecha_inicio: s.fecha_inicio, fecha_fin: s.fecha_fin, completada: e.completada || s.completada, arrastrada: !dentro,
        tareas_total: s.tareas_total, tareas_hechas: s.tareas_hechas,
        pendientes: [
          ...pend.filter((t) => t.subfase_id === s.id),
          ...(campo ? piezasPend.filter((p) => p.etapa_id === e.id && !p[campo]).map((p) => ({ id: `p${p.id}-${s.tipo}`, pieza_id: p.id, campo, texto: `${s.tipo === 'montaje' ? 'Montar' : 'Fabricar'} ${p.marca} · ${p.nombre || 'pieza'} (${p.cantidad} ud)` })) : []),
        ] });
    }
  }
  res.json(salida);
}));

r.get('/:id', requirePerm('obras.ver'), wrap(async (req, res) => {
  const e = await one(`${conTareas} WHERE e.id=$1 AND o.propietario_id=$2`, [req.params.id, req.user.id]);
  if (!e) throw notFound('No se ha encontrado la fase.');
  const tareas = await many(`SELECT t.*, u.nombre AS hecha_por_nombre FROM etapa_tareas t LEFT JOIN usuarios u ON u.id=t.hecha_por
    WHERE t.etapa_id=$1 ORDER BY t.orden, t.id`, [e.id]);
  const hermanas = await many('SELECT id, orden, nombre, fecha_inicio, fecha_fin FROM etapas WHERE obra_id=$1 ORDER BY orden', [e.obra_id]);
  const [conSub] = await conSubfases({ query: q }, [e]);
  const piezas = await many(`SELECT p.id, p.marca, p.cantidad, p.padre_id, p.peso_unitario_kg, p.ml_unitario, p.m2_unitario, p.material_recibido, p.fecha_fabricacion, p.fecha_expedicion, p.fecha_montaje,
      COALESCE(cp.designacion, p.perfil) AS nombre, cp.familia
    FROM piezas p LEFT JOIN catalogo_piezas cp ON cp.id=p.catalogo_id WHERE p.etapa_id=$1 ORDER BY COALESCE(p.padre_id, p.id), p.padre_id NULLS FIRST, p.marca`, [e.id]);
  res.json({ ...conSub, tareas, hermanas, piezas });
}));

// Confirmar (o reabrir) que la fase está terminada
r.put('/:id/completar', requirePerm('obras.editar', 'fases.editar'), wrap(async (req, res) => {
  const e = await etapaPropia(req, req.params.id);
  const si = !!req.body.completada;
  await q(`UPDATE etapas SET completada=$1, completada_en=CASE WHEN $1 THEN now() END, completada_por=CASE WHEN $1 THEN $2::int END WHERE id=$3`, [si, req.user.id, e.id]);
  await audit({ query: q }, { entidad: 'obra', entidadId: e.obra_id, obraId: e.obra_id, accion: si ? 'fase_terminada' : 'fase_reabierta',
    detalle: `${e.nombre}: ${si ? 'confirmada como terminada' : 'reabierta'}`, usuarioId: req.user.id });
  res.json(await one(`${conTareas} WHERE e.id=$1`, [e.id]));
}));

r.put('/subfases/:sid/completar', requirePerm('obras.editar', 'fases.editar'), wrap(async (req, res) => {
  const s = await subfasePropia(req, req.params.sid);
  const si = !!req.body.completada;
  await q('UPDATE subfases SET completada=$1, completada_en=CASE WHEN $1 THEN now() END WHERE id=$2', [si, s.id]);
  res.json({ ok: true });
}));

r.put('/:id/notas', requirePerm('obras.editar', 'fases.editar'), wrap(async (req, res) => {
  await etapaPropia(req, req.params.id);
  const e = await one('UPDATE etapas SET notas=$1 WHERE id=$2 RETURNING id', [str(req.body.notas, 'notas', { max: 5000 }), req.params.id]);
  if (!e) throw notFound(); res.json({ ok: true });
}));

// ---- Checklist ----
r.post('/:id/tareas', requirePerm('obras.editar', 'fases.editar'), wrap(async (req, res) => {
  const e = await etapaPropia(req, req.params.id);
  const textos = (Array.isArray(req.body.textos) ? req.body.textos : [req.body.texto]).map((x) => str(x, 'tarea', { max: 300 })).filter(Boolean);
  if (!textos.length) throw bad('Escribe la tarea.');
  const { rows: [m] } = await q('SELECT COALESCE(MAX(orden),0) n FROM etapa_tareas WHERE etapa_id=$1', [e.id]);
  const out = [];
  let subId = null;
  if (req.body.subfase_id) { const s = await subfasePropia(req, req.body.subfase_id); if (s.etapa_id !== e.id) throw bad('La subfase no es de esta fase.'); subId = s.id; }
  for (const [i, t] of textos.entries()) out.push(await one('INSERT INTO etapa_tareas (etapa_id, orden, texto, subfase_id) VALUES ($1,$2,$3,$4) RETURNING *', [e.id, m.n + i + 1, t, subId]));
  res.status(201).json(out);
}));

r.put('/tareas/:tid', requirePerm('obras.editar', 'fases.editar'), wrap(async (req, res) => {
  const t = await tareaPropia(req, req.params.tid);
  const hecha = req.body.hecha === undefined ? t.hecha : !!req.body.hecha;
  const texto = req.body.texto === undefined ? t.texto : str(req.body.texto, 'tarea', { required: true, max: 300 });
  res.json(await one(`UPDATE etapa_tareas SET hecha=$1, texto=$2, hecha_en=CASE WHEN $1 THEN COALESCE(hecha_en, now()) END,
    hecha_por=CASE WHEN $1 THEN COALESCE(hecha_por, $3::int) END WHERE id=$4 RETURNING *`, [hecha, texto, req.user.id, t.id]));
}));

r.delete('/tareas/:tid', requirePerm('obras.editar', 'fases.editar'), wrap(async (req, res) => {
  await tareaPropia(req, req.params.tid);
  const t = await one('DELETE FROM etapa_tareas WHERE id=$1 RETURNING id', [req.params.tid]);
  if (!t) throw notFound(); res.json({ ok: true });
}));

export default r;
