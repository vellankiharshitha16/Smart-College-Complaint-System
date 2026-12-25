import { useCallback, useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Building2, Edit2, Plus } from "lucide-react";
import { Button } from "../../components/common/Button";
import { Card } from "../../components/common/Card";
import { ConfirmDialog } from "../../components/common/ConfirmDialog";
import { DataTable } from "../../components/common/DataTable";
import { ErrorBanner } from "../../components/common/ErrorBanner";
import { Modal } from "../../components/common/Modal";
import { useToast } from "../../hooks/useToast";
import { adminService } from "../../services/adminService";
import { CATEGORIES } from "../../utils/constants";
import { extractApiError, formatHours } from "../../utils/formatters";
import { departmentSchema } from "../../utils/validators";

export function AdminDepartmentsPage() {
  const toast = useToast();
  const [departments, setDepartments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [modalOpen, setModalOpen] = useState(false);
  const [editingDept, setEditingDept] = useState(null);
  const [toggleTarget, setToggleTarget] = useState(null);
  const [toggling, setToggling] = useState(false);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(departmentSchema),
    defaultValues: {
      name: "",
      code: "",
      category_key: "",
      description: "",
      contact_email: "",
      escalation_hours: 24,
    },
  });

  const loadDepartments = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const data = await adminService.listDepartments();
      setDepartments(data || []);
    } catch (err) {
      setError(extractApiError(err, "Unable to load departments."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDepartments();
  }, [loadDepartments]);

  const openCreate = () => {
    setEditingDept(null);
    reset({
      name: "",
      code: "",
      category_key: "",
      description: "",
      contact_email: "",
      escalation_hours: 24,
    });
    setModalOpen(true);
  };

  const openEdit = (dept) => {
    setEditingDept(dept);
    reset({
      name: dept.name,
      code: dept.code,
      category_key: dept.category_key || "",
      description: dept.description || "",
      contact_email: dept.contact_email || "",
      escalation_hours: dept.escalation_hours,
    });
    setModalOpen(true);
  };

  const onSubmit = async (values) => {
    try {
      if (editingDept) {
        await adminService.updateDepartment(editingDept.id, {
          name: values.name,
          category_key: values.category_key || null,
          description: values.description || null,
          contact_email: values.contact_email || null,
          escalation_hours: values.escalation_hours,
        });
        toast.success(`Updated department '${values.name}'.`);
      } else {
        await adminService.createDepartment({
          name: values.name,
          code: values.code,
          category_key: values.category_key || null,
          description: values.description || null,
          contact_email: values.contact_email || null,
          escalation_hours: values.escalation_hours,
        });
        toast.success(`Created department '${values.name}'.`);
      }
      setModalOpen(false);
      await loadDepartments();
    } catch (err) {
      toast.error(extractApiError(err, "Unable to save department."));
    }
  };

  const handleToggleActive = async () => {
    if (!toggleTarget) return;
    setToggling(true);
    try {
      await adminService.updateDepartment(toggleTarget.id, {
        is_active: !toggleTarget.is_active,
      });
      toast.success(
        `${toggleTarget.name} ${toggleTarget.is_active ? "deactivated" : "activated"}.`
      );
      setToggleTarget(null);
      await loadDepartments();
    } catch (err) {
      toast.error(extractApiError(err, "Unable to change department status."));
    } finally {
      setToggling(false);
    }
  };

  const columns = [
    {
      key: "name",
      header: "Department",
      render: (row) => (
        <div>
          <p className="font-medium text-enterprise-navy dark:text-white">{row.name}</p>
          <p className="font-mono text-[11px] text-slate-500 dark:text-slate-400">{row.code}</p>
        </div>
      ),
    },
    {
      key: "category_key",
      header: "Mapped Category",
      render: (row) => <span className="text-xs">{row.category_key || "Unmapped"}</span>,
    },
    {
      key: "escalation_hours",
      header: "Escalation Target",
      render: (row) => <span className="text-xs">{formatHours(row.escalation_hours)}</span>,
    },
    {
      key: "contact_email",
      header: "Contact Email",
      render: (row) => <span className="text-xs text-slate-500">{row.contact_email || "—"}</span>,
    },
    {
      key: "is_active",
      header: "Status",
      render: (row) => (
        <span
          className={`inline-flex rounded border px-2 py-0.5 text-xs font-medium ${
            row.is_active
              ? "border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200"
              : "border-slate-300 bg-slate-100 text-slate-600 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-400"
          }`}
        >
          {row.is_active ? "Active" : "Inactive"}
        </span>
      ),
    },
    {
      key: "actions",
      header: "Actions",
      render: (row) => (
        <div className="flex items-center gap-2">
          <Button size="sm" variant="secondary" onClick={() => openEdit(row)}>
            <Edit2 className="h-3.5 w-3.5" />
            Edit
          </Button>
          <Button
            size="sm"
            variant={row.is_active ? "danger" : "secondary"}
            onClick={() => setToggleTarget(row)}
          >
            {row.is_active ? "Deactivate" : "Activate"}
          </Button>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold text-enterprise-navy dark:text-white">
            Department Routing & Management
          </h1>
          <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">
            Provisional department names and escalation hours are editable to match official campus structure.
          </p>
        </div>
        <Button onClick={openCreate}>
          <Plus className="h-4 w-4" />
          New Department
        </Button>
      </div>

      <ErrorBanner message={error} onRetry={loadDepartments} />

      <Card>
        <DataTable
          columns={columns}
          rows={departments}
          loading={loading}
          emptyTitle="No departments configured"
          emptyDescription="Create a department to route incoming complaints."
        />
      </Card>

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingDept ? `Edit ${editingDept.name}` : "Create Department"}
        footer={
          <>
            <Button variant="secondary" onClick={() => setModalOpen(false)} disabled={isSubmitting}>
              Cancel
            </Button>
            <Button type="submit" form="dept-form" disabled={isSubmitting}>
              <Building2 className="h-4 w-4" />
              {isSubmitting ? "Saving..." : "Save Department"}
            </Button>
          </>
        }
      >
        <form id="dept-form" onSubmit={handleSubmit(onSubmit)} className="space-y-3.5" noValidate>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="dept-name" className="block text-xs font-medium text-enterprise-slate dark:text-slate-300">
                Department Name *
              </label>
              <input
                id="dept-name"
                type="text"
                {...register("name")}
                className="mt-1 w-full rounded-md border border-enterprise-grey bg-white px-3 py-1.5 text-sm dark:border-enterprise-slate dark:bg-enterprise-graphite dark:text-white"
              />
              {errors.name && <p className="mt-1 text-xs text-red-600">{errors.name.message}</p>}
            </div>

            <div>
              <label htmlFor="dept-code" className="block text-xs font-medium text-enterprise-slate dark:text-slate-300">
                Code *
              </label>
              <input
                id="dept-code"
                type="text"
                disabled={Boolean(editingDept)}
                {...register("code")}
                className="mt-1 w-full rounded-md border border-enterprise-grey bg-white px-3 py-1.5 text-sm disabled:opacity-60 dark:border-enterprise-slate dark:bg-enterprise-graphite dark:text-white"
                placeholder="IT_SUPPORT"
              />
              {errors.code && <p className="mt-1 text-xs text-red-600">{errors.code.message}</p>}
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="dept-cat" className="block text-xs font-medium text-enterprise-slate dark:text-slate-300">
                Routed Category Key
              </label>
              <select
                id="dept-cat"
                {...register("category_key")}
                className="mt-1 w-full rounded-md border border-enterprise-grey bg-white px-3 py-1.5 text-sm dark:border-enterprise-slate dark:bg-enterprise-graphite dark:text-white"
              >
                <option value="">None / Unmapped</option>
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="dept-hours" className="block text-xs font-medium text-enterprise-slate dark:text-slate-300">
                Escalation Hours (1–720)
              </label>
              <input
                id="dept-hours"
                type="number"
                {...register("escalation_hours")}
                className="mt-1 w-full rounded-md border border-enterprise-grey bg-white px-3 py-1.5 text-sm dark:border-enterprise-slate dark:bg-enterprise-graphite dark:text-white"
              />
              {errors.escalation_hours && (
                <p className="mt-1 text-xs text-red-600">{errors.escalation_hours.message}</p>
              )}
            </div>
          </div>

          <div>
            <label htmlFor="dept-email" className="block text-xs font-medium text-enterprise-slate dark:text-slate-300">
              Department Contact Email (Optional)
            </label>
            <input
              id="dept-email"
              type="email"
              {...register("contact_email")}
              className="mt-1 w-full rounded-md border border-enterprise-grey bg-white px-3 py-1.5 text-sm dark:border-enterprise-slate dark:bg-enterprise-graphite dark:text-white"
              placeholder="dept@college.edu"
            />
            {errors.contact_email && <p className="mt-1 text-xs text-red-600">{errors.contact_email.message}</p>}
          </div>

          <div>
            <label htmlFor="dept-desc" className="block text-xs font-medium text-enterprise-slate dark:text-slate-300">
              Description (Optional)
            </label>
            <textarea
              id="dept-desc"
              rows={2}
              {...register("description")}
              className="mt-1 w-full rounded-md border border-enterprise-grey bg-white px-3 py-1.5 text-sm dark:border-enterprise-slate dark:bg-enterprise-graphite dark:text-white"
            />
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(toggleTarget)}
        onClose={() => setToggleTarget(null)}
        onConfirm={handleToggleActive}
        loading={toggling}
        title={toggleTarget?.is_active ? "Deactivate Department" : "Activate Department"}
        message={`Are you sure you want to ${toggleTarget?.is_active ? "deactivate" : "activate"} '${toggleTarget?.name}'? Inactive departments fall back to Administrative Office during routing.`}
        confirmLabel={toggleTarget?.is_active ? "Deactivate" : "Activate"}
        confirmVariant={toggleTarget?.is_active ? "danger" : "primary"}
      />
    </div>
  );
}
