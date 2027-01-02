/* 교사 자동화 연구소 — 나이스에 없는 상장·증서 만들기 : 화면(DOM)
   (장학증서·감사장·공로상·학생자치회 임명장·학급 자체 상장·동아리·봉사 확인서)
   명단 파싱·변수 치환·일련번호는 certificate-core.js 가 맡고,
   이 파일은 입력·미리보기·크게 보기·인쇄만 다룹니다.
   이름·명단·직인 이미지는 브라우저 메모리에만 있고 어디로도 전송하지 않습니다. */
(function () {
  'use strict';

  var CC = (typeof globalThis !== 'undefined' ? globalThis : window).CertCore;
  if (!CC || typeof document === 'undefined') return;

  function $(id) { return document.getElementById(id); }
  function on(el, ev, fn) { if (el) el.addEventListener(ev, fn); }

  var PREVIEW_LIMIT = 40;
  var DEFAULT_SEAL_HINT = '글자 직인은 발급인 이름 뒤에 ‘인’을 붙여 붉은 원형 도장으로 그립니다. 이미지 직인은 이 브라우저 메모리에만 머물고 서버로 올라가지 않습니다.';

  var state = {
    preset: 'scholarship',
    layout: 'auto',
    orientation: 'portrait',
    frame: 'gold',
    showBadge: true,
    seal: true,
    sealMode: 'text',
    sealImage: '',
    fontScale: 100,
    lineHeight: 17
  };

  var lastCerts = [];
  var certFits = [];
  var lastParsed = null;
  var renderTimer = null;
  var presentOpen = false;
  var presentIndex = 0;
  var touchX = null;
  var toastTimer = null;

  /* ---------------------------------------------------------------------
     작은 도우미
     --------------------------------------------------------------------- */
  function pad2(n) { return (n < 10 ? '0' : '') + n; }

  function todayISO() {
    var d = new Date();
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  }

  function toast(msg) {
    var box = $('toast');
    if (!box) return;
    box.textContent = msg;
    box.classList.add('is-on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { box.classList.remove('is-on'); }, 2600);
  }

  function announce(msg) {
    var el = $('live');
    if (el) el.textContent = msg;
  }

  function scheduleRender() {
    clearTimeout(renderTimer);
    renderTimer = setTimeout(render, 140);
  }

  function setSeg(containerId, attr, value) {
    var box = $(containerId);
    if (!box) return;
    var btns = box.querySelectorAll('button[' + attr + ']');
    for (var i = 0; i < btns.length; i++) {
      var on = btns[i].getAttribute(attr) === value;
      btns[i].classList.toggle('is-on', on);
      btns[i].setAttribute('aria-pressed', on ? 'true' : 'false');
    }
  }

  function bindSeg(containerId, attr, onPick) {
    var box = $(containerId);
    if (!box) return;
    box.addEventListener('click', function (ev) {
      var btn = ev.target && ev.target.closest ? ev.target.closest('button[' + attr + ']') : null;
      if (!btn) return;
      var value = btn.getAttribute(attr);
      setSeg(containerId, attr, value);
      onPick(value);
    });
  }

  /* ---------------------------------------------------------------------
     설정 읽기 · 상장 한 장 HTML
     --------------------------------------------------------------------- */
  function readSettings() {
    return {
      title: $('titleInput').value,
      body: $('bodyInput').value,
      award: $('awardInput').value,
      badge: $('badgeInput').value,
      showBadge: $('badgeChk').checked,
      issuer: $('issuerInput').value,
      date: $('dateInput').value,
      year: $('yearInput').value,
      startNumber: $('startInput').value,
      showSerial: $('serialChk').checked
    };
  }

  /* 글자 직인 — 발급인 이름에 ‘인’을 붙여 두 줄로 나눈다.
     ‘2학년 1반 담임교사’처럼 띄어쓰기가 있는 긴 이름은 띄어쓰기 자리에서 나눈다. */
  function sealTextParts(issuerPlain) {
    var raw = String(issuerPlain || '').trim();
    var t = raw.replace(/\s+/g, '') + '인';
    if (t === '인') t = '직인';
    if (/\s/.test(raw)) {
      var sp = raw.lastIndexOf(' ');
      var a = raw.slice(0, sp).replace(/\s+/g, '');
      var b = raw.slice(sp + 1).replace(/\s+/g, '') + '인';
      if (a && b && a.length <= 5 && b.length <= 5) return [a, b];
    }
    if (t.length >= 4) {
      var mid = Math.ceil(t.length / 2);
      return [t.slice(0, mid), t.slice(mid)];
    }
    return [t];
  }

  function sealTextHtml(issuerPlain) {
    var parts = sealTextParts(issuerPlain);
    var out = [];
    for (var i = 0; i < parts.length; i++) out.push(CC.escapeHtml(parts[i]));
    return out.join('<br>');
  }

  function paperHtml(cert, fit) {
    var fs = (state.fontScale / 100).toFixed(2);
    var lh = (state.lineHeight / 10).toFixed(1);
    var tfit = fit && fit.t ? fit.t.toFixed(3) : '1';
    var bfit = fit && fit.b ? fit.b.toFixed(3) : '1';
    var cls = 'cert-paper frame-' + state.frame + (state.orientation === 'landscape' ? ' is-landscape' : '');
    var serial = cert.serialText
      ? '<p class="cert-serial">' + CC.escapeHtml(cert.serialText) + '</p>'
      : '<p class="cert-serial" aria-hidden="true"></p>';
    var badge = '';
    if (state.showBadge && cert.badgeHtml) {
      badge = '<p class="cert-badge"><span>' + cert.badgeHtml + '</span></p>';
    }
    var recipient = '<p class="cert-recipient">' +
      (cert.recipientGroupHtml ? '<span class="rec-group">' + cert.recipientGroupHtml + '</span>' : '') +
      '<span class="rec-name">' + cert.recipientNameHtml + '</span></p>';
    var seal = '';
    if (state.seal) {
      if (state.sealMode === 'image' && state.sealImage) {
        seal = '<img class="cert-seal-img" src="' + CC.escapeHtml(state.sealImage) + '" alt="직인">';
      } else {
        var sealParts = sealTextParts(cert.issuerPlain);
        var sealMax = 0;
        for (var sp = 0; sp < sealParts.length; sp++) {
          if (sealParts[sp].length > sealMax) sealMax = sealParts[sp].length;
        }
        seal = '<span class="cert-seal' + (sealMax > 4 ? ' is-long' : '') + '" aria-hidden="true">' +
          sealTextHtml(cert.issuerPlain) + '</span>';
      }
    }
    return '<article class="' + cls + '" style="--fs:' + fs + ';--lh:' + lh + ';--tfit:' + tfit + ';--bfit:' + bfit + '">' +
      '<div class="cert-frame">' +
        serial +
        badge +
        '<h2 class="cert-title">' + cert.titleHtml + '</h2>' +
        recipient +
        '<div class="cert-body-wrap"><p class="cert-body">' + cert.bodyHtml + '</p></div>' +
        '<div class="cert-sign">' +
          '<p class="cert-date">' + CC.escapeHtml(cert.dateText) + '</p>' +
          '<p class="cert-issuer"><span class="issuer-text">' + cert.issuerHtml + '</span>' + seal + '</p>' +
        '</div>' +
      '</div>' +
    '</article>';
  }

  function fitFor(i) { return certFits[i] || { t: 1, b: 1 }; }

  /* ---------------------------------------------------------------------
     렌더링
     --------------------------------------------------------------------- */
  function render() {
    clearTimeout(renderTimer);
    var text = $('rosterInput').value;
    var parsed = CC.parseRoster(text, { layout: state.layout });
    var settings = readSettings();
    var built = CC.buildCertificates(parsed, settings);
    lastParsed = parsed;
    lastCerts = built.certs;
    certFits = [];
    syncPageRule();
    renderSummary(parsed, built);
    renderSerialPreview(settings, built.count);
    renderPreview(built.certs);
    fillPrint();
    runFit();
  }

  function renderSummary(parsed, built) {
    var sum = $('parsedSummary');
    var list = $('skipList');
    if (sum) {
      var parts = [];
      if (parsed.mode === 'empty') {
        parts.push('붙여넣은 명단이 없습니다');
      } else {
        parts.push(built.count + '명 인식');
        parts.push('건너뜀 ' + parsed.skipped.length + '건');
        parts.push('열: ' + (parsed.columns.length ? parsed.columns.join('·') : '—') +
          (parsed.mode === 'header' ? ' (머리글)' : ' (열 배치)'));
      }
      sum.textContent = parts.join(' · ');
      sum.classList.toggle('is-warn', parsed.skipped.length > 0);
    }
    if (!list) return;
    if (parsed.skipped.length) {
      var items = '';
      var lim = Math.min(parsed.skipped.length, 5);
      for (var i = 0; i < lim; i++) {
        var s = parsed.skipped[i];
        items += '<li><b>' + s.line + '행</b> ' + CC.escapeHtml(s.reason) +
          (s.raw ? ' — <span class="skip-raw">' + CC.escapeHtml(s.raw) + '</span>' : '') + '</li>';
      }
      if (parsed.skipped.length > lim) items += '<li>… 외 ' + (parsed.skipped.length - lim) + '건</li>';
      list.innerHTML = items;
      list.hidden = false;
    } else {
      list.innerHTML = '';
      list.hidden = true;
    }
  }

  function renderSerialPreview(settings, count) {
    var sp = $('serialPreview');
    if (!sp) return;
    if (!settings.showSerial) { sp.textContent = '(일련번호 숨김)'; return; }
    var year = parseInt(settings.year, 10);
    if (isNaN(year) || year <= 0) year = CC.yearFromDate(settings.date);
    var start = parseInt(settings.startNumber, 10);
    if (isNaN(start)) start = 1;
    if (start < 0) start = 0;
    var first = CC.formatSerial(year, start);
    sp.textContent = count > 1 ? first + ' → ' + CC.formatSerial(year, start + count - 1) : first;
  }

  function renderPreview(certs) {
    var box = $('certPreview');
    var more = $('outMore');
    var warn = $('outWarn');
    var badge = $('countBadge');
    if (badge) badge.textContent = certs.length + '장';
    if (!box) return;

    if (!certs.length) {
      box.innerHTML = '<div class="cp-empty">' +
        '<p class="cp-empty-ico" aria-hidden="true">📄</p>' +
        '<p><strong>아직 상장이 없습니다.</strong><br>' +
        '명단 칸에 이름을 붙여넣거나 [예시 불러오기]를 누르면 여기에 A4 상장 미리보기가 나타납니다.</p>' +
        '</div>';
      if (more) more.hidden = true;
      if (warn) { warn.hidden = true; warn.textContent = ''; }
      return;
    }

    var lim = Math.min(certs.length, PREVIEW_LIMIT);
    var html = '';
    for (var i = 0; i < lim; i++) {
      var c = certs[i];
      html += '<div class="pv-item">' +
        '<p class="pv-label"><span>' + (c.serialText ? CC.escapeHtml(c.serialText) : '상장 ' + (i + 1)) + '</span>' +
        '<span>' + CC.escapeHtml(c.name) + (c.group ? ' · ' + CC.escapeHtml(c.group) : '') + '</span></p>' +
        paperHtml(c, fitFor(i)) + '</div>';
    }
    box.innerHTML = html;

    if (more) {
      if (certs.length > lim) {
        more.textContent = '미리보기는 처음 ' + lim + '장까지 보여 줍니다. 전체 ' + certs.length + '장은 [A4 바로 인쇄]로 한 번에 나옵니다.';
        more.hidden = false;
      } else {
        more.hidden = true;
      }
    }
    if (warn) {
      if (lastParsed && lastParsed.skipped.length) {
        warn.textContent = '건너뛴 줄이 ' + lastParsed.skipped.length + '개 있습니다. 아래 안내를 확인하세요.';
        warn.hidden = false;
      } else {
        warn.textContent = '';
        warn.hidden = true;
      }
    }
  }

  function syncPageRule() {
    var rule = $('pageRule');
    if (rule) {
      rule.textContent = '@page { size: A4 ' + (state.orientation === 'landscape' ? 'landscape' : 'portrait') + '; margin: 0; }';
    }
  }

  function fillPrint() {
    var box = $('certPrint');
    if (!box) return;
    var html = '';
    for (var i = 0; i < lastCerts.length; i++) html += paperHtml(lastCerts[i], fitFor(i));
    box.innerHTML = html;
  }

  /* 자동 맞춤 — 화면 밖 A4 실크기(#certPrint)에서 재어, 제목은 한 줄 안에 들어오게,
     본문은 A4 한 장을 넘칠 때만 글자를 단계적으로 줄인다. 결과는 미리보기·인쇄에 똑같이 적용. */
  function runFit() {
    var box = $('certPrint');
    if (!box) return;
    var papers = box.querySelectorAll('.cert-paper');
    var pv = document.querySelectorAll('#certPreview .cert-paper');
    for (var i = 0; i < papers.length; i++) {
      var paper = papers[i];
      var frame = paper.querySelector('.cert-frame');
      var title = paper.querySelector('.cert-title');
      if (!frame || !title) continue;

      paper.style.setProperty('--tfit', '1');
      paper.style.setProperty('--bfit', '1');

      var cs = (typeof window.getComputedStyle === 'function') ? window.getComputedStyle(frame) : null;
      var padL = cs ? parseFloat(cs.paddingLeft) || 0 : 0;
      var padR = cs ? parseFloat(cs.paddingRight) || 0 : 0;
      var availW = frame.clientWidth - padL - padR;
      var tf = 1;
      for (var ti = 0; ti < 14 && title.scrollWidth > availW + 0.5; ti++) {
        tf = Math.max(0.5, tf - 0.04);
        paper.style.setProperty('--tfit', tf.toFixed(3));
      }

      var bf = 1;
      for (var bi = 0; bi < 16 && frame.scrollHeight > frame.clientHeight + 1; bi++) {
        bf = Math.max(0.56, bf - 0.04);
        paper.style.setProperty('--bfit', bf.toFixed(3));
      }

      certFits[i] = { t: tf, b: bf };
      if (pv && pv[i]) {
        pv[i].style.setProperty('--tfit', tf.toFixed(3));
        pv[i].style.setProperty('--bfit', bf.toFixed(3));
      }
    }
  }

  /* ---------------------------------------------------------------------
     프리셋 · 명단 도우미
     --------------------------------------------------------------------- */
  function isSampleIssuer(text) {
    for (var i = 0; i < CC.PRESETS.length; i++) {
      if (CC.PRESETS[i].issuer === text) return true;
    }
    return false;
  }

  function applyPreset(id) {
    var prev = CC.getPreset(state.preset);
    var p = CC.getPreset(id);
    $('titleInput').value = p.title;
    $('awardInput').value = p.award;
    $('bodyInput').value = p.body;
    $('badgeInput').value = p.badge || '';
    $('badgeChk').checked = !!p.badge;
    state.showBadge = !!p.badge;

    /* 발급인은 학교마다 다르므로, 예시 발급인이 그대로일 때만 새 프리셋 값으로 바꾼다 */
    var curIssuer = $('issuerInput').value;
    if (!curIssuer.trim() || isSampleIssuer(curIssuer)) $('issuerInput').value = p.issuer;

    /* 추천 테두리(코랄·민트 등)로 바꾼다 */
    state.frame = CC.getFrame(p.frame).id;
    setSeg('frameSeg', 'data-frame', state.frame);

    /* 명단이 아직 예시 그대로면 새 프리셋의 예시 명단으로 바꾼다. 직접 붙여넣은 명단은 건드리지 않는다 */
    var roster = $('rosterInput').value;
    if (prev.id === p.id || roster === prev.sample) {
      $('rosterInput').value = p.sample;
    }

    state.preset = p.id;
    setSeg('presetChips', 'data-preset', p.id);
    render();
    toast(p.label + ' 양식으로 바꿨습니다. 제목·본문은 자유롭게 고칠 수 있습니다.');
  }

  function buildPresetChips() {
    var wrap = $('presetChips');
    if (!wrap) return;
    var html = '';
    for (var i = 0; i < CC.PRESETS.length; i++) {
      var p = CC.PRESETS[i];
      html += '<button type="button" class="preset-chip' + (i === 0 ? ' is-on' : '') + '" data-preset="' +
        CC.escapeHtml(p.id) + '" aria-pressed="' + (i === 0 ? 'true' : 'false') + '">' +
        CC.escapeHtml(p.label) + '</button>';
    }
    wrap.innerHTML = html;
    wrap.addEventListener('click', function (ev) {
      var btn = ev.target && ev.target.closest ? ev.target.closest('button[data-preset]') : null;
      if (!btn) return;
      applyPreset(btn.getAttribute('data-preset'));
    });
  }

  function buildFrameButtons() {
    var box = $('frameSeg');
    if (!box) return;
    var html = '';
    for (var i = 0; i < CC.FRAMES.length; i++) {
      var f = CC.FRAMES[i];
      html += '<button type="button" class="seg-btn" data-frame="' + CC.escapeHtml(f.id) +
        '" aria-pressed="false">' + CC.escapeHtml(f.label) + '</button>';
    }
    box.innerHTML = html;
  }

  function buildLayoutOptions() {
    var sel = $('layoutSel');
    if (!sel) return;
    var html = '';
    for (var i = 0; i < CC.LAYOUTS.length; i++) {
      html += '<option value="' + CC.escapeHtml(CC.LAYOUTS[i].id) + '">' + CC.escapeHtml(CC.LAYOUTS[i].label) + '</option>';
    }
    sel.innerHTML = html;
    sel.value = 'auto';
  }

  function applyRosterText(text) {
    $('rosterInput').value = text;
    render();
  }

  /* ---------------------------------------------------------------------
     크게 보기 (미리보기 캐러셀)
     --------------------------------------------------------------------- */
  function openPresent() {
    if (!lastCerts.length) { toast('명단을 먼저 붙여넣어 주세요. 이름이 있는 줄이 한 장이 됩니다.'); return; }
    presentOpen = true;
    presentIndex = 0;
    var box = $('present');
    if (!box) return;
    box.hidden = false;
    document.body.classList.add('is-presenting');
    renderPresent();
    var closeBtn = $('presentClose');
    if (closeBtn && closeBtn.focus) closeBtn.focus();
    try {
      if (document.documentElement.requestFullscreen && !document.fullscreenElement) {
        var p = document.documentElement.requestFullscreen();
        if (p && p.catch) p.catch(function () {});
      }
    } catch (e) { /* 전체 화면을 못 해도 오버레이는 그대로 뜬다 */ }
    announce((presentIndex + 1) + ' / ' + lastCerts.length + ' 크게 보기');
  }

  function closePresent() {
    presentOpen = false;
    var box = $('present');
    if (box) box.hidden = true;
    document.body.classList.remove('is-presenting');
    if (document.fullscreenElement && document.exitFullscreen) {
      try {
        var p = document.exitFullscreen();
        if (p && p.catch) p.catch(function () {});
      } catch (e) { /* 무시 */ }
    }
  }

  function renderPresent() {
    if (!lastCerts.length) return;
    var total = lastCerts.length;
    if (presentIndex < 0) presentIndex = total - 1;
    if (presentIndex >= total) presentIndex = 0;
    var paper = $('presentPaper');
    var count = $('presentCount');
    var prev = $('presentPrev');
    var next = $('presentNext');
    if (paper) {
      paper.classList.toggle('is-landscape', state.orientation === 'landscape');
      paper.innerHTML = paperHtml(lastCerts[presentIndex], fitFor(presentIndex));
    }
    if (count) count.textContent = (presentIndex + 1) + ' / ' + total;
    var single = total <= 1;
    if (prev) prev.style.visibility = single ? 'hidden' : '';
    if (next) next.style.visibility = single ? 'hidden' : '';
  }

  function stepPresent(d) {
    if (!presentOpen) return;
    presentIndex += d;
    renderPresent();
    announce((presentIndex + 1) + ' / ' + lastCerts.length);
  }

  /* ---------------------------------------------------------------------
     초기화 · 이벤트
     --------------------------------------------------------------------- */
  function init() {
    buildPresetChips();
    buildFrameButtons();
    buildLayoutOptions();

    var now = new Date();
    $('dateInput').value = todayISO();
    $('yearInput').value = String(now.getFullYear());

    /* 첫 화면은 장학증서 — 나이스 표창장과 다르다는 것을 바로 보여 준다 */
    var p = CC.getPreset(CC.PRESETS[0].id);
    state.preset = p.id;
    state.frame = CC.getFrame(p.frame).id;
    state.showBadge = !!p.badge;
    $('titleInput').value = p.title;
    $('awardInput').value = p.award;
    $('bodyInput').value = p.body;
    $('badgeInput').value = p.badge || '';
    $('badgeChk').checked = state.showBadge;
    $('issuerInput').value = p.issuer;
    $('rosterInput').value = CC.sampleRoster(p.id);
    setSeg('presetChips', 'data-preset', p.id);
    setSeg('frameSeg', 'data-frame', state.frame);

    var liveIds = ['titleInput', 'awardInput', 'bodyInput', 'badgeInput', 'issuerInput', 'dateInput', 'yearInput', 'startInput', 'rosterInput'];
    for (var i = 0; i < liveIds.length; i++) {
      var el = $(liveIds[i]);
      if (!el) continue;
      el.addEventListener('input', scheduleRender);
      el.addEventListener('change', scheduleRender);
    }
    on($('serialChk'), 'change', function () { render(); });
    on($('badgeChk'), 'change', function () {
      state.showBadge = $('badgeChk').checked;
      render();
    });
    on($('layoutSel'), 'change', function () {
      state.layout = $('layoutSel').value;
      render();
    });

    bindSeg('orientSeg', 'data-orient', function (v) { state.orientation = v; render(); });
    bindSeg('frameSeg', 'data-frame', function (v) { state.frame = v; render(); });
    bindSeg('sealSeg', 'data-seal', function (v) {
      state.sealMode = v;
      if (v === 'image' && !state.sealImage) {
        toast('아직 직인 이미지가 없어 글자 직인으로 보입니다. [직인 이미지 선택]으로 PNG 파일을 골라 보세요.');
      }
      render();
    });

    on($('sealChk'), 'change', function () {
      state.seal = $('sealChk').checked;
      var row = $('sealRow');
      if (row) row.hidden = !state.seal;
      var hint = $('sealHint');
      if (hint) hint.hidden = !state.seal;
      render();
    });

    on($('sealImgBtn'), 'click', function () { $('sealFile').click(); });
    on($('sealFile'), 'change', function (ev) {
      var file = ev.target.files && ev.target.files[0];
      ev.target.value = '';
      if (!file) return;
      if (!/^image\//.test(file.type)) { toast('PNG·JPG 같은 이미지 파일을 골라 주세요.'); return; }
      if (file.size > 2 * 1024 * 1024) { toast('직인 이미지는 2MB 이하를 권합니다.'); return; }
      var reader = new FileReader();
      reader.onload = function () {
        state.sealImage = String(reader.result || '');
        state.sealMode = 'image';
        state.seal = true;
        $('sealChk').checked = true;
        var row = $('sealRow'); if (row) row.hidden = false;
        var clearBtn = $('sealImgClear'); if (clearBtn) clearBtn.hidden = false;
        var hint = $('sealHint');
        if (hint) {
          hint.textContent = '직인 이미지를 넣었습니다. 이 이미지는 브라우저 메모리에만 머물고 서버로 올라가지 않으며, 새로고침하면 사라집니다.';
          hint.hidden = false;
        }
        setSeg('sealSeg', 'data-seal', 'image');
        render();
        toast('직인 이미지를 넣었습니다 — 서버로 전송하지 않습니다.');
      };
      reader.readAsDataURL(file);
    });
    on($('sealImgClear'), 'click', function () {
      state.sealImage = '';
      state.sealMode = 'text';
      setSeg('sealSeg', 'data-seal', 'text');
      var clearBtn = $('sealImgClear'); if (clearBtn) clearBtn.hidden = true;
      var hint = $('sealHint');
      if (hint) { hint.textContent = DEFAULT_SEAL_HINT; hint.hidden = !state.seal; }
      render();
    });

    on($('fontScale'), 'input', function () {
      state.fontScale = parseInt($('fontScale').value, 10) || 100;
      $('fontScaleOut').textContent = state.fontScale + '%';
      scheduleRender();
    });
    on($('lineHeight'), 'input', function () {
      state.lineHeight = parseInt($('lineHeight').value, 10) || 17;
      $('lineHeightOut').textContent = (state.lineHeight / 10).toFixed(1);
      scheduleRender();
    });

    on($('sampleBtn'), 'click', function () {
      applyRosterText(CC.sampleRoster(state.preset));
      toast('예시 3명을 불러왔습니다.');
    });
    on($('clearRosterBtn'), 'click', function () {
      applyRosterText('');
      var input = $('rosterInput');
      if (input && input.focus) input.focus();
    });
    on($('csvOpenBtn'), 'click', function () { $('csvFile').click(); });
    on($('csvFile'), 'change', function (ev) {
      var file = ev.target.files && ev.target.files[0];
      ev.target.value = '';
      if (!file) return;
      if (file.size > 2 * 1024 * 1024) { toast('2MB 이하의 명단 파일을 골라 주세요.'); return; }
      var reader = new FileReader();
      reader.onload = function () {
        var text = String(reader.result || '');
        if (text.indexOf('\uFFFD') !== -1) {
          var retry = new FileReader();
          retry.onload = function () {
            applyRosterText(String(retry.result || ''));
            toast('명단 파일을 불러왔습니다 (EUC-KR 해석) — 서버로 보내지 않았습니다.');
          };
          try { retry.readAsText(file, 'euc-kr'); } catch (e) { applyRosterText(text); }
          return;
        }
        applyRosterText(text);
        toast('명단 파일을 불러왔습니다 — 서버로 보내지 않았습니다.');
      };
      reader.readAsText(file, 'utf-8');
    });
    on($('csvSaveBtn'), 'click', function () {
      var blob = new Blob(['\uFEFF' + CC.sampleCsv(state.preset)], { type: 'text/csv;charset=utf-8' });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url;
      a.download = '상장명단_예시.csv';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(function () { URL.revokeObjectURL(url); }, 1500);
      toast('샘플 CSV를 내려받았습니다. 엑셀에서 열어 명단을 채워 보세요.');
    });

    /* 변수 칩 — 마지막으로 커서가 있던 글자 칸(제목·본문·발급인)에 끼워 넣습니다 */
    var lastField = $('bodyInput');
    var textFieldIds = ['titleInput', 'bodyInput', 'issuerInput', 'badgeInput'];
    for (var t = 0; t < textFieldIds.length; t++) {
      (function (id) {
        on($(id), 'focus', function () { lastField = $(id); });
      }(textFieldIds[t]));
    }
    var varWrap = $('varChips');
    if (varWrap) {
      varWrap.addEventListener('click', function (ev) {
        var btn = ev.target && ev.target.closest ? ev.target.closest('button[data-var]') : null;
        if (!btn) return;
        var token = btn.getAttribute('data-var');
        var el = lastField || $('bodyInput');
        if (!el) return;
        var start = el.selectionStart == null ? el.value.length : el.selectionStart;
        var end = el.selectionEnd == null ? el.value.length : el.selectionEnd;
        el.value = el.value.slice(0, start) + token + el.value.slice(end);
        var pos = start + token.length;
        if (el.focus) el.focus();
        if (el.setSelectionRange) el.setSelectionRange(pos, pos);
        render();
      });
    }

    on($('printBtn'), 'click', function () {
      if (!lastCerts.length) { toast('명단을 먼저 붙여넣어 주세요. 이름이 있는 줄이 한 장이 됩니다.'); return; }
      syncPageRule();
      fillPrint();
      runFit();
      window.print();
    });
    window.addEventListener('beforeprint', function () { syncPageRule(); fillPrint(); runFit(); });
    on($('presentBtn'), 'click', openPresent);
    on($('presentClose'), 'click', closePresent);
    on($('presentPrev'), 'click', function () { stepPresent(-1); });
    on($('presentNext'), 'click', function () { stepPresent(1); });
    on($('present'), 'click', function (ev) {
      if (ev.target === $('present')) closePresent();
    });

    document.addEventListener('keydown', function (ev) {
      if (!presentOpen) return;
      if (ev.key === 'Escape') { ev.preventDefault(); closePresent(); }
      else if (ev.key === 'ArrowRight' || ev.key === 'PageDown') { ev.preventDefault(); stepPresent(1); }
      else if (ev.key === 'ArrowLeft' || ev.key === 'PageUp') { ev.preventDefault(); stepPresent(-1); }
    });

    /* 전체 화면에서 Esc 를 누르면 브라우저가 먼저 전체 화면을 끝낸다 → 크게 보기도 함께 닫는다 */
    document.addEventListener('fullscreenchange', function () {
      if (presentOpen && !document.fullscreenElement) closePresent();
    });

    on($('present'), 'touchstart', function (ev) {
      if (ev.touches && ev.touches.length === 1) touchX = ev.touches[0].clientX;
    });
    on($('present'), 'touchend', function (ev) {
      if (touchX === null) return;
      var t = ev.changedTouches && ev.changedTouches[0];
      if (t) {
        var dx = t.clientX - touchX;
        if (Math.abs(dx) > 45) stepPresent(dx < 0 ? 1 : -1);
      }
      touchX = null;
    });

    render();
  }

  init();
}());
