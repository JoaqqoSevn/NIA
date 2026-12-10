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
create or replace function public.businesses_protect_seq()
returns trigger language plpgsql as $$
begin
  if current_user in ('anon', 'authenticated') then
    new.order_seq := old.order_seq;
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
--    Rubros válidos: 'cafeteria', 'barberia', 'tienda'.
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
