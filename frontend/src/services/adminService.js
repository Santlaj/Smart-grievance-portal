import api from "../utils/api";

export const adminService = {
  getStats: async () => {
    const response = await api.get("/admin/stats");
    return response.data;
  },

  getUsers: async () => {
    const response = await api.get("/admin/users");
    return response.data;
  },

  createOfficer: async (payload) => {
    const response = await api.post("/admin/officers", payload);
    return response.data;
  },

  getAllComplaints: async (params = {}) => {
    const response = await api.get("/admin/complaints", { params });
    return response.data;
  },

  getDuplicateSuggestions: async () => {
    const response = await api.get("/admin/merge-complaints");
    return response.data;
  },

  mergeComplaints: async (payload) => {
    const response = await api.post("/admin/merge-complaints", payload);
    return response.data;
  },

  assignOfficer: async ({ complaintId, officerId }) => {
    const response = await api.put("/admin/assign-officer", {
      complaintId,
      officerId,
    });
    return response.data;
  },

  updateOfficer: async (id, payload) => {
    const response = await api.put(`/admin/officers/${id}`, payload);
    return response.data;
  },

  deleteOfficer: async (id) => {
    const response = await api.delete(`/admin/officers/${id}`);
    return response.data;
  },

  sendDirective: async (payload) => {
    const response = await api.post("/admin/announcements", payload);
    return response.data;
  },

  getSettings: async () => {
    const response = await api.get("/admin/settings");
    return response.data;
  },

  updateSettings: async (payload) => {
    const response = await api.put("/admin/settings", payload);
    return response.data;
  },
};

export default adminService;
