(() => {
  const renderer = AudioPresetRenderer;
  const $ = id => document.getElementById(id);
  const updateWaveforms = createWaveformComparison($('waveform-active'), $('waveform-draft'), $('waveform-end'), $('waveform-note'));
  const fields = {
    'basic-fields': {
      wave: 'Oblika glavnega tona', frequency: 'Frekvenca (Hz)', duration: 'Trajanje enega piska (ms)', gain: 'Glasnost (0–1)',
    },
    'tone-fields': {
      overtone: 'Oblika drugega tona', ratio: 'Frekvenčno razmerje', mix: 'Mešanica (glavni 0 · drugi 1)',
      glide: 'Sprememba višine (poltoni)', detune: 'Razglasitev drugega tona (centi)',
    },
    'timing-fields': {
      attack: 'Naraščanje (ms)', release: 'Izzvenevanje (ms)', releaseCurve: 'Krivulja izzvenevanja',
      repeats: 'Število piskov', gap: 'Razmik med piski (ms)',
    },
    'effect-fields': {
      lowpass: 'Nizkoprepustni filter (Hz)', highpass: 'Visokoprepustni filter (Hz)',
      tremoloRate: 'Hitrost tremola (Hz)', tremoloDepth: 'Globina tremola (0–1)', pan: 'Ravnovesje (levo −1 · desno 1)',
    },
  };
  const names = {
    sine: 'Sinus', square: 'Kvadrat', triangle: 'Trikotnik', sawtooth: 'Žaga',
    linear: 'Linearna', exponential: 'Eksponentna',
  };
  const controls = {};
  for (const [group, labels] of Object.entries(fields)) {
    for (const [key, name] of Object.entries(labels)) {
      const label = document.createElement('label');
      label.textContent = name;
      let control;
      if (renderer.choices[key]) {
        control = document.createElement('select');
        for (const value of renderer.choices[key]) control.add(new Option(names[value], value));
      } else {
        control = document.createElement('input');
        control.type = 'number';
        const [, min, max, step] = renderer.numbers[key];
        Object.assign(control, { min, max, step, inputMode: step < 1 ? 'decimal' : 'numeric' });
        if (key === 'lowpass' || key === 'highpass') {
          const hint = document.createElement('small');
          hint.textContent = '0 = izklopljeno';
          label.append(hint);
        }
      }
      control.id = key;
      controls[key] = control;
      label.append(control);
      $(group).append(label);
    }
  }

  let local = renderer.read(renderer.localKey);
  let shared = renderer.read(renderer.sharedKey);
  let version = null;
  let history = [];
  let context;
  let preview;
  let playingButton;
  let playback = 0;
  let edits = 0;
  let busy = false;
  let needsSharedRefresh = false;

  function status(message, error = false) {
    $('status').textContent = message;
    $('status').toggleAttribute('data-error', error);
  }

  function active() { return local || shared || renderer.original; }

  function matchesPreset(values, preset) {
    return Object.keys(preset).every(key => values[key] === preset[key]);
  }

  function updateSource(previous = active()) {
    if (playingButton === $('preview-active') && !matchesPreset(previous, active())) {
      stop();
      status('Aktivni zvok se je posodobil.');
    }
    const source = local ? 'na tej napravi' : shared ? 'skupni' : 'izvirnik';
    $('active-source').textContent = 'Aktivni zvok · ' + source;
    $('use-shared').hidden = !local;
  }

  function values() {
    return Object.fromEntries(Object.entries(controls).map(([key, control]) =>
      [key, control.type === 'number' ? control.valueAsNumber : control.value]));
  }

  function updateEditor() {
    const p = values();
    const clean = renderer.normalize(p);
    let hint = '';
    if (p.attack + p.release > p.duration) hint = 'Naraščanje in izzvenevanje morata stati v enem pisku.';
    else if (p.lowpass > 0 && p.highpass >= p.lowpass) hint = 'Spodnja mejna frekvenca mora biti nižja od zgornje.';
    else if (renderer.length(p) > 8000) hint = 'Zaporedje piskov lahko traja največ 8 sekund.';
    else if (!clean) hint = 'Vnesite vrednosti v dovoljenem obsegu.';
    $('validation').textContent = hint;
    $('preview').disabled = $('save').disabled = $('export').disabled = !clean;
    $('publish').disabled = busy || version === null || !clean;
    $('load-shared').disabled = busy;
    $('load-shared').textContent = needsSharedRefresh ? 'Osveži skupni zvok' : 'Naloži skupni zvok';
    $('draft-note').hidden = matchesPreset(p, active());
    updateWaveforms(active(), clean);
    return clean;
  }

  function setFields(preset) {
    for (const [key, control] of Object.entries(controls)) control.value = preset[key];
    updateEditor();
  }

  function load(preset, message) {
    edits++;
    stop();
    setFields(preset);
    $('versions').value = '';
    updateSource();
    status(message);
  }

  function stop() {
    playback++;
    preview?.dispose();
    preview = null;
    playingButton?.removeAttribute('data-playing');
    playingButton = null;
    $('stop').disabled = true;
  }

  async function play(preset, button, label) {
    if (!preset) return;
    stop();
    const request = playback;
    playingButton = button;
    $('stop').disabled = false;
    try {
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      if (!AudioContext) throw new Error('Brskalnik ne podpira predvajanja zvoka.');
      context ||= new AudioContext();
      await context.resume();
      if (request !== playback) return;
      preview = renderer.create(context, preset, 1, () => {
        if (request !== playback) return;
        stop();
        status('Predvajanje končano.');
      });
      button.setAttribute('data-playing', '');
      status('Predvajanje · ' + label);
    } catch (error) {
      if (request !== playback) return;
      stop();
      status(error.message || 'Predvajanje ni uspelo.', true);
    }
  }

  function auth() {
    try {
      const token = localStorage.getItem('ssv_token');
      return token ? { Authorization: 'Bearer ' + token } : {};
    } catch { return {}; }
  }

  async function refreshHistory() {
    const headers = auth();
    if (!headers.Authorization) return;
    const response = await fetch(renderer.api + '/history', { headers, signal: AbortSignal.timeout(6000) });
    if (!response.ok) return;
    history = await response.json();
    $('publishing').hidden = false;
    const versions = $('versions');
    versions.replaceChildren(new Option('Izberite različico', ''));
    history.forEach((v, index) => {
      versions.add(new Option('#' + v.version + ' · ' + v.created_at, String(index)));
    });
    $('version-control').hidden = history.length === 0;
  }

  async function refreshShared() {
    const data = await renderer.fetchShared();
    const previous = active();
    shared = data.preset;
    version = data.version;
    needsSharedRefresh = false;
    updateSource(previous);
    updateEditor();
  }

  $('editor').addEventListener('submit', event => event.preventDefault());
  $('editor').addEventListener('input', () => {
    edits++;
    stop();
    updateEditor();
    status('Spremembe v predogledu.');
  });
  $('preview-active').onclick = event => play(active(), event.currentTarget, 'A · Aktivni zvok');
  $('preview').onclick = event => play(updateEditor(), event.currentTarget, 'B · Zvok iz urejevalnika');
  $('stop').onclick = () => { stop(); status('Predvajanje ustavljeno.'); };
  $('save').onclick = () => {
    const preset = updateEditor();
    if (!preset) return;
    try {
      localStorage.setItem(renderer.localKey, JSON.stringify(preset));
      const previous = active();
      local = preset;
      updateSource(previous);
      updateEditor();
      status('Shranjeno. Stoparica na tej napravi uporablja ta zvok.');
    } catch { status('Brskalnik ni mogel shraniti zvoka. Lahko ga izvozite v datoteko.', true); }
  };
  $('load').onclick = () => load(active(), 'Aktivni zvok naložen.');
  $('default').onclick = () => load(renderer.original, 'Izvirnik naložen v predogled.');
  $('use-shared').onclick = () => {
    if (!confirm('Odstranim lokalno shranjeni zvok in vklopim skupnega?')) return;
    try {
      localStorage.removeItem(renderer.localKey);
      local = null;
      load(active(), 'Stoparica uporablja skupni zvok.');
    } catch { status('Lokalnega zvoka ni bilo mogoče odstraniti.', true); }
  };

  $('import').onclick = () => $('file').click();
  $('file').onchange = async () => {
    const file = $('file').files[0];
    $('file').value = '';
    if (!file) return;
    const request = ++edits;
    try {
      if (file.size > 16384) throw new Error();
      const p = renderer.normalize(JSON.parse(await file.text()));
      if (!p) throw new Error();
      if (request === edits) load(p, 'Datoteka naložena. Za uporabo v stoparici shranite zvok.');
    } catch {
      if (request === edits) status('Datoteka nima veljavnih nastavitev za zvok premora.', true);
    }
  };
  $('export').onclick = () => {
    const preset = updateEditor();
    if (!preset) return;
    const url = URL.createObjectURL(new Blob([JSON.stringify(preset, null, 2)], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'ssv-zacetek-premora.json';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  $('load-shared').onclick = async () => {
    const request = ++edits;
    const keepDraft = needsSharedRefresh;
    busy = true;
    updateEditor();
    try {
      await refreshShared();
      if (keepDraft) status('Skupni zvok je osvežen. Urejeni zvok lahko znova objavite.');
      else if (request === edits) load(shared, 'Skupni zvok naložen v predogled.');
    } catch (error) { status(error.message, true); }
    finally { busy = false; updateEditor(); }
  };
  $('versions').onchange = () => {
    if ($('versions').value === '') return;
    const preset = renderer.normalize(history[Number($('versions').value)]?.preset);
    if (preset) load(preset, 'Prejšnja objava naložena v predogled.');
  };
  $('publish').onclick = async () => {
    const preset = updateEditor();
    if (!preset || version === null || busy || !confirm('Objavim zvok za vse uporabnike brez lokalne izbire?')) return;
    busy = true;
    updateEditor();
    try {
      const response = await fetch(renderer.api, {
        method: 'PUT',
        headers: { ...auth(), 'Content-Type': 'application/json' },
        body: JSON.stringify({ preset, baseVersion: version }),
        signal: AbortSignal.timeout(6000),
      });
      const data = await response.json();
      if (response.status === 409) {
        version = null;
        needsSharedRefresh = true;
        try {
          await refreshShared();
          status('Skupni zvok se je medtem spremenil. Urejeni zvok lahko znova objavite.');
        } catch {
          status('Skupni zvok se je medtem spremenil. Pred objavo ga osvežite.', true);
        }
        return;
      }
      if (!response.ok) throw new Error(data.napaka || 'Objava ni uspela.');
      const previous = active();
      shared = renderer.normalize(data.preset) || preset;
      version = data.version;
      try { localStorage.setItem(renderer.sharedKey, JSON.stringify(shared)); } catch {}
      updateSource(previous);
      status('Skupni zvok objavljen.');
      refreshHistory().catch(() => {});
    } catch (error) { status(error.message, true); }
    finally { busy = false; updateEditor(); }
  };

  window.addEventListener('pagehide', stop);
  window.addEventListener('storage', event => {
    if (event.key !== renderer.localKey && event.key !== renderer.sharedKey && event.key !== null) return;
    const previous = active();
    local = renderer.read(renderer.localKey);
    shared = renderer.read(renderer.sharedKey);
    updateSource(previous);
    updateEditor();
  });
  load(active(), '');
  const initialEdits = edits;
  refreshShared().then(() => {
    if (!local && edits === initialEdits) setFields(active());
  }).catch(() => {
    if (edits === initialEdits) status('Skupni zvok trenutno ni dosegljiv. Urejanje in lokalno shranjevanje sta na voljo.');
  });
  refreshHistory().catch(() => {});
})();
