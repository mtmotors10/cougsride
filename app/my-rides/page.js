import { redirect } from 'next/navigation';
import CougsRide from '../cougsride';

export default async function Page({ searchParams }) {
  const { tab } = await searchParams;
  if (tab === 'upcoming') redirect('/profile#trips-heading');
  const initialTab = tab === 'requests' ? 'My requests' : 'My rides';
  return <CougsRide mode="my-rides" initialTab={initialTab} />;
}
