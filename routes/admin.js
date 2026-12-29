const express = require("express");
const { collections } = require("../config/db");
const verifyToken = require("../middleware/verifyToken");
const verifyRole = require("../middleware/verifyRole");
const { toObjectId, getPagination, escapeRegex, notify } = require("../utils/helpers");
const { lastSixMonths } = require("./stats");

const router = express.Router();
const { users, sessions, startups, opportunities, applications, payments, bookmarks } = collections;

// every admin route needs a valid token and the admin role
router.use("/admin", verifyToken, verifyRole("admin"));

// overview numbers and chart data
router.get("/admin/stats", async (req, res) => {
  const [allUsers, allStartups, totalOpportunities, paid] = await Promise.all([
    users.find().project({ role: 1, createdAt: 1 }).toArray(),
    startups.find().project({ status: 1 }).toArray(),
    opportunities.countDocuments(),
    payments.find({ payment_status: "paid" }).toArray(),
  ]);

  const count = (list, key, value) => list.filter((item) => item[key] === value).length;

  // revenue for the last 6 months
  const revenue = lastSixMonths([]).map((m) => ({ ...m, amount: 0 }));
  paid.forEach((p) => {
    const d = new Date(p.paid_at);
    const label = d.toLocaleString("en-US", { month: "short" });
    const isRecent = Date.now() - d.getTime() < 183 * 24 * 60 * 60 * 1000;
    const item = revenue.find((m) => m.month === label);
    if (item && isRecent) item.amount += p.amount;
  });

  res.send({
    totalUsers: allUsers.length,
    totalStartups: allStartups.length,
    totalOpportunities,
    totalRevenue: paid.reduce((sum, p) => sum + p.amount, 0),
    usersByRole: {
      founder: count(allUsers, "role", "founder"),
      collaborator: count(allUsers, "role", "collaborator"),
      admin: count(allUsers, "role", "admin"),
    },
    startupsByStatus: {
      approved: count(allStartups, "status", "approved"),
      pending: count(allStartups, "status", "pending"),
      rejected: count(allStartups, "status", "rejected"),
    },
    signups: lastSixMonths(allUsers.map((u) => u.createdAt)),
    revenue: revenue.map(({ month, amount }) => ({ month, amount })),
  });
});

// ---------- users ----------

router.get("/admin/users", async (req, res) => {
  const { page, limit, skip } = getPagination(req.query, 10);
  const query = {};
  if (req.query.search) {
    const regex = { $regex: escapeRegex(req.query.search), $options: "i" };
    query.$or = [{ name: regex }, { email: regex }];
  }
  if (req.query.role) query.role = req.query.role;

  const [items, total] = await Promise.all([
    users
      .find(query)
      .project({ name: 1, email: 1, image: 1, role: 1, isBlocked: 1, isPremium: 1, createdAt: 1 })
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .toArray(),
    users.countDocuments(query),
  ]);

  res.send({ users: items, total, page, totalPages: Math.ceil(total / limit) });
});

// block or unblock a user
router.patch("/admin/users/:id/block", async (req, res) => {
  const id = toObjectId(req.params.id);
  const user = id && (await users.findOne({ _id: id }));
  if (!user) {
    return res.status(404).send({ message: "User not found" });
  }
  if (user.role === "admin") {
    return res.status(400).send({ message: "Admins cannot be blocked" });
  }

  const isBlocked = !!req.body.isBlocked;
  await users.updateOne({ _id: id }, { $set: { isBlocked } });

  // log the blocked user out from every device
  if (isBlocked) {
    await sessions.deleteMany({ userId: { $in: [id, req.params.id] } });
  }
  res.send({ success: true, isBlocked });
});

// ---------- startups ----------

router.get("/admin/startups", async (req, res) => {
  const { page, limit, skip } = getPagination(req.query, 10);
  const query = {};
  if (req.query.status) query.status = req.query.status;
  if (req.query.search) {
    query.startup_name = { $regex: escapeRegex(req.query.search), $options: "i" };
  }

  const [items, total] = await Promise.all([
    startups.find(query).sort({ created_at: -1 }).skip(skip).limit(limit).toArray(),
    startups.countDocuments(query),
  ]);
  res.send({ startups: items, total, page, totalPages: Math.ceil(total / limit) });
});

// approve or reject a startup
router.patch("/admin/startups/:id/status", async (req, res) => {
  const { status } = req.body;
  if (!["approved", "rejected", "pending"].includes(status)) {
    return res.status(400).send({ message: "Invalid status" });
  }

  const id = toObjectId(req.params.id);
  const startup = id && (await startups.findOne({ _id: id }));
  if (!startup) {
    return res.status(404).send({ message: "Startup not found" });
  }

  await startups.updateOne({ _id: id }, { $set: { status, reviewed_at: new Date() } });

  if (status !== "pending") {
    await notify(
      startup.founder_email,
      status === "approved" ? "Startup approved 🚀" : "Startup needs changes",
      status === "approved"
        ? `${startup.startup_name} is now live on StartupForge`
        : `${startup.startup_name} was not approved. Update the details and it will be reviewed again.`,
      "/dashboard/founder/startup"
    );
  }
  res.send({ success: true });
});

// remove a startup and everything related to it
router.delete("/admin/startups/:id", async (req, res) => {
  const id = toObjectId(req.params.id);
  const startup = id && (await startups.findOne({ _id: id }));
  if (!startup) {
    return res.status(404).send({ message: "Startup not found" });
  }

  await Promise.all([
    startups.deleteOne({ _id: id }),
    opportunities.deleteMany({ startup_id: req.params.id }),
    applications.deleteMany({ startup_id: req.params.id }),
    bookmarks.deleteMany({ startup_id: req.params.id }),
  ]);
  await notify(
    startup.founder_email,
    "Startup removed",
    `${startup.startup_name} was removed by an admin`,
    "/dashboard/founder/startup"
  );
  res.send({ success: true });
});

// ---------- transactions ----------

router.get("/admin/payments", async (req, res) => {
  const items = await payments.find().sort({ paid_at: -1 }).toArray();
  const total = items
    .filter((p) => p.payment_status === "paid")
    .reduce((sum, p) => sum + p.amount, 0);
  res.send({ payments: items, total });
});

module.exports = router;
