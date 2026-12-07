/** Pure trade-plan math (no network, no orders). Fees are a % per side. */

const num = (v) => {
  if (v == null || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

/**
 * Single trade plan: entry / stop / target, sized from a $ risk amount.
 * Returns null fields when inputs are missing; `warn` explains bad geometry.
 */
export function planMath({ side = 'long', entry, stop, target, risk, feePct = 0, whole = true }) {
  const e = num(entry);
  const s = num(stop);
  const t = num(target);
  const r = num(risk);
  const f = Math.max(0, num(feePct) ?? 0) / 100;
  const out = { qty: null, notional: null, lossAtStop: null, gainAtTarget: null, rr: null, stopPct: null, targetPct: null, warn: null };
  if (!(e > 0)) return out;
  const dir = side === 'short' ? -1 : 1;
  if (s > 0) {
    out.stopPct = ((s - e) / e) * 100 * dir; // negative = loss
    if ((e - s) * dir <= 0) out.warn = side === 'short' ? 'Stop must be above entry for a short.' : 'Stop must be below entry for a long.';
  }
  if (t > 0) {
    out.targetPct = ((t - e) / e) * 100 * dir;
    if (!out.warn && (t - e) * dir <= 0) out.warn = side === 'short' ? 'Target must be below entry for a short.' : 'Target must be above entry for a long.';
  }
  const stopOk = s > 0 && (e - s) * dir > 0;
  const tgtOk = t > 0 && (t - e) * dir > 0;
  // Loss/gain per unit including fees on entry and exit.
  const lossPer = stopOk ? Math.abs(e - s) + f * (e + s) : null;
  const gainPer = tgtOk ? Math.abs(t - e) - f * (e + t) : null;
  if (stopOk && tgtOk && gainPer > 0) out.rr = gainPer / lossPer;
  if (lossPer && r > 0) {
    let q = r / lossPer;
    q = whole ? Math.floor(q) : Math.floor(q * 1e4) / 1e4;
    out.qty = q;
    out.notional = q * e;
    out.lossAtStop = q * lossPer;
    if (gainPer != null) out.gainAtTarget = q * gainPer;
  }
  return out;
}

/**
 * Buy ladder + one stop + trim targets.
 * levels: [{price, usd}] (usd = order size before fee). targets: [{price, pct}] (pct of coins sold).
 * Levels fill from the highest price down; `byFills[n-1]` is the result when only the first n fill.
 */
export function ladderMath({ levels = [], stop, targets = [], feePct = 0.25 }) {
  const f = Math.max(0, num(feePct) ?? 0) / 100;
  const st = num(stop);
  const ls = levels
    .map((l) => ({ price: num(l.price), usd: num(l.usd) }))
    .filter((l) => l.price > 0 && l.usd > 0)
    .sort((a, b) => b.price - a.price);
  const tg = targets
    .map((t) => ({ price: num(t.price), pct: num(t.pct) }))
    .filter((t) => t.price > 0 && t.pct > 0);
  const pctSum = tg.reduce((a, t) => a + t.pct, 0);
  const warn = [];
  if (st > 0 && ls.some((l) => l.price <= st)) warn.push('A buy level is at or below the stop; it would stop out right after filling.');
  if (pctSum > 100.0001) warn.push('Trim percentages add up to more than 100%.');

  const byFills = [];
  let coins = 0;
  let usd = 0;
  ls.forEach((l, i) => {
    coins += l.usd / l.price;
    usd += l.usd;
    const buyFees = usd * f;
    const avg = usd / coins;
    const stopProceeds = st > 0 ? coins * st * (1 - f) : null;
    const lossAtStop = stopProceeds != null ? usd + buyFees - stopProceeds : null;
    // trims at targets, rest unsold
    let sold = 0;
    let proceeds = 0;
    const trims = tg.map((t) => {
      const c = Math.min(coins * (t.pct / 100), coins - sold);
      sold += c;
      const net = c * t.price * (1 - f);
      proceeds += net;
      const cost = c * avg * (1 + f);
      return { price: t.price, coins: c, profit: net - cost };
    });
    const profitAll = trims.reduce((a, t) => a + t.profit, 0);
    byFills.push({
      n: i + 1,
      price: l.price,
      coins,
      usd,
      avg,
      buyFees,
      lossAtStop,
      lossPct: lossAtStop != null ? (lossAtStop / (usd + buyFees)) * 100 : null,
      trims,
      profitAll,
      leftoverCoins: coins - sold,
      rr: lossAtStop > 0 && profitAll > 0 ? profitAll / lossAtStop : null,
    });
  });
  return { levels: ls, targets: tg, byFills, all: byFills[byFills.length - 1] || null, first: byFills[0] || null, warn };
}
