const express = require("express");
const jwt = require("jsonwebtoken");
const { ObjectId } = require("mongodb");
const { collections } = require("../config/db");
const verifyToken = require("../middleware/verifyToken");

const router = express.Router();

const cookieOptions = {
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "lax",
  maxAge: 7 * 24 * 60 * 60 * 1000, // 7 days
};

// read the Better Auth session token from the request cookies
function getSessionToken(req) {
  const value =
    req.cookies["__Secure-better-auth.session_token"] ||
    req.cookies["better-auth.session_token"];
  // cookie value looks like "token.signature"
  return value ? value.split(".")[0] : null;
}

// create a JWT for the logged in user and store it in an httpOnly cookie
router.post("/jwt", async (req, res) => {
  const sessionToken = getSessionToken(req);
  if (!sessionToken) {
    return res.status(401).send({ message: "Please login first" });
  }

  const session = await collections.sessions.findOne({ token: sessionToken });
  if (!session || new Date(session.expiresAt) < new Date()) {
    return res.status(401).send({ message: "Session expired, please login again" });
  }

  const user = await collections.users.findOne({ _id: new ObjectId(session.userId) });
  if (!user) {
    return res.status(401).send({ message: "User not found" });
  }
  if (user.isBlocked) {
    return res.status(403).send({ message: "Your account has been blocked" });
  }

  const token = jwt.sign(
    { email: user.email, role: user.role || "collaborator" },
    process.env.JWT_SECRET,
    { expiresIn: "7d" }
  );

  res.cookie("token", token, cookieOptions).send({ success: true });
});

// remove the JWT cookie
router.post("/logout", (req, res) => {
  res.clearCookie("token", { ...cookieOptions, maxAge: 0 }).send({ success: true });
});

// current user from the database
router.get("/me", verifyToken, (req, res) => {
  res.send(req.user);
});

module.exports = router;
