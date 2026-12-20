const { randomInt } = require("node:crypto");
const User = require("../models/user");
const OTP = require("../models/OTP");
const bcrypt = require("bcrypt");
const jwt = require("jsonwebtoken");
const { sendOTPEmail } = require("../config/nodemailer");
const {
    MAX_OTP_ATTEMPTS,
    isOtpLocked,
    recordFailedOtpAttempt,
} = require("../middleware/otpAttempts");

const OTP_TTL_MS = 5 * 60 * 1000;
const RESEND_COOLDOWN_MS = 60 * 1000;
const SESSION_TTL_MS = 2 * 60 * 60 * 1000;

const generateOTP = () => randomInt(100000, 1000000).toString();
const safeErrorCode = (error, fallback) =>
    typeof error?.code === "string" && /^[A-Z0-9_-]{1,40}$/i.test(error.code)
        ? error.code
        : fallback;

const isOtpExpired = (otpRecord) => {
    const createdAt = new Date(otpRecord.createdAt).getTime();
    return !Number.isFinite(createdAt) || Date.now() - createdAt >= OTP_TTL_MS;
};

const deliverOTP = async (email, otp) => {
    try {
        const result = await sendOTPEmail(email, otp);
        return result?.success === true;
    } catch (error) {
        const code = safeErrorCode(error, "delivery_failed");
        console.error(`[AUTH] OTP email delivery failed (${code})`);
        return false;
    }
};

const sessionCookieOptions = () => {
    const secure = process.env.NODE_ENV === "production";
    return {
        httpOnly: true,
        secure,
        sameSite: secure ? "none" : "lax",
        path: "/",
        maxAge: SESSION_TTL_MS,
    };
};

const createSession = (res, user) => {
    if (!process.env.JWT_SECRET) throw new Error("JWT secret is not configured");
    const payload = {
        id: user._id,
        email: user.email,
        role: user.role,
        username: user.username,
        name: user.username,
    };
    const token = jwt.sign(payload, process.env.JWT_SECRET, {
        algorithm: "HS256",
        expiresIn: "2h",
    });
    res.cookie("eventopia_session", token, sessionCookieOptions());
};

const publicUser = (user) => ({
    id: user._id,
    username: user.username,
    email: user.email,
    role: user.role,
    college: user.college,
    isEmailVerified: user.isEmailVerified,
});

const makeOtpRecord = async ({ email, username, password, college, role }) => {
    const rawOtp = generateOTP();
    const hashedOtp = await bcrypt.hash(rawOtp, 10);
    const record = await OTP.create({
        email,
        otp: hashedOtp,
        username,
        password,
        college,
        role: role || "Student",
        createdAt: new Date(),
        lastSentAt: new Date(),
    });
    return { record, rawOtp };
};

const makeOtpRecordForUser = (user) =>
    makeOtpRecord({
        email: user.email,
        username: user.username,
        password: user.password,
        college: user.college,
        role: user.role,
    });

const deliveryFailure = (res, email) =>
    res.status(502).json({
        success: false,
        requiresVerification: true,
        deliveryFailed: true,
        email,
        message: "Your registration is pending, but the email provider could not accept the verification code. Please try again shortly.",
    });

const sendAndRespond = async (res, email, otp, { status = 200, message } = {}) => {
    if (!(await deliverOTP(email, otp))) {
        return deliveryFailure(res, email);
    }
    return res.status(status).json({
        success: true,
        requiresVerification: true,
        email,
        message: message || "Verification code accepted for delivery. Check your email and spam folder.",
    });
};

