'use client';

import Link from 'next/link';
import AccountProfile from './account-profile';
import { bookingLabel, readAll, tripStatus } from './ride-activity';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import RideMap from './ride-map';
import { getSupabase } from './supabase';

const currency = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });
const localDestinations = ['Walmart Supercenter (Pullman)', 'WSU Campus', 'Downtown Pullman', 'Safeway (Pullman)', 'Pullman-Moscow Regional Airport'];
const schoolEmail = /^[^@\s]+@wsu\.edu$/i;
const dateTime = new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeStyle: 'short' });

function displayPrice(cents) {
  return cents ? currency.format(cents / 100) : 'Free';
}

function localDateTime(value) {
  const date = new Date(value);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

function AccountForm({ client, intent, standalone }) {
  const router = useRouter();
  const [register, setRegister] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const accessPanel = useRef(null);

  useEffect(() => {
    if (intent) accessPanel.current?.focus();
  }, [intent]);

  async function submit(event) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const credentials = { email: fields.get('email').trim(), password: fields.get('password') };
    const name = register ? fields.get('name').trim() : '';
    if (register && !name) {
      setError('Enter your name.');
      return;
    }
    if (register && !schoolEmail.test(credentials.email)) {
      setError('Use your @wsu.edu email to register.');
      return;
    }
    setPending(true);
    setError('');
    try {
      const result = register
        ? await client.auth.signUp({ ...credentials, options: { data: { display_name: name } } })
        : await client.auth.signInWithPassword(credentials);
      if (result.error) setError(result.error.message);
      else if (!result.data.session) setError('Account created. Check your email to finish signing in.');
      else if (standalone) router.replace('/find');
    } catch {
      setError('Could not connect. Try again.');
    } finally {
      setPending(false);
    }
  }

  return (
    <section className="panel account-panel" id="ride-access" ref={accessPanel} tabIndex={-1}>
      <h2>{register ? 'Create an account' : 'Sign in'}</h2>
      {intent && <p className="muted">
        {intent === 'post' ? 'Sign in and verify your WSU student access to post a ride.' : 'Sign in and verify your WSU student access to request a seat.'}
      </p>}
      <form className="form-stack" onSubmit={submit}>
        {register && <label>Name<input name="name" autoComplete="name" maxLength={70} required /></label>}
        <label>{register ? 'WSU email' : 'Email'}<input name="email" type="email" autoComplete="email" required /></label>
        <label>Password<input name="password" type="password" minLength={register ? 8 : undefined}
          autoComplete={register ? 'new-password' : 'current-password'} required /></label>
        <button className="primary" type="submit" disabled={pending}>
          {pending ? 'Please wait…' : register ? 'Create account' : 'Sign in'}
        </button>
        {error && <p role="alert" className="error">{error}</p>}
      </form>
      <button className="text-button" type="button" disabled={pending} onClick={() => {
        setRegister(!register);
        setError('');
      }}>{register ? 'Use an existing account' : 'Create an account'}</button>
    </section>
  );
}

function RideForm({ editing, destination, submit, cancel, pending }) {
  const departure = editing ? localDateTime(editing.departure_at) : '';
  return (
    <section className="panel offer-panel" aria-labelledby="ride-form-title">
      <h2 id="ride-form-title">{editing ? 'Edit ride' : 'Post a ride'}</h2>
      <p className="muted">Enter public meeting spots for pickup and drop-off. Departure times use your device’s time zone.</p>
      <form className="ride-form" onSubmit={submit}>
        <label>Pickup location<input name="origin" placeholder="WSU Visitor Center" defaultValue={editing?.origin} maxLength={100} required /></label>
        <label>Drop-off location<input name="destination" placeholder="Spokane Airport" defaultValue={editing?.destination ?? destination} list="nearby-destinations" maxLength={100} required /></label>
        <datalist id="nearby-destinations">{localDestinations.map((place) => <option key={place} value={place} />)}</datalist>
        <label>Vehicle<input name="vehicle" placeholder="Blue Toyota Corolla" defaultValue={editing?.vehicle ?? ''} maxLength={80} required /></label>
        <label>Departure date<input name="departureDate" type="date" defaultValue={departure.slice(0, 10)} required /></label>
        <label>Departure time<input name="departureTime" type="time" defaultValue={departure.slice(11)} required /></label>
        <label>Seats offered<input name="seats" type="number" min="1" max="8" defaultValue={editing?.seats ?? 1} required /></label>
        <label>Suggested gas contribution per passenger (USD)<input name="contribution" type="number" min="0" max="100" step="0.01"
          defaultValue={editing ? (editing.contribution_cents / 100).toFixed(2) : '0.00'} required /></label>
        {!editing && <label>Repeat weekly<select name="occurrences" defaultValue="1">
          <option value="1">One trip</option><option value="2">2 weekly departures</option>
          <option value="3">3 weekly departures</option><option value="4">4 weekly departures</option>
        </select><small>Each departure has its own seats and requests.</small></label>}
        <div className="button-row form-actions">
          <button className="primary" type="submit" disabled={pending}>{pending ? 'Saving…' : editing ? 'Save changes' : 'Post ride'}</button>
          <button type="button" className="secondary" disabled={pending} onClick={cancel}>Cancel</button>
        </div>
      </form>
    </section>
  );
}

