/* ═══════════════════════════════════════════════════
   simulation.js
   Handles: map initialisation, ambulance movement,
   signal pre-emption, vehicle alerts,
   turn-by-turn updates, finish & reset logic.
═══════════════════════════════════════════════════ */

/* ─────────────────────────────────────────────────
   LAUNCH TRACKING — called after route selected
───────────────────────────────────────────────── */
function launchTracking() {
  if (!selectedRoute) return;

  // Switch pages
  showPage('tracking-page');

  // Populate sidebar info
  document.getElementById('track-origin').textContent = originData.name;
  document.getElementById('track-dest').textContent   = destinationData.name;
  document.getElementById('track-route').textContent  = selectedRoute.summary;
  document.getElementById('track-dist').textContent   = selectedRoute.distance;
  document.getElementById('track-time').textContent   = selectedRoute.duration;
  document.getElementById('metric-eta').textContent   = selectedRoute.duration;
  document.getElementById('metric-dist').textContent  = selectedRoute.distance;
  document.getElementById('metric-signals').textContent = `0 / ${selectedRoute.signalCount}`;

  // Store mission-level metrics
  totalRouteDistanceKm  = selectedRoute.distanceKm;
  totalRouteDurationMin = parseInt(selectedRoute.duration);
  turnInstructions      = selectedRoute.steps || [];
  clearedSignals        = 0;
  missionStartTime      = null;

  initMap();
  renderSignalCards();
  generateVehicles();
  renderTurnList();
}

/* ─────────────────────────────────────────────────
   MAP INITIALISATION
───────────────────────────────────────────────── */
function initMap() {
  const origin = [originData.lat, originData.lng];
  const dest   = [destinationData.lat, destinationData.lng];

  // Destroy previous map instance if exists
  if (map) { map.remove(); map = null; }

  map = L.map('map', { zoomControl: true, attributionControl: true })
    .setView([(origin[0] + dest[0]) / 2, (origin[1] + dest[1]) / 2], 14);

  // CartoDB Dark Matter — free, no API key
  L.tileLayer('https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png', {
    maxZoom:     19,
    attribution: '&copy; <a href="https://openstreetmap.org">OpenStreetMap</a> &copy; <a href="https://carto.com">CARTO</a>',
    subdomains:  'abcd',
  }).addTo(map);

  // Route line — follows REAL roads from OSRM
  routePoints = selectedRoute.path;
  routeLine   = L.polyline(routePoints, {
    color:     '#00c8ff',
    weight:    5,
    opacity:   0.85,
    lineCap:   'round',
    lineJoin:  'round',
  }).addTo(map);

  // Hospital marker
  hospitalMarker = L.marker(dest, {
    icon: L.divIcon({
      html:      '<div class="hospital-marker">🏥</div>',
      className: '', iconSize: [40, 40], iconAnchor: [20, 20],
    }),
  }).addTo(map).bindPopup(`<b style="color:#00ff88">${destinationData.name}</b><br>Destination Hospital`);

  // Ambulance marker (starts at origin)
  ambulanceMarker = L.marker(origin, {
    icon: L.divIcon({
      html:      '<div class="ambulance-marker">🚑</div>',
      className: '', iconSize: [40, 40], iconAnchor: [20, 20],
    }),
  }).addTo(map).bindPopup('<b style="color:#ff2d2d">Emergency Ambulance</b><br>En Route');

  // Signal markers — placed at real road positions
  signalMarkers = [];
  signalsData   = [];
  selectedRoute.signals.forEach((sig, i) => {
    const marker = L.marker([sig.lat, sig.lng], {
      icon: L.divIcon({
        html:      `<div class="signal-marker" id="sig-marker-${i}">🚦</div>`,
        className: '', iconSize: [30, 30], iconAnchor: [15, 15],
      }),
    }).addTo(map).bindPopup(`<b>${sig.name}</b><br>Status: <span style="color:#ff2d2d">🔴 RED</span>`);
    signalMarkers.push(marker);
    signalsData.push({ ...sig, cleared: false });
  });

  map.fitBounds(routeLine.getBounds(), { padding: [60, 60] });
}

