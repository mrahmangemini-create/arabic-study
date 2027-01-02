#!/usr/bin/env node
/**
 * Permanently ensures every lesson HTML file under lessons/ and tadabbur/
 * has a proper viewport meta tag and a lightweight responsive + font guard so
 * content, Arabic typography, tables, media, and navigation render crisply on
 * mobile, tablet, and desktop. Idempotent: safe to run on every push.
 */
const fs = require("fs");
const path = require("path");

const TARGET_DIRS = ["lessons", "tadabbur"];
const GUARD_VERSION = "2";
const CURRENT_MARKER_RE = /<style\b[^>]*id=["']auto-lesson-responsive-guard["'][^>]*data-guard-version=["']2["'][^>]*>/i;
const OLD_GUARD_BLOCK_RE = /<style\b[^>]*id=["']auto-lesson-responsive-guard["'][^>]*>[\s\S]*?<\/style>/i;
const VIEWPORT_RE = /<meta\b[^>]*name=["']viewport["'][^>]*>/i;

const RESPONSIVE_STYLE = `<style id="auto-lesson-responsive-guard" data-auto-responsive="true" data-guard-version="${GUARD_VERSION}">
  @font-face {
    font-family: 'Noore Hidayat';
    src: url('/fonts/noorehidayat%20Regular.ttf') format('truetype');
    font-weight: 100 900;
    font-style: normal;
    font-display: swap;
  }
  html, body {
    max-width: 100%;
    overflow-x: hidden;
  }
  *, *::before, *::after {
    box-sizing: border-box;
  }
  img, video, canvas, iframe {
    max-width: 100%;
    height: auto;
  }
  svg {
    max-width: 100%;
  }
  p, li, h1, h2, h3, h4, blockquote, summary {
    overflow-wrap: break-word;
  }
  [lang="ar"], [dir="rtl"], .font-arabic, .arabic, .ayah-arabic, .arabic-verse, .arabic-ayah, .ar, .ar-lg {
    font-family: 'Noore Hidayat', 'Amiri', serif !important;
    font-weight: 400 !important;
    font-synthesis: none;
    -webkit-font-smoothing: antialiased;
    letter-spacing: 0;
    overflow-wrap: normal;
    word-break: normal;
  }
  pre, code {
    max-width: 100%;
    overflow-x: auto;
  }
  .table-wrap, .table-responsive, .overflow-x-auto {
    max-width: 100%;
    overflow-x: auto;
    -webkit-overflow-scrolling: touch;
  }
  #toastBox, #toast-box {
    pointer-events: none;
    max-width: calc(100vw - 24px);
  }
  #toastBox.show, #toast-box.show-toast {
    pointer-events: auto;
  }
  @media (max-width: 1024px) {
    header, footer, main, section, .container, .step-slide {
      max-width: 100%;
    }
    table {
      display: block;
      max-width: 100%;
      overflow-x: auto;
      -webkit-overflow-scrolling: touch;
    }
    button, a.btn, .nav-btn {
      touch-action: manipulation;
    }
  }
</style>`;

let modifiedCount = 0;

for (const dir of TARGET_DIRS) {
  if (!fs.existsSync(dir)) continue;
  const files = fs.readdirSync(dir).filter((f) => f.toLowerCase().endsWith(".html"));
  for (const file of files) {
    const filePath = path.join(dir, file);
    let html = fs.readFileSync(filePath, "utf8");
    let changed = false;

    if (!VIEWPORT_RE.test(html) && /<head\b[^>]*>/i.test(html)) {
      html = html.replace(
        /<head\b[^>]*>/i,
        (m) => `${m}\n  <meta name="viewport" content="width=device-width, initial-scale=1.0">`
      );
      changed = true;
    }

    if (!CURRENT_MARKER_RE.test(html)) {
      if (OLD_GUARD_BLOCK_RE.test(html)) {
        html = html.replace(OLD_GUARD_BLOCK_RE, RESPONSIVE_STYLE);
        changed = true;
      } else if (/<\/head>/i.test(html)) {
        html = html.replace(/<\/head>/i, `${RESPONSIVE_STYLE}\n</head>`);
        changed = true;
      } else if (/<\/body>/i.test(html)) {
        html = html.replace(/<\/body>/i, `${RESPONSIVE_STYLE}\n</body>`);
        changed = true;
      }
    }

    if (changed) {
      fs.writeFileSync(filePath, html, "utf8");
      modifiedCount += 1;
      console.log(`Updated guard v${GUARD_VERSION} in ${filePath}`);
    }
  }
}

console.log(`Auto-enhance complete. Modified ${modifiedCount} file(s).`);
