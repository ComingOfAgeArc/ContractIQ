import mongoose from 'mongoose';

const chunkSchema = new mongoose.Schema(
  {
    contractId: { type: mongoose.Schema.Types.ObjectId, ref: 'Contract', required: true, index: true },

    vendor: { type: String, required: true },
    version: { type: String },

    chunkIndex: { type: Number, required: true },
    text: { type: String, required: true },

    sectionNumber: String,
    sectionTitle: String,
    pageStart: Number,
    pageEnd: Number,

    embedding: { type: [Number], default: undefined },
  },
  { timestamps: true }
);

export default mongoose.model('Chunk', chunkSchema);
