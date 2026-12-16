begin;

create or replace function public.cancel_seat_request(booking uuid)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  listing public.rides;
begin
  if not public.has_ride_access() then raise exception 'Ride access is required.'; end if;

  select r.* into listing
  from public.rides r join public.ride_requests q on q.ride_id = r.id
  where q.id = booking and q.passenger_id = auth.uid()
  for update of r;

  if not found or listing.completed_at is not null or listing.departure_at <= now() then
    raise exception 'You can cancel your own requests before the ride departs.';
  end if;

  delete from public.ride_requests
  where id = booking and passenger_id = auth.uid() and status in ('pending', 'accepted');
  if not found then raise exception 'This request can no longer be canceled.'; end if;
end;
$$;

commit;
