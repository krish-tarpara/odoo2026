const express = require('express');
const router = express.Router();
const Trip = require('../models/Trip');
const Vehicle = require('../models/Vehicle');
const Driver = require('../models/Driver');

// ── Static / named routes MUST come before /:id ──────────────

// GET trip stats (pending count for KPI)
router.get('/stats/pending', async (req, res) => {
    try {
        const [pending, dispatched, completed, cancelled] = await Promise.all([
            Trip.countDocuments({ status: 'Draft' }),
            Trip.countDocuments({ status: 'Dispatched' }),
            Trip.countDocuments({ status: 'Completed' }),
            Trip.countDocuments({ status: 'Cancelled' }),
        ]);
        const totalRevenue = await Trip.aggregate([
            { $match: { status: 'Completed' } },
            { $group: { _id: null, total: { $sum: '$revenue' } } },
        ]);
        const totalFuelCost = await Trip.aggregate([
            { $match: { status: 'Completed' } },
            { $group: { _id: null, total: { $sum: '$fuelCost' } } },
        ]);
        res.json({
            success: true,
            data: {
                pending, dispatched, completed, cancelled,
                totalRevenue: totalRevenue[0]?.total || 0,
                totalFuelCost: totalFuelCost[0]?.total || 0,
                totalProfit: (totalRevenue[0]?.total || 0) - (totalFuelCost[0]?.total || 0),
            },
        });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
});

// ── Cargo validation middleware ───────────────────────────────
const validateCargo = async (req, res, next) => {
    try {
        const { vehicle, cargoWeight } = req.body;
        if (!vehicle || !cargoWeight) return next();
        const veh = await Vehicle.findById(vehicle);
        if (!veh) return res.status(404).json({ success: false, message: 'Vehicle not found' });
        if (cargoWeight > veh.maxCapacityKg) {
            return res.status(400).json({
                success: false,
                message: `Cargo weight (${cargoWeight} kg) exceeds vehicle max capacity (${veh.maxCapacityKg} kg)`,
            });
        }
        if (veh.status === 'In Shop') return res.status(400).json({ success: false, message: 'Vehicle is currently in the shop' });
        if (veh.status === 'Retired') return res.status(400).json({ success: false, message: 'Vehicle is retired and cannot be dispatched' });
        next();
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
};

// ── Driver validation middleware ──────────────────────────────
const validateDriver = async (req, res, next) => {
    try {
        const { driver } = req.body;
        if (!driver) return next();
        const drv = await Driver.findById(driver);
        if (!drv) return res.status(404).json({ success: false, message: 'Driver not found' });
        if (new Date() > new Date(drv.licenseExpiry)) {
            return res.status(400).json({
                success: false,
                message: `Driver license expired on ${new Date(drv.licenseExpiry).toDateString()}`,
            });
        }
        if (drv.status === 'Suspended') {
            return res.status(400).json({ success: false, message: 'Driver is currently suspended' });
        }
        next();
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
};

// ── GET all trips ─────────────────────────────────────────────
router.get('/', async (req, res) => {
    try {
        const { status, vehicle, driver, search, from, to } = req.query;
        let filter = {};
        if (status) filter.status = status;
        if (vehicle) filter.vehicle = vehicle;
        if (driver) filter.driver = driver;
        if (search) {
            filter.$or = [
                { origin: { $regex: search, $options: 'i' } },
                { destination: { $regex: search, $options: 'i' } },
                { cargoDescription: { $regex: search, $options: 'i' } },
                { notes: { $regex: search, $options: 'i' } },
            ];
        }
        if (from || to) {
            filter.scheduledDate = {};
            if (from) filter.scheduledDate.$gte = new Date(from);
            if (to) filter.scheduledDate.$lte = new Date(to);
        }

        const trips = await Trip.find(filter)
            .populate('vehicle', 'name model licensePlate vehicleType maxCapacityKg fuelType')
            .populate('driver', 'name licenseNo phone safetyScore')
            .sort({ createdAt: -1 });

        res.json({ success: true, count: trips.length, data: trips });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
});

// ── GET single trip ───────────────────────────────────────────
router.get('/:id', async (req, res) => {
    try {
        const trip = await Trip.findById(req.params.id)
            .populate('vehicle', 'name model licensePlate vehicleType maxCapacityKg fuelType odometer')
            .populate('driver', 'name licenseNo phone safetyScore status');
        if (!trip) return res.status(404).json({ success: false, message: 'Trip not found' });
        res.json({ success: true, data: trip });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
});

// ── POST create trip ──────────────────────────────────────────
router.post('/', validateCargo, validateDriver, async (req, res) => {
    try {
        const trip = new Trip(req.body);
        await trip.save();

        // Side effects on Dispatched creation
        if (trip.status === 'Dispatched') {
            await Vehicle.findByIdAndUpdate(trip.vehicle, { status: 'On Trip' });
            await Driver.findByIdAndUpdate(trip.driver, { status: 'On Duty', $inc: { tripCount: 1 } });
        }

        const populated = await Trip.findById(trip._id)
            .populate('vehicle', 'name model licensePlate vehicleType')
            .populate('driver', 'name licenseNo');
        res.status(201).json({ success: true, data: populated, message: 'Trip created successfully' });
    } catch (err) {
        res.status(400).json({ success: false, message: err.message });
    }
});

// ── PUT update trip ───────────────────────────────────────────
router.put('/:id', validateCargo, validateDriver, async (req, res) => {
    try {
        const trip = await Trip.findByIdAndUpdate(req.params.id, req.body, {
            new: true, runValidators: true,
        })
            .populate('vehicle', 'name model licensePlate vehicleType')
            .populate('driver', 'name licenseNo');
        if (!trip) return res.status(404).json({ success: false, message: 'Trip not found' });
        res.json({ success: true, data: trip, message: 'Trip updated successfully' });
    } catch (err) {
        res.status(400).json({ success: false, message: err.message });
    }
});

// ── PATCH lifecycle status ────────────────────────────────────
router.patch('/:id/status', async (req, res) => {
    try {
        const { status } = req.body;
        const validTransitions = {
            Draft: ['Dispatched', 'Cancelled'],
            Dispatched: ['Completed', 'Cancelled'],
            Completed: [],
            Cancelled: [],
        };

        const trip = await Trip.findById(req.params.id);
        if (!trip) return res.status(404).json({ success: false, message: 'Trip not found' });

        const allowed = validTransitions[trip.status] || [];
        if (!allowed.includes(status)) {
            return res.status(400).json({
                success: false,
                message: `Cannot transition from "${trip.status}" to "${status}"`,
            });
        }

        trip.status = status;
        if (status === 'Completed') trip.completedDate = new Date();
        await trip.save();

        // Side effects — update vehicle + driver statuses
        if (status === 'Dispatched') {
            await Vehicle.findByIdAndUpdate(trip.vehicle, { status: 'On Trip' });
            await Driver.findByIdAndUpdate(trip.driver, { status: 'On Duty', $inc: { tripCount: 1 } });
        } else if (status === 'Completed') {
            await Vehicle.findByIdAndUpdate(trip.vehicle, { status: 'Active' });
            await Driver.findByIdAndUpdate(trip.driver, { status: 'Off Duty', $inc: { completedTrips: 1 } });
        } else if (status === 'Cancelled') {
            await Vehicle.findByIdAndUpdate(trip.vehicle, { status: 'Active' });
            await Driver.findByIdAndUpdate(trip.driver, { status: 'Off Duty' });
        }

        res.json({ success: true, data: trip, message: `Trip status changed to "${status}"` });
    } catch (err) {
        res.status(400).json({ success: false, message: err.message });
    }
});

// ── DELETE trip ───────────────────────────────────────────────
router.delete('/:id', async (req, res) => {
    try {
        const trip = await Trip.findByIdAndDelete(req.params.id);
        if (!trip) return res.status(404).json({ success: false, message: 'Trip not found' });
        res.json({ success: true, message: 'Trip deleted successfully' });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
});

module.exports = router;
