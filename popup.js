/* Voice Studio — popup settings */
(function () {
  'use strict';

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

  const $ = (id) => document.getElementById(id);
  const el = {
    voice: $('voice'),
    voiceSeg: $('voiceSeg'),
    voiceButtons: Array.from(document.querySelectorAll('#voiceSeg .seg-btn')),
    autoTune: $('autoTune'),
    speed: $('speed'),
    speedNote: $('speedNote'),
    orig: $('orig'),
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
      autoTune: !!el.autoTune.checked,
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

  function syncVoiceButtons() {
    const current = el.voice.value;
    for (const b of el.voiceButtons) {
      const on = b.dataset.voice === current;
      b.classList.toggle('active', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    }
  }

  function syncAutoTune() {
    const on = !!el.autoTune.checked;
    el.speed.disabled = on;
    el.speedNote.hidden = !on;
  }

  function syncEngineBox() {
    const isAzure = el.engine.value === 'azure';
    el.azureBox.hidden = !isAzure;
    el.freeNote.hidden = isAzure;
  }

  function applyToUi() {
    el.voice.value = settings.voice;
    el.autoTune.checked = settings.autoTune !== false;
    el.orig.value = settings.originalMode;
    el.speed.value = settings.ttsSpeed;
    el.subs.checked = !!settings.showSubtitles;
    el.engine.value = settings.engine === 'azure' ? 'azure' : 'free';
    el.azureKey.value = settings.azureKey || '';
    el.azureRegion.value = settings.azureRegion || '';
    syncVoiceButtons();
    syncAutoTune();
    syncEngineBox();
  }

  function load() {
    chrome.storage.sync.get({ vsSettings: DEFAULTS }, (got) => {
      void chrome.runtime.lastError;
      settings = Object.assign({}, DEFAULTS, (got && got.vsSettings) || {});
      applyToUi();
      loaded = true;
    });
  }

  function onSettingChanged(key) {
    if (!loaded) return;
    if (key === 'engine') syncEngineBox();
    if (key === 'voice') syncVoiceButtons();
    if (key === 'autoTune') syncAutoTune();
    persist();
    if (key === 'azureRegion') el.azureRegion.value = settings.azureRegion;
    refreshStatus();
  }

  function bind() {
    for (const key of ['voice', 'autoTune', 'orig', 'speed', 'subs', 'engine', 'azureKey', 'azureRegion']) {
      el[key].addEventListener('change', () => onSettingChanged(key));
    }
    for (const b of el.voiceButtons) {
      b.addEventListener('click', () => {
        if (!loaded) return;
        el.voice.value = b.dataset.voice;
        onSettingChanged('voice');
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
      if (res.live) {
        setStatus('Canlı dublaj işləyir — ' + (res.liveLines || 0) + ' sətir', 'on');
      } else {
        setStatus('Dublaj işləyir — ' + (res.chunks || 0) + ' seqment' + (res.auto ? ' · ' + res.auto : ''), 'on');
      }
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
