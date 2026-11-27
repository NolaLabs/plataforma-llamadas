-- Plataforma de enrutamiento de llamadas — esquema inicial
-- Ejecutar en Supabase: SQL Editor → pegar → Run.

create extension if not exists "pgcrypto";

-- Comerciales (y administradores)
create table agents (
  id uuid primary key default gen_random_uuid(),
  user_id uuid unique references auth.users(id) on delete set null,
  name text not null,
  email text not null unique,
  role text not null default 'agent' check (role in ('agent','admin')),
  phone_fallback text,                          -- celular de respaldo (E.164)
  status text not null default 'offline' check (status in ('available','paused','offline')),
  in_call boolean not null default false,
  last_seen_at timestamptz,                     -- heartbeat de la consola
  last_assigned_at timestamptz,                 -- para reparto equitativo
  hold_message text,                            -- si es null se usa el mensaje por defecto con su nombre
  active boolean not null default true,
  created_at timestamptz not null default now()
);

-- Números del negocio (los de la pauta) y el número virtual al que se desvían
create table business_lines (
  id uuid primary key default gen_random_uuid(),
  label text not null,                          -- ej. "312 Cristian - Campaña búsqueda"
  public_number text,                           -- número que aparece en el anuncio
  virtual_number text not null unique,          -- número del proveedor (E.164) que recibe la llamada
  campaign text,
  created_at timestamptz not null default now()
);

-- Clientes finales (quienes llaman)
create table customers (
  id uuid primary key default gen_random_uuid(),
  phone_e164 text not null unique,
  name text,
  vehicle text,
  notes text,
  assigned_agent_id uuid references agents(id) on delete set null,
  assigned_at timestamptz,
  created_at timestamptz not null default now()
);

-- Cada llamada (entrante o saliente)
create table calls (
  id uuid primary key default gen_random_uuid(),
  twilio_call_sid text unique,
  direction text not null default 'inbound' check (direction in ('inbound','outbound')),
  customer_id uuid references customers(id) on delete set null,
  line_id uuid references business_lines(id) on delete set null,
  from_number text,
  to_number text,
  agent_id uuid references agents(id) on delete set null,   -- quien la atendió (o a quien quedó la tarea)
  status text not null default 'ringing'
    check (status in ('ringing','queued','answered','completed','missed','voicemail','abandoned')),
  routing_reason text,                          -- sticky | new | fallback | after_hours | no_agents | sticky_busy
  started_at timestamptz not null default now(),
  answered_at timestamptz,
  ended_at timestamptz,
  duration_seconds int,
  voicemail_url text,
  recording_url text
);
create index calls_started_at_idx on calls (started_at desc);
create index calls_customer_idx on calls (customer_id, started_at desc);
create index calls_agent_idx on calls (agent_id, started_at desc);

-- Intentos de timbrado por comercial (para métrica "no contestadas")
create table call_attempts (
  id uuid primary key default gen_random_uuid(),
  call_id uuid not null references calls(id) on delete cascade,
  agent_id uuid not null references agents(id) on delete cascade,
  result text not null check (result in ('answered','no_answer','held')),
  single_ring boolean not null default true,    -- false si sonó a varios a la vez
  created_at timestamptz not null default now()
);
create index call_attempts_agent_idx on call_attempts (agent_id, created_at desc);

-- Nota post-llamada
create table call_notes (
  id uuid primary key default gen_random_uuid(),
  call_id uuid not null references calls(id) on delete cascade,
  agent_id uuid references agents(id) on delete set null,
  outcome text not null check (outcome in ('venta','cotizado','seguimiento','no_interesado','equivocado','otro')),
  part_requested text,
  vehicle text,
  quoted_price numeric,
  follow_up_at timestamptz,
  notes text,
  created_at timestamptz not null default now()
);
create index call_notes_call_idx on call_notes (call_id);

-- Llamadas por devolver
create table callbacks (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references customers(id) on delete cascade,
  agent_id uuid references agents(id) on delete set null,   -- null = sin asignar (lo ve el admin)
  source_call_id uuid references calls(id) on delete set null,
  reason text,                                  -- missed | voicemail | after_hours | follow_up
  due_at timestamptz not null default now(),
  status text not null default 'pendiente' check (status in ('pendiente','hecho','cancelado')),
  done_call_id uuid references calls(id) on delete set null,
  created_at timestamptz not null default now(),
  done_at timestamptz
);
create index callbacks_agent_status_idx on callbacks (agent_id, status);

-- Configuración (una sola fila, id = 1)
create table settings (
  id int primary key default 1 check (id = 1),
  distribution_mode text not null default 'round_robin' check (distribution_mode in ('simultaneous','round_robin')),
  sticky_fallback text not null default 'next_agent' check (sticky_fallback in ('next_agent','voicemail')),
  ring_timeout_s int not null default 20,
  max_hold_s int not null default 120,
  presence_ttl_s int not null default 60,
  timezone text not null default 'America/Bogota',
  -- [inicio, fin] en hora local por día (0 = domingo). null = cerrado
  business_hours jsonb not null default '{"0":null,"1":["08:00","18:00"],"2":["08:00","18:00"],"3":["08:00","18:00"],"4":["08:00","18:00"],"5":["08:00","18:00"],"6":["08:00","13:00"]}',
  welcome_message text,                         -- opcional, se dice antes de timbrar
  after_hours_message text not null default 'Gracias por llamar. En este momento estamos fuera de horario. Deja tu mensaje después del tono y te devolvemos la llamada.',
  no_agents_message text not null default 'Gracias por llamar. Todos nuestros asesores están ocupados. Deja tu mensaje después del tono y te devolvemos la llamada lo antes posible.',
  updated_at timestamptz not null default now()
);
insert into settings (id) values (1);

-- Seguridad: todo el acceso pasa por la API del servidor (service role).
-- Se activa RLS sin políticas para que la clave pública no pueda leer nada.
alter table agents enable row level security;
alter table business_lines enable row level security;
alter table customers enable row level security;
alter table calls enable row level security;
alter table call_attempts enable row level security;
alter table call_notes enable row level security;
alter table callbacks enable row level security;
alter table settings enable row level security;

-- Permisos para la clave service_role (el servidor). En proyectos nuevos de Supabase
-- las tablas creadas por SQL no se exponen automáticamente a la Data API.
grant usage on schema public to service_role;
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;
alter default privileges in schema public grant all on tables to service_role;
alter default privileges in schema public grant all on sequences to service_role;
