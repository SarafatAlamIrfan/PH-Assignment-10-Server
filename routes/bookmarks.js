const express = require("express");
const { collections } = require("../config/db");
const verifyToken = require("../middleware/verifyToken");
const { toObjectId } = require("../utils/helpers");

const router = express.Router();
const { bookmarks, startups } = collections;

// saved startup ids of the current user (for the bookmark buttons)
router.get("/bookmarks/ids", verifyToken, async (req, res) => {
  const items = await bookmarks.find({ user_email: req.user.email }).toArray();
  res.send(items.map((b) => b.startup_id));
});

// saved startups with details
router.get("/bookmarks", verifyToken, async (req, res) => {
  const items = await bookmarks.find({ user_email: req.user.email }).sort({ created_at: -1 }).toArray();
  const ids = items.map((b) => toObjectId(b.startup_id)).filter(Boolean);
  const list = await startups.find({ _id: { $in: ids }, status: "approved" }).toArray();
  res.send(list);
});

// save or remove a startup bookmark
router.post("/bookmarks/toggle", verifyToken, async (req, res) => {
  const { startup_id } = req.body;
  const startup = await startups.findOne({ _id: toObjectId(startup_id) });
  if (!startup) {
    return res.status(404).send({ message: "Startup not found" });
  }

  const filter = { user_email: req.user.email, startup_id };
  const existing = await bookmarks.findOne(filter);
  if (existing) {
    await bookmarks.deleteOne(filter);
    return res.send({ saved: false });
  }
  await bookmarks.insertOne({ ...filter, created_at: new Date() });
  res.send({ saved: true });
});

module.exports = router;
