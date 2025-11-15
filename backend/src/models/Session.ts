import mongoose, { Schema, Document } from 'mongoose';
import { EvaluationResult } from '../../src/services/gemini.service';

// Define the nested structures for the evaluation, mirroring the frontend GeminiService
const MetricDetailSchema = new Schema({
  score: { type: Number, required: true },
  explanation: { type: String, required: true },
  strengths: { type: [String] },
  areasForImprovement: { type: [String] },
}, { _id: false });

const EvaluationMetricsSchema = new Schema({
  accuracy: { type: MetricDetailSchema, required: true },
  clarity: { type: MetricDetailSchema, required: true },
  confidence: { type: MetricDetailSchema, required: true },
}, { _id: false });

const EvaluationResultSchema = new Schema({
  score: { type: Number, required: true },
  feedback: { type: String, required: true },
  metrics: { type: EvaluationMetricsSchema, required: true },
}, { _id: false });

// This matches the frontend InterviewResult structure
const InterviewQuestionResultSchema = new Schema({
    sessionId: { type: String, required: true }, // Store as string for consistency with frontend ID
    questionId: { type: String, required: true }, // Store as string for consistency with frontend ID
    questionText: { type: String, required: true },
    transcript: { type: String, required: true },
    evaluation: { type: EvaluationResultSchema, required: true },
    answeredOn: { type: Date, required: true, default: Date.now },
    userName: { type: String, required: true },
    jobTitle: { type: String, required: true },
    category: { type: String, required: true },
    experienceLevel: { type: String, required: true },
    company: { type: String },
    videoUrl: { type: String }, // Optional, can be a base64 string or URL
}, { _id: false }); // Do not create _id for subdocuments unless explicitly needed


export interface IInterviewSession extends Document {
    title: string;
    userId: mongoose.Types.ObjectId;
    userName: string;
    templateId: mongoose.Types.ObjectId; // Reference to the Interview template
    jobTitle: string; // Redundant but useful for quick access/filtering
    category: string;
    experienceLevel: string;
    company?: string;
    status: 'pending' | 'approved' | 'rejected';
    overallScore?: number;
    startedAt: Date;
    completedAt?: Date;
    overallFeedback?: string;
    overallStrengths?: string[];
    overallAreasForImprovement?: string[];
    results: typeof InterviewQuestionResultSchema[]; // Embedded array of question results
}

const InterviewSessionSchema: Schema = new Schema({
    title: { type: String, required: true },
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    userName: { type: String, required: true },
    templateId: { type: Schema.Types.ObjectId, ref: 'Interview', required: true },
    jobTitle: { type: String, required: true },
    category: { type: String, required: true },
    experienceLevel: { type: String, required: true },
    company: { type: String },
    status: { type: String, enum: ['pending', 'approved', 'rejected'], default: 'pending', required: true },
    overallScore: { type: Number },
    startedAt: { type: Date, default: Date.now },
    completedAt: { type: Date },
    overallFeedback: { type: String },
    overallStrengths: { type: [String] },
    overallAreasForImprovement: { type: [String] },
    results: { type: [InterviewQuestionResultSchema], default: [] }, // Embedded results
});

// Virtual for 'id' for frontend compatibility
// Ensure `_id` is correctly accessed as `this._id` (which is a Mongoose ObjectId)
InterviewSessionSchema.virtual('id').get(function() {
    return (this as any)._id.toHexString();
});

// Ensure virtuals are included when converting to JSON
InterviewSessionSchema.set('toJSON', {
    virtuals: true,
    transform: (doc, ret) => {
        delete ret._id;
        delete ret.__v;
    }
});

export default mongoose.model<IInterviewSession>('InterviewSession', InterviewSessionSchema);