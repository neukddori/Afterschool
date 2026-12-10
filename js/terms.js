/* ============================================================
   분기 관리 — 분기 추가 · 수정 · 순서 · 삭제
   · 이름 · 수강기간 · 전교생/학년별 인원 · 목표/전월 인원 · 수강료/반액 · 월별 인원
   · 목록은 Store(as_calc meta 행)에 저장되어 다른 기기와도 함께 맞춰진다.
   ============================================================ */

const Terms = (function () {
  const $ = id => document.getElementById(id);

  function numText(v) {
    return (v === 0 || v) ? String(v) : '';
  }
  function monthLabel(m) { return `${m}월`; }

  /* 이름으로 수강기간을 넉넉히 짐작한다 (저장할 때 비어 있으면 채워 준다) */
  function guessSpan(label, yearStr) {
    const text = String(label || '');
    const yMatch = /(\d{4})/.exec(text);
    const y = Number(yMatch ? yMatch[1] : (yearStr || APP_CONFIG.year || new Date().getFullYear()));
    const q = /([1-4])\s*분기/.exec(text);
    if (q) {
      const months = { 1: [3, 4, 5], 2: [6, 7, 8], 3: [9, 10, 11], 4: [12, 1, 2] }[Number(q[1])];
      return Store.spanFromMonths(y, months);
    }
    if (/여름/.test(text)) return Store.spanFromMonths(y, [7, 8]);
    if (/겨울/.test(text)) return Store.spanFromMonths(y, [12, 1]);
    return { start: '', end: '' };
  }

  function blankDraft() {
    const d = APP_CONFIG.termDefaults || {};
    return {
      key: '', label: '', short: '', year: String(APP_CONFIG.year || new Date().getFullYear()),
      start: '', end: '',
      schoolTotal: 0, grades: [0, 0, 0, 0, 0, 0], target: 0, prevTotal: 0,
      billMonths: [],
      fee: d.fee || 0, halfFee: d.halfFee || 0, monthly: {}
    };
  }
  function draftOf(t) {
    return {
      key: t.key, label: t.label, short: t.short, year: t.year,
      start: t.start, end: t.end,
      schoolTotal: t.schoolTotal, grades: (t.grades || []).slice(0, 6),
      target: t.target, prevTotal: t.prevTotal,
      billMonths: (t.billMonths || []).slice(),
      fee: t.fee, halfFee: t.halfFee, monthly: Object.assign({}, t.monthly || {})
    };
  }

  function open() {
    let editKey = null;        /* null = 폼 닫힘, '__new' = 새 분기, 그 밖 = 고칠 분기 key */
    let draft = null;

    const ctl = UI.openModal({
      title: '분기 관리',
      sub: '분기를 늘리고 이름 · 수강기간 · 인원 · 수강료를 정합니다',
      wide: true,
      body: '',
      footer: `<span class="spacer"></span><button class="btn btn--ghost" data-close="1">닫기</button>`,
      onMount(c) { c.root.querySelectorAll('[data-close]').forEach(b => b.onclick = () => c.close()); }
    });

    /* ---------- 입력값 읽기 ---------- */
    function readMonthInputs() {
      const out = {};
      ctl.body.querySelectorAll('[data-mk]').forEach(el => {
        const k = el.dataset.mk, f = el.dataset.mf;
        if (!out[k]) out[k] = {};
        const n = Number(el.value);
        out[k][f] = isFinite(n) && n > 0 ? Math.round(n) : 0;
      });
      return out;
    }
    function syncDraft() {
      if (!draft) return draft;
      const q = sel => ctl.body.querySelector(sel);
      const val = (sel, dflt) => { const el = q(sel); return el ? el.value : dflt; };
      if (q('#tfLabel')) draft.label = val('#tfLabel', draft.label).trim();
      if (q('#tfShort')) draft.short = val('#tfShort', draft.short).trim();
      if (q('#tfYear')) draft.year = val('#tfYear', draft.year).trim();
      if (q('#tfStart')) draft.start = val('#tfStart', draft.start);
      if (q('#tfEnd')) draft.end = val('#tfEnd', draft.end);
      const numOf = (sel, dflt) => {
        const v = Number(val(sel, ''));
        return isFinite(v) && v > 0 ? Math.round(v) : (v === 0 ? 0 : dflt);
      };
      if (q('#tfSchool')) draft.schoolTotal = numOf('#tfSchool', 0);
      if (q('#tfTarget')) draft.target = numOf('#tfTarget', 0);
      if (q('#tfPrev')) draft.prevTotal = numOf('#tfPrev', 0);
      if (q('#tfFee')) draft.fee = numOf('#tfFee', 0);
      if (q('#tfHalf')) draft.halfFee = numOf('#tfHalf', 0);
      if (q('#tfBill')) {
        draft.billMonths = String(val('#tfBill', '') || '')
          .split(/[^0-9]+/).map(x => Number(x))
          .filter(m => m >= 1 && m <= 12);
      }
      const grades = [0, 0, 0, 0, 0, 0];
      ctl.body.querySelectorAll('[data-grade]').forEach(el => {
        const i = Number(el.dataset.grade);
        const v = Number(el.value);
        grades[i] = isFinite(v) && v > 0 ? Math.round(v) : 0;
      });
      if (ctl.body.querySelector('[data-grade]')) draft.grades = grades;
      const monthly = readMonthInputs();
      if (Object.keys(monthly).length) draft.monthly = monthly;
      return draft;
    }

    /* ---------- 목록 ---------- */
    function termRow(t, i, list) {
      const cur = Store.currentTerm();
      const total = t.grades.reduce((a, b) => a + b, 0);
      const dates = (t.start || t.end)
        ? `${D.md(t.start) || '—'} ~ ${D.md(t.end) || '—'}`
        : '수강기간 미정';
      const isCur = t.key === cur;
      return `<div class="trmrow ${isCur ? 'is-cur' : ''}">
        <span class="trmrow__n">${i + 1}</span>
        <span class="trmrow__body">
          <span class="trmrow__name">${esc(t.label)}${isCur ? '<em>지금 보는 분기</em>' : ''}</span>
          <span class="trmrow__meta">${esc(dates)} · 전교생 ${t.schoolTotal || '—'} · 목표 ${t.target || '—'} · 수강료 ${t.fee ? t.fee.toLocaleString() : '—'}</span>
        </span>
        <span class="trmrow__grades">${total ? `학년 합계 ${total}` : ''}</span>
        <span class="rowacts">
          <span class="iconbtn ${i === 0 ? 'is-off' : ''}" data-tup="${esc(t.key)}" title="위로">
            <svg class="ic" viewBox="0 0 24 24"><path d="m6 14 6-6 6 6"/></svg>
          </span>
          <span class="iconbtn ${i === list.length - 1 ? 'is-off' : ''}" data-tdown="${esc(t.key)}" title="아래로">
            <svg class="ic" viewBox="0 0 24 24"><path d="m6 10 6 6 6-6"/></svg>
          </span>
          <span class="iconbtn iconbtn--edit" data-tedit="${esc(t.key)}" title="수정">
            <svg class="ic" viewBox="0 0 24 24"><path d="M15.6 4.6a2.2 2.2 0 0 1 3.1 3.1L8.4 18h-3.1v-3.1Z"/></svg>
          </span>
          <span class="iconbtn iconbtn--del" data-tdel="${esc(t.key)}" title="삭제">
            <svg class="ic" viewBox="0 0 24 24"><path d="M4.8 7h14.4M9.4 7V5.2a1.4 1.4 0 0 1 1.4-1.4h2.4a1.4 1.4 0 0 1 1.4 1.4V7M6.8 7l.8 11.6a1.8 1.8 0 0 0 1.8 1.6h5.2a1.8 1.8 0 0 0 1.8-1.6L17.2 7"/></svg>
          </span>
        </span>
      </div>`;
    }

    /* ---------- 입력 폼 ---------- */
    function formHtml() {
      const d = draft;
      const months = (d.billMonths && d.billMonths.length)
        ? Store.billMonthsOf({ start: d.start, end: d.end, billMonths: d.billMonths })
        : Store.monthsOf(d.start, d.end);
      const g = d.grades || [];
      return `
      <div class="trmform">
        <div class="clsform__title">${editKey === '__new' ? '새 분기 추가' : `분기 수정 — ${esc(d.label || '')}`}</div>

        <div class="mrow">
          <label class="mfld mfld--w15"><span>분기 이름</span>
            <input class="field" id="tfLabel" maxlength="20" placeholder="예: 2026 겨울방학 · 2027 1분기" value="${esc(d.label)}">
          </label>
          <label class="mfld mfld--narrow"><span>연도</span>
            <input class="field tnum" id="tfYear" maxlength="4" inputmode="numeric" value="${esc(d.year)}">
          </label>
          <label class="mfld"><span>짧은 이름</span>
            <input class="field" id="tfShort" maxlength="12" placeholder="겨울특강" value="${esc(d.short)}">
          </label>
        </div>

        <div class="mrow">
          <label class="mfld"><span>수강 시작일</span>
            <input class="field" type="date" id="tfStart" value="${esc(d.start)}">
          </label>
          <label class="mfld"><span>수강 종료일</span>
            <input class="field" type="date" id="tfEnd" value="${esc(d.end)}">
          </label>
        </div>

        <div class="mrow">
          <label class="mfld"><span>전교생 수</span>
            <input class="field tnum" type="number" min="0" id="tfSchool" value="${numText(d.schoolTotal)}">
          </label>
          <label class="mfld"><span>목표인원</span>
            <input class="field tnum" type="number" min="0" id="tfTarget" value="${numText(d.target)}">
          </label>
          <label class="mfld"><span>전월인원</span>
            <input class="field tnum" type="number" min="0" id="tfPrev" value="${numText(d.prevTotal)}">
          </label>
        </div>

        <div class="mfld"><span>학년별 인원 <i style="font-style:normal;color:var(--ink-4)">(등록명부 전교생 표)</i></span>
          <div class="trmgrades">
            ${[1, 2, 3, 4, 5, 6].map(i => `<label class="trmgrade"><i>${i}학년</i>
              <input class="field tnum" type="number" min="0" data-grade="${i - 1}" value="${numText(g[i - 1] || 0)}"></label>`).join('')}
          </div>
        </div>

        <div class="mrow">
          <label class="mfld"><span>수강료 (단가)</span>
            <input class="field tnum" type="number" min="0" step="100" id="tfFee" value="${numText(d.fee)}">
          </label>
          <label class="mfld"><span>반액</span>
            <input class="field tnum" type="number" min="0" step="100" id="tfHalf" value="${numText(d.halfFee)}">
          </label>
          <label class="mfld"><span>수강료 월</span>
            <input class="field" id="tfBill" maxlength="24" placeholder="예: 12, 1, 2" value="${esc((d.billMonths || []).join(', '))}">
          </label>
        </div>
        <p class="mhint">단가는 등록명부 왼쪽 아래 <b>단가 · 금액</b>에, 수강료 월은 오른쪽 <b>월별 칸</b>에 쓰입니다. 수강료 월을 비우면 수강기간에 걸친 달이 모두 나옵니다.</p>

        <div class="mfld"><span>월별 인원 <i style="font-style:normal;color:var(--ink-4)">(등록명부 수강료 표 · ${months.length}개월)</i></span>
          <div class="trmmonths">
            <table>
              <thead><tr><th>월</th><th>스쿨</th><th>현금</th><th>미납</th><th>국비</th><th>특강</th></tr></thead>
              <tbody id="tfMonths">
                ${months.length
                  ? months.map(mo => {
                      const m = (d.monthly || {})[mo.key] || {};
                      return `<tr>
                        <th>${monthLabel(mo.m)}</th>
                        ${['school', 'cash', 'unpaid', 'gov', 'special'].map(f => `<td><input class="field tnum" type="number" min="0" max="9999" data-mk="${mo.key}" data-mf="${f}" value="${numText(m[f])}"></td>`).join('')}
                      </tr>`;
                    }).join('')
                  : '<tr><td colspan="6" class="mhint">수강기간을 넣으면 그 달들이 여기에 나옵니다.</td></tr>'}
              </tbody>
            </table>
          </div>
        </div>

        <div class="mrow">
          <div class="mfld mfld--auto" style="justify-content:flex-end">
            <button class="btn btn--primary" id="tfSave">${editKey === '__new' ? '분기 추가' : '저장'}</button>
          </div>
          <div class="mfld mfld--auto">
            <button class="btn btn--ghost" id="tfCancel">취소</button>
          </div>
        </div>
        <p class="mhint">여기 적은 이름 · 기간 · 인원 · 수강료는 엑셀 [등록명부] 위쪽 요약표에 그대로 들어갑니다. 기간을 비우면 이름으로 짐작해 채워 주니 실제 수강기간으로 고쳐 주세요.</p>
      </div>`;
    }

    /* ---------- 그리기 ---------- */
    function paint() {
      const list = Store.terms();
      const editing = editKey && editKey !== '__new' ? list.find(t => t.key === editKey) : null;
      if (editKey && editKey !== '__new' && !editing) editKey = null;

      ctl.body.innerHTML = `
        <div class="trmwrap">
          <div class="clstools">
            <button type="button" class="btn btn--primary btn--sm" id="trmAdd">
              <svg class="ic" viewBox="0 0 24 24"><path d="M12 5.4v13.2M5.4 12h13.2"/></svg>
              분기 추가
            </button>
            <span class="mhint">분기를 늘리면 위쪽 분기 선택에 바로 나오고, 재수강 · 다음 분기 등록도 이 순서를 따라갑니다.</span>
          </div>

          <div class="trmlist">
            ${list.map((t, i) => termRow(t, i, list)).join('')}
          </div>

          ${editKey ? formHtml() : ''}
        </div>`;

      const add = ctl.body.querySelector('#trmAdd');
      add.onclick = () => {
        editKey = '__new';
        draft = blankDraft();
        paint();
        const f = ctl.body.querySelector('.trmform');
        if (f) f.scrollIntoView({ block: 'nearest' });
        const lb = ctl.body.querySelector('#tfLabel');
        if (lb) lb.focus();
      };

      ctl.body.querySelectorAll('[data-tedit]').forEach(b => b.onclick = () => {
        const t = Store.termByKey(b.dataset.tedit);
        if (!t) return;
        editKey = t.key;
        draft = draftOf(t);
        paint();
        const f = ctl.body.querySelector('.trmform');
        if (f) f.scrollIntoView({ block: 'nearest' });
      });

      ctl.body.querySelectorAll('[data-tup]').forEach(b => b.onclick = () => {
        if (Store.moveTerm(b.dataset.tup, -1)) { paint(); refreshApp(); }
      });
      ctl.body.querySelectorAll('[data-tdown]').forEach(b => b.onclick = () => {
        if (Store.moveTerm(b.dataset.tdown, 1)) { paint(); refreshApp(); }
      });

      ctl.body.querySelectorAll('[data-tdel]').forEach(b => b.onclick = async () => {
        const t = Store.termByKey(b.dataset.tdel);
        if (!t) return;
        const use = Store.termUsage(t.key);
        const bits = [];
        if (use.classes) bits.push(`과정 ${use.classes}개`);
        if (use.students) bits.push(`등록생 ${use.students}명`);
        if (use.lessons) bits.push(`차시 ${use.lessons}건`);
        if (use.events) bits.push(`일정 ${use.events}건`);
        const yes = await UI.confirm({
          title: '분기 삭제',
          message: `"${t.label}"${bits.length ? ` — ${bits.join(' · ')}` : ''}\n이 분기의 자료가 함께 삭제되고 되돌릴 수 없습니다. 계속할까요?`,
          okLabel: '삭제', danger: true
        });
        if (!yes) return;
        const r = Store.deleteTerm(t.key);
        if (!r.ok) {
          UI.toast(r.reason === 'last' ? '분기는 하나 이상 남아 있어야 합니다.' : '삭제할 분기를 찾지 못했습니다.', 'warn');
          return;
        }
        if (editKey === t.key) { editKey = null; draft = null; }
        paint();
        refreshApp();
        UI.toast(`"${t.label}" 분기를 삭제했습니다.`, 'ok');
      });

      /* 폼 이벤트 */
      const saveBtn = ctl.body.querySelector('#tfSave');
      if (!saveBtn) return;

      ctl.body.querySelector('#tfCancel').onclick = () => { editKey = null; draft = null; paint(); };

      ['#tfStart', '#tfEnd'].forEach(sel => {
        const el = ctl.body.querySelector(sel);
        if (el) el.onchange = () => { syncDraft(); paint(); };
      });
      saveBtn.onclick = () => {
        syncDraft();
        const label = String(draft.label || '').trim();
        if (!label) { UI.toast('분기 이름을 입력해 주세요.', 'warn'); const l = ctl.body.querySelector('#tfLabel'); if (l) l.focus(); return; }
        if (draft.start && draft.end && draft.end < draft.start) {
          UI.toast('수강 종료일이 시작일보다 빠릅니다.', 'warn');
          return;
        }
        if (!draft.start || !draft.end) {
          const span = guessSpan(label, draft.year);
          if (!draft.start) draft.start = span.start;
          if (!draft.end) draft.end = span.end;
        }
        const payload = {
          label,
          short: draft.short || label,
          year: String(draft.year || '').trim() || String(APP_CONFIG.year || ''),
          start: draft.start, end: draft.end,
          schoolTotal: draft.schoolTotal, grades: draft.grades,
          target: draft.target, prevTotal: draft.prevTotal,
          billMonths: draft.billMonths || [],
          fee: draft.fee, halfFee: draft.halfFee,
          monthly: draft.monthly
        };
        const isNew = editKey === '__new';
        const saved = isNew ? Store.addTerm(payload) : Store.updateTerm(editKey, payload);
        editKey = null;
        draft = null;
        paint();
        refreshApp();
        if (saved) {
          UI.toast(isNew
            ? `"${saved.label}" 분기를 추가했습니다. 위쪽 분기 선택에서 고를 수 있어요.`
            : `"${saved.label}" 분기를 저장했습니다.`, 'ok');
        }
      };
    }

    function refreshApp() {
      if (typeof App !== 'undefined' && App.refreshTerms) App.refreshTerms();
    }

    paint();
  }

  /* 상단 바 [분기] 버튼 */
  function bind() {
    const btn = $('btnTermManage');
    if (btn) btn.addEventListener('click', open);
  }

  return { open, bind, guessSpan };
})();
