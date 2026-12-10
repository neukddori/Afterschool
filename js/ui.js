/* ============================================================
   공통 유틸 · 날짜 · 모달 · 토스트
   ============================================================ */

/* ---------- 날짜 ---------- */
const D = {
  DOW: ['일', '월', '화', '수', '목', '금', '토'],

  iso(d) {
    const p = n => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
  },
  parse(s) {
    if (!s) return null;
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
    if (!m) { const d = new Date(s); return isNaN(d) ? null : d; }
    return new Date(+m[1], +m[2] - 1, +m[3]);
  },
  todayISO() { return D.iso(new Date()); },
  dow(s) { const d = D.parse(s); return d ? d.getDay() : 0; },
  dowName(s) { return D.DOW[D.dow(s)]; },
  md(s) { const d = D.parse(s); return d ? `${d.getMonth() + 1}/${d.getDate()}` : '—'; },
  /* MM/DD — 차시표처럼 두 자리로 맞춰야 할 때 */
  md2(s) {
    const d = D.parse(s);
    if (!d) return '—';
    return `${String(d.getMonth() + 1).padStart(2, '0')}/${String(d.getDate()).padStart(2, '0')}`;
  },
  kr(s) { const d = D.parse(s); return d ? `${d.getMonth() + 1}월 ${d.getDate()}일 (${D.DOW[d.getDay()]})` : '—'; },
  full(s) { const d = D.parse(s); return d ? `${D.iso(d)} (${D.DOW[d.getDay()]})` : '—'; },
  addDays(s, n) { const d = D.parse(s); d.setDate(d.getDate() + n); return D.iso(d); },
  diff(a, b) {
    const da = D.parse(a), db = D.parse(b);
    if (!da || !db) return 0;
    return Math.round((db - da) / 86400000);
  },
  monthLabel(y, m) { return `${y}년 ${m + 1}월`; }
};

/* ---------- 문자열 ---------- */
function esc(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}
function uid() {
  if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
  return 'id-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
}
function digits(s) { return String(s || '').replace(/[^\d]/g, ''); }
function prettyPhone(s) {
  const d = digits(s);
  if (d.length === 11) return `${d.slice(0, 3)}-${d.slice(3, 7)}-${d.slice(7)}`;
  if (d.length === 10) return `${d.slice(0, 3)}-${d.slice(3, 6)}-${d.slice(6)}`;
  return s || '';
}

/* ---------- 토스트 ---------- */
const UI = {
  toast(msg, kind) {
    const wrap = document.getElementById('toasts');
    if (!wrap) return;
    const el = document.createElement('div');
    el.className = 'toast' + (kind ? ` toast--${kind}` : '');
    const icon = kind === 'err'
      ? '<svg class="ic" viewBox="0 0 24 24"><circle cx="12" cy="12" r="8.6"/><path d="M12 8v5M12 16.2v.1"/></svg>'
      : kind === 'warn'
        ? '<svg class="ic" viewBox="0 0 24 24"><path d="M12 4.2 21 19.4H3Z"/><path d="M12 10v3.6M12 16.4v.1"/></svg>'
        : '<svg class="ic" viewBox="0 0 24 24"><circle cx="12" cy="12" r="8.6"/><path d="m8.4 12.2 2.5 2.5 4.7-4.9"/></svg>';
    el.innerHTML = icon + '<span>' + esc(msg) + '</span>';
    wrap.appendChild(el);
    setTimeout(() => {
      el.classList.add('is-out');
      setTimeout(() => el.remove(), 240);
    }, 2400);
  },

  /* ---------- 모달 ---------- */
  _modalCtl: null,
  openModal(opts) {
    const modal = document.getElementById('modal');
    const panel = modal.querySelector('.modal__panel');
    document.getElementById('modalTitle').textContent = opts.title || '';
    const subEl = document.getElementById('modalSub');
    subEl.textContent = opts.sub || '';
    subEl.hidden = !opts.sub;
    document.getElementById('modalBody').innerHTML = opts.body || '';
    const foot = document.getElementById('modalFoot');
    foot.innerHTML = opts.footer || '';
    panel.classList.toggle('modal__panel--wide', !!opts.wide);
    modal.hidden = false;

    const close = () => {
      modal.hidden = true;
      document.getElementById('modalBody').innerHTML = '';
      const f = document.getElementById('modalFoot');
      f.innerHTML = '';
      UI._modalCtl = null;
      if (opts.onClose) opts.onClose();
    };
    UI._modalCtl = { close, root: modal, body: document.getElementById('modalBody'), foot };

    modal.querySelectorAll('[data-close]').forEach(b => {
      b.onclick = close;
    });
    document.getElementById('modalClose').onclick = close;
    document.addEventListener('keydown', UI._escClose);

    if (opts.onMount) opts.onMount(UI._modalCtl);
    return UI._modalCtl;
  },
  _escClose(e) {
    if (e.key === 'Escape' && UI._modalCtl) {
      UI._modalCtl.close();
      document.removeEventListener('keydown', UI._escClose);
    }
  },
  closeModal() { if (UI._modalCtl) UI._modalCtl.close(); },

  confirm(opts) {
    return new Promise(resolve => {
      const wrap = document.createElement('div');
      wrap.className = 'modal modal--stack';
      wrap.innerHTML = `
        <div class="modal__backdrop" data-c="no"></div>
        <div class="modal__panel" role="dialog" aria-modal="true" style="max-width:400px">
          <div class="modal__head">
            <div class="modal__t"><b>${esc(opts.title || '확인')}</b>${opts.sub ? `<span>${esc(opts.sub)}</span>` : ''}</div>
            <button class="modal__x" data-c="no" aria-label="닫기">
              <svg class="ic" viewBox="0 0 24 24"><path d="m6.5 6.5 11 11M17.5 6.5l-11 11"/></svg>
            </button>
          </div>
          <div class="modal__body">
            <p style="font-size:12.5px;font-weight:500;color:var(--ink-2);line-height:1.6;padding-bottom:10px;white-space:pre-line">${esc(opts.message || '')}</p>
          </div>
          <div class="modal__foot">
            <button class="btn btn--ghost" data-c="no">취소</button>
            <button class="btn ${opts.danger ? 'btn--danger' : 'btn--primary'}" data-c="yes">${esc(opts.okLabel || '확인')}</button>
          </div>
        </div>`;
      document.body.appendChild(wrap);

      let answered = false;
      const done = v => {
        if (answered) return;
        answered = true;
        document.removeEventListener('keydown', onKey);
        wrap.remove();
        resolve(v);
      };
      const onKey = e => { if (e.key === 'Escape') done(false); };
      document.addEventListener('keydown', onKey);
      wrap.querySelectorAll('[data-c]').forEach(b => {
        b.onclick = () => done(b.dataset.c === 'yes');
      });
    });
  },

  emptyState(title, sub, btn) {
    return `<div class="empty-state">
      <b>${esc(title)}</b>
      <span>${esc(sub)}</span>
      ${btn ? `<button class="btn-mini ${btn.cls || ''}" data-empty-act="${esc(btn.act || '')}">${esc(btn.label)}</button>` : ''}
    </div>`;
  }
};
