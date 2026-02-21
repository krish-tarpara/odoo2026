/**
 * FleetCommand — Login Page Logic (login.js)
 * Handles: sign-in, RBAC redirect, forgot-password flow,
 *          live DB stats, quick-role fill, remember-me.
 */

'use strict';

// ── Config ───────────────────────────────────────────────────
// Post-login redirect destinations per role
// MUST match ROLE_HOME_PAGES in api.js to stay consistent.
const ROLE_ROUTES = {
    'Fleet Manager': '/pages/dashboard.html',
    'Dispatcher': '/pages/trips.html',
    'Safety Officer': '/pages/drivers.html',
    'Financial Analyst': '/pages/fuel.html',
};

// Quick-login test accounts (auto-filled on click)
const DEMO_ACCOUNTS = [
    { email: 'manager@fleet.com', password: 'password123', role: 'Fleet Manager', badge: 'badge-fleet', name: 'Aryan Mehta' },
    { email: 'dispatcher@fleet.com', password: 'password123', role: 'Dispatcher', badge: 'badge-dispatch', name: 'Dev Patel' },
    { email: 'safety@fleet.com', password: 'password123', role: 'Safety Officer', badge: 'badge-safety', name: 'Sara Joshi' },
    { email: 'finance@fleet.com', password: 'password123', role: 'Financial Analyst', badge: 'badge-finance', name: 'Fin Kapoor' },
];

// ── DOM refs ─────────────────────────────────────────────────
const $ = (id) => document.getElementById(id);

const panelLogin = $('panelLogin');
const panelForgot = $('panelForgot');

const loginForm = $('loginForm');
const forgotForm = $('forgotForm');

const loginBtn = $('loginBtn');
const forgotBtn = $('forgotBtn');

// ── Utility helpers ──────────────────────────────────────────

function setAlert(alertEl, textEl, type, message) {
    alertEl.className = `lf-alert lf-alert-${type} visible`;
    textEl.textContent = message;
}

function clearAlert(alertEl) {
    alertEl.className = 'lf-alert lf-alert-error';
}

function setLoading(btn, loading) {
    if (loading) {
        btn.classList.add('loading');
        btn.disabled = true;
    } else {
        btn.classList.remove('loading');
        btn.disabled = false;
    }
}

function setFieldError(inputEl, errEl, message) {
    inputEl.classList.add('is-invalid');
    errEl.textContent = message;
    errEl.classList.add('visible');
}

function clearFieldError(inputEl, errEl) {
    inputEl.classList.remove('is-invalid');
    errEl.classList.remove('visible');
}

function isValidEmail(email) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
}

// ── Panel toggle (Login ↔ Forgot) ──────────────────────────
$('showForgot').addEventListener('click', () => {
    panelLogin.classList.remove('active');
    panelLogin.classList.add('hidden');
    panelForgot.classList.add('active');
    panelForgot.classList.remove('hidden');
    $('forgotEmail').focus();
});

$('backToLogin').addEventListener('click', () => {
    panelForgot.classList.remove('active');
    panelForgot.classList.add('hidden');
    panelLogin.classList.add('active');
    panelLogin.classList.remove('hidden');
    $('loginEmail').focus();
});

// ── Password visibility toggle ───────────────────────────────
let pwdVisible = false;
$('togglePwd').addEventListener('click', () => {
    const input = $('loginPassword');
    const icon = $('eyeIcon');
    pwdVisible = !pwdVisible;
    input.type = pwdVisible ? 'text' : 'password';
    $('togglePwd').setAttribute('aria-label', pwdVisible ? 'Hide password' : 'Show password');
    icon.innerHTML = pwdVisible
        ? '<path d="M17.94 17.94A10.07 10.07 0 0112 20c-7 0-11-8-11-8a18.45 18.45 0 015.06-5.94M9.9 4.24A9.12 9.12 0 0112 4c7 0 11 8 11 8a18.5 18.5 0 01-2.16 3.19m-6.72-1.07a3 3 0 11-4.24-4.24"/><line x1="1" y1="1" x2="23" y2="23"/>'
        : '<path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/>';
});

