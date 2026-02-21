const mongoose = require('mongoose');

const tripSchema = new mongoose.Schema({
    vehicle: { type: mongoose.Schema.Types.ObjectId, ref: 'Vehicle', required: true },
    driver: { type: mongoose.Schema.Types.ObjectId, ref: 'Driver', required: true },
    origin: { type: String, required: true, trim: true },
    destination: { type: String, required: true, trim: true },
    cargoWeight: { type: Number, required: true, min: 0 },
    cargoDescription: { type: String, trim: true },
    status: { type: String, enum: ['Draft', 'Dispatched', 'Completed', 'Cancelled'], default: 'Draft' },
    scheduledDate: { type: Date, required: true },
    completedDate: { type: Date },
    distanceKm: { type: Number, default: 0 },
    fuelCost: { type: Number, default: 0 },
    revenue: { type: Number, default: 0 },
    notes: { type: String, trim: true },
}, { timestamps: true });

// Virtual: profit
tripSchema.virtual('profit').get(function () {
    return this.revenue - this.fuelCost;
});

tripSchema.set('toJSON', { virtuals: true });
tripSchema.set('toObject', { virtuals: true });

module.exports = mongoose.model('Trip', tripSchema);
