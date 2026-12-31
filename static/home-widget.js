/* 교사 자동화 연구소 — 홈 즉석 체험 위젯
   탭 A: 생기부 한 줄 바로 검사  (NEIS.scan — /static/tools/neis-checker.js)
   탭 B: 경조사 휴가 날짜 바로 계산 (LeaveCore.calcLeave — /static/tools/leave-core.js)
   입력한 문장·날짜는 서버로 보내지 않고 브라우저 안에서만 계산합니다. */
(function () {
  'use strict';

  function $(id) { return document.getElementById(id); }

  function pad2(n) { return (n < 10 ? '0' : '') + n; }

  function utf8Bytes(text) {
    if (typeof TextEncoder !== 'undefined') {
      return new TextEncoder().encode(text).length;
    }
    var b = 0;
    for (var i = 0; i < text.length; i += 1) {
      var cp = text.codePointAt(i);
      if (cp > 0xffff) i += 1;
      b += cp < 0x80 ? 1 : cp < 0x800 ? 2 : cp < 0x10000 ? 3 : 4;
    }
    return b;
  }

  /* NEIS 모듈을 못 불러왔을 때를 위한 나이스 바이트 폴백 (한글 3B, 영문·숫자·공백 1B) */
  function officialBytes(text) {
    var total = 0;
    for (var i = 0; i < text.length; i += 1) {
      var cp = text.codePointAt(i);
      var ch = text.charAt(i);
      if (cp > 0xffff) i += 1;
      if (ch === '\n') { total += 1; continue; }
      if (ch === '\r') { continue; }
      if (cp < 0x80) total += 1;
      else if (cp >= 0xac00 && cp <= 0xd7a3) total += 3;
      else if (cp < 0x800) total += 2;
      else if (cp < 0x10000) total += 3;
      else total += 4;
    }
    return total;
  }

  function setCount(id, n) {
    var el = $(id);
    if (!el) return;
    var b = el.querySelector('b');
    if (b) b.textContent = String(n);
    el.classList.toggle('is-zero', !n);
  }

  function updateNeis() {
    var ta = $('hwNeisText');
    if (!ta) return;
    var text = ta.value || '';
    var official = null;
    var counts = null;
    if (typeof window.NEIS !== 'undefined' && typeof window.NEIS.scan === 'function') {
      try {
        var res = window.NEIS.scan(text, { areaId: 'subject' });
        official = res.bytes.official;
        counts = res.counts;
      } catch (e) { counts = null; }
    }
    if (official === null) official = officialBytes(text);

    var bytesEl = $('hwNeisBytes');
    if (bytesEl) bytesEl.textContent = official + 'B';
    var subEl = $('hwNeisSub');
    if (subEl) {
      var chars = text.replace(/\s/g, '').length;
      subEl.textContent = 'UTF-8 ' + utf8Bytes(text) + 'B · 공백 제외 ' + chars + '자';
    }
    if (counts) {
      setCount('hwNeisBan', counts.ban);
      setCount('hwNeisAvoid', counts.avoid);
      setCount('hwNeisFix', counts.fix);
    }
  }

  function todayISO() {
    var now = new Date();
    return now.getFullYear() + '-' + pad2(now.getMonth() + 1) + '-' + pad2(now.getDate());
  }

  function updateLeave() {
    var sel = $('hwLeaveType');
    var inp = $('hwLeaveDate');
    var range = $('hwLeaveRange');
    var sub = $('hwLeaveSub');
    var warn = $('hwLeaveWarn');
    if (!sel || !inp || !range || !sub) return;
    if (typeof window.LeaveCore === 'undefined') return;

    var res = window.LeaveCore.calcLeave({
      scope: 'teacher', typeId: sel.value, date: inp.value, deathStart: 'same', remoteDays: 0
    });
    if (!res || !res.ok) {
      range.textContent = (res && res.error) ? res.error : '날짜를 선택해 주세요';
      sub.textContent = '';
      if (warn) warn.hidden = true;
      return;
    }
    range.textContent = window.LeaveCore.formatKoRange(res.startDate, res.endDate);
    var text = '휴가 ' + res.grossDays + '일';
    if (res.excludedTotal > 0) text += ' · 주말·공휴일 ' + res.excludedTotal + '일 빼고 계산';
    sub.textContent = text;
    if (warn) {
      if (res.warnings && res.warnings.length) {
        warn.textContent = res.warnings[0];
        warn.hidden = false;
      } else {
        warn.hidden = true;
        warn.textContent = '';
      }
    }
  }

  function init() {
    var root = $('hw');
    if (!root) return;
    var tabs = Array.prototype.slice.call(root.querySelectorAll('.hw-tab'));
    var panels = { neis: $('hw-panel-neis'), leave: $('hw-panel-leave') };

    function select(key, moveFocus) {
      tabs.forEach(function (t) {
        var on = t.getAttribute('data-hw-tab') === key;
        t.classList.toggle('is-on', on);
        t.setAttribute('aria-selected', on ? 'true' : 'false');
        t.tabIndex = on ? 0 : -1;
        if (on && moveFocus) t.focus();
      });
      Object.keys(panels).forEach(function (k) {
        if (panels[k]) panels[k].hidden = (k !== key);
      });
    }

    tabs.forEach(function (t, i) {
      t.addEventListener('click', function () { select(t.getAttribute('data-hw-tab')); });
      t.addEventListener('keydown', function (e) {
        if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
        e.preventDefault();
        var step = e.key === 'ArrowRight' ? 1 : tabs.length - 1;
        var next = tabs[(i + step) % tabs.length];
        select(next.getAttribute('data-hw-tab'), true);
      });
    });

    var ta = $('hwNeisText');
    if (ta) ta.addEventListener('input', updateNeis);

    var sel = $('hwLeaveType');
    var date = $('hwLeaveDate');
    if (sel) sel.addEventListener('change', updateLeave);
    if (date) {
      date.addEventListener('input', updateLeave);
      date.addEventListener('change', updateLeave);
    }
    /* 사유발생일 기본값: 오늘(공휴일 데이터가 있는 2026~2027년 범위로 맞춤) */
    if (date && !date.value) {
      var iso = todayISO();
      if (iso < '2026-01-01') iso = '2026-01-01';
      if (iso > '2027-12-31') iso = '2027-12-31';
      date.value = iso;
    }

    updateNeis();
    updateLeave();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
