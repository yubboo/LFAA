// 单代理展开面板的三组下拉菜单：模型（含「更多模型」折叠）、Reasoning effort 与权限覆盖。
// 关联：packages/client/ui-chat/client/settings/CliAgentRuntimeSettings.tsx；运行环境：浏览器。
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  IconChevronDown,
  IconChevronRight,
  IconShield,
  IconShieldCheck,
  IconShieldExclamation,
  IconTerminal2,
} from "@tabler/icons-react";
import {
  fetchCliAgentModels,
  type CliAgentModelOption,
  type CliAgentPermissionOverride,
  type CliAgentSnapshot,
} from "./cli-agents-client";
import styles from "./CliAgentRuntimeSettings.module.css";

const EFFORT_OPTIONS: Array<{ value: string | null; labelZh: string; labelEn: string }> = [
  { value: null, labelZh: "默认", labelEn: "Default" },
  { value: "minimal", labelZh: "Minimal", labelEn: "Minimal" },
  { value: "low", labelZh: "Low", labelEn: "Low" },
  { value: "medium", labelZh: "Medium", labelEn: "Medium" },
  { value: "high", labelZh: "High", labelEn: "High" },
  { value: "xhigh", labelZh: "Extra high", labelEn: "Extra high" },
  { value: "max", labelZh: "Max", labelEn: "Max" },
  { value: "ultra", labelZh: "Ultra", labelEn: "Ultra" },
];

type OpenMenuKind = "model" | "effort" | "permission" | null;

export interface RuntimeDropdownPatch {
  selectedModel?: string | null;
  selectedReasoningEffort?: string | null;
  permissionMode?: CliAgentPermissionOverride;
}

