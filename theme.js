/* ==========================================================================
   বাইয়্যানা ড্রিম বাঙলা — Theme Toggle Helper (Light / Warm Dark Mode)
   Default: light (matches existing lesson iframe parchment theme).
   Persists explicit user choice in localStorage under "bdb-theme".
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

  function applyTheme(theme) {
    const next = theme === "dark" ? "dark" : "light";
    document.documentElement.dataset.theme = next;
    const meta = document.querySelector('meta[name="color-scheme"]');
    if (meta) {
      meta.setAttribute("content", next);
    }
    syncButtons(next);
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

  function init() {
    applyTheme(readStoredTheme());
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
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init, { once: true });
  } else {
    init();
  }
})();
