/**
 * sidebar.js — Global Sidebar Toggle + Card Icon Helpers
 * Handles desktop collapse (icon-only strip), mobile overlay, and injects toggle button.
 */

(function () {
    'use strict';

    const STORAGE_KEY = 'fc_sidebar_collapsed';

    /* ── Helpers ─────────────────────────────────────────────────── */
    function getSidebar() { return document.getElementById('sidebar'); }
    function getLayout() { return document.querySelector('.app-layout'); }
    function getToggleBtn() { return document.getElementById('sidebarToggleBtn'); }
    function isMobile() { return window.innerWidth <= 1024; }

    /* ── Wrap all nav-item text nodes in <span class="nav-label"> ── */
    /* This allows CSS to target and hide the text when collapsed     */
    function wrapNavLabels() {
        document.querySelectorAll('.nav-item').forEach(item => {
            // Walk child nodes and wrap text nodes
            Array.from(item.childNodes).forEach(node => {
                if (node.nodeType === Node.TEXT_NODE && node.textContent.trim()) {
                    const span = document.createElement('span');
                    span.className = 'nav-label';
                    span.textContent = node.textContent;
                    item.replaceChild(span, node);
                }
            });
        });

        // Also hide brand-text labels and section labels properly
        // (they are already in child elements, CSS handles them)
    }

    /* ── Apply collapsed/expanded state ─────────────────────────── */
    function applyCollapsed(collapsed) {
        const sidebar = getSidebar();
        const layout = getLayout();
        const btn = getToggleBtn();
        if (!sidebar) return;

        if (collapsed) {
            sidebar.classList.add('collapsed');
            layout && layout.classList.add('sidebar-collapsed-layout');
            if (btn) btn.title = 'Expand sidebar';
        } else {
            sidebar.classList.remove('collapsed');
            layout && layout.classList.remove('sidebar-collapsed-layout');
            if (btn) btn.title = 'Collapse sidebar';
        }
    }

    /* ── Toggle ──────────────────────────────────────────────────── */
    function toggleSidebarDesktop() {
        if (isMobile()) {
            const sidebar = getSidebar();
            if (sidebar) sidebar.classList.toggle('mobile-open');
            return;
        }
        const sidebar = getSidebar();
        if (!sidebar) return;
        const willCollapse = !sidebar.classList.contains('collapsed');
        applyCollapsed(willCollapse);
        try { localStorage.setItem(STORAGE_KEY, willCollapse ? '1' : '0'); } catch (e) { }
    }

    // Global aliases so onclick attributes work
    window.toggleSidebarDesktop = toggleSidebarDesktop;
    window.toggleSidebar = function () {
        if (isMobile()) {
            const sidebar = getSidebar();
            if (sidebar) sidebar.classList.toggle('mobile-open');
        } else {
            toggleSidebarDesktop();
        }
    };

    /* ── Inject hamburger button into topbar ─────────────────────── */
    function injectToggleButton() {
        const topbar = document.querySelector('.topbar');
        if (!topbar || document.getElementById('sidebarToggleBtn')) return;

        const btn = document.createElement('button');
        btn.id = 'sidebarToggleBtn';
        btn.className = 'sidebar-toggle-btn';
        btn.title = 'Collapse sidebar';
        btn.setAttribute('aria-label', 'Toggle sidebar');
        btn.onclick = toggleSidebarDesktop;
        btn.innerHTML = `
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none"
           stroke="currentColor" stroke-width="2.5" stroke-linecap="round">
        <line x1="3" y1="6"  x2="21" y2="6"/>
        <line x1="3" y1="12" x2="16" y2="12"/>
        <line x1="3" y1="18" x2="21" y2="18"/>
      </svg>`;

        // Insert at the very start of topbar
        topbar.insertBefore(btn, topbar.firstChild);

        // Hide old mobile-menu-btn (our button handles both)
        const old = document.getElementById('mobile-menu-btn');
        if (old) old.style.display = 'none';
    }

    /* ── Restore saved preference ────────────────────────────────── */
    function restoreState() {
        if (isMobile()) return;
        try {
            const saved = localStorage.getItem(STORAGE_KEY);
            if (saved === '1') applyCollapsed(true);
        } catch (e) { }
    }

    /* ── KPI accent helper ───────────────────────────────────────── */
    const KPI_COLORS = {
        blue: 'var(--color-primary)',
        green: 'var(--color-success)',
        amber: 'var(--color-warning)',
        red: 'var(--color-danger)',
        purple: 'var(--color-info)',
        indigo: '#6366F1',
        teal: '#0D9488',
        slate: '#64748B',
    };

    window.applyKpiAccentColors = function () {
        document.querySelectorAll('.kpi-card').forEach(card => {
            const icon = card.querySelector('.kpi-icon');
            if (!icon) return;
            for (const [cls, color] of Object.entries(KPI_COLORS)) {
                if (icon.classList.contains(cls)) {
                    card.style.borderLeftColor = color;
                    break;
                }
            }
        });
    };

    /* ── Init ────────────────────────────────────────────────────── */
    document.addEventListener('DOMContentLoaded', () => {
        wrapNavLabels();      // must run first so CSS can target .nav-label
        injectToggleButton();
        restoreState();
    });

})();
