-- ============================================================================
-- NIA Panel · esquema de base de datos (Supabase / PostgreSQL)
--
-- Un solo proyecto de Supabase sirve a TODOS los clientes de NIA.
-- Cada negocio ve solo sus propios datos gracias a Row Level Security (RLS).
--
-- Cómo usarlo: Supabase → SQL Editor → pega este archivo completo → Run.
-- Es seguro volver a ejecutarlo (usa "if not exists" / "or replace").
-- ============================================================================

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- Tablas
-- ---------------------------------------------------------------------------

create table if not exists public.businesses (
  id          uuid primary key default gen_random_uuid(),
  name        text not null check (char_length(name) between 1 and 80),
  rubro       text not null default 'cafeteria' check (rubro in ('cafeteria', 'barberia', 'optica', 'tienda')),
  phone       text check (phone is null or char_length(phone) <= 30),
  address     text check (address is null or char_length(address) <= 160),
  order_seq   integer not null default 0,
  created_at  timestamptz not null default now()
);

-- Si la tabla ya existía de una versión anterior, actualiza la lista de rubros permitidos.
alter table public.businesses drop constraint if exists businesses_rubro_check;
alter table public.businesses add constraint businesses_rubro_check
  check (rubro in ('cafeteria', 'barberia', 'optica', 'tienda'));

create table if not exists public.members (
  business_id uuid not null references public.businesses (id) on delete cascade,
  user_id     uuid not null references auth.users (id) on delete cascade,
  role        text not null default 'owner' check (role in ('owner', 'staff')),
  created_at  timestamptz not null default now(),
  primary key (business_id, user_id)
);
create index if not exists members_user_idx on public.members (user_id);

create table if not exists public.products (
  id          uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  name        text not null check (char_length(name) between 1 and 80),
  category    text not null default 'General' check (char_length(category) between 1 and 40),
  price       integer not null check (price between 0 and 100000000),
  description text check (description is null or char_length(description) <= 280),
  sold_out    boolean not null default false,
  created_at  timestamptz not null default now()
);
create index if not exists products_business_idx on public.products (business_id);

create table if not exists public.customers (
  id          uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  name        text not null check (char_length(name) between 1 and 80),
  phone       text check (phone is null or char_length(phone) <= 30),
  notes       text check (notes is null or char_length(notes) <= 500),
  created_at  timestamptz not null default now()
);
create index if not exists customers_business_idx on public.customers (business_id);

create table if not exists public.orders (
  id             uuid primary key default gen_random_uuid(),
  business_id    uuid not null references public.businesses (id) on delete cascade,
  number         integer not null default 0,
  customer_id    uuid references public.customers (id) on delete set null,
  customer_name  text check (customer_name is null or char_length(customer_name) <= 80),
  customer_phone text check (customer_phone is null or char_length(customer_phone) <= 30),
  items          jsonb not null default '[]'::jsonb check (jsonb_typeof(items) = 'array'),
  total          integer not null default 0 check (total >= 0),
  status         text not null default 'nuevo'
                 check (status in ('nuevo', 'preparando', 'listo', 'entregado', 'cancelado')),
  due_at         timestamptz,
  paid_at        timestamptz,
  payment_method text check (payment_method is null or payment_method in ('efectivo', 'debito', 'credito', 'transferencia')),
  notes          text check (notes is null or char_length(notes) <= 500),
  created_at     timestamptz not null default now()
);
create index if not exists orders_business_created_idx on public.orders (business_id, created_at desc);
create index if not exists orders_business_due_idx on public.orders (business_id, due_at);

create table if not exists public.cash_movements (
  id          uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  kind        text not null check (kind in ('ingreso', 'gasto')),
  amount      integer not null check (amount between 1 and 100000000),
  concept     text not null check (char_length(concept) between 1 and 120),
  method      text not null default 'efectivo' check (method in ('efectivo', 'debito', 'credito', 'transferencia')),
  happened_on date not null default current_date,
  created_at  timestamptz not null default now()
);
create index if not exists cash_business_day_idx on public.cash_movements (business_id, happened_on desc);

