const Club = require("../models/clubs");
const { uploadFileToCloudinary, isSupportedImage } = require("./fileUpload");


// ================= CREATE CLUB ================= 
exports.createClub = async (req, res) => {
  try {
    const { name, description } = req.body;

    const image = req.files?.image;
    if (
      typeof name !== "string" ||
      name.trim().length < 1 ||
      name.trim().length > 120 ||
      typeof description !== "string" ||
      description.trim().length < 1 ||
      description.length > 5000
    ) {
      return res.status(400).json({
        success: false,
        message: "Club name and description are invalid",
      });
    }
    if (!(await isSupportedImage(image))) {
      return res.status(400).json({
        success: false,
        message: "Upload a valid JPEG or PNG image under 5 MB",
      });
    }

    const userId = req.user.id;
    const response = await uploadFileToCloudinary(image, "clubImages", 50);
    const club = await Club.create({
      name: name.trim(),
      description: description.trim(),
      image: response.secure_url,
      createdBy: userId,
    });
    res.status(200).json({
      success: true,
      message: "Club created successfully",
      club,
    });

  } catch (error) {
    console.error("[CLUB] Create failed", error?.name || "Error");
    res.status(500).json({
      success: false,
      message: "Error creating club",
    });
  }
}; 

exports.deleteClub = async (req, res) => {
  try {
    await Club.findByIdAndDelete(req.params.id);
    res.json({ message: "Club deleted successfully" });
  } catch (error) {
    res.status(500).json({ message: "Error deleting club" });
  }
};