/* 교사 자동화 연구소 — 학급 자리 배치기 (화면)
   seat-core.js 의 SeatCore 를 사용합니다.
   모든 계산은 브라우저 안에서만 하고, 명단을 서버로 보내지 않습니다. */
(function (root) {
  'use strict';

  var Core = root.SeatCore;
  if (!Core) throw new Error('seat-core.js 를 먼저 불러와 주세요.');
  if (typeof document === 'undefined') return;

  var STORE_KEY = 'gyosalab.seat-chart.v1';
  var MAX = 12;

  var state = {
    rows: 4, cols: 6, deskType: Core.DESK_PAIR,
    disabled: {},
    view: Core.VIEW_TEACHER,
    mode: 'swap',
    students: [],
    studentsText: '',
    cross: false,
    pins: [],
    frontKeys: [],
    frontRows: 2,
    separate: [],
    arranged: false,
    placement: {},
    result: null,
    selected: null,
    idleMsg: '',
    className: '',
    date: '',
    present: false
  };

  function $(id) { return document.getElementById(id); }

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (ch) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch];
    });
  }

  var toastTimer = null;
  function toast(msg) {
    var el = $('toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('is-on');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.remove('is-on'); }, 2800);
  }

  function announce(msg) {
    var l = $('live');
    if (l) l.textContent = msg;
  }

  function todayIso() {
    var d = new Date();
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' +
      String(d.getDate()).padStart(2, '0');
  }

  function clampInt(v, min, max, fallback) {
    var n = parseInt(v, 10);
    if (isNaN(n)) return fallback;
    return Math.max(min, Math.min(max, n));
  }

  function byKey() {
    var m = {};
    state.students.forEach(function (s) { m[s.key] = s; });
    return m;
  }

  function buildOpts() {
    return {
      rows: state.rows,
      cols: state.cols,
      deskType: state.deskType,
      disabled: Object.keys(state.disabled),
      students: state.students,
      pins: state.pins.slice(),
      frontKeys: state.frontKeys.slice(),
      frontRows: state.frontRows,
      separate: state.separate.map(function (p) { return [p[0], p[1]]; }),
      cross: state.cross
    };
  }

  function setSeg(segId, attr, val) {
    var seg = $(segId);
    if (!seg) return;
    Array.prototype.forEach.call(seg.querySelectorAll('.seg-btn'), function (b) {
      var on = b.getAttribute(attr) === val;
      b.classList.toggle('is-on', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
  }

  function syncInputs() {
    $('cols').value = state.cols;
    $('rows').value = state.rows;
    $('studentsInput').value = state.studentsText;
    $('crossChk').checked = state.cross;
    $('frontRows').value = state.frontRows;
    $('frontRows').max = state.rows;
    $('className').value = state.className;
    $('chartDate').value = state.date;
    setSeg('deskSeg', 'data-desk', state.deskType);
    setSeg('viewSeg', 'data-view', state.view);
    setSeg('modeSeg', 'data-mode', state.mode);
  }

  /* ======================================================================
     요약·안내 줄
     ====================================================================== */
  function updateStructHint() {
    var seats = state.rows * state.cols;
    var off = Object.keys(state.disabled).length;
    var desks = state.deskType === Core.DESK_PAIR ? Math.ceil(state.cols / 2) * state.rows : seats;
    var text = '전체 ' + seats + '자리 · 책상 ' + desks + '개 (' +
      (state.deskType === Core.DESK_PAIR ? '2인 짝꿍' : '1인 개별') + ')';
    if (off) text += ' · 사용 안 함 ' + off + '자리 → 사용 가능 ' + (seats - off) + '자리';
    if (state.deskType === Core.DESK_PAIR && state.cols % 2 === 1) text += ' · 열이 홀수라 마지막 칸은 1인 책상';
    $('structHint').textContent = text;
  }

  function updateStudentSummary() {
    var st = state.students;
    var el = $('parsedSummary');
    if (!st.length) { el.textContent = '명단이 비어 있습니다. 붙여 넣거나 [샘플 24명 불러오기]를 누르세요.'; return; }
    var m = 0, f = 0;
    st.forEach(function (s) { if (s.gender === 'M') m += 1; else if (s.gender === 'F') f += 1; });
    var enabled = state.rows * state.cols - Object.keys(state.disabled).length;
    var html = '<b>학생 ' + st.length + '명</b>';
    if (m || f) {
      html += ' · 남 ' + m + ' · 여 ' + f;
      var none = st.length - m - f;
      if (none) html += ' · 성별 없음 ' + none;
    }
    html += ' / 사용 가능한 자리 ' + enabled + '개';
    if (st.length > enabled) html += ' <span class="warn-t">— 자리가 ' + (st.length - enabled) + '개 부족해요.</span>';
    el.innerHTML = html;
  }

  function renderCondLists() {
    var bk = byKey();
    $('pinList').innerHTML = state.pins.map(function (p, i) {
      var st = bk[p.key];
      var pos = Core.parseSeatId(p.seatId);
      return '<li class="chip-item"><span>' + esc(st ? st.label : p.key) + ' → ' + (pos.row + 1) + '행 ' + (pos.col + 1) + '열</span>' +
        '<button type="button" class="chip-x" data-remove="pin" data-i="' + i + '" aria-label="고정석 삭제">✕</button></li>';
    }).join('');
    $('frontList').innerHTML = state.frontKeys.map(function (k, i) {
      var st = bk[k];
      return '<li class="chip-item"><span>앞 ' + state.frontRows + '줄 · ' + esc(st ? st.label : k) + '</span>' +
        '<button type="button" class="chip-x" data-remove="front" data-i="' + i + '" aria-label="앞자리 우선 삭제">✕</button></li>';
    }).join('');
    $('sepList').innerHTML = state.separate.map(function (p, i) {
      var a = bk[p[0]], b = bk[p[1]];
      return '<li class="chip-item"><span>' + esc(a ? a.label : p[0]) + ' ↔ ' + esc(b ? b.label : p[1]) + '</span>' +
        '<button type="button" class="chip-x" data-remove="sep" data-i="' + i + '" aria-label="떨어뜨리기 삭제">✕</button></li>';
    }).join('');
    $('frontRows').value = state.frontRows;
  }

  function rebuildSelects() {
    var st = state.students;
    function fill(sel, placeholder) {
      var prev = sel.value;
      var html = '<option value="">' + placeholder + '</option>';
      st.forEach(function (s) {
        html += '<option value="' + esc(s.key) + '">' + esc(s.label) + '</option>';
      });
      sel.innerHTML = html;
      if (prev && st.some(function (s) { return s.key === prev; })) sel.value = prev;
    }
    fill($('pinStudent'), '학생 선택');
    fill($('frontStudent'), '학생 선택');
    fill($('sepA'), '학생 A');
    fill($('sepB'), '학생 B');
    rebuildSeatSelect();
  }

  function rebuildSeatSelect() {
    var sel = $('pinSeat');
    var prev = sel.value;
    var html = '';
    for (var r = 0; r < state.rows; r++) {
      for (var c = 0; c < state.cols; c++) {
        var id = r + '-' + c;
        if (state.disabled[id]) continue;
        html += '<option value="' + id + '">' + (r + 1) + '행 ' + (c + 1) + '열</option>';
      }
    }
    if (!html) html = '<option value="">사용 가능한 자리 없음</option>';
    sel.innerHTML = html;
    if (prev) {
      var found = Array.prototype.some.call(sel.options, function (o) { return o.value === prev; });
      if (found) sel.value = prev;
    }
  }

  /* ======================================================================
     자리표 그리기
     ====================================================================== */
  function renderChart() {
    var grid = $('seatGrid');
    var area = $('printArea');
    var rows = state.rows, cols = state.cols, view = state.view;
    area.style.setProperty('--cols', String(cols));

    grid.style.gridTemplateColumns = 'repeat(' + cols + ', minmax(0, 1fr))';

    var bk = byKey();
    var pinSeats = {};
    state.pins.forEach(function (p) { pinSeats[p.seatId] = p.key; });

    var html = '';
    for (var dr = 0; dr < rows; dr++) {
      for (var dc = 0; dc < cols; dc++) {
        var pos = Core.seatAtView(dr, dc, rows, cols, view);
        var sid = pos.row + '-' + pos.col;
        var key = state.placement[sid];
        var st = key ? bk[key] : null;
        var cls = ['seat-cell'];
        if (Core.pairBoundaryAfter(cols, state.deskType, view, dc - 1)) cls.push('pair-start');
        if (Core.pairBoundaryAfter(cols, state.deskType, view, dc)) cls.push('pair-end');
        var label = (pos.row + 1) + '행 ' + (pos.col + 1) + '열';
        var inner = '';
        var title = '';

        if (state.disabled[sid]) {
          cls.push('is-disabled');
          inner = '<span class="sc-off">사용 안 함</span>';
          label += ', 사용 안 함';
        } else if (st) {
          if (st.gender === 'M') cls.push('is-male');
          else if (st.gender === 'F') cls.push('is-female');
          if (pinSeats[sid] === key) cls.push('is-fixed');
          if (state.selected === sid) cls.push('is-selected');
          inner = (st.number != null ? '<span class="sc-num">' + esc(st.number) + '</span>' : '') +
            '<span class="sc-name">' + esc(st.showName) + '</span>' +
            (pinSeats[sid] === key ? '<span class="sc-pin" aria-hidden="true">고정</span>' : '');
          label += ', ' + (st.number != null ? st.number + '번 ' : '') + st.showName +
            (pinSeats[sid] === key ? ', 고정석' : '');
          title = st.label;
        } else {
          cls.push('is-empty');
          inner = '<span class="sc-off">빈 자리</span>';
          label += ', 빈 자리';
        }

        html += '<button type="button" class="' + cls.join(' ') + '" data-seat="' + sid + '"' +
          (title ? ' title="' + esc(title) + '"' : '') +
          ' aria-label="' + esc(label) + '">' + inner + '</button>';
      }
    }
    grid.innerHTML = html;

    // 교탁 위치: 교탁 시점은 위, 학생 시점은 아래
    var bar = $('deskBar');
    if (view === Core.VIEW_STUDENT) area.insertBefore(bar, $('printFoot'));
    else area.insertBefore(bar, grid);

    area.classList.toggle('is-student-view', view === Core.VIEW_STUDENT);
  }

  function renderStatus() {
    var box = $('statusBox');
    if (!state.arranged || !state.result) {
      box.className = 'status no-print is-idle';
      box.innerHTML = '<p>' + esc(state.idleMsg || '명단을 넣고 [자리 배치하기]를 누르면 여기에 결과가 나옵니다.') + '</p>';
      return;
    }
    var bk = byKey();
    var v = state.result.violations || [];
    var st = state.result.stats || {};
    function nm(k) { var s = bk[k]; return s ? s.label : k; }
    function limited(arr, n) {
      return arr.length > n ? arr.slice(0, n).join(', ') + ' 외 ' + (arr.length - n) + '명' : arr.join(', ');
    }

    var html = '';
    if (!v.length) {
      html += '<p class="st-line ok"><span aria-hidden="true">✅</span> 모든 조건을 만족했어요. ' +
        st.placed + '명을 사용 가능한 ' + st.enabledSeats + '자리에 배치했습니다.</p>';
    } else {
      html += '<p class="st-line warn"><span aria-hidden="true">⚠️</span> 조건을 모두 만족하지 못해 가능한 최선으로 배치했어요.</p><ul class="st-list">';
      var unplaced = v.filter(function (x) { return x.type === 'unplaced'; }).map(function (x) { return nm(x.key); });
      if (unplaced.length) {
        html += '<li><b>자리 부족</b> — 배치하지 못한 학생: ' + esc(limited(unplaced, 8)) + '</li>';
      }
      var front = v.filter(function (x) { return x.type === 'front'; });
      if (front.length) {
        html += '<li><b>앞자리 우선</b> — 앞 ' + state.frontRows + '줄 밖에 배치됨: ' +
          esc(front.slice(0, 8).map(function (x) { return nm(x.key) + '(' + (x.row + 1) + '행)'; }).join(', ')) +
          (front.length > 8 ? ' 외 ' + (front.length - 8) + '명' : '') + '</li>';
      }
      var sep = v.filter(function (x) { return x.type === 'separate'; });
      if (sep.length) {
        html += '<li><b>떨어뜨리기</b> — 같은 짝이거나 붙어 앉음: ' +
          esc(sep.slice(0, 8).map(function (x) { return nm(x.a) + ' ↔ ' + nm(x.b); }).join(', ')) +
          (sep.length > 8 ? ' 외 ' + (sep.length - 8) + '쌍' : '') + '</li>';
      }
      var pins = v.filter(function (x) { return x.type === 'pin'; });
      if (pins.length) {
        html += '<li><b>고정석</b> — 지정한 자리에 앉지 못함: ' +
          esc(pins.slice(0, 8).map(function (x) {
            var p = Core.parseSeatId(x.seatId);
            return nm(x.key) + ' → ' + (p.row + 1) + '행 ' + (p.col + 1) + '열';
          }).join(', ')) + '</li>';
      }
      html += '</ul>';
    }
    if (state.cross && st.crossTotal) {
      html += '<p class="st-sub">남녀 교차 배치: ' + st.crossScore + ' / ' + st.crossTotal +
        (state.deskType === Core.DESK_PAIR ? '짝' : '칸') + ' 반영</p>';
    }
    if (st.placed) {
      html += '<p class="st-sub">마음에 안 들면 자리 두 곳을 차례로 눌러 맞바꾸세요. 맞바꾼 뒤 조건이 깨지면 여기에 바로 표시됩니다.</p>';
    }
    box.className = 'status no-print ' + (v.length ? 'is-warn' : 'is-ok');
    box.innerHTML = html;
  }

  function formatKoDate(iso) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || '');
    if (!m) return iso || '';
    return m[1] + '년 ' + parseInt(m[2], 10) + '월 ' + parseInt(m[3], 10) + '일';
  }

  function updatePrintHead() {
    var name = (state.className || '').trim();
    $('printTitle').textContent = (name || '우리 반') + ' 자리 배치';
    $('printDate').textContent = formatKoDate(state.date) +
      (state.view === Core.VIEW_STUDENT ? ' · 학생 시점(180° 회전)' : ' · 교탁 시점');
    $('printFoot').textContent = '교사 자동화 연구소 · gyosalab.kr — 학생 명단은 서버로 전송되지 않습니다';
  }

  function updatePageRule() {
    var style = $('pageRule');
    if (!style) {
      style = document.createElement('style');
      style.id = 'pageRule';
      document.head.appendChild(style);
    }
    var landscape = state.cols >= 7 || state.rows >= 9;
    style.textContent = '@page { size: A4 ' + (landscape ? 'landscape' : 'portrait') + '; margin: 10mm; }';
  }

  function renderAll() {
    updateStructHint();
    updateStudentSummary();
    renderCondLists();
    updatePrintHead();
    updatePageRule();
    renderChart();
    renderStatus();
  }

  function refreshSummary() {
    var sum = Core.summarize(buildOpts(), state.placement);
    state.result = { violations: sum.violations, unplaced: sum.unplaced, stats: sum.stats };
  }

  /* ======================================================================
     상태 바꾸기
     ====================================================================== */
  function invalidate(msg) {
    state.arranged = false;
    state.placement = {};
    state.result = null;
    state.selected = null;
    state.idleMsg = msg || '';
    updateStructHint();
    updateStudentSummary();
    renderCondLists();
    updatePrintHead();
    updatePageRule();
    renderChart();
    renderStatus();
  }

  function pruneConstraints() {
    var keys = {};
    state.students.forEach(function (s) { keys[s.key] = true; });
    var changed = false;
    state.pins = state.pins.filter(function (p) {
      if (!keys[p.key]) { changed = true; return false; }
      return true;
    });
    state.frontKeys = state.frontKeys.filter(function (k) {
      if (!keys[k]) { changed = true; return false; }
      return true;
    });
    state.separate = state.separate.filter(function (p) {
      if (!keys[p[0]] || !keys[p[1]]) { changed = true; return false; }
      return true;
    });
    if (changed) toast('명단에서 빠진 학생의 조건을 정리했어요.');
  }

  function sanitizeAfterStructureChange() {
    Object.keys(state.disabled).forEach(function (id) {
      var p = Core.parseSeatId(id);
      if (p.row >= state.rows || p.col >= state.cols) delete state.disabled[id];
    });
    var before = state.pins.length;
    state.pins = state.pins.filter(function (pin) {
      var p = Core.parseSeatId(pin.seatId);
      return p.row >= 0 && p.row < state.rows && p.col >= 0 && p.col < state.cols && !state.disabled[pin.seatId];
    });
    if (state.pins.length !== before) toast('자리 구조가 바뀌어 범위를 벗어난 고정석을 해제했어요.');
    if (state.frontRows > state.rows) state.frontRows = state.rows;
    $('frontRows').max = state.rows;
    rebuildSeatSelect();
  }

  function onStructChange() {
    var rows = clampInt($('rows').value, 1, MAX, state.rows);
    var cols = clampInt($('cols').value, 1, MAX, state.cols);
    $('rows').value = rows;
    $('cols').value = cols;
    if (rows === state.rows && cols === state.cols) return;
    state.rows = rows;
    state.cols = cols;
    sanitizeAfterStructureChange();
    invalidate('자리 구조가 바뀌었어요. [자리 배치하기]를 누르면 다시 배치합니다.');
  }

  function setDeskType(t) {
    if (t !== Core.DESK_PAIR && t !== Core.DESK_SINGLE) return;
    if (state.deskType === t) return;
    state.deskType = t;
    setSeg('deskSeg', 'data-desk', t);
    invalidate('책상 형태가 바뀌었어요. [자리 배치하기]를 눌러 다시 배치하세요.');
  }

  function setView(v) {
    state.view = v === Core.VIEW_STUDENT ? Core.VIEW_STUDENT : Core.VIEW_TEACHER;
    setSeg('viewSeg', 'data-view', state.view);
    state.selected = null;
    renderChart();
    updatePrintHead();
    updatePageRule();
    announce(state.view === Core.VIEW_STUDENT ? '학생 시점으로 바꿨습니다. 180도 회전했습니다.' : '교탁 시점으로 바꿨습니다.');
  }

  function setMode(m) {
    state.mode = m === 'disable' ? 'disable' : 'swap';
    setSeg('modeSeg', 'data-mode', state.mode);
    state.selected = null;
    $('chartTip').innerHTML = state.mode === 'disable'
      ? '자리를 누르면 그 책상을 <b>사용 안 함 ↔ 사용 함</b>으로 바꿉니다. (2인 짝꿍은 두 자리 함께)'
      : '자리를 두 번 눌러 맞바꾸고, <b>빈 자리 지정</b>을 켜고 누르면 그 책상을 사용 안 함으로 바꿉니다.';
    renderChart();
    announce(state.mode === 'disable' ? '빈 자리 지정 모드입니다. 자리를 누르면 사용 안 함으로 바뀝니다.' : '맞바꾸기 모드입니다.');
  }

  /* ======================================================================
     배치·맞바꾸기·빈 자리
     ====================================================================== */
  function arrange(opts) {
    opts = opts || {};
    state.studentsText = $('studentsInput').value;
    state.students = Core.parseStudents(state.studentsText);
    pruneConstraints();
    rebuildSelects();
    if (!state.students.length) {
      toast('학생 명단을 먼저 넣어 주세요.');
      $('studentsInput').focus();
      return;
    }
    var res = Core.assign(buildOpts());
    state.placement = res.placement;
    state.result = { violations: res.violations, unplaced: res.unplaced, stats: res.stats };
    state.arranged = true;
    state.selected = null;
    state.idleMsg = '';
    updateStructHint();
    updateStudentSummary();
    renderCondLists();
    updatePrintHead();
    renderChart();
    renderStatus();
    var vio = res.violations.length;
    announce(vio
      ? ('배치를 마쳤습니다. 조건 ' + vio + '건이 충족되지 않았습니다.')
      : ('배치를 마쳤습니다. 모든 조건을 만족했습니다. ' + res.stats.placed + '명.'));
    if (opts.scroll) scrollChartIntoView();
  }

  function scrollChartIntoView() {
    var panel = $('chartPanel');
    var rect = panel.getBoundingClientRect();
    if (rect.top < 0 || rect.top > window.innerHeight * 0.55) {
      try { panel.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
      catch (e) { panel.scrollIntoView(); }
    }
  }

  function handleSeatClick(sid) {
    if (state.mode === 'disable') { toggleDesk(sid); return; }
    if (!state.arranged) {
      toast(state.students.length ? '먼저 [자리 배치하기]를 눌러 주세요.' : '먼저 학생 명단을 넣어 주세요.');
      return;
    }
    if (state.disabled[sid]) { toast('사용 안 함으로 지정한 자리예요.'); return; }

    if (!state.selected) {
      if (state.placement[sid] == null) { toast('학생이 있는 자리를 먼저 눌러 주세요.'); return; }
      var pinnedSeat = state.pins.some(function (p) { return p.seatId === sid; });
      if (pinnedSeat) { toast('고정석은 옮길 수 없어요. 고정을 해제한 뒤 바꿔 주세요.'); return; }
      state.selected = sid;
      renderChart();
      var st = byKey()[state.placement[sid]];
      announce((st ? st.label : '') + ' 자리를 선택했습니다. 바꿀 자리를 눌러 주세요.');
      return;
    }
    if (state.selected === sid) { state.selected = null; renderChart(); return; }

    var reason = Core.swapBlockReason(state.placement, state.selected, sid, state.pins, state.disabled);
    if (reason === 'pinned') { toast('고정석은 맞바꿀 수 없어요. 고정을 해제한 뒤 바꿔 주세요.'); return; }
    if (reason === 'disabled') { toast('사용 안 함 자리와는 바꿀 수 없어요.'); return; }
    if (reason === 'empty') { state.selected = null; renderChart(); return; }

    state.placement = Core.swap(state.placement, state.selected, sid);
    state.selected = null;
    refreshSummary();
    renderChart();
    renderStatus();
    var vio = state.result.violations.length;
    var msg = '두 자리를 맞바꿨어요.' + (vio ? ' 조건 ' + vio + '건이 충족되지 않아요.' : ' 모든 조건을 만족합니다.');
    toast(msg);
    announce(msg);
  }

  function toggleDesk(sid) {
    var pos = Core.parseSeatId(sid);
    var ids = Core.deskSeats(pos, state.cols, state.deskType);
    var allOff = ids.every(function (id) { return !!state.disabled[id]; });

    if (!allOff) {
      var hasPin = state.pins.some(function (p) { return ids.indexOf(p.seatId) >= 0; });
      if (hasPin) { toast('고정석이 있는 책상은 사용 안 함으로 바꿀 수 없어요. 고정을 먼저 해제해 주세요.'); return; }
      ids.forEach(function (id) { state.disabled[id] = true; delete state.placement[id]; });
      if (state.arranged) refreshSummary();
      toast(ids.length > 1 ? '두 자리 책상을 사용 안 함으로 바꿨어요.' : '이 자리를 사용 안 함으로 바꿨어요.');
    } else {
      ids.forEach(function (id) { delete state.disabled[id]; });
      toast('책상을 다시 사용합니다.');
    }
    updateStructHint();
    updateStudentSummary();
    rebuildSeatSelect();
    renderChart();
    renderStatus();
    if (state.arranged) {
      var n = state.result.violations.length;
      announce(n ? ('조건 미충족 ' + n + '건.') : '모든 조건을 만족합니다.');
    }
  }

  /* ======================================================================
     조건 추가·삭제
     ====================================================================== */
  function afterConstraintChange(msg) {
    if (state.arranged) {
      arrange({ scroll: false });
      var n = state.result ? state.result.violations.length : 0;
      toast(msg + (n ? ' 조건 ' + n + '건은 충족하지 못했어요.' : ' 모든 조건을 만족했어요.'));
    } else {
      renderCondLists();
      toast(msg + (state.students.length ? ' [자리 배치하기]를 눌러 주세요.' : ''));
    }
  }

  function addPin() {
    var key = $('pinStudent').value;
    var sid = $('pinSeat').value;
    if (!key || !sid) { toast('학생과 자리를 모두 고르세요.'); return; }
    if (state.disabled[sid]) { toast('사용 안 함 자리에는 고정할 수 없어요.'); return; }
    state.pins = state.pins.filter(function (p) { return p.key !== key && p.seatId !== sid; });
    state.pins.push({ key: key, seatId: sid });
    afterConstraintChange('고정석을 추가했어요.');
  }

  function addFront() {
    var key = $('frontStudent').value;
    if (!key) { toast('학생을 고르세요.'); return; }
    if (state.frontKeys.indexOf(key) < 0) state.frontKeys.push(key);
    afterConstraintChange('앞자리 우선 학생을 추가했어요.');
  }

  function addSep() {
    var a = $('sepA').value;
    var b = $('sepB').value;
    if (!a || !b) { toast('두 학생을 모두 고르세요.'); return; }
    if (a === b) { toast('서로 다른 학생을 고르세요.'); return; }
    var dup = state.separate.some(function (p) {
      return (p[0] === a && p[1] === b) || (p[0] === b && p[1] === a);
    });
    if (dup) { toast('이미 추가한 쌍이에요.'); return; }
    state.separate.push([a, b]);
    afterConstraintChange('떨어뜨리기 쌍을 추가했어요.');
  }

  function onFrontRowsChange() {
    var v = clampInt($('frontRows').value, 1, state.rows, state.frontRows);
    $('frontRows').value = v;
    if (v === state.frontRows) return;
    state.frontRows = v;
    afterConstraintChange('앞자리 기준을 ' + v + '줄로 바꿨어요.');
  }

  function onChipRemove(e) {
    var b = e.target.closest ? e.target.closest('[data-remove]') : null;
    if (!b) return;
    var kind = b.getAttribute('data-remove');
    var i = parseInt(b.getAttribute('data-i'), 10);
    if (kind === 'pin') state.pins.splice(i, 1);
    else if (kind === 'front') state.frontKeys.splice(i, 1);
    else if (kind === 'sep') state.separate.splice(i, 1);
    afterConstraintChange('조건을 뺐어요.');
  }

  /* ======================================================================
     크게 보기 (교실 TV·프로젝터)
     ====================================================================== */
  function setPresent(on, fromEvent) {
    on = !!on;
    state.present = on;
    document.body.classList.toggle('seat-present', on);
    $('chartPanel').classList.toggle('is-present', on);
    var btn = $('presentBtn');
    btn.textContent = on ? '크게 보기 종료' : '크게 보기';
    btn.setAttribute('aria-pressed', on ? 'true' : 'false');

    if (on) {
      if (!fromEvent && document.documentElement.requestFullscreen && !document.fullscreenElement) {
        try {
          var p = document.documentElement.requestFullscreen();
          if (p && typeof p.catch === 'function') p.catch(function () {});
        } catch (e) { /* 전체화면을 못 켜도 화면 가득 보기는 동작 */ }
      }
      announce('크게 보기로 전환했습니다. Esc 로 나옵니다.');
    } else {
      if (!fromEvent && document.fullscreenElement && document.exitFullscreen) {
        try {
          var q = document.exitFullscreen();
          if (q && typeof q.catch === 'function') q.catch(function () {});
        } catch (e) {}
      }
      announce('크게 보기를 종료했습니다.');
    }
  }

  /* ======================================================================
     PNG 이미지 (canvas 로 직접 그림 — 외부 라이브러리 없음)
     ====================================================================== */
  function roundRect(ctx, x, y, w, h, r) {
    if (typeof ctx.roundRect === 'function') {
      ctx.beginPath();
      ctx.roundRect(x, y, w, h, r);
      return;
    }
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function fitFont(ctx, text, maxW, start, min, weightFamily) {
    var size = start;
    while (size > min) {
      ctx.font = weightFamily.replace('{s}', size);
      if (ctx.measureText(text).width <= maxW) break;
      size -= 1;
    }
    ctx.font = weightFamily.replace('{s}', size);
    return size;
  }

  function drawCanvas() {
    var rows = state.rows, cols = state.cols, view = state.view, deskType = state.deskType;
    var FONT = '"Pretendard Variable", Pretendard, "Malgun Gothic", "Apple SD Gothic Neo", "Noto Sans KR", sans-serif';
    var pad = 44, cellW = 132, cellH = 84, gap = 10, pairGap = 22;
    var colX = [], x = pad, d;
    for (d = 0; d < cols; d++) {
      colX.push(x);
      x += cellW + gap;
      if (d < cols - 1 && Core.pairBoundaryAfter(cols, deskType, view, d)) x += pairGap - gap;
    }
    var gridW = colX[cols - 1] + cellW - pad;
    var W = Math.max(gridW + pad * 2, 560);
    var left = Math.round((W - gridW) / 2);
    var headH = 88, barH = 60, gridTop = headH + barH;
    var gridH = rows * cellH + (rows - 1) * gap;
    var H = gridTop + gridH + (view === Core.VIEW_STUDENT ? 112 : 74);

    var scale = 2;
    var canvas = document.createElement('canvas');
    canvas.width = Math.round(W * scale);
    canvas.height = Math.round(H * scale);
    var ctx = canvas.getContext('2d');
    ctx.scale(scale, scale);
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'center';

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, W, H);

    // 제목·날짜
    var name = (state.className || '').trim();
    var title = (name || '우리 반') + ' 자리 배치';
    ctx.textAlign = 'left';
    fitFont(ctx, title, W - pad * 2 - 200, 32, 18, '800 {s}px ' + FONT);
    ctx.fillStyle = '#1d2321';
    ctx.fillText(title, pad, 44);
    ctx.textAlign = 'right';
    ctx.font = '500 15px ' + FONT;
    ctx.fillStyle = '#8b938f';
    ctx.fillText(formatKoDate(state.date) + (view === Core.VIEW_STUDENT ? ' · 학생 시점' : ' · 교탁 시점'), W - pad, 46);
    ctx.textAlign = 'center';

    function drawDeskBar(y) {
      var bw = Math.min(420, W * 0.45), bh = 40;
      var bx = (W - bw) / 2;
      roundRect(ctx, bx, y, bw, bh, 10);
      ctx.fillStyle = '#3F6B52';
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.font = '800 20px ' + FONT;
      ctx.fillText('교탁', W / 2, y + bh / 2 + 1);
    }
    if (view !== Core.VIEW_STUDENT) drawDeskBar(headH + 2);
    else drawDeskBar(gridTop + gridH + 16);

    var bk = byKey();
    var pinSeats = {};
    state.pins.forEach(function (p) { pinSeats[p.seatId] = p.key; });

    for (var dr = 0; dr < rows; dr++) {
      for (var dc = 0; dc < cols; dc++) {
        var pos = Core.seatAtView(dr, dc, rows, cols, view);
        var sid = pos.row + '-' + pos.col;
        var cx = left + colX[dc];
        var cy = gridTop + dr * (cellH + gap);
        var key = state.placement[sid];
        var st = key ? bk[key] : null;

        if (state.disabled[sid]) {
          roundRect(ctx, cx, cy, cellW, cellH, 10);
          ctx.fillStyle = '#f3f4f3'; ctx.fill();
          ctx.setLineDash([5, 4]);
          ctx.strokeStyle = '#c4c9c6'; ctx.lineWidth = 1.5; ctx.stroke();
          ctx.setLineDash([]);
          ctx.fillStyle = '#9aa09d';
          ctx.font = '600 15px ' + FONT;
          ctx.fillText('사용 안 함', cx + cellW / 2, cy + cellH / 2);
          continue;
        }
        if (!st) {
          roundRect(ctx, cx, cy, cellW, cellH, 10);
          ctx.fillStyle = '#ffffff'; ctx.fill();
          ctx.setLineDash([5, 4]);
          ctx.strokeStyle = '#c9d9cf'; ctx.lineWidth = 1.5; ctx.stroke();
          ctx.setLineDash([]);
          ctx.fillStyle = '#a9b2ad';
          ctx.font = '500 15px ' + FONT;
          ctx.fillText('빈 자리', cx + cellW / 2, cy + cellH / 2);
          continue;
        }

        var fixed = pinSeats[sid] === key;
        roundRect(ctx, cx, cy, cellW, cellH, 10);
        ctx.fillStyle = '#eef3ef'; ctx.fill();
        if (fixed) { ctx.strokeStyle = '#3F6B52'; ctx.lineWidth = 2.5; }
        else { ctx.strokeStyle = '#9db8a7'; ctx.lineWidth = 1.5; }
        ctx.stroke();

        if (st.gender) {
          ctx.fillStyle = st.gender === 'M' ? '#4a7fb5' : '#c97891';
          roundRect(ctx, cx + 1, cy + 10, 4, cellH - 20, 2);
          ctx.fill();
        }
        if (st.number != null) {
          ctx.fillStyle = '#8b938f';
          ctx.font = '700 14px ' + FONT;
          ctx.textAlign = 'left';
          ctx.fillText(String(st.number), cx + 12, cy + 16);
          ctx.textAlign = 'center';
        }
        if (fixed) {
          roundRect(ctx, cx + cellW - 40, cy + 6, 32, 18, 9);
          ctx.fillStyle = '#3F6B52'; ctx.fill();
          ctx.fillStyle = '#ffffff';
          ctx.font = '800 11px ' + FONT;
          ctx.fillText('고정', cx + cellW - 24, cy + 16);
        }
        fitFont(ctx, st.showName, cellW - 22, 26, 13, '800 {s}px ' + FONT);
        ctx.fillStyle = '#1d2321';
        ctx.fillText(st.showName, cx + cellW / 2, cy + cellH / 2 + (st.number != null ? 8 : 2));
      }
    }

    ctx.textAlign = 'left';
    ctx.font = '500 13px ' + FONT;
    ctx.fillStyle = '#8b938f';
    ctx.fillText('교사 자동화 연구소 · gyosalab.kr', pad, H - 28);
    ctx.textAlign = 'right';
    ctx.fillText(view === Core.VIEW_STUDENT ? '학생 시점 (180° 회전)' : '교탁 시점', W - pad, H - 28);

    return canvas;
  }

  function savePng() {
    if (!state.arranged) {
      toast(state.students.length ? '먼저 [자리 배치하기]를 눌러 주세요.' : '먼저 학생 명단을 넣어 주세요.');
      return;
    }
    var run = function () {
      try {
        var canvas = drawCanvas();
        var name = (state.className || '학급').trim().replace(/[\\/:*?"<>|]/g, '').replace(/\s+/g, '_') || '학급';
        var fname = '자리배치_' + name + '_' + (state.date || todayIso()) + '.png';
        var done = function (blob) {
          var url = URL.createObjectURL(blob);
          var a = document.createElement('a');
          a.href = url;
          a.download = fname;
          document.body.appendChild(a);
          a.click();
          a.remove();
          setTimeout(function () { URL.revokeObjectURL(url); }, 2000);
          toast('PNG 이미지를 저장했어요. (' + fname + ')');
        };
        if (canvas.toBlob) {
          canvas.toBlob(function (b) {
            if (b) done(b); else toast('이미지 저장에 실패했습니다.');
          }, 'image/png');
        } else {
          var a2 = document.createElement('a');
          a2.href = canvas.toDataURL('image/png');
          a2.download = fname;
          document.body.appendChild(a2);
          a2.click();
          a2.remove();
          toast('PNG 이미지를 저장했어요.');
        }
      } catch (e) {
        toast('이미지 저장에 실패했습니다.');
      }
    };
    if (document.fonts && document.fonts.ready && document.fonts.ready.then) {
      document.fonts.ready.then(run).catch(run);
    } else {
      run();
    }
  }

  /* ======================================================================
     브라우저 저장(localStorage) — 명시적으로 누를 때만
     ====================================================================== */
  function serialize() {
    return {
      v: 1,
      rows: state.rows, cols: state.cols, deskType: state.deskType,
      disabled: Object.keys(state.disabled),
      view: state.view, cross: state.cross,
      studentsText: state.studentsText,
      pins: state.pins, frontKeys: state.frontKeys, frontRows: state.frontRows,
      separate: state.separate,
      arranged: state.arranged, placement: state.placement,
      className: state.className, date: state.date
    };
  }

  function saveStore() {
    try {
      state.studentsText = $('studentsInput').value;
      state.className = $('className').value;
      localStorage.setItem(STORE_KEY, JSON.stringify(serialize()));
      toast('이 브라우저에 저장했어요. 서버로는 보내지 않습니다.');
    } catch (e) {
      toast('저장에 실패했어요. 브라우저 저장 공간이 막혀 있을 수 있습니다.');
    }
  }

  function loadStore() {
    var raw = null;
    try { raw = localStorage.getItem(STORE_KEY); } catch (e) { raw = null; }
    if (!raw) { toast('저장해 둔 배치가 없어요.'); return; }
    var d = null;
    try { d = JSON.parse(raw); } catch (e) { d = null; }
    if (!d || d.v !== 1) { toast('저장된 내용을 읽지 못했어요.'); return; }

    state.rows = clampInt(d.rows, 1, MAX, 4);
    state.cols = clampInt(d.cols, 1, MAX, 6);
    state.deskType = d.deskType === Core.DESK_SINGLE ? Core.DESK_SINGLE : Core.DESK_PAIR;
    state.disabled = {};
    (d.disabled || []).forEach(function (id) {
      var p = Core.parseSeatId(id);
      if (p.row >= 0 && p.row < state.rows && p.col >= 0 && p.col < state.cols) state.disabled[id] = true;
    });
    state.view = d.view === Core.VIEW_STUDENT ? Core.VIEW_STUDENT : Core.VIEW_TEACHER;
    state.cross = !!d.cross;
    state.studentsText = String(d.studentsText || '');
    state.students = Core.parseStudents(state.studentsText);
    state.pins = Array.isArray(d.pins) ? d.pins.filter(function (p) { return p && p.key && p.seatId; }) : [];
    state.frontKeys = Array.isArray(d.frontKeys) ? d.frontKeys.slice() : [];
    state.frontRows = clampInt(d.frontRows, 1, state.rows, 2);
    state.separate = Array.isArray(d.separate)
      ? d.separate.filter(function (p) { return p && p.length === 2; }) : [];
    state.className = String(d.className || '');
    state.date = /^\d{4}-\d{2}-\d{2}$/.test(d.date || '') ? d.date : todayIso();
    state.placement = (d.placement && typeof d.placement === 'object') ? d.placement : {};
    state.arranged = !!d.arranged && Object.keys(state.placement).length > 0;
    state.selected = null;
    state.idleMsg = '';

    pruneConstraints();
    syncInputs();
    rebuildSelects();
    if (state.arranged) refreshSummary(); else state.result = null;
    renderAll();
    toast(state.arranged ? '저장한 배치를 불러왔어요.' : '저장한 설정을 불러왔어요.');
  }

  function clearStore() {
    try {
      localStorage.removeItem(STORE_KEY);
      toast('브라우저에 저장한 배치를 삭제했어요.');
    } catch (e) {
      toast('삭제하지 못했어요.');
    }
  }

  function resetAll() {
    state.rows = 4;
    state.cols = 6;
    state.deskType = Core.DESK_PAIR;
    state.disabled = {};
    state.view = Core.VIEW_TEACHER;
    state.mode = 'swap';
    state.studentsText = '';
    state.students = [];
    state.cross = false;
    state.pins = [];
    state.frontKeys = [];
    state.frontRows = 2;
    state.separate = [];
    state.arranged = false;
    state.placement = {};
    state.result = null;
    state.selected = null;
    state.className = '';
    state.date = todayIso();
    state.idleMsg = '전체 초기화했어요. 명단을 붙여 넣거나 [샘플 24명 불러오기]를 눌러 주세요.';
    syncInputs();
    rebuildSelects();
    setMode('swap');
    renderAll();
    toast('전체 초기화했어요.');
  }

  function onSample() {
    state.studentsText = Core.SAMPLE_TEXT;
    $('studentsInput').value = Core.SAMPLE_TEXT;
    state.students = Core.parseStudents(state.studentsText);
    pruneConstraints();
    rebuildSelects();
    arrange({ scroll: false });
    toast('샘플 24명을 불러와 배치했어요. 내 명단으로 바꾸려면 그대로 붙여 넣으세요.');
  }

  function onStudentsInput() {
    state.studentsText = $('studentsInput').value;
    state.students = Core.parseStudents(state.studentsText);
    pruneConstraints();
    rebuildSelects();
    updateStudentSummary();
    invalidate(state.students.length
      ? '명단이 바뀌었어요. [자리 배치하기]를 누르면 새 명단으로 다시 배치합니다.'
      : '명단을 붙여 넣어 주세요.');
  }

  /* ======================================================================
     시작
     ====================================================================== */
  function init() {
    state.date = todayIso();
    $('chartDate').value = state.date;

    $('cols').addEventListener('change', onStructChange);
    $('rows').addEventListener('change', onStructChange);

    $('deskSeg').addEventListener('click', function (e) {
      var b = e.target.closest('[data-desk]');
      if (b) setDeskType(b.getAttribute('data-desk'));
    });
    $('viewSeg').addEventListener('click', function (e) {
      var b = e.target.closest('[data-view]');
      if (b) setView(b.getAttribute('data-view'));
    });
    $('modeSeg').addEventListener('click', function (e) {
      var b = e.target.closest('[data-mode]');
      if (b) setMode(b.getAttribute('data-mode'));
    });

    $('studentsInput').addEventListener('input', onStudentsInput);
    $('sampleBtn').addEventListener('click', onSample);
    $('crossChk').addEventListener('change', function () {
      state.cross = $('crossChk').checked;
      if (state.arranged) arrange({ scroll: false });
      else renderCondLists();
    });

    $('pinAdd').addEventListener('click', addPin);
    $('frontAdd').addEventListener('click', addFront);
    $('sepAdd').addEventListener('click', addSep);
    $('frontRows').addEventListener('change', onFrontRowsChange);
    $('pinList').addEventListener('click', onChipRemove);
    $('frontList').addEventListener('click', onChipRemove);
    $('sepList').addEventListener('click', onChipRemove);

    $('arrangeBtn').addEventListener('click', function () { arrange({ scroll: true }); });
    $('presentBtn').addEventListener('click', function () { setPresent(!state.present); });
    $('printBtn').addEventListener('click', function () { window.print(); });
    $('pngBtn').addEventListener('click', savePng);

    $('saveBtn').addEventListener('click', saveStore);
    $('loadBtn').addEventListener('click', loadStore);
    $('clearSavedBtn').addEventListener('click', clearStore);
    $('resetBtn').addEventListener('click', resetAll);

    $('className').addEventListener('input', function () {
      state.className = $('className').value;
      updatePrintHead();
    });
    $('chartDate').addEventListener('change', function () {
      state.date = $('chartDate').value || todayIso();
      updatePrintHead();
    });

    $('seatGrid').addEventListener('click', function (e) {
      var b = e.target.closest ? e.target.closest('.seat-cell') : null;
      if (b) handleSeatClick(b.getAttribute('data-seat'));
    });

    document.addEventListener('keydown', function (e) {
      if (e.key !== 'Escape') return;
      if (state.present) { setPresent(false); return; }
      if (state.selected) { state.selected = null; renderChart(); }
    });
    document.addEventListener('fullscreenchange', function () {
      if (!document.fullscreenElement && state.present) setPresent(false, true);
    });

    // 첫 화면: 빈 화면 대신 샘플 24명을 바로 배치해 둔다 (1클릭도 필요 없는 즉시 체험)
    state.studentsText = Core.SAMPLE_TEXT;
    $('studentsInput').value = state.studentsText;
    state.students = Core.parseStudents(state.studentsText);
    state.idleMsg = '샘플 24명으로 예시를 만들어 두었어요. 명단을 내 학생으로 바꿔 붙여 넣고 [자리 배치하기]를 누르세요.';
    renderAll();
    arrange({ scroll: false, quiet: true });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
}(typeof globalThis !== 'undefined' ? globalThis : this));
