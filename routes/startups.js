const express = require("express");
const { collections } = require("../config/db");
const verifyToken = require("../middleware/verifyToken");
const verifyRole = require("../middleware/verifyRole");
const { toObjectId, getPagination, toList, escapeRegex } = require("../utils/helpers");

const router = express.Router();
const { startups, opportunities, applications, bookmarks, users } = collections;

// fields a founder is allowed to set
function pickStartupFields(body) {
  return {
    startup_name: body.startup_name?.trim(),
    logo: body.logo,
    industry: body.industry,
    description: body.description?.trim(),
    funding_stage: body.funding_stage,
    team_size_needed: Number(body.team_size_needed) || 1,
    location: body.location?.trim() || "",
    website: body.website?.trim() || "",
  };
}

// ---------- public ----------

// all approved startups with search, industry filter and pagination
router.get("/startups", async (req, res) => {
  const { page, limit, skip } = getPagination(req.query, 9);
  const query = { status: "approved" };

  if (req.query.search) {
    query.startup_name = { $regex: escapeRegex(req.query.search), $options: "i" };
  }
  const industries = toList(req.query.industry);
  if (industries.length) {
    query.industry = { $in: industries };
  }

  const [items, total] = await Promise.all([
    startups.find(query).sort({ created_at: -1 }).skip(skip).limit(limit).toArray(),
    startups.countDocuments(query),
  ]);

  // number of open roles for every startup
  const ids = items.map((s) => s._id.toString());
  const counts = await opportunities
    .aggregate([
      { $match: { startup_id: { $in: ids } } },
      { $group: { _id: "$startup_id", count: { $sum: 1 } } },
    ])
    .toArray();
  const countMap = Object.fromEntries(counts.map((c) => [c._id, c.count]));

  res.send({
    startups: items.map((s) => ({ ...s, open_roles: countMap[s._id.toString()] || 0 })),
    total,
    page,
    totalPages: Math.ceil(total / limit),
  });
});

// single approved startup with its opportunities
router.get("/startups/:id", async (req, res) => {
  const id = toObjectId(req.params.id);
  const startup = id && (await startups.findOne({ _id: id, status: "approved" }));
  if (!startup) {
    return res.status(404).send({ message: "Startup not found" });
  }

  const [roles, founder, team] = await Promise.all([
    opportunities.find({ startup_id: req.params.id }).sort({ created_at: -1 }).toArray(),
    users.findOne(
      { email: startup.founder_email },
      { projection: { name: 1, image: 1, bio: 1 } }
    ),
    applications
      .find({ startup_id: req.params.id, status: "accepted" })
      .project({ applicant_name: 1, applicant_image: 1, role_title: 1 })
      .toArray(),
  ]);

  res.send({ ...startup, opportunities: roles, founder, team });
});

// ---------- founder ----------

// founder's own startup (any status)
router.get("/my-startup", verifyToken, verifyRole("founder"), async (req, res) => {
  const startup = await startups.findOne({ founder_email: req.user.email });
  res.send(startup || null);
});

// create startup - one startup per founder, waits for admin approval
router.post("/startups", verifyToken, verifyRole("founder"), async (req, res) => {
  const exists = await startups.findOne({ founder_email: req.user.email });
  if (exists) {
    return res.status(409).send({ message: "You already have a startup" });
  }

  const data = pickStartupFields(req.body);
  if (!data.startup_name || !data.logo || !data.industry || !data.description || !data.funding_stage) {
    return res.status(400).send({ message: "Please fill in all required fields" });
  }

  const result = await startups.insertOne({
    ...data,
    founder_email: req.user.email,
    founder_name: req.user.name,
    status: "pending",
    created_at: new Date(),
  });
  res.status(201).send(result);
});

// update own startup
router.patch("/startups/:id", verifyToken, verifyRole("founder"), async (req, res) => {
  const id = toObjectId(req.params.id);
  const startup = id && (await startups.findOne({ _id: id }));
  if (!startup) {
    return res.status(404).send({ message: "Startup not found" });
  }
  if (startup.founder_email !== req.user.email) {
    return res.status(403).send({ message: "You can only update your own startup" });
  }

  const data = pickStartupFields({ ...startup, ...req.body });
  // a rejected startup goes back to review after an update
  const status = startup.status === "rejected" ? "pending" : startup.status;

  await startups.updateOne({ _id: id }, { $set: { ...data, status, updated_at: new Date() } });

  // keep startup info on opportunities in sync
  await opportunities.updateMany(
    { startup_id: req.params.id },
    { $set: { startup_name: data.startup_name, startup_logo: data.logo, industry: data.industry } }
  );
  await applications.updateMany(
    { startup_id: req.params.id },
    { $set: { startup_name: data.startup_name } }
  );

  res.send({ success: true, status });
});

// delete own startup with its opportunities and applications
router.delete("/startups/:id", verifyToken, verifyRole("founder"), async (req, res) => {
  const id = toObjectId(req.params.id);
  const startup = id && (await startups.findOne({ _id: id }));
  if (!startup) {
    return res.status(404).send({ message: "Startup not found" });
  }
  if (startup.founder_email !== req.user.email) {
    return res.status(403).send({ message: "You can only delete your own startup" });
  }

  await Promise.all([
    startups.deleteOne({ _id: id }),
    opportunities.deleteMany({ startup_id: req.params.id }),
    applications.deleteMany({ startup_id: req.params.id }),
    bookmarks.deleteMany({ startup_id: req.params.id }),
  ]);
  res.send({ success: true });
});

module.exports = router;
