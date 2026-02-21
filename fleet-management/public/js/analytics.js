/**
 * analytics.js — Analytics & Reports Page Logic
 *
 * DATA SOURCES (no extra backend endpoints needed):
 *  - fuelAPI.getAnalytics()   → GET /api/logs/analytics/summary
 *      { totalFuelCost, totalMaintenanceCost, totalOperationalCost,
 *        totalRevenue, netProfit, fuelEfficiency, completedTrips }
 *  - tripAPI.getStats()       → GET /api/trips/stats/pending
 *      { pending, dispatched, completed, cancelled, totalRevenue, totalFuelCost, totalProfit }
 *  - tripAPI.getAll()         → GET /api/trips   (all records for monthly grouping)
 *  - fuelAPI.getAll()         → GET /api/logs/fuel  (all records for monthly grouping)
 *
 * CHARTS (Chart.js v4):
 *  1. roiChart        — Monthly Revenue vs Operational Cost (line)
 *  2. efficiencyChart — Monthly Fuel Efficiency km/L (bar)
 *  3. tripStatusChart — Trip Status Donut (completed/dispatched/draft/cancelled)
 *  4. vehicleTypeChart— Fuel Cost by Vehicle Type (horizontal bar)
 *  5. fuelCostChart   — Monthly Fuel Spend (bar)
 *
 * EXPORTS:
 *  - exportTripsCSV()  — completed trips → browser download
 *  - exportFuelCSV()   — fuel logs → browser download
 *  - exportPDF()       — window.print() (CSS @print hides UI chrome)
 */

'use strict';

// ── Auth guard ────────────────────────────────────────────────────────────────────
// Fleet Manager only — all other roles cannot view analytics
const _analyticsUser = requireAuth(['Fleet Manager']);

// ── Module-level chart instances (for safe destroy on re-draw) ────────────────
let charts = {};

// ── Cached raw data (for CSV export) ─────────────────────────────────────────
let _allTrips = [];
let _allFuel = [];

const $ = id => document.getElementById(id);

// ── DOMContentLoaded ──────────────────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', async () => {
    if (!_analyticsUser) return;

    const initials = _analyticsUser.name.split(' ').map(w => w[0]).join('').slice(0, 2).toUpperCase();
    $('userAvatar').textContent = initials;
    $('userName').textContent = _analyticsUser.name;
    $('userRole').textContent = _analyticsUser.role;

    // Hide sidebar links this role cannot access
    applySidebarRBAC(_analyticsUser);

    if (window.innerWidth <= 1024) $('mobile-menu-btn').style.display = 'flex';

    // Default date range: last 6 months → today
    const today = new Date();
    const sixMonthsAgo = new Date(today);
    sixMonthsAgo.setMonth(today.getMonth() - 6);
    $('fromDate').value = sixMonthsAgo.toISOString().split('T')[0];
    $('toDate').value = today.toISOString().split('T')[0];

    await reloadAll();
});

// ── Master reload — called on date-range change ───────────────────────────────
async function reloadAll() {
    try {
        const [analyticsRes, tripStatsRes, tripsRes, fuelRes] = await Promise.all([
            fuelAPI.getAnalytics(),
            tripAPI.getStats(),
            tripAPI.getAll(),
            fuelAPI.getAll(),
        ]);

        _allTrips = tripsRes.data || [];
        _allFuel = fuelRes.data || [];

        const analytics = analyticsRes.data;
        const tripStats = tripStatsRes.data;

        renderKPIs(analytics, tripStats);
        renderCharts(analytics, tripStats, _allTrips, _allFuel);
        renderTopTripsTable(_allTrips);
    } catch (err) {
        showToast('Failed to load analytics: ' + err.message, 'error');
    }
}

