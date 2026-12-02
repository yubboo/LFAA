// 跨 Agent 无损上下文交接包（Lossless Handoff）：在会话中途切换外部 CLI Agent 时自动注入最近对话摘要、待办与工作区 Git 变更。
// 关联：packages/host/web-server/src/cli-agents/runner.ts；运行环境：Node Host。
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import type { ChatMessageRecord, ChatSessionRecord } from "@lfaa/memory";

const execFileAsync = promisify(execFile);
const GIT_STATUS_TIMEOUT_MS = 1_500;
const MAX_HISTORY_MESSAGES = 8;
const MAX_MESSAGE_CHARS = 600;
const MAX_TRANSCRIPT_CHARS = 3_600;
const MAX_SUMMARY_CHARS = 800;
const MAX_GIT_LINES = 20;

export type GitStatusProvider = (cwd: string) => Promise<string | null>;

/** 采集工作区精简 git status 摘要（超时或非 Git 仓库时静默返回 null）。 */
export async function defaultGitStatusProvider(cwd: string): Promise<string | null> {
  try {
    const { stdout } = await execFileAsync("git", ["status", "--short"], {
      cwd,
      timeout: GIT_STATUS_TIMEOUT_MS,
      windowsHide: true,
    });
    const lines = stdout
      .split(/\r?\n/u)
      .map((line) => line.trimEnd())
      .filter(Boolean);
    if (lines.length === 0) return null;
    if (lines.length <= MAX_GIT_LINES) return lines.join("\n");
    return `${lines.slice(0, MAX_GIT_LINES).join("\n")}\n... (+${lines.length - MAX_GIT_LINES} more)`;
  } catch {
    return null;
  }
}

function truncateText(raw: string, maxChars: number): string {
  const clean = raw.trim();
  if (clean.length <= maxChars) return clean;
  return `${clean.slice(0, maxChars - 1)}…`;
}

/** 过滤出早于当前用户输入的历史已完成消息，避免重复包含正在发送的本轮提问。 */
export function selectPriorMessages(
  messages: readonly ChatMessageRecord[],
  currentUserMessage: string,
): ChatMessageRecord[] {
  const completed = messages.filter(
    (msg) => msg.status !== "streaming" && typeof msg.content === "string" && msg.content.trim().length > 0,
  );
  if (completed.length === 0) return [];
  const last = completed[completed.length - 1];
  const trimmedCurrent = currentUserMessage.trim();
  if (last && last.role === "user" && last.content.trim() === trimmedCurrent) {
    return completed.slice(0, -1);
  }
  return completed;
}

export interface CrossAgentHandoffOptions {
  session: ChatSessionRecord;
  incomingAgentName: string;
  currentUserMessage: string;
  cwd: string;
  gitStatusProvider?: GitStatusProvider;
}

/** 构造注入给接棒 CLI Agent 首轮的结构化交接上下文；若无历史助手回复则返回 null。 */
export async function buildCrossAgentHandoffPrompt(
  options: CrossAgentHandoffOptions,
): Promise<string | null> {
  const prior = selectPriorMessages(options.session.messages ?? [], options.currentUserMessage);
  const hasPriorAssistant = prior.some((m) => m.role === "assistant");
  if (!hasPriorAssistant) return null;

  const sections: string[] = [
    `You are taking over an active LFAA workspace session ("${options.session.title || "Untitled"}") as ${options.incomingAgentName}.`,
    "Continue seamlessly from the prior conversation and workspace state below without re-asking settled questions.",
  ];

  if (options.session.contextSummary?.trim()) {
    sections.push(`## Session Summary\n${truncateText(options.session.contextSummary, MAX_SUMMARY_CHARS)}`);
  }

  const activeTodos = (options.session.todos ?? [])
    .filter((t) => t.status !== "completed" && t.content.trim())
    .slice(0, 8);
  if (activeTodos.length > 0) {
    const todoLines = activeTodos.map((t) => `- [${t.status}] ${truncateText(t.content, 160)}`);
    sections.push(`## Active Tasks\n${todoLines.join("\n")}`);
  }

  const recent = prior.slice(-MAX_HISTORY_MESSAGES);
  const transcriptLines: string[] = [];
  let usedChars = 0;
  for (let i = recent.length - 1; i >= 0; i -= 1) {
    const msg = recent[i]!;
    const speaker = msg.role === "user"
      ? "User"
      : `Assistant (${msg.model?.trim() || msg.authorAgentId?.trim() || "previous agent"})`;
    const body = truncateText(msg.content, MAX_MESSAGE_CHARS);
    const entry = `${speaker}: ${body}`;
    if (usedChars + entry.length > MAX_TRANSCRIPT_CHARS && transcriptLines.length > 0) break;
    transcriptLines.unshift(entry);
    usedChars += entry.length;
  }
  if (transcriptLines.length > 0) {
    sections.push(`## Recent Conversation\n${transcriptLines.join("\n\n")}`);
  }

  const gitProvider = options.gitStatusProvider ?? defaultGitStatusProvider;
  const gitStatus = await gitProvider(options.cwd);
  if (gitStatus) {
    sections.push(`## Workspace Git Status\n\`\`\`\n${gitStatus}\n\`\`\``);
  }

  return `<lfaa_agent_handoff>\n${sections.join("\n\n")}\n</lfaa_agent_handoff>\n\n${options.currentUserMessage}`;
}

/** 追踪每个会话中哪些外部 CLI Agent 已获得上下文，避免同一 Agent 连续多轮重复注入交接包。 */
export class CrossAgentHandoffTracker {
  private readonly syncedBySession = new Map<string, Set<string>>();

  hasSynced(sessionId: string, agentKey: string): boolean {
    return this.syncedBySession.get(sessionId)?.has(agentKey) ?? false;
  }

  markSynced(sessionId: string, agentKey: string): void {
    let set = this.syncedBySession.get(sessionId);
    if (!set) {
      set = new Set<string>();
      this.syncedBySession.set(sessionId, set);
    }
    set.add(agentKey);
  }

  clearSession(sessionId: string): void {
    this.syncedBySession.delete(sessionId);
  }
}
