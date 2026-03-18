/* ═══════════════════════════════════════════════════
   routing.js
   Real road routing via OSRM (Open Source Routing Machine)
   and traffic signal detection via Overpass API.

   KEY FIX from original code:
   - OLD: generatePath() used random linear interpolation → roads
          went through rivers, buildings, open fields.
   - NEW: OSRM returns the actual road graph geometry so the
          route follows real navigable roads only.
═══════════════════════════════════════════════════ */

/* ─────────────────────────────────────────────────
   MAIN ENTRY — called by the Analyze button
───────────────────────────────────────────────── */
async function handleAnalyze() {
  showLoading(
    'CALCULATING REAL ROAD ROUTES...',
    'Querying OSRM routing engine + OpenStreetMap signal data'
  );

  try {
    const routes = await fetchRealRoutes();
    analyzedRoutes = routes;
    renderRouteCards(routes);
  } catch (err) {
    console.error('[Routing]', err);
    showToast('critical', '❌ ROUTING ERROR', err.message || 'Check internet connection.');
  } finally {
    hideLoading();
  }
}

/* ─────────────────────────────────────────────────
   FETCH REAL ROUTES FROM OSRM
   alternatives=3 asks for up to 3 road-network paths.
   geometries=geojson gives us full coordinate arrays.
   steps=true gives turn-by-turn instructions.
───────────────────────────────────────────────── */
async function fetchRealRoutes() {
  const coord = `${originData.lng},${originData.lat};${destinationData.lng},${destinationData.lat}`;
  const url   =
    `${CONFIG.OSRM_API}/${coord}` +
    `?overview=full&geometries=geojson&steps=true&alternatives=3&annotations=false`;

  const res  = await fetch(url);
  const data = await res.json();

  if (!data.routes || data.routes.length === 0) {
    throw new Error('No routes found by OSRM. Try different locations.');
  }

  const routeNames = ['Via Main Road', 'Via Alternate Route', 'Via Bypass'];

  // Analyse each OSRM route in parallel
  const routes = await Promise.all(
    data.routes.map((r, i) => _analyseOsrmRoute(r, i, routeNames[i] || `Route ${i + 1}`))
  );

  // Sort: shortest combined time + signal delay wins (recommended first)
  routes.sort(
    (a, b) =>
      (a.durationSeconds + a.signalCount * 30) -
      (b.durationSeconds + b.signalCount * 30)
  );

  return routes;
}

async function _analyseOsrmRoute(r, index, name) {
  // OSRM geometry is [lng, lat] — convert to Leaflet [lat, lng]
  const coords  = r.geometry.coordinates;
  const latlngs = coords.map(c => [c[1], c[0]]);

  // Build bounding box for Overpass query
  const lats = coords.map(c => c[1]);
  const lngs = coords.map(c => c[0]);
  const bbox = {
    south: Math.min(...lats), north: Math.max(...lats),
    west:  Math.min(...lngs), east:  Math.max(...lngs),
  };

  const signals = await fetchSignalsAlongRoute(latlngs, bbox);
  const steps   = extractTurnSteps(r.legs);

  const distKm = (r.distance / 1000).toFixed(1);
  const durMin = Math.round(r.duration / 60);

  // Congestion proxy: signal density per km
  const sigDensity   = signals.length / Math.max(1, r.distance / 1000);
  const congestionPct = Math.min(95, Math.round(sigDensity * 8 + Math.random() * 10));

  return {
    index,
    summary:         name,
    distance:        distKm + ' km',
    distanceMeters:  r.distance,
    distanceKm:      parseFloat(distKm),
    duration:        durMin + ' min',
    durationSeconds: r.duration,
    trafficDensity:  congestionPct,
    signals,
    signalCount:     signals.length,
    path:            latlngs,   // ← real road geometry
    steps,
  };
}

/* ─────────────────────────────────────────────────
   FETCH REAL TRAFFIC SIGNALS (Overpass API)
   Queries nodes tagged highway=traffic_signals within
   the route bounding box, then filters to those
   actually ON (within 80 m of) the route.
───────────────────────────────────────────────── */
async function fetchSignalsAlongRoute(latlngs, bbox) {
  const pad  = 0.008; // ~800 m padding — wider net to catch more signals
  const bbStr = `${bbox.south - pad},${bbox.west - pad},${bbox.north + pad},${bbox.east + pad}`;
  const query = `[out:json][timeout:30];node["highway"="traffic_signals"](${bbStr});out body;`;

  try {
    const res  = await fetch(CONFIG.OVERPASS_API, {
      method:  'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body:    'data=' + encodeURIComponent(query),
    });
    const data = await res.json();

    if (data.elements && data.elements.length > 0) {
      // FIX 1: Widen the route proximity filter from 80m to 150m
      const onRoute = data.elements.filter(el =>
        _isNearRoute([el.lat, el.lon], latlngs, 150)
      );

      // FIX 2: Better name resolution — check more OSM tags
      const named = onRoute.map(n => ({
        id:   n.id,
        lat:  n.lat,
        lng:  n.lon,
        name: n.tags?.name               // e.g. "Saibaba Temple Signal"
           || n.tags?.['name:en']        // English name tag
           || n.tags?.description        // sometimes has readable name
           || n.tags?.ref                // signal reference number
           || _nearestRoadName(n, data.elements) // try nearby road
           || `Signal-${String(n.id).slice(-4)}`,
      }));

      if (named.length > 0) return named.slice(0, 6);
    }
  } catch (err) {
    console.warn('[Routing] Overpass fetch failed, using route-snapped fallback:', err);
  }
  // Fallback: place simulated signals snapped to actual route points
  return _generateRouteSnappedSignals(latlngs);
}

