/* ============================================================
   Impariamo! — облачный аккаунт и синхронизация (Firebase)
   ------------------------------------------------------------
   • SDK Firebase (compat-сборки) лежит локально в js/vendor/firebase/
     и подключается лениво: только когда открыт раздел «Аккаунт»
     или в браузере уже есть сохранённый вход.
   • Прогресс хранится в Firestore: users/{uid} = { json, updatedAt, v }.
   • Слияние локального и облачного прогресса — чистая функция
     mergeStates(local, remote): локальные данные никогда не теряются,
     а результаты объединяются по правилам «лучший результат / свежая оценка».
   • Без входа в аккаунт модуль не делает ни одного сетевого запроса.
   ============================================================ */
(function () {
  'use strict';

  const SDK_BASE = 'js/vendor/firebase/';
  const SDK_FILES = [
    'firebase-app-compat.js',
    'firebase-auth-compat.js',
    'firebase-firestore-compat.js'
  ];
  const DOC_VERSION = 1;
  const MAX_JSON = 190000; // правило Firestore разрешает до 200 000 символов

  let ready = false;
  let initPromise = null;
  let sdk = null;             // { auth, db, FieldValue, GoogleAuthProvider, EmailAuthProvider }
  let onAuthCb = null;
  let onErrorCb = null;
  let onRedirectCb = null;

  // ---------- окружение ----------
  function config() {
    const c = window.IMPARIAMO_FIREBASE_CONFIG;
    return c && c.apiKey && c.projectId && c.authDomain ? c : null;
  }
  function protocolOk() {
    return location.protocol === 'https:' || location.protocol === 'http:';
  }
  // Вход в аккаунт возможен только на сайте, открытом по http(s):
  // Firebase Auth не работает на file:// и без JS-хранилища.
  function available() {
    return !!(config() && protocolOk());
  }
  function hasPersistedSession() {
    try {
      for (let i = 0; i < window.localStorage.length; i++) {
        const k = window.localStorage.key(i);
        if (k && k.indexOf('firebase:authUser:') === 0) return true;
      }
    } catch (e) { /* хранилище недоступно */ }
    return false;
  }
  // Метка незавершённого входа через перенаправление (ставит Firebase SDK
  // перед уходом на страницу Google). Нужна, чтобы обработать возврат даже
  // без сохранённой сессии и не на странице «Аккаунт».
  function hasPendingRedirect() {
    try {
      for (let i = 0; i < window.sessionStorage.length; i++) {
        const k = window.sessionStorage.key(i);
        if (k && k.indexOf('firebase:pendingRedirect:') === 0) return true;
      }
    } catch (e) { /* хранилище недоступно */ }
    return false;
  }

  // ---------- ленивая загрузка SDK ----------
  function loadScript(src) {
    return new Promise(function (resolve, reject) {
      const s = document.createElement('script');
      s.src = src;
      s.async = false;
      s.onload = function () { resolve(); };
      s.onerror = function () { reject(new Error('Не удалось загрузить ' + src)); };
      document.head.appendChild(s);
    });
  }

  function init(onAuth, onError, onRedirect) {
    if (onAuth) onAuthCb = onAuth;
    if (onError) onErrorCb = onError;
    if (onRedirect) onRedirectCb = onRedirect;
    if (initPromise) return initPromise;
    initPromise = (async function () {
      if (!available()) throw new Error('unavailable');
      if (!window.firebase) {
        for (let i = 0; i < SDK_FILES.length; i++) await loadScript(SDK_BASE + SDK_FILES[i]);
      }
      const fb = window.firebase;
      if (!fb || !fb.initializeApp) throw new Error('sdk-not-loaded');
      let app;
      try { app = fb.app(); } catch (e) { app = fb.initializeApp(config()); }
      const auth = fb.auth(app);
      const db = fb.firestore(app);
      sdk = {
        auth: auth,
        db: db,
        FieldValue: fb.firestore.FieldValue,
        GoogleAuthProvider: fb.auth.GoogleAuthProvider,
        EmailAuthProvider: fb.auth.EmailAuthProvider
      };
      try { await auth.setPersistence(fb.auth.Auth.Persistence.LOCAL); } catch (e) { /* ignore */ }

      // Ждём первый ответ о текущем пользователе, чтобы не мигал экран «Вход».
      await new Promise(function (resolve) {
        let first = false;
        auth.onAuthStateChanged(function (user) {
          if (onAuthCb) onAuthCb(user || null);
          if (!first) { first = true; resolve(); }
        });
      });

      // Возврат после входа/привязки Google через redirect (если попап был заблокирован).
      let redirectResult = null;
      try {
        redirectResult = await auth.getRedirectResult();
      } catch (err) {
        if (onErrorCb) onErrorCb(err);
      }
      if (redirectResult && redirectResult.user) {
        // При привязке Google uid не меняется, поэтому onAuthStateChanged может
        // не сработать: передаём результат приложению явно.
        if (onAuthCb) onAuthCb(sdk.auth.currentUser || redirectResult.user);
        if (onRedirectCb) onRedirectCb(redirectResult);
      }
      ready = true;
      return true;
    })();
    initPromise.catch(function () { initPromise = null; });
    return initPromise;
  }

  // ---------- вспомогательные проверки ----------
  function currentUser() { return sdk ? sdk.auth.currentUser : null; }
  function hasPassword(user) {
    const list = (user && user.providerData) || [];
    for (let i = 0; i < list.length; i++) if (list[i].providerId === 'password') return true;
    return false;
  }
  function hasGoogle(user) {
    const list = (user && user.providerData) || [];
    for (let i = 0; i < list.length; i++) if (list[i].providerId === 'google.com') return true;
    return false;
  }
  // Почта пользователя: у аккаунтов, созданных через Google, Firebase может
  // не заполнять user.email (особенно при защите от перечисления почты), но
  // адрес есть в providerData. Берём его как запасной вариант.
  function userEmail(user) {
    if (!user) return '';
    if (user.email) return user.email;
    const list = user.providerData || [];
    for (let i = 0; i < list.length; i++) {
      if (list[i] && list[i].email) return list[i].email;
    }
    return '';
  }
  function isRedirectFallback(err) {
    const code = err && err.code;
    return code === 'auth/popup-blocked' || code === 'auth/operation-not-supported-in-this-environment';
  }
  function googleProvider() {
    const provider = new sdk.GoogleAuthProvider();
    // В этой сборке SDK Google-провайдер по умолчанию просит только профиль,
    // без почты — без scope email у аккаунта не будет адреса (и он не попадёт
    // в профиль и письма). Поэтому явно запрашиваем email.
    provider.addScope('email');
    provider.setCustomParameters({ prompt: 'select_account' });
    return provider;
  }
  function requireSdk() {
    if (!sdk) throw new Error('sdk-not-loaded');
  }
  function clip(s, n) { s = String(s == null ? '' : s); return s.length > n ? s.slice(0, n) : s; }

  // ---------- вход и регистрация ----------
  async function signUp(email, password, name) {
    requireSdk();
    const cred = await sdk.auth.createUserWithEmailAndPassword(email, password);
    const clean = clip(name, 60).trim();
    if (clean && cred.user) {
      try {
        await cred.user.updateProfile({ displayName: clean });
        // обработчик onAuthStateChanged уже получил пользователя без имени — обновим его данные
        if (onAuthCb) onAuthCb(sdk.auth.currentUser);
      } catch (e) { /* имя можно задать позже в профиле */ }
    }
    return cred.user;
  }

  async function signIn(email, password) {
    requireSdk();
    const cred = await sdk.auth.signInWithEmailAndPassword(email, password);
    return cred.user;
  }

  async function signInGoogle() {
    requireSdk();
    const provider = googleProvider();
    try {
      const res = await sdk.auth.signInWithPopup(provider);
      return res.user;
    } catch (err) {
      if (isRedirectFallback(err)) {
        await sdk.auth.signInWithRedirect(provider);
        return null; // страница перезагрузится, результат придёт через getRedirectResult
      }
      throw err;
    }
  }

  async function signOut() {
    requireSdk();
    await sdk.auth.signOut();
  }

  async function resetPassword(email) {
    requireSdk();
    await sdk.auth.sendPasswordResetEmail(email);
  }

  async function updateDisplayName(name) {
    requireSdk();
    const user = sdk.auth.currentUser;
    if (!user) throw new Error('auth/no-user');
    await user.updateProfile({ displayName: clip(name, 60).trim() });
    return user;
  }

  // Смена пароля: сначала подтверждаем текущий пароль (reauthenticate), затем меняем.
  async function changePassword(current, next) {
    requireSdk();
    const user = sdk.auth.currentUser;
    const email = userEmail(user);
    if (!user || !email) throw new Error('auth/no-user');
    const cred = sdk.EmailAuthProvider.credential(email, current);
    await user.reauthenticateWithCredential(cred);
    await user.updatePassword(next);
    return sdk.auth.currentUser || user;
  }

  // Задать пароль аккаунту, созданному через Google (привязка провайдера password).
  async function setPassword(next) {
    requireSdk();
    const user = sdk.auth.currentUser;
    const email = userEmail(user);
    if (!user || !email) throw new Error('auth/no-user');
    const cred = sdk.EmailAuthProvider.credential(email, next);
    const res = await user.linkWithCredential(cred);
    return res.user;
  }

  // Привязать Google к аккаунту, созданному по почте (чтобы не завести второй аккаунт).
  async function linkGoogle() {
    requireSdk();
    const user = sdk.auth.currentUser;
    if (!user) throw new Error('auth/no-user');
    const provider = googleProvider();
    try {
      const res = await user.linkWithPopup(provider);
      return res.user;
    } catch (err) {
      if (isRedirectFallback(err)) {
        await user.linkWithRedirect(provider);
        return null;
      }
      throw err;
    }
  }

  // Удаление аккаунта. Firebase требует «свежий» вход:
  // для почты — подтверждаем паролем, для Google — заново выбираем аккаунт в попапе.
  async function deleteAccount(password) {
    requireSdk();
    const user = sdk.auth.currentUser;
    if (!user) throw new Error('auth/no-user');
    if (hasPassword(user)) {
      if (!password) throw new Error('auth/missing-password');
      const email = userEmail(user);
      if (!email) throw new Error('auth/no-user');
      const cred = sdk.EmailAuthProvider.credential(email, password);
      await user.reauthenticateWithCredential(cred);
    } else if (hasGoogle(user)) {
      try {
        await user.reauthenticateWithPopup(googleProvider());
      } catch (err) {
        if (err && err.code === 'auth/popup-blocked') {
          const e = new Error('popup-blocked');
          e.code = 'auth/popup-blocked';
          throw e;
        }
        throw err;
      }
    }
    // Сначала удаляем облачный прогресс, потом сам аккаунт.
    try { await sdk.db.collection('users').doc(user.uid).delete(); } catch (e) { /* ignore */ }
    await user.delete();
    return true;
  }

  // ---------- слияние прогресса (чистая функция) ----------
  function isObj(x) { return !!x && typeof x === 'object' && !Array.isArray(x); }
  function num(x) { return typeof x === 'number' && isFinite(x) ? x : 0; }
  function clone(x) { return JSON.parse(JSON.stringify(x)); }
  function eachKey(a, b, fn) {
    const seen = {};
    Object.keys(a || {}).forEach(function (k) { if (!seen[k]) { seen[k] = 1; fn(k, a[k], b ? b[k] : undefined); } });
    Object.keys(b || {}).forEach(function (k) { if (!seen[k]) { seen[k] = 1; fn(k, a ? a[k] : undefined, b[k]); } });
  }

  function mergeTestLike(a, b) {
    if (!isObj(a) && !isObj(b)) return null;
    if (!isObj(a)) return clone(b);
    if (!isObj(b)) return clone(a);
    const ab = num(a.best), bb = num(b.best);
    let base;
    if (bb > ab) base = clone(b);
    else if (ab > bb) base = clone(a);
    else base = (b.passed && !a.passed) ? clone(b) : clone(a);
    base.best = Math.max(ab, bb);
    base.passed = !!(a.passed || b.passed);
    base.attempts = Math.max(num(a.attempts), num(b.attempts));
    if (typeof base.total !== 'number') {
      if (typeof a.total === 'number') base.total = a.total;
      else if (typeof b.total === 'number') base.total = b.total;
    }
    if (typeof base.last !== 'number') {
      if (typeof a.last === 'number') base.last = a.last;
      else if (typeof b.last === 'number') base.last = b.last;
    }
    return base;
  }

  function mergeLesson(a, b) {
    if (!isObj(a)) return clone(b);
    if (!isObj(b)) return clone(a);
    const out = clone(a);
    if (isObj(a.exercises) || isObj(b.exercises)) {
      const ae = isObj(a.exercises) ? a.exercises : {};
      const be = isObj(b.exercises) ? b.exercises : {};
      const ex = {};
      eachKey(ae, be, function (k, x, y) {
        if (!isObj(x)) { ex[k] = clone(y); return; }
        if (!isObj(y)) { ex[k] = clone(x); return; }
        const xc = num(x.correct), yc = num(y.correct);
        ex[k] = (yc > xc || (yc === xc && num(y.total) > num(x.total))) ? clone(y) : clone(x);
      });
      out.exercises = ex;
    }
    const t = mergeTestLike(a.test, b.test);
    if (t) out.test = t;
    return out;
  }

  function mergeCards(local, remote) {
    const lc = isObj(local.cards) ? local.cards : {};
    const rc = isObj(remote.cards) ? remote.cards : {};
    const lm = isObj(local.cardsMeta) ? local.cardsMeta : {};
    const rm = isObj(remote.cardsMeta) ? remote.cardsMeta : {};
    const cards = {};
    const meta = {};
    eachKey(lc, rc, function (id, lv, rv) {
      const inL = lv === 'known' || lv === 'unknown';
      const inR = rv === 'known' || rv === 'unknown';
      if (!inL && !inR) return;
      let val, ts;
      if (inL && inR) {
        // конфликт решает более свежая оценка карточки; при равенстве — локальная
        const lt = num(lm[id]), rt = num(rm[id]);
        if (lt >= rt) { val = lv; ts = lt; } else { val = rv; ts = rt; }
      } else if (inL) { val = lv; ts = num(lm[id]); }
      else { val = rv; ts = num(rm[id]); }
      cards[id] = val;
      meta[id] = ts;
    });
    return { cards: cards, cardsMeta: meta };
  }

  function mergeProfile(local, remote) {
    const a = isObj(local.profile) ? local.profile : {};
    const b = isObj(remote.profile) ? remote.profile : {};
    const out = {};
    const au = num(a.updatedAt), bu = num(b.updatedAt);
    const newer = au >= bu ? a : b;
    const older = au >= bu ? b : a;
    // цель и настройки — с того устройства, где их меняли последними
    out.goal = typeof newer.goal === 'number' ? newer.goal : (typeof older.goal === 'number' ? older.goal : 15);
    out.prefs = { sound: false, mnemonic: true, transcription: true, shuffle: false };
    const np = isObj(newer.prefs) ? newer.prefs : (isObj(older.prefs) ? older.prefs : null);
    if (np) {
      ['sound', 'mnemonic', 'transcription', 'shuffle'].forEach(function (k) {
        if (typeof np[k] === 'boolean') out.prefs[k] = np[k];
      });
    }
    out.updatedAt = Math.max(au, bu);

    // дни активности — максимум за день
    const days = {};
    const ad = isObj(a.days) ? a.days : {};
    const bd = isObj(b.days) ? b.days : {};
    Object.keys(ad).forEach(function (k) { days[k] = num(ad[k]); });
    Object.keys(bd).forEach(function (k) { days[k] = Math.max(days[k] || 0, num(bd[k])); });
    out.days = days;

    // выполненные цели дня — объединение
    const gd = {};
    const ag = isObj(a.goalDays) ? a.goalDays : {};
    const bg = isObj(b.goalDays) ? b.goalDays : {};
    Object.keys(ag).forEach(function (k) { if (ag[k]) gd[k] = true; });
    Object.keys(bg).forEach(function (k) { if (bg[k]) gd[k] = true; });
    out.goalDays = gd;

    // достижения — объединение, дата открытия — самая ранняя
    const ach = {};
    const aa = isObj(a.achievements) ? a.achievements : {};
    const ba = isObj(b.achievements) ? b.achievements : {};
    Object.keys(aa).forEach(function (k) { if (typeof aa[k] === 'string' && aa[k]) ach[k] = aa[k]; });
    Object.keys(ba).forEach(function (k) {
      const v = ba[k];
      if (typeof v !== 'string' || !v) return;
      if (!ach[k] || v < ach[k]) ach[k] = v;
    });
    out.achievements = ach;

    out.listenedDialogue = !!(a.listenedDialogue || b.listenedDialogue);
    const created = [a.created, b.created]
      .filter(function (x) { return typeof x === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(x); })
      .sort();
    if (created.length) out.created = created[0];
    return out;
  }

  function mergeStates(local, remote) {
    const l = isObj(local) ? local : {};
    const r = isObj(remote) ? remote : {};
    const out = {};
    const lessons = {};
    const ll = isObj(l.lessons) ? l.lessons : {};
    const rl = isObj(r.lessons) ? r.lessons : {};
    eachKey(ll, rl, function (id, a, b) {
      if (!isObj(a)) { if (isObj(b)) lessons[id] = clone(b); return; }
      if (!isObj(b)) { lessons[id] = clone(a); return; }
      lessons[id] = mergeLesson(a, b);
    });
    out.lessons = lessons;
    const c = mergeCards(l, r);
    out.cards = c.cards;
    out.cardsMeta = c.cardsMeta;
    out.final = mergeTestLike(l.final, r.final);
    out.profile = mergeProfile(l, r);
    out.updatedAt = Math.max(num(l.updatedAt), num(r.updatedAt));
    return out;
  }

  // ---------- синхронизация с Firestore ----------
  // Транзакция: читаем облачный документ, объединяем с локальным состоянием,
  // записываем результат и возвращаем его. opts.replace — «сброс»: облако
  // перезаписывается локальным состоянием без слияния.
  async function sync(uid, localState, opts) {
    requireSdk();
    opts = opts || {};
    const ref = sdk.db.collection('users').doc(uid);
    const local = clone(localState);
    return sdk.db.runTransaction(async function (tx) {
      const snap = await tx.get(ref);
      let remote = null;
      if (snap.exists) {
        const data = snap.data() || {};
        if (typeof data.json === 'string') {
          try { remote = JSON.parse(data.json); } catch (e) { remote = null; }
        }
      }
      let merged;
      if (opts.replace || !isObj(remote)) merged = local;
      else merged = mergeStates(local, remote);
      merged.updatedAt = Date.now();
      const json = JSON.stringify(merged);
      if (json.length > MAX_JSON) throw new Error('cloud/too-large');
      tx.set(ref, {
        json: json,
        updatedAt: sdk.FieldValue.serverTimestamp(),
        v: DOC_VERSION
      });
      return merged;
    });
  }

  // ---------- понятные сообщения об ошибках ----------
  const MESSAGES = {
    'auth/invalid-email': 'Похоже, в адресе почты опечатка. Проверь его и попробуй снова.',
    'auth/missing-email': 'Укажи адрес почты.',
    'auth/user-disabled': 'Этот аккаунт отключён.',
    'auth/user-not-found': 'Аккаунт с такой почтой не найден. Проверь адрес или зарегистрируйся.',
    'auth/wrong-password': 'Неверный пароль. Попробуй ещё раз или восстанови пароль по почте.',
    'auth/invalid-credential': 'Неверная почта или пароль. Проверь данные и попробуй снова.',
    'auth/invalid-login-credentials': 'Неверная почта или пароль. Проверь данные и попробуй снова.',
    'auth/email-already-in-use': 'Эта почта уже зарегистрирована. Войди или восстанови пароль.',
    'auth/weak-password': 'Пароль слишком простой: нужно минимум 6 символов.',
    'auth/missing-password': 'Введи пароль.',
    'auth/too-many-requests': 'Слишком много попыток. Подожди пару минут и попробуй снова.',
    'auth/network-request-failed': 'Нет связи с сервером. Проверь интернет и попробуй снова.',
    'auth/timeout': 'Сервер не ответил вовремя. Попробуй ещё раз.',
    'auth/popup-blocked': 'Браузер заблокировал окно входа. Разреши всплывающие окна для этого сайта и попробуй снова.',
    'auth/popup-closed-by-user': 'Окно входа закрыто. Попробуй снова.',
    'auth/cancelled-popup-request': '',
    'auth/account-exists-with-different-credential': 'Этот способ входа не подошёл: почта уже привязана к аккаунту с другим способом входа. Войди тем способом, которым регистрировался (например, по почте и паролю), или привяжи Google в профиле.',
    'auth/credential-already-in-use': 'Этот Google-аккаунт уже привязан к другому пользователю Impariamo!. Войди через него напрямую.',
    'auth/provider-already-linked': 'Этот способ входа уже привязан.',
    'auth/requires-recent-login': 'Для этого действия нужно заново подтвердить вход.',
    'auth/user-mismatch': 'Выбран другой аккаунт. Подтверди вход тем же аккаунтом, что и в Impariamo!.',
    'auth/unauthorized-domain': 'Вход через Google не настроен для этого адреса сайта. Открой https://impariamo-a1.vercel.app/ или localhost.',
    'auth/operation-not-allowed': 'Этот способ входа сейчас отключён в настройках Firebase.',
    'auth/operation-not-supported-in-this-environment': 'Вход через окно недоступен в этом браузере.',
    'auth/web-storage-unsupported': 'Браузер запрещает хранилище для входа. Разреши cookie и хранилище сайта.',
    'auth/internal-error': 'Сбой на сервере. Попробуй ещё раз через минуту.',
    'auth/no-user': 'Ты не в аккаунте. Войди заново.',
    'auth/user-token-expired': 'Сессия устарела. Войди заново.',
    'auth/argument-error': 'Проверь введённые данные.',
    'permission-denied': 'Нет доступа к облачному прогрессу. Войди заново или проверь правила Firestore.',
    'unavailable': 'Нет связи с облаком. Сохраним, когда появится интернет.',
    'deadline-exceeded': 'Облако не ответило вовремя. Попробуем ещё раз.',
    'cloud/too-large': 'Прогресс получился слишком большим для облака.',
    'sdk-not-loaded': 'Модуль входа не загрузился. Проверь соединение и обнови страницу.',
    'unavailable-sdk': 'Вход в аккаунт доступен только на сайте, открытом по адресу https://… или http://…'
  };

  function errorMessage(err) {
    const code = err && err.code ? String(err.code) : (err && err.message ? String(err.message) : '');
    if (Object.prototype.hasOwnProperty.call(MESSAGES, code)) return MESSAGES[code];
    if (code === 'unavailable' || (err && err.message === 'unavailable')) return MESSAGES['unavailable'];
    if (err && err.name === 'TypeError' && /fetch|network/i.test(String(err.message || ''))) return MESSAGES['auth/network-request-failed'];
    return 'Что-то пошло не так. Попробуй ещё раз.';
  }

  window.ImpariamoCloud = {
    available: available,
    init: init,
    isReady: function () { return ready; },
    hasPersistedSession: hasPersistedSession,
    hasPendingRedirect: hasPendingRedirect,
    currentUser: currentUser,
    hasPassword: hasPassword,
    hasGoogle: hasGoogle,
    userEmail: userEmail,
    signUp: signUp,
    signIn: signIn,
    signInGoogle: signInGoogle,
    signOut: signOut,
    resetPassword: resetPassword,
    updateDisplayName: updateDisplayName,
    changePassword: changePassword,
    setPassword: setPassword,
    linkGoogle: linkGoogle,
    deleteAccount: deleteAccount,
    sync: sync,
    mergeStates: mergeStates,
    errorMessage: errorMessage
  };
})();
