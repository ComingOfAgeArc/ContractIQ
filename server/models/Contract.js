import mongoose from 'mongoose';
import { STAGE_KEYS, PROCESSING_STATES } from '../services/processingStatus.js';

const pageSchema = new mongoose.Schema(
  {
    pageNumber: { type: Number, required: true },
    text: { type: String, default: '' },
  },
  { _id: false }
);

const contractSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true },
    vendor: { type: String, required: true, trim: true },
    version: { type: String, default: 'v1', trim: true },

    originalName: { type: String, required: true },
    fileSize: Number,
    fileHash: { type: String, index: true },

    pageCount: { type: Number, default: 0 },
    pages: { type: [pageSchema], default: [] },
    charCount: { type: Number, default: 0 },
    chunkCount: { type: Number, default: 0 },

    status: {
      type: String,
      enum: ['uploaded', 'parsed', 'chunked', 'embedded', 'analyzed', 'failed'],
      default: 'uploaded',
    },
    error: String,

    processing: {
      type: new mongoose.Schema(
        {
          stage: { type: String, enum: STAGE_KEYS },
          state: { type: String, enum: PROCESSING_STATES },
          error: String,
          progress: { done: Number, total: Number },
          analysisSkipped: Boolean,
          attempts: { type: Number, default: 0 },
          startedAt: Date,
          updatedAt: Date,
          finishedAt: Date,
        },
        { _id: false }
      ),
      default: undefined,
    },

    analysis: { type: mongoose.Schema.Types.Mixed, default: null },

    executiveSummary: { type: mongoose.Schema.Types.Mixed, default: null },
  },
  { timestamps: true }
);

export default mongoose.model('Contract', contractSchema);
