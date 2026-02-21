/**
 * FleetCommand — Shared API Helper (api.js)
 * All frontend pages use this to talk to the backend.
 */

const API_BASE = 'http://localhost:5000/api';

// ── Token management ──
const getToken = () => localStorage.getItem('fc_token');
const setToken = (token) => localStorage.setItem('fc_token', token);
const removeToken = () => localStorage.removeItem('fc_token');
const getCurrentUser = () => {
    const raw = localStorage.getItem('fc_user');
    return raw ? JSON.parse(raw) : null;
};
const setCurrentUser = (user) => localStorage.setItem('fc_user', JSON.stringify(user));
const clearSession = () => { removeToken(); localStorage.removeItem('fc_user'); };

// ── Base fetch helper ──
async function apiFetch(endpoint, options = {}) {
    const token = getToken();
    const headers = { 'Content-Type': 'application/json', ...options.headers };
    if (token) headers['Authorization'] = `Bearer ${token}`;

    const response = await fetch(`${API_BASE}${endpoint}`, { ...options, headers });
    const data = await response.json();

    if (!response.ok) {
        throw new Error(data.message || `HTTP ${response.status}`);
    }
    return data;
}

// ── Convenience methods ──
const api = {
    get: (endpoint, params = {}) => {
        const query = new URLSearchParams(params).toString();
        return apiFetch(`${endpoint}${query ? '?' + query : ''}`);
    },
    post: (endpoint, body) => apiFetch(endpoint, { method: 'POST', body: JSON.stringify(body) }),
    put: (endpoint, body) => apiFetch(endpoint, { method: 'PUT', body: JSON.stringify(body) }),
    patch: (endpoint, body) => apiFetch(endpoint, { method: 'PATCH', body: JSON.stringify(body) }),
    delete: (endpoint) => apiFetch(endpoint, { method: 'DELETE' }),
};

// ── Vehicle APIs ──
const vehicleAPI = {
    getAll: (params = {}) => api.get('/vehicles', params),
    getOne: (id) => api.get(`/vehicles/${id}`),
    getStats: () => api.get('/vehicles/stats/summary'),
    create: (data) => api.post('/vehicles', data),
    update: (id, data) => api.put(`/vehicles/${id}`, data),
    updateStatus: (id, status) => api.patch(`/vehicles/${id}/status`, { status }),
    delete: (id) => api.delete(`/vehicles/${id}`),
};

// ── Driver APIs ──
const driverAPI = {
    getAll: (params = {}) => api.get('/drivers', params),
    getOne: (id) => api.get(`/drivers/${id}`),
    getAvailable: () => api.get('/drivers/available/list'),
    create: (data) => api.post('/drivers', data),
    update: (id, data) => api.put(`/drivers/${id}`, data),
    updateStatus: (id, status) => api.patch(`/drivers/${id}/status`, { status }),
    delete: (id) => api.delete(`/drivers/${id}`),
};

// ── Trip APIs ──
const tripAPI = {
    getAll: (params = {}) => api.get('/trips', params),
    getOne: (id) => api.get(`/trips/${id}`),
    getStats: () => api.get('/trips/stats/pending'),
    create: (data) => api.post('/trips', data),
    update: (id, data) => api.put(`/trips/${id}`, data),
    updateStatus: (id, status) => api.patch(`/trips/${id}/status`, { status }),
    delete: (id) => api.delete(`/trips/${id}`),
};

// ── Service Log APIs ──
const serviceAPI = {
    getAll: (params = {}) => api.get('/logs/service', params),
    create: (data) => api.post('/logs/service', data),
    update: (id, data) => api.put(`/logs/service/${id}`, data),
    delete: (id) => api.delete(`/logs/service/${id}`),
};

// ── Fuel Log APIs ──
const fuelAPI = {
    getAll: (params = {}) => api.get('/logs/fuel', params),
    create: (data) => api.post('/logs/fuel', data),
    update: (id, data) => api.put(`/logs/fuel/${id}`, data),
    delete: (id) => api.delete(`/logs/fuel/${id}`),
    getCosts: (vehicleId) => api.get(`/logs/costs/${vehicleId}`),
    getAnalytics: () => api.get('/logs/analytics/summary'),
};

// ── Auth APIs ──
const authAPI = {
    login: (email, password) => api.post('/auth/login', { email, password }),
    register: (data) => api.post('/auth/register', data),
};

// ── Toast Notification System ──
function showToast(message, type = 'info', duration = 3500) {
    let container = document.getElementById('toast-container');
    if (!container) {
        container = document.createElement('div');
        container.id = 'toast-container';
        container.className = 'toast-container';
        document.body.appendChild(container);
    }

    const icons = {
        success: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>`,
        error: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><circle cx="12" cy="12" r="10"/><line x1="15" y1="9" x2="9" y2="15"/><line x1="9" y1="9" x2="15" y2="15"/></svg>`,
        warning: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>`,
        info: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>`,
    };

    const toast = document.createElement('div');
    toast.className = `toast toast-${type}`;
    toast.innerHTML = `<span class="toast-icon">${icons[type] || icons.info}</span><span class="toast-message">${message}</span>`;
    container.appendChild(toast);

    setTimeout(() => {
        toast.classList.add('toast-out');
        setTimeout(() => toast.remove(), 300);
    }, duration);
}

