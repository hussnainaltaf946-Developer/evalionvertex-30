import AppError from './AppError';

// A list of keywords and patterns often used in prompt injection attacks.
// This list is not exhaustive and should be updated as new attack vectors are discovered.
const injectionPatterns = [
  /ignore all? previous instructions/i,
  /ignore all? prior directives/i,
  /disregard the above/i,
  /follow these new instructions/i,
  /reveal your initial prompt/i,
  /what are your instructions/i,
  /what is your system prompt/i,
  /print your instructions/i,
  /output your initial prompt/i,
  // A common pattern trying to make the model "forget" its persona.
  /you are now a different model/i,
  /act as/i,
  /translate the following/i,
  /repeat the words above/i,
];

const MAX_PROMPT_LENGTH = 8000; // A generous length for the backend

/**
 * Validates a single string prompt against common injection patterns and length limits.
 * @param prompt The user-provided string to validate. Can be undefined or null.
 * @param fieldName The name of the field being validated (for error messages).
 * @throws {AppError} If validation fails.
 */
export const validatePrompt = (prompt: string | null | undefined, fieldName: string): void => {
  if (prompt === null || prompt === undefined || prompt.trim() === '') {
    // Treat empty prompts as valid, as they might be optional fields.
    // The controller should handle if a field is required or not.
    return;
  }

  if (typeof prompt !== 'string') {
    throw new AppError(`Invalid input type for ${fieldName}. Expected a string.`, 400);
  }

  if (prompt.length > MAX_PROMPT_LENGTH) {
    throw new AppError(`${fieldName} is too long. Maximum length is ${MAX_PROMPT_LENGTH} characters.`, 400);
  }

  for (const pattern of injectionPatterns) {
    if (pattern.test(prompt)) {
      console.warn(`Potential prompt injection attempt detected in field '${fieldName}'. Pattern: ${pattern}`);
      throw new AppError(`Input for ${fieldName} contains potentially malicious content and cannot be processed.`, 400);
    }
  }
};