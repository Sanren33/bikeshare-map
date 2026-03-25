const GBFS_INFO = 'https://tor.publicbikesystem.net/ube/gbfs/v1/en/station_information';
const GBFS_STATUS = 'https://tor.publicbikesystem.net/ube/gbfs/v1/en/station_status';
const SUMMARY_URL = './bikeshare_summary.json';
const MAP_STYLE = 'https://basemaps.cartocdn.com/gl/positron-gl-style/style.json';

let map, stations = [], markers = [], currentView = 'bike', currentPopup = null;
let heatmapActive = false, summary = null;
let peakChart = null, dowChart = null, selectedDow = 'all';

// ═══ NAV ═══
function showPage(page) { document.getElementById('page-' + page).classList.add('active'); if (page === 'peak') renderPeakCharts(); }
function closePage(page) { document.getElementById('page-' + page).classList.remove('active'); }

// ═══ FLIP ═══
function toggleView() {
  currentView = currentView === 'bike' ? 'ebike' : 'bike';
  document.getElementById('flipBtn').classList.toggle('ebike-mode', currentView === 'ebike');
  document.getElementById('flipLabel').textContent = currentView === 'ebike' ? 'Show Regular Bikes' : 'Show E-Bikes';
  renderMarkers();
}

// ═══ HEATMAP ═══
function toggleHeatmap() {
  heatmapActive = !heatmapActive;
  document.getElementById('heatmapNavBtn').classList.toggle('active', heatmapActive);
  const panel = document.getElementById('heatmap-panel');
  if (heatmapActive) {
    showHeatmap(); markers.forEach(m => m.getElement().style.display = 'none');
    renderHeatmapPanel(); panel.classList.add('visible'); panel.classList.remove('collapsed');
  } else {
    hideHeatmap(); markers.forEach(m => m.getElement().style.display = '');
    panel.classList.remove('visible');
  }
}

function toggleHeatmapPanel() {
  document.getElementById('heatmap-panel').classList.toggle('collapsed');
}

function renderHeatmapPanel() {
  const body = document.getElementById('heatmap-panel-body');
  if (!summary || !summary.topStations) {
    body.innerHTML = '<div style="padding:12px 14px;font-size:12px;color:var(--text-muted)">No data — run process_data.py first</div>';
    return;
  }
  body.innerHTML = summary.topStations.map(([id, name, count], i) => `
    <div class="hp-row">
      <div class="hp-rank ${i < 3 ? 'top3' : ''}">${i + 1}</div>
      <div class="hp-name">${name || 'Unknown'}</div>
      <div class="hp-trips">${count.toLocaleString()}</div>
    </div>`).join('');
}

function showHeatmap() {
  if (!map.getSource('heat-src')) {
    const stMap = {}; stations.forEach(s => stMap[s.id] = s);
    let features;
    if (summary && summary.stationTrips) {
      const max = Math.max(...Object.values(summary.stationTrips), 1);
      features = Object.entries(summary.stationTrips).filter(([id]) => stMap[id]).map(([id, c]) => ({
        type: 'Feature', geometry: { type: 'Point', coordinates: [stMap[id].lon, stMap[id].lat] },
        properties: { weight: c / max }
      }));
    } else {
      const max = Math.max(...stations.map(s => s.capacity), 1);
      features = stations.map(s => ({ type: 'Feature', geometry: { type: 'Point', coordinates: [s.lon, s.lat] }, properties: { weight: s.capacity / max } }));
    }
    map.addSource('heat-src', { type: 'geojson', data: { type: 'FeatureCollection', features } });
    map.addLayer({
      id: 'heat-layer', type: 'heatmap', source: 'heat-src',
      paint: {
        'heatmap-weight': ['get', 'weight'], 'heatmap-intensity': 1.2,
        'heatmap-radius': ['interpolate', ['linear'], ['zoom'], 10, 15, 14, 30, 16, 50],
        'heatmap-color': ['interpolate', ['linear'], ['heatmap-density'], 0, 'rgba(0,0,0,0)', 0.1, '#ffffb2', 0.3, '#fecc5c', 0.5, '#fd8d3c', 0.7, '#f03b20', 1.0, '#bd0026'],
        'heatmap-opacity': 0.7,
      }
    });
  }
  map.setLayoutProperty('heat-layer', 'visibility', 'visible');
}
function hideHeatmap() { if (map.getLayer('heat-layer')) map.setLayoutProperty('heat-layer', 'visibility', 'none'); }

