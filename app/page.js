'use client';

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

function AccountForm({ client, intent }) {
  const [register, setRegister] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');

  async function submit(event) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const credentials = { email: fields.get('email').trim(), password: fields.get('password') };
    if (register && !schoolEmail.test(credentials.email)) {
      setError('Use your @wsu.edu email to register.');
      return;
    }
    setPending(true);
    setError('');
    try {
      const result = register
        ? await client.auth.signUp({ ...credentials, options: { data: { display_name: fields.get('name').trim() } } })
        : await client.auth.signInWithPassword(credentials);
      if (result.error) setError(result.error.message);
      else if (!result.data.session) setError('Account created. Check your email to finish signing in.');
    } catch {
      setError('Could not connect. Try again.');
    } finally {
      setPending(false);
    }
  }

  return (
    <section className="panel account-panel" id="ride-access" tabIndex={-1}>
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
  return (
    <section className="panel" aria-labelledby="ride-form-title">
      <h2 id="ride-form-title">{editing ? 'Edit ride' : 'Post a ride'}</h2>
      <p className="muted">Use a public pickup spot. Departure is shown in your local time.</p>
      <form className="ride-form" onSubmit={submit}>
        <label>Pickup location<input name="origin" placeholder="WSU Visitor Center" defaultValue={editing?.origin} maxLength={100} required /></label>
        <label>Destination<input name="destination" placeholder="Spokane Airport" defaultValue={editing?.destination ?? destination} list="nearby-destinations" maxLength={100} required /></label>
        <datalist id="nearby-destinations">{localDestinations.map((place) => <option key={place} value={place} />)}</datalist>
        <label>Vehicle<input name="vehicle" placeholder="Blue Toyota Corolla" defaultValue={editing?.vehicle ?? ''} maxLength={80} required /></label>
        <label>Departure<input name="departure" type="datetime-local" defaultValue={editing ? localDateTime(editing.departure_at) : ''} required /></label>
        <label>Seats offered<input name="seats" type="number" min="1" max="8" defaultValue={editing?.seats ?? 1} required /></label>
        <label>Suggested gas share (USD)<input name="contribution" type="number" min="0" max="100" step="0.01"
          defaultValue={editing ? (editing.contribution_cents / 100).toFixed(2) : '0.00'} required /></label>
        <div className="button-row form-actions">
          <button className="primary" type="submit" disabled={pending}>{pending ? 'Saving…' : editing ? 'Save changes' : 'Post ride'}</button>
          <button type="button" className="secondary" disabled={pending} onClick={cancel}>Cancel</button>
        </div>
      </form>
    </section>
  );
}

function Reputation({ profile }) {
  if (!profile) return null;
  return <span>{profile.display_name} · {profile.rating_count
    ? `★ ${profile.average_stars}/5 (${profile.rating_count} ${profile.rating_count === 1 ? 'rating' : 'ratings'})`
    : 'New rider'}</span>;
}

function RatingForm({ submitted, label, pending, submit }) {
  const [score, setScore] = useState('5');
  if (submitted) return <p className="muted">Your rating: {submitted.stars}/5</p>;
  return <form className="button-row rating-form" onSubmit={(event) => {
    event.preventDefault();
    submit(Number(score));
  }}>
    <label>{label}<select value={score} onChange={(event) => setScore(event.target.value)}>
      {[5, 4, 3, 2, 1].map((stars) => <option key={stars} value={stars}>{stars} / 5</option>)}
    </select></label>
    <button className="secondary" type="submit" disabled={pending}>Submit rating</button>
  </form>;
}

function RideCard({ ride, openSeats, highlighted, driver, children }) {
  return (
    <article className={highlighted ? "panel ride-card highlighted-ride" : "panel ride-card"}>
      <div className="route">
        <div><span>Pickup</span><strong>{ride.origin}</strong></div>
        <div><span>Destination</span><strong>{ride.destination}</strong></div>
      </div>
      <dl>
        <div><dt>Departure</dt><dd>{dateTime.format(new Date(ride.departure_at))}</dd></div>
        <div><dt>Open seats</dt><dd>{openSeats ?? '—'}</dd></div>
        <div><dt>Gas share</dt><dd>{displayPrice(ride.contribution_cents)}</dd></div>
        {ride.vehicle !== undefined && <div><dt>Vehicle</dt><dd>{ride.vehicle ?? 'Not listed'}</dd></div>}
        {driver && <div><dt>Driver</dt><dd><Reputation profile={driver} /></dd></div>}
      </dl>
      {children}
    </article>
  );
}

