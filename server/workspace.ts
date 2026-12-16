import { AsyncLocalStorage } from "node:async_hooks";
import mongoose, { type Model } from "mongoose";

// Only signed sessions, the reserved sign-in namespace and internal jobs select a workspace.
const workspace = new AsyncLocalStorage<boolean>();
export const inWorkspace = <T>(demo: boolean, fn: () => T) =>
  workspace.run(demo, fn);
export const isDemo = () => workspace.getStore() === true;

export function store<T extends { modelName: string }>(source: T): T {
  const live = source as unknown as Model<any>;
  if (!isDemo()) return source;
  const name = "Sandbox" + live.modelName;
  const table = "sandbox_" + live.collection.name;
  return (mongoose.models[name] ??
    mongoose.model(name, live.schema.clone(), table)) as unknown as T;
}
