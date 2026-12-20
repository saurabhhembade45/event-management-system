const jwt = require("jsonwebtoken");

exports.auth = (req, res, next) => {
    const cookieToken = req.cookies?.eventopia_session;
    const authorization = req.get("Authorization");
    const bearerToken = authorization?.match(/^Bearer ([^\s]+)$/)?.[1];
    const token = cookieToken || bearerToken;

    if (!token || !process.env.JWT_SECRET) {
        return res.status(401).json({
            success: false,
            message: "Authentication required",
        });
    }

    try {
        req.user = jwt.verify(token, process.env.JWT_SECRET, {
            algorithms: ["HS256"],
        });
        if (cookieToken && !["GET", "HEAD", "OPTIONS"].includes(req.method) &&
            req.get("X-Eventopia-Request") !== "1") {
            return res.status(403).json({
                success: false,
                message: "Request verification failed",
            });
        }
        return next();
    } catch {
        return res.status(401).json({
            success: false,
            message: "Authentication token is invalid or expired",
        });
    }
}