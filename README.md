# FleetCommand

> A full-stack fleet management web application built to manage vehicles, drivers, trips, fuel expenses, maintenance records, and operational analytics from a single web dashboard.

Designed for **logistics teams**, **fleet managers**, **dispatchers**, **safety officers**, and **finance teams**.

---

## 📌 Overview

FleetCommand helps organizations track their fleet operations in real time. It provides a role-based system so each team member only sees what they need, while management gets a complete operational view.

---

## 🚀 Features

### 🔐 Authentication & Roles

- Secure login with JWT authentication
- Role-based access control (RBAC)
- Supported roles:
  - Fleet Manager
  - Dispatcher
  - Safety Officer
  - Financial Analyst

### 🚚 Fleet Management

- Vehicle registry (add, edit, retire vehicles)
- Driver management with license expiry and safety scores
- Trip lifecycle management: `Draft → Dispatched → Completed → Cancelled`
- Automatic vehicle status updates (Active, On Trip, In Shop)

### ⛽ Fuel & Maintenance

- Fuel logs with automatic cost calculation
- Maintenance and service logs
- Vehicles automatically marked **In Shop** during service

### 📊 Dashboard & Analytics

- Real-time KPIs
- Revenue vs cost analysis
- Fuel efficiency tracking
- Trip performance metrics
- CSV export for reports

---

## 🧱 Tech Stack

| Layer    | Technologies                                      |
|----------|---------------------------------------------------|
| Frontend | HTML5, CSS3, Vanilla JavaScript, Chart.js         |
| Backend  | Node.js, Express.js, MongoDB (Mongoose), JWT, bcrypt |

---

## 📂 Project Structure

```
project-root/
│
├── server/
│   ├── server.js
│   ├── package.json
│   ├── .env
│   ├── config/
│   │   └── db.js
│   ├── models/
│   │   ├── Vehicle.js
│   │   ├── Driver.js
│   │   ├── Trip.js
│   │   ├── FuelLog.js
│   │   ├── ServiceLog.js
│   │   └── User.js
│   └── routes/
│       ├── vehicles.routes.js
│       ├── drivers.routes.js
│       ├── trips.routes.js
│       ├── logs.routes.js
│       └── auth.routes.js
│
└── public/
    ├── pages/
    │   ├── login.html
    │   ├── dashboard.html
    │   ├── vehicles.html
    │   ├── drivers.html
    │   ├── trips.html
    │   ├── fuel.html
    │   ├── maintenance.html
    │   └── analytics.html
    ├── css/
    ├── js/
    └── global.css
```

---

## ⚙️ Installation & Setup

### 1. Clone the Repository

```bash
git clone https://github.com/your-username/fleetcommand.git
cd fleetcommand
```

### 2. Install Dependencies

```bash
cd server
npm install
```

### 3. Environment Variables

Create a `.env` file inside the `server` folder:

```env
PORT=5000
MONGO_URI=mongodb://localhost:27017/fleetcommand
JWT_SECRET=your_secret_key
```

### 4. Run the Project

```bash
npm run dev
```

Open in browser:

```
http://localhost:5000/pages/login.html
```

---

## 🔌 API Overview

**Base URL:**

```
http://localhost:5000/api
```

**Example Endpoints:**

| Method | Endpoint                        | Description          |
|--------|---------------------------------|----------------------|
| POST   | `/api/auth/login`               | User login           |
| GET    | `/api/vehicles`                 | List all vehicles    |
| GET    | `/api/drivers`                  | List all drivers     |
| GET    | `/api/trips`                    | List all trips       |
| GET    | `/api/logs/fuel`                | Fuel logs            |
| GET    | `/api/logs/analytics/summary`   | Analytics summary    |

All protected routes require:

```
Authorization: Bearer <JWT_TOKEN>
```

---

## 👥 User Roles

| Role               | Access                          |
|--------------------|---------------------------------|
| Fleet Manager      | Full system access              |
| Dispatcher         | Trips and assignments           |
| Safety Officer     | Drivers and safety              |
| Financial Analyst  | Fuel, maintenance, analytics    |

---

## 📝 Notes

- MongoDB must be running before starting the server.
- Do **not** commit your `.env` file to GitHub.
- Update the API base URL in `public/js/api.js` if deploying.

---

## 🌍 Deployment

- **Backend:** Render, Railway, VPS, or similar
- **Frontend:** Served by Express or any static host
- Set environment variables on the hosting platform

---

## 🔮 Future Improvements

- Admin panel for managing users
- File uploads for documents
- Map integration for trips
- PDF report export

---

## 📄 License

This project is intended for learning and internal use.
You are free to extend and adapt it for your own needs.
