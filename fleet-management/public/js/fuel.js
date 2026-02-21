/**
 * fuel.js — Fuel & Expense Logging Page Logic
 *
 * Key features:
 *  - Analytics KPI strip from GET /api/logs/analytics/summary:
 *    Total Fuel Cost, Total Maintenance Cost, Total Operational Cost (fuel+maintenance),
 *    Net Profit, Fleet Fuel Efficiency
 *  - Auto-calculates totalCost = litres × costPerLiter as user types
 *  - Manual override of totalCost allowed (field turns amber)
 *  - Live fuel efficiency preview = kmDriven / litres inside modal
 *  - Server-side filters: vehicle, startDate, endDate
 *  - Client-side search: vehicle name, plate, driver name, station
 *  - Table footer shows sum of totalCost for filtered rows
 */

'use strict';

// ── Auth guard ────────────────────────────────────────────────────────────────
// Allowed: Fleet Manager, Financial Analyst
const _fuelUser = requireAuth(['Fleet Manager', 'Financial Analyst']);

// ── State ─────────────────────────────────────────────────────────────────────
let allLogs = [];          // raw data from last server fetch
let filteredLogs = [];     // after client-side search
let deleteTargetId = null;
let searchTimer = null;
// Track whether the user has manually overridden total-cost
let totalCostManualOverride = false;

// ── DOM helper ────────────────────────────────────────────────────────────────
const $ = id => document.getElementById(id);

// ── DOMContentLoaded ──────────────────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', async () => {
    if (!_fuelUser) return;  // redirected, stop

    // Sidebar user info
    const initials = _fuelUser.name.split(' ').map(w => w[0]).join('').slice(0, 2).toUpperCase();
    $('userAvatar').textContent = initials;
    $('userName').textContent = _fuelUser.name;
    $('userRole').textContent = _fuelUser.role;

    // Hide sidebar links this role cannot access
    applySidebarRBAC(_fuelUser);

    if (window.innerWidth <= 1024) {
        $('mobile-menu-btn').style.display = 'flex';
    }

    // Default fuel date to today
    $('f-date').value = todayISO();

    // Load dropdowns + data in parallel
    await Promise.all([loadVehicleFilterDropdown(), loadModalDropdowns(), loadAnalyticsKpis(), loadLogs()]);
});

// ── Helpers ───────────────────────────────────────────────────────────────────
const todayISO = () => new Date().toISOString().split('T')[0];

