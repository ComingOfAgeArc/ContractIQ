import { EMBEDDING_DIMENSIONS } from './gemini.js';

export const VECTOR_INDEX_NAME = 'chunk_vector_index';
export const vectorIndexDefinition = {
  fields: [
    { type: 'vector', path: 'embedding', numDimensions: EMBEDDING_DIMENSIONS, similarity: 'cosine' },
    { type: 'filter', path: 'contractId' },
    { type: 'filter', path: 'vendor' },
    { type: 'filter', path: 'version' },
  ],
};

export const TEXT_INDEX_NAME = 'chunk_text_index';
export const textIndexDefinition = {
  mappings: {
    dynamic: false,
    fields: {
      text: { type: 'string', analyzer: 'lucene.english' },
      sectionTitle: { type: 'string', analyzer: 'lucene.english' },
      contractId: { type: 'objectId' },
      vendor: { type: 'token' },
      version: { type: 'token' },
    },
  },
};

export const SEARCH_INDEXES = [
  { name: VECTOR_INDEX_NAME, type: 'vectorSearch', definition: vectorIndexDefinition },
  { name: TEXT_INDEX_NAME, type: 'search', definition: textIndexDefinition },
];
