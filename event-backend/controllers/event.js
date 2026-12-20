const Event = require("../models/events");
const { uploadFileToCloudinary } = require("../controllers/fileUpload");
const { isSupportedImage } = require("./fileUpload");
const mongoose = require("mongoose");

// ================= CREATE EVENT =================
exports.createEvent = async (req, res) => {
  try {
    // ✅ get all fields from frontend
    const {
      title,
      description,
      clubId,
      date,
      time,
      location, 
      registrationFee,
    } = req.body;

    const fee = Number(registrationFee);
    const image = req.files?.image;
    if (
      typeof title !== "string" ||
      title.trim().length < 1 ||
      title.trim().length > 160 ||
      typeof description !== "string" ||
      description.trim().length < 1 ||
      description.length > 10000 ||
      typeof date !== "string" ||
      date.trim().length < 1 ||
      date.length > 40 ||
      typeof time !== "string" ||
      time.trim().length < 1 ||
      time.length > 40 ||
      typeof location !== "string" ||
      location.trim().length < 1 ||
      location.length > 300 ||
      !mongoose.isValidObjectId(clubId) ||
      !Number.isFinite(fee) ||
      fee < 0 ||
      fee > 1000000
    ) {
      return res.status(400).json({
        success: false,
        message: "Event details are invalid",
      });
    }
    if (!(await isSupportedImage(image))) {
      return res.status(400).json({
        success: false,
        message: "Upload a valid JPEG or PNG image under 5 MB",
      });
    }

    // upload image to cloudinary
    const response = await uploadFileToCloudinary(
      image,
      "eventImages",
      40 // compression quality
    );

    // ✅ create event in DB with new fields
    const event = await Event.create({
      title: title.trim(),
      description: description.trim(),
      image: response.secure_url,
      club: clubId,
      date: date.trim(),
      time: time.trim(),
      location: location.trim(),
      registrationFee: fee,
    });

    res.status(200).json({
      success: true,
      event,
      message: "Event created successfully",
    });

  } catch (error) {
    console.error("[EVENT] Create failed", error?.name || "Error");
    res.status(500).json({
      success: false,
      message: "Error creating event",
    });
  }
};

// ================= GET CLUB EVENTS =================
exports.getClubEvents = async (req, res) => {
  try {
    const { clubId } = req.params;

    // ✅ fetch events of specific club
    const events = await Event.find({ club: clubId })
      .sort({ createdAt: -1 });

    res.status(200).json({
      success: true,
      events,
    });

  } catch (error) {
    console.error("[EVENT] Club event fetch failed", error?.name || "Error");
    res.status(500).json({
      success: false,
      message: "Error fetching events",
    });
  }
};

// ================= GET SINGLE EVENT =================
exports.getSingleEvent = async (req, res) => {
  try {
    const { eventId } = req.params;

    const event = await Event.findById(eventId)
      .populate("club", "name");

    res.status(200).json({
      success: true,
      event,
    });

  } catch (error) {
    res.status(500).json({
      success: false,
      message: "Error fetching event",
    });
  }
};

exports.deleteEvent = async (req, res) => {
  try {
    await Event.findByIdAndDelete(req.params.id);
    res.json({ 
      success: true,
      message: "Event deleted successfully" 
    });
  } catch (error) {
    console.error("[EVENT] Delete failed", error?.name || "Error");
    res.status(500).json({ 
      success: false,
      message: "Error deleting event" 
    });
  }
};
// ================= GET ALL EVENTS =================
exports.getAllEvents = async (req, res) => {
  try {
    const events = await Event.find().sort({ createdAt: -1 });
    res.status(200).json({ success: true, events });
  } catch (error) {
    console.error("[EVENT] List fetch failed", error?.name || "Error");
    res.status(500).json({ success: false, message: "Error fetching events" });
  }
};