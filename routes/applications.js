const express = require("express");
const { collections } = require("../config/db");
const verifyToken = require("../middleware/verifyToken");
const verifyRole = require("../middleware/verifyRole");
const { toObjectId, notify } = require("../utils/helpers");

const router = express.Router();
const { opportunities, applications } = collections;

// ---------- collaborator ----------

// apply to an opportunity (default status: pending)
router.post("/applications", verifyToken, verifyRole("collaborator"), async (req, res) => {
  const { opportunity_id, portfolio_link, motivation } = req.body;

  const opportunity = await opportunities.findOne({ _id: toObjectId(opportunity_id) });
  if (!opportunity) {
    return res.status(404).send({ message: "Opportunity not found" });
  }
  if (new Date(opportunity.deadline) < new Date()) {
    return res.status(400).send({ message: "The deadline for this opportunity has passed" });
  }
  if (!portfolio_link || !motivation?.trim()) {
    return res.status(400).send({ message: "Portfolio link and motivation are required" });
  }

  const already = await applications.findOne({
    opportunity_id,
    applicant_email: req.user.email,
  });
  if (already) {
    return res.status(409).send({ message: "You have already applied to this opportunity" });
  }

  const result = await applications.insertOne({
    opportunity_id,
    applicant_email: req.user.email,
    applicant_name: req.user.name,
    applicant_image: req.user.image || "",
    portfolio_link,
    motivation: motivation.trim(),
    status: "pending",
    applied_at: new Date(),
    role_title: opportunity.role_title,
    startup_id: opportunity.startup_id,
    startup_name: opportunity.startup_name,
    founder_email: opportunity.founder_email,
  });

  await notify(
    opportunity.founder_email,
    "New application",
    `${req.user.name} applied for ${opportunity.role_title}`,
    "/dashboard/founder/applications"
  );

  res.status(201).send(result);
});

// has the current user applied to this opportunity?
router.get("/applications/check/:opportunityId", verifyToken, async (req, res) => {
  const application = await applications.findOne({
    opportunity_id: req.params.opportunityId,
    applicant_email: req.user.email,
  });
  res.send({ applied: !!application, status: application?.status || null });
});

// collaborator's own applications
router.get("/my-applications", verifyToken, verifyRole("collaborator"), async (req, res) => {
  const filter = { applicant_email: req.user.email };
  if (req.query.status) filter.status = req.query.status;
  const items = await applications.find(filter).sort({ applied_at: -1 }).toArray();
  res.send(items);
});

// withdraw a pending application
router.delete("/applications/:id", verifyToken, verifyRole("collaborator"), async (req, res) => {
  const id = toObjectId(req.params.id);
  const application = id && (await applications.findOne({ _id: id }));
  if (!application) {
    return res.status(404).send({ message: "Application not found" });
  }
  if (application.applicant_email !== req.user.email) {
    return res.status(403).send({ message: "You can only withdraw your own application" });
  }
  if (application.status !== "pending") {
    return res.status(400).send({ message: "Only pending applications can be withdrawn" });
  }
  await applications.deleteOne({ _id: id });
  res.send({ success: true });
});

// ---------- founder ----------

// all applications for the founder's opportunities
router.get("/founder/applications", verifyToken, verifyRole("founder"), async (req, res) => {
  const filter = { founder_email: req.user.email };
  if (req.query.status) filter.status = req.query.status;
  if (req.query.opportunity) filter.opportunity_id = req.query.opportunity;
  const items = await applications.find(filter).sort({ applied_at: -1 }).toArray();
  res.send(items);
});

// accept or reject an application
router.patch("/applications/:id/status", verifyToken, verifyRole("founder"), async (req, res) => {
  const { status } = req.body;
  if (!["accepted", "rejected"].includes(status)) {
    return res.status(400).send({ message: "Invalid status" });
  }

  const id = toObjectId(req.params.id);
  const application = id && (await applications.findOne({ _id: id }));
  if (!application) {
    return res.status(404).send({ message: "Application not found" });
  }
  if (application.founder_email !== req.user.email) {
    return res.status(403).send({ message: "Forbidden access" });
  }

  await applications.updateOne({ _id: id }, { $set: { status, reviewed_at: new Date() } });

  await notify(
    application.applicant_email,
    status === "accepted" ? "Application accepted 🎉" : "Application update",
    status === "accepted"
      ? `${application.startup_name} accepted you as ${application.role_title}`
      : `${application.startup_name} did not move forward with your ${application.role_title} application`,
    "/dashboard/collaborator/applications"
  );

  res.send({ success: true });
});

module.exports = router;
