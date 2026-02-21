/**
 * trips.js — Trip Dispatcher Page Logic
 * Full lifecycle management: Draft → Dispatched → Completed → Cancelled
 * Live cargo weight validation against vehicle max capacity.
 */

// ── Auth guard (must come before any DOM access) ────────────
// Fleet Manager & Dispatcher only
const _tripsUser = requireAuth(['Fleet Manager', 'Dispatcher']);

// ── State ────────────────────────────────────────────────────
let allTrips = [];
let availableVehicles = [];   // vehicles eligible for new trip
let availableDrivers = [];   // drivers eligible for new trip
let selectedVehicleCap = 0;  // capacity of currently chosen vehicle in modal
let deleteTargetId = null;
let actionTarget = null;  // { id, newStatus }
let currentFilter = '';    // pipeline status filter
let searchTimer = null;

// ── Init ─────────────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', async () => {
    // If requireAuth() redirected (returned null), stop here
    if (!_tripsUser) return;

    // Populate sidebar user info
    const initials = _tripsUser.name.split(' ').map(w => w[0]).join('').slice(0, 2).toUpperCase();
    document.getElementById('userAvatar').textContent = initials;
    document.getElementById('userName').textContent = _tripsUser.name;
    document.getElementById('userRole').textContent = _tripsUser.role;

    // Hide sidebar links this role cannot access
    applySidebarRBAC(_tripsUser);

    if (window.innerWidth <= 1024) {
        document.getElementById('mobile-menu-btn').style.display = 'flex';
    }

    // Set default scheduled date to today in the form
    document.getElementById('t-scheduled').value = new Date().toISOString().split('T')[0];

    await Promise.all([loadKPIs(), loadTrips()]);
});

// ── KPI Cards ────────────────────────────────────────────────
async function loadKPIs() {
    try {
        const res = await tripAPI.getStats();
        const s = res.data;
        renderKPIs(s);
        updatePipelineCounts(s);
    } catch {
        renderKPIs({ pending: '—', dispatched: '—', completed: '—', cancelled: '—' });
    }
}

function renderKPIs(s) {
    document.getElementById('kpiGrid').innerHTML = `
    <div class="kpi-card">
      <div class="kpi-top">
        <div class="kpi-label">Draft / Pending</div>
        <div class="kpi-icon amber">
          <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>
        </div>
      </div>
      <div class="kpi-value" style="color:var(--color-warning)">${s.pending}</div>
      <div class="kpi-sub">awaiting dispatch</div>
    </div>
    <div class="kpi-card">
      <div class="kpi-top">
        <div class="kpi-label">Dispatched</div>
        <div class="kpi-icon blue">
          <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 11l19-9-9 19-2-8-8-2z"/></svg>
        </div>
      </div>
      <div class="kpi-value" style="color:var(--color-primary)">${s.dispatched}</div>
      <div class="kpi-sub">currently en route</div>
    </div>
    <div class="kpi-card">
      <div class="kpi-top">
        <div class="kpi-label">Completed</div>
        <div class="kpi-icon green">
          <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 11.08V12a10 10 0 11-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/></svg>
        </div>
      </div>
      <div class="kpi-value" style="color:var(--color-success)">${s.completed}</div>
      <div class="kpi-sub">successfully delivered</div>
    </div>
    <div class="kpi-card">
      <div class="kpi-top">
        <div class="kpi-label">Cancelled</div>
        <div class="kpi-icon red">
          <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><line x1="15" y1="9" x2="9" y2="15"/><line x1="9" y1="9" x2="15" y2="15"/></svg>
        </div>
      </div>
      <div class="kpi-value" style="color:var(--color-danger)">${s.cancelled}</div>
      <div class="kpi-sub">trips aborted</div>
    </div>
  `;
}

