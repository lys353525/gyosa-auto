/* 교사 자동화 연구소 — 발표·모둠 랜덤 뽑기 UI
   뽑기·순서·모둠 계산은 random-core.js(RandomCore)에 맡기고,
   여기서는 화면·애니메이션·소리·저장만 다룹니다.
   입력한 이름은 브라우저 안에서만 처리하며 서버로 보내지 않습니다. */
(function () {
  'use strict';

  var RC = typeof globalThis !== 'undefined' ? globalThis.RandomCore : window.RandomCore;
  if (!RC) return;

  var STORE_KEY = 'gyosalab.randomPicker.v1';
  var TABS = ['pick', 'order', 'group'];
  var STAGE_IDS = { pick: 'rpPickStage', order: 'rpOrderStage', group: 'rpGroupStage' };
  var PRESENT_BTN_IDS = { pick: 'rpPickPresentBtn', order: 'rpOrderPresentBtn', group: 'rpGroupPresentBtn' };

  function $(id) { return document.getElementById(id); }
  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined && text !== null) n.textContent = text;
    return n;
  }
  function clear(node) { while (node && node.firstChild) node.removeChild(node.firstChild); }
  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function fmtTime(ts) { var d = new Date(ts); return pad2(d.getHours()) + ':' + pad2(d.getMinutes()); }
  function fmtDate(d) { return d.getFullYear() + '. ' + (d.getMonth() + 1) + '. ' + d.getDate() + '.'; }
  function stampYmd(d) { return '' + d.getFullYear() + pad2(d.getMonth() + 1) + pad2(d.getDate()); }
  function prefersReduced() {
    return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  }

  /* ---------- 토스트 · 복사 · 알림 ---------- */
  var toastTimer = null;
  function announce(msg) {
    var live = $('live');
    if (live) live.textContent = msg || '';
  }
  function toast(msg) {
    var t = $('toast');
    if (t) {
      t.textContent = msg;
      t.classList.add('is-on');
      if (toastTimer) clearTimeout(toastTimer);
      toastTimer = setTimeout(function () { t.classList.remove('is-on'); }, 2400);
    }
    announce(msg);
  }
  function fallbackCopy(text, done) {
    var ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.top = '-1000px';
    ta.style.left = '0';
    document.body.appendChild(ta);
    ta.focus();
    ta.select();
    var ok = false;
    try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
    document.body.removeChild(ta);
    if (ok) done(); else toast('복사에 실패했어요. 내용을 길게 눌러 복사해 주세요.');
  }
  function copyText(text, okMsg) {
    if (!text) { toast('복사할 내용이 없어요.'); return; }
    var done = function () { toast(okMsg || '복사했어요.'); };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done, function () { fallbackCopy(text, done); });
    } else {
      fallbackCopy(text, done);
    }
  }
  function downloadText(filename, text) {
    try {
      var blob = new Blob(['\ufeff' + text], { type: 'text/plain;charset=utf-8' });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
    } catch (e) {
      toast('텍스트 파일을 만들지 못했어요. [복사]를 이용해 주세요.');
    }
  }

  /* ---------- 상태 ---------- */
  var state = {
    items: [],
    byKey: {},
    sig: '',
    excluded: {},
    tab: 'pick',
    count: 1,
    noRepeat: true,
    sound: false,
    history: [],          // [{ at, items: [{key, name}] }]
    order: [],            // [key]
    orderTitle: '발표 순서',
    groupMode: 'count',
    groupCount: 6,
    groupSize: 5,
    balance: 'random',
    groups: [],           // [[key]]
    sel: null,            // { g, m }
    present: null,        // 'pick' | 'order' | 'group' | null
    prevScroll: 0,
    rolling: false,
    rollTimer: null,
    rollStopTimer: null
  };

  function activeList() { return RC.activeItems(state.items, state.excluded); }
  function nameOfKey(k) { return state.byKey[k] ? state.byKey[k].name : (k || ''); }
  function byKeyMap() {
    var m = {};
    state.items.forEach(function (it) { m[it.key] = it; });
    return m;
  }
  function pickedKeySet() {
    var s = {};
    state.history.forEach(function (b) { b.items.forEach(function (it) { s[it.key] = true; }); });
    return s;
  }
  function pickPool() {
    var active = activeList();
    if (!state.noRepeat) return active;
    var picked = pickedKeySet();
    return active.filter(function (it) { return !picked[it.key]; });
  }
  function orderItems() {
    return state.order.map(function (k) { return state.byKey[k]; }).filter(Boolean);
  }
  function resolvedGroups() {
    return state.groups.map(function (g) {
      return g.map(function (k) { return state.byKey[k]; }).filter(Boolean);
    }).filter(function (g) { return g.length > 0; });
  }

  /* ======================================================================
     명단 → 순서·모둠 동기화
     ====================================================================== */
  function buildGroups() {
    var active = activeList();
    var res = RC.makeGroups(active, {
      mode: state.groupMode,
      value: state.groupMode === 'size' ? state.groupSize : state.groupCount,
      balance: state.balance
    });
    state.groups = res.groups.map(function (g) {
      return g.map(function (it) { return it.key; });
    });
    state.sel = null;
  }

  function syncGroups() {
    var active = activeList();
    var activeMap = {};
    active.forEach(function (it) { activeMap[it.key] = true; });
    var gs = (state.groups || []).map(function (g) {
      return g.filter(function (k) { return activeMap[k]; });
    }).filter(function (g) { return g.length > 0; });

    // 명단이 크게 바뀌어 필요한 모둠 수가 달라졌으면(예: 이름을 한 줄씩 입력하는 중) 새로 짠다
    var planned = RC.planGroupCount(active.length, state.groupMode,
      state.groupMode === 'size' ? state.groupSize : state.groupCount);
    if (!active.length) { state.groups = []; return; }
    if (!gs.length || gs.length !== planned) {
      buildGroups();
      return;
    }

    var placed = {};
    gs.forEach(function (g) { g.forEach(function (k) { placed[k] = true; }); });
    var missing = active.filter(function (it) { return !placed[it.key]; }).map(function (it) { return it.key; });
    if (missing.length) {
      RC.shuffle(missing).forEach(function (k) {
        var best = 0;
        for (var i = 1; i < gs.length; i++) if (gs[i].length < gs[best].length) best = i;
        gs[best].push(k);
      });
    }
    state.groups = gs;
  }

  function syncCollections() {
    var valid = {};
    state.items.forEach(function (it) { valid[it.key] = true; });

    // 뽑기 기록 — 명단에서 사라진 사람은 기록에서도 뺀다
    state.history = state.history.map(function (b) {
      return { at: b.at, items: b.items.filter(function (it) { return valid[it.key]; }) };
    }).filter(function (b) { return b.items.length > 0; });

    // 순서 — 남아 있는 사람의 순서는 유지하고, 새로 들어온 사람은 무작위 자리에 끼워 넣는다
    var active = activeList();
    var activeSet = {};
    active.forEach(function (it) { activeSet[it.key] = it.key; });
    var keep = state.order.filter(function (k) { return activeSet[k]; });
    var inKeep = {};
    keep.forEach(function (k) { inKeep[k] = true; });
    var missing = active.filter(function (it) { return !inKeep[it.key]; }).map(function (it) { return it.key; });
    if (missing.length) {
      RC.shuffle(missing).forEach(function (k) {
        var pos = Math.floor(Math.random() * (keep.length + 1));
        keep.splice(pos, 0, k);
      });
    }
    state.order = keep;

    syncGroups();
  }

  /* ======================================================================
     명단 입력
     ====================================================================== */
  function setRosterText(text, silent) {
    var names = $('rpNames');
    if (names && names.value !== text) names.value = text;
    var items = RC.parseNames(text);
    var sig = items.map(function (it) {
      return it.key + '|' + it.name + '|' + (it.gender || '') + '|' + (it.role || '');
    }).join('\n');
    if (sig === state.sig) { renderParsed(); return; }

    cancelRoll();
    state.sig = sig;
    state.items = items;
    state.byKey = byKeyMap();

    var valid = {};
    items.forEach(function (it) { valid[it.key] = true; });
    Object.keys(state.excluded).forEach(function (k) { if (!valid[k]) delete state.excluded[k]; });

    state.sel = null;
    syncCollections();
    renderAll();
    if (!silent) announce('대상 ' + activeList().length + '명으로 바뀌었습니다.');
  }

  /* ======================================================================
     탭
     ====================================================================== */
  function setTab(name, focus) {
    if (TABS.indexOf(name) < 0) return;
    cancelRoll();
    state.tab = name;
    TABS.forEach(function (t) {
      var btn = $('rp-tab-' + t);
      var panel = $('rp-panel-' + t);
      var on = t === name;
      if (btn) {
        btn.classList.toggle('is-on', on);
        btn.setAttribute('aria-selected', on ? 'true' : 'false');
        btn.tabIndex = on ? 0 : -1;
        if (on && focus) btn.focus();
      }
      if (panel) panel.hidden = !on;
    });
    if (state.present && state.present !== name) setPresent(null);
  }

  /* ======================================================================
     렌더링 — 명단
     ====================================================================== */
  function renderParsed() {
    var active = activeList();
    var total = state.items.length;
    var exN = total - active.length;
    var s = RC.summarize(active);
    var bits = [];
    if (total) bits.push('대상 ' + active.length + '명');
    else bits.push('명단이 비었어요');
    if (exN) bits.push('제외 ' + exN + '명');
    if (total) {
      if (s.male || s.female) bits.push('남 ' + s.male + ' · 여 ' + s.female);
      if (s.roleKinds) bits.push('역할 ' + s.roleKinds + '종');
    }
    var node = $('rpParsed');
    if (node) node.textContent = bits.join(' · ');
    var badge = $('rpCount');
    if (badge) badge.textContent = active.length + '명';
  }

  function renderRoster() {
    var chips = $('rpChips');
    clear(chips);
    state.items.forEach(function (it) {
      var off = !!state.excluded[it.key];
      var b = el('button', 'rp-chip' + (off ? ' is-off' : ''), it.name);
      b.type = 'button';
      b.setAttribute('data-key', it.key);
      b.setAttribute('aria-pressed', off ? 'true' : 'false');
      b.title = off ? '제외됨 — 누르면 다시 포함' : '누르면 빼기';
      chips.appendChild(b);
    });
    if (!state.items.length) {
      chips.appendChild(el('span', 'rp-empty', '명단을 넣으면 여기에 이름이 나와요.'));
    }
    renderParsed();
  }

  function focusChip(key) {
    var chips = $('rpChips');
    if (!chips) return;
    var btns = chips.querySelectorAll('.rp-chip');
    for (var i = 0; i < btns.length; i++) {
      if (btns[i].getAttribute('data-key') === key) { btns[i].focus(); return; }
    }
  }

  /* ======================================================================
     렌더링 — ① 발표자 뽑기
     ====================================================================== */
  function paintPick(node, items) {
    clear(node);
    if (!items || !items.length) {
      node.classList.remove('is-multi');
      node.textContent = '준비됐어요';
      return;
    }
    if (items.length === 1) {
      node.classList.remove('is-multi');
      node.textContent = items[0].name;
    } else {
      node.classList.add('is-multi');
      items.forEach(function (it) { node.appendChild(el('span', 'rp-pick-item', it.name)); });
    }
  }

  function renderPick() {
    if (state.rolling) return;
    var active = activeList();
    var pool = pickPool();
    var picked = pickedKeySet();
    var pickedCount = active.filter(function (it) { return picked[it.key]; }).length;

    var result = $('rpPickResult');
    var kicker = $('rpPickKicker');
    var sub = $('rpPickSub');
    var last = state.history.length ? state.history[state.history.length - 1] : null;

    if (last) {
      kicker.textContent = state.history.length + '번째 뽑기 결과';
      paintPick(result, last.items);
      if (!active.length) sub.textContent = '대상이 없어요. 명단을 확인해 주세요.';
      else if (pool.length === 0) sub.textContent = '남은 대상 0명 · 모두 뽑았어요. [기록 초기화]로 다시 시작해요.';
      else sub.textContent = '남은 대상 ' + pool.length + '명' + (pickedCount ? ' · 이미 뽑힌 ' + pickedCount + '명' : '');
    } else if (active.length) {
      kicker.textContent = '누가 발표할까요?';
      result.classList.remove('is-multi');
      result.textContent = '준비됐어요';
      sub.textContent = '대상 ' + active.length + '명 · [뽑기]를 누르거나 결과를 눌러요';
    } else {
      kicker.textContent = '대상을 먼저 넣어 주세요';
      result.classList.remove('is-multi');
      result.textContent = '명단이 비었어요';
      sub.textContent = '명단에 이름을 넣거나 [번호로 채우기]를 눌러요';
    }
  }

  function renderHistory() {
    var list = $('rpHistList');
    clear(list);
    var n = state.history.length;
    $('rpHistCount').textContent = n + '회';
    $('rpHistEmpty').hidden = n > 0;
    list.hidden = n === 0;
    state.history.forEach(function (b, i) {
      var li = el('li', 'rp-hist-item');
      li.appendChild(el('span', 'rp-hist-idx', (i + 1) + '회'));
      li.appendChild(el('span', 'rp-hist-names', b.items.map(function (it) { return it.name; }).join(', ')));
      li.appendChild(el('span', 'rp-hist-time', fmtTime(b.at)));
      list.appendChild(li);
    });
  }

  /* ======================================================================
     렌더링 — ② 순서 정하기
     ====================================================================== */
  function renderOrder() {
    var ol = $('rpOrderList');
    clear(ol);
    var by = state.byKey;
    var keys = state.order.filter(function (k) { return by[k]; });
    ol.classList.toggle('is-compact', keys.length > 24);
    $('rpOrderEmpty').hidden = keys.length > 0;
    ol.hidden = keys.length === 0;
    keys.forEach(function (k, i) {
      var li = el('li', 'rp-o-item');
      li.appendChild(el('span', 'rp-o-num', String(i + 1)));
      li.appendChild(el('span', 'rp-o-name', by[k].name));
      ol.appendChild(li);
    });
    $('rpOrderKicker').textContent = keys.length ? '전체 ' + keys.length + '명 순서 — 마음에 안 들면 다시 섞어요' : '순서';
    var title = state.orderTitle || '발표 순서';
    $('rpOrderPrintTitle').textContent = title;
    var pb = $('rpOrderPbTitle');
    if (pb) pb.textContent = title;
  }

  /* ======================================================================
     렌더링 — ③ 모둠 편성
     ====================================================================== */
  function updateBalanceHint() {
    var hint = $('rpBalanceHint');
    if (!hint) return;
    var s = RC.summarize(activeList());
    if (state.balance === 'gender') {
      if (s.male + s.female === 0) {
        hint.textContent = '남/여 태그가 없어요. 이름 뒤에 남·여를 붙이거나(예: 김민준 남) 단순 랜덤을 쓰세요.';
      } else {
        hint.textContent = '남 ' + s.male + '명 · 여 ' + s.female + '명' + (s.untagged ? ' · 태그 없음 ' + s.untagged + '명' : '') + ' — 모둠마다 고르게 나눠요.';
      }
    } else if (state.balance === 'role') {
      if (!s.roleKinds) {
        hint.textContent = '역할 태그가 없어요. 이름에 :역할을 붙여 보세요(예: 박도윤:기록).';
      } else {
        var parts = Object.keys(s.roles).map(function (r) { return r + ' ' + s.roles[r]; });
        hint.textContent = '역할 ' + s.roleKinds + '종 — ' + parts.join(' · ') + (s.untagged ? ' · 태그 없음 ' + s.untagged + '명' : '') + ' — 모둠마다 역할을 고르게 나눠요.';
      }
    } else {
      hint.textContent = '태그와 상관없이 무작위로 나눠요.';
    }
  }

  function updateGroupSummary() {
    var sum = $('rpGroupSummary');
    if (!sum) return;
    var n = activeList().length;
    if (!n) { sum.textContent = '대상이 없어요.'; return; }
    var val = state.groupMode === 'size' ? state.groupSize : state.groupCount;
    var g = RC.planGroupCount(n, state.groupMode, val);
    var sizes = RC.groupSizes(n, g);
    var first = sizes[0];
    var same = sizes.every(function (v) { return v === first; });
    var sizeTxt = same ? ('한 모둠 ' + first + '명') : ('모둠별 ' + sizes.join('·') + '명');
    sum.textContent = n + '명 → ' + g + '모둠 · ' + sizeTxt + ' (인원 고르게)';
  }

  function renderGroups() {
    var wrap = $('rpGroups');
    clear(wrap);
    var by = state.byKey;
    var gs = state.groups.map(function (g) {
      return g.filter(function (k) { return by[k]; });
    });
    var hasAny = gs.some(function (g) { return g.length > 0; });
    $('rpGroupsEmpty').hidden = hasAny;
    wrap.hidden = !hasAny;

    gs.forEach(function (g, gi) {
      if (!g.length) return;
      var box = el('div', 'rp-group');
      box.setAttribute('data-g', String(gi));
      var head = el('div', 'rp-g-head');
      var h3 = el('h3', 'rp-g-name');
      h3.appendChild(el('span', 'rp-g-badge', String(gi + 1)));
      h3.appendChild(document.createTextNode('모둠'));
      head.appendChild(h3);
      head.appendChild(el('span', 'rp-g-count', g.length + '명'));
      box.appendChild(head);

      var members = el('div', 'rp-g-members');
      g.forEach(function (k, mi) {
        var it = by[k];
        var b = el('button', 'rp-member');
        b.type = 'button';
        b.setAttribute('data-g', String(gi));
        b.setAttribute('data-m', String(mi));
        b.setAttribute('draggable', 'true');
        var isSel = !!(state.sel && state.sel.g === gi && state.sel.m === mi);
        if (isSel) b.classList.add('is-sel');
        b.setAttribute('aria-pressed', isSel ? 'true' : 'false');
        b.appendChild(el('span', 'rp-m-name', it.name));
        var tags = [];
        if (it.gender) tags.push(it.gender === 'M' ? '남' : '여');
        if (it.role) tags.push(it.role);
        if (tags.length) {
          var tagWrap = el('span', 'rp-m-tags');
          tags.forEach(function (t) { tagWrap.appendChild(el('span', 'rp-m-tag', t)); });
          b.appendChild(tagWrap);
        }
        members.appendChild(b);
      });
      box.appendChild(members);
      wrap.appendChild(box);
    });
  }

  function renderAll() {
    renderRoster();
    renderPick();
    renderHistory();
    renderOrder();
    renderGroups();
    updateGroupSummary();
    updateBalanceHint();
  }

  /* ======================================================================
     소리 (Web Audio API — [소리 켜기]를 누른 뒤에만)
     ====================================================================== */
  var audioCtx = null;
  function ac() {
    var Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return null;
    if (!audioCtx) { try { audioCtx = new Ctx(); } catch (e) { audioCtx = null; } }
    if (audioCtx && audioCtx.state === 'suspended' && audioCtx.resume) {
      try { audioCtx.resume(); } catch (e) {}
    }
    return audioCtx;
  }
  function beep(freq, start, dur, gainVal, type) {
    var ctx = ac();
    if (!ctx) return;
    try {
      var osc = ctx.createOscillator();
      var g = ctx.createGain();
      osc.type = type || 'sine';
      osc.frequency.value = freq;
      var t0 = ctx.currentTime + (start || 0);
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(gainVal, t0 + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(t0);
      osc.stop(t0 + dur + 0.03);
    } catch (e) {}
  }
  function playTick() {
    if (!state.sound) return;
    beep(880, 0, 0.035, 0.035, 'triangle');
  }
  function playWin() {
    if (!state.sound) return;
    beep(523.25, 0, 0.12, 0.08, 'sine');
    beep(659.25, 0.09, 0.12, 0.08, 'sine');
    beep(783.99, 0.18, 0.16, 0.09, 'sine');
    beep(1046.5, 0.28, 0.24, 0.09, 'sine');
  }
  function setSound(on) {
    state.sound = !!on;
    var btn = $('rpSoundBtn');
    if (btn) {
      btn.textContent = state.sound ? '소리 끄기' : '소리 켜기';
      btn.setAttribute('aria-pressed', state.sound ? 'true' : 'false');
    }
    if (state.sound) {
      playWin();
      toast('소리를 켰어요. 뽑을 때 틱·당첨 효과음이 나요.');
    } else {
      toast('소리를 껐어요.');
    }
  }

  /* ======================================================================
     ① 발표자 뽑기 — 롤링
     ====================================================================== */
  function cancelRoll() {
    if (state.rollTimer) { clearInterval(state.rollTimer); state.rollTimer = null; }
    if (state.rollStopTimer) { clearTimeout(state.rollStopTimer); state.rollStopTimer = null; }
    if (!state.rolling) return;
    state.rolling = false;
    var result = $('rpPickResult');
    if (result) {
      result.classList.remove('is-rolling');
      result.setAttribute('aria-live', 'polite');
    }
    var btn = $('rpDrawBtn');
    if (btn) {
      btn.textContent = '뽑기';
      btn.classList.remove('is-stop');
      btn.setAttribute('aria-pressed', 'false');
    }
  }

  function startRoll() {
    if (state.rolling) { stopRoll(); return; }
    var active = activeList();
    if (!active.length) { toast('뽑을 대상이 없어요. 명단을 확인해 주세요.'); return; }
    var pool = pickPool();
    if (!pool.length) { toast('모두 뽑았어요. [기록 초기화]를 누르면 다시 뽑을 수 있어요.'); return; }

    state.rolling = true;
    var btn = $('rpDrawBtn');
    btn.textContent = '정지';
    btn.classList.add('is-stop');
    btn.setAttribute('aria-pressed', 'true');
    var result = $('rpPickResult');
    result.setAttribute('aria-live', 'off');
    result.classList.add('is-rolling');
    $('rpPickKicker').textContent = '뽑는 중…';
    $('rpPickSub').textContent = '스페이스바를 누르거나 결과를 누르면 바로 멈춰요';

    var k = Math.min(state.count, pool.length);
    var reduced = prefersReduced();
    var duration = reduced ? 350 : 1500;
    var tickMs = reduced ? 120 : 70;
    var tickCount = 0;

    paintPick(result, RC.pickFrom(pool, k));
    state.rollTimer = setInterval(function () {
      paintPick(result, RC.pickFrom(pool, k));
      tickCount++;
      if (tickCount % 2 === 0) playTick();
    }, tickMs);
    state.rollStopTimer = setTimeout(function () { stopRoll(); }, duration);
    announce('뽑는 중입니다.');
  }

  function stopRoll() {
    if (!state.rolling) return;
    state.rolling = false;
    if (state.rollTimer) { clearInterval(state.rollTimer); state.rollTimer = null; }
    if (state.rollStopTimer) { clearTimeout(state.rollStopTimer); state.rollStopTimer = null; }
    var result = $('rpPickResult');
    result.classList.remove('is-rolling');
    result.setAttribute('aria-live', 'polite');
    var btn = $('rpDrawBtn');
    btn.textContent = '뽑기';
    btn.classList.remove('is-stop');
    btn.setAttribute('aria-pressed', 'false');

    var pool = pickPool();
    if (!pool.length) { renderPick(); return; }
    var k = Math.min(state.count, pool.length);
    var picked = RC.pickFrom(pool, k);
    state.history.push({
      at: Date.now(),
      items: picked.map(function (it) { return { key: it.key, name: it.name }; })
    });
    playWin();
    renderPick();
    renderHistory();
    announce(picked.map(function (it) { return it.name; }).join(', ') + ' 뽑았습니다.');
    if (k < state.count) toast('남은 대상이 ' + pool.length + '명이라 ' + k + '명만 뽑았어요.');
  }

  /* ======================================================================
     ② 순서 · ③ 모둠 동작
     ====================================================================== */
  function shuffleOrder() {
    var active = activeList();
    state.order = RC.shuffle(active.map(function (it) { return it.key; }));
    renderOrder();
    if (active.length) toast(active.length + '명의 순서를 새로 섞었어요.');
    else toast('섞을 대상이 없어요.');
  }

  function copyOrder() {
    var text = RC.orderToText(orderItems());
    copyText(text, '발표 순서를 복사했어요.');
  }

  function saveOrderTxt() {
    var items = orderItems();
    if (!items.length) { toast('저장할 순서가 없어요.'); return; }
    var d = new Date();
    var text = (state.orderTitle || '발표 순서') + '\n' + fmtDate(d) + '\n\n' + RC.orderToText(items) + '\n';
    downloadText('발표순서-' + stampYmd(d) + '.txt', text);
    toast('텍스트 파일로 내려받았어요.');
  }

  function buildGroupsAndRender(announceMsg) {
    buildGroups();
    renderGroups();
    updateGroupSummary();
    updateBalanceHint();
    if (announceMsg) toast(announceMsg);
  }

  function copyGroups() {
    var gs = resolvedGroups();
    if (!gs.length) { toast('복사할 모둠이 없어요.'); return; }
    copyText(RC.groupsToText(gs), '모둠 편성 결과를 복사했어요.');
  }

  function onBuildGroups() {
    if (!activeList().length) { toast('모둠을 짤 대상이 없어요. 명단을 확인해 주세요.'); return; }
    buildGroupsAndRender('모둠을 새로 짰어요.');
  }

  function printView(mode) {
    var d = new Date();
    if (mode === 'pick') {
      $('rpPickPrintTitle').textContent = '발표자 뽑기 기록';
      $('rpPickPrintDate').textContent = fmtDate(d) + ' · 뽑기 ' + state.history.length + '회';
    } else if (mode === 'order') {
      $('rpOrderPrintTitle').textContent = state.orderTitle || '발표 순서';
      $('rpOrderPrintDate').textContent = fmtDate(d) + ' · ' + orderItems().length + '명';
    } else {
      $('rpGroupPrintTitle').textContent = '모둠 편성표';
      $('rpGroupPrintDate').textContent = fmtDate(d) + ' · ' + resolvedGroups().length + '모둠 · ' + activeList().length + '명';
    }
    window.print();
  }

  /* ---------- 모둠 구성원 선택·맞바꾸기 ---------- */
  function memberPos(node) {
    return {
      g: parseInt(node.getAttribute('data-g'), 10),
      m: parseInt(node.getAttribute('data-m'), 10)
    };
  }

  function onMemberClick(ev) {
    var node = ev.target.closest ? ev.target.closest('.rp-member') : null;
    if (!node) return;
    var pos = memberPos(node);
    if (!state.sel) {
      state.sel = pos;
      renderGroups();
      announce(nameOfKey(state.groups[pos.g][pos.m]) + ' 선택. 바꿀 학생을 누르세요.');
      return;
    }
    if (state.sel.g === pos.g && state.sel.m === pos.m) {
      state.sel = null;
      renderGroups();
      return;
    }
    var a = state.sel;
    var keyA = state.groups[a.g] ? state.groups[a.g][a.m] : null;
    var keyB = state.groups[pos.g] ? state.groups[pos.g][pos.m] : null;
    state.groups = RC.swapMembers(state.groups, a, pos);
    state.sel = null;
    renderGroups();
    toast(nameOfKey(keyA) + ' ↔ ' + nameOfKey(keyB) + ' 자리를 바꿨어요.');
  }

  var dragFrom = null;
  function clearDragMarks() {
    var marks = document.querySelectorAll('.rp-member.is-drag');
    for (var i = 0; i < marks.length; i++) marks[i].classList.remove('is-drag');
    var drops = document.querySelectorAll('.rp-group.is-drop');
    for (var j = 0; j < drops.length; j++) drops[j].classList.remove('is-drop');
  }

  function onDragStart(ev) {
    var node = ev.target.closest ? ev.target.closest('.rp-member') : null;
    if (!node) return;
    dragFrom = memberPos(node);
    node.classList.add('is-drag');
    if (ev.dataTransfer) {
      ev.dataTransfer.effectAllowed = 'move';
      try { ev.dataTransfer.setData('text/plain', dragFrom.g + ':' + dragFrom.m); } catch (e) {}
    }
  }

  function onDragOver(ev) {
    if (!dragFrom) return;
    var grp = ev.target.closest ? ev.target.closest('.rp-group') : null;
    if (!grp) return;
    ev.preventDefault();
    if (ev.dataTransfer) ev.dataTransfer.dropEffect = 'move';
    var drops = document.querySelectorAll('.rp-group.is-drop');
    for (var i = 0; i < drops.length; i++) if (drops[i] !== grp) drops[i].classList.remove('is-drop');
    grp.classList.add('is-drop');
  }

  function onDrop(ev) {
    if (!dragFrom) return;
    ev.preventDefault();
    var from = dragFrom;
    dragFrom = null;
    clearDragMarks();

    var member = ev.target.closest ? ev.target.closest('.rp-member') : null;
    var grp = ev.target.closest ? ev.target.closest('.rp-group') : null;
    if (member) {
      var to = memberPos(member);
      if (to.g === from.g && to.m === from.m) return;
      var keyA = state.groups[from.g] ? state.groups[from.g][from.m] : null;
      var keyB = state.groups[to.g] ? state.groups[to.g][to.m] : null;
      state.groups = RC.swapMembers(state.groups, from, to);
      state.sel = null;
      renderGroups();
      toast(nameOfKey(keyA) + ' ↔ ' + nameOfKey(keyB) + ' 자리를 바꿨어요.');
      return;
    }
    if (grp) {
      var gi = parseInt(grp.getAttribute('data-g'), 10);
      if (isNaN(gi) || gi === from.g) return;
      if ((state.groups[from.g] || []).length <= 1) {
        toast('모둠에 최소 1명은 남겨 두세요.');
        return;
      }
      var moved = state.groups[from.g][from.m];
      state.groups = RC.moveMember(state.groups, from, gi);
      state.sel = null;
      renderGroups();
      toast(nameOfKey(moved) + '을(를) ' + (gi + 1) + '모둠으로 옮겼어요.');
    }
  }

  /* ======================================================================
     크게 보기 (교실 TV·전자칠판 · Fullscreen API + 오버레이)
     ====================================================================== */
  function setPresent(mode, fromEvent) {
    if (state.present === mode) mode = null;
    if (!state.present && mode) {
      state.prevScroll = window.scrollY || window.pageYOffset || 0;
    }
    if (state.present) {
      var oldStage = $(STAGE_IDS[state.present]);
      if (oldStage) oldStage.classList.remove('is-present');
      var oldBtn = $(PRESENT_BTN_IDS[state.present]);
      if (oldBtn) {
        oldBtn.textContent = '크게 보기';
        oldBtn.setAttribute('aria-pressed', 'false');
      }
    }
    state.present = mode;
    document.body.classList.toggle('rp-present', !!mode);
    document.documentElement.classList.toggle('rp-present', !!mode);

    if (mode) {
      var stage = $(STAGE_IDS[mode]);
      if (stage) {
        stage.classList.add('is-present');
        stage.scrollTop = 0;
      }
      if (state.rolling) {
        // 뽑기 중에 크게 보기로 들어가면 결과는 그대로 두고 흐름만 이어 간다
      }
      var btn = $(PRESENT_BTN_IDS[mode]);
      if (btn) {
        btn.textContent = '크게 보기 종료';
        btn.setAttribute('aria-pressed', 'true');
      }
      if (!fromEvent && document.documentElement.requestFullscreen && !document.fullscreenElement) {
        try {
          var p = document.documentElement.requestFullscreen();
          if (p && typeof p.catch === 'function') p.catch(function () {});
        } catch (e) { /* 전체화면을 못 켜도 화면 가득 보기는 동작 */ }
      }
      // 전체화면으로 커지며 포커스가 버튼을 따라 아래로 스크롤되는 것을 막는다
      window.scrollTo(0, 0);
      setTimeout(function () {
        if (state.present && state.present === mode) { stage.scrollTop = 0; window.scrollTo(0, 0); }
      }, 60);
      announce('크게 보기로 전환했습니다. Esc 로 나옵니다.');
    } else {
      if (!fromEvent && document.fullscreenElement && document.exitFullscreen) {
        try {
          var q = document.exitFullscreen();
          if (q && typeof q.catch === 'function') q.catch(function () {});
        } catch (e) {}
      }
      var back = state.prevScroll;
      setTimeout(function () {
        if (!state.present) window.scrollTo(0, back || 0);
      }, 60);
      if (!fromEvent) announce('크게 보기를 종료했습니다.');
    }
  }

  /* ======================================================================
     저장 (localStorage)
     ====================================================================== */
  function readStore() {
    try {
      var raw = window.localStorage.getItem(STORE_KEY);
      if (!raw) return null;
      var o = JSON.parse(raw);
      if (!o || typeof o.text !== 'string') return null;
      return o;
    } catch (e) { return null; }
  }
  function writeStore(obj) {
    try { window.localStorage.setItem(STORE_KEY, JSON.stringify(obj)); return true; }
    catch (e) { return false; }
  }
  function applyOptions(o) {
    state.excluded = {};
    (Array.isArray(o.excluded) ? o.excluded : []).forEach(function (k) { state.excluded[k] = true; });
    if (o.count >= 1 && o.count <= 5) state.count = parseInt(o.count, 10);
    if (typeof o.noRepeat === 'boolean') state.noRepeat = o.noRepeat;
    if (o.groupMode === 'size' || o.groupMode === 'count') state.groupMode = o.groupMode;
    if (o.groupCount >= 2 && o.groupCount <= 10) state.groupCount = parseInt(o.groupCount, 10);
    if (o.groupSize >= 2 && o.groupSize <= 20) state.groupSize = parseInt(o.groupSize, 10);
    if (o.balance === 'gender' || o.balance === 'role' || o.balance === 'random') state.balance = o.balance;
    if (typeof o.orderTitle === 'string' && o.orderTitle.trim()) state.orderTitle = o.orderTitle.trim().slice(0, 30);
  }
  function saveStore() {
    var ex = Object.keys(state.excluded).filter(function (k) { return state.excluded[k]; });
    var ok = writeStore({
      v: 1,
      text: $('rpNames').value,
      excluded: ex,
      count: state.count,
      noRepeat: state.noRepeat,
      groupMode: state.groupMode,
      groupCount: state.groupCount,
      groupSize: state.groupSize,
      balance: state.balance,
      orderTitle: state.orderTitle,
      savedAt: Date.now()
    });
    if (ok) toast('이 브라우저에 저장했어요. 다음에 열면 그대로 불러와요.');
    else toast('저장하지 못했어요. 브라우저 저장 공간이 막혀 있을 수 있어요.');
  }
  function loadStore(manual) {
    var o = readStore();
    if (!o) {
      if (manual) toast('저장된 명단이 없어요. [브라우저에 저장]을 먼저 눌러 주세요.');
      return false;
    }
    applyOptions(o);
    syncControls();
    state.groups = [];
    state.history = [];
    state.order = [];
    state.sig = '';
    setRosterText(o.text, true);
    if (manual) toast('저장해 둔 명단과 설정을 불러왔어요.');
    return true;
  }
  function deleteStore() {
    try { window.localStorage.removeItem(STORE_KEY); } catch (e) {}
    toast('이 브라우저에 저장된 명단을 지웠어요.');
  }

  /* ======================================================================
     컨트롤 상태 반영
     ====================================================================== */
  function setSeg(containerId, attr, value) {
    var box = $(containerId);
    if (!box) return;
    var btns = box.querySelectorAll('.seg-btn');
    for (var i = 0; i < btns.length; i++) {
      var on = btns[i].getAttribute(attr) === String(value);
      btns[i].classList.toggle('is-on', on);
      btns[i].setAttribute('aria-pressed', on ? 'true' : 'false');
    }
  }

  function syncControls() {
    setSeg('rpCountSeg', 'data-count', state.count);
    var nr = $('rpNoRepeat');
    if (nr) nr.checked = state.noRepeat;
    var sb = $('rpSoundBtn');
    if (sb) {
      sb.textContent = state.sound ? '소리 끄기' : '소리 켜기';
      sb.setAttribute('aria-pressed', state.sound ? 'true' : 'false');
    }
    var ot = $('rpOrderTitle');
    if (ot) ot.value = state.orderTitle;

    setSeg('rpGroupModeSeg', 'data-gmode', state.groupMode);
    var inp = $('rpGroupValue');
    if (inp) {
      inp.value = state.groupMode === 'size' ? state.groupSize : state.groupCount;
      inp.min = '2';
      inp.max = state.groupMode === 'size' ? String(RC.GROUP_MAX_SIZE) : String(RC.GROUP_MAX_COUNT);
    }
    var lbl = $('rpGroupValueLabel');
    if (lbl) lbl.textContent = state.groupMode === 'size' ? '모둠당 인원' : '모둠 수';
    var unit = $('rpGroupValueUnit');
    if (unit) unit.textContent = state.groupMode === 'size' ? '명' : '모둠';
    setSeg('rpBalanceSeg', 'data-balance', state.balance);
  }

  /* ======================================================================
     이벤트
     ====================================================================== */
  function bindEvents() {
    /* 탭 */
    TABS.forEach(function (t) {
      var btn = $('rp-tab-' + t);
      if (!btn) return;
      btn.addEventListener('click', function () { setTab(t); });
      btn.addEventListener('keydown', function (ev) {
        var idx = TABS.indexOf(t);
        var next = -1;
        if (ev.key === 'ArrowRight' || ev.key === 'ArrowDown') next = (idx + 1) % TABS.length;
        if (ev.key === 'ArrowLeft' || ev.key === 'ArrowUp') next = (idx - 1 + TABS.length) % TABS.length;
        if (ev.key === 'Home') next = 0;
        if (ev.key === 'End') next = TABS.length - 1;
        if (next >= 0) { ev.preventDefault(); setTab(TABS[next], true); }
      });
    });

    /* 명단 */
    $('rpRangeBtn').addEventListener('click', function () {
      var n = RC.clampInt($('rpRangeN').value, 1, RC.MAX_NUMBER, RC.DEFAULT_NUMBER);
      $('rpRangeN').value = n;
      state.excluded = {};
      state.history = [];
      state.sel = null;
      state.sig = '';
      setRosterText(RC.rangeText(n));
      toast('1번~' + n + '번을 채웠어요.');
    });
    $('rpRangeN').addEventListener('keydown', function (ev) {
      if (ev.key === 'Enter') { ev.preventDefault(); $('rpRangeBtn').click(); }
    });
    $('rpNames').addEventListener('input', function () { setRosterText($('rpNames').value); });
    $('rpChips').addEventListener('click', function (ev) {
      var b = ev.target.closest ? ev.target.closest('.rp-chip') : null;
      if (!b) return;
      var key = b.getAttribute('data-key');
      if (state.excluded[key]) delete state.excluded[key];
      else state.excluded[key] = true;
      cancelRoll();
      state.sel = null;
      syncCollections();
      renderAll();
      focusChip(key);
      announce(nameOfKey(key) + (state.excluded[key] ? ' 제외했습니다.' : ' 다시 포함했습니다.'));
    });
    $('rpSaveBtn').addEventListener('click', saveStore);
    $('rpLoadBtn').addEventListener('click', function () { loadStore(true); });
    $('rpDeleteBtn').addEventListener('click', deleteStore);

    /* ① 발표자 뽑기 */
    $('rpDrawBtn').addEventListener('click', startRoll);
    $('rpPickMain').addEventListener('click', function () {
      if (state.tab !== 'pick' || state.present === 'order' || state.present === 'group') return;
      startRoll();
    });
    $('rpCountSeg').addEventListener('click', function (ev) {
      var b = ev.target.closest ? ev.target.closest('.seg-btn') : null;
      if (!b) return;
      if (state.rolling) { toast('뽑기가 끝난 뒤에 인원을 바꿔 주세요.'); return; }
      state.count = RC.clampInt(b.getAttribute('data-count'), 1, 5, 1);
      setSeg('rpCountSeg', 'data-count', state.count);
    });
    $('rpSoundBtn').addEventListener('click', function () { setSound(!state.sound); });
    $('rpPickPresentBtn').addEventListener('click', function () { setPresent('pick'); });
    $('rpPickExit').addEventListener('click', function () { setPresent(null); });
    $('rpNoRepeat').addEventListener('change', function () {
      state.noRepeat = !!$('rpNoRepeat').checked;
      renderPick();
      toast(state.noRepeat ? '이미 뽑힌 사람은 빼고 뽑아요.' : '이미 뽑힌 사람도 다시 뽑을 수 있어요.');
    });
    $('rpUndoBtn').addEventListener('click', function () {
      if (!state.history.length) { toast('되돌릴 뽑기 기록이 없어요.'); return; }
      var last = state.history.pop();
      renderPick();
      renderHistory();
      toast(last.items.map(function (it) { return it.name; }).join(', ') + ' 뽑기를 되돌렸어요.');
    });
    $('rpResetBtn').addEventListener('click', function () {
      if (!state.history.length) { toast('초기화할 기록이 없어요.'); return; }
      state.history = [];
      renderPick();
      renderHistory();
      toast('뽑기 기록을 초기화했어요. 모두 다시 뽑을 수 있어요.');
    });
    $('rpHistCopyBtn').addEventListener('click', function () {
      if (!state.history.length) { toast('복사할 기록이 없어요.'); return; }
      var lines = state.history.map(function (b, i) {
        return (i + 1) + '회: ' + b.items.map(function (it) { return it.name; }).join(', ') + ' (' + fmtTime(b.at) + ')';
      });
      copyText('발표자 뽑기 기록\n' + lines.join('\n'), '뽑기 기록을 복사했어요.');
    });
    $('rpPickPrintBtn').addEventListener('click', function () { printView('pick'); });

    /* ② 순서 정하기 */
    $('rpOrderTitle').addEventListener('input', function () {
      state.orderTitle = $('rpOrderTitle').value.trim().slice(0, 30) || '발표 순서';
      renderOrder();
    });
    $('rpShuffleBtn').addEventListener('click', shuffleOrder);
    $('rpShuffleBtnTop').addEventListener('click', shuffleOrder);
    $('rpOrderCopyBtn').addEventListener('click', copyOrder);
    $('rpOrderTxtBtn').addEventListener('click', saveOrderTxt);
    $('rpOrderPrintBtn').addEventListener('click', function () { printView('order'); });
    $('rpOrderPresentBtn').addEventListener('click', function () { setPresent('order'); });
    $('rpOrderExit').addEventListener('click', function () { setPresent(null); });

    /* ③ 모둠 편성 */
    $('rpGroupModeSeg').addEventListener('click', function (ev) {
      var b = ev.target.closest ? ev.target.closest('.seg-btn') : null;
      if (!b) return;
      var mode = b.getAttribute('data-gmode');
      if (mode !== 'count' && mode !== 'size') return;
      if (state.groupMode === mode) return;
      state.groupMode = mode;
      syncControls();
      buildGroupsAndRender();
    });
    $('rpGroupValue').addEventListener('input', function () {
      var raw = $('rpGroupValue').value;
      var n = parseInt(raw, 10);
      if (isNaN(n)) return;
      var min = 2;
      var max = state.groupMode === 'size' ? RC.GROUP_MAX_SIZE : RC.GROUP_MAX_COUNT;
      if (n < min || n > max) return; // 범위 밖은 change 에서 보정
      if (state.groupMode === 'size') state.groupSize = n;
      else state.groupCount = n;
      buildGroupsAndRender();
    });
    $('rpGroupValue').addEventListener('change', function () {
      var max = state.groupMode === 'size' ? RC.GROUP_MAX_SIZE : RC.GROUP_MAX_COUNT;
      var fallback = state.groupMode === 'size' ? 5 : 6;
      var n = RC.clampInt($('rpGroupValue').value, 2, max, fallback);
      $('rpGroupValue').value = n;
      if (state.groupMode === 'size') state.groupSize = n;
      else state.groupCount = n;
      buildGroupsAndRender();
    });
    $('rpBalanceSeg').addEventListener('click', function (ev) {
      var b = ev.target.closest ? ev.target.closest('.seg-btn') : null;
      if (!b) return;
      var bal = b.getAttribute('data-balance');
      if (bal !== 'random' && bal !== 'gender' && bal !== 'role') return;
      if (state.balance === bal) return;
      state.balance = bal;
      setSeg('rpBalanceSeg', 'data-balance', state.balance);
      buildGroupsAndRender();
    });
    $('rpGroupBtn').addEventListener('click', onBuildGroups);
    $('rpGroupBtnTop').addEventListener('click', onBuildGroups);
    $('rpGroupCopyBtn').addEventListener('click', copyGroups);
    $('rpGroupPrintBtn').addEventListener('click', function () { printView('group'); });
    $('rpGroupPresentBtn').addEventListener('click', function () { setPresent('group'); });
    $('rpGroupExit').addEventListener('click', function () { setPresent(null); });

    var groupsWrap = $('rpGroups');
    groupsWrap.addEventListener('click', onMemberClick);
    groupsWrap.addEventListener('dragstart', onDragStart);
    groupsWrap.addEventListener('dragover', onDragOver);
    groupsWrap.addEventListener('drop', onDrop);
    groupsWrap.addEventListener('dragend', function () {
      dragFrom = null;
      clearDragMarks();
    });

    /* 전체화면·키보드 */
    document.addEventListener('fullscreenchange', function () {
      if (document.fullscreenElement && state.present) {
        var st = $(STAGE_IDS[state.present]);
        if (st) st.scrollTop = 0;
        window.scrollTo(0, 0);
        return;
      }
      if (!document.fullscreenElement && state.present) setPresent(null, true);
    });
    document.addEventListener('keydown', function (ev) {
      if (ev.key === 'Escape' && state.present) { setPresent(null); return; }
      var isSpace = ev.key === ' ' || ev.key === 'Spacebar' || ev.code === 'Space';
      if (!isSpace) return;
      var t = ev.target;
      var tag = t && t.tagName ? t.tagName.toLowerCase() : '';
      if (tag === 'textarea' || tag === 'input' || tag === 'select' || tag === 'button' ||
          (t && t.isContentEditable)) return;
      if (state.tab !== 'pick') return;
      if (state.present && state.present !== 'pick') return;
      ev.preventDefault();
      startRoll();
    });
  }

  /* ======================================================================
     시작
     ====================================================================== */
  function init() {
    bindEvents();
    syncControls();
    var restored = loadStore(false);
    if (!restored) {
      setRosterText(RC.rangeText(RC.DEFAULT_NUMBER), true);
    }
    renderAll();
    if (restored) toast('이 브라우저에 저장해 둔 명단을 불러왔어요.');
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
}());
