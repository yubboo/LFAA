// 聊天标签动作门面：为工作区与输入栏暴露最小入口，具体状态逻辑留在标签动作类。
import type { ChatSessionWorktree } from "./chat-types";
import type { ChatWorkspaceTabActions } from "./chat-workspace-tabs";

/** 供 ChatClientStore 继承的标签动作委托。 */
export abstract class ChatWorkspaceTabFacade {
  protected abstract readonly workspaceTabActions: ChatWorkspaceTabActions;

  /** 切换当前激活的工作区并恢复该工作区自己的标签组（对标 Orca 工作区切换）。 */
  activateWorkspace(target: { projectId: string | null; worktree?: ChatSessionWorktree | undefined }): Promise<void> {
    return this.workspaceTabActions.activateWorkspace(target);
  }

  /** 开启、切换或关闭指定工作区的中央右半屏分屏工具。 */
  setWorkspaceSplitTool(workspaceKey: string, tool: "terminal" | "diff" | "browser" | null): void {
    this.workspaceTabActions.setSplitTool(workspaceKey, tool);
  }

  /** 在当前工作区打开或激活终端 / 变更审查 / 浏览器中央标签。 */
  openWorkspaceToolTab(input: {
    contentType: "terminal" | "diff" | "browser";
    projectId: string | null;
    worktree?: ChatSessionWorktree | undefined;
  }): void {
    this.workspaceTabActions.openToolTab(input);
  }

  openAgentTerminalTab(input: {
    terminalId: string;
    agentId: string;
    agentName: string;
    projectId: string | null;
    worktree?: ChatSessionWorktree | undefined;
  }): void {
    this.workspaceTabActions.openAgentTerminalTab(input);
  }

  openSessionTab(sessionId: string): Promise<void> {
    return this.workspaceTabActions.openSession(sessionId);
  }

  activateChatTab(tabId: string): Promise<void> {
    return this.workspaceTabActions.activate(tabId);
  }

  closeChatTab(tabId: string): void {
    this.workspaceTabActions.close(tabId);
  }

  markActiveComposerDraft(hasDraft: boolean): void {
    this.workspaceTabActions.markActiveDraft(hasDraft);
  }
}