// ═══ STATION DATA ═══
async function fetchStations() {
  try {
    const [iR, sR] = await Promise.all([fetch(GBFS_INFO), fetch(GBFS_STATUS)]);
    if (iR.ok && sR.ok) {
      const info = await iR.json(), status = await sR.json();
      const sm = {}; for (const s of status.data.stations) sm[s.station_id] = s;
      return info.data.stations.map(st => {
        const s = sm[st.station_id] || {};
        let eb = 0;
        if (s.num_ebikes_available != null) eb = s.num_ebikes_available;
        else if (s.num_bikes_available_types?.ebike != null) eb = s.num_bikes_available_types.ebike;
        else if (s.vehicle_types_available) { const e = s.vehicle_types_available.find(v => /efit|ebike/i.test(v.vehicle_type_id)); if (e) eb = e.count; }
        return { id: String(st.station_id), name: st.name, address: st.address || st.name, lat: st.lat, lon: st.lon, capacity: st.capacity || 0, isCharging: st.is_charging_station || false, bikesAvailable: s.num_bikes_available ?? 0, docksAvailable: s.num_docks_available ?? 0, ebikesAvailable: eb };
      }).filter(s => s.lat && s.lon);
    }
  } catch (e) { console.warn('GBFS failed:', e); }
  throw new Error('Could not load station data');
}

// ═══ SUMMARY (pre-processed JSON) ═══
async function loadSummary() {
  try {
    const res = await fetch(SUMMARY_URL);
    if (!res.ok) return null;
    return await res.json();
  } catch { return null; }
}


// ═══ PEAK CHARTS ═══
const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function renderPeakCharts() {
  const status = document.getElementById('peak-data-status');
  if (!summary) { status.innerHTML = 'No data. Run <code>python3 process_data.py</code> to generate bikeshare_summary.json'; return; }
  status.innerHTML = `<strong>${summary.totalTrips.toLocaleString()}</strong> trips across <strong>${summary.totalDays}</strong> days`;
  document.getElementById('dowTabs').innerHTML =
    `<button class="dow-tab ${selectedDow==='all'?'active':''}" onclick="selectDow('all')">All Days</button>` +
    DOW.map((n,i) => `<button class="dow-tab ${selectedDow===String(i)?'active':''}" onclick="selectDow('${i}')">${n}</button>`).join('');
  buildHourlyChart();
  buildDowChart();
}
function selectDow(d) { selectedDow = d; renderPeakCharts(); }

function buildHourlyChart() {
  if (peakChart) peakChart.destroy();
  const hrs = Array.from({length:24},(_,i)=>i);
  let mD, cD;
  if (selectedDow === 'all') {
    mD = hrs.map(h => { let t=0; for(let d=0;d<7;d++){const v=summary.hourly[`${d}-${h}`]; if(v)t+=v[0];} return t/summary.totalDays; });
    cD = hrs.map(h => { let t=0; for(let d=0;d<7;d++){const v=summary.hourly[`${d}-${h}`]; if(v)t+=v[1];} return t/summary.totalDays; });
  } else {
    const dow=parseInt(selectedDow), days=summary.daysPerDow[dow]||1;
    mD = hrs.map(h => { const v=summary.hourly[`${dow}-${h}`]; return (v?v[0]:0)/days; });
    cD = hrs.map(h => { const v=summary.hourly[`${dow}-${h}`]; return (v?v[1]:0)/days; });
  }
  peakChart = new Chart(document.getElementById('peakChart'), {
    type:'line', data:{
      labels: hrs.map(h=>`${h}:00`),
      datasets:[
        {label:'Member',data:mD,borderColor:'#6C7BF0',backgroundColor:'rgba(108,123,240,0.06)',borderWidth:2.5,fill:true,tension:0.4,pointRadius:0,pointHoverRadius:5},
        {label:'Casual',data:cD,borderColor:'#f59e0b',backgroundColor:'rgba(245,158,11,0.06)',borderWidth:2.5,fill:true,tension:0.4,pointRadius:0,pointHoverRadius:5},
      ]
    }, options:{
      responsive:true,maintainAspectRatio:false,
      plugins:{legend:{display:false},tooltip:{mode:'index',intersect:false,callbacks:{label:c=>`${c.dataset.label}: ${Math.round(c.parsed.y)} avg rides`}}},
      scales:{x:{grid:{display:false},ticks:{font:{family:'DM Sans',size:10},maxTicksLimit:12}},y:{grid:{color:'#f0f0f0'},ticks:{font:{family:'DM Sans',size:10}},title:{display:true,text:'Avg Rides',font:{family:'DM Sans',size:11}}}},
      interaction:{mode:'index',intersect:false},
    }
  });
}

