import { Navigate, Outlet } from "react-router-dom";
import { getHomeRouteForRole } from "../context/AuthContext";
import { useAuth } from "../hooks/useAuth";

export function PublicOnlyRoute() {
  const { isAuthenticated, initializing, user } = useAuth();

  if (initializing) return null;
  if (isAuthenticated && user) {
    return <Navigate to={getHomeRouteForRole(user.role)} replace />;
  }

  return <Outlet />;
}
