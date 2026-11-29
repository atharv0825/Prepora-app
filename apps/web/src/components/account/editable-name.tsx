"use client";

import { useState, useTransition } from "react";
import { Check, Pencil } from "lucide-react";
import { toast } from "@prepora/ui/components/sonner";
import { updateProfileName } from "@/lib/account-actions";

/**
 * The name on the profile card (M1-F3): a pencil turns it into a text field with a tick that
 * saves it. Enter saves too, Escape cancels. Validated again on the server (ProfileUpdate).
 */
export function EditableName({ name, defaultValue, disabled }: { name: string; defaultValue: string; disabled?: boolean }) {
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function close() {
    setEditing(false);
    setError(null);
  }

  function save(formData: FormData) {
    startTransition(async () => {
      const result = await updateProfileName({ status: "idle" }, formData);
      if (result.status === "error") {
        setError(result.message);
        return;
      }
      toast.success("Name saved");
      close();
    });
  }

  if (!editing) {
    return (
      <div className="pf-name pf-name-view">
        <p className="text-h3 break-words">{name}</p>
        {!disabled && (
          <button type="button" className="pf-icon" onClick={() => setEditing(true)} aria-label="Edit your name">
            <Pencil aria-hidden />
          </button>
        )}
      </div>
    );
  }

  return (
    <form action={save} className="pf-edit" noValidate>
      <div className="pf-name">
        <input
          name="full_name"
          defaultValue={defaultValue}
          aria-label="Name"
          aria-invalid={Boolean(error)}
          aria-describedby={error ? "full_name-error" : undefined}
          autoComplete="name"
          maxLength={100}
          required
          autoFocus
          readOnly={pending}
          onKeyDown={(e) => e.key === "Escape" && close()}
          className="pf-input"
        />
        <button type="submit" className="pf-icon pf-icon-save" disabled={pending} aria-label="Save name">
          <Check aria-hidden />
        </button>
      </div>
      {error && (
        <p id="full_name-error" role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </form>
  );
}
