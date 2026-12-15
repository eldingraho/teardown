// Mode 2 full responsive teardown chrome: engineering header, live telemetry readouts,
// explode/cutaway/section controls, camera view presets, interactive part list, auto-tour chip,
// and pooled 3D-anchored callout pins with SVG leader lines (zero per-frame innerHTML rebuilds).

const CHROME_CSS = `
.td-chrome {
  --td-ink: #16181b;
  --td-mute: #6d727a;
  --td-faint: #cfd3d9;
  --td-line: rgba(22, 24, 27, 0.12);
  --td-panel: rgba(252, 252, 253, 0.9);
  --td-accent: #d63626;
  position: absolute;
  inset: 0;
  pointer-events: none;
  font-family: Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
  color: var(--td-ink);
  font-variant-numeric: tabular-nums;
  -webkit-font-smoothing: antialiased;
  overflow: hidden;
  user-select: none;
}
.td-chrome[data-theme="warm"] {
  --td-ink: #2a241f;
  --td-mute: #807365;
  --td-faint: #d8cbb8;
  --td-line: rgba(84, 62, 36, 0.14);
  --td-panel: rgba(252, 249, 244, 0.92);
  --td-accent: #dc5428;
}
.td-chrome[data-theme="dark"] {
  --td-ink: #edf0f5;
  --td-mute: #959eab;
  --td-faint: rgba(255, 255, 255, 0.22);
  --td-line: rgba(255, 255, 255, 0.12);
  --td-panel: rgba(20, 24, 31, 0.86);
  --td-accent: #f06a3a;
}
.td-chrome.td-capture *, .td-chrome.td-capture *::before, .td-chrome.td-capture *::after {
  transition: none !important;
  animation: none !important;
}
.td-chrome.td-hidden > :not(.td-unhide) { display: none !important; }
.td-chrome * { box-sizing: border-box; }

.td-mono { font-family: "JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, monospace; }

.td-card {
  pointer-events: auto;
  background: var(--td-panel);
  border: 1px solid var(--td-line);
  border-radius: 6px;
  backdrop-filter: blur(12px);
  -webkit-backdrop-filter: blur(12px);
  box-shadow: 0 2px 12px rgba(15, 18, 24, 0.06);
}

/* Left column stacks header + telemetry so multi-line titles never overlap telemetry cards */
.td-left-col {
  position: absolute;
  left: 24px;
  top: 22px;
  bottom: 72px;
  width: min(280px, 42vw);
  display: flex;
  flex-direction: column;
  gap: 14px;
  pointer-events: none;
}
.td-hdr { pointer-events: none; }
.td-rule {
  width: 40px;
  height: 3px;
  background: var(--td-accent);
  margin-bottom: 10px;
}
.td-title {
  font-size: clamp(17px, 2vw, 25px);
  font-weight: 700;
  letter-spacing: -0.02em;
  line-height: 1.15;
  word-break: break-word;
}
.td-sub {
  margin-top: 5px;
  font-size: 10px;
  font-weight: 600;
  letter-spacing: 0.13em;
  text-transform: uppercase;
  color: var(--td-mute);
  line-height: 1.4;
}
.td-hero {
  margin-top: 10px;
  display: flex;
  align-items: baseline;
  gap: 8px;
}
.td-hero-val {
  font-size: clamp(28px, 3.4vw, 44px);
  font-weight: 800;
  letter-spacing: -0.04em;
  line-height: 1;
  color: var(--td-accent);
}
.td-hero-unit {
  font-size: 10px;
  font-weight: 600;
  letter-spacing: 0.14em;
  text-transform: uppercase;
  color: var(--td-mute);
}
.td-telemetry-wrap {
  width: 248px;
  display: flex;
  flex-direction: column;
  gap: 10px;
  pointer-events: none;
}

.td-panel { padding: 12px 13px; }
.td-phead {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 9.5px;
  font-weight: 700;
  letter-spacing: 0.14em;
  text-transform: uppercase;
  margin-bottom: 10px;
}
.td-phead-title {
  display: flex;
  align-items: center;
  gap: 7px;
}
.td-phead-title i {
  display: inline-block;
  width: 3px;
  height: 11px;
  background: var(--td-accent);
}
.td-phead-tag { color: var(--td-mute); font-weight: 500; }

.td-metrics { display: flex; flex-direction: column; gap: 9px; }
.td-metric-row { display: flex; flex-direction: column; gap: 4px; }
.td-metric-top {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  font-size: 10px;
  gap: 8px;
}
.td-metric-lbl {
  color: var(--td-mute);
  letter-spacing: 0.1em;
  text-transform: uppercase;
  font-weight: 600;
}
.td-metric-val { font-weight: 700; font-size: 12px; text-align: right; }
.td-bar-bg {
  height: 4px;
  border-radius: 2px;
  background: var(--td-line);
  overflow: hidden;
}
.td-bar-fill {
  height: 100%;
  width: 0%;
  background: var(--td-accent);
  border-radius: 2px;
}

/* Right control column */
.td-right {
  position: absolute;
  right: 24px;
  top: 22px;
  bottom: 72px;
  width: 258px;
  display: flex;
  flex-direction: column;
  gap: 10px;
  pointer-events: none;
}
.td-row { display: flex; gap: 6px; flex-wrap: wrap; }
.td-btn {
  appearance: none;
  border: 1px solid var(--td-line);
  background: transparent;
  color: var(--td-ink);
  font: 600 9.5px/1 Inter, system-ui, sans-serif;
  letter-spacing: 0.09em;
  text-transform: uppercase;
  padding: 7px 9px;
  border-radius: 4px;
  cursor: pointer;
  transition: background 0.12s ease, border-color 0.12s ease, color 0.12s ease;
}
.td-btn:hover { background: rgba(127, 127, 127, 0.1); }
.td-btn.on {
  background: var(--td-accent);
  border-color: var(--td-accent);
  color: #fff;
}
.td-btn-grow { flex: 1; text-align: center; }

.td-field {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin-bottom: 10px;
}
.td-field:last-child { margin-bottom: 0; }
.td-field-top {
  display: flex;
  justify-content: space-between;
  font-size: 9.5px;
  font-weight: 600;
  letter-spacing: 0.11em;
  text-transform: uppercase;
  color: var(--td-mute);
}
.td-field-val { color: var(--td-ink); font-weight: 700; }
.td-range {
  -webkit-appearance: none;
  appearance: none;
  width: 100%;
  height: 4px;
  border-radius: 2px;
  background: var(--td-faint);
  outline: none;
  cursor: pointer;
}
.td-range::-webkit-slider-thumb {
  -webkit-appearance: none;
  appearance: none;
  width: 12px;
  height: 12px;
  border-radius: 2px;
  background: var(--td-accent);
  cursor: pointer;
}
.td-range::-moz-range-thumb {
  width: 12px;
  height: 12px;
  border: none;
  border-radius: 2px;
  background: var(--td-accent);
  cursor: pointer;
}

.td-parts-card {
  display: flex;
  flex-direction: column;
  min-height: 0;
  flex: 0 1 auto;
  max-height: 250px;
}
.td-parts-list {
  display: flex;
  flex-direction: column;
  gap: 4px;
  overflow-y: auto;
  padding-right: 2px;
}
.td-part-btn {
  appearance: none;
  display: flex;
  align-items: center;
  justify-content: space-between;
  width: 100%;
  text-align: left;
  border: 1px solid transparent;
  background: transparent;
  color: var(--td-ink);
  font: 500 11px/1.2 Inter, system-ui, sans-serif;
  padding: 5px 8px;
  border-radius: 4px;
  cursor: pointer;
}
.td-part-btn:hover { background: rgba(127, 127, 127, 0.09); }
.td-part-btn.on {
  background: var(--td-accent);
  color: #fff;
}
.td-part-idx {
  font-size: 9px;
  opacity: 0.6;
  margin-right: 7px;
}

/* Top-center auto tour pill */
.td-tour {
  position: absolute;
  left: 50%;
  top: 22px;
  transform: translateX(-50%);
  pointer-events: auto;
  display: flex;
  align-items: center;
  gap: 7px;
  padding: 6px 12px;
  border-radius: 999px;
  border: 1px solid var(--td-line);
  background: var(--td-panel);
  color: var(--td-ink);
  font: 600 9.5px/1 Inter, system-ui, sans-serif;
  letter-spacing: 0.12em;
  text-transform: uppercase;
  cursor: pointer;
  backdrop-filter: blur(10px);
  white-space: nowrap;
}
.td-tour-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--td-accent);
}
.td-tour.on .td-tour-dot { animation: td-blink 1.2s steps(2) infinite; }
@keyframes td-blink { 50% { opacity: 0.15; } }

/* Bottom transport bar */
.td-bot {
  position: absolute;
  left: 24px;
  right: 24px;
  bottom: 18px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  pointer-events: none;
}
.td-bot-group {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 6px 10px;
}
.td-hint {
  font-size: 9.5px;
  letter-spacing: 0.09em;
  text-transform: uppercase;
  color: var(--td-mute);
}

/* Callouts & SVG leader layer */
.td-leaders {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  pointer-events: none;
}
.td-pin {
  position: absolute;
  left: 0;
  top: 0;
  pointer-events: none;
  padding: 4px 8px;
  border-radius: 4px;
  background: var(--td-panel);
  border: 1px solid var(--td-line);
  border-left: 2.5px solid var(--td-accent);
  white-space: nowrap;
  will-change: transform, opacity;
}
.td-pin-name {
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  line-height: 1.2;
}
.td-pin-sub {
  font-size: 8.5px;
  letter-spacing: 0.1em;
  text-transform: uppercase;
  color: var(--td-mute);
  margin-top: 2px;
}

.td-unhide {
  position: absolute;
  right: 24px;
  bottom: 18px;
  pointer-events: auto;
  display: none;
}
.td-chrome.td-hidden .td-unhide { display: inline-flex; }

.td-drop-overlay {
  position: absolute;
  inset: 14px;
  border: 2px dashed var(--td-accent);
  border-radius: 12px;
  background: rgba(255, 255, 255, 0.8);
  color: var(--td-ink);
  display: none;
  align-items: center;
  justify-content: center;
  font: 700 15px/1.4 Inter, system-ui, sans-serif;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  z-index: 60;
}
.td-chrome[data-theme="dark"] .td-drop-overlay { background: rgba(16, 19, 24, 0.85); }
.td-drop-overlay.on { display: flex; }

.td-toast {
  position: absolute;
  left: 50%;
  bottom: 72px;
  transform: translateX(-50%);
  pointer-events: auto;
  padding: 8px 14px;
  border-radius: 6px;
  background: #b42318;
  color: #fff;
  font: 600 11.5px/1.35 Inter, system-ui, sans-serif;
  box-shadow: 0 6px 20px rgba(0, 0, 0, 0.22);
  max-width: min(460px, calc(100% - 32px));
  display: none;
  z-index: 70;
}
.td-toast.on { display: block; }

.td-mobile-toggle { display: none; }

@media (max-width: 900px) {
  .td-telemetry-wrap { display: none; }
  .td-hint { display: none; }
  .td-left-col { left: 12px; top: 12px; width: auto; max-width: calc(100% - 140px); }
  .td-bot { left: 12px; right: 12px; bottom: 12px; }
}
@media (max-width: 720px) {
  .td-tour {
    top: auto;
    bottom: 62px;
    left: 12px;
    transform: none;
  }
  .td-mobile-toggle { display: inline-flex; }
  .td-right {
    top: auto;
    left: 12px;
    right: 12px;
    bottom: 62px;
    width: auto;
    max-height: 46vh;
    overflow-y: auto;
    display: none;
    pointer-events: auto;
  }
  .td-chrome.td-drawer-open .td-right { display: flex; }
  .td-chrome.td-drawer-open .td-tour { display: none; }
}
`;

