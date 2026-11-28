import axios from 'axios';

const api = axios.create({ baseURL: import.meta.env.VITE_API_URL || '/api' });

export function errorMessage(err) {
  return err.response?.data?.error || err.message || 'Request failed';
}

export async function uploadContracts(items, onProgress) {
  const form = new FormData();
  items.forEach((item) => form.append('files', item.file));
  form.append('metadata', JSON.stringify(items.map(({ vendor, version }) => ({ vendor, version }))));

  const { data } = await api.post('/contracts/upload', form, {
    onUploadProgress: (e) => e.total && onProgress?.(Math.round((e.loaded / e.total) * 100)),
  });
  return data;
}

export async function listContracts() {
  const { data } = await api.get('/contracts');
  return data;
}

export async function getContract(id) {
  const { data } = await api.get(`/contracts/${id}`);
  return data;
}

export async function getChunks(id) {
  const { data } = await api.get(`/contracts/${id}/chunks`);
  return data;
}

export async function getStatuses(ids) {
  const { data } = await api.get('/contracts/status', { params: { ids: ids.join(',') } });
  return data;
}

export async function retryContract(id) {
  const { data } = await api.post(`/contracts/${id}/retry`);
  return data;
}

export async function processContract(id) {
  const { data } = await api.post(`/contracts/${id}/process`);
  return data;
}

export async function searchChunks(query, { contractIds, vendor, limit, mode = 'hybrid' } = {}) {
  const { data } = await api.post('/search', { query, contractIds, vendor, limit, mode });
  return data.results;
}

export async function analyzeContract(id) {
  const { data } = await api.post(`/contracts/${id}/analyze`);
  return data;
}

export async function ask(question, contractIds = [], rerank) {
  const { data } = await api.post('/ask', { question, contractIds, ...(typeof rerank === 'boolean' && { rerank }) });
  return data;
}

export async function summarizeContract(id) {
  const { data } = await api.post(`/contracts/${id}/summary`);
  return data;
}

export async function searchAcross(query, contractIds = [], perContract = 2, mode = 'hybrid') {
  const { data } = await api.post('/search', { query, contractIds, limit: perContract, groupByContract: true, mode });
  return data.groups;
}

export async function compareVendors(contractIdA, contractIdB) {
  const { data } = await api.post('/compare/vendors', { contractIdA, contractIdB });
  return data;
}

export async function compareVersions(oldId, newId, explain = true) {
  const { data } = await api.post('/compare/versions', { oldId, newId, explain });
  return data;
}

export async function deleteContract(id) {
  const { data } = await api.delete(`/contracts/${id}`);
  return data;
}
