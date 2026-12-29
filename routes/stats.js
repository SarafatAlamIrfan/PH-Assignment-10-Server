const express = require("express");
const { collections } = require("../config/db");
const verifyToken = require("../middleware/verifyToken");
const verifyRole = require("../middleware/verifyRole");

const router = express.Router();
const { users, startups, opportunities, applications, bookmarks } = collections;

// group dates into the last 6 months -> [{ month: "Jan", count }]
function lastSixMonths(dates) {
  const months = [];
  const now = new Date();
  for (let i = 5; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    months.push({
      key: `${d.getFullYear()}-${d.getMonth()}`,
      month: d.toLocaleString("en-US", { month: "short" }),
      count: 0,
    });
  }
  dates.forEach((value) => {
    const d = new Date(value);
    const item = months.find((m) => m.key === `${d.getFullYear()}-${d.getMonth()}`);
    if (item) item.count += 1;
  });
  return months.map(({ month, count }) => ({ month, count }));
}

// numbers for the home page
router.get("/stats/public", async (req, res) => {
  const approved = await startups.find({ status: "approved" }).project({ _id: 1 }).toArray();
  const ids = approved.map((s) => s._id.toString());

  const [roles, talents, matches] = await Promise.all([
    opportunities.countDocuments({ startup_id: { $in: ids } }),
    users.countDocuments({ role: "collaborator" }),
    applications.countDocuments({ status: "accepted" }),
  ]);

  res.send({ startups: approved.length, opportunities: roles, collaborators: talents, matches });
});

// founder dashboard overview
router.get("/founder/stats", verifyToken, verifyRole("founder"), async (req, res) => {
  const email = req.user.email;
  const [startup, roles, apps] = await Promise.all([
    startups.findOne({ founder_email: email }),
    opportunities.find({ founder_email: email }).toArray(),
    applications.find({ founder_email: email }).toArray(),
  ]);

  const byStatus = (status) => apps.filter((a) => a.status === status).length;

  // applications for every role (for the team analytics chart)
  const perRole = roles.map((role) => {
    const list = apps.filter((a) => a.opportunity_id === role._id.toString());
    return {
      role: role.role_title,
      applications: list.length,
      accepted: list.filter((a) => a.status === "accepted").length,
    };
  });

  res.send({
    startup: startup ? { _id: startup._id, startup_name: startup.startup_name, status: startup.status } : null,
    isPremium: req.user.isPremium,
    totalOpportunities: roles.length,
    totalApplications: apps.length,
    acceptedMembers: byStatus("accepted"),
    pending: byStatus("pending"),
    rejected: byStatus("rejected"),
    perRole,
    monthly: lastSixMonths(apps.map((a) => a.applied_at)),
    team: apps
      .filter((a) => a.status === "accepted")
      .map((a) => ({
        name: a.applicant_name,
        image: a.applicant_image,
        role: a.role_title,
        email: a.applicant_email,
      })),
  });
});

// collaborator dashboard overview
router.get("/collaborator/stats", verifyToken, verifyRole("collaborator"), async (req, res) => {
  const email = req.user.email;
  const [apps, saved] = await Promise.all([
    applications.find({ applicant_email: email }).sort({ applied_at: -1 }).toArray(),
    bookmarks.countDocuments({ user_email: email }),
  ]);
  const byStatus = (status) => apps.filter((a) => a.status === status).length;

  res.send({
    totalApplications: apps.length,
    pending: byStatus("pending"),
    accepted: byStatus("accepted"),
    rejected: byStatus("rejected"),
    bookmarks: saved,
    monthly: lastSixMonths(apps.map((a) => a.applied_at)),
    recent: apps.slice(0, 5),
  });
});

module.exports = { router, lastSixMonths };
