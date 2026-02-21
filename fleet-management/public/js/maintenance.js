/**
 * maintenance.js — Maintenance & Service Logs Page Logic
 *
 * Key behaviours:
 *  - Creating a log  → backend automatically sets vehicle status to "In Shop"
 *  - Completing a log (isCompleted=true) → backend restores vehicle to "Active"
 *  - Quick-complete button in table row does PUT with { isCompleted: true }
 *  - Client-side filters: search text + completion status (In Progress / Completed)
 *  - Server-side filters: serviceType (enum), vehicleId
 */

'use strict';

// ── Auth guard ────────────────────────────────────────────────────────────────
// Redirects to login if session is missing; returns null on redirect.
// Allowed: Fleet Manager, Safety Officer, Financial Analyst
const _maintUser = requireAuth(['Fleet Manager', 'Safety Officer', 'Financial Analyst']);

// ── State ─────────────────────────────────────────────────────────────────────
let allLogs = [];          // raw data from last server fetch
let filteredLogs = [];     // result after client-side filter
let deleteTargetId = null;
let searchTimer = null;

// ── DOMContentLoaded ──────────────────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', async () => {
    // Abort if not authenticated (requireAuth already redirected)
    if (!_maintUser) return;

    // Sidebar user info
    const initials = _maintUser.name.split(' ').map(w => w[0]).join('').slice(0, 2).toUpperCase();
    document.getElementById('userAvatar').textContent = initials;
    document.getElementById('userName').textContent = _maintUser.name;
    document.getElementById('userRole').textContent = _maintUser.role;

    // Hide sidebar links this role cannot access
    applySidebarRBAC(_maintUser);

    // Show mobile menu button on small screens
    if (window.innerWidth <= 1024) {
        document.getElementById('mobile-menu-btn').style.display = 'flex';
    }

    // Default service date to today
    document.getElementById('l-date').value = todayISO();

    await Promise.all([loadVehicleDropdown(), loadKPIs(), loadLogs()]);
});


// ── Helpers ───────────────────────────────────────────────────────────────────
const $ = id => document.getElementById(id);
const todayISO = () => new Date().toISOString().split('T')[0];

