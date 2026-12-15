'use client';

import { useCallback, useEffect, useState } from 'react';
import { getSupabase } from './supabase';

const currency = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });
const dateTime = new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeStyle: 'short' });

function displayPrice(cents) {
  return cents ? currency.format(cents / 100) : 'Free';
}

function localDateTime(value) {
  const date = new Date(value);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

function AccountForm({ client }) {
  const [register, setRegister] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');

  async function submit(event) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const credentials = { email: fields.get('email').trim(), password: fields.get('password') };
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
    <section className="panel account-panel">
      <h2>{register ? 'Create an account' : 'Sign in'}</h2>
      <form className="form-stack" onSubmit={submit}>
        {register && <label>Name<input name="name" autoComplete="name" maxLength={70} required /></label>}
        <label>Email<input name="email" type="email" autoComplete="email" required /></label>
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

function RideForm({ editing, submit, cancel, pending }) {
  return (
    <section className="panel" aria-labelledby="ride-form-title">
      <h2 id="ride-form-title">{editing ? 'Edit ride' : 'Post a ride'}</h2>
      <p className="muted">Use a public pickup spot. Departure is shown in your local time.</p>
      <form className="ride-form" onSubmit={submit}>
        <label>Pickup location<input name="origin" placeholder="WSU Visitor Center" defaultValue={editing?.origin} maxLength={100} required /></label>
        <label>Destination<input name="destination" placeholder="Spokane Airport" defaultValue={editing?.destination} maxLength={100} required /></label>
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

function RideCard({ ride, openSeats, children }) {
  return (
    <article className="panel ride-card">
      <div className="route">
        <div><span>Pickup</span><strong>{ride.origin}</strong></div>
        <div><span>Destination</span><strong>{ride.destination}</strong></div>
      </div>
      <dl>
        <div><dt>Departure</dt><dd>{dateTime.format(new Date(ride.departure_at))}</dd></div>
        <div><dt>Open seats</dt><dd>{openSeats ?? '—'}</dd></div>
        <div><dt>Gas share</dt><dd>{displayPrice(ride.contribution_cents)}</dd></div>
      </dl>
      {children}
    </article>
  );
}

function RideWorkspace({ client, user }) {
  const [view, setView] = useState('Find rides');
  const [rides, setRides] = useState([]);
  const [requests, setRequests] = useState([]);
  const [availability, setAvailability] = useState({});
  const [filter, setFilter] = useState({ destination: '', date: '' });
  const [editing, setEditing] = useState(null);
  const [showForm, setShowForm] = useState(false);
  const [loading, setLoading] = useState(true);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    const [listed, bookings, seats] = await Promise.all([
      client.from('rides').select('*').order('departure_at').order('id'),
      client.from('ride_requests').select('*').order('created_at'),
      client.rpc('ride_availability'),
    ]);
    if (listed.error || bookings.error || seats.error) throw new Error('Could not load rides. Refresh to try again.');
    setRides(listed.data);
    setRequests(bookings.data);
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

  function openForm(ride = null) {
    setEditing(ride);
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
      departure_at: departure.toISOString(),
      seats: Number(form.get('seats')),
      contribution_cents: Math.round(Number(form.get('contribution')) * 100),
    };
    const operation = editing
      ? () => client.rpc('edit_ride', {
          ride: editing.id, new_origin: details.origin, new_destination: details.destination,
          new_departure: details.departure_at, new_seats: details.seats, new_contribution: details.contribution_cents,
        })
      : () => client.from('rides').insert(details);
    change(operation, editing ? 'Ride updated.' : 'Ride posted.', () => setShowForm(false));
  }

  const ownRequests = requests.filter((request) => request.passenger_id === user.id);
  const rideById = new Map(rides.map((ride) => [ride.id, ride]));
  const found = rides.filter((ride) =>
    Date.parse(ride.departure_at) > Date.now()
    && ride.destination.toLowerCase().includes(filter.destination.trim().toLowerCase())
    && (!filter.date || localDateTime(ride.departure_at).startsWith(filter.date))
  );
  const ownRides = rides.filter((ride) => ride.driver_id === user.id);

  return (
    <main id="main" className="workspace wrap">
      <div className="workspace-heading">
        <div><p className="eyebrow">WSU carpooling</p><h1>{view}</h1></div>
        <button className="primary" type="button" disabled={pending} onClick={() => openForm()}>Post a ride</button>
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
              <div className="panel filters">
                <label>Destination<input placeholder="Try Spokane or Seattle" value={filter.destination}
                  onChange={(event) => setFilter({ ...filter, destination: event.target.value })} /></label>
                <label>Departure date<input type="date" value={filter.date}
                  onChange={(event) => setFilter({ ...filter, date: event.target.value })} /></label>
                <button className="secondary" type="button" onClick={() => setFilter({ destination: '', date: '' })}>Clear filters</button>
              </div>
              <p className="results-count" role="status">{found.length} {found.length === 1 ? 'ride' : 'rides'} found</p>
              <div className="ride-list">
                {found.map((ride) => {
                  const booking = ownRequests.find((request) => request.ride_id === ride.id);
                  return <RideCard key={ride.id} ride={ride} openSeats={availability[ride.id]}>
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
              {showForm && <RideForm key={editing?.id ?? 'new'} editing={editing} submit={submitRide}
                cancel={() => setShowForm(false)} pending={pending} />}
              {!ownRides.length && !showForm && <p className="empty">You haven’t posted any rides yet.</p>}
              <div className="ride-list">
                {ownRides.map((ride) => (
                  <RideCard key={ride.id} ride={ride} openSeats={availability[ride.id]}>
                    <div className="button-row">
                      <button type="button" className="secondary" disabled={pending} onClick={() => openForm(ride)}>Edit</button>
                      <button type="button" className="text-button" disabled={pending} onClick={() => {
                        if (window.confirm('Delete this ride and its seat requests?')) {
                          change(() => client.from('rides').delete().eq('id', ride.id), 'Ride deleted.', () => setShowForm(false));
                        }
                      }}>Delete</button>
                    </div>
                    <ul className="requests">
                      {requests.filter((request) => request.ride_id === ride.id).map((request) => (
                        <li key={request.id}>
                          <span>Seat request · {dateTime.format(new Date(request.created_at))}</span>
                          <span className="status">{request.status}</span>
                          {request.status === 'pending' && <div className="button-row">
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
                return ride && <RideCard key={request.id} ride={ride} openSeats={availability[ride.id]}>
                  <span className="status">{request.status}</span>
                </RideCard>;
              })}
            </div>
          )}
        </>
      )}
    </main>
  );
}

export default function Home() {
  const [account, setAccount] = useState({ ready: false, client: null, user: null });
  const [authError, setAuthError] = useState('');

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
      {account.user ? <RideWorkspace key={account.user.id} client={account.client} user={account.user} /> : (
        <main id="main" className="landing wrap">
          <section className="hero">
            <p className="eyebrow">Washington State University</p>
            <h1>Share the ride.</h1>
            <p className="hero-copy">Find a seat or offer one. A carpool board for WSU students traveling around Pullman and beyond.</p>
            <div className="route-art" aria-hidden="true">
              <span className="route-label"><i />Pullman</span>
              <span className="route-label"><i />Spokane</span>
              <span className="route-label"><i />Seattle</span>
            </div>
          </section>
          {!account.ready ? <p role="status">Loading sign-in…</p> : account.client ? <AccountForm client={account.client} /> :
            <p className="panel" role="status">Connect Supabase to enable accounts and ride listings.</p>}
        </main>
      )}
    </>
  );
}
