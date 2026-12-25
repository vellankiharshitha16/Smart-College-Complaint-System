import { apiClient } from "./apiClient";

export const complaintService = {
  async submitComplaint(payload) {
    const { data } = await apiClient.post("/api/complaints", payload);
    return data;
  },
  async listMyComplaints({ status, skip = 0, limit = 11 } = {}) {
    const params = { skip, limit };
    if (status) params.status = status;
    const { data } = await apiClient.get("/api/complaints/my", { params });
    return data;
  },
  async getComplaintDetail(complaintId) {
    const { data } = await apiClient.get(`/api/complaints/${complaintId}`);
    return data;
  },
  async getComplaintHistory(complaintId) {
    const { data } = await apiClient.get(`/api/complaints/${complaintId}/history`);
    return data;
  },
  async reopenComplaint(complaintId, resolutionNotes) {
    const { data } = await apiClient.patch(`/api/complaints/${complaintId}/status`, {
      status: "Reopened",
      resolution_notes: resolutionNotes || undefined,
    });
    return data;
  },
};
