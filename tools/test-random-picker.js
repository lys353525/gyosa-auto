/* 발표·모둠 랜덤 뽑기 — 핵심 로직 단위 테스트
   실행:
     node tools/test-random-picker.js
   Node 가 없으면 QuickJS 로 같은 파일을 돌립니다 (tools/run-random-tests.py).
   실패가 하나라도 있으면 마지막에 throw 합니다. */
(function () {
  'use strict';

  var RC;
  if (typeof require === 'function' && typeof module === 'object') {
    RC = require('../static/tools/random-core.js');
  } else {
    RC = (typeof globalThis !== 'undefined' ? globalThis : this).RandomCore;
  }
  if (!RC) throw new Error('RandomCore 를 불러오지 못했습니다.');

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
  function names(items) { return items.map(function (it) { return it.name; }).join(','); }
  function keys(items) { return items.map(function (it) { return it.key; }).join(','); }
  function flat(groups) {
    return groups.reduce(function (acc, gr) { return acc.concat(gr); }, []);
  }
  function sortedKeys(items) {
    return items.map(function (it) { return it.key; }).sort().join('|');
  }

  /* ====================================================================
     A. 명단 파싱
     ==================================================================== */
  section('A. 명단 파싱');
  (function () {
    var p = RC.parseNames('김민준\n이서연\n박도윤');
    eq(p.length, 3, 'A1 줄바꿈 3명');
    eq(names(p), '김민준,이서연,박도윤', 'A1 이름 순서');
    eq(p[0].key, '김민준', 'A1 key = 이름');
    eq(p[0].gender, null, 'A1 태그 없으면 gender null');
    eq(p[0].role, '', 'A1 태그 없으면 role 빈 문자열');

    var pc = RC.parseNames('김민준, 이서연 ,박도윤');
    eq(pc.length, 3, 'A2 쉼표 구분 3명');
    eq(pc[1].name, '이서연', 'A2 쉼표 앞뒤 공백 제거');

    var ps = RC.parseNames('1모둠; 2모둠 ;3모둠');
    eq(ps.length, 3, 'A3 세미콜론 구분 3개');
    eq(ps[0].name, '1모둠', 'A3 모둠명 그대로');

    var pg = RC.parseNames('김민준 남\n이서연 여\n박도윤 남자\n최서윤 여학생');
    eq(pg[0].name, '김민준', 'A4 공백 성별 태그 이름 분리');
    eq(pg[0].gender, 'M', 'A4 남 → M');
    eq(pg[1].gender, 'F', 'A4 여 → F');
    eq(pg[2].gender, 'M', 'A4 남자 → M');
    eq(pg[3].gender, 'F', 'A4 여학생 → F');

    var pn = RC.parseNames('1 김민준 남\n2 이서연 여');
    eq(pn[0].name, '1 김민준', 'A5 번호+이름+성별 → 이름에 번호 유지');
    eq(pn[0].gender, 'M', 'A5 번호+이름+성별 → 남');

    var pr = RC.parseNames('박도윤:기록\n정하준(발표)\n강지우:남');
    eq(pr[0].name, '박도윤', 'A6 콜론 역할 태그 이름');
    eq(pr[0].role, '기록', 'A6 콜론 역할 태그');
    eq(pr[0].gender, null, 'A6 역할 태그는 gender null');
    eq(pr[1].name, '정하준', 'A6 괄호 역할 태그 이름');
    eq(pr[1].role, '발표', 'A6 괄호 역할 태그');
    eq(pr[2].gender, 'M', 'A6 콜론 성별 태그');
    eq(pr[2].role, '', 'A6 콜론 성별은 역할 아님');

    var pd = RC.parseNames('김민준\n김민준\n이서연');
    eq(pd.length, 3, 'A7 같은 이름도 각각 유지');
    eq(pd[0].key, '김민준', 'A7 첫 번째 key');
    eq(pd[1].key, '김민준#2', 'A7 두 번째 key 중복 회피');
    eq(pd[2].key, '이서연', 'A7 뒤 이름 key');
    ok(pd[0].key !== pd[1].key, 'A7 key 유일');

    var pe = RC.parseNames('  \n\n , ,\n');
    eq(pe.length, 0, 'A8 빈 항목만 있으면 0명');
    eq(RC.parseNames('').length, 0, 'A8 빈 문자열 0명');
    eq(RC.parseNames(null).length, 0, 'A8 null 0명');

    var ph = RC.parseNames('번호 이름 성별\n1 김민준 남\n2 이서연 여');
    eq(ph.length, 2, 'A9 머리글 줄 건너뜀');
    eq(ph[0].name, '1 김민준', 'A9 머리글 뒤 첫 학생');

    var pt = RC.parseNames('김민준\t남\n이서연\t여');
    eq(pt.length, 2, 'A10 탭 구분 2명');
    eq(pt[0].name, '김민준', 'A10 탭 구분 이름');
    eq(pt[0].gender, 'M', 'A10 탭 구분 성별');
  }());

  /* ====================================================================
     B. 익명 번호 생성
     ==================================================================== */
  section('B. 익명 번호 생성');
  (function () {
    var r = RC.rangeItems(30);
    eq(r.length, 30, 'B1 1~30 → 30명');
    eq(r[0].name, '1번', 'B1 첫 이름 1번');
    eq(r[29].name, '30번', 'B1 마지막 이름 30번');
    eq(r[14].number, 15, 'B1 number 필드');
    ok(r.every(function (it) { return it.gender === null && it.role === ''; }), 'B1 번호는 태그 없음');

    var keysSeen = {};
    r.forEach(function (it) { keysSeen[it.key] = true; });
    eq(Object.keys(keysSeen).length, 30, 'B2 key 30개 모두 다름');

    eq(RC.rangeItems(0).length, 1, 'B3 0 → 최소 1명');
    eq(RC.rangeItems(-5).length, 1, 'B3 음수 → 최소 1명');
    eq(RC.rangeItems(500).length, RC.MAX_NUMBER, 'B3 200 초과 → 200명 고정');
    eq(RC.rangeItems('abc').length, RC.DEFAULT_NUMBER, 'B3 숫자 아님 → 기본 30명');
    eq(RC.rangeItems('').length, RC.DEFAULT_NUMBER, 'B3 빈 값 → 기본 30명');
    eq(RC.rangeItems(12).length, 12, 'B3 12 → 12명');

    var txt = RC.rangeText(5);
    eq(txt, '1번\n2번\n3번\n4번\n5번', 'B4 rangeText 5줄');
    var parsed = RC.parseNames(txt);
    eq(parsed.length, 5, 'B4 rangeText 를 다시 파싱하면 5명');
    eq(parsed[4].name, '5번', 'B4 파싱 결과 이름 유지');
    eq(RC.rangeText(30).split('\n').length, 30, 'B4 기본 30줄');
  }());

  /* ====================================================================
     C. 제외(결석자) 반영 · 요약
     ==================================================================== */
  section('C. 제외 반영');
  (function () {
    var r = RC.rangeItems(10);
    eq(RC.activeItems(r, []).length, 10, 'C1 제외 없음 10명');
    eq(RC.activeItems(r, ['n1', 'n2']).length, 8, 'C1 배열 제외 2명 → 8명');
    eq(RC.activeItems(r, { n1: true, n3: true }).length, 8, 'C1 객체 제외 2명 → 8명');
    eq(RC.activeItems(r, { n1: false }).length, 10, 'C1 false 는 제외 아님');
    var act = RC.activeItems(r, ['n5']);
    ok(!act.some(function (it) { return it.key === 'n5'; }), 'C1 제외된 key 빠짐');
    eq(act[0].key, 'n1', 'C1 나머지 순서 유지');
    eq(RC.activeItems(r, ['없는키']).length, 10, 'C1 없는 key 무시');
    eq(RC.activeItems(r, r.map(function (it) { return it.key; })).length, 0, 'C1 전원 제외 → 0명');
    eq(RC.activeItems([], ['n1']).length, 0, 'C1 빈 명단 → 0명');

    var s = RC.summarize(RC.parseNames('김민준 남\n이서연 여\n박도윤 남\n최서윤 여\n정하준 남\n강지우:기록\n조은우:기록\n윤서아:발표'));
    eq(s.total, 8, 'C2 summarize total');
    eq(s.male, 3, 'C2 summarize male');
    eq(s.female, 2, 'C2 summarize female');
    eq(s.untagged, 3, 'C2 summarize untagged');
    eq(s.roles['기록'], 2, 'C2 역할 기록 2');
    eq(s.roleKinds, 2, 'C2 역할 종류 2');
    var s0 = RC.summarize([]);
    eq(s0.total, 0, 'C2 빈 요약 total 0');
    eq(s0.roleKinds, 0, 'C2 빈 요약 roleKinds 0');
  }());

  /* ====================================================================
     D. 섞기
     ==================================================================== */
  section('D. 섞기');
  (function () {
    var r = RC.rangeItems(30);
    var orig = keys(r);
    var sh = RC.shuffle(r, seeded(7));
    eq(sh.length, 30, 'D1 길이 유지');
    eq(keys(r), orig, 'D1 원본 배열은 그대로');
    eq(sortedKeys(sh), sortedKeys(r), 'D1 모든 항목 한 번씩(순열)');
    ok(keys(sh) !== orig, 'D1 실제로 순서가 바뀜');

    var a = keys(RC.shuffle(RC.rangeItems(30), seeded(99)));
    var b = keys(RC.shuffle(RC.rangeItems(30), seeded(99)));
    eq(a, b, 'D2 같은 씨앗이면 같은 결과');

    var c = keys(RC.shuffle(RC.rangeItems(30), seeded(100)));
    ok(a !== c, 'D2 다른 씨앗이면 다른 결과');

    var empty = RC.shuffle([], seeded(1));
    eq(empty.length, 0, 'D3 빈 배열');
    var one = RC.shuffle(['x'], seeded(1));
    eq(one.join(''), 'x', 'D3 한 개 그대로');
  }());

  /* ====================================================================
     E. 뽑기 (중복 제외)
     ==================================================================== */
  section('E. 뽑기');
  (function () {
    var r = RC.rangeItems(30);
    var p1 = RC.pickFrom(r, 1, seeded(5));
    eq(p1.length, 1, 'E1 1명 뽑기 → 1명');
    ok(r.some(function (it) { return it.key === p1[0].key; }), 'E1 뽑힌 사람은 pool 안에 있음');

    var p3 = RC.pickFrom(r, 3, seeded(11));
    eq(p3.length, 3, 'E2 3명 뽑기 → 3명');
    var p3keys = p3.map(function (it) { return it.key; });
    eq(p3keys.filter(function (k, i) { return p3keys.indexOf(k) === i; }).length, 3, 'E2 서로 중복 없음');

    var p5 = RC.pickFrom(r, 5, seeded(21));
    eq(p5.length, 5, 'E3 5명 뽑기 → 5명');
    eq(new Set(p5.map(function (it) { return it.key; })).size, 5, 'E3 5명 모두 다름');

    var small = RC.rangeItems(3);
    var over = RC.pickFrom(small, 5, seeded(2));
    eq(over.length, 3, 'E4 남은 인원보다 많이 요청 → 남은 만큼만');
    eq(sortedKeys(over), sortedKeys(small), 'E4 남은 인원 전부 포함');

    eq(RC.pickFrom([], 1, seeded(1)).length, 0, 'E5 빈 pool → 0명');
    eq(RC.pickFrom(r, 0, seeded(1)).length, 1, 'E5 0 요청은 최소 1명으로 보정');
    eq(RC.pickFrom(r, 'x', seeded(1)).length, 1, 'E5 숫자 아님 → 1명');

    var first = RC.pickFrom(r, 2, seeded(3));
    var rest = RC.activeItems(r, first.map(function (it) { return it.key; }));
    eq(rest.length, 28, 'E6 1회 2명 뽑은 뒤 pool 28명');
    var second = RC.pickFrom(rest, 2, seeded(4));
    var overlap = second.filter(function (it) { return first.some(function (f) { return f.key === it.key; }); });
    eq(overlap.length, 0, 'E6 이어서 뽑아도 earlier 뽑힌 사람과 겹치지 않음');
    eq(RC.pickFrom(rest, 2, seeded(3)).map(function (it) { return it.key; }).join(), RC.pickFrom(rest, 2, seeded(3)).map(function (it) { return it.key; }).join(), 'E6 같은 씨앗 같은 뽑기 결과');

    // 여러 번 돌려 모든 사람이 한 번쯤은 뽑히는지(편중 방지)
    var hits = {};
    var rng = seeded(1234);
    for (var t = 0; t < 300; t++) {
      var one = RC.pickFrom(r, 1, rng)[0];
      hits[one.key] = (hits[one.key] || 0) + 1;
    }
    var kinds = Object.keys(hits).length;
    ok(kinds >= 25, 'E7 300회 1명 뽑기에서 25명 이상 등장', '실제 ' + kinds + '명');
    var maxHit = Math.max.apply(null, Object.keys(hits).map(function (k) { return hits[k]; }));
    ok(maxHit < 30, 'E7 특정인 편중 없음(최다 30회 미만)', '실제 최다 ' + maxHit);

    // 중복 제외 흐름: 30명을 30번 뽑으면 전원
    var pool = r.slice();
    var drawn = [];
    var rng2 = seeded(42);
    for (var i = 0; i < 30; i++) {
      var pick = RC.pickFrom(pool, 1, rng2);
      drawn.push(pick[0]);
      pool = RC.activeItems(pool, [pick[0].key]);
    }
    eq(pool.length, 0, 'E8 30명을 차례로 다 뽑으면 pool 0');
    eq(new Set(drawn.map(function (it) { return it.key; })).size, 30, 'E8 30번 뽑은 사람 모두 다름');
  }());

  /* ====================================================================
     F. 모둠 편성 — 수·크기
     ==================================================================== */
  section('F. 모둠 편성');
  (function () {
    var r = RC.rangeItems(30);

    eq(RC.planGroupCount(30, 'count', 6), 6, 'F1 30명·6모둠');
    eq(RC.planGroupCount(30, 'count', 2), 2, 'F1 최소 2모둠');
    eq(RC.planGroupCount(30, 'count', 10), 10, 'F1 최대 10모둠');
    eq(RC.planGroupCount(30, 'count', 1), 2, 'F1 1모둠 요청 → 2모둠로 보정');
    eq(RC.planGroupCount(30, 'count', 50), 10, 'F1 50모둠 요청 → 10모둠로 보정');
    eq(RC.planGroupCount(5, 'count', 10), 5, 'F1 인원보다 모둠이 많으면 인원만큼');
    eq(RC.planGroupCount(30, 'size', 4), 8, 'F1 30명·모둠당 4명 → 8모둠');
    eq(RC.planGroupCount(30, 'size', 5), 6, 'F1 30명·모둠당 5명 → 6모둠');
    eq(RC.planGroupCount(25, 'size', 5), 5, 'F1 25명·모둠당 5명 → 5모둠');
    eq(RC.planGroupCount(26, 'size', 5), 6, 'F1 26명·모둠당 5명 → 6모둠');
    eq(RC.planGroupCount(0, 'count', 6), 0, 'F1 0명 → 0모둠');
    eq(RC.planGroupCount(30, 'count', 'x'), 6, 'F1 잘못된 값 → 기본 6모둠');

    eq(RC.groupSizes(30, 6).join(','), '5,5,5,5,5,5', 'F2 30/6 균등');
    eq(RC.groupSizes(25, 4).join(','), '7,6,6,6', 'F2 25/4 나머지 배분');
    eq(RC.groupSizes(31, 6).join(','), '6,5,5,5,5,5', 'F2 31/6 나머지 1');
    eq(RC.groupSizes(5, 0).join(','), '', 'F2 모둠 0이면 빈 배열');
    eq(RC.groupSizes(0, 0).join(','), '', 'F2 0명 0모둠 빈 배열');

    // 30명 → 6모둠
    var res = RC.makeGroups(r, { mode: 'count', value: 6, balance: 'random', rng: seeded(1) });
    eq(res.count, 6, 'F3 모둠 6개');
    eq(res.groups.length, 6, 'F3 groups 길이 6');
    eq(res.sizes.join(','), '5,5,5,5,5,5', 'F3 각 모둠 5명');
    ok(res.groups.every(function (g) { return g.length === 5; }), 'F3 빈 모둠 없음');
    eq(sortedKeys(flat(res.groups)), sortedKeys(r), 'F3 모든 인원이 정확히 한 번씩');
    eq(res.balance, 'random', 'F3 태그 없으면 단순 랜덤');
    var firstGroup = names(res.groups[0]);
    ok(firstGroup !== names(r.slice(0, 5)), 'F3 랜덤 배정(원래 순서 그대로 아님)');

    // 25명 → 4모둠 (나머지)
    var r25 = RC.rangeItems(25);
    var res25 = RC.makeGroups(r25, { mode: 'count', value: 4, balance: 'random', rng: seeded(2) });
    eq(res25.count, 4, 'F4 25명 → 4모둠');
    var s25 = res25.groups.map(function (g) { return g.length; }).sort().join(',');
    eq(s25, '6,6,6,7', 'F4 크기 차이 1 이하');
    eq(sortedKeys(flat(res25.groups)), sortedKeys(r25), 'F4 전원 한 번씩');

    // 모둠당 인원 모드: 30명, 4명씩 → 8모둠
    var resSize = RC.makeGroups(r, { mode: 'size', value: 4, balance: 'random', rng: seeded(3) });
    eq(resSize.count, 8, 'F5 모둠당 4명 → 8모둠');
    eq(resSize.groups.map(function (g) { return g.length; }).join(','), '4,4,4,4,4,4,3,3', 'F5 크기 4·4·…·3·3');
    eq(sortedKeys(flat(resSize.groups)), sortedKeys(r), 'F5 전원 한 번씩');

    // 모둠 수 > 인원
    var r3 = RC.rangeItems(3);
    var res3 = RC.makeGroups(r3, { mode: 'count', value: 10, balance: 'random', rng: seeded(4) });
    eq(res3.count, 3, 'F6 3명·10모둠 → 3모둠');
    eq(res3.groups.map(function (g) { return g.length; }).join(','), '1,1,1', 'F6 각 1명');

    // 모둠 수 1명 이하/빈 명단
    var res0 = RC.makeGroups([], { mode: 'count', value: 6, rng: seeded(5) });
    eq(res0.count, 0, 'F7 빈 명단 → 0모둠');
    eq(res0.groups.length, 0, 'F7 빈 명단 groups 없음');

    // 결정론
    var a = RC.makeGroups(r, { mode: 'count', value: 6, rng: seeded(77) });
    var b = RC.makeGroups(r, { mode: 'count', value: 6, rng: seeded(77) });
    eq(JSON.stringify(a.groups.map(names)), JSON.stringify(b.groups.map(names)), 'F8 같은 씨앗 같은 편성');
    var c = RC.makeGroups(r, { mode: 'count', value: 6, rng: seeded(78) });
    ok(JSON.stringify(a.groups.map(names)) !== JSON.stringify(c.groups.map(names)), 'F8 다른 씨앗 다른 편성');
  }());

  /* ====================================================================
     G. 모둠 편성 — 남녀/역할 균형
     ==================================================================== */
  section('G. 균형 분배');
  (function () {
    function makeTagged(male, female) {
      var out = [];
      for (var i = 1; i <= male; i++) out.push({ key: 'm' + i, name: '남' + i, gender: 'M', role: '' });
      for (var j = 1; j <= female; j++) out.push({ key: 'f' + j, name: '여' + j, gender: 'F', role: '' });
      return out;
    }

    // 30명 (남 15·여 15) → 6모둠: 모둠마다 남 2~3·여 2~3, 크기 5
    var r30 = makeTagged(15, 15);
    var g30 = RC.makeGroups(r30, { mode: 'count', value: 6, balance: 'gender', rng: seeded(10) });
    eq(g30.balance, 'gender', 'G1 성별 균형 적용');
    eq(g30.sizes.join(','), '5,5,5,5,5,5', 'G1 모둠 크기 5 유지');
    var fCounts = g30.groups.map(function (g) { return g.filter(function (it) { return it.gender === 'F'; }).length; });
    var mCounts = g30.groups.map(function (g) { return g.filter(function (it) { return it.gender === 'M'; }).length; });
    ok(fCounts.every(function (c) { return c >= 2 && c <= 3; }), 'G1 모둠별 여 2~3명', fCounts.join(','));
    ok(mCounts.every(function (c) { return c >= 2 && c <= 3; }), 'G1 모둠별 남 2~3명', mCounts.join(','));
    eq(sortedKeys(flat(g30.groups)), sortedKeys(r30), 'G1 전원 한 번씩');
    // 원래 순서(남 몰림 → 여 몰림)가 아니라 섞였는지
    ok(g30.groups[0].some(function (it) { return it.gender === 'M'; }) && g30.groups[0].some(function (it) { return it.gender === 'F'; }), 'G1 한 모둠에 남녀 섞임');

    // 20남·10여 → 6모둠: 크기 5 유지, 여는 모둠마다 1~2명
    var r30b = makeTagged(20, 10);
    var g30b = RC.makeGroups(r30b, { mode: 'count', value: 6, balance: 'gender', rng: seeded(11) });
    eq(g30b.sizes.join(','), '5,5,5,5,5,5', 'G2 20/10 → 크기 5 유지');
    var f2 = g30b.groups.map(function (g) { return g.filter(function (it) { return it.gender === 'F'; }).length; }).sort(function (a, b) { return a - b; });
    ok(f2[0] >= 1 && f2[5] - f2[0] <= 1, 'G2 여 1~2명씩 고르게', f2.join(','));
    eq(sortedKeys(flat(g30b.groups)), sortedKeys(r30b), 'G2 전원 한 번씩');

    // 25명 (남 13·여 12) → 4모둠: 크기 7,6,6,6, 여 2~3명씩
    var r25 = makeTagged(13, 12);
    var g25 = RC.makeGroups(r25, { mode: 'count', value: 4, balance: 'gender', rng: seeded(12) });
    var sz25 = g25.groups.map(function (g) { return g.length; }).sort(function (a, b) { return b - a; }).join(',');
    eq(sz25, '7,6,6,6', 'G3 25명 → 7·6·6·6');
    var f3 = g25.groups.map(function (g) { return g.filter(function (it) { return it.gender === 'F'; }).length; }).sort(function (a, b) { return a - b; });
    ok(f3[3] - f3[0] <= 1, 'G3 여 인원 모둠 간 차이 1 이하', f3.join(','));
    eq(sortedKeys(flat(g25.groups)), sortedKeys(r25), 'G3 전원 한 번씩');

    // 태그 없는 명단 + gender 옵션 → 단순 랜덤으로 떨어짐
    var plain = RC.rangeItems(12);
    var gPlain = RC.makeGroups(plain, { mode: 'count', value: 3, balance: 'gender', rng: seeded(13) });
    eq(gPlain.balance, 'random', 'G4 태그 없으면 단순 랜덤으로 폴백');
    eq(gPlain.sizes.join(','), '4,4,4', 'G4 폴백 크기 균등');

    // 일부만 성별 태그가 있어도 균형 시도 + 전원 배정
    var partial = makeTagged(4, 4).concat(RC.rangeItems(4));
    var gPart = RC.makeGroups(partial, { mode: 'count', value: 4, balance: 'gender', rng: seeded(14) });
    eq(gPart.balance, 'gender', 'G5 일부 태그만 있어도 성별 균형 적용');
    eq(gPart.sizes.join(','), '3,3,3,3', 'G5 크기 균등');
    eq(sortedKeys(flat(gPart.groups)), sortedKeys(partial), 'G5 전원 한 번씩');

    // 역할 균형: 역할 3종(발표·기록·진행) 6명씩 = 18명 → 6모둠 → 각 모둠 역할 1명씩
    var roleNames = ['발표', '기록', '진행'];
    var roleItems = [];
    roleNames.forEach(function (r) {
      for (var i = 1; i <= 6; i++) roleItems.push({ key: r + i, name: r + i, gender: null, role: r });
    });
    var gRole = RC.makeGroups(roleItems, { mode: 'count', value: 6, balance: 'role', rng: seeded(15) });
    eq(gRole.balance, 'role', 'G6 역할 균형 적용');
    eq(gRole.sizes.join(','), '3,3,3,3,3,3', 'G6 모둠 크기 3');
    ok(gRole.groups.every(function (g) {
      var roles = g.map(function (it) { return it.role; }).sort().join(',');
      return roles === '기록,발표,진행' || roles === '기록,발표,진행';
    }), 'G6 각 모둠이 역할 3종을 하나씩');
    eq(sortedKeys(flat(gRole.groups)), sortedKeys(roleItems), 'G6 전원 한 번씩');

    // 역할 태그 없는 명단 + role 옵션 → 랜덤 폴백
    var gNoRole = RC.makeGroups(plain, { mode: 'count', value: 3, balance: 'role', rng: seeded(16) });
    eq(gNoRole.balance, 'random', 'G7 역할 태그 없으면 랜덤 폴백');

    // 성별·역할 둘 다 있는 명단에서 gender 옵션은 gender 기준
    var mixed = RC.parseNames('김민준 남:발표\n이서연 여:기록\n박도윤 남:기록\n최서윤 여:발표\n정하준 남\n강지우 여');
    eq(mixed[0].name, '김민준', 'G8 성별+역할 함께 적은 항목 이름');
    eq(mixed[0].gender, 'M', 'G8 성별+역할 함께 적은 항목 성별');
    eq(mixed[0].role, '발표', 'G8 성별+역할 함께 적은 항목 역할');
    eq(RC.summarize(mixed).female, 3, 'G8 여 3명 인식');
    var gMix = RC.makeGroups(mixed, { mode: 'count', value: 2, balance: 'gender', rng: seeded(17) });
    eq(gMix.sizes.join(','), '3,3', 'G8 혼합 태그 → 2모둠 3·3');
    var fMix = gMix.groups.map(function (g) { return g.filter(function (it) { return it.gender === 'F'; }).length; }).sort().join(',');
    eq(fMix, '1,2', 'G8 여 3명을 2모둠에 나눠 배정');
  }());

  /* ====================================================================
     H. 모둠 간 자리 바꾸기 · 옮기기
     ==================================================================== */
  section('H. 모둠 자리 바꾸기');
  (function () {
    var base = [
      [{ key: 'a', name: 'A' }, { key: 'b', name: 'B' }],
      [{ key: 'c', name: 'C' }, { key: 'd', name: 'D' }],
      [{ key: 'e', name: 'E' }]
    ];
    var snapshot = JSON.stringify(base);

    var sw = RC.swapMembers(base, { g: 0, m: 0 }, { g: 1, m: 1 });
    eq(names(sw[0]), 'D,B', 'H1 다른 모둠끼리 맞바꾸기 → 모둠0');
    eq(names(sw[1]), 'C,A', 'H1 다른 모둠끼리 맞바꾸기 → 모둠1');
    eq(names(sw[2]), 'E', 'H1 안 건드린 모둠 유지');
    eq(JSON.stringify(base), snapshot, 'H1 원본은 바뀌지 않음');

    var swSame = RC.swapMembers(base, { g: 0, m: 0 }, { g: 0, m: 1 });
    eq(names(swSame[0]), 'B,A', 'H2 같은 모둠 안 맞바꾸기');
    eq(names(swSame[1]), 'C,D', 'H2 다른 모둠 그대로');

    var swNo = RC.swapMembers(base, { g: 0, m: 1 }, { g: 0, m: 1 });
    eq(JSON.stringify(swNo), snapshot, 'H3 같은 자리 → 변화 없음');

    var swBad = RC.swapMembers(base, { g: 0, m: 9 }, { g: 1, m: 0 });
    eq(JSON.stringify(swBad), snapshot, 'H3 없는 index → 변화 없음');
    eq(JSON.stringify(RC.swapMembers(base, null, { g: 0, m: 0 })), snapshot, 'H3 null 위치 → 변화 없음');

    var mv = RC.moveMember(base, { g: 0, m: 0 }, 2);
    eq(names(mv[0]), 'B', 'H4 옮긴 뒤 원래 모둠');
    eq(names(mv[2]), 'E,A', 'H4 옮긴 뒤 대상 모둠 끝에 추가');
    eq(JSON.stringify(base), snapshot, 'H4 원본은 바뀌지 않음');

    var mvSame = RC.moveMember(base, { g: 1, m: 0 }, 1);
    eq(JSON.stringify(mvSame), snapshot, 'H5 같은 모둠으로 옮기기 → 변화 없음');
    var mvBad = RC.moveMember(base, { g: 0, m: 0 }, 9);
    eq(JSON.stringify(mvBad), snapshot, 'H5 없는 모둠 → 변화 없음');
  }());

  /* ====================================================================
     I. 텍스트 내보내기
     ==================================================================== */
  section('I. 텍스트 내보내기');
  (function () {
    var r = RC.rangeItems(4);
    eq(RC.orderToText(r), '1. 1번\n2. 2번\n3. 3번\n4. 4번', 'I1 orderToText 형식');
    eq(RC.orderToText([]), '', 'I1 빈 순서 → 빈 문자열');
    var gs = [
      [{ key: 'a', name: '김민준' }, { key: 'b', name: '이서연' }],
      [{ key: 'c', name: '박도윤' }]
    ];
    eq(RC.groupsToText(gs), '1모둠: 김민준, 이서연\n2모둠: 박도윤', 'I2 groupsToText 형식');
    eq(RC.groupsToText([]), '', 'I2 빈 모둠 → 빈 문자열');
    eq(RC.namesOf(gs[0]), '김민준, 이서연', 'I3 namesOf');
    eq(RC.namesOf([]), '', 'I3 namesOf 빈 배열');
  }());

  var head = '발표·모둠 랜덤 뽑기 테스트 — 통과 ' + pass + ' / 실패 ' + fail;
  if (typeof console !== 'undefined' && console.log) {
    if (fail) console.log(logs.join('\n'));
    console.log(head);
  }
  if (fail) throw new Error(head + '\n' + logs.join('\n'));
  return head;
}());