// ── KPI Strip ─────────────────────────────────────────────────────────────────
function renderKPIs(analytics, tripStats) {
    const isProfit = (analytics.netProfit || 0) >= 0;
    const roi = analytics.totalOperationalCost > 0
        ? Math.round((analytics.netProfit / analytics.totalOperationalCost) * 100)
        : 0;

    const cards = [
        {
            icon: 'green',
            label: 'Total Revenue',
            value: '₹' + Number(analytics.totalRevenue || 0).toLocaleString('en-IN'),
            sub: `${tripStats.completed} completed trips`,
            iconSvg: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="23 6 13.5 15.5 8.5 10.5 1 18"/><polyline points="17 6 23 6 23 12"/></svg>`,
        },
        {
            icon: 'red',
            label: 'Total Op. Cost',
            value: '₹' + Number(analytics.totalOperationalCost || 0).toLocaleString('en-IN'),
            sub: 'Fuel + Maintenance',
            iconSvg: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="12" y1="1" x2="12" y2="23"/><path d="M17 5H9.5a3.5 3.5 0 000 7h5a3.5 3.5 0 010 7H6"/></svg>`,
        },
        {
            icon: isProfit ? 'green' : 'red',
            label: 'Net Profit',
            value: (isProfit ? '₹' : '−₹') + Number(Math.abs(analytics.netProfit || 0)).toLocaleString('en-IN'),
            sub: 'Revenue minus Op. Cost',
            iconSvg: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/></svg>`,
            valueClass: isProfit ? 'positive' : 'negative',
        },
        {
            icon: 'indigo',
            label: 'ROI',
            value: roi + '%',
            sub: 'Net Profit / Op. Cost',
            iconSvg: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/></svg>`,
            valueClass: roi >= 0 ? 'positive' : 'negative',
        },
        {
            icon: 'teal',
            label: 'Fuel Efficiency',
            value: (analytics.fuelEfficiency || 0) + ' km/L',
            sub: 'Fleet-wide average',
            iconSvg: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 22V8a2 2 0 012-2h2V4a1 1 0 011-1h4a1 1 0 011 1v2h2a2 2 0 012 2v14"/><path d="M14 22V12H10v10"/></svg>`,
        },
    ];

    $('kpiGrid').innerHTML = cards.map((c, i) => `
    <div class="kpi-card" style="animation-delay:${i * 0.06}s">
      <div class="kpi-top">
        <span class="kpi-label">${c.label}</span>
        <div class="kpi-icon ${c.icon}">${c.iconSvg}</div>
      </div>
      <div class="kpi-value ${c.valueClass || ''}">${c.value}</div>
      <div class="kpi-sub">${c.sub}</div>
    </div>`).join('');
}

// ── Chart rendering ───────────────────────────────────────────────────────────

/** Destroy a chart instance safely before re-creating */
function destroyChart(id) {
    if (charts[id]) { charts[id].destroy(); delete charts[id]; }
}

/**
 * Groups an array of items by YYYY-MM, returns sorted array of { label, ...aggregates }
 * @param {Array}    items
 * @param {Function} dateFn    — item → Date object
 * @param {Function} reducerFn — (acc, item) → acc
 * @param {Object}   initAcc   — initial accumulator for each bucket
 */
function groupByMonth(items, dateFn, reducerFn, initAcc) {
    const map = {};
    items.forEach(item => {
        const d = dateFn(item);
        if (!d || isNaN(d)) return;
        const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
        if (!map[key]) map[key] = { ...initAcc };
        reducerFn(map[key], item);
    });
    return Object.keys(map).sort().map(k => ({ label: formatMonthLabel(k), key: k, ...map[k] }));
}

function formatMonthLabel(yyyyMM) {
    const [y, m] = yyyyMM.split('-');
    return new Date(y, m - 1).toLocaleString('en-IN', { month: 'short', year: '2-digit' });
}

/** Chart.js global defaults — dark-theme aware */
function chartDefaults() {
    const isDark = document.documentElement.classList.contains('dark') ||
        window.matchMedia('(prefers-color-scheme: dark)').matches;
    return {
        gridColor: isDark ? 'rgba(255,255,255,0.07)' : 'rgba(0,0,0,0.06)',
        textColor: isDark ? '#9CA3AF' : '#6B7280',
        tickColor: isDark ? '#9CA3AF' : '#9CA3AF',
    };
}

