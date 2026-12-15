// Mode 1 drop-in UI: lightweight, Shadow-DOM-isolated floating control bar that attaches to any
// existing webpage's 3D viewport container without leaking CSS or colliding with host frameworks
// or container-bound OrbitControls (such as React Three Fiber / drei).

const STYLES = `
:host {
  all: initial;
  font-family: Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
  color: var(--td-ink, #16181b);
  -webkit-font-smoothing: antialiased;
}
* { box-sizing: border-box; }
.wrap {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  width: 100%;
  padding: 0 12px;
  pointer-events: none;
}
.bar {
  pointer-events: auto;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 7px 11px;
  border-radius: 999px;
  background: var(--td-bg, rgba(255, 255, 255, 0.92));
  border: 1px solid var(--td-line, rgba(22, 24, 27, 0.12));
  box-shadow: 0 8px 28px rgba(15, 18, 24, 0.14);
  backdrop-filter: blur(12px);
  -webkit-backdrop-filter: blur(12px);
  max-width: 100%;
  flex-wrap: wrap;
  justify-content: center;
}
.btn {
  appearance: none;
  border: 1px solid var(--td-line, rgba(22, 24, 27, 0.14));
  background: transparent;
  color: inherit;
  font: 600 11px/1 Inter, system-ui, sans-serif;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  padding: 6px 10px;
  border-radius: 999px;
  cursor: pointer;
  white-space: nowrap;
  transition: background 0.15s ease, color 0.15s ease, border-color 0.15s ease;
}
.btn:hover { background: rgba(127, 127, 127, 0.12); }
.btn.on {
  background: var(--td-accent, #d94e28);
  border-color: var(--td-accent, #d94e28);
  color: #fff;
}
.slider-wrap {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 0 4px;
}
.lbl {
  font: 600 10px/1 "JetBrains Mono", ui-monospace, SFMono-Regular, monospace;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  opacity: 0.72;
  min-width: 34px;
  text-align: right;
  font-variant-numeric: tabular-nums;
}
input[type="range"] {
  -webkit-appearance: none;
  appearance: none;
  width: 112px;
  height: 4px;
  border-radius: 2px;
  background: var(--td-track, rgba(22, 24, 27, 0.16));
  outline: none;
  cursor: pointer;
}
input[type="range"]::-webkit-slider-thumb {
  -webkit-appearance: none;
  appearance: none;
  width: 14px;
  height: 14px;
  border-radius: 50%;
  background: var(--td-accent, #d94e28);
  border: 2px solid #fff;
  box-shadow: 0 1px 4px rgba(0, 0, 0, 0.25);
}
input[type="range"]::-moz-range-thumb {
  width: 14px;
  height: 14px;
  border-radius: 50%;
  background: var(--td-accent, #d94e28);
  border: 2px solid #fff;
  box-shadow: 0 1px 4px rgba(0, 0, 0, 0.25);
}
.sep {
  width: 1px;
  height: 16px;
  background: var(--td-line, rgba(22, 24, 27, 0.14));
}
.drawer {
  pointer-events: auto;
  display: none;
  flex-wrap: wrap;
  gap: 5px;
  max-width: min(560px, 100%);
  max-height: 150px;
  overflow-y: auto;
  padding: 8px 10px;
  border-radius: 12px;
  background: var(--td-bg, rgba(255, 255, 255, 0.94));
  border: 1px solid var(--td-line, rgba(22, 24, 27, 0.12));
  box-shadow: 0 8px 28px rgba(15, 18, 24, 0.14);
  backdrop-filter: blur(12px);
}
.drawer.open { display: flex; }
.chip {
  appearance: none;
  border: 1px solid var(--td-line, rgba(22, 24, 27, 0.14));
  background: transparent;
  color: inherit;
  font: 500 11px/1.1 Inter, system-ui, sans-serif;
  padding: 5px 9px;
  border-radius: 6px;
  cursor: pointer;
}
.chip:hover { background: rgba(127, 127, 127, 0.12); }
.chip.on {
  background: var(--td-accent, #d94e28);
  border-color: var(--td-accent, #d94e28);
  color: #fff;
}
.sec-wrap {
  display: none;
  align-items: center;
  gap: 6px;
}
.sec-wrap.open { display: flex; }
:host([data-theme="dark"]) {
  --td-ink: #f2f3f5;
  --td-bg: rgba(20, 22, 27, 0.88);
  --td-line: rgba(255, 255, 255, 0.14);
  --td-track: rgba(255, 255, 255, 0.2);
}
`;

