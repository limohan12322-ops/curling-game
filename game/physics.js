/* Granite & Glide — physics.js
 * Top-down curling physics in metres. World axes: +x runs down the sheet
 * (hack -> house), +y is lateral (screen-down when rendered). A stone is a
 * circle with linear velocity, a chosen curl direction (-1, 0, +1) and a
 * handle angle that spins while it slides.
 *
 * Model, tuned by simulation (see transcript):
 *  - sliding friction is a near-constant deceleration, so draw weight maps
 *    cleanly onto the power meter;
 *  - curl is a lateral acceleration perpendicular to travel that grows as
 *    the stone slows, the way a real stone bends late;
 *  - sweeping warms the ice ahead of the stone: less friction (it runs
 *    farther) and less curl (it holds its line);
 *  - stone/stone collisions are equal-mass elastic impacts with a little
 *    energy loss and a touch of tangential grip, so takeouts and raises
 *    behave the way curlers expect.
 * The same stepWorld() drives the live game, the aim guide and the AI's
 * shot planner, so what you preview is what the ice does.
 */
(function (global) {
  'use strict';

  var SHEET = {
    width: 4.75,          // playing width, metres (side lines at +-width/2)
    hackX: 0,             // delivery point
    hogX: 13.4,           // far hog line: a delivered stone must cross it
    teeX: 20.0,           // button / tee line
    backX: 21.83,         // back line: stones fully past it are removed
    houseR: 1.83,         // 12-foot ring radius
    stoneR: 0.17,         // slightly generous granite, arcade readable
    friction: 0.92,       // m/s^2 sliding deceleration, unswept
    curlAccel: 0.062,     // base lateral acceleration, m/s^2
    restitution: 0.93,    // stone/stone bounciness
    stopSpeed: 0.02       // below this a stone is at rest
  };

  function makeStone(id, team, x, y) {
    return {
      id: id, team: team, x: x, y: y, vx: 0, vy: 0,
      curl: 0, angle: 0, spinRate: 0,
      inPlay: true, delivered: false, touched: false, hogged: false
    };
  }

  function cloneStone(s) {
    var c = {}, k;
    for (k in s) c[k] = s[k];
    return c;
  }

  function speed(s) { return Math.hypot(s.vx, s.vy); }
  function distToButton(s) { return Math.hypot(s.x - SHEET.teeX, s.y); }
  function inHouse(s) { return s.inPlay && distToButton(s) <= SHEET.houseR + SHEET.stoneR; }

  /* Release speed for a power setting 0..1. Draw weight to the button sits
   * near 0.49; full power is firm takeout weight. */
  function releaseSpeed(power) { return 3.8 + 4.6 * power; }
  function drawPower() {
    var v = Math.sqrt(2 * SHEET.friction * SHEET.teeX);
    return (v - 3.8) / 4.6;
  }

  /* Launch a fresh stone from the hack. angle is radians from the centre
   * line (+ toward +y); curl -1 bends toward -y, +1 toward +y. */
  function deliver(stone, angle, power, curl) {
    var v = releaseSpeed(power);
    stone.x = SHEET.hackX; stone.y = 0;
    stone.vx = Math.cos(angle) * v;
    stone.vy = Math.sin(angle) * v;
    stone.curl = curl;
    stone.angle = curl * 0.6;
    stone.spinRate = curl * 1.9;      // rad/s handle rotation, visual
    stone.delivered = true; stone.touched = false; stone.hogged = false;
    stone.inPlay = true;
    return stone;
  }

  /* Advance every stone by dt seconds. opts.sweep = {id, intensity 0..1}
   * applies sweeping to one stone. Returns collision events [{a,b,impact}]
   * so the caller can play sounds and flashes. Stones that leave the sheet
   * are flagged out of play here; hog-line removal is the caller's job
   * (it needs to know when everything has stopped). */
  function stepWorld(stones, dt, opts) {
    var events = [];
    var sweep = (opts && opts.sweep) || null;
    var i, j, s;
    for (i = 0; i < stones.length; i++) {
      s = stones[i];
      if (!s.inPlay) continue;
      var v = speed(s);
      if (v <= 0) continue;
      var sweeping = sweep && sweep.id === s.id ? Math.min(1, Math.max(0, sweep.intensity)) : 0;
      var ux = s.vx / v, uy = s.vy / v;
      // Curl: perpendicular to travel, stronger as the stone slows.
      if (s.curl !== 0 && v > SHEET.stopSpeed) {
        var late = Math.min(1, Math.max(0, 1 - v / 6.2));
        var aCurl = SHEET.curlAccel * (0.55 + 1.15 * late) * (1 - 0.6 * sweeping);
        // Right-hand perpendicular of travel is (-uy, ux); curl +1 bends right.
        s.vx += -uy * aCurl * s.curl * dt;
        s.vy += ux * aCurl * s.curl * dt;
      }
      // Friction opposes travel; sweeping cuts it by up to 6%.
      var aFric = SHEET.friction * (1 - 0.06 * sweeping);
      var nv = Math.max(0, v - aFric * dt);
      if (nv <= SHEET.stopSpeed && v <= aFric * dt + SHEET.stopSpeed) nv = 0;
      var scale = v > 0 ? nv / v : 0;
      s.vx *= scale; s.vy *= scale;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.angle += s.spinRate * dt * Math.min(1, v / 2);
      // Off the sheet: side lines and back line remove a stone entirely.
      if (Math.abs(s.y) > SHEET.width / 2 + SHEET.stoneR * 0.4 ||
          s.x - SHEET.stoneR > SHEET.backX || s.x < -1.2) {
        s.inPlay = false; s.vx = 0; s.vy = 0;
      }
    }
    // Collisions: equal masses, exchange the normal velocity component.
    var minD = SHEET.stoneR * 2;
    for (i = 0; i < stones.length; i++) {
      var a = stones[i];
      if (!a.inPlay) continue;
      for (j = i + 1; j < stones.length; j++) {
        var b = stones[j];
        if (!b.inPlay) continue;
        var dx = b.x - a.x, dy = b.y - a.y;
        var d2 = dx * dx + dy * dy;
        if (d2 >= minD * minD || d2 === 0) continue;
        var d = Math.sqrt(d2), nx = dx / d, ny = dy / d;
        var rvx = a.vx - b.vx, rvy = a.vy - b.vy;
        var closing = rvx * nx + rvy * ny;
        // Separate overlap so stones never interpenetrate.
        var push = (minD - d) / 2 + 0.0005;
        a.x -= nx * push; a.y -= ny * push;
        b.x += nx * push; b.y += ny * push;
        if (closing <= 0) continue;
        var impulse = closing * (1 + SHEET.restitution) / 2;
        a.vx -= impulse * nx; a.vy -= impulse * ny;
        b.vx += impulse * nx; b.vy += impulse * ny;
        // A whisper of tangential grip: glancing hits drag a little.
        var tx = -ny, ty = nx;
        var relT = (a.vx - b.vx) * tx + (a.vy - b.vy) * ty;
        a.vx -= relT * 0.04 * tx; a.vy -= relT * 0.04 * ty;
        b.vx += relT * 0.04 * tx; b.vy += relT * 0.04 * ty;
        a.touched = true; b.touched = true;
        // Struck stones pick up a hint of rotation from the hit.
        b.spinRate += relT * 0.35;
        if (closing > 0.12) events.push({ a: a.id, b: b.id, impact: closing, x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
      }
    }
    return events;
  }

  function anyMoving(stones) {
    for (var i = 0; i < stones.length; i++) {
      if (stones[i].inPlay && speed(stones[i]) > 0) return true;
    }
    return false;
  }

  /* Hog-line rule, applied once everything stops: the just-delivered stone
   * is removed if it never crossed the hog line and touched nothing. */
  function applyHogRule(stones, deliveredId) {
    for (var i = 0; i < stones.length; i++) {
      var s = stones[i];
      if (s.id === deliveredId && s.inPlay && !s.touched && s.x < SHEET.hogX) {
        s.inPlay = false; s.hogged = true;
        return true;
      }
    }
    return false;
  }

  /* Score an end: the team owning the stone closest to the button scores
   * one per stone closer than the opponent's best. Returns
   * {team: 'red'|'yellow'|null, points, counting:[ids]}. */
  function scoreEnd(stones) {
    var inH = stones.filter(inHouse).sort(function (p, q) {
      return distToButton(p) - distToButton(q);
    });
    if (!inH.length) return { team: null, points: 0, counting: [] };
    var team = inH[0].team, counting = [];
    for (var i = 0; i < inH.length; i++) {
      if (inH[i].team !== team) break;
      counting.push(inH[i].id);
    }
    return { team: team, points: counting.length, counting: counting };
  }

  /* Headless shot simulation used by the aim guide and the AI planner.
   * Clones the stones, delivers `shot` = {angle, power, curl} as a new
   * stone for `team`, runs the ice until rest (or maxTime), and returns
   * {stones, path, hitId} where path samples the delivered stone. */
  function simulateShot(stones, team, shot, opts) {
    opts = opts || {};
    var dt = opts.dt || 1 / 120;
    var maxTime = opts.maxTime || 14;
    var sim = stones.filter(function (s) { return s.inPlay; }).map(cloneStone);
    var fresh = makeStone('sim', team, SHEET.hackX, 0);
    deliver(fresh, shot.angle, shot.power, shot.curl);
    sim.push(fresh);
    var path = [{ x: fresh.x, y: fresh.y }];
    var hitId = null, t = 0, sampleEvery = Math.max(1, Math.round(0.09 / dt)), step = 0;
    while (t < maxTime && anyMoving(sim)) {
      var ev = stepWorld(sim, dt, opts.sweepIntensity
        ? { sweep: { id: 'sim', intensity: opts.sweepIntensity } } : null);
      if (hitId === null && ev.length) hitId = ev[0].a === 'sim' ? ev[0].b : ev[0].a;
      t += dt; step++;
      if (opts.collectPath && step % sampleEvery === 0 && fresh.inPlay) {
        path.push({ x: fresh.x, y: fresh.y });
      }
      if (opts.stopAtHit && hitId !== null) break;
    }
    if (opts.collectPath && fresh.inPlay) path.push({ x: fresh.x, y: fresh.y });
    applyHogRule(sim, 'sim');
    return { stones: sim, path: path, hitId: hitId, delivered: fresh, time: t };
  }

  var api = {
    SHEET: SHEET, makeStone: makeStone, cloneStone: cloneStone, speed: speed,
    distToButton: distToButton, inHouse: inHouse, releaseSpeed: releaseSpeed,
    drawPower: drawPower, deliver: deliver, stepWorld: stepWorld,
    anyMoving: anyMoving, applyHogRule: applyHogRule, scoreEnd: scoreEnd,
    simulateShot: simulateShot
  };
  global.GG = global.GG || {};
  global.GG.Physics = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
