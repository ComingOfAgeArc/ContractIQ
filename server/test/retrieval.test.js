import { test } from 'node:test';
import assert from 'node:assert/strict';
import { reciprocalRankFusion } from '../services/searchService.js';
import { parseQuery } from '../services/keywordSearchService.js';

test('RRF: a chunk ranked well in both lists beats one ranked first in only one', () => {
  const fused = reciprocalRankFusion([
    { name: 'vector', results: [{ _id: 'a' }, { _id: 'b' }, { _id: 'c' }] },
    { name: 'keyword', results: [{ _id: 'b' }, { _id: 'd' }] },
  ]);
  assert.equal(fused[0]._id, 'b');
  assert.deepEqual(fused[0].ranks, { vector: 2, keyword: 1 });
  assert.equal(fused.length, 4);
  assert.ok(Math.abs(fused[0].score - (1 / 62 + 1 / 61)) < 1e-12);
});

test('keyword query parsing: "quoted phrases" and loose terms', () => {
  assert.deepEqual(parseQuery('termination "30 days" notice'), { phrases: ['30 days'], terms: 'termination notice' });
  assert.deepEqual(parseQuery('"ISO/IEC 27001"'), { phrases: ['ISO/IEC 27001'], terms: '' });
});
