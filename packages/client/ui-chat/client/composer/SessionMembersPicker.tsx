// 聊天输入栏 Agent 选择器：1 位即单聊，拉入 ≥2 位即在同一聊天界面升级为多 Agent 协作。
// 关联：packages/client/ui-chat/client/composer/ComposerBottomBar.tsx；运行环境：浏览器。
import { useEffect, useLayoutEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { IconCheck, IconChevronDown, IconChevronRight, IconExclamationMark, IconUsers } from "@tabler/icons-react";
import { AgentBrandIcon } from "@lfaa/ui-icons/client";
import type { AgentDispatchOption } from "./composer-context";
import { useSessionMembersPopover } from "./useSessionMembersPopover";
import { fetchJson } from "../store/chat-http";
import {
  fetchCliAgentsOverview,
  prefetchCliAgentModels,
  subscribeCliAgentsChanged,
  type CliAgentSnapshot,
} from "../settings/cli-agents-client";
import styles from "./SessionMembersPicker.module.css";

export type TeamMemberOption = AgentDispatchOption;

export interface SessionTeamSelection {
  agentIds: string[];
  memberRoles: Record<string, string>;
}

/** 从当前会话或草稿团队状态解析统一的协作成员与分工（单聊默认小鱼）。 */
export function resolveSessionTeam(
  activeSession: { kind?: "single" | "group"; agentId?: string | null; group?: { agentIds: string[]; memberRoles?: Record<string, string> } } | null,
  draftTeam?: { agentIds: string[]; memberRoles?: Record<string, string> },
): SessionTeamSelection {
  if (activeSession) {
    if (activeSession.kind === "group" && activeSession.group && activeSession.group.agentIds.length >= 2) {
      return { agentIds: activeSession.group.agentIds, memberRoles: activeSession.group.memberRoles ?? {} };
    }
    return { agentIds: [activeSession.agentId || "xiaoyu"], memberRoles: {} };
  }
  if (draftTeam && draftTeam.agentIds.length > 0) {
    return { agentIds: draftTeam.agentIds, memberRoles: draftTeam.memberRoles ?? {} };
  }
  return { agentIds: ["xiaoyu"], memberRoles: {} };
}

/** 格式化消息发言者标签：把 cli:* 或内置 ID 转成易读名称。 */
export function formatSpeakerLabel(agentId: string): { name: string; isCli: boolean } {
  if (agentId === "xiaoyu") return { name: "小鱼", isCli: false };
  if (agentId.startsWith("cli:")) {
    const raw = agentId.slice(4);
    const map: Record<string, string> = {
      claude: "Claude Code",
      codex: "Codex",
      agy: "Antigravity",
      opencode: "OpenCode",
      dsh: "DeepSeek Harness",
      goose: "Goose",
      pi: "Pi",
      copilot: "GitHub Copilot CLI",
      zcode: "ZCode (GLM)",
      cursor: "Cursor CLI",
      "cursor-agent": "Cursor Agent",
      grok: "Grok CLI",
      qwen: "Qwen Code",
      kimi: "Kimi Code",
    };
    return { name: map[raw] ?? raw, isCli: true };
  }
  return { name: agentId, isCli: false };
}

/** 拉取可选协作 Agent（内置/自定义角色 + 本机已安装且支持聊天的官方 CLI）。 */
export function useTeamMemberOptions(): TeamMemberOption[] {
  const [options, setOptions] = useState<TeamMemberOption[]>([{ id: "xiaoyu", name: "小鱼", isCli: false }]);

  useEffect(() => {
    let alive = true;
    const load = async () => {
      try {
        const [agentsRes, cliRes] = await Promise.all([
          fetchJson<{ agents: Array<{ id: string; name: string; enabled: boolean }> }>("/api/agents").catch(() => ({ agents: [] })),
          fetchCliAgentsOverview().catch(() => ({ agents: [] })),
        ]);
        if (!alive) return;
        const roles: TeamMemberOption[] = (agentsRes.agents ?? [])
          .filter((a) => a.enabled)
          .map((a) => ({ id: a.id, name: a.name, isCli: false }));
        const enabledClis = (cliRes.agents ?? []).filter((c) => c.installed && c.enabled && c.supportsChat);
        const clis: TeamMemberOption[] = enabledClis.map((c) => ({ id: `cli:${c.id}`, name: `${c.name}`, isCli: true }));
        prefetchCliAgentModels(enabledClis.map((c) => c.id));
        const combined = roles.length > 0 ? [...roles, ...clis] : [{ id: "xiaoyu", name: "小鱼", isCli: false }, ...clis];
        setOptions(combined);
      } catch {
        // 保持兜底小鱼
      }
    };
    void load();
    const unsub = subscribeCliAgentsChanged(() => void load());
    return () => {
      alive = false;
      unsub();
    };
  }, []);

  return options;
}

export function SessionMembersPicker({
  isZh,
  options,
  selectedIds,
  memberRoles,
  disabled = false,
  onApply,
}: {
  isZh: boolean;
  options: TeamMemberOption[];
  selectedIds: string[];
  memberRoles: Record<string, string>;
  disabled?: boolean;
  onApply: (next: SessionTeamSelection) => void;
}) {
  const [draftIds, setDraftIds] = useState<string[]>(selectedIds);
  const [draftRoles, setDraftRoles] = useState<Record<string, string>>(memberRoles);
  const [moreAgents, setMoreAgents] = useState<CliAgentSnapshot[]>([]);
  const [moreExpanded, setMoreExpanded] = useState(false);
  const popover = useSessionMembersPopover(`${options.length}:${draftIds.length}:${moreExpanded}`);
  const { open, mounted, position, popoverRef, scrimRef, triggerRef, openPopover, closePopover, onScrimPointerDown } = popover;

  const optionMap = useMemo(() => new Map(options.map((o) => [o.id, o])), [options]);
  const effectiveIds = selectedIds.length > 0 ? selectedIds : ["xiaoyu"];
  const isGroup = effectiveIds.length >= 2;

  useEffect(() => {
    if (!open) return;
    let alive = true;
    void fetchCliAgentsOverview()
      .then((overview) => {
        if (!alive) return;
        const availableIds = new Set(options.map((o) => o.id));
        setMoreAgents((overview.agents ?? []).filter((cli) => !availableIds.has(`cli:${cli.id}`)));
      })
      .catch(() => undefined);
    return () => { alive = false; };
  }, [open, options]);

  useLayoutEffect(() => {
    if (!open) return;
    setDraftIds(effectiveIds);
    setDraftRoles(memberRoles);
  }, [open, effectiveIds.join(","), JSON.stringify(memberRoles)]);

  const toggleId = (id: string) => {
    setDraftIds((prev) => {
      if (prev.includes(id)) {
        if (prev.length <= 1) return prev;
        return prev.filter((item) => item !== id);
      }
      return [...prev, id];
    });
  };

  const label = isGroup
    ? effectiveIds.slice(0, 2).map((id) => optionMap.get(id)?.name ?? id).join(" + ")
      + (effectiveIds.length > 2 ? ` +${effectiveIds.length - 2}` : "")
    : optionMap.get(effectiveIds[0]!)?.name ?? effectiveIds[0]!;

  return (
    <div className={styles.wrap}>
      <button
        ref={triggerRef}
        type="button"
        className={`${styles.trigger} ${isGroup ? styles.triggerGroup : ""} ${open ? styles.triggerOpen : ""}`}
        disabled={disabled}
        aria-expanded={open}
        aria-label={isZh ? `会话成员：${label}` : `Session members: ${label}`}
        onClick={() => {
          if (open) closePopover();
          else openPopover();
        }}
      >
        {isGroup
          ? <IconUsers size={14} aria-hidden="true" />
          : <AgentBrandIcon agentId={effectiveIds[0]} size={15} variant="badge" />}
        <span className={styles.triggerCaption}>{isZh ? "会话成员" : "Members"}:</span>
        <span className={styles.triggerLabel}>{label}</span>
      </button>

      {(mounted || open) && typeof document !== "undefined" && createPortal(
        <>
          <div
            ref={scrimRef}
            className={styles.scrim}
            data-state={open ? "open" : "closed"}
            aria-hidden="true"
            onPointerDown={onScrimPointerDown}
          />
          <div
            ref={popoverRef}
            className={styles.popover}
            role="dialog"
            aria-label={isZh ? "选择协作 Agent" : "Select Agents"}
            data-state={open ? "open" : "closed"}
            style={{
              left: position ? `${position.left}px` : "0px",
              top: position ? `${position.top}px` : "0px",
              visibility: position ? "visible" : "hidden",
            }}
          >
            <div className={styles.head}>
              <span className={styles.title}>{isZh ? "Agent 协作" : "Agent team"}</span>
              <span className={styles.hint}>
                {draftIds.length >= 2
                  ? (isZh ? `已选 ${draftIds.length} 位（群协作）` : `${draftIds.length} active (Group)`)
                  : (isZh ? "选 2 位及以上开启群聊" : "Pick 2+ for group chat")}
              </span>
            </div>

            <div className={styles.list}>
              {options.map((opt) => {
                const checked = draftIds.includes(opt.id);
                return (
                  <div key={opt.id} className={`${styles.memberBox} ${checked ? styles.memberBoxActive : ""}`}>
                    <button
                      type="button"
                      className={styles.memberRow}
                      aria-pressed={checked}
                      onClick={() => toggleId(opt.id)}
                    >
                      <span className={styles.memberLeft}>
                        <AgentBrandIcon agentId={opt.id} size={16} variant="badge" />
                        <span>{opt.name}</span>
                        {opt.isCli && <span className={`${styles.badge} ${styles.badgeCli}`}>CLI</span>}
                      </span>
                      {checked && <IconCheck size={14} stroke={2.2} aria-hidden="true" />}
                    </button>
                    {checked && draftIds.length >= 2 && (
                      <input
                        type="text"
                        className={styles.roleInput}
                        placeholder={isZh ? "分工说明（可选，如：策划 / 写后端 / 审查）" : "Role (optional, e.g. Planner / Coder / Reviewer)"}
                        value={draftRoles[opt.id] ?? ""}
                        onChange={(e) => setDraftRoles((prev) => ({ ...prev, [opt.id]: e.target.value }))}
                      />
                    )}
                  </div>
                );
              })}

              {moreAgents.length > 0 && (
                <div className={styles.moreGroup}>
                  <button
                    type="button"
                    className={styles.moreToggle}
                    aria-expanded={moreExpanded}
                    onClick={() => setMoreExpanded((prev) => !prev)}
                  >
                    {moreExpanded ? <IconChevronDown size={13} aria-hidden="true" /> : <IconChevronRight size={13} aria-hidden="true" />}
                    <span>{isZh ? `更多 Agent (${moreAgents.length})` : `More Agents (${moreAgents.length})`}</span>
                  </button>
                  {moreExpanded && moreAgents.map((cli) => (
                    <div key={cli.id} className={styles.unavailableRow} title={cli.installHint}>
                      <span className={styles.memberLeft}>
                        <span className={styles.dimIcon}>
                          <AgentBrandIcon agentId={`cli:${cli.id}`} size={16} variant="badge" />
                        </span>
                        <span className={styles.unavailableName}>{cli.name}</span>
                      </span>
                      <span className={styles.unavailableMark} aria-label={isZh ? "未安装" : "Not installed"}>
                        <IconExclamationMark size={14} stroke={2.4} aria-hidden="true" />
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className={styles.footer}>
              <span className={styles.hint}>
                {isZh ? "群聊可用 # 指定发言顺序" : "Use #name to order group replies"}
              </span>
              <button
                type="button"
                className={styles.applyBtn}
                disabled={draftIds.length === 0}
                onClick={() => {
                  const cleanedRoles: Record<string, string> = {};
                  for (const id of draftIds) {
                    const r = draftRoles[id]?.trim();
                    if (r) cleanedRoles[id] = r;
                  }
                  onApply({ agentIds: draftIds, memberRoles: cleanedRoles });
                  closePopover();
                  triggerRef.current?.focus();
                }}
              >
                {isZh ? "应用" : "Apply"}
              </button>
            </div>
          </div>
        </>,
        document.body,
      )}
    </div>
  );
}
