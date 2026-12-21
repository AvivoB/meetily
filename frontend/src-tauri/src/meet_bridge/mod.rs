//! Loopback bridge for the Meetily Google Meet browser extension.
//!
//! The extension detects who is speaking inside the Meet tab and reports
//! wall-clock speaking spans. Each span is converted to recording-relative
//! time as soon as it arrives (so pauses are handled by the live recording
//! clock), kept in an in-memory timeline, and consumed when the transcript is
//! saved to label every segment with the participant who spoke most during it.

mod server;

use log::info;
use once_cell::sync::Lazy;
use serde::Deserialize;
use std::collections::HashMap;
use std::sync::Mutex;
use std::time::{SystemTime, UNIX_EPOCH};

pub use server::start_bridge_server;

/// Fixed loopback port the extension talks to (kept in sync with the extension manifest).
pub const BRIDGE_PORT: u16 = 47811;

const MAX_EVENTS_PER_REPORT: usize = 500;
const MAX_TIMELINE_SPANS: usize = 50_000;
const MAX_SPAN_SECONDS: f64 = 30.0;
const MAX_NAME_CHARS: usize = 100;
/// Segments without any overlapping span take the nearest speaker within this gap.
const NEAREST_TOLERANCE_SECONDS: f64 = 1.0;

/// A speaking span in recording-relative seconds (same clock as `audio_start_time`).
#[derive(Debug, Clone, PartialEq)]
pub struct SpeakerSpan {
    pub name: String,
    pub start: f64,
    pub end: f64,
}

#[derive(Debug, Deserialize)]
pub struct ActivityReport {
    pub events: Vec<ActivityEvent>,
}

#[derive(Debug, Deserialize)]
pub struct ActivityEvent {
    pub name: String,
    /// Wall-clock milliseconds since the Unix epoch (`Date.now()` in the browser).
    pub start_ms: f64,
    pub end_ms: f64,
}

static TIMELINE: Lazy<Mutex<Vec<SpeakerSpan>>> = Lazy::new(|| Mutex::new(Vec::new()));

/// Clear spans left over from a previous recording. Called when a recording starts.
pub fn reset_timeline() {
    TIMELINE.lock().unwrap().clear();
}

/// Convert and store reported spans. Returns the number of spans accepted;
/// reports received while no recording is capturing are ignored.
pub fn ingest_report(report: ActivityReport) -> usize {
    let Some(active_now) = crate::audio::recording_commands::active_recording_time() else {
        return 0;
    };
    let now_ms = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs_f64() * 1000.0)
        .unwrap_or(0.0);

    let spans: Vec<SpeakerSpan> = report
        .events
        .into_iter()
        .take(MAX_EVENTS_PER_REPORT)
        .filter_map(|event| to_recording_span(event, now_ms, active_now))
        .collect();

    let accepted = spans.len();
    if accepted > 0 {
        let mut timeline = TIMELINE.lock().unwrap();
        let room = MAX_TIMELINE_SPANS.saturating_sub(timeline.len());
        timeline.extend(spans.into_iter().take(room));
    }
    accepted
}

fn to_recording_span(event: ActivityEvent, now_ms: f64, active_now: f64) -> Option<SpeakerSpan> {
    let name: String = event.name.trim().chars().take(MAX_NAME_CHARS).collect();
    if name.is_empty() || !event.start_ms.is_finite() || !event.end_ms.is_finite() {
        return None;
    }
    // Allow a little clock skew, but never spans that end in the future.
    if event.end_ms > now_ms + 2_000.0 {
        return None;
    }
    let start = active_now - (now_ms - event.start_ms) / 1000.0;
    let end = active_now - (now_ms - event.end_ms) / 1000.0;
    if end <= start || end - start > MAX_SPAN_SECONDS || end <= 0.0 {
        return None;
    }
    Some(SpeakerSpan { name, start: start.max(0.0), end })
}

/// Take the timeline collected for the recording being saved, leaving it empty
/// so a later unrelated save (recovery, import) cannot reuse stale speakers.
pub fn take_timeline() -> Vec<SpeakerSpan> {
    let mut spans = std::mem::take(&mut *TIMELINE.lock().unwrap());
    spans.sort_by(|a, b| a.start.total_cmp(&b.start));
    spans
}

