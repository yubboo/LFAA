// 验证群聊 SSE 流式回合（GroupTurnHub）与中途 abort 行为。
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { AgentRunEvent } from "@lfaa/agent";
import { GroupTurnHub, type GroupTurnEvent } from "../src/turn-stream";

describe("GroupTurnHub streaming and abort", () => {
  it("streams speaker deltas in order and supports aborting mid-turn", async () => {
    const listeners = new Map<string, (ev: AgentRunEvent) => void>();
    const abortedRuns: string[] = [];
    const startedModes: Array<{ permissionMode?: string; reasoningEffort?: string }> = [];
    let runSeq = 0;

    const hub = new GroupTurnHub({
      memory: {
        getSession: async () => ({
          id: "g1",
          title: "研发群",
          projectId: "p1",
          sectionId: null,
          pinned: false,
          archived: false,
          messageCount: 0,
          kind: "group",
          group: { agentIds: ["xiaoyu", "cli:claude"], hostAgentId: "xiaoyu", maxSpeakersPerRound: 2 },
          messages: [],
          createdAt: 1,
          updatedAt: 1,
        }),
        updateSession: async () => null,
      },
      agent: {
        startRun: async (input) => {
          runSeq += 1;
          startedModes.push({
            ...(input.permissionMode === undefined ? {} : { permissionMode: input.permissionMode }),
            ...(input.reasoningEffort === undefined ? {} : { reasoningEffort: input.reasoningEffort }),
          });
          const runId = `run-${runSeq}`;
          return { runId, sessionId: input.sessionId, assistantMessageId: `msg-${runSeq}`, workspaceRoots: [] };
        },
        subscribeRun: (runId, listener) => {
          listeners.set(runId, listener);
          return () => listeners.delete(runId);
        },
        waitForRun: async (runId) => {
          // 等待微任务让订阅建立后发出流式事件
          await new Promise((r) => setTimeout(r, 10));
          const listener = listeners.get(runId);
          listener?.({
            type: "approval_required",
            runId,
            approvalId: `approval-${runId}`,
            toolName: "run_command",
            permissionLevel: "exec",
            argsPreview: "pwd",
            permissionMode: "ask",
          });
          listener?.({ type: "delta", runId, seq: 1, kind: "text", text: `hi from ${runId}` });
          listener?.({ type: "approval_resolved", runId, approvalId: `approval-${runId}` });
          listener?.({ type: "run_finished", runId, sessionId: "g1", assistantMessageId: "m1", status: "done" });
        },
        abortRun: (runId) => {
          abortedRuns.push(runId);
          return true;
        },
      },
      newTurnId: () => "turn-1",
    });

    const started = await hub.start({
      sessionId: "g1",
      userMessage: "一起看下",
      mentions: ["xiaoyu", "cli:claude"],
      permissionMode: "ask",
      reasoningEffort: "max",
    });
    assert.equal(started.turnId, "turn-1");
    assert.deepEqual(started.speakers.map((s) => s.agentId), ["xiaoyu", "cli:claude"]);

    const events: GroupTurnEvent[] = [];
    await new Promise<void>((resolve) => {
      hub.subscribe("turn-1", (ev) => {
        events.push(ev);
        if (ev.type === "turn_finished") resolve();
      });
    });

    const deltas = events.filter((e) => e.type === "delta").map((e) => `${e.agentId}:${e.text}`);
    assert.deepEqual(deltas, ["xiaoyu:hi from run-1", "cli:claude:hi from run-2"]);
    const approvals = events.filter((e) => e.type === "approval_required");
    assert.equal(approvals[0]?.runId, "run-1");
    assert.equal(approvals[0]?.agentId, "xiaoyu");
    assert.equal(approvals[0]?.permissionMode, "ask");
    assert.deepEqual(startedModes[0], { permissionMode: "ask", reasoningEffort: "max" });
    assert.equal(abortedRuns.length, 0);
  });
});
