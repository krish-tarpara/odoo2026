const mongoose = require('mongoose');

const fuelLogSchema = new mongoose.Schema({
    vehicle: { type: mongoose.Schema.Types.ObjectId, ref: 'Vehicle', required: true },
    driver: { type: mongoose.Schema.Types.ObjectId, ref: 'Driver' },
    liters: { type: Number, required: true, min: 0 },
    costPerLiter: { type: Number, required: true, min: 0 },
    totalCost: { type: Number, required: true, min: 0 },
    fuelDate: { type: Date, required: true },
    fuelType: { type: String, enum: ['Diesel', 'Petrol', 'Electric', 'CNG'], default: 'Diesel' },
    odometer: { type: Number, min: 0 },
    kmDriven: { type: Number, default: 0, min: 0 },
    fuelStation: { type: String, trim: true },
    notes: { type: String, trim: true },
}, { timestamps: true });

// Virtual: fuel efficiency (km/L)
fuelLogSchema.virtual('fuelEfficiency').get(function () {
    if (!this.liters || this.liters === 0) return 0;
    return Math.round((this.kmDriven / this.liters) * 100) / 100;
});

fuelLogSchema.set('toJSON', { virtuals: true });
fuelLogSchema.set('toObject', { virtuals: true });

module.exports = mongoose.model('FuelLog', fuelLogSchema);
