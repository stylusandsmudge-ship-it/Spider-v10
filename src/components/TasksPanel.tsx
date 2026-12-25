import React, { useState } from "react";
import {
  CheckCircle2,
  ListChecks,
  Loader2,
  ShieldAlert,
  SkipForward,
  Trash2,
  Terminal,
} from "lucide-react";
import type { ReactorState, SpiderSettings, TaskRecord } from "../types/spider";

interface TasksPanelProps {
  settings: SpiderSettings;
  tasks: TaskRecord[];
  online: boolean;
  accentHex: string;
  onAddTask: (task: TaskRecord) => void;
  onUpdateTask: (task: TaskRecord) => void;
  onDeleteTask: (id: string) => void;
  onReactorState: (state: ReactorState) => void;
}

export const TasksPanel: React.FC<TasksPanelProps> = ({
  settings,
  tasks,
  online,
  accentHex,
  onAddTask,
  onUpdateTask,
  onDeleteTask,
  onReactorState,
}) => {
  const [goal, setGoal] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [agentMessage, setAgentMessage] = useState<string>(
    "Windows 11 companion agent not probed yet."
  );

  const handlePlan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!goal.trim() || loading) return;
    if (!online) {
      setError("Task planning requires an internet connection to Gemini.");
      return;
    }

    setLoading(true);
    setError(null);
    onReactorState("thinking");

    try {
      const res = await fetch("/api/tasks/plan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ goal: goal.trim(), model: settings.model }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not create task plan.");

      const steps = Array.isArray(data.steps)
        ? data.steps.map((s: Record<string, unknown>) => ({
            id: crypto.randomUUID(),
            label: String(s.label ?? "Step"),
            tool: String(s.tool ?? "assistant"),
            detail: String(s.detail ?? ""),
            requiresApproval: Boolean(s.requiresApproval),
            status: s.requiresApproval ? ("awaiting_approval" as const) : ("pending" as const),
          }))
        : [];

      const record: TaskRecord = {
        id: crypto.randomUUID(),
        title: String(data.title || goal.trim().slice(0, 60)),
        objective: String(data.objective || goal.trim()),
        riskLevel: String(data.riskLevel || "Standard"),
        createdAt: Date.now(),
        status: steps.some((s: { requiresApproval: boolean }) => s.requiresApproval)
          ? "awaiting_approval"
          : "active",
        steps,
      };
      onAddTask(record);
      setGoal("");
      onReactorState("listening");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Task planner failed.");
      onReactorState("error");
    } finally {
      setLoading(false);
    }
  };

  const updateStepStatus = (
    task: TaskRecord,
    stepId: string,
    nextStatus: TaskRecord["steps"][number]["status"]
  ) => {
    const nextSteps = task.steps.map((s) => (s.id === stepId ? { ...s, status: nextStatus } : s));
    const allDone = nextSteps.every((s) => s.status === "completed" || s.status === "skipped");
    const hasApproval = nextSteps.some((s) => s.status === "awaiting_approval");
    onUpdateTask({
      ...task,
      steps: nextSteps,
      status: allDone ? "completed" : hasApproval ? "awaiting_approval" : "active",
    });
  };

  const checkWindowsAgent = () => {
    setAgentMessage(`Checking ${settings.windowsAgentUrl}...`);
    try {
      const ws = new WebSocket(settings.windowsAgentUrl);
      const timer = window.setTimeout(() => {
        ws.close();
        setAgentMessage(
          `No local agent responded at ${settings.windowsAgentUrl}. Download spider_windows_agent.py from the Desktop tab.`
        );
      }, 2400);

      ws.onopen = () => {
        ws.send(JSON.stringify({ action: "system_info" }));
      };
      ws.onmessage = (evt) => {
        try {
          const msg = JSON.parse(String(evt.data));
          if (msg.event === "ready") return;
          window.clearTimeout(timer);
          if (msg.ok && msg.data) {
            setAgentMessage(
              `Connected: ${msg.data.os} · ${msg.data.cpu_count} CPU · ${msg.data.ram_used_gb}/${msg.data.ram_total_gb} GB RAM used`
            );
          } else {
            setAgentMessage(msg.error || "Agent responded without data.");
          }
          ws.close();
        } catch {
          window.clearTimeout(timer);
          setAgentMessage("Unexpected response from local agent.");
          ws.close();
        }
      };
      ws.onerror = () => {
        window.clearTimeout(timer);
        setAgentMessage(
          `Windows Agent offline (${settings.windowsAgentUrl}). Start spider_windows_agent.py on Windows 11 for authorized desktop control.`
        );
      };
    } catch {
      setAgentMessage("Local WebSocket probe unavailable in this browser context.");
    }
  };

  return (
    <div className="spider-fade-in flex h-full flex-col gap-5 overflow-y-auto spider-scrollbar p-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-white/10 pb-4">
        <div>
          <h2 className="font-display text-2xl font-semibold tracking-wide text-white">
            Task Orchestrator
          </h2>
          <p className="mt-1 text-sm text-[#8E95A4]">
            Decompose multi-step objectives with explicit approval gates before system or file actions.
          </p>
        </div>
        <button
          type="button"
          onClick={checkWindowsAgent}
          className="inline-flex items-center gap-2 rounded-lg border border-white/12 bg-[#14171F] px-3.5 py-2 text-xs font-medium text-[#E6E9EF] hover:border-white/25 whitespace-nowrap shrink-0"
        >
          <Terminal className="h-3.5 w-3.5" style={{ color: accentHex }} />
          Probe Windows Agent
        </button>
      </div>

      <div className="rounded-lg border border-white/10 bg-[#0D0F14] px-4 py-2.5 text-xs text-[#A3AABB]">
        {agentMessage}
      </div>

      <form onSubmit={handlePlan} className="spider-panel rounded-xl p-4">
        <div className="flex flex-col gap-3 sm:flex-row">
          <input
            type="text"
            value={goal}
            onChange={(e) => setGoal(e.target.value)}
            placeholder="Describe a task (e.g., Organize my Animations folder and prepare a Blender launch checklist)..."
            className="flex-1 rounded-lg border border-white/10 bg-[#08090C] px-3.5 py-2.5 text-sm text-white placeholder-[#5D6472] focus:border-white/30 focus:outline-none"
          />
          <button
            type="submit"
            disabled={loading || !goal.trim()}
            className="inline-flex items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-xs font-semibold text-white transition-opacity disabled:opacity-45 whitespace-nowrap shrink-0"
            style={{ backgroundColor: accentHex }}
          >
            {loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <ListChecks className="h-3.5 w-3.5" />}
            Plan Task
          </button>
        </div>
        {error && <p className="mt-2 text-xs text-red-400">{error}</p>}
      </form>

      {tasks.length === 0 ? (
        <div className="rounded-xl border border-white/8 bg-[#0D0F14] p-8 text-center text-sm text-[#8E95A4]">
          No task plans yet. Submit a goal above to break it into reviewable steps with approval controls.
        </div>
      ) : (
        <div className="space-y-4">
          {tasks.map((task) => {
            const doneCount = task.steps.filter((s) => s.status === "completed" || s.status === "skipped").length;
            const pct = task.steps.length > 0 ? Math.round((doneCount / task.steps.length) * 100) : 0;

            return (
              <div key={task.id} className="spider-panel rounded-xl p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h3 className="font-display text-base font-semibold text-white">{task.title}</h3>
                    <p className="mt-1 text-xs text-[#8E95A4]">
                      {task.status.replace("_", " ")} · Risk: {task.riskLevel} · {doneCount}/{task.steps.length} steps ({pct}%)
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onDeleteTask(task.id)}
                    className="text-[#5D6472] hover:text-red-400"
                    aria-label={`Delete task ${task.title}`}
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>

                <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                  <div
                    className="h-full transition-all duration-300"
                    style={{ width: `${pct}%`, backgroundColor: accentHex }}
                  />
                </div>

                <div className="mt-4 divide-y divide-white/8">
                  {task.steps.map((step) => (
                    <div key={step.id} className="flex flex-wrap items-start justify-between gap-3 py-3">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-medium text-white">{step.label}</span>
                          <span className="text-xs text-[#5D6472]">· {step.tool}</span>
                          {step.status === "awaiting_approval" && (
                            <span className="inline-flex items-center gap-1 text-xs text-amber-400">
                              <ShieldAlert className="h-3.5 w-3.5" />
                              Approval required
                            </span>
                          )}
                          {step.status === "completed" && (
                            <span className="inline-flex items-center gap-1 text-xs text-emerald-400">
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              Completed
                            </span>
                          )}
                          {step.status === "skipped" && (
                            <span className="text-xs text-[#7F8694]">Skipped</span>
                          )}
                        </div>
                        <p className="mt-1 text-xs text-[#8E95A4]">{step.detail}</p>
                      </div>

                      <div className="flex items-center gap-2">
                        {step.status === "awaiting_approval" && (
                          <button
                            type="button"
                            onClick={() => updateStepStatus(task, step.id, "approved")}
                            className="rounded-md px-2.5 py-1 text-xs font-medium text-white"
                            style={{ backgroundColor: accentHex }}
                          >
                            Approve
                          </button>
                        )}
                        {step.status !== "completed" && step.status !== "skipped" && (
                          <>
                            <button
                              type="button"
                              onClick={() => updateStepStatus(task, step.id, "completed")}
                              className="rounded-md border border-white/15 px-2.5 py-1 text-xs text-[#D4D8E0] hover:border-white/30"
                            >
                              Mark Done
                            </button>
                            <button
                              type="button"
                              onClick={() => updateStepStatus(task, step.id, "skipped")}
                              className="rounded-md border border-white/10 px-2 py-1 text-xs text-[#8E95A4] hover:text-white"
                              aria-label="Skip step"
                            >
                              <SkipForward className="h-3.5 w-3.5" />
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
