const nodemailer = require("nodemailer");
const dns = require("dns");

const safeErrorCode = (error) =>
    typeof error?.code === "string" && /^[A-Z0-9_-]{1,40}$/i.test(error.code)
        ? error.code
        : "request_failed";

if (dns.setDefaultResultOrder) {
    dns.setDefaultResultOrder("ipv4first");
}

const createEmailSender = ({
    env = process.env,
    fetchImpl = global.fetch,
    createTransport = nodemailer.createTransport,
    logger = console,
} = {}) => {
    const sendOTPEmail = async (email, otp) => {
        const mailUser = env.MAIL_USER?.trim() || "";
        const mailPass = env.MAIL_PASS?.replace(/^"|"$/g, "").trim() || "";
        const mailFrom = env.MAIL_FROM?.trim() || mailUser;
        const htmlContent = `
            <div style="font-family:Arial,sans-serif;color:#1e293b;max-width:460px;margin:auto;padding:32px">
                <h1>Verify your Eventopia email</h1>
                <p>Use this 6-digit code to complete account setup:</p>
                <p style="font-size:32px;font-weight:bold;letter-spacing:8px">${otp}</p>
                <p>This code expires in 5 minutes. Do not share it.</p>
            </div>
        `;
        const attempts = [];

        const sendHttp = async ({ provider, url, headers, body }) => {
            try {
                const response = await fetchImpl(url, {
                    method: "POST",
                    headers,
                    body: JSON.stringify(body),
                });
                let responseData = {};
                try {
                    responseData = await response.json();
                } catch {
                    responseData = {};
                }

                if (!response.ok) {
                    logger.warn(`[EMAIL] ${provider} rejected request (HTTP ${response.status})`);
                    attempts.push({ provider, reason: `http_${response.status}` });
                    return null;
                }

                logger.info(`[EMAIL] ${provider} accepted OTP email`);
                return {
                    success: true,
                    provider,
                    messageId: responseData.id || responseData.messageId,
                };
            } catch (error) {
                const code = safeErrorCode(error);
                logger.warn(`[EMAIL] ${provider} request failed (${code})`);
                attempts.push({ provider, reason: code });
                return null;
            }
        };

        const resendApiKey = env.RESEND_API_KEY?.trim();
        if (resendApiKey && fetchImpl) {
            const result = await sendHttp({
                provider: "Resend",
                url: "https://api.resend.com/emails",
                headers: {
                    Authorization: `Bearer ${resendApiKey}`,
                    "Content-Type": "application/json",
                },
                body: {
                    from: env.RESEND_FROM?.trim() || "Eventopia <onboarding@resend.dev>",
                    to: [email],
                    subject: "Your Eventopia Email Verification Code",
                    html: htmlContent,
                },
            });
            if (result) return result;
        }

        const brevoApiKey = env.BREVO_API_KEY?.trim();
        const brevoFrom = env.BREVO_FROM?.trim() || mailFrom;
        if (brevoApiKey && brevoFrom && fetchImpl) {
            const result = await sendHttp({
                provider: "Brevo",
                url: "https://api.brevo.com/v3/smtp/email",
                headers: {
                    "api-key": brevoApiKey,
                    "Content-Type": "application/json",
                },
                body: {
                    sender: { name: "Eventopia", email: brevoFrom },
                    to: [{ email }],
                    subject: "Your Eventopia Email Verification Code",
                    htmlContent,
                },
            });
            if (result) return result;
        } else if (brevoApiKey) {
            logger.warn("[EMAIL] Brevo skipped: configure BREVO_FROM or MAIL_FROM");
            attempts.push({ provider: "Brevo", reason: "sender_not_configured" });
        }

        if (mailUser && mailPass) {
            const configuredPort = Number.parseInt(env.MAIL_PORT, 10);
            const primaryPort = Number.isInteger(configuredPort) && configuredPort > 0 && configuredPort <= 65535
                ? configuredPort
                : 587;
            const ports = [primaryPort];
            if (primaryPort === 587) ports.push(465);
            if (primaryPort === 465) ports.push(587);

            for (const port of ports) {
                try {
                    const transporter = createTransport({
                        host: env.MAIL_HOST?.trim() || "smtp.gmail.com",
                        port,
                        secure: port === 465,
                        ...(port === 587 ? { requireTLS: true } : {}),
                        auth: { user: mailUser, pass: mailPass },
                        family: 4,
                        connectionTimeout: 6000,
                        greetingTimeout: 6000,
                        socketTimeout: 6000,
                    });
                    const info = await transporter.sendMail({
                        from: `"Eventopia" <${mailFrom}>`,
                        to: email,
                        subject: "Your Eventopia Email Verification Code",
                        html: htmlContent,
                    });
                    logger.info(`[EMAIL] SMTP accepted OTP email on port ${port}`);
                    return { success: true, provider: "SMTP", messageId: info.messageId };
                } catch (error) {
                    const code = safeErrorCode(error);
                    logger.warn(`[EMAIL] SMTP attempt on port ${port} failed (${code})`);
                    attempts.push({ provider: `SMTP:${port}`, reason: code });
                }
            }
        }

        logger.error("[EMAIL] No configured provider accepted the OTP email");
        return { success: false, attempts };
    };

    return { sendOTPEmail };
};

const { sendOTPEmail } = createEmailSender();

module.exports = { sendOTPEmail, createEmailSender };
