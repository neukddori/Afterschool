/* ============================================================
   수업 차시 자동 계산 — 분기 공통 기간·휴강일 + 반별 요일·차시 구성
   → 가로 차시표(차시 + MM/DD [+ 보강]) + 월별 요약 + 엑셀 다운로드
   ============================================================ */

const SessionCalc = (function () {
  const $ = id => document.getElementById(id);
  const DOW = ['일', '월', '화', '수', '목', '금', '토'];

  let view = 'calc';     // calc | calendar
  let cls = null;        // 선택한 과정(반) 이름
  let lastAt = 0;        // 마지막으로 [차시 자동 계산하기]를 누른 시각
  let mode = 'weeks';    // weeks(4주씩) | months(월별) — p.segMode 에 저장

  /* ------------------------------------------------------------
     반 · 설정
     ------------------------------------------------------------ */
  function termClasses() { return Store.classes(); }

  function currentClass() {
    const list = termClasses();
    if (!list.length) return null;
    let c = list.find(x => x.name === cls);
    if (!c) { c = list[0]; cls = c.name; }
    return c;
  }

  /* 과정에 적힌 요일(예: '월·수' / '월 13:30-14:30 · 수 14:20-15:20') → [1,3] */
  function dowsFromDays(c) {
    return (Store.classDays(c) || []).map(d => DOW.indexOf(d)).filter(i => i > 0);
  }

  function defaultClass(c) {
    const dows = dowsFromDays(c);
    return { dows: dows.length ? dows : [5], perDay: 1, goal: 24, makeups: [], ov: {}, ovBase: '', calcAt: 0 };
  }

  /* p.hold : 이번 분기에 일부러 수업하는 공휴일 { '2026-12-25': true } — 기본은 모두 자동 제외 */
  function payload() {
    const p = Store.calcOf();
    if (!p.hold || typeof p.hold !== 'object' || Array.isArray(p.hold)) p.hold = {};
    /* 날짜칸이 깨진 값(예: 202702-02-28)이 저장돼 있으면 빈 값으로 보고 다시 채운다 */
    const isoOk = v => /^\d{4}-\d{2}-\d{2}$/.test(String(v || ''));
    if (p.start && !isoOk(p.start)) p.start = '';
    if (p.end && !isoOk(p.end)) p.end = '';
    return p;
  }

  function holdKey(p) {
    const h = (p && p.hold) || {};
    return Object.keys(h).filter(k => h[k]).sort().join(',');
  }

  function settingsOf(c) {
    const p = payload();
    if (!c) return defaultClass(null);
    let s = p.classes[c.name];
    if (!s || typeof s !== 'object') s = p.classes[c.name] = defaultClass(c);
    if (!Array.isArray(s.dows) || !s.dows.length) s.dows = defaultClass(c).dows;
    s.dows = s.dows.map(Number).filter(n => n >= 1 && n <= 6);
    if (!s.dows.length) s.dows = defaultClass(c).dows;
    s.perDay = Number(s.perDay) === 2 ? 2 : 1;
    s.goal = Math.min(99, Math.max(1, Number(s.goal) || 24));
    if (!Array.isArray(s.makeups)) s.makeups = [];
    if (!s.ov || typeof s.ov !== 'object') s.ov = {};
    return s;
  }

  /* ------------------------------------------------------------
     계산
     ------------------------------------------------------------ */
  function signature(p, s) {
    return [
      p.start || '', p.end || '',
      (s.dows || []).slice().sort((a, b) => a - b).join('-'),
      s.perDay,
      (p.offs || []).map(o => o.date).slice().sort().join(','),
      (s.makeups || []).map(m => m.date).slice().sort().join(','),
      'h=' + holdKey(p)
    ].join('|');
  }

  /* v1.4 이전 서명(공휴일 부분 '|h=' 없음) — 칸에서 직접 바꾼 날짜를 그대로 살린다 */
  function legacySig(sig) {
    const t = String(sig || '');
    return t.indexOf('|h=') < 0 ? t : t.slice(0, t.lastIndexOf('|h='));
  }

  function build(p, s) {
    const out = {
      ok: false, sessions: [], regularDays: 0, dowHits: 0, offHits: 0, holHits: 0,
      makeupDays: 0, outside: 0, sig: '', holidays: []
    };
    if (!p.start || !p.end || p.end < p.start) return out;
    out.ok = true;

    const offSet = new Set((p.offs || []).map(o => o.date).filter(Boolean));
    /* 법정 공휴일 · 대체공휴일은 자동으로 빠진다 (p.hold 에 있는 날만 수업) */
    const hol = (typeof Holidays !== 'undefined') ? Holidays : null;
    const holMap = hol ? hol.mapBetween(p.start, p.end) : {};
    out.holidays = hol ? hol.between(p.start, p.end) : [];
    const hold = p.hold || {};
    const isHoliday = d => !!holMap[d] && !hold[d];

    const dowSet = new Set(s.dows);
    const days = [];
    let guard = 0;
    for (let d = p.start; d <= p.end && guard < 1100; d = D.addDays(d, 1), guard++) {
      if (!dowSet.has(D.dow(d))) continue;
      out.dowHits++;
      if (isHoliday(d)) { out.holHits++; continue; }
      if (offSet.has(d)) { out.offHits++; continue; }
      days.push({ date: d, makeup: false });
    }

    const mks = [];
    (s.makeups || []).forEach(m => {
      if (!m.date) return;
      if (m.date < p.start || m.date > p.end) { out.outside++; return; }
      if (offSet.has(m.date) || isHoliday(m.date)) { out.outside++; return; }
      mks.push({ date: m.date, makeup: true });
    });
    mks.sort((a, b) => a.date.localeCompare(b.date));

    out.regularDays = days.length;
    out.makeupDays = mks.length;

    const all = days.concat(mks).sort((a, b) =>
      a.date.localeCompare(b.date) || (a.makeup === b.makeup ? 0 : a.makeup ? 1 : -1));

    const base = [];
    all.forEach(it => {
      for (let i = 0; i < s.perDay; i++) base.push({ no: base.length + 1, date: it.date, makeup: it.makeup });
    });

    /* 칸에서 직접 바꾼 날짜(개별 수정) — 계산 조건이 그대로일 때만 얹는다 */
    out.sig = signature(p, s);
    let ov = (s.ovBase === out.sig && s.ov) ? s.ov : {};
    if (!Object.keys(ov).length && s.ov && s.ovBase && legacySig(s.ovBase) === legacySig(out.sig)) {
      ov = s.ov;
      s.ovBase = out.sig;   // 예전 서명 → 지금 서명으로 이어 준다
    }
    out.sessions = base.map(x => {
      const o = ov[x.no];
      if (!o) return { no: x.no, date: x.date, makeup: x.makeup, edited: false };
      return {
        no: x.no,
        date: o.date || x.date,
        makeup: o.makeup === undefined ? x.makeup : !!o.makeup,
        edited: true
      };
    });
    return out;
  }

  function statOf(s, built) {
    const total = built.sessions.length;
    const mk = built.sessions.filter(x => x.makeup).length;
    return { goal: s.goal, total, mk, reg: total - mk, diff: total - s.goal, edited: built.sessions.filter(x => x.edited).length };
  }

  function monthsOf(sessions) {
    const list = [];
    sessions.forEach(x => {
      const key = (x.date || '').slice(0, 7);
      let m = list.find(z => z.key === key);
      if (!m) { m = { key, label: `${Number(key.slice(5, 7))}월`, n: 0, reg: 0, mk: 0 }; list.push(m); }
      m.n++;
      if (x.makeup) m.mk++; else m.reg++;
    });
    return list.sort((a, b) => a.key.localeCompare(b.key));
  }

  /* ------------------------------------------------------------
     4주(28일) 구간 — 수업 시작일 기준
       · 1구간 1~4주, 2구간 5~8주, 3구간 9~12주 … 28일씩
       · 마지막에 남는 날이 1주(7일) 미만이면 앞 구간에 합친다
         → 12/01~02/28(90일)처럼 12주보다 며칠 긴 분기도 3구간으로 딱 떨어진다
     ------------------------------------------------------------ */
  const SEG_DAYS = 28;   // 4주
  const SEG_MIN = 7;     // 1주 미만 꼬리는 앞 구간에 붙인다

  function numText(n) {
    const v = Math.round(Number(n) * 10) / 10;
    return Number.isInteger(v) ? String(v) : String(v);
  }

  function weekSegments(p) {
    const out = [];
    if (!p || !p.start || !p.end || p.end < p.start) return out;
    const total = D.diff(p.start, p.end) + 1;   // 시작일 포함 일수
    const cuts = [];
    for (let a = 0; a < total; a += SEG_DAYS) {
      cuts.push({ a, b: Math.min(a + SEG_DAYS - 1, total - 1) });
    }
    if (cuts.length > 1) {
      const last = cuts[cuts.length - 1];
      if (last.b - last.a + 1 < SEG_MIN) {
        cuts.pop();
        cuts[cuts.length - 1].b = total - 1;
      }
    }
    cuts.forEach((c, i) => out.push({
      key: 'w' + (i + 1),
      idx: i + 1,
      label: `${i * 4 + 1}~${i * 4 + 4}주`,
      from: D.addDays(p.start, c.a),
      to: D.addDays(p.start, c.b),
      days: c.b - c.a + 1,
      n: 0, reg: 0, mk: 0
    }));
    return out;
  }

  /* 구간별 차시 수 + 4주 기준(목표 ÷ 구간 수) 판정 */
  function segmentsOf(p, goal, sessions) {
    const segs = weekSegments(p);
    segs.forEach(g => { g.n = 0; g.reg = 0; g.mk = 0; });
    (sessions || []).forEach(x => {
      const g = segOf(segs, x.date);
      if (!g) return;
      g.n++;
      if (x.makeup) g.mk++; else g.reg++;
    });
    const per = segs.length ? Number(goal) / segs.length : 0;
    segs.forEach((g, i) => {
      g.target = per;
      g.ok = g.n >= per - 1e-9;
      g.gap = Math.round((per - g.n) * 10) / 10;
      g.extra = Math.round((g.n - per) * 10) / 10;
      g.over = g.n > per + 1e-9;
      /* 이 구간이 맡는 목표 차시 범위 — 24차시 · 3구간이면 1~8 · 9~16 · 17~24차시 */
      g.rangeFrom = Math.round(per * i) + 1;
      g.rangeTo = Math.round(per * (i + 1));
      g.range = `${g.rangeFrom}~${g.rangeTo}차시`;
    });
    return { segs, per };
  }

  /* 날짜가 속한 구간 — 기간 밖으로 옮긴 차시는 가까운 끝 구간에 넣는다 */
  function segOf(segs, date) {
    if (!segs.length || !date) return null;
    const hit = segs.find(z => date >= z.from && date <= z.to);
    if (hit) return hit;
    return date < segs[0].from ? segs[0] : segs[segs.length - 1];
  }

  function monthGroups(sessions) {
    const groups = [];
    sessions.forEach(x => {
      const key = (x.date || '').slice(0, 7);
      let g = groups.find(z => z.key === key);
      if (!g) {
        const y = Number(key.slice(0, 4)), m = Number(key.slice(5, 7));
        g = { key, label: `${m}월`, from: `${key}-01`, to: D.iso(new Date(y, m, 0)), items: [] };
        groups.push(g);
      }
      g.items.push(x);
    });
    return groups.sort((a, b) => a.key.localeCompare(b.key));
  }

  /* 차시표 그리드 묶음 — weeks 면 4주 구간, months 면 달력 월 */
  function gridGroups(p, sessions) {
    if (mode === 'months') return monthGroups(sessions);
    const segs = weekSegments(p);
    segs.forEach(g => { g.items = []; });
    sessions.forEach(x => {
      const g = segOf(segs, x.date);
      if (g) g.items.push(x);
    });
    return segs;
  }

  /* ------------------------------------------------------------
     화면 — 조건
     ------------------------------------------------------------ */
  function setVal(el, v) {
    if (!el) return;
    if (document.activeElement === el) return;
    if (el.value !== v) el.value = v;
  }

  /* 같은 내용이면 DOM을 다시 그리지 않는다 → 입력 중 포커스·누른 버튼이 사라지지 않는다 */
  function setHtml(el, html) {
    if (!el) return false;
    if (el.dataset.sig === html) return false;
    el.innerHTML = html;
    el.dataset.sig = html;
    return true;
  }

  function paintControls(c, p, s) {
    setVal($('calcStart'), p.start || '');
    setVal($('calcEnd'), p.end || '');
    $('calcStartDow').textContent = p.start ? `(${D.dowName(p.start)})` : '';
    $('calcEndDow').textContent = p.end ? `(${D.dowName(p.end)})` : '';

    const sel = $('calcClass');
    const html = termClasses().map(x =>
      `<option value="${esc(x.name)}">${esc(x.name)} · ${esc(Store.classTimeText(x))}</option>`
    ).join('');
    if (sel.dataset.sig !== html) { sel.innerHTML = html; sel.dataset.sig = html; }
    sel.value = c.name;

    document.querySelectorAll('#calcDows .scdow').forEach(b =>
      b.classList.toggle('is-on', s.dows.includes(Number(b.dataset.dow))));
    document.querySelectorAll('#calcPerDay button').forEach(b =>
      b.classList.toggle('is-active', Number(b.dataset.perday) === s.perDay));
    setVal($('calcGoal'), String(s.goal));

    /* 요일별 수업 시간 — 과정 관리에서 정한 시간을 그대로 보여 준다 */
    const times = $('calcTimes');
    if (times) {
      setHtml(times, s.dows.map(d => {
        const t = Store.classTimeFor(c, DOW[d]);
        const on = (Store.classDays(c) || []).includes(DOW[d]);
        return `<span class="scdowtime ${on ? '' : 'scdowtime--off'}"><b>${DOW[d]}</b> ${esc(t.s)}–${esc(t.e)}</span>`;
      }).join(''));
    }
  }

  function paintChips(p, s) {
    const offs = $('calcOffs');
    setHtml(offs, (p.offs || []).map(o =>
      `<span class="scchip scchip--off">${esc(D.md2(o.date))}${o.label ? ` <b>${esc(o.label)}</b>` : ''}<i role="button" tabindex="0" data-off-del="${esc(o.id)}" title="삭제">×</i></span>`
    ).join('') + '<button type="button" class="scchip-add" id="btnAddOff">+ 휴강일 추가</button>');

    const mks = $('calcMakeups');
    setHtml(mks, (s.makeups || []).map(m =>
      `<span class="scchip scchip--makeup">${esc(D.md2(m.date))} (${esc(D.dowName(m.date))}) <b>${s.perDay}차시</b><i role="button" tabindex="0" data-mk-del="${esc(m.id)}" title="삭제">×</i></span>`
    ).join('') + '<button type="button" class="scchip-add scchip-add--makeup" id="btnAddMakeup">+ 보강일 추가</button>');
  }

  /* 자동 제외 공휴일 칩 — 누르면 그날만 수업(제외 해제) */
  function paintHolidays(p, built) {
    const box = $('calcHolidays');
    if (!box) return;
    const list = (built && built.ok) ? built.holidays : [];
    const hold = p.hold || {};
    const skipped = list.filter(h => !hold[h.date]).length;
    const held = list.length - skipped;

    const n = $('calcHolidayN');
    if (n) n.textContent = String(skipped);

    const html = list.length
      ? list.map(h => {
        const on = !!hold[h.date];
        return `<span class="scchip scchip--hol ${on ? 'is-held' : ''}" role="button" tabindex="0" data-hol="${esc(h.date)}"
          title="${esc(D.md2(h.date))}(${esc(D.dowName(h.date))}) ${esc(h.name)} · ${on ? '이번 분기에 수업합니다 — 누르면 다시 제외' : '자동으로 쉽니다 — 누르면 이날만 수업'}">
          ${esc(D.md2(h.date))} <b>${esc(h.name)}</b>${on ? '<em>수업</em>' : ''}</span>`;
      }).join('')
      : '<span class="scchipnote">수업 기간을 넣으면 국경일 · 대체공휴일이 자동으로 빠집니다</span>';
    setHtml(box, html);

    const hint = $('calcHolidayHint');
    if (hint) {
      hint.textContent = list.length
        ? (held ? `${held}일은 수업으로 두었습니다 · 칩을 누르면 바뀝니다` : '기간 안 공휴일은 모두 자동으로 쉽니다 · 칩을 누르면 그날만 수업')
        : '법정 공휴일 · 대체공휴일은 자동으로 차시에서 빠집니다';
    }
    const wrap = $('calcHolidayWrap');
    if (wrap) wrap.hidden = false;
  }

  function paintNote(c, p, s, built) {
    const box = $('calcNote');
    if (!built.ok) {
      setHtml(box, `<svg class="ic ic--sm" viewBox="0 0 24 24"><rect x="4" y="3" width="16" height="18" rx="2.6"/><path d="M7.8 7h8.4M8.2 11h2.2M13.6 11h2.2M8.2 15h2.2M13.6 15h2.2"/></svg>
        <span>수업 <b>시작일</b>과 <b>종료일</b>을 먼저 넣어 주세요. 홈에 등록한 교육기간을 그대로 가져올 수도 있어요.</span>`);
      return;
    }
    const st = statOf(s, built);
    const dowText = s.dows.map(d => DOW[d]).join('·');
    const bits = [];
    bits.push(`기간 안의 <b>${dowText}요일 ${built.dowHits}일</b>`);
    if (built.holHits) bits.push(`− 공휴일 <b>${built.holHits}일</b>`);
    if (built.offHits) bits.push(`− 휴강 <b>${built.offHits}일</b>`);
    bits.push(`= 수업 <b>${built.regularDays}일</b> × 1일 ${s.perDay}차시 → <b class="c-indigo">정규 ${st.reg}차시</b>`);
    if (built.makeupDays) bits.push(`+ 보강 <b class="c-coral">${built.makeupDays}일(${st.mk}차시)</b>`);

    let tail = '';
    if (st.diff < 0) tail = `목표 ${st.goal}차시까지 <b class="c-coral">${-st.diff}차시 부족</b> → 보강일을 추가해 채울 수 있어요`;
    else if (st.diff > 0) tail = `목표보다 <b class="c-coral">${st.diff}차시 많음</b>`;
    else tail = `목표 ${st.goal}차시와 정확히 맞습니다`;
    if (built.outside) tail += ` · 기간 밖 보강일 ${built.outside}개는 빠졌습니다`;

    const ok = st.diff === 0
      ? `<span class="scnote__ok scnote__ok--ok"><svg class="ic ic--sm" viewBox="0 0 24 24"><path d="m5 12.8 4.4 4.4L19 6.6"/></svg>계산 완료 · ${st.total} / ${st.goal}차시</span>`
      : st.diff < 0
        ? `<span class="scnote__ok scnote__ok--warn">${st.total} / ${st.goal}차시 · ${-st.diff}부족</span>`
        : `<span class="scnote__ok scnote__ok--warn">${st.total} / ${st.goal}차시 · +${st.diff}초과</span>`;

    setHtml(box, `<svg class="ic ic--sm" viewBox="0 0 24 24"><rect x="4" y="3" width="16" height="18" rx="2.6"/><path d="M7.8 7h8.4M8.2 11h2.2M13.6 11h2.2M8.2 15h2.2M13.6 15h2.2"/></svg>
      <span>${bits.join(' ')}</span>
      <span class="scnote__arrow">→</span>
      <span>${tail}</span>
      ${ok}`);
  }

  /* ------------------------------------------------------------
     화면 — 요약 · 차시표
     ------------------------------------------------------------ */
  function paintSummary(p, s, built) {
    const box = $('calcSummary');
    if (!built.ok || !built.sessions.length) {
      box.innerHTML = '';
      box.hidden = true;
      return;
    }
    box.hidden = false;
    const st = statOf(s, built);

    const pill = st.diff === 0
      ? '<span class="scok"><svg class="ic ic--sm" viewBox="0 0 24 24"><path d="m5 12.8 4.4 4.4L19 6.6"/></svg>목표 충족</span>'
      : st.diff < 0
        ? `<span class="scok scok--warn">${-st.diff}차시 부족</span>`
        : `<span class="scok scok--warn">+${st.diff}차시 초과</span>`;

    const toggle = `<span class="scmode" id="calcSegMode" role="group" aria-label="차시 묶기 기준">
        <button type="button" data-seg="weeks" class="${mode === 'weeks' ? 'is-active' : ''}">4주씩</button>
        <button type="button" data-seg="months" class="${mode === 'months' ? 'is-active' : ''}">월별</button>
      </span>`;

    let label = '';
    let chips = '';
    const hints = [];

    if (mode === 'weeks') {
      /* 시작일 기준 28일씩 — 목표를 구간 수로 나눠 4주 목표 차시를 만든다 (예: 24 ÷ 3 = 8차시) */
      const { segs, per } = segmentsOf(p, st.goal, built.sessions);
      label = `4주 <b>${numText(per)}차시</b> 기준`;
      chips = segs.map((g, i) => {
        const low = !g.ok;
        const cls = low ? 'is-low' : g.over ? 'is-over' : 'is-ok';
        const tip = `${g.label} ${D.md2(g.from)}~${D.md2(g.to)} · ${g.n}차시 / 목표 ${g.range} (4주 기준 ${numText(per)}차시)`;
        const mark = low
          ? `<span class="scmo__gap">-${numText(g.gap)}차시</span>`
          : g.over
            ? `<span class="scmo__over">+${numText(g.extra)}차시</span>`
            : '<svg class="ic ic--sm scmo__ck" viewBox="0 0 24 24"><path d="m5 12.8 4.4 4.4L19 6.6"/></svg>';
        return `
          <span class="scmo ${cls}" title="${esc(tip)}">
            <span class="scmo__m">${esc(g.label)}</span>
            <span class="scmo__r tnum">${esc(D.md2(g.from))}~${esc(D.md2(g.to))}</span>
            <span class="scmo__t tnum">${esc(g.range)}</span>
            <span class="scmo__v tnum">${g.n}<i>차시</i></span>
            ${mark}
            ${low ? `<button type="button" class="scmo__add" data-mkseg="${i}" title="${esc(g.label)} 보강일 적기">+ 보강</button>` : ''}
          </span>`;
      }).join('');
      /* 주 1일·1일 2차시 반은 4주 최대치가 기준보다 작다 — 왜 부족한지 한 줄로 알려 준다 */
      const cap = s.dows.length * s.perDay * 4;
      if (cap < per - 1e-9) {
        hints.push(`<span class="scbar__hint">주 ${s.dows.length}일${s.perDay > 1 ? ` · 1일 ${s.perDay}차시` : ''} 수업이라 4주에 최대 ${cap}차시 — 목표를 ${cap * segs.length}차시로 두면 구간마다 맞습니다</span>`);
      }
      /* 앞 구간이 넘치고 뒤 구간이 못 미치면 — 보강으로 채우면 된다고 알려 준다 */
      const lows = segs.filter(g => !g.ok);
      const overs = segs.filter(g => g.over);
      if (lows.length) {
        const extra = overs.reduce((a, g) => a + g.extra, 0);
        hints.push(`<span class="scbar__hint scbar__hint--mk">${lows.map(g => `${esc(g.label)} <b>-${numText(g.gap)}차시</b>`).join(' · ')} — 구간 칸의 <b>+ 보강</b>으로 그 4주 안에 보강일을 적으면 ${lows.length > 1 ? '구간마다 ' : ''}${numText(per)}차시를 채웁니다${extra > 0 ? ` (${overs.map(g => esc(g.label) + ' +' + numText(g.extra)).join(' · ')} 여유)` : ''}</span>`);
      }
    } else {
      const ms = monthsOf(built.sessions);
      const per = ms.length && st.goal % ms.length === 0 ? st.goal / ms.length : 0;
      label = per ? `1달 <b>${per}차시</b> 기준` : '월별 차시';
      chips = ms.map(m => {
        const good = per ? m.n >= per : true;
        return `<span class="scmo ${good ? 'is-ok' : 'is-low'}">
            <span class="scmo__m">${m.label}</span>
            <span class="scmo__v tnum">${m.n}<i>차시</i></span>
            <span class="scmo__d">정규 ${m.reg}${m.mk ? ` · <em>보강 +${m.mk}</em>` : ''}</span>
            ${good ? '<svg class="ic ic--sm scmo__ck" viewBox="0 0 24 24"><path d="m5 12.8 4.4 4.4L19 6.6"/></svg>' : ''}
          </span>`;
      }).join('');
    }

    setHtml(box, `
      <div class="scbar__stats">
        <div class="scstat"><span class="scstat__k">목표</span><b class="scstat__v tnum">${st.goal}</b><span class="scstat__u">차시</span></div>
        <i class="scvline"></i>
        <div class="scstat"><span class="scstat__k">정규 배정</span><b class="scstat__v tnum">${st.reg}</b><span class="scstat__u">차시</span></div>
        <i class="scvline"></i>
        <div class="scstat"><span class="scstat__k">보강</span><b class="scstat__v scstat__v--coral tnum">+${st.mk}</b><span class="scstat__u">차시</span></div>
        <i class="scvline"></i>
        <div class="scstat scstat--sum"><span class="scstat__k">합계</span><b class="scstat__v tnum">${st.total}</b><span class="scstat__u">차시</span>${pill}</div>
      </div>
      <div class="scbar__months">
        ${toggle}
        <span class="scbar__mlabel">${label}</span>
        ${chips}
        ${hints.join('')}
      </div>`);
  }

  function paintGrid(c, s, built, p) {
    const grid = $('calcGrid');
    const st = statOf(s, built);
    const at = lastAt || Number(s.calcAt) || 0;
    const atText = at ? (() => {
      const d = new Date(at);
      const hh = String(d.getHours()).padStart(2, '0');
      const mm = String(d.getMinutes()).padStart(2, '0');
      return ` · 계산 ${D.md2(D.iso(d))} ${hh}:${mm}`;
    })() : '';

    const dayText = s.dows.map(d => DOW[d]).join('·');
    const classDayText = (Store.classDays(c) || []).join('·');
    const whenText = dayText === classDayText ? Store.classTimeText(c) : `${dayText} · ${Store.classTimeText(c)}`;
    $('calcSub').textContent = built.ok
      ? `${c.name} · ${whenText} · 1일 ${s.perDay}차시 · ${s.goal}차시${atText}`
      : `${c.name} · 기간을 넣어 주세요`;

    if (!built.ok) {
      setHtml(grid, UI.emptyState('수업 기간을 먼저 넣어 주세요',
        '분기 공통 시작일·종료일과 수업 요일을 정하면 차시와 날짜가 자동으로 채워집니다.'));
      $('calcExcluded').textContent = '공휴일 자동 제외 — · 추가 휴강 없음';
      return;
    }

    if (!built.sessions.length) {
      setHtml(grid, UI.emptyState('계산된 차시가 없습니다',
        '수업 요일을 고르고 휴강일을 확인한 뒤 [차시 자동 계산하기]를 눌러 주세요.'));
      $('calcExcluded').textContent = '공휴일 자동 제외 — · 추가 휴강 없음';
      return;
    }

    /* 4주씩 : 시작일 기준 28일 구간으로 / 월별 : 달력 월로 묶는다
       (칸은 그 안에서 자동 줄바꿈 — 데스크톱 8열 / 태블릿 5열 / 폰 3열) */
    const groups = gridGroups(p, built.sessions);
    const weeks = mode !== 'months';
    const segInfo = weeks ? segmentsOf(p, s.goal, built.sessions) : null;

    const cellHtml = x => {
      const t = Store.classTimeFor(c, x.date);
      return `<div class="sccell ${x.makeup ? 'sccell--makeup' : ''}" data-cell="${x.no}" role="button" tabindex="0"
              title="${esc(D.md2(x.date))} (${esc(D.dowName(x.date))}) ${esc(t.s)}–${esc(t.e)} · 눌러서 날짜 수정">
            <div class="sccell__top">
              <span class="sccell__no tnum">${x.no}차시</span>
              ${x.makeup ? '<span class="sccell__tag">보강</span>' : ''}
            </div>
            <div class="sccell__date tnum">${esc(D.md2(x.date))}</div>
            <div class="sccell__time tnum">${esc(t.s)}</div>
          </div>`;
    };

    setHtml(grid, groups.map((g, gi) => {
      const seg = segInfo ? segInfo.segs[gi] : null;
      return `
      <div class="scgroup ${weeks ? 'scgroup--weeks' : ''}">
        <div class="scgroup__label ${seg && !seg.ok ? 'is-low' : ''}">
          <b>${esc(g.label)}</b>
          ${weeks ? `<span class="scgroup__date">${esc(D.md2(g.from))}<br>~${esc(D.md2(g.to))}</span>` : ''}
          ${seg ? `<span class="scgroup__rng tnum" title="${esc(g.label)} 목표 ${esc(seg.range)}">${esc(seg.range)}</span>` : ''}
          <span>${g.items.length}차시</span>
          ${seg && !seg.ok
          ? `<button type="button" class="scgroup__add" data-mkseg="${gi}" title="${esc(g.label)} ${esc(D.md2(g.from))}~${esc(D.md2(g.to))} — 보강일 적기">+ 보강</button>`
          : ''}
        </div>
        <div class="scgroup__cells">
          ${g.items.length
        ? g.items.map(cellHtml).join('')
        : '<span class="scgroup__none">이 구간에 수업일이 없습니다</span>'}
        </div>
      </div>`;
    }).join(''));

    const offText = (p.offs || []).length
      ? (p.offs || []).map(o => `<b>${esc(D.md2(o.date))}</b> ${esc(o.label || '휴강')}`).join(' · ')
      : '없음';
    const holN = built.holidays.filter(h => !(p.hold || {})[h.date]).length;
    $('calcExcluded').innerHTML = `공휴일 자동 제외 <b>${holN}일</b> · 추가 휴강 ${offText}`;
  }

  /* ------------------------------------------------------------
     렌더
     ------------------------------------------------------------ */
  function emptyAll() {
    $('calcClass').innerHTML = '';
    ['calcGrid', 'calcSummary', 'calcNote', 'calcOffs', 'calcMakeups', 'calcHolidays'].forEach(id => {
      const el = $(id);
      if (el) { el.innerHTML = ''; delete el.dataset.sig; }
    });
    $('calcGrid').innerHTML = UI.emptyState('과정(반)이 없습니다', '홈의 [과정 관리]에서 이 분기 반을 먼저 만들어 주세요.');
    $('calcSub').textContent = '과정 없음';
    $('calcNote').innerHTML = '<span>과정(반)을 먼저 만들어 주세요.</span>';
    $('calcSummary').hidden = true;
    $('calcExcluded').textContent = '공휴일 자동 제외 — · 추가 휴강 없음';
  }

  function render() {
    if (!Store.teacherInfo() || view !== 'calc') return;
    const grid = $('calcGrid');
    if (!grid) return;

    /* 지난번에 보던 반을 기억한다 (새로고침 · 다른 기기에서도) */
    const p = payload();
    if (!cls && p.lastClass) cls = p.lastClass;
    if (p.segMode === 'months' || p.segMode === 'weeks') mode = p.segMode;
    const c = currentClass();
    if (!c) { emptyAll(); return; }

    /* 아직 공통 기간이 없으면 분기에 저장된 수강기간(없으면 홈의 교육기간)에서 한 번 가져온다 */
    if (!p.start || !p.end) {
      const ev = Store.events().find(e => e.kind === 'term' && e.start_date);
      const t = (Store.terms() || []).find(x => x.key === Store.currentTerm()) || {};
      const s0 = (ev && ev.start_date) || t.start || '';
      const e0 = (ev && (ev.end_date || ev.start_date)) || t.end || s0;
      let seeded = false;
      if (s0 && !p.start) { p.start = s0; seeded = true; }
      if (e0 && !p.end) { p.end = e0; seeded = true; }
      if (p.start && p.end && p.end < p.start) p.end = p.start;
      if (seeded) Store.saveCalc();
    }
    const s = settingsOf(c);
    const built = build(p, s);

    paintControls(c, p, s);
    paintChips(p, s);
    paintHolidays(p, built);
    paintNote(c, p, s, built);
    paintSummary(p, s, built);
    paintGrid(c, s, built, p);
    paintSubnav();
  }

  /* 4주씩 ↔ 월별 보기 — 다음에도 보던 기준으로 열린다 */
  function setSegMode(next) {
    const m = next === 'months' ? 'months' : 'weeks';
    if (m === mode) return;
    mode = m;
    const p = payload();
    p.segMode = mode;
    Store.saveCalc();
    render();
  }

  function paintSubnav() {
    document.querySelectorAll('#schedNav .subtab').forEach(b =>
      b.classList.toggle('is-active', b.dataset.sview === view));
    $('schedCalc').hidden = view !== 'calc';
    $('schedCalendar').hidden = view !== 'calendar';
    const note = $('schedNote');
    if (note) {
      note.textContent = view === 'calc'
        ? '교육기간과 반별 요일만 넣으면 차시·날짜가 자동으로 채워집니다'
        : '날짜를 누르면 그날 일정이 오른쪽에 열립니다';
    }
  }

  function setView(next) {
    view = next === 'calendar' ? 'calendar' : 'calc';
    paintSubnav();
    if (view === 'calc') render();
    else Schedule.render();
  }
  function visible() { return view === 'calc'; }

  /* ------------------------------------------------------------
     동작 — 설정 저장
     ------------------------------------------------------------ */
  function save() { Store.saveCalc(); render(); }

  function run() {
    const c = currentClass();
    if (!c) { UI.toast('과정(반)을 먼저 만들어 주세요.', 'warn'); Home.openClassManager(); return; }
    const p = payload();
    const s = settingsOf(c);
    if (!p.start || !p.end) { UI.toast('수업 시작일과 종료일을 먼저 넣어 주세요.', 'warn'); $('calcStart').focus(); return; }
    if (p.end < p.start) { UI.toast('종료일이 시작일보다 빠릅니다.', 'warn'); return; }
    if (!s.dows.length) { UI.toast('수업 요일을 하나 이상 골라 주세요.', 'warn'); return; }

    const built = build(p, s);
    s.calcAt = Date.now();
    lastAt = s.calcAt;
    Store.saveCalc();
    render();
    const st = statOf(s, built);
    const tail = st.diff === 0 ? `목표 ${st.goal}차시에 맞췄습니다` : st.diff < 0 ? `${-st.diff}차시 부족` : `목표보다 ${st.diff}차시 많음`;
    UI.toast(`${c.name} ${st.total}차시 계산 완료 · ${tail}`, st.diff === 0 ? 'ok' : 'warn');
  }

  async function resetClass() {
    const c = currentClass();
    if (!c) return;
    const yes = await UI.confirm({
      title: '이 반의 차시 조건 초기화',
      message: `${c.name}의 수업 요일 · 1일 차시 수 · 목표 · 보강일과 직접 바꾼 날짜를 모두 지우고 기본값으로 돌릴까요?\n공통 기간과 휴강일은 그대로 남습니다.`,
      okLabel: '초기화', danger: true
    });
    if (!yes) return;
    const p = payload();
    delete p.classes[c.name];
    lastAt = 0;
    Store.saveCalc();
    render();
    UI.toast('이 반의 차시 조건을 초기화했습니다.');
  }

  /* ------------------------------------------------------------
     동작 — 날짜 추가/삭제 · 칸 수정
     ------------------------------------------------------------ */
  function pickBoostrapDate() {
    const p = payload();
    if (p.start && p.end) {
      const today = D.todayISO();
      if (today >= p.start && today <= p.end) return today;
      return p.start;
    }
    return D.todayISO();
  }

  function addOff() {
    const p = payload();
    const id = 'off-' + uid().slice(0, 8);
    UI.openModal({
      title: '휴강일 추가',
      sub: '모든 반에 함께 적용됩니다',
      body: `<div class="mform">
        <div class="mrow">
          <label class="mfld"><span>날짜</span><input class="field" type="date" id="offDate" value="${esc(pickBoostrapDate())}"></label>
          <label class="mfld" style="flex:1.4 1 0"><span>이름 (선택)</span><input class="field" type="text" id="offLabel" maxlength="20" placeholder="예: 추석연휴 · 재량휴업"></label>
        </div>
        <p class="mhint">공휴일은 저절로 빠지니, 개교기념일 &middot; 재량휴업일 &middot; 현장체험학습처럼 <b>학교가 따로 쉬는 날</b>만 여기에 넣으시면 됩니다.</p>
      </div>`,
      footer: `<span class="spacer"></span><button class="btn btn--ghost" data-close="1">취소</button><button class="btn btn--primary" id="offSave">추가</button>`,
      onMount(ctl) {
        ctl.foot.querySelector('#offSave').onclick = () => {
          const date = ctl.body.querySelector('#offDate').value;
          const label = ctl.body.querySelector('#offLabel').value.trim();
          if (!date) { UI.toast('날짜를 선택해 주세요.', 'warn'); return; }
          if ((p.offs || []).some(o => o.date === date)) {
            UI.toast('이미 휴강일로 등록된 날짜입니다.', 'warn');
            return;
          }
          const holName = (typeof Holidays !== 'undefined') ? Holidays.nameOf(date) : '';
          if (holName && !(p.hold || {})[date]) {
            UI.toast(`${D.md2(date)}는 ${holName}이라 이미 자동으로 쉽니다.`, 'warn');
            return;
          }
          p.offs.push({ id, date, label });
          p.offs.sort((a, b) => a.date.localeCompare(b.date));
          ctl.close();
          save();
          UI.toast(`${D.md2(date)} 를 휴강일로 추가했습니다.`, 'ok');
        };
      }
    });
  }

  function addMakeup() {
    const c = currentClass();
    if (!c) { UI.toast('과정(반)을 먼저 만들어 주세요.', 'warn'); return; }
    const s = settingsOf(c);
    const id = 'mk-' + uid().slice(0, 8);
    UI.openModal({
      title: '보강일 추가',
      sub: `${c.name} · 1일 ${s.perDay}차시`,
      body: `<div class="mform">
        <label class="mfld"><span>보강 날짜</span><input class="field" type="date" id="mkDate" value="${esc(pickBoostrapDate())}"></label>
        <p class="mhint">보강일에는 1일 차시 수만큼(${s.perDay}차시) 차시가 붙고, 날짜 순서에 맞춰 정규 차시 사이로 들어갑니다.</p>
      </div>`,
      footer: `<span class="spacer"></span><button class="btn btn--ghost" data-close="1">취소</button><button class="btn btn--primary" id="mkSave">추가</button>`,
      onMount(ctl) {
        ctl.foot.querySelector('#mkSave').onclick = () => {
          const date = ctl.body.querySelector('#mkDate').value;
          if (!date) { UI.toast('날짜를 선택해 주세요.', 'warn'); return; }
          if (s.makeups.some(m => m.date === date)) { UI.toast('이미 보강일로 등록된 날짜입니다.', 'warn'); return; }
          s.makeups.push({ id, date });
          s.makeups.sort((a, b) => a.date.localeCompare(b.date));
          ctl.close();
          save();
          UI.toast(`${D.md2(date)} 보강 ${s.perDay}차시를 추가했습니다.`, 'ok');
        };
      }
    });
  }

  /* 4주 구간 안에서 보강일로 쓰기 좋은 날 — 주말 · 공휴일 · 휴강일 · 이미 수업일은 건너뜀 */
  function segmentFreeDate(g, p, s) {
    for (let i = 0; i < (g.days || 28); i++) {
      const d = D.addDays(g.from, i);
      if (d > g.to) break;
      const dow = D.dow(d);
      if (dow === 0 || dow === 6) continue;
      if ((p.offs || []).some(o => o.date === d)) continue;
      if (typeof Holidays !== 'undefined' && Holidays.isHoliday(d) && !(p.hold || {})[d]) continue;
      if ((s.dows || []).includes(dow)) continue;
      if ((s.makeups || []).some(m => m.date === d)) continue;
      return d;
    }
    return g.from;
  }

  /* 4주 구간이 기준보다 모자랄 때 — 그 구간 안의 보강일을 바로 적는다 (상단 보강일과 같은 s.makeups) */
  function addSegmentMakeup(idx) {
    const c = currentClass();
    if (!c) { UI.toast('과정(반)을 먼저 만들어 주세요.', 'warn'); return; }
    const p = payload();
    const s = settingsOf(c);
    const built = build(p, s);
    if (!built.ok || !built.sessions.length) {
      UI.toast('수업 기간을 먼저 넣어 주세요.', 'warn');
      return;
    }
    const info = segmentsOf(p, s.goal, built.sessions);
    const g = info.segs[idx];
    if (!g) return;
    const per = info.per;
    const need = Math.max(1, Math.ceil((per - g.n) / (s.perDay || 1) - 1e-9));
    const id = 'mk-' + uid().slice(0, 8);

    UI.openModal({
      title: `${g.label} 보강일 적기`,
      sub: `${c.name} · ${D.md2(g.from)}~${D.md2(g.to)} · 지금 ${g.n}차시 / 목표 ${g.range}`,
      body: `<div class="mform">
        <label class="mfld"><span>보강 날짜 — ${esc(g.label)} (${esc(D.md2(g.from))} ~ ${esc(D.md2(g.to))})</span>
          <input class="field" type="date" id="segMkDate" min="${esc(g.from)}" max="${esc(g.to)}" value="${esc(segmentFreeDate(g, p, s))}">
        </label>
        <p class="mhint">${g.ok ? '이 구간은 이미 기준을 채웠습니다 — 보강을 더 넣으면 차시가 늘어납니다.'
          : `<b>${numText(g.gap)}차시 부족</b> — 1일 ${s.perDay}차시라 <b>${need}일</b> 넣으면 ${esc(g.range)}를 채웁니다. 저장하면 이 구간 보강 차시로 들어가고 차시 번호 · 날짜가 다시 계산됩니다.`}</p>
        <p class="mhint" id="segMkHint"></p>
      </div>`,
      footer: `<span class="spacer"></span><button class="btn btn--ghost" data-close="1">취소</button><button class="btn btn--primary" id="segMkSave">보강 추가</button>`,
      onMount(ctl) {
        ctl.root.querySelectorAll('[data-close]').forEach(b => b.onclick = () => ctl.close());
        const inp = ctl.body.querySelector('#segMkDate');
        const hint = ctl.body.querySelector('#segMkHint');
        /* 고른 날이 공휴일 · 휴강일인지, 정규 수업일인지 미리 보여 준다 */
        const check = () => {
          const d = inp.value;
          if (!d) { hint.textContent = ''; return; }
          const notes = [];
          if (d < g.from || d > g.to) notes.push(`${g.label}(${D.md2(g.from)}~${D.md2(g.to)}) 안의 날짜를 골라 주세요`);
          const holName = (typeof Holidays !== 'undefined') ? Holidays.nameOf(d) : '';
          if (holName && !(p.hold || {})[d]) notes.push(`${D.md2(d)}는 ${holName} — 그날은 수업하지 않습니다`);
          if ((p.offs || []).some(o => o.date === d)) notes.push(`${D.md2(d)}는 휴강일입니다`);
          if ((s.makeups || []).some(m => m.date === d)) notes.push(`${D.md2(d)}는 이미 보강일입니다`);
          if (notes.length) { hint.textContent = notes.join(' · '); hint.className = 'mhint mhint--warn'; return; }
          hint.className = 'mhint';
          hint.textContent = (s.dows || []).includes(D.dow(d))
            ? `${D.md2(d)}(${D.dowName(d)})는 정규 수업일이라 그날 보강 ${s.perDay}차시가 더해집니다`
            : `${D.md2(d)}(${D.dowName(d)}) 보강 ${s.perDay}차시가 ${g.label} 구간에 들어갑니다`;
        };
        inp.addEventListener('change', check);
        inp.addEventListener('input', check);
        check();

        ctl.foot.querySelector('#segMkSave').onclick = () => {
          const date = inp.value;
          if (!date) { UI.toast('날짜를 선택해 주세요.', 'warn'); return; }
          if (date < g.from || date > g.to) {
            UI.toast(`${g.label} 구간(${D.md2(g.from)}~${D.md2(g.to)}) 안의 날짜를 골라 주세요. 다른 날은 위 [보강일 추가]로 넣을 수 있습니다.`, 'warn');
            return;
          }
          if ((p.offs || []).some(o => o.date === date)) { UI.toast('휴강일로 등록된 날짜입니다.', 'warn'); return; }
          const holName = (typeof Holidays !== 'undefined') ? Holidays.nameOf(date) : '';
          if (holName && !(p.hold || {})[date]) { UI.toast(`${D.md2(date)}는 ${holName}이라 수업하지 않습니다.`, 'warn'); return; }
          if (s.makeups.some(m => m.date === date)) { UI.toast('이미 보강일로 등록된 날짜입니다.', 'warn'); return; }
          s.makeups.push({ id, date });
          s.makeups.sort((a, b) => a.date.localeCompare(b.date));
          ctl.close();

          /* 저장 → 다시 계산해서 이 구간이 채워졌는지 바로 알려 준다 */
          const after = segmentsOf(p, s.goal, build(p, s).sessions);
          const ag = after.segs[idx] || g;
          s.calcAt = Date.now();
          lastAt = s.calcAt;
          Store.saveCalc();
          render();
          UI.toast(ag.ok
            ? `${g.label} 보강 ${D.md2(date)} 추가 · ${ag.range}를 ${ag.n}차시로 채웠습니다`
            : `${g.label} 보강 ${D.md2(date)} 추가 · 아직 ${numText(ag.gap)}차시 부족합니다`,
          ag.ok ? 'ok' : 'warn');
        };
      }
    });
  }

  function openCell(no) {
    const c = currentClass();
    if (!c) return;
    const p = payload();
    const s = settingsOf(c);
    const built = build(p, s);
    const sess = built.sessions.find(x => x.no === Number(no));
    if (!sess) return;

    UI.openModal({
      title: `${sess.no}차시 날짜 수정`,
      sub: `${c.name} · ${Store.termLabel(Store.currentTerm())}`,
      body: `<div class="mform">
        <label class="mfld"><span>날짜</span><input class="field" type="date" id="cellDate" value="${esc(sess.date)}"></label>
        <div class="msection"><span>구분</span>
          <div class="msectabs" id="cellKind">
            <button type="button" data-k="reg" class="${sess.makeup ? '' : 'is-active'}">정규 차시</button>
            <button type="button" data-k="makeup" class="${sess.makeup ? '' : 'is-active'}">보강 차시</button>
          </div>
        </div>
        <p class="mhint">이 차시의 날짜만 바꿉니다. 차시 번호와 순서는 그대로예요. 수업 요일 · 기간 · 보강일을 바꾸거나 조건 초기화를 누르면 자동 계산으로 돌아갑니다.</p>
      </div>`,
      footer: `<span class="spacer"></span><button class="btn btn--ghost" data-close="1">취소</button><button class="btn btn--primary" id="cellSave">저장</button>`,
      onMount(ctl) {
        let kind = sess.makeup ? 'makeup' : 'reg';
        const btns = ctl.body.querySelectorAll('#cellKind button');
        btns.forEach(b => b.onclick = () => {
          kind = b.dataset.k;
          btns.forEach(x => x.classList.toggle('is-active', x === b));
        });
        ctl.foot.querySelector('#cellSave').onclick = () => {
          const date = ctl.body.querySelector('#cellDate').value;
          if (!date) { UI.toast('날짜를 선택해 주세요.', 'warn'); return; }
          s.ovBase = built.sig;
          s.ov[sess.no] = { date, makeup: kind === 'makeup' };
          ctl.close();
          save();
          UI.toast(`${sess.no}차시를 ${D.md2(date)}(${D.dowName(date)})로 바꿨습니다.`, 'ok');
        };
      }
    });
  }

  /* ------------------------------------------------------------
     엑셀용 스냅샷
     ------------------------------------------------------------ */
  function snapshot() {
    const c = currentClass();
    if (!c) return null;
    const p = payload();
    const rows = [];
    termClasses().forEach(k => {
      const s = settingsOf(k);
      const b = build(p, s);
      if (!b.ok || !b.sessions.length) return;
      const segInfo = segmentsOf(p, s.goal, b.sessions);
      rows.push({
        name: k.name,
        days: s.dows.map(d => DOW[d]).join('·'),
        time: Store.classTimeText(k),
        perDay: s.perDay,
        goal: s.goal,
        makeups: s.makeups.map(m => m.date),
        sessions: b.sessions,
        times: b.sessions.map(x => Store.classTimeFor(k, x.date)),
        stat: statOf(s, b),
        segments: segInfo.segs,
        segPer: segInfo.per
      });
    });
    const current = rows.find(r => r.name === c.name) || rows[0] || null;
    return {
      term: Store.currentTerm(),
      termLabel: Store.termLabel(Store.currentTerm()),
      start: p.start, end: p.end,
      offs: (p.offs || []).slice(),
      current, classes: rows, today: D.todayISO()
    };
  }

  /* ------------------------------------------------------------
     이벤트
     ------------------------------------------------------------ */
  function bind() {
    if (!$('calcGrid')) return;

    document.querySelectorAll('#schedNav .subtab').forEach(b => {
      b.onclick = () => setView(b.dataset.sview);
    });

    /* 4주씩 | 월별 토글 (요약 바는 다시 그려지므로 위임으로 받는다) */
    const sumBox = $('calcSummary');
    if (sumBox) {
      sumBox.addEventListener('click', e => {
        const mk = e.target.closest('[data-mkseg]');
        if (mk) { addSegmentMakeup(Number(mk.dataset.mkseg)); return; }
        const b = e.target.closest('[data-seg]');
        if (b) setSegMode(b.dataset.seg);
      });
    }

    $('btnCalcRun').onclick = run;
    $('btnCalcReset').onclick = resetClass;
    $('btnCalcXlsx').onclick = () => Excel.downloadSessions();

    $('calcClass').onchange = e => {
      cls = e.target.value;
      lastAt = 0;
      const p = payload();
      p.lastClass = cls;
      Store.saveCalc();
      render();
    };

    $('calcStart').onchange = e => {
      const p = payload();
      p.start = e.target.value;
      if (p.start && p.end && p.end < p.start) p.end = p.start;
      save();
    };
    $('calcEnd').onchange = e => {
      const p = payload();
      p.end = e.target.value;
      if (p.start && p.end && p.end < p.start) { p.start = p.end; UI.toast('시작일을 종료일에 맞췄습니다.', 'warn'); }
      save();
    };

    $('btnCalcFromTerm').onclick = () => {
      const ev = Store.events().find(e => e.kind === 'term' && e.start_date);
      if (!ev) { UI.toast('홈에 등록된 교육기간이 없습니다. 홈에서 먼저 등록해 주세요.', 'warn'); return; }
      const p = payload();
      p.start = ev.start_date;
      p.end = ev.end_date || ev.start_date;
      save();
      UI.toast(`홈 교육기간(${D.md2(p.start)} ~ ${D.md2(p.end)})을 가져왔습니다.`, 'ok');
    };

    $('calcDows').addEventListener('click', e => {
      const b = e.target.closest('[data-dow]');
      if (!b) return;
      const c = currentClass();
      if (!c) return;
      const s = settingsOf(c);
      const n = Number(b.dataset.dow);
      const i = s.dows.indexOf(n);
      if (i >= 0) {
        if (s.dows.length === 1) { UI.toast('수업 요일은 하나 이상 골라 주세요.', 'warn'); return; }
        s.dows.splice(i, 1);
      } else {
        s.dows.push(n);
      }
      s.dows.sort((a, b2) => a - b2);
      save();
    });

    $('calcPerDay').addEventListener('click', e => {
      const b = e.target.closest('[data-perday]');
      if (!b) return;
      const c = currentClass();
      if (!c) return;
      settingsOf(c).perDay = Number(b.dataset.perday) === 2 ? 2 : 1;
      save();
    });

    $('calcGoal').addEventListener('change', e => {
      const c = currentClass();
      if (!c) return;
      const v = Math.min(99, Math.max(1, Number(e.target.value) || 24));
      settingsOf(c).goal = v;
      e.target.value = String(v);
      save();
    });
    $('calcGoal').addEventListener('keydown', e => {
      if (e.key === 'Enter') { e.preventDefault(); e.target.blur(); }
    });

    $('calcOffs').addEventListener('click', e => {
      const del = e.target.closest('[data-off-del]');
      if (del) {
        const p = payload();
        p.offs = (p.offs || []).filter(o => o.id !== del.dataset.offDel);
        save();
        UI.toast('휴강일을 뺐습니다.');
        return;
      }
      if (e.target.closest('#btnAddOff')) addOff();
    });

    /* 공휴일 칩 → 이번 분기에 그날만 수업 / 다시 제외 */
    const holBox = $('calcHolidays');
    if (holBox) {
      const toggle = date => {
        if (!date) return;
        const p = payload();
        const name = ((typeof Holidays !== 'undefined') ? Holidays.nameOf(date) : '') || '공휴일';
        if (p.hold[date]) {
          delete p.hold[date];
          save();
          UI.toast(`${D.md2(date)} ${name} — 다시 쉽니다.`, 'ok');
        } else {
          p.hold[date] = true;
          save();
          UI.toast(`${D.md2(date)} ${name} — 이번 분기에만 수업합니다.`, 'ok');
        }
      };
      holBox.addEventListener('click', e => {
        const chip = e.target.closest('[data-hol]');
        if (chip) toggle(chip.dataset.hol);
      });
      holBox.addEventListener('keydown', e => {
        if (e.key !== 'Enter' && e.key !== ' ') return;
        const chip = e.target.closest('[data-hol]');
        if (!chip) return;
        e.preventDefault();
        toggle(chip.dataset.hol);
      });
    }

    $('calcMakeups').addEventListener('click', e => {
      const del = e.target.closest('[data-mk-del]');
      if (del) {
        const c = currentClass();
        if (!c) return;
        const s = settingsOf(c);
        s.makeups = s.makeups.filter(m => m.id !== del.dataset.mkDel);
        save();
        UI.toast('보강일을 뺐습니다.');
        return;
      }
      if (e.target.closest('#btnAddMakeup')) addMakeup();
    });

    $('calcGrid').addEventListener('click', e => {
      const mk = e.target.closest('[data-mkseg]');
      if (mk) { addSegmentMakeup(Number(mk.dataset.mkseg)); return; }
      const cell = e.target.closest('[data-cell]');
      if (cell) openCell(cell.dataset.cell);
    });
    $('calcGrid').addEventListener('keydown', e => {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      const cell = e.target.closest('[data-cell]');
      if (!cell) return;
      e.preventDefault();
      openCell(cell.dataset.cell);
    });
  }

  return {
    render, bind, setView, setSegMode, visible, snapshot, build, currentClass,
    weekSegments, segmentsOf, state: () => ({ view, cls, mode })
  };
})();