function escHtml(str) {
    return String(str || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

// ── Analytics KPI Strip (Operational Cost Calculation) ────────────────────────
/**
 * Fetches GET /api/logs/analytics/summary which returns:
 *   totalFuelCost, totalMaintenanceCost, totalOperationalCost,
 *   totalRevenue, netProfit, fuelEfficiency, completedTrips
 *
 * "Total Operational Cost" = totalFuelCost + totalMaintenanceCost
 * This is the primary "Automated Total Operational Cost calculation" feature.
 */
async function loadAnalyticsKpis() {
    try {
        const res = await fuelAPI.getAnalytics();
        const d = res.data;
        renderKPIs(d);
    } catch {
        // Fail gracefully without crashing the page
        $('kpiGrid').innerHTML = '<div style="padding:16px;color:var(--text-muted);font-size:0.85rem">Analytics unavailable</div>';
    }
}

function renderKPIs(d) {
    const isProfit = (d.netProfit || 0) >= 0;

    const cards = [
        {
            icon: 'red',
            iconSvg: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 22V8a2 2 0 012-2h2V4a1 1 0 011-1h4a1 1 0 011 1v2h2a2 2 0 012 2v14"/><path d="M14 22V12H10v10"/></svg>`,
            label: 'Total Fuel Cost',
            value: '₹' + Number(d.totalFuelCost || 0).toLocaleString('en-IN'),
            sub: 'All fuel entries',
        },
        {
            icon: 'amber',
            iconSvg: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14.7 6.3a1 1 0 000 1.4l1.6 1.6a1 1 0 001.4 0l3.77-3.77a6 6 0 01-7.94 7.94l-6.91 6.91a2.12 2.12 0 01-3-3l6.91-6.91a6 6 0 017.94-7.94l-3.76 3.76z"/></svg>`,
            label: 'Maintenance Cost',
            value: '₹' + Number(d.totalMaintenanceCost || 0).toLocaleString('en-IN'),
            sub: 'Service & repairs',
        },
        {
            icon: 'blue',
            iconSvg: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="12" y1="1" x2="12" y2="23"/><path d="M17 5H9.5a3.5 3.5 0 000 7h5a3.5 3.5 0 010 7H6"/></svg>`,
            label: 'Total Operational Cost',
            value: '₹' + Number(d.totalOperationalCost || 0).toLocaleString('en-IN'),
            sub: 'Fuel + Maintenance',
            highlight: true,   // main required KPI — made bold
        },
        {
            icon: isProfit ? 'green' : 'red',
            iconSvg: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="${isProfit ? '23 6 13.5 15.5 8.5 10.5 1 18' : '1 6 10.5 15.5 15.5 10.5 23 18'}"/><polyline points="${isProfit ? '17 6 23 6 23 12' : '17 18 23 18 23 12'}"/></svg>`,
            label: 'Net Profit',
            value: (isProfit ? '₹' : '−₹') + Number(Math.abs(d.netProfit || 0)).toLocaleString('en-IN'),
            sub: 'Revenue − Operational Cost',
            profitClass: isProfit ? 'positive' : 'negative',
        },
        {
            icon: 'teal',
            iconSvg: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>`,
            label: 'Fuel Efficiency',
            value: (d.fuelEfficiency || 0) + ' km/L',
            sub: 'Fleet-wide average',
        },
    ];

    $('kpiGrid').innerHTML = cards.map((c, i) => `
    <div class="kpi-card${c.highlight ? ' kpi-highlight' : ''}" style="animation-delay:${i * 0.06}s">
      <div class="kpi-top">
        <span class="kpi-label">${c.label}</span>
        <div class="kpi-icon ${c.icon}">${c.iconSvg}</div>
      </div>
      <div class="kpi-value ${c.profitClass || ''}">${c.value}</div>
      <div class="kpi-sub">${c.sub}</div>
    </div>`).join('');
}

// ── Vehicle dropdown for filter bar ──────────────────────────────────────────
async function loadVehicleFilterDropdown() {
    try {
        const res = await vehicleAPI.getAll();
        const vehicles = res.data || [];
        const sel = $('vehicleFilter');
        sel.innerHTML = '<option value="">All Vehicles</option>' +
            vehicles.map(v =>
                `<option value="${v._id}">${escHtml(v.name)} (${escHtml(v.licensePlate)})</option>`
            ).join('');
    } catch { /* filter still works without dropdown */ }
}

// ── Modal dropdowns (Vehicle + Driver) ────────────────────────────────────────
async function loadModalDropdowns() {
    try {
        const [vRes, dRes] = await Promise.all([vehicleAPI.getAll(), driverAPI.getAll()]);
        const vehicles = vRes.data || [];
        const drivers = dRes.data || [];

        $('f-vehicle').innerHTML = '<option value="">— Select Vehicle —</option>' +
            vehicles.map(v =>
                `<option value="${v._id}">${escHtml(v.name)} (${escHtml(v.licensePlate)})</option>`
            ).join('');

        $('f-driver').innerHTML = '<option value="">— Select Driver (optional) —</option>' +
            drivers.map(d =>
                `<option value="${d._id}">${escHtml(d.name)} — ${escHtml(d.licenseNo)}</option>`
            ).join('');
    } catch (err) {
        showToast('Could not load dropdowns: ' + err.message, 'error');
    }
}

// ── Load fuel logs from server ────────────────────────────────────────────────
async function loadLogs() {
    showLoading(true);
    $('emptyState').classList.add('hidden');

    const params = {};
    const vehicle = $('vehicleFilter').value;
    const from = $('fromDate').value;
    const to = $('toDate').value;
    if (vehicle) params.vehicle = vehicle;
    if (from) params.startDate = from;
    if (to) params.endDate = to;

    try {
        const res = await fuelAPI.getAll(params);
        allLogs = res.data || [];
        applySearch();
        $('totalLogCount').textContent = allLogs.length;
    } catch (err) {
        showToast('Failed to load fuel logs: ' + err.message, 'error');
        renderTable([]);
    } finally {
        showLoading(false);
    }
}

// ── Client-side search ────────────────────────────────────────────────────────
function applySearch() {
    const q = $('searchInput').value.trim().toLowerCase();
    filteredLogs = q
        ? allLogs.filter(l => {
            const vName = (l.vehicle?.name || '').toLowerCase();
            const vPlate = (l.vehicle?.licensePlate || '').toLowerCase();
            const dName = (l.driver?.name || '').toLowerCase();
            const station = (l.fuelStation || '').toLowerCase();
            return vName.includes(q) || vPlate.includes(q) || dName.includes(q) || station.includes(q);
        })
        : [...allLogs];
    renderTable(filteredLogs);
}

// ── Render fuel log table ─────────────────────────────────────────────────────
function renderTable(logs) {
    const tbody = $('fuelTableBody');

    if (!logs.length) {
        tbody.innerHTML = '';
        $('emptyState').classList.remove('hidden');
        $('resultCount').textContent = 'No fuel logs found';
        $('tableSummary').textContent = '';
        return;
    }

    $('emptyState').classList.add('hidden');
    $('resultCount').textContent = `Showing ${logs.length} entr${logs.length !== 1 ? 'ies' : 'y'}`;

    // Footer sum
    const sumCost = logs.reduce((s, l) => s + (l.totalCost || 0), 0);
    $('tableSummary').textContent = `Total: ₹${Number(sumCost).toLocaleString('en-IN')}`;

    tbody.innerHTML = logs.map((l, idx) => {
        const vehicle = l.vehicle || {};
        const driver = l.driver || {};
        const eff = l.fuelEfficiency || (l.liters > 0 && l.kmDriven > 0 ? Math.round((l.kmDriven / l.liters) * 100) / 100 : 0);
        const effClass = eff >= 10 ? 'good' : eff >= 5 ? 'mid' : eff > 0 ? 'low' : '';
        const effHtml = eff > 0
            ? `<span class="efficiency-badge ${effClass}">${eff} km/L</span>`
            : '<span style="color:var(--text-muted)">—</span>';

        return `
      <tr id="fuel-row-${l._id}">
        <td style="color:var(--text-muted);font-weight:500">${idx + 1}</td>
        <td>
          <div class="vehicle-cell">
            <span class="v-name">${escHtml(vehicle.name || '—')}</span>
            ${vehicle.licensePlate ? `<span class="v-plate">${escHtml(vehicle.licensePlate)}</span>` : ''}
          </div>
        </td>
        <td style="font-weight:500;font-size:0.82rem">${escHtml(driver.name || '—')}</td>
        <td style="font-size:0.82rem">${formatDate(l.fuelDate)}</td>
        <td style="font-variant-numeric:tabular-nums;font-weight:600">${Number(l.liters || 0).toLocaleString('en-IN', { minimumFractionDigits: 1, maximumFractionDigits: 2 })} L</td>
        <td style="font-variant-numeric:tabular-nums">₹${Number(l.costPerLiter || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
        <td class="cost-cell">${formatCurrency(l.totalCost)}</td>
        <td style="font-variant-numeric:tabular-nums;font-size:0.82rem">${l.odometer ? formatNumber(l.odometer) + ' km' : '—'}</td>
        <td style="font-variant-numeric:tabular-nums;font-size:0.82rem">${l.kmDriven ? formatNumber(l.kmDriven) + ' km' : '—'}</td>
        <td>${effHtml}</td>
        <td style="font-size:0.8rem;color:var(--text-secondary)">${escHtml(l.fuelStation || '—')}</td>
        <td>
          <div style="display:flex;align-items:center;gap:4px">
            <button class="btn btn-ghost btn-icon btn-sm" title="Edit" onclick="openEditModal('${l._id}')">
              <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 4H4a2 2 0 00-2 2v14a2 2 0 002 2h14a2 2 0 002-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 013 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
            </button>
            <button class="btn btn-ghost btn-icon btn-sm" title="Delete" style="color:var(--color-danger)" onclick="openDeleteModal('${l._id}', '${escHtml(vehicle.name || 'this entry')}')">
              <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14H6L5 6"/><path d="M10 11v6M14 11v6"/><path d="M9 6V4h6v2"/></svg>
            </button>
          </div>
        </td>
      </tr>`;
    }).join('');
}

// ── Auto total-cost calculation ───────────────────────────────────────────────
/**
 * Called when litres or cost-per-litre changes.
 * Sets totalCost = litres × costPerLiter, unless the user has manually overridden.
 */
function recalcTotal() {
    // If user manually overrode total, don't auto-overwrite
    if (totalCostManualOverride) return;

    const liters = parseFloat($('f-liters').value) || 0;
    const cpl = parseFloat($('f-cpl').value) || 0;
    const total = liters * cpl;

    const field = $('f-total');
    if (liters > 0 && cpl > 0) {
        field.value = Math.round(total * 100) / 100;
        field.classList.remove('manual-override');
    } else {
        field.value = '';
    }

    updateEfficiencyPreview();
}

/**
 * Called when user directly edits the total cost field.
 * Marks it as manually overridden (turns amber) and stops auto-calc from re-running.
 */
function onTotalCostManual() {
    const field = $('f-total');
    if (field.value !== '') {
        totalCostManualOverride = true;
        field.classList.add('manual-override');
    } else {
        totalCostManualOverride = false;
        field.classList.remove('manual-override');
        recalcTotal(); // re-run auto-calc since field was cleared
    }
}

// ── Live efficiency preview ───────────────────────────────────────────────────
function updateEfficiencyPreview() {
    const km = parseFloat($('f-km').value) || 0;
    const liters = parseFloat($('f-liters').value) || 0;
    const preview = $('effPreview');
    if (km > 0 && liters > 0) {
        const eff = Math.round((km / liters) * 100) / 100;
        $('effValue').textContent = eff;
        preview.classList.remove('hidden');
    } else {
        preview.classList.add('hidden');
    }
}

// Also recalculate efficiency when km driven changes
document.addEventListener('DOMContentLoaded', () => {
    const kmField = document.getElementById('f-km');
    if (kmField) kmField.addEventListener('input', updateEfficiencyPreview);
});

// ── Open Add Modal ────────────────────────────────────────────────────────────
function openAddModal() {
    clearForm();
    $('modalTitle').textContent = 'Log Fuel Entry';
    $('saveBtnText').textContent = 'Log Fuel';
    $('fuelId').value = '';
    $('f-date').value = todayISO();
    openModal('fuelModal');
}

// ── Open Edit Modal ───────────────────────────────────────────────────────────
async function openEditModal(id) {
    clearForm();
    $('modalTitle').textContent = 'Edit Fuel Log';
    $('saveBtnText').textContent = 'Update Log';
    $('fuelId').value = id;

    // Find the log from allLogs cache (avoids an extra API call since backend has no /fuel/:id)
    const log = allLogs.find(l => l._id === id);
    if (!log) {
        showToast('Log not found. Try refreshing.', 'error');
        return;
    }

    $('f-vehicle').value = log.vehicle?._id || log.vehicle || '';
    $('f-driver').value = log.driver?._id || log.driver || '';
    $('f-date').value = log.fuelDate ? log.fuelDate.split('T')[0] : '';
    $('f-station').value = log.fuelStation || '';
    $('f-liters').value = log.liters ?? '';
    $('f-cpl').value = log.costPerLiter ?? '';
    $('f-total').value = log.totalCost ?? '';
    $('f-odometer').value = log.odometer || '';
    $('f-km').value = log.kmDriven || '';
    $('f-notes').value = log.notes || '';

    // totalCost came from the stored record; treat as manual override
    // so the auto-calc doesn't reset it when the user edits litres
    totalCostManualOverride = true;
    $('f-total').classList.add('manual-override');

    updateEfficiencyPreview();
    openModal('fuelModal');
}

// ── Save (create / update) ────────────────────────────────────────────────────
async function saveFuelLog() {
    if (!validateForm()) return;

    const id = $('fuelId').value;
    const liters = Number($('f-liters').value);
    const costPerLiter = Number($('f-cpl').value);
    // Use displayed total (may be auto or manual)
    const totalCost = Number($('f-total').value);

    const payload = {
        vehicle: $('f-vehicle').value,
        driver: $('f-driver').value || undefined,
        fuelDate: $('f-date').value,
        fuelStation: $('f-station').value.trim(),
        liters,
        costPerLiter,
        totalCost,
        odometer: Number($('f-odometer').value) || undefined,
        kmDriven: Number($('f-km').value) || 0,
        notes: $('f-notes').value.trim(),
    };

    const btn = $('saveBtn');
    btn.disabled = true;
    btn.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="animation:spin 1s linear infinite;width:16px;height:16px"><path d="M21 12a9 9 0 11-6.219-8.56"/></svg> Saving…`;

    try {
        if (id) {
            await fuelAPI.update(id, payload);
            showToast('Fuel log updated.', 'success');
        } else {
            await fuelAPI.create(payload);
            showToast('Fuel entry logged successfully! 🚛', 'success');
        }
        closeModal('fuelModal');
        await Promise.all([loadAnalyticsKpis(), loadLogs()]);
    } catch (err) {
        showFormError(err.message);
    } finally {
        btn.disabled = false;
        btn.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M3 22V8a2 2 0 012-2h2V4a1 1 0 011-1h4a1 1 0 011 1v2h2a2 2 0 012 2v14"/><path d="M14 22V12H10v10"/></svg><span id="saveBtnText">${id ? 'Update Log' : 'Log Fuel'}</span>`;
    }
}

// ── Form Validation ───────────────────────────────────────────────────────────
function validateForm() {
    let ok = true;

    // Required: vehicle, date
    const requiredFields = [
        { id: 'f-vehicle', errId: 'f-vehicle-err', msg: 'Select a vehicle' },
        { id: 'f-date', errId: 'f-date-err', msg: 'Fuel date is required' },
    ];

    requiredFields.forEach(({ id, errId, msg }) => {
        const el = $(id);
        const err = $(errId);
        if (!el.value.trim()) {
            el.classList.add('is-invalid');
            if (err) { err.textContent = msg; err.classList.remove('hidden'); }
            ok = false;
        } else {
            el.classList.remove('is-invalid');
            if (err) err.classList.add('hidden');
        }
    });

    // Litres > 0
    const litersEl = $('f-liters');
    const litersErr = $('f-liters-err');
    const liters = parseFloat(litersEl.value);
    if (!litersEl.value || isNaN(liters) || liters <= 0) {
        litersEl.classList.add('is-invalid');
        litersErr.textContent = 'Litres must be greater than 0';
        litersErr.classList.remove('hidden');
        ok = false;
    } else {
        litersEl.classList.remove('is-invalid');
        litersErr.classList.add('hidden');
    }

    // Cost per litre > 0
    const cplEl = $('f-cpl');
    const cplErr = $('f-cpl-err');
    const cpl = parseFloat(cplEl.value);
    if (!cplEl.value || isNaN(cpl) || cpl <= 0) {
        cplEl.classList.add('is-invalid');
        cplErr.textContent = 'Cost per litre must be greater than 0';
        cplErr.classList.remove('hidden');
        ok = false;
    } else {
        cplEl.classList.remove('is-invalid');
        cplErr.classList.add('hidden');
    }

    // Total cost ≥ 0 (required — either auto-calculated or manually entered)
    const totalEl = $('f-total');
    const totalErr = $('f-total-err');
    const total = parseFloat(totalEl.value);
    if (totalEl.value === '' || isNaN(total) || total < 0) {
        totalEl.classList.add('is-invalid');
        totalErr.textContent = 'Total cost is required (auto-calculated or enter manually)';
        totalErr.classList.remove('hidden');
        ok = false;
    } else {
        totalEl.classList.remove('is-invalid');
        totalErr.classList.add('hidden');
    }

    if (ok) hideFormError();
    return ok;
}

function showFormError(msg) {
    $('formErrorMsg').textContent = msg;
    $('formError').classList.remove('hidden');
}
function hideFormError() { $('formError').classList.add('hidden'); }

function clearForm() {
    $('fuelForm').reset();
    totalCostManualOverride = false;
    $('f-total').classList.remove('manual-override');
    $('effPreview').classList.add('hidden');
    document.querySelectorAll('.form-control.is-invalid').forEach(el => el.classList.remove('is-invalid'));
    document.querySelectorAll('.form-error').forEach(el => el.classList.add('hidden'));
    hideFormError();
}

// ── Delete ────────────────────────────────────────────────────────────────────
function openDeleteModal(id, label) {
    deleteTargetId = id;
    $('deleteMsg').textContent = `Fuel entry for "${label}" will be permanently removed.`;
    openModal('deleteModal');
}

async function confirmDelete() {
    if (!deleteTargetId) return;
    const btn = $('confirmDeleteBtn');
    btn.disabled = true;
    btn.textContent = 'Deleting…';
    try {
        await fuelAPI.delete(deleteTargetId);
        showToast('Fuel entry deleted.', 'success');
        closeModal('deleteModal');
        deleteTargetId = null;
        await Promise.all([loadAnalyticsKpis(), loadLogs()]);
    } catch (err) {
        showToast('Failed: ' + err.message, 'error');
    } finally {
        btn.disabled = false;
        btn.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14H6L5 6"/></svg> Delete`;
    }
}

// ── Search debounce ───────────────────────────────────────────────────────────
function handleSearch() {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => applySearch(), 300);
}

// ── Loading bar ───────────────────────────────────────────────────────────────
function showLoading(show) {
    $('loadingBar').classList.toggle('hidden', !show);
}

// ── Mobile sidebar ────────────────────────────────────────────────────────────
function toggleSidebar() {
    $('sidebar').classList.toggle('mobile-open');
}

// ── Logout ────────────────────────────────────────────────────────────────────
function handleLogout() {
    clearSession();
    window.location.href = '/pages/login.html';
}

// ── Spin keyframe (for save button spinner) ───────────────────────────────────
const _s = document.createElement('style');
_s.textContent = `@keyframes spin { to { transform: rotate(360deg); } }`;
document.head.appendChild(_s);
