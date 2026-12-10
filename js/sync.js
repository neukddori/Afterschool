/* ============================================================
   Supabase 동기화 — 실시간 구독 + 저장/불러오기
   (테이블이 아직 없으면 조용히 로컬 저장 모드로 동작)
   ============================================================ */

const Sync = (function () {
  const TABLES = ['as_classes', 'as_students', 'as_certs', 'as_lessons', 'as_events', 'as_calc'];
  const RETRY_MS = 5 * 60 * 1000;   // 서버가 준비되지 않았을 때 재시도 간격

  /* 이미 실행해 둔 표의 컬럼만 올린다.
     (학년반 · 번호 · 이동장소 · 요일별 시간 같은 새 정보는 기존 컬럼에 직렬화해 두므로
      여기에 없는 열이 섞여 서버가 ‘column does not exist’로 거절하는 일이 없다) */
  const COLUMNS = {
    as_classes: ['id', 'term', 'name', 'days', 'start', 'end', 'color', 'sort', 'created_at'],
    as_students: ['id', 'term', 'class_name', 'name', 'phone', 'memo', 'reg_date', 'status', 'cancel_date', 'created_at'],
    as_certs: ['id', 'student_id', 'subject', 'grade', 'acquired_on', 'status', 'created_at'],
    as_lessons: ['id', 'term', 'class_name', 'no', 'date', 'kind', 'content', 'start_time', 'end_time', 'created_at'],
    as_events: ['id', 'term', 'kind', 'title', 'start_date', 'end_date', 'memo', 'created_at'],
    as_calc: ['id', 'term', 'payload', 'updated_at']
  };

  function pick(table, row) {
    const cols = COLUMNS[table];
    if (!cols) return Object.assign({}, row);
    const out = {};
    cols.forEach(k => { if (row && row[k] !== undefined) out[k] = row[k]; });
    return out;
  }

  let client = null;
  let teacherId = null;
  let statusKind = 'init';          // init | saving | synced | local | error
  let lastSaved = null;
  let lastFail = 0;
  let failCount = 0;
  let onStatus = null;
  let onRemote = null;
  let channel = null;
  let pollTimer = null;
  let remoteTimer = null;

  function hhmm(d) {
    if (!d) return '—';
    const p = n => String(n).padStart(2, '0');
    return `${p(d.getHours())}:${p(d.getMinutes())}`;
  }

  function setStatus(kind, extra) {
    statusKind = kind;
    if (kind === 'synced') { lastSaved = new Date(); lastFail = 0; failCount = 0; }
    if (kind === 'local' || kind === 'error') lastFail = Date.now();
    if (onStatus) onStatus({ kind, time: hhmm(lastSaved), extra: extra || '' });
  }

  function init() {
    const lib = window.supabase;
    if (!lib || !lib.createClient) { setStatus('local'); return; }
    try {
      client = lib.createClient(APP_CONFIG.supabaseUrl, APP_CONFIG.supabaseKey, {
        auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false }
      });
      setStatus('init');
    } catch (e) {
      client = null;
      setStatus('local');
    }
  }

  function connected() { return !!client; }
  function id() { return teacherId; }
  function status() { return { kind: statusKind, time: hhmm(lastSaved) }; }

  /* 테이블이 준비되지 않았으면 잠시 요청을 멈춘다 (콘솔 · 네트워크 소음 방지) */
  function cooling() {
    return failCount > 0 && Date.now() - lastFail < RETRY_MS;
  }

  function failKind(error) {
    if (!error) return 'error';
    const code = error.code || '';
    const msg = (error.message || '') + '';
    if (code === '42P01' || code === 'PGRST205' || /does not exist|not find the table|schema cache/i.test(msg)) return 'local';
    return 'error';
  }

  async function probe() {
    if (!client) { setStatus('local'); return false; }
    if (cooling()) return false;
    try {
      const { error } = await client.from('as_teachers').select('id').limit(1);
      if (error) {
        failCount++;
        setStatus(failKind(error));
        return false;
      }
      return true;
    } catch (e) {
      failCount++;
      setStatus('error');
      return false;
    }
  }

  /* ---------- 올리기 ---------- */
  async function push(table, row) {
    if (!client || !teacherId) { setStatus('local'); return false; }
    if (cooling()) { setStatus('local'); return false; }
    const payload = Object.assign(pick(table, row), { teacher_id: teacherId });
    try {
      const { error } = await client.from(table).upsert(payload, { onConflict: 'id' });
      if (error) { failCount++; setStatus(failKind(error)); return false; }
      setStatus('synced');
      return true;
    } catch (e) {
      failCount++; setStatus('error');
      return false;
    }
  }

  async function pushMany(table, rows) {
    if (!client || !teacherId || !rows.length) return false;
    if (cooling()) return false;
    const payload = rows.map(r => Object.assign(pick(table, r), { teacher_id: teacherId }));
    try {
      const { error } = await client.from(table).upsert(payload, { onConflict: 'id' });
      if (error) { failCount++; setStatus(failKind(error)); return false; }
      setStatus('synced');
      return true;
    } catch (e) { failCount++; setStatus('error'); return false; }
  }

  async function remove(table, rowId) {
    if (!client || !teacherId) { setStatus('local'); return false; }
    if (cooling()) return false;
    try {
      const { error } = await client.from(table).delete().eq('id', rowId);
      if (error) { failCount++; setStatus(failKind(error)); return false; }
      setStatus('synced');
      return true;
    } catch (e) { failCount++; setStatus('error'); return false; }
  }

  /* ---------- 내려받기 ---------- */
  async function pull(tid) {
    if (!client) return null;
    if (cooling()) return null;
    try {
      const out = {};
      for (const table of TABLES) {
        const key = table.replace('as_', '');
        const { data, error } = await client.from(table).select('*').eq('teacher_id', tid);
        if (error) { failCount++; setStatus(failKind(error)); return null; }
        out[key] = (data || []).map(r => {
          const o = Object.assign({}, r);
          delete o.teacher_id;
          return o;
        });
      }
      return out;
    } catch (e) {
      failCount++; setStatus('error');
      return null;
    }
  }

  function countRows(payload) {
    if (!payload) return 0;
    return ['classes', 'students', 'certs', 'lessons', 'events', 'calc']
      .reduce((n, k) => n + ((payload[k] || []).length), 0);
  }

  /* 처음 접속: 서버가 비어 있으면 이 기기의 자료를 올리고, 아니면 서버 자료를 쓴다 */
  async function initial(tid, localPayload) {
    teacherId = tid;
    const ok = await probe();
    if (!ok) { setStatus(cooling() ? 'local' : statusKind); return false; }
    const remote = await pull(tid);
    if (!remote) return false;
    if (countRows(remote) === 0 && countRows(localPayload) > 0) {
      setStatus('saving');
      for (const table of TABLES) {
        const key = table.replace('as_', '');
        await pushMany(table, localPayload[key] || []);
      }
      setStatus('synced');
      return true;
    }
    setStatus('synced');
    return remote;
  }

  /* 선생님 계정을 서버에서 찾기 · 만들기 */
  async function findTeacherRemote(name) {
    if (!client || cooling()) return null;
    try {
      const { data, error } = await client.from('as_teachers').select('*').eq('name', name).limit(1);
      if (error) { failCount++; setStatus(failKind(error)); return null; }
      return (data && data[0]) || null;
    } catch (e) { failCount++; setStatus('error'); return null; }
  }
  async function createTeacherRemote(t) {
    if (!client || cooling()) return false;
    try {
      const { error } = await client.from('as_teachers').upsert({
        id: t.id, name: t.name, pw_hash: t.hash, salt: t.salt
      }, { onConflict: 'id' });
      if (error) { failCount++; setStatus(failKind(error)); return false; }
      return true;
    } catch (e) { return false; }
  }

  /* ---------- 로그인 (Supabase Auth) ---------- */
  async function getSession() {
    if (!client) return null;
    try {
      const { data } = await client.auth.getSession();
      return data && data.session ? data.session.user : null;
    } catch (e) { return null; }
  }

  async function signUp(email, pw, name) {
    if (!client) return { error: { message: '서버 연결 준비가 되지 않았습니다.' } };
    try {
      const { data, error } = await client.auth.signUp({
        email, password: pw, options: { data: { name: name || '' } }
      });
      return { user: data && data.user, session: data && data.session, error };
    } catch (e) { return { error: e }; }
  }

  async function signIn(email, pw) {
    if (!client) return { error: { message: '서버 연결 준비가 되지 않았습니다.' } };
    try {
      const { data, error } = await client.auth.signInWithPassword({ email, password: pw });
      return { user: data && data.user, session: data && data.session, error };
    } catch (e) { return { error: e }; }
  }

  async function signOut() {
    if (!client) return;
    try { await client.auth.signOut(); } catch (e) { /* 무시 */ }
  }

  /* ---------- 계정 메타데이터 (학교 이름) ---------- */
  async function updateSchool(name) {
    if (!client) return { ok: false, error: 'no-client' };
    try {
      const { data, error } = await client.auth.updateUser({ data: { school: name } });
      if (error) return { ok: false, error };
      return { ok: true, user: data && data.user };
    } catch (e) { return { ok: false, error: e }; }
  }

  /* 로그인 세션의 사용자 정보가 바뀌면(다른 기기에서 저장 등) 알려 준다 */
  let userWatching = false;
  function watchUser(fn) {
    if (!client || !client.auth || !client.auth.onAuthStateChange) return false;
    if (userWatching) return true;
    userWatching = true;
    try {
      client.auth.onAuthStateChange((event, session) => {
        if (event !== 'USER_UPDATED' && event !== 'TOKEN_REFRESHED') return;
        if (!fn || !session || !session.user) return;
        /* onAuthStateChange 안에서는 supabase 를 바로 await 하면 안 되므로 한 박자 미룬다 */
        setTimeout(() => { try { fn(session.user); } catch (e) { console.warn(e); } }, 0);
      });
      return true;
    } catch (e) { userWatching = false; return false; }
  }

  async function upsertProfile(id, name, email) {
    if (!client || !id || cooling()) return false;
    try {
      const { error } = await client.from('as_teachers').upsert(
        { id, name: name || '', email: email || '' }, { onConflict: 'id' });
      if (error) { failCount++; setStatus(failKind(error)); return false; }
      return true;
    } catch (e) { return false; }
  }

  async function fetchProfile(id) {
    if (!client || !id || cooling()) return null;
    try {
      const { data, error } = await client.from('as_teachers').select('*').eq('id', id).limit(1);
      if (error) { failCount++; setStatus(failKind(error)); return null; }
      return (data && data[0]) || null;
    } catch (e) { return null; }
  }

  /* ---------- 실시간 구독 ---------- */
  function scheduleRemote() {
    clearTimeout(remoteTimer);
    remoteTimer = setTimeout(() => {
      if (onRemote) onRemote();
    }, 500);
  }

  function watch(tid, handler) {
    teacherId = tid;
    onRemote = handler;
    if (!client) return;
    try {
      if (channel) { client.removeChannel(channel); channel = null; }
      channel = client.channel('afterschool_' + tid);
      TABLES.forEach(table => {
        channel.on('postgres_changes',
          { event: '*', schema: 'public', table, filter: 'teacher_id=eq.' + tid },
          scheduleRemote);
      });
      channel.subscribe();
    } catch (e) { /* 실시간을 못 쓰면 주기 확인으로 대신한다 */ }

    clearInterval(pollTimer);
    pollTimer = setInterval(() => {
      if (document.visibilityState === 'visible' && onRemote) onRemote(true);
    }, 25000);
  }

  function detach() {
    clearInterval(pollTimer);
    clearTimeout(remoteTimer);
    onRemote = null;
    if (client && channel) { try { client.removeChannel(channel); } catch (e) {} }
    channel = null;
    teacherId = null;
  }

  function setStatusHandler(fn) { onStatus = fn; }
  function noteSave() { setStatus('saving'); }
  function saved() { setStatus('synced'); }

  return {
    init, connected, id, status, probe, push, pushMany, remove, pull, initial,
    findTeacherRemote, createTeacherRemote, watch, detach,
    setStatusHandler, noteSave, saved, countRows, cooling,
    getSession, signUp, signIn, signOut, upsertProfile, fetchProfile,
    updateSchool, watchUser
  };
})();
