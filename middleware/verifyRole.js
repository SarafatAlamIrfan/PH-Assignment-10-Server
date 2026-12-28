// allow only the given roles, use after verifyToken
// example: verifyRole("founder") or verifyRole("admin")
function verifyRole(...roles) {
  return (req, res, next) => {
    if (!req.user || !roles.includes(req.user.role)) {
      return res.status(403).send({ message: "Forbidden access" });
    }
    next();
  };
}

module.exports = verifyRole;