function renderCharts(analytics, tripStats, allTrips, allFuel) {
    const defaults = chartDefaults();

    // ── 1. Revenue vs Operational Cost (Monthly) — Line chart ────────────────
    destroyChart('roi');
    const completedTrips = allTrips.filter(t => t.status === 'Completed');
    const monthlyRevCost = groupByMonth(
        completedTrips,
        t => new Date(t.completedDate || t.scheduledDate),
        (acc, t) => { acc.revenue += (t.revenue || 0); acc.fuelCost += (t.fuelCost || 0); },
        { revenue: 0, fuelCost: 0 }
    );

    // Also add maintenance cost per month from service logs (not available month-by-month from backend,
    // so we approximate operational cost as fuelCost here; full accuracy requires serviceAPI call)
    const roiLabels = monthlyRevCost.map(m => m.label);
    const roiRevenue = monthlyRevCost.map(m => Math.round(m.revenue));
    const roiCost = monthlyRevCost.map(m => Math.round(m.fuelCost));

    charts['roi'] = new Chart($('roiChart').getContext('2d'), {
        type: 'line',
        data: {
            labels: roiLabels,
            datasets: [
                {
                    label: 'Revenue (₹)',
                    data: roiRevenue,
                    borderColor: '#10B981',
                    backgroundColor: 'rgba(16,185,129,0.08)',
                    borderWidth: 2.5,
                    tension: 0.4,
                    fill: true,
                    pointBackgroundColor: '#10B981',
                    pointRadius: 4,
                    pointHoverRadius: 6,
                },
                {
                    label: 'Fuel Cost (₹)',
                    data: roiCost,
                    borderColor: '#EF4444',
                    backgroundColor: 'rgba(239,68,68,0.07)',
                    borderWidth: 2.5,
                    tension: 0.4,
                    fill: true,
                    pointBackgroundColor: '#EF4444',
                    pointRadius: 4,
                    pointHoverRadius: 6,
                },
            ],
        },
        options: {
            responsive: true, maintainAspectRatio: false,
            plugins: {
                legend: { display: false },
                tooltip: {
                    callbacks: {
                        label: ctx => ` ₹${Number(ctx.parsed.y).toLocaleString('en-IN')}`,
                    },
                },
            },
            scales: {
                x: { grid: { color: defaults.gridColor }, ticks: { color: defaults.tickColor, font: { size: 11 } } },
                y: {
                    grid: { color: defaults.gridColor }, ticks: {
                        color: defaults.tickColor, font: { size: 11 },
                        callback: v => '₹' + Number(v).toLocaleString('en-IN')
                    },
                },
            },
        },
    });

    // ── 2. Fuel Efficiency Trend — Bar chart ──────────────────────────────────
    destroyChart('efficiency');
    const monthlyEff = groupByMonth(
        allFuel.filter(f => f.kmDriven > 0 && f.liters > 0),
        f => new Date(f.fuelDate),
        (acc, f) => { acc.totalKm += f.kmDriven; acc.totalL += f.liters; acc.count++; },
        { totalKm: 0, totalL: 0, count: 0 }
    );
    const effLabels = monthlyEff.map(m => m.label);
    const effData = monthlyEff.map(m => m.totalL > 0 ? Math.round((m.totalKm / m.totalL) * 100) / 100 : 0);

    charts['efficiency'] = new Chart($('efficiencyChart').getContext('2d'), {
        type: 'bar',
        data: {
            labels: effLabels,
            datasets: [{
                label: 'km/L',
                data: effData,
                backgroundColor: effData.map(v =>
                    v >= 10 ? 'rgba(16,185,129,0.75)' : v >= 5 ? 'rgba(245,158,11,0.75)' : 'rgba(239,68,68,0.75)'
                ),
                borderRadius: 5,
                borderSkipped: false,
            }],
        },
        options: {
            responsive: true, maintainAspectRatio: false,
            plugins: {
                legend: { display: false },
                tooltip: { callbacks: { label: ctx => ` ${ctx.parsed.y} km/L` } },
            },
            scales: {
                x: { grid: { display: false }, ticks: { color: defaults.tickColor, font: { size: 11 } } },
                y: {
                    grid: { color: defaults.gridColor }, ticks: {
                        color: defaults.tickColor, font: { size: 11 },
                        callback: v => v + ' km/L'
                    }
                },
            },
        },
    });

    // ── 3. Trip Status Donut ──────────────────────────────────────────────────
    destroyChart('tripStatus');
    const statusData = [
        tripStats.completed || 0,
        tripStats.dispatched || 0,
        tripStats.pending || 0,
        tripStats.cancelled || 0,
    ];
    const statusLabels = ['Completed', 'Dispatched', 'Draft', 'Cancelled'];
    const statusColors = ['#10B981', '#6366F1', '#F59E0B', '#EF4444'];

    charts['tripStatus'] = new Chart($('tripStatusChart').getContext('2d'), {
        type: 'doughnut',
        data: {
            labels: statusLabels,
            datasets: [{
                data: statusData,
                backgroundColor: statusColors,
                borderWidth: 3,
                borderColor: 'var(--bg-card, #1E2530)',
                hoverOffset: 6,
            }],
        },
        options: {
            responsive: true, maintainAspectRatio: false,
            cutout: '65%',
            plugins: {
                legend: { display: false },
                tooltip: { callbacks: { label: ctx => ` ${ctx.label}: ${ctx.parsed}` } },
            },
        },
    });

    // Render custom legend
    $('tripStatusLegend').innerHTML = statusLabels.map((lbl, i) => `
      <div class="donut-legend-item">
        <span class="donut-legend-dot" style="background:${statusColors[i]}"></span>
        <span>${lbl} (${statusData[i]})</span>
      </div>`).join('');

    // ── 4. Fuel Cost by Vehicle Type — Horizontal Bar ─────────────────────────
    destroyChart('vehicleType');
    const typeCosts = {};
    allFuel.forEach(f => {
        const vType = f.vehicle?.vehicleType || 'Unknown';
        typeCosts[vType] = (typeCosts[vType] || 0) + (f.totalCost || 0);
    });
    const typeLabels = Object.keys(typeCosts);
    const typeData = typeLabels.map(k => Math.round(typeCosts[k]));
    const typeColors = ['#6366F1', '#10B981', '#F59E0B', '#EF4444'];

    charts['vehicleType'] = new Chart($('vehicleTypeChart').getContext('2d'), {
        type: 'bar',
        data: {
            labels: typeLabels,
            datasets: [{
                label: 'Fuel Cost (₹)',
                data: typeData,
                backgroundColor: typeColors.slice(0, typeLabels.length),
                borderRadius: 5,
                borderSkipped: false,
            }],
        },
        options: {
            indexAxis: 'y',
            responsive: true, maintainAspectRatio: false,
            plugins: {
                legend: { display: false },
                tooltip: { callbacks: { label: ctx => ` ₹${Number(ctx.parsed.x).toLocaleString('en-IN')}` } },
            },
            scales: {
                x: {
                    grid: { color: defaults.gridColor }, ticks: {
                        color: defaults.tickColor, font: { size: 10 },
                        callback: v => '₹' + Number(v / 1000).toFixed(0) + 'K'
                    }
                },
                y: { grid: { display: false }, ticks: { color: defaults.tickColor, font: { size: 11 } } },
            },
        },
    });

    // ── 5. Monthly Fuel Spend ─────────────────────────────────────────────────
    destroyChart('fuelCost');
    const monthlyFuelCost = groupByMonth(
        allFuel,
        f => new Date(f.fuelDate),
        (acc, f) => { acc.cost += (f.totalCost || 0); },
        { cost: 0 }
    );
    charts['fuelCost'] = new Chart($('fuelCostChart').getContext('2d'), {
        type: 'bar',
        data: {
            labels: monthlyFuelCost.map(m => m.label),
            datasets: [{
                label: 'Fuel Cost (₹)',
                data: monthlyFuelCost.map(m => Math.round(m.cost)),
                backgroundColor: 'rgba(99,102,241,0.7)',
                borderRadius: 5,
                borderSkipped: false,
            }],
        },
        options: {
            responsive: true, maintainAspectRatio: false,
            plugins: {
                legend: { display: false },
                tooltip: { callbacks: { label: ctx => ` ₹${Number(ctx.parsed.y).toLocaleString('en-IN')}` } },
            },
            scales: {
                x: { grid: { display: false }, ticks: { color: defaults.tickColor, font: { size: 11 } } },
                y: {
                    grid: { color: defaults.gridColor }, ticks: {
                        color: defaults.tickColor, font: { size: 10 },
                        callback: v => '₹' + Number(v / 1000).toFixed(0) + 'K'
                    }
                },
            },
        },
    });
}

