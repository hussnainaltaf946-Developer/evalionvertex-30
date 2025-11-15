import express from 'express';
import { listInterviews, createInterview, getInterviewById, deleteInterview } from '../controllers/interviewController';
import { authMiddleware } from '../middlewares/authMiddleware';
import { adminMiddleware } from '../middlewares/adminMiddleware';

const router = express.Router();

// Protect all interview routes by applying the auth middleware
router.use(authMiddleware);

router.get('/', listInterviews);
router.post('/', adminMiddleware(['super-admin', 'content-manager']), createInterview);
router.get('/:id', getInterviewById);
router.delete('/:id', adminMiddleware(['super-admin', 'content-manager']), deleteInterview);

export default router;
