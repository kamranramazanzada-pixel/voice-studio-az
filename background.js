/*
 * Voice Studio — background service worker
 * ------------------------------------------------------------
 * Handles network calls on behalf of the content script:
 *   1) translate(texts)  -> Azerbaijani translations
 *        - Google Translate (free gtx endpoint), newline-batched
 *        - fallback: Microsoft Translator signed mobile API
 *   2) tts(text, opts)   -> base64 MP3 audio
 *        - "free" engine : Microsoft Translator mobile token -> Azure Speech neural voice
 *                          (az-AZ-BanuNeural / az-AZ-BabekNeural), no API key needed
 *        - "azure" engine: user's own Azure Speech key + region
 */

'use strict';

const OUTPUT_FORMAT = 'audio-24khz-48kbitrate-mono-mp3';
const ALLOWED_VOICES = ['az-AZ-BanuNeural', 'az-AZ-BabekNeural'];
const MS_SIGN_KEY_B64 = 'oik6PdDdMnOXemTbwvMn9de/h9lFnfBaCWbGMMZqqoSaQaqUOqjVGm5NqsmjcBI1x+sS9ugjB55HEJWRiFXYFw==';
const MS_ENDPOINT_URL = 'https://dev.microsofttranslator.com/apps/endpoint?api-version=1.0';
const MS_TRANSLATE_URL = 'https://api.cognitive.microsofttranslator.com/translate?api-version=3.0&to=az';
const GOOGLE_TRANSLATE_URL = 'https://translate.googleapis.com/translate_a/single';

/* ------------------------------------------------------------------ */
/* helpers                                                             */
/* ------------------------------------------------------------------ */

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function randomHex(bytes) {
  const arr = new Uint8Array(bytes);
  crypto.getRandomValues(arr);
  let out = '';
  for (let i = 0; i < arr.length; i++) out += arr[i].toString(16).padStart(2, '0');
  return out;
}

function base64ToBytes(b64) {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function bytesToBase64(bytes) {
  const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let bin = '';
  const CHUNK = 0x8000;
  for (let i = 0; i < u8.length; i += CHUNK) {
    bin += String.fromCharCode.apply(null, u8.subarray(i, i + CHUNK));
  }
  return btoa(bin);
}

function bytesToB64Url(bytes) {
  return bytesToBase64(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

async function fetchWithTimeout(url, options, timeoutMs, externalSignal) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs || 25000);
  let onAbort = null;
  if (externalSignal) {
    if (externalSignal.aborted) ctrl.abort();
    else {
      onAbort = () => ctrl.abort();
      externalSignal.addEventListener('abort', onAbort, { once: true });
    }
  }
  try {
    return await fetch(url, Object.assign({}, options || {}, { signal: ctrl.signal }));
  } finally {
    clearTimeout(timer);
    if (externalSignal && onAbort) externalSignal.removeEventListener('abort', onAbort);
  }
}

async function fetchWithRetry(url, options, { attempts = 2, timeoutMs = 25000, retryDelayMs = 600 } = {}) {
  let lastErr = null;
  for (let i = 0; i < attempts; i++) {
    try {
      const res = await fetchWithTimeout(url, options, timeoutMs);
      // retry only transient server errors
      if (res.status >= 500 && i < attempts - 1) {
        lastErr = new Error('HTTP ' + res.status);
        await sleep(retryDelayMs * (i + 1));
        continue;
      }
      return res;
    } catch (err) {
      lastErr = err;
      if (i < attempts - 1) await sleep(retryDelayMs * (i + 1));
    }
  }
  throw lastErr || new Error('Network error');
}

/* ------------------------------------------------------------------ */
/* Microsoft mobile-app signature (HMAC-SHA256)                        */
/* ------------------------------------------------------------------ */

const WEEKDAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

function msDateString() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return (
    WEEKDAYS[d.getUTCDay()] + ', ' + p(d.getUTCDate()) + ' ' + MONTHS[d.getUTCMonth()] + ' ' +
    d.getUTCFullYear() + ' ' + p(d.getUTCHours()) + ':' + p(d.getUTCMinutes()) + ':' + p(d.getUTCSeconds()) + 'gmt'
  );
}

let hmacKeyPromise = null;
function getHmacKey() {
  if (!hmacKeyPromise) {
    hmacKeyPromise = crypto.subtle.importKey(
      'raw',
      base64ToBytes(MS_SIGN_KEY_B64),
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['sign']
    );
  }
  return hmacKeyPromise;
}

