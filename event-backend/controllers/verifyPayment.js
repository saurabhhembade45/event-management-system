const crypto = require("node:crypto");
const mongoose = require("mongoose");
const Event = require("../models/events");
const Participant = require("../models/participantsDetails");

const isValidSignature = (orderId, paymentId, signature, secret) => {
  if (
    typeof orderId !== "string" ||
    typeof paymentId !== "string" ||
    typeof signature !== "string" ||
    !/^[a-f\d]{64}$/i.test(signature) ||
    typeof secret !== "string" ||
    !secret
  ) {
    return false;
  }

  const expected = crypto
    .createHmac("sha256", secret)
    .update(`${orderId}|${paymentId}`)
    .digest();
  const received = Buffer.from(signature, "hex");
  return received.length === expected.length && crypto.timingSafeEqual(received, expected);
};

const safeErrorCode = (error) =>
  typeof error?.code === "string" && /^[A-Z0-9_-]{1,40}$/i.test(error.code)
    ? error.code
    : "verification_failed";

const participantInput = (body) => {
  const { name, email, phone, college = "", year = null, emergencyContact = "", requirements = "" } = body;
  if (
    typeof name !== "string" || name.trim().length < 1 || name.trim().length > 120 ||
    typeof email !== "string" || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) ||
    email.length > 254 ||
    typeof phone !== "string" || !/^[+\d() -]{7,25}$/.test(phone.trim()) ||
    typeof college !== "string" || college.length > 120 ||
    (year !== null && !["1st Year", "2nd Year", "3rd Year", "4th Year", "Professional"].includes(year)) ||
    typeof emergencyContact !== "string" || emergencyContact.length > 120 ||
    typeof requirements !== "string" || requirements.length > 2000
  ) {
    return null;
  }

  return {
    name: name.trim(),
    email: email.trim().toLowerCase(),
    phone: phone.trim(),
    college: college.trim(),
    year,
    emergencyContact: emergencyContact.trim(),
    requirements: requirements.trim(),
  };
};

const createVerifyPayment = ({
  paymentClient,
  EventModel = Event,
  ParticipantModel = Participant,
  env = process.env,
  logger = console,
} = {}) => async (req, res) => {
  try {
    const {
      razorpay_order_id: orderId,
      razorpay_payment_id: paymentId,
      razorpay_signature: signature,
      eventId,
    } = req.body;
    const details = participantInput(req.body);

    if (
      !orderId || !paymentId ||
      !mongoose.isValidObjectId(eventId) ||
      !details ||
      !isValidSignature(orderId, paymentId, signature, env.RAZORPAY_KEY_SECRET)
    ) {
      return res.status(400).json({
        success: false,
        message: "Payment verification failed",
      });
    }

    const client = paymentClient || require("../config/razorpay")(env);
    if (!client) {
      return res.status(503).json({ success: false, message: "Checkout is unavailable" });
    }
    const [order, payment, event] = await Promise.all([
      client.orders.fetch(orderId),
      client.payments.fetch(paymentId),
      EventModel.findById(eventId),
    ]);

    if (!event) {
      return res.status(404).json({ success: false, message: "Event not found" });
    }

    const expectedAmount = Math.round(Number(event.registrationFee) * 100);
    const orderNotes = order?.notes || {};
    const validPayment =
      order?.id === orderId &&
      order?.status === "paid" &&
      order?.amount === expectedAmount &&
      order?.amount_paid === expectedAmount &&
      order?.currency === "INR" &&
      orderNotes.userId === String(req.user.id) &&
      orderNotes.eventId === String(event._id) &&
      payment?.id === paymentId &&
      payment?.order_id === orderId &&
      payment?.status === "captured" &&
      payment?.amount === expectedAmount &&
      payment?.currency === "INR";

    if (!validPayment) {
      return res.status(400).json({
        success: false,
        message: "Payment does not match the order, user, event, or amount",
      });
    }

    const duplicate = await ParticipantModel.findOne({
      $or: [
        { paymentId },
        { user: req.user.id, event: eventId },
      ],
    });
    if (duplicate) {
      return res.status(409).json({
        success: false,
        message: "This payment or event registration has already been processed",
      });
    }

    const participant = await ParticipantModel.create({
      user: req.user.id,
      event: eventId,
      ...details,
      paymentStatus: "paid",
      paymentId,
    });

    return res.status(200).json({
      success: true,
      message: "Payment successful",
      participant,
    });
  } catch (error) {
    logger.error(`[PAYMENT] Verification failed (${safeErrorCode(error)})`);
    if (error?.code === 11000) {
      return res.status(409).json({
        success: false,
        message: "This event registration has already been processed",
      });
    }
    return res.status(500).json({
      success: false,
      message: "Payment verification failed",
    });
  }
};

exports.verifyPayment = createVerifyPayment();
exports.createVerifyPayment = createVerifyPayment;
exports.isValidSignature = isValidSignature;
exports.participantInput = participantInput;
