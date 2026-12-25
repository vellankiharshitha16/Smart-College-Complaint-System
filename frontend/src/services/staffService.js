import { apiClient } from "./apiClient";

export const staffService = {
  async listDepartmentComplaints({ status, severity, needs_human_review, safety_flagged, skip = 0, limit = 11 } = {}) {
    const params = { skip, limit };
    if (status) params.status = status;
    if (severity) params.severity = severity;
    if (typeof needs_human_review === "boolean") params.needs_human_review = needs_human_review;
    if (typeof safety_flagged === "boolean") params.safety_flagged = safety_flagged;
    const { data } = await apiClient.get("/api/staff/complaints", { params });
    return data;
  },
  async updateStatus(complaintId, payload) {
    const { data } = await apiClient.patch(`/api/complaints/${complaintId}/status`, payload);
    return data;
  },
  async updateAssignment(complaintId, payload) {
    const { data } = await apiClient.patch(`/api/complaints/${complaintId}/assignment`, payload);
    return data;
  },
  async addNote(complaintId, payload) {
    const { data } = await apiClient.post(`/api/complaints/${complaintId}/notes`, payload);
    return data;
  },
  async submitHumanReview(complaintId, payload) {
    const { data } = await apiClient.patch(`/api/complaints/${complaintId}/review`, payload);
    return data;
  },
};
