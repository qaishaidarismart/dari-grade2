/* دری صنف دوم — reader app. All local: lessons.js + audio/*.mp3. No network needed. */
(function () {
  'use strict';

  var $ = function (id) { return document.getElementById(id); };
  var audioEl = $('audio');
  var current = null;      // lesson number (1..56) or extra id string
  var isExtra = false;
  var playing = false;

  function fa(n) {
    return String(n).replace(/\d/g, function (d) { return '۰۱۲۳۴۵۶۷۸۹'[+d]; });
  }
  function fmtTime(s) {
    if (!isFinite(s)) return '۰:۰۰';
    var m = Math.floor(s / 60), sec = Math.floor(s % 60);
    return fa(m) + ':' + fa(String(sec).padStart(2, '0'));
  }
  function mp3(n) {
    return 'audio/lesson-' + String(n).padStart(2, '0') + '.mp3';
  }
  function pagesLabel(pages) {
    if (!pages || !pages.length) return '';
    return pages.length === 1
      ? 'صفحهٔ کتاب: ' + fa(pages[0])
      : 'صفحه‌های کتاب: ' + fa(pages[0]) + ' تا ' + fa(pages[pages.length - 1]);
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
      '<span class="t"><span class="title">درس ' + fa(L.number) + ' — ' + L.title + badges + '</span><br>' +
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
      '<span class="t"><span class="title">' + E.title + '<span class="badge noaudio">بدون صدا</span></span><br>' +
      '<span class="meta">' + E.note + '</span></span>' +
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

  /* ---------------- reader ---------------- */
  function showView(which) {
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
  }

  function openLesson(n) {
    var L = LESSONS[n - 1];
    if (!L) return;
    stopAudio();
    current = n; isExtra = false;
    try { localStorage.setItem('dari-g2-last', String(n)); } catch (e) {}

    $('reader-num').textContent = fa(n);
    $('reader-title').textContent = 'درس ' + fa(n) + ' — ' + L.title;
    $('reader-pages').textContent = pagesLabel(L.pages);
    $('progress').textContent = 'درس ' + fa(n) + ' از ' + fa(LESSONS.length);

    var g = $('reader-goal');
    if (L.goal) {
      g.hidden = false;
      $('reader-goal-text').textContent = L.goal;
    } else g.hidden = true;

    var q = $('reader-questions');
    if (L.questions && L.questions.length) {
      q.hidden = false;
      var ul = $('reader-questions-list');
      ul.innerHTML = '';
      L.questions.forEach(function (qq) {
        var li = document.createElement('li');
        li.textContent = qq;
        ul.appendChild(li);
      });
    } else q.hidden = true;

    var p = $('reader-passage');
    p.className = 'passage' + (L.is_poem ? ' poem' : '');
    if (L.is_alphabet) {
      p.className = 'passage';
      var grid = document.createElement('div');
      grid.className = 'alphabet-grid';
      L.passage_lines.forEach(function (line) {
        var parts = line.split('،');
        var cell = document.createElement('div');
        cell.className = 'alpha-cell';
        var letter = document.createElement('b');
        letter.textContent = (parts[0] || '').trim();
        var word = document.createElement('span');
        word.textContent = (parts[1] || '').trim();
        cell.appendChild(letter);
        cell.appendChild(word);
        grid.appendChild(cell);
      });
      p.innerHTML = '';
      p.appendChild(grid);
    } else {
      p.textContent = L.passage;
    }

    var au = $('reader-author');
    if (L.author) { au.hidden = false; au.textContent = '— ' + L.author; }
    else au.hidden = true;

    $('reader-extra-note').hidden = true;
    $('audio-box').style.display = '';
    $('audio-error').hidden = true;
    audioEl.src = mp3(n);
    audioEl.load();

    $('prev-btn').disabled = n <= 1;
    $('next-btn').disabled = n >= LESSONS.length;

    showView('reader');
  }

  function openExtra(id) {
    var E = null;
    EXTRAS.forEach(function (x) { if (x.id === id) E = x; });
    if (!E) return;
    stopAudio();
    current = id; isExtra = true;

    $('reader-num').textContent = '♪';
    $('reader-title').textContent = E.title;
    $('reader-pages').textContent = '';
    $('progress').textContent = 'از کتاب';
    $('reader-goal').hidden = true;
    $('reader-questions').hidden = true;

    var p = $('reader-passage');
    p.className = 'passage poem';
    p.textContent = E.text;
    $('reader-author').hidden = true;

    var note = $('reader-extra-note');
    note.hidden = false;
    note.textContent = 'این بخش فقط متن است و صدا ندارد — ' + E.note + '.';
    $('audio-box').style.display = 'none';
    $('audio-error').hidden = true;

    $('prev-btn').disabled = true;
    $('next-btn').disabled = true;

    showView('reader');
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
  audioEl.addEventListener('ended', function () { setPlaying(false); $('seek').value = 0; });
  audioEl.addEventListener('loadedmetadata', function () {
    $('time-total').textContent = fmtTime(audioEl.duration);
  });
  audioEl.addEventListener('timeupdate', function () {
    if (audioEl.duration) {
      $('seek').value = (audioEl.currentTime / audioEl.duration) * 100;
    }
    $('time-now').textContent = fmtTime(audioEl.currentTime);
  });
  audioEl.addEventListener('error', function () {
    if (audioEl.getAttribute('src')) $('audio-error').hidden = false;
  });
  $('seek').addEventListener('input', function () {
    if (audioEl.duration) audioEl.currentTime = (this.value / 100) * audioEl.duration;
  });
  $('replay-btn').addEventListener('click', function () {
    audioEl.currentTime = 0;
    audioEl.play();
  });

  /* ---------------- nav ---------------- */
  $('back-btn').addEventListener('click', function () {
    stopAudio();
    showView('list');
    renderList($('search').value);
  });
  $('prev-btn').addEventListener('click', function () {
    if (!isExtra && current > 1) openLesson(current - 1);
  });
  $('next-btn').addEventListener('click', function () {
    if (!isExtra && current < LESSONS.length) openLesson(current + 1);
  });
  $('search').addEventListener('input', function () { renderList(this.value); });
  document.addEventListener('keydown', function (e) {
    if ($('view-reader').hidden) return;
    if (e.code === 'Space' && document.activeElement.tagName !== 'INPUT') {
      e.preventDefault();
      $('play-btn').click();
    }
    if (e.key === 'ArrowLeft' && !isExtra) $('next-btn').click();
    if (e.key === 'ArrowRight' && !isExtra) $('prev-btn').click();
  });

  renderList('');
})();
