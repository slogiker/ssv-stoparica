// SSV Stoparica - Stopwatch Core, Audio Phase, Preparation Tone and Persistence

function tick() {
  elapsed = Math.floor(performance.now() - startTime);
  setDisplay(elapsed, 'running');
  rafId = requestAnimationFrame(tick);
}

// ── AUDIO CONTEXT & UNLOCK (Web Audio API & HTML5 Audio) ──
let _audioCtx = null;
let _startAudioActive = false;
let _startPending = false;
let _audioTimeout;
let _cueVoice;
let _pausePreset;
let _sharedPausePreset;
let _presetRequest;
let _runOwnerId = null;

function activePausePreset() {
  const renderer = AudioPresetRenderer;
  return renderer.read(renderer.localKey) || renderer.read(renderer.sharedKey) || _sharedPausePreset || renderer.original;
}

function refreshPausePreset() {
  if (!_presetRequest) {
    _presetRequest = AudioPresetRenderer.fetchShared()
      .then(({ preset }) => { _sharedPausePreset = preset; })
      .catch(() => {})
      .finally(() => { _presetRequest = null; });
  }
  return _presetRequest;
}

function getAudioContext() {
  try {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!_audioCtx && AudioContextClass) _audioCtx = new AudioContextClass();
    if (_audioCtx && _audioCtx.state !== 'running') _audioCtx.resume().catch(() => {});
    return _audioCtx;
  } catch {
    return null;
  }
}

function stopCue() {
  _cueVoice?.dispose();
  _cueVoice = null;
}

function disposeStartAudio() {
  clearTimeout(_audioTimeout);
  const element = _audioEl;
  _audioEl = null;
  _startAudioActive = false;
  if (element) {
    element.onended = element.onerror = element.onplaying = element.onwaiting = null;
    element.pause();
  }
}

function startRecording() {
  return discipline === 'zimska' ? AUDIO_ZIMSKA : AUDIO_LETNA;
}

// Prime media inside a user gesture without letting the primer interrupt the real start signal.
function unlockAudio() {
  getAudioContext();
  if (soundOn) {
    disposeStartAudio();
    try {
      const element = _audioEl = new Audio(startRecording());
      element.muted = true;
      element.play()?.then(() => {
        if (_audioEl !== element || _startAudioActive) return;
        element.pause();
        element.currentTime = 0;
      }).catch(() => {});
    } catch {}
  }
  if (ttsOn && 'speechSynthesis' in window) {
    try {
      const primer = new SpeechSynthesisUtterance(' ');
      primer.volume = 0.01;
      window.speechSynthesis.speak(primer);
    } catch {}
  }
}

// Pre-cache voices when available
if (typeof window !== 'undefined' && 'speechSynthesis' in window && window.speechSynthesis.onvoiceschanged !== undefined) {
  window.speechSynthesis.onvoiceschanged = () => {
    try { window.speechSynthesis.getVoices(); } catch (e) { }
  };
}

function playCue(preset) {
  stopCue();
  if (!soundOn) return;
  const volume = Number(document.getElementById('volSlider')?.value ?? 100) / 100;
  const ctx = getAudioContext();
  if (!ctx || !volume) return;
  try {
    _cueVoice = AudioPresetRenderer.create(ctx, preset, volume);
  } catch (error) {
    console.warn('Zvok ni na voljo:', error);
  }
}

function playLoudPrepTone(freq = 880, dur = 0.7) {
  playCue({ ...AudioPresetRenderer.original, frequency: freq, duration: Math.round(dur * 1000) });
}

function previewPrepCue(phase) {
  if (isRunning || soundPlaying) return;
  if (!soundOn) { showToast('Najprej vklopite zvok.'); return; }
  playLoudPrepTone(phase === 'end' ? 550 : 880, phase === 'end' ? 0.4 : 0.7);
}

function previewPauseCue() {
  if (isRunning || soundPlaying) return;
  if (!soundOn) { showToast('Najprej vklopite zvok.'); return; }
  playCue(activePausePreset());
  refreshPausePreset();
}

