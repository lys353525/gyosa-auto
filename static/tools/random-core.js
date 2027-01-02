/* 교사 자동화 연구소 — 발표·모둠 랜덤 뽑기 : 핵심 로직
   화면(DOM)과 분리되어 있어 Node/QuickJS 로 단위 테스트할 수 있습니다.

   다루는 것
     · 명단 파싱(줄바꿈·쉼표)과 익명 번호(1번~N번) 생성
     · 제외(결석자) 반영 → 대상(pool) 계산
     · 중복 없이 뽑기(1~5명), 전체 순서 섞기
     · 모둠 수·모둠당 인원 기준 균등 배분 + 남녀/역할 균형 분배
     · 모둠 간 구성원 자리 바꾸기·옮기기, 텍스트 내보내기
   명단은 이 파일 안에서만 다루며 어디로도 전송하지 않습니다. */
(function (root) {
  'use strict';

  var MAX_NUMBER = 200;
  var DEFAULT_NUMBER = 30;
  var GROUP_MIN_COUNT = 2;
  var GROUP_MAX_COUNT = 10;
  var GROUP_MIN_SIZE = 2;
  var GROUP_MAX_SIZE = 20;

  var GENDER_WORDS = {
    '남': 'M', '남자': 'M', '남학생': 'M', 'm': 'M', 'male': 'M', 'boy': 'M',
    '여': 'F', '여자': 'F', '여학생': 'F', 'f': 'F', 'female': 'F', 'girl': 'F'
  };

  /* ======================================================================
     작은 도우미
     ====================================================================== */
  function clampInt(value, min, max, fallback) {
    var n = parseInt(value, 10);
    if (isNaN(n)) return fallback;
    if (n < min) return min;
    if (n > max) return max;
    return n;
  }

  function normGender(token) {
    var t = String(token == null ? '' : token).trim().toLowerCase().replace(/[\s.()]/g, '');
    return GENDER_WORDS[t] || null;
  }

  function toKeySet(excluded) {
    var set = {};
    if (Array.isArray(excluded)) {
      excluded.forEach(function (k) { set[k] = true; });
    } else if (excluded && typeof excluded === 'object') {
      for (var k in excluded) {
        if (Object.prototype.hasOwnProperty.call(excluded, k) && excluded[k]) set[k] = true;
      }
    }
    return set;
  }

  function isHeaderLine(s) {
    if (/^(이름|성명|번호|no\.?|연번)$/i.test(s)) return true;
    var toks = s.split(/\s+/);
    if (toks.length >= 2 && toks.length <= 5 &&
        /(이름|성명)/.test(s) && /(번호|성별|반|역할|모둠)/.test(s)) return true;
    return false;
  }

  /* "김민준 남" · "김민준:남" · "박도윤(기록)" · "박도윤:발표" → 이름과 태그 분리 */
  function splitEntry(s) {
    var m = s.match(/^(.+?)\s*[:|]\s*([^:|]+)$/);
    if (m && m[1].trim() && m[2].trim()) return { name: m[1].trim(), tag: m[2].trim() };
    m = s.match(/^(.+?)\s*\(([^()]+)\)\s*$/);
    if (m && m[1].trim() && m[2].trim()) return { name: m[1].trim(), tag: m[2].trim() };
    var toks = s.split(/\s+/);
    if (toks.length >= 2 && normGender(toks[toks.length - 1])) {
      return { name: toks.slice(0, -1).join(' ').trim(), tag: toks[toks.length - 1] };
    }
    return { name: s, tag: '' };
  }

  /* ======================================================================
     명단 파싱
       줄바꿈·쉼표·세미콜론으로 나눈 한 항목이 한 사람.
       이름 뒤에 남/여(공백·콜론·괄호)를 붙이면 성별, 그 밖의 단어는 역할 태그.
     ====================================================================== */
  function parseNames(text) {
    var raw = String(text == null ? '' : text).replace(/\r\n?/g, '\n');
    var chunks = raw.split(/[\n,;]+/);
    var out = [];
    var seen = {};

    for (var ci = 0; ci < chunks.length; ci++) {
      var s = chunks[ci].trim();
      if (!s) continue;
      if (isHeaderLine(s)) continue;

      var part = splitEntry(s);
      var base = part.name.replace(/\s+/g, ' ').trim();
      if (!base) continue;

      var gender = null;
      var role = '';
      if (part.tag) {
        var g = normGender(part.tag);
        if (g) gender = g;
        else role = part.tag.trim();
      }

      // "김민준 남:발표" 처럼 역할 태그 앞에 성별이 남아 있으면 성별로 떼어 낸다
      var toks = base.split(/\s+/);
      if (gender === null && toks.length >= 2) {
        var g2 = normGender(toks[toks.length - 1]);
        if (g2) {
          gender = g2;
          base = toks.slice(0, -1).join(' ').trim();
        }
      }
      if (!base) continue;

      var n = seen[base] || 0;
      seen[base] = n + 1;
      var key = n === 0 ? base : base + '#' + (n + 1);

      out.push({ key: key, name: base, gender: gender, role: role });
    }
    return out;
  }

  /* ======================================================================
     익명 번호 생성 (1번 ~ N번)
     ====================================================================== */
  function rangeItems(n) {
    var count = clampInt(n, 1, MAX_NUMBER, DEFAULT_NUMBER);
    var out = [];
    for (var i = 1; i <= count; i++) {
      out.push({ key: 'n' + i, name: i + '번', gender: null, role: '', number: i });
    }
    return out;
  }

  function rangeText(n) {
    return rangeItems(n).map(function (it) { return it.name; }).join('\n');
  }

  /* ======================================================================
     제외 반영
     ====================================================================== */
  function activeItems(items, excluded) {
    var set = toKeySet(excluded);
    return (items || []).filter(function (it) { return !set[it.key]; });
  }

  function summarize(items) {
    var s = { total: 0, male: 0, female: 0, untagged: 0, roles: {}, roleKinds: 0 };
    (items || []).forEach(function (it) {
      s.total++;
      if (it.gender === 'M') s.male++;
      else if (it.gender === 'F') s.female++;
      else s.untagged++;
      if (it.role) {
        if (!s.roles[it.role]) { s.roles[it.role] = 0; s.roleKinds++; }
        s.roles[it.role]++;
      }
    });
    return s;
  }

  /* ======================================================================
     섞기 · 뽑기
     ====================================================================== */
  function shuffle(list, rng) {
    var r = typeof rng === 'function' ? rng : Math.random;
    var a = (list || []).slice();
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(r() * (i + 1));
      if (j > i) j = i;
      var t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }

  /* pool 에서 count 명을 중복 없이 무작위로 뽑는다. pool 이 모자라면 pool 전체. */
  function pickFrom(pool, count, rng) {
    var list = pool || [];
    if (!list.length) return [];
    var k = clampInt(count, 1, list.length, 1);
    if (k > list.length) k = list.length;
    return shuffle(list, rng).slice(0, k);
  }

  /* ======================================================================
     모둠 편성
     ====================================================================== */
  function planGroupCount(n, mode, value) {
    n = Math.max(0, parseInt(n, 10) || 0);
    if (!n) return 0;
    var g;
    if (mode === 'size') {
      var size = clampInt(value, GROUP_MIN_SIZE, GROUP_MAX_SIZE, 5);
      g = Math.ceil(n / size);
    } else {
      g = clampInt(value, GROUP_MIN_COUNT, GROUP_MAX_COUNT, 6);
    }
    if (g > n) g = n;
    if (g < 1) g = 1;
    return g;
  }

  function groupSizes(n, g) {
    var out = [];
    if (!g) return out;
    var base = Math.floor(n / g);
    var extra = n % g;
    for (var i = 0; i < g; i++) out.push(base + (i < extra ? 1 : 0));
    return out;
  }

  /* items 를 opts 기준으로 모둠에 나눈다.
       opts: { mode: 'count'|'size', value, balance: 'random'|'gender'|'role', rng }
     반환: { groups: [[item...]], count, sizes: [n...], balance }  (balance 는 실제 적용 방식) */
  function makeGroups(items, opts) {
    opts = opts || {};
    var list = items || [];
    var n = list.length;
    var rng = typeof opts.rng === 'function' ? opts.rng : Math.random;
    var g = planGroupCount(n, opts.mode, opts.value);
    if (!n || !g) return { groups: [], count: 0, sizes: [], balance: 'random' };

    var groups = [];
    for (var gi = 0; gi < g; gi++) groups.push([]);

    var want = opts.balance || 'random';
    var tagOf = null;
    var tagged = false;
    if (want === 'gender') {
      tagged = list.some(function (it) { return it.gender === 'M' || it.gender === 'F'; });
      tagOf = function (it) { return it.gender || ''; };
    } else if (want === 'role') {
      tagged = list.some(function (it) { return !!it.role; });
      tagOf = function (it) { return it.role || ''; };
    }

    if (!tagged) {
      var sh = shuffle(list, rng);
      for (var i = 0; i < n; i++) groups[i % g].push(sh[i]);
      return { groups: groups, count: g, sizes: groups.map(function (gr) { return gr.length; }), balance: 'random' };
    }

    /* 태그별로 묶어 큰 덩어리부터, '태그 수가 가장 적고 자리가 남은 모둠'에 차례로 넣는다.
       → 모둠 크기는 최대 ceil(n/g) 를 넘지 않고, 태그가 골고루 퍼진다. */
    var cats = {};
    var catNames = [];
    list.forEach(function (it) {
      var c = tagOf(it);
      if (!cats[c]) { cats[c] = []; catNames.push(c); }
      cats[c].push(it);
    });
    catNames.sort(function (a, b) {
      if (a === '' && b !== '') return 1;
      if (b === '' && a !== '') return -1;
      return cats[b].length - cats[a].length;
    });

    var maxSize = Math.ceil(n / g);
    catNames.forEach(function (c) {
      var members = shuffle(cats[c], rng);
      var counts = [];
      for (var q = 0; q < g; q++) {
        var cnt = 0;
        for (var mi = 0; mi < groups[q].length; mi++) {
          if (tagOf(groups[q][mi]) === c) cnt++;
        }
        counts.push(cnt);
      }
      members.forEach(function (it) {
        var start = Math.floor(rng() * g);
        var best = -1;
        for (var step = 0; step < g; step++) {
          var idx = (start + step) % g;
          if (groups[idx].length >= maxSize) continue;
          if (best === -1 ||
              counts[idx] < counts[best] ||
              (counts[idx] === counts[best] && groups[idx].length < groups[best].length)) {
            best = idx;
          }
        }
        if (best === -1) {
          best = 0;
          for (var f = 1; f < g; f++) {
            if (groups[f].length < groups[best].length) best = f;
          }
        }
        groups[best].push(it);
        counts[best]++;
      });
    });

    return { groups: groups, count: g, sizes: groups.map(function (gr) { return gr.length; }), balance: want };
  }

  /* ======================================================================
     모둠 간 자리 바꾸기 · 옮기기 (원본은 건드리지 않고 새 배열 반환)
     위치 표기: { g: 모둠 index, m: 모둠 안 index }
     ====================================================================== */
  function cloneGroups(groups) {
    return (groups || []).map(function (gr) { return gr.slice(); });
  }

  function swapMembers(groups, a, b) {
    var out = cloneGroups(groups);
    if (!a || !b) return out;
    if (!out[a.g] || !out[b.g]) return out;
    if (a.g === b.g && a.m === b.m) return out;
    var x = out[a.g][a.m];
    var y = out[b.g][b.m];
    if (x === undefined || y === undefined) return out;
    out[a.g][a.m] = y;
    out[b.g][b.m] = x;
    return out;
  }

  function moveMember(groups, from, toGroup) {
    var out = cloneGroups(groups);
    if (!from || !out[from.g] || out[toGroup] === undefined) return out;
    if (from.g === toGroup) return out;
    var it = out[from.g][from.m];
    if (it === undefined) return out;
    out[from.g].splice(from.m, 1);
    out[toGroup].push(it);
    return out;
  }

  /* ======================================================================
     텍스트 내보내기
     ====================================================================== */
  function namesOf(items) {
    return (items || []).map(function (it) { return it.name; }).join(', ');
  }

  function orderToText(items) {
    return (items || []).map(function (it, i) { return (i + 1) + '. ' + it.name; }).join('\n');
  }

  function groupsToText(groups) {
    return (groups || []).map(function (gr, i) {
      return (i + 1) + '모둠: ' + gr.map(function (it) { return it.name; }).join(', ');
    }).join('\n');
  }

  var RandomCore = {
    MAX_NUMBER: MAX_NUMBER,
    DEFAULT_NUMBER: DEFAULT_NUMBER,
    GROUP_MIN_COUNT: GROUP_MIN_COUNT,
    GROUP_MAX_COUNT: GROUP_MAX_COUNT,
    GROUP_MIN_SIZE: GROUP_MIN_SIZE,
    GROUP_MAX_SIZE: GROUP_MAX_SIZE,
    clampInt: clampInt,
    normGender: normGender,
    parseNames: parseNames,
    rangeItems: rangeItems,
    rangeText: rangeText,
    activeItems: activeItems,
    summarize: summarize,
    shuffle: shuffle,
    pickFrom: pickFrom,
    planGroupCount: planGroupCount,
    groupSizes: groupSizes,
    makeGroups: makeGroups,
    swapMembers: swapMembers,
    moveMember: moveMember,
    namesOf: namesOf,
    orderToText: orderToText,
    groupsToText: groupsToText
  };

  if (typeof module === 'object' && module.exports) module.exports = RandomCore;
  root.RandomCore = RandomCore;
}(typeof globalThis !== 'undefined' ? globalThis : this));
