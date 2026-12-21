// Detects who is speaking in a Google Meet call and reports speaking spans
// (wall-clock milliseconds) to the background worker, which forwards them to
// the Meetily desktop app. No captions are used.
//
// Signals:
//  - You: level of the microphone track Meet is sending (page-audio.js).
//  - Others: received audio level (page-audio.js) attributed to a participant
//    by the speaking animation on their Meet tile, or to the only other
//    participant in a one-to-one call.
(() => {
  const TICK_MS = 100;
  const FLUSH_MS = 1000;
  const SCAN_MS = 1000;
  const HANGOVER_MS = 400;
  const PROBE_STALE_MS = 1000;
  const TILE_ACTIVITY_WINDOW_MS = 600;
  const TILE_ACTIVITY_MIN_MUTATIONS = 2;

  // Meet's markup is obfuscated and changes; keep every DOM assumption here.
  const TILE_SELECTOR = '[data-participant-id]';
  const TILE_ID_ATTRIBUTE = 'data-participant-id';
  const SELF_MARKER_SELECTOR = '[data-self-name]';
  const NAME_SELECTORS = ['[data-self-name]', '.notranslate'];
  const SELF_LABELS = /^(you|vous|moi|toi)$/i;

  const settings = { selfName: '', debug: false, selfThreshold: 0.03, remoteThreshold: 0.02 };
  const tiles = new Map(); // participant id -> { element, observer, name, isSelf, mutations }
  const openSpans = new Map(); // name -> { start, lastActive }
  let closedSpans = [];
  let lastSpeaking = new Set();
  const probe = { self: 0, remote: 0, at: 0, selfActiveAt: 0, remoteActiveAt: 0 };
  let debugPanel = null;

  chrome.storage.local.get(settings).then((stored) => Object.assign(settings, stored));
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local') return;
    for (const [key, { newValue }] of Object.entries(changes)) {
      if (key in settings) settings[key] = newValue;
    }
    if (!settings.debug) clearDebug();
  });

  window.addEventListener('message', (event) => {
    const data = event.data;
    if (event.source !== window || !data || data.source !== 'meetily-audio-probe') return;
    const now = Date.now();
    probe.self = Number(data.self) || 0;
    probe.remote = Number(data.remote) || 0;
    probe.at = now;
    if (probe.self >= settings.selfThreshold) probe.selfActiveAt = now;
    if (probe.remote >= settings.remoteThreshold) probe.remoteActiveAt = now;
  });

  function cleanName(value) {
    const text = (value || '').replace(/\s+/g, ' ').trim();
    return text.length > 0 && text.length <= 80 ? text : '';
  }

  function readTileName(element) {
    for (const selector of NAME_SELECTORS) {
      for (const node of element.querySelectorAll(selector)) {
        const name = cleanName(node.textContent) || cleanName(node.getAttribute('data-self-name'));
        if (name) return name;
      }
    }
    return cleanName(element.getAttribute('aria-label'));
  }

  function attachTile(element) {
    const tile = { element, name: '', isSelf: false, mutations: [] };
    // The speaking animation toggles classes inside the tile; video frames do not.
    tile.observer = new MutationObserver((records) => {
      if (element.matches(':hover')) return; // hover controls also toggle classes
      const now = Date.now();
      for (const record of records) {
        if (record.target.nodeName !== 'VIDEO') tile.mutations.push(now);
      }
    });
    tile.observer.observe(element, { attributes: true, attributeFilter: ['class'], subtree: true });
    return tile;
  }

  function scanTiles() {
    const found = new Map();
    for (const element of document.querySelectorAll(TILE_SELECTOR)) {
      if (element.parentElement && element.parentElement.closest(TILE_SELECTOR)) continue;
      const id = element.getAttribute(TILE_ID_ATTRIBUTE);
      if (id && !found.has(id)) found.set(id, element);
    }

    for (const [id, tile] of tiles) {
      if (found.get(id) !== tile.element) {
        tile.observer.disconnect();
        tile.element.style.outline = '';
        tiles.delete(id);
      }
    }

    for (const [id, element] of found) {
      let tile = tiles.get(id);
      if (!tile) {
        tile = attachTile(element);
        tiles.set(id, tile);
      }
      tile.name = readTileName(element) || tile.name || `Participant ${tiles.size}`;
      tile.isSelf =
        Boolean(element.querySelector(SELF_MARKER_SELECTOR)) ||
        SELF_LABELS.test(tile.name) ||
        (settings.selfName !== '' && tile.name === settings.selfName);
    }
  }

  function selfName(selfTile) {
    if (settings.selfName) return settings.selfName;
    if (selfTile && !SELF_LABELS.test(selfTile.name)) return selfTile.name;
    return 'Me';
  }

  function tileActive(tile, now) {
    tile.mutations = tile.mutations.filter((t) => now - t < TILE_ACTIVITY_WINDOW_MS);
    return tile.mutations.length >= TILE_ACTIVITY_MIN_MUTATIONS;
  }

  function detectSpeakers(now) {
    const speaking = new Set();
    const all = [...tiles.values()];
    const selfTile = all.find((tile) => tile.isSelf);
    const others = all.filter((tile) => !tile.isSelf);
    const probeFresh = now - probe.at < PROBE_STALE_MS;

    const selfSpeaking = probeFresh
      ? now - probe.selfActiveAt < HANGOVER_MS
      : Boolean(selfTile && tileActive(selfTile, now));
    if (selfSpeaking) speaking.add(selfName(selfTile));

    // Without the audio probe, fall back to tile animations alone.
    const remoteAudible = probeFresh ? now - probe.remoteActiveAt < HANGOVER_MS : true;
    const activeOthers = others.filter((tile) => tileActive(tile, now));
    // Layout changes restyle every tile at once; that is not speech.
    const layoutChurn = others.length >= 3 && activeOthers.length > others.length / 2;
    if (remoteAudible && !layoutChurn) {
      if (activeOthers.length > 0) {
        activeOthers.forEach((tile) => speaking.add(tile.name));
      } else if (probeFresh && others.length === 1) {
        speaking.add(others[0].name);
      }
    }
    return speaking;
  }

  function tick() {
    const now = Date.now();
    const speaking = detectSpeakers(now);

    for (const name of speaking) {
      const span = openSpans.get(name);
      if (span) span.lastActive = now;
      else openSpans.set(name, { start: now, lastActive: now });
    }
    for (const [name, span] of openSpans) {
      if (!speaking.has(name)) {
        closedSpans.push({ name, start_ms: span.start, end_ms: span.lastActive + TICK_MS });
        openSpans.delete(name);
      }
    }

    lastSpeaking = speaking;
    if (settings.debug) renderDebug(now);
  }

  function flush() {
    const now = Date.now();
    // Report ongoing speech too, in slices, so Meetily stays close to live.
    for (const [name, span] of openSpans) {
      if (now - span.start >= FLUSH_MS) {
        closedSpans.push({ name, start_ms: span.start, end_ms: now });
        span.start = now;
      }
    }
    const events = closedSpans.filter((event) => event.end_ms > event.start_ms);
    closedSpans = [];
    if (events.length === 0) return;
    try {
      chrome.runtime.sendMessage({ type: 'speaker-activity', events }).catch(() => {});
    } catch (_) {
      // The extension was reloaded; this page's script is orphaned.
    }
  }

  function meetingCode() {
    const match = window.location.pathname.match(/^\/([a-z]{3}-[a-z]{4}-[a-z]{3})/);
    return match ? match[1] : null;
  }

  function renderDebug(now) {
    for (const tile of tiles.values()) {
      const speaking = lastSpeaking.has(tile.isSelf ? selfName(tile) : tile.name);
      tile.element.style.outline = speaking ? '3px solid #22c55e' : '1px dashed #f59e0b';
    }
    if (!debugPanel) {
      debugPanel = document.createElement('div');
      debugPanel.style.cssText =
        'position:fixed;top:8px;left:8px;z-index:2147483647;padding:6px 8px;border-radius:6px;' +
        'background:rgba(0,0,0,.75);color:#fff;font:12px/1.4 monospace;pointer-events:none;white-space:pre';
      document.body.appendChild(debugPanel);
    }
    const probeState = now - probe.at < PROBE_STALE_MS ? 'on' : 'off';
    debugPanel.textContent =
      `Meetily debug  probe:${probeState}  tiles:${tiles.size}\n` +
      `mic ${probe.self.toFixed(3)} / ${settings.selfThreshold}   remote ${probe.remote.toFixed(3)} / ${settings.remoteThreshold}\n` +
      `speaking: ${[...lastSpeaking].join(', ') || '-'}`;
  }

  function clearDebug() {
    for (const tile of tiles.values()) tile.element.style.outline = '';
    if (debugPanel) {
      debugPanel.remove();
      debugPanel = null;
    }
  }

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (message && message.type === 'meet-state') {
      const now = Date.now();
      sendResponse({
        meetingCode: meetingCode(),
        inCall: tiles.size > 0,
        probeActive: now - probe.at < PROBE_STALE_MS,
        participants: [...tiles.values()].map((tile) => {
          const name = tile.isSelf ? selfName(tile) : tile.name;
          return { name, isSelf: tile.isSelf, speaking: lastSpeaking.has(name) };
        }),
      });
    }
  });

  scanTiles();
  setInterval(scanTiles, SCAN_MS);
  setInterval(tick, TICK_MS);
  setInterval(flush, FLUSH_MS);
})();