function updatePipelineCounts(s) {
    const total = (s.pending || 0) + (s.dispatched || 0) + (s.completed || 0) + (s.cancelled || 0);
    document.getElementById('pipe-count-all').textContent = total;
    document.getElementById('pipe-count-draft').textContent = s.pending || 0;
    document.getElementById('pipe-count-dispatched').textContent = s.dispatched || 0;
    document.getElementById('pipe-count-completed').textContent = s.completed || 0;
    document.getElementById('pipe-count-cancelled').textContent = s.cancelled || 0;
}

// ── Pipeline Filter ───────────────────────────────────────────
function filterByStatus(status) {
    currentFilter = status;
    document.getElementById('statusFilter').value = status;

    // Update active pipe stage
    document.querySelectorAll('.pipeline-stage').forEach(el => el.classList.remove('active-pipe'));
    const stageMap = { '': 'pipe-all', Draft: 'pipe-draft', Dispatched: 'pipe-dispatched', Completed: 'pipe-completed', Cancelled: 'pipe-cancelled' };
    const el = document.getElementById(stageMap[status]);
    if (el) el.classList.add('active-pipe');

    loadTrips();
}

// ── Load trips ────────────────────────────────────────────────
async function loadTrips() {
    showLoading(true);
    document.getElementById('emptyState').classList.add('hidden');

    const params = {};
    const status = document.getElementById('statusFilter').value;
    const search = document.getElementById('searchInput').value.trim();
    if (status) params.status = status;
    if (search) params.search = search;

    try {
        const res = await tripAPI.getAll(params);
        allTrips = res.data || [];
        renderTable(allTrips);
        document.getElementById('totalTripCount').textContent = allTrips.length;
        document.getElementById('resultCount').textContent = `Showing ${allTrips.length} trip${allTrips.length !== 1 ? 's' : ''}`;
    } catch (err) {
        showToast('Failed to load trips: ' + err.message, 'error');
        renderTable([]);
    } finally {
        showLoading(false);
    }
}

// ── Render Table ─────────────────────────────────────────────
function renderTable(trips) {
    const tbody = document.getElementById('tripTableBody');

    if (!trips.length) {
        tbody.innerHTML = '';
        document.getElementById('emptyState').classList.remove('hidden');
        document.getElementById('resultCount').textContent = 'No trips found';
        return;
    }
    document.getElementById('emptyState').classList.add('hidden');

    tbody.innerHTML = trips.map((t, idx) => {
        const vehicle = t.vehicle || {};
        const driver = t.driver || {};
        const profit = (t.revenue || 0) - (t.fuelCost || 0);
        const profitCls = profit >= 0 ? 'profit-pos' : 'profit-neg';
        const profitSign = profit >= 0 ? '+' : '';
        const rowCls = t.status === 'Cancelled' ? 'row-cancelled' : t.status === 'Completed' ? 'row-completed' : '';

        const lifecycleBtns = buildLifecycleBtns(t);

        return `
      <tr class="${rowCls}" id="trip-row-${t._id}">
        <td style="color:var(--text-muted);font-weight:500">${idx + 1}</td>
        <td>
          <div class="route-cell">
            <div class="route-from">
              <span class="route-dot">●</span>
              <strong>${escHtml(t.origin || '—')}</strong>
            </div>
            <div class="route-divider"></div>
            <div class="route-to">
              <span class="route-dot">●</span>
              <strong>${escHtml(t.destination || '—')}</strong>
            </div>
          </div>
        </td>
        <td>
          <div class="vehicle-cell">
            <span class="v-name">${escHtml(vehicle.name || '—')}</span>
            ${vehicle.licensePlate ? `<span class="v-plate">${escHtml(vehicle.licensePlate)}</span>` : ''}
          </div>
        </td>
        <td style="font-weight:500">${escHtml(driver.name || '—')}</td>
        <td>
          <div class="cargo-cell">
            <span class="cargo-weight">${formatNumber(t.cargoWeight)} kg</span>
            ${t.cargoDescription ? `<span class="cargo-desc">${escHtml(t.cargoDescription)}</span>` : ''}
          </div>
        </td>
        <td style="font-variant-numeric:tabular-nums;font-weight:500">${t.distanceKm ? formatNumber(t.distanceKm) + ' km' : '—'}</td>
        <td style="font-size:0.82rem">${formatDate(t.scheduledDate)}</td>
        <td>
          <div class="revenue-cell">${t.revenue ? formatCurrency(t.revenue) : '—'}</div>
          ${t.revenue && t.fuelCost ? `<div class="profit-sub ${profitCls}">${profitSign}${formatCurrency(profit)}</div>` : ''}
        </td>
        <td><span class="badge ${getBadgeClass(t.status)}">${t.status}</span></td>
        <td>
          <div class="lifecycle-actions">
            ${lifecycleBtns}
            <button class="btn btn-ghost btn-icon btn-sm" title="Edit" onclick="openEditModal('${t._id}')">
              <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 4H4a2 2 0 00-2 2v14a2 2 0 002 2h14a2 2 0 002-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 013 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
            </button>
            <button class="btn btn-ghost btn-icon btn-sm" title="Delete" style="color:var(--color-danger)" onclick="openDeleteModal('${t._id}', '${escHtml(t.origin)} → ${escHtml(t.destination)}')">
              <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14H6L5 6"/><path d="M10 11v6M14 11v6"/><path d="M9 6V4h6v2"/></svg>
            </button>
          </div>
        </td>
      </tr>
    `;
    }).join('');
}

