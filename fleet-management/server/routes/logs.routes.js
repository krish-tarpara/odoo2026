const express = require('express');
const router = express.Router();
const mongoose = require('mongoose');
const ServiceLog = require('../models/ServiceLog');
const FuelLog = require('../models/FuelLog');
const Vehicle = require('../models/Vehicle');
const Trip = require('../models/Trip');

// ======================== SERVICE LOGS ========================

// GET all service logs (with optional filters)
router.get('/service', async (req, res) => {
    try {
        const { vehicle, serviceType } = req.query;
        let filter = {};
        if (vehicle) filter.vehicle = vehicle;
        if (serviceType) filter.serviceType = serviceType;
        const logs = await ServiceLog.find(filter)
            .populate('vehicle', 'name model licensePlate')
            .sort({ serviceDate: -1 });
        res.json({ success: true, count: logs.length, data: logs });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
});

// POST create service log → auto sets vehicle to "In Shop"
router.post('/service', async (req, res) => {
    try {
        const log = new ServiceLog(req.body);
        await log.save();
        // Automatically set vehicle status to "In Shop"
        await Vehicle.findByIdAndUpdate(req.body.vehicle, { status: 'In Shop' });
        const populated = await ServiceLog.findById(log._id)
            .populate('vehicle', 'name model licensePlate');
        res.status(201).json({ success: true, data: populated, message: 'Service log created. Vehicle set to "In Shop"' });
    } catch (err) {
        res.status(400).json({ success: false, message: err.message });
    }
});

// PUT update service log → if isCompleted, restore vehicle to Active
router.put('/service/:id', async (req, res) => {
    try {
        const log = await ServiceLog.findByIdAndUpdate(req.params.id, req.body, {
            new: true, runValidators: true
        }).populate('vehicle', 'name model licensePlate');
        if (!log) return res.status(404).json({ success: false, message: 'Service log not found' });
        // If marked complete, restore vehicle back to Active
        if (req.body.isCompleted) {
            await Vehicle.findByIdAndUpdate(log.vehicle._id || log.vehicle, { status: 'Active' });
        }
        res.json({ success: true, data: log, message: 'Service log updated' });
    } catch (err) {
        res.status(400).json({ success: false, message: err.message });
    }
});

// DELETE service log
router.delete('/service/:id', async (req, res) => {
    try {
        const log = await ServiceLog.findByIdAndDelete(req.params.id);
        if (!log) return res.status(404).json({ success: false, message: 'Service log not found' });
        res.json({ success: true, message: 'Service log deleted' });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
});

// ======================== FUEL LOGS ========================

// GET all fuel logs (with optional filters)
router.get('/fuel', async (req, res) => {
    try {
        const { vehicle, startDate, endDate } = req.query;
        let filter = {};
        if (vehicle) filter.vehicle = vehicle;
        if (startDate || endDate) {
            filter.fuelDate = {};
            if (startDate) filter.fuelDate.$gte = new Date(startDate);
            if (endDate) filter.fuelDate.$lte = new Date(endDate);
        }
        const logs = await FuelLog.find(filter)
            .populate('vehicle', 'name model licensePlate vehicleType fuelType')
            .populate('driver', 'name')
            .sort({ fuelDate: -1 });
        res.json({ success: true, count: logs.length, data: logs });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
});

// POST create fuel log → updates vehicle odometer
router.post('/fuel', async (req, res) => {
    try {
        const log = new FuelLog(req.body);
        await log.save();
        // Update vehicle odometer if provided
        if (req.body.odometer) {
            await Vehicle.findByIdAndUpdate(req.body.vehicle, { odometer: req.body.odometer });
        }
        const populated = await FuelLog.findById(log._id)
            .populate('vehicle', 'name model licensePlate vehicleType fuelType')
            .populate('driver', 'name');
        res.status(201).json({ success: true, data: populated, message: 'Fuel log created successfully' });
    } catch (err) {
        res.status(400).json({ success: false, message: err.message });
    }
});

// PUT update fuel log
router.put('/fuel/:id', async (req, res) => {
    try {
        const log = await FuelLog.findByIdAndUpdate(req.params.id, req.body, {
            new: true, runValidators: true
        })
            .populate('vehicle', 'name model licensePlate vehicleType fuelType')
            .populate('driver', 'name');
        if (!log) return res.status(404).json({ success: false, message: 'Fuel log not found' });
        res.json({ success: true, data: log, message: 'Fuel log updated' });
    } catch (err) {
        res.status(400).json({ success: false, message: err.message });
    }
});

// DELETE fuel log
router.delete('/fuel/:id', async (req, res) => {
    try {
        const log = await FuelLog.findByIdAndDelete(req.params.id);
        if (!log) return res.status(404).json({ success: false, message: 'Fuel log not found' });
        res.json({ success: true, message: 'Fuel log deleted' });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
});

// ======================== ANALYTICS ========================

// GET per-vehicle operational cost breakdown
// (used by fuel.js getCosts — gives ROI view per vehicle)
router.get('/costs/:vehicleId', async (req, res) => {
    try {
        const vehicleId = new mongoose.Types.ObjectId(req.params.vehicleId); // ← fixed: `new` required in Mongoose 7+

        const [fuelResult, maintenanceResult, tripRevenue] = await Promise.all([
            FuelLog.aggregate([
                { $match: { vehicle: vehicleId } },
                { $group: { _id: null, totalFuelCost: { $sum: '$totalCost' }, totalLiters: { $sum: '$liters' } } },
            ]),
            ServiceLog.aggregate([
                { $match: { vehicle: vehicleId } },
                { $group: { _id: null, totalMaintenanceCost: { $sum: '$cost' } } },
            ]),
            Trip.aggregate([
                { $match: { vehicle: vehicleId, status: 'Completed' } },
                { $group: { _id: null, totalRevenue: { $sum: '$revenue' } } },
            ]),
        ]);

        const totalFuelCost = fuelResult[0]?.totalFuelCost || 0;
        const totalMaintenanceCost = maintenanceResult[0]?.totalMaintenanceCost || 0;
        const totalRevenue = tripRevenue[0]?.totalRevenue || 0;
        const totalOperationalCost = totalFuelCost + totalMaintenanceCost;

        res.json({
            success: true,
            data: {
                vehicleId: req.params.vehicleId,
                totalFuelCost,
                totalMaintenanceCost,
                totalOperationalCost,
                totalRevenue,
                profit: totalRevenue - totalOperationalCost,
            },
        });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
});

// GET overall fleet analytics summary (for analytics.html KPI strip + charts)
router.get('/analytics/summary', async (req, res) => {
    try {
        const [fuelStats, maintenanceStats, tripStats] = await Promise.all([
            FuelLog.aggregate([{
                $group: {
                    _id: null,
                    totalCost: { $sum: '$totalCost' },
                    totalLiters: { $sum: '$liters' },
                    totalKm: { $sum: '$kmDriven' },
                },
            }]),
            ServiceLog.aggregate([{
                $group: { _id: null, totalCost: { $sum: '$cost' } },
            }]),
            Trip.aggregate([
                { $match: { status: 'Completed' } },
                { $group: { _id: null, totalRevenue: { $sum: '$revenue' }, count: { $sum: 1 } } },
            ]),
        ]);

        const fuelCost = fuelStats[0]?.totalCost || 0;
        const maintenanceCost = maintenanceStats[0]?.totalCost || 0;
        const revenue = tripStats[0]?.totalRevenue || 0;
        const totalKm = fuelStats[0]?.totalKm || 0;
        const totalLiters = fuelStats[0]?.totalLiters || 0;
        const fuelEfficiency = totalLiters > 0 ? Math.round((totalKm / totalLiters) * 100) / 100 : 0;

        res.json({
            success: true,
            data: {
                totalFuelCost: fuelCost,
                totalMaintenanceCost: maintenanceCost,
                totalOperationalCost: fuelCost + maintenanceCost,
                totalRevenue: revenue,
                netProfit: revenue - (fuelCost + maintenanceCost),
                fuelEfficiency,
                completedTrips: tripStats[0]?.count || 0,
            },
        });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
});

module.exports = router;