// ── RBAC Role quick-fill ──────────────────────────────────────
function buildRoleList() {
    const container = $('roleList');
    container.innerHTML = '';

    DEMO_ACCOUNTS.forEach((account, i) => {
        const el = document.createElement('div');
        el.className = 'role-entry';
        el.setAttribute('role', 'button');
        el.setAttribute('tabindex', '0');
        el.setAttribute('aria-label', `Auto-fill credentials for ${account.role}`);
        el.dataset.index = i;

        el.innerHTML = `
          <div class="role-info">
            <span class="role-email">${account.email}</span>
            <span class="role-name-small">${account.name}</span>
          </div>
          <span class="role-badge ${account.badge}">${account.role}</span>
        `;

        el.addEventListener('click', () => quickFill(account, el));
        el.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') quickFill(account, el); });

        container.appendChild(el);
    });
}

function quickFill(account, el) {
    $('loginEmail').value = account.email;
    $('loginPassword').value = account.password;

    // Highlight selected role
    document.querySelectorAll('.role-entry').forEach(r => r.classList.remove('selected'));
    el.classList.add('selected');

    clearAlert($('loginAlert'));
    clearFieldError($('loginEmail'), $('loginEmailErr'));
    clearFieldError($('loginPassword'), $('loginPasswordErr'));

    $('loginEmail').focus();
}

// ── Remember Me — restore email on load ──────────────────────
function initRememberMe() {
    const savedEmail = localStorage.getItem('fc_remember_email');
    if (savedEmail) {
        $('loginEmail').value = savedEmail;
        $('rememberMe').checked = true;
    }
}

function saveRememberMe(email) {
    if ($('rememberMe').checked) {
        localStorage.setItem('fc_remember_email', email);
    } else {
        localStorage.removeItem('fc_remember_email');
    }
}

// ── Live Stats from DB ────────────────────────────────────────
async function loadVisualStats() {
    try {
        const [vRes, dRes, tRes] = await Promise.allSettled([
            fetch(`${API_BASE}/vehicles`).then(r => r.json()),
            fetch(`${API_BASE}/drivers`).then(r => r.json()),
            fetch(`${API_BASE}/trips/stats/pending`).then(r => r.json()),
        ]);

        if (vRes.status === 'fulfilled' && vRes.value.success) {
            animateCount('statVehicles', vRes.value.count || 0);
        }
        if (dRes.status === 'fulfilled' && dRes.value.success) {
            animateCount('statDrivers', dRes.value.count || 0);
        }
        if (tRes.status === 'fulfilled' && tRes.value.success) {
            animateCount('statTrips', tRes.value.data?.completed || 0);
        }
    } catch {
        // Stats are decorative — fail silently
        ['statVehicles', 'statDrivers', 'statTrips'].forEach(id => {
            const el = $(id);
            if (el) { el.removeAttribute('data-loading'); el.textContent = '—'; }
        });
    }
}

function animateCount(elementId, target) {
    const el = $(elementId);
    if (!el) return;
    el.removeAttribute('data-loading');
    let current = 0;
    const step = Math.ceil(target / 30);
    const timer = setInterval(() => {
        current = Math.min(current + step, target);
        el.textContent = current;
        if (current >= target) clearInterval(timer);
    }, 40);
}

