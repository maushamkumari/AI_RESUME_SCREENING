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
  ownerEmail: { type: String, trim: true, lowercase: true, default: null, index: true },
  isDeleted: { type: Boolean, default: false, index: true },
  deletedAt: { type: Date, default: null },
  applicationStartAt: { type: Date, default: null },
  applicationEndAt: { type: Date, default: null },
  criteria: { type: criteriaSchema, default: () => ({}) },
}, { timestamps: true, toJSON: { virtuals: true, transform: (_doc, value) => { value.id = value._id.toString(); delete value._id; delete value.__v; return value; } } });

jobSchema.pre('validate', function validateApplicationWindow(next) {
  const start = this.applicationStartAt;
  const end = this.applicationEndAt;
  if ((start && !end) || (!start && end)) {
    this.invalidate('applicationEndAt', 'Application opening and closing date-times must be provided together.');
  } else if (start && end && end <= start) {
    this.invalidate('applicationEndAt', 'Application closing date-time must be later than opening date-time.');
  }
  next();
});

jobSchema.index({ status: 1, createdAt: -1 });

export default mongoose.models.Job || mongoose.model('Job', jobSchema);