// Cancel audio/priprava phase and return to idle.
function cancelAudio() {
  disposeStartAudio();
  stopCue();
  if (_pripravaRaf) { cancelAnimationFrame(_pripravaRaf); _pripravaRaf = null; }
  if (_pripravaPauseTimeout) { clearTimeout(_pripravaPauseTimeout); _pripravaPauseTimeout = null; }
  _pripravaEnd = null;
  if ('speechSynthesis' in window) {
    try { window.speechSynthesis.cancel(); } catch (e) { }
  }
  soundPlaying = false;
  releaseWakeLock();
  setDisplay(0, '');
  document.getElementById('timerLabel').textContent = 'ČAKANJE NA START';
  document.getElementById('startBtn').disabled = false;
  document.getElementById('lsStartBtn').disabled = false;
  setStopButtonState(true);
  document.getElementById('resetBtn').disabled = true;
  lockUI(false);
}

async function handleStart() {
  console.log('UI_CONTROL: Start button clicked.');
  if (isRunning || soundPlaying || _startPending) return;

  unlockAudio();
  if (!bleChar && typeof showBleConfirm === 'function') {
    _startPending = true;
    try {
      const proceed = await showBleConfirm();
      if (!proceed) { disposeStartAudio(); return; }
      showToast('Brez ESP2 - ustavite ročno');
    } finally { _startPending = false; }
  }
  stopCue();
  _pausePreset = activePausePreset();
  _runOwnerId = accountId(authToken);
  lockUI(true);
  soundPlaying = true;
  requestWakeLock();
  vibrate(80);
  document.getElementById('startBtn').disabled = true;
  const lsStart = document.getElementById('lsStartBtn');
  if (lsStart) lsStart.disabled = true;
  setStopButtonState(false); // allow cancel at any point

  if (pripravaOn) {
    const totalMs = getPripravaDuration() * 1000;
    document.getElementById('timerLabel').textContent = 'PRIPRAVA ORODJA';
    _pripravaEnd = performance.now() + totalMs;
    lastSpokenSec = null;
    tickPriprava();
  } else {
    startSoundPhase();
  }
}

