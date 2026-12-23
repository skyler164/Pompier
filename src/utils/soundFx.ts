// Lightweight zero-dependency Web Audio API feedback sounds for tactile street learning.
// Silently no-ops if muted or if AudioContext is blocked.

let audioCtx: AudioContext | null = null;

function getCtx(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctor =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  if (!audioCtx) {
    try {
      audioCtx = new Ctor();
    } catch {
      return null;
    }
  }
  if (audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

function playTone(
  freq: number,
  durationMs: number,
  type: OscillatorType = 'sine',
  gainPeak = 0.055,
  startDelaySec = 0
) {
  const ctx = getCtx();
  if (!ctx) return;
  try {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, ctx.currentTime + startDelaySec);

    gain.gain.setValueAtTime(0.0001, ctx.currentTime + startDelaySec);
    gain.gain.exponentialRampToValueAtTime(gainPeak, ctx.currentTime + startDelaySec + 0.015);
    gain.gain.exponentialRampToValueAtTime(
      0.0001,
      ctx.currentTime + startDelaySec + durationMs / 1000
    );

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(ctx.currentTime + startDelaySec);
    osc.stop(ctx.currentTime + startDelaySec + durationMs / 1000 + 0.02);
  } catch {
    // Ignore audio errors
  }
}

export function playRevealSound(enabled: boolean) {
  if (!enabled) return;
  playTone(520, 75, 'triangle', 0.035, 0);
}

export function playCorrectSound(enabled: boolean, streak = 1) {
  if (!enabled) return;
  const base = streak >= 3 ? 660 : 587.33;
  playTone(base, 110, 'sine', 0.055, 0);
  playTone(base * 1.25, 160, 'sine', 0.055, 0.08);
  if (streak >= 3) {
    playTone(base * 1.5, 220, 'sine', 0.06, 0.16);
  }
}

export function playWrongSound(enabled: boolean) {
  if (!enabled) return;
  playTone(230, 140, 'triangle', 0.045, 0);
  playTone(185, 190, 'triangle', 0.04, 0.09);
}