function escHtml(str) {
    return String(str || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

// ── Vehicle dropdown (modal) ──────────────────────────────────────────────────
async function loadVehicleDropdown() {
    try {
        const res = await vehicleAPI.getAll();
        const vehicles = res.data || [];
        const sel = $('l-vehicle');
        sel.innerHTML = '<option value="">— Select Vehicle —</option>' +
            vehicles.map(v =>
                `<option value="${v._id}" data-status="${v.status}">${v.name} (${v.licensePlate})${v.status === 'In Shop' ? ' 🔧' : ''}</option>`
            ).join('');
    } catch (err) {
        showToast('Could not load vehicles: ' + err.message, 'error');
    }
}

// Called when vehicle selection changes — show warning if already In Shop
function onVehicleSelectChange() {
    const sel = $('l-vehicle');
    const opt = sel.options[sel.selectedIndex];
    const status = opt?.dataset?.status;
    const notice = $('inShopNotice');
    if (status === 'In Shop') {
        notice.style.background = '#FFF7ED';
        notice.querySelector('span').innerHTML =
            '⚠ This vehicle is <strong>already In Shop</strong>. Creating a new log will keep it In Shop.';
    } else {
        notice.style.background = '';
        notice.querySelector('span').innerHTML =
            'Creating a new log will automatically set the selected vehicle status to <strong>"In Shop"</strong>.';
    }
}

// ── KPI Cards ─────────────────────────────────────────────────────────────────
async function loadKPIs() {
    try {
        // Fetch all logs once for KPI aggregation (no stats endpoint, compute on frontend)
        const res = await serviceAPI.getAll();
        const logs = res.data || [];
        renderKPIs(logs);
        updateInShopBanner(logs);
    } catch {
        // Fail silently — page still works without KPIs
        document.getElementById('kpiGrid').innerHTML = '';
    }
}

function renderKPIs(logs) {
    const total = logs.length;
    const inProgress = logs.filter(l => !l.isCompleted).length;
    const completed = logs.filter(l => l.isCompleted).length;
    const totalCost = logs.reduce((s, l) => s + (l.cost || 0), 0);

    const cards = [
        {
            icon: 'blue', label: 'Total Logs', value: total,
            iconSvg: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/></svg>`,
            sub: 'All service records',
        },
        {
            icon: 'amber', label: 'In Progress', value: inProgress,
            iconSvg: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14.7 6.3a1 1 0 000 1.4l1.6 1.6a1 1 0 001.4 0l3.77-3.77a6 6 0 01-7.94 7.94l-6.91 6.91a2.12 2.12 0 01-3-3l6.91-6.91a6 6 0 017.94-7.94l-3.76 3.76z"/></svg>`,
            sub: 'Vehicles in shop',
        },
        {
            icon: 'green', label: 'Completed', value: completed,
            iconSvg: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 11.08V12a10 10 0 11-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/></svg>`,
            sub: 'Services done',
        },
        {
            icon: 'red', label: 'Total Cost', value: totalCost, prefix: '₹',
            iconSvg: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="12" y1="1" x2="12" y2="23"/><path d="M17 5H9.5a3.5 3.5 0 000 7h5a3.5 3.5 0 010 7H6"/></svg>`,
            sub: 'Total maintenance spend',
        },
    ];

    document.getElementById('kpiGrid').innerHTML = cards.map((c, i) => `
    <div class="kpi-card" style="animation-delay:${i * 0.06}s">
      <div class="kpi-top">
        <span class="kpi-label">${c.label}</span>
        <div class="kpi-icon ${c.icon}">${c.iconSvg}</div>
      </div>
      <div class="kpi-value">${c.prefix || ''}${Number(c.value || 0).toLocaleString('en-IN')}</div>
      <div class="kpi-sub">${c.sub}</div>
    </div>`).join('');
}

function updateInShopBanner(logs) {
    const inProgress = logs.filter(l => !l.isCompleted);
    const banner = $('inShopBanner');
    if (inProgress.length > 0) {
        banner.classList.remove('hidden');
        const vehicles = [...new Set(inProgress.map(l => l.vehicle?.name).filter(Boolean))];
        $('inShopBannerText').textContent =
            `${inProgress.length} service${inProgress.length > 1 ? 's' : ''} in progress — ` +
            (vehicles.length > 0 ? vehicles.slice(0, 3).join(', ') + (vehicles.length > 3 ? '…' : '') : 'vehicles currently in shop');
    } else {
        banner.classList.add('hidden');
    }
}

// ── Load logs from server ─────────────────────────────────────────────────────
async function loadLogs() {
    showLoading(true);
    $('emptyState').classList.add('hidden');

    const params = {};
    const typeVal = $('typeFilter').value;
    if (typeVal) params.serviceType = typeVal;

    try {
        const res = await serviceAPI.getAll(params);
        allLogs = res.data || [];
        applyClientFilters();
        $('totalLogCount').textContent = allLogs.length;
    } catch (err) {
        showToast('Failed to load service logs: ' + err.message, 'error');
        renderTable([]);
    } finally {
        showLoading(false);
    }
}

// ── Client-side filtering (search text + status toggle) ───────────────────────
function applyClientFilters() {
    const search = $('searchInput').value.trim().toLowerCase();
    const statusVal = $('statusFilter').value; // '' | 'pending' | 'completed'

    let logs = allLogs;

    if (search) {
        logs = logs.filter(l => {
            const vehicleName = (l.vehicle?.name || '').toLowerCase();
            const plate = (l.vehicle?.licensePlate || '').toLowerCase();
            const mechanic = (l.mechanic || '').toLowerCase();
            const centre = (l.serviceCenter || '').toLowerCase();
            const typeStr = (l.serviceType || '').toLowerCase();
            const desc = (l.description || '').toLowerCase();
            return vehicleName.includes(search) || plate.includes(search) ||
                mechanic.includes(search) || centre.includes(search) ||
                typeStr.includes(search) || desc.includes(search);
        });
    }

    if (statusVal === 'pending') {
        logs = logs.filter(l => !l.isCompleted);
    } else if (statusVal === 'completed') {
        logs = logs.filter(l => l.isCompleted);
    }

    filteredLogs = logs;
    renderTable(filteredLogs);
}

// ── Render table ──────────────────────────────────────────────────────────────
function renderTable(logs) {
    const tbody = $('logTableBody');

    if (!logs.length) {
        tbody.innerHTML = '';
        $('emptyState').classList.remove('hidden');
        $('resultCount').textContent = 'No service logs found';
        return;
    }

    $('emptyState').classList.add('hidden');
    $('resultCount').textContent = `Showing ${logs.length} log${logs.length !== 1 ? 's' : ''}`;

    tbody.innerHTML = logs.map((l, idx) => {
        const vehicle = l.vehicle || {};
        const rowCls = l.isCompleted ? 'row-completed' : '';
        const statusBadge = l.isCompleted
            ? `<span class="badge badge-complete-service">✔ Completed</span>`
            : `<span class="badge badge-in-progress">🔧 In Progress</span>`;

        const completionBtn = !l.isCompleted
            ? `<button class="btn-mark-complete" onclick="quickComplete('${l._id}')" title="Mark as completed — restores vehicle to Active">✔ Complete</button>`
            : '';

        const odometer = l.odometerAtService ? formatNumber(l.odometerAtService) + ' km' : '—';
        const mechLine = [escHtml(l.mechanic || ''), escHtml(l.serviceCenter || '')].filter(Boolean).join(' · ') || '—';

        return `
      <tr class="${rowCls}" id="log-row-${l._id}">
        <td style="color:var(--text-muted);font-weight:500">${idx + 1}</td>
        <td>
          <div class="vehicle-cell">
            <span class="v-name">${escHtml(vehicle.name || '—')}</span>
            ${vehicle.licensePlate ? `<span class="v-plate">${escHtml(vehicle.licensePlate)}</span>` : ''}
          </div>
        </td>
        <td><span class="service-type-badge"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="width:11px;height:11px"><path d="M14.7 6.3a1 1 0 000 1.4l1.6 1.6a1 1 0 001.4 0l3.77-3.77a6 6 0 01-7.94 7.94l-6.91 6.91a2.12 2.12 0 01-3-3l6.91-6.91a6 6 0 017.94-7.94l-3.76 3.76z"/></svg>${escHtml(l.serviceType)}</span></td>
        <td style="font-size:0.82rem">${formatDate(l.serviceDate)}</td>
        <td class="cost-cell">${formatCurrency(l.cost)}</td>
        <td style="font-size:0.8rem;color:var(--text-secondary)">${mechLine}</td>
        <td style="font-variant-numeric:tabular-nums;font-size:0.82rem">${odometer}</td>
        <td>${statusBadge}</td>
        <td>
          <div class="log-actions">
            ${completionBtn}
            <button class="btn btn-ghost btn-icon btn-sm" title="Edit" onclick="openEditModal('${l._id}')">
              <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 4H4a2 2 0 00-2 2v14a2 2 0 002 2h14a2 2 0 002-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 013 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
            </button>
            <button class="btn btn-ghost btn-icon btn-sm" title="Delete" style="color:var(--color-danger)" onclick="openDeleteModal('${l._id}', '${escHtml(vehicle.name || 'this log')}')">
              <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14H6L5 6"/><path d="M10 11v6M14 11v6"/><path d="M9 6V4h6v2"/></svg>
            </button>
          </div>
        </td>
      </tr>`;
    }).join('');
}

// ── Quick-complete (table action button) ──────────────────────────────────────
// Sends PUT with isCompleted:true — backend sets vehicle back to Active
async function quickComplete(id) {
    if (!confirm('Mark this service as completed? The vehicle will be restored to Active status.')) return;
    try {
        await serviceAPI.update(id, { isCompleted: true, completedDate: todayISO() });
        showToast('Service completed! Vehicle restored to Active.', 'success');
        await Promise.all([loadKPIs(), loadLogs()]);
    } catch (err) {
        showToast('Failed: ' + err.message, 'error');
    }
}

// ── Open Add Modal ────────────────────────────────────────────────────────────
async function openAddModal() {
    clearForm();
    $('modalTitle').textContent = 'Log New Service';
    $('saveBtnText').textContent = 'Log Service';
    $('logId').value = '';
    $('l-date').value = todayISO();
    // Show in-shop notice (only visible on create)
    $('inShopNotice').classList.remove('editing-mode');
    await loadVehicleDropdown();
    openModal('logModal');
}

// ── Open Edit Modal ───────────────────────────────────────────────────────────
async function openEditModal(id) {
    clearForm();
    $('modalTitle').textContent = 'Edit Service Log';
    $('saveBtnText').textContent = 'Update Log';
    $('logId').value = id;
    // Hide in-shop notice when editing (vehicle already set)
    $('inShopNotice').classList.add('editing-mode');

    await loadVehicleDropdown();

    try {
        const res = await serviceAPI.getAll();
        const log = (res.data || []).find(l => l._id === id);
        if (!log) {
            showToast('Log not found', 'error');
            return;
        }

        $('l-vehicle').value = log.vehicle?._id || log.vehicle || '';
        $('l-type').value = log.serviceType || '';
        $('l-description').value = log.description || '';
        $('l-date').value = log.serviceDate ? log.serviceDate.split('T')[0] : '';
        $('l-cost').value = log.cost ?? '';
        $('l-odometer').value = log.odometerAtService || '';
        $('l-completed-date').value = log.completedDate ? log.completedDate.split('T')[0] : '';
        $('l-mechanic').value = log.mechanic || '';
        $('l-centre').value = log.serviceCenter || '';
        $('l-completed').checked = !!log.isCompleted;
        $('l-notes').value = log.notes || '';

        onCompletedToggle();
        openModal('logModal');
    } catch (err) {
        showToast('Failed to load log: ' + err.message, 'error');
    }
}

// ── Completion toggle handler ─────────────────────────────────────────────────
function onCompletedToggle() {
    const isChecked = $('l-completed').checked;
    const hint = $('completionHint');
    if (isChecked) {
        hint.textContent = '✔ Marked as done — vehicle will be restored to Active on save.';
        hint.classList.add('completed-state');
        // Auto-fill completed date with today if empty
        if (!$('l-completed-date').value) {
            $('l-completed-date').value = todayISO();
        }
    } else {
        hint.innerHTML = 'Toggle ON to mark service as done &amp; restore vehicle to <strong>Active</strong> status.';
        hint.classList.remove('completed-state');
    }
}

// ── Save (create/update) ──────────────────────────────────────────────────────
async function saveLog() {
    if (!validateForm()) return;

    const id = $('logId').value;
    const isCompleted = $('l-completed').checked;

    const payload = {
        vehicle: $('l-vehicle').value,
        serviceType: $('l-type').value,
        description: $('l-description').value.trim(),
        serviceDate: $('l-date').value,
        cost: Number($('l-cost').value),
        odometerAtService: Number($('l-odometer').value) || undefined,
        completedDate: $('l-completed-date').value || undefined,
        mechanic: $('l-mechanic').value.trim(),
        serviceCenter: $('l-centre').value.trim(),
        isCompleted,
        notes: $('l-notes').value.trim(),
    };

    const btn = $('saveBtn');
    btn.disabled = true;
    btn.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="animation:spin 1s linear infinite;width:16px;height:16px"><path d="M21 12a9 9 0 11-6.219-8.56"/></svg> Saving…`;

    try {
        if (id) {
            await serviceAPI.update(id, payload);
            const msg = isCompleted
                ? 'Log updated — vehicle restored to Active! ✔'
                : 'Service log updated.';
            showToast(msg, 'success');
        } else {
            await serviceAPI.create(payload);
            showToast('Service log created. Vehicle set to "In Shop". 🔧', 'success');
        }
        closeModal('logModal');
        await Promise.all([loadKPIs(), loadLogs()]);
    } catch (err) {
        showFormError(err.message);
    } finally {
        btn.disabled = false;
        btn.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M14.7 6.3a1 1 0 000 1.4l1.6 1.6a1 1 0 001.4 0l3.77-3.77a6 6 0 01-7.94 7.94l-6.91 6.91a2.12 2.12 0 01-3-3l6.91-6.91a6 6 0 017.94-7.94l-3.76 3.76z"/></svg><span id="saveBtnText">${id ? 'Update Log' : 'Log Service'}</span>`;
    }
}

// ── Form validation ───────────────────────────────────────────────────────────
function validateForm() {
    let ok = true;

    const required = [
        { id: 'l-vehicle', errId: 'l-vehicle-err', msg: 'Select a vehicle' },
        { id: 'l-type', errId: 'l-type-err', msg: 'Select a service type' },
        { id: 'l-date', errId: 'l-date-err', msg: 'Service date is required' },
    ];

    required.forEach(({ id, errId, msg }) => {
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

    // Cost ≥ 0 required
    const costEl = $('l-cost');
    const costErr = $('l-cost-err');
    const cost = Number(costEl.value);
    if (costEl.value === '' || isNaN(cost) || cost < 0) {
        costEl.classList.add('is-invalid');
        costErr.textContent = 'Enter a valid cost (0 or more)';
        costErr.classList.remove('hidden');
        ok = false;
    } else {
        costEl.classList.remove('is-invalid');
        costErr.classList.add('hidden');
    }

    // Completed date must be ≥ service date if both provided
    const svcDate = $('l-date').value;
    const cmpDate = $('l-completed-date').value;
    if (svcDate && cmpDate && cmpDate < svcDate) {
        $('l-completed-date').classList.add('is-invalid');
        // Show form-level error and return immediately so hideFormError() below
        // doesn't erase the message we just set.
        showFormError('Completed date cannot be before service date.');
        return false;
    } else {
        $('l-completed-date').classList.remove('is-invalid');
    }

    // All checks passed — clear any leftover banner
    if (ok) hideFormError();
    return ok;
}

function showFormError(msg) {
    $('formErrorMsg').textContent = msg;
    $('formError').classList.remove('hidden');
}
function hideFormError() { $('formError').classList.add('hidden'); }

function clearForm() {
    $('logForm').reset();
    document.querySelectorAll('.form-control.is-invalid').forEach(el => el.classList.remove('is-invalid'));
    document.querySelectorAll('.form-error').forEach(el => el.classList.add('hidden'));
    hideFormError();
    $('completionHint').classList.remove('completed-state');
    $('completionHint').innerHTML = 'Toggle ON to mark service as done &amp; restore vehicle to <strong>Active</strong> status.';
}

// ── Delete ────────────────────────────────────────────────────────────────────
function openDeleteModal(id, label) {
    deleteTargetId = id;
    $('deleteMsg').textContent = `Service log for "${label}" will be permanently removed.`;
    openModal('deleteModal');
}

async function confirmDelete() {
    if (!deleteTargetId) return;
    const btn = $('confirmDeleteBtn');
    btn.disabled = true;
    btn.textContent = 'Deleting…';
    try {
        await serviceAPI.delete(deleteTargetId);
        showToast('Service log deleted.', 'success');
        closeModal('deleteModal');
        deleteTargetId = null;
        await Promise.all([loadKPIs(), loadLogs()]);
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
    searchTimer = setTimeout(() => applyClientFilters(), 300);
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

// ── Spin animation (for save button) ─────────────────────────────────────────
const _spinStyle = document.createElement('style');
_spinStyle.textContent = `@keyframes spin { to { transform: rotate(360deg); } }`;
document.head.appendChild(_spinStyle);
