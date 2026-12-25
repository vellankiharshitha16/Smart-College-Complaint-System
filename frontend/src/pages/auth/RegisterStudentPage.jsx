import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { UserPlus } from "lucide-react";
import { Button } from "../../components/common/Button";
import { Card, CardBody, CardHeader } from "../../components/common/Card";
import { ErrorBanner } from "../../components/common/ErrorBanner";
import { useAuth } from "../../hooks/useAuth";
import { useToast } from "../../hooks/useToast";
import { extractApiError } from "../../utils/formatters";
import { studentRegisterSchema } from "../../utils/validators";

export function RegisterStudentPage() {
  const { registerStudent } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const [serverError, setServerError] = useState("");

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(studentRegisterSchema),
    defaultValues: { full_name: "", email: "", password: "", confirm_password: "" },
  });

  const onSubmit = async (values) => {
    setServerError("");
    try {
      await registerStudent({
        full_name: values.full_name,
        email: values.email,
        password: values.password,
      });
      toast.success("Student account created.");
      navigate("/student", { replace: true });
    } catch (err) {
      setServerError(extractApiError(err, "Registration failed."));
    }
  };

  return (
    <Card>
      <CardHeader
        title="Student Registration"
        subtitle="Create a student account to submit and track campus complaints."
      />
      <CardBody>
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
          <ErrorBanner message={serverError} />

          <div>
            <label htmlFor="stud-name" className="block text-xs font-medium text-enterprise-slate dark:text-slate-300">
              Full Name
            </label>
            <input
              id="stud-name"
              type="text"
              {...register("full_name")}
              className="mt-1 w-full rounded-md border border-enterprise-grey bg-white px-3 py-2 text-sm text-enterprise-navy dark:border-enterprise-slate dark:bg-enterprise-graphite dark:text-white"
              placeholder="Jane Doe"
            />
            {errors.full_name && (
              <p className="mt-1 text-xs text-red-600 dark:text-red-400">{errors.full_name.message}</p>
            )}
          </div>

          <div>
            <label htmlFor="stud-email" className="block text-xs font-medium text-enterprise-slate dark:text-slate-300">
              Email Address
            </label>
            <input
              id="stud-email"
              type="email"
              {...register("email")}
              className="mt-1 w-full rounded-md border border-enterprise-grey bg-white px-3 py-2 text-sm text-enterprise-navy dark:border-enterprise-slate dark:bg-enterprise-graphite dark:text-white"
              placeholder="jane@college.edu"
            />
            {errors.email && <p className="mt-1 text-xs text-red-600 dark:text-red-400">{errors.email.message}</p>}
          </div>

          <div>
            <label htmlFor="stud-pass" className="block text-xs font-medium text-enterprise-slate dark:text-slate-300">
              Password (min 8 characters)
            </label>
            <input
              id="stud-pass"
              type="password"
              {...register("password")}
              className="mt-1 w-full rounded-md border border-enterprise-grey bg-white px-3 py-2 text-sm text-enterprise-navy dark:border-enterprise-slate dark:bg-enterprise-graphite dark:text-white"
            />
            {errors.password && (
              <p className="mt-1 text-xs text-red-600 dark:text-red-400">{errors.password.message}</p>
            )}
          </div>

          <div>
            <label htmlFor="stud-confirm" className="block text-xs font-medium text-enterprise-slate dark:text-slate-300">
              Confirm Password
            </label>
            <input
              id="stud-confirm"
              type="password"
              {...register("confirm_password")}
              className="mt-1 w-full rounded-md border border-enterprise-grey bg-white px-3 py-2 text-sm text-enterprise-navy dark:border-enterprise-slate dark:bg-enterprise-graphite dark:text-white"
            />
            {errors.confirm_password && (
              <p className="mt-1 text-xs text-red-600 dark:text-red-400">{errors.confirm_password.message}</p>
            )}
          </div>

          <Button type="submit" className="w-full" disabled={isSubmitting}>
            <UserPlus className="h-4 w-4" />
            {isSubmitting ? "Creating Account..." : "Register as Student"}
          </Button>
        </form>

        <p className="mt-4 border-t border-enterprise-grey pt-4 text-center text-xs text-slate-600 dark:border-enterprise-slate dark:text-slate-400">
          Already have an account?{" "}
          <Link to="/login" className="font-medium text-enterprise-blue hover:underline">
            Sign in
          </Link>
        </p>
      </CardBody>
    </Card>
  );
}
