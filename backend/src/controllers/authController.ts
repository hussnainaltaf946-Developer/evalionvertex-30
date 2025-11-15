

import type { Request, Response } from 'express';
import User from '../models/User';
import { hashPassword, comparePassword } from '../models/hashUtils';
import { generateToken } from '../utils/jwtUtils';
import { asyncHandler } from '../utils/asyncHandler';
import AppError from '../utils/AppError';

export const register = asyncHandler(async (req: Request, res: Response) => {
    const { name, email, password, fatherName, dob, cnic, mobile, photoUrl, company } = req.body;

    if (!name || !email || !password) {
      throw new AppError('Please provide name, email, and password.', 400);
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
      role: 'candidate', // All public registrations default to 'candidate' for security.
      fatherName,
      dob,
      cnic,
      mobile,
      photoUrl,
      company: company || 'Unaffiliated', // Allow company to be set during signup, default to Unaffiliated
      disabled: false, // New users are active by default
    });

    await newUser.save();

    // Generate token and log the user in immediately
    const token = generateToken({ userId: newUser._id, role: newUser.role }, '7d');

    const userForResponse = {
        id: newUser._id.toString(),
        name: newUser.name,
        email: newUser.email,
        role: newUser.role,
        fatherName: newUser.fatherName,
        dob: newUser.dob,
        cnic: newUser.cnic,
        mobile: newUser.mobile,
        photoUrl: newUser.photoUrl,
        company: newUser.company,
        companyName: newUser.companyName,
        companyLogo: newUser.companyLogo,
        companyRegistrationNumber: newUser.companyRegistrationNumber,
        disabled: newUser.disabled,
    };

    res.status(201).json({
        success: true,
        message: 'User registered successfully.',
        token,
        user: userForResponse
    });
});

export const login = asyncHandler(async (req: Request, res: Response) => {
    const { email, password } = req.body;

    if (!email || !password) {
      throw new AppError('Please provide email and password.', 400);
    }

    const user = await User.findOne({ email });
    if (!user) {
      throw new AppError('Invalid credentials.', 401);
    }

    if (user.disabled) {
        throw new AppError('Account is disabled. Please contact an administrator.', 403);
    }

    const isMatch = await comparePassword(password, user.passwordHash);
    if (!isMatch) {
      throw new AppError('Invalid credentials.', 401);
    }

    const token = generateToken({ userId: user._id, role: user.role }, '7d');

    res.status(200).json({
      success: true,
      token,
      user: {
        id: user._id.toString(), // Ensure _id is converted to string for frontend
        name: user.name,
        email: user.email,
        role: user.role,
        fatherName: user.fatherName,
        dob: user.dob,
        cnic: user.cnic,
        mobile: user.mobile,
        photoUrl: user.photoUrl,
        company: user.company,
        companyName: user.companyName,
        companyLogo: user.companyLogo,
        companyRegistrationNumber: user.companyRegistrationNumber,
        disabled: user.disabled,
      }
    });
});