/* ─────────────────────────────────────────────────
   RENDER SIDEBAR PANELS
───────────────────────────────────────────────── */
function renderSignalCards() {
  const container = document.getElementById('signals-list');
  container.innerHTML = '';
  signalsData.forEach((sig, i) => {
    const div = document.createElement('div');
    div.className = 'signal-item';
    div.id        = `sig-card-${i}`;
    div.innerHTML = `
      <div class="signal-light">🚦</div>
      <div class="signal-info">
        <div class="signal-name">${sig.name}</div>
        <div class="signal-dist" id="sig-dist-${i}">Waiting...</div>
      </div>
    `;
    container.appendChild(div);
  });
}

function renderTurnList() {
  const container = document.getElementById('turn-list');
  container.innerHTML = '';
  turnInstructions.forEach((step, i) => {
    const div = document.createElement('div');
    div.className = 'turn-item' + (i === 0 ? ' active-turn' : '');
    div.id        = `turn-${i}`;
    div.innerHTML = `<div class="turn-icon">${step.icon}</div><div>${step.text}</div>`;
    container.appendChild(div);
  });
}

/** Place nearby vehicles ON the real route path (not random lat/lng offsets). */
function generateVehicles() {
  vehiclesData   = [];
  vehicleMarkers = [];

  const types     = ['🚗', '🏍', '🚌', '🚕'];
  const typeNames = ['Car', 'Bike', 'Bus', 'Taxi'];
  const count     = 3 + Math.floor(Math.random() * 3);

  for (let i = 0; i < count; i++) {
    const idx    = Math.floor(Math.random() * (routePoints.length * 0.7) + routePoints.length * 0.05);
    const pt     = routePoints[Math.min(idx, routePoints.length - 1)];
    const tIdx   = Math.floor(Math.random() * types.length);
    const vehicle = { id: i, lat: pt[0], lng: pt[1], type: typeNames[tIdx], emoji: types[tIdx], alerted: false };
    vehiclesData.push(vehicle);

    const marker = L.marker([vehicle.lat, vehicle.lng], {
      icon: L.divIcon({
        html:      `<div class="vehicle-marker" id="veh-${i}">${vehicle.emoji}</div>`,
        className: '', iconSize: [28, 28], iconAnchor: [14, 14],
      }),
    }).addTo(map).bindPopup(`<b>${vehicle.type}</b><br>Nearby Vehicle`);
    vehicleMarkers.push(marker);
  }
}

/* ─────────────────────────────────────────────────
   SIMULATION CONTROL
───────────────────────────────────────────────── */
function toggleSimulation() {
  const btn = document.getElementById('sim-btn');

  if (simRunning) {
    // Pause
    clearInterval(simInterval);
    simRunning = false;
    btn.textContent = '▶ Resume Simulation';
    btn.classList.remove('active');
    document.getElementById('system-status').textContent = 'PAUSED';
    document.getElementById('system-status').style.color = 'var(--orange)';
  } else {
    // Start / Resume
    if (simStep >= routePoints.length - 1) resetSimulation();
    simRunning       = true;
    missionStartTime = missionStartTime || Date.now();
    btn.textContent  = '⏸ Pause Simulation';
    btn.classList.add('active');
    document.getElementById('system-status').textContent = '🚨 EMERGENCY ACTIVE — AMBULANCE EN ROUTE';
    document.getElementById('system-status').style.color = 'var(--red)';

    if (simStep === 0) {
      showToast('critical', '🚨 EMERGENCY DISPATCHED', 'Ambulance navigating real road network. Signals being cleared...');
      speak('Emergency ambulance dispatched. Clearing traffic signals along route.');
    }

    simInterval = setInterval(_tick, CONFIG.SIM_TICK_MS);
  }
}

