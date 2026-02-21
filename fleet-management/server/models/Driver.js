const mongoose = require('mongoose');

const driverSchema = new mongoose.Schema({
    name: { type: String, required: true, trim: true },
    phone: { type: String, trim: true },
    email: { type: String, trim: true, lowercase: true },
    licenseNo: { type: String, required: true, unique: true, trim: true },
    licenseExpiry: { type: Date, required: true },
    status: { type: String, enum: ['On Duty', 'Off Duty', 'Suspended'], default: 'Off Duty' },
    safetyScore: { type: Number, default: 100, min: 0, max: 100 },
    tripCount: { type: Number, default: 0, min: 0 },
    completedTrips: { type: Number, default: 0, min: 0 },
    address: { type: String, trim: true },
    joinDate: { type: Date, default: Date.now },
    notes: { type: String, trim: true },
}, { timestamps: true });

// Virtual: is license expired?
driverSchema.virtual('isLicenseExpired').get(function () {
    return new Date() > this.licenseExpiry;
});

// Virtual: completion rate
driverSchema.virtual('completionRate').get(function () {
    if (this.tripCount === 0) return 0;
    return Math.round((this.completedTrips / this.tripCount) * 100);
});

driverSchema.set('toJSON', { virtuals: true });
driverSchema.set('toObject', { virtuals: true });

module.exports = mongoose.model('Driver', driverSchema);
