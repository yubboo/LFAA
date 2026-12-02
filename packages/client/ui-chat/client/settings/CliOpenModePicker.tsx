// 设置中心「智能体打开方式」双模式选择器：提供「聊天」与「终端」两张带迷你界面预览的单选卡片。
// 关联：packages/client/ui-chat/client/settings/CliAgentsPanel.tsx；运行环境：浏览器。
import { useId, type ReactElement } from "react";
import { IconArrowUpCircle, IconCheck, IconChevronRight, IconRefresh } from "@tabler/icons-react";
import type { CliAgentMode } from "./cli-agents-client";
import { ChatModePreview, TerminalModePreview } from "./CliOpenModePreviews";
import styles from "./CliOpenModePicker.module.css";

interface CliOpenModePickerProps {
  isZh: boolean;
  value: CliAgentMode;
  refreshing: boolean;
  checkingUpdates: boolean;
  hasInstalled: boolean;
  onChange: (mode: CliAgentMode) => void;
  onRefresh: () => void;
  onCheckUpdates: () => void;
  onJumpToOverrides: () => void;
}

/** 智能体默认打开方式双模式选择器（聊天 / 终端）。 */
export function CliOpenModePicker({
  isZh,
  value,
  refreshing,
  checkingUpdates,
  hasInstalled,
  onChange,
  onRefresh,
  onCheckUpdates,
  onJumpToOverrides,
}: CliOpenModePickerProps) {
  const groupName = useId();

  const options: Array<{
    mode: CliAgentMode;
    title: string;
    description: string;
    preview: ReactElement;
  }> = [
    {
      mode: "chat",
      title: isZh ? "聊天" : "Chat",
      description: isZh ? "富文本界面，内嵌差异视图与组件" : "Rich interface with inline diffs and components",
      preview: <ChatModePreview isZh={isZh} />,
    },
    {
      mode: "terminal",
      title: isZh ? "终端" : "Terminal",
      description: isZh ? "原生终端里的交互式 CLI" : "Interactive CLI inside the native terminal",
      preview: <TerminalModePreview isZh={isZh} />,
    },
  ];

  return (
    <section className={styles.section} aria-labelledby={`${groupName}-heading`}>
      <div className={styles.header}>
        <div className={styles.headerText}>
          <h3 id={`${groupName}-heading`} className={styles.heading}>
            {isZh ? "智能体打开方式" : "Agent open mode"}
          </h3>
          <p className={styles.subtitle}>
            {isZh ? "选择新开智能体的默认打开方式" : "Choose the default experience when opening a new agent"}
          </p>
        </div>

        <div className={styles.headerActions}>
          {hasInstalled && (
            <button
              type="button"
              className={styles.refreshBtn}
              disabled={checkingUpdates}
              onClick={onCheckUpdates}
            >
              <IconArrowUpCircle size={14} aria-hidden="true" />
              <span>{checkingUpdates ? (isZh ? "检查中…" : "Checking…") : (isZh ? "检查更新" : "Check updates")}</span>
            </button>
          )}
          <button
            type="button"
            className={styles.refreshBtn}
            disabled={refreshing}
            onClick={onRefresh}
          >
            <IconRefresh size={14} aria-hidden="true" />
            <span>{refreshing ? (isZh ? "检测中…" : "Checking…") : (isZh ? "刷新检测" : "Refresh")}</span>
          </button>
        </div>
      </div>

      <fieldset className={styles.fieldset}>
        <legend className={styles.srOnly}>
          {isZh ? "选择新开智能体的默认打开方式" : "Default open mode for new agents"}
        </legend>

        <div className={styles.grid}>
          {options.map((item) => {
            const checked = value === item.mode;
            return (
              <label
                key={item.mode}
                className={`${styles.card} ${checked ? styles.cardChecked : ""}`}
                data-open-mode-card={item.mode}
              >
                <input
                  type="radio"
                  name={groupName}
                  value={item.mode}
                  checked={checked}
                  className={styles.radioInput}
                  onChange={() => onChange(item.mode)}
                />

                {item.preview}

                <span className={styles.cardFooter}>
                  <span className={styles.radioDot} aria-hidden="true">
                    {checked && <IconCheck size={11} stroke={3} />}
                  </span>
                  <span className={styles.cardText}>
                    <span className={styles.cardTitle}>{item.title}</span>
                    <span className={styles.cardDesc}>{item.description}</span>
                  </span>
                </span>
              </label>
            );
          })}
        </div>

        {hasInstalled && (
          <div className={styles.overrideBar}>
            <button type="button" className={styles.overrideLink} onClick={onJumpToOverrides}>
              <span>{isZh ? "按智能体覆盖" : "Override per agent"}</span>
              <IconChevronRight size={13} aria-hidden="true" />
            </button>
          </div>
        )}
      </fieldset>
    </section>
  );
}
