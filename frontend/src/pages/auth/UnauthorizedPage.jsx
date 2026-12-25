import { ShieldOff } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { Button } from "../../components/common/Button";
import { Card, CardBody } from "../../components/common/Card";
import { getHomeRouteForRole } from "../../context/AuthContext";
import { useAuth } from "../../hooks/useAuth";

export function UnauthorizedPage() {
  const { user, isAuthenticated } = useAuth();
  const navigate = useNavigate();

  return (
    <div className="flex min-h-screen items-center justify-center bg-enterprise-offwhite p-4 dark:bg-[#0F172A]">
      <Card className="w-full max-w-md">
        <CardBody className="space-y-4 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-red-50 text-red-700 dark:bg-red-950/40 dark:text-red-300">
            <ShieldOff className="h-6 w-6" />
          </div>
          <h1 className="text-lg font-semibold text-enterprise-navy dark:text-white">
            Access Restricted
          </h1>
          <p className="text-sm text-enterprise-slate dark:text-slate-300">
            You do not have permission to view this section. Role access is enforced by the application and backend API.
          </p>
          <Button
            onClick={() =>
              navigate(isAuthenticated && user ? getHomeRouteForRole(user.role) : "/login", { replace: true })
            }
          >
            Go to Your Workspace
          </Button>
        </CardBody>
      </Card>
    </div>
  );
}
