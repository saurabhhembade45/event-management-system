const express = require("express");
const router = express.Router();

const {getMyParticipations} = require("../controllers/getParticipants");
const { auth } = require("../middleware/authrz"); 
const { checkParticipation } = require("../controllers/participantCheck"); 
const { getParticipantCount } = require("../controllers/getParticipants"); 
const { validateObjectIdParam } = require("../middleware/requestSecurity");

router.get("/count/:eventId", validateObjectIdParam("eventId"), getParticipantCount);
router.get("/my", auth, getMyParticipations);
router.get("/check/:eventId", auth, validateObjectIdParam("eventId"), checkParticipation);   

module.exports = router; 