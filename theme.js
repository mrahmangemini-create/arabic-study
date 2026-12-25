/* ==========================================================================
   বাইয়্যানা ড্রিম বাঙলা — Theme Toggle Helper (Light / Warm Dark Mode)
   Default: light (editorial parchment).
   Persists explicit user choice in localStorage under "bdb-theme" and syncs
   to same-origin lesson iframes (portal.html / sample.html).
   ========================================================================== */
(function () {
  const STORAGE_KEY = "bdb-theme";

  function readStoredTheme() {
    try {
      const value = localStorage.getItem(STORAGE_KEY);
      return value === "dark" || value === "light" ? value : "light";
    } catch (_) {
      return "light";
    }
  }

  function syncIframe(iframe, theme) {
    if (!iframe) return;
    try {
      const doc = iframe.contentDocument || (iframe.contentWindow && iframe.contentWindow.document);
      if (!doc || !doc.documentElement) return;
      doc.documentElement.dataset.theme = theme;
      const meta = doc.querySelector('meta[name="color-scheme"]');
      if (meta) {
        meta.setAttribute("content", theme);
      }
    } catch (_) {
      // Cross-origin or unloaded iframe; ignore safely.
    }
  }

  function syncAllIframes(theme) {
    const next = theme || document.documentElement.dataset.theme || "light";
    document.querySelectorAll("iframe").forEach((frame) => syncIframe(frame, next));
  }

  function applyTheme(theme) {
    const next = theme === "dark" ? "dark" : "light";
    document.documentElement.dataset.theme = next;
    const meta = document.querySelector('meta[name="color-scheme"]');
    if (meta) {
      meta.setAttribute("content", next);
    }
    syncButtons(next);
    syncAllIframes(next);
    return next;
  }

  function syncButtons(currentTheme) {
    const theme = currentTheme || document.documentElement.dataset.theme || "light";
    const isDark = theme === "dark";
    const label = isDark ? "দিনের থিম চালু করুন" : "রাতের থিম চালু করুন";
    document.querySelectorAll("[data-theme-toggle]").forEach((btn) => {
      btn.setAttribute("aria-pressed", String(isDark));
      btn.setAttribute("aria-label", label);
      btn.setAttribute("title", label);
    });
  }

  function setTheme(theme) {
    const next = applyTheme(theme);
    try {
      localStorage.setItem(STORAGE_KEY, next);
    } catch (_) {
      // Storage blocked — theme still applies for this session.
    }
    return next;
  }

  function toggleTheme() {
    const current = document.documentElement.dataset.theme === "dark" ? "dark" : "light";
    return setTheme(current === "dark" ? "light" : "dark");
  }

  function injectStandaloneFabIfNeeded() {
    const isTopWindow = window.self === window.top;
    if (!isTopWindow) return;
    if (document.querySelector("[data-theme-toggle]")) return;
    if (!document.querySelector('link[href$="lesson-theme.css"]')) return;

    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "lesson-theme-fab";
    btn.setAttribute("data-theme-toggle", "");
    btn.innerHTML =
      '<svg class="icon-moon" viewBox="0 0 24 24" aria-hidden="true"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>' +
      '<svg class="icon-sun" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M4.93 4.93l1.41 1.41m11.32 11.32 1.41 1.41M2 12h2m16 0h2M4.93 19.07l1.41-1.41m11.32-11.32 1.41-1.41"/></svg>';
    document.body.appendChild(btn);
    syncButtons();
  }

  function init() {
    applyTheme(readStoredTheme());
    injectStandaloneFabIfNeeded();

    document.querySelectorAll("iframe").forEach((frame) => {
      frame.addEventListener("load", () => syncIframe(frame, readStoredTheme()));
    });

    document.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-theme-toggle]");
      if (!btn) return;
      toggleTheme();
    });

    window.addEventListener("storage", (e) => {
      if (e.key === STORAGE_KEY) {
        applyTheme(e.newValue === "dark" ? "dark" : "light");
      }
    });
  }

  window.ThemeService = {
    get: () => document.documentElement.dataset.theme || readStoredTheme(),
    set: setTheme,
    toggle: toggleTheme,
    syncButtons,
    syncIframes: () => syncAllIframes(),
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init, { once: true });
  } else {
    init();
  }
})();
