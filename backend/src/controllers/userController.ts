import type { Request, Response } from 'express';
import User from '../models/User';
import { hashPassword } from '../models/hashUtils';
import { asyncHandler } from '../utils/asyncHandler';
import AppError from '../utils/AppError';

export const listUsers = asyncHandler(async (req: Request, res: Response) => {
    const users = await User.find().select('-passwordHash'); // Exclude password hash
    res.status(200).json(users);
});

export const createUser = asyncHandler(async (req: Request, res: Response) => {
    const { name, email, password, role, companyName, companyLogo, companyRegistrationNumber, fatherName, dob, cnic, mobile, photoUrl } = req.body;

    if (!name || !email || !password || !role) {
      throw new AppError('Please provide name, email, password, and role.', 400);
    }

    const existingUser = await User.findOne({ email });
    if (existingUser) {
      throw new AppError('User with this email already exists.', 400);
    }

    const passwordHash = await hashPassword(password);

    const newUser = new User({
      name,
      email,
      passwordHash,
      role,
      company: companyName || (role === 'candidate' ? 'Unaffiliated' : undefined), // Set company for candidate, or based on admin's input
      companyName: (role !== 'candidate' && companyName) ? companyName : undefined,
      companyLogo: (role !== 'candidate' && companyLogo) ? companyLogo : undefined,
      companyRegistrationNumber: (role !== 'candidate' && companyRegistrationNumber) ? companyRegistrationNumber : undefined,
      fatherName,
      dob,
      cnic,
      mobile,
      photoUrl,
      disabled: false,
    });

    await newUser.save();

    // Do not send passwordHash back
    const userResponse = { ...newUser.toObject() };
    delete (userResponse as any).passwordHash;

    res.status(201).json({ success: true, message: 'User created successfully.', user: userResponse });
});

export const updateUser = asyncHandler(async (req: Request, res: Response) => {
    const userId = req.params.id;
    const { name, fatherName, dob, cnic, mobile, photoUrl } = req.body; // Fields allowed for update
    const requesterId = req.user?.userId;
    const requesterRole = req.user?.role;

    // A user can update their own profile, or an admin can update any user's profile
    if (userId !== requesterId && !(requesterRole === 'super-admin' || requesterRole === 'content-manager')) {
      throw new AppError('Access denied. You can only update your own profile.', 403);
    }

    const updatedUser = await User.findByIdAndUpdate(userId, {
      name,
      fatherName,
      dob,
      cnic,
      mobile,
      photoUrl,
    }, { new: true }).select('-passwordHash');

    if (!updatedUser) {
      throw new AppError('User not found.', 404);
    }

    res.status(200).json({ success: true, message: 'Profile updated successfully.', user: updatedUser });
});

export const toggleUserStatus = asyncHandler(async (req: Request, res: Response) => {
    const userId = req.params.id;
    const requesterId = req.user?.userId;

    if (userId === requesterId) {
        throw new AppError('You cannot disable your own account.', 400);
    }

    const user = await User.findById(userId);
    if (!user) {
        throw new AppError('User not found.', 404);
    }

    user.disabled = !user.disabled;
    await user.save();

    const userResponse = { ...user.toObject() };
    delete (userResponse as any).passwordHash;

    res.status(200).json({ success: true, message: 'User status updated successfully.', user: userResponse });
});

export const updateUserRole = asyncHandler(async (req: Request, res: Response) => {
    const userId = req.params.id;
    const { newRole } = req.body;
    const requesterId = req.user?.userId;

    if (userId === requesterId) {
        throw new AppError('Super admins cannot change their own role.', 400);
    }

    if (!newRole || !['candidate', 'content-manager', 'super-admin'].includes(newRole)) {
        throw new AppError('Invalid role provided.', 400);
    }

    const user = await User.findById(userId);
    if (!user) {
        throw new AppError('User not found.', 404);
    }

    user.role = newRole;
    await user.save();

    const userResponse = { ...user.toObject() };
    delete (userResponse as any).passwordHash;

    res.status(200).json({ success: true, message: 'User role updated successfully.', user: userResponse });
});