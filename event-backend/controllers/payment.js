const mongoose = require("mongoose");
const getTestClient = require("../config/razorpay");
const Event = require("../models/events");

// Never log raw SDK descriptions, HTTP headers, order notes or request bodies.
function gatewayDiagnostic(error) {
  const status = error?.statusCode ?? error?.response?.status;
  const detail = error?.error ?? error?.response?.data?.error;
  const code = detail?.code ?? error?.code;
  const allowed = ["BAD_REQUEST_ERROR", "GATEWAY_ERROR", "SERVER_ERROR",
    "ETIMEDOUT", "ENOTFOUND", "ECONNRESET", "ECONNABORTED", "ECONNREFUSED"];
  const description = typeof detail?.description === "string" ? detail.description : "";
  let reason = "unclassified provider error";
  if (status === 401 || /authentication failed|invalid api key/i.test(description)) {
    reason = "authentication failed";
  } else if (/amount.*(least|minimum|too small)/i.test(description)) {
    reason = "amount below minimum";
  } else if (/amount/i.test(description)) {
    reason = "amount rejected";
  } else if (/currency/i.test(description)) {
    reason = "currency rejected";
  } else if (/receipt/i.test(description)) {
    reason = "receipt rejected";
  } else if (status === 429) {
    reason = "rate limited";
  }
  return {
    status: Number.isInteger(status) && status >= 400 && status <= 599 ? status : null,
    code: allowed.includes(code) ? code : "unknown",
    reason,
  };
}

const createOrderHandler = ({
  EventModel = Event, getClient = getTestClient, logger = console,
} = {}) => async (req, res) => {
  const eventId = req.body?.eventId;
  if (typeof eventId !== "string" || !mongoose.isObjectIdOrHexString(eventId)) {
    return res.status(400).json({ success: false, message: "Invalid event ID" });
  }

  let stage = "event lookup";
  try {
    const event = await EventModel.findById(eventId);
    if (!event) {
      return res.status(404).json({ success: false, message: "Event not found" });
    }

    const fee = event.registrationFee;
    const amount = Math.round(fee * 100);
    if (!Number.isFinite(fee) || !Number.isSafeInteger(amount) || amount < 100 ||
        amount / 100 !== fee) {
      return res.status(400).json({
        success: false,
        message: "Registration requires a fee of at least INR 1 with up to two decimal places",
      });
    }

    stage = "configuration";
    const client = getClient();
    if (!client) {
      logger.error("[PAYMENT] Invalid Razorpay test key ID or missing/invalid secret");
      return res.status(503).json({ success: false, message: "Checkout is unavailable" });
    }

    stage = "Razorpay";
    const order = await client.orders.create({
      amount,
      currency: "INR",
      receipt: `receipt_${Date.now()}`,
      notes: { userId: String(req.user.id), eventId: String(event._id) },
    });

    return res.status(200).json({ success: true, keyId: client.key_id, order, event });
  } catch (error) {
    const gateway = stage === "Razorpay";
    logger.error("[PAYMENT] Order creation failed", {
      stage, ...(gateway ? gatewayDiagnostic(error) : {}),
    });
    return res.status(gateway ? 502 : 500).json({
      success: false, message: "Order creation failed",
    });
  }
};

exports.createOrderHandler = createOrderHandler;
exports.createOrder = createOrderHandler();
