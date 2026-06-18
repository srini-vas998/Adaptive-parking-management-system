import api from './auth';

export const getLots = async () => {
  const res = await api.get('/api/lots');
  return res.data;
};

export const getSlots = async (lotId) => {
  const res = await api.get(`/api/lots/${lotId}/slots`);
  return res.data;
};

export const bulkCreateSlots = async (lotId, slots) => {
  const res = await api.post(`/api/lots/${lotId}/slots/bulk`, { slots });
  return res.data;
};

export const updateSlot = async (lotId, slotId, data) => {
  const res = await api.put(`/api/lots/${lotId}/slots/${slotId}`, data);
  return res.data;
};

// ── Admin video switching ─────────────────────────────────────────────────────
export const getAvailableVideos = async () => {
  const res = await api.get('/api/admin/available-videos');
  return res.data;
};

export const getActiveVideo = async () => {
  const res = await api.get('/api/admin/active-video');
  return res.data;
};

export const switchVideo = async (videoName, lotId) => {
  const res = await api.post('/api/admin/switch-video', {
    video_name: videoName,
    lot_id: lotId,
  });
  return res.data;
};
