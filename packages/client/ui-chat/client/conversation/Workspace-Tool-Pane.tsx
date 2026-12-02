// 中央多类型工作区标签视图：按 Orca 模型在当前工作区标签内承载终端、代码审查（Diff）与内置浏览器。
import { TerminalPane } from "@lfaa/client-ui-terminal/client";
import { RightBrowserPane } from "@lfaa/client-ui-browser/client";
import type { ChatClientStore } from "../store/chat-store";
import type { ChatWorkspaceTab } from "../store/chat-types";
import { RightGitReviewPane } from "../workbench/RightGitReviewPane";
import styles from "./Workspace-Tool-Pane.module.css";

/** 渲染当前工作区激活的工具标签，与同工作区 Agent 会话共享项目与工作树上下文。 */
export function WorkspaceToolPane({
  id,
  tab,
  store,
  contextSessionId,
  isZh,
}: {
  id: string;
  tab: Extract<ChatWorkspaceTab, { kind: "tool" }>;
  store: ChatClientStore;
  contextSessionId?: string | undefined;
  isZh: boolean;
}) {
  const surfaceSessionId = tab.agentTerminal?.terminalId || contextSessionId || tab.workspaceKey || "default";
  const label = tab.contentType === "terminal"
    ? (tab.agentTerminal?.agentName ?? (isZh ? "工作区终端" : "Workspace terminal"))
    : tab.contentType === "diff"
      ? (isZh ? "工作区代码审查" : "Workspace diff review")
      : (isZh ? "工作区浏览器" : "Workspace browser");

  return (
    <section id={id} className={styles.root} role="tabpanel" aria-label={label} data-workspace-tool-tab={tab.contentType}>
      {tab.contentType === "terminal" && (
        <TerminalPane sessionId={surfaceSessionId} isZh={isZh} />
      )}
      {tab.contentType === "diff" && (
        <RightGitReviewPane
          isZh={isZh}
          projectId={tab.projectId}
          worktreeId={tab.worktree?.id}
          {...(contextSessionId ? { sessionId: contextSessionId } : {})}
          store={store}
        />
      )}
      {tab.contentType === "browser" && (
        <RightBrowserPane sessionId={surfaceSessionId} isZh={isZh} />
      )}
    </section>
  );
}
