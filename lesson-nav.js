/**
 * Shared Sticky Section Tabs & Scrollspy Navigation for Study Lessons
 * Works across all lesson HTML files inside portal.html and sample.html,
 * with edge scrollability fade hints and accessible keyboard/ARIA support.
 */
(function (global) {
  "use strict";

  function toBn(n) {
    const d = ["০", "১", "২", "৩", "৪", "৫", "৬", "৭", "৮", "৯"];
    return String(n).replace(/\d/g, (ch) => d[Number(ch)]);
  }

  function cleanText(raw) {
    return String(raw || "").replace(/\s+/g, " ").trim();
  }

  function truncateLabel(text, maxLen = 34) {
    const s = cleanText(text);
    if (s.length <= maxLen) return s;
    return s.slice(0, maxLen - 1).trimEnd() + "…";
  }

  function extractSections(doc) {
    if (!doc || !doc.body) return [];

    // Collect existing curated labels from in-page jump links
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

    const excludedSelector = ".progress-strip, .progress-banner, .study-status-bar, .hero, .hero-block, .hero-section, .hero-card";
    const candidates = Array.from(doc.querySelectorAll("main section, body > section, .container > section, section[id]"))
      .filter((sec) => {
        if (sec.hasAttribute("hidden") || sec.matches(excludedSelector)) return false;
        if (sec.closest("dialog, [hidden], header, footer")) return false;
        return Boolean(sec.querySelector("h2, h3") || (sec.id && anchorLabels.has(sec.id)));
      });

    // Deduplicate nested sections (keep top-most section)
    const topSections = candidates.filter((sec) => !candidates.some((other) => other !== sec && other.contains(sec)));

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
        label: truncateLabel(rawLabel, 34),
        fullLabel: rawLabel
      });
    });

    // Fallback for lessons structured with divs + h2 headings instead of <section>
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
          label: truncateLabel(rawLabel, 34),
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

  function createController() {
    let activeCleanup = null;

    function reset(barEl) {
      if (activeCleanup) {
        activeCleanup();
        activeCleanup = null;
      }
      if (barEl) barEl.hidden = true;
    }

    function attach({ iframe, barEl, scrollerEl }) {
      reset(barEl);
      if (!iframe || !barEl || !scrollerEl) return;

      let win, doc;
      try {
        win = iframe.contentWindow;
        doc = iframe.contentDocument;
      } catch (e) {
        return;
      }
      if (!win || !doc) return;

      const sections = extractSections(doc);
      if (sections.length === 0) {
        barEl.hidden = true;
        return;
      }

      const reducedMotion = Boolean(
        global.matchMedia && global.matchMedia("(prefers-reduced-motion: reduce)").matches
      );

      scrollerEl.classList.remove("more-start", "more-end");
      scrollerEl.innerHTML = "";

      const topBtn = document.createElement("button");
      topBtn.type = "button";
      topBtn.className = "lesson-sec-tab is-top-btn";
      topBtn.textContent = "↑ শুরু";
      topBtn.title = "পাঠের শুরুতে যান";
      topBtn.addEventListener("click", () => {
        try {
          win.scrollTo({ top: 0, behavior: reducedMotion ? "auto" : "smooth" });
        } catch (e) {}
      });
      scrollerEl.appendChild(topBtn);

      const tabButtons = new Map();
      let activeId = sections[0].id;
      let scrollLockUntil = 0;

      function setActiveTab(id, shouldScrollPill = true) {
        if (!id || !tabButtons.has(id)) return;
        activeId = id;
        tabButtons.forEach((btn, key) => {
          const isMatch = key === id;
          btn.classList.toggle("is-active", isMatch);
          btn.setAttribute("aria-current", isMatch ? "location" : "false");
        });
        if (shouldScrollPill) {
          const activeBtn = tabButtons.get(id);
          try {
            activeBtn.scrollIntoView({
              behavior: reducedMotion ? "auto" : "smooth",
              block: "nearest",
              inline: "nearest"
            });
          } catch (e) {}
        }
      }

      function scrollToSection(sec) {
        if (!sec || !sec.el) return;
        scrollLockUntil = Date.now() + 700;
        setActiveTab(sec.id, true);
        try {
          const stickyInside = doc.querySelector(".sticky-header-shell, .study-topbar, .study-status-bar, .sticky-bar");
          let topOffset = 14;
          if (stickyInside) {
            const pos = win.getComputedStyle(stickyInside).position;
            if (pos === "sticky" || pos === "fixed") {
              topOffset = Math.round(stickyInside.getBoundingClientRect().height) + 12;
            }
          }
          const y = sec.el.getBoundingClientRect().top + win.scrollY - topOffset;
          win.scrollTo({ top: Math.max(0, y), behavior: reducedMotion ? "auto" : "smooth" });
        } catch (e) {
          try { sec.el.scrollIntoView({ behavior: reducedMotion ? "auto" : "smooth", block: "start" }); } catch (e2) {}
        }
      }

      sections.forEach((sec) => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "lesson-sec-tab";
        btn.textContent = sec.displayLabel;
        btn.title = sec.fullLabel;
        btn.setAttribute("aria-current", "false");
        btn.addEventListener("click", () => scrollToSection(sec));
        tabButtons.set(sec.id, btn);
        scrollerEl.appendChild(btn);
      });

      barEl.hidden = false;
      setActiveTab(sections[0].id, false);

      // Scrollspy via scroll listener (reliable even inside nested scrolling iframes)
      let spyRaf = null;
      const updateScrollSpy = () => {
        spyRaf = null;
        if (Date.now() < scrollLockUntil) return;
        const stickyInside = doc.querySelector(".sticky-header-shell, .study-topbar, .study-status-bar, .sticky-bar");
        let triggerLine = 110;
        if (stickyInside) {
          const pos = win.getComputedStyle(stickyInside).position;
          if (pos === "sticky" || pos === "fixed") {
            triggerLine = Math.round(stickyInside.getBoundingClientRect().height) + 72;
          }
        }

        // If scrolled to the very bottom, highlight the final section (usually the Quiz!)
        const scEl = doc.scrollingElement || doc.documentElement || doc.body;
        if (scEl && (win.scrollY + win.innerHeight) >= (scEl.scrollHeight - 24)) {
          const lastSec = sections[sections.length - 1];
          if (lastSec && lastSec.id !== activeId) setActiveTab(lastSec.id, true);
          return;
        }

        let currentMatch = sections[0].id;
        for (const sec of sections) {
          const rect = sec.el.getBoundingClientRect();
          if (rect.top <= triggerLine) {
            currentMatch = sec.id;
          }
        }
        if (currentMatch !== activeId) {
          setActiveTab(currentMatch, true);
        }
      };

      const onWinScroll = () => {
        if (spyRaf) return;
        spyRaf = global.requestAnimationFrame(updateScrollSpy);
      };

      win.addEventListener("scroll", onWinScroll, { passive: true });
      const fadeCleanup = setupFadeFallback(scrollerEl);

      // Also notify iframe body it is embedded (clean CSS hook for standalone vs iframe topbar)
      try {
        doc.documentElement.classList.add("in-study-portal");
      } catch (e) {}

      activeCleanup = () => {
        if (spyRaf) global.cancelAnimationFrame(spyRaf);
        try { win.removeEventListener("scroll", onWinScroll); } catch (e) {}
        if (fadeCleanup) fadeCleanup();
      };
    }

    return { attach, reset };
  }

  global.LessonSectionNav = { createController };
})(window);
