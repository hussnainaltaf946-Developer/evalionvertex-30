
import type { Request, Response } from 'express';
import Interview from '../models/Interview';
import User from '../models/User';
import { asyncHandler } from '../utils/asyncHandler';
import AppError from '../utils/AppError';

export const listInterviews = asyncHandler(async (req: Request, res: Response) => {
    const interviews = await Interview.find().sort({ createdAt: -1 });
    res.status(200).json(interviews);
});

export const createInterview = asyncHandler(async (req: Request, res: Response) => {
    const { jobTitle, category, experienceLevel, questions, type } = req.body;
    const authorId = req.user?.userId;
    const authorRole = req.user?.role;

    if (!authorId || !authorRole) {
      throw new AppError('User not authenticated or role missing.', 401);
    }

    const author = await User.findById(authorId);
    if (!author) {
      throw new AppError('Author user not found.', 404);
    }

    // Determine company for the template
    let company: string | undefined;
    if (authorRole === 'super-admin') {
      // Super admins can create global templates or templates for a specific company if provided
      company = req.body.company || undefined;
    } else {
      // Content managers' templates are always tied to their company
      company = author.companyName || author.company || 'Unaffiliated';
    }


    const newInterview = new Interview({
      jobTitle,
      category,
      experienceLevel,
      questions,
      type,
      authorId: author._id,
      authorName: author.name,
      company: company
    });

    await newInterview.save();
    res.status(201).json(newInterview);
});

export const getInterviewById = asyncHandler(async (req: Request, res: Response) => {
    const interview = await Interview.findById(req.params.id);
    if (!interview) {
        throw new AppError('Interview not found.', 404);
    }
    res.status(200).json(interview);
});

export const deleteInterview = asyncHandler(async (req: Request, res: Response) => {
    const interviewId = req.params.id;
    const userId = req.user?.userId;
    const userRole = req.user?.role;

    const interview = await Interview.findById(interviewId);

    if (!interview) {
        throw new AppError('Interview template not found.', 404);
    }

    // Authorization: Only the author or a super-admin can delete a template
    if (userRole !== 'super-admin' && interview.authorId.toString() !== userId) {
        throw new AppError('Unauthorized to delete this interview template.', 403);
    }

    await interview.deleteOne();
    res.status(204).json({ success: true, message: 'Interview template deleted successfully.' });
});
