/* ═══════════════════════════════════════════════════
   main.js
   Application entry point.
   All heavy logic lives in the other modules.
   This file only wires things together on load.
═══════════════════════════════════════════════════ */

document.addEventListener('DOMContentLoaded', () => {
  // Start on the input page (redundant safety check)
  showPage('input-page');

  // Greet with TTS so judges know voice alerts work
  setTimeout(() => {
    speak('LifeLane AI is ready. Enter pickup location and destination hospital to begin.');
  }, 600);

  console.log('%cLifeLane AI v2.0 — Real Road Routing Active', 'color:#00c8ff;font-size:14px;font-weight:bold;');
  console.log('%cRouting: OSRM | Signals: Overpass API | Maps: OpenStreetMap', 'color:#00ff88;font-size:11px;');
});