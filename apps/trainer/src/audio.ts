let context: AudioContext | null = null;

function getContext(): AudioContext | null {
  const AudioContextClass = window.AudioContext ?? window.webkitAudioContext;
  if (!AudioContextClass) return null;
  context ??= new AudioContextClass();
  if (context.state === 'suspended') void context.resume();
  return context;
}

export function playCue(kind: 'ready' | 'correct' | 'incorrect' | 'tick', enabled: boolean): void {
  if (!enabled) return;
  const audio = getContext();
  if (!audio) return;
  const oscillator = audio.createOscillator();
  const gain = audio.createGain();
  const now = audio.currentTime;
  const frequencies = { ready: 520, correct: 740, incorrect: 190, tick: 420 } as const;
  oscillator.frequency.setValueAtTime(frequencies[kind], now);
  oscillator.type = kind === 'incorrect' ? 'sawtooth' : 'sine';
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(kind === 'tick' ? 0.035 : 0.075, now + 0.01);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + (kind === 'tick' ? 0.08 : 0.22));
  oscillator.connect(gain).connect(audio.destination);
  oscillator.start(now);
  oscillator.stop(now + 0.24);
}

declare global {
  interface Window { webkitAudioContext?: typeof AudioContext }
}
