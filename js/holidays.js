/* ============================================================
   한국 법정 공휴일 · 대체공휴일 (2025 ~ 2028)
   ------------------------------------------------------------
   · 외부 API 없이 브라우저 안에서만 계산한다 (인터넷 없이도 동작).
   · 근거: 「공휴일에 관한 법률」 · 「관공서의 공휴일에 관한 규정」
     (2026. 4. 30. 개정 → 노동절 5/1 · 제헌절 7/17 이 2026년부터 공휴일,
      두 날도 토·일요일이나 다른 공휴일과 겹치면 대체공휴일)
   · 음력 명절(설날 · 부처님오신날 · 추석)은 우주항공청 월력요항(2025~2027),
     한국천문연구원 달력자료(2028)의 양력 날짜를 그대로 넣었다.
   · 대체공휴일 규칙
       - 국경일(삼일절·제헌절·광복절·개천절·한글날), 부처님오신날, 노동절,
         어린이날, 성탄절 → 토·일요일 또는 다른 공휴일과 겹칠 때
       - 설날 연휴 · 추석 연휴      → 일요일 또는 다른 공휴일과 겹칠 때
       - 신정 · 현충일 · 선거일 · 임시공휴일 → 대체 없음
       - 대체일은 그 공휴일 다음의 첫 번째 비공휴일(토·일·공휴일이 아닌 날)
   ============================================================ */