-- Reservas en línea (ver la sección "Página pública de reservas" al final).
-- Las agrega NIA con nia_activar_reservas(); el panel no puede cambiarlas.
alter table public.businesses add column if not exists slug text unique
  check (slug is null or (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(slug) between 3 and 60));
alter table public.businesses add column if not exists booking_enabled boolean not null default false;
alter table public.businesses add column if not exists schedule jsonb;
alter table public.orders add column if not exists source text not null default 'panel'
  check (source in ('panel', 'online'));
-- Huella anónima de quién reservó en línea (hash de la IP + negocio, nunca la IP): solo para frenar el spam.
alter table public.orders add column if not exists client_hash text;

-- ---------------------------------------------------------------------------
-- Funciones de apoyo para los permisos
-- ---------------------------------------------------------------------------

create or replace function public.is_member(b uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.members where business_id = b and user_id = auth.uid());
$$;

create or replace function public.is_owner(b uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.members where business_id = b and user_id = auth.uid() and role = 'owner');
$$;

-- ---------------------------------------------------------------------------
-- Pedidos: número correlativo por negocio, total recalculado en el servidor
-- a partir de las líneas (el navegador no puede mandar un total que no cuadre),
-- y el cliente asociado siempre debe ser del mismo negocio.
-- ---------------------------------------------------------------------------

create or replace function public.orders_before_write()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  item jsonb;
  qty integer;
  price integer;
  sum_total bigint := 0;
begin
  if jsonb_array_length(new.items) > 100 then
    raise exception 'Un pedido no puede tener más de 100 líneas';
  end if;

  for item in select * from jsonb_array_elements(new.items) loop
    qty := coalesce((item ->> 'qty')::integer, 0);
    price := coalesce((item ->> 'price')::integer, 0);
    if qty < 1 or qty > 999 or price < 0 or price > 100000000 then
      raise exception 'Cantidad o precio inválido en el pedido';
    end if;
    sum_total := sum_total + qty::bigint * price::bigint;
  end loop;
  if sum_total > 2000000000 then
    raise exception 'El total del pedido es demasiado alto';
  end if;
  new.total := sum_total;

  if new.customer_id is not null and not exists (
    select 1 from public.customers where id = new.customer_id and business_id = new.business_id
  ) then
    new.customer_id := null;
  end if;

  if tg_op = 'INSERT' then
    update public.businesses set order_seq = order_seq + 1
      where id = new.business_id
      returning order_seq into new.number;
  else
    new.number := old.number;
    new.business_id := old.business_id;
  end if;
  return new;
end;
$$;

drop trigger if exists orders_before_write on public.orders;
create trigger orders_before_write
  before insert or update on public.orders
  for each row execute function public.orders_before_write();

-- ---------------------------------------------------------------------------
-- Row Level Security: cada usuario solo ve el negocio al que pertenece
-- ---------------------------------------------------------------------------

alter table public.businesses     enable row level security;
alter table public.members        enable row level security;
alter table public.products       enable row level security;
alter table public.customers      enable row level security;
alter table public.orders         enable row level security;
alter table public.cash_movements enable row level security;

drop policy if exists "ver mi negocio" on public.businesses;
create policy "ver mi negocio" on public.businesses
  for select using (public.is_member(id));

drop policy if exists "dueño edita su negocio" on public.businesses;
create policy "dueño edita su negocio" on public.businesses
  for update using (public.is_owner(id)) with check (public.is_owner(id));

drop policy if exists "ver mis membresías" on public.members;
create policy "ver mis membresías" on public.members
  for select using (user_id = auth.uid() or public.is_owner(business_id));

