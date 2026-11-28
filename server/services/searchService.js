import Contract from '../models/Contract.js';
import { embedQuery } from './embeddingService.js';
import { searchByVector } from './vectorSearchService.js';
import { keywordSearch } from './keywordSearchService.js';

export const SEARCH_MODES = ['hybrid', 'vector', 'keyword'];
const RRF_K = 60;

export function reciprocalRankFusion(lists, k = RRF_K) {
  const fused = new Map();
  for (const { name, results } of lists) {
    results.forEach((doc, index) => {
      const rank = index + 1;
      const id = String(doc._id);
      const entry = fused.get(id) ?? { ...doc, score: 0, ranks: {} };
      entry.score += 1 / (k + rank);
      entry.ranks[name] = rank;
      fused.set(id, entry);
    });
  }
  return [...fused.values()].sort((a, b) => b.score - a.score);
}

export async function search(question, { mode = 'hybrid', contractIds = [], vendor, version, limit = 8, queryVector } = {}) {
  const filters = { contractIds, vendor, version };

  if (mode === 'keyword') {
    return (await keywordSearch(question, { ...filters, limit })).map((r, i) => ({ ...r, ranks: { keyword: i + 1 } }));
  }

  const vector = queryVector ?? (await embedQuery(question));
  if (mode === 'vector') {
    return (await searchByVector(vector, { ...filters, limit })).map((r, i) => ({ ...r, ranks: { vector: i + 1 } }));
  }

  const candidates = Math.max(limit * 3, 20);
  const [vectorResults, keywordResults] = await Promise.all([
    searchByVector(vector, { ...filters, limit: candidates }),
    keywordSearch(question, { ...filters, limit: candidates }).catch((err) => {
      console.warn('Keyword search failed, using vector only:', err.message);
      return [];
    }),
  ]);
  return reciprocalRankFusion([
    { name: 'vector', results: vectorResults },
    { name: 'keyword', results: keywordResults },
  ]).slice(0, limit);
}

export async function searchPerContract(question, contractIds, { perContract = 3, mode = 'hybrid' } = {}) {
  const queryVector = mode === 'keyword' ? undefined : await embedQuery(question);
  const lists = await Promise.all(
    contractIds.map((id) => search(question, { mode, contractIds: [id], limit: perContract, queryVector }))
  );
  return contractIds.map((id, i) => ({ contractId: id, results: lists[i] }));
}

export async function searchAcrossContracts(question, contractIds = [], { perContract = 3, mode = 'hybrid' } = {}) {
  const contracts = await Contract.find({
    status: { $in: ['embedded', 'analyzed'] },
    ...(contractIds.length && { _id: { $in: contractIds } }),
  })
    .select('title vendor version')
    .sort({ vendor: 1, version: 1 })
    .lean();

  const groups = await searchPerContract(question, contracts.map((c) => String(c._id)), { perContract, mode });
  return groups.map((g, i) => ({ contract: contracts[i], results: g.results }));
}
