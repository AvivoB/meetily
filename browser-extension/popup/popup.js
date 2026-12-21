const DEFAULTS = { selfName: '', debug: false, selfThreshold: 0.03, remoteThreshold: 0.02 };

const $ = (id) => document.getElementById(id);

function setStatus(id, text, ok) {
  const element = $(id);
  element.textContent = text;
  element.className = ok ? 'ok' : 'warn';
}

async function refreshBridge() {
  const status = await chrome.runtime.sendMessage({ type: 'bridge-status' });
  if (!status || !status.connected) setStatus('bridge', 'Not running', false);
  else setStatus('bridge', status.recording ? 'Recording' : 'Connected, not recording', status.recording);
}

async function refreshCall() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  let state = null;
  if (tab && tab.url && tab.url.startsWith('https://meet.google.com/')) {
    state = await chrome.tabs.sendMessage(tab.id, { type: 'meet-state' }).catch(() => null);
  }
  const list = $('participants');
  list.replaceChildren();
  if (!state) {
    setStatus('call', 'Open a Meet tab', false);
    return;
  }
  if (!state.inCall) {
    setStatus('call', 'Not in a call', false);
    return;
  }
  setStatus('call', state.probeActive ? 'In call' : 'In call (no audio levels)', state.probeActive);
  for (const participant of state.participants) {
    const item = document.createElement('li');
    item.textContent = `${participant.speaking ? '● ' : '○ '}${participant.name}${participant.isSelf ? ' (you)' : ''}`;
    if (participant.speaking) item.className = 'speaking';
    list.appendChild(item);
  }
}

async function initSettings() {
  const settings = await chrome.storage.local.get(DEFAULTS);
  $('selfName').value = settings.selfName;
  $('selfThreshold').value = settings.selfThreshold;
  $('remoteThreshold').value = settings.remoteThreshold;
  $('debug').checked = settings.debug;

  $('selfName').addEventListener('change', (e) => chrome.storage.local.set({ selfName: e.target.value.trim() }));
  $('debug').addEventListener('change', (e) => chrome.storage.local.set({ debug: e.target.checked }));
  for (const id of ['selfThreshold', 'remoteThreshold']) {
    $(id).addEventListener('change', (e) => {
      const value = Number(e.target.value);
      if (Number.isFinite(value) && value >= 0 && value <= 1) chrome.storage.local.set({ [id]: value });
    });
  }
}

initSettings();
refreshBridge();
refreshCall();
setInterval(refreshCall, 500);
setInterval(refreshBridge, 3000);
