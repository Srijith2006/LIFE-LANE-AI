/* ═══════════════════════════════════════════════════
   ui.js
   Pure UI helpers — no routing or simulation logic.
   Handles: clock, toasts, popups, loading overlay,
            mission summary, voice alerts (TTS).
═══════════════════════════════════════════════════ */

/* ---- CLOCK ---- */
setInterval(() => {
  const t = new Date().toLocaleTimeString('en-IN', { hour12: false });
  document.getElementById('clock').textContent      = t;
  document.getElementById('track-clock').textContent = t;
}, 1000);

/* ---- TEXT-TO-SPEECH ---- */
// Preload voices on page load
if (window.speechSynthesis) window.speechSynthesis.getVoices();

// KEEP ONLY THIS
function speak(text) {
  if (!ttsEnabled || !window.speechSynthesis) return;
  window.speechSynthesis.cancel();
  const utter     = new SpeechSynthesisUtterance(text);
  utter.rate      = 1.05;
  utter.pitch     = 1;
  utter.volume    = 1;
  const voices    = window.speechSynthesis.getVoices();
  const preferred = voices.find(v => v.lang === 'en-IN' || v.lang === 'en-US');
  if (preferred) utter.voice = preferred;
  window.speechSynthesis.speak(utter);
}

function stopSpeech() {
  if (window.speechSynthesis) window.speechSynthesis.cancel();
}

// Call this when simulation resets to clear leftover announcements
function clearSpeechQueue() {
  _speechQueue = [];
  _isSpeaking  = false;
  window.speechSynthesis.cancel();
}

function toggleTTS() {
  ttsEnabled = !ttsEnabled;
  const el = document.getElementById('tts-toggle');
  el.classList.toggle('on', ttsEnabled);
  el.innerHTML = `<div class="tts-dot"></div>${ttsEnabled ? '🔊' : '🔇'} VOICE ALERTS`;
}

/* ---- LOADING OVERLAY ---- */
function showLoading(txt, sub = '') {
  document.getElementById('loading-text').textContent = txt;
  document.getElementById('loading-sub').textContent  = sub;
  document.getElementById('loading').classList.add('active');
}
function hideLoading() {
  document.getElementById('loading').classList.remove('active');
}

/* ---- TOAST NOTIFICATIONS ---- */
const COLOR_MAP = { critical:'red', warning:'orange', success:'green', info:'blue' };

function showToast(type, title, msg) {
  const container = document.getElementById('toast-container');
  const toast = document.createElement('div');
  toast.className = `toast ${type}`;
  toast.innerHTML = `
    <div class="toast-title" style="color:var(--${COLOR_MAP[type] || 'blue'})">${title}</div>
    <div class="toast-msg">${msg}</div>
  `;
  container.appendChild(toast);
  setTimeout(() => toast.remove(), 4500);
}

/* ---- ACTIVE ALERT STRIP ---- */
function showAlert(text) {
  const box = document.getElementById('alert-box');
  document.getElementById('alert-text').textContent = text;
  box.style.display = 'block';
  setTimeout(() => (box.style.display = 'none'), 3000);
}

/* ---- MISSION SUMMARY MODAL ---- */
function showMissionSummary() {
  const timeSaved = Math.max(1, Math.round(clearedSignals * 0.75 + 1.5));
  const alertedVehicles = vehiclesData.filter(v => v.alerted).length;

  document.getElementById('summary-grid').innerHTML = `
    <div class="summary-stat">
      <div class="summary-stat-val">${selectedRoute.distance}</div>
      <div class="summary-stat-lbl">Route Distance</div>
    </div>
    <div class="summary-stat">
      <div class="summary-stat-val">${selectedRoute.duration}</div>
      <div class="summary-stat-lbl">Total Duration</div>
    </div>
    <div class="summary-stat">
      <div class="summary-stat-val" style="color:var(--green)">${clearedSignals}</div>
      <div class="summary-stat-lbl">Signals Cleared</div>
    </div>
    <div class="summary-stat">
      <div class="summary-stat-val" style="color:var(--orange)">${alertedVehicles}</div>
      <div class="summary-stat-lbl">Vehicles Alerted</div>
    </div>
    <div class="summary-stat">
      <div class="summary-stat-val" style="color:var(--yellow)">~${timeSaved} min</div>
      <div class="summary-stat-lbl">Est. Time Saved</div>
    </div>
    <div class="summary-stat">
      <div class="summary-stat-val" style="color:var(--blue)">100%</div>
      <div class="summary-stat-lbl">Route Accuracy</div>
    </div>
  `;

  document.getElementById('summary-note').innerHTML =
    `Route navigated via <b>real OpenStreetMap road network</b> (OSRM).<br>
     All ${clearedSignals} signal${clearedSignals !== 1 ? 's' : ''} pre-empted automatically.<br>
     <span style="color:var(--green)">Est. ${timeSaved} min saved vs. normal traffic.</span>`;

  document.getElementById('summary-modal').classList.add('active');
  speak(`Mission complete. ${clearedSignals} signals cleared. Approximately ${timeSaved} minutes saved.`);
}

function closeSummary() {
  document.getElementById('summary-modal').classList.remove('active');
}

/* ---- PAGE TRANSITIONS ---- */
function showPage(id) {
  document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
  document.getElementById(id).classList.add('active');
}