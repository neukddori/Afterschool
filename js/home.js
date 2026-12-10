/* ============================================================
   홈 · 일정 요약 — 시험 일정 · 교육기간 · 반별 인원 · 월별 현황
   ============================================================ */

const Home = (function () {
  const $ = id => document.getElementById(id);

  /* 시간 입력 — '13:30' '1330' '930' '9:30' 을 모두 'HH:MM' 으로 (빈 값은 '') */
  function normTime(v) {
    const s = String(v == null ? '' : v).trim();
    if (!s) return '';
    let m = /^(\d{1,2})\s*[:.시]\s*(\d{1,2})/.exec(s);
    if (!m) {
      const d = s.replace(/\D/g, '');
      if (!d) return '';
      if (d.length <= 2) m = [null, d, '0'];
      else m = [null, d.slice(0, d.length - 2), d.slice(-2)];
    }
    const h = Number(m[1]), mi = Number(m[2]);
    if (!isFinite(h) || !isFinite(mi) || h > 23 || mi > 59) return '';
    return `${String(h).padStart(2, '0')}:${String(mi).padStart(2, '0')}`;
  }
  function bindTimeFields(root) {
    (root || document).querySelectorAll('[data-time]').forEach(el => {
      if (el.dataset.timeBound) return;
      el.dataset.timeBound = '1';
      const fix = () => {
        const v = normTime(el.value);
        if (v) el.value = v;
      };
      el.addEventListener('blur', fix);
      el.addEventListener('change', fix);
    });
  }

  /* ---------- 작은 도우미 ---------- */
  function ddayOf(dateStr) {
    const diff = D.diff(D.todayISO(), dateStr);
    if (diff === 0) return { text: 'D-DAY', cls: 'dday--today', sub: '오늘' };
    if (diff > 0) return { text: `D-${diff}`, cls: diff <= 7 ? 'dday--soon' : '', sub: '일 남음' };
    return { text: `D+${-diff}`, cls: 'dday--past', sub: '지난 일정' };
  }
  function lastDayOfMonth(y, m) { return new Date(y, m + 1, 0); }
  function monthKey(d) { return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; }

  function studentsOf() { return Store.students(); }
  function activeStudents() { return studentsOf().filter(s => (s.status || 'active') !== 'cancel'); }
  function canceledStudents() { return studentsOf().filter(s => s.status === 'cancel'); }

  /* ---------- 시험 · 주요 일정 ---------- */
  function eventRow(ev) {
    const dd = ddayOf(ev.start_date);
    const isRange = ev.end_date && ev.end_date !== ev.start_date;
    const dateText = isRange ? `${D.md(ev.start_date)} ~ ${D.md(ev.end_date)}` : D.full(ev.start_date);
    const kindTag = ev.kind === 'exam'
      ? '<span class="tag tag--makeup">시험</span>'
      : ev.kind === 'term'
        ? '<span class="tag tag--b">교육기간</span>'
        : '<span class="tag tag--c">기타</span>';
    return `<div class="ev-row" data-ev-open="${esc(ev.id)}" role="button" tabindex="0">
      <span class="dday ${dd.cls}"><b>${esc(dd.text)}</b><span>${esc(dd.sub)}</span></span>
      <span class="ev-main">
        <span class="ev-title">${esc(ev.title)}</span>
        <span class="ev-meta">${esc(dateText)} <i></i> ${kindTag}</span>
        ${ev.memo ? `<span class="ev-memo">${esc(ev.memo)}</span>` : ''}
      </span>
      <span class="ev-acts">
        <span class="iconbtn iconbtn--edit" data-ev-edit="${esc(ev.id)}" title="수정">
          <svg class="ic" viewBox="0 0 24 24"><path d="M15.6 4.6a2.2 2.2 0 0 1 3.1 3.1L8.4 18h-3.1v-3.1Z"/></svg>
        </span>
        <span class="iconbtn iconbtn--del" data-ev-del="${esc(ev.id)}" title="삭제">
          <svg class="ic" viewBox="0 0 24 24"><path d="M4.8 7h14.4M9.4 7V5.2a1.4 1.4 0 0 1 1.4-1.4h2.4a1.4 1.4 0 0 1 1.4 1.4V7M6.8 7l.8 11.6a1.8 1.8 0 0 0 1.8 1.6h5.2a1.8 1.8 0 0 0 1.8-1.6L17.2 7"/></svg>
        </span>
      </span>
    </div>`;
  }

  function renderEvents() {
    const list = Store.events();
    const exams = list.filter(e => e.kind === 'exam');
    const etcs = list.filter(e => e.kind === 'etc');
    const today = D.todayISO();

    const sortBySoon = (a, b) => {
      const aPast = (a.end_date || a.start_date) < today ? 1 : 0;
      const bPast = (b.end_date || b.start_date) < today ? 1 : 0;
      if (aPast !== bPast) return aPast - bPast;
      return (a.start_date || '').localeCompare(b.start_date || '');
    };

    const examBox = $('examList');
    if (exams.length) {
      examBox.innerHTML = exams.slice().sort(sortBySoon).map(eventRow).join('');
    } else {
      examBox.innerHTML = UI.emptyState(
        '등록된 시험 일정이 없습니다',
        'ITQ · DIAT 정기시험 날짜를 등록하면 홈에 D-day로 크게 표시됩니다.',
        { label: '시험 일정 추가', act: 'add-exam', cls: 'btn-mini--indigo' });
    }
    $('examCount').textContent = exams.length ? `${exams.length}건` : '0건';

    const etcBox = $('etcList');
    if (etcs.length) {
      etcBox.innerHTML = etcs.slice().sort(sortBySoon).map(eventRow).join('');
    } else {
      etcBox.innerHTML = UI.emptyState(
        '주요 일정이 없습니다',
        '공개수업 · 대회 · 휴업일 같은 일정을 적어 두면 여기에 모입니다.',
        { label: '일정 추가', act: 'add-etc' });
    }
    $('etcCount').textContent = etcs.length ? `${etcs.length}건` : '0건';
  }

  /* ---------- 교육기간 ---------- */
  function renderTermCard() {
    const terms = Store.events().filter(e => e.kind === 'term');
    const body = $('termBody');
    const today = D.todayISO();

    /* 일정에 교육기간을 따로 넣지 않았으면 [분기 관리]에 적어 둔 수강기간을 그대로 쓴다 */
    const cur = Store.termByKey(Store.currentTerm());
    if (!terms.length && cur && cur.start && cur.end) {
      terms.push({
        id: '__term_' + cur.key, kind: 'term', title: Store.termLabel(cur.key),
        start_date: cur.start, end_date: cur.end, memo: ''
      });
    }

    if (!terms.length) {
      $('termSub').textContent = '등록된 기간 없음';
      body.innerHTML = UI.emptyState(
        '컴퓨터실 교육기간을 등록해 주세요',
        '예: 2026 1분기 방과후 3/2 ~ 5/29. 등록하면 진행률과 남은 날짜가 표시됩니다.',
        { label: '교육기간 등록', act: 'add-term' });
      return;
    }

    const sorted = terms.slice().sort((a, b) => (a.start_date || '').localeCompare(b.start_date || ''));
    const current = sorted.find(t => today >= t.start_date && today <= (t.end_date || t.start_date))
      || sorted.find(t => (t.start_date || '') >= today) || sorted[sorted.length - 1];

    const start = current.start_date, end = current.end_date || current.start_date;
    const total = Math.max(1, D.diff(start, end) + 1);
    const passed = Math.min(total, Math.max(0, D.diff(start, today) + 1));
    let pct = Math.round((passed / total) * 100);
    const before = today < start;
    const after = today > end;
    if (before) pct = 0;
    if (after) pct = 100;

    const flag = before
      ? '<span class="term-flag term-flag--wait">개강 전</span>'
      : after
        ? '<span class="term-flag term-flag--done">종료</span>'
        : '<span class="term-flag"><span class="dot" style="width:5px;height:5px"></span>진행 중</span>';

    let footLeft, footRight;
    if (before) { footLeft = `개강까지 <b>${D.diff(today, start)}일</b>`; footRight = `총 ${total}일`; }
    else if (after) { footLeft = `종료 <b>${D.diff(end, today)}일</b> 지남`; footRight = `총 ${total}일`; }
    else { footLeft = `<b>${passed}일</b> / ${total}일 진행`; footRight = `남은 <b>${D.diff(today, end)}일</b>`; }

    body.innerHTML = `
      <div class="term-now">
        <div>
          <div class="term-now__t">${esc(current.title || Store.termLabel(Store.currentTerm()))}</div>
          <div class="term-now__d">${esc(start)} ~ ${esc(end)}</div>
        </div>
        ${flag}
      </div>
      <div class="term-bar"><div class="term-bar__fill ${before || after ? 'term-bar__fill--indigo' : ''}" style="width:${pct}%"></div></div>
      <div class="term-foot"><span>${footLeft}</span><span>${footRight}</span></div>
      <div class="term-list">
        ${sorted.filter(t => t.id !== current.id).map(t => `
          <div class="term-line"><span>${esc(t.title)}</span><b>${esc(D.md(t.start_date))} ~ ${esc(D.md(t.end_date || t.start_date))}</b></div>`).join('')}
        <div class="term-line"><span>이 분기 시험 일정</span><b>${Store.events().filter(e => e.kind === 'exam').length}건</b></div>
        <div class="term-line"><span>운영 과정</span><b>${Store.classes().length}개</b></div>
      </div>
    `;
    $('termSub').textContent = after ? '이번 분기 기간 종료' : before ? '개강 전' : `${pct}% 진행`;
  }

  /* ---------- 반별 인원 ---------- */
  function renderClassCount() {
    const classes = Store.classes();
    const studs = studentsOf();
    const box = $('classCountList');
    const max = Math.max(1, ...classes.map(c => studs.filter(s => s.class_name === c.name && s.status !== 'cancel').length));

    if (!classes.length) {
      box.innerHTML = UI.emptyState('과정이 없습니다', '과정 관리에서 반을 먼저 만들어 주세요.', { label: '과정 추가', act: 'manage-classes' });
      $('classCountSub').textContent = '0개 과정';
      $('classCountFoot').innerHTML = '';
      return;
    }

    box.innerHTML = classes.map(c => {
      const mine = studs.filter(s => s.class_name === c.name);
      const act = mine.filter(s => s.status !== 'cancel').length;
      const can = mine.filter(s => s.status === 'cancel').length;
      const w = Math.round((act / max) * 100);
      const time = Store.classTimeBrief(c);
      return `<div class="crow" title="${esc(c.name)} · ${esc(Store.classTimeText(c))}">
        <span class="crow__name">${esc(c.name)}${time ? `<em class="crow__time">${esc(time)}</em>` : ''}</span>
        <span class="crow__track"><span class="crow__fill crow__fill--${esc(c.color || 'a')} ${act ? '' : 'crow__fill--empty'}" style="width:${act ? Math.max(6, w) : 0}%"></span></span>
        <span class="crow__n">${act}</span>
        <span class="crow__c ${can ? '' : 'crow__c--zero'}">취소 ${can}</span>
      </div>`;
    }).join('');

    const actAll = studs.filter(s => s.status !== 'cancel').length;
    const canAll = studs.filter(s => s.status === 'cancel').length;
    const certs = Store.allCerts();
    const done = certs.filter(c => c.status === 'done').length;
    const plan = certs.filter(c => c.status === 'plan').length;
    $('classCountSub').textContent = `${classes.length}개 과정 · 수강 ${actAll}명`;
    $('classCountFoot').innerHTML =
      `<span>수강 <b>${actAll}</b> · 취소 <b>${canAll}</b>명</span>
       <span class="cf-cert">자격증 <b>취득 ${done}</b> / 응시예정 ${plan}</span>`;
  }

  /* ---------- 월별 수강생 · 취소생 ---------- */
  function renderMonthly() {
    const studs = studentsOf();
    const box = $('monthList');
    const now = new Date();
    const months = [];
    for (let i = 5; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      months.push({
        key: monthKey(d),
        label: `${d.getMonth() + 1}월`,
        end: D.iso(lastDayOfMonth(d.getFullYear(), d.getMonth())),
        isNow: i === 0
      });
    }

    const rows = months.map(m => {
      const active = studs.filter(s => {
        if (!s.reg_date) return false;
        if (s.reg_date > m.end) return false;
        if (s.status === 'cancel' && s.cancel_date && s.cancel_date <= m.end) return false;
        return true;
      }).length;
      const canceled = studs.filter(s => s.status === 'cancel' && (s.cancel_date || '').slice(0, 7) === m.key).length;
      const joined = studs.filter(s => (s.reg_date || '').slice(0, 7) === m.key).length;
      return { ...m, active, canceled, joined };
    });

    const max = Math.max(1, ...rows.map(r => r.active));
    const maxC = Math.max(1, ...rows.map(r => r.canceled));

    if (!studs.length) {
      $('monthSub').textContent = '자료 없음';
      box.innerHTML = UI.emptyState('아직 등록생이 없습니다', '학생을 등록하면 월별 수강 · 취소 추이가 그려집니다.');
      $('monthSum').textContent = '—';
      return;
    }

    box.innerHTML = rows.map(r => `
      <div class="mrow">
        <span class="mrow__m ${r.isNow ? 'mrow__m--now' : ''}">${r.label}</span>
        <span class="mrow__bars">
          <span class="mrow__b"><i style="width:${Math.round((r.active / max) * 100)}%"></i></span>
          <span class="mrow__b mrow__b--cancel"><i style="width:${Math.round((r.canceled / maxC) * 100)}%"></i></span>
        </span>
        <span class="mrow__n">${r.active}<small>−${r.canceled}</small></span>
      </div>`).join('');

    const cur = rows[rows.length - 1];
    $('monthSub').textContent = `${cur.label} 수강 ${cur.active}명`;
    $('monthSum').textContent = `이번 달 신규 ${cur.joined} · 취소 ${cur.canceled}`;
  }

  /* ---------- 오늘 · 이번 주 수업 ---------- */
  function renderToday() {
    const today = D.todayISO();
    const dow = D.dow(today);
    const monday = D.addDays(today, -(dow === 0 ? 6 : dow - 1));
    const sunday = D.addDays(monday, 6);
    const lessons = Store.lessons();
    const todays = lessons.filter(l => l.date === today);
    const weeks = lessons.filter(l => l.date >= monday && l.date <= sunday);
    const weekMakeup = weeks.filter(l => l.kind === 'makeup').length;

    $('weekSummary').textContent = `이번 주 ${weeks.length}회${weekMakeup ? ` · 보강 ${weekMakeup}` : ''}`;

    const rowHtml = (l, isToday) => {
      const cls = Store.findClass(l.class_name);
      return `<div class="today-row ${isToday ? 'is-today' : ''}">
        <span class="tag tag--${esc((cls && cls.color) || 'a')}">${esc((cls && cls.short) || l.class_name)}</span>
        <span class="today-row__t">
          <span class="today-row__title">${esc(l.content || (l.kind === 'off' ? '휴강' : '수업'))}</span>
          <span class="today-row__meta">${esc(D.md(l.date))} (${esc(D.dowName(l.date))}) ${esc(l.start_time || '')}–${esc(l.end_time || '')}${l.kind === 'makeup' ? ' · 보강' : l.kind === 'off' ? ' · 휴강' : ''}</span>
        </span>
      </div>`;
    };

    const box = $('todayList');
    const future = lessons.filter(l => l.date >= today).slice(0, 4);
    if (!todays.length && !weeks.length) {
      if (!future.length) {
        box.innerHTML = UI.emptyState('이번 주 수업이 없습니다', '수업 차시 · 보강 일정 탭에서 차시를 등록하면 여기에 표시됩니다.');
        return;
      }
      box.innerHTML = '<div class="today-sep">오늘은 수업 없음</div>'
        + '<div class="today-sep">다음 수업</div>'
        + future.map(l => rowHtml(l, false)).join('');
      $('weekSummary').textContent = `이번 주 0회 · 다음 ${D.md(future[0].date)}`;
      return;
    }

    let html = '';
    if (todays.length) {
      html += `<div class="today-sep">오늘 ${todays.length}회</div>` + todays.map(l => rowHtml(l, true)).join('');
    } else {
      html += `<div class="today-sep">오늘은 수업 없음</div>`;
    }
    const upcoming = weeks.filter(l => l.date > today).slice(0, 4);
    if (upcoming.length) {
      html += `<div class="today-sep">이번 주 예정</div>` + upcoming.map(l => rowHtml(l, false)).join('');
    }
    box.innerHTML = html;
  }

  /* ---------- 전체 ---------- */
  function render() {
    if (!Store.teacherInfo()) return;
    const termKey = Store.currentTerm();
    $('homeTermPill').textContent = Store.termLabel(termKey);
    $('homeToday').textContent = D.kr(D.todayISO());
    renderEvents();
    renderTermCard();
    renderClassCount();
    renderMonthly();
    renderToday();
  }

  /* ============================================================
     일정 추가 · 수정 모달
     ============================================================ */
  function openEventModal(kind, ev) {
    const isEdit = !!ev;
    const k = ev ? ev.kind : (kind || 'etc');
    const titles = { exam: '시험 일정', term: '교육기간', etc: '주요 일정' };
    const titleOf = {
      exam: isEdit ? '시험 일정 수정' : '시험 일정 추가',
      term: isEdit ? '교육기간 수정' : '교육기간 등록',
      etc: isEdit ? '주요 일정 수정' : '주요 일정 추가'
    };
    const ph = {
      exam: '예: ITQ 엑셀 정기시험',
      term: '예: 2026 1분기 방과후 기간',
      etc: '예: 학부모 공개수업'
    };
    let curKind = k;

    UI.openModal({
      title: titleOf[curKind],
      sub: Store.termLabel(Store.currentTerm()),
      body: `
      <div class="mform">
        <div class="msection">
          <span>구분</span>
          <div class="msectabs" id="evKind">
            <button type="button" data-key="exam" class="${curKind === 'exam' ? 'is-active' : ''}">시험</button>
            <button type="button" data-key="term" class="${curKind === 'term' ? 'is-active' : ''}">교육기간</button>
            <button type="button" data-key="etc" class="${curKind === 'etc' ? 'is-active' : ''}">기타 일정</button>
          </div>
        </div>
        <label class="mfld"><span>제목</span>
          <input class="field" id="evTitle" type="text" maxlength="60" placeholder="${esc(ph[curKind])}" value="${esc(ev ? ev.title : '')}">
        </label>
        <div class="mrow">
          <label class="mfld"><span id="evStartLabel">시작일</span>
            <input class="field" id="evStart" type="date" value="${esc(ev ? ev.start_date : D.todayISO())}">
          </label>
          <label class="mfld"><span>종료일 <i style="font-style:normal;color:var(--ink-4)">(기간일 때)</i></span>
            <input class="field" id="evEnd" type="date" value="${esc(ev ? (ev.end_date || '') : '')}">
          </label>
        </div>
        <label class="mfld"><span>메모</span>
          <textarea class="field" id="evMemo" maxlength="160" placeholder="장소 · 시간 · 응시 인원 등 (선택)">${esc(ev ? ev.memo : '')}</textarea>
        </label>
        <p class="mhint">D-day와 진행률은 홈 화면에 자동으로 표시됩니다.</p>
      </div>`,
      footer: `${isEdit ? '<button class="btn btn--danger" id="evDelete">삭제</button><span class="spacer"></span>' : ''}
        <button class="btn btn--ghost" data-close="1">취소</button>
        <button class="btn btn--primary" id="evSave">${isEdit ? '저장' : '등록하기'}</button>`,
      onMount(ctl) {
        ctl.root.querySelectorAll('[data-close]').forEach(b => b.onclick = () => ctl.close());
        const kindBtns = ctl.body.querySelectorAll('#evKind button');
        kindBtns.forEach(b => b.onclick = () => {
          curKind = b.dataset.key;
          kindBtns.forEach(x => x.classList.toggle('is-active', x === b));
          const t = ctl.body.querySelector('#evTitle');
          t.placeholder = ph[curKind];
          ctl.root.querySelector('#modalTitle').textContent = (isEdit ? '수정' : (curKind === 'exam' ? '시험 일정 추가' : curKind === 'term' ? '교육기간 등록' : '주요 일정 추가'));
        });

        const save = () => {
          const title = ctl.body.querySelector('#evTitle').value.trim();
          const start = ctl.body.querySelector('#evStart').value;
          let end = ctl.body.querySelector('#evEnd').value;
          const memo = ctl.body.querySelector('#evMemo').value.trim();
          if (!title) { UI.toast('제목을 입력해 주세요.', 'warn'); ctl.body.querySelector('#evTitle').focus(); return; }
          if (!start) { UI.toast('시작일을 선택해 주세요.', 'warn'); return; }
          if (end && end < start) { UI.toast('종료일이 시작일보다 빠릅니다.', 'warn'); return; }
          if (!end) end = start;
          if (isEdit) {
            Store.updateEvent(ev.id, { kind: curKind, title, start_date: start, end_date: end, memo });
            UI.toast('일정을 수정했습니다.', 'ok');
          } else {
            Store.addEvent({ kind: curKind, title, start_date: start, end_date: end, memo });
            UI.toast(curKind === 'exam' ? '시험 일정을 등록했습니다.' : curKind === 'term' ? '교육기간을 등록했습니다.' : '일정을 추가했습니다.', 'ok');
          }
          ctl.close();
        };
        ctl.foot.querySelector('#evSave').onclick = save;
        if (isEdit) {
          ctl.foot.querySelector('#evDelete').onclick = async () => {
            const yes = await UI.confirm({ title: '일정 삭제', message: `"${ev.title}" 일정을 삭제할까요?`, okLabel: '삭제', danger: true });
            if (!yes) return;
            Store.deleteEvent(ev.id);
            ctl.close();
            UI.toast('일정을 삭제했습니다.');
          };
        }
      }
    });
  }

  function bindHomeEvents() {
    document.addEventListener('click', async e => {
      const add = e.target.closest('[data-add-event]');
      if (add) { openEventModal(add.dataset.addEvent); return; }

      const emptyAdd = e.target.closest('[data-empty-act]');
      if (emptyAdd) {
        const act = emptyAdd.dataset.emptyAct;
        if (act === 'add-exam') openEventModal('exam');
        else if (act === 'add-term') openEventModal('term');
        else if (act === 'add-etc') openEventModal('etc');
        else if (act === 'manage-classes') openClassManager();
        return;
      }

      const edit = e.target.closest('[data-ev-edit]');
      if (edit) {
        e.stopPropagation();
        const ev = Store.data().events.find(x => x.id === edit.dataset.evEdit);
        if (ev) openEventModal(ev.kind, ev);
        return;
      }
      const del = e.target.closest('[data-ev-del]');
      if (del) {
        e.stopPropagation();
        const ev = Store.data().events.find(x => x.id === del.dataset.evDel);
        if (!ev) return;
        const yes = await UI.confirm({ title: '일정 삭제', message: `"${ev.title}" 일정을 삭제할까요?`, okLabel: '삭제', danger: true });
        if (yes) { Store.deleteEvent(ev.id); UI.toast('일정을 삭제했습니다.'); }
        return;
      }
      const open = e.target.closest('[data-ev-open]');
      if (open) {
        const ev = Store.data().events.find(x => x.id === open.dataset.evOpen);
        if (ev) openEventModal(ev.kind, ev);
        return;
      }
      if (e.target.closest('#btnManageClasses')) { openClassManager(); return; }
    });
  }

  /* ============================================================
     과정(반) 관리 모달 — 7~8개 이상 추가 · 수정 · 삭제
     ============================================================ */
  function openClassManager() {
    let editId = null;
    let mode = 'list';          // list | copy
    let draft = null;           // { name, list: [{dow, s, e}] }
    let copyFrom = '';          // 복사해 올 분기
    let copyPick = [];          // 복사할 과정 이름
    let copyMode = 'skip';      // skip | rename
    let copyInitFor = null;     // copyPick 을 처음 채운 분기 (다시 그려도 선택 유지)

    const others = () => Store.terms().filter(t => t.key !== Store.currentTerm());
    const defSeats = (APP_CONFIG.termDefaults || {}).seats || 36;
    const blankDraft = () => ({ name: '', list: [], seats: defSeats, kind: 'reg', budget: 0 });

    const ctl = UI.openModal({
      title: '과정(반) 관리',
      sub: Store.termLabel(Store.currentTerm()),
      wide: true,
      body: '',
      footer: `<span class="spacer"></span><button class="btn btn--ghost" data-close="1">닫기</button>`,
      onMount(c) { c.root.querySelectorAll('[data-close]').forEach(b => b.onclick = () => c.close()); }
    });

    /* ---------- 요일별 시간 편집 ---------- */
    function draftOf(c) {
      const m = c
        ? Store.classMeta(c.name, c.term)
        : { seats: defSeats, kind: 'reg', budget: 0 };
      return {
        name: c ? c.name : '',
        list: Store.classSchedule(c).map(x => ({ dow: x.dow, s: x.s, e: x.e })),
        seats: m.seats, kind: m.kind, budget: m.budget
      };
    }

    /* 입력하는 대로 초안에 반영한다(다시 그리지 않아 커서가 튀지 않게) */
    function syncDayInput(el) {
      const dow = el.dataset.dtstart || el.dataset.dtend;
      const it = draft.list.find(x => x.dow === dow);
      if (!it) return;
      if (el.dataset.dtstart) it.s = el.value;
      else it.e = el.value;
    }

    function refreshDayTags() {
      const box = ctl.body.querySelector('#clsDayList');
      if (!box) return;
      const base = draft.list[0];
      box.querySelectorAll('.clsday').forEach(row => {
        const it = draft.list.find(x => x.dow === row.dataset.dayrow);
        const tag = row.querySelector('.clsday__tag');
        const diff = !!(it && base && (normTime(it.s) !== normTime(base.s) || normTime(it.e) !== normTime(base.e)));
        if (diff && !tag) row.insertAdjacentHTML('beforeend', '<span class="clsday__tag">다른 시간</span>');
        if (!diff && tag) tag.remove();
      });
    }

    function paintDayRows() {
      const box = ctl.body.querySelector('#clsDayList');
      if (!box) return;
      if (!draft.list.length) {
        box.innerHTML = '<div class="mhint">수업 요일을 하나 이상 눌러 주세요. 요일을 누르면 그 요일의 시작·종료 시간을 따로 정할 수 있어요.</div>';
        return;
      }
      const base = draft.list[0];
      box.innerHTML = draft.list.map(it => `
        <div class="clsday" data-dayrow="${esc(it.dow)}">
          <span class="clsday__dow">${esc(it.dow)}</span>
          <input class="field tnum" type="text" inputmode="numeric" maxlength="5" data-time data-dtstart="${esc(it.dow)}" value="${esc(it.s)}" placeholder="13:30" aria-label="${esc(it.dow)}요일 시작">
          <span class="clsday__tilde">~</span>
          <input class="field tnum" type="text" inputmode="numeric" maxlength="5" data-time data-dtend="${esc(it.dow)}" value="${esc(it.e)}" placeholder="15:00" aria-label="${esc(it.dow)}요일 종료">
          ${normTime(it.s) !== normTime(base.s) || normTime(it.e) !== normTime(base.e) ? '<span class="clsday__tag">다른 시간</span>' : ''}
        </div>`).join('');
      bindTimeFields(box);
      box.querySelectorAll('[data-dtstart], [data-dtend]').forEach(el => {
        el.oninput = () => syncDayInput(el);
        el.onblur = () => {
          syncDayInput(el);
          const v = normTime(el.value);
          if (v) { el.value = v; syncDayInput(el); } else { el.value = ''; syncDayInput(el); }
          refreshDayTags();
        };
      });
    }

    function paintDays() {
      const box = ctl.body.querySelector('#clsDows');
      if (!box) return;
      box.querySelectorAll('[data-day]').forEach(b => b.classList.toggle('is-on', draft.list.some(x => x.dow === b.dataset.day)));
    }

    function bindDayToggles() {
      ctl.body.querySelectorAll('#clsDows [data-day]').forEach(b => {
        b.onclick = () => {
          const dow = b.dataset.day;
          const i = draft.list.findIndex(x => x.dow === dow);
          if (i >= 0) {
            if (draft.list.length === 1) { UI.toast('수업 요일은 하나 이상 골라 주세요.', 'warn'); return; }
            draft.list.splice(i, 1);
          } else {
            const s = normTime((ctl.body.querySelector('#clsStart') || {}).value) || '13:30';
            const e = normTime((ctl.body.querySelector('#clsEnd') || {}).value) || '15:00';
            draft.list.push({ dow, s, e });
            draft.list.sort((a, b2) => '월화수목금토'.indexOf(a.dow) - '월화수목금토'.indexOf(b2.dow));
          }
          paintDays();
          paintDayRows();
        };
      });
    }

    /* ---------- 과정 목록 ---------- */
    function paintList() {
      const classes = Store.classes();
      const studs = Store.students();
      const editing = editId ? classes.find(c => c.id === editId) : null;
      if (!draft) draft = editing ? draftOf(editing) : blankDraft();

      const prevTerm = Store.previousTerm(Store.currentTerm());
      ctl.root.querySelector('#modalTitle').textContent = '과정(반) 관리';
      ctl.root.querySelector('#modalSub').textContent = Store.termLabel(Store.currentTerm());

      ctl.body.innerHTML = `
        <div class="clstools">
          <button type="button" class="btn btn--soft btn--sm" id="btnCopyClasses">
            <svg class="ic" viewBox="0 0 24 24"><rect x="8.2" y="8.2" width="12" height="12" rx="2.2"/><path d="M15.8 4.2H6a1.8 1.8 0 0 0-1.8 1.8v9.8"/></svg>
            다른 분기 과정 복사
          </button>
          <button type="button" class="btn btn--ghost btn--sm" id="btnTermManageFromClasses">
            <svg class="ic" viewBox="0 0 24 24"><path d="M12 5.4v13.2M5.4 12h13.2"/></svg>
            분기 추가 · 관리
          </button>
          <span class="mhint">${prevTerm ? `지난 분기(${esc(Store.termShort(prevTerm))})와 과정이 비슷하면 한 번에 가져올 수 있어요` : '다른 분기에 만든 과정을 이번 분기로 가져옵니다'}</span>
        </div>

        <div class="clslist">
          ${classes.length ? classes.map(c => {
            const mine = studs.filter(s => s.class_name === c.name);
            const act = mine.filter(s => s.status !== 'cancel').length;
            const can = mine.filter(s => s.status === 'cancel').length;
            const m = Store.classMeta(c.name, c.term);
            const kindLabel = (APP_CONFIG.classKind || {})[m.kind] || '정규반';
            return `<div class="clsrow">
              <span class="clsrow__dot clsrow__dot--${esc(c.color || 'a')}"></span>
              <span class="clsrow__name">${esc(c.name)}</span>
              <span class="clsrow__meta ${Store.classTimeVaried(c) ? 'clsrow__meta--varied' : ''}">${esc(Store.classTimeText(c))}</span>
              <span class="clsrow__n">${esc(kindLabel)} · 수강 ${act}/${m.seats}${can ? ` · 취소 ${can}` : ''}</span>
              <span class="rowacts">
                <span class="iconbtn iconbtn--edit" data-cls-edit="${esc(c.id)}" title="수정">
                  <svg class="ic" viewBox="0 0 24 24"><path d="M15.6 4.6a2.2 2.2 0 0 1 3.1 3.1L8.4 18h-3.1v-3.1Z"/></svg>
                </span>
                <span class="iconbtn iconbtn--del" data-cls-del="${esc(c.id)}" title="삭제">
                  <svg class="ic" viewBox="0 0 24 24"><path d="M4.8 7h14.4M9.4 7V5.2a1.4 1.4 0 0 1 1.4-1.4h2.4a1.4 1.4 0 0 1 1.4 1.4V7M6.8 7l.8 11.6a1.8 1.8 0 0 0 1.8 1.6h5.2a1.8 1.8 0 0 0 1.8-1.6L17.2 7"/></svg>
                </span>
              </span>
            </div>`;
          }).join('') : '<div class="mhint">아직 과정이 없습니다. 아래에서 첫 과정을 만들어 주세요.</div>'}
        </div>

        <div class="clsform">
          <div class="clsform__title">${editing ? `과정 수정 — ${esc(editing.name)}` : '새 과정 추가'}</div>
          <div class="mrow">
            <label class="mfld mfld--w15"><span>과정 이름</span>
              <input class="field" id="clsName" maxlength="20" placeholder="예: 월수 C반" value="${esc(draft.name)}">
            </label>
            <div class="mfld"><span>수업 요일</span>
              <div class="clsdows" id="clsDows">
                ${'월화수목금토'.split('').map(d => `<button type="button" data-day="${d}">${d}</button>`).join('')}
              </div>
            </div>
          </div>

          <div class="clseasy">
            <span class="clseasy__label">전체 시간</span>
            <input class="field tnum" type="text" inputmode="numeric" maxlength="5" data-time id="clsStart" value="${esc((draft.list[0] || {}).s || '13:30')}" placeholder="13:30" aria-label="전체 시작 시간">
            <span class="clseasy__tilde">~</span>
            <input class="field tnum" type="text" inputmode="numeric" maxlength="5" data-time id="clsEnd" value="${esc((draft.list[0] || {}).e || '15:00')}" placeholder="15:00" aria-label="전체 종료 시간">
            <button type="button" class="btn btn--ghost btn--sm" id="clsBulk">모든 요일에 적용</button>
          </div>

          <div class="clsdaylist" id="clsDayList"></div>

          <div class="mrow">
            <label class="mfld mfld--narrow"><span>정원(좌석)</span>
              <input class="field tnum" id="clsSeats" type="number" min="0" max="999" step="1" inputmode="numeric" value="${esc(draft.seats)}">
            </label>
            <div class="mfld"><span>구분</span>
              <div class="msectabs" id="clsKind">
                <button type="button" data-ckind="reg" class="${draft.kind !== 'qual' ? 'is-active' : ''}">정규반</button>
                <button type="button" data-ckind="qual" class="${draft.kind === 'qual' ? 'is-active' : ''}">자격반</button>
              </div>
            </div>
            <label class="mfld mfld--narrow"><span>예산변동</span>
              <input class="field tnum" id="clsBudget" type="number" step="1" inputmode="numeric" placeholder="0" value="${draft.budget ? esc(draft.budget) : ''}">
            </label>
            <div class="mfld mfld--auto" style="justify-content:flex-end">
              <button class="btn btn--primary" id="clsSave">${editing ? '저장' : '추가'}</button>
            </div>
            ${editing ? '<div class="mfld mfld--auto" style="justify-content:flex-end"><button class="btn btn--ghost" id="clsCancel">취소</button></div>' : ''}
          </div>
          <p class="mhint">정원은 엑셀 등록명부의 <b>좌석</b> · <b>잔여좌석</b>에 쓰이고, 구분(정규반/자격반)은 전교생 표의 정규반 · 자격2반 인원으로 잡힙니다. 예산변동은 그 과정의 예산변동 칸에 들어갑니다.</p>
          <p class="mhint">이름을 바꾸면 이 분기의 등록생 · 차시에도 새 이름이 함께 적용됩니다. 요일마다 시간이 다르면 위에서 요일별로 고쳐 주세요(예: 월 13:30~14:30, 수 14:20~15:20).</p>
        </div>`;

      bindDayToggles();
      paintDays();
      paintDayRows();
      bindTimeFields(ctl.body);

      ctl.body.querySelector('#btnCopyClasses').onclick = () => { mode = 'copy'; copyInitFor = null; paintCopy(); };
      ctl.body.querySelector('#btnTermManageFromClasses').onclick = () => {
        if (typeof Terms !== 'undefined' && Terms.open) Terms.open();
      };
      ctl.body.querySelectorAll('#clsKind [data-ckind]').forEach(b => {
        b.onclick = () => {
          draft.kind = b.dataset.ckind === 'qual' ? 'qual' : 'reg';
          ctl.body.querySelectorAll('#clsKind [data-ckind]').forEach(x => x.classList.toggle('is-active', x === b));
        };
      });
      const seatsEl = ctl.body.querySelector('#clsSeats');
      if (seatsEl) seatsEl.oninput = () => { draft.seats = seatsEl.value; };
      const budEl = ctl.body.querySelector('#clsBudget');
      if (budEl) budEl.oninput = () => { draft.budget = budEl.value; };

      ctl.body.querySelectorAll('[data-cls-edit]').forEach(b => b.onclick = () => {
        editId = b.dataset.clsEdit;
        const c = classes.find(x => x.id === editId);
        draft = draftOf(c);
        paintList();
        const form = ctl.body.querySelector('.clsform');
        if (form) form.scrollIntoView({ block: 'nearest' });
      });
      ctl.body.querySelectorAll('[data-cls-del]').forEach(b => b.onclick = async () => {
        const c = classes.find(x => x.id === b.dataset.clsDel);
        if (!c) return;
        const mine = studs.filter(s => s.class_name === c.name);
        const yes = await UI.confirm({
          title: '과정 삭제',
          message: mine.length
            ? `"${c.name}"에 등록생 ${mine.length}명이 있습니다. 과정과 함께 이 분기의 등록생 · 차시도 삭제됩니다. 계속할까요?`
            : `"${c.name}" 과정을 삭제할까요? 이 분기의 차시도 함께 삭제됩니다.`,
          okLabel: '삭제', danger: true
        });
        if (!yes) return;
        Store.deleteClass(c.id);
        if (editId === c.id) { editId = null; draft = blankDraft(); }
        paintList();
        UI.toast('과정을 삭제했습니다.');
      });

      const cancel = ctl.body.querySelector('#clsCancel');
      if (cancel) cancel.onclick = () => { editId = null; draft = blankDraft(); paintList(); };

      ctl.body.querySelector('#clsBulk').onclick = () => {
        const s = normTime(ctl.body.querySelector('#clsStart').value) || '13:30';
        const e = normTime(ctl.body.querySelector('#clsEnd').value) || '15:00';
        if (e <= s) { UI.toast('종료 시간이 시작보다 빠릅니다.', 'warn'); return; }
        if (!draft.list.length) { UI.toast('수업 요일을 먼저 골라 주세요.', 'warn'); return; }
        draft.list.forEach(it => { it.s = s; it.e = e; });
        paintDayRows();
        UI.toast(`모든 요일을 ${s}~${e}로 맞췄습니다.`, 'ok');
      };

      ctl.body.querySelector('#clsName').oninput = e => { draft.name = e.target.value; };

      ctl.body.querySelector('#clsSave').onclick = () => {
        const name = (ctl.body.querySelector('#clsName').value || '').trim();
        const list = draft.list.slice().sort((a, b2) => '월화수목금토'.indexOf(a.dow) - '월화수목금토'.indexOf(b2.dow));
        if (!name) { UI.toast('과정 이름을 입력해 주세요.', 'warn'); ctl.body.querySelector('#clsName').focus(); return; }
        if (!list.length) { UI.toast('수업 요일을 하나 이상 골라 주세요.', 'warn'); return; }
        if (list.some(x => !normTime(x.s) || !normTime(x.e))) {
          UI.toast('요일별 시간을 13:30 처럼 적어 주세요.', 'warn');
          return;
        }
        list.forEach(x => { x.s = normTime(x.s); x.e = normTime(x.e); });
        const bad = list.find(x => x.e <= x.s);
        if (bad) { UI.toast(`${bad.dow}요일 종료 시간이 시작보다 빠릅니다.`, 'warn'); return; }
        const dup = classes.find(c => c.name === name && c.id !== editId);
        if (dup) { UI.toast('같은 이름의 과정이 이미 있습니다.', 'warn'); return; }
        const seats = Math.max(0, Math.round(Number(draft.seats) || 0));
        const budget = Math.round(Number(draft.budget) || 0);
        const kind = draft.kind === 'qual' ? 'qual' : 'reg';
        if (editId) {
          Store.updateClass(editId, { name, schedule: list });
          Store.setClassMeta(name, { seats, kind, budget });
          UI.toast('과정을 수정했습니다.', 'ok');
          editId = null;
        } else {
          Store.addClass({ name, schedule: list });
          Store.setClassMeta(name, { seats, kind, budget });
          UI.toast('과정을 추가했습니다.', 'ok');
        }
        draft = blankDraft();
        paintList();
      };
    }

    /* ---------- 다른 분기 과정 복사 ---------- */
    function paintCopy() {
      const src = copyFrom && others().some(t => t.key === copyFrom)
        ? copyFrom
        : (Store.previousTerm(Store.currentTerm()) || (others()[0] || {}).key || '');
      copyFrom = src;
      const srcClasses = src ? Store.classes(src) : [];
      const srcStuds = src ? Store.students(src) : [];
      const exist = new Set(Store.classes().map(c => c.name));
      if (copyInitFor !== src) { copyPick = srcClasses.map(c => c.name); copyInitFor = src; }
      copyPick = copyPick.filter(n => srcClasses.some(c => c.name === n));

      ctl.root.querySelector('#modalTitle').textContent = '다른 분기 과정 복사';
      ctl.root.querySelector('#modalSub').textContent = `${src ? Store.termLabel(src) : '—'} → ${Store.termLabel(Store.currentTerm())}`;

      ctl.body.innerHTML = `
        <div class="mform">
          <div class="mrow">
            <label class="mfld mfld--w12"><span>가져올 분기</span>
              <select class="field" id="cpFrom">
                ${others().map(t => `<option value="${esc(t.key)}" ${t.key === src ? 'selected' : ''}>${esc(Store.termLabel(t.key))}</option>`).join('')}
              </select>
            </label>
            <label class="mfld"><span>같은 이름이 있을 때</span>
              <select class="field" id="cpMode">
                <option value="skip" ${copyMode === 'skip' ? 'selected' : ''}>건너뛰기</option>
                <option value="rename" ${copyMode === 'rename' ? 'selected' : ''}>이름 뒤에 (2) 붙여 추가</option>
              </select>
            </label>
          </div>

          <div class="cplist" id="cpList">
            ${srcClasses.length ? `
              <label class="cpall"><input type="checkbox" id="cpAll" ${copyPick.length === srcClasses.length ? 'checked' : ''}> <b>전체 선택</b> <span>${copyPick.length}/${srcClasses.length}개</span></label>
              ${srcClasses.map(c => {
                const n = srcStuds.filter(s => s.class_name === c.name && s.status !== 'cancel').length;
                const dup = exist.has(c.name);
                return `<label class="cprow ${dup ? 'is-dup' : ''}">
                  <input type="checkbox" data-cp="${esc(c.name)}" ${copyPick.indexOf(c.name) >= 0 ? 'checked' : ''}>
                  <span class="cprow__dot clsrow__dot--${esc(c.color || 'a')}"></span>
                  <span class="cprow__name">${esc(c.name)}</span>
                  <span class="cprow__meta">${esc(Store.classTimeText(c))}</span>
                  <span class="cprow__n">${n}명${dup ? ' · 같은 이름 있음' : ''}</span>
                </label>`;
              }).join('')}
            ` : '<div class="mhint">선택한 분기에 과정이 없습니다.</div>'}
          </div>

          <p class="mhint">과정 이름 · 요일 · 요일별 시간 · 색이 그대로 복사됩니다. 등록생은 복사되지 않으니 [다음 분기 등록]으로 이월해 주세요.</p>
        </div>

        <div class="cpacts">
          <button type="button" class="btn btn--ghost" id="cpBack">← 과정 관리로</button>
          <span class="spacer"></span>
          <button type="button" class="btn btn--primary" id="cpGo">${copyPick.length}개 복사</button>
        </div>`;

      ctl.body.querySelector('#cpFrom').onchange = e => { copyFrom = e.target.value; copyInitFor = null; paintCopy(); };
      ctl.body.querySelector('#cpMode').onchange = e => { copyMode = e.target.value; };
      const all = ctl.body.querySelector('#cpAll');
      if (all) all.onchange = e => { copyPick = e.target.checked ? srcClasses.map(c => c.name) : []; paintCopy(); };
      ctl.body.querySelectorAll('[data-cp]').forEach(cb => cb.onchange = () => {
        const n = cb.dataset.cp;
        const i = copyPick.indexOf(n);
        if (cb.checked && i < 0) copyPick.push(n);
        if (!cb.checked && i >= 0) copyPick.splice(i, 1);
        ctl.body.querySelector('#cpGo').textContent = `${copyPick.length}개 복사`;
        const allBox = ctl.body.querySelector('#cpAll');
        if (allBox) allBox.checked = copyPick.length === srcClasses.length;
      });
      ctl.body.querySelector('#cpBack').onclick = () => { mode = 'list'; editId = null; draft = blankDraft(); paintList(); };
      ctl.body.querySelector('#cpGo').onclick = async () => {
        if (!copyPick.length) { UI.toast('복사할 과정을 골라 주세요.', 'warn'); return; }
        const r = Store.copyClasses(src, copyPick, copyMode);
        mode = 'list';
        editId = null;
        draft = blankDraft();
        paintList();
        const bits = [`${r.added}개 복사`];
        if (r.skipped) bits.push(`${r.skipped}개 건너뜀`);
        UI.toast(r.added ? `${Store.termShort(Store.currentTerm())}로 ${bits.join(' · ')}` : '이미 있는 과정이라 복사하지 않았습니다.', r.added ? 'ok' : 'warn');
      };
    }

    mode = 'list';
    paintList();
  }

  return { render, openEventModal, openClassManager, bindHomeEvents, canceledStudents, activeStudents };
})();
