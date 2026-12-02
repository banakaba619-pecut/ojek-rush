// All sound is synthesized with WebAudio — no audio files, no network.
// SFX are short one-shots (oscillator blips and filtered noise); the engine hum
// and a tiny bass-and-hat loop run while the game plays. Everything goes through
// one master gain so M can mute it all. The engine starts only after the first
// user gesture, as browsers require.

const MUSIC_STEPS = 16;
const BASS_LINE = [55, 0, 55, 65.41, 55, 0, 49, 55, 55, 0, 55, 65.41, 82.41, 73.42, 65.41, 49];
const LEAD_LINE = [0, 220, 0, 261.63, 0, 329.63, 0, 261.63, 0, 220, 0, 196, 0, 220, 293.66, 0];

export function createAudio() {
  let context = null;
  let master = null;
  let engineOsc = null;
  let engineOsc2 = null;
  let engineGain = null;
  let musicGain = null;
  let muted = false;
  let musicTimer = null;
  let musicStep = 0;
  let musicTempo = 132;

  function ensure() {
    if (context) {
      if (context.state === 'suspended') context.resume();
      return true;
    }
    try {
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      if (!AudioContext) return false;
      context = new AudioContext();
      master = context.createGain();
      master.gain.value = muted ? 0 : 0.5;
      master.connect(context.destination);
      musicGain = context.createGain();
      musicGain.gain.value = 0.16;
      musicGain.connect(master);
      // Engine hum: a sawtooth plus a sub-octave, through a low-pass filter.
      engineOsc = context.createOscillator();
      engineOsc.type = 'sawtooth';
      engineOsc.frequency.value = 62;
      engineOsc2 = context.createOscillator();
      engineOsc2.type = 'square';
      engineOsc2.frequency.value = 31;
      const filter = context.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 320;
      engineGain = context.createGain();
      engineGain.gain.value = 0;
      engineOsc.connect(filter);
      engineOsc2.connect(filter);
      filter.connect(engineGain);
      engineGain.connect(master);
      engineOsc.start();
      engineOsc2.start();
      return true;
    } catch {
      return false;
    }
  }

  function noiseBuffer(seconds) {
    const buffer = context.createBuffer(1, Math.floor(context.sampleRate * seconds), context.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i += 1) data[i] = Math.random() * 2 - 1;
    return buffer;
  }

  function blip(freqA, freqB, seconds, type, volume, when = 0) {
    if (!context) return;
    const t = context.currentTime + when;
    const osc = context.createOscillator();
    const gain = context.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freqA, t);
    osc.frequency.exponentialRampToValueAtTime(Math.max(1, freqB), t + seconds);
    gain.gain.setValueAtTime(volume, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + seconds);
    osc.connect(gain);
    gain.connect(master);
    osc.start(t);
    osc.stop(t + seconds + 0.02);
  }

  function noiseBurst(seconds, filterFreq, volume, sweepTo = 0, when = 0) {
    if (!context) return;
    const t = context.currentTime + when;
    const source = context.createBufferSource();
    source.buffer = noiseBuffer(seconds + 0.05);
    const filter = context.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(filterFreq, t);
    if (sweepTo > 0) filter.frequency.exponentialRampToValueAtTime(sweepTo, t + seconds);
    const gain = context.createGain();
    gain.gain.setValueAtTime(volume, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + seconds);
    source.connect(filter);
    filter.connect(gain);
    gain.connect(master);
    source.start(t);
    source.stop(t + seconds + 0.05);
  }

  function scheduleStep() {
    if (!context) return;
    const stepSeconds = 60 / musicTempo / 4;
    const bass = BASS_LINE[musicStep];
    if (bass > 0) {
      const t = context.currentTime;
      const osc = context.createOscillator();
      const gain = context.createGain();
      osc.type = 'triangle';
      osc.frequency.value = bass;
      gain.gain.setValueAtTime(0.5, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + stepSeconds * 0.9);
      osc.connect(gain);
      gain.connect(musicGain);
      osc.start(t);
      osc.stop(t + stepSeconds);
    }
    const lead = LEAD_LINE[musicStep];
    if (lead > 0 && musicStep % 2 === 0) blip(lead, lead, 0.14, 'square', 0.05);
    if (musicStep % 4 === 2) noiseBurst(0.03, 6000, 0.06);
    musicStep = (musicStep + 1) % MUSIC_STEPS;
    musicTimer = window.setTimeout(scheduleStep, stepSeconds * 1000);
  }

  return {
    /** Call from the first user gesture; safe to call again. */
    unlock() {
      if (ensure() && !musicTimer) scheduleStep();
    },
    setMuted(value) {
      muted = value;
      if (master) master.gain.value = muted ? 0 : 0.5;
    },
    isMuted() {
      return muted;
    },
    /** 0..1 how hard the engine is working; 0 silences it. */
    setEngine(level, nitro) {
      if (!context || !engineGain) return;
      const target = muted ? 0 : 0.05 + level * 0.06;
      engineGain.gain.setTargetAtTime(target, context.currentTime, 0.1);
      const freq = 58 + level * 46 + (nitro ? 40 : 0);
      engineOsc.frequency.setTargetAtTime(freq, context.currentTime, 0.1);
      engineOsc2.frequency.setTargetAtTime(freq / 2, context.currentTime, 0.1);
    },
    setTempo(bpm) {
      musicTempo = bpm;
    },
    coin() {
      if (!context) return;
      blip(880, 880, 0.07, 'sine', 0.22);
      blip(1318, 1318, 0.12, 'sine', 0.2, 0.06);
    },
    nearMiss() {
      noiseBurst(0.22, 2400, 0.22, 500);
    },
    crash() {
      if (!context) return;
      noiseBurst(0.35, 900, 0.5, 120);
      blip(140, 38, 0.4, 'sine', 0.5);
    },
    powerup() {
      if (!context) return;
      [523, 659, 784, 1046].forEach((f, i) => blip(f, f, 0.12, 'triangle', 0.2, i * 0.07));
    },
    fuel() {
      if (!context) return;
      blip(392, 392, 0.09, 'triangle', 0.2);
      blip(523, 523, 0.14, 'triangle', 0.2, 0.08);
    },
    wave() {
      if (!context) return;
      blip(440, 440, 0.1, 'square', 0.12);
      blip(587, 587, 0.1, 'square', 0.12, 0.1);
      blip(880, 880, 0.18, 'square', 0.14, 0.2);
    },
    gameOver() {
      if (!context) return;
      [392, 330, 262, 196].forEach((f, i) => blip(f, f, 0.22, 'triangle', 0.22, i * 0.16));
    },
    click() {
      blip(660, 660, 0.06, 'sine', 0.16);
    },
  };
}
