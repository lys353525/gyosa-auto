/* 교사 자동화 연구소 — 교원 근무경력·정년·만기일 계산기 : 핵심 로직
   화면(DOM)과 분리되어 있어 Node/QuickJS 로 단위 테스트할 수 있습니다.

   날짜는 모두 { y, m, d } 객체(월 1~12)로 다루고, 윤년·월 길이는 달력 그대로 계산합니다.
   입력한 날짜·생년월일은 이 파일 안에서만 다루며 어디로도 전송하지 않습니다. */
(function (root) {
  'use strict';

  /* ======================================================================
     날짜 기본
     ====================================================================== */
  function isLeap(y) {
    return (y % 4 === 0 && y % 100 !== 0) || (y % 400 === 0);
  }

  function daysInMonth(y, m) {
    var table = [31, isLeap(y) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
    return table[m - 1] || 0;
  }

  function makeDate(y, m, d) { return { y: y, m: m, d: d }; }

  function isValidYMD(y, m, d) {
    if (!(y >= 1900 && y <= 2300)) return false;
    if (!(m >= 1 && m <= 12)) return false;
    if (!(d >= 1 && d <= daysInMonth(y, m))) return false;
    return true;
  }

  /* "YYYY-MM-DD" → 날짜 객체. 존재하지 않는 날짜(2월 30일 등)면 null */
  function parseISO(text) {
    if (typeof text !== 'string') return null;
    var s = text.trim();
    var mm = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s);
    if (!mm) return null;
    var y = parseInt(mm[1], 10), m = parseInt(mm[2], 10), d = parseInt(mm[3], 10);
    if (!isValidYMD(y, m, d)) return null;
    return makeDate(y, m, d);
  }

  function pad2(n) { return (n < 10 ? '0' : '') + n; }

  function formatISO(dt) {
    return dt.y + '-' + pad2(dt.m) + '-' + pad2(dt.d);
  }

  function formatDate(dt) {
    return dt.y + '년 ' + dt.m + '월 ' + dt.d + '일';
  }

  /* 1970-01-01 기준 일련일수 — 시간대 영향 없는 UTC 날짜로 계산 */
  function serial(dt) {
    return Math.round(Date.UTC(dt.y, dt.m - 1, dt.d) / 86400000);
  }

  function fromSerial(n) {
    var d = new Date(n * 86400000);
    return makeDate(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
  }

  function addDays(dt, n) { return fromSerial(serial(dt) + n); }

  /* 달 더하기 — 그 달에 없는 날짜(1/31 + 1개월)는 그 달 말일로 맞춥니다. */
  function addMonthsClamped(dt, n) {
    var total = dt.y * 12 + (dt.m - 1) + n;
    var y = Math.floor(total / 12);
    var m = total - y * 12 + 1;
    var d = Math.min(dt.d, daysInMonth(y, m));
    return makeDate(y, m, d);
  }

  /* 달력 기준 기간 차이: start ≤ end.
     end 는 기간에 포함하지 않는 끝(배타적 끝).
     반환: { years, months, days, totalDays } */
  function diffCalendar(start, end) {
    var totalDays = serial(end) - serial(start);
    if (totalDays <= 0) {
      return { years: 0, months: 0, days: 0, totalDays: totalDays <= 0 ? totalDays : 0 };
    }
    var months = (end.y - start.y) * 12 + (end.m - start.m);
    while (months > 0 && serial(addMonthsClamped(start, months)) > serial(end)) months -= 1;
    while (serial(addMonthsClamped(start, months + 1)) <= serial(end)) months += 1;
    var anchor = addMonthsClamped(start, months);
    var days = serial(end) - serial(anchor);
    return {
      years: Math.floor(months / 12),
      months: months % 12,
      days: days,
      totalDays: totalDays
    };
  }

  /* 연·월·일 합산 환산: 12개월 = 1년, 30일 = 1개월 (인사·호봉 실무 통상 방식) */
  function normalizePeriod(years, months, days) {
    var units = (years * 12 + months) * 30 + days;
    var sign = units < 0 ? -1 : 1;
    var a = Math.abs(units);
    var y = Math.floor(a / 360);
    a -= y * 360;
    var m = Math.floor(a / 30);
    var d = a - m * 30;
    return { years: sign * y, months: sign * m, days: sign * d };
  }

  function formatPeriod(p) {
    return p.years + '년 ' + p.months + '개월 ' + p.days + '일';
  }

  /* ======================================================================
     1. 근무경력 계산기 (복수 구간 합산 · 제외 빼기)
     rows: [{ sign: 1 | -1, start: "YYYY-MM-DD", end: "YYYY-MM-DD" }]
     opts: { inclusive: true(기본) | false }
     ====================================================================== */
  function computePeriod(rows, opts) {
    var inclusive = !(opts && opts.inclusive === false);
    var segments = [];
    var sumY = 0, sumM = 0, sumD = 0, netDays = 0;
    var hasError = false, positiveCount = 0, negativeCount = 0;

    for (var i = 0; i < rows.length; i++) {
      var row = rows[i] || {};
      var sign = row.sign === -1 ? -1 : 1;
      var seg = { sign: sign, ok: false, error: '' };
      var s = parseISO(row.start);
      var e = parseISO(row.end);
      if (!s || !e) {
        seg.error = '날짜를 모두 넣어 주세요.';
        hasError = true;
      } else if (serial(e) < serial(s)) {
        seg.error = '종료일이 시작일보다 빠릅니다.';
        hasError = true;
      } else {
        var endEx = inclusive ? addDays(e, 1) : e;
        var diff = diffCalendar(s, endEx);
        seg.ok = true;
        seg.years = diff.years;
        seg.months = diff.months;
        seg.days = diff.days;
        seg.totalDays = diff.totalDays;
        seg.start = s;
        seg.end = e;
        sumY += sign * diff.years;
        sumM += sign * diff.months;
        sumD += sign * diff.days;
        netDays += sign * diff.totalDays;
        if (sign === 1) positiveCount += 1; else negativeCount += 1;
      }
      segments.push(seg);
    }

    var norm = normalizePeriod(sumY, sumM, sumD);
    var total = {
      years: norm.years,
      months: norm.months,
      days: norm.days,
      totalDays: netDays
    };
    var warnings = [];
    if (hasError) warnings.push('빈 칸이나 잘못된 날짜가 있어 그 구간은 합산에서 빠졌습니다.');
    if (!hasError && positiveCount === 0) warnings.push('포함(+) 구간을 하나 이상 넣어 주세요.');
    if (netDays < 0) warnings.push('제외 기간이 포함 기간보다 길어 합산 결과가 음수입니다. 입력을 확인하세요.');

    return {
      segments: segments,
      total: total,
      inclusive: inclusive,
      negative: netDays < 0,
      hasError: hasError,
      warnings: warnings
    };
  }

  /* ======================================================================
     2. 교원 정년퇴직일 (교육공무원법 제47조 · 시행 2026.11.20.)
        · 정년: 62세 (고등교육법 제14조 대학 교원은 65세)
        · 정년에 이른 날이 3~8월 → 그 해 8월 31일
        · 정년에 이른 날이 9월~다음 해 2월 → 다음 해 2월 말일(윤년 29일)
        · 2월 29일 출생자가 윤년이 아닌 해에 정년을 맞으면 → 그 해 2월 28일
          (법제처 법령해석 24-0944, 2025.2.7.)
     ====================================================================== */
  var RETIRE_AGE_ELEMENTARY = 62;
  var RETIRE_AGE_UNIVERSITY = 65;

  function retirement(birthInput, age, today) {
    var b = (typeof birthInput === 'string') ? parseISO(birthInput) : birthInput;
    if (!b) return { error: '생년월일을 넣어 주세요.' };
    age = age === RETIRE_AGE_UNIVERSITY ? RETIRE_AGE_UNIVERSITY : RETIRE_AGE_ELEMENTARY;

    var reachYear = b.y + age;
    var reach, retire, rule, note = '';

    if (b.m === 2 && b.d === 29 && !isLeap(reachYear)) {
      /* 법제처 24-0944 — 정년에 이른 해(평년)의 2월 28일이 당연퇴직일 */
      reach = makeDate(reachYear, 2, 28);
      retire = makeDate(reachYear, 2, 28);
      rule = 'leap-born';
      note = '2월 29일 출생자가 윤년이 아닌 해(' + reachYear + '년)에 ' + age + '세가 되면, 법제처 해석(24-0944)에 따라 그 해 2월 28일에 당연퇴직합니다.';
    } else {
      reach = makeDate(reachYear, b.m, b.d);
      if (b.m >= 3 && b.m <= 8) {
        retire = makeDate(reachYear, 8, 31);
        rule = 'mar-aug';
      } else {
        var y = b.m >= 9 ? reachYear + 1 : reachYear;
        retire = makeDate(y, 2, daysInMonth(y, 2));
        rule = 'sep-feb';
      }
    }

    var out = {
      birth: b,
      age: age,
      reachYear: reachYear,
      reach: reach,
      retire: retire,
      rule: rule,
      note: note,
      basis: (b.m >= 3 && b.m <= 8) || rule === 'leap-born'
        ? '교육공무원법 제47조 제2항 — 정년에 이른 날이 3~8월이면 그 해 8월 31일 당연퇴직'
        : '교육공무원법 제47조 제2항 — 정년에 이른 날이 9~2월이면 다음 해 2월 말일 당연퇴직'
    };
    if (rule === 'leap-born') {
      out.basis = '교육공무원법 제47조 · 법제처 법령해석 24-0944 — 2월 29일 출생자는 ' + age + '세가 되는 해 2월 28일 당연퇴직';
    }
    if (today) out.remaining = remaining(today, retire);
    return out;
  }

  /* 오늘 기준 남은 기간·D-day */
  function remaining(todayInput, target) {
    var t = (typeof todayInput === 'string') ? parseISO(todayInput) : todayInput;
    if (!t) return null;
    var diff = serial(target) - serial(t);
    var out = { dday: diff, passed: diff < 0, isToday: diff === 0 };
    if (diff >= 0) {
      var r = diffCalendar(t, target);
      out.years = r.years; out.months = r.months; out.days = r.days;
    } else {
      var p = diffCalendar(target, t);
      out.years = p.years; out.months = p.months; out.days = p.days;
    }
    return out;
  }

  function formatDday(rem) {
    if (!rem) return '';
    if (rem.isToday) return 'D-day (오늘)';
    if (rem.passed) return 'D+' + Math.abs(rem.dday) + '일 지남';
    return 'D-' + rem.dday;
  }

  /* ======================================================================
     3. 학교·지역 만기일 (전보 만기)
        start: 전입일 "YYYY-MM-DD"
        years: 만기 연수 1~10
        option: 'same'  = 전입 학년도(3월 기준) 기준  ← 기본
                'next'  = 다음 학년도(3월 기준) 기준
        만기일 = 기준 학년도 + 만기 연수의 2월 말일
     ====================================================================== */
  function termEnd(startInput, years, option, today) {
    var s = (typeof startInput === 'string') ? parseISO(startInput) : startInput;
    if (!s) return { error: '전입일을 넣어 주세요.' };
    var n = parseInt(years, 10);
    if (!(n >= 1 && n <= 10)) return { error: '만기 연수는 1~10년 사이로 넣어 주세요.' };
    var opt = option === 'next' ? 'next' : 'same';

    var entryYear = s.m >= 3 ? s.y : s.y - 1; // 전입일이 속한 학년도의 3월이 있는 해
    var baseYear = entryYear + (opt === 'next' ? 1 : 0);
    var endYear = baseYear + n;
    var end = makeDate(endYear, 2, daysInMonth(endYear, 2));
    var total = diffCalendar(s, addDays(end, 1)); // 전입일·만기일 모두 포함

    var out = {
      start: s,
      years: n,
      option: opt,
      entryYear: entryYear,
      baseYear: baseYear,
      endYear: endYear,
      end: end,
      total: total,
      midEntry: s.m >= 9 || s.m <= 2,
      prepFrom: makeDate(endYear - 1, 11, 1),
      prepTo: makeDate(endYear, 1, 31)
    };
    if (today) out.remaining = remaining(today, end);
    return out;
  }

  var CareerCore = {
    RETIRE_AGE_ELEMENTARY: RETIRE_AGE_ELEMENTARY,
    RETIRE_AGE_UNIVERSITY: RETIRE_AGE_UNIVERSITY,
    isLeap: isLeap,
    daysInMonth: daysInMonth,
    isValidYMD: isValidYMD,
    parseISO: parseISO,
    formatISO: formatISO,
    formatDate: formatDate,
    serial: serial,
    fromSerial: fromSerial,
    addDays: addDays,
    addMonthsClamped: addMonthsClamped,
    diffCalendar: diffCalendar,
    normalizePeriod: normalizePeriod,
    formatPeriod: formatPeriod,
    computePeriod: computePeriod,
    retirement: retirement,
    remaining: remaining,
    formatDday: formatDday,
    termEnd: termEnd
  };

  if (typeof module === 'object' && module.exports) module.exports = CareerCore;
  root.CareerCore = CareerCore;
}(typeof globalThis !== 'undefined' ? globalThis : this));
