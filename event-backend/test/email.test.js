const test = require("node:test");
const assert = require("node:assert/strict");
const { createEmailSender } = require("../config/nodemailer");

const createLogger = () => {
    const messages = [];
    return {
        messages,
        info: (...args) => messages.push(args.join(" ")),
        warn: (...args) => messages.push(args.join(" ")),
        error: (...args) => messages.push(args.join(" ")),
    };
};

test("Resend acceptance stops fallback and diagnostics do not expose sensitive values", async () => {
    const logger = createLogger();
    const recipient = "person@example.com";
    const otp = "431207";
    const credential = "resend-secret-value";
    let request;
    const { sendOTPEmail } = createEmailSender({
        env: { RESEND_API_KEY: credential },
        fetchImpl: async (url, options) => {
            request = { url, options };
            return { ok: true, status: 200, json: async () => ({ id: "request-123" }) };
        },
        logger,
    });

    const result = await sendOTPEmail(recipient, otp);

    assert.equal(result.success, true);
    assert.equal(result.provider, "Resend");
    assert.equal(result.messageId, "request-123");
    assert.equal(request.url, "https://api.resend.com/emails");
    assert.equal(request.options.headers.Authorization, `Bearer ${credential}`);
    assert.match(JSON.parse(request.options.body).html, new RegExp(otp));
    const logs = logger.messages.join("\n");
    assert.equal(logs.includes(recipient), false);
    assert.equal(logs.includes(otp), false);
    assert.equal(logs.includes(credential), false);
});

test("provider rejection falls through to SMTP using configured host and port", async () => {
    const logger = createLogger();
    const attemptedUrls = [];
    const transportOptions = [];
    const { sendOTPEmail } = createEmailSender({
        env: {
            RESEND_API_KEY: "resend-key",
            BREVO_API_KEY: "brevo-key",
            BREVO_FROM: "verified@example.com",
            MAIL_USER: "smtp-user",
            MAIL_PASS: "smtp-password",
            MAIL_HOST: "smtp.custom.test",
            MAIL_PORT: "2525",
        },
        fetchImpl: async (url) => {
            attemptedUrls.push(url);
            return { ok: false, status: 401, json: async () => ({ message: "do not log response body" }) };
        },
        createTransport: (options) => {
            transportOptions.push(options);
            return { sendMail: async () => ({ messageId: "smtp-123" }) };
        },
        logger,
    });

    const result = await sendOTPEmail("person@example.com", "123456");

    assert.equal(result.success, true);
    assert.equal(result.provider, "SMTP");
    assert.deepEqual(attemptedUrls, [
        "https://api.resend.com/emails",
        "https://api.brevo.com/v3/smtp/email",
    ]);
    assert.equal(transportOptions.length, 1);
    assert.equal(transportOptions[0].host, "smtp.custom.test");
    assert.equal(transportOptions[0].port, 2525);
    assert.equal(transportOptions[0].secure, false);
    assert.equal(logger.messages.join("\n").includes("do not log response body"), false);
});

test("SMTP retries the alternate standard port and reports total failure safely", async () => {
    const logger = createLogger();
    const attemptedPorts = [];
    const credential = "smtp-secret-value";
    const otp = "839102";
    const recipient = "person@example.com";
    const { sendOTPEmail } = createEmailSender({
        env: {
            MAIL_USER: "smtp-user",
            MAIL_PASS: credential,
            MAIL_HOST: "smtp.gmail.com",
            MAIL_PORT: "587",
        },
        createTransport: (options) => {
            attemptedPorts.push(options.port);
            return {
                sendMail: async () => {
                    const error = new Error(`failure for ${recipient}`);
                    error.code = "ECONNECTION";
                    throw error;
                },
            };
        },
        logger,
    });

    const result = await sendOTPEmail(recipient, otp);

    assert.equal(result.success, false);
    assert.deepEqual(attemptedPorts, [587, 465]);
    const logs = logger.messages.join("\n");
    assert.equal(logs.includes(recipient), false);
    assert.equal(logs.includes(otp), false);
    assert.equal(logs.includes(credential), false);
});

test("malformed provider response body does not prevent accepted send", async () => {
    const { sendOTPEmail } = createEmailSender({
        env: { RESEND_API_KEY: "resend-key" },
        fetchImpl: async () => ({
            ok: true,
            status: 202,
            json: async () => { throw new Error("invalid json"); },
        }),
        logger: createLogger(),
    });

    const result = await sendOTPEmail("person@example.com", "102938");

    assert.equal(result.success, true);
    assert.equal(result.provider, "Resend");
    assert.equal(result.messageId, undefined);
});
