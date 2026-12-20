const fs = require("node:fs/promises");
const cloudinary = require("cloudinary").v2;

const isFileSupported = (type, supportedTypes) => supportedTypes.includes(type);

const isSupportedImage = async (file) => {
  if (!file || !file.tempFilePath || file.size > 5 * 1024 * 1024) return false;
  const extension = file.name?.split(".").pop()?.toLowerCase();
  if (!["jpg", "jpeg", "png"].includes(extension)) return false;

  let handle;
  try {
    handle = await fs.open(file.tempFilePath, "r");
    const header = Buffer.alloc(8);
    const { bytesRead } = await handle.read(header, 0, header.length, 0);
    const isPng = bytesRead >= 8 && header.equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
    const isJpeg = bytesRead >= 3 && header[0] === 0xff && header[1] === 0xd8 && header[2] === 0xff;
    return (extension === "png" && isPng) || (["jpg", "jpeg"].includes(extension) && isJpeg);
  } catch {
    return false;
  } finally {
    await handle?.close();
  }
}

const uploadFileToCloudinary = async (file, folder, quality) => {
  const options = {
    folder: folder,
    quality: quality || "auto",
  }; 
  
  const result = await cloudinary.uploader.upload(
    file.tempFilePath,
    options
  );

  return result;
};

module.exports = {
    uploadFileToCloudinary, isFileSupported, isSupportedImage
  };
  

