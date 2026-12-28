const { MongoClient, ServerApiVersion } = require("mongodb");

const client = new MongoClient(process.env.MONGODB_URI, {
  serverApi: {
    version: ServerApiVersion.v1,
    strict: false,
    deprecationErrors: true,
  },
});

const db = client.db(process.env.DB_NAME || "startupforge");

// all collections used by the app
// "users" and "session" are created by Better Auth on the client side
const collections = {
  users: db.collection("users"),
  sessions: db.collection("session"),
  startups: db.collection("startups"),
  opportunities: db.collection("opportunities"),
  applications: db.collection("applications"),
  payments: db.collection("payments"),
  bookmarks: db.collection("bookmarks"),
  notifications: db.collection("notifications"),
};

// connect before using the database
// calling connect again re-opens a closed connection (useful on serverless)
async function connectDB() {
  await client.connect();
}

module.exports = { client, db, collections, connectDB };
