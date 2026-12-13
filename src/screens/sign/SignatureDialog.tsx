import { useRef, useState } from "react";
import Icon from "../../components/Icon";
import Modal from "../../components/Modal";
import {
  INK_COLORS,
  SIGNATURE_FONTS,
  canvasToSignature,
  textToSignature,
  type SavedSignature,
} from "../../lib/signature";
import DrawPad, { type DrawPadHandle } from "./DrawPad";

interface SignatureDialogProps {
  open: boolean;
  onClose: () => void;
  onCreate: (signature: SavedSignature) => void;
}

export default function SignatureDialog({ open, onClose, onCreate }: SignatureDialogProps) {
  const [tab, setTab] = useState<"draw" | "type">("draw");
  const [color, setColor] = useState(INK_COLORS[0].value);
  const [hasInk, setHasInk] = useState(false);
  const [text, setText] = useState("");
  const [font, setFont] = useState(SIGNATURE_FONTS[0]);
  const [working, setWorking] = useState(false);
  const pad = useRef<DrawPadHandle>(null);

  const ready = tab === "draw" ? hasInk : text.trim().length > 0;

  const reset = () => {
    pad.current?.clear();
    setHasInk(false);
    setText("");
  };

  const create = async () => {
    setWorking(true);
    try {
      const signature =
        tab === "draw" ? await canvasToSignature(pad.current!.canvas()!, 16) : await textToSignature(text, font, color);
      if (signature) {
        onCreate(signature);
        reset();
        onClose();
      }
    } finally {
      setWorking(false);
    }
  };

  return (
    <Modal
      open={open}
      title="Create a signature"
      onClose={onClose}
      width="max-w-xl"
      footer={
        <>
          <button className="btn-ghost mr-auto rounded-md px-3 py-1.5 text-sm" onClick={reset}>
            Clear
          </button>
          <button className="btn-secondary rounded-md px-4 py-1.5 text-sm" onClick={onClose}>
            Cancel
          </button>
          <button className="btn-primary rounded-md px-4 py-1.5 text-sm" disabled={!ready || working} onClick={create}>
            Add signature
          </button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <div className="flex items-center justify-between gap-4">
          <div
            role="tablist"
            className="flex gap-1 rounded-(--radius-md) border border-(--color-border) bg-(--color-background-secondary) p-1"
          >
            {(["draw", "type"] as const).map((t) => (
              <button
                key={t}
                role="tab"
                aria-selected={tab === t}
                onClick={() => setTab(t)}
                className={`flex items-center gap-1.5 rounded-(--radius-sm) px-3 py-1.5 text-sm font-medium ${
                  tab === t
                    ? "bg-(--color-surface) shadow-sm"
                    : "text-(--color-text-secondary) hover:text-(--color-text-primary)"
                }`}
              >
                <Icon name={t === "draw" ? "sign" : "type"} size={14} />
                {t === "draw" ? "Draw" : "Type"}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2" role="radiogroup" aria-label="Ink colour">
            {INK_COLORS.map((c) => (
              <button
                key={c.value}
                role="radio"
                aria-checked={color === c.value}
                aria-label={c.name}
                title={c.name}
                onClick={() => setColor(c.value)}
                className={`h-6 w-6 rounded-full border-2 ${color === c.value ? "border-(--color-accent)" : "border-transparent"}`}
                style={{ background: c.value, boxShadow: "inset 0 0 0 2px var(--color-surface)" }}
              />
            ))}
          </div>
        </div>

        {tab === "draw" ? (
          <div>
            <DrawPad ref={pad} color={color} onChange={setHasInk} />
            <p className="text-caption mt-2 text-center text-(--color-text-secondary)">
              Sign above with your mouse, trackpad, pen or finger.
            </p>
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            <input
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="Type your name"
              aria-label="Your name"
              className="rounded-md border border-(--color-border) bg-(--color-surface) px-3 py-2.5 text-base text-(--color-text-primary) placeholder:text-(--color-text-tertiary) focus:border-(--color-accent) focus:outline-none"
            />
            <div role="radiogroup" aria-label="Signature style" className="grid grid-cols-2 gap-2">
              {SIGNATURE_FONTS.map((f) => (
                <button
                  key={f}
                  role="radio"
                  aria-checked={font === f}
                  onClick={() => setFont(f)}
                  className={`truncate rounded-(--radius-md) border-2 bg-white px-4 py-3 text-left text-3xl ${
                    font === f
                      ? "border-(--color-accent)"
                      : "border-(--color-border) hover:border-(--color-border-strong)"
                  }`}
                  style={{ fontFamily: `"${f}", cursive`, color }}
                >
                  {text.trim() || "Your name"}
                </button>
              ))}
            </div>
          </div>
        )}
        <p className="text-footnote text-(--color-text-tertiary)">
          Signatures stay in memory while MintPDF is open and are never saved or uploaded.
        </p>
      </div>
    </Modal>
  );
}