async function msSign(fullUrl) {
  const withoutScheme = fullUrl.split('://')[1];
  const encodedUrl = encodeURIComponent(withoutScheme);
  const uid = randomHex(16);
  const date = msDateString();
  const toSign = ('MSTranslatorAndroidApp' + encodedUrl + date + uid).toLowerCase();
  const key = await getHmacKey();
  const sigBuf = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(toSign));
  const sigB64 = bytesToBase64(new Uint8Array(sigBuf));
  return 'MSTranslatorAndroidApp::' + sigB64 + '::' + date + '::' + uid;
}

/* ------------------------------------------------------------------ */
/* Translation                                                         */
/* ------------------------------------------------------------------ */

function splitIntoBatches(texts, maxCount, maxChars) {
  const batches = [];
  let cur = [];
  let chars = 0;
  for (const raw of texts) {
    const t = String(raw == null ? '' : raw).replace(/\s+/g, ' ').trim();
    if (cur.length && (cur.length >= maxCount || chars + t.length > maxChars)) {
      batches.push(cur);
      cur = [];
      chars = 0;
    }
    cur.push(t);
    chars += t.length;
  }
  if (cur.length) batches.push(cur);
  return batches;
}

async function googleTranslateBatch(batch) {
  // The gtx endpoint accepts POSTed form data; joining lines with "\n" keeps 1:1 order
  // as long as every line is non-empty and the response keeps the newlines.
  const joined = batch.join('\n');
  const body = new URLSearchParams({
    q: joined,
    sl: 'auto',
    tl: 'az',
    dt: 't',
    client: 'gtx',
  }).toString();
  const res = await fetchWithRetry(GOOGLE_TRANSLATE_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8' },
    body,
  }, { attempts: 2, timeoutMs: 20000 });
  if (!res.ok) throw new Error('Google translate HTTP ' + res.status);
  const data = await res.json();
  if (!Array.isArray(data) || !Array.isArray(data[0])) throw new Error('Google translate: unexpected response');
  const translated = data[0].map((seg) => (Array.isArray(seg) && typeof seg[0] === 'string' ? seg[0] : '')).join('');
  const parts = translated.split('\n').map((s) => s.trim());
  if (parts.length !== batch.length) throw new Error('Google translate: line mismatch (' + parts.length + '/' + batch.length + ')');
  return parts.map((p, i) => (p ? p : batch[i]));
}

async function msTranslateBatch(batch) {
  const res = await fetchWithRetry(MS_TRANSLATE_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-MT-Signature': await msSign(MS_TRANSLATE_URL),
    },
    body: JSON.stringify(batch.map((Text) => ({ Text }))),
  }, { attempts: 2, timeoutMs: 25000 });
  if (!res.ok) throw new Error('Microsoft translate HTTP ' + res.status);
  const data = await res.json();
  if (!Array.isArray(data) || data.length !== batch.length) throw new Error('Microsoft translate: unexpected response');
  return data.map((item, i) => {
    const t = item && item.translations && item.translations[0] && item.translations[0].text;
    return typeof t === 'string' && t ? t : batch[i];
  });
}

/**
 * Translate an array of strings into Azerbaijani.
 * Tries Google first (batched by lines), falls back to Microsoft's signed API.
 * @param {string[]} texts
 * @returns {Promise<string[]>}
 */
async function translateTexts(texts) {
  if (!Array.isArray(texts) || !texts.length) return [];
  const clean = texts.map((t) => String(t == null ? '' : t).replace(/\s+/g, ' ').trim());
  const out = new Array(clean.length).fill('');

  const batches = splitIntoBatches(clean, 20, 1200);
  let idx = 0;

  // Attempt 1: Google (fast, good az quality)
  let googleOk = true;
  const googleOut = [];
  for (const batch of batches) {
    try {
      const res = await googleTranslateBatch(batch);
      googleOut.push(...res);
      idx += batch.length;
    } catch (err) {
      googleOk = false;
      break;
    }
  }
  if (googleOk && googleOut.length === clean.length) return googleOut;

  // Attempt 2: Microsoft signed translate (strict 1:1 mapping)
  const msBatches = splitIntoBatches(clean, 20, 3000);
  for (const batch of msBatches) {
    const res = await msTranslateBatch(batch);
    for (let i = 0; i < batch.length; i++) out[idx + i] = res[i];
    idx += batch.length;
  }
  return out.map((v, i) => v || clean[i]);
}

/* ------------------------------------------------------------------ */
/* TTS                                                                 */
/* ------------------------------------------------------------------ */

