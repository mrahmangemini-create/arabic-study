#!/usr/bin/env node
/**
 * Automatically injects a self-contained "↺ রিসেট" (Reset) button into any
 * new lesson HTML file under lessons/ or tadabbur/ that does not already have
 * a built-in reset button. Idempotent: safe to run on every push.
 */
const fs = require("fs");
const path = require("path");

const TARGET_DIRS = ["lessons", "tadabbur"];

const ALREADY_HAS_RESET_RE = /id=["'](?:lesson-reset-btn|reset-all-btn|reset-progress-btn|btn-reset-drills|auto-lesson-reset-btn)["']|data-auto-reset=["']true["']/i;

const AUTO_RESET_SNIPPET = `
<!-- Auto-injected Reset Button (Added automatically for new lesson pages) -->
<div id="auto-lesson-reset-wrap" data-auto-reset="true" style="position:fixed;bottom:76px;right:14px;z-index:9990;">
  <button
    id="auto-lesson-reset-btn"
    type="button"
    aria-label="পাঠ রিসেট করে প্রথম থেকে শুরু করুন"
    title="পাঠ রিসেট করে প্রথম থেকে শুরু করুন"
    style="display:inline-flex;align-items:center;gap:6px;padding:8px 14px;border-radius:999px;border:1px solid rgba(190,18,60,0.35);background:rgba(255,255,255,0.94);color:#be123c;font-family:'Tiro Bangla',system-ui,sans-serif;font-size:13px;font-weight:700;cursor:pointer;box-shadow:0 4px 14px rgba(15,23,42,0.16);backdrop-filter:blur(6px);"
  >
    <span aria-hidden="true">↺</span>
    <span>রিসেট</span>
  </button>
</div>
<script>
(function () {
  if (window.__autoLessonResetInit) return;
  window.__autoLessonResetInit = true;
  var wrap = document.getElementById("auto-lesson-reset-wrap");
  var btn = document.getElementById("auto-lesson-reset-btn");
  if (!btn) return;

  // Hide floating duplicate when inside portal.html (portal topbar already has #resetLessonBtn)
  try {
    if (window.self !== window.top && window.parent && typeof window.parent.resetCurrentLesson === "function") {
      if (wrap) wrap.style.display = "none";
      return;
    }
  } catch (e) {}

  btn.addEventListener("click", function () {
    try {
      var scripts = Array.prototype.slice.call(document.querySelectorAll("script"));
      var prefixes = [];
      scripts.forEach(function (sc) {
        var txt = sc.textContent || "";
        var matches = txt.match(/(?:STORAGE_PREFIX|KEY_PREFIX|LS_PREFIX|PREFIX)\\s*=\\s*['"]([^'"]+)['"]/g) || [];
        matches.forEach(function (m) {
          var val = m.replace(/^[^'"]+['"]/, "").replace(/['"]$/, "");
          if (val && prefixes.indexOf(val) === -1) prefixes.push(val);
        });
      });
      if (prefixes.length > 0) {
        var toRemove = [];
        for (var i = 0; i < localStorage.length; i++) {
          var k = localStorage.key(i);
          if (!k) continue;
          for (var j = 0; j < prefixes.length; j++) {
            if (k.indexOf(prefixes[j]) === 0 && !/theme$/i.test(k)) {
              toRemove.push(k);
              break;
            }
          }
        }
        toRemove.forEach(function (k) { try { localStorage.removeItem(k); } catch (e) {} });
      }
      if (window.notebookAppApi && typeof window.notebookAppApi.setAppState === "function") {
        Promise.resolve(window.notebookAppApi.setAppState(null)).finally(function () {
          window.location.reload();
        });
        return;
      }
    } catch (e) {}
    window.location.reload();
  });
})();
</script>
`;

let modifiedCount = 0;

for (const dir of TARGET_DIRS) {
  if (!fs.existsSync(dir)) continue;
  const files = fs.readdirSync(dir).filter((f) => f.toLowerCase().endsWith(".html"));
  for (const file of files) {
    const filePath = path.join(dir, file);
    const html = fs.readFileSync(filePath, "utf8");
    if (ALREADY_HAS_RESET_RE.test(html)) continue;
    if (!/<\/body>/i.test(html)) continue;

    const updated = html.replace(/<\/body>/i, `${AUTO_RESET_SNIPPET}\n</body>`);
    if (updated !== html) {
      fs.writeFileSync(filePath, updated, "utf8");
      modifiedCount += 1;
      console.log(`Injected auto-reset into ${filePath}`);
    }
  }
}

console.log(`Auto-reset injection complete. Modified ${modifiedCount} file(s).`);
