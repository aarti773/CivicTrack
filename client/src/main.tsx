import { Reports } from "./Reports";
import { lazy, Suspense, useState, useEffect } from "react";
import { createRoot } from "react-dom/client";
import { MapPinCheck, Moon, Sun } from "lucide-react";
import { Account, api, failure, fields, toast } from "./api";
import "./style.css";

function App() {
  const [user, set] = useState<Account | null>(),
    [page, go] = useState("Home"),
    [dark, toggle] = useState(localStorage.theme === "dark"),
    [message, say] = useState("");
  useEffect(() => {
    document.documentElement.classList.toggle("dark", dark);
    localStorage.theme = dark ? "dark" : "light";
  }, [dark]);
  useEffect(() => {
    let timer: number;
    window.addEventListener("expired", () => {
      set(null);
      go("Home");
    });
    window.addEventListener("toast", (e) => {
      say((e as CustomEvent).detail);
      clearTimeout(timer);
      timer = window.setTimeout(() => say(""), 4500);
    });
    api
      .get("/auth/me")
      .then((r) => set(r.data))
      .catch((e) => {
        if (e.response?.status !== 401) failure(e);
        set(null);
      });
  }, []);
  const register = page === "Register";
  return (
    <>
      <header>
        <nav>
          <strong>
            <MapPinCheck /> CivicTrack
          </strong>
          <button onClick={() => go("Home")}>Home</button>
          {user && (
            <>
              <button onClick={() => go("Profile")}>Profile</button>
              <button
                onClick={async () => {
                  try {
                    await api.post("/auth/logout");
                  } catch (e) {
                    failure(e);
                  } finally {
                    set(null);
                    go("Home");
                  }
                }}
              >
                Sign out
              </button>
            </>
          )}
          <button aria-label="Switch theme" onClick={() => toggle(!dark)}>
            {dark ? <Sun /> : <Moon />}
          </button>
        </nav>
      </header>
      <main>
        {user === undefined ? (
          "Loading…"
        ) : page === "Profile" && user ? (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              try {
                set(
                  (await api.patch("/auth/me", fields(e.currentTarget))).data,
                );
                toast("Profile saved");
              } catch (e) {
                failure(e);
              }
            }}
          >
            <h2>{user.email}</h2>
            <label>
              Name
              <input name="name" required defaultValue={user.name} />
            </label>
            <button>Save profile</button>
          </form>
        ) : user ? (
          <Reports user={user} />
        ) : (
          <div className="landing">
            <div>
              <small>NEIGHBOURHOOD SERVICES</small>
              <h1>A clearer path to a better street.</h1>
              <p>
                Report local issues, follow repairs and confirm the work is
                done.
              </p>
            </div>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const data = fields(e.currentTarget);
                try {
                  if (register) {
                    await api.post("/auth/register", data);
                    delete data.name;
                  }
                  await api.post("/auth/login", data);
                  set((await api.get("/auth/me")).data);
                  go("Home");
                } catch (e) {
                  failure(e);
                }
              }}
            >
              <h2>{register ? "Create citizen account" : "Sign in"}</h2>
              {register && (
                <label>
                  Full name
                  <input required name="name" minLength={2} />
                </label>
              )}
              <label>
                Email
                <input required name="email" type="email" />
              </label>
              <label>
                Password
                <input
                  required
                  type="password"
                  name="password"
                  minLength={10}
                  placeholder="At least 10 characters"
                />
              </label>
              <button>{register ? "Register" : "Sign in"}</button>
              <button
                type="button"
                className="link"
                onClick={() => go(register ? "Home" : "Register")}
              >
                {register
                  ? "Already registered? Sign in"
                  : "Create a citizen account"}
              </button>
            </form>
          </div>
        )}
      </main>
      {message && <aside role="status">{message}</aside>}
    </>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
