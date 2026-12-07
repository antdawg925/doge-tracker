import { useEffect, useMemo, useState } from 'react';
import { assetKey } from '../../lib/assets';
import { formatPrice, formatUsd } from '../../lib/format';
import { planMath } from '../../lib/tradeMath';

const storeKey = (asset) => `tsb.tradeplan.v1.${assetKey(asset)}`;
const EMPTY = { side: 'long', entry: '', stop: '', target: '', risk: '100', fee: '' };

function load(asset) {
  try {
    const raw = JSON.parse(localStorage.getItem(storeKey(asset)) || 'null');
    return raw && typeof raw === 'object' ? { ...EMPTY, ...raw } : { ...EMPTY };
  } catch {
    return { ...EMPTY };
  }
}

/** Plan values that should be drawn on the chart (numbers only). */
export function planLinesOf(plan) {
  if (!plan) return [];
  const n = (v) => (v !== '' && Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : null);
  return [
    { id: 'plan-entry', kind: 'entry', price: n(plan.entry), label: `${plan.side === 'short' ? 'Short' : 'Buy'} entry` },
    { id: 'plan-stop', kind: 'stop', price: n(plan.stop), label: 'Plan stop' },
    { id: 'plan-target', kind: 'target', price: n(plan.target), label: 'Plan target' },
  ].filter((l) => l.price != null);
}

const tone = (v) => (v == null || v === 0 ? '' : v > 0 ? 'pos' : 'neg');

/**
 * Research: draft an entry / stop / target, see it on the chart with the S/R lines,
 * and size it from a $ risk amount. Planning only: nothing here places an order.
 */
