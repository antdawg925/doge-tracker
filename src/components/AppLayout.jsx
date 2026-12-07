import { useEffect, useMemo, useRef, useState } from 'react';
import TelegramConnect from './TelegramConnect.jsx';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import DogePlanProvider from './DogePlanProvider.jsx';
import MobileTabBar from './MobileTabBar.jsx';
import { useAuth } from '../hooks/authContext.js';
import { supabase } from '../lib/supabase.js';
import { createSupabasePlanBackend } from '../lib/planStoreSupabase.js';
import ErrorBoundary from './ErrorBoundary.jsx';

const NAV = [
  { to: '/home', label: 'Home', end: true, match: ['/', '/home'] },
  { to: '/research', label: 'Research' },
  { to: '/plan', label: 'Plan' },
  { to: '/positions', label: 'Positions' },
  { to: '/scanner', label: 'Scanner' },
  { to: '/ladder', label: 'Ladder' },
  { to: '/bot', label: 'My Bot' },
  { to: '/paper', label: 'Paper Comp' },
];
const OWNER_NAV = [{ to: '/admin', label: 'Admin' }];

function AccountPopover() {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const close = (e) => (e.type === 'keydown' ? e.key === 'Escape' : !ref.current?.contains(e.target)) && setOpen(false);
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', close);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', close);
    };
  }, [open]);
  return (
    <div className="acct-pop" ref={ref}>
      <button type="button" className="btn btn--ghost" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        Account
      </button>
      {open ? (
        <div className="acct-pop__panel" role="dialog" aria-label="Account settings">
          <TelegramConnect />
        </div>
      ) : null}
    </div>
  );
}

function AccountMenu() {
  const { user, displayName, isOwner, loading, signOut } = useAuth();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  if (loading) return null;
  if (!user) {
    if (pathname === '/login') return null;
    return (
      <div className="desk-nav__account">
        <Link to="/login" className="btn btn--primary desk-nav__signin">
          Sign in
        </Link>
      </div>
    );
  }
  return (
    <div className="desk-nav__account">
      <span className="desk-nav__user" title={user.email}>
        {displayName}
        {isOwner ? <span className="badge badge--owner">Owner</span> : null}
      </span>
      <AccountPopover />
      <button
        type="button"
        className="btn btn--ghost"
        onClick={async () => {
          const done = signOut();
          navigate('/', { replace: true });
          await done;
        }}
      >
        Sign out
      </button>
    </div>
  );
}

import OrderResultModal from './orders/OrderResultModal.jsx';

export default function AppLayout() {
  const { pathname } = useLocation();
  const { user, loading, isOwner, hasBotAccess, pendingRequests, homePath } = useAuth();
  // DOGE plan storage + polling only for the Trade Smart Bot tier.
  const botUserId = hasBotAccess ? (user?.id ?? null) : null;
  const planBackend = useMemo(
    () => (botUserId && supabase ? createSupabasePlanBackend(supabase, botUserId) : null),
    [botUserId],
  );
  // Home is only for signed-out visitors (hidden while the session check runs, to avoid a flash)
  const base = user || loading ? NAV.filter((n) => n.to !== '/home') : NAV;
  const withLab = hasBotAccess || isOwner ? [...base, { to: '/paper-lab', label: 'Paper Lab' }] : base;
  const links = isOwner ? [...withLab, ...OWNER_NAV] : withLab;

  return (
    <div className="desk-shell">
      <header className="desk-nav">
        <NavLink to={user ? homePath : '/'} className="desk-nav__brand" end>
          <img
            className="desk-nav__mark-img"
            src="/favicon.svg"
            alt=""
            width={28}
            height={28}
            decoding="async"
          />
          <span className="desk-nav__title">Trade Smart</span>
        </NavLink>
        <nav className="desk-nav__links" aria-label="Primary">
          {links.map(({ to, label, end, match }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              className={({ isActive }) => {
                const active = match ? match.includes(pathname) : isActive;
                return `desk-nav__link${active ? ' is-active' : ''}`;
              }}
            >
              {label}
              {to === '/admin' && pendingRequests > 0 ? (
                <span className="desk-nav__count" title={`${pendingRequests} bot access request(s)`}>
                  {pendingRequests}
                </span>
              ) : null}
            </NavLink>
          ))}
        </nav>
        <AccountMenu />
      </header>
      {planBackend ? (
        // Bot tier: the user's DOGE plan (Supabase) polls on every tab so alerts keep checking.
        <DogePlanProvider key={botUserId} backend={planBackend}>
          <Outlet />
        </DogePlanProvider>
      ) : (
        <Outlet />
      )}
      <MobileTabBar />
      <ErrorBoundary name="Order confirmation">
        <OrderResultModal />
      </ErrorBoundary>
    </div>
  );
}
