function createWaveformComparison(activeCanvas, draftCanvas, endLabel, note) {
  const renderer = AudioPresetRenderer;
  const sampleRate = 48000;
  const slots = [
    { canvas: activeCanvas, label: 'Valovna oblika A, aktivni zvok' },
    { canvas: draftCanvas, label: 'Valovna oblika B, zvok iz urejevalnika' },
  ];
  const number = new Intl.NumberFormat('sl', { maximumFractionDigits: 1 });
  const OfflineContext = window.OfflineAudioContext || window.webkitOfflineAudioContext;

  function draw() {
    const total = Math.max(...slots.map(slot => slot.duration));
    endLabel.textContent = number.format(total) + ' ms';
    note.hidden = !slots.some(slot => slot.message);

    for (const { canvas, label, duration, peaks, message } of slots) {
      const description = message || (duration ? number.format(duration) + ' ms' : 'Preverite nastavitve');
      canvas.setAttribute('aria-label', label + ' · ' + description);
      const chart = canvas.getContext('2d');
      if (!chart) continue;
      const { width, height } = canvas;
      const middle = height / 2;
      chart.clearRect(0, 0, width, height);
      chart.beginPath();
      chart.moveTo(0, middle);
      chart.lineTo(width, middle);
      for (let tick = 1; tick < 4; tick++) {
        const x = width * tick / 4;
        chart.moveTo(x, 0);
        chart.lineTo(x, height);
      }
      chart.strokeStyle = '#3b465c';
      chart.stroke();

      if (!peaks) continue;
      const scale = width * duration / total;
      const amplitude = middle - 4;
      chart.beginPath();
      for (let index = 0; index < peaks.length; index += 2) {
        const x = scale * (index + 1) / peaks.length;
        const low = Math.max(-1, Math.min(1, peaks[index]));
        const high = Math.max(-1, Math.min(1, peaks[index + 1]));
        chart.moveTo(x, middle - high * amplitude);
        chart.lineTo(x, middle - low * amplitude + 1);
      }
      chart.strokeStyle = getComputedStyle(canvas).color;
      chart.lineWidth = 1.5;
      chart.stroke();
      chart.lineWidth = 1;
    }
  }

  async function render(slot, preset, key) {
    try {
      const samples = Math.ceil(slot.duration * sampleRate / 1000);
      const context = new OfflineContext(2, samples, sampleRate);
      renderer.create(context, preset);
      const sound = await context.startRendering();
      if (slot.key !== key) return;

      // Preserve quiet sections and brief peaks, including either stereo channel.
      const left = sound.getChannelData(0);
      const right = sound.getChannelData(1);
      const columns = slot.canvas.width;
      const peaks = new Float32Array(columns * 2);
      for (let column = 0; column < columns; column++) {
        const start = Math.floor(column * samples / columns);
        const end = Math.floor((column + 1) * samples / columns);
        let low = Infinity;
        let high = -Infinity;
        for (let sample = start; sample < end; sample++) {
          low = Math.min(low, left[sample], right[sample]);
          high = Math.max(high, left[sample], right[sample]);
        }
        peaks[column * 2] = low;
        peaks[column * 2 + 1] = high;
      }
      slot.peaks = peaks;
      slot.message = '';
    } catch {
      if (slot.key !== key) return;
      slot.message = 'Valovna oblika ni na voljo';
    }
    draw();
  }

  return function update(active, draft) {
    let changed = false;
    [active, draft].forEach((preset, index) => {
      const slot = slots[index];
      const signature = JSON.stringify(preset);
      if (slot.signature === signature) return;
      changed = true;
      slot.signature = signature;
      // Use a fresh identity even when a user changes a setting and immediately changes it back.
      const key = slot.key = Symbol();
      slot.duration = preset ? renderer.length(preset) : 0;
      slot.peaks = null;
      slot.message = preset && !OfflineContext ? 'Valovna oblika ni na voljo' : '';
      clearTimeout(slot.timer);
      if (preset && OfflineContext) slot.timer = setTimeout(() => render(slot, preset, key), 80);
    });
    if (changed) draw();
  };
}
