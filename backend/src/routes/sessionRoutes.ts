import express from 'express';
import { createSession, getSessions, getSessionById, completeSession, updateSessionStatus } from '../controllers/sessionController';
import { authMiddleware } from '../middlewares/authMiddleware';
import { adminMiddleware } from '../middlewares/adminMiddleware';

const router = express.Router();

// Protect all session routes
router.use(authMiddleware);

// Candidate can create and view their own sessions
router.post('/', createSession);
router.get('/', getSessions); // Filtered by user/admin role in controller
router.get('/:id', getSessionById); // Filtered by user/admin role in controller
router.put('/:id/complete', completeSession); // Candidate completes session

// Admin/Content Manager can update session status
router.patch('/:id/status', adminMiddleware(['super-admin', 'content-manager']), updateSessionStatus);

export default router;
