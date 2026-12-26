/* 나이스에 없는 상장·증서 만들기 — 핵심 로직 단위 테스트
   실행:
     node tools/test-certificate-printer.js
   Node 가 없으면 QuickJS 로 같은 파일을 돌립니다 (tools/run-certificate-tests.py).
   실패가 하나라도 있으면 마지막에 throw 합니다. */
(function () {
  'use strict';

  var CC;
  if (typeof require === 'function' && typeof module === 'object') {
    CC = require('../static/tools/certificate-core.js');
  } else {
    CC = (typeof globalThis !== 'undefined' ? globalThis : this).CertCore;
  }
  if (!CC) throw new Error('CertCore 를 불러오지 못했습니다.');

  var pass = 0, fail = 0, logs = [];

  function ok(cond, name, extra) {
    if (cond) { pass += 1; return; }
    fail += 1;
    logs.push('  ✗ ' + name + (extra ? '\n      → ' + extra : ''));
  }
  function eq(actual, expected, name) {
    ok(actual === expected, name, '기대 ' + JSON.stringify(expected) + ' / 실제 ' + JSON.stringify(actual));
  }
  function contains(text, part, name) {
    ok(String(text).indexOf(part) !== -1, name, '포함해야 할 문자열 ' + JSON.stringify(part) + ' / 실제 ' + JSON.stringify(text));
  }
  function section(t) { logs.push('[' + t + ']'); }

  var SETTINGS_4COL = {
    title: '표 창 장',
    body: '위 학생은 {{수상명}} 부문에서 우수한 성과를 거두었기에 이에 표창합니다.',
    award: '학업우수상',
    issuer: '한빛고등학교장',
    date: '2026-12-26',
    year: 2026,
    startNumber: 1,
    showSerial: true
  };

  function cloneSettings(over) {
    var s = {};
    for (var k in SETTINGS_4COL) s[k] = SETTINGS_4COL[k];
    if (over) for (var j in over) s[j] = over[j];
    return s;
  }

  /* ======================================================================
     1. 구분자 감지 · 기본 파싱
     ====================================================================== */
  section('구분자 감지');
  eq(CC.detectDelimiter('학년반, 이름\n2학년 1반, 김민수'), ',', '쉼표 구분');
  eq(CC.detectDelimiter('학년반\t이름\n2학년 1반\t김민수'), '\t', '탭 구분');
  eq(CC.detectDelimiter('학년반; 이름\n2학년 1반; 김민수'), ';', '세미콜론 구분');
  eq(CC.detectDelimiter('학년반\t이름,소속\n2학년 1반\t김민수'), '\t', '탭이 있으면 탭 우선(쉼표가 섞여도)');
  eq(CC.detectDelimiter('김민수\n이서연'), null, '구분자 없음 → 한 줄 한 칸');
  eq(CC.detectDelimiter(''), null, '빈 문자열');

  section('예시 명단 파싱');
  var sample = CC.parseRoster(CC.sampleRoster(), { layout: 'auto' });
  eq(sample.records.length, 3, '예시 3명');
  eq(sample.skipped.length, 0, '예시 건너뜀 0');
  eq(sample.mode, 'header', '예시는 머리글 감지');
  eq(sample.records[0].name, '김민수', '1번 이름');
  eq(sample.records[0].group, '2학년 1반', '1번 학년반');
  eq(sample.records[0].award, '성적우수 장학금', '1번 수상명(장학금)');
  eq(sample.records[0].body, '', '1번 본문 빈칸 → 공통 본문 사용');
  eq(sample.records[1].name, '이서연', '2번 이름');
  eq(sample.records[1].award, '모범 장학금', '2번 수상명');
  contains(sample.records[1].body, '모범 장학생', '2번 본문');
  eq(sample.records[2].name, '박도윤', '3번 이름');
  eq(sample.records[2].award, '성장 장학금', '3번 수상명');
  eq(sample.columns.join(','), '수상명,학년반,이름,본문', '머리글 열 순서');
  eq(CC.sampleRoster().indexOf('서창'), -1, '예시 자료에 실제 학교명 없음');
  eq(CC.sampleCsv(), CC.sampleRoster() + '\n', '샘플 CSV = 예시 명단');
  eq(CC.sampleRoster(), CC.sampleRoster('scholarship'), '기본 예시 = 장학증서 예시');

  /* ======================================================================
     2. 탭(TSV)·줄바꿈·빈 줄·BOM
     ====================================================================== */
  section('탭 구분 붙여넣기(엑셀)');
  var tsv = CC.parseRoster('2학년 1반\t김민수\n2학년 1반\t이서연\n\n   \n2학년 2반\t박도윤', { layout: 'auto' });
  eq(tsv.records.length, 3, '탭 3명, 빈 줄 무시');
  eq(tsv.records[1].name, '이서연', '탭 2번 이름');
  eq(tsv.records[2].group, '2학년 2반', '탭 3번 학년반');
  eq(tsv.mode, 'layout', '머리글 없음 → 열 배치');
  eq(tsv.layoutUsed, 'group-name', '2열 자동 → 학년반·이름');
  eq(tsv.delimiter, '\t', '탭으로 감지');

  var crlf = CC.parseRoster('\uFEFF학년반,이름\r\n2학년 1반,김민수\r\n2학년 1반,이서연\r\n', { layout: 'auto' });
  eq(crlf.records.length, 2, 'BOM·CRLF 처리');
  eq(crlf.records[0].name, '김민수', 'CRLF 첫 이름');
  eq(crlf.mode, 'header', 'BOM 붙은 머리글도 감지');
  eq(crlf.records[0].line, 2, '머리글 다음 줄 번호 2');

  /* ======================================================================
     3. 따옴표 CSV
     ====================================================================== */
  section('따옴표 CSV');
  var quoted = CC.parseRoster('학년반,이름,수상명,본문\n2학년 1반,"김민수","표창장, 우수상","위 학생은 ""최우수""로 뽑혔기에 표창합니다."', { layout: 'auto' });
  eq(quoted.records.length, 1, '따옴표 행 1개');
  eq(quoted.records[0].name, '김민수', '따옴표 이름');
  eq(quoted.records[0].award, '표창장, 우수상', '따옴표 안 쉼표를 한 칸으로');
  eq(quoted.records[0].body, '위 학생은 "최우수"로 뽑혔기에 표창합니다.', '따옴표 "" 이스케이프');
  eq(quoted.mode, 'header', '따옴표 CSV 머리글 감지');

  var multi = CC.parseRoster('학년반,이름,본문\n2학년 1반,김민수,"첫째 줄\n둘째 줄"\n2학년 1반,이서연,셋째 줄', { layout: 'auto' });
  eq(multi.records.length, 2, '따옴표 안 줄바꿈을 한 셀로');
  eq(multi.records[0].body, '첫째 줄\n둘째 줄', '따옴표 안 줄바꿈 보존');
  eq(multi.records[1].name, '이서연', '줄바꿈 셀 뒤 다음 행도 읽음');
  eq(multi.records[1].line, 4, '따옴표 안 줄바꿈 후 줄 번호 보정');

  /* ======================================================================
     4. 머리글 낱말 · 학년/반 합치기
     ====================================================================== */
  section('머리글 해석');
  eq(CC.fieldOfHeader('성명'), 'name', '성명 → 이름');
  eq(CC.fieldOfHeader(' 학생 이름 '), 'name', '공백 낀 학생 이름 → 이름');
  eq(CC.fieldOfHeader('소속'), 'group', '소속 → 학년반');
  eq(CC.fieldOfHeader('훈격'), 'award', '훈격 → 수상명');
  eq(CC.fieldOfHeader('칭호'), 'award', '칭호 → 수상명');
  eq(CC.fieldOfHeader('장학금명'), 'award', '장학금명 → 수상명');
  eq(CC.fieldOfHeader('사유'), 'body', '사유 → 본문');
  eq(CC.fieldOfHeader('이유'), 'body', '이유 → 본문');
  eq(CC.fieldOfHeader('내용'), 'body', '내용 → 본문');
  eq(CC.fieldOfHeader('연번'), 'number', '연번 → 번호');
  eq(CC.fieldOfHeader('2학년 1반'), null, '값은 머리글이 아님');
  eq(CC.detectHeader(['학년반', '김민수']), null, '값이 섞인 줄은 머리글 아님');
  eq(CC.detectHeader(['이름']).name, 0, '한 칸 머리글 "이름"');
  eq(CC.detectHeader(['연번', '학년반', '이름']) !== null, true, '연번·학년반·이름 머리글');

  var syn = CC.parseRoster('연번,성명,소속,훈격,내용\n1,김민수,2학년 1반,학업우수상,본문 하나\n2,이서연,2학년 1반,과학탐구상,본문 둘', { layout: 'auto' });
  eq(syn.mode, 'header', '동의어 머리글 감지');
  eq(syn.records.length, 2, '동의어 머리글 2명');
  eq(syn.records[0].name, '김민수', '연번 열은 번호로 무시하고 성명 사용');
  eq(syn.records[0].group, '2학년 1반', '소속 → 학년반');
  eq(syn.records[0].award, '학업우수상', '훈격 → 수상명');
  eq(syn.records[0].body, '본문 하나', '내용 → 본문');
  eq(syn.columns.join(','), '번호,이름,학년반,수상명,본문', '동의어 머리글 열 순서');

  var gc = CC.parseRoster('학년,반,이름,상장명\n2,3,김민수,학업우수상\n1,5,이서연,성실상', { layout: 'auto' });
  eq(gc.records[0].group, '2학년 3반', '학년+반 합치기');
  eq(gc.records[1].group, '1학년 5반', '학년+반 합치기 2');
  eq(gc.records[0].award, '학업우수상', '상장명 → 수상명');
  eq(gc.columns.join(','), '학년,반,이름,수상명', '학년·반 열 표시');

  eq(CC.joinGradeClass('2', '3'), '2학년 3반', 'joinGradeClass 2,3');
  eq(CC.joinGradeClass('2학년', '3반'), '2학년 3반', 'joinGradeClass 이미 붙은 값');
  eq(CC.joinGradeClass('', '3'), '3반', '학년 없음');
  eq(CC.joinGradeClass('2', ''), '2학년', '반 없음');
  eq(CC.joinGradeClass('', ''), '', '둘 다 없음');

  /* ======================================================================
     5. 열 배치 선택
     ====================================================================== */
  section('열 배치');
  var one = CC.parseRoster('김민수\n이서연\n박도윤', { layout: 'auto' });
  eq(one.layoutUsed, 'name', '1열 자동 → 이름만');
  eq(one.records.length, 3, '1열 3명');
  eq(one.records[0].name, '김민수', '1열 이름');
  eq(one.records[0].group, '', '1열 학년반 없음');

  var three = CC.parseRoster('2학년 1반,김민수,학업우수상\n2학년 1반,이서연,성실상', { layout: 'auto' });
  eq(three.layoutUsed, 'group-name-award', '3열 자동 → 학년반·이름·수상명');
  eq(three.records[0].award, '학업우수상', '3열 수상명');

  var four = CC.parseRoster('학업우수상,2학년 1반,김민수,위 학생은 우수합니다.\n성실상,2학년 2반,이서연,출결이 성실합니다.', { layout: 'auto' });
  eq(four.layoutUsed, 'award-group-name-body', '4열 자동 → 수상명·학년반·이름·본문');
  eq(four.records[0].name, '김민수', '4열 이름');
  eq(four.records[0].award, '학업우수상', '4열 수상명');
  eq(four.records[1].body, '출결이 성실합니다.', '4열 본문');

  var manual = CC.parseRoster('2학년 1반,김민수,학업우수상,비고\n2학년 1반,이서연,성실상,비고2', { layout: 'group-name' });
  eq(manual.layoutUsed, 'group-name', '수동 2열 배치');
  eq(manual.records[0].name, '김민수', '수동 2열 이름');
  eq(manual.records[0].award, '', '수동 2열은 3열 값을 수상명으로 읽지 않음');

  var agn = CC.parseRoster('학업우수상,2학년 1반,김민수\n성실상,2학년 2반,이서연', { layout: 'award-group-name' });
  eq(agn.records[0].name, '김민수', '수동 수상명·학년반·이름 이름');
  eq(agn.records[0].award, '학업우수상', '수동 수상명·학년반·이름 수상명');

  var withHeaderManual = CC.parseRoster('학년반,이름\n2학년 1반,김민수', { layout: 'award-group-name' });
  eq(withHeaderManual.mode, 'header', '열 배치를 골라도 머리글이 있으면 머리글 우선');
  eq(withHeaderManual.records[0].name, '김민수', '머리글 우선 이름');

  /* ======================================================================
     6. 빈 줄·잘못된 행
     ====================================================================== */
  section('잘못된 행 처리');
  var bad = CC.parseRoster('수상명,학년반,이름,본문\n학업우수상,2학년 1반,김민수,\n성실상,2학년 1반,,본문\n과학상,2학년 1반,이서연,\n장학상,2학년 2반,박도윤,', { layout: 'auto' });
  eq(bad.records.length, 3, '유효 3명');
  eq(bad.skipped.length, 1, '건너뜀 1건');
  eq(bad.skipped[0].line, 3, '건너뛴 줄 번호');
  contains(bad.skipped[0].reason, '이름', '건너뜀 사유에 이름');

  var short = CC.parseRoster('학업우수상,2학년 1반\n성실상,2학년 1반,김민수,본문', { layout: 'award-group-name-body' });
  eq(short.records.length, 1, '열 부족 행은 건너뜀');
  eq(short.skipped.length, 1, '열 부족 1건');
  contains(short.skipped[0].reason, '열 수', '열 부족 사유');
  eq(short.records[0].name, '김민수', '남은 행은 정상');

  var empty = CC.parseRoster('', { layout: 'auto' });
  eq(empty.records.length, 0, '빈 입력 → 0명');
  eq(empty.mode, 'empty', '빈 입력 mode');
  eq(CC.parseRoster('   \n  ', { layout: 'auto' }).records.length, 0, '공백만 → 0명');
  var commas = CC.parseRoster(',,,\n,,,', { layout: 'auto' });
  eq(commas.records.length, 0, '빈 칸만 있는 줄 → 0명');
  eq(commas.skipped.length, 0, '빈 칸만 있는 줄은 무시');

  /* ======================================================================
     7. 변수 치환
     ====================================================================== */
  section('변수 치환');
  var vars = {
    '이름': '김민수', '성명': '김민수', '학년반': '2학년 1반', '소속': '2학년 1반',
    '수상명': '학업우수상', '표창명': '학업우수상', '활동명': '학업우수상', '과정명': '학업우수상',
    '칭호': '아침등교왕', '장학명': '성적우수 장학금',
    '일련번호': '제 2026-001 호', '번호': '1', '연도': '2026', '날짜': '2026년 12월 26일', '발급인': '한빛고등학교장'
  };
  eq(CC.substitute('{{이름}} ({{학년반}})', vars), '김민수 (2학년 1반)', '기본 치환');
  eq(CC.substitute('{{ 이름 }} / {{수상명}}', vars), '김민수 / 학업우수상', '중괄호 안 공백 허용');
  eq(CC.substitute('{{활동명}} · {{표창명}} · {{과정명}} · {{성명}} · {{소속}}', vars), '학업우수상 · 학업우수상 · 학업우수상 · 김민수 · 2학년 1반', '변수 별칭');
  eq(CC.substitute('{{칭호}} / {{장학명}}', vars), '아침등교왕 / 성적우수 장학금', '칭호·장학명 별칭');
  eq(CC.substitute('{{없는변수}} 그대로', vars), '{{없는변수}} 그대로', '모르는 변수는 그대로');
  eq(CC.substitute('{{이름}}{{이름}}{{이름}}', vars), '김민수김민수김민수', '여러 번 나온 변수');
  eq(CC.substitute('{{일련번호}}', vars), '제 2026-001 호', '일련번호 치환');
  eq(CC.substitute('{{이름}}', { '이름': '{{발급인}}', '발급인': '한빛고등학교장' }), '{{발급인}}', '한 번만 치환(값 안 변수 재치환 안 함)');
  eq(CC.substitute('', vars), '', '빈 템플릿');
  eq(CC.substitute('변수 없음', vars), '변수 없음', '변수 없는 템플릿');

  /* ======================================================================
     8. HTML 이스케이프 · XSS
     ====================================================================== */
  section('HTML 이스케이프(XSS)');
  eq(CC.escapeHtml('<script>alert(1)</script>'), '&lt;script&gt;alert(1)&lt;/script&gt;', '태그 이스케이프');
  eq(CC.escapeHtml('A & B "quo" \'ap\' <x>'), 'A &amp; B &quot;quo&quot; &#39;ap&#39; &lt;x&gt;', '&·따옴표·꺾쇠 모두');
  eq(CC.escapeHtml(null), '', 'null → 빈 문자열');
  eq(CC.escapeHtml(123), '123', '숫자 → 문자열');

  eq(CC.renderRich('위 학생 {{이름}}', { '이름': '<img src=x onerror=alert(1)>' }),
    '위 학생 &lt;img src=x onerror=alert(1)&gt;', '이름 속 태그 이스케이프');
  eq(CC.renderRich('<script>alert(1)</script> {{이름}}', { '이름': '김민수' }),
    '&lt;script&gt;alert(1)&lt;/script&gt; 김민수', '본문 템플릿 속 태그도 이스케이프');
  eq(CC.renderRich('{{수상명}}', { '수상명': '"특별" & <우수>' }),
    '&quot;특별&quot; &amp; &lt;우수&gt;', '수상명 속 기호 이스케이프');
  eq(CC.renderRich('{{없는변수}}', {}), '{{없는변수}}', '모르는 변수는 renderRich 에서도 그대로');
  eq(CC.renderRich('첫 줄\n둘째 줄', {}), '첫 줄<br>둘째 줄', '줄바꿈 → <br>');
  eq(CC.renderRich('윈도우\r\n줄바꿈', {}), '윈도우<br>줄바꿈', 'CRLF → <br>');
  eq(CC.renderRich('{{이름}}', { '이름': '{{발급인}}', '발급인': '한빛고등학교장' }), '{{발급인}}', '값 안 변수 재치환 안 함(renderRich)');
  eq(CC.substitute('줄1\n줄2', {}), '줄1\n줄2', 'substitute 는 줄바꿈 그대로');

  /* ======================================================================
     9. 날짜 · 일련번호
     ====================================================================== */
  section('날짜 형식');
  eq(CC.formatKoreanDate('2026-12-26'), '2026년 12월 26일', '기본 날짜');
  eq(CC.formatKoreanDate('2026-1-5'), '2026년 1월 5일', '한 자리 월·일');
  eq(CC.formatKoreanDate('2028-02-29'), '2028년 2월 29일', '윤년 2월 29일');
  eq(CC.formatKoreanDate('2026-02-30'), '2026-02-30', '없는 날짜는 적힌 그대로');
  eq(CC.formatKoreanDate(''), '', '빈 날짜');
  eq(CC.formatKoreanDate('2026.12.26'), '2026.12.26', '형식이 다르면 그대로');
  eq(CC.yearFromDate('2025-03-02'), 2025, '날짜에서 연도');
  eq(CC.yearFromDate(''), 0, '연도 없음');

  section('일련번호 자동 증가');
  eq(CC.formatSerial(2026, 1), '제 2026-001 호', '001 형식');
  eq(CC.formatSerial(2026, 12), '제 2026-012 호', '012 세 자리 채움');
  eq(CC.formatSerial(2026, 123), '제 2026-123 호', '세 자리');
  eq(CC.formatSerial(2026, 1234), '제 2026-1234 호', '네 자리는 그대로');
  eq(CC.formatSerial('', 7), '제 007 호', '연도 없음');
  eq(CC.formatSerial(2026, 0), '제 2026-000 호', '0번');

  /* ======================================================================
     10. 상장 목록 만들기
     ====================================================================== */
  section('상장 목록 만들기');
  var parsedSample = CC.parseRoster(CC.sampleRoster(), { layout: 'auto' });
  var built = CC.buildCertificates(parsedSample, cloneSettings());
  eq(built.count, 3, '예시 상장 3장');
  eq(built.certs[0].serialText, '제 2026-001 호', '1장째 일련번호');
  eq(built.certs[1].serialText, '제 2026-002 호', '2장째 일련번호');
  eq(built.certs[2].serialText, '제 2026-003 호', '3장째 일련번호');
  eq(built.certs[0].number, 1, '1장째 번호');
  eq(built.certs[0].name, '김민수', '1장째 이름');
  eq(built.certs[0].group, '2학년 1반', '1장째 학년반');
  eq(built.certs[0].award, '성적우수 장학금', '행 수상명 우선');
  eq(built.certs[0].bodyPlain, '위 학생은 성적우수 장학금 부문에서 우수한 성과를 거두었기에 이에 표창합니다.', '빈 행 본문 → 공통 본문 + 수상명 치환');
  eq(built.certs[1].bodyPlain, '위 학생은 맡은 일에 책임을 다하고 친구들을 먼저 챙기는 모범적인 태도로 모범 장학생으로 선정되었기에 이에 장학증서를 드립니다.', '행 본문이 있으면 행 본문');
  eq(built.certs[1].titlePlain, '표 창 장', '제목 치환');
  eq(built.certs[1].award, '모범 장학금', '2장째 행 수상명');
  eq(built.certs[0].dateText, '2026년 12월 26일', '날짜 문구');
  eq(built.certs[0].issuerPlain, '한빛고등학교장', '발급인');
  eq(built.certs[0].recipientNameHtml, '김민수', '받는 사람 이름');
  eq(built.certs[0].recipientGroupHtml, '2학년 1반', '받는 사람 학년반');
  contains(built.certs[0].bodyHtml, '성적우수 장학금', 'bodyHtml 에 수상명');

  var shared = CC.buildCertificates(CC.parseRoster('2학년 1반,김민수\n2학년 2반,이서연', { layout: 'auto' }), cloneSettings({ award: '성실상', startNumber: 10 }));
  eq(shared.certs[0].award, '성실상', '행에 수상명이 없으면 공통 수상명');
  eq(shared.certs[0].serialText, '제 2026-010 호', '시작 번호 10');
  eq(shared.certs[1].serialText, '제 2026-011 호', '시작 번호 10 다음 11');
  eq(shared.certs[1].number, 11, '번호 11');

  var noserial = CC.buildCertificates(parsedSample, cloneSettings({ showSerial: false }));
  eq(noserial.certs[0].serialText, '', '일련번호 숨김');
  var noserialBody = CC.buildCertificates(parsedSample, cloneSettings({ showSerial: false, body: '번호 {{일련번호}} 끝' }));
  eq(noserialBody.certs[0].bodyPlain, '번호  끝', '숨긴 일련번호 변수는 빈 값');

  var yearFromDate = CC.buildCertificates(parsedSample, cloneSettings({ year: '', date: '2025-03-02' }));
  eq(yearFromDate.certs[0].serialText, '제 2025-001 호', '연도가 비면 날짜에서 연도');

  var noskip = CC.parseRoster('수상명,학년반,이름,본문\n학업우수상,2학년 1반,김민수,\n성실상,2학년 1반,,본문\n과학상,2학년 1반,이서연,', { layout: 'auto' });
  var numbered = CC.buildCertificates(noskip, cloneSettings());
  eq(numbered.count, 2, '건너뛴 행 제외 2장');
  eq(numbered.certs[0].serialText, '제 2026-001 호', '건너뛴 행 뒤 번호 이어짐');
  eq(numbered.certs[1].serialText, '제 2026-002 호', '두 번째 유효 행 002');
  eq(numbered.certs[1].name, '이서연', '두 번째 유효 행 이름');

  var bodyVars = CC.buildCertificates(CC.parseRoster('2학년 1반,김민수\n2학년 1반,이서연', { layout: 'auto' }),
    cloneSettings({ body: '{{번호}}. {{학년반}} {{이름}} — {{일련번호}} ({{날짜}}, {{발급인}})' }));
  eq(bodyVars.certs[0].bodyPlain, '1. 2학년 1반 김민수 — 제 2026-001 호 (2026년 12월 26일, 한빛고등학교장)', '본문 모든 변수 치환');
  eq(bodyVars.certs[1].bodyPlain, '2. 2학년 1반 이서연 — 제 2026-002 호 (2026년 12월 26일, 한빛고등학교장)', '본문 모든 변수 치환 2');

  var xssRoster = CC.parseRoster('학년반,이름\n2학년 1반,<img src=x onerror=alert(1)>', { layout: 'auto' });
  var xssBuilt = CC.buildCertificates(xssRoster, cloneSettings({ issuer: '<b>한빛고등학교장</b>', title: '<i>표창</i>', body: '{{이름}} <script>1</script>' }));
  eq(xssBuilt.certs[0].recipientNameHtml, '&lt;img src=x onerror=alert(1)&gt;', '이름 XSS 이스케이프');
  eq(xssBuilt.certs[0].titleHtml, '&lt;i&gt;표창&lt;/i&gt;', '제목 이스케이프');
  eq(xssBuilt.certs[0].issuerHtml, '&lt;b&gt;한빛고등학교장&lt;/b&gt;', '발급인 이스케이프');
  eq(xssBuilt.certs[0].bodyHtml, '&lt;img src=x onerror=alert(1)&gt; &lt;script&gt;1&lt;/script&gt;', '본문 치환값·태그 이스케이프');
  eq(xssBuilt.certs[0].issuerPlain, '<b>한빛고등학교장</b>', 'issuerPlain 은 글자 그대로');

  eq(CC.buildCertificates(CC.parseRoster('', { layout: 'auto' }), cloneSettings()).count, 0, '명단 없으면 0장');

  /* ======================================================================
     11. 프리셋 — 나이스에 없는 양식 6종
     ====================================================================== */
  section('프리셋 — 나이스에 없는 6종');
  eq(CC.PRESETS.length, 6, '프리셋 6종');
  var ids = CC.PRESETS.map(function (p) { return p.id; }).join(',');
  eq(ids, 'scholarship,thanks,merit,council,class-award,club-confirm', '프리셋 순서·아이디');
  var labels = CC.PRESETS.map(function (p) { return p.label; }).join(',');
  eq(labels, '장학증서,감사장,공로상,학생자치회 임명장,학급 자체 상장,동아리·봉사 확인서', '프리셋 이름');
  eq(CC.PRESETS[0].id, 'scholarship', '첫 프리셋은 장학증서');
  var allLabels = labels + CC.PRESETS.map(function (p) { return p.sample; }).join(' ');
  ok(allLabels.indexOf('표창장') === -1, '프리셋·예시에 나이스 공식 표창장 이름이 없음');

  for (var pi = 0; pi < CC.PRESETS.length; pi++) {
    var pr = CC.PRESETS[pi];
    ok(pr.title.length > 0, pr.id + ' 제목 있음');
    ok(pr.body.indexOf('{{수상명}}') !== -1, pr.id + ' 본문에 {{수상명}} 사용');
    ok(pr.award.length > 0, pr.id + ' 수상명 기본값');
    ok(pr.issuer.length > 0, pr.id + ' 발급인 기본값');
    eq(CC.getFrame(pr.frame).id, pr.frame, pr.id + ' 추천 테두리가 FRAMES 에 있음');
    eq(typeof pr.badge, 'string', pr.id + ' 배지 기본값 문자열');
    ok(pr.sample.indexOf('서창') === -1, pr.id + ' 예시에 실제 학교명 없음');
    var ps = CC.parseRoster(pr.sample, { layout: 'auto' });
    eq(ps.mode, 'header', pr.id + ' 예시 명단 머리글 감지');
    eq(ps.records.length, 3, pr.id + ' 예시 3명');
    eq(ps.skipped.length, 0, pr.id + ' 예시 건너뜀 0');
    eq(ps.records[1].name.length > 0, true, pr.id + ' 예시 2번 이름 있음');
    eq(CC.sampleRoster(pr.id), pr.sample, pr.id + ' sampleRoster(id) 일치');
    eq(CC.sampleCsv(pr.id), pr.sample + '\n', pr.id + ' sampleCsv(id) 일치');
  }
  eq(CC.getPreset('scholarship').title, '장 학 증 서', '장학증서 제목');
  eq(CC.getPreset('thanks').title, '감 사 장', '감사장 제목');
  eq(CC.getPreset('merit').title, '공 로 상', '공로상 제목');
  eq(CC.getPreset('council').title, '임 명 장', '학생자치회 임명장 제목');
  eq(CC.getPreset('class-award').title, '학 급 상 장', '학급 자체 상장 제목');
  eq(CC.getPreset('club-confirm').title, '활 동 확 인 서', '동아리·봉사 확인서 제목');
  eq(CC.getPreset('scholarship').issuer, '한빛고 장학회장', '장학증서 발급인은 장학회장');
  eq(CC.getPreset('class-award').issuer, '2학년 1반 담임교사', '학급 상장 발급인은 담임교사');
  eq(CC.getPreset('class-award').frame, 'coral', '학급 상장 추천 테두리 코랄');
  eq(CC.getPreset('council').frame, 'mint', '학생자치회 임명장 추천 테두리 민트');
  eq(CC.getPreset('club-confirm').frame, 'mint', '동아리 확인서 추천 테두리 민트');
  eq(CC.getPreset('class-award').badge, '{{수상명}}', '학급 상장 배지 = 수상명');
  eq(CC.getPreset('club-confirm').badge, '', '동아리 확인서는 배지 기본 없음');
  eq(CC.getPreset('없는 아이디').id, 'scholarship', '모르는 프리셋은 장학증서로');

  var classSample = CC.parseRoster(CC.sampleRoster('class-award'), { layout: 'auto' });
  eq(classSample.records[0].award, '아침등교왕', '학급 상장 1번 칭호');
  eq(classSample.records[1].award, '질문왕', '학급 상장 2번 칭호');
  eq(classSample.records[2].award, '분위기메이커상', '학급 상장 3번 칭호');
  contains(classSample.records[0].body, '등교', '학급 상장 1번 이유');
  contains(classSample.records[2].body, '분위기', '학급 상장 3번 이유');
  var thanksSample = CC.parseRoster(CC.sampleRoster('thanks'), { layout: 'auto' });
  eq(thanksSample.records[0].group, '학부모', '감사장 소속(학부모)');
  contains(thanksSample.records[0].award, '재능기부', '감사장 수상명');
  var councilSample = CC.parseRoster(CC.sampleRoster('council'), { layout: 'auto' });
  contains(councilSample.records[0].award, '학생자치회 회장', '학생자치회 임명장 수상명');
  var clubSample = CC.parseRoster(CC.sampleRoster('club-confirm'), { layout: 'auto' });
  contains(clubSample.records[0].award, '별빛 과학봉사단', '동아리 확인서 활동명');

  /* ======================================================================
     11-2. 테두리 6종
     ====================================================================== */
  section('테두리 6종');
  eq(CC.FRAMES.length, 6, '테두리 6종');
  var frameIds = CC.FRAMES.map(function (f) { return f.id; }).join(',');
  eq(frameIds, 'gold,navy,coral,mint,mono,none', '테두리 아이디 순서(코랄·민트 추가)');
  eq(CC.getFrame('coral').label, '따뜻한 코랄', '코랄 테두리 이름');
  eq(CC.getFrame('mint').label, '민트 포인트', '민트 테두리 이름');
  eq(CC.getFrame('gold').label, '클래식 금색', '기존 금색 테두리 유지');
  eq(CC.getFrame('none').id, 'none', '기존 테두리 없음 유지');
  eq(CC.getFrame('없는 테두리').id, 'gold', '모르는 테두리는 금색으로');

  /* ======================================================================
     11-3. 상단 배지
     ====================================================================== */
  section('상단 배지');
  var badgeBuilt = CC.buildCertificates(parsedSample, cloneSettings({ badge: '{{수상명}}', showBadge: true }));
  eq(badgeBuilt.certs[0].badgePlain, '성적우수 장학금', '배지 {{수상명}} 치환');
  eq(badgeBuilt.certs[1].badgePlain, '모범 장학금', '행마다 다른 배지');
  eq(badgeBuilt.certs[0].badgeHtml, '성적우수 장학금', '배지 HTML');
  var badgeOff = CC.buildCertificates(parsedSample, cloneSettings({ badge: '{{수상명}}', showBadge: false }));
  eq(badgeOff.certs[0].badgePlain, '', 'showBadge false 면 배지 빈 값');
  eq(badgeOff.certs[0].badgeHtml, '', 'showBadge false 면 배지 HTML 빈 값');
  var badgeNone = CC.buildCertificates(parsedSample, cloneSettings({}));
  eq(badgeNone.certs[0].badgePlain, '', '배지 문구 없으면 빈 값');
  eq(badgeNone.certs[0].badgeHtml, '', '배지 문구 없으면 HTML 빈 값');
  var badgeFixed = CC.buildCertificates(parsedSample, cloneSettings({ badge: '학급 칭찬상' }));
  eq(badgeFixed.certs[1].badgePlain, '학급 칭찬상', '고정 배지 문구');
  var badgeXss = CC.buildCertificates(CC.parseRoster('수상명,이름\n<b>왕</b>,김민수', { layout: 'auto' }), cloneSettings({ badge: '{{수상명}}' }));
  eq(badgeXss.certs[0].badgeHtml, '&lt;b&gt;왕&lt;/b&gt;', '배지 XSS 이스케이프');

  /* ======================================================================
     11-4. 프리셋으로 실제 상장 만들기
     ====================================================================== */
  section('프리셋으로 상장 만들기');
  var schPreset = CC.getPreset('scholarship');
  var schBuilt = CC.buildCertificates(CC.parseRoster(CC.sampleRoster('scholarship'), { layout: 'auto' }), cloneSettings({
    title: schPreset.title, body: schPreset.body, award: schPreset.award, badge: schPreset.badge, issuer: schPreset.issuer
  }));
  eq(schBuilt.certs[0].titlePlain, '장 학 증 서', '장학증서 제목');
  eq(schBuilt.certs[0].bodyPlain, '위 학생은 평소 성실하고 모범적인 태도로 성적우수 장학금 대상자로 선정되었기에 이에 장학증서를 드립니다.', '장학증서 공통 본문 + 행 수상명 치환');
  eq(schBuilt.certs[0].badgePlain, '성적우수 장학금', '장학증서 배지');
  eq(schBuilt.certs[0].issuerPlain, '한빛고 장학회장', '장학증서 발급인');
  eq(schBuilt.certs[2].badgePlain, '성장 장학금', '3장째 배지');

  var classPreset = CC.getPreset('class-award');
  var classBuilt = CC.buildCertificates(CC.parseRoster(CC.sampleRoster('class-award'), { layout: 'auto' }), cloneSettings({
    title: classPreset.title, body: classPreset.body, award: classPreset.award, badge: classPreset.badge, issuer: classPreset.issuer
  }));
  eq(classBuilt.count, 3, '학급 자체 상장 3장');
  eq(classBuilt.certs[0].badgePlain, '아침등교왕', '학급 상장 1번 배지 = 칭호');
  eq(classBuilt.certs[2].badgePlain, '분위기메이커상', '학급 상장 3번 배지 = 칭호');
  contains(classBuilt.certs[0].bodyPlain, '교실 문을 열고', '학급 상장 1번 이유(행 본문)');
  eq(classBuilt.certs[0].issuerPlain, '2학년 1반 담임교사', '학급 상장 발급인 = 담임교사');

  var councilPreset = CC.getPreset('council');
  var councilBuilt = CC.buildCertificates(CC.parseRoster(CC.sampleRoster('council'), { layout: 'auto' }), cloneSettings({
    title: councilPreset.title, body: councilPreset.body, award: councilPreset.award, badge: councilPreset.badge, issuer: councilPreset.issuer
  }));
  eq(councilBuilt.certs[0].bodyPlain, '위 학생을 2026학년도 학생자치회 회장에 임명합니다. 책임감과 열정으로 학생자치회를 이끌어 주기를 기대합니다.', '학생자치회 임명장 본문');
  eq(councilBuilt.certs[1].badgePlain, '2026학년도 학생자치회 부회장', '학생자치회 부회장 배지');

  var clubPreset = CC.getPreset('club-confirm');
  var clubBuilt = CC.buildCertificates(CC.parseRoster(CC.sampleRoster('club-confirm'), { layout: 'auto' }), cloneSettings({
    title: clubPreset.title, body: clubPreset.body, award: clubPreset.award, badge: clubPreset.badge, issuer: clubPreset.issuer
  }));
  eq(clubBuilt.certs[0].badgePlain, '', '동아리 확인서 배지 없음');
  contains(clubBuilt.certs[0].bodyPlain, '과학실험 봉사활동', '동아리 확인서 1번 행 본문');
  var clubShared = CC.buildCertificates(CC.parseRoster('수상명,학년반,이름,본문\n별빛 과학봉사단, 2학년 1반, 이서연,', { layout: 'auto' }), cloneSettings({
    title: clubPreset.title, body: clubPreset.body, award: clubPreset.award, badge: clubPreset.badge, issuer: clubPreset.issuer
  }));
  contains(clubShared.certs[0].bodyPlain, '2학년 1반 소속으로', '동아리 확인서 공통 본문 {{학년반}} 치환');
  contains(clubShared.certs[0].bodyPlain, '별빛 과학봉사단 활동에', '동아리 확인서 공통 본문 {{수상명}} 치환');

  /* ======================================================================
     12. 레이아웃 목록
     ====================================================================== */
  section('레이아웃 목록');
  eq(CC.LAYOUTS.length, 6, '열 해석 선택지 6종');
  var layoutIds = CC.LAYOUTS.map(function (l) { return l.id; }).join(',');
  eq(layoutIds, 'auto,name,group-name,group-name-award,award-group-name,award-group-name-body', '레이아웃 아이디');
  eq(CC.indicesForLayout('auto', 2).name, 1, 'auto 2열 name 위치');
  eq(CC.indicesForLayout('auto', 4).body, 3, 'auto 4열 body 위치');
  eq(CC.indicesForLayout('name', 4).name, 0, '수동 1열 name 위치');
  eq(CC.layoutForColCount(1), 'name', '열 수 1');
  eq(CC.layoutForColCount(2), 'group-name', '열 수 2');
  eq(CC.layoutForColCount(3), 'group-name-award', '열 수 3');
  eq(CC.layoutForColCount(5), 'award-group-name-body', '열 수 5 이상');

  /* ======================================================================
     결과
     ====================================================================== */
  var summary = '나이스에 없는 상장·증서 만들기 테스트 — 통과 ' + pass + ' / 실패 ' + fail;
  if (typeof console !== 'undefined' && console.log) {
    if (fail) console.log(logs.join('\n'));
    console.log(summary);
  }
  if (fail > 0) throw new Error(summary + '\n' + logs.join('\n'));
  return summary;
}());
