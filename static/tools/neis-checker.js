/* 교사 자동화 연구소 — 2026 생기부 자동 교정기
   서버·외부 라이브러리 없이 브라우저에서만 동작합니다.
   입력한 문장은 어디로도 전송·저장하지 않습니다.

   구성
     1) 문장 토크나이저           — 소수점·날짜·영문 약어에서 끊기지 않게
     2) 바이트 계산               — 공식(한글 3B) / 보수(엔터 2B, 기호 3B)
     3) 규칙 검사 엔진            — 🔴 기재 금지 / 🟡 입력 지양 / 🔵 표기
     4) 교정 적용                 — 개별·일괄·되돌리기
     5) 화면(UI)                  — DOM 이 있을 때만 초기화

   neis-rules.js 를 먼저 불러와야 합니다. (전역 NEIS_RULES) */
(function (root) {
  'use strict';

  var R = root.NEIS_RULES;
  if (!R && typeof require === 'function') {
    try { R = require('./neis-rules.js'); } catch (e) { R = null; }
  }
  if (!R) { throw new Error('neis-rules.js 를 먼저 불러와 주세요.'); }

  var TIER_ORDER = { ban: 0, avoid: 1, fix: 2 };
  var TIER_LEVEL = { fix: 1, avoid: 2, ban: 3 };

  /* ======================================================================
     1. 문장 토크나이저
     ====================================================================== */
  function splitSentences(text) {
    var out = [], n = text.length, start = 0, i = 0;

    function push(s, e) {
      var raw = text.slice(s, e);
      var lead = raw.length - raw.replace(/^\s+/, '').length;
      var tail = raw.length - raw.replace(/\s+$/, '').length;
      var a = s + lead, b = e - tail;
      if (b > a) out.push({ s: a, e: b, text: text.slice(a, b) });
    }

    while (i < n) {
      var ch = text.charAt(i);
      if (ch === '\n') { push(start, i); start = i + 1; i += 1; continue; }
      if (ch === '.' || ch === '?' || ch === '!') {
        var j = i;
        while (j + 1 < n && '.?!'.indexOf(text.charAt(j + 1)) >= 0) { j += 1; }
        var prev = text.charAt(i - 1);
        var next = text.charAt(j + 1);
        /* 소수점 3.14 · 날짜 2026.12.17. 내부 점은 경계가 아님 */
        if (ch === '.' && prev >= '0' && prev <= '9' && next >= '0' && next <= '9') {
          i = j + 1; continue;
        }
        /* 영문 약어 U.S. · e.g. : 점 뒤에 바로 글자가 오면 경계가 아님 */
        if (next && !/\s/.test(next)) { i = j + 1; continue; }
        /* 한 글자씩 찍는 약어(U.S. / e.g.) 뒤의 점도 경계가 아님 */
        if (ch === '.' && /^[A-Za-z]\.[A-Za-z]$/.test(text.slice(j - 3, j))) { i = j + 1; continue; }
        push(start, j + 1);
        start = j + 1;
        i = j + 1;
        continue;
      }
      i += 1;
    }
    if (start < n) push(start, n);
    return out;
  }

  /* ======================================================================
     2. 바이트 계산
     ====================================================================== */
  function utf8Len(ch) {
    var c = ch.codePointAt(0);
    if (c < 0x80) return 1;
    if (c < 0x800) return 2;
    if (c < 0x10000) return 3;
    return 4;
  }

  function byteInfo(text) {
    var official = 0, safe = 0, chars = 0, i = 0, n = text.length;
    while (i < n) {
      var ch = text.charAt(i);
      var cp = text.codePointAt(i);
      var step = cp > 0xFFFF ? 2 : 1;
      if (ch === '\n') { official += 1; safe += 2; i += step; continue; }
      if (ch === '\r') { i += step; continue; }
      chars += 1;
      if (cp < 0x80) { official += 1; safe += 1; }
      else if (cp >= 0xAC00 && cp <= 0xD7A3) { official += 3; safe += 3; }
      else {
        var u = utf8Len(ch);
        official += u;
        safe += (u < 3 ? 3 : u);   /* 기호·가운데점은 보수적으로 3B */
      }
      i += step;
    }
    return { official: official, safe: safe, chars: chars };
  }

  function getArea(id) {
    for (var i = 0; i < R.AREAS.length; i += 1) {
      if (R.AREAS[i].id === id) return R.AREAS[i];
    }
    return R.AREAS[0];
  }

  /* ======================================================================
     3. 검사 엔진
     ====================================================================== */
  var uid = 0;
  function nextId() { uid += 1; return 'f' + uid; }

  function escRe(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }

  function ctxOf(text, s, e) {
    return text.slice(Math.max(0, s - 14), Math.min(text.length, e + 6));
  }

  function isGenericPrefix(prefix) {
    if (!prefix) return false;
    for (var i = 0; i < prefix.length; i += 1) {
      if (R.GENERIC_PREFIX.test(prefix.slice(i))) return true;
    }
    return false;
  }

  function pushFinding(out, f) {
    f.id = nextId();
    if (!f.spans || !f.spans.length) { f.spans = [{ s: f.s, e: f.e }]; }
    if (!f.sev) { f.sev = f.tier === 'ban' ? 'high' : (f.tier === 'avoid' ? 'mid' : 'low'); }
    out.push(f);
  }

  /* 정규식 기반 규칙 (금지·문체·표기) */
  function scanRules(text, rules, out, opts) {
    opts = opts || {};
    rules.forEach(function (rule) {
      var flags = rule.re.flags.indexOf('g') >= 0 ? rule.re.flags : rule.re.flags + 'g';
      var re = new RegExp(rule.re.source, flags);
      var m, hits = 0;
      while ((m = re.exec(text)) !== null) {
        if (m[0].length === 0) { re.lastIndex += 1; continue; }
        hits += 1;
        if (hits > 300) break;

        var s = m.index, e = s + m[0].length;

        /* 오탐 방지 1: 주변 문맥 허용 목록 */
        if (rule.whitelist) {
          var ctx = ctxOf(text, s, e);
          var wl = Array.isArray(rule.whitelist) ? rule.whitelist : [rule.whitelist];
          var allowed = false;
          for (var i = 0; i < wl.length; i += 1) { if (wl[i].test(ctx)) { allowed = true; break; } }
          if (allowed) continue;
        }
        /* 오탐 방지 2: 규칙 자체 제외 패턴 */
        if (rule.ignore) {
          var ig = false;
          for (var k = 0; k < rule.ignore.length; k += 1) {
            if (rule.ignore[k].test(m[0]) || rule.ignore[k].test(ctxOf(text, s, e))) { ig = true; break; }
          }
          if (ig) continue;
        }
        /* 오탐 방지 3: 일반 명사 접두어 */
        var word = m[1] || m[2] || '';
        if (rule.genericPrefix && word && isGenericPrefix(word)) continue;
        /* 오탐 방지 4: 예외 낱말 */
        if (rule.skipWords && word && rule.skipWords.indexOf(word) >= 0) continue;

        var fix = null;
        if (rule.fix) {
          var rep = rule.fix.text;
          if (typeof rep === 'function') { rep = rep.apply(null, m); }
          fix = { s: s, e: e, text: rep, label: rule.fix.label, bulk: rule.fix.bulk !== false };
        }
        pushFinding(out, {
          rid: rule.id,
          tier: rule.tier || opts.tier || 'fix',
          sev: rule.sev,
          label: rule.label,
          provision: rule.provision || '',
          reason: rule.reason || '',
          alt: rule.alt || '',
          quote: m[0],
          fix: fix,
          spans: [{ s: s, e: e }]
        });
      }
    });
  }

  /* 영문 약자 — 첫 등장에 한글 병기가 없을 때만 */
  function isIntroduced(text, s, e) {
    if (text.charAt(s - 1) === '(' && /[가-힣]/.test(text.charAt(s - 2))) return true;
    if (text.charAt(e) === '(') {
      var after = text.slice(e + 1, e + 4);
      if (/^[가-힣]/.test(after)) return true;
    }
    return false;
  }

  /* 한글 받침 확인 — 뒤에 오는 조사를 맞춰 주기 위해 */
  function hasFinalConsonant(word) {
    if (!word) return false;
    var c = word.charCodeAt(word.length - 1);
    if (c < 0xAC00 || c > 0xD7A3) return false;
    return (c - 0xAC00) % 28 !== 0;
  }
  function hasRieul(word) {
    if (!word) return false;
    var c = word.charCodeAt(word.length - 1);
    if (c < 0xAC00 || c > 0xD7A3) return false;
    return (c - 0xAC00) % 28 === 8;
  }
  /* 약자를 한글명으로 바꿀 때 뒤 조사를 자연스럽게 (DNA와 → 디옥시리보핵산과) */
  function adjustParticle(ko, following) {
    var fin = hasFinalConsonant(ko);
    var map = {
      '은': fin ? '은' : '는', '는': fin ? '은' : '는',
      '이': fin ? '이' : '가', '가': fin ? '이' : '가',
      '을': fin ? '을' : '를', '를': fin ? '을' : '를',
      '과': fin ? '과' : '와', '와': fin ? '과' : '와',
      '로': (fin && !hasRieul(ko)) ? '으로' : '로'
    };
    var two = following.slice(0, 2);
    if (two === '으로') return { consume: 2, text: (fin && !hasRieul(ko)) ? '으로' : '로' };
    var one = following.slice(0, 1);
    if (map[one]) return { consume: 1, text: map[one] };
    return null;
  }

  function scanAbbreviations(text, out) {
    R.ABBREVIATIONS.forEach(function (entry) {
      var abbr = entry.a;
      var re = new RegExp('(^|[^A-Za-z0-9])(' + escRe(abbr) + ')(?![A-Za-z0-9])', 'g');
      var m;
      while ((m = re.exec(text)) !== null) {
        var s = m.index + m[1].length, e = s + abbr.length;
        if (isIntroduced(text, s, e)) return;      /* 이미 병기됨 → 이 약자는 통과 */

        var ko = entry.ko;
        var rep = ko + '(' + abbr + ')';
        var fixEnd = e;
        var following = text.slice(e, e + 3);
        var part = adjustParticle(ko, following);
        var afterChar = part ? text.charAt(e + part.consume) : '';
        if (part && (afterChar === '' || /[\s,.)\]·]/.test(afterChar))) {
          /* 조사까지 함께 바꿔 문장이 어색해지지 않게 */
          rep += part.text;
          fixEnd = e + part.consume;
        }

        pushFinding(out, {
          rid: 'ABBR', tier: 'avoid', sev: 'mid',
          label: '영문 약자 단독 사용',
          provision: '서술형 항목 기재 방법 · 금지 아님(가독성 권고)',
          reason: '‘' + abbr + '’이(가) 한글 풀이 없이 처음 나왔습니다. 기재요령상 금지는 아니지만, 처음 한 번은 ‘' + ko + '(' + abbr + ')' + '처럼 병기하면 읽기 쉽습니다.',
          alt: rep,
          quote: abbr,
          spans: [{ s: s, e: e }],
          fix: { s: s, e: fixEnd, text: rep, label: '병기 넣기', bulk: true }
        });
        return;  /* 첫 등장만 검사 */
      }
    });
  }

  /* 문장 끝 어미 변환 */
  function convertEnding(t) {
    var key;
    for (key in R.ENDING_LEXICON) {
      if (Object.prototype.hasOwnProperty.call(R.ENDING_LEXICON, key) && t.slice(-key.length) === key) {
        var val = R.ENDING_LEXICON[key];
        return {
          fromLen: key.length, to: val,
          full: t.slice(0, t.length - key.length) + val,
          label: '서술형 어미', fixable: true
        };
      }
    }
    for (var i = 0; i < R.ENDING_RULES.length; i += 1) {
      var rule = R.ENDING_RULES[i];
      var m = rule.re.exec(t);
      if (!m) continue;
      if (rule.fixable === false) {
        return { fromLen: m[0].length, to: null, full: null, label: rule.label, fixable: false };
      }
      var rep = m[0].replace(rule.re, rule.to);
      return {
        fromLen: m[0].length, to: rep,
        full: t.slice(0, t.length - m[0].length) + rep,
        label: rule.label, fixable: true
      };
    }
    return null;
  }

  function scanSentences(text, out) {
    var sents = splitSentences(text);
    var endingWords = [];

    sents.forEach(function (sn) {
      var body = sn.text.replace(/[.!?…]+$/, '');
      if (!body) return;

      /* (1) 어미 */
      var conv = convertEnding(body);
      if (conv) {
        var st = sn.s + body.length - conv.fromLen;
        var found = {
          rid: 'ENDING', tier: 'avoid', sev: 'mid',
          label: conv.label,
          provision: '서술형 항목 기재 방법(명사형 종결)',
          reason: conv.fixable
            ? '문장을 ‘~함/~임/~됨’ 같은 명사형으로 끝내면 생기부 문체에 맞습니다.'
            : '‘~했습니다/~입니다’ 같은 서술형 어미는 명사형으로 바꿔야 합니다. 끝부분을 다시 써 주세요.',
          alt: conv.fixable ? '‘' + body.slice(-conv.fromLen) + '’ → ‘' + conv.to + '’' : '문장 끝을 ‘~함 / ~임 / ~됨 / ~보임’으로',
          quote: body.slice(-conv.fromLen),
          spans: [{ s: st, e: sn.s + body.length }],
          fix: conv.fixable ? { s: st, e: sn.s + body.length, text: conv.to, label: '어미 바꾸기', bulk: false, ending: true } : null
        };
        pushFinding(out, found);
      }

      /* (2) 만연체 */
      if (sn.text.length >= 120) {
        var commas = (sn.text.match(/,/g) || []).length;
        pushFinding(out, {
          rid: 'LONG', tier: 'avoid', sev: 'mid',
          label: '만연체(긴 문장)',
          provision: '서술형 항목 기재 방법(한 문장 한 내용)',
          reason: '한 문장이 ' + sn.text.length + '자입니다. 120자를 넘으면 읽는 사람이 내용을 놓치기 쉽습니다. 쉼표나 ‘~하며/~하여’ 자리에서 두 문장으로 끊어 보세요.',
          alt: commas > 0 ? '쉼표 ' + commas + '곳 중 가운데 지점에서 끊기' : '‘~하며’ ‘~한 뒤’ 자리에서 끊기',
          quote: sn.text.slice(0, 26) + '…',
          spans: [{ s: sn.s, e: sn.e }],
          fix: null
        });
      }

      /* (3) 종결어 반복용 목록 */
      var tail = body.slice(-3);
      var lastWord = body.split(/\s+/).pop();
      if (lastWord && lastWord.length >= 2) endingWords.push({ w: lastWord, s: sn.s + body.length - lastWord.length, e: sn.s + body.length });
      else if (tail) endingWords.push({ w: tail, s: sn.s + body.length - tail.length, e: sn.s + body.length });
    });

    /* (4) 연속 두 문장이 같은 말로 끝남 */
    for (var i = 1; i < endingWords.length; i += 1) {
      if (endingWords[i].w === endingWords[i - 1].w && endingWords[i].w.length >= 2) {
        pushFinding(out, {
          rid: 'SAMEEND', tier: 'avoid', sev: 'mid',
          label: '연속된 같은 종결어',
          provision: '서술형 항목 기재 방법(문장 리듬)',
          reason: '앞 문장과 같은 ‘' + endingWords[i].w + '’로 끝납니다. 같은 어미가 이어지면 문장이 단조로워집니다.',
          alt: '한쪽을 ‘~보임’, ‘~나타남’, ‘~기여함’ 등으로',
          quote: endingWords[i].w,
          spans: [{ s: endingWords[i - 1].s, e: endingWords[i].e }],
          fix: null
        });
      }
    }

    /* (5) 같은 종결어 3회 이상 */
    var counts = {};
    endingWords.forEach(function (x) { counts[x.w] = (counts[x.w] || 0) + 1; });
    Object.keys(counts).forEach(function (w) {
      if (counts[w] >= 3 && w.length >= 2) {
        var spans = endingWords.filter(function (x) { return x.w === w; }).map(function (x) { return { s: x.s, e: x.e }; });
        pushFinding(out, {
          rid: 'MANYEND', tier: 'avoid', sev: 'mid',
          label: '같은 종결어 반복',
          provision: '서술형 항목 기재 방법(문장 리듬)',
          reason: '‘' + w + '’로 끝나는 문장이 ' + counts[w] + '개입니다. 문장마다 끝을 조금씩 달리하면 읽기 편합니다.',
          alt: '~함 / ~보임 / ~나타남 / ~기여함 을 섞기',
          quote: w,
          spans: spans,
          fix: null
        });
      }
    });

    /* (6) 문장이 그대로 두 번 */
    var seen = {};
    sents.forEach(function (sn) {
      var norm = sn.text.replace(/[\s.,!?·]/g, '');
      if (norm.length < 12) return;
      if (seen[norm]) {
        pushFinding(out, {
          rid: 'DUPSENT', tier: 'avoid', sev: 'mid',
          label: '같은 문장 반복',
          provision: '서술형 항목 기재 방법',
          reason: '앞에 나온 문장과 같은 내용이 다시 반복됩니다. 한쪽은 지우거나 다른 내용으로 바꾸세요.',
          alt: '중복 문장 삭제',
          quote: sn.text.slice(0, 24) + '…',
          spans: [{ s: sn.s, e: sn.e }],
          fix: null
        });
      } else {
        seen[norm] = true;
      }
    });
  }

  /* 상투어 반복 */
  function scanFillers(text, out) {
    R.FILLERS.forEach(function (f) {
      var idx = 0, spans = [];
      while (true) {
        var p = text.indexOf(f.w, idx);
        if (p < 0) break;
        spans.push({ s: p, e: p + f.w.length });
        idx = p + f.w.length;
        if (spans.length > 40) break;
      }
      if (spans.length < f.limit) return;
      pushFinding(out, {
        rid: 'FILLER', tier: 'avoid', sev: 'mid',
        label: '상투어 반복',
        provision: '서술형 항목 기재 방법(개별 특성 중심)',
        reason: '‘' + f.w + '’이(가) ' + spans.length + '번 나옵니다. 같은 말이 반복되면 그 학생만의 특징이 잘 드러나지 않습니다.',
        alt: f.alt,
        quote: f.w + ' ×' + spans.length,
        spans: spans,
        fix: null
      });
    });
  }

  /* 특수문자·문단 번호 */
  function scanSymbols(text, out) {
    R.SYMBOLS.forEach(function (sym) {
      var idx = 0, spans = [];
      while (true) {
        var p = text.indexOf(sym.t, idx);
        if (p < 0) break;
        /* 물결표는 숫자 사이 범위(1~3)일 때는 넘어감 */
        if (sym.t === '~') {
          var a = text.charAt(p - 1), b = text.charAt(p + 1);
          if (/[0-9]/.test(a) && /[0-9]/.test(b)) { idx = p + 1; continue; }
        }
        spans.push({ s: p, e: p + sym.t.length });
        idx = p + sym.t.length;
        if (spans.length > 30) break;
      }
      if (!spans.length) return;
      pushFinding(out, {
        rid: 'SYMBOL', tier: 'avoid', sev: 'mid',
        label: '지양 특수문자 ‘' + sym.t + '’',
        provision: '서술형 항목 기재 방법 · 금지 아님(입력 지양)',
        reason: sym.why + ' 기재요령이 금지하는 것은 아니지만, 나이스 입력 화면과 출력에서 어색하게 보입니다.',
        alt: '기호를 지우고 문장으로',
        quote: sym.t + ' ×' + spans.length,
        spans: spans,
        fix: sym.fix ? { s: spans[0].s, e: spans[0].e, text: '', label: '기호 지우기', bulk: true, symbol: sym.t } : null,
        bulkSymbol: sym.fix ? sym.t : null
      });
    });

    /* 문단 번호 1. ① 가. */
    var re = /(^|\n)[ \t]*(?:\d{1,2}[.)]|[①-⑳]|[가-힣][.)])(?=[ \t]|$)[ \t]*/g;
    var m, spans2 = [];
    while ((m = re.exec(text)) !== null) {
      var s = m.index + m[1].length;
      spans2.push({ s: s, e: m.index + m[0].length });
      if (spans2.length > 20) break;
    }
    if (spans2.length) {
      pushFinding(out, {
        rid: 'PARANO', tier: 'avoid', sev: 'low',
        label: '문단 번호·기호',
        provision: '서술형 항목 기재 방법 · 금지 아님(입력 지양)',
        reason: '‘1.’, ‘①’, ‘가.’ 같은 문단 번호는 입력을 지양합니다. 생기부는 한 편의 글로 이어 씁니다.',
        alt: '번호를 지우고 문장으로 연결',
        quote: '문단 번호 ' + spans2.length + '곳',
        spans: spans2,
        fix: { s: spans2[0].s, e: spans2[0].e, text: '', label: '번호 지우기', bulk: true, para: true }
      });
    }
  }

  /* 가운데점 과다 */
  function scanDots(text, out) {
    var sents = splitSentences(text);
    sents.forEach(function (sn) {
      var c = (sn.text.match(/·/g) || []).length;
      if (c >= 3) {
        pushFinding(out, {
          rid: 'DOTMANY', tier: 'avoid', sev: 'low',
          label: '가운데점 과다',
          provision: '서술형 항목 기재 방법 · 금지 아님',
          reason: '한 문장에 가운데점이 ' + c + '개입니다. 나열이 길면 문장으로 풀어 쓰는 편이 읽기 쉽습니다.',
          alt: '3개까지만 나열하고 나머지는 문장으로',
          quote: sn.text.slice(0, 24) + '…',
          spans: [{ s: sn.s, e: sn.e }],
          fix: null
        });
      }
    });
  }

  /* 화학식·단위 참고 */
  function scanUnits(text) {
    var found = [];
    R.UNITS.forEach(function (u) {
      if (text.indexOf(u.t) >= 0) found.push(u.t + '(' + u.n + ')');
    });
    return found;
  }

  /* 마침표 없는 문단 */
  function scanPunctuation(text, out) {
    var lines = text.split('\n');
    var offset = 0;
    lines.forEach(function (line) {
      var t = line.trim();
      var lineStart = offset;
      offset += line.length + 1;
      if (t.length < 6) return;
      if (/[.!?…"'”’)\]】]$/.test(t)) return;
      var s = lineStart + line.indexOf(t);
      pushFinding(out, {
        rid: 'NOPERIOD', tier: 'fix', sev: 'low',
        label: '마침표 누락',
        provision: '표기 · 문장부호',
        reason: '문단이 마침표 없이 끝났습니다.',
        alt: '끝에 마침표 추가',
        quote: t.slice(-14),
        spans: [{ s: s + t.length - 1, e: s + t.length }],
        fix: { s: s + t.length, e: s + t.length, text: '.', label: '마침표 넣기', bulk: false }
      });
    });
  }

  /* ---------- 메인 ---------- */
  function scan(text, opts) {
    opts = opts || {};
    var area = getArea(opts.areaId || 'subject');
    var prevBytes = Math.max(0, parseInt(opts.prevBytes, 10) || 0);
    var out = [];

    text = text || '';

    var forbidRules = R.FORBIDDEN;
    if (area.id === 'volunteer') {
      /* 봉사활동 실적의 ‘장소 또는 주관기관명’에는 구체적 기관명을 입력할 수 있으므로 제외 */
      forbidRules = R.FORBIDDEN.filter(function (r) { return r.id !== 'L2' && r.id !== 'L3'; });
    }
    scanRules(text, forbidRules, out, { tier: 'ban' });
    scanRules(text, R.STYLE, out, { tier: 'avoid' });
    var spelling = R.SPELLING.map(function (r) {
      return {
        id: r.id, tier: 'fix', label: r.label, reason: r.why,
        provision: '표기 · 맞춤법/띄어쓰기',
        re: r.re,
        fix: { text: r.to, label: r.label, bulk: r.safe !== false }
      };
    });
    scanRules(text, spelling, out, { tier: 'fix' });
    scanAbbreviations(text, out);
    scanSentences(text, out);
    scanFillers(text, out);
    scanSymbols(text, out);
    scanDots(text, out);
    scanPunctuation(text, out);

    /* 같은 위치·같은 규칙 중복 제거 */
    var seen = {};
    out = out.filter(function (f) {
      var key = f.rid + '|' + f.spans.map(function (x) { return x.s + '-' + x.e; }).join(',');
      if (seen[key]) return false;
      seen[key] = true;
      return true;
    });

    out.sort(function (a, b) {
      var ta = TIER_ORDER[a.tier], tb = TIER_ORDER[b.tier];
      if (ta !== tb) return ta - tb;
      return a.spans[0].s - b.spans[0].s;
    });

    var bytes = byteInfo(text);
    var counts = { ban: 0, avoid: 0, fix: 0, total: out.length };
    out.forEach(function (f) { counts[f.tier] += 1; });

    var totalOfficial = bytes.official + prevBytes;
    var overBytes = totalOfficial > area.bytes;
    var overChars = bytes.chars > area.chars;

    var status;
    if (counts.ban > 0 || overBytes || overChars) status = 'fail';
    else if (counts.avoid > 0) status = 'warn';
    else if (counts.fix > 0) status = 'ok';
    else status = 'pass';

    return {
      area: area,
      bytes: bytes,
      prevBytes: prevBytes,
      total: { official: totalOfficial, safe: bytes.safe + prevBytes },
      over: overBytes || overChars,
      overBytes: overBytes,
      overChars: overChars,
      remainBytes: area.bytes - totalOfficial,
      remainChars: area.chars - bytes.chars,
      percent: Math.min(100, Math.round((totalOfficial / area.bytes) * 100)),
      percentChars: Math.min(100, Math.round((bytes.chars / area.chars) * 100)),
      findings: out,
      counts: counts,
      status: status,
      notes: scanUnits(text)
    };
  }

  /* ---------- 교정 적용 ---------- */
  function applyEdits(text, edits) {
    var sorted = edits.slice().sort(function (a, b) { return b.s - a.s; });
    var last = Infinity, out = text;
    sorted.forEach(function (ed) {
      if (ed.e > last) return;         /* 겹치는 교정은 건너뜀 */
      last = ed.s;
      out = out.slice(0, ed.s) + ed.text + out.slice(ed.e);
    });
    /* 교정 뒤 앞뒤 공백 정리 */
    return out.replace(/^[ \t]+/gm, '').replace(/[ \t]+$/gm, '').replace(/[ \t]{2,}/g, ' ');
  }

  function bulkEdits(result) {
    var edits = [];
    result.findings.forEach(function (f) {
      if (!f.fix || f.fix.bulk === false) return;
      if (f.tier === 'ban') return;
      f.spans.forEach(function (sp) {
        edits.push({ s: sp.s, e: sp.e, text: f.fix.text });
      });
    });
    return edits;
  }

  function endingEdits(result) {
    var edits = [];
    result.findings.forEach(function (f) {
      if (!f.fix || !f.fix.ending) return;
      edits.push({ s: f.fix.s, e: f.fix.e, text: f.fix.text });
    });
    return edits;
  }

  /* ======================================================================
     4. 샘플 문장
     ====================================================================== */
  var SAMPLES = {
    subject: '본 학생은 생명과학Ⅰ 수업에서 DNA와 RNA의 구조를 탐구함. TOEIC 900점을 취득하여 영어 실력이 우수함 · 모둠 활동에서 열심히 참여했다. 저는 이 활동을 통해 과학적 사고력을 기를수있었음. 아버지가 의사인 학생으로서 인체 구조에 관심을 가지고 적극적으로 탐구함. ※ 1학기 때 실시한 교내 과학탐구대회에서 금상을 수상함. PCR 실험을 통해 유전자를 증폭하였으며, 몇일 동안 결과를 분석했다. 다양한 자료를 통해 다양한 사례를 조사함. 타의 모범이 되는 학생임. AI 활용 능력이 뛰어나며, 앞으로도 노력하겠음. 활동 내용을 정리하여 보고서를 제출하였다. 학생은 성실히 과제를 수행함.',
    behavior: '성실하고 책임감이 강한 학생임. 맡은 청소 구역을 매일 확인하고, 잊지 않고 마무리함. 친구들과의 관계에서도 먼저 양보하며 갈등을 풀어가는 모습을 보였다. 학급 행사 준비에서 다양한 의견을 모아 정리하는 역할을 하였다. 교내 독서토론대회에서 우수상을 받은 경험이 있음. 다소 감정 기복이 있을때도 있었으나 스스로 이겨내려고 노력하겠음. 앞으로도 타의 모범이 되는 학생으로 성장하기를 기대됨.',
    career: '진로희망은 생명공학 연구원임. 1학년 때부터 유전자 관련 도서를 꾸준히 읽었으며, 교내 독서토론에서 발표를 하였다. ○○대학교 생명공학과 진학을 목표로 관련 탐구를 이어감. 진로 활동으로 지역 병원에서 봉사활동을 하였고, 이 과정에서 환자와 보호자를 대하는 태도를 배웠다. 생명윤리 문제에 대해 조사하여 정리하였으며, CRISPR 기술의 장단점을 비교하는 보고서를 작성했다. 앞으로도 관심 분야를 넓혀가겠음.'
  };

  /* ======================================================================
     5. 화면 (UI)
     ====================================================================== */
  var API = {
    scan: scan, splitSentences: splitSentences, byteInfo: byteInfo,
    getArea: getArea, applyEdits: applyEdits, bulkEdits: bulkEdits,
    endingEdits: endingEdits, convertEnding: convertEnding,
    AREAS: R.AREAS, TIERS: R.TIERS, SAMPLES: SAMPLES, RULES: R
  };

  if (typeof module === 'object' && module.exports) { module.exports = API; }
  root.NEIS = API;

  if (typeof document === 'undefined') { return; }

  /* ---------------------------------------------------------------- UI */
  function $(id) { return document.getElementById(id); }

  function escHtml(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function fmt(n) { return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ','); }

  var state = {
    areaId: 'subject',
    prevBytes: 0,
    text: '',
    result: null,
    filter: 'all',
    history: [],
    lastDelta: null
  };

  var el = {};

  function init() {
    el.editor = $('editor');
    el.preview = $('preview');
    el.report = $('report');
    el.filters = $('filters');
    el.areaChips = $('areaChips');
    el.areaHint = $('areaHint');
    el.prevBytes = $('prevBytes');
    el.counter = $('counter');
    el.grade = $('grade');
    el.gradeDesc = $('gradeDesc');
    el.tierCounts = $('tierCounts');
    el.meterFill = $('meterFill');
    el.meterSafe = $('meterSafe');
    el.meterLine = $('meterLine');
    el.meterSub = $('meterSub');
    el.delta = $('deltaChip');
    el.toast = $('toast');
    el.live = $('live');
    el.undo = $('undoBtn');
    if (!el.editor) return;

    buildAreaChips();
    bindEvents();
    render();
  }

  function buildAreaChips() {
    var html = '';
    R.AREAS.forEach(function (a) {
      html += '<label class="achip' + (a.id === state.areaId ? ' is-on' : '') + '">' +
        '<input type="radio" name="area" value="' + a.id + '"' + (a.id === state.areaId ? ' checked' : '') + '>' +
        '<span>' + escHtml(a.short) + '</span></label>';
    });
    el.areaChips.innerHTML = html;
    el.areaChips.addEventListener('change', function (e) {
      if (e.target && e.target.name === 'area') {
        state.areaId = e.target.value;
        Array.prototype.forEach.call(el.areaChips.querySelectorAll('.achip'), function (c) {
          c.classList.toggle('is-on', c.querySelector('input').checked);
        });
        render();
      }
    });
  }

  var timer = null;
  function scheduleRender() {
    clearTimeout(timer);
    timer = setTimeout(render, 160);
  }

  function bindEvents() {
    el.editor.addEventListener('input', function () { state.text = el.editor.value; scheduleRender(); });
    el.prevBytes.addEventListener('input', function () {
      state.prevBytes = parseInt(el.prevBytes.value, 10) || 0;
      render();
    });

    document.querySelectorAll('[data-sample]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var key = btn.getAttribute('data-sample');
        setText(SAMPLES[key] || '', true);
        if (key === 'behavior') { selectArea('behavior'); }
        if (key === 'career') { selectArea('career'); }
        if (key === 'subject') { selectArea('subject'); }
        toast('예시 문장을 넣었습니다. 오른쪽(아래) 검수 결과를 확인해 보세요.');
      });
    });

    $('bulkFix').addEventListener('click', function () {
      if (!state.result) return;
      var edits = bulkEdits(state.result);
      if (!edits.length) { toast('일괄로 고칠 표기 오류가 없습니다.'); return; }
      var before = byteInfo(state.text).official;
      var next = applyEdits(state.text, edits);
      var after = byteInfo(next).official;
      setText(next, true);
      toast(edits.length + '곳을 고쳤습니다 · ' + fmt(before) + 'B → ' + fmt(after) + 'B (' + (after - before >= 0 ? '+' : '') + fmt(after - before) + 'B)');
    });

    $('endingFix').addEventListener('click', function () {
      if (!state.result) return;
      var edits = endingEdits(state.result);
      if (!edits.length) { toast('바꿀 서술형 어미가 없습니다.'); return; }
      var before = byteInfo(state.text).official;
      var next = applyEdits(state.text, edits);
      var after = byteInfo(next).official;
      setText(next, true);
      toast(edits.length + '문장의 어미를 명사형으로 바꿨습니다 · ' + (after - before >= 0 ? '+' : '') + fmt(after - before) + 'B');
    });

    $('undoBtn').addEventListener('click', function () {
      if (!state.history.length) { toast('되돌릴 작업이 없습니다.'); return; }
      var prev = state.history.pop();
      state.text = prev;
      el.editor.value = prev;
      state.lastDelta = null;
      render();
      updateUndo();
      toast('되돌렸습니다.');
    });

    $('copyBtn').addEventListener('click', function () {
      var t = state.text;
      if (!t.trim()) { toast('복사할 내용이 없습니다.'); return; }
      copyText(t, '교정본을 복사했습니다. 나이스에 붙여 넣으세요.');
    });

    $('resetBtn').addEventListener('click', function () {
      if (!state.text.trim()) { return; }
      state.history.push(state.text);
      setText('', true);
      toast('비웠습니다. [되돌리기]로 되살릴 수 있습니다.');
    });

    el.preview.addEventListener('click', function (e) {
      var mark = e.target.closest ? e.target.closest('mark[data-fid]') : null;
      if (!mark) return;
      var card = document.getElementById('card-' + mark.getAttribute('data-fid'));
      if (card) {
        card.scrollIntoView({ block: 'center', behavior: 'smooth' });
        card.classList.add('is-focus');
        setTimeout(function () { card.classList.remove('is-focus'); }, 1400);
      }
    });

    el.report.addEventListener('click', function (e) {
      var btn = e.target.closest ? e.target.closest('button[data-act]') : null;
      if (!btn) return;
      var act = btn.getAttribute('data-act');
      var fid = btn.getAttribute('data-fid');
      var f = null;
      state.result.findings.forEach(function (x) { if (x.id === fid) f = x; });
      if (!f) return;
      if (act === 'apply') {
        if (!f.fix) return;
        var before = byteInfo(state.text).official;
        var edits = [];
        if (f.rid === 'SYMBOL' || f.rid === 'PARANO') {
          f.spans.forEach(function (sp) { edits.push({ s: sp.s, e: sp.e, text: '' }); });
        } else {
          edits.push({ s: f.fix.s, e: f.fix.e, text: f.fix.text });
        }
        var next = applyEdits(state.text, edits);
        var after = byteInfo(next).official;
        setText(next, true);
        toast('고쳤습니다 · ' + fmt(before) + 'B → ' + fmt(after) + 'B (' + (after - before >= 0 ? '+' : '') + fmt(after - before) + 'B)');
      }
      if (act === 'locate') {
        var mark = el.preview.querySelector('mark[data-fid="' + fid + '"]');
        if (mark) {
          mark.scrollIntoView({ block: 'center', behavior: 'smooth' });
          mark.classList.add('is-flash');
          setTimeout(function () { mark.classList.remove('is-flash'); }, 1200);
        }
      }
    });

    el.filters.addEventListener('click', function (e) {
      var chip = e.target.closest ? e.target.closest('button[data-filter]') : null;
      if (!chip) return;
      state.filter = chip.getAttribute('data-filter');
      renderFilters();
      renderReport();
    });
  }

  function selectArea(id) {
    state.areaId = id;
    Array.prototype.forEach.call(el.areaChips.querySelectorAll('input'), function (inp) {
      inp.checked = (inp.value === id);
      inp.parentNode.classList.toggle('is-on', inp.checked);
    });
    render();
  }

  function setText(t, keepHistory) {
    if (keepHistory && el.editor.value !== t) {
      state.history.push(el.editor.value);
      if (state.history.length > 30) state.history.shift();
    }
    state.text = t;
    el.editor.value = t;
    render();
  }

  function updateUndo() {
    el.undo.disabled = state.history.length === 0;
    el.undo.classList.toggle('is-off', state.history.length === 0);
  }

  function copyText(t, msg) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(t).then(function () { toast(msg); }, function () { fallbackCopy(t, msg); });
    } else {
      fallbackCopy(t, msg);
    }
  }

  function fallbackCopy(t, msg) {
    var ta = document.createElement('textarea');
    ta.value = t;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand('copy'); toast(msg); } catch (e) { toast('복사에 실패했습니다. 직접 선택해 복사해 주세요.'); }
    document.body.removeChild(ta);
  }

  var toastTimer = null;
  function toast(msg) {
    el.toast.textContent = msg;
    el.toast.classList.add('is-on');
    el.live.textContent = msg;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.toast.classList.remove('is-on'); }, 3200);
  }

  /* ---------- 렌더 ---------- */
  function render() {
    state.text = el.editor.value;
    var res = scan(state.text, { areaId: state.areaId, prevBytes: state.prevBytes });
    state.result = res;
    renderSummary(res);
    renderCounter(res);
    renderFilters();
    renderPreview(res);
    renderReport();
    updateUndo();
  }

  function renderSummary(res) {
    var labels = {
      fail: { t: '수정 필수', d: '이대로는 입력할 수 없습니다. 🔴 기재 금지 항목을 먼저 지우세요.' },
      warn: { t: '보완 권장', d: '금지 항목은 없습니다. 🟡 지양·문체 항목을 다듬으면 좋습니다.' },
      ok:   { t: '양호', d: '내용은 괜찮습니다. 🔵 표기만 고치면 됩니다.' },
      pass: { t: '통과', d: '기재 금지·지양·표기 모두 걸리는 것이 없습니다.' }
    };
    var L = labels[res.status];
    el.grade.textContent = L.t;
    el.grade.className = 'grade grade-' + res.status;
    el.gradeDesc.textContent = L.d;

    el.tierCounts.innerHTML =
      '<span class="tc tc-ban' + (res.counts.ban ? ' is-hot' : '') + '">🔴 기재 금지 <b>' + res.counts.ban + '</b></span>' +
      '<span class="tc tc-avoid' + (res.counts.avoid ? ' is-hot' : '') + '">🟡 지양·문체 <b>' + res.counts.avoid + '</b></span>' +
      '<span class="tc tc-fix' + (res.counts.fix ? ' is-hot' : '') + '">🔵 맞춤법·표기 <b>' + res.counts.fix + '</b></span>';

    var pct = res.percent;
    el.meterFill.style.width = Math.min(100, pct) + '%';
    el.meterFill.className = 'meter-fill' + (res.over ? ' is-over' : (pct >= 90 ? ' is-near' : ''));
    el.meterSafe.style.left = Math.min(100, Math.round((res.total.safe / res.area.bytes) * 100)) + '%';

    var line = '<strong>' + fmt(res.total.official) + 'B</strong> / ' + fmt(res.area.bytes) + 'B · ' +
      res.percent + '% · ' + fmt(res.bytes.chars) + '자 / ' + fmt(res.area.chars) + '자';
    if (res.prevBytes > 0) {
      line += ' <span class="mt-prev">(기입력 ' + fmt(res.prevBytes) + 'B + 현재 ' + fmt(res.bytes.official) + 'B)</span>';
    }
    el.meterLine.innerHTML = line;

    var sub = '보수 기준 ' + fmt(res.total.safe) + 'B';
    if (res.overBytes) {
      sub += ' · <b class="is-over">한도 초과 ' + fmt(res.total.official - res.area.bytes) + 'B</b>';
    } else {
      sub += ' · 남은 ' + fmt(res.remainBytes) + 'B';
    }
    if (res.overChars) {
      sub += ' · <b class="is-over">' + (res.bytes.chars - res.area.chars) + '자 초과</b>';
    }
    el.meterSub.innerHTML = sub;

    el.areaHint.innerHTML = '<b>' + escHtml(res.area.name) + '</b> · ' + escHtml(res.area.hint);

    if (state.lastDelta !== null) {
      el.delta.textContent = (state.lastDelta >= 0 ? '+' : '') + fmt(state.lastDelta) + 'B';
      el.delta.className = 'delta is-on' + (state.lastDelta > 0 ? ' is-up' : '');
    } else {
      el.delta.className = 'delta';
    }
  }

  function renderCounter(res) {
    var remains = res.remainBytes;
    el.counter.innerHTML =
      '<span class="cnum">' + fmt(res.total.official) + '<small>B</small></span>' +
      '<span class="cunit">/ ' + fmt(res.area.bytes) + 'B</span>' +
      '<span class="csep">·</span>' +
      '<span>' + fmt(res.bytes.chars) + ' / ' + fmt(res.area.chars) + '자</span>' +
      '<span class="csep">·</span>' +
      '<span class="' + (remains < 0 ? 'is-over' : (remains < 60 ? 'is-near' : '')) + '">' +
      (remains < 0 ? fmt(-remains) + 'B 초과' : '남은 ' + fmt(remains) + 'B') + '</span>' +
      '<span class="csep">·</span><span class="safe">보수 ' + fmt(res.total.safe) + 'B</span>';
  }

  function renderFilters() {
    var c = state.result ? state.result.counts : { ban: 0, avoid: 0, fix: 0, total: 0 };
    var items = [
      { k: 'all', t: '전체', n: c.total },
      { k: 'ban', t: '🔴 금지', n: c.ban },
      { k: 'avoid', t: '🟡 지양·문체', n: c.avoid },
      { k: 'fix', t: '🔵 표기', n: c.fix }
    ];
    el.filters.innerHTML = items.map(function (it) {
      return '<button type="button" class="fchip' + (state.filter === it.k ? ' is-on' : '') +
        (it.n === 0 ? ' is-zero' : '') + '" data-filter="' + it.k + '">' +
        it.t + ' <b>' + it.n + '</b></button>';
    }).join('');
  }

  function renderPreview(res) {
    var text = state.text;
    if (!text.trim()) {
      el.preview.innerHTML = '<p class="pv-empty">검사할 문장을 위에 붙여 넣으면 여기에 표시됩니다.</p>';
      return;
    }
    var n = text.length;
    var lvlAt = new Uint8Array(n);
    var idAt = new Array(n);

    ['fix', 'avoid', 'ban'].forEach(function (tier) {
      var lvl = TIER_LEVEL[tier];
      res.findings.forEach(function (f) {
        if (f.tier !== tier) return;
        f.spans.forEach(function (sp) {
          var a = Math.max(0, sp.s), b = Math.min(n, sp.e);
          for (var i = a; i < b; i += 1) {
            if (lvlAt[i] <= lvl) { lvlAt[i] = lvl; idAt[i] = f.id; }
          }
        });
      });
    });

    function tierOf(l) { return l === 3 ? 'ban' : (l === 2 ? 'avoid' : 'fix'); }

    var html = '', i = 0;
    while (i < n) {
      var lv = lvlAt[i], j = i + 1;
      while (j < n && lvlAt[j] === lv && (lv === 0 || idAt[j] === idAt[i])) j += 1;
      var chunk = escHtml(text.slice(i, j)).replace(/\n/g, '<br>');
      if (lv === 0) html += chunk;
      else html += '<mark class="hl hl-' + tierOf(lv) + '" data-fid="' + idAt[i] + '">' + chunk + '</mark>';
      i = j;
    }
    el.preview.innerHTML = html;
  }

  function renderReport() {
    var res = state.result;
    if (!res) { el.report.innerHTML = ''; return; }
    var list = res.findings.filter(function (f) { return state.filter === 'all' || f.tier === state.filter; });

    var notes = '';
    if (res.notes.length) {
      notes = '<p class="rnote">참고 · 화학식·단위 <b>' + escHtml(res.notes.slice(0, 6).join(', ')) + '</b>' +
        (res.notes.length > 6 ? ' 외 ' + (res.notes.length - 6) + '개' : '') +
        ' — 약자 병기 대상은 아니지만, 처음 나올 때 풀어 쓰면 읽기 쉽습니다.</p>';
    }

    if (!list.length) {
      var msg = state.filter === 'all'
        ? (state.text.trim() ? '걸리는 항목이 없습니다. 이대로 붙여 넣어도 좋습니다.' : '문장을 붙여 넣으면 여기에 검수 결과가 나옵니다.')
        : '이 등급에 해당하는 항목이 없습니다.';
      el.report.innerHTML = '<div class="rempty">' + escHtml(msg) + '</div>' + notes;
      return;
    }

    var max = 120;
    var shown = list.slice(0, max);
    var html = shown.map(function (f) {
      var cs = Math.max(0, f.spans[0].s - 20), ce = Math.min(state.text.length, f.spans[0].e + 20);
      while (cs > 0 && !/\s/.test(state.text.charAt(cs))) cs -= 1;
      while (ce < state.text.length && !/\s/.test(state.text.charAt(ce))) ce += 1;
      var ctx = state.text.slice(cs, ce).trim();
      var mark = f.quote && f.quote.length <= 30 ? f.quote : '';
      var actions = '';
      if (f.fix) {
        actions += '<button type="button" class="mini primary" data-act="apply" data-fid="' + f.id + '">' +
          escHtml(f.fix.label || '적용') + '</button>';
      }
      actions += '<button type="button" class="mini ghost" data-act="locate" data-fid="' + f.id + '">위치 보기</button>';

      return '<article class="rcard tier-' + f.tier + '" id="card-' + f.id + '" data-fid="' + f.id + '">' +
        '<header class="rhead">' +
          '<span class="rtier">' + R.TIERS[f.tier].mark + '</span>' +
          '<span class="rlabel">' + escHtml(f.label) + '</span>' +
          (f.spans.length > 1 ? '<span class="rcount">' + f.spans.length + '곳</span>' : '') +
        '</header>' +
        (f.provision ? '<p class="rprov">' + escHtml(f.provision) + '</p>' : '') +
        '<p class="rquote">' + (mark ? '‘' + escHtml(ctx) + '’' : escHtml(ctx)) + '</p>' +
        '<p class="rreason">' + escHtml(f.reason) + '</p>' +
        (f.alt ? '<p class="ralt"><span>대안</span>' + escHtml(f.alt) + '</p>' : '') +
        '<div class="ractions">' + actions + '</div>' +
      '</article>';
    }).join('');

    if (list.length > max) {
      html += '<p class="rmore">나머지 ' + (list.length - max) + '건은 표기에서 반복되는 항목입니다. [표기 일괄 교정]으로 한 번에 정리하세요.</p>';
    }
    el.report.innerHTML = notes + html;
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
}(typeof globalThis !== 'undefined' ? globalThis : this));
