// 跨 Agent 会话接力工具：从既有会话提取结构化对话记录，供 @ 引用会话时无损传递给新 Agent。
import { fetchJson } from "../store/chat-http";
import type { ChatSessionDetail } from "../store/chat-types";

/** 把会话摘要与最近几轮对话整理为紧凑交接文本，优先保留最新进展。 */
export function formatSessionHandoffTranscript(session: ChatSessionDetail, maxChars = 6000): string {
  const meta: string[] = [];
  if (session.agentId) meta.push(`执行者: ${session.agentId}`);
  if (session.worktree?.branch) meta.push(`工作树分支: ${session.worktree.branch}`);
  const header = meta.length > 0 ? `(${meta.join(" · ")})\n` : "";

  const entries: string[] = [];
  for (const msg of session.messages) {
    const content = msg.content.trim();
    if (!content) continue;
    const roleLabel = msg.role === "user" ? "User" : (msg.authorAgentId ? `Assistant(${msg.authorAgentId})` : "Assistant");
    const clipped = content.length > 1600 ? `${content.slice(0, 1600)}…` : content;
    entries.push(`[${roleLabel}]\n${clipped}`);
  }

  if (entries.length === 0) {
    return `${header}${session.summary?.trim() || "（该会话暂无文本消息）"}`;
  }

  // 从最新消息往前贪心截取，保证新 Agent 优先看到最近结论与上下文。
  const picked: string[] = [];
  let total = header.length;
  for (let index = entries.length - 1; index >= 0; index -= 1) {
    const chunk = entries[index]!;
    if (picked.length > 0 && total + chunk.length + 2 > maxChars) break;
    picked.unshift(chunk);
    total += chunk.length + 2;
  }
  const omitted = entries.length - picked.length;
  const omittedNote = omitted > 0 ? `（已省略更早的 ${omitted} 条消息）\n\n` : "";
  return `${header}${omittedNote}${picked.join("\n\n")}`;
}

/** 按需从 Host 拉取目标会话详情并生成跨 Agent 接力上下文。 */
export async function fetchSessionHandoffPreview(sessionId: string): Promise<string> {
  const res = await fetchJson<{ session: ChatSessionDetail }>(`/api/chat/sessions/${encodeURIComponent(sessionId)}`);
  return formatSessionHandoffTranscript(res.session);
}
