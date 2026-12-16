import CougsRide from '../cougsride';

export default async function Page({ searchParams }) {
  const { tab } = await searchParams;
  const initialTab = tab === 'requests' ? 'My requests' : tab === 'upcoming' ? 'Upcoming rides' : 'My rides';
  return <CougsRide mode="my-rides" initialTab={initialTab} />;
}
