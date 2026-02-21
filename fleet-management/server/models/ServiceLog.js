const mongoose = require('mongoose');

const serviceLogSchema = new mongoose.Schema({
    vehicle: { type: mongoose.Schema.Types.ObjectId, ref: 'Vehicle', required: true },
    serviceType: {
        type: String,
        enum: ['Oil Change', 'Tire Replacement', 'Brake Service', 'Engine Repair',
            'Electrical', 'Body Repair', 'General Inspection', 'Other'],
        required: true
    },
    description: { type: String, trim: true },
    cost: { type: Number, required: true, min: 0 },
    serviceDate: { type: Date, required: true },
    completedDate: { type: Date },
    mechanic: { type: String, trim: true },
    serviceCenter: { type: String, trim: true },
    isCompleted: { type: Boolean, default: false },
    odometerAtService: { type: Number, min: 0 },
    notes: { type: String, trim: true },
}, { timestamps: true });

module.exports = mongoose.model('ServiceLog', serviceLogSchema);
