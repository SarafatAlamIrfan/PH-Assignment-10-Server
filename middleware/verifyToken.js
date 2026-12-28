const jwt = require("jsonwebtoken");
const { ObjectId } = require("mongodb");
const { collections } = require("../config/db");

// check the JWT from the httpOnly cookie
// then load the latest user data (role, blocked, premium) from the database
async function verifyToken(req, res, next) {
  const token = req.cookies?.token;
  if (!token) {
    return res.status(401).send({ message: "Unauthorized access" });
  }

  let decoded;
  try {
    decoded = jwt.verify(token, process.env.JWT_SECRET);
  } catch (error) {
    return res.status(401).send({ message: "Unauthorized access" });
  }

  const user = await collections.users.findOne({ email: decoded.email });
  if (!user) {
    return res.status(401).send({ message: "Unauthorized access" });
  }
  if (user.isBlocked) {
    return res.status(403).send({ message: "Your account has been blocked" });
  }

  req.user = {
    id: user._id.toString(),
    _id: new ObjectId(user._id),
    name: user.name,
    email: user.email,
    image: user.image,
    role: user.role || "collaborator",
    isPremium: !!user.isPremium,
  };
  next();
}

module.exports = verifyToken;
