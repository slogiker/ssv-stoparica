// SSV Stoparica - Stopwatch Core, Audio Phase, Preparation Tone and Persistence

function tick() {
  elapsed = Date.now() - startTime;
  setDisplay(elapsed, 'running');
  rafId = requestAnimationFrame(tick);
}

// ── AUDIO CONTEXT & UNLOCK (Web Audio API & HTML5 Audio) ──
let _audioCtx = null;
let _pausePresets = null;
let _pauseVoice = null;
let _audioFallback = null;
let _startAudioActive = false;
const _serverPresets = Object.create(null);
let _presetRequest = null;

function refreshPausePresets() {
  if (typeof AudioPresetRenderer === 'undefined' || _presetRequest) return _presetRequest;
  _presetRequest = Promise.all(['begin', 'end'].map(async name => {
    try {
      const response = await fetch('/api/pause-cues/' + name, { cache: 'no-store' });
      if (!response.ok) return;
      const { preset } = await response.json();
      if (AudioPresetRenderer.valid(preset)) _serverPresets[name] = Object.freeze(preset);
    } catch { /* Retain the last valid preset, or the original sound. */ }
  })).finally(() => { _presetRequest = null; });
  return _presetRequest;
}

function disposeStartAudio() {
  if (_audioFallback !== null) clearTimeout(_audioFallback);
  _audioFallback = null;
  const element = _audioEl;
  _audioEl = null;
  _startAudioActive = false;
  if (element) {
    element.onended = element.onerror = null;
    element.pause();
  }
  if (_pauseVoice) _pauseVoice.dispose();
  _pauseVoice = null;
}
function getAudioContext() {
  if (!_audioCtx) {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (AudioContextClass) _audioCtx = new AudioContextClass();
  }
  if (_audioCtx && _audioCtx.state === 'suspended') {
    _audioCtx.resume().catch(() => { });
  }
  return _audioCtx;
}

// Pre-unlock audio resources synchronously inside user click event to disarm mobile autoplay blockers
function unlockAudio() {
  getAudioContext();

  if (soundOn) {
    try {
      disposeStartAudio();
      const element = _audioEl = new Audio(discipline === 'zimska' ? AUDIO_ZIMSKA : AUDIO_LETNA);
      element.muted = true;
      element.load();
      const p = element.play();
      if (p && typeof p.then === 'function') {
        p.then(() => {
          if (_audioEl !== element || _startAudioActive) return;
          element.pause();
          element.currentTime = 0;
        }).catch(() => { });
      }
    } catch (e) { }
  }

  if ('speechSynthesis' in window) {
    try {
      const primer = new SpeechSynthesisUtterance(' ');
      primer.volume = 0.01;
      window.speechSynthesis.speak(primer);
    } catch (e) { }
  }
}

// Pre-cache voices when available
if (typeof window !== 'undefined' && 'speechSynthesis' in window && window.speechSynthesis.onvoiceschanged !== undefined) {
  window.speechSynthesis.onvoiceschanged = () => {
    try { window.speechSynthesis.getVoices(); } catch (e) { }
  };
}

// ── LOUD PREPARATION TONE / BUZZER (Dual-oscillator sports horn tone) ──
function playLoudPrepTone(freq = 880, dur = 0.7) {
  if (!soundOn) return;
  try {
    const ctx = getAudioContext();
    if (!ctx) return;

    const osc1 = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    const gain = ctx.createGain();

    const volEl = document.getElementById('volSlider');
    const vol = volEl ? (parseFloat(volEl.value) / 100) : 1.0;

    osc1.type = 'square';
    osc1.frequency.setValueAtTime(freq, ctx.currentTime);

    osc2.type = 'sawtooth';
    osc2.frequency.setValueAtTime(freq * 1.5, ctx.currentTime);

    gain.gain.setValueAtTime(0.0001, ctx.currentTime);
    gain.gain.linearRampToValueAtTime(vol * 0.95, ctx.currentTime + 0.02);
    gain.gain.setValueAtTime(vol * 0.95, ctx.currentTime + dur - 0.04);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + dur);

    osc1.connect(gain);
    osc2.connect(gain);
    gain.connect(ctx.destination);

    osc1.start(ctx.currentTime);
    osc2.start(ctx.currentTime);
    osc1.stop(ctx.currentTime + dur);
    osc2.stop(ctx.currentTime + dur);
  } catch (e) {
    console.warn('playLoudPrepTone error:', e);
  }
}

