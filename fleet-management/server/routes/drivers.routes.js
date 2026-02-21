const express = require('express');
const router = express.Router();
const Driver = require('../models/Driver');

// ── Static / named routes MUST come before /:id ──────────────

// GET available drivers (valid license + not suspended)
router.get('/available/list', async (req, res) => {
    try {
        const today = new Date();
        const drivers = await Driver.find({
            status: { $in: ['On Duty', 'Off Duty'] },
            licenseExpiry: { $gt: today },
        }).sort({ name: 1 });
        res.json({ success: true, count: drivers.length, data: drivers });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
});

// GET all drivers (with optional filters)
router.get('/', async (req, res) => {
    try {
        const { status, search, expiringSoon } = req.query;
        let filter = {};
        if (status) filter.status = status;
        if (search) {
            filter.$or = [
                { name: { $regex: search, $options: 'i' } },
                { licenseNo: { $regex: search, $options: 'i' } },
                { email: { $regex: search, $options: 'i' } },
                { phone: { $regex: search, $options: 'i' } },
            ];
        }
        if (expiringSoon === 'true') {
            const thirtyDays = new Date();
            thirtyDays.setDate(thirtyDays.getDate() + 30);
            filter.licenseExpiry = { $lte: thirtyDays };
        }
        const drivers = await Driver.find(filter).sort({ createdAt: -1 });
        res.json({ success: true, count: drivers.length, data: drivers });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
});

// GET single driver
router.get('/:id', async (req, res) => {
    try {
        const driver = await Driver.findById(req.params.id);
        if (!driver) return res.status(404).json({ success: false, message: 'Driver not found' });
        res.json({ success: true, data: driver });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
});

// POST create driver
router.post('/', async (req, res) => {
    try {
        const driver = new Driver(req.body);
        await driver.save();
        res.status(201).json({ success: true, data: driver, message: 'Driver added successfully' });
    } catch (err) {
        if (err.code === 11000) {
            return res.status(400).json({ success: false, message: 'License number already exists' });
        }
        res.status(400).json({ success: false, message: err.message });
    }
});

// PUT update driver
router.put('/:id', async (req, res) => {
    try {
        const driver = await Driver.findByIdAndUpdate(req.params.id, req.body, {
            new: true, runValidators: true
        });
        if (!driver) return res.status(404).json({ success: false, message: 'Driver not found' });
        res.json({ success: true, data: driver, message: 'Driver updated successfully' });
    } catch (err) {
        res.status(400).json({ success: false, message: err.message });
    }
});

// PATCH update driver status
router.patch('/:id/status', async (req, res) => {
    try {
        const { status } = req.body;
        const validStatuses = ['On Duty', 'Off Duty', 'Suspended'];
        if (!validStatuses.includes(status)) {
            return res.status(400).json({ success: false, message: `Status must be one of: ${validStatuses.join(', ')}` });
        }
        const driver = await Driver.findByIdAndUpdate(req.params.id, { status }, { new: true });
        if (!driver) return res.status(404).json({ success: false, message: 'Driver not found' });
        res.json({ success: true, data: driver, message: `Driver status updated to "${status}"` });
    } catch (err) {
        res.status(400).json({ success: false, message: err.message });
    }
});

// DELETE driver
router.delete('/:id', async (req, res) => {
    try {
        const driver = await Driver.findByIdAndDelete(req.params.id);
        if (!driver) return res.status(404).json({ success: false, message: 'Driver not found' });
        res.json({ success: true, message: 'Driver deleted successfully' });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
});

module.exports = router;
