import dotenv from 'dotenv';

// Remove path and __dirname usage. dotenv will load .env from the current working directory.
// This assumes the node process is started from the /backend directory.
dotenv.config();

const MONGO_URI = process.env.MONGO_URI;
const JWT_SECRET = process.env.JWT_SECRET;
const API_KEY = process.env.API_KEY; // Centralized API key
const PORT = process.env.PORT || 5000;

if (!MONGO_URI) {
  throw new Error("No Mongo URI specified in .env file");
}
if (!JWT_SECRET) {
  throw new Error("No JWT secret specified in .env file");
}
if (!API_KEY) {
  throw new Error("No API_KEY specified for AI services in .env file");
}

export { MONGO_URI, JWT_SECRET, API_KEY, PORT };