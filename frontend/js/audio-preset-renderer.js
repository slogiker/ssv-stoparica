const AudioPresetRenderer = (() => {
  const waves = ['sine', 'triangle', 'square', 'sawtooth'];
  // [default, minimum, maximum, editor step]. Keep persisted limits in sync with backend/audio-preset.js.
  const numbers = {
    frequency: [880, 100, 3000, 1],
    ratio: [1.5, 0.5, 3, 0.01],
    mix: [0.5, 0, 1, 0.01],
    duration: [700, 80, 2500, 1],
    attack: [20, 0, 500, 1],
    release: [40, 0, 1000, 1],
    gain: [0.95, 0, 1, 0.01],
    glide: [0, -24, 24, 1],
    detune: [0, -100, 100, 1],
    repeats: [1, 1, 4, 1],
    gap: [100, 0, 750, 1],
    lowpass: [0, 0, 16000, 1],
    highpass: [0, 0, 4000, 1],
    tremoloRate: [7, 1, 30, 0.1],
    tremoloDepth: [0, 0, 1, 0.01],
    pan: [0, -1, 1, 0.01],
  };
  const choices = { wave: waves, overtone: waves, releaseCurve: ['exponential', 'linear'] };
  const original = Object.freeze({
    ...Object.fromEntries(Object.entries(numbers).map(([key, [value]]) => [key, value])),
    wave: 'square', overtone: 'sawtooth', releaseCurve: 'exponential',
  });
  const api = '/api/pause-cues/begin';
  const localKey = 'ssv_pause_cue_local';
  const sharedKey = 'ssv_pause_cue_shared';

  function normalize(preset) {
    if (!preset || typeof preset !== 'object' || Array.isArray(preset)
      || Object.keys(preset).some(key => !Object.hasOwn(original, key))
      || ['wave', 'overtone', 'frequency', 'ratio', 'mix', 'duration', 'attack', 'release', 'gain']
        .some(key => !Object.hasOwn(preset, key))) return null;
    const value = { ...original, ...preset };
    if (Object.entries(choices).some(([key, options]) => !options.includes(value[key]))
      || Object.entries(numbers).some(([key, [, min, max]]) =>
        !Number.isFinite(value[key]) || value[key] < min || value[key] > max)
      || !Number.isInteger(value.repeats) || value.attack + value.release > value.duration
      || (value.lowpass > 0 && value.highpass >= value.lowpass)
      || length(value) > 8000) return null;
    return value;
  }

  function length(preset) {
    return preset.repeats * preset.duration + (preset.repeats - 1) * preset.gap;
  }

  function read(key) {
    try { return normalize(JSON.parse(localStorage.getItem(key))); }
    catch { return null; }
  }

  async function fetchShared() {
    const response = await fetch(api, { cache: 'no-store', signal: AbortSignal.timeout(6000) });
    if (!response.ok) throw new Error('Skupni zvok trenutno ni dosegljiv.');
    const data = await response.json();
    const preset = normalize(data.preset);
    if (!preset || !Number.isSafeInteger(data.version) || data.version < 0) {
      throw new Error('Skupni zvok ima neveljavne nastavitve.');
    }
    try { localStorage.setItem(sharedKey, JSON.stringify(preset)); } catch {}
    return { version: data.version, preset };
  }

  function create(ctx, preset, volume = 1, onEnd) {
    const p = normalize(preset);
    if (!p || !Number.isFinite(volume) || volume < 0 || volume > 1) throw new Error('Neveljaven zvok.');
    const nodes = [];
    const oscillators = [];
    const t = ctx.currentTime;
    const output = add(ctx.createGain());
    let playing = true;

    function add(node) {
      nodes.push(node);
      return node;
    }

    function oscillator(type, frequency, start, end) {
      const osc = add(ctx.createOscillator());
      osc.type = type;
      osc.frequency.setValueAtTime(frequency, start);
      oscillators.push({ osc, start, end });
      return osc;
    }

    function dispose() {
      if (!playing) return;
      playing = false;
      for (const { osc } of oscillators) {
        osc.onended = null;
        try { osc.stop(); } catch { /* The oscillator may not have started. */ }
      }
      for (const node of nodes) node.disconnect();
    }

    try {
      let tail = output;
      for (const [type, cutoff] of [['highpass', p.highpass], ['lowpass', p.lowpass]]) {
        if (!cutoff) continue;
        const filter = add(ctx.createBiquadFilter());
        filter.type = type;
        filter.frequency.value = Math.min(cutoff, ctx.sampleRate / 2);
        filter.Q.value = Math.SQRT1_2;
        tail.connect(filter);
        tail = filter;
      }
      if (p.pan && typeof ctx.createStereoPanner === 'function') {
        const stereo = add(ctx.createStereoPanner());
        stereo.pan.value = p.pan;
        tail.connect(stereo);
        tail = stereo;
      }
      tail.connect(ctx.destination);

      const level = p.gain * volume;
      const floor = Math.min(0.0001, level);
      for (let i = 0; i < p.repeats; i++) {
        const start = t + i * (p.duration + p.gap) / 1000;
        const end = start + p.duration / 1000;
        const envelope = add(ctx.createGain());
        const gain = envelope.gain;
        gain.setValueAtTime(p.attack ? floor : level, start);
        if (p.attack) gain.linearRampToValueAtTime(level, start + p.attack / 1000);
        gain.setValueAtTime(level, end - p.release / 1000);
        if (p.release) {
          if (p.releaseCurve === 'exponential' && floor > 0) gain.exponentialRampToValueAtTime(floor, end);
          else gain.linearRampToValueAtTime(0, end);
        }
        let destination = envelope;
        if (p.tremoloDepth) {
          const tremolo = add(ctx.createGain());
          const depth = add(ctx.createGain());
          tremolo.gain.value = 1 - p.tremoloDepth / 2;
          depth.gain.value = p.tremoloDepth / 2;
          oscillator('sine', p.tremoloRate, start, end).connect(depth);
          depth.connect(tremolo.gain);
          envelope.connect(tremolo);
          destination = tremolo;
        }
        destination.connect(output);

        // At the original 50/50 balance both voices have unity gain.
        const voices = [
          [p.wave, p.frequency, 0, Math.min(1, 2 * (1 - p.mix))],
          [p.overtone, p.frequency * p.ratio, p.detune, Math.min(1, 2 * p.mix)],
        ];
        for (const [type, frequency, detune, mix] of voices) {
          if (!mix) continue;
          const osc = oscillator(type, frequency, start, end);
          const blend = add(ctx.createGain());
          blend.gain.value = mix;
          osc.detune.value = detune;
          if (p.glide) osc.frequency.exponentialRampToValueAtTime(frequency * 2 ** (p.glide / 12), end);
          osc.connect(blend);
          blend.connect(envelope);
        }
      }
      oscillators.at(-1).osc.onended = () => {
        dispose();
        onEnd?.();
      };
      for (const { osc, start, end } of oscillators) {
        osc.start(start);
        osc.stop(end);
      }
    } catch (error) {
      dispose();
      throw error;
    }
    return { dispose };
  }

  return { api, choices, create, fetchShared, length, localKey, normalize, numbers, original, read, sharedKey };
})();

if (typeof module !== 'undefined') module.exports = AudioPresetRenderer;
