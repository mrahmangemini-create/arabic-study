/**
 * Google Apps Script Backend for বাইয়্যানা ড্রিম বাঙলা স্টাডি পোর্টাল
 *
 * Setup:
 * 1. Create a Google Sheet in your Google Drive (e.g., "Arabic Study Users").
 * 2. Open Extensions -> Apps Script.
 * 3. Delete any existing code and paste this entire file.
 * 4. Click Deploy -> New deployment -> Select type: Web app.
 *    - Execute as: Me
 *    - Who has access: Anyone
 * 5. Copy the Web App URL (ends with /exec) and set APPS_SCRIPT_URL in auth.js.
 */

const SHEET_NAME = "Users";
const HEADERS = ["id", "fullName", "username", "mobile", "salt", "passwordHash", "createdAt", "updatedAt"];

function doGet() {
  return jsonResponse({
    ok: true,
    service: "bayyinah-study-auth",
    timestamp: new Date().toISOString()
  });
}

function doPost(e) {
  try {
    const rawBody = e && e.postData && e.postData.contents ? e.postData.contents : "{}";
    const payload = JSON.parse(rawBody);
    const action = String(payload.action || "").trim();

    if (action === "register") {
      return jsonResponse(handleRegister(payload));
    }
    if (action === "login") {
      return jsonResponse(handleLogin(payload));
    }
    if (action === "resetPassword") {
      return jsonResponse(handleResetPassword(payload));
    }

    return jsonResponse({ ok: false, error: "অজানা অনুরোধ (Invalid action)।" });
  } catch (err) {
    return jsonResponse({
      ok: false,
      error: (err && err.message) ? err.message : "সার্ভারে সমস্যা হয়েছে। একটু পর আবার চেষ্টা করুন।"
    });
  }
}

function jsonResponse(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function getUsersSheet() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = ss.getSheetByName(SHEET_NAME);
  if (!sheet) {
    sheet = ss.insertSheet(SHEET_NAME);
    sheet.appendRow(HEADERS);
    sheet.setFrozenRows(1);
    sheet.getRange("D:D").setNumberFormat("@");
  } else if (sheet.getLastRow() === 0) {
    sheet.appendRow(HEADERS);
    sheet.setFrozenRows(1);
    sheet.getRange("D:D").setNumberFormat("@");
  }
  return sheet;
}

function toEnglishDigits(str) {
  const bn = "০১২৩৪৫৬৭৮৯";
  const ar = "٠١٢٣٤٥٦٧٨٩";
  return String(str || "").replace(/[০-৯٠-٩]/g, function (ch) {
    const bnIdx = bn.indexOf(ch);
    if (bnIdx !== -1) return String(bnIdx);
    const arIdx = ar.indexOf(ch);
    if (arIdx !== -1) return String(arIdx);
    return ch;
  });
}

function normalizeUsername(raw) {
  return toEnglishDigits(raw).trim().toLowerCase();
}