// ── Login Form Submission ─────────────────────────────────────
loginForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    clearAlert($('loginAlert'));

    const email = $('loginEmail').value.trim();
    const password = $('loginPassword').value;
    let valid = true;

    // Validate email
    if (!email) {
        setFieldError($('loginEmail'), $('loginEmailErr'), 'Email address is required');
        valid = false;
    } else if (!isValidEmail(email)) {
        setFieldError($('loginEmail'), $('loginEmailErr'), 'Enter a valid email address');
        valid = false;
    } else {
        clearFieldError($('loginEmail'), $('loginEmailErr'));
    }

    // Validate password
    if (!password) {
        setFieldError($('loginPassword'), $('loginPasswordErr'), 'Password is required');
        valid = false;
    } else {
        clearFieldError($('loginPassword'), $('loginPasswordErr'));
    }

    if (!valid) return;

    setLoading(loginBtn, true);

    try {
        const res = await fetch(`${API_BASE}/auth/login`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email, password }),
        });

        const data = await res.json();

        if (!res.ok || !data.success) {
            setAlert($('loginAlert'), $('loginAlertText'), 'error', data.message || 'Login failed. Please check your credentials.');
            setLoading(loginBtn, false);
            return;
        }

        // ── Successful login ──────────────────────────────────
        // Persist session
        setToken(data.data.token);
        setCurrentUser(data.data.user);
        saveRememberMe(email);

        // RBAC redirect
        const role = data.data.user.role;
        const redirect = data.data.redirect || ROLE_ROUTES[role] || '/pages/vehicles.html';

        setAlert($('loginAlert'), $('loginAlertText'), 'success',
            `✓ Welcome, ${data.data.user.name}! Redirecting to your dashboard…`);
        $('loginAlert').className = 'lf-alert lf-alert-success visible';

        // Short delay to show success message, then redirect
        setTimeout(() => { window.location.href = redirect; }, 900);

    } catch (err) {
        setAlert($('loginAlert'), $('loginAlertText'), 'error',
            'Unable to connect to the server. Please try again.');
        setLoading(loginBtn, false);
    }
});

// Clear errors on input
['loginEmail', 'loginPassword'].forEach(id => {
    $(id)?.addEventListener('input', () => {
        clearFieldError($(id), $(id + (id === 'loginEmail' ? 'Err' : 'Err')));
    });
});
$('loginEmail').addEventListener('input', () => clearFieldError($('loginEmail'), $('loginEmailErr')));
$('loginPassword').addEventListener('input', () => clearFieldError($('loginPassword'), $('loginPasswordErr')));

// ── Forgot Password Form Submission ───────────────────────────
forgotForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    clearAlert($('forgotAlert'));

    const email = $('forgotEmail').value.trim();

    if (!email) {
        setFieldError($('forgotEmail'), $('forgotEmailErr'), 'Email address is required');
        return;
    }
    if (!isValidEmail(email)) {
        setFieldError($('forgotEmail'), $('forgotEmailErr'), 'Enter a valid email address');
        return;
    }
    clearFieldError($('forgotEmail'), $('forgotEmailErr'));

    setLoading(forgotBtn, true);

    try {
        const res = await fetch(`${API_BASE}/auth/forgot-password`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email }),
        });

        const data = await res.json();

        if (data.success) {
            $('forgotAlert').className = 'lf-alert lf-alert-success visible';
            $('forgotAlertText').textContent =
                'If that email is registered, a reset link has been sent. Check your inbox.';

            // Demo only: show the reset token so you can test POST /reset-password
            if (data.data?.resetToken) {
                $('resetTokenValue').textContent = data.data.resetToken;
                $('resetTokenBox').classList.add('visible');
            }
        } else {
            setAlert($('forgotAlert'), $('forgotAlertText'), 'error', data.message || 'Something went wrong.');
        }

    } catch {
        setAlert($('forgotAlert'), $('forgotAlertText'), 'error', 'Unable to connect to the server.');
    } finally {
        setLoading(forgotBtn, false);
    }
});

$('forgotEmail').addEventListener('input', () => clearFieldError($('forgotEmail'), $('forgotEmailErr')));

// ── Already Logged In? Redirect immediately ───────────────────
function checkExistingSession() {
    const token = getToken();
    const user = getCurrentUser();
    if (token && user) {
        // getRoleHomePage is defined in api.js (loaded before login.js)
        const redirect = (typeof getRoleHomePage === 'function')
            ? getRoleHomePage(user.role)
            : (ROLE_ROUTES[user.role] || '/pages/dashboard.html');
        window.location.replace(redirect);
    }
}

// ── Init ──────────────────────────────────────────────────────
(function init() {
    checkExistingSession();   // auto-redirect if already logged in
    initRememberMe();         // restore saved email
    buildRoleList();          // render quick-fill role buttons
    loadVisualStats();        // fetch live DB numbers (non-blocking)
})();
