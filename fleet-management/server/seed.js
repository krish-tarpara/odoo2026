require('dotenv').config();
const mongoose = require('mongoose');
const connectDB = require('./config/db');

const Vehicle = require('./models/Vehicle');
const Driver = require('./models/Driver');
const Trip = require('./models/Trip');
const ServiceLog = require('./models/ServiceLog');
const FuelLog = require('./models/FuelLog');
const User = require('./models/User');

// ─── Helpers ─────────────────────────────────────────────────
const randInt = (min, max) => Math.floor(Math.random() * (max - min + 1)) + min;
const randItem = (arr) => arr[Math.floor(Math.random() * arr.length)];
const pastDate = (daysAgo) => { const d = new Date(); d.setDate(d.getDate() - daysAgo); return d; };
const futureDate = (days) => { const d = new Date(); d.setDate(d.getDate() + days); return d; };

// ─── SEED ─────────────────────────────────────────────────────
const seed = async () => {
    await connectDB();
    console.log('\n🌱 Clearing old data...');
    await Promise.all([
        Vehicle.deleteMany(), Driver.deleteMany(), Trip.deleteMany(),
        ServiceLog.deleteMany(), FuelLog.deleteMany(), User.deleteMany(),
    ]);

    // ══ 1. USERS ═════════════════════════════════════════════
    console.log('👤 Seeding users...');
    await User.create([
        { name: 'Aryan Mehta', email: 'manager@fleet.com', passwordHash: 'password123', role: 'Fleet Manager' },
        { name: 'Dev Patel', email: 'dispatcher@fleet.com', passwordHash: 'password123', role: 'Dispatcher' },
        { name: 'Sara Joshi', email: 'safety@fleet.com', passwordHash: 'password123', role: 'Safety Officer' },
        { name: 'Fin Kapoor', email: 'finance@fleet.com', passwordHash: 'password123', role: 'Financial Analyst' },
    ]);
    console.log('  ✅ 4 users inserted');

    // ══ 2. VEHICLES ══════════════════════════════════════════
    console.log('🚛 Seeding vehicles...');
    const vehicleData = [
        // Trucks (heavy haulage)
        { name: 'Thunder Hauler', model: 'Tata Prima 4028.S', licensePlate: 'GJ01AB1234', vehicleType: 'Truck', maxCapacityKg: 20000, odometer: 87400, status: 'Active', region: 'North', acquisitionCost: 2500000, year: 2021, fuelType: 'Diesel' },
        { name: 'Iron Titan', model: 'Ashok Leyland 3518', licensePlate: 'MH02BC2345', vehicleType: 'Truck', maxCapacityKg: 35000, odometer: 124500, status: 'On Trip', region: 'West', acquisitionCost: 3800000, year: 2020, fuelType: 'Diesel' },
        { name: 'Cargo King', model: 'Ashok Leyland Boss 3116', licensePlate: 'DL04GH3456', vehicleType: 'Truck', maxCapacityKg: 31000, odometer: 56200, status: 'In Shop', region: 'East', acquisitionCost: 3200000, year: 2020, fuelType: 'Diesel' },
        { name: 'Desert Runner', model: 'Tata Signa 3718', licensePlate: 'RJ07KL4567', vehicleType: 'Truck', maxCapacityKg: 37000, odometer: 42100, status: 'Active', region: 'West', acquisitionCost: 4100000, year: 2022, fuelType: 'Diesel' },
        { name: 'Mountain Beast', model: 'BharatBenz 3528R', licensePlate: 'HP08MN5678', vehicleType: 'Truck', maxCapacityKg: 27000, odometer: 98700, status: 'Active', region: 'North', acquisitionCost: 2900000, year: 2019, fuelType: 'Diesel' },
        { name: 'Night Cruiser', model: 'Eicher Pro 6031', licensePlate: 'UP09OP6789', vehicleType: 'Truck', maxCapacityKg: 11000, odometer: 65300, status: 'Retired', region: 'North', acquisitionCost: 1800000, year: 2018, fuelType: 'Diesel' },
        // Vans
        { name: 'Swift Delivery', model: 'Mahindra Bolero Pickup', licensePlate: 'KA10PQ7890', vehicleType: 'Van', maxCapacityKg: 1500, odometer: 32100, status: 'Active', region: 'South', acquisitionCost: 850000, year: 2022, fuelType: 'Diesel' },
        { name: 'Express Van', model: 'Force Traveller 3350', licensePlate: 'TN11RS8901', vehicleType: 'Van', maxCapacityKg: 2500, odometer: 28400, status: 'On Trip', region: 'South', acquisitionCost: 1100000, year: 2022, fuelType: 'Diesel' },
        { name: 'Green Carrier', model: 'Tata Ace EV', licensePlate: 'AP12TU9012', vehicleType: 'Van', maxCapacityKg: 750, odometer: 8900, status: 'Active', region: 'South', acquisitionCost: 650000, year: 2024, fuelType: 'Electric' },
        { name: 'City Hopper', model: 'Maruti Super Carry', licensePlate: 'TS13VW0123', vehicleType: 'Van', maxCapacityKg: 625, odometer: 17500, status: 'Active', region: 'South', acquisitionCost: 520000, year: 2023, fuelType: 'CNG' },
        { name: 'Mini Express', model: 'Mahindra Jeeto', licensePlate: 'GJ14XY1234', vehicleType: 'Van', maxCapacityKg: 550, odometer: 22400, status: 'In Shop', region: 'West', acquisitionCost: 480000, year: 2022, fuelType: 'Diesel' },
        // Bikes
        { name: 'City Runner', model: 'Honda Activa 6G', licensePlate: 'KA15ZA2345', vehicleType: 'Bike', maxCapacityKg: 100, odometer: 12500, status: 'Active', region: 'South', acquisitionCost: 80000, year: 2023, fuelType: 'Petrol' },
        { name: 'Flash Rider', model: 'TVS Apache RTR 200', licensePlate: 'MH16AB3456', vehicleType: 'Bike', maxCapacityKg: 50, odometer: 8700, status: 'On Trip', region: 'West', acquisitionCost: 135000, year: 2023, fuelType: 'Petrol' },
        { name: 'Speed Courier', model: 'Bajaj Pulsar 150', licensePlate: 'DL17BC4567', vehicleType: 'Bike', maxCapacityKg: 60, odometer: 24500, status: 'Active', region: 'North', acquisitionCost: 98000, year: 2022, fuelType: 'Petrol' },
        { name: 'Night Patrol', model: 'Royal Enfield Meteor 350', licensePlate: 'UP18CD5678', vehicleType: 'Bike', maxCapacityKg: 80, odometer: 5800, status: 'Active', region: 'North', acquisitionCost: 195000, year: 2024, fuelType: 'Petrol' },
    ];
    const vehicles = await Vehicle.insertMany(vehicleData);
    console.log(`  ✅ ${vehicles.length} vehicles inserted`);

    // ══ 3. DRIVERS ═══════════════════════════════════════════
    console.log('👨‍✈️  Seeding drivers...');
    const driverData = [
        { name: 'Rajesh Kumar', phone: '9876543210', email: 'rajesh@fleet.com', licenseNo: 'DL-1420111123456', licenseExpiry: futureDate(480), status: 'On Duty', safetyScore: 92, tripCount: 145, completedTrips: 140, joinDate: pastDate(1800) },
        { name: 'Priya Sharma', phone: '9765432109', email: 'priya@fleet.com', licenseNo: 'MH-0120219876543', licenseExpiry: futureDate(310), status: 'Off Duty', safetyScore: 88, tripCount: 98, completedTrips: 95, joinDate: pastDate(1200) },
        { name: 'Mohammed Ali', phone: '9654321098', email: 'mohammed@fleet.com', licenseNo: 'KA-0320205556667', licenseExpiry: futureDate(22), status: 'On Duty', safetyScore: 76, tripCount: 210, completedTrips: 198, joinDate: pastDate(2500) },
        { name: 'Sunita Patel', phone: '9543210987', email: 'sunita@fleet.com', licenseNo: 'GJ-0220221122334', licenseExpiry: pastDate(60), status: 'Suspended', safetyScore: 45, tripCount: 67, completedTrips: 60, joinDate: pastDate(900) },
        { name: 'Arjun Singh', phone: '9432109876', email: 'arjun@fleet.com', licenseNo: 'RJ-1120189988776', licenseExpiry: futureDate(700), status: 'Off Duty', safetyScore: 97, tripCount: 180, completedTrips: 178, joinDate: pastDate(2900) },
        { name: 'Deepika Nair', phone: '9321098765', email: 'deepika@fleet.com', licenseNo: 'KL-0520217766554', licenseExpiry: futureDate(18), status: 'On Duty', safetyScore: 83, tripCount: 130, completedTrips: 121, joinDate: pastDate(1100) },
        { name: 'Vikram Bose', phone: '9210987654', email: 'vikram@fleet.com', licenseNo: 'WB-0820193344556', licenseExpiry: futureDate(540), status: 'Off Duty', safetyScore: 79, tripCount: 95, completedTrips: 89, joinDate: pastDate(1600) },
        { name: 'Neha Gupta', phone: '9109876543', email: 'neha@fleet.com', licenseNo: 'UP-0420215678901', licenseExpiry: futureDate(200), status: 'On Duty', safetyScore: 94, tripCount: 220, completedTrips: 215, joinDate: pastDate(3000) },
        { name: 'Suresh Yadav', phone: '9998765432', email: 'suresh@fleet.com', licenseNo: 'MP-1020201234509', licenseExpiry: pastDate(15), status: 'Off Duty', safetyScore: 60, tripCount: 55, completedTrips: 48, joinDate: pastDate(700) },
        { name: 'Kavya Reddy', phone: '9887654321', email: 'kavya@fleet.com', licenseNo: 'AP-0620219090123', licenseExpiry: futureDate(890), status: 'On Duty', safetyScore: 98, tripCount: 310, completedTrips: 307, joinDate: pastDate(3500) },
        // ── Additional Indian drivers (Phase 9 — richer test coverage) ──────
        { name: 'Harpreet Singh', phone: '9776543210', email: 'harpreet@fleet.com', licenseNo: 'PB-0920231122009', licenseExpiry: futureDate(1200), status: 'On Duty', safetyScore: 99, tripCount: 420, completedTrips: 419, address: '14, GTB Nagar, Amritsar, Punjab', joinDate: pastDate(4500) },
        { name: 'Meena Iyer', phone: '9665432101', email: 'meena@fleet.com', licenseNo: 'TN-0420228876543', licenseExpiry: futureDate(12), status: 'Off Duty', safetyScore: 71, tripCount: 88, completedTrips: 79, address: '7C, Anna Nagar, Chennai, Tamil Nadu', joinDate: pastDate(600) },
        { name: 'Abdul Karim', phone: '9554321012', email: 'karim@fleet.com', licenseNo: 'UP-1120203456789', licenseExpiry: pastDate(8), status: 'Suspended', safetyScore: 38, tripCount: 42, completedTrips: 33, address: '223, Civil Lines, Lucknow, Uttar Pradesh', joinDate: pastDate(400), notes: 'Suspended after accident report — pending review.' },
        { name: 'Pooja Venkatesh', phone: '9443210123', email: 'pooja@fleet.com', licenseNo: 'KA-0320241231456', licenseExpiry: futureDate(1460), status: 'Off Duty', safetyScore: 95, tripCount: 18, completedTrips: 18, address: '5, Indiranagar, Bengaluru, Karnataka', joinDate: pastDate(45) },
        { name: 'Ramakrishna Pillai', phone: '9332109234', email: 'ramakrishna@fleet.com', licenseNo: 'KL-0120196543210', licenseExpiry: futureDate(440), status: 'On Duty', safetyScore: 85, tripCount: 275, completedTrips: 265, address: '88, MG Road, Thrissur, Kerala', joinDate: pastDate(2200) },
    ];
    const drivers = await Driver.insertMany(driverData);
    console.log(`  ✅ ${drivers.length} drivers inserted`);

    // Active vehicles and valid drivers for trip assignment
    const activeVehicles = vehicles.filter(v => !['Retired', 'In Shop'].includes(v.status));
    const validDrivers = drivers.filter(d => d.status !== 'Suspended' && d.licenseExpiry > new Date());

    // ══ 4. TRIPS ═════════════════════════════════════════════
    console.log('🗺️  Seeding trips...');

    const origins = ['Mumbai Warehouse', 'Delhi Hub', 'Bangalore Depot', 'Chennai Terminal', 'Hyderabad Gate', 'Pune Yard', 'Jaipur Facility', 'Ahmedabad Main', 'Surat Gate', 'Kolkata Dock'];
    const destinations = ['Surat Distribution', 'Kolkata Port', 'Indore Centre', 'Lucknow Store', 'Nagpur Transit', 'Coimbatore Plant', 'Vadodara Hub', 'Kochi Depot', 'Patna Hub', 'Bhopal Store'];
    const cargos = ['Electronic Goods', 'Textile Rolls', 'Auto Parts', 'FMCG Packages', 'Industrial Steel', 'Cement Bags', 'Medical Supplies', 'Food Grains', 'Pharma Boxes', 'Cold Storage Items', 'Construction Materials', 'Agricultural Produce'];

    const tripRecords = [];

    // Helper: compute cost per km based on fuel type and vehicle class
    const costPerKm = (veh) => {
        if (veh.fuelType === 'Electric') return 1.5;
        if (veh.vehicleType === 'Truck') return randInt(40, 55) / 10;
        if (veh.vehicleType === 'Van') return randInt(22, 32) / 10;
        return randInt(12, 18) / 10; // Bike
    };

    // Build trips with CONTROLLED status distribution:
    // 25 Completed, 8 Dispatched, 10 Draft, 7 Cancelled = 50 total
    const tripPlan = [
        ...Array(25).fill('Completed'),
        ...Array(8).fill('Dispatched'),
        ...Array(10).fill('Draft'),
        ...Array(7).fill('Cancelled'),
    ];

    for (let i = 0; i < tripPlan.length; i++) {
        const statusStr = tripPlan[i];
        const veh = randItem(activeVehicles);
        const drv = randItem(validDrivers);

        const isHistory = ['Completed', 'Cancelled'].includes(statusStr);
        const daysOffset = isHistory ? randInt(5, 120) : randInt(0, 3);
        const sched = isHistory ? pastDate(daysOffset) : (statusStr === 'Dispatched' ? pastDate(randInt(1, 5)) : futureDate(randInt(1, 14)));
        const comp = statusStr === 'Completed' ? new Date(sched.getTime() + randInt(4, 30) * 3600000) : null;

        const maxCargo = Math.floor(veh.maxCapacityKg * 0.88);
        const minCargo = Math.max(50, Math.floor(veh.maxCapacityKg * 0.20));
        const cargoWeight = randInt(minCargo, maxCargo);

        const dist = randInt(80, 950);
        const cpk = costPerKm(veh);
        const fuelCost = Math.round(dist * cpk);
        const revenue = Math.round(fuelCost * (randInt(14, 32) / 10));
        const notes = i % 6 === 0 ? 'Priority shipment — handle with care' : (i % 9 === 0 ? 'Fragile goods — low speed required' : '');

        tripRecords.push({
            vehicle: veh._id,
            driver: drv._id,
            origin: randItem(origins),
            destination: randItem(destinations),
            cargoWeight,
            cargoDescription: randItem(cargos),
            status: statusStr,
            scheduledDate: sched,
            completedDate: comp,
            distanceKm: dist,
            fuelCost,
            revenue,
            notes,
        });
    }

    const trips = await Trip.insertMany(tripRecords);
    console.log(`  ✅ ${trips.length} trips inserted (25 Completed, 8 Dispatched, 10 Draft, 7 Cancelled)`);

    // ══ 5. SERVICE LOGS ══════════════════════════════════════
    console.log('🔧 Seeding service logs...');
    const serviceTypes = ['Oil Change', 'Tire Replacement', 'Brake Service', 'Engine Repair', 'Electrical', 'Body Repair', 'General Inspection', 'Other'];
    const serviceCenters = ['AutoFix Garage Mumbai', 'SpeedWrench Delhi', 'TruckCare Bangalore', 'QuickFix Chennai', 'WheelPro Hyderabad'];
    const mechanics = ['Ramesh K.', 'Ajay S.', 'Pradeep V.', 'Santosh M.', 'Bharat N.'];

    const serviceRecords = [];
    for (let i = 0; i < 30; i++) {
        const veh = randItem(vehicles);
        const svcType = randItem(serviceTypes);
        const serviceDate = pastDate(randInt(1, 180));
        const isCompleted = i < 24;
        serviceRecords.push({
            vehicle: veh._id,
            serviceType: svcType,
            description: `${svcType} performed — ${i % 3 === 0 ? 'scheduled maintenance' : 'breakdown repair'}.`,
            cost: randInt(1500, 95000),
            serviceDate,
            completedDate: isCompleted ? new Date(serviceDate.getTime() + randInt(1, 7) * 86400000) : null,
            mechanic: randItem(mechanics),
            serviceCenter: randItem(serviceCenters),
            isCompleted,
            odometerAtService: Math.max(veh.odometer - randInt(0, 6000), 0),
            notes: i % 4 === 0 ? 'Replacement parts imported. Warranty: 6 months.' : '',
        });
    }
    await ServiceLog.insertMany(serviceRecords);
    console.log(`  ✅ ${serviceRecords.length} service logs inserted`);

    // ══ 6. FUEL LOGS ═════════════════════════════════════════
    console.log('⛽ Seeding fuel logs...');
    const stations = ['Indian Oil - NH48', 'HP Petrol Pump GJ', 'BPCL Highway Bunk', 'Reliance Fuel MH', 'Nayara Energy UP', 'Shell Station Pune', 'Essar Fuel Surat'];
    const fuelRecords = [];

    for (let i = 0; i < 70; i++) {
        const veh = randItem(vehicles.filter(v => v.fuelType !== 'Electric'));
        const drv = randItem(drivers);
        const fuelDate = pastDate(randInt(1, 200));

        const liters = veh.vehicleType === 'Truck' ? randInt(80, 300) : veh.vehicleType === 'Van' ? randInt(20, 80) : randInt(5, 20);
        const pricePerL = veh.fuelType === 'CNG' ? randInt(75, 90) : veh.fuelType === 'Petrol' ? randInt(100, 115) : randInt(88, 100);
        const totalCost = Math.round(liters * pricePerL);
        const kmPL = veh.vehicleType === 'Truck' ? randInt(35, 55) / 10 : veh.vehicleType === 'Van' ? randInt(90, 150) / 10 : randInt(200, 400) / 10;
        const kmDriven = Math.round(liters * kmPL);

        fuelRecords.push({
            vehicle: veh._id,
            driver: drv._id,
            liters,
            costPerLiter: pricePerL,
            totalCost,
            fuelDate,
            odometer: Math.max(veh.odometer - randInt(0, 10000) + i * 300, 0),
            kmDriven,
            fuelStation: randItem(stations),
            notes: i % 7 === 0 ? 'Full tank filled before long haul.' : '',
        });
    }
    await FuelLog.insertMany(fuelRecords);
    console.log(`  ✅ ${fuelRecords.length} fuel logs inserted`);

    // ══ 7. EXTRA ANALYTICS SEED DATA (Phase 10) ═════════════════
    // 36 fuel logs spread evenly across 12 months (3 per month)
    // + 24 completed trips spread across 12 months (2 per month)
    // Ensures time-series charts have a full year of monthly data points.
    console.log('📊 Seeding analytics time-series data...');

    const monthlyFuelExtra = [];
    const monthlyTripExtra = [];

    for (let month = 0; month < 12; month++) {
        const monthDate = (dayOffset) => {
            const d = new Date();
            d.setMonth(d.getMonth() - (11 - month));
            d.setDate(Math.min(dayOffset, 28));
            return d;
        };

        // 3 fuel logs per month
        for (let j = 0; j < 3; j++) {
            const veh = randItem(vehicles.filter(v => v.fuelType !== 'Electric'));
            const drv = randItem(drivers);
            const liters = veh.vehicleType === 'Truck' ? randInt(100, 280) : veh.vehicleType === 'Van' ? randInt(25, 75) : randInt(8, 18);
            const pricePerL = veh.fuelType === 'CNG' ? randInt(75, 90) : veh.fuelType === 'Petrol' ? randInt(100, 115) : randInt(88, 100);
            const totalCost = Math.round(liters * pricePerL);
            const kmPL = veh.vehicleType === 'Truck' ? randInt(35, 60) / 10 : veh.vehicleType === 'Van' ? randInt(90, 160) / 10 : randInt(200, 400) / 10;
            monthlyFuelExtra.push({
                vehicle: veh._id,
                driver: drv._id,
                liters,
                costPerLiter: pricePerL,
                totalCost,
                fuelDate: monthDate(j * 8 + 3),
                odometer: Math.max(veh.odometer - randInt(0, 5000), 0),
                kmDriven: Math.round(liters * kmPL),
                fuelStation: randItem(stations),
                notes: '',
            });
        }

        // 2 completed trips per month
        for (let j = 0; j < 2; j++) {
            const veh = randItem(activeVehicles);
            const drv = randItem(validDrivers);
            const dist = randInt(120, 800);
            const cpk = costPerKm(veh);
            const fuelCostT = Math.round(dist * cpk);
            const revenue = Math.round(fuelCostT * (randInt(15, 28) / 10));
            const schedDate = monthDate(j * 10 + 2);
            const compDate = new Date(schedDate.getTime() + randInt(6, 24) * 3600000);
            monthlyTripExtra.push({
                vehicle: veh._id,
                driver: drv._id,
                origin: randItem(origins),
                destination: randItem(destinations),
                cargoWeight: randInt(Math.max(50, Math.floor(veh.maxCapacityKg * 0.2)), Math.floor(veh.maxCapacityKg * 0.9)),
                cargoDescription: randItem(cargos),
                status: 'Completed',
                scheduledDate: schedDate,
                completedDate: compDate,
                distanceKm: dist,
                fuelCost: fuelCostT,
                revenue,
                notes: '',
            });
        }
    }

    await FuelLog.insertMany(monthlyFuelExtra);
    await Trip.insertMany(monthlyTripExtra);
    console.log(`  ✅ ${monthlyFuelExtra.length} extra fuel logs + ${monthlyTripExtra.length} extra completed trips (12-month spread)`);

    // ── Summary ───────────────────────────────────────────────
    const allTripRecs = [...tripRecords, ...monthlyTripExtra];
    const totalRev = allTripRecs.filter(t => t.status === 'Completed').reduce((s, t) => s + t.revenue, 0);
    const totalFuel = allTripRecs.filter(t => t.status === 'Completed').reduce((s, t) => s + t.fuelCost, 0);

    console.log('\n╔══════════════════════════════════════════════╗');
    console.log('║   🎉  Database Seeded Successfully!         ║');
    console.log('╠══════════════════════════════════════════════╣');
    console.log(`║  Vehicles    :  ${vehicles.length} (6 Trucks, 5 Vans, 4 Bikes)  ║`);
    console.log(`║  Drivers     :  ${drivers.length} (incl. 5 new Indian drivers)   ║`);
    console.log(`║  Trips       :  ${trips.length + monthlyTripExtra.length} (25✓ 8▶ 10✏ 7✕ +${monthlyTripExtra.length}analytics) ║`);
    console.log(`║  Service Logs:  ${serviceRecords.length}                              ║`);
    console.log(`║  Fuel Logs   :  ${fuelRecords.length}                              ║`);
    console.log('╠══════════════════════════════════════════════╣');
    console.log(`║  Revenue (completed):  ₹${(totalRev / 100000).toFixed(1)}L          ║`);
    console.log(`║  Fuel Cost  (compl.):  ₹${(totalFuel / 100000).toFixed(1)}L          ║`);
    console.log(`║  Net Profit          :  ₹${((totalRev - totalFuel) / 100000).toFixed(1)}L          ║`);
    console.log('╠══════════════════════════════════════════════╣');
    console.log('║  Login credentials:                          ║');
    console.log('║  manager@fleet.com    / password123          ║');
    console.log('║  dispatcher@fleet.com / password123          ║');
    console.log('║  safety@fleet.com     / password123          ║');
    console.log('║  finance@fleet.com    / password123          ║');
    console.log('╚══════════════════════════════════════════════╝\n');

    mongoose.connection.close();
};

seed().catch(err => {
    console.error('❌ Seed failed:', err.message);
    console.error(err.stack);
    process.exit(1);
});
