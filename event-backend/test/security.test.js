const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const jwt = require("jsonwebtoken");
const {
    rejectMongoOperators,
    rejectUntrustedMutationOrigin,
    validateObjectIdParam,
} = require("../middleware/requestSecurity");
const { auth } = require("../middleware/authrz");
const { isAdmin } = require("../middleware/isAdmin");
const { MAX_OTP_ATTEMPTS, isOtpLocked, recordFailedOtpAttempt } = require("../middleware/otpAttempts");
const { createVerifyPayment, participantInput } = require("../controllers/verifyPayment");

const response = () => ({
    statusCode: 200,
    body: null,
    status(code) {
        this.statusCode = code;
        return this;
    },
    json(body) {
        this.body = body;
        return this;
    },
});

test("request guard rejects nested Mongo operators and invalid event IDs", () => {
    const res = response();
    let nextCalled = false;
    rejectMongoOperators(
        { body: { profile: { "$where": "1==1" } }, params: {} },
        res,
        () => { nextCalled = true; }
    );
    assert.equal(res.statusCode, 400);
    assert.equal(nextCalled, false);

    const invalidIdResponse = response();
    rejectMongoOperators(
        { body: { eventId: { $ne: null } }, params: {} },
        invalidIdResponse,
        () => assert.fail("invalid payload must not pass")
    );
    assert.equal(invalidIdResponse.statusCode, 400);
});

test("mutation origin and identifier middleware reject untrusted or malformed values", () => {
    const originResponse = response();
    let originPassed = false;
    rejectUntrustedMutationOrigin(["https://events.example"])(
        { method: "POST", get: () => "https://attacker.example" },
        originResponse,
        () => { originPassed = true; }
    );
    assert.equal(originResponse.statusCode, 403);
    assert.equal(originPassed, false);

    const idResponse = response();
    validateObjectIdParam("eventId")(
        { params: { eventId: "not-an-object-id" } },
        idResponse,
        () => assert.fail("invalid identifier must not pass")
    );
    assert.equal(idResponse.statusCode, 400);
});

