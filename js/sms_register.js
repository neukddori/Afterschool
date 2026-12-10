/* ============================================================
   문자 붙여넣기 자동 수강생 등록 (v1.5)
   ------------------------------------------------------------
   학부모가 보낸 신청 문자를 그대로 붙여넣으면
   이름 · 학년/반/번호 · 전화번호 · 과정(반) · 하교 후 이동장소 ·
   신규/재수강을 찾아 표로 보여 주고, 확인한 뒤 한 번에 등록한다.
   · 한 명이어도, 여러 명(줄바꿈 · 번호 목록)이어도 된다.
   · 파싱 결과는 반드시 미리보기에서 고칠 수 있다 (자동 인식은 도움일 뿐).
   ============================================================ */

const SmsParse = (function () {
  const PHONE_SRC = '01[016789]\\s*[-.)]?\\s*\\d{3,4}\\s*[-.]?\\s*\\d{4}';
  const PHONE_RE = new RegExp(PHONE_SRC, 'g');

  /* 이름으로 볼 수 없는 낱말 (인사말 · 안내 문구 · 반 이름 조각 등) */
  const STOP = new Set([
    '안녕', '안녕하세요', '안녕하십니까', '선생님', '선생', '샘', '수고',
    '컴퓨터', '컴교실', '컴퓨터실', '방과후', '방과후교실', '돌봄', '돌봄교실',
    '늘봄', '늘봄교실', '학원', '귀가', '태권도', '형제', '자매', '도서관',
    '신청', '신청합니다', '등록', '수강', '수강생', '수업', '시간', '요일',
    '학년', '반', '번', '명', '아이', '아동', '학생', '어린이', '자녀',
    '학부모', '보호자', '어머니', '아버지', '엄마', '아빠', '부모', '부모님',
    '연락', '연락처', '전화', '번호', '문자', '답장', '회신', '확인', '부탁',
    '부탁드립니다', '감사', '감사합니다', '드립니다', '드림', '올림', '합니다',
    '가능', '혹시', '이번', '다음', '학기', '분기', '교육', '교실', '특강',
    '여름', '겨울', '방학', '신규', '재수강', '재등록', '입금', '결제', '카드',
    '현금', '계좌', '이체', '취소', '변경', '문의', '안내', '좋은', '하루',
    '되세요', '주세요', '싶어요', '싶습니다', '같습니다', '같아요', '입니다',
    '대명', '대명초', '학교', '초등', '초등학교', '대구', '남구', '명덕',
    '그리고', '그런데', '저희', '우리', '아들', '딸', '집', '네', '예', '넵',
    '월수', '화목', '수금', '금요', '월수금', '화목금',
    '안녕하세', '하교', '보내', '알고', '싶어', '전화드', '문자드', '연락드',
    '신청서', '명단', '인원', '정원', '접수', '혹시나', '아무', '조심', '부디',
    '담임', '담임선생', '교사', '강사', '주임'
  ]);

  /* 이름 뒤에 붙는 조사 · 호칭 (떼어 낸다) */
  const TAILS = [
    '입니다', '입니당', '이에요', '예요', '에요', '이구요', '구요', '이고',
    '이며', '이랑', '이라고', '이라구', '인데요', '인데', '이요', '입니다만',
    '학부모', '보호자', '어머니', '아버지', '부모님', '학생', '어린이', '엄마', '아빠',
    '씨', '님', '군', '양', '께서', '에게', '한테', '하고', '이구', '요',
    '가', '이', '은', '는', '을', '를', '도', '와', '과', '의', '에', '로',
    '으로', '랑', '만', '께', '임', '임다'
  ].sort((a, b) => b.length - a.length);

  const PLACES = [
    ['늘봄교실', '늘봄교실'], ['돌봄교실', '돌봄교실'], ['돌봄', '돌봄교실'],
    ['방과후교실', '방과후교실'], ['방과후 교실', '방과후교실'],
    ['도서관', '도서관'], ['학원', '학원'], ['태권도', '태권도'],
    ['집으로', '귀가'], ['귀가', '귀가'], ['형제와', '형제와 함께']
  ];

  function stripTails(tok) {
    let t = tok;
    let guard = 0;
    let changed = true;
    while (changed && guard++ < 4) {
      changed = false;
      for (const suf of TAILS) {
        if (t.length - suf.length >= 2 && t.endsWith(suf)) {
          t = t.slice(0, t.length - suf.length);
          changed = true;
          break;
        }
      }
    }
    return t;
  }

  function findPhone(s) {
    const m = new RegExp(PHONE_SRC).exec(String(s || '').replace(/[()]/g, ''));
    if (!m) return '';
    const d = m[0].replace(/[^\d]/g, '');
    if (d.length === 11) return `${d.slice(0, 3)}-${d.slice(3, 7)}-${d.slice(7)}`;
    if (d.length === 10) return `${d.slice(0, 3)}-${d.slice(3, 6)}-${d.slice(6)}`;
    return '';
  }

  /* 학년 · 반 · 번호 — '3학년 2반 15번', '3-2-15', '3-2', '3학년' */
  function findSchool(text) {
    const s = String(text || '').replace(PHONE_RE, ' ');
    const out = { grade: '', ban: '', no: '' };
    let m = /(\d)\s*학년\s*(\d{1,2})\s*반\s*(\d{1,3})\s*번/.exec(s);
    if (m) return { grade: m[1], ban: String(Number(m[2])), no: String(Number(m[3])) };
    m = /(\d)\s*학년\s*(\d{1,2})\s*반/.exec(s);
    if (m) { out.grade = m[1]; out.ban = String(Number(m[2])); }
    else {
      m = /(?:^|[^\d])(\d)\s*[-~]\s*(\d{1,2})\s*[-~]\s*(\d{1,3})(?!\d)/.exec(s);
      if (m) return { grade: m[1], ban: String(Number(m[2])), no: String(Number(m[3])) };
      m = /(?:^|[^\d])(\d)\s*[-~]\s*(\d{1,2})(?!\d)/.exec(s);
      if (m) { out.grade = m[1]; out.ban = String(Number(m[2])); }
    }
    if (!out.grade) {
      m = /(\d)\s*학년/.exec(s);
      if (m) out.grade = m[1];
    }
    m = /(\d{1,3})\s*번/.exec(s);
    if (m) out.no = String(Number(m[1]));
    if (!out.ban) {
      m = /(?:^|[^\d])(\d{1,2})\s*반/.exec(s);
      if (m) out.ban = String(Number(m[1]));
    }
    return out;
  }

  function findPlace(text) {
    const flat = String(text || '').replace(/\s+/g, ' ');
    for (const [key, value] of PLACES) {
      if (flat.indexOf(key) >= 0) return value;
    }
    return '';
  }

  function findKind(text) {
    return /재수강|재등록|다시\s*듣|계속\s*듣/.test(String(text || '')) ? 'retake' : 'new';
  }

  /* ---------- 과정(반) 이름 맞추기 ---------- */
  function norm(s) {
    return String(s || '').toLowerCase()
      .replace(/요일/g, '')
      .replace(/에이/g, 'a').replace(/비/g, 'b').replace(/씨/g, 'c')
      .replace(/[^0-9a-z가-힣]/g, '');
  }
  function classKey(name) {
    return norm(name).replace(/반$/, '');
  }

  function matchClass(text, classes, fallbackName) {
    if (!classes || !classes.length) return { className: '', score: 0 };
    const n = norm(text);
    let best = { className: '', score: 0 };
    classes.forEach(c => {
      const full = classKey(c.name);
      const shortK = classKey(c.short || '');
      const days = (window.Store && Store.classDays ? Store.classDays(c) : []).join('');
      const letter = (/([a-z])/.exec(full) || [])[1] || '';
      let score = 0;
      if (full && n.indexOf(full) >= 0) score = 100;
      else if (shortK && shortK.length >= 3 && n.indexOf(shortK) >= 0) score = 95;
      else {
        const base = full.replace(/[a-z]$/, '');
        if (base.length >= 2 && n.indexOf(base) >= 0) score = 70;
        else if (days.length >= 2 && n.indexOf(days) >= 0) score = 65;
        else if (days.length === 1 && n.indexOf(days) >= 0) score = 45;
        if (letter && n.indexOf(letter) >= 0) score += (score ? 20 : 10);
      }
      if (score > best.score) best = { className: c.name, score };
    });
    if (!best.score || best.score < 20) {
      const fb = (classes.find(c => c.name === fallbackName) || classes[0] || {}).name || '';
      return { className: fb, score: 0 };
    }
    return best;
  }

  /* ---------- 이름 찾기 ---------- */
  function pickName(text, classes) {
    const t = String(text || '');
    const cands = [];
    let m;

    const labelRe = /(?:학생\s*(?:이름|명|성명)|이름|성명|아이\s*이름)\s*[:：]?\s*([가-힣]{2,4})/g;
    while ((m = labelRe.exec(t))) cands.push({ name: m[1], score: 120, at: m.index });

    const stuRe = /([가-힣]{2,4})\s*(?:학생|어린이)(?![가-힣])/g;
    while ((m = stuRe.exec(t))) cands.push({ name: m[1], score: 110, at: m.index });

    /* 학년/전화 가까이에 있는 낱말일수록 이름일 가능성이 높다 */
    const phoneAt = t.search(new RegExp(PHONE_SRC));
    const schoolAt = t.search(/\d\s*학년|\d\s*[-~]\s*\d/);
    const anchors = [phoneAt, schoolAt].filter(i => i >= 0);
    const near = at => (anchors.length ? Math.min(...anchors.map(a => Math.abs(a - at))) : 999);

    const tokRe = /[가-힣]{2,}/g;
    let order = 0;
    while ((m = tokRe.exec(t))) {
      if (STOP.has(m[0])) continue;
      const core = stripTails(m[0]);
      order++;
      if (core.length < 2 || core.length > 4) continue;
      if (STOP.has(core)) continue;
      if (classes && classes.some(c => classKey(c.name) === norm(core))) continue;
      const d = near(m.index);
      let score = 40 - order;
      if (d <= 12) score += 34;
      else if (d <= 25) score += 20;
      cands.push({ name: core, score, at: m.index, strong: score >= 60 });
    }

    if (!cands.length) {
      /* 마지막 수단 — '○○ 어머니' 처럼 보호자 호칭 앞의 이름 */
      const pre = /([가-힣]{2,4})\s*(?:어머니|아버지|엄마|아빠|학부모|보호자)/.exec(t);
      if (pre && !STOP.has(pre[1])) return { name: pre[1], via: 'parent', strong: true, score: 60 };
      return { name: '', via: '', strong: false, score: 0 };
    }
    cands.sort((a, b) => b.score - a.score || a.at - b.at);
    const top = cands[0];
    return {
      name: top.name,
      via: top.score >= 100 ? 'label' : (top.strong ? 'near' : 'guess'),
      strong: top.score >= 100 || !!top.strong,
      score: top.score
    };
  }

  /* ---------- 한 덩어리 → 한 명 ---------- */
  function parseBlock(text, classes, fallbackName) {
    const flat = String(text || '').replace(/\n/g, ' ').replace(/\s+/g, ' ').trim();
    const school = findSchool(flat);
    const cls = matchClass(flat, classes, fallbackName);
    return {
      name: pickName(flat, classes).name,
      phone: findPhone(flat),
      grade: school.grade,
      ban: school.ban,
      no: school.no,
      class_name: cls.className,
      class_guessed: cls.score === 0,
      place: findPlace(flat),
      kind: findKind(flat),
      text: flat
    };
  }

  /* ---------- 줄 나누기 ---------- */
  function splitMultiPhone(line) {
    const re = new RegExp('(' + PHONE_SRC + ')', 'g');
    const parts = line.split(re);
    if (parts.length < 4) return [line];
    const out = [];
    const clean = x => String(x || '').replace(/^[\s,;/·~\-]+/, '').trim();
    out.push(clean(parts[0] + ' ' + (parts[1] || '')));
    for (let i = 2; i < parts.length; i += 2) {
      const mid = parts[i] || '';
      const ph = parts[i + 1] || '';
      if (ph) out.push(clean(mid + ' ' + ph));
      else if (out.length) out[out.length - 1] += ' ' + mid.trim();
    }
    return out.filter(Boolean);
  }

  function linesOf(text) {
    const out = [];
    String(text || '').replace(/\r/g, '').split('\n').forEach(raw => {
      const t = raw.replace(/^[\s\-*•·▪◦>]+/, '').replace(/\s+$/, '');
      if (!t) return;
      if (/^[-=_*~]{2,}$/.test(t)) return;
      const phones = t.match(PHONE_RE) || [];
      if (phones.length > 1) splitMultiPhone(t).forEach(x => out.push(x));
      else out.push(t);
    });
    return out;
  }

  function splitRecords(text) {
    const lines = linesOf(text);
    const blocks = [];
    let cur = null;
    lines.forEach(line => {
      if (!cur) { cur = [line]; return; }
      const curText = cur.join(' ');
      const numbered = /^\d{1,2}\s*[.)]\s+/.test(line);
      const phone = findPhone(line);
      const curPhone = findPhone(curText);
      const name = pickName(line, null).strong ? pickName(line, null).name : '';
      const curName = pickName(curText, null).strong ? pickName(curText, null).name : '';
      const startNew = numbered || (phone && curPhone) || (name && curName);
      if (startNew) { blocks.push(cur.join(' ')); cur = [line]; }
      else cur.push(line);
    });
    if (cur) blocks.push(cur.join(' '));

    /* 전화번호도 학년 정보도 없는 짧은 줄은 앞 사람의 이어지는 설명으로 본다 */
    const merged = [];
    blocks.forEach(t => {
      const bare = t.replace(/\s/g, '');
      const weak = !findPhone(t) && !/\d\s*학년|\d\s*[-~]\s*\d/.test(t) && bare.length < 18;
      if (weak && merged.length) merged[merged.length - 1] += ' ' + t;
      else merged.push(t);
    });
    return merged;
  }

  /* text → [{ name, phone, grade, ban, no, class_name, place, kind, text }] */
  function parse(text, opts) {
    const o = opts || {};
    const classes = o.classes || (window.Store && Store.classes ? Store.classes() : []);
    const fallback = o.fallbackClass || '';
    return splitRecords(text)
      .map(t => parseBlock(t, classes, fallback))
      .filter(r => r.name || r.phone);
  }

  return { parse, parseBlock, splitRecords, findPhone, findSchool, findPlace, pickName, matchClass };
})();

