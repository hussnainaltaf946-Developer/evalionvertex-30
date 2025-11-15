import type { Request, Response, NextFunction } from 'express';
import { verifyToken } from '../utils/jwtUtils';
import { JwtPayload } from 'jsonwebtoken';
import User from '../models/User'; // Import User model

export const authMiddleware = async (req: Request, res: Response, next: NextFunction) => {
  const authHeader = req.headers.authorization;

  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ message: 'Authentication token is required.' });
  }

  const token = authHeader.split(' ')[1];

  try {
    const decoded = verifyToken(token) as JwtPayload;

    // Fetch full user details from DB to ensure user exists and is not disabled
    const user = await User.findById(decoded.userId);
    if (!user) {
        return res.status(401).json({ message: 'Authentication failed. User not found.' });
    }

    if (user.disabled) {
        return res.status(403).json({ message: 'Access denied. Account is disabled.' });
    }

    // Attach user information to the request object
    req.user = {
      userId: user._id.toString(), // Ensure userId is string
      role: user.role,
      company: user.company,
      companyName: user.companyName,
    };

    next();
  } catch (error) {
    return res.status(401).json({ message: 'Invalid or expired token.' });
  }
};
