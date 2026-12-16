import { useId, useState } from "react";
import { Eye, EyeOff } from "lucide-react";

export function PasswordField({ label = "Password", creating = false }) {
  const id = useId();
  const [visible, setVisible] = useState(false);
  const Icon = visible ? EyeOff : Eye;
  const action = visible ? "Hide password" : "Show password";
  return (
    <>
      <label htmlFor={id}>{label}</label>
      <div className="password-field">
        <input
          id={id}
          name="password"
          type={visible ? "text" : "password"}
          autoComplete={creating ? "new-password" : "current-password"}
          autoCapitalize="none"
          spellCheck={false}
          minLength={10}
          required
          placeholder="At least 10 characters"
        />
        <button
          type="button"
          aria-label={action}
          title={action}
          aria-controls={id}
          onClick={() => setVisible((value) => !value)}
        >
          <Icon size={20} aria-hidden="true" />
        </button>
      </div>
    </>
  );
}
