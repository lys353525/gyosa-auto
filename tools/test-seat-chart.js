/* 학급 자리 배치기 — 핵심 로직 단위 테스트
   실행:
     node tools/test-seat-chart.js
   Node 가 없으면 QuickJS 로 같은 파일을 돌립니다 (tools/run-seat-tests.py).
   실패가 하나라도 있으면 마지막에 throw 합니다. */
(function () {
  'use strict';

  var SC;
  if (typeof require === 'function' && typeof module === 'object') {
    SC = require('../static/tools/seat-core.js');
  } else {
    SC = (typeof globalThis !== 'undefined' ? globalThis : this).SeatCore;
  }
  if (!SC) throw new Error('SeatCore 를 불러오지 못했습니다.');

  var pass = 0, fail = 0, logs = [];

  function ok(cond, name, extra) {
    if (cond) { pass += 1; return; }
    fail += 1;
    logs.push('  ✗ ' + name + (extra ? '\n      → ' + extra : ''));
  }
  function eq(actual, expected, name) {
    ok(actual === expected, name, '기대 ' + JSON.stringify(expected) + ' / 실제 ' + JSON.stringify(actual));
  }
  function section(t) { logs.push('[' + t + ']'); }

  function seeded(seed) {
    var a = seed >>> 0;
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  var students = SC.parseStudents(SC.SAMPLE_TEXT);
  var keys = students.map(function (s) { return s.key; });

  function baseOpts(extra) {
    var o = {
      rows: 4, cols: 6, deskType: SC.DESK_PAIR,
      disabled: [], students: students, pins: [],
      frontKeys: [], frontRows: 2, separate: [], cross: false
    };
    for (var k in (extra || {})) o[k] = extra[k];
    return o;
  }
  function countType(violations, type) {
    return violations.filter(function (v) { return v.type === type; }).length;
  }

  /* ====================================================================
     A. 명단 파싱
     ==================================================================== */
  section('A. 명단 파싱');
  (function () {
    var p = SC.parseStudents('1 김민준 남');
    eq(p.length, 1, 'A1 한 줄 파싱');
    eq(p[0].number, 1, 'A1 번호');
    eq(p[0].name, '김민준', 'A1 이름');
    eq(p[0].gender, 'M', 'A1 성별');
    eq(p[0].key, '김민준', 'A1 key = 이름');
    eq(p[0].label, '1. 김민준', 'A1 라벨');

    var p2 = SC.parseStudents('2 이서연');
    eq(p2[0].number, 2, 'A2 번호만+이름');
    eq(p2[0].name, '이서연', 'A2 이름');
    eq(p2[0].gender, null, 'A2 성별 없음');

    var p3 = SC.parseStudents('12');
    eq(p3.length, 1, 'A3 번호만');
    eq(p3[0].number, 12, 'A3 번호');
    eq(p3[0].name, '', 'A3 이름 없음');
    eq(p3[0].showName, '12번', 'A3 표시 이름');
    eq(p3[0].label, '12번', 'A3 라벨');

    var p4 = SC.parseStudents('12번');
    eq(p4[0].number, 12, 'A4 12번 표기');

    var p5 = SC.parseStudents('김민준 여');
    eq(p5[0].name, '김민준', 'A5 번호 없는 이름');
    eq(p5[0].number, null, 'A5 번호 null');
    eq(p5[0].gender, 'F', 'A5 성별');

    var p6 = SC.parseStudents('1\t김민준\t남\n2,이서연,여\n3\t박도윤\tM\n4 최서윤 female');
    eq(p6.length, 4, 'A6 탭·쉼표·공백 혼합 4명');
    eq(p6[0].name, '김민준', 'A6 탭 이름');
    eq(p6[1].name, '이서연', 'A6 쉼표 이름');
    eq(p6[1].gender, 'F', 'A6 쉼표 성별');
    eq(p6[2].gender, 'M', 'A6 M 표기');
    eq(p6[3].gender, 'F', 'A6 female 표기');

    var p7 = SC.parseStudents('번호\t이름\t성별\n1\t김민준\t남\n2\t이서연\t여');
    eq(p7.length, 2, 'A7 머리글 행 건너뜀');

    var p8 = SC.parseStudents('김민준\n김민준\n이서연');
    eq(p8.length, 3, 'A8 같은 이름 허용');
    ok(p8[0].key !== p8[1].key, 'A8 같은 이름 key 구분', p8[0].key + ' / ' + p8[1].key);
    eq(p8[2].key, '이서연', 'A8 다른 이름 key');

    var p9 = SC.parseStudents('  \n\n ');
    eq(p9.length, 0, 'A9 빈 입력');

    eq(students.length, 24, 'A10 샘플 24명');
    eq(students.filter(function (s) { return s.gender === 'M'; }).length, 12, 'A10 샘플 남 12');
    eq(students.filter(function (s) { return s.gender === 'F'; }).length, 12, 'A10 샘플 여 12');
    var uniq = {};
    students.forEach(function (s) { uniq[s.key] = true; });
    eq(Object.keys(uniq).length, 24, 'A10 샘플 key 24개 모두 다름');
  }());

  /* ====================================================================
     B. 좌석·책상·인접
     ==================================================================== */
  section('B. 좌석·책상·인접');
  (function () {
    var seats = SC.buildSeats(4, 6);
    eq(seats.length, 24, 'B1 좌석 수 4×6=24');
    eq(seats[0].id, '0-0', 'B1 첫 자리 ID');
    eq(seats[23].id, '3-5', 'B1 마지막 자리 ID');

    eq(SC.deskSeats({ row: 0, col: 2 }, 6, 'pair').join(','), '0-2,0-3', 'B2 짝꿍 책상 두 자리');
    eq(SC.deskSeats({ row: 1, col: 5 }, 6, 'pair').join(','), '1-4,1-5', 'B2 짝꿍 둘째 자리');
    eq(SC.deskSeats({ row: 0, col: 4 }, 5, 'pair').join(','), '0-4', 'B2 홀수 열 끝은 1인 책상');
    eq(SC.deskSeats({ row: 0, col: 2 }, 6, 'single').join(','), '0-2', 'B2 개별 책상은 한 자리');

    var P = SC.DESK_PAIR, S = SC.DESK_SINGLE;
    ok(SC.conflictSeats({ row: 0, col: 0 }, { row: 0, col: 1 }, P), 'B3 같은 짝 = 충돌');
    ok(SC.conflictSeats({ row: 0, col: 1 }, { row: 0, col: 2 }, P), 'B3 옆 책상 가로 인접 = 충돌');
    ok(SC.conflictSeats({ row: 0, col: 2 }, { row: 0, col: 3 }, P), 'B3 같은 짝(2-3) = 충돌');
    ok(!SC.conflictSeats({ row: 0, col: 0 }, { row: 0, col: 4 }, P), 'B3 멀리 떨어짐 = 충돌 아님');
    ok(SC.conflictSeats({ row: 0, col: 0 }, { row: 1, col: 0 }, P), 'B3 앞뒤 인접 = 충돌');
    ok(!SC.conflictSeats({ row: 0, col: 0 }, { row: 1, col: 1 }, P), 'B3 대각선 = 충돌 아님');
    ok(!SC.conflictSeats({ row: 0, col: 0 }, { row: 0, col: 2 }, P), 'B3 한 칸 건너 = 충돌 아님');
    ok(SC.conflictSeats({ row: 0, col: 0 }, { row: 0, col: 1 }, S), 'B3 개별 모드 가로 인접 = 충돌');
    ok(!SC.conflictSeats({ row: 0, col: 0 }, { row: 0, col: 2 }, S), 'B3 개별 모드 두 칸 = 충돌 아님');
  }());

  /* ====================================================================
     C. 시점 전환
     ==================================================================== */
  section('C. 시점 전환');
  (function () {
    var t = SC.viewPosition({ row: 0, col: 0 }, 4, 6, 'teacher');
    eq(t.row, 0, 'C1 교탁 시점 행 그대로');
    eq(t.col, 0, 'C1 교탁 시점 열 그대로');

    var s = SC.viewPosition({ row: 0, col: 0 }, 4, 6, 'student');
    eq(s.row, 3, 'C2 학생 시점 0행 → 마지막 행');
    eq(s.col, 5, 'C2 학생 시점 0열 → 마지막 열');

    var s2 = SC.viewPosition({ row: 1, col: 2 }, 4, 6, 'student');
    eq(s2.row, 2, 'C2 (1,2) → (2,3) 행');
    eq(s2.col, 3, 'C2 (1,2) → (2,3) 열');

    var back = SC.seatAtView(s.row, s.col, 4, 6, 'student');
    eq(back.row, 0, 'C3 180° 두 번이면 원래 행');
    eq(back.col, 0, 'C3 180° 두 번이면 원래 열');

    var rt = SC.seatAtView(2, 4, 4, 6, 'student');
    eq(rt.row, 1, 'C3 화면 칸 → 원래 행');
    eq(rt.col, 1, 'C3 화면 칸 → 원래 열');
    var rtT = SC.seatAtView(2, 4, 4, 6, 'teacher');
    eq(rtT.row, 2, 'C3 교탁 시점은 그대로');

    ok(SC.pairBoundaryAfter(6, 'pair', 'teacher', 1), 'C4 6열 짝꿍 교탁: 1열 뒤 경계');
    ok(!SC.pairBoundaryAfter(6, 'pair', 'teacher', 0), 'C4 6열 짝꿍 교탁: 0열 뒤는 같은 짝');
    ok(SC.pairBoundaryAfter(6, 'pair', 'teacher', 3), 'C4 6열 짝꿍 교탁: 3열 뒤 경계');
    ok(!SC.pairBoundaryAfter(6, 'pair', 'teacher', 5), 'C4 마지막 열 뒤에는 경계 없음');
    ok(SC.pairBoundaryAfter(6, 'pair', 'student', 1), 'C4 학생 시점 6열도 1열 뒤 경계');
    ok(SC.pairBoundaryAfter(5, 'pair', 'student', 0), 'C4 학생 시점 5열: 0열 뒤 경계(끝의 1인 책상)');
    ok(!SC.pairBoundaryAfter(5, 'pair', 'student', 1), 'C4 학생 시점 5열: 1열 뒤 같은 짝');
    ok(!SC.pairBoundaryAfter(6, 'single', 'teacher', 1), 'C4 개별 책상은 짝 경계 없음');
  }());

  /* ====================================================================
     D. 배치 — 정상 조건
     ==================================================================== */
  section('D. 배치 기본·조건');
  (function () {
    var r = SC.assign(baseOpts({ rng: seeded(1) }));
    eq(Object.keys(r.placement).length, 24, 'D1 24명 모두 배치');
    eq(r.unplaced.length, 0, 'D1 미배치 없음');
    eq(r.violations.length, 0, 'D1 위반 없음');
    var seatsUsed = {};
    keys.forEach(function (k) { seatsUsed[r.seatOf[k]] = true; ok(!!r.seatOf[k], 'D1 ' + k + ' 자리 있음'); });
    eq(Object.keys(seatsUsed).length, 24, 'D1 한 자리에 한 명씩');

    // 고정석
    var pinKey = '김민준';
    for (var seed = 1; seed <= 6; seed++) {
      var rp = SC.assign(baseOpts({ pins: [{ key: pinKey, seatId: '3-4' }], rng: seeded(seed) }));
      eq(rp.seatOf[pinKey], '3-4', 'D2 고정석 유지 (seed ' + seed + ')');
      eq(rp.violations.length, 0, 'D2 고정석 위반 없음 (seed ' + seed + ')');
    }

    // 앞자리 우선
    var frontKeys = ['김민준', '이서연', '박도윤', '최서윤', '정하준'];
    for (var seed2 = 1; seed2 <= 6; seed2++) {
      var rf = SC.assign(baseOpts({ frontKeys: frontKeys, frontRows: 2, rng: seeded(seed2) }));
      var bad = frontKeys.filter(function (k) { return SC.parseSeatId(rf.seatOf[k]).row >= 2; });
      eq(bad.length, 0, 'D3 앞자리 우선: 5명 모두 앞 2줄 (seed ' + seed2 + ')');
      ok(rf.seatOf !== null && frontKeys.every(function (k) { return !!rf.seatOf[k]; }), 'D3 앞자리 학생 모두 배치');
    }

    // 떨어뜨리기
    var sep = [['김민준', '이서연'], ['박도윤', '최서윤'], ['정하준', '강지우']];
    for (var seed3 = 1; seed3 <= 6; seed3++) {
      var rs = SC.assign(baseOpts({ separate: sep, rng: seeded(seed3) }));
      eq(rs.violations.length, 0, 'D4 떨어뜨리기 3쌍 모두 회피 (seed ' + seed3 + ')');
      sep.forEach(function (p) {
        var a = SC.parseSeatId(rs.seatOf[p[0]]), b = SC.parseSeatId(rs.seatOf[p[1]]);
        ok(!SC.conflictSeats(a, b, 'pair'), 'D4 ' + p[0] + '↔' + p[1] + ' 안 붙음 (seed ' + seed3 + ')');
      });
    }

    // 세 조건 동시
    var both = SC.assign(baseOpts({
      pins: [{ key: '김민준', seatId: '0-1' }],
      frontKeys: ['김민준', '이서연', '박도윤'],
      frontRows: 2,
      separate: [['이서연', '박도윤'], ['최서윤', '정하준']],
      rng: seeded(7)
    }));
    eq(both.violations.length, 0, 'D5 고정석+앞자리+떨어뜨리기 동시에 만족');
    eq(both.seatOf['김민준'], '0-1', 'D5 고정석 자리 유지');
    ok(['이서연', '박도윤'].every(function (k) { return SC.parseSeatId(both.seatOf[k]).row < 2; }), 'D5 앞자리 유지');

    // 학생 수 < 자리 수
    var few = students.slice(0, 10);
    var rl = SC.assign(baseOpts({ students: few, rng: seeded(3) }));
    eq(Object.keys(rl.placement).length, 10, 'D6 학생 10명 < 24자리 → 10명 배치');
    eq(rl.violations.length, 0, 'D6 위반 없음');
    eq(rl.stats.enabledSeats, 24, 'D6 사용 가능 자리 24');
    eq(rl.stats.placed, 10, 'D6 placed 10');

    // 좌석이 모자라면 앞자리 우선 학생이 먼저
    var many = students.concat(SC.parseStudents('25 정가온 남\n26 오하람 여'));
    var rcap = SC.assign(baseOpts({
      rows: 2, cols: 4, deskType: SC.DESK_SINGLE, students: many, frontKeys: ['정가온', '오하람'], frontRows: 1,
      rng: seeded(5)
    }));
    eq(Object.keys(rcap.placement).length, 8, 'D7 26명 vs 8자리 → 8명만 배치');
    eq(rcap.unplaced.length, 18, 'D7 미배치 18명');
    eq(countType(rcap.violations, 'unplaced'), 18, 'D7 미배치 위반 18건');
    ok(rcap.seatOf['정가온'] && rcap.seatOf['오하람'], 'D7 앞자리 우선 학생은 자리를 받음');
    ok(['정가온', '오하람'].every(function (k) { return SC.parseSeatId(rcap.seatOf[k]).row < 1; }), 'D7 앞자리 우선 학생은 앞줄');
    eq(countType(rcap.violations, 'front'), 0, 'D7 앞자리 위반 없음');

    // 사용 안 함 자리
    var dis = SC.assign(baseOpts({ disabled: ['0-0', '0-1'], rng: seeded(9) }));
    eq(countType(dis.violations, 'unplaced'), 2, 'D8 사용 안 함 2자리 → 2명 미배치');
    ok(!dis.placement['0-0'] && !dis.placement['0-1'], 'D8 사용 안 함 자리는 비어 있음');
    eq(dis.stats.enabledSeats, 22, 'D8 사용 가능 자리 22');
    eq(Object.keys(dis.placement).length, 22, 'D8 22자리 채움');

    // 모든 자리 사용 안 함
    var allOff = [];
    SC.buildSeats(2, 2).forEach(function (s) { allOff.push(s.id); });
    var r0 = SC.assign(baseOpts({ rows: 2, cols: 2, deskType: SC.DESK_SINGLE, students: students.slice(0, 3), disabled: allOff, rng: seeded(1) }));
    eq(Object.keys(r0.placement).length, 0, 'D9 모든 자리 사용 안 함 → 0명 배치');
    eq(countType(r0.violations, 'unplaced'), 3, 'D9 미배치 3명');

    // 학생 없음
    var rEmpty = SC.assign(baseOpts({ students: [], rng: seeded(1) }));
    eq(Object.keys(rEmpty.placement).length, 0, 'D10 학생 없으면 빈 배치');
    eq(rEmpty.violations.length, 0, 'D10 위반 없음');

    // 같은 seed → 같은 결과
    var a1 = SC.assign(baseOpts({ rng: seeded(42) }));
    var a2 = SC.assign(baseOpts({ rng: seeded(42) }));
    eq(JSON.stringify(a1.placement), JSON.stringify(a2.placement), 'D11 같은 seed 는 같은 배치');

    // 존재하지 않는 학생의 조건은 무시
    var rGhost = SC.assign(baseOpts({
      pins: [{ key: '없는학생', seatId: '0-0' }],
      frontKeys: ['없는학생'],
      separate: [['없는학생', '김민준']],
      rng: seeded(2)
    }));
    eq(rGhost.violations.length, 0, 'D12 명단에 없는 학생 조건은 무시');
  }());

  /* ====================================================================
     E. 배치 — 불가능한 조건(최선 배치 + 미충족 안내)
     ==================================================================== */
  section('E. 불가능한 조건');
  (function () {
    // 앞 1줄 2자리인데 우선 학생 3명
    var r1 = SC.assign(baseOpts({
      rows: 2, cols: 2, deskType: SC.DESK_SINGLE, students: students.slice(0, 4),
      frontKeys: keys.slice(0, 3), frontRows: 1, rng: seeded(1)
    }));
    eq(Object.keys(r1.placement).length, 4, 'E1 불가능해도 4명 모두 배치(최선)');
    eq(countType(r1.violations, 'front'), 1, 'E1 앞자리 위반은 최소 1건만');
    eq(r1.stats.allSatisfied, false, 'E1 allSatisfied=false');

    // 1줄 2자리에 떨어뜨리기 → 피할 수 없음
    var r2 = SC.assign(baseOpts({
      rows: 1, cols: 2, deskType: SC.DESK_SINGLE, students: students.slice(0, 2),
      separate: [[keys[0], keys[1]]], rng: seeded(1)
    }));
    eq(Object.keys(r2.placement).length, 2, 'E2 자리 2개에 2명 배치');
    eq(countType(r2.violations, 'separate'), 1, 'E2 떨어뜨리기 위반 1건 보고');
    eq(r2.violations[0].sameDesk, false, 'E2 개별 책상이므로 sameDesk=false');

    // 짝꿍 1책상(2자리)에 2명 떨어뜨리기
    var r2b = SC.assign(baseOpts({
      rows: 1, cols: 2, deskType: SC.DESK_PAIR, students: students.slice(0, 2),
      separate: [[keys[0], keys[1]]], rng: seeded(1)
    }));
    eq(countType(r2b.violations, 'separate'), 1, 'E2b 같은 짝도 위반 1건');
    eq(r2b.violations[0].sameDesk, true, 'E2b sameDesk=true');

    // 같은 자리에 두 명 고정
    var r3 = SC.assign(baseOpts({
      rows: 2, cols: 2, deskType: SC.DESK_SINGLE, students: students.slice(0, 4),
      pins: [{ key: keys[0], seatId: '0-0' }, { key: keys[1], seatId: '0-0' }], rng: seeded(1)
    }));
    eq(Object.keys(r3.placement).length, 4, 'E3 충돌 고정석이어도 4명 배치');
    eq(r3.seatOf[keys[0]], '0-0', 'E3 먼저 지정한 고정석 유지');
    ok(r3.violations.some(function (v) { return v.type === 'pin' && v.key === keys[1]; }), 'E3 뒤엣 고정석은 미충족으로 보고');

    // 사용 안 함 자리에 고정
    var r4 = SC.assign(baseOpts({
      rows: 2, cols: 2, deskType: SC.DESK_SINGLE, students: students.slice(0, 4),
      disabled: ['0-0'], pins: [{ key: keys[0], seatId: '0-0' }], rng: seeded(1)
    }));
    ok(r4.seatOf[keys[0]] !== '0-0', 'E4 사용 안 함 자리에는 고정되지 않음');
    ok(r4.violations.some(function (v) { return v.type === 'pin' && v.key === keys[0]; }), 'E4 고정석 미충족 보고');

    // 위반이 겹치는 경우: 자리 부족 + 앞자리 우선
    var r5 = SC.assign(baseOpts({
      rows: 1, cols: 2, deskType: SC.DESK_SINGLE, students: students.slice(0, 4),
      frontKeys: keys.slice(0, 3), frontRows: 1, rng: seeded(2)
    }));
    eq(Object.keys(r5.placement).length, 2, 'E5 자리 2개 → 2명 배치');
    eq(countType(r5.violations, 'unplaced'), 2, 'E5 미배치 2건');
    eq(r5.stats.allSatisfied, false, 'E5 allSatisfied=false');
  }());

  /* ====================================================================
     F. 남녀 교차 배치
     ==================================================================== */
  section('F. 남녀 교차 배치');
  (function () {
    for (var seed = 1; seed <= 5; seed++) {
      var r = SC.assign(baseOpts({ cross: true, rng: seeded(seed) }));
      eq(r.violations.length, 0, 'F1 교차 배치도 하드 조건 유지 (seed ' + seed + ')');
      eq(r.stats.crossTotal, 12, 'F1 짝 12쌍 (seed ' + seed + ')');
      eq(r.stats.crossScore, 12, 'F1 12쌍 모두 남녀 짝 (seed ' + seed + ')');
    }
    var single = SC.assign(baseOpts({ deskType: SC.DESK_SINGLE, cross: true, rng: seeded(3) }));
    eq(single.stats.crossTotal, 20, 'F2 개별 4행×6열 이웃 20쌍');
    eq(single.stats.crossScore, 20, 'F2 20쌍 모두 남녀 번갈아');
    eq(single.violations.length, 0, 'F2 하드 조건 유지');

    var off = SC.assign(baseOpts({ cross: false, rng: seeded(1) }));
    eq(off.violations.length, 0, 'F3 교차 배치 꺼도 정상 배치');

    // 교차 배치 + 떨어뜨리기 동시
    var mix = SC.assign(baseOpts({
      cross: true, separate: [['김민준', '이서연'], ['박도윤', '최서윤']],
      frontKeys: ['김민준', '박도윤'], frontRows: 2, rng: seeded(11)
    }));
    eq(mix.violations.length, 0, 'F4 교차+떨어뜨리기+앞자리 동시 만족');
    eq(mix.stats.crossScore, 12, 'F4 교차 12/12');
  }());

  /* ====================================================================
     G. 맞바꾸기·조건 재평가
     ==================================================================== */
  section('G. 맞바꾸기·조건 재평가');
  (function () {
    var r = SC.assign(baseOpts({
      separate: [['김민준', '이서연']], frontKeys: ['박도윤'], frontRows: 2, rng: seeded(4)
    }));
    var pl = r.placement;

    // 두 자리 맞바꾸기
    var sa = r.seatOf['김민준'], sb = r.seatOf['최서윤'];
    var ka = pl[sa], kb = pl[sb];
    var sw = SC.swap(pl, sa, sb);
    eq(sw[sa], kb, 'G1 맞바꾸기: A 자리에 B');
    eq(sw[sb], ka, 'G1 맞바꾸기: B 자리에 A');
    eq(pl[sa], ka, 'G1 원본 placement 는 그대로');
    eq(Object.keys(sw).length, 24, 'G1 자리 수 유지');

    // 빈 자리와 맞바꾸면 이동
    var few = students.slice(0, 3);
    var rf = SC.assign(baseOpts({ students: few, rng: seeded(4) }));
    var occ = rf.seatOf['김민준'];
    var empt = SC.buildSeats(4, 6).map(function (s) { return s.id; }).filter(function (id) { return !rf.placement[id]; })[0];
    var mv = SC.swap(rf.placement, occ, empt);
    ok(mv[empt] === '김민준' && !mv[occ], 'G2 빈 자리와 맞바꾸면 그 자리로 이동');
    eq(Object.keys(mv).length, 3, 'G2 학생 수 유지');

    // 맞바꾼 뒤 조건이 깨지는지 재평가
    var vio0 = SC.evaluate(baseOpts({ separate: [['김민준', '이서연']] }), pl);
    eq(vio0.length, 0, 'G3 원래 배치는 떨어뜨리기 만족');
    // 김민준을 이서연 옆(오른쪽 또는 왼쪽)으로 옮겨 위반 만들기
    var eSeat = SC.parseSeatId(r.seatOf['이서연']);
    var neighborId = SC.seatId(eSeat.row, eSeat.col === 5 ? 4 : eSeat.col + 1);
    var other = pl[neighborId];
    var moved = SC.swap(pl, r.seatOf['김민준'], other ? neighborId : neighborId);
    // other 자리의 학생과 맞바꾸면 김민준이 이서연 옆에 옴
    var vio1 = SC.evaluate(baseOpts({ separate: [['김민준', '이서연']] }), moved);
    eq(vio1.length, 1, 'G3 옆으로 옮기면 떨어뜨리기 위반 감지');
    eq(vio1[0].type, 'separate', 'G3 위반 종류 separate');

    // 앞자리 위반 재평가
    var farId = '3-5';
    var farOccupant = pl[farId];
    var priSeat = r.seatOf['박도윤'];
    var m2 = SC.swap(pl, priSeat, farId);
    var vio2 = SC.evaluate(baseOpts({ frontKeys: ['박도윤'], frontRows: 2 }), m2);
    ok(vio2.some(function (v) { return v.type === 'front' && v.key === '박도윤'; }), 'G4 뒤줄로 옮기면 앞자리 위반 감지');
    ok(!!farOccupant && !!priSeat, 'G4 자리 유효');

    // 고정석 위반 재평가
    var pinPl = SC.swap(r.placement, r.seatOf['정하준'], '3-0');
    var vio3 = SC.evaluate(baseOpts({ pins: [{ key: '정하준', seatId: r.seatOf['정하준'] }] }), pinPl);
    ok(vio3.some(function (v) { return v.type === 'pin' && v.key === '정하준'; }), 'G5 고정석을 옮기면 pin 위반 감지');

    // 맞바꾸기 차단 이유
    eq(SC.swapBlockReason(pl, '0-0', '0-0', [], {}), 'same', 'G6 같은 자리');
    eq(SC.swapBlockReason(pl, '0-0', '0-1', [{ key: '김민준', seatId: '0-0' }], {}), 'pinned', 'G6 고정석 포함');
    eq(SC.swapBlockReason(pl, '0-0', '0-1', [], { '0-1': true }), 'disabled', 'G6 사용 안 함 자리');
    eq(SC.swapBlockReason({}, '0-0', '0-1', [], {}), 'empty', 'G6 둘 다 빈 자리');
    eq(SC.swapBlockReason(pl, '0-0', '0-1', [], {}), null, 'G6 일반 맞바꾸기 가능');
    eq(SC.swapBlockReason({ '0-0': '김민준' }, '0-0', '0-1', [], {}), null, 'G6 빈 자리로 이동 가능');
  }());

  /* ====================================================================
     H. 요약(summarize) 일관성
     ==================================================================== */
  section('H. summarize');
  (function () {
    var opts = baseOpts({ frontKeys: ['김민준'], frontRows: 2, separate: [['김민준', '이서연']] });
    var r = SC.assign(opts);
    var sum = SC.summarize(opts, r.placement);
    eq(JSON.stringify(sum.violations), JSON.stringify(r.violations), 'H1 summarize 위반 목록이 assign 과 같음');
    eq(sum.stats.placed, 24, 'H1 placed 24');
    eq(sum.stats.students, 24, 'H1 students 24');
    eq(sum.stats.enabledSeats, 24, 'H1 enabledSeats 24');

    var opts2 = baseOpts({ disabled: ['0-0'] });
    var part = {};
    part['1-1'] = '김민준';
    var s2 = SC.summarize(opts2, part);
    eq(countType(s2.violations, 'unplaced'), 23, 'H2 1명만 배치 → 23명 미배치');
    eq(s2.unplaced.length, 23, 'H2 unplaced 23');
    eq(s2.stats.enabledSeats, 23, 'H2 enabledSeats 23');
    eq(s2.stats.placed, 1, 'H2 placed 1');
  }());

  var head = '자리 배치기 테스트 — 통과 ' + pass + ' / 실패 ' + fail;
  if (typeof console !== 'undefined' && console.log) {
    if (fail) console.log(logs.join('\n'));
    console.log(head);
  }
  if (fail) throw new Error(head + '\n' + logs.join('\n'));
  return head;
}());
