import { api } from "./api";
export async function upload(form: HTMLFormElement) {
  const files = Array.from(
    (form.elements.namedItem("files") as HTMLInputElement).files || [],
  );
  if (files.length > 3 || files.some((f) => f.size > 5242880))
    throw Error("Choose up to three photos of at most 5 MB each");
  return Promise.all(
    files.map(async (photo) => {
      const data = new FormData();
      data.append("photo", photo);
      return (await api.post("/images", data)).data.key as string;
    }),
  );
}
export function Photos({ ids }: { ids: string[] }) {
  return (
    <div className="row">
      {ids.map((id) => (
        <a
          key={id}
          target="_blank"
          rel="noreferrer"
          href={api.defaults.baseURL + "/images/" + id}
        >
          <img
            alt="Issue evidence"
            className="w-28 rounded-lg"
            src={api.defaults.baseURL + "/images/" + id}
          />
        </a>
      ))}
    </div>
  );
}
export function Picker({
  name,
  options,
  empty,
}: {
  name: string;
  options: readonly string[];
  empty?: string;
}) {
  return (
    <label>
      {name.charAt(0).toUpperCase() + name.slice(1)}
      <select name={name}>
        {empty && <option value="">{empty}</option>}
        {options.map((x) => (
          <option key={x}>{x}</option>
        ))}
      </select>
    </label>
  );
}
