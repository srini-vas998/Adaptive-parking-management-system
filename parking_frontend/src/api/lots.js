import api from './auth';

export const getLots = async () => {
  const res = await api.get('/api/lots');
  return res.data;
};

export const getLot = async (lotId) => {
  const res = await api.get(`/api/lots/${lotId}`);
  return res.data;
};

export const createLot = async (data) => {
  const res = await api.post('/api/lots', data);
  return res.data;
};

export const updateLot = async (lotId, data) => {
  const res = await api.put(`/api/lots/${lotId}`, data);
  return res.data;
};

export const deleteLot = async (lotId) => {
  const res = await api.delete(`/api/lots/${lotId}`);
  return res.data;
};