const Holidays = (function () {
  /* 음력 명절의 양력 날짜 (해당 해의 설날 · 부처님오신날 · 추석) */
  const LUNAR = {
    2025: { seollal: '2025-01-29', buddha: '2025-05-05', chuseok: '2025-10-06' },
    2026: { seollal: '2026-02-17', buddha: '2026-05-24', chuseok: '2026-09-25' },
    2027: { seollal: '2027-02-07', buddha: '2027-05-13', chuseok: '2027-09-15' },
    2028: { seollal: '2028-01-27', buddha: '2028-05-02', chuseok: '2028-10-03' }
  };

  /* 양력 고정 공휴일. from: 이 해부터 공휴일, noSub: 대체공휴일 없음 */
  const FIXED = [
    { md: '01-01', name: '신정', noSub: true },
    { md: '03-01', name: '삼일절' },
    { md: '05-01', name: '노동절', from: 2026 },
    { md: '05-05', name: '어린이날' },
    { md: '06-06', name: '현충일', noSub: true },
    { md: '07-17', name: '제헌절', from: 2026 },
    { md: '08-15', name: '광복절' },
    { md: '10-03', name: '개천절' },
    { md: '10-09', name: '한글날' },
    { md: '12-25', name: '성탄절' }
  ];

  /* 확정된 임시공휴일 · 선거일 (앞으로 지정되는 임시공휴일은 넣지 않는다) */
  const EXTRA = {
    '2025-01-27': '임시공휴일',
    '2025-10-01': '국군의날(임시공휴일)',
    '2026-06-03': '지방선거일',
    '2028-04-12': '국회의원선거일'
  };

  const YEARS = [2025, 2026, 2027, 2028];
  const cache = {};

  function addDaysISO(iso, n) {
    if (typeof D !== 'undefined' && D.addDays) return D.addDays(iso, n);
    const p = iso.split('-').map(Number);
    const d = new Date(p[0], p[1] - 1, p[2] + n);
    const z = x => String(x).padStart(2, '0');
    return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}`;
  }
  function dowOf(iso) {
    if (typeof D !== 'undefined' && D.dow) return D.dow(iso);
    const p = iso.split('-').map(Number);
    return new Date(p[0], p[1] - 1, p[2]).getDay();
  }

  /* 한 해의 기본 공휴일 (대체공휴일 제외) */
  function baseOf(year) {
    const list = [];
    FIXED.forEach(f => {
      if (f.from && year < f.from) return;
      list.push({
        date: `${year}-${f.md}`,
        name: f.name,
        rule: f.noSub ? 'none' : 'A'      // A: 토·일·겹침, B: 일·겹침, none: 대체 없음
      });
    });

    const l = LUNAR[year];
    if (l) {
      [['seollal', '설날'], ['chuseok', '추석']].forEach(([key, label]) => {
        const day = l[key];
        list.push({ date: addDaysISO(day, -1), name: `${label} 연휴`, rule: 'B' });
        list.push({ date: day, name: label, rule: 'B' });
        list.push({ date: addDaysISO(day, 1), name: `${label} 연휴`, rule: 'B' });
      });
      list.push({ date: l.buddha, name: '부처님오신날', rule: 'A' });
    }

    Object.keys(EXTRA).forEach(d => {
      if (d.slice(0, 4) !== String(year)) return;
      list.push({ date: d, name: EXTRA[d], rule: 'none', extra: true });
    });
    return list;
  }

  /* 한 해의 공휴일 전체 (대체공휴일 포함, 날짜 순) */
  function yearOf(year) {
    if (cache[year]) return cache[year];
    const base = baseOf(year);

    const byDate = {};
    base.forEach(h => { (byDate[h.date] = byDate[h.date] || []).push(h); });

    const out = base.map(h => ({ date: h.date, name: h.name, rule: h.rule, sub: false }));
    const taken = new Set(base.map(h => h.date));

    const needs = [];
    Object.keys(byDate).sort().forEach(d => {
      const hs = byDate[d];
      const dow = dowOf(d);
      const weekend = dow === 0 || dow === 6;
      const overlap = hs.length > 1;
      const need = hs.some(h => h.rule === 'A' && (weekend || overlap))
        || hs.some(h => h.rule === 'B' && (dow === 0 || overlap));
      if (need) needs.push({ date: d, names: hs.map(h => h.name) });
    });

    needs.forEach(n => {
      let d = addDaysISO(n.date, 1);
      let guard = 0;
      while (guard++ < 40 && (taken.has(d) || dowOf(d) === 0 || dowOf(d) === 6)) d = addDaysISO(d, 1);
      taken.add(d);
      out.push({
        date: d,
        name: `대체공휴일(${n.names.join('·')})`,
        rule: 'SUB',
        sub: true,
        from: n.date
      });
    });

    out.sort((a, b) => a.date.localeCompare(b.date));

    /* 같은 날에 두 공휴일이 겹치면(예: 2025 어린이날 = 부처님오신날) 한 줄로 합친다 */
    const merged = [];
    out.forEach(h => {
      const hit = merged.find(m => m.date === h.date);
      if (!hit) { merged.push(h); return; }
      if (hit.name.indexOf(h.name) < 0) hit.name += '·' + h.name;
      if (hit.rule === 'none' && h.rule !== 'none') hit.rule = h.rule;
      if (h.sub) { hit.sub = true; hit.from = hit.from || h.from; }
    });

    cache[year] = merged;
    return merged;
  }

  /* 기간(양 끝 포함) 안의 공휴일 */
  function between(start, end) {
    if (!start || !end || end < start) return [];
    const y1 = Number(start.slice(0, 4));
    const y2 = Number(end.slice(0, 4));
    const list = [];
    for (let y = y1; y <= y2 && y < y1 + 10; y++) {
      yearOf(y).forEach(h => {
        if (h.date >= start && h.date <= end) list.push(h);
      });
    }
    return list.sort((a, b) => a.date.localeCompare(b.date));
  }

  /* { '2026-12-25': { name, sub, rule, date } } */
  function mapBetween(start, end) {
    const map = {};
    between(start, end).forEach(h => {
      if (!map[h.date]) map[h.date] = h;
      else if (map[h.date].name.indexOf(h.name) < 0) map[h.date].name += '·' + h.name;
    });
    return map;
  }

  function nameOf(iso) {
    if (!iso) return '';
    const hit = yearOf(Number(iso.slice(0, 4))).find(h => h.date === iso);
    return hit ? hit.name : '';
  }
  function isHoliday(iso) { return !!nameOf(iso); }

  /* 이 앱이 음력 명절까지 정확히 아는 해 */
  function knownYear(year) { return !!LUNAR[year]; }

  return {
    years: () => YEARS.slice(),
    knownYear, yearOf, between, mapBetween, nameOf, isHoliday,
    /* 2025~2028 밖의 해는 양력 공휴일만 계산된다 — 화면에서 안내할 때 쓴다 */
    ranged: (start, end) => {
      if (!start || !end) return false;
      const y1 = Number(start.slice(0, 4));
      const y2 = Number(end.slice(0, 4));
      for (let y = y1; y <= y2; y++) if (!knownYear(y)) return false;
      return true;
    }
  };
})();
