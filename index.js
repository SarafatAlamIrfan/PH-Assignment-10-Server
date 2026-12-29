const express = require("express");
const cors = require("cors");
const cookieParser = require("cookie-parser");
require("dotenv").config();

const { connectDB } = require("./config/db");
const authRoutes = require("./routes/auth");
const startupRoutes = require("./routes/startups");
const opportunityRoutes = require("./routes/opportunities");
const applicationRoutes = require("./routes/applications");
const { router: statsRoutes } = require("./routes/stats");
const adminRoutes = require("./routes/admin");
const paymentRoutes = require("./routes/payments");
const bookmarkRoutes = require("./routes/bookmarks");
const notificationRoutes = require("./routes/notifications");

const app = express();
const port = process.env.PORT || 5000;

// middleware
app.use(
  cors({
    origin: process.env.CLIENT_URL || "http://localhost:3000",
    credentials: true,
  })
);
app.use(express.json());
app.use(cookieParser());

// make sure MongoDB is connected before every request
app.use(async (req, res, next) => {
  try {
    await connectDB();
    next();
  } catch (error) {
    console.error("MongoDB connection error:", error.message);
    res.status(500).send({ message: "Database connection failed" });
  }
});

app.get("/", (req, res) => {
  res.send({ message: "StartupForge server is running" });
});

// routes
app.use(authRoutes);
app.use(startupRoutes);
app.use(opportunityRoutes);
app.use(applicationRoutes);
app.use(statsRoutes);
app.use(adminRoutes);
app.use(paymentRoutes);
app.use(bookmarkRoutes);
app.use(notificationRoutes);

// unknown routes
app.use((req, res) => {
  res.status(404).send({ message: "Route not found" });
});

// error handler - express 5 sends async errors here
app.use((err, req, res, next) => {
  console.error(err);
  res.status(err.status || 500).send({ message: err.message || "Something went wrong" });
});

// run locally (Vercel uses the exported app)
if (!process.env.VERCEL) {
  app.listen(port, () => {
    console.log(`StartupForge server is running on port ${port}`);
  });
}

module.exports = app;