// The same cues are used in settings previews and during preparation.
function previewPrepCue(phase) {
  if (!soundOn) { if (typeof showToast === 'function') showToast('Najprej vklopite zvok'); return; }
  if (phase === 'begin') playLoudPrepTone(880, 0.7);
  if (phase === 'end') playLoudPrepTone(550, 0.4);
}

function playPauseCue(phase, preview = false) {
  if (!soundOn || typeof AudioPresetRenderer === 'undefined') return 0;
  try {
    const ctx = getAudioContext();
    if (!ctx) return 0;
    const level = Number(document.getElementById('volSlider')?.value ?? 100) / 100;
    const volume = Number.isFinite(level) ? Math.min(1, Math.max(0, level)) : 1;
    const preset = (preview ? _serverPresets : _pausePresets)?.[phase] || AudioPresetRenderer.defaults[phase];
    if (!volume || !preset?.gain) return 0;
    if (_pauseVoice) _pauseVoice.dispose();
    _pauseVoice = AudioPresetRenderer.create(ctx, preset, volume);
    return _pauseVoice.duration;
  } catch (error) { console.warn('Zvok premora ni na voljo:', error); return 0; }
}

function playPrepTone(freq = 880, dur = 0.7) {
  playLoudPrepTone(freq, dur);
}

function playBeep(freq = 880, dur = 0.7) {
  playLoudPrepTone(freq, dur);
}

// Cancel audio/priprava phase and return to idle.
function cancelAudio() {
  _audioStarted = true; // disarm any pending audio callback
  disposeStartAudio();
  if (_pripravaRaf) { cancelAnimationFrame(_pripravaRaf); _pripravaRaf = null; }
  if (_pripravaPauseTimeout) { clearTimeout(_pripravaPauseTimeout); _pripravaPauseTimeout = null; }
  _pripravaEnd = null;
  if ('speechSynthesis' in window) {
    try { window.speechSynthesis.cancel(); } catch (e) { }
  }
  soundPlaying = false;
  setDisplay(0, '');
  document.getElementById('timerLabel').textContent = 'ČAKANJE NA START';
  document.getElementById('startBtn').disabled = false;
  setStopButtonState(true);
  document.getElementById('resetBtn').disabled = true;
  lockUI(false);
}

async function handleStart() {
  console.log('UI_CONTROL: Start button clicked.');
  if (isRunning || soundPlaying) return;

  // Immediately unlock audio resources synchronously on user gesture
  unlockAudio();

  if (!bleChar && typeof showBleConfirm === 'function') {
    const proceed = await showBleConfirm();
    if (!proceed) { disposeStartAudio(); return; }
    showToast('Brez ESP2 - ustavite ročno');
  }
  lockUI(true);
  _pausePresets = { ..._serverPresets };
  refreshPausePresets();
  soundPlaying = true;
  vibrate(80);
  document.getElementById('startBtn').disabled = true;
  const lsStart = document.getElementById('lsStartBtn');
  if (lsStart) lsStart.disabled = true;
  setStopButtonState(false); // allow cancel at any point

  if (pripravaOn) {
    const totalMs = getPripravaDuration() * 1000;
    previewPrepCue('begin');
    document.getElementById('timerLabel').textContent = 'PRIPRAVA ORODJA';
    _pripravaEnd = Date.now() + totalMs;
    lastSpokenSec = null;
    tickPriprava();
  } else {
    startSoundPhase();
  }
}

