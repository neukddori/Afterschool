/* ============================================================
   로그인 — Supabase 이메일 인증 / 체험(로컬) 모드
   ============================================================ */

const Auth = (function () {
  let mode = 'login';        // login | register | demo
  let busy = false;

  const $ = id => document.getElementById(id);
  const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

  function showErr(msg) {
    const el = $('authErr');
    if (!msg) { el.hidden = true; el.textContent = ''; return; }
    el.hidden = false;
    el.textContent = msg;
  }
  function showHint(msg) {
    const el = $('authHint');
    if (!msg) { el.hidden = true; el.textContent = ''; return; }
    el.hidden = false;
    el.textContent = msg;
  }

  /* ---------- 화면 모드 ---------- */
  function setMode(next) {
    mode = next;
    document.querySelectorAll('#authSeg button').forEach(b => {
      b.classList.toggle('is-active', b.dataset.mode === next);
    });

    const isDemo = next === 'demo';
    const isRegister = next === 'register';

    $('emailFld').hidden = isDemo;
    $('authPw2Wrap').hidden = !(isRegister || isDemo);
    $('nameLabel').textContent = isDemo
      ? '이름 (체험 계정)'
      : isRegister ? '선생님 이름' : '선생님 이름 (선택)';
    $('authPwLabel').textContent = isDemo ? '비밀번호 (4자 이상)' : '비밀번호 (6자 이상)';
    $('authPw').placeholder = isDemo ? '4자 이상 입력' : '6자 이상 입력';
    $('authSubmit').textContent = isDemo ? '체험 시작하기' : isRegister ? '가입하고 시작하기' : '로그인';

    $('btnDemo').hidden = isDemo;
    $('btnCloud').hidden = !isDemo;
    document.querySelector('.login-card').classList.toggle('login-card--demo', isDemo);

    $('authNoteText').textContent = isDemo
      ? '체험 모드 — 자료가 이 기기에만 저장됩니다. 실사용은 이메일 로그인을 권장합니다.'
      : 'Supabase 로그인 — 선생님 본인 자료만 서버에서 열립니다 (RLS 보호)';

    showErr('');
    showHint(isDemo
      ? 'SQL 실행 전에 화면을 먼저 써 볼 수 있습니다. 이름과 비밀번호만 정하면 바로 시작해요.'
      : isRegister
        ? '이메일과 비밀번호로 계정을 만듭니다. 선생님 이름은 화면 표시에 쓰입니다.'
        : '');
    if (!isDemo) $('authEmail').value = $('authEmail').value || '';
    $('authPw').value = '';
    $('authPw2').value = '';
  }

  function setBusy(v) {
    busy = v;
    const btn = $('authSubmit');
    btn.disabled = v;
    if (v) btn.textContent = '확인 중…';
    else btn.textContent = mode === 'demo' ? '체험 시작하기' : mode === 'register' ? '가입하고 시작하기' : '로그인';
  }

  /* ---------- 오류 문구 ---------- */
  function cloudError(err) {
    const msg = String((err && (err.message || err.error_description || err.msg)) || '');
    if (/Invalid login credentials/i.test(msg)) return '이메일 또는 비밀번호가 맞지 않습니다.';
    if (/Email not confirmed/i.test(msg)) return '메일 확인이 필요합니다. 받은 메일의 인증 링크를 누른 뒤 로그인해 주세요.';
    if (/already registered|already been registered|User already/i.test(msg)) return '이미 가입된 이메일입니다. 로그인해 주세요.';
    if (/at least 6 characters|Password should be/i.test(msg)) return '비밀번호는 6자 이상이어야 합니다.';
    if (/Unable to validate email|invalid format|invalid email/i.test(msg)) return '이메일 주소 형식이 올바르지 않습니다.';
    if (/Failed to fetch|NetworkError|network/i.test(msg)) return '서버에 연결하지 못했습니다. 체험(로컬) 모드로도 사용할 수 있습니다.';
    if (/rate limit|too many/i.test(msg)) return '시도가 너무 많습니다. 잠시 후 다시 시도해 주세요.';
    return msg ? `처리하지 못했습니다. (${msg})` : '처리하지 못했습니다. 잠시 후 다시 시도해 주세요.';
  }

  /* ---------- 제출 ---------- */
  async function submit(e) {
    if (e) e.preventDefault();
    if (busy) return;

    const name = $('authName').value.trim();
    const email = $('authEmail').value.trim();
    const pw = $('authPw').value;
    const pw2 = $('authPw2').value;

    if (mode === 'demo') return submitDemo(name, pw, pw2);

    if (mode === 'register' && name.length < 2) { showErr('선생님 이름을 2자 이상 입력해 주세요.'); $('authName').focus(); return; }
    if (!EMAIL_RE.test(email)) { showErr('이메일 주소를 정확히 입력해 주세요.'); $('authEmail').focus(); return; }
    if (!pw || pw.length < 6) { showErr('비밀번호는 6자 이상이어야 합니다.'); $('authPw').focus(); return; }
    if (mode === 'register' && pw !== pw2) { showErr('비밀번호가 서로 다릅니다.'); $('authPw2').focus(); return; }

    showErr('');
    setBusy(true);
    try {
      if (!Sync.connected()) {
        showErr('서버 연결 준비가 되지 않았습니다. 체험(로컬) 모드로 시작해 주세요.');
        setBusy(false);
        return;
      }

      if (mode === 'register') {
        const res = await Sync.signUp(email, pw, name);
        if (res.error) { showErr(cloudError(res.error)); setBusy(false); return; }
        const user = res.user;
        if (!res.session) {
          showHint('가입 확인 메일을 보냈습니다. 메일의 인증 링크를 누른 뒤 로그인해 주세요. (메일 인증을 끄면 바로 로그인됩니다)');
          setMode('login');
          $('authEmail').value = email;
          $('authName').value = name;
          setBusy(false);
          return;
        }
        await Sync.upsertProfile(user.id, name, email);
        const t = { id: user.id, name, email, mode: 'cloud', createdAt: new Date().toISOString() };
        Store.upsertTeacher(t);
        remember(name);
        App.startApp(t);
      } else {
        const res = await Sync.signIn(email, pw);
        if (res.error) { showErr(cloudError(res.error)); setBusy(false); return; }
        const user = res.user;
        if (!user) { showErr('로그인 정보를 받지 못했습니다. 다시 시도해 주세요.'); setBusy(false); return; }
        await Sync.upsertProfile(user.id, name || (user.user_metadata && user.user_metadata.name) || '', email);
        const profile = await Sync.fetchProfile(user.id);
        const display = (profile && profile.name)
          || (user.user_metadata && user.user_metadata.name)
          || name || email.split('@')[0];
        const t = { id: user.id, name: display, email, mode: 'cloud', createdAt: new Date().toISOString() };
        Store.upsertTeacher(t);
        remember(display);
        App.startApp(t);
      }
    } catch (err) {
      console.warn(err);
      showErr(cloudError(err));
      setBusy(false);
    } finally {
      if (App.isRunning && App.isRunning()) setBusy(false);
    }
  }

  async function submitDemo(name, pw, pw2) {
    if (name.length < 2) { showErr('이름을 2자 이상 입력해 주세요.'); $('authName').focus(); return; }
    if (!pw || pw.length < 4) { showErr('비밀번호는 4자 이상이어야 합니다.'); $('authPw').focus(); return; }

    showErr('');
    setBusy(true);
    try {
      const exist = Store.findTeacher(name);
      if (exist && exist.mode === 'cloud') {
        showErr('이 이름은 이메일 계정입니다. 위쪽 "로그인"에서 이메일로 들어가 주세요.');
        setBusy(false);
        return;
      }
      if (exist) {
        const ok = await Store.verifyTeacher(exist, pw);
        if (!ok) { showErr('비밀번호가 맞지 않습니다.'); $('authPw').value = ''; $('authPw').focus(); setBusy(false); return; }
        remember(name);
        App.startApp(exist);
        return;
      }
      if (pw !== pw2) { showErr('비밀번호가 서로 다릅니다.'); $('authPw2').focus(); setBusy(false); return; }
      const t = await Store.createTeacher(name, pw, 'demo');
      remember(name);
      App.startApp(t);
    } catch (err) {
      console.warn(err);
      showErr('체험 계정을 만들지 못했습니다. 다시 시도해 주세요.');
      setBusy(false);
    }
  }

  function remember(name) {
    try { localStorage.setItem('afterschool.v1.lastname', name); } catch (e) {}
  }

  /* ---------- 세션 복원 ---------- */
  async function restore() {
    const t = Store.getSession();
    if (!t) return null;
    if (t.mode !== 'cloud') return t;
    if (!navigator.onLine) return t;               // 오프라인이면 캐시로 계속
    const user = await Sync.getSession();
    if (user && user.id === t.id) return t;
    if (!user) return null;                        // 세션이 끝났으면 다시 로그인
    return null;
  }

  function init() {
    document.querySelectorAll('#authSeg button').forEach(b => {
      b.addEventListener('click', () => setMode(b.dataset.mode));
    });
    $('authForm').addEventListener('submit', submit);
    $('btnDemo').addEventListener('click', () => setMode('demo'));
    $('btnCloud').addEventListener('click', () => setMode('login'));

    let last = '';
    try { last = localStorage.getItem('afterschool.v1.lastname') || ''; } catch (e) {}
    if (last) $('authName').value = last;

    setMode('login');
    return Store.getSession();
  }

  function reset() {
    setMode('login');
    $('authPw').value = '';
    $('authPw2').value = '';
    showErr('');
    setBusy(false);
  }

  return { init, reset, setMode, submit, restore };
})();