export default function TradePlanPanel({ asset, spot, major, onPlanChange, onShow5Y, rangeId }) {
  const crypto = asset?.type === 'crypto';
  const [plan, setPlan] = useState(() => load(asset));
  const key = assetKey(asset);

  // Reload when the symbol changes
  useEffect(() => {
    setPlan(load(asset));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  useEffect(() => {
    try {
      localStorage.setItem(storeKey(asset), JSON.stringify(plan));
    } catch {
      /* private mode */
    }
    onPlanChange?.(plan);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [plan, key]);
  useEffect(() => () => onPlanChange?.(null), []); // eslint-disable-line react-hooks/exhaustive-deps

  const set = (k) => (e) => setPlan((p) => ({ ...p, [k]: e.target.value }));
  const feePct = plan.fee !== '' ? Number(plan.fee) : crypto ? 0.25 : 0;
  const m = useMemo(
    () => planMath({ ...plan, feePct, whole: !crypto || (Number(plan.entry) || 0) >= 1 }),
    [plan, feePct, crypto],
  );

  const sr = useMemo(() => {
    const s = major?.supports?.[0]?.price;
    const r = major?.resistances?.[0]?.price;
    return { s, r, s2: major?.supports?.[1]?.price, r2: major?.resistances?.[1]?.price, atr: major?.atrW || 0, hold: major?.holdingStop?.price };
  }, [major]);

  const suggest = (side) => {
    if (!(spot > 0)) return;
    const e = spot;
    let stop;
    let target;
    if (side === 'short') {
      stop = sr.r ? sr.r + sr.atr * 0.25 : e * 1.05;
      target = sr.s && sr.s < e ? sr.s : e * 0.88;
    } else {
      stop = sr.s && sr.s < e ? sr.s - sr.atr * 0.25 : e * 0.95;
      target = sr.r && sr.r > e ? sr.r : e * 1.1;
    }
    const f = (v) => String(Number(v.toPrecision(4)));
    setPlan((p) => ({ ...p, side, entry: f(e), stop: f(stop), target: f(target) }));
  };
  const clear = () => setPlan((p) => ({ ...EMPTY, risk: p.risk }));
  const unit = crypto ? 'coins' : 'shares';
  const nearSpot = Number(plan.entry) > 0 && spot > 0 ? ((Number(plan.entry) - spot) / spot) * 100 : null;
  const shortNeeds5Y = plan.side === 'short' && rangeId !== '5Y' && rangeId !== '10Y';
  const fmtQty = (q) => (q == null ? '—' : q.toLocaleString('en-US', { maximumFractionDigits: 4 }));

  return (
    <section className="card tplan">
      <div className="tplan__head">
        <h2>Trade plan</h2>
        <div className="tplan__side" role="group" aria-label="Side">
          {['long', 'short'].map((x) => (
            <button key={x} type="button" className={plan.side === x ? `is-on is-${x}` : ''} onClick={() => setPlan((p) => ({ ...p, side: x }))}>
              {x === 'long' ? 'Long' : 'Short'}
            </button>
          ))}
        </div>
      </div>
      <p className="small muted tplan__hint">Lines draw on the chart. Planning only; no orders are placed.</p>
      <div className="tplan__grid">
        {[
          ['entry', 'Entry'],
          ['stop', 'Stop'],
          ['target', 'Target'],
          ['risk', 'Risk $'],
        ].map(([k, label]) => (
          <label key={k} className={`tplan__f tplan__f--${k}`}>
            <span className="small muted">{label}</span>
            <input type="number" step="any" min="0" inputMode="decimal" value={plan[k]} onChange={set(k)} />
          </label>
        ))}
      </div>
      <div className="tplan__btns">
        <button type="button" className="btn btn--ghost" onClick={() => suggest('long')} disabled={!(spot > 0)}>Suggest long</button>
        <button type="button" className="btn btn--ghost" onClick={() => suggest('short')} disabled={!(spot > 0)}>Suggest short</button>
        <button type="button" className="btn btn--ghost" onClick={clear}>Clear</button>
      </div>
      {spot > 0 ? (
        <p className="small muted tplan__spot">
          Now {formatPrice(spot)}
          {nearSpot != null && Math.abs(nearSpot) > 0.05 ? ` · entry is ${Math.abs(nearSpot).toFixed(1)}% ${nearSpot < 0 ? 'below' : 'above'}` : ''}
          {sr.s ? ` · S ${formatPrice(sr.s)}` : ''}
          {sr.r ? ` · R ${formatPrice(sr.r)}` : ''}
        </p>
      ) : null}
      {m.warn ? <p className="small neg tplan__warn">{m.warn}</p> : null}
      <dl className="tplan__out">
        <div><dt>Size</dt><dd className="mono">{fmtQty(m.qty)} {m.qty != null ? unit : ''}</dd></div>
        <div><dt>Position</dt><dd className="mono">{m.notional != null ? formatUsd(m.notional) : '—'}</dd></div>
        <div><dt>Loss at stop</dt><dd className="mono neg">{m.lossAtStop != null ? `-${formatUsd(m.lossAtStop, { decimals: 0 })}` : '—'}{m.stopPct != null && !m.warn ? ` (${m.stopPct.toFixed(1)}%)` : ''}</dd></div>
        <div><dt>Gain at target</dt><dd className={`mono ${tone(m.gainAtTarget)}`}>{m.gainAtTarget != null ? `+${formatUsd(m.gainAtTarget, { decimals: 0 })}` : '—'}{m.targetPct != null && !m.warn ? ` (+${m.targetPct.toFixed(1)}%)` : ''}</dd></div>
        <div><dt>Reward : risk</dt><dd className={`mono ${m.rr == null ? '' : m.rr >= 2 ? 'pos' : m.rr < 1 ? 'neg' : ''}`}>{m.rr != null ? `${m.rr.toFixed(2)} : 1` : '—'}</dd></div>
        <div><dt>Fee / side</dt><dd className="mono"><input className="tplan__fee" type="number" step="any" min="0" inputMode="decimal" value={plan.fee} placeholder={String(feePct)} onChange={set('fee')} aria-label="Fee percent per side" />%</dd></div>
      </dl>
      <div className="tplan__foot">
        <button type="button" className={`btn btn--ghost${rangeId === '5Y' ? ' is-active' : ''}`} onClick={onShow5Y}>
          {rangeId === '5Y' ? 'Showing 5Y' : 'View 5Y chart'}
        </button>
        {shortNeeds5Y ? <span className="small tplan__warn tplan__warn--soft">Check the 5Y history before shorting.</span> : null}
      </div>
    </section>
  );
}
