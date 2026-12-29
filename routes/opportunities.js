const express = require("express");
const { collections } = require("../config/db");
const verifyToken = require("../middleware/verifyToken");
const verifyRole = require("../middleware/verifyRole");
const { toObjectId, getPagination, toList, escapeRegex } = require("../utils/helpers");

const router = express.Router();
const { startups, opportunities, applications } = collections;

// free founders can post this many opportunities
const FREE_LIMIT = 3;

function pickOpportunityFields(body) {
  return {
    role_title: body.role_title?.trim(),
    required_skills: toList(body.required_skills),
    work_type: body.work_type,
    commitment_level: body.commitment_level,
    deadline: body.deadline ? new Date(body.deadline) : null,
    description: body.description?.trim() || "",
    compensation: body.compensation?.trim() || "",
  };
}

// ---------- public ----------

// browse opportunities
// search: role title or skills ($regex), filter: work type and industry ($in)
// server side pagination with page and limit
router.get("/opportunities", async (req, res) => {
  const { page, limit, skip } = getPagination(req.query, 9);

  // only show roles of approved startups
  const approved = await startups.find({ status: "approved" }).project({ _id: 1 }).toArray();
  const query = { startup_id: { $in: approved.map((s) => s._id.toString()) } };

  if (req.query.search) {
    const regex = { $regex: escapeRegex(req.query.search), $options: "i" };
    query.$or = [{ role_title: regex }, { required_skills: regex }];
  }

  const workTypes = toList(req.query.workType);
  if (workTypes.length) query.work_type = { $in: workTypes };

  const industries = toList(req.query.industry);
  if (industries.length) query.industry = { $in: industries };

  if (req.query.open === "true") query.deadline = { $gte: new Date() };

  const sort = req.query.sort === "deadline" ? { deadline: 1 } : { created_at: -1 };

  const [items, total] = await Promise.all([
    opportunities.find(query).sort(sort).skip(skip).limit(limit).toArray(),
    opportunities.countDocuments(query),
  ]);

  res.send({ opportunities: items, total, page, totalPages: Math.ceil(total / limit) });
});

// single opportunity with startup info
router.get("/opportunities/:id", async (req, res) => {
  const id = toObjectId(req.params.id);
  const opportunity = id && (await opportunities.findOne({ _id: id }));
  if (!opportunity) {
    return res.status(404).send({ message: "Opportunity not found" });
  }

  const startup = await startups.findOne({
    _id: toObjectId(opportunity.startup_id),
    status: "approved",
  });
  if (!startup) {
    return res.status(404).send({ message: "Opportunity not found" });
  }

  const applicants = await applications.countDocuments({ opportunity_id: req.params.id });
  res.send({ ...opportunity, startup, applicants });
});

// ---------- founder ----------

// founder's own opportunities with application counts
router.get("/my-opportunities", verifyToken, verifyRole("founder"), async (req, res) => {
  const items = await opportunities
    .find({ founder_email: req.user.email })
    .sort({ created_at: -1 })
    .toArray();

  const counts = await applications
    .aggregate([
      { $match: { founder_email: req.user.email } },
      { $group: { _id: "$opportunity_id", total: { $sum: 1 } } },
    ])
    .toArray();
  const countMap = Object.fromEntries(counts.map((c) => [c._id, c.total]));

  res.send(items.map((o) => ({ ...o, applications: countMap[o._id.toString()] || 0 })));
});

// add opportunity - free founders can post 3, premium founders unlimited
router.post("/opportunities", verifyToken, verifyRole("founder"), async (req, res) => {
  const startup = await startups.findOne({ founder_email: req.user.email });
  if (!startup) {
    return res.status(400).send({ message: "Create your startup profile first" });
  }

  const posted = await opportunities.countDocuments({ founder_email: req.user.email });
  if (posted >= FREE_LIMIT && !req.user.isPremium) {
    return res.status(402).send({
      code: "PREMIUM_REQUIRED",
      message: `Free plan allows ${FREE_LIMIT} opportunities. Upgrade to Premium to post more.`,
    });
  }

  const data = pickOpportunityFields(req.body);
  if (!data.role_title || !data.required_skills.length || !data.work_type || !data.commitment_level || !data.deadline) {
    return res.status(400).send({ message: "Please fill in all required fields" });
  }
  if (data.deadline < new Date()) {
    return res.status(400).send({ message: "Deadline must be a future date" });
  }

  const result = await opportunities.insertOne({
    ...data,
    startup_id: startup._id.toString(),
    startup_name: startup.startup_name,
    startup_logo: startup.logo,
    industry: startup.industry,
    founder_email: req.user.email,
    created_at: new Date(),
  });
  res.status(201).send(result);
});

// update own opportunity
router.patch("/opportunities/:id", verifyToken, verifyRole("founder"), async (req, res) => {
  const id = toObjectId(req.params.id);
  const opportunity = id && (await opportunities.findOne({ _id: id }));
  if (!opportunity) {
    return res.status(404).send({ message: "Opportunity not found" });
  }
  if (opportunity.founder_email !== req.user.email) {
    return res.status(403).send({ message: "You can only update your own opportunity" });
  }

  const data = pickOpportunityFields({ ...opportunity, ...req.body });
  await opportunities.updateOne({ _id: id }, { $set: { ...data, updated_at: new Date() } });
  await applications.updateMany(
    { opportunity_id: req.params.id },
    { $set: { role_title: data.role_title } }
  );
  res.send({ success: true });
});

// delete own opportunity and its applications
router.delete("/opportunities/:id", verifyToken, verifyRole("founder"), async (req, res) => {
  const id = toObjectId(req.params.id);
  const opportunity = id && (await opportunities.findOne({ _id: id }));
  if (!opportunity) {
    return res.status(404).send({ message: "Opportunity not found" });
  }
  if (opportunity.founder_email !== req.user.email) {
    return res.status(403).send({ message: "You can only delete your own opportunity" });
  }

  await opportunities.deleteOne({ _id: id });
  await applications.deleteMany({ opportunity_id: req.params.id });
  res.send({ success: true });
});

module.exports = router;
