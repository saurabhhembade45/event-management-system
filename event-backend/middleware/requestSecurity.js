const mongoose = require("mongoose");

const containsMongoOperator = (value, depth = 0) => {
    if (depth > 20) return true;
    if (Array.isArray(value)) {
        return value.some((item) => containsMongoOperator(item, depth + 1));
    }
    if (!value || typeof value !== "object") return false;

    return Object.entries(value).some(([key, child]) =>
        key.startsWith("$") || key.includes(".") || containsMongoOperator(child, depth + 1)
    );
};

exports.rejectMongoOperators = (req, res, next) => {
    if (
        containsMongoOperator(req.body) ||
        containsMongoOperator(req.params) ||
        (req.body?.eventId && !mongoose.isValidObjectId(req.body.eventId))
    ) {
        return res.status(400).json({
            success: false,
            message: "Invalid request data",
        });
    }
    next();
};

exports.rejectUntrustedMutationOrigin = (allowedOrigins) => (req, res, next) => {
    if (["GET", "HEAD", "OPTIONS"].includes(req.method)) return next();

    const origin = req.get("Origin");
    if (origin && !allowedOrigins.includes(origin)) {
        return res.status(403).json({
            success: false,
            message: "Request origin is not allowed",
        });
    }
    next();
};

exports.validateObjectIdParam = (...paramNames) => (req, res, next) => {
    const invalid = paramNames.some((paramName) =>
        !mongoose.isValidObjectId(req.params[paramName])
    );
    if (invalid) {
        return res.status(400).json({
            success: false,
            message: "Invalid resource identifier",
        });
    }
    next();
};

exports.authRateLimit = require("express-rate-limit").rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 30,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: {
        success: false,
        message: "Too many authentication requests. Please try again later.",
    },
});

exports.paymentRateLimit = require("express-rate-limit").rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 20,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: {
        success: false,
        message: "Too many payment requests. Please try again later.",
    },
});
