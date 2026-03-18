/* ═══════════════════════════════════════════════════
   geocoder.js
   Location search via Nominatim with live
   autocomplete dropdown suggestions.
═══════════════════════════════════════════════════ */

/* ---- AUTOCOMPLETE STYLES (injected once) ---- */
const _autocompleteCSS = `
  .autocomplete-wrapper { position: relative; }

  .autocomplete-dropdown {
    position: absolute;
    top: calc(100% + 4px);
    left: 0; right: 0;
    background: #0d1524;
    border: 1px solid rgba(0,200,255,0.35);
    border-radius: 6px;
    z-index: 9999;
    overflow: hidden;
    box-shadow: 0 8px 32px rgba(0,0,0,0.6);
    animation: dropdownIn 0.18s ease;
  }
  @keyframes dropdownIn {
    from { opacity: 0; transform: translateY(-6px); }
    to   { opacity: 1; transform: translateY(0); }
  }

  .autocomplete-item {
    display: flex;
    align-items: flex-start;
    gap: 10px;
    padding: 11px 14px;
    cursor: pointer;
    border-bottom: 1px solid rgba(0,200,255,0.07);
    transition: background 0.15s;
  }
  .autocomplete-item:last-child { border-bottom: none; }
  .autocomplete-item:hover,
  .autocomplete-item.highlighted {
    background: rgba(0,200,255,0.1);
  }

  .autocomplete-icon {
    font-size: 1rem;
    margin-top: 2px;
    flex-shrink: 0;
  }

  .autocomplete-main {
    font-family: 'Exo 2', sans-serif;
    font-size: 0.88rem;
    color: #cde4f5;
    line-height: 1.3;
  }
  .autocomplete-sub {
    font-family: 'Share Tech Mono', monospace;
    font-size: 0.62rem;
    color: #6a8fa8;
    margin-top: 2px;
    letter-spacing: 0.5px;
  }

  .autocomplete-loading {
    padding: 12px 16px;
    font-family: 'Share Tech Mono', monospace;
    font-size: 0.7rem;
    color: #00c8ff;
    letter-spacing: 2px;
    display: flex;
    align-items: center;
    gap: 8px;
  }
  .autocomplete-loading::before {
    content: '';
    width: 10px; height: 10px;
    border: 2px solid rgba(0,200,255,0.2);
    border-top-color: #00c8ff;
    border-radius: 50%;
    animation: spin 0.8s linear infinite;
    flex-shrink: 0;
  }
  @keyframes spin { to { transform: rotate(360deg); } }

  .autocomplete-empty {
    padding: 12px 16px;
    font-family: 'Share Tech Mono', monospace;
    font-size: 0.7rem;
    color: #6a8fa8;
    letter-spacing: 1px;
  }
`;

const _styleTag = document.createElement('style');
_styleTag.textContent = _autocompleteCSS;
document.head.appendChild(_styleTag);

/* ─────────────────────────────────────────────────
   CORE SEARCH (Nominatim)
───────────────────────────────────────────────── */
async function searchLocation(query) {
  const url =
    `${CONFIG.NOMINATIM_API}` +
    `?q=${encodeURIComponent(query)}` +
    `&format=json&limit=1&countrycodes=in`;

  const res  = await fetch(url, { headers: { 'User-Agent': 'LifeLaneAI/2.0' } });
  const data = await res.json();
  if (data && data.length > 0) {
    return {
      lat:          parseFloat(data[0].lat),
      lng:          parseFloat(data[0].lon),
      name:         data[0].name || data[0].display_name.split(',')[0],
      display_name: data[0].display_name,
    };
  }
  return null;
}

/** Fetch multiple suggestions (up to 6) for the dropdown. */
async function fetchSuggestions(query) {
  const url =
    `${CONFIG.NOMINATIM_API}` +
    `?q=${encodeURIComponent(query)}` +
    `&format=json&limit=6&countrycodes=in&addressdetails=1`;

  const res  = await fetch(url, { headers: { 'User-Agent': 'LifeLaneAI/2.0' } });
  const data = await res.json();
  return data || [];
}

/* ─────────────────────────────────────────────────
   AUTOCOMPLETE CLASS
───────────────────────────────────────────────── */
class Autocomplete {
  /**
   * @param {string} inputId    - id of the <input> element
   * @param {string} icon       - emoji shown next to each result
   * @param {Function} onSelect - callback({lat,lng,name,display_name})
   */
  constructor(inputId, icon, onSelect) {
    this.input     = document.getElementById(inputId);
    this.icon      = icon;
    this.onSelect  = onSelect;
    this.dropdown  = null;
    this.items     = [];
    this.hlIndex   = -1;
    this.debouncer = null;

    // Wrap input in a relative-position container
    const wrapper = document.createElement('div');
    wrapper.className = 'autocomplete-wrapper';
    this.input.parentNode.insertBefore(wrapper, this.input);
    wrapper.appendChild(this.input);
    this.wrapper = wrapper;

    this._bind();
  }