test("JWT middleware accepts valid cookie sessions, rejects expired tokens, and enforces mutation marker", () => {
    const previousSecret = process.env.JWT_SECRET;
    const secret = "test-jwt-secret-not-for-production";
    process.env.JWT_SECRET = secret;
    const validToken = jwt.sign(
        { id: "user-1", role: "Student" },
        secret,
        { algorithm: "HS256", expiresIn: "2h" }
    );
    const req = {
        cookies: { eventopia_session: validToken },
        method: "POST",
        get: (name) => name === "X-Eventopia-Request" ? undefined : undefined,
    };
    const res = response();
    auth(req, res, () => assert.fail("cookie mutation without marker must be rejected"));
    assert.equal(res.statusCode, 403);

    req.get = (name) => name === "X-Eventopia-Request" ? "1" : undefined;
    let nextCalled = false;
    auth(req, response(), () => { nextCalled = true; });
    assert.equal(nextCalled, true);
    assert.equal(req.user.role, "Student");

    const expiredToken = jwt.sign(
        { id: "user-1" },
        secret,
        { algorithm: "HS256", expiresIn: "-1s" }
    );
    const expiredResponse = response();
    auth(
        { cookies: { eventopia_session: expiredToken }, method: "GET", get: () => undefined },
        expiredResponse,
        () => assert.fail("expired session must not pass")
    );
    assert.equal(expiredResponse.statusCode, 401);
    if (previousSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = previousSecret;
});

test("Admin middleware rejects students and accepts admins", () => {
    const denied = response();
    isAdmin({ user: { role: "Student" } }, denied, () => assert.fail("student must not pass"));
    assert.equal(denied.statusCode, 403);

    let nextCalled = false;
    isAdmin({ user: { role: "Admin" } }, response(), () => { nextCalled = true; });
    assert.equal(nextCalled, true);
});

test("OTP helper locks after five failed attempts and leaves fewer attempts before then", () => {
    const record = { failedAttempts: 0, lockedUntil: null };
    for (let attempt = 1; attempt < MAX_OTP_ATTEMPTS; attempt += 1) {
        assert.equal(recordFailedOtpAttempt(record, 1000), attempt);
        assert.equal(isOtpLocked(record, 1000), null);
    }
    assert.equal(recordFailedOtpAttempt(record, 1000), MAX_OTP_ATTEMPTS);
    assert.equal(isOtpLocked(record, 1001), true);
    assert.equal(isOtpLocked(record, 1000 + 5 * 60 * 1000), false);
});

const paymentFixture = () => {
    const ids = {
        user: "507f1f77bcf86cd799439011",
        event: "507f1f77bcf86cd799439022",
    };
    const orderId = "order_test_1";
    const paymentId = "pay_test_1";
    const secret = "payment-signature-secret";
    const signature = crypto.createHmac("sha256", secret).update(`${orderId}|${paymentId}`).digest("hex");
    const event = { _id: ids.event, registrationFee: 125 };
    const calls = { created: null, queries: [] };
    const handler = createVerifyPayment({
        env: { RAZORPAY_KEY_SECRET: secret },
        paymentClient: {
            orders: {
                fetch: async () => ({
                    id: orderId,
                    status: "paid",
                    amount: 12500,
                    amount_paid: 12500,
                    currency: "INR",
                    notes: { userId: ids.user, eventId: ids.event },
                }),
            },
            payments: {
                fetch: async () => ({
                    id: paymentId,
                    order_id: orderId,
                    status: "captured",
                    amount: 12500,
                    currency: "INR",
                }),
            },
        },
        EventModel: { findById: async () => event },
        ParticipantModel: {
            findOne: async (query) => {
                calls.queries.push(query);
                return null;
            },
            create: async (data) => {
                calls.created = data;
                return data;
            },
        },
        logger: { error: () => assert.fail("valid payment should not log an error") },
    });
    const req = {
        user: { id: ids.user },
        body: {
            razorpay_order_id: orderId,
            razorpay_payment_id: paymentId,
            razorpay_signature: signature,
            eventId: ids.event,
            name: "Student",
            email: "student@example.com",
            phone: "1234567890",
            user: "attacker-user",
            paymentStatus: "failed",
            unexpected: "not persisted",
        },
    };
    return { handler, req, ids, calls, signature, secret, orderId, paymentId };
};

test("payment signature is checked and participant payload is restricted", () => {
    const { signature, secret, orderId, paymentId } = paymentFixture();
    const { isValidSignature } = require("../controllers/verifyPayment");
    assert.equal(isValidSignature(orderId, paymentId, signature, secret), true);
    const tampered = `${signature[0] === "0" ? "1" : "0"}${signature.slice(1)}`;
    assert.equal(isValidSignature(orderId, paymentId, tampered, secret), false);

    const details = participantInput({
        name: "  Student  ",
        email: "Student@Example.com",
        phone: "1234567890",
        user: "attacker",
        paymentStatus: "failed",
    });
    assert.deepEqual(details, {
        name: "Student",
        email: "student@example.com",
        phone: "1234567890",
        college: "",
        year: null,
        emergencyContact: "",
        requirements: "",
    });
    assert.equal(participantInput({ name: { $ne: "" } }), null);
});

test("verified payment binds to authenticated order metadata and ignores client-controlled fields", async () => {
    const { handler, req, ids, calls } = paymentFixture();
    const res = response();
    await handler(req, res);

    assert.equal(res.statusCode, 200);
    assert.equal(res.body.success, true);
    assert.equal(calls.created.user, ids.user);
    assert.equal(calls.created.event, ids.event);
    assert.equal(calls.created.paymentStatus, "paid");
    assert.equal(calls.created.unexpected, undefined);
    assert.equal(calls.created.user, ids.user);
});

test("payment verification rejects an order mismatch and duplicate registration", async () => {
    const mismatch = paymentFixture();
    mismatch.req.user.id = "507f1f77bcf86cd799439033";
    const mismatchResponse = response();
    await mismatch.handler(mismatch.req, mismatchResponse);
    assert.equal(mismatchResponse.statusCode, 400);
    assert.equal(mismatch.calls.created, null);

    const duplicate = paymentFixture();
    duplicate.handler = createVerifyPayment({
        env: { RAZORPAY_KEY_SECRET: duplicate.secret },
        paymentClient: {
            orders: { fetch: async () => ({
                id: duplicate.orderId, status: "paid", amount: 12500, amount_paid: 12500,
                currency: "INR",
                notes: { userId: duplicate.ids.user, eventId: duplicate.ids.event },
            }) },
            payments: { fetch: async () => ({
                id: duplicate.paymentId, order_id: duplicate.orderId,
                status: "captured", amount: 12500, currency: "INR",
            }) },
        },
        EventModel: { findById: async () => ({ _id: duplicate.ids.event, registrationFee: 125 }) },
        ParticipantModel: { findOne: async () => ({ _id: "already-registered" }) },
        logger: { error: () => assert.fail("duplicate should be handled without exception") },
    });
    const duplicateResponse = response();
    await duplicate.handler(duplicate.req, duplicateResponse);
    assert.equal(duplicateResponse.statusCode, 409);
});
