const mongoose = require("mongoose");

const otpSchema = new mongoose.Schema({
    email: {
        type: String,
        required: true,
        trim: true,
        lowercase: true,
        index: true
    },
    otp: {
        type: String,
        required: true
    },
    username: {
        type: String
    },
    password: {
        type: String
    },
    college: {
        type: String
    },
    role: {
        type: String,
        default: "Student"
    },
    createdAt: {
        type: Date,
        default: Date.now,
        expires: 300 // TTL index: automatically deletes document after 5 minutes (300s)
    },
    lastSentAt: {
        type: Date,
        default: Date.now
    },
    failedAttempts: {
        type: Number,
        default: 0,
        min: 0,
        max: 5
    },
    lockedUntil: {
        type: Date,
        default: null
    }
});

const OTP = mongoose.model("OTP", otpSchema);

module.exports = OTP;
