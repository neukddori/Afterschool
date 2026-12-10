/* ============================================================
   등록명부 시트 — 성희 님이 쓰는 엑셀 양식(IMG_5457) 그대로
   · 1행 제목 / 2행 수강기간
   · 3행~ 위쪽 요약표 (과정 현황 · 전교생 · 전월/목표/참여율 · 수강료 월별)
   · 17행 헤더 + 18행부터 등록생 22열
   XLSX(스타일 지원 빌드)만 알면 되는 순수 함수라 따로 시험할 수 있게 분리했다.

   v1.4.0 디자인 개편 — 값·칸 위치·병합은 그대로 두고 겉모습만
   딥 네이비 제목 · 슬레이트/소프트 파스텔 팔레트 · 연회색 얇은 테두리 ·
   짝수 줄 옅은 줄무늬로 정리했다.
   ============================================================ */

const RegisterSheet = (function () {
  /* 자격증 7종 ↔ 앱의 자격증 기록 연결 */
  const CERT_COLS = [
    { key: 'power', head: '파워자격', subject: '파워포인트', re: /파워|ppt|프리젠/i },
    { key: 'hangul', head: '한글자격', subject: '한글', re: /한글|hwp/i },
    { key: 'excel', head: '엑셀자격', subject: '엑셀', re: /엑셀|excel/i },
    { key: 'multi', head: '멀티자격', subject: '멀티미디어', re: /멀티/i },
    { key: 'search', head: '정보검색', subject: '정보검색', re: /정보검색|인터넷/i },
    { key: 'coding', head: '코딩자격', subject: '코딩', re: /코딩|파이썬|엔트리|sw/i },
    { key: 'mobile', head: '모바일앱자격', subject: '모바일앱', re: /모바일|앱/i }
  ];

  const HEAD = [
    '순번', '과정명', '기존/신규', '학년', '반', '번호', '이름', '핸드폰', '비고',
    '하교 후 이동장소', '형제여부', '이중수강', '재등록', '심화신청여부',
    '파워자격', '한글자격', '엑셀자격', '멀티자격', '정보검색', '코딩자격', '모바일앱자격',
    '특이사항'
  ];

  /* ---------- 색 ---------- */
  const C = {
    navy: '1E3A5F',          /* 제목 배너 */
    slate: '334155',         /* 명부 헤더 · 진한 글자 */
    slateMid: '475569',      /* 월 헤더 · 보조 글자 */
    text: '334155',          /* 기본 글자 */
    textDeep: '1E293B',
    white: 'FFFFFF',

    blueHead: 'DCE8F8',      /* 과정별 현황 헤더 */
    blueSoft: 'EFF6FF',      /* 총인원 행 */
    blueTxt: '1E3A5F',

    mintHead: 'DCFCE7',      /* 학년별 헤더/합계 */
    mintSoft: 'F0FDF4',      /* 학년 라벨 */
    mintTxt: '166534',

    lavender: 'F1F5F9',      /* 지표 라벨 */
    lavenderTxt: '334155',
    amber: 'FEF3C7',         /* 총인원 · 수강료 헤더 */
    amberTxt: '92400E',
    amberSoft: 'FFFBEB',
    sky: 'E0F2FE',           /* 재등록률 */
    rose: 'FEE2E2',          /* 부족인원 */
    coralTxt: 'DC2626',      /* 잔여좌석 0 */
    roseTxt: '991B1B',
    skyTxt: '0C4A6E',
    mintCell: 'ECFDF5',      /* 회사보고 */

    zebra: 'F8FAFC',         /* 명부 짝수 줄 */
    subtotal: 'F8FAFC',
    line: 'CBD5E1',          /* 기본 테두리 */
    lineStrong: '94A3B8',    /* 표 외곽 · 합계 줄 */
    lineFaint: 'E2E8F0'
  };

  const MID = { horizontal: 'center', vertical: 'center', wrapText: true };
  const LEFT = { horizontal: 'left', vertical: 'center', wrapText: true, indent: 1 };

  function fill(rgb) { return { patternType: 'solid', fgColor: { rgb } }; }
  /* 글자·테두리 색은 8자리(ARGB)로 — 6자리만 쓰면 일부 엑셀에서 투명(00)으로 읽힌다 */
  function argb(rgb) { const s = String(rgb || C.line); return s.length === 6 ? 'FF' + s : s; }
  function edge(color) { return { style: 'thin', color: { rgb: argb(color || C.line) } }; }
  function frameLine(color) {
    const e = edge(color);
    return { top: e, bottom: e, left: e, right: e };
  }
  function st(opt) {
    const o = opt || {};
    const s = {
      font: { name: '맑은 고딕', sz: o.sz || 10, bold: !!o.bold, color: { rgb: argb(o.color || C.text) } },
      alignment: o.align || MID
    };
    if (o.border !== false) s.border = frameLine(o.borderColor || C.line);
    if (o.bg) s.fill = fill(o.bg);
    if (o.numFmt) s.numFmt = o.numFmt;
    return s;
  }

  function pad2(n) { return String(n).padStart(2, '0'); }
  function krDate(iso) {
    if (!iso) return '';
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso));
    if (!m) return String(iso);
    return `${Number(m[1])}년 ${Number(m[2])}월 ${Number(m[3])}일`;
  }
  function comma(n) { return Number(n || 0).toLocaleString('ko-KR'); }
  function isYes(v) {
    const s = String(v == null ? '' : v).trim();
    if (!s) return false;
    return !/^(아니오|아니요|없음|no|n|x|-|0)$/i.test(s);
  }

  /* 자격증 기록 → 그 학생의 7칸 값 */
  function certCells(certs) {
    const out = {};
    CERT_COLS.forEach(col => { out[col.key] = ''; });
    (certs || []).forEach(c => {
      const subject = String(c.subject || '');
      const col = CERT_COLS.find(x => x.re.test(subject));
      if (!col) return;
      const val = c.status === 'plan'
        ? '예정'
        : (String(c.grade || '').trim() || (c.status === 'cancel' ? '취소' : 'O'));
      if (!out[col.key]) out[col.key] = val;
    });
    return out;
  }

  /* ---------- 값 계산 ---------- */
  function summarize(o) {
    const rows = o.rows || [];
    const classes = o.classes || [];
    const total = rows.length;
    const baseCount = rows.filter(r => String(r.kind || '').indexOf('재등') === 0).length;
    const newCount = total - baseCount;
    const prev = Number(o.prevTotal) || 0;
    const target = Number(o.target) || 0;
    const schoolTotal = Number(o.schoolTotal) || 0;
    const grades = (o.grades || []).map(Number);
    const gradeSum = grades.reduce((a, b) => a + b, 0);
    const seats = classes.reduce((a, c) => a + (Number(c.seats) || 0), 0);
    const taken = classes.reduce((a, c) => a + (Number(c.count) || 0), 0);
    const regCount = classes.filter(c => c.kind !== 'qual').reduce((a, c) => a + (Number(c.count) || 0), 0);
    const qualCount = classes.filter(c => c.kind === 'qual').reduce((a, c) => a + (Number(c.count) || 0), 0);
    const doubleCount = rows.filter(r => isYes(r.dbl)).length;
    const fee = Number(o.fee) || 0;
    return {
      total, baseCount, newCount, prev, target, schoolTotal, grades, gradeSum,
      seats, taken, remain: Math.max(0, seats - taken),
      regCount, qualCount, doubleCount,
      reregRate: prev > 0 ? baseCount / prev : (total > 0 ? baseCount / total : 0),
      joinRate: schoolTotal > 0 ? gradeSum / schoolTotal : 0,
      shortage: Math.max(0, target - total),
      fee, feeTotal: total * fee
    };
  }

  /* ---------- 시트 만들기 ---------- */
  function build(opts) {
    const o = opts || {};
    const TIME = 10;
    const s = summarize(o);
    const classes = o.classes || [];
    const rows = o.rows || [];
    const months = (o.months || []).slice(0, 6);
    const monthly = o.monthly || {};

    const ws = {};
    const merges = [];
    function cell(r, c, v, style, type) {
      const addr = XLSX.utils.encode_cell({ r: r - 1, c: c - 1 });
      const isNum = type === 'n' || (type == null && typeof v === 'number');
      ws[addr] = { v: v == null ? '' : v, t: isNum ? 'n' : 's' };
      if (type === 'n') ws[addr].t = 'n';
      if (style) ws[addr].s = style;
      return ws[addr];
    }
    function merge(r1, c1, r2, c2) {
      merges.push({ s: { r: r1 - 1, c: c1 - 1 }, e: { r: r2 - 1, c: c2 - 1 } });
    }

    /* --- 1~2행 : 제목 · 수강기간 --- */
    cell(1, 1, `${o.school || ''} 특기적성 컴퓨터부 등록명부`,
      st({ bold: true, sz: 18, bg: C.navy, color: C.white, border: true, borderColor: C.navy }), 's');
    merge(1, 1, 1, 22);
    const period = (o.start || o.end)
      ? `${krDate(o.start) || '-'}~${krDate(o.end) || '-'}`
      : '-';
    cell(2, 1, `수강기간 : ${period}`,
      st({ bold: true, sz: 10, bg: C.white, color: C.slateMid, align: LEFT, border: false }), 's');
    ws['A2'].border = { bottom: edge(C.lineFaint) };
    merge(2, 1, 2, 22);

    /* --- 3행 : 왼쪽 과정 표 헤더 --- */
    const lHead = ['과정명', '현황', '잔여좌석', '예산변동', '좌석'];
    lHead.forEach((h, i) =>
      cell(3, 1 + i, h, st({ bold: true, sz: 10, bg: C.blueHead, color: C.blueTxt }), 's'));

    let r = 4;
    classes.forEach(c => {
      const seats = Number(c.seats) || 0;
      const count = Number(c.count) || 0;
      const remain = Math.max(0, seats - count);
      cell(r, 1, c.name || '', st({ bold: true, bg: C.white, color: C.blueTxt, align: LEFT }), 's');
      cell(r, 2, count, st({ bg: C.white, numFmt: '0' }), 'n');
      cell(r, 3, remain, st({
        numFmt: '0',
        bg: C.white,
        bold: remain <= 0,
        color: remain <= 0 ? C.coralTxt : C.text
      }), 'n');
      cell(r, 4, (Number(c.budget) || 0) || '', st({ numFmt: '#,##0', bg: C.white }), (Number(c.budget) || 0) ? 'n' : 's');
      cell(r, 5, seats, st({ numFmt: '0', bg: C.subtotal }), 'n');
      r += 1;
    });
    const totalRow = Math.max(r, 4);
    cell(totalRow, 1, '총인원', st({ bold: true, bg: C.blueSoft, color: C.blueTxt }), 's');
    cell(totalRow, 2, s.taken, st({ bold: true, bg: C.blueSoft, color: C.blueTxt, numFmt: '0' }), 'n');
    cell(totalRow, 3, s.remain, st({ bold: true, bg: C.blueSoft, color: C.blueTxt, numFmt: '0' }), 'n');
    cell(totalRow, 4, '', st({ bg: C.blueSoft }), 's');
    cell(totalRow, 5, s.seats, st({ bold: true, bg: C.blueSoft, color: C.blueTxt, numFmt: '0' }), 'n');
    cell(totalRow + 1, 2, s.fee ? s.fee : '', st({ numFmt: '#,##0', bold: true, bg: C.subtotal, color: C.blueTxt }), s.fee ? 'n' : 's');
    cell(totalRow + 1, 3, s.feeTotal ? s.feeTotal : '', st({ numFmt: '#,##0', bold: true, bg: C.subtotal, color: C.blueTxt }), s.feeTotal ? 'n' : 's');

    /* --- 3~10행 : 전교생 / 학년별 --- */
    cell(3, 7, '전교생', st({ bold: true, bg: C.mintHead, color: C.mintTxt }), 's');
    cell(3, 8, s.schoolTotal, st({ bold: true, bg: C.white, color: C.mintTxt, numFmt: '#,##0' }), 'n');
    const gradeLabel = ['1학년', '2학년', '3학년', '4학년', '5학년', '6학년'];
    gradeLabel.forEach((label, i) => {
      cell(4 + i, 7, label, st({ bg: C.mintHead, color: C.mintTxt }), 's');
      cell(4 + i, 8, s.grades[i] || 0, st({ bg: C.white, numFmt: '0' }), 'n');
    });
    cell(10, 7, '합계', st({ bold: true, bg: C.mintHead, color: C.mintTxt }), 's');
    cell(10, 8, s.gradeSum, st({ bold: true, bg: C.mintSoft, color: C.mintTxt, numFmt: '0' }), 'n');

    cell(12, 7, '정규반', st({ bold: true, bg: C.mintHead, color: C.mintTxt }), 's');
    cell(12, 8, s.regCount, st({ bg: C.white, numFmt: '0' }), 'n');
    cell(13, 7, '자격2반', st({ bold: true, bg: C.mintHead, color: C.mintTxt }), 's');
    cell(13, 8, s.qualCount, st({ bg: C.white, numFmt: '0' }), 'n');

    /* --- 3~10행 : 전월 · 신규/기존 · 목표 (라벤더 라벨 + 핵심만 파스텔 포인트) --- */
    const mid = [
      [3, '전월인원', `${s.prev}명`, null, C.white],
      [4, '신규\n기존', `${s.newCount}명\n${s.baseCount}명`, null, C.white],
      [5, '총인원', `${s.total}명`, null, C.amber],
      [6, '재등록률', { v: s.reregRate, fmt: '0%' }, null, C.sky],
      [7, '목표인원', `${s.target}명`, null, C.white],
      [8, '부족인원', `${s.shortage}명`, null, C.rose],
      [9, '참여율', { v: s.joinRate, fmt: '0.00%' }, null, C.white],
      [10, '이중수강', s.doubleCount, null, C.white]
    ];
    const keyText = { 5: C.amberTxt, 6: C.skyTxt, 8: C.roseTxt };
    mid.forEach(([row, label, val, bgL, bgR]) => {
      const isKey = !!keyText[row];
      cell(row, 10, label, st({ bold: true, bg: C.lavender, color: C.lavenderTxt }), 's');
      const vs = st({
        bold: true,
        bg: bgR || C.white,
        color: keyText[row] || C.textDeep
      });
      if (val && typeof val === 'object' && val.fmt) {
        vs.numFmt = val.fmt;
        cell(row, 11, val.v, vs, 'n');
      } else if (typeof val === 'number') {
        vs.numFmt = '0';
        cell(row, 11, val, vs, 'n');
      } else {
        cell(row, 11, val, vs, 's');
      }
    });

    /* --- 3행~ : 수강료 표 (M~T열) --- */
    const feeCol = 13;                 /* M */
    const mCol = 14;                   /* N */
    const totalCol = mCol + 6;         /* T : 6개월 칸 뒤 총원 */
    cell(3, feeCol, '수강료', st({ bold: true, bg: C.amber, color: C.amberTxt }), 's');
    cell(3, mCol, s.fee, st({ bold: true, bg: C.amber, color: C.amberTxt, numFmt: '#,##0' }), 'n');
    cell(3, mCol + 1, '반액', st({ bold: true, bg: C.amber, color: C.amberTxt }), 's');
    cell(3, mCol + 2, Number(o.halfFee) || 0, st({ bold: true, bg: C.amber, color: C.amberTxt, numFmt: '#,##0' }), 'n');

    for (let i = 0; i < 6; i++) {
      /* 값이 없는 달 칸은 진한 머리를 비우지 않고 옅게 둔다 */
      cell(4, mCol + i, months[i] ? `${months[i].m}월` : '',
        months[i]
          ? st({ bold: true, bg: C.slateMid, color: C.white, borderColor: C.slateMid })
          : st({ bg: C.lavender }), 's');
    }
    cell(4, totalCol, '총원', st({ bold: true, bg: C.slateMid, color: C.white, borderColor: C.slateMid }), 's');

    const kinds = [
      ['스쿨인원', 'school', C.white],
      ['현금인원', 'cash', C.white],
      ['미납인원', 'unpaid', C.white],
      ['국비인원', 'gov', C.white],
      ['특강인원', 'special', C.white]
    ];
    const monthVal = (mo, f) => Number(((monthly[mo.key] || {})[f]) || 0);

    kinds.forEach(([label, f, bg], i) => {
      const row = 5 + i;
      cell(row, feeCol, label, st({ bold: true, bg: C.lavender, color: C.lavenderTxt }), 's');
      let sum = 0;
      months.forEach((mo, j) => {
        const v = monthVal(mo, f);
        sum += v;
        cell(row, mCol + j, v || '', st({ numFmt: '#,##0', bg, color: C.text }), v ? 'n' : 's');
      });
      cell(row, totalCol, sum || 0, st({ bold: true, numFmt: '#,##0', bg: C.subtotal, color: C.slate }), 'n');
    });

    /* 월 총인원 · 수강료 총액 · 회사보고 — 은은한 구분 배경 */
    const sumOf = (mo, fields) => fields.reduce((a, f) => a + monthVal(mo, f), 0);
    const FIVE = ['school', 'cash', 'unpaid', 'gov', 'special'];
    const rowsMeta = [
      [10, '월 총인원', C.subtotal, C.slate],
      [11, '수강료 총액', C.blueSoft, C.blueTxt],
      [12, '회사보고', C.mintCell, C.mintTxt]
    ];

    rowsMeta.forEach(([row, label, bg, color]) => {
      cell(row, feeCol, label, st({ bold: true, bg, color }), 's');
    });

    let totalAll = 0, moneyAll = 0, reportAll = 0;
    months.forEach((mo, j) => {
      const people = sumOf(mo, FIVE);
      const money = people * s.fee;
      const report = (people - monthVal(mo, 'unpaid')) * s.fee;
      totalAll += people;
      moneyAll += money;
      reportAll += report;
      cell(10, mCol + j, people, st({ numFmt: '#,##0', bg: C.subtotal, color: C.slate }), people ? 'n' : 's');
      cell(11, mCol + j, money ? money : '-', st({ numFmt: '#,##0', bg: C.blueSoft, color: C.blueTxt }), money ? 'n' : 's');
      cell(12, mCol + j, report ? report : 0, st({ numFmt: '#,##0', bg: C.mintCell, color: C.mintTxt }), 'n');
    });
    cell(10, totalCol, totalAll, st({ bold: true, numFmt: '#,##0', bg: C.subtotal, color: C.slate }), 'n');
    cell(11, totalCol, moneyAll ? moneyAll : '-', st({ bold: true, numFmt: '#,##0', bg: C.blueSoft, color: C.blueTxt }), moneyAll ? 'n' : 's');
    cell(12, totalCol, reportAll, st({ bold: true, numFmt: '#,##0', bg: C.mintCell, color: C.mintTxt }), 'n');

    /* --- 마지막 : 아래 총원 줄 --- */
    cell(13, feeCol, '총원', st({ bold: true, bg: C.lavender, color: C.lavenderTxt }), 's');
    let monthPeopleAll = 0;
    months.forEach((mo, j) => {
      const people = sumOf(mo, FIVE);
      monthPeopleAll += people;
      cell(13, mCol + j, people, st({ numFmt: '#,##0', bg: C.subtotal, color: C.slate }), people ? 'n' : 's');
    });
    cell(13, totalCol, monthPeopleAll, st({ bold: true, numFmt: '#,##0', bg: C.subtotal, color: C.slate }), 'n');

    /* 빈 칸에도 표 테두리를 그려 둔다 (사진처럼 칸이 이어져 보이도록) */
    function box(r1, c1, r2, c2) {
      for (let rr = r1; rr <= r2; rr++) {
        for (let cc = c1; cc <= c2; cc++) {
          const addr = XLSX.utils.encode_cell({ r: rr - 1, c: cc - 1 });
          if (!ws[addr]) ws[addr] = { t: 's', v: '' };
          if (!ws[addr].s) ws[addr].s = st({});
          ws[addr].s.border = frameLine(C.line);
        }
      }
    }
    box(3, 1, totalRow + 1, 5);      /* 과정 표 + 단가/금액 */
    box(3, 7, 10, 8);                /* 전교생 · 학년별 · 합계 */
    box(12, 7, 13, 8);               /* 정규반 · 자격2반 */
    box(3, 10, 10, 11);              /* 전월 · 신규/기존 · 목표 */
    box(3, 13, 13, totalCol);        /* 수강료 · 월별 */

    /* 표 외곽만 조금 진한 회색으로 (안쪽은 연회색) */
    function frame(r1, c1, r2, c2) {
      for (let rr = r1; rr <= r2; rr++) {
        for (let cc = c1; cc <= c2; cc++) {
          const addr = XLSX.utils.encode_cell({ r: rr - 1, c: cc - 1 });
          if (!ws[addr]) ws[addr] = { t: 's', v: '' };
          const cellStyle = ws[addr].s || (ws[addr].s = st({}));
          cellStyle.border = {
            top: edge(rr === r1 ? C.lineStrong : C.line),
            bottom: edge(rr === r2 ? C.lineStrong : C.line),
            left: edge(cc === c1 ? C.lineStrong : C.line),
            right: edge(cc === c2 ? C.lineStrong : C.line)
          };
        }
      }
    }
    frame(3, 1, totalRow + 1, 5);
    frame(3, 7, 10, 8);
    frame(12, 7, 13, 8);
    frame(3, 10, 10, 11);
    frame(3, 13, 13, totalCol);

    /* 합계 줄 위는 살짝 진하게 */
    for (let cc = 1; cc <= 5; cc++) {
      const addr = XLSX.utils.encode_cell({ r: totalRow - 1, c: cc - 1 });
      if (ws[addr] && ws[addr].s) ws[addr].s.border.top = edge(C.lineStrong);
    }

    /* --- 등록생 표 --- */
    const headerRow = Math.max(17, totalRow + 3);
    HEAD.forEach((h, i) => cell(headerRow, 1 + i, h,
      st({ bold: true, sz: 10, bg: C.slate, color: C.white, borderColor: C.slateMid }), 's'));

    rows.forEach((row, i) => {
      const rr = headerRow + 1 + i;
      const zebra = i % 2 === 1;
      const bg = zebra ? C.zebra : C.white;
      const certs = certCells(row.certs);
      const values = [
        i + 1, row.className || '', row.kind || '신규', row.grade || '', row.ban || '', row.no || '',
        row.name || '', row.phone || '', row.memo || '', row.place || '',
        row.sib || '', row.dbl || '', row.rereg || '', row.adv || '',
        certs.power, certs.hangul, certs.excel, certs.multi, certs.search, certs.coding, certs.mobile,
        row.note || ''
      ];
      values.forEach((v, j) => {
        const c = j + 1;
        const isName = c === 7;
        const wide = c === 2 || isName || c === 9 || c === 10 || c === 14 || c === 22;
        const style = st({
          sz: 10,
          bold: isName,
          bg,
          color: isName ? C.textDeep : (c >= 15 && c <= 21 ? C.slateMid : C.text),
          align: wide ? LEFT : MID
        });
        /* 순번 · 학년 · 반 · 번호는 숫자로 (걸러보기 · 정렬이 되도록) */
        const numeric = (c === 1 || c === 4 || c === 5 || c === 6) && /^\d+$/.test(String(v == null ? '' : v));
        cell(rr, c, numeric ? Number(v) : (v == null ? '' : v), style, numeric ? 'n' : 's');
      });
    });

    const lastRow = Math.max(headerRow + rows.length, headerRow + 1);
    if (rows.length) frame(headerRow, 1, lastRow, 22);

    ws['!ref'] = XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: lastRow - 1, c: 21 } });
    ws['!merges'] = merges;
    ws['!cols'] = [
      { wch: 12 }, { wch: 10 }, { wch: 11 }, { wch: 10 }, { wch: 8 },   /* A~E */
      { wch: 7 },                                                     /* F 번호 */
      { wch: 9 }, { wch: 12 },                                        /* G 이름 · H 핸드폰 */
      { wch: 7 },                                                     /* I 비고 */
      { wch: 12 }, { wch: 13 },                                       /* J 하교 후 · K 형제여부 */
      { wch: 9 },                                                     /* L 이중수강 */
      { wch: 11 }, { wch: 12 }, { wch: 9 }, { wch: 9 }, { wch: 9 },   /* M~Q */
      { wch: 9 }, { wch: 9 }, { wch: 10 }, { wch: 9 }, { wch: 16 }    /* R~V */
    ];

    /* 행 높이 — 제목 38 · 수강기간 22 · 요약표 21 · 명부 헤더 30 · 데이터 22 */
    ws['!rows'] = [];
    ws['!rows'][0] = { hpt: 38 };
    ws['!rows'][1] = { hpt: 22 };
    for (let rr = 3; rr <= 13; rr++) ws['!rows'][rr - 1] = { hpt: 21 };
    ws['!rows'][3] = { hpt: 28 };                       /* 신규/기존 두 줄 */
    ws['!rows'][headerRow - 1] = { hpt: 30 };
    for (let i = 0; i < Math.max(1, rows.length); i++) {
      ws['!rows'][headerRow + i] = { hpt: 22 };
    }
    ws['!autofilter'] = {
      ref: XLSX.utils.encode_range({ s: { r: headerRow - 1, c: 0 }, e: { r: lastRow - 1, c: 21 } })
    };

    return { ws, summary: s, headerRow, firstDataRow: headerRow + 1 };
  }

  return { build, summarize, certCells, HEAD, CERT_COLS };
})();
