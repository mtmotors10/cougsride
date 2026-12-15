begin;

create table if not exists public.rides (
  id uuid primary key default gen_random_uuid(),
  driver_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  origin text not null check (char_length(trim(origin)) between 1 and 100),
  destination text not null check (char_length(trim(destination)) between 1 and 100),
  departure_at timestamptz not null,
  seats smallint not null check (seats between 1 and 8),
  contribution_cents integer not null check (contribution_cents between 0 and 10000)
);

create table if not exists public.ride_requests (
  id uuid primary key default gen_random_uuid(),
  ride_id uuid not null references public.rides(id) on delete cascade,
  passenger_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'accepted', 'declined')),
  created_at timestamptz not null default now(),
  unique (ride_id, passenger_id)
);

create index if not exists rides_departure_idx on public.rides (departure_at, id);
create index if not exists rides_driver_idx on public.rides (driver_id);
create index if not exists ride_requests_passenger_idx on public.ride_requests (passenger_id);

alter table public.rides enable row level security;
alter table public.ride_requests enable row level security;
revoke all on public.rides, public.ride_requests from public, anon, authenticated;
grant select on public.rides, public.ride_requests to authenticated;
grant insert (origin, destination, departure_at, seats, contribution_cents) on public.rides to authenticated;
grant delete on public.rides to authenticated;

drop policy if exists "Signed-in users can browse rides" on public.rides;
create policy "Signed-in users can browse rides" on public.rides for select to authenticated using (true);
drop policy if exists "Drivers can post rides" on public.rides;
create policy "Drivers can post rides" on public.rides for insert to authenticated
  with check (driver_id = (select auth.uid()) and departure_at > now());
drop policy if exists "Drivers can remove their rides" on public.rides;
create policy "Drivers can remove their rides" on public.rides for delete to authenticated
  using (driver_id = (select auth.uid()));
drop policy if exists "Participants can see requests" on public.ride_requests;
create policy "Participants can see requests" on public.ride_requests for select to authenticated
  using (passenger_id = (select auth.uid()) or exists (
    select 1 from public.rides where id = ride_id and driver_id = (select auth.uid())
  ));

create or replace function public.ride_availability()
returns table (ride_id uuid, open_seats integer)
language sql stable security definer set search_path = ''
as $$
  select r.id, r.seats - count(q.id)::integer
  from public.rides r
  left join public.ride_requests q on q.ride_id = r.id and q.status = 'accepted'
  where auth.uid() is not null
  group by r.id;
$$;

create or replace function public.request_seat(ride uuid)
returns void language plpgsql security definer set search_path = ''
as $$
declare listing public.rides;
begin
  select * into listing from public.rides where id = ride for update;
  if auth.uid() is null or not found or listing.driver_id = auth.uid() or listing.departure_at <= now() then
    raise exception 'This ride is unavailable for requests.';
  end if;
  if (select count(*) from public.ride_requests where ride_id = ride and status = 'accepted') >= listing.seats then
    raise exception 'This ride is full.';
  end if;
  insert into public.ride_requests (ride_id, passenger_id) values (ride, auth.uid());
end;
$$;

create or replace function public.decide_request(request uuid, decision text)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  booking public.ride_requests;
  listing public.rides;
begin
  select * into booking from public.ride_requests where id = request;
  select * into listing from public.rides where id = booking.ride_id for update;
  if auth.uid() is null or not found or listing.driver_id <> auth.uid() then
    raise exception 'Only the driver can decide this request.';
  end if;
  if decision is null or decision not in ('accepted', 'declined') then
    raise exception 'Choose accept or decline.';
  end if;
  if decision = 'accepted' then
    if listing.departure_at <= now() then raise exception 'This ride has already departed.'; end if;
    if (select count(*) from public.ride_requests where ride_id = listing.id and status = 'accepted') >= listing.seats then
      raise exception 'There are no seats left.';
    end if;
  end if;
  update public.ride_requests set status = decision where id = request and status = 'pending';
  if not found then raise exception 'This request has already been decided.'; end if;
end;
$$;

create or replace function public.edit_ride(ride uuid, new_origin text, new_destination text,
  new_departure timestamptz, new_seats smallint, new_contribution integer)
returns void language plpgsql security definer set search_path = ''
as $$
declare listing public.rides;
begin
  select * into listing from public.rides where id = ride for update;
  if auth.uid() is null or not found or listing.driver_id <> auth.uid() then
    raise exception 'Only the driver can edit this ride.';
  end if;
  if new_departure <= now() then raise exception 'Choose a future departure.'; end if;
  if new_seats < (select count(*) from public.ride_requests where ride_id = ride and status = 'accepted') then
    raise exception 'Seats cannot be reduced below accepted requests.';
  end if;
  update public.rides set origin = new_origin, destination = new_destination, departure_at = new_departure,
    seats = new_seats, contribution_cents = new_contribution where id = ride;
end;
$$;

revoke all on function public.ride_availability() from public, anon;
revoke all on function public.request_seat(uuid) from public, anon;
revoke all on function public.decide_request(uuid, text) from public, anon;
revoke all on function public.edit_ride(uuid, text, text, timestamptz, smallint, integer) from public, anon;
grant execute on function public.ride_availability() to authenticated;
grant execute on function public.request_seat(uuid) to authenticated;
grant execute on function public.decide_request(uuid, text) to authenticated;
grant execute on function public.edit_ride(uuid, text, text, timestamptz, smallint, integer) to authenticated;

commit;
