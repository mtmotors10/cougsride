'use client';

import { useEffect, useMemo, useRef, useState } from 'react';

const places = [
  [/tri-cities|pasco|kennewick|richland/i, [46.23, -119.12]],
  [/walmart/i, [46.71, -117.17]],
  [/safeway/i, [46.72, -117.17]],
  [/downtown pullman/i, [46.73, -117.18]],
  [/wsu campus/i, [46.73, -117.15]],
  [/spokane.*airport|\bgeg\b/i, [47.62, -117.53]],
  [/\bseatac\b|seattle.*airport/i, [47.45, -122.31]],
  [/pullman.*airport|\bpuw\b/i, [46.74, -117.11]],
  [/\b(wsu|pullman)\b/i, [46.73, -117.16]],
  [/\bspokane\b/i, [47.66, -117.43]],
  [/\bseattle\b/i, [47.61, -122.33]],
  [/\bmoscow\b/i, [46.73, -117.00]],
  [/\blewiston\b/i, [46.42, -117.02]],
  [/\bcolfax\b/i, [46.88, -117.36]],
];

function point(place) {
  return places.find(([pattern]) => pattern.test(place))?.[1];
}

function markerLabel(value) {
  const label = document.createElement('span');
  label.textContent = value;
  return label;
}

export default function RideMap({ rides, onSelect, selected }) {
  const container = useRef(null);
  const [failed, setFailed] = useState(false);
  const routes = useMemo(() => rides.flatMap((ride) => {
    const start = point(ride.origin);
    const end = point(ride.destination);
    return start && end ? [{ ride, start, end }] : [];
  }), [rides]);

  useEffect(() => {
    if (!container.current) return;
    let map;
    let canceled = false;

    import('leaflet').then((leaflet) => {
      if (canceled) return;
      map = leaflet.map(container.current, { scrollWheelZoom: false, maxZoom: 16 });
      leaflet.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 16,
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
      }).addTo(map);

      const bounds = leaflet.latLngBounds([]);
      const ordered = [...routes].sort((a, b) => Number(a.ride.id === selected) - Number(b.ride.id === selected));
      for (const { ride, start, end } of ordered) {
        const active = ride.id === selected;
        bounds.extend(start).extend(end);
        leaflet.polyline([start, end], {
          color: active ? '#921a43' : '#715269',
          weight: active ? 5 : 3,
          dashArray: active ? '9 6' : '4 7',
        }).addTo(map).on('click', () => onSelect(ride.id));
        leaflet.circleMarker(start, {
          radius: 5, color: '#812344', fillColor: '#fff', fillOpacity: 1, interactive: false,
        }).addTo(map);
        leaflet.circleMarker(end, {
          radius: active ? 9 : 7, color: '#fff', fillColor: active ? '#921a43' : '#715269', fillOpacity: 1,
        }).addTo(map).bindTooltip(markerLabel(ride.destination)).on('click', () => onSelect(ride.id));
      }

      if (bounds.isValid()) map.fitBounds(bounds, { padding: [35, 35], maxZoom: 12, animate: false });
      else map.setView([46.73, -117.16], 8);
    }).catch(() => {
      if (!canceled) setFailed(true);
    });

    return () => {
      canceled = true;
      map?.remove();
    };
  }, [routes, onSelect, selected]);

  return (
    <div className="map-block">
      {failed ? <p className="empty">The map could not load. Trip details are available in the list.</p> :
        <div className="ride-map" ref={container} aria-label="Map of approximate pickup and destination areas" />}
      <p className="map-note">
        Map lines connect approximate pickup and destination areas. They do not show driving directions.
        {routes.length < rides.length && ' Some trips use locations outside the mapped area. They are still listed below.'}
      </p>
    </div>
  );
}