// ── Lifecycle Buttons per status ──────────────────────────────
function buildLifecycleBtns(t) {
    const id = t._id;
    switch (t.status) {
        case 'Draft':
            return `
        <button class="btn-dispatch" onclick="openActionModal('${id}','Dispatched','Dispatch this trip?')">▶ Dispatch</button>
        <button class="btn-cancel-trip" onclick="openActionModal('${id}','Cancelled','Cancel this trip?')">✕</button>
      `;
        case 'Dispatched':
            return `
        <button class="btn-complete" onclick="openActionModal('${id}','Completed','Mark trip as completed?')">✔ Complete</button>
        <button class="btn-cancel-trip" onclick="openActionModal('${id}','Cancelled','Cancel this trip?')">✕</button>
      `;
        case 'Completed':
            return `<span style="font-size:0.72rem;color:var(--color-success);font-weight:600">✔ Done</span>`;
        case 'Cancelled':
            return `<span style="font-size:0.72rem;color:var(--color-danger);font-weight:600">✕ Cancelled</span>`;
        default:
            return '';
    }
}

// ── Badge class ───────────────────────────────────────────────
// Maps trip status → correct global.css badge class
function getBadgeClass(status) {
    const map = {
        Draft: 'badge-draft',
        Dispatched: 'badge-dispatched',
        Completed: 'badge-completed',
        Cancelled: 'badge-cancelled',
    };
    return map[status] || 'badge-draft';
}

// ── Open Add Modal ────────────────────────────────────────────
async function openAddModal() {
    clearForm();
    document.getElementById('modalTitle').textContent = 'New Trip';
    document.getElementById('saveBtnText').textContent = 'Dispatch Trip';
    document.getElementById('tripId').value = '';
    document.getElementById('t-scheduled').value = new Date().toISOString().split('T')[0];
    await loadDropdowns();
    openModal('tripModal');
}

// ── Open Edit Modal ───────────────────────────────────────────
async function openEditModal(id) {
    clearForm();
    document.getElementById('modalTitle').textContent = 'Edit Trip';
    document.getElementById('saveBtnText').textContent = 'Update Trip';
    document.getElementById('tripId').value = id;

    await loadDropdowns(false);

    try {
        const res = await tripAPI.getOne(id);
        const t = res.data;

        document.getElementById('t-origin').value = t.origin || '';
        document.getElementById('t-destination').value = t.destination || '';
        document.getElementById('t-cargo-wt').value = t.cargoWeight || '';
        document.getElementById('t-cargo-desc').value = t.cargoDescription || '';
        document.getElementById('t-scheduled').value = t.scheduledDate ? t.scheduledDate.split('T')[0] : '';
        document.getElementById('t-status').value = t.status || 'Draft';
        document.getElementById('t-distance').value = t.distanceKm || '';
        document.getElementById('t-fuel-cost').value = t.fuelCost || '';
        document.getElementById('t-revenue').value = t.revenue || '';
        document.getElementById('t-notes').value = t.notes || '';

        if (t.vehicle?._id) document.getElementById('t-vehicle').value = t.vehicle._id;
        if (t.driver?._id) document.getElementById('t-driver').value = t.driver._id;

        onVehicleChange();
        openModal('tripModal');
    } catch (err) {
        showToast('Failed to load trip: ' + err.message, 'error');
    }
}

