/* Granite & Glide — ai.js
 * The yellow skip thinks like a curler, not a dice roll. For every shot it
 * builds a menu of candidate deliveries — draws to spots in the house,
 * guards out front, takeouts on red stones, freezes onto the shot rock —
 * then plays each one out on the real physics (Physics.simulateShot) and
 * grades the resulting position: points on the board first, then stone
 * placement, guards and who owns the button. It throws the best candidate
 * it finds, with a human-sized execution error on line and weight, and it
 * calls its sweepers when a draw is dying short.
 */
(function (global) {
  'use strict';
  var P = (typeof module !== 'undefined' && module.exports)
    ? require('./physics.js') : global.GG.Physics;
  var S = P.SHEET;

  function gauss(rng) {
    var u = Math.max(1e-9, rng()), v = rng();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  }

  /* How good is this position for `team`? Points if the end stopped now
   * dominate; placement breaks ties toward buried shot rocks and guards. */
  function evaluate(stones, team, ctx) {
    var opp = team === 'red' ? 'yellow' : 'red';
    var sc = P.scoreEnd(stones);
    var diff = sc.team === team ? sc.points : sc.team === opp ? -sc.points : 0;
    var pos = 0, i, s, d;
    for (i = 0; i < stones.length; i++) {
      s = stones[i];
      if (!s.inPlay) continue;
      d = P.distToButton(s);
      var v = 0;
      if (d <= S.houseR + S.stoneR) v = 1.35 - d * 0.42;              // in the house
      else if (s.x > S.hogX && s.x < S.teeX - S.houseR && Math.abs(s.y) < 1.15) {
        v = 0.34 - Math.abs(s.y) * 0.12;                              // centre guard
        // Without hammer early in an end, a centre guard is the textbook
        // steal setup; protect a counting stone with one late, too.
        if (s.team === team && ctx && !ctx.hammer && ctx.stonesLeft >= 6) v += 0.55;
        if (s.team === team && diff > 0) v += 0.3;
      } else if (s.x >= S.teeX - S.houseR && d < S.houseR + 0.9) v = 0.18;
      pos += s.team === team ? v : -v;
    }
    // Shot rock is worth extra when stones are running out.
    if (sc.team) {
      var late = ctx && ctx.stonesLeft <= 2 ? 0.55 : 0.22;
      pos += sc.team === team ? late : -late;
    }
    // Without hammer on the last stone, a steal needs a guard or a buried
    // rock; with hammer, blanking beats giving up one. Nudge accordingly.
    if (ctx && ctx.stonesLeft === 1 && !ctx.hammer && diff === 0) pos -= 0.35;
    if (ctx && ctx.stonesLeft === 1 && ctx.hammer && diff === -1) pos -= 0.8;
    return diff * 5 + pos;
  }

  /* Aim helpers. A curling stone bends about 0.64 m on a draw, so the
   * release line starts that far on the other side of the target; the
   * planner's simulations correct any error in this estimate. */
  function aimAngle(tx, ty, curl) {
    var bend = curl * 0.64 * Math.min(1, tx / S.teeX);
    return Math.atan2(ty - bend, tx);
  }
  function powerForDistance(dist) {
    var v = Math.sqrt(2 * S.friction * dist);
    return Math.min(1, Math.max(0.05, (v - 3.8) / 4.6));
  }

  function candidates(stones, team) {
    var opp = team === 'red' ? 'yellow' : 'red';
    var list = [];
    function add(kind, label, angle, power, curl, targetX) {
      list.push({ kind: kind, label: label, angle: angle, power: power, curl: curl, targetX: targetX });
    }
    var draws = [
      [S.teeX, 0], [S.teeX - 0.55, 0.45], [S.teeX - 0.55, -0.45],
      [S.teeX + 0.55, 0.4], [S.teeX + 0.55, -0.4], [S.teeX - 1.05, 0],
      [S.teeX + 1.0, 0], [S.teeX - 0.3, 0.95], [S.teeX - 0.3, -0.95],
      [S.teeX + 0.35, 1.05], [S.teeX + 0.35, -1.05], [S.teeX - 1.45, 0.55],
      [S.teeX - 1.45, -0.55]
    ];
    var i, curl;
    for (i = 0; i < draws.length; i++) {
      for (curl = -1; curl <= 1; curl += 2) {
        var tx = draws[i][0], ty = draws[i][1];
        add('draw', 'draw', aimAngle(tx, ty, curl),
            powerForDistance(Math.hypot(tx, ty)), curl, tx);
      }
    }
    var guards = [[17.3, 0], [17.7, 0.65], [17.7, -0.65], [16.7, 0], [18.0, 0.2], [18.0, -0.2]];
    for (i = 0; i < guards.length; i++) {
      for (curl = -1; curl <= 1; curl += 2) {
        add('guard', 'guard', aimAngle(guards[i][0], guards[i][1], curl),
            powerForDistance(guards[i][0]), curl, guards[i][0]);
      }
    }
    // Takeouts and freezes on the opponent stones that matter most.
    var targets = stones.filter(function (s) {
      return s.inPlay && s.team === opp && s.x > S.hogX + 1.2;
    }).sort(function (a, b) { return P.distToButton(a) - P.distToButton(b); }).slice(0, 4);
    for (i = 0; i < targets.length; i++) {
      var t = targets[i];
      for (curl = -1; curl <= 1; curl += 2) {
        add('takeout', 'takeout', aimAngle(t.x, t.y, curl), 0.82, curl, t.x);
        add('takeout', 'peel', aimAngle(t.x, t.y, curl), 0.95, curl, t.x);
        add('freeze', 'freeze', aimAngle(t.x - 0.36, t.y, curl),
            powerForDistance(t.x - 0.36), curl, t.x - 0.36);
      }
    }
    return list;
  }

  /* Choose a shot. ctx = {stonesLeft (including this one), hammer}.
   * difficulty 'club' | 'pro' scales the execution error. */
  function planShot(stones, team, ctx, difficulty, rng) {
    rng = rng || Math.random;
    var menu = candidates(stones, team);
    // Textbook first rock without hammer: centre guard, then draw behind
    // it. (One-ply evaluation always prefers a counting stone, so the
    // skip's opening call is a rule, the way real skips play it.)
    if (ctx && ctx.stonesLeft === 8 && !ctx.hammer) {
      var guardsOnly = menu.filter(function (c) { return c.kind === 'guard'; });
      if (guardsOnly.length) menu = guardsOnly;
    }
    var best = null, bestValue = -Infinity;
    for (var i = 0; i < menu.length; i++) {
      var c = menu[i];
      var sim = P.simulateShot(stones, team, c, { dt: 1 / 90 });
      var value = evaluate(sim.stones, team, ctx);
      // Prefer the shot the skip can actually call: a hair of variety so
      // identical positions do not always produce identical games.
      value += rng() * 0.02;
      if (value > bestValue) { bestValue = value; best = c; }
    }
    var sigmaAngle = difficulty === 'pro' ? 0.0028 : 0.0058;   // radians
    var sigmaPower = difficulty === 'pro' ? 0.006 : 0.012;
    return {
      kind: best.kind, label: best.label, targetX: best.targetX,
      angle: best.angle + gauss(rng) * sigmaAngle,
      power: Math.min(1, Math.max(0.05, best.power + gauss(rng) * sigmaPower)),
      curl: best.curl, value: bestValue, considered: menu.length
    };
  }

  /* Sweep call while the AI stone slides: if it is dying short of its
   * target and still has ice to run, sweepers go to work. */
  function sweepDecision(stone, plan) {
    if (!plan || (plan.kind !== 'draw' && plan.kind !== 'guard' && plan.kind !== 'freeze')) return 0;
    var v = P.speed(stone);
    if (v <= 0 || stone.x > plan.targetX - 0.4) return 0;
    var projectedStop = stone.x + (v * v) / (2 * S.friction);
    return projectedStop < plan.targetX - 0.18 ? 0.85 : 0;
  }

  var api = { planShot: planShot, evaluate: evaluate, candidates: candidates, sweepDecision: sweepDecision };
  global.GG = global.GG || {};
  global.GG.AI = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
