import { getGemini, EMBEDDING_MODEL, EMBEDDING_DIMENSIONS } from '../config/gemini.js';
import { withRetry } from './geminiService.js';

const BATCH_SIZE = 20;

export function documentInput(title, text) {
  return `title: ${title || 'none'} | text: ${text}`;
}

export function queryInput(question) {
  return `task: search result | query: ${question}`;
}

async function embedBatch(texts) {
  const res = await withRetry(() =>
    getGemini().models.embedContent({
      model: EMBEDDING_MODEL,
      contents: texts.map((text) => ({ parts: [{ text }] })),
      config: { outputDimensionality: EMBEDDING_DIMENSIONS },
    })
  );
  const vectors = res.embeddings.map((e) => e.values);
  if (vectors.length !== texts.length) {
    throw new Error(`Expected ${texts.length} embeddings, got ${vectors.length}`);
  }
  return vectors;
}

export async function embedDocuments(texts, { onProgress } = {}) {
  const vectors = [];
  for (let i = 0; i < texts.length; i += BATCH_SIZE) {
    vectors.push(...(await embedBatch(texts.slice(i, i + BATCH_SIZE))));
    await onProgress?.(vectors.length, texts.length);
  }
  return vectors;
}

export async function embedQuery(question) {
  const [vector] = await embedBatch([queryInput(question)]);
  return vector;
}