function RideCard({ ride, openSeats, highlighted, driver, children }) {
  const status = tripStatus(ride);
  return (
    <article className={highlighted ? "panel ride-card highlighted-ride" : "panel ride-card"}>
      {(ride.is_demo || driver?.is_demo || ride.origin.endsWith('(Demo)')) && <span className="status">Class demo ride</span>}
      <div className="route">
        <div><span>Pickup</span><strong>{ride.origin}</strong></div>
        <div><span>Drop-off</span><strong>{ride.destination}</strong></div>
      </div>
      <dl>
        <div><dt>Departure</dt><dd>{dateTime.format(new Date(ride.departure_at))}</dd></div>
        {status === 'upcoming' ? <div><dt>Open seats</dt><dd>{openSeats ?? '—'}</dd></div> :
          <div><dt>Trip status</dt><dd>{status === 'completed' ? 'Completed' : 'Departed'}</dd></div>}
        <div><dt>Gas share</dt><dd>{displayPrice(ride.contribution_cents)}</dd></div>
        {ride.vehicle !== undefined && <div><dt>Vehicle</dt><dd>{ride.vehicle ?? 'Not listed'}</dd></div>}
        {driver && <div><dt>Driver</dt><dd>{driver.display_name}</dd></div>}
      </dl>
      {children}
    </article>
  );
}

const emptyMessage = 'No rides found for this route yet. Check back later!';
const blankCriteria = { origin: '', destination: '', date: '', kind: '', maxPrice: '', minSeats: '' };
const popularRoutes = [
  { label: 'Spokane', destination: 'Spokane' },
  { label: 'Seattle', destination: 'Seattle' },
  { label: 'Tri-Cities', destination: 'Tri-Cities' },
  { label: 'Moscow, ID', destination: 'Moscow' },
];

function matchesPlace(value, query) {
  const term = query.trim().toLowerCase().replace(/, wa$/, '');
  const place = value.toLowerCase();
  if (term === 'tri-cities') return /tri-cities|pasco|richland|kennewick/.test(place);
  if (term === 'pullman') return /pullman|\bwsu\b/.test(place);
  return place.includes(term);
}

function matchesRide(ride, criteria, seats) {
  const local = /pullman|wsu campus|moscow|walmart|safeway|\bcub\b/i.test(ride.destination);
  return matchesPlace(ride.origin, criteria.origin)
    && matchesPlace(ride.destination, criteria.destination)
    && (!criteria.date || localDateTime(ride.departure_at).startsWith(criteria.date))
    && (!criteria.kind || (criteria.kind === 'local' ? local : !local))
    && (!criteria.maxPrice || ride.contribution_cents <= Math.round(Number(criteria.maxPrice) * 100))
    && (!criteria.minSeats || seats >= Number(criteria.minSeats));
}

function SearchForm({ criteria, onSubmit, onReset, advanced = false }) {
  return <form action="/find" className={`panel route-search${advanced ? ' advanced-search' : ''}`} onSubmit={onSubmit}>
    <label>From<input name="from" placeholder="Pullman, WA" defaultValue={criteria.origin} maxLength={100} /></label>
    <label>To<input name="to" placeholder="Where are you headed?" defaultValue={criteria.destination} maxLength={100} /></label>
    <label>Departure date<input name="date" type="date" defaultValue={criteria.date} /></label>
    {advanced && <>
      <label>Ride type<select name="kind" defaultValue={criteria.kind}>
        <option value="">All trips</option><option value="local">Local and campus</option><option value="regional">Regional</option>
      </select></label>
      <label>Maximum gas share<input name="maxPrice" type="number" min="0" max="100" step="0.01"
        placeholder="Any price" defaultValue={criteria.maxPrice} /></label>
      <label>Minimum open seats<input name="minSeats" type="number" min="1" max="8"
        placeholder="Any number" defaultValue={criteria.minSeats} /></label>
    </>}
    <div className="button-row search-actions">
      <button className="primary" type="submit">Search Rides</button>
      {advanced && <button type="button" className="secondary" onClick={onReset}>Reset filters</button>}
    </div>
  </form>;
}

function readSearch(event) {
  event.preventDefault();
  const form = new FormData(event.currentTarget);
  return { origin: form.get('from'), destination: form.get('to'), date: form.get('date'),
    kind: form.get('kind'), maxPrice: form.get('maxPrice'), minSeats: form.get('minSeats') };
}

