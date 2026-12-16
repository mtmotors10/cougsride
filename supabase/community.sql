begin;

alter table public.rides add column if not exists vehicle text check (char_length(trim(vehicle)) between 1 and 80);
alter table public.rides add column if not exists completed_at timestamptz;

create table if not exists public.student_access (
  user_id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  status text not null default 'pending' check (status in ('pending', 'approved', 'demo')),
  requested_at timestamptz not null default now()
);
alter table public.student_access enable row level security;
revoke all on public.student_access from public, anon, authenticated;
grant select (user_id, status) on public.student_access to authenticated;
drop policy if exists "Users see their access status" on public.student_access;
create policy "Users see their access status" on public.student_access for select to authenticated using (user_id = (select auth.uid()));

insert into public.student_access (user_id, email, status)
select id, email, 'demo' from auth.users
where email in ('cougsride.driver@example.net', 'cougsride.passenger@example.net')
on conflict (user_id) do nothing;

create or replace function public.has_ride_access()
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.student_access a join auth.users u on u.id = a.user_id
    where a.user_id = auth.uid() and a.email = u.email and a.status in ('approved', 'demo')
  );
$$;

create or replace function public.request_student_access()
returns void language plpgsql security definer set search_path = ''
as $$
declare school_email text;
begin
  select email into school_email from auth.users where id = auth.uid();
  if school_email is null or lower(split_part(school_email, '@', 2)) <> 'wsu.edu' then
    raise exception 'Sign up with your @wsu.edu address to request access.';
  end if;
  insert into public.student_access (user_id, email) values (auth.uid(), school_email)
  on conflict (user_id) do update
    set email = excluded.email, status = 'pending', requested_at = now()
    where student_access.email <> excluded.email;
end;
$$;

drop policy if exists "Signed-in users can browse rides" on public.rides;
create policy "Signed-in users can browse rides" on public.rides for select to authenticated using ((select public.has_ride_access()));
drop policy if exists "Drivers can post rides" on public.rides;
create policy "Drivers can post rides" on public.rides for insert to authenticated
  with check ((select public.has_ride_access()) and driver_id = (select auth.uid()) and departure_at > now() and vehicle is not null);
drop policy if exists "Drivers can remove their rides" on public.rides;
create policy "Drivers can remove their rides" on public.rides for delete to authenticated
  using ((select public.has_ride_access()) and driver_id = (select auth.uid()) and completed_at is null);
drop policy if exists "Participants can see requests" on public.ride_requests;
create policy "Participants can see requests" on public.ride_requests for select to authenticated
  using ((select public.has_ride_access()) and (passenger_id = (select auth.uid()) or exists (
    select 1 from public.rides where id = ride_id and driver_id = (select auth.uid())
  )));
grant insert (vehicle) on public.rides to authenticated;


create table if not exists public.ride_ratings (
  booking_id uuid not null references public.ride_requests(id) on delete cascade,
  reviewer_id uuid not null references auth.users(id) on delete cascade,
  subject_id uuid not null references auth.users(id) on delete cascade,
  stars smallint not null check (stars between 1 and 5),
  primary key (booking_id, reviewer_id)
);
alter table public.ride_ratings enable row level security;
revoke all on public.ride_ratings from public, anon, authenticated;
grant select (booking_id, reviewer_id, stars) on public.ride_ratings to authenticated;
drop policy if exists "Reviewers see their own submissions" on public.ride_ratings;
create policy "Reviewers see their own submissions" on public.ride_ratings for select to authenticated
  using ((select public.has_ride_access()) and reviewer_id = (select auth.uid()));

create or replace function public.complete_ride(ride uuid)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  if not public.has_ride_access() then raise exception 'Ride access is required.'; end if;
  update public.rides set completed_at = now()
  where id = ride and driver_id = auth.uid() and departure_at <= now() and completed_at is null;
  if not found then raise exception 'Only the driver can complete a ride after departure.'; end if;
end;
$$;

create or replace function public.rate_rider(booking uuid, score smallint)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  reviewer uuid := auth.uid();
  recipient uuid;
begin
  if not public.has_ride_access() then raise exception 'Ride access is required.'; end if;
  select case when reviewer = r.driver_id then q.passenger_id else r.driver_id end into recipient
  from public.ride_requests q join public.rides r on r.id = q.ride_id
  where q.id = booking and q.status = 'accepted' and r.completed_at is not null
    and reviewer in (r.driver_id, q.passenger_id);
  if not found then raise exception 'Only participants can rate each other after a completed ride.'; end if;
  insert into public.ride_ratings (booking_id, reviewer_id, subject_id, stars)
    values (booking, reviewer, recipient, score);
