/* 교사 자동화 연구소 — 학급 자리 배치기 : 핵심 로직
   화면(DOM)과 분리되어 있어 Node/QuickJS 로 단위 테스트할 수 있습니다.

   좌표 규칙
     · 행(row): 0 = 교탁에 가장 가까운 앞줄, 아래로 갈수록 번호가 커짐
     · 열(col): 0 = 교탁 시점에서 왼쪽
     · 자리 ID: "행-열" (예: "0-2")
   학생 명단은 이 파일 안에서만 다루며 어디로도 전송하지 않습니다. */
(function (root) {
  'use strict';

  var DESK_PAIR = 'pair';       // 2인 짝꿍
  var DESK_SINGLE = 'single';   // 1인 개별
  var VIEW_TEACHER = 'teacher'; // 교탁 시점
  var VIEW_STUDENT = 'student'; // 학생 시점(180° 회전)

  var SAMPLE_TEXT = [
    '1 김민준 남', '2 이서연 여', '3 박도윤 남', '4 최서윤 여',
    '5 정하준 남', '6 강지우 여', '7 조은우 남', '8 윤서아 여',
    '9 장시우 남', '10 임하은 여', '11 한지호 남', '12 오채원 여',
    '13 서지훈 남', '14 신아린 여', '15 권예준 남', '16 황수아 여',
    '17 안유준 남', '18 송다은 여', '19 전하율 남', '20 홍나윤 여',
    '21 고태윤 남', '22 문소율 여', '23 양준수 남', '24 배하린 여'
  ].join('\n');

  /* ======================================================================
     좌표·책상
     ====================================================================== */
  function seatId(row, col) { return row + '-' + col; }

  function parseSeatId(id) {
    var p = String(id == null ? '' : id).split('-');
    return { row: parseInt(p[0], 10), col: parseInt(p[1], 10) };
  }

  function buildSeats(rows, cols) {
    var out = [];
    for (var r = 0; r < rows; r++) {
      for (var c = 0; c < cols; c++) out.push({ id: seatId(r, c), row: r, col: c });
    }
    return out;
  }

  // 같은 책상에 속한 자리 ID 목록 (2인 짝꿍이면 두 자리)
  function deskSeats(seat, cols, deskType) {
    if (deskType !== DESK_PAIR) return [seatId(seat.row, seat.col)];
    var start = Math.floor(seat.col / 2) * 2;
    var ids = [seatId(seat.row, start)];
    if (start + 1 < cols) ids.push(seatId(seat.row, start + 1));
    return ids;
  }

  function sameDesk(a, b, deskType) {
    if (deskType !== DESK_PAIR) return a.row === b.row && a.col === b.col;
    return a.row === b.row && Math.floor(a.col / 2) === Math.floor(b.col / 2);
  }

  // '떨어뜨리기' 충돌: 같은 짝이거나 상하좌우로 바로 붙어 앉음
  function conflictSeats(a, b, deskType) {
    if (sameDesk(a, b, deskType)) return true;
    var dr = Math.abs(a.row - b.row);
    var dc = Math.abs(a.col - b.col);
    if (dr === 0 && dc === 1) return true;
    if (dc === 0 && dr === 1) return true;
    return false;
  }

  /* ======================================================================
     시점(교탁 / 학생 180° 회전)
     ====================================================================== */
  function viewPosition(seat, rows, cols, view) {
    if (view === VIEW_STUDENT) {
      return { row: rows - 1 - seat.row, col: cols - 1 - seat.col };
    }
    return { row: seat.row, col: seat.col };
  }

  // 화면의 (행, 열) 칸에 원래 어느 자리가 오는지
  function seatAtView(dRow, dCol, rows, cols, view) {
    if (view === VIEW_STUDENT) {
      return { row: rows - 1 - dRow, col: cols - 1 - dCol };
    }
    return { row: dRow, col: dCol };
  }

  // 화면 열 dCol 과 dCol+1 사이가 서로 다른 짝(책상) 경계인지 → 짝 사이 여백을 넓게
  function pairBoundaryAfter(cols, deskType, view, dCol) {
    if (deskType !== DESK_PAIR) return false;
    if (dCol < 0 || dCol >= cols - 1) return false;
    var c1 = view === VIEW_STUDENT ? cols - 1 - dCol : dCol;
    var c2 = view === VIEW_STUDENT ? cols - 2 - dCol : dCol + 1;
    return Math.floor(c1 / 2) !== Math.floor(c2 / 2);
  }

  /* ======================================================================
     학생 명단 파싱
       "1 김민준 남" / "1 김민준" / "1,김민준,남" / "1\t김민준\t남" / "김민준" / "12" / "12번"
     ====================================================================== */
  var GENDER = {
    '남': 'M', '남자': 'M', '남학생': 'M', 'm': 'M', 'male': 'M', 'boy': 'M',
    '여': 'F', '여자': 'F', '여학생': 'F', 'f': 'F', 'female': 'F', 'girl': 'F'
  };

  function normGender(tok) {
    var t = String(tok == null ? '' : tok).trim().toLowerCase().replace(/[\s.()]/g, '');
    return GENDER[t] || null;
  }

  function parseStudents(text) {
    var lines = String(text == null ? '' : text).replace(/\r\n?/g, '\n').split('\n');
    var out = [];
    var seen = {};

    for (var li = 0; li < lines.length; li++) {
      var line = lines[li].trim();
      if (!line) continue;
      var toks = line.split(/[\t,;|]+|\s+/).map(function (t) { return t.trim(); }).filter(Boolean);
      if (!toks.length) continue;

      // 엑셀·나이스에서 머리글까지 함께 복사한 경우 건너뛰기
      var joined = toks.join(' ');
      if (/(이름|성명)/.test(joined) && /(번호|성별|반)/.test(joined) && toks.length <= 5) continue;
      if (/^(번호|no\.?|연번)$/i.test(toks[0]) && toks.length <= 2) continue;
      if (/^(이름|성명)$/.test(toks[0])) continue;

      var gender = null;
      var number = null;
      var nameParts = [];

      for (var ti = 0; ti < toks.length; ti++) {
        var tok = toks[ti];
        var g = normGender(tok);
        if (g && gender === null) { gender = g; continue; }
        var nm = tok.match(/^(\d{1,3})\s*[.)번]?$/);
        if (nm && number === null) { number = parseInt(nm[1], 10); continue; }
        nameParts.push(tok);
      }

      var name = nameParts.join(' ').trim();
      if (!name && number === null) continue; // 성별만 있는 줄 등

      var base = name || (number + '번');
      var n = seen[base] || 0;
      seen[base] = n + 1;
      var key = n === 0 ? base : base + '#' + (n + 1);
      var label;
      if (name) label = number !== null ? (number + '. ' + name) : name;
      else label = number + '번';

      out.push({
        key: key,
        number: number,
        name: name,
        gender: gender,
        label: label,
        showName: name || (number + '번')
      });
    }
    return out;
  }

  /* ======================================================================
     작은 도우미
     ====================================================================== */
  function shuffle(arr, rng) {
    for (var i = arr.length - 1; i > 0; i--) {
      var j = Math.floor(rng() * (i + 1));
      if (j > i) j = i;
      var t = arr[i]; arr[i] = arr[j]; arr[j] = t;
    }
    return arr;
  }

  function invertPlacement(placement) {
    var seatOf = {};
    if (!placement) return seatOf;
    Object.keys(placement).forEach(function (sid) {
      var k = placement[sid];
      if (k !== undefined && k !== null) seatOf[k] = sid;
    });
    return seatOf;
  }

  function cloneMap(m) {
    var o = {};
    for (var k in m) o[k] = m[k];
    return o;
  }

  function normDeskType(v) { return v === DESK_PAIR ? DESK_PAIR : DESK_SINGLE; }

  /* ======================================================================
     조건 평가 — 배치(placement: {자리ID: 학생key})를 받아 미충족 목록을 돌려줌
     ====================================================================== */
  function evaluate(opts, placement) {
    opts = opts || {};
    var deskType = normDeskType(opts.deskType);
    var students = opts.students || [];
    var byKey = {};
    students.forEach(function (s) { byKey[s.key] = s; });
    var seatOf = invertPlacement(placement);
    var violations = [];

    // 1) 자리에 앉지 못한 학생
    students.forEach(function (s) {
      if (!seatOf[s.key]) violations.push({ type: 'unplaced', key: s.key });
    });

    // 2) 고정석
    (opts.pins || []).forEach(function (p) {
      if (!p || !byKey[p.key]) return;
      var actual = seatOf[p.key];
      if (actual !== undefined && actual !== p.seatId) {
        violations.push({ type: 'pin', key: p.key, seatId: p.seatId, actual: actual });
      }
    });

    // 3) 앞자리 우선
    var frontRows = opts.frontRows == null ? 2 : opts.frontRows | 0;
    (opts.frontKeys || []).forEach(function (k) {
      if (!byKey[k]) return;
      var sid = seatOf[k];
      if (!sid) return;
      var row = parseSeatId(sid).row;
      if (row >= frontRows) {
        violations.push({ type: 'front', key: k, seatId: sid, row: row });
      }
    });

    // 4) 떨어뜨리기
    (opts.separate || []).forEach(function (p) {
      if (!p) return;
      var sa = seatOf[p[0]];
      var sb = seatOf[p[1]];
      if (sa && sb) {
        var A = parseSeatId(sa), B = parseSeatId(sb);
        if (conflictSeats(A, B, deskType)) {
          violations.push({ type: 'separate', a: p[0], b: p[1], sameDesk: sameDesk(A, B, deskType) });
        }
      }
    });

    return violations;
  }

  /* 남녀 교차 배치 점수 — 짝꿍 모드: 남녀가 섞인 책상 수 / 개별 모드: 가로로 이웃한 남녀 수 */
  function crossInfo(opts, placement) {
    opts = opts || {};
    var rows = Math.max(1, opts.rows | 0);
    var cols = Math.max(1, opts.cols | 0);
    var deskType = normDeskType(opts.deskType);
    var gender = {};
    (opts.students || []).forEach(function (s) { gender[s.key] = s.gender || null; });
    var seatOf = invertPlacement(placement);
    var score = 0, total = 0;

    if (deskType === DESK_PAIR) {
      var groups = {};
      Object.keys(seatOf).forEach(function (k) {
        var st = parseSeatId(seatOf[k]);
        var gid = st.row + ':' + Math.floor(st.col / 2);
        (groups[gid] = groups[gid] || []).push(k);
      });
      Object.keys(groups).forEach(function (gid) {
        var arr = groups[gid];
        if (arr.length === 2 && gender[arr[0]] && gender[arr[1]]) {
          total += 1;
          if (gender[arr[0]] !== gender[arr[1]]) score += 1;
        }
      });
    } else {
      for (var r = 0; r < rows; r++) {
        for (var c = 0; c + 1 < cols; c++) {
          var ka = placement[seatId(r, c)];
          var kb = placement[seatId(r, c + 1)];
          if (ka && kb && gender[ka] && gender[kb]) {
            total += 1;
            if (gender[ka] !== gender[kb]) score += 1;
          }
        }
      }
    }
    return { score: score, total: total };
  }

  /* ======================================================================
     배치 결과 요약
     ====================================================================== */
  function summarize(opts, placement) {
    opts = opts || {};
    placement = placement || {};
    var rows = Math.max(1, opts.rows | 0);
    var cols = Math.max(1, opts.cols | 0);
    var disabled = {};
    (opts.disabled || []).forEach(function (id) { disabled[id] = true; });
    var enabledSeats = 0;
    for (var r = 0; r < rows; r++) {
      for (var c = 0; c < cols; c++) if (!disabled[seatId(r, c)]) enabledSeats += 1;
    }
    var seatOf = invertPlacement(placement);
    var students = opts.students || [];
    var unplaced = students.filter(function (s) { return !seatOf[s.key]; }).map(function (s) { return s.key; });
    var violations = evaluate(opts, placement);
    var cross = crossInfo(opts, placement);
    return {
      violations: violations,
      unplaced: unplaced,
      stats: {
        students: students.length,
        seats: rows * cols,
        enabledSeats: enabledSeats,
        placed: Object.keys(seatOf).length,
        crossScore: cross.score,
        crossTotal: cross.total,
        allSatisfied: violations.length === 0
      }
    };
  }

  /* ======================================================================
     배치 실행 (assign)
       opts = { rows, cols, deskType, disabled[], students[], pins[{key,seatId}],
                frontKeys[], frontRows, separate[[a,b]], cross, rng }
       → { placement, seatOf, unplaced, violations, stats }
     ====================================================================== */
  function assign(opts) {
    opts = opts || {};
    var rng = typeof opts.rng === 'function' ? opts.rng : Math.random;
    var rows = Math.max(1, opts.rows | 0);
    var cols = Math.max(1, opts.cols | 0);
    var deskType = normDeskType(opts.deskType);
    var students = (opts.students || []).slice();
    var disabled = {};
    (opts.disabled || []).forEach(function (id) { disabled[id] = true; });

    var allSeats = buildSeats(rows, cols);
    var seatById = {};
    allSeats.forEach(function (s) { seatById[s.id] = s; });
    var enabled = allSeats.filter(function (s) { return !disabled[s.id]; });
    var byKey = {};
    students.forEach(function (s) { byKey[s.key] = s; });

    function randInt(n) { return n <= 0 ? 0 : Math.min(n - 1, Math.floor(rng() * n)); }

    function conflictSid(a, b) {
      return conflictSeats(seatById[a] || parseSeatId(a), seatById[b] || parseSeatId(b), deskType);
    }

    // ---- 고정석 (유효한 것만 채택) ----
    var pinByKey = {}, pinBySeat = {};
    (opts.pins || []).forEach(function (p) {
      if (!p || !byKey[p.key]) return;
      if (!seatById[p.seatId] || disabled[p.seatId]) return;
      if (pinByKey[p.key]) return;
      if (pinBySeat[p.seatId]) return;
      pinByKey[p.key] = p.seatId;
      pinBySeat[p.seatId] = p.key;
    });

    var frontRows = opts.frontRows == null ? 2 : (opts.frontRows | 0);
    if (frontRows < 0) frontRows = 0;
    if (frontRows > rows) frontRows = rows;
    var frontSet = {};
    (opts.frontKeys || []).forEach(function (k) { if (byKey[k]) frontSet[k] = true; });

    var sepPairs = [];
    var sepAdj = {};
    (opts.separate || []).forEach(function (p) {
      if (!p || !byKey[p[0]] || !byKey[p[1]] || p[0] === p[1]) return;
      sepPairs.push([p[0], p[1]]);
      (sepAdj[p[0]] = sepAdj[p[0]] || []).push(p[1]);
      (sepAdj[p[1]] = sepAdj[p[1]] || []).push(p[0]);
    });

    var freeSeats = enabled.filter(function (s) { return !pinBySeat[s.id]; });
    var freeStudents = students.filter(function (s) { return !pinByKey[s.key]; });

    // 좌석이 모자라면 '앞자리 우선' 학생에게 먼저 자리를 준다
    var seatPool, poolUnplaced;
    if (freeStudents.length > freeSeats.length) {
      var pri = freeStudents.filter(function (s) { return frontSet[s.key]; });
      var rest = freeStudents.filter(function (s) { return !frontSet[s.key]; });
      shuffle(pri, rng); shuffle(rest, rng);
      var ordered = pri.concat(rest);
      seatPool = ordered.slice(0, freeSeats.length);
      poolUnplaced = ordered.slice(freeSeats.length);
    } else {
      seatPool = freeStudents.slice();
      poolUnplaced = [];
    }

    // ---- 1단계: 정확 해 탐색 (좌석이 모자라지 않을 때만) ----
    var seatOfFree = null;
    if (poolUnplaced.length === 0 && freeSeats.length > 0) {
      seatOfFree = solveExact(seatPool, freeSeats);
    } else if (freeSeats.length === 0 || seatPool.length === 0) {
      seatOfFree = {};
    }

    // ---- 2단계: 정확 해가 없으면 최선 노력(지역 탐색) ----
    if (!seatOfFree) {
      seatOfFree = localSearch();
    }

    // ---- 고정석 합치기 ----
    var seatOf = cloneMap(seatOfFree);
    for (var pk in pinByKey) seatOf[pk] = pinByKey[pk];

    // ---- 3단계: 남녀 교차 배치(소프트) ----
    if (opts.cross && freeSeats.length > 1) {
      seatOf = optimizeCross(seatOf, pinByKey);
    }

    var placement = {};
    Object.keys(seatOf).forEach(function (k) {
      if (seatOf[k] != null) placement[seatOf[k]] = k;
    });

    var summary = summarize(opts, placement);
    return {
      placement: placement,
      seatOf: seatOf,
      unplaced: summary.unplaced,
      violations: summary.violations,
      stats: summary.stats
    };

    /* --------------------------------------------------------------------
       1단계: MRV(남은 선택지가 가장 적은 학생부터) + 무작위 백트래킹
       -------------------------------------------------------------------- */
    function solveExact(vars, seats) {
      var NODE_LIMIT = 40000;
      var nodes = 0;
      var aborted = false;
      var seatOfKey = {};
      var used = {};

      function options(key) {
        var list = [];
        for (var i = 0; i < seats.length; i++) {
          var s = seats[i];
          if (used[s.id]) continue;
          if (frontSet[key] && s.row >= frontRows) continue;
          var bad = false;
          var nbrs = sepAdj[key];
          if (nbrs) {
            for (var j = 0; j < nbrs.length; j++) {
              var os = seatOfKey[nbrs[j]];
              if (os && conflictSid(s.id, os)) { bad = true; break; }
            }
          }
          if (!bad) list.push(s.id);
        }
        return list;
      }

      function rec(rem) {
        if (rem.length === 0) return true;
        nodes += 1;
        if (nodes > NODE_LIMIT) { aborted = true; return false; }

        var bestIdx = -1, bestOpts = null;
        for (var i = 0; i < rem.length; i++) {
          var o = options(rem[i]);
          if (bestOpts === null || o.length < bestOpts.length) {
            bestOpts = o; bestIdx = i;
            if (o.length === 0) break;
          }
        }
        if (!bestOpts || bestOpts.length === 0) return false;

        var key = rem[bestIdx];
        var next = rem.slice(0, bestIdx).concat(rem.slice(bestIdx + 1));
        shuffle(bestOpts, rng);

        for (var k = 0; k < bestOpts.length; k++) {
          var sid = bestOpts[k];
          seatOfKey[key] = sid;
          used[sid] = true;
          if (rec(next)) return true;
          delete seatOfKey[key];
          delete used[sid];
          if (aborted) return false;
        }
        return false;
      }

      var keys = vars.map(function (s) { return s.key; });
      var ok = rec(keys);
      if (!ok) return null;
      return seatOfKey;
    }

    /* --------------------------------------------------------------------
       2단계: 최선 노력 — 무작위 재시작 + 언덕 오르기(맞바꾸기)
       -------------------------------------------------------------------- */
    function localSearch() {
      var slots = freeSeats.map(function (s) { return s.id; });
      var slotInfo = freeSeats.slice();
      if (!slots.length) return {};

      var occ, pool;

      function init() {
        occ = slots.map(function () { return null; });
        pool = poolUnplaced.map(function (s) { return s.key; });

        var frontIdx = [], otherIdx = [];
        for (var i = 0; i < slotInfo.length; i++) {
          if (slotInfo[i].row < frontRows) frontIdx.push(i); else otherIdx.push(i);
        }
        shuffle(frontIdx, rng); shuffle(otherIdx, rng);
        var seatOrder = frontIdx.concat(otherIdx);

        var pkeys = seatPool.filter(function (s) { return frontSet[s.key]; });
        var rkeys = seatPool.filter(function (s) { return !frontSet[s.key]; });
        shuffle(pkeys, rng); shuffle(rkeys, rng);
        var keys = pkeys.concat(rkeys);
        for (var k = 0; k < keys.length; k++) occ[seatOrder[k]] = keys[k].key;
      }

      function costOf() {
        var c = pool.length * 10;
        var cur = {};
        var i;
        for (i = 0; i < occ.length; i++) if (occ[i]) cur[occ[i]] = slots[i];
        for (var pk in pinByKey) cur[pk] = pinByKey[pk];
        for (var fk in frontSet) {
          var fs = cur[fk];
          if (fs && parseSeatId(fs).row >= frontRows) c += 2;
        }
        for (i = 0; i < sepPairs.length; i++) {
          var A = cur[sepPairs[i][0]], B = cur[sepPairs[i][1]];
          if (A && B && conflictSid(A, B)) c += 2;
        }
        return c;
      }

      function step() {
        var i = randInt(slots.length);
        if (pool.length && rng() < 0.25) {
          var p = randInt(pool.length);
          var old = occ[i];
          occ[i] = pool[p];
          if (old === null) pool.splice(p, 1); else pool[p] = old;
          return { kind: old === null ? 'lift' : 'swappool', i: i, p: p, old: old };
        }
        var j = randInt(slots.length);
        if (i === j) return null;
        var t = occ[i]; occ[i] = occ[j]; occ[j] = t;
        return { kind: 'swap', i: i, j: j };
      }

      function undo(m) {
        if (!m) return;
        if (m.kind === 'swap') {
          var t = occ[m.i]; occ[m.i] = occ[m.j]; occ[m.j] = t;
        } else if (m.kind === 'lift') {
          var k = occ[m.i]; occ[m.i] = null; pool.splice(m.p, 0, k);
        } else if (m.kind === 'swappool') {
          var k2 = occ[m.i]; occ[m.i] = m.old; pool[m.p] = k2;
        }
      }

      // 이론적 최소 비용: 자리 부족(10×) + 앞줄 자리가 부족해 생길 수밖에 없는 위반(2×)
      var frontFreeSeats = 0;
      for (var f = 0; f < slotInfo.length; f++) if (slotInfo[f].row < frontRows) frontFreeSeats += 1;
      var priCount = 0;
      for (var q = 0; q < seatPool.length; q++) if (frontSet[seatPool[q].key]) priCount += 1;
      var lowerBound = poolUnplaced.length * 10 + Math.max(0, priCount - frontFreeSeats) * 2;

      var bestCost = Infinity, bestOcc = null, bestPool = null;
      var restarts = 36, itersPer = 700;

      for (var r = 0; r < restarts; r++) {
        init();
        var cur = costOf();
        if (cur < bestCost) { bestCost = cur; bestOcc = occ.slice(); bestPool = pool.slice(); }
        for (var it = 0; it < itersPer; it++) {
          var m = step();
          if (!m) continue;
          var nc = costOf();
          if (nc <= cur || rng() < 0.03) cur = nc;
          else undo(m);
          if (cur < bestCost) { bestCost = cur; bestOcc = occ.slice(); bestPool = pool.slice(); }
          if (bestCost <= lowerBound) break;
        }
        if (bestCost <= lowerBound) break;
      }

      if (bestOcc) { occ = bestOcc; pool = bestPool; }
      var out = {};
      for (var x = 0; x < occ.length; x++) if (occ[x]) out[occ[x]] = slots[x];
      return out;
    }

    /* --------------------------------------------------------------------
       3단계: 남녀 교차 배치 — 하드 조건을 깨지 않는 선에서 맞바꾸기
       -------------------------------------------------------------------- */
    function hardCount(map) {
      var c = 0;
      for (var fk in frontSet) {
        var s = map[fk];
        if (s && parseSeatId(s).row >= frontRows) c += 1;
      }
      for (var i = 0; i < sepPairs.length; i++) {
        var A = map[sepPairs[i][0]], B = map[sepPairs[i][1]];
        if (A && B && conflictSid(A, B)) c += 1;
      }
      return c;
    }

    function optimizeCross(map, pins) {
      var movable = Object.keys(map).filter(function (k) { return !pins[k]; });
      if (movable.length < 2) return map;
      var baseHard = hardCount(map);
      var gender = {};
      students.forEach(function (s) { gender[s.key] = s.gender || null; });
      var anyGender = movable.some(function (k) { return gender[k]; });
      if (!anyGender) return map;

      // 현재 교차 점수 — 짝꿍: 남녀가 섞인 책상 수 / 개별: 가로로 이웃한 남녀 수
      function scoreOf(m) {
        var sc = 0;
        var bySeat = {};
        Object.keys(m).forEach(function (k) { bySeat[m[k]] = k; });
        if (deskType === DESK_PAIR) {
          var g = {};
          Object.keys(m).forEach(function (k) {
            var st = parseSeatId(m[k]);
            var gid = st.row + ':' + Math.floor(st.col / 2);
            (g[gid] = g[gid] || []).push(k);
          });
          Object.keys(g).forEach(function (gid) {
            var arr = g[gid];
            if (arr.length === 2 && gender[arr[0]] && gender[arr[1]] && gender[arr[0]] !== gender[arr[1]]) sc += 1;
          });
        } else {
          for (var r = 0; r < rows; r++) {
            for (var c = 0; c + 1 < cols; c++) {
              var ka = bySeat[seatId(r, c)], kb = bySeat[seatId(r, c + 1)];
              if (ka && kb && gender[ka] && gender[kb] && gender[ka] !== gender[kb]) sc += 1;
            }
          }
        }
        return sc;
      }

      var curScore = scoreOf(map);
      var bestScore = curScore;
      var best = cloneMap(map);

      for (var it = 0; it < 4000; it++) {
        var a = movable[randInt(movable.length)];
        var b = movable[randInt(movable.length)];
        if (a === b) continue;
        var sa = map[a], sb = map[b];
        map[a] = sb; map[b] = sa;
        if (hardCount(map) > baseHard) { map[a] = sa; map[b] = sb; continue; }
        var sc = scoreOf(map);
        if (sc >= curScore) {
          curScore = sc;
          if (sc > bestScore) { bestScore = sc; best = cloneMap(map); }
        } else {
          map[a] = sa; map[b] = sb;
        }
      }
      return best;
    }
  }

  /* ======================================================================
     두 자리 맞바꾸기
     ====================================================================== */
  function swap(placement, seatA, seatB) {
    var out = {};
    for (var k in placement) out[k] = placement[k];
    var a = out[seatA];
    var b = out[seatB];
    if (b === undefined || b === null) delete out[seatA]; else out[seatA] = b;
    if (a === undefined || a === null) delete out[seatB]; else out[seatB] = a;
    return out;
  }

  // 맞바꿀 수 없는 이유 (null 이면 가능)
  function swapBlockReason(placement, seatA, seatB, pins, disabled) {
    if (!seatA || !seatB || seatA === seatB) return 'same';
    if (disabled && (disabled[seatA] || disabled[seatB])) return 'disabled';
    var pinSeats = {};
    (pins || []).forEach(function (p) { if (p && p.seatId) pinSeats[p.seatId] = true; });
    if (pinSeats[seatA] || pinSeats[seatB]) return 'pinned';
    var a = placement ? placement[seatA] : null;
    var b = placement ? placement[seatB] : null;
    if ((a == null) && (b == null)) return 'empty';
    return null;
  }

  var SeatCore = {
    DESK_PAIR: DESK_PAIR,
    DESK_SINGLE: DESK_SINGLE,
    VIEW_TEACHER: VIEW_TEACHER,
    VIEW_STUDENT: VIEW_STUDENT,
    SAMPLE_TEXT: SAMPLE_TEXT,
    seatId: seatId,
    parseSeatId: parseSeatId,
    buildSeats: buildSeats,
    deskSeats: deskSeats,
    sameDesk: sameDesk,
    conflictSeats: conflictSeats,
    viewPosition: viewPosition,
    seatAtView: seatAtView,
    pairBoundaryAfter: pairBoundaryAfter,
    normGender: normGender,
    parseStudents: parseStudents,
    evaluate: evaluate,
    crossInfo: crossInfo,
    summarize: summarize,
    assign: assign,
    swap: swap,
    swapBlockReason: swapBlockReason
  };

  if (typeof module === 'object' && module.exports) module.exports = SeatCore;
  root.SeatCore = SeatCore;
}(typeof globalThis !== 'undefined' ? globalThis : this));
