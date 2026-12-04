// Steg 2: PDF-ritning ovanpå kartan, med vridning och skala.
// Ritningens pixel (u,v) avbildas på Web Mercator-meter (x,y) med en likformighetsavbildning:
//   z = A·w + B,  där w = u − i·v  (v vänds så att y pekar norrut), A och B är komplexa tal.
// |A| = meter per ritningspixel (i Mercator), arg(A) = vridning.
(() => {
  const PDFJS = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/';
  const MAX_PX = 4096; // tak för bildstorlek (iOS klarar inte enorma canvas)
  const map = window.map, crs = L.CRS.EPSG3857;

  // --- komplexa tal ---
  const C = (re, im) => ({ re, im });
  const add = (a, b) => C(a.re + b.re, a.im + b.im);
  const sub = (a, b) => C(a.re - b.re, a.im - b.im);
  const mul = (a, b) => C(a.re * b.re - a.im * b.im, a.re * b.im + a.im * b.re);
  const div = (a, b) => { const d = b.re * b.re + b.im * b.im; return C((a.re * b.re + a.im * b.im) / d, (a.im * b.re - a.re * b.im) / d); };
  const polar = (r, t) => C(r * Math.cos(t), r * Math.sin(t));

  const toProj = ll => { const p = crs.project(ll); return C(p.x, p.y); };
  const fromProj = z => crs.unproject(L.point(z.re, z.im));
  const pxToW = (u, v) => C(u, -v);

  let state = null;   // { A, B, W, H, opacity, visible, page }
  let img = null;     // <img> i kartans overlay-pane
  let pdfDoc = null;

  // --- rendera överlägget ---
  function render() {
    if (!img || !state) return;
    img.style.display = state.visible ? '' : 'none';
    img.style.opacity = state.opacity;
    const p0 = map.latLngToLayerPoint(fromProj(state.B));                                      // pixel (0,0)
    const p1 = map.latLngToLayerPoint(fromProj(add(mul(state.A, pxToW(state.W, 0)), state.B))); // pixel (W,0)
    const k = p0.distanceTo(p1) / state.W;
    const ang = Math.atan2(p1.y - p0.y, p1.x - p0.x);
    img.style.transform = `translate(${p0.x}px, ${p0.y}px) rotate(${ang}rad) scale(${k})`;
  }
  map.on('zoomend viewreset', render);

  function ensureImg(url) {
    if (!img) {
      img = document.createElement('img');
      img.className = 'drawing-overlay leaflet-zoom-hide';
      map.getPanes().overlayPane.appendChild(img);
    }
    img.src = url;
  }

  // --- PDF-hantering ---
  async function loadPdfLib() {
    const lib = await import(PDFJS + 'pdf.min.mjs');
    lib.GlobalWorkerOptions.workerSrc = PDFJS + 'pdf.worker.min.mjs';
    return lib;
  }
  async function renderPage(pageNo) {
    const page = await pdfDoc.getPage(pageNo);
    const vp1 = page.getViewport({ scale: 1 });
    const scale = Math.min(MAX_PX / vp1.width, MAX_PX / vp1.height, 4);
    const vp = page.getViewport({ scale });
    const canvas = document.createElement('canvas');
    canvas.width = Math.floor(vp.width); canvas.height = Math.floor(vp.height);
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvasContext: ctx, viewport: vp }).promise;
    const blob = await new Promise(r => canvas.toBlob(r, 'image/png'));
    return { url: URL.createObjectURL(blob), W: canvas.width, H: canvas.height };
  }
  async function openPdf(data, pageNo) {
    const lib = await loadPdfLib();
    pdfDoc = await lib.getDocument({ data: data.slice(0) }).promise;
    pageSelect.innerHTML = '';
    for (let i = 1; i <= pdfDoc.numPages; i++) pageSelect.add(new Option('Sida ' + i, i));
    pageSelect.value = pageNo;
    pageSelect.parentElement.style.display = pdfDoc.numPages > 1 ? '' : 'none';
    return renderPage(pageNo);
  }

  // Första placering: centrerad i vyn, 70 % av skärmbredden, ingen vridning
  function initialPlacement(W, H) {
    const size = map.getSize();
    const c = toProj(map.getCenter());
    const left = toProj(map.containerPointToLatLng([size.x * 0.15, size.y / 2]));
    const right = toProj(map.containerPointToLatLng([size.x * 0.85, size.y / 2]));
    const A = C((right.re - left.re) / W, 0);
    const B = sub(c, mul(A, pxToW(W / 2, H / 2)));
    return { A, B };
  }

  async function save() {
    if (!state) return;
    await DB.set('drawing.state', { A: state.A, B: state.B, W: state.W, H: state.H, opacity: state.opacity, visible: state.visible, page: state.page });
  }

  async function importFile(file) {
    setHint('Läser in ritning…');
    try {
      const buf = await file.arrayBuffer();
      const r = await openPdf(buf, 1);
      ensureImg(r.url);
      state = { ...initialPlacement(r.W, r.H), W: r.W, H: r.H, opacity: 0.6, visible: true, page: 1 };
      await DB.set('drawing.pdf', buf);
      await save();
      render(); syncUi(); openPanel();
      setHint('Kalibrera med två punkter, eller justera för hand.');
    } catch (e) {
      console.error(e); setHint('Kunde inte läsa PDF: ' + e.message, true);
    }
  }

  async function restore() {
    const [buf, s] = await Promise.all([DB.get('drawing.pdf'), DB.get('drawing.state')]);
    if (!buf || !s) return;
    try {
      const r = await openPdf(buf, s.page || 1);
      ensureImg(r.url);
      // Om sidan renderades i annan upplösning nu: skala om A så att placeringen behålls
      const f = s.W / r.W;
      state = { ...s, A: mul(s.A, C(f, 0)), W: r.W, H: r.H };
      render(); syncUi();
    } catch (e) { console.error(e); }
  }

  async function changePage(p) {
    const r = await renderPage(p);
    const f = state.W / r.W;
    state.A = mul(state.A, C(f, 0)); state.W = r.W; state.H = r.H; state.page = p;
    ensureImg(r.url); render(); save();
  }

  // --- tvåpunktskalibrering ---
  // 1) tryck på punkt 1 på ritningen  2) tryck där den ligger på kartan  3–4) samma för punkt 2
  let calib = null;
  const steps = [
    'Tryck på punkt 1 på RITNINGEN (t.ex. ett landfäste)',
    'Tryck där punkt 1 ligger på KARTAN',
    'Tryck på punkt 2 på RITNINGEN (långt från punkt 1)',
    'Tryck där punkt 2 ligger på KARTAN',
  ];
  function latLngToW(ll) { return div(sub(toProj(ll), state.B), state.A); }
  function startCalib() {
    calib = { step: 0, w: [], z: [], markers: [] };
    closePanel(); setHint(steps[0]); document.body.classList.add('calibrating');
  }
  function stopCalib(msg) {
    if (!calib) return;
    calib.markers.forEach(m => m.remove());
    calib = null; document.body.classList.remove('calibrating');
    state.opacity = +opacitySlider.value; render();
    setHint(msg || '');
  }
  map.on('click', e => {
    if (!calib) return;
    const color = calib.step % 2 === 0 ? '#d93025' : '#188038';
    calib.markers.push(L.circleMarker(e.latlng, { radius: 7, color, weight: 3, fillOpacity: 0.3 }).addTo(map));
    if (calib.step % 2 === 0) { calib.w.push(latLngToW(e.latlng)); state.opacity = 0.15; }
    else { calib.z.push(toProj(e.latlng)); state.opacity = +opacitySlider.value; }
    render();
    calib.step++;
    if (calib.step < 4) { setHint(steps[calib.step]); return; }
    const [w1, w2] = calib.w, [z1, z2] = calib.z;
    if (Math.hypot(w2.re - w1.re, w2.im - w1.im) < 5) { stopCalib('Punkterna låg för nära varandra – försök igen.'); return; }
    state.A = div(sub(z2, z1), sub(w2, w1));
    state.B = sub(z1, mul(state.A, w1));
    save();
    stopCalib('Klart! Ritningen är placerad.');
    setTimeout(() => setHint(''), 4000);
  });

  // --- manuell justering kring ritningens mitt ---
  let base = null; // transform när reglagen nollställdes
  function resetSliders() { base = state && { A: state.A, B: state.B }; rotSlider.value = 0; scaleSlider.value = 0; rotVal.textContent = '0°'; scaleVal.textContent = '0 %'; }
  function applySliders() {
    if (!base) return;
    const th = -(+rotSlider.value) * Math.PI / 180;       // medurs positivt
    const s = Math.pow(2, +scaleSlider.value / 100);
    const wc = pxToW(state.W / 2, state.H / 2);
    const zc = add(mul(base.A, wc), base.B);
    state.A = mul(base.A, polar(s, th));
    state.B = sub(zc, mul(state.A, wc));
    rotVal.textContent = (+rotSlider.value).toFixed(1) + '°';
    scaleVal.textContent = ((s - 1) * 100).toFixed(1) + ' %';
    render();
  }
  function moveToCenter() {
    const wc = pxToW(state.W / 2, state.H / 2);
    state.B = sub(toProj(map.getCenter()), mul(state.A, wc));
    render(); save(); resetSliders();
  }

  // --- UI ---
  const $ = id => document.getElementById(id);
  const panel = $('drawing-panel'), fileInput = $('pdf-input'), hint = $('hint');
  const opacitySlider = $('opacity'), rotSlider = $('rot'), scaleSlider = $('scale');
  const rotVal = $('rot-val'), scaleVal = $('scale-val'), pageSelect = $('page');

  function setHint(t, err) { hint.textContent = t; hint.style.display = t ? '' : 'none'; hint.classList.toggle('error', !!err); }
  function openPanel() { if (!state) { fileInput.click(); return; } resetSliders(); panel.classList.add('open'); }
  function closePanel() { panel.classList.remove('open'); save(); }
  function syncUi() {
    if (!state) return;
    opacitySlider.value = state.opacity;
    $('visible').checked = state.visible;
    $('btn-drawing').classList.toggle('active', state.visible);
  }

  $('btn-drawing').addEventListener('click', () => panel.classList.contains('open') ? closePanel() : openPanel());
  $('btn-close-panel').addEventListener('click', closePanel);
  $('btn-new-pdf').addEventListener('click', () => fileInput.click());
  fileInput.addEventListener('change', () => { if (fileInput.files[0]) importFile(fileInput.files[0]); fileInput.value = ''; });
  $('btn-calibrate').addEventListener('click', startCalib);
  $('btn-cancel-calib').addEventListener('click', () => stopCalib('Kalibrering avbruten.'));
  $('btn-move').addEventListener('click', moveToCenter);
  $('btn-reset-sliders').addEventListener('click', resetSliders);
  rotSlider.addEventListener('input', applySliders);
  scaleSlider.addEventListener('input', applySliders);
  rotSlider.addEventListener('change', () => save());
  scaleSlider.addEventListener('change', () => save());
  opacitySlider.addEventListener('input', () => { state.opacity = +opacitySlider.value; render(); });
  $('visible').addEventListener('change', e => { state.visible = e.target.checked; render(); syncUi(); save(); });
  pageSelect.addEventListener('change', () => changePage(+pageSelect.value));
  $('btn-remove').addEventListener('click', async () => {
    if (!confirm('Ta bort ritningen från kartan?')) return;
    await DB.del('drawing.pdf'); await DB.del('drawing.state');
    state = null; if (img) { img.remove(); img = null; }
    panel.classList.remove('open'); $('btn-drawing').classList.remove('active');
  });

  restore();
})();
