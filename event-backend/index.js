const express = require("express");
require("dotenv").config({ path: require("path").join(__dirname, ".env") });
if (!process.env.JWT_SECRET) {
  throw new Error("JWT_SECRET must be configured before starting the API");
}
const cors = require("cors");
const helmet = require("helmet");
const cookieParser = require("cookie-parser");
const userRoutes = require("./routes/User");
const clubRoutes = require("./routes/clubRoutes");
const eventRoutes = require("./routes/eventRoutes");
const paymentRoutes = require("./routes/paymentRoutes");
const participantRoutes = require("./routes/participantRoute");
const { connectDB } = require("./config/database");
const app = express();
const fileUpload = require("express-fileupload");
const {
  rejectMongoOperators,
  rejectUntrustedMutationOrigin,
} = require("./middleware/requestSecurity");

const allowedOrigins = [
  "https://eventopia-evm.vercel.app",
  "http://localhost:5173",
  "http://127.0.0.1:5173",
  ...(process.env.CORS_ORIGINS || "")
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean),
];

app.use(cors({
  origin: (origin, callback) => {
    if (!origin || allowedOrigins.includes(origin)) {
      return callback(null, true);
    }

    return callback(null, false);
  },
  credentials: true,
  methods: ["GET", "POST", "PUT", "DELETE"],
}));

app.use(rejectUntrustedMutationOrigin(allowedOrigins));
app.use(helmet());
app.use(express.json({ limit: "1mb" }));
app.use(express.urlencoded({ extended: false, limit: "1mb" }));
app.use(cookieParser());
app.use(rejectMongoOperators);

app.use(
  fileUpload({
    useTempFiles: true,
    tempFileDir: "./tmp/",
    limits: { fileSize: 5 * 1024 * 1024, files: 1, fieldSize: 1024 * 1024 },
    abortOnLimit: true,
  })
);

app.use("/api/v1", userRoutes);

connectDB();

app.use("/api/v1/clubs", clubRoutes);
app.use("/api/v1/events", eventRoutes);
app.use("/api/v1/payment", paymentRoutes);
app.use("/api/v1/participants", participantRoutes);

const PORT = process.env.PORT || 3000;

const { cloudinaryConnect } = require("./config/cloudinary");
cloudinaryConnect();

app.listen(PORT, "0.0.0.0", () => {
  console.log(`Server running on port ${PORT}`);
});