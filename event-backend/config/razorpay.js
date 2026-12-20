const Razorpay = require("razorpay");

// Validate lazily so a payment configuration issue does not disable login or browsing.
module.exports = function getTestClient(env = process.env) {
  const { RAZORPAY_KEY_ID: key_id, RAZORPAY_KEY_SECRET: key_secret } = env;
  if (!/^rzp_test_[a-zA-Z0-9]+$/.test(key_id) ||
      typeof key_secret !== "string" || !key_secret || /\s/.test(key_secret)) {
    return null;
  }
  return new Razorpay({ key_id, key_secret });
};
