const express = require('express');
const router = express.Router();
const Vehicle = require('../models/Vehicle');

// ── IMPORTANT: Static/named routes MUST come before /:id ──────

// GET vehicle stats for dashboard KPIs
router.get('/stats/summary', async (req, res) => {
    try {
        const total = await Vehicle.countDocuments();
        const onTrip = await Vehicle.countDocuments({ status: 'On Trip' });
        const inShop = await Vehicle.countDocuments({ status: 'In Shop' });
        const active = await Vehicle.countDocuments({ status: 'Active' });
        const retired = await Vehicle.countDocuments({ status: 'Retired' });
        const utilizationRate = total > 0 ? Math.round(((onTrip + active) / total) * 100) : 0;
        res.json({ success: true, data: { total, onTrip, inShop, active, retired, utilizationRate } });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
});

// GET all vehicles (with filters)
router.get('/', async (req, res) => {
    try {
        const { type, status, region, search } = req.query;
        let filter = {};
        if (type) filter.vehicleType = type;
        if (status) filter.status = status;
        if (region) filter.region = region;
        if (search) {
            filter.$or = [
                { name: { $regex: search, $options: 'i' } },
                { model: { $regex: search, $options: 'i' } },
                { licensePlate: { $regex: search, $options: 'i' } },
            ];
        }
        const vehicles = await Vehicle.find(filter).sort({ createdAt: -1 });
        res.json({ success: true, count: vehicles.length, data: vehicles });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
});

// GET single vehicle
router.get('/:id', async (req, res) => {
    try {
        const vehicle = await Vehicle.findById(req.params.id);
        if (!vehicle) return res.status(404).json({ success: false, message: 'Vehicle not found' });
        res.json({ success: true, data: vehicle });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
});

// POST create vehicle
router.post('/', async (req, res) => {
    try {
        const vehicle = new Vehicle(req.body);
        await vehicle.save();
        res.status(201).json({ success: true, data: vehicle, message: 'Vehicle added successfully' });
    } catch (err) {
        if (err.code === 11000) {
            return res.status(400).json({ success: false, message: 'License plate already exists' });
        }
        res.status(400).json({ success: false, message: err.message });
    }
});

// PUT update vehicle
router.put('/:id', async (req, res) => {
    try {
        // Prevent accidental status override through PUT — use PATCH /status for that
        const { status, ...updateData } = req.body;
        const vehicle = await Vehicle.findByIdAndUpdate(req.params.id, updateData, {
            new: true, runValidators: true
        });
        if (!vehicle) return res.status(404).json({ success: false, message: 'Vehicle not found' });
        res.json({ success: true, data: vehicle, message: 'Vehicle updated successfully' });
    } catch (err) {
        res.status(400).json({ success: false, message: err.message });
    }
});

// PATCH toggle status (Retired / Active)
router.patch('/:id/status', async (req, res) => {
    try {
        const { status } = req.body;
        const validStatuses = ['Active', 'In Shop', 'Retired', 'On Trip'];
        if (!validStatuses.includes(status)) {
            return res.status(400).json({ success: false, message: `Invalid status: ${status}` });
        }
        const vehicle = await Vehicle.findByIdAndUpdate(req.params.id, { status }, { new: true });
        if (!vehicle) return res.status(404).json({ success: false, message: 'Vehicle not found' });
        res.json({ success: true, data: vehicle, message: `Vehicle status set to "${status}"` });
    } catch (err) {
        res.status(400).json({ success: false, message: err.message });
    }
});

// DELETE vehicle
router.delete('/:id', async (req, res) => {
    try {
        const vehicle = await Vehicle.findByIdAndDelete(req.params.id);
        if (!vehicle) return res.status(404).json({ success: false, message: 'Vehicle not found' });
        res.json({ success: true, message: 'Vehicle deleted successfully' });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
});

module.exports = router;