// ── Load Vehicle + Driver Dropdowns ──────────────────────────
async function loadDropdowns(onlyAvailable = true) {
    try {
        const [vRes, dRes] = await Promise.all([
            onlyAvailable ? vehicleAPI.getAll({ status: 'Active' }) : vehicleAPI.getAll(),
            onlyAvailable ? driverAPI.getAvailable() : driverAPI.getAll(),
        ]);

        availableVehicles = vRes.data || [];
        availableDrivers = dRes.data || [];

        const vSel = document.getElementById('t-vehicle');
        vSel.innerHTML = '<option value="">— Select Vehicle —</option>' +
            availableVehicles.map(v =>
                `<option value="${v._id}" data-cap="${v.maxCapacityKg}">${v.name} (${v.vehicleType} · ${formatNumber(v.maxCapacityKg)} kg)</option>`
            ).join('');

        const dSel = document.getElementById('t-driver');
        dSel.innerHTML = '<option value="">— Select Driver —</option>' +
            availableDrivers.map(d =>
                `<option value="${d._id}">${d.name} — ${d.licenseNo}${isExpiringSoon(d.licenseExpiry) ? ' ⚠ Expiring Soon' : ''}</option>`
            ).join('');

    } catch (err) {
        showToast('Could not load vehicles/drivers: ' + err.message, 'error');
    }
}

// ── On Vehicle Change — show capacity ────────────────────────
function onVehicleChange() {
    const sel = document.getElementById('t-vehicle');
    const opt = sel.options[sel.selectedIndex];
    const cap = parseFloat(opt?.dataset?.cap) || 0;
    selectedVehicleCap = cap;

    const indicator = document.getElementById('capacityIndicator');
    if (cap > 0) {
        document.getElementById('capValue').textContent = formatNumber(cap) + ' kg';
        indicator.classList.remove('hidden');
        onCargoWeightInput(); // refresh bar
    } else {
        indicator.classList.add('hidden');
        document.getElementById('cargoCheckBar').classList.add('hidden');
    }
}

// ── Live Cargo Weight Validation Bar ─────────────────────────
function onCargoWeightInput() {
    const weight = parseFloat(document.getElementById('t-cargo-wt').value) || 0;
    const cap = selectedVehicleCap;
    const bar = document.getElementById('cargoCheckBar');
    const fill = document.getElementById('cargoBarFill');
    const label = document.getElementById('cargoBarLabel');

    if (!cap || !weight) { bar.classList.add('hidden'); return; }

    bar.classList.remove('hidden');
    const pct = Math.min((weight / cap) * 100, 100);

    fill.style.width = pct + '%';

    if (weight > cap) {
        fill.className = 'cargo-bar-fill over';
        label.className = 'cargo-bar-label over';
        label.textContent = `⚠ Over capacity by ${formatNumber(weight - cap)} kg — trip cannot be created`;
    } else if (pct >= 85) {
        fill.className = 'cargo-bar-fill close';
        label.className = 'cargo-bar-label close';
        label.textContent = `${pct.toFixed(0)}% of capacity — nearly full`;
    } else {
        fill.className = 'cargo-bar-fill';
        label.className = 'cargo-bar-label ok';
        label.textContent = `${pct.toFixed(0)}% of capacity — OK`;
    }
}

