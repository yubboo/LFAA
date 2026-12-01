// 聊天标签动作门面：为工作区与输入栏暴露最小入口，具体状态逻辑留在标签动作类。
import type { ChatWorkspaceTabActions } from "./chat-workspace-tabs";

/** 供 ChatClientStore 继承的标签动作委托。 */
export abstract class ChatWorkspaceTabFacade {
  protected abstract readonly workspaceTabActions: ChatWorkspaceTabActions;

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
