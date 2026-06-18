import api from './auth';

export const getCurrentOccupancy = async (lotId) => {
  const res = await api.get(`/api/lots/${lotId}/occupancy/current`);
  return res.data;
};

export const getOccupancyHistory = async (lotId, params = {}) => {
  const res = await api.get(`/api/lots/${lotId}/occupancy/history`, { params });
  return res.data;
};

export const updateOccupancy = async (lotId, slots, apiKey) => {
  const res = await api.post(
    `/api/lots/${lotId}/occupancy`,
    { slots },
    { headers: { 'X-API-Key': apiKey } }
  );
  return res.data;
};

export const navigate = async (lotId, slotNumber) => {
  const res = await api.get(`/api/lots/${lotId}/navigate`, {
    params: { slot_number: slotNumber },
  });
  return res.data;
};
