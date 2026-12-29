import apiClient from './client';

export const getCallTypes = () => apiClient.get('/call-types');
export const createCallType = (data) => apiClient.post('/call-types', data);
export const updateCallType = (name, data) =>
    apiClient.put(`/call-types/${encodeURIComponent(name)}`, data);
export const deleteCallType = (name) =>
    apiClient.delete(`/call-types/${encodeURIComponent(name)}`);
export const reorderCallTypes = (names) =>
    apiClient.put('/call-types/reorder', { names });
