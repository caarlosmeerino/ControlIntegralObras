// =====================================================================
// MODO SIN CONEXIÓN
//
// · Cola de cambios: las modificaciones del día a día en obra (estado y edición de piezas,
//   checklist, confirmar fases y subfases, notas) se guardan en el móvil si no hay red
//   y se envían solas, en orden, al volver la conexión.
// · Superposición: al leer datos (de la red o de la copia guardada) se aplican encima
//   los cambios que aún no se han enviado, para que la pantalla no «vuelva atrás».
// · Descarga previa: con conexión, se descargan en segundo plano todos los proyectos,
//   fases, piezas, empleados y el planning cercano para poder consultarlos sin red.
// =====================================================================
import { lunesDeSemana, semanaISO, masDias } from './obra.js';

const COLA = 'cio-cola-v2';
const PRECARGA = 'cio-precarga';
export const CACHE_API = 'cio-v3-api';

// ---------- Cola ----------
const leer = () => { try { return JSON.parse(localStorage.getItem(COLA) || '[]'); } catch { return []; } };
const guardar = (l) => { try { localStorage.setItem(COLA, JSON.stringify(l)); } catch { /* sin almacenamiento */ } window.dispatchEvent(new Event('cio-outbox')); };
export const pendientes = () => leer();

/** Cambios que se pueden hacer sin conexión (el resto necesita internet) */
const ENCOLABLES = [
  ['PUT', /^\/piezas\/\d+$/],
  ['PUT', /^\/etapas\/tareas\/(\d+|tmp-[\w-]+)$/],
  ['DELETE', /^\/etapas\/tareas\/(\d+|tmp-[\w-]+)$/],
  ['POST', /^\/etapas\/\d+\/tareas$/],
  ['PUT', /^\/etapas\/\d+\/completar$/],
  ['PUT', /^\/etapas\/subfases\/\d+\/completar$/],
  ['PUT', /^\/etapas\/\d+\/notas$/],
];
export const encolable = (method, path) => ENCOLABLES.some(([m, re]) => m === method && re.test(path));