// ── Save Trip ─────────────────────────────────────────────────
async function saveTrip() {
    if (!validateForm()) return;

    const id = document.getElementById('tripId').value;
    const payload = {
        origin: document.getElementById('t-origin').value.trim(),
        destination: document.getElementById('t-destination').value.trim(),
        vehicle: document.getElementById('t-vehicle').value,
        driver: document.getElementById('t-driver').value,
        cargoWeight: Number(document.getElementById('t-cargo-wt').value),
        cargoDescription: document.getElementById('t-cargo-desc').value.trim(),
        scheduledDate: document.getElementById('t-scheduled').value,
        status: document.getElementById('t-status').value,
        distanceKm: Number(document.getElementById('t-distance').value) || undefined,
        fuelCost: Number(document.getElementById('t-fuel-cost').value) || undefined,
        revenue: Number(document.getElementById('t-revenue').value) || undefined,
        notes: document.getElementById('t-notes').value.trim(),
    };

    const btn = document.getElementById('saveBtn');
    btn.disabled = true;
    btn.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="animation:spin 1s linear infinite;width:16px;height:16px"><path d="M21 12a9 9 0 11-6.219-8.56"/></svg> Saving…`;

    try {
        if (id) {
            await tripAPI.update(id, payload);
            showToast('Trip updated!', 'success');
        } else {
            await tripAPI.create(payload);
            showToast('Trip dispatched successfully!', 'success');
        }
        closeModal('tripModal');
        await Promise.all([loadKPIs(), loadTrips()]);
    } catch (err) {
        showFormError(err.message);
    } finally {
        btn.disabled = false;
        btn.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M3 11l19-9-9 19-2-8-8-2z"/></svg><span id="saveBtnText">${id ? 'Update Trip' : 'Dispatch Trip'}</span>`;
    }
}

// ── Lifecycle Action Modal ────────────────────────────────────
function openActionModal(tripId, newStatus, msg) {
    actionTarget = { id: tripId, newStatus };

    const iconMap = {
        Dispatched: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 11l19-9-9 19-2-8-8-2z"/></svg>`,
        Completed: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 11.08V12a10 10 0 11-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/></svg>`,
        Cancelled: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><line x1="15" y1="9" x2="9" y2="15"/><line x1="9" y1="9" x2="15" y2="15"/></svg>`,
    };
    const clsMap = { Dispatched: 'dispatching', Completed: 'completing', Cancelled: 'cancelling' };
    const labelMap = { Dispatched: 'Dispatch', Completed: 'Complete', Cancelled: 'Cancel Trip' };

    document.getElementById('actionIcon').innerHTML = iconMap[newStatus] || '';
    document.getElementById('actionTitle').textContent = `${newStatus === 'Cancelled' ? 'Cancel' : 'Mark as ' + newStatus}`;
    document.getElementById('actionMsg').textContent = msg;

    const btn = document.getElementById('confirmActionBtn');
    btn.className = `btn ${clsMap[newStatus]}`;
    btn.textContent = labelMap[newStatus];

    openModal('actionModal');
}

async function confirmLifecycleAction() {
    if (!actionTarget) return;
    const btn = document.getElementById('confirmActionBtn');
    btn.disabled = true;
    btn.textContent = 'Updating…';
    try {
        await tripAPI.updateStatus(actionTarget.id, actionTarget.newStatus);
        showToast(`Trip ${actionTarget.newStatus.toLowerCase()} successfully`, 'success');
        closeModal('actionModal');
        actionTarget = null;
        await Promise.all([loadKPIs(), loadTrips()]);
    } catch (err) {
        showToast('Failed: ' + err.message, 'error');
    } finally {
        btn.disabled = false;
    }
}

// ── Delete ────────────────────────────────────────────────────
function openDeleteModal(id, label) {
    deleteTargetId = id;
    document.getElementById('deleteMsg').textContent = `"${label}" will be permanently removed.`;
    openModal('deleteModal');
}

