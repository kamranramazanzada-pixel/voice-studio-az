/*
 * Voice Studio — MAIN-world bridge (runs in the page's own JS context at document_start)
 * --------------------------------------------------------------------------------------
 * YouTube requires a "proof of origin" token for caption downloads, and its InnerTube
 * endpoints reject requests coming from outside the page. Instead of trying to forge
 * those requests, this script lets YouTube make them and simply observes the answers:
 *
 *   - it taps window.fetch / XMLHttpRequest to read /youtubei/v1/get_panel (the transcript
 *     panel data) and /api/timedtext responses;
 *   - when the content script asks for the transcript, it clicks the page's own
 *     "Show transcript" button, waits for the captured response and closes the panel again.
 *
 * It also answers metadata requests (video id, title, duration, caption tracks).
 */
(function () {
  'use strict';

  if (window.__voiceStudioInjected) return;
  window.__voiceStudioInjected = true;

  const IN = 'vs-content';
  const OUT = 'vs-injected';
  const CAPTURE_TTL = 5 * 60 * 1000;

  let captured = null; // { key, segments, source, at }
  const waiters = [];

  /* ---------------- small utilities ---------------- */

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  function dbg() {
    try {
      if (window.__voiceStudioVerbose) console.debug.apply(console, ['[VoiceStudio:injected]'].concat(Array.prototype.slice.call(arguments)));
    } catch (e) { /* ignore */ }
  }

  function post(msg) {
    try {
      // NOTE: "source" must be set LAST — result objects carry their own `source`
      // ("panel" / "timedtext") and must not overwrite the bridge marker.
      window.postMessage(Object.assign({}, msg, { __vs: true, source: OUT }), '*');
    } catch (e) { /* ignore */ }
  }

  function currentVideoId() {
    try {
      const p = document.querySelector('#movie_player');
      if (p && p.getVideoData) {
        const vd = p.getVideoData();
        if (vd && vd.video_id) return vd.video_id;
      }
    } catch (e) { /* ignore */ }
    try { return new URL(location.href).searchParams.get('v') || null; } catch (e) { return null; }
  }

  function getDuration() {
    try {
      const p = document.querySelector('#movie_player');
      if (p && p.getDuration) {
        const d = Number(p.getDuration());
        if (isFinite(d) && d > 0) return d;
      }
    } catch (e) { /* ignore */ }
    const v = document.querySelector('video');
    if (v && isFinite(v.duration) && v.duration > 0) return v.duration;
    return 0;
  }

  function findAll(obj, key, acc, depth) {
    acc = acc || [];
    depth = depth || 0;
    if (!obj || typeof obj !== 'object' || depth > 40 || acc.length > 6000) return acc;
    if (Array.isArray(obj)) {
      for (let i = 0; i < obj.length; i++) findAll(obj[i], key, acc, depth + 1);
      return acc;
    }
    if (Object.prototype.hasOwnProperty.call(obj, key)) acc.push(obj[key]);
    for (const k in obj) {
      const v = obj[k];
      if (v && typeof v === 'object') findAll(v, key, acc, depth + 1);
    }
    return acc;
  }

  function runsText(node) {
    if (!node) return '';
    if (typeof node === 'string') return node;
    if (typeof node.simpleText === 'string') return node.simpleText;
    if (Array.isArray(node.runs)) return node.runs.map((r) => (r && r.text) || '').join('');
    return '';
  }

  function parseTimestamp(ts) {
    if (ts == null) return null;
    const parts = String(ts).trim().split(':').map((x) => Number(x));
    if (!parts.length || parts.some((n) => !isFinite(n))) return null;
    let s = 0;
    for (const p of parts) s = s * 60 + p;
    return s;
  }

  function normalizeSegments(arr) {
    const clean = (arr || [])
      .filter((x) => x && isFinite(x.start) && x.start >= 0 && x.text && String(x.text).trim())
      .map((x) => ({ start: Number(x.start), end: Number(x.end) || 0, text: String(x.text).replace(/\s+/g, ' ').trim() }))
      .sort((a, b) => a.start - b.start);

    const out = [];
    for (const it of clean) {
      const prev = out[out.length - 1];
      if (prev && Math.abs(prev.start - it.start) < 0.05) {
        if (it.text.length > prev.text.length) {
          prev.text = it.text;
          if (it.end > prev.end) prev.end = it.end;
        }
        continue;
      }
      out.push({ start: it.start, end: it.end, text: it.text });
    }

    const dur = getDuration();
    for (let i = 0; i < out.length; i++) {
      const cur = out[i];
      const next = out[i + 1];
      if (!cur.end || cur.end <= cur.start) {
        const est = cur.start + Math.max(2.5, cur.text.length / 12);
        cur.end = next && next.start > cur.start ? next.start : (dur > cur.start ? Math.min(dur, Math.max(est, cur.start + 1)) : est);
      } else if (next && cur.end > next.start) {
        cur.end = next.start;
      }
      if (cur.end <= cur.start) cur.end = cur.start + 0.5;
    }
    return out;
  }

  /* ---------------- response parsers ---------------- */

  function parseTranscriptJson(json) {
    if (!json || typeof json !== 'object') return [];
    let renderers = [];
    try { renderers = findAll(json, 'transcriptSegmentRenderer'); } catch (e) { renderers = []; }
    if (renderers && renderers.length) {
      const arr = [];
      for (const r of renderers) {
        if (!r || typeof r !== 'object') continue;
        const s = Number(r.startMs) / 1000;
        let e = Number(r.endMs) / 1000;
        let text = '';
        if (r.snippet) text = runsText(r.snippet);
        if (!text && r.text) text = runsText(r);
        if (text && text.trim()) arr.push({ start: s, end: isFinite(e) ? e : 0, text: text.trim() });
      }
      if (arr.length) return normalizeSegments(arr);
    }
    let views = [];
    try { views = findAll(json, 'transcriptSegmentViewModel'); } catch (e) { views = []; }
    if (views && views.length) {
      const arr = [];
      for (const v of views) {
        if (!v || typeof v !== 'object') continue;
        const s = parseTimestamp(v.timestamp);
        const text = runsText(v);
        if (s == null || !text || !text.trim()) continue;
        arr.push({ start: s, end: 0, text: text.trim() });
      }
      if (arr.length) return normalizeSegments(arr);
    }
    return [];
  }

  function parseTimedtext(text) {
    const t = String(text || '').trim();
    if (!t) return [];
    if (t.charAt(0) === '{') {
      try {
        const j = JSON.parse(t);
        const arr = [];
        for (const e of j.events || []) {
          if (!e || !Array.isArray(e.segs)) continue;
          const txt = e.segs.map((s) => (s && s.utf8) || '').join('').replace(/\n+/g, ' ').trim();
          if (!txt) continue;
          const s = (Number(e.tStartMs) || 0) / 1000;
          const d = (Number(e.dDurationMs) || 0) / 1000;
          arr.push({ start: s, end: d > 0 ? s + d : 0, text: txt });
        }
        return normalizeSegments(arr);
      } catch (e) { return []; }
    }
    try {
      const doc = new DOMParser().parseFromString(t, 'text/xml');
      const nodes = Array.from(doc.querySelectorAll('text, p'));
      const arr = [];
      for (const node of nodes) {
        let s, d;
        if (node.tagName.toLowerCase() === 'text') {
          s = parseFloat(node.getAttribute('start'));
          d = parseFloat(node.getAttribute('dur'));
        } else {
          s = parseFloat(node.getAttribute('t')) / 1000;
          d = parseFloat(node.getAttribute('d')) / 1000;
        }
        const txt = (node.textContent || '').replace(/\s+/g, ' ').trim();
        if (!txt || !isFinite(s)) continue;
        arr.push({ start: s, end: isFinite(d) && d > 0 ? s + d : 0, text: txt });
      }
      return normalizeSegments(arr);
    } catch (e) { return []; }
  }

  /* ---------------- capture hooks ---------------- */

  function getCurrentTrack() {
    try {
      const p = document.querySelector('#movie_player');
      if (p && p.getOption) {
        const t = p.getOption('captions', 'track');
        if (t && t.languageCode) return { lang: t.languageCode, kind: t.kind || '' };
      }
    } catch (e) { /* ignore */ }
    return { lang: '', kind: '' };
  }

  function urlParam(url, name) {
    try {
      const u = new URL(url, location.origin);
      return u.searchParams.get(name) || '';
    } catch (e) { return ''; }
  }

  function handleCaptured(url, text) {
    try {
      if (!text || !text.trim()) return;
      let segments = null;
      let source = '';
      let lang = '';
      let kind = '';
      if (/\/youtubei\/v1\/(get_panel|get_transcript)/.test(url)) {
        if (text.trim().charAt(0) !== '{') return;
        const json = JSON.parse(text);
        if (json && json.error) { dbg('panel response has error', url); return; }
        segments = parseTranscriptJson(json);
        source = 'panel';
        const cur = getCurrentTrack();
        lang = cur.lang;
        kind = cur.kind;
        dbg('get_panel captured, segments =', segments.length, 'video =', currentVideoId());
      } else if (/\/api\/timedtext/.test(url)) {
        // ignore captions fetched for ads / other videos
        const v = urlParam(url, 'v');
        if (v && v !== currentVideoId()) return;
        segments = parseTimedtext(text);
        source = 'timedtext';
        lang = urlParam(url, 'lang');
        kind = urlParam(url, 'kind');
        dbg('timedtext captured, segments =', segments.length, 'video =', currentVideoId(), 'lang =', lang, kind);
      } else {
        return;
      }
      if (!segments || !segments.length) return;
      // never let a tiny capture (ad / partial) replace a much richer transcript for the same video
      if (captured && captured.key === currentVideoId() && captured.segments.length > 30 && segments.length < captured.segments.length * 0.5) {
        dbg('ignoring smaller capture', segments.length, 'vs existing', captured.segments.length);
        return;
      }
      captured = { key: currentVideoId(), segments, source, lang, kind, at: Date.now() };
      notifyWaiters();
      post({ type: 'transcript-captured', key: captured.key, segments, source });
    } catch (e) { /* ignore malformed payloads */ }
  }

  function notifyWaiters() {
    while (waiters.length) {
      const w = waiters.shift();
      if (w && !w.done) {
        w.done = true;
        clearTimeout(w.timer);
        w.resolve(captured);
      }
    }
  }

  function addWaiter(timeoutMs) {
    return new Promise((resolve) => {
      const w = { done: false, resolve, timer: 0 };
      w.timer = setTimeout(() => {
        if (w.done) return;
        w.done = true;
        const i = waiters.indexOf(w);
        if (i >= 0) waiters.splice(i, 1);
        resolve(null);
      }, timeoutMs);
      waiters.push(w);
    });
  }

  const INTERESTING = /\/youtubei\/v1\/(get_panel|get_transcript)\b|\/api\/timedtext\b/;

  function urlOf(input) {
    if (typeof input === 'string') return input;
    if (input && typeof input.url === 'string') return input.url;
    return '';
  }

  try {
    const origFetch = window.fetch;
    if (typeof origFetch === 'function') {
      window.fetch = function (input, init) {
        const promise = origFetch.apply(this, arguments);
        try {
          const url = urlOf(input);
          if (url && INTERESTING.test(url)) {
            promise.then((res) => {
              try {
                if (res && res.ok) res.clone().text().then((t) => handleCaptured(url, t)).catch(() => {});
              } catch (e) { /* ignore */ }
            }).catch(() => {});
          }
        } catch (e) { /* ignore */ }
        return promise;
      };
    }
  } catch (e) { /* ignore */ }

  try {
    const XHR = XMLHttpRequest.prototype;
    const origOpen = XHR.open;
    const origSend = XHR.send;
    XHR.open = function (method, url) {
      try { this.__vsUrl = typeof url === 'string' ? url : String(url || ''); } catch (e) { /* ignore */ }
      return origOpen.apply(this, arguments);
    };
    XHR.send = function () {
      try {
        if (this.__vsUrl && INTERESTING.test(this.__vsUrl)) {
          this.addEventListener('load', () => {
            try {
              if (this.status >= 200 && this.status < 300) {
                const type = this.responseType;
                if (type === '' || type === 'text') handleCaptured(this.__vsUrl, this.responseText);
                else if (type === 'json' && this.response) handleCaptured(this.__vsUrl, JSON.stringify(this.response));
              }
            } catch (e) { /* ignore */ }
          });
        }
      } catch (e) { /* ignore */ }
      return origSend.apply(this, arguments);
    };
  } catch (e) { /* ignore */ }

  /* ---------------- metadata ---------------- */

  function getMeta() {
    let vd = null;
    try {
      const p = document.querySelector('#movie_player');
      if (p && p.getVideoData) vd = p.getVideoData();
    } catch (e) { /* ignore */ }

    let pr = null;
    try { pr = window.ytInitialPlayerResponse || null; } catch (e) { pr = null; }
    const prVid = pr && pr.videoDetails && pr.videoDetails.videoId;
    const urlVid = currentVideoId();
    const vid = (vd && vd.video_id) || urlVid || prVid || null;

    let tracks = [];
    if (pr && prVid && prVid === vid && pr.captions) {
      try {
        tracks = (pr.captions.playerCaptionsTracklistRenderer.captionTracks || []).map((t) => ({
          lang: t.languageCode || '',
          kind: t.kind || '',
          name: runsText(t.name) || t.languageCode || '',
        }));
      } catch (e) { tracks = []; }
    }
    if (!tracks.length) {
      try {
        const p = document.querySelector('#movie_player');
        const list = (p && p.getOption && p.getOption('captions', 'tracklist')) || [];
        tracks = list.map((t) => ({
          lang: t.languageCode || '',
          kind: t.kind || '',
          name: t.displayName || t.languageName || t.languageCode || '',
        }));
      } catch (e) { tracks = []; }
    }

    const duration =
      (pr && prVid === vid && pr.videoDetails && Number(pr.videoDetails.lengthSeconds)) ||
      (vd && Number(vd.lengthSeconds)) || getDuration() || 0;

    const defaultLang = (pr && prVid === vid && pr.videoDetails && pr.videoDetails.defaultAudioLanguage) || '';
    const cur = getCurrentTrack();

    // live broadcast detection (YouTube Live, live premieres, 24/7 streams)
    let isLive = false;
    try {
      if (pr && prVid === vid && pr.videoDetails && pr.videoDetails.isLive === true) isLive = true;
      if (vd && vd.isLive === true) isLive = true;
      const player = document.querySelector('#movie_player');
      if (player && player.classList && (player.classList.contains('ytp-live') || player.querySelector('.ytp-live'))) isLive = true;
      if (document.querySelector('.ytp-live')) isLive = true;
      const vEl = document.querySelector('video.html5-main-video') || document.querySelector('#movie_player video');
      // NB: NaN duration (metadata not loaded / ad playing) is NOT a live signal — only Infinity is.
      if (vEl && vEl.duration === Infinity) isLive = true;
    } catch (e) { /* ignore */ }

    return {
      isLive,
      videoId: vid,
      title: (vd && vd.title) || (pr && pr.videoDetails && pr.videoDetails.title) || document.title.replace(/\s*-\s*YouTube\s*$/, ''),
      author: (vd && vd.author) || (pr && pr.videoDetails && pr.videoDetails.author) || '',
      duration: isFinite(duration) ? duration : 0,
      defaultLang,
      currentLang: cur.lang,
      currentKind: cur.kind,
      tracks,
      hasCaptions: tracks.length > 0,
      href: location.href,
    };
  }

  /* ---------------- transcript triggering ---------------- */

  function findTranscriptButton() {
    try {
      const direct = document.querySelector('ytd-video-description-transcript-section-renderer button');
      if (direct) return direct;
    } catch (e) { /* ignore */ }
    const scope = document.querySelector('ytd-watch-metadata') || document;
    let cands = [];
    try { cands = Array.from(scope.querySelectorAll('button, yt-button-shape button, tp-yt-paper-button, a')); } catch (e) { cands = []; }
    for (const b of cands) {
      try {
        if (b.closest('#movie_player')) continue;
        const t = ((b.getAttribute('aria-label') || '') + ' ' + (b.textContent || '')).replace(/\s+/g, ' ').trim();
        if (/transkript|transcript|транскрипт|стенограмма|字幕|자막|ถอด/i.test(t)) return b;
      } catch (e) { /* ignore */ }
    }
    return null;
  }

  function findExpandButton() {
    const sels = [
      'ytd-watch-metadata #description-inline-expander #expand',
      'ytd-watch-metadata tp-yt-paper-button#expand',
      '#description-inline-expander #expand',
      'ytd-text-inline-expander #expand',
      'ytd-watch-metadata #description #expand',
    ];
    for (const s of sels) {
      try {
        const el = document.querySelector(s);
        if (el) return el;
      } catch (e) { /* ignore */ }
    }
    return null;
  }

  function closeTranscriptPanel() {
    try {
      const panel = document.querySelector('ytd-engagement-panel-section-list-renderer[target-id*="transcript"]');
      if (!panel) return;
      const header = panel.querySelector('#header') || panel;
      const btns = Array.from(header.querySelectorAll('button, tp-yt-paper-icon-button, yt-icon-button'));
      if (!btns.length) return;
      const labelled = btns.find((b) => /close|bağla|qapat|закрыть|关闭|閉じる|cerrar|fechar|schließen|kapat/i.test((b.getAttribute('aria-label') || '') + ' ' + (b.getAttribute('title') || '')));
      const target = labelled || btns[btns.length - 1];
      if (target) target.click();
    } catch (e) { /* ignore */ }
  }

  async function triggerTimedtext() {
    const p = document.querySelector('#movie_player');
    if (!p || !p.setOption || !p.getOption) return { ok: false, error: 'Altyazı pleyeri tapılmadı' };
    let tracks = [];
    try { tracks = p.getOption('captions', 'tracklist') || []; } catch (e) { tracks = []; }
    if (!tracks.length) return { ok: false, error: 'Bu videoda altyazı yoxdur' };
    const pref = tracks.find((t) => t.kind !== 'asr') || tracks[0];
    const waiter = addWaiter(8000);
    try {
      p.setOption('captions', 'track', { languageCode: pref.languageCode, kind: pref.kind || '' });
    } catch (e) { /* ignore */ }
    // some layouts only fetch captions when the CC button is toggled
    try {
      const cc = document.querySelector('.ytp-subtitles-button');
      if (cc && cc.getAttribute('aria-pressed') !== 'true') cc.click();
    } catch (e) { /* ignore */ }
    const res = await waiter;
    dbg('timedtext waiter done:', !!(res && res.segments && res.segments.length));
    if (res && res.segments && res.segments.length) {
      return { ok: true, segments: res.segments, source: res.source, key: res.key || currentVideoId(), lang: res.lang || '', kind: res.kind || '' };
    }
    return { ok: false, error: 'Altyazı faylı yüklənmədi' };
  }

  async function triggerTranscript(requestedVid) {
    const vid = requestedVid || currentVideoId();
    dbg('triggerTranscript', vid, 'captured?', captured ? (captured.key + ':' + captured.segments.length) : 'none', 'readyState', document.readyState);
    if (captured && captured.key === vid && captured.segments && captured.segments.length && Date.now() - captured.at < CAPTURE_TTL) {
      return { ok: true, segments: captured.segments, source: captured.source, key: vid, cached: true, lang: captured.lang || '', kind: captured.kind || '' };
    }

    let btn = findTranscriptButton();
    dbg('transcript button found:', !!btn, btn ? ((btn.textContent || '').trim().slice(0, 40)) : '');
    if (!btn) {
      const exp = findExpandButton();
      dbg('expand button found:', !!exp);
      if (exp) {
        let expanded = false;
        try { expanded = !!exp.closest('[is-expanded]'); } catch (e) { /* ignore */ }
        if (!expanded) {
          try { exp.click(); } catch (e) { /* ignore */ }
          for (let i = 0; i < 10 && !btn; i++) {
            await sleep(400);
            btn = findTranscriptButton();
          }
          dbg('after expand, button found:', !!btn);
        }
      }
    }

    if (btn) {
      const waiter = addWaiter(12000);
      try { btn.click(); } catch (e) { /* ignore */ }
      dbg('clicked transcript button, waiting for get_panel...');
      const res = await waiter;
      dbg('panel waiter done:', !!(res && res.segments && res.segments.length), res ? res.source : '');
      closeTranscriptPanel();
      if (res && res.segments && res.segments.length) {
        return { ok: true, segments: res.segments, source: res.source, key: res.key || vid, lang: res.lang || '', kind: res.kind || '' };
      }
      // panel click did not produce data — try the caption player as a fallback
      return await triggerTimedtext();
    }

    return await triggerTimedtext();
  }

  // Turns YouTube's captions (CC) on and selects a track if none is active —
  // needed for live streams, where captions drive the dubbing.
  function enableCaptions() {
    let picked = '';
    try {
      const p = document.querySelector('#movie_player');
      if (p && p.getOption && p.setOption) {
        const list = (p.getOption('captions', 'tracklist')) || [];
        const cur = p.getOption('captions', 'track') || {};
        if (!cur || !cur.languageCode) {
          const pick = list.find((t) => t && t.kind === 'asr') || list[0];
          if (pick) {
            p.setOption('captions', 'track', pick);
            picked = pick.languageCode || 'track';
          }
        }
      }
    } catch (e) { /* ignore */ }
    try {
      const btn = document.querySelector('.ytp-subtitles-button');
      if (btn && btn.getAttribute('aria-pressed') !== 'true') btn.click();
    } catch (e) { /* ignore */ }
    return { ok: true, picked };
  }

  /* ---------------- messages from the content script ---------------- */

  window.addEventListener('message', (ev) => {
    if (ev.source !== window) return;
    const d = ev.data;
    if (!d || typeof d !== 'object' || d.source !== IN) return;
    if (d.type === 'vs-get-meta') {
      post({ type: 'vs-meta-result', reqId: d.reqId, meta: getMeta() });
    } else if (d.type === 'vs-enable-captions') {
      post(Object.assign({ type: 'vs-enable-captions-result', reqId: d.reqId }, enableCaptions()));
    } else if (d.type === 'vs-get-transcript') {
      triggerTranscript(d.videoId).then((res) => {
        post(Object.assign({ type: 'vs-transcript-result', reqId: d.reqId }, res));
      }).catch((err) => {
        post({ type: 'vs-transcript-result', reqId: d.reqId, ok: false, error: (err && err.message) || String(err) });
      });
    }
  });

  // expose for debugging in the page console
  try {
    window.__voiceStudioDebug = {
      getMeta,
      enableCaptions,
      triggerTranscript,
      getCaptured: () => captured,
      clearCaptured: () => { captured = null; },
    };
  } catch (e) { /* ignore */ }
})();
