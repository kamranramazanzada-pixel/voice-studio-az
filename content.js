/*
 * Voice Studio — content script (isolated world)
 * ----------------------------------------------------------------------------
 *  - draws the floating panel on YouTube watch pages and the AZ subtitle overlay
 *  - talks to injected.js (page world) to obtain the transcript / metadata
 *  - asks the background service worker for translations and neural TTS audio
 *  - schedules TTS playback in sync with the video (seek / pause / rate aware)
 *  - caches translations (plan) and audio blobs in IndexedDB
 */
(function () {
  'use strict';

  if (window.__voiceStudioContent) return;
  window.__voiceStudioContent = true;

  /* ------------------------------------------------------------------ */
  /* constants & state                                                   */
  /* ------------------------------------------------------------------ */

  const DEFAULTS = {
    voice: 'az-AZ-BanuNeural',
    autoTune: true,
    ttsSpeed: '0%',
    originalMode: 'duck',
    showSubtitles: true,
    engine: 'free',
    azureKey: '',
    azureRegion: '',
  };
  const VOICE_BANU = 'az-AZ-BanuNeural';
  const VOICE_BABEK = 'az-AZ-BabekNeural';
  const DUCK_LEVEL = 0.12;
  const MAX_RATE = 1.5;
  const PRELOAD = 4;
  const PLAN_VERSION = 1;
  const PLAN_PREFIX = 'plan:v' + PLAN_VERSION + ':';

  const S = {
    settings: Object.assign({}, DEFAULTS),
    videoId: null,
    meta: null,
    metaFetching: false,
    metaTries: 0,
    transcriptInfo: null,
    navToken: 0,
    panelShown: false,

    auto: null,      // per-video automatic tuning (voice + rate)
    live: null,      // live-stream state (DOM-caption dubbing)

    sessionActive: false,
    preparing: false,
    chunks: [],
    abortToken: 0,
    currentIdx: -1,
    audioEl: null,
    subtitleIdx: -1,
    lastT: 0,
    tickTimer: 0,
    rafId: 0,

    videoEl: null,
    baseVolume: 1,
    baseMuted: false,
    currentFactor: 1,
    gainModeApplied: null,
    applyingGain: false,
    gainTimer: 0,
    ourMutedActive: false,

    ui: {
      status: '',
      progress: 0,
      hint: '',
      error: '',
      btnText: 'Dublajı başlat',
      btnDisabled: false,
    },
  };

  const els = {};

  /* ------------------------------------------------------------------ */
  /* tiny helpers                                                        */
  /* ------------------------------------------------------------------ */

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const clamp = (n, a, b) => Math.max(a, Math.min(b, n));

  function getVideo() {
    return (
      document.querySelector('#movie_player video.html5-main-video') ||
      document.querySelector('#movie_player video') ||
      document.querySelector('video.html5-main-video') ||
      document.querySelector('video')
    );
  }

  function currentVideoId() {
    try {
      const u = new URL(location.href);
      if (u.pathname !== '/watch') return null;
      return u.searchParams.get('v') || null;
    } catch (e) {
      return null;
    }
  }

  function hashText(s) {
    let h = 5381;
    let h2 = 52711;
    for (let i = 0; i < s.length; i++) {
      const c = s.charCodeAt(i);
      h = ((h << 5) + h + c) >>> 0;
      h2 = ((h2 << 5) + h2 * 3 + c) >>> 0;
    }
    return h.toString(36) + '-' + h2.toString(36) + '-' + s.length;
  }

  function audioCacheKey(text, cfg) {
    return ['v1', cfg.engine || 'free', cfg.voice || '', cfg.rate || '0%', hashText(String(text || ''))].join('|');
  }

  function estimateDuration(text) {
    return Math.max(1.0, String(text || '').length / 13.5);
  }

  /* ------------------------------------------------------------------ */
  /* automatic per-video tuning ("videoya görə özün tənzimlə")            */
  /* ------------------------------------------------------------------ */

  function formatPct(pct) {
    const p = Math.round(Number(pct) || 0);
    return (p > 0 ? '+' : '') + p + '%';
  }

  function parsePct(rate) {
    const m = /^\s*([+-]?\d{1,3})\s*%/.exec(String(rate == null ? '0%' : rate));
    return m ? Number(m[1]) : 0;
  }

  const AUTO_FEMALE_WORDS = new Set([
    'woman', 'women', 'girl', 'girls', 'she', 'her', 'hers', 'mom', 'mother', 'actress', 'queen',
    'princess', 'lady', 'wife', 'daughter', 'sister', 'aunt', 'grandma', 'nurse', 'heroine',
    'xanım', 'qadın', 'qız', 'ana', 'bacı', 'müəllimə', 'aktrisa', 'şahzadə', 'pəri', 'gəlin', 'arvad',
  ]);
  const AUTO_MALE_WORDS = new Set([
    'man', 'men', 'boy', 'boys', 'he', 'him', 'his', 'dad', 'father', 'actor', 'king', 'prince',
    'gentleman', 'husband', 'son', 'brother', 'uncle', 'grandpa', 'hero',
    'kişi', 'oğlan', 'ata', 'qardaş', 'müəllim', 'aktyor', 'şah', 'cənab', 'bəy', 'ər', 'oğul',
  ]);

  function guessVoiceFromText(text) {
    const tokens = String(text || '').toLowerCase().split(/[^\p{L}]+/u).filter(Boolean);
    let fem = 0;
    let masc = 0;
    for (const t of tokens) {
      if (AUTO_FEMALE_WORDS.has(t)) fem++;
      else if (AUTO_MALE_WORDS.has(t)) masc++;
    }
    return { voice: masc > fem ? VOICE_BABEK : VOICE_BANU, fem, masc };
  }

  // Estimates how fast the neural voice has to speak to fit the original speech
  // windows and picks a voice (Banu/Babek) from the video's wording. Deterministic.
  function computeAutoTune(chunks, meta) {
    const list = Array.isArray(chunks) ? chunks : [];
    const ratios = [];
    for (const c of list) {
      const win = Math.max(0, Number(c.end) - Number(c.start));
      if (win < 0.7) continue;
      const dst = String(c.dst || c.src || '');
      if (dst.length < 8) continue;
      ratios.push(estimateDuration(dst) / win);
    }
    let pct = 0;
    let ratio = 1;
    if (ratios.length >= 3) {
      ratios.sort((a, b) => a - b);
      ratio = ratios[Math.min(ratios.length - 1, Math.floor(ratios.length * 0.6))];
      ratio = clamp(ratio * 0.9, 0.85, 1.25);
      pct = Math.round((ratio - 1) * 20) * 5;
      pct = clamp(pct, -15, 25);
    }
    const sample = ((meta && meta.title) || '') + ' ' + list.slice(0, 40).map((c) => c.src || '').join(' ');
    const g = guessVoiceFromText(sample);
    return {
      voice: g.voice,
      rate: formatPct(pct),
      pct,
      ratio: Math.round(ratio * 100) / 100,
      fem: g.fem,
      masc: g.masc,
    };
  }

  function effectiveVoice() {
    if (S.settings.voice === 'auto') return (S.auto && S.auto.voice) || VOICE_BANU;
    return S.settings.voice === VOICE_BABEK ? VOICE_BABEK : VOICE_BANU;
  }

  function effectiveRate() {
    if (S.settings.autoTune) return (S.auto && S.auto.rate) || '0%';
    return S.settings.ttsSpeed || '0%';
  }

  function autoSummary() {
    const s = S.settings;
    const a = S.auto;
    const bits = [];
    if (s.voice === 'auto' && a) {
      bits.push('Səs avtomatik: ' + (a.voice === VOICE_BABEK ? 'Babek (kişi)' : 'Banu (qadın)'));
    }
    if (s.autoTune && a) bits.push('Avtomatik sürət: ' + (a.rate || '0%'));
    return bits.join(' · ');
  }

  function base64ToBlob(b64, mime) {
    const bin = atob(b64);
    const len = bin.length;
    const bytes = new Uint8Array(len);
    for (let i = 0; i < len; i++) bytes[i] = bin.charCodeAt(i);
    return new Blob([bytes], { type: mime || 'audio/mpeg' });
  }

  /* ------------------------------------------------------------------ */
  /* IndexedDB cache (audio blobs + translated plans)                    */
  /* ------------------------------------------------------------------ */

  let dbPromise = null;

  function openDb() {
    if (!dbPromise) {
      dbPromise = new Promise((resolve, reject) => {
        let req;
        try {
          req = indexedDB.open('voice-studio-db', 1);
        } catch (e) {
          reject(e);
          return;
        }
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains('audio')) db.createObjectStore('audio');
          if (!db.objectStoreNames.contains('plans')) db.createObjectStore('plans');
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
    }
    return dbPromise;
  }

  async function idbGet(store, key) {
    try {
      const db = await openDb();
      return await new Promise((resolve) => {
        const tx = db.transaction(store, 'readonly');
        const rq = tx.objectStore(store).get(key);
        rq.onsuccess = () => resolve(rq.result || null);
        rq.onerror = () => resolve(null);
      });
    } catch (e) {
      return null;
    }
  }

  async function idbPut(store, key, value) {
    try {
      const db = await openDb();
      await new Promise((resolve, reject) => {
        const tx = db.transaction(store, 'readwrite');
        tx.objectStore(store).put(value, key);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error);
      });
      return true;
    } catch (e) {
      return false;
    }
  }

  async function idbClear(store) {
    try {
      const db = await openDb();
      await new Promise((resolve) => {
        const tx = db.transaction(store, 'readwrite');
        tx.objectStore(store).clear();
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
        tx.onabort = () => resolve();
      });
    } catch (e) { /* ignore */ }
  }

  async function loadPlan(vid) {
    const p = await idbGet('plans', PLAN_PREFIX + vid);
    if (!p || !Array.isArray(p.chunks) || !p.chunks.length) return null;
    const ok = p.chunks.every((c) => c && isFinite(c.start) && isFinite(c.end) && typeof c.src === 'string' && typeof c.dst === 'string' && c.dst);
    return ok ? p : null;
  }

  function savePlan(vid, plan) {
    idbPut('plans', PLAN_PREFIX + vid, plan).catch(() => {});
  }

  /* ------------------------------------------------------------------ */
  /* page bridge (injected.js <-> content.js)                            */
  /* ------------------------------------------------------------------ */

  let reqSeq = 0;
  const pendingReqs = new Map();

  window.addEventListener('message', (ev) => {
    if (ev.source !== window) return;
    const d = ev.data;
    if (!d || typeof d !== 'object' || d.source !== 'vs-injected') return;
    if (d.reqId && pendingReqs.has(d.reqId)) {
      const p = pendingReqs.get(d.reqId);
      pendingReqs.delete(d.reqId);
      clearTimeout(p.timer);
      p.resolve(d);
      return;
    }
    if (d.type === 'transcript-captured') {
      // the user (or our trigger) loaded the transcript in the page — keep a copy for debugging
      try { window.__vsLastCapture = { key: d.key, count: (d.segments || []).length, at: Date.now() }; } catch (e) { /* ignore */ }
    }
  });

  function pageRequest(type, payload, timeoutMs) {
    return new Promise((resolve) => {
      const reqId = 'r' + (++reqSeq) + '_' + Date.now();
      const timer = setTimeout(() => {
        pendingReqs.delete(reqId);
        resolve(null);
      }, timeoutMs || 20000);
      pendingReqs.set(reqId, { resolve, timer });
      try {
        window.postMessage(Object.assign({ source: 'vs-content', type, reqId }, payload || {}), '*');
      } catch (e) {
        pendingReqs.delete(reqId);
        clearTimeout(timer);
        resolve(null);
      }
    });
  }

  async function requestMetaOnce(timeoutMs) {
    const r = await pageRequest('vs-get-meta', {}, timeoutMs || 1500);
    return r && r.meta ? r.meta : null;
  }

  function isWatchPageReady() {
    try {
      return document.readyState === 'complete' && !!document.querySelector('ytd-watch-metadata');
    } catch (e) {
      return false;
    }
  }

  async function refreshMetaFor(vid) {
    // YouTube finishes rendering the watch page asynchronously (sometimes 10-15s+ with ads).
    // Keep polling until the player knows the video (id match) and either captions are found
    // or the watch page is fully rendered (which makes "no captions" a reliable answer).
    if (S.metaFetching) return null;
    S.metaFetching = true;
    let best = null;
    try {
      for (let tries = 0; tries < 70; tries++) {
        if (S.videoId !== vid) return best;
        if (S.sessionActive || S.preparing) return best;
        S.metaTries = tries;
        const meta = await requestMetaOnce(1400);
        if (meta && meta.videoId === vid) {
          best = meta;
          S.meta = meta;
          const pageReady = isWatchPageReady();
          const ready = (meta.hasCaptions && meta.duration > 0) || !!meta.isLive || pageReady;
          if (ready || tries % 6 === 0) {
            if (!S.sessionActive && !S.preparing) updatePanelReadyState();
          }
          if ((meta.hasCaptions && meta.duration > 0) || meta.isLive || (pageReady && !meta.hasCaptions)) break;
        } else if (tries % 8 === 0 && !S.sessionActive && !S.preparing) {
          updatePanelReadyState();
        }
        await sleep(700);
      }
    } finally {
      S.metaFetching = false;
    }
    if (S.videoId === vid && !S.sessionActive && !S.preparing) updatePanelReadyState();
    return best;
  }

  async function requestTranscript(vid) {
    const r = await pageRequest('vs-get-transcript', { videoId: vid }, 32000);
    if (!r) return { ok: false, error: 'Altyazı paneli cavab vermədi (vaxt bitdi)' };
    return r;
  }

  /* ------------------------------------------------------------------ */
  /* transcript segments -> speech chunks                                */
  /* ------------------------------------------------------------------ */

  function cleanSegmentText(s) {
    return String(s || '')
      .replace(/\u00a0/g, ' ')
      .replace(/[♪♫🎵🎶♩]/g, ' ')
      .replace(/\[[^\]]*\]/g, ' ')
      .replace(/\((?:music|applause|laughter|singing|cheering|inaudible|müsiqi|alqış|gülüş)[^)]*\)/gi, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function isSpeechText(s) {
    if (!s) return false;
    const core = s.replace(/[\s.,!?…\-–—:;'"«»“”()]/g, '');
    return core.length >= 2;
  }

  // Cleans text right before sending it to the neural voice so the speech sounds
  // natural and intelligible: drops stage directions/sound tags, turns symbols into
  // spoken words and removes punctuation noise that makes TTS pause oddly.
  function sanitizeForSpeech(text) {
    let s = String(text || '');
    s = s.replace(/\u00a0/g, ' ');
    s = s.replace(/\[[^\]]{0,60}\]/g, ' ');
    s = s.replace(/\((?:music|applause|laughter|singing|cheering|inaudible|sighs?|laughs?|coughs?|müsiqi|alqış|gülüş)[^)]{0,40}\)/gi, ' ');
    s = s.replace(/[♪♫🎵🎶♩#*_`~^|<>{}]/g, ' ');
    s = s.replace(/&/g, ' və ');
    s = s.replace(/%/g, ' faiz ');
    s = s.replace(/[℃º]/g, ' dərəcə ');
    s = s.replace(/€/g, ' avro ');
    s = s.replace(/\$/g, ' dollar ');
    s = s.replace(/₼/g, ' manat ');
    s = s.replace(/№/g, ' nömrə ');
    s = s.replace(/…+/g, ', ');
    s = s.replace(/\.{2,}/g, ', ');
    s = s.replace(/([!?])\1+/g, '$1');
    s = s.replace(/,{2,}/g, ',');
    s = s.replace(/[—–]/g, ', ');
    s = s.replace(/\s+([,.;:!?])/g, '$1');
    s = s.replace(/[,;:]+(?=\s*$)/, '');
    s = s.replace(/\s{2,}/g, ' ').trim();
    return s;
  }

  function mergeSegments(segments) {
    const sorted = (segments || [])
      .filter((s) => s && isFinite(s.start) && isFinite(s.end) && s.end > s.start && s.text)
      .map((s) => ({ start: Number(s.start), end: Number(s.end), text: cleanSegmentText(s.text) }))
      .sort((a, b) => a.start - b.start);

    const merged = [];
    for (const seg of sorted) {
      const last = merged[merged.length - 1];
      if (last) {
        const gap = seg.start - last.end;
        const newEnd = Math.max(last.end, seg.end);
        const newText = (last.text + ' ' + seg.text).trim();
        if (gap < 0.5 && newEnd - last.start <= 6.0 && newText.length <= 150) {
          last.end = newEnd;
          last.text = newText;
          continue;
        }
      }
      merged.push({ start: seg.start, end: Math.max(seg.end, seg.start + 0.4), text: seg.text });
    }
    return merged;
  }

  function splitForSpeech(text, maxLen) {
    maxLen = maxLen || 110;
    const sentences = String(text).split(/(?<=[.!?…])\s+/).filter(Boolean);
    const parts = [];
    for (const sent of sentences) {
      if (sent.length <= maxLen) {
        parts.push(sent);
        continue;
      }
      const clauses = sent.split(/(?<=[,;:])\s+/).filter(Boolean);
      let cur = '';
      for (const cl of clauses) {
        if (cl.length > maxLen) {
          if (cur) {
            parts.push(cur);
            cur = '';
          }
          let wcur = '';
          for (const w of cl.split(/\s+/)) {
            if (wcur && (wcur + ' ' + w).length > maxLen) {
              parts.push(wcur);
              wcur = w;
            } else {
              wcur = wcur ? wcur + ' ' + w : w;
            }
          }
          if (wcur) parts.push(wcur);
        } else if (cur && (cur + ' ' + cl).length > maxLen) {
          parts.push(cur);
          cur = cl;
        } else {
          cur = cur ? cur + ' ' + cl : cl;
        }
      }
      if (cur) parts.push(cur);
    }
    return parts.map((p) => p.trim()).filter(Boolean);
  }

  function buildChunks(segments, duration) {
    const merged = mergeSegments(segments);
    const chunks = [];
    for (const seg of merged) {
      if (!isSpeechText(seg.text)) continue;
      const parts = splitForSpeech(seg.text, 110).filter(isSpeechText);
      if (!parts.length) continue;
      const totalChars = parts.reduce((a, p) => a + p.length, 0) || 1;
      const win = Math.max(0.5, seg.end - seg.start);
      let cursor = seg.start;
      for (const part of parts) {
        const dur = Math.max(0.35, win * (part.length / totalChars));
        let end = cursor + dur;
        if (end > seg.end + 0.05) end = Math.max(cursor + 0.3, seg.end);
        chunks.push({ start: +cursor.toFixed(3), end: +end.toFixed(3), src: part });
        cursor = end;
      }
    }
    chunks.sort((a, b) => a.start - b.start);
    for (let i = 0; i < chunks.length; i++) {
      if (chunks[i].end <= chunks[i].start) chunks[i].end = chunks[i].start + 0.5;
      const next = chunks[i + 1];
      if (next && chunks[i].end > next.start) {
        chunks[i].end = Math.max(chunks[i].start + 0.25, next.start);
      }
    }
    if (chunks.length && duration > 0) {
      const last = chunks[chunks.length - 1];
      if (last.end > duration + 0.5) last.end = Math.max(last.start + 0.5, duration);
    }
    return chunks;
  }

  /* ------------------------------------------------------------------ */
  /* UI: floating panel & subtitles                                      */
  /* ------------------------------------------------------------------ */

  function buildPanel() {
    const root = document.createElement('div');
    root.id = 'vs-panel-root';
    root.innerHTML = [
      '<div class="vs-panel" id="vs-panel" role="region" aria-label="Voice Studio AZ">',
      '  <div class="vs-head">',
      '    <div class="vs-logo" aria-hidden="true">',
      '      <svg viewBox="0 0 24 24" width="16" height="16"><path fill="currentColor" d="M3 10v4h3v-4H3zm5-5v14h3V5H8zm5 3v8h3V8h-3zm5 3v2h2v-2h-2z"/></svg>',
      '    </div>',
      '    <div class="vs-title">Voice Studio AZ</div>',
      '    <span class="vs-badge">AZ</span>',
      '    <button class="vs-icon-btn" id="vs-min" type="button" title="Yığcamlaşdır / Aç" aria-label="Yığcamlaşdır">–</button>',
      '  </div>',
      '  <div class="vs-body" id="vs-body">',
      '    <div class="vs-status" id="vs-status">Yüklənir…</div>',
      '    <div class="vs-bar" id="vs-bar"><div class="vs-bar-fill" id="vs-bar-fill"></div></div>',
      '    <div class="vs-row">',
      '      <label for="vs-voice">Səs</label>',
      '      <select id="vs-voice">',
      '        <option value="az-AZ-BanuNeural">Banu (qadın)</option>',
      '        <option value="az-AZ-BabekNeural">Babek (kişi)</option>',
      '        <option value="auto">Avtomatik (videoya görə)</option>',
      '      </select>',
      '    </div>',
      '    <div class="vs-row">',
      '      <label for="vs-orig">Orijinal səs</label>',
      '      <select id="vs-orig">',
      '        <option value="duck">Azaldılmış (tövsiyə)</option>',
      '        <option value="mute">Səssiz</option>',
      '        <option value="auto">Ağıllı</option>',
      '        <option value="off">Qarışıq</option>',
      '      </select>',
      '    </div>',
      '    <label class="vs-check" for="vs-sub"><input type="checkbox" id="vs-sub" checked><span>AZ altyazıları göstər</span></label>',
      '    <button class="vs-btn" id="vs-btn" type="button">Dublajı başlat</button>',
      '    <div class="vs-hint" id="vs-hint"></div>',
      '  </div>',
      '</div>',
    ].join('\n');
    document.documentElement.appendChild(root);

    els.root = root;
    els.panel = root.querySelector('#vs-panel');
    els.body = root.querySelector('#vs-body');
    els.status = root.querySelector('#vs-status');
    els.bar = root.querySelector('#vs-bar');
    els.barFill = root.querySelector('#vs-bar-fill');
    els.voice = root.querySelector('#vs-voice');
    els.orig = root.querySelector('#vs-orig');
    els.sub = root.querySelector('#vs-sub');
    els.btn = root.querySelector('#vs-btn');
    els.hint = root.querySelector('#vs-hint');
    els.min = root.querySelector('#vs-min');

    els.min.addEventListener('click', () => {
      root.classList.toggle('vs-collapsed');
    });

    els.voice.addEventListener('change', () => {
      saveSettings({ voice: els.voice.value });
    });
    els.orig.addEventListener('change', () => {
      saveSettings({ originalMode: els.orig.value });
    });
    els.sub.addEventListener('change', () => {
      saveSettings({ showSubtitles: !!els.sub.checked });
    });
    els.btn.addEventListener('click', () => {
      if (S.sessionActive || S.preparing) stopDubbing({ user: true });
      else startDubbing();
    });

    applySettingsToPanel();
  }

  function applySettingsToPanel() {
    if (!els.voice) return;
    try {
      els.voice.value = S.settings.voice;
      els.orig.value = S.settings.originalMode;
      els.sub.checked = !!S.settings.showSubtitles;
    } catch (e) { /* ignore */ }
  }

  function showPanel() {
    if (!els.root) buildPanel();
    if (!els.root) return;
    if (!els.root.parentNode) document.documentElement.appendChild(els.root);
    els.root.style.display = '';
    S.panelShown = true;
  }

  function hidePanel() {
    if (els.root) els.root.style.display = 'none';
    S.panelShown = false;
    hideSubtitleEl();
  }

  function renderUi() {
    if (!els.status) return;
    const u = S.ui;
    els.status.textContent = u.status || '';
    els.status.classList.toggle('vs-status-error', !!u.error || u.status === 'Xəta');
    const p = clamp(Number(u.progress) || 0, 0, 1);
    els.barFill.style.width = Math.round(p * 100) + '%';
    els.bar.classList.toggle('vs-bar-active', p > 0 && p < 1);
    els.hint.textContent = u.error ? u.error : (u.hint || '');
    els.hint.classList.toggle('vs-error', !!u.error);
    els.btn.textContent = u.btnText || 'Dublajı başlat';
    els.btn.disabled = !!u.btnDisabled;
    els.btn.classList.toggle('vs-stop', u.btnText === 'Dublajı dayandır');

    // lightweight state mirror for debugging / automated tests
    if (els.panel) {
      els.panel.dataset.vsStatus = u.status || '';
      els.panel.dataset.vsHint = u.hint || '';
      els.panel.dataset.vsError = u.error || '';
      els.panel.dataset.vsBtn = u.btnText || '';
      els.panel.dataset.vsDisabled = u.btnDisabled ? '1' : '0';
    }
  }

  function setPanelDebug(key, value) {
    if (!els.panel) return;
    const k = 'vsDbg' + key;
    if (els.panel.dataset[k] !== value) els.panel.dataset[k] = value;
  }

  function setUi(patch) {
    Object.assign(S.ui, patch || {});
    renderUi();
  }

  function getEngineProblem() {
    const s = S.settings;
    if (s.engine === 'azure') {
      const key = String(s.azureKey || '').trim();
      const region = String(s.azureRegion || '').trim();
      if (!key || !region) {
        return 'Azure açarı və region təyin olunmayıb. Genişlənmə pəncərəsindən əlavə edin və ya "Pulsuz Microsoft" mühərrikini seçin.';
      }
      if (!/^[a-z0-9-]+$/i.test(region)) return 'Azure region adı yanlışdır (məs. westeurope).';
    }
    return '';
  }

  function describeTrack(lang, kind) {
    if (!lang) return '';
    const tracks = (S.meta && Array.isArray(S.meta.tracks)) ? S.meta.tracks : [];
    let t = tracks.find((x) => x && x.lang === lang && (x.kind || '') === (kind || ''));
    if (!t) t = tracks.find((x) => x && x.lang === lang);
    const name = t ? (t.name || t.lang) : lang;
    return name + (kind === 'asr' ? ' (avtomatik)' : '');
  }

  function defaultHint() {
    const parts = [];
    const meta = S.meta;
    const info = S.transcriptInfo || {};
    let label = '';
    if (info.lang) {
      label = describeTrack(info.lang, info.kind);
    } else if (meta && meta.currentLang) {
      label = describeTrack(meta.currentLang, meta.currentKind);
    } else if (meta && Array.isArray(meta.tracks) && meta.tracks.length) {
      const dl = meta.defaultLang || '';
      const pref =
        meta.tracks.find((t) => dl && t.lang === dl && t.kind !== 'asr') ||
        meta.tracks.find((t) => dl && t.lang === dl) ||
        meta.tracks[0];
      if (pref) label = (pref.name || pref.lang) + (pref.kind === 'asr' ? ' (avtomatik)' : '');
    }
    if (label) parts.push('Altyazı: ' + label);
    parts.push('Mühərrik: ' + (S.settings.engine === 'azure' ? 'Azure' : 'Microsoft neyral (pulsuz)'));
    const auto = autoSummary();
    if (auto) parts.push(auto);
    return parts.join(' · ');
  }

  function liveHint() {
    const parts = ['Canlı yayım: altyazılar ekranda göründükcə tərcümə olunub səsləndirilir (YouTube CC yandırılmalıdır)'];
    const auto = autoSummary();
    if (auto) parts.push(auto);
    return parts.join(' · ');
  }

  function updatePanelReadyState() {
    if (S.sessionActive || S.preparing) return;
    if (!S.videoId) return;
    const problem = getEngineProblem();
    if (problem) {
      setUi({ status: 'Konfiqurasiya', progress: 0, hint: '', error: problem, btnText: 'Dublajı başlat', btnDisabled: true });
      return;
    }
    const meta = S.meta;
    if (!meta) {
      setUi({ status: 'Video yoxlanılır…', progress: 0, hint: '', error: '', btnText: 'Dublajı başlat', btnDisabled: true });
      return;
    }
    if (meta.isLive) {
      setUi({ status: 'Canlı yayım', progress: 0, hint: liveHint(), error: '', btnText: 'Canlı dublajı başlat', btnDisabled: false });
      return;
    }
    if (!meta.hasCaptions) {
      // While the page is still assembling, an empty track list is not conclusive yet.
      if (!isWatchPageReady() && !meta.duration) {
        setUi({ status: 'Video yoxlanılır…', progress: 0, hint: '', error: '', btnText: 'Dublajı başlat', btnDisabled: true });
        return;
      }
      if (!isWatchPageReady() && !(S.metaTries >= 40)) {
        setUi({ status: 'Video yoxlanılır…', progress: 0, hint: '', error: '', btnText: 'Dublajı başlat', btnDisabled: true });
        return;
      }
      setUi({
        status: 'Altyazı tapılmadı',
        progress: 0,
        hint: '',
        error: 'Bu videoda altyazı yoxdur — dublaj mümkün deyil.',
        btnText: 'Dublajı başlat',
        btnDisabled: true,
      });
      return;
    }
    setUi({ status: 'Hazır', progress: 0, hint: defaultHint(), error: '', btnText: 'Dublajı başlat', btnDisabled: false });
  }

  function ensureSubtitleEl() {
    let sub = document.getElementById('vs-subtitle');
    if (!sub) {
      sub = document.createElement('div');
      sub.id = 'vs-subtitle';
      sub.className = 'vs-subtitle';
      sub.style.display = 'none';
    }
    const player = document.querySelector('#movie_player');
    if (player) {
      if (sub.parentNode !== player) {
        player.appendChild(sub);
        sub.classList.remove('vs-subtitle-fixed');
      }
    } else if (sub.parentNode !== document.documentElement) {
      document.documentElement.appendChild(sub);
      sub.classList.add('vs-subtitle-fixed');
    }
    return sub;
  }

  function hideSubtitleEl() {
    const sub = document.getElementById('vs-subtitle');
    if (sub) {
      sub.style.display = 'none';
      sub.textContent = '';
    }
    S.subtitleIdx = -1;
  }

  function updateSubtitle(idx) {
    const sub = ensureSubtitleEl();
    if (S.live && S.live.active) {
      const line = S.live.current;
      const ok = S.sessionActive && S.settings.showSubtitles && line && line.dst;
      if (!ok) {
        if (sub.style.display !== 'none') sub.style.display = 'none';
        S.subtitleIdx = -1;
        return;
      }
      const liveKey = 'live:' + line.i;
      if (S.subtitleIdx !== liveKey || sub.textContent !== line.dst) {
        sub.textContent = line.dst;
        S.subtitleIdx = liveKey;
      }
      if (sub.style.display === 'none') sub.style.display = 'block';
      return;
    }
    if (!S.sessionActive || !S.settings.showSubtitles || idx < 0 || !S.chunks[idx]) {
      if (sub.style.display !== 'none') sub.style.display = 'none';
      S.subtitleIdx = -1;
      return;
    }
    const text = S.chunks[idx].dst || S.chunks[idx].src || '';
    if (!text) {
      if (sub.style.display !== 'none') sub.style.display = 'none';
      return;
    }
    if (S.subtitleIdx !== idx || sub.textContent !== text) {
      sub.textContent = text;
      S.subtitleIdx = idx;
    }
    if (sub.style.display === 'none') sub.style.display = 'block';
  }

  /* ------------------------------------------------------------------ */
  /* settings sync                                                       */
  /* ------------------------------------------------------------------ */

  function saveSettings(patch) {
    const next = Object.assign({}, S.settings, patch || {});
    try {
      chrome.storage.sync.set({ vsSettings: next }, () => { void chrome.runtime.lastError; });
    } catch (e) { /* ignore */ }
  }

  function loadSettings() {
    return new Promise((resolve) => {
      try {
        chrome.storage.sync.get({ vsSettings: DEFAULTS }, (got) => {
          void chrome.runtime.lastError;
          S.settings = Object.assign({}, DEFAULTS, (got && got.vsSettings) || {});
          applySettingsToPanel();
          resolve(S.settings);
        });
      } catch (e) {
        resolve(S.settings);
      }
    });
  }

  function onStorageChanged(changes, area) {
    if (area !== 'sync' || !changes.vsSettings) return;
    const prev = S.settings;
    const next = Object.assign({}, DEFAULTS, changes.vsSettings.newValue || {});
    S.settings = next;
    applySettingsToPanel();

    const audioChanged =
      prev.voice !== next.voice || prev.autoTune !== next.autoTune || prev.ttsSpeed !== next.ttsSpeed ||
      prev.engine !== next.engine || prev.azureKey !== next.azureKey || prev.azureRegion !== next.azureRegion;

    if (prev.originalMode !== next.originalMode) {
      const v = getVideo();
      if (v && S.sessionActive) {
        resetOriginalToBase(v);
      } else if (v) {
        S.baseVolume = v.volume;
        S.baseMuted = v.muted;
      }
    }
    if (prev.showSubtitles !== next.showSubtitles && !next.showSubtitles) hideSubtitleEl();

    if (audioChanged) {
      if (S.sessionActive || S.preparing) {
        stopDubbing({ silent: true });
        if (!getEngineProblem()) startDubbing();
        else updatePanelReadyState();
      } else {
        updatePanelReadyState();
      }
      return;
    }
    if (!S.sessionActive && !S.preparing) updatePanelReadyState();
    if (S.sessionActive) tick();
  }

  /* ------------------------------------------------------------------ */
  /* original audio handling (duck / mute / auto / off)                  */
  /* ------------------------------------------------------------------ */

  function setVideoMuted(v, muted) {
    if (!v || v.muted === muted) return;
    S.applyingGain = true;
    try { v.muted = muted; } catch (e) { /* ignore */ }
    if (S.gainTimer) clearTimeout(S.gainTimer);
    S.gainTimer = setTimeout(() => {
      S.applyingGain = false;
      S.gainTimer = 0;
    }, 180);
  }

  function setVideoVolume(v, vol) {
    vol = clamp(vol, 0, 1);
    if (!v || Math.abs(v.volume - vol) < 0.004) return;
    S.applyingGain = true;
    try { v.volume = vol; } catch (e) { /* ignore */ }
    if (S.gainTimer) clearTimeout(S.gainTimer);
    S.gainTimer = setTimeout(() => {
      S.applyingGain = false;
      S.gainTimer = 0;
    }, 180);
  }

  function resetOriginalToBase(v) {
    if (!v) return;
    S.ourMutedActive = false;
    setVideoMuted(v, !!S.baseMuted);
    setVideoVolume(v, S.baseVolume);
    S.gainModeApplied = null;
    S.currentFactor = 1;
  }

  function applyOriginalForState(t, idx, ttsPlaying) {
    const v = getVideo();
    if (!v || !S.sessionActive) return;
    const mode = S.settings.originalMode;

    if (mode === 'off') {
      if (S.gainModeApplied && S.gainModeApplied !== 'off') {
        S.ourMutedActive = false;
        setVideoMuted(v, !!S.baseMuted);
        setVideoVolume(v, S.baseVolume);
      }
      S.gainModeApplied = 'off';
      S.currentFactor = 1;
      return;
    }

    if (mode === 'duck') {
      if (S.gainModeApplied === 'mute' || S.gainModeApplied === 'auto') {
        S.ourMutedActive = false;
        setVideoMuted(v, !!S.baseMuted);
      }
      S.gainModeApplied = 'duck';
      S.currentFactor = DUCK_LEVEL;
      setVideoVolume(v, clamp(S.baseVolume * DUCK_LEVEL, 0, 1));
      return;
    }

    // mute / auto
    if (S.gainModeApplied === 'duck') {
      setVideoVolume(v, S.baseVolume);
    }
    let shouldMute;
    if (mode === 'mute') {
      shouldMute = true;
    } else if (S.live && S.live.active) {
      shouldMute = ttsPlaying || !!S.live.current;
    } else {
      const c = idx >= 0 ? S.chunks[idx] : null;
      const inSpeech = !!c && t >= c.start - 0.05 && t < c.end + 0.05;
      shouldMute = inSpeech || ttsPlaying;
    }
    S.gainModeApplied = mode;
    S.currentFactor = 1;
    if (shouldMute) {
      S.ourMutedActive = true;
      setVideoMuted(v, true);
    } else if (S.ourMutedActive) {
      S.ourMutedActive = false;
      setVideoMuted(v, !!S.baseMuted);
    }
  }

  function onVideoVolumeChange() {
    const v = S.videoEl || getVideo();
    if (!v) return;
    if (S.applyingGain) return;
    const mode = S.settings.originalMode;
    if (!S.sessionActive) {
      S.baseVolume = v.volume;
      S.baseMuted = v.muted;
      return;
    }
    if (mode === 'duck') {
      S.baseVolume = clamp(v.volume / DUCK_LEVEL, 0, 1);
      S.baseMuted = v.muted;
    } else if (mode === 'off' || mode === 'mute' || mode === 'auto') {
      S.baseVolume = v.volume;
      if (mode === 'off') {
        S.baseMuted = v.muted;
      } else if (!v.muted) {
        S.baseMuted = false;
      } else if (!S.ourMutedActive) {
        S.baseMuted = true;
      }
    }
  }

  /* ------------------------------------------------------------------ */
  /* audio generation (TTS via background, cached in IndexedDB)          */
  /* ------------------------------------------------------------------ */

  function getAudioDuration(url) {
    return new Promise((resolve) => {
      let done = false;
      const a = new Audio();
      const finish = (d) => {
        if (done) return;
        done = true;
        try { a.removeAttribute('src'); a.load(); } catch (e) { /* ignore */ }
        resolve(isFinite(d) && d > 0.1 ? d : 0);
      };
      a.preload = 'metadata';
      a.onloadedmetadata = () => finish(a.duration);
      a.onerror = () => finish(0);
      a.src = url;
      setTimeout(() => finish(a.duration), 4000);
    });
  }

  // Synthesizes one text with the currently effective voice/rate and returns
  // { url, duration, blob }. Persistent cache is used for VOD chunks; live
  // lines pass { noStore: true } to avoid bloating IndexedDB with one-off text.
  async function synthesizeAudio(text, opts) {
    const o = opts || {};
    const cfg = {
      voice: o.voice || effectiveVoice(),
      rate: o.rate || effectiveRate(),
      engine: S.settings.engine,
      azureKey: S.settings.azureKey,
      azureRegion: S.settings.azureRegion,
    };
    const speakText = sanitizeForSpeech(text) || String(text || '');
    const key = audioCacheKey(speakText, cfg);
    const persist = o.noStore !== true;
    let blob = null;
    if (persist) blob = await idbGet('audio', key);
    if (!blob || !(blob instanceof Blob) || blob.size < 400) {
      let r = null;
      try {
        r = await chrome.runtime.sendMessage({
          type: 'tts',
          text: speakText,
          voice: cfg.voice,
          rate: cfg.rate,
          engine: cfg.engine,
          azureKey: cfg.azureKey,
          azureRegion: cfg.azureRegion,
        });
      } catch (e) {
        r = { ok: false, error: (e && e.message) || 'Uzatma ilə əlaqə kəsildi' };
      }
      if (!r || !r.ok) throw new Error((r && r.error) || 'Səsləndirmə xidməti cavab vermədi');
      blob = base64ToBlob(r.audioBase64, r.mime || 'audio/mpeg');
      if (!blob || blob.size < 400) throw new Error('Səsləndirmə: boş audio');
      if (persist) idbPut('audio', key, blob).catch(() => {});
    }
    const url = URL.createObjectURL(blob);
    const duration = await getAudioDuration(url);
    return { url, duration: duration || estimateDuration(speakText), blob, voice: cfg.voice, rate: cfg.rate };
  }

  function ensureAudio(i) {
    const c = S.chunks[i];
    if (!c) return Promise.resolve(null);
    if (c.audioState === 'ready' && c.audio) return Promise.resolve(c.audio);
    if (c.audioState === 'loading' && c.loadingPromise) return c.loadingPromise;

    c.audioState = 'loading';

    c.loadingPromise = (async () => {
      try {
        const audio = await synthesizeAudio(c.dst, {});
        if (S.chunks[i] !== c) {
          try { URL.revokeObjectURL(audio.url); } catch (e) { /* ignore */ }
          return null;
        }
        c.audio = audio;
        c.audioState = 'ready';
        return c.audio;
      } catch (err) {
        if (S.chunks[i] === c) {
          c.audioState = 'error';
          c.attempts = (c.attempts || 0) + 1;
          c.audioError = (err && err.message) || String(err);
        }
        return null;
      } finally {
        if (S.chunks[i] === c) c.loadingPromise = null;
      }
    })();
    return c.loadingPromise;
  }

  function runPool(items, concurrency, worker) {
    return new Promise((resolve) => {
      let next = 0;
      let running = 0;
      let finished = false;
      const launch = () => {
        if (finished) return;
        while (running < concurrency && next < items.length) {
          const item = items[next++];
          running++;
          Promise.resolve()
            .then(() => worker(item))
            .catch(() => {})
            .then(() => {
              running--;
              if (next >= items.length && running === 0) {
                if (!finished) {
                  finished = true;
                  resolve();
                }
              } else {
                launch();
              }
            });
        }
        if (!items.length && !finished) {
          finished = true;
          resolve();
        }
      };
      launch();
    });
  }

  function fillAudio(token) {
    const queue = [];
    for (let i = 0; i < S.chunks.length; i++) queue.push(i);
    const worker = async () => {
      while (queue.length) {
        if (token !== S.abortToken || !S.sessionActive || !S.chunks.length) return;
        const i = queue.shift();
        const c = S.chunks[i];
        if (!c || c.audioState === 'ready' || c.audioState === 'loading') continue;
        if (c.audioState === 'error') {
          if ((c.attempts || 0) >= 3) continue;
          // back off a little before retrying a failed synthesis
          await sleep(700 * (c.attempts || 1));
          if (token !== S.abortToken || !S.sessionActive) return;
          if (c.audioState !== 'error') continue;
          c.audioState = 'idle';
        }
        await ensureAudio(i);
        if (token !== S.abortToken || !S.sessionActive) return;
        if (c.audioState === 'error' && (c.attempts || 0) < 3) queue.push(i);
        updateFillProgress();
      }
    };
    Promise.all([worker(), worker()]).catch(() => {});
  }

  function updateFillProgress() {
    const total = S.chunks.length || 1;
    let ready = 0;
    let errors = 0;
    for (const c of S.chunks) {
      if (c.audioState === 'ready') ready++;
      else if (c.audioState === 'error' && (c.attempts || 0) >= 3) errors++;
    }
    const auto = autoSummary();
    setUi({
      progress: ready / total,
      hint: 'Səsləndirmə: ' + ready + ' / ' + total + (errors ? ' · ' + errors + ' xəta' : '') + (auto ? ' · ' + auto : ''),
    });
  }

  /* ------------------------------------------------------------------ */
  /* translation pipeline                                                */
  /* ------------------------------------------------------------------ */

  async function translateAll(texts, token, onProgress) {
    const out = new Array(texts.length);
    const batches = [];
    let cur = [];
    let chars = 0;
    for (let i = 0; i < texts.length; i++) {
      const t = String(texts[i] || '').replace(/\s+/g, ' ').trim();
      if (cur.length && (cur.length >= 20 || chars + t.length > 1000)) {
        batches.push(cur);
        cur = [];
        chars = 0;
      }
      cur.push(i);
      chars += t.length;
    }
    if (cur.length) batches.push(cur);

    // translate up to 3 batches in parallel (long lectures / films have many batches)
    const CONCURRENCY = 3;
    let q = 0;
    let done = 0;
    let failed = null;
    const worker = async () => {
      while (true) {
        if (failed) return;
        if (token !== S.abortToken) throw new Error('aborted');
        const bi = q++;
        if (bi >= batches.length) return;
        const idxs = batches[bi];
        const part = idxs.map((i) => texts[i]);
        let r = null;
        try {
          r = await chrome.runtime.sendMessage({ type: 'translate', texts: part });
        } catch (e) {
          r = { ok: false, error: (e && e.message) || 'Tərcümə xidməti ilə əlaqə kəsildi' };
        }
        if (failed) return;
        if (!r || !r.ok || !Array.isArray(r.translations) || r.translations.length !== part.length) {
          failed = new Error('Tərcümə xətası: ' + ((r && r.error) || 'xidmət cavab vermədi'));
          return;
        }
        for (let k = 0; k < idxs.length; k++) out[idxs[k]] = r.translations[k] || part[k];
        done += idxs.length;
        if (onProgress) onProgress(done, texts.length);
      }
    };
    const workers = [];
    for (let w = 0; w < Math.min(CONCURRENCY, batches.length); w++) workers.push(worker());
    await Promise.all(workers);
    if (token !== S.abortToken) throw new Error('aborted');
    if (failed) throw failed;
    return out;
  }

  /* ------------------------------------------------------------------ */
  /* playback scheduling                                                 */
  /* ------------------------------------------------------------------ */

  function findChunkIndex(t) {
    const a = S.chunks;
    if (!a.length) return -1;
    let lo = 0;
    let hi = a.length - 1;
    let ans = -1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (a[mid].start <= t + 0.001) {
        ans = mid;
        lo = mid + 1;
      } else {
        hi = mid - 1;
      }
    }
    if (ans < 0) return -1;
    return t < a[ans].end ? ans : -1;
  }

  function stopAudio() {
    if (S.audioEl) {
      const a = S.audioEl;
      S.audioEl = null;
      try {
        a.onended = null;
        a.pause();
        a.removeAttribute('src');
        a.load();
      } catch (e) { /* ignore */ }
    }
    S.currentIdx = -1;
  }

  function hideSubtitleNow() {
    const sub = document.getElementById('vs-subtitle');
    if (sub && sub.style.display !== 'none') sub.style.display = 'none';
  }

  function onJump(t) {
    stopAudio();
    hideSubtitleNow();
    S.subtitleIdx = -1;
    for (const c of S.chunks) c.played = false;
    void t;
  }

  function onAudioPlayBlocked(err) {
    if (!err || err.name !== 'NotAllowedError') return;
    if (S.playBlockedHintShown) return;
    S.playBlockedHintShown = true;
    setUi({ hint: 'Səs oxutmaq üçün videonu bir dəfə klikləyin və ya oynadın.' });
    const retry = () => {
      document.removeEventListener('pointerdown', retry, true);
      document.removeEventListener('keydown', retry, true);
      S.playBlockedHintShown = false;
      if (S.sessionActive) {
        const v = getVideo();
        const idx = v ? findChunkIndex(v.currentTime) : -1;
        if (idx >= 0) S.chunks[idx].played = false;
        tick();
      }
    };
    document.addEventListener('pointerdown', retry, true);
    document.addEventListener('keydown', retry, true);
  }

  function playChunk(idx, t) {
    const c = S.chunks[idx];
    if (!c || !c.audio) return;
    stopAudio();

    const a = new Audio();
    a.preload = 'auto';
    a.src = c.audio.url;
    a.volume = 1;

    const winDur = Math.max(0.4, c.end - c.start);
    const audioDur = Math.max(0.2, c.audio.duration || estimateDuration(c.dst));
    const off = Math.max(0, t - c.start);
    let rate = 1;
    if (audioDur > winDur * 1.02) rate = clamp(audioDur / (winDur * 0.98), 1, MAX_RATE);
    const startAt = off > 0.25 ? Math.min(Math.max(0, audioDur - 0.25), (off / winDur) * audioDur) : 0;

    S.audioEl = a;
    S.currentIdx = idx;

    let started = false;
    const begin = () => {
      if (started) return;
      started = true;
      if (S.audioEl !== a) return;
      try { a.preservesPitch = true; } catch (e) { /* ignore */ }
      try { a.playbackRate = rate; } catch (e) { /* ignore */ }
      try { if (startAt > 0.02) a.currentTime = startAt; } catch (e) { /* ignore */ }
      try {
        const pr = a.play();
        if (pr && typeof pr.catch === 'function') pr.catch(onAudioPlayBlocked);
      } catch (e) { /* ignore */ }
    };

    a.addEventListener('ended', () => {
      if (S.audioEl === a) {
        S.audioEl = null;
        S.currentIdx = -1;
      }
    }, { once: true });

    if (a.readyState >= 1) begin();
    else {
      a.addEventListener('loadedmetadata', begin, { once: true });
      setTimeout(begin, 900);
    }
  }

  function tick() {
    const v = getVideo();
    if (!S.sessionActive || !v) return;
    const t = v.currentTime || 0;
    const dt = t - S.lastT;
    if (dt < -0.35 || dt > 2.0) onJump(t);
    S.lastT = t;

    if (S.live && S.live.active) {
      const a = S.audioEl;
      const ttsPlaying = !!(a && !a.paused && !a.ended);
      applyOriginalForState(t, -1, ttsPlaying);
      updateSubtitle(-1);
      if (!v.paused && !v.ended) pumpLive();
      setPanelDebug('Audio', ttsPlaying ? '1' : '0');
      setPanelDebug('Idx', S.live.current ? 'L' + S.live.current.i : '-1');
      setPanelDebug('T', String(Math.round(t * 10) / 10));
      setPanelDebug('Rate', a && ttsPlaying ? String(Math.round(a.playbackRate * 100) / 100) : '');
      setPanelDebug('Live', String(S.live.lines.length));
      return;
    }

    const idx = findChunkIndex(t);

    if (idx >= 0 && !v.paused && !v.ended) {
      const c = S.chunks[idx];
      if (c && !c.played) {
        if (c.audioState === 'ready' && c.audio) {
          playChunk(idx, t);
          c.played = true;
        } else if (c.audioState === 'idle' || (c.audioState === 'error' && (c.attempts || 0) < 3)) {
          ensureAudio(idx).then((audio) => {
            if (audio && S.sessionActive) updateFillProgress();
          }).catch(() => {});
        }
      }
    }

    const a = S.audioEl;
    const ttsPlaying = !!(a && !a.paused && !a.ended);
    applyOriginalForState(t, idx, ttsPlaying);
    updateSubtitle(idx);

    setPanelDebug('Audio', ttsPlaying ? '1' : '0');
    setPanelDebug('Idx', String(idx));
    setPanelDebug('T', String(Math.round(t * 10) / 10));
    setPanelDebug('Rate', a && ttsPlaying ? String(Math.round(a.playbackRate * 100) / 100) : '');
  }

  function startTicker() {
    stopTicker();
    S.tickTimer = setInterval(tick, 120);
    const loop = () => {
      if (!S.sessionActive) {
        S.rafId = 0;
        return;
      }
      tick();
      S.rafId = requestAnimationFrame(loop);
    };
    S.rafId = requestAnimationFrame(loop);
  }

  function stopTicker() {
    if (S.tickTimer) {
      clearInterval(S.tickTimer);
      S.tickTimer = 0;
    }
    if (S.rafId) {
      cancelAnimationFrame(S.rafId);
      S.rafId = 0;
    }
  }

  /* ------------------------------------------------------------------ */
  /* video event hooks                                                   */
  /* ------------------------------------------------------------------ */

  function onVideoPause() {
    if (!S.sessionActive) return;
    const L = S.live && S.live.active ? S.live : null;
    const curLine = L ? L.current : null;
    stopAudio();
    if (L) {
      // put the interrupted live line back at the front so it is re-spoken on resume
      if (curLine) {
        L.current = null;
        L.queue.unshift(curLine);
      }
      S.subtitleIdx = -1;
      const sub = document.getElementById('vs-subtitle');
      if (sub) sub.style.display = 'none';
      return;
    }
    const v = getVideo();
    if (v) {
      const idx = findChunkIndex(v.currentTime || 0);
      if (idx >= 0) S.chunks[idx].played = false;
    }
  }

  function onVideoPlay() {
    if (S.sessionActive) tick();
  }

  function onVideoSeeking() {
    if (!S.sessionActive) return;
    const v = getVideo();
    if (S.live && S.live.active) {
      // live: drop the line that was playing; new captions continue the stream
      stopAudio();
      if (S.live.current) S.live.current = null;
      S.subtitleIdx = -1;
      return;
    }
    stopAudio();
    hideSubtitleNow();
    S.subtitleIdx = -1;
    for (const c of S.chunks) c.played = false;
    S.lastT = v ? v.currentTime || 0 : 0;
  }

  function onVideoEnded() {
    if (S.sessionActive) stopAudio();
  }

  function onVideoTimeUpdate() {
    if (S.sessionActive) tick();
  }

  function ensureVideoHooks() {
    const v = getVideo();
    if (!v) return null;
    if (S.videoEl === v) return v;
    S.videoEl = v;
    v.addEventListener('pause', onVideoPause);
    v.addEventListener('play', onVideoPlay);
    v.addEventListener('seeking', onVideoSeeking);
    v.addEventListener('ended', onVideoEnded);
    v.addEventListener('volumechange', onVideoVolumeChange);
    v.addEventListener('timeupdate', onVideoTimeUpdate);
    if (!S.sessionActive) {
      S.baseVolume = v.volume;
      S.baseMuted = v.muted;
    }
    return v;
  }

  /* ------------------------------------------------------------------ */
  /* live streams (YouTube Live): caption-window driven dubbing          */
  /* ------------------------------------------------------------------ */

  const LIVE_POLL_MS = 250;
  const LIVE_STABLE_FLUSH_MS = 900;
  const LIVE_MAX_AGE_MS = 18000;

  function isLiveNow() {
    if (S.meta && S.meta.isLive) return true;
    try {
      if (document.querySelector('#movie_player .ytp-live, .ytp-live')) return true;
    } catch (e) { /* ignore */ }
    const v = getVideo();
    // NaN/undefined duration (not loaded yet) is not a live signal — only Infinity is
    if (v && v.duration === Infinity) return true;
    return false;
  }

  // Reads whatever the YouTube player is currently rendering as captions
  // (works for live auto-captions, live manual captions and translated tracks).
  function readPlayerCaptions() {
    try {
      const player = document.querySelector('#movie_player') || document;
      const segs = player.querySelectorAll('.ytp-caption-window-container .ytp-caption-segment, .ytp-caption-segment');
      if (segs.length) {
        const parts = [];
        for (const s of segs) {
          const t = String(s.textContent || '').replace(/\s+/g, ' ').trim();
          if (t) parts.push(t);
        }
        if (parts.length) return parts.join(' ').replace(/\s+/g, ' ').trim();
      }
      const win = player.querySelector('.ytp-caption-window-bottom, .caption-window');
      if (win) return String(win.textContent || '').replace(/\s+/g, ' ').trim();
    } catch (e) { /* ignore */ }
    return '';
  }

  // Removes the part of a caption window that was already spoken (rolling live
  // captions repeat previous words) and returns only the new words.
  function liveDelta(candidate, tailWords) {
    const cw = String(candidate || '').split(/\s+/).filter(Boolean);
    if (!cw.length) return '';
    const norm = (s) => s.toLowerCase().replace(/[^\p{L}\p{N}']/gu, '');
    const cNorm = cw.map(norm);
    const tailNorm = (tailWords || []).map(norm);
    const maxK = Math.min(tailNorm.length, cNorm.length);
    for (let k = maxK; k > 0; k--) {
      let match = true;
      for (let j = 0; j < k; j++) {
        if (tailNorm[tailNorm.length - k + j] !== cNorm[j]) { match = false; break; }
      }
      if (match) return cw.slice(k).join(' ');
    }
    if (tailNorm.length) {
      const tailStr = ' ' + tailNorm.join(' ') + ' ';
      const cStr = ' ' + cNorm.join(' ') + ' ';
      if (cStr.trim() && tailStr.indexOf(cStr) >= 0) return '';
    }
    return cw.join(' ');
  }

  function makeLiveState() {
    return {
      active: false,
      pollTimer: 0,
      lines: [],
      queue: [],
      seq: 0,
      current: null,
      currentRaw: '',
      flushedRaw: '',
      firstSeenAt: 0,
      lastChangeAt: 0,
      tailWords: [],
      ratePct: 0,
      autoRate: '0%',
      ratios: [],
      startedAt: Date.now(),
      enableTries: 0,
      lastEnableAt: 0,
      lastCaptionAt: 0,
      failed: 0,
      skipped: 0,
    };
  }

  function liveHintText() {
    const L = S.live;
    const bits = ['Canlı: ' + (L ? L.lines.length : 0) + ' sətir'];
    if (L && L.current) bits.push('səslənir…');
    else if (L && L.queue.length) bits.push('hazırlanır…');
    else bits.push('canlı altyazı gözlənilir…');
    const auto = autoSummary();
    if (auto) bits.push(auto);
    return bits.join(' · ');
  }

  function refreshLiveHint() {
    if (!S.live || !S.live.active) return;
    setUi({ progress: 0.5, hint: liveHintText() });
  }

  async function ensureLiveCaptions() {
    const L = S.live;
    if (!L || !L.active) return;
    const now = Date.now();
    if (L.enableTries >= 6) return;
    if (L.lastEnableAt && now - L.lastEnableAt < 3000) return;
    L.enableTries++;
    L.lastEnableAt = now;
    try { await pageRequest('vs-enable-captions', {}, 1500); } catch (e) { /* ignore */ }
  }

  function adaptLiveRate(audioDur, windowSec) {
    const L = S.live;
    if (!L || !L.active || !S.settings.autoTune) return;
    if (!(windowSec >= 0.8) || !(audioDur > 0.2)) return;
    const curFactor = 1 + (L.ratePct || 0) / 100;
    // > 1 means the synthesized audio is longer than the original caption window -> speed up
    const ratio = (audioDur / windowSec) * curFactor;
    L.ratios.push(clamp(ratio, 0.6, 1.8));
    if (L.ratios.length > 7) L.ratios.shift();
    if (L.ratios.length < 2) return;
    const sorted = L.ratios.slice().sort((a, b) => a - b);
    const med = sorted[Math.floor(sorted.length / 2)];
    let pct = Math.round((clamp(med, 0.8, 1.4) - 1) * 20) * 5;
    pct = clamp(pct, -15, 30);
    if (pct !== L.ratePct) {
      L.ratePct = pct;
      L.autoRate = formatPct(pct);
      S.auto = Object.assign({}, S.auto || {}, { rate: L.autoRate, pct, live: true });
      refreshLiveHint();
    }
  }

  function enqueueLiveLine(src, windowSec) {
    const L = S.live;
    if (!L || !L.active) return;
    const line = {
      i: L.seq++,
      src,
      dst: '',
      audio: null,
      audioState: 'idle',
      attempts: 0,
      played: false,
      createdAt: Date.now(),
      windowSec: windowSec || 0,
      live: true,
      audioError: '',
    };
    L.lines.push(line);
    if (L.lines.length > 80) {
      const old = L.lines.shift();
      if (old && old.audio && old.audio.url) {
        try { URL.revokeObjectURL(old.audio.url); } catch (e) { /* ignore */ }
      }
    }
    L.queue.push(line);
    refreshLiveHint();
    void prepareLiveLine(line);
  }

  async function prepareLiveLine(line) {
    const L = S.live;
    if (!L || !L.active) return;
    line.audioState = 'loading';
    try {
      let r = null;
      try {
        r = await chrome.runtime.sendMessage({ type: 'translate', texts: [line.src] });
      } catch (e) {
        r = { ok: false, error: (e && e.message) || 'Tərcümə xidməti ilə əlaqə kəsildi' };
      }
      if (!L.active || S.live !== L) return;
      if (!r || !r.ok) throw new Error((r && r.error) || 'Tərcümə alınmadı');
      const dst = (Array.isArray(r.translations) && r.translations[0]) || line.src;
      line.dst = String(dst || line.src).replace(/\s+/g, ' ').trim() || line.src;
      line.translatedAt = Date.now();
      const audio = await synthesizeAudio(line.dst, { noStore: true });
      if (!L.active || S.live !== L) {
        try { URL.revokeObjectURL(audio.url); } catch (e) { /* ignore */ }
        return;
      }
      adaptLiveRate(audio.duration, line.windowSec);
      line.audio = audio;
      line.audioState = 'ready';
    } catch (err) {
      line.audioState = 'error';
      line.audioError = (err && err.message) || String(err);
      L.failed++;
    }
    pumpLive();
  }

  function flushLiveCaption(raw, now, completeWindow) {
    const L = S.live;
    if (!L || !L.active) return;
    L.flushedRaw = raw;
    const text = cleanSegmentText(raw);
    if (!isSpeechText(text)) return;
    const delta = liveDelta(text, L.tailWords);
    L.tailWords = L.tailWords.concat(text.split(/\s+/).filter(Boolean)).slice(-48);
    if (!isSpeechText(delta)) return;
    const windowSec = completeWindow && L.firstSeenAt ? Math.max(0, (now - L.firstSeenAt) / 1000) : 0;
    enqueueLiveLine(delta, windowSec);
  }

  function pollLiveCaptions() {
    const L = S.live;
    if (!L || !L.active) return;
    const now = Date.now();
    let raw = '';
    try { raw = readPlayerCaptions(); } catch (e) { raw = ''; }
    if (raw) {
      L.lastCaptionAt = now;
      if (raw !== L.currentRaw) {
        if (L.currentRaw && L.flushedRaw !== L.currentRaw) flushLiveCaption(L.currentRaw, now, true);
        L.currentRaw = raw;
        L.firstSeenAt = now;
        L.lastChangeAt = now;
        L.flushedRaw = '';
      } else if (L.flushedRaw !== raw && L.firstSeenAt && now - L.lastChangeAt >= LIVE_STABLE_FLUSH_MS) {
        flushLiveCaption(raw, now, false);
      }
      return;
    }
    if (L.currentRaw) {
      if (L.flushedRaw !== L.currentRaw) flushLiveCaption(L.currentRaw, now, true);
      L.currentRaw = '';
      L.flushedRaw = '';
      L.firstSeenAt = 0;
      L.lastChangeAt = 0;
    }
    // nothing on screen yet -> make sure YouTube's captions are enabled
    if (!L.lastCaptionAt || now - L.lastCaptionAt > 1500) {
      void ensureLiveCaptions();
    }
  }

  function playLiveLine(line) {
    const L = S.live;
    if (!L || !L.active || !line || !line.audio) return;
    stopAudio();
    const a = new Audio();
    a.preload = 'auto';
    a.src = line.audio.url;
    a.volume = 1;
    S.audioEl = a;
    L.current = line;
    line.played = true;
    line.speakStartedAt = Date.now();
    refreshLiveHint();

    let started = false;
    const begin = () => {
      if (started) return;
      started = true;
      if (S.audioEl !== a) return;
      try { a.preservesPitch = true; } catch (e) { /* ignore */ }
      try { a.playbackRate = 1; } catch (e) { /* ignore */ }
      try {
        const pr = a.play();
        if (pr && typeof pr.catch === 'function') pr.catch(onAudioPlayBlocked);
      } catch (e) { /* ignore */ }
    };

    a.addEventListener('ended', () => {
      if (S.audioEl === a) {
        S.audioEl = null;
        if (L.current === line) L.current = null;
        line.endedAt = Date.now();
        const sub = document.getElementById('vs-subtitle');
        if (sub) sub.style.display = 'none';
        S.subtitleIdx = -1;
        refreshLiveHint();
        pumpLive();
      }
    }, { once: true });

    if (a.readyState >= 1) begin();
    else {
      a.addEventListener('loadedmetadata', begin, { once: true });
      setTimeout(begin, 900);
    }
  }

  function pumpLive() {
    const L = S.live;
    if (!L || !L.active) return;
    const v = getVideo();
    if (!v || v.paused || v.ended) return;
    if (S.audioEl && !S.audioEl.paused && !S.audioEl.ended) return;
    const now = Date.now();
    while (L.queue.length) {
      const line = L.queue[0];
      if (!line.audio && line.audioState !== 'error') return; // keep order; wait for the first pending line
      L.queue.shift();
      if (line.audioState === 'error' || !line.audio) continue;
      if (now - line.createdAt > LIVE_MAX_AGE_MS) {
        L.skipped++;
        continue;
      }
      playLiveLine(line);
      return;
    }
  }

  async function startLiveSession(token) {
    if (token !== S.abortToken) return;
    S.auto = computeAutoTune([], S.meta);
    const L = makeLiveState();
    L.ratePct = S.settings.autoTune ? 0 : parsePct(S.settings.ttsSpeed);
    L.autoRate = formatPct(L.ratePct);
    if (S.auto) { S.auto.rate = L.autoRate; S.auto.pct = L.ratePct; S.auto.live = true; }
    S.live = L;
    S.chunks = [];

    const v = ensureVideoHooks();
    if (v) {
      S.baseVolume = v.volume;
      S.baseMuted = v.muted;
      S.lastT = v.currentTime || 0;
    }
    S.ourMutedActive = false;
    S.gainModeApplied = null;
    S.currentFactor = 1;
    S.sessionActive = true;
    S.preparing = false;
    S.playBlockedHintShown = false;
    L.active = true;

    ensureSubtitleEl();
    setUi({
      status: 'Canlı dublaj işləyir',
      progress: 0.5,
      hint: liveHintText(),
      error: '',
      btnText: 'Dublajı dayandır',
      btnDisabled: false,
    });
    startTicker();
    applyOriginalForState(v ? v.currentTime || 0 : 0, -1, false);
    void ensureLiveCaptions();
    L.pollTimer = setInterval(pollLiveCaptions, LIVE_POLL_MS);
    pollLiveCaptions();
    tick();
  }

  function disposeLive() {
    const L = S.live;
    if (!L) return;
    try { if (L.pollTimer) clearInterval(L.pollTimer); } catch (e) { /* ignore */ }
    L.active = false;
    for (const line of L.lines || []) {
      if (line && line.audio && line.audio.url) {
        try { URL.revokeObjectURL(line.audio.url); } catch (e) { /* ignore */ }
      }
    }
    S.live = null;
    S.auto = null;
  }

  /* ------------------------------------------------------------------ */
  /* start / stop                                                        */
  /* ------------------------------------------------------------------ */

  function disposeChunkAudio() {
    for (const c of S.chunks) {
      if (c && c.audio && c.audio.url) {
        try { URL.revokeObjectURL(c.audio.url); } catch (e) { /* ignore */ }
      }
      if (c) c.audio = null;
    }
  }

  async function prepareAudioAndStart(token) {
    if (token !== S.abortToken) return;
    S.fillDone = 0;
    const autoStartHint = autoSummary();
    setUi({
      status: 'Səsləndirmə hazırlanır…',
      progress: 0,
      hint: 'Səsləndirmə: 0 / ' + S.chunks.length + (autoStartHint ? ' · ' + autoStartHint : ''),
      error: '',
      btnText: 'Hazırlanır…',
      btnDisabled: true,
    });

    const first = [];
    for (let i = 0; i < Math.min(PRELOAD, S.chunks.length); i++) first.push(i);
    await runPool(first, 2, async (i) => {
      if (token !== S.abortToken) return;
      await ensureAudio(i);
    });
    if (token !== S.abortToken) return;

    let readyCount = 0;
    for (const i of first) {
      if (S.chunks[i].audioState === 'ready') readyCount++;
    }
    if (!readyCount) {
      const firstErr = (S.chunks[0] && S.chunks[0].audioError) || 'Səsləndirmə xidməti cavab vermədi';
      throw new Error(firstErr);
    }

    const v = ensureVideoHooks();
    if (v) {
      S.baseVolume = v.volume;
      S.baseMuted = v.muted;
      S.lastT = v.currentTime || 0;
    }
    S.ourMutedActive = false;
    S.gainModeApplied = null;
    S.currentFactor = 1;
    S.sessionActive = true;
    S.preparing = false;
    S.playBlockedHintShown = false;
    for (const c of S.chunks) c.played = false;

    ensureSubtitleEl();
    const autoRunHint = autoSummary();
    setUi({
      status: 'İşləyir',
      btnText: 'Dublajı dayandır',
      btnDisabled: false,
      progress: readyCount / (S.chunks.length || 1),
      hint: 'Səsləndirmə: ' + readyCount + ' / ' + S.chunks.length + (autoRunHint ? ' · ' + autoRunHint : ''),
      error: '',
    });
    startTicker();
    applyOriginalForState(v ? v.currentTime || 0 : 0, -1, false);
    fillAudio(token);
    tick();
  }

  async function startDubbing() {
    if (S.preparing || S.sessionActive) return;
    const vid = currentVideoId();
    if (!vid) return;
    S.videoId = vid;

    const problem = getEngineProblem();
    if (problem) {
      setUi({ status: 'Konfiqurasiya', error: problem, btnDisabled: true });
      return;
    }

    S.preparing = true;
    const token = ++S.abortToken;
    setUi({ status: 'Altyazılar hazırlanır…', progress: 0, hint: '', error: '', btnText: 'Hazırlanır…', btnDisabled: true });

    try {
      let meta = null;
      try { meta = await requestMetaOnce(2000); } catch (e) { meta = null; }
      if (token !== S.abortToken) return;
      if (meta && meta.videoId === vid) S.meta = meta;

      // Live broadcasts have no full transcript up-front: dub caption windows as they appear.
      if (isLiveNow()) {
        await startLiveSession(token);
        return;
      }

      let plan = await loadPlan(vid);
      if (token !== S.abortToken) return;

      if (plan) {
        setUi({ status: 'Keşdən yüklənir…', hint: plan.chunks.length + ' seqment', progress: 0 });
      } else {
        const tr = await requestTranscript(vid);
        if (token !== S.abortToken) return;
        if (!tr || !tr.ok || !Array.isArray(tr.segments) || !tr.segments.length) {
          if (isLiveNow()) {
            await startLiveSession(token);
            return;
          }
          throw new Error((tr && tr.error) || 'Bu videoda altyazı tapılmadı');
        }
        S.transcriptInfo = { lang: tr.lang || '', kind: tr.kind || '', source: tr.source || '' };
        if (!S.meta || S.meta.videoId !== vid) {
          try { S.meta = (await requestMetaOnce(1500)) || S.meta; } catch (e) { /* ignore */ }
        }
        if (token !== S.abortToken) return;
        const pieces = buildChunks(tr.segments, (S.meta && S.meta.duration) || 0);
        if (!pieces.length) throw new Error('Altyazı mətni boş görünür');
        const total = pieces.length;
        setUi({ status: 'Tərcümə olunur…', progress: 0, hint: 'Tərcümə: 0 / ' + total });
        const dsts = await translateAll(pieces.map((p) => p.src), token, (done, all) => {
          if (token !== S.abortToken) {
            setUi({ progress: done / all, hint: 'Tərcümə: ' + done + ' / ' + all });
          }
        });
        if (token !== S.abortToken) return;
        plan = {
          v: PLAN_VERSION,
          chunks: pieces.map((p, i) => ({
            start: p.start,
            end: p.end,
            src: p.src,
            dst: dsts[i] || p.src,
          })),
        };
        savePlan(vid, plan);
      }

      if (token !== S.abortToken) return;

      disposeChunkAudio();
      S.chunks = plan.chunks.map((c) => ({
        start: Number(c.start),
        end: Number(c.end),
        src: String(c.src || ''),
        dst: String(c.dst || c.src || ''),
        audio: null,
        audioState: 'idle',
        attempts: 0,
        played: false,
      }));

      // per-video automatic tuning (voice + speech rate)
      S.auto = computeAutoTune(S.chunks, S.meta);

      await prepareAudioAndStart(token);
    } catch (err) {
      if (token !== S.abortToken) return;
      console.warn('[Voice Studio]', err);
      disposeLive();
      S.preparing = false;
      S.sessionActive = false;
      stopTicker();
      stopAudio();
      setUi({
        status: 'Xəta',
        error: (err && err.message) || String(err),
        hint: '',
        progress: 0,
        btnText: 'Dublajı başlat',
        btnDisabled: false,
      });
    }
  }

  function stopDubbing(opts) {
    S.abortToken++;
    stopTicker();
    S.sessionActive = false;
    S.preparing = false;
    stopAudio();
    disposeLive();
    S.auto = null;
    const v = getVideo();
    if (v) resetOriginalToBase(v);
    hideSubtitleEl();
    disposeChunkAudio();
    S.chunks = [];
    S.currentIdx = -1;
    S.lastT = 0;
    if (!opts || !opts.silent) {
      updatePanelReadyState();
    }
  }

  /* ------------------------------------------------------------------ */
  /* navigation & initialization                                         */
  /* ------------------------------------------------------------------ */

  function onLocationCheck() {
    const vid = currentVideoId();
    if (vid === S.videoId) {
      // still make sure hooks are attached once the player exists
      if (vid) ensureVideoHooks();
      return;
    }

    if (S.sessionActive || S.preparing) stopDubbing({ silent: true });
    S.videoId = vid;
    S.meta = null;
    S.metaTries = 0;
    S.transcriptInfo = null;
    S.auto = null;
    disposeChunkAudio();
    S.chunks = [];
    S.abortToken++;
    const nav = ++S.navToken;

    if (!vid) {
      hidePanel();
      return;
    }

    showPanel();
    ensureVideoHooks();
    updatePanelReadyState();
    refreshMetaFor(vid).then((meta) => {
      if (nav !== S.navToken || S.videoId !== vid) return;
      if (meta && meta.videoId === vid) S.meta = meta;
      updatePanelReadyState();
    }).catch(() => {});
  }

  function init() {
    loadSettings().then(() => {
      applySettingsToPanel();
      onLocationCheck();
      setInterval(onLocationCheck, 900);
      window.addEventListener('yt-navigate-finish', () => setTimeout(onLocationCheck, 120));
      window.addEventListener('yt-page-data-updated', () => setTimeout(onLocationCheck, 200));
    });
    try {
      chrome.storage.onChanged.addListener(onStorageChanged);
    } catch (e) { /* ignore */ }
  }

  /* ------------------------------------------------------------------ */
  /* messages from popup / background                                    */
  /* ------------------------------------------------------------------ */

  try {
    chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
      if (!msg || typeof msg !== 'object') return;
      if (msg.type === 'vs-get-status') {
        sendResponse({
          ok: true,
          status: S.ui.status,
          hint: S.ui.hint,
          error: S.ui.error,
          active: S.sessionActive,
          preparing: S.preparing,
          videoId: S.videoId,
          hasMeta: !!S.meta,
          chunks: S.chunks.length,
          live: !!(S.live && S.live.active),
          liveLines: S.live ? S.live.lines.length : 0,
          auto: autoSummary(),
          autoVoice: effectiveVoice(),
          autoRate: effectiveRate(),
        });
        return;
      }
      if (msg.type === 'vs-clear-cache') {
        (async () => {
          try {
            if (S.sessionActive || S.preparing) stopDubbing({ silent: true });
            disposeChunkAudio();
            S.chunks = [];
            await idbClear('audio');
            await idbClear('plans');
            updatePanelReadyState();
            sendResponse({ ok: true });
          } catch (e) {
            sendResponse({ ok: false, error: (e && e.message) || String(e) });
          }
        })();
        return true;
      }
    });
  } catch (e) { /* ignore */ }

  // small hook for diagnostics / automated tests (isolated world only)
  try {
    window.__vsTest = {
      state: S,
      start: () => startDubbing(),
      stop: () => stopDubbing({ user: true }),
      forceLive: () => { if (S.meta) S.meta.isLive = true; },
      computeAutoTune,
      live: () => (S.live ? {
        active: S.live.active, lines: S.live.lines.length, queue: S.live.queue.length,
        current: S.live.current ? (S.live.current.dst || S.live.current.src) : '',
        rate: S.live.autoRate, ratePct: S.live.ratePct, failed: S.live.failed, skipped: S.live.skipped,
        lastDst: S.live.lines.length ? S.live.lines[S.live.lines.length - 1].dst : '',
        tail: S.live.tailWords.join(' '),
      } : null),
    };
  } catch (e) { /* ignore */ }

  init();
})();
