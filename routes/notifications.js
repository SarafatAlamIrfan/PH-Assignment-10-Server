const express = require("express");
const { collections } = require("../config/db");
const verifyToken = require("../middleware/verifyToken");
const { toObjectId } = require("../utils/helpers");

const router = express.Router();
const { notifications } = collections;

// latest notifications with unread count
router.get("/notifications", verifyToken, async (req, res) => {
  const filter = { user_email: req.user.email };
  const [items, unread] = await Promise.all([
    notifications.find(filter).sort({ created_at: -1 }).limit(20).toArray(),
    notifications.countDocuments({ ...filter, is_read: false }),
  ]);
  res.send({ notifications: items, unread });
});

// mark all as read
router.patch("/notifications/read-all", verifyToken, async (req, res) => {
  await notifications.updateMany(
    { user_email: req.user.email, is_read: false },
    { $set: { is_read: true } }
  );
  res.send({ success: true });
});

// mark one as read
router.patch("/notifications/:id/read", verifyToken, async (req, res) => {
  await notifications.updateOne(
    { _id: toObjectId(req.params.id), user_email: req.user.email },
    { $set: { is_read: true } }
  );
  res.send({ success: true });
});

module.exports = router;
