/* 교사 자동화 연구소 — 교원 근무경력·정년·만기일 계산기 : 화면(DOM)
   계산은 career-core.js 가 맡고, 이 파일은 입력·출력·복사·탭·인쇄만 다룹니다.
   입력한 날짜·생년월일은 브라우저 밖으로 나가지 않습니다. */
(function () {
  'use strict';

  var CC = (typeof globalThis !== 'undefined' ? globalThis : window).CareerCore;
  if (!CC || typeof document === 'undefined') return;

  function $(id) { return document.getElementById(id); }

  var DEFAULT_CAREER_ROWS = [
    { sign: 1, start: '2019-03-01', end: '2023-02-28' },
    { sign: -1, start: '2021-09-01', end: '2022-02-28' },
    { sign: 1, start: '2024-03-01', end: '2025-02-28' }
  ];

  var state = {
    rows: DEFAULT_CAREER_ROWS.map(function (r) { return { sign: r.sign, start: r.start, end: r.end }; }),
    age: 62,
    termOption: 'same'
  };

  function todayObj() {
    var d = new Date();
    return { y: d.getFullYear(), m: d.getMonth() + 1, d: d.getDate() };
  }

  function fmtNum(n) {
    var s = String(Math.abs(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    return (n < 0 ? '-' : '') + s;
  }

  var toastTimer = null;
  function toast(msg) {
    var box = $('toast');
    if (!box) return;
    box.textContent = msg;
    box.classList.add('is-on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { box.classList.remove('is-on'); }, 1800);
  }

  function live(msg) {
    var node = $('live');
    if (node) node.textContent = msg;
  }

  function copyText(text) {
    function fallback() {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      var ok = false;
      try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
      document.body.removeChild(ta);
      if (ok) toast('결과를 복사했습니다.'); else toast('복사하지 못했습니다. 결과를 길게 눌러 복사하세요.');
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () {
        toast('결과를 복사했습니다.');
      }, fallback);
    } else {
      fallback();
    }
  }

  /* ======================================================================
     탭 전환
     ====================================================================== */
  var tabButtons = Array.prototype.slice.call(document.querySelectorAll('.cc-tab'));

  function activateTab(name, focus) {
    tabButtons.forEach(function (btn) {
      var on = btn.getAttribute('data-tab') === name;
      btn.classList.toggle('is-on', on);
      btn.setAttribute('aria-selected', on ? 'true' : 'false');
      btn.setAttribute('tabindex', on ? '0' : '-1');
      var panel = $('panel-' + btn.getAttribute('data-tab'));
      if (panel) panel.hidden = !on;
      if (on && focus) btn.focus();
    });
  }

  tabButtons.forEach(function (btn, idx) {
    btn.addEventListener('click', function () {
      activateTab(btn.getAttribute('data-tab'), false);
    });
    btn.addEventListener('keydown', function (ev) {
      var next = null;
      if (ev.key === 'ArrowRight') next = (idx + 1) % tabButtons.length;
      else if (ev.key === 'ArrowLeft') next = (idx - 1 + tabButtons.length) % tabButtons.length;
      else if (ev.key === 'Home') next = 0;
      else if (ev.key === 'End') next = tabButtons.length - 1;
      if (next !== null) {
        ev.preventDefault();
        activateTab(tabButtons[next].getAttribute('data-tab'), true);
      }
    });
  });

  /* ======================================================================
     탭 1 — 근무경력 계산기
     ====================================================================== */
  var careerRowsBox = $('careerRows');
  var inclusiveChk = $('inclusiveChk');

  function renderCareerRows() {
    careerRowsBox.innerHTML = '';
    state.rows.forEach(function (row, i) {
      if (row.sign === -1) {
        state.rows[i].sign = -1;
      }
      var wrap = document.createElement('div');
      wrap.className = 'cc-row' + (row.sign === -1 ? ' is-neg' : '');
      wrap.setAttribute('data-idx', String(i));

      var top = document.createElement('div');
      top.className = 'cc-row-top';
      var badge = document.createElement('span');
      badge.className = 'cc-badge' + (row.sign === -1 ? ' neg' : '');
      badge.textContent = row.sign === -1 ? '제외 (−) 휴직 등' : '포함 (+) 경력';
      var del = document.createElement('button');
      del.type = 'button';
      del.className = 'cc-del';
      del.textContent = '삭제';
      del.setAttribute('aria-label', (i + 1) + '번 구간 삭제');
      del.addEventListener('click', function () {
        state.rows.splice(i, 1);
        if (!state.rows.length) state.rows.push({ sign: 1, start: '', end: '' });
        renderCareerRows();
        updateCareer();
      });
      top.appendChild(badge);
      top.appendChild(del);

      var dates = document.createElement('div');
      dates.className = 'cc-dates';
      dates.appendChild(makeDateField('시작일', 'start', row.start, i));
      var tilde = document.createElement('span');
      tilde.className = 'tilde';
      tilde.setAttribute('aria-hidden', 'true');
      tilde.textContent = '~';
      dates.appendChild(tilde);
      dates.appendChild(makeDateField('종료일', 'end', row.end, i));

      var out = document.createElement('p');
      out.className = 'cc-row-result';
      out.setAttribute('aria-live', 'polite');

      wrap.appendChild(top);
      wrap.appendChild(dates);
      wrap.appendChild(out);
      careerRowsBox.appendChild(wrap);
    });
  }

  function makeDateField(labelText, field, value, idx) {
    var label = document.createElement('label');
    var span = document.createElement('span');
    span.textContent = labelText;
    var input = document.createElement('input');
    input.type = 'date';
    input.setAttribute('data-field', field);
    input.value = value || '';
    input.setAttribute('aria-label', (idx + 1) + '번 구간 ' + labelText);
    input.addEventListener('input', function () {
      state.rows[idx][field] = input.value;
      updateCareer();
    });
    label.appendChild(span);
    label.appendChild(input);
    return label;
  }

  function signedPeriodText(total) {
    if (total.totalDays >= 0) return CC.formatPeriod(total);
    return '−' + CC.formatPeriod({ years: -total.years, months: -total.months, days: -total.days });
  }

  function updateCareer() {
    var res = CC.computePeriod(state.rows, { inclusive: inclusiveChk.checked });
    var rowEls = careerRowsBox.querySelectorAll('.cc-row');

    res.segments.forEach(function (seg, i) {
      var p = rowEls[i] && rowEls[i].querySelector('.cc-row-result');
      if (!p) return;
      if (!seg.ok) {
        p.classList.add('is-err');
        p.textContent = '→ ' + seg.error;
      } else {
        p.classList.remove('is-err');
        p.innerHTML = '→ <b>' + CC.formatPeriod(seg) + '</b> · ' + fmtNum(seg.totalDays) + '일';
      }
    });

    var anyOk = res.segments.some(function (s) { return s.ok; });
    if (!anyOk) {
      $('careerTotal').textContent = '—';
      $('careerSub').textContent = '날짜를 넣으면 바로 계산됩니다.';
    } else {
      $('careerTotal').textContent = signedPeriodText(res.total);
      var parts = ['총 일수 ' + fmtNum(res.total.totalDays) + '일'];
      var pos = res.segments.filter(function (s) { return s.ok && s.sign === 1; }).length;
      var neg = res.segments.filter(function (s) { return s.ok && s.sign === -1; }).length;
      parts.push('포함 ' + pos + '구간' + (neg ? ' − 제외 ' + neg + '구간' : ''));
      $('careerSub').textContent = parts.join(' · ');
    }

    // 구간별 목록
    var list = $('careerSegList');
    list.innerHTML = '';
    res.segments.forEach(function (seg, i) {
      if (!seg.ok) return;
      var li = document.createElement('li');
      if (seg.sign === -1) li.className = 'is-neg';
      var sign = document.createElement('span');
      sign.className = 'sl-sign';
      sign.textContent = seg.sign === -1 ? '−' : '+';
      var date = document.createElement('span');
      date.className = 'sl-date';
      date.textContent = (i + 1) + '. ' + CC.formatISO(seg.start) + ' ~ ' + CC.formatISO(seg.end);
      var val = document.createElement('span');
      val.className = 'sl-val';
      val.textContent = (seg.sign === -1 ? '−' : '') + CC.formatPeriod(seg) + ' (' + fmtNum(seg.totalDays) + '일)';
      li.appendChild(sign);
      li.appendChild(date);
      li.appendChild(val);
      list.appendChild(li);
    });

    var warn = $('careerWarn');
    if (res.warnings.length) {
      warn.hidden = false;
      warn.textContent = res.warnings.join(' ');
    } else {
      warn.hidden = true;
      warn.textContent = '';
    }

    $('inclusiveHint').style.opacity = inclusiveChk.checked ? '1' : '0.85';
    live('총 합산 경력 ' + $('careerTotal').textContent + ', ' + $('careerSub').textContent);
    state.lastCareer = res;
  }

  $('addPosBtn').addEventListener('click', function () {
    state.rows.push({ sign: 1, start: '', end: '' });
    renderCareerRows();
    updateCareer();
    var inputs = careerRowsBox.querySelectorAll('.cc-row:last-child input');
    if (inputs[0]) inputs[0].focus();
  });
  $('addNegBtn').addEventListener('click', function () {
    state.rows.push({ sign: -1, start: '', end: '' });
    renderCareerRows();
    updateCareer();
    var inputs = careerRowsBox.querySelectorAll('.cc-row:last-child input');
    if (inputs[0]) inputs[0].focus();
  });
  $('careerSampleBtn').addEventListener('click', function () {
    state.rows = DEFAULT_CAREER_ROWS.map(function (r) { return { sign: r.sign, start: r.start, end: r.end }; });
    inclusiveChk.checked = true;
    renderCareerRows();
    updateCareer();
    toast('예시 값으로 되돌렸습니다.');
  });
  inclusiveChk.addEventListener('change', updateCareer);
  $('careerCopyBtn').addEventListener('click', function () {
    var res = state.lastCareer;
    if (!res) return;
    var lines = ['총 합산 경력: ' + $('careerTotal').textContent + ' (' + $('careerSub').textContent + ')'];
    res.segments.forEach(function (seg, i) {
      if (!seg.ok) return;
      lines.push('· ' + (seg.sign === -1 ? '제외' : '포함') + ' ' + (i + 1) + '. '
        + CC.formatISO(seg.start) + ' ~ ' + CC.formatISO(seg.end) + ': '
        + CC.formatPeriod(seg) + ' (' + fmtNum(seg.totalDays) + '일)');
    });
    lines.push('※ ' + (res.inclusive ? '시작일·종료일 모두 포함' : '종료일 미포함') + ' 기준 · 교사 자동화 연구소 gyosalab.kr/tools/career-calculator/');
    copyText(lines.join('\n'));
  });

  /* ======================================================================
     탭 2 — 정년퇴직일 계산기
     ====================================================================== */
  var birthInput = $('birthInput');
  var ageSeg = $('ageSeg');

  function syncAgeButtons() {
    Array.prototype.forEach.call(ageSeg.querySelectorAll('.seg-btn'), function (b) {
      var on = parseInt(b.getAttribute('data-age'), 10) === state.age;
      b.classList.toggle('is-on', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
  }

  Array.prototype.forEach.call(ageSeg.querySelectorAll('.seg-btn'), function (b) {
    b.addEventListener('click', function () {
      state.age = parseInt(b.getAttribute('data-age'), 10);
      syncAgeButtons();
      updateRetire();
    });
  });

  function remainText(rem) {
    if (!rem) return '';
    if (rem.isToday) return '오늘';
    if (rem.passed) return CC.formatPeriod({ years: rem.years, months: rem.months, days: rem.days }) + ' 지남';
    return CC.formatPeriod({ years: rem.years, months: rem.months, days: rem.days }) + ' 남음';
  }

  function updateRetire() {
    var res = CC.retirement(birthInput.value, state.age, todayObj());
    if (res.error) {
      $('retireDate').textContent = '—';
      $('retireSub').textContent = res.error;
      $('retireReach').textContent = '—';
      $('retireRemain').textContent = '—';
      $('retireDday').textContent = '—';
      $('retireBasis').textContent = '';
      $('retireNote').hidden = true;
      $('retireNote').textContent = '';
      state.lastRetire = null;
      return;
    }
    $('retireDate').textContent = CC.formatDate(res.retire);
    $('retireSub').textContent = '만 ' + res.age + '세 정년 · ' + CC.formatDate(res.birth) + '생';
    $('retireReach').textContent = CC.formatDate(res.reach);
    $('retireRemain').textContent = remainText(res.remaining);
    $('retireDday').textContent = CC.formatDday(res.remaining);
    $('retireBasis').textContent = res.basis;
    if (res.note) {
      $('retireNote').hidden = false;
      $('retireNote').textContent = res.note;
    } else {
      $('retireNote').hidden = true;
      $('retireNote').textContent = '';
    }
    state.lastRetire = res;
    live('정년퇴직일 ' + CC.formatDate(res.retire) + ', ' + CC.formatDday(res.remaining));
  }

  birthInput.addEventListener('input', updateRetire);
  birthInput.addEventListener('change', updateRetire);

  $('retireCopyBtn').addEventListener('click', function () {
    var res = state.lastRetire;
    if (!res) { toast('생년월일을 먼저 넣어 주세요.'); return; }
    var lines = [
      '정년퇴직일: ' + CC.formatDate(res.retire) + ' (만 ' + res.age + '세 · ' + CC.formatDate(res.birth) + '생)',
      '정년 도달일: ' + CC.formatDate(res.reach),
      '남은 기간: ' + remainText(res.remaining) + ' (' + CC.formatDday(res.remaining) + ')',
      '근거: ' + res.basis
    ];
    if (res.note) lines.push('※ ' + res.note);
    lines.push('※ 참고용 · 교사 자동화 연구소 gyosalab.kr/tools/career-calculator/');
    copyText(lines.join('\n'));
  });

  /* ======================================================================
     탭 3 — 학교·지역 만기일 계산기
     ====================================================================== */
  var termStart = $('termStart');
  var termYears = $('termYears');
  var termSeg = $('termSeg');
  var termChips = $('termChips');

  function syncTermButtons() {
    var y = parseInt(termYears.value, 10);
    Array.prototype.forEach.call(termChips.querySelectorAll('.term-chip'), function (c) {
      c.classList.toggle('is-on', parseInt(c.getAttribute('data-years'), 10) === y);
    });
    Array.prototype.forEach.call(termSeg.querySelectorAll('.seg-btn'), function (b) {
      var on = b.getAttribute('data-opt') === state.termOption;
      b.classList.toggle('is-on', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
  }

  Array.prototype.forEach.call(termChips.querySelectorAll('.term-chip'), function (c) {
    c.addEventListener('click', function () {
      termYears.value = c.getAttribute('data-years');
      syncTermButtons();
      updateTerm();
    });
  });
  Array.prototype.forEach.call(termSeg.querySelectorAll('.seg-btn'), function (b) {
    b.addEventListener('click', function () {
      state.termOption = b.getAttribute('data-opt');
      syncTermButtons();
      updateTerm();
    });
  });
  termStart.addEventListener('input', updateTerm);
  termStart.addEventListener('change', updateTerm);
  termYears.addEventListener('input', function () { syncTermButtons(); updateTerm(); });
  termYears.addEventListener('change', function () { syncTermButtons(); updateTerm(); });

  function updateTerm() {
    syncTermButtons();
    var res = CC.termEnd(termStart.value, termYears.value, state.termOption, todayObj());
    if (res.error) {
      $('termEnd').textContent = '—';
      $('termSub').textContent = res.error;
      $('termTotal').textContent = '—';
      $('termRemain').textContent = '—';
      $('termDday').textContent = '—';
      $('termPrep').textContent = '—';
      $('termWarn').hidden = true;
      state.lastTerm = null;
      return;
    }
    $('termEnd').textContent = CC.formatDate(res.end);
    $('termSub').textContent = CC.formatISO(res.start) + ' 전입 · 만기 ' + res.years + '년 · '
      + res.baseYear + '학년도 기준';
    $('termTotal').textContent = CC.formatPeriod(res.total) + ' (' + fmtNum(res.total.totalDays) + '일)';
    $('termRemain').textContent = remainText(res.remaining);
    $('termDday').textContent = CC.formatDday(res.remaining);
    $('termPrep').textContent = res.prepFrom.y + '년 ' + res.prepFrom.m + '월 ~ '
      + res.prepTo.y + '년 ' + res.prepTo.m + '월 무렵';
    $('termWarn').hidden = !res.midEntry;
    $('termHint').textContent = state.termOption === 'next'
      ? '전입 학년도의 다음 학년도(3월 시작)를 기준으로 만기 연수를 더해 계산합니다.'
      : '전입일이 속한 학년도(3월 시작)를 기준으로 만기 연수를 더해 계산합니다. 만기일은 그 해 2월 말일입니다.';
    state.lastTerm = res;
    live('만기 종료일 ' + CC.formatDate(res.end) + ', ' + CC.formatDday(res.remaining));
  }

  $('termCopyBtn').addEventListener('click', function () {
    var res = state.lastTerm;
    if (!res) { toast('전입일과 만기 연수를 먼저 넣어 주세요.'); return; }
    var lines = [
      '만기 종료일: ' + CC.formatDate(res.end),
      '전입일: ' + CC.formatDate(res.start) + ' · 만기 ' + res.years + '년 · ' + res.baseYear + '학년도 기준'
        + (state.termOption === 'next' ? ' (다음 학년도 기준)' : ' (전입 학년도 기준)'),
      '근무 예정 총 기간: ' + CC.formatPeriod(res.total) + ' (' + fmtNum(res.total.totalDays) + '일)',
      '남은 기간: ' + remainText(res.remaining) + ' (' + CC.formatDday(res.remaining) + ')',
      '전보 내신 준비 시기: ' + res.prepFrom.y + '년 ' + res.prepFrom.m + '월 ~ ' + res.prepTo.y + '년 ' + res.prepTo.m + '월 무렵 (교육청 일정 확인)',
      '※ 참고용 · 교사 자동화 연구소 gyosalab.kr/tools/career-calculator/'
    ];
    copyText(lines.join('\n'));
  });

  function setPrintDates() {
    var t = todayObj();
    var stamp = '출력일 ' + t.y + '년 ' + t.m + '월 ' + t.d + '일 · 교사 자동화 연구소 gyosalab.kr/tools/career-calculator/';
    ['printDate1', 'printDate2', 'printDate3'].forEach(function (id) {
      var n = $(id);
      if (n) n.textContent = stamp;
    });
  }
  $('printBtn').addEventListener('click', function () {
    setPrintDates();
    window.print();
  });
  if (window.addEventListener) window.addEventListener('beforeprint', setPrintDates);

  /* ======================================================================
     시작
     ====================================================================== */
  renderCareerRows();
  updateCareer();
  syncAgeButtons();
  updateRetire();
  syncTermButtons();
  updateTerm();
  setPrintDates();
  activateTab('career', false);
}());
