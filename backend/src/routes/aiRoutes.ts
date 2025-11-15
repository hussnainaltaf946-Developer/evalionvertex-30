import express from 'express';
import { evaluateAnswer, chat, generateQuestions, evaluateOverallSession, transcribeAudio, evaluateDraft } from '../controllers/aiController';
import { authMiddleware } from '../middlewares/authMiddleware';

const router = express.Router();

// Protect all AI routes by applying the auth middleware
router.use(authMiddleware);

router.post('/evaluate-answer', evaluateAnswer);
router.post('/evaluate-draft', evaluateDraft);
router.post('/chat', chat);
router.post('/generate-questions', generateQuestions);
router.post('/evaluate-session', evaluateOverallSession);
router.post('/transcribe-audio', transcribeAudio); // New route for audio transcription


export default router;
