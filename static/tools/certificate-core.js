/* 교사 자동화 연구소 — 나이스에 없는 상장·증서 만들기 : 핵심 로직
   (장학증서·감사장·공로상·학생자치회 임명장·학급 자체 상장·동아리·봉사 확인서)
   화면(DOM)과 분리되어 있어 Node/QuickJS 로 단위 테스트할 수 있습니다.

   명단 붙여넣기(탭·쉼표) → 열 해석 → 변수 치환 → 일련번호 자동 증가까지 담당합니다.
   이름·명단은 이 파일 안에서만 다루며 어디로도 전송하지 않습니다. */
(function (root) {
  'use strict';

  /* ======================================================================
     양식 프리셋 — 나이스에서 출력되지 않는 양식 6종
     제목·수상명(칭호·활동명)·본문·발급인·추천 테두리·상단 배지·예시 명단 기본값
     ====================================================================== */
  var PRESETS = [
    {
      id: 'scholarship',
      label: '장학증서',
      title: '장 학 증 서',
      award: '성적우수 장학금',
      body: '위 학생은 평소 성실하고 모범적인 태도로 {{수상명}} 대상자로 선정되었기에 이에 장학증서를 드립니다.',
      issuer: '한빛고 장학회장',
      frame: 'gold',
      badge: '{{수상명}}',
      sample: [
        '수상명, 학년반, 이름, 본문',
        '성적우수 장학금, 2학년 1반, 김민수,',
        '모범 장학금, 2학년 1반, 이서연, 위 학생은 맡은 일에 책임을 다하고 친구들을 먼저 챙기는 모범적인 태도로 모범 장학생으로 선정되었기에 이에 장학증서를 드립니다.',
        '성장 장학금, 2학년 2반, 박도윤,'
      ].join('\n')
    },
    {
      id: 'thanks',
      label: '감사장',
      title: '감 사 장',
      award: '학부모 재능기부',
      body: '위 분은 {{수상명}} 활동에 참여하여 학생들의 배움과 학교 생활에 따뜻한 나눔을 실천해 주셨기에 깊은 감사의 마음을 담아 이 감사장을 드립니다.',
      issuer: '한빛고등학교장',
      frame: 'navy',
      badge: '{{수상명}}',
      sample: [
        '수상명, 학년반, 이름, 본문',
        '학부모 재능기부, 학부모, 정다은, 진로의 날 직업 특강에서 생생한 현장 경험을 나누어 주셨습니다.',
        '진로 멘토링, 한빛고 진로멘토단, 오현우, 한 학기 동안 진로 멘토링에 함께해 주셨습니다.',
        '등굣길 안전 캠페인, 학부모, 한지민, 아침마다 등굣길 교통안전 캠페인에 함께해 주셨습니다.'
      ].join('\n')
    },
    {
      id: 'merit',
      label: '공로상',
      title: '공 로 상',
      award: '학생자치회 활동',
      body: '위 학생은 {{수상명}} 등 학교 생활 전반에서 뛰어난 책임감과 봉사 정신으로 학교 발전에 공로가 크기에 이에 공로상을 드립니다.',
      issuer: '한빛고등학교장',
      frame: 'gold',
      badge: '{{수상명}}',
      sample: [
        '수상명, 학년반, 이름, 본문',
        '학생자치회 활동, 2학년 3반, 김민수, 한 해 동안 학생자치회를 이끌며 축제와 학급 활동을 기획하고 이끌었습니다.',
        '교내 동아리 연합 발표회, 2학년 1반, 이서연, 동아리 연합 발표회를 준비하며 모두가 함께 즐기는 무대를 만들어 주었습니다.',
        '교내 환경 캠페인, 1학년 4반, 박도윤, 분리수거 캠페인과 교내 화단 정비에 앞장서 쾌적한 학교를 만드는 데 힘썼습니다.'
      ].join('\n')
    },
    {
      id: 'council',
      label: '학생자치회 임명장',
      title: '임 명 장',
      award: '2026학년도 학생자치회 회장',
      body: '위 학생을 {{수상명}}에 임명합니다. 책임감과 열정으로 학생자치회를 이끌어 주기를 기대합니다.',
      issuer: '한빛고등학교장',
      frame: 'mint',
      badge: '{{수상명}}',
      sample: [
        '수상명, 학년반, 이름, 본문',
        '2026학년도 학생자치회 회장, 2학년 3반, 김민수,',
        '2026학년도 학생자치회 부회장, 2학년 1반, 이서연,',
        '2026학년도 학생자치회 환경부서장, 1학년 4반, 박도윤,'
      ].join('\n')
    },
    {
      id: 'class-award',
      label: '학급 자체 상장',
      title: '학 급 상 장',
      award: '아침등교왕',
      body: "위 학생은 '{{수상명}}' 칭호가 아깝지 않을 만큼 한 학기 동안 학급에 밝은 기운과 모범을 보여 주었기에 이에 학급 상장을 드립니다.",
      issuer: '2학년 1반 담임교사',
      frame: 'coral',
      badge: '{{수상명}}',
      sample: [
        '수상명, 학년반, 이름, 본문',
        '아침등교왕, 2학년 1반, 김민수, 한 학기 동안 하루도 빠짐없이 일찍 등교해 교실 문을 열고 친구들을 반갑게 맞이해 주었습니다.',
        '질문왕, 2학년 1반, 이서연, 수업 시간마다 깊이 있는 질문으로 친구들의 생각을 한 뼘 넓혀 주었습니다.',
        '분위기메이커상, 2학년 2반, 박도윤, 밝은 웃음과 센스 있는 한마디로 어색한 순간마다 교실의 분위기를 살려 주었습니다.'
      ].join('\n')
    },
    {
      id: 'club-confirm',
      label: '동아리·봉사 확인서',
      title: '활 동 확 인 서',
      award: "2026학년도 자율동아리 '별빛 과학봉사단'",
      body: '위 학생은 {{학년반}} 소속으로 {{수상명}} 활동에 성실히 참여하여 소정의 활동을 마쳤기에 이에 확인합니다.',
      issuer: '한빛고등학교장',
      frame: 'mint',
      badge: '',
      sample: [
        '수상명, 학년반, 이름, 본문',
        "2026학년도 자율동아리 '별빛 과학봉사단', 2학년 1반, 김민수, 매주 금요일 방과 후 지역 초등학생 대상 과학실험 봉사활동에 참여했습니다.",
        '또래 학습 멘토링, 2학년 1반, 이서연, 한 학기 동안 또래 학습 멘토링에 멘토로 참여했습니다.',
        '2026학년도 여름 과학캠프, 2학년 2반, 박도윤, 여름방학 과학체험 캠프에서 보조 진행자로 활동했습니다.'
      ].join('\n')
    }
  ];

  /* 테두리 6종 — 기존 4종 + 학급 자체 상장용 코랄, 학생자치회·동아리용 민트 */
  var FRAMES = [
    { id: 'gold', label: '클래식 금색' },
    { id: 'navy', label: '네이비' },
    { id: 'coral', label: '따뜻한 코랄' },
    { id: 'mint', label: '민트 포인트' },
    { id: 'mono', label: '미니멀' },
    { id: 'none', label: '테두리 없음' }
  ];

  function getPreset(id) {
    for (var i = 0; i < PRESETS.length; i++) {
      if (PRESETS[i].id === id) return PRESETS[i];
    }
    return PRESETS[0];
  }

  function getFrame(id) {
    for (var i = 0; i < FRAMES.length; i++) {
      if (FRAMES[i].id === id) return FRAMES[i];
    }
    return FRAMES[0];
  }

  /* ======================================================================
     열 해석 방식
     ====================================================================== */
  var LAYOUTS = [
    { id: 'auto', label: '자동 감지 (머리글 우선, 없으면 열 수로 판단)' },
    { id: 'name', label: '1열: 이름만' },
    { id: 'group-name', label: '2열: 학년반(소속), 이름' },
    { id: 'group-name-award', label: '3열: 학년반(소속), 이름, 수상명' },
    { id: 'award-group-name', label: '3열: 수상명, 학년반(소속), 이름' },
    { id: 'award-group-name-body', label: '4열: 수상명, 학년반, 이름, 본문' }
  ];

  var FIELD_LABEL = {
    number: '번호',
    name: '이름',
    group: '학년반',
    grade: '학년',
    klass: '반',
    award: '수상명',
    body: '본문'
  };

  /* 머리글 낱말 → 항목. normalizeHeader 로 공백·기호를 뺀 뒤 정확히 비교합니다. */
  var FIELD_ALIASES = [
    ['number', ['번호', '연번', '순번', 'no', 'no.', '숫자', '번']],
    ['name', ['이름', '성명', '학생명', '학생이름', '수령인', '대상', '대상자', '학생']],
    ['group', ['학년반', '학년/반', '학급', '학급명', '소속', '반명', '교실', '학년반명']],
    ['grade', ['학년']],
    ['klass', ['반', '분반']],
    ['award', ['수상명', '상장명', '표창명', '훈격', '활동명', '임명명', '과정명', '상명', '표창', '상장', '칭호', '칭호명', '장학명', '장학금명']],
    ['body', ['본문', '내용', '문구', '상장문', '표창문', '확인문', '수료문', '임명문', '사유', '이유', '칭찬이유']]
  ];

  function normalizeHeader(cell) {
    return String(cell == null ? '' : cell)
      .replace(/[\s_\-().\[\]{}·:/]/g, '')
      .toLowerCase();
  }

  function fieldOfHeader(cell) {
    var n = normalizeHeader(cell);
    if (!n) return null;
    for (var i = 0; i < FIELD_ALIASES.length; i++) {
      var field = FIELD_ALIASES[i][0];
      var aliases = FIELD_ALIASES[i][1];
      for (var j = 0; j < aliases.length; j++) {
        if (normalizeHeader(aliases[j]) === n) return field;
      }
    }
    return null;
  }

  /* 첫 줄이 머리글인지 판단합니다. 머리글로 보이면 항목 → 열 번호 map 을, 아니면 null. */
  function detectHeader(cells) {
    if (!cells || !cells.length) return null;
    var map = {};
    var recognized = 0, unknown = 0, seen = {};
    for (var i = 0; i < cells.length; i++) {
      var c = String(cells[i] == null ? '' : cells[i]).trim();
      if (c === '') continue;
      var f = fieldOfHeader(c);
      if (f) {
        recognized += 1;
        if (seen[f] === undefined) { seen[f] = true; map[f] = i; }
      } else if (/^\d+$/.test(c)) {
        /* 숫자만 있는 칸은 머리글 판단에서 무시 */
      } else {
        unknown += 1;
      }
    }
    if (recognized >= 1 && unknown === 0) {
      /* 이름 열이 있거나, 이름 없이도 두 항목 이상이면 머리글로 본다 */
      if (map.name !== undefined || recognized >= 2) return map;
    }
    return null;
  }

  /* ======================================================================
     구분자 감지 · 따옴표 처리 파서
     ====================================================================== */
  function detectDelimiter(text) {
    var s = String(text == null ? '' : text).replace(/^\uFEFF/, '');
    var counts = { '\t': 0, ',': 0, ';': 0 };
    var inQuotes = false;
    for (var i = 0; i < s.length; i++) {
      var ch = s[i];
      if (ch === '"') { inQuotes = !inQuotes; continue; }
      if (inQuotes) continue;
      if (ch === '\t' || ch === ',' || ch === ';') counts[ch] += 1;
    }
    if (counts['\t'] > 0) return '\t';
    if (counts[','] > 0) return ',';
    if (counts[';'] > 0) return ';';
    return null;
  }

  /* 전체 글자를 한 번 훑어 줄 단위로 나눕니다. 따옴표 안의 구분자·줄바꿈·"" 이스케이프 처리. */
  function parseDelimited(text, delim) {
    var s = String(text == null ? '' : text).replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
    var rows = [];
    if (delim === null || delim === undefined) {
      var lines = s.split('\n');
      for (var li = 0; li < lines.length; li++) {
        if (lines[li].trim() === '') continue;
        rows.push({ line: li + 1, cells: [lines[li].trim()] });
      }
      return rows;
    }
    var i = 0, line = 1, n = s.length;
    var cells = [], cell = '', inQuotes = false, rowStart = 1;

    function pushRow() {
      cells.push(cell);
      var cleaned = [];
      var hasAny = false;
      for (var k = 0; k < cells.length; k++) {
        var v = cells[k].trim();
        cleaned.push(v);
        if (v !== '') hasAny = true;
      }
      if (hasAny) rows.push({ line: rowStart, cells: cleaned });
      cells = [];
      cell = '';
    }

    while (i < n) {
      var ch = s[i];
      if (inQuotes) {
        if (ch === '"') {
          if (s[i + 1] === '"') { cell += '"'; i += 2; continue; }
          inQuotes = false; i += 1; continue;
        }
        if (ch === '\n') line += 1;
        cell += ch; i += 1; continue;
      }
      if (ch === '"' && cell.trim() === '') { inQuotes = true; cell = ''; i += 1; continue; }
      if (ch === delim) { cells.push(cell); cell = ''; i += 1; continue; }
      if (ch === '\n') {
        pushRow();
        i += 1; line += 1; rowStart = line; continue;
      }
      cell += ch; i += 1;
    }
    pushRow();
    return rows;
  }

  /* ======================================================================
     열 배치 · 학년+반 합치기
     ====================================================================== */
  function indicesForLayout(layout, colCount) {
    switch (layout) {
      case 'name': return { name: 0 };
      case 'group-name': return { group: 0, name: 1 };
      case 'group-name-award': return { group: 0, name: 1, award: 2 };
      case 'award-group-name': return { award: 0, group: 1, name: 2 };
      case 'award-group-name-body': return { award: 0, group: 1, name: 2, body: 3 };
      case 'auto':
      default:
        if (colCount <= 1) return { name: 0 };
        if (colCount === 2) return { group: 0, name: 1 };
        if (colCount === 3) return { group: 0, name: 1, award: 2 };
        return { award: 0, group: 1, name: 2, body: 3 };
    }
  }

  function joinGradeClass(grade, klass) {
    var g = String(grade == null ? '' : grade).trim();
    var k = String(klass == null ? '' : klass).trim();
    if (!g && !k) return '';
    var gPart = g ? (/학년$/.test(g) ? g : g + '학년') : '';
    var kPart = k ? (/반$/.test(k) ? k : k + '반') : '';
    return (gPart + ' ' + kPart).trim();
  }

  function columnsFromMap(map) {
    var pairs = [];
    for (var key in map) {
      if (Object.prototype.hasOwnProperty.call(map, key) && map[key] !== undefined && map[key] !== null && FIELD_LABEL[key]) {
        pairs.push({ idx: map[key], label: FIELD_LABEL[key] });
      }
    }
    pairs.sort(function (a, b) { return a.idx - b.idx; });
    var labels = [];
    for (var i = 0; i < pairs.length; i++) labels.push(pairs[i].label);
    return labels;
  }

  function cellAt(cells, idx) {
    if (idx === undefined || idx === null || idx < 0 || idx >= cells.length) return '';
    return String(cells[idx] == null ? '' : cells[idx]).trim();
  }

  /* ======================================================================
     명단 파싱
     opts: { layout: 'auto' | 'name' | 'group-name' | ... }
     반환: {
       records: [{ line, name, group, award, body }],
       skipped: [{ line, reason, raw }],
       mode: 'header' | 'layout' | 'empty',
       layoutUsed: 'award-group-name-body' ...,
       columns: ['수상명', '학년반', '이름', '본문'],
       delimiter: '\t' | ',' | ';' | null
     }
     ====================================================================== */
  function parseRoster(text, opts) {
    var layout = (opts && opts.layout) || 'auto';
    var delim = detectDelimiter(text);
    var rows = parseDelimited(text, delim);
    var out = {
      records: [],
      skipped: [],
      mode: 'empty',
      layoutUsed: layout,
      columns: [],
      delimiter: delim
    };
    if (!rows.length) return out;

    var headerMap = detectHeader(rows[0].cells);
    var start = 0;
    var map = null;
    var mode = 'layout';

    if (headerMap) {
      start = 1;
      mode = 'header';
      map = {
        name: headerMap.name,
        group: headerMap.group,
        award: headerMap.award,
        body: headerMap.body
      };
      if (headerMap.grade !== undefined) map.grade = headerMap.grade;
      if (headerMap.klass !== undefined) map.klass = headerMap.klass;
      if (headerMap.number !== undefined) map.number = headerMap.number;
      out.layoutUsed = 'header';
    } else {
      /* 열 수는 첫 20줄(데이터) 중 가장 많은 칸 수로 정한다 */
      var maxCols = 1;
      var probe = Math.min(rows.length, 20);
      for (var p = 0; p < probe; p++) {
        if (rows[p].cells.length > maxCols) maxCols = rows[p].cells.length;
      }
      map = indicesForLayout(layout, maxCols);
      out.layoutUsed = (layout === 'auto') ? layoutForColCount(maxCols) : layout;
    }
    out.mode = mode;
    out.columns = columnsFromMap(map);

    for (var r = start; r < rows.length; r++) {
      var row = rows[r];
      var cells = row.cells;
      var name = cellAt(cells, map.name);
      var group = cellAt(cells, map.group);
      var grade = cellAt(cells, map.grade);
      var klass = cellAt(cells, map.klass);
      if (!group && (grade || klass)) group = joinGradeClass(grade, klass);
      var award = cellAt(cells, map.award);
      var body = cellAt(cells, map.body);

      if (!name) {
        var reason = (map.name !== undefined && cells.length <= map.name)
          ? '열 수가 모자라 이름을 찾지 못함(' + cells.length + '열)'
          : '이름이 비어 있음';
        out.skipped.push({ line: row.line, reason: reason, raw: cells.join(' | ') });
        continue;
      }
      out.records.push({ line: row.line, name: name, group: group, award: award, body: body });
    }
    return out;
  }

  function layoutForColCount(colCount) {
    if (colCount <= 1) return 'name';
    if (colCount === 2) return 'group-name';
    if (colCount === 3) return 'group-name-award';
    return 'award-group-name-body';
  }

  /* ======================================================================
     변수 치환 · HTML 이스케이프
     ====================================================================== */
  var VAR_RE = /\{\{\s*([^{}\s]+)\s*\}\}/g;

  function hasOwn(obj, key) {
    return !!obj && Object.prototype.hasOwnProperty.call(obj, key);
  }

  /* 글자 그대로 치환(한 번만). 모르는 변수는 그대로 둔다. */
  function substitute(tpl, vars) {
    var s = (tpl === undefined || tpl === null) ? '' : String(tpl);
    return s.replace(VAR_RE, function (m, key) {
      if (hasOwn(vars, key)) {
        var v = vars[key];
        return v === undefined || v === null ? '' : String(v);
      }
      return m;
    });
  }

  function escapeHtml(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  /* 화면·인쇄용: 글자와 치환값 모두 이스케이프하고 줄바꿈은 <br> 로. */
  function renderRich(tpl, vars) {
    var s = (tpl === undefined || tpl === null) ? '' : String(tpl);
    s = s.replace(/\r\n?/g, '\n');
    var out = '', last = 0, m;
    VAR_RE.lastIndex = 0;
    while ((m = VAR_RE.exec(s))) {
      out += escapeHtml(s.slice(last, m.index));
      var key = m[1];
      var val = hasOwn(vars, key) ? (vars[key] === undefined || vars[key] === null ? '' : String(vars[key])) : m[0];
      out += escapeHtml(val);
      last = m.index + m[0].length;
    }
    out += escapeHtml(s.slice(last));
    return out.replace(/\n/g, '<br>');
  }

  /* ======================================================================
     날짜 · 일련번호
     ====================================================================== */
  function yearFromDate(dateStr) {
    var m = /^(\d{4})-/.exec(String(dateStr == null ? '' : dateStr).trim());
    return m ? parseInt(m[1], 10) : 0;
  }

  function formatKoreanDate(dateStr) {
    var s = String(dateStr == null ? '' : dateStr).trim();
    if (!s) return '';
    var m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s);
    if (!m) return s;
    var y = parseInt(m[1], 10), mo = parseInt(m[2], 10), d = parseInt(m[3], 10);
    var dt = new Date(Date.UTC(y, mo - 1, d));
    if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return s;
    return y + '년 ' + mo + '월 ' + d + '일';
  }

  /* (2026, 1) → "제 2026-001 호" */
  function formatSerial(year, number, pad) {
    var p = (pad === undefined || pad === null) ? 3 : pad;
    var num = Math.floor(Number(number));
    if (!isFinite(num) || num < 0) num = 0;
    var numText = String(num);
    while (numText.length < p) numText = '0' + numText;
    var y = (year === undefined || year === null) ? '' : String(year).trim();
    if (y) return '제 ' + y + '-' + numText + ' 호';
    return '제 ' + numText + ' 호';
  }

  /* ======================================================================
     상장 목록 만들기
     settings: { title, body, award, issuer, date, year, startNumber, showSerial }
     ====================================================================== */
  function buildVars(rec, settings, number, serialText, award, year, dateText, issuerRaw) {
    return {
      '이름': rec.name || '',
      '성명': rec.name || '',
      '학년반': rec.group || '',
      '소속': rec.group || '',
      '수상명': award,
      '표창명': award,
      '활동명': award,
      '과정명': award,
      '칭호': award,
      '장학명': award,
      '일련번호': serialText,
      '번호': String(number),
      '연도': year ? String(year) : '',
      '날짜': dateText,
      '발급인': issuerRaw
    };
  }

  function buildCertificates(parsed, settings) {
    var s = settings || {};
    var records = (parsed && parsed.records) || [];
    var certs = [];

    var startNum = parseInt(s.startNumber, 10);
    if (isNaN(startNum)) startNum = 1;
    if (startNum < 0) startNum = 0;

    var year = parseInt(s.year, 10);
    if (isNaN(year) || year <= 0) year = yearFromDate(s.date);

    var dateText = formatKoreanDate(s.date || '');
    var showSerial = s.showSerial !== false;
    var showBadge = s.showBadge !== false;
    var sharedAward = s.award == null ? '' : String(s.award).trim();
    var sharedBody = s.body == null ? '' : String(s.body);
    var issuerRaw = s.issuer == null ? '' : String(s.issuer);
    var titleRaw = s.title == null ? '' : String(s.title);
    var badgeRaw = showBadge && s.badge != null ? String(s.badge).trim() : '';

    for (var i = 0; i < records.length; i++) {
      var rec = records[i];
      var number = startNum + i;
      var serialText = showSerial ? formatSerial(year, number, 3) : '';
      var recAward = (rec.award == null ? '' : String(rec.award)).trim();
      var award = recAward !== '' ? recAward : sharedAward;
      var recBody = (rec.body == null ? '' : String(rec.body)).trim();
      var bodyTpl = recBody !== '' ? rec.body : sharedBody;

      var vars = buildVars(rec, s, number, serialText, award, year, dateText, issuerRaw);
      certs.push({
        index: i,
        line: rec.line === undefined ? null : rec.line,
        number: number,
        serialText: serialText,
        name: rec.name || '',
        group: rec.group || '',
        award: award,
        titleHtml: renderRich(titleRaw, vars),
        titlePlain: substitute(titleRaw, vars),
        recipientGroupHtml: escapeHtml(rec.group || ''),
        recipientNameHtml: escapeHtml(rec.name || ''),
        bodyHtml: renderRich(bodyTpl, vars),
        bodyPlain: substitute(bodyTpl, vars),
        badgeHtml: renderRich(badgeRaw, vars),
        badgePlain: substitute(badgeRaw, vars),
        dateText: dateText,
        issuerHtml: renderRich(issuerRaw, vars),
        issuerPlain: substitute(issuerRaw, vars)
      });
    }
    return { certs: certs, count: certs.length };
  }

  /* ======================================================================
     예시 자료 (실제 학교명·실명 아님 — 가상의 한빛고등학교)
     기본값은 첫 프리셋(장학증서)의 예시 명단이고, 프리셋별 예시를 따로 가진다.
     ====================================================================== */
  function sampleRoster(presetId) {
    return getPreset(presetId).sample || PRESETS[0].sample;
  }

  function sampleCsv(presetId) { return sampleRoster(presetId) + '\n'; }

  /* ======================================================================
     내보내기
     ====================================================================== */
  var CertCore = {
    PRESETS: PRESETS,
    FRAMES: FRAMES,
    LAYOUTS: LAYOUTS,
    FIELD_LABEL: FIELD_LABEL,
    getPreset: getPreset,
    getFrame: getFrame,
    normalizeHeader: normalizeHeader,
    fieldOfHeader: fieldOfHeader,
    detectHeader: detectHeader,
    detectDelimiter: detectDelimiter,
    parseDelimited: parseDelimited,
    indicesForLayout: indicesForLayout,
    layoutForColCount: layoutForColCount,
    joinGradeClass: joinGradeClass,
    parseRoster: parseRoster,
    substitute: substitute,
    escapeHtml: escapeHtml,
    renderRich: renderRich,
    yearFromDate: yearFromDate,
    formatKoreanDate: formatKoreanDate,
    formatSerial: formatSerial,
    buildCertificates: buildCertificates,
    sampleRoster: sampleRoster,
    sampleCsv: sampleCsv
  };

  if (typeof module === 'object' && module.exports) module.exports = CertCore;
  root.CertCore = CertCore;
}(typeof globalThis !== 'undefined' ? globalThis : this));
