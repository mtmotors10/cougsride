'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { readAll, summarizeActivity } from './ride-activity';

const dateOnly = new Intl.DateTimeFormat('en-US', { dateStyle: 'long' });
const tripDate = new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeStyle: 'short' });
const tripFields = 'id,origin,destination,departure_at,completed_at';

function TripList({ title, trips, empty }) {
  return <div className="profile-trip-group">
    <h3>{title}</h3>
    {trips.length ? <ul className="profile-trip-list">
      {trips.map((trip) => <li key={trip.id}>
        <div>
          <Link href={`/rides/${trip.id}`}>{trip.origin} <span aria-hidden="true">→</span> {trip.destination}</Link>
          <time dateTime={trip.departure_at}>{tripDate.format(new Date(trip.departure_at))}</time>
        </div>
        <span className="status">{trip.involvement}</span>
      </li>)}
    </ul> : <p className="muted">{empty}</p>}
  </div>;
}

export default function AccountProfile({ client, user, onSignOut }) {
  const [activity, setActivity] = useState(null);
  const [loadError, setLoadError] = useState(false);
  const [editing, setEditing] = useState(false);
  const [pending, setPending] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [notice, setNotice] = useState(null);
  const nameField = useRef(null);
  const editButton = useRef(null);
  const profile = user.user_metadata ?? {};
  const name = profile.display_name?.trim() || 'CougsRide member';
  const initials = name.split(/\s+/).slice(0, 2).map((part) => [...part][0]).join('').toUpperCase();

  useEffect(() => {
    let active = true;
    Promise.all([
      readAll(() => client.from('rides').select(tripFields).eq('driver_id', user.id).order('id')),
      readAll(() => client.from('ride_requests').select(`status,ride:rides(${tripFields})`)
        .eq('passenger_id', user.id).order('id')),
    ]).then(([rides, requests]) => {
      if (active) setActivity(summarizeActivity(rides, requests));
    }).catch(() => { if (active) setLoadError(true); });
    return () => { active = false; };
  }, [client, user.id]);

  useEffect(() => { if (editing) nameField.current?.focus(); }, [editing]);

  function closeEditor() {
    setEditing(false);
    editButton.current?.focus();
  }

  async function save(event) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const displayName = fields.get('name').trim();
    const contact = fields.get('contact').trim();

    if (!displayName) {
      setNotice({ error: true, text: 'Enter your name.' });
      return;
    }

    setPending(true);
    setNotice(null);
    try {
      const { error } = await client.auth.updateUser({ data: {
        display_name: displayName, ride_contact: contact,
      } });
      if (error) throw error;
      setNotice({ text: 'Profile updated.' });
      closeEditor();
    } catch {
      setNotice({ error: true, text: 'Could not save your profile. Try again.' });
    } finally {
      setPending(false);
    }
  }

  return <main className="workspace wrap account-page" id="main">
    <p className="eyebrow">Your account</p>
    <h1>Profile</h1>
    <section className="panel profile-header" aria-label="Account overview">
      <div className="profile-avatar" aria-hidden="true">{initials}</div>
      <div className="profile-identity">
        <h2>{name}</h2>
        <p>{user.email}</p>
        {user.created_at && <p className="muted">Member since {dateOnly.format(new Date(user.created_at))}</p>}
      </div>
      <button ref={editButton} className="secondary" type="button" aria-expanded={editing}
        aria-controls="account-settings" onClick={() => { setNotice(null); setEditing(true); }}>Edit Profile</button>
    </section>

    <section className="panel profile-section" aria-labelledby="activity-heading">
      <h2 id="activity-heading">My Activity</h2>
      {loadError ? <p role="alert">Couldn’t load your activity. Refresh to try again.</p> :
        !activity ? <p role="status">Loading your activity…</p> :
        <dl className="activity-grid">
          <div><dt>Rides Offered</dt><dd>{activity.offered}</dd></div>
          <div><dt>Rides Taken</dt><dd>{activity.taken}</dd><p>Completed passenger trips</p></div>
          <div><dt>Upcoming Trips</dt><dd>{activity.upcoming.length}</dd></div>
          <div><dt>Pending Requests</dt><dd>{activity.pending}</dd></div>
        </dl>}
    </section>

    <section className="panel profile-section" aria-labelledby="trips-heading">
      <div className="demo-heading">
        <h2 id="trips-heading">My Trips</h2>
        <Link href="/my-rides">Manage rides</Link>
      </div>
      {activity && <div className="profile-trips">
        <TripList title="Upcoming" trips={activity.upcoming} empty="No upcoming rides offered or confirmed." />
        <TripList title="Completed" trips={activity.completed} empty="No rides marked complete yet." />
        {activity.departed.length > 0 && <TripList title="Departed, completion unconfirmed" trips={activity.departed} />}
      </div>}
      {loadError && <p className="muted">Trip history is unavailable right now.</p>}
    </section>

    <section className="panel profile-section" id="account-settings" aria-labelledby="settings-heading">
      <h2 id="settings-heading">Account Settings</h2>
      <p>Sign-in email <strong>{user.email}</strong></p>
      {editing && <form className="form-stack profile-form" onSubmit={save}>
        <label>Display name<input name="name" ref={nameField} defaultValue={profile.display_name ?? ''}
          autoComplete="name" maxLength={70} required /></label>
        <label>Ride contact email (optional)<input type="email" name="contact" maxLength={254}
          defaultValue={profile.ride_contact ?? ''} /></label>
        <p className="muted">Shared with your driver or passenger after a seat is confirmed.</p>
        <div className="button-row">
          <button className="primary" type="submit" disabled={pending}>{pending ? 'Saving…' : 'Save profile'}</button>
          <button className="secondary" type="button" disabled={pending} onClick={closeEditor}>Cancel</button>
        </div>
      </form>}
      {notice && <p className={notice.error ? 'feedback error' : 'feedback'} role={notice.error ? 'alert' : 'status'}>{notice.text}</p>}
      <button className="secondary" type="button" disabled={signingOut} onClick={async () => {
        setSigningOut(true);
        try { await onSignOut(); } finally { setSigningOut(false); }
      }}>{signingOut ? 'Signing out…' : 'Sign out'}</button>
    </section>
  </main>;
}