function buildDowChart() {
  if (dowChart) dowChart.destroy();
  const mD = DOW.map((_,i)=>{const v=summary.daily[String(i)]; return (v?v[0]:0)/(summary.daysPerDow[i]||1);});
  const cD = DOW.map((_,i)=>{const v=summary.daily[String(i)]; return (v?v[1]:0)/(summary.daysPerDow[i]||1);});
  dowChart = new Chart(document.getElementById('dowChart'), {
    type:'line', data:{
      labels:DOW,
      datasets:[
        {label:'Member',data:mD,borderColor:'#6C7BF0',backgroundColor:'rgba(108,123,240,0.06)',borderWidth:2.5,fill:true,tension:0.4,pointRadius:4,pointHoverRadius:6,pointBackgroundColor:'#6C7BF0'},
        {label:'Casual',data:cD,borderColor:'#f59e0b',backgroundColor:'rgba(245,158,11,0.06)',borderWidth:2.5,fill:true,tension:0.4,pointRadius:4,pointHoverRadius:6,pointBackgroundColor:'#f59e0b'},
      ]
    }, options:{
      responsive:true,maintainAspectRatio:false,
      plugins:{legend:{display:false},tooltip:{callbacks:{label:c=>`${c.dataset.label}: ${Math.round(c.parsed.y)} avg rides`}}},
      scales:{x:{grid:{display:false},ticks:{font:{family:'DM Sans',size:11}}},y:{grid:{color:'#f0f0f0'},ticks:{font:{family:'DM Sans',size:10}},title:{display:true,text:'Avg Rides / Day',font:{family:'DM Sans',size:11}}}},
    }
  });
}

// ═══ MARKERS ═══
function mkBike(st) {
  const el=document.createElement('div'); el.className='station-marker';
  el.innerHTML=`<div class="bubble"><div class="stat"><span class="stat-icon">🚲</span><span class="stat-num">${st.bikesAvailable}</span></div><div class="divider"></div><div class="stat"><span class="stat-icon">Ⓟ</span><span class="stat-num">${st.docksAvailable}</span></div></div>`;
  return el;
}
function mkEbike(st) {
  const el=document.createElement('div'); el.className='station-marker';
  el.innerHTML=`<div class="bubble">${st.isCharging?'<div class="charging-badge">🔌</div>':''}<div class="stat"><span class="stat-icon">🚲⚡</span><span class="stat-num">${st.ebikesAvailable}</span></div><div class="divider"></div><div class="stat"><span class="stat-icon">Ⓟ</span><span class="stat-num">${st.docksAvailable}</span></div></div>`;
  return el;
}
function popupHTML(st) {
  const isE=currentView==='ebike';
  let s=`<div class="popup-stat"><div class="popup-stat-value">${isE?st.ebikesAvailable:st.bikesAvailable}</div><div class="popup-stat-label">${isE?'E-Bikes':'Bikes'}</div></div><div class="popup-stat"><div class="popup-stat-value">${st.docksAvailable}</div><div class="popup-stat-label">Docks</div></div>`;
  if(isE) s+=`<div class="popup-stat charging"><div class="popup-stat-value">${st.isCharging?'🔌':'—'}</div><div class="popup-stat-label">Charging</div></div>`;
  return `<div class="popup-content"><div class="popup-name">${st.name}</div><div class="popup-address">${st.address}</div><div class="popup-id">ID ${st.id}</div><div class="popup-stats">${s}</div></div>`;
}
function clearMarkers() { markers.forEach(m=>m.remove()); markers=[]; if(currentPopup){currentPopup.remove();currentPopup=null;} }
function renderMarkers() {
  clearMarkers();
  const isE=currentView==='ebike';
  stations.forEach(st=>{
    const el=isE?mkEbike(st):mkBike(st);
    const m=new maplibregl.Marker({element:el,anchor:'bottom'}).setLngLat([st.lon,st.lat]).addTo(map);
    if(heatmapActive) el.style.display='none';
    el.addEventListener('click',e=>{
      e.stopPropagation(); if(currentPopup)currentPopup.remove();
      currentPopup=new maplibregl.Popup({offset:[0,-10],closeOnClick:true,maxWidth:'280px'}).setLngLat([st.lon,st.lat]).setHTML(popupHTML(st)).addTo(map);
    });
    markers.push(m);
  });
  document.getElementById('stationCount').innerHTML=`<strong>${stations.length}</strong> stations · ${isE?'E-Bike':'Regular'} view`;
}

// ═══ INIT ═══
async function init() {
  map = new maplibregl.Map({container:'map',style:MAP_STYLE,center:[-79.3832,43.6532],zoom:13});
  map.addControl(new maplibregl.NavigationControl(),'bottom-right');
  map.addControl(new maplibregl.GeolocateControl({positionOptions:{enableHighAccuracy:true},trackUserLocation:true}),'bottom-right');
  try {
    const [stData,sumData] = await Promise.all([fetchStations(), loadSummary()]);
    stations=stData; summary=sumData;
    const ready=()=>{
      renderMarkers(); document.getElementById('loading-overlay').classList.add('hidden');
    };
    if(map.loaded())ready(); else map.on('load',ready);
  } catch(err) {
    document.getElementById('loading-overlay').classList.add('hidden');
    const el=document.createElement('div');el.className='error-banner';el.textContent='Failed to load station data. Please refresh.';
    document.body.appendChild(el);setTimeout(()=>el.remove(),6000);
  }
}
init();
