/* 교사 자동화 연구소 — 학생 활동보고서 양식 생성기
   서버·외부 라이브러리 없이 브라우저에서만 동작합니다.
   학생 개인정보를 입력받지 않고, 설정(유형·항목·문항)만 localStorage 와 URL 해시에 남깁니다. */
(function () {
  'use strict';

  var LS_KEY = 'gyosa-ar-v1';

  /* ---------------- 활동 유형 ---------------- */
  var TYPES = [
    {
      id: 'present', name: '발표',
      tip: '발표 자료와 대본을 함께 내면 준비 과정이 잘 드러납니다.',
      hints: {
        overview: '무엇을, 누구에게, 얼마 동안 발표했는지 적습니다.',
        process: '자료 찾기 → 내용 구성 → 자료 제작 → 발표 순서로 적습니다.',
        outcome: '발표 자료, 대본, 녹음·녹화 파일처럼 남은 것을 적습니다.'
      }
    },
    {
      id: 'inquiry', name: '조사·탐구',
      tip: '질문에서 시작해 자료로 답을 좁혀 간 과정이 핵심입니다.',
      hints: {
        overview: '무엇이 궁금해서 어떤 방법으로 알아봤는지 적습니다.',
        process: '질문 만들기 → 자료 찾기 → 내용 확인 → 정리 순서로 적습니다.',
        outcome: '조사 노트, 표, 그래프, 요약문처럼 남은 것을 적습니다.'
      }
    },
    {
      id: 'report', name: '보고서',
      tip: '주제를 정한 이유와 참고한 자료를 밝히면 글이 단단해집니다.',
      hints: {
        overview: '어떤 주제로, 무엇을 근거로 쓴 글인지 적습니다.',
        process: '주제 정하기 → 자료 찾기 → 개요 짜기 → 초고 → 고치기 순서로 적습니다.',
        outcome: '보고서 원고와 참고 자료 목록을 적습니다.'
      }
    },
    {
      id: 'experiment', name: '실험·실습',
      tip: '가설, 실험 설계, 결과, 해석이 순서대로 드러나게 적습니다.',
      hints: {
        overview: '어떤 실험을 어떤 조건에서 했는지 적습니다.',
        process: '가설 → 실험 설계 → 실험·측정 → 결과 정리 순서로 적습니다.',
        outcome: '실험 노트, 측정값 표, 그래프를 적습니다.'
      }
    },
    {
      id: 'debate', name: '토론·토의',
      tip: '내 주장과 근거, 상대 주장을 어떻게 다뤘는지 함께 적습니다.',
      hints: {
        overview: '어떤 논제로, 어느 입장에서 토론했는지 적습니다.',
        process: '논제 확인 → 입장 정하기 → 근거 찾기 → 토론 → 정리 순서로 적습니다.',
        outcome: '입론서, 반론 메모, 토론 정리문을 적습니다.'
      }
    },
    {
      id: 'reading', name: '독서',
      tip: '줄거리보다 인상 깊었던 대목과 내 생각이 중요합니다.',
      hints: {
        overview: '어떤 책을 언제 읽었고 무엇이 남았는지 적습니다.',
        process: '책 고르기 → 읽기 → 인상 깊은 대목 정리 → 생각 쓰기 순서로 적습니다.',
        outcome: '독서 기록장, 서평, 발표 자료를 적습니다.'
      }
    },
    {
      id: 'project', name: '프로젝트·협업',
      tip: '역할 분담과 협업 과정에서 조정한 일을 적습니다.',
      hints: {
        overview: '무엇을 함께 만들어 냈는지 적습니다.',
        process: '계획 → 역할 나누기 → 진행 → 점검 → 마무리 순서로 적습니다.',
        outcome: '완성한 결과물과 발표 자료를 적습니다.'
      }
    },
    {
      id: 'making', name: '창작·제작',
      tip: '만드는 과정에서 무엇을 왜 바꿨는지 적으면 좋습니다.',
      hints: {
        overview: '무엇을 어떤 재료와 방법으로 만들었는지 적습니다.',
        process: '구상 → 재료 준비 → 제작 → 수정 → 완성 순서로 적습니다.',
        outcome: '완성작, 제작 과정 사진, 설계 메모를 적습니다.'
      }
    },
    {
      id: 'field', name: '현장체험',
      tip: '다녀오기 전에 알아본 것과 달라진 생각을 함께 적습니다.',
      hints: {
        overview: '어디를 언제 다녀왔고 무엇을 봤는지 적습니다.',
        process: '사전 조사 → 견학·체험 → 기록 → 정리 순서로 적습니다.',
        outcome: '체험 기록, 사진, 소감문을 적습니다.'
      }
    }
  ];

  /* ---------------- 항목 ---------------- */
  var ITEMS = [
    { id: 'meta', g: 'base', o: 1, title: '기본 정보', desc: '교과명·단원, 활동 유형, 학년·반·번호·이름, 담당 교사' },
    { id: 'overview', g: 'base', o: 2, title: '활동 개요', desc: '무엇을 했는지 두어 줄로' },

    { id: 'motive', g: 'rec', o: 3, title: '활동 동기·계기', desc: '이 활동을 고른 이유' },
    { id: 'curric', g: 'rec', o: 4, title: '교과 단원 연계', desc: '단원명과 성취기준' },
    { id: 'content', g: 'rec', o: 7, title: '활동 내용', desc: '준비·진행·산출 과정을 구체적으로' },
    { id: 'process', g: 'rec', o: 8, title: '활동 과정·방법', desc: '어떤 방식으로 했는지 단계별로' },
    { id: 'result', g: 'rec', o: 10, title: '활동 결과', desc: '나온 결과·산출물과 그 의미' },
    { id: 'change', g: 'rec', o: 12, title: '생각의 변화', desc: '활동 전과 후, 앞으로 해볼 것' },
    { id: 'reflection', g: 'rec', o: 15, title: '느낀 점·성찰', desc: '알게 된 것과 달라진 생각' },
    { id: 'ai', g: 'rec', o: 24, title: 'AI 활용 여부 기록', desc: '사용한 도구, 쓴 부분, 본인 검토 여부' },
    { id: 'caution', g: 'rec', o: 25, title: '유의사항·서명란', desc: '표절 금지 안내와 서명' },

    { id: 'question', g: 'opt', o: 5, title: '탐구 질문·가설', desc: '알고 싶은 것과 예상한 답' },
    { id: 'materials', g: 'opt', o: 6, title: '준비물·자료·출처', desc: '준비한 것과 참고한 자료' },
    { id: 'roles', g: 'opt', o: 9, title: '역할 분담', desc: '모둠일 때 맡은 역할' },
    { id: 'concept', g: 'opt', o: 11, title: '배운 개념 정리', desc: '새로 알게 된 개념' },
    { id: 'scene', g: 'opt', o: 13, title: '인상 깊었던 장면·사례', desc: '기억에 남는 장면 하나' },
    { id: 'myq', g: 'opt', o: 14, title: '나만의 질문과 답', desc: '스스로 떠올린 질문과 답' },
    { id: 'trouble', g: 'opt', o: 16, title: '어려웠던 점과 해결', desc: '막힌 지점과 넘긴 방법' },
    { id: 'followup', g: 'opt', o: 17, title: '후속 탐구 계획', desc: '더 알아보고 싶은 것' },
    { id: 'selfeval', g: 'opt', o: 18, title: '자기평가 체크리스트', desc: '5문항, 문구 수정 가능' },
    { id: 'peer', g: 'opt', o: 19, title: '동료평가', desc: '모둠원끼리 잘한 점·보완할 점' },
    { id: 'refs', g: 'opt', o: 20, title: '참고문헌·출처 표기', desc: '출처 쓰는 형식과 빈 줄' },
    { id: 'photo', g: 'opt', o: 21, title: '사진·도표 첨부란', desc: '붙이는 자리와 설명' },
    { id: 'volume', g: 'opt', o: 22, title: '작성 분량 안내', desc: '글자 수 기준' },
    { id: 'submit', g: 'opt', o: 23, title: '제출 기한·방법', desc: '언제 어디로 낼지' },
    { id: 'rubric', g: 'opt', o: 26, title: '발표 평가 기준(교사용)', desc: '교사가 기록하는 평가표' },
    { id: 'feedback', g: 'opt', o: 27, title: '교사 확인·피드백란', desc: '확인과 조언을 적는 자리' }
  ];

  var BASE_IDS = ['meta', 'overview'];
  var REC_IDS = ['motive', 'curric', 'content', 'process', 'result', 'change', 'reflection', 'ai', 'caution'];
  var OPT_IDS = ['question', 'materials', 'roles', 'concept', 'scene', 'myq', 'trouble', 'followup',
    'selfeval', 'peer', 'refs', 'photo', 'volume', 'submit', 'rubric', 'feedback'];
  var SELECTABLE = REC_IDS.concat(OPT_IDS);

  var TYPE_BY_ID = {};
  TYPES.forEach(function (t) { TYPE_BY_ID[t.id] = t; });

  var GROUPS = [
    { key: 'base', label: '기본', note: '항상 들어갑니다' },
    { key: 'rec', label: '권장', note: '기본으로 켜져 있습니다' },
    { key: 'opt', label: '선택', note: '필요할 때만 켜세요' }
  ];

  var DEFAULT_SE = [
    '활동의 목표를 알고 참여했다.',
    '내가 맡은 부분을 끝까지 해냈다.',
    '자료를 찾아 근거로 삼았다.',
    '내 생각을 근거와 함께 표현했다.',
    '다음에 다시 한다면 보완할 점을 알고 있다.'
  ];

  /* ---------------- 상태 ---------------- */
  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function todayISO() {
    var d = new Date();
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  }
  function defaults() {
    return {
      v: 1,
      type: 'present',
      items: REC_IDS.slice(),
      se: DEFAULT_SE.slice(),
      vol: '',
      date: todayISO(),
      subj: '',
      due: '',
      how: ''
    };
  }

  var state = defaults();

  function sanitize(raw) {
    var s = defaults();
    if (!raw || typeof raw !== 'object') return s;
    if (typeof raw.type === 'string' && TYPE_BY_ID[raw.type]) s.type = raw.type;
    if (Array.isArray(raw.items)) {
      var seen = {};
      s.items = raw.items.filter(function (id) {
        if (SELECTABLE.indexOf(id) < 0 || seen[id]) return false;
        seen[id] = 1;
        return true;
      });
    }
    if (Array.isArray(raw.se)) {
      var se = raw.se.slice(0, 5).map(function (x) { return String(x).slice(0, 70); });
      while (se.length < 5) se.push('');
      s.se = se;
    }
    ['vol', 'date', 'subj', 'due', 'how'].forEach(function (k) {
      if (typeof raw[k] === 'string') s[k] = raw[k].slice(0, 60);
    });
    return s;
  }

  /* ---------------- URL 해시 ---------------- */
  function b64u(str) {
    var bytes = new TextEncoder().encode(str);
    var bin = '';
    for (var i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
  function unb64u(str) {
    var s = str.replace(/-/g, '+').replace(/_/g, '/');
    while (s.length % 4) s += '=';
    var bin = atob(s);
    var bytes = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new TextDecoder().decode(bytes);
  }
  function readHash() {
    var m = /[#&]s=([A-Za-z0-9_-]+)/.exec(location.hash || '');
    if (!m) return null;
    try { return JSON.parse(unb64u(m[1])); } catch (e) { return null; }
  }
  function writeHash() {
    var payload = b64u(JSON.stringify(state));
    try {
      history.replaceState(null, '', '#s=' + payload);
    } catch (e) {
      location.hash = 's=' + payload;
    }
    if (el.shareUrl) el.shareUrl.value = location.href;
  }

  function readStore() {
    try {
      var raw = localStorage.getItem(LS_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch (e) { return null; }
  }
  function saveStore() {
    try { localStorage.setItem(LS_KEY, JSON.stringify(state)); } catch (e) { /* 저장이 막혀도 동작은 계속 */ }
  }

  /* ---------------- 작은 도구 ---------------- */
  function esc(s) {
    return String(s).replace(/[&<>"]/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c];
    });
  }
  function dateISO(v) {
    var m = /(\d{4})\s*[.\-\/]\s*(\d{1,2})\s*[.\-\/]\s*(\d{1,2})/.exec(String(v || ''));
    if (!m) return '';
    var mo = Number(m[2]), d = Number(m[3]);
    if (mo < 1 || mo > 12 || d < 1 || d > 31) return '';
    return m[1] + '-' + pad2(mo) + '-' + pad2(d);
  }
  /* 날짜 표기: 2026-12-18 · 2026.12.18 · 2026/12/18 을 받아 "2026. 12. 18." 로 */
  function fmtDate(iso) {
    var s = String(iso || '').trim();
    if (!s) return '';
    var full = dateISO(s);
    if (full) {
      var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(full);
      return m[1] + '. ' + Number(m[2]) + '. ' + Number(m[3]) + '.';
    }
    return esc(s.slice(0, 20));
  }
  function lines(n, cls) {
    var out = '';
    for (var i = 0; i < n; i++) out += '<span class="ln' + (cls ? ' ' + cls : '') + '"></span>';
    return '<div class="lines">' + out + '</div>';
  }
  function row(label, inner) {
    return '<tr><th>' + label + '</th><td>' + inner + '</td></tr>';
  }
  function blankRows(n, cols) {
    var out = '';
    for (var i = 0; i < n; i++) {
      out += '<tr>';
      for (var c = 0; c < cols; c++) out += '<td></td>';
      out += '</tr>';
    }
    return out;
  }
  function hint(type, key, fallback) {
    return (type.hints && type.hints[key]) || fallback;
  }

  /* ---------------- 양식 조각 ---------------- */
  var RENDER = {
    meta: function (st, type) {
      return {
        title: '기본 정보',
        body: '<table class="wtab"><tbody>'
          + row('교과명', st.subj ? esc(st.subj) : '&nbsp;')
          + row('단원 또는 주제', '&nbsp;')
          + row('활동 유형', esc(type.name))
          + row('작성일', fmtDate(st.date) || '&nbsp;')
          + row('학년 · 반 · 번호',
            '<span class="blank w3"></span>학년&nbsp;&nbsp;<span class="blank w3"></span>반&nbsp;&nbsp;<span class="blank w3"></span>번호')
          + row('이름', '&nbsp;')
          + row('담당 교사', '&nbsp;')
          + '</tbody></table>'
      };
    },

    overview: function (st, type) {
      return {
        title: '활동 개요',
        hint: hint(type, 'overview', '무엇을 했는지 두어 줄로 적습니다.'),
        body: lines(2)
      };
    },

    motive: function (st, type) {
      return {
        title: '활동 동기·계기',
        hint: '이 활동을 고른 이유, 관심을 갖게 된 계기를 적습니다.',
        body: lines(3)
      };
    },

    curric: function (st, type) {
      return {
        title: '교과 단원 연계',
        hint: '수업에서 배운 단원과 연결해 적습니다. 성취기준은 교육과정 문서의 문장을 그대로 옮겨도 됩니다.',
        body: '<table class="wtab"><tbody>'
          + row('단원명', '&nbsp;')
          + row('성취기준', lines(2))
          + '</tbody></table>'
      };
    },

    content: function (st, type) {
      return {
        title: '활동 내용',
        hint: '무엇을 했는지 구체적으로 적습니다. 준비한 일, 진행한 일, 결과물이 나오기까지의 과정을 나눠 씁니다.',
        body: '<p class="lbl">준비</p>' + lines(2)
          + '<p class="lbl">진행</p>' + lines(3)
          + '<p class="lbl">산출·정리</p>' + lines(2)
      };
    },

    question: function (st, type) {
      return {
        title: '탐구 질문·가설',
        hint: '알고 싶은 것을 질문으로, 예상한 답을 가설로 적습니다.',
        body: '<p class="lbl">탐구 질문</p>' + lines(2)
          + '<p class="lbl">가설</p>' + lines(2)
      };
    },

    materials: function (st, type) {
      return {
        title: '준비물·자료·출처',
        hint: '직접 준비한 것과 참고한 자료를 나눠 적습니다.',
        body: '<p class="lbl">준비물·자료</p>' + lines(2)
          + '<p class="lbl">참고한 자료</p>' + lines(2)
      };
    },

    process: function (st, type) {
      return {
        title: '활동 과정·방법',
        hint: '어떤 방식으로 했는지 단계별로 적습니다. ' + hint(type, 'process', '준비 → 실행 → 정리 순서로 적습니다.'),
        body: '<ol class="steps">'
          + '<li><span class="n">1</span><span class="ln"></span></li>'
          + '<li><span class="n">2</span><span class="ln"></span></li>'
          + '<li><span class="n">3</span><span class="ln"></span></li>'
          + '<li><span class="n">4</span><span class="ln"></span></li>'
          + '</ol>'
      };
    },

    roles: function (st, type) {
      return {
        title: '역할 분담',
        hint: '모둠 활동이면 맡은 역할과 실제로 한 일을 적습니다.',
        body: '<table class="wtab"><thead><tr><th>이름</th><th>맡은 역할</th><th>한 일</th></tr></thead>'
          + '<tbody>' + blankRows(3, 3) + '</tbody></table>'
      };
    },

    result: function (st, type) {
      return {
        title: '활동 결과',
        hint: hint(type, 'outcome', '활동으로 나온 결과를 적습니다.') + ' 그 결과가 무엇을 뜻하는지도 한 줄 덧붙입니다.',
        body: lines(3)
      };
    },

    change: function (st, type) {
      return {
        title: '생각의 변화',
        hint: '활동을 전후로 내 생각이 어떻게 달라졌는지 세 칸에 나눠 적습니다.',
        body: '<table class="wtab"><tbody>'
          + row('활동 전', lines(1))
          + row('활동 후 달라진 점·새로 알게 된 것', lines(2))
          + row('앞으로 해볼 것', lines(1))
          + '</tbody></table>'
      };
    },

    concept: function (st, type) {
      return {
        title: '배운 개념 정리',
        hint: '활동하면서 새로 알게 된 개념을 내 말로 정리합니다.',
        body: lines(3)
      };
    },

    scene: function (st, type) {
      return {
        title: '인상 깊었던 장면·사례',
        hint: '가장 기억에 남는 장면이나 사례를 하나 골라, 그때 무엇을 보고 느꼈는지 적습니다.',
        body: lines(3)
      };
    },

    myq: function (st, type) {
      return {
        title: '나만의 질문과 답',
        hint: '활동 중에 스스로 떠올린 질문과, 직접 찾아낸 답을 적습니다.',
        body: '<table class="wtab"><thead><tr><th>내가 던진 질문</th><th>찾아낸 답</th></tr></thead>'
          + '<tbody>' + blankRows(2, 2) + '</tbody></table>'
      };
    },

    trouble: function (st, type) {
      return {
        title: '어려웠던 점과 해결',
        hint: '막힌 지점과 어떻게 넘겼는지 함께 적으면 과정이 드러납니다.',
        body: '<table class="wtab"><thead><tr><th>어려웠던 점</th><th>해결 방법</th></tr></thead>'
          + '<tbody>' + blankRows(3, 2) + '</tbody></table>'
      };
    },

    reflection: function (st, type) {
      return {
        title: '느낀 점·성찰',
        hint: '알게 된 것, 달라진 생각, 앞으로의 태도를 적습니다.',
        body: lines(4)
      };
    },

    followup: function (st, type) {
      return {
        title: '후속 탐구 계획',
        hint: '더 알아보고 싶은 것과 다음에 해 볼 활동을 적습니다.',
        body: lines(2)
      };
    },

    ai: function (st, type) {
      return {
        title: 'AI 활용 여부 기록',
        hint: 'AI를 썼다면 어떤 도구를 어디에 썼는지, 내용을 직접 확인했는지 적습니다. 쓰지 않았다면 “사용하지 않음”으로 적습니다.',
        body: '<table class="wtab"><thead><tr><th>사용한 도구</th><th>활용한 부분</th></tr></thead>'
          + '<tbody>' + blankRows(2, 2) + '</tbody></table>'
          + '<p class="one-line mt7">본인 검토 &nbsp;·&nbsp; 내용을 직접 확인함 (　　) &nbsp; 고쳐 쓴 부분 있음 (　　)</p>'
      };
    },

    caution: function (st, type) {
      return {
        title: '유의사항·서명란',
        hint: '제출 전에 아래를 확인하고 서명합니다.',
        body: '<ul class="notes">'
          + '<li>다른 사람의 글을 그대로 옮기지 않고, 인용한 자료는 출처를 밝혔습니다.</li>'
          + '<li>확인되지 않은 내용을 사실인 것처럼 쓰지 않았습니다.</li>'
          + '<li>이 보고서는 학생이 직접 정리하였습니다.</li>'
          + '</ul>'
          + '<div class="sign-row">서명 <span class="blank w10"></span> (날짜 <span class="blank w6"></span>)</div>'
      };
    },

    selfeval: function (st, type) {
      var qs = st.se.filter(function (q) { return q.trim(); });
      if (!qs.length) qs = [''];
      var rowsHtml = qs.map(function (q) {
        return '<tr><td>' + (q.trim() ? esc(q) : '&nbsp;') + '</td><td class="center"></td><td class="center"></td></tr>';
      }).join('');
      return {
        title: '자기평가 체크리스트',
        hint: '활동을 마친 뒤 스스로 점검합니다.',
        body: '<table class="wtab"><thead><tr><th>문항</th>'
          + '<th class="num-col">스스로 했다</th><th class="num-col">조금 더 필요</th>'
          + '</tr></thead><tbody>' + rowsHtml + '</tbody></table>'
      };
    },

    peer: function (st, type) {
      return {
        title: '동료평가',
        hint: '모둠원을 존중하는 말로, 잘한 점과 보완할 점을 한 가지씩 적습니다.',
        body: '<table class="wtab"><thead><tr><th>모둠원</th><th>잘한 점</th><th>보완할 점</th></tr></thead>'
          + '<tbody>' + blankRows(3, 3) + '</tbody></table>'
      };
    },

    refs: function (st, type) {
      return {
        title: '참고문헌·출처',
        hint: '인용한 자료는 형식에 맞춰 적습니다. 인터넷 자료는 접속일을 함께 적습니다.',
        body: '<p class="ex">책 · 저자(출판연도). 책 제목. 출판사.</p>'
          + '<p class="ex">웹 문서 · 기관명(연도). 문서 제목. 주소 (접속일 0000. 00. 00.)</p>'
          + lines(3)
      };
    },

    photo: function (st, type) {
      return {
        title: '사진·도표 첨부',
        hint: '사진이나 도표를 붙이고, 무엇을 보여 주는지 설명을 답니다.',
        body: '<div class="attach">사진·도표를 붙이는 자리</div>'
          + '<p class="one-line mt6">설명 <span class="blank w16"></span></p>'
      };
    },

    volume: function (st, type) {
      var n = String(st.vol || '').trim();
      return {
        title: '작성 분량',
        body: '<p class="one-line">공백 포함 '
          + (n ? '<strong>' + esc(n) + '</strong>' : '<span class="blank w4"></span>')
          + '자 내외로 작성합니다.</p>'
      };
    },

    submit: function (st, type) {
      return {
        title: '제출 기한·방법',
        body: '<table class="wtab"><tbody>'
          + row('제출 기한', fmtDate(st.due) || '&nbsp;')
          + row('제출 방법', st.how ? esc(st.how) : '&nbsp;')
          + '</tbody></table>'
      };
    },

    rubric: function (st, type) {
      return {
        title: '발표 평가 기준',
        tag: '교사용',
        hint: '발표를 들은 교사가 기록하는 자리입니다. 학생은 비워 둡니다.',
        body: '<table class="wtab"><thead><tr><th>평가 항목</th><th class="num-col">배점</th><th class="num-col">평가</th></tr></thead>'
          + '<tbody>'
          + '<tr><td>내용 구성</td><td class="center">4</td><td></td></tr>'
          + '<tr><td>전달력</td><td class="center">3</td><td></td></tr>'
          + '<tr><td>자료 활용</td><td class="center">2</td><td></td></tr>'
          + '<tr><td>질의응답</td><td class="center">1</td><td></td></tr>'
          + '<tr><td>계</td><td class="center">10</td><td></td></tr>'
          + '</tbody></table>'
      };
    },

    feedback: function (st, type) {
      return {
        title: '교사 확인·피드백',
        hint: '확인한 내용과 다음 활동에 대한 조언을 적습니다.',
        body: '<div class="box-lines">' + lines(3) + '</div>'
          + '<div class="sign-row">확인일 <span class="blank w6"></span> 교사 <span class="blank w8"></span></div>'
      };
    }
  };

  /* ---------------- 화면 요소 ---------------- */
  var el = {};
  function $(id) { return document.getElementById(id); }

  function headHtml(st, type) {
    return '<header class="sheet-head">'
      + '<p class="sheet-kicker">학생 활동보고서</p>'
      + '<h1>' + esc(type.name) + ' 활동보고서</h1>'
      + '<p class="sheet-note">이 양식은 학생이 활동을 스스로 정리하기 위한 것입니다. '
      + '학교생활기록부 기재는 교사의 판단과 교육부 기재요령에 따릅니다.</p>'
      + '</header>';
  }

  function secHtml(no, s) {
    return '<section class="sec">'
      + '<h2 class="sec-t"><span class="no">' + no + '</span> ' + esc(s.title)
      + (s.tag ? '<span class="tag">' + esc(s.tag) + '</span>' : '') + '</h2>'
      + (s.hint ? '<p class="sec-h">' + esc(s.hint) + '</p>' : '')
      + s.body
      + '</section>';
  }

  var lastCount = -1;

  function renderPreview() {
    var st = state;
    var type = TYPE_BY_ID[st.type] || TYPES[0];
    var ordered = ITEMS.slice().sort(function (a, b) { return a.o - b.o; });
    var html = '';
    var no = 0;

    ordered.forEach(function (item) {
      var on = BASE_IDS.indexOf(item.id) > -1 || st.items.indexOf(item.id) > -1;
      if (!on) return;
      var built = RENDER[item.id] ? RENDER[item.id](st, type) : null;
      if (!built) return;
      no += 1;
      html += secHtml(no, built);
    });

    el.sheet.innerHTML = headHtml(st, type) + html
      + '<p class="sheet-foot">양식 · 교사 자동화 연구소 (무료 도구)</p>';

    el.stepCount.textContent = no + '개 항목';
    if (no !== lastCount) {
      lastCount = no;
      el.live.textContent = '양식에 ' + no + '개 항목이 들어갑니다.';
    }
  }

  function renderUI() {
    el.typeGrid.innerHTML = TYPES.map(function (t) {
      return '<label class="tchip"><input type="radio" name="arType" value="' + t.id + '">'
        + '<span>' + esc(t.name) + '</span></label>';
    }).join('');

    el.itemGroups.innerHTML = GROUPS.map(function (g) {
      var rows = ITEMS.filter(function (i) { return i.g === g.key; }).map(function (i) {
        if (g.key === 'base') {
          return '<div class="chk is-locked"><span class="tick" aria-hidden="true">✓</span>'
            + '<span class="txt"><span class="ct">' + esc(i.title) + '</span>'
            + '<span class="cd">' + esc(i.desc) + '</span></span></div>';
        }
        return '<label class="chk" for="it-' + i.id + '">'
          + '<input type="checkbox" id="it-' + i.id + '" value="' + i.id + '">'
          + '<span class="txt"><span class="ct">' + esc(i.title) + '</span>'
          + '<span class="cd">' + esc(i.desc) + '</span></span></label>';
      }).join('');
      return '<fieldset class="grp"><legend>' + esc(g.label)
        + '<small>' + esc(g.note) + '</small></legend>' + rows + '</fieldset>';
    }).join('');
  }

  function syncUI() {
    var radios = el.typeGrid.querySelectorAll('input[name="arType"]');
    for (var i = 0; i < radios.length; i++) radios[i].checked = (radios[i].value === state.type);
    var boxes = el.itemGroups.querySelectorAll('input[type="checkbox"]');
    for (var j = 0; j < boxes.length; j++) boxes[j].checked = state.items.indexOf(boxes[j].value) > -1;
    el.typeTip.textContent = (TYPE_BY_ID[state.type] || TYPES[0]).tip;
    el.fSubj.value = state.subj;
    el.fDate.value = state.date;
    el.fSe.value = state.se.join('\n');
    el.fVol.value = state.vol;
    el.fDue.value = state.due;
    el.fHow.value = state.how;
  }

  function commit(withHash) {
    saveStore();
    if (withHash !== false) writeHash();
    renderPreview();
  }

  /* ---------------- 토스트 ---------------- */
  var toastTimer = null;
  function toast(msg) {
    el.toast.textContent = msg;
    el.toast.classList.add('is-on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.toast.classList.remove('is-on'); }, 2600);
  }

  /* ---------------- 이벤트 ---------------- */
  var debounceTimer = null;
  function debounce(fn) {
    clearTimeout(debounceTimer);
    debounceTimer = setTimeout(fn, 140);
  }

  function bind() {
    el.typeGrid.addEventListener('change', function (e) {
      var v = e.target && e.target.value;
      if (e.target.name !== 'arType' || !TYPE_BY_ID[v]) return;
      state.type = v;
      el.typeTip.textContent = TYPE_BY_ID[v].tip;
      commit();
    });

    el.itemGroups.addEventListener('change', function (e) {
      var t = e.target;
      if (!t || t.type !== 'checkbox') return;
      var id = t.value;
      var idx = state.items.indexOf(id);
      if (t.checked && idx < 0) state.items.push(id);
      if (!t.checked && idx > -1) state.items.splice(idx, 1);
      commit();
    });

    el.fSubj.addEventListener('input', function () {
      state.subj = el.fSubj.value.slice(0, 40);
      debounce(commit);
    });
    el.fSe.addEventListener('input', function () {
      var linesArr = el.fSe.value.split('\n').slice(0, 5);
      while (linesArr.length < 5) linesArr.push('');
      state.se = linesArr.map(function (x) { return x.slice(0, 70); });
      debounce(commit);
    });
    el.fVol.addEventListener('input', function () {
      state.vol = el.fVol.value.replace(/[^\d]/g, '').slice(0, 5);
      debounce(commit);
    });
    el.fHow.addEventListener('input', function () {
      state.how = el.fHow.value.slice(0, 60);
      debounce(commit);
    });
    el.fDate.addEventListener('input', function () {
      state.date = el.fDate.value.slice(0, 10);
      debounce(commit);
    });
    el.fDue.addEventListener('input', function () {
      state.due = el.fDue.value.slice(0, 10);
      debounce(commit);
    });
    el.fDate.addEventListener('blur', function () {
      var iso = dateISO(el.fDate.value);
      if (iso) { state.date = iso; el.fDate.value = iso; commit(); }
    });
    el.fDue.addEventListener('blur', function () {
      var iso = dateISO(el.fDue.value);
      if (iso) { state.due = iso; el.fDue.value = iso; commit(); }
    });

    el.printBtn.addEventListener('click', function () {
      renderPreview();
      window.print();
    });

    el.copyBtn.addEventListener('click', function () {
      writeHash();
      var url = location.href;
      var done = function () { toast('설정 링크를 복사했습니다.'); };
      var fail = function () {
        el.shareUrl.focus();
        el.shareUrl.select();
        toast('자동 복사가 막혔습니다. 아래 주소를 길게 눌러 복사해 주세요.');
      };
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(url).then(done, function () {
          try {
            el.shareUrl.focus();
            el.shareUrl.select();
            if (document.execCommand('copy')) { done(); return; }
          } catch (e) { /* 아래 안내로 */ }
          fail();
        });
      } else {
        try {
          el.shareUrl.focus();
          el.shareUrl.select();
          if (document.execCommand('copy')) { done(); return; }
        } catch (e2) { /* 아래 안내로 */ }
        fail();
      }
    });

    el.shareUrl.addEventListener('focus', function () { el.shareUrl.select(); });
    el.shareUrl.addEventListener('click', function () { el.shareUrl.select(); });

    el.resetBtn.addEventListener('click', function () {
      if (!window.confirm('모든 선택과 문항을 처음 상태로 되돌립니다. 계속할까요?')) return;
      state = defaults();
      syncUI();
      commit();
      el.typeTip.textContent = TYPE_BY_ID[state.type].tip;
      toast('처음 상태로 되돌렸습니다.');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });

    window.addEventListener('hashchange', function () {
      var fromHash = readHash();
      if (!fromHash) return;
      state = sanitize(fromHash);
      syncUI();
      renderPreview();
    });
  }

  /* ---------------- 시작 ---------------- */
  function init() {
    el = {
      typeGrid: $('typeGrid'),
      typeTip: $('typeTip'),
      itemGroups: $('itemGroups'),
      stepCount: $('stepCount'),
      sheet: $('sheet'),
      live: $('live'),
      toast: $('toast'),
      shareUrl: $('shareUrl'),
      printBtn: $('printBtn'),
      copyBtn: $('copyBtn'),
      resetBtn: $('resetBtn'),
      fSubj: $('fSubj'),
      fDate: $('fDate'),
      fSe: $('fSe'),
      fVol: $('fVol'),
      fDue: $('fDue'),
      fHow: $('fHow')
    };
    if (!el.sheet) return;

    renderUI();

    var fromHash = readHash();
    state = sanitize(fromHash || readStore() || null);

    syncUI();
    renderPreview();
    writeHash();
    bind();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
