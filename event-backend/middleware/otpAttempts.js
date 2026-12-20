const MAX_OTP_ATTEMPTS = 5;
const OTP_LOCK_DURATION_MS = 5 * 60 * 1000;

const isOtpLocked = (otpRecord, now = Date.now()) =>
    otpRecord.lockedUntil && new Date(otpRecord.lockedUntil).getTime() > now;

const recordFailedOtpAttempt = (otpRecord, now = Date.now()) => {
    otpRecord.failedAttempts = Math.min(
        MAX_OTP_ATTEMPTS,
        (otpRecord.failedAttempts || 0) + 1
    );
    if (otpRecord.failedAttempts >= MAX_OTP_ATTEMPTS) {
        otpRecord.lockedUntil = new Date(now + OTP_LOCK_DURATION_MS);
    }
    return otpRecord.failedAttempts;
};

module.exports = {
    MAX_OTP_ATTEMPTS,
    isOtpLocked,
    recordFailedOtpAttempt,
};
