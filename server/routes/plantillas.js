// Plantillas de obra: guardar una obra como plantilla, verlas, renombrarlas, borrarlas y aplicarlas a una obra
import { Router } from 'express';
import { many, one, q, tx } from '../db.js';
import { wrap, bad, notFound, str, date } from '../http.js';
import { requirePerm } from '../auth.js';
import { obraPropia } from '../propiedad.js';
import { fotoObra, aplicarFoto, resumenFoto } from '../services/plantillas.js';

const r = Router();

async function plantillaPropia(req, id) {
  const p = await one('SELECT * FROM plantillas WHERE id=$1 AND propietario_id=$2', [Number(id) || 0, req.user.id]);
  if (!p) throw notFound('No se ha encontrado la plantilla.');
  return p;
}

r.get('/', requirePerm('obras.ver'), wrap(async (req, res) => {
  const filas = await many('SELECT * FROM plantillas WHERE propietario_id=$1 ORDER BY nombre', [req.user.id]);
  res.json(filas.map(({ datos, ...p }) => ({ ...p, resumen: resumenFoto(datos), fases: datos.etapas.map((e) => e.nombre) })));
}));

r.get('/:id', requirePerm('obras.ver'), wrap(async (req, res) => {
  const p = await plantillaPropia(req, req.params.id);
  res.json({ ...p, resumen: resumenFoto(p.datos) });
}));

// Guardar una obra como plantilla
r.post('/', requirePerm('obras.editar'), wrap(async (req, res) => {
  const obra = await obraPropia(req, req.body.obra_id);
  const nombre = str(req.body.nombre, 'nombre de la plantilla', { required: true, max: 120 });
  const datos = await fotoObra({ query: q }, obra.id);
  const p = await one('INSERT INTO plantillas (propietario_id, nombre, descripcion, datos) VALUES ($1,$2,$3,$4) RETURNING id, nombre',
    [req.user.id, nombre, str(req.body.descripcion, 'descripción', { max: 500 }) || `Creada a partir de «${obra.nombre}»`, datos]);
  res.status(201).json({ ...p, resumen: resumenFoto(datos) });
}));

r.put('/:id', requirePerm('obras.editar'), wrap(async (req, res) => {
  const p = await plantillaPropia(req, req.params.id);
  // Actualizar el contenido desde una obra (opcional) o solo el nombre y la descripción
  const datos = req.body.obra_id ? await fotoObra({ query: q }, (await obraPropia(req, req.body.obra_id)).id) : p.datos;
  await q('UPDATE plantillas SET nombre=$1, descripcion=$2, datos=$3, actualizado_en=now() WHERE id=$4',
    [str(req.body.nombre ?? p.nombre, 'nombre', { required: true, max: 120 }), str(req.body.descripcion ?? p.descripcion, 'descripción', { max: 500 }), datos, p.id]);
  res.json({ ok: true });
}));

r.delete('/:id', requirePerm('obras.editar'), wrap(async (req, res) => {
  const p = await plantillaPropia(req, req.params.id);
  await q('DELETE FROM plantillas WHERE id=$1', [p.id]);
  res.json({ ok: true });
}));

// Añadir el contenido de una plantilla a una obra existente
r.post('/:id/aplicar', requirePerm('obras.editar'), wrap(async (req, res) => {
  const p = await plantillaPropia(req, req.params.id);
  const obra = await obraPropia(req, req.body.obra_id);
  const inicio = date(req.body.inicio, 'fecha de inicio');
  const out = await tx((db) => aplicarFoto(db, obra.id, p.datos, inicio, { usuarioCatalogo: req.user.id }));
  if (!out) throw bad('No se ha podido aplicar la plantilla.');
  res.json({ ...out, mensaje: `Añadidas ${out.fases} fase(s) y ${out.piezas} pieza(s) de «${p.nombre}».` });
}));

export default r;
