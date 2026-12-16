begin;

create or replace function public.browse_public_rides()
returns table (
  id uuid, origin text, destination text, departure_at timestamptz,
  open_seats integer, contribution_cents integer
)
language sql stable security definer set search_path = ''
as $$
  select r.id,
    case when lower(trim(r.origin)) in (
      'wsu visitor center', 'wsu visitor center (demo)', 'wsu campus',
      'downtown pullman', 'downtown pullman (demo)', 'walmart supercenter (pullman)', 'safeway (pullman)'
    ) then 'Pullman area' else 'Pickup available to verified members' end,
    r.destination, r.departure_at, r.seats - count(q.id)::integer, r.contribution_cents
  from public.rides r
  join public.student_access a on a.user_id = r.driver_id and a.status in ('approved', 'demo')
  join auth.users u on u.id = a.user_id and u.email = a.email
  left join public.ride_requests q on q.ride_id = r.id and q.status = 'accepted'
  where r.completed_at is null and r.departure_at > now()
    and lower(trim(r.destination)) in (
      'walmart supercenter (pullman)', 'wsu campus', 'downtown pullman',
      'safeway (pullman)', 'pullman-moscow regional airport',
      'spokane airport', 'spokane', 'seattle', 'moscow', 'colfax', 'lewiston'
    )
  group by r.id
  order by r.departure_at, r.id;
$$;

revoke all on function public.browse_public_rides() from public;
grant execute on function public.browse_public_rides() to anon, authenticated;

commit;