async function confirmDelete() {
    if (!deleteTargetId) return;
    const btn = document.getElementById('confirmDeleteBtn');
    btn.disabled = true;
    btn.textContent = 'Deleting…';
    try {
        await tripAPI.delete(deleteTargetId);
        showToast('Trip deleted', 'success');
        closeModal('deleteModal');
        deleteTargetId = null;
        await Promise.all([loadKPIs(), loadTrips()]);
    } catch (err) {
        showToast('Failed: ' + err.message, 'error');
    } finally {
        btn.disabled = false;
        btn.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14H6L5 6"/></svg> Delete`;
    }
}

// ── Form Validation ───────────────────────────────────────────
function validateForm() {
    let ok = true;
    const required = [
        { id: 't-origin', errId: 't-origin-err', msg: 'Origin is required' },
        { id: 't-destination', errId: 't-destination-err', msg: 'Destination is required' },
        { id: 't-vehicle', errId: 't-vehicle-err', msg: 'Select a vehicle' },
        { id: 't-driver', errId: 't-driver-err', msg: 'Select a driver' },
        { id: 't-scheduled', errId: 't-scheduled-err', msg: 'Schedule date required' },
    ];

    required.forEach(({ id, errId, msg }) => {
        const el = document.getElementById(id);
        const err = document.getElementById(errId);
        if (!el.value.trim()) {
            el.classList.add('is-invalid');
            if (err) { err.textContent = msg; err.classList.remove('hidden'); }
            ok = false;
        } else {
            el.classList.remove('is-invalid');
            if (err) err.classList.add('hidden');
        }
    });

    // Cargo weight required + over-capacity check
    const cargoEl = document.getElementById('t-cargo-wt');
    const cargoErr = document.getElementById('t-cargo-wt-err');
    const weight = Number(cargoEl.value);

    if (!weight || weight <= 0) {
        cargoEl.classList.add('is-invalid');
        cargoErr.textContent = 'Enter a valid cargo weight';
        cargoErr.classList.remove('hidden');
        ok = false;
    } else if (selectedVehicleCap > 0 && weight > selectedVehicleCap) {
        cargoEl.classList.add('is-invalid');
        cargoErr.textContent = `Exceeds vehicle capacity (${formatNumber(selectedVehicleCap)} kg)`;
        cargoErr.classList.remove('hidden');
        ok = false;
    } else {
        cargoEl.classList.remove('is-invalid');
        cargoErr.classList.add('hidden');
    }

    hideFormError();
    return ok;
}

function showFormError(msg) {
    const banner = document.getElementById('formError');
    document.getElementById('formErrorMsg').textContent = msg;
    banner.classList.remove('hidden');
}
function hideFormError() { document.getElementById('formError').classList.add('hidden'); }

function clearForm() {
    document.getElementById('tripForm').reset();
    document.querySelectorAll('.form-control.is-invalid').forEach(el => el.classList.remove('is-invalid'));
    document.querySelectorAll('.form-error').forEach(el => el.classList.add('hidden'));
    document.getElementById('capacityIndicator').classList.add('hidden');
    document.getElementById('cargoCheckBar').classList.add('hidden');
    hideFormError();
    selectedVehicleCap = 0;
}

// ── Search debounce ───────────────────────────────────────────
function handleSearch() {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => loadTrips(), 350);
}

// ── Loading bar ───────────────────────────────────────────────
function showLoading(show) {
    document.getElementById('loadingBar').classList.toggle('hidden', !show);
}

// ── Sidebar mobile ────────────────────────────────────────────
function toggleSidebar() {
    document.getElementById('sidebar').classList.toggle('mobile-open');
}

// ── Logout ────────────────────────────────────────────────────
function handleLogout() {
    clearSession();
    window.location.href = '/pages/login.html';
}

// ── HTML escape ───────────────────────────────────────────────
function escHtml(str) {
    return String(str || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

// ── Spin animation ────────────────────────────────────────────
const _s = document.createElement('style');
_s.textContent = `@keyframes spin { to { transform: rotate(360deg); } }`;
document.head.appendChild(_s);
