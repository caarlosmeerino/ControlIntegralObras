import { Router } from 'express';
import { many, one, q, tx } from '../db.js';
import { wrap, bad, notFound, num, str, date, oneOf } from '../http.js';
import { requirePerm } from '../auth.js';
import { obraPropia, idsObrasPropias, etapaPropia, tareaPropia, piezaPropia, trabajadorPropio } from '../propiedad.js';
import { audit } from '../audit.js';
import { resolverCiudad } from '../municipios.js';
import { resumenObras, resumenObra, crearFasesPorDefecto } from '../services/produccion.js';
import { guardarSubfases, subfasesPorDefecto } from '../services/fases.js';
import { fotoObra, aplicarFoto } from '../services/plantillas.js';

const r = Router();
const ESTADOS = ['planificada', 'en_curso', 'pausada', 'terminada', 'cancelada'];

function leerObra(b) {
  return {
    codigo: str(b.codigo, 'código', { max: 40 }).toUpperCase(),
    nombre: str(b.nombre, 'nombre', { required: true, max: 200 }),
    cliente: str(b.cliente, 'cliente'),
    direccion: str(b.direccion, 'dirección', { max: 300 }),
    ...resolverCiudad(str(b.ciudad, 'ciudad', { max: 120 }), str(b.provincia, 'provincia', { max: 80 })),
    responsable_id: b.responsable_id ? num(b.responsable_id, 'responsable', { int: true }) : null,
    kg_contratados: num(b.kg_contratados, 'kg contratados', { min: 0, def: 0 }),
    kg_previstos_fab: num(b.kg_previstos_fab, 'peso previsto (kg)', { min: 0, def: 0 }),
    kg_previstos_montaje: num(b.kg_previstos_montaje, 'peso previsto de montaje (kg)', { min: 0, def: 0 }),
    m2_previstos: num(b.m2_previstos, 'superficie (m²)', { min: 0, def: 0 }),
    ml_previstos: num(b.ml_previstos, 'longitud (ml)', { min: 0, def: 0 }),
    codigo_postal: str(b.codigo_postal, 'código postal', { max: 10 }),
    lat: b.lat === null || b.lat === '' || b.lat === undefined ? null : num(b.lat, 'latitud', { min: 25, max: 45 }),
    lng: b.lng === null || b.lng === '' || b.lng === undefined ? null : num(b.lng, 'longitud', { min: -20, max: 6 }),
    estado: oneOf(b.estado, 'estado', ESTADOS, 'planificada'),
    observaciones: str(b.observaciones, 'observaciones', { max: 5000 }),
  };
}

/** Fases del proyecto (etapas): nombre editable y fechas de inicio y fin */
function leerEtapas(lista) {
  if (lista === undefined) return undefined;
  if (!Array.isArray(lista)) throw bad('Las fases no tienen un formato válido.');
  return lista.map((e, i) => {
    const et = { id: e.id ? Number(e.id) : null, nombre: str(e.nombre, `nombre de la fase ${i + 1}`, { max: 120 }) || `Fase ${i + 1}`,
      fecha_inicio: date(e.fecha_inicio, `inicio de la fase ${i + 1}`), fecha_fin: date(e.fecha_fin, `fin de la fase ${i + 1}`) };
    if (Array.isArray(e.subfases)) {
      et.subfases = e.subfases.map((s, k) => {
        const sf = { id: s.id ? Number(s.id) : null, nombre: str(s.nombre, 'nombre de la subfase', { max: 120 }) || `Subfase ${k + 1}`, tipo: s.tipo,
          fecha_inicio: date(s.fecha_inicio, `inicio de «${s.nombre}»`), fecha_fin: date(s.fecha_fin, `fin de «${s.nombre}»`) };
        if (sf.fecha_inicio && sf.fecha_fin && sf.fecha_fin < sf.fecha_inicio) throw bad(`En «${et.nombre} · ${sf.nombre}» la fecha de fin es anterior a la de inicio.`);
        return sf;
      });
      // Las fechas de la fase salen de sus subfases
      const ini = et.subfases.map((s) => s.fecha_inicio).filter(Boolean).sort()[0];
      const fin = et.subfases.map((s) => s.fecha_fin).filter(Boolean).sort().pop();
      if (ini) et.fecha_inicio = ini;
      if (fin) et.fecha_fin = fin;
    }
    if (et.fecha_inicio && et.fecha_fin && et.fecha_fin < et.fecha_inicio) throw bad(`En «${et.nombre}» la fecha de fin es anterior a la de inicio.`);
    return et;
  });
}

