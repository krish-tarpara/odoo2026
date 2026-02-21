/**
 * FleetCommand — Command Center Dashboard (dashboard.js)
 * Handles: KPI loading, filter-driven vehicle list, recent trips panel,
 *          auth guard, user profile, logout, auto-refresh.
 */

'use strict';

// ── Auth guard ────────────────────────────────────────────────
// Fleet Manager only — all other roles get redirected to their home page.
const currentUser = requireAuth(['Fleet Manager']); // redirects if no session or wrong role

// ── DOM helpers ───────────────────────────────────────────────
const $ = (id) => document.getElementById(id);

// ── State ─────────────────────────────────────────────────────
let allVehicles = [];
let activeFilters = { type: '', status: '', region: '' };

// ── Bootstrap user info in sidebar ───────────────────────────
function initUserInfo() {
  if (!currentUser) return;
  const initials = currentUser.name
    .split(' ')
    .map(w => w[0])
    .join('')
    .substring(0, 2)
    .toUpperCase();
  $('userAvatar').textContent = initials;
  $('userName').textContent = currentUser.name;
  $('userRole').textContent = currentUser.role;
  // Hide sidebar links this role cannot access
  applySidebarRBAC(currentUser);

}

// ── Logout ────────────────────────────────────────────────────
function handleLogout() {
  clearSession();
  window.location.href = '/pages/login.html';
}

// ── Toggle sidebar (mobile) ───────────────────────────────────
function toggleSidebar() {
  const sb = $('sidebar');
  sb.classList.toggle('mobile-open'); // matches global.css .sidebar.mobile-open rule
}

// ── Update last-updated timestamp ────────────────────────────
function updateTimestamp() {
  const now = new Date();
  const time = now.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });
  $('lastUpdatedText').textContent = `Updated ${time}`;
  $('dashSubtitle').textContent = `Live fleet overview · ${currentUser?.role || 'Fleet Manager'}`;
}

// ── Number counter animation ─────────────────────────────────
function animateCount(el, target, prefix = '', suffix = '') {
  if (!el) return;
  target = Number(target) || 0;
  let current = 0;
  const step = Math.max(1, Math.ceil(target / 40));
  const timer = setInterval(() => {
    current = Math.min(current + step, target);
    el.textContent = prefix + Number(current).toLocaleString('en-IN') + suffix;
    if (current >= target) clearInterval(timer);
  }, 25);
}

// ── Fleet KPI cards ───────────────────────────────────────────
function renderFleetKpis(data) {
  const utilizationColor = data.utilizationRate >= 70 ? 'high'
    : data.utilizationRate >= 40 ? 'mid' : 'low';

  const cards = [
    {
      icon: 'blue',
      iconSvg: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="1" y="3" width="15" height="13"/><polygon points="16 8 20 8 23 11 23 16 16 16 16 8"/><circle cx="5.5" cy="18.5" r="2.5"/><circle cx="18.5" cy="18.5" r="2.5"/></svg>`,
      label: 'Total Vehicles',
      value: data.total,
      sub: `${data.active} active · ${data.retired} retired`,
    },
    {
      icon: 'green',
      iconSvg: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 11.08V12a10 10 0 11-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/></svg>`,
      label: 'Active',
      value: data.active,
      sub: 'Ready to dispatch',
    },
    {
      icon: 'purple',
      iconSvg: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 11l19-9-9 19-2-8-8-2z"/></svg>`,
      label: 'On Trip',
      value: data.onTrip,
      sub: 'Currently dispatched',
    },
    {
      icon: 'amber',
      iconSvg: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14.7 6.3a1 1 0 000 1.4l1.6 1.6a1 1 0 001.4 0l3.77-3.77a6 6 0 01-7.94 7.94l-6.91 6.91a2.12 2.12 0 01-3-3l6.91-6.91a6 6 0 017.94-7.94l-3.76 3.76z"/></svg>`,
      label: 'In Shop',
      value: data.inShop,
      sub: 'Under maintenance',
    },
    {
      icon: 'blue',
      iconSvg: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 12h-4l-3 9L9 3l-3 9H2"/></svg>`,
      label: 'Fleet Utilization',
      value: data.utilizationRate,
      suffix: '%',
      extraHtml: `
        <div class="utilization-bar-wrap">
          <div class="utilization-bar-track">
            <div class="utilization-bar-fill ${utilizationColor}" style="width:${data.utilizationRate}%"></div>
          </div>
          <div class="utilization-label">${data.used || (data.active + data.onTrip)} of ${data.total} vehicles in use</div>
        </div>`,
    },
  ];

  $('fleetKpiGrid').innerHTML = cards.map((c, i) => `
    <div class="kpi-card" style="animation-delay:${i * 0.06}s">
      <div class="kpi-top">
        <span class="kpi-label">${c.label}</span>
        <div class="kpi-icon ${c.icon}">${c.iconSvg}</div>
      </div>
      <div class="kpi-value" id="fleetKpi${i}">—</div>
      ${c.extraHtml || `<div class="kpi-sub">${c.sub}</div>`}
    </div>
  `).join('');

  // Animate numbers
  cards.forEach((c, i) => {
    animateCount($(`fleetKpi${i}`), c.value, '', c.suffix || '');
  });
}

