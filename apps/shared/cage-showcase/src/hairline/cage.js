/**
 * Cage: carma's hub on the floor, its own tiles linked round it, and four empty sockets on dashed links on the side that
 * faces a vending machine. The machine is the cage: a cabinet whose front is bars, four compartments behind them, each
 * module resting on a spiral coil, a flap at the bottom. The pointer picks a module, over its compartment or its socket:
 * the coil turns, the module drops, comes out through the flap, arcs to its socket, and its link turns solid and bright.
 * Leaving sends it back and frees carmaPM again, the rest pose. The modules are built as what they are: a projector with
 * a lens, a plate of printed buildings, a tile of flow lines, two offset sheets. The slider is the arc's height. The hit
 * test runs on the compartments and the docked poses, which never move.
 */
const {
  Cam, clamp, facing, fit, hull, lerp, open, poly, prism, proj, ringAt, rings, rrect, seg,
  tdone, tset, tval, tween, disposer, mk, pointer, put, register, solid,
} = HL;

// the hub and its floor, as in the package's hub: cell pitch, tile half, tile height, hub half, hub height; the camera's scale
const D = 48, HS = 10, TT = 3, HUB = 17, HT = 8, S = 1.6;
// carma's own tiles, by cell, each a little off the grid
const TILES = [[0, -1], [1, -1], [1, 0], [1, 1]], JIT = [[2, -2], [-2, 1.5], [1.5, 2.5], [-2, -1.5]];
// the cabinet: front plane, back, half width, top; the barred window, the flap's hole, the coil's radius
const X1 = -90, X0 = -118, W2 = 34, ZT = 86, OZ0 = 26, OZ1 = 80, OY = 30, FZ0 = 3, FZ1 = 21, FY = 29.5, RC = 2.6;
// the modules: name, compartment's y, shelf's z, socket's cell
const MODS = [["carmaPM", 4, 55, [0, 1]], ["pm-tools", 4, 28, [-1, 1]], ["FlowFieldParticles", -21, 55, [-1, 0]], ["WmsBlend", -21, 28, [-1, -1]]];
// a module's footprint halves and its scale; where it rests and where it falls, behind the bars; the bin's floor; the fall's
// share of the way out; the lag between the coil and the flight, and the flight's length: two legs, a fall and an arc across
// the floor, which at the default 700ms land before the eye finds them
const MX = 6, MY = 7, K = 1.25, XR = X1 - 9.5, XF = X1 - 8.5, ZBIN = 3, F1 = 0.22, LAG = 280, FLY = 1000;

/** The camera, fitted to the cabinet, the floor and the highest arc at the slider's far end. */
function camera() {
  const C = Cam(45, 0.5, S);
  const apex = MODS.map(([, y, , [i, j]]) => [lerp(XF, i * D, 0.5), lerp(y, j * D, 0.5), 60]);
  fit(C, [[X0, -W2, ZT], [X0, W2, ZT], [X1, W2, 0], [X1, -W2, 0], [-58, 58, 0], [60, -60, 0], [60, 60, 0], ...apex], 200, 166);
  return C;
}

/** Whether a screen point lies inside a convex outline. */
const inside = (pg, [px, py]) => {
  const c = pg.map((a, i, _, b = pg[(i + 1) % pg.length]) => (b[0] - a[0]) * (py - a[1]) - (b[1] - a[1]) * (px - a[0]));
  return c.every((v) => v >= 0) || c.every((v) => v <= 0);
};