do $$
declare t text;
begin
  foreach t in array array['products', 'customers', 'orders', 'cash_movements'] loop
    execute format('drop policy if exists "miembros leen" on public.%I', t);
    execute format('create policy "miembros leen" on public.%I for select using (public.is_member(business_id))', t);
    execute format('drop policy if exists "miembros crean" on public.%I', t);
    execute format('create policy "miembros crean" on public.%I for insert with check (public.is_member(business_id))', t);
    execute format('drop policy if exists "miembros editan" on public.%I', t);
    execute format('create policy "miembros editan" on public.%I for update using (public.is_member(business_id)) with check (public.is_member(business_id))', t);
    -- Borrar es solo para el dueño: un trabajador puede anotar y editar, pero no hacer desaparecer ventas ni gastos.
    execute format('drop policy if exists "miembros borran" on public.%I', t);
    execute format('drop policy if exists "dueño borra" on public.%I', t);
    execute format('create policy "dueño borra" on public.%I for delete using (public.is_owner(business_id))', t);
  end loop;
end $$;

-- El correlativo de pedidos solo lo mueve el trigger de pedidos, nunca el navegador.
-- Lo mismo con la página de reservas: la activa y configura NIA (es un servicio pagado).
create or replace function public.businesses_protect_seq()
returns trigger language plpgsql as $$
begin
  if current_user in ('anon', 'authenticated') then
    new.order_seq := old.order_seq;
    new.slug := old.slug;
    new.booking_enabled := old.booking_enabled;
    new.schedule := old.schedule;
  end if;
  return new;
end;
$$;

drop trigger if exists businesses_protect_seq on public.businesses;
create trigger businesses_protect_seq
  before update on public.businesses
  for each row execute function public.businesses_protect_seq();

-- ---------------------------------------------------------------------------
-- Herramienta para NIA: dar de alta un negocio nuevo
--
-- 1) Authentication → Users → "Add user" con el correo del cliente.
-- 2) SQL Editor:  select public.nia_crear_negocio('cliente@correo.cl', 'Café Zurys', 'cafeteria');
--    Rubros válidos: 'cafeteria', 'barberia', 'optica', 'tienda'.
-- Solo se puede ejecutar desde el SQL Editor (no desde el panel).
-- ---------------------------------------------------------------------------

create or replace function public.nia_crear_negocio(p_email text, p_nombre text, p_rubro text default 'cafeteria')
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_user uuid;
  v_business uuid;
begin
  select id into v_user from auth.users where lower(email) = lower(trim(p_email));
  if v_user is null then
    raise exception 'No existe un usuario con el correo %. Créalo primero en Authentication → Users.', p_email;
  end if;

  insert into public.businesses (name, rubro) values (trim(p_nombre), p_rubro)
    returning id into v_business;
  insert into public.members (business_id, user_id, role) values (v_business, v_user, 'owner');
  return v_business;
end;
$$;

-- Agregar un trabajador (rol 'staff') a un negocio que ya existe.
create or replace function public.nia_agregar_trabajador(p_email text, p_business uuid)
returns void language plpgsql security definer set search_path = public as $$
declare v_user uuid;
begin
  select id into v_user from auth.users where lower(email) = lower(trim(p_email));
  if v_user is null then
    raise exception 'No existe un usuario con el correo %.', p_email;
  end if;
  insert into public.members (business_id, user_id, role) values (p_business, v_user, 'staff')
    on conflict (business_id, user_id) do nothing;
end;
$$;

revoke execute on function public.nia_crear_negocio(text, text, text) from public, anon, authenticated;
revoke execute on function public.orders_before_write() from public, anon, authenticated;
revoke execute on function public.businesses_protect_seq() from public, anon, authenticated;
revoke execute on function public.nia_agregar_trabajador(text, uuid) from public, anon, authenticated;

