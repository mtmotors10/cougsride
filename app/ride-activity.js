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

export function summarizeActivity(offered, requests, now = Date.now()) {
  const confirmed = requests.filter(({ status }) => status === 'accepted');
  const trips = [
    ...offered.map((ride) => ({ ...ride, involvement: 'Driver' })),
    ...confirmed.filter(({ ride }) => ride).map(({ ride }) => ({ ...ride, involvement: 'Passenger' })),
  ];

  return {
    offered: offered.length,
    taken: confirmed.length,
    pending: requests.filter(({ status }) => status === 'pending').length,
    upcoming: trips.filter((ride) => !ride.completed_at && Date.parse(ride.departure_at) > now)
      .sort((a, b) => Date.parse(a.departure_at) - Date.parse(b.departure_at)),
    completed: trips.filter((ride) => ride.completed_at)
      .sort((a, b) => Date.parse(b.departure_at) - Date.parse(a.departure_at)),
  };
}
