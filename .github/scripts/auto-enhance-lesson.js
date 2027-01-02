#!/usr/bin/env node
/**
 * Permanently ensures every lesson HTML file under lessons/ and tadabbur/
 * has a proper viewport meta tag and a lightweight responsive CSS guard so
 * content, tables, media, and navigation never break on mobile or tablet.
 * Idempotent: safe to run on every push.
 */
const fs = require("fs");
const path = require("path");

const TARGET_DIRS = ["lessons", "tadabbur"];
const MARKER_RE = /id=["']auto-lesson-responsive-guard["']|data-auto-responsive=["']true["']/i;
const VIEWPORT_RE = /<meta\b[^>]*name=["']viewport["'][^>]*>/i;

const RESPONSIVE_STYLE = `
<style id="auto-lesson-responsive-guard" data-auto-responsive="true">
  @font-face {
    font-family: 'Noore Hidayat';
    src: url('/fonts/noorehidayat%20Regular.ttf') format('truetype');
    font-weight: 400;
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
  [lang="ar"], [dir="rtl"], .font-arabic, .arabic {
    font-family: 'Noore Hidayat', 'Amiri', serif;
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
</style>
`;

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

    if (!MARKER_RE.test(html)) {
      if (/<\/head>/i.test(html)) {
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
      console.log(`Enhanced responsive guard in ${filePath}`);
    }
  }
}

console.log(`Auto-responsive enhancement complete. Modified ${modifiedCount} file(s).`);
