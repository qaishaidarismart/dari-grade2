/* کتاب دری عرفان v2.0.0 — page-flip book reader with autoplay,
   follow-along sentence highlight and end-of-lesson quiz.
   All local: lessons.js + durations.js + images.js + quiz.js + audio/*.mp3.
   No network needed. */
(function () {
  'use strict';

  var APP_VERSION = '2.0.0';

  var $ = function (id) { return document.getElementById(id); };
  var audioEl = $('audio');
  var bookPageEl = $('book-page');
  var current = null;      // lesson number (1..56) or extra id string
  var isExtra = false;
  var playing = false;

  var pages = [];          // book pages for the open lesson
  var pageIndex = 0;
  var currentSegs = [];    // timed segments {text,start,end} for the lesson
  var segPage = [];        // segment index -> page index
  var quizAnswers = [null, null, null];
  var followHold = false; // user flipped back to the intro page: don't yank them away
  var flipTimer = null;
  var flipToken = 0;
  var turnAudio = null;

  function fa(n) {
    return String(n).replace(/\d/g, function (d) { return '۰۱۲۳۴۵۶۷۸۹'[+d]; })
      .replace(/\./g, '٫');
  }
  function fmtTime(s) {
    if (!isFinite(s)) return '۰:۰۰';
    var m = Math.floor(s / 60), sec = Math.floor(s % 60);
    return fa(m) + ':' + fa(String(sec).padStart(2, '0'));
  }
  function esc(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function mp3(n) {
    return 'audio/lesson-' + String(n).padStart(2, '0') + '.mp3';
  }
  function pagesLabel(p) {
    if (!p || !p.length) return '';
    return p.length === 1
      ? 'صفحهٔ کتاب: ' + fa(p[0])
      : 'صفحه‌های کتاب: ' + fa(p[0]) + ' تا ' + fa(p[p.length - 1]);
  }
  function timingFor(n) {
    var t = (window.LESSON_TIMING || {})[String(n)];
    return t || { duration: 0, prefix_s: 0 };
  }
  function imagesFor(n) {
    var im = (window.LESSON_IMAGES || {})[String(n)];
    return im ? im.slice() : [];
  }

  function playTurnSound() {
    try {
      if (!turnAudio) turnAudio = new Audio('audio/page-turn.mp3');
      turnAudio.currentTime = 0;
      var pr = turnAudio.play();
      if (pr && pr.catch) pr.catch(function () {});
    } catch (e) {}
  }

  /* ---------------- list ---------------- */
  function lessonItem(L) {
    var b = document.createElement('button');
    b.className = 'lesson-item';
    b.dataset.num = L.number;
    var badges = '';
    if (L.is_poem) badges += '<span class="badge poem">شعر</span>';
    if (L.is_alphabet) badges += '<span class="badge">الفبا</span>';
    b.innerHTML =
      '<span class="num">' + fa(L.number) + '</span>' +
      '<span class="t"><span class="title">درس ' + fa(L.number) + ' — ' + esc(L.title) + badges + '</span><br>' +
      '<span class="meta">' + pagesLabel(L.pages) + ' • ' + fa(L.passage.split(/\s+/).length) + ' کلمه</span></span>' +
      '<span class="chev">‹</span>';
    b.addEventListener('click', function () { openLesson(L.number); });
    return b;
  }

  function extraItem(E) {
    var b = document.createElement('button');
    b.className = 'lesson-item';
    b.innerHTML =
      '<span class="num">♪</span>' +
      '<span class="t"><span class="title">' + esc(E.title) + '<span class="badge noaudio">بدون صدا</span></span><br>' +
      '<span class="meta">' + esc(E.note) + '</span></span>' +
      '<span class="chev">‹</span>';
    b.addEventListener('click', function () { openExtra(E.id); });
    return b;
  }

  function renderList(filter) {
    var list = $('lesson-list');
    list.innerHTML = '';
    var q = (filter || '').trim();
    var shown = 0;
    LESSONS.forEach(function (L) {
      if (q && (L.title + ' درس ' + L.number).indexOf(q) === -1 &&
          ('درس ' + fa(L.number)).indexOf(q) === -1) return;
      list.appendChild(lessonItem(L));
      shown++;
    });
    $('lesson-count').textContent = q ? fa(shown) + ' درس پیدا شد از ' + fa(LESSONS.length) : fa(LESSONS.length);
    if (!q) {
      var ex = $('extras-list');
      ex.innerHTML = '';
      EXTRAS.forEach(function (E) { ex.appendChild(extraItem(E)); });
    } else {
      $('extras-list').innerHTML = '';
    }
    updateResume();
  }

  function updateResume() {
    var last = null;
    try { last = localStorage.getItem('dari-g2-last'); } catch (e) {}
    var row = $('resume-row');
    if (last && +last >= 1 && +last <= LESSONS.length) {
      row.hidden = false;
      $('resume-btn').textContent = '▶ ادامهٔ درس ' + fa(last) + ' — ' +
        LESSONS[+last - 1].title;
      $('resume-btn').onclick = function () { openLesson(+last); };
    } else {
      row.hidden = true;
    }
  }

  /* ---------------- book pages ---------------- */
  function buildPages(L) {
    var n = L.number;
    currentSegs = SEGMENTS.buildSegments(L, timingFor(n));
    segPage = [];
    var passagePages = [];
    var imgs = imagesFor(n);

    if (L.is_alphabet) {
      // One page: the whole letter grid (25 pairs).
      var all = [];
      currentSegs.forEach(function (s, i) { all.push(i); });
      passagePages.push({ kind: 'alphabet', segIdxs: all, images: imgs });
    } else {
      // Paginate sentences: a few sentences per page.
      var maxChars = 400;
      var maxSegs = L.is_poem ? 6 : 4;
      var cur = { kind: 'passage', segIdxs: [], chars: 0 };
      currentSegs.forEach(function (s, i) {
        if (cur.segIdxs.length &&
            (cur.chars + s.text.length > maxChars || cur.segIdxs.length >= maxSegs)) {
          passagePages.push(cur);
          cur = { kind: 'passage', segIdxs: [], chars: 0 };
        }
        cur.segIdxs.push(i);
        cur.chars += s.text.length;
      });
      if (cur.segIdxs.length) passagePages.push(cur);
      // Spread images over the passage pages (first image first page, ...).
      passagePages.forEach(function (p) { p.images = []; });
      imgs.forEach(function (f, i) {
        var pi = passagePages.length > 1
          ? Math.min(passagePages.length - 1, Math.floor(i * passagePages.length / imgs.length))
          : 0;
        passagePages[pi].images.push(f);
      });
    }
    passagePages.forEach(function (p, pi) {
      p.pageNo = pi + 1; // 1-based among passage pages
      p.isLastPassage = pi === passagePages.length - 1;
      p.segIdxs.forEach(function (si) { segPage[si] = pi + 1; }); // +1: intro is page 0
    });

    var built = [{ kind: 'intro' }].concat(passagePages);
    built.push({ kind: 'quiz' });
    return built;
  }

  function imageHtml(f, n) {
    return '<figure class="lesson-img"><img src="images/' + esc(f) +
      '" alt="تصویر درس ' + fa(n) + '" loading="lazy">' +
      '<figcaption>تصویر از کتاب</figcaption></figure>';
  }

  function passageHtml(L, page) {
    var cls = 'passage' + (L.is_poem ? ' poem' : '');
    var html = '<div class="' + cls + '">';
    page.segIdxs.forEach(function (si) {
      var s = currentSegs[si];
      if (L.is_poem) {
        html += '<span class="sent verse" data-seg="' + si + '">' + esc(s.text) + '</span>';
      } else {
        html += '<span class="sent" data-seg="' + si + '">' + esc(s.text) + '</span> ';
      }
    });
    html += '</div>';
    return html;
  }

  function alphabetHtml(L, page) {
    var html = '<div class="alphabet-grid">';
    page.segIdxs.forEach(function (si) {
      var parts = currentSegs[si].text.split('،');
      var letter = (parts[0] || '').trim();
      var word = (parts[1] || '').trim();
      html += '<button class="alpha-cell sent" data-seg="' + si + '"><b>' +
        esc(letter) + '</b><span>' + esc(word) + '</span></button>';
    });
    html += '</div>';
    return html;
  }

  function quizScoreParts() {
    var L = LESSONS[current - 1];
    var qs = (window.QUIZ || {})[String(L.number)] || [];
    var score = 0;
    quizAnswers.forEach(function (a, i) { if (qs[i] && a === qs[i].answer) score++; });
    var msg;
    if (score === 3) msg = 'آفرین! همه را درست جواب دادی. 🎉';
    else if (score === 2) msg = 'خوب است! یک بار دیگر درس را بخوان.';
    else msg = 'اشکالی ندارد! درس را دوباره با صدا بخوان و کوشش کن.';
    return { score: score, html: fa(score) + ' از ' + fa(3) + '، آفرین!<p>' + esc(msg) + '</p>' };
  }

  function quizHtml(L) {
    var qs = (window.QUIZ || {})[String(L.number)] || [];
    var allAnswered = quizAnswers[0] !== null && quizAnswers[1] !== null && quizAnswers[2] !== null;
    var html = '<div class="quiz-box"><h3>آزمون درس ' + fa(L.number) + '</h3>' +
      '<p class="quiz-hint">به هر پرسش جواب بده؛ جواب درست سبز می‌شود.</p>';
    qs.forEach(function (item, qi) {
      var answered = quizAnswers[qi] !== null;
      html += '<div class="quiz-q" data-q="' + qi + '">' +
        '<p class="quiz-qtext">' + fa(qi + 1) + '. ' + esc(item.q) + '</p><div class="quiz-opts">';
      item.options.forEach(function (opt, oi) {
        var cls = 'quiz-opt';
        if (answered) {
          if (oi === item.answer) cls += ' correct';
          else if (oi === quizAnswers[qi]) cls += ' wrong';
          else cls += ' dim';
        }
        html += '<button class="' + cls + '" data-q="' + qi + '" data-o="' + oi + '"' +
          (answered ? ' disabled' : '') + '>' + esc(opt) + '</button>';
      });
      html += '</div>';
      if (answered) {
        if (quizAnswers[qi] === item.answer) {
          html += '<p class="quiz-feedback ok">✓ آفرین! درست است.</p>';
        } else {
          html += '<p class="quiz-feedback no">✗ جواب درست: ' + esc(item.options[item.answer]) + '</p>';
        }
      } else {
        html += '<p class="quiz-feedback" hidden></p>';
      }
      html += '</div>';
    });
    var sp = allAnswered ? quizScoreParts() : null;
    html += '<div class="quiz-score" id="quiz-score"' + (sp ? '' : ' hidden') + '>' +
      (sp ? sp.html : '') + '</div>' +
      '<button class="btn btn-nav quiz-back" id="quiz-back-btn">بازگشت به فهرست</button></div>';
    return html;
  }

  function renderPageContent(idx) {
    var L = LESSONS[current - 1];
    var page = pages[idx];
    var html = '';
    if (page.kind === 'intro') {
      if (L.goal) {
        html += '<div class="goal-box"><strong>🎯 هدف درس:</strong> ' + esc(L.goal) + '</div>';
      }
      if (L.questions && L.questions.length) {
        html += '<div class="questions-box"><strong>💭 پیش از خواندن، فکر کن:</strong><ul>';
        L.questions.forEach(function (qq) { html += '<li>' + esc(qq) + '</li>'; });
        html += '</ul></div>';
      }
      html += '<p class="page-hint">برای خواندن درس، ورق بزن و به صدا گوش بده.<br>' +
        'صدا خودش شروع می‌شود؛ جمله‌ای که خوانده می‌شود، زرد می‌شود.</p>';
    } else if (page.kind === 'passage') {
      (page.images || []).forEach(function (f) { html += imageHtml(f, L.number); });
      html += passageHtml(L, page);
      if (page.isLastPassage && L.author) {
        html += '<p class="author">— ' + esc(L.author) + '</p>';
      }
    } else if (page.kind === 'alphabet') {
      (page.images || []).forEach(function (f) { html += imageHtml(f, L.number); });
      html += alphabetHtml(L, page);
    } else if (page.kind === 'quiz') {
      html += quizHtml(L);
    } else if (page.kind === 'text') {
      var E = null;
      EXTRAS.forEach(function (x) { if (x.id === current) E = x; });
      html += '<div class="passage poem">' + esc(E ? E.text : '') + '</div>' +
        '<div class="extra-note">این بخش فقط متن است و صدا ندارد — ' +
        esc(E ? E.note : '') + '.</div>';
    }
    bookPageEl.innerHTML = html;
  }

  function updatePageControls() {
    $('page-indicator').textContent =
      'صفحۀ ' + fa(pageIndex + 1) + ' از ' + fa(pages.length);
    $('prev-page-btn').disabled = pageIndex <= 0;
    $('next-page-btn').disabled = pageIndex >= pages.length - 1;
  }

  function goToPage(idx, opts) {
    opts = opts || {};
    if (idx < 0 || idx >= pages.length) return;
    if (idx === pageIndex && !opts.force) { updatePageControls(); return; }
    var dir = opts.dir || (idx > pageIndex ? 'next' : 'prev');
    if (opts.manual) followHold = (idx === 0);
    pageIndex = idx;
    var doSwap = function () {
      renderPageContent(idx);
      updatePageControls();
      if (opts.animate !== false) {
        bookPageEl.classList.add(dir === 'next' ? 'flip-in-next' : 'flip-in-prev');
        setTimeout(function () {
          bookPageEl.classList.remove('flip-in-next', 'flip-in-prev');
        }, 300);
      }
      if (!isExtra && currentSegs.length) {
        markActive(SEGMENTS.segmentAt(currentSegs, audioEl.currentTime || 0));
      }
    };
    if (opts.animate === false) { doSwap(); return; }
    var token = ++flipToken;
    bookPageEl.classList.add(dir === 'next' ? 'flip-out-next' : 'flip-out-prev');
    if (opts.sound) playTurnSound();
    clearTimeout(flipTimer);
    flipTimer = setTimeout(function () {
      if (token !== flipToken) return;
      bookPageEl.classList.remove('flip-out-next', 'flip-out-prev');
      doSwap();
    }, 170);
  }

  /* ---------------- reader ---------------- */
  function showView(which) {
    $('view-cover').hidden = which !== 'cover';
    $('view-list').hidden = which !== 'list';
    $('view-reader').hidden = which !== 'reader';
    window.scrollTo(0, 0);
  }

  function stopAudio() {
    audioEl.pause();
    audioEl.removeAttribute('src');
    audioEl.load();
    playing = false;
    $('play-btn').textContent = '▶';
    $('play-btn').classList.remove('playing');
    $('seek').value = 0;
    $('time-now').textContent = '۰:۰۰';
    $('time-total').textContent = '۰:۰۰';
  }

  function backToList() {
    stopAudio();
    showView('list');
    renderList($('search').value);
  }

  function openLesson(n) {
    var L = LESSONS[n - 1];
    if (!L) return;
    stopAudio();
    current = n; isExtra = false;
    quizAnswers = [null, null, null];
    followHold = false;
    try { localStorage.setItem('dari-g2-last', String(n)); } catch (e) {}

    $('reader-num').textContent = fa(n);
    $('reader-title').textContent = 'درس ' + fa(n) + ' — ' + L.title;
    $('reader-pages').textContent = pagesLabel(L.pages);
    $('progress').textContent = 'درس ' + fa(n) + ' از ' + fa(LESSONS.length);

    pages = buildPages(L);
    pageIndex = 0;
    bookPageEl.classList.remove('flip-out-next', 'flip-out-prev', 'flip-in-next', 'flip-in-prev');
    renderPageContent(0);
    updatePageControls();

    $('audio-box').style.display = '';
    $('follow-hint').style.display = '';
    $('audio-error').hidden = true;
    audioEl.src = mp3(n);
    audioEl.load();

    $('prev-btn').disabled = n <= 1;
    $('next-btn').disabled = n >= LESSONS.length;

    showView('reader');
    // Autoplay: opening a lesson is a tap (user gesture), so playback is allowed.
    var pr = audioEl.play();
    if (pr && pr.catch) pr.catch(function () {
      $('audio-error').hidden = false;
    });
  }

  function openExtra(id) {
    var E = null;
    EXTRAS.forEach(function (x) { if (x.id === id) E = x; });
    if (!E) return;
    stopAudio();
    current = id; isExtra = true;
    currentSegs = []; segPage = [];

    $('reader-num').textContent = '♪';
    $('reader-title').textContent = E.title;
    $('reader-pages').textContent = '';
    $('progress').textContent = 'از کتاب';

    pages = [{ kind: 'text' }];
    pageIndex = 0;
    bookPageEl.classList.remove('flip-out-next', 'flip-out-prev', 'flip-in-next', 'flip-in-prev');
    renderPageContent(0);
    updatePageControls();

    $('audio-box').style.display = 'none';
    $('follow-hint').style.display = 'none';
    $('audio-error').hidden = true;

    $('prev-btn').disabled = true;
    $('next-btn').disabled = true;

    showView('reader');
  }

  /* ---------------- follow-along highlight ---------------- */
  function markActive(idx) {
    var spans = bookPageEl.querySelectorAll('.sent');
    for (var i = 0; i < spans.length; i++) {
      spans[i].classList.toggle('active', +spans[i].getAttribute('data-seg') === idx);
    }
    var act = bookPageEl.querySelector('.sent.active');
    if (act && act.scrollIntoView) act.scrollIntoView({ block: 'nearest' });
  }

  function updateHighlight() {
    if (isExtra || !currentSegs.length) return;
    var t = audioEl.currentTime || 0;
    var idx = SEGMENTS.segmentAt(currentSegs, t);
    var p = segPage[idx];
    var kind = pages[pageIndex] ? pages[pageIndex].kind : '';
    if (kind === 'quiz') return; // let the child finish the quiz in peace
    if (p !== undefined && p !== pageIndex) {
      if (pageIndex === 0) {
        // Intro page (goal + questions): stay here while the spoken lesson
        // title plays, then turn to the passage. If the user flipped back
        // to the intro on purpose, don't yank them away.
        if (followHold) return;
        var prefix = timingFor(current).prefix_s || 0;
        if (t < prefix + 0.5) return;
      }
      // Audio moved to another page: turn the page (silently, no swish).
      goToPage(p, { animate: false, sound: false });
    }
    markActive(idx);
  }

  function seekToSegment(i) {
    if (!currentSegs[i]) return;
    audioEl.currentTime = Math.max(0, currentSegs[i].start);
    updateHighlight();
    if (!playing) {
      var pr = audioEl.play();
      if (pr && pr.catch) pr.catch(function () {});
    }
  }

  /* ---------------- quiz ---------------- */
  function answerQuiz(optBtn) {
    var qi = +optBtn.getAttribute('data-q');
    if (quizAnswers[qi] !== null) return;
    var L = LESSONS[current - 1];
    var qs = (window.QUIZ || {})[String(L.number)] || [];
    var item = qs[qi];
    if (!item) return;
    var chosen = +optBtn.getAttribute('data-o');
    quizAnswers[qi] = chosen;
    var box = optBtn.closest('.quiz-q');
    var opts = box.querySelectorAll('.quiz-opt');
    for (var i = 0; i < opts.length; i++) {
      opts[i].disabled = true;
      if (i === item.answer) opts[i].classList.add('correct');
      else if (i === chosen) opts[i].classList.add('wrong');
      else opts[i].classList.add('dim');
    }
    var fb = box.querySelector('.quiz-feedback');
    fb.hidden = false;
    if (chosen === item.answer) {
      fb.textContent = '✓ آفرین! درست است.';
      fb.className = 'quiz-feedback ok';
    } else {
      fb.textContent = '✗ جواب درست: ' + item.options[item.answer];
      fb.className = 'quiz-feedback no';
    }
    if (quizAnswers[0] !== null && quizAnswers[1] !== null && quizAnswers[2] !== null) {
      showQuizScore();
    }
  }

  function showQuizScore() {
    var sp = quizScoreParts();
    var el = $('quiz-score');
    if (el) {
      el.hidden = false;
      el.innerHTML = sp.html;
      el.scrollIntoView({ block: 'nearest' });
    }
  }

  /* ---------------- audio ---------------- */
  function setPlaying(on) {
    playing = on;
    $('play-btn').textContent = on ? '❚❚' : '▶';
    $('play-btn').classList.toggle('playing', on);
  }

  $('play-btn').addEventListener('click', function () {
    if (!audioEl.src) return;
    if (playing) { audioEl.pause(); }
    else {
      var pr = audioEl.play();
      if (pr && pr.catch) pr.catch(function () {
        $('audio-error').hidden = false;
      });
    }
  });
  audioEl.addEventListener('play', function () { setPlaying(true); });
  audioEl.addEventListener('pause', function () { setPlaying(false); });
  audioEl.addEventListener('ended', function () {
    setPlaying(false);
    $('seek').value = 0;
    // Lesson finished: turn to the quiz page automatically.
    if (!isExtra && pages.length && pageIndex < pages.length - 1) {
      goToPage(pages.length - 1, { animate: true, sound: true, dir: 'next' });
    }
  });
  audioEl.addEventListener('loadedmetadata', function () {
    $('time-total').textContent = fmtTime(audioEl.duration);
  });
  audioEl.addEventListener('timeupdate', function () {
    if (audioEl.duration) {
      $('seek').value = (audioEl.currentTime / audioEl.duration) * 100;
    }
    $('time-now').textContent = fmtTime(audioEl.currentTime);
    updateHighlight();
  });
  audioEl.addEventListener('error', function () {
    if (audioEl.getAttribute('src')) $('audio-error').hidden = false;
  });
  $('seek').addEventListener('input', function () {
    if (audioEl.duration) audioEl.currentTime = (this.value / 100) * audioEl.duration;
    updateHighlight();
  });
  $('replay-btn').addEventListener('click', function () {
    audioEl.currentTime = 0;
    updateHighlight();
    audioEl.play();
  });

  /* ---------------- taps inside the book page ---------------- */
  bookPageEl.addEventListener('click', function (e) {
    var t = e.target;
    if (!t || !t.closest) return;
    var back = t.closest('#quiz-back-btn');
    if (back) { backToList(); return; }
    var opt = t.closest('.quiz-opt');
    if (opt) { answerQuiz(opt); return; }
    var sent = t.closest('.sent');
    if (sent && !isExtra) { seekToSegment(+sent.getAttribute('data-seg')); }
  });

  /* ---------------- nav ---------------- */
  $('back-btn').addEventListener('click', backToList);
  $('prev-btn').addEventListener('click', function () {
    if (!isExtra && current > 1) openLesson(current - 1);
  });
  $('next-btn').addEventListener('click', function () {
    if (!isExtra && current < LESSONS.length) openLesson(current + 1);
  });
  $('prev-page-btn').addEventListener('click', function () {
    goToPage(pageIndex - 1, { sound: true, dir: 'prev', manual: true });
  });
  $('next-page-btn').addEventListener('click', function () {
    goToPage(pageIndex + 1, { sound: true, dir: 'next', manual: true });
  });
  $('start-btn').addEventListener('click', function () {
    showView('list');
    renderList('');
  });
  $('search').addEventListener('input', function () { renderList(this.value); });
  document.addEventListener('keydown', function (e) {
    if ($('view-reader').hidden) return;
    var tag = document.activeElement ? document.activeElement.tagName : '';
    if (e.code === 'Space' && tag !== 'INPUT' && tag !== 'BUTTON' && tag !== 'TEXTAREA') {
      e.preventDefault();
      $('play-btn').click();
    }
    if (e.key === 'ArrowLeft') goToPage(pageIndex + 1, { sound: true, dir: 'next', manual: true });
    if (e.key === 'ArrowRight') goToPage(pageIndex - 1, { sound: true, dir: 'prev', manual: true });
  });

  $('app-version').textContent = 'نسخۀ ' + fa(APP_VERSION);
  $('cover-version').textContent = 'نسخۀ ' + fa(APP_VERSION) + ' — آفلاین و رایگان';
  showView('cover');
})();
