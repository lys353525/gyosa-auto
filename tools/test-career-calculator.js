/* 교원 근무경력·정년·만기일 계산기 — 핵심 로직 단위 테스트
   실행:
     node tools/test-career-calculator.js
   Node 가 없으면 QuickJS 로 같은 파일을 돌립니다 (tools/run-career-tests.py).
   실패가 하나라도 있으면 마지막에 throw 합니다. */
(function () {
  'use strict';

  var CC;
  if (typeof require === 'function' && typeof module === 'object') {
    CC = require('../static/tools/career-core.js');
  } else {
    CC = (typeof globalThis !== 'undefined' ? globalThis : this).CareerCore;
  }
  if (!CC) throw new Error('CareerCore 를 불러오지 못했습니다.');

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

  function iso(dt) { return CC.formatISO(dt); }
  function periodText(p) { return CC.formatPeriod(p); }

  /* ======================================================================
     기본 — 윤년·월 길이·파싱
     ====================================================================== */
  section('기본 날짜');
  eq(CC.isLeap(2028), true, '2028 윤년');
  eq(CC.isLeap(2027), false, '2027 평년');
  eq(CC.isLeap(2100), false, '2100 세기 평년');
  eq(CC.isLeap(2000), true, '2000 400년 윤년');
  eq(CC.daysInMonth(2028, 2), 29, '2028년 2월 29일');
  eq(CC.daysInMonth(2027, 2), 28, '2027년 2월 28일');
  eq(iso(CC.addDays(CC.parseISO('2028-02-28'), 1)), '2028-02-29', '2.28 + 1일 = 2.29');
  eq(iso(CC.addDays(CC.parseISO('2027-02-28'), 1)), '2027-03-01', '평년 2.28 + 1일 = 3.1');
  eq(CC.parseISO('2024-02-30'), null, '없는 날짜 2월 30일은 null');
  eq(CC.parseISO('2024-13-01'), null, '13월은 null');
  eq(CC.parseISO(''), null, '빈 문자열은 null');
  eq(iso(CC.addMonthsClamped(CC.parseISO('2024-01-31'), 1)), '2024-02-29', '1/31 + 1개월 = 2/29 (윤년)');
  eq(iso(CC.addMonthsClamped(CC.parseISO('2023-01-31'), 1)), '2023-02-28', '1/31 + 1개월 = 2/28 (평년)');

  /* ======================================================================
     탭 1 — 근무경력 (기간 계산·포함 옵션)
     ====================================================================== */
  section('근무경력 — 기간 계산');
  // 2024-03-01 ~ 2025-02-28 포함 = 1년
  var d = CC.diffCalendar(CC.parseISO('2024-03-01'), CC.parseISO('2025-03-01'));
  eq(periodText(d), '1년 0개월 0일', '2024-03-01~2025-02-28 포함은 1년');
  eq(d.totalDays, 365, '2024-03-01~2025-02-28 포함은 365일(2024 윤일은 3월 전)');

  // 같은 기간 종료일 미포함 = 364일
  var d2 = CC.diffCalendar(CC.parseISO('2024-03-01'), CC.parseISO('2025-02-28'));
  eq(d2.totalDays, 364, '종료일 미포함은 364일');

  // 단일 구간
  var one = CC.computePeriod([{ sign: 1, start: '2024-03-01', end: '2025-02-28' }], { inclusive: true });
  eq(periodText(one.total), '1년 0개월 0일', '단일 구간 포함 — 합산 1년');
  eq(one.total.totalDays, 365, '단일 구간 포함 — 총 365일');
  eq(one.segments[0].ok, true, '단일 구간 정상');
  eq(periodText(one.segments[0]), '1년 0개월 0일', '구간별 결과 1년');

  var oneEx = CC.computePeriod([{ sign: 1, start: '2024-03-01', end: '2025-02-28' }], { inclusive: false });
  eq(oneEx.total.totalDays, 364, '단일 구간 종료일 미포함 — 364일');
  eq(periodText(oneEx.total), '0년 11개월 27일', '단일 구간 종료일 미포함 — 11개월 27일');
  ok(oneEx.total.totalDays === one.total.totalDays - 1, '포함/미포함은 정확히 하루 차이');

  // 하루짜리 구간 (포함이면 1일, 미포함이면 0일)
  var sameDay = CC.computePeriod([{ sign: 1, start: '2026-05-01', end: '2026-05-01' }], { inclusive: true });
  eq(sameDay.total.totalDays, 1, '하루(포함)는 1일');
  eq(periodText(sameDay.total), '0년 0개월 1일', '하루(포함) 표기');
  var sameDayEx = CC.computePeriod([{ sign: 1, start: '2026-05-01', end: '2026-05-01' }], { inclusive: false });
  eq(sameDayEx.total.totalDays, 0, '하루(미포함)는 0일');

  // 윤년 2월 끝 구간
  var leapF = CC.computePeriod([{ sign: 1, start: '2023-03-01', end: '2024-02-29' }], { inclusive: true });
  eq(periodText(leapF.total), '1년 0개월 0일', '2023-03-01~2024-02-29 포함은 1년');
  eq(leapF.total.totalDays, 366, '2023-03-01~2024-02-29 포함은 366일');

  section('근무경력 — 복수 구간 합산·제외 빼기');
  var multi = CC.computePeriod([
    { sign: 1, start: '2019-03-01', end: '2023-02-28' },  // 4년
    { sign: -1, start: '2021-09-01', end: '2022-02-28' }, // 휴직 6개월
    { sign: 1, start: '2024-03-01', end: '2025-02-28' }   // 1년
  ], { inclusive: true });
  eq(periodText(multi.segments[0]), '4년 0개월 0일', '구간 1 = 4년');
  eq(periodText(multi.segments[1]), '0년 6개월 0일', '제외 구간 = 6개월');
  eq(periodText(multi.segments[2]), '1년 0개월 0일', '구간 2 = 1년');
  eq(multi.segments[1].sign, -1, '제외 구간 부호 -1');
  eq(periodText(multi.total), '4년 6개월 0일', '합산 = 4년 6개월');
  eq(multi.total.totalDays, 1461 + 365 - 181, '합산 총 일수 = 1645일');
  eq(multi.negative, false, '합산 음수 아님');
  eq(multi.hasError, false, '오류 없음');

  // 12개월 = 1년, 30일 = 1개월 환산 (구간별 일수를 더해 환산)
  var norm = CC.normalizePeriod(0, 13, 0);
  eq(periodText(norm), '1년 1개월 0일', '13개월 = 1년 1개월');
  var norm2 = CC.normalizePeriod(0, 0, 31);
  eq(periodText(norm2), '0년 1개월 1일', '31일 = 1개월 1일');
  var norm3 = CC.normalizePeriod(0, 0, 365);
  eq(periodText(norm3), '1년 0개월 5일', '365일 = 12개월 = 1년 5일');
  var normNeg = CC.normalizePeriod(1, 0, 0);
  var minus6 = CC.normalizePeriod(0, -6, 0);
  eq(periodText(CC.normalizePeriod(1 + 0, 0 - 6, 0)), '0년 6개월 0일', '1년 - 6개월 = 6개월');
  ok(minus6.months === -6 && normNeg.years === 1, '음수 정규화 부호 보존');

  // 두 구간의 일(day) 부분이 30일을 넘어 한 달로 올라가는 경우
  var carry = CC.computePeriod([
    { sign: 1, start: '2024-01-01', end: '2024-01-20' }, // 0년 0개월 20일
    { sign: 1, start: '2024-03-01', end: '2024-03-15' }  // 0년 0개월 15일
  ], { inclusive: true });
  eq(carry.segments[0].days, 20, '구간 1 = 20일');
  eq(carry.segments[1].days, 15, '구간 2 = 15일');
  eq(periodText(carry.total), '0년 1개월 5일', '20일 + 15일 = 1개월 5일');

  // 월 경계 — 1월 31일 시작
  var mEdge = CC.computePeriod([{ sign: 1, start: '2024-01-31', end: '2024-02-29' }], { inclusive: true });
  eq(mEdge.total.totalDays, 30, '1/31~2/29 포함 = 30일');
  var mEdge2 = CC.diffCalendar(CC.parseISO('2024-01-31'), CC.parseISO('2024-03-01'));
  eq(mEdge2.months, 1, '1/31 → 3/1(2/29 포함 끝) 은 1개월대');
  eq(mEdge2.days, 1, '1/31 → 3/1 은 1개월 1일');

  // 오류 처리
  var err1 = CC.computePeriod([{ sign: 1, start: '2025-05-10', end: '2025-05-01' }], { inclusive: true });
  eq(err1.segments[0].ok, false, '종료일 < 시작일은 오류');
  eq(err1.hasError, true, '오류 표시');
  eq(err1.total.totalDays, 0, '오류 구간은 합산 제외');
  var err2 = CC.computePeriod([{ sign: 1, start: '', end: '2025-05-01' }], { inclusive: true });
  eq(err2.segments[0].ok, false, '빈 날짜 오류');
  var err3 = CC.computePeriod([{ sign: 1, start: '2025-02-30', end: '2025-05-01' }], { inclusive: true });
  eq(err3.segments[0].ok, false, '없는 날짜 오류');

  // 제외가 더 길면 음수 경고
  var neg = CC.computePeriod([
    { sign: 1, start: '2024-03-01', end: '2024-08-31' },
    { sign: -1, start: '2024-01-01', end: '2024-12-31' }
  ], { inclusive: true });
  eq(neg.negative, true, '제외가 더 길면 음수');
  ok(neg.warnings.length > 0, '음수 경고 메시지');

  // 예시 기본값 (화면 초기값과 같은 값)
  var sample = CC.computePeriod([
    { sign: 1, start: '2019-03-01', end: '2023-02-28' },
    { sign: -1, start: '2021-09-01', end: '2022-02-28' },
    { sign: 1, start: '2024-03-01', end: '2025-02-28' }
  ], { inclusive: true });
  eq(periodText(sample.total), '4년 6개월 0일', '기본 예시 = 4년 6개월');

  /* ======================================================================
     탭 2 — 교원 정년퇴직일
     ====================================================================== */
  section('정년퇴직일 — 경계일');
  function retire(birth, age) {
    var r = CC.retirement(birth, age || 62);
    return r.error ? 'ERR:' + r.error : iso(r.retire);
  }
  // 62세(초·중등) — 정년에 이른 날 3~8월 → 그 해 8.31
  eq(retire('1980-03-01'), '2042-08-31', '3월 1일생 → 그 해 8.31');
  eq(retire('1980-08-31'), '2042-08-31', '8월 31일생 → 그 해 8.31 (당일)');
  eq(retire('1980-08-30'), '2042-08-31', '8월 30일생 → 그 해 8.31');
  eq(retire('1980-06-15'), '2042-08-31', '6월 15일생 → 그 해 8.31');
  // 9~2월 → 다음 해 2월 말일
  eq(retire('1980-09-01'), '2043-02-28', '9월 1일생 → 다음 해 2.28 (평년)');
  eq(retire('1985-09-01'), '2048-02-29', '9월 1일생 → 다음 해 2.29 (2048 윤년)');
  eq(retire('1980-12-31'), '2043-02-28', '12월 31일생 → 다음 해 2.28');
  eq(retire('1980-01-01'), '2042-02-28', '1월 1일생 → 그 해 2.28');
  eq(retire('1980-02-28'), '2042-02-28', '2월 28일생 → 그 해 2.28');
  eq(retire('1980-02-27'), '2042-02-28', '2월 27일생 → 그 해 2.28');

  section('정년퇴직일 — 2월 29일 출생 (법제처 24-0944)');
  var feb29 = CC.retirement('1980-02-29', 62);
  eq(iso(feb29.retire), '2042-02-28', '1980-02-29생 62세(2042 평년) → 2042-02-28');
  eq(iso(feb29.reach), '2042-02-28', '윤년 아닌 해 정년 도달일은 2.28로 표시');
  eq(feb29.rule, 'leap-born', 'leap-born 규칙');
  ok(/24-0944/.test(feb29.basis), '근거에 법제처 24-0944 포함');
  ok(feb29.note.length > 0, '2.29 출생 안내 문구');
  eq(iso(CC.retirement('1984-02-29', 62).retire), '2046-02-28', '1984-02-29생 62세(2046 평년) → 2046-02-28');
  // 2.29 출생 + 65세(대학)도 평년이면 그 해 2.28
  var feb29u = CC.retirement('1980-02-29', 65);
  eq(iso(feb29u.retire), '2045-02-28', '1980-02-29생 65세(2045 평년) → 2045-02-28');
  eq(feb29u.age, 65, '대학 교원 정년 65세');

  section('정년퇴직일 — 대학 교원 65세·기본값');
  eq(retire('1984-03-01', 65), '2049-08-31', '1984-03-01생 65세 → 2049-08-31');
  eq(retire('1980-09-01', 65), '2046-02-28', '1980-09-01생 65세 → 2046-02-28');
  var def = CC.retirement('1980-05-15');
  eq(def.age, 62, '나이 미지정 시 62세');
  eq(iso(def.retire), '2042-08-31', '1980-05-15생 62세 → 2042-08-31');
  ok(def.basis.indexOf('제47조') >= 0, '근거 조항 표시');
  var leapless = CC.retirement('1980-01-15', 62);
  ok(/9~2월/.test(leapless.basis), '9~2월 근거 문구');

  section('정년퇴직일 — 남은 기간·D-day');
  var rr = CC.retirement('1980-05-15', 62, '2026-12-25');
  eq(iso(rr.retire), '2042-08-31', '남은 기간 대상 퇴직일');
  eq(rr.remaining.dday, 5728, '2026-12-25 → 2042-08-31 D-day = 5728');
  eq(rr.remaining.years + '/' + rr.remaining.months + '/' + rr.remaining.days, '15/8/6', '남은 기간 15년 8개월 6일');
  eq(CC.formatDday(rr.remaining), 'D-5728', 'D-day 표기');
  var past = CC.retirement('1950-01-01', 62, '2026-12-25');
  eq(past.remaining.passed, true, '이미 지난 퇴직일');
  ok(/지남/.test(CC.formatDday(past.remaining)), '지남 표기');
  var todayRet = CC.retirement('1984-08-31', 62, '2046-08-31');
  eq(CC.formatDday(todayRet.remaining), 'D-day (오늘)', '퇴직일 당일 D-day');
  eq(CC.retirement('', 62).error !== undefined, true, '빈 생년월일 오류');
  eq(CC.retirement('1980-02-30', 62).error !== undefined, true, '없는 생년월일 오류');

  /* ======================================================================
     탭 3 — 전보 만기일
     ====================================================================== */
  section('만기일 — 3.1 전입 기본');
  var t1 = CC.termEnd('2024-03-01', 4, 'same', '2026-12-25');
  eq(iso(t1.end), '2028-02-29', '2024-03-01 + 4년 → 2028-02-29 (윤년)');
  eq(t1.endYear, 2028, '만기 연도 2028');
  eq(t1.baseYear, 2024, '기준 학년도 3월 = 2024');
  eq(iso(t1.start), '2024-03-01', '전입일 보존');
  eq(periodText(t1.total), '4년 0개월 0일', '근무 예정 총 기간 4년');
  eq(t1.total.totalDays, 1461, '2024-03-01~2028-02-29 = 1461일');
  eq(t1.remaining.dday, 431, '2026-12-25 → 2028-02-29 D-day');
  eq(iso(t1.prepFrom), '2027-11-01', '전보 내신 준비 시기 시작 2027-11');
  eq(iso(t1.prepTo), '2028-01-31', '전보 내신 준비 시기 끝 2028-01');
  eq(t1.midEntry, false, '3.1 전입은 학기 중 아님');

  var t2 = CC.termEnd('2023-03-01', 4, 'same');
  eq(iso(t2.end), '2027-02-28', '2023-03-01 + 4년 → 2027-02-28 (평년)');
  eq(t2.total.totalDays, 1461, '2023-03-01~2027-02-28 = 1461일(윤년 2024 관통)');

  section('만기일 — 3/4/5년·1~10년');
  eq(iso(CC.termEnd('2025-03-01', 3, 'same').end), '2028-02-29', '2025-03-01 + 3년 → 2028-02-29');
  eq(iso(CC.termEnd('2025-03-01', 5, 'same').end), '2030-02-28', '2025-03-01 + 5년 → 2030-02-28');
  eq(iso(CC.termEnd('2025-03-01', 1, 'same').end), '2026-02-28', '2025-03-01 + 1년 → 2026-02-28');
  eq(iso(CC.termEnd('2025-03-01', 10, 'same').end), '2035-02-28', '2025-03-01 + 10년 → 2035-02-28');
  eq(CC.termEnd('2025-03-01', 0, 'same').error !== undefined, true, '0년은 오류');
  eq(CC.termEnd('2025-03-01', 11, 'same').error !== undefined, true, '11년은 오류');
  eq(CC.termEnd('', 4, 'same').error !== undefined, true, '빈 전입일 오류');

  section('만기일 — 9.1 전입 및 학년도 기준 옵션');
  var s1 = CC.termEnd('2024-09-01', 4, 'same', '2026-12-25');
  eq(s1.midEntry, true, '9.1 전입은 학기 중 전입');
  eq(s1.baseYear, 2024, '해당 학년도 기준: 2024 학년도');
  eq(iso(s1.end), '2028-02-29', '2024-09-01 + 4년(해당 학년도) → 2028-02-29');
  eq(periodText(s1.total), '3년 6개월 0일', '2024-09-01~2028-02-29 총 기간 3년 6개월');
  var s2 = CC.termEnd('2024-09-01', 4, 'next');
  eq(s2.baseYear, 2025, '다음 학년도 기준: 2025 학년도');
  eq(iso(s2.end), '2029-02-28', '2024-09-01 + 4년(다음 학년도) → 2029-02-28');
  var s3 = CC.termEnd('2024-03-01', 4, 'next');
  eq(iso(s3.end), '2029-02-28', '3.1 전입 + 다음 학년도 옵션 → 2029-02-28');
  // 1~2월 전입은 전입일이 속한 학년도의 3월이 전년도
  var j1 = CC.termEnd('2025-01-15', 4, 'same');
  eq(j1.baseYear, 2024, '2025-01-15 전입은 2024 학년도');
  eq(iso(j1.end), '2028-02-29', '2025-01-15 + 4년(해당 학년도) → 2028-02-29');
  var j2 = CC.termEnd('2025-01-15', 4, 'next');
  eq(j2.baseYear, 2025, '2025-01-15 전입 다음 학년도 = 2025 학년도');

  /* ======================================================================
     결과 */
  var summary = '경력·정년·만기 계산기 테스트 — 통과 ' + pass + ' / 실패 ' + fail;
  if (typeof console !== 'undefined' && console.log) {
    if (fail) console.log(logs.join('\n'));
    console.log(summary);
  }
  if (fail > 0) throw new Error(summary + '\n' + logs.join('\n'));
  return summary;
}());
