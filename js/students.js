/* ============================================================
   등록생 · 자격증 — 명단 · 수강 상태 · 자격증 등록
   ============================================================ */

const Students = (function () {
  const $ = id => document.getElementById(id);

  const state = {
    filterClass: 'all',
    status: 'all',
    search: '',
    sort: 'recent',     // recent | name | class
    doubleOnly: false,  // 이중수강생만 보기
    page: 1,
    pageSize: 8
  };

  function active(s) { return (s.status || 'active') !== 'cancel'; }
  function certLabel(c) {
    return [c.subject, c.grade].filter(Boolean).join(' ');
  }
  function certOfStudent(id) {
    return Store.certsOf(id).slice().sort((a, b) => (b.acquired_on || '').localeCompare(a.acquired_on || ''));
  }

  function filtered() {
    let list = Store.students();
    if (state.filterClass !== 'all') list = list.filter(s => s.class_name === state.filterClass);
    if (state.status !== 'all') list = list.filter(s => (s.status === 'cancel') === (state.status === 'cancel'));
    /* 이중수강 토글 — 반을 고른 상태면 그 반 안의 이중수강생만 걸러진다 */
    if (state.doubleOnly) {
      const dblMap = Store.doubleMap();
      list = list.filter(s => Store.doubleOf(s, dblMap).on);
    }
    const q = state.search.trim();
    if (q) {
      const dq = digits(q);
      list = list.filter(s => {
        const info = Store.studentInfo(s);
        return s.name.includes(q)
          || (dq && digits(s.phone).includes(dq))
          || info.grade.includes(q) || info.ban.includes(q) || info.place.includes(q);
      });
    }
    const sorters = {
      recent: (a, b) => (b.reg_date || '').localeCompare(a.reg_date || '') || a.name.localeCompare(b.name),
      name: (a, b) => a.name.localeCompare(b.name, 'ko'),
      class: (a, b) => (a.class_name || '').localeCompare(b.class_name || '') || a.name.localeCompare(b.name, 'ko')
    };
    return list.sort(sorters[state.sort] || sorters.recent);
  }

  /* ---------- 필터 칩 ---------- */
  function renderChips() {
    const box = $('classChips');
    const studs = Store.students();
    const classes = Store.classes();
    const total = studs.length;
    let html = `<button class="chip ${state.filterClass === 'all' ? 'is-active' : ''}" data-cls="all">전체 <em>${total}</em></button>`;
    classes.forEach(c => {
      const n = studs.filter(s => s.class_name === c.name).length;
      html += `<button class="chip chip--${esc(c.color || 'a')} ${state.filterClass === c.name ? 'is-active' : ''}" data-cls="${esc(c.name)}">
        <span class="dot"></span>${esc(c.name)} <em>${n}</em></button>`;
    });
    box.innerHTML = html;
    renderDoubleChip(studs);
  }

  /* 이중수강 필터 칩 — 지금 고른 반 안의 이중수강생 수를 함께 보여 준다 */
  function renderDoubleChip(studs) {
    const btn = $('doubleFilterBtn');
    if (!btn) return;
    const dblMap = Store.doubleMap();
    const base = (studs || Store.students()).filter(s => state.filterClass === 'all' || s.class_name === state.filterClass);
    const n = base.filter(s => Store.doubleOf(s, dblMap).on).length;
    const em = $('doubleCount');
    if (em) em.textContent = n;
    btn.classList.toggle('is-active', state.doubleOnly);
    btn.classList.toggle('is-quiet', !n && !state.doubleOnly);
    if (btn.setAttribute) btn.setAttribute('aria-pressed', state.doubleOnly ? 'true' : 'false');
  }

  /* 이중수강 배지 — 같은 학생이 다른 과정에도 등록되어 있거나 수동으로 '이중수강'을 적었을 때 */
  function doubleBadge(dbl, info) {
    if (!dbl || !dbl.on) return '';
    const tip = dbl.auto
      ? `이중수강 — 같은 학생이 ${dbl.classes.join(' · ')}에 함께 등록되어 있습니다`
      : `이중수강${info && info.dbl ? ' ' + info.dbl : ''}`;
    return `<span class="kbadge kbadge--double" title="${esc(tip)}">이중수강</span>`;
  }

  /* 신규 · 재수강 배지 */
  function kindBadge(info) {
    return info.kind === 'retake'
      ? '<span class="kbadge kbadge--retake">재수강</span>'
      : '<span class="kbadge kbadge--new">신규</span>';
  }
  /* 학년 · 반 · 번호 · 하교 후 이동장소 — '3학년 2반 15번' + ' · 돌봄교실' */
  function gradeLine(info) {
    const head = [];
    if (info.grade) head.push(`${info.grade}학년`);
    if (info.ban) head.push(`${info.ban}반`);
    if (info.no) head.push(`${info.no}번`);
    const bits = [];
    if (head.length) bits.push(esc(head.join(' ')));
    if (info.place) bits.push(esc(info.place));
    return bits;
  }

  /* ---------- 재수강(다음 분기 자동 등록) ---------- */
  function toastAutoEnroll(r) {
    if (!r) return;
    if (r.ok && r.dup) {
      UI.toast(`다음 분기(${r.label}) ${r.className}에 이미 등록되어 있습니다.`, 'warn');
      return;
    }
    if (r.ok) {
      UI.toast(`다음 분기(${r.label}) ${r.className}에도 자동 등록했습니다.`, 'ok');
      if (r.classCreated) UI.toast(`다음 분기에 없던 ${r.className} 과정도 함께 만들었습니다.`, 'ok');
      return;
    }
    if (r.reason === 'no-next-term') {
      UI.toast('이 분기가 마지막이라 다음 분기가 없습니다. [분기 관리]에서 + 분기를 먼저 추가해 주세요.', 'warn');
      return;
    }
    if (r.reason === 'no-class') UI.toast('이 분기에 과정(반)이 없어 다음 분기에 등록하지 못했습니다.', 'warn');
  }

  /* 구분(신규/재수강)만 바로 저장 — 기존 메모 · 학년 · 반은 그대로 둔다 */
  function saveKind(id, kind) {
    const s = Store.data().students.find(x => x.id === id);
    if (!s) return null;
    const i = Store.studentInfo(s);
    return Store.updateStudent(id, { memo: Store.memoFrom(i, { kind }) });
  }

  /* 명단 · 카드의 재수강 버튼 — 누르면 다음 분기에 바로 등록 */
  function toggleRetake(id) {
    const s = Store.data().students.find(x => x.id === id);
    if (!s) return;
    const info = Store.studentInfo(s);
    if (info.kind === 'retake') {
      saveKind(id, 'new');
      const found = Store.nextEnrollmentOf(s);
      UI.toast(found.row
        ? `${s.name} · 이번 분기는 신규로 바꿨습니다. 다음 분기(${found.label}) 등록은 그대로 남아 있습니다.`
        : `${s.name} · 이번 분기 구분을 신규로 바꿨습니다.`, 'warn');
      return;
    }
    const r = Store.autoEnrollNext(id);
    if (r && r.ok) saveKind(id, 'retake');
    else if (r && r.reason === 'no-next-term') {
      /* 다음 분기가 없으면 구분만 재수강으로 두고 분기를 만들어 달라고 알린다 */
      saveKind(id, 'retake');
    }
    toastAutoEnroll(r);
  }

  /* 재수강 버튼 설명 · 등록됨 표시 */
  function retakeAttrs(s) {
    const found = Store.nextEnrollmentOf(s);
    const on = !!found.row;
    const noNext = !Store.autoNextTerm(s.term || Store.currentTerm()).key;
    const label = on
      ? `다음 분기(${found.label}) ${found.row.class_name}에 등록됨 — 누르면 신규로`
      : noNext
        ? '다음 분기가 없습니다 — 분기 관리에서 + 분기를 먼저 추가해 주세요'
        : '재수강 · 다음 분기에 자동 등록';
    return { on, label };
  }

  /* 목록이 비었을 때 — 필터 때문에 비었는지, 정말 등록생이 없는지 구분해서 알린다 */
  let emptyDefault = '';
  function paintEmpty() {
    const box = $('rosterEmpty');
    if (!emptyDefault) emptyDefault = box.innerHTML;
    const narrowed = state.doubleOnly || !!state.search.trim() || state.filterClass !== 'all' || state.status !== 'all';
    if (narrowed) {
      box.innerHTML = `<b>조건에 맞는 등록생이 없습니다</b>
        <span>${state.doubleOnly
          ? '이중수강으로 표시된 등록생이 없습니다. 다른 반을 고르거나 필터를 끄면 전체 명단이 보입니다.'
          : '검색어나 필터를 바꿔 보세요.'}</span>
        <button class="btn btn--soft" id="btnClearFilters" style="margin-top:8px;height:32px">필터 해제</button>`;
    } else if (emptyDefault) {
      box.innerHTML = emptyDefault;
    }
  }

  /* ---------- 명단 ---------- */
  function renderRoster() {
    const list = filtered();
    const body = $('rosterBody');
    const empty = $('rosterEmpty');
    const dblMap = Store.doubleMap();
    const total = list.length;
    const pages = Math.max(1, Math.ceil(total / state.pageSize));
    if (state.page > pages) state.page = pages;
    const start = (state.page - 1) * state.pageSize;
    const rows = list.slice(start, start + state.pageSize);

    $('rosterSub').textContent = `${total}명 중 ${rows.length}명 표시 · ${state.page}/${pages}페이지`;

    if (!rows.length) {
      body.innerHTML = '';
      $('rosterCards').innerHTML = '';
      paintEmpty();
      empty.hidden = false;
      $('pager').innerHTML = '';
      return;
    }
    empty.hidden = true;

    body.innerHTML = rows.map((s, i) => {
      const cls = Store.findClass(s.class_name) || { color: 'a' };
      const info = Store.studentInfo(s);
      const dbl = Store.doubleOf(s, dblMap);
      const retake = retakeAttrs(s);
      const certs = certOfStudent(s.id);
      const certHtml = certs.length
        ? `<span class="certcell">
             <span class="certchip ${certs[0].status === 'plan' ? 'certchip--plan' : ''}">${esc(certLabel(certs[0]))}</span>
             ${certs.length > 1 ? `<span class="certchip certchip--more">+${certs.length - 1}</span>` : ''}
           </span>`
        : `<span class="certnone">—</span>`;
      const isNew = s.reg_date && D.diff(s.reg_date, D.todayISO()) <= 7 && D.diff(s.reg_date, D.todayISO()) >= 0;
      const statusPill = s.status === 'cancel'
        ? `<span class="statuspill statuspill--cancel" title="취소일 ${esc(s.cancel_date || '—')}">수강취소</span>`
        : `<span class="statuspill statuspill--done">수강중</span>`;

      return `<tr data-row="${esc(s.id)}">
        <td class="c-no">${start + i + 1}</td>
        <td class="c-class"><span class="tag tag--${esc(cls.color || 'a')}" title="${esc(cls.name ? Store.classTimeText(cls) : '')}">${esc(s.class_name)}</span></td>
        <td class="c-name"><b>${esc(s.name)}</b>${kindBadge(info)}${doubleBadge(dbl, info)}${isNew ? '<span class="newdot"></span>' : ''}</td>
        <td class="c-grade tnum">${info.grade ? esc(info.grade) : '<span class="memo--empty">—</span>'}</td>
        <td class="c-ban tnum">${info.ban ? esc(info.ban) : '<span class="memo--empty">—</span>'}</td>
        <td class="c-num tnum">${info.no ? esc(info.no) : '<span class="memo--empty">—</span>'}</td>
        <td class="c-place">${info.place ? esc(info.place) : '<span class="memo--empty">—</span>'}</td>
        <td class="c-tel">${esc(prettyPhone(s.phone) || '—')}</td>
        <td class="c-date">${esc(s.reg_date || '—')}</td>
        <td class="c-status">${statusPill}</td>
        <td class="c-cert">${certHtml}</td>
        <td class="c-memo">${info.memo ? esc(info.memo) : '<span class="memo--empty">—</span>'}</td>
        <td class="c-manage">
          <span class="rowacts">
            <span class="iconbtn iconbtn--edit" data-edit="${esc(s.id)}" title="수정">
              <svg class="ic" viewBox="0 0 24 24"><path d="M15.6 4.6a2.2 2.2 0 0 1 3.1 3.1L8.4 18h-3.1v-3.1Z"/></svg>
            </span>
            <span class="iconbtn iconbtn--cert" data-cert="${esc(s.id)}" title="자격증 관리">
              <svg class="ic" viewBox="0 0 24 24"><circle cx="12" cy="9.4" r="5.4"/><path d="m8.6 13.8-1.2 6.2 4.6-2.6 4.6 2.6-1.2-6.2"/></svg>
            </span>
            <span class="iconbtn iconbtn--retake ${retake.on ? 'is-on' : ''}" data-retake="${esc(s.id)}" title="${esc(retake.label)}">
              <svg class="ic" viewBox="0 0 24 24"><path d="M4 7.4h10.4a3.4 3.4 0 0 1 3.4 3.4v6.4"/><path d="m14.4 14.4 3.4 3.4 3.4-3.4"/><path d="M4 7.4V4.2M4 7.4V11"/></svg>
            </span>
            <span class="iconbtn iconbtn--del" data-del="${esc(s.id)}" title="삭제">
              <svg class="ic" viewBox="0 0 24 24"><path d="M4.8 7h14.4M9.4 7V5.2a1.4 1.4 0 0 1 1.4-1.4h2.4a1.4 1.4 0 0 1 1.4 1.4V7M6.8 7l.8 11.6a1.8 1.8 0 0 0 1.8 1.6h5.2a1.8 1.8 0 0 0 1.8-1.6L17.2 7"/></svg>
            </span>
          </span>
        </td>
      </tr>`;
    }).join('');

    renderCards(rows, start, dblMap);
    renderPager(pages);
  }

  /* 휴대폰용 카드 명단 */
  function renderCards(rows, start, dblMap) {
    const box = $('rosterCards');
    box.innerHTML = rows.map((s, i) => {
      const cls = Store.findClass(s.class_name) || { color: 'a' };
      const info = Store.studentInfo(s);
      const dbl = Store.doubleOf(s, dblMap);
      const retake = retakeAttrs(s);
      const certs = certOfStudent(s.id);
      const certHtml = certs.length
        ? `<span class="certchip ${certs[0].status === 'plan' ? 'certchip--plan' : ''}">${esc(certLabel(certs[0]))}</span>` +
          (certs.length > 1 ? `<span class="certchip certchip--more">+${certs.length - 1}</span>` : '')
        : '<span class="certnone">자격증 없음</span>';
      const statusPill = s.status === 'cancel'
        ? `<span class="statuspill statuspill--cancel">수강취소</span>`
        : `<span class="statuspill statuspill--done">수강중</span>`;
      const line1 = gradeLine(info).join(' · ');
      const extras = [
        info.sib ? `형제 ${info.sib}` : '',
        (dbl.on ? `이중수강${dbl.auto && dbl.others.length ? ' ' + dbl.others.join('·') : (info.dbl ? ' ' + info.dbl : '')}` : ''),
        info.adv ? `심화 ${info.adv}` : '',
        info.note
      ].filter(Boolean).join(' · ');
      return `<div class="scard">
        <div class="scard__top">
          <span class="tag tag--${esc(cls.color || 'a')}" title="${esc(cls.name ? Store.classTimeText(cls) : '')}">${esc(s.class_name)}</span>
          <b class="scard__name">${esc(s.name)}</b>
          ${kindBadge(info)}
          ${doubleBadge(dbl, info)}
          ${statusPill}
        </div>
        ${line1 ? `<div class="scard__meta scard__meta--info">${line1}</div>` : ''}
        ${extras ? `<div class="scard__meta">${esc(extras)}</div>` : ''}
        <div class="scard__meta">${esc(prettyPhone(s.phone) || '전화번호 없음')} · ${esc(s.reg_date || '')}${s.cancel_date ? ` · 취소 ${esc(s.cancel_date)}` : ''}</div>
        ${info.memo ? `<div class="scard__meta">${esc(info.memo)}</div>` : ''}
        <div class="scard__cert">${certHtml}</div>
        <div class="scard__acts">
          <button class="scard__act" data-edit="${esc(s.id)}">
            <svg class="ic" viewBox="0 0 24 24"><path d="M15.6 4.6a2.2 2.2 0 0 1 3.1 3.1L8.4 18h-3.1v-3.1Z"/></svg>수정
          </button>
          <button class="scard__act scard__act--cert" data-cert="${esc(s.id)}">
            <svg class="ic" viewBox="0 0 24 24"><circle cx="12" cy="9.4" r="5.4"/><path d="m8.6 13.8-1.2 6.2 4.6-2.6 4.6 2.6-1.2-6.2"/></svg>자격증
          </button>
          <button class="scard__act scard__act--retake ${retake.on ? 'is-on' : ''}" data-retake="${esc(s.id)}" title="${esc(retake.label)}">
            <svg class="ic" viewBox="0 0 24 24"><path d="M4 7.4h10.4a3.4 3.4 0 0 1 3.4 3.4v6.4"/><path d="m14.4 14.4 3.4 3.4 3.4-3.4"/><path d="M4 7.4V4.2M4 7.4V11"/></svg>${retake.on ? '등록됨' : '재수강'}
          </button>
          <button class="scard__act scard__act--del" data-del="${esc(s.id)}" title="삭제">
            <svg class="ic" viewBox="0 0 24 24"><path d="M4.8 7h14.4M9.4 7V5.2a1.4 1.4 0 0 1 1.4-1.4h2.4a1.4 1.4 0 0 1 1.4 1.4V7M6.8 7l.8 11.6a1.8 1.8 0 0 0 1.8 1.6h5.2a1.8 1.8 0 0 0 1.8-1.6L17.2 7"/></svg>
          </button>
        </div>
      </div>`;
    }).join('');
  }

  function renderPager(pages) {
    const box = $('pager');
    if (pages <= 1) { box.innerHTML = ''; return; }
    const nums = [];
    for (let p = 1; p <= pages; p++) {
      if (pages > 7 && p > 2 && p < pages - 1 && Math.abs(p - state.page) > 1) {
        if (nums[nums.length - 1] !== '…') nums.push('…');
        continue;
      }
      nums.push(p);
    }
    box.innerHTML = `<button data-page="${state.page - 1}"><svg class="ic" viewBox="0 0 24 24"><path d="m14 6-6 6 6 6"/></svg></button>` +
      nums.map(n => n === '…'
        ? '<button disabled style="color:var(--ink-4)">…</button>'
        : `<button class="${n === state.page ? 'is-active' : ''}" data-page="${n}">${n}</button>`).join('') +
      `<button data-page="${state.page + 1}"><svg class="ic" viewBox="0 0 24 24"><path d="m10 6 6 6-6 6"/></svg></button>`;
  }

  /* ---------- 머리 요약 ---------- */
  function renderSummary() {
    const studs = Store.students();
    const act = studs.filter(active).length;
    const can = studs.length - act;
    const week = D.addDays(D.todayISO(), -6);
    const recent = studs.filter(s => (s.reg_date || '') >= week && active(s)).length;
    const certs = Store.allCerts();
    $('studentTotal').textContent = act;
    $('cancelTotal').textContent = can;
    $('newWeekCount').textContent = `${recent}명`;
    $('certTotalCount').textContent = `${certs.length}건`;
  }

  /* ---------- 과정 선택(빠른 등록 · 수정 모달) ---------- */
  function renderQuickClass() {
    const sel = $('qClass');
    const classes = Store.classes();
    const prev = sel.value;
    sel.innerHTML = classes.map(c => `<option value="${esc(c.name)}">${esc(c.name)}</option>`).join('');
    if (prev && classes.some(c => c.name === prev)) sel.value = prev;
    else if (state.filterClass !== 'all' && classes.some(c => c.name === state.filterClass)) sel.value = state.filterClass;
  }

  function render() {
    if (!Store.teacherInfo()) return;
    renderSummary();
    renderChips();
    renderQuickClass();
    renderRoster();
  }

  /* ============================================================
     학생 등록 · 수정 모달
     ============================================================ */
  function openStudentModal(id) {
    const s = id ? Store.data().students.find(x => x.id === id) : null;
    const info = Store.studentInfo(s);
    const classes = Store.classes();
    if (!classes.length) {
      UI.toast('먼저 과정(반)을 만들어 주세요.', 'warn');
      Home.openClassManager();
      return;
    }

    UI.openModal({
      title: s ? '등록생 수정' : '등록생 등록',
      sub: Store.termLabel(Store.currentTerm()),
      body: `
      <div class="mform">
        <div class="mrow">
          <label class="mfld"><span>이름</span>
            <input class="field" id="stName" maxlength="20" placeholder="예: 김서준" value="${esc(s ? s.name : '')}">
          </label>
          <label class="mfld"><span>과정(반)</span>
            <select class="field" id="stClass">
              ${classes.map(c => `<option value="${esc(c.name)}" ${s && s.class_name === c.name ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}
            </select>
          </label>
        </div>
        <div class="mrow">
          <label class="mfld mfld--narrow"><span>학년</span>
            <input class="field tnum" id="stGrade" maxlength="2" inputmode="numeric" placeholder="3" value="${esc(info.grade)}">
          </label>
          <label class="mfld mfld--narrow"><span>반</span>
            <input class="field tnum" id="stBan" maxlength="2" inputmode="numeric" placeholder="2" value="${esc(info.ban)}">
          </label>
          <label class="mfld mfld--narrow"><span>번호</span>
            <input class="field tnum" id="stNo" maxlength="4" inputmode="numeric" placeholder="15" value="${esc(info.no)}">
          </label>
          <label class="mfld mfld--w15"><span>하교 후 이동장소</span>
            <input class="field" id="stPlace" maxlength="24" list="stPlaceList" placeholder="예: 돌봄교실" value="${esc(info.place)}">
            <datalist id="stPlaceList">${(APP_CONFIG.goPlaces || []).map(x => `<option value="${esc(x)}">`).join('')}</datalist>
          </label>
        </div>
        <div class="msection"><span>구분</span>
          <div class="msectabs msectabs--kind" id="stKind">
            <button type="button" data-kind="new" class="${info.kind === 'retake' ? '' : 'is-active'}">신규</button>
            <button type="button" data-kind="retake" class="${info.kind === 'retake' ? 'is-active' : ''}">재수강 · 다음 분기 자동</button>
          </div>
          <p class="mhint" id="stKindHint"></p>
        </div>
        <div class="mrow">
          <label class="mfld"><span>전화번호</span>
            <input class="field" id="stPhone" type="tel" maxlength="16" placeholder="010-0000-0000" value="${esc(s ? s.phone : '')}">
          </label>
          <label class="mfld"><span>등록일</span>
            <input class="field" id="stReg" type="date" value="${esc(s ? s.reg_date : D.todayISO())}">
          </label>
        </div>
        <div class="msection"><span>추가 정보 — 엑셀 등록명부 열</span>
          <div class="mrow">
            <label class="mfld"><span>형제여부</span>
              <input class="field" id="stSib" maxlength="18" placeholder="예: 이하빈 동생" value="${esc(info.sib)}">
            </label>
            <label class="mfld mfld--w12"><span>이중수강</span>
              <input class="field" id="stDbl" maxlength="12" list="stYesNo" placeholder="예" value="${esc(info.dbl)}">
            </label>
            <label class="mfld mfld--w12"><span>재등록</span>
              <input class="field" id="stRereg" maxlength="12" list="stYesNo" placeholder="-" value="${esc(info.rereg)}">
            </label>
            <label class="mfld mfld--w12"><span>심화신청여부</span>
              <input class="field" id="stAdv" maxlength="12" list="stYesNo" placeholder="-" value="${esc(info.adv)}">
            </label>
            <datalist id="stYesNo"><option value="예"></option><option value="아니오"></option></datalist>
          </div>
          <p class="mhint" id="stDblHint" hidden></p>
          <div class="mrow">
            <label class="mfld"><span>특이사항</span>
              <input class="field" id="stNote" maxlength="40" placeholder="예: 지정석 필요 · 알레르기" value="${esc(info.note)}">
            </label>
          </div>
        </div>
        <div class="mrow">
          <label class="mfld"><span>수강 상태</span>
            <select class="field" id="stStatus">
              <option value="active" ${!s || s.status !== 'cancel' ? 'selected' : ''}>수강중</option>
              <option value="cancel" ${s && s.status === 'cancel' ? 'selected' : ''}>수강취소</option>
            </select>
          </label>
          <label class="mfld" id="stCancelWrap" ${s && s.status === 'cancel' ? '' : 'hidden'}><span>취소일</span>
            <input class="field" id="stCancel" type="date" value="${esc(s ? (s.cancel_date || D.todayISO()) : D.todayISO())}">
          </label>
        </div>
        <label class="mfld"><span>비고</span>
          <input class="field" id="stMemo" maxlength="80" placeholder="예: 하교 15:40 · 지정석 7번" value="${esc(info.memo)}">
        </label>
        <p class="mhint">학년 · 반 · 번호 · 하교 후 이동장소 · 추가 정보는 명단 · 휴대폰 카드 · 엑셀 등록명부에 함께 나가고, 구분은 신규/재수강 배지로 표시됩니다. <b>재수강</b>을 고르면 다음 분기에도 바로 등록되고, 그 분기에 이 과정이 없으면 요일 · 시간 그대로 함께 만들어집니다.</p>
      </div>`,
      footer: `${s ? '<button class="btn btn--danger" id="stDelete">삭제</button><span class="spacer"></span>' : ''}
        <button class="btn btn--ghost" data-close="1">취소</button>
        <button class="btn btn--primary" id="stSave">${s ? '저장' : '등록하기'}</button>`,
      onMount(ctl) {
        ctl.root.querySelectorAll('[data-close]').forEach(b => b.onclick = () => ctl.close());
        /* 같은 학생이 다른 과정에도 등록되어 있으면 이중수강으로 안내 (수동 입력이 비어 있어도) */
        const dblNow = id ? Store.doubleOf(s) : null;
        const dblHint = ctl.body.querySelector('#stDblHint');
        if (dblNow && dblNow.auto && dblHint) {
          dblHint.hidden = false;
          dblHint.innerHTML = dblNow.others.length
            ? `이중수강 — 같은 학생이 <b>${esc(dblNow.others.join(' · '))}</b>에도 등록되어 있습니다.`
            : `이중수강 — 같은 이름이 여러 과정에 등록되어 있습니다.`;
        }
        const stSel = ctl.body.querySelector('#stStatus');
        const cancelWrap = ctl.body.querySelector('#stCancelWrap');
        stSel.onchange = () => {
          cancelWrap.hidden = stSel.value !== 'cancel';
        };

        let kind = info.kind === 'retake' ? 'retake' : 'new';
        const kindBtns = ctl.body.querySelectorAll('#stKind button');
        const kindHint = ctl.body.querySelector('#stKindHint');
        const nextRes = Store.autoNextTerm(Store.currentTerm());
        const nextLabel = Store.autoNextLabel(nextRes);
        const hasNext = !!nextRes.key;
        const paintKindHint = () => {
          if (!kindHint) return;
          if (!hasNext) {
            kindHint.innerHTML = '이 분기가 마지막이라 다음 분기가 없습니다. 상단 <b>[＋ 분기]</b>에서 분기를 먼저 추가하면 재수강이 그 분기로 이어집니다.';
            return;
          }
          kindHint.innerHTML = kind === 'retake'
            ? `<b>${esc(nextLabel)}</b>에 재수강으로 등록됩니다 — 이미 등록된 학생은 누르는 즉시, 새로 넣는 학생은 저장할 때 등록되고, 이미 있으면 중복으로 만들지 않습니다.`
            : `재수강을 고르면 <b>${esc(nextLabel)}</b>에도 자동 등록됩니다.`;
        };
        paintKindHint();
        kindBtns.forEach(b => b.onclick = () => {
          const next = b.dataset.kind === 'retake' ? 'retake' : 'new';
          if (next === kind) return;
          kind = next;
          kindBtns.forEach(x => x.classList.toggle('is-active', x === b));
          paintKindHint();
          /* 이미 등록된 학생은 누르는 즉시 다음 분기에 등록 */
          if (kind === 'retake' && s) {
            saveKind(s.id, 'retake');
            toastAutoEnroll(Store.autoEnrollNext(s.id));
          }
        });

        ctl.foot.querySelector('#stSave').onclick = () => {
          const name = ctl.body.querySelector('#stName').value.trim();
          const cls = ctl.body.querySelector('#stClass').value;
          const grade = ctl.body.querySelector('#stGrade').value.trim();
          const ban = ctl.body.querySelector('#stBan').value.trim();
          const no = ctl.body.querySelector('#stNo').value.trim();
          const place = ctl.body.querySelector('#stPlace').value.trim();
          const phone = ctl.body.querySelector('#stPhone').value.trim();
          const reg = ctl.body.querySelector('#stReg').value || D.todayISO();
          const status = stSel.value;
          const cancelDate = ctl.body.querySelector('#stCancel').value || D.todayISO();
          const sib = ctl.body.querySelector('#stSib').value.trim();
          const dbl = ctl.body.querySelector('#stDbl').value.trim();
          const rereg = ctl.body.querySelector('#stRereg').value.trim();
          const adv = ctl.body.querySelector('#stAdv').value.trim();
          const note = ctl.body.querySelector('#stNote').value.trim();
          const memo = Store.studentMemo({
            grade, ban, no, place, kind, link: info.link, memo: ctl.body.querySelector('#stMemo').value,
            sib, dbl, rereg, adv, note
          });
          if (!name) { UI.toast('이름을 입력해 주세요.', 'warn'); ctl.body.querySelector('#stName').focus(); return; }
          const payload = { name, class_name: cls, phone, reg_date: reg, status, cancel_date: status === 'cancel' ? cancelDate : null, memo };
          let saved;
          if (s) { saved = Store.updateStudent(s.id, payload); UI.toast('등록생 정보를 수정했습니다.', 'ok'); }
          else { saved = Store.addStudent(payload); UI.toast(`${name} 학생을 등록했습니다.`, 'ok'); }
          ctl.close();
          /* 재수강이면 별도 메뉴 없이 다음 분기에 바로 등록 */
          if (kind === 'retake' && saved && !(s && Store.nextEnrollmentOf(saved).row)) {
            toastAutoEnroll(Store.autoEnrollNext(saved.id));
          }
        };

        if (s) {
          ctl.foot.querySelector('#stDelete').onclick = async () => {
            const yes = await UI.confirm({ title: '등록생 삭제', message: `"${s.name}" 학생과 자격증 기록을 삭제할까요?`, okLabel: '삭제', danger: true });
            if (!yes) return;
            Store.deleteStudent(s.id);
            ctl.close();
            UI.toast('등록생을 삭제했습니다.');
          };
        }
      }
    });
  }

  /* ============================================================
     자격증 관리 모달
     ============================================================ */
  function openCertModal(studentId) {
    const s = Store.data().students.find(x => x.id === studentId);
    if (!s) return;
    let editId = null;

    const ctl = UI.openModal({
      title: `${s.name} · 자격증`,
      sub: `${s.class_name} · ${Store.termLabel(Store.currentTerm())}`,
      wide: true,
      body: '',
      footer: `<span class="spacer"></span><button class="btn btn--ghost" data-close="1">닫기</button>`,
      onMount(c) { c.root.querySelectorAll('[data-close]').forEach(b => b.onclick = () => c.close()); }
    });

    function paint() {
      const certs = certOfStudent(s.id);
      const editing = editId ? certs.find(c => c.id === editId) : null;
      const done = certs.filter(c => c.status === 'done').length;
      const plan = certs.filter(c => c.status === 'plan').length;

      ctl.root.querySelector('#modalSub').textContent =
        `${s.class_name} · 취득 ${done}건 · 응시예정 ${plan}건`;

      ctl.body.innerHTML = `
        <div class="certlist">
          ${certs.length ? certs.map(c => `
            <div class="certrow">
              <span class="statuspill statuspill--${c.status === 'done' ? 'done' : c.status === 'plan' ? 'plan' : 'cancel'}">${esc(APP_CONFIG.certStatus[c.status] || '취득완료')}</span>
              <span class="certrow__body">
                <span class="certrow__t">${esc(certLabel(c) || '자격증')}</span>
                <span class="certrow__m">${c.acquired_on ? esc(D.full(c.acquired_on)) : '날짜 미정'}</span>
              </span>
              <span class="rowacts">
                <span class="iconbtn iconbtn--edit" data-cert-edit="${esc(c.id)}" title="수정">
                  <svg class="ic" viewBox="0 0 24 24"><path d="M15.6 4.6a2.2 2.2 0 0 1 3.1 3.1L8.4 18h-3.1v-3.1Z"/></svg>
                </span>
                <span class="iconbtn iconbtn--del" data-cert-del="${esc(c.id)}" title="삭제">
                  <svg class="ic" viewBox="0 0 24 24"><path d="M4.8 7h14.4M9.4 7V5.2a1.4 1.4 0 0 1 1.4-1.4h2.4a1.4 1.4 0 0 1 1.4 1.4V7M6.8 7l.8 11.6a1.8 1.8 0 0 0 1.8 1.6h5.2a1.8 1.8 0 0 0 1.8-1.6L17.2 7"/></svg>
                </span>
              </span>
            </div>`).join('')
            : '<div class="mhint" style="padding:6px 2px 10px">등록된 자격증이 없습니다. 아래에서 첫 자격증을 추가해 주세요. (예: ITQ 엑셀 A등급 · 취득완료)</div>'}
        </div>

        <div class="cert-form">
          <div class="cert-form__title">${editing ? '자격증 수정' : '자격증 추가'}</div>
          <div class="mrow">
            <label class="mfld" style="flex:1.3 1 0"><span>종목</span>
              <input class="field" id="certSubject" list="certSubjectList" maxlength="24" placeholder="ITQ 엑셀" value="${esc(editing ? editing.subject : '')}">
              <datalist id="certSubjectList">${APP_CONFIG.certSubjects.map(x => `<option value="${esc(x)}">`).join('')}</datalist>
            </label>
            <label class="mfld"><span>급수 · 등급</span>
              <input class="field" id="certGrade" list="certGradeList" maxlength="12" placeholder="A등급" value="${esc(editing ? editing.grade : '')}">
              <datalist id="certGradeList">${APP_CONFIG.certGrades.map(x => `<option value="${esc(x)}">`).join('')}</datalist>
            </label>
          </div>
          <div class="mrow">
            <label class="mfld"><span>취득일 · 예정일</span>
              <input class="field" id="certDate" type="date" value="${esc(editing ? (editing.acquired_on || '') : D.todayISO())}">
            </label>
            <label class="mfld"><span>상태</span>
              <select class="field" id="certStatus">
                <option value="done" ${!editing || editing.status === 'done' ? 'selected' : ''}>취득완료</option>
                <option value="plan" ${editing && editing.status === 'plan' ? 'selected' : ''}>응시예정</option>
                <option value="cancel" ${editing && editing.status === 'cancel' ? 'selected' : ''}>취소</option>
              </select>
            </label>
            <div class="mfld" style="justify-content:flex-end">
              <button class="btn btn--primary" id="certSave" style="height:34px">${editing ? '저장' : '추가'}</button>
            </div>
            ${editing ? '<div class="mfld" style="justify-content:flex-end"><button class="btn btn--ghost" id="certCancel" style="height:34px">취소</button></div>' : ''}
          </div>
        </div>`;

      ctl.body.querySelectorAll('[data-cert-edit]').forEach(b => b.onclick = () => { editId = b.dataset.certEdit; paint(); });
      ctl.body.querySelectorAll('[data-cert-del]').forEach(b => b.onclick = async () => {
        const yes = await UI.confirm({ title: '자격증 삭제', message: '이 자격증 기록을 삭제할까요?', okLabel: '삭제', danger: true });
        if (!yes) return;
        Store.deleteCert(b.dataset.certDel);
        if (editId === b.dataset.certDel) editId = null;
        paint();
        UI.toast('자격증을 삭제했습니다.');
      });
      const cc = ctl.body.querySelector('#certCancel');
      if (cc) cc.onclick = () => { editId = null; paint(); };

      ctl.body.querySelector('#certSave').onclick = () => {
        const subject = ctl.body.querySelector('#certSubject').value.trim();
        const grade = ctl.body.querySelector('#certGrade').value.trim();
        const date = ctl.body.querySelector('#certDate').value || null;
        const status = ctl.body.querySelector('#certStatus').value;
        if (!subject) { UI.toast('종목을 입력해 주세요.', 'warn'); ctl.body.querySelector('#certSubject').focus(); return; }
        if (editId) {
          Store.updateCert(editId, { subject, grade, acquired_on: date, status });
          UI.toast('자격증을 수정했습니다.', 'ok');
          editId = null;
        } else {
          Store.addCert({ student_id: s.id, subject, grade, acquired_on: date, status });
          UI.toast(`${subject} 자격증을 추가했습니다.`, 'ok');
        }
        paint();
      };
    }

    paint();
  }

  /* ============================================================
     이벤트 바인딩
     ============================================================ */
  function bind() {
    document.addEventListener('click', async e => {
      /* 이중수강 필터 토글 */
      if (e.target.closest('#doubleFilterBtn')) {
        state.doubleOnly = !state.doubleOnly;
        state.page = 1;
        render();
        return;
      }

      if (e.target.closest('#btnClearFilters')) {
        state.doubleOnly = false;
        state.filterClass = 'all';
        state.status = 'all';
        state.search = '';
        if ($('studentSearch')) $('studentSearch').value = '';
        if ($('statusFilter')) $('statusFilter').value = 'all';
        state.page = 1;
        render();
        return;
      }

      const chip = e.target.closest('#classChips .chip');
      if (chip && chip.dataset.cls) { state.filterClass = chip.dataset.cls; state.page = 1; render(); return; }

      const pageBtn = e.target.closest('#pager button');
      if (pageBtn && !pageBtn.disabled) {
        const p = Number(pageBtn.dataset.page);
        const max = Math.max(1, Math.ceil(filtered().length / state.pageSize));
        if (p >= 1 && p <= max) { state.page = p; renderRoster(); }
        return;
      }

      const edit = e.target.closest('[data-edit]');
      if (edit) { openStudentModal(edit.dataset.edit); return; }
      const retake = e.target.closest('[data-retake]');
      if (retake) { toggleRetake(retake.dataset.retake); return; }
      const cert = e.target.closest('[data-cert]');
      if (cert) { openCertModal(cert.dataset.cert); return; }
      const del = e.target.closest('[data-del]');
      if (del) {
        const s = Store.data().students.find(x => x.id === del.dataset.del);
        if (!s) return;
        const yes = await UI.confirm({ title: '등록생 삭제', message: `"${s.name}" 학생과 자격증 기록을 삭제할까요?`, okLabel: '삭제', danger: true });
        if (yes) { Store.deleteStudent(s.id); UI.toast('등록생을 삭제했습니다.'); }
        return;
      }
      if (e.target.closest('#btnQuickAdd')) { quickAdd(); return; }
      if (e.target.closest('#btnSms')) { SmsRegister.open(); return; }
      if (e.target.closest('#btnNextTerm')) { openNextTerm(); return; }
      if (e.target.closest('#btnCopyPrev')) { copyPrev(); return; }
      if (e.target.closest('#btnUpload')) { Excel.pick(); return; }
      if (e.target.closest('#btnDownload')) { Excel.download(); return; }
      if (e.target.closest('#btnSort')) {
        state.sort = state.sort === 'recent' ? 'name' : state.sort === 'name' ? 'class' : 'recent';
        $('sortLabel').textContent = state.sort === 'recent' ? '최근 등록순' : state.sort === 'name' ? '이름순' : '과정순';
        state.page = 1;
        renderRoster();
        return;
      }
    });

    $('studentSearch').addEventListener('input', e => {
      state.search = e.target.value;
      state.page = 1;
      renderRoster();
    });
    $('statusFilter').addEventListener('change', e => {
      state.status = e.target.value;
      state.page = 1;
      renderRoster();
    });
    $('qName').addEventListener('keydown', e => { if (e.key === 'Enter') quickAdd(); });
    $('qTel').addEventListener('keydown', e => { if (e.key === 'Enter') quickAdd(); });
    ['qGrade', 'qBan', 'qNo', 'qPlace'].forEach(id => {
      const el = $(id);
      if (el) el.addEventListener('keydown', e => { if (e.key === 'Enter') quickAdd(); });
    });
    $('qClass').addEventListener('change', () => {});
  }

  function quickAdd() {
    const name = $('qName').value.trim();
    const cls = $('qClass').value;
    const phone = $('qTel').value.trim();
    const grade = ($('qGrade') ? $('qGrade').value : '').trim();
    const ban = ($('qBan') ? $('qBan').value : '').trim();
    const no = ($('qNo') ? $('qNo').value : '').trim();
    const place = ($('qPlace') ? $('qPlace').value : '').trim();
    const kind = $('qKind') ? $('qKind').value : 'new';
    const memo = $('qMemo').value.trim();
    if (!name) { UI.toast('이름을 입력해 주세요.', 'warn'); $('qName').focus(); return; }
    if (!cls) { UI.toast('과정을 먼저 만들어 주세요.', 'warn'); return; }
    /* 같은 과정(반)에 같은 이름 · 번호가 있을 때만 중복 — 다른 과정이면 이중수강으로 등록된다 */
    const dup = Store.students().find(s => s.name === name && s.class_name === cls
      && digits(s.phone) === digits(phone) && digits(phone));
    if (dup) { UI.toast('이 과정에 같은 이름 · 번호의 등록생이 이미 있습니다.', 'warn'); return; }
    const row = Store.addStudent({
      name, class_name: cls, phone,
      memo: Store.studentMemo({ grade, ban, no, place, kind, memo })
    });
    $('qName').value = ''; $('qTel').value = ''; $('qMemo').value = '';
    if ($('qGrade')) $('qGrade').value = '';
    if ($('qBan')) $('qBan').value = '';
    if ($('qNo')) $('qNo').value = '';
    if ($('qPlace')) $('qPlace').value = '';
    if ($('qKind')) $('qKind').value = 'new';
    $('qName').focus();
    UI.toast(`${name} 학생을 ${cls}에 등록했습니다.`, 'ok');
    /* 재수강을 골라 등록하면 별도 메뉴 없이 다음 분기에도 바로 등록 */
    if (kind === 'retake') toastAutoEnroll(Store.autoEnrollNext(row.id));
  }

  /* ============================================================
     다음 분기 등록(이월) — 재수강으로 새 분기에 등록
     ============================================================ */
  function openNextTerm() {
    const from = Store.currentTerm();
    const pool = Store.students().filter(active);
    if (!pool.length) { UI.toast('이 분기에 수강중인 등록생이 없습니다.', 'warn'); return; }

    const termOptions = Store.terms().filter(t => t.key !== from);
    let toTerm = Store.autoNextTerm(from).key || (termOptions[0] || {}).key;
    let regDate = D.todayISO();

    const targetClasses = () => Store.classes(toTerm);
    const classFor = s => {
      const list = targetClasses();
      const same = list.find(c => c.name === s.class_name);
      return (same || list[0] || {}).name || '';
    };
    /* 이미 그 분기의 같은 과정(반)에 올라가 있으면 건너뛴다 —
       두 과정을 듣는 학생은 과정마다 따로 보여 주고 따로 이월한다 */
    const alreadyIn = s => {
      const target = map[s.id] || classFor(s);
      const p = digits(s.phone);
      return Store.students(toTerm).some(t =>
        t.class_name === target && t.name === s.name && (!p || digits(t.phone) === p));
    };

    const map = {};
    pool.forEach(s => { map[s.id] = classFor(s); });
    let sel = new Set(pool.filter(s => !alreadyIn(s)).map(s => s.id));

    const ctl = UI.openModal({
      title: '다음 분기 등록(이월)',
      sub: `${Store.termLabel(from)} → ${Store.termLabel(toTerm)}`,
      wide: true,
      body: '',
      footer: `<span class="spacer"></span><button class="btn btn--ghost" data-close="1">취소</button><button class="btn btn--primary" id="nvGo">등록</button>`,
      onMount(c) { c.root.querySelectorAll('[data-close]').forEach(b => b.onclick = () => c.close()); }
    });

    function paint() {
      ctl.root.querySelector('#modalSub').textContent = `${Store.termLabel(from)} → ${Store.termLabel(toTerm)}`;
      const list = targetClasses();
      ctl.body.innerHTML = `
        <div class="mform">
          <div class="mrow">
            <label class="mfld mfld--w13"><span>등록할 분기</span>
              <select class="field" id="nvTerm">
                ${termOptions.map(t => `<option value="${esc(t.key)}" ${t.key === toTerm ? 'selected' : ''}>${esc(Store.termLabel(t.key))}</option>`).join('')}
              </select>
            </label>
            <label class="mfld"><span>새 등록일</span>
              <input class="field" type="date" id="nvDate" value="${esc(regDate)}">
            </label>
          </div>

          ${list.length ? '' : '<p class="mhint mhint--warn">선택한 분기에 과정이 없습니다. [과정 관리] → [다른 분기 과정 복사]로 과정을 먼저 만들어 주세요.</p>'}

          <div class="nvhead">
            <label class="cpall"><input type="checkbox" id="nvAll"> <b>전체 선택</b></label>
            <span class="mhint">${sel.size}명 선택 · 이월된 학생은 자동으로 <b>재수강</b>으로 표시됩니다</span>
          </div>

          <div class="nvlist" id="nvList">
            ${pool.map(s => {
              const info = Store.studentInfo(s);
              const dup = alreadyIn(s);
              const on = sel.has(s.id);
              const sub = [info.grade ? `${info.grade}학년` : '', info.ban ? `${info.ban}반` : '', info.no ? `${info.no}번` : '', info.place].filter(Boolean).join(' · ');
              return `<div class="nvrow ${dup ? 'is-dup' : ''}">
                <input type="checkbox" data-nv="${esc(s.id)}" ${on ? 'checked' : ''} ${dup || !list.length ? 'disabled' : ''}>
                <span class="nvrow__body">
                  <span class="nvrow__name">${esc(s.name)}<i>${esc(s.class_name)}</i>${dup ? '<em>이미 등록</em>' : ''}</span>
                  ${sub ? `<span class="nvrow__sub">${esc(sub)}</span>` : ''}
                </span>
                <select class="field nvrow__cls" data-nvcls="${esc(s.id)}" ${dup || !list.length ? 'disabled' : ''}>
                  ${list.map(c => `<option value="${esc(c.name)}" ${map[s.id] === c.name ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}
                </select>
              </div>`;
            }).join('')}
          </div>
          <p class="mhint">학년 · 반 · 번호 · 하교 후 이동장소도 그대로 옮겨지고, 등록일은 위에서 고른 새 날짜로 들어갑니다. 이미 등록된 학생은 건너뜁니다.</p>
        </div>`;

      const go = ctl.foot.querySelector('#nvGo');
      go.textContent = `${sel.size}명 등록`;
      go.disabled = !sel.size || !list.length;

      ctl.body.querySelector('#nvTerm').onchange = e => {
        toTerm = e.target.value;
        const nextClasses = Store.classes(toTerm);
        pool.forEach(s => {
          const same = nextClasses.find(c => c.name === s.class_name);
          map[s.id] = (same || nextClasses[0] || {}).name || '';
        });
        sel = new Set(pool.filter(s => !alreadyIn(s)).map(s => s.id));
        paint();
      };
      ctl.body.querySelector('#nvDate').onchange = e => { regDate = e.target.value || D.todayISO(); };

      const all = ctl.body.querySelector('#nvAll');
      all.checked = sel.size === pool.filter(s => !alreadyIn(s)).length && sel.size > 0;
      all.onchange = e => {
        sel = e.target.checked ? new Set(pool.filter(s => !alreadyIn(s)).map(s => s.id)) : new Set();
        paint();
      };
      ctl.body.querySelectorAll('[data-nv]').forEach(cb => cb.onchange = () => {
        const id = cb.dataset.nv;
        if (cb.checked) sel.add(id); else sel.delete(id);
        go.textContent = `${sel.size}명 등록`;
        go.disabled = !sel.size || !list.length;
        all.checked = sel.size === pool.filter(s => !alreadyIn(s)).length && sel.size > 0;
      });
      ctl.body.querySelectorAll('[data-nvcls]').forEach(sel2 => sel2.onchange = () => { map[sel2.dataset.nvcls] = sel2.value; });
    }

    paint();

    ctl.foot.querySelector('#nvGo').onclick = () => {
      const items = Array.from(sel).map(id => ({ id, class_name: map[id] }));
      if (!items.length) { UI.toast('등록할 학생을 골라 주세요.', 'warn'); return; }
      const r = Store.enrollToTerm({ toTerm, reg_date: regDate, items });
      ctl.close();
      if (r.added) {
        UI.toast(`${Store.termShort(r.term)}에 ${r.added}명을 재수강으로 등록했습니다.`, 'ok');
        if (r.skipped.length) UI.toast(`이미 등록된 ${r.skipped.length}명은 건너뛰었습니다.`, 'warn');
      } else {
        UI.toast('이미 모두 등록되어 있습니다.', 'warn');
      }
      render();
    };
  }

  async function copyPrev() {
    const prev = Store.previousTerm();
    if (!prev) { UI.toast('가져올 지난 분기가 없습니다.', 'warn'); return; }
    const src = Store.students(prev);
    if (!src.length) { UI.toast(`${Store.termLabel(prev)}에 등록생이 없습니다.`, 'warn'); return; }
    const yes = await UI.confirm({
      title: '지난 분기 명단 가져오기',
      message: `${Store.termLabel(prev)} 등록생 ${src.length}명을 이번 분기로 가져올까요? 자격증 기록도 함께 복사됩니다.`,
      okLabel: '가져오기'
    });
    if (!yes) return;
    const r = Store.copyFromPrevious();
    UI.toast(r.added ? `${r.added}명을 가져왔습니다.` : '이미 모두 등록되어 있습니다.', r.added ? 'ok' : 'warn');
  }

  return { render, bind, openStudentModal, openCertModal, openNextTerm, quickAdd, state, filtered };
})();
