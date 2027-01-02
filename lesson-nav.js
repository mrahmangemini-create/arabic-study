/**
 * Shared Sticky Side-by-Side Tab Controller for All Study Lessons
 * Converts every lesson's sections into sticky interactive tabs with
 * previous/next tab navigation, plus an optional toggle for full-page scroll.
 */
(function (global) {
  "use strict";

  const MODE_STORAGE_KEY = "bayyinah_lesson_tab_mode_v1";

  function toBn(n) {
    const d = ["০", "১", "২", "৩", "৪", "৫", "৬", "৭", "৮", "৯"];
    return String(n).replace(/\d/g, (ch) => d[Number(ch)]);
  }

  function cleanText(raw) {
    return String(raw || "").replace(/\s+/g, " ").trim();
  }

  function truncateLabel(text, maxLen = 30) {
    const s = cleanText(text);
    if (s.length <= maxLen) return s;
    return s.slice(0, maxLen - 1).trimEnd() + "…";
  }

  function getStoredMode() {
    try {
      const m = global.localStorage.getItem(MODE_STORAGE_KEY);
      return m === "scroll" ? "scroll" : "tabbed";
    } catch (e) {
      return "tabbed";
    }
  }

  function setStoredMode(mode) {
    try {
      global.localStorage.setItem(MODE_STORAGE_KEY, mode);
    } catch (e) {}
  }

  function extractSections(doc) {
    if (!doc || !doc.body) return [];

    const anchorLabels = new Map();
    doc.querySelectorAll('a[href^="#"]').forEach((a) => {
      if (a.classList.contains("skip-link")) return;
      const href = (a.getAttribute("href") || "").slice(1).trim();
      if (!href || /^(main|content|main-content|mainContent|top)$/i.test(href)) return;
      const lbl = cleanText(a.textContent);
      if (lbl && lbl.length >= 2 && lbl.length <= 60 && !anchorLabels.has(href)) {
        anchorLabels.set(href, lbl);
      }
    });

    const excludedSelector = [
      ".arch-grid",
      ".progress-strip",
      ".progress-banner",
      ".study-status-bar",
      ".hero",
      ".hero-block",
      ".hero-section",
      ".hero-card"
    ].join(", ");

    const candidates = Array.from(doc.querySelectorAll("main section, body > section, .container > section, section[id]"))
      .filter((sec) => {
        if (sec.hasAttribute("hidden") || sec.matches(excludedSelector)) return false;
        if (sec.closest("dialog, [hidden], header, footer")) return false;
        return Boolean(sec.querySelector("h2, h3") || (sec.id && anchorLabels.has(sec.id)));
      });

    const topSections = candidates.filter((sec) => !candidates.some((other) => other !== sec && sec.contains(other)));

    const items = [];
    const seenIds = new Set();

    topSections.forEach((sec, idx) => {
      let id = sec.id ? sec.id.trim() : "";
      if (!id) {
        id = `lesson-sec-${idx + 1}`;
        sec.id = id;
      }
      if (seenIds.has(id)) return;
      seenIds.add(id);

      const headingEl = sec.querySelector("h2, h3");
      const rawLabel = anchorLabels.get(id) || (headingEl ? cleanText(headingEl.textContent) : "");
      if (!rawLabel) return;

      items.push({
        id,
        el: sec,
        label: truncateLabel(rawLabel, 30),
        fullLabel: rawLabel
      });
    });

    if (items.length < 2) {
      items.length = 0;
      seenIds.clear();
      const headings = Array.from(doc.querySelectorAll("main h2, .container h2, body h2"))
        .filter((h) => !h.closest("dialog, [hidden], header, footer, .hero, .hero-section"));
      headings.forEach((h, idx) => {
        let targetEl = h.closest("[id]") || h;
        let id = targetEl.id ? targetEl.id.trim() : "";
        if (!id) {
          id = `lesson-sec-${idx + 1}`;
          h.id = id;
          targetEl = h;
        }
        if (seenIds.has(id)) return;
        seenIds.add(id);
        const rawLabel = anchorLabels.get(id) || cleanText(h.textContent);
        if (!rawLabel) return;
        items.push({
          id,
          el: targetEl,
          label: truncateLabel(rawLabel, 30),
          fullLabel: rawLabel
        });
      });
    }

    return items.map((item, idx) => {
      const hasLeadingNum = /^[০-৯0-9]+[\.\:\)]\s*/.test(item.label);
      return {
        ...item,
        displayLabel: hasLeadingNum ? item.label : `${toBn(idx + 1)}. ${item.label}`
      };
    });
  }

  function setupFadeFallback(scroller) {
    if (!scroller || CSS.supports("animation-timeline", "scroll()")) return null;
    const first = scroller.firstElementChild;
    const last = scroller.lastElementChild;
    if (!first || !last || typeof IntersectionObserver === "undefined") return null;

    const obs = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (entry.target === first) {
          scroller.classList.toggle("more-start", entry.intersectionRatio < 1);
        } else if (entry.target === last) {
          scroller.classList.toggle("more-end", entry.intersectionRatio < 1);
        }
      });
    }, { root: scroller, threshold: 1, rootMargin: "1px" });

    obs.observe(first);
    obs.observe(last);
    return () => obs.disconnect();
  }

  function ensureInjectedLessonStyles(doc) {
    if (doc.getElementById("portal-tab-mode-style")) return;
    const style = doc.createElement("style");
    style.id = "portal-tab-mode-style";
    style.textContent = `
      .portal-tab-hidden { display: none !important; }
      .portal-panel-pager {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
        margin: 24px auto 28px;
        padding: 14px 16px;
        max-width: 1060px;
        background: linear-gradient(135deg, #f0f9ff 0%, #f5f3ff 52%, #ecfdf5 100%);
        border: 1.5px solid #cbd5e1;
        border-radius: 16px;
        box-shadow: 0 6px 20px rgba(15, 23, 42, 0.08);
        font-family: 'Tiro Bangla', system-ui, sans-serif;
      }
      :root[data-theme="dark"] .portal-panel-pager {
        background: linear-gradient(135deg, #0f172a 0%, #131c2e 55%, #0d2229 100%);
        border-color: rgba(148, 163, 184, 0.28);
        box-shadow: 0 8px 24px rgba(0, 0, 0, 0.4);
      }
      .portal-pager-btn {
        min-height: 42px;
        padding: 8px 16px;
        border-radius: 999px;
        border: 1.5px solid #6ee7b7;
        background: #ffffff;
        color: #065f46;
        font-family: inherit;
        font-size: 13.5px;
        font-weight: 700;
        cursor: pointer;
        display: inline-flex;
        align-items: center;
        gap: 6px;
        box-shadow: 0 2px 6px rgba(4, 120, 87, 0.14);
      }
      :root[data-theme="dark"] .portal-pager-btn {
        background: #1a2438;
        border-color: rgba(52, 211, 153, 0.45);
        color: #a7f3d0;
      }
      .portal-pager-btn:hover:not(:disabled) {
        background: #047857;
        border-color: #047857;
        color: #ffffff;
      }
      .portal-pager-btn.is-primary {
        background: linear-gradient(135deg, #0369a1 0%, #1d4ed8 100%);
        border-color: #0369a1;
        color: #ffffff;
        box-shadow: 0 4px 12px rgba(3, 105, 161, 0.3);
      }
      .portal-pager-btn.is-primary:hover:not(:disabled) {
        background: linear-gradient(135deg, #0284c7 0%, #2563eb 100%);
        border-color: #0284c7;
        color: #ffffff;
      }
      .portal-pager-btn:disabled {
        opacity: 0.42;
        cursor: not-allowed;
      }
      .portal-pager-meta {
        font-size: 13px;
        font-weight: 700;
        color: #0c4a6e;
        background: #e0f2fe;
        border: 1px solid #bae6fd;
        padding: 4px 12px;
        border-radius: 999px;
      }
      :root[data-theme="dark"] .portal-pager-meta {
        color: #bae6fd;
        background: rgba(14, 165, 233, 0.2);
        border-color: rgba(56, 189, 248, 0.4);
      }
      @media (max-width: 640px) {
        .portal-panel-pager {
          margin-inline: 12px;
          padding: 12px;
        }
        .portal-pager-btn {
          flex: 1 1 auto;
          justify-content: center;
          font-size: 12.5px;
          padding: 8px 10px;
        }
        .portal-pager-meta {
          width: 100%;
          text-align: center;
          order: -1;
        }
      }
    `;
    (doc.head || doc.documentElement).appendChild(style);
  }

  function createController() {
    let activeCleanup = null;

    function reset(barEl) {
      if (activeCleanup) {
        activeCleanup();
        activeCleanup = null;
      }
      if (barEl) barEl.hidden = true;
    }

    function attach({ iframe, barEl, scrollerEl, modeBtnEl, prevTabBtnEl, nextTabBtnEl }) {
      reset(barEl);
      if (!iframe || !barEl || !scrollerEl) return;

      let win, doc;
      try {
        win = iframe.contentWindow;
        doc = iframe.contentDocument;
      } catch (e) {
        return;
      }
      if (!win || !doc || !doc.body) return;
      const isCustomNav = Boolean(doc.querySelector('[data-custom-nav="true"]') || doc.documentElement.dataset.customNav === "true");
      if (isCustomNav) {
        const stepSlides = Array.from(doc.querySelectorAll(".step-slide"));
        if (stepSlides.length < 2) {
          barEl.hidden = true;
          return;
        }
        if (modeBtnEl) modeBtnEl.hidden = true;

        const getActiveStepIdx = () => {
          const i = stepSlides.findIndex((s) => s.classList.contains("active"));
          return i >= 0 ? i : 0;
        };

        const jumpToStep = (idx) => {
          const dots = Array.from(doc.querySelectorAll("#dots-container button, #dotIndicators button"));
          if (dots[idx]) {
            dots[idx].click();
            return;
          }
          if (typeof win.goToStep === "function") {
            const firstStep = Number(stepSlides[0].dataset.step || 0);
            win.goToStep(firstStep === 1 ? idx + 1 : idx);
          }
        };

        scrollerEl.classList.remove("more-start", "more-end");
        scrollerEl.innerHTML = "";
        scrollerEl.setAttribute("role", "tablist");

        const stepBtns = stepSlides.map((slide, idx) => {
          const rawTitle = cleanText(slide.dataset.title || (slide.querySelector("h1, h2, h3") || {}).textContent || `ধাপ ${toBn(idx + 1)}`);
          const hasNum = /^[০-৯0-9]+[\.\:\)]\s*/.test(rawTitle);
          const displayLabel = truncateLabel(hasNum ? rawTitle : `${toBn(idx + 1)}. ${rawTitle}`, 30);
          const btn = document.createElement("button");
          btn.type = "button";
          btn.role = "tab";
          btn.className = "lesson-sec-tab";
          btn.textContent = displayLabel;
          btn.title = rawTitle;
          btn.setAttribute("aria-selected", "false");
          btn.addEventListener("click", () => jumpToStep(idx));
          scrollerEl.appendChild(btn);
          return btn;
        });

        const syncStepTabs = () => {
          const active = getActiveStepIdx();
          stepBtns.forEach((btn, i) => {
            const match = i === active;
            btn.classList.toggle("is-active", match);
            btn.setAttribute("aria-selected", String(match));
            if (match) {
              try { btn.scrollIntoView({ behavior: "smooth", block: "nearest", inline: "nearest" }); } catch (e) {}
            }
          });
          if (prevTabBtnEl) prevTabBtnEl.disabled = active <= 0;
          if (nextTabBtnEl) nextTabBtnEl.disabled = active >= stepSlides.length - 1;
        };

        if (prevTabBtnEl) {
          prevTabBtnEl.onclick = () => {
            const cur = getActiveStepIdx();
            if (cur > 0) jumpToStep(cur - 1);
          };
        }
        if (nextTabBtnEl) {
          nextTabBtnEl.onclick = () => {
            const cur = getActiveStepIdx();
            if (cur < stepSlides.length - 1) jumpToStep(cur + 1);
          };
        }

        const stepObs = typeof MutationObserver !== "undefined"
          ? new MutationObserver(() => syncStepTabs())
          : null;
        if (stepObs) {
          stepSlides.forEach((s) => stepObs.observe(s, { attributes: true, attributeFilter: ["class"] }));
        }

        const fadeCleanupCustom = setupFadeFallback(scrollerEl);
        barEl.hidden = false;
        syncStepTabs();

        activeCleanup = () => {
          if (stepObs) stepObs.disconnect();
          if (prevTabBtnEl) prevTabBtnEl.onclick = null;
          if (nextTabBtnEl) nextTabBtnEl.onclick = null;
          if (modeBtnEl) modeBtnEl.hidden = false;
          if (fadeCleanupCustom) fadeCleanupCustom();
        };
        return;
      }
      if (modeBtnEl) modeBtnEl.hidden = false;

      try {
        doc.documentElement.classList.add("in-study-portal");
      } catch (e) {}

      const sections = extractSections(doc);
      if (sections.length < 2) {
        barEl.hidden = true;
        return;
      }

      ensureInjectedLessonStyles(doc);

      const reducedMotion = Boolean(
        global.matchMedia && global.matchMedia("(prefers-reduced-motion: reduce)").matches
      );

      // Find intro/hero blocks (never hide progress bars or sticky lesson toolbars)
      const firstSecEl = sections[0].el;
      const heroBlocks = Array.from(
        doc.querySelectorAll(".hero, .hero-block, .hero-section, section.arch-grid, header.page-header, header.lesson-header")
      ).filter((el) => {
        if (el.matches(".sticky-header-shell, .study-topbar, .progress-strip, .progress-banner, .study-status-bar")) return false;
        if (el.contains(firstSecEl)) return false;
        return true;
      });

      // Remove stale injected pager if re-attaching
      const oldPager = doc.getElementById("portal-panel-pager");
      if (oldPager) oldPager.remove();

      const pagerNav = doc.createElement("nav");
      pagerNav.id = "portal-panel-pager";
      pagerNav.className = "portal-panel-pager";
      pagerNav.setAttribute("aria-label", "ট্যাব নেভিগেশন");

      const prevBtn = doc.createElement("button");
      prevBtn.type = "button";
      prevBtn.className = "portal-pager-btn";

      const metaSpan = doc.createElement("span");
      metaSpan.className = "portal-pager-meta";

      const nextBtn = doc.createElement("button");
      nextBtn.type = "button";
      nextBtn.className = "portal-pager-btn is-primary";

      pagerNav.append(prevBtn, metaSpan, nextBtn);

      let mode = getStoredMode();
      let activeIdx = 0;

      scrollerEl.classList.remove("more-start", "more-end");
      scrollerEl.innerHTML = "";
      scrollerEl.setAttribute("role", "tablist");

      const tabButtons = sections.map((sec, idx) => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.role = "tab";
        btn.className = "lesson-sec-tab";
        btn.id = `portal-sec-tab-${idx}`;
        btn.textContent = sec.displayLabel;
        btn.title = sec.fullLabel;
        btn.setAttribute("aria-selected", "false");
        btn.addEventListener("click", () => {
          if (mode === "tabbed") {
            activateTab(idx, true);
          } else {
            scrollToSectionInScrollMode(idx);
          }
        });
        scrollerEl.appendChild(btn);
        return btn;
      });

      function revealInside(el) {
        if (!el) return;
        if (el.classList && el.classList.contains("reveal")) {
          el.classList.add("is-visible");
        }
        el.querySelectorAll(".reveal").forEach((r) => r.classList.add("is-visible"));
      }

      function updateModeButton() {
        if (!modeBtnEl) return;
        if (mode === "tabbed") {
          modeBtnEl.textContent = "⊞ একপৃষ্ঠা";
          modeBtnEl.title = "সব অংশ একসাথে নিচে স্ক্রল করে দেখুন";
          modeBtnEl.setAttribute("aria-pressed", "false");
        } else {
          modeBtnEl.textContent = "📑 ট্যাব ভিউ";
          modeBtnEl.title = "পাশাপাশি ট্যাব আকারে দেখুন";
          modeBtnEl.setAttribute("aria-pressed", "true");
        }
      }

      function updateTabStripUI(idx, shouldScrollTab) {
        tabButtons.forEach((btn, i) => {
          const isMatch = i === idx;
          btn.classList.toggle("is-active", isMatch);
          btn.setAttribute("aria-selected", String(isMatch));
        });
        if (prevTabBtnEl) prevTabBtnEl.disabled = idx <= 0;
        if (nextTabBtnEl) nextTabBtnEl.disabled = idx >= sections.length - 1;
        if (shouldScrollTab && tabButtons[idx]) {
          try {
            tabButtons[idx].scrollIntoView({
              behavior: reducedMotion ? "auto" : "smooth",
              block: "nearest",
              inline: "nearest"
            });
          } catch (e) {}
        }
      }

      function updatePager(idx) {
        if (mode !== "tabbed") {
          pagerNav.classList.add("portal-tab-hidden");
          return;
        }
        pagerNav.classList.remove("portal-tab-hidden");

        const hasPrev = idx > 0;
        const hasNext = idx < sections.length - 1;

        prevBtn.disabled = !hasPrev;
        prevBtn.textContent = hasPrev ? `← ${sections[idx - 1].displayLabel}` : "← আগের ট্যাব";

        metaSpan.textContent = `অংশ ${toBn(idx + 1)} / ${toBn(sections.length)}`;

        nextBtn.textContent = hasNext
          ? `পরবর্তী: ${sections[idx + 1].displayLabel} →`
          : "↑ ১ম ট্যাবে ফিরুন";
      }

      function applyViewState(shouldScrollTop) {
        if (mode === "tabbed") {
          heroBlocks.forEach((h) => {
            h.classList.toggle("portal-tab-hidden", activeIdx !== 0);
          });

          sections.forEach((sec, i) => {
            const show = i === activeIdx;
            sec.el.classList.toggle("portal-tab-hidden", !show);
            if (show) {
              sec.el.removeAttribute("hidden");
              revealInside(sec.el);
            } else {
              sec.el.setAttribute("hidden", "");
            }
          });

          const activeSec = sections[activeIdx].el;
          if (activeSec.parentNode) {
            activeSec.parentNode.insertBefore(pagerNav, activeSec.nextSibling);
          }

          if (shouldScrollTop) {
            try {
              win.scrollTo({ top: 0, behavior: reducedMotion ? "auto" : "smooth" });
            } catch (e) {}
          }
        } else {
          heroBlocks.forEach((h) => h.classList.remove("portal-tab-hidden"));
          sections.forEach((sec) => {
            sec.el.classList.remove("portal-tab-hidden");
            sec.el.removeAttribute("hidden");
            revealInside(sec.el);
          });
        }

        updateTabStripUI(activeIdx, shouldScrollTop);
        updatePager(activeIdx);
        updateModeButton();
      }

      function activateTab(idx, shouldScrollTop = true) {
        if (idx < 0 || idx >= sections.length) return;
        activeIdx = idx;
        applyViewState(shouldScrollTop);
      }

      function scrollToSectionInScrollMode(idx) {
        const sec = sections[idx];
        if (!sec) return;
        activeIdx = idx;
        updateTabStripUI(idx, true);
        try {
          const stickyInside = doc.querySelector(".sticky-header-shell, .study-topbar, .study-status-bar, .sticky-bar");
          const topOffset = stickyInside ? Math.round(stickyInside.getBoundingClientRect().height) + 12 : 12;
          const y = sec.el.getBoundingClientRect().top + win.scrollY - topOffset;
          win.scrollTo({ top: Math.max(0, y), behavior: reducedMotion ? "auto" : "smooth" });
        } catch (e) {}
      }

      prevBtn.addEventListener("click", () => {
        if (activeIdx > 0) activateTab(activeIdx - 1, true);
      });

      nextBtn.addEventListener("click", () => {
        if (activeIdx < sections.length - 1) {
          activateTab(activeIdx + 1, true);
        } else {
          activateTab(0, true);
        }
      });

      // Intercept in-lesson anchor clicks (e.g. hero jump pills) so clicking jumps to that tab
      const onDocAnchorClick = (e) => {
        const a = e.target && e.target.closest ? e.target.closest('a[href^="#"]') : null;
        if (!a) return;
        const hrefId = (a.getAttribute("href") || "").slice(1).trim();
        const matchIdx = sections.findIndex((s) => s.id === hrefId);
        if (matchIdx >= 0) {
          e.preventDefault();
          if (mode === "tabbed") {
            activateTab(matchIdx, true);
          } else {
            scrollToSectionInScrollMode(matchIdx);
          }
        }
      };
      doc.addEventListener("click", onDocAnchorClick);

      const onTabKeydown = (e) => {
        if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
        const cur = tabButtons.indexOf(document.activeElement);
        if (cur === -1) return;
        e.preventDefault();
        const next = e.key === "ArrowRight"
          ? (cur + 1) % tabButtons.length
          : (cur - 1 + tabButtons.length) % tabButtons.length;
        tabButtons[next].focus();
        if (mode === "tabbed") activateTab(next, true);
        else scrollToSectionInScrollMode(next);
      };
      scrollerEl.addEventListener("keydown", onTabKeydown);

      const onModeToggle = () => {
        mode = mode === "tabbed" ? "scroll" : "tabbed";
        setStoredMode(mode);
        applyViewState(mode === "tabbed");
      };
      if (modeBtnEl) {
        modeBtnEl.onclick = onModeToggle;
      }
      if (prevTabBtnEl) {
        prevTabBtnEl.onclick = () => {
          if (activeIdx <= 0) return;
          if (mode === "tabbed") activateTab(activeIdx - 1, true);
          else scrollToSectionInScrollMode(activeIdx - 1);
        };
      }
      if (nextTabBtnEl) {
        nextTabBtnEl.onclick = () => {
          if (activeIdx >= sections.length - 1) return;
          if (mode === "tabbed") activateTab(activeIdx + 1, true);
          else scrollToSectionInScrollMode(activeIdx + 1);
        };
      }

      // Scrollspy only updates active tab automatically when in vertical scroll mode
      let spyRaf = null;
      const updateScrollSpy = () => {
        spyRaf = null;
        if (mode !== "scroll") return;
        const stickyInside = doc.querySelector(".sticky-header-shell, .study-topbar, .study-status-bar, .sticky-bar");
        const triggerLine = stickyInside ? Math.round(stickyInside.getBoundingClientRect().height) + 72 : 110;
        const scEl = doc.scrollingElement || doc.documentElement || doc.body;
        if (scEl && (win.scrollY + win.innerHeight) >= (scEl.scrollHeight - 24)) {
          const lastIdx = sections.length - 1;
          if (lastIdx !== activeIdx) {
            activeIdx = lastIdx;
            updateTabStripUI(lastIdx, true);
          }
          return;
        }
        let matchIdx = 0;
        sections.forEach((sec, i) => {
          if (sec.el.getBoundingClientRect().top <= triggerLine) matchIdx = i;
        });
        if (matchIdx !== activeIdx) {
          activeIdx = matchIdx;
          updateTabStripUI(matchIdx, true);
        }
      };

      const onWinScroll = () => {
        if (mode !== "scroll" || spyRaf) return;
        spyRaf = global.requestAnimationFrame(updateScrollSpy);
      };
      win.addEventListener("scroll", onWinScroll, { passive: true });

      const fadeCleanup = setupFadeFallback(scrollerEl);

      barEl.hidden = false;
      applyViewState(false);

      activeCleanup = () => {
        if (spyRaf) global.cancelAnimationFrame(spyRaf);
        try { win.removeEventListener("scroll", onWinScroll); } catch (e) {}
        try { doc.removeEventListener("click", onDocAnchorClick); } catch (e) {}
        try { scrollerEl.removeEventListener("keydown", onTabKeydown); } catch (e) {}
        if (modeBtnEl) modeBtnEl.onclick = null;
        if (prevTabBtnEl) prevTabBtnEl.onclick = null;
        if (nextTabBtnEl) nextTabBtnEl.onclick = null;
        if (fadeCleanup) fadeCleanup();
      };
    }

    return { attach, reset };
  }

  global.LessonSectionNav = { createController };
})(window);
