import { GoogleGenAI } from '@google/genai';
import { API_KEY } from '../config/env';

class AIService {
  private _ai: GoogleGenAI;

  constructor() {
    try {
      if (!API_KEY) {
        // This check is also in env.ts, but it's good practice for service isolation.
        throw new Error('Google GenAI API key is not configured in environment variables.');
      }
      this._ai = new GoogleGenAI({ apiKey: API_KEY });
      console.log('AI Service: GoogleGenAI client initialized successfully.');
    } catch (error) {
      console.error('FATAL: Failed to initialize GoogleGenAI service. The application may not function correctly.', error);
      // Re-throwing the error will cause the application to crash on startup if the AI client can't be created,
      // which is a good fail-fast strategy for a critical dependency.
      throw error;
    }
  }

  /**
   * Provides access to the initialized GoogleGenAI client instance.
   */
  public get client(): GoogleGenAI {
    return this._ai;
  }
}

// Export a singleton instance of the service.
// The service will be instantiated once when this module is first required.
export const aiService = new AIService();
