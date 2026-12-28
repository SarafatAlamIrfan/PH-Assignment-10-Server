const express = require("express");
const cors = require("cors");
const cookieParser = require("cookie-parser");
require("dotenv").config();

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

app.get("/", (req, res) => {
  res.send({ message: "StartupForge server is running" });
});

// run locally (Vercel uses the exported app)
if (!process.env.VERCEL) {
  app.listen(port, () => {
    console.log(`StartupForge server is running on port ${port}`);
  });
}

module.exports = app;