function tickPriprava() {
  const remaining = Math.max(0, _pripravaEnd - performance.now());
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
    playCue(_pausePreset);
    document.getElementById('timerLabel').textContent = 'PREMOR...';
    const deadline = performance.now() + pauseMs;
    const updatePauseDisplay = () => {
      const remaining = Math.max(0, deadline - performance.now());
      const text = fmt(Math.ceil(remaining / 1000) * 1000);
      document.getElementById('timerMain').textContent = text;
      document.getElementById('lsTimer').textContent = text;
      if (remaining > 0) _pripravaRaf = requestAnimationFrame(updatePauseDisplay);
    };
    _pripravaPauseTimeout = setTimeout(() => {
      _pripravaPauseTimeout = null;
      cancelAnimationFrame(_pripravaRaf);
      _pripravaRaf = null;
      startSoundPhase();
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
  stopCue();
  document.getElementById('timerLabel').textContent = 'PRIPRAVA...';
  if (!soundOn) {
    disposeStartAudio();
    startTimerActual();
    return;
  }

  const source = startRecording();
  if (_audioEl?.src !== source) {
    disposeStartAudio();
    _audioEl = new Audio(source);
  }
  const element = _audioEl;
  let fallingBack = false;
  _startAudioActive = true;

  function finish() {
    if (_audioEl !== element) return;
    disposeStartAudio();
    stopCue();
    startTimerActual();
  }

  function fallback(error) {
    if (_audioEl !== element || fallingBack) return;
    fallingBack = true;
    clearTimeout(_audioTimeout);
    element.onended = element.onerror = element.onplaying = element.onwaiting = null;
    element.pause();
    console.warn('Start audio failed, using fallback tone:', error);
    playLoudPrepTone(900, 0.7);
    _audioTimeout = setTimeout(finish, 800);
  }

  function watchForPlayback() {
    clearTimeout(_audioTimeout);
    _audioTimeout = setTimeout(() => fallback('Čakanje na startni signal je poteklo.'), 4000);
  }

  element.onended = finish;
  element.onerror = fallback;
  element.onwaiting = watchForPlayback;
  element.onplaying = () => clearTimeout(_audioTimeout);
  const volume = Number(document.getElementById('volSlider')?.value ?? 100) / 100;
  try {
    element.muted = false;
    element.volume = volume;
    element.currentTime = 0;
    watchForPlayback();
    element.play()?.then(() => {
      if (_audioEl === element && !fallingBack && !element.paused && element.readyState >= 3) clearTimeout(_audioTimeout);
    }).catch(fallback);
  } catch (error) { fallback(error); }
}

function startTimerActual() {
  soundPlaying = false;
  isRunning = true;
  startTime = performance.now();
  elapsed = 0;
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
  const nowTime = Number.isFinite(stopTimestamp) ? stopTimestamp : performance.now();
  if (nowTime < startTime) return; // A delayed BLE burst from before this run.
  cancelAnimationFrame(rafId);
  isRunning = false;
  elapsed = Math.floor(nowTime - startTime);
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
  releaseWakeLock();
  disposeStartAudio();
  stopCue();
  cancelAnimationFrame(_pripravaRaf);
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
  const ownerId = _runOwnerId;
  const token = accountId(authToken) === ownerId ? authToken : null;
  const localRuns = ownerId ? [] : readGuestRuns();
  const entry = {
    id: localRuns.reduce((highest, run) => Math.max(highest, run.id), 0) + 1,
    datum: now.toLocaleString('sl-SI'),
    datumIso: now.toISOString(),
    ekipa,
    disc: discipline,
    ms: elapsed,
    time: fmtFull(elapsed),
    _ts: now.getTime(),
  };
  if (ownerId && (elapsed <= 0 || elapsed > 86400000)) {
    showToast('Čas je zunaj dovoljenega obsega za shranjevanje.');
    return;
  }

  const isPR = accountId(authToken) === ownerId && (pr === null || elapsed < pr);
  if (ownerId) {
    const run = {
      ekipa, disciplina: discipline, cas_s: elapsed / 1000,
      request_id: createRunRequestId(), recorded_at: entry.datumIso,
    };
    const queued = enqueueOfflineRun({
      ...run, ownerId, requestId: run.request_id, recordedAt: entry._ts,
    });
    if (queued) scheduleFlushOfflineQueue(5000);
    else if (!token || navigator.onLine === false) {
      showToast('Vnosa ni bilo mogoče shraniti v čakalno vrsto.');
      return;
    }
    if (token && navigator.onLine !== false) {
      apiPost('/runs', run, token)
        .then(saved => {
          cacheSyncedRun(ownerId, saved);
          acknowledgeOfflineRun(ownerId, run.request_id);
          if (accountId(authToken) === ownerId) refreshRunSummary();
        })
        .catch(() => {
          if (accountId(authToken) === ownerId) {
            showToast(queued ? 'Vnos čaka na sinhronizacijo.' : 'Vnosa ni bilo mogoče shraniti v čakalno vrsto.');
          }
        });
    }
  } else {
    saveGuestRuns([entry, ...localRuns]);
  }

  refreshRunSummary();
  const prEl = document.getElementById('lastPr');
  if (prEl) {
    prEl.className = 'last-pr' + (isPR ? ' show' : '');
    if (isPR) {
      prEl.classList.remove('pop');
      void prEl.offsetWidth;
      prEl.classList.add('pop');
    }
  }
  showToast((isPR ? '🏆 PR! ' : '') + entry.time + ' - ' + ekipa);
}

function refreshRunSummary() {
  const owner = accountId(authToken);
  history = owner ? readAccountRuns(owner) : readGuestRuns();
  pr = history.reduce((best, run) => best === null ? run.ms : Math.min(best, run.ms), null);
  const last = document.getElementById('lastTime');
  const prTime = document.getElementById('prTime');
  last.textContent = history[0]?.time || '-';
  prTime.textContent = pr === null ? '-' : fmtFull(pr);
  document.getElementById('lastStrip').style.opacity = history.length ? '1' : '.5';
  document.getElementById('prStrip').style.opacity = pr === null ? '.5' : '1';
  updateTodayBestUI();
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
  if (best !== null && el && strip) {
    el.textContent = fmtFull(best);
    strip.style.opacity = '1';
  } else if (el && strip) {
    el.textContent = '-';
    strip.style.opacity = '.5';
  }
}