const sampleTrips = [
  { id: 'spokane', origin: 'WSU Visitor Center', destination: 'Spokane Airport', seats: 2, contribution_cents: 1000 },
  { id: 'seattle', origin: 'WSU Visitor Center', destination: 'Seattle', seats: 3, contribution_cents: 2200 },
  { id: 'walmart', origin: 'WSU Visitor Center', destination: 'Walmart Supercenter (Pullman)', seats: 2, contribution_cents: 300 },
  { id: 'campus', origin: 'Downtown Pullman', destination: 'WSU Campus', seats: 1, contribution_cents: 0 },
  { id: 'moscow', origin: 'WSU Visitor Center', destination: 'Moscow', seats: 1, contribution_cents: 0 },
];

function DemoPreview({ onClose }) {
  const [selected, setSelected] = useState(sampleTrips[0].id);
  const trip = sampleTrips.find(({ id }) => id === selected);
  const heading = useRef(null);
  useEffect(() => { heading.current?.focus(); }, []);

  return (
    <section className="panel demo-panel wrap" aria-labelledby="demo-title">
      <div className="demo-heading">
        <div><p className="eyebrow">Interactive preview</p><h2 id="demo-title" ref={heading} tabIndex={-1}>Explore sample trips</h2></div>
        <button className="secondary" type="button" onClick={onClose}>Close preview</button>
      </div>
      <p className="muted">Pick a destination to compare cost and seat availability. These sample trips can’t be booked.</p>
      <div className="demo-grid">
        <RideMap rides={sampleTrips} selected={selected} onSelect={setSelected} />
        <div className="demo-details">
          <label>Sample destination<select value={selected} onChange={(event) => setSelected(event.target.value)}>
            {sampleTrips.map(({ id, destination }) => <option key={id} value={id}>{destination}</option>)}
          </select></label>
          <dl aria-live="polite">
            <div><dt>Pickup</dt><dd>{trip.origin}</dd></div>
            <div><dt>Open seats</dt><dd>{trip.seats}</dd></div>
            <div><dt>Gas share</dt><dd>{displayPrice(trip.contribution_cents)}</dd></div>
          </dl>
        </div>
      </div>
    </section>
  );
}

function PublicRideBoard({ client, onAction }) {
  const [rides, setRides] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [query, setQuery] = useState('');
  const [mapMode, setMapMode] = useState(false);
  const [selectedRide, setSelectedRide] = useState(null);

  useEffect(() => {
    let active = true;
    client.rpc('browse_public_rides').then(({ data, error: requestError }) => {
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

  const matches = useMemo(() => rides.filter((ride) =>
    ride.destination.toLowerCase().includes(query.trim().toLowerCase())
  ), [rides, query]);

  return <section className="public-board" aria-labelledby="public-board-title">
    <div className="workspace-heading">
      <div><p className="eyebrow">Open to browse</p><h2 id="public-board-title">Find a ride</h2></div>
      <button type="button" className="primary" onClick={() => onAction('post')}>Post a ride</button>
    </div>
    <p className="muted">Explore upcoming rides to popular destinations. Membership verification is required to request a seat or post a ride.</p>
    <div className="panel results-toolbar">
      <label className="public-search">Destination<input placeholder="Try Walmart or WSU Campus" value={query}
        onChange={(event) => setQuery(event.target.value)} /></label>
      <button className="secondary" type="button" aria-pressed={mapMode} onClick={() => setMapMode(!mapMode)}>Map view</button>
    </div>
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
            <button className="secondary" type="button" disabled={ride.open_seats < 1}
              onClick={() => onAction('request')}>{ride.open_seats ? 'Request seat' : 'Ride full'}</button>
          </RideCard>)}
          {!matches.length && <p className="empty">No upcoming rides match your search.</p>}
        </div>
      </>
    )}
  </section>;
}

