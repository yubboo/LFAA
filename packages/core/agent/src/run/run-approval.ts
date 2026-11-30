// AgentRun 审批桥：把内部工具与外部 CLI 的确认请求统一送入会话事件与待审批状态。
// 关联：run-begin.ts、AgentService.resolveApproval；运行环境：Node Host。
import type { ActiveRunRecord } from "./run-records";
import type { AgentRunEvent, ApprovalAnswer, PendingToolApproval } from "../types";

/** 将一次审批登记进运行记录并向当前订阅者广播；用户决策或运行中止后统一结算。 */
export function createRunApprovalBridge(input: {
  runId: string;
  controller: AbortController;
  record: ActiveRunRecord;
  emit: (event: AgentRunEvent) => void;
}): (request: PendingToolApproval, signal?: AbortSignal) => Promise<ApprovalAnswer> {
  const { runId, controller, record, emit } = input;
  return (request, signal = controller.signal) => new Promise((resolve) => {
    if (controller.signal.aborted || signal.aborted) { resolve(false); return; }
    const settle = (answer: ApprovalAnswer) => {
      if (!record.pendingApprovals.delete(request.approvalId)) return;
      signal.removeEventListener("abort", onAbort);
      emit({ type: "approval_resolved", runId, approvalId: request.approvalId });
      resolve(answer);
    };
    const onAbort = () => settle(false);
    record.pendingApprovals.set(request.approvalId, { ...request, resolve: settle });
    signal.addEventListener("abort", onAbort, { once: true });
    if (signal.aborted) onAbort();
    if (!record.pendingApprovals.has(request.approvalId)) return;
    emit({ type: "approval_required", runId, ...request });
  });
}
