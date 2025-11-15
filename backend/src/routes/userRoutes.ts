import express from 'express';
import { listUsers, createUser, updateUser, toggleUserStatus, updateUserRole } from '../controllers/userController';
import { authMiddleware } from '../middlewares/authMiddleware';
import { adminMiddleware } from '../middlewares/adminMiddleware';

const router = express.Router();

// Apply authMiddleware to all routes in this router
router.use(authMiddleware);

// Admin-only routes
router.get('/', adminMiddleware(['super-admin', 'content-manager']), listUsers);
router.post('/', adminMiddleware(['super-admin', 'content-manager']), createUser);
router.put('/:id/status', adminMiddleware(['super-admin', 'content-manager']), toggleUserStatus);
router.put('/:id/role', adminMiddleware(['super-admin']), updateUserRole); // Only super-admin can change roles

// User-specific routes (user can update their own profile, admins can also update)
router.put('/:id', updateUser); // authMiddleware applied above, controller checks ownership/admin role

export default router;
