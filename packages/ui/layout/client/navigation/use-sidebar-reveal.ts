// 左二活动标签临时定位：不改写用户保存的分组或工作区折叠偏好。
import { useEffect, useState } from "react";
import type { WorkbenchChatSessionSummary } from "../../contract/index";
import type { BuiltinGroupName } from "../shell/ui-preferences";

/** 由当前会话和分组推导临时展开的行。 */
export function resolveRevealRows(session: WorkbenchChatSessionSummary | undefined, activeGroup: string | null) {
  const group = session?.projectId ? activeGroup : session ? "recent" : null;
  const projectRow = session?.projectId && group && group !== "recent" ? `${group}:${session.projectId}` : null;
  return { group, projectRow, workspaceRow: projectRow ? `${projectRow}:workspace:${session?.worktree?.id ?? "main"}` : null };
}

/** 切换标签时定位，手动折叠立即取消临时定位。 */
export function useSidebarReveal(input: {
  activeTargetId: string | null;
  sessions: WorkbenchChatSessionSummary[];
  activeGroup: string | null;
  expanded: Record<BuiltinGroupName, boolean>;
  projects: Record<string, boolean>;
  sections: Record<string, boolean>;
  toggleBuiltin: (group: BuiltinGroupName) => void;
  toggleSection: (id: string) => void;
  toggleProject: (id: string) => void;
}) {
  const [revealId, setRevealId] = useState(input.activeTargetId);
  useEffect(() => { setRevealId(input.activeTargetId); }, [input.activeTargetId]);
  const revealed = revealId === input.activeTargetId ? input.sessions.find((session) => session.id === revealId) : undefined;
  const { group, projectRow, workspaceRow } = resolveRevealRows(revealed, input.activeGroup);
  const expanded = {
    ...input.expanded,
    pinned: input.expanded.pinned || group === "pinned",
    projects: input.expanded.projects || group === "project",
    recent: input.expanded.recent || group === "recent",
  };
  const sections = group?.startsWith("sec-") ? { ...input.sections, [group.slice(4)]: true } : input.sections;
  const projects = { ...input.projects };
  if (projectRow) projects[projectRow] = true;
  if (workspaceRow) projects[workspaceRow] = true;

  const toggleBuiltin = (id: BuiltinGroupName) => {
    const forced = !input.expanded[id] && expanded[id];
    setRevealId(null);
    if (!forced) input.toggleBuiltin(id);
  };
  const toggleSection = (id: string) => {
    const forced = input.sections[id] === false && sections[id] !== false;
    setRevealId(null);
    if (!forced) input.toggleSection(id);
  };
  const toggleProject = (id: string) => {
    const forced = input.projects[id] === false && projects[id] !== false;
    setRevealId(null);
    if (!forced) input.toggleProject(id);
  };
  return { revealed, expanded, sections, projects, toggleBuiltin, toggleSection, toggleProject };
}
