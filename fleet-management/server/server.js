require('dotenv').config({ path: require('path').join(__dirname, '.env') });
const express = require('express');
const cors = require('cors');
const path = require('path');
const connectDB = require('./config/db');

const app = express();

// Connect to MongoDB
connectDB();

// Middleware
app.use(cors({
    origin: '*',
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
    allowedHeaders: ['Content-Type', 'Authorization'],
}));
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Serve static frontend files
app.use(express.static(path.join(__dirname, '../public')));

// Root redirect → login page
app.get('/', (req, res) => {
    res.redirect('/pages/login.html');
});

// API Routes
app.use('/api/vehicles', require('./routes/vehicles.routes'));
app.use('/api/drivers', require('./routes/drivers.routes'));
app.use('/api/trips', require('./routes/trips.routes'));
app.use('/api/logs', require('./routes/logs.routes'));
app.use('/api/auth', require('./routes/auth.routes'));

// Health check
app.get('/api/health', (req, res) => {
    res.json({ success: true, message: 'FleetCommand API is running', timestamp: new Date() });
});

// Global error handler
app.use((err, req, res, next) => {
    console.error('Error:', err.message);
    res.status(500).json({ success: false, message: 'Internal server error' });
});


const PORT = process.env.PORT || 5000;
app.listen(PORT, () => {
    console.log(`\n🚚 FleetCommand Server running on http://localhost:${PORT}`);
    console.log(`📦 API available at http://localhost:${PORT}/api`);
    console.log(`🔐 Login at http://localhost:${PORT}/pages/login.html\n`);
});

module.exports = app;