function normalizeMobile(raw) {
  const cleaned = toEnglishDigits(raw).replace(/[\s\-().']/g, "").trim();
  if (!cleaned) return "";
  const bdMatch = cleaned.match(/^(?:\+?88)(01\d{9})$/);
  if (bdMatch) return bdMatch[1];
  const bdShortMatch = cleaned.match(/^\+?88(1\d{9})$/);
  if (bdShortMatch) return "0" + bdShortMatch[1];
  // Recover missing leading zero if Google Sheet previously stored 01XXXXXXXXX as number
  if (/^1\d{9}$/.test(cleaned)) return "0" + cleaned;
  return cleaned.replace(/^\+/, "");
}

function isValidUsername(username) {
  return /^[a-z0-9._-]{3,30}$/i.test(username);
}

function isValidMobile(mobile) {
  return /^\d{10,15}$/.test(mobile);
}

function generateSalt() {
  return Utilities.getUuid().replace(/-/g, "");
}

function hashPassword(password, salt) {
  const bytes = Utilities.computeDigest(
    Utilities.DigestAlgorithm.SHA_256,
    salt + ":" + password,
    Utilities.Charset.UTF_8
  );
  return bytes.map(function (b) {
    const unsigned = b < 0 ? b + 256 : b;
    return ("0" + unsigned.toString(16)).slice(-2);
  }).join("");
}

function readAllUsers(sheet) {
  const lastRow = sheet.getLastRow();
  if (lastRow <= 1) return [];
  const values = sheet.getRange(2, 1, lastRow - 1, HEADERS.length).getValues();
  return values.map(function (row, idx) {
    return {
      rowNumber: idx + 2,
      id: String(row[0] || ""),
      fullName: String(row[1] || ""),
      username: normalizeUsername(row[2]),
      mobile: normalizeMobile(row[3]),
      salt: String(row[4] || ""),
      passwordHash: String(row[5] || ""),
      createdAt: String(row[6] || ""),
      updatedAt: String(row[7] || "")
    };
  });
}

function handleRegister(payload) {
  const cleanName = String(payload.fullName || "").trim();
  const cleanUser = normalizeUsername(payload.username);
  const cleanMobile = normalizeMobile(payload.mobile);
  const rawPassword = String(payload.password || "");

  if (cleanName.length < 2) {
    return { ok: false, error: "অনুগ্রহ করে আপনার পূর্ণ নাম লিখুন (কমপক্ষে ২ অক্ষর)।" };
  }
  if (!isValidUsername(cleanUser)) {
    return { ok: false, error: "ইউজারনেম ৩–৩০ অক্ষরের হতে হবে (ইংরেজি অক্ষর, সংখ্যা, '.', '_' বা '-' ব্যবহার করুন)।" };
  }
  if (!isValidMobile(cleanMobile)) {
    return { ok: false, error: "অনুগ্রহ করে সঠিক মোবাইল নম্বর লিখুন (যেমন: 017XXXXXXXX)।" };
  }
  if (rawPassword.length < 6) {
    return { ok: false, error: "পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের হতে হবে।" };
  }

  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const sheet = getUsersSheet();
    const users = readAllUsers(sheet);

    if (users.some(function (u) { return u.username === cleanUser; })) {
      return { ok: false, error: "এই ইউজারনেমটি ইতোমধ্যে ব্যবহৃত হয়েছে। অন্য ইউজারনেম দিন।" };
    }
    if (users.some(function (u) { return u.mobile === cleanMobile; })) {
      return { ok: false, error: "এই মোবাইল নম্বরটি দিয়ে ইতোমধ্যে অ্যাকাউন্ট তৈরি করা আছে।" };
    }

    const salt = generateSalt();
    const passwordHash = hashPassword(rawPassword, salt);
    const now = new Date().toISOString();
    const userId = "usr_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 7);

    const newRowIndex = sheet.getLastRow() + 1;
    sheet.getRange(newRowIndex, 4).setNumberFormat("@");
    sheet.getRange(newRowIndex, 1, 1, HEADERS.length).setValues([[
      userId,
      cleanName,
      cleanUser,
      cleanMobile,
      salt,
      passwordHash,
      now,
      now
    ]]);

    return {
      ok: true,
      user: {
        id: userId,
        fullName: cleanName,
        username: cleanUser,
        mobile: cleanMobile
      }
    };
  } finally {
    lock.releaseLock();
  }
}

function handleLogin(payload) {
  const rawId = String(payload.identifier || "").trim();
  const rawPassword = String(payload.password || "");

  if (!rawId) {
    return { ok: false, error: "অনুগ্রহ করে আপনার Username অথবা Mobile No লিখুন।" };
  }
  if (!rawPassword) {
    return { ok: false, error: "অনুগ্রহ করে পাসওয়ার্ড লিখুন।" };
  }

  const normUser = normalizeUsername(rawId);
  const normMobile = normalizeMobile(rawId);
  const sheet = getUsersSheet();
  const users = readAllUsers(sheet);

  const matched = users.find(function (u) {
    if (u.username === normUser) return true;
    if (isValidMobile(normMobile) && u.mobile === normMobile) return true;
    return false;
  });

  if (!matched) {
    return { ok: false, error: "এই Username বা Mobile No-এর কোনো অ্যাকাউন্ট পাওয়া যায়নি।" };
  }

  const computedHash = hashPassword(rawPassword, matched.salt);
  if (computedHash !== matched.passwordHash) {
    return { ok: false, error: "পাসওয়ার্ডটি সঠিক নয়। আবার চেষ্টা করুন।" };
  }

  return {
    ok: true,
    user: {
      id: matched.id,
      fullName: matched.fullName,
      username: matched.username,
      mobile: matched.mobile
    }
  };
}

function handleResetPassword(payload) {
  const cleanUser = normalizeUsername(payload.username);
  const cleanMobile = normalizeMobile(payload.mobile);
  const rawPassword = String(payload.newPassword || "");

  if (!isValidUsername(cleanUser)) {
    return { ok: false, error: "অনুগ্রহ করে আপনার সঠিক Username লিখুন।" };
  }
  if (!isValidMobile(cleanMobile)) {
    return { ok: false, error: "অনুগ্রহ করে আপনার সঠিক Mobile No লিখুন (যেমন: 017XXXXXXXX)।" };
  }
  if (rawPassword.length < 6) {
    return { ok: false, error: "নতুন পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের হতে হবে।" };
  }

  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const sheet = getUsersSheet();
    const users = readAllUsers(sheet);

    const matched = users.find(function (u) {
      return u.username === cleanUser && u.mobile === cleanMobile;
    });

    if (!matched) {
      return { ok: false, error: "সংরক্ষিত অ্যাকাউন্টের সাথে Username ও Mobile No মিলেনি।" };
    }

    const salt = generateSalt();
    const passwordHash = hashPassword(rawPassword, salt);
    const now = new Date().toISOString();

    sheet.getRange(matched.rowNumber, 5).setValue(salt);
    sheet.getRange(matched.rowNumber, 6).setValue(passwordHash);
    sheet.getRange(matched.rowNumber, 8).setValue(now);

    return {
      ok: true,
      user: {
        id: matched.id,
        fullName: matched.fullName,
        username: matched.username,
        mobile: matched.mobile
      }
    };
  } finally {
    lock.releaseLock();
  }
}
