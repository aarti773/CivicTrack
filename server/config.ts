import { z } from "zod";

const settings = z.object({
  NODE_ENV: z
    .enum(["development", "test", "production"])
    .default("development"),
  CLIENT_ORIGIN: z
    .string()
    .url()
    .refine((value) => {
      try {
        const url = new URL(value);
        return (
          ["http:", "https:"].includes(url.protocol) && url.origin === value
        );
      } catch {
        return false;
      }
    }),
  JWT_SECRET: z.string().min(32),
  MONGODB_URI: z.string().regex(/^mongodb(?:\+srv)?:\/\/.+/),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  TRUST_PROXY_HOPS: z.coerce.number().int().min(0).max(10).default(0),
  RUN_WORKER: z.enum(["true", "false"]).default("false"),
  CLOUDINARY_URL: z.string().optional(),
});

export function configuration(env: NodeJS.ProcessEnv) {
  const result = settings.safeParse(env);
  if (!result.success)
    throw Error(
      "Check server settings for " +
        result.error.issues.map((i) => i.path[0]).join(", "),
    );
  const config = result.data;
  if (config.NODE_ENV === "production") {
    if (!config.CLIENT_ORIGIN.startsWith("https://"))
      throw Error("Production requires an HTTPS client origin");
    if (!config.CLOUDINARY_URL)
      throw Error("Production requires CLOUDINARY_URL for resolution evidence");
  }
  if (config.CLOUDINARY_URL) {
    try {
      const url = new URL(config.CLOUDINARY_URL);
      if (
        url.protocol !== "cloudinary:" ||
        !url.username ||
        !url.password ||
        !url.hostname
      )
        throw Error();
    } catch {
      throw Error("Check the CLOUDINARY_URL format");
    }
  }
  return config;
}
