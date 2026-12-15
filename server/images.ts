import { rateLimit } from "express-rate-limit";
import { Router } from "express";
import multer from "multer";
import sharp from "sharp";
import { v2 as cloud } from "cloudinary";
import { randomUUID } from "node:crypto";
import { Schema, model } from "mongoose";
import { guard, requireThat } from "./auth.js";
import { Issue } from "./issues.js";
export const Photo = model(
  "Photo",
  new Schema(
    { key: { type: String, unique: true }, owner: Schema.Types.ObjectId },
    { timestamps: true },
  ),
);
export async function ownPhotos(ids: string[], owner: string) {
  requireThat(
    (await Photo.countDocuments({ owner, key: { $in: ids } })) === ids.length,
    "Invalid photograph",
  );
}
export const images = Router();
images.use(guard());
const upload = multer({
  limits: { fileSize: 5 * 1024 * 1024, files: 1, fields: 0 },
});
export async function cleanImage(file: Express.Multer.File) {
  const input = sharp(file.buffer, { limitInputPixels: 24000000 });
  const meta = await input.metadata().catch(() => null);
  requireThat(
    meta &&
      ["png", "jpeg", "webp"].includes(meta.format) &&
      file.mimetype === "image/" + meta.format,
    "Choose a JPEG, PNG or WebP photograph",
  );
  return input
    .rotate()
    .resize({
      width: 1800,
      height: 1800,
      fit: "inside",
      withoutEnlargement: true,
    })
    .jpeg()
    .toBuffer();
}
images.post(
  "/",
  rateLimit({
    windowMs: 60000,
    limit: 15,
    message: { error: "Please wait before uploading more photos" },
  }),
  upload.single("photo"),
  async (req, res) => {
    requireThat(req.file, "Choose a photograph");
    const buffer = await cleanImage(req.file);
    requireThat(
      process.env.CLOUDINARY_URL,
      "Image storage is not configured",
      503,
    );
    const key = randomUUID();
    await cloud.uploader.upload(
      "data:image/jpeg;base64," + buffer.toString("base64"),
      { public_id: key, type: "authenticated", overwrite: false },
    );
    await Photo.create({ key, owner: res.locals.user.id });
    res.status(201).json({ key });
  },
);
images.get("/:key", async (req, res) => {
  const { key } = req.params,
    u = res.locals.user;
  const scope =
    u.role === "Citizen"
      ? { owner: u.id }
      : u.role === "Officer"
        ? {
            department: u.department,
            $or: [{ officer: null }, { officer: u._id }],
          }
        : {};
  requireThat(
    await Issue.exists({
      $and: [scope, { $or: [{ photos: key }, { "timeline.photos": key }] }],
    }),
    "Photo unavailable",
    404,
  );
  res.redirect(
    cloud.utils.private_download_url(key, "jpg", {
      type: "authenticated",
      expires_at: Math.floor(Date.now() / 1000) + 60,
    }),
  );
});
