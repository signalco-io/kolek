import { X } from "lucide-react";
import { useEffect, useRef } from "react";

export function Dialog({
  title,
  close,
  children,
}: {
  title: string;
  close: () => void;
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);
  return (
    <dialog ref={ref} aria-labelledby="modal-heading" onCancel={close}>
      <div className="dialog-content">
        <div className="spread">
          <h2 id="modal-heading">{title}</h2>
          <button type="button" aria-label="Close dialog" className="icon" onClick={close}>
            <X />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}