// ── Trip KPI cards ────────────────────────────────────────────
function renderTripKpis(data) {
  const cards = [
    {
      icon: 'green',
      iconSvg: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="20 6 9 17 4 12"/></svg>`,
      label: 'Completed Trips',
      value: data.completed,
      sub: 'Successfully delivered',
    },
    {
      icon: 'purple',
      iconSvg: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 11l19-9-9 19-2-8-8-2z"/></svg>`,
      label: 'Dispatched',
      value: data.dispatched,
      sub: 'Currently in transit',
    },
    {
      icon: 'slate',
      iconSvg: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z"/><polyline points="14 2 14 8 20 8"/></svg>`,
      label: 'Draft',
      value: data.pending,
      sub: 'Awaiting dispatch',
    },
    {
      icon: 'red',
      iconSvg: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><line x1="15" y1="9" x2="9" y2="15"/><line x1="9" y1="9" x2="15" y2="15"/></svg>`,
      label: 'Cancelled',
      value: data.cancelled,
      sub: 'Trips cancelled',
    },
  ];

  $('tripKpiGrid').innerHTML = cards.map((c, i) => `
    <div class="kpi-card" style="animation-delay:${(i + 5) * 0.06}s">
      <div class="kpi-top">
        <span class="kpi-label">${c.label}</span>
        <div class="kpi-icon ${c.icon}">${c.iconSvg}</div>
      </div>
      <div class="kpi-value" id="tripKpi${i}">—</div>
      <div class="kpi-sub">${c.sub}</div>
    </div>
  `).join('');

  cards.forEach((c, i) => animateCount($(`tripKpi${i}`), c.value));
}

// ── Finance KPI cards ─────────────────────────────────────────
function renderFinanceKpis(data) {
  const isProfitPos = data.totalProfit >= 0;
  const cards = [
    {
      icon: 'blue',
      iconSvg: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="12" y1="1" x2="12" y2="23"/><path d="M17 5H9.5a3.5 3.5 0 000 7h5a3.5 3.5 0 010 7H6"/></svg>`,
      label: 'Total Revenue',
      value: data.totalRevenue,
      prefix: '₹',
      sub: 'Completed trips',
    },
    {
      icon: 'amber',
      iconSvg: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 22V8a2 2 0 012-2h2V4a1 1 0 011-1h4a1 1 0 011 1v2h2a2 2 0 012 2v14"/></svg>`,
      label: 'Total Fuel Cost',
      value: data.totalFuelCost,
      prefix: '₹',
      sub: 'Operational cost',
    },
    {
      icon: isProfitPos ? 'green' : 'red',
      iconSvg: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="${isProfitPos ? '23 6 13.5 15.5 8.5 10.5 1 18' : '1 6 10.5 15.5 15.5 10.5 23 18'}"/><polyline points="${isProfitPos ? '17 6 23 6 23 12' : '17 18 23 18 23 12'}"/></svg>`,
      label: 'Net Profit',
      value: Math.abs(data.totalProfit),
      prefix: isProfitPos ? '₹' : '−₹',
      sub: isProfitPos ? 'Revenue - Fuel Cost' : 'Loss (fuel > revenue)',
      profitClass: isProfitPos ? 'positive' : 'negative',
    },
  ];

  $('financeKpiGrid').innerHTML = cards.map((c, i) => `
    <div class="kpi-card" style="animation-delay:${(i + 9) * 0.06}s">
      <div class="kpi-top">
        <span class="kpi-label">${c.label}</span>
        <div class="kpi-icon ${c.icon}">${c.iconSvg}</div>
      </div>
      <div class="kpi-value ${c.profitClass || ''}" id="finKpi${i}">—</div>
      <div class="kpi-sub">${c.sub}</div>
    </div>
  `).join('');

  cards.forEach((c, i) => animateCount($(`finKpi${i}`), c.value, c.prefix));
}

// ── Vehicle list (filter-aware) ───────────────────────────────
function renderVehicleList(vehicles) {
  const container = $('vehicleList');
  const badge = $('vehicleCountBadge');
  const title = $('vehicleListTitle');

  // Update badge
  const f = activeFilters;
  const hasFilter = f.type || f.status || f.region;
  title.textContent = hasFilter ? 'Filtered Vehicles' : 'Fleet Vehicles';
  badge.textContent = vehicles.length + ' vehicles';
  badge.className = 'vehicle-count-pill';
  badge.style.cssText = `
    display:inline-flex; align-items:center; padding:3px 10px;
    border-radius:20px; font-size:0.72rem; font-weight:700;
    background:var(--color-primary-light); color:var(--color-primary);
    border:1px solid #BFDBFE;
  `;

  if (!vehicles.length) {
    container.innerHTML = `
      <div class="dash-empty-state">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
          <rect x="1" y="3" width="15" height="13"/><polygon points="16 8 20 8 23 11 23 16 16 16 16 8"/>
          <circle cx="5.5" cy="18.5" r="2.5"/><circle cx="18.5" cy="18.5" r="2.5"/>
        </svg>
        <span>No vehicles match the current filters</span>
      </div>`;
    return;
  }

  const typeIcons = {
    Truck: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="1" y="3" width="15" height="13"/><polygon points="16 8 20 8 23 11 23 16 16 16 16 8"/><circle cx="5.5" cy="18.5" r="2.5"/><circle cx="18.5" cy="18.5" r="2.5"/></svg>`,
    Van: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="1" y="6" width="17" height="11" rx="2"/><path d="M18 6l3 5v3"/><circle cx="5" cy="18" r="1.5"/><circle cx="19" cy="18" r="1.5"/></svg>`,
    Bike: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="5" cy="17" r="3"/><circle cx="19" cy="17" r="3"/><path d="M12 17V7l-7 10h14"/></svg>`,
  };

  const statusBadgeMap = {
    'Active': 'badge-active',
    'On Trip': 'badge-on-trip',
    'In Shop': 'badge-in-shop',
    'Retired': 'badge-retired',
  };

  container.innerHTML = vehicles.slice(0, 20).map((v, i) => `
    <div class="dash-vehicle-row" style="animation-delay:${i * 0.04}s">
      <div class="dvr-icon ${(v.vehicleType || '').toLowerCase()}">
        ${typeIcons[v.vehicleType] || typeIcons['Van']}
      </div>
      <div class="dvr-info">
        <div class="dvr-name">${v.name}</div>
        <div class="dvr-plate">${v.licensePlate} · ${v.region}</div>
      </div>
      <div class="dvr-status">
        <span class="badge ${statusBadgeMap[v.status] || 'badge-retired'}">
          <span class="badge-dot" style="background:currentColor"></span>
          ${v.status}
        </span>
      </div>
    </div>
  `).join('');
}

// ── Recent trips ──────────────────────────────────────────────
function renderRecentTrips(trips) {
  const container = $('recentTripsList');

  if (!trips.length) {
    container.innerHTML = `
      <div class="dash-empty-state">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
          <path d="M3 11l19-9-9 19-2-8-8-2z"/>
        </svg>
        <span>No trips found</span>
      </div>`;
    return;
  }

  const statusDotMap = {
    Completed: 'completed',
    Dispatched: 'dispatched',
    Draft: 'draft',
    Cancelled: 'cancelled',
  };

  const statusBadgeMap = {
    Completed: 'badge-completed',
    Dispatched: 'badge-dispatched',
    Draft: 'badge-draft',
    Cancelled: 'badge-cancelled',
  };

  container.innerHTML = trips.slice(0, 10).map((t, i) => {
    const vehicle = t.vehicle?.name || '—';
    const sched = t.scheduledDate ? new Date(t.scheduledDate).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' }) : '—';
    return `
      <div class="dash-trip-row" style="animation-delay:${i * 0.04}s">
        <div class="dtr-dot ${statusDotMap[t.status] || 'draft'}"></div>
        <div class="dtr-info">
          <div class="dtr-route">${t.origin} → ${t.destination}</div>
          <div class="dtr-meta">${vehicle} · ${sched} · ${(t.distanceKm || 0).toLocaleString('en-IN')} km</div>
        </div>
        <div class="dtr-badge">
          <span class="badge ${statusBadgeMap[t.status] || 'badge-draft'}">${t.status}</span>
        </div>
      </div>`;
  }).join('');
}

// ── Apply filters ─────────────────────────────────────────────
function applyFilters() {
  activeFilters.type = $('filterType').value;
  activeFilters.status = $('filterStatus').value;
  activeFilters.region = $('filterRegion').value;

  // Show/hide clear btn
  const hasFilter = activeFilters.type || activeFilters.status || activeFilters.region;
  $('clearFiltersBtn').style.display = hasFilter ? 'inline-flex' : 'none';

  // Highlight active selects
  [$('filterType'), $('filterStatus'), $('filterRegion')].forEach(sel => {
    sel.classList.toggle('active-filter', !!sel.value);
  });

  // Filter vehicles in memory (fast, no extra API call)
  let filtered = allVehicles;
  if (activeFilters.type) filtered = filtered.filter(v => v.vehicleType === activeFilters.type);
  if (activeFilters.status) filtered = filtered.filter(v => v.status === activeFilters.status);
  if (activeFilters.region) filtered = filtered.filter(v => v.region === activeFilters.region);

  renderVehicleList(filtered);
}

function clearFilters() {
  $('filterType').value = '';
  $('filterStatus').value = '';
  $('filterRegion').value = '';
  applyFilters();
}

// ── Main data load ────────────────────────────────────────────
async function loadDashboard() {
  try {
    // Fetch all data in parallel
    const [vehicleStatsRes, tripStatsRes, vehiclesRes, tripsRes] = await Promise.allSettled([
      vehicleAPI.getStats(),
      tripAPI.getStats(),
      vehicleAPI.getAll(),
      tripAPI.getAll({ limit: 10 }),
    ]);

    // Fleet KPIs
    if (vehicleStatsRes.status === 'fulfilled' && vehicleStatsRes.value.success) {
      renderFleetKpis(vehicleStatsRes.value.data);
    }

    // Trip KPIs
    if (tripStatsRes.status === 'fulfilled' && tripStatsRes.value.success) {
      renderTripKpis(tripStatsRes.value.data);
      renderFinanceKpis(tripStatsRes.value.data);
    }

    // Vehicle list (for filters)
    if (vehiclesRes.status === 'fulfilled' && vehiclesRes.value.success) {
      allVehicles = vehiclesRes.value.data || [];
      renderVehicleList(allVehicles);
    }

    // Recent trips
    if (tripsRes.status === 'fulfilled' && tripsRes.value.success) {
      renderRecentTrips(tripsRes.value.data || []);
    }

    updateTimestamp();
  } catch (err) {
    showToast('Failed to load dashboard data: ' + err.message, 'error');
  }
}

// ── Refresh button ────────────────────────────────────────────
async function refreshDashboard() {
  const btn = $('refreshBtn');
  btn.classList.add('spinning');
  btn.disabled = true;
  await loadDashboard();
  setTimeout(() => {
    btn.classList.remove('spinning');
    btn.disabled = false;
  }, 600);
}

// ── Auto-refresh every 60 seconds ─────────────────────────────
setInterval(loadDashboard, 60_000);

// ── Init ──────────────────────────────────────────────────────
(function init() {
  initUserInfo();
  loadDashboard();
})();