end;
$$;

create or replace function public.rider_profiles()
returns table (user_id uuid, display_name text, average_stars numeric, rating_count bigint)
language sql stable security definer set search_path = ''
as $$
  select u.id, left(coalesce(nullif(trim(u.raw_user_meta_data->>'display_name'), ''), 'CougsRide member'), 70),
    round(avg(rr.stars), 1), count(rr.stars)
  from auth.users u join public.student_access a on a.user_id = u.id
  left join public.ride_ratings rr on rr.subject_id = u.id
  where public.has_ride_access() and a.email = u.email and a.status in ('approved', 'demo')
  group by u.id;
$$;

revoke all on function public.has_ride_access(), public.request_student_access(),
  public.complete_ride(uuid), public.rate_rider(uuid, smallint), public.rider_profiles() from public, anon;
grant execute on function public.has_ride_access(), public.request_student_access(),
  public.complete_ride(uuid), public.rate_rider(uuid, smallint), public.rider_profiles() to authenticated;

create or replace function public.ride_availability()
returns table (ride_id uuid, open_seats integer)
language sql stable security definer set search_path = ''
as $$
  select r.id, r.seats - count(q.id)::integer
  from public.rides r
  left join public.ride_requests q on q.ride_id = r.id and q.status = 'accepted'
  where public.has_ride_access()
  group by r.id;
$$;

create or replace function public.request_seat(ride uuid)
returns void language plpgsql security definer set search_path = ''
as $$
declare listing public.rides;
begin
  if not public.has_ride_access() then raise exception 'Ride access is required.'; end if;
  select * into listing from public.rides where id = ride for update;
  if auth.uid() is null or not found or listing.driver_id = auth.uid() or (listing.departure_at <= now() or listing.completed_at is not null) then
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
  if not public.has_ride_access() then raise exception 'Ride access is required.'; end if;
  select * into booking from public.ride_requests where id = request;
  select * into listing from public.rides where id = booking.ride_id for update;
  if auth.uid() is null or not found or listing.driver_id <> auth.uid() or listing.completed_at is not null then
    raise exception 'Only the driver can decide this request.';
  end if;
  if decision is null or decision not in ('accepted', 'declined') then
    raise exception 'Choose accept or decline.';
  end if;
  if decision = 'accepted' then
    if (listing.departure_at <= now() or listing.completed_at is not null) then raise exception 'This ride has already departed.'; end if;
    if (select count(*) from public.ride_requests where ride_id = listing.id and status = 'accepted') >= listing.seats then
      raise exception 'There are no seats left.';
    end if;
  end if;
  update public.ride_requests set status = decision where id = request and status = 'pending';
  if not found then raise exception 'This request has already been decided.'; end if;
end;
$$;

create or replace function public.edit_ride(ride uuid, new_origin text, new_destination text,
  new_departure timestamptz, new_seats smallint, new_contribution integer, new_vehicle text)
returns void language plpgsql security definer set search_path = ''
as $$
declare listing public.rides;
begin
  if not public.has_ride_access() then raise exception 'Ride access is required.'; end if;
  select * into listing from public.rides where id = ride for update;
  if auth.uid() is null or not found or listing.driver_id <> auth.uid() or listing.completed_at is not null then
    raise exception 'Only the driver can edit this ride.';
  end if;
  if new_vehicle is null then raise exception 'Enter vehicle details.'; end if;
  if new_departure <= now() then raise exception 'Choose a future departure.'; end if;
  if new_seats < (select count(*) from public.ride_requests where ride_id = ride and status = 'accepted') then
    raise exception 'Seats cannot be reduced below accepted requests.';
  end if;
  update public.rides set origin = new_origin, destination = new_destination, departure_at = new_departure,
    seats = new_seats, contribution_cents = new_contribution, vehicle = new_vehicle where id = ride;
end;
$$;
drop function if exists public.edit_ride(uuid, text, text, timestamptz, smallint, integer);
revoke all on function public.edit_ride(uuid, text, text, timestamptz, smallint, integer, text) from public, anon;
grant execute on function public.edit_ride(uuid, text, text, timestamptz, smallint, integer, text) to authenticated;

commit;