const nuevoTmp = () => `tmp-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

/** Guarda un cambio en la cola y devuelve una respuesta «optimista» */
export function encolar(method, path, body) {
  const op = { id: nuevoTmp(), method, path, body: body ?? null, creado: new Date().toISOString() };
  if (method === 'POST' && /\/tareas$/.test(path)) op.tmp = (body?.textos || [body?.texto]).filter(Boolean).map(() => nuevoTmp());
  // Una tarea creada sin conexión y borrada sin conexión: se quita de la cola sin enviar nada
  const l = leer();
  const mTmp = method === 'DELETE' && path.match(/tareas\/(tmp-[\w-]+)$/);
  if (mTmp) {
    const creadora = l.find((x) => x.tmp?.includes(mTmp[1]));
    if (creadora) {
      const i = creadora.tmp.indexOf(mTmp[1]);
      creadora.tmp.splice(i, 1);
      if (creadora.body?.textos) creadora.body.textos.splice(i, 1);
      guardar(l.filter((x) => (x !== creadora || creadora.tmp.length) && !x.path.includes(mTmp[1])));
      return { encolado: true };
    }
  }
  guardar([...l, op]);
  window.dispatchEvent(new CustomEvent('cio-encolado'));
  if (op.tmp) return op.tmp.map((id, i) => ({ id, texto: op.body.textos[i], hecha: false, pendiente: true }));
  return { encolado: true };
}

// ---------- Superposición de cambios pendientes sobre los datos leídos ----------
function recorrer(x, fn) {
  if (Array.isArray(x)) { for (let i = x.length - 1; i >= 0; i--) { if (fn(x[i], x, i) === 'quitar') x.splice(i, 1); else recorrer(x[i], fn); } }
  else if (x && typeof x === 'object') { for (const k of Object.keys(x)) { const v = x[k]; if (v && typeof v === 'object') recorrer(v, fn); } }
}
const mismo = (a, b) => String(a) === String(b);
const esPieza = (o) => o && typeof o === 'object' && 'marca' in o && 'cantidad' in o;
const esTarea = (o) => o && typeof o === 'object' && 'texto' in o && 'etapa_id' in o;
const esEtapa = (o) => o && typeof o === 'object' && 'obra_id' in o && 'orden' in o && 'completada' in o && !('marca' in o) && !('texto' in o);
const esSubfase = (o) => o && typeof o === 'object' && 'tipo' in o && 'etapa_id' in o && 'completada' in o && !('texto' in o);

export function superponer(data) {
  const l = leer();
  if (!l.length || !data || typeof data !== 'object') return data;
  const hoy = new Date().toISOString();
  for (const op of l) {
    let m;
    if (op.method === 'PUT' && (m = op.path.match(/^\/piezas\/(\d+)$/))) {
      const { obra_id: _o, ...campos } = op.body || {};
      const parche = (o) => { Object.assign(o, campos); if (o.peso_unitario_kg != null && o.cantidad != null) o.peso_total_kg = Number(o.peso_unitario_kg) * o.cantidad; if ('kg' in o && o.peso_unitario_kg != null) o.kg = Number(o.peso_unitario_kg) * o.cantidad; };
      if (esPieza(data) && mismo(data.id, m[1])) parche(data);
      recorrer(data, (o) => { if (esPieza(o) && mismo(o.id, m[1])) parche(o); });
    } else if (op.method === 'PUT' && (m = op.path.match(/^\/etapas\/tareas\/([\w-]+)$/))) {
      recorrer(data, (o) => { if (esTarea(o) && mismo(o.id, m[1])) Object.assign(o, op.body, op.body?.hecha !== undefined ? { hecha_en: op.body.hecha ? op.creado : null } : {}); });
    } else if (op.method === 'DELETE' && (m = op.path.match(/^\/etapas\/tareas\/([\w-]+)$/))) {
      recorrer(data, (o) => (esTarea(o) && mismo(o.id, m[1]) ? 'quitar' : undefined));
    } else if (op.method === 'POST' && (m = op.path.match(/^\/etapas\/(\d+)\/tareas$/))) {
      const meter = (o) => { if (o && mismo(o.id, m[1]) && Array.isArray(o.tareas) && !o.tareas.some((t) => op.tmp?.includes(t.id))) {
        (op.tmp || []).forEach((id, i) => o.tareas.push({ id, etapa_id: Number(m[1]), subfase_id: op.body?.subfase_id || null, texto: op.body.textos[i], hecha: false, pendiente: true }));
      } };
      meter(data); recorrer(data, meter);
    } else if (op.method === 'PUT' && (m = op.path.match(/^\/etapas\/(\d+)\/completar$/))) {
      const c = !!op.body?.completada;
      const parche = (o) => { if (esEtapa(o) && mismo(o.id, m[1])) Object.assign(o, { completada: c, completada_en: c ? op.creado : null }); };
      parche(data); recorrer(data, parche);
    } else if (op.method === 'PUT' && (m = op.path.match(/^\/etapas\/subfases\/(\d+)\/completar$/))) {
      recorrer(data, (o) => { if (esSubfase(o) && mismo(o.id, m[1])) Object.assign(o, { completada: !!op.body?.completada, completada_en: op.body?.completada ? hoy : null }); });
    } else if (op.method === 'PUT' && (m = op.path.match(/^\/etapas\/(\d+)\/notas$/))) {
      if (esEtapa(data) && mismo(data.id, m[1])) data.notas = op.body?.notas;
    }
  }
  return data;
}

// ---------- Envío de la cola ----------
let enviando = null;
/** Envía los cambios pendientes en orden. enviar(method, path, body) hace la petición real. */
export function sincronizar(enviar) {
  if (enviando) return enviando;
  enviando = (async () => {
    let enviados = 0; const errores = [];
    for (;;) {
      const l = leer();
      if (!l.length) break;
      const op = l[0];
      try {
        const r = await enviar(op.method, op.path, op.body);
        // Tareas creadas sin conexión: se sustituyen sus identificadores temporales por los reales
        if (op.tmp?.length && Array.isArray(r)) {
          const resto = leer().slice(1).map((x) => { let p = x.path; op.tmp.forEach((t, i) => { if (r[i]?.id) p = p.split(t).join(String(r[i].id)); }); return { ...x, path: p }; });
          guardar(resto);
        } else guardar(leer().slice(1));
        enviados++;
      } catch (e) {
        if (e.status === 0) break; // sigue sin conexión: se reintentará
        errores.push(`No se pudo aplicar un cambio hecho sin conexión: ${e.message}`);
        guardar(leer().slice(1));
      }
    }
    if (enviados || errores.length) window.dispatchEvent(new CustomEvent('cio-sincronizado', { detail: { enviados, errores } }));
    return { enviados, errores };
  })().finally(() => { enviando = null; });
  return enviando;
}

// ---------- Descarga previa ----------
export const ultimaPrecarga = () => { try { return Number(localStorage.getItem(PRECARGA)) || 0; } catch { return 0; } };
let precargando = false;

/** Descarga en segundo plano lo necesario para trabajar sin conexión (el service worker lo guarda) */
export async function precargar({ forzar = false } = {}) {
  if (precargando || !navigator.onLine || !('serviceWorker' in navigator) || !navigator.serviceWorker.controller) return false;
  if (!forzar && Date.now() - ultimaPrecarga() < 10 * 60 * 1000) return false;
  precargando = true;
  try {
    const pedir = async (p) => { try { const r = await fetch(`/api${p}`, { credentials: 'same-origin' }); return r.ok && (r.headers.get('content-type') || '').includes('json') ? r.json() : null; } catch { return null; } };
    const urls = new Set(['/auth/me', '/empleados', '/catalogo/familias', '/plantillas', '/pendiente']);
    // Planning: semana actual y siguiente, y el calendario del mes actual y el siguiente
    const hoy = new Date().toISOString().slice(0, 10);
    const s = semanaISO(hoy); const lunes = lunesDeSemana(s.anio, s.semana);
    for (const l of [lunes, masDias(lunes, 7)]) {
      urls.add(`/etapas/planning?desde=${l}&hasta=${masDias(l, 6)}`);
      urls.add(`/pendiente?desde=${l}&hasta=${masDias(l, 6)}`);
    }
    urls.add(`/pendiente?desde=${lunes}&hasta=${masDias(lunes, 13)}`);
    for (const n of [0, 1]) {
      const d = new Date(Date.UTC(Number(hoy.slice(0, 4)), Number(hoy.slice(5, 7)) - 1 + n, 1));
      const primero = d.toISOString().slice(0, 10);
      const ultimo = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).toISOString().slice(0, 10);
      const lunes0 = masDias(primero, -((new Date(`${primero}T12:00:00Z`).getUTCDay() + 6) % 7));
      let hasta = lunes0; while (masDias(hasta, 7) <= ultimo) hasta = masDias(hasta, 7);
      urls.add(`/etapas/planning?desde=${lunes0}&hasta=${masDias(hasta, 6)}`);
    }
    const obras = (await pedir('/obras')) || [];
    for (const o of obras.filter((x) => ['planificada', 'en_curso', 'pausada'].includes(x.estado))) {
      urls.add(`/obras/${o.id}`); urls.add(`/piezas?obra_id=${o.id}`); urls.add(`/empleados/obra/${o.id}`); urls.add(`/archivos?obra_id=${o.id}`);
      for (const e of o.etapas || []) urls.add(`/etapas/${e.id}`);
    }
    const lista = [...urls]; let i = 0;
    await Promise.all(Array.from({ length: 4 }, async () => { while (i < lista.length) await pedir(lista[i++]); }));
    try { localStorage.setItem(PRECARGA, String(Date.now())); } catch { /* */ }
    window.dispatchEvent(new Event('cio-precarga'));
    return true;
  } finally { precargando = false; }
}

/** Al cerrar sesión: se borra la copia local de datos (no los cambios pendientes, que se avisan antes) */
export async function borrarCopiaLocal() {
  try { localStorage.removeItem(PRECARGA); } catch { /* */ }
  try { if ('caches' in window) await caches.delete(CACHE_API); } catch { /* */ }
}
