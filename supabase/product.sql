begin;

create or replace function public.browse_public_rides_v2()
returns table (
  id uuid, origin text, destination text, departure_at timestamptz,
  open_seats integer, contribution_cents integer, is_demo boolean
)
language sql stable security definer set search_path = ''
as $$
  select r.id,
    case when lower(trim(r.origin)) in (
      'wsu visitor center', 'wsu visitor center (demo)', 'wsu campus',
      'downtown pullman', 'downtown pullman (demo)', 'walmart supercenter (pullman)', 'safeway (pullman)'
    ) then 'Pullman area' else 'Pickup available to verified members' end,
    r.destination, r.departure_at, r.seats - count(q.id)::integer, r.contribution_cents, a.status = 'demo'
  from public.rides r
  join public.student_access a on a.user_id = r.driver_id and a.status in ('approved', 'demo')
  join auth.users u on u.id = a.user_id and u.email = a.email
  left join public.ride_requests q on q.ride_id = r.id and q.status = 'accepted'
  where r.completed_at is null and r.departure_at > now()
    and lower(trim(r.destination)) in (
      'walmart supercenter (pullman)', 'wsu campus', 'downtown pullman',
      'safeway (pullman)', 'pullman-moscow regional airport',
      'spokane airport', 'spokane', 'seattle', 'moscow', 'moscow, id', 'colfax', 'lewiston',
      'tri-cities', 'pasco', 'kennewick', 'richland'
    )
  group by r.id, a.status
  order by r.departure_at, r.id;
$$;

revoke all on function public.browse_public_rides_v2() from public;
grant execute on function public.browse_public_rides_v2() to anon, authenticated;

create or replace function public.cancel_seat_request(booking uuid)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  if not public.has_ride_access() then raise exception 'Ride access is required.'; end if;
  delete from public.ride_requests where id = booking and passenger_id = auth.uid() and status = 'pending';
  if not found then raise exception 'Only your own pending request can be canceled.'; end if;
end;
$$;

revoke all on function public.cancel_seat_request(uuid) from public, anon;
grant execute on function public.cancel_seat_request(uuid) to authenticated;

create or replace function public.ride_contacts()
returns table (booking_id uuid, contact_email text)
language sql stable security definer set search_path = ''
as $$
  select q.id, left(other_user.raw_user_meta_data->>'ride_contact', 254)
  from public.ride_requests q
  join public.rides r on r.id = q.ride_id
  join auth.users other_user on other_user.id =
    case when r.driver_id = auth.uid() then q.passenger_id else r.driver_id end
  where public.has_ride_access() and q.status = 'accepted' and r.completed_at is null
    and auth.uid() in (r.driver_id, q.passenger_id);
$$;

revoke all on function public.ride_contacts() from public, anon;
grant execute on function public.ride_contacts() to authenticated;

commit;
