import { Recovery, EmailSettings } from "./Email";
import { Reports } from "./Reports";
import { lazy, Suspense, useState, useEffect } from "react";
import { createRoot } from "react-dom/client";
import { MapPinCheck, Moon, Sun } from "lucide-react";
import {
  isExpired,
  Account,
  api,
  errorMessage,
  failure,
  fields,
  toast,
} from "./api";
import { PasswordField } from "./PasswordField";
import "./style.css";
const Public = lazy(() => import("./Public"));
function App() {
  const [user, set] = useState<Account | null>(),
    [emailEnabled, setEmailEnabled] = useState(false),
    [page, go] = useState("Home"),
    [dark, toggle] = useState(localStorage.theme === "dark"),
    [busy, wait] = useState(false),
    [authError, setAuthError] = useState(""),
    [message, say] = useState("");
  useEffect(() => {
    setAuthError("");
  }, [page]);
  useEffect(() => {
    document.documentElement.classList.toggle("dark", dark);
    localStorage.theme = dark ? "dark" : "light";
  }, [dark]);
  useEffect(() => {
    let timer: number;
    window.addEventListener("expired", () => {
      set(null);
      go((current) => (current === "Public" ? current : "Home"));
    });
    window.addEventListener("toast", (e) => {
      say((e as CustomEvent).detail);
      clearTimeout(timer);
      timer = window.setTimeout(() => say(""), 4500);
    });
    api
      .get("/auth/me")
      .then((r) => {
        setEmailEnabled(!!r.data.mailEnabled);
        set(r.data);
      })
      .catch((e) => {
        setEmailEnabled(e.response?.headers?.["x-email-enabled"] === "true");
        if (e.response?.status !== 401) failure(e);
        set(null);
      });
  }, []);
  const register = page === "Register";
  return (
    <>
      <a className="skip" href="#content">
        Skip to content
      </a>
      <header>
        <nav aria-label="Main navigation">
          <strong>
            <MapPinCheck /> CivicTrack
          </strong>
          <button
            aria-current={page === "Home" ? "page" : undefined}
            onClick={() => go("Home")}
          >
            {user
              ? user.role === "Citizen"
                ? "My reports"
                : "Service desk"
              : "Home"}
          </button>
          <button
            aria-current={page === "Public" ? "page" : undefined}
            onClick={() => go("Public")}
          >
            Public dashboard
          </button>
          {user && (
            <>
              <button
                aria-current={page === "Profile" ? "page" : undefined}
                onClick={() => go("Profile")}
              >
                Profile
              </button>
              <button
                className="sign-out"
                onClick={async () => {
                  try {
                    await api.post("/auth/logout");
                  } catch (e) {
                    if (!isExpired(e)) {
                      failure(e);
                      return;
                    }
                  }
                  say("");
                  set(null);
                  go("Home");
                }}
              >
                Sign out
              </button>
            </>
          )}
          <button
            aria-pressed={dark}
            aria-label="Switch theme"
            onClick={() => toggle(!dark)}
          >
            {dark ? <Sun /> : <Moon />}
          </button>
        </nav>
      </header>
      <main id="content" tabIndex={-1}>
        {user?.demo && (
          <section role="note">
            <b>Shared demo · {user.role}</b>
            <p>
              Changes are visible to other testers. Use sample locations and
              photos only.
            </p>
          </section>
        )}
        {page === "Public" ? (
          <Suspense fallback="Loading…">
            <Public demo={!!user?.demo} />
          </Suspense>
        ) : user === undefined ? (
          "Loading…"
        ) : page === "Profile" && user ? (
          <div className="profile-grid">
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
              <small>{user.role} account</small>
              <h2>{user.email}</h2>
              <label>
                Name
                <input
                  name="name"
                  required
                  readOnly={user.demo}
                  defaultValue={user.name}
                />
              </label>
              {user.demo ? (
                <p>Shared login details are fixed.</p>
              ) : (
                <button>Save profile</button>
              )}
            </form>
            {user.mailEnabled && <EmailSettings user={user} set={set} />}
          </div>
        ) : user ? (
          <Reports user={user} />
        ) : emailEnabled && page === "Recover" ? (
          <div className="recovery">
            <Recovery back={() => go("Home")} />
          </div>
        ) : (
          <div className="landing">
            <div>
              <small>NEIGHBOURHOOD SERVICES</small>
              <h1>Report a local issue.</h1>
              <p>
                Pin the location, follow the repair and check the result before
                closing your report.
              </p>
            </div>
            <form
              key={page}
              onInput={() => setAuthError("")}
              onSubmit={async (e) => {
                e.preventDefault();
                if (busy) return;
                setAuthError("");
                wait(true);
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
                  setAuthError(errorMessage(e));
                } finally {
                  wait(false);
                }
              }}
            >
              <h2>{register ? "Create citizen account" : "Sign in"}</h2>
              {register && (
                <label>
                  Full name
                  <input
                    required
                    autoComplete="name"
                    name="name"
                    minLength={2}
                    maxLength={80}
                  />
                </label>
              )}
              <label>
                Email
                <input
                  required
                  name="email"
                  autoComplete="username"
                  type="email"
                />
              </label>
              <PasswordField creating={register} />
              {register && !emailEnabled && (
                <small>
                  Save your password securely. Email recovery is unavailable.
                </small>
              )}
              {authError && (
                <p className="auth-error" role="alert">
                  {authError}
                </p>
              )}
              <button disabled={busy}>
                {busy ? "Please wait…" : register ? "Register" : "Sign in"}
              </button>
              {!register && emailEnabled && (
                <button
                  type="button"
                  className="link"
                  disabled={busy}
                  onClick={() => go("Recover")}
                >
                  Forgot password?
                </button>
              )}
              <button
                type="button"
                className="link"
                disabled={busy}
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
