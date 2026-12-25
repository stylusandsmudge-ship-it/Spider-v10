import React, { useRef, useState } from "react";
import {
  Download,
  Edit3,
  Plus,
  Search,
  Trash2,
  Upload,
  Check,
  X,
  MessageSquare,
} from "lucide-react";
import type { Conversation, MemoryCategory, MemoryItem } from "../types/spider";
import { exportConversationsJson, parseImportedConversations } from "../services/storage";

interface MemoryPanelProps {
  conversations: Conversation[];
  activeConversationId: string;
  memories: MemoryItem[];
  memoryEnabled: boolean;
  accentHex: string;
  onSelectConversation: (id: string) => void;
  onRenameConversation: (id: string, title: string) => void;
  onDeleteConversation: (id: string) => void;
  onImportConversations: (imported: Conversation[]) => void;
  onAddMemory: (item: MemoryItem) => void;
  onUpdateMemory: (item: MemoryItem) => void;
  onDeleteMemory: (id: string) => void;
  onToggleMemoryEnabled: (enabled: boolean) => void;
}

export const MemoryPanel: React.FC<MemoryPanelProps> = ({
  conversations,
  activeConversationId,
  memories,
  memoryEnabled,
  accentHex,
  onSelectConversation,
  onRenameConversation,
  onDeleteConversation,
  onImportConversations,
  onAddMemory,
  onUpdateMemory,
  onDeleteMemory,
  onToggleMemoryEnabled,
}) => {
  const [tab, setTab] = useState<"memories" | "history">("memories");
  const [searchQuery, setSearchQuery] = useState("");
  const [newTitle, setNewTitle] = useState("");
  const [newContent, setNewContent] = useState("");
  const [newCategory, setNewCategory] = useState<MemoryCategory>("Project");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editContent, setEditContent] = useState("");
  const [renamingConvId, setRenamingConvId] = useState<string | null>(null);
  const [renameText, setRenameText] = useState("");
  const [importNotice, setImportNotice] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const q = searchQuery.trim().toLowerCase();
  const filteredMemories = memories.filter(
    (m) => !q || m.title.toLowerCase().includes(q) || m.content.toLowerCase().includes(q) || m.category.toLowerCase().includes(q)
  );
  const filteredConversations = conversations.filter(
    (c) =>
      !q ||
      c.title.toLowerCase().includes(q) ||
      c.messages.some((m) => m.content.toLowerCase().includes(q))
  );

  const handleAddMemory = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim() || !newContent.trim()) return;
    onAddMemory({
      id: crypto.randomUUID(),
      title: newTitle.trim(),
      content: newContent.trim(),
      category: newCategory,
      enabled: true,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    });
    setNewTitle("");
    setNewContent("");
  };

  const handleExport = () => {
    const json = exportConversationsJson(conversations);
    const blob = new Blob([json], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `spider-v10-conversations-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const parsed = parseImportedConversations(String(reader.result || ""));
      if (!parsed) {
        setImportNotice("Could not import file. Expected a SPIDER V10 conversation JSON export.");
      } else {
        onImportConversations(parsed);
        setImportNotice(`Imported ${parsed.length} conversation${parsed.length === 1 ? "" : "s"}.`);
      }
    };
    reader.readAsText(file);
    e.target.value = "";
  };

  return (
    <div className="spider-fade-in flex h-full flex-col gap-5 overflow-y-auto spider-scrollbar p-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-white/10 pb-4">
        <div>
          <h2 className="font-display text-2xl font-semibold tracking-wide text-white">
            Memory & History
          </h2>
          <p className="mt-1 text-sm text-[#8E95A4]">
            Manage persistent long-term memories separately from temporary chat context.
          </p>
        </div>
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => onToggleMemoryEnabled(!memoryEnabled)}
            className="rounded-lg border border-white/15 bg-[#14171F] px-3 py-1.5 text-xs font-medium text-white transition-colors hover:border-white/30"
          >
            Persistent Memory: {memoryEnabled ? "Enabled" : "Paused"}
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 rounded-lg bg-[#0D0F14] p-1 border border-white/10">
          <button
            type="button"
            onClick={() => setTab("memories")}
            className={`rounded-md px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              tab === "memories" ? "bg-white/12 text-white" : "text-[#8E95A4] hover:text-white"
            }`}
          >
            Long-Term Memories ({memories.length})
          </button>
          <button
            type="button"
            onClick={() => setTab("history")}
            className={`rounded-md px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              tab === "history" ? "bg-white/12 text-white" : "text-[#8E95A4] hover:text-white"
            }`}
          >
            Conversations ({conversations.length})
          </button>
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-[#5D6472]" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search..."
            className="w-full rounded-lg border border-white/10 bg-[#08090C] py-2 pl-8 pr-3 text-xs text-white placeholder-[#5D6472] focus:border-white/30 focus:outline-none"
          />
        </div>
      </div>

      {tab === "memories" && (
        <div className="space-y-4">
          <form onSubmit={handleAddMemory} className="spider-panel grid gap-3 rounded-xl p-4 sm:grid-cols-[1fr_140px]">
            <input
              type="text"
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              placeholder="Memory title (e.g., Current Blender Project)"
              className="rounded-lg border border-white/10 bg-[#08090C] px-3 py-2 text-xs text-white placeholder-[#5D6472] focus:border-white/30 focus:outline-none"
            />
            <select
              value={newCategory}
              onChange={(e) => setNewCategory(e.target.value as MemoryCategory)}
              className="rounded-lg border border-white/10 bg-[#08090C] px-3 py-2 text-xs text-white focus:outline-none"
            >
              <option value="Project">Project</option>
              <option value="Preference">Preference</option>
              <option value="Fact">Fact</option>
              <option value="Workflow">Workflow</option>
            </select>
            <textarea
              value={newContent}
              onChange={(e) => setNewContent(e.target.value)}
              placeholder="Details SPIDER should remember when Memory is enabled..."
              rows={2}
              className="sm:col-span-2 resize-none rounded-lg border border-white/10 bg-[#08090C] px-3 py-2 text-xs text-white placeholder-[#5D6472] focus:border-white/30 focus:outline-none"
            />
            <div className="sm:col-span-2 flex justify-end">
              <button
                type="submit"
                disabled={!newTitle.trim() || !newContent.trim()}
                className="inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold text-white disabled:opacity-45"
                style={{ backgroundColor: accentHex }}
              >
                <Plus className="h-3.5 w-3.5" />
                Save Memory
              </button>
            </div>
          </form>

          <div className="divide-y divide-white/8 spider-panel rounded-xl">
            {filteredMemories.length === 0 ? (
              <p className="p-6 text-center text-xs text-[#8E95A4]">No matching memories stored.</p>
            ) : (
              filteredMemories.map((item) => (
                <div key={item.id} className="p-4">
                  {editingId === item.id ? (
                    <div className="space-y-2">
                      <input
                        value={editTitle}
                        onChange={(e) => setEditTitle(e.target.value)}
                        className="w-full rounded border border-white/15 bg-[#08090C] px-2.5 py-1.5 text-xs text-white focus:outline-none"
                      />
                      <textarea
                        value={editContent}
                        onChange={(e) => setEditContent(e.target.value)}
                        rows={2}
                        className="w-full rounded border border-white/15 bg-[#08090C] px-2.5 py-1.5 text-xs text-white focus:outline-none"
                      />
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setEditingId(null)}
                          className="rounded border border-white/12 px-2.5 py-1 text-xs text-[#9AA1B0]"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            onUpdateMemory({
                              ...item,
                              title: editTitle.trim() || item.title,
                              content: editContent.trim() || item.content,
                              updatedAt: Date.now(),
                            });
                            setEditingId(null);
                          }}
                          className="rounded px-2.5 py-1 text-xs font-medium text-white"
                          style={{ backgroundColor: accentHex }}
                        >
                          Save
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className={`text-sm font-medium ${item.enabled ? "text-white" : "text-[#6D7482] line-through"}`}>
                            {item.title}
                          </span>
                          <span className="text-xs text-[#5D6472]">· {item.category}</span>
                        </div>
                        <p className="mt-1 text-xs text-[#9AA1B0]">{item.content}</p>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => onUpdateMemory({ ...item, enabled: !item.enabled, updatedAt: Date.now() })}
                          className="rounded border border-white/12 px-2 py-1 text-xs text-[#C7CCD6] hover:border-white/25"
                        >
                          {item.enabled ? "Active" : "Muted"}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingId(item.id);
                            setEditTitle(item.title);
                            setEditContent(item.content);
                          }}
                          className="p-1 text-[#8E95A4] hover:text-white"
                          aria-label="Edit memory"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteMemory(item.id)}
                          className="p-1 text-[#8E95A4] hover:text-red-400"
                          aria-label="Delete memory"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {tab === "history" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleExport}
              className="inline-flex items-center gap-2 rounded-lg border border-white/12 bg-[#14171F] px-3.5 py-2 text-xs text-[#E6E9EF] hover:border-white/25"
            >
              <Download className="h-3.5 w-3.5" />
              Export JSON
            </button>
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="inline-flex items-center gap-2 rounded-lg border border-white/12 bg-[#14171F] px-3.5 py-2 text-xs text-[#E6E9EF] hover:border-white/25"
            >
              <Upload className="h-3.5 w-3.5" />
              Import JSON
            </button>
            <input ref={fileRef} type="file" accept="application/json" onChange={handleImportFile} className="hidden" />
            {importNotice && <span className="text-xs text-[#A3AABB]">{importNotice}</span>}
          </div>

          <div className="divide-y divide-white/8 spider-panel rounded-xl">
            {filteredConversations.map((c) => (
              <div key={c.id} className="flex flex-wrap items-center justify-between gap-3 p-4">
                {renamingConvId === c.id ? (
                  <div className="flex flex-1 items-center gap-2">
                    <input
                      value={renameText}
                      onChange={(e) => setRenameText(e.target.value)}
                      className="flex-1 rounded border border-white/20 bg-[#08090C] px-2.5 py-1.5 text-xs text-white focus:outline-none"
                      autoFocus
                    />
                    <button
                      type="button"
                      onClick={() => {
                        if (renameText.trim()) onRenameConversation(c.id, renameText.trim());
                        setRenamingConvId(null);
                      }}
                      className="p-1 text-emerald-400"
                      aria-label="Confirm rename"
                    >
                      <Check className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setRenamingConvId(null)}
                      className="p-1 text-[#8E95A4]"
                      aria-label="Cancel rename"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => onSelectConversation(c.id)}
                    className="flex min-w-0 flex-1 items-center gap-3 text-left"
                  >
                    <MessageSquare
                      className="h-4 w-4 shrink-0"
                      style={{ color: c.id === activeConversationId ? accentHex : "#5D6472" }}
                    />
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-white">{c.title}</p>
                      <p className="text-xs text-[#5D6472] tabular-nums">
                        {c.mode === "builder" ? "Builder Mode" : "AI Chat"} · {c.messages.length} messages ·{" "}
                        {new Date(c.updatedAt).toLocaleDateString()}
                      </p>
                    </div>
                  </button>
                )}

                {renamingConvId !== c.id && (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setRenamingConvId(c.id);
                        setRenameText(c.title);
                      }}
                      className="p-1 text-[#8E95A4] hover:text-white"
                      aria-label="Rename conversation"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteConversation(c.id)}
                      className="p-1 text-[#8E95A4] hover:text-red-400"
                      aria-label="Delete conversation"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
