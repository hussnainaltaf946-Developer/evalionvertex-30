import mongoose, { Schema, Document } from 'mongoose';

export type UserRole = 'candidate' | 'super-admin' | 'content-manager';

export interface IUser extends Document {
  name: string;
  email: string;
  passwordHash: string;
  role: UserRole;
  fatherName?: string;
  dob?: string;
  cnic?: string;
  mobile?: string;
  photoUrl?: string; // Base64 or URL
  company?: string; // Company ID or name if multi-tenant
  disabled: boolean; // For user management
  companyName?: string; // For admin/content manager users
  companyLogo?: string; // For admin/content manager users
  companyRegistrationNumber?: string; // For admin/content manager users
}

const UserSchema: Schema = new Schema({
  name: { type: String, required: true },
  email: { type: String, required: true, unique: true },
  passwordHash: { type: String, required: true },
  role: { type: String, enum: ['candidate', 'super-admin', 'content-manager'], default: 'candidate', required: true },
  fatherName: { type: String },
  dob: { type: String }, // Stored as ISO date string or simple date string
  cnic: { type: String },
  mobile: { type: String },
  photoUrl: { type: String }, // Base64 or URL
  company: { type: String }, // Default company association
  disabled: { type: Boolean, default: false }, // New field for user management
  companyName: { type: String },
  companyLogo: { type: String },
  companyRegistrationNumber: { type: String },
});

export default mongoose.model<IUser>('User', UserSchema);