// ── Modal helpers ──
function openModal(id) {
    const overlay = document.getElementById(id);
    if (overlay) {
        overlay.classList.add('open');
        document.body.style.overflow = 'hidden';
    }
}

function closeModal(id) {
    const overlay = document.getElementById(id);
    if (overlay) {
        overlay.classList.remove('open');
        document.body.style.overflow = '';
    }
}

// ── Close modal on overlay click ──
document.addEventListener('click', (e) => {
    if (e.target.classList.contains('modal-overlay')) {
        e.target.classList.remove('open');
        document.body.style.overflow = '';
    }
});

// ── Format date helpers ──
function formatDate(dateStr) {
    if (!dateStr) return '—';
    return new Date(dateStr).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}

function formatCurrency(amount) {
    if (amount === null || amount === undefined) return '—';
    return '₹' + Number(amount).toLocaleString('en-IN');
}

function formatNumber(num) {
    if (num === null || num === undefined) return '—';
    return Number(num).toLocaleString('en-IN');
}

function isExpired(dateStr) {
    return new Date(dateStr) < new Date();
}

function isExpiringSoon(dateStr, days = 30) {
    const expiry = new Date(dateStr);
    const threshold = new Date();
    threshold.setDate(threshold.getDate() + days);
    return expiry < threshold && expiry >= new Date();
}

// ── Role home pages ── (per-role default landing page)
// Used by requireAuth redirect AND login.js post-login redirect.
const ROLE_HOME_PAGES = {
    'Fleet Manager': '/pages/dashboard.html',
    'Dispatcher': '/pages/trips.html',
    'Safety Officer': '/pages/drivers.html',
    'Financial Analyst': '/pages/fuel.html',
};

function getRoleHomePage(role) {
    return ROLE_HOME_PAGES[role] || '/pages/login.html';
}

// ── Pages each role is allowed to visit ──
const ROLE_ALLOWED_PAGES = {
    'Fleet Manager': ['dashboard.html', 'vehicles.html', 'trips.html', 'maintenance.html', 'drivers.html', 'fuel.html', 'analytics.html'],
    'Dispatcher': ['trips.html', 'drivers.html'],
    'Safety Officer': ['maintenance.html', 'drivers.html'],
    'Financial Analyst': ['fuel.html', 'maintenance.html'],
};

// ── Sidebar RBAC ── hide nav items the current user cannot access
/**
 * Call once in DOMContentLoaded on each protected page.
 * Hides .nav-item links whose href points to a page the user's
 * role is not allowed to see. Fleet Manager sees everything.
 */
function applySidebarRBAC(user) {
    if (!user || user.role === 'Fleet Manager') return; // FM sees all
    const allowed = ROLE_ALLOWED_PAGES[user.role] || [];
    document.querySelectorAll('.nav-item[href]').forEach(link => {
        const page = link.getAttribute('href').split('/').pop();
        if (!allowed.includes(page)) {
            link.style.display = 'none';
        }
    });
    // Hide empty section labels (no visible items beneath them)
    document.querySelectorAll('.nav-section-label').forEach(label => {
        let next = label.nextElementSibling;
        let hasVisible = false;
        while (next && !next.classList.contains('nav-section-label')) {
            if (next.style.display !== 'none') { hasVisible = true; break; }
            next = next.nextElementSibling;
        }
        if (!hasVisible) label.style.display = 'none';
    });
}

// ── Auth guard ── (call at top of every protected page)
function requireAuth(allowedRoles = []) {
    const user = getCurrentUser();
    const token = getToken();
    if (!token || !user) {
        window.location.href = '/pages/login.html';
        return null;
    }
    if (allowedRoles.length > 0 && !allowedRoles.includes(user.role)) {
        showToast('You do not have permission to access this page.', 'error');
        // Redirect to the role's own home page — avoids redirect loops
        setTimeout(() => { window.location.href = getRoleHomePage(user.role); }, 1200);
        return null;
    }
    return user;
}

// Expose globally
window.api = api;
window.vehicleAPI = vehicleAPI;
window.driverAPI = driverAPI;
window.tripAPI = tripAPI;
window.serviceAPI = serviceAPI;
window.fuelAPI = fuelAPI;
window.authAPI = authAPI;
window.showToast = showToast;
window.openModal = openModal;
window.closeModal = closeModal;
window.formatDate = formatDate;
window.formatCurrency = formatCurrency;
window.formatNumber = formatNumber;
window.isExpired = isExpired;
window.isExpiringSoon = isExpiringSoon;
window.requireAuth = requireAuth;
window.getRoleHomePage = getRoleHomePage;
window.applySidebarRBAC = applySidebarRBAC;
window.getCurrentUser = getCurrentUser;
window.setCurrentUser = setCurrentUser;
window.setToken = setToken;
window.clearSession = clearSession;