function Landing() {
  return <div className="landing-content">
    <section className="hero">
      <p className="eyebrow">WSU student carpooling</p>
      <h1>Going Somewhere?<br/>Ride with a Coug.</h1>
      <p className="hero-copy">Find affordable rides, share travel costs, and connect with fellow WSU students heading your way.</p>
      <div className="button-row hero-actions">
        <Link className="primary" href="/find">Find a Ride</Link>
        <Link className="secondary" href="/offer">Offer a Ride</Link>
      </div>
    </section>
    <SearchForm criteria={{ ...blankCriteria, origin: 'Pullman, WA' }} />
    <section className="landing-section" aria-labelledby="popular-title">
      <h2 id="popular-title">Popular routes</h2>
      <div className="popular-list">
        {popularRoutes.map(({ label, destination }) => <Link className="panel popular-route"
          href={{ pathname: '/find', query: { from: 'Pullman, WA', to: destination } }} key={destination}>
          <span>From Pullman</span><strong>{label}</strong><span aria-hidden="true">↗</span>
        </Link>)}
      </div>
    </section>
    <section className="landing-section" aria-labelledby="how-title">
      <h2 id="how-title">How it works</h2>
      <ol className="how-list">
        <li>Search for a ride or post your trip.</li>
        <li>Request a seat and receive confirmation.</li>
        <li>Coordinate directly with your driver and travel together.</li>
      </ol>
    </section>
  </div>;
}

function PublicRideBoard({ client, onAction, criteria = blankCriteria, rideId }) {
  const [rides, setRides] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [filters, setFilters] = useState(criteria);
  const [mapMode, setMapMode] = useState(false);
  const [selectedRide, setSelectedRide] = useState(null);

  useEffect(() => {
    let active = true;
    client.rpc('browse_public_rides_v2').then(({ data, error: requestError }) => {
      if (!active) return;
      setRides(data ?? []);
      setError(Boolean(requestError));
      setLoading(false);
    }).catch(() => {
      if (!active) return;
      setError(true);
      setLoading(false);
    });
    return () => { active = false; };
  }, [client]);

  const matches = useMemo(() => rides.filter((ride) => rideId ? ride.id === rideId :
    matchesRide(ride, filters, ride.open_seats)
  ), [rides, filters, rideId]);

  return <section className="public-board" aria-labelledby="public-board-title">
    <div className="workspace-heading">
      <div><p className="eyebrow">Open to browse</p><h2 id="public-board-title">{rideId ? 'Ride details' : 'Find a ride'}</h2></div>
      <button type="button" className="primary" onClick={() => onAction('post')}>Post a ride</button>
    </div>
    <p className="muted">Explore upcoming rides to popular destinations. Membership verification is required to request a seat or post a ride.</p>
    {!rideId && <>
      <SearchForm advanced key={Object.values(filters).join('|')} criteria={filters} onReset={() => setFilters(blankCriteria)}
        onSubmit={(event) => setFilters(readSearch(event))} />
      <div className="results-toolbar"><button className="secondary" type="button" aria-pressed={mapMode}
        onClick={() => setMapMode(!mapMode)}>Map view</button></div>
    </>}
    {loading ? <p role="status">Loading rides…</p> : error ? <p role="alert">Could not load upcoming rides. Try again after refreshing.</p> : (
      <>
        <p className="results-count" role="status">{matches.length} {matches.length === 1 ? 'ride' : 'rides'} found</p>
        {mapMode && matches.length > 0 && <div className="panel map-panel">
          <RideMap rides={matches} selected={selectedRide} onSelect={setSelectedRide} />
          <div className="button-row map-choices" aria-label="Highlight a trip">
            {matches.map((ride) => <button className="secondary" type="button" key={ride.id}
              aria-pressed={selectedRide === ride.id} onClick={() => setSelectedRide(ride.id)}>{ride.destination}</button>)}
          </div>
        </div>}
        <div className="ride-list">
          {matches.map((ride) => <RideCard key={ride.id} ride={ride} openSeats={ride.open_seats}
            highlighted={mapMode && selectedRide === ride.id}>
            {!rideId && <Link href={`/rides/${ride.id}`}>View Details</Link>}
            <button className="secondary" type="button" disabled={ride.open_seats < 1}
              onClick={() => onAction('request', ride.id)}>{ride.open_seats ? 'Request a Seat' : 'Ride full'}</button>
          </RideCard>)}
          {!matches.length && <p className="empty">{emptyMessage} <Link href="/offer">Offer a ride</Link></p>}
        </div>
      </>
    )}
  </section>;
}

function focusRideAccess() {
  document.getElementById('ride-access')?.focus();
}

function ContactLink({ email, label, missing }) {
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return missing ? <span className="muted">{missing}</span> : null;
  }
  return <a href={`mailto:${encodeURIComponent(email)}`}>{label}</a>;
}

