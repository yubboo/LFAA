// 渲染左二项目行右侧的快捷操作图标（仅保留 ··· 更多菜单与 + 新建工作树，保持行尾清爽不拥挤）。
import { useSyncExternalStore } from "react";
import { IconDots, IconPlus } from "@tabler/icons-react";
import type { WorkbenchProjectItem } from "@lfaa/ui-layout";
import type { WorkspaceLocaleMessages } from "../locales";
import type { ProjectMenuStore } from "../store/project-menu-store";
import styles from "./ProjectRowActions.module.css";

/** 为项目列表行提供清爽的「··· 更多操作」与「+ 新建工作树」双快捷入口。 */
export function ProjectRowActions({
  locale,
  project,
  menuStore,
}: {
  locale: WorkspaceLocaleMessages;
  project: WorkbenchProjectItem;
  menuStore: ProjectMenuStore;
  onNewChatInProject: (project: WorkbenchProjectItem) => void;
}) {
  // 仅订阅当前项目行的菜单展开态，避免悬停其它项目行时引发整列项目按钮集体重渲染。
  const isMenuOpen = useSyncExternalStore(
    menuStore.subscribe,
    () => menuStore.getSnapshot().actionMenu?.projectId === project.id,
    () => false,
  );
  const canCreateWorktree = project.kind !== "canvas" && Boolean(project.rootPath);

  return (
    <>
      <button
        type="button"
        className={`${styles.actionBtn} ${isMenuOpen ? styles.actionBtnActive : ""}`}
        aria-label={`${locale.projectMoreOptions}: ${project.name}`}
        aria-expanded={isMenuOpen}
        aria-haspopup="menu"
        data-project-more={project.id}
        title={locale.projectMoreOptions}
        onClick={(event) => {
          event.stopPropagation();
          menuStore.onMoreClick(project.id, event.currentTarget);
        }}
      >
        <IconDots aria-hidden="true" />
      </button>
      {canCreateWorktree && (
        <button
          type="button"
          className={styles.actionBtn}
          aria-label={`${locale.newWorktreeChat}: ${project.name}`}
          data-project-new-worktree={project.id}
          title={locale.newWorktreeChat}
          onClick={(event) => {
            event.stopPropagation();
            menuStore.openWorktree(project.id);
          }}
        >
          <IconPlus aria-hidden="true" />
        </button>
      )}
    </>
  );
}