function focusRideAccess() {
  document.getElementById('ride-access')?.focus();
}

function RideWorkspace({ client, user }) {
  const [view, setView] = useState('Find rides');
  const [rides, setRides] = useState([]);
  const [requests, setRequests] = useState([]);
  const [availability, setAvailability] = useState({});
  const [filter, setFilter] = useState({ destination: '', date: '' });
  const [editing, setEditing] = useState(null);
  const [destination, setDestination] = useState('');
  const [profiles, setProfiles] = useState({});
  const [ratings, setRatings] = useState({});
  const [mapMode, setMapMode] = useState(false);
  const [selectedRide, setSelectedRide] = useState(null);
  const [sort, setSort] = useState('departure');
  const [openOnly, setOpenOnly] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [loading, setLoading] = useState(true);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    const [listed, bookings, seats, people, reviews] = await Promise.all([
      client.from('rides').select('*').order('departure_at').order('id'),
      client.from('ride_requests').select('*').order('created_at'),
      client.rpc('ride_availability'),
      client.rpc('rider_profiles'),
      client.from('ride_ratings').select('booking_id, stars'),
    ]);
    if (listed.error || bookings.error || seats.error || people.error || reviews.error) throw new Error('Could not load rides. Refresh to try again.');
    setRides(listed.data);
    setRequests(bookings.data);
    setProfiles(Object.fromEntries(people.data.map((profile) => [profile.user_id, profile])));
    setRatings(Object.fromEntries(reviews.data.map((review) => [review.booking_id, review])));
    setAvailability(Object.fromEntries(seats.data.map((row) => [row.ride_id, row.open_seats])));
  }, [client]);

  useEffect(() => {
    load().catch((failure) => setError(failure.message)).finally(() => setLoading(false));
  }, [load]);

  async function change(operation, success, after) {
    if (pending) return;
    setPending(true);
    setError('');
    setMessage('');
    try {
      const result = await operation();
      if (result.error) throw new Error(result.error.code === '23505'
        ? 'You already submitted this request or rating.' : result.error.message);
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
    const departure = new Date(form.get('departure'));
    if (departure <= new Date()) {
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
    const operation = editing
      ? () => client.rpc('edit_ride', {
          ride: editing.id, new_origin: details.origin, new_destination: details.destination,
          new_departure: details.departure_at, new_seats: details.seats, new_contribution: details.contribution_cents, new_vehicle: details.vehicle,
        })
      : () => client.from('rides').insert(details);
    change(operation, editing ? 'Ride updated.' : 'Ride posted.', () => setShowForm(false));
  }

  const ownRequests = requests.filter((request) => request.passenger_id === user.id);
  const rideById = new Map(rides.map((ride) => [ride.id, ride]));
  const found = useMemo(() => {
    const matching = rides.filter((ride) =>
      !ride.completed_at && Date.parse(ride.departure_at) > Date.now()
      && ride.destination.toLowerCase().includes(filter.destination.trim().toLowerCase())
      && (!filter.date || localDateTime(ride.departure_at).startsWith(filter.date))
      && (!openOnly || availability[ride.id] > 0)
    );
    if (sort === 'price') matching.sort((a, b) => a.contribution_cents - b.contribution_cents);
    if (sort === 'seats') matching.sort((a, b) => (availability[b.id] ?? 0) - (availability[a.id] ?? 0));
    return matching;
  }, [rides, filter, openOnly, sort, availability]);
  const ownRides = rides.filter((ride) => ride.driver_id === user.id);

  function rate(booking, score) {
    change(() => client.rpc('rate_rider', { booking, score }), 'Rating submitted.');
  }

  return (
    <main id="main" className="workspace wrap">
      <div className="workspace-heading">
        <div><p className="eyebrow">WSU carpooling</p><h1>{view}</h1></div>
        <div className="button-row">
          <Reputation profile={profiles[user.id]} />
          <button className="primary" type="button" disabled={pending} onClick={() => openForm()}>Post a ride</button>
        </div>
      </div>
      <nav className="view-nav" aria-label="Ride workspace">
        {['Find rides', 'My rides', 'My requests'].map((name) => (
          <button key={name} type="button" aria-pressed={view === name} onClick={() => {
            setView(name);
            setShowForm(false);
            setMessage('');
            setError('');
            load().catch((failure) => setError(failure.message));
          }}>{name}</button>
        ))}
      </nav>
      {message && <p className="feedback" role="status">{message}</p>}
      {error && <p className="feedback error" role="alert">{error}</p>}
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
              <div className="panel filters">
                <label>Destination<input placeholder="Try Spokane or Seattle" value={filter.destination}
                  onChange={(event) => setFilter({ ...filter, destination: event.target.value })} /></label>
                <label>Departure date<input type="date" value={filter.date}
                  onChange={(event) => setFilter({ ...filter, date: event.target.value })} /></label>
                <button className="secondary" type="button" onClick={() => {
                  setFilter({ destination: '', date: '' });
                  setOpenOnly(false);
                }}>Clear filters</button>
              </div>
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
                    {ride.driver_id === user.id ? <span className="status">Your listing</span>
                      : booking ? <span className="status">{booking.status}</span>
                      : <button type="button" className="secondary" disabled={pending || !availability[ride.id]}
                          onClick={() => change(() => client.rpc('request_seat', { ride: ride.id }), 'Seat requested.')}>
                          {availability[ride.id] ? 'Request seat' : 'Ride full'}
                        </button>}
                  </RideCard>;
                })}
              </div>
              {!found.length && <p className="empty">No upcoming rides match your search.</p>}
            </>
          )}
          {view === 'My rides' && (
            <>
              {showForm && <RideForm key={editing?.id ?? destination} editing={editing} destination={destination} submit={submitRide}
                cancel={() => setShowForm(false)} pending={pending} />}
              {!ownRides.length && !showForm && <p className="empty">You haven’t posted any rides yet.</p>}
              <div className="ride-list">
                {ownRides.map((ride) => (
                  <RideCard key={ride.id} ride={ride} openSeats={availability[ride.id]} driver={profiles[ride.driver_id]}>
                    {ride.completed_at ? <span className="status">Completed</span> : <div className="button-row">
                      <button type="button" className="secondary" disabled={pending} onClick={() => openForm(ride)}>Edit</button>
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
                          <Reputation profile={profiles[request.passenger_id]} />
                          <span>Seat request · {dateTime.format(new Date(request.created_at))}</span>
                          <span className="status">{request.status}</span>
                          {request.status === 'accepted' && ride.completed_at && <RatingForm label="Rate passenger"
                            submitted={ratings[request.id]} pending={pending} submit={(score) => rate(request.id, score)} />}
                          {request.status === 'pending' && !ride.completed_at && <div className="button-row">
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
              {!ownRequests.length && <p className="empty">Your seat requests will appear here.</p>}
              {ownRequests.map((request) => {
                const ride = rideById.get(request.ride_id);
                return ride && <RideCard key={request.id} ride={ride} openSeats={availability[ride.id]} driver={profiles[ride.driver_id]}>
                  <span className="status">{request.status}</span>
                  {request.status === 'accepted' && ride.completed_at && <RatingForm label="Rate driver"
                    submitted={ratings[request.id]} pending={pending} submit={(score) => rate(request.id, score)} />}
                </RideCard>;
              })}
            </div>
          )}
        </>
      )}
    </main>
  );
}

function StudentGate({ client, user }) {
  const [status, setStatus] = useState(null);
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);
  const [intent, setIntent] = useState(null);
  const gate = useRef(null);

  const check = useCallback(async () => {
    const [access, request] = await Promise.all([
      client.rpc('has_ride_access'),
      client.from('student_access').select('status').eq('user_id', user.id).maybeSingle(),
    ]);
    if (access.error || request.error) {
      setError('Could not check student access. Try again.');
      setStatus('unavailable');
    } else {
      setStatus(access.data ? 'approved' : request.data?.status === 'pending' ? 'pending' : 'unverified');
    }
  }, [client, user.id]);

  useEffect(() => { check(); }, [check]);
  useEffect(() => { if (intent) gate.current?.focus(); }, [intent]);

  if (status === 'approved') return <RideWorkspace client={client} user={user} />;

  return <main id="main" className="workspace wrap">
    <PublicRideBoard client={client} onAction={(next) => {
      if (next === intent) gate.current?.focus();
      else setIntent(next);
    }} />
    {intent && <section className="panel verification-panel" ref={gate} tabIndex={-1}>
      <div className="demo-heading">
        <h2>{intent === 'post' ? 'Verify to post a ride' : 'Verify to request a seat'}</h2>
        <button type="button" className="secondary" onClick={() => setIntent(null)}>Keep browsing</button>
      </div>
      {status === null ? <p role="status">Checking your access…</p> :
        status === 'pending' ? <p>Your request is pending. You can keep browsing while the organizer reviews it.</p> :
        <p>Sign in with your @wsu.edu email to request student verification. A CougsRide organizer reviews requests.</p>}
      {error && <p className="feedback error" role="alert">{error}</p>}
      <div className="button-row nearby">
        {status === 'unverified' && schoolEmail.test(user.email ?? '') && <button className="primary" type="button"
          disabled={pending} onClick={async () => {
            setPending(true);
            setError('');
            const result = await client.rpc('request_student_access');
            if (result.error) setError(result.error.message);
            else await check();
            setPending(false);
          }}>Request student verification</button>}
        <button className="secondary" type="button" disabled={pending} onClick={check}>Check status</button>
      </div>
    </section>}
  </main>;
}

