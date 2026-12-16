export async function readAll(buildQuery) {
  const pageSize = 200;
  const rows = [];
  for (let start = 0; ; start += pageSize) {
    const { data, error } = await buildQuery().range(start, start + pageSize - 1);
    if (error) throw error;
    rows.push(...data);
    if (data.length < pageSize) return rows;
  }
}

export function tripStatus(ride, now = Date.now()) {
  if (ride.completed_at) return 'completed';
  return Date.parse(ride.departure_at) > now ? 'upcoming' : 'departed';
}

export function bookingLabel(booking, ride, now = Date.now()) {
  if (booking.status === 'accepted') return 'Confirmed';
  if (booking.status === 'pending' && tripStatus(ride, now) !== 'upcoming') return 'Expired';
  return booking.status === 'pending' ? 'Pending' : 'Declined';
}

export function summarizeActivity(offered, requests, now = Date.now()) {
  const confirmed = requests.filter(({ status }) => status === 'accepted');
  const trips = [
    ...offered.map((ride) => ({ ...ride, involvement: 'Driver' })),
    ...confirmed.filter(({ ride }) => ride).map(({ ride }) => ({ ...ride, involvement: 'Passenger' })),
  ];

  return {
    offered: offered.length,
    taken: confirmed.filter(({ ride }) => ride && tripStatus(ride, now) === 'completed').length,
    pending: requests.filter(({ status, ride }) => status === 'pending' && ride && tripStatus(ride, now) === 'upcoming').length,
    upcoming: trips.filter((ride) => tripStatus(ride, now) === 'upcoming')
      .sort((a, b) => Date.parse(a.departure_at) - Date.parse(b.departure_at)),
    completed: trips.filter((ride) => tripStatus(ride, now) === 'completed')
      .sort((a, b) => Date.parse(b.departure_at) - Date.parse(a.departure_at)),
    departed: trips.filter((ride) => tripStatus(ride, now) === 'departed')
      .sort((a, b) => Date.parse(b.departure_at) - Date.parse(a.departure_at)),
  };
}
