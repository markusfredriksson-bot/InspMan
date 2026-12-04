// Steg 1: karta med GPS-position
const map = window.map = L.map('map', { zoomControl: false }).setView([62.0, 15.0], 5); // Sverige
L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
  maxZoom: 22, maxNativeZoom: 19,
  attribution: '&copy; OpenStreetMap-bidragsgivare'
}).addTo(map);
L.control.scale({ imperial: false }).addTo(map);

const statusEl = document.getElementById('status');
const followBtn = document.getElementById('btn-follow');
let follow = true, meMarker = null, accCircle = null, firstFix = true;

function setStatus(text, isError) {
  statusEl.textContent = text;
  statusEl.classList.toggle('error', !!isError);
}

function onPosition(pos) {
  const ll = [pos.coords.latitude, pos.coords.longitude];
  const acc = pos.coords.accuracy;
  window.lastFix = { lat: ll[0], lng: ll[1], acc, time: Date.now() };
  if (!meMarker) {
    meMarker = L.marker(ll, { icon: L.divIcon({ className: '', html: '<div class="me-dot"></div>', iconSize: [16, 16] }), interactive: false }).addTo(map);
    accCircle = L.circle(ll, { radius: acc, color: '#1a73e8', weight: 1, fillOpacity: 0.12, interactive: false }).addTo(map);
  } else {
    meMarker.setLatLng(ll);
    accCircle.setLatLng(ll).setRadius(acc);
  }
  setStatus(`GPS-noggrannhet ±${Math.round(acc)} m`);
  if (firstFix) { map.setView(ll, 18); firstFix = false; }
  else if (follow) map.panTo(ll);
}

function onError(err) {
  const msg = { 1: 'GPS nekad – tillåt plats i webbläsaren', 2: 'Position saknas', 3: 'GPS svarar inte' }[err.code] || err.message;
  setStatus(msg, true);
}

if ('geolocation' in navigator) {
  navigator.geolocation.watchPosition(onPosition, onError, { enableHighAccuracy: true, maximumAge: 2000, timeout: 20000 });
} else {
  setStatus('Webbläsaren saknar GPS-stöd', true);
}

map.on('dragstart', () => { follow = false; followBtn.classList.remove('active'); });
followBtn.addEventListener('click', () => {
  follow = true; followBtn.classList.add('active');
  if (meMarker) map.setView(meMarker.getLatLng(), Math.max(map.getZoom(), 18));
});
