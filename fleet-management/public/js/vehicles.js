/**
 * vehicles.js — Vehicle Registry Page Logic
 * Fetches all data from MongoDB via API, handles CRUD operations.
 * Access: Fleet Manager only.
 */

// ── RBAC guard (Fleet Manager only) ──
const _vehiclesUser = requireAuth(['Fleet Manager']);

// State
let allVehicles = [];          // raw from API
let filteredVehicles = [];     // after client-side search
let deleteTargetId = null;     // vehicle being deleted
let searchTimer = null;        // debounce timer
let maxCapacityForBar = 1;     // for progress bars

// ── Initialize page ──
document.addEventListener('DOMContentLoaded', async () => {
  if (!_vehiclesUser) return;  // redirected by requireAuth

  // Set current user in sidebar
  const initials = _vehiclesUser.name.split(' ').map(w => w[0]).join('').slice(0, 2).toUpperCase();
  document.getElementById('userAvatar').textContent = initials;
  document.getElementById('userName').textContent = _vehiclesUser.name;
  document.getElementById('userRole').textContent = _vehiclesUser.role;

  // Hide sidebar links this role cannot access
  applySidebarRBAC(_vehiclesUser);

  // Show mobile menu button on small screens
  if (window.innerWidth <= 1024) {
    document.getElementById('mobile-menu-btn').style.display = 'flex';
  }

  await Promise.all([loadKPIs(), loadVehicles()]);
});

// ── Load KPI stats from API ──
async function loadKPIs() {
  try {
    const res = await vehicleAPI.getStats();
    const s = res.data;
    renderKPIs(s);
  } catch (err) {
    // Render with dashes if stats fail
    renderKPIs({ total: '—', onTrip: '—', inShop: '—', active: '—', utilizationRate: '—' });
  }
}

function renderKPIs(s) {
  const kpiGrid = document.getElementById('kpiGrid');
  kpiGrid.innerHTML = `
    <div class="kpi-card">
      <div class="kpi-top">
        <div class="kpi-label">Total Fleet</div>
        <div class="kpi-icon blue">
          <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="1" y="3" width="15" height="13"/><polygon points="16 8 20 8 23 11 23 16 16 16 16 8"/><circle cx="5.5" cy="18.5" r="2.5"/><circle cx="18.5" cy="18.5" r="2.5"/></svg>
        </div>
      </div>
      <div class="kpi-value">${s.total}</div>
      <div class="kpi-sub">registered vehicles</div>
    </div>
    <div class="kpi-card">
      <div class="kpi-top">
        <div class="kpi-label">Active</div>
        <div class="kpi-icon green">
          <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 11.08V12a10 10 0 11-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/></svg>
        </div>
      </div>
      <div class="kpi-value" style="color:var(--color-success)">${s.active}</div>
      <div class="kpi-sub">available for dispatch</div>
    </div>
    <div class="kpi-card">
      <div class="kpi-top">
        <div class="kpi-label">On Trip</div>
        <div class="kpi-icon blue">
          <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 11l19-9-9 19-2-8-8-2z"/></svg>
        </div>
      </div>
      <div class="kpi-value" style="color:var(--color-primary)">${s.onTrip}</div>
      <div class="kpi-sub">currently deployed</div>
    </div>
    <div class="kpi-card">
      <div class="kpi-top">
        <div class="kpi-label">In Maintenance</div>
        <div class="kpi-icon amber">
          <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14.7 6.3a1 1 0 000 1.4l1.6 1.6a1 1 0 001.4 0l3.77-3.77a6 6 0 01-7.94 7.94l-6.91 6.91a2.12 2.12 0 01-3-3l6.91-6.91a6 6 0 017.94-7.94l-3.76 3.76z"/></svg>
        </div>
      </div>
      <div class="kpi-value" style="color:var(--color-warning)">${s.inShop}</div>
      <div class="kpi-sub">in shop / unavailable</div>
    </div>
  `;
}

// ── Load vehicles from API ──
async function loadVehicles() {
  showTableLoading(true);
  document.getElementById('emptyState').classList.add('hidden');

  const params = {};
  const type = document.getElementById('typeFilter').value;
  const status = document.getElementById('statusFilter').value;
  const region = document.getElementById('regionFilter').value;
  const search = document.getElementById('searchInput').value.trim();

  if (type) params.type = type;
  if (status) params.status = status;
  if (region) params.region = region;
  if (search) params.search = search;

  try {
    const res = await vehicleAPI.getAll(params);
    allVehicles = res.data || [];
    filteredVehicles = allVehicles;

    // Compute max capacity for progress bars
    maxCapacityForBar = Math.max(...allVehicles.map(v => v.maxCapacityKg), 1);

    renderVehicleTable(filteredVehicles);
    document.getElementById('totalVehicleCount').textContent = allVehicles.length;
    document.getElementById('resultCount').textContent = `Showing ${allVehicles.length} vehicle${allVehicles.length !== 1 ? 's' : ''}`;
  } catch (err) {
    showToast('Failed to load vehicles: ' + err.message, 'error');
    renderVehicleTable([]);
  } finally {
    showTableLoading(false);
  }
}

