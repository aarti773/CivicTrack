import { Schema, model } from "mongoose";
export const roles = ["Citizen", "Officer", "Admin"] as const;
const ref = (name: string) => ({ type: Schema.Types.ObjectId, ref: name });
export const User = model(
  "User",
  new Schema(
    {
      name: { type: String, required: true },
      email: { type: String, unique: true, required: true },
      password: { type: String, required: true, select: false },
      role: { type: String, enum: roles, default: "Citizen", required: true },
      department: ref("Department"),
      verified: { type: Boolean, default: false },
      emailUpdates: { type: Boolean, default: false },
      verify: {
        type: new Schema({ hash: String, until: Date }, { _id: false }),
        select: false,
      },
      reset: {
        type: new Schema({ hash: String, until: Date }, { _id: false }),
        select: false,
      },
      disabled: { type: Boolean, default: false },
      demo: { type: Boolean, default: false },
      version: { type: Number, default: 0, required: true },
    },
    { timestamps: true },
  ),
);
export const Department = model(
  "Department",
  new Schema(
    { name: { type: String, required: true, unique: true } },
    { timestamps: true },
  ),
);
