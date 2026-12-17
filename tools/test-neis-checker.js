/* 2026 생기부 자동 교정기 — 검사 엔진 테스트
   실행:
     node tools/test-neis-checker.js
   Node 가 없는 환경에서는 QuickJS 로 같은 파일을 돌립니다 (tools/run-tests.py).

   규칙: 실패가 하나라도 있으면 마지막에 throw 하여 종료 코드가 0이 아니게 합니다. */
(function () {
  'use strict';

  var NEIS;
  if (typeof require === 'function' && typeof module === 'object') {
    NEIS = require('../static/tools/neis-checker.js');
  } else {
    NEIS = (typeof globalThis !== 'undefined' ? globalThis : this).NEIS;
  }
  if (!NEIS) throw new Error('NEIS 를 불러오지 못했습니다.');

  var pass = 0, fail = 0, logs = [];

  function ok(cond, name, extra) {
    if (cond) { pass += 1; return; }
    fail += 1;
    logs.push('  ✗ ' + name + (extra ? '\n      → ' + extra : ''));
  }
  function eq(actual, expected, name) {
    ok(actual === expected, name, '기대 ' + JSON.stringify(expected) + ' / 실제 ' + JSON.stringify(actual));
  }
  function has(list, pred, name) {
    var found = list.filter(pred);
    ok(found.length > 0, name, '해당 항목 없음 (전체 ' + list.length + '건)');
    return found;
  }
  function scan(text, area, prev) {
    return NEIS.scan(text, { areaId: area || 'subject', prevBytes: prev || 0 });
  }
  function byRid(res, rid) { return res.findings.filter(function (f) { return f.rid === rid; }); }
  function section(t) { logs.push('\n■ ' + t); }

  /* ====================================================================
     A. 바이트
     ==================================================================== */
  section('A. 바이트 계산');
  var b1 = NEIS.byteInfo('가나다');
  eq(b1.official, 9, 'A1 한글 3자 = 9B');
  var b2 = NEIS.byteInfo('abc 123');
  eq(b2.official, 7, 'A2 영문·숫자·공백 = 1B');
  var b3 = NEIS.byteInfo('가\n나');
  eq(b3.official, 7, 'A3 줄바꿈 공식 1B');
  eq(b3.safe, 8, 'A4 줄바꿈 보수 2B');
  var b4 = NEIS.byteInfo('가·나');
  eq(b4.official, 8, 'A5 가운데점 공식 2B');
  eq(b4.safe, 9, 'A6 가운데점 보수 3B');
  var b5 = NEIS.byteInfo('가나');
  eq(b5.chars, 2, 'A7 자수는 줄바꿈 제외');
  eq(NEIS.byteInfo('가\n나').chars, 2, 'A8 줄바꿈은 자수에서 제외');

  /* ====================================================================
     B. 문장 토크나이저
     ==================================================================== */
  section('B. 문장 토크나이저');
  function sents(t) { return NEIS.splitSentences(t).map(function (s) { return s.text; }); }
  var s1 = sents('첫 문장임. 둘째 문장임.');
  eq(s1.length, 2, 'B1 마침표로 2문장');
  var s2 = sents('값이 3.14로 나옴. 다음 문장임.');
  eq(s2.length, 2, 'B2 소수점에서 끊기지 않음');
  eq(s2[0], '값이 3.14로 나옴.', 'B3 소수점 문장 유지');
  var s3 = sents('2026.12.17. 실험을 함.');
  ok(s3[0].indexOf('2026.12.17.') === 0, 'B4 날짜에서 끊기지 않음', JSON.stringify(s3));
  eq(byRid(scan('3.14와 2.71을 비교함.'), 'PARANO').length, 0, 'B4b 소수점을 문단 번호로 오인하지 않음');
  eq(byRid(scan('1. 첫째 항목임'), 'PARANO').length, 1, 'B4c 줄 머리 번호는 문단 기호');
  var s4 = sents('보고서(U.S. 사례 포함)를 읽음. 다음임.');
  eq(s4.length, 2, 'B5 영문 약어에서 끊기지 않음');
  var s5 = sents('첫 줄임\n둘째 줄임');
  eq(s5.length, 2, 'B6 줄바꿈은 문장 경계');
  var s6 = sents('정말인가? 맞음!');
  eq(s6.length, 2, 'B7 물음표·느낌표도 문장 경계');

  /* ====================================================================
     C. 🔴 기재 금지 — 가~파목 + 4항
     ==================================================================== */
  section('C. 기재 금지');
  function banCount(t) { return scan(t).counts.ban; }
  ok(banCount('TOEIC 900점을 취득함') >= 1, 'C1 공인어학시험(가목)');
  ok(banCount('교내 과학탐구대회에서 금상을 수상함') >= 1, 'C2 교내대회·수상(나목)');
  ok(banCount('표창장을 받음') >= 1, 'C3 교외상(다목)');
  ok(banCount('자격증을 취득함') >= 1, 'C4 자격증(파목)');
  ok(banCount('모의고사에서 1등급을 받음') >= 1, 'C5 모의고사·등급(마목)');
  ok(banCount('논문을 학회지에 투고함') >= 1, 'C6 논문·학회(바목)');
  ok(banCount('도서를 출간함') >= 1, 'C7 도서출간(사목)');
  ok(banCount('특허를 출원함') >= 1, 'C8 지식재산권(아목)');
  ok(banCount('어학연수를 다녀옴') >= 1, 'C9 해외활동(자목)');
  ok(banCount('아버지가 의사인 학생임') >= 1, 'C10 부모 직업 암시(차목)');
  ok(banCount('장학금을 받음') >= 1, 'C11 장학금(카목)');
  ok(banCount('서울대학교 진학을 목표로 함') >= 1, 'C12 특정 대학명(타목)');
  ok(banCount('○○고등학교에서 활동함') >= 1, 'C13 학교명(4항)');
  ok(banCount('학교 축제인 한마당축제에 참여함') >= 1, 'C14 축제명(4항)');

  /* 조항 표기 확인 */
  var ban1 = scan('TOEIC 900점을 취득함').findings.filter(function (f) { return f.tier === 'ban'; })[0];
  ok(!!ban1 && ban1.provision.indexOf('3항') >= 0, 'C15 금지 항목에 조항(3항) 표시', ban1 && ban1.provision);

  section('C-2. 오탐 방지(화이트리스트)');
  eq(banCount('경상남도교육청 주최 행사에 참여함'), 0, 'C16 교육청은 기관명 예외');
  eq(banCount('교육부가 배포한 자료를 활용함'), 0, 'C17 교육부는 예외');
  eq(banCount('종합병원에서 봉사함'), 0, 'C18 종합병원은 일반 명사');
  eq(banCount('보건소에서 활동함'), 0, 'C19 보건소는 예외');
  eq(banCount('수상한 표정을 지음'), 0, 'C20 ‘수상하다(의심)’는 오탐 제외');
  eq(banCount('대학교 진학을 준비함'), 0, 'C21 ‘대학교’ 일반 명사는 통과');
  eq(banCount('외부 강사의 특강을 들음'), 0, 'C22 ‘외부 강사’는 통과');
  eq(banCount('특성화고교 교육과정을 이해함'), 0, 'C23 ‘특성화고교’는 학교명 아님');
  eq(banCount('수행평가에서 높은 성취를 보임'), 0, 'C24 수행평가는 성적 아님');

  /* ====================================================================
     D. 🟡 문체·어미
     ==================================================================== */
  section('D. 문체·어미 변환');
  function ending(t) { return NEIS.convertEnding(t); }
  eq(ending('탐구했다').full, '탐구함', 'D1 ~했다 → ~함');
  eq(ending('정리하였다').full, '정리함', 'D2 ~하였다 → ~함');
  eq(ending('분석한다').full, '분석함', 'D3 ~한다 → ~함');
  eq(ending('확인된다').full, '확인됨', 'D4 ~된다 → ~됨');
  eq(ending('학생이다').full, '학생임', 'D5 ~이다 → ~임');
  eq(ending('느꼈다').full, '느낌', 'D6 불규칙 느꼈다 → 느낌');
  eq(ending('배웠다').full, '배움', 'D7 불규칙 배웠다 → 배움');
  eq(ending('적극적이었다').full, '적극적임', 'D8 ~이었다 → ~임');
  eq(ending('참여한 적이 있다').full, '참여한 적이 있음', 'D9 ~있다 → ~있음');
  eq(ending('기대된다').full, '기대됨', 'D10 ~기대된다 → 기대됨');
  eq(ending('관찰하였다').full, '관찰함', 'D10b ~하였다 → ~함(규칙 활용)');
  ok(ending('발표했습니다').fixable === false, 'D11 ~습니다는 자동 변환하지 않음');
  ok(ending('탐구함') === null, 'D12 이미 명사형이면 통과');

  var st = scan('모둠 활동에서 열심히 참여했다.');
  ok(byRid(st, 'ENDING').length === 1, 'D13 서술형 어미 검출');
  ok(byRid(st, 'ENDING')[0].tier === 'avoid', 'D14 어미는 지양 등급');

  var st2 = scan('저는 이 활동을 통해 많은 것을 깨달았습니다.');
  ok(byRid(st2, 'S1').length >= 1, 'D15 1인칭 검출');
  ok(byRid(st2, 'S2').length >= 1 || byRid(st2, 'ENDING').length >= 1, 'D16 자소서체/어미 검출');

  var st3 = scan('타의 모범이 되는 학생임.');
  ok(byRid(st3, 'S3').length >= 1, 'D17 과장 표현 검출');
  ok(byRid(st3, 'S3')[0].alt.length > 0, 'D18 과장 표현에 대안 문구');

  ok(byRid(scan('앞으로도 노력하겠음.'), 'S2').length >= 1, 'D19 다짐 표현 검출');
  ok(byRid(scan('~할 것으로 기대됨.'), 'S4').length >= 1, 'D20 추측 표현 검출');

  /* ====================================================================
     E. 🟡 반복·만연체
     ==================================================================== */
  section('E. 반복·만연체');
  var rep = scan('열심히 참여함. 열심히 정리함. 열심히 발표함.');
  ok(byRid(rep, 'FILLER').length >= 1, 'E1 상투어 3회 반복 검출');
  var filler = byRid(rep, 'FILLER')[0];
  ok(filler && filler.spans.length === 3, 'E2 반복 위치 3곳 표시', filler && filler.spans.length);

  var rep2 = scan('다양한 자료를 조사함. 다양한 사례를 정리함.');
  eq(byRid(rep2, 'FILLER').filter(function (f) { return f.quote.indexOf('다양한') === 0; }).length, 0, 'E3 ‘다양한’ 2회는 아직 통과(기준 3회)');

  var long = '학생은 생명과학 시간에 유전자의 구조와 기능을 탐구하면서 DNA가 단백질을 만드는 과정을 조사하고, 이를 바탕으로 단백질 합성 과정을 그림으로 정리하여 모둠원에게 설명하는 활동을 수행하였으며, 발표 후 친구들의 질문에 답하며 개념을 확장함.';
  var lg = scan(long);
  ok(byRid(lg, 'LONG').length === 1, 'E4 120자 이상 만연체 검출 (' + long.length + '자)');

  var same = scan('유전자를 탐구함. 단백질을 탐구함. 세포를 탐구함.');
  ok(byRid(same, 'MANYEND').length >= 1 || byRid(same, 'SAMEEND').length >= 1, 'E5 같은 종결어 반복 검출');

  var dup = scan('모둠 활동에서 역할을 나누어 수행함. 모둠 활동에서 역할을 나누어 수행함.');
  ok(byRid(dup, 'DUPSENT').length >= 1, 'E6 같은 문장 반복 검출');

  /* ====================================================================
     F. 🟡 영문 약자
     ==================================================================== */
  section('F. 영문 약자');
  var ab = scan('AI를 활용하여 자료를 정리함.');
  var abF = byRid(ab, 'ABBR');
  ok(abF.length === 1, 'F1 약자 단독 사용 검출');
  eq(abF[0].fix.text, '인공지능(AI)을', 'F2 병기 치환 제안 + 조사(을) 맞춤');
  eq(scan('DNA와 RNA를 비교함.').findings.filter(function (f) { return f.rid === 'ABBR'; })[0].fix.text,
     '디옥시리보핵산(DNA)과', 'F2b 뒤 조사를 받침에 맞춤(DNA와 → …과)');
  eq(NEIS.applyEdits('DNA와 RNA를 비교함.', (function () {
        var f = scan('DNA와 RNA를 비교함.').findings.filter(function (x) { return x.rid === 'ABBR'; })[0];
        return [{ s: f.fix.s, e: f.fix.e, text: f.fix.text }];
      }())), '디옥시리보핵산(DNA)과 RNA를 비교함.', 'F2c 조사까지 자연스럽게 치환');
  eq(abF[0].tier, 'avoid', 'F3 약자는 금지가 아니라 지양');
  ok(abF[0].reason.indexOf('금지') >= 0, 'F4 안내에 “금지 아님” 명시');

  eq(byRid(scan('인공지능(AI)을 활용함.'), 'ABBR').length, 0, 'F5 이미 병기하면 통과');
  eq(byRid(scan('AI(인공지능)을 활용함.'), 'ABBR').length, 0, 'F6 한글(약자) 반대 형태도 통과');
  eq(byRid(scan('mRNA 백신을 이해함.'), 'ABBR').filter(function (f) { return f.quote === 'RNA'; }).length, 0, 'F7 mRNA 안의 RNA는 통과');
  eq(byRid(scan('DNA 구조를 탐구함.'), 'ABBR').length, 1, 'F8 DNA 검출');
  ok(scan('3D 프린터로 제작함.').findings.some(function (f) { return f.quote === '3D'; }), 'F9 3D 검출');
  eq(byRid(scan('pH 농도를 측정함.'), 'ABBR').length, 0, 'F10 pH는 약자 검사 대상 아님');
  ok(scan('pH 농도를 측정함.').notes.length >= 1, 'F11 화학식은 참고로 분리');

  /* ====================================================================
     G. 🔵 표기·맞춤법
     ==================================================================== */
  section('G. 표기·맞춤법');
  function fixOf(t) {
    var r = scan(t);
    var f = r.findings.filter(function (x) { return x.tier === 'fix' && x.fix; })[0];
    return f ? NEIS.applyEdits(t, [{ s: f.fix.s, e: f.fix.e, text: f.fix.text }]) : null;
  }
  var cases = [
    ['몇일 동안 관찰함.', '며칠 동안 관찰함.'],
    ['금새 적응함.', '금세 적응함.'],
    ['역활을 다함.', '역할을 다함.'],
    ['보고서를 제출했슴.', '보고서를 제출했음.'],
    ['결과가 확인되어짐.', '결과가 확인됨.'],
    ['모습이 보여짐.', '모습이 보임.'],
    ['자료를 정리할수있었음.', '자료를 정리할 수 있었음.'],
    ['값이 클 것같다.', '값이 클 것 같다.'],
    ['주제에대해 조사함.', '주제에 대해 조사함.'],
    ['실험을통해 확인함.', '실험을 통해 확인함.'],
    ['결과뿐만아니라 과정도 중요함.', '결과뿐만 아니라 과정도 중요함.'],
    ['오랫만에 만남.', '오랜만에 만남.'],
    ['어떻해 정리할지 고민함.', '어떻게 정리할지 고민함.'],
    ['웬지 낯설었음.', '왠지 낯설었음.'],
    ['할려고 계획함.', '하려고 계획함.']
  ];
  cases.forEach(function (c, i) {
    var got = fixOf(c[0]);
    eq(got, c[1], 'G' + (i + 1) + ' ' + c[0] + ' → ' + c[1]);
  });

  ok(scan('실험을통해 확인함.').findings.some(function (f) { return f.tier === 'fix'; }), 'G16 띄어쓰기 위반은 표기 등급');

  /* 이미 올바른 표기에 오탐하지 않는지 */
  var clean = [
    '학급 회의에서 의견을 끝까지 들음.',
    '어려움을 겪을 때 먼저 도와줌.',
    '결과가 좋지 않았지만 다시 시도함.',
    '자료를 정리해 두었음.',
    '실험을 통해 확인한 결과를 정리함.',
    '주제에 대해 조사한 내용을 발표함.',
    '결과뿐만 아니라 과정도 중요함.',
    '모둠 활동에서 역할을 나누어 수행함.'
  ];
  clean.forEach(function (t, i) {
    var r = scan(t);
    var bad = r.findings.filter(function (f) { return f.tier === 'fix'; });
    eq(bad.length, 0, 'G-C' + (i + 1) + ' 올바른 표기는 통과: ' + t, bad.map(function (f) { return f.label + '(' + f.quote + ')'; }).join(', '));
  });
  ok(scan('자료를 정리함').findings.some(function (f) { return f.rid === 'NOPERIOD'; }), 'G17 마침표 누락 검출');

  /* 가운데점 */
  var dot = scan('사과 · 배 · 감을 비교함.');
  var dotFix = dot.findings.filter(function (f) { return f.rid === 'P69'; });
  ok(dotFix.length >= 1, 'G18 가운데점 앞뒤 공백 검출');
  var dotOut = NEIS.applyEdits('사과 · 배 · 감을 비교함.', NDotEdits(dot));
  eq(dotOut, '사과·배·감을 비교함.', 'G19 가운데점 공백 제거 결과');
  function NDotEdits(r) {
    var e = [];
    r.findings.forEach(function (f) {
      if (f.fix && f.rid === 'P69') e.push({ s: f.fix.s, e: f.fix.e, text: f.fix.text });
    });
    return e;
  }

  /* 이중 공백·문장부호 */
  var sp = scan('자료를  정리함 .');
  var spOut = NEIS.applyEdits('자료를  정리함 .', sp.findings.filter(function (f) { return f.fix && f.tier === 'fix'; }).map(function (f) { return { s: f.fix.s, e: f.fix.e, text: f.fix.text }; }));
  ok(spOut.indexOf('  ') < 0, 'G20 이중 공백 제거', spOut);
  ok(spOut.indexOf(' .') < 0, 'G21 문장부호 앞 공백 제거', spOut);

  /* ====================================================================
     H. 규격·상태
     ==================================================================== */
  section('H. 바이트 한도·종합 상태');
  var exact = '가'.repeat(500);
  var r500 = scan(exact);
  eq(r500.total.official, 1500, 'H1 한글 500자 = 1,500B');
  eq(r500.over, false, 'H2 1,500B 정확히는 초과 아님');
  var r501 = scan('가'.repeat(501));
  eq(r501.over, true, 'H3 501자는 초과');
  eq(r501.status, 'fail', 'H4 분량 초과는 수정 필수');
  ok(r501.overBytes, 'H5 초과 바이트 표시');

  var beh = scan('가'.repeat(301), 'behavior');
  eq(beh.area.bytes, 900, 'H6 행특 900B');
  eq(beh.over, true, 'H7 행특 301자 초과');
  var beh2 = scan('가'.repeat(300), 'behavior');
  eq(beh2.over, false, 'H8 행특 300자 통과');

  var vol = scan('가'.repeat(51), 'volunteer');
  eq(vol.over, true, 'H9 봉사 50자 초과');
  eq(vol.area.bytes, 150, 'H10 봉사 150B');

  var prev = scan('가'.repeat(300), 'common', 600);
  eq(prev.total.official, 1500, 'G11 기입력 바이트 합산');
  eq(prev.over, false, 'H12 합산 1,500B 통과');
  eq(scan('가'.repeat(300), 'common', 700).over, true, 'H13 합산 초과 검출');

  eq(scan('').status, 'pass', 'H14 빈 입력은 통과');
  eq(scan('본 학생은 실험을 수행함.').status, 'pass', 'H15 깨끗한 문장은 통과');
  eq(scan('TOEIC 900점').status, 'fail', 'H16 금지 항목은 수정 필수');
  eq(scan('열심히 참여함. 열심히 정리함.').status, 'warn', 'H17 지양만 있으면 보완 권장');

  /* ====================================================================
     I. 교정 적용 / 일괄
     ==================================================================== */
  section('I. 교정 적용');
  var mixed = '본 학생은 DNA를 활용하여 자료를 정리할수있었음. 몇일 동안 열심히 관찰했다.';
  var mr = scan(mixed);
  var bulk = NEIS.bulkEdits(mr);
  ok(bulk.length >= 2, 'I1 일괄 교정 대상 2건 이상 (' + bulk.length + ')');
  var fixed = NEIS.applyEdits(mixed, bulk);
  ok(fixed.indexOf('할 수 있') >= 0, 'I2 일괄 교정에 띄어쓰기 포함', fixed);
  ok(fixed.indexOf('며칠') >= 0, 'I3 일괄 교정에 오타 포함', fixed);
  ok(fixed.indexOf('인공지능(DNA)') < 0, 'I4 일괄 교정이 금지어를 건드리지 않음', fixed);

  var eRes = scan('모둠 활동에서 열심히 참여했다. 결과를 정리하였다.');
  var eEdits = NEIS.endingEdits(eRes);
  eq(eEdits.length, 2, 'I5 어미 교정 대상 2건');
  var eOut = NEIS.applyEdits('모둠 활동에서 열심히 참여했다. 결과를 정리하였다.', eEdits);
  eq(eOut, '모둠 활동에서 열심히 참여함. 결과를 정리함.', 'I6 어미 일괄 정리 결과');

  var before = NEIS.byteInfo(fixed).official - NEIS.byteInfo(mixed).official;
  ok(typeof before === 'number', 'I7 바이트 변화량 계산');

  /* 겹치는 교정은 안전하게 */
  var ov = NEIS.applyEdits('가나다', [{ s: 0, e: 2, text: 'X' }, { s: 1, e: 3, text: 'Y' }]);
  eq(ov, '가Y', 'I8 겹치는 교정은 한 곳만 적용(뒤엣것)');

  /* ====================================================================
     J. 샘플 3종
     ==================================================================== */
  section('J. 샘플 문장');
  ['subject', 'behavior', 'career'].forEach(function (k) {
    var s = NEIS.SAMPLES[k];
    var r = scan(s, k);
    ok(r.findings.length >= 5, 'J ' + k + ' 샘플 검출 ' + r.findings.length + '건');
    ok(r.counts.ban >= 1, 'J ' + k + ' 샘플에 금지 항목 포함');
  });
  var smp = scan(NEIS.SAMPLES.subject, 'subject');
  ok(smp.counts.ban >= 3 && smp.counts.avoid >= 3 && smp.counts.fix >= 3,
    'J4 세특 샘플에 세 등급이 모두 나옴 (금지 ' + smp.counts.ban + ' / 지양 ' + smp.counts.avoid + ' / 표기 ' + smp.counts.fix + ')');

  /* ====================================================================
     결과
     ==================================================================== */
  var head = '생기부 교정기 테스트 — 통과 ' + pass + ' / 실패 ' + fail;
  if (typeof console !== 'undefined') {
    console.log(head);
    if (fail) console.log(logs.join('\n'));
  }
  if (fail) {
    throw new Error(head + '\n' + logs.join('\n'));
  }
  return head;
}());
