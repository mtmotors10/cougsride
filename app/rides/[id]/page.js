import { notFound } from 'next/navigation';
import CougsRide from '../../cougsride';

export default async function Page({ params, searchParams }) {
  const { id } = await params;
  if (!/^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i.test(id)) notFound();
  const { request } = await searchParams;
  return <CougsRide mode="detail" rideId={id} initialIntent={request === '1' ? 'request' : null} />;
}