function RideWorkspace({ client, user, mode, criteria = blankCriteria, rideId, initialTab }) {
  const router = useRouter();
  const [view, setView] = useState(mode === 'my-rides' ? initialTab : mode === 'offer' ? 'My rides' : 'Find rides');
  const [rides, setRides] = useState([]);
  const [requests, setRequests] = useState([]);
  const [availability, setAvailability] = useState({});
  const [filter, setFilter] = useState(criteria);
  const [editing, setEditing] = useState(null);
  const [destination, setDestination] = useState('');
  const [profiles, setProfiles] = useState({});
  const [contacts, setContacts] = useState({});
  const [mapMode, setMapMode] = useState(false);
  const [selectedRide, setSelectedRide] = useState(null);
  const [sort, setSort] = useState('departure');
  const [openOnly, setOpenOnly] = useState(false);
  const [showForm, setShowForm] = useState(mode === 'offer');
  const [loading, setLoading] = useState(true);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState('');
  const [requestTarget, setRequestTarget] = useState(null);
  const [error, setError] = useState('');

  const loadVersion = useRef(0);

  const load = useCallback(async () => {
    const version = ++loadVersion.current;
    const [listed, bookings, seats, people, contactList] = await Promise.all([
      readAll(() => client.from('rides').select('*').order('departure_at').order('id')),
      readAll(() => client.from('ride_requests').select('*').order('created_at').order('id')),
      client.rpc('ride_availability'),
      client.rpc('rider_profiles'),
      client.rpc('ride_contacts'),
    ]);
    if (version !== loadVersion.current) return;
    if (seats.error || people.error || contactList.error) throw new Error('Could not load rides. Refresh to try again.');
    setRides(listed);
    setRequests(bookings);
    setContacts(Object.fromEntries(contactList.data.map((contact) => [contact.booking_id, contact.contact_email])));
    setProfiles(Object.fromEntries(people.data.map((profile) => [profile.user_id, profile])));
    setAvailability(Object.fromEntries(seats.data.map((row) => [row.ride_id, row.open_seats])));
  }, [client]);

  useEffect(() => {
    load().catch((failure) => setError(failure.message)).finally(() => setLoading(false));
    const refresh = () => {
      if (document.visibilityState === 'visible') load().catch(() => {});
    };
    window.addEventListener('focus', refresh);
    return () => {
      window.removeEventListener('focus', refresh);
      loadVersion.current += 1;
    };
  }, [load]);

  async function change(operation, success, after) {
    if (pending) return;
    setPending(true);
    setError('');
    setMessage('');
    try {
      const result = await operation();
      if (result.error) throw new Error(result.error.code === '23505'
        ? 'You already requested a seat on this ride.' : result.error.message);
      after?.();
      setMessage(success);
      await load();
    } catch (failure) {
      setError(failure.message || 'Something went wrong. Try again.');
    } finally {
      setPending(false);
    }
  }

  function openForm(ride = null, place = '') {
    setRequestTarget(null);
    setEditing(ride);
    setDestination(place);
    setShowForm(true);
    setView('My rides');
    setError('');
    setMessage('');
  }

  function submitRide(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const departure = new Date(form.get('departureDate') + 'T' + form.get('departureTime'));
    if (Number.isNaN(departure.getTime()) || departure <= new Date()) {
      setError('Choose a future departure.');
      return;
    }
    const details = {
      origin: form.get('origin').trim(),
      destination: form.get('destination').trim(),
      vehicle: form.get('vehicle').trim(),
      departure_at: departure.toISOString(),
      seats: Number(form.get('seats')),
      contribution_cents: Math.round(Number(form.get('contribution')) * 100),
    };
    if (!details.origin || !details.destination || !details.vehicle) {
      setError('Enter a pickup location, destination, and vehicle.');
      return;
    }
    if (!Number.isInteger(details.seats) || details.seats < 1 || details.seats > 8
      || !Number.isInteger(details.contribution_cents)
      || details.contribution_cents < 0 || details.contribution_cents > 10000) {
      setError('Choose 1 to 8 seats and a gas contribution between $0 and $100.');
      return;
    }
    const occurrences = Number(form.get('occurrences') ?? 1);
    if (![1, 2, 3, 4].includes(occurrences)) {
      setError('Choose between one and four departures.');
      return;
    }
    const departures = Array.from({ length: occurrences }, (_, index) => {
      const next = new Date(departure);
      next.setDate(next.getDate() + index * 7);
      return { ...details, departure_at: next.toISOString() };
    });
    const operation = editing
      ? () => client.rpc('edit_ride', {
          ride: editing.id, new_origin: details.origin, new_destination: details.destination,
          new_departure: details.departure_at, new_seats: details.seats, new_contribution: details.contribution_cents, new_vehicle: details.vehicle,
        })
      : () => client.from('rides').insert(departures);
    change(operation, editing ? 'Ride updated.' : occurrences === 1 ? 'Ride posted.' : `${occurrences} weekly departures posted.`,
      () => setShowForm(false));
  }

  const ownRequests = requests.filter((request) => request.passenger_id === user.id);
  const rideById = new Map(rides.map((ride) => [ride.id, ride]));
  const found = useMemo(() => {
    const matching = rides.filter((ride) =>
      tripStatus(ride) === 'upcoming'
      && matchesRide(ride, filter, availability[ride.id])
      && (!openOnly || availability[ride.id] > 0)
    );
    if (sort === 'price') matching.sort((a, b) => a.contribution_cents - b.contribution_cents);
    if (sort === 'seats') matching.sort((a, b) => (availability[b.id] ?? 0) - (availability[a.id] ?? 0));
    return matching;
  }, [rides, filter, openOnly, sort, availability]);
  const ownRides = rides.filter((ride) => ride.driver_id === user.id);

  function requestSeat(ride) {
    if (pending) return;
    setRequestTarget(ride.id);
    change(() => client.rpc('request_seat', { ride: ride.id }), 'Seat requested. The driver will review it.');
  }

  function requestFeedback(id) {
    if (requestTarget !== id) return null;
    if (error) return <p className="error" role="alert">{error}</p>;
    if (message) return <p role="status">{message} <Link href="/my-rides?tab=requests">View my seat requests</Link></p>;
    return pending ? <p role="status">Sending your seat request…</p> : null;
  }

  if (rideId) {
    const ride = rideById.get(rideId);
    const booking = ownRequests.find((request) => request.ride_id === rideId);
    return <main className="workspace wrap" id="main">
      <Link href="/find">← Find a Ride</Link>
      <h1>Ride details</h1>
      {!requestTarget && message && <p className="feedback" role="status">{message}{message.startsWith('Seat requested') &&
        <> <Link href="/my-rides?tab=requests">View my seat requests</Link></>}</p>}
      {!requestTarget && error && <p className="feedback error" role="alert">{error}</p>}
      {loading ? <p role="status">Loading ride…</p> : ride ?
        <div className="detail-card"><RideCard ride={ride} openSeats={availability[ride.id]} driver={profiles[ride.driver_id]}>
          {ride.driver_id === user.id ? <Link href="/my-rides">Manage this ride</Link>
            : booking ? <div className="button-row"><span className="status">{bookingLabel(booking, ride)}</span>
                <Link href="/my-rides?tab=requests">View my seat requests</Link>
                {booking.status === 'accepted' && tripStatus(ride) === 'upcoming' &&
                  <ContactLink email={contacts[booking.id]} label="Email driver" missing="The driver hasn’t shared a contact email." />}</div>
            : <button className="primary" type="button"
                disabled={pending || !availability[ride.id] || ride.completed_at || Date.parse(ride.departure_at) <= Date.now()}
                onClick={() => requestSeat(ride)}>{pending && requestTarget === ride.id ? 'Requesting…' : 'Request a Seat'}</button>}
          {requestFeedback(ride.id)}
        </RideCard></div> : <p>{emptyMessage}</p>}
    </main>;
  }

  return (
    <main id="main" className="workspace wrap">
      <div className="workspace-heading">
        <div><p className="eyebrow">WSU carpooling</p><h1>{mode === 'offer' && showForm ? 'Offer a Ride' : view === 'Find rides' ? 'Find a Ride' : 'My Rides'}</h1></div>
        <div className="button-row">
          {profiles[user.id]?.display_name && <span>{profiles[user.id].display_name}</span>}
          {mode === 'find' ? <Link className="primary" href="/offer">Offer a Ride</Link> :
            <button className="primary" type="button" disabled={pending} onClick={() => openForm()}>Post a ride</button>}
        </div>
      </div>
      {mode === 'my-rides' && <nav className="view-nav" aria-label="Ride workspace">
        {['My rides', 'My requests'].map((name) => (
          <button key={name} type="button" aria-pressed={view === name} onClick={() => {
            setView(name);
            setRequestTarget(null);
            setShowForm(false);
            setMessage('');
            setError('');
            load().catch((failure) => setError(failure.message));
          }}>{name === 'My rides' ? "Rides I'm Offering" : "Rides I've Requested"}</button>
        ))}
      </nav>}
      {!requestTarget && message && <p className="feedback" role="status">{message}{message.startsWith('Seat requested') &&
        <> <Link href="/my-rides?tab=requests">View my seat requests</Link></>}</p>}
      {!requestTarget && error && <p className="feedback error" role="alert">{error}</p>}
      {loading ? <p role="status">Loading rides…</p> : (
        <>
          {view === 'Find rides' && (
            <>
              <div className="button-row nearby" aria-label="Nearby destinations">
                <strong>Nearby:</strong>
                {localDestinations.slice(0, 4).map((place) => (
                  <button className="secondary" key={place} type="button"
                    aria-pressed={filter.destination === place}
                    onClick={() => setFilter({ ...filter, destination: place === filter.destination ? '' : place })}>{place}</button>
                ))}
                {filter.destination && localDestinations.includes(filter.destination) &&
                  <button className="text-button" type="button" onClick={() => openForm(null, filter.destination)}>Offer a ride there</button>}
              </div>
              <SearchForm advanced key={Object.values(filter).join('|')} criteria={filter} onReset={() => { setFilter(blankCriteria); setOpenOnly(false); }}
                onSubmit={(event) => setFilter(readSearch(event))} />
              <div className="results-toolbar">
                <p className="results-count" role="status">{found.length} {found.length === 1 ? 'ride' : 'rides'} found</p>
                <label className="inline-filter"><input type="checkbox" checked={openOnly}
                  onChange={(event) => setOpenOnly(event.target.checked)} /> Open seats only</label>
                <label className="inline-filter">Sort by <select value={sort} onChange={(event) => setSort(event.target.value)}>
                  <option value="departure">Soonest departure</option>
                  <option value="price">Lowest gas share</option>
                  <option value="seats">Most open seats</option>
                </select></label>
                <button className="secondary" type="button" aria-pressed={mapMode}
                  onClick={() => setMapMode(!mapMode)}>Map view</button>
              </div>
              {mapMode && found.length > 0 && (
                <div className="panel map-panel">
                  <RideMap rides={found} selected={selectedRide} onSelect={setSelectedRide} />
                  <div className="button-row map-choices" aria-label="Highlight a trip">
                    {found.map((ride) => <button className="secondary" type="button" key={ride.id}
                      aria-pressed={selectedRide === ride.id} onClick={() => setSelectedRide(ride.id)}>
                      {ride.destination}
                    </button>)}
                  </div>
                </div>
              )}
              <div className="ride-list">
                {found.map((ride) => {
                  const booking = ownRequests.find((request) => request.ride_id === ride.id);
                  return <RideCard key={ride.id} ride={ride} openSeats={availability[ride.id]} driver={profiles[ride.driver_id]}
                    highlighted={mapMode && selectedRide === ride.id}>
                    <Link href={`/rides/${ride.id}`}>View Details</Link>
                    {ride.driver_id === user.id ? <span className="status">Your listing</span>
                      : booking ? <span className="status">{bookingLabel(booking, ride)}</span>
                      : <button type="button" className="secondary" disabled={pending || !availability[ride.id]}
                          onClick={() => requestSeat(ride)}>
                          {pending && requestTarget === ride.id ? 'Requesting…' : availability[ride.id] ? 'Request a Seat' : 'Ride full'}
                        </button>}
                    {requestFeedback(ride.id)}
                  </RideCard>;
                })}
              </div>
              {!found.length && <p className="empty">{emptyMessage} <Link href="/offer">Offer a ride</Link></p>}
            </>
          )}
          {view === 'My rides' && (
            <>
              {showForm && <RideForm key={editing?.id ?? destination} editing={editing} destination={destination} submit={submitRide}
                cancel={() => mode === 'offer' ? router.push('/my-rides') : setShowForm(false)} pending={pending} />}
              {mode === 'offer' && !showForm && <p className="nearby"><Link href="/my-rides">View rides I’m offering</Link></p>}
              {!ownRides.length && !showForm && <p className="empty">You haven’t offered any rides yet. <Link href="/offer">Offer a ride</Link>.</p>}
              <div className="ride-list">
                {ownRides.map((ride) => (
                  <RideCard key={ride.id} ride={ride} openSeats={availability[ride.id]} driver={profiles[ride.driver_id]}>
                    <span className="status">Driver</span>
                    {ride.completed_at ? <span className="status">Completed</span> : <div className="button-row">
                      {tripStatus(ride) === 'upcoming' && <button type="button" className="secondary" disabled={pending} onClick={() => openForm(ride)}>Edit</button>}
                      {Date.parse(ride.departure_at) <= Date.now() && <button type="button" className="secondary" disabled={pending}
                        onClick={() => change(() => client.rpc('complete_ride', { ride: ride.id }), 'Ride marked completed.')}>Mark completed</button>}
                      <button type="button" className="text-button" disabled={pending} onClick={() => {
                        if (window.confirm('Delete this ride and its seat requests?')) {
                          change(() => client.from('rides').delete().eq('id', ride.id), 'Ride deleted.', () => setShowForm(false));
                        }
                      }}>Delete</button>
                    </div>}
                    <ul className="requests">
                      {requests.filter((request) => request.ride_id === ride.id).map((request) => (
                        <li key={request.id}>
                          {profiles[request.passenger_id]?.display_name && <strong>{profiles[request.passenger_id].display_name}</strong>}
                          <span>Seat request · {dateTime.format(new Date(request.created_at))}</span>
                          <span className="status">{bookingLabel(request, ride)}</span>


                          {request.status === 'accepted' && tripStatus(ride) === 'upcoming' &&
                            <ContactLink email={contacts[request.id]} label="Email passenger" missing="This passenger hasn’t shared a contact email." />}
                          {request.status === 'pending' && tripStatus(ride) === 'upcoming' && <div className="button-row">
                            <button type="button" className="secondary" disabled={pending || !availability[ride.id]}
                              onClick={() => change(() => client.rpc('decide_request', { request: request.id, decision: 'accepted' }), 'Request accepted.')}>Accept</button>
                            <button type="button" className="text-button" disabled={pending}
                              onClick={() => change(() => client.rpc('decide_request', { request: request.id, decision: 'declined' }), 'Request declined.')}>Decline</button>
                          </div>}
                        </li>
                      ))}
                    </ul>
                  </RideCard>
                ))}
              </div>
            </>
          )}
          {view === 'My requests' && (
            <div className="ride-list">
              {!ownRequests.length && <p className="empty">You haven’t requested any seats yet. <Link href="/find">Find a ride</Link>.</p>}
              {ownRequests.map((request) => {
                const ride = rideById.get(request.ride_id);
                return ride && <RideCard key={request.id} ride={ride} openSeats={availability[ride.id]} driver={profiles[ride.driver_id]}>
                  <span className="status">{bookingLabel(request, ride)}</span>
                  <span className="status">Passenger</span>
                  {request.status === 'accepted' && tripStatus(ride) === 'upcoming' &&
                    <ContactLink email={contacts[request.id]} label="Email driver" missing="The driver hasn’t shared a contact email." />}
                  {['pending', 'accepted'].includes(request.status) && !ride.completed_at
                    && Date.parse(ride.departure_at) > Date.now() && <button type="button" className="secondary" disabled={pending}
                      onClick={() => {
                        const confirmed = request.status === 'accepted';
                        if (!confirmed || window.confirm('Cancel your confirmed seat and make it available to another rider?')) {
                          change(() => client.rpc('cancel_seat_request', { booking: request.id }),
                            confirmed ? 'Confirmed seat canceled. The seat is available again.' : 'Request canceled.');
                        }
                      }}>{request.status === 'accepted' ? 'Cancel confirmed seat' : 'Cancel request'}</button>}

                </RideCard>;
              })}
            </div>
          )}
        </>
      )}
    </main>
  );
}

