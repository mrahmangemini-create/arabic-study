/**
 * Super Admin Service for বাইয়্যানা ড্রিম বাঙলা স্টাডি পোর্টাল
 *
 * Uses Firebase Auth (Email/Password) for server-side verified Super Admin &
 * Staff Admin access backed by Firestore rules (arabic-study-db).
 * Works from any PC or Mobile device anywhere without needing local tokens.
 */
(function (global) {
  "use strict";

  const FIREBASE_CONFIG = (global.AuthService && global.AuthService.FIREBASE_CONFIG) || {
    apiKey: "AIzaSyC2z4EoYn2LFaNRIFpLQTHxS623fB-h8Ig",
    authDomain: "arabic-study-auth.firebaseapp.com",
    projectId: "arabic-study-auth",
    storageBucket: "arabic-study-auth.firebasestorage.app",
    messagingSenderId: "913494766561",
    appId: "1:913494766561:web:5887f159df145e1c6dd8a0"
  };

  const FIRESTORE_DATABASE_ID = (global.AuthService && global.AuthService.FIRESTORE_DATABASE_ID) || "arabic-study-db";
  const USERS_COLLECTION = "portalUsers";
  const MOBILE_LOOKUPS_COLLECTION = "mobileLookups";
  const PROGRESS_SUBCOLLECTION = "lessonProgress";
  const ADMIN_ROLES_COLLECTION = "adminRoles";
  const ADMIN_SECRETS_COLLECTION = "adminSecrets";
  const GITHUB_SECRET_DOC_ID = "github";
  const SITE_CONFIG_COLLECTION = "siteConfig";
  const PUBLIC_CONFIG_DOC_ID = "public";
  const AUDIT_LOGS_COLLECTION = "adminAuditLogs";

  const DEFAULT_REPO_OWNER = "mrahmangemini-create";
  const DEFAULT_REPO_NAME = "arabic-study";
  const DEFAULT_BRANCH = "main";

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

  let adminClientPromise = null;

  async function getAdminClients() {
    if (!adminClientPromise) {
      adminClientPromise = (async () => {
        const [appMod, authMod, fsMod] = await Promise.all([
          import("https://www.gstatic.com/firebasejs/11.6.0/firebase-app.js"),
          import("https://www.gstatic.com/firebasejs/11.6.0/firebase-auth.js"),
          import("https://www.gstatic.com/firebasejs/11.6.0/firebase-firestore.js")
        ]);
        const existingApps = appMod.getApps();
        const app = existingApps.length > 0 ? existingApps[0] : appMod.initializeApp(FIREBASE_CONFIG);
        const auth = authMod.getAuth(app);
        const db = fsMod.getFirestore(app, FIRESTORE_DATABASE_ID);
        return { app, auth, db, authMod, fsMod };
      })().catch((err) => {
        adminClientPromise = null;
        throw err;
      });
    }
    return adminClientPromise;
  }

  function normalizeEmail(email) {
    return String(email || "").trim().toLowerCase();
  }

  function isPasswordAuthUser(user) {
    if (!user || user.isAnonymous) return false;
    return Array.isArray(user.providerData) && user.providerData.some((p) => p && p.providerId === "password");
  }

  function mapAdminError(err, fallback) {
    if (!err) return fallback || "অপারেশনটি সম্পন্ন করা যায়নি।";
    const code = String(err.code || "");
    if (code === "auth/invalid-credential" || code === "auth/wrong-password" || code === "auth/user-not-found") {
      return "ইমেইল অথবা পাসওয়ার্ড সঠিক নয়।";
    }
    if (code === "auth/invalid-email") {
      return "অনুগ্রহ করে একটি সঠিক ইমেইল ঠিকানা লিখুন।";
    }
    if (code === "auth/too-many-requests") {
      return "অনেকবার ভুল চেষ্টা করা হয়েছে। কিছুক্ষণ পর আবার চেষ্টা করুন।";
    }
    if (code === "auth/operation-not-allowed") {
      return "Firebase Console-এ Email/Password লগইন চালু করা নেই। নিচের সেটআপ গাইড দেখুন।";
    }
    if (code === "auth/network-request-failed" || code === "unavailable") {
      return "ইন্টারনেট সংযোগ পাওয়া যায়নি। সংযোগ পরীক্ষা করে আবার চেষ্টা করুন।";
    }
    if (code === "permission-denied") {
      return "এই কাজের জন্য আপনার প্রয়োজনীয় অ্যাডমিন অনুমতি নেই (অথবা ইমেইল ভেরিফাই/রোল কনফিগার করা হয়নি)।";
    }
    return err.message || fallback || "একটি ত্রুটি ঘটেছে।";
  }

  async function readRoleDoc(db, fsMod, email) {
    const cleanEmail = normalizeEmail(email);
    if (!cleanEmail) return null;
    try {
      const snap = await fsMod.getDoc(fsMod.doc(db, ADMIN_ROLES_COLLECTION, cleanEmail));
      return snap.exists() ? { id: snap.id, ...snap.data() } : null;
    } catch (e) {
      return null;
    }
  }

  async function buildAuthState(user) {
    if (!user || !isPasswordAuthUser(user)) {
      return {
        signedIn: false,
        email: "",
        emailVerified: false,
        roleDoc: null,
        hasAccess: false,
        isSuperAdmin: false,
        permissions: { students: false, content: false, settings: false, roles: false }
      };
    }

    const { db, fsMod } = await getAdminClients();
    const email = normalizeEmail(user.email);
    const roleDoc = await readRoleDoc(db, fsMod, email);
    const isActive = Boolean(roleDoc && roleDoc.active === true);
    const isSuper = Boolean(isActive && roleDoc.role === "super_admin" && user.emailVerified);
    const perms = isSuper
      ? { students: true, content: true, settings: true, roles: true }
      : {
          students: Boolean(isActive && user.emailVerified && roleDoc.permissions && roleDoc.permissions.students),
          content: Boolean(isActive && user.emailVerified && roleDoc.permissions && roleDoc.permissions.content),
          settings: Boolean(isActive && user.emailVerified && roleDoc.permissions && roleDoc.permissions.settings),
          roles: Boolean(isActive && user.emailVerified && roleDoc.permissions && roleDoc.permissions.roles)
        };

    return {
      signedIn: true,
      uid: user.uid,
      email,
      emailVerified: Boolean(user.emailVerified),
      roleDoc,
      hasAccess: Boolean(isActive && user.emailVerified),
      isSuperAdmin: isSuper,
      permissions: perms
    };
  }

  async function subscribeAuthState(callback) {
    const { auth, authMod } = await getAdminClients();
    return authMod.onAuthStateChanged(auth, async (user) => {
      try {
        const state = await buildAuthState(user);
        callback(state);
      } catch (err) {
        callback({
          signedIn: false,
          email: "",
          emailVerified: false,
          roleDoc: null,
          hasAccess: false,
          isSuperAdmin: false,
          permissions: { students: false, content: false, settings: false, roles: false },
          error: mapAdminError(err)
        });
      }
    });
  }

  async function getCurrentAuthState() {
    const { auth } = await getAdminClients();
    return buildAuthState(auth.currentUser);
  }

  async function signIn(email, password) {
    const cleanEmail = normalizeEmail(email);
    const rawPassword = String(password || "");
    if (!cleanEmail || !rawPassword) {
      throw new Error("ইমেইল এবং পাসওয়ার্ড উভয়ই লিখুন।");
    }
    try {
      const { auth, authMod } = await getAdminClients();
      const cred = await authMod.signInWithEmailAndPassword(auth, cleanEmail, rawPassword);
      return buildAuthState(cred.user);
    } catch (err) {
      throw new Error(mapAdminError(err, "সুপার অ্যাডমিন লগইন করা যায়নি।"));
    }
  }

  async function registerFirstTimeAdmin(email, password) {
    const cleanEmail = normalizeEmail(email);
    const rawPassword = String(password || "");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      throw new Error("অনুগ্রহ করে একটি সঠিক ইমেইল ঠিকানা (যেমন Gmail) লিখুন।");
    }
    if (rawPassword.length < 6) {
      throw new Error("পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের হতে হবে।");
    }
    try {
      const { auth, authMod } = await getAdminClients();
      const cred = await authMod.createUserWithEmailAndPassword(auth, cleanEmail, rawPassword);
      try {
        await authMod.sendEmailVerification(cred.user);
      } catch (e) {}
      return buildAuthState(cred.user);
    } catch (err) {
      const code = String((err && err.code) || "");
      if (code === "auth/email-already-in-use") {
        throw new Error("এই ইমেইল দিয়ে আগেই পাসওয়ার্ড তৈরি করা আছে। 'প্রবেশ করুন (লগইন)' ট্যাবে গিয়ে লগইন করুন (ভুলে গেলে 'রিসেট লিংক পাঠান' চাপুন)।");
      }
      if (code === "auth/weak-password") {
        throw new Error("পাসওয়ার্ডটি আরও শক্তিশালী করুন (কমপক্ষে ৬ অক্ষর দিন)।");
      }
      throw new Error(mapAdminError(err, "প্রথমবার অ্যাকাউন্ট তৈরি করা যায়নি।"));
    }
  }

  async function signOutAdmin() {
    const { auth, authMod } = await getAdminClients();
    await authMod.signOut(auth);
  }

  async function sendVerificationEmail() {
    try {
      const { auth, authMod } = await getAdminClients();
      if (!auth.currentUser || !isPasswordAuthUser(auth.currentUser)) {
        throw new Error("আগে অ্যাডমিন ইমেইল দিয়ে লগইন করুন।");
      }
      await authMod.sendEmailVerification(auth.currentUser);
      return true;
    } catch (err) {
      throw new Error(mapAdminError(err, "ভেরিফিকেশন ইমেইল পাঠানো যায়নি।"));
    }
  }

  async function sendAdminPasswordReset(email) {
    const cleanEmail = normalizeEmail(email);
    if (!cleanEmail) {
      throw new Error("অনুগ্রহ করে আপনার অ্যাডমিন ইমেইল ঠিকানা লিখুন।");
    }
    try {
      const { auth, authMod } = await getAdminClients();
      await authMod.sendPasswordResetEmail(auth, cleanEmail);
      return true;
    } catch (err) {
      throw new Error(mapAdminError(err, "পাসওয়ার্ড রিসেট ইমেইল পাঠানো যায়নি।"));
    }
  }

  async function reloadAuthUser() {
    const { auth } = await getAdminClients();
    if (auth.currentUser) {
      await auth.currentUser.reload();
    }
    return buildAuthState(auth.currentUser);
  }

  async function logAction(action, target = "", details = "") {
    try {
      const { auth, db, fsMod } = await getAdminClients();
      if (!auth.currentUser || !isPasswordAuthUser(auth.currentUser) || !auth.currentUser.emailVerified) {
        return;
      }
      const actorEmail = normalizeEmail(auth.currentUser.email);
      const id = `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
      await fsMod.setDoc(fsMod.doc(db, AUDIT_LOGS_COLLECTION, id), {
        action: String(action || "").slice(0, 80),
        target: String(target || "").slice(0, 160),
        details: String(details || "").slice(0, 500),
        actorEmail,
        createdAt: new Date().toISOString()
      });
    } catch (e) {
      // Non-fatal: audit log failures should not break admin work
    }
  }

  async function listAuditLogs(limitCount = 60) {
    try {
      const { db, fsMod } = await getAdminClients();
      const snap = await fsMod.getDocs(fsMod.collection(db, AUDIT_LOGS_COLLECTION));
      const rows = [];
      snap.forEach((d) => rows.push({ id: d.id, ...d.data() }));
      rows.sort((a, b) => String(b.createdAt || "").localeCompare(String(a.createdAt || "")));
      return rows.slice(0, limitCount);
    } catch (err) {
      throw new Error(mapAdminError(err, "অডিট লগ লোড করা যায়নি।"));
    }
  }

  /* ==================== STUDENT MANAGEMENT ==================== */

  async function listStudents() {
    try {
      const { db, fsMod } = await getAdminClients();
      const snap = await fsMod.getDocs(fsMod.collection(db, USERS_COLLECTION));
      const rows = [];
      snap.forEach((d) => {
        const data = d.data() || {};
        rows.push({
          username: d.id,
          id: data.id || "",
          fullName: data.fullName || d.id,
          mobile: data.mobile || "",
          status: data.status === "blocked" ? "blocked" : "active",
          blockedReason: data.blockedReason || "",
          adminNote: data.adminNote || "",
          createdAt: data.createdAt || "",
          updatedAt: data.updatedAt || "",
          salt: data.salt || "",
          passwordHash: data.passwordHash || "",
          ownerAuthUid: data.ownerAuthUid || ""
        });
      });
      rows.sort((a, b) => String(b.createdAt || "").localeCompare(String(a.createdAt || "")));
      return rows;
    } catch (err) {
      throw new Error(mapAdminError(err, "শিক্ষার্থীদের তালিকা লোড করা যায়নি।"));
    }
  }

  async function loadStudentProgress(username) {
    try {
      const { db, fsMod } = await getAdminClients();
      const snap = await fsMod.getDocs(
        fsMod.collection(db, USERS_COLLECTION, username, PROGRESS_SUBCOLLECTION)
      );
      const map = {};
      snap.forEach((d) => {
        map[d.id] = { lessonId: d.id, ...d.data() };
      });
      return map;
    } catch (err) {
      throw new Error(mapAdminError(err, "শিক্ষার্থীর অগ্রগতি লোড করা যায়নি।"));
    }
  }

  async function updateStudent(username, updates) {
    try {
      const { db, fsMod } = await getAdminClients();
      const cleanName = String(updates.fullName || "").trim();
      if (cleanName.length < 2 || cleanName.length > 80) {
        throw new Error("পূর্ণ নাম ২–৮০ অক্ষরের মধ্যে হতে হবে।");
      }
      const nextStatus = updates.status === "blocked" ? "blocked" : "active";
      const payload = {
        fullName: cleanName,
        status: nextStatus,
        blockedReason: nextStatus === "blocked" ? String(updates.blockedReason || "").trim().slice(0, 300) : "",
        adminNote: String(updates.adminNote || "").trim().slice(0, 300),
        updatedAt: new Date().toISOString()
      };
      await fsMod.updateDoc(fsMod.doc(db, USERS_COLLECTION, username), payload);
      await logAction(
        nextStatus === "blocked" ? "STUDENT_BLOCKED" : "STUDENT_UPDATED",
        username,
        `${cleanName} (${nextStatus})`
      );
      return payload;
    } catch (err) {
      throw new Error(mapAdminError(err, "শিক্ষার্থীর তথ্য আপডেট করা যায়নি।"));
    }
  }

  async function resetStudentPassword(username, newPassword) {
    const raw = String(newPassword || "");
    if (raw.length < 6) {
      throw new Error("নতুন পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের হতে হবে।");
    }
    try {
      const { db, fsMod } = await getAdminClients();
      const salt = global.AuthService.generateSalt();
      const passwordHash = await global.AuthService.hashPassword(raw, salt);
      const updatedAt = new Date().toISOString();
      await fsMod.updateDoc(fsMod.doc(db, USERS_COLLECTION, username), {
        salt,
        passwordHash,
        updatedAt
      });
      await logAction("STUDENT_PASSWORD_RESET", username, "অ্যাডমিন কর্তৃক পাসওয়ার্ড রিসেট করা হয়েছে");
      return true;
    } catch (err) {
      throw new Error(mapAdminError(err, "পাসওয়ার্ড রিসেট করা যায়নি।"));
    }
  }

  async function deleteStudent(username, mobile) {
    try {
      const { db, fsMod } = await getAdminClients();
      const progSnap = await fsMod.getDocs(
        fsMod.collection(db, USERS_COLLECTION, username, PROGRESS_SUBCOLLECTION)
      );
      const docsToDelete = [];
      progSnap.forEach((d) => docsToDelete.push(d.ref));

      // Commit in chunks safely below Firestore's 500-write batch limit
      for (let i = 0; i < docsToDelete.length; i += 400) {
        const batch = fsMod.writeBatch(db);
        docsToDelete.slice(i, i + 400).forEach((ref) => batch.delete(ref));
        await batch.commit();
      }

      const mainBatch = fsMod.writeBatch(db);
      mainBatch.delete(fsMod.doc(db, USERS_COLLECTION, username));
      if (mobile) {
        mainBatch.delete(fsMod.doc(db, MOBILE_LOOKUPS_COLLECTION, String(mobile)));
      }
      await mainBatch.commit();

      await logAction("STUDENT_DELETED", username, `মোবাইল: ${mobile || "—"} ও ${docsToDelete.length}টি প্রগ্রেস রেকর্ড ডিলিট`);
      return true;
    } catch (err) {
      throw new Error(mapAdminError(err, "শিক্ষার্থী ডিলিট করা যায়নি।"));
    }
  }

  async function resetStudentProgress(username) {
    try {
      const { db, fsMod } = await getAdminClients();
      const progSnap = await fsMod.getDocs(
        fsMod.collection(db, USERS_COLLECTION, username, PROGRESS_SUBCOLLECTION)
      );
      const refs = [];
      progSnap.forEach((d) => refs.push(d.ref));
      for (let i = 0; i < refs.length; i += 400) {
        const batch = fsMod.writeBatch(db);
        refs.slice(i, i + 400).forEach((ref) => batch.delete(ref));
        await batch.commit();
      }
      await logAction("STUDENT_PROGRESS_RESET", username, `${refs.length}টি পাঠের অগ্রগতি রিসেট করা হয়েছে`);
      return refs.length;
    } catch (err) {
      throw new Error(mapAdminError(err, "শিক্ষার্থীর অগ্রগতি রিসেট করা যায়নি।"));
    }
  }

  /* ==================== SITE CONFIG & ANNOUNCEMENTS ==================== */

  async function loadSiteConfig() {
    try {
      const { db, fsMod } = await getAdminClients();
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
    } catch (err) {
      throw new Error(mapAdminError(err, "সাইট সেটিংস লোড করা যায়নি।"));
    }
  }

  async function saveSiteConfig(config) {
    try {
      const { auth, db, fsMod } = await getAdminClients();
      const actorEmail = normalizeEmail(auth.currentUser && auth.currentUser.email);
      const linkVal = String(config.announcementLink || "").trim().slice(0, 300);
      if (linkVal && !/^(https?:\/\/|[a-zA-Z0-9._\-\/#?=&]+$)/.test(linkVal)) {
        throw new Error("লিংকটি অবশ্যই https://, http:// অথবা সঠিক পেইজের নাম হতে হবে।");
      }
      if (linkVal.startsWith("//") || /^javascript:/i.test(linkVal)) {
        throw new Error("নিরাপত্তাজনিত কারণে এই লিংকটি গ্রহণযোগ্য নয়।");
      }
      const typeVal = ["info", "success", "warning"].includes(config.announcementType)
        ? config.announcementType
        : "info";

      const payload = {
        announcementEnabled: Boolean(config.announcementEnabled),
        announcementTitle: String(config.announcementTitle || "").trim().slice(0, 120),
        announcementText: String(config.announcementText || "").trim().slice(0, 600),
        announcementType: typeVal,
        announcementLink: linkVal,
        registrationOpen: Boolean(config.registrationOpen),
        maintenanceMode: Boolean(config.maintenanceMode),
        maintenanceMessage: String(config.maintenanceMessage || "").trim().slice(0, 500),
        portalNotice: String(config.portalNotice || "").trim().slice(0, 400),
        updatedAt: new Date().toISOString(),
        updatedBy: actorEmail
      };

      if (Array.isArray(config.faqItems)) {
        payload.faqItems = config.faqItems
          .map((item) => ({
            q: String((item && item.q) || "").trim().slice(0, 240),
            a: String((item && item.a) || "").trim().slice(0, 1200)
          }))
          .filter((item) => item.q && item.a)
          .slice(0, 30);
      }

      await fsMod.setDoc(fsMod.doc(db, SITE_CONFIG_COLLECTION, PUBLIC_CONFIG_DOC_ID), payload, { merge: true });
      await logAction(
        "SITE_CONFIG_UPDATED",
        "siteConfig/public",
        `রেজিস্ট্রেশন: ${payload.registrationOpen ? "চালু" : "বন্ধ"}, নোটিশ: ${payload.announcementEnabled ? "চালু" : "বন্ধ"}, মেইনটেন্যান্স: ${payload.maintenanceMode ? "চালু" : "বন্ধ"}${Array.isArray(payload.faqItems) ? `, FAQ: ${payload.faqItems.length}টি` : ""}`
      );
      return payload;
    } catch (err) {
      throw new Error(mapAdminError(err, "সাইট সেটিংস সেভ করা যায়নি।"));
    }
  }

  /* ==================== ADMIN ROLES MANAGEMENT ==================== */

  async function listAdminRoles() {
    try {
      const { db, fsMod } = await getAdminClients();
      const snap = await fsMod.getDocs(fsMod.collection(db, ADMIN_ROLES_COLLECTION));
      const rows = [];
      snap.forEach((d) => rows.push({ id: d.id, ...d.data() }));
      rows.sort((a, b) => {
        if (a.role === "super_admin" && b.role !== "super_admin") return -1;
        if (b.role === "super_admin" && a.role !== "super_admin") return 1;
        return String(a.email || "").localeCompare(String(b.email || ""));
      });
      return rows;
    } catch (err) {
      throw new Error(mapAdminError(err, "অ্যাডমিন রোল তালিকা লোড করা যায়নি।"));
    }
  }

  async function saveAdminRole({ email, displayName, role, permissions, active }, isNew = false) {
    const cleanEmail = normalizeEmail(email);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      throw new Error("সঠিক ইমেইল ঠিকানা দিন।");
    }
    const cleanName = String(displayName || "").trim();
    if (!cleanName || cleanName.length > 80) {
      throw new Error("নাম ১–৮০ অক্ষরের মধ্যে হতে হবে।");
    }
    const validRole = ["super_admin", "admin", "editor"].includes(role) ? role : "editor";
    const normalizedPerms = validRole === "super_admin"
      ? { students: true, content: true, settings: true, roles: true }
      : {
          students: Boolean(permissions && permissions.students),
          content: Boolean(permissions && permissions.content),
          settings: Boolean(permissions && permissions.settings),
          roles: Boolean(permissions && permissions.roles)
        };

    try {
      const { auth, db, fsMod } = await getAdminClients();
      const actorEmail = normalizeEmail(auth.currentUser && auth.currentUser.email);
      const ref = fsMod.doc(db, ADMIN_ROLES_COLLECTION, cleanEmail);
      const now = new Date().toISOString();

      if (isNew) {
        const existing = await fsMod.getDoc(ref);
        if (existing.exists()) {
          throw new Error("এই ইমেইলটি ইতোমধ্যে রোল তালিকায় যুক্ত আছে।");
        }
        await fsMod.setDoc(ref, {
          email: cleanEmail,
          displayName: cleanName,
          role: validRole,
          permissions: normalizedPerms,
          active: active !== false,
          addedBy: actorEmail,
          createdAt: now,
          updatedAt: now
        });
        await logAction("ROLE_CREATED", cleanEmail, `রোল: ${validRole}`);
      } else {
        await fsMod.updateDoc(ref, {
          displayName: cleanName,
          role: validRole,
          permissions: normalizedPerms,
          active: active !== false,
          updatedAt: now
        });
        await logAction("ROLE_UPDATED", cleanEmail, `রোল: ${validRole}, সক্রিয়: ${active !== false}`);
      }
      return true;
    } catch (err) {
      throw new Error(mapAdminError(err, "রোল সংরক্ষণ করা যায়নি।"));
    }
  }

  async function deleteAdminRole(email) {
    const cleanEmail = normalizeEmail(email);
    try {
      const { db, fsMod } = await getAdminClients();
      await fsMod.deleteDoc(fsMod.doc(db, ADMIN_ROLES_COLLECTION, cleanEmail));
      await logAction("ROLE_DELETED", cleanEmail, "অ্যাডমিন অ্যাক্সেস বাতিল করা হয়েছে");
      return true;
    } catch (err) {
      throw new Error(mapAdminError(err, "রোল বাতিল করা যায়নি।"));
    }
  }

  /* ==================== CLOUD GITHUB SECRET & CONTENT API ==================== */

  function utf8ToBase64(str) {
    const bytes = new TextEncoder().encode(String(str));
    let binary = "";
    const chunkSize = 0x8000;
    for (let i = 0; i < bytes.length; i += chunkSize) {
      binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
    }
    return btoa(binary);
  }

  function base64ToUtf8(b64) {
    const clean = String(b64 || "").replace(/\s+/g, "");
    const binary = atob(clean);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return new TextDecoder().decode(bytes);
  }

  function isSafeRepoPath(path) {
    const p = String(path || "").trim();
    if (!p || p.includes("..") || p.startsWith("/")) return false;
    return /^(menus\.json|tadabbur\.json|lessons\.json|lessons\/[a-zA-Z0-9._\-]+\.html|tadabbur\/[a-zA-Z0-9._\-]+\.html)$/.test(p);
  }

  async function loadGithubSecret() {
    try {
      const { db, fsMod } = await getAdminClients();
      const snap = await fsMod.getDoc(fsMod.doc(db, ADMIN_SECRETS_COLLECTION, GITHUB_SECRET_DOC_ID));
      if (!snap.exists()) return null;
      return snap.data() || null;
    } catch (err) {
      if (err && err.code === "permission-denied") return null;
      throw new Error(mapAdminError(err, "GitHub কনফিগারেশন লোড করা যায়নি।"));
    }
  }

  async function saveGithubSecret({ token, repoOwner, repoName, branch }) {
    const cleanToken = String(token || "").trim();
    const cleanOwner = String(repoOwner || DEFAULT_REPO_OWNER).trim();
    const cleanRepo = String(repoName || DEFAULT_REPO_NAME).trim();
    const cleanBranch = String(branch || DEFAULT_BRANCH).trim();
    if (cleanToken.length < 10 || cleanToken.length > 250) {
      throw new Error("সঠিক GitHub Personal Access Token দিন।");
    }
    try {
      const { auth, db, fsMod } = await getAdminClients();
      const actorEmail = normalizeEmail(auth.currentUser && auth.currentUser.email);
      const payload = {
        token: cleanToken,
        repoOwner: cleanOwner,
        repoName: cleanRepo,
        branch: cleanBranch,
        updatedAt: new Date().toISOString(),
        updatedBy: actorEmail
      };
      await fsMod.setDoc(fsMod.doc(db, ADMIN_SECRETS_COLLECTION, GITHUB_SECRET_DOC_ID), payload);
      await logAction("GITHUB_SECRET_SAVED", `${cleanOwner}/${cleanRepo}`, `Branch: ${cleanBranch}`);
      return payload;
    } catch (err) {
      throw new Error(mapAdminError(err, "GitHub টোকেন ক্লাউডে সেভ করা যায়নি।"));
    }
  }

  async function deleteGithubSecret() {
    try {
      const { db, fsMod } = await getAdminClients();
      await fsMod.deleteDoc(fsMod.doc(db, ADMIN_SECRETS_COLLECTION, GITHUB_SECRET_DOC_ID));
      await logAction("GITHUB_SECRET_DELETED", `${DEFAULT_REPO_OWNER}/${DEFAULT_REPO_NAME}`, "ক্লাউড GitHub টোকেন মুছে ফেলা হয়েছে");
      return true;
    } catch (err) {
      throw new Error(mapAdminError(err, "GitHub টোকেন মুছে ফেলা যায়নি।"));
    }
  }

  async function githubFetch(secret, endpoint, options = {}) {
    if (!secret || !secret.token) {
      throw new Error("ক্লাউডে GitHub টোকেন সেভ করা নেই। সেটিংস/কন্টেন্ট ট্যাব থেকে একবার টোকেন যুক্ত করুন।");
    }
    const owner = secret.repoOwner || DEFAULT_REPO_OWNER;
    const repo = secret.repoName || DEFAULT_REPO_NAME;
    const url = `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}${endpoint}`;
    const res = await fetch(url, {
      ...options,
      headers: {
        "Authorization": `Bearer ${secret.token}`,
        "Accept": "application/vnd.github+json",
        ...(options.headers || {})
      }
    });
    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      throw new Error(errData.message || `GitHub API ত্রুটি (${res.status})`);
    }
    return res.json();
  }

  async function githubVerifyToken(secret) {
    return githubFetch(secret, "");
  }

  async function githubListDir(secret, dirPath) {
    const cleanDir = String(dirPath || "").trim();
    if (!["lessons", "tadabbur"].includes(cleanDir)) {
      throw new Error("অবৈধ ফোল্ডার নাম।");
    }
    const branch = encodeURIComponent(secret.branch || DEFAULT_BRANCH);
    const data = await githubFetch(secret, `/contents/${cleanDir}?ref=${branch}`);
    return Array.isArray(data)
      ? data.filter((item) => item && item.type === "file" && item.name.toLowerCase().endsWith(".html"))
      : [];
  }

  async function githubGetFile(secret, path) {
    if (!isSafeRepoPath(path)) {
      throw new Error("নিরাপত্তাজনিত কারণে এই ফাইলটি পড়া যাবে না।");
    }
    const branch = encodeURIComponent(secret.branch || DEFAULT_BRANCH);
    const encodedPath = path.split("/").map(encodeURIComponent).join("/");
    const data = await githubFetch(secret, `/contents/${encodedPath}?ref=${branch}`);
    return {
      sha: data.sha,
      path: data.path,
      name: data.name,
      content: base64ToUtf8(data.content || "")
    };
  }

  async function githubPutFile(secret, path, textContent, message, existingSha = null) {
    if (!isSafeRepoPath(path)) {
      throw new Error("নিরাপত্তাজনিত কারণে এই ফাইল পাথে সেভ করা যাবে না। (শুধু .html পাঠ ও json মেনু ফাইল অনুমোদিত)");
    }
    const encodedPath = path.split("/").map(encodeURIComponent).join("/");
    let sha = existingSha;
    if (!sha) {
      try {
        const existing = await githubGetFile(secret, path);
        sha = existing.sha;
      } catch (e) {
        sha = null;
      }
    }
    const body = {
      message: message || `Update ${path} via Super Admin`,
      content: utf8ToBase64(textContent),
      branch: secret.branch || DEFAULT_BRANCH
    };
    if (sha) body.sha = sha;
    const result = await githubFetch(secret, `/contents/${encodedPath}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body)
    });
    await logAction("GITHUB_FILE_SAVED", path, body.message);
    return result;
  }

  async function githubDeleteFile(secret, path, sha, message) {
    if (!isSafeRepoPath(path) || path.endsWith(".json")) {
      throw new Error("এই ফাইলটি ডিলিট করার অনুমতি নেই।");
    }
    const encodedPath = path.split("/").map(encodeURIComponent).join("/");
    const body = {
      message: message || `Delete ${path} via Super Admin`,
      sha,
      branch: secret.branch || DEFAULT_BRANCH
    };
    const result = await githubFetch(secret, `/contents/${encodedPath}`, {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body)
    });
    await logAction("GITHUB_FILE_DELETED", path, body.message);
    return result;
  }

  global.AdminService = {
    DEFAULT_REPO_OWNER,
    DEFAULT_REPO_NAME,
    DEFAULT_BRANCH,
    DEFAULT_SITE_CONFIG,
    normalizeEmail,
    subscribeAuthState,
    getCurrentAuthState,
    signIn,
    registerFirstTimeAdmin,
    signOutAdmin,
    sendVerificationEmail,
    sendAdminPasswordReset,
    reloadAuthUser,
    logAction,
    listAuditLogs,
    listStudents,
    loadStudentProgress,
    updateStudent,
    resetStudentPassword,
    deleteStudent,
    resetStudentProgress,
    loadSiteConfig,
    saveSiteConfig,
    listAdminRoles,
    saveAdminRole,
    deleteAdminRole,
    loadGithubSecret,
    saveGithubSecret,
    deleteGithubSecret,
    githubVerifyToken,
    githubListDir,
    githubGetFile,
    githubPutFile,
    githubDeleteFile,
    isSafeRepoPath
  };
})(window);
