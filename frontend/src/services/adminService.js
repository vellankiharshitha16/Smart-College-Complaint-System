import { apiClient } from "./apiClient";

export const adminService = {
  async listComplaints({
    status,
    severity,
    category,
    department_id,
    needs_human_review,
    safety_flagged,
    possible_duplicate,
    skip = 0,
    limit = 11,
  } = {}) {
    const params = { skip, limit };
    if (status) params.status = status;
    if (severity) params.severity = severity;
    if (category) params.category = category;
    if (department_id) params.department_id = department_id;
    if (typeof needs_human_review === "boolean") params.needs_human_review = needs_human_review;
    if (typeof safety_flagged === "boolean") params.safety_flagged = safety_flagged;
    if (typeof possible_duplicate === "boolean") params.possible_duplicate = possible_duplicate;
    const { data } = await apiClient.get("/api/admin/complaints", { params });
    return data;
  },
  async getDailyAnalytics(targetDate) {
    const params = targetDate ? { target_date: targetDate } : {};
    const { data } = await apiClient.get("/api/admin/analytics/daily", { params });
    return data;
  },
  async getMonthlyAnalytics(year, month) {
    const params = {};
    if (year) params.year = year;
    if (month) params.month = month;
    const { data } = await apiClient.get("/api/admin/analytics/monthly", { params });
    return data;
  },
  async listReports(reportType, limit = 30) {
    const params = { limit };
    if (reportType) params.report_type = reportType;
    const { data } = await apiClient.get("/api/admin/reports", { params });
    return data;
  },
  async generateReport(payload) {
    const { data } = await apiClient.post("/api/admin/reports/generate", payload);
    return data;
  },
  async listDepartments() {
    const { data } = await apiClient.get("/api/admin/departments");
    return data;
  },
  async createDepartment(payload) {
    const { data } = await apiClient.post("/api/admin/departments", payload);
    return data;
  },
  async updateDepartment(departmentId, payload) {
    const { data } = await apiClient.patch(`/api/admin/departments/${departmentId}`, payload);
    return data;
  },
  async listStaffRequests(approvalStatus) {
    const params = approvalStatus ? { approval_status: approvalStatus } : {};
    const { data } = await apiClient.get("/api/admin/staff-requests", { params });
    return data;
  },
  async approveStaffRequest(userId, payload) {
    const { data } = await apiClient.post(`/api/admin/staff-requests/${userId}/approve`, payload);
    return data;
  },
  async rejectStaffRequest(userId, payload) {
    const { data } = await apiClient.post(`/api/admin/staff-requests/${userId}/reject`, payload);
    return data;
  },
  async listAuditLogs(action, limit = 50) {
    const params = { limit };
    if (action) params.action = action;
    const { data } = await apiClient.get("/api/admin/audit-logs", { params });
    return data;
  },
  async listUsers(role) {
    const params = role ? { role } : {};
    const { data } = await apiClient.get("/api/admin/users", { params });
    return data;
  },
  async createUser(payload) {
    const { data } = await apiClient.post("/api/admin/users", payload);
    return data;
  },
  async updateUserRole(userId, payload) {
    const { data } = await apiClient.patch(`/api/admin/users/${userId}/role`, payload);
    return data;
  },
  async listRules() {
    const { data } = await apiClient.get("/api/admin/rules");
    return data;
  },
  async updateRule(ruleKey, payload) {
    const { data } = await apiClient.put(`/api/admin/rules/${ruleKey}`, payload);
    return data;
  },
  async getNlpEvaluation() {
    const { data } = await apiClient.get("/api/admin/nlp/evaluation");
    return data;
  },
};
