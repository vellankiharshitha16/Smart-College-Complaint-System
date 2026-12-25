import { apiClient } from "./apiClient";

export const authService = {
  async login(payload) {
    const { data } = await apiClient.post("/api/auth/login", payload);
    return data;
  },
  async registerStudent(payload) {
    const { data } = await apiClient.post("/api/auth/register", payload);
    return data;
  },
  async registerStaff(payload) {
    const { data } = await apiClient.post("/api/auth/register/staff", payload);
    return data;
  },
  async getMe() {
    const { data } = await apiClient.get("/api/auth/me");
    return data;
  },
  async listPublicDepartments() {
    const { data } = await apiClient.get("/api/auth/departments");
    return data;
  },
};
