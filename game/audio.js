/* Granite & Glide — audio.js
 * All sound is synthesized with WebAudio: the low rumble of granite on
 * pebbled ice, the clack of a takeout, broom swish while sweeping and a
 * soft chime when an end is scored. No audio files, nothing to download.
 * Browsers require a user gesture first, so ensure() is called from the
 * first click or key press.
 */
(function (global) {
  'use strict';
  var ctx = null, master = null, rumbleGain = null, sweepGain = null, muted = false;

  function noiseBuffer(seconds) {
    var buf = ctx.createBuffer(1, ctx.sampleRate * seconds, ctx.sampleRate);
    var data = buf.getChannelData(0), last = 0;
    for (var i = 0; i < data.length; i++) {
      // Pinkish noise: granite rumble, not white hiss.
      var white = Math.random() * 2 - 1;
      last = last * 0.94 + white * 0.06;
      data[i] = last * 3.2;
    }
    return buf;
  }

  function loopedNoise(filterType, freq, q) {
    var src = ctx.createBufferSource();
    src.buffer = noiseBuffer(2.5);
    src.loop = true;
    var filter = ctx.createBiquadFilter();
    filter.type = filterType; filter.frequency.value = freq; filter.Q.value = q;
    var gain = ctx.createGain();
    gain.gain.value = 0;
    src.connect(filter); filter.connect(gain); gain.connect(master);
    src.start();
    return gain;
  }

  function ensure() {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
    var AC = global.AudioContext || global.webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 0.9;
    master.connect(ctx.destination);
    rumbleGain = loopedNoise('lowpass', 320, 0.6);
    sweepGain = loopedNoise('bandpass', 2400, 0.8);
  }

  function setLevel(gainNode, value) {
    if (!ctx || !gainNode) return;
    gainNode.gain.setTargetAtTime(value, ctx.currentTime, 0.06);
  }

  function tone(freq, dur, type, vol, delay) {
    if (!ctx) return;
    var t = ctx.currentTime + (delay || 0);
    var osc = ctx.createOscillator(), gain = ctx.createGain();
    osc.type = type || 'sine'; osc.frequency.value = freq;
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(vol, t + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(gain); gain.connect(master);
    osc.start(t); osc.stop(t + dur + 0.05);
  }

  global.GG = global.GG || {};
  global.GG.Audio = {
    ensure: ensure,
    setMuted: function (m) {
      muted = m;
      if (master) master.gain.value = m ? 0 : 0.9;
    },
    isMuted: function () { return muted; },
    /* Stone speed 0..8 m/s -> rumble loudness. */
    rumble: function (speed) { setLevel(rumbleGain, Math.min(0.5, speed * 0.075)); },
    sweep: function (intensity) { setLevel(sweepGain, intensity * 0.16); },
    clack: function (impact) {
      if (!ctx) return;
      var vol = Math.min(0.6, 0.12 + impact * 0.11);
      tone(190 + Math.random() * 40, 0.09, 'triangle', vol);
      tone(1250 + Math.random() * 300, 0.045, 'square', vol * 0.35);
    },
    click: function () { tone(660, 0.05, 'sine', 0.08); },
    deliver: function () { tone(330, 0.12, 'sine', 0.1); tone(495, 0.16, 'sine', 0.08, 0.07); },
    chime: function (good) {
      if (good) { tone(523, 0.35, 'sine', 0.14); tone(659, 0.4, 'sine', 0.14, 0.12); tone(784, 0.55, 'sine', 0.14, 0.24); }
      else { tone(392, 0.35, 'sine', 0.12); tone(330, 0.5, 'sine', 0.12, 0.16); }
    }
  };
})(window);
