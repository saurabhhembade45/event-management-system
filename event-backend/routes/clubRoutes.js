const express = require('express'); 
const router = express.Router(); 

const {auth} = require("../middleware/authrz"); 
const { isAdmin } = require("../middleware/isAdmin");

const {createClub, deleteClub} = require("../controllers/club");
const {getAllClubs} = require("../controllers/getClub");  
const { validateObjectIdParam } = require("../middleware/requestSecurity");


router.post("/createClub", auth, isAdmin, createClub);
router.get("/getClubs", getAllClubs); 
router.delete("/deleteClub/:id", auth, isAdmin, validateObjectIdParam("id"), deleteClub); 

module.exports = router; 