/** Module k with the middle of its foot at o: its solids, back to front, and the marks on them. */
function shape(P0, front, k, [x, y, z]) {
  const P = (u, v, w) => P0(x + K * (u - x), y + K * (v - y), z + K * (w - z));
  const box = (x0, y0, x1, y1, z0, z1, r = 1.2, b = 0.6, [o, i] = rings(x + x0, y + y0, x + x1, y + y1, r, b)) => prism(P, front, o, i, z + z0, z + z1);
  if (k === 0) { // carmaPM: a projector's body, a round lens on its front
    const disc = (dx, r) => Array.from({ length: 16 }, (_, n) => P(x + dx, y + r * Math.cos((n * Math.PI) / 8), z + 3.6 + r * Math.sin((n * Math.PI) / 8)));
    const a = disc(MX - 1, 2.8), b = disc(MX + 1.6, 2.8);
    return { solids: [box(-MX, -MY, MX - 1, MY, 0, 7, 2.6, 1), { sil: poly(hull(a.concat(b))), crease: "" }], marks: poly(b) + poly(disc(MX + 1.6, 1.3)) };
  }
  if (k === 1) // pm-tools: a plate, three printed buildings on it
    return { solids: [box(-MX, -MY, MX, MY, 0, 1.6, 2, 0.8), box(-4.5, -5.5, -0.5, -1.5, 1.6, 9), box(0.5, -5, 4.5, -0.5, 1.6, 5.5), box(-3, 1.5, 2, 5.5, 1.6, 11)], marks: "" };
  if (k === 2) { // FlowFieldParticles: a flat tile, curved flow lines across its top
    const flow = [-3.2, 0, 3.2].map((u) => open(Array.from({ length: 9 }, (_, n, __, v = -5.5 + n * 1.375) => P(x + u + 1.5 * Math.sin(v * 0.45), y + v, z + 3)))).join("");
    return { solids: [box(-MX, -MY, MX, MY, 0, 3, 2.6, 1)], marks: flow };
  }
  // WmsBlend: two thin sheets, the upper one offset
  return { solids: [box(-MX, -MY + 2.5, MX - 2.5, MY, 0, 1, 1.5, 0.6), box(-MX + 2.5, -MY, MX, MY - 2.5, 3.5, 4.5, 1.5, 0.6)], marks: "" };
}