function StudentGate({ client, user, mode, criteria, rideId, initialTab, initialIntent }) {
  const router = useRouter();
  const [status, setStatus] = useState(null);
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);
  const [intent, setIntent] = useState(mode === 'offer' ? 'post' : initialIntent);
  const gate = useRef(null);
  const checking = useRef(false);

  const check = useCallback(async () => {
    if (checking.current) return;
    checking.current = true;
    try {
      const [access, request] = await Promise.all([
        client.rpc('has_ride_access'),
        client.from('student_access').select('status').eq('user_id', user.id).maybeSingle(),
      ]);
      if (access.error || request.error) throw new Error('Access check failed.');
      setError('');
      setStatus(access.data ? 'approved' : request.data?.status === 'pending' ? 'pending' : 'unverified');
    } catch {
      setError('Could not check student access. Try again.');
      setStatus((current) => current === 'pending' ? current : 'unavailable');
    } finally {
      checking.current = false;
    }
  }, [client, user.id]);

  useEffect(() => { check(); }, [check]);
  useEffect(() => {
    if (status !== 'pending') return;
    const timer = window.setInterval(check, 2500);
    return () => window.clearInterval(timer);
  }, [status, check]);
  useEffect(() => { if (intent) gate.current?.focus(); }, [intent]);

  if (status === 'approved') return <RideWorkspace key={mode + (rideId ?? '') + (initialTab ?? '')} client={client} user={user} mode={mode} criteria={criteria} rideId={rideId} initialTab={initialTab} />;

  if (mode === 'my-rides') return <main id="main" className="workspace wrap">
    <h1>My Rides</h1>
    <div className="panel detail-card">
      {status === null ? <p role="status">Loading your rides…</p> :
        error ? <p role="alert">{error}</p> :
        <><p>Rides you post and seats you request will appear here.</p>
          <div className="button-row nearby"><Link href="/find">Find a ride</Link><Link href="/offer">Offer a ride</Link></div></>}
    </div>
  </main>;

  return <main id="main" className="workspace wrap">
    {mode === 'offer' ? <h1>Offer a Ride</h1> : <PublicRideBoard client={client} criteria={criteria} rideId={rideId} onAction={(next, target) => {
      if (next === 'post' && mode !== 'offer') {
        router.push('/offer');
        return;
      }
      if (next === 'request' && !rideId && target) {
        router.push(`/rides/${target}?request=1`);
        return;
      }
      if (next === intent) gate.current?.focus();
      else setIntent(next);
    }} />}
    {intent && <section className="panel verification-panel" ref={gate} tabIndex={-1}>
      <div className="demo-heading">
        <h2>{intent === 'post' ? 'Verify to post a ride' : 'Verify to request a seat'}</h2>
        {mode === 'offer' ? <Link className="secondary" href="/find">Browse rides</Link> :
          <button type="button" className="secondary" onClick={() => setIntent(null)}>Keep browsing</button>}
      </div>
      {status === null ? <p role="status">Checking your access…</p> :
        status === 'pending' ? <p role="status">Waiting for organizer approval. This page checks automatically and unlocks posting and seat requests as soon as you’re approved.</p> :
        <p>Sign in with your @wsu.edu email to request student verification. A CougsRide organizer reviews requests.</p>}
      {error && <p className="feedback error" role="alert">{error}</p>}
      <div className="button-row nearby">
        {status === 'unverified' && schoolEmail.test(user.email ?? '') && <button className="primary" type="button"
          disabled={pending} onClick={async () => {
            setPending(true);
            setError('');
            try {
              const result = await client.rpc('request_student_access');
              if (result.error) setError(result.error.message);
              else {
                setStatus('pending');
                await check();
              }
            } catch {
              setError('Could not submit your request. Try again.');
            } finally {
              setPending(false);
            }
          }}>Request student verification</button>}
        <button className="secondary" type="button" disabled={pending} onClick={check}>Check status</button>
      </div>
    </section>}
  </main>;
}