  _bind() {
    this.input.addEventListener('input', () => {
      clearTimeout(this.debouncer);
      const q = this.input.value.trim();
      if (q.length < 3) { this._close(); return; }
      this._showLoading();
      // Debounce 350ms so we don't hammer Nominatim on every keystroke
      this.debouncer = setTimeout(() => this._search(q), 350);
    });

    this.input.addEventListener('keydown', (e) => {
      if (!this.dropdown) return;
      if (e.key === 'ArrowDown')  { e.preventDefault(); this._highlight(this.hlIndex + 1); }
      if (e.key === 'ArrowUp')    { e.preventDefault(); this._highlight(this.hlIndex - 1); }
      if (e.key === 'Enter')      { e.preventDefault(); this._selectHighlighted(); }
      if (e.key === 'Escape')     { this._close(); }
    });

    // Close when clicking outside
    document.addEventListener('click', (e) => {
      if (!this.wrapper.contains(e.target)) this._close();
    });
  }

  async _search(query) {
    try {
      const results = await fetchSuggestions(query);
      if (results.length === 0) { this._showEmpty(); return; }
      this._render(results);
    } catch (err) {
      console.warn('[Autocomplete] fetch error:', err);
      this._showEmpty();
    }
  }

  _render(results) {
    this._close();
    this.items    = results;
    this.hlIndex  = -1;
    this.dropdown = document.createElement('div');
    this.dropdown.className = 'autocomplete-dropdown';

    results.forEach((r, i) => {
      const name    = r.name || r.display_name.split(',')[0];
      const subParts = r.display_name.split(',').slice(1, 4).map(s => s.trim()).join(', ');

      const item = document.createElement('div');
      item.className = 'autocomplete-item';
      item.innerHTML = `
        <div class="autocomplete-icon">${this.icon}</div>
        <div>
          <div class="autocomplete-main">${name}</div>
          <div class="autocomplete-sub">${subParts}</div>
        </div>
      `;
      item.addEventListener('mousedown', (e) => {
        e.preventDefault(); // prevent input blur before click fires
        this._pick(r);
      });
      this.dropdown.appendChild(item);
    });

    this.wrapper.appendChild(this.dropdown);
  }

  _showLoading() {
    this._close();
    this.dropdown = document.createElement('div');
    this.dropdown.className = 'autocomplete-dropdown';
    this.dropdown.innerHTML = `<div class="autocomplete-loading">SEARCHING LOCATIONS...</div>`;
    this.wrapper.appendChild(this.dropdown);
  }

  _showEmpty() {
    this._close();
    this.dropdown = document.createElement('div');
    this.dropdown.className = 'autocomplete-dropdown';
    this.dropdown.innerHTML = `<div class="autocomplete-empty">⚠ No locations found. Try a different name.</div>`;
    this.wrapper.appendChild(this.dropdown);
    setTimeout(() => this._close(), 2500);
  }

  _highlight(idx) {
    const nodes = this.dropdown?.querySelectorAll('.autocomplete-item');
    if (!nodes || !nodes.length) return;
    if (this.hlIndex >= 0) nodes[this.hlIndex]?.classList.remove('highlighted');
    this.hlIndex = Math.max(0, Math.min(idx, nodes.length - 1));
    nodes[this.hlIndex]?.classList.add('highlighted');
  }

  _selectHighlighted() {
    if (this.hlIndex >= 0 && this.items[this.hlIndex]) {
      this._pick(this.items[this.hlIndex]);
    }
  }

  _pick(result) {
    const name = result.name || result.display_name.split(',')[0];
    this.input.value = name;
    this._close();
    this.onSelect({
      lat:          parseFloat(result.lat),
      lng:          parseFloat(result.lon),
      name,
      display_name: result.display_name,
    });
  }

  _close() {
    if (this.dropdown) { this.dropdown.remove(); this.dropdown = null; }
    this.hlIndex = -1;
  }
}

/* ─────────────────────────────────────────────────
   INITIALISE BOTH INPUTS
───────────────────────────────────────────────── */
new Autocomplete('origin-input', '📍', (result) => {
  originData = result;
  validateLaunchBtn();
  showToast('info', '📍 ORIGIN SET', result.display_name.split(',').slice(0, 3).join(','));
});

new Autocomplete('destination-input', '🏥', (result) => {
  destinationData = result;
  validateLaunchBtn();
  showToast('info', '🏥 DESTINATION SET', result.display_name.split(',').slice(0, 3).join(','));
});

/* ─────────────────────────────────────────────────
   ENABLE LAUNCH BUTTON WHEN BOTH LOCATIONS ARE SET
───────────────────────────────────────────────── */
function validateLaunchBtn() {
  const btn = document.getElementById('launch-btn');
  if (originData && destinationData) {
    btn.disabled = false;
    btn.onclick  = handleAnalyze;
  }
}