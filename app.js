(() => {
  'use strict';

  const STORAGE_KEY = 'eulalie-dodo.state.v1';
  const DEFAULTS = {
    mode: 'wake',
    wakeTime: '07:00',
    sleepTime: '23:00',
    cycleDuration: 90,
    latency: 15
  };

  const LIMITS = {
    cycleMin: 70,
    cycleMax: 110,
    latencyMin: 0,
    latencyMax: 45
  };

  const CYCLES_WAKE = [6, 5, 4, 3];
  const CYCLES_SLEEP = [6, 5, 4, 3];
  const IDEAL_CYCLES = new Set([5, 6]);

  const els = {
    headerParams: document.getElementById('header-params'),
    openSettings: document.getElementById('open-settings'),
    closeSettings: document.getElementById('close-settings'),
    settingsDialog: document.getElementById('settings-dialog'),
    sheetNote: document.getElementById('sheet-note'),
    modeControl: document.getElementById('mode-control'),
    tabWake: document.getElementById('tab-wake'),
    tabSleep: document.getElementById('tab-sleep'),
    inputLabel: document.getElementById('input-label'),
    timeInput: document.getElementById('time-input'),
    stepMinus: document.getElementById('step-minus'),
    stepPlus: document.getElementById('step-plus'),
    nowBtn: document.getElementById('now-btn'),
    resultsPanel: document.getElementById('results-panel'),
    resultsTitle: document.getElementById('results-title'),
    resultsList: document.getElementById('results-list'),
    cycleRange: document.getElementById('cycle-range'),
    cycleValue: document.getElementById('cycle-value'),
    cycleMinus: document.getElementById('cycle-minus'),
    cyclePlus: document.getElementById('cycle-plus'),
    latencyRange: document.getElementById('latency-range'),
    latencyValue: document.getElementById('latency-value'),
    latencyMinus: document.getElementById('latency-minus'),
    latencyPlus: document.getElementById('latency-plus'),
    resetSettings: document.getElementById('reset-settings'),
    toast: document.getElementById('toast'),
    appleTouchIcon: document.getElementById('apple-touch-icon')
  };

  function isStorageAvailable() {
    try {
      const probe = '__eulalie_dodo_probe__';
      localStorage.setItem(probe, '1');
      localStorage.removeItem(probe);
      return true;
    } catch {
      return false;
    }
  }

  const storageAvailable = isStorageAvailable();

  let state = { ...loadState(), useNow: false };
  let toastTimer = null;

  function clamp(value, min, max, fallback) {
    const n = Number(value);
    if (!Number.isFinite(n)) return fallback;
    return Math.min(max, Math.max(min, Math.round(n)));
  }

  function isValidTime(value) {
    if (typeof value !== 'string') return false;
    const match = /^(\d{2}):(\d{2})$/.exec(value);
    if (!match) return false;
    const h = Number(match[1]);
    const m = Number(match[2]);
    return h >= 0 && h <= 23 && m >= 0 && m <= 59;
  }

  function loadState() {
    if (!storageAvailable) return { ...DEFAULTS };
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return { ...DEFAULTS };
      const parsed = JSON.parse(raw);
      return {
        mode: parsed.mode === 'sleep' ? 'sleep' : 'wake',
        wakeTime: isValidTime(parsed.wakeTime) ? parsed.wakeTime : DEFAULTS.wakeTime,
        sleepTime: isValidTime(parsed.sleepTime) ? parsed.sleepTime : DEFAULTS.sleepTime,
        cycleDuration: clamp(parsed.cycleDuration, LIMITS.cycleMin, LIMITS.cycleMax, DEFAULTS.cycleDuration),
        latency: clamp(parsed.latency, LIMITS.latencyMin, LIMITS.latencyMax, DEFAULTS.latency)
      };
    } catch {
      return { ...DEFAULTS };
    }
  }

  function saveState() {
    if (!storageAvailable) return;
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          mode: state.mode,
          wakeTime: state.wakeTime,
          sleepTime: state.sleepTime,
          cycleDuration: state.cycleDuration,
          latency: state.latency
        })
      );
    } catch {
      // Stockage bloqué ou quota plein : on ignore sans bloquer l'app.
    }
  }

  function parseTime(str) {
    const [h, m] = str.split(':').map(Number);
    return { h, m };
  }

  function formatTime(date) {
    return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
  }

  function formatMinutesAsTime(totalMinutes) {
    const wrapped = ((totalMinutes % 1440) + 1440) % 1440;
    const h = Math.floor(wrapped / 60);
    const m = wrapped % 60;
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  }

  function formatDuration(totalMinutes) {
    const h = Math.floor(totalMinutes / 60);
    const m = totalMinutes % 60;
    return `${h} h ${String(m).padStart(2, '0')}`;
  }

  function calendarDayDiff(fromDate, toDate) {
    const fromUtc = Date.UTC(fromDate.getFullYear(), fromDate.getMonth(), fromDate.getDate());
    const toUtc = Date.UTC(toDate.getFullYear(), toDate.getMonth(), toDate.getDate());
    return Math.round((toUtc - fromUtc) / 86400000);
  }

  function getDayBadge(targetDate, now, isPast) {
    const diff = calendarDayDiff(now, targetDate);
    if (isPast) {
      return {
        label: diff === -1 ? 'Hier · passé' : 'Passé',
        className: 'badge badge-past'
      };
    }
    if (diff === 0) {
      return { label: "Aujourd'hui", className: 'badge badge-day' };
    }
    if (diff === 1) {
      return { label: 'Demain (+1 j)', className: 'badge badge-tomorrow' };
    }
    if (diff > 1) {
      return { label: `+${diff} j`, className: 'badge badge-tomorrow' };
    }
    return { label: `${diff} j`, className: 'badge badge-past' };
  }

  function computeAnchorDate(now) {
    if (state.mode === 'sleep' && state.useNow) {
      return new Date(now.getFullYear(), now.getMonth(), now.getDate(), now.getHours(), now.getMinutes(), 0, 0);
    }

    const timeStr = state.mode === 'wake' ? state.wakeTime : state.sleepTime;
    const { h, m } = parseTime(timeStr);
    const anchor = new Date(now.getFullYear(), now.getMonth(), now.getDate(), h, m, 0, 0);

    if (state.mode === 'wake') {
      if (anchor.getTime() <= now.getTime()) {
        anchor.setDate(anchor.getDate() + 1);
      }
    } else if (anchor.getTime() < now.getTime() - 60000) {
      // Tolérance de 1 min pour éviter un saut à demain si l'utilisateur saisit la minute en cours.
      anchor.setDate(anchor.getDate() + 1);
    }

    return anchor;
  }

  function createBadge(text, className) {
    const span = document.createElement('span');
    span.className = className;
    span.textContent = text;
    return span;
  }

  function renderResults(now, anchorDate) {
    const isWakeMode = state.mode === 'wake';
    const cycleList = isWakeMode ? CYCLES_WAKE : CYCLES_SLEEP;
    const fragment = document.createDocumentFragment();

    cycleList.forEach((cycles) => {
      const sleepMin = cycles * state.cycleDuration;
      const totalOffsetMin = sleepMin + state.latency;
      const targetDate = new Date(
        anchorDate.getTime() + (isWakeMode ? -1 : 1) * totalOffsetMin * 60000
      );

      const formattedTime = formatTime(targetDate);
      const isIdeal = IDEAL_CYCLES.has(cycles);
      const isPast = isWakeMode && targetDate.getTime() < now.getTime();
      const dayBadge = getDayBadge(targetDate, now, isPast);

      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'result-card';
      if (isIdeal) card.classList.add('is-ideal');
      if (isPast) card.classList.add('is-past');
      card.dataset.time = formattedTime;
      card.setAttribute(
        'aria-label',
        `${isWakeMode ? 'Dodo' : 'Réveil'} à ${formattedTime}, ${dayBadge.label}, ${cycles} cycles, ${formatDuration(sleepMin)} de sommeil.`
      );

      const left = document.createElement('div');
      left.className = 'result-left';

      const timeRow = document.createElement('div');
      timeRow.className = 'result-time-row';

      const timeEl = document.createElement('span');
      timeEl.className = 'result-time';
      timeEl.textContent = formattedTime;
      timeRow.appendChild(timeEl);

      if (isIdeal) {
        timeRow.appendChild(createBadge('Idéal', 'badge badge-ideal'));
      }
      timeRow.appendChild(createBadge(dayBadge.label, dayBadge.className));

      const meta = document.createElement('span');
      meta.className = 'result-meta';
      const latencyText = state.latency > 0 ? `+ ${state.latency} min d'endormissement` : 'endormissement immédiat';
      meta.textContent = `${formatDuration(sleepMin)} de sommeil · ${latencyText}`;

      left.append(timeRow, meta);

      const right = document.createElement('div');
      right.className = 'result-right';

      const countEl = document.createElement('span');
      countEl.className = 'cycle-count';
      countEl.textContent = `${cycles} cycles`;

      const dots = document.createElement('span');
      dots.className = 'cycle-dots';
      dots.setAttribute('aria-hidden', 'true');
      for (let i = 1; i <= 6; i += 1) {
        const dot = document.createElement('span');
        dot.className = i <= cycles ? 'cycle-dot filled' : 'cycle-dot';
        dots.appendChild(dot);
      }

      right.append(countEl, dots);
      card.append(left, right);
      fragment.appendChild(card);
    });

    els.resultsList.replaceChildren(fragment);
  }

  function render() {
    const now = new Date();
    const isWakeMode = state.mode === 'wake';

    els.modeControl.dataset.mode = state.mode;
    els.tabWake.setAttribute('aria-selected', String(isWakeMode));
    els.tabSleep.setAttribute('aria-selected', String(!isWakeMode));
    els.resultsPanel.setAttribute('aria-labelledby', isWakeMode ? 'tab-wake' : 'tab-sleep');

    els.inputLabel.textContent = isWakeMode ? 'Je veux me réveiller à…' : 'Je vais dodo à…';
    els.resultsTitle.textContent = isWakeMode
      ? 'Heures de dodo recommandées'
      : 'Heures de réveil recommandées';

    els.nowBtn.hidden = isWakeMode;
    els.nowBtn.setAttribute('aria-pressed', String(!isWakeMode && state.useNow));

    const anchorDate = computeAnchorDate(now);
    const activeTimeStr = formatTime(anchorDate);
    if (document.activeElement !== els.timeInput || state.useNow) {
      els.timeInput.value = activeTimeStr;
    }

    els.headerParams.textContent = `${state.cycleDuration} min · +${state.latency} min`;
    els.cycleRange.value = String(state.cycleDuration);
    els.cycleValue.textContent = `${state.cycleDuration} min`;
    els.latencyRange.value = String(state.latency);
    els.latencyValue.textContent = `${state.latency} min`;

    renderResults(now, anchorDate);
  }

  function shiftTime(deltaMinutes) {
    const baseStr = state.mode === 'sleep' && state.useNow
      ? formatTime(new Date())
      : (state.mode === 'wake' ? state.wakeTime : state.sleepTime);

    const { h, m } = parseTime(baseStr);
    const nextStr = formatMinutesAsTime(h * 60 + m + deltaMinutes);
    state.useNow = false;
    if (state.mode === 'wake') {
      state.wakeTime = nextStr;
    } else {
      state.sleepTime = nextStr;
    }
    els.timeInput.value = nextStr;
    saveState();
    render();
  }

  function showToast(message) {
    els.toast.textContent = message;
    els.toast.classList.add('is-visible');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      els.toast.classList.remove('is-visible');
    }, 2200);
  }

  async function copyTime(timeStr) {
    try {
      await navigator.clipboard.writeText(timeStr);
      showToast(`${timeStr} copié`);
    } catch {
      const helper = document.createElement('textarea');
      helper.value = timeStr;
      helper.style.position = 'fixed';
      helper.style.opacity = '0';
      document.body.appendChild(helper);
      helper.select();
      try {
        document.execCommand('copy');
        showToast(`${timeStr} copié`);
      } catch {
        showToast(`Heure retenue : ${timeStr}`);
      } finally {
        helper.remove();
      }
    }
  }

  function closeSettings() {
    if (typeof els.settingsDialog.close === 'function') {
      els.settingsDialog.close();
    } else {
      els.settingsDialog.removeAttribute('open');
    }
  }

  function generateAppleTouchIcon() {
    if (!els.appleTouchIcon) return;
    const size = 180;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.fillStyle = '#0b0e14';
    ctx.fillRect(0, 0, size, size);

    ctx.beginPath();
    ctx.arc(90, 90, 55, 0, Math.PI * 2);
    ctx.strokeStyle = '#1e2536';
    ctx.lineWidth = 8;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(90, 90, 55, -Math.PI / 2, -Math.PI / 2 + Math.PI * 1.43);
    ctx.strokeStyle = '#eab676';
    ctx.lineWidth = 8;
    ctx.lineCap = 'round';
    ctx.stroke();

    const moonCanvas = document.createElement('canvas');
    moonCanvas.width = size;
    moonCanvas.height = size;
    const mctx = moonCanvas.getContext('2d');
    if (mctx) {
      mctx.fillStyle = '#eef1f6';
      mctx.beginPath();
      mctx.arc(87, 92, 28, 0, Math.PI * 2);
      mctx.fill();

      mctx.globalCompositeOperation = 'destination-out';
      mctx.beginPath();
      mctx.arc(101, 79, 24, 0, Math.PI * 2);
      mctx.fill();

      ctx.drawImage(moonCanvas, 0, 0);
    }

    ctx.beginPath();
    ctx.arc(107, 74, 3.6, 0, Math.PI * 2);
    ctx.fillStyle = '#eab676';
    ctx.fill();

    els.appleTouchIcon.href = canvas.toDataURL('image/png');
  }

  function registerServiceWorker() {
    if (!('serviceWorker' in navigator)) return;
    const isSecure =
      location.protocol === 'https:' ||
      location.hostname === 'localhost' ||
      location.hostname === '127.0.0.1';
    if (!isSecure) return;

    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js', { scope: './' }).catch(() => {
        // Échec silencieux si bloqué par l'environnement navigateur.
      });
    });
  }

  // Events
  els.tabWake.addEventListener('click', () => {
    if (state.mode === 'wake') return;
    state.mode = 'wake';
    state.useNow = false;
    els.timeInput.value = state.wakeTime;
    saveState();
    render();
  });

  els.tabSleep.addEventListener('click', () => {
    if (state.mode === 'sleep') return;
    state.mode = 'sleep';
    els.timeInput.value = state.sleepTime;
    saveState();
    render();
  });

  const handleTimeChange = () => {
    if (!isValidTime(els.timeInput.value)) return;
    state.useNow = false;
    if (state.mode === 'wake') {
      state.wakeTime = els.timeInput.value;
    } else {
      state.sleepTime = els.timeInput.value;
    }
    saveState();
    render();
  };

  els.timeInput.addEventListener('input', handleTimeChange);
  els.timeInput.addEventListener('change', handleTimeChange);

  els.stepMinus.addEventListener('click', () => shiftTime(-15));
  els.stepPlus.addEventListener('click', () => shiftTime(15));

  els.nowBtn.addEventListener('click', () => {
    state.mode = 'sleep';
    state.useNow = true;
    render();
    showToast("Calcul basé sur l'heure actuelle");
  });

  els.resultsList.addEventListener('click', (event) => {
    const card = event.target.closest('.result-card');
    if (!card || !card.dataset.time) return;
    copyTime(card.dataset.time);
  });

  els.openSettings.addEventListener('click', () => {
    if (typeof els.settingsDialog.showModal === 'function') {
      els.settingsDialog.showModal();
    } else {
      els.settingsDialog.setAttribute('open', '');
    }
  });

  els.closeSettings.addEventListener('click', closeSettings);

  els.settingsDialog.addEventListener('click', (event) => {
    if (event.target === els.settingsDialog) {
      closeSettings();
    }
  });

  const setCycleDuration = (value) => {
    state.cycleDuration = clamp(value, LIMITS.cycleMin, LIMITS.cycleMax, DEFAULTS.cycleDuration);
    saveState();
    render();
  };

  const setLatency = (value) => {
    state.latency = clamp(value, LIMITS.latencyMin, LIMITS.latencyMax, DEFAULTS.latency);
    saveState();
    render();
  };

  els.cycleRange.addEventListener('input', (event) => setCycleDuration(event.target.value));
  els.cycleMinus.addEventListener('click', () => setCycleDuration(state.cycleDuration - 1));
  els.cyclePlus.addEventListener('click', () => setCycleDuration(state.cycleDuration + 1));

  els.latencyRange.addEventListener('input', (event) => setLatency(event.target.value));
  els.latencyMinus.addEventListener('click', () => setLatency(state.latency - 1));
  els.latencyPlus.addEventListener('click', () => setLatency(state.latency + 1));

  els.resetSettings.addEventListener('click', () => {
    state.cycleDuration = DEFAULTS.cycleDuration;
    state.latency = DEFAULTS.latency;
    saveState();
    render();
    showToast('Réglages réinitialisés (90 / 15 min)');
  });

  // Rafraîchit l'heure courante et les badges « Passé » / « Demain » au retour au premier plan.
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) render();
  });
  setInterval(() => {
    if (!document.hidden) render();
  }, 15000);

  generateAppleTouchIcon();
  els.timeInput.value = state.mode === 'wake' ? state.wakeTime : state.sleepTime;
  render();
  registerServiceWorker();
})();
