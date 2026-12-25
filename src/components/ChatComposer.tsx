import React, { memo, useRef, useState } from "react";
import { Paperclip, Send, X } from "lucide-react";
import type { AIMode, ChatAttachment } from "../types/spider";

interface ChatComposerProps {
  online: boolean;
  mode: AIMode;
  sending: boolean;
  accentHex: string;
  modelName: string;
  webSearchOn: boolean;
  memoryOn: boolean;
  suggestions: string[];
  onSend: (text: string, attachments: ChatAttachment[]) => void;
  onNotice: (msg: string) => void;
  onToggleWebSearch?: () => void;
}

export const ChatComposer: React.FC<ChatComposerProps> = memo(
  ({
    online,
    mode,
    sending,
    accentHex,
    modelName,
    webSearchOn,
    memoryOn,
    suggestions,
    onSend,
    onNotice,
    onToggleWebSearch,
  }) => {
    const inputRef = useRef<HTMLInputElement | null>(null);
    const fileInputRef = useRef<HTMLInputElement | null>(null);
    const lastExpectedCaretRef = useRef<number>(0);
    const prevValueLenRef = useRef<number>(0);
    const prevCaretRef = useRef<number>(0);
    const userMovedCaretRef = useRef<boolean>(false);
    const [attachments, setAttachments] = useState<ChatAttachment[]>([]);

    const restoreCaretIfReset = (el: HTMLInputElement, expected: number) => {
      if (expected <= 0) return;
      const safePos = Math.min(el.value.length, expected);
      if (el.selectionStart === 0 && el.selectionEnd === 0) {
        try {
          el.setSelectionRange(safePos, safePos);
        } catch {
          // ignore unsupported input selection environments
        }
      }
    };

    const submit = () => {
      const el = inputRef.current;
      const text = el?.value ?? "";
      if (sending || (!text.trim() && attachments.length === 0)) return;
      onSend(text, attachments);
      if (el) {
        el.value = "";
        lastExpectedCaretRef.current = 0;
        prevValueLenRef.current = 0;
        prevCaretRef.current = 0;
        userMovedCaretRef.current = false;
        el.focus();
      }
      setAttachments([]);
    };

    const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
      const files = Array.from(e.target.files ?? []);
      for (const file of files.slice(0, 3)) {
        if (file.size > 6 * 1024 * 1024) {
          onNotice(`"${file.name}" exceeds the 6 MB attachment limit.`);
          continue;
        }
        if (file.type.startsWith("image/")) {
          const reader = new FileReader();
          reader.onload = () => {
            const dataUrl = String(reader.result || "");
            const base64 = dataUrl.split(",")[1] || "";
            setAttachments((prev) => [
              ...prev,
              {
                id: crypto.randomUUID(),
                name: file.name,
                mimeType: file.type,
                kind: "image",
                data: base64,
                sizeBytes: file.size,
                previewUrl: dataUrl,
              },
            ]);
          };
          reader.readAsDataURL(file);
        } else if (file.type === "application/pdf") {
          const reader = new FileReader();
          reader.onload = () => {
            const base64 = String(reader.result || "").split(",")[1] || "";
            setAttachments((prev) => [
              ...prev,
              {
                id: crypto.randomUUID(),
                name: file.name,
                mimeType: file.type,
                kind: "document",
                data: base64,
                sizeBytes: file.size,
              },
            ]);
          };
          reader.readAsDataURL(file);
        } else {
          const reader = new FileReader();
          reader.onload = () => {
            setAttachments((prev) => [
              ...prev,
              {
                id: crypto.randomUUID(),
                name: file.name,
                mimeType: file.type || "text/plain",
                kind: "text",
                data: String(reader.result || ""),
                sizeBytes: file.size,
              },
            ]);
          };
          reader.readAsText(file);
        }
      }
      e.target.value = "";
    };

    return (
      <div className="shrink-0 border-t border-white/10 bg-[#090B0F] px-4 pb-3 pt-2.5">
        <div className="mx-auto max-w-3xl space-y-2.5">
          {/* Always-visible Suggestions Box directly above typing bar */}
          {suggestions.length > 0 && (
            <div className="space-y-1.5">
              <p className="text-[11px] font-medium text-[#7F8694]">Suggestions</p>
              <div className="spider-scrollbar flex gap-2 overflow-x-auto pb-1">
                {suggestions.map((item) => (
                  <button
                    key={item}
                    type="button"
                    onClick={() => onSend(item, [])}
                    disabled={sending}
                    className="shrink-0 rounded-lg border border-white/14 bg-[#12161F] px-3 py-1.5 text-left text-xs text-[#E6E9EF] transition-colors hover:border-white/30 hover:bg-[#191E2A] hover:text-white disabled:opacity-50"
                  >
                    {item}
                  </button>
                ))}
              </div>
            </div>
          )}

          {attachments.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {attachments.map((att) => (
                <div
                  key={att.id}
                  className="inline-flex items-center gap-2 rounded-md border border-white/12 bg-[#14171F] px-2.5 py-1 text-xs text-[#D4D8E0]"
                >
                  <span className="max-w-[160px] truncate">{att.name}</span>
                  <button
                    type="button"
                    onClick={() =>
                      setAttachments((prev) => prev.filter((x) => x.id !== att.id))
                    }
                    className="text-[#8E95A4] hover:text-white"
                    aria-label={`Remove ${att.name}`}
                  >
                    <X className="h-3 w-3" />
                  </button>
                </div>
              ))}
            </div>
          )}

          <form
            onSubmit={(e) => {
              e.preventDefault();
              submit();
            }}
            dir="ltr"
            noValidate
            className="flex items-center gap-2 rounded-xl border border-white/14 bg-[#0D0F14] p-2 focus-within:border-white/30"
          >
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept="image/*,.pdf,.txt,.md,.py,.ts,.tsx,.js,.json,.csv"
              onChange={handleFileChange}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="rounded-lg p-2 text-[#8E95A4] hover:bg-white/5 hover:text-white shrink-0"
              title="Attach image, PDF, or text file"
              aria-label="Attach file"
            >
              <Paperclip className="h-4 w-4" />
            </button>
            <input
              ref={inputRef}
              name="spider-prompt"
              type="text"
              dir="ltr"
              lang="en"
              inputMode="text"
              enterKeyHint="send"
              autoComplete="off"
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              style={{ direction: "ltr", unicodeBidi: "isolate", textAlign: "left" }}
              onPointerDown={() => {
                userMovedCaretRef.current = true;
              }}
              onBeforeInput={(e) => {
                const el = e.currentTarget;
                if (
                  !userMovedCaretRef.current &&
                  lastExpectedCaretRef.current > 0 &&
                  el.selectionStart === 0 &&
                  el.selectionEnd === 0
                ) {
                  restoreCaretIfReset(el, lastExpectedCaretRef.current);
                }
                prevValueLenRef.current = el.value.length;
                prevCaretRef.current = el.selectionStart ?? el.value.length;
              }}
              onInput={(e) => {
                const el = e.currentTarget;
                if (el.value.length === 0) {
                  lastExpectedCaretRef.current = 0;
                  prevValueLenRef.current = 0;
                  prevCaretRef.current = 0;
                  return;
                }
                const native = e.nativeEvent as InputEvent;
                const inputType = native.inputType ?? "";
                const added = el.value.length - prevValueLenRef.current;
                if (inputType.startsWith("insert") || (added > 0 && !inputType.startsWith("delete"))) {
                  const expected = Math.min(el.value.length, prevCaretRef.current + Math.max(1, added));
                  lastExpectedCaretRef.current = expected;
                  userMovedCaretRef.current = false;
                  if (el.selectionStart === 0 && el.selectionEnd === 0) {
                    restoreCaretIfReset(el, expected);
                    window.requestAnimationFrame(() => {
                      if (document.activeElement === el) {
                        restoreCaretIfReset(el, expected);
                      }
                    });
                  }
                  prevCaretRef.current =
                    el.selectionStart === 0 && el.selectionEnd === 0
                      ? expected
                      : (el.selectionStart ?? expected);
                } else {
                  const caret = el.selectionStart ?? el.value.length;
                  lastExpectedCaretRef.current = caret;
                  prevCaretRef.current = caret;
                }
                prevValueLenRef.current = el.value.length;
              }}
              onCompositionEnd={(e) => {
                const el = e.currentTarget;
                const expected = el.value.length;
                if (!userMovedCaretRef.current && el.selectionStart === 0 && expected > 0) {
                  lastExpectedCaretRef.current = expected;
                  restoreCaretIfReset(el, expected);
                }
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  submit();
                  return;
                }
                if (
                  e.key === "ArrowLeft" ||
                  e.key === "ArrowRight" ||
                  e.key === "ArrowUp" ||
                  e.key === "ArrowDown" ||
                  e.key === "Home" ||
                  e.key === "End"
                ) {
                  userMovedCaretRef.current = true;
                }
              }}
              placeholder={
                online
                  ? mode === "builder"
                    ? "Ask for a Blender script, rig, shader, or scene plan..."
                    : "Message SPIDER V10 or speak a command..."
                  : "Offline mode — try 'system status' or 'Spider remember ...'"
              }
              className="min-w-0 flex-1 bg-transparent px-1.5 py-2 text-sm text-white placeholder-[#6B7280] focus:outline-none"
            />
            <button
              type="submit"
              disabled={sending}
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-white transition-opacity disabled:opacity-40"
              style={{ backgroundColor: accentHex }}
              aria-label="Send message"
            >
              <Send className="h-4 w-4" />
            </button>
          </form>
          <div className="flex items-center justify-between gap-2 text-[11px] text-[#6B7280]">
            <span className="truncate">
              {modelName} ·{" "}
              {onToggleWebSearch ? (
                <button
                  type="button"
                  onClick={onToggleWebSearch}
                  className="underline decoration-white/20 underline-offset-2 transition-colors hover:text-white"
                >
                  {webSearchOn ? "Web Search On" : "Web Search Off"}
                </button>
              ) : webSearchOn ? (
                "Web Search On"
              ) : (
                "Web Search Off"
              )}{" "}
              · Memory {memoryOn ? "On" : "Paused"}
            </span>
            <span className="shrink-0">Enter to send · H to hide HUD</span>
          </div>
        </div>
      </div>
    );
  }
);

ChatComposer.displayName = "ChatComposer";