let endpointCache = { token: '', region: '', expiresAt: 0 };
let endpointInflight = null;

function parseJwtExp(token) {
  try {
    const part = String(token).split('.')[1];
    const payload = JSON.parse(atob(part.replace(/-/g, '+').replace(/_/g, '/')));
    if (payload && typeof payload.exp === 'number') return payload.exp * 1000;
  } catch (e) { /* ignore */ }
  return 0;
}

async function readEndpointFromSession() {
  try {
    if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.session) {
      const got = await chrome.storage.session.get('vsMsEndpoint');
      const ep = got && got.vsMsEndpoint;
      if (ep && ep.token && ep.region && ep.expiresAt > Date.now() + 60000) {
        endpointCache = ep;
        return ep;
      }
    }
  } catch (e) { /* ignore */ }
  return null;
}

async function writeEndpointToSession(ep) {
  try {
    if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.session) {
      await chrome.storage.session.set({ vsMsEndpoint: ep });
    }
  } catch (e) { /* ignore */ }
}

async function getMsEndpoint(forceRefresh) {
  if (!forceRefresh) {
    if (endpointCache.token && endpointCache.expiresAt > Date.now() + 60000) return endpointCache;
    const fromSession = await readEndpointFromSession();
    if (fromSession) return fromSession;
  }
  if (endpointInflight) return endpointInflight;
  endpointInflight = (async () => {
    const res = await fetchWithRetry(MS_ENDPOINT_URL, {
      method: 'POST',
      headers: {
        'Accept-Language': 'zh-Hans',
        'X-ClientVersion': '4.0.530a 5fe1dc6c',
        'X-UserId': '0f04d16a175c411e',
        'X-HomeGeographicRegion': 'zh-Hans-CN',
        'X-ClientTraceId': randomHex(16),
        'X-MT-Signature': await msSign(MS_ENDPOINT_URL),
        'Content-Type': 'application/json; charset=utf-8',
      },
      body: '',
    }, { attempts: 3, timeoutMs: 20000, retryDelayMs: 700 });
    if (!res.ok) throw new Error('Microsoft endpoint HTTP ' + res.status);
    const data = await res.json();
    if (!data || !data.t || !data.r) throw new Error('Microsoft endpoint: unexpected response');
    const exp = parseJwtExp(data.t) || (Date.now() + 9 * 60 * 1000);
    const ep = { token: data.t, region: String(data.r), expiresAt: exp };
    endpointCache = ep;
    await writeEndpointToSession(ep);
    return ep;
  })();
  try {
    return await endpointInflight;
  } finally {
    endpointInflight = null;
  }
}

const ALLOWED_ORIGIN = /^[a-z0-9-]+$/i;

