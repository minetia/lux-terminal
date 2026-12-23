/* lux_board.js — 관리자 [작업 현황] 카드 현황판 (계획서 docs/plan-orca-board.md §4-5)
   - window.LuxBoard 하나. 저장 키 없음(필터는 메모리). 서버 부르기는 admin.html 이 넘겨 준 wsRpc/admRpc 로만.
   - 순수 함수(자료를 인자로): ownerOf · stage · autoPrio · effPrio · classify · sort · counts · prioCounts · top · render
   - 서버 글은 모두 textContent 로만 넣는다(innerHTML 사용 안 함).
   - 서버 새 칸(owner/prio …, lux_26)이 없으면 기존 work_status_list 에서 차례·등급을 추정하고 "서버 준비 전" 띠를 보인다. */
(function (root) {
  'use strict';
  var STUCK_MIN = 30, RAISE_H = 6, MIN = 60000, HOUR = 3600000;
  var OWN = { ai: '작업 AI', lord: '주군', batch: '묶음' };
  var PRI = { high: '상', mid: '중', low: '하' };
  var PRANK = { high: 0, mid: 1, low: 2 };
  var PJ = { lux: 'LUX', btc: 'BTC' };
  var STAT = { now: '지금', doing: '작업 중', review: '확인 대기', wait: '대기', done: '끝남' };
  /* 단추 숫자 합 = 안 끝난 줄 수. 대기(etc) 줄도 단추로 센다(주군 17:2xZ: 숫자가 실제와 안 맞음) */
  var CHIPS = [['ai', '일하는 중'], ['etc', '대기'], ['lord', '주군 차례'], ['batch', '묶음 대기'], ['stuck', '멈춤 의심'], ['done', '끝남']];
  var HI_RE = /보안|구멍|멈춤|러너|봇|장부|틀림|정산|돈|손해|잔액/;
  var MID_RE = /신호|청산|연구|서버 이전|이전|묶음|SQL|수익/;

  /* ---------- 작은 도우미 ---------- */
  function ms(t) {
    if (t == null || t === '') return null;
    if (typeof t === 'number') return isFinite(t) ? t : null;
    var v = Date.parse(t);
    return isNaN(v) ? null : v;
  }
  function isWork(s) { return s === 'now' || s === 'doing'; }
  function ago(mins) {
    if (mins == null) return '기록 없음';
    if (mins < 1) return '방금';
    if (mins < 60) return mins + '분 전';
    if (mins < 1440) return Math.floor(mins / 60) + '시간 ' + (mins % 60) + '분 전';
    return Math.floor(mins / 1440) + '일 전';
  }
  function since(mins) {
    if (mins == null) return '';
    if (mins < 1) return '방금 시작';
    if (mins < 60) return mins + '분째';
    if (mins < 1440) return Math.floor(mins / 60) + '시간 ' + (mins % 60) + '분째';
    return Math.floor(mins / 1440) + '일 ' + Math.floor((mins % 1440) / 60) + '시간째';
  }
  function manilaDay(t) { return new Date(t + 8 * HOUR).toISOString().slice(0, 10); }

  /* ---------- 순수 판정 ---------- */
  /* 차례: 서버 owner 가 ai|lord|batch 면 그것. 없으면 상태로 추정(review→주군, 그 밖→작업 AI) */
  function ownerOf(r) {
    if (r && (r.owner === 'ai' || r.owner === 'lord' || r.owner === 'batch')) return r.owner;
    return r && r.status === 'review' ? 'lord' : 'ai';
  }
  /* done / stuck / ai / lord / batch / etc.  멈춤 의심은 작업 AI 차례의 now·doing 이고 30분 넘게 updated_at 이 안 바뀐 때만 */
  function stage(r, now) {
    if (r.status === 'done') return 'done';
    var o = ownerOf(r);
    if (o === 'lord') return 'lord';
    if (o === 'batch') return 'batch';
    if (isWork(r.status)) {
      var up = ms(r.updated_at);
      if (up != null && (now - up) / MIN > STUCK_MIN) return 'stuck';
      return 'ai';
    }
    return 'etc';
  }
  function autoPrio(r) {
    var t = String(r.title || '') + ' ' + String(r.prio_why || '');
    var b = Number(r.blocks) || 0, m;
    if (b >= 2) return { prio: 'high', why: '자동: 다른 일 ' + b + '개가 기다림' };
    /* 주군 승인(2026-12-23 13:21Z): 제목 낱말만으로는 '중'까지. '상'은 직접 정함·다른 일 2개 이상 기다림·주군 차례 6시간 넘음 때만 */
    if ((m = HI_RE.exec(t)) || (m = MID_RE.exec(t))) return { prio: 'mid', why: "자동: 제목에 '" + m[0] + "' 포함" };
    return { prio: 'low', why: '자동: 급한 낱말 없음' };
  }
  /* 화면에 보일 등급. 중 + 주군 차례 + 6시간 넘음 → 상으로 올려 표시(저장값은 그대로) */
  function effPrio(r, now) {
    var base, why, auto = false;
    if (r.prio === 'high' || r.prio === 'mid' || r.prio === 'low') {
      base = r.prio; why = r.prio_why || '';
    } else {
      var a = autoPrio(r); base = a.prio; why = r.prio_why || a.why; auto = true;
    }
    var raised = false;
    if (base === 'mid' && r.status !== 'done' && ownerOf(r) === 'lord') {
      var w = ms(r.owner_at); if (w == null) w = ms(r.updated_at);
      if (w != null && (now - w) > RAISE_H * HOUR) {
        base = 'high'; raised = true;
        why = (why ? why + ' ' : '') + '· 중 → 상: 주군 차례로 6시간 넘게 멈춤';
      }
    }
    return { prio: base, why: why, raised: raised, auto: auto };
  }
  /* 줄마다 차례·단계·등급·시각을 붙인 새 목록(원본은 안 바꿈) */
  function classify(rows, now) {
    now = ms(now); if (now == null) now = Date.now();
    return (rows || []).map(function (r) {
      var e = effPrio(r, now), up = ms(r.updated_at), ow = ms(r.owner_at);
      var o = {};
      for (var k in r) if (Object.prototype.hasOwnProperty.call(r, k)) o[k] = r[k];
      o.owner = ownerOf(r);
      o.stage = stage(r, now);
      o.prio = e.prio; o.prioWhy = e.why; o.raised = e.raised; o.autoPrio = e.auto;
      o.upMs = up; o.waitMs = ow != null ? ow : up;
      o.doneMs = ms(r.done_at) != null ? ms(r.done_at) : up;
      o.idleMin = up == null ? null : Math.max(0, Math.floor((now - up) / MIN));
      return o;
    });
  }
  /* 상→중→하, 같은 등급은 오래 기다린 줄이 위, 끝난 줄은 맨 아래(최근 것이 위). classify 한 줄을 받는다 */
  function sort(rows) {
    var big = 9e15;
    return (rows || []).slice().sort(function (a, b) {
      var ad = a.stage === 'done', bd = b.stage === 'done';
      if (ad !== bd) return ad ? 1 : -1;
      if (ad) return (b.doneMs || 0) - (a.doneMs || 0) || (Number(b.id) || 0) - (Number(a.id) || 0);
      var pa = PRANK[a.prio], pb = PRANK[b.prio];
      if (pa !== pb) return pa - pb;
      var wa = a.waitMs == null ? big : a.waitMs, wb = b.waitMs == null ? big : b.waitMs;
      if (wa !== wb) return wa - wb;
      return (Number(a.id) || 0) - (Number(b.id) || 0);
    });
  }
  /* 칩 숫자. done 은 data.done_today/done_total 이 있으면 그것(전체 보기일 때) */
  function counts(rows, opt) {
    var c = { ai: 0, lord: 0, batch: 0, stuck: 0, etc: 0, done: 0, doneToday: 0, doneTotal: 0 };
    (rows || []).forEach(function (r) { c[r.stage] = (c[r.stage] || 0) + 1; });
    c.doneTotal = c.done;
    var now = opt && opt.now != null ? opt.now : Date.now(), today = manilaDay(now);
    c.doneToday = (rows || []).filter(function (r) {
      return r.stage === 'done' && r.doneMs != null && manilaDay(r.doneMs) === today;
    }).length;
    if (opt && opt.done_total != null && opt.done_today != null) {
      c.doneTotal = Number(opt.done_total) || 0; c.doneToday = Number(opt.done_today) || 0;
    }
    return c;
  }
  function prioCounts(rows) {
    var c = { high: 0, mid: 0, low: 0 };
    (rows || []).forEach(function (r) { if (r.stage !== 'done' && c[r.prio] != null) c[r.prio]++; });
    return c;
  }
  /* 프로젝트마다 지금 하는 작업: now 줄 → 없으면 작업 AI 차례 doing 중 가장 최근 */
  function top(rows, project) {
    var xs = (rows || []).filter(function (r) { return r.project === project && r.stage !== 'done'; });
    var nows = xs.filter(function (r) { return r.status === 'now'; });
    if (nows.length) return nows[0];
    var ds = xs.filter(function (r) { return r.status === 'doing' && r.owner === 'ai'; });
    ds.sort(function (a, b) { return (b.upMs || 0) - (a.upMs || 0); });
    return ds[0] || null;
  }
  function visible(rows, filter, pf) {
    return (rows || []).filter(function (r) {
      if (pf && pf !== 'all' && r.project !== pf) return false;
      if (filter && r.stage !== filter) return false;
      return true;
    });
  }

  /* ---------- 그리기 (textContent 만) ---------- */
  var B = { f: null, pf: 'all', sel: null, notes: {}, last: null, ctx: null, busy: false, at: 0, fallback: false, off: 0, err: '' };

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }
  function clear(n) { while (n && n.firstChild) n.removeChild(n.firstChild); }
  function phone() {
    return !!(root.matchMedia && root.matchMedia('(max-width:760px)').matches);
  }
  function q(r, id) { return r.querySelector ? r.querySelector('#' + id) : document.getElementById(id); }

  function prioTag(p) {
    var s = el('span', 'wpri ' + p, PRI[p]); s.setAttribute('aria-label', '등급 ' + PRI[p]); return s;
  }
  function ownTxt(r) {
    if (r.stage === 'done') return '끝남';
    if (r.stage === 'etc') return '대기 · ' + OWN[r.owner] + ' 차례';
    return OWN[r.owner] + (r.stage === 'stuck' ? ' · 멈춤 의심' : '');
  }

  function drawTop(rootEl, rows, now, fallback) {
    var box = q(rootEl, 'wtop'); if (!box) return;
    clear(box);
    if (fallback) box.appendChild(el('div', 'wband', '서버 준비 전 — 서버 새 칸을 읽지 못해 차례·우선순위를 추정합니다.'));
    /* 주군 14:04Z "너무 중복": 지금 하는 작업 두 칸은 카드와 같은 내용이라 그리지 않는다(띠만). 아래는 B.topCards 가 true 일 때만 */
    if (!B.topCards) return;
    var g = el('div', 'wtopg');
    ['lux', 'btc'].forEach(function (p) {
      var r = top(rows, p), c = el('div', 'wtopc' + (r && r.stage === 'stuck' ? ' stuck' : ''));
      c.appendChild(el('div', 'wtoph', PJ[p] + ' 지금 하는 작업'));
      if (!r) { c.appendChild(el('div', 'mut', '지금 하는 일 없음')); g.appendChild(c); return; }
      c.appendChild(el('b', 'wtopt', r.title || '(제목 없음)'));
      var st = ms(r.started_at);   /* 빈 값은 줄째 숨긴다 */
      if (st != null) c.appendChild(el('div', 'mut', '언제부터: ' + new Date(st).toLocaleString('ko-KR') + ' (' + since(Math.max(0, Math.floor((now - st) / MIN))) + ')'));
      if (r.idleMin != null || r.stage === 'stuck') {
        var l = el('div', 'mut', r.idleMin != null ? '마지막 움직임: ' + ago(r.idleMin) : '');
        if (r.stage === 'stuck') l.appendChild(el('b', 'wstk', ' 멈춤 의심'));
        c.appendChild(l);
      }
      g.appendChild(c);
    });
    box.appendChild(g);
  }
  function drawChips(rootEl, cnt, filter) {
    var box = q(rootEl, 'wchips'); if (!box) return;
    clear(box);
    CHIPS.forEach(function (c) {
      var b = el('button', 'wchip' + (c[0] === 'stuck' && cnt.stuck > 0 ? ' bad' : ''));
      b.type = 'button'; b.setAttribute('data-chip', c[0]);
      b.setAttribute('aria-pressed', filter === c[0] ? 'true' : 'false');
      b.appendChild(document.createTextNode(c[1] + ' '));
      if (c[0] === 'done') b.appendChild(el('b', null, '오늘 ' + cnt.doneToday + '·전체 ' + cnt.doneTotal));
      else b.appendChild(el('b', null, String(cnt[c[0]])));
      box.appendChild(b);
    });
    var all = el('button', 'wchip'); all.type = 'button'; all.setAttribute('data-chip', 'all');
    all.setAttribute('aria-pressed', filter ? 'false' : 'true'); all.textContent = '전체';
    box.appendChild(all);
  }
  function drawPf(rootEl, pf) {
    var box = q(rootEl, 'wpf'); if (!box) return;
    clear(box);
    [['all', '전체'], ['lux', 'LUX'], ['btc', 'BTC']].forEach(function (x) {
      var b = el('button', 'wchip', x[1]); b.type = 'button'; b.setAttribute('data-pf', x[0]);
      b.setAttribute('aria-pressed', pf === x[0] ? 'true' : 'false'); box.appendChild(b);
    });
  }
  function drawSum(rootEl, pc) {
    var box = q(rootEl, 'wpsum'); if (!box) return;
    clear(box);
    ['high', 'mid', 'low'].forEach(function (p, i) {
      if (i) box.appendChild(document.createTextNode(' · '));
      var s = prioTag(p); s.textContent = PRI[p] + ' ' + pc[p]; box.appendChild(s);
    });
  }
  function card(r, sel) {
    var done = r.stage === 'done';   /* 끝난 줄은 등급 표시를 하지 않는다 */
    var b = el('button', 'wcard ' + (done ? 'p-done' : 'p-' + r.prio) + (r.stage === 'stuck' ? ' stuck' : ''));
    b.type = 'button'; b.setAttribute('data-id', String(r.id));
    b.setAttribute('aria-pressed', sel ? 'true' : 'false');
    var h = el('div', 'wch'); h.appendChild(el('span', 'wproj', PJ[r.project] || String(r.project || '')));
    h.appendChild(el('b', 'wct', r.title || '(제목 없음)')); b.appendChild(h);
    var m = el('div', 'wcm');
    if (!done) { m.appendChild(prioTag(r.prio)); m.appendChild(document.createTextNode(' · ')); }
    m.appendChild(document.createTextNode(ownTxt(r)));
    b.appendChild(m);
    if (r.idleMin != null) b.appendChild(el('div', 'mut', (done ? '끝난 때 ' : '마지막 움직임 ') + ago(r.idleMin)));
    if (r.stage === 'stuck') { var sw = stuckWhy(r); if (sw) b.appendChild(el('div', 'wsw mut', sw)); }
    if (!done && r.prioWhy) b.appendChild(el('div', 'wwhy mut', r.prioWhy));
    return b;
  }
  /* 그 프로젝트 작업 창(lux_sess_list)의 마지막 움직임(분). 없으면 null */
  function sessMin(project) {
    var s = B.ctx && B.ctx.SS, j = s && s.j;
    if (!j || !Array.isArray(j.rows)) return null;
    var last = null;
    j.rows.forEach(function (x) {
      if (!x || x.project !== project || x.st === 'gone' || !x.act_at) return;
      var t = ms(x.act_at); if (t != null && (last == null || t > last)) last = t;
    });
    if (last == null) return null;
    var nw = B.rnow != null ? B.rnow : now_();
    return Math.max(0, Math.floor((nw - last) / MIN));
  }
  /* 멈춤 의심 까닭 한 줄: 작업 창은 움직이는데 줄 기록만 늦은 것인지, 창도 조용한 것인지 */
  function stuckWhy(r) {
    var m = sessMin(r.project);
    if (m == null) return '';
    if (m <= STUCK_MIN) return '작업 창은 ' + (m < 1 ? '방금' : ago(m) + '에') + ' 움직였습니다 — 이 줄 기록만 늦습니다.';
    return '작업 창도 ' + ago(m) + '부터 조용합니다.';
  }
  function detail(r, data) {
    var d = q(data._root, 'wdet'); if (!d) return null;
    clear(d);
    var done = r.stage === 'done';
    var h = el('div', 'wdh'); h.appendChild(el('span', 'wproj', PJ[r.project] || String(r.project || '')));
    h.appendChild(el('b', 'wdt', r.title || '(제목 없음)'));
    var x0 = el('button', 'g wdx0', '닫기'); x0.type = 'button'; x0.setAttribute('data-close', '1'); x0.setAttribute('aria-label', '상세 닫기');
    h.appendChild(x0); d.appendChild(h);
    var st = ms(r.started_at);
    var rows = [   /* 빈 값(시작 시각 없음 등)은 줄째 뺀다 */
      ['상태', STAT[r.status] || String(r.status || '')],
      ['차례', ownTxt(r) + (r.worker ? ' (' + r.worker + ')' : '')],
      ['멈춤 까닭', r.stage === 'stuck' ? stuckWhy(r) : ''],
      ['시작', st != null ? new Date(st).toLocaleString('ko-KR') : ''],
      [done ? '끝난 때' : '마지막 움직임', r.idleMin != null ? ago(r.idleMin) : '']
    ];
    rows.forEach(function (x) { if (!x[1]) return; var l = el('div', 'wdr'); l.appendChild(el('span', 'mut', x[0] + ' ')); l.appendChild(document.createTextNode(x[1])); d.appendChild(l); });
    if (!done) {   /* 끝난 줄은 등급 줄·등급 바꾸기 없음 */
      var pr = el('div', 'wdr'); pr.appendChild(el('span', 'mut', '등급 ')); pr.appendChild(prioTag(r.prio));
      if (r.prioWhy) pr.appendChild(document.createTextNode(' — ' + r.prioWhy));
      d.appendChild(pr);
      var sl = el('select', 'wsel'); sl.id = 'wpsel'; sl.setAttribute('aria-label', '등급 바꾸기'); sl.setAttribute('data-id', String(r.id));
      [['', '등급 바꾸기…'], ['high', '상'], ['mid', '중'], ['low', '하'], ['auto', '자동']].forEach(function (o) {
        var op = el('option', null, o[1]); op.value = o[0]; sl.appendChild(op);
      });
      if (data.fallback) { sl.disabled = true; sl.title = '서버 준비 전에는 바꿀 수 없습니다'; }
      d.appendChild(sl);
    }
    d.appendChild(el('div', 'wdr mut', '지시·보고 기록'));
    var note = data.notes && data.notes[r.id] != null ? data.notes[r.id] : (r.note != null ? r.note : null);
    var rec = el('div', 'rec');
    if (note == null) rec.textContent = '불러오는 중…';
    else {
      var ls = String(note).split('\n').filter(function (x) { return x.trim(); });
      rec.textContent = ls.length ? ls.join('\n') : '기록 없음';
    }
    d.appendChild(rec);
    var cl = el('button', 'g wdx', '닫기'); cl.type = 'button'; cl.setAttribute('data-close', '1'); d.appendChild(cl);
    return d;
  }

  /* render(el, data): el 안의 #wtop #wchips #wpf #wpsum #wst #wgrid #wdet #wlay 를 그린다.
     data = { rows(원본), now(ms|ISO), done_total?, done_today?, fallback?, filter?, pf?, sel?, notes? }  */
  function render(rootEl, data) {
    rootEl = rootEl || document; data = data || {};
    var now = ms(data.now); if (now == null) now = Date.now();
    B.rnow = now;
    var filter = data.filter !== undefined ? data.filter : B.f;
    var pf = data.pf !== undefined ? data.pf : B.pf;
    var sel = data.sel !== undefined ? data.sel : B.sel;
    var notes = data.notes || B.notes;
    var all = sort(classify(data.rows || [], now));
    var scope = visible(all, null, pf);
    var cnt = counts(scope, { now: now, done_total: pf === 'all' ? data.done_total : null, done_today: pf === 'all' ? data.done_today : null });
    var shown = visible(all, filter, pf);
    var out = { all: all, shown: shown, counts: cnt, prio: prioCounts(scope) };

    drawTop(rootEl, all, now, !!data.fallback);
    drawChips(rootEl, cnt, filter);
    drawPf(rootEl, pf);
    drawSum(rootEl, out.prio);

    var lay = q(rootEl, 'wlay'), grid = q(rootEl, 'wgrid'), det = q(rootEl, 'wdet');
    /* 상세는 카드 격자 밖의 떠 있는 칸(PC: 오른쪽 칸, 휴대폰: 전체 화면 — lux_board.css).
       카드 격자 폭은 상세와 상관없이 그대로라 카드가 좁아지지 않는다. */
    if (det && lay && det.parentNode !== lay) lay.appendChild(det);
    if (grid) {
      clear(grid);
      if (!shown.length) grid.appendChild(el('div', 'mut', '해당하는 줄이 없습니다.'));
      var selRow = null;
      shown.forEach(function (r) {
        var on = sel != null && String(r.id) === String(sel);
        var c = card(r, on); grid.appendChild(c);
        if (on) selRow = r;
      });
      if (selRow && det) {
        var keep = det.hidden ? 0 : det.scrollTop;
        det.hidden = false;
        detail(selRow, { _root: rootEl, fallback: !!data.fallback, notes: notes });
        det.scrollTop = keep;
        if (det.setAttribute) { det.setAttribute('role', 'dialog'); det.setAttribute('aria-label', '작업 상세'); }
        if (lay) lay.classList.add('hasdet');
        if (document.body && document.body.classList) document.body.classList.toggle('wdet-lock', phone());
      } else {
        if (det) { det.hidden = true; clear(det); }
        if (lay) lay.classList.remove('hasdet');
        if (document.body && document.body.classList) document.body.classList.remove('wdet-lock');
      }
    }
    out.selRow = null;
    return out;
  }

  /* ---------- 서버 부르기(admin.html 이 넘긴 함수로만) ---------- */
  function now_() { return Date.now() + (B.off || 0); }
  function redraw() {
    if (!B.last) return null;
    var d = {}; for (var k in B.last) d[k] = B.last[k];
    d.now = now_();
    var out = render(document, d);
    /* 작업 창 칸(admin.html ssDraw)도 같은 줄·같은 걸러보기로 다시 그려 숫자를 맞춘다 */
    if (B.ctx && typeof B.ctx.ssDraw === 'function') try { B.ctx.ssDraw(); } catch (e) { }
    return out;
  }
  function setSt(t) { var s = B.ctx && B.ctx.$ ? B.ctx.$('wst') : document.getElementById('wst'); if (s) s.textContent = t; }
  function toast(t) {
    if (B.ctx && typeof B.ctx.toast === 'function') B.ctx.toast(t);
    else if (typeof root.toast === 'function') root.toast(t);
    else setSt(t);
  }

  async function load() {
    var c = B.ctx; if (!c || B.busy) return; B.busy = true; setSt('불러오는 중…');
    try {
      var j = null, fb = false, t0 = Date.now();
      try {
        j = await c.wsRpc('work_board_list', {});
        if (!j || j.ok !== true || !Array.isArray(j.rows)) throw new Error('모양');
      } catch (e1) {
        /* 서버 새 칸 없음(404·모양 틀림): 옛 work_status_list 둘로 추정 */
        fb = true;
        var rows = [];
        for (var p of ['lux', 'btc']) {
          var x = await c.wsRpc('work_status_list', { p_project: p });
          if (!Array.isArray(x)) throw new Error('모양');
          if (c.WS && c.WS.rows) c.WS.rows[p] = x;
          x.forEach(function (r) { var o = {}; for (var k in r) o[k] = r[k]; o.project = o.project || p; rows.push(o); });
        }
        j = { rows: rows };
      }
      if (!fb && j.now) B.off = new Date(j.now).getTime() - Math.round((t0 + Date.now()) / 2);
      else if (fb) B.off = 0;
      B.last = { rows: j.rows, fallback: fb, done_total: fb ? null : j.done_total, done_today: fb ? null : j.done_today };
      B.fallback = fb; B.at = Date.now(); B.err = '';
      setSt('갱신 ' + new Date().toLocaleTimeString('ko-KR') + ' · ' + j.rows.length + '건' + (fb ? ' · 서버 준비 전' : ''));
    } catch (e) {
      B.err = e && e.name === 'AbortError' ? '시간 초과' : (e && e.message) || String(e);
      setSt('불러오지 못했습니다: ' + B.err);
    } finally { B.busy = false; }
    redraw();
    if (c.ssDraw) try { c.ssDraw(); } catch (e2) { }
    return B.last;
  }

  async function openDet(id) {
    if (B.sel != null && String(B.sel) === String(id)) { B.sel = null; redraw(); return; }
    B.sel = id; redraw();
    if (!B.last || B.last.fallback || B.notes[id] !== undefined || !B.ctx) return;
    B.notes[id] = null;
    try {
      var j = await B.ctx.wsRpc('work_status_get', { p_id: Number(id) });
      B.notes[id] = j && j.ok ? String(j.note == null ? '' : j.note) : '';
    } catch (e) { B.notes[id] = '불러오지 못했습니다'; }
    if (String(B.sel) === String(id)) redraw();
  }
  async function setPrio(id, v) {
    var c = B.ctx; if (!c || !c.admRpc || !v) return;
    var j;
    try { j = await c.admRpc('lux_work_prio_set', { p_id: Number(id), p_prio: v }); }
    catch (e) { j = { ok: false, code: 'net' }; }
    if (j && j.ok) { toast('등급을 바꿨습니다.'); await load(); }
    else { var code = j && (j.err || j.code) || 'net'; toast(c.aerr ? c.aerr(code) : String(code)); redraw(); }
  }

  function bind() {
    document.addEventListener('click', function (e) {
      var t = e.target; if (!t || !t.closest) return;
      var chip = t.closest('#wchips [data-chip]');
      if (chip) { var k = chip.getAttribute('data-chip'); B.f = (k === 'all' || B.f === k) ? null : k; redraw(); return; }
      var pf = t.closest('#wpf [data-pf]');
      if (pf) { B.pf = pf.getAttribute('data-pf'); redraw(); return; }
      if (t.closest('#wre')) { load(); return; }
      if (t.closest('#wdet [data-close]')) { B.sel = null; redraw(); return; }
      var cd = t.closest('#wgrid .wcard'); if (cd) openDet(cd.getAttribute('data-id'));
    });
    document.addEventListener('keydown', function (e) {   /* Esc 로 상세 닫기 */
      if (e.key === 'Escape' && B.sel != null) { B.sel = null; redraw(); }
    });
    document.addEventListener('change', function (e) {
      var s = e.target; if (s && s.id === 'wpsel') { setPrio(s.getAttribute('data-id'), s.value); }
    });
  }
  function secOpen() {
    var s = document.querySelector('.msec[data-sec="work"]'); return !!s && !s.hidden;
  }
  /* admin.html 이 한 번 부른다: LuxBoard.init({$,E,wsRpc,admRpc,aerr,WS,SS,ssDraw,toast?}) */
  function init(ctx) {
    B.ctx = ctx || {};
    if (B.bound) return; B.bound = true;
    bind();
    setInterval(function () { if (!document.hidden && secOpen() && !B.busy && Date.now() - B.at > 300000) load(); }, 10000);
    setInterval(function () { if (!document.hidden && secOpen() && !B.busy) redraw(); }, 60000);
  }
  function show() {
    if (!B.last) { if (B.ctx) load(); } else { redraw(); if (Date.now() - B.at > 300000) load(); }
  }

  root.LuxBoard = {
    init: init, show: show, load: load, redraw: redraw, render: render,
    classify: classify, sort: sort, counts: counts, prioCounts: prioCounts, top: top, visible: visible,
    ownerOf: ownerOf, stage: stage, autoPrio: autoPrio, effPrio: effPrio, ago: ago,
    openDet: openDet, setPrio: setPrio, state: B,
    STUCK_MIN: STUCK_MIN, RAISE_H: RAISE_H
  };
})(typeof window !== 'undefined' ? window : globalThis);
