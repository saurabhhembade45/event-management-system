const express = require("express");
const router = express.Router();

const { createOrder } = require("../controllers/payment");

const { verifyPayment } = require("../controllers/verifyPayment"); 
const { auth } = require("../middleware/authrz");
const { paymentRateLimit } = require("../middleware/requestSecurity");
router.post("/verify-payment", paymentRateLimit, auth, verifyPayment);
router.post("/createOrder", paymentRateLimit, auth, createOrder);

module.exports = router;