// ── Render table rows ──
function renderVehicleTable(vehicles) {
  const tbody = document.getElementById('vehicleTableBody');

  if (vehicles.length === 0) {
    tbody.innerHTML = '';
    document.getElementById('emptyState').classList.remove('hidden');
    document.getElementById('resultCount').textContent = 'No vehicles found';
    return;
  }
  document.getElementById('emptyState').classList.add('hidden');

  tbody.innerHTML = vehicles.map((v, idx) => {
    const statusBadgeClass = getBadgeClass(v.status);
    const isRetired = v.status === 'Retired';
    const isOutOfServiceChecked = v.status === 'Retired' ? 'checked' : '';
    const isToggleDisabled = ['In Shop', 'On Trip'].includes(v.status);
    const capacityTons = (v.maxCapacityKg / 1000).toFixed(1);
    const barWidth = Math.min((v.maxCapacityKg / maxCapacityForBar) * 100, 100).toFixed(0);

    const typeIcon = getTypeIcon(v.vehicleType);
    const typeClass = `type-${v.vehicleType?.toLowerCase()}`;

    return `
      <tr class="${isRetired ? 'row-retired' : ''}" id="row-${v._id}">
        <td style="color:var(--text-muted);font-weight:500">${idx + 1}</td>
        <td>
          <div class="vehicle-name-cell">
            <span class="v-name">${escHtml(v.name)}</span>
            <span class="v-model">${escHtml(v.model)}</span>
          </div>
        </td>
        <td><span class="plate-badge">${escHtml(v.licensePlate)}</span></td>
        <td>
          <span class="type-icon-cell ${typeClass}">
            ${typeIcon}
            ${v.vehicleType || '—'}
          </span>
        </td>
        <td>
          <div class="capacity-bar-wrap">
            <div class="capacity-bar-track">
              <div class="capacity-bar-fill" style="width:${barWidth}%"></div>
            </div>
            <span class="capacity-label">${formatNumber(v.maxCapacityKg)} kg / ${capacityTons}t</span>
          </div>
        </td>
        <td class="odometer-cell">${formatNumber(v.odometer)} km</td>
        <td>${v.region || '—'}</td>
        <td><span class="badge ${statusBadgeClass}"><span class="badge-dot" style="background:currentColor"></span>${v.status}</span></td>
        <td>
          <label class="toggle-switch" title="${isToggleDisabled ? 'Cannot change while ' + v.status : 'Toggle Retired'}">
            <input type="checkbox" ${isOutOfServiceChecked} ${isToggleDisabled ? 'disabled' : ''}
              onchange="toggleRetired('${v._id}', this.checked, '${v.status}')"
              aria-label="Toggle Out of Service">
            <span class="toggle-slider"></span>
          </label>
        </td>
        <td>
          <div class="actions-cell">
            <button class="btn btn-ghost btn-icon btn-sm" title="Edit" onclick="openEditModal('${v._id}')">
              <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 4H4a2 2 0 00-2 2v14a2 2 0 002 2h14a2 2 0 002-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 013 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
            </button>
            <button class="btn btn-ghost btn-icon btn-sm" title="Delete" style="color:var(--color-danger)" onclick="openDeleteModal('${v._id}', '${escHtml(v.name)}')">
              <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14H6L5 6"/><path d="M10 11v6M14 11v6"/><path d="M9 6V4h6v2"/></svg>
            </button>
          </div>
        </td>
      </tr>
    `;
  }).join('');
}

// ── Status badge class ──
function getBadgeClass(status) {
  const map = {
    'Active': 'badge-active', 'On Trip': 'badge-on-trip',
    'In Shop': 'badge-in-shop', 'Retired': 'badge-retired',
  };
  return map[status] || 'badge-off-duty';
}

