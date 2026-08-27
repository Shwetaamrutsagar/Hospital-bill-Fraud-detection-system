import { Navigate, useLocation } from "react-router-dom";
import { useAuth } from "./AuthContext";

/*
 * Client-side gate. This only decides what to RENDER — it is a convenience, not
 * security. The backend must independently enforce auth and role on every /api
 * route, because anyone can call the API directly regardless of this component.
 */
export default function ProtectedRoute({ children, role }) {
  const { user, ready } = useAuth();
  const loc = useLocation();

  if (!ready) return null; // still restoring session
  if (!user) return <Navigate to="/login" replace state={{ from: loc.pathname }} />;
  if (role && user.role !== role)
    return <div className="view"><div className="empty">You don’t have access to this page.</div></div>;
  return children;
}
