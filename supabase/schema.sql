create extension if not exists btree_gist with schema extensions;
create extension if not exists pgcrypto with schema extensions;

create table if not exists public.studio_owners (
  user_id uuid primary key references auth.users(id) on delete cascade
);

create table if not exists public.studio_config (
  id boolean primary key default true check (id),
  name text not null,
  subtitle text not null,
  whatsapp text not null,
  instagram text not null,
  address text not null,
  opening_time time not null,
  closing_time time not null,
  updated_at timestamptz not null default now(),
  constraint studio_hours_valid check (opening_time < closing_time)
);

create table if not exists public.services (
  id text primary key,
  name text not null,
  category text not null,
  price numeric(10, 2) not null check (price >= 0),
  duration integer not null check (duration >= 15 and duration % 15 = 0),
  description text not null default '',
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.bookings (
  id uuid primary key default gen_random_uuid(),
  service_id text references public.services(id) on delete set null,
  service_name text not null,
  customer_name text not null,
  customer_phone text not null,
  appointment_date date not null,
  appointment_time time not null,
  duration integer not null check (duration >= 15),
  price numeric(10, 2) not null check (price >= 0),
  status text not null default 'pending' check (status in ('pending', 'confirmed', 'cancelled')),
  manage_token_hash bytea not null,
  starts_at timestamp without time zone generated always as (appointment_date + appointment_time) stored,
  ends_at timestamp without time zone generated always as (appointment_date + appointment_time + make_interval(mins => duration)) stored,
  created_at timestamptz not null default now(),
  constraint no_overlapping_active_bookings
    exclude using gist (tsrange(starts_at, ends_at, '[)') with &&)
    where (status <> 'cancelled')
);

create or replace function public.is_studio_owner()
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public, auth, pg_temp
as $$
  select exists (
    select 1 from public.studio_owners where user_id = auth.uid()
  );
$$;

revoke all on function public.is_studio_owner() from public;
grant execute on function public.is_studio_owner() to anon, authenticated;

alter table public.studio_owners enable row level security;
alter table public.studio_config enable row level security;
alter table public.services enable row level security;
alter table public.bookings enable row level security;

drop policy if exists studio_owners_read_self on public.studio_owners;
create policy studio_owners_read_self on public.studio_owners
  for select to authenticated using (user_id = auth.uid());

drop policy if exists studio_config_public_read on public.studio_config;
create policy studio_config_public_read on public.studio_config
  for select to anon, authenticated using (true);
drop policy if exists studio_config_owner_update on public.studio_config;
create policy studio_config_owner_update on public.studio_config
  for update to authenticated using (public.is_studio_owner())
  with check (public.is_studio_owner());

drop policy if exists services_public_read on public.services;
create policy services_public_read on public.services
  for select to anon, authenticated using (is_active or public.is_studio_owner());
drop policy if exists services_owner_insert on public.services;
create policy services_owner_insert on public.services
  for insert to authenticated with check (public.is_studio_owner());
drop policy if exists services_owner_update on public.services;
create policy services_owner_update on public.services
  for update to authenticated using (public.is_studio_owner())
  with check (public.is_studio_owner());
drop policy if exists services_owner_delete on public.services;
create policy services_owner_delete on public.services
  for delete to authenticated using (public.is_studio_owner());

drop policy if exists bookings_owner_read on public.bookings;
create policy bookings_owner_read on public.bookings
  for select to authenticated using (public.is_studio_owner());
drop policy if exists bookings_owner_update on public.bookings;
create policy bookings_owner_update on public.bookings
  for update to authenticated using (public.is_studio_owner())
  with check (public.is_studio_owner());

grant select on public.studio_config, public.services to anon, authenticated;
grant update on public.studio_config to authenticated;
grant insert, update, delete on public.services to authenticated;
grant select, update on public.bookings to authenticated;
grant select on public.studio_owners to authenticated;

insert into public.studio_config (id, name, subtitle, whatsapp, instagram, address, opening_time, closing_time)
values (true, 'Bruna Ramos Beauty Studio', 'Cabeleireira • Manicure • Pedicure', '5511964972025', '@brunaramoscabeleireira', 'Rua Luigi Caruso, 16 - Jd São Noberto', '09:00', '18:00')
on conflict (id) do nothing;

insert into public.services (id, name, category, price, duration, description)
values
  ('corte-escova', 'Corte + escova', 'Cabelo', 90, 90, 'Corte personalizado e finalização com escova.'),
  ('coloracao', 'Coloração', 'Cabelo', 180, 150, 'Cor e brilho com atendimento personalizado.'),
  ('manicure', 'Manicure', 'Pedicure / Unhas', 40, 60, 'Cuidado completo para suas unhas.'),
  ('pedicure', 'Pedicure', 'Pedicure / Unhas', 45, 60, 'Um momento de cuidado para os seus pés.'),
  ('combo-beleza', 'Combo beleza', 'Combos', 115, 150, 'Manicure e pedicure para sair renovada.')
on conflict (id) do nothing;

create or replace function public.get_busy_slots(p_date date)
returns table (appointment_time time, duration integer)
language sql
stable
security definer
set search_path = pg_catalog, public, pg_temp
as $$
  select b.appointment_time, b.duration
  from public.bookings b
  where b.appointment_date = p_date and b.status <> 'cancelled'
  order by b.appointment_time;
$$;

create or replace function public.create_booking(
  p_service_id text,
  p_customer_name text,
  p_customer_phone text,
  p_appointment_date date,
  p_appointment_time time
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, extensions, pg_temp
as $$
declare
  v_service public.services%rowtype;
  v_config public.studio_config%rowtype;
  v_token text;
  v_booking_id uuid;
  v_start timestamp without time zone;
begin
  if length(trim(coalesce(p_customer_name, ''))) not between 1 and 80
     or length(trim(coalesce(p_customer_phone, ''))) not between 8 and 20 then
    raise exception 'INVALID_CUSTOMER_DETAILS';
  end if;
  if p_appointment_date < (now() at time zone 'America/Sao_Paulo')::date
     or extract(isodow from p_appointment_date) = 7
     or extract(second from p_appointment_time) <> 0
     or mod(extract(hour from p_appointment_time)::integer * 60 + extract(minute from p_appointment_time)::integer, 30) <> 0 then
    raise exception 'INVALID_APPOINTMENT_TIME';
  end if;

  select * into v_service from public.services where id = p_service_id and is_active;
  if not found then raise exception 'SERVICE_UNAVAILABLE'; end if;
  select * into v_config from public.studio_config where id = true;
  if not found then raise exception 'STUDIO_NOT_CONFIGURED'; end if;

  v_start := p_appointment_date + p_appointment_time;
  if v_start <= (now() at time zone 'America/Sao_Paulo')
     or p_appointment_time < v_config.opening_time
     or v_start + make_interval(mins => v_service.duration) > p_appointment_date + v_config.closing_time then
    raise exception 'OUTSIDE_BUSINESS_HOURS';
  end if;

  v_token := encode(extensions.gen_random_bytes(32), 'hex');
  insert into public.bookings (
    service_id, service_name, customer_name, customer_phone, appointment_date,
    appointment_time, duration, price, manage_token_hash
  ) values (
    v_service.id, v_service.name, trim(p_customer_name), trim(p_customer_phone),
    p_appointment_date, p_appointment_time, v_service.duration, v_service.price,
    extensions.digest(convert_to(v_token, 'UTF8'), 'sha256')
  )
  returning id into v_booking_id;

  return jsonb_build_object('id', v_booking_id, 'manage_token', v_token);
exception
  when exclusion_violation then raise exception 'SLOT_TAKEN';
end;
$$;

create or replace function public.cancel_my_booking(p_booking_id uuid, p_manage_token text)
returns boolean
language plpgsql
security definer
set search_path = pg_catalog, public, extensions, pg_temp
as $$
begin
  update public.bookings
  set status = 'cancelled'
  where id = p_booking_id
    and status <> 'cancelled'
    and manage_token_hash = extensions.digest(convert_to(coalesce(p_manage_token, ''), 'UTF8'), 'sha256');
  return found;
end;
$$;

create or replace function public.reschedule_my_booking(
  p_booking_id uuid,
  p_manage_token text,
  p_customer_name text,
  p_customer_phone text,
  p_appointment_date date,
  p_appointment_time time
)
returns boolean
language plpgsql
security definer
set search_path = pg_catalog, public, extensions, pg_temp
as $$
declare
  v_booking public.bookings%rowtype;
  v_config public.studio_config%rowtype;
  v_start timestamp without time zone;
begin
  if length(trim(coalesce(p_customer_name, ''))) not between 1 and 80
     or length(trim(coalesce(p_customer_phone, ''))) not between 8 and 20 then
    raise exception 'INVALID_CUSTOMER_DETAILS';
  end if;
  select * into v_booking
  from public.bookings
  where id = p_booking_id
    and status <> 'cancelled'
    and manage_token_hash = extensions.digest(convert_to(coalesce(p_manage_token, ''), 'UTF8'), 'sha256')
  for update;
  if not found then return false; end if;

  select * into v_config from public.studio_config where id = true;
  v_start := p_appointment_date + p_appointment_time;
  if p_appointment_date < (now() at time zone 'America/Sao_Paulo')::date
     or extract(isodow from p_appointment_date) = 7
     or extract(second from p_appointment_time) <> 0
     or mod(extract(hour from p_appointment_time)::integer * 60 + extract(minute from p_appointment_time)::integer, 30) <> 0
     or v_start <= (now() at time zone 'America/Sao_Paulo')
     or p_appointment_time < v_config.opening_time
     or v_start + make_interval(mins => v_booking.duration) > p_appointment_date + v_config.closing_time then
    raise exception 'INVALID_APPOINTMENT_TIME';
  end if;

  update public.bookings
  set appointment_date = p_appointment_date,
      appointment_time = p_appointment_time,
      customer_name = trim(p_customer_name),
      customer_phone = trim(p_customer_phone),
      status = 'pending'
  where id = p_booking_id;
  return true;
exception
  when exclusion_violation then raise exception 'SLOT_TAKEN';
end;
$$;

revoke all on function public.get_busy_slots(date) from public;
revoke all on function public.create_booking(text, text, text, date, time) from public;
revoke all on function public.cancel_my_booking(uuid, text) from public;
revoke all on function public.reschedule_my_booking(uuid, text, text, text, date, time) from public;
grant execute on function public.get_busy_slots(date) to anon, authenticated;
grant execute on function public.create_booking(text, text, text, date, time) to anon, authenticated;
grant execute on function public.cancel_my_booking(uuid, text) to anon, authenticated;
grant execute on function public.reschedule_my_booking(uuid, text, text, text, date, time) to anon, authenticated;
