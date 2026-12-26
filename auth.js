/**
 * Firebase Authentication & Firestore Service for বাইয়্যানা ড্রিম বাংলা স্টাডি পোর্টাল
 *
 * Syncs accounts across PC and Mobile using Firebase Auth (Anonymous session)
 * and Cloud Firestore (project: arabic-study-auth, database: arabic-study-db).
 */
(function (global) {
  "use strict";

  const FIREBASE_CONFIG = {
    apiKey: "AIzaSyC2z4EoYn2LFaNRIFpLQTHxS623fB-h8Ig",
    authDomain: "arabic-study-auth.firebaseapp.com",
    projectId: "arabic-study-auth",
    storageBucket: "arabic-study-auth.firebasestorage.app",
    messagingSenderId: "913494766561",
    appId: "1:913494766561:web:5887f159df145e1c6dd8a0"
  };

  const FIRESTORE_DATABASE_ID = "arabic-study-db";
  const USERS_COLLECTION = "portalUsers";
  const MOBILE_LOOKUPS_COLLECTION = "mobileLookups";
  const PROGRESS_SUBCOLLECTION = "lessonProgress";
  const SITE_CONFIG_COLLECTION = "siteConfig";
  const PUBLIC_CONFIG_DOC_ID = "public";
  const SESSION_KEY = "bayyinah_study_session_v1";
  const PROGRESS_CACHE_PREFIX = "bayyinah_progress_";

  const DEFAULT_SITE_CONFIG = {
    announcementEnabled: false,
    announcementTitle: "",
    announcementText: "",
    announcementType: "info",
    announcementLink: "",
    registrationOpen: true,
    maintenanceMode: false,
    maintenanceMessage: "",
    portalNotice: ""
  };

  let firebaseClientPromise = null;

  function isCloudEnabled() {
    return Boolean(FIREBASE_CONFIG.projectId && FIREBASE_CONFIG.apiKey);
  }

  async function getFirebaseClients() {
    if (!firebaseClientPromise) {
      firebaseClientPromise = (async () => {
        const [appMod, authMod, fsMod] = await Promise.all([
          import("https://www.gstatic.com/firebasejs/11.6.0/firebase-app.js"),
          import("https://www.gstatic.com/firebasejs/11.6.0/firebase-auth.js"),
          import("https://www.gstatic.com/firebasejs/11.6.0/firebase-firestore.js")
        ]);

        const existingApps = appMod.getApps();
        const app = existingApps.length > 0 ? existingApps[0] : appMod.initializeApp(FIREBASE_CONFIG);
        const auth = authMod.getAuth(app);
        const db = fsMod.getFirestore(app, FIRESTORE_DATABASE_ID);

        if (!auth.currentUser) {
          await authMod.signInAnonymously(auth);
        }

        return { app, auth, db, fsMod, authMod };
      })().catch((err) => {
        firebaseClientPromise = null;
        throw err;
      });
    }

    const clients = await firebaseClientPromise;
    if (!clients.auth.currentUser) {
      await clients.authMod.signInAnonymously(clients.auth);
    }
    return clients;
  }

  function mapFirebaseError(err, fallbackMsg) {
    if (!err) return fallbackMsg;
    const code = String(err.code || "");
    if (code === "unavailable" || code === "network-request-failed") {
      return "সার্ভারের সাথে সংযোগ করা যায়নি। ইন্টারনেট সংযোগ পরীক্ষা করে আবার চেষ্টা করুন।";
    }
    if (code === "permission-denied") {
      return "ডেটাবেস অনুমতি পাওয়া যায়নি।";
    }
    return err.message || fallbackMsg;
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

  const PBKDF2_ITERATIONS = 100000;
  const SESSION_TTL_REMEMBER_MS = 30 * 24 * 60 * 60 * 1000; // 30 days
  const SESSION_TTL_TEMP_MS = 24 * 60 * 60 * 1000; // 24 hours
  const LOGIN_GUARD_KEY = "bdb_login_guard_v1";
  const MAX_LOGIN_FAILS = 5;
  const LOGIN_COOLDOWN_MS = 30 * 1000;

  function generateSalt() {
    if (global.crypto && global.crypto.getRandomValues) {
      const bytes = new Uint8Array(16);
      global.crypto.getRandomValues(bytes);
      return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
    }
    throw new Error("নিরাপদ ব্রাউজার এনক্রিপশন (Web Crypto) পাওয়া যায়নি। অনুগ্রহ করে HTTPS বা আধুনিক ব্রাউজার ব্যবহার করুন।");
  }

  function bytesToHex(bytes) {
    return Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, "0")).join("");
  }

  function timingSafeEqual(a, b) {
    const s1 = String(a || "");
    const s2 = String(b || "");
    if (s1.length === 0 || s1.length !== s2.length) return false;
    let diff = 0;
    for (let i = 0; i < s1.length; i++) {
      diff |= s1.charCodeAt(i) ^ s2.charCodeAt(i);
    }
    return diff === 0;
  }

  async function hashLegacySha256(password, salt) {
    const payload = `${salt}:${password}`;
    if (global.crypto && global.crypto.subtle && global.TextEncoder) {
      const data = new TextEncoder().encode(payload);
      const digest = await global.crypto.subtle.digest("SHA-256", data);
      return bytesToHex(digest);
    }
    return "";
  }

  async function hashPassword(password, salt) {
    if (!(global.crypto && global.crypto.subtle && global.TextEncoder)) {
      throw new Error("নিরাপদ পাসওয়ার্ড এনক্রিপশন (Web Crypto) সাপোর্ট করছে না।");
    }
    const enc = new TextEncoder();
    const keyMaterial = await global.crypto.subtle.importKey(
      "raw",
      enc.encode(String(password || "")),
      "PBKDF2",
      false,
      ["deriveBits"]
    );
    const derivedBits = await global.crypto.subtle.deriveBits(
      {
        name: "PBKDF2",
        salt: enc.encode(String(salt || "")),
        iterations: PBKDF2_ITERATIONS,
        hash: "SHA-256"
      },
      keyMaterial,
      256
    );
    return bytesToHex(derivedBits);
  }

  function checkLoginCooldown() {
    try {
      const raw = global.sessionStorage.getItem(LOGIN_GUARD_KEY);
      if (!raw) return;
      const state = JSON.parse(raw);
      if (state && state.blockedUntil && Date.now() < state.blockedUntil) {
        const secs = Math.ceil((state.blockedUntil - Date.now()) / 1000);
        throw new Error(`অনেকবার ভুল পাসওয়ার্ড দেওয়া হয়েছে। অনুগ্রহ করে ${secs} সেকেন্ড পর আবার চেষ্টা করুন।`);
      }
    } catch (err) {
      if (err && err.message && err.message.includes("সেকেন্ড")) throw err;
    }
  }

  function recordLoginFailure() {
    try {
      const raw = global.sessionStorage.getItem(LOGIN_GUARD_KEY);
      const prev = raw ? JSON.parse(raw) : { count: 0, blockedUntil: 0 };
      const nextCount = (prev && typeof prev.count === "number" ? prev.count : 0) + 1;
      const blockedUntil = nextCount >= MAX_LOGIN_FAILS ? Date.now() + LOGIN_COOLDOWN_MS : 0;
      global.sessionStorage.setItem(LOGIN_GUARD_KEY, JSON.stringify({
        count: blockedUntil ? 0 : nextCount,
        blockedUntil
      }));
    } catch (_) {}
  }

  function clearLoginFailures() {
    try {
      global.sessionStorage.removeItem(LOGIN_GUARD_KEY);
    } catch (_) {}
  }

  async function loadPublicSiteConfig() {
    if (!isCloudEnabled()) return { ...DEFAULT_SITE_CONFIG };
    try {
      const [appMod, fsMod] = await Promise.all([
        import("https://www.gstatic.com/firebasejs/11.6.0/firebase-app.js"),
        import("https://www.gstatic.com/firebasejs/11.6.0/firebase-firestore.js")
      ]);
      const existingApps = appMod.getApps();
      const app = existingApps.length > 0 ? existingApps[0] : appMod.initializeApp(FIREBASE_CONFIG);
      const db = fsMod.getFirestore(app, FIRESTORE_DATABASE_ID);
      const snap = await fsMod.getDoc(fsMod.doc(db, SITE_CONFIG_COLLECTION, PUBLIC_CONFIG_DOC_ID));
      if (!snap.exists()) return { ...DEFAULT_SITE_CONFIG };
      const data = snap.data() || {};
      return {
        ...DEFAULT_SITE_CONFIG,
        ...data,
        registrationOpen: data.registrationOpen !== false,
        announcementEnabled: Boolean(data.announcementEnabled),
        maintenanceMode: Boolean(data.maintenanceMode)
      };
    } catch (e) {
      return { ...DEFAULT_SITE_CONFIG };
    }
  }

  function saveSession(user, remember) {
    const now = Date.now();
    const ttl = remember ? SESSION_TTL_REMEMBER_MS : SESSION_TTL_TEMP_MS;
    const session = {
      userId: user.id,
      fullName: user.fullName,
      username: user.username,
      mobile: user.mobile,
      loginAt: new Date(now).toISOString(),
      expiresAt: now + ttl,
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
      const loginTs = parsed.loginAt ? Date.parse(parsed.loginAt) : NaN;
      const ttl = parsed.remember ? SESSION_TTL_REMEMBER_MS : SESSION_TTL_TEMP_MS;
      const expiresAt = typeof parsed.expiresAt === "number"
        ? parsed.expiresAt
        : (Number.isFinite(loginTs) ? loginTs + ttl : 0);
      if (!expiresAt || Date.now() > expiresAt) {
        logout();
        return null;
      }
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

    if (cleanName.length < 2 || cleanName.length > 80) {
      throw new Error("অনুগ্রহ করে আপনার পূর্ণ নাম লিখুন (২–৮০ অক্ষর)।");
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

    try {
      const publicConfig = await loadPublicSiteConfig();
      if (publicConfig.registrationOpen === false) {
        throw new Error("নতুন শিক্ষার্থী নিবন্ধন বর্তমানে বন্ধ রয়েছে। প্রয়োজনে অ্যাডমিনের সাথে যোগাযোগ করুন।");
      }

      const { db, auth, fsMod } = await getFirebaseClients();
      const userRef = fsMod.doc(db, USERS_COLLECTION, cleanUser);
      const mobileRef = fsMod.doc(db, MOBILE_LOOKUPS_COLLECTION, cleanMobile);

      const [existingUser, existingMobile] = await Promise.all([
        fsMod.getDoc(userRef),
        fsMod.getDoc(mobileRef)
      ]);

      if (existingUser.exists()) {
        throw new Error("এই ইউজারনেমটি ইতোমধ্যে ব্যবহৃত হয়েছে। অন্য ইউজারনেম দিন।");
      }
      if (existingMobile.exists()) {
        throw new Error("এই মোবাইল নম্বরটি দিয়ে ইতোমধ্যে অ্যাকাউন্ট তৈরি করা আছে।");
      }

      const salt = generateSalt();
      const passwordHash = await hashPassword(rawPassword, salt);
      const now = new Date().toISOString();
      const userId = "usr_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 7);
      const ownerAuthUid = auth.currentUser.uid;

      const batch = fsMod.writeBatch(db);
      batch.set(userRef, {
        id: userId,
        fullName: cleanName,
        username: cleanUser,
        mobile: cleanMobile,
        salt,
        passwordHash,
        ownerAuthUid,
        createdAt: now,
        updatedAt: now
      });
      batch.set(mobileRef, {
        username: cleanUser,
        mobile: cleanMobile,
        ownerAuthUid,
        createdAt: now
      });

      await batch.commit();

      return saveSession({
        id: userId,
        fullName: cleanName,
        username: cleanUser,
        mobile: cleanMobile
      }, remember);
    } catch (err) {
      throw new Error(mapFirebaseError(err, "অ্যাকাউন্ট তৈরি করা যায়নি।"));
    }
  }

  async function login({ identifier, password, remember = true }) {
    checkLoginCooldown();
    const rawId = String(identifier || "").trim();
    const rawPassword = String(password || "");

    if (!rawId) {
      throw new Error("অনুগ্রহ করে আপনার Username অথবা Mobile No লিখুন।");
    }
    if (!rawPassword) {
      throw new Error("অনুগ্রহ করে পাসওয়ার্ড লিখুন।");
    }

    const normUser = normalizeUsername(rawId);
    const normMobile = normalizeMobile(rawId);

    try {
      const { db, fsMod } = await getFirebaseClients();
      let userSnap = null;

      if (isValidUsername(normUser)) {
        const directSnap = await fsMod.getDoc(fsMod.doc(db, USERS_COLLECTION, normUser));
        if (directSnap.exists()) {
          userSnap = directSnap;
        }
      }

      if (!userSnap && isValidMobile(normMobile)) {
        const lookupSnap = await fsMod.getDoc(fsMod.doc(db, MOBILE_LOOKUPS_COLLECTION, normMobile));
        if (lookupSnap.exists()) {
          const targetUsername = lookupSnap.data().username;
          if (targetUsername) {
            const byMobileSnap = await fsMod.getDoc(fsMod.doc(db, USERS_COLLECTION, targetUsername));
            if (byMobileSnap.exists()) {
              userSnap = byMobileSnap;
            }
          }
        }
      }

      if (!userSnap || !userSnap.exists()) {
        recordLoginFailure();
        throw new Error("এই Username বা Mobile No-এর কোনো অ্যাকাউন্ট পাওয়া যায়নি।");
      }

      const userData = userSnap.data();
      if (userData.status === "blocked") {
        const reason = userData.blockedReason ? ` কারণ: ${userData.blockedReason}` : "";
        throw new Error(`আপনার অ্যাকাউন্টটি সাময়িকভাবে স্থগিত করা হয়েছে।${reason}`);
      }

      const computedHash = await hashPassword(rawPassword, userData.salt);
      let passwordOk = timingSafeEqual(computedHash, userData.passwordHash);

      if (!passwordOk) {
        const legacyHash = await hashLegacySha256(rawPassword, userData.salt);
        if (timingSafeEqual(legacyHash, userData.passwordHash)) {
          passwordOk = true;
          // Silently upgrade legacy SHA-256 hash to PBKDF2-SHA256 in Firestore
          try {
            const newSalt = generateSalt();
            const newHash = await hashPassword(rawPassword, newSalt);
            fsMod.updateDoc(userSnap.ref, {
              salt: newSalt,
              passwordHash: newHash,
              updatedAt: new Date().toISOString()
            }).catch(() => {});
          } catch (_) {}
        }
      }

      if (!passwordOk) {
        recordLoginFailure();
        throw new Error("পাসওয়ার্ডটি সঠিক নয়। আবার চেষ্টা করুন।");
      }

      clearLoginFailures();
      return saveSession({
        id: userData.id,
        fullName: userData.fullName,
        username: userData.username,
        mobile: userData.mobile
      }, remember);
    } catch (err) {
      throw new Error(mapFirebaseError(err, "লগইন করা যায়নি।"));
    }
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

    try {
      const { db, fsMod } = await getFirebaseClients();
      const userRef = fsMod.doc(db, USERS_COLLECTION, cleanUser);
      const userSnap = await fsMod.getDoc(userRef);

      if (!userSnap.exists() || userSnap.data().mobile !== cleanMobile) {
        throw new Error("সংরক্ষিত অ্যাকাউন্টের সাথে Username ও Mobile No মিলেনি।");
      }
      if (userSnap.data().status === "blocked") {
        throw new Error("এই অ্যাকাউন্টটি স্থগিত রয়েছে। পাসওয়ার্ড পরিবর্তনের জন্য অ্যাডমিনের সাথে যোগাযোগ করুন।");
      }

      const salt = generateSalt();
      const passwordHash = await hashPassword(rawPassword, salt);
      const now = new Date().toISOString();

      await fsMod.updateDoc(userRef, {
        salt,
        passwordHash,
        updatedAt: now
      });

      return {
        username: cleanUser,
        fullName: userSnap.data().fullName
      };
    } catch (err) {
      throw new Error(mapFirebaseError(err, "পাসওয়ার্ড পরিবর্তন করা যায়নি।"));
    }
  }

  function getProgressCacheKey(username) {
    return `${PROGRESS_CACHE_PREFIX}${normalizeUsername(username)}_v1`;
  }

  function getLocalProgressMap(username) {
    const cleanUser = normalizeUsername(username);
    if (!cleanUser) return {};
    try {
      const raw = global.localStorage.getItem(getProgressCacheKey(cleanUser));
      const parsed = raw ? JSON.parse(raw) : {};
      return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
    } catch (e) {
      return {};
    }
  }

  function writeLocalProgressMap(username, map) {
    const cleanUser = normalizeUsername(username);
    if (!cleanUser) return;
    try {
      global.localStorage.setItem(getProgressCacheKey(cleanUser), JSON.stringify(map || {}));
    } catch (e) {}
  }

  function sanitizeProgressRecord(lessonId, record) {
    const cleanLessonId = String(lessonId || "").trim().slice(0, 80);
    const pct = Math.max(0, Math.min(100, Math.round(Number(record && record.percent) || 0)));
    const scrollPct = Math.max(0, Math.min(100, Math.round(Number(record && record.scrollPercent) || 0)));
    const manualCompleted = Boolean(record && record.manualCompleted);
    const completed = Boolean((record && record.completed) || manualCompleted || pct >= 100);
    const finalPct = completed ? 100 : pct;

    let appStateJson = "";
    if (record && typeof record.appStateJson === "string") {
      appStateJson = record.appStateJson;
    } else if (record && record.appState && typeof record.appState === "object") {
      try {
        appStateJson = JSON.stringify(record.appState);
      } catch (e) {
        appStateJson = "";
      }
    }
    if (appStateJson.length > 100000) {
      appStateJson = "";
    }

    const updatedAt = (record && typeof record.updatedAt === "string" && record.updatedAt)
      ? record.updatedAt
      : new Date().toISOString();

    return {
      lessonId: cleanLessonId,
      percent: finalPct,
      completed,
      manualCompleted,
      scrollPercent: scrollPct,
      appStateJson,
      updatedAt
    };
  }

  async function loadAllLessonProgress(username) {
    const cleanUser = normalizeUsername(username);
    if (!isValidUsername(cleanUser)) return {};

    const localMap = getLocalProgressMap(cleanUser);
    if (!isCloudEnabled()) return localMap;

    try {
      const { db, fsMod } = await getFirebaseClients();
      const colRef = fsMod.collection(db, USERS_COLLECTION, cleanUser, PROGRESS_SUBCOLLECTION);
      const snap = await fsMod.getDocs(colRef);

      const merged = { ...localMap };
      snap.forEach((docSnap) => {
        const data = docSnap.data();
        if (!data || !docSnap.id) return;
        const cleanRemote = sanitizeProgressRecord(docSnap.id, data);
        const existingLocal = merged[docSnap.id];
        if (!existingLocal || String(cleanRemote.updatedAt) >= String(existingLocal.updatedAt || "")) {
          merged[docSnap.id] = cleanRemote;
        }
      });

      writeLocalProgressMap(cleanUser, merged);
      return merged;
    } catch (e) {
      return localMap;
    }
  }

  async function saveLessonProgress(username, lessonId, record) {
    const cleanUser = normalizeUsername(username);
    const cleanLessonId = String(lessonId || "").trim();
    if (!isValidUsername(cleanUser) || !/^[a-zA-Z0-9._-]{1,80}$/.test(cleanLessonId)) {
      return null;
    }

    const sanitized = sanitizeProgressRecord(cleanLessonId, {
      ...record,
      updatedAt: new Date().toISOString()
    });

    const localMap = getLocalProgressMap(cleanUser);
    localMap[cleanLessonId] = sanitized;
    writeLocalProgressMap(cleanUser, localMap);

    if (isCloudEnabled()) {
      try {
        const { db, fsMod } = await getFirebaseClients();
        const docRef = fsMod.doc(db, USERS_COLLECTION, cleanUser, PROGRESS_SUBCOLLECTION, cleanLessonId);
        await fsMod.setDoc(docRef, sanitized);
      } catch (e) {
        // Keep local cache even if offline; will sync on next interaction
      }
    }

    return sanitized;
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

  async function verifySessionStatus(username) {
    const cleanUser = normalizeUsername(username);
    if (!isValidUsername(cleanUser) || !isCloudEnabled()) {
      return { valid: true, status: "active" };
    }
    try {
      const { db, fsMod } = await getFirebaseClients();
      const snap = await fsMod.getDoc(fsMod.doc(db, USERS_COLLECTION, cleanUser));
      if (!snap.exists()) {
        return { valid: false, status: "deleted", reason: "অ্যাকাউন্টটি আর সক্রিয় নেই।" };
      }
      const data = snap.data() || {};
      if (data.status === "blocked") {
        return {
          valid: false,
          status: "blocked",
          reason: data.blockedReason || "অ্যাডমিন কর্তৃক অ্যাকাউন্টটি সাময়িকভাবে স্থগিত করা হয়েছে।"
        };
      }
      return { valid: true, status: "active", fullName: data.fullName };
    } catch (e) {
      // Offline / network issue: keep user logged in rather than locking out falsely
      return { valid: true, status: "active" };
    }
  }

  global.AuthService = {
    FIREBASE_CONFIG,
    FIRESTORE_DATABASE_ID,
    isCloudEnabled,
    toEnglishDigits,
    normalizeUsername,
    normalizeMobile,
    generateSalt,
    hashPassword,
    loadPublicSiteConfig,
    verifySessionStatus,
    register,
    login,
    resetPassword,
    logout,
    getSession,
    getLocalProgressMap,
    loadAllLessonProgress,
    saveLessonProgress,
    getSafeRedirectUrl,
    requireAuth
  };
})(window);
