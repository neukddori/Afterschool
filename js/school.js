/* ============================================================
   학교 이름 — 상단 바에서 직접 수정
   · 이 기기(localStorage)에 즉시 저장
   · Supabase 로그인 상태면 user_metadata.school 에도 저장해
     PC · 모바일에서 같은 이름으로 열린다
   ============================================================ */

const School = (function () {
  const DEFAULT = (window.APP_CONFIG && APP_CONFIG.school) || '우리 학교';
  const MAX = 40;

  const K = {
    global: 'afterschool.v1.school',
    byTeacher: id => `afterschool.v1.school.${id}`
  };

  let name = DEFAULT;
  let teacher = null;
  let watcherOn = false;
  let onChange = null;

  const $ = id => document.getElementById(id);

  /* ---------- 값 다듬기 ---------- */
  function clean(v) {
    return String(v == null ? '' : v)
      .replace(/[\u0000-\u001f\u007f\u200b-\u200d\ufeff]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }
  function read(key) {
    try { return clean(localStorage.getItem(key) || ''); } catch (e) { return ''; }
  }
  function write(key, val) {
    try { val ? localStorage.setItem(key, val) : localStorage.removeItem(key); } catch (e) {}
  }

  function current() { return name || DEFAULT; }
  function fallback() { return DEFAULT; }
  function isCloud() { return !!(teacher && teacher.mode === 'cloud' && typeof Sync !== 'undefined'); }

  function cache(val) {
    if (teacher && teacher.id) write(K.byTeacher(teacher.id), val);
    write(K.global, val);
  }

  /* ---------- 시작 ---------- */
  /* 로그인 · 세션 복원 직후: 이 기기 저장값을 먼저 읽는다 (동기) */
  function attach(t) {
    teacher = t || null;
    /* 선생님마다 따로 기억한다 (같은 브라우저에서 계정을 바꿔도 섞이지 않게) */
    name = teacher && teacher.id
      ? (read(K.byTeacher(teacher.id)) || DEFAULT)
      : (read(K.global) || DEFAULT);
    return name;
  }

  /* 서버(사용자 메타데이터)의 학교 이름을 읽어 반영한다 (비동기) */
  async function syncFromCloud() {
    if (!isCloud()) return false;
    let user = null;
    try { user = await Sync.getSession(); } catch (e) { return false; }
    if (!user || (teacher && user.id !== teacher.id)) return false;

    const meta = clean(user.user_metadata && user.user_metadata.school);
    if (meta) {
      if (meta !== name) {
        name = meta;
        cache(meta);
        notify();
        return true;
      }
      write(K.byTeacher(teacher.id), meta);
      return false;
    }

    /* 이 기기에서 바꾼 이름이 아직 계정에 없으면 계정에 올려 둔다 */
    if (name && name !== DEFAULT) await pushRemote(name);
    return false;
  }

  /* 다른 기기 · 다른 탭에서 바뀐 이름 반영 (USER_UPDATED · TOKEN_REFRESHED) */
  function watchCloud() {
    if (!isCloud() || watcherOn) return;
    watcherOn = Sync.watchUser(function (user) {
      if (!user || (teacher && user.id !== teacher.id)) return;
      const meta = clean(user.user_metadata && user.user_metadata.school);
      if (!meta || meta === name) return;
      name = meta;
      cache(meta);
      notify();
      UI.toast(`다른 기기에서 바뀐 학교 이름을 불러왔습니다 · ${meta}`, 'ok');
    });
  }

  async function pushRemote(val) {
    if (!isCloud()) return false;
    try {
      const res = await Sync.updateSchool(val);
      return !!(res && res.ok);
    } catch (e) { return false; }
  }

  /* ---------- 저장 ---------- */
  async function rename(input) {
    const next = clean(input);
    if (!next) return { ok: false, reason: 'empty', max: MAX };
    if (next.length > MAX) return { ok: false, reason: 'long', max: MAX };

    const prev = name;
    name = next;
    cache(next);
    notify();

    const cloud = isCloud();
    const synced = cloud ? await pushRemote(next) : false;
    return { ok: true, name: next, prev, cloud, synced };
  }

  /* ---------- 수정 창 ---------- */
  function openEditor() {
    if (!teacher) return;

    const ctl = UI.openModal({
      title: '학교 이름 수정',
      sub: '상단 바와 엑셀 파일 이름에 함께 쓰입니다',
      body: `
        <div class="mform">
          <label class="mfld"><span>학교 이름</span>
            <input class="field" id="schoolNameInput" type="text" maxlength="${MAX}"
              autocomplete="off" spellcheck="false"
              placeholder="예) ○○초등학교" value="${esc(current())}">
          </label>
          <p class="mhint" id="schoolNameHint">${isCloud()
            ? '로그인한 계정에도 저장되어 PC · 모바일에서 같은 이름으로 열립니다.'
            : '체험 모드 — 이 기기에만 저장됩니다.'} 비우면 저장되지 않아요.</p>
        </div>`,
      footer: `
        <button class="btn btn--ghost" data-close="1">취소</button>
        <button class="btn btn--primary" id="schoolNameSave">저장</button>`,
      onMount(c) {
        const input = c.body.querySelector('#schoolNameInput');
        const hint = c.body.querySelector('#schoolNameHint');
        const saveBtn = c.foot.querySelector('#schoolNameSave');
        const hintBase = hint.textContent;

        setTimeout(() => { try { input.focus(); input.select(); } catch (e) {} }, 30);

        const fail = msg => {
          hint.textContent = msg;
          hint.classList.add('mhint--warn');
          input.focus();
        };
        input.addEventListener('input', () => {
          hint.classList.remove('mhint--warn');
          hint.textContent = hintBase;
        });

        async function save() {
          if (saveBtn.disabled) return;
          const next = clean(input.value);
          if (!next) { fail('학교 이름을 입력해 주세요.'); return; }
          if (next.length > MAX) { fail(`학교 이름은 ${MAX}자까지 입력할 수 있습니다.`); return; }
          if (next === current()) { c.close(); return; }

          saveBtn.disabled = true;
          saveBtn.textContent = '저장 중…';
          let res;
          try { res = await rename(next); } catch (e) { res = { ok: false, reason: 'error' }; }

          if (!res.ok) {
            saveBtn.disabled = false;
            saveBtn.textContent = '저장';
            fail('저장하지 못했습니다. 잠시 후 다시 시도해 주세요.');
            return;
          }

          c.close();
          if (res.cloud && res.synced) UI.toast(`학교 이름 저장 완료 · 계정에도 동기화했습니다`, 'ok');
          else if (res.cloud) UI.toast('이 기기에 저장했습니다. 서버 동기화는 다음 로그인 때 다시 시도합니다.', 'warn');
          else UI.toast('학교 이름 저장 완료 · 이 기기에 저장했습니다', 'ok');
        }

        saveBtn.addEventListener('click', save);
        input.addEventListener('keydown', e => {
          if (e.key === 'Enter') { e.preventDefault(); save(); }
        });
      }
    });
    return ctl;
  }

  /* ---------- 밖으로 알리기 ---------- */
  function notify() { if (onChange) { try { onChange(current()); } catch (e) { console.warn(e); } } }

  function bind() {
    const btn = $('brandSchool');
    if (btn) {
      btn.addEventListener('click', openEditor);
      btn.addEventListener('keydown', e => {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openEditor(); }
      });
    }
  }

  function paintChrome() {
    const text = $('brandSchoolText');
    const btn = $('brandSchool');
    if (text) text.textContent = current();
    if (btn) {
      btn.title = `학교 이름 수정 · ${current()}`;
      btn.setAttribute('aria-label', `학교 이름 수정 (현재 ${current()})`);
    }
  }

  return {
    DEFAULT, MAX,
    attach, syncFromCloud, watchCloud,
    current, fallback, rename, openEditor, bind, paintChrome,
    onChange(fn) { onChange = fn; }
  };
})();
