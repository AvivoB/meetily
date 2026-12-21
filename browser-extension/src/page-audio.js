// Runs in the Meet page's own JavaScript world (manifest "world": "MAIN") so it
// can see the RTCPeerConnections Meet creates. It only reads WebRTC audio
// levels from getStats() and never accesses audio samples.
//
// Posts { source: 'meetily-audio-probe', self, remote } to the content script:
//   self   - level of the microphone track Meet is sending (0 when muted)
//   remote - loudest level among received audio streams
(() => {
  if (window.__meetilyAudioProbe) return;
  window.__meetilyAudioProbe = true;

  const POLL_MS = 150;
  const peerConnections = new Set();

  const NativePeerConnection = window.RTCPeerConnection;
  if (!NativePeerConnection) return;

  window.RTCPeerConnection = new Proxy(NativePeerConnection, {
    construct(target, args, newTarget) {
      const pc = Reflect.construct(target, args, newTarget);
      peerConnections.add(pc);
      return pc;
    },
  });

  async function readLevels(pc) {
    let self = 0;
    let remote = 0;
    const report = await pc.getStats();
    report.forEach((stat) => {
      if (stat.kind !== 'audio' || typeof stat.audioLevel !== 'number') return;
      if (stat.type === 'media-source') self = Math.max(self, stat.audioLevel);
      else if (stat.type === 'inbound-rtp') remote = Math.max(remote, stat.audioLevel);
    });
    // A muted mic may be detached from the sender rather than silenced.
    const sending = pc.getSenders().some(
      (sender) => sender.track && sender.track.kind === 'audio' && sender.track.enabled && sender.track.readyState === 'live'
    );
    return { self: sending ? self : 0, remote };
  }

  async function poll() {
    let self = 0;
    let remote = 0;
    for (const pc of peerConnections) {
      if (pc.signalingState === 'closed') {
        peerConnections.delete(pc);
        continue;
      }
      try {
        const levels = await readLevels(pc);
        self = Math.max(self, levels.self);
        remote = Math.max(remote, levels.remote);
      } catch (_) {
        // getStats can reject while a connection is being torn down.
      }
    }
    if (peerConnections.size > 0) {
      window.postMessage({ source: 'meetily-audio-probe', self, remote }, window.location.origin);
    }
    setTimeout(poll, POLL_MS);
  }

  setTimeout(poll, POLL_MS);
})();
