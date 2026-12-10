/* ============================================================
   저장소 — 선생님 계정 · 분기별 데이터(localStorage) · CRUD
   ============================================================ */

const Store = (function () {
  const K = {
    teachers: 'afterschool.v1.teachers',
    session: 'afterschool.v1.session',
    data: id => `afterschool.v1.data.${id}`,
    term: id => `afterschool.v1.term.${id}`
  };

  let teacher = null;   // {id, name, salt, hash, createdAt}
  let db = null;        // {meta, classes, students, certs, lessons, events}
  let term = 'q1';
  let lastTouch = 0;
  const subs = [];

  /* ---------- 기본 유틸 ---------- */
  function readJSON(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch (e) { return fallback; }
  }
  function writeJSON(key, val) {
    try { localStorage.setItem(key, JSON.stringify(val)); } catch (e) { console.warn('저장 실패', e); }
  }

  function emptyDb() {
    return { meta: { seeded: false, updatedAt: 0 }, classes: [], students: [], certs: [], lessons: [], events: [], calc: [] };
  }
  function normalize(raw) {
    const d = Object.assign(emptyDb(), raw || {});
    ['classes', 'students', 'certs', 'lessons', 'events', 'calc'].forEach(k => {
      if (!Array.isArray(d[k])) d[k] = [];
    });
    d.meta = Object.assign({ seeded: false, updatedAt: 0 }, d.meta || {});
    return d;
  }

  function emit(kind) {
    subs.forEach(fn => { try { fn(kind); } catch (e) { console.error(e); } });
  }

  function canSync() {
    /* Sync 는 const 전역 바인딩이라 window.Sync 로는 잡히지 않는다 */
    return !!(teacher && teacher.mode === 'cloud' && typeof Sync !== 'undefined' && Sync && Sync.push);
  }

  /* ---------- 비밀번호 (SHA-256 + salt) ---------- */
  async function hashPw(salt, pw) {
    const text = salt + ':' + pw;
    if (window.crypto && crypto.subtle && crypto.subtle.digest) {
      try {
        const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
        return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, '0')).join('');
      } catch (e) { /* file:// 등에서 막히면 아래 대체 해시 */ }
    }
    let h1 = 0x811c9dc5, h2 = 0x1000193;
    for (let i = 0; i < text.length; i++) {
      h1 = ((h1 ^ text.charCodeAt(i)) * 16777619) >>> 0;
      h2 = (h2 + text.charCodeAt(i) * 131 + (h2 << 5)) >>> 0;
    }
    return 'f' + h1.toString(16).padStart(8, '0') + h2.toString(16).padStart(8, '0');
  }
  function makeSalt() {
    return uid().replace(/-/g, '').slice(0, 16);
  }

  /* ---------- 선생님 계정 ---------- */
  function listTeachers() { return readJSON(K.teachers, []); }
  function findTeacher(name) {
    const n = String(name || '').trim();
    return listTeachers().find(t => t.name === n) || null;
  }
  function findTeacherById(id) { return listTeachers().find(t => t.id === id) || null; }
  function upsertTeacher(t) {
    const all = listTeachers();
    let i = all.findIndex(x => x.id === t.id);
    if (i < 0) i = all.findIndex(x => x.name === t.name && (x.mode || 'demo') === (t.mode || 'demo'));
    if (i >= 0) all[i] = Object.assign({}, all[i], t); else all.push(t);
    writeJSON(K.teachers, all);
    return t;
  }
  async function createTeacher(name, pw, mode) {
    const salt = makeSalt();
    const hash = await hashPw(salt, pw);
    const t = { id: uid(), name: name.trim(), salt, hash, mode: mode || 'demo', createdAt: new Date().toISOString() };
    upsertTeacher(t);
    return t;
  }
  async function verifyTeacher(t, pw) { return (await hashPw(t.salt, pw)) === t.hash; }

  function setSession(id) { writeJSON(K.session, { teacherId: id, at: Date.now() }); }
  function getSession() {
    const s = readJSON(K.session, null);
    if (!s || !s.teacherId) return null;
    return listTeachers().find(t => t.id === s.teacherId) || null;
  }
  function clearSession() {
    try { localStorage.removeItem(K.session); } catch (e) {}
  }

  /* ---------- 분기 목록 · 설정 ----------
     · 처음에는 config.js 의 6분기(1~4분기 · 여름·겨울방학 특강)로 시작하고,
       [+ 분기 추가]로 늘리거나 이름 · 기간 · 인원 · 수강료를 고친 목록은
       as_calc 의 meta 행(term='__meta')에 담아 저장 · 동기화한다. → SQL 재실행 불필요
     · 분기 하나가 갖는 값: 이름 · 짧은 이름 · 연도 · 수강기간 · 전교생 · 학년별 인원 ·
       목표인원 · 전월인원 · 수강료 · 반액 · 월별 인원 */
  const META_TERM = '__meta';
  const META_KIND = 'terms';

  function cfgNum(v, d) {
    const n = Number(v);
    return isFinite(n) ? n : d;
  }
  function pad2(n) { return String(n).padStart(2, '0'); }
  function lastDayOf(y, m) { return new Date(y, m, 0).getDate(); }   /* m: 1~12 */

  /* 월 목록 → 그 달의 1일 ~ 마지막 날 (해가 넘어가는 12월→1월도 처리) */
  function spanFromMonths(year, months) {
    const list = (months || []).filter(m => m >= 1 && m <= 12);
    if (!list.length) return { start: '', end: '' };
    let y = Number(year) || new Date().getFullYear();
    let prev = list[0];
    const marks = [];
    list.forEach((m, i) => {
      if (i > 0 && m < prev) y += 1;
      marks.push({ y, m });
      prev = m;
    });
    const first = marks[0], last = marks[marks.length - 1];
    return {
      start: `${first.y}-${pad2(first.m)}-01`,
      end: `${last.y}-${pad2(last.m)}-${pad2(lastDayOf(last.y, last.m))}`
    };
  }

  /* 수강기간 → 그 안에 걸친 달 목록 [{key:'2026-12', y, m}] */
  function monthsOf(start, end) {
    const a = D.parse(start), b = D.parse(end);
    const out = [];
    if (!a || !b || b < a) return out;
    let y = a.getFullYear(), m = a.getMonth() + 1;
    const ey = b.getFullYear(), em = b.getMonth() + 1;
    let guard = 0;
    while ((y < ey || (y === ey && m <= em)) && guard++ < 36) {
      out.push({ key: `${y}-${pad2(m)}`, y, m });
      m += 1;
      if (m > 12) { m = 1; y += 1; }
    }
    return out;
  }

  function normalizeTerm(t) {
    const src = t || {};
    const def = APP_CONFIG.termDefaults || {};
    const year = String(src.year || APP_CONFIG.year || new Date().getFullYear());
    const g = Array.isArray(src.grades) ? src.grades : [];
    const label = String(src.label == null ? '' : src.label).trim();
    const out = {
      key: String(src.key || '').trim() || 't' + Date.now().toString(36),
      label: label || '분기',
      short: String(src.short == null ? '' : src.short).trim() || label || '분기',
      year,
      start: String(src.start || ''),
      end: String(src.end || ''),
      schoolTotal: Math.max(0, Math.round(cfgNum(src.schoolTotal, 0))),
      grades: [0, 1, 2, 3, 4, 5].map(i => Math.max(0, Math.round(cfgNum(g[i], 0)))),
      target: Math.max(0, Math.round(cfgNum(src.target, 0))),
      prevTotal: Math.max(0, Math.round(cfgNum(src.prevTotal, 0))),
      billMonths: (Array.isArray(src.billMonths) ? src.billMonths : [])
        .map(m => Number(m)).filter(m => m >= 1 && m <= 12),
      fee: Math.max(0, Math.round(cfgNum(src.fee, def.fee || 0))),
      halfFee: Math.max(0, Math.round(cfgNum(src.halfFee, def.halfFee || 0))),
      monthly: (src.monthly && typeof src.monthly === 'object') ? src.monthly : {}
    };
    /* 기간을 비워 두면 기본 분기의 달(1분기 → 3~5월 등)로 넉넉히 채워 둔다 (고칠 수 있음) */
    if (!out.start || !out.end) {
      const base = (APP_CONFIG.terms || []).find(x => x.key === out.key) || {};
      const span = spanFromMonths(year, base.months);
      if (!out.start) out.start = span.start;
      if (!out.end) out.end = span.end;
    }
    return out;
  }

  function defaultTerms() { return (APP_CONFIG.terms || []).map(normalizeTerm); }

  /* 수강료를 받는 달 — 분기에 적어 뒀으면 그것, 아니면 수강기간에 걸친 달 전부 */
  function billMonthsOf(t) {
    const tt = t || termByKey(term) || {};
    const list = Array.isArray(tt.billMonths) ? tt.billMonths : [];
    if (!list.length) return monthsOf(tt.start, tt.end);
    const start = D.parse(tt.start) || D.parse(D.todayISO());
    let y = start.getFullYear();
    let prev = list[0];
    const out = [];
    list.forEach((m, i) => {
      if (i > 0 && m < prev) y += 1;
      out.push({ key: `${y}-${pad2(m)}`, y, m });
      prev = m;
    });
    return out;
  }

  function metaRow(create) {
    if (!db) return null;
    let row = db.calc.find(r => r && r.term === META_TERM);
    if (!row && create) {
      /* 두 기기에서 동시에 만들어도 같은 행이 되도록 선생님 id 를 그대로 쓴다
         (as_calc 는 teacher_id + term 이 유일) */
      row = {
        id: (teacher && teacher.id) ? teacher.id : uid(),
        term: META_TERM,
        payload: { kind: META_KIND, terms: defaultTerms() },
        updated_at: new Date().toISOString()
      };
      db.calc.push(row);
    }
    if (row && (!row.payload || typeof row.payload !== 'object')) row.payload = { kind: META_KIND };
    return row || null;
  }

  function terms() {
    const row = metaRow(false);
    const list = row && row.payload && Array.isArray(row.payload.terms) ? row.payload.terms : null;
    if (list && list.length) return list.map(normalizeTerm);
    return defaultTerms();
  }
  function termByKey(key) { return terms().find(t => t.key === key) || null; }

  function termLabel(key) {
    const t = termByKey(key);
    if (!t) return key;
    const label = String(t.label || '');
    return t.year && label.indexOf(t.year) < 0 ? `${t.year} ${label}` : label;
  }
  function termShort(key) {
    const t = termByKey(key);
    return t ? (t.short || t.label) : key;
  }

  function saveTerms(list) {
    const row = metaRow(true);
    row.payload = row.payload || {};
    row.payload.kind = META_KIND;
    row.payload.terms = (list || []).map(normalizeTerm);
    row.updated_at = new Date().toISOString();
    touch();
    if (canSync()) Sync.push('as_calc', row);
    return row.payload.terms;
  }

  function addTerm(input) {
    const list = terms();
    const src = Object.assign({}, input || {});
    let key = src.key;
    if (!key || list.some(t => t.key === key)) {
      const base = 't' + Date.now().toString(36);
      key = base;
      let n = 2;
      while (list.some(t => t.key === key)) key = base + '-' + (n++);
    }
    const row = normalizeTerm(Object.assign({}, src, { key }));
    if (!row.start || !row.end) {
      const span = spanFromMonths(row.year, src.months || []);
      if (!row.start) row.start = span.start;
      if (!row.end) row.end = span.end;
    }
    list.push(row);
    saveTerms(list);
    return row;
  }

  function updateTerm(key, patch) {
    const list = terms();
    const i = list.findIndex(t => t.key === key);
    if (i < 0) return null;
    const next = normalizeTerm(Object.assign({}, list[i], patch || {}, { key }));
    list[i] = next;
    saveTerms(list);
    return next;
  }

  function moveTerm(key, delta) {
    const list = terms();
    const i = list.findIndex(t => t.key === key);
    const j = i + (delta || 0);
    if (i < 0 || j < 0 || j >= list.length) return false;
    const row = list.splice(i, 1)[0];
    list.splice(j, 0, row);
    saveTerms(list);
    return true;
  }

  function termUsage(key) {
    const ids = new Set(db.students.filter(s => s.term === key).map(s => s.id));
    return {
      classes: db.classes.filter(c => c.term === key).length,
      students: ids.size,
      certs: db.certs.filter(c => ids.has(c.student_id)).length,
      lessons: db.lessons.filter(l => l.term === key).length,
      events: db.events.filter(e => e.term === key).length
    };
  }

  /* 분기 하나를 통째로 지운다 (그 분기의 과정 · 등록생 · 자격증 · 차시 · 일정 · 계산 설정) */
  function deleteTerm(key) {
    const list = terms();
    if (list.length <= 1) return { ok: false, reason: 'last' };
    const i = list.findIndex(t => t.key === key);
    if (i < 0) return { ok: false, reason: 'none' };
    const studentsGone = db.students.filter(s => s.term === key);
    const ids = studentsGone.map(s => s.id);
    const certsGone = db.certs.filter(c => ids.indexOf(c.student_id) >= 0);
    const classesGone = db.classes.filter(c => c.term === key);
    const lessonsGone = db.lessons.filter(l => l.term === key);
    const eventsGone = db.events.filter(e => e.term === key);
    const calcGone = db.calc.filter(r => r.term === key);

    db.students = db.students.filter(s => s.term !== key);
    db.certs = db.certs.filter(c => ids.indexOf(c.student_id) < 0);
    db.classes = db.classes.filter(c => c.term !== key);
    db.lessons = db.lessons.filter(l => l.term !== key);
    db.events = db.events.filter(e => e.term !== key);
    db.calc = db.calc.filter(r => r.term !== key);
    list.splice(i, 1);
    saveTerms(list);
    touch();
    if (canSync()) {
      classesGone.forEach(c => Sync.remove('as_classes', c.id));
      studentsGone.forEach(s => Sync.remove('as_students', s.id));
      certsGone.forEach(c => Sync.remove('as_certs', c.id));
      lessonsGone.forEach(l => Sync.remove('as_lessons', l.id));
      eventsGone.forEach(e => Sync.remove('as_events', e.id));
      calcGone.forEach(r => Sync.remove('as_calc', r.id));
    }
    if (term === key) setTerm((list[0] || {}).key || 'q1');
    return {
      ok: true,
      removed: { classes: classesGone.length, students: studentsGone.length, lessons: lessonsGone.length, events: eventsGone.length }
    };
  }

  function guessTerm(dateStr) {
    const today = String(dateStr || D.todayISO());
    const list = terms();
    const hit = list.find(t => t.start && t.end && today >= t.start && today <= t.end);
    if (hit) return hit.key;
    let best = null, bestDiff = Infinity;
    list.forEach(t => {
      if (!t.start) return;
      const d = Math.abs(D.diff(t.start, today));
      if (d < bestDiff) { bestDiff = d; best = t; }
    });
    return (best || list[0] || {}).key || 'q1';
  }

  /* ---------- 세션 시작 · 종료 ---------- */
  function start(t) {
    teacher = t;
    /* 분기 목록(as_calc meta)을 읽으려면 먼저 db 가 있어야 한다 */
    db = normalize(readJSON(K.data(t.id), null));
    seedIfNeeded();
    const saved = readJSON(K.term(t.id), null);
    term = (saved && terms().some(x => x.key === saved)) ? saved : guessTerm();
    setSession(t.id);
    lastTouch = Date.now();
    emit('start');
  }
  function stop() {
    teacher = null; db = null;
    clearSession();
  }

  function seedIfNeeded() {
    if (!db || db.meta.seeded) return;
    const now = new Date().toISOString();
    APP_CONFIG.terms.forEach(t => {
      APP_CONFIG.defaultClasses.forEach((c, i) => {
        db.classes.push({
          id: uid(), term: t.key, name: c.name, days: c.days,
          start: c.start, end: c.end, color: c.color, sort: i, created_at: now
        });
      });
    });
    db.meta.seeded = true;
    persist();
  }

  function persist() {
    if (!teacher) return;
    db.meta.updatedAt = Date.now();
    lastTouch = Date.now();
    writeJSON(K.data(teacher.id), db);
  }
  function touch(remote) {
    persist();
    if (!remote) emit('change');
  }

  function setTerm(key) {
    term = key;
    if (teacher) writeJSON(K.term(teacher.id), key);
    emit('term');
  }

  /* ---------- 조회 ---------- */
  const currentTerm = () => term;
  const teacherInfo = () => teacher;
  const data = () => db;

  function classes(t) {
    const k = t || term;
    return db.classes.filter(c => c.term === k).sort((a, b) => (a.sort || 0) - (b.sort || 0) || a.name.localeCompare(b.name));
  }
  function findClass(name, t) {
    return classes(t).find(c => c.name === name) || null;
  }
  function students(t) {
    const k = t || term;
    return db.students.filter(s => s.term === k);
  }
  function certsOf(studentId) {
    return db.certs.filter(c => c.student_id === studentId);
  }
  function allCerts(t) {
    const ids = new Set(students(t).map(s => s.id));
    return db.certs.filter(c => ids.has(c.student_id));
  }
  function lessons(t, className) {
    const k = t || term;
    return db.lessons
      .filter(l => l.term === k && (!className || l.class_name === className))
      .sort((a, b) => (a.date || '').localeCompare(b.date || '') || (a.no || 0) - (b.no || 0));
  }
  function events(t) {
    const k = t || term;
    return db.events.filter(e => e.term === k)
      .sort((a, b) => (a.start_date || '').localeCompare(b.start_date || ''));
  }

  /* ---------- 과정 요일 · 시간 ----------
     새 컬럼 없이 `as_classes.days` 한 칸에만 적는다(서버 표 구조 그대로).
       예전 값  '월·수'                          → start/end 를 모든 요일에 공통 적용
       새 값    '월 13:30-14:30 · 수 14:20-15:20' → 요일마다 다른 시간
     · 요일별 시간이 모두 같으면 예전 형식('월·수')으로 저장한다 → 기존 자료와 똑같은 모양.
     · 새 값도 '월' '13:30-14:30' 처럼 토큰이 나뉘어 있어 예전 버전이 읽어도 요일은 그대로 잡힌다. */
  const WD = ['월', '화', '수', '목', '금', '토'];

  function hhmm(v) {
    const m = /^(\d{1,2})\s*:\s*(\d{2})/.exec(String(v == null ? '' : v).trim());
    if (!m) return '';
    const h = Math.min(23, Math.max(0, Number(m[1])));
    return `${String(h).padStart(2, '0')}:${m[2]}`;
  }

  function decodeSchedule(text, start, end) {
    const baseS = hhmm(start) || '13:30';
    const baseE = hhmm(end) || '15:00';
    const out = [];
    const re = /([월화수목금토])\s*(?:(\d{1,2}\s*:\s*\d{2})\s*[-~–—]\s*(\d{1,2}\s*:\s*\d{2}))?/g;
    const raw = String(text || '');
    let m;
    while ((m = re.exec(raw)) !== null) {
      const dow = m[1];
      if (out.some(x => x.dow === dow)) continue;
      out.push({ dow, s: hhmm(m[2]) || baseS, e: hhmm(m[3]) || baseE });
    }
    return out.sort((a, b) => WD.indexOf(a.dow) - WD.indexOf(b.dow));
  }

  function encodeSchedule(list, fallbackS, fallbackE) {
    const baseS = hhmm(fallbackS) || '13:30';
    const baseE = hhmm(fallbackE) || '15:00';
    const clean = [];
    (list || []).forEach(it => {
      const dow = String((it && it.dow) || '').trim();
      if (WD.indexOf(dow) < 0 || clean.some(x => x.dow === dow)) return;
      clean.push({ dow, s: hhmm(it.s) || baseS, e: hhmm(it.e) || baseE });
    });
    clean.sort((a, b) => WD.indexOf(a.dow) - WD.indexOf(b.dow));
    if (!clean.length) return { days: '', start: baseS, end: baseE };
    const s0 = clean[0].s, e0 = clean[0].e;
    const same = clean.every(x => x.s === s0 && x.e === e0);
    return {
      days: same ? clean.map(x => x.dow).join('·') : clean.map(x => `${x.dow} ${x.s}-${x.e}`).join(' · '),
      start: s0, end: e0
    };
  }

  function classSchedule(c) { return c ? decodeSchedule(c.days, c.start, c.end) : []; }
  function classDays(c) { return classSchedule(c).map(x => x.dow); }

  /* 날짜(YYYY-MM-DD) 또는 요일('월')로 그날의 수업 시간을 고른다 */
  function classTimeFor(c, when) {
    const w = String(when || '');
    const dow = w.length > 2 ? D.dowName(w) : w;
    const hit = classSchedule(c).find(x => x.dow === dow);
    if (hit) return { s: hit.s, e: hit.e };
    return { s: hhmm(c && c.start) || '13:30', e: hhmm(c && c.end) || '15:00' };
  }

  /* 읽기 좋은 한 줄: '월·수 13:30–15:00' 또는 '월 13:30–14:30 · 수 14:20–15:20' */
  function classTimeText(c, sep) {
    if (!c) return '';
    const list = classSchedule(c);
    if (!list.length) {
      const s = hhmm(c.start), e = hhmm(c.end);
      return s || e ? `${s}–${e}` : '';
    }
    const s0 = list[0].s, e0 = list[0].e;
    if (list.every(x => x.s === s0 && x.e === e0)) return `${list.map(x => x.dow).join('·')} ${s0}–${e0}`;
    return list.map(x => `${x.dow} ${x.s}–${x.e}`).join(sep || ' · ');
  }

  /* 좁은 자리에 쓰는 짧은 형태: '월·수 13:30–15:00' / '월 13:30 · 수 14:20' */
  function classTimeBrief(c) {
    if (!c) return '';
    const list = classSchedule(c);
    if (!list.length) return `${hhmm(c.start)}–${hhmm(c.end)}`;
    const s0 = list[0].s, e0 = list[0].e;
    if (list.every(x => x.s === s0 && x.e === e0)) return `${list.map(x => x.dow).join('·')} ${s0}–${e0}`;
    return list.map(x => `${x.dow} ${x.s}`).join(' · ');
  }

  /* 요일마다 시간이 다른가 */
  function classTimeVaried(c) {
    const list = classSchedule(c);
    if (list.length < 2) return false;
    const s0 = list[0].s, e0 = list[0].e;
    return !list.every(x => x.s === s0 && x.e === e0);
  }

  /* ---------- 학생 부가 정보 (학년 · 반 · 번호 · 하교 후 이동장소 · 신규/재수강) ----------
     새 컬럼 없이 `as_students.memo` 한 칸에 직렬화한다.
       예전 값: '하교 15:40'                                → 메모 그대로
       v1.2    : '⟦3-2|15|돌봄교실|retake⟧ 하교 15:40'      → 학년반이 한 칸
       v1.3    : '⟦3|2|15|돌봄교실|retake⟧ 하교 15:40'      → 학년 · 반 분리 (+ 연결ID는 6번째)
     · 부가 정보가 모두 비어 있고 신규이면 예전처럼 메모만 적는다(기존 자료와 동일).
     · v1.2의 '3-2' · '3학년 2반'은 읽을 때 학년=3 · 반=2로 자연스럽게 나눈다.
     · 이미 부가 정보가 들어 있는 메모를 그대로 받으면 그대로 보존된다. */
  const EXT_OPEN = '⟦';
  const EXT_CLOSE = '⟧';

  function cleanCell(v, max) {
    return String(v == null ? '' : v)
      .replace(/[⟦⟧|]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, max || 24);
  }

  /* '3-2' · '3학년 2반' · '3/2' 처럼 붙어 있는 학년·반을 나눈다 (v1.2 자료 호환) */
  function splitGradeBan(v) {
    const s = String(v == null ? '' : v).replace(/\s+/g, ' ').trim();
    if (!s) return { grade: '', ban: '' };
    let m = /^(\d{1,2})\s*학년\s*(\d{1,2})\s*반?$/.exec(s);
    if (m) return { grade: m[1], ban: m[2] };
    m = /^(\d{1,2})\s*[-–—~\/·,.]+\s*(\d{1,2})\s*반?$/.exec(s);
    if (m) return { grade: m[1], ban: m[2] };
    m = /^(\d{1,2})\s*학년$/.exec(s);
    if (m) return { grade: m[1], ban: '' };
    m = /^(\d{1,2})\s*반$/.exec(s);
    if (m) return { grade: '', ban: m[1] };
    return { grade: s, ban: '' };
  }

  function studentInfo(s) {
    const raw = String((s && s.memo) || '');
    const info = {
      grade: '', ban: '', no: '', place: '', kind: 'new', link: '',
      sib: '', dbl: '', rereg: '', adv: '', note: '', memo: raw
    };
    if (raw.charAt(0) === EXT_OPEN) {
      const end = raw.indexOf(EXT_CLOSE);
      if (end > 0) {
        const parts = raw.slice(1, end).split('|').map(x => String(x).trim());
        if (parts.length === 4) {
          /* v1.2 이전: 학년반이 한 칸 → 학년 · 반으로 나눠 읽는다 */
          const gb = splitGradeBan(parts[0]);
          info.grade = gb.grade;
          info.ban = gb.ban;
          info.no = parts[1];
          info.place = parts[2];
          info.kind = parts[3] === 'retake' ? 'retake' : 'new';
          info.memo = raw.slice(end + 1).trim();
        } else if (parts.length >= 5) {
          /* v1.3: 학년 | 반 | 번호 | 하교 후 | 구분 ( | 연결ID | 형제 | 이중수강 | 재등록 | 심화 | 특이사항 ) */
          const gb = parts[1] ? { grade: parts[0], ban: parts[1] } : splitGradeBan(parts[0]);
          info.grade = gb.grade;
          info.ban = String(gb.ban || '').replace(/반$/, '');
          info.no = parts[2] || '';
          info.place = parts[3] || '';
          info.kind = parts[4] === 'retake' ? 'retake' : 'new';
          info.link = parts[5] || '';
          info.sib = parts[6] || '';
          info.dbl = parts[7] || '';
          info.rereg = parts[8] || '';
          info.adv = parts[9] || '';
          info.note = parts[10] || '';
          info.memo = raw.slice(end + 1).trim();
        }
      }
    }
    return info;
  }

  function studentMemo(input) {
    const src = input || {};
    /* ban 을 넘기지 않는 예전 호출은 grade 한 칸('3-2')을 그대로 받아 나눈다 */
    const gb = src.ban == null ? splitGradeBan(src.grade) : { grade: src.grade, ban: String(src.ban).replace(/반$/, '') };
    const grade = cleanCell(gb.grade, 4);
    const ban = cleanCell(gb.ban, 4);
    const no = cleanCell(src.no, 6);
    const place = cleanCell(src.place, 24);
    const kind = src.kind === 'retake' ? 'retake' : 'new';
    const link = String(src.link || '').replace(/[⟦⟧|]/g, '').trim().slice(0, 40);
    const memo = String(src.memo == null ? '' : src.memo).replace(/[\r\n]+/g, ' ').trim();
    /* v1.4: 형제여부 · 이중수강 · 재등록 · 심화신청여부 · 특이사항 (뒤에서부터 빈 값은 띄지 않는다) */
    const extras = [
      cleanCell(src.sib, 18), cleanCell(src.dbl, 12),
      cleanCell(src.rereg, 12), cleanCell(src.adv, 12), cleanCell(src.note, 40)
    ];
    while (extras.length && !extras[extras.length - 1]) extras.pop();
    if (!grade && !ban && !no && !place && kind === 'new' && !link && !extras.length) return memo;
    const parts = [grade, ban, no, place, kind];
    if (link || extras.length) parts.push(link);
    extras.forEach(v => parts.push(v));
    return EXT_OPEN + parts.join('|') + EXT_CLOSE + (memo ? ' ' + memo : '');
  }

  /* 읽어 둔 부가 정보를 그대로 다시 메모 문자열로 (값 하나만 바꿀 때) */
  function memoFrom(info, over) {
    const i = info || {};
    return studentMemo(Object.assign({
      grade: i.grade, ban: i.ban, no: i.no, place: i.place, kind: i.kind, link: i.link,
      sib: i.sib, dbl: i.dbl, rereg: i.rereg, adv: i.adv, note: i.note, memo: i.memo
    }, over || {}));
  }

  /* ---------- 학생 ---------- */
  function addStudent(input) {
    const row = {
      id: uid(),
      term: input.term || term,
      class_name: input.class_name || (classes(input.term || term)[0] || {}).name || '미지정',
      name: (input.name || '').trim(),
      phone: input.phone || '',
      memo: studentMemo(input),
      reg_date: input.reg_date || D.todayISO(),
      status: input.status || 'active',
      cancel_date: input.cancel_date || null,
      created_at: new Date().toISOString()
    };
    db.students.push(row);
    touch();
    if (canSync()) Sync.push('as_students', row);
    return row;
  }
  function updateStudent(id, patch) {
    const s = db.students.find(x => x.id === id);
    if (!s) return null;
    const p = Object.assign({}, patch);
    ['grade', 'ban', 'no', 'place', 'kind', 'link', 'schedule'].forEach(k => delete p[k]);
    Object.assign(s, p);
    if (s.status !== 'cancel') s.cancel_date = null;
    touch();
    if (canSync()) Sync.push('as_students', s);
    return s;
  }
  function deleteStudent(id) {
    db.students = db.students.filter(s => s.id !== id);
    const gone = db.certs.filter(c => c.student_id === id).map(c => c.id);
    db.certs = db.certs.filter(c => c.student_id !== id);
    touch();
    if (canSync()) { Sync.remove('as_students', id); gone.forEach(cid => Sync.remove('as_certs', cid)); }
  }

  /* ---------- 자격증 ---------- */
  function addCert(input) {
    const row = {
      id: uid(),
      student_id: input.student_id,
      subject: (input.subject || '').trim(),
      grade: (input.grade || '').trim(),
      acquired_on: input.acquired_on || null,
      status: input.status || 'done',
      created_at: new Date().toISOString()
    };
    db.certs.push(row);
    touch();
    if (canSync()) Sync.push('as_certs', row);
    return row;
  }
  function updateCert(id, patch) {
    const c = db.certs.find(x => x.id === id);
    if (!c) return null;
    Object.assign(c, patch);
    touch();
    if (canSync()) Sync.push('as_certs', c);
    return c;
  }
  function deleteCert(id) {
    db.certs = db.certs.filter(c => c.id !== id);
    touch();
    if (canSync()) Sync.remove('as_certs', id);
  }

  /* ---------- 수업 차시 ---------- */
  function addLesson(input) {
    const cls = findClass(input.class_name);
    const row = {
      id: uid(),
      term,
      class_name: input.class_name,
      no: input.no == null ? null : Number(input.no),
      date: input.date,
      kind: input.kind || 'reg',
      content: input.content || '',
      start_time: input.start_time || (cls ? classTimeFor(cls, input.date).s : ''),
      end_time: input.end_time || (cls ? classTimeFor(cls, input.date).e : ''),
      created_at: new Date().toISOString()
    };
    db.lessons.push(row);
    touch();
    if (canSync()) Sync.push('as_lessons', row);
    return row;
  }
  function updateLesson(id, patch) {
    const l = db.lessons.find(x => x.id === id);
    if (!l) return null;
    Object.assign(l, patch);
    if (l.no != null) l.no = Number(l.no);
    touch();
    if (canSync()) Sync.push('as_lessons', l);
    return l;
  }
  function deleteLesson(id) {
    db.lessons = db.lessons.filter(l => l.id !== id);
    touch();
    if (canSync()) Sync.remove('as_lessons', id);
  }

  /* ---------- 일정 (시험 · 교육기간 · 기타) ---------- */
  function addEvent(input) {
    const row = {
      id: uid(),
      term,
      kind: input.kind || 'etc',
      title: (input.title || '').trim(),
      start_date: input.start_date,
      end_date: input.end_date || input.start_date,
      memo: input.memo || '',
      created_at: new Date().toISOString()
    };
    db.events.push(row);
    touch();
    if (canSync()) Sync.push('as_events', row);
    return row;
  }
  function updateEvent(id, patch) {
    const e = db.events.find(x => x.id === id);
    if (!e) return null;
    Object.assign(e, patch);
    if (!e.end_date) e.end_date = e.start_date;
    touch();
    if (canSync()) Sync.push('as_events', e);
    return e;
  }
  function deleteEvent(id) {
    db.events = db.events.filter(e => e.id !== id);
    touch();
    if (canSync()) Sync.remove('as_events', id);
  }

  /* ---------- 과정(반) ---------- */
  function addClass(input) {
    const enc = input.schedule
      ? encodeSchedule(input.schedule, input.start, input.end)
      : { days: String(input.days || '').trim(), start: hhmm(input.start) || '13:30', end: hhmm(input.end) || '15:00' };
    /* term 을 넘기면 그 분기에 만든다 (다음 분기 과정 자동 생성용) */
    const target = input.term || term;
    const inTerm = classes(target);
    const row = {
      id: uid(),
      term: target,
      name: (input.name || '').trim(),
      days: enc.days,
      start: enc.start,
      end: enc.end,
      color: input.color || ['a', 'b', 'c'][inTerm.length % 3],
      sort: inTerm.length,
      created_at: new Date().toISOString()
    };
    db.classes.push(row);
    touch();
    if (canSync()) Sync.push('as_classes', row);
    return row;
  }
  function updateClass(id, patch) {
    const c = db.classes.find(x => x.id === id);
    if (!c) return null;
    const oldName = c.name;
    const p = Object.assign({}, patch);
    if (p.schedule) {
      const enc = encodeSchedule(p.schedule, p.start, p.end);
      p.days = enc.days;
      p.start = enc.start;
      p.end = enc.end;
    }
    delete p.schedule;
    Object.assign(c, p);
    if (patch.name && patch.name !== oldName) {
      db.students.forEach(s => { if (s.term === c.term && s.class_name === oldName) { s.class_name = c.name; Sync.push('as_students', s); } });
      db.lessons.forEach(l => { if (l.term === c.term && l.class_name === oldName) { l.class_name = c.name; Sync.push('as_lessons', l); } });
      /* 차시 자동 계산 설정도 새 이름으로 옮긴다 */
      const crow = db.calc.find(r => r.term === c.term);
      if (crow && crow.payload && crow.payload.classes && crow.payload.classes[oldName]) {
        crow.payload.classes[c.name] = crow.payload.classes[oldName];
        delete crow.payload.classes[oldName];
        if (canSync()) Sync.push('as_calc', crow);
      }
      /* 과정 부가 정보(정원 · 구분 · 예산변동)도 새 이름으로 */
      if (crow && crow.payload && crow.payload.cmeta && crow.payload.cmeta[oldName]) {
        crow.payload.cmeta[c.name] = crow.payload.cmeta[oldName];
        delete crow.payload.cmeta[oldName];
        if (canSync()) Sync.push('as_calc', crow);
      }
    }
    touch();
    if (canSync()) Sync.push('as_classes', c);
    return c;
  }
  function deleteClass(id) {
    const c = db.classes.find(x => x.id === id);
    if (!c) return;
    const victims = db.students.filter(s => s.term === c.term && s.class_name === c.name);
    const victimIds = new Set(victims.map(s => s.id));
    db.students = db.students.filter(s => !victimIds.has(s.id));
    db.certs = db.certs.filter(x => !victimIds.has(x.student_id));
    db.lessons = db.lessons.filter(l => !(l.term === c.term && l.class_name === c.name));
    db.classes = db.classes.filter(x => x.id !== id);
    const crow = db.calc.find(r => r.term === c.term);
    if (crow && crow.payload && crow.payload.classes) {
      delete crow.payload.classes[c.name];
      if (crow.payload.cmeta) delete crow.payload.cmeta[c.name];
      if (canSync()) Sync.push('as_calc', crow);
    }
    touch();
    if (canSync()) { Sync.remove('as_classes', id); victims.forEach(s => Sync.remove('as_students', s.id)); }
  }

  /* ---------- 차시 자동 계산 설정 (분기 공통 기간 · 휴강일 · 반별 요일/차시) ---------- */
  function calcRow(t) {
    const k = t || term;
    let row = db.calc.find(r => r.term === k);
    if (!row) { row = { id: uid(), term: k, payload: {} }; db.calc.push(row); }
    if (!row.payload || typeof row.payload !== 'object') row.payload = {};
    const p = row.payload;
    if (!Array.isArray(p.offs)) p.offs = [];
    if (!p.classes || typeof p.classes !== 'object') p.classes = {};
    if (typeof p.start !== 'string') p.start = p.start ? String(p.start) : '';
    if (typeof p.end !== 'string') p.end = p.end ? String(p.end) : '';
    return row;
  }
  function calcOf(t) { return calcRow(t).payload; }
  function saveCalc() {
    const row = calcRow();
    row.updated_at = new Date().toISOString();
    touch();
    if (canSync()) Sync.push('as_calc', row);
    return row;
  }

  /* ---------- 과정 부가 정보 (정원 · 정규/자격 · 예산변동) ----------
     as_classes 에 새 열을 만들지 않고, 그 분기의 차시 설정 행(payload.cmeta)에 함께 담는다.
     → 서버 표 구조 그대로, SQL 재실행 없이 동기화된다. */
  function classMeta(name, t) {
    const row = calcRow(t);
    const map = (row.payload.cmeta && typeof row.payload.cmeta === 'object') ? row.payload.cmeta : {};
    const m = map[name] || {};
    const defSeats = (APP_CONFIG.termDefaults || {}).seats || 36;
    return {
      seats: Math.max(0, Math.round(cfgNum(m.seats, defSeats))),
      kind: m.kind === 'qual' ? 'qual' : 'reg',
      budget: Math.round(cfgNum(m.budget, 0))
    };
  }
  function setClassMeta(name, patch, t) {
    if (!name) return null;
    const row = calcRow(t);
    if (!row.payload.cmeta || typeof row.payload.cmeta !== 'object') row.payload.cmeta = {};
    const cur = row.payload.cmeta[name] || {};
    row.payload.cmeta[name] = Object.assign({}, cur, patch || {});
    row.updated_at = new Date().toISOString();
    touch();
    if (canSync()) Sync.push('as_calc', row);
    return classMeta(name, t);
  }

  /* ---------- 분기 순서 · 과정 복사 · 다음 분기 등록 ----------
     분기 순서는 지금 쓰는 분기 목록(분기 관리에서 늘리고 순서를 바꿀 수 있다) 그대로다. */

  function previousTerm(key) {
    const list = terms().map(t => t.key);
    const i = list.indexOf(key || term);
    return i > 0 ? list[i - 1] : null;
  }
  function nextTerm(key) {
    const list = terms().map(t => t.key);
    const i = list.indexOf(key || term);
    return i >= 0 && i < list.length - 1 ? list[i + 1] : null;
  }

  /* 다른 분기의 과정을 이번 분기로 복사 (요일별 시간까지 그대로) */
  function copyClasses(fromTerm, names, mode) {
    const src = classes(fromTerm).filter(c => !names || !names.length || names.indexOf(c.name) >= 0);
    const taken = new Set(classes().map(c => c.name));
    const out = { added: 0, skipped: 0, names: [] };
    src.forEach(c => {
      let name = c.name;
      if (taken.has(name)) {
        if (mode !== 'rename') { out.skipped++; return; }
        let n = 2;
        while (taken.has(`${c.name} (${n})`) && n < 99) n++;
        name = `${c.name} (${n})`;
      }
      addClass({ name, days: c.days, start: c.start, end: c.end, color: c.color });
      taken.add(name);
      out.names.push(name);
      out.added++;
    });
    return out;
  }

  /* 선택한 학생을 다른 분기로 등록(이월) — 재수강 표시 · 새 등록일
     · 중복 판정은 '이름 + 번호 + 과정(반)' 기준이다. 두 과정을 듣는(이중수강) 학생은
       과정마다 따로 이월되어 두 과정 모두 다음 분기에 등록된다. */
  function enrollToTerm(opts) {
    const o = opts || {};
    const toTerm = o.toTerm || nextTerm(term);
    const regDate = o.reg_date || D.todayISO();
    const items = Array.isArray(o.items) ? o.items : [];
    const exist = students(toTerm);
    const seen = new Set(exist.map(s => s.name + '|' + digits(s.phone) + '|' + s.class_name));
    const out = { added: 0, skipped: [], term: toTerm };
    items.forEach(it => {
      const src = db.students.find(s => s.id === (it && it.id));
      if (!src) return;
      const clsName = it.class_name || src.class_name;
      const key = src.name + '|' + digits(src.phone) + '|' + clsName;
      if (seen.has(key)) {
        out.skipped.push(src.name);
        return;
      }
      const info = studentInfo(src);
      addStudent({
        term: toTerm, name: src.name, phone: src.phone, class_name: clsName,
        reg_date: regDate, status: 'active',
        grade: info.grade, ban: info.ban, no: info.no, place: info.place, kind: 'retake',
        link: src.id, memo: info.memo,
        sib: info.sib, dbl: info.dbl, rereg: info.rereg, adv: info.adv, note: info.note
      });
      seen.add(key);
      out.added++;
    });
    return out;
  }

  /* 지난 분기 명단을 이번 분기로 복사 — 과정(반)까지 같을 때만 이미 등록으로 본다.
     이중수강 학생은 두 과정 모두 넘어오고, 자격증 기록은 그 학생 첫 줄에만 한 번 복사한다. */
  function copyFromPrevious() {
    const prev = previousTerm(term);
    if (!prev) return { added: 0, prev: null };
    const src = students(prev);
    if (!src.length) return { added: 0, prev };
    const exist = new Set(students(term).map(s => (s.name + '|' + digits(s.phone) + '|' + s.class_name)));
    const certCopied = new Set();
    let added = 0;
    src.forEach(s => {
      const clsName = findClass(s.class_name, term) ? s.class_name : (classes()[0] || {}).name;
      const key = s.name + '|' + digits(s.phone) + '|' + clsName;
      if (exist.has(key)) return;
      const info = studentInfo(s);
      const row = addStudent({
        name: s.name, phone: s.phone, memo: info.memo,
        grade: info.grade, ban: info.ban, no: info.no, place: info.place, kind: 'retake',
        sib: info.sib, dbl: info.dbl, rereg: info.rereg, adv: info.adv, note: info.note,
        class_name: clsName,
        reg_date: D.todayISO(), status: 'active'
      });
      const pkey = s.name + '|' + digits(s.phone);
      if (!certCopied.has(pkey)) {
        certCopied.add(pkey);
        certsOf(s.id).forEach(c => addCert({
          student_id: row.id, subject: c.subject, grade: c.grade, acquired_on: c.acquired_on, status: c.status
        }));
      }
      exist.add(key);
      added++;
    });
    return { added, prev };
  }

  /* ---------- 재수강 체크 → 다음 분기 자동 등록 ----------
     · 분기 목록에서 바로 다음 분기로 올린다 (여름·겨울방학 특강도 자기 자리에 있다).
       마지막 분기면 다음 분기가 없으므로 [분기 관리 → + 분기 추가]로 먼저 만들어 달라고 알린다.
     · 다음 분기에 같은 과정(반)이 없으면 요일·요일별 시간·색을 그대로 만들어 준다.
     · 이미 등록되어 있으면(이름+전화번호 · 이름+학년/반 · 연결 ID) 새로 만들지 않는다. */
  function autoNextTerm(key) {
    const k = key || term;
    const nxt = nextTerm(k);
    return { key: nxt || null, from: k, wraps: false };
  }
  function autoNextLabel(res) {
    const r = res || autoNextTerm(term);
    return r.key ? termLabel(r.key) : '다음 분기 없음';
  }

  /* 다음 분기에 같은 이름의 과정이 없으면 이번 분기 과정 그대로 만든다 */
  function ensureClassInTerm(key, src) {
    const list = classes(key);
    if (!src) return list.length ? { cls: list[0], created: false } : null;
    const hit = list.find(c => c.name === src.name);
    if (hit) return { cls: hit, created: false };
    const row = addClass({ term: key, name: src.name, days: src.days, start: src.start, end: src.end, color: src.color });
    return { cls: row, created: true };
  }

  /* ============================================================
     이중수강 — 같은 학생이 이번 분기에 서로 다른 과정(반)을 2개 이상 듣는 경우
     ------------------------------------------------------------
     · 과정(반)이 다르면 등록은 되지만, 명단 · 엑셀에는 '이중수강'으로 표시한다.
     · 같은 학생: 이름이 같고, 둘 다 번호가 있으면 번호가 같을 때,
                  둘 다 번호가 없으면 학년 · 반이 같을 때.
     · 취소(status='cancel')된 등록은 세지 않는다.
     ============================================================ */

  /* 같은 학생인가 (이중수강 판정용 — 번호가 없으면 학년·반까지 같아야 한다) */
  function sameStudent(a, b) {
    if (!a || !b || !a.name || !b.name || a.name !== b.name) return false;
    const pa = digits(a.phone), pb = digits(b.phone);
    if (pa || pb) return !!pa && !!pb && pa === pb;
    const ia = studentInfo(a), ib = studentInfo(b);
    if (!ia.grade && !ia.ban && !ib.grade && !ib.ban) return false;
    return ia.grade === ib.grade && ia.ban === ib.ban;
  }

  /* 같은 학생을 묶는 열쇠 — 번호가 없고 학년·반도 없으면 한 사람으로 묶지 않는다 */
  function doubleKey(s) {
    if (!s || !s.name) return '';
    const p = digits(s.phone);
    if (p) return 'p|' + s.name + '|' + p;
    const i = studentInfo(s);
    if (i.grade || i.ban) return 'g|' + s.name + '|' + i.grade + '|' + i.ban;
    return 'i|' + s.id;
  }

  /* 분기 전체 이중수강 표 — { 학생id: { auto, classes:[과정…], others:[다른 과정…] } } */
  function doubleMap(t) {
    const k = t || term;
    const groups = {};
    students(k).forEach(s => {
      if ((s.status || 'active') === 'cancel' || !s.name) return;
      const key = doubleKey(s);
      (groups[key] = groups[key] || []).push(s);
    });
    const out = {};
    Object.keys(groups).forEach(key => {
      const g = groups[key];
      const names = [];
      g.forEach(s => { if (s.class_name && names.indexOf(s.class_name) < 0) names.push(s.class_name); });
      if (names.length < 2) return;
      g.forEach(s => {
        out[s.id] = {
          auto: true,
          classes: names.slice(),
          others: names.filter(n => n !== s.class_name)
        };
      });
    });
    return out;
  }

  /* 한 학생의 이중수강 상태 — 수동 입력(info.dbl)이 있으면 그것도 인정한다 */
  function doubleOf(s, map) {
    if (!s) return { on: false, auto: false, manual: false, classes: [], others: [] };
    const info = studentInfo(s);
    const manual = !!String(info.dbl || '').trim();
    const hit = (map || doubleMap(s.term || term))[s.id] || null;
    const auto = !!(hit && hit.auto);
    return {
      on: auto || manual,
      auto, manual,
      classes: hit ? hit.classes.slice() : (s.class_name ? [s.class_name] : []),
      others: hit ? hit.others.slice() : []
    };
  }

  /* 같은 사람으로 보는가 — 이름이 같고 전화번호(또는 전화번호가 없으면 학년·반, 과정)가 같으면 같은 사람 */
  function samePerson(a, b) {
    if (!a || !b || a.name !== b.name) return false;
    const pa = digits(a.phone), pb = digits(b.phone);
    if (pa && pb) return pa === pb;
    const ia = studentInfo(a), ib = studentInfo(b);
    if (ia.grade && ib.grade && ia.grade === ib.grade && ia.ban === ib.ban) return true;
    return a.class_name === b.class_name;
  }

  /* 이 학생이 다음 분기에 등록되어 있는지 — 과정(반)까지 같아야 그 줄로 본다 */
  function nextEnrollmentOf(src) {
    if (!src) return { term: null, label: '', row: null };
    const to = autoNextTerm(src.term || term);
    if (!to.key) return { term: null, label: autoNextLabel(to), row: null };
    const row = students(to.key).find(t => {
      if (t.id === src.id) return false;
      const i = studentInfo(t);
      if (i.link && i.link === src.id) return true;
      return t.class_name === src.class_name && samePerson(t, src);
    });
    return { term: to.key, label: autoNextLabel(to), row: row || null };
  }

  /* 학생을 다음 분기에 재수강으로 자동 등록 (이미 있으면 그대로 두고 알린다) */
  function autoEnrollNext(srcOrId, opts) {
    const o = opts || {};
    const src = typeof srcOrId === 'string' ? db.students.find(x => x.id === srcOrId) : srcOrId;
    if (!src) return { ok: false, reason: 'no-student' };
    const from = src.term || term;
    const to = autoNextTerm(from);
    const label = autoNextLabel(to);
    if (!to.key) return { ok: false, reason: 'no-next-term', term: null, label, name: src.name };
    const found = nextEnrollmentOf(src);
    if (found.row) {
      /* 중복 생성 대신, 있던 학생의 구분만 재수강으로 맞춘다 */
      const fi = studentInfo(found.row);
      if (fi.kind !== 'retake') {
        updateStudent(found.row.id, {
          memo: memoFrom(fi, { kind: 'retake', link: fi.link || src.id })
        });
      }
      return { ok: true, dup: true, term: to.key, label, className: found.row.class_name, name: src.name };
    }
    const srcCls = findClass(src.class_name, from) || classes(from)[0];
    if (!srcCls) return { ok: false, reason: 'no-class', term: to.key, label, name: src.name };
    const made = ensureClassInTerm(to.key, srcCls);
    const info = studentInfo(src);
    const row = addStudent({
      term: to.key, name: src.name, phone: src.phone, class_name: made.cls.name,
      reg_date: o.reg_date || D.todayISO(), status: 'active',
      grade: info.grade, ban: info.ban, no: info.no, place: info.place,
      kind: 'retake', link: src.id, memo: info.memo,
      sib: info.sib, dbl: info.dbl, rereg: info.rereg, adv: info.adv, note: info.note
    });
    return {
      ok: true, dup: false, term: to.key, label, className: made.cls.name,
      classCreated: !!made.created, name: src.name, row
    };
  }

  /* ---------- 서버 데이터 반영 ---------- */
  let pendingRemote = null;
  function applyRemote(payload) {
    if (!db) return false;
    // 방금 내가 저장한 직후라면 잠깐 미룬다 (내 입력이 되돌아 덮이지 않도록)
    if (Date.now() - lastTouch < 1800) {
      pendingRemote = payload;
      setTimeout(() => {
        if (pendingRemote) { const p = pendingRemote; pendingRemote = null; applyRemote(p); }
      }, 2200);
      return false;
    }
    db.classes = payload.classes || [];
    db.students = payload.students || [];
    db.certs = payload.certs || [];
    db.lessons = payload.lessons || [];
    db.events = payload.events || [];
    db.calc = payload.calc || [];
    db.meta.seeded = true;
    persist();
    emit('remote');
    return true;
  }
  function replaceAll(payload) { return applyRemote(payload); }

  function localPayload() {
    return {
      classes: db.classes, students: db.students,
      certs: db.certs, lessons: db.lessons, events: db.events,
      calc: db.calc
    };
  }
  function isEmpty() {
    return !db.students.length && !db.lessons.length && !db.events.length && !db.certs.length &&
      !db.calc.some(r => r && r.payload && ((r.payload.offs || []).length || Object.keys(r.payload.classes || {}).length));
  }

  function subscribe(fn) { subs.push(fn); return () => { const i = subs.indexOf(fn); if (i >= 0) subs.splice(i, 1); }; }

  return {
    // 계정
    listTeachers, findTeacher, findTeacherById, upsertTeacher, createTeacher, verifyTeacher, hashPw,
    setSession, getSession, clearSession,
    // 세션
    start, stop, teacherInfo, data,
    // 분기
    terms, termLabel, termShort, guessTerm, currentTerm, setTerm,
    termByKey, addTerm, updateTerm, moveTerm, deleteTerm, termUsage, monthsOf, spanFromMonths, billMonthsOf,
    // 조회
    classes, findClass, students, certsOf, allCerts, lessons, events,
    // 과정 요일 · 시간 · 학생 부가 정보
    classSchedule, classDays, classTimeFor, classTimeText, classTimeBrief, classTimeVaried,
    studentInfo, studentMemo, memoFrom, encodeSchedule,
    // 과정 부가 정보 (정원 · 정규/자격 · 예산변동)
    classMeta, setClassMeta,
    // 학생
    addStudent, updateStudent, deleteStudent,
    // 이중수강 (같은 학생 · 다른 과정)
    sameStudent, doubleMap, doubleOf,
    // 자격증
    addCert, updateCert, deleteCert,
    // 차시
    addLesson, updateLesson, deleteLesson,
    // 일정
    addEvent, updateEvent, deleteEvent,
    // 과정
    addClass, updateClass, deleteClass,
    // 차시 자동 계산
    calcOf, saveCalc,
    // 기타
    previousTerm, nextTerm, copyClasses, enrollToTerm, copyFromPrevious,
    splitGradeBan, autoNextTerm, autoNextLabel, autoEnrollNext, nextEnrollmentOf,
    replaceAll, applyRemote, localPayload, isEmpty,
    touch, subscribe, seedIfNeeded
  };
})();
