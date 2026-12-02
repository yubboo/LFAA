// CLI 智能体终端客户端：使用受控 Agent 身份和项目上下文创建、关闭 Host 终端。
import { fetchJson } from "./chat-http";
import type { ChatSessionItem, ChatSessionWorktree, ChatWorkspaceTab } from "./chat-types";
import { workspaceKeyFor } from "./workspace-scope";

export interface AgentTerminalTarget {
  agentId: string;
  projectId: string | null;
  worktreeId?: string;
  sourceSessionId?: string;
}

/** Host 负责解析命令、账号和目录；浏览器不传可执行文件或路径。 */
export function startAgentTerminal(target: AgentTerminalTarget): Promise<{ terminalId: string }> {
  return fetchJson("/api/agent-terminals", { method: "POST", body: JSON.stringify(target) });
}

/** 查询会话是否具备真实 provider 身份和可用的 CLI fork 能力。 */
export function canForkAgentTerminal(sessionId: string): Promise<{ available: boolean; reason?: string }> {
  return fetchJson(`/api/agent-terminals/can-fork?sessionId=${encodeURIComponent(sessionId)}`);
}

/** 只在 Codex 会话空闲时检查续接能力，运行结束后重新检查新生成的线程。 */
export function forkQuerySessionId(session: ChatSessionItem | undefined, runningSessionIds: readonly string[]): string | null {
  return session?.agentId === "cli:codex" && !runningSessionIds.includes(session.id) ? session.id : null;
}

/** 显式关闭 CLI 标签时结束其独立进程；切换标签仅断开视图连接。 */
export function closeAgentTerminal(terminalId: string): Promise<unknown> {
  return fetchJson(`/api/agent-terminals/${encodeURIComponent(terminalId)}`, { method: "DELETE" });
}

/** 每次启动拥有独立标签和终端身份，避免复用普通工作区终端。 */
export function createAgentTerminalTab(input: {
  terminalId: string;
  agentId: string;
  agentName: string;
  projectId: string | null;
  worktree?: ChatSessionWorktree | undefined;
}): Extract<ChatWorkspaceTab, { kind: "tool" }> {
  return {
    id: `agent-terminal:${input.terminalId}`,
    kind: "tool",
    contentType: "terminal",
    workspaceKey: workspaceKeyFor(input.projectId, input.worktree?.id),
    projectId: input.projectId,
    ...(input.worktree ? { worktree: input.worktree } : {}),
    agentTerminal: { terminalId: input.terminalId, agentId: input.agentId, agentName: input.agentName },
    hasDraft: false,
  };
}
