/* ============================================================
   수업 차시 · 보강 일정 — 월간 달력 + 작성 패널
   ============================================================ */

const Schedule = (function () {
  const $ = id => document.getElementById(id);

  const state = {
    y: new Date().getFullYear(),
    m: new Date().getMonth(),
    selDate: D.todayISO(),
    cls: null,
    editingId: null
  };

  function currentClass() {
    const list = Store.classes();
    if (!list.length) return null;
    let c = list.find(x => x.name === state.cls);
    if (!c) { c = list[0]; state.cls = c.name; }
    return c;
  }

  function weekNo(dateStr) {
    const terms = Store.events().filter(e => e.kind === 'term');
    if (!terms.length) return '';
    const t = terms.find(x => dateStr >= x.start_date && dateStr <= (x.end_date || x.start_date)) || terms[0];
    const diff = D.diff(t.start_date, dateStr);
    if (diff < 0) return '개강 전';
    return `${Math.floor(diff / 7) + 1}주차`;
  }

  /* ---------- 달력 ---------- */
  function renderCalendar() {
    const cls = currentClass();
    const y = state.y, m = state.m;
    $('calMonth').textContent = D.monthLabel(y, m);

    const monthLessons = cls ? Store.lessons(Store.currentTerm(), cls.name) : [];
    const monthPrefix = `${y}-${String(m + 1).padStart(2, '0')}`;
    const inMonth = monthLessons.filter(l => (l.date || '').startsWith(monthPrefix));

    const reg = inMonth.filter(l => l.kind === 'reg').length;
    const makeup = inMonth.filter(l => l.kind === 'makeup').length;
    const off = inMonth.filter(l => l.kind === 'off').length;
    $('calLegendCount').textContent = cls
      ? `${m + 1}월 ${cls.name} · 정규 ${reg}회 · 보강 ${makeup}회 · 휴강 ${off}일`
      : '과정을 먼저 만들어 주세요';

    const first = new Date(y, m, 1);
    const startDow = first.getDay();
    const daysInMonth = new Date(y, m + 1, 0).getDate();
    const rows = Math.ceil((startDow + daysInMonth) / 7);
    const grid = $('calGrid');
    grid.style.gridTemplateRows = `repeat(${rows}, minmax(0, 1fr))`;

    const exams = Store.events().filter(e => e.kind === 'exam' || e.kind === 'etc');
    const byDate = {};
    inMonth.forEach(l => { (byDate[l.date] = byDate[l.date] || []).push(l); });
    const examByDate = {};
    exams.forEach(e => {
      const from = e.start_date, to = e.end_date || e.start_date;
      if (!from) return;
      if (to.slice(0, 7) < monthPrefix || from.slice(0, 7) > monthPrefix) return;
      examByDate[from.slice(0, 7) === monthPrefix ? from : `${monthPrefix}-01`] = examByDate[from.slice(0, 7) === monthPrefix ? from : `${monthPrefix}-01`] || [];
      examByDate[from.slice(0, 7) === monthPrefix ? from : `${monthPrefix}-01`].push(e);
    });

    const prevDays = new Date(y, m, 0).getDate();
    let html = '';
    for (let i = 0; i < rows * 7; i++) {
      const dayNum = i - startDow + 1;
      const inMonthCell = dayNum >= 1 && dayNum <= daysInMonth;
      const dow = i % 7;
      let dateStr = '';
      let num = dayNum;
      if (!inMonthCell) {
        if (dayNum < 1) { num = prevDays + dayNum; }
        else { num = dayNum - daysInMonth; }
      } else {
        dateStr = `${y}-${String(m + 1).padStart(2, '0')}-${String(dayNum).padStart(2, '0')}`;
      }
      const cls2 = [];
      if (!inMonthCell) cls2.push('is-out');
      if (dow === 0) cls2.push('sun');
      if (dow === 6) cls2.push('sat');
      if (dateStr === D.todayISO()) cls2.push('is-today');
      if (dateStr && dateStr === state.selDate) cls2.push('is-sel');

      const dayLessons = dateStr ? (byDate[dateStr] || []) : [];
      const dayExams = dateStr ? (examByDate[dateStr] || []) : [];
      if (dayLessons.some(l => l.kind === 'off')) cls2.push('has-off');
      if (dayExams.length) cls2.push('has-exam');

      const marks = [];
      dayLessons.forEach(l => {
        if (l.kind === 'off') marks.push('<span class="mk mk--off">휴강</span>');
        else if (l.kind === 'makeup') marks.push(`<span class="mk mk--makeup">보강 ${esc(l.start_time || '')}</span>`);
        else marks.push(`<span class="mk mk--reg">${esc((cls && cls.short) || l.class_name)}</span>`);
      });
      dayExams.slice(0, 1).forEach(e => marks.push(`<span class="mk mk--exam">${e.kind === 'exam' ? '시험' : '일정'} · ${esc(e.title)}</span>`));

      const hasReg = dayLessons.some(l => l.kind === 'reg');
      const dayT = (hasReg && cls && dateStr) ? Store.classTimeFor(cls, dateStr) : null;
      const timeText = dayT ? `${esc(dayT.s)}–${esc(dayT.e)}` : '';

      html += `<div class="day ${cls2.join(' ')}" ${dateStr ? `data-day="${dateStr}"` : ''}>
        <span class="day__num">${num}${dateStr === D.todayISO() ? '<span class="today-dot">오늘</span>' : ''}</span>
        ${marks.length ? `<div class="day__marks">${marks.join('')}</div>` : ''}
        ${timeText ? `<span class="day__time">${timeText}</span>` : ''}
      </div>`;
    }
    grid.innerHTML = html;

    const sel = D.parse(state.selDate);
    if (sel) {
      const wn = weekNo(state.selDate);
      $('calWeek').textContent = wn ? `${Store.termShort(Store.currentTerm())} · ${wn}` : Store.termLabel(Store.currentTerm());
    }
  }

  /* ---------- 일정 목록 ---------- */
  function renderList() {
    const cls = currentClass();
    const box = $('lessonList');
    if (!cls) {
      box.innerHTML = '';
      $('lessonListTitle').textContent = '일정';
      $('lessonListSub').textContent = '과정 없음';
      $('lessonFootNote').textContent = '—';
      return;
    }
    const list = Store.lessons(Store.currentTerm(), cls.name);
    const regCount = list.filter(l => l.kind === 'reg').length;
    const lastNo = list.filter(l => l.kind === 'reg' && l.no).reduce((a, b) => Math.max(a, Number(b.no) || 0), 0);
    $('lessonListTitle').textContent = `${cls.name} 일정`;
    $('lessonListSub').textContent = `정규 ${regCount}차시 · 전체 ${list.length}건`;
    $('lessonFootNote').textContent = lastNo ? `마지막 차시 ${lastNo}차시` : '차시 미등록';

    if (!list.length) {
      box.innerHTML = UI.emptyState('이 과정의 차시가 없습니다', '오른쪽 위에서 날짜를 고르고 첫 차시를 등록해 보세요.');
      return;
    }

    const today = D.todayISO();
    box.innerHTML = list.map(l => {
      const isPast = l.date < today;
      const badge = l.kind === 'makeup'
        ? '<span class="lesson__no lesson__no--makeup">보강</span>'
        : l.kind === 'off'
          ? '<span class="lesson__no lesson__no--off">휴강</span>'
          : `<span class="lesson__no">${esc(l.no != null ? l.no : '-')}</span>`;
      const kindText = l.kind === 'makeup' ? '<em class="m-makeup">보강</em>' : l.kind === 'off' ? '<em class="m-off">휴강</em>' : '<em class="m-reg">정규수업</em>';
      return `<li class="lesson ${l.date === today ? 'is-current' : ''} ${isPast ? 'is-past' : ''}">
        ${badge}
        <div class="lesson__body">
          <b class="lesson__title">${esc(l.content || (l.kind === 'off' ? '휴강' : '수업'))}</b>
          <span class="lesson__meta">${esc(D.md(l.date))} (${esc(D.dowName(l.date))}) ${esc(l.start_time || '')} · ${kindText}${l.date === today ? ' · 오늘' : ''}</span>
        </div>
        <span class="rowacts">
          <span class="iconbtn iconbtn--edit" data-les-edit="${esc(l.id)}" title="수정">
            <svg class="ic" viewBox="0 0 24 24"><path d="M15.6 4.6a2.2 2.2 0 0 1 3.1 3.1L8.4 18h-3.1v-3.1Z"/></svg>
          </span>
          <span class="iconbtn iconbtn--del" data-les-del="${esc(l.id)}" title="삭제">
            <svg class="ic" viewBox="0 0 24 24"><path d="M4.8 7h14.4M9.4 7V5.2a1.4 1.4 0 0 1 1.4-1.4h2.4a1.4 1.4 0 0 1 1.4 1.4V7M6.8 7l.8 11.6a1.8 1.8 0 0 0 1.8 1.6h5.2a1.8 1.8 0 0 0 1.8-1.6L17.2 7"/></svg>
          </span>
        </span>
      </li>`;
    }).join('');
  }

  /* ---------- 작성 패널 ---------- */
  function renderEditor() {
    const classes = Store.classes();
    const pick = $('classPick');
    const cls = currentClass();
    pick.innerHTML = classes.map(c =>
      `<option value="${esc(c.name)}" ${cls && c.name === cls.name ? 'selected' : ''}>${esc(c.name)} · ${esc(Store.classTimeText(c))}</option>`
    ).join('');
    $('classPickNote').textContent = cls
      ? `${Store.classTimeText(cls)} · ${Store.termShort(Store.currentTerm())}`
      : '과정을 먼저 만들어 주세요';

    if (!$('lesDate').value) $('lesDate').value = state.selDate;
    $('editorPicked').textContent = `${D.md($('lesDate').value || state.selDate)} (${D.dowName($('lesDate').value || state.selDate)}) 선택`;

    const list = cls ? Store.lessons(Store.currentTerm(), cls.name) : [];
    const lastNo = list.filter(l => l.kind === 'reg' && l.no).reduce((a, b) => Math.max(a, Number(b.no) || 0), 0);
    const sel = $('lesNo');
    const keep = sel.value;
    const max = Math.max(lastNo + 8, 20);
    let opts = '';
    for (let n = 1; n <= max; n++) opts += `<option value="${n}">${n}차시</option>`;
    opts += `<option value="">차시 없음</option>`;
    sel.innerHTML = opts;
    if (state.editingId) sel.value = keep || String(lastNo + 1);
    else sel.value = keep && Number(keep) > 0 ? keep : String(lastNo + 1);

    if (!list.length) {
      $('editorPicked').textContent = `${D.md($('lesDate').value || state.selDate)} (${D.dowName($('lesDate').value || state.selDate)}) 선택`;
    }
  }

  function render() {
    if (!Store.teacherInfo()) return;
    /* 차시 자동 계산 화면이 열려 있으면 계산기만 그린다 (달력은 전환할 때 그린다) */
    if (typeof SessionCalc !== 'undefined' && SessionCalc.visible()) {
      SessionCalc.render();
      return;
    }
    renderEditor();
    renderCalendar();
    renderList();
    $('lesDate').value = $('lesDate').value || state.selDate;
  }

  /* ---------- 이벤트 ---------- */
  function setKind(kind) {
    document.querySelectorAll('#lesKind button').forEach(b => b.classList.toggle('is-active', b.dataset.kind === kind));
  }
  function getKind() {
    const b = document.querySelector('#lesKind button.is-active');
    return b ? b.dataset.kind : 'reg';
  }

  function resetEditor() {
    state.editingId = null;
    $('lesContent').value = '';
    setKind('reg');
    $('btnSaveLesson').innerHTML = '<svg class="ic" viewBox="0 0 24 24"><path d="M12 5.4v13.2M5.4 12h13.2"/></svg> 일정 등록하기';
    $('btnCancelEditLesson').hidden = true;
    $('editorTitle').textContent = '차시 · 보강 일정 작성';
    renderEditor();
  }

  function startEdit(id) {
    const l = Store.data().lessons.find(x => x.id === id);
    if (!l) return;
    state.editingId = id;
    state.cls = l.class_name;
    $('classPick').value = l.class_name;
    $('lesDate').value = l.date;
    $('lesNo').value = l.no != null ? String(l.no) : '';
    $('lesContent').value = l.content || '';
    setKind(l.kind || 'reg');
    $('btnSaveLesson').innerHTML = '<svg class="ic" viewBox="0 0 24 24"><path d="m8.4 12.2 2.5 2.5 4.7-4.9"/></svg> 수정 저장';
    $('btnCancelEditLesson').hidden = false;
    $('editorTitle').textContent = '일정 수정';
    $('editorPicked').textContent = `${D.md(l.date)} (${D.dowName(l.date)}) 수정 중`;
    renderCalendar();
    renderList();
    $('lesContent').focus();
  }

  function save() {
    const cls = currentClass();
    if (!cls) { UI.toast('과정을 먼저 만들어 주세요.', 'warn'); Home.openClassManager(); return; }
    const date = $('lesDate').value;
    const kind = getKind();
    const noVal = $('lesNo').value;
    const content = $('lesContent').value.trim();
    if (!date) { UI.toast('날짜를 선택해 주세요.', 'warn'); return; }
    state.selDate = date;

    if (state.editingId) {
      const row = { class_name: cls.name, date, kind, content, no: kind === 'reg' ? (noVal ? Number(noVal) : null) : null };
      Store.updateLesson(state.editingId, row);
      UI.toast('일정을 수정했습니다.', 'ok');
      resetEditor();
      return;
    }

    const dup = Store.lessons(Store.currentTerm(), cls.name).find(l => l.date === date && l.kind === kind && kind === 'reg');
    if (dup) {
      UI.toast('그 날짜에 이미 정규 수업이 있습니다. 목록에서 수정해 주세요.', 'warn');
      return;
    }
    Store.addLesson({ class_name: cls.name, date, kind, content, no: kind === 'reg' ? (noVal ? Number(noVal) : null) : null });
    UI.toast(kind === 'reg' ? '차시를 등록했습니다.' : kind === 'makeup' ? '보강 일정을 등록했습니다.' : '휴강을 등록했습니다.', 'ok');
    $('lesContent').value = '';
    $('lesNo').value = String(Number(noVal || 0) + (kind === 'reg' ? 1 : 0));
    state.selDate = date;
    render();
  }

  function bind() {
    $('calPrev').onclick = () => {
      state.m--; if (state.m < 0) { state.m = 11; state.y--; }
      renderCalendar();
    };
    $('calNext').onclick = () => {
      state.m++; if (state.m > 11) { state.m = 0; state.y++; }
      renderCalendar();
    };
    $('calToday').onclick = () => {
      const now = new Date();
      state.y = now.getFullYear(); state.m = now.getMonth();
      state.selDate = D.todayISO();
      $('lesDate').value = state.selDate;
      $('editorPicked').textContent = `${D.md(state.selDate)} (${D.dowName(state.selDate)}) 선택`;
      renderCalendar();
      renderList();
    };

    $('calGrid').addEventListener('click', e => {
      const cell = e.target.closest('[data-day]');
      if (!cell) return;
      const date = cell.dataset.day;
      state.selDate = date;
      $('lesDate').value = date;
      if (!state.editingId) setKind('reg');
      $('editorPicked').textContent = `${D.md(date)} (${D.dowName(date)}) 선택`;
      const d = D.parse(date);
      if (d && (d.getMonth() !== state.m || d.getFullYear() !== state.y)) { state.m = d.getMonth(); state.y = d.getFullYear(); }
      renderCalendar();
      renderList();
    });

    $('classPick').addEventListener('change', e => {
      state.cls = e.target.value;
      state.editingId = null;
      resetEditor();
      renderCalendar();
      renderList();
    });

    $('lesDate').addEventListener('change', e => {
      state.selDate = e.target.value || state.selDate;
      $('editorPicked').textContent = `${D.md(state.selDate)} (${D.dowName(state.selDate)}) 선택`;
      const d = D.parse(state.selDate);
      if (d) { state.m = d.getMonth(); state.y = d.getFullYear(); }
      renderCalendar();
    });

    document.querySelectorAll('#lesKind button').forEach(b => {
      b.onclick = () => setKind(b.dataset.kind);
    });

    $('btnSaveLesson').onclick = save;
    $('btnCancelEditLesson').onclick = () => { resetEditor(); UI.toast('수정을 취소했습니다.'); };

    document.addEventListener('click', async e => {
      const edit = e.target.closest('[data-les-edit]');
      if (edit) { startEdit(edit.dataset.lesEdit); return; }
      const del = e.target.closest('[data-les-del]');
      if (del) {
        const l = Store.data().lessons.find(x => x.id === del.dataset.lesDel);
        if (!l) return;
        const yes = await UI.confirm({
          title: '일정 삭제',
          message: `${D.full(l.date)} ${l.content || '수업'} 일정을 삭제할까요?`,
          okLabel: '삭제', danger: true
        });
        if (!yes) return;
        Store.deleteLesson(l.id);
        if (state.editingId === l.id) resetEditor();
        UI.toast('일정을 삭제했습니다.');
      }
    });
  }

  return { render, bind, state, resetEditor };
})();
