import { useEffect, useRef } from "react";
import { Link, NavLink, Navigate, Outlet, useLocation } from "react-router";
import { useAuth } from "../auth";
import { readConnect } from "../connectDraft";
import { texts } from "../texts";
import { useNameLine } from "./topbarName";

/** Frame for the pages that require a login. */
export function CreatorLayout() {
  const { user, refresh, logout } = useAuth();
  const { pathname } = useLocation();

  const bar = useRef<HTMLElement>(null);
  useNameLine(bar, user?.name, user?.isAdmin);

  // Some pages ask the server nothing, and the account may have been deleted meanwhile.
  useEffect(() => {
    void refresh();
  }, [pathname, refresh]);

  if (user === undefined) return <main className="centered">{texts.loading}</main>;
  if (user === null) return <Navigate to="/login" replace />;
  // Every way of logging in ends here; on the way to connecting an assistant it goes on to that.
  const connecting = readConnect(Date.now());
  if (connecting) return <Navigate to={`/connect/${connecting.ticket}`} replace />;

  return (
    <>
      <header className="topbar" ref={bar}>
        <Link to="/" className="brand">
          Kohaat
        </Link>
        <nav>
          <NavLink to="/quizzes">{texts.nav.quizzes}</NavLink>
          {user.isAdmin && <NavLink to="/admin">{texts.nav.admin}</NavLink>}
        </nav>
        <NavLink to="/account" className="who">
          <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
            <circle cx="12" cy="8" r="4" />
            <path d="M4 21c0-4.4 3.6-7 8-7s8 2.6 8 7" />
          </svg>
          <span>{user.name}</span>
        </NavLink>
        <button type="button" className="quiet" onClick={() => void logout()}>
          {texts.nav.logout}
        </button>
      </header>
      <main className="page">
        <Outlet />
      </main>
    </>
  );
}
