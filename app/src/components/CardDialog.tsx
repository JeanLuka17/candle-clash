import { useLayoutEffect, useRef, type ReactNode } from "react";
import { X } from "lucide-react";
import { t } from "../lib/i18n";

type Props = {
  title: string;
  onClose: () => void;
  onStep?: (direction: number) => void;
  children: ReactNode;
};

/** Native modal gives keyboard containment, an inert background and focus restoration. */
export function CardDialog({ title, onClose, onStep, children }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);

  return (
    <dialog
      className="cc-dialog"
      aria-label={title}
      ref={ref}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      onKeyDown={(event) => {
        if (!onStep || event.altKey || event.ctrlKey || event.metaKey) return;
        if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
          event.preventDefault();
          onStep(event.key === "ArrowLeft" ? -1 : 1);
        }
      }}
    >
      <div className="cc-window">
        <button type="button" className="cc-icon cc-close" onClick={onClose} aria-label={t("common.close")}>
          <X size={20} aria-hidden />
        </button>
        {children}
      </div>
    </dialog>
  );
}