/// Label each `(audio_start_time, audio_end_time)` segment with a speaker.
/// `spans` must be sorted by start (see [`take_timeline`]).
pub fn assign_speakers(spans: &[SpeakerSpan], segments: &[(Option<f64>, Option<f64>)]) -> Vec<Option<String>> {
    let labels: Vec<Option<String>> = segments
        .iter()
        .map(|&(start, end)| match (start, end) {
            (Some(start), Some(end)) => speaker_for(spans, start, end.max(start)),
            _ => None,
        })
        .collect();
    if !spans.is_empty() {
        info!(
            "Meet bridge labeled {}/{} transcript segments from {} speaking spans",
            labels.iter().filter(|l| l.is_some()).count(),
            segments.len(),
            spans.len()
        );
    }
    labels
}

fn speaker_for(spans: &[SpeakerSpan], start: f64, end: f64) -> Option<String> {
    // Spans are bounded by MAX_SPAN_SECONDS, so only this window can touch the segment.
    let lo = spans.partition_point(|s| s.start < start - MAX_SPAN_SECONDS - NEAREST_TOLERANCE_SECONDS);
    let hi = spans.partition_point(|s| s.start <= end + NEAREST_TOLERANCE_SECONDS);
    let window = &spans[lo..hi];

    let mut overlap: HashMap<&str, f64> = HashMap::new();
    for span in window {
        let shared = span.end.min(end) - span.start.max(start);
        if shared > 0.0 {
            *overlap.entry(span.name.as_str()).or_default() += shared;
        }
    }
    if let Some((name, _)) = overlap.into_iter().max_by(|a, b| a.1.total_cmp(&b.1)) {
        return Some(name.to_string());
    }

    window
        .iter()
        .map(|span| {
            let gap = if span.end <= start { start - span.end } else { span.start - end };
            (span, gap)
        })
        .filter(|(_, gap)| *gap <= NEAREST_TOLERANCE_SECONDS)
        .min_by(|a, b| a.1.total_cmp(&b.1))
        .map(|(span, _)| span.name.clone())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn span(name: &str, start: f64, end: f64) -> SpeakerSpan {
        SpeakerSpan { name: name.to_string(), start, end }
    }

    #[test]
    fn picks_speaker_with_most_overlap() {
        let spans = vec![span("Alice", 0.0, 1.0), span("Bob", 1.0, 3.5), span("Alice", 3.5, 4.0)];
        let labels = assign_speakers(&spans, &[(Some(0.5), Some(4.0))]);
        assert_eq!(labels, vec![Some("Bob".to_string())]);
    }

    #[test]
    fn falls_back_to_nearest_span_within_tolerance() {
        let spans = vec![span("Alice", 0.0, 1.0), span("Bob", 10.0, 11.0)];
        let labels = assign_speakers(&spans, &[(Some(1.5), Some(2.0)), (Some(5.0), Some(6.0))]);
        assert_eq!(labels, vec![Some("Alice".to_string()), None]);
    }

    #[test]
    fn segments_without_timing_stay_unlabeled() {
        let spans = vec![span("Alice", 0.0, 1.0)];
        assert_eq!(assign_speakers(&spans, &[(None, Some(1.0))]), vec![None]);
    }

    #[test]
    fn converts_wall_clock_to_recording_time() {
        let event = ActivityEvent { name: " Alice ".to_string(), start_ms: 8_000.0, end_ms: 9_000.0 };
        // 10 s wall clock now, 100 s into the recording.
        let span = to_recording_span(event, 10_000.0, 100.0).unwrap();
        assert_eq!(span, SpeakerSpan { name: "Alice".to_string(), start: 98.0, end: 99.0 });
    }

    #[test]
    fn rejects_future_or_oversized_spans() {
        let future = ActivityEvent { name: "A".to_string(), start_ms: 9_000.0, end_ms: 20_000.0 };
        assert!(to_recording_span(future, 10_000.0, 100.0).is_none());
        let too_long = ActivityEvent { name: "A".to_string(), start_ms: -40_000.0, end_ms: 9_000.0 };
        assert!(to_recording_span(too_long, 10_000.0, 100.0).is_none());
    }
}
