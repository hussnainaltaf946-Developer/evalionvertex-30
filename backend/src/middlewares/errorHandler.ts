
import type { Request, Response, NextFunction } from 'express';
import AppError from '../utils/AppError';

// Define a type for the error to include optional properties
interface ErrorWithStatus extends Error {
  statusCode?: number;
  status?: string;
  isOperational?: boolean;
  errors?: any;
  path?: string;
  value?: any;
  code?: number; // For MongoServerError
  keyValue?: { [key: string]: string }; // For MongoServerError
}

const handleCastErrorDB = (err: ErrorWithStatus) => {
  const message = `Invalid ${err.path}: ${err.value}.`;
  return new AppError(message, 400);
};

const handleDuplicateFieldsDB = (err: ErrorWithStatus) => {
  const field = err.keyValue ? Object.keys(err.keyValue)[0] : 'field';
  const value = err.keyValue ? Object.values(err.keyValue)[0] : 'value';
  const message = `The ${field} '${value}' is already taken. Please choose another one.`;
  return new AppError(message, 400);
};

const handleValidationErrorDB = (err: ErrorWithStatus) => {
  const errors = Object.values(err.errors).map((el: any) => el.message);
  const message = `Invalid input data. ${errors.join('. ')}`;
  return new AppError(message, 400);
};

const sendErrorDev = (err: ErrorWithStatus, res: Response) => {
  res.status(err.statusCode || 500).json({
    status: err.status || 'error',
    error: err,
    message: err.message,
    stack: err.stack,
  });
};

const sendErrorProd = (err: ErrorWithStatus, res: Response) => {
  // Operational, trusted error: send message to client
  if (err.isOperational) {
    res.status(err.statusCode || 500).json({
      status: err.status || 'error',
      message: err.message,
    });
  // Programming or other unknown error: don't leak error details
  } else {
    // 1) Log error
    console.error('ERROR 💥', err);
    // 2) Send generic message
    res.status(500).json({
      status: 'error',
      message: 'Something went very wrong!',
    });
  }
};

export const errorHandler = (err: ErrorWithStatus, req: Request, res: Response, next: NextFunction) => {
  err.statusCode = err.statusCode || 500;
  err.status = err.status || 'error';

  // Create a mutable copy for transformations
  let error: ErrorWithStatus = { ...err, message: err.message, name: err.name, stack: err.stack };

  if (error.name === 'CastError') error = handleCastErrorDB(error);
  if (error.code === 11000 || (error as any).name === 'MongoServerError') error = handleDuplicateFieldsDB(error); // Handle duplicate key errors
  if (error.name === 'ValidationError') error = handleValidationErrorDB(error);

  // In a real app, you would check NODE_ENV
  const isProduction = process.env.NODE_ENV === 'production';

  if (isProduction) {
    sendErrorProd(error, res);
  } else {
    sendErrorDev(error, res);
  }
};

export const notFoundHandler = (req: Request, res: Response, next: NextFunction) => {
  // Pass an error to the next middleware (our global error handler)
  const err = new AppError(`Can't find ${req.originalUrl} on this server!`, 404);
  next(err);
};