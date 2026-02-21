/**
 * drivers.js — Driver Performance & Safety Page Logic
 *
 * Key features:
 *  - KPI strip: total drivers, on duty, safety alerts (score<60), expiring soon
 *  - Expiry banner: warns when drivers have expired or near-expiry licences
 *  - Assignment blocking: drivers with expired licence OR Suspended status
 *    cannot be assigned trips (per driverAPI.getAvailable which filters them out)
 *    — visually marked with 🚫 blocked chip in table
 *  - Status toggles: cycle On Duty → Off Duty → Suspended with confirm modal
 *  - Safety score bar: green (≥80), amber (60–79), red (<60)
 *  - Completion rate pill: computed from tripCount + completedTrips
 *  - Client-side expiry filter: Expired / Expiring ≤30d / Valid
 *  - Server-side filters: status, expiringSoon, search (via query params)
 */

'use strict';

// ── Auth guard ────────────────────────────────────────────────────────────────
// Allowed: Fleet Manager, Dispatcher, Safety Officer
const _driverUser = requireAuth(['Fleet Manager', 'Dispatcher', 'Safety Officer']);

// ── State ─────────────────────────────────────────────────────────────────────
let allDrivers = [];
let filteredDrivers = [];
let deleteTargetId = null;
let statusTarget = null;   // { id, newStatus, driverName }
let searchTimer = null;

const $ = id => document.getElementById(id);
const todayISO = () => new Date().toISOString().split('T')[0];

// ── DOMContentLoaded ──────────────────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', async () => {
    if (!_driverUser) return;

    const initials = _driverUser.name.split(' ').map(w => w[0]).join('').slice(0, 2).toUpperCase();
    $('userAvatar').textContent = initials;
    $('userName').textContent = _driverUser.name;
    $('userRole').textContent = _driverUser.role;

    // Hide sidebar links this role cannot access
    applySidebarRBAC(_driverUser);

    if (window.innerWidth <= 1024) $('mobile-menu-btn').style.display = 'flex';

    await loadDrivers();
});

