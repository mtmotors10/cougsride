import { notFound } from 'next/navigation';
import CougsRide from '../../cougsride';

export default async function Page({ params }) {
  const { id } = await params;
  if (!/^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i.test(id)) notFound();
  return <CougsRide mode="detail" rideId={id} />;
}
