const test = require("node:test");
const assert = require("node:assert/strict");
const getClient = require("../config/razorpay");
const { createOrderHandler } = require("../controllers/payment");

const eventId = "507f1f77bcf86cd799439022";
const env = { RAZORPAY_KEY_ID: "rzp_test_fixture", RAZORPAY_KEY_SECRET: "private-fixture" };

async function run({ id = eventId, fee = 12.34, error, configured = true } = {}) {
  const logs = [];
  const res = {
    status(n) { this.code = n; return this; },
    json(data) { this.data = data; },
  };
  const handler = createOrderHandler({
    EventModel: { findById: async () => fee === null ? null : { _id: eventId, registrationFee: fee } },
    getClient: () => {
      if (!configured) return null;
      const client = getClient(env);
      client.orders.create = async options => {
        res.options = options;
        if (error) throw error;
        return { ...options, id: "order_fixture" };
      };
      return client;
    },
    logger: { error: (...args) => logs.push(args) },
  });
  await handler({ body: { eventId: id, amount: 1, userId: "other" }, user: { id: "owner" } }, res);
  return { ...res, logs };
}

test("only configured Razorpay test clients can create orders", async () => {
  for (const key of ["", "invalid", "rzp_live_fixture"]) {
    assert.equal(getClient({ ...env, RAZORPAY_KEY_ID: key }), null);
  }
  assert.equal(getClient({ RAZORPAY_KEY_ID: env.RAZORPAY_KEY_ID }), null);
  assert.equal((await run({ configured: false })).code, 503);
});

test("checkout uses SDK public ID, stored rupees and authenticated owner", async () => {
  const { code, data, options } = await run();
  assert.equal(code, 200);
  assert.equal(data.keyId, env.RAZORPAY_KEY_ID);
  assert.equal(options.amount, 1234);
  assert.equal(options.currency, "INR");
  assert.deepEqual(options.notes, { eventId, userId: "owner" });
  assert.doesNotMatch(JSON.stringify(data), /private-fixture/);
  assert.equal((await run({ fee: 1 })).options.amount, 100);
});

test("invalid IDs, missing events and invalid fees never reach checkout", async () => {
  for (const id of [null, "", "bad", [eventId]]) assert.equal((await run({ id })).code, 400);
  assert.equal((await run({ fee: null })).code, 404);
  for (const fee of [0, -1, 0.99, 1.001, NaN, Infinity, 1e20]) {
    const res = await run({ fee });
    assert.equal(res.code, 400);
    assert.equal(res.options, undefined);
  }
});

test("SDK status and classified description are logged without raw details", async () => {
  const err = { statusCode: 401, error: {
    code: "BAD_REQUEST_ERROR", description: "Authentication failed private-fixture",
  }};
  const res = await run({ error: err });
  assert.equal(res.code, 502);
  assert.deepEqual(res.logs[0][1], {
    stage: "Razorpay", code: "BAD_REQUEST_ERROR", status: 401, reason: "authentication failed",
  });
  assert.doesNotMatch(JSON.stringify([res.logs, res.data]), /private-fixture/);
  const unknown = await run({ error: { code: "private-fixture" } });
  assert.equal(unknown.logs[0][1].code, "unknown");
});