export default function Home() {
  const [account, setAccount] = useState({ ready: false, client: null, user: null });
  const [authError, setAuthError] = useState('');
  const [preview, setPreview] = useState(false);
  const [browseIntent, setBrowseIntent] = useState(null);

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

  return (
    <>
      <header className="site-header">
        <div className="wrap header-inner">
          <a className="wordmark" href="/" aria-label="CougsRide home"><span aria-hidden="true">↗</span>CougsRide</a>
          {account.user && <div className="button-row">
            <span className="account-name">{account.user.user_metadata.display_name || account.user.email}</span>
            <button type="button" className="secondary" onClick={async () => {
              const { error } = await account.client.auth.signOut({ scope: 'local' });
              setAuthError(error ? 'Could not sign out. Try again.' : '');
            }}>Sign out</button>
          </div>}
        </div>
      </header>
      {authError && <p className="wrap feedback error" role="alert">{authError}</p>}
      {account.user ? <StudentGate key={account.user.id} client={account.client} user={account.user} /> : (
        <main id="main" className="landing wrap">
          <section className="hero">
            <p className="eyebrow">Washington State University</p>
            <h1>Share the ride.</h1>
            <p className="hero-copy">Find a seat or offer one. A carpool board for WSU students traveling around Pullman and beyond.</p>
            <button className="preview-button" type="button" aria-expanded={preview} onClick={() => setPreview(!preview)}>
              {preview ? 'Hide sample trips' : 'Explore the map'} <span aria-hidden="true">↗</span>
            </button>
            <div className="route-art" aria-hidden="true">
              <span className="route-label"><i />Pullman</span>
              <span className="route-label"><i />Spokane</span>
              <span className="route-label"><i />Seattle</span>
            </div>
          </section>
          {!account.ready ? <p role="status">Loading sign-in…</p> : account.client ? <AccountForm client={account.client} intent={browseIntent} /> :
            <p className="panel" role="status">Connect Supabase to enable accounts and ride listings.</p>}
          {account.client && <PublicRideBoard client={account.client} onAction={(intent) => {
            setBrowseIntent(intent);
            focusRideAccess();
          }} />}
          {preview && <DemoPreview onClose={() => setPreview(false)} />}
        </main>
      )}
    </>
  );
}
