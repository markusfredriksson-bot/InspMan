// Steg 3: foton med position och anteckning. Flera foton kan höra till samma observation.
// Lagring i IndexedDB: 'obs' = lista med observationer, 'photo:<id>' = bildfil (Blob).
(() => {
  const map = window.map;
  const $ = id => document.getElementById(id);
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const GPS_MAX_AGE = 30000; // äldre GPS-fix än 30 s räknas inte

  let list = [];               // [{ id, lat, lng, acc, source, note, photos:[id], created, updated }]
  const markers = new Map();   // obsId -> L.marker
  let current = null;          // observation som visas i panelen (kan vara ny, ej sparad)
  let isNew = false;
  let picking = false;         // väntar på tryck på kartan för position
  let pendingMarker = null;
  const urls = new Map();      // photoId -> objectURL

  const sheet = $('obs-panel'), noteEl = $('obs-note'), thumbs = $('obs-thumbs'), posEl = $('obs-pos');
  const camInput = $('cam-input'), addInput = $('add-photo-input');

  // ---------- lagring ----------
  const saveList = () => DB.set('obs', list);
  async function photoUrl(pid) {
    if (!urls.has(pid)) { const b = await DB.get('photo:' + pid); if (b) urls.set(pid, URL.createObjectURL(b)); }
    return urls.get(pid);
  }

  // ---------- markörer ----------
  function icon(o, n) {
    const cls = 'obs-marker' + (o.photos.length > 1 ? ' multi' : '') + (current && current.id === o.id ? ' sel' : '');
    return L.divIcon({ className: '', html: `<div class="${cls}">${n}${o.photos.length > 1 ? `<span>${o.photos.length}</span>` : ''}</div>`, iconSize: [30, 30], iconAnchor: [15, 15] });
  }
  function drawMarkers() {
    markers.forEach(m => m.remove()); markers.clear();
    list.forEach((o, i) => {
      const m = L.marker([o.lat, o.lng], { icon: icon(o, i + 1), zIndexOffset: 500 }).addTo(map);
      m.on('click', ev => { L.DomEvent.stop(ev); if (!picking && !document.body.classList.contains('calibrating')) open(o, false); });
      markers.set(o.id, m);
    });
  }

  // ---------- panel ----------
  async function renderSheet() {
    if (!current) return;
    const n = isNew ? list.length + 1 : list.indexOf(current) + 1;
    $('obs-title').textContent = (isNew ? 'Ny observation' : 'Observation') + ' ' + n;
    noteEl.value = current.note || '';
    posEl.textContent = current.lat == null ? 'Ingen position – tryck "Välj på kartan"'
      : current.source === 'gps' ? `GPS-position (±${Math.round(current.acc)} m)` : 'Vald på kartan';
    posEl.classList.toggle('warn', current.lat == null || (current.source === 'gps' && current.acc > 15));
    $('btn-obs-delete').style.display = isNew ? 'none' : '';
    thumbs.innerHTML = '';
    for (const pid of current.photos) {
      const wrap = document.createElement('div'); wrap.className = 'thumb';
      const im = document.createElement('img'); im.src = await photoUrl(pid);
      im.addEventListener('click', () => showViewer(pid));
      const del = document.createElement('button'); del.textContent = '✕'; del.className = 'thumb-del';
      del.addEventListener('click', () => removePhoto(pid));
      wrap.append(im, del); thumbs.append(wrap);
    }
    if (pendingMarker) pendingMarker.remove(), pendingMarker = null;
    if (isNew && current.lat != null)
      pendingMarker = L.marker([current.lat, current.lng], { icon: L.divIcon({ className: '', html: '<div class="obs-marker sel">+</div>', iconSize: [30, 30], iconAnchor: [15, 15] }) }).addTo(map);
  }
  function open(o, asNew) {
    current = o; isNew = asNew;
    $('drawing-panel').classList.remove('open');
    sheet.classList.add('open'); renderSheet(); drawMarkers();
    if (o.lat != null) { // centrera markören i den synliga delen ovanför panelen
      const z = map.getZoom(), pt = map.project([o.lat, o.lng], z).add([0, sheet.offsetHeight / 2]);
      map.panTo(map.unproject(pt, z));
    }
  }
  function close() {
    sheet.classList.remove('open'); current = null; isNew = false;
    if (pendingMarker) pendingMarker.remove(), pendingMarker = null;
    drawMarkers();
  }

  async function storePhotos(files) {
    const ids = [];
    for (const f of files) { const pid = uid(); await DB.set('photo:' + pid, f); ids.push(pid); }
    return ids;
  }

  // Nytt foto från kameraknappen -> ny observation
  async function onCapture(files) {
    if (!files.length) return;
    const fix = window.lastFix && Date.now() - window.lastFix.time < GPS_MAX_AGE ? window.lastFix : null;
    const photos = await storePhotos(files);
    open({ id: uid(), lat: fix && fix.lat, lng: fix && fix.lng, acc: fix && fix.acc, source: fix ? 'gps' : null, note: '', photos, created: new Date().toISOString() }, true);
  }

  async function save() {
    if (!current) return;
    if (current.lat == null) { alert('Välj var bilden togs genom att trycka på kartan.'); return; }
    current.note = noteEl.value.trim();
    current.updated = new Date().toISOString();
    if (isNew) list.push(current);
    await saveList(); close();
  }
  async function cancel() {
    if (isNew && current) for (const pid of current.photos) await DB.del('photo:' + pid);
    else if (current) { current.note = noteEl.value.trim(); await saveList(); }
    close();
  }
  async function removePhoto(pid) {
    if (!confirm('Ta bort bilden?')) return;
    current.photos = current.photos.filter(p => p !== pid);
    await DB.del('photo:' + pid);
    if (!isNew) await saveList();
    renderSheet(); drawMarkers();
  }
  async function deleteObs() {
    if (!confirm('Ta bort hela observationen med alla bilder?')) return;
    for (const pid of current.photos) await DB.del('photo:' + pid);
    list = list.filter(o => o !== current);
    await saveList(); close();
  }
  async function addPhotos(files) {
    if (!files.length || !current) return;
    current.photos.push(...await storePhotos(files));
    if (!isNew) await saveList();
    renderSheet(); drawMarkers();
  }

  // Välj position genom att trycka på kartan
  function startPick() {
    picking = true; sheet.classList.remove('open');
    document.body.classList.add('picking');
    hint('Tryck på kartan där bilden togs');
  }
  function endPick() { picking = false; document.body.classList.remove('picking'); hint(''); sheet.classList.add('open'); }
  map.on('click', async e => {
    if (!picking) return;
    Object.assign(current, { lat: e.latlng.lat, lng: e.latlng.lng, acc: null, source: 'manual' });
    if (!isNew) await saveList();
    endPick(); renderSheet(); drawMarkers();
  });

  // Helskärmsvisning
  async function showViewer(pid) {
    $('viewer-img').src = await photoUrl(pid);
    $('viewer').classList.add('open');
  }

  function hint(t) { const h = $('hint'); h.textContent = t; h.style.display = t ? '' : 'none'; h.classList.remove('error'); }

  // ---------- koppla UI ----------
  $('btn-camera').addEventListener('click', () => camInput.click());
  camInput.addEventListener('change', () => { onCapture([...camInput.files]); camInput.value = ''; });
  $('btn-obs-add').addEventListener('click', () => addInput.click());
  addInput.addEventListener('change', () => { addPhotos([...addInput.files]); addInput.value = ''; });
  $('btn-obs-pick').addEventListener('click', startPick);
  $('btn-obs-gps').addEventListener('click', async () => {
    const f = window.lastFix;
    if (!f || Date.now() - f.time > GPS_MAX_AGE) { alert('Ingen aktuell GPS-position.'); return; }
    Object.assign(current, { lat: f.lat, lng: f.lng, acc: f.acc, source: 'gps' });
    if (!isNew) await saveList();
    renderSheet(); drawMarkers();
  });
  $('btn-cancel-pick').addEventListener('click', endPick);
  $('btn-obs-save').addEventListener('click', save);
  $('btn-obs-close').addEventListener('click', cancel);
  $('btn-obs-delete').addEventListener('click', deleteObs);
  $('viewer').addEventListener('click', () => $('viewer').classList.remove('open'));

  window.Observations = { all: () => list, photoBlob: pid => DB.get('photo:' + pid) };

  (async () => { list = (await DB.get('obs')) || []; drawMarkers(); })();
})();
