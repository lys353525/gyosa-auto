/* 교사 자동화 연구소 — 교사·학생 복무·경조사 휴가 계산기 UI
   계산은 leave-core.js(LeaveCore)에 맡기고, 여기서는 화면만 그립니다. */
(function () {
  'use strict';

  var LC = typeof globalThis !== 'undefined' ? globalThis.LeaveCore : window.LeaveCore;
  if (!LC) return;

  function $(id) { return document.getElementById(id); }
  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined && text !== null) n.textContent = text;
    return n;
  }
  function clear(node) { while (node && node.firstChild) node.removeChild(node.firstChild); }

  /* ---------- 토스트·복사 ---------- */
  var toastTimer = null;
  function toast(msg) {
    var t = $('toast');
    if (!t) return;
    t.textContent = msg;
    t.classList.add('is-on');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.remove('is-on'); }, 2200);
    var live = $('live');
    if (live) live.textContent = msg;
  }
  function fallbackCopy(text, done) {
    var ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.top = '-1000px';
    ta.style.left = '0';
    document.body.appendChild(ta);
    ta.focus();
    ta.select();
    var ok = false;
    try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
    document.body.removeChild(ta);
    if (ok) done(); else toast('복사에 실패했습니다. 내용을 길게 눌러 복사해 주세요.');
  }
  function copyText(text, okMsg) {
    if (!text) { toast('복사할 내용이 없습니다.'); return; }
    var done = function () { toast(okMsg || '복사했습니다.'); };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done, function () { fallbackCopy(text, done); });
    } else {
      fallbackCopy(text, done);
    }
  }
  function copyFrom(id, okMsg) {
    var n = $(id);
    if (!n) return;
    var text = (n.tagName === 'TEXTAREA' || n.tagName === 'INPUT') ? n.value : n.textContent;
    copyText(text, okMsg);
  }

  /* ---------- 탭 ---------- */
  var TAB_IDS = ['teacher', 'student', 'family'];
  function setTab(name, focus) {
    TAB_IDS.forEach(function (t) {
      var btn = $('tab-' + t);
      var panel = $('panel-' + t);
      var on = t === name;
      if (btn) {
        btn.classList.toggle('is-on', on);
        btn.setAttribute('aria-selected', on ? 'true' : 'false');
        btn.tabIndex = on ? 0 : -1;
        if (on && focus) btn.focus();
      }
      if (panel) panel.hidden = !on;
    });
  }
  function initTabs() {
    TAB_IDS.forEach(function (t) {
      var btn = $('tab-' + t);
      if (!btn) return;
      btn.addEventListener('click', function () { setTab(t); });
      btn.addEventListener('keydown', function (ev) {
        var idx = TAB_IDS.indexOf(t);
        var next = -1;
        if (ev.key === 'ArrowRight' || ev.key === 'ArrowDown') next = (idx + 1) % TAB_IDS.length;
        if (ev.key === 'ArrowLeft' || ev.key === 'ArrowUp') next = (idx - 1 + TAB_IDS.length) % TAB_IDS.length;
        if (ev.key === 'Home') next = 0;
        if (ev.key === 'End') next = TAB_IDS.length - 1;
        if (next >= 0) { ev.preventDefault(); setTab(TAB_IDS[next], true); }
      });
    });
  }

  /* ---------- 공통: 셀렉트 채우기 ---------- */
  function fillSelect(select, types) {
    clear(select);
    var groups = [];
    var byName = {};
    types.forEach(function (t) {
      if (!byName[t.group]) { byName[t.group] = []; groups.push(t.group); }
      byName[t.group].push(t);
    });
    groups.forEach(function (g) {
      var og = document.createElement('optgroup');
      og.label = g;
      byName[g].forEach(function (t) {
        var o = document.createElement('option');
        o.value = t.id;
        o.textContent = t.label;
        og.appendChild(o);
      });
      select.appendChild(og);
    });
  }

  /* ---------- 타임라인 ---------- */
  function renderTimeline(ol, res) {
    clear(ol);
    res.timeline.forEach(function (d) {
      var li = el('li', 'tl-day');
      if (d.counted) li.classList.add('is-leave');
      else li.classList.add('is-off');
      if (d.occurrence) li.classList.add('is-event');

      var date = el('span', 'tl-date');
      date.appendChild(document.createTextNode(d.m + '.' + d.d + ' '));
      date.appendChild(el('i', null, d.dowLabel));
      li.appendChild(date);

      if (d.counted) li.appendChild(el('span', 'tl-tag', d.countIndex + '일차'));
      if (d.occurrence) li.appendChild(el('span', 'tl-tag tl-event', '사유발생일'));
      if (!d.counted && !d.occurrence) {
        var label;
        if (d.kind === 'holiday') label = d.holiday;
        else if (d.kind === 'extra') label = '재량휴업일';
        else if (d.kind === 'sat') label = '토요일';
        else if (d.kind === 'sun') label = '일요일';
        else label = '제외';
        li.appendChild(el('span', 'tl-tag', label));
      }
      if (!d.counted) li.appendChild(el('span', 'tl-tag', '제외'));
      li.title = LC.formatKo(d.iso) + (d.holiday ? ' ' + d.holiday : '') + (d.counted ? ' · 휴가 ' + d.countIndex + '일차' : ' · 제외');
      ol.appendChild(li);
    });
  }

  function renderWarnings(node, warnings) {
    clear(node);
    if (!warnings || !warnings.length) { node.hidden = true; return; }
    warnings.forEach(function (w) { node.appendChild(el('p', null, w)); });
    node.hidden = false;
  }

  /* ======================================================================
     탭 1: 교사
     ====================================================================== */
  var tState = { typeId: 'grandparent-death', date: '2026-12-18', deathStart: 'same', remoteDays: 0 };

  function teacherType() { return LC.getType('teacher', tState.typeId); }

  function syncTeacherConds(type) {
    var isDeath = !!(type && type.death);
    var isRemote = !!(type && type.remote);
    $('teacherDeathRow').hidden = !isDeath;
    $('teacherRemoteRow').hidden = !isRemote;
    $('teacherCondCard').hidden = !!type.infoOnly;

    var sub = $('teacherDateSub');
    if (type.death) sub.textContent = '(사망일 — 장례일 기준은 복무담당에게 확인)';
    else if (type.id === 'self-marriage') sub.textContent = '(결혼식일 또는 혼인신고일)';
    else if (type.id === 'child-marriage') sub.textContent = '(자녀 결혼식일)';
    else if (type.id === 'spouse-birth' || type.id === 'spouse-birth-multi') sub.textContent = '(출산일 — 출산예정일 30일 전부터도 사용 가능)';
    else if (type.id === 'self-adoption') sub.textContent = '(입양한 날)';
    else sub.textContent = '';

    /* 세그먼트 표시 동기화 */
    Array.prototype.forEach.call($('teacherDeathSeg').querySelectorAll('.seg-btn'), function (b) {
      var on = b.getAttribute('data-death') === tState.deathStart;
      b.classList.toggle('is-on', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    Array.prototype.forEach.call($('teacherRemoteSeg').querySelectorAll('.seg-btn'), function (b) {
      var on = Number(b.getAttribute('data-remote')) === tState.remoteDays;
      b.classList.toggle('is-on', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });

    $('teacherTypeHint').textContent = type.infoOnly
      ? type.summary + ' — 경조사휴가가 아니라 별도 특별휴가입니다.'
      : type.summary + '. ' + type.split;
  }

  function renderTeacher() {
    var type = teacherType();
    if (!type) return;
    syncTeacherConds(type);

    /* 예시 활성 표시 */
    Array.prototype.forEach.call($('teacherExamples').children, function (btn, i) {
      var ex = LC.TEACHER_EXAMPLES[i];
      var same = ex.typeId === tState.typeId && ex.date === tState.date &&
        ex.remoteDays === tState.remoteDays &&
        (!type.death || ex.deathStart === tState.deathStart);
      btn.classList.toggle('is-on', same);
    });

    if (type.infoOnly) {
      $('teacherResultCard').hidden = true;
      $('teacherGuideCard').hidden = true;
      $('teacherInfoCard').hidden = false;
      renderTeacherInfo(type);
      return;
    }
    $('teacherResultCard').hidden = false;
    $('teacherGuideCard').hidden = false;
    $('teacherInfoCard').hidden = true;

    var res = LC.calcLeave({
      scope: 'teacher', typeId: tState.typeId, date: tState.date,
      deathStart: tState.deathStart, remoteDays: tState.remoteDays
    });

    if (!res.ok) {
      $('teacherBig').textContent = '날짜를 확인해 주세요';
      $('teacherSub').textContent = res.error || '';
      $('teacherPeriod').textContent = '-';
      $('teacherDays').textContent = '-';
      $('teacherExcluded').textContent = '-';
      $('teacherOcc').textContent = '-';
      renderWarnings($('teacherWarn'), [res.error || '']);
      clear($('teacherTimeline'));
      $('teacherReason').value = '';
      return;
    }

    $('teacherBig').textContent = LC.formatKoRange(res.startDate, res.endDate);
    var sub = '적용 ' + res.grossDays + '일';
    if (res.remoteDays > 0) sub += ' (기본 ' + res.baseDays + '일 + 원격지 ' + res.remoteDays + '일)';
    sub += ' · 토·일·공휴일 ' + res.excludedTotal + '일 제외 · 달력 ' + res.calendarDays + '일';
    $('teacherSub').textContent = sub;

    $('teacherPeriod').textContent = LC.formatKoRange(res.startDate, res.endDate);
    $('teacherDays').textContent = res.grossDays + '일' +
      (res.remoteDays > 0 ? ' (기본 ' + res.baseDays + ' + 원격지 ' + res.remoteDays + ')' : '');
    var ex = res.excluded;
    $('teacherExcluded').textContent = '토 ' + ex.sat + ' · 일 ' + ex.sun + ' · 공휴일 ' + ex.holiday + ' (합계 ' + res.excludedTotal + '일)';
    $('teacherOcc').textContent = LC.formatKo(res.occurrenceDate);
    renderWarnings($('teacherWarn'), res.warnings);
    renderTimeline($('teacherTimeline'), res);

    var reason = LC.teacherReasonText(res);
    $('teacherReason').value = reason;
    $('teacherGuideReason').textContent = reason;

    /* 나이스 가이드 */
    var period = LC.formatKoRange(res.startDate, res.endDate) + ' · ' + res.grossDays + '일';
    $('teacherGuidePeriod').textContent = period;
    var hint = '시작일과 종료일을 그대로 한 번에 넣으세요. 달력으로 ' + res.calendarDays + '일' +
      (res.excludedTotal > 0 ? ' 중 토·일·공휴일 ' + res.excludedTotal + '일은 산입되지 않습니다' : '') + '.';
    if (type.death && res.anchorDate !== res.occurrenceDate) hint += ' 사망일 다음 날부터 사용하는 경우입니다.';
    if (res.rule30) hint += ' 같은 사유 30일 이상이라 토·공휴일도 산입합니다.';
    $('teacherGuidePeriodHint').textContent = hint;

    var split = $('teacherGuideSplit');
    clear(split);
    split.appendChild(document.createTextNode(type.split));
    (type.notes || []).forEach(function (n) { split.appendChild(el('p', 'hint', n)); });

    var ev = $('teacherGuideEvidence');
    clear(ev);
    (type.evidence || []).forEach(function (item) { ev.appendChild(el('li', null, item)); });
  }

  function renderTeacherInfo(type) {
    var box = $('teacherInfoCard');
    clear(box);
    box.appendChild(el('p', 'result-kicker', '경조사휴가가 아닌 특별휴가'));
    box.appendChild(el('p', 'result-big', '가족돌봄휴가 — 연 10일 범위'));
    var sub = el('p', 'result-sub', type.summary + ' ' + type.split);
    box.appendChild(sub);
    var ul = el('ul', 'rule-list');
    (type.notes || []).forEach(function (n) { ul.appendChild(el('li', null, n)); });
    ul.appendChild(el('li', null, '사유: 어린이집·학교 휴업, 공식 행사·교사 상담, 학적 공백기, 미성년·장애 자녀 병원 동행, 질병·사고·노령 등으로 가족 돌봄.'));
    box.appendChild(ul);

    box.appendChild(el('p', 'fam-sub', '나이스'));
    var p = el('p');
    p.appendChild(el('code', null, '복무 → 개인근무상황관리 → 신청 → 특별휴가 → 가족돌봄휴가'));
    box.appendChild(p);

    var reason = '가족돌봄휴가(사유: ○○○, 2027.1.11. 1일)';
    var copyRow = el('div', 'copy-row');
    copyRow.appendChild(el('code', 'guide-reason', reason));
    var btn = el('button', 'btn small no-print', '복사');
    btn.type = 'button';
    btn.addEventListener('click', function () { copyText(reason, '사유 문구를 복사했습니다.'); });
    copyRow.appendChild(btn);
    box.appendChild(copyRow);

    box.appendChild(el('p', 'fam-basis',
      '근거: 「국가공무원 복무규정」 제20조제14항·제15항(2026.6.23. 개정으로 학적 공백기 사유 추가). 자녀 돌봄은 자녀 수+1일까지 연간 유급(장애인 자녀·한부모가족은 1일 더).'));
  }

  function initTeacher() {
    fillSelect($('teacherType'), LC.TEACHER_TYPES);
    $('teacherType').value = tState.typeId;
    $('teacherDate').value = tState.date;

    var exWrap = $('teacherExamples');
    LC.TEACHER_EXAMPLES.forEach(function (ex) {
      var b = el('button', 'ex-chip');
      b.type = 'button';
      b.appendChild(document.createTextNode(ex.label));
      b.appendChild(el('span', 'ex-note', ex.note));
      b.addEventListener('click', function () {
        tState.typeId = ex.typeId;
        tState.date = ex.date;
        tState.deathStart = ex.deathStart || 'same';
        tState.remoteDays = ex.remoteDays || 0;
        $('teacherType').value = tState.typeId;
        $('teacherDate').value = tState.date;
        renderTeacher();
        var card = $('teacherResultCard');
        if (card && window.matchMedia && window.matchMedia('(max-width: 900px)').matches && !card.hidden) {
          card.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      });
      exWrap.appendChild(b);
    });

    $('teacherType').addEventListener('change', function () {
      tState.typeId = this.value;
      var type = teacherType();
      if (type && type.remote === false) tState.remoteDays = 0;
      renderTeacher();
    });
    $('teacherDate').addEventListener('change', function () {
      tState.date = this.value;
      renderTeacher();
    });
    $('teacherDate').addEventListener('input', function () {
      tState.date = this.value;
      renderTeacher();
    });
    $('teacherDeathSeg').addEventListener('click', function (ev) {
      var b = ev.target.closest ? ev.target.closest('button[data-death]') : null;
      if (!b) return;
      tState.deathStart = b.getAttribute('data-death');
      renderTeacher();
    });
    $('teacherRemoteSeg').addEventListener('click', function (ev) {
      var b = ev.target.closest ? ev.target.closest('button[data-remote]') : null;
      if (!b) return;
      tState.remoteDays = Number(b.getAttribute('data-remote'));
      renderTeacher();
    });

    $('teacherCopyReason').addEventListener('click', function () { copyFrom('teacherReason', '사유 문구를 복사했습니다.'); });
    $('teacherCopyResult').addEventListener('click', function () {
      var r = LC.calcLeave({ scope: 'teacher', typeId: tState.typeId, date: tState.date, deathStart: tState.deathStart, remoteDays: tState.remoteDays });
      if (!r.ok) { copyFrom('teacherReason', '사유 문구를 복사했습니다.'); return; }
      var lines = [
        '[교원 경조사 특별휴가] ' + r.typeLabel,
        '기간: ' + LC.formatKoRange(r.startDate, r.endDate),
        '적용 일수: ' + r.grossDays + '일' + (r.remoteDays > 0 ? ' (기본 ' + r.baseDays + ' + 원격지 ' + r.remoteDays + ')' : ''),
        '제외: 토 ' + r.excluded.sat + ' · 일 ' + r.excluded.sun + ' · 공휴일 ' + r.excluded.holiday + ' (' + r.excludedTotal + '일)',
        '사유: ' + $('teacherReason').value,
        '근거: 국가공무원 복무규정 제20조·제22조·[별표 2], 교원휴가에 관한 예규'
      ];
      copyText(lines.join('\n'), '결과를 복사했습니다.');
    });
    $('teacherPrintBtn').addEventListener('click', function () { window.print(); });
    renderTeacher();
  }

  /* ======================================================================
     탭 2: 학생
     ====================================================================== */
  var sState = { typeId: 'parent-grandparent-death', date: '2027-05-04', deathStart: 'same', extraExcluded: ['2027-05-06'] };

  function studentType() { return LC.getType('student', sState.typeId); }

  function renderExtraChips() {
    var ul = $('studentExtraChips');
    clear(ul);
    sState.extraExcluded.slice().sort().forEach(function (iso) {
      var li = el('li');
      var b = el('button', 'extra-chip');
      b.type = 'button';
      b.title = iso + ' 지우기';
      b.appendChild(document.createTextNode(LC.formatKoShort(iso) + ' 재량휴업일'));
      b.appendChild(el('span', 'x', '✕'));
      b.addEventListener('click', function () {
        sState.extraExcluded = sState.extraExcluded.filter(function (x) { return x !== iso; });
        renderStudent();
      });
      li.appendChild(b);
      ul.appendChild(li);
    });
  }

  function syncStudentConds(type) {
    $('studentDeathRow').hidden = !type.death;
    $('studentDateSub').textContent = type.death ? '(사망일)' : (type.id === 'self-adoption' ? '(입양한 날)' : '(결혼식일)');
    $('studentTypeHint').textContent = type.summary + '. 토요일·일요일·공휴일·재량휴업일은 일수에 산입하지 않습니다.';
    Array.prototype.forEach.call($('studentDeathSeg').querySelectorAll('.seg-btn'), function (b) {
      var on = b.getAttribute('data-death') === sState.deathStart;
      b.classList.toggle('is-on', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
  }

  function renderStudent() {
    var type = studentType();
    if (!type) return;
    syncStudentConds(type);
    renderExtraChips();

    Array.prototype.forEach.call($('studentExamples').children, function (btn, i) {
      var ex = LC.STUDENT_EXAMPLES[i];
      var a = (ex.extraExcluded || []).slice().sort().join(',');
      var b2 = sState.extraExcluded.slice().sort().join(',');
      var same = ex.typeId === sState.typeId && ex.date === sState.date && a === b2 &&
        (!type.death || ex.deathStart === sState.deathStart);
      btn.classList.toggle('is-on', same);
    });

    var res = LC.calcLeave({
      scope: 'student', typeId: sState.typeId, date: sState.date,
      deathStart: sState.deathStart, extraExcluded: sState.extraExcluded
    });

    if (!res.ok) {
      $('studentBig').textContent = '날짜를 확인해 주세요';
      $('studentSub').textContent = res.error || '';
      $('studentPeriod').textContent = '-';
      $('studentDays').textContent = '-';
      $('studentExcluded').textContent = '-';
      $('studentOcc').textContent = '-';
      renderWarnings($('studentWarn'), [res.error || '']);
      clear($('studentTimeline'));
      $('studentLetter').value = '';
      return;
    }

    $('studentBig').textContent = LC.formatKoRange(res.startDate, res.endDate);
    $('studentSub').textContent = '출석인정 결석 ' + res.grossDays + '일 · 제외 ' + res.excludedTotal + '일 · 달력 ' + res.calendarDays + '일';

    $('studentPeriod').textContent = LC.formatKoRange(res.startDate, res.endDate);
    $('studentDays').textContent = res.grossDays + '일 (결석일수 미산입 · 개근 영향 없음)';
    var ex = res.excluded;
    var exText = '토 ' + ex.sat + ' · 일 ' + ex.sun + ' · 공휴일 ' + ex.holiday;
    if (ex.extra > 0) exText += ' · 재량휴업일 ' + ex.extra;
    exText += ' (합계 ' + res.excludedTotal + '일)';
    $('studentExcluded').textContent = exText;
    $('studentOcc').textContent = LC.formatKo(res.occurrenceDate);
    renderWarnings($('studentWarn'), res.warnings);
    renderTimeline($('studentTimeline'), res);

    $('studentLetter').value = LC.studentLetterText(res);

    var docs = $('studentGuideDocs');
    clear(docs);
    (type.evidence || []).forEach(function (item) { docs.appendChild(el('li', null, item)); });
  }

  function initStudent() {
    fillSelect($('studentType'), LC.STUDENT_TYPES);
    $('studentType').value = sState.typeId;
    $('studentDate').value = sState.date;

    var exWrap = $('studentExamples');
    LC.STUDENT_EXAMPLES.forEach(function (ex) {
      var b = el('button', 'ex-chip');
      b.type = 'button';
      b.appendChild(document.createTextNode(ex.label));
      b.appendChild(el('span', 'ex-note', ex.note));
      b.addEventListener('click', function () {
        sState.typeId = ex.typeId;
        sState.date = ex.date;
        sState.deathStart = ex.deathStart || 'same';
        sState.extraExcluded = (ex.extraExcluded || []).slice();
        $('studentType').value = sState.typeId;
        $('studentDate').value = sState.date;
        if (sState.extraExcluded.length) $('studentExtraDate').value = sState.extraExcluded[sState.extraExcluded.length - 1];
        renderStudent();
        var card = $('studentResultCard');
        if (card && window.matchMedia && window.matchMedia('(max-width: 900px)').matches) {
          card.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      });
      exWrap.appendChild(b);
    });

    $('studentType').addEventListener('change', function () { sState.typeId = this.value; renderStudent(); });
    $('studentDate').addEventListener('change', function () { sState.date = this.value; renderStudent(); });
    $('studentDate').addEventListener('input', function () { sState.date = this.value; renderStudent(); });
    $('studentDeathSeg').addEventListener('click', function (ev) {
      var b = ev.target.closest ? ev.target.closest('button[data-death]') : null;
      if (!b) return;
      sState.deathStart = b.getAttribute('data-death');
      renderStudent();
    });

    $('studentExtraAdd').addEventListener('click', function () {
      var v = $('studentExtraDate').value;
      var p = LC.parseISO(v);
      if (!p) { toast('재량휴업일 날짜를 선택해 주세요.'); return; }
      var iso = LC.isoOf(p.y, p.m, p.d);
      if (sState.extraExcluded.indexOf(iso) !== -1) { toast('이미 추가한 재량휴업일입니다.'); return; }
      sState.extraExcluded.push(iso);
      renderStudent();
      toast(LC.formatKoShort(iso) + ' 재량휴업일을 추가했습니다.');
    });
    $('studentExtraClear').addEventListener('click', function () {
      sState.extraExcluded = [];
      renderStudent();
    });

    $('studentCopyLetter').addEventListener('click', function () { copyFrom('studentLetter', '학부모 안내 문구를 복사했습니다.'); });
    $('studentCopyLetter2').addEventListener('click', function () { copyFrom('studentLetter', '학부모 안내 문구를 복사했습니다.'); });
    $('studentCopyResult').addEventListener('click', function () {
      var r = LC.calcLeave({ scope: 'student', typeId: sState.typeId, date: sState.date, deathStart: sState.deathStart, extraExcluded: sState.extraExcluded });
      if (!r.ok) return;
      var lines = [
        '[학생 경조사 출석인정 결석] ' + r.typeLabel,
        '인정 기간: ' + LC.formatKoRange(r.startDate, r.endDate),
        '출석인정 결석: ' + r.grossDays + '일 (결석일수 미산입 · 개근 영향 없음)',
        '제외: 토 ' + r.excluded.sat + ' · 일 ' + r.excluded.sun + ' · 공휴일 ' + r.excluded.holiday + (r.excluded.extra ? ' · 재량휴업일 ' + r.excluded.extra : '') + ' (' + r.excludedTotal + '일)',
        '근거: 2026학년도 학교생활기록부 기재요령 [별표 8]'
      ];
      copyText(lines.join('\n'), '결과를 복사했습니다.');
    });
    $('studentPrintBtn').addEventListener('click', function () { window.print(); });
    renderStudent();
  }

  /* ======================================================================
     탭 3: 비교표·복사 버튼
     ====================================================================== */
  function initFamily() {
    var body = $('changesBody');
    if (body) {
      clear(body);
      LC.CHANGES_2026.forEach(function (row) {
        var tr = document.createElement('tr');
        tr.appendChild(el('td', 'cmp-item', row.item));
        tr.appendChild(el('td', 'cmp-old', row.old));
        tr.appendChild(el('td', 'cmp-now', row.now));
        body.appendChild(tr);
      });
    }
    document.addEventListener('click', function (ev) {
      var t = ev.target.closest ? ev.target.closest('[data-copy]') : null;
      if (!t) return;
      copyFrom(t.getAttribute('data-copy'), '문구를 복사했습니다.');
    });
  }

  /* ---------- 시작 ---------- */
  function init() {
    initTabs();
    initTeacher();
    initStudent();
    initFamily();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
}());