export function CliAgentRuntimeDropdowns({
  agent,
  isZh,
  onPatch,
}: {
  agent: CliAgentSnapshot;
  isZh: boolean;
  onPatch: (patch: RuntimeDropdownPatch) => void;
}) {
  const [openMenu, setOpenMenu] = useState<OpenMenuKind>(null);
  const [showMoreModels, setShowMoreModels] = useState(false);
  const [models, setModels] = useState<CliAgentModelOption[]>([]);
  const [loadingModels, setLoadingModels] = useState(false);
  const [pos, setPos] = useState({ top: 0, left: 0 });
  const modelBtnRef = useRef<HTMLButtonElement>(null);
  const effortBtnRef = useRef<HTMLButtonElement>(null);
  const permBtnRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (openMenu !== "model" || models.length > 0) return;
    let alive = true;
    setLoadingModels(true);
    void fetchCliAgentModels(agent.id)
      .then((res) => { if (alive) setModels(res.models ?? []); })
      .catch(() => undefined)
      .finally(() => { if (alive) setLoadingModels(false); });
    return () => { alive = false; };
  }, [agent.id, models.length, openMenu]);

  useLayoutEffect(() => {
    if (!openMenu) return;
    const ref = openMenu === "model" ? modelBtnRef : openMenu === "effort" ? effortBtnRef : permBtnRef;
    const rect = ref.current?.getBoundingClientRect();
    if (!rect) return;
    const width = openMenu === "permission" ? 240 : 210;
    const left = Math.max(8, Math.min(rect.right - width, window.innerWidth - width - 8));
    const top = Math.min(rect.bottom + 6, window.innerHeight - 240);
    setPos({ top, left });
  }, [openMenu]);

  useEffect(() => {
    if (!openMenu) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        setOpenMenu(null);
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [openMenu]);

  const activeModel = models.find((m) => m.id === agent.selectedModel);
  const modelLabel = agent.selectedModel
    ? (activeModel?.displayName ?? agent.selectedModel)
    : (isZh ? "智能体默认" : "Agent default");

  const effortEntry = EFFORT_OPTIONS.find((e) => e.value === (agent.selectedReasoningEffort ?? null)) ?? EFFORT_OPTIONS[0]!;
  const effortLabel = isZh ? effortEntry.labelZh : effortEntry.labelEn;

  const permMode: CliAgentPermissionOverride = agent.permissionMode ?? "inherit";
  const permLabel = (() => {
    switch (permMode) {
      case "ask": return isZh ? "请求批准" : "Ask for approval";
      case "smart": return isZh ? "替我批准" : "Approve for me";
      case "full": return isZh ? "完全访问" : "Full access";
      case "agent-default": return isZh ? `使用 ${agent.name} 自己的设置` : `Use ${agent.name} default`;
      default: return isZh ? "与所有智能体相同" : "Same as all agents";
    }
  })();

  const primaryModels = models.slice(0, 4);
  const extraModels = models.slice(4);

  return (
    <>
      <div className={styles.settingRow}>
        <span className={styles.fieldLabel}>{isZh ? "模型" : "Model"}</span>
        <button
          ref={modelBtnRef}
          type="button"
          className={styles.dropdownTrigger}
          aria-expanded={openMenu === "model"}
          onClick={() => { setShowMoreModels(false); setOpenMenu(openMenu === "model" ? null : "model"); }}
        >
          <span>{modelLabel}</span>
          <IconChevronDown size={13} aria-hidden="true" />
        </button>
      </div>

      <div className={styles.settingRow}>
        <span className={styles.fieldLabel}>Reasoning effort</span>
        <button
          ref={effortBtnRef}
          type="button"
          className={styles.dropdownTrigger}
          aria-expanded={openMenu === "effort"}
          onClick={() => setOpenMenu(openMenu === "effort" ? null : "effort")}
        >
          <span>{effortLabel}</span>
          <IconChevronDown size={13} aria-hidden="true" />
        </button>
      </div>

      <div className={styles.settingRow}>
        <span className={styles.fieldLabel}>{isZh ? "权限" : "Permission"}</span>
        <button
          ref={permBtnRef}
          type="button"
          className={styles.dropdownTrigger}
          aria-expanded={openMenu === "permission"}
          onClick={() => setOpenMenu(openMenu === "permission" ? null : "permission")}
        >
          {permMode === "full" && <IconShieldExclamation size={13} className={styles.permWarn} aria-hidden="true" />}
          <span>{permLabel}</span>
          <IconChevronDown size={13} aria-hidden="true" />
        </button>
      </div>

      {openMenu && typeof document !== "undefined" && createPortal(
        <>
          <div className={styles.scrim} aria-hidden="true" onMouseDown={() => setOpenMenu(null)} />
          <div className={styles.menu} role="menu" style={{ top: pos.top, left: pos.left }}>
            {openMenu === "model" && (
              <>
                <button
                  type="button"
                  role="menuitem"
                  className={styles.menuItem}
                  onClick={() => { onPatch({ selectedModel: null }); setOpenMenu(null); }}
                >
                  <span className={styles.menuItemLeft}>
                    <span className={!agent.selectedModel ? styles.menuDot : styles.menuDotEmpty} />
                    <span>{isZh ? "智能体默认" : "Agent default"}</span>
                  </span>
                </button>
                {loadingModels && models.length === 0 && (
                  <span className={styles.mutedText}>{isZh ? "正在加载模型…" : "Loading models…"}</span>
                )}
                {primaryModels.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    role="menuitem"
                    className={styles.menuItem}
                    onClick={() => { onPatch({ selectedModel: m.id }); setOpenMenu(null); }}
                  >
                    <span className={styles.menuItemLeft}>
                      <span className={agent.selectedModel === m.id ? styles.menuDot : styles.menuDotEmpty} />
                      <span>{m.displayName}</span>
                    </span>
                  </button>
                ))}
                {extraModels.length > 0 && (
                  <>
                    <button
                      type="button"
                      role="menuitem"
                      className={styles.menuItem}
                      onClick={() => setShowMoreModels((v) => !v)}
                    >
                      <span className={styles.menuItemLeft}>
                        <span className={styles.menuDotEmpty} />
                        <span>{isZh ? `更多模型 (${extraModels.length})` : `More models (${extraModels.length})`}</span>
                      </span>
                      {showMoreModels ? <IconChevronDown size={13} /> : <IconChevronRight size={13} />}
                    </button>
                    {showMoreModels && extraModels.map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        role="menuitem"
                        className={styles.menuItem}
                        onClick={() => { onPatch({ selectedModel: m.id }); setOpenMenu(null); }}
                      >
                        <span className={styles.menuItemLeft}>
                          <span className={agent.selectedModel === m.id ? styles.menuDot : styles.menuDotEmpty} />
                          <span>{m.displayName}</span>
                        </span>
                      </button>
                    ))}
                  </>
                )}
              </>
            )}

            {openMenu === "effort" && EFFORT_OPTIONS.map((item) => (
              <button
                key={item.value ?? "default"}
                type="button"
                role="menuitem"
                className={styles.menuItem}
                onClick={() => { onPatch({ selectedReasoningEffort: item.value }); setOpenMenu(null); }}
              >
                <span className={styles.menuItemLeft}>
                  <span className={(agent.selectedReasoningEffort ?? null) === item.value ? styles.menuDot : styles.menuDotEmpty} />
                  <span>{isZh ? item.labelZh : item.labelEn}</span>
                </span>
              </button>
            ))}

            {openMenu === "permission" && (
              <>
                {([
                  { value: "inherit", labelZh: "与所有智能体相同", labelEn: "Same as all agents", icon: null },
                  { value: "ask", labelZh: "请求批准", labelEn: "Ask for approval", icon: <IconShield size={14} /> },
                  { value: "smart", labelZh: "替我批准", labelEn: "Approve for me", icon: <IconShieldCheck size={14} /> },
                  { value: "full", labelZh: "完全访问", labelEn: "Full access", icon: <IconShieldExclamation size={14} className={styles.permWarn} /> },
                ] as const).map((item) => (
                  <button
                    key={item.value}
                    type="button"
                    role="menuitem"
                    className={styles.menuItem}
                    onClick={() => { onPatch({ permissionMode: item.value }); setOpenMenu(null); }}
                  >
                    <span className={styles.menuItemLeft}>
                      <span className={permMode === item.value ? styles.menuDot : styles.menuDotEmpty} />
                      {item.icon}
                      <span className={item.value === "full" ? styles.permWarn : undefined}>
                        {isZh ? item.labelZh : item.labelEn}
                      </span>
                    </span>
                  </button>
                ))}
                <div className={styles.menuDivider} role="separator" />
                <button
                  type="button"
                  role="menuitem"
                  className={styles.menuItem}
                  onClick={() => { onPatch({ permissionMode: "agent-default" }); setOpenMenu(null); }}
                >
                  <span className={styles.menuItemLeft}>
                    <span className={permMode === "agent-default" ? styles.menuDot : styles.menuDotEmpty} />
                    <IconTerminal2 size={14} />
                    <span>{isZh ? `使用 ${agent.name} 自己的设置` : `Use ${agent.name} default`}</span>
                  </span>
                </button>
              </>
            )}
          </div>
        </>,
        document.body,
      )}
    </>
  );
}
