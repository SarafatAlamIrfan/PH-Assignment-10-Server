const { ObjectId } = require("mongodb");
const { collections } = require("../config/db");

// safe ObjectId - returns null for an invalid id
function toObjectId(id) {
  return ObjectId.isValid(id) ? new ObjectId(id) : null;
}

// read page and limit from the query string
function getPagination(query, defaultLimit = 9) {
  const page = Math.max(parseInt(query.page) || 1, 1);
  const limit = Math.min(Math.max(parseInt(query.limit) || defaultLimit, 1), 50);
  return { page, limit, skip: (page - 1) * limit };
}

// "a, b ,c" -> ["a", "b", "c"]
function toList(value) {
  if (Array.isArray(value)) return value.map((v) => String(v).trim()).filter(Boolean);
  if (!value) return [];
  return String(value)
    .split(",")
    .map((v) => v.trim())
    .filter(Boolean);
}

// escape special characters before using text in $regex
function escapeRegex(text = "") {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

// save a notification for a user
async function notify(email, title, message, link = "") {
  await collections.notifications.insertOne({
    user_email: email,
    title,
    message,
    link,
    is_read: false,
    created_at: new Date(),
  });
}

module.exports = { toObjectId, getPagination, toList, escapeRegex, notify };