/* ============================================================
   화면 — 문자 붙여넣기 모달
   ============================================================ */
const SmsRegister = (function () {
  const $ = id => document.getElementById(id);

  const SAMPLE = [
    '안녕하세요. 3학년 2반 김민준 어머니입니다.',
    '아이가 월수 A반 컴퓨터 방과후를 신청하고 싶어 합니다.',
    '하교 후에는 돌봄교실로 보내 주세요. 010-1234-5678',
    '',
    '1. 이서연 / 4학년 1반 / 화목B / 010-3333-4444 / 학원',
    '2. 박지훈 5학년 3반 금요 A반 010-5555-6666 귀가'
  ].join('\n');

  function fallbackClass() {
    const st = (typeof Students !== 'undefined' && Students.state) ? Students.state : {};
    const classes = Store.classes();
    if (st.filterClass && st.filterClass !== 'all' && classes.some(c => c.name === st.filterClass)) return st.filterClass;
    return (classes[0] || {}).name || '';
  }

  /* 이 과정(반)에 같은 이름이 이미 있는가 — 과정이 다르면 이중수강으로 보고 중복으로 막지 않는다 */
  function duplicateOf(row, taken) {
    const d = digits(row.phone);
    const pool = Store.students().concat(taken || []);
    return pool.find(s => s.name && s.name === row.name
      && (s.class_name || '') === (row.class_name || '')
      && (d ? digits(s.phone) === d : true)) || null;
  }

  function open() {
    const classes = Store.classes();
    if (!classes.length) {
      UI.toast('먼저 과정(반)을 만들어 주세요.', 'warn');
      Home.openClassManager();
      return;
    }

    let rows = [];
    let seq = 0;

    const ctl = UI.openModal({
      title: '문자 붙여넣기로 등록',
      sub: `${Store.termLabel(Store.currentTerm())} · 학부모 신청 문자를 그대로 붙여넣으세요`,
      wide: true,
      body: `
        <div class="smsform">
          <div class="smsin">
            <div class="smsin__top">
              <b>받은 문자를 붙여넣기</b>
              <button type="button" class="sclink" id="smsSample">예시 문자 넣어보기</button>
            </div>
            <textarea class="field smstext" id="smsText" spellcheck="false"
              placeholder="예)
안녕하세요. 3학년 2반 김민준 어머니입니다.
월수 A반 컴퓨터 방과후 신청하려고 합니다.
하교 후에는 돌봄교실로 보내 주세요.
010-1234-5678"></textarea>
            <p class="mhint">붙여넣는 즉시 인식합니다. 한 명이어도, 여러 명(줄바꿈 · 1. 2. 번호 목록)이어도 됩니다. 이름 · 학년/반/번호 · 전화번호 · 과정(반) · 하교 후 이동장소를 찾아 아래 표에 채웁니다.</p>
          </div>
          <div class="smsout">
            <div class="smsout__head">
              <b>인식 결과</b>
              <span class="smsout__n" id="smsCount">0명</span>
              <span class="smsout__hint">이름 · 과정 · 학년/반/번호 · 전화번호 · 하교 후는 표에서 바로 고칠 수 있습니다</span>
            </div>
            <div class="smsrows" id="smsRows"></div>
          </div>
        </div>
        <datalist id="smsPlaceList">${(APP_CONFIG.goPlaces || []).map(x => `<option value="${esc(x)}">`).join('')}</datalist>`,
      footer: `<span class="spacer"></span>
        <button class="btn btn--ghost" data-close="1">취소</button>
        <button class="btn btn--primary" id="smsGo" disabled>0명 등록</button>`,
      onMount(c) { c.root.querySelectorAll('[data-close]').forEach(b => b.onclick = () => c.close()); }
    });

    const body = ctl.body;
    const ta = body.querySelector('#smsText');
    const box = body.querySelector('#smsRows');
    const go = ctl.foot.querySelector('#smsGo');
    const countEl = body.querySelector('#smsCount');

    function paint() {
      const list = Store.classes();
      if (!rows.length) {
        box.innerHTML = `<div class="smsempty">
          <b>아직 인식된 학생이 없습니다</b>
          <span>위 칸에 문자를 붙여넣으면 이름 · 전화번호 · 학년/반/번호를 읽어 여기에 한 줄씩 보여 줍니다.</span>
        </div>`;
      } else {
        box.innerHTML = rows.map(r => `
          <div class="smsrow ${r.dup ? 'is-dup' : ''}" data-row="${r.id}">
            <input type="checkbox" data-f="sel" ${r.sel ? 'checked' : ''} aria-label="${esc(r.name || '이름 없음')} 등록">
            <input class="field smsrow__name" data-f="name" value="${esc(r.name)}" placeholder="이름" aria-label="이름">
            <select class="field smsrow__cls" data-f="class_name" aria-label="과정(반)">
              ${list.map(c => `<option value="${esc(c.name)}" ${c.name === r.class_name ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}
            </select>
            <span class="smsrow__num">
              <input class="field tnum" data-f="grade" value="${esc(r.grade)}" maxlength="2" inputmode="numeric" placeholder="학년" aria-label="학년">
              <input class="field tnum" data-f="ban" value="${esc(r.ban)}" maxlength="2" inputmode="numeric" placeholder="반" aria-label="반">
              <input class="field tnum" data-f="no" value="${esc(r.no)}" maxlength="4" inputmode="numeric" placeholder="번호" aria-label="번호">
            </span>
            <input class="field tnum smsrow__tel" data-f="phone" value="${esc(r.phone)}" inputmode="tel" placeholder="010-0000-0000" aria-label="전화번호">
            <input class="field smsrow__place" data-f="place" value="${esc(r.place)}" list="smsPlaceList" placeholder="하교 후" aria-label="하교 후 이동장소">
            <span class="smsrow__flags">
              ${r.dup ? '<span class="smsbadge smsbadge--dup" title="이 과정 명단에 같은 이름이 이미 있습니다">중복</span>' : ''}
              ${r.class_guessed ? '<span class="smsbadge smsbadge--guess" title="문자에서 반을 찾지 못해 기본 반으로 두었습니다">반 확인</span>' : ''}
              ${r.kind === 'retake' ? '<span class="smsbadge smsbadge--retake">재수강</span>' : ''}
              ${!r.name ? '<span class="smsbadge smsbadge--warn">이름 필요</span>' : ''}
            </span>
            <button type="button" class="smsrow__x" data-del="${r.id}" title="이 줄 빼기" aria-label="이 줄 빼기">×</button>
          </div>`).join('');
      }
      const sel = rows.filter(r => r.sel);
      const ready = sel.filter(r => r.name.trim()).length;
      countEl.textContent = rows.length ? `${rows.length}명 인식 · ${ready}명 등록 가능` : '0명';
      go.textContent = `${ready}명 등록`;
      go.disabled = !ready;
    }

    function analyze() {
      const list = Store.classes();
      const parsed = SmsParse.parse(ta.value, { classes: list, fallbackClass: fallbackClass() });
      const taken = [];
      rows = parsed.map(p => {
        const dup = !!duplicateOf(p, taken);
        if (p.name) taken.push({ name: p.name, phone: p.phone, class_name: p.class_name });
        return Object.assign({}, p, {
          id: 'sms-' + (++seq),
          sel: !dup && !!p.name,
          dup
        });
      });
      paint();
    }

    let timer = 0;
    ta.addEventListener('input', () => {
      clearTimeout(timer);
      timer = setTimeout(analyze, 220);
    });

    body.querySelector('#smsSample').onclick = () => {
      ta.value = SAMPLE;
      analyze();
      ta.focus();
    };

    /* 등록 버튼 · 인원 표시를 모델에서 다시 계산 */
    function recount() {
      const ready = rows.filter(x => x.sel && x.name.trim()).length;
      countEl.textContent = rows.length ? `${rows.length}명 인식 · ${ready}명 등록 가능` : '0명';
      go.textContent = `${ready}명 등록`;
      go.disabled = !ready;
    }

    /* 표를 다시 그리지 않고 그 줄의 '중복' 표시만 바꾼다 (한글 입력 중 커서가 끊기지 않게) */
    function markDup(rowEl, dup) {
      rowEl.classList.toggle('is-dup', dup);
      const flags = rowEl.querySelector('.smsrow__flags');
      let badge = rowEl.querySelector('.smsbadge--dup');
      if (badge) {
        badge.hidden = !dup;
      } else if (dup && flags) {
        badge = document.createElement('span');
        badge.className = 'smsbadge smsbadge--dup';
        badge.title = '이 과정 명단에 같은 이름이 이미 있습니다';
        badge.textContent = '중복';
        flags.insertBefore(badge, flags.firstChild);
      }
      const cb = rowEl.querySelector('[data-f="sel"]');
      if (cb) cb.checked = !dup;
    }

    /* 표 전체 재계산 — 과정을 바꾸면 같은 표의 앞뒤 줄 중복 여부도 함께 달라진다 */
    function recomputeDups() {
      const taken = [];
      rows.forEach(r => {
        const d = !!duplicateOf(r, taken);
        taken.push({ name: r.name, phone: r.phone, class_name: r.class_name });
        if (d !== !!r.dup) {
          r.dup = d;
          r.sel = !d;              // 중복이 플리면 바로 등록 대상으로
          const rowEl = box.querySelector(`[data-row="${r.id}"]`);
          if (rowEl) markDup(rowEl, d);
        }
      });
      recount();
    }

    box.addEventListener('input', e => {
      const f = e.target.closest('[data-f]');
      const rowEl = e.target.closest('[data-row]');
      if (!f || !rowEl) return;
      const r = rows.find(x => x.id === rowEl.dataset.row);
      if (!r) return;
      const k = f.dataset.f;
      if (k === 'sel') { r.sel = f.checked; recount(); return; }
      r[k] = f.value;
      /* 이름 · 전화번호 · 과정을 고치면 표 전체의 중복 표시를 다시 계산 */
      if (k === 'name' || k === 'phone') { recomputeDups(); return; }
      recount();
    });

    box.addEventListener('change', e => {
      const f = e.target.closest('[data-f]');
      const rowEl = e.target.closest('[data-row]');
      if (!f || !rowEl) return;
      if (f.dataset.f !== 'class_name') return;
      const r = rows.find(x => x.id === rowEl.dataset.row);
      if (!r) return;
      r.class_name = f.value;
      /* 과정을 바꾸면 이 줄 · 다른 줄의 중복 · 체크박스를 다시 판정 */
      recomputeDups();
    });

    box.addEventListener('click', e => {
      const del = e.target.closest('[data-del]');
      if (!del) return;
      rows = rows.filter(r => r.id !== del.dataset.del);
      paint();
    });

    go.onclick = () => {
      const target = rows.filter(r => r.sel && r.name.trim());
      if (!target.length) { UI.toast('등록할 학생을 골라 주세요.', 'warn'); return; }
      let added = 0;
      const retakes = [];
      target.forEach(r => {
        const row = Store.addStudent({
          name: r.name.trim(),
          class_name: r.class_name,
          phone: digits(r.phone) ? r.phone.trim() : '',
          reg_date: D.todayISO(),
          grade: r.grade.trim(),
          ban: r.ban.trim(),
          no: r.no.trim(),
          place: r.place.trim(),
          kind: r.kind,
          memo: ''
        });
        added++;
        if (r.kind === 'retake') retakes.push(row);
      });
      ctl.close();
      Students.render();
      UI.toast(`${added}명을 ${Store.termShort(Store.currentTerm())} 명단에 등록했습니다.`, 'ok');
      retakes.forEach(row => {
        const res = Store.autoEnrollNext(row.id);
        if (res && res.ok && !res.dup) UI.toast(`${row.name} · 다음 분기(${res.label})에도 자동 등록했습니다.`, 'ok');
      });
    };

    paint();
    ta.focus();
  }

  return { open, duplicateOf };
})();
