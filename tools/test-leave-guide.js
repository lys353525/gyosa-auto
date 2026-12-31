/* 교사·학생 복무·경조사 휴가 계산기 — 핵심 로직 단위 테스트
   실행:
     node tools/test-leave-guide.js
   Node 가 없으면 QuickJS 로 같은 파일을 돌립니다 (tools/run-leave-tests.py).
   실패가 하나라도 있으면 마지막에 throw 합니다. */
(function () {
  'use strict';

  var LC;
  if (typeof require === 'function' && typeof module === 'object') {
    LC = require('../static/tools/leave-core.js');
  } else {
    LC = (typeof globalThis !== 'undefined' ? globalThis : this).LeaveCore;
  }
  if (!LC) throw new Error('LeaveCore 를 불러오지 못했습니다.');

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

  function T(typeId, date, extra) {
    var o = { scope: 'teacher', typeId: typeId, date: date, deathStart: 'same', remoteDays: 0 };
    if (extra) for (var k in extra) if (extra.hasOwnProperty(k)) o[k] = extra[k];
    return LC.calcLeave(o);
  }
  function S(typeId, date, extra) {
    var o = { scope: 'student', typeId: typeId, date: date, deathStart: 'same', extraExcluded: [] };
    if (extra) for (var k in extra) if (extra.hasOwnProperty(k)) o[k] = extra[k];
    return LC.calcLeave(o);
  }
  function dates(r) { return r.leaveDates.join(','); }

  /* ======================================================================
     공휴일 데이터 (2026·2027)
     ====================================================================== */
  section('공휴일 데이터 — 2026년 22일 / 2027년 24일');
  eq(LC.holidayList(2026).length, 22, '2026년 공휴일 22일');
  eq(LC.holidayList(2027).length, 24, '2027년 공휴일 24일');
  eq(LC.holidayName('2026-01-01'), '신정', '2026-01-01 신정');
  eq(LC.holidayName('2026-02-17'), '설날', '2026 설날 2.17');
  eq(LC.holidayName('2026-03-02'), '삼일절 대체공휴일', '2026 삼일절 대체 3.2');
  eq(LC.holidayName('2026-05-01'), '노동절', '2026 노동절 5.1 공휴일');
  eq(LC.holidayName('2026-05-25'), '부처님오신날 대체공휴일', '2026 부처님오신날 대체 5.25');
  eq(LC.holidayName('2026-06-03'), '전국동시지방선거일', '2026 지방선거일 6.3');
  eq(LC.holidayName('2026-07-17'), '제헌절', '2026 제헌절 7.17 공휴일');
  eq(LC.holidayName('2026-08-17'), '광복절 대체공휴일', '2026 광복절 대체 8.17');
  eq(LC.holidayName('2026-09-25'), '추석', '2026 추석 9.25');
  eq(LC.holidayName('2026-10-05'), '개천절 대체공휴일', '2026 개천절 대체 10.5');
  eq(LC.holidayName('2026-12-25'), '기독탄신일', '2026 성탄 12.25');
  eq(LC.holidayName('2026-09-26'), '추석 다음 날', '2026 추석 연휴 마지막(토)');
  eq(LC.holidayName('2026-06-06'), '현충일', '2026 현충일(토)');
  eq(LC.holidayName('2027-02-06'), '설날 전날', '2027 설 연휴 시작 2.6');
  eq(LC.holidayName('2027-02-09'), '설날 대체공휴일', '2027 설 대체 2.9');
  eq(LC.holidayName('2027-05-01'), '노동절', '2027 노동절 5.1');
  eq(LC.holidayName('2027-05-03'), '노동절 대체공휴일', '2027 노동절 대체 5.3');
  eq(LC.holidayName('2027-05-13'), '부처님오신날', '2027 부처님오신날 5.13');
  eq(LC.holidayName('2027-07-19'), '제헌절 대체공휴일', '2027 제헌절 대체 7.19');
  eq(LC.holidayName('2027-08-16'), '광복절 대체공휴일', '2027 광복절 대체 8.16');
  eq(LC.holidayName('2027-09-15'), '추석', '2027 추석 9.15');
  eq(LC.holidayName('2027-10-04'), '개천절 대체공휴일', '2027 개천절 대체 10.4');
  eq(LC.holidayName('2027-10-11'), '한글날 대체공휴일', '2027 한글날 대체 10.11');
  eq(LC.holidayName('2027-12-27'), '기독탄신일 대체공휴일', '2027 성탄 대체 12.27');
  eq(LC.holidayName('2027-06-06'), '현충일', '2027 현충일(일)');
  eq(LC.holidayName('2026-01-02'), null, '2026-01-02 평일은 공휴일 아님');
  eq(LC.holidayName('2028-03-01'), null, '2028년은 공휴일 데이터 없음');
  eq(LC.yearHasHolidayData(2026), true, '2026 데이터 있음');
  eq(LC.yearHasHolidayData(2027), true, '2027 데이터 있음');
  eq(LC.yearHasHolidayData(2028), false, '2028 데이터 없음');

  /* ======================================================================
     날짜 유틸
     ====================================================================== */
  section('날짜 유틸');
  eq(LC.addDays('2026-12-31', 1), '2027-01-01', '연말 +1일');
  eq(LC.addDays('2028-02-28', 1), '2028-02-29', '윤년 2.28 +1');
  eq(LC.addDays('2028-02-29', 1), '2028-03-01', '윤년 2.29 +1');
  eq(LC.dowKo('2026-12-31'), '목', '2026-12-31 목요일');
  eq(LC.dowKo('2027-01-01'), '금', '2027-01-01 금요일');
  eq(LC.parseISO('2027-02-29'), null, '2027-02-29 는 없는 날');
  eq(LC.parseISO('2026-13-01'), null, '13월은 오류');
  eq(LC.formatKo('2026-12-18'), '2026.12.18.(금)', 'formatKo');

  /* ======================================================================
     교사 — 별표 2 일수와 예시
     ====================================================================== */
  section('교사 — 별표 2 경조사 일수');
  eq(LC.getType('teacher', 'self-marriage').days, 5, '본인 결혼 5일');
  eq(LC.getType('teacher', 'child-marriage').days, 1, '자녀 결혼 1일');
  eq(LC.getType('teacher', 'spouse-birth').days, 20, '배우자 출산 20일');
  eq(LC.getType('teacher', 'spouse-birth-multi').days, 25, '배우자 출산(다태아) 25일');
  eq(LC.getType('teacher', 'self-adoption').days, 20, '본인 입양 20일');
  eq(LC.getType('teacher', 'parent-death').days, 5, '배우자·본인·배우자 부모 사망 5일');
  eq(LC.getType('teacher', 'grandparent-death').days, 3, '조부모·외조부모 사망 3일');
  eq(LC.getType('teacher', 'child-death').days, 3, '자녀 및 자녀 배우자 사망 3일');
  eq(LC.getType('teacher', 'sibling-death').days, 3, '형제자매 사망 3일');
  eq(LC.getType('teacher', 'self-adoption').remote, false, '입양은 원격지 가산 없음');
  eq(LC.getType('teacher', 'family-care').infoOnly, true, '가족돌봄휴가는 참고(날짜 계산 대상 아님)');

  section('교사 — 금요일 조부모상(당일부터) 3일');
  var t1 = T('grandparent-death', '2026-12-18');
  eq(t1.ok, true, '계산 성공');
  eq(dates(t1), '2026-12-18,2026-12-21,2026-12-22', '금·월·화 3일');
  eq(t1.endDate, '2026-12-22', '종료일 화요일');
  eq(t1.excluded.sat, 1, '토 1일 제외');
  eq(t1.excluded.sun, 1, '일 1일 제외');
  eq(t1.excludedTotal, 2, '제외 합계 2일');
  eq(t1.calendarDays, 5, '달력상 5일');
  eq(t1.timeline[0].occurrence, true, '첫 칸이 사유발생일');
  eq(t1.timeline[0].countIndex, 1, '사유발생일이 1일차');
  eq(t1.timeline[1].counted, false, '토요일은 산입 안 함');

  section('교사 — 금요일 조부모상(다음 날부터) → 화·수·목');
  var t2 = T('grandparent-death', '2026-10-02', { deathStart: 'next' });
  eq(dates(t2), '2026-10-06,2026-10-07,2026-10-08', '10/3 개천절(토)·10/4(일)·10/5 대체공휴일 건너뛰고 화·수·목');
  eq(t2.startDate, '2026-10-06', '시작일 화요일');
  eq(t2.endDate, '2026-10-08', '종료일 목요일');
  eq(t2.occurrenceDate, '2026-10-02', '사유발생일은 사망일 그대로');
  eq(t2.anchorDate, '2026-10-03', '시작 기준일은 사망일 다음 날');
  eq(t2.timeline[0].occurrence, true, '타임라인 첫 칸 사유발생일');
  eq(t2.timeline[0].counted, false, '사망일 당일은 산입 안 함(다음 날부터)');
  eq(t2.excluded.holiday, 2, '공휴일 2일 제외(10/3, 10/5)');
  eq(t2.excluded.sun, 1, '일요일 1일 제외');
  eq(t2.timeline.length, 7, '10/2~10/8 7칸');
  eq(t2.timeline[4].iso, '2026-10-06', '5번째 칸이 시작일 10/6');
  eq(t2.timeline[4].countIndex, 1, '10/6 이 1일차');

  section('교사 — 목요일 본인 결혼 (주말 낀 5일)');
  var t3 = T('self-marriage', '2026-12-17');
  eq(dates(t3), '2026-12-17,2026-12-18,2026-12-21,2026-12-22,2026-12-23', '목·금·월·화·수 5일');
  eq(t3.excluded.sat, 1, '토 1일 제외');
  eq(t3.excluded.sun, 1, '일 1일 제외');
  eq(t3.calendarDays, 7, '달력상 7일');

  section('교사 — 토요일 자녀 결혼 (1일)');
  var t4 = T('child-marriage', '2026-11-28');
  eq(dates(t4), '2026-11-30', '토·일 제외 뒤 월요일 1일');
  eq(t4.warnings.length > 0, true, '토요일 사유발생일 안내');
  eq(t4.timeline[0].occurrence, true, '토요일이 사유발생일로 표시');
  eq(t4.timeline[0].counted, false, '사유발생일 토요일은 산입 안 함');

  section('교사 — 2027 설 연휴 부모상 (5일)');
  var t5 = T('parent-death', '2027-02-06');
  eq(dates(t5), '2027-02-10,2027-02-11,2027-02-12,2027-02-15,2027-02-16', '설 연휴·대체공휴일·주말 뒤 수~화 5일');
  eq(t5.excluded.holiday, 4, '공휴일 4일 제외(2/6·2/7·2/8·2/9)');
  eq(t5.excluded.sat, 1, '토 1일 제외(2/6은 공휴일로 셈)');

  section('교사 — 원격지 가산');
  var t6 = T('grandparent-death', '2027-01-08', { remoteDays: 2 });
  eq(t6.grossDays, 5, '3일 + 2일 = 5일');
  eq(dates(t6), '2027-01-08,2027-01-11,2027-01-12,2027-01-13,2027-01-14', '금·월~목 5일');
  var t6b = T('grandparent-death', '2027-01-08', { remoteDays: 1 });
  eq(t6b.grossDays, 4, '3일 + 1일 = 4일');
  eq(t6b.endDate, '2027-01-13', '4일째 수요일');
  var t6c = T('grandparent-death', '2027-01-08', { remoteDays: 5 });
  eq(t6c.grossDays, 5, '원격지 최대 2일로 제한');
  eq(t6c.warnings.length > 0, true, '최대 2일 안내');
  var t6d = T('self-adoption', '2027-01-04', { remoteDays: 2 });
  eq(t6d.grossDays, 20, '입양은 원격지 가산 없음');
  eq(t6d.remoteDays, 0, '입양 원격지 0일');
  eq(t6d.warnings.length > 0, true, '입양 원격지 미적용 안내');

  section('교사 — 배우자 출산 20일 · 다태아 25일');
  var t7 = T('spouse-birth', '2027-03-02');
  eq(t7.grossDays, 20, '배우자 출산 20일');
  eq(t7.startDate, '2027-03-02', '출산일부터');
  eq(t7.endDate, '2027-03-29', '20 근무일 뒤 3/29');
  eq(t7.excluded.sat, 4, '주말 4주 토 4일 제외');
  eq(t7.excluded.sun, 4, '주말 4주 일 4일 제외');
  eq(t7.calendarDays, 28, '3/2~3/29 28일');
  var t7b = T('spouse-birth-multi', '2027-03-02');
  eq(t7b.grossDays, 25, '다태아 25일');
  eq(t7b.endDate, '2027-04-05', '25 근무일 뒤 4/5');
  eq(t7b.rule30, false, '25일은 30일 이상 단서 아님');

  section('교사 — 입양 20일 · 사망 다음 날부터');
  var t8 = T('self-adoption', '2027-01-04');
  eq(t8.grossDays, 20, '입양 20일');
  eq(t8.startDate, '2027-01-04', '입양일부터');
  eq(t8.endDate, '2027-01-29', '20 근무일 뒤 1/29(금)');
  var t9 = T('sibling-death', '2027-01-08', { deathStart: 'next' });
  eq(dates(t9), '2027-01-11,2027-01-12,2027-01-13', '금 사망 → 다음 날(토)부터 세어 월·화·수');
  var t9b = T('sibling-death', '2027-01-08', { deathStart: 'same' });
  eq(dates(t9b), '2027-01-08,2027-01-11,2027-01-12', '금 사망 당일부터 → 금·월·화');

  section('교사 — 공휴일·대체공휴일 경계');
  eq(dates(T('child-marriage', '2026-05-01')), '2026-05-04', '노동절(금) 다음 근무일 월요일');
  eq(dates(T('child-marriage', '2026-08-15')), '2026-08-18', '광복절(토)→8/17 대체공휴일→8/18 화');
  eq(dates(T('child-marriage', '2026-03-01')), '2026-03-03', '삼일절(일)→3/2 대체→3/3 화');
  eq(dates(T('child-marriage', '2026-06-03')), '2026-06-04', '지방선거일 다음 날 목');
  eq(dates(T('child-marriage', '2026-06-06')), '2026-06-08', '현충일(토)은 대체 없음 → 월요일');
  eq(dates(T('child-marriage', '2026-07-17')), '2026-07-20', '제헌절(금) 다음 근무일 월요일');
  eq(dates(T('child-marriage', '2026-12-25')), '2026-12-28', '성탄절(금) 다음 근무일 월요일');
  eq(dates(T('child-marriage', '2027-02-09')), '2027-02-10', '설 대체공휴일 다음 날 수');
  eq(dates(T('child-marriage', '2027-05-03')), '2027-05-04', '노동절 대체공휴일 다음 날');
  eq(dates(T('child-marriage', '2027-07-19')), '2027-07-20', '제헌절 대체공휴일 다음 날');
  eq(dates(T('child-marriage', '2027-08-16')), '2027-08-17', '광복절 대체공휴일 다음 날');
  eq(dates(T('child-marriage', '2027-10-04')), '2027-10-05', '개천절 대체공휴일 다음 날');
  eq(dates(T('child-marriage', '2027-10-11')), '2027-10-12', '한글날 대체공휴일 다음 날');
  eq(dates(T('child-marriage', '2027-12-27')), '2027-12-28', '성탄 대체공휴일 다음 날');
  eq(dates(T('child-marriage', '2027-05-13')), '2027-05-14', '부처님오신날 다음 날');
  var tChu = T('parent-death', '2026-09-24');
  eq(dates(tChu), '2026-09-28,2026-09-29,2026-09-30,2026-10-01,2026-10-02', '2026 추석 연휴(9/24~26) 뒤 월~금 5일');
  eq(tChu.excluded.holiday, 3, '추석 연휴 3일 제외');
  eq(tChu.excluded.sat, 0, '추석 연휴 토요일(9/26)은 공휴일로 셈');

  section('교사 — 30일 이상 단서(제22조)');
  var fake = { id: 'x', label: 'x', days: 30, death: false, remote: false };
  LC.TEACHER_TYPES.push(fake);
  var t30 = T('x', '2027-03-02');
  LC.TEACHER_TYPES.pop();
  eq(t30.ok, true, '30일 유형 계산');
  eq(t30.rule30, true, '30일 이상 단서 적용');
  eq(t30.grossDays, 30, '30일');
  eq(t30.excludedTotal, 0, '토·공휴일도 산입해 제외 0일');
  eq(t30.endDate, '2027-03-31', '3/2부터 30일(달력) → 3/31');
  eq(t30.timeline.length, 30, '달력 30칸');
  var t30b = T('spouse-birth', '2027-03-02', { remoteDays: 2 });
  eq(t30b.grossDays, 22, '배우자 출산 20+2 = 22일(<30)');
  eq(t30b.rule30, false, '22일은 단서 미적용');

  section('교사 — 2026~2027 범위 밖');
  var tOut = T('child-marriage', '2028-03-02');
  eq(tOut.ok, true, '2028년도 계산');
  eq(tOut.holidayDataMissing, true, '공휴일 데이터 없음 표시');
  eq(tOut.warnings.length > 0, true, '범위 밖 안내');
  var tOut2 = T('child-marriage', '2028-03-01');
  eq(dates(tOut2), '2028-03-01', '2028-03-01(수)은 토·일만 제외해 그대로(공휴일 미반영)');
  var tBad = T('grandparent-death', '2026-02-30');
  eq(tBad.ok, false, '없는 날짜는 오류');
  var tNoType = T('nope', '2026-12-18');
  eq(tNoType.ok, false, '없는 종류는 오류');
  var tCare = T('family-care', '2026-12-18');
  eq(tCare.ok, false, '가족돌봄휴가는 날짜 계산 대상 아님');
  eq(tCare.infoOnly, true, '가족돌봄휴가 infoOnly');

  /* ======================================================================
     학생 — 별표 8
     ====================================================================== */
  section('학생 — 별표 8 경조사 일수');
  eq(LC.getType('student', 'sibling-parent-marriage').days, 1, '형제·자매·부·모 결혼 1일');
  eq(LC.getType('student', 'self-adoption').days, 20, '학생 본인 입양 20일');
  eq(LC.getType('student', 'parent-grandparent-death').days, 5, '부모·조부모·외조부모 사망 5일');
  eq(LC.getType('student', 'great-grandparent-death').days, 3, '증조부모 등 사망 3일');
  eq(LC.getType('student', 'sibling-death').days, 3, '형제·자매 및 배우자 사망 3일');
  eq(LC.getType('student', 'uncle-death').days, 3, '부모의 형제·자매 및 배우자 사망 3일');

  section('학생 — 재량휴업일 낀 부모상 (5일)');
  var s1 = S('parent-grandparent-death', '2027-05-04', { extraExcluded: ['2027-05-06'] });
  eq(dates(s1), '2027-05-04,2027-05-07,2027-05-10,2027-05-11,2027-05-12', '어린이날·재량휴업일·주말 건너뛰고 5일');
  eq(s1.excluded.holiday, 1, '어린이날 1일 제외');
  eq(s1.excluded.extra, 1, '재량휴업일 1일 제외');
  eq(s1.excluded.sat, 1, '토 1일 제외');
  eq(s1.excluded.sun, 1, '일 1일 제외');
  eq(s1.endDate, '2027-05-12', '종료일 수요일');
  var s1b = S('parent-grandparent-death', '2027-05-04', {});
  eq(dates(s1b), '2027-05-04,2027-05-06,2027-05-07,2027-05-10,2027-05-11', '재량휴업일 없으면 5/6도 산입');

  section('학생 — 금요일 부모상(당일부터) 5일');
  var s2 = S('parent-grandparent-death', '2026-12-18');
  eq(dates(s2), '2026-12-18,2026-12-21,2026-12-22,2026-12-23,2026-12-24', '금·월~목 5일');
  eq(s2.endDate, '2026-12-24', '종료일 목요일');

  section('학생 — 토요일 형제 결혼 (1일)');
  var s3 = S('sibling-parent-marriage', '2027-05-01');
  eq(dates(s3), '2027-05-04', '토(노동절)·일·5/3 대체공휴일 건너뛰고 5/4 화요일');
  eq(s3.excluded.holiday, 2, '공휴일 2일(5/1 노동절, 5/3 대체)');
  eq(s3.excluded.sun, 1, '일요일 1일');

  section('학생 — 추석 연휴 외조부모상 (5일)');
  var s4 = S('parent-grandparent-death', '2027-09-14');
  eq(dates(s4), '2027-09-17,2027-09-20,2027-09-21,2027-09-22,2027-09-23', '추석 연휴·주말 뒤 금·월~목 5일');
  eq(s4.excluded.holiday, 3, '추석 연휴 3일 제외');

  section('학생 — 다음 날부터 + 재량휴업일 (5일)');
  var s5 = S('parent-grandparent-death', '2027-10-01', { deathStart: 'next', extraExcluded: ['2027-10-05'] });
  eq(dates(s5), '2027-10-06,2027-10-07,2027-10-08,2027-10-12,2027-10-13', '주말·개천절 대체·재량휴업일·한글날 대체 건너뛰고 5일');
  eq(s5.anchorDate, '2027-10-02', '사망일 다음 날부터');
  eq(s5.excluded.holiday, 4, '공휴일 4일(10/3,10/4,10/9,10/11)');
  eq(s5.excluded.extra, 1, '재량휴업일 1일(10/5)');
  eq(s5.timeline[0].occurrence, true, '사유발생일 10/1 표시');

  section('학생 — 재량휴업일 처리');
  var s6 = S('sibling-parent-marriage', '2027-03-02', { extraExcluded: ['2027-03-02', '2027-03-02', 'bad', '2027-05-06'] });
  eq(s6.extraExcluded.length, 2, '중복·잘못된 재량휴업일은 한 번만 인정');
  eq(dates(s6), '2027-03-03', '재량휴업일에 걸린 사유일은 다음 날로');
  var s6b = S('self-adoption', '2027-01-04');
  eq(s6b.grossDays, 20, '학생 입양 20일');
  eq(s6b.startDate, '2027-01-04', '입양일 시작');
  eq(s6b.timeline.length, 26, '1/4~1/29 주말 포함 26칸');
  var s6c = S('self-adoption', '2027-01-04', { extraExcluded: ['2027-01-05'] });
  eq(dates(s6c).split(',').length, 20, '재량휴업일이 있어도 20일');
  eq(s6c.leaveDates.indexOf('2027-01-05'), -1, '재량휴업일은 산입 안 함');

  /* ======================================================================
     문구 생성
     ====================================================================== */
  section('사유 문구·안내 문구');
  var r1 = T('grandparent-death', '2026-12-18');
  eq(LC.teacherReasonText(r1), '조부모 사망(2026.12.18. 사망, 2026.12.18.~12.22. 3일, 원격지 미해당)', '조부모상 사유 문구');
  var r2 = T('self-marriage', '2026-12-17');
  eq(LC.teacherReasonText(r2), '본인 결혼(2026.12.17. 결혼, 2026.12.17.~12.23. 5일, 원격지 미해당)', '본인 결혼 사유 문구');
  var r3 = T('grandparent-death', '2026-10-02', { deathStart: 'next', remoteDays: 1 });
  eq(LC.teacherReasonText(r3), '조부모 사망(2026.10.2. 사망, 2026.10.6.~10.12. 4일, 사망일 다음 날부터, 원격지(왕복 8시간 이상) +1일)', '다음 날+원격지 사유 문구(3+1=4일, 10/9 한글날 제외)');
  var r4 = T('self-adoption', '2027-01-04');
  eq(LC.teacherReasonText(r4), '본인 입양(2027.1.4. 입양, 2027.1.4.~1.29. 20일)', '입양 사유 문구에는 원격지 없음');
  var r5 = T('spouse-birth', '2027-03-02');
  eq(LC.teacherReasonText(r5), '배우자 출산(2027.3.2. 출산, 2027.3.2.~3.29. 20일, 원격지 미해당)', '배우자 출산 사유 문구');
  var r6 = T('child-marriage', '2026-11-28');
  eq(LC.teacherReasonText(r6), '자녀 결혼(2026.11.28. 결혼, 2026.11.30. 1일, 원격지 미해당)', '하루짜리(토요일 사유일) 사유 문구');
  var l1 = S('parent-grandparent-death', '2027-05-04', { extraExcluded: ['2027-05-06'] });
  var letter = LC.studentLetterText(l1);
  ok(letter.indexOf('2027.5.4.(화)') !== -1, '안내 문구에 사유일');
  ok(letter.indexOf('2027.5.4.(화) ~ 2027.5.12.(수)') !== -1, '안내 문구에 인정 기간');
  ok(letter.indexOf('출석인정 결석 5일') !== -1, '안내 문구에 5일');
  ok(letter.indexOf('재량휴업일') !== -1, '재량휴업일이 있으면 안내 문구에 표시');
  ok(letter.indexOf('결석신고서') !== -1, '결석신고서 안내');
  ok(letter.indexOf('가족관계증명서') !== -1, '가족관계증명서 안내');
  var l2 = S('sibling-parent-marriage', '2027-05-01');
  var letter2 = LC.studentLetterText(l2);
  ok(letter2.indexOf('재량휴업일') === -1, '재량휴업일이 없으면 문구에 넣지 않음');
  eq(LC.studentLetterText(null), '', '빈 결과 안내 문구 빈 문자열');
  eq(LC.teacherReasonText({ ok: false }), '', '실패 결과 사유 문구 빈 문자열');

  section('예시 목록');
  eq(LC.TEACHER_EXAMPLES.length >= 5, true, '교사 예시 5개 이상');
  eq(LC.STUDENT_EXAMPLES.length >= 4, true, '학생 예시 4개 이상');
  var allExamplesOk = true;
  LC.TEACHER_EXAMPLES.concat(LC.STUDENT_EXAMPLES).forEach(function (ex) {
    var isStudent = LC.STUDENT_EXAMPLES.indexOf(ex) !== -1;
    var r = LC.calcLeave({
      scope: isStudent ? 'student' : 'teacher', typeId: ex.typeId, date: ex.date,
      deathStart: ex.deathStart, remoteDays: isStudent ? 0 : ex.remoteDays,
      extraExcluded: ex.extraExcluded || []
    });
    if (!r.ok) allExamplesOk = false;
  });
  eq(allExamplesOk, true, '모든 예시가 정상 계산됨');
  eq(LC.CHANGES_2026.length >= 6, true, '2026 달라진 점 비교표 6개 이상');

  /* ======================================================================
     결과 */
  var summary = '복무·경조사 휴가 계산기 테스트 — 통과 ' + pass + ' / 실패 ' + fail;
  if (typeof console !== 'undefined' && console.log) {
    if (fail) console.log(logs.join('\n'));
    console.log(summary);
  }
  if (fail > 0) throw new Error(summary + '\n' + logs.join('\n'));
  return summary;
}());