/**
 * Mount a Shadow-DOM floating explode bar inside `container`.
 * Stops pointer/wheel/touch events from bubbling to container-bound OrbitControls.
 */
export function mountExplodeControls(container, exploder, opts = {}) {
  const {
    theme = 'light',
    accent = '#d94e28',
    showCutaway = true,
    showParts = true,
    damped = false,
  } = opts;

  if (typeof getComputedStyle === 'function' && getComputedStyle(container).position === 'static') {
    container.style.position = 'relative';
  }

  const host = document.createElement('div');
  host.dataset.theme = theme;
  // Critical layout set inline with !important so host page selectors (e.g. `#viewer > div`) cannot override it.
  host.style.cssText = [
    'position: absolute !important',
    'left: 0 !important',
    'right: 0 !important',
    'bottom: 14px !important',
    'top: auto !important',
    'width: auto !important',
    'margin: 0 !important',
    'padding: 0 !important',
    'display: flex !important',
    'justify-content: center !important',
    'pointer-events: none !important',
    'z-index: 40 !important',
    `--td-accent: ${accent}`,
  ].join(';');

  // Block interactive events from reaching container-bound OrbitControls (e.g. R3F/drei).
  const stopBubble = (e) => e.stopPropagation();
  const blockedEvents = ['pointerdown', 'pointermove', 'pointerup', 'wheel', 'touchstart', 'click', 'dblclick'];
  for (const ev of blockedEvents) host.addEventListener(ev, stopBubble);

  const shadow = host.attachShadow({mode: 'open'});
  const styleEl = document.createElement('style');
  styleEl.textContent = STYLES;
  shadow.appendChild(styleEl);

  const wrap = document.createElement('div');
  wrap.className = 'wrap';
  shadow.appendChild(wrap);

  // Parts drawer (above the bar)
  const drawer = document.createElement('div');
  drawer.className = 'drawer';
  const partButtons = new Map();
  if (showParts && exploder.parts.length > 0) {
    const allBtn = document.createElement('button');
    allBtn.type = 'button';
    allBtn.className = 'chip on';
    allBtn.textContent = `All (${exploder.parts.length})`;
    allBtn.addEventListener('click', () => exploder.isolate(null));
    drawer.appendChild(allBtn);
    partButtons.set(null, allBtn);

    for (const part of exploder.parts) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'chip';
      b.textContent = part.label;
      b.addEventListener('click', () => {
        const cur = exploder.getState().isolatedId;
        exploder.isolate(cur === part.id ? null : part.id);
      });
      drawer.appendChild(b);
      partButtons.set(part.id, b);
    }
    wrap.appendChild(drawer);
  }

  // Main bar
  const bar = document.createElement('div');
  bar.className = 'bar';
  wrap.appendChild(bar);

  const toggleBtn = document.createElement('button');
  toggleBtn.type = 'button';
  toggleBtn.className = 'btn';
  toggleBtn.textContent = 'Explode';
  toggleBtn.addEventListener('click', () => {
    const cur = exploder.getState();
    const target = (damped ? cur.explodeTarget : cur.explode) > 0.5 ? 0 : 1;
    if (damped) exploder.setExplodeTarget(target);
    else exploder.setExplode(target);
  });
  bar.appendChild(toggleBtn);

  const sliderWrap = document.createElement('div');
  sliderWrap.className = 'slider-wrap';
  const slider = document.createElement('input');
  slider.type = 'range';
  slider.min = '0';
  slider.max = '1';
  slider.step = '0.005';
  slider.value = '0';
  slider.setAttribute('aria-label', 'Explode factor');
  const pct = document.createElement('span');
  pct.className = 'lbl';
  pct.textContent = '0%';
  slider.addEventListener('input', () => {
    const v = Number(slider.value);
    if (damped) exploder.setExplodeTarget(v);
    else exploder.setExplode(v);
  });
  sliderWrap.append(slider, pct);
  bar.appendChild(sliderWrap);

  let xrayBtn = null;
  let secBtn = null;
  let secWrap = null;
  let secSlider = null;
  if (showCutaway) {
    const sep = document.createElement('div');
    sep.className = 'sep';
    bar.appendChild(sep);

    xrayBtn = document.createElement('button');
    xrayBtn.type = 'button';
    xrayBtn.className = 'btn';
    xrayBtn.textContent = 'X-Ray';
    xrayBtn.addEventListener('click', () => {
      const cur = exploder.getState().cutaway;
      exploder.setCutaway(cur === 'xray' ? 'none' : 'xray');
    });

    secBtn = document.createElement('button');
    secBtn.type = 'button';
    secBtn.className = 'btn';
    secBtn.textContent = 'Section';
    secBtn.addEventListener('click', () => {
      const cur = exploder.getState().cutaway;
      exploder.setCutaway(cur === 'section' ? 'none' : 'section');
    });

    secWrap = document.createElement('div');
    secWrap.className = 'sec-wrap';
    secSlider = document.createElement('input');
    secSlider.type = 'range';
    secSlider.min = '-0.95';
    secSlider.max = '0.95';
    secSlider.step = '0.01';
    secSlider.value = '0';
    secSlider.style.width = '72px';
    secSlider.setAttribute('aria-label', 'Section plane offset');
    secSlider.addEventListener('input', () => exploder.setSectionOffset(Number(secSlider.value)));
    secWrap.appendChild(secSlider);

    bar.append(xrayBtn, secBtn, secWrap);
  }

  let partsBtn = null;
  if (showParts && exploder.parts.length > 0) {
    const sep = document.createElement('div');
    sep.className = 'sep';
    bar.appendChild(sep);

    partsBtn = document.createElement('button');
    partsBtn.type = 'button';
    partsBtn.className = 'btn';
    partsBtn.textContent = `Parts (${exploder.parts.length})`;
    partsBtn.addEventListener('click', () => {
      const open = drawer.classList.toggle('open');
      partsBtn.classList.toggle('on', open);
    });
    bar.appendChild(partsBtn);
  }

  const sync = (st) => {
    const k = damped ? st.explodeTarget : st.explode;
    if (shadow.activeElement !== slider) slider.value = String(k);
    pct.textContent = `${Math.round(k * 100)}%`;
    toggleBtn.classList.toggle('on', k > 0.02);
    toggleBtn.textContent = k > 0.5 ? 'Assemble' : 'Explode';
    if (xrayBtn) xrayBtn.classList.toggle('on', st.cutaway === 'xray');
    if (secBtn) secBtn.classList.toggle('on', st.cutaway === 'section');
    if (secWrap) secWrap.classList.toggle('open', st.cutaway === 'section');
    if (secSlider && shadow.activeElement !== secSlider) secSlider.value = String(st.sectionOffset);
    for (const [id, btn] of partButtons) {
      btn.classList.toggle('on', st.isolatedId === id);
    }
  };

  const unsub = exploder.onChange(sync);
  sync(exploder.getState());
  container.appendChild(host);

  return {
    element: host,
    sync: () => sync(exploder.getState()),
    dispose() {
      unsub();
      for (const ev of blockedEvents) host.removeEventListener(ev, stopBubble);
      host.remove();
    },
  };
}
