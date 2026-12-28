/* ==========================================================================
   আয়াতের গভীরে — Theme & Reading Font Scale Helper
   - Light / Warm Dark Mode ("bdb-theme")
   - Lesson Font Scale A- / 100% / A+ ("bdb-font-scale")
   Syncs both across same-origin lesson iframes (portal.html / sample.html)
   and provides floating controls on standalone lesson tabs.
   ========================================================================== */
(function () {
  const THEME_KEY = "bdb-theme";
  const SCALE_KEY = "bdb-font-scale";
  const SCALES = [0.9, 1, 1.15, 1.3];
  const BN_DIGITS = ["০", "১", "২", "৩", "৪", "৫", "৬", "৭", "৮", "৯"];

  function toBnPercent(scale) {
    const pct = Math.round(scale * 100);
    return String(pct).replace(/\d/g, (d) => BN_DIGITS[Number(d)]) + "%";
  }

  function normalizeScale(raw) {
    const num = Number(raw);
    if (!Number.isFinite(num)) return 1;
    let best = 1;
    let bestDiff = Infinity;
    for (const s of SCALES) {
      const diff = Math.abs(s - num);
      if (diff < bestDiff) {
        bestDiff = diff;
        best = s;
      }
    }
    return best;
  }

  function readStoredTheme() {
    try {
      const value = localStorage.getItem(THEME_KEY);
      return value === "dark" || value === "light" ? value : "light";
    } catch (_) {
      return "light";
    }
  }

  function readStoredScale() {
    try {
      const raw = localStorage.getItem(SCALE_KEY);
      return raw === null ? 1 : normalizeScale(raw);
    } catch (_) {
      return 1;
    }
  }

  function syncIframe(iframe, theme, scale) {
    if (!iframe) return;
    try {
      const doc = iframe.contentDocument || (iframe.contentWindow && iframe.contentWindow.document);
      if (!doc || !doc.documentElement) return;
      // Leave standalone/custom HTML pages completely untouched so their own theme/design wins.
      const usesPortalTheme = Boolean(doc.querySelector('link[href*="lesson-theme.css"]'));
      if (!usesPortalTheme || doc.documentElement.dataset.themeIsolated === "true") return;
      doc.documentElement.dataset.theme = theme;
      doc.documentElement.style.setProperty("--lesson-font-scale", String(scale));
      const meta = doc.querySelector('meta[name="color-scheme"]');
      if (meta) {
        meta.setAttribute("content", theme);
      }
    } catch (_) {
      // Cross-origin or unloaded iframe; ignore safely.
    }
  }

  function syncAllIframes(theme, scale) {
    const nextTheme = theme || document.documentElement.dataset.theme || "light";
    const nextScale = scale !== undefined ? scale : readStoredScale();
    document.querySelectorAll("iframe").forEach((frame) => syncIframe(frame, nextTheme, nextScale));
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

  function syncFontControls(currentScale) {
    const scale = normalizeScale(currentScale !== undefined ? currentScale : readStoredScale());
    const idx = SCALES.indexOf(scale);
    const label = toBnPercent(scale);
    document.querySelectorAll("[data-font-dec]").forEach((btn) => {
      btn.disabled = idx <= 0;
    });
    document.querySelectorAll("[data-font-inc]").forEach((btn) => {
      btn.disabled = idx >= SCALES.length - 1;
    });
    document.querySelectorAll("[data-font-label]").forEach((el) => {
      el.textContent = label;
    });
  }

  function applyTheme(theme) {
    const next = theme === "dark" ? "dark" : "light";
    document.documentElement.dataset.theme = next;
    const meta = document.querySelector('meta[name="color-scheme"]');
    if (meta) {
      meta.setAttribute("content", next);
    }
    syncButtons(next);
    syncAllIframes(next, readStoredScale());
    return next;
  }

  function applyFontScale(scale) {
    const next = normalizeScale(scale);
    document.documentElement.style.setProperty("--lesson-font-scale", String(next));
    syncFontControls(next);
    syncAllIframes(document.documentElement.dataset.theme || readStoredTheme(), next);
    return next;
  }

  function setTheme(theme) {
    const next = applyTheme(theme);
    try {
      localStorage.setItem(THEME_KEY, next);
    } catch (_) {}
    return next;
  }

  function setFontScale(scale) {
    const next = applyFontScale(scale);
    try {
      localStorage.setItem(SCALE_KEY, String(next));
    } catch (_) {}
    return next;
  }

  function stepFontScale(delta) {
    const current = readStoredScale();
    const idx = SCALES.indexOf(current);
    const nextIdx = Math.max(0, Math.min(SCALES.length - 1, idx + delta));
    return setFontScale(SCALES[nextIdx]);
  }

  function toggleTheme() {
    const current = document.documentElement.dataset.theme === "dark" ? "dark" : "light";
    return setTheme(current === "dark" ? "light" : "dark");
  }

  function injectStandaloneControlsIfNeeded() {
    const isTopWindow = window.self === window.top;
    if (!isTopWindow) return;
    if (document.querySelector("[data-theme-toggle]")) return;
    if (!document.querySelector('link[href*="lesson-theme.css"]')) return;

    const wrap = document.createElement("div");
    wrap.className = "lesson-floating-controls";

    const fontFab = document.createElement("div");
    fontFab.className = "lesson-font-fab";
    fontFab.setAttribute("role", "group");
    fontFab.setAttribute("aria-label", "পাঠের লেখার আকার");
    fontFab.innerHTML =
      '<button type="button" data-font-dec aria-label="লেখা ছোট করুন" title="লেখা ছোট করুন">A-</button>' +
      '<button type="button" data-font-inc aria-label="লেখা বড় করুন" title="লেখা বড় করুন">A+</button>';

    const themeBtn = document.createElement("button");
    themeBtn.type = "button";
    themeBtn.className = "lesson-theme-fab";
    themeBtn.setAttribute("data-theme-toggle", "");
    themeBtn.innerHTML =
      '<svg class="icon-moon" viewBox="0 0 24 24" aria-hidden="true"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>' +
      '<svg class="icon-sun" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M4.93 4.93l1.41 1.41m11.32 11.32 1.41 1.41M2 12h2m16 0h2M4.93 19.07l1.41-1.41m11.32-11.32 1.41-1.41"/></svg>';

    wrap.appendChild(fontFab);
    wrap.appendChild(themeBtn);
    document.body.appendChild(wrap);
    syncButtons();
    syncFontControls();
  }

  function injectLessonBackToTopIfNeeded() {
    if (!document.querySelector('link[href*="lesson-theme.css"]')) return;
    if (document.querySelector(".lesson-back-to-top")) return;

    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "lesson-back-to-top";
    btn.setAttribute("aria-label", "পাঠের উপরে ফিরুন");
    btn.setAttribute("title", "উপরে ফিরুন");
    btn.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M18 15l-6-6-6 6"/></svg>';

    const updateVisibility = () => {
      btn.classList.toggle("is-visible", window.scrollY > 320);
    };

    btn.addEventListener("click", () => {
      const reduced = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      window.scrollTo({ top: 0, behavior: reduced ? "auto" : "smooth" });
    });

    document.body.appendChild(btn);
    window.addEventListener("scroll", updateVisibility, { passive: true });
    updateVisibility();
  }

  let deferredInstallPrompt = null;

  function isStandaloneMode() {
    return (
      (window.matchMedia && window.matchMedia("(display-mode: standalone)").matches) ||
      window.navigator.standalone === true
    );
  }

  function syncInstallButtons() {
    const canInstall = Boolean(deferredInstallPrompt) && !isStandaloneMode();
    document.querySelectorAll("[data-pwa-install]").forEach((btn) => {
      btn.hidden = !canInstall;
    });
  }

  async function triggerInstallPrompt(btn) {
    if (!deferredInstallPrompt) return;
    const promptEvent = deferredInstallPrompt;
    if (btn) btn.disabled = true;
    try {
      await promptEvent.prompt();
      if (promptEvent.userChoice) {
        await promptEvent.userChoice.catch(() => null);
      }
    } catch {
      // Ignore user cancellation or browser prompt errors
    } finally {
      deferredInstallPrompt = null;
      if (btn) btn.disabled = false;
      syncInstallButtons();
    }
  }

  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    deferredInstallPrompt = e;
    syncInstallButtons();
  });

  window.addEventListener("appinstalled", () => {
    deferredInstallPrompt = null;
    syncInstallButtons();
  });

  function init() {
    const theme = readStoredTheme();
    const scale = readStoredScale();
    applyTheme(theme);
    applyFontScale(scale);
    injectStandaloneControlsIfNeeded();
    injectLessonBackToTopIfNeeded();
    syncInstallButtons();

    document.querySelectorAll("iframe").forEach((frame) => {
      frame.addEventListener("load", () => syncIframe(frame, readStoredTheme(), readStoredScale()));
    });

    document.addEventListener("click", (e) => {
      if (e.target.closest("[data-theme-toggle]")) {
        toggleTheme();
        return;
      }
      if (e.target.closest("[data-font-dec]")) {
        stepFontScale(-1);
        return;
      }
      if (e.target.closest("[data-font-inc]")) {
        stepFontScale(1);
        return;
      }
      if (e.target.closest("[data-font-reset]")) {
        setFontScale(1);
        return;
      }
      const installBtn = e.target.closest("[data-pwa-install]");
      if (installBtn) {
        triggerInstallPrompt(installBtn);
      }
    });

    window.addEventListener("storage", (e) => {
      if (e.key === THEME_KEY) {
        applyTheme(e.newValue === "dark" ? "dark" : "light");
      } else if (e.key === SCALE_KEY) {
        applyFontScale(e.newValue === null ? 1 : e.newValue);
      }
    });

    if (window.self === window.top && "serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => {});
    }
  }

  window.ThemeService = {
    get: () => document.documentElement.dataset.theme || readStoredTheme(),
    set: setTheme,
    toggle: toggleTheme,
    getFontScale: readStoredScale,
    setFontScale,
    syncButtons,
    syncFontControls,
    syncIframes: () => syncAllIframes(),
    canInstall: () => Boolean(deferredInstallPrompt) && !isStandaloneMode(),
    promptInstall: () => triggerInstallPrompt(null),
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init, { once: true });
  } else {
    init();
  }
})();
