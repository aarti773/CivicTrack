import { useState } from "react";
import { Account, api, fields, failure, toast } from "./api";
function Code() {
  return (
    <label>
      One-time code
      <input
        name="code"
        autoComplete="one-time-code"
        required
        pattern="[a-f0-9]{32}"
        maxLength={32}
        placeholder="32 characters from your email"
      />
    </label>
  );
}
export function EmailSettings({
  user,
  set,
}: {
  user: Account;
  set: (u: Account) => void;
}) {
  const [busy, wait] = useState(false);
  if (!user.mailEnabled && !user.emailUpdates) return null;
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        const data = fields(e.currentTarget);
        wait(true);
        try {
          set(
            user.verified
              ? (
                  await api.patch("/auth/email-updates", {
                    enabled: !user.emailUpdates,
                  })
                ).data
              : (await api.post("/auth/verify", data)).data,
          );
          toast(user.verified ? "Email preferences saved" : "Email verified");
        } catch (e) {
          failure(e);
        } finally {
          wait(false);
        }
      }}
    >
      <h2>Email updates</h2>
      {user.verified ? (
        <>
          <p>Email verified. Receive status changes for your own reports.</p>
          <button disabled={busy}>
            {user.emailUpdates
              ? "Turn off email updates"
              : "Turn on email updates"}
          </button>
        </>
      ) : (
        <>
          <p>
            Verify your email to enable report updates. Codes expire in 15
            minutes.
          </p>
          <button
            type="button"
            disabled={busy}
            onClick={async () => {
              wait(true);
              try {
                await api.post("/auth/verification");
                toast("Check your inbox for a verification code");
              } catch (e) {
                failure(e);
              } finally {
                wait(false);
              }
            }}
          >
            Send verification code
          </button>
          <Code />
          <button disabled={busy}>Verify email</button>
        </>
      )}
    </form>
  );
}
export function Recovery({ back }: { back: () => void }) {
  const [sent, show] = useState(false),
    [busy, wait] = useState(false);
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        const data = fields(e.currentTarget);
        wait(true);
        try {
          if (sent) {
            await api.post("/auth/reset", data);
            toast("Password changed. Sign in again.");
            back();
          } else {
            await api.post("/auth/forgot", data);
            show(true);
          }
        } catch (e) {
          failure(e);
        } finally {
          wait(false);
        }
      }}
    >
      <h2>Reset password</h2>
      <label>
        Email
        <input
          name="email"
          required
          type="email"
          autoComplete="username"
          readOnly={sent}
        />
      </label>
      {sent && (
        <>
          <p>
            If your account exists and email delivery is enabled, check your
            inbox. The code expires in 15 minutes.
          </p>
          <Code />
          <label>
            New password
            <input
              name="password"
              type="password"
              autoComplete="new-password"
              minLength={10}
              required
              placeholder="At least 10 characters"
            />
          </label>
        </>
      )}
      <button disabled={busy}>
        {busy ? "Please wait…" : sent ? "Save new password" : "Send reset code"}
      </button>
      {sent && (
        <button
          type="button"
          disabled={busy}
          className="link"
          onClick={() => show(false)}
        >
          Try again
        </button>
      )}
      <button type="button" disabled={busy} className="link" onClick={back}>
        Back to sign in
      </button>
    </form>
  );
}
