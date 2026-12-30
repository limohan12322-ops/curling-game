/* Granite & Glide — game.js
 * Match flow and input. You throw red against the yellow CPU skip over a
 * set number of ends, eight stones a side per end, alternating deliveries
 * with the hammer team throwing last. The team closest to the button
 * scores; the scoring team gives up the hammer, a blank end keeps it, and
 * a tied match goes to an extra end.
 *
 * Controls: mouse aims, A/D trims the line, W/S sets weight, Q/E picks the
 * curl, Space delivers. While your stone runs, sweeping (hold Shift and
 * scrub the mouse, or hold the mouse button and shake it) warms the ice:
 * the stone runs farther and holds its line, exactly as the physics says.
 */
(function () {
  'use strict';
  var P = window.GG.Physics, AI = window.GG.AI,
      Render = window.GG.Render, Audio = window.GG.Audio, S = P.SHEET;
  var L = Render.LAYOUT;

  var canvas = document.getElementById('rink');
  var ctx = canvas.getContext('2d');
  var el = {};
  ['msg', 'power', 'powerVal', 'angleVal', 'deliverBtn', 'sweepFill',
   'curlL', 'curlN', 'curlR', 'endsSel', 'diffSel', 'guideChk',
   'muteBtn', 'newMatchBtn'].forEach(function (id) { el[id] = document.getElementById(id); });

  var state = null;
  var matchToken = 0;          // invalidates pending AI/banner timers
  var seedCounter = 1;

  function freshMatch() {
    matchToken++;
    state = {
      stones: [], end: 1, totalEnds: parseInt(el.endsSel.value, 10),
      endScores: [], totals: { red: 0, yellow: 0 },
      hammer: 'red', thrown: { red: 0, yellow: 0 },
      order: [], turn: 0, phase: 'aim', phaseLabel: 'Your shot',
      aim: { angle: -0.032, power: P.drawPower(), curl: 1, path: [], hitId: null, show: true },
      active: null, aiPlan: null, sweepIntensity: 0,
      brushTrail: [], flashes: [], counting: null, banner: null,
      beforeShot: null
    };
    buildOrder();
    syncControls();
    refreshGuide();
    // Yellow opens because red holds hammer.
    beginTurn();
    say('End 1: you throw red and hold the hammer, so yellow opens. Aim with the mouse, set weight, Space to deliver — then sweep!');
  }

  function buildOrder() {
    var first = state.hammer === 'red' ? 'yellow' : 'red';
    state.order = [];
    for (var i = 0; i < 8; i++) state.order.push(first, state.hammer);
    state.turn = 0;
    state.thrown = { red: 0, yellow: 0 };
  }

  function say(text) { el.msg.textContent = text; }

  function syncControls() {
    el.power.value = String(state.aim.power * 100);
    el.powerVal.textContent = Math.round(state.aim.power * 100) + '%';
    el.angleVal.textContent = (state.aim.angle * 180 / Math.PI).toFixed(1) + '°';
    el.curlL.classList.toggle('active', state.aim.curl === -1);
    el.curlN.classList.toggle('active', state.aim.curl === 0);
    el.curlR.classList.toggle('active', state.aim.curl === 1);
    el.deliverBtn.disabled = state.phase !== 'aim';
    el.deliverBtn.textContent = state.phase === 'matchEnd' ? 'Play again' : 'Deliver ▶';
    el.deliverBtn.disabled = !(state.phase === 'aim' || state.phase === 'matchEnd');
  }

  function refreshGuide() {
    if (state.phase !== 'aim') { state.aim.path = []; return; }
    var sim = P.simulateShot(state.stones, 'red', state.aim, { collectPath: true });
    state.aim.path = sim.path;
    state.aim.hitId = sim.hitId;
    state.aim.show = el.guideChk.checked;
  }

  function snapshot() {
    var inPlay = {};
    state.stones.forEach(function (s) { if (s.inPlay) inPlay[s.id] = s.team; });
    return inPlay;
  }

  function beginTurn() {
    if (state.turn >= state.order.length) { scoreEnd(); return; }
    var team = state.order[state.turn];
    state.counting = null;
    state.banner = null;
    if (team === 'red') {
      state.phase = 'aim';
      state.phaseLabel = 'Your shot';
      refreshGuide();
      syncControls();
    } else {
      state.phase = 'aiThink';
      state.phaseLabel = 'CPU thinking';
      state.aim.path = [];
      syncControls();
      say('Yellow skip is reading the ice…');
      var token = matchToken;
      setTimeout(function () {
        if (token !== matchToken || state.phase !== 'aiThink') return;
        var ctxAI = {
          stonesLeft: 8 - state.thrown.yellow,
          hammer: state.hammer === 'yellow'
        };
        state.aiPlan = AI.planShot(state.stones, 'yellow', ctxAI, el.diffSel.value);
        deliver('yellow', state.aiPlan);
      }, 750);
    }
  }

  function deliver(team, shot) {
    var stone = P.makeStone(team[0] + '-' + state.end + '-' + (state.thrown[team] + 1),
                            team, S.hackX, 0);
    stone.seed = seedCounter++;
    P.deliver(stone, shot.angle, shot.power, shot.curl);
    state.stones.push(stone);
    state.thrown[team]++;
    state.active = stone;
    state.phase = 'sliding';
    state.phaseLabel = team === 'red' ? 'Your stone running' : 'CPU stone running';
    state.brushTrail = [];
    state.beforeShot = snapshot();
    state.aim.path = [];
    Audio.ensure();
    Audio.deliver();
    if (team === 'red') {
      say('Stone away! Sweep with Shift + mouse scrub to stretch it and hold the line.');
    } else {
      say('Yellow delivers a ' + (state.aiPlan ? state.aiPlan.label : 'shot') + '…');
    }
    syncControls();
  }

  function shotFinished() {
    var stone = state.active;
    var hogged = P.applyHogRule(state.stones, stone.id);
    state.active = null;
    state.sweepIntensity = 0;
    Audio.rumble(0); Audio.sweep(0);
    // Commentary from what actually changed on the ice.
    var before = state.beforeShot || {};
    var removedOpp = 0, removedOwn = 0;
    Object.keys(before).forEach(function (id) {
      var s = state.stones.filter(function (st) { return st.id === id; })[0];
      if (s && !s.inPlay && id !== stone.id) {
        if (s.team === stone.team) removedOwn++; else removedOpp++;
      }
    });
    var sc = P.scoreEnd(state.stones);
    var who = stone.team === 'red' ? 'You' : 'Yellow';
    if (hogged) {
      say(who + ' hogged it — the stone never crossed the hog line and comes off.');
    } else if (!stone.inPlay && removedOpp > 0) {
      say('Hit and roll out! ' + who + ' removed ' + removedOpp + ' stone' + (removedOpp > 1 ? 's' : '') + '.');
    } else if (removedOpp > 0) {
      say('Takeout! ' + who + ' cleared ' + removedOpp + ' opposing stone' +
          (removedOpp > 1 ? 's' : '') + (sc.team === stone.team ? ' and sit ' + sc.points + '.' : '.'));
    } else if (stone.inPlay && P.distToButton(stone) < 0.32) {
      say('Right on the button! Beautiful draw from ' + who.toLowerCase() + '.');
    } else if (stone.inPlay && P.inHouse(stone)) {
      say(who + ' drew into the house.' + (sc.team === stone.team
        ? ' Counting ' + sc.points + ' right now.' : ''));
    } else if (stone.inPlay && stone.x > S.hogX && stone.x < S.teeX - S.houseR) {
      say(who + ' put up a guard in front of the house.');
    } else if (!stone.inPlay) {
      say(who + ' threw it through the house and out the back.');
    } else {
      say(who + ' came to rest. ' + (sc.team
        ? (sc.team === 'red' ? 'You count ' : 'Yellow counts ') + sc.points + '.'
        : 'Blank house so far.'));
    }
    state.turn++;
    var token = matchToken;
    setTimeout(function () { if (token === matchToken) beginTurn(); }, 650);
  }

  function scoreEnd() {
    var sc = P.scoreEnd(state.stones);
    state.phase = 'scoring';
    state.phaseLabel = 'End ' + state.end + ' scored';
    state.counting = sc.counting;
    var entry = { red: 0, yellow: 0 };
    if (sc.team) {
      entry[sc.team] = sc.points;
      state.totals[sc.team] += sc.points;
    }
    state.endScores.push(entry);
    var title, sub;
    if (!sc.team) {
      title = 'Blank end';
      sub = 'Nobody scores. ' + (state.hammer === 'red' ? 'You keep' : 'Yellow keeps') + ' the hammer.';
    } else if (sc.team === 'red') {
      title = 'You score ' + sc.points + '!';
      sub = 'Red ' + state.totals.red + ' — ' + state.totals.yellow + ' Yellow after end ' + state.end + '.';
    } else {
      title = 'Yellow scores ' + sc.points;
      sub = 'Red ' + state.totals.red + ' — ' + state.totals.yellow + ' Yellow after end ' + state.end + '.';
    }
    state.banner = { title: title, sub: sub };
    say(title + ' ' + sub);
    Audio.chime(sc.team === 'red');
    syncControls();
    var token = matchToken;
    setTimeout(function () {
      if (token !== matchToken) return;
      // Hammer passes to the team that did not score; blank keeps it.
      if (sc.team) state.hammer = sc.team === 'red' ? 'yellow' : 'red';
      if (state.end >= state.totalEnds) {
        if (state.totals.red === state.totals.yellow) {
          state.totalEnds++;
          say('All square! Extra end — winner takes the match.');
          nextEnd();
        } else {
          matchEnd();
        }
      } else {
        nextEnd();
      }
    }, 3000);
  }

  function nextEnd() {
    state.end++;
    state.stones = [];
    state.counting = null;
    state.banner = null;
    buildOrder();
    say('End ' + state.end + ' of ' + state.totalEnds + '. ' +
        (state.hammer === 'red' ? 'You hold the hammer — yellow throws first.'
                                : 'Yellow holds the hammer — you throw first.'));
    beginTurn();
  }

  function matchEnd() {
    state.phase = 'matchEnd';
    state.phaseLabel = 'Match over';
    var won = state.totals.red > state.totals.yellow;
    state.banner = {
      title: won ? 'You win the match!' : 'Yellow wins the match',
      sub: 'Final: Red ' + state.totals.red + ' — ' + state.totals.yellow +
           ' Yellow over ' + state.totalEnds + ' ends.'
    };
    say(state.banner.title + ' ' + state.banner.sub + ' Press Play again for a rematch.');
    Audio.chime(won);
    syncControls();
  }

  /* ---- input ---- */
  function setCurl(curl) {
    if (state.phase !== 'aim') return;
    // Keep the same target: shift the release line against the new bend.
    state.aim.angle -= (curl - state.aim.curl) * 0.032;
    state.aim.curl = curl;
    refreshGuide(); syncControls();
  }
  function setPower(p) {
    state.aim.power = Math.min(1, Math.max(0.05, p));
    refreshGuide(); syncControls();
  }
  function setAngle(a) {
    state.aim.angle = Math.min(0.085, Math.max(-0.085, a));
    refreshGuide(); syncControls();
  }

  var mouse = { x: 0, y: 0, down: false, speed: 0, lastT: 0 };
  var keys = {};
  function canvasPos(ev) {
    var rect = canvas.getBoundingClientRect();
    return {
      x: (ev.clientX - rect.left) * L.W / rect.width,
      y: (ev.clientY - rect.top) * L.H / rect.height
    };
  }
  canvas.addEventListener('mousemove', function (ev) {
    var p = canvasPos(ev);
    var now = performance.now();
    if (mouse.lastT) {
      var dt = Math.max(1, now - mouse.lastT) / 1000;
      var dist = Math.hypot(p.x - mouse.x, p.y - mouse.y);
      mouse.speed = mouse.speed * 0.55 + (dist / dt) * 0.45;
    }
    mouse.x = p.x; mouse.y = p.y; mouse.lastT = now;
    if (state.phase === 'aim' && p.x > L.hackPx + 70 && p.x < L.panelX) {
      setAngle(Math.atan2(p.y - L.cy, p.x - L.hackPx));
    }
  });
  canvas.addEventListener('mousedown', function () { mouse.down = true; Audio.ensure(); });
  window.addEventListener('mouseup', function () { mouse.down = false; });
  canvas.addEventListener('dblclick', function () {
    if (state.phase === 'aim') deliver('red', state.aim);
  });

  el.power.addEventListener('input', function () {
    if (state.phase === 'aim') setPower(parseFloat(el.power.value) / 100);
  });
  el.curlL.addEventListener('click', function () { setCurl(-1); Audio.click(); });
  el.curlN.addEventListener('click', function () { setCurl(0); Audio.click(); });
  el.curlR.addEventListener('click', function () { setCurl(1); Audio.click(); });
  el.deliverBtn.addEventListener('click', function () {
    Audio.ensure();
    if (state.phase === 'aim') deliver('red', state.aim);
    else if (state.phase === 'matchEnd') freshMatch();
  });
  el.newMatchBtn.addEventListener('click', function () { Audio.ensure(); Audio.click(); freshMatch(); });
  el.endsSel.addEventListener('change', freshMatch);
  el.guideChk.addEventListener('change', refreshGuide);
  el.muteBtn.addEventListener('click', toggleMute);
  function toggleMute() {
    Audio.ensure();
    Audio.setMuted(!Audio.isMuted());
    el.muteBtn.textContent = Audio.isMuted() ? 'Sound: off' : 'Sound: on';
  }

  window.addEventListener('keydown', function (ev) {
    Audio.ensure();
    var k = ev.key.toLowerCase();
    keys[k] = true;
    if (k === ' ' || k === 'arrowup' || k === 'arrowdown') ev.preventDefault();
    if (state.phase !== 'aim') {
      if (k === 'm') toggleMute();
      return;
    }
    if (k === ' ') { if (!ev.repeat) deliver('red', state.aim); }
    else if (k === 'q') setCurl(Math.max(-1, state.aim.curl - 1));
    else if (k === 'e') setCurl(Math.min(1, state.aim.curl + 1));
    else if (k === 'g') { el.guideChk.checked = !el.guideChk.checked; refreshGuide(); }
    else if (k === 'm') toggleMute();
  });
  window.addEventListener('keyup', function (ev) { keys[ev.key.toLowerCase()] = false; });

  /* ---- main loop: fixed-step physics, render every frame ---- */
  var last = performance.now(), accumulator = 0;
  var STEP = 1 / 240, TIME_SCALE = 1.15;

  function frame(now) {
    requestAnimationFrame(frame);
    var dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    if (!state) return;

    // Held keys trim aim smoothly.
    if (state.phase === 'aim') {
      if (keys['a'] || keys['arrowleft']) setAngle(state.aim.angle - dt * 0.02);
      if (keys['d'] || keys['arrowright']) setAngle(state.aim.angle + dt * 0.02);
      if (keys['w'] || keys['arrowup']) setPower(state.aim.power + dt * 0.09);
      if (keys['s'] || keys['arrowdown']) setPower(state.aim.power - dt * 0.09);
    }

    // Sweep intensity: scrubbing the mouse, boosted by holding Shift/F.
    var scrub = Math.min(1, mouse.speed / 1500);
    mouse.speed *= Math.pow(0.02, dt);   // fast decay when the mouse rests
    var target = 0;
    if (state.phase === 'sliding' && state.active && state.active.team === 'red') {
      if (keys['shift'] || keys['f']) target = Math.max(0.45, scrub);
      else if (mouse.down) target = scrub;
    }
    state.sweepIntensity += (target - state.sweepIntensity) * Math.min(1, dt * 14);
    if (state.sweepIntensity < 0.01 && target === 0) state.sweepIntensity = 0;
    el.sweepFill.style.width = Math.round(state.sweepIntensity * 100) + '%';

    if (state.phase === 'sliding') {
      accumulator += dt * TIME_SCALE;
      var aiSweep = 0;
      while (accumulator >= STEP) {
        accumulator -= STEP;
        var sweep = null;
        if (state.active.team === 'red' && state.sweepIntensity > 0.02) {
          sweep = { id: state.active.id, intensity: state.sweepIntensity };
        } else if (state.active.team === 'yellow') {
          aiSweep = AI.sweepDecision(state.active, state.aiPlan);
          if (aiSweep > 0) sweep = { id: state.active.id, intensity: aiSweep };
        }
        var events = P.stepWorld(state.stones, STEP, sweep ? { sweep: sweep } : null);
        for (var i = 0; i < events.length; i++) {
          Audio.clack(events[i].impact);
          state.flashes.push({ x: events[i].x, y: events[i].y, t: 0 });
        }
        if (!P.anyMoving(state.stones)) break;
      }
      var sweepingNow = state.active.team === 'red'
        ? state.sweepIntensity : aiSweep;
      state.sweepView = sweepingNow > 0.03
        ? { stone: state.active, intensity: sweepingNow } : null;
      if (sweepingNow > 0.03 && P.speed(state.active) > 0) {
        var a = state.active;
        var v = P.speed(a);
        state.brushTrail.push({
          x: a.x + (a.vx / v) * 0.55, y: a.y + (a.vy / v) * 0.55, a: sweepingNow
        });
        if (state.brushTrail.length > 140) state.brushTrail.shift();
      }
      Audio.rumble(P.speed(state.active));
      Audio.sweep(sweepingNow);
      if (!P.anyMoving(state.stones)) {
        accumulator = 0;
        state.sweepView = null;
        shotFinished();
      }
    } else {
      accumulator = 0;
      state.sweepView = null;
    }

    // Fade brush trail and impact flashes.
    state.brushTrail.forEach(function (p) { p.a *= Math.pow(0.35, dt); });
    state.brushTrail = state.brushTrail.filter(function (p) { return p.a > 0.04; });
    state.flashes.forEach(function (f) { f.t += dt; });
    state.flashes = state.flashes.filter(function (f) { return f.t < 0.55; });

    Render.draw(ctx, {
      stones: state.stones,
      aim: state.phase === 'aim'
        ? { path: state.aim.path, hitId: state.aim.hitId, show: state.aim.show, curl: state.aim.curl } : null,
      brushTrail: state.brushTrail,
      sweep: state.sweepView,
      flashes: state.flashes,
      counting: state.counting,
      end: state.end, totalEnds: state.totalEnds,
      endScores: state.endScores, totals: state.totals,
      hammer: state.hammer, thrown: state.thrown,
      phaseLabel: state.phaseLabel, banner: state.banner
    }, now / 1000);
  }

  freshMatch();
  requestAnimationFrame(frame);
})();
