
import type { Request, Response } from 'express';
import InterviewSession from '../models/Session';
import User from '../models/User';
import Interview from '../models/Interview';
import { asyncHandler } from '../utils/asyncHandler';
import AppError from '../utils/AppError';
import { IInterview } from '../models/Interview';

export const createSession = asyncHandler(async (req: Request, res: Response) => {
    const { templateId, title, jobTitle, company, questions } = req.body;
    const userId = req.user?.userId;

    if (!userId || !templateId || !title || !jobTitle || !questions) {
        throw new AppError('Missing required session creation fields.', 400);
    }

    const user = await User.findById(userId);
    if (!user) {
        throw new AppError('Authenticated user not found.', 404);
    }

    const template = await Interview.findById(templateId);
    if (!template) {
        throw new AppError('Interview template not found.', 404);
    }

    const newSession = new InterviewSession({
        title,
        userId: user._id,
        userName: user.name,
        templateId: templateId,
        jobTitle: jobTitle,
        category: template.category,
        experienceLevel: template.experienceLevel,
        company: company || user.company || 'Unaffiliated',
        status: 'pending',
        startedAt: new Date(),
        results: [],
    });

    await newSession.save();
    res.status(201).json(newSession);
});

export const getSessions = asyncHandler(async (req: Request, res: Response) => {
    const userId = req.user?.userId;
    const userRole = req.user?.role;
    const userCompany = req.user?.company || req.user?.companyName;

    let query: any = {};

    if (userRole === 'candidate') {
        query.userId = userId;
    } else if (userRole === 'content-manager') {
        // Content managers see sessions from their company or unaffiliated ones they might have created/managed
        query.$or = [{ company: userCompany }, { company: 'Unaffiliated' }];
    } else if (userRole === 'super-admin') {
        // Super-admin sees all sessions. No additional query filter needed.
    } else {
        throw new AppError('Unauthorized access to sessions.', 403);
    }

    const sessions = await InterviewSession.find(query)
        .sort({ startedAt: -1 })
        .populate<{ templateId: IInterview }>('templateId', 'jobTitle category experienceLevel');

    res.status(200).json(sessions);
});

export const getSessionById = asyncHandler(async (req: Request, res: Response) => {
    const sessionId = req.params.id;
    const userId = req.user?.userId;
    const userRole = req.user?.role;
    const userCompany = req.user?.company || req.user?.companyName;

    const session = await InterviewSession.findById(sessionId);

    if (!session) {
        throw new AppError('Session not found.', 404);
    }

    // Authorization check
    const isOwner = session.userId.toString() === userId;
    const isSuperAdmin = userRole === 'super-admin';
    const isContentManager = userRole === 'content-manager' && (session.company === userCompany || session.company === 'Unaffiliated');

    if (!isOwner && !isSuperAdmin && !isContentManager) {
        throw new AppError('Unauthorized to view this session.', 403);
    }

    res.status(200).json(session);
});

export const completeSession = asyncHandler(async (req: Request, res: Response) => {
    const sessionId = req.params.id;
    const userId = req.user?.userId;
    const { overallFeedback, overallStrengths, overallAreasForImprovement } = req.body;

    const session = await InterviewSession.findById(sessionId);

    if (!session) {
        throw new AppError('Session not found.', 404);
    }

    if (session.userId.toString() !== userId) {
        throw new AppError('Unauthorized to complete this session.', 403);
    }

    if (session.completedAt) {
        throw new AppError('This session has already been completed.', 400);
    }

    // Calculate overall score from results already in DB
    let overallScore = 0;
    if (session.results && Array.isArray(session.results) && session.results.length > 0) {
        const totalScore = session.results.reduce((sum: number, result: any) => sum + (result.evaluation?.score || 0), 0);
        overallScore = totalScore / session.results.length;
    }

    session.overallFeedback = overallFeedback;
    session.overallStrengths = overallStrengths;
    session.overallAreasForImprovement = overallAreasForImprovement;
    session.completedAt = new Date();
    session.overallScore = overallScore;

    await session.save();

    res.status(200).json({ success: true, message: 'Session completed successfully.', session });
});

export const updateSessionStatus = asyncHandler(async (req: Request, res: Response) => {
    const sessionId = req.params.id;
    const { status } = req.body;

    if (!status || !['pending', 'approved', 'rejected'].includes(status)) {
        throw new AppError('Invalid status provided.', 400);
    }

    const session = await InterviewSession.findById(sessionId);
    if (!session) {
        throw new AppError('Session not found.', 404);
    }

    session.status = status;
    await session.save();

    res.status(200).json({ success: true, message: 'Session status updated.', session });
});