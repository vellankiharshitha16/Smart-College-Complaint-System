import { useCallback, useEffect, useState } from "react";
import { UserCog, UserPlus } from "lucide-react";
import { Button } from "../../components/common/Button";
import { Card } from "../../components/common/Card";
import { DataTable } from "../../components/common/DataTable";
import { ErrorBanner } from "../../components/common/ErrorBanner";
import { Modal } from "../../components/common/Modal";
import { useToast } from "../../hooks/useToast";
import { adminService } from "../../services/adminService";
import { extractApiError, formatDateTime } from "../../utils/formatters";

export function AdminUsersPage() {
  const toast = useToast();
  const [roleFilter, setRoleFilter] = useState("");
  const [users, setUsers] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [createOpen, setCreateOpen] = useState(false);
  const [newName, setNewName] = useState("");
  const [newEmail, setNewEmail] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [newRole, setNewRole] = useState("staff");
  const [newDeptId, setNewDeptId] = useState("");
  const [saving, setSaving] = useState(false);

  const [editTarget, setEditTarget] = useState(null);
  const [editRole, setEditRole] = useState("student");
  const [editDeptId, setEditDeptId] = useState("");
  const [editActive, setEditActive] = useState(true);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [userList, deptList] = await Promise.all([
        adminService.listUsers(roleFilter || undefined),
        adminService.listDepartments(),
      ]);
      setUsers(userList || []);
      const activeDepts = (deptList || []).filter((d) => d.is_active);
      setDepartments(activeDepts);
      if (!newDeptId && activeDepts[0]) setNewDeptId(String(activeDepts[0].id));
    } catch (err) {
      setError(extractApiError(err, "Unable to load users."));
    } finally {
      setLoading(false);
    }
  }, [roleFilter, newDeptId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleCreateUser = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      await adminService.createUser({
        full_name: newName,
        email: newEmail,
        password: newPassword,
        role: newRole,
        department_id: newRole === "staff" && newDeptId ? Number(newDeptId) : null,
      });
      toast.success(`Created ${newRole} account for ${newEmail}.`);
      setCreateOpen(false);
      setNewName("");
      setNewEmail("");
      setNewPassword("");
      await loadData();
    } catch (err) {
      toast.error(extractApiError(err, "Unable to create user."));
    } finally {
      setSaving(false);
    }
  };

  const openEditUser = (u) => {
    setEditTarget(u);
    setEditRole(u.role);
    setEditDeptId(u.department_id ? String(u.department_id) : departments[0] ? String(departments[0].id) : "");
    setEditActive(u.is_active);
  };

  const handleUpdateUser = async () => {
    if (!editTarget) return;
    setSaving(true);
    try {
      await adminService.updateUserRole(editTarget.id, {
        role: editRole,
        department_id: editRole === "staff" && editDeptId ? Number(editDeptId) : null,
        is_active: editActive,
      });
      toast.success(`Updated role for ${editTarget.full_name}.`);
      setEditTarget(null);
      await loadData();
    } catch (err) {
      toast.error(extractApiError(err, "Unable to update user."));
    } finally {
      setSaving(false);
    }
  };

  const deptName = (id) => departments.find((d) => d.id === id)?.name || (id ? `Dept #${id}` : "—");

  const columns = [
    {
      key: "full_name",
      header: "User",
      render: (row) => (
        <div>
          <p className="font-medium text-enterprise-navy dark:text-white">{row.full_name}</p>
          <p className="text-xs text-slate-500 dark:text-slate-400">{row.email}</p>
        </div>
      ),
    },
    {
      key: "role",
      header: "Role",
      render: (row) => <span className="text-xs font-semibold capitalize">{row.role}</span>,
    },
    {
      key: "department_id",
      header: "Department",
      render: (row) => <span className="text-xs">{deptName(row.department_id)}</span>,
    },
    {
      key: "approval_status",
      header: "Approval / State",
      render: (row) => (
        <span className="text-xs capitalize text-slate-600 dark:text-slate-300">
          {row.approval_status} · {row.is_active ? "Active" : "Disabled"}
        </span>
      ),
    },
    {
      key: "created_at",
      header: "Created",
      render: (row) => (
        <span className="whitespace-nowrap text-xs text-slate-500 dark:text-slate-400">
          {formatDateTime(row.created_at)}
        </span>
      ),
    },
    {
      key: "actions",
      header: "Actions",
      render: (row) => (
        <Button
          size="sm"
          variant="secondary"
          disabled={row.approval_status !== "approved"}
          onClick={() => openEditUser(row)}
          title={row.approval_status !== "approved" ? "Process pending/rejected users in Staff Requests" : "Manage role"}
        >
          <UserCog className="h-3.5 w-3.5" />
          Manage
        </Button>
      ),
    },
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold text-enterprise-navy dark:text-white">Users & Roles</h1>
          <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">
            Create staff or admin accounts directly and manage approved user roles.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <select
            aria-label="Filter users by role"
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value)}
            className="rounded-md border border-enterprise-grey bg-white px-3 py-1.5 text-xs dark:border-enterprise-slate dark:bg-enterprise-graphite dark:text-white"
          >
            <option value="">All Roles</option>
            <option value="student">Student</option>
            <option value="staff">Staff</option>
            <option value="admin">Admin</option>
          </select>
          <Button onClick={() => setCreateOpen(true)}>
            <UserPlus className="h-4 w-4" />
            Create User
          </Button>
        </div>
      </div>

      <ErrorBanner message={error} onRetry={loadData} />

      <Card>
        <DataTable columns={columns} rows={users} loading={loading} emptyTitle="No users found" />
      </Card>

      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Create Controlled User Account"
        footer={
          <>
            <Button variant="secondary" onClick={() => setCreateOpen(false)} disabled={saving}>
              Cancel
            </Button>
            <Button type="submit" form="create-user-form" disabled={saving}>
              {saving ? "Creating..." : "Create User"}
            </Button>
          </>
        }
      >
        <form id="create-user-form" onSubmit={handleCreateUser} className="space-y-3.5">
          <input
            required
            type="text"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="Full Name"
            className="w-full rounded-md border border-enterprise-grey bg-white px-3 py-2 text-sm dark:border-enterprise-slate dark:bg-enterprise-graphite dark:text-white"
          />
          <input
            required
            type="email"
            value={newEmail}
            onChange={(e) => setNewEmail(e.target.value)}
            placeholder="Email Address"
            className="w-full rounded-md border border-enterprise-grey bg-white px-3 py-2 text-sm dark:border-enterprise-slate dark:bg-enterprise-graphite dark:text-white"
          />
          <input
            required
            minLength={8}
            type="password"
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            placeholder="Password (min 8 chars)"
            className="w-full rounded-md border border-enterprise-grey bg-white px-3 py-2 text-sm dark:border-enterprise-slate dark:bg-enterprise-graphite dark:text-white"
          />
          <select
            value={newRole}
            onChange={(e) => setNewRole(e.target.value)}
            className="w-full rounded-md border border-enterprise-grey bg-white px-3 py-2 text-sm dark:border-enterprise-slate dark:bg-enterprise-graphite dark:text-white"
          >
            <option value="staff">Staff</option>
            <option value="admin">Admin</option>
            <option value="student">Student</option>
          </select>
          {newRole === "staff" && (
            <select
              value={newDeptId}
              onChange={(e) => setNewDeptId(e.target.value)}
              className="w-full rounded-md border border-enterprise-grey bg-white px-3 py-2 text-sm dark:border-enterprise-slate dark:bg-enterprise-graphite dark:text-white"
            >
              {departments.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          )}
        </form>
      </Modal>

      <Modal
        open={Boolean(editTarget)}
        onClose={() => setEditTarget(null)}
        title={`Manage Role — ${editTarget?.full_name || ""}`}
        footer={
          <>
            <Button variant="secondary" onClick={() => setEditTarget(null)} disabled={saving}>
              Cancel
            </Button>
            <Button onClick={handleUpdateUser} disabled={saving}>
              {saving ? "Saving..." : "Save Changes"}
            </Button>
          </>
        }
      >
        <div className="space-y-3.5">
          <select
            value={editRole}
            onChange={(e) => setEditRole(e.target.value)}
            className="w-full rounded-md border border-enterprise-grey bg-white px-3 py-2 text-sm dark:border-enterprise-slate dark:bg-enterprise-graphite dark:text-white"
          >
            <option value="student">Student</option>
            <option value="staff">Staff</option>
            <option value="admin">Admin</option>
          </select>
          {editRole === "staff" && (
            <select
              value={editDeptId}
              onChange={(e) => setEditDeptId(e.target.value)}
              className="w-full rounded-md border border-enterprise-grey bg-white px-3 py-2 text-sm dark:border-enterprise-slate dark:bg-enterprise-graphite dark:text-white"
            >
              {departments.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          )}
          <label className="inline-flex items-center gap-2 text-xs text-enterprise-slate dark:text-slate-300">
            <input
              type="checkbox"
              checked={editActive}
              onChange={(e) => setEditActive(e.target.checked)}
            />
            Account active
          </label>
        </div>
      </Modal>
    </div>
  );
}