// ── Top Trips Table ───────────────────────────────────────────────────────────
function renderTopTripsTable(allTrips) {
    const tbody = $('topTripsBody');
    const empty = $('tripTableEmpty');
    const completed = allTrips
        .filter(t => t.status === 'Completed' && t.revenue > 0)
        .sort((a, b) => b.revenue - a.revenue)
        .slice(0, 20);

    if (!completed.length) {
        tbody.innerHTML = '';
        empty.classList.remove('hidden');
        return;
    }
    empty.classList.add('hidden');

    tbody.innerHTML = completed.map((t, idx) => {
        const profit = (t.revenue || 0) - (t.fuelCost || 0);
        const roi = t.fuelCost > 0 ? Math.round((profit / t.fuelCost) * 100) : 0;
        const roiClass = roi >= 150 ? 'high' : roi >= 80 ? 'mid' : 'low';
        const pClass = profit >= 0 ? 'positive' : 'negative';
        return `
      <tr>
        <td style="color:var(--text-muted);font-weight:500">${idx + 1}</td>
        <td style="font-size:0.82rem">
          <div style="font-weight:600">${escHtml(t.origin || '—')}</div>
          <div style="color:var(--text-muted);font-size:0.72rem">→ ${escHtml(t.destination || '—')}</div>
        </td>
        <td style="font-size:0.8rem;font-weight:500">${escHtml(t.vehicle?.name || '—')}</td>
        <td style="font-size:0.8rem">${escHtml(t.driver?.name || '—')}</td>
        <td style="font-variant-numeric:tabular-nums;font-size:0.82rem">${formatNumber(t.distanceKm)} km</td>
        <td style="font-variant-numeric:tabular-nums;font-size:0.82rem;color:var(--color-danger)">₹${Number(t.fuelCost || 0).toLocaleString('en-IN')}</td>
        <td style="font-variant-numeric:tabular-nums;font-weight:700;color:var(--color-success)">₹${Number(t.revenue || 0).toLocaleString('en-IN')}</td>
        <td class="profit-cell ${pClass}">${profit >= 0 ? '₹' : '−₹'}${Number(Math.abs(profit)).toLocaleString('en-IN')}</td>
        <td><span class="roi-badge ${roiClass}">${roi}%</span></td>
      </tr>`;
    }).join('');
}

