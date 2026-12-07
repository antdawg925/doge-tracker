import { useEffect, useMemo, useState } from 'react';
import { formatCoins, formatPrice, formatUsd } from '../lib/format';
import { ladderMath } from '../lib/tradeMath';
import { useAssetPrice } from '../hooks/useAssetPrice';
import { DEFAULT_ASSET } from '../lib/assets';

const KEY = 'tsb.ladder.v1';
const PRESETS = {
  ladder: {
    label: 'DOGE ladder',
    levels: [{ price: '0.052', usd: '4000' }, { price: '0.050', usd: '4000' }, { price: '0.048', usd: '4000' }],
    stop: '0.045',
    targets: [{ price: '0.07', pct: '50' }, { price: '0.075', pct: '50' }],
  },
  bounce: {
    label: 'Quick bounce',
    levels: [{ price: '0.0458', usd: '6900' }],
    stop: '0.0449',
    targets: [{ price: '0.048', pct: '50' }, { price: '0.0495', pct: '50' }],
  },
};

function load() {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (raw && Array.isArray(raw.levels)) return { fee: '0.25', ...raw };
  } catch {
    /* fall through */
  }
  return { fee: '0.25', ...PRESETS.ladder };
}

const usd0 = (n) => formatUsd(n, { decimals: 0 });
const pnl = (n) => (n == null ? '—' : `${n >= 0 ? '+' : '-'}${usd0(Math.abs(n))}`);
const tone = (n) => (n == null || n === 0 ? '' : n > 0 ? 'pos' : 'neg');