function mount({ stage, svg, read }, value) {
  const bag = disposer(), C = camera(), P = proj(C), front = facing(C);
  let H = value;
  const mods = MODS.map(([name, yc, zs, [i, j]], k) => ({ k, name, yc, zs, sx: i * D, sy: j * D, c: tween(k ? 0 : 1), f: tween(k ? 0 : 1, FLY), drawn: "", moving: false }));
  const g = mk("g", {}, svg), path = (d, cls = "nf", parent = g) => mk("path", { d, class: cls }, parent);
  const at = (y, z, x = X1) => P(x, y, z);

  // the floor's grid under the hub
  let d = "";
  for (let v = -68; v <= 69; v += D / 2) d += seg(P(v, -68, 0), P(v, 68, 0)) + seg(P(-68, v, 0), P(68, v, 0));
  path(d, "nf lo");
  // the cabinet stands behind everything, so what stands inside it comes first: the shelves' edges, the coils, the modules
  const [br, bi] = rings(X0, -W2, X1, W2, 4, 1.4), body = prism(P, front, br, bi, 0, ZT), shell = hull(ringAt(P, br, 0).concat(ringAt(P, br, ZT)));
  path([28, 55].map((z) => seg(at(-OY, z, X1 - 4), at(OY - 6, z, X1 - 4))).join(""), "nf lo");
  const coil = (yc, zs, ph) => open(Array.from({ length: 55 }, (_, n, __, t = n / 54, a = ph + t * 6 * Math.PI) =>
    P(lerp(X1 - 3, X1 - 18, t), yc + RC * Math.cos(a), zs + RC + RC * Math.sin(a))));
  for (const m of mods) m.coil = path("", "nf lo");
  const inG = mk("g", {}, g);
  // the cabinet over them, opaque but for the window and the flap's hole; the bars across the window, the flap
  const ring = (y0, z0, y1, z1, r) => rrect(y0, z0, y1, z1, r, 3).map((q) => at(q.u, q.v));
  const area = (p) => p.reduce((s, a, i) => s + a[0] * p[(i + 1) % p.length][1] - p[(i + 1) % p.length][0] * a[1], 0);
  const hole = (p) => (area(p) * area(shell) > 0 ? p.slice().reverse() : p);
  const win = ring(-OY, OZ0, OY, OZ1, 3), slot = ring(-FY, FZ0, FY, FZ1, 2.5);
  path(poly(shell) + poly(hole(win)) + poly(hole(slot)), "fo");
  path(body.sil, "sil nf");
  path(body.crease, "nf lo");
  path(poly(win) + poly(slot));
  path(Array.from({ length: 9 }, (_, n) => seg(at(-OY + 6 * (n + 1), OZ0), at(-OY + 6 * (n + 1), OZ1))).join(""));
  const flap = path("", "");
  const flapD = (th) => {
    const h = FZ1 - 0.5, w = (u, v) => P(X1 + (h - v) * Math.sin(th), u, h - (h - v) * Math.cos(th));
    return poly(rrect(-FY + 1, FZ0 + 0.5, FY - 1, h, 2, 3).map((q) => w(q.u, q.v))) + seg(w(-8, FZ0 + 3.5), w(8, FZ0 + 3.5));
  };

  // the floor: carma's links, solid; the sockets' links, dashed, and the sockets
  const ends = (x, y) => { const m = Math.max(Math.abs(x), Math.abs(y)); return [(HUB + 1) / m, 1 - (HS + 1) / m]; };
  const lk = (x, y, u) => P(x * u, y * u, 0);
  const tiles = TILES.map(([i, j], k) => ({ x: i * D + JIT[k][0], y: j * D + JIT[k][1] }));
  let links = "", sockets = "";
  for (const t of tiles) { const [a, b] = ends(t.x, t.y); links += seg(lk(t.x, t.y, a), lk(t.x, t.y, b)); }
  for (const m of mods) {
    const [a, b] = ends(m.sx, m.sy), n = Math.max(2, Math.round((Math.hypot(m.sx, m.sy) * (b - a)) / 6));
    for (let q = 0; q < n; q++) links += seg(lk(m.sx, m.sy, a + ((b - a) * (q + 0.15)) / n), lk(m.sx, m.sy, a + ((b - a) * (q + 0.65)) / n));
    sockets += poly(rrect(m.sx - HS, m.sy - HS, m.sx + HS, m.sy + HS, 4, 4).map((q) => P(q.u, q.v, 0)));
  }
  path(links);
  path(sockets, "nf lo");
  for (const m of mods) m.link = path("", "nf");
  // the hub and carma's tiles, back to front
  for (const t of [...tiles, null].sort((a, b) => (a ? a.x + a.y : 0) - (b ? b.x + b.y : 0))) {
    if (t) { const [o, i] = rings(t.x - HS, t.y - HS, t.x + HS, t.y + HS, 4, 1.1); put(solid(g), prism(P, front, o, i, 0, TT)); continue; }
    const [o, i] = rings(-HUB, -HUB, HUB, HUB, 7, 1.3);
    put(solid(g), prism(P, front, o, i, 0, HT));
    path(poly(rrect(-HUB + 2.8, -HUB + 2.8, HUB - 2.8, HUB - 2.8, 4.2, 4).map((q) => P(q.u, q.v, HT))), "nf lo");
    path(poly(rrect(-7, -7, 7, 7, 2, 4).map((q) => P(q.u, q.v, HT))));
  }
  const outG = mk("g", {}, g);
  for (const m of mods) m.g = mk("g", {}, inG);

  /** Where module m stands: on its coil, falling behind the bars, or on its arc from the bin to its socket. */
  function where(m, c, f) {
    const top = m.zs + 2 * RC;
    if (f <= 0) return [lerp(XR, XF, c), m.yc, top];
    if (f < F1) return [XF, m.yc, lerp(top, ZBIN, f / F1)];
    const s = (f - F1) / (1 - F1);
    return [lerp(XF, m.sx, s), lerp(m.yc, m.sy, s), lerp(ZBIN, 0, s) + H * 4 * s * (1 - s)];
  }
  function draw(m, c, f) {
    const key = `${c.toFixed(4)} ${f.toFixed(4)} ${H}`;
    if (key === m.drawn) return m.o;
    m.drawn = key;
    const o = (m.o = where(m, c, f)), sh = shape(P, front, m.k, o);
    if (!m.els) { m.els = sh.solids.map(() => solid(m.g)); m.mk = path("", "nf", m.g); }
    sh.solids.forEach((p, n) => put(m.els[n], p));
    m.mk.setAttribute("d", sh.marks);
    m.coil.setAttribute("d", coil(m.yc, m.zs, c * 3 * Math.PI));
    const [a, b] = ends(m.sx, m.sy), l = clamp((f - 0.6) / 0.4, 0, 1);
    m.link.setAttribute("d", l > 0.002 ? seg(lk(m.sx, m.sy, a), lk(m.sx, m.sy, lerp(a, b, l))) : "");
    // in front of the cabinet once it is past the bars; the one on its way is painted after the ones at rest
    const place = o[0] > X1 + 2 ? outG : inG, moving = c > 0 && c < 1;
    if (m.g.parentNode !== place || (moving && !m.moving)) place.append(m.g);
    m.moving = moving;
    return o;
  }

  let flapTh = NaN;
  const B = register(stage, (_dt, now) => {
    let moving = false, out = 0;
    for (const m of mods) {
      const c = tval(m.c, now), f = tval(m.f, now), o = draw(m, c, f);
      if (!tdone(m.c, now) || !tdone(m.f, now)) moving = true;
      if (f > F1 && f < 1) out = Math.max(out, Math.sin(Math.PI * clamp((o[0] - XF) / 24, 0, 1)));
    }
    if (out !== flapTh) { flapTh = out; flap.setAttribute("d", flapD(out * 1.35)); }
    return moving;
  });
  bag.add(B.unregister);

  // what the pointer can pick, in poses that never move: the compartment's window, the module docked on its socket
  for (const m of mods) {
    const y0 = m.yc > 0 ? 0 : -OY, y1 = m.yc > 0 ? OY : 0, z0 = m.zs - 2, z1 = m.zs < 50 ? 53 : OZ1;
    m.cell = [at(y0, z0), at(y1, z0), at(y1, z1), at(y0, z1)];
    m.dock = hull([[-1, -1], [1, -1], [1, 1], [-1, 1]].flatMap(([u, v]) => [P(m.sx + u * HS, m.sy + v * HS, 0), P(m.sx + u * 9, m.sy + v * 9, 14)]));
  }
  const hit = (p) => mods.findIndex((m) => inside(m.cell, p) || inside(m.dock, p));
  let act = -2;
  /** Frees module a (-1 frees carmaPM, the rest pose); every other module goes back behind its bars. */
  function choose(a) {
    if (a === act) return;
    act = a;
    const now = performance.now(), free = Math.max(a, 0);
    mods.forEach((m, k) => {
      const on = k === free;
      tset(m.c, on ? 1 : 0, now, on ? 0 : LAG);
      tset(m.f, on ? 1 : 0, now, on ? LAG : 0);
      m.els[0].sil.classList.toggle("hi", on);
      m.link.classList.toggle("hi", on);
    });
    read.textContent = a < 0 ? "rest" : mods[a].name;
    B.wake();
  }
  for (const m of mods) draw(m, tval(m.c, 0), tval(m.f, 0));
  flap.setAttribute("d", flapD(0));
  choose(-1);

  bag.add(pointer(stage, { move: (p) => choose(hit(p)), leave: () => choose(-1) }));
  bag.add(() => svg.replaceChildren());
  return { set: (v) => { H = v; B.wake(); for (const m of mods) m.drawn = ""; }, destroy: bag.dispose };
}

hairline({
  name: "cage",
  means: "carma's hub has empty sockets; its add-ons wait in a caged vending machine. Pick one: it drops out and docks.",
  rules: [1, 4, 5, 6, 8],
  range: [12, 28, 44],
  tour: [[100, 136], [132, 120], [164, 202], null],
  mount,
});
