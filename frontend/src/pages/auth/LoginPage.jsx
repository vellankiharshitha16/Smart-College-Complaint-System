import { useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { LogIn } from "lucide-react";
import { Button } from "../../components/common/Button";
import { Card, CardBody, CardHeader } from "../../components/common/Card";
import { ErrorBanner } from "../../components/common/ErrorBanner";
import { getHomeRouteForRole } from "../../context/AuthContext";
import { useAuth } from "../../hooks/useAuth";
import { useToast } from "../../hooks/useToast";
import { extractApiError } from "../../utils/formatters";
import { loginSchema } from "../../utils/validators";

export function LoginPage() {
  const { login } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const [serverError, setServerError] = useState("");

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: "", password: "" },
  });

  const onSubmit = async (values) => {
    setServerError("");
    try {
      const loggedInUser = await login(values);
      toast.success(`Signed in as ${loggedInUser.full_name}`);
      const next = location.state?.from || getHomeRouteForRole(loggedInUser.role);
      navigate(next, { replace: true });
    } catch (err) {
      setServerError(extractApiError(err, "Unable to sign in."));
    }
  };

  return (
    <Card>
      <CardHeader
        title="Sign in to SCMS"
        subtitle="Use your registered student, approved staff, or administrator credentials."
      />
      <CardBody>
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
          <ErrorBanner message={serverError} />

          <div>
            <label htmlFor="login-email" className="block text-xs font-medium text-enterprise-slate dark:text-slate-300">
              Email Address
            </label>
            <input
              id="login-email"
              type="email"
              autoComplete="email"
              {...register("email")}
              className="mt-1 w-full rounded-md border border-enterprise-grey bg-white px-3 py-2 text-sm text-enterprise-navy dark:border-enterprise-slate dark:bg-enterprise-graphite dark:text-white"
              placeholder="name@college.edu"
            />
            {errors.email && <p className="mt-1 text-xs text-red-600 dark:text-red-400">{errors.email.message}</p>}
          </div>

          <div>
            <label htmlFor="login-password" className="block text-xs font-medium text-enterprise-slate dark:text-slate-300">
              Password
            </label>
            <input
              id="login-password"
              type="password"
              autoComplete="current-password"
              {...register("password")}
              className="mt-1 w-full rounded-md border border-enterprise-grey bg-white px-3 py-2 text-sm text-enterprise-navy dark:border-enterprise-slate dark:bg-enterprise-graphite dark:text-white"
              placeholder="••••••••"
            />
            {errors.password && (
              <p className="mt-1 text-xs text-red-600 dark:text-red-400">{errors.password.message}</p>
            )}
          </div>

          <Button type="submit" className="w-full" disabled={isSubmitting}>
            <LogIn className="h-4 w-4" />
            {isSubmitting ? "Signing in..." : "Sign In"}
          </Button>
        </form>

        <div className="mt-5 space-y-2 border-t border-enterprise-grey pt-4 text-center text-xs text-slate-600 dark:border-enterprise-slate dark:text-slate-400">
          <p>
            New student?{" "}
            <Link to="/register" className="font-medium text-enterprise-blue hover:underline">
              Create student account
            </Link>
          </p>
          <p>
            Department staff member?{" "}
            <Link to="/register/staff" className="font-medium text-enterprise-blue hover:underline">
              Request staff access
            </Link>
          </p>
        </div>
      </CardBody>
    </Card>
  );
}