// ── Helpers ───────────────────────────────────────────────────────────────────
function escHtml(str) {
    return String(str || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/**
 * Returns expiry meta for a driver.
 * daysLeft < 0  → expired
 * daysLeft 0–30 → expiring soon
 * else          → valid
 */
function getExpiryMeta(driver) {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const expiry = new Date(driver.licenseExpiry);
    expiry.setHours(0, 0, 0, 0);
    const daysLeft = Math.round((expiry - today) / 86400000);
    return { daysLeft, expired: daysLeft < 0, expiringSoon: daysLeft >= 0 && daysLeft <= 30 };
}

/**
 * A driver is blocked from trip assignment if:
 *  1. Their licence is expired (licenseExpiry < today), OR
 *  2. Their status is 'Suspended'
 * This mirrors the backend /drivers/available/list filter logic.
 */
function isBlocked(driver) {
    const { expired } = getExpiryMeta(driver);
    return expired || driver.status === 'Suspended';
}

function safetyClass(score) {
    if (score >= 80) return 'high';
    if (score >= 60) return 'mid';
    return 'low';
}

function completionClass(rate) {
    if (rate >= 90) return 'high';
    if (rate >= 70) return 'mid';
    return 'low';
}

// ── Load drivers from server ──────────────────────────────────────────────────
async function loadDrivers() {
    showLoading(true);
    $('emptyState').classList.add('hidden');

    const params = {};
    const statusVal = $('statusFilter').value;
    const searchVal = $('searchInput').value.trim();
    if (statusVal) params.status = statusVal;
    if (searchVal) params.search = searchVal;

    try {
        const res = await driverAPI.getAll(params);
        allDrivers = res.data || [];
        $('totalDriverCount').textContent = allDrivers.length;
        renderKPIs(allDrivers);
        updateExpiryBanner(allDrivers);
        applyClientFilters();
    } catch (err) {
        showToast('Failed to load drivers: ' + err.message, 'error');
        renderTable([]);
    } finally {
        showLoading(false);
    }
}

// ── KPI cards ─────────────────────────────────────────────────────────────────
function renderKPIs(drivers) {
    const today = new Date();
    const onDuty = drivers.filter(d => d.status === 'On Duty').length;
    const suspended = drivers.filter(d => d.status === 'Suspended').length;
    const expiring = drivers.filter(d => {
        const { daysLeft } = getExpiryMeta(d);
        return daysLeft >= 0 && daysLeft <= 30;
    }).length;
    const expired = drivers.filter(d => getExpiryMeta(d).expired).length;
    const safetyAlert = drivers.filter(d => d.safetyScore < 60).length;

    const avgSafety = drivers.length
        ? Math.round(drivers.reduce((s, d) => s + (d.safetyScore || 0), 0) / drivers.length)
        : 0;

    const cards = [
        {
            icon: 'purple', label: 'Total Drivers', value: drivers.length,
            iconSvg: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 00-3-3.87"/><path d="M16 3.13a4 4 0 010 7.75"/></svg>`,
            sub: `${onDuty} on duty · ${suspended} suspended`,
        },
        {
            icon: 'green', label: 'Avg Safety Score', value: avgSafety + '%',
            iconSvg: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>`,
            sub: `${safetyAlert} driver${safetyAlert !== 1 ? 's' : ''} below 60`,
        },
        {
            icon: 'amber', label: 'Expiring Soon', value: expiring,
            iconSvg: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>`,
            sub: 'Licences expire within 30 days',
        },
        {
            icon: 'red', label: 'Blocked Drivers', value: expired + suspended,
            iconSvg: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><line x1="4.93" y1="4.93" x2="19.07" y2="19.07"/></svg>`,
            sub: `${expired} expired licence · ${suspended} suspended`,
        },
    ];

    $('kpiGrid').innerHTML = cards.map((c, i) => `
    <div class="kpi-card" style="animation-delay:${i * 0.06}s">
      <div class="kpi-top">
        <span class="kpi-label">${c.label}</span>
        <div class="kpi-icon ${c.icon}">${c.iconSvg}</div>
      </div>
      <div class="kpi-value">${typeof c.value === 'number' ? Number(c.value).toLocaleString('en-IN') : c.value}</div>
      <div class="kpi-sub">${c.sub}</div>
    </div>`).join('');
}

// ── Expiry warning banner ──────────────────────────────────────────────────────
function updateExpiryBanner(drivers) {
    const atRisk = drivers.filter(d => {
        const { daysLeft } = getExpiryMeta(d);
        return daysLeft < 0 || (daysLeft >= 0 && daysLeft <= 30);
    });
    const banner = $('expiryBanner');
    if (atRisk.length > 0) {
        banner.classList.remove('hidden');
        const expired = atRisk.filter(d => getExpiryMeta(d).expired).length;
        const expiring = atRisk.filter(d => !getExpiryMeta(d).expired).length;
        const parts = [];
        if (expired > 0) parts.push(`${expired} expired`);
        if (expiring > 0) parts.push(`${expiring} expiring within 30 days`);
        $('expiryBannerText').textContent =
            `⚠ Licence alert — ${parts.join(' · ')}. Affected drivers are blocked from new trip assignments.`;
    } else {
        banner.classList.add('hidden');
    }
}

// ── Client-side expiry filter ─────────────────────────────────────────────────
function applyClientFilters() {
    const expiryVal = $('expiryFilter').value;

    filteredDrivers = allDrivers.filter(d => {
        const { daysLeft, expired, expiringSoon } = getExpiryMeta(d);
        if (expiryVal === 'expired') return expired;
        if (expiryVal === 'expiring') return expiringSoon;
        if (expiryVal === 'valid') return !expired && !expiringSoon;
        return true;
    });

    renderTable(filteredDrivers);
}

// ── Render driver table ───────────────────────────────────────────────────────
function renderTable(drivers) {
    const tbody = $('driverTableBody');

    if (!drivers.length) {
        tbody.innerHTML = '';
        $('emptyState').classList.remove('hidden');
        $('resultCount').textContent = 'No drivers found';
        return;
    }

    $('emptyState').classList.add('hidden');
    $('resultCount').textContent = `Showing ${drivers.length} driver${drivers.length !== 1 ? 's' : ''}`;

    tbody.innerHTML = drivers.map((d, idx) => {
        const { daysLeft, expired, expiringSoon } = getExpiryMeta(d);
        const blocked = isBlocked(d);

        // Expiry badge
        let expiryBadge = '';
        if (expired) {
            expiryBadge = `<span class="badge badge-expired">Expired (${Math.abs(daysLeft)}d ago)</span>`;
        } else if (expiringSoon) {
            expiryBadge = `<span class="badge badge-expiring">Expires in ${daysLeft}d</span>`;
        } else {
            expiryBadge = `<span class="badge badge-active">Valid · ${daysLeft}d left</span>`;
        }

        // Safety score bar
        const sc = d.safetyScore ?? 0;
        const scClass = safetyClass(sc);

        // Completion rate (use virtual from model or compute)
        const cRate = d.tripCount > 0
            ? Math.round((d.completedTrips / d.tripCount) * 100)
            : (d.completionRate || 0);
        const cClass = completionClass(cRate);

        // Status button
        const statusMap = {
            'On Duty': { cls: 'on-duty', label: '● On Duty' },
            'Off Duty': { cls: 'off-duty', label: '○ Off Duty' },
            'Suspended': { cls: 'suspended', label: '⊗ Suspended' },
        };
        const sSt = statusMap[d.status] || statusMap['Off Duty'];
        const nextStatuses = { 'On Duty': 'Off Duty', 'Off Duty': 'On Duty', 'Suspended': 'Off Duty' };
        const nextStatus = nextStatuses[d.status];

        // Avatar colour
        const avatarCls = d.status === 'Suspended' ? 'suspended' : d.status === 'On Duty' ? 'on-duty' : '';
        const initials = d.name.split(' ').map(w => w[0]).join('').slice(0, 2).toUpperCase();

        // Blocked chip
        const blockedChip = blocked
            ? `<div class="blocked-chip">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><circle cx="12" cy="12" r="10"/><line x1="4.93" y1="4.93" x2="19.07" y2="19.07"/></svg>
                Blocked
              </div>`
            : '';

        return `
      <tr id="driver-row-${d._id}">
        <td style="color:var(--text-muted);font-weight:500">${idx + 1}</td>
        <td>
          <div class="driver-cell">
            <div class="driver-avatar ${avatarCls}">${initials}</div>
            <div class="driver-info">
              <div class="driver-name">${escHtml(d.name)}</div>
              <div class="driver-contact">${escHtml(d.phone || '')}${d.phone && d.email ? ' · ' : ''}${escHtml(d.email || '')}</div>
              ${blockedChip}
            </div>
          </div>
        </td>
        <td><span class="licence-no">${escHtml(d.licenseNo)}</span></td>
        <td>
          <div class="expiry-cell">
            <span class="expiry-date-text">${formatDate(d.licenseExpiry)}</span>
            ${expiryBadge}
          </div>
        </td>
        <td>
          <button class="status-btn ${sSt.cls}" title="Click to change status to ${nextStatus}"
            onclick="openStatusModal('${d._id}', '${nextStatus}', '${escHtml(d.name)}')">
            ${sSt.label}
          </button>
        </td>
        <td>
          <div class="safety-score-wrap">
            <div class="safety-score-track">
              <div class="safety-score-fill ${scClass}" style="width:${sc}%"></div>
            </div>
            <span class="safety-score-num ${scClass}">${sc}</span>
          </div>
        </td>
        <td style="font-variant-numeric:tabular-nums;font-size:0.82rem">${(d.tripCount || 0).toLocaleString('en-IN')} trips</td>
        <td>
          <span class="completion-pill ${cClass}">${cRate}%</span>
        </td>
        <td>
          <div style="display:flex;align-items:center;gap:4px">
            <button class="btn btn-ghost btn-icon btn-sm" title="Edit driver" onclick="openEditModal('${d._id}')">
              <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 4H4a2 2 0 00-2 2v14a2 2 0 002 2h14a2 2 0 002-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 013 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
            </button>
            <button class="btn btn-ghost btn-icon btn-sm" title="Remove driver" style="color:var(--color-danger)" onclick="openDeleteModal('${d._id}', '${escHtml(d.name)}')">
              <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14H6L5 6"/><path d="M10 11v6M14 11v6"/><path d="M9 6V4h6v2"/></svg>
            </button>
          </div>
        </td>
      </tr>`;
    }).join('');
}

// ── Open Add Modal ────────────────────────────────────────────────────────────
function openAddModal() {
    clearForm();
    $('modalTitle').textContent = 'Add Driver';
    $('saveBtnText').textContent = 'Add Driver';
    $('driverId').value = '';
    $('d-join').value = todayISO();
    $('blockedNotice').classList.add('hidden');
    openModal('driverModal');
}

// ── Open Edit Modal ───────────────────────────────────────────────────────────
function openEditModal(id) {
    clearForm();
    $('modalTitle').textContent = 'Edit Driver';
    $('saveBtnText').textContent = 'Update Driver';
    $('driverId').value = id;

    const driver = allDrivers.find(d => d._id === id);
    if (!driver) { showToast('Driver not found. Try refreshing.', 'error'); return; }

    $('d-name').value = driver.name || '';
    $('d-phone').value = driver.phone || '';
    $('d-email').value = driver.email || '';
    $('d-licence').value = driver.licenseNo || '';
    $('d-expiry').value = driver.licenseExpiry ? driver.licenseExpiry.split('T')[0] : '';
    $('d-join').value = driver.joinDate ? driver.joinDate.split('T')[0] : '';
    $('d-score').value = driver.safetyScore ?? '';
    $('d-status').value = driver.status || 'Off Duty';
    $('d-trips').value = driver.tripCount || '';
    $('d-completed').value = driver.completedTrips || '';
    $('d-address').value = driver.address || '';
    $('d-notes').value = driver.notes || '';

    // Show blocked notice if driver is blocked from assignments
    if (isBlocked(driver)) {
        const reason = driver.status === 'Suspended' ? 'suspended' : 'expired licence';
        $('blockedNoticeText').textContent =
            `This driver is currently blocked from trip assignments (${reason}).`;
        $('blockedNotice').classList.remove('hidden');
    } else {
        $('blockedNotice').classList.add('hidden');
    }

    onScoreInput();
    onExpiryChange();
    openModal('driverModal');
}

// ── Live score preview ────────────────────────────────────────────────────────
function onScoreInput() {
    const score = parseInt($('d-score').value);
    const preview = $('scorePreview');
    if (isNaN(score) || $('d-score').value === '') {
        preview.textContent = '';
        preview.className = 'score-preview';
        return;
    }
    const cls = safetyClass(score);
    const label = cls === 'high' ? 'Excellent' : cls === 'mid' ? 'Moderate' : 'Critical';
    preview.textContent = label;
    preview.className = `score-preview ${cls}`;
}

// ── Live expiry preview ───────────────────────────────────────────────────────
function onExpiryChange() {
    const val = $('d-expiry').value;
    const preview = $('expiryPreview');
    if (!val) { preview.classList.add('hidden'); return; }

    const expiry = new Date(val);
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    expiry.setHours(0, 0, 0, 0);
    const daysLeft = Math.round((expiry - today) / 86400000);

    preview.classList.remove('hidden');
    if (daysLeft < 0) {
        preview.className = 'expiry-preview expired';
        preview.textContent = `⚠ Licence expired ${Math.abs(daysLeft)} day${Math.abs(daysLeft) !== 1 ? 's' : ''} ago — driver BLOCKED from assignments`;
    } else if (daysLeft <= 30) {
        preview.className = 'expiry-preview expiring';
        preview.textContent = `⏰ Expires in ${daysLeft} day${daysLeft !== 1 ? 's' : ''} — renew soon to avoid blocking`;
    } else {
        preview.className = 'expiry-preview valid';
        preview.textContent = `✓ Licence valid for ${daysLeft} more days`;
    }
}

// ── Save driver ───────────────────────────────────────────────────────────────
async function saveDriver() {
    if (!validateForm()) return;

    const id = $('driverId').value;
    const payload = {
        name: $('d-name').value.trim(),
        phone: $('d-phone').value.trim(),
        email: $('d-email').value.trim(),
        licenseNo: $('d-licence').value.trim(),
        licenseExpiry: $('d-expiry').value,
        joinDate: $('d-join').value || undefined,
        safetyScore: Number($('d-score').value) || 100,
        status: $('d-status').value,
        tripCount: Number($('d-trips').value) || 0,
        completedTrips: Number($('d-completed').value) || 0,
        address: $('d-address').value.trim(),
        notes: $('d-notes').value.trim(),
    };

    const btn = $('saveBtn');
    btn.disabled = true;
    btn.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="animation:spin 1s linear infinite;width:16px;height:16px"><path d="M21 12a9 9 0 11-6.219-8.56"/></svg> Saving…`;

    try {
        if (id) {
            await driverAPI.update(id, payload);
            showToast('Driver updated successfully.', 'success');
        } else {
            await driverAPI.create(payload);
            const blocked = isBlockedPayload(payload);
            showToast(
                blocked
                    ? 'Driver added — but blocked from assignments (expired/suspended).'
                    : 'Driver added successfully! 👤',
                blocked ? 'warning' : 'success'
            );
        }
        closeModal('driverModal');
        await loadDrivers();
    } catch (err) {
        showFormError(err.message);
    } finally {
        btn.disabled = false;
        btn.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2"/><circle cx="9" cy="7" r="4"/></svg><span id="saveBtnText">${id ? 'Update Driver' : 'Add Driver'}</span>`;
    }
}

/** Determines blockedness from a raw payload (before server roundtrip) */
function isBlockedPayload(payload) {
    const today = new Date(); today.setHours(0, 0, 0, 0);
    const expiry = new Date(payload.licenseExpiry); expiry.setHours(0, 0, 0, 0);
    return expiry < today || payload.status === 'Suspended';
}

// ── Form validation ───────────────────────────────────────────────────────────
// Indian driving licence: 2-letter state + optional dash + 2-digit RTO + optional dash + 4-digit year + optional dash + 7 digits
// e.g. MH-0120219876543  OR  DL0120110123456
const LICENCE_REGEX = /^[A-Z]{2}-?[0-9]{2}-?[0-9]{4}-?[0-9]{7}$/;

function shakeField(el) {
    el.classList.remove('is-invalid');
    void el.offsetWidth; // force reflow to restart animation
    el.classList.add('is-invalid');
}

function validateForm() {
    let ok = true;

    // Name required
    const nameEl = $('d-name'); const nameErr = $('d-name-err');
    if (!nameEl.value.trim()) {
        shakeField(nameEl);
        if (nameErr) { nameErr.textContent = 'Name is required'; nameErr.classList.remove('hidden'); }
        ok = false;
    } else {
        nameEl.classList.remove('is-invalid');
        if (nameErr) nameErr.classList.add('hidden');
    }

    // Licence number — required + Indian format
    const licEl = $('d-licence'); const licErr = $('d-licence-err');
    const licVal = licEl.value.trim().toUpperCase();
    licEl.value = licVal;
    if (!licVal) {
        shakeField(licEl);
        if (licErr) { licErr.textContent = 'Licence number is required'; licErr.classList.remove('hidden'); }
        ok = false;
    } else if (!LICENCE_REGEX.test(licVal)) {
        shakeField(licEl);
        if (licErr) { licErr.textContent = 'Invalid format. e.g. MH-0120219876543 or DL0120110123456'; licErr.classList.remove('hidden'); }
        ok = false;
    } else {
        licEl.classList.remove('is-invalid');
        if (licErr) licErr.classList.add('hidden');
    }

    // Expiry required
    const expEl = $('d-expiry'); const expErr = $('d-expiry-err');
    if (!expEl.value) {
        shakeField(expEl);
        if (expErr) { expErr.textContent = 'Licence expiry date is required'; expErr.classList.remove('hidden'); }
        ok = false;
    } else {
        expEl.classList.remove('is-invalid');
        if (expErr) expErr.classList.add('hidden');
    }

    // Safety score 0–100
    const scoreVal = $('d-score').value;
    if (scoreVal !== '') {
        const score = Number(scoreVal);
        if (isNaN(score) || score < 0 || score > 100) {
            shakeField($('d-score'));
            showFormError('Safety score must be between 0 and 100.');
            return false;
        }
        $('d-score').classList.remove('is-invalid');
    }

    // completedTrips ≤ tripCount
    const trips = Number($('d-trips').value) || 0;
    const completed = Number($('d-completed').value) || 0;
    if (completed > trips) {
        shakeField($('d-completed'));
        $('d-completed-err').textContent = `Cannot exceed total trips (${trips})`;
        $('d-completed-err').classList.remove('hidden');
        ok = false;
    } else {
        $('d-completed').classList.remove('is-invalid');
        $('d-completed-err').classList.add('hidden');
    }

    if (ok) hideFormError();
    return ok;
}

function showFormError(msg) { $('formErrorMsg').textContent = msg; $('formError').classList.remove('hidden'); }
function hideFormError() { $('formError').classList.add('hidden'); }

function clearForm() {
    $('driverForm').reset();
    document.querySelectorAll('.form-control.is-invalid').forEach(el => el.classList.remove('is-invalid'));
    document.querySelectorAll('.form-error').forEach(el => el.classList.add('hidden'));
    hideFormError();
    $('scorePreview').textContent = '';
    $('scorePreview').className = 'score-preview';
    $('expiryPreview').classList.add('hidden');
}

// ── Status toggle ─────────────────────────────────────────────────────────────
function openStatusModal(id, newStatus, name) {
    statusTarget = { id, newStatus, name };

    const msgMap = {
        'On Duty': `Set ${name} to On Duty? They will be available for trip assignments.`,
        'Off Duty': `Set ${name} to Off Duty? They will not be assigned new trips.`,
        'Suspended': `Suspend ${name}? They will be BLOCKED from all trip assignments.`,
    };
    const iconCls = newStatus === 'On Duty' ? 'on-duty' : newStatus === 'Suspended' ? 'suspended' : 'off-duty';

    $('statusModalTitle').textContent = `Change to: ${newStatus}`;
    $('statusModalMsg').textContent = msgMap[newStatus] || `Change status to ${newStatus}?`;
    $('statusModalIcon').className = `confirm-icon ${iconCls}`;

    const btnEl = $('confirmStatusBtn');
    btnEl.className = newStatus === 'Suspended'
        ? 'btn btn-danger'
        : newStatus === 'On Duty' ? 'btn btn-success' : 'btn btn-outline';
    btnEl.textContent = `Set ${newStatus}`;

    openModal('statusModal');
}

async function confirmStatusChange() {
    if (!statusTarget) return;
    const btn = $('confirmStatusBtn');
    btn.disabled = true;
    btn.textContent = 'Updating…';
    try {
        await driverAPI.updateStatus(statusTarget.id, statusTarget.newStatus);
        const msg = statusTarget.newStatus === 'Suspended'
            ? `${statusTarget.name} suspended — blocked from assignments.`
            : `${statusTarget.name} status → ${statusTarget.newStatus}`;
        showToast(msg, statusTarget.newStatus === 'Suspended' ? 'warning' : 'success');
        closeModal('statusModal');
        statusTarget = null;
        await loadDrivers();
    } catch (err) {
        showToast('Failed: ' + err.message, 'error');
    } finally {
        btn.disabled = false;
    }
}

// ── Delete ────────────────────────────────────────────────────────────────────
function openDeleteModal(id, name) {
    deleteTargetId = id;
    $('deleteMsg').textContent = `Driver "${name}" will be permanently removed from the system.`;
    openModal('deleteModal');
}

async function confirmDelete() {
    if (!deleteTargetId) return;
    const btn = $('confirmDeleteBtn');
    btn.disabled = true; btn.textContent = 'Removing…';
    try {
        await driverAPI.delete(deleteTargetId);
        showToast('Driver removed.', 'success');
        closeModal('deleteModal');
        deleteTargetId = null;
        await loadDrivers();
    } catch (err) {
        showToast('Failed: ' + err.message, 'error');
    } finally {
        btn.disabled = false;
        btn.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14H6L5 6"/></svg> Remove`;
    }
}

// ── Search (server-side on submit, debounced) ─────────────────────────────────
function handleSearch() {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => loadDrivers(), 400);
}

// ── Loading bar ───────────────────────────────────────────────────────────────
function showLoading(show) { $('loadingBar').classList.toggle('hidden', !show); }

// ── Mobile sidebar ────────────────────────────────────────────────────────────
function toggleSidebar() { $('sidebar').classList.toggle('mobile-open'); }

// ── Logout ────────────────────────────────────────────────────────────────────
function handleLogout() { clearSession(); window.location.href = '/pages/login.html'; }

// ── Spin keyframe ─────────────────────────────────────────────────────────────
const _s = document.createElement('style');
_s.textContent = `@keyframes spin { to { transform: rotate(360deg); } }`;
document.head.appendChild(_s);