export default function CougsRide({ mode = 'home', criteria = blankCriteria, rideId, initialTab, initialIntent = null }) {
  const router = useRouter();
  const [account, setAccount] = useState({ ready: false, client: null, user: null });
  const [authError, setAuthError] = useState('');
  const [browseIntent, setBrowseIntent] = useState(mode === 'offer' ? 'post' : initialIntent);

  useEffect(() => {
    const client = getSupabase();
    if (!client) {
      setAccount({ ready: true, client: null, user: null });
      return;
    }
    const { data } = client.auth.onAuthStateChange((_event, session) => {
      setAccount({ ready: true, client, user: session?.user ?? null });
    });
    return () => data.subscription.unsubscribe();
  }, []);

  async function signOut() {
    setAuthError('');
    try {
      const { error } = await account.client.auth.signOut({ scope: 'local' });
      if (error) throw error;
    } catch {
      setAuthError('Could not sign out. Try again.');
    }
  }

  function openAccount(intent, target) {
    if (intent === 'post') {
      router.push('/offer');
      return;
    }
    if (intent === 'request' && !rideId && target) {
      router.push(`/rides/${target}?request=1`);
      return;
    }
    setBrowseIntent(intent);
    focusRideAccess();
  }

  let content;
  if (mode === 'home') {
    content = <main id="main" className="wrap"><Landing /></main>;
  } else if (!account.ready) {
    content = <main id="main" className="workspace wrap"><p role="status">Loading…</p></main>;
  } else if (!account.client) {
    content = <main id="main" className="workspace wrap"><p role="status">Ride access is temporarily unavailable.</p></main>;
  } else if (account.user && (mode === 'profile')) {
    content = <AccountProfile key={account.user.id} client={account.client} user={account.user} onSignOut={signOut} />;
  } else if (account.user && mode === 'sign-in') {
    content = <main id="main" className="workspace wrap"><p>You’re signed in. <Link href="/find">Find a Ride</Link></p></main>;
  } else if (account.user) {
    content = <StudentGate key={account.user.id + mode + (rideId ?? '')} client={account.client} user={account.user}
      mode={mode} criteria={criteria} rideId={rideId} initialTab={initialTab} initialIntent={initialIntent ?? browseIntent} />;
  } else {
    content = <main id="main" className="workspace wrap">
      {mode === 'offer' && <h1>Offer a Ride</h1>}
      {mode === 'my-rides' && <h1>My Rides</h1>}
      {(mode === 'find' || mode === 'detail') && <PublicRideBoard client={account.client}
        criteria={criteria} rideId={rideId} onAction={openAccount} />}
      <div className="signin-wrap"><AccountForm client={account.client} intent={browseIntent} standalone={mode === 'sign-in'} /></div>
    </main>;
  }

  return (
    <>
      <header className="site-header">
        <div className="wrap header-inner">
          <Link className="wordmark" href="/" aria-label="CougsRide home"><span aria-hidden="true">↗</span>CougsRide</Link>
          <nav className="site-nav" aria-label="Main navigation">
            <Link href="/find" aria-current={mode === 'find' ? 'page' : undefined}>Find a Ride</Link>
            <Link href="/offer" aria-current={mode === 'offer' ? 'page' : undefined}>Offer a Ride</Link>
            <Link href="/my-rides" aria-current={mode === 'my-rides' ? 'page' : undefined}>My Rides</Link>
            {account.user && <Link href="/profile" aria-current={mode === 'profile' ? 'page' : undefined}>Profile</Link>}
          </nav>
          {account.user ? <button type="button" className="secondary" onClick={signOut}>Sign out</button> : <Link className="secondary" href="/sign-in">Login / Sign Up</Link>}
        </div>
      </header>
      {authError && <p className="wrap feedback error" role="alert">{authError}</p>}
      {content}
    </>
  );
}
