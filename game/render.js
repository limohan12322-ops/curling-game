/* Granite & Glide — render.js
 * Canvas painting for the arena. The static ice (pebbled sheet, painted
 * lines, house rings, neighbouring sheets, boards and crowd) is rendered
 * once to an offscreen canvas; each frame blits it and draws the living
 * parts: stones with granite shading and rotating handles, the aim guide,
 * brush trails and brooms while sweeping, impact flashes, the magnified
 * house inset and the scoreboard. World metres map to pixels with one
 * uniform scale so the house stays a true circle.
 */
(function (global) {
  'use strict';
  var P = global.GG.Physics, S = P.SHEET;

  var LAYOUT = {
    W: 1280, H: 540, scale: 37, hackPx: 124, cy: 272,
    panelX: 992, panelW: 264,
    insetCx: 1124, insetCy: 148, insetR: 106, insetScale: 56
  };
  function wx(x) { return LAYOUT.hackPx + x * LAYOUT.scale; }
  function wy(y) { return LAYOUT.cy + y * LAYOUT.scale; }
  function ix(x) { return LAYOUT.insetCx + (x - S.teeX) * LAYOUT.insetScale; }
  function iy(y) { return LAYOUT.insetCy + y * LAYOUT.insetScale; }

  var TEAM = {
    red: { main: '#d92b2b', dark: '#8f1414', light: '#ff7a6b', label: 'RED' },
    yellow: { main: '#f2b705', dark: '#a87a00', light: '#ffd94d', label: 'YELLOW' }
  };

  // Deterministic speckle so granite does not shimmer between frames.
  function hash(n) { var x = Math.sin(n * 127.1) * 43758.5453; return x - Math.floor(x); }

  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function drawHouse(ctx, cx, cy, scale, alpha) {
    var rings = [
      [S.houseR, '#2b6cb0'], [1.22, '#f4f9fc'], [0.61, '#c53030'], [0.15, '#f4f9fc']
    ];
    ctx.save();
    ctx.globalAlpha = alpha;
    for (var i = 0; i < rings.length; i++) {
      ctx.beginPath();
      ctx.arc(cx, cy, rings[i][0] * scale, 0, Math.PI * 2);
      ctx.fillStyle = rings[i][1];
      ctx.fill();
      ctx.strokeStyle = 'rgba(20,50,80,0.35)';
      ctx.lineWidth = 1.2;
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawSheet(ctx, cy, alpha, main) {
    var x0 = wx(-1.7), x1 = wx(22.7);
    var halfH = (S.width / 2) * LAYOUT.scale;
    ctx.save();
    ctx.globalAlpha = alpha;
    // Ice body with a soft vertical sheen.
    var grad = ctx.createLinearGradient(0, cy - halfH, 0, cy + halfH);
    grad.addColorStop(0, '#cfe6f2');
    grad.addColorStop(0.42, '#eef7fc');
    grad.addColorStop(0.58, '#e2f0f8');
    grad.addColorStop(1, '#bcd9ea');
    ctx.fillStyle = grad;
    ctx.fillRect(x0, cy - halfH, x1 - x0, halfH * 2);
    // Pebble: thousands of frozen droplets catching the light.
    var i, px, py;
    for (i = 0; i < 2600; i++) {
      px = x0 + hash(i * 1.7 + cy) * (x1 - x0);
      py = cy - halfH + hash(i * 2.3 + cy * 0.1) * halfH * 2;
      ctx.fillStyle = i % 3 ? 'rgba(255,255,255,0.5)' : 'rgba(120,165,195,0.35)';
      ctx.fillRect(px, py, 1.6, 1.6);
    }
    // Skate scratches and old slide paths.
    ctx.strokeStyle = 'rgba(255,255,255,0.35)';
    ctx.lineWidth = 1;
    for (i = 0; i < 26; i++) {
      var sy = cy - halfH + hash(i * 5.1 + cy) * halfH * 2;
      ctx.beginPath();
      ctx.moveTo(x0 + hash(i * 3.3) * 500, sy);
      ctx.lineTo(x0 + 500 + hash(i * 7.7) * 420, sy + (hash(i * 9.2) - 0.5) * 14);
      ctx.stroke();
    }
    drawHouse(ctx, wx(S.teeX), cy, LAYOUT.scale, 1);
    // Painted lines.
    function vline(x, color, width) {
      ctx.strokeStyle = color; ctx.lineWidth = width;
      ctx.beginPath(); ctx.moveTo(wx(x), cy - halfH); ctx.lineTo(wx(x), cy + halfH); ctx.stroke();
    }
    ctx.setLineDash([7, 6]);
    ctx.strokeStyle = 'rgba(43,108,176,0.55)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(x0, cy); ctx.lineTo(x1, cy); ctx.stroke();
    ctx.setLineDash([]);
    vline(S.hogX, '#c53030', 5);            // hog line
    vline(S.teeX, 'rgba(30,60,90,0.5)', 2); // tee line
    vline(S.backX, 'rgba(30,60,90,0.65)', 3);
    vline(-0.6, 'rgba(30,60,90,0.4)', 2);
    // Side lines.
    ctx.strokeStyle = 'rgba(30,60,90,0.7)'; ctx.lineWidth = 2.5;
    ctx.strokeRect(x0, cy - halfH, x1 - x0, halfH * 2);
    // Hack: two rubber footholds at the delivery end.
    ctx.fillStyle = '#33475c';
    roundRect(ctx, wx(-0.32), cy - 16, 14, 9, 3); ctx.fill();
    roundRect(ctx, wx(-0.32), cy + 7, 14, 9, 3); ctx.fill();
    if (main) {
      ctx.fillStyle = 'rgba(30,60,90,0.75)';
      ctx.font = '700 11px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('HOG', wx(S.hogX), cy - halfH + 15);
      ctx.fillText('TEE', wx(S.teeX), cy - halfH + 15);
      ctx.fillText('HACK', wx(0), cy + halfH - 7);
    }
    ctx.restore();
  }

  var staticLayer = null;
  function buildStatic() {
    staticLayer = document.createElement('canvas');
    staticLayer.width = LAYOUT.W; staticLayer.height = LAYOUT.H;
    var ctx = staticLayer.getContext('2d');
    // Arena darkness with a pool of light over the sheet.
    var bg = ctx.createRadialGradient(520, 272, 120, 640, 272, 900);
    bg.addColorStop(0, '#274b6e');
    bg.addColorStop(0.55, '#1a3552');
    bg.addColorStop(1, '#101f33');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, LAYOUT.W, LAYOUT.H);
    // Neighbouring sheets, dimmed, so the club feels alive.
    drawSheet(ctx, 62, 0.38, false);
    drawSheet(ctx, 482, 0.38, false);
    // Boards between sheets carrying the club banner.
    ctx.fillStyle = '#f7fafc';
    ctx.fillRect(40, 152, 940, 24);
    ctx.fillRect(40, 368, 940, 24);
    ctx.fillStyle = '#1a3552';
    ctx.font = '800 15px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('G R A N I T E   &   G L I D E   •   C L U B   C H A M P I O N S H I P', 510, 169);
    ctx.fillText('SWEEP HARD  •  DRAW TO THE BUTTON  •  HAMMER TIME', 510, 385);
    ctx.fillStyle = '#c53030';
    ctx.fillRect(40, 152, 940, 3); ctx.fillRect(40, 389, 940, 3);
    // The sheet of honour.
    drawSheet(ctx, LAYOUT.cy, 1, true);
    // Right panel backing.
    ctx.fillStyle = '#16293f';
    roundRect(ctx, LAYOUT.panelX, 14, LAYOUT.panelW, LAYOUT.H - 28, 14); ctx.fill();
    ctx.strokeStyle = 'rgba(140,190,230,0.35)'; ctx.lineWidth = 1.5;
    roundRect(ctx, LAYOUT.panelX, 14, LAYOUT.panelW, LAYOUT.H - 28, 14); ctx.stroke();
    ctx.fillStyle = '#bcd9ea';
    ctx.font = '800 13px system-ui, sans-serif';
    ctx.fillText('HOUSE CAM', LAYOUT.insetCx, 34);
  }

  function drawStone(ctx, px, py, r, team, angle, seed, glow) {
    var c = TEAM[team];
    ctx.save();
    // Shadow the stone throws on the ice.
    ctx.beginPath();
    ctx.ellipse(px + r * 0.32, py + r * 0.42, r * 1.02, r * 0.82, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(25,55,85,0.38)';
    ctx.fill();
    if (glow) {
      ctx.beginPath(); ctx.arc(px, py, r * 1.45, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(255,215,80,0.9)'; ctx.lineWidth = 2.5; ctx.stroke();
    }
    // Granite body.
    var g = ctx.createRadialGradient(px - r * 0.38, py - r * 0.42, r * 0.15, px, py, r * 1.05);
    g.addColorStop(0, '#c3ccd4'); g.addColorStop(0.55, '#8a939c'); g.addColorStop(1, '#5d666f');
    ctx.beginPath(); ctx.arc(px, py, r, 0, Math.PI * 2);
    ctx.fillStyle = g; ctx.fill();
    ctx.strokeStyle = 'rgba(30,40,50,0.55)'; ctx.lineWidth = 1; ctx.stroke();
    // Speckled granite flecks, fixed per stone.
    for (var i = 0; i < 14; i++) {
      var a = hash(seed * 31 + i) * Math.PI * 2;
      var d = hash(seed * 17 + i) * r * 0.78;
      ctx.fillStyle = i % 2 ? 'rgba(255,255,255,0.5)' : 'rgba(40,50,60,0.45)';
      ctx.beginPath();
      ctx.arc(px + Math.cos(a) * d, py + Math.sin(a) * d, Math.max(0.7, r * 0.07), 0, Math.PI * 2);
      ctx.fill();
    }
    // Polished top and the team-coloured handle, rotating with the stone.
    ctx.beginPath(); ctx.arc(px, py, r * 0.66, 0, Math.PI * 2);
    ctx.fillStyle = '#aeb8c0'; ctx.fill();
    ctx.strokeStyle = 'rgba(30,40,50,0.4)'; ctx.stroke();
    ctx.translate(px, py);
    ctx.rotate(angle);
    var hg = ctx.createLinearGradient(0, -r * 0.3, 0, r * 0.3);
    hg.addColorStop(0, c.light); hg.addColorStop(0.5, c.main); hg.addColorStop(1, c.dark);
    ctx.fillStyle = hg;
    roundRect(ctx, -r * 0.62, -r * 0.21, r * 1.24, r * 0.42, r * 0.2); ctx.fill();
    ctx.beginPath(); ctx.arc(0, 0, r * 0.24, 0, Math.PI * 2);
    ctx.fillStyle = c.dark; ctx.fill();
    ctx.beginPath(); ctx.arc(-r * 0.07, -r * 0.07, r * 0.09, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255,255,255,0.75)'; ctx.fill();
    ctx.restore();
  }

  function drawBrooms(ctx, stone, time, intensity) {
    // Two broom heads scrubbing the ice just ahead of the stone.
    var v = P.speed(stone);
    if (v <= 0) return;
    var ux = stone.vx / v, uy = stone.vy / v;
    var px = wx(stone.x) + ux * 20, py = wy(stone.y) + uy * 20;
    var wob = Math.sin(time * 34) * 7 * intensity;
    ctx.save();
    ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    ctx.lineWidth = 3; ctx.lineCap = 'round';
    for (var k = -1; k <= 1; k += 2) {
      var bx = px - uy * (9 * k + wob), by = py + ux * (9 * k + wob);
      ctx.beginPath();
      ctx.moveTo(bx - ux * 13, by - uy * 13);
      ctx.lineTo(bx + ux * 13, by + uy * 13);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(180,120,60,0.9)';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(bx, by);
      ctx.lineTo(bx - ux * 30 - uy * 16 * k, by - uy * 30 + ux * 16 * k);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,0.85)';
      ctx.lineWidth = 3;
    }
    ctx.restore();
  }

  function drawScoreboard(ctx, state) {
    var x = LAYOUT.panelX + 14, w = LAYOUT.panelW - 28, y = 278;
    ctx.save();
    ctx.textAlign = 'left';
    ctx.fillStyle = '#eaf4fb';
    ctx.font = '800 15px system-ui, sans-serif';
    ctx.fillText('SCOREBOARD', x, y);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#ffd94d';
    ctx.font = '800 14px system-ui, sans-serif';
    ctx.fillText('END ' + state.end + ' / ' + state.totalEnds, x + w, y);
    y += 12;
    // Per-end table.
    var ends = Math.max(state.totalEnds, state.endScores.length);
    var colW = (w - 58) / ends;
    ctx.font = '700 11px system-ui, sans-serif';
    ctx.textAlign = 'center';
    var i, team;
    for (i = 0; i < ends; i++) {
      var cxp = x + 58 + colW * (i + 0.5);
      ctx.fillStyle = i + 1 === state.end ? '#ffd94d' : '#8fb6d4';
      ctx.fillText(String(i + 1), cxp, y + 11);
      if (i + 1 === state.end) {
        ctx.fillStyle = TEAM[state.hammer].main;
        ctx.beginPath(); ctx.arc(cxp, y + 19, 3.2, 0, Math.PI * 2); ctx.fill();
      }
    }
    var rows = ['red', 'yellow'];
    for (var r = 0; r < 2; r++) {
      team = rows[r];
      var ry = y + 24 + r * 26;
      ctx.fillStyle = r ? 'rgba(255,255,255,0.05)' : 'rgba(255,255,255,0.1)';
      roundRect(ctx, x, ry, w, 23, 5); ctx.fill();
      ctx.fillStyle = TEAM[team].main;
      ctx.beginPath(); ctx.arc(x + 11, ry + 11.5, 6, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#eaf4fb';
      ctx.font = '800 11px system-ui, sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(team === 'red' ? 'YOU' : 'CPU', x + 21, ry + 15);
      ctx.textAlign = 'center';
      ctx.font = '800 13px system-ui, sans-serif';
      for (i = 0; i < ends; i++) {
        var sc = state.endScores[i];
        ctx.fillStyle = '#eaf4fb';
        ctx.fillText(sc ? String(sc[team]) : '·', x + 58 + colW * (i + 0.5), ry + 16);
      }
    }
    y += 24 + 52 + 8;
    // Totals and hammer.
    ctx.textAlign = 'left';
    ctx.font = '900 26px system-ui, sans-serif';
    ctx.fillStyle = TEAM.red.light;
    ctx.fillText(String(state.totals.red), x + 4, y + 24);
    ctx.fillStyle = '#8fb6d4';
    ctx.font = '800 15px system-ui, sans-serif';
    ctx.fillText('—', x + 40, y + 22);
    ctx.fillStyle = TEAM.yellow.light;
    ctx.font = '900 26px system-ui, sans-serif';
    ctx.fillText(String(state.totals.yellow), x + 62, y + 24);
    ctx.textAlign = 'right';
    ctx.font = '800 12px system-ui, sans-serif';
    ctx.fillStyle = '#eaf4fb';
    ctx.fillText('HAMMER: ' + (state.hammer === 'red' ? 'YOU' : 'CPU'), x + w, y + 14);
    ctx.fillStyle = '#8fb6d4';
    ctx.font = '600 11px system-ui, sans-serif';
    ctx.fillText(state.phaseLabel || '', x + w, y + 30);
    y += 44;
    // Stones still to throw this end.
    for (r = 0; r < 2; r++) {
      team = rows[r];
      ctx.textAlign = 'left';
      ctx.fillStyle = '#bcd9ea';
      ctx.font = '700 11px system-ui, sans-serif';
      ctx.fillText(team === 'red' ? 'Your stones' : 'CPU stones', x, y + 11);
      for (i = 0; i < 8; i++) {
        var left = 8 - state.thrown[team];
        ctx.beginPath();
        ctx.arc(x + 92 + i * 17, y + 7, 6, 0, Math.PI * 2);
        ctx.fillStyle = i < left ? TEAM[team].main : 'rgba(255,255,255,0.14)';
        ctx.fill();
      }
      y += 22;
    }
    ctx.restore();
  }

  function drawInset(ctx, state) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(LAYOUT.insetCx, LAYOUT.insetCy, LAYOUT.insetR, 0, Math.PI * 2);
    ctx.clip();
    var g = ctx.createLinearGradient(0, LAYOUT.insetCy - LAYOUT.insetR, 0, LAYOUT.insetCy + LAYOUT.insetR);
    g.addColorStop(0, '#d9edf7'); g.addColorStop(1, '#b4d4e8');
    ctx.fillStyle = g;
    ctx.fillRect(LAYOUT.insetCx - LAYOUT.insetR, LAYOUT.insetCy - LAYOUT.insetR,
                 LAYOUT.insetR * 2, LAYOUT.insetR * 2);
    drawHouse(ctx, LAYOUT.insetCx, LAYOUT.insetCy, LAYOUT.insetScale, 1);
    // Tee and centre lines in the inset.
    ctx.strokeStyle = 'rgba(30,60,90,0.45)'; ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(LAYOUT.insetCx, LAYOUT.insetCy - LAYOUT.insetR);
    ctx.lineTo(LAYOUT.insetCx, LAYOUT.insetCy + LAYOUT.insetR);
    ctx.moveTo(LAYOUT.insetCx - LAYOUT.insetR, LAYOUT.insetCy);
    ctx.lineTo(LAYOUT.insetCx + LAYOUT.insetR, LAYOUT.insetCy);
    ctx.stroke();
    var sorted = state.stones.filter(function (s) { return s.inPlay; })
      .sort(function (a, b) { return a.y - b.y; });
    for (var i = 0; i < sorted.length; i++) {
      var s = sorted[i];
      if (Math.hypot(s.x - S.teeX, s.y) > 2.4) continue;
      drawStone(ctx, ix(s.x), iy(s.y), S.stoneR * LAYOUT.insetScale,
                s.team, s.angle, s.seed || 1,
                state.counting && state.counting.indexOf(s.id) >= 0);
    }
    ctx.restore();
    ctx.beginPath();
    ctx.arc(LAYOUT.insetCx, LAYOUT.insetCy, LAYOUT.insetR, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(160,205,240,0.7)'; ctx.lineWidth = 2.5; ctx.stroke();
  }

  /* state: {stones, aim:{path,hitId,show}|null, brushTrail:[{x,y,a}],
   * sweep:{stone,intensity}|null, flashes:[{x,y,t}], counting:[ids],
   * end,totalEnds,endScores,totals,hammer,thrown,phaseLabel,banner} */
  function draw(ctx, state, time) {
    if (!staticLayer) buildStatic();
    ctx.drawImage(staticLayer, 0, 0);
    var i, s;
    // Polished brush trail: where the sweepers have warmed the ice.
    if (state.brushTrail && state.brushTrail.length > 1) {
      ctx.save();
      ctx.lineCap = 'round';
      for (i = 1; i < state.brushTrail.length; i++) {
        var p0 = state.brushTrail[i - 1], p1 = state.brushTrail[i];
        ctx.strokeStyle = 'rgba(140,205,245,' + (0.6 * p1.a) + ')';
        ctx.lineWidth = 17;
        ctx.beginPath();
        ctx.moveTo(wx(p0.x), wy(p0.y));
        ctx.lineTo(wx(p1.x), wy(p1.y));
        ctx.stroke();
      }
      ctx.restore();
    }
    // Aim guide: dotted predicted path, ring where the stone would stop.
    if (state.aim && state.aim.show && state.aim.path && state.aim.path.length > 1) {
      ctx.save();
      for (i = 0; i < state.aim.path.length; i++) {
        var p = state.aim.path[i];
        var fade = 0.25 + 0.65 * (i / state.aim.path.length);
        ctx.beginPath();
        ctx.arc(wx(p.x), wy(p.y), 3.1, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(20,90,160,' + fade + ')';
        ctx.fill();
      }
      var end = state.aim.path[state.aim.path.length - 1];
      ctx.beginPath();
      ctx.arc(wx(end.x), wy(end.y), S.stoneR * LAYOUT.scale, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(20,90,160,0.85)';
      ctx.lineWidth = 2;
      ctx.setLineDash([5, 4]);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
    }
    // Stones on the main sheet, far side first.
    var sorted = state.stones.filter(function (st) { return st.inPlay; })
      .sort(function (a, b) { return a.y - b.y; });
    for (i = 0; i < sorted.length; i++) {
      s = sorted[i];
      drawStone(ctx, wx(s.x), wy(s.y), S.stoneR * LAYOUT.scale, s.team, s.angle,
                s.seed || 1, state.counting && state.counting.indexOf(s.id) >= 0);
    }
    // The stone waiting in the hack while you aim.
    if (state.aim) {
      drawStone(ctx, wx(0), wy(0), S.stoneR * LAYOUT.scale, 'red',
                (state.aim.curl || 0) * 0.6, 99, false);
    }
    if (state.sweep && state.sweep.intensity > 0.03) {
      drawBrooms(ctx, state.sweep.stone, time, state.sweep.intensity);
    }
    // Impact flashes.
    if (state.flashes) {
      ctx.save();
      for (i = 0; i < state.flashes.length; i++) {
        var f = state.flashes[i];
        ctx.beginPath();
        ctx.arc(wx(f.x), wy(f.y), 8 + f.t * 46, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(255,255,255,' + Math.max(0, 0.75 - f.t * 1.6) + ')';
        ctx.lineWidth = 3;
        ctx.stroke();
      }
      ctx.restore();
    }
    drawInset(ctx, state);
    drawScoreboard(ctx, state);
    // Centre banner for end / match results.
    if (state.banner) {
      ctx.save();
      ctx.fillStyle = 'rgba(10,25,42,0.72)';
      roundRect(ctx, 250, 196, 520, 128, 16); ctx.fill();
      ctx.strokeStyle = 'rgba(255,217,77,0.8)'; ctx.lineWidth = 2;
      roundRect(ctx, 250, 196, 520, 128, 16); ctx.stroke();
      ctx.textAlign = 'center';
      ctx.fillStyle = '#ffd94d';
      ctx.font = '900 34px system-ui, sans-serif';
      ctx.fillText(state.banner.title, 510, 248);
      ctx.fillStyle = '#eaf4fb';
      ctx.font = '600 17px system-ui, sans-serif';
      ctx.fillText(state.banner.sub, 510, 282);
      ctx.restore();
    }
  }

  global.GG.Render = {
    LAYOUT: LAYOUT, wx: wx, wy: wy, draw: draw, drawStone: drawStone,
    drawHouse: drawHouse, TEAM: TEAM
  };
})(window);
