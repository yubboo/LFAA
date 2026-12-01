// 展示所有聊天标签关闭后的空工作区，并提供直接新建入口。
import type { ChatClientStore } from "../store/chat-store";
import type { ChatSessionWorktree } from "../store/chat-types";
import styles from "./ChatEmptyState.module.css";

/** 显式空标签状态仍保留工作区标题和创建操作。 */
export function ChatEmptyState({
  id,
  label,
  projectId,
  worktree,
  store,
  workspaceLabel,
}: {
  id: string;
  label: string;
  projectId: string | null;
  worktree?: ChatSessionWorktree | undefined;
  store: ChatClientStore;
  workspaceLabel: string;
}) {
  return (
    <section id={id} className={styles.root} role="region" aria-label={workspaceLabel}>
      <button
        type="button"
        className={styles.action}
        onClick={() => store.startNewChatDraft({ projectId, ...(worktree ? { worktree } : {}) })}
      >
        {label}
      </button>
    </section>
  );
}
