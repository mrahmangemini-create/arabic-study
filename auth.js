/**
 * Authentication Service for বাইয়্যানা ড্রিম বাংলা স্টাডি পোর্টাল
 *
 * Set APPS_SCRIPT_URL to your deployed Google Apps Script Web App URL
 * (from google-apps-script.gs) to enable cross-device login & registration
 * across PC and Mobile using your Google Sheet.
 * When APPS_SCRIPT_URL is empty, it falls back to browser localStorage.
 */
(function (global) {
  "use strict";

  const APPS_SCRIPT_URL = "";
  const USERS_KEY = "bayyinah_study_users_v1";
  const SESSION_KEY = "bayyinah_study_session_v1";

  function isCloudEnabled() {
    return Boolean(APPS_SCRIPT_URL && APPS_SCRIPT_URL.trim());
  }

  async function callAppsScript(payload) {
    let response;
    try {
      response = await global.fetch(APPS_SCRIPT_URL.trim(), {
        method: "POST",
        mode: "cors",
        redirect: "follow",
        headers: {
          "Content-Type": "text/plain;charset=utf-8"
        },
        body: JSON.stringify(payload)
      });
    } catch (networkErr) {
      throw new Error("সার্ভারের সাথে সংযোগ করা যায়নি। ইন্টারনেট সংযোগ পরীক্ষা করে আবার চেষ্টা করুন।");
    }

    if (!response.ok) {
      throw new Error(`সার্ভার ত্রুটি (${response.status})। একটু পর আবার চেষ্টা করুন।`);
    }

    let data;
    try {
      data = await response.json();
    } catch (parseErr) {
      throw new Error("সার্ভার থেকে সঠিক উত্তর পাওয়া যায়নি। Apps Script ডিপ্লয়মেন্ট ('Anyone') যাচাই করুন।");
    }

    if (!data || !data.ok) {
      throw new Error((data && data.error) || "অনুরোধ সম্পন্ন করা যায়নি।");
    }
    return data;
  }

  function toEnglishDigits(str) {
    const bn = "০১২৩৪৫৬৭৮৯";
    const ar = "٠١٢٣٤٥٦٧٨٩";
    return String(str || "").replace(/[০-৯٠-٩]/g, (ch) => {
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
    const cleaned = toEnglishDigits(raw).replace(/[\s\-().]/g, "").trim();
    if (!cleaned) return "";
    // Normalize Bangladesh country code (+8801XXXXXXXXX or 8801XXXXXXXXX -> 01XXXXXXXXX)
    const bdMatch = cleaned.match(/^(?:\+?88)(01\d{9})$/);
    if (bdMatch) return bdMatch[1];
    const bdShortMatch = cleaned.match(/^\+?88(1\d{9})$/);
    if (bdShortMatch) return "0" + bdShortMatch[1];
    return cleaned.replace(/^\+/, "");
  }

  function isValidUsername(username) {
    return /^[a-z0-9._-]{3,30}$/i.test(username);
  }

  function isValidMobile(mobile) {
    return /^\d{10,15}$/.test(mobile);
  }

  function generateSalt() {
    if (global.crypto && global.crypto.getRandomValues) {
      const bytes = new Uint8Array(16);
      global.crypto.getRandomValues(bytes);
      return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
    }
    return Math.random().toString(36).slice(2) + Date.now().toString(36);
  }

  async function hashPassword(password, salt) {
    const payload = `${salt}:${password}`;
    if (global.crypto && global.crypto.subtle && global.TextEncoder) {
      const data = new TextEncoder().encode(payload);
      const digest = await global.crypto.subtle.digest("SHA-256", data);
      return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
    }
    // Fallback only if crypto.subtle is unavailable (e.g., insecure file:// context)
    let h1 = 0xdeadbeef ^ payload.length;
    let h2 = 0x41c6ce57 ^ payload.length;
    for (let i = 0; i < payload.length; i++) {
      const ch = payload.charCodeAt(i);
      h1 = Math.imul(h1 ^ ch, 2654435761);
      h2 = Math.imul(h2 ^ ch, 1597334677);
    }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(16);
  }

  function readUsers() {
    try {
      const raw = global.localStorage.getItem(USERS_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch (e) {
      return [];
    }
  }

  function writeUsers(users) {
    global.localStorage.setItem(USERS_KEY, JSON.stringify(users));
  }

  function saveSession(user, remember) {
    const session = {
      userId: user.id,
      fullName: user.fullName,
      username: user.username,
      mobile: user.mobile,
      loginAt: new Date().toISOString(),
      remember: !!remember
    };
    const serialized = JSON.stringify(session);
    try {
      global.localStorage.removeItem(SESSION_KEY);
      global.sessionStorage.removeItem(SESSION_KEY);
      if (remember) {
        global.localStorage.setItem(SESSION_KEY, serialized);
      } else {
        global.sessionStorage.setItem(SESSION_KEY, serialized);
      }
    } catch (e) {}
    return session;
  }

  function getSession() {
    try {
      const raw = global.sessionStorage.getItem(SESSION_KEY) || global.localStorage.getItem(SESSION_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!parsed || !parsed.userId || !parsed.username) return null;
      return parsed;
    } catch (e) {
      return null;
    }
  }

  function logout() {
    try {
      global.localStorage.removeItem(SESSION_KEY);
      global.sessionStorage.removeItem(SESSION_KEY);
    } catch (e) {}
  }

  async function register({ fullName, username, mobile, password, remember = true }) {
    const cleanName = String(fullName || "").trim();
    const cleanUser = normalizeUsername(username);
    const cleanMobile = normalizeMobile(mobile);
    const rawPassword = String(password || "");

    if (cleanName.length < 2) {
      throw new Error("অনুগ্রহ করে আপনার পূর্ণ নাম লিখুন (কমপক্ষে ২ অক্ষর)।");
    }
    if (!isValidUsername(cleanUser)) {
      throw new Error("ইউজারনেম ৩–৩০ অক্ষরের হতে হবে (ইংরেজি অক্ষর, সংখ্যা, '.', '_' বা '-' ব্যবহার করুন)।");
    }
    if (!isValidMobile(cleanMobile)) {
      throw new Error("অনুগ্রহ করে সঠিক মোবাইল নম্বর লিখুন (যেমন: 017XXXXXXXX)।");
    }
    if (rawPassword.length < 6) {
      throw new Error("পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের হতে হবে।");
    }

    if (isCloudEnabled()) {
      const res = await callAppsScript({
        action: "register",
        fullName: cleanName,
        username: cleanUser,
        mobile: cleanMobile,
        password: rawPassword
      });
      return saveSession(res.user, remember);
    }

    const users = readUsers();
    if (users.some((u) => u.username === cleanUser)) {
      throw new Error("এই ইউজারনেমটি ইতোমধ্যে ব্যবহৃত হয়েছে। অন্য ইউজারনেম দিন।");
    }
    if (users.some((u) => u.mobile === cleanMobile)) {
      throw new Error("এই মোবাইল নম্বরটি দিয়ে ইতোমধ্যে অ্যাকাউন্ট তৈরি করা আছে।");
    }

    const salt = generateSalt();
    const passwordHash = await hashPassword(rawPassword, salt);
    const newUser = {
      id: "usr_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 7),
      fullName: cleanName,
      username: cleanUser,
      mobile: cleanMobile,
      salt,
      passwordHash,
      createdAt: new Date().toISOString()
    };

    users.push(newUser);
    writeUsers(users);
    return saveSession(newUser, remember);
  }

  async function login({ identifier, password, remember = true }) {
    const rawId = String(identifier || "").trim();
    const rawPassword = String(password || "");

    if (!rawId) {
      throw new Error("অনুগ্রহ করে আপনার Username অথবা Mobile No লিখুন।");
    }
    if (!rawPassword) {
      throw new Error("অনুগ্রহ করে পাসওয়ার্ড লিখুন।");
    }

    if (isCloudEnabled()) {
      const res = await callAppsScript({
        action: "login",
        identifier: rawId,
        password: rawPassword
      });
      return saveSession(res.user, remember);
    }

    const normUser = normalizeUsername(rawId);
    const normMobile = normalizeMobile(rawId);
    const users = readUsers();

    const matched = users.find((u) => {
      if (u.username === normUser) return true;
      if (isValidMobile(normMobile) && u.mobile === normMobile) return true;
      return false;
    });

    if (!matched) {
      throw new Error("এই Username বা Mobile No-এর কোনো অ্যাকাউন্ট পাওয়া যায়নি।");
    }

    const computedHash = await hashPassword(rawPassword, matched.salt);
    if (computedHash !== matched.passwordHash) {
      throw new Error("পাসওয়ার্ডটি সঠিক নয়। আবার চেষ্টা করুন।");
    }

    return saveSession(matched, remember);
  }

  async function resetPassword({ username, mobile, newPassword }) {
    const cleanUser = normalizeUsername(username);
    const cleanMobile = normalizeMobile(mobile);
    const rawPassword = String(newPassword || "");

    if (!isValidUsername(cleanUser)) {
      throw new Error("অনুগ্রহ করে আপনার সঠিক Username লিখুন।");
    }
    if (!isValidMobile(cleanMobile)) {
      throw new Error("অনুগ্রহ করে আপনার সঠিক Mobile No লিখুন (যেমন: 017XXXXXXXX)।");
    }
    if (rawPassword.length < 6) {
      throw new Error("নতুন পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের হতে হবে।");
    }

    if (isCloudEnabled()) {
      const res = await callAppsScript({
        action: "resetPassword",
        username: cleanUser,
        mobile: cleanMobile,
        newPassword: rawPassword
      });
      return res.user;
    }

    const users = readUsers();
    const userIndex = users.findIndex(
      (u) => u.username === cleanUser && u.mobile === cleanMobile
    );

    if (userIndex === -1) {
      throw new Error("এই ব্রাউজারে সংরক্ষিত অ্যাকাউন্টের সাথে Username ও Mobile No মিলেনি।");
    }

    const salt = generateSalt();
    const passwordHash = await hashPassword(rawPassword, salt);
    users[userIndex] = {
      ...users[userIndex],
      salt,
      passwordHash,
      updatedAt: new Date().toISOString()
    };
    writeUsers(users);

    return {
      username: users[userIndex].username,
      fullName: users[userIndex].fullName
    };
  }

  function getSafeRedirectUrl(fallback = "portal.html") {
    try {
      const params = new URLSearchParams(global.location.search);
      const next = params.get("next");
      if (next && /^[a-zA-Z0-9._\-\/#?=&]+$/.test(next) && !next.startsWith("//")) {
        return next;
      }
    } catch (e) {}
    return fallback;
  }

  function requireAuth(loginUrl = "index.html") {
    const session = getSession();
    if (session) return session;

    const currentTarget = "portal.html" + (global.location.hash || "");
    const sep = loginUrl.includes("?") ? "&" : "?";
    global.location.replace(`${loginUrl}${sep}next=${encodeURIComponent(currentTarget)}`);
    return null;
  }

  global.AuthService = {
    isCloudEnabled,
    toEnglishDigits,
    normalizeUsername,
    normalizeMobile,
    register,
    login,
    resetPassword,
    logout,
    getSession,
    getSafeRedirectUrl,
    requireAuth
  };
})(window);