/** True if point p is within maxDist metres of any segment of the polyline. */
function _isNearRoute(p, routePts, maxDist) {
  for (let i = 0; i < routePts.length - 1; i++) {
    if (_ptSegDist(p, routePts[i], routePts[i + 1]) < maxDist) return true;
  }
  return false;
}

/** Minimum distance from point p to segment [a, b] in metres. */
function _ptSegDist(p, a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  if (dx === 0 && dy === 0) return haversine(p, a);
  const t = Math.max(0, Math.min(1,
    ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy)
  ));
  return haversine(p, [a[0] + t * dx, a[1] + t * dy]);
}

/**
 * Fallback: generate signals AT real route waypoints (not random offsets).
 * This ensures markers always appear on the road, never in a field or river.
 */
function _generateRouteSnappedSignals(latlngs) {
  const count = Math.min(5, Math.max(2, Math.floor(latlngs.length / 12)));
  const sigs  = [];
  for (let i = 1; i <= count; i++) {
    const idx = Math.floor((i / (count + 1)) * latlngs.length);
    const pt  = latlngs[Math.min(idx, latlngs.length - 1)];
    sigs.push({ id: 9000 + i, lat: pt[0], lng: pt[1], name: `Junction-${i}` });
  }
  return sigs;
}

/** Try to find a meaningful name from nearby elements in the same Overpass result */
function _nearestRoadName(node, allElements) {
  // Look for any named element close to this signal node
  const nearby = allElements.find(el =>
    el.tags?.name &&
    el.id !== node.id &&
    Math.abs((el.lat || 0) - node.lat) < 0.001 &&
    Math.abs((el.lon || 0) - node.lng) < 0.001
  );
  return nearby?.tags?.name ? nearby.tags.name + ' Signal' : null;
}

/* ─────────────────────────────────────────────────
   EXTRACT TURN-BY-TURN STEPS FROM OSRM LEGS
───────────────────────────────────────────────── */
const TURN_ICONS = {
  turn: { left:'↰', right:'↱', 'slight left':'↖', 'slight right':'↗',
          'sharp left':'⬅', 'sharp right':'➡', straight:'↑' },
  depart:      '🚀', arrive:   '🏁', roundabout: '🔄', rotary: '🔄',
  merge:       '⤵', 'on ramp':'↗', 'off ramp': '↘', fork:   '⑂',
  'end of road':'⊤', continue: '↑', 'new name': '↑', notification:'ℹ',
};

function extractTurnSteps(legs) {
  const steps = [];
  legs.forEach(leg => {
    leg.steps.forEach(step => {
      const mtype = step.maneuver.type;
      let icon = '↑';
      if (mtype === 'turn' && TURN_ICONS.turn[step.maneuver.modifier]) {
        icon = TURN_ICONS.turn[step.maneuver.modifier];
      } else if (TURN_ICONS[mtype]) {
        icon = TURN_ICONS[mtype];
      }
      const distStr = step.distance > 1000
        ? (step.distance / 1000).toFixed(1) + ' km'
        : Math.round(step.distance) + ' m';
      steps.push({
        icon,
        text:     `${step.name || 'Continue'} — ${distStr}`,
        distance: step.distance,
      });
    });
  });
  return steps.slice(0, 20);
}

/* ─────────────────────────────────────────────────
   RENDER ROUTE OPTION CARDS
───────────────────────────────────────────────── */
function renderRouteCards(routes) {
  const container = document.getElementById('route-options');
  container.innerHTML = '';

  routes.forEach((route, idx) => {
    const isRec  = idx === 0;
    const color  = route.trafficDensity < 25
      ? 'var(--green)'
      : route.trafficDensity < 55
        ? 'var(--orange)'
        : 'var(--red)';

    const card = document.createElement('div');
    card.className = `route-card ${isRec ? 'selected' : ''}`;
    card.innerHTML = `
      <div class="rc-label">ROUTE ${route.index + 1} ${isRec ? '— AI RECOMMENDED' : ''}</div>
      <div class="rc-name">${route.summary}</div>
      <div class="rc-detail" style="color:${color}">${route.duration} · ${route.distance}</div>
      <div class="rc-note">${route.signalCount} signal${route.signalCount !== 1 ? 's' : ''} · ${route.trafficDensity}% congestion</div>
      <div class="rc-bar-bg">
        <div class="rc-bar" style="width:${Math.max(5, 100 - route.trafficDensity)}%;background:${color}"></div>
      </div>
    `;

    card.addEventListener('click', () => {
      document.querySelectorAll('.route-card').forEach(c => c.classList.remove('selected'));
      card.classList.add('selected');
      selectedRoute = route;
      document.getElementById('btn-text').textContent = 'LAUNCH TRACKING SYSTEM';
      document.getElementById('launch-btn').onclick   = launchTracking;
    });

    container.appendChild(card);
  });

  document.getElementById('route-selector').style.display = 'block';

  // Auto-select the recommended (first) route
  selectedRoute = routes[0];
  document.getElementById('btn-text').textContent = 'LAUNCH TRACKING SYSTEM';
  document.getElementById('launch-btn').onclick   = launchTracking;
}

/* ─────────────────────────────────────────────────
   HAVERSINE DISTANCE (metres between two [lat,lng])
───────────────────────────────────────────────── */
function haversine(p1, p2) {
  const R    = 6371000;
  const lat1 = p1[0] * Math.PI / 180;
  const lat2 = p2[0] * Math.PI / 180;
  const dLat = (p2[0] - p1[0]) * Math.PI / 180;
  const dLon = (p2[1] - p1[1]) * Math.PI / 180;
  const a    = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}