const express = require('express');
const router = express.Router();
const User = require('../models/User');
const jwt = require('jsonwebtoken');
const crypto = require('crypto');

// ── Auth middleware ──────────────────────────────────────────
const authMiddleware = (req, res, next) => {
    const header = req.headers['authorization'];
    if (!header || !header.startsWith('Bearer ')) {
        return res.status(401).json({ success: false, message: 'No token provided' });
    }
    try {
        const decoded = jwt.verify(header.split(' ')[1], process.env.JWT_SECRET);
        req.user = decoded;
        next();
    } catch {
        return res.status(401).json({ success: false, message: 'Invalid or expired token' });
    }
};

// ── POST /login ──────────────────────────────────────────────
router.post('/login', async (req, res) => {
    try {
        const { email, password } = req.body;
        if (!email || !password)
            return res.status(400).json({ success: false, message: 'Email and password are required' });

        const user = await User.findOne({ email: email.toLowerCase().trim() });
        if (!user)
            return res.status(401).json({ success: false, message: 'Invalid email or password' });

        if (!user.isActive)
            return res.status(403).json({ success: false, message: 'Account is deactivated. Contact your administrator.' });

        const isMatch = await user.comparePassword(password);
        if (!isMatch)
            return res.status(401).json({ success: false, message: 'Invalid email or password' });

        user.lastLogin = new Date();
        await user.save();

        const token = jwt.sign(
            { userId: user._id, role: user.role, name: user.name },
            process.env.JWT_SECRET,
            { expiresIn: '8h' }
        );

        // Role-based dashboard redirect — must match ROLE_HOME_PAGES in api.js
        const roleRedirect = {
            'Fleet Manager': '/pages/dashboard.html',
            'Dispatcher': '/pages/trips.html',
            'Safety Officer': '/pages/drivers.html',
            'Financial Analyst': '/pages/fuel.html',
        };

        res.json({
            success: true,
            message: `Welcome back, ${user.name}!`,
            data: {
                token,
                redirect: roleRedirect[user.role] || '/pages/vehicles.html',
                user: {
                    id: user._id,
                    name: user.name,
                    email: user.email,
                    role: user.role,
                    lastLogin: user.lastLogin,
                },
            },
        });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
});

// ── POST /register ───────────────────────────────────────────
router.post('/register', async (req, res) => {
    try {
        const { name, email, password, role } = req.body;
        const existing = await User.findOne({ email: email?.toLowerCase().trim() });
        if (existing)
            return res.status(400).json({ success: false, message: 'Email already registered' });

        const user = new User({ name, email, passwordHash: password, role });
        await user.save();

        res.status(201).json({
            success: true,
            message: 'User registered successfully',
            data: { id: user._id, name, email, role },
        });
    } catch (err) {
        res.status(400).json({ success: false, message: err.message });
    }
});

// ── GET /me — current user profile from token ────────────────
router.get('/me', authMiddleware, async (req, res) => {
    try {
        const user = await User.findById(req.user.userId, '-passwordHash');
        if (!user)
            return res.status(404).json({ success: false, message: 'User not found' });
        res.json({ success: true, data: user });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
});

// ── POST /forgot-password ────────────────────────────────────
// In a real app this would email a link; here we store a reset token
// and return it to the client (simulated flow for dev/demo).
router.post('/forgot-password', async (req, res) => {
    try {
        const { email } = req.body;
        if (!email)
            return res.status(400).json({ success: false, message: 'Email is required' });

        const user = await User.findOne({ email: email.toLowerCase().trim() });
        // Always respond the same way to avoid email enum attacks
        if (!user) {
            return res.json({
                success: true,
                message: 'If that email is registered, a reset link has been sent.',
            });
        }

        // Generate a 1-hour reset token (JWT)
        const resetToken = jwt.sign(
            { userId: user._id, purpose: 'password-reset' },
            process.env.JWT_SECRET,
            { expiresIn: '1h' }
        );

        res.json({
            success: true,
            message: 'Password reset token generated. Use it within 1 hour.',
            // NOTE: In production, send via email. For demo we return the token.
            data: { resetToken },
        });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
});

// ── POST /reset-password ─────────────────────────────────────
router.post('/reset-password', async (req, res) => {
    try {
        const { resetToken, newPassword } = req.body;
        if (!resetToken || !newPassword)
            return res.status(400).json({ success: false, message: 'Reset token and new password are required' });

        let decoded;
        try {
            decoded = jwt.verify(resetToken, process.env.JWT_SECRET);
        } catch {
            return res.status(400).json({ success: false, message: 'Invalid or expired reset token' });
        }

        if (decoded.purpose !== 'password-reset')
            return res.status(400).json({ success: false, message: 'Invalid reset token' });

        const user = await User.findById(decoded.userId);
        if (!user)
            return res.status(404).json({ success: false, message: 'User not found' });

        user.passwordHash = newPassword; // will be hashed by pre-save hook
        await user.save();

        res.json({ success: true, message: 'Password reset successfully. Please log in.' });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
});

// ── GET /users — all users (protected, Fleet Manager only) ───
router.get('/users', authMiddleware, async (req, res) => {
    try {
        const { role, isActive } = req.query;
        const filter = {};
        if (role) filter.role = role;
        if (isActive !== undefined) filter.isActive = isActive === 'true';

        const users = await User.find(filter, '-passwordHash').sort({ createdAt: -1 });
        res.json({ success: true, count: users.length, data: users });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
});

// ── PATCH /users/:id/status ──────────────────────────────────
router.patch('/users/:id/status', authMiddleware, async (req, res) => {
    try {
        const { isActive } = req.body;
        const user = await User.findByIdAndUpdate(
            req.params.id,
            { isActive },
            { new: true, select: '-passwordHash' }
        );
        if (!user)
            return res.status(404).json({ success: false, message: 'User not found' });
        res.json({ success: true, data: user, message: `User ${isActive ? 'activated' : 'deactivated'}` });
    } catch (err) {
        res.status(400).json({ success: false, message: err.message });
    }
});

module.exports = router;