async function guardarEtapas(db, obraId, etapas) {
  if (etapas === undefined) return;
  // Se actualizan las existentes (conservan checklist y confirmación), se crean las nuevas y se quitan las eliminadas
  const ids = etapas.map((e) => e.id).filter(Boolean);
  await db.query('DELETE FROM etapas WHERE obra_id=$1 AND NOT (id = ANY($2::int[]))', [obraId, ids]);
  await db.query('UPDATE etapas SET orden = orden + 1000 WHERE obra_id=$1', [obraId]);
  for (const [i, e] of etapas.entries()) {
    const { rows: [act] } = e.id ? await db.query('UPDATE etapas SET orden=$1, nombre=$2, fecha_inicio=$3, fecha_fin=$4 WHERE id=$5 AND obra_id=$6 RETURNING id',
      [i + 1, e.nombre, e.fecha_inicio, e.fecha_fin, e.id, obraId]) : { rows: [] };
    let etapaId = act?.id;
    if (!etapaId) {
      ({ rows: [{ id: etapaId }] } = await db.query('INSERT INTO etapas (obra_id, orden, nombre, fecha_inicio, fecha_fin) VALUES ($1,$2,$3,$4,$5) RETURNING id', [obraId, i + 1, e.nombre, e.fecha_inicio, e.fecha_fin]));
      // Fase nueva sin subfases indicadas: Fabricación y Montaje en obra
      if (e.subfases === undefined) e.subfases = subfasesPorDefecto(e.fecha_inicio, e.fecha_fin);
    }
    await guardarSubfases(db, etapaId, e.subfases);
  }
  // Las fechas generales del proyecto salen de sus fases
  await db.query(`UPDATE obras SET fecha_inicio = (SELECT MIN(fecha_inicio) FROM etapas WHERE obra_id=$1),
                  fecha_entrega = (SELECT MAX(fecha_fin) FROM etapas WHERE obra_id=$1) WHERE id=$1`, [obraId]);
}

/** Siguiente código automático OB-AAAA-NNN del usuario */
async function nuevoCodigo(db, usuarioId) {
  const y = new Date().getFullYear();
  const { rows: [m] } = await db.query(`SELECT COALESCE(MAX(substring(codigo from '^OB-${y}-(\\d+)$')::int), 0) + 1 AS n FROM obras WHERE propietario_id=$1`, [usuarioId]);
  return `OB-${y}-${String(m.n).padStart(3, '0')}`;
}

const COLS = ['codigo', 'nombre', 'cliente', 'direccion', 'ciudad', 'provincia', 'responsable_id', 'kg_contratados', 'kg_previstos_fab',
  'kg_previstos_montaje', 'm2_previstos', 'ml_previstos', 'codigo_postal', 'lat', 'lng', 'estado', 'observaciones'];

r.get('/', requirePerm('obras.ver'), wrap(async (req, res) => {
  let obras = await resumenObras({ query: q }, await idsObrasPropias(req));
  if (req.query.estado) obras = obras.filter((o) => o.estado === req.query.estado);
  if (req.query.activas === '1') obras = obras.filter((o) => ['planificada', 'en_curso', 'pausada'].includes(o.estado));
  res.json(obras);
}));

r.post('/', requirePerm('obras.editar'), wrap(async (req, res) => {
  const o = leerObra(req.body);
  const etapas = leerEtapas(req.body.etapas) ?? [];
  const obra = await tx(async (db) => {
    if (!o.codigo) o.codigo = await nuevoCodigo(db, req.user.id);
    const { rows: [n] } = await db.query(
      `INSERT INTO obras (${COLS.join(',')}, propietario_id) VALUES (${COLS.map((_, i) => `$${i + 1}`).join(',')}, $${COLS.length + 1}) RETURNING *`, [...COLS.map((c) => o[c]), req.user.id]);
    await crearFasesPorDefecto(db, n.id);
    await guardarEtapas(db, n.id, etapas);
    // Desde una plantilla: se añaden sus fases, subfases, checklist y despiece
    if (req.body.plantilla_id) {
      const { rows: [p] } = await db.query('SELECT datos FROM plantillas WHERE id=$1 AND propietario_id=$2', [Number(req.body.plantilla_id), req.user.id]);
      if (!p) throw notFound('No se ha encontrado la plantilla.');
      await aplicarFoto(db, n.id, p.datos, date(req.body.plantilla_inicio, 'fecha de inicio'), { usuarioCatalogo: req.user.id });
    }
    await audit(db, { entidad: 'obra', entidadId: n.id, obraId: n.id, accion: 'crear', detalle: `Proyecto ${n.codigo} creado con ${etapas.length} fase(s)`, usuarioId: req.user.id });
    return n;
  });
  res.status(201).json(obra);
}));

r.get('/:id', requirePerm('obras.ver'), wrap(async (req, res) => {
  await obraPropia(req, req.params.id);
  res.json(await resumenObra({ query: q }, req.params.id));
}));

