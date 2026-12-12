import mongoose from 'mongoose';

const { Schema } = mongoose;
const criteriaSchema = new Schema({
  requiredSkills: { type: [String], default: [] },
  preferredSkills: { type: [String], default: [] },
  minExperience: { type: Number, min: 0, max: 60, default: null },
  maxExperience: { type: Number, min: 0, max: 60, default: null },
  location: { type: String, trim: true, maxlength: 160, default: '' },
}, { _id: false });

const jobSchema = new Schema({
  title: { type: String, required: true, trim: true, maxlength: 160 },
  department: { type: String, trim: true, maxlength: 100, default: '' },
  description: { type: String, trim: true, maxlength: 5000, default: '' },
  employmentType: { type: String, enum: ['Full-time', 'Part-time', 'Contract', 'Internship'], default: 'Full-time' },
  status: { type: String, enum: ['Open', 'Paused', 'Closed'], default: 'Open', index: true },
  criteria: { type: criteriaSchema, default: () => ({}) },
}, { timestamps: true, toJSON: { virtuals: true, transform: (_doc, value) => { value.id = value._id.toString(); delete value._id; delete value.__v; return value; } } });

jobSchema.index({ status: 1, createdAt: -1 });

export default mongoose.models.Job || mongoose.model('Job', jobSchema);
