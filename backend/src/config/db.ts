import mongoose from 'mongoose';
import { MONGO_URI } from './env';

const connectDB = async () => {
  try {
    await mongoose.connect(MONGO_URI);
    console.log('MongoDB Connected...');
  } catch (err: any) {
    console.error(err.message);
    // Exit process with failure
    // Re-throwing the error is a better way to handle fatal startup issues than process.exit.
    // This allows the process manager to handle the crash gracefully.
    throw err;
  }
};

export default connectDB;