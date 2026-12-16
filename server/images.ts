import { store, isDemo } from "./workspace.js";
import { rateLimit } from "express-rate-limit";
import { Router } from "express";
import multer from "multer";
import sharp from "sharp";
import { v2 as cloud } from "cloudinary";
import { randomUUID } from "node:crypto";
import { Schema, model } from "mongoose";
import { guard, requireThat } from "./auth.js";
import { scopeFor } from "./access.js";
import { z } from "zod";
import { Issue } from "./issues.js";
export const Photo = model(
  "Photo",
  new Schema(
    {
      key: { type: String, unique: true },
      owner: { type: Schema.Types.ObjectId, required: true },
      temporaryBytes: { type: Buffer, select: false },
    },
    { timestamps: true },
  ),
);
export async function ownPhotos(ids: string[], owner: string) {
  requireThat(
    (await store(Photo).countDocuments({ owner, key: { $in: ids } })) ===
      ids.length,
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
    .toBuffer()
    .catch(() => {
      throw Object.assign(new Error("The image is damaged or incomplete"), {
        httpStatus: 400,
      });
    });
}
images.post(
  "/",
  rateLimit({
    windowMs: 60000,
    limit: 15,
    message: { error: "Please wait before uploading more photos" },
  }),
  upload.single("photo"),
  guard(),
  async (req, res) => {
    requireThat(req.file, "Choose a photograph");
    const buffer = await cleanImage(req.file);
    const key = randomUUID();
    if (
      isDemo() ||
      (req.app.locals.temporaryPhotos === true &&
        process.env.NODE_ENV !== "production")
    ) {
      if (isDemo())
        requireThat(
          (await store(Photo).countDocuments()) < 100 &&
            buffer.length < 1500000,
          "Demo photo limit reached. Use a smaller image or skip the attachment.",
          400,
        );
      await store(Photo).create({
        key,
        owner: res.locals.user.id,
        temporaryBytes: buffer,
      });
      res.status(201).json({ key });
      return;
    }
    requireThat(
      process.env.CLOUDINARY_URL,
      "Image storage is not configured",
      503,
    );
    await cloud.uploader.upload(
      "data:image/jpeg;base64," + buffer.toString("base64"),
      {
        public_id: key,
        asset_folder: "CivicTrack",
        type: "authenticated",
        overwrite: false,
      },
    );
    await store(Photo).create({ key, owner: res.locals.user.id });
    res.status(201).json({ key });
  },
);
images.get("/:key", async (req, res) => {
  const key = z.string().uuid().parse(req.params.key);
  const scope = scopeFor(res.locals.user);
  requireThat(
    await store(Issue).exists({
      $and: [scope, { $or: [{ photos: key }, { "timeline.photos": key }] }],
    }),
    "Photo unavailable",
    404,
  );
  if (
    isDemo() ||
    (req.app.locals.temporaryPhotos === true &&
      process.env.NODE_ENV !== "production")
  ) {
    const photo = await store(Photo).findOne({ key }).select("+temporaryBytes");
    requireThat(photo?.temporaryBytes, "Photo unavailable", 404);
    res.type("image/jpeg").send(photo.temporaryBytes);
    return;
  }
  requireThat(
    process.env.CLOUDINARY_URL,
    "Image storage is not configured",
    503,
  );
  res.redirect(
    cloud.utils.private_download_url(key, "jpg", {
      type: "authenticated",
      expires_at: Math.floor(Date.now() / 1000) + 60,
    }),
  );
});
