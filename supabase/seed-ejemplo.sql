-- Datos iniciales. Reemplazar con los datos reales del cliente.
-- 1) Primero crear cada usuario en Supabase → Authentication → Users → "Add user"
--    (correo + contraseña, marcar "Auto confirm user").
-- 2) Luego ejecutar esto (enlaza el usuario de auth con su ficha de comercial):

insert into agents (user_id, name, email, role)
select id, 'Cristian', email, 'admin' from auth.users where email = 'cristian@ejemplo.com';

insert into agents (user_id, name, email, role)
select id, 'Laura', email, 'agent' from auth.users where email = 'laura@ejemplo.com';

-- (repetir por cada comercial)

-- Números de la pauta → número virtual al que se desvían
insert into business_lines (label, public_number, virtual_number, campaign) values
  ('312 · Campaña principal', '+57312XXXXXXX', '+57XXXXXXXXXX', 'Búsqueda autopartes'),
  ('313 · Campaña secundaria', '+57313XXXXXXX', '+57XXXXXXXXXX', 'Otra');
-- Nota: si ambos números se desvían al MISMO número virtual, la línea no se puede distinguir.
-- Para medir por campaña, usar un número virtual por cada número de la pauta.

-- Ajustes (opcional; ya hay valores por defecto)
update settings set
  distribution_mode = 'round_robin',     -- o 'simultaneous'
  sticky_fallback   = 'next_agent',      -- o 'voicemail'
  ring_timeout_s    = 20,
  max_hold_s        = 120
where id = 1;
