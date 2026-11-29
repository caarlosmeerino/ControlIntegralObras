-- Subfases dentro de cada fase (p. ej. Fabricación y Montaje en obra), con sus fechas
CREATE TABLE IF NOT EXISTS subfases (
  id            serial PRIMARY KEY,
  etapa_id      integer NOT NULL REFERENCES etapas(id) ON DELETE CASCADE,
  orden         integer NOT NULL DEFAULT 1,
  nombre        text NOT NULL,
  tipo          text NOT NULL DEFAULT 'otro' CHECK (tipo IN ('fabricacion','montaje','otro')),
  fecha_inicio  date,
  fecha_fin     date,
  completada    boolean NOT NULL DEFAULT false,
  completada_en timestamptz
);
CREATE INDEX IF NOT EXISTS subfases_etapa_idx ON subfases(etapa_id);

-- Las tareas del checklist pueden ir en una subfase
ALTER TABLE etapa_tareas ADD COLUMN IF NOT EXISTS subfase_id integer REFERENCES subfases(id) ON DELETE CASCADE;

-- Piezas que llevan otras piezas dentro del despiece de la obra
ALTER TABLE piezas ADD COLUMN IF NOT EXISTS padre_id integer REFERENCES piezas(id) ON DELETE CASCADE;
CREATE INDEX IF NOT EXISTS piezas_padre_idx ON piezas(padre_id);

-- Piezas propias del registro compuestas por otras (p. ej. viga + pletinas)
CREATE TABLE IF NOT EXISTS catalogo_componentes (
  id        serial PRIMARY KEY,
  padre_id  integer NOT NULL REFERENCES catalogo_piezas(id) ON DELETE CASCADE,
  hijo_id   integer NOT NULL REFERENCES catalogo_piezas(id) ON DELETE CASCADE,
  orden     integer NOT NULL DEFAULT 1,
  cantidad  numeric(10,2) NOT NULL DEFAULT 1,
  medida    numeric(10,3) NOT NULL DEFAULT 0   -- m o m² de cada unidad cuando el componente va por medida
);
CREATE INDEX IF NOT EXISTS catalogo_componentes_padre_idx ON catalogo_componentes(padre_id);

-- Plantillas de obra: fases, subfases, checklist y despiece para reutilizar
CREATE TABLE IF NOT EXISTS plantillas (
  id             serial PRIMARY KEY,
  propietario_id integer NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  nombre         text NOT NULL,
  descripcion    text NOT NULL DEFAULT '',
  datos          jsonb NOT NULL,
  creado_en      timestamptz NOT NULL DEFAULT now(),
  actualizado_en timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS plantillas_propietario_idx ON plantillas(propietario_id);
