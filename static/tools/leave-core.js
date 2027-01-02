/* 교사 자동화 연구소 — 교사·학생 복무·경조사 휴가 계산 엔진 (순수 함수, DOM 없음)
   근거
   - 「국가공무원 복무규정」 제20조·제22조·[별표 2] (대통령령 제35258호, 2025.2.11. 개정 / 현행 시행 2026.10.2.)
   - 「교원휴가에 관한 예규」 (교육부예규 제104호, 시행 2026.2.27.)
   - 「국가공무원 복무·징계 관련 예규」 제8장(휴가)
   - 「2026학년도 학교생활기록부 기재요령」 [별표 8] (교육부훈령 제555호, 시행 2026.3.1.)
   - 「관공서의 공휴일에 관한 규정」 제2조·제3조(2026.4.30. 개정, 시행 2026.5.11.) · 2026/2027 월력요항
   공휴일 데이터는 2026년·2027년만 내장합니다. 그 밖의 해는 토·일요일만 제외합니다. */
(function (root) {
  'use strict';

  /* ======================================================================
     1. 2026~2027년 법정공휴일·대체공휴일 (관공서의 공휴일에 관한 규정)
        - 2026년: 22일 (노동절 5.1·제헌절 7.17 공휴일 편입, 6.3 지방선거일 포함)
        - 2027년: 24일 (대체공휴일 7일)
        - 임시공휴일은 포함하지 않음.
     ====================================================================== */
  var HOLIDAY_YEARS = [2026, 2027];
  var HOLIDAYS = {
    /* 2026 */
    '2026-01-01': '신정',
    '2026-02-16': '설날 전날',
    '2026-02-17': '설날',
    '2026-02-18': '설날 다음 날',
    '2026-03-01': '삼일절',
    '2026-03-02': '삼일절 대체공휴일',
    '2026-05-01': '노동절',
    '2026-05-05': '어린이날',
    '2026-05-24': '부처님오신날',
    '2026-05-25': '부처님오신날 대체공휴일',
    '2026-06-03': '전국동시지방선거일',
    '2026-06-06': '현충일',
    '2026-07-17': '제헌절',
    '2026-08-15': '광복절',
    '2026-08-17': '광복절 대체공휴일',
    '2026-09-24': '추석 전날',
    '2026-09-25': '추석',
    '2026-09-26': '추석 다음 날',
    '2026-10-03': '개천절',
    '2026-10-05': '개천절 대체공휴일',
    '2026-10-09': '한글날',
    '2026-12-25': '기독탄신일',
    /* 2027 */
    '2027-01-01': '신정',
    '2027-02-06': '설날 전날',
    '2027-02-07': '설날',
    '2027-02-08': '설날 다음 날',
    '2027-02-09': '설날 대체공휴일',
    '2027-03-01': '삼일절',
    '2027-05-01': '노동절',
    '2027-05-03': '노동절 대체공휴일',
    '2027-05-05': '어린이날',
    '2027-05-13': '부처님오신날',
    '2027-06-06': '현충일',
    '2027-07-17': '제헌절',
    '2027-07-19': '제헌절 대체공휴일',
    '2027-08-15': '광복절',
    '2027-08-16': '광복절 대체공휴일',
    '2027-09-14': '추석 전날',
    '2027-09-15': '추석',
    '2027-09-16': '추석 다음 날',
    '2027-10-03': '개천절',
    '2027-10-04': '개천절 대체공휴일',
    '2027-10-09': '한글날',
    '2027-10-11': '한글날 대체공휴일',
    '2027-12-25': '기독탄신일',
    '2027-12-27': '기독탄신일 대체공휴일'
  };

  var DATA_FIRST = '2026-01-01';
  var DATA_LAST = '2027-12-31';
  var DOW_KO = ['일', '월', '화', '수', '목', '금', '토'];

  /* ======================================================================
     2. 날짜 유틸 (UTC 기준, 시간대 영향 없음)
     ====================================================================== */
  function isLeap(y) { return (y % 4 === 0 && y % 100 !== 0) || (y % 400 === 0); }
  function daysInMonth(y, m) {
    var t = [31, isLeap(y) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
    return t[m - 1];
  }
  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function isoOf(y, m, d) { return y + '-' + pad2(m) + '-' + pad2(d); }
  function parseISO(s) {
    if (typeof s !== 'string') return null;
    var m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s.trim());
    if (!m) return null;
    var y = +m[1], mo = +m[2], d = +m[3];
    if (mo < 1 || mo > 12 || d < 1 || d > daysInMonth(y, mo)) return null;
    return { y: y, m: mo, d: d };
  }
  function toUTC(p) { return Date.UTC(p.y, p.m - 1, p.d); }
  function fromUTC(ms) {
    var dt = new Date(ms);
    return { y: dt.getUTCFullYear(), m: dt.getUTCMonth() + 1, d: dt.getUTCDate() };
  }
  function addDays(iso, n) {
    var p = parseISO(iso);
    if (!p) return null;
    var q = fromUTC(toUTC(p) + n * 86400000);
    return isoOf(q.y, q.m, q.d);
  }
  function dow(iso) {
    var p = parseISO(iso);
    if (!p) return -1;
    return new Date(toUTC(p)).getUTCDay();
  }
  function dowKo(iso) { var w = dow(iso); return w < 0 ? '' : DOW_KO[w]; }
  function holidayName(iso) { return Object.prototype.hasOwnProperty.call(HOLIDAYS, iso) ? HOLIDAYS[iso] : null; }
  function yearHasHolidayData(y) { return HOLIDAY_YEARS.indexOf(y) !== -1; }

  function holidayList(year) {
    var out = [];
    for (var iso in HOLIDAYS) {
      if (HOLIDAYS.hasOwnProperty(iso) && parseISO(iso).y === year) {
        out.push({ iso: iso, name: HOLIDAYS[iso], dow: dow(iso), dowLabel: dowKo(iso) });
      }
    }
    out.sort(function (a, b) { return a.iso < b.iso ? -1 : 1; });
    return out;
  }

  /* 날짜 하나의 분류 — 토·일·공휴일·재량휴업일·근무일 */
  function dayInfo(iso, extraSet) {
    var p = parseISO(iso);
    if (!p) return null;
    var w = dow(iso);
    var h = holidayName(iso);
    var extra = !!(extraSet && Object.prototype.hasOwnProperty.call(extraSet, iso));
    var kind;
    if (h) kind = 'holiday';
    else if (w === 6) kind = 'sat';
    else if (w === 0) kind = 'sun';
    else if (extra) kind = 'extra';
    else kind = 'leave';
    return {
      iso: iso, y: p.y, m: p.m, d: p.d, dow: w, dowLabel: DOW_KO[w],
      kind: kind, holiday: h, extra: extra,
      working: kind === 'leave',
      dayName: h || (extra ? '재량휴업일' : (w === 6 ? '토요일' : (w === 0 ? '일요일' : '')))
    };
  }

  /* ======================================================================
     3. 교사 경조사 특별휴가 (국가공무원 복무규정 별표 2 · 교원휴가 예규)
     ====================================================================== */
  var TEACHER_TYPES = [
    {
      id: 'self-marriage', group: '결혼', label: '본인 결혼 (5일)', days: 5, death: false, remote: true,
      eventWord: '결혼', reasonLabel: '본인 결혼',
      summary: '결혼식일(또는 혼인신고일)부터 5일',
      split: '사유가 발생한 날(결혼식일 또는 혼인신고일)부터 30일 이내에 사용할 수 있습니다(분할 불가).',
      evidence: ['청첩장 또는 혼인관계증명서(혼인신고일 기준)'],
      notes: ['원격지 가산은 결혼식장을 기준으로 합니다.']
    },
    {
      id: 'child-marriage', group: '결혼', label: '자녀 결혼 (1일)', days: 1, death: false, remote: true,
      eventWord: '결혼', reasonLabel: '자녀 결혼',
      summary: '자녀 결혼식일부터 1일',
      split: '사유가 발생한 날을 포함해 연속으로 1일 사용합니다(분할 불가).',
      evidence: ['청첩장', '가족관계증명서(관계 확인)'],
      notes: []
    },
    {
      id: 'spouse-birth', group: '출산', label: '배우자 출산 (20일)', days: 20, death: false, remote: true,
      eventWord: '출산', reasonLabel: '배우자 출산',
      summary: '출산일부터 20일 · 출산예정일 30일 전~출산 후 120일 이내 3회 분할',
      split: '출산예정일 30일 전부터 출산 후 120일 이내에 3회까지 나누어 사용할 수 있습니다.',
      evidence: ['출생증명서 또는 가족관계증명서(자녀 출생 확인)'],
      notes: ['2025.2.11. 개정으로 10일 → 20일로 늘었습니다.']
    },
    {
      id: 'spouse-birth-multi', group: '출산', label: '배우자 출산 — 다태아 (25일)', days: 25, death: false, remote: true,
      eventWord: '출산', reasonLabel: '배우자 출산(다태아)',
      summary: '다태아 출산일부터 25일 · 출산예정일 30일 전~출산 후 150일 이내 5회 분할',
      split: '출산예정일 30일 전부터 출산 후 150일 이내에 5회까지 나누어 사용할 수 있습니다.',
      evidence: ['출생증명서 또는 가족관계증명서(다태아 출생 확인)'],
      notes: ['한 번에 둘 이상의 자녀를 출산한 경우 25일입니다.']
    },
    {
      id: 'self-adoption', group: '입양', label: '본인 입양 (20일)', days: 20, death: false, remote: false,
      eventWord: '입양', reasonLabel: '본인 입양',
      summary: '입양한 날부터 20일 · 원격지 가산 없음',
      split: '사유가 발생한 날을 포함해 연속으로 사용합니다(분할 불가).',
      evidence: ['입양촉진 및 절차에 관한 특례법에 따른 입양 확인서류(가족관계증명서 등)'],
      notes: ['「입양촉진 및 절차에 관한 특례법」에 따른 입양만 해당하며, 원격지 가산 대상이 아닙니다.']
    },
    {
      id: 'parent-death', group: '사망', label: '배우자·본인 부모·배우자 부모 사망 (5일)', days: 5, death: true, remote: true,
      eventWord: '사망', reasonLabel: '부모 사망',
      summary: '사망일(또는 장례일) 당일이나 사망일 다음 날부터 5일',
      split: '사유가 발생한 날 또는 사망일 다음 날부터 연속으로 사용합니다(분할 불가). 장례일로 바꾸면 증빙을 요구할 수 있습니다.',
      evidence: ['사망진단서 또는 장례확인서', '가족관계증명서(관계 확인)'],
      notes: ['사유 문구의 “부모”는 실제 관계(부·모·장인·장모·시부·시모)에 맞게 고쳐 쓰세요.']
    },
    {
      id: 'grandparent-death', group: '사망', label: '본인·배우자 조부모·외조부모 사망 (3일)', days: 3, death: true, remote: true,
      eventWord: '사망', reasonLabel: '조부모 사망',
      summary: '사망일(또는 장례일) 당일이나 사망일 다음 날부터 3일',
      split: '사유가 발생한 날 또는 사망일 다음 날부터 연속으로 사용합니다(분할 불가).',
      evidence: ['사망진단서 또는 장례확인서', '가족관계증명서(관계 확인)'],
      notes: ['사유 문구의 “조부모”는 조부·조모·외조부·외조모 등 실제 관계로 고쳐 쓰세요.']
    },
    {
      id: 'child-death', group: '사망', label: '자녀 및 자녀의 배우자 사망 (3일)', days: 3, death: true, remote: true,
      eventWord: '사망', reasonLabel: '자녀 사망',
      summary: '사망일(또는 장례일) 당일이나 사망일 다음 날부터 3일',
      split: '사유가 발생한 날 또는 사망일 다음 날부터 연속으로 사용합니다(분할 불가).',
      evidence: ['사망진단서 또는 장례확인서', '가족관계증명서(관계 확인)'],
      notes: ['자녀의 배우자(며느리·사위) 사망도 포함됩니다.']
    },
    {
      id: 'sibling-death', group: '사망', label: '본인·배우자 형제자매 사망 (3일)', days: 3, death: true, remote: true,
      eventWord: '사망', reasonLabel: '형제자매 사망',
      summary: '사망일(또는 장례일) 당일이나 사망일 다음 날부터 3일',
      split: '사유가 발생한 날 또는 사망일 다음 날부터 연속으로 사용합니다(분할 불가).',
      evidence: ['사망진단서 또는 장례확인서', '가족관계증명서(관계 확인)'],
      notes: ['형제·자매의 배우자(매형·매제·형수·올케·제수 등) 사망은 특별휴가가 아니라 수업일 중 연가 대상입니다.']
    },
    {
      id: 'family-care', group: '참고', label: '가족돌봄휴가 (연 10일 범위 · 경조사 아님)', days: 0,
      death: false, remote: false, infoOnly: true,
      eventWord: '', reasonLabel: '가족돌봄휴가',
      summary: '연 10일 범위 · 원칙적으로 무급(자녀 돌봄은 자녀 수+1일까지 유급)',
      split: '연간 10일 범위에서 사유별로 사용합니다(분할 사용 가능).',
      evidence: ['어린이집 휴원 안내문, 진료확인서, 학교 행사 안내문 등 사유 증빙'],
      notes: [
        '자녀 돌봄을 위한 가족돌봄휴가는 자녀 수에 1을 더한 일수까지 연간 유급입니다(장애인 자녀 또는 한부모가족은 1일 더).',
        '2026.6.23. 개정으로 어린이집·학교를 졸업한 뒤 상급학교 입학 전(학적 공백기)에도 사용할 수 있습니다.'
      ]
    }
  ];

  /* 학생 경조사 출석인정 결석 (2026학년도 학교생활기록부 기재요령 별표 8) */
  var STUDENT_TYPES = [
    {
      id: 'sibling-parent-marriage', group: '결혼', label: '형제·자매·부·모 결혼 (1일)', days: 1, death: false,
      eventWord: '결혼', reasonLabel: '형제·자매·부모 결혼',
      letterCause: '형제·자매·부모님 결혼',
      letterDocs: ['청첩장(사유 증빙)', '가족관계증명서·주민등록등본 등(가족관계 입증)'],
      summary: '형제·자매·부·모 결혼식일부터 1일',
      evidence: ['결석신고서', '청첩장 등 사유 증빙서류', '가족관계증명서·주민등록등본 등 가족관계 입증 서류']
    },
    {
      id: 'self-adoption', group: '입양', label: '학생 본인 입양 (20일)', days: 20, death: false,
      eventWord: '입양', reasonLabel: '학생 본인 입양',
      letterCause: '본인 입양',
      letterDocs: ['입양 관련 확인서류(사유 증빙)', '가족관계증명서·주민등록등본 등(가족관계 입증)'],
      summary: '학생 본인 입양일부터 20일',
      evidence: ['결석신고서', '입양 관련 확인서류', '가족관계증명서·주민등록등본 등 가족관계 입증 서류']
    },
    {
      id: 'parent-grandparent-death', group: '사망', label: '부모·조부모·외조부모 사망 (5일)', days: 5, death: true,
      eventWord: '사망', reasonLabel: '부모·조부모·외조부모 사망',
      letterCause: '부모·조부모·외조부모 사망',
      letterDocs: ['사망진단서·장례확인서 등(사유 증빙)', '가족관계증명서·주민등록등본 등(가족관계 입증)'],
      summary: '사망일(또는 장례일) 당일이나 사망일 다음 날부터 5일',
      evidence: ['결석신고서', '사망진단서·장례확인서 등 사유 증빙서류', '가족관계증명서·주민등록등본 등 가족관계 입증 서류']
    },
    {
      id: 'great-grandparent-death', group: '사망', label: '증조부모·외증조부모·진외증조부모·외외증조부모 사망 (3일)', days: 3, death: true,
      eventWord: '사망', reasonLabel: '증조부모·외증조부모·진외증조부모·외외증조부모 사망',
      letterCause: '증조부모·외증조부모·진외증조부모·외외증조부모 사망',
      letterDocs: ['사망진단서·장례확인서 등(사유 증빙)', '가족관계증명서·주민등록등본 등(가족관계 입증)'],
      summary: '사망일(또는 장례일) 당일이나 사망일 다음 날부터 3일',
      evidence: ['결석신고서', '사망진단서·장례확인서 등 사유 증빙서류', '가족관계증명서·주민등록등본 등 가족관계 입증 서류']
    },
    {
      id: 'sibling-death', group: '사망', label: '형제·자매 및 그의 배우자 사망 (3일)', days: 3, death: true,
      eventWord: '사망', reasonLabel: '형제·자매 및 배우자 사망',
      letterCause: '형제·자매 또는 그 배우자 사망',
      letterDocs: ['사망진단서·장례확인서 등(사유 증빙)', '가족관계증명서·주민등록등본 등(가족관계 입증)'],
      summary: '사망일(또는 장례일) 당일이나 사망일 다음 날부터 3일',
      evidence: ['결석신고서', '사망진단서·장례확인서 등 사유 증빙서류', '가족관계증명서·주민등록등본 등 가족관계 입증 서류']
    },
    {
      id: 'uncle-death', group: '사망', label: '부모의 형제·자매 및 그의 배우자 사망 (3일)', days: 3, death: true,
      eventWord: '사망', reasonLabel: '부모의 형제·자매 및 배우자 사망',
      letterCause: '부모의 형제·자매 또는 그 배우자 사망',
      letterDocs: ['사망진단서·장례확인서 등(사유 증빙)', '가족관계증명서·주민등록등본 등(가족관계 입증)'],
      summary: '사망일(또는 장례일) 당일이나 사망일 다음 날부터 3일',
      evidence: ['결석신고서', '사망진단서·장례확인서 등 사유 증빙서류', '가족관계증명서·주민등록등본 등 가족관계 입증 서류']
    }
  ];

  function findType(list, id) {
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return null;
  }
  function getType(scope, id) {
    return findType(scope === 'student' ? STUDENT_TYPES : TEACHER_TYPES, id);
  }

  /* ======================================================================
     4. 핵심 계산
        - 교사: 토요일·일요일·법정공휴일을 일수에서 제외(제22조). 같은 사유 특별휴가가
          30일 이상이면 토·공휴일 산입(단서) — 경조사휴가는 최대 25일이라 보통 해당 없음.
        - 학생: 토요일·일요일·공휴일 + 재량휴업일까지 일수에서 제외(별표 8).
        - 사망: 사유일(사망일) 당일 또는 다음 날부터 시작.
     ====================================================================== */
  function calcLeave(opts) {
    opts = opts || {};
    var scope = opts.scope === 'student' ? 'student' : 'teacher';
    var types = scope === 'student' ? STUDENT_TYPES : TEACHER_TYPES;
    var type = findType(types, opts.typeId);
    if (!type) return { ok: false, error: '경조사 종류를 선택해 주세요.' };
    if (type.infoOnly) return { ok: false, infoOnly: true, error: '이 제도는 날짜 계산 대상이 아닙니다.' };
    var occ = opts.date;
    if (!parseISO(occ)) return { ok: false, error: '사유발생일을 올바르게 선택해 주세요.' };
    occ = parseISO(occ) ? isoOf(parseISO(occ).y, parseISO(occ).m, parseISO(occ).d) : occ;

    /* 재량휴업일(학생) */
    var extraSet = {};
    var extraList = [];
    var rawExtra = opts.extraExcluded || [];
    for (var e = 0; e < rawExtra.length; e++) {
      var ep = parseISO(rawExtra[e]);
      if (ep) {
        var eiso = isoOf(ep.y, ep.m, ep.d);
        if (!extraSet[eiso]) { extraSet[eiso] = true; extraList.push(eiso); }
      }
    }

    var warnings = [];
    var remoteRequested = Math.round(Number(opts.remoteDays) || 0);
    var remoteDays = 0;
    if (scope === 'teacher' && type.remote) {
      remoteDays = Math.max(0, Math.min(2, remoteRequested));
      if (remoteRequested > 2) warnings.push('원격지 가산은 최대 2일까지만 더할 수 있어 2일로 맞췄습니다.');
    } else if (scope === 'teacher' && remoteRequested > 0) {
      warnings.push('입양은 원격지 가산 대상이 아니어서 원격지 일수를 반영하지 않았습니다.');
    }
    var grossDays = type.days + remoteDays;

    var deathNext = scope !== 'student' ? opts.deathStart === 'next' : opts.deathStart === 'next';
    var anchor = (type.death && deathNext) ? addDays(occ, 1) : occ;
    var displayStart = occ < anchor ? occ : anchor;

    /* 교사 30일 이상 단서: 같은 사유 특별휴가 등이 30일 이상이면 토요일·공휴일도 산입 */
    var rule30 = scope === 'teacher' && grossDays >= 30;

    var leaveDates = [];
    var timeline = [];
    var excluded = { sat: 0, sun: 0, holiday: 0, extra: 0 };
    var counted = 0;
    var scan = displayStart;
    var guard = 0;
    while (guard < 500) {
      var info = dayInfo(scan, extraSet);
      var inRange = scan >= anchor;
      var counts = inRange && (rule30 ? true : info.working);
      var entry = {
        iso: scan, y: info.y, m: info.m, d: info.d,
        dow: info.dow, dowLabel: info.dowLabel,
        kind: info.kind, holiday: info.holiday, extra: info.extra,
        occurrence: scan === occ, counted: false, countIndex: 0
      };
      if (counts) {
        counted += 1;
        entry.counted = true;
        entry.countIndex = counted;
        leaveDates.push(scan);
      } else if (inRange) {
        if (info.kind === 'holiday') excluded.holiday += 1;
        else if (info.kind === 'sat') excluded.sat += 1;
        else if (info.kind === 'sun') excluded.sun += 1;
        else if (info.kind === 'extra') excluded.extra += 1;
      }
      timeline.push(entry);
      if (counted >= grossDays && inRange) break;
      scan = addDays(scan, 1);
      guard += 1;
    }

    /* 공휴일 데이터 범위(2026~2027) 밖이면 알림 */
    var missingData = false;
    for (var t = 0; t < timeline.length; t++) {
      if (!yearHasHolidayData(timeline[t].y)) { missingData = true; break; }
    }
    if (missingData) {
      warnings.push('법정공휴일 데이터는 2026~2027년만 들어 있어, 그 밖의 날짜는 토·일요일만 제외했습니다.');
    }

    /* 사유발생일이 주말·공휴일인 경우 안내 */
    var occInfo = dayInfo(occ, extraSet);
    if (occInfo && !occInfo.working) {
      warnings.push('사유발생일(' + formatKo(occ) + ')이 ' + occInfo.dayName + '이라 일수에 산입되지 않아, 다음 근무일부터 셌습니다.');
    }
    if (rule30) {
      warnings.push('같은 사유 특별휴가가 30일 이상이어서 토요일·공휴일도 일수에 산입했습니다(국가공무원 복무규정 제22조 단서).');
    }

    return {
      ok: true,
      scope: scope,
      type: type,
      typeId: type.id,
      typeLabel: type.label,
      baseDays: type.days,
      remoteDays: remoteDays,
      grossDays: grossDays,
      occurrenceDate: occ,
      anchorDate: anchor,
      displayStart: displayStart,
      startDate: leaveDates[0],
      endDate: leaveDates[leaveDates.length - 1],
      leaveDates: leaveDates,
      timeline: timeline,
      excluded: excluded,
      excludedTotal: excluded.sat + excluded.sun + excluded.holiday + excluded.extra,
      calendarDays: timeline.length,
      rule30: rule30,
      extraExcluded: extraList,
      holidayDataMissing: missingData,
      warnings: warnings
    };
  }

  /* ======================================================================
     5. 표시 문구
     ====================================================================== */
  function dotDate(iso) {
    var p = parseISO(iso);
    return p ? p.y + '.' + p.m + '.' + p.d + '.' : '';
  }
  function formatKo(iso) {
    var p = parseISO(iso);
    if (!p) return '';
    return p.y + '.' + p.m + '.' + p.d + '.(' + dowKo(iso) + ')';
  }
  function formatKoShort(iso) {
    var p = parseISO(iso);
    if (!p) return '';
    return p.m + '.' + p.d + '.(' + dowKo(iso) + ')';
  }
  function formatKoRange(start, end) {
    if (start === end) return formatKo(start);
    return formatKo(start) + ' ~ ' + formatKo(end);
  }
  function rangeCompact(start, end) {
    var a = parseISO(start), b = parseISO(end);
    if (!a || !b) return '';
    if (a.y === b.y) {
      return a.y + '.' + a.m + '.' + a.d + '.~' + b.m + '.' + b.d + '.';
    }
    return dotDate(start) + '~' + dotDate(end);
  }

  /* 교사: 나이스 사유란에 붙여 넣을 문구 */
  function teacherReasonText(res) {
    if (!res || !res.ok) return '';
    var type = res.type;
    var head = type.reasonLabel;
    var inner = [];
    if (type.death) inner.push(dotDate(res.occurrenceDate) + ' 사망');
    else inner.push(dotDate(res.occurrenceDate) + ' ' + (type.eventWord || '사유'));
    var p = (res.startDate === res.endDate ? dotDate(res.startDate) : rangeCompact(res.startDate, res.endDate)) + ' ' + res.grossDays + '일';
    if (type.death && res.anchorDate !== res.occurrenceDate) p += ', 사망일 다음 날부터';
    if (type.remote) {
      if (res.remoteDays > 0) p += ', 원격지(왕복 8시간 이상) +' + res.remoteDays + '일';
      else p += ', 원격지 미해당';
    }
    inner.push(p);
    return head + '(' + inner.join(', ') + ')';
  }

  /* 학생: 학부모 안내 문자·알림장 문구 */
  function studentLetterText(res) {
    if (!res || !res.ok) return '';
    var type = res.type;
    var lines = [];
    lines.push('○○ 학생 보호자님, 안녕하세요.');
    lines.push(formatKo(res.occurrenceDate) + ' ' + type.letterCause + '으로 인한 출석인정 결석 처리 안내드립니다.');
    lines.push('- 인정 기간: ' + formatKoRange(res.startDate, res.endDate) + ' / 출석인정 결석 ' + res.grossDays + '일');
    lines.push('- 토·일요일·공휴일' + (res.extraExcluded.length ? '·재량휴업일' : '') + '은 결석일수에 산입하지 않았습니다.');
    lines.push('- 나이스 학부모서비스 → 자녀 지원 → 결석신고서로 제출해 주세요(제출 기한은 학교 지침 확인).');
    lines.push('- 첨부 서류: ' + type.letterDocs.join(', '));
    lines.push('기간 중 등교한 날은 출석으로 처리되며, 출석인정 결석은 결석일수에 산입되지 않아 개근에 영향을 주지 않습니다.');
    lines.push('궁금한 점은 담임교사에게 연락해 주세요. 감사합니다.');
    return lines.join('\n');
  }

  /* ======================================================================
     6. 원클릭 예시 (실제 2026~2027년 달력 기준)
     ====================================================================== */
  var TEACHER_EXAMPLES = [
    { label: '금요일 조부모상 (당일부터)', typeId: 'grandparent-death', date: '2026-12-18', deathStart: 'same', remoteDays: 0, note: '금·월·화 3일' },
    { label: '금요일 조부모상 (다음 날부터 → 화·수·목)', typeId: 'grandparent-death', date: '2026-10-02', deathStart: 'next', remoteDays: 0, note: '개천절·대체공휴일 건너뜀' },
    { label: '목요일 본인 결혼 (주말 낀 5일)', typeId: 'self-marriage', date: '2026-12-17', deathStart: 'same', remoteDays: 0, note: '목·금·월·화·수' },
    { label: '토요일 자녀 결혼 (다음 근무일 1일)', typeId: 'child-marriage', date: '2026-11-28', deathStart: 'same', remoteDays: 0, note: '토요일은 산입 안 함' },
    { label: '2027 설 연휴 부모상 (5일)', typeId: 'parent-death', date: '2027-02-06', deathStart: 'same', remoteDays: 0, note: '설 연휴·대체공휴일 제외' },
    { label: '원격지 조부모상 (+2일)', typeId: 'grandparent-death', date: '2027-01-08', deathStart: 'same', remoteDays: 2, note: '3일 + 왕복 가산 2일 = 5일' },
    { label: '배우자 출산 (20일)', typeId: 'spouse-birth', date: '2027-03-02', deathStart: 'same', remoteDays: 0, note: '출산일부터 20일' }
  ];

  var STUDENT_EXAMPLES = [
    { label: '재량휴업일 낀 부모상 (5일)', typeId: 'parent-grandparent-death', date: '2027-05-04', deathStart: 'same', extraExcluded: ['2027-05-06'], note: '어린이날·재량휴업일·주말 제외' },
    { label: '금요일 부모상 (당일부터)', typeId: 'parent-grandparent-death', date: '2026-12-18', deathStart: 'same', extraExcluded: [], note: '금·월·화·수·목' },
    { label: '토요일 형제 결혼 (1일)', typeId: 'sibling-parent-marriage', date: '2027-05-01', deathStart: 'same', extraExcluded: [], note: '주말·대체공휴일 뒤 화요일' },
    { label: '추석 연휴 외조부모상 (5일)', typeId: 'parent-grandparent-death', date: '2027-09-14', deathStart: 'same', extraExcluded: [], note: '추석 연휴·주말 제외' },
    { label: '다음 날부터 + 재량휴업일 (5일)', typeId: 'parent-grandparent-death', date: '2027-10-01', deathStart: 'next', extraExcluded: ['2027-10-05'], note: '대체공휴일·재량휴업일 제외' }
  ];

  /* 탭 3 — 2026년 기준 달라진 점 비교표 */
  var CHANGES_2026 = [
    { item: '육아시간 대상 자녀', old: '만 5세 이하', now: '만 8세 이하 또는 초등학교 2학년 이하 (둘 중 하나만 충족)' },
    { item: '육아시간 기간', old: '24개월', now: '자녀 1명당 36개월' },
    { item: '배우자 출산 경조사휴가', old: '10일', now: '20일 · 다태아 25일 (출산 후 120일/150일 이내 3회/5회 분할)' },
    { item: '미숙아 출산휴가', old: '90일', now: '100일' },
    { item: '배우자 임신검진 동행휴가', old: '없음', now: '10일 (2025.7.22. 신설)' },
    { item: '모성보호시간 승인', old: '신청 시 승인 여부 결정', now: '임신 12주 이내·32주 이후는 승인 의무' },
    { item: '가족돌봄휴가 사유', old: '어린이집·학교 휴업, 병원 동행 등', now: '학적 공백기(졸업 후 상급학교 입학 전) 추가 (2026.6.23.)' },
    { item: '장기재직휴가', old: '재직 10년 이상', now: '재직 5년 이상 10년 미만도 3일 (2026.6.23.)' }
  ];

  var LeaveCore = {
    HOLIDAYS: HOLIDAYS,
    HOLIDAY_YEARS: HOLIDAY_YEARS,
    DATA_FIRST: DATA_FIRST,
    DATA_LAST: DATA_LAST,
    DOW_KO: DOW_KO,
    TEACHER_TYPES: TEACHER_TYPES,
    STUDENT_TYPES: STUDENT_TYPES,
    TEACHER_EXAMPLES: TEACHER_EXAMPLES,
    STUDENT_EXAMPLES: STUDENT_EXAMPLES,
    CHANGES_2026: CHANGES_2026,
    isLeap: isLeap,
    daysInMonth: daysInMonth,
    parseISO: parseISO,
    isoOf: isoOf,
    addDays: addDays,
    dow: dow,
    dowKo: dowKo,
    holidayName: holidayName,
    holidayList: holidayList,
    yearHasHolidayData: yearHasHolidayData,
    dayInfo: dayInfo,
    getType: getType,
    calcLeave: calcLeave,
    dotDate: dotDate,
    formatKo: formatKo,
    formatKoShort: formatKoShort,
    formatKoRange: formatKoRange,
    rangeCompact: rangeCompact,
    teacherReasonText: teacherReasonText,
    studentLetterText: studentLetterText
  };

  if (typeof module === 'object' && module.exports) module.exports = LeaveCore;
  root.LeaveCore = LeaveCore;
}(typeof globalThis !== 'undefined' ? globalThis : this));
