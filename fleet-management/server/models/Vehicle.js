const mongoose = require('mongoose');

const vehicleSchema = new mongoose.Schema({
    name: { type: String, required: true, trim: true },
    model: { type: String, required: true, trim: true },
    licensePlate: { type: String, required: true, unique: true, trim: true, uppercase: true },
    vehicleType: { type: String, enum: ['Truck', 'Van', 'Bike'], default: 'Truck' },
    maxCapacityKg: { type: Number, required: true, min: 0 },
    odometer: { type: Number, default: 0, min: 0 },
    status: { type: String, enum: ['Active', 'In Shop', 'Retired', 'On Trip'], default: 'Active' },
    region: { type: String, trim: true, default: 'North' },
    acquisitionCost: { type: Number, default: 0 },
    year: { type: Number },
    fuelType: { type: String, enum: ['Diesel', 'Petrol', 'Electric', 'CNG'], default: 'Diesel' },
    notes: { type: String, trim: true },
}, { timestamps: true });

module.exports = mongoose.model('Vehicle', vehicleSchema);
