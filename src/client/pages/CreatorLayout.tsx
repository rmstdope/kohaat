import { Link, NavLink, Navigate, Outlet } from "react-router";
import { useAuth } from "../auth";
import { texts } from "../texts";

/** Frame for the pages that require a login. */
export function CreatorLayout() {
  const { user, logout } = useAuth();
  if (user === undefined) return <main className="centered">{texts.loading}</main>;
  if (user === null) return <Navigate to="/login" replace />;

  return (
    <>
      <header className="topbar">
        <Link to="/" className="brand">
          Kohaat
        </Link>
        <nav>
          <NavLink to="/quizzes">{texts.nav.quizzes}</NavLink>
          {user.isAdmin && <NavLink to="/admin">{texts.nav.admin}</NavLink>}
        </nav>
        <span className="who">{user.username}</span>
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
