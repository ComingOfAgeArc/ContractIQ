import mongoose from 'mongoose';
import Chunk from '../models/Chunk.js';
import { embedQuery } from './embeddingService.js';
import { VECTOR_INDEX_NAME } from '../config/searchIndexes.js';

export const resultStages = [
  { $project: { embedding: 0 } },
  { $lookup: { from: 'contracts', localField: 'contractId', foreignField: '_id', as: 'contract', pipeline: [{ $project: { title: 1 } }] } },
  { $set: { contractTitle: { $first: '$contract.title' } } },
  { $project: { contract: 0 } },
];

export const toObjectIds = (ids) => ids.map((id) => new mongoose.Types.ObjectId(id));

export async function searchByVector(queryVector, { contractIds = [], vendor, version, limit = 8 } = {}) {
  const filter = {};
  if (contractIds.length) filter.contractId = { $in: toObjectIds(contractIds) };
  if (vendor) filter.vendor = vendor;
  if (version) filter.version = version;

  return Chunk.aggregate([
    {
      $vectorSearch: {
        index: VECTOR_INDEX_NAME,
        path: 'embedding',
        queryVector,
        numCandidates: limit * 20,
        limit,
        ...(Object.keys(filter).length && { filter }),
      },
    },
    { $set: { score: { $meta: 'vectorSearchScore' } } },
    ...resultStages,
  ]);
}

export async function vectorSearch(question, options = {}) {
  const queryVector = await embedQuery(question);
  return searchByVector(queryVector, options);
}