exports.register = async (req, res) => {
    try {
        const { username, password, college } = req.body;
        const email = typeof req.body.email === "string" ? req.body.email.trim().toLowerCase() : "";
        if (
            typeof username !== "string" || username.trim().length < 1 || username.trim().length > 100 ||
            !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
            typeof password !== "string" || password.length < 8 || password.length > 128 ||
            !["DY Patil Pune", "COEP Pune", "VIT Pune", "PCCOE Pune", "MIT WPU"].includes(college)
        ) {
            return res.status(400).json({
                success: false,
                message: "Provide a valid name, email, password, and college",
            });
        }

        const existingUser = await User.findOne({ email });
        if (existingUser?.isEmailVerified) {
            return res.status(400).json({
                success: false,
                message: "User already registered with this email. Please log in.",
            });
        }

        const pending = await OTP.findOne({ email });
        if (pending) {
            return res.status(409).json({
                success: false,
                requiresVerification: true,
                email,
                message: "A registration is already awaiting email verification. Use resend code to try delivery again.",
            });
        }

        let rawOtp;
        if (existingUser) {
            ({ rawOtp } = await makeOtpRecordForUser(existingUser));
        } else {
            const hashedPass = await bcrypt.hash(password, 10);
            const adminEmail = process.env.ADMIN_EMAIL?.trim().toLowerCase();
            const role = adminEmail && email.trim().toLowerCase() === adminEmail ? "Admin" : "Student";
            ({ rawOtp } = await makeOtpRecord({
                email,
                username,
                password: hashedPass,
                college,
                role,
            }));
        }

        return sendAndRespond(res, email, rawOtp, {
            message: "Verification code accepted for delivery. Check your email and spam folder.",
        });
    } catch (error) {
        const code = safeErrorCode(error, "registration_failed");
        console.error(`[AUTH] Registration failed (${code})`);
        return res.status(500).json({
            success: false,
            message: "Registration failed",
        });
    }
};

exports.verifyOTP = async (req, res) => {
    try {
        const email = typeof req.body.email === "string" ? req.body.email.trim().toLowerCase() : "";
        const otp = typeof req.body.otp === "string" || typeof req.body.otp === "number"
            ? String(req.body.otp)
            : "";
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !/^\d{6}$/.test(otp)) {
            return res.status(400).json({
                success: false,
                message: "Email and OTP are required",
            });
        }

        const existingUser = await User.findOne({ email });
        if (existingUser?.isEmailVerified) {
            return res.status(400).json({
                success: false,
                message: "Email is already verified. Please log in.",
            });
        }

        const otpRecord = await OTP.findOne({ email });
        if (!otpRecord || isOtpExpired(otpRecord)) {
            return res.status(400).json({
                success: false,
                message: "OTP has expired or registration session was not found. Request a new code.",
            });
        }
        if (isOtpLocked(otpRecord)) {
            return res.status(429).json({
                success: false,
                message: "Too many incorrect codes. Request a new code after the lock expires.",
            });
        }

        const isOTPValid = await bcrypt.compare(otp.toString(), otpRecord.otp);
        if (!isOTPValid) {
            recordFailedOtpAttempt(otpRecord);
            await otpRecord.save();
            return res.status(400).json({
                success: false,
                attemptsRemaining: Math.max(0, MAX_OTP_ATTEMPTS - otpRecord.failedAttempts),
                message: otpRecord.failedAttempts >= MAX_OTP_ATTEMPTS
                    ? "Too many incorrect codes. Request a new code after the lock expires."
                    : "Invalid OTP. Please check the code and try again.",
            });
        }

        let user = existingUser;
        if (user) {
            user.isEmailVerified = true;
            await user.save();
        } else {
            user = await User.create({
                username: otpRecord.username,
                email: otpRecord.email,
                password: otpRecord.password,
                college: otpRecord.college,
                role: otpRecord.role || "Student",
                isEmailVerified: true,
            });
        }

        await OTP.deleteOne({ _id: otpRecord._id });

        createSession(res, user);

        return res.status(201).json({
            success: true,
            user: publicUser(user),
            message: "Registration & email verification successful! Welcome to Eventopia 🎉",
        });
    } catch (error) {
        const code = safeErrorCode(error, "verification_failed");
        console.error(`[AUTH] OTP verification failed (${code})`);
        return res.status(500).json({
            success: false,
            message: "OTP verification failed",
        });
    }
};

