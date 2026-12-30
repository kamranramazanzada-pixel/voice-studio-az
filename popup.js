/* Voice Studio — popup settings */
(function () {
  'use strict';

  const DEFAULTS = {
    voice: 'az-AZ-BanuNeural',
    ttsSpeed: '0%',
    originalMode: 'duck',
    showSubtitles: true,
    engine: 'free',
    azureKey: '',
    azureRegion: '',
  };

  const $ = (id) => document.getElementById(id);
  const el = {
    voice: $('voice'),
    orig: $('orig'),
    speed: $('speed'),
    subs: $('subs'),
    engine: $('engine'),
    azureKey: $('azureKey'),
    azureRegion: $('azureRegion'),
    azureBox: $('azure-box'),
    freeNote: $('free-note'),
    status: $('status'),
    dot: $('dot'),
    clearCache: $('clearCache'),
  };

  let settings = Object.assign({}, DEFAULTS);
  let loaded = false;

  function persist() {
    const next = Object.assign({}, settings, {
      voice: el.voice.value,
      originalMode: el.orig.value,
      ttsSpeed: el.speed.value,
      showSubtitles: !!el.subs.checked,
      engine: el.engine.value,
      azureKey: el.azureKey.value.trim(),
      azureRegion: el.azureRegion.value.trim().toLowerCase(),
    });
    settings = next;
    chrome.storage.sync.set({ vsSettings: next }, () => { void chrome.runtime.lastError; });
  }

  function applyToUi() {
    el.voice.value = settings.voice;
    el.orig.value = settings.originalMode;
    el.speed.value = settings.ttsSpeed;
    el.subs.checked = !!settings.showSubtitles;
    el.engine.value = settings.engine === 'azure' ? 'azure' : 'free';
    el.azureKey.value = settings.azureKey || '';
    el.azureRegion.value = settings.azureRegion || '';
    syncEngineBox();
  }

  function syncEngineBox() {
    const isAzure = el.engine.value === 'azure';
    el.azureBox.hidden = !isAzure;
    el.freeNote.hidden = isAzure;
  }

  function load() {
    chrome.storage.sync.get({ vsSettings: DEFAULTS }, (got) => {
      void chrome.runtime.lastError;
      settings = Object.assign({}, DEFAULTS, (got && got.vsSettings) || {});
      applyToUi();
      loaded = true;
    });
  }

  function bind() {
    for (const key of ['voice', 'orig', 'speed', 'subs', 'engine', 'azureKey', 'azureRegion']) {
      el[key].addEventListener('change', () => {
        if (!loaded) return;
        if (key === 'engine') syncEngineBox();
        persist();
        if (key === 'azureRegion') el.azureRegion.value = settings.azureRegion;
        refreshStatus();
      });
    }
  }

  /* ------------------------- active tab status ------------------------- */

  function queryActiveTab() {
    return new Promise((resolve) => {
      try {
        chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
          void chrome.runtime.lastError;
          resolve((tabs && tabs[0]) || null);
        });
      } catch (e) {
        resolve(null);
      }
    });
  }

  function sendToTab(tabId, msg) {
    return new Promise((resolve) => {
      try {
        chrome.tabs.sendMessage(tabId, msg, (res) => {
          void chrome.runtime.lastError;
          resolve(res || null);
        });
      } catch (e) {
        resolve(null);
      }
    });
  }

  function setStatus(text, cls) {
    el.status.textContent = text;
    el.dot.className = 'dot' + (cls ? ' ' + cls : '');
  }

  async function refreshStatus() {
    const tab = await queryActiveTab();
    if (!tab || !/^https:\/\/www\.youtube\.com\//.test(tab.url || '')) {
      setStatus('YouTube video səhifəsi açıq deyil', '');
      el.clearCache.disabled = true;
      return;
    }
    el.clearCache.disabled = false;
    const res = await sendToTab(tab.id, { type: 'vs-get-status' });
    if (!res || !res.ok) {
      setStatus('YouTube səhifəsini yeniləyin (F5)', 'err');
      return;
    }
    if (!res.videoId) {
      setStatus('Video səhifəsi açın', '');
      return;
    }
    if (res.preparing) {
      setStatus(res.hint || res.status || 'Hazırlanır…', 'busy');
      return;
    }
    if (res.active) {
      setStatus('Dublaj işləyir — ' + (res.chunks || 0) + ' seqment', 'on');
      return;
    }
    if (res.error) {
      setStatus(res.error.length > 70 ? res.status || 'Xəta' : res.error, 'err');
      return;
    }
    setStatus(res.status || 'Hazır', '');
  }

  el.clearCache.addEventListener('click', async () => {
    const tab = await queryActiveTab();
    if (!tab) return;
    el.clearCache.disabled = true;
    const res = await sendToTab(tab.id, { type: 'vs-clear-cache' });
    if (res && res.ok) {
      el.clearCache.textContent = 'Keş təmizləndi ✓';
      setTimeout(() => {
        el.clearCache.textContent = 'Keşi təmizlə (audio + tərcümələr)';
        el.clearCache.disabled = false;
        refreshStatus();
      }, 1400);
    } else {
      el.clearCache.disabled = false;
      setStatus('Keş təmizlənə bilmədi', 'err');
    }
  });

  load();
  bind();
  refreshStatus();
  setInterval(refreshStatus, 1200);
})();