function xmlEscape(s) {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function normalizeRate(rate) {
  const r = String(rate == null ? '0%' : rate).trim();
  if (/^[+-]?\d{1,3}%$/.test(r)) {
    if (r.charAt(0) === '+' || r.charAt(0) === '-' || r === '0%') return r;
    return '+' + r;
  }
  return '0%';
}

function buildSsml(text, voice, rate) {
  const v = ALLOWED_VOICES.includes(voice) ? voice : ALLOWED_VOICES[0];
  const prosody = normalizeRate(rate);
  return (
    "<speak version='1.0' xmlns='http://www.w3.org/2001/10/synthesis' xml:lang='en-US'>" +
    "<voice name='" + v + "'><prosody rate='" + prosody + "' pitch='+0Hz'>" +
    xmlEscape(text) +
    '</prosody></voice></speak>'
  );
}

async function synthesizeFree(ssml) {
  for (let attempt = 0; attempt < 2; attempt++) {
    const ep = await getMsEndpoint(attempt > 0);
    const url = 'https://' + ep.region + '.tts.speech.microsoft.com/cognitiveservices/v1';
    let res;
    try {
      res = await fetchWithTimeout(url, {
        method: 'POST',
        headers: {
          'Authorization': ep.token,
          'Content-Type': 'application/ssml+xml',
          'X-Microsoft-OutputFormat': OUTPUT_FORMAT,
        },
        body: ssml,
      }, 30000);
    } catch (err) {
      if (attempt === 0) { await sleep(600); continue; }
      throw err;
    }
    if ((res.status === 400 || res.status === 401 || res.status === 403) && attempt === 0) {
      // token expired / revoked -> refresh once
      endpointCache = { token: '', region: '', expiresAt: 0 };
      continue;
    }
    if (!res.ok) {
      let detail = '';
      try { detail = (await res.text()).slice(0, 160); } catch (e) { /* ignore */ }
      throw new Error('Microsoft TTS HTTP ' + res.status + (detail ? ' — ' + detail.replace(/\s+/g, ' ').trim() : ''));
    }
    const buf = await res.arrayBuffer();
    if (!buf || buf.byteLength < 400) throw new Error('Microsoft TTS: empty audio');
    return buf;
  }
  throw new Error('Microsoft TTS: authentication failed');
}

async function synthesizeAzure(ssml, key, region) {
  const r = String(region || '').trim().toLowerCase();
  const k = String(key || '').trim();
  if (!k || !r) throw new Error('Azure açarı və region təyin olunmayıb (genişlənmə pəncərəsindən əlavə edin)');
  if (!ALLOWED_ORIGIN.test(r)) throw new Error('Azure region adı yanlışdır');
  const url = 'https://' + r + '.tts.speech.microsoft.com/cognitiveservices/v1';
  const res = await fetchWithTimeout(url, {
    method: 'POST',
    headers: {
      'Ocp-Apim-Subscription-Key': k,
      'Content-Type': 'application/ssml+xml',
      'X-Microsoft-OutputFormat': OUTPUT_FORMAT,
    },
    body: ssml,
  }, 30000);
  if (!res.ok) {
    let detail = '';
    try { detail = (await res.text()).slice(0, 160); } catch (e) { /* ignore */ }
    throw new Error('Azure TTS HTTP ' + res.status + (detail ? ' — ' + detail.replace(/\s+/g, ' ').trim() : ''));
  }
  const buf = await res.arrayBuffer();
  if (!buf || buf.byteLength < 400) throw new Error('Azure TTS: empty audio');
  return buf;
}

// small in-memory hot cache (service worker can be restarted at any time)
const ttsMemory = new Map();
const TTS_MEMORY_MAX = 80;

function ttsCacheKey(text, voice, rate, engine) {
  let h = 5381;
  const s = text + '|' + voice + '|' + rate;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0;
  return engine + '|' + h.toString(36) + '|' + s.length;
}

async function synthesizeSpeech({ text, voice, rate, engine, azureKey, azureRegion }) {
  const clean = String(text == null ? '' : text).replace(/\s+/g, ' ').trim();
  if (!clean) throw new Error('Boş mətn');
  const v = ALLOWED_VOICES.includes(voice) ? voice : ALLOWED_VOICES[0];
  const r = normalizeRate(rate);
  const eng = engine === 'azure' ? 'azure' : 'free';
  const key = ttsCacheKey(clean, v, r, eng);
  const hit = ttsMemory.get(key);
  if (hit) return hit;

  const ssml = buildSsml(clean, v, r);
  const buf = eng === 'azure'
    ? await synthesizeAzure(ssml, azureKey, azureRegion)
    : await synthesizeFree(ssml);
  const result = { audioBase64: bytesToBase64(buf), mime: 'audio/mpeg' };
  ttsMemory.set(key, result);
  if (ttsMemory.size > TTS_MEMORY_MAX) {
    const first = ttsMemory.keys().next().value;
    ttsMemory.delete(first);
  }
  return result;
}

/* ------------------------------------------------------------------ */
/* Message router                                                      */
/* ------------------------------------------------------------------ */

async function handleMessage(msg) {
  if (!msg || typeof msg !== 'object') return { ok: false, error: 'Invalid message' };
  switch (msg.type) {
    case 'ping':
      return { ok: true, pong: true };
    case 'translate': {
      try {
        const translations = await translateTexts(msg.texts || []);
        return { ok: true, translations };
      } catch (err) {
        return { ok: false, error: (err && err.message) || String(err) };
      }
    }
    case 'tts': {
      try {
        const out = await synthesizeSpeech(msg);
        return Object.assign({ ok: true }, out);
      } catch (err) {
        return { ok: false, error: (err && err.message) || String(err) };
      }
    }
    default:
      return { ok: false, error: 'Unknown message type' };
  }
}

if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.onMessage) {
  chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
    handleMessage(msg).then(sendResponse).catch((err) => {
      sendResponse({ ok: false, error: (err && err.message) || String(err) });
    });
    return true; // async response
  });
}

// exported for Node-based unit tests (ignored in the browser service worker)
if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    translateTexts,
    synthesizeSpeech,
    handleMessage,
    msSign,
    buildSsml,
    normalizeRate,
    ttsCacheKey,
    _resetCaches() { ttsMemory.clear(); endpointCache = { token: '', region: '', expiresAt: 0 }; },
  };
}