exports.resendOTP = async (req, res) => {
    try {
        const email = typeof req.body.email === "string" ? req.body.email.trim().toLowerCase() : "";
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
            return res.status(400).json({
                success: false,
                message: "Email is required",
            });
        }

        const existingUser = await User.findOne({ email });
        if (existingUser?.isEmailVerified) {
            return res.status(400).json({
                success: false,
                message: "Account is already verified. Please log in.",
            });
        }

        let pendingOTP = await OTP.findOne({ email });
        if (pendingOTP && isOtpLocked(pendingOTP)) {
            const retryAfterSeconds = Math.ceil((pendingOTP.lockedUntil - new Date()) / 1000);
            return res.status(429).json({
                success: false,
                retryAfterSeconds,
                message: `Too many incorrect codes. Try again in ${retryAfterSeconds} seconds.`,
            });
        }
        if (!pendingOTP && existingUser) {
            const generated = await makeOtpRecordForUser(existingUser);
            pendingOTP = generated.record;
            return sendAndRespond(res, email, generated.rawOtp, {
                message: "Verification code accepted for delivery. Check your email and spam folder.",
            });
        }
        if (!pendingOTP) {
            return res.status(404).json({
                success: false,
                message: "No pending registration found for this email. Please sign up again.",
            });
        }

        const elapsedMs = Date.now() - new Date(pendingOTP.lastSentAt || 0).getTime();
        if (elapsedMs < RESEND_COOLDOWN_MS) {
            const remaining = Math.ceil((RESEND_COOLDOWN_MS - elapsedMs) / 1000);
            return res.status(429).json({
                success: false,
                requiresVerification: true,
                message: `Please wait ${remaining} seconds before requesting a new OTP.`,
                retryAfterSeconds: remaining,
            });
        }

        const rawOtp = generateOTP();
        pendingOTP.otp = await bcrypt.hash(rawOtp, 10);
        pendingOTP.createdAt = new Date();
        pendingOTP.lastSentAt = new Date();
        pendingOTP.failedAttempts = 0;
        pendingOTP.lockedUntil = null;
        await pendingOTP.save();

        return sendAndRespond(res, email, rawOtp, {
            message: "A new verification code was accepted for delivery. Check your email and spam folder.",
        });
    } catch (error) {
        const code = safeErrorCode(error, "resend_failed");
        console.error(`[AUTH] OTP resend failed (${code})`);
        return res.status(500).json({
            success: false,
            message: "Failed to resend OTP",
        });
    }
};

exports.login = async (req, res) => {
    try {
        const email = typeof req.body.email === "string" ? req.body.email.trim().toLowerCase() : "";
        const { password } = req.body;
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || typeof password !== "string" || password.length > 128) {
            return res.status(400).json({
                success: false,
                message: "Please provide email and password",
            });
        }

        const user = await User.findOne({ email });
        if (!user) {
            const pendingOTP = await OTP.findOne({ email });
            if (pendingOTP?.password && await bcrypt.compare(password, pendingOTP.password)) {
                return res.status(403).json({
                    success: false,
                    requiresVerification: true,
                    isEmailVerified: false,
                    email,
                    message: "Your registration is awaiting email verification.",
                });
            }
            return res.status(401).json({
                success: false,
                message: "User not registered",
            });
        }

        const isPasswordMatch = await bcrypt.compare(password, user.password);
        if (!isPasswordMatch) {
            return res.status(401).json({
                success: false,
                message: "Incorrect password for this mail",
            });
        }

        if (!user.isEmailVerified) {
            let pendingOTP = await OTP.findOne({ email });
            let deliveryFailed = false;
            if (!pendingOTP || isOtpExpired(pendingOTP)) {
                const generated = pendingOTP
                    ? { record: pendingOTP, rawOtp: generateOTP() }
                    : await makeOtpRecordForUser(user);
                if (pendingOTP) {
                    generated.record.otp = await bcrypt.hash(generated.rawOtp, 10);
                    generated.record.createdAt = new Date();
                    generated.record.lastSentAt = new Date();
                    generated.record.failedAttempts = 0;
                    generated.record.lockedUntil = null;
                    await generated.record.save();
                }
                deliveryFailed = !(await deliverOTP(email, generated.rawOtp));
            }

            return res.status(deliveryFailed ? 502 : 403).json({
                success: false,
                requiresVerification: true,
                deliveryFailed,
                isEmailVerified: false,
                email: user.email,
                message: deliveryFailed
                    ? "Your account is awaiting verification, but the email provider could not accept a code. Please try resend shortly."
                    : "Please verify your email before logging in.",
            });
        }

        createSession(res, user);

        return res.status(200).json({
            success: true,
            user: publicUser(user),
            message: "login Successfull",
        });
    } catch (error) {
        const code = safeErrorCode(error, "login_failed");
        console.error(`[AUTH] Login failed (${code})`);
        return res.status(500).json({
            success: false,
            message: "Login failed",
        });
    }
};

exports.logout = (req, res) => {
    const { maxAge, ...clearOptions } = sessionCookieOptions();
    res.clearCookie("eventopia_session", clearOptions);
    return res.status(200).json({
        success: true,
        message: "Logged out",
    });
};
