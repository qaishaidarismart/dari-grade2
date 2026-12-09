/* Follow-along timing for کتاب دری عرفان v2.0.0.
   Pure logic, no DOM: split a lesson passage into timed sentence segments
   and distribute the MP3 duration over them (proportional to text length).
   The spoken ordinal intro ("درس دوم، الله.") is folded into segment 1
   via timing.prefix_s, since the displayed passage does not contain it.
   Highlight timing is an estimate, not exact word alignment.
   Node-loadable for verification (window may be undefined). */
(function (root) {
  'use strict';

  function clean(s) { return String(s || '').replace(/\s+/g, ' ').trim(); }

  function splitSentences(text) {
    // Split after . ؟ ! — keeps the terminator with its sentence.
    var parts = String(text).match(/[^.!؟]+[.!؟]+|[^.!؟]+$/g) || [];
    return parts.map(clean).filter(Boolean);
  }

  function splitLong(seg) {
    // A segment longer than ~130 chars is split at ، or ؛ (natural pauses).
    if (seg.length <= 130) return [seg];
    var parts = seg.match(/[^،؛]+[،؛]?/g) || [seg];
    parts = parts.map(clean).filter(Boolean);
    if (parts.length <= 1) return [seg]; // no comma to split on: keep whole
    return parts;
  }

  function rawSegments(lesson) {
    if (lesson.is_alphabet || lesson.is_poem) {
      var lines = (lesson.passage_lines || []).map(clean).filter(Boolean);
      if (lines.length) return lines;
    }
    var segs = splitSentences(lesson.passage);
    // Verse-like passages have no sentence punctuation at all: one huge
    // segment means the book's line breaks are the real units.
    var maxLen = 0;
    segs.forEach(function (s) { if (s.length > maxLen) maxLen = s.length; });
    if (maxLen > 200 && lesson.passage_lines && lesson.passage_lines.length > 2) {
      var lines2 = lesson.passage_lines.map(clean).filter(Boolean);
      if (lines2.length) return lines2;
    }
    var out = [];
    segs.forEach(function (s) { out = out.concat(splitLong(s)); });
    return out.length ? out : [clean(lesson.passage)];
  }

  function buildSegments(lesson, timing) {
    var texts = rawSegments(lesson);
    var duration = timing && timing.duration ? +timing.duration : 0;
    var prefix = timing && timing.prefix_s ? +timing.prefix_s : 0;
    if (!duration || duration <= 0) {
      // No timing data: still return usable segments with zero times.
      return texts.map(function (t) { return { text: t, start: 0, end: 0 }; });
    }
    var total = 0;
    texts.forEach(function (t) { total += t.length; });
    if (!total) total = 1;
    var body = Math.max(0, duration - prefix);
    var segs = [];
    var cursor = prefix;
    texts.forEach(function (t, i) {
      var len = body * (t.length / total);
      // Segment 1 starts at 0: it also covers the spoken ordinal intro.
      var start = (i === 0) ? 0 : cursor;
      var end = (i === texts.length - 1) ? duration : cursor + len;
      segs.push({ text: t, start: +start.toFixed(3), end: +end.toFixed(3) });
      cursor += len;
    });
    return segs;
  }

  function segmentAt(segs, t) {
    var idx = 0;
    for (var i = 0; i < segs.length; i++) {
      if (t >= segs[i].start) idx = i;
      else break;
    }
    return idx;
  }

  var api = {
    clean: clean,
    splitSentences: splitSentences,
    rawSegments: rawSegments,
    buildSegments: buildSegments,
    segmentAt: segmentAt
  };
  if (typeof window !== 'undefined') window.SEGMENTS = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : this);