function tickPriprava() {
  const remaining = Math.max(0, _pripravaEnd - Date.now());
  const s = Math.ceil(remaining / 1000);
  const mm = String(Math.floor(s / 60)).padStart(2, '0');
  const ss = String(s % 60).padStart(2, '0');
  document.getElementById('timerMain').textContent = mm + ':' + ss;
  document.getElementById('timerDec').textContent = '';
  document.getElementById('timerWrap').className = 'timer-wrap running';
  document.getElementById('lsTimer').textContent = mm + ':' + ss;
  if (remaining <= 0) {
    _pripravaRaf = null;
    vibrate([80, 60, 120]);
    const pauseMs = pripravaPauseSeconds * 1000;
    if (pauseMs === 0) {
      startSoundPhase();
      return;
    }
    playPauseCue('begin');
    document.getElementById('timerLabel').textContent = 'PREMOR...';
    const deadline = Date.now() + pauseMs;
    const updatePauseDisplay = () => {
      const secs = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
      const text = `${String(Math.floor(secs / 60)).padStart(2, '0')}:${String(secs % 60).padStart(2, '0')}`;
      document.getElementById('timerMain').textContent = text;
      document.getElementById('lsTimer').textContent = text;
      if (secs > 0) _pripravaRaf = requestAnimationFrame(updatePauseDisplay);
    };
    _pripravaPauseTimeout = setTimeout(() => {
      if (_pripravaRaf != null) cancelAnimationFrame(_pripravaRaf);
      _pripravaRaf = null;
      _pripravaPauseTimeout = null;
      const cueMs = playPauseCue('end');
      if (cueMs > 0) {
        document.getElementById('timerLabel').textContent = 'KONEC PREMORA';
        _pripravaPauseTimeout = setTimeout(() => { _pripravaPauseTimeout = null; startSoundPhase(); }, cueMs);
      } else startSoundPhase();
    }, pauseMs);
    updatePauseDisplay();
    return;
  }
  // TODO: Dodaj številčni vnos (number input) za izbiro sekunde začetka odštevanja (npr. pri kateri sekundi se začne odštevati namesto fiksno 5)
  if (ttsOn && s <= 5 && s > 0 && s !== lastSpokenSec) {
    lastSpokenSec = s;
    speakPrepSeconds(s);
  }
  _pripravaRaf = requestAnimationFrame(tickPriprava);
}

function speakPrepSeconds(s) {
  if (!ttsOn || !('speechSynthesis' in window)) return;
  const numWordsSl = {
    10: 'deset',
    9: 'devet',
    8: 'osem',
    7: 'sedem',
    6: 'šest',
    5: 'pet',
    4: 'štiri',
    3: 'tri',
    2: 'dve',
    1: 'ena'
  };
  const numWordsPl = {
    10: 'deset',
    9: 'devet',
    8: 'osem',
    7: 'sedem',
    6: 'szest',
    5: 'pet',
    4: 'sztiri',
    3: 'tri',
    2: 'dva',
    1: 'ena'
  };

  const voices = window.speechSynthesis.getVoices() || [];
  let preferredVoice = voices.find(v => (v.lang || '').toLowerCase().startsWith('sl'));
  let isPolish = false;

  if (!preferredVoice) {
    preferredVoice = voices.find(v => (v.name || '').includes('Google polski'))
      || voices.find(v => (v.name || '').toLowerCase().includes('polski') || (v.lang || '').toLowerCase().startsWith('pl'));
    if (preferredVoice) isPolish = true;
  }

  if (!preferredVoice && voices.length > 0) {
    preferredVoice = voices.find(v => v.default) || voices[0];
  }

  const word = isPolish ? numWordsPl[s] : numWordsSl[s];
  if (!word) return;

  const utterance = new SpeechSynthesisUtterance(word);
  if (preferredVoice) {
    utterance.voice = preferredVoice;
    utterance.lang = preferredVoice.lang || (isPolish ? 'pl-PL' : 'sl-SI');
  } else {
    utterance.lang = 'sl-SI';
  }
  utterance.rate = 1.05;
  utterance.pitch = 1.0;

  const volEl = document.getElementById('volSlider');
  utterance.volume = volEl ? (parseFloat(volEl.value) / 100) : 1.0;

  try {
    if (window.speechSynthesis.speaking) {
      window.speechSynthesis.cancel();
    }
    setTimeout(() => {
      try {
        window.speechSynthesis.speak(utterance);
      } catch (e) { }
    }, 15);
  } catch (e) { }
}

