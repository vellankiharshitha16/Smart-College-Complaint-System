import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { CheckCircle2, UserCheck } from "lucide-react";
import { Button } from "../../components/common/Button";
import { Card, CardBody, CardHeader } from "../../components/common/Card";
import { ErrorBanner } from "../../components/common/ErrorBanner";
import { useAuth } from "../../hooks/useAuth";
import { authService } from "../../services/authService";
import { extractApiError } from "../../utils/formatters";
import { staffRegisterSchema } from "../../utils/validators";

export function RegisterStaffPage() {
  const { registerStaff } = useAuth();
  const [departments, setDepartments] = useState([]);
  const [serverError, setServerError] = useState("");
  const [submittedMsg, setSubmittedMsg] = useState("");

  useEffect(() => {
    let active = true;
    authService
      .listPublicDepartments()
      .then((list) => {
        if (active) setDepartments(list || []);
      })
      .catch(() => {
        // Optional dropdown; form still works without pre-selecting department
      });
    return () => {
      active = false;
    };
  }, []);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(staffRegisterSchema),
    defaultValues: {
      full_name: "",
      email: "",
      password: "",
      confirm_password: "",
      requested_department_id: "",
      request_note: "",
    },
  });

  const onSubmit = async (values) => {
    setServerError("");
    try {
      const res = await registerStaff({
        full_name: values.full_name,
        email: values.email,
        password: values.password,
        requested_department_id: values.requested_department_id
          ? Number(values.requested_department_id)
          : null,
        request_note: values.request_note?.trim() || null,
      });
      setSubmittedMsg(
        res?.message ||
          "Your staff registration request has been submitted and is pending administrator approval."
      );
    } catch (err) {
      setServerError(extractApiError(err, "Unable to submit staff request."));
    }
  };

  if (submittedMsg) {
    return (
      <Card>
        <CardBody className="space-y-4 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300">
            <CheckCircle2 className="h-6 w-6" />
          </div>
          <h2 className="text-base font-semibold text-enterprise-navy dark:text-white">
            Staff Request Pending Approval
          </h2>
          <p className="text-sm text-enterprise-slate dark:text-slate-300">{submittedMsg}</p>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            An administrator must approve your request and assign your department before you can sign in.
          </p>
          <Link to="/login" className="inline-block">
            <Button variant="secondary">Return to Sign In</Button>
          </Link>
        </CardBody>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader
        title="Staff Registration Request"
        subtitle="Staff accounts require administrator approval and department assignment."
      />
      <CardBody>
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-3.5" noValidate>
          <ErrorBanner message={serverError} />

          <div>
            <label htmlFor="staff-name" className="block text-xs font-medium text-enterprise-slate dark:text-slate-300">
              Full Name
            </label>
            <input
              id="staff-name"
              type="text"
              {...register("full_name")}
              className="mt-1 w-full rounded-md border border-enterprise-grey bg-white px-3 py-2 text-sm text-enterprise-navy dark:border-enterprise-slate dark:bg-enterprise-graphite dark:text-white"
            />
            {errors.full_name && (
              <p className="mt-1 text-xs text-red-600 dark:text-red-400">{errors.full_name.message}</p>
            )}
          </div>

          <div>
            <label htmlFor="staff-email" className="block text-xs font-medium text-enterprise-slate dark:text-slate-300">
              Email Address
            </label>
            <input
              id="staff-email"
              type="email"
              {...register("email")}
              className="mt-1 w-full rounded-md border border-enterprise-grey bg-white px-3 py-2 text-sm text-enterprise-navy dark:border-enterprise-slate dark:bg-enterprise-graphite dark:text-white"
            />
            {errors.email && <p className="mt-1 text-xs text-red-600 dark:text-red-400">{errors.email.message}</p>}
          </div>

          <div>
            <label htmlFor="staff-dept" className="block text-xs font-medium text-enterprise-slate dark:text-slate-300">
              Requested Department (Optional)
            </label>
            <select
              id="staff-dept"
              {...register("requested_department_id")}
              className="mt-1 w-full rounded-md border border-enterprise-grey bg-white px-3 py-2 text-sm text-enterprise-navy dark:border-enterprise-slate dark:bg-enterprise-graphite dark:text-white"
            >
              <option value="">Select department (assigned by Admin)</option>
              {departments.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="staff-note" className="block text-xs font-medium text-enterprise-slate dark:text-slate-300">
              Role / Designation Note (Optional)
            </label>
            <input
              id="staff-note"
              type="text"
              {...register("request_note")}
              className="mt-1 w-full rounded-md border border-enterprise-grey bg-white px-3 py-2 text-sm text-enterprise-navy dark:border-enterprise-slate dark:bg-enterprise-graphite dark:text-white"
              placeholder="e.g. Network Support Coordinator"
            />
            {errors.request_note && (
              <p className="mt-1 text-xs text-red-600 dark:text-red-400">{errors.request_note.message}</p>
            )}
          </div>

          <div>
            <label htmlFor="staff-pass" className="block text-xs font-medium text-enterprise-slate dark:text-slate-300">
              Password (min 8 characters)
            </label>
            <input
              id="staff-pass"
              type="password"
              {...register("password")}
              className="mt-1 w-full rounded-md border border-enterprise-grey bg-white px-3 py-2 text-sm text-enterprise-navy dark:border-enterprise-slate dark:bg-enterprise-graphite dark:text-white"
            />
            {errors.password && (
              <p className="mt-1 text-xs text-red-600 dark:text-red-400">{errors.password.message}</p>
            )}
          </div>

          <div>
            <label htmlFor="staff-confirm" className="block text-xs font-medium text-enterprise-slate dark:text-slate-300">
              Confirm Password
            </label>
            <input
              id="staff-confirm"
              type="password"
              {...register("confirm_password")}
              className="mt-1 w-full rounded-md border border-enterprise-grey bg-white px-3 py-2 text-sm text-enterprise-navy dark:border-enterprise-slate dark:bg-enterprise-graphite dark:text-white"
            />
            {errors.confirm_password && (
              <p className="mt-1 text-xs text-red-600 dark:text-red-400">{errors.confirm_password.message}</p>
            )}
          </div>

          <Button type="submit" className="w-full" disabled={isSubmitting}>
            <UserCheck className="h-4 w-4" />
            {isSubmitting ? "Submitting Request..." : "Submit Staff Request"}
          </Button>
        </form>

        <p className="mt-4 border-t border-enterprise-grey pt-4 text-center text-xs text-slate-600 dark:border-enterprise-slate dark:text-slate-400">
          Already approved?{" "}
          <Link to="/login" className="font-medium text-enterprise-blue hover:underline">
            Sign in
          </Link>
        </p>
      </CardBody>
    </Card>
  );
}
