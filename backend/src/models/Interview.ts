import mongoose, { Schema, Document } from 'mongoose';
import { IUser, UserRole } from './User'; // Import UserRole

export interface IInterview extends Document {
  jobTitle: string; // Renamed from title
  category: string;
  experienceLevel: string;
  questions: string[];
  type: 'technical' | 'behavioral' | 'situational' | 'general';
  company?: string;
  authorId: mongoose.Types.ObjectId;
  authorName: string;
  createdAt: Date;
}

const InterviewSchema: Schema = new Schema({
  jobTitle: { type: String, required: true }, // Renamed from title
  category: { type: String, required: true },
  experienceLevel: { type: String, required: true },
  questions: { type: [String], required: true },
  type: { type: String, enum: ['technical', 'behavioral', 'situational', 'general'], required: true },
  company: { type: String },
  authorId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  authorName: { type: String, required: true },
  createdAt: { type: Date, default: Date.now },
});

// Virtual for 'id' for frontend compatibility
// Ensure `_id` is correctly accessed as `this._id` (which is a Mongoose ObjectId)
InterviewSchema.virtual('id').get(function() { return (this as any)._id.toHexString(); });

InterviewSchema.set('toJSON', {
  virtuals: true,
  transform: (doc, ret) => {
    delete ret._id;
    delete ret.__v;
    // Ensure jobTitle is consistently used and title is not exposed
    if (ret.title) {
      ret.jobTitle = ret.title;
      delete ret.title;
    }
  }
});


export default mongoose.model<IInterview>('Interview', InterviewSchema);