'use strict';
(() => {
 const $ = id => document.getElementById(id), renderer = AudioPresetRenderer;
 const fields = ['wave','frequency','overtone','ratio','mix','duration','attack','release','gain'];
 let saved = null, version = 0, ctx, active, history = [], loading = 0;
 function setStatus(s) { $('status').textContent = s; }
 function stop() { if (active) { active.dispose(); active = null; } }
 function setForm(p) { fields.forEach(k => { $(k).value = p[k]; const out = $(k).parentElement.querySelector('output'); if (out) out.textContent = p[k]; }); }
 function form() { const p = {}; fields.forEach(k => p[k] = $(k).tagName === 'SELECT' ? $(k).value : Number($(k).value)); return p; }
 function api() { return '/api/pause-cues/' + $('phase').value; }
 function auth() { const token = localStorage.getItem('ssv_token'); return token ? {Authorization:'Bearer '+token} : {}; }
 async function load() {
  stop(); const serial = ++loading, path = api(); $('save').disabled = true;
  try {
   const r = await fetch(path,{cache:'no-store'}); if (!r.ok) throw Error('Nalaganje ni uspelo');
   const data = await r.json(); if (!renderer.valid(data.preset)) throw Error('Neveljavne nastavitve strežnika');
   if (serial !== loading) return; saved = data.preset; version = data.version; setForm(saved); $('version').textContent = 'Shranjena različica: '+version;
   history = []; $('history').replaceChildren(new Option('Izberite različico',''));
   const h = await fetch(path+'/history',{headers:auth(),cache:'no-store'});
   if (serial !== loading) return;
   if (h.ok) { const versions = await h.json(); if (serial !== loading) return; history = versions; history.forEach((v,i) => $('history').add(new Option('#'+v.version+' — '+v.created_at,String(i)))); $('save').disabled = false; }
   setStatus(h.ok ? 'Pripravljeno.' : 'Predogled je javen; za shranjevanje se prijavite kot administrator.');
  } catch(e) { if (serial === loading) { saved = null; setStatus(e.message); } }
 }
 async function preview(p) {
  try {
   stop(); if (!renderer.valid(p)) throw Error('Naraščanje in izzvenevanje skupaj ne smeta presegati trajanja piska.');
   const serial = loading;
   ctx ||= new (window.AudioContext || window.webkitAudioContext)();
   await ctx.resume();
   if (serial !== loading) return;
   stop(); active = renderer.create(ctx,p); setStatus('Predvajanje piska …');
  } catch(e) { stop(); setStatus('Predvajanje ni uspelo: '+e.message); }
 }
 fields.forEach(k => $(k).addEventListener('input', () => { const out = $(k).parentElement.querySelector('output'); if (out) out.textContent = $(k).value; }));
 $('phase').onchange = load; $('preview-a').onclick = () => saved && preview(saved); $('preview-b').onclick = () => preview(form()); $('stop').onclick = stop; $('reset').onclick = () => setForm(renderer.defaults[$('phase').value]); $('restore').onclick = () => { const i = $('history').value; if (i !== '' && history[Number(i)] && renderer.valid(history[Number(i)].preset)) { setForm(history[Number(i)].preset); setStatus('Različica je naložena v predogled; za objavo izberite OK.'); } };
 $('preview-original').onclick = () => preview(renderer.original);
 $('save').onclick = async () => {
  if (!saved) return; const path = api(), requestVersion = version, p = form(), serial = loading;
  if (!renderer.valid(p)) return setStatus('Neveljavne nastavitve');
  if (!confirm('Shranim izbrani pisk premora za vse uporabnike?')) return;
  $('save').disabled = true;
  try {
   const r = await fetch(path,{method:'PUT',headers:{'Content-Type':'application/json',...auth()},body:JSON.stringify({preset:p,baseVersion:requestVersion})});
   const data = await r.json(); if (!r.ok) throw Error(data.napaka || 'Shranjevanje ni uspelo');
   if (serial === loading) { await load(); setStatus('Shranjeno.'); }
  } catch(e) { if (serial === loading) { setStatus(e.message); $('save').disabled = false; } }
 };
 load();
})();