r.put('/:id', requirePerm('obras.editar'), wrap(async (req, res) => {
  const id = Number(req.params.id);
  const cur = await obraPropia(req, id);
  const o = leerObra({ ...cur, ...req.body });
  if (!o.codigo) o.codigo = cur.codigo;
  const etapas = leerEtapas(req.body.etapas);
  const cambios = COLS.filter((k) => String(o[k] ?? '') !== String(cur[k] ?? ''));
  await tx(async (db) => {
    await db.query(`UPDATE obras SET ${COLS.map((c, i) => `${c}=$${i + 1}`).join(',')}, actualizado_en=now() WHERE id=$${COLS.length + 1}`, [...COLS.map((c) => o[c]), id]);
    await guardarEtapas(db, id, etapas);
    if (cambios.length || etapas) {
      await audit(db, { entidad: 'obra', entidadId: id, obraId: id, accion: 'editar', detalle: `Cambios: ${[...cambios, ...(etapas ? ['fases'] : [])].join(', ')}`,
        datos: Object.fromEntries(cambios.map((k) => [k, { antes: cur[k], despues: o[k] }])), usuarioId: req.user.id });
    }
  });
  res.json(await resumenObra({ query: q }, id));
}));

r.delete('/:id', requirePerm('obras.editar'), wrap(async (req, res) => {
  await obraPropia(req, req.params.id);
  const o = await one('DELETE FROM obras WHERE id=$1 RETURNING codigo', [req.params.id]);
  if (!o) throw notFound('No se ha encontrado la obra.');
  await audit({ query: q }, { entidad: 'obra', entidadId: Number(req.params.id), accion: 'eliminar', detalle: `Obra ${o.codigo} eliminada`, usuarioId: req.user.id });
  res.json({ ok: true });
}));

// Duplicar una obra: mismos datos, fases, subfases, checklist (sin marcar), despiece (sin estados) y equipo
r.post('/:id/duplicar', requirePerm('obras.editar'), wrap(async (req, res) => {
  const cur = await obraPropia(req, req.params.id);
  const nueva = await tx(async (db) => {
    const o = { ...cur, codigo: await nuevoCodigo(db, req.user.id), nombre: str(req.body.nombre, 'nombre', { max: 200 }) || `${cur.nombre} (copia)`, estado: 'planificada' };
    const { rows: [n] } = await db.query(
      `INSERT INTO obras (${COLS.join(',')}, propietario_id) VALUES (${COLS.map((_, i) => `$${i + 1}`).join(',')}, $${COLS.length + 1}) RETURNING *`, [...COLS.map((c) => o[c]), req.user.id]);
    await crearFasesPorDefecto(db, n.id);
    const foto = await fotoObra(db, cur.id);
    await aplicarFoto(db, n.id, foto, req.body.inicio ? date(req.body.inicio, 'fecha de inicio') : foto.base, { usuarioCatalogo: req.user.id });
    await db.query('INSERT INTO obra_empleados (obra_id, trabajador_id, funcion) SELECT $1, trabajador_id, funcion FROM obra_empleados WHERE obra_id=$2', [n.id, cur.id]);
    await audit(db, { entidad: 'obra', entidadId: n.id, obraId: n.id, accion: 'crear', detalle: `Proyecto ${n.codigo} duplicado de ${cur.codigo}`, usuarioId: req.user.id });
    return n;
  });
  res.status(201).json(nueva);
}));

// Eliminar un cliente = eliminar todos sus proyectos
r.delete('/cliente/:nombre', requirePerm('obras.editar'), wrap(async (req, res) => {
  const nombre = String(req.params.nombre || '');
  const filas = await many(`DELETE FROM obras WHERE propietario_id=$1 AND (cliente=$2 OR ($2='Sin cliente' AND COALESCE(cliente,'')='')) RETURNING id`, [req.user.id, nombre]);
  res.json({ ok: true, eliminados: filas.length });
}));

r.get('/:id/historial', requirePerm('obras.ver'), wrap(async (req, res) => {
  await obraPropia(req, req.params.id);
  res.json(await many(
    `SELECT h.*, u.nombre AS usuario FROM historial h LEFT JOIN usuarios u ON u.id=h.usuario_id
     WHERE h.obra_id=$1 ORDER BY h.fecha DESC LIMIT 300`, [req.params.id]));
}));

r.get('/:id/movimientos', requirePerm('obras.ver'), wrap(async (req, res) => {
  await obraPropia(req, req.params.id);
  res.json(await many(
    `SELECT m.*, p.marca, f.nombre AS fase, f.clave, u.nombre AS usuario, t.nombre AS trabajador
     FROM movimientos m JOIN piezas p ON p.id=m.pieza_id JOIN obra_fases f ON f.id=m.obra_fase_id
     LEFT JOIN usuarios u ON u.id=m.usuario_id LEFT JOIN trabajadores t ON t.id=m.trabajador_id
     WHERE m.obra_id=$1 ORDER BY m.fecha DESC LIMIT $2`, [req.params.id, Math.min(Number(req.query.limit) || 200, 2000)]));
}));

export default r;
