require('dotenv').config();
const express = require('express');
const router = express.Router();
const Razorpay = require('razorpay');
const crypto = require('crypto');
const { v4: uuidv4 } = require('uuid');
const Order = require('../models/Order');

// ✅ Initialize Razorpay instance
const razorpay = new Razorpay({
  key_id: process.env.RAZORPAY_KEY_ID,
  key_secret: process.env.RAZORPAY_SECRET_KEY
});

// ✅ Middleware: Only allow logged-in users
function isAuthenticated(req, res, next) {
  if (!req.session || !req.session.user) {
    return res.status(401).render("error", { errorMessage: "Please log in to continue." });
  }
  req.user = req.session.user;
  next();
}

// ✅ Route: POST /confirm-payment
router.post("/confirm-payment", isAuthenticated, async (req, res) => {
  try {
    console.log("🛒 POST /confirm-payment triggered");

    const { payment_method } = req.body;
    console.log("🔍 Received payment_method:", payment_method);

    if (!["Cash on Delivery", "Online Payment"].includes(payment_method)) {
      console.error("❌ Invalid payment method:", payment_method);
      return res.status(400).render("error", { errorMessage: "Invalid payment method." });
    }

    if (!req.session.tempOrder) {
      console.error("❌ No tempOrder in session");
      return res.status(400).render("error", { errorMessage: "No pending order found." });
    }

    const sessionOrder = req.session.tempOrder;
    console.log("📦 Session Order:", sessionOrder);

    // ✅ Cash on Delivery Logic
    if (payment_method === "Cash on Delivery") {
      const newOrder = new Order({
        ...sessionOrder,
        paymentMethod: "Cash on Delivery",
        status: "Pending"
      });

      await newOrder.save();
      console.log("✅ COD order saved to DB:", newOrder);

      delete req.session.tempOrder;
      return res.render("final", { order: newOrder });
    }

    // ✅ Razorpay Online Payment Logic
    console.log("💳 Creating Razorpay Order...");
    const razorpayOrder = await razorpay.orders.create({
      amount: Math.round(sessionOrder.totalPrice * 100), // paise
      currency: "INR",
      receipt: uuidv4(),
      payment_capture: 1
    });

    console.log("✅ Razorpay Order Created:", razorpayOrder);

    const newOrder = new Order({
      ...sessionOrder,
      razorpayOrderId: razorpayOrder.id,
      paymentMethod: "Online Payment",
      status: "Pending"
    });

    await newOrder.save();
    console.log("📝 Order with Razorpay info saved to DB:", newOrder);

    delete req.session.tempOrder;

    res.render("razorpay_payment", {
      keyId: process.env.RAZORPAY_KEY_ID,
      orderId: razorpayOrder.id,
      amount: sessionOrder.totalPrice,
      name: req.session.user.username,
      email: req.session.user.email,
      phone: sessionOrder.address.phone,
      orderMongoId: newOrder._id.toString()
    });

  } catch (error) {
    console.error("❌ Payment creation failed:", error);
    return res.status(500).render("error", {
      errorMessage: "Payment initiation failed. Please try again.",
    });
  }
});

// ✅ Route: POST /verify-payment (Razorpay Payment Verification)
router.post("/verify-payment", async (req, res) => {
  try {
    console.log("🔐 POST /verify-payment triggered");
    console.log("📥 Request Body:", req.body);

    const { razorpay_order_id, razorpay_payment_id, razorpay_signature, orderMongoId } = req.body;

    const generatedSignature = crypto
      .createHmac("sha256", process.env.RAZORPAY_SECRET_KEY)
      .update(`${razorpay_order_id}|${razorpay_payment_id}`)
      .digest("hex");

    console.log("🔐 Generated Signature:", generatedSignature);
    console.log("🧾 Provided Signature:", razorpay_signature);

    if (generatedSignature !== razorpay_signature) {
      console.error("❌ Signature mismatch!");
      return res.status(400).render("error", {
        errorMessage: "Payment verification failed.",
      });
    }

    const order = await Order.findById(orderMongoId);
    if (!order) {
      console.error("❌ Order not found in DB with ID:", orderMongoId);
      return res.status(404).render("error", {
        errorMessage: "Order not found.",
      });
    }

    order.status = "Confirmed";
    order.razorpayPaymentId = razorpay_payment_id;
    order.razorpaySignature = razorpay_signature;
    order.paymentDetails = {
      paymentId: razorpay_payment_id,
      paymentMode: "Online",
      paymentTime: new Date()
    };

    await order.save();
    console.log("✅ Order verified and updated:", order);

    return res.render("final", { order });

  } catch (err) {
    console.error("❌ Razorpay payment verification error:", err);
    return res.status(500).render("error", {
      errorMessage: "Payment verification failed. Try again later.",
    });
  }
});


module.exports = router;
