// 解析与序列化会话的父子委派元数据，保持 session-store.ts 简洁且向后兼容旧会话记录。
import type { ChatSessionSummary, DelegationStatus } from "./types";

const VALID_STATUSES = new Set<DelegationStatus>([
  "queued",
  "running",
  "waiting_user",
  "completed",
  "failed",
  "stopped",
  "unknown",
]);

export type SessionDelegationFields = Pick<
  ChatSessionSummary,
  "parentSessionId" | "delegationId" | "delegationStatus" | "delegationTask"
>;

/** 从持久化对象或创建/更新输入中提取合法的委派元数据；无合法字段时返回空对象。 */
export function pickSessionDelegationFields(raw: Partial<SessionDelegationFields> | undefined): Partial<SessionDelegationFields> {
  if (!raw || typeof raw !== "object") return {};
  const result: Partial<SessionDelegationFields> = {};
  if (typeof raw.parentSessionId === "string" && raw.parentSessionId.trim()) {
    result.parentSessionId = raw.parentSessionId.trim();
  }
  if (typeof raw.delegationId === "string" && raw.delegationId.trim()) {
    result.delegationId = raw.delegationId.trim();
  }
  if (typeof raw.delegationStatus === "string" && VALID_STATUSES.has(raw.delegationStatus as DelegationStatus)) {
    result.delegationStatus = raw.delegationStatus as DelegationStatus;
  }
  if (typeof raw.delegationTask === "string" && raw.delegationTask.trim()) {
    result.delegationTask = raw.delegationTask.trim();
  }
  return result;
}
