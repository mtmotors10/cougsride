import CougsRide from '../cougsride';

export default async function Page({ searchParams }) {
  const params = await searchParams;
  const value = (key) => typeof params[key] === 'string' ? params[key].slice(0, 100) : '';
  return <CougsRide mode="find" criteria={{ origin: value('from'), destination: value('to'), date: value('date'), kind: value('kind'), maxPrice: value('maxPrice'), minSeats: value('minSeats') }} />;
}
