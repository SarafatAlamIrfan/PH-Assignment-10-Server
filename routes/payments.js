const express = require("express");
const Stripe = require("stripe");
const { collections } = require("../config/db");
const verifyToken = require("../middleware/verifyToken");
const verifyRole = require("../middleware/verifyRole");
const { notify } = require("../utils/helpers");

const router = express.Router();
const { users, payments } = collections;

const PREMIUM_PRICE = Number(process.env.PREMIUM_PRICE) || 29; // USD

function getStripe() {
  return new Stripe(process.env.STRIPE_SECRET_KEY);
}

function clientUrl(req) {
  return process.env.CLIENT_URL || req.headers.origin || "http://localhost:3000";
}

// premium package info
router.get("/payments/plan", (req, res) => {
  res.send({ name: "Premium Founder", price: PREMIUM_PRICE, currency: "usd" });
});

// start a Stripe Checkout session for the premium package
router.post(
  "/payments/create-checkout-session",
  verifyToken,
  verifyRole("founder"),
  async (req, res) => {
    if (req.user.isPremium) {
      return res.status(400).send({ message: "You are already a premium founder" });
    }

    const session = await getStripe().checkout.sessions.create({
      mode: "payment",
      customer_email: req.user.email,
      line_items: [
        {
          quantity: 1,
          price_data: {
            currency: "usd",
            unit_amount: PREMIUM_PRICE * 100,
            product_data: {
              name: "StartupForge Premium Founder",
              description: "Post unlimited opportunities and grow your team faster",
            },
          },
        },
      ],
      metadata: { email: req.user.email },
      success_url: `${clientUrl(req)}/payment/success?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${clientUrl(req)}/dashboard/founder/premium?canceled=true`,
    });

    res.send({ url: session.url });
  }
);

// confirm the payment after Stripe redirects back, then save the transaction
router.post("/payments/confirm", verifyToken, async (req, res) => {
  const { sessionId } = req.body;
  if (!sessionId) {
    return res.status(400).send({ message: "Session id is required" });
  }

  const session = await getStripe().checkout.sessions.retrieve(sessionId);
  if (session.metadata?.email !== req.user.email) {
    return res.status(403).send({ message: "This payment does not belong to you" });
  }
  if (session.payment_status !== "paid") {
    return res.status(400).send({ message: "Payment is not completed" });
  }

  const transactionId = session.payment_intent || session.id;

  // the same session can be confirmed more than once (page reload) - save it only once
  const existing = await payments.findOne({ transaction_id: transactionId });
  if (existing) {
    return res.send(existing);
  }

  const payment = {
    user_email: req.user.email,
    user_name: req.user.name,
    amount: session.amount_total / 100,
    currency: session.currency,
    transaction_id: transactionId,
    payment_status: "paid",
    plan: "Premium Founder",
    paid_at: new Date(),
  };
  await payments.insertOne(payment);
  await users.updateOne({ email: req.user.email }, { $set: { isPremium: true } });
  await notify(
    req.user.email,
    "Premium activated ⭐",
    "You can now post unlimited opportunities",
    "/dashboard/founder/opportunities/new"
  );

  res.send(payment);
});

// logged in user's payment history
router.get("/payments/my", verifyToken, async (req, res) => {
  const items = await payments.find({ user_email: req.user.email }).sort({ paid_at: -1 }).toArray();
  res.send(items);
});

module.exports = router;
