import { Folder, Pencil, Plus, Trash2 } from "lucide-react";
import { useId, useState } from "react";
import { editGroup, inGroup, type Project } from "../lib/catalog";
import { Dialog } from "./dialog";

export function GroupBar({
  names,
  current,
  select,
  edit,
}: {
  names: string[];
  current?: string;
  select: (group?: string) => void;
  edit: (group?: string) => void;
}) {
  return (
    <fieldset className="group-bar inline" aria-label="Project groups">
      {names.length > 0 && (
        <>
          <Folder />
          {[undefined, ...names, ""].map((group) => (
            <button
              type="button"
              key={group ?? "All groups"}
              aria-pressed={current === group}
              onClick={() => select(group)}
            >
              {group === undefined ? "All groups" : group || "Ungrouped"}
            </button>
          ))}
          {current && (
            <button type="button" className="group-action" onClick={() => edit(current)}>
              <Pencil /> Edit group
            </button>
          )}
        </>
      )}
      <button type="button" className="group-action" onClick={() => edit()}>
        <Plus /> New group
      </button>
    </fieldset>
  );
}

export function GroupEditor({
  group,
  projects,
  close,
  save,
}: {
  group?: string;
  projects: Project[];
  close: () => void;
  save: (projects: Project[], selected?: string) => Promise<void>;
}) {
  const [confirm, setConfirm] = useState(false);
  const errorId = useId();
  const [error, setError] = useState<{ target: "name" | "members" | "save"; message: string }>();
  const [busy, setBusy] = useState(false);
  const saveLabel = group ? "Save changes" : "Create group";
  async function submit(form: FormData) {
    if (busy) return;
    const name = String(form.get("name") ?? "").trim();
    const members = new Set(form.getAll("members").map(String));
    if (!confirm && !name) return setError({ target: "name", message: "Enter a group name." });
    if (!confirm && !members.size)
      return setError({ target: "members", message: "Select at least one project." });
    setError(undefined);
    setBusy(true);
    try {
      await save(
        editGroup(projects, group, name, members, new Date().toISOString()),
        name || undefined,
      );
    } catch (e) {
      setError({
        target: "save",
        message: e instanceof Error ? e.message : "Could not save your group.",
      });
      setBusy(false);
    }
  }
  return (
    <Dialog
      title={confirm ? "Delete group?" : group ? "Edit group" : "New group"}
      close={busy ? undefined : close}
    >
      <form
        onChange={() => setError(undefined)}
        onSubmit={(event) => {
          event.preventDefault();
          void submit(new FormData(event.currentTarget));
        }}
      >
        {confirm ? (
          <p>
            Delete <strong>{group}</strong>? All projects and their other groups will be kept.
          </p>
        ) : (
          <>
            <label>
              Group name
              <input
                name="name"
                required
                maxLength={72}
                defaultValue={group}
                readOnly={busy}
                aria-describedby={error && error.target !== "members" ? errorId : undefined}
                placeholder="Personal"
              />
            </label>
            <fieldset
              className="member-options"
              disabled={busy}
              aria-describedby={error?.target === "members" ? errorId : undefined}
            >
              <legend>Projects</legend>
              <small>Projects can belong to more than one group.</small>
              <div>
                {projects
                  .toSorted((a, b) => a.name.localeCompare(b.name))
                  .map((p) => (
                    <label key={p.id}>
                      <input
                        type="checkbox"
                        name="members"
                        value={p.id}
                        defaultChecked={!!group && inGroup(p, group)}
                      />
                      {p.name}
                    </label>
                  ))}
              </div>
            </fieldset>
          </>
        )}
        {error && (
          <p id={errorId} role="alert">
            {error.message}
          </p>
        )}
        <small className="save-status" role="status">
          {busy && !confirm && "Saving group…"}
        </small>
        <div className="actions">
          {group && !confirm && (
            <button
              type="button"
              className="icon danger"
              aria-label="Delete group"
              disabled={busy}
              onClick={() => {
                setError(undefined);
                setConfirm(true);
              }}
            >
              <Trash2 />
            </button>
          )}
          <button type="button" className="button" onClick={close} disabled={busy}>
            Cancel
          </button>
          <button
            type="submit"
            className={confirm ? "button destructive" : "button primary"}
            disabled={busy}
          >
            {confirm ? "Delete" : error?.target === "save" ? "Try again" : saveLabel}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