-- ============================================================================
-- Página pública de reservas
--
-- El público (sin cuenta) NO puede leer ni escribir las tablas: RLS se lo impide.
-- Solo puede llamar a dos funciones, que validan todo en el servidor:
--   nia_reservas_info(slug)  → nombre del negocio, horario, servicios y horas ocupadas
--                              (solo la hora, nunca nombres ni teléfonos de otros clientes)
--   nia_reservar(...)        → crea la reserva si la hora sigue libre
--
-- Para activar la página de un cliente (desde el SQL Editor):
--   select public.nia_activar_reservas('<id del negocio>', 'optica-vision-clara');
-- Devuelve el link para compartir. Para apagarla: nia_desactivar_reservas('<id>').
-- ============================================================================

-- Categorías que se pueden reservar por rubro. Mantener igual que bookingCategories en js/rubros.js.
create or replace function public.nia_categorias_reservables(p_rubro text)
returns text[] language sql immutable set search_path = public as $$
  select case p_rubro
    when 'optica' then array['Exámenes', 'Servicios']
    when 'barberia' then array['Cortes', 'Barba', 'Color', 'Tratamientos']
    else array[]::text[]
  end;
$$;

-- Celular normalizado para comparar ("9 1234 5678" = "+56912345678"). Igual que whatsappNumber() en js/domain.js.
create or replace function public.nia_celular(p text)
returns text language sql immutable set search_path = public as $$
  select case
    when d ~ '^9[0-9]{8}$' then '56' || d
    when char_length(d) = 8 then '569' || d
    when char_length(d) >= 10 then d
    else null
  end
  from (select regexp_replace(coalesce(p, ''), '[^0-9]', '', 'g') as d) x;
$$;

-- Horario por defecto. Igual que DEFAULT_SCHEDULE en js/agenda.js. Días: "0" = domingo … "6" = sábado.
create or replace function public.nia_horario_defecto()
returns jsonb language sql immutable set search_path = public as $$
  select '{
    "slotMinutes": 30, "minNoticeMinutes": 60, "daysAhead": 14,
    "hours": {
      "0": [],
      "1": [["10:00", "13:30"], ["15:00", "19:00"]],
      "2": [["10:00", "13:30"], ["15:00", "19:00"]],
      "3": [["10:00", "13:30"], ["15:00", "19:00"]],
      "4": [["10:00", "13:30"], ["15:00", "19:00"]],
      "5": [["10:00", "13:30"], ["15:00", "19:00"]],
      "6": [["10:00", "14:00"]]
    }
  }'::jsonb;
$$;

create or replace function public.nia_minutos(p_hhmm text)
returns integer language sql immutable set search_path = public as $$
  select split_part(p_hhmm, ':', 1)::integer * 60 + split_part(p_hhmm, ':', 2)::integer;
$$;

-- Revisa que un horario tenga la forma esperada antes de guardarlo.
create or replace function public.nia_horario_valido(p jsonb)
returns boolean language plpgsql immutable set search_path = public as $$
declare
  d integer;
  r jsonb;
