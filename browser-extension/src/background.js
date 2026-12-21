// Forwards speaking spans from Meet tabs to the Meetily desktop app over its
// loopback bridge (see frontend/src-tauri/src/meet_bridge).

const BRIDGE_URL = 'http://127.0.0.1:47811';
const MAX_PENDING_EVENTS = 2000;
const MAX_EVENT_AGE_MS = 60_000;

// Spans that could not be delivered yet (Meetily closed or restarting).
let pending = [];
let inFlight = false;

function prune(events) {
  const cutoff = Date.now() - MAX_EVENT_AGE_MS;
  return events.filter((event) => event.end_ms >= cutoff).slice(-MAX_PENDING_EVENTS);
}

async function postActivity(events) {
  pending = prune(pending.concat(events));
  if (inFlight) return { queued: true };
  inFlight = true;
  const batch = pending;
  pending = [];
  try {
    const response = await fetch(`${BRIDGE_URL}/v1/speaker-activity`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ events: batch }),
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return await response.json();
  } catch (_) {
    pending = prune(batch.concat(pending));
    return { error: 'unreachable' };
  } finally {
    inFlight = false;
  }
}

async function bridgeStatus() {
  try {
    const response = await fetch(`${BRIDGE_URL}/v1/status`);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return { connected: true, ...(await response.json()) };
  } catch (_) {
    return { connected: false };
  }
}

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message && message.type === 'speaker-activity' && Array.isArray(message.events)) {
    postActivity(message.events).then(sendResponse);
    return true;
  }
  if (message && message.type === 'bridge-status') {
    bridgeStatus().then(sendResponse);
    return true;
  }
  return false;
});
