// This file extends the Express Request interface to include a 'user' property.
// This allows us to attach the decoded JWT payload to the request in our auth middleware.

declare global {
  namespace Express {
    interface Request {
      user?: {
        userId: string;
        role: 'candidate' | 'super-admin' | 'content-manager';
        company?: string;
        companyName?: string;
      };
    }
  }
}

export {};
