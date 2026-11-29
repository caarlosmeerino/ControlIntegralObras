// Cliente de la API con mensajes en español y modo sin conexión (ver offline.js)
import { encolable, encolar, superponer, sincronizar as enviarCola, pendientes } from './offline.js';

export { pendientes };

export class ApiError extends Error {
  constructor(status, message, data) { super(message); this.status = status; this.data = data; }
}

let onUnauthorized = () => {};
export const setUnauthorizedHandler = (fn) => { onUnauthorized = fn; };

const SIN_RED = 'No hay conexión con el servidor. Comprueba la cobertura o la red Wi-Fi.';

/** Petición real al servidor. Sin red (o sin respuesta a tiempo) → ApiError con status 0 */
async function peticion(path, { method = 'GET', body, form, signal, timeout } = {}) {
  let res;
  const ac = new AbortController();
  const t = timeout ? setTimeout(() => ac.abort(), timeout) : null;
  if (signal) signal.addEventListener('abort', () => ac.abort(), { once: true });
  try {
    res = await fetch(`/api${path}`, {
      method, signal: ac.signal, credentials: 'same-origin',
      headers: form ? undefined : body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
      body: form || (body !== undefined ? JSON.stringify(body) : undefined),
    });
  } catch (e) {
    if (e.name === 'AbortError' && signal?.aborted) throw e;
    throw new ApiError(0, method === 'GET' ? SIN_RED : 'Sin conexión: esta acción necesita internet. Marcar el checklist y cambiar el estado o los datos de las piezas sí se puede hacer sin conexión.');
  } finally { if (t) clearTimeout(t); }
  // El service worker responde así cuando no hay red ni copia guardada de esa pantalla
  if (res.status === 503 && res.headers.get('x-sin-conexion')) throw new ApiError(0, 'Sin conexión y sin copia guardada de esta pantalla. Ábrela una vez con conexión para tenerla disponible sin red.');
  const ct = res.headers.get('content-type') || '';
  const data = ct.includes('json') ? await res.json().catch(() => ({})) : null;
  if (res.status === 401 && !path.startsWith('/auth/login')) onUnauthorized();
  if (!res.ok) throw new ApiError(res.status, data?.error || `Error ${res.status}`, data);
  return data;
}

export async function api(path, opts = {}) {
  const method = opts.method || 'GET';
  // Cambios que se pueden hacer sin conexión: si no hay red (o hay otros pendientes, para respetar el orden) se guardan en la cola
  if (method !== 'GET' && !opts.form && encolable(method, path)) {
    if (!navigator.onLine) return encolar(method, path, opts.body);
    if (pendientes().length) { const r = encolar(method, path, opts.body); sincronizar(); return r; }
    try { return await peticion(path, { ...opts, timeout: 15000 }); } catch (e) { if (e.status === 0) return encolar(method, path, opts.body); throw e; }
  }
  const data = await peticion(path, opts);
  return method === 'GET' ? superponer(data) : data;
}
export const get = (p, o) => api(p, o);
export const post = (p, body) => api(p, { method: 'POST', body });
export const put = (p, body) => api(p, { method: 'PUT', body });
export const del = (p) => api(p, { method: 'DELETE' });

/** Envía los cambios guardados sin conexión */
export const sincronizar = () => enviarCola((method, path, body) => peticion(path, { method, body, timeout: 20000 }));

export const qs = (o) => {
  const s = new URLSearchParams(Object.entries(o).filter(([, v]) => v !== undefined && v !== null && v !== '')).toString();
  return s ? `?${s}` : '';
};
