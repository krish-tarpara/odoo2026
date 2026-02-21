const mongoose = require('mongoose');

// Retry with exponential back-off (max 5 attempts).
// Does NOT call process.exit on failure — the Express server keeps serving.
const connectDB = async (attempt = 1) => {
  // Use MONGO_URL as-is; mongoose handles URL-encoded passwords (e.g. %23 → #)
  const mongoUrl = process.env.MONGO_URL || process.env.MONGODB_URI || '';

  if (!mongoUrl) {
    console.error('❌ No MONGO_URL found in .env');
    return;
  }

  try {
    const conn = await mongoose.connect(mongoUrl, {
      serverSelectionTimeoutMS: 8000,
    });
    console.log(`✅ MongoDB Connected: ${conn.connection.host}`);
  } catch (error) {
    console.error(`❌ MongoDB Connection Error (attempt ${attempt}): ${error.message}`);

    if (attempt < 5) {
      const delay = Math.min(3000 * attempt, 12000);
      console.log(`🔄 Retrying in ${delay / 1000}s…`);
      setTimeout(() => connectDB(attempt + 1), delay);
    } else {
      console.error('💥 Could not connect to MongoDB after 5 attempts.');
      console.error('   ➜  Whitelist this machine\'s IP in MongoDB Atlas → Network Access.');
      console.error('   ➜  HTTP server is still running — static files are being served.');
      // Do NOT call process.exit — keep Express alive to serve the frontend
    }
  }
};

module.exports = connectDB;
