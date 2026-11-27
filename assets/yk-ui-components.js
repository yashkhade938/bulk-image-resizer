/**
 * YK PHOTO RESIZE 2.0 — UNIFIED UI COMPONENT LIBRARY
 * Provides accessible Toasts, Modals, Tooltips, and Status Badges.
 */

(function (root, factory) {
  if (typeof define === 'function' && define.amd) {
    define([], factory);
  } else if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.YK_UI = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // Ensure toast container exists
  function getToastContainer() {
    let container = document.getElementById('ykToastContainer');
    if (!container) {
      container = document.createElement('div');
      container.id = 'ykToastContainer';
      container.style.cssText = 'position:fixed;bottom:24px;right:24px;z-index:9999;display:flex;flex-direction:column;gap:10px;pointer-events:none;max-width:380px;width:calc(100% - 48px);';
      document.body.appendChild(container);
    }
    return container;
  }

  /**
   * Shows a floating dark-glass toast notification
   * @param {string} message - Message text
   * @param {'info'|'success'|'warning'|'error'} type - Toast type
   * @param {number} duration - Display time in ms
   */
  function toast(message, type, duration) {
    type = type || 'info';
    duration = duration || 3500;

    const container = getToastContainer();
    const el = document.createElement('div');
    el.className = 'yk-glass-elevated';
    el.style.cssText = 'pointer-events:auto;padding:12px 18px;display:flex;align-items:center;gap:12px;font-size:0.875rem;font-weight:500;color:#ffffff;border-radius:12px;opacity:0;transform:translateY(12px);transition:all 250ms cubic-bezier(0.16, 1, 0.3, 1);';

    let icon = 'info';
    let borderColor = 'rgba(255,255,255,0.15)';
    let iconColor = '#00f0ff';

    if (type === 'success') {
      icon = 'check_circle';
      borderColor = 'rgba(16, 185, 129, 0.4)';
      iconColor = '#10b981';
    } else if (type === 'error') {
      icon = 'error';
      borderColor = 'rgba(244, 63, 94, 0.4)';
      iconColor = '#f43f5e';
    } else if (type === 'warning') {
      icon = 'warning';
      borderColor = 'rgba(245, 158, 11, 0.4)';
      iconColor = '#f59e0b';
    }

    el.style.borderColor = borderColor;
    el.innerHTML = `
      <span class="material-symbols-outlined" style="color:${iconColor};font-size:20px;">${icon}</span>
      <div style="flex:1;line-height:1.4;">${escapeHtml(message)}</div>
    `;

    container.appendChild(el);

    // Trigger entrance animation
    requestAnimationFrame(() => {
      el.style.opacity = '1';
      el.style.transform = 'translateY(0)';
    });

    // Auto dismiss
    setTimeout(() => {
      el.style.opacity = '0';
      el.style.transform = 'translateY(-8px)';
      setTimeout(() => {
        if (el.parentNode) el.parentNode.removeChild(el);
      }, 250);
    }, duration);
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  return {
    toast: toast
  };
});
