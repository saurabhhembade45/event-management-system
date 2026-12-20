const express = require("express");
const router = express.Router();

const { auth } = require("../middleware/authrz");
const { isAdmin } = require("../middleware/isAdmin");
const { validateObjectIdParam } = require("../middleware/requestSecurity");
const { createEvent, getClubEvents, getSingleEvent, deleteEvent, getAllEvents } = require("../controllers/event");

// create event (protected)
router.post("/createEvent", auth, isAdmin, createEvent);

router.get("/getAllEvents", getAllEvents); 

// get events of club
router.get("/club/:clubId", validateObjectIdParam("clubId"), getClubEvents);

router.get("/:eventId", validateObjectIdParam("eventId"), getSingleEvent);

router.delete("/deleteEvent/:id", auth, isAdmin, validateObjectIdParam("id"), deleteEvent); 


module.exports = router;