begin
  if jsonb_typeof(p) <> 'object' or jsonb_typeof(p -> 'hours') <> 'object' then return false; end if;
  if coalesce((p ->> 'slotMinutes')::integer, 0) not between 10 and 240 then return false; end if;
  if coalesce((p ->> 'minNoticeMinutes')::integer, -1) not between 0 and 10080 then return false; end if;
  if coalesce((p ->> 'daysAhead')::integer, 0) not between 1 and 60 then return false; end if;
  if jsonb_typeof(coalesce(p -> 'closedDays', '[]')) <> 'array' then return false; end if;
  for r in select * from jsonb_array_elements(coalesce(p -> 'closedDays', '[]')) loop
    if jsonb_typeof(r) <> 'string' or (r #>> '{}') !~ '^\d{4}-\d{2}-\d{2}$' then return false; end if;
    perform (r #>> '{}')::date; -- una fecha imposible cae en el "exception" de abajo
  end loop;
  for d in 0..6 loop
    if jsonb_typeof(coalesce(p -> 'hours' -> d::text, '[]')) <> 'array' then return false; end if;
    for r in select * from jsonb_array_elements(coalesce(p -> 'hours' -> d::text, '[]')) loop
      if jsonb_typeof(r) <> 'array' or jsonb_array_length(r) <> 2
         or (r ->> 0) !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' or (r ->> 1) !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
         or public.nia_minutos(r ->> 0) >= public.nia_minutos(r ->> 1) then
        return false;
      end if;
    end loop;
  end loop;
  return true;
exception when others then
  return false; -- por ejemplo un número que no es número
end;
$$;

-- IP del visitante según los encabezados que pasa Supabase (PostgREST), o null si no hay.
create or replace function public.nia_ip_visitante()
returns text language plpgsql stable set search_path = public as $$
begin
  return nullif(trim(split_part(current_setting('request.headers', true)::json ->> 'x-forwarded-for', ',', 1)), '');
exception when others then
  return null;
end;
$$;

-- Inicio de cada bloque en que se atiende ese día, en minutos desde la medianoche.
create or replace function public.nia_bloques(p_schedule jsonb, p_day date)
returns setof integer language sql immutable set search_path = public as $$
  select t
  from jsonb_array_elements(coalesce(p_schedule -> 'hours' -> extract(dow from p_day)::integer::text, '[]')) r,
       lateral generate_series(
         public.nia_minutos(r ->> 0),
         public.nia_minutos(r ->> 1) - (p_schedule ->> 'slotMinutes')::integer,
         (p_schedule ->> 'slotMinutes')::integer) t
  -- "closedDays": feriados y días que el local cierra, ej. ["2026-12-25", "2027-01-01"]
  where not coalesce(p_schedule -> 'closedDays', '[]'::jsonb) ? p_day::text;
$$;

-- Lo que necesita la página pública para mostrarse.
create or replace function public.nia_reservas_info(p_slug text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  b public.businesses;
  v_schedule jsonb;
begin
  select * into b from public.businesses where slug = lower(trim(p_slug)) and booking_enabled;
  if not found then
    raise exception 'No encontramos esta agenda. Revisa el link o escríbele al local.';
  end if;
  v_schedule := coalesce(b.schedule, public.nia_horario_defecto());

  return jsonb_build_object(
    'business', jsonb_build_object('name', b.name, 'phone', b.phone, 'address', b.address, 'rubro', b.rubro),
    'schedule', v_schedule,
    'services', coalesce((
      select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name, 'category', p.category, 'price', p.price, 'sold_out', false)
                       order by p.category, p.name)
      from public.products p
      where p.business_id = b.id and not p.sold_out
        and p.category = any (public.nia_categorias_reservables(b.rubro))), '[]'::jsonb),
    'busy', coalesce((
      select jsonb_agg(jsonb_build_object('due_at', o.due_at, 'status', 'nuevo'))
      from public.orders o
      where o.business_id = b.id and o.status <> 'cancelado'
        and o.due_at >= now() - interval '1 day'
        and o.due_at < now() + make_interval(days => (v_schedule ->> 'daysAhead')::integer + 1)), '[]'::jsonb));
end;
$$;

-- Crea una reserva desde la página pública. Todo se valida aquí, aunque el navegador ya lo haya hecho.
create or replace function public.nia_reservar(
  p_slug text, p_servicio uuid, p_dia date, p_hora text,
  p_nombre text, p_celular text, p_comentario text default null)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare
  c_tz constant text := 'America/Santiago'; -- hora del negocio, no la del visitante
  c_max_por_celular constant integer := 2;   -- horas futuras que puede tener tomadas un mismo celular
  c_max_ip_hora constant integer := 3;       -- reservas desde una misma conexión en una hora
  c_max_ip_dia constant integer := 6;        -- y en un día
  c_max_por_hora constant integer := 20;     -- reservas en línea por negocio en una hora (freno general)
  b public.businesses;
  v_schedule jsonb;
  v_slot integer;
  v_today date;
  v_minute integer;
  v_start timestamptz;
  v_service public.products;
  v_name text := trim(coalesce(p_nombre, ''));
  v_phone text := trim(coalesce(p_celular, ''));
  v_notes text := nullif(trim(coalesce(p_comentario, '')), '');
  v_cel text;
  v_customer uuid;
  v_order public.orders;
  v_ip text := public.nia_ip_visitante();
  v_hash text;
begin
  select * into b from public.businesses where slug = lower(trim(p_slug)) and booking_enabled;
  if not found then
    raise exception 'No encontramos esta agenda. Revisa el link o escríbele al local.';
  end if;
  v_schedule := coalesce(b.schedule, public.nia_horario_defecto());
  v_slot := (v_schedule ->> 'slotMinutes')::integer;

  if char_length(v_name) < 2 or char_length(v_name) > 80 then
    raise exception 'Escribe tu nombre.';
  end if;
  v_cel := public.nia_celular(v_phone);
  if v_cel is null or char_length(v_phone) > 30 or v_phone !~ '^[+0-9 ()-]+$' then
    raise exception 'Escribe tu celular, por ejemplo 9 1234 5678';
  end if;
  if v_notes is not null and char_length(v_notes) > 500 then
    raise exception 'El comentario es muy largo: máximo 500 letras.';
  end if;

  select * into v_service from public.products
    where id = p_servicio and business_id = b.id and not sold_out
      and category = any (public.nia_categorias_reservables(b.rubro));
  if not found then
    raise exception 'Elige qué necesitas.';
  end if;

  v_today := (now() at time zone c_tz)::date;
  if p_dia is null or coalesce(p_hora, '') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
     or p_dia < v_today or p_dia >= v_today + (v_schedule ->> 'daysAhead')::integer then
    raise exception 'Elige el día y la hora.';
  end if;
  v_minute := public.nia_minutos(p_hora);
  if not exists (select 1 from public.nia_bloques(v_schedule, p_dia) t where t = v_minute) then
    raise exception 'Esa hora está fuera del horario de atención. Elige otra.';
  end if;
  v_start := (p_dia + make_interval(mins => v_minute)) at time zone c_tz;
  if v_start < now() + make_interval(mins => (v_schedule ->> 'minNoticeMinutes')::integer) then
    raise exception 'Esa hora ya pasó o está muy encima. Elige otra.';
  end if;

  -- Recién ahora, con los datos ya validados, se bloquea el negocio hasta terminar:
  -- dos personas no pueden tomar la misma hora a la vez, y lo inválido no hace fila.
  perform 1 from public.businesses where id = b.id for update;
  v_hash := case when v_ip is null then null else md5(v_ip || ':' || b.id::text) end;

  if v_hash is not null and (
       (select count(*) from public.orders o where o.business_id = b.id and o.client_hash = v_hash
          and o.created_at > now() - interval '1 hour') >= c_max_ip_hora
    or (select count(*) from public.orders o where o.business_id = b.id and o.client_hash = v_hash
          and o.created_at > now() - interval '1 day') >= c_max_ip_dia) then
    raise exception 'Ya hiciste varias reservas seguidas. Si necesitas otra, escríbele al local.';
  end if;

  if exists (
    select 1 from public.orders o
    where o.business_id = b.id and o.status <> 'cancelado' and o.due_at is not null
      and o.due_at < v_start + make_interval(mins => v_slot)
      and o.due_at + make_interval(mins => v_slot) > v_start) then
    raise exception 'Alguien tomó esa hora recién. Elige otra, por favor.';
  end if;

  if (select count(*) from public.orders o
      where o.business_id = b.id and o.source = 'online' and o.status <> 'cancelado'
        and o.due_at >= now() and public.nia_celular(o.customer_phone) = v_cel) >= c_max_por_celular then
    raise exception 'No podemos tomar más horas con este celular. Si necesitas otra, escríbele al local.';
  end if;
  if (select count(*) from public.orders o
      where o.business_id = b.id and o.source = 'online' and o.status <> 'cancelado'
        and o.created_at > now() - interval '1 hour') >= c_max_por_hora then
    raise exception 'Hay muchas reservas en este momento. Intenta en unos minutos o escríbele al local.';
  end if;

  select id into v_customer from public.customers c
    where c.business_id = b.id and public.nia_celular(c.phone) = v_cel
    order by c.created_at limit 1;
  if v_customer is null then
    insert into public.customers (business_id, name, phone) values (b.id, v_name, v_phone)
      returning id into v_customer;
  end if;

  insert into public.orders (business_id, customer_id, customer_name, customer_phone, items, status, due_at, notes, source, client_hash)
  values (b.id, v_customer, v_name, v_phone,
          jsonb_build_array(jsonb_build_object('product_id', v_service.id, 'name', v_service.name, 'price', v_service.price, 'qty', 1)),
          'nuevo', v_start, v_notes, 'online', v_hash)
  returning * into v_order;

  return jsonb_build_object('id', v_order.id, 'due_at', v_order.due_at, 'service', v_service.name, 'customer_name', v_name);
end;
$$;

create index if not exists orders_online_created_idx on public.orders (business_id, created_at) where source = 'online';
create index if not exists orders_client_hash_idx on public.orders (business_id, client_hash, created_at) where client_hash is not null;

-- Herramientas para NIA: activar o apagar la página de reservas de un cliente.
create or replace function public.nia_activar_reservas(p_business uuid, p_slug text, p_horario jsonb default null)
returns text language plpgsql security definer set search_path = public as $$
declare
  v_slug text := lower(trim(p_slug));
  v_schedule jsonb;
begin
  if v_slug !~ '^[a-z0-9]+(-[a-z0-9]+)*$' or char_length(v_slug) not between 3 and 60 then
    raise exception 'El nombre del link solo puede tener letras sin tilde, números y guiones. Ej: optica-vision-clara';
  end if;
  select coalesce(p_horario, schedule, public.nia_horario_defecto()) into v_schedule from public.businesses where id = p_business;
  if not found then
    raise exception 'No existe un negocio con ese id.';
  end if;
  if not public.nia_horario_valido(v_schedule) then
    raise exception 'El horario no tiene el formato correcto. Copia el de nia_horario_defecto() y edítalo.';
  end if;
  update public.businesses set slug = v_slug, booking_enabled = true, schedule = v_schedule where id = p_business;
  return 'https://solucionesnia.netlify.app/panel/reservar/?n=' || v_slug;
exception when unique_violation then
  raise exception 'Ese link ya lo usa otro negocio. Prueba con otro nombre.';
end;
$$;

create or replace function public.nia_desactivar_reservas(p_business uuid)
returns void language sql security definer set search_path = public as $$
  update public.businesses set booking_enabled = false where id = p_business;
$$;

revoke execute on function public.nia_activar_reservas(uuid, text, jsonb) from public, anon, authenticated;
-- Funciones de apoyo: el público solo necesita las dos de abajo.
revoke execute on function public.nia_categorias_reservables(text) from public, anon, authenticated;
revoke execute on function public.nia_celular(text) from public, anon, authenticated;
revoke execute on function public.nia_horario_defecto() from public, anon, authenticated;
revoke execute on function public.nia_minutos(text) from public, anon, authenticated;
revoke execute on function public.nia_horario_valido(jsonb) from public, anon, authenticated;
revoke execute on function public.nia_bloques(jsonb, date) from public, anon, authenticated;
revoke execute on function public.nia_ip_visitante() from public, anon, authenticated;
revoke execute on function public.nia_desactivar_reservas(uuid) from public, anon, authenticated;
grant execute on function public.nia_reservas_info(text) to anon, authenticated;
grant execute on function public.nia_reservar(text, uuid, date, text, text, text, text) to anon, authenticated;
