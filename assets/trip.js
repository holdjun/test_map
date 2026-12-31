// 通用行程地图渲染器：读取 ./trips/<id>.json 驱动地图与行程表联动
(async function () {
  // 1. 主题切换
  const root = document.documentElement;
  const themeBtn = document.getElementById('theme');
  const sysDark = matchMedia('(prefers-color-scheme:dark)');
  const saved = localStorage.getItem('theme');
  if (saved) root.setAttribute('data-theme', saved);
  const isDark = () => (root.getAttribute('data-theme') || (sysDark.matches ? 'dark' : 'light')) === 'dark';
  const syncTheme = () => { themeBtn.textContent = isDark() ? '☀️' : '🌙'; };
  syncTheme();
  sysDark.addEventListener('change', syncTheme);
  themeBtn.addEventListener('click', () => {
    const next = isDark() ? 'light' : 'dark';
    root.setAttribute('data-theme', next);
    localStorage.setItem('theme', next);
    syncTheme();
  });

  // 2. 加载行程数据
  const id = new URLSearchParams(location.search).get('id');
  if (!id) { location.replace('./'); return; }
  const res = await fetch(`./trips/${encodeURIComponent(id)}.json`);
  if (!res.ok) { document.getElementById('title').textContent = '未找到行程'; return; }
  const trip = await res.json();

  document.title = `${trip.title} · 行程地图`;
  document.getElementById('title').textContent = trip.title;
  document.getElementById('meta').textContent = trip.meta || '';
  if (trip.amapTripUri) {
    const a = document.getElementById('amapAll');
    a.href = trip.amapTripUri;
    a.classList.add('show');
  }

  // 顶部分段色带
  const colors = trip.days.map(d => d.color).filter(Boolean);
  if (colors.length) {
    const step = 100 / colors.length;
    const stops = colors.map((c, i) => `${c} ${(i * step).toFixed(2)}% ${((i + 1) * step).toFixed(2)}%`);
    document.getElementById('strip').style.background = `linear-gradient(90deg,${stops.join(',')})`;
  }

  const N = trip.nodes;
  const PATH = trip.paths;
  const SRC = trip.src || 'trip_map';
  const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent);
  const isMobile = isIOS || /android/i.test(navigator.userAgent);

  const navTo = n => `https://uri.amap.com/navigation?to=${n.lon},${n.lat},${encodeURIComponent(n.name)}&mode=car&policy=1&coordinate=gaode&callnative=1&src=${SRC}`;
  const navLeg = (a, b) => `https://uri.amap.com/navigation?from=${a.lon},${a.lat},${encodeURIComponent(a.name)}&to=${b.lon},${b.lat},${encodeURIComponent(b.name)}&mode=car&policy=1&coordinate=gaode&callnative=1&src=${SRC}`;
  const schemeTo = n => isIOS
    ? `iosamap://path?sourceApplication=${SRC}&dlat=${n.lat}&dlon=${n.lon}&dname=${encodeURIComponent(n.name)}&dev=0&t=0`
    : `amapuri://route/plan/?sourceApplication=${SRC}&dlat=${n.lat}&dlon=${n.lon}&dname=${encodeURIComponent(n.name)}&dev=0&t=0`;
  const schemeLeg = (a, b) => isIOS
    ? `iosamap://path?sourceApplication=${SRC}&slat=${a.lat}&slon=${a.lon}&sname=${encodeURIComponent(a.name)}&dlat=${b.lat}&dlon=${b.lon}&dname=${encodeURIComponent(b.name)}&dev=0&t=0`
    : `amapuri://route/plan/?sourceApplication=${SRC}&slat=${a.lat}&slon=${a.lon}&sname=${encodeURIComponent(a.name)}&dlat=${b.lat}&dlon=${b.lon}&dname=${encodeURIComponent(b.name)}&dev=0&t=0`;

  // 3. 初始化地图与图层
  const map = L.map('map', { zoomControl: false, attributionControl: false, preferCanvas: true })
    .setView(trip.center || [25, 110], trip.zoom || 8);
  L.tileLayer('https://wprd0{s}.is.autonavi.com/appmaptile?lang=zh_cn&size=1&style=7&x={x}&y={y}&z={z}', {
    subdomains: ['1', '2', '3', '4'], maxZoom: 18
  }).addTo(map);

  const layers = {};
  const DAYNODES = {};

  trip.days.forEach(d => {
    if (d.legs && d.legs.length) {
      const segs = d.legs.map(k => PATH[k] || []).filter(p => p.length);
      if (!segs.length) return;
      const casing = L.polyline(segs, { color: '#fff', weight: 8, opacity: .75, lineJoin: 'round', lineCap: 'round' }).addTo(map);
      const main = L.polyline(segs, { color: d.color, weight: 4.8, opacity: .95, lineJoin: 'round', lineCap: 'round' }).addTo(map)
        .bindTooltip(`${d.day} · ${d.dist}`, { sticky: true });
      main.on('click', () => selectDay(d.day));
      const entry = { main, casing, color: d.color, bounds: main.getBounds() };
      if (d.dashed && PATH[d.dashed.key]) {
        const ring = L.polyline(PATH[d.dashed.key], { color: d.color, weight: 3.5, opacity: .9, dashArray: '7,5', lineJoin: 'round' })
          .addTo(map).bindTooltip(d.dashed.tooltip || d.day, { sticky: true });
        ring.on('click', () => selectDay(d.day));
        entry.ring = ring;
        entry.bounds = entry.bounds.extend(ring.getBounds());
      }
      layers[d.day] = entry;
      DAYNODES[d.day] = [...new Set([...(d.seq || []), ...(d.extraNodes || [])])];
    } else if (d.area) {
      const pts = d.area.nodes.map(k => N[k]);
      const center = [pts.reduce((s, p) => s + p.lat, 0) / pts.length, pts.reduce((s, p) => s + p.lon, 0) / pts.length];
      const circle = L.circle(center, {
        radius: d.area.radius || 10000, color: d.color, weight: 3, dashArray: '9,6',
        fill: true, fillColor: d.color, fillOpacity: 0
      }).addTo(map).bindTooltip(d.area.tooltip || d.day, { sticky: true });
      circle.on('click', () => selectDay(d.day));
      layers[d.day] = { circle, center, color: d.color, bounds: circle.getBounds() };
      DAYNODES[d.day] = d.area.nodes.slice();
    }
  });

  // 节点标记
  const STAYS = new Set(trip.days.map(d => d.stayKey).filter(Boolean));
  Object.entries(N).forEach(([k, n]) => { if (n.role === 'start' || n.role === 'end') STAYS.add(k); });
  const nodeMarkers = {};
  Object.entries(N).filter(([, n]) => !n.mapless).forEach(([key, n]) => {
    const anchor = STAYS.has(key);
    const isStart = n.role === 'start', isEnd = n.role === 'end';
    const cls = isStart ? 'start' : isEnd ? 'end' : anchor ? 'hub' : '';
    const color = isStart ? '#e74c3c' : isEnd ? '#8e44ad' : anchor ? '#16a085' : '#9aa3ad';
    const m = L.circleMarker([n.lat, n.lon], { radius: anchor ? 8 : 5, color: '#fff', weight: 2.2, fillColor: color, fillOpacity: 1 })
      .addTo(map)
      .bindTooltip(n.short, { permanent: anchor, direction: n.dir || 'top', offset: n.off || [0, -7], className: 'pt-label ' + cls })
      .bindPopup(`<b>${n.name}</b><br><a class="navbtn" href="${navTo(n)}" data-scheme="${schemeTo(n)}">🧭 高德导航到这里</a>`);
    nodeMarkers[key] = { marker: m, anchor };
  });

  function showLabels(keys) {
    for (const k in nodeMarkers) {
      const { marker: m, anchor } = nodeMarkers[k];
      const show = keys ? keys.includes(k) : true;
      if (show) {
        if (!map.hasLayer(m)) m.addTo(map);
        if (keys || anchor) m.openTooltip(); else m.closeTooltip();
      } else if (map.hasLayer(m)) {
        map.removeLayer(m);
      }
    }
  }

  const ALLB = L.latLngBounds(Object.values(N).filter(n => !n.mapless).map(n => [n.lat, n.lon]));
  map.whenReady(() => setTimeout(() => { map.invalidateSize(); map.fitBounds(ALLB.pad(0.14)); }, 60));

  // 4. 联动高亮
  const resetBtn = document.getElementById('reset');
  let activeDay = null;
  function selectDay(day) {
    if (activeDay === day) { resetView(); return; }
    activeDay = day;
    for (const k in layers) {
      const L_ = layers[k], on = (k === day);
      if (L_.main) {
        L_.main.setStyle({ opacity: on ? 1 : .12, weight: on ? 6.5 : 3.2, color: on ? L_.color : '#9aa3ad' });
        L_.casing.setStyle({ opacity: on ? .95 : .06 });
        if (on) L_.main.bringToFront();
      }
      if (L_.ring) { L_.ring.setStyle({ opacity: on ? 1 : .1, color: on ? L_.color : '#9aa3ad' }); if (on) L_.ring.bringToFront(); }
      if (L_.circle) L_.circle.setStyle({ opacity: on ? 1 : .15, fillOpacity: on ? .12 : 0 });
    }
    const L_ = layers[day];
    if (L_ && L_.bounds) map.flyToBounds(L_.bounds.pad(0.22), { duration: .55 });
    showLabels(DAYNODES[day]);
    document.querySelectorAll('tr.active').forEach(r => r.classList.remove('active'));
    const row = document.querySelector(`tr[data-day="${day}"]`);
    if (row) row.classList.add('active');
    resetBtn.classList.add('show');
  }
  function resetView() {
    if (activeDay === null) return;
    activeDay = null;
    for (const k in layers) {
      const L_ = layers[k];
      if (L_.main) { L_.main.setStyle({ opacity: .95, weight: 4.8, color: L_.color }); L_.casing.setStyle({ opacity: .75 }); }
      if (L_.ring) L_.ring.setStyle({ opacity: .9, color: L_.color });
      if (L_.circle) L_.circle.setStyle({ opacity: 1, fillOpacity: 0 });
    }
    showLabels(null);
    document.querySelectorAll('tr.active').forEach(r => r.classList.remove('active'));
    map.flyToBounds(ALLB.pad(0.14), { duration: .55 });
    resetBtn.classList.remove('show');
  }
  resetBtn.addEventListener('click', resetView);
  map.on('click', resetView);

  // 5. 渲染行程表
  const stayIcon = n => n.role === 'end' ? '✈️' : /营/.test(n.short) ? '⛺' : /民宿/.test(n.short) ? '🏠' : '🏨';
  const routeCell = d => {
    let html = '';
    if (d.seq) {
      const ns = d.seq.map(k => N[k]);
      html += `<span class="node">${ns[0].short}</span>`;
      for (let i = 0; i < d.labels.length; i++) {
        html += ` <a class="leg" style="--c:${d.color}" href="${navLeg(ns[i], ns[i + 1])}" data-scheme="${schemeLeg(ns[i], ns[i + 1])}">→ ${d.labels[i]} →</a> `;
        const last = i === d.labels.length - 1;
        html += `<span class="node">${ns[i + 1].short}${last && d.suffix ? ' · ' + d.suffix : ''}</span>`;
      }
    } else {
      html += `<span class="node">${d.route || ''}</span>`;
    }
    if (d.tip) html += `<div class="tip">${d.tip}</div>`;
    if (d.story) html += `<div class="story">${d.story}</div>`;
    return html;
  };
  const stayCell = d => {
    if (d.stayKey) {
      const n = N[d.stayKey];
      return `<a class="stayA" href="${navTo(n)}" data-scheme="${schemeTo(n)}">${stayIcon(n)} ${n.short}</a>`;
    }
    return `<span class="stayA flat">${d.stay || ''}</span>`;
  };

  document.getElementById('tbody').innerHTML = trip.days.map(d => {
    const chip = `<span class="chip" style="background:${d.color || '#9ca3af'}">${d.day}</span>`;
    const mode = d.mode ? `<span class="mode">${d.mode}</span>` : '';
    const sel = layers[d.day] ? 'selectable' : (d.type === 'transit' ? 'transit' : '');
    const attr = layers[d.day] ? ` data-day="${d.day}" style="--rc:${d.color}"` : '';
    return `<tr class="${sel}"${attr}>
      <td class="day">${chip}<span class="date">${d.date}</span>${mode}</td>
      <td>${routeCell(d)}</td>
      <td class="dist">${d.dist}</td>
      <td class="stay">${stayCell(d)}</td>
    </tr>`;
  }).join('');

  document.querySelectorAll('tr[data-day]').forEach(tr => {
    tr.addEventListener('click', e => { if (!e.target.closest('a')) selectDay(tr.dataset.day); });
  });

  // 移动端优先唤起高德 App，超时回落 web
  if (isMobile) {
    document.addEventListener('click', e => {
      const a = e.target.closest('a[data-scheme]');
      if (!a) return;
      e.preventDefault();
      const web = a.getAttribute('href'), scheme = a.getAttribute('data-scheme');
      let switched = false;
      const onHide = () => { switched = true; };
      document.addEventListener('visibilitychange', onHide, { once: true });
      setTimeout(() => {
        document.removeEventListener('visibilitychange', onHide);
        if (!switched && !document.hidden) location.href = web;
      }, 1200);
      location.href = scheme;
    });
  }

  // 6. 当前定位
  const locBtn = document.getElementById('locate');
  const youIcon = L.divIcon({ className: '', html: '<div class="you-dot"></div>', iconSize: [16, 16] });
  let mk = null, acc = null;
  locBtn.addEventListener('click', () => {
    if (!navigator.geolocation) { alert('当前环境不支持定位'); return; }
    locBtn.classList.add('busy');
    navigator.geolocation.getCurrentPosition(p => {
      locBtn.classList.remove('busy');
      const ll = [p.coords.latitude, p.coords.longitude], r = p.coords.accuracy || 0;
      if (mk) { mk.setLatLng(ll); acc.setLatLng(ll).setRadius(r); }
      else {
        acc = L.circle(ll, { radius: r, color: '#1a73e8', weight: 1, fillColor: '#1a73e8', fillOpacity: .12, interactive: false }).addTo(map);
        mk = L.marker(ll, { icon: youIcon, zIndexOffset: 1000 }).addTo(map).bindPopup('<b>我的位置</b>');
      }
      map.flyTo(ll, Math.max(map.getZoom(), 11), { duration: .6 });
    }, e => {
      locBtn.classList.remove('busy');
      alert(e.code === 1 ? '定位被拒绝，请在浏览器允许定位权限' : '暂时无法获取位置，请重试');
    }, { enableHighAccuracy: true, timeout: 8000, maximumAge: 60000 });
  });
})();