function startSoundPhase() {
  console.log('STOPWATCH: Starting preparation phase (sound=' + soundOn + ', discipline=' + discipline + ')...');
  document.getElementById('timerLabel').textContent = 'PRIPRAVA...';
  if (soundOn) {
    if (!_audioEl) _audioEl = new Audio(discipline === 'zimska' ? AUDIO_ZIMSKA : AUDIO_LETNA);
    const element = _audioEl;
    _startAudioActive = true;
    element.muted = false;
    const sliderVolume = parseFloat(document.getElementById('volSlider')?.value) / 100;
    const volume = Number.isFinite(sliderVolume) ? Math.max(0, Math.min(1, sliderVolume)) : 1;
    element.volume = volume;
    element.currentTime = 0;
    _audioStarted = false;

    function finish() {
      if (_audioEl !== element || _audioStarted) return;
      _audioStarted = true;
      disposeStartAudio();
      startTimerActual();
    }

    function fallback(error) {
      if (_audioEl !== element || _audioFallback !== null) return;
      console.warn('Start audio failed, using fallback tone:', error);
      playLoudPrepTone(900, 0.7);
      _audioFallback = setTimeout(finish, 800);
    }
    element.onended = finish;
    element.onerror = fallback;
    try { element.play()?.catch(fallback); } catch (error) { fallback(error); }
  } else {
    startTimerActual();
  }
}

function startTimerActual() {
  _audioEl = null;
  soundPlaying = false;
  isRunning = true;
  startTime = Date.now() - elapsed;
  rafId = requestAnimationFrame(tick);
  console.log('STOPWATCH: Timing started. Reference start time (ms):', startTime);
  document.getElementById('timerLabel').textContent = 'MERJENJE...';
  setStopButtonState(false);
  document.getElementById('resetBtn').disabled = true;
  const lsReset = document.getElementById('lsResetBtn');
  if (lsReset) lsReset.disabled = true;
  if (typeof requestWakeLock === 'function') requestWakeLock();
}

function handleStop(triggeredBy, stopTimestamp) {
  if (soundPlaying) {
    console.log('STOPWATCH: Stop request during audio preparation. Cancelling audio.');
    cancelAudio();
    return;
  }
  if (!isRunning) return;
  cancelAnimationFrame(rafId);
  isRunning = false;
  const nowTime = (typeof stopTimestamp === 'number' && stopTimestamp > 0) ? stopTimestamp : Date.now();
  elapsed = Math.max(0, nowTime - startTime);
  setDisplay(elapsed, 'stopped');
  console.log('STOPWATCH: Timing stopped by ' + (triggeredBy || 'UI') + '. Final elapsed:', elapsed, 'ms (' + fmtFull(elapsed) + ')');
  vibrate([60, 40, 100]);
  document.getElementById('timerLabel').textContent = 'USTAVLJENO';
  document.getElementById('startBtn').disabled = true;
  const lsStart = document.getElementById('lsStartBtn');
  if (lsStart) lsStart.disabled = true;
  setStopButtonState(true);
  document.getElementById('resetBtn').disabled = false;
  const lsReset = document.getElementById('lsResetBtn');
  if (lsReset) lsReset.disabled = false;
  lockUI(false);
  saveRun();
  if (typeof releaseWakeLock === 'function') releaseWakeLock();
}