let cssInjected = false;
function ensureCss() {
  if (cssInjected) return;
  cssInjected = true;
  const style = document.createElement('style');
  style.dataset.teardownChrome = '1';
  style.textContent = CHROME_CSS;
  document.head.appendChild(style);
}

const el = (tag, cls, text) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text !== undefined) n.textContent = text;
  return n;
};

/**
 * Create the full Mode 2 teardown engineering chrome over a container.
 */
export function createChrome(container, opts = {}) {
  ensureCss();
  const {
    title = 'Teardown',
    subtitle = 'Interactive 3D Mechanism',
    heroUnit = '',
    theme = 'light',
    accent = null,
    capture = false,
    metrics = [],
    views = [],
    exploder = null,
    showTransport = true,
    showPause = true,
    pauseLabel = '❚❚ Pause',
    playLabel = '▶ Play',
    showTour = true,
    allowDropGlb = false,
    callbacks = {},
  } = opts;

  let currentExploder = exploder;

  const root = el('div', capture ? 'td-chrome td-capture' : 'td-chrome');
  root.dataset.theme = theme;
  if (accent) root.style.setProperty('--td-accent', accent);
  container.appendChild(root);

  // SVG leader layer behind cards
  const svgNS = 'http://www.w3.org/2000/svg';
  const leaderSvg = document.createElementNS(svgNS, 'svg');
  leaderSvg.setAttribute('class', 'td-leaders');
  root.appendChild(leaderSvg);

  const pinLayer = el('div');
  pinLayer.style.cssText = 'position:absolute;inset:0;pointer-events:none';
  root.appendChild(pinLayer);

  // Left stacked column: header + telemetry (never collides on multi-line titles)
  const leftCol = el('div', 'td-left-col');
  const hdr = el('div', 'td-hdr');
  const titleEl = el('div', 'td-title', title);
  const subEl = el('div', 'td-sub', subtitle);
  hdr.append(el('div', 'td-rule'), titleEl, subEl);
  const heroWrap = el('div', 'td-hero');
  const heroVal = el('div', 'td-hero-val td-mono', '');
  const heroUnitEl = el('div', 'td-hero-unit td-mono', heroUnit);
  heroWrap.append(heroVal, heroUnitEl);
  heroWrap.style.display = heroUnit ? 'flex' : 'none';
  hdr.appendChild(heroWrap);
  leftCol.appendChild(hdr);

  const telemetryWrap = el('div', 'td-telemetry-wrap');
  const metricEls = new Map();
  if (metrics.length > 0) {
    const card = el('div', 'td-card td-panel');
    const head = el('div', 'td-phead');
    const headTitle = el('span', 'td-phead-title');
    headTitle.append(el('i'), el('span', '', 'Telemetry'));
    head.append(headTitle, el('span', 'td-phead-tag td-mono', 'LIVE'));
    card.appendChild(head);

    const list = el('div', 'td-metrics');
    for (const m of metrics) {
      const row = el('div', 'td-metric-row');
      const top = el('div', 'td-metric-top');
      top.appendChild(el('span', 'td-metric-lbl', m.label));
      const val = el('span', 'td-metric-val td-mono', '—');
      top.appendChild(val);
      row.appendChild(top);
      let fill = null;
      if (m.bar) {
        const bg = el('div', 'td-bar-bg');
        fill = el('div', 'td-bar-fill');
        bg.appendChild(fill);
        row.appendChild(bg);
      }
      list.appendChild(row);
      metricEls.set(m.id, {val, fill, unit: m.unit || ''});
    }
    card.appendChild(list);
    telemetryWrap.appendChild(card);
  }
  const customLeftSlot = el('div');
  customLeftSlot.style.cssText = 'display:flex;flex-direction:column;gap:10px';
  telemetryWrap.appendChild(customLeftSlot);
  leftCol.appendChild(telemetryWrap);
  root.appendChild(leftCol);

  // Auto-tour pill (supports both mouse and keyboard click)
  let tourBtn = null;
  let tourText = null;
  if (showTour) {
    tourBtn = el('button', 'td-tour');
    tourBtn.type = 'button';
    tourBtn.appendChild(el('span', 'td-tour-dot'));
    tourText = el('span', '', 'Auto Tour · Click to take over');
    tourBtn.appendChild(tourText);
    tourBtn.addEventListener('pointerdown', (e) => e.stopPropagation());
    tourBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      callbacks.onTourToggle?.();
    });
    root.appendChild(tourBtn);
  }

  // Right control column
  const rightCol = el('div', 'td-right');

  // Card 1: Teardown (Explode + Cutaway)
  const tdCard = el('div', 'td-card td-panel');
  const tdHead = el('div', 'td-phead');
  const tdTitle = el('span', 'td-phead-title');
  tdTitle.append(el('i'), el('span', '', 'Teardown'));
  tdHead.append(tdTitle, el('span', 'td-phead-tag td-mono', '01'));
  tdCard.appendChild(tdHead);

  const expField = el('div', 'td-field');
  const expTop = el('div', 'td-field-top');
  expTop.appendChild(el('span', '', 'Explode'));
  const expVal = el('span', 'td-field-val td-mono', '0%');
  expTop.appendChild(expVal);
  const expSlider = el('input', 'td-range');
  expSlider.type = 'range';
  expSlider.min = '0';
  expSlider.max = '1';
  expSlider.step = '0.005';
  expSlider.value = '0';
  expSlider.setAttribute('aria-label', 'Explode factor');
  expSlider.addEventListener('input', () => {
    const v = Number(expSlider.value);
    expVal.textContent = `${Math.round(v * 100)}%`;
    callbacks.onExplode?.(v);
    currentExploder?.setExplodeTarget(v);
  });
  expField.append(expTop, expSlider);
  tdCard.appendChild(expField);

  const cutField = el('div', 'td-field');
  const cutTop = el('div', 'td-field-top');
  cutTop.appendChild(el('span', '', 'Cutaway'));
  cutField.appendChild(cutTop);
  const cutRow = el('div', 'td-row');
  const cutBtns = new Map();
  for (const [id, label] of [['none', 'Solid'], ['xray', 'X-Ray'], ['section', 'Section']]) {
    const b = el('button', 'td-btn td-btn-grow', label);
    b.type = 'button';
    b.addEventListener('click', () => {
      callbacks.onCutaway?.(id);
      currentExploder?.setCutaway(id);
    });
    cutRow.appendChild(b);
    cutBtns.set(id, b);
  }
  cutField.appendChild(cutRow);
  tdCard.appendChild(cutField);

  const secField = el('div', 'td-field');
  secField.style.display = 'none';
  const secTop = el('div', 'td-field-top');
  secTop.appendChild(el('span', '', 'Section Plane'));
  const secVal = el('span', 'td-field-val td-mono', '0%');
  secTop.appendChild(secVal);
  const secSlider = el('input', 'td-range');
  secSlider.type = 'range';
  secSlider.min = '-0.95';
  secSlider.max = '0.95';
  secSlider.step = '0.01';
  secSlider.value = '0';
  secSlider.setAttribute('aria-label', 'Section plane offset');
  secSlider.addEventListener('input', () => {
    const v = Number(secSlider.value);
    secVal.textContent = `${Math.round(v * 100)}%`;
    callbacks.onSectionOffset?.(v);
    currentExploder?.setSectionOffset(v);
  });
  secField.append(secTop, secSlider);
  tdCard.appendChild(secField);

  rightCol.appendChild(tdCard);

  // Card 2: Camera Views
  const viewBtns = new Map();
  if (views.length > 0) {
    const vCard = el('div', 'td-card td-panel');
    const vHead = el('div', 'td-phead');
    const vTitle = el('span', 'td-phead-title');
    vTitle.append(el('i'), el('span', '', 'Camera Views'));
    vHead.append(vTitle, el('span', 'td-phead-tag td-mono', '02'));
    vCard.appendChild(vHead);
    const vRow = el('div', 'td-row');
    for (const v of views) {
      const b = el('button', 'td-btn', v.label);
      b.type = 'button';
      b.addEventListener('click', () => callbacks.onView?.(v.id));
      vRow.appendChild(b);
      viewBtns.set(v.id, b);
    }
    vCard.appendChild(vRow);
    rightCol.appendChild(vCard);
  }

  // Card 3: Parts / Subsystems
  const partBtns = new Map();
  const partsCard = el('div', 'td-card td-panel td-parts-card');
  const pHead = el('div', 'td-phead');
  const pTitle = el('span', 'td-phead-title');
  pTitle.append(el('i'), el('span', '', 'Subsystems'));
  const pCount = el('span', 'td-phead-tag td-mono', '0');
  pHead.append(pTitle, pCount);
  partsCard.appendChild(pHead);
  const partsList = el('div', 'td-parts-list');
  partsCard.appendChild(partsList);
  rightCol.appendChild(partsCard);

  const rebuildParts = (targetExploder) => {
    partsList.textContent = '';
    partBtns.clear();
    const list = targetExploder?.parts || [];
    pCount.textContent = String(list.length);
    partsCard.style.display = list.length ? 'flex' : 'none';
    if (!list.length) return;

    const allBtn = el('button', 'td-part-btn on');
    allBtn.type = 'button';
    allBtn.appendChild(el('span', '', 'All Parts'));
    allBtn.addEventListener('click', () => {
      callbacks.onIsolate?.(null);
      currentExploder?.isolate(null);
    });
    partsList.appendChild(allBtn);
    partBtns.set(null, allBtn);

    list.forEach((p, idx) => {
      const b = el('button', 'td-part-btn');
      b.type = 'button';
      const left = el('span');
      left.append(
        el('span', 'td-part-idx td-mono', String(idx + 1).padStart(2, '0')),
        el('span', '', p.label),
      );
      b.appendChild(left);
      b.addEventListener('click', () => {
        if (!currentExploder) return;
        const cur = currentExploder.getState().isolatedId;
        const next = cur === p.id ? null : p.id;
        callbacks.onIsolate?.(next);
        currentExploder.isolate(next);
      });
      partsList.appendChild(b);
      partBtns.set(p.id, b);
    });
  };
  rebuildParts(currentExploder);
  root.appendChild(rightCol);

  // Bottom bar
  let pauseBtn = null;
  let speedSlider = null;
  let speedVal = null;
  const bot = el('div', 'td-bot');
  if (showTransport) {
    const leftBot = el('div', 'td-card td-bot-group');
    if (showPause && callbacks.onPauseToggle) {
      pauseBtn = el('button', 'td-btn on', pauseLabel);
      pauseBtn.type = 'button';
      pauseBtn.addEventListener('click', () => callbacks.onPauseToggle?.());
      leftBot.appendChild(pauseBtn);
    }

    if (callbacks.onSpeed) {
      speedVal = el('span', 'td-field-val td-mono', '1.0×');
      speedVal.style.fontSize = '10px';
      speedSlider = el('input', 'td-range');
      speedSlider.type = 'range';
      speedSlider.min = '0';
      speedSlider.max = '2';
      speedSlider.step = '0.05';
      speedSlider.value = '1';
      speedSlider.style.width = '88px';
      speedSlider.setAttribute('aria-label', 'Playback speed');
      speedSlider.addEventListener('input', () => {
        const v = Number(speedSlider.value);
        speedVal.textContent = `${v.toFixed(1)}×`;
        callbacks.onSpeed(v);
      });
      leftBot.append(el('span', 'td-hint td-mono', 'Speed'), speedSlider, speedVal);
    }

    const resetBtn = el('button', 'td-btn', 'Reset');
    resetBtn.type = 'button';
    resetBtn.addEventListener('click', () => callbacks.onReset?.());
    leftBot.appendChild(resetBtn);
    bot.appendChild(leftBot);
  }

  const rightBot = el('div', 'td-card td-bot-group');
  const mobileToggle = el('button', 'td-btn td-mobile-toggle', 'Controls');
  mobileToggle.type = 'button';
  mobileToggle.addEventListener('click', () => {
    const open = root.classList.toggle('td-drawer-open');
    mobileToggle.classList.toggle('on', open);
    mobileToggle.textContent = open ? 'Close' : 'Controls';
  });
  rightBot.appendChild(mobileToggle);
  rightBot.appendChild(el('span', 'td-hint td-mono', 'Drag orbit · Scroll zoom · H hide UI'));
  const hideBtn = el('button', 'td-btn', 'Hide');
  hideBtn.type = 'button';
  hideBtn.addEventListener('click', () => setHidden(true));
  rightBot.appendChild(hideBtn);
  bot.appendChild(rightBot);
  root.appendChild(bot);

  const unhideBtn = el('button', 'td-btn td-card td-unhide', 'Show UI (H)');
  unhideBtn.type = 'button';
  unhideBtn.addEventListener('click', () => setHidden(false));
  root.appendChild(unhideBtn);

  // Error toast
  const toast = el('div', 'td-toast');
  root.appendChild(toast);
  let toastTimer = null;
  function showError(message, durationMs = 5000) {
    toast.textContent = String(message);
    toast.classList.add('on');
    clearTimeout(toastTimer);
    if (durationMs > 0) {
      toastTimer = setTimeout(() => toast.classList.remove('on'), durationMs);
    }
  }

  // Optional drag-and-drop GLB overlay
  let dropOverlay = null;
  const dragHandlers = [];
  if (allowDropGlb) {
    dropOverlay = el('div', 'td-drop-overlay', 'Drop any .glb or .gltf file to inspect & explode');
    root.appendChild(dropOverlay);
    const onDragOver = (e) => {
      e.preventDefault();
      dropOverlay.classList.add('on');
    };
    const onDragLeave = (e) => {
      if (e.relatedTarget === null) dropOverlay.classList.remove('on');
    };
    const onDrop = (e) => {
      e.preventDefault();
      dropOverlay.classList.remove('on');
      const file = [...(e.dataTransfer?.files || [])].find((f) => /\.(glb|gltf)$/i.test(f.name));
      if (file) callbacks.onDropFile?.(file);
      else showError('Drop a .glb or .gltf 3D model file.');
    };
    window.addEventListener('dragover', onDragOver);
    window.addEventListener('dragleave', onDragLeave);
    window.addEventListener('drop', onDrop);
    dragHandlers.push(['dragover', onDragOver], ['dragleave', onDragLeave], ['drop', onDrop]);
  }

  // Pooled 3D callout pins + SVG leader lines (no DOM churn per frame)
  const pinPool = [];
  function ensurePool(n) {
    while (pinPool.length < n) {
      const pin = el('div', 'td-pin');
      const name = el('div', 'td-pin-name');
      const sub = el('div', 'td-pin-sub td-mono');
      pin.append(name, sub);
      pinLayer.appendChild(pin);

      const line = document.createElementNS(svgNS, 'line');
      line.setAttribute('stroke', 'currentColor');
      line.setAttribute('stroke-opacity', '0.42');
      line.setAttribute('stroke-width', '1');
      const dot = document.createElementNS(svgNS, 'circle');
      dot.setAttribute('r', '3');
      dot.setAttribute('fill', 'var(--td-accent)');
      leaderSvg.append(line, dot);

      pinPool.push({pin, name, sub, line, dot});
    }
  }

  let hidden = false;
  function setHidden(v) {
    hidden = !!v;
    root.classList.toggle('td-hidden', hidden);
  }

  /** Rebind all chrome controls to a newly loaded exploder (e.g. after a GLB drop). */
  function setExploder(nextExploder, nextSubtitle = null) {
    currentExploder = nextExploder;
    if (nextSubtitle !== null) subEl.textContent = nextSubtitle;
    rebuildParts(nextExploder);
    if (nextExploder) {
      const st = nextExploder.getState();
      update({
        explode: st.explode,
        explodeTarget: st.explodeTarget,
        cutaway: st.cutaway,
        sectionOffset: st.sectionOffset,
        isolatedId: st.isolatedId,
      });
    }
  }

  function update(frameState = {}) {
    if (frameState.hero !== undefined) {
      heroWrap.style.display = 'flex';
      heroVal.textContent = String(frameState.hero);
    }
    if (frameState.metrics) {
      for (const [id, data] of Object.entries(frameState.metrics)) {
        const entry = metricEls.get(id);
        if (!entry) continue;
        const text = typeof data === 'object' ? data.text : String(data);
        entry.val.textContent = entry.unit ? `${text} ${entry.unit}` : text;
        if (entry.fill && typeof data === 'object' && data.frac !== undefined) {
          entry.fill.style.width = `${Math.max(0, Math.min(100, data.frac * 100)).toFixed(1)}%`;
        }
      }
    }
    // Use explodeTarget for the slider so damping never fights the user's thumb.
    const sliderVal =
      frameState.explodeTarget !== undefined ? frameState.explodeTarget : frameState.explode;
    if (sliderVal !== undefined) {
      if (document.activeElement !== expSlider) expSlider.value = String(sliderVal);
      expVal.textContent = `${Math.round(sliderVal * 100)}%`;
    }
    if (frameState.cutaway !== undefined) {
      for (const [id, b] of cutBtns) b.classList.toggle('on', id === frameState.cutaway);
      secField.style.display = frameState.cutaway === 'section' ? 'flex' : 'none';
    }
    if (frameState.sectionOffset !== undefined) {
      if (document.activeElement !== secSlider) secSlider.value = String(frameState.sectionOffset);
      secVal.textContent = `${Math.round(frameState.sectionOffset * 100)}%`;
    }
    if (frameState.speed !== undefined && speedSlider) {
      if (document.activeElement !== speedSlider) speedSlider.value = String(frameState.speed);
      if (speedVal) speedVal.textContent = `${Number(frameState.speed).toFixed(1)}×`;
    }
    if (frameState.view !== undefined) {
      for (const [id, b] of viewBtns) b.classList.toggle('on', id === frameState.view);
    }
    if (frameState.isolatedId !== undefined) {
      for (const [id, b] of partBtns) b.classList.toggle('on', id === frameState.isolatedId);
    }
    if (pauseBtn && frameState.paused !== undefined) {
      pauseBtn.textContent = frameState.paused ? playLabel : pauseLabel;
      pauseBtn.classList.toggle('on', !frameState.paused);
    }
    if (tourBtn && frameState.tourOn !== undefined) {
      tourBtn.classList.toggle('on', frameState.tourOn);
      tourText.textContent = frameState.tourOn ? 'Auto Tour · Click to take over' : '▶ Resume Tour';
    }

    // Update pooled callouts via transforms/attributes only
    const callouts = frameState.callouts || [];
    ensurePool(callouts.length);
    for (let i = 0; i < pinPool.length; i++) {
      const slot = pinPool[i];
      const c = callouts[i];
      if (!c || !c.at || !c.at.visible || (c.opacity ?? 1) < 0.02) {
        slot.pin.style.display = 'none';
        slot.line.style.display = 'none';
        slot.dot.style.display = 'none';
        continue;
      }
      const op = String(c.opacity ?? 1);
      slot.pin.style.display = '';
      slot.line.style.display = '';
      slot.dot.style.display = '';
      slot.pin.style.opacity = op;
      slot.line.style.opacity = op;
      slot.dot.style.opacity = op;
      if (slot.name.textContent !== c.name) slot.name.textContent = c.name;
      const subText = c.sub || '';
      if (slot.sub.textContent !== subText) {
        slot.sub.textContent = subText;
        slot.sub.style.display = subText ? '' : 'none';
      }
      const lx = c.labelX ?? c.at.x + 56;
      const ly = c.labelY ?? c.at.y - 36;
      slot.pin.style.transform = `translate3d(${lx.toFixed(1)}px, ${ly.toFixed(1)}px, 0)`;
      slot.line.setAttribute('x1', c.at.x.toFixed(1));
      slot.line.setAttribute('y1', c.at.y.toFixed(1));
      slot.line.setAttribute('x2', lx.toFixed(1));
      slot.line.setAttribute('y2', (ly + 12).toFixed(1));
      slot.dot.setAttribute('cx', c.at.x.toFixed(1));
      slot.dot.setAttribute('cy', c.at.y.toFixed(1));
    }
  }

  return {
    root,
    customLeftSlot,
    setExploder,
    rebuildParts,
    setHidden,
    isHidden: () => hidden,
    showError,
    update,
    dispose() {
      clearTimeout(toastTimer);
      for (const [ev, fn] of dragHandlers) window.removeEventListener(ev, fn);
      root.remove();
    },
  };
}
