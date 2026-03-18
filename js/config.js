/* ═══════════════════════════════════════════════════
   config.js
   Central store for API endpoints, constants, and
   all shared application state variables.
   Every other JS file reads from / writes to this.
═══════════════════════════════════════════════════ */

/* ---- API ENDPOINTS ---- */
const CONFIG = {
  OSRM_API:     'https://router.project-osrm.org/route/v1/driving',
  NOMINATIM_API:'https://nominatim.openstreetmap.org/search',
  OVERPASS_API: 'https://overpass-api.de/api/interpreter',

  // How close (metres) the ambulance must be to pre-empt a signal
  SIGNAL_CLEAR_RADIUS: 200,

  // How close (metres) to trigger a vehicle broadcast
  VEHICLE_ALERT_RADIUS: 250,

  // Simulation tick interval in ms (lower = smoother but heavier)
  SIM_TICK_MS: 160,

  // Ambulance speed range (km/h) used for display only
  SPEED_MIN: 35,
  SPEED_MAX: 60,
};

/* ---- APPLICATION STATE ---- */
// Geocoded location objects {lat, lng, name, display_name}
let originData      = null;
let destinationData = null;

// Routes returned by OSRM after analysis
let analyzedRoutes = [];
let selectedRoute  = null;

// Leaflet map and markers
let map              = null;
let ambulanceMarker  = null;
let hospitalMarker   = null;
let routeLine        = null;
let routePoints      = [];   // [[lat,lng], ...] — real road geometry
let signalMarkers    = [];
let vehicleMarkers   = [];

// Signal and vehicle runtime data
let signalsData  = [];   // [{id, lat, lng, name, cleared}, ...]
let vehiclesData = [];   // [{id, lat, lng, type, emoji, alerted}, ...]

// Simulation runtime
let simRunning  = false;
let simStep     = 0;
let simInterval = null;

// Counters / metrics
let clearedSignals      = 0;
let missionStartTime    = null;
let totalRouteDistanceKm = 0;
let totalRouteDurationMin = 0;

// Turn-by-turn navigation
let turnInstructions = [];
let activeTurnIndex  = 0;

// Text-to-speech toggle
let ttsEnabled = true;

// Popup queue (prevents overlapping modals)
let popupQueue    = [];
let popupShowing  = false;