// ── Vehicle type icon ──
function getTypeIcon(type) {
  const icons = {
    Truck: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="1" y="3" width="15" height="13"/><polygon points="16 8 20 8 23 11 23 16 16 16 16 8"/><circle cx="5.5" cy="18.5" r="2.5"/><circle cx="18.5" cy="18.5" r="2.5"/></svg>`,
    Van: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="1" y="6" width="19" height="12"/><path d="M20 6l3 4v6h-3V6z"/><circle cx="6" cy="20" r="2"/><circle cx="16" cy="20" r="2"/></svg>`,
    Bike: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="5.5" cy="17.5" r="3.5"/><circle cx="18.5" cy="17.5" r="3.5"/><path d="M15 6a1 1 0 000-2h-3l-3 9 2 2.5L15 14h2"/><circle cx="15" cy="6" r="1" fill="currentColor"/></svg>`,
  };
  return icons[type] || icons.Truck;
}

// ── HTML escape ──
function escHtml(str) {
  return String(str || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

// ── Search debounce ──
function handleSearch() {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(() => loadVehicles(), 350);
}

// ── Loading state ──
function showTableLoading(show) {
  const lb = document.getElementById('loadingBar');
  if (show) lb.classList.remove('hidden');
  else lb.classList.add('hidden');
}

// ── Add Modal ──
function openAddModal() {
  clearForm();
  document.getElementById('modalTitle').textContent = 'Add New Vehicle';
  document.getElementById('saveBtnText').textContent = 'Save Vehicle';
  document.getElementById('vehicleId').value = '';
  openModal('vehicleModal');
}

// ── Edit Modal ──
async function openEditModal(id) {
  clearForm();
  document.getElementById('modalTitle').textContent = 'Edit Vehicle';
  document.getElementById('saveBtnText').textContent = 'Update Vehicle';
  document.getElementById('vehicleId').value = id;

  try {
    const res = await vehicleAPI.getOne(id);
    const v = res.data;
    document.getElementById('v-name').value = v.name || '';
    document.getElementById('v-model').value = v.model || '';
    document.getElementById('v-plate').value = v.licensePlate || '';
    document.getElementById('v-type').value = v.vehicleType || '';
    document.getElementById('v-capacity').value = v.maxCapacityKg || '';
    document.getElementById('v-odometer').value = v.odometer || '';
    document.getElementById('v-region').value = v.region || 'North';
    document.getElementById('v-fuel').value = v.fuelType || 'Diesel';
    document.getElementById('v-year').value = v.year || '';
    document.getElementById('v-cost').value = v.acquisitionCost || '';
    document.getElementById('v-notes').value = v.notes || '';
    openModal('vehicleModal');
  } catch (err) {
    showToast('Failed to load vehicle details: ' + err.message, 'error');
  }
}

// ── Save (Create or Update) ──
async function saveVehicle() {
  if (!validateForm()) return;

  const id = document.getElementById('vehicleId').value;
  const payload = {
    name: document.getElementById('v-name').value.trim(),
    model: document.getElementById('v-model').value.trim(),
    licensePlate: document.getElementById('v-plate').value.trim().toUpperCase(),
    vehicleType: document.getElementById('v-type').value,
    maxCapacityKg: Number(document.getElementById('v-capacity').value),
    odometer: Number(document.getElementById('v-odometer').value) || 0,
    region: document.getElementById('v-region').value,
    fuelType: document.getElementById('v-fuel').value,
    year: Number(document.getElementById('v-year').value) || undefined,
    acquisitionCost: Number(document.getElementById('v-cost').value) || 0,
    notes: document.getElementById('v-notes').value.trim(),
  };

  const saveBtn = document.getElementById('saveBtn');
  saveBtn.disabled = true;
  saveBtn.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="animation:spin 1s linear infinite;width:16px;height:16px"><path d="M21 12a9 9 0 11-6.219-8.56"/></svg> Saving…`;

  try {
    if (id) {
      await vehicleAPI.update(id, payload);
      showToast('Vehicle updated successfully!', 'success');
    } else {
      await vehicleAPI.create(payload);
      showToast('Vehicle added successfully!', 'success');
    }
    closeModal('vehicleModal');
    await Promise.all([loadKPIs(), loadVehicles()]);
  } catch (err) {
    showFormError(err.message);
  } finally {
    saveBtn.disabled = false;
    saveBtn.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="20 6 9 17 4 12"/></svg><span id="saveBtnText">${id ? 'Update Vehicle' : 'Save Vehicle'}</span>`;
  }
}

// ── Toggle Retired Status ──
async function toggleRetired(id, isChecked, currentStatus) {
  const newStatus = isChecked ? 'Retired' : 'Active';
  try {
    await vehicleAPI.updateStatus(id, newStatus);
    showToast(`Vehicle ${isChecked ? 'retired' : 'reactivated'} successfully`, 'success');
    await Promise.all([loadKPIs(), loadVehicles()]);
  } catch (err) {
    showToast('Failed to update status: ' + err.message, 'error');
    loadVehicles(); // refresh to restore correct state
  }
}

// ── Delete Modal ──
function openDeleteModal(id, name) {
  deleteTargetId = id;
  document.getElementById('deleteMsg').textContent = `"${name}" will be permanently removed from the registry.`;
  openModal('deleteModal');
}

async function confirmDelete() {
  if (!deleteTargetId) return;
  const btn = document.getElementById('confirmDeleteBtn');
  btn.disabled = true;
  btn.textContent = 'Deleting…';
  try {
    await vehicleAPI.delete(deleteTargetId);
    showToast('Vehicle deleted successfully', 'success');
    closeModal('deleteModal');
    deleteTargetId = null;
    await Promise.all([loadKPIs(), loadVehicles()]);
  } catch (err) {
    showToast('Failed to delete: ' + err.message, 'error');
  } finally {
    btn.disabled = false;
    btn.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14H6L5 6"/></svg> Delete`;
  }
}

// ── Form validation ──
// Indian vehicle number plate: 2-letter state + 2-digit RTO + 1-2 letter series + 4 digits
// E.g. GJ01AB1234, MH12A1234, DL4CAF9934
const PLATE_REGEX = /^[A-Z]{2}[0-9]{2}[A-Z]{1,3}[0-9]{4}$/;

function shakeField(el) {
  el.classList.remove('is-invalid');
  // Force reflow to restart animation
  void el.offsetWidth;
  el.classList.add('is-invalid');
}

function validateForm() {
  let valid = true;
  const required = [
    { id: 'v-name', errId: 'v-name-err', msg: 'Vehicle name is required' },
    { id: 'v-model', errId: 'v-model-err', msg: 'Model is required' },
  ];

  required.forEach(({ id, errId, msg }) => {
    const el = document.getElementById(id);
    const errEl = document.getElementById(errId);
    if (!el.value.trim()) {
      shakeField(el);
      if (errEl) { errEl.textContent = msg; errEl.classList.remove('hidden'); }
      valid = false;
    } else {
      el.classList.remove('is-invalid');
      if (errEl) errEl.classList.add('hidden');
    }
  });

  // License plate — required + Indian format
  const plateEl = document.getElementById('v-plate');
  const plateErr = document.getElementById('v-plate-err');
  const plateVal = plateEl.value.trim().toUpperCase().replace(/\s+/g, '');
  plateEl.value = plateVal; // normalize display
  if (!plateVal) {
    shakeField(plateEl);
    if (plateErr) { plateErr.textContent = 'License plate is required'; plateErr.classList.remove('hidden'); }
    valid = false;
  } else if (!PLATE_REGEX.test(plateVal)) {
    shakeField(plateEl);
    if (plateErr) { plateErr.textContent = 'Invalid format. e.g. GJ01AB1234 or MH12A1234'; plateErr.classList.remove('hidden'); }
    valid = false;
  } else {
    plateEl.classList.remove('is-invalid');
    if (plateErr) plateErr.classList.add('hidden');
  }

  // Capacity
  const capEl = document.getElementById('v-capacity');
  const capErr = document.getElementById('v-capacity-err');
  if (!capEl.value.trim() || Number(capEl.value) <= 0) {
    shakeField(capEl);
    if (capErr) { capErr.textContent = 'Capacity must be > 0'; capErr.classList.remove('hidden'); }
    valid = false;
  } else {
    capEl.classList.remove('is-invalid');
    if (capErr) capErr.classList.add('hidden');
  }

  if (!document.getElementById('v-type').value) {
    document.getElementById('v-type').classList.add('is-invalid');
    valid = false;
  } else {
    document.getElementById('v-type').classList.remove('is-invalid');
  }

  hideFormError();
  return valid;
}

function showFormError(msg) {
  const banner = document.getElementById('formError');
  document.getElementById('formErrorMsg').textContent = msg;
  banner.classList.remove('hidden');
}

function hideFormError() {
  document.getElementById('formError').classList.add('hidden');
}

function clearForm() {
  document.getElementById('vehicleForm').reset();
  document.querySelectorAll('.form-control.is-invalid').forEach(el => el.classList.remove('is-invalid'));
  document.querySelectorAll('.form-error').forEach(el => el.classList.add('hidden'));
  hideFormError();
}

// ── Mobile sidebar toggle ──
function toggleSidebar() {
  document.getElementById('sidebar').classList.toggle('mobile-open');
}

// ── Logout ──
function handleLogout() {
  clearSession();
  window.location.href = '/pages/login.html';
}

// ── Spin keyframe (for save button) ──
const style = document.createElement('style');
style.textContent = `@keyframes spin { to { transform: rotate(360deg); } }`;
document.head.appendChild(style);
