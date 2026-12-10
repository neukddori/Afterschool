/* ============================================================
   엑셀(.xlsx) 업로드 · 다운로드 — SheetJS 로컬 번들
   ============================================================ */

const Excel = (function () {
  const HEADER_MAP = {
    name: ['이름', '성명', '학생명', '학생이름', 'name'],
    class: ['과정', '반명', '클래스', '과정명', 'class'],
    phone: ['전화번호', '전화', '연락처', '휴대폰', '핸드폰', 'phone', 'tel', 'mobile'],
    memo: ['메모', '비고', '참고', 'note', 'memo'],
    reg_date: ['등록일', '등록일자', '등록', 'date'],
    status: ['상태', '수강상태', '수강 상태'],
    cancel_date: ['취소일', '취소일자'],
    grade_class: ['학년반', '학년·반', '학년 반', '학년/반', '학급'],
    grade_num: ['학년', '학년수'],
    ban: ['반', '반 번호', '학급번호'],
    number: ['번호', '학번', '반번호', '출석번호'],
    place: ['하교후이동장소', '하교후', '이동장소', '하교장소', '하교'],
    kind: ['구분', '수강구분', '신규재수강', '재수강', '기존/신규', '기존신규'],
    sibling: ['형제여부', '형제'],
    double: ['이중수강', '이중'],
    rereg: ['재등록'],
    advance: ['심화신청여부', '심화신청', '심화'],
    note: ['특이사항', '특이'],
    subject: ['종목', '자격증', '자격증명'],
    grade: ['급수', '등급'],
    acquired: ['취득일', '취득일자', '예정일']
  };

  function norm(s) { return String(s == null ? '' : s).replace(/\s+/g, '').toLowerCase(); }

  /* 파일 이름 · 시트 제목에 쓰는 학교 이름 (상단 바에서 바꿀 수 있는 값과 같음) */
  function schoolTag() {
    const raw = (typeof School !== 'undefined' && School.current && School.current())
      || (window.APP_CONFIG && APP_CONFIG.school) || '';
    return String(raw).replace(/[\\/:*?"<>|]/g, ' ').replace(/\s+/g, ' ').trim();
  }

  function findCol(headerRow, keys) {
    const normed = headerRow.map(norm);
    for (const k of keys) {
      const i = normed.findIndex(h => h === norm(k));
      if (i >= 0) return i;
    }
    for (const k of keys) {
      const i = normed.findIndex(h => h.includes(norm(k)));
      if (i >= 0) return i;
    }
    return -1;
  }

  function toISO(v) {
    if (v == null || v === '') return '';
    if (v instanceof Date) return D.iso(v);
    if (typeof v === 'number' && window.XLSX && XLSX.SSF) {
      const p = XLSX.SSF.parse_date_code(v);
      if (p) return `${p.y}-${String(p.m).padStart(2, '0')}-${String(p.d).padStart(2, '0')}`;
    }
    const s = String(v).trim();
    const m = /^(\d{4})[.\-/년\s]*(\d{1,2})[.\-/월\s]*(\d{1,2})/.exec(s);
    if (m) return `${m[1]}-${String(m[2]).padStart(2, '0')}-${String(m[3]).padStart(2, '0')}`;
    return '';
  }

  function sheetToRows(ws) {
    return XLSX.utils.sheet_to_json(ws, { header: 1, defval: '', raw: false, blankrows: false });
  }

  /* ---------- 업로드 ---------- */
  function pick() {
    const input = document.getElementById('xlsxInput');
    input.value = '';
    input.click();
  }

  function bind() {
    const input = document.getElementById('xlsxInput');
    input.addEventListener('change', async e => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      try {
        await importFile(file);
      } catch (err) {
        console.warn(err);
        UI.toast('엑셀 파일을 읽지 못했습니다. 형식을 확인해 주세요.', 'err');
      }
      input.value = '';
    });
  }

  async function importFile(file) {
    if (!window.XLSX) { UI.toast('엑셀 기능을 불러오지 못했습니다.', 'err'); return; }
    const buf = await file.arrayBuffer();
    const wb = XLSX.read(buf, { type: 'array', cellDates: true });
    return importWorkbook(wb);
  }

  /* 이미 읽은 워크북을 앱 자료로 바로 반영 (업로드 창 · 시험에서 같이 쓴다) */
  function importWorkbook(wb) {
    if (!wb || !wb.SheetNames || !wb.SheetNames.length) { UI.toast('엑셀 파일을 읽지 못했습니다.', 'err'); return null; }

    const sheetNames = wb.SheetNames.slice();
    const studentsSheetName = sheetNames.find(n => /등록명부|명부|등록생|명단|학생|roster|student/i.test(n)) || sheetNames[0];
    const certSheetName = sheetNames.find(n => /자격증|cert/i.test(n));

    const rows = sheetToRows(wb.Sheets[studentsSheetName]);
    if (!rows.length) { UI.toast('시트에 자료가 없습니다.', 'warn'); return; }

    let headerIdx = rows.findIndex(r => {
      const has = k => r.some(c => String(c).replace(/\s/g, '') === k);
      return has('이름') && (has('번호') || has('순번') || has('과정명') || has('과정'));
    });
    if (headerIdx < 0) headerIdx = rows.findIndex(r => r.some(c => /이름|성명|학생|name/i.test(String(c))));
    if (headerIdx < 0) headerIdx = 0;
    const header = rows[headerIdx];

    const col = {
      name: findCol(header, HEADER_MAP.name),
      class: findCol(header, HEADER_MAP.class),
      phone: findCol(header, HEADER_MAP.phone),
      memo: findCol(header, HEADER_MAP.memo),
      reg: findCol(header, HEADER_MAP.reg_date),
      status: findCol(header, HEADER_MAP.status),
      cancel: findCol(header, HEADER_MAP.cancel_date),
      gradeClass: findCol(header, HEADER_MAP.grade_class),
      grade: findCol(header, HEADER_MAP.grade_num),
      ban: findCol(header, HEADER_MAP.ban),
      number: findCol(header, HEADER_MAP.number),
      place: findCol(header, HEADER_MAP.place),
      kind: findCol(header, HEADER_MAP.kind),
      sibling: findCol(header, HEADER_MAP.sibling),
      double: findCol(header, HEADER_MAP.double),
      rereg: findCol(header, HEADER_MAP.rereg),
      advance: findCol(header, HEADER_MAP.advance),
      note: findCol(header, HEADER_MAP.note)
    };
    /* 등록명부의 자격증 7칸 (파워·한글·엑셀·멀티·정보검색·코딩·모바일앱) */
    const certCols = (typeof RegisterSheet !== 'undefined' ? RegisterSheet.CERT_COLS : []).map(meta => ({
      meta,
      idx: findCol(header, [meta.head, meta.subject])
    })).filter(x => x.idx >= 0);
    if (col.name < 0) { UI.toast('"이름" 열을 찾지 못했습니다. 첫 줄에 이름 · 과정 · 전화번호를 넣어 주세요.', 'warn'); return; }

    const cellText = (r, ci) => (ci >= 0 && r ? String(r[ci] == null ? '' : r[ci]).trim() : '');
    /* 열 머리글이 예전 '학년반' 한 칸인지 '반' 칸인지 값을 보고 판단한다 */
    function columnIsNumber(ci) {
      if (ci < 0) return false;
      let seen = 0, ok = 0;
      for (let i = headerIdx + 1; i < rows.length && seen < 12; i++) {
        const v = cellText(rows[i], ci);
        if (!v) continue;
        seen++;
        if (/^\d{1,2}\s*반?$/.test(v)) ok++;
      }
      return seen > 0 && ok / seen >= 0.7;
    }

    /* '반' 열이 숫자가 아니라 과정 이름('월수 A반')이면 과정 열로 돌린다 */
    let classCol = col.class;
    let banCol = col.ban;
    if (banCol >= 0 && !columnIsNumber(banCol)) {
      if (classCol < 0) classCol = banCol;
      banCol = -1;
    }

    const classes = Store.classes();
    const clsNames = classes.map(c => c.name);
    const pickClass = raw => {
      const v = String(raw || '').trim();
      if (!v) return '';
      if (clsNames.includes(v)) return v;
      const hit = classes.find(c => c.name.includes(v) || v.includes(c.name) || (c.short && v.includes(c.short)) || (c.days && v.replace(/\s/g, '').includes(c.days.replace(/·/g, ''))));
      return hit ? hit.name : '';
    };

    /* 같은 분기 · 같은 과정(반) 안에서만 중복 — 같은 학생이 다른 과정(예: 월수 A반 · 화목 B반)으로 두 줄 있으면 둘 다 등록된다 */
    const existing = Store.students();
    const seen = new Set(existing.map(s => s.name + '|' + digits(s.phone) + '|' + (s.class_name || '')));
    const seenNameCls = new Set(existing.map(s => s.name + '|' + (s.class_name || '')));
    const added = [];
    let dup = 0, skipped = 0, unmatched = 0, createdClasses = 0;
    let certCount = 0;
    const defaultClass = clsNames[0] || '';

    /* 파일에 있는 과정명이 앱에 없으면 그 이름으로 과정을 만들어 준다 (한 이름에 한 번만) */
    function ensureClass(raw) {
      const v = String(raw || '').trim().slice(0, 20);
      if (!v) return { name: defaultClass, made: false };
      const hit = pickClass(v);
      if (hit) return { name: hit, made: false };
      const row = Store.addClass({ name: v });
      Store.setClassMeta(row.name, { seats: (APP_CONFIG.termDefaults || {}).seats || 36, kind: /자격/.test(v) ? 'qual' : 'reg', budget: 0 });
      classes.push(row);
      clsNames.push(row.name);
      createdClasses++;
      return { name: row.name, made: true };
    }

    for (let i = headerIdx + 1; i < rows.length; i++) {
      const r = rows[i];
      if (!r || !r.some(c => String(c).trim())) continue;
      const name = col.name >= 0 ? String(r[col.name] || '').trim() : '';
      if (!name) { skipped++; continue; }
      const phone = col.phone >= 0 ? String(r[col.phone] || '').trim() : '';
      const rawCls = classCol >= 0 ? r[classCol] : '';
      const picked = ensureClass(rawCls);
      let className = picked.name;
      if (!className) { className = defaultClass; unmatched++; }
      const key = name + '|' + digits(phone) + '|' + className;
      const key2 = name + '|' + className;
      if (seen.has(key) || (!digits(phone) && seenNameCls.has(key2))) { dup++; continue; }

      /* 학년 · 반 — 새 열(학년·반)을 먼저 읽고, 없으면 예전 '학년반' 한 칸을 나눈다 */
      let grade = cellText(r, col.grade);
      let ban = cellText(r, banCol).replace(/반$/, '').trim();
      if (!grade && col.gradeClass >= 0) grade = cellText(r, col.gradeClass);
      /* '3학년 2반' · '3-2'처럼 한 칸에 붙어 있으면 나눈다 */
      const gb = Store.splitGradeBan(grade);
      grade = gb.grade;
      if (!ban && gb.ban) ban = gb.ban;

      const statusRaw = col.status >= 0 ? String(r[col.status] || '') : '';
      const status = /취소|cancel/i.test(statusRaw) ? 'cancel' : 'active';
      const cancelDate = col.cancel >= 0 ? toISO(r[col.cancel]) : '';
      const kindRaw = col.kind >= 0 ? String(r[col.kind] || '') : '';
      const kind = /재수강|재등|retake|기존/i.test(kindRaw) ? 'retake' : 'new';
      const row = Store.addStudent({
        name,
        phone,
        class_name: className,
        memo: Store.studentMemo({
          grade,
          ban,
          no: cellText(r, col.number),
          place: cellText(r, col.place),
          kind,
          memo: cellText(r, col.memo),
          sib: cellText(r, col.sibling),
          dbl: cellText(r, col.double),
          rereg: cellText(r, col.rereg),
          adv: cellText(r, col.advance),
          note: cellText(r, col.note)
        }),
        reg_date: col.reg >= 0 ? (toISO(r[col.reg]) || D.todayISO()) : D.todayISO(),
        status,
        cancel_date: status === 'cancel' ? (cancelDate || D.todayISO()) : null
      });
      /* 같은 줄의 자격증 7칸 → 자격증 기록 */
      certCols.forEach(({ meta, idx }) => {
        const raw = cellText(r, idx);
        if (!raw) return;
        const st2 = /예정|plan/i.test(raw) ? 'plan' : /취소|cancel/i.test(raw) ? 'cancel' : 'done';
        const gradeText = /^(o|y|v|○|●|합격|취득|예|yes)$/i.test(raw) ? '합격' : raw;
        Store.addCert({ student_id: row.id, subject: meta.subject, grade: gradeText, acquired_on: null, status: st2 });
        certCount++;
      });
      seen.add(key);
      seenNameCls.add(key2);
      added.push({ id: row.id, name, className, phone, status });
    }

    /* 자격증 시트 — 등록명부의 자격증 7칸에서 이미 읽었으면 건너뛴다 (중복 방지) */
    if (certSheetName && !certCount) {
      const cRows = sheetToRows(wb.Sheets[certSheetName]);
      let hi = cRows.findIndex(r => r.some(c => /이름|성명|종목|자격증/i.test(String(c))));
      if (hi < 0) hi = 0;
      const ch = cRows[hi];
      const cName = findCol(ch, HEADER_MAP.name);
      const cCls = findCol(ch, HEADER_MAP.class);
      const cSub = findCol(ch, HEADER_MAP.subject);
      const cGrade = findCol(ch, HEADER_MAP.grade);
      const cDate = findCol(ch, HEADER_MAP.acquired);
      const cStatus = findCol(ch, HEADER_MAP.status);

      if (cName >= 0 && cSub >= 0) {
        for (let i = hi + 1; i < cRows.length; i++) {
          const r = cRows[i];
          if (!r || !r.some(c => String(c).trim())) continue;
          const name = String(r[cName] || '').trim();
          const subject = String(r[cSub] || '').trim();
          if (!name || !subject) continue;
          const clsName = cCls >= 0 ? pickClass(r[cCls]) : '';
          const target = Store.students().find(s =>
            s.name === name && (!clsName || s.class_name === clsName));
          if (!target) continue;
          const stRaw = cStatus >= 0 ? String(r[cStatus] || '') : '';
          const status = /예정|plan/i.test(stRaw) ? 'plan' : /취소|cancel/i.test(stRaw) ? 'cancel' : 'done';
          Store.addCert({
            student_id: target.id,
            subject,
            grade: cGrade >= 0 ? String(r[cGrade] || '').trim() : '',
            acquired_on: cDate >= 0 ? toISO(r[cDate]) : null,
            status
          });
          certCount++;
        }
      }
    }

    const parts = [`${added.length}명 추가`];
    if (dup) parts.push(`${dup}명 중복 제외`);
    if (skipped) parts.push(`${skipped}행 이름 없음`);
    if (createdClasses) parts.push(`과정 ${createdClasses}개 새로 만듦`);
    if (unmatched) parts.push(`${unmatched}명 과정 미지정`);
    if (certCount) parts.push(`자격증 ${certCount}건`);
    UI.toast(`엑셀 업로드 완료 · ${parts.join(' · ')}`, added.length || certCount ? 'ok' : 'warn');
    if (createdClasses) UI.toast('파일에 있던 과정 이름으로 과정을 만들었습니다. 요일 · 시간을 확인해 주세요.', 'warn');
    if (unmatched) UI.toast('과정 이름이 맞지 않는 학생은 첫 과정으로 넣었습니다. 명단에서 바꿔 주세요.', 'warn');
    return { added: added.length, dup, skipped, unmatched, created: createdClasses, certs: certCount };
  }

  /* ---------- 다운로드 ---------- */
  function download() {
    if (!window.XLSX) { UI.toast('엑셀 기능을 불러오지 못했습니다.', 'err'); return; }
    const built = buildBook();
    XLSX.writeFile(built.wb, built.name);
    UI.toast(`${built.name} 내려받기 시작`, 'ok');
    return built;
  }

  /* 엑셀 파일 한 벌 만들기 (다운로드 버튼 · 시험에서 같이 쓴다) */
  function buildBook() {
    const term = Store.currentTerm();
    const classes = Store.classes();
    const students = Store.students();
    const certs = Store.allCerts();
    const lessons = Store.lessons();
    const clsOrder = classes.map(c => c.name);
    const order = s => {
      const i = clsOrder.indexOf(s.class_name);
      return (i < 0 ? 99 : i) + '|' + s.name;
    };

    /* 1) 등록명부 — 성희 님 엑셀 양식(IMG_5457) 그대로 */
    const activeStudents = students.filter(s => (s.status || 'active') !== 'cancel');
    /* 같은 학생이 다른 과정에도 등록되어 있으면(자동 이중수강) 엘 '이중수강' 감을 비워 두지 않는다 */
    const dblMap = Store.doubleMap(term);
    const sorted = activeStudents.slice().sort((a, b) => order(a).localeCompare(order(b), 'ko'));
    const rowsForSheet = sorted.map(s => {
      const info = Store.studentInfo(s);
      const mine = certs.filter(c => c.student_id === s.id);
      const autoDouble = !!(dblMap[s.id] && dblMap[s.id].auto);
      return {
        className: s.class_name,
        kind: info.kind === 'retake' ? '재등' : '신규',
        grade: info.grade, ban: info.ban, no: info.no,
        name: s.name,
        phone: prettyPhone(s.phone) || s.phone || '',
        memo: info.memo || '',
        place: info.place || '',
        sib: info.sib || '', dbl: info.dbl || (autoDouble ? '예' : ''), rereg: info.rereg || '',
        adv: info.adv || '', note: info.note || '',
        certs: mine
      };
    });
    const classRows = classes.map(c => {
      const m = Store.classMeta(c.name, term);
      return {
        name: c.name,
        seats: m.seats,
        kind: m.kind,
        budget: m.budget,
        count: activeStudents.filter(x => x.class_name === c.name).length
      };
    });
    const termInfo = Store.termByKey(term) || {};
    const months = Store.billMonthsOf(termInfo).slice(0, 6);
    const builtReg = RegisterSheet.build({
      school: schoolTag(),
      start: termInfo.start, end: termInfo.end,
      fee: termInfo.fee, halfFee: termInfo.halfFee,
      schoolTotal: termInfo.schoolTotal, grades: termInfo.grades,
      prevTotal: termInfo.prevTotal, target: termInfo.target,
      months, monthly: termInfo.monthly || {},
      classes: classRows, rows: rowsForSheet
    });
    const ws1 = builtReg.ws;

    /* 2) 자격증 내역 */
    const chead = ['과정', '이름', '종목', '급수 · 등급', '취득일 · 예정일', '상태'];
    const cmap = {};
    students.forEach(s => { cmap[s.id] = s; });
    const cbody = certs.slice()
      .map(c => ({ c, s: cmap[c.student_id] }))
      .filter(x => x.s)
      .sort((a, b) => order(a.s).localeCompare(order(b.s), 'ko') || (a.c.subject || '').localeCompare(b.c.subject || '', 'ko'))
      .map(x => [
        x.s.class_name, x.s.name, x.c.subject, x.c.grade || '',
        x.c.acquired_on || '',
        x.c.status === 'plan' ? '응시예정' : x.c.status === 'cancel' ? '취소' : '취득완료'
      ]);
    const ws2 = XLSX.utils.aoa_to_sheet([chead, ...cbody]);
    ws2['!cols'] = [{ wch: 12 }, { wch: 11 }, { wch: 18 }, { wch: 12 }, { wch: 15 }, { wch: 10 }];

    /* 3) 수업 일정 */
    const lhead = ['과정', '차시', '날짜', '요일', '구분', '수업 내용', '시작', '종료'];
    const lbody = lessons.slice()
      .sort((a, b) => (clsOrder.indexOf(a.class_name) - clsOrder.indexOf(b.class_name)) || (a.date || '').localeCompare(b.date || ''))
      .map(l => {
        const c = classes.find(x => x.name === l.class_name);
        const t = c && l.date ? Store.classTimeFor(c, l.date) : { s: '', e: '' };
        return [
          l.class_name,
          l.kind === 'reg' ? (l.no != null ? l.no : '') : l.kind === 'makeup' ? '보강' : '휴강',
          l.date || '', l.date ? D.dowName(l.date) : '',
          l.kind === 'makeup' ? '보강' : l.kind === 'off' ? '휴강' : '정규수업',
          l.content || '', l.start_time || t.s || '', l.end_time || t.e || ''
        ];
      });
    const ws3 = XLSX.utils.aoa_to_sheet([lhead, ...lbody]);
    ws3['!cols'] = [{ wch: 12 }, { wch: 7 }, { wch: 12 }, { wch: 6 }, { wch: 10 }, { wch: 34 }, { wch: 8 }, { wch: 8 }];

    /* 4) 월별 현황 */
    const mhead = ['월', '수강생 수', '신규 등록', '취소생 수'];
    const now = new Date();
    const mbody = [];
    for (let i = 5; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      const end = D.iso(new Date(d.getFullYear(), d.getMonth() + 1, 0));
      const active = students.filter(s => s.reg_date && s.reg_date <= end &&
        !(s.status === 'cancel' && s.cancel_date && s.cancel_date <= end)).length;
      const joined = students.filter(s => (s.reg_date || '').slice(0, 7) === key).length;
      const canceled = students.filter(s => s.status === 'cancel' && (s.cancel_date || '').slice(0, 7) === key).length;
      mbody.push([`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`, active, joined, canceled]);
    }
    const ws4 = XLSX.utils.aoa_to_sheet([mhead, ...mbody]);
    ws4['!cols'] = [{ wch: 10 }, { wch: 11 }, { wch: 10 }, { wch: 11 }];

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws1, '방과후_등록명부');
    XLSX.utils.book_append_sheet(wb, ws2, '자격증 내역');
    XLSX.utils.book_append_sheet(wb, ws3, '수업 일정');
    XLSX.utils.book_append_sheet(wb, ws4, '월별 현황');

    const name = `방과후_${schoolTag()}_${Store.termShort(term)}_등록명부_${D.todayISO()}.xlsx`;
    return { wb, name, layout: builtReg };
  }

  /* ---------- 차시표 다운로드 (지금 반 + 전체 반) ---------- */
  function numText(n) {
    const v = Math.round(Number(n) * 10) / 10;
    return Number.isInteger(v) ? String(v) : String(v);
  }

  function segOfDate(segs, date) {
    const list = segs || [];
    if (!list.length || !date) return null;
    const hit = list.find(g => date >= g.from && date <= g.to);
    if (hit) return hit;
    return date < list[0].from ? list[0] : list[list.length - 1];
  }

  /* 차시표 한 벌 (다운로드 버튼 · 시험에서 같이 쓴다) — 4주 구간 요약 포함 */
  function sessionsBook(snap) {
    snap = snap || SessionCalc.snapshot();
    if (!snap || !snap.current) return null;

    const cur = snap.current;
    const spanText = snap.start && snap.end ? `${snap.start} ~ ${snap.end}` : '—';
    const offText = (snap.offs || []).length
      ? snap.offs.map(o => `${D.md2(o.date)}${o.label ? ' ' + o.label : ''}`).join(', ')
      : '없음';
    const segs = cur.segments || [];

    /* 1) 지금 반 차시표 (세로) — 위에 4주 구간 요약 */
    const r1 = [
      [`${schoolTag()} · ${cur.name} 차시표`],
      [],
      ['교육기간(분기 공통)', spanText],
      ['수업 요일', cur.days, '수업 시간', cur.time],
      ['1일 차시', `${cur.perDay}차시`],
      ['목표', `${cur.goal}차시`, '합계', `${cur.stat.total}차시`, '정규', `${cur.stat.reg}차시`, '보강', `${cur.stat.mk}차시`],
      ['휴강일', offText],
      ['4주 기준', segs.length ? `시작일부터 4주(28일)씩 · 4주 ${numText(cur.segPer)}차시 (목표 ${cur.goal} ÷ ${segs.length}구간)` : '—']
    ];
    if (segs.length) {
      r1.push([]);
      r1.push(['4주 구간', '기간', '차시', '정규', '보강', '4주 기준', '판정']);
      segs.forEach(g => r1.push([
        g.label,
        `${D.md2(g.from)}~${D.md2(g.to)}`,
        g.n, g.reg, g.mk,
        `${numText(cur.segPer)}차시`,
        g.ok ? '충족' : `${numText(g.gap)}차시 부족`
      ]));
    }
    r1.push([]);
    const headRow = r1.length;
    r1.push(['차시', '날짜', '요일', '수업 시간', '구분', '월', '4주 구간']);
    cur.sessions.forEach((x, i) => {
      const t = (cur.times && cur.times[i]) || { s: '', e: '' };
      const g = segOfDate(segs, x.date);
      r1.push([`${x.no}차시`, x.date, D.dowName(x.date), `${t.s}–${t.e}`, x.makeup ? '보강' : '정규',
        `${Number(x.date.slice(5, 7))}월`, g ? g.label : '']);
    });
    const ws1 = XLSX.utils.aoa_to_sheet(r1);
    ws1['!cols'] = [{ wch: 20 }, { wch: 24 }, { wch: 8 }, { wch: 15 }, { wch: 8 }, { wch: 8 }, { wch: 10 }, { wch: 10 }];
    ws1['!autofilter'] = { ref: XLSX.utils.encode_range({ s: { r: headRow, c: 0 }, e: { r: r1.length - 1, c: 6 } }) };

    /* 2) 전체 반 차시표 (가로) — 목표 아래에 4주 구간별 차시 수 */
    const clsList = snap.classes || [];
    const max = clsList.reduce((n, c) => Math.max(n, c.sessions.length), 0);
    const r2 = [
      [`${schoolTag()} · ${snap.termLabel} 차시표 · 전체 ${clsList.length}개 반`],
      [`교육기간 ${spanText} · 4주(28일) 기준`],
      []
    ];
    r2.push(['차시'].concat(clsList.map(c => c.name)));
    r2.push(['수업 요일'].concat(clsList.map(c => c.days)));
    r2.push(['수업 시간'].concat(clsList.map(c => c.time || '')));
    r2.push(['1일 차시'].concat(clsList.map(c => `${c.perDay}차시`)));
    r2.push(['목표'].concat(clsList.map(c => `${c.goal}차시 (${c.stat.total})`)));
    r2.push(['4주 기준'].concat(clsList.map(c => `${numText(c.segPer)}차시`)));
    const segMax = clsList.reduce((n, c) => Math.max(n, (c.segments || []).length), 0);
    for (let i = 0; i < segMax; i++) {
      const first = clsList.find(c => (c.segments || [])[i]);
      const lab = first ? first.segments[i].label : `${i * 4 + 1}~${i * 4 + 4}주`;
      r2.push([`${lab} 차시`].concat(clsList.map(c => {
        const g = (c.segments || [])[i];
        if (!g) return '';
        return `${g.n}차시${g.ok ? '' : ` (${numText(g.gap)} 부족)`}`;
      })));
    }
    for (let i = 1; i <= max; i++) {
      r2.push([`${i}차시`].concat(clsList.map(c => {
        const x = c.sessions[i - 1];
        return x ? `${D.md2(x.date)} (${D.dowName(x.date)})${x.makeup ? ' 보강' : ''}` : '';
      })));
    }
    const ws2 = XLSX.utils.aoa_to_sheet(r2);
    ws2['!cols'] = [{ wch: 11 }].concat(clsList.map(() => ({ wch: 17 })));
    ws2['!merges'] = [{ s: { r: 0, c: 0 }, e: { r: 0, c: Math.max(1, clsList.length) } }];

    /* 3) 4주 구간 요약 — 시작일 기준 28일씩 · 4주 8차시 판정 */
    const r3 = [['과정', '4주 구간', '기간', '차시', '정규', '보강', '4주 기준', '판정']];
    clsList.forEach(c => {
      (c.segments || []).forEach(g => r3.push([
        c.name, g.label, `${D.md2(g.from)}~${D.md2(g.to)}`,
        g.n, g.reg, g.mk, `${numText(c.segPer)}차시`,
        g.ok ? '충족' : `${numText(g.gap)}차시 부족`
      ]));
    });
    const ws3 = XLSX.utils.aoa_to_sheet(r3);
    ws3['!cols'] = [{ wch: 14 }, { wch: 10 }, { wch: 15 }, { wch: 7 }, { wch: 7 }, { wch: 7 }, { wch: 10 }, { wch: 13 }];

    /* 4) 월별 요약 */
    const r4 = [['과정', '월', '차시', '정규', '보강']];
    clsList.forEach(c => {
      const ms = [];
      c.sessions.forEach(x => {
        const key = `${Number(x.date.slice(5, 7))}월`;
        let m = ms.find(z => z.k === key);
        if (!m) { m = { k: key, n: 0, reg: 0, mk: 0 }; ms.push(m); }
        m.n++; if (x.makeup) m.mk++; else m.reg++;
      });
      ms.forEach(m => r4.push([c.name, m.k, m.n, m.reg, m.mk]));
    });
    const ws4 = XLSX.utils.aoa_to_sheet(r4);
    ws4['!cols'] = [{ wch: 14 }, { wch: 8 }, { wch: 8 }, { wch: 8 }, { wch: 8 }];

    /* 5) 계산 조건 */
    const r5 = [
      ['구분', '값'],
      ['교육기간 (분기 공통)', spanText],
      ['휴강일 (분기 공통)', offText],
      ['4주 구간 기준', '수업 시작일부터 28일씩 · 마지막 1주 미만은 앞 구간에 합침 · 4주 목표 = 목표 차시 ÷ 구간 수'],
      [],
      ['과정', '수업 요일', '수업 시간', '1일 차시', '목표 차시', '보강일', '합계', '상태']
    ];
    clsList.forEach(c => {
      r5.push([
        c.name, c.days, c.time || '', `${c.perDay}차시`, `${c.goal}차시`,
        c.makeups.length ? c.makeups.map(m => D.md2(m)).join(', ') : '없음',
        `${c.stat.total}차시`,
        c.stat.diff === 0 ? '목표 충족' : c.stat.diff < 0 ? `${-c.stat.diff}차시 부족` : `${c.stat.diff}차시 초과`
      ]);
    });
    const ws5 = XLSX.utils.aoa_to_sheet(r5);
    ws5['!cols'] = [{ wch: 16 }, { wch: 12 }, { wch: 24 }, { wch: 10 }, { wch: 10 }, { wch: 26 }, { wch: 10 }, { wch: 12 }];

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws1, '차시표');
    XLSX.utils.book_append_sheet(wb, ws2, '전체 반 차시표');
    XLSX.utils.book_append_sheet(wb, ws3, '4주 구간 요약');
    XLSX.utils.book_append_sheet(wb, ws4, '월별 요약');
    XLSX.utils.book_append_sheet(wb, ws5, '계산 조건');

    const name = `방과후_${schoolTag()}_${Store.termShort(snap.term)}_차시표_${snap.today}.xlsx`;
    return { wb, name, snap };
  }

  function downloadSessions() {
    if (!window.XLSX) { UI.toast('엑셀 기능을 불러오지 못했습니다.', 'err'); return; }
    if (typeof SessionCalc === 'undefined') { UI.toast('차시 계산기를 먼저 열어 주세요.', 'warn'); return; }

    const snap = SessionCalc.snapshot();
    if (!snap || !snap.current) {
      UI.toast('차시표가 아직 없습니다. 기간·요일을 넣고 [차시 자동 계산하기]를 눌러 주세요.', 'warn');
      return;
    }

    const built = sessionsBook(snap);
    XLSX.writeFile(built.wb, built.name);
    UI.toast(`${built.name} 내려받기 시작`, 'ok');
    return built;
  }

  return { pick, bind, download, buildBook, importFile, importWorkbook, downloadSessions, sessionsBook };
})();
