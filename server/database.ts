import mongoose from "mongoose";
export async function connectDatabase(uri: string) {
  await mongoose.connect(uri, {
    serverSelectionTimeoutMS: 10000,
  });
  const hello = await mongoose.connection.db!.admin().command({ hello: 1 });
  if (!hello.setName && hello.msg !== "isdbgrid")
    throw new Error("Transactions require a replica set");
  await Promise.all(
    Object.values(mongoose.models).map((model) => model.init()),
  );
}
