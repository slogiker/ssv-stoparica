'use strict';
(() => {
 const $ = id => document.getElementById(id), renderer = AudioPresetRenderer;
 const fields = ['semitones','filter','frequency','q','gain'];
 let saved = null, version = 0, ctx, active, history = [], loading = 0;
 function setStatus(s) { $('status').textContent = s; }
 function stop() { if (active) { active.dispose(); active = null; } }
 function setForm(p) { fields.forEach(k => { $(k).value = p[k]; const out = $(k).parentElement.querySelector('output'); if (out) out.textContent = p[k]; }); }
 function form() { const p = {}; fields.forEach(k => p[k] = k === 'filter' ? $(k).value : Number($(k).value)); return p; }
 function api() { return '/api/audio-presets/' + $('discipline').value; }
 function auth() { const token = localStorage.getItem('ssv_token'); return token ? {Authorization:'Bearer '+token} : {}; }
 async function load() {
  stop(); const serial = ++loading, path = api(); $('save').disabled = true;
  try {
   const r = await fetch(path,{cache:'no-store'}); if (!r.ok) throw Error('Nalaganje ni uspelo');
   const data = await r.json(); if (!renderer.valid(data.preset)) throw Error('Neveljavne nastavitve strežnika');
   if (serial !== loading) return; saved = data.preset; version = data.version; setForm(saved); $('version').textContent = 'Shranjena različica: '+version; $('save').disabled = false;
   history = []; $('history').replaceChildren(new Option('Izberite različico',''));
   const h = await fetch(path+'/history',{headers:auth(),cache:'no-store'});
   if (serial !== loading) return;
   if (h.ok) { history = await h.json(); history.forEach((v,i) => $('history').add(new Option('#'+v.version+' — '+v.created_at,String(i)))); }
   setStatus(h.ok ? 'Pripravljeno.' : 'Predogled je javen; za shranjevanje se prijavite kot administrator.');
  } catch(e) { if (serial === loading) { saved = null; setStatus(e.message); } }
 }
 async function preview(p) {
  try {
   stop(); if (!renderer.valid(p)) throw Error('Neveljavne nastavitve');
   ctx ||= new (window.AudioContext || window.webkitAudioContext)();
   await ctx.resume();
   const element = new Audio($('discipline').value === 'zimska' ? AUDIO_ZIMSKA : AUDIO_LETNA);
   active = renderer.create(ctx,element,p); const current = active;
   element.onended = () => { if (active === current) stop(); };
   await element.play(); setStatus('Predvajanje …');
  } catch(e) { stop(); setStatus('Predvajanje ni uspelo: '+e.message); }
 }
 fields.forEach(k => $(k).addEventListener('input', () => { const out = $(k).parentElement.querySelector('output'); if (out) out.textContent = $(k).value; }));
 $('discipline').onchange = load; $('preview-a').onclick = () => saved && preview(saved); $('preview-b').onclick = () => preview(form()); $('stop').onclick = stop; $('reset').onclick = () => setForm(renderer.defaults); $('restore').onclick = () => { const i = $('history').value; if (i !== '' && history[Number(i)] && renderer.valid(history[Number(i)].preset)) { setForm(history[Number(i)].preset); setStatus('Različica je naložena v predogled; za objavo izberite OK.'); } };
 $('save').onclick = async () => {
  if (!saved) return; const path = api(), requestVersion = version, p = form(), serial = loading;
  if (!renderer.valid(p)) return setStatus('Neveljavne nastavitve');
  if (!confirm('Shranim te nastavitve za vse uporabnike te discipline?')) return;
  $('save').disabled = true;
  try {
   const r = await fetch(path,{method:'PUT',headers:{'Content-Type':'application/json',...auth()},body:JSON.stringify({preset:p,baseVersion:requestVersion})});
   const data = await r.json(); if (!r.ok) throw Error(data.napaka || 'Shranjevanje ni uspelo');
   if (serial === loading) { await load(); setStatus('Shranjeno.'); }
  } catch(e) { if (serial === loading) { setStatus(e.message); $('save').disabled = false; } }
 };
 load();
})();
