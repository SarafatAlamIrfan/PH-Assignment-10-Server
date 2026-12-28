const express = require("express");
const { collections } = require("../config/db");
const verifyToken = require("../middleware/verifyToken");
const verifyRole = require("../middleware/verifyRole");
const { toObjectId } = require("../utils/helpers");

const router = express.Router();
const { startups, opportunities, applications, bookmarks } = collections;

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
