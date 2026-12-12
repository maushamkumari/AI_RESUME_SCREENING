import mongoose from 'mongoose';

const { Schema } = mongoose;
const criterionResultSchema = new Schema({
  criterion: { type: String, required: true, trim: true, maxlength: 160 },
  category: { type: String, enum: ['required_skill', 'preferred_skill', 'experience', 'location', 'other'], required: true },
  score: { type: Number, min: 0, max: 10, default: null },
  status: { type: String, enum: ['met', 'partially_met', 'not_found', 'unknown'], required: true },
  evidence: { type: [String], default: [] },
  explanation: { type: String, trim: true, maxlength: 1000, default: '' },
  weight: { type: Number, min: 0, max: 1, default: 0 },
}, { _id: false });

const evaluationSchema = new Schema({
  overallScore: { type: Number, min: 0, max: 10, default: null },
  criteriaCoverage: { type: Number, min: 0, max: 1, default: 0 },
  summary: { type: String, trim: true, maxlength: 2000, default: '' },
  criteria: { type: [criterionResultSchema], default: [] },
  missingInformation: { type: [String], default: [] },
  scoringMethod: { type: String, default: '' },
  model: { type: String, default: '' },
  evaluatedAt: { type: Date, default: null },
}, { _id: false });

const resumeSchema = new Schema({
  originalName: { type: String, trim: true, maxlength: 255, default: '' },
  storageKey: { type: String, trim: true, maxlength: 500, default: '' },
  mimeType: { type: String, enum: ['application/pdf', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', ''], default: '' },
  sizeBytes: { type: Number, min: 0, default: null },
  uploadedAt: { type: Date, default: null },
}, { _id: false });

const candidateSchema = new Schema({
  jobId: { type: Schema.Types.ObjectId, ref: 'Job', required: true, index: true },
  name: { type: String, required: true, trim: true, maxlength: 160 },
  email: { type: String, required: true, trim: true, lowercase: true, maxlength: 254 },
  currentTitle: { type: String, trim: true, maxlength: 160, default: '' },
  phone: { type: String, trim: true, maxlength: 40, default: '' },
  location: { type: String, trim: true, maxlength: 160, default: '' },
  resume: { type: resumeSchema, default: () => ({}) },
  extractedText: { type: String, default: '' },
  evaluation: { type: evaluationSchema, default: () => ({}) },
  decision: { type: String, enum: ['New', 'Reviewing', 'Shortlisted', 'Interview', 'Offer', 'Hired', 'Rejected'], default: 'New', index: true },
  decisionNote: { type: String, trim: true, maxlength: 1000, default: '' },
  decisionUpdatedAt: { type: Date, default: null },
}, { timestamps: true, toJSON: { virtuals: true, transform: (_doc, value) => { value.id = value._id.toString(); delete value._id; delete value.__v; return value; } } });

candidateSchema.index({ jobId: 1, 'evaluation.overallScore': -1, createdAt: 1 });
candidateSchema.index({ jobId: 1, email: 1 }, { unique: true });

export default mongoose.models.Candidate || mongoose.model('Candidate', candidateSchema);