/** Ladder / stop-out calculator: what do several buy limits + one stop + trims cost or make? Math only. */
export default function Ladder() {
  const [st, setSt] = useState(load);
  const { price: doge } = useAssetPrice(DEFAULT_ASSET);
  useEffect(() => {
    try {
      localStorage.setItem(KEY, JSON.stringify(st));
    } catch {
      /* private mode */
    }
  }, [st]);

  const res = useMemo(
    () => ladderMath({ levels: st.levels, stop: st.stop, targets: st.targets, feePct: st.fee === '' ? 0 : st.fee }),
    [st],
  );
  const setRow = (list, i, k) => (e) =>
    setSt((p) => ({ ...p, [list]: p[list].map((r, j) => (j === i ? { ...r, [k]: e.target.value } : r)) }));
  const addRow = (list, row) => setSt((p) => ({ ...p, [list]: [...p[list], row] }));
  const delRow = (list, i) => setSt((p) => ({ ...p, [list]: p[list].filter((_, j) => j !== i) }));
  const input = (v, onChange, label, w) => (
    <input type="number" step="any" min="0" inputMode="decimal" value={v} onChange={onChange} aria-label={label} className="ladder__in" style={w ? { width: w } : undefined} />
  );
  const all = res.all;
  const first = res.first;
  const stopN = Number(st.stop);

  return (
    <div className="ladder">
      <div className="ladder__top">
        <h1>Ladder calculator</h1>
        <div className="ladder__presets">
          {Object.entries(PRESETS).map(([id, p]) => (
            <button key={id} type="button" className="btn btn--ghost" onClick={() => setSt((s) => ({ ...s, ...p }))}>{p.label}</button>
          ))}
          {doge > 0 ? <span className="small muted">DOGE now {formatPrice(doge)}</span> : null}
        </div>
      </div>
      <p className="muted small">Buy limits fill from the highest price down. Fees are added on every buy and sell. Math only; nothing here places an order.</p>

      <div className="ladder__cols">
        <section className="card ladder__inputs">
          <h2>Buy levels</h2>
          {st.levels.map((l, i) => (
            <div key={i} className="ladder__row">
              <span className="ladder__n">{i + 1}</span>
              <label><span className="small muted">Price</span>{input(l.price, setRow('levels', i, 'price'), `Level ${i + 1} price`)}</label>
              <label><span className="small muted">Spend $</span>{input(l.usd, setRow('levels', i, 'usd'), `Level ${i + 1} dollars`)}</label>
              <button type="button" className="btn btn--ghost ladder__x" onClick={() => delRow('levels', i)} aria-label="Remove level">×</button>
            </div>
          ))}
          <button type="button" className="btn btn--ghost" onClick={() => addRow('levels', { price: '', usd: '' })}>+ Buy level</button>

          <h2>Stop</h2>
          <div className="ladder__row">
            <label><span className="small muted">Stop price</span>{input(st.stop, (e) => setSt((p) => ({ ...p, stop: e.target.value })), 'Stop price')}</label>
            <label><span className="small muted">Fee % / side</span>{input(st.fee, (e) => setSt((p) => ({ ...p, fee: e.target.value })), 'Fee percent', '5rem')}</label>
          </div>

          <h2>Trim targets</h2>
          {st.targets.map((t, i) => (
            <div key={i} className="ladder__row">
              <span className="ladder__n">{i + 1}</span>
              <label><span className="small muted">Sell at</span>{input(t.price, setRow('targets', i, 'price'), `Target ${i + 1} price`)}</label>
              <label><span className="small muted">% of coins</span>{input(t.pct, setRow('targets', i, 'pct'), `Target ${i + 1} percent`, '5rem')}</label>
              <button type="button" className="btn btn--ghost ladder__x" onClick={() => delRow('targets', i)} aria-label="Remove target">×</button>
            </div>
          ))}
          <button type="button" className="btn btn--ghost" onClick={() => addRow('targets', { price: '', pct: '' })}>+ Target</button>
        </section>

        <section className="card ladder__out">
          {all ? (
            <>
              <div className="ladder__hero">
                <div>
                  <span className="small muted">If all {res.levels.length} fill and the stop hits</span>
                  <strong className="ladder__big neg">{all.lossAtStop != null ? `-${usd0(all.lossAtStop)}` : '—'}</strong>
                  <span className="small muted">{all.lossPct != null ? `${all.lossPct.toFixed(1)}% of ${usd0(all.usd)} spent` : 'add a stop'}</span>
                </div>
                {res.levels.length > 1 ? (
                  <div>
                    <span className="small muted">If only the first fills</span>
                    <strong className="ladder__big neg">{first.lossAtStop != null ? `-${usd0(first.lossAtStop)}` : '—'}</strong>
                    <span className="small muted">{usd0(first.usd)} at {formatPrice(first.price)}</span>
                  </div>
                ) : null}
                <div>
                  <span className="small muted">If every target hits</span>
                  <strong className={`ladder__big ${tone(all.profitAll)}`}>{res.targets.length ? pnl(all.profitAll) : '—'}</strong>
                  <span className="small muted">{all.rr != null ? `${all.rr.toFixed(1)}× the stop loss` : ''}</span>
                </div>
              </div>
              <dl className="ladder__stats">
                <div><dt>Total coins</dt><dd className="mono">{formatCoins(all.coins)}</dd></div>
                <div><dt>Average cost</dt><dd className="mono">{formatPrice(all.avg)}</dd></div>
                <div><dt>Spent</dt><dd className="mono">{usd0(all.usd)} + {usd0(all.buyFees)} fees</dd></div>
                <div><dt>Stop</dt><dd className="mono">{stopN > 0 ? `${formatPrice(stopN)} (${(((stopN - all.avg) / all.avg) * 100).toFixed(1)}% vs avg)` : '—'}</dd></div>
              </dl>
              <div className="ladder__tablewrap">
                <table className="ladder__table">
                  <thead>
                    <tr><th>Fills</th><th>Coins</th><th>Avg</th><th>Stop loss</th>{res.targets.map((t) => <th key={t.price}>@{formatPrice(t.price)}</th>)}</tr>
                  </thead>
                  <tbody>
                    {res.byFills.map((r) => (
                      <tr key={r.n}>
                        <td>{r.n} <span className="muted small">@{formatPrice(r.price)}</span></td>
                        <td className="mono">{formatCoins(r.coins)}</td>
                        <td className="mono">{formatPrice(r.avg)}</td>
                        <td className="mono neg">{r.lossAtStop != null ? `-${usd0(r.lossAtStop)}` : '—'}</td>
                        {r.trims.map((t) => <td key={t.price} className={`mono ${tone(t.profit)}`}>{pnl(t.profit)}</td>)}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {res.targets.length ? <p className="muted small">Target columns show the profit on that trim alone, after fees. Unsold coins left after all trims: {formatCoins(all.leftoverCoins)}.</p> : null}
            </>
          ) : (
            <p className="muted">Enter at least one buy level with a price and dollar amount.</p>
          )}
          {res.warn.map((w) => <p key={w} className="small neg">{w}</p>)}
        </section>
      </div>
    </div>
  );
}
