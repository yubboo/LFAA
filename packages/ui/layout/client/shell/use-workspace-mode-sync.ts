// 选择项目时同步新会话草稿；已开始的会话保留原有工作目录。
import type { WorkbenchClientService } from "../workbench-service";

/** 选中项目时只修改草稿绑定，避免影响已打开会话。 */
export function bindProjectContextOnSelect(service: WorkbenchClientService, projectId: string): void {
  const snapshot = service.getSnapshot();
  service.setActiveProject(projectId);
  // 已打开的会话不改绑，避免污染历史聊天的项目归属。
  if (!snapshot.activeChatSessionId) {
    void snapshot.chatProvider?.setActiveProjectBinding?.(projectId);
  }
}
