const jwt = require("jsonwebtoken");

const JWT_SECRET = process.env.JWT_SECRET || "your-secret-key-change-in-prod";

const auth = (req, res, next) => {
  const token = req.cookies?.token || req.headers.authorization?.replace("Bearer ", "");
  if (!token) return res.status(401).json({ status: 0, msg: "Unauthorized" });
  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    req.user = decoded;
    next();
  } catch {
    res.status(401).json({ status: 0, msg: "Invalid or expired token" });
  }
};

const adminAuth = (req, res, next) => {
  if (req.user?.name !== "admin") return res.status(403).json({ status: 0, msg: "Admin only" });
  next();
};

module.exports = { auth, adminAuth, JWT_SECRET };