function handleReset() {
  console.log('UI_CONTROL: Reset button clicked.');
  cancelAnimationFrame(rafId);
  isRunning = false;
  elapsed = 0;
  soundPlaying = false;
  disposeStartAudio();
  _audioStarted = true;
  _pripravaRaf = null;
  _pripravaEnd = null;
  if (_pripravaPauseTimeout) { clearTimeout(_pripravaPauseTimeout); _pripravaPauseTimeout = null; }
  if ('speechSynthesis' in window) { try { window.speechSynthesis.cancel(); } catch (e) { } }
  setDisplay(0, '');
  document.getElementById('timerLabel').textContent = 'ČAKANJE NA START';
  document.getElementById('startBtn').disabled = false;
  const lsStart = document.getElementById('lsStartBtn');
  if (lsStart) lsStart.disabled = false;
  setStopButtonState(true);
  document.getElementById('resetBtn').disabled = true;
  const lsReset = document.getElementById('lsResetBtn');
  if (lsReset) lsReset.disabled = true;
  lockUI(false);
}

// ── SAVE RUN ──
function saveRun() {
  const now = new Date();
  const entry = {
    id: history.length ? Math.max(...history.map(h => h.id)) + 1 : 1,
    datum: now.toLocaleString('sl-SI'),
    datumIso: now.toISOString(),
    ekipa,
    disc: discipline,
    ms: elapsed,
    time: fmtFull(elapsed),
    _ts: Date.now()
  };

  if (authToken) {
    const token = authToken;
    const ownerId = offlineOwner(token);
    const cas_s = parseFloat((elapsed / 1000).toFixed(3));
    // Capture all values before any asynchronous retry or account change.
    const requestId = globalThis.crypto && typeof globalThis.crypto.randomUUID === 'function' ? globalThis.crypto.randomUUID() : null;
    const item = { ownerId, requestId, ekipa, disciplina: discipline, cas_s, _localId: entry.id };
    if (ownerId && requestId) {
      apiPost('/runs', { ekipa: item.ekipa, disciplina: item.disciplina, cas_s, request_id: item.requestId }, token)
        .then(run => { entry.id = run.id || entry.id; })
        .catch(() => {
          if (enqueueOfflineRun(item)) {
            showToast('Ni povezave - vnos shranjen lokalno.');
            scheduleFlushOfflineQueue(5000);
          } else showToast('Lokalne čakalne vrste ni mogoče prebrati.');
        });
    } else {
      showToast('Rezultata ni mogoče varno sinhronizirati; ostane lokalno.');
    }
  }

  history.unshift(entry);
  localStorage.setItem('ssv_h', JSON.stringify(history));
  const isPR = pr === null || elapsed < pr;
  if (isPR) pr = elapsed;
  const lastTimeEl = document.getElementById('lastTime');
  const prTimeEl = document.getElementById('prTime');
  const prStrip = document.getElementById('prStrip');
  const prEl = document.getElementById('lastPr');
  const lastStrip = document.getElementById('lastStrip');

  if (lastTimeEl) lastTimeEl.textContent = entry.time;
  if (prTimeEl) prTimeEl.textContent = fmtFull(pr);
  if (prStrip) prStrip.style.opacity = '1';
  if (prEl) {
    prEl.className = 'last-pr' + (isPR ? ' show' : '');
    if (isPR) {
      prEl.classList.remove('pop');
      void prEl.offsetWidth; // force reflow
      prEl.classList.add('pop');
    }
  }
  if (lastStrip) lastStrip.style.opacity = '1';
  updateTodayBestUI();
  showToast((isPR ? '🏆 PR! ' : '') + entry.time + ' - ' + ekipa);
}

function getTodayBest() {
  const todayPrefix = new Date().toLocaleDateString('sl-SI');
  const todayRuns = history.filter(r => r.datum && r.datum.startsWith(todayPrefix));
  if (todayRuns.length === 0) return null;
  return Math.min(...todayRuns.map(r => r.ms));
}

function updateTodayBestUI() {
  const best = getTodayBest();
  const el = document.getElementById('todayTime');
  const strip = document.getElementById('todayStrip');
  if (best && el && strip) {
    el.textContent = fmtFull(best);
    strip.style.opacity = '1';
  } else if (el && strip) {
    el.textContent = '-';
    strip.style.opacity = '.5';
  }
}
