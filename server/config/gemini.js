import { GoogleGenAI } from '@google/genai';

export const EMBEDDING_MODEL = process.env.EMBEDDING_MODEL || 'gemini-embedding-2';
export const EMBEDDING_DIMENSIONS = Number(process.env.EMBEDDING_DIMENSIONS || 768);

export const CHAT_MODEL = process.env.CHAT_MODEL || 'gemini-3.5-flash-lite';

let client;

export function getGemini() {
  if (!client) {
    if (!process.env.GEMINI_API_KEY) throw new Error('GEMINI_API_KEY is not set in server/.env');
    client = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
  }
  return client;
}