// ── CSV Export ────────────────────────────────────────────────────────────────
/**
 * Converts an array of objects to a CSV string and triggers a download.
 */
function downloadCSV(rows, filename) {
    if (!rows.length) { showToast('No data to export.', 'warning'); return; }
    const headers = Object.keys(rows[0]);
    const csvContent = [
        headers.join(','),
        ...rows.map(row =>
            headers.map(h => {
                const val = row[h] === null || row[h] === undefined ? '' : String(row[h]);
                // Wrap in quotes if value contains comma, quote, or newline
                return val.includes(',') || val.includes('"') || val.includes('\n')
                    ? `"${val.replace(/"/g, '""')}"`
                    : val;
            }).join(',')
        ),
    ].join('\r\n');

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.style.display = 'none';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    // Release object URL after a short delay to ensure download starts
    setTimeout(() => URL.revokeObjectURL(url), 500);
}

function exportTripsCSV() {
    const rows = _allTrips.map(t => ({
        trip_id: t._id,
        status: t.status,
        origin: t.origin || '',
        destination: t.destination || '',
        cargo: t.cargoDescription || '',
        cargo_weight_kg: t.cargoWeight || 0,
        vehicle: t.vehicle?.name || '',
        vehicle_plate: t.vehicle?.licensePlate || '',
        driver: t.driver?.name || '',
        scheduled_date: t.scheduledDate ? t.scheduledDate.split('T')[0] : '',
        completed_date: t.completedDate ? t.completedDate.split('T')[0] : '',
        distance_km: t.distanceKm || 0,
        fuel_cost_inr: t.fuelCost || 0,
        revenue_inr: t.revenue || 0,
        profit_inr: (t.revenue || 0) - (t.fuelCost || 0),
        notes: t.notes || '',
    }));
    downloadCSV(rows, `fleetcommand_trips_${todayISO()}.csv`);
    showToast(`Exported ${rows.length} trips to CSV.`, 'success');
}

function exportFuelCSV() {
    const rows = _allFuel.map(f => ({
        log_id: f._id,
        fuel_date: f.fuelDate ? f.fuelDate.split('T')[0] : '',
        vehicle: f.vehicle?.name || '',
        vehicle_plate: f.vehicle?.licensePlate || '',
        vehicle_type: f.vehicle?.vehicleType || '',
        driver: f.driver?.name || '',
        liters: f.liters || 0,
        cost_per_liter: f.costPerLiter || 0,
        total_cost_inr: f.totalCost || 0,
        odometer_km: f.odometer || '',
        km_driven: f.kmDriven || 0,
        efficiency_kmpl: f.liters > 0 && f.kmDriven > 0
            ? Math.round((f.kmDriven / f.liters) * 100) / 100 : 0,
        fuel_station: f.fuelStation || '',
        notes: f.notes || '',
    }));
    downloadCSV(rows, `fleetcommand_fuel_${todayISO()}.csv`);
    showToast(`Exported ${rows.length} fuel entries to CSV.`, 'success');
}

// ── PDF / Print Export ────────────────────────────────────────────────────────
/**
 * Uses the browser's native print dialog.
 * The analytics.css @media print rules hide sidebar, topbar actions, toast etc.
 * Users can save as PDF from the print dialog (all modern browsers support this).
 */
function exportPDF() {
    showToast('Opening print dialog… Select "Save as PDF" to export.', 'info', 4000);
    // Small delay so the toast is visible before the dialog blocks the UI
    setTimeout(() => window.print(), 600);
}

// ── Helpers ───────────────────────────────────────────────────────────────────
function escHtml(str) {
    return String(str || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

const todayISO = () => new Date().toISOString().split('T')[0];

function toggleSidebar() { $('sidebar').classList.toggle('mobile-open'); }

function handleLogout() { clearSession(); window.location.href = '/pages/login.html'; }
