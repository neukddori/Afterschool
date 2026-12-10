/* ============================================================
   앱 시작 · 탭 라우팅 · 저장 상태 표시
   ============================================================ */

const App = (function () {
  const $ = id => document.getElementById(id);
  let running = false;
  let renderTimer = null;
  let lastStatus = { kind: 'init', time: '—' };

  function isRunning() { return running; }

  /* ---------- 저장 상태 ---------- */
  function paintStatus() {
    const pill = $('syncStatus');
    const label = $('syncLabel');
    const time = $('syncTime');
    if (!pill) return;
    const t = Store.teacherInfo();
    const demo = t && t.mode === 'demo';

    pill.classList.remove('status--local', 'status--error', 'status--saving');
    if (demo) {
      pill.classList.add('status--local');
      label.textContent = '체험 모드 · 이 기기 저장';
      time.textContent = lastStatus.time && lastStatus.time !== '—' ? `${lastStatus.time} 저장됨` : '준비됨';
      pill.title = '체험(로컬) 모드 — 자료가 이 브라우저에만 저장됩니다.';
      return;
    }
    const k = lastStatus.kind;
    if (k === 'saving') {
      pill.classList.add('status--saving');
      label.textContent = 'Supabase 저장 중';
      time.textContent = '저장 중…';
    } else if (k === 'synced') {
      label.textContent = 'Supabase 실시간 저장';
      time.textContent = `${lastStatus.time} 저장됨`;
    } else if (k === 'local') {
      pill.classList.add('status--local');
      label.textContent = '로컬 저장 · 서버 준비 전';
      time.textContent = `${lastStatus.time} 저장됨`;
      pill.title = 'Supabase에 테이블이 아직 없습니다. afterschool_schema.sql을 실행하면 실시간 서버 저장으로 바뀝니다.';
    } else if (k === 'error') {
      pill.classList.add('status--error');
      label.textContent = '서버 연결 실패 · 로컬 저장';
      time.textContent = lastStatus.time;
      pill.title = '네트워크 또는 서버 응답 문제입니다. 자료는 이 기기에 저장됩니다.';
    } else {
      label.textContent = '저장 준비';
      time.textContent = '—';
    }
  }

  function setStatus(st) {
    lastStatus = { kind: st.kind, time: st.time };
    paintStatus();
  }

  /* ---------- 상단 바 ---------- */
  function paintChrome() {
    const t = Store.teacherInfo();
    if (!t) return;
    $('teacherName').textContent = `${t.name} 선생님`;
    $('teacherAv').textContent = (t.name || '선').slice(0, 1);
    School.paintChrome();
    $('brandTerm').textContent = Store.termLabel(Store.currentTerm());
    $('brandClassCount').textContent = `과정 ${Store.classes().length}개`;
    $('homeTermPill').textContent = Store.termLabel(Store.currentTerm());
  }

  /* ---------- 분기 선택 ---------- */
  function buildTermSelect() {
    const sel = $('termSelect');
    const cur = Store.currentTerm();
    const list = Store.terms();
    sel.innerHTML = list.map(t =>
      `<option value="${esc(t.key)}" ${t.key === cur ? 'selected' : ''}>${esc(Store.termLabel(t.key))}</option>`
    ).join('');
    sel.value = cur;
  }

  /* 분기를 추가 · 수정 · 삭제한 뒤 : 선택 목록 · 화면 전체를 다시 맞춘다 */
  function refreshTerms() {
    if (!running) return;
    const list = Store.terms();
    if (!list.some(t => t.key === Store.currentTerm())) Store.setTerm((list[0] || {}).key || 'q1');
    buildTermSelect();
    renderAll();
    paintChrome();
  }

  /* ---------- 탭 ---------- */
  const VIEWS = { home: 'viewHome', students: 'viewStudents', schedule: 'viewSchedule', plan: 'viewPlan' };

  function currentViewFromHash() {
    const h = (location.hash || '#home').replace('#', '');
    return VIEWS[h] ? h : 'home';
  }

  function showView(name) {
    Object.keys(VIEWS).forEach(k => {
      const el = $(VIEWS[k]);
      if (el) el.hidden = k !== name;
    });
    document.querySelectorAll('#tabs .tab').forEach(tab => {
      tab.classList.toggle('is-active', tab.dataset.tab === name);
    });
    const note = $('tabNote');
    if (note) {
      const notes = {
        home: '시험 일정 · 교육기간은 홈에서 바로 추가할 수 있습니다',
        students: '수기 등록 · 자격증 · 엑셀 업로드를 한 화면에서',
        schedule: '차시표는 [차시표 엑셀 다운로드]로 지금 반·전체 반을 한 파일에 저장합니다',
        plan: '지도안은 학교 양식을 올리면 그 서식에 맞춰 자동으로 작성됩니다'
      };
      note.innerHTML = `<svg class="ic" viewBox="0 0 24 24"><circle cx="12" cy="12" r="8.5"/><path d="M12 8.2v.1M12 11.4V16"/></svg>${notes[name] || ''}`;
    }
    renderView(name);
  }

  function renderView(name) {
    if (!running) return;
    if (name === 'home') Home.render();
    else if (name === 'students') Students.render();
    else if (name === 'schedule') Schedule.render();
  }

  function renderAll() {
    if (!running) return;
    paintChrome();
    Home.render();
    Students.render();
    Schedule.render();
  }

  function scheduleRender() {
    clearTimeout(renderTimer);
    renderTimer = setTimeout(renderAll, 30);
  }

  /* ---------- 서버 실시간 반영 ---------- */
  let remoteBusy = false;
  async function onRemote() {
    const t = Store.teacherInfo();
    if (!t || t.mode !== 'cloud' || remoteBusy) return;
    remoteBusy = true;
    try {
      const remote = await Sync.pull(t.id);
      if (remote) Store.applyRemote(remote);
    } finally {
      remoteBusy = false;
    }
  }

  /* ---------- 시작 ---------- */
  async function startApp(teacher) {
    Store.start(teacher);
    running = true;
    $('gate').hidden = true;
    $('app').hidden = false;

    /* 다른 선생님 · 다른 분기로 바꿀 때 입력 상태 초기화 */
    Schedule.state.editingId = null;
    Schedule.state.selDate = D.todayISO();
    Students.state.filterClass = 'all';
    Students.state.status = 'all';
    Students.state.search = '';
    Students.state.doubleOnly = false;
    Students.state.page = 1;
    const sf = $('studentSearch');
    if (sf) sf.value = '';
    const stf = $('statusFilter');
    if (stf) stf.value = 'all';
    const ld = $('lesDate');
    if (ld) ld.value = D.todayISO();
    const lc = $('lesContent');
    if (lc) lc.value = '';

    /* 학교 이름 — 이 기기 저장값을 먼저 읽고, 서버 메타데이터는 도착하면 덮어쓴다 */
    School.attach(teacher);

    buildTermSelect();
    paintChrome();
    paintStatus();

    /* 다른 기기에서 저장해 둔 학교 이름 · 실시간 변경 반영 */
    School.syncFromCloud().then(changed => { if (changed) paintChrome(); });
    School.watchCloud();

    if (teacher.mode === 'cloud') {
      Sync.watch(teacher.id, onRemote);
      Sync.initial(teacher.id, Store.localPayload()).then(res => {
        if (res && typeof res === 'object') {
          Store.applyRemote(res);
        } else if (res === true && !Sync.cooling()) {
          paintStatus();
        }
      });
    }

    const view = currentViewFromHash();
    showView(view);
    renderAll();
  }

  /* ---------- 종료 ---------- */
  async function endSession() {
    Sync.detach();
    const t = Store.teacherInfo();
    if (t && t.mode === 'cloud') await Sync.signOut();
    Store.stop();
    running = false;
    $('app').hidden = true;
    $('gate').hidden = false;
    Auth.reset();
  }

  /* ---------- 이벤트 ---------- */
  function bindGlobal() {
    window.addEventListener('hashchange', () => showView(currentViewFromHash()));

    $('termSelect').addEventListener('change', e => {
      Store.setTerm(e.target.value);
      Students.state.page = 1;
      Students.state.filterClass = 'all';
      Students.state.doubleOnly = false;
      Schedule.state.editingId = null;
      Schedule.resetEditor();
      buildTermSelect();
      renderAll();
      UI.toast(`${Store.termLabel(e.target.value)} 자료로 전환했습니다`, 'ok');
    });

    $('btnLogout').addEventListener('click', async () => {
      const yes = await UI.confirm({ title: '로그아웃', message: '로그아웃할까요? 저장된 자료는 그대로 남습니다.', okLabel: '로그아웃' });
      if (yes) endSession();
    });

    $('btnSwitch').addEventListener('click', async () => {
      const yes = await UI.confirm({ title: '선생님 전환', message: '다른 선생님 계정으로 들어갈까요? 지금 자료는 그대로 저장되어 있습니다.', okLabel: '전환' });
      if (yes) endSession();
    });

    document.addEventListener('click', e => {
      const go = e.target.closest('[data-goto]');
      if (go) { location.hash = '#' + go.dataset.goto; return; }
    });

    document.addEventListener('keydown', e => {
      if (e.key === 'Enter' && document.activeElement && document.activeElement.id === 'lesContent') {
        e.preventDefault();
        $('btnSaveLesson').click();
      }
    });
  }

  /* ---------- 초기화 ---------- */
  async function init() {
    Sync.init();
    Sync.setStatusHandler(setStatus);
    const cached = Auth.init();

    Home.bindHomeEvents();
    Students.bind();
    Schedule.bind();
    SessionCalc.bind();
    Excel.bind();
    bindGlobal();
    School.bind();
    if (typeof Terms !== 'undefined' && Terms.bind) Terms.bind();
    School.onChange(() => paintChrome());
    Store.subscribe(() => scheduleRender());

    if (cached) {
      const t = await Auth.restore();
      if (t) startApp(t);
      else Auth.reset();
    } else {
      paintStatus();
    }
  }

  document.addEventListener('DOMContentLoaded', init);

  return { startApp, endSession, isRunning, renderAll, showView, setStatus, refreshChrome: paintChrome, refreshTerms };
})();
