-- Projektdatenbank S3E: Grundschema
CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE employees (
  id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  odoo_employee_id      integer UNIQUE,
  name                  text NOT NULL,
  email                 text UNIQUE,
  phone                 text,
  role                  text NOT NULL DEFAULT 'monteur'
                        CHECK (role IN ('monteur', 'bauleitung', 'management', 'admin')),
  trade                 text CHECK (trade IN ('elektriker', 'partiefuehrer', 'lehrling', 'helfer')),
  report_required       boolean NOT NULL DEFAULT true,
  locked                boolean NOT NULL DEFAULT false,
  password_hash         text,
  must_change_password  boolean NOT NULL DEFAULT true,
  session_version       integer NOT NULL DEFAULT 1,
  last_login_at         timestamptz,
  created_at            timestamptz NOT NULL DEFAULT now(),
  updated_at            timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE projects (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  odoo_project_id  integer UNIQUE NOT NULL,
  name             text NOT NULL,
  customer_name    text,
  customer_email   text,
  address          text,
  lat              double precision,
  lng              double precision,
  odoo_company_id  integer,
  active           boolean NOT NULL DEFAULT true,
  synced_at        timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE work_sessions (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id         uuid NOT NULL REFERENCES employees(id),
  project_id          uuid NOT NULL REFERENCES projects(id),
  started_at          timestamptz NOT NULL DEFAULT now(),
  start_lat           double precision,
  start_lng           double precision,
  start_accuracy_m    double precision,
  start_distance_m    double precision,
  start_flagged       boolean NOT NULL DEFAULT false,
  ended_at            timestamptz,
  end_lat             double precision,
  end_lng             double precision,
  end_accuracy_m      double precision,
  end_distance_m      double precision,
  end_flagged         boolean NOT NULL DEFAULT false,
  break_minutes       integer NOT NULL DEFAULT 0,
  odoo_attendance_id  integer,
  odoo_timesheet_id   integer,
  created_at          timestamptz NOT NULL DEFAULT now(),
  CHECK (ended_at IS NULL OR ended_at > started_at)
);
-- Pro Mitarbeiter höchstens ein offener Einsatz
CREATE UNIQUE INDEX work_sessions_one_open ON work_sessions(employee_id) WHERE ended_at IS NULL;
CREATE INDEX work_sessions_project ON work_sessions(project_id, started_at);

CREATE TABLE breaks (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  work_session_id   uuid NOT NULL REFERENCES work_sessions(id) ON DELETE CASCADE,
  started_at        timestamptz,
  ended_at          timestamptz,
  duration_minutes  integer NOT NULL CHECK (duration_minutes > 0)
);

CREATE TABLE reports (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  work_session_id  uuid NOT NULL UNIQUE REFERENCES work_sessions(id) ON DELETE CASCADE,
  text             text NOT NULL,
  created_at       timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE material_bookings (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  work_session_id  uuid REFERENCES work_sessions(id),
  project_id       uuid NOT NULL REFERENCES projects(id),
  employee_id      uuid NOT NULL REFERENCES employees(id),
  odoo_product_id  integer,
  free_text        text,
  quantity         numeric(12, 3) NOT NULL CHECK (quantity > 0),
  uom              text,
  created_at       timestamptz NOT NULL DEFAULT now(),
  CHECK (odoo_product_id IS NOT NULL OR free_text IS NOT NULL)
);

CREATE TABLE audit_log (
  id           bigserial PRIMARY KEY,
  actor_id     uuid REFERENCES employees(id),
  action       text NOT NULL,
  target_type  text,
  target_id    text,
  details      jsonb,
  created_at   timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE sync_log (
  id           bigserial PRIMARY KEY,
  direction    text NOT NULL CHECK (direction IN ('from_odoo', 'to_odoo')),
  entity       text NOT NULL,
  entity_id    text,
  status       text NOT NULL CHECK (status IN ('ok', 'error', 'skipped')),
  message      text,
  created_at   timestamptz NOT NULL DEFAULT now()
);
