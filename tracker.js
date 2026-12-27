// Normalized rectangles are [x,y,w,h]. Evaluate once per sample, in timestamp order.
function overlap(a, b) {
  const [x, y, w, h] = a,
    [X, Y, W, H] = b;
  const area =
    Math.max(0, Math.min(x + w, X + W) - Math.max(x, X)) *
    Math.max(0, Math.min(y + h, Y + H) - Math.max(y, Y));
  return area / (w * h + W * H - area || 1);
}
// Minimum-cost one-to-one assignment, with a private unmatched column per box.
function assignment(costs) {
  const n = costs.length,
    m = costs[0].length,
    u = Array(n + 1).fill(0),
    v = Array(m + 1).fill(0);
  const p = Array(m + 1).fill(0),
    path = Array(m + 1).fill(0);
  for (let i = 1; i <= n; i++) {
    p[0] = i;
    let j = 0;
    const best = Array(m + 1).fill(Infinity),
      used = Array(m + 1).fill(false);
    do {
      used[j] = true;
      const row = p[j];
      let delta = Infinity,
        k = 0;
      for (let a = 1; a <= m; a++)
        if (!used[a]) {
          const d = costs[row - 1][a - 1] - u[row] - v[a];
          if (d < best[a]) {
            best[a] = d;
            path[a] = j;
          }
          if (best[a] < delta) {
            delta = best[a];
            k = a;
          }
        }
      for (let a = 0; a <= m; a++) {
        if (used[a]) {
          u[p[a]] += delta;
          v[a] -= delta;
        } else best[a] -= delta;
      }
      j = k;
    } while (p[j] !== 0);
    do {
      const k = path[j];
      p[j] = p[k];
      j = k;
    } while (j);
  }
  const result = [];
  for (let j = 1; j <= m; j++) if (p[j]) result[p[j] - 1] = j - 1;
  return result;
}
function clothingDistance(a, b) {
  if (!a || !b || a.length !== b.length) return null;
  const bc = a.reduce((s, n, i) => s + n * b[i], 0) / 4;
  return Math.sqrt(Math.max(0, 1 - Math.min(1, bc)));
}
function tracker() {
  let tracks = [],
    next = 1;
  const center = ([x, y, w, h]) => [x + w / 2, y + h / 2];
  const appearance = (a, b) =>
    a.reduce((s, v, i) => s + Math.abs(v - b[i]), 0) / a.length;
  function cost(k, b, t, tone, sig, detection) {
    const dt = t - k.t,
      a = k.box,
      [x, y] = center(b),
      [ox, oy] = center(a);
    // A passing server can obscure a seated diner. Keep the diner ID
    // available for reappearance instead of transferring it to the occluder.
    if (
      k.resting >= 6 &&
      k.count >= 8 &&
      k.seatedHeight &&
      b[3] > 1.55 * k.seatedHeight &&
      (detection?.role === "Waiter" ||
        (b[3] > 1.35 * a[3] && detection?.conf < 0.55))
    )
      return 10;
    // A seated track contracts when an occluder passes, then a taller
    // detection may appear off center. Leave the original ID dormant.
    if (
      k.resting >= 6 &&
      k.seatedHeight &&
      b[3] > 1.5 * k.seatedHeight &&
      a[1] - b[1] > 0.22 * k.seatedHeight &&
      detection?.pose?.standing
    )
      return 10;
    if (
      k.resting >= 3 &&
      k.seatedHeight &&
      a[3] < 0.75 * k.seatedHeight &&
      b[3] > 1.8 * a[3] &&
      b[3] > 1.15 * k.seatedHeight &&
      Math.abs(x - ox) > 0.2 * a[2] &&
      detection?.role === "Customer" &&
      detection.conf > 0.6
    )
      return 10;
    const hasTone = k.tone && tone,
      diff = hasTone ? appearance(k.tone, tone) : 0;
    // The top of a standing person's box can stay visible while a table
    // or crossing person hides the legs. Compare against the last full view.
    const ref = k.full;
    if (
      ref &&
      t - ref.t <= 1 &&
      k.resting < 3 &&
      tone &&
      ref.tone &&
      sig &&
      ref.sig
    ) {
      const dtFull = t - ref.t,
        ax = ref.box[0] + ref.box[2] / 2,
        h = ref.box[3],
        ratio = b[3] / h,
        offset = Math.abs(x - ax - ref.vx * dtFull) / ref.box[2],
        top = Math.abs(b[1] - ref.box[1] - ref.vy * dtFull) / h,
        width = b[2] / ref.box[2];
      const partial = ratio >= 0.42 && ratio < 0.81;
      const returning = k.partial && ratio >= 0.81 && ratio <= 1.25;
      if (
        (partial || returning) &&
        top < 0.13 &&
        offset < 0.57 &&
        width > 0.55 &&
        width < 1.55 &&
        Math.abs(ref.tone[0] - tone[0]) < 37 &&
        !(
          detection?.role === "Customer" &&
          detection.conf > 0.8 &&
          !detection.pose?.standing
        )
      ) {
        // Use only the visible bands, aligning their heights before comparison.
        let sim = 0;
        for (let i = 0; i < 2; i++) {
          const j = Math.round(i * Math.min(1, ratio));
          for (let a = 0; a < 14; a++)
            sim += ref.sig[j * 14 + a] * sig[i * 14 + a];
        }
        if (sim / 2 > 0.48)
          return 0.18 + 0.34 * offset + 0.8 * top + 0.18 * (1 - sim / 2);
      }
    }
    const d = clothingDistance(k.sig, sig);
    if (d !== null && ((dt > 0.5 && d > 0.55) || (dt <= 0.5 && d > 0.84)))
      return 10;
    if (dt > 2.5 && (d === null || d > 0.36 || k.count < 5)) return 10;
    if (dt > 1 && (!hasTone || diff > 26 || k.count < 3)) return 10;
    const dx = k.vx * Math.min(dt, 1.4),
      dy = k.vy * Math.min(dt, 1.4);
    const predicted = [a[0] + dx, a[1] + dy, a[2], a[3]];
    const h = Math.max(0.12, (a[3] + b[3]) / 2),
      w = Math.max(0.05, (a[2] + b[2]) / 2);
    const drift = (mx, my) => Math.hypot((x - ox - mx) / w, (y - oy - my) / h);
    const gap = Math.min(drift(dx, dy), drift(0, 0) + 0.45);
    const size =
      Math.abs(Math.log(b[3] / a[3])) + 0.35 * Math.abs(Math.log(b[2] / a[2]));
    if (gap > 1.7 + dt * 0.6 || size > 0.95 || (dt > 0.5 && size > 0.55))
      return 10;
    const iou = Math.max(overlap(predicted, b), 0.7 * overlap(a, b));
    return (
      0.29 * (1 - iou) +
      0.27 * gap +
      0.42 * size +
      (d === null ? 0.0055 * diff : 0.002 * diff + 0.39 * d) +
      0.068 * (dt - 0.25)
    );
  }
  return (boxes, t, tones = [], signatures = [], detections = []) => {
    tracks = tracks.filter(
      (k) =>
        t - k.t <=
        (k.sig && k.count >= 5 ? 4 : k.tone && k.count >= 3 ? 2.5 : 1),
    );
    if (!boxes.length) return [];
    const costs = boxes.map((b, i) =>
      tracks
        .map((k) => cost(k, b, t, tones[i], signatures[i], detections[i]))
        .concat(boxes.map((_, j) => (i === j ? 0.92 : 10))),
    );
    const pool = tracks.slice(),
      chosen = assignment(costs);
    return boxes.map((box, i) => {
      let k = pool[chosen[i]],
        dt = k ? t - k.t : 0;
      const elapsed = dt;
      const tone = tones[i];
      if (!k) {
        k = { id: next++, count: 0, vx: 0, vy: 0 };
        tracks.push(k);
      }
      const seen = detections[i];
      const prior = k.full;
      const partial =
        prior &&
        t - prior.t <= 1 &&
        box[3] < 0.81 * prior.box[3] &&
        Math.abs(box[1] - prior.box[1]) < 0.2 * prior.box[3];
      if (dt > 0 && !partial) {
        const [x, y] = center(box),
          [ox, oy] = center(k.partial && prior ? prior.box : k.box);
        if (k.partial && prior) dt = t - prior.t;
        const smooth = dt > 0.5 ? 0.2 : 0.65;
        k.vx = (1 - smooth) * k.vx + (smooth * (x - ox)) / dt;
        k.vy = (1 - smooth) * k.vy + (smooth * (y - oy)) / dt;
      }
      const sig = signatures[i];
      k.partial = !!partial;
      if (!partial && seen?.pose?.standing && k.service >= 2)
        k.full = { box, t, tone, sig, vx: k.vx, vy: k.vy };
      if (seen?.role === "Waiter" && seen.conf >= 0.25)
        k.service = Math.min(6, (k.service || 0) + 1);
      else if (!partial && seen?.role === "Customer")
        k.service = Math.max(0, (k.service || 0) - 1);
      if (sig && !partial) {
        if (!k.sig) k.sig = sig.slice();
        else if (clothingDistance(k.sig, sig) < 0.56) {
          for (let j = 0; j < sig.length; j += 14) {
            let sum = 0;
            for (let l = j; l < j + 14; l++) {
              k.sig[l] = k.sig[l] * 0.82 + sig[l] * 0.18;
              sum += k.sig[l] ** 2;
            }
            for (let l = j; l < j + 14; l++) k.sig[l] /= Math.sqrt(sum) || 1;
          }
        }
      }
      if (tone && !partial)
        k.tone = k.tone
          ? k.tone.map((a, j) => a * 0.65 + tone[j] * 0.35)
          : tone.slice();

      if (
        seen?.role === "Customer" &&
        seen.conf >= 0.35 &&
        (!k.box || overlap(k.box, box) > 0.52)
      )
        k.resting = Math.min(12, (k.resting || 0) + 1);
      else k.resting = Math.max(0, (k.resting || 0) - 2);
      if (k.resting >= 3)
        k.seatedHeight = k.seatedHeight
          ? 0.9 * k.seatedHeight + 0.1 * box[3]
          : box[3];
      if (!k.resting) k.seatedHeight = null;
      Object.assign(k, { box, t, count: k.count + 1 });
      return {
        box,
        id: k.id,
        ...(elapsed > 0.26 ? { rejoined: elapsed } : {}),
      };
    });
  };
}
module.exports = { tracker };
