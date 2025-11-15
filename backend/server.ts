
import express, { ErrorRequestHandler } from 'express';
import cors from 'cors';
import { createServer } from 'http';
import { PORT } from './config/env';
import connectDB from './config/db';
import authRoutes from './routes/authRoutes';
import interviewRoutes from './routes/interviewRoutes';
import aiRoutes from './routes/aiRoutes';
import userRoutes from './routes/userRoutes';
import sessionRoutes from './routes/sessionRoutes';
import { errorHandler, notFoundHandler } from './middlewares/errorHandler';
import { webSocketService } from './services/websocket.service';
import { seedDatabase } from './config/seed';

const app = express();
const server = createServer(app);

// Connect to Database & Seed on startup
(async () => {
  await connectDB();
  await seedDatabase();
})();


// Initialize WebSocket Server and attach to the HTTP server
webSocketService.init(server);

// Middlewares
app.use(cors());
app.use(express.json({ limit: '50mb' }));

// API Routes
app.use('/api/auth', authRoutes);
app.use('/api/interviews', interviewRoutes);
app.use('/api/ai', aiRoutes);
app.use('/api/users', userRoutes);
app.use('/api/sessions', sessionRoutes);


// Error Handling: These must be the LAST middleware added.
// FIX: Use app.all('*', ...) for the 404 handler to avoid type overload issues with app.use.
app.all('*', notFoundHandler);
// Catches all errors passed by next()
// FIX: Cast to ErrorRequestHandler to resolve typing ambiguity for error-handling middleware.
app.use(errorHandler as ErrorRequestHandler);

server.listen(PORT, () => console.log(`Server running on port ${PORT}`));
