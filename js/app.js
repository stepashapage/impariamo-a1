/* ============ Impariamo! — интерактивный курс итальянского A1 ============ */
(function () {
  'use strict';

  const LESSONS = (window.ITALIANO_LESSONS || []).slice().sort(function (a, b) { return a.id - b.id; });
  const FINAL = window.ITALIANO_FINAL_TEST || [];
  const STORAGE_KEY = 'impariamo-a1-v1';
  const FONT_KEY = 'impariamo-font-size';
  const PASS_RATIO = 0.7;
  const MEDIA = window.ITALIANO_CARDS_MEDIA || {};

  // Оформление уроков: иконка, итальянская подпись и короткое имя для меню.
  const LESSON_META = {
    1: { icon: 'amico.svg', it: 'Ciao! Come ti chiami?', short: 'Ciao! Приветствия' },
    2: { icon: 'famiglia.svg', it: 'La mia famiglia', short: 'La famiglia. Семья' },
    3: { icon: 'musica.svg', it: 'Cosa fai nel tempo libero?', short: 'Presente. Что ты делаешь?' },
    4: { icon: 'citta.svg', it: "Dov'è la stazione?", short: 'In città. Город' },
    5: { icon: 'fiore.svg', it: "Com'è? È bellissimo!", short: 'Che bello! Прилагательные' },
    6: { icon: 'orologio.svg', it: 'Che ore sono?', short: 'La giornata. Мой день' },
    7: { icon: 'libro.svg', it: 'Ieri ho studiato italiano.', short: 'Passato prossimo' },
    8: { icon: 'casa.svg', it: 'Da bambino giocavo a calcio.', short: 'Imperfetto. Воспоминания' },
    9: { icon: 'treno.svg', it: "Quest'estate partirò per Roma.", short: 'Futuro. Планы и поездки' },
    10: { icon: 'bicchiere.svg', it: 'Il conto, per favore.', short: 'Al ristorante. Местоимения' },
    11: { icon: 'regalo.svg', it: 'Vorrei un caffè, per favore.', short: 'Vorrei… Condizionale' },
    12: { icon: 'globus.svg', it: 'Buon viaggio in Italia!', short: "In giro per l'Italia" }
  };
  function lessonMeta(id) { return LESSON_META[id] || { icon: 'libro.svg', it: '', short: '' }; }

  // Достижения профиля. Проверяются локально после каждого действия.
  const ACHIEVEMENTS = [
    { id: 'primo-caffe', icon: 'caffe.svg', title: 'Primo caffè', desc: 'Первая карточка пройдена', target: 1, progress: function (s) { return s.ratedCards; } },
    { id: 'buon-inizio', icon: 'sole.svg', title: 'Buon inizio', desc: 'Цель дня выполнена', target: 1, progress: function (s) { return s.goalDays; } },
    { id: 'in-fiamme', icon: 'fuoco.svg', title: 'In fiamme', desc: '3 дня подряд', target: 3, progress: function (s) { return s.bestStreak; } },
    { id: 'una-settimana', icon: 'stella.svg', title: 'Una settimana', desc: '7 дней подряд', target: 7, progress: function (s) { return s.bestStreak; } },
    { id: 'cento-parole', icon: 'cento.svg', title: 'Cento parole', desc: '100 слов отмечено «Знаю»', target: 100, progress: function (s) { return s.known; } },
    { id: 'tutte-le-parole', icon: 'trofeo.svg', title: 'Tutte le parole', desc: 'Все 365 слов отмечены «Знаю»', target: 365, progress: function (s) { return s.known; } },
    { id: 'prima-lezione', icon: 'libro.svg', title: 'Prima lezione', desc: 'Мини-тест урока сдан', target: 1, progress: function (s) { return s.passedLessons; } },
    { id: 'meta-corso', icon: 'medaglia.svg', title: 'A metà strada', desc: 'Пройдено 6 уроков из 12', target: 6, progress: function (s) { return s.passedLessons; } },
    { id: 'prima-conversazione', icon: 'voce.svg', title: 'Prima conversazione', desc: 'Диалог прослушан целиком', target: 1, progress: function (s) { return s.listenedDialogue ? 1 : 0; } },
    { id: 'laurea-a1', icon: 'laurea.svg', title: 'Laurea A1', desc: 'Итоговый тест A1 сдан', target: 1, progress: function (s) { return s.finalPassed ? 1 : 0; } }
  ];

  // ---------- Storage: localStorage → cookies → память ----------
  // Если localStorage недоступен (приватный режим, запрет хранилища, старый браузер),
  // прогресс сохраняется в cookie (частями до ~36 КБ), а если запрещены и cookie —
  // остаётся в памяти до закрытия вкладки. Пользователь видит режим в подвале главной.
  const store = (function () {
    let ls = null;
    try {
      const probe = '__impariamo_probe__';
      window.localStorage.setItem(probe, '1');
      window.localStorage.removeItem(probe);
      ls = window.localStorage;
    } catch (e) { ls = null; }

    function cookieGet(name) {
      try {
        const parts = document.cookie ? document.cookie.split('; ') : [];
        for (let i = 0; i < parts.length; i++) {
          const idx = parts[i].indexOf('=');
          if (idx > -1 && decodeURIComponent(parts[i].slice(0, idx)) === name) return decodeURIComponent(parts[i].slice(idx + 1));
        }
      } catch (e) { /* ignore */ }
      return null;
    }
    function cookieSet(name, value, maxAge) {
      try {
        document.cookie = name + '=' + encodeURIComponent(value) + '; max-age=' + maxAge + '; path=/; SameSite=Lax';
        return cookieGet(name) === value;
      } catch (e) { return false; }
    }
    function cookieRemove(name) {
      try { document.cookie = name + '=; max-age=0; path=/; SameSite=Lax'; } catch (e) { /* ignore */ }
    }

    // cookie-фрагмент после URL-кодирования должен влезать в лимит браузера (~4096 байт)
    const COOKIE_CHUNK = 1200;
    const COOKIE_MAX_CHUNKS = 16;
    function cookieRead() {
      const countRaw = cookieGet(STORAGE_KEY + '_n');
      const count = countRaw ? parseInt(countRaw, 10) : 0;
      if (count > 0 && count <= COOKIE_MAX_CHUNKS) {
        let out = '';
        for (let i = 0; i < count; i++) {
          const part = cookieGet(STORAGE_KEY + '_' + i);
          if (part == null) return null;
          out += part;
        }
        return out;
      }
      return cookieGet(STORAGE_KEY);
    }
    function cookieWrite(raw) {
      try {
        const prev = parseInt(cookieGet(STORAGE_KEY + '_n') || '0', 10) || 0;
        const total = Math.ceil(raw.length / COOKIE_CHUNK);
        if (total > COOKIE_MAX_CHUNKS) return false;
        cookieRemove(STORAGE_KEY);
        for (let i = 0; i < total; i++) {
          if (!cookieSet(STORAGE_KEY + '_' + i, raw.slice(i * COOKIE_CHUNK, (i + 1) * COOKIE_CHUNK), 63072000)) return false;
        }
        for (let i = total; i < Math.min(prev, COOKIE_MAX_CHUNKS); i++) cookieRemove(STORAGE_KEY + '_' + i);
        if (!cookieSet(STORAGE_KEY + '_n', String(total), 63072000)) return false;
        return cookieRead() === raw;
      } catch (e) { return false; }
    }
    function cookieClear() {
      cookieRemove(STORAGE_KEY);
      for (let i = 0; i < COOKIE_MAX_CHUNKS; i++) cookieRemove(STORAGE_KEY + '_' + i);
      cookieRemove(STORAGE_KEY + '_n');
    }
    function cookieWorks() {
      const probe = '__impariamo_probe__';
      if (!cookieSet(probe, '1', 60)) return false;
      cookieRemove(probe);
      return true;
    }

    let mode = ls ? 'localStorage' : (cookieWorks() ? 'cookie' : 'memory');

    function read() {
      if (ls) { try { const v = ls.getItem(STORAGE_KEY); if (v != null) return v; } catch (e) { /* ignore */ } }
      const c = cookieRead();
      return c != null && c !== '' ? c : null;
    }
    function write(raw) {
      if (ls) {
        try { ls.setItem(STORAGE_KEY, raw); mode = 'localStorage'; return true; } catch (e) { /* переполнение или запрет */ }
      }
      if (cookieWrite(raw)) { mode = 'cookie'; return true; }
      mode = 'memory';
      return false;
    }
    function clear() {
      if (ls) { try { ls.removeItem(STORAGE_KEY); } catch (e) { /* ignore */ } }
      cookieClear();
    }
    return { read: read, write: write, clear: clear, mode: function () { return mode; } };
  })();
  let storageWarned = false;

  // ---------- DOM ----------
  const view = document.getElementById('view');
  const sidebar = document.getElementById('sidebar');
  const backdrop = document.getElementById('backdrop');
  const burgerBtn = document.getElementById('burgerBtn');
  const toastEl = document.getElementById('toast');
  const lessonNav = document.getElementById('lessonNav');
  const sideProgressText = document.getElementById('sideProgressText');
  const sideProgressBar = document.getElementById('sideProgressBar');
  const sideCardsCount = document.getElementById('sideCardsCount');
  const crumbCurrent = document.getElementById('crumbCurrent');
  const topStreakText = document.getElementById('topStreakText');

  // ---------- State ----------
  let state = loadState();
  let currentRoute = { name: 'home' };

  // flashcards state (not persisted, except known/unknown marks)
  // state.cards[id]: 'known' | 'unknown' | отсутствует (ещё не оценивалось)
  let cardsFilter = 'all';          // 'all' | 'unknown' (колода «Не знаю») | id урока
  let cardsFlipped = false;
  let cardsListMode = false;
  let cardsShuffled = false;
  let cardsOrder = null;
  let cardsQueue = [];
  let cardsSkipped = {};            // id → true: отмечены «Не знаю» в текущем заходе, больше не показываем до нового захода
  let reviewPassTotal = null;       // сколько карточек было в колоде «Не знаю» в начале захода
  let cardsPriority = null;         // id карточки, которую нужно показать следующей
  let lastAutoSpoken = null;        // id карточки, для которой уже включили автоозвучку

  let exerciseLastInput = null;
  let toastTimer = null;

  // ---------- Utils ----------
  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function norm(s) {
    return String(s == null ? '' : s)
      .toLowerCase()
      .replace(/[’`´]/g, "'")
      .replace(/[.,!?;:«»"“”()]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }
  function deaccent(s) {
    return s.normalize ? s.normalize('NFD').replace(/[\u0300-\u036f]/g, '') : s;
  }
  function freshProfile() {
    return {
      goal: 15,              // ежедневная цель (карточки + упражнения + тесты)
      days: {},              // 'YYYY-MM-DD' → сколько действий сделано за день
      goalDays: {},          // 'YYYY-MM-DD' → true, если цель дня выполнена
      achievements: {},      // id → 'YYYY-MM-DD', когда открыто
      prefs: { sound: false, mnemonic: true, transcription: true, shuffle: false },
      listenedDialogue: false, // прослушан хотя бы один диалог целиком
      created: todayKey(),     // первый день занятий (для «С нами N дней»)
      updatedAt: 0             // когда последний раз меняли цель или настройки (для слияния устройств)
    };
  }
  function freshState() {
    return { lessons: {}, cards: {}, cardsMeta: {}, final: null, profile: freshProfile(), updatedAt: 0 };
  }
  function normalizeState(parsed) {
    const s = freshState();
    if (!parsed || typeof parsed !== 'object') return s;
    if (parsed.lessons && typeof parsed.lessons === 'object') s.lessons = parsed.lessons;
    if (parsed.cards && typeof parsed.cards === 'object') {
      Object.keys(parsed.cards).forEach(function (id) {
        const v = parsed.cards[id];
        if (v === 'known' || v === 'unknown') s.cards[id] = v;
      });
    }
    // cardsMeta[id] — время последней оценки карточки (мс). Нужно, чтобы при слиянии
    // двух устройств побеждала более свежая оценка. У старых сохранений меток нет — 0.
    const meta = parsed.cardsMeta && typeof parsed.cardsMeta === 'object' ? parsed.cardsMeta : {};
    Object.keys(s.cards).forEach(function (id) {
      s.cardsMeta[id] = typeof meta[id] === 'number' && isFinite(meta[id]) ? meta[id] : 0;
    });
    if (typeof parsed.updatedAt === 'number' && isFinite(parsed.updatedAt)) s.updatedAt = parsed.updatedAt;
    if (parsed.final) s.final = parsed.final;
    const p = parsed.profile && typeof parsed.profile === 'object' ? parsed.profile : {};
    const pr = s.profile;
    if (typeof p.goal === 'number' && p.goal >= 1 && p.goal <= 200) pr.goal = Math.round(p.goal);
    if (p.days && typeof p.days === 'object') pr.days = p.days;
    if (p.goalDays && typeof p.goalDays === 'object') pr.goalDays = p.goalDays;
    if (p.achievements && typeof p.achievements === 'object') pr.achievements = p.achievements;
    if (p.prefs && typeof p.prefs === 'object') {
      ['sound', 'mnemonic', 'transcription', 'shuffle'].forEach(function (k) {
        if (typeof p.prefs[k] === 'boolean') pr.prefs[k] = p.prefs[k];
      });
    }
    if (typeof p.listenedDialogue === 'boolean') pr.listenedDialogue = p.listenedDialogue;
    if (typeof p.created === 'string') pr.created = p.created;
    if (typeof p.updatedAt === 'number' && isFinite(p.updatedAt)) pr.updatedAt = p.updatedAt;
    return s;
  }
  function loadState() {
    try {
      const raw = store.read();
      if (!raw) return freshState();
      return normalizeState(JSON.parse(raw));
    } catch (e) { return freshState(); }
  }
  function persistLocal() {
    return store.write(JSON.stringify(state));
  }
  function saveState() {
    state.updatedAt = Date.now();
    const ok = persistLocal();
    if (!ok && !storageWarned) {
      storageWarned = true;
      toast('Браузер запрещает сохранение: прогресс останется только до закрытия вкладки');
    }
    // Если пользователь вошёл в аккаунт — отправим изменения в облако (с задержкой 2 с).
    scheduleCloudSync();
    return ok;
  }
  function storageNote() {
    const mode = store.mode();
    if (mode === 'localStorage') return 'встроенное хранилище браузера (localStorage)';
    if (mode === 'cookie') return 'cookie браузера (localStorage недоступен)';
    return 'только до закрытия вкладки — браузер запрещает сохранение';
  }
  function getLesson(id) {
    for (let i = 0; i < LESSONS.length; i++) if (LESSONS[i].id === id) return LESSONS[i];
    return null;
  }
  function lessonState(id) { return state.lessons[id] || null; }
  function isPassed(id) {
    const st = state.lessons[id];
    return !!(st && st.test && st.test.passed);
  }
  function hasActivity(id) {
    const st = state.lessons[id];
    if (!st) return false;
    return !!(st.test || (st.exercises && Object.keys(st.exercises).length));
  }
  // ---------- Профиль: цель дня, серия, достижения (только локально) ----------
  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function dayKey(d) { return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()); }
  function todayKey() { return dayKey(new Date()); }
  function addDays(d, n) { const x = new Date(d.getFullYear(), d.getMonth(), d.getDate()); x.setDate(x.getDate() + n); return x; }
  function parseDay(key) { const p = String(key).split('-'); return new Date(+p[0], +p[1] - 1, +p[2]); }
  function plural(n, one, few, many) {
    const a = Math.abs(n) % 100, b = a % 10;
    if (a > 10 && a < 20) return many;
    if (b > 1 && b < 5) return few;
    if (b === 1) return one;
    return many;
  }
  function daysWord(n) { return n + ' ' + plural(n, 'день', 'дня', 'дней'); }
  function streakFromDays(days) {
    let d = new Date();
    if (!(days[dayKey(d)] > 0)) d = addDays(d, -1);
    let s = 0;
    while (days[dayKey(d)] > 0) { s++; d = addDays(d, -1); }
    return s;
  }
  function bestStreakFromDays(days) {
    const keys = Object.keys(days).filter(function (k) { return days[k] > 0; }).sort();
    let best = 0, run = 0, prev = null;
    keys.forEach(function (k) {
      const d = parseDay(k);
      if (prev && dayKey(addDays(prev, 1)) === k) run++; else run = 1;
      if (run > best) best = run;
      prev = d;
    });
    return best;
  }
  function profileStats() {
    const p = state.profile;
    const all = allCards();
    const known = all.filter(function (c) { return state.cards[c.id] === 'known'; }).length;
    const rated = all.filter(function (c) { return state.cards[c.id] === 'known' || state.cards[c.id] === 'unknown'; }).length;
    const unknown = all.filter(function (c) { return state.cards[c.id] === 'unknown'; }).length;
    const passedLessons = LESSONS.filter(function (l) { return isPassed(l.id); }).length;
    const activeDays = Object.keys(p.days).filter(function (k) { return p.days[k] > 0; }).length;
    const streak = streakFromDays(p.days);
    const bestStreak = Math.max(streak, bestStreakFromDays(p.days));
    return {
      known: known, ratedCards: rated, unknown: unknown, totalCards: all.length,
      passedLessons: passedLessons, activeDays: activeDays, streak: streak, bestStreak: bestStreak,
      goalDays: Object.keys(p.goalDays || {}).filter(function (k) { return p.goalDays[k]; }).length,
      listenedDialogue: !!p.listenedDialogue, finalPassed: !!(state.final && state.final.passed),
      todayCount: p.days[todayKey()] || 0, goal: p.goal
    };
  }
  function checkAchievements() {
    const s = profileStats();
    const unlocked = [];
    ACHIEVEMENTS.forEach(function (a) {
      if (state.profile.achievements[a.id]) return;
      if (a.progress(s) >= a.target) {
        state.profile.achievements[a.id] = todayKey();
        unlocked.push(a);
      }
    });
    return unlocked;
  }
  // Засчитать учебное действие: +1 к цели дня, проверка цели и достижений.
  function activityBump(n) {
    const p = state.profile;
    const key = todayKey();
    p.days[key] = (p.days[key] || 0) + (n || 1);
    if (!p.created || key < p.created) p.created = key;
    let goalJustMet = false;
    if (p.days[key] >= p.goal && !p.goalDays[key]) { p.goalDays[key] = true; goalJustMet = true; }
    const unlocked = checkAchievements();
    saveState();
    updateChrome();
    if (unlocked.length) {
      toast('Достижение открыто: ' + unlocked.map(function (a) { return a.title; }).join(', '));
    } else if (goalJustMet) {
      toast('Цель дня выполнена! Серия: ' + daysWord(streakFromDays(p.days)));
    }
    return unlocked;
  }
  function updateChrome() {
    const s = profileStats();
    if (topStreakText) {
      topStreakText.textContent = s.streak > 0 ? daysWord(s.streak) + ' подряд' : 'Начни серию';
    }
    if (sideCardsCount) {
      const left = s.totalCards - s.known;
      sideCardsCount.textContent = String(left);
      sideCardsCount.classList.toggle('hot', s.unknown > 0);
      sideCardsCount.title = 'Осталось выучить слов: ' + left + (s.unknown ? ' · «Не знаю»: ' + s.unknown : '');
    }
    syncAccountAvatar();
  }

  // ======================================================
  //  АККАУНТ И ОБЛАЧНАЯ СИНХРОНИЗАЦИЯ (Firebase, js/cloud.js)
  //  Локальные данные — главные: без входа всё работает как раньше.
  //  После входа прогресс объединяется с облачным (mergeStates) и
  //  отправляется в Firestore с задержкой ~2 с после каждого изменения.
  // ======================================================
  const Cloud = window.ImpariamoCloud || null;
  let cloudUser = null;            // firebase.User | null
  let cloudReady = false;          // SDK загружен, слушатель входа подключён
  let cloudLoading = null;         // Promise загрузки SDK
  let cloudLoadError = false;      // не удалось загрузить SDK
  let syncState = { status: 'guest', lastAt: 0, error: '' };
  let syncTimer = null;
  let syncInFlight = null;
  let syncQueued = false;
  let cloudResetPending = false;   // «Сбросить весь прогресс»: перезаписать облако без слияния
  let applyingRemote = false;

  // Состояние экрана «Аккаунт» (переживает перерисовки, пока открыт раздел)
  let accountMode = 'login';       // 'login' | 'register' | 'forgot'
  let accountMsg = null;           // { type: 'ok' | 'error' | 'info', text }
  let accountEmail = '';           // подставляется в форму после ошибки
  let accountShowDelete = false;

  function cloudAvailable() { return !!(Cloud && Cloud.available()); }

  function ensureCloud() {
    if (!cloudAvailable()) return Promise.resolve(false);
    if (cloudReady) return Promise.resolve(true);
    if (cloudLoading) return cloudLoading;
    cloudLoadError = false;
    cloudLoading = Cloud.init(onCloudAuth, onCloudRedirectError, onCloudRedirectResult).then(function () {
      cloudLoading = null;
      cloudReady = true;
      if (cloudUser) {
        setSyncState('saving');
        syncNow();
      }
      return true;
    }).catch(function () {
      cloudLoading = null;
      cloudLoadError = true;
      return false;
    });
    return cloudLoading;
  }

  function onCloudRedirectError(err) {
    const text = Cloud.errorMessage(err);
    if (!text) return;
    accountMsg = { type: 'error', text: text };
    toast(text);
  }

  // Успешный возврат после входа или привязки Google через перенаправление.
  function onCloudRedirectResult(res) {
    if (!res || !res.user) return;
    cloudUser = res.user;
    if (res.operationType === 'link') {
      accountMsg = { type: 'ok', text: 'Google привязан. Теперь можно входить через Google.' };
      toast('Google привязан к аккаунту');
    }
    if (currentRoute.name === 'account') renderAccount();
    else if (currentRoute.name === 'profile') renderProfile();
    updateChrome();
  }

  function onCloudAuth(user) {
    const prev = cloudUser;
    cloudUser = user || null;
    if (cloudUser && (!prev || prev.uid !== cloudUser.uid)) {
      // вход (или смена аккаунта): объединяем локальный и облачный прогресс
      cloudResetPending = false;
      if (cloudReady) { setSyncState('saving'); syncNow(); }
      if (currentRoute.name === 'account') renderAccount();
    } else if (!cloudUser && prev) {
      // выход: локальный прогресс остаётся в браузере
      cancelScheduledSync();
      syncInFlight = null;
      syncQueued = false;
      cloudResetPending = false;
      setSyncState('guest');
      if (currentRoute.name === 'account') renderAccount();
      else if (currentRoute.name === 'profile') renderProfile();
      else if (currentRoute.name === 'home') renderHome();
    }
    updateChrome();
    updateSyncIndicators();
  }

  function setSyncState(status) {
    syncState.status = status;
    updateSyncIndicators();
  }

  function cancelScheduledSync() {
    if (syncTimer) { clearTimeout(syncTimer); syncTimer = null; }
  }

  function scheduleCloudSync(delay) {
    if (!cloudReady || !cloudUser || applyingRemote || !Cloud) return;
    if (typeof delay === 'number' && delay === 0) {
      cancelScheduledSync();
      syncNow();
      return;
    }
    if (syncTimer) clearTimeout(syncTimer);
    // Сразу показываем «Сохранение…» (или «Нет сети…»), не дожидаясь дебаунса.
    if (typeof navigator !== 'undefined' && navigator.onLine === false) setSyncState('offline');
    else if (syncState.status !== 'saving') setSyncState('saving');
    syncTimer = setTimeout(function () { syncTimer = null; syncNow(); }, typeof delay === 'number' ? delay : 2000);
  }

  function syncNow() {
    if (!cloudReady || !cloudUser || !Cloud) return Promise.resolve();
    if (syncInFlight) { syncQueued = true; return syncInFlight; }
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      setSyncState('offline');
      return Promise.resolve();
    }
    const uid = cloudUser.uid;
    const localSnapshot = JSON.parse(JSON.stringify(state));
    const replace = cloudResetPending;
    setSyncState('saving');
    let p = null;
    p = Cloud.sync(uid, localSnapshot, { replace: replace }).then(function (merged) {
      if (syncInFlight !== p) return;
      syncInFlight = null;
      if (!cloudUser || cloudUser.uid !== uid) return;
      if (replace) cloudResetPending = false;
      let changed = false;
      let needsMore = false;
      applyingRemote = true;
      try {
        // Пока шла транзакция, пользователь мог что-то отметить: ещё раз объединяем
        // текущее локальное состояние с тем, что уже записано в облако.
        const next = Cloud.mergeStates(state, merged);
        const nextJson = JSON.stringify(next);
        changed = nextJson !== JSON.stringify(state);
        needsMore = nextJson !== JSON.stringify(merged);
        if (changed) {
          state = normalizeState(next);
          persistLocal();
        }
      } finally { applyingRemote = false; }
      syncState.lastAt = Date.now();
      setSyncState('saved');
      if (changed) afterRemoteApplied();
      if (needsMore) { syncQueued = false; scheduleCloudSync(500); }
      else if (syncQueued) { syncQueued = false; scheduleCloudSync(500); }
    }).catch(function (err) {
      if (syncInFlight !== p) return;
      syncInFlight = null;
      if (!cloudUser || cloudUser.uid !== uid) return;
      const code = err && (err.code || err.message) || '';
      const offline = (typeof navigator !== 'undefined' && navigator.onLine === false) ||
        code === 'unavailable' || code === 'deadline-exceeded';
      if (offline) {
        setSyncState('offline');
      } else {
        syncState.error = Cloud.errorMessage(err);
        syncState.status = 'error';
        updateSyncIndicators();
      }
      if (syncQueued) { syncQueued = false; scheduleCloudSync(3000); }
    });
    syncInFlight = p;
    return p;
  }

  // Облачные изменения применились к локальному state: обновляем интерфейс.
  function afterRemoteApplied() {
    updateChrome();
    updateSidebar(currentRoute);
    updateSyncIndicators();
    if (currentRoute.name === 'profile') renderProfile();
    else if (currentRoute.name === 'home') renderHome();
    else if (currentRoute.name === 'account' && !isEditingInView()) renderAccount();
  }

  function isEditingInView() {
    const el = document.activeElement;
    if (!el || !view.contains(el)) return false;
    const tag = el.tagName ? el.tagName.toLowerCase() : '';
    return tag === 'input' || tag === 'textarea' || tag === 'select';
  }

  function maybePullCloud() {
    if (!cloudReady || !cloudUser) return;
    if (Date.now() - syncState.lastAt < 4000 && syncState.status !== 'offline') return;
    syncNow();
  }

  function fmtSyncTime(ms) {
    if (!ms) return '';
    const d = new Date(ms);
    const now = new Date();
    const time = pad2(d.getHours()) + ':' + pad2(d.getMinutes());
    if (dayKey(d) === dayKey(now)) return 'сегодня в ' + time;
    const y = addDays(now, -1);
    if (dayKey(d) === dayKey(y)) return 'вчера в ' + time;
    return d.getDate() + '.' + pad2(d.getMonth() + 1) + '.' + d.getFullYear() + ' в ' + time;
  }

  function syncStatusInfo() {
    const st = syncState.status;
    if (st === 'saving') return { cls: 'saving', label: 'Сохранение…' };
    if (st === 'saved') return { cls: 'ok', label: 'Сохранено' };
    if (st === 'offline') return { cls: 'warn', label: 'Нет сети — сохраним позже' };
    if (st === 'error') return { cls: 'err', label: 'Ошибка синхронизации' };
    return { cls: 'idle', label: 'Готово к синхронизации' };
  }

  // Обновляет индикаторы синхронизации на страницах «Аккаунт» и «Профиль» без перерисовки форм.
  function updateSyncIndicators() {
    const info = syncStatusInfo();
    document.querySelectorAll('[data-sync-badge]').forEach(function (el) {
      el.textContent = info.label;
      el.className = 'sync-badge sync-' + info.cls;
    });
    const timeText = syncState.lastAt ? 'Последняя синхронизация: ' + fmtSyncTime(syncState.lastAt) : 'Синхронизация ещё не выполнялась';
    document.querySelectorAll('[data-sync-time]').forEach(function (el) { el.textContent = timeText; });
    document.querySelectorAll('[data-sync-error]').forEach(function (el) {
      el.textContent = syncState.status === 'error' ? (syncState.error || '') : '';
      el.hidden = syncState.status !== 'error';
    });
    document.querySelectorAll('[data-sync-btn]').forEach(function (el) {
      el.disabled = syncState.status === 'saving';
    });
  }

  // ---------- Аватар и подпись пользователя ----------
  // Почта из аккаунта (у Google-входа она может лежать только в providerData).
  function userAccountEmail() {
    return cloudUser ? Cloud.userEmail(cloudUser) : '';
  }
  function userInitial() {
    if (!cloudUser) return 'Я';
    const name = (cloudUser.displayName || '').trim();
    const src = name || userAccountEmail();
    return src ? src.charAt(0).toUpperCase() : 'A';
  }
  function userDisplayName() {
    if (!cloudUser) return 'Гость';
    return (cloudUser.displayName || '').trim() || 'Без имени';
  }
  function syncAccountAvatar() {
    const top = document.getElementById('topAvatar');
    if (top) {
      top.textContent = userInitial();
      top.classList.toggle('signed-in', !!cloudUser);
      top.setAttribute('aria-label', cloudUser ? 'Аккаунт: ' + userAccountEmail() : 'Аккаунт');
      top.setAttribute('title', cloudUser ? (cloudUser.displayName || userAccountEmail() || 'Аккаунт') : 'Войти в аккаунт');
    }
  }

  // ---------- Размер текста: A / A+ ----------
  function applyFont(size, persist) {
    const lg = size === 'lg';
    document.documentElement.classList.toggle('font-lg', lg);
    document.querySelectorAll('[data-font]').forEach(function (btn) {
      const on = btn.getAttribute('data-font') === size;
      btn.classList.toggle('active', on);
      btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    if (persist) { try { window.localStorage.setItem(FONT_KEY, size); } catch (e) { /* ignore */ } }
  }

  // ---------- Иллюстрации и мнемоники карточек ----------
  function mediaOf(id) { return MEDIA[id] || {}; }
  function imgOf(id) { return mediaOf(id).img || ''; }
  function mnemonicOf(id) { return mediaOf(id).m || ''; }
  function iconImg(file, cls, alt) {
    return '<img' + (cls ? ' class="' + cls + '"' : '') + ' src="img/icons/' + esc(file) + '" alt="' + esc(alt || '') + '" loading="lazy">';
  }
  const PLAY_SVG = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5.5v13l11-6.5-11-6.5Z"/></svg>';
  const FLAME_SVG = '<svg class="flame" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M12.4 2.6c.7 3-1.6 4.6-2.7 6.5-1 1.7-.8 3.2.2 4.3-.1-1.7.8-2.9 2-3.9.2 2.1 1.6 3.2 2.6 4.6 1 1.4 1.2 3 .4 4.5 2.1-1.1 3.6-3.3 3.6-5.9 0-4.3-3.3-6.8-6.1-10.1Z" fill="#E57A32"/><path d="M11.9 21.4c2.8 0 5-2 5-4.8 0-1.9-1-3.3-2.5-4.5-.3 1.6-1.4 2.5-2.6 3.2-.1-1.3-.7-2.4-1.6-3.3-1.5 1.5-2.6 3.1-2.6 5 0 2.6 1.9 4.4 4.3 4.4Z" fill="#F3B545"/></svg>';
  const TICK_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>';

  function toast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toastEl.classList.remove('show'); }, 2600);
  }
  function speakBtn(text, cls) {
    return '<button type="button" class="' + (cls || 'icon-btn') + '" data-speak="' + esc(text) + '" aria-label="Прослушать: ' + esc(text) + '" title="Прослушать">' + PLAY_SVG + '</button>';
  }

  // ---------- Speech: встроенные аудиозаписи → голос браузера ----------
  // Для всех слов, примеров и реплик диалогов курса заранее записаны итальянские
  // аудиоклипы (audio/*.mp3, итальянский женский голос Piper TTS). Они работают
  // в любом браузере и без интернета — итальянский голос ОС не нужен.
  // Если клип почему-то не загрузился, включается запасной вариант: Web Speech API.
  const AUDIO = (window.ITALIANO_AUDIO && window.ITALIANO_AUDIO.clips) || {};
  const AUDIO_BASE = (window.ITALIANO_AUDIO && window.ITALIANO_AUDIO.base) || 'audio/';

  let voices = [];
  function loadVoices() {
    if (!('speechSynthesis' in window)) return;
    try { voices = window.speechSynthesis.getVoices() || []; } catch (e) { voices = []; }
  }
  if ('speechSynthesis' in window) {
    loadVoices();
    if (typeof window.speechSynthesis.onvoiceschanged !== 'undefined') {
      window.speechSynthesis.onvoiceschanged = loadVoices;
    }
  }
  function pickItalianVoice() {
    if (!voices.length) loadVoices();
    for (let i = 0; i < voices.length; i++) {
      if (voices[i].lang && voices[i].lang.toLowerCase().indexOf('it') === 0) return voices[i];
    }
    for (let i = 0; i < voices.length; i++) {
      if (/ital/i.test(voices[i].name || '')) return voices[i];
    }
    return null;
  }
  function makeUtterance(text) {
    const u = new SpeechSynthesisUtterance(text);
    u.lang = 'it-IT';
    u.rate = 0.9;
    const v = pickItalianVoice();
    if (v) u.voice = v;
    return u;
  }

  let player = null;       // текущий Audio-элемент
  let playingBtn = null;   // кнопка, которую сейчас озвучиваем
  let voiceWarned = false; // предупреждение про голос браузера показываем один раз

  function setPlayingBtn(btn) {
    if (playingBtn && playingBtn !== btn) playingBtn.classList.remove('playing');
    playingBtn = btn || null;
    if (playingBtn) playingBtn.classList.add('playing');
  }
  function clipFile(text) {
    return Object.prototype.hasOwnProperty.call(AUDIO, text) ? AUDIO[text] : null;
  }
  function stopSpeech() {
    if (player) {
      try {
        player.onended = null; player.onerror = null;
        player.pause();
        player.removeAttribute('src');
        player.load();
      } catch (e) { /* ignore */ }
      player = null;
    }
    if ('speechSynthesis' in window) { try { window.speechSynthesis.cancel(); } catch (e) { /* ignore */ } }
    setPlayingBtn(null);
  }
  function playClip(text, onDone, onFail) {
    const file = clipFile(text);
    if (!file || typeof Audio === 'undefined') { onFail(); return; }
    let a;
    try { a = new Audio(AUDIO_BASE + file); } catch (e) { onFail(); return; }
    let finished = false;
    function finish(ok) {
      if (finished) return;
      finished = true;
      if (player === a) player = null;
      if (ok) { if (onDone) onDone(); }
      else { if (onFail) onFail(); }
    }
    a.onended = function () { finish(true); };
    a.onerror = function () { finish(false); };
    player = a;
    let p;
    try { p = a.play(); } catch (e) { finish(false); return; }
    if (p && typeof p.then === 'function') {
      p.then(function () { /* воспроизведение началось */ }, function () { finish(false); });
    }
  }
  function webSpeakSingle(text) {
    if (!('speechSynthesis' in window)) {
      setPlayingBtn(null);
      toast('Не удалось воспроизвести озвучку');
      return;
    }
    try {
      window.speechSynthesis.cancel();
      if (!pickItalianVoice() && !voiceWarned) {
        voiceWarned = true;
        toast('Встроенная запись недоступна, итальянский голос браузера не найден — используется голос по умолчанию');
      }
      const u = makeUtterance(text);
      u.onend = function () { setPlayingBtn(null); };
      u.onerror = function () { setPlayingBtn(null); };
      window.speechSynthesis.speak(u);
    } catch (e) { setPlayingBtn(null); toast('Не удалось воспроизвести озвучку'); }
  }
  function speak(text, btn) {
    if (!text) return;
    stopSpeech();
    setPlayingBtn(btn || null);
    if (clipFile(text)) {
      playClip(text, function () { setPlayingBtn(null); }, function () { webSpeakSingle(text); });
    } else {
      webSpeakSingle(text);
    }
  }
  function speakSequence(texts, btn, onDone) {
    stopSpeech();
    const list = (texts || []).filter(function (t) { return t && String(t).trim(); });
    if (!list.length) return;
    setPlayingBtn(btn || null);
    let i = 0;

    function webRemaining(currentText) {
      setPlayingBtn(null);
      const rest = [currentText].concat(list.slice(i)).filter(function (t) { return t && String(t).trim(); });
      i = list.length;
      function done() { if (typeof onDone === 'function') { try { onDone(); } catch (e) { /* ignore */ } } }
      if (!('speechSynthesis' in window)) { toast('Не удалось воспроизвести озвучку'); return; }
      try {
        window.speechSynthesis.cancel();
        if (!pickItalianVoice() && !voiceWarned) {
          voiceWarned = true;
          toast('Встроенная запись недоступна, итальянский голос браузера не найден — используется голос по умолчанию');
        }
        rest.forEach(function (t, k) {
          const u = makeUtterance(t);
          if (k === rest.length - 1) { u.onend = done; u.onerror = done; }
          window.speechSynthesis.speak(u);
        });
      } catch (e) { toast('Не удалось воспроизвести озвучку'); }
    }
    function next() {
      if (i >= list.length) { setPlayingBtn(null); if (typeof onDone === 'function') { try { onDone(); } catch (e) { /* ignore */ } } return; }
      const text = list[i++];
      if (!clipFile(text)) { webRemaining(text); return; }
      playClip(text, next, function () { webRemaining(text); });
    }
    next();
  }

  // ---------- Cards data ----------
  function allCards() {
    const out = [];
    LESSONS.forEach(function (lesson) {
      (lesson.vocab || []).forEach(function (v, i) {
        out.push({
          id: lesson.id + '-' + i,
          lessonId: lesson.id,
          lessonTitle: 'Урок ' + lesson.id + '. ' + lesson.title,
          it: v.it, tr: v.tr || '', ru: v.ru, ex: v.ex || '', exRu: v.exRu || ''
        });
      });
    });
    return out;
  }
  function countKnown() {
    return allCards().filter(function (c) { return state.cards[c.id] === 'known'; }).length;
  }

  // ---------- Sidebar ----------
  function buildLessonNav() {
    lessonNav.innerHTML = LESSONS.map(function (l) {
      const passed = isPassed(l.id);
      const meta = lessonMeta(l.id);
      return '<a class="lesson-link' + (passed ? ' done' : '') + '" href="#/lesson/' + l.id + '" data-lesson="' + l.id + '">' +
        '<span class="n">' + (passed ? '✓' : pad2(l.id)) + '</span>' +
        '<span class="t">' + esc(meta.short || l.short || l.title) + '</span>' +
        (passed ? '<span class="check">✓</span>' : '') +
        '</a>';
    }).join('');
  }
  function updateSidebar(route) {
    route = route || currentRoute;
    const passedCount = LESSONS.filter(function (l) { return isPassed(l.id); }).length;
    sideProgressText.textContent = passedCount + ' / ' + LESSONS.length;
    sideProgressBar.style.width = (LESSONS.length ? Math.round(passedCount / LESSONS.length * 100) : 0) + '%';

    buildLessonNav();

    document.querySelectorAll('.side-link').forEach(function (a) {
      const key = a.getAttribute('data-nav');
      const on = key === route.name || (key === 'home' && route.name === 'lesson');
      a.classList.toggle('active', on);
    });
    document.querySelectorAll('.lesson-link').forEach(function (a) {
      a.classList.toggle('active', route.name === 'lesson' && +a.getAttribute('data-lesson') === route.id);
    });
    updateChrome();
  }

  // ---------- Routing ----------
  function parseHash() {
    const h = (location.hash || '#/home').replace(/^#\/?/, '').split('?')[0];
    const parts = h.split('/');
    if (parts[0] === 'lesson') {
      const id = parseInt(parts[1], 10);
      return { name: 'lesson', id: id };
    }
    if (parts[0] === 'cards') return { name: 'cards' };
    if (parts[0] === 'final') return { name: 'final' };
    if (parts[0] === 'profile') return { name: 'profile' };
    if (parts[0] === 'account') return { name: 'account' };
    return { name: 'home' };
  }
  function setCrumb(text) {
    if (crumbCurrent) crumbCurrent.textContent = text;
    document.title = 'Impariamo! — ' + text;
  }
  function handleRoute() {
    closeSidebar();
    stopSpeech();
    cardsFlipped = false;
    currentRoute = parseHash();
    window.scrollTo(0, 0);
    if (currentRoute.name === 'lesson') {
      const lesson = getLesson(currentRoute.id);
      if (!lesson) { location.hash = '#/home'; return; }
      setCrumb('Урок ' + lesson.id + ' · ' + (lesson.title || ''));
      updateSidebar(currentRoute);
      renderLesson(lesson);
    } else if (currentRoute.name === 'cards') {
      setCrumb('Карточки слов');
      updateSidebar(currentRoute);
      resetCardsPass();
      renderCards();
    } else if (currentRoute.name === 'final') {
      setCrumb('Итоговый тест A1');
      updateSidebar(currentRoute);
      renderFinal();
    } else if (currentRoute.name === 'profile') {
      setCrumb('Профиль и прогресс');
      updateSidebar(currentRoute);
      renderProfile();
    } else if (currentRoute.name === 'account') {
      setCrumb('Аккаунт');
      updateSidebar(currentRoute);
      renderAccount();
    } else {
      currentRoute = { name: 'home' };
      setCrumb('Программа курса');
      updateSidebar(currentRoute);
      renderHome();
    }
    // Табы урока: плавный переход к разделу без смены маршрута
    view.querySelectorAll('a[href^="#"]').forEach(function (a) {
      const href = a.getAttribute('href');
      if (href.indexOf('#/') === 0 || href === '#') return;
      a.addEventListener('click', function (e) {
        e.preventDefault();
        view.querySelectorAll('.lesson-tab').forEach(function (t) { t.classList.remove('active'); });
        a.classList.add('active');
        const target = document.getElementById(href.slice(1));
        if (target) target.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    });
  }

  // ---------- Sidebar mobile ----------
  function openSidebar() {
    sidebar.classList.add('open');
    backdrop.classList.add('show');
    burgerBtn.setAttribute('aria-expanded', 'true');
  }
  function closeSidebar() {
    sidebar.classList.remove('open');
    backdrop.classList.remove('show');
    burgerBtn.setAttribute('aria-expanded', 'false');
  }

  // ======================================================
  //  HOME
  // ======================================================
  function lessonProgress(l) {
    const st = state.lessons[l.id] || {};
    const exTotal = (l.exercises || []).length;
    const exDone = Math.min(exTotal, Object.keys(st.exercises || {}).length);
    const testPassed = !!(st.test && st.test.passed);
    const testPart = testPassed ? 1 : (st.test && st.test.total ? 0.5 * (st.test.best / st.test.total) : 0);
    let pct = Math.round(((exTotal ? exDone / exTotal : 1) * 0.5 + testPart * 0.5) * 100);
    if (passedAll(l)) pct = 100;
    const total = exTotal + 1;
    const done = exDone + (st.test ? 1 : 0);
    const mins = Math.max(2, Math.round((100 - pct) * 0.25));
    return { pct: pct, done: done, total: total, mins: mins, exDone: exDone, exTotal: exTotal, testPassed: testPassed };
  }
  function passedAll(l) { return isPassed(l.id); }
  function goalRingHtml(today, goal, extraCls) {
    const pct = Math.min(100, Math.round(today / goal * 100));
    return '<div class="ring ' + (extraCls || '') + '" style="--p:' + pct + '" role="img" aria-label="Цель дня выполнена на ' + pct + '%"><div><strong>' + today + '</strong><small>из ' + goal + '</small></div></div>';
  }
  function startOfWeek(d) {
    const x = new Date(d.getFullYear(), d.getMonth(), d.getDate());
    return addDays(x, -((x.getDay() + 6) % 7));
  }
  function currentWeek() {
    const now = new Date();
    const today = todayKey();
    const mon = startOfWeek(now);
    const labels = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];
    const out = [];
    for (let i = 0; i < 7; i++) {
      const d = addDays(mon, i);
      const k = dayKey(d);
      out.push({ key: k, label: labels[i], n: d.getDate(), isToday: k === today, count: state.profile.days[k] || 0, met: !!(state.profile.goalDays[k] || (state.profile.days[k] || 0) >= state.profile.goal) });
    }
    return out;
  }

  // ======================================================
  //  HOME
  // ======================================================
  function renderHome() {
    const passedCount = LESSONS.filter(function (l) { return isPassed(l.id); }).length;
    const s = profileStats();
    const nextLesson = LESSONS.filter(function (l) { return !isPassed(l.id); })[0] || null;
    const tpl = document.getElementById('heroTpl');
    const heroStageHtml = tpl ? tpl.innerHTML : '';
    const leftToday = Math.max(0, s.goal - s.todayCount);
    const goalPct = Math.min(100, Math.round(s.todayCount / s.goal * 100));

    let continueHtml;
    if (nextLesson) {
      const lp = lessonProgress(nextLesson);
      const meta = lessonMeta(nextLesson.id);
      continueHtml =
        '<div class="continue-card reveal">' +
          '<div class="cc-top">' +
            '<span class="cc-kicker">Lezione ' + nextLesson.id + ' · ' + (lp.pct > 0 ? 'продолжение' : 'начало курса') + '</span>' +
            '<span class="cc-pill">' + (lp.pct > 0 ? '≈ ' + lp.mins + ' мин осталось' : '≈ 25 минут') + '</span>' +
          '</div>' +
          '<div>' +
            '<h3>' + esc(meta.it || nextLesson.title) + '</h3>' +
            '<p>' + esc(nextLesson.subtitle) + '.</p>' +
          '</div>' +
          '<div class="cc-progress">' +
            '<div class="bar"><i style="width:' + lp.pct + '%"></i></div>' +
            '<div class="meta"><span>Пройдено ' + lp.done + ' из ' + lp.total + ' разделов</span><span>' + lp.pct + '%</span></div>' +
          '</div>' +
          '<div class="cc-actions">' +
            '<a class="btn btn-cream btn-sm" href="#/lesson/' + nextLesson.id + '">' + (lp.pct > 0 ? 'Продолжить урок' : 'Начать урок') + ' →</a>' +
            '<a class="minor" href="#/cards?deck=' + nextLesson.id + '">Повторить слова урока</a>' +
          '</div>' +
        '</div>';
    } else {
      continueHtml =
        '<div class="continue-card reveal">' +
          '<div class="cc-top">' +
            '<span class="cc-kicker">Traguardo · все 12 уроков пройдены</span>' +
            '<span class="cc-pill">Финишная прямая</span>' +
          '</div>' +
          '<div>' +
            '<h3>Esame finale A1</h3>' +
            '<p>Остался итоговый тест из 30 вопросов по всему курсу. Порог — 70% верных ответов.</p>' +
          '</div>' +
          '<div class="cc-actions">' +
            '<a class="btn btn-cream btn-sm" href="#/final">Пройти итоговый тест →</a>' +
            '<a class="minor" href="#/cards?deck=unknown">Повторить «Не знаю»</a>' +
          '</div>' +
        '</div>';
    }

    const goalCardHtml =
      '<div class="goal-card card reveal">' +
        '<div class="goal-top">' +
          goalRingHtml(s.todayCount, s.goal) +
          '<div class="goal-copy">' +
            '<div class="eyebrow">Цель на сегодня</div>' +
            '<h3>' + (leftToday ? 'Осталось ' + leftToday + ' ' + plural(leftToday, 'шаг', 'шага', 'шагов') : 'Цель дня выполнена!') + '</h3>' +
            '<p>' + (leftToday ? 'Карточки, упражнения и тесты суммируются — ещё пара минут, и день засчитан.' : 'Сегодня уже ' + s.todayCount + ' ' + plural(s.todayCount, 'действие', 'действия', 'действий') + '. Можно заниматься дальше — серия уже в кармане.') + '</p>' +
          '</div>' +
        '</div>' +
        '<div class="goal-actions">' +
          '<span class="streak">' + FLAME_SVG + 'Серия <b>' + daysWord(s.streak) + '</b></span>' +
          '<a class="link-arrow" href="#/cards">К карточкам →</a>' +
        '</div>' +
      '</div>';

    const lessonCards = LESSONS.map(function (l) {
      const passed = isPassed(l.id);
      const lp = lessonProgress(l);
      const active = !passed && hasActivity(l.id);
      const meta = lessonMeta(l.id);
      let badge, cls = '';
      if (passed) { cls = ' done'; badge = '<span class="badge badge-green">✓ Пройден</span>'; }
      else if (active) { cls = ' current'; badge = '<span class="badge badge-terra">Сейчас · ' + lp.pct + '%</span>'; }
      else badge = '<span class="badge badge-grey">Впереди</span>';
      return '<a class="lesson-card' + cls + '" href="#/lesson/' + l.id + '">' +
        '<div class="lc-top"><span class="lc-icon">' + iconImg(meta.icon, '', '') + '</span><span class="lc-num">' + pad2(l.id) + '</span></div>' +
        '<h3>' + esc(l.title) + '</h3>' +
        '<div class="lc-it">' + esc(meta.it || l.subtitle) + '</div>' +
        '<div class="lc-meta">' + badge + '<span>' + (l.vocab || []).length + ' ' + plural((l.vocab || []).length, 'слово', 'слова', 'слов') + '</span></div>' +
        (active ? '<div class="lc-progress"><i style="width:' + lp.pct + '%"></i></div>' : '') +
        '</a>';
    }).join('');

    let finalStatus = '';
    if (state.final && typeof state.final.best === 'number') {
      finalStatus = '<span class="badge ' + (state.final.passed ? 'badge-green' : 'badge-sole') + '">Лучший результат: ' + state.final.best + ' / ' + state.final.total + '</span>';
    }

    const paneMnemonic = mnemonicOf('10-12') || '«Па́нэ» — представь панель-поднос, на которой лежит свежий хлеб.';
    const audioCount = Object.keys(AUDIO).length;
    const unknownCount = s.unknown;

    view.innerHTML =
      '<section class="hero">' +
        '<div class="hero-copy reveal">' +
          '<div class="eyebrow hero-eyebrow">Corso d\'italiano · Livello A1</div>' +
          '<h1>Итальянский с нуля — <em>senza paura.</em></h1>' +
          '<p class="hero-lead">12 коротких уроков, живые диалоги и 365 слов, которые запоминаются с картинками, мнемониками и голосом. По 20 минут в день — и ты уже говоришь.</p>' +
          '<div class="hero-actions">' +
            '<a class="btn btn-primary" href="' + (nextLesson ? '#/lesson/' + nextLesson.id : '#/final') + '">' + (nextLesson ? (passedCount > 0 ? 'Продолжить урок ' + nextLesson.id : 'Начать урок 1') : 'Итоговый тест A1') + ' <span aria-hidden="true">→</span></a>' +
            '<a class="btn btn-light" href="#/cards">Карточки слов</a>' +
            (unknownCount ? '<a class="btn btn-light" href="#/cards" data-go-unknown>Повторить «Не знаю» (' + unknownCount + ')</a>' : '') +
          '</div>' +
          '<div class="hero-facts">' +
            '<span>' + TICK_SVG + '<b>365</b> слов с иллюстрациями и мнемониками</span>' +
            '<span>' + TICK_SVG + '<b>' + audioCount + '</b> озвученных фраз</span>' +
            '<span>' + TICK_SVG + 'без регистрации</span>' +
          '</div>' +
        '</div>' +
        heroStageHtml +
      '</section>' +

      '<section class="stats reveal" aria-label="Курс в цифрах">' +
        '<div class="stat"><strong>12</strong><span>коротких уроков</span></div>' +
        '<div class="stat"><strong>365</strong><span>слов с картинками и мнемониками</span></div>' +
        '<div class="stat"><strong>' + audioCount + '</strong><span>озвученных фраз встроенным голосом</span></div>' +
        '<div class="stat"><strong>' + passedCount + ' <small>/ ' + LESSONS.length + '</small></strong><span>уроков пройдено · слов «Знаю»: ' + s.known + '</span></div>' +
      '</section>' +

      '<section class="dash-grid">' + continueHtml + goalCardHtml + '</section>' +

      '<section>' +
        '<div class="section-head">' +
          '<div>' +
            '<h2>12 уроков — от «Ciao!» до <em>conversazione</em></h2>' +
            '<p>Каждый урок опирается на предыдущий: грамматика, живой диалог, слова с мнемониками, упражнения и мини-тест. Тест сдан, если верно не меньше 70% ответов.</p>' +
          '</div>' +
          '<a class="link-arrow" href="#/profile">Мой прогресс →</a>' +
        '</div>' +
        '<div class="lesson-grid">' + lessonCards + '</div>' +
      '</section>' +

      '<section class="final-banner reveal">' +
        '<div>' +
          '<div class="eyebrow">Esame finale · livello A1</div>' +
          '<h2>Итоговый тест A1 ' + finalStatus + '</h2>' +
          '<p>30 вопросов по всем темам курса: грамматика, лексика, предлоги, времена. Порог — 70%.</p>' +
        '</div>' +
        '<a class="btn btn-green" href="#/final">Перейти к тесту →</a>' +
      '</section>' +

      '<section class="bento">' +
        '<div class="feature-card reveal">' +
          '<div class="eyebrow">Perché funziona</div>' +
          '<div class="feature-split">' +
            '<div class="demo-flash">' +
              '<div class="pic">' + iconImg('pane.svg', '', 'Хлеб') + '</div>' +
              '<strong>il pane</strong>' +
              '<small>[иль па́нэ] · хлеб</small>' +
              '<div class="hint"><b>Как запомнить:</b> ' + esc(paneMnemonic) + '</div>' +
            '</div>' +
            '<div>' +
              '<h2>Карточки, которые <em>запоминаются</em></h2>' +
              '<p>Каждое слово оживает: картинка, звук, пример и короткая мнемоника. А слова, отмеченные «Не знаю», сами собираются в отдельную колоду для повторения.</p>' +
              '<ul class="check-list">' +
                '<li><span class="tick">✓</span><span><b>365 мнемоник</b> — для каждого слова курса, включая абстрактные.</span></li>' +
                '<li><span class="tick">✓</span><span><b>Иллюстрации</b> для конкретных слов — еда, дом, город, природа, животные.</span></li>' +
                '<li><span class="tick">✓</span><span><b>Умное повторение</b> — «Знаю», «Не знаю» и отдельная колода пробелов.</span></li>' +
              '</ul>' +
            '</div>' +
          '</div>' +
        '</div>' +
        '<div class="bento-side">' +
          '<div class="mini-feature">' +
            '<div class="ico"><svg viewBox="0 0 24 24"><path d="M11 5 6 9H3v6h3l5 4V5Z"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M18.5 5.5a9 9 0 0 1 0 13"/></svg></div>' +
            '<div><strong>Живой итальянский голос</strong><span>' + audioCount + ' готовых записей: слова, примеры и диалоги целиком. Работает офлайн и без голосов в системе.</span></div>' +
          '</div>' +
          '<div class="mini-feature">' +
            '<div class="ico terra"><svg viewBox="0 0 24 24"><path d="M12 3v3M12 18v3M4.2 7.5l2.6 1.5M17.2 15l2.6 1.5M4.2 16.5l2.6-1.5M17.2 9l2.6-1.5"/><circle cx="12" cy="12" r="3.4"/></svg></div>' +
            '<div><strong>Цель дня, серия и достижения</strong><span>Видно, сколько осталось до цели и сколько дней подряд ты занимаешься. Прогресс хранится в этом браузере.</span></div>' +
          '</div>' +
          '<div class="mini-feature">' +
            '<div class="ico"><svg viewBox="0 0 24 24"><path d="M5 19.5V6.5A1.5 1.5 0 0 1 6.5 5H19v14.5"/><path d="M5 19.5A1.5 1.5 0 0 0 6.5 21H19v-3.5H6.5"/><path d="M9 9h6M9 12.5h4"/></svg></div>' +
            '<div><strong>Уроки, которые хочется читать</strong><span>Правила — короткими заметками, диалоги — живыми репликами, упражнения с проверкой сразу.</span></div>' +
          '</div>' +
        '</div>' +
      '</section>' +

      '<div class="view-foot">Прогресс сохраняется в этом браузере автоматически: ' + esc(storageNote()) + '.<br>Шрифты Onest и Lora распространяются по лицензии SIL OFL; иллюстрации — OpenMoji (CC BY-SA 4.0) и авторские SVG курса.</div>';

    // оживляем героя: серия, цель, неделя
    const stTitle = document.getElementById('heroStreakTitle');
    const stSub = document.getElementById('heroGoalSub');
    const dots = document.getElementById('heroWeekDots');
    if (stTitle) stTitle.textContent = s.streak > 0 ? daysWord(s.streak) + ' подряд' : 'Начни серию сегодня';
    if (stSub) stSub.textContent = 'Цель дня: ' + Math.min(s.todayCount, 99) + ' из ' + s.goal + (goalPct >= 100 ? ' · выполнено' : '');
    if (dots) {
      dots.innerHTML = currentWeek().map(function (d) {
        if (d.met) return '<i class="on" title="' + d.label + ': цель выполнена">✓</i>';
        if (d.isToday) return '<i class="today" title="Сегодня: ' + d.count + ' из ' + s.goal + '">' + d.n + '</i>';
        return '<i title="' + d.label + '">' + d.n + '</i>';
      }).join('');
    }
  }

  // ======================================================
  //  LESSON
  // ======================================================
  function renderLesson(lesson) {
    const idx = LESSONS.indexOf(lesson);
    const prev = idx > 0 ? LESSONS[idx - 1] : null;
    const next = idx < LESSONS.length - 1 ? LESSONS[idx + 1] : null;
    const st = lessonState(lesson.id) || {};
    const testSt = st.test || null;
    const vocab = lesson.vocab || [];
    const totalVocab = vocab.length;
    const withImg = vocab.filter(function (v, i) { return !!imgOf(lesson.id + '-' + i); }).length;
    const grammarSource = (lesson.sections || []).join('\n');
    const blockCount = (grammarSource.match(/<h3>/g) || []).length || 1;
    const dialogueLines = (lesson.dialogue && lesson.dialogue.lines) || [];
    const dialogueTitle = (lesson.dialogue && lesson.dialogue.title) || 'Диалог';
    const lp = lessonProgress(lesson);
    const testTotal = (lesson.test || []).length;

    let testBadge;
    if (testSt && testSt.passed) testBadge = '<span class="badge badge-green" data-test-badge>✓ Тест сдан: ' + testSt.best + ' / ' + testSt.total + '</span>';
    else if (testSt) testBadge = '<span class="badge badge-sole" data-test-badge>Тест: ' + testSt.best + ' / ' + testSt.total + ' — нужно ' + Math.ceil(testSt.total * PASS_RATIO) + '</span>';
    else testBadge = '<span class="badge badge-grey" data-test-badge>Тест ещё не пройден</span>';

    const dialogueHtml = dialogueLines.map(function (line, i) {
      const who = line.who || (i % 2 ? 'B' : 'A');
      const top = '<span class="who">' + esc(who) + '</span>' + speakBtn(line.it, 'play-mini');
      return '<div class="msg' + (i % 2 ? ' right' : '') + '">' +
        '<span class="ava" aria-hidden="true">' + esc(who.slice(0, 2)) + '</span>' +
        '<div class="bubble">' +
          '<div class="bubble-top">' + (i % 2 ? speakBtn(line.it, 'play-mini') + '<span class="who">' + esc(who) + '</span>' : top) + '</div>' +
          '<span class="it" lang="it">' + esc(line.it) + '</span>' +
          '<span class="ru">' + esc(line.ru || '') + '</span>' +
        '</div>' +
      '</div>';
    }).join('');
    const dialogueTexts = dialogueLines.map(function (l) { return l.it; });

    const vocabHtml = vocab.map(function (v, i) {
      const id = lesson.id + '-' + i;
      const img = imgOf(id);
      return '<div class="vocab-row">' +
        '<div class="vocab-pic p' + ((i % 6) + 1) + '">' +
          (img ? '<img src="' + esc(img) + '" alt="" loading="lazy">' : '<span class="vocab-letter" aria-hidden="true">' + esc(String(v.it || '').replace(/^(il|lo|la|i|gli|le|l')\s*/i, '').charAt(0).toUpperCase() || '•') + '</span>') +
        '</div>' +
        '<div class="vocab-main">' +
          '<div class="w"><strong lang="it">' + esc(v.it) + '</strong>' + (v.tr ? '<small>' + esc(v.tr) + '</small>' : '') + '</div>' +
          '<div class="ru">' + esc(v.ru) + '</div>' +
          (v.ex ? '<div class="ex"><span class="it" lang="it">' + esc(v.ex) + '</span>' + (v.exRu ? ' — ' + esc(v.exRu) : '') + '</div>' : '') +
        '</div>' +
        speakBtn(v.it) +
      '</div>';
    }).join('');

    const asideWords = vocab.map(function (v, i) { return { v: v, img: imgOf(lesson.id + '-' + i), id: lesson.id + '-' + i }; })
      .filter(function (x) { return !!x.img; }).slice(0, 6);

    const allPassedYet = !!(testSt && testSt.passed);
    const nextStepHtml = allPassedYet
      ? '<div class="eyebrow">Урок пройден</div><h3>Test superato!</h3><p>Мини-тест сдан: ' + testSt.best + ' из ' + testSt.total + '. Можно переходить дальше или повторить слова урока в карточках.</p>' +
        (next ? '<a class="btn btn-cream btn-sm" href="#/lesson/' + next.id + '">Урок ' + next.id + ' →</a>' : '<a class="btn btn-cream btn-sm" href="#/final">Итоговый тест →</a>')
      : '<div class="eyebrow">Prossimo passo</div><h3>Мини-тест из ' + testTotal + ' ' + plural(testTotal, 'вопроса', 'вопросов', 'вопросов') + '</h3><p>Ответь на все вопросы и набери не меньше ' + Math.ceil(testTotal * PASS_RATIO) + ' правильных (70%). Ошибки не страшны — можно пересдать.</p><a class="btn btn-cream btn-sm" href="#esercizi">К упражнениям →</a>';

    const coverText = allPassedYet
      ? '<b>Урок пройден</b><small>Тест сдан: ' + testSt.best + ' / ' + testSt.total + '. Повторение закрепит результат.</small>'
      : (lp.pct > 0
        ? '<b>Ты уже в середине</b><small>Пройдено ' + lp.done + ' из ' + lp.total + ' разделов · осталось ≈ ' + lp.mins + ' мин</small>'
        : '<b>Старт урока</b><small>≈ 25 минут до мини-теста</small>');

    view.innerHTML =
      '<section class="lesson-cover reveal">' +
        '<span class="cover-num" aria-hidden="true">' + pad2(lesson.id) + '</span>' +
        '<div class="cover-copy">' +
          '<div class="cover-kicker"><b>Lezione ' + lesson.id + '</b> · Italiano A1 · ≈ 25 минут</div>' +
          '<h1>' + esc(lesson.title) + '</h1>' +
          '<p class="cover-sub">' + esc(lesson.subtitle) + '</p>' +
          '<div class="cover-meta">' +
            '<span class="cover-chip">' + blockCount + ' ' + plural(blockCount, 'блок теории', 'блока теории', 'блоков теории') + '</span>' +
            '<span class="cover-chip">' + totalVocab + ' ' + plural(totalVocab, 'слово', 'слова', 'слов') + '</span>' +
            '<span class="cover-chip">' + dialogueLines.length + ' ' + plural(dialogueLines.length, 'реплика', 'реплики', 'реплик') + ' диалога</span>' +
            '<span class="cover-chip">' + (lesson.exercises || []).length + ' ' + plural((lesson.exercises || []).length, 'упражнение', 'упражнения', 'упражнений') + '</span>' +
          '</div>' +
        '</div>' +
        '<div class="cover-side">' +
          '<div class="cover-progress">' +
            '<div class="ring" style="--p:' + lp.pct + '"><div><strong>' + lp.pct + '%</strong><small>урока</small></div></div>' +
            '<div>' + coverText + '</div>' +
          '</div>' +
        '</div>' +
      '</section>' +

      '<nav class="lesson-tabs" aria-label="Разделы урока">' +
        '<a class="lesson-tab active" href="#teoria">Теория</a>' +
        '<a class="lesson-tab" href="#dialogo">Диалог <span class="count">' + dialogueLines.length + '</span></a>' +
        '<a class="lesson-tab" href="#parole">Слова <span class="count">' + totalVocab + '</span></a>' +
        '<a class="lesson-tab" href="#esercizi">Упражнения <span class="count">' + (lesson.exercises || []).length + '</span></a>' +
        '<a class="lesson-tab" href="#test">Мини-тест <span class="count">' + testTotal + '</span></a>' +
      '</nav>' +

      '<div class="lesson-layout">' +
        '<div class="lesson-main">' +
          '<section class="block reveal" id="teoria">' +
            '<div class="block-head"><div class="block-title"><span class="num">1</span> Грамматика и примеры</div><span class="badge badge-sole">Teoria</span></div>' +
            '<div class="grammar">' + grammarSource + '</div>' +
          '</section>' +

          '<section class="block reveal" id="dialogo">' +
            '<div class="block-head">' +
              '<div class="block-title"><span class="num">2</span> Диалог · ' + esc(dialogueTitle) + '</div>' +
              '<button class="play-all" type="button" data-speak-dialogue="' + esc(JSON.stringify(dialogueTexts)) + '">' + PLAY_SVG + ' Слушать весь диалог</button>' +
            '</div>' +
            '<p class="block-lead">Прочитай вслух, затем включи озвучку. Кнопка ▶ у реплики повторит только её.</p>' +
            '<div class="chat">' + dialogueHtml + '</div>' +
          '</section>' +

          '<section class="block reveal" id="parole">' +
            '<div class="block-head">' +
              '<div class="block-title"><span class="num">3</span> Слова урока</div>' +
              '<span class="badge badge-sole">' + totalVocab + ' ' + plural(totalVocab, 'слово', 'слова', 'слов') + (withImg ? ' · ' + withImg + ' с картинками' : '') + '</span>' +
            '</div>' +
            '<p class="block-lead">Эти же слова есть в разделе <a href="#/cards?deck=' + lesson.id + '">«Карточки»</a> — там у каждого слова есть мнемоника и пример.</p>' +
            '<div class="vocab-list">' + vocabHtml + '</div>' +
          '</section>' +

          '<section class="block reveal" id="esercizi">' +
            '<div class="block-head">' +
              '<div class="block-title"><span class="num">4</span> Упражнения</div>' +
              '<span class="badge badge-grey">' + (lesson.exercises || []).length + ' ' + plural((lesson.exercises || []).length, 'задание', 'задания', 'заданий') + '</span>' +
            '</div>' +
            '<p class="block-lead">Вводи ответы и нажимай «Проверить». Если не знаешь, как набрать à, è, é, ì, ò, ù — используй панель подсказок.</p>' +
            '<div class="accent-bar" id="accentBar">' +
              '<span>Итальянские буквы:</span>' +
              ['à', 'è', 'é', 'ì', 'ò', 'ù'].map(function (ch) { return '<button type="button" data-accent="' + ch + '" aria-label="Вставить ' + ch + '">' + ch + '</button>'; }).join('') +
              '<span class="accent-note">клик вставит букву в активное поле ответа</span>' +
            '</div>' +
            '<div id="exerciseList"></div>' +
          '</section>' +

          '<section class="block reveal" id="test">' +
            '<div class="block-head">' +
              '<div class="block-title"><span class="num">5</span> Мини-тест</div>' +
              '<span data-test-badge-wrap>' + testBadge + '</span>' +
            '</div>' +
            '<p class="block-lead">' + testTotal + ' ' + plural(testTotal, 'вопрос', 'вопроса', 'вопросов') + '. Выбери один вариант в каждом. Чтобы сдать тест, нужно не меньше ' + Math.ceil(testTotal * PASS_RATIO) + ' правильных ответов (70%).</p>' +
            '<div id="quizMount"></div>' +
          '</section>' +

          '<div class="lesson-nav-btns">' +
            (prev ? '<a class="btn btn-light" href="#/lesson/' + prev.id + '">← Урок ' + prev.id + '</a>' : '<a class="btn btn-light" href="#/home">← К программе</a>') +
            (next ? '<a class="btn btn-green" href="#/lesson/' + next.id + '">Урок ' + next.id + ' →</a>' : '<a class="btn btn-primary" href="#/final">Итоговый тест →</a>') +
          '</div>' +
        '</div>' +

        '<aside class="lesson-aside">' +
          '<div class="aside-card">' +
            '<div class="eyebrow">Цели урока</div>' +
            '<h3>После урока ты сможешь</h3>' +
            '<ul class="goal-list">' + (lesson.goals || []).map(function (g) { return '<li><span class="tick">✓</span>' + esc(g) + '</li>'; }).join('') + '</ul>' +
          '</div>' +
          (asideWords.length
            ? '<div class="aside-card"><div class="eyebrow">Слова урока</div><div class="aside-words">' +
              asideWords.map(function (x) { return '<a class="aside-word" href="#/cards?deck=' + lesson.id + '"><img src="' + esc(x.img) + '" alt="" loading="lazy"><span>' + esc(x.v.it) + '</span></a>'; }).join('') +
              '</div></div>'
            : '') +
          '<div class="rail-card dark">' + nextStepHtml + '</div>' +
        '</aside>' +
      '</div>';

    bindCommon();

    // exercise list
    const exMount = document.getElementById('exerciseList');
    (lesson.exercises || []).forEach(function (ex, exIdx) {
      const el = renderExercise(ex, exIdx, lesson.id);
      exMount.appendChild(el);
    });

    // accent buttons
    const accentBar = document.getElementById('accentBar');
    if (accentBar) {
      accentBar.addEventListener('mousedown', function (e) { e.preventDefault(); });
      accentBar.addEventListener('click', function (e) {
        const btn = e.target.closest('[data-accent]');
        if (!btn) return;
        insertAccent(btn.getAttribute('data-accent'));
      });
    }
    exMount.addEventListener('focusin', function (e) {
      if (e.target && (e.target.classList.contains('fill-input') || e.target.classList.contains('translate-input'))) {
        exerciseLastInput = e.target;
      }
    });

    // mini-test
    const quizMount = document.getElementById('quizMount');
    renderQuiz(quizMount, lesson.test || [], {
      threshold: PASS_RATIO,
      onSubmit: function (score, total, passed) {
        const st2 = state.lessons[lesson.id] || (state.lessons[lesson.id] = {});
        const prevBest = st2.test && typeof st2.test.best === 'number' ? st2.test.best : -1;
        st2.test = {
          best: Math.max(prevBest, score),
          last: score,
          total: total,
          passed: !!(st2.test && st2.test.passed) || passed,
          attempts: ((st2.test && st2.test.attempts) || 0) + 1
        };
        saveState();
        updateSidebar(currentRoute);
        refreshTestBadge(lesson);
        const stAfter = state.lessons[lesson.id];
        const coverRing = view.querySelector('.cover-progress .ring');
        if (coverRing) {
          const lp2 = lessonProgress(lesson);
          coverRing.style.setProperty('--p', lp2.pct);
          const strong = coverRing.querySelector('strong');
          if (strong) strong.textContent = lp2.pct + '%';
        }
        const wasPassed = !!(stAfter && stAfter.test && stAfter.test.passed);
        let extra = '';
        if (passed || wasPassed) {
          extra = next
            ? '<a class="btn small" href="#/lesson/' + next.id + '">Следующий урок →</a>'
            : '<a class="btn small" href="#/final">Итоговый тест →</a>';
          extra += '<a class="btn small light" href="#/cards?deck=' + lesson.id + '">Повторить слова</a>';
        }
        return {
          title: (passed || wasPassed) ? 'Отлично! Тест сдан 🎉' : 'Почти получилось',
          text: (passed || wasPassed)
            ? 'Верных ответов: ' + score + ' из ' + total + '. Урок ' + lesson.id + ' засчитан. Можно переходить дальше.'
            : 'Верных ответов: ' + score + ' из ' + total + '. Нужно минимум ' + Math.ceil(total * PASS_RATIO) + '. Перечитай грамматику, разбери ошибки и попробуй ещё раз — это бесплатно.',
          extraHtml: extra
        };
      }
    });
  }

  function refreshTestBadge(lesson) {
    const st = state.lessons[lesson.id];
    const wrap = view.querySelector('[data-test-badge-wrap]');
    if (!wrap || !st || !st.test) return;
    const t = st.test;
    wrap.innerHTML = t.passed
      ? '<span class="badge badge-green" data-test-badge>✓ Тест сдан: ' + t.best + ' / ' + t.total + '</span>'
      : '<span class="badge badge-sole" data-test-badge>Тест: ' + t.best + ' / ' + t.total + ' — нужно ' + Math.ceil(t.total * PASS_RATIO) + '</span>';
  }

  // ---------- Accent insertion ----------
  function insertAccent(ch) {
    const inp = exerciseLastInput;
    if (!inp || !document.body.contains(inp)) {
      toast('Сначала кликни в поле ответа, затем на букву');
      return;
    }
    const start = typeof inp.selectionStart === 'number' ? inp.selectionStart : inp.value.length;
    const end = typeof inp.selectionEnd === 'number' ? inp.selectionEnd : inp.value.length;
    inp.value = inp.value.slice(0, start) + ch + inp.value.slice(end);
    const pos = start + ch.length;
    inp.focus();
    try { inp.setSelectionRange(pos, pos); } catch (e) { /* ignore */ }
  }

  // ======================================================
  //  EXERCISES
  // ======================================================
  function renderExercise(ex, exIdx, lessonId) {
    const wrap = document.createElement('div');
    wrap.className = 'exercise';
    wrap.dataset.ex = String(exIdx);

    const typeLabel = ex.type === 'fill' ? 'Заполни пропуски' : ex.type === 'choice' ? 'Выбери вариант' : 'Перевод';
    let bodyHtml = '';

    if (ex.type === 'fill') {
      bodyHtml =
        '<div class="ex-items">' +
          ex.items.map(function (item, i) {
            return '<div class="ex-item" data-item="' + i + '">' +
              '<span class="n">' + (i + 1) + '.</span> ' +
              '<span class="fill-sentence">' + (item.before || '') +
                '<input class="fill-input" type="text" data-i="' + i + '" aria-label="Пропуск ' + (i + 1) + '" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" style="width:' + Math.max(84, Math.min(240, 22 + Math.max.apply(null, item.answers.map(function (a) { return a.length; })) * 10)) + 'px">' +
                (item.after || '') +
              '</span>' +
              (item.hint ? ' <span class="paren-hint">(' + esc(item.hint) + ')</span>' : '') +
              '<span class="expected" hidden></span>' +
            '</div>';
          }).join('') +
        '</div>' +
        '<div class="ex-footer">' +
          '<button type="button" class="btn small" data-check>Проверить</button>' +
          '<button type="button" class="btn small ghost" data-show>Показать ответы</button>' +
          '<span class="ex-result" aria-live="polite"></span>' +
        '</div>';
    } else if (ex.type === 'choice') {
      bodyHtml =
        '<div class="choice-list">' +
          ex.items.map(function (item, i) {
            return '<div class="choice-item" data-item="' + i + '">' +
              '<div class="choice-prompt"><span class="n">' + (i + 1) + '.</span>' + item.prompt + '</div>' +
              '<div class="opt-row">' +
                item.options.map(function (o, j) {
                  return '<button type="button" class="opt-btn" data-opt="' + j + '">' + esc(o) + '</button>';
                }).join('') +
              '</div>' +
              (item.explain ? '<div class="choice-explain" hidden>' + item.explain + '</div>' : '') +
            '</div>';
          }).join('') +
        '</div>' +
        '<div class="ex-footer">' +
          '<button type="button" class="btn small" data-check>Проверить</button>' +
          '<button type="button" class="btn small ghost" data-show>Показать ответы</button>' +
          '<span class="ex-result" aria-live="polite"></span>' +
        '</div>';
    } else {
      bodyHtml =
        '<div class="ex-items">' +
          ex.items.map(function (item, i) {
            return '<div class="ex-item translate-item" data-item="' + i + '">' +
              '<span class="n">' + (i + 1) + '.</span>' +
              '<div class="prompt">' +
                '<div class="ru-text">' + esc(item.prompt) + '</div>' +
                (item.hint ? '<div class="paren-hint">' + esc(item.hint) + '</div>' : '') +
                '<input class="translate-input" type="text" lang="it" data-i="' + i + '" aria-label="Перевод ' + (i + 1) + '" placeholder="Напиши по-итальянски…" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false">' +
                '<span class="expected" hidden></span>' +
              '</div>' +
            '</div>';
          }).join('') +
        '</div>' +
        '<div class="ex-footer">' +
          '<button type="button" class="btn small" data-check>Проверить</button>' +
          '<button type="button" class="btn small ghost" data-show>Показать ответы</button>' +
          '<span class="ex-result" aria-live="polite"></span>' +
        '</div>';
    }

    wrap.innerHTML =
      '<h3><span class="ex-tag">' + typeLabel + '</span> ' + esc(ex.title) + '</h3>' +
      (ex.instructions ? '<p class="ex-instr">' + ex.instructions + '</p>' : '') +
      bodyHtml;

    const resultEl = wrap.querySelector('.ex-result');
    const checkBtn = wrap.querySelector('[data-check]');
    const showBtn = wrap.querySelector('[data-show]');

    function setResult(correct, total, prefix) {
      resultEl.textContent = (prefix || '') + correct + ' из ' + total + ' верно';
      resultEl.className = 'ex-result ' + (correct === total ? 'good' : correct / total >= 0.6 ? 'mid' : 'low');
    }

    if (ex.type === 'choice') {
      wrap.addEventListener('click', function (e) {
        const opt = e.target.closest('.opt-btn');
        if (!opt || wrap.dataset.checked === '1') return;
        const itemEl = opt.closest('.choice-item');
        itemEl.dataset.sel = opt.getAttribute('data-opt');
        itemEl.querySelectorAll('.opt-btn').forEach(function (b) { b.classList.remove('selected'); });
        opt.classList.add('selected');
      });
    }

    if (ex.type === 'fill' || ex.type === 'translate') {
      wrap.addEventListener('keydown', function (e) {
        if (e.key === 'Enter' && (e.target.classList.contains('fill-input') || e.target.classList.contains('translate-input'))) {
          e.preventDefault();
          checkBtn.click();
        }
      });
    }

    checkBtn.addEventListener('click', function () {
      let correct = 0;
      const total = ex.items.length;

      if (ex.type === 'fill') {
        wrap.querySelectorAll('.ex-item').forEach(function (itemEl, i) {
          const inp = itemEl.querySelector('.fill-input');
          const item = ex.items[i];
          const val = norm(inp.value);
          const ok = val.length > 0 && item.answers.some(function (a) { return norm(a) === val; });
          inp.classList.toggle('ok', ok);
          inp.classList.toggle('bad', !ok);
          const exp = itemEl.querySelector('.expected');
          if (ok) { exp.hidden = true; correct++; }
          else {
            exp.hidden = false;
            exp.className = 'expected bad';
            exp.innerHTML = '<span class="lbl">Правильно:</span> ' + esc(item.answers[0]);
          }
        });
      } else if (ex.type === 'choice') {
        wrap.dataset.checked = '1';
        wrap.querySelectorAll('.choice-item').forEach(function (itemEl, i) {
          const item = ex.items[i];
          const sel = itemEl.dataset.sel == null ? -1 : parseInt(itemEl.dataset.sel, 10);
          const ok = sel === item.answer;
          if (ok) correct++;
          itemEl.querySelectorAll('.opt-btn').forEach(function (b, j) {
            b.classList.remove('selected');
            b.classList.toggle('correct', j === item.answer);
            b.classList.toggle('wrong', j === sel && !ok);
            b.disabled = true;
          });
          const exp = itemEl.querySelector('.choice-explain');
          if (exp) exp.hidden = false;
        });
      } else {
        wrap.querySelectorAll('.translate-item').forEach(function (itemEl, i) {
          const inp = itemEl.querySelector('.translate-input');
          const item = ex.items[i];
          const raw = inp.value;
          const val = norm(raw);
          const ok = val.length > 0 && item.answers.some(function (a) {
            const na = norm(a);
            return na === val || deaccent(na) === deaccent(val);
          });
          inp.classList.toggle('ok', ok);
          inp.classList.toggle('bad', !ok);
          const exp = itemEl.querySelector('.expected');
          if (ok) { exp.hidden = true; correct++; }
          else {
            exp.hidden = false;
            exp.className = 'expected bad';
            exp.innerHTML = '<span class="lbl">Вариант ответа:</span> ' + esc(item.answers[0]);
          }
        });
      }

      setResult(correct, total, '');
      if (ex.type !== 'choice') showBtn.disabled = false;

      // persist best result
      const st = state.lessons[lessonId] || (state.lessons[lessonId] = {});
      st.exercises = st.exercises || {};
      const prev = st.exercises[exIdx];
      const prevCorrect = prev ? prev.correct : -1;
      if (correct > prevCorrect) {
        st.exercises[exIdx] = { correct: correct, total: total };
        saveState();
        activityBump(1);
      }
      updateSidebar(currentRoute);
    });

    showBtn.addEventListener('click', function () {
      if (ex.type === 'fill' || ex.type === 'translate') {
        wrap.querySelectorAll('.ex-item').forEach(function (itemEl, i) {
          const item = ex.items[i];
          const exp = itemEl.querySelector('.expected');
          exp.hidden = false;
          exp.className = 'expected';
          exp.innerHTML = '<span class="lbl">Ответ:</span> ' + esc(item.answers[0]) + (item.answers.length > 1 ? ' <span class="muted">(возможны варианты)</span>' : '');
        });
        resultEl.textContent = 'Ответы показаны — теперь впиши их и проверь себя';

      } else {
        wrap.dataset.checked = '1';
        wrap.querySelectorAll('.choice-item').forEach(function (itemEl, i) {
          const item = ex.items[i];
          itemEl.querySelectorAll('.opt-btn').forEach(function (b, j) {
            b.classList.remove('selected');
            b.classList.toggle('correct', j === item.answer);
            b.disabled = true;
          });
          const exp = itemEl.querySelector('.choice-explain');
          if (exp) exp.hidden = false;
        });
        resultEl.textContent = 'Правильные варианты выделены зелёным';
      }
      resultEl.className = 'ex-result mid';
    });

    return wrap;
  }

  // ======================================================
  //  QUIZ (mini-tests & final test)
  // ======================================================
  function renderQuiz(mount, questions, opts) {
    opts = opts || {};
    let selected = questions.map(function () { return -1; });
    let submitted = false;

    function unansweredCount() {
      return selected.filter(function (s) { return s < 0; }).length;
    }
    function updateLeft() {
      const left = mount.querySelector('[data-left]');
      if (!left) return;
      const n = unansweredCount();
      left.textContent = n ? 'Осталось ответить: ' + n : 'Все вопросы отвечены — можно проверять!';
      left.className = 'ex-result ' + (n ? 'mid' : 'good');
    }

    function paint() {
      submitted = false;
      selected = questions.map(function () { return -1; });
      mount.innerHTML =
        '<div class="quiz">' +
          questions.map(function (q, qi) {
            return '<div class="q-card" data-qcard="' + qi + '">' +
              '<div class="q-head"><span class="q-num">' + (qi + 1) + '</span><span class="q-title">' + q.q + '</span></div>' +
              '<div class="q-options">' +
                q.options.map(function (o, oi) {
                  return '<button type="button" class="q-option" data-q="' + qi + '" data-o="' + oi + '">' +
                    '<span class="letter">' + (oi < 26 ? String.fromCharCode(65 + oi) : oi + 1) + '</span><span>' + o + '</span></button>';
                }).join('') +
              '</div>' +
              (q.explain ? '<div class="q-explain">' + q.explain + '</div>' : '') +
            '</div>';
          }).join('') +
        '</div>' +
        '<div class="ex-footer" style="margin-top:16px">' +
          '<button type="button" class="btn" data-submit>Проверить результат</button>' +
          '<span class="ex-result" data-left></span>' +
        '</div>' +
        '<div data-result></div>';
      updateLeft();
    }

    function bind() {
      mount.querySelectorAll('.q-option').forEach(function (btn) {
        btn.addEventListener('click', function () {
          if (submitted) return;
          const qi = parseInt(btn.getAttribute('data-q'), 10);
          const oi = parseInt(btn.getAttribute('data-o'), 10);
          selected[qi] = oi;
          mount.querySelectorAll('.q-option[data-q="' + qi + '"]').forEach(function (b) {
            b.classList.toggle('selected', parseInt(b.getAttribute('data-o'), 10) === oi);
          });
          updateLeft();
        });
      });
      const submit = mount.querySelector('[data-submit]');
      if (submit) submit.addEventListener('click', submitQuiz);
    }

    function submitQuiz() {
      const left = unansweredCount();
      if (left > 0) {
        toast('Ответь на все вопросы: осталось ' + left);
        return;
      }
      submitted = true;
      let score = 0;
      questions.forEach(function (q, qi) {
        const ok = selected[qi] === q.answer;
        if (ok) score++;
        mount.querySelectorAll('.q-option[data-q="' + qi + '"]').forEach(function (b) {
          const oi = parseInt(b.getAttribute('data-o'), 10);
          b.classList.remove('selected');
          b.classList.toggle('correct', oi === q.answer);
          if (oi === selected[qi] && !ok) b.classList.add('wrong');
          b.disabled = true;
        });
        const card = mount.querySelector('[data-qcard="' + qi + '"]');
        if (card) {
          const exp = card.querySelector('.q-explain');
          if (exp) exp.classList.add('show');
          card.style.borderColor = ok ? '#b9d6c3' : '#e6c0b6';
        }
      });

      const total = questions.length;
      const pct = score / total;
      const passed = pct >= (opts.threshold != null ? opts.threshold : PASS_RATIO);

      let info = { title: passed ? 'Отлично!' : 'Почти получилось', text: '', extraHtml: '' };
      if (typeof opts.onSubmit === 'function') {
        info = opts.onSubmit(score, total, passed) || info;
      }
      activityBump(1);

      const footer = mount.querySelector('[data-submit]');
      if (footer) footer.disabled = true;
      const leftEl = mount.querySelector('[data-left]');
      if (leftEl) leftEl.textContent = '';

      const res = mount.querySelector('[data-result]');
      res.innerHTML =
        '<div class="quiz-result ' + (passed ? 'pass' : 'fail') + '">' +
          '<div class="score-ring">' + score + '/' + total + '</div>' +
          '<div class="qr-text">' +
            '<h3>' + (info.title || '') + '</h3>' +
            '<p>' + (info.text || '') + '</p>' +
          '</div>' +
          '<div class="btn-row">' + (info.extraHtml || '') + '<button type="button" class="btn ghost small" data-retake>Пройти ещё раз</button></div>' +
        '</div>';

      res.querySelector('[data-retake]').addEventListener('click', function () {
        paint();
        bind();
        const q = mount.querySelector('.q-card');
        if (q && q.scrollIntoView) q.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    }

    paint();
    bind();
  }

  // ======================================================
  //  FLASHCARDS
  // ======================================================
  function shuffleArray(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }

  function resetCardsPass() {
    cardsSkipped = {};
    reviewPassTotal = null;
  }
  function clearDeckQuery() {
    if (location.hash.indexOf('deck=') !== -1) {
      // clean query from hash without triggering extra render loops
      try { history.replaceState(null, '', '#/cards'); } catch (e) { location.hash = '#/cards'; }
    }
  }

  function renderCards() {
    const all = allCards();

    // read optional ?deck=N in hash query (e.g. #/cards?deck=3)
    const hash = location.hash || '';
    const m = hash.match(/deck=([a-z0-9]+)/i);
    if (m) {
      const dv = m[1].toLowerCase();
      if (dv === 'unknown') { cardsFilter = 'unknown'; cardsListMode = false; }
      else {
        const d = parseInt(dv, 10);
        if (getLesson(d)) { cardsFilter = String(d); cardsListMode = false; }
      }
    }

    const isReview = cardsFilter === 'unknown';
    const unknownAll = all.filter(function (c) { return state.cards[c.id] === 'unknown'; });

    let filtered;
    if (isReview) filtered = unknownAll;
    else if (cardsFilter === 'all') filtered = all;
    else filtered = all.filter(function (c) { return c.lessonId === parseInt(cardsFilter, 10); });

    const knownInFilter = filtered.filter(function (c) { return state.cards[c.id] === 'known'; }).length;
    const totalKnown = all.filter(function (c) { return state.cards[c.id] === 'known'; }).length;

    if (isReview && reviewPassTotal == null) reviewPassTotal = filtered.length;

    // queue of cards to show in this pass
    let queue = filtered.filter(function (c) {
      if (cardsSkipped[c.id]) return false;
      return isReview ? true : state.cards[c.id] !== 'known';
    });
    if (cardsShuffled) {
      if (!cardsOrder) cardsOrder = shuffleArray(all.map(function (c) { return c.id; }));
      const pos = {};
      cardsOrder.forEach(function (id, i) { pos[id] = i; });
      queue = queue.slice().sort(function (a, b) { return (pos[a.id] || 0) - (pos[b.id] || 0); });
    }
    if (cardsPriority) {
      const pi = queue.findIndex(function (c) { return c.id === cardsPriority; });
      if (pi > 0) queue = [queue[pi]].concat(queue.slice(0, pi), queue.slice(pi + 1));
      if (pi === -1) cardsPriority = null;
    }
    cardsQueue = queue;

    const deckLabel = isReview ? 'Не знаю' : (cardsFilter === 'all' ? 'Все слова' : 'Урок ' + cardsFilter + ' · ' + lessonMeta(parseInt(cardsFilter, 10)).short);

    const chips =
      '<button type="button" class="chip' + (cardsFilter === 'all' ? ' active' : '') + '" data-deck="all" role="tab" aria-selected="' + (cardsFilter === 'all') + '">Все слова <span class="cnt">' + all.length + '</span></button>' +
      '<button type="button" class="chip review' + (isReview ? ' active' : '') + '" data-deck="unknown" role="tab" aria-selected="' + isReview + '" title="Карточки, отмеченные «Не знаю»"><span class="rep" aria-hidden="true">↻</span> Не знаю <span class="cnt">' + unknownAll.length + '</span></button>' +
      LESSONS.map(function (l) {
        const cnt = (l.vocab || []).length;
        const on = cardsFilter === String(l.id);
        return '<button type="button" class="chip' + (on ? ' active' : '') + '" data-deck="' + l.id + '" role="tab" aria-selected="' + on + '">Урок ' + l.id + ' · ' + esc((lessonMeta(l.id).short || '').split('.')[0]) + ' <span class="cnt">' + cnt + '</span></button>';
      }).join('');

    // progress line
    let progressHtml;
    if (isReview) {
      const passTotal = reviewPassTotal || 0;
      const doneInPass = Math.max(0, Math.min(passTotal, passTotal - queue.length));
      const pct = passTotal ? Math.round(doneInPass / passTotal * 100) : 0;
      progressHtml =
        '<div class="progress-line">' +
          '<span>Колода «Не знаю»</span>' +
          '<div class="bar"><i style="width:' + pct + '%"></i></div>' +
          '<span><b>' + doneInPass + ' из ' + passTotal + '</b> за заход · в списке: ' + filtered.length + '</span>' +
        '</div>';
    } else {
      const pct = filtered.length ? Math.round(knownInFilter / filtered.length * 100) : 0;
      progressHtml =
        '<div class="progress-line">' +
          '<span>Колода «' + esc(deckLabel) + '»</span>' +
          '<div class="bar"><i style="width:' + pct + '%"></i></div>' +
          '<span><b>' + knownInFilter + ' из ' + filtered.length + '</b> пройдено</span>' +
        '</div>';
    }

    let mainHtml = '';

    if (cardsListMode) {
      if (filtered.length) {
        mainHtml =
          '<div class="word-grid">' +
            filtered.map(function (c) {
              const st = state.cards[c.id];
              const known = st === 'known';
              const unknown = st === 'unknown';
              const badge = known
                ? '<span class="badge badge-green">✓ Знаю</span>'
                : unknown ? '<span class="badge badge-terra">↻ Не знаю</span>' : '<span class="badge badge-grey">Учу</span>';
              const img = imgOf(c.id);
              return '<div class="word-card' + (known ? ' known' : '') + (unknown ? ' unknown' : '') + '">' +
                '<div class="wc-pic">' + (img ? '<img src="' + esc(img) + '" alt="" loading="lazy">' : '<span>' + esc(String(c.it || '').replace(/^(il|lo|la|i|gli|le|l')\s*/i, '').charAt(0).toUpperCase() || '•') + '</span>') + '</div>' +
                '<div class="wc-main">' +
                  '<div><span class="wc-it" lang="it">' + esc(c.it) + '</span>' + (c.tr ? '<span class="wc-tr">' + esc(c.tr) + '</span>' : '') + '</div>' +
                  '<div class="wc-ru">' + esc(c.ru) + '</div>' +
                  (c.ex ? '<div class="wc-ex" lang="it">' + esc(c.ex) + '</div>' : '') +
                  '<div class="wc-status">' + badge + ' <span class="badge badge-grey">Урок ' + c.lessonId + '</span></div>' +
                '</div>' +
                speakBtn(c.it) +
              '</div>';
            }).join('') +
          '</div>';
      } else {
        mainHtml = '<div class="fc-done"><div class="done-ico">' + iconImg('libro.svg', '', '') + '</div><h2>' + (isReview ? 'В списке «Не знаю» пока пусто' : 'В этой колоде пока нет слов') + '</h2><p>' + (isReview ? 'Слова, которые ты отметишь «Не знаю», появятся здесь.' : 'Выбери другую колоду.') + '</p></div>';
      }
    } else if (isReview && filtered.length === 0) {
      mainHtml =
        '<div class="fc-done">' +
          '<div class="done-ico">' + iconImg('stella.svg', '', '') + '</div>' +
          '<h2>В списке «Не знаю» пусто</h2>' +
          '<p>Все слова, которые ты отмечал(а) как «Не знаю», уже разобраны. Если снова что-то забудешь — нажми «Не знаю» в любой колоде, и слово появится здесь.</p>' +
          '<div class="done-actions">' +
            '<button type="button" class="btn btn-green" data-go-all>Ко всем карточкам</button>' +
            '<button type="button" class="btn btn-light" data-list-toggle>Посмотреть список слов</button>' +
          '</div>' +
        '</div>';
    } else if (filtered.length === 0) {
      mainHtml = '<div class="fc-done"><div class="done-ico">' + iconImg('libro.svg', '', '') + '</div><h2>Слов пока нет</h2><p>Выбери другую колоду.</p></div>';
    } else if (queue.length === 0 && isReview) {
      const total = reviewPassTotal || filtered.length;
      const answeredKnown = Math.max(0, total - filtered.length);
      mainHtml =
        '<div class="fc-done">' +
          '<div class="done-ico">' + iconImg('stella2.svg', '', '') + '</div>' +
          '<h2>Заход по списку «Не знаю» завершён</h2>' +
          '<p>За этот заход отмечено «Знаю»: ' + answeredKnown + '. Осталось повторить: ' + filtered.length + '. Можно пройти их ещё раз или вернуться к списку слов.</p>' +
          '<div class="done-actions">' +
            '<button type="button" class="btn btn-green" data-pass-again>Повторить оставшиеся (' + filtered.length + ')</button>' +
            '<button type="button" class="btn btn-light" data-go-all>Ко всем карточкам</button>' +
            '<button type="button" class="btn btn-light" data-list-toggle>Посмотреть список слов</button>' +
          '</div>' +
        '</div>';
    } else if (queue.length === 0) {
      const remaining = filtered.length - knownInFilter;
      if (remaining === 0) {
        mainHtml =
          '<div class="fc-done">' +
            '<div class="done-ico">' + iconImg('trofeo.svg', '', '') + '</div>' +
            '<h2>Колода пройдена!</h2>' +
            '<p>Ты отметил(а) все слова в этой колоде как «Знаю» (' + filtered.length + ' из ' + filtered.length + '). Периодически возвращайся и повторяй — память любит повторение.</p>' +
            '<div class="done-actions">' +
              '<button type="button" class="btn btn-green" data-deck-reset>Повторить колоду заново</button>' +
              '<button type="button" class="btn btn-light" data-list-toggle>Посмотреть список слов</button>' +
              (cardsFilter !== 'all' ? '<button type="button" class="btn btn-light" data-go-all>Все слова</button>' : '<a class="btn btn-light" href="#/final">Итоговый тест →</a>') +
            '</div>' +
          '</div>';
      } else {
        mainHtml =
          '<div class="fc-done">' +
            '<div class="done-ico">' + iconImg('stella2.svg', '', '') + '</div>' +
            '<h2>Круг по колоде завершён</h2>' +
            '<p>Отмечено «Знаю»: ' + knownInFilter + ' из ' + filtered.length + '. Осталось в списке «Не знаю»: ' + remaining + '. Их можно повторить прямо здесь или открыть отдельную колоду «Не знаю»' + (unknownAll.length > remaining ? ' — там собраны такие слова из всех уроков (' + unknownAll.length + ')' : '') + '.</p>' +
            '<div class="done-actions">' +
              '<button type="button" class="btn btn-green" data-pass-again>Повторить «Не знаю» в колоде (' + remaining + ')</button>' +
              '<button type="button" class="btn btn-light" data-go-review>Колода «Не знаю» (' + unknownAll.length + ')</button>' +
              '<button type="button" class="btn btn-light" data-list-toggle>Посмотреть список слов</button>' +
            '</div>' +
          '</div>';
      }
    } else {
      const c = queue[0];
      const pos = filtered.indexOf(c) + 1;
      const inReviewDeck = isReview || state.cards[c.id] === 'unknown';
      const meta = lessonMeta(c.lessonId);
      const img = imgOf(c.id);
      const mnemonic = mnemonicOf(c.id);
      const prefs = state.profile.prefs;
      const illus = img
        ? '<div class="fc-illus"><img src="' + esc(img) + '" alt="Иллюстрация: ' + esc(c.it) + '"></div>'
        : '<div class="fc-illus no-img"><span class="illus-letter" aria-hidden="true">' + esc(String(c.it || '').replace(/^(il|lo|la|i|gli|le|l')\s*/i, '').charAt(0).toUpperCase() || '•') + '</span></div>';
      const nextCards = queue.slice(1, 5);

      mainHtml =
        progressHtml +
        '<div class="fc-scene">' +
          '<div class="flashcard' + (cardsFlipped ? ' flipped' : '') + '" id="flashcard" role="button" tabindex="0" aria-label="Перевернуть карточку">' +
            '<div class="fc-face fc-front">' +
              '<div class="fc-top">' +
                '<span class="tag">' + (img ? '<img src="' + esc(img) + '" alt="" width="15" height="15"> ' : '') + 'Урок ' + c.lessonId + ' · ' + esc((meta.short || '').split('.')[0]) + (inReviewDeck && !isReview ? ' · повторение' : '') + '</span>' +
                '<span>' + pos + ' / ' + filtered.length + '</span>' +
              '</div>' +
              illus +
              '<div class="fc-word" lang="it">' + esc(c.it) + '</div>' +
              '<div class="fc-tr">' + (c.tr && prefs.transcription ? '[' + esc(c.tr) + ']' + (c.exRu ? ' · пример на обороте' : '') : (prefs.transcription ? '' : 'Нажми, чтобы увидеть перевод')) + '</div>' +
              (c.ex ? '<button class="fc-audio" type="button" data-speak="' + esc(c.it) + '">' + PLAY_SVG + ' Послушать слово</button>' : '') +
              '<div class="fc-hint">Нажми на карточку или <kbd>Пробел</kbd>, чтобы увидеть перевод, пример и мнемонику</div>' +
            '</div>' +
            '<div class="fc-face fc-back">' +
              '<div class="fc-top">' +
                '<span class="tag">Перевод и подсказка</span>' +
                '<span>' + pos + ' / ' + filtered.length + '</span>' +
              '</div>' +
              '<div class="fc-translation">' + esc(c.ru) + '</div>' +
              '<div class="fc-wordback" lang="it">' + esc(c.it) + (c.tr && prefs.transcription ? ' · [' + esc(c.tr) + ']' : '') + '</div>' +
              (c.ex ? '<div class="fc-example"><span class="it" lang="it">' + esc(c.ex) + '</span><span class="ru">' + esc(c.exRu || '') + '</span></div>' : '') +
              (prefs.mnemonic && mnemonic ? '<div class="mnemonic"><span class="bulb" aria-hidden="true">💡</span><div><span class="lbl">Как запомнить</span><span class="txt">' + esc(mnemonic) + '</span></div></div>' : '') +
              '<button class="fc-audio" type="button" data-speak="' + esc(c.ex || c.it) + '">' + PLAY_SVG + ' Послушать слово и пример</button>' +
              '<div class="fc-hint"><kbd>Пробел</kbd> — перевернуть · <kbd>←</kbd> — не знаю · <kbd>→</kbd> — знаю</div>' +
            '</div>' +
          '</div>' +
        '</div>' +
        '<div class="fc-controls">' +
          '<button class="fc-btn unknown" type="button" data-card="unknown">Не знаю <small>' + (isReview ? 'вернуть в список позже' : 'вернуться к слову позже') + ' · ←</small></button>' +
          '<button class="fc-btn known" type="button" data-card="known">Знаю <small>слово уйдёт в «Знаю» · →</small></button>' +
        '</div>' +
        '<div class="fc-kbd">Карточка переворачивается по <kbd>Пробел</kbd> · <kbd>←</kbd> — «Не знаю» · <kbd>→</kbd> — «Знаю»</div>' +
        (nextCards.length
          ? '<div class="next-words">' +
              '<div class="next-head"><strong>Дальше в колоде</strong><span>' + queue.length + ' ' + plural(queue.length, 'карточка', 'карточки', 'карточек') + ' в очереди</span></div>' +
              '<div class="next-row">' +
                nextCards.map(function (nc, i) {
                  const nimg = imgOf(nc.id);
                  return '<button type="button" class="next-word" data-jump="' + esc(nc.id) + '" title="Перейти к этой карточке">' +
                    '<span class="mini m' + ((i % 4) + 1) + '">' + (nimg ? '<img src="' + esc(nimg) + '" alt="" loading="lazy">' : '<b>' + esc(String(nc.it || '').charAt(0).toUpperCase()) + '</b>') + '</span>' +
                    '<span><strong lang="it">' + esc(nc.it) + '</strong><small>' + esc(nc.ru) + '</small></span>' +
                  '</button>';
                }).join('') +
              '</div>' +
            '</div>'
          : '');
    }

    const backHref = /^\d+$/.test(String(cardsFilter)) ? '#/lesson/' + cardsFilter : '#/home';
    const backLabel = /^\d+$/.test(String(cardsFilter)) ? '← К уроку ' + cardsFilter : '← К программе';

    const week = currentWeek();
    const s = profileStats();
    const leftToday = Math.max(0, s.goal - s.todayCount);
    const prefs = state.profile.prefs;

    view.innerHTML =
      '<div class="page-head reveal">' +
        '<div>' +
          '<div class="eyebrow">Parola dopo parola</div>' +
          '<h1>Карточки <em>слов</em></h1>' +
          '<p class="lead">365 слов курса: картинка, произношение, пример и короткая мнемоника. Отмечай «Знаю» или «Не знаю» — вторые соберутся в отдельную колоду для повторения.</p>' +
        '</div>' +
        '<a class="btn btn-light btn-sm" href="' + backHref + '">' + backLabel + '</a>' +
      '</div>' +

      '<div class="deck-row" role="tablist" aria-label="Колоды">' + chips + '</div>' +

      '<div class="cards-layout">' +
        '<section class="cards-main">' +
          (cardsListMode ? '' : (queue.length ? '' : (filtered.length ? progressHtml : ''))) +
          mainHtml +
          '<div class="cards-tools">' +
            '<button type="button" class="btn btn-light btn-sm" data-list-toggle>' + (cardsListMode ? '← Вернуться к карточкам' : 'Показать список слов') + '</button>' +
            (cardsListMode ? '' : '<button type="button" class="btn btn-light btn-sm" data-shuffle>' + (cardsShuffled ? 'Перемешивание: вкл' : 'Перемешать') + '</button>') +
            '<button type="button" class="btn btn-light btn-sm" data-deck-reset>' + (isReview ? 'Очистить список «Не знаю»' : 'Сбросить прогресс колоды') + '</button>' +
            '<span class="tools-note">Знаю: ' + totalKnown + ' из ' + all.length + (unknownAll.length ? ' · «Не знаю»: ' + unknownAll.length : '') + '</span>' +
          '</div>' +
        '</section>' +

        '<aside class="cards-rail">' +
          '<div class="rail-card">' +
            '<div class="eyebrow">Цель на сегодня</div>' +
            '<div class="rail-goal">' +
              goalRingHtml(s.todayCount, s.goal, 'ring-sm') +
              '<div><b>' + (leftToday ? 'Осталось ' + leftToday + ' ' + plural(leftToday, 'шаг', 'шага', 'шагов') : 'Цель дня выполнена!') + '</b><small>' + (leftToday ? 'Карточки и упражнения суммируются.' : 'Серия: ' + daysWord(s.streak) + '. Так держать!') + '</small></div>' +
            '</div>' +
            '<div class="rail-week">' +
              week.map(function (d) {
                let ico = String(d.n);
                let cls = '';
                if (d.met) { ico = '✓'; cls = 'on'; }
                else if (d.isToday) { ico = String(Math.min(d.count, 99)); cls = 'today'; }
                return '<div><i class="' + cls + '">' + ico + '</i>' + d.label + '</div>';
              }).join('') +
            '</div>' +
          '</div>' +

          '<div class="rail-card dark">' +
            '<div class="eyebrow">Повторение · отдельная колода</div>' +
            '<div class="review-line">' +
              '<div><h3>Не знаю</h3><p>' + (unknownAll.length ? unknownAll.length + ' ' + plural(unknownAll.length, 'слово ждёт', 'слова ждут', 'слов ждут') + ' повторения. Слова отсюда не теряются и возвращаются, пока ты не отметишь «Знаю».' : 'Пока пусто. Слова, отмеченные «Не знаю», соберутся здесь, чтобы вернуться к ним позже.') + '</p></div>' +
              '<span class="big">' + unknownAll.length + '</span>' +
            '</div>' +
            '<button class="btn btn-cream btn-sm" type="button" data-go-review-rail>Повторить «Не знаю» →</button>' +
          '</div>' +

          '<div class="rail-card">' +
            '<h3>Настройки карточек</h3>' +
            '<div class="switch-row"><span>Озвучивать слово при показе</span><button class="switch' + (prefs.sound ? '' : ' off') + '" type="button" role="switch" aria-checked="' + prefs.sound + '" data-pref="sound" aria-label="Озвучивать слово при показе"></button></div>' +
            '<div class="switch-row"><span>Показывать мнемонику</span><button class="switch' + (prefs.mnemonic ? '' : ' off') + '" type="button" role="switch" aria-checked="' + prefs.mnemonic + '" data-pref="mnemonic" aria-label="Показывать мнемонику"></button></div>' +
            '<div class="switch-row"><span>Показывать транскрипцию</span><button class="switch' + (prefs.transcription ? '' : ' off') + '" type="button" role="switch" aria-checked="' + prefs.transcription + '" data-pref="transcription" aria-label="Показывать транскрипцию"></button></div>' +
          '</div>' +
        '</aside>' +
      '</div>' +

      '<div class="view-foot">Совет: произноси слово вслух и вспоминай пример, а не только перевод. Так фраза запоминается целиком.<br>Иллюстрации — OpenMoji (CC BY-SA 4.0) и авторские SVG курса.</div>';

    // ---- bindings ----
    view.querySelectorAll('[data-deck]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        cardsFilter = btn.getAttribute('data-deck');
        cardsFlipped = false;
        cardsPriority = null;
        resetCardsPass();
        clearDeckQuery();
        renderCards();
      });
    });

    const fc = document.getElementById('flashcard');
    if (fc) {
      fc.addEventListener('click', function (e) {
        if (e.target.closest('[data-speak]')) return;
        toggleFlip();
      });
      // Enter переворачивает карточку с клавиатуры; Пробел обрабатывает общий
      // обработчик handleKey (иначе событие всплывёт и перевернёт карточку дважды)
      fc.addEventListener('keydown', function (e) {
        if (e.target !== fc) return;
        if (e.key === 'Enter') { e.preventDefault(); toggleFlip(); }
      });
    }

    function toggleFlip() {
      cardsFlipped = !cardsFlipped;
      const el = document.getElementById('flashcard');
      if (el) el.classList.toggle('flipped', cardsFlipped);
    }

    view.querySelectorAll('[data-card]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        if (!cardsQueue.length) return;
        const c = cardsQueue[0];
        if (btn.getAttribute('data-card') === 'known') {
          state.cards[c.id] = 'known';
          delete cardsSkipped[c.id];
        } else {
          // «Не знаю»: слово сохраняется в отдельной колоде «Не знаю»
          // и в этом заходе больше не показывается — сразу открывается следующая карточка
          state.cards[c.id] = 'unknown';
          cardsSkipped[c.id] = true;
        }
        state.cardsMeta[c.id] = Date.now(); // время оценки — для слияния устройств
        cardsPriority = null;
        cardsFlipped = false;
        saveState();
        activityBump(1);
        renderCards();
      });
    });

    view.querySelectorAll('[data-jump]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        cardsPriority = btn.getAttribute('data-jump');
        cardsFlipped = false;
        renderCards();
      });
    });

    view.querySelectorAll('[data-list-toggle]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        cardsListMode = !cardsListMode;
        cardsFlipped = false;
        renderCards();
      });
    });

    const shuffleBtn = view.querySelector('[data-shuffle]');
    if (shuffleBtn) shuffleBtn.addEventListener('click', function () {
      cardsShuffled = !cardsShuffled;
      state.profile.prefs.shuffle = cardsShuffled;
      state.profile.updatedAt = Date.now();
      saveState();
      if (cardsShuffled) cardsOrder = shuffleArray(all.map(function (c) { return c.id; }));
      cardsFlipped = false;
      cardsPriority = null;
      resetCardsPass();
      renderCards();
    });

    view.querySelectorAll('[data-deck-reset]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        if (isReview) {
          unknownAll.forEach(function (c) { delete state.cards[c.id]; delete state.cardsMeta[c.id]; });
          toast('Список «Не знаю» очищен — слова снова в обычных колодах');
        } else {
          filtered.forEach(function (c) { delete state.cards[c.id]; delete state.cardsMeta[c.id]; });
          toast('Прогресс колоды сброшен — можно повторять заново');
        }
        saveState();
        updateChrome();
        resetCardsPass();
        cardsFlipped = false;
        cardsPriority = null;
        renderCards();
      });
    });

    const passAgain = view.querySelector('[data-pass-again]');
    if (passAgain) passAgain.addEventListener('click', function () {
      resetCardsPass();
      cardsFlipped = false;
      cardsPriority = null;
      renderCards();
    });

    const goReviewBtns = view.querySelectorAll('[data-go-review], [data-go-review-rail]');
    goReviewBtns.forEach(function (btn) {
      btn.addEventListener('click', function () {
        cardsFilter = 'unknown';
        cardsFlipped = false;
        cardsListMode = false;
        cardsPriority = null;
        resetCardsPass();
        clearDeckQuery();
        renderCards();
      });
    });

    const goAll = view.querySelector('[data-go-all]');
    if (goAll) goAll.addEventListener('click', function () {
      cardsFilter = 'all'; cardsFlipped = false; cardsPriority = null; resetCardsPass(); clearDeckQuery(); renderCards();
    });

    // Автоозвучивание слова при показе карточки (если включено в настройках)
    if (!cardsListMode && queue.length && state.profile.prefs.sound) {
      const c0 = queue[0];
      if (lastAutoSpoken !== c0.id && clipFile(c0.it)) {
        lastAutoSpoken = c0.id;
        try { speak(c0.it, document.getElementById('flashcard')); } catch (e) { /* ignore */ }
      }
    } else if (!queue.length || cardsListMode) {
      lastAutoSpoken = null;
    }
  }

  function handleKey(e) {
    if (e.key === 'Escape') { closeSidebar(); return; }
    if (currentRoute.name !== 'cards' || cardsListMode || !cardsQueue.length) return;
    const t = e.target;
    const tag = t && t.tagName ? t.tagName.toLowerCase() : '';
    if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
    const fc = document.getElementById('flashcard');
    if (!fc) return;

    if (e.code === 'Space' || e.key === ' ') {
      if (tag === 'button' || tag === 'a') return; // let the button activate itself
      e.preventDefault();
      cardsFlipped = !cardsFlipped;
      fc.classList.toggle('flipped', cardsFlipped);
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      const btn = view.querySelector('[data-card="unknown"]');
      if (btn) btn.click();
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      const btn = view.querySelector('[data-card="known"]');
      if (btn) btn.click();
    }
  }

  // ======================================================
  //  PROFILE
  // ======================================================
  const COURSE_DOTS = ['Урок', 'Семья', 'Глагол', 'Город', 'Качества', 'День', 'Прошлое', 'Детство', 'Будущее', 'Ресторан', 'Условие', 'Италия'];
  function fmtDayRu(key) {
    const p = String(key).split('-');
    return p.length === 3 ? p[2] + '.' + p[1] + '.' + p[0] : String(key);
  }
  function heatLevel(count, goal) {
    if (!count) return '';
    const r = count / Math.max(1, goal);
    if (r >= 1) return 'l4';
    if (r >= 0.7) return 'l3';
    if (r >= 0.4) return 'l2';
    return 'l1';
  }
  function renderProfile() {
    const s = profileStats();
    const p = state.profile;
    const leftToday = Math.max(0, s.goal - s.todayCount);
    const goalPct = Math.min(100, Math.round(s.todayCount / s.goal * 100));
    const week = currentWeek();
    const weekMax = Math.max(s.goal, 1, Math.max.apply(null, week.map(function (d) { return d.count; })));
    const unlockedCount = ACHIEVEMENTS.filter(function (a) { return !!p.achievements[a.id]; }).length;

    const daysWithUs = (function () {
      const start = p.created && /^\d{4}-\d{2}-\d{2}$/.test(p.created) ? p.created : todayKey();
      const diff = Math.round((parseDay(todayKey()) - parseDay(start)) / 86400000) + 1;
      return Math.max(1, diff);
    })();

    // ---- daily goal panel ----
    const goalTitle = leftToday
      ? 'Ещё ' + leftToday + ' ' + plural(leftToday, 'шаг', 'шага', 'шагов') + ' — и день засчитан'
      : 'Цель дня выполнена!';
    const presets = [5, 10, 15, 20, 30].map(function (n) {
      return '<button class="preset' + (p.goal === n ? ' active' : '') + '" type="button" data-goal="' + n + '" aria-pressed="' + (p.goal === n) + '">' + n + '</button>';
    }).join('');
    let streakLine;
    if (s.streak > 0) {
      if (s.bestStreak > s.streak) {
        streakLine = '<b>Серия ' + daysWord(s.streak) + '</b> · личный рекорд ' + daysWord(s.bestStreak) + ' · до рекорда осталось ' + daysWord(s.bestStreak - s.streak);
      } else {
        streakLine = '<b>Серия ' + daysWord(s.streak) + '</b> · это твой личный рекорд! Выполни цель дня завтра, чтобы продлить серию.';
      }
    } else if (s.bestStreak > 0) {
      streakLine = '<b>Серия прервалась</b> · личный рекорд ' + daysWord(s.bestStreak) + '. Выполни цель дня сегодня — и начнётся новая серия.';
    } else {
      streakLine = '<b>Серия ещё не начата</b> · выполни цель дня, и здесь появится счётчик дней подряд.';
    }
    const weekBars = week.map(function (d) {
      const h = d.count ? Math.max(6, Math.round(d.count / weekMax * 100)) : 5;
      return '<div class="week-bar' + (d.isToday ? ' today' : '') + '" title="' + d.label + ': ' + d.count + ' из ' + s.goal + (d.met ? ' · цель выполнена' : '') + '">' +
        '<b>' + (d.count ? d.count : '—') + '</b><i style="height:' + h + '%"></i><span>' + d.label + '</span></div>';
    }).join('');

    // ---- achievements ----
    const achHtml = ACHIEVEMENTS.map(function (a) {
      const st = profileStats();
      const val = Math.max(0, Math.min(a.target, a.progress(st)));
      const got = p.achievements[a.id];
      if (got) {
        return '<div class="ach" title="Открыто ' + fmtDayRu(got) + '">' +
          '<span class="medal"><img src="img/icons/' + a.icon + '" alt="" loading="lazy"></span>' +
          '<strong>' + esc(a.title) + '</strong>' +
          '<span>' + esc(a.desc) + ' · ' + fmtDayRu(got) + '</span>' +
        '</div>';
      }
      const pct = Math.round(val / a.target * 100);
      return '<div class="ach locked">' +
        '<span class="medal"><img src="img/icons/' + a.icon + '" alt="" loading="lazy"></span>' +
        '<strong>' + esc(a.title) + '</strong>' +
        '<span>' + esc(a.desc) + '</span>' +
        '<div class="ach-progress"><i style="width:' + pct + '%"></i></div>' +
        '<span>' + val + ' из ' + a.target + '</span>' +
      '</div>';
    }).join('');

    // ---- activity heatmap: 56 дней, старые → новые ----
    const heatCells = [];
    let heatActive = 0;
    const todayDate = new Date();
    for (let i = 55; i >= 0; i--) {
      const d = addDays(todayDate, -i);
      const k = dayKey(d);
      const c = p.days[k] || 0;
      if (c > 0) heatActive++;
      const lvl = heatLevel(c, p.goal);
      const label = d.getDate() + '.' + pad2(d.getMonth() + 1) + (c ? ': ' + c + ' ' + plural(c, 'действие', 'действия', 'действий') : ': нет занятий');
      heatCells.push('<i class="' + lvl + '" title="' + label + '"></i>');
    }

    // ---- course dots ----
    const courseDots = LESSONS.map(function (l, i) {
      const passed = isPassed(l.id);
      const active = !passed && hasActivity(l.id);
      return '<div title="' + esc(l.title) + '"><i class="' + (passed ? 'on' : active ? 'today' : '') + '">' + (passed ? '✓' : l.id) + '</i>' + esc(COURSE_DOTS[i] || '') + '</div>';
    }).join('');

    const passedPct = LESSONS.length ? Math.round(s.passedLessons / LESSONS.length * 100) : 0;
    const knownPct = s.totalCards ? Math.round(s.known / s.totalCards * 100) : 0;

    // ---- блок аккаунта в правой колонке ----
    const syncInfo = syncStatusInfo();
    const syncTimeLine = syncState.lastAt ? 'Последняя синхронизация: ' + fmtSyncTime(syncState.lastAt) : 'Синхронизация ещё не выполнялась';
    const accountCardHtml = cloudUser
      ? '<section class="panel account-card reveal">' +
          '<div class="eyebrow">Account · облако</div>' +
          '<h2>Прогресс в аккаунте</h2>' +
          '<p>Прогресс сохраняется и в этом браузере, и в облаке — его можно продолжить на другом устройстве.</p>' +
          '<div class="account-user">' +
            '<span class="au-ava">' + esc(userInitial()) + '</span>' +
            '<div>' +
              '<b>' + esc((cloudUser.displayName || '').trim() || 'Аккаунт Impariamo!') + '</b>' +
              '<small>' + esc(userAccountEmail()) + '</small>' +
            '</div>' +
            '<span class="sync-badge sync-' + syncInfo.cls + '" data-sync-badge>' + esc(syncInfo.label) + '</span>' +
          '</div>' +
          '<a class="btn btn-cream btn-sm" href="#/account">Открыть аккаунт</a>' +
          '<div class="fine" data-sync-time>' + esc(syncTimeLine) + '</div>' +
        '</section>'
      : '<section class="panel account-card reveal">' +
          '<div class="eyebrow">Account</div>' +
          '<h2>Сохрани прогресс в аккаунте</h2>' +
          '<p>Сейчас цель дня, серия, достижения и пройденные уроки хранятся только в этом браузере. Войди или зарегистрируйся — прогресс сохранится в облаке и будет доступен на другом устройстве.</p>' +
          '<div class="account-user">' +
            '<span class="au-ava">Я</span>' +
            '<div>' +
              '<b>Гостевой режим</b>' +
              '<small>Без регистрации · данные в этом браузере</small>' +
            '</div>' +
            '<span class="ok">Локально</span>' +
          '</div>' +
          '<a class="btn btn-cream btn-sm" href="#/account">Войти или зарегистрироваться</a>' +
          '<div class="fine">Учиться без аккаунта можно как раньше</div>' +
        '</section>';

    view.innerHTML =
      '<div class="profile-head reveal">' +
        '<div class="profile-ava' + (cloudUser ? ' signed-in' : '') + '" aria-hidden="true">' + esc(userInitial()) + '</div>' +
        '<div class="profile-title">' +
          '<h1>Ciao! <em>Continua così.</em></h1>' +
          '<p>С нами ' + daysWithUs + ' ' + plural(daysWithUs, 'день', 'дня', 'дней') + ' · пройдено ' + s.passedLessons + ' из ' + LESSONS.length + ' уроков · слов «Знаю»: ' + s.known + ' из ' + s.totalCards + '</p>' +
        '</div>' +
        '<div class="head-side">' +
          '<span class="badge badge-sole">' + (s.streak > 0 ? FLAME_SVG.replace('<svg ', '<svg style="width:13px;height:13px" ') : '') + (s.streak > 0 ? ' ' + daysWord(s.streak) + ' подряд' : 'Серия пока не начата') + '</span>' +
          '<span class="badge badge-green">Цель дня · ' + Math.min(s.todayCount, 999) + ' / ' + s.goal + '</span>' +
        '</div>' +
      '</div>' +

      '<div class="profile-grid">' +
        '<div class="profile-col">' +
          '<section class="panel reveal">' +
            '<div class="panel-head">' +
              '<div>' +
                '<div class="eyebrow">Цель на сегодня</div>' +
                '<h2>' + goalTitle + '</h2>' +
                '<p>Цель считается по карточкам, упражнениям и тестам за день. Серия не прервётся, если успеть до полуночи.</p>' +
              '</div>' +
              '<span class="badge ' + (goalPct >= 100 ? 'badge-green' : 'badge-sole') + '">' + goalPct + '%</span>' +
            '</div>' +
            '<div class="goal-big">' +
              goalRingHtml(s.todayCount, s.goal, 'ring-lg') +
              '<div class="goal-big-copy">' +
                '<h3>' + (leftToday ? 'Осталось ' + leftToday + ' ' + plural(leftToday, 'шаг', 'шага', 'шагов') : 'Отличный темп!') + '</h3>' +
                '<p>Выбери комфортную цель — её можно менять в любой день. Начать можно с 5 шагов.</p>' +
                '<div class="goal-presets" role="group" aria-label="Ежедневная цель">' + presets + '</div>' +
              '</div>' +
            '</div>' +
            '<div class="streak-banner">' + FLAME_SVG + '<span>' + streakLine + '</span></div>' +
            '<div class="week-bars" aria-label="Активность по дням недели">' + weekBars + '</div>' +
          '</section>' +

          '<section class="panel reveal">' +
            '<div class="panel-head">' +
              '<div>' +
                '<div class="eyebrow">Traguardi</div>' +
                '<h2>Достижения</h2>' +
                '<p>' + unlockedCount + ' из ' + ACHIEVEMENTS.length + ' открыто · каждое достижение остаётся в профиле навсегда</p>' +
              '</div>' +
              '<span class="badge badge-sole">' + unlockedCount + ' / ' + ACHIEVEMENTS.length + '</span>' +
            '</div>' +
            '<div class="ach-grid">' + achHtml + '</div>' +
          '</section>' +

          '<section class="panel reveal">' +
            '<div class="panel-head">' +
              '<div>' +
                '<div class="eyebrow">Attività</div>' +
                '<h2>Активность за восемь недель</h2>' +
                '<p>Каждая клетка — день. Чем темнее зелёный, тем ближе была выполнена цель дня.</p>' +
              '</div>' +
              '<span class="badge badge-green">' + heatActive + ' ' + plural(heatActive, 'активный день', 'активных дня', 'активных дней') + '</span>' +
            '</div>' +
            '<div class="heatmap" aria-label="Календарь активности за 56 дней">' + heatCells.join('') + '</div>' +
            '<div class="heatmap-legend">' +
              '<span>8 недель · 56 дней</span>' +
              '<span class="scale">меньше <i style="background:#efe7da"></i><i style="background:#d5e7da"></i><i style="background:#9ec7ae"></i><i style="background:#579476"></i><i style="background:#1f5c43"></i> больше</span>' +
            '</div>' +
          '</section>' +
        '</div>' +

        '<div class="profile-col">' +
          accountCardHtml +

          '<section class="panel reveal">' +
            '<div class="panel-head">' +
              '<div>' +
                '<div class="eyebrow">Il tuo percorso</div>' +
                '<h2>Курс A1</h2>' +
                '<p>' + s.passedLessons + ' из ' + LESSONS.length + ' уроков · ' + s.known + ' из ' + s.totalCards + ' слов отмечено «Знаю»</p>' +
              '</div>' +
            '</div>' +
            '<div class="bar" style="height:9px"><i style="width:' + passedPct + '%"></i></div>' +
            '<div class="rail-week course" style="border-top:0; padding-top:14px; margin-top:4px">' + courseDots + '</div>' +
            '<div class="panel-foot"><span>Слова «Знаю»: ' + knownPct + '%</span><a class="link-arrow" href="#/cards">К карточкам →</a></div>' +
          '</section>' +

          '<section class="panel reveal">' +
            '<div class="panel-head">' +
              '<div>' +
                '<div class="eyebrow">Preferenze</div>' +
                '<h2>Настройки обучения</h2>' +
              '</div>' +
            '</div>' +
            '<div class="switch-row"><span>Озвучивать слово при показе карточки</span><button class="switch' + (p.prefs.sound ? '' : ' off') + '" type="button" role="switch" aria-checked="' + p.prefs.sound + '" data-pref="sound" aria-label="Озвучивать слово при показе карточки"></button></div>' +
            '<div class="switch-row"><span>Показывать мнемонику на обороте</span><button class="switch' + (p.prefs.mnemonic ? '' : ' off') + '" type="button" role="switch" aria-checked="' + p.prefs.mnemonic + '" data-pref="mnemonic" aria-label="Показывать мнемонику"></button></div>' +
            '<div class="switch-row"><span>Показывать транскрипцию</span><button class="switch' + (p.prefs.transcription ? '' : ' off') + '" type="button" role="switch" aria-checked="' + p.prefs.transcription + '" data-pref="transcription" aria-label="Показывать транскрипцию"></button></div>' +
            '<div class="switch-row"><span>Перемешивать карточки</span><button class="switch' + (p.prefs.shuffle ? '' : ' off') + '" type="button" role="switch" aria-checked="' + p.prefs.shuffle + '" data-pref="shuffle" aria-label="Перемешивать карточки"></button></div>' +
          '</section>' +

          '<div class="view-foot" style="margin-top:4px">Прогресс хранится локально: ' + esc(storageNote()) + (cloudUser ? ' · и синхронизируется с аккаунтом.' : '.') + '</div>' +
        '</div>' +
      '</div>';
  }

  // ======================================================
  //  ACCOUNT (Firebase: вход, регистрация, профиль, синхронизация)
  // ======================================================
  const GOOGLE_SVG = '<svg class="g-ico" viewBox="0 0 18 18" aria-hidden="true"><path fill="#4285F4" d="M17.64 9.2c0-.64-.06-1.25-.16-1.84H9v3.48h4.84a4.14 4.14 0 0 1-1.8 2.72v2.26h2.92c1.7-1.57 2.68-3.88 2.68-6.62Z"/><path fill="#34A853" d="M9 18c2.43 0 4.47-.8 5.96-2.18l-2.92-2.26c-.8.54-1.84.86-3.04.86-2.34 0-4.32-1.58-5.03-3.7H.96v2.33A9 9 0 0 0 9 18Z"/><path fill="#FBBC05" d="M3.97 10.72a5.4 5.4 0 0 1 0-3.44V4.95H.96a9 9 0 0 0 0 8.1l3.01-2.33Z"/><path fill="#EA4335" d="M9 3.58c1.32 0 2.5.45 3.44 1.35l2.58-2.58C13.47.9 11.43 0 9 0A9 9 0 0 0 .96 4.95l3.01 2.33C4.68 5.16 6.66 3.58 9 3.58Z"/></svg>';

  function accMsgHtml() {
    if (!accountMsg) return '';
    const t = accountMsg.type === 'ok' ? 'ok' : (accountMsg.type === 'info' ? 'info' : 'error');
    const role = t === 'error' ? 'alert' : 'status';
    return '<div class="acc-msg acc-msg-' + t + '" role="' + role + '">' + esc(accountMsg.text) + '</div>';
  }
  function accField(id, label, type, value, autocomplete, extra) {
    return '<label class="acc-field" for="' + id + '"><span>' + label + '</span>' +
      '<input class="acc-input" id="' + id + '" name="' + id + '" type="' + type + '" value="' + esc(value || '') + '" autocomplete="' + autocomplete + '"' + (extra || '') + '></label>';
  }
  function accPassField(id, label, autocomplete, extra) {
    return '<label class="acc-field" for="' + id + '"><span>' + label + '</span>' +
      '<input class="acc-input" id="' + id + '" name="' + id + '" type="password" value="" autocomplete="' + autocomplete + '"' + (extra || '') + '></label>';
  }
  function accBusy(btn, on, text) {
    if (!btn) return;
    if (on) {
      btn.dataset.label = btn.innerHTML;
      btn.disabled = true;
      btn.innerHTML = esc(text || 'Подожди…');
    } else {
      btn.disabled = false;
      if (btn.dataset.label) { btn.innerHTML = btn.dataset.label; delete btn.dataset.label; }
    }
  }
  const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

  function renderAccount() {
    if (!cloudAvailable()) {
      const fileNote = location.protocol === 'file:'
        ? 'Сейчас страница открыта как файл (file://). Вход в аккаунт и синхронизация работают только на сайте, открытом по адресу https://… — например, на <a href="https://impariamo-a1.vercel.app/#/account" target="_blank" rel="noopener">impariamo-a1.vercel.app</a>.'
        : 'Не удалось найти настройки Firebase (js/firebase-config.js), поэтому вход в аккаунт недоступен.';
      view.innerHTML =
        '<div class="page-head reveal">' +
          '<div>' +
            '<div class="eyebrow">Account</div>' +
            '<h1>Аккаунт <em>Impariamo!</em></h1>' +
            '<p class="lead">Аккаунт нужен, чтобы прогресс сохранялся в облаке и открывался на телефоне и компьютере. Учиться без него можно как раньше.</p>' +
          '</div>' +
          '<a class="btn btn-light btn-sm" href="#/home">← К программе</a>' +
        '</div>' +
        '<section class="panel acc-note reveal">' +
          '<div class="account-ico"><img src="img/icons/globus.svg" alt="" width="44" height="44"></div>' +
          '<div class="eyebrow">Локальный режим</div>' +
          '<h2>Здесь вход в аккаунт недоступен</h2>' +
          '<p>' + fileNote + '</p>' +
          '<p>Весь курс, карточки и достижения работают без аккаунта. Прогресс хранится локально: ' + esc(storageNote()) + '.</p>' +
          '<div class="account-actions">' +
            '<a class="btn btn-green" href="#/home">Продолжить обучение →</a>' +
            '<a class="btn btn-light" href="#/profile">Мой прогресс</a>' +
          '</div>' +
          '<div class="fine">Открыть сайт с аккаунтом: <a href="https://impariamo-a1.vercel.app/#/account" target="_blank" rel="noopener">impariamo-a1.vercel.app</a></div>' +
        '</section>' +
        '<div class="view-foot">Impariamo! · Italiano A1 · прогресс хранится в этом браузере</div>';
      return;
    }

    if (!cloudReady) {
      if (cloudLoadError) {
        view.innerHTML =
          '<div class="page-head reveal">' +
            '<div>' +
              '<div class="eyebrow">Account</div>' +
              '<h1>Аккаунт <em>Impariamo!</em></h1>' +
            '</div>' +
          '</div>' +
          '<section class="panel acc-note reveal">' +
            '<h2>Не удалось загрузить модуль входа</h2>' +
            '<p>Проверь соединение с интернетом и попробуй ещё раз. Без аккаунта курс работает как обычно — прогресс сохраняется в этом браузере.</p>' +
            '<div class="account-actions">' +
              '<button class="btn btn-green" type="button" id="accRetry">Попробовать снова</button>' +
              '<a class="btn btn-light" href="#/home">Продолжить обучение</a>' +
            '</div>' +
          '</section>';
        const retry = view.querySelector('#accRetry');
        if (retry) retry.addEventListener('click', function () {
          accountMsg = null;
          ensureCloud().then(function () { if (currentRoute.name === 'account') renderAccount(); });
          renderAccount();
        });
        return;
      }
      view.innerHTML =
        '<div class="page-head reveal">' +
          '<div>' +
            '<div class="eyebrow">Account</div>' +
            '<h1>Аккаунт <em>Impariamo!</em></h1>' +
          '</div>' +
        '</div>' +
        '<section class="panel acc-note reveal acc-loading" aria-busy="true">' +
          '<div class="acc-spinner" aria-hidden="true"></div>' +
          '<h2>Загружаем защищённый вход…</h2>' +
          '<p>Это займёт секунду. Курс и прогресс уже доступны — идут только вход и синхронизация.</p>' +
        '</section>';
      ensureCloud().then(function () { if (currentRoute.name === 'account') renderAccount(); });
      return;
    }

    if (cloudUser) { renderAccountUser(); return; }
    renderAccountGuest();
  }

  // ---------- Экран для гостя: вход, регистрация, восстановление пароля ----------
  function renderAccountGuest() {
    const isReg = accountMode === 'register';
    const isForgot = accountMode === 'forgot';

    const heroHtml =
      '<section class="panel account-hero reveal">' +
        '<div class="account-ico"><img src="img/icons/libro.svg" alt="" width="44" height="44"></div>' +
        '<div class="eyebrow">Что уже работает</div>' +
        '<h2>Учись без регистрации</h2>' +
        '<p>Курс полностью доступен без аккаунта: 12 уроков, упражнения, тесты и 365 карточек. Цель дня, серия занятий, достижения и настройки сохраняются в этом браузере автоматически.</p>' +
        '<ul class="check-list">' +
          '<li><span class="tick">✓</span><span>Прогресс по урокам, упражнениям и мини-тестам</span></li>' +
          '<li><span class="tick">✓</span><span>Карточки «Знаю» / «Не знаю» и отдельная колода повторения</span></li>' +
          '<li><span class="tick">✓</span><span>Ежедневная цель, серия дней и достижения</span></li>' +
          '<li><span class="tick">✓</span><span>Крупный размер текста и настройки карточек</span></li>' +
        '</ul>' +
        '<div class="account-actions">' +
          '<a class="btn btn-green" href="#/home">Продолжить обучение →</a>' +
          '<a class="btn btn-light" href="#/profile">Мой прогресс</a>' +
        '</div>' +
      '</section>';

    let authHtml;
    if (isForgot) {
      authHtml =
        '<div class="panel-head">' +
          '<div>' +
            '<div class="eyebrow">Recupero password</div>' +
            '<h2>Забыли пароль?</h2>' +
            '<p>Пришлём на почту письмо со ссылкой для смены пароля. Ссылка действует один час.</p>' +
          '</div>' +
        '</div>' +
        '<form id="accForgotForm" class="acc-form" novalidate>' +
          accField('accEmail', 'Почта', 'email', accountEmail, 'email', ' inputmode="email" autocapitalize="off" spellcheck="false" placeholder="nome@esempio.it"') +
          '<button class="btn btn-green acc-submit" type="submit">Отправить письмо</button>' +
        '</form>' +
        '<div class="acc-alt"><button class="acc-link" type="button" data-acc-mode="login">← Вернуться ко входу</button></div>' +
        accMsgHtml() +
        '<div class="fine">Письмо приходит с адреса noreply@impariamo-a1.firebaseapp.com — если его нет во «Входящих», проверь папку «Спам».</div>';
    } else {
      authHtml =
        '<div class="acc-tabs" role="tablist" aria-label="Вход или регистрация">' +
          '<button class="acc-tab' + (!isReg ? ' active' : '') + '" type="button" role="tab" aria-selected="' + (!isReg) + '" data-acc-mode="login">Вход</button>' +
          '<button class="acc-tab' + (isReg ? ' active' : '') + '" type="button" role="tab" aria-selected="' + isReg + '" data-acc-mode="register">Регистрация</button>' +
        '</div>' +
        '<button class="btn btn-google acc-google" type="button" id="accGoogleBtn">' + GOOGLE_SVG + '<span>Войти через Google</span></button>' +
        '<div class="acc-divider"><span>или по почте</span></div>' +
        '<form id="accAuthForm" class="acc-form" novalidate>' +
          (isReg ? accField('accName', 'Как тебя зовут <small>(необязательно)</small>', 'text', '', 'name', ' maxlength="60" placeholder="Например, Анна"') : '') +
          accField('accEmail', 'Почта', 'email', accountEmail, 'email', ' inputmode="email" autocapitalize="off" spellcheck="false" placeholder="nome@esempio.it"') +
          accPassField('accPassword', 'Пароль', isReg ? 'new-password' : 'current-password', isReg ? ' minlength="6" placeholder="Минимум 6 символов"' : ' placeholder="Твой пароль"') +
          '<button class="btn btn-primary acc-submit" type="submit">' + (isReg ? 'Создать аккаунт' : 'Войти') + '</button>' +
        '</form>' +
        (!isReg
          ? '<div class="acc-alt"><button class="acc-link" type="button" data-acc-mode="forgot">Забыли пароль?</button></div>'
          : '<div class="fine">Регистрируясь, ты соглашаешься, что прогресс будет храниться в облаке Firebase. Письма с подтверждением не будет — аккаунт активен сразу.</div>') +
        accMsgHtml() +
        '<div class="acc-hint"><strong>Совет:</strong> если ты уже регистрировался по почте, входи так же. Чтобы потом входить через Google без потери прогресса, привяжи Google в профиле.</div>';
    }

    view.innerHTML =
      '<div class="page-head reveal">' +
        '<div>' +
          '<div class="eyebrow">Account</div>' +
          '<h1>Аккаунт <em>Impariamo!</em></h1>' +
          '<p class="lead">Войди, чтобы прогресс сохранялся в облаке и был доступен на всех устройствах. Всё, что уже пройдено в этом браузере, объединится с аккаунтом автоматически.</p>' +
        '</div>' +
        '<a class="btn btn-light btn-sm" href="#/home">← К программе</a>' +
      '</div>' +
      '<div class="account-grid">' +
        heroHtml +
        '<section class="panel acc-auth reveal">' +
          authHtml +
        '</section>' +
      '</div>' +
      '<div class="view-foot">Impariamo! · Italiano A1 · прогресс не теряется: локально или в аккаунте</div>';

    // ---- обработчики ----
    view.querySelectorAll('[data-acc-mode]').forEach(function (b) {
      b.addEventListener('click', function () {
        accountMode = b.getAttribute('data-acc-mode') || 'login';
        accountMsg = null;
        renderAccount();
        const first = view.querySelector('.acc-input');
        if (first) first.focus();
      });
    });

    const gbtn = view.querySelector('#accGoogleBtn');
    if (gbtn) gbtn.addEventListener('click', function () {
      if (gbtn.disabled) return;
      accountMsg = null;
      accBusy(gbtn, true, 'Открываем Google…');
      Cloud.signInGoogle().then(function (user) {
        // при входе через redirect страница перезагрузится сама; при успехе onCloudAuth откроет профиль
        if (user && currentRoute.name === 'account') renderAccount();
      }).catch(function (err) {
        accBusy(gbtn, false);
        const text = Cloud.errorMessage(err);
        if (!text) return; // пользователь сам закрыл окно-запрос
        accountMsg = { type: 'error', text: text };
        renderAccount();
      });
    });

    const form = view.querySelector('#accAuthForm');
    if (form) form.addEventListener('submit', function (e) {
      e.preventDefault();
      const emailEl = view.querySelector('#accEmail');
      const passEl = view.querySelector('#accPassword');
      const nameEl = view.querySelector('#accName');
      const email = (emailEl ? emailEl.value : '').trim();
      const pass = passEl ? passEl.value : '';
      const name = nameEl ? nameEl.value : '';
      accountEmail = email;
      if (!EMAIL_RE.test(email)) {
        accountMsg = { type: 'error', text: 'Проверь адрес почты: похоже, в нём опечатка.' };
        renderAccount();
        return;
      }
      if (isReg && pass.length < 6) {
        accountMsg = { type: 'error', text: 'Придумай пароль не короче 6 символов.' };
        renderAccount();
        return;
      }
      if (!pass) {
        accountMsg = { type: 'error', text: 'Введи пароль.' };
        renderAccount();
        return;
      }
      accountMsg = null;
      const btn = form.querySelector('button[type="submit"]');
      accBusy(btn, true, isReg ? 'Создаём аккаунт…' : 'Входим…');
      const op = isReg ? Cloud.signUp(email, pass, name) : Cloud.signIn(email, pass);
      op.then(function () {
        accountEmail = '';
        if (currentRoute.name === 'account') renderAccount();
      }).catch(function (err) {
        accBusy(btn, false);
        accountMsg = { type: 'error', text: Cloud.errorMessage(err) };
        renderAccount();
        const pe = view.querySelector('#accPassword');
        if (pe) pe.focus();
      });
    });

    const fform = view.querySelector('#accForgotForm');
    if (fform) fform.addEventListener('submit', function (e) {
      e.preventDefault();
      const emailEl = view.querySelector('#accEmail');
      const email = (emailEl ? emailEl.value : '').trim();
      accountEmail = email;
      if (!EMAIL_RE.test(email)) {
        accountMsg = { type: 'error', text: 'Проверь адрес почты: похоже, в нём опечатка.' };
        renderAccount();
        return;
      }
      const btn = fform.querySelector('button[type="submit"]');
      accBusy(btn, true, 'Отправляем…');
      Cloud.resetPassword(email).then(function () {
        accountMsg = { type: 'ok', text: 'Письмо со ссылкой для смены пароля отправлено на ' + email + '. Если его нет во «Входящих», проверь папку «Спам».' };
        if (currentRoute.name === 'account') renderAccount();
      }).catch(function (err) {
        accBusy(btn, false);
        accountMsg = { type: 'error', text: Cloud.errorMessage(err) };
        if (currentRoute.name === 'account') renderAccount();
      });
    });
  }

  // ---------- Экран вошедшего пользователя ----------
  function renderAccountUser() {
    const user = cloudUser;
    const s = profileStats();
    const hasPass = Cloud.hasPassword(user);
    const hasG = Cloud.hasGoogle(user);
    const displayName = (user.displayName || '').trim();
    const unlockedCount = ACHIEVEMENTS.filter(function (a) { return !!state.profile.achievements[a.id]; }).length;
    const syncInfo = syncStatusInfo();
    const syncTimeLine = syncState.lastAt ? 'Последняя синхронизация: ' + fmtSyncTime(syncState.lastAt) : 'Синхронизация ещё не выполнялась';
    const providerBadges =
      (hasG ? '<span class="badge badge-sole">Google</span>' : '') +
      (hasPass ? '<span class="badge badge-green">Почта и пароль</span>' : '');

    // левая колонка: профиль + синхронизация
    const profilePanel =
      '<section class="panel acc-profile reveal">' +
        '<div class="acc-user-row">' +
          '<div class="acc-ava" aria-hidden="true">' + esc(userInitial()) + '</div>' +
          '<div class="acc-user-copy">' +
            '<div class="eyebrow">Il tuo account</div>' +
            '<h2>' + esc(displayName || 'Без имени') + '</h2>' +
            '<div class="acc-email">' + esc(userAccountEmail()) + '</div>' +
            '<div class="acc-badges">' + providerBadges + '</div>' +
          '</div>' +
        '</div>' +
        '<div class="acc-stats">' +
          '<div><strong>' + s.passedLessons + ' / ' + LESSONS.length + '</strong><span>уроков пройдено</span></div>' +
          '<div><strong>' + s.known + ' / ' + s.totalCards + '</strong><span>слов «Знаю»</span></div>' +
          '<div><strong>' + s.streak + '</strong><span>' + plural(s.streak, 'день серии', 'дня серии', 'дней серии') + '</span></div>' +
          '<div><strong>' + unlockedCount + ' / ' + ACHIEVEMENTS.length + '</strong><span>достижений</span></div>' +
        '</div>' +
        '<a class="link-arrow" href="#/profile">Открыть профиль и прогресс →</a>' +
      '</section>';

    const syncPanel =
      '<section class="panel acc-sync-panel reveal">' +
        '<div class="panel-head">' +
          '<div>' +
            '<div class="eyebrow">Sincronizzazione</div>' +
            '<h2>Синхронизация с облаком</h2>' +
            '<p>Прогресс сохраняется в этом браузере сразу, а в облако отправляется через пару секунд после изменений. Без интернета всё продолжает работать — отправим, когда сеть появится.</p>' +
          '</div>' +
          '<span class="sync-badge sync-' + syncInfo.cls + '" data-sync-badge>' + esc(syncInfo.label) + '</span>' +
        '</div>' +
        '<div class="acc-sync-row">' +
          '<span class="acc-sync-time" data-sync-time>' + esc(syncTimeLine) + '</span>' +
          '<button class="btn btn-light btn-sm" type="button" data-sync-btn>Синхронизировать сейчас</button>' +
        '</div>' +
        '<div class="acc-msg acc-msg-error" data-sync-error' + (syncState.status === 'error' ? '' : ' hidden') + '>' + esc(syncState.status === 'error' ? (syncState.error || '') : '') + '</div>' +
        '<div class="fine">При входе локальный и облачный прогресс объединяются: уроки и достижения суммируются, результаты тестов берутся лучшие, оценки карточек — самые свежие, цель и настройки — с того устройства, где их меняли последними.</div>' +
      '</section>';

    // правая колонка: имя, пароль, способы входа, сессия
    const namePanel =
      '<section class="panel reveal">' +
        '<div class="panel-head">' +
          '<div>' +
            '<div class="eyebrow">Profilo</div>' +
            '<h2>Имя и почта</h2>' +
            '<p>Имя показывается в профиле и в приветствии. Почту входа изменить здесь нельзя.</p>' +
          '</div>' +
        '</div>' +
        '<form id="accNameForm" class="acc-form" novalidate>' +
          accField('accNameInput', 'Имя', 'text', displayName, 'name', ' maxlength="60" placeholder="Например, Анна"') +
          '<div class="acc-readonly"><span>Почта для входа</span><b>' + esc(userAccountEmail()) + '</b></div>' +
          '<button class="btn btn-green acc-submit" type="submit">Сохранить имя</button>' +
        '</form>' +
      '</section>';

    const passPanel =
      '<section class="panel reveal">' +
        '<div class="panel-head">' +
          '<div>' +
            '<div class="eyebrow">Sicurezza</div>' +
            '<h2>' + (hasPass ? 'Смена пароля' : 'Задать пароль') + '</h2>' +
            '<p>' + (hasPass
              ? 'Для смены пароля сначала подтверди текущий пароль. Минимум 6 символов.'
              : 'Ты входишь через Google. Задай пароль, чтобы входить в этот же аккаунт и по почте — прогресс останется общим.') + '</p>' +
          '</div>' +
        '</div>' +
        (hasPass
          ? '<form id="accPassForm" class="acc-form" novalidate>' +
              accPassField('accCurPass', 'Текущий пароль', 'current-password') +
              accPassField('accNewPass', 'Новый пароль', 'new-password', ' minlength="6" placeholder="Минимум 6 символов"') +
              '<button class="btn btn-green acc-submit" type="submit">Изменить пароль</button>' +
            '</form>'
          : '<form id="accSetPassForm" class="acc-form" novalidate>' +
              accPassField('accNewPass', 'Новый пароль', 'new-password', ' minlength="6" placeholder="Минимум 6 символов"') +
              '<button class="btn btn-green acc-submit" type="submit">Задать пароль</button>' +
            '</form>') +
      '</section>';

    const methodsPanel =
      '<section class="panel reveal">' +
        '<div class="panel-head">' +
          '<div>' +
            '<div class="eyebrow">Accesso</div>' +
            '<h2>Способы входа</h2>' +
            '<p>Оба способа ведут в один и тот же аккаунт с общим прогрессом.</p>' +
          '</div>' +
        '</div>' +
        '<div class="acc-method">' +
          '<div class="acc-method-ico">' + GOOGLE_SVG + '</div>' +
          '<div><strong>Google</strong><small>' + (hasG ? 'Привязан — можно входить кнопкой «Войти через Google»' : 'Не привязан') + '</small></div>' +
          (hasG
            ? '<span class="acc-state ok">✓ Привязан</span>'
            : '<button class="btn btn-light btn-sm" type="button" id="accLinkGoogleBtn">Привязать Google</button>') +
        '</div>' +
        '<div class="acc-method">' +
          '<div class="acc-method-ico"><img src="img/icons/libro.svg" alt="" width="22" height="22"></div>' +
          '<div><strong>Почта и пароль</strong><small>' + esc(userAccountEmail()) + '</small></div>' +
          (hasPass
            ? '<span class="acc-state ok">✓ Подключён</span>'
            : '<span class="acc-state muted">Пароль не задан</span>') +
        '</div>' +
      '</section>';

    const deletePanel = accountShowDelete
      ? '<form id="accDeleteForm" class="acc-danger-form" novalidate>' +
          '<div class="acc-msg acc-msg-error" role="alert">Аккаунт и весь прогресс в облаке будут удалены навсегда. Отменить это действие нельзя. Прогресс в этом браузере останется.</div>' +
          (hasPass
            ? accPassField('accDeletePass', 'Подтверди пароль', 'current-password')
            : '<label class="acc-check"><input type="checkbox" id="accDeleteConfirm"><span>Понимаю, что аккаунт и облачный прогресс удаляются навсегда</span></label>') +
          '<div class="acc-danger-actions">' +
            '<button class="btn btn-danger" type="submit">Удалить аккаунт навсегда</button>' +
            '<button class="btn btn-light" type="button" id="accDeleteCancel">Отмена</button>' +
          '</div>' +
        '</form>'
      : '';

    const sessionPanel =
      '<section class="panel reveal">' +
        '<div class="panel-head">' +
          '<div>' +
            '<div class="eyebrow">Sessione</div>' +
            '<h2>Выход и удаление аккаунта</h2>' +
            '<p>После выхода прогресс останется в этом браузере, а облачная копия — в аккаунте.</p>' +
          '</div>' +
        '</div>' +
        '<div class="acc-session-actions">' +
          '<button class="btn btn-light" type="button" id="accSignOutBtn">Выйти из аккаунта</button>' +
          (accountShowDelete ? '' : '<button class="btn btn-danger-ghost" type="button" id="accDeleteToggle">Удалить аккаунт…</button>') +
        '</div>' +
        deletePanel +
      '</section>';

    view.innerHTML =
      '<div class="page-head reveal">' +
        '<div>' +
          '<div class="eyebrow">Account · облако</div>' +
          '<h1>' + (displayName ? 'Ciao, <em>' + esc(displayName) + '</em>!' : 'Твой <em>аккаунт</em>') + '</h1>' +
          '<p class="lead">Здесь можно изменить имя, пароль и способы входа, проверить синхронизацию, выйти из аккаунта или удалить его.</p>' +
        '</div>' +
        '<a class="btn btn-light btn-sm" href="#/profile">Мой прогресс →</a>' +
      '</div>' +
      '<div class="account-grid">' +
        '<div class="profile-col">' + profilePanel + syncPanel + '</div>' +
        '<div class="profile-col">' + accMsgHtml() + namePanel + passPanel + methodsPanel + sessionPanel + '</div>' +
      '</div>' +
      '<div class="view-foot">Прогресс хранится локально (' + esc(storageNote()) + ') и в облаке аккаунта.</div>';

    // ---- обработчики ----
    const syncBtn = view.querySelector('[data-sync-btn]');
    if (syncBtn) syncBtn.addEventListener('click', function () {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        setSyncState('offline');
        toast('Нет сети — синхронизируемся, когда появится интернет');
        return;
      }
      syncNow();
    });

    const nameForm = view.querySelector('#accNameForm');
    if (nameForm) nameForm.addEventListener('submit', function (e) {
      e.preventDefault();
      const input = view.querySelector('#accNameInput');
      const name = (input ? input.value : '').trim();
      if (name.length > 60) {
        accountMsg = { type: 'error', text: 'Имя слишком длинное: до 60 символов.' };
        renderAccount();
        return;
      }
      const btn = nameForm.querySelector('button[type="submit"]');
      accBusy(btn, true, 'Сохраняем…');
      Cloud.updateDisplayName(name).then(function (u) {
        if (u) cloudUser = u;
        else if (Cloud.currentUser()) cloudUser = Cloud.currentUser();
        accountMsg = { type: 'ok', text: name ? 'Имя сохранено.' : 'Имя очищено — в профиле будет почта.' };
        updateChrome();
        if (currentRoute.name === 'account') renderAccount();
      }).catch(function (err) {
        accBusy(btn, false);
        accountMsg = { type: 'error', text: Cloud.errorMessage(err) };
        renderAccount();
      });
    });

    const passForm = view.querySelector('#accPassForm');
    if (passForm) passForm.addEventListener('submit', function (e) {
      e.preventDefault();
      const cur = (view.querySelector('#accCurPass') || {}).value || '';
      const next = (view.querySelector('#accNewPass') || {}).value || '';
      if (!cur) { accountMsg = { type: 'error', text: 'Введи текущий пароль.' }; renderAccount(); return; }
      if (next.length < 6) { accountMsg = { type: 'error', text: 'Новый пароль слишком короткий: нужно минимум 6 символов.' }; renderAccount(); return; }
      if (next === cur) { accountMsg = { type: 'error', text: 'Новый пароль совпадает с текущим — придумай другой.' }; renderAccount(); return; }
      const btn = passForm.querySelector('button[type="submit"]');
      accBusy(btn, true, 'Меняем пароль…');
      Cloud.changePassword(cur, next).then(function () {
        accountMsg = { type: 'ok', text: 'Пароль изменён. Используй новый пароль при следующем входе.' };
        if (currentRoute.name === 'account') renderAccount();
      }).catch(function (err) {
        accBusy(btn, false);
        accountMsg = { type: 'error', text: Cloud.errorMessage(err) };
        renderAccount();
      });
    });

    const setPassForm = view.querySelector('#accSetPassForm');
    if (setPassForm) setPassForm.addEventListener('submit', function (e) {
      e.preventDefault();
      const next = (view.querySelector('#accNewPass') || {}).value || '';
      if (next.length < 6) { accountMsg = { type: 'error', text: 'Пароль слишком короткий: нужно минимум 6 символов.' }; renderAccount(); return; }
      const btn = setPassForm.querySelector('button[type="submit"]');
      accBusy(btn, true, 'Сохраняем пароль…');
      Cloud.setPassword(next).then(function (u) {
        if (u) cloudUser = u;
        else if (Cloud.currentUser()) cloudUser = Cloud.currentUser();
        accountMsg = { type: 'ok', text: 'Пароль задан. Теперь можно входить и по почте, и через Google.' };
        if (currentRoute.name === 'account') renderAccount();
      }).catch(function (err) {
        accBusy(btn, false);
        accountMsg = { type: 'error', text: Cloud.errorMessage(err) };
        renderAccount();
      });
    });

    const linkBtn = view.querySelector('#accLinkGoogleBtn');
    if (linkBtn) linkBtn.addEventListener('click', function () {
      if (linkBtn.disabled) return;
      accountMsg = null;
      accBusy(linkBtn, true, 'Открываем Google…');
      Cloud.linkGoogle().then(function (u) {
        if (u) {
          cloudUser = u;
          accountMsg = { type: 'ok', text: 'Google привязан. Теперь можно входить через Google.' };
        }
        if (currentRoute.name === 'account') renderAccount();
      }).catch(function (err) {
        accBusy(linkBtn, false);
        accountMsg = { type: 'error', text: Cloud.errorMessage(err) };
        renderAccount();
      });
    });

    const outBtn = view.querySelector('#accSignOutBtn');
    if (outBtn) outBtn.addEventListener('click', function () {
      accBusy(outBtn, true, 'Выходим…');
      Cloud.signOut().then(function () {
        accountMode = 'login';
        accountShowDelete = false;
        accountMsg = { type: 'ok', text: 'Ты вышел из аккаунта. Прогресс остался в этом браузере.' };
        if (currentRoute.name === 'account') renderAccount();
      }).catch(function (err) {
        accBusy(outBtn, false);
        accountMsg = { type: 'error', text: Cloud.errorMessage(err) };
        renderAccount();
      });
    });

    const delToggle = view.querySelector('#accDeleteToggle');
    if (delToggle) delToggle.addEventListener('click', function () {
      accountShowDelete = true;
      accountMsg = null;
      renderAccount();
    });
    const delCancel = view.querySelector('#accDeleteCancel');
    if (delCancel) delCancel.addEventListener('click', function () {
      accountShowDelete = false;
      accountMsg = null;
      renderAccount();
    });
    const delForm = view.querySelector('#accDeleteForm');
    if (delForm) delForm.addEventListener('submit', function (e) {
      e.preventDefault();
      const passEl = view.querySelector('#accDeletePass');
      const confirmEl = view.querySelector('#accDeleteConfirm');
      const password = passEl ? passEl.value : '';
      if (passEl && !password) {
        accountMsg = { type: 'error', text: 'Введи пароль, чтобы подтвердить удаление.' };
        renderAccount();
        return;
      }
      if (confirmEl && !confirmEl.checked) {
        accountMsg = { type: 'error', text: 'Отметь галочку, что понимаешь: аккаунт и облачный прогресс будут удалены навсегда.' };
        renderAccount();
        return;
      }
      const btn = delForm.querySelector('button[type="submit"]');
      accBusy(btn, true, 'Удаляем аккаунт…');
      Cloud.deleteAccount(password).then(function () {
        accountShowDelete = false;
        accountMode = 'login';
        accountMsg = { type: 'ok', text: 'Аккаунт и облачный прогресс удалены. Прогресс в этом браузере остался — можно учиться дальше без аккаунта.' };
        if (currentRoute.name === 'account') renderAccount();
      }).catch(function (err) {
        accBusy(btn, false);
        accountMsg = { type: 'error', text: Cloud.errorMessage(err) };
        renderAccount();
      });
    });
  }

  // ======================================================
  //  FINAL TEST
  // ======================================================
  function renderFinal() {
    const f = state.final;
    const threshold = Math.ceil(FINAL.length * PASS_RATIO);
    const bestPct = f && typeof f.best === 'number' && f.total ? Math.round(f.best / f.total * 100) : 0;
    let bestChip = '';
    if (f && typeof f.best === 'number') {
      bestChip = '<span class="cover-chip">' + (f.passed ? '✓ Сдан' : 'Лучший результат') + ': ' + f.best + ' / ' + f.total + '</span>';
    }
    const coverTitle = f && f.passed
      ? 'Esame superato!'
      : (f ? 'Почти получилось' : 'Готов к экзамену?');
    const coverSub = f && f.passed
      ? 'Лучший результат: ' + f.best + ' из ' + f.total + '. Можно пересдать в любой момент — вопросы те же, а знания станут крепче.'
      : (f ? 'Лучший результат: ' + f.best + ' из ' + f.total + ' — нужно минимум ' + threshold + '. Перечитай уроки с ошибками и попробуй снова.' : '≈ 25 минут до результата');

    view.innerHTML =
      '<section class="lesson-cover reveal">' +
        '<span class="cover-num" aria-hidden="true">A1</span>' +
        '<div class="cover-copy">' +
          '<div class="cover-kicker"><b>Esame finale</b> · Livello A1 · ≈ 20–25 минут</div>' +
          '<h1>Итоговый тест A1</h1>' +
          '<p class="cover-sub">' + FINAL.length + ' вопросов по всем 12 урокам: формы глаголов, артикли, предлоги, времена, местоимения, лексика и полезные фразы. Выбери по одному ответу в каждом вопросе.</p>' +
          '<div class="cover-meta">' +
            '<span class="cover-chip">' + FINAL.length + ' вопросов</span>' +
            '<span class="cover-chip">Порог ' + threshold + ' из ' + FINAL.length + ' · 70%</span>' +
            bestChip +
          '</div>' +
        '</div>' +
        '<div class="cover-side">' +
          '<div class="cover-progress">' +
            '<div class="ring" style="--p:' + bestPct + '"><div><strong>' + bestPct + '%</strong><small>лучший</small></div></div>' +
            '<div><b>' + coverTitle + '</b><small>' + coverSub + '</small></div>' +
          '</div>' +
        '</div>' +
      '</section>' +

      '<section class="block reveal">' +
        '<div class="block-head">' +
          '<div class="block-title"><span class="num">A1</span> Вопросы</div>' +
          '<span class="badge badge-sole">' + FINAL.length + ' ' + plural(FINAL.length, 'вопрос', 'вопроса', 'вопросов') + '</span>' +
        '</div>' +
        '<p class="block-lead">Отвечай на все вопросы, затем нажми «Проверить результат». После проверки ты увидишь правильные ответы и короткие пояснения.</p>' +
        '<div id="finalMount"></div>' +
      '</section>' +
      '<div class="view-foot">Если результат ниже порога — не страшно: вернись к урокам с ошибками, повтори карточки и попробуй снова.</div>';

    bindCommon();

    renderQuiz(document.getElementById('finalMount'), FINAL, {
      threshold: PASS_RATIO,
      onSubmit: function (score, total, passed) {
        const prevBest = state.final && typeof state.final.best === 'number' ? state.final.best : -1;
        state.final = {
          best: Math.max(prevBest, score),
          last: score,
          total: total,
          passed: !!((state.final && state.final.passed) || passed),
          attempts: ((state.final && state.final.attempts) || 0) + 1,
          date: new Date().toISOString().slice(0, 10)
        };
        saveState();
        updateSidebar(currentRoute);
        const pct = Math.round(score / total * 100);
        let text;
        if (passed) {
          text = 'Верных ответов: ' + score + ' из ' + total + ' (' + pct + '%). ' +
            (pct >= 90 ? 'Блестяще! Уровень A1 уверенно освоен — можно двигаться к A2.' : 'Отличный результат! База A1 есть — продолжайте практиковаться в карточках и диалогах.');
        } else {
          text = 'Верных ответов: ' + score + ' из ' + total + ' (' + pct + '%). Нужно минимум ' + Math.ceil(total * PASS_RATIO) + '. Посмотри, какие темы вызвали трудности, повтори соответствующие уроки — и возвращайся.';
        }
        return {
          title: passed ? 'Поздравляем, экзамен сдан! 🏆' : 'Пока не хватает баллов',
          text: text,
          extraHtml: '<a class="btn btn-green btn-sm" href="#/home">К программе</a><a class="btn btn-light btn-sm" href="#/cards">Повторить слова</a>'
        };
      }
    });
  }

  // ---------- Common bindings ----------
  function bindCommon() {
    // speech buttons are handled by delegation; nothing else required here
  }

  // ---------- Global events ----------
  document.addEventListener('click', function (e) {
    // размер текста A / A+
    const fbtn = e.target.closest('[data-font]');
    if (fbtn) {
      const size = fbtn.getAttribute('data-font') === 'lg' ? 'lg' : 'sm';
      applyFont(size, true);
      toast(size === 'lg' ? 'Крупный размер текста включён' : 'Обычный размер текста');
      return;
    }
    // ежедневная цель
    const gbtn = e.target.closest('[data-goal]');
    if (gbtn) {
      const n = parseInt(gbtn.getAttribute('data-goal'), 10);
      if (n >= 1 && n <= 200) {
        state.profile.goal = n;
        state.profile.updatedAt = Date.now();
        const p = state.profile, k = todayKey();
        let goalJustMet = false;
        if ((p.days[k] || 0) >= n && !p.goalDays[k]) { p.goalDays[k] = true; goalJustMet = true; }
        const unlocked = checkAchievements();
        saveState();
        updateChrome();
        if (unlocked.length) toast('Достижение открыто: ' + unlocked.map(function (a) { return a.title; }).join(', '));
        else if (goalJustMet) toast('Цель дня выполнена!');
        else toast('Цель дня: ' + n + ' ' + plural(n, 'шаг', 'шага', 'шагов'));
        if (currentRoute.name === 'profile') renderProfile();
        else if (currentRoute.name === 'home') renderHome();
        return;
      }
    }
    // настройки карточек и обучения
    const prefBtn = e.target.closest('[data-pref]');
    if (prefBtn) {
      const key = prefBtn.getAttribute('data-pref');
      if (key && Object.prototype.hasOwnProperty.call(state.profile.prefs, key)) {
        state.profile.prefs[key] = !state.profile.prefs[key];
        state.profile.updatedAt = Date.now();
        if (key === 'shuffle') {
          cardsShuffled = state.profile.prefs.shuffle;
          cardsOrder = cardsShuffled ? shuffleArray(allCards().map(function (c) { return c.id; })) : null;
          resetCardsPass();
        }
        saveState();
        if (currentRoute.name === 'cards') renderCards();
        else if (currentRoute.name === 'profile') renderProfile();
      }
      return;
    }
    const goUnknown = e.target.closest('[data-go-unknown]');
    if (goUnknown) {
      const alreadyOnCards = location.hash === '#/cards' || location.hash.indexOf('#/cards?') === 0;
      e.preventDefault();
      cardsFilter = 'unknown';
      cardsListMode = false;
      cardsFlipped = false;
      resetCardsPass();
      if (alreadyOnCards) { clearDeckQuery(); renderCards(); }
      else { location.hash = '#/cards'; }
      return;
    }
    const sp = e.target.closest('[data-speak]');
    if (sp) {
      e.preventDefault();
      e.stopPropagation();
      if (sp === playingBtn) { stopSpeech(); return; }
      speak(sp.getAttribute('data-speak'), sp);
      return;
    }
    const dlg = e.target.closest('[data-speak-dialogue]');
    if (dlg) {
      e.preventDefault();
      if (dlg === playingBtn) { stopSpeech(); return; }
      try {
        const arr = JSON.parse(dlg.getAttribute('data-speak-dialogue'));
        speakSequence(arr, dlg, function () {
          if (!state.profile.listenedDialogue) {
            state.profile.listenedDialogue = true;
            const unlocked = checkAchievements();
            saveState();
            if (unlocked.length) toast('Достижение открыто: ' + unlocked.map(function (a) { return a.title; }).join(', '));
          }
        });
      } catch (err) { /* ignore */ }
    }
  });

  function init() {
    // сохранённый размер текста
    let savedFont = 'sm';
    try { savedFont = window.localStorage.getItem(FONT_KEY) || 'sm'; } catch (e) { savedFont = 'sm'; }
    applyFont(savedFont === 'lg' ? 'lg' : 'sm', false);
    cardsShuffled = !!state.profile.prefs.shuffle;

    burgerBtn.addEventListener('click', function () {
      if (sidebar.classList.contains('open')) closeSidebar(); else openSidebar();
    });
    backdrop.addEventListener('click', closeSidebar);
    document.querySelectorAll('.sidebar a').forEach(function (a) {
      a.addEventListener('click', function () { closeSidebar(); });
    });
    const resetBtn = document.getElementById('resetProgressBtn');
    if (resetBtn) resetBtn.addEventListener('click', function () {
      const signedIn = !!(cloudReady && cloudUser);
      const msg = signedIn
        ? 'Сбросить весь прогресс? Он будет очищен и в этом браузере, и в облаке аккаунта. Если на другом устройстве остался старый прогресс, он может вернуться при следующей синхронизации.'
        : 'Сбросить весь прогресс: результаты тестов и упражнений, карточки, цель дня, серию и достижения?';
      if (!window.confirm(msg)) return;
      // при входе в аккаунт облако перезаписывается пустым состоянием без слияния
      cloudResetPending = signedIn;
      state = freshState();
      saveState();
      if (signedIn) scheduleCloudSync(0);
      cardsFilter = 'all'; cardsFlipped = false; cardsListMode = false;
      cardsShuffled = !!state.profile.prefs.shuffle; cardsOrder = null; resetCardsPass();
      updateSidebar(currentRoute);
      handleRoute();
      toast(signedIn ? 'Прогресс сброшен в браузере и в облаке' : 'Прогресс сброшен');
    });

    // Облако: досинхронизация при появлении сети и при возврате на вкладку.
    window.addEventListener('online', function () {
      if (cloudReady && cloudUser) syncNow();
    });
    window.addEventListener('offline', function () {
      if (cloudReady && cloudUser && syncState.status !== 'saving') setSyncState('offline');
    });
    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState === 'visible') maybePullCloud();
    });
    window.addEventListener('focus', maybePullCloud);

    window.addEventListener('hashchange', handleRoute);
    window.addEventListener('keydown', handleKey);

    // make sure we have a hash so the first render is clean
    if (!location.hash) {
      try { history.replaceState(null, '', '#/home'); } catch (e) { /* ignore */ }
    }
    handleRoute();

    // сообщаем, если localStorage недоступен и прогресс сохраняется иначе
    const mode = store.mode();
    if (mode === 'cookie') {
      setTimeout(function () { toast('localStorage недоступен — прогресс сохраняется в cookie браузера'); }, 600);
    } else if (mode === 'memory') {
      setTimeout(function () { toast('Браузер запрещает сохранение — прогресс останется только до закрытия вкладки'); }, 600);
    }

    // Firebase грузится лениво: если в браузере уже есть сохранённый вход —
    // поднимаем SDK сразу, чтобы прогресс синхронизировался без захода в «Аккаунт».
    if (cloudAvailable() && (Cloud.hasPersistedSession() || Cloud.hasPendingRedirect())) ensureCloud();
  }

  init();
})();