/* ─────────────────────────────────────────────────
   SIMULATION TICK
───────────────────────────────────────────────── */
function _tick() {
  if (simStep >= routePoints.length - 1) { _finishSimulation(); return; }

  simStep++;
  const pos = routePoints[simStep];
  ambulanceMarker.setLatLng(pos);

  // Progress bar
  const pct = Math.round((simStep / (routePoints.length - 1)) * 100);
  document.getElementById('progress-bar').style.width = pct + '%';
  document.getElementById('progress-pct').textContent  = pct + '%';

  // Accurate ETA / distance remaining (scaled from real OSRM values)
  const frac        = 1 - simStep / (routePoints.length - 1);
  const remKm       = (totalRouteDistanceKm * frac).toFixed(1);
  const remMin      = Math.ceil(totalRouteDurationMin * frac);
  const speed       = CONFIG.SPEED_MIN + Math.floor(Math.random() * (CONFIG.SPEED_MAX - CONFIG.SPEED_MIN));

  document.getElementById('metric-dist').textContent  = remKm + ' km';
  document.getElementById('metric-eta').textContent   = remMin > 0 ? remMin + ' min' : '< 1 min';
  document.getElementById('metric-speed').textContent = speed + ' km/h';

  _checkSignals(pos);
  _checkVehicles(pos);
  _updateTurn(pct);

  // Pan map every 8 ticks (smooth but not jittery)
  if (simStep % 8 === 0) map.panTo(pos);
}

/* ─────────────────────────────────────────────────
   SIGNAL PRE-EMPTION
───────────────────────────────────────────────── */
function _checkSignals(pos) {
  signalsData.forEach((sig, i) => {
    if (sig.cleared) return;
    const dist = haversine(pos, [sig.lat, sig.lng]);

    const el = document.getElementById(`sig-dist-${i}`);
    if (el) el.textContent = dist < 1000 ? `${Math.round(dist)}m away` : `${(dist / 1000).toFixed(1)}km away`;

    if (dist < CONFIG.SIGNAL_CLEAR_RADIUS) _clearSignal(i);
  });
}

function _clearSignal(index) {
  const sig = signalsData[index];
  sig.cleared = true;
  clearedSignals++;

  document.getElementById(`sig-card-${index}`).classList.add('cleared');
  const markerEl = document.getElementById(`sig-marker-${index}`);
  if (markerEl) markerEl.classList.add('cleared');
  document.getElementById('metric-signals').textContent = `${clearedSignals} / ${signalsData.length}`;
  signalMarkers[index].setPopupContent(
    `<b>${sig.name}</b><br>Status: <span style="color:#00ff88">🟢 GREEN – Corridor Open</span>`
  );

  showToast('success', '🟢 SIGNAL CLEARED', 'Green light ahead. Corridor open.');
  speak('Signal cleared.');
  showAlert(`Signal ${sig.name} pre-empted to green`);
}

/* ─────────────────────────────────────────────────
   VEHICLE BROADCAST
───────────────────────────────────────────────── */
function _checkVehicles(pos) {
  vehiclesData.forEach((veh, i) => {
    if (veh.alerted) return;
    const dist = haversine(pos, [veh.lat, veh.lng]);
    if (dist >= CONFIG.VEHICLE_ALERT_RADIUS) return;

    veh.alerted = true;
    const el = document.getElementById(`veh-${i}`);
    if (el) el.classList.add('alert');

    const alertDiv = document.createElement('div');
    alertDiv.className = 'vehicle-alert';
    alertDiv.innerHTML = `
      <div class="vehicle-alert-title">📢 BROADCAST SENT</div>
      <div class="vehicle-list">
        <b>${veh.type}</b> at ${Math.round(dist)}m<br>
        <span style="color:var(--orange);">Alert: Emergency vehicle approaching. Clear lane immediately.</span>
      </div>
    `;
    document.getElementById('vehicle-alerts').appendChild(alertDiv);
    setTimeout(() => alertDiv.remove(), 6000);

    showToast('warning', '📢 VEHICLE ALERT', `${veh.type} notified to clear lane`);
    speak(`Attention, ${veh.type} ahead. Please pull over for the emergency ambulance.`);
  });
}

/* ─────────────────────────────────────────────────
   TURN-BY-TURN HIGHLIGHT
───────────────────────────────────────────────── */
function _updateTurn(progress) {
  if (!turnInstructions.length) return;
  const idx = Math.min(
    Math.floor((progress / 100) * turnInstructions.length),
    turnInstructions.length - 1
  );
  if (idx === activeTurnIndex) return;

  const prev = document.getElementById(`turn-${activeTurnIndex}`);
  if (prev) prev.className = 'turn-item done-turn';
  activeTurnIndex = idx;
  const curr = document.getElementById(`turn-${idx}`);
  if (curr) {
    curr.className = 'turn-item active-turn';
    curr.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }
}

