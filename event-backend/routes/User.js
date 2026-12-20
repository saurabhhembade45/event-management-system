const express = require('express'); 
const router = express.Router(); 

const { register, login, verifyOTP, resendOTP } = require("../controllers/auth");
const { authRateLimit } = require("../middleware/requestSecurity");

router.post("/register", authRateLimit, register);
router.post("/login", authRateLimit, login);
router.post("/verify-otp", authRateLimit, verifyOTP);
router.post("/resend-otp", authRateLimit, resendOTP);

const { auth } = require("../middleware/authrz");
const { logout } = require("../controllers/auth");

router.get("/dashboard", auth, (req, res) => {
    res.json({
        success: true,
        message: "Welcome to protected route",
        user: req.user
    });
    router.post("/logout", logout);
});

module.exports = router;