/* ─────────────────────────────────────────────────
   FINISH
───────────────────────────────────────────────── */
function _finishSimulation() {
  clearInterval(simInterval);
  simRunning = false;

  const btn = document.getElementById('sim-btn');
  btn.textContent    = '✓ Mission Complete';
  btn.classList.remove('active');
  btn.style.background = 'var(--green)';

  document.getElementById('system-status').textContent = '✓ MISSION COMPLETE — ARRIVED AT HOSPITAL';
  document.getElementById('system-status').style.color = 'var(--green)';
  document.getElementById('metric-speed').textContent  = '0 km/h';
  document.getElementById('metric-eta').textContent    = '0 min';
  document.getElementById('metric-dist').textContent   = '0 km';

  // Mark all turns done
  turnInstructions.forEach((_, i) => {
    const el = document.getElementById(`turn-${i}`);
    if (el) el.className = 'turn-item done-turn';
  });
  speak('Ambulance has reached the destination.');

  showToast('critical', '🚨 ALERT TO HOSPITAL', 'Bring the stretcher! Ambulance has arrived at the entrance.');

  setTimeout(() => { showMissionSummary(); }, 4000);
}

/* ─────────────────────────────────────────────────
   RESET
───────────────────────────────────────────────── */
function resetSimulation() {
  clearInterval(simInterval);
  simRunning       = false;
  simStep          = 0;
  clearedSignals   = 0;
  activeTurnIndex  = 0;
  missionStartTime = null;

  if (ambulanceMarker) ambulanceMarker.setLatLng([originData.lat, originData.lng]);

  signalsData.forEach((sig, i) => {
    sig.cleared = false;
    const card = document.getElementById(`sig-card-${i}`);
    if (card) card.classList.remove('cleared');
    const marker = document.getElementById(`sig-marker-${i}`);
    if (marker) marker.classList.remove('cleared');
    if (signalMarkers[i]) {
      signalMarkers[i].setPopupContent(`<b>${sig.name}</b><br>Status: <span style="color:#ff2d2d">🔴 RED</span>`);
    }
  });

  vehiclesData.forEach((veh, i) => {
    veh.alerted = false;
    const el = document.getElementById(`veh-${i}`);
    if (el) el.classList.remove('alert');
  });
  document.getElementById('vehicle-alerts').innerHTML = '';

  document.getElementById('progress-bar').style.width     = '0%';
  document.getElementById('progress-pct').textContent      = '0%';
  document.getElementById('metric-speed').textContent      = '0 km/h';
  document.getElementById('metric-eta').textContent        = selectedRoute.duration;
  document.getElementById('metric-dist').textContent       = selectedRoute.distance;
  document.getElementById('metric-signals').textContent    = `0 / ${signalsData.length}`;
  document.getElementById('system-status').textContent     = 'SYSTEM ACTIVE — READY';
  document.getElementById('system-status').style.color     = 'var(--green)';

  const btn = document.getElementById('sim-btn');
  btn.textContent    = '▶ Start Simulation';
  btn.style.background = '';
  btn.classList.remove('active');

  turnInstructions.forEach((_, i) => {
    const el = document.getElementById(`turn-${i}`);
    if (el) el.className = 'turn-item' + (i === 0 ? ' active-turn' : '');
  });

  if (map && routeLine) map.fitBounds(routeLine.getBounds(), { padding: [60, 60] });
  showToast('info', '🔄 RESET', 'Simulation reset. Ready to start.');
}

/* ─────────────────────────────────────────────────
   BACK TO INPUT PAGE
───────────────────────────────────────────────── */
function backToInput() {
  stopSpeech();
  clearInterval(simInterval);
  simRunning = false;
  showPage('input-page');
  if (map) { map.remove(); map = null; }
  signalMarkers = []; vehicleMarkers = [];
  simStep = 0; clearedSignals = 0; missionStartTime = null;
}