// 已完成文件活动行：文件名芯片打开右栏，其余行区域与两处 disclosure 共用展开状态。
import { memo, useId, useState } from "react";
import { FileTypeIcon } from "@lfaa/ui-icons/client";
import { ActivityPathTip } from "./Activity-Path-Tip";
import {
  IconChevronRight,
  IconFileMinus,
  IconFilePlus,
  IconFileSearch,
  IconPencil,
} from "@tabler/icons-react";
import type { AgentStepItem } from "../store/chat-types";
import {
  formatReadLineRange,
  getActivityReadRange,
  getDisplayFileName,
  getFileActivityKind,
  normalizeDisplayPath,
} from "../shared/file-activity";
import { timelineMessages, type ChatLocaleMessages } from "../locales";
import styles from "./StepTraceList.module.css";
import rowStyles from "./File-Activity-Row.module.css";

/** 根据真实文件动作返回左侧语义图标。 */
function resolveFileKindIcon(kind: ReturnType<typeof getFileActivityKind>) {
  if (kind === "created") return IconFilePlus;
  if (kind === "deleted") return IconFileMinus;
  if (kind === "analyzed") return IconFileSearch;
  return IconPencil;
}

/** 展示活动步骤已保存的变更快照或文件读取结果；缺少历史内容时不从磁盘重新读取。 */
function FileActivityDetails({ step, path, id, labels, hidden }: {
  step: AgentStepItem;
  path: string;
  id: string;
  labels: (typeof timelineMessages)[keyof typeof timelineMessages];
  hidden: boolean;
}) {
  const change = step.fileChange;
  const result = step.resultPreview;

  return (
    <div id={id} className={rowStyles.fileDetails} role="region" aria-label={labels.fileDetails(getDisplayFileName(path))} hidden={hidden}>
      {change ? (
        <>
          {change.before ? (
            <section className={rowStyles.fileDetailSection}>
              <span className={rowStyles.fileDetailLabel}>{labels.before}</span>
              <pre className={rowStyles.fileSnapshot} data-change="remove">{change.before}</pre>
            </section>
          ) : null}
          {change.after ? (
            <section className={rowStyles.fileDetailSection}>
              <span className={rowStyles.fileDetailLabel}>{labels.after}</span>
              <pre className={rowStyles.fileSnapshot} data-change="add">{change.after}</pre>
            </section>
          ) : null}
          {!change.before && !change.after && (
            <p className={rowStyles.fileDetailNote}>
              {change.operation === "created" ? labels.emptyFile : labels.noTextChange}
            </p>
          )}
          {change.truncated && <p className={rowStyles.fileDetailNote}>{labels.clipped}</p>}
        </>
      ) : result?.trim() ? (
        <pre className={rowStyles.fileSnapshot}>{result}</pre>
      ) : (
        <p className={rowStyles.fileDetailNote}>{labels.noFileSnapshot}</p>
      )}
    </div>
  );
}

/** 渲染单条已完成的文件活动行（创建/编辑/删除/分析），分离右栏预览和行内快照展开。 */
export const FileActivityRow = memo(function FileActivityRow({
  step,
  path,
  elapsed,
  locale,
  selected,
  onOpenFile,
}: {
  step: AgentStepItem;
  path: string;
  elapsed?: string | undefined;
  locale: ChatLocaleMessages;
  selected: boolean;
  onOpenFile: (stepId: string) => void;
}) {
  const labels = timelineMessages[locale.isZh ? "zh" : "en"];
  const kind = getFileActivityKind(step);
  const Icon = resolveFileKindIcon(kind);
  const fullPath = normalizeDisplayPath(path);
  const displayName = getDisplayFileName(fullPath);
  const lineRangeText = formatReadLineRange(getActivityReadRange(step));
  const hoverPathText = lineRangeText ? `${fullPath} ${lineRangeText}` : fullPath;
  const [expanded, setExpanded] = useState(false);
  const detailsId = useId();
  const toggleLabel = expanded ? labels.collapseFileDetails(displayName) : labels.expandFileDetails(displayName);

  return (
    <>
      <div
        className={`${styles.activityRow} ${styles.fileActivity} ${rowStyles.fileRow}`}
        data-kind={kind}
        data-expanded={expanded}
        onClick={(event) => {
          // 行内点击在本组件消费，避免上层工作台把它当成其它区域交互。
          event.stopPropagation();
          if (event.target instanceof Element && event.target.closest("[data-file-open]")) return;
          setExpanded((current) => !current);
        }}
      >
        <button
          type="button"
          className={`${rowStyles.disclosureButton} ${rowStyles.leadingToggle}`}
          data-file-disclosure-zone="leading"
          aria-label={toggleLabel}
          aria-expanded={expanded}
          aria-controls={detailsId}
        >
          <span className={`${styles.icon} ${rowStyles.actionIconWrap}`} data-icon-slot="true" aria-hidden="true">
            <Icon size={15} className={rowStyles.actionIcon} />
          </span>
          <span className={`${styles.toolVerb} ${rowStyles.fileVerb}`} data-activity-verb="true">{labels.fileKinds[kind]}</span>
        </button>
        <span className={rowStyles.fileTargetSlot}>
          <ActivityPathTip path={fullPath} text={hoverPathText}>
            <button
              type="button"
              className={rowStyles.fileChip}
              aria-label={labels.openFileInRight(displayName)}
              aria-pressed={selected}
              data-file-open="true"
              onClick={() => onOpenFile(step.id)}
            >
              <span className={rowStyles.fileChipIcon} aria-hidden="true">
                <FileTypeIcon name={fullPath} kind="file" size={15} className={rowStyles.fileGlyph ?? ""} />
              </span>
              <span className={rowStyles.fileLabel}>{displayName}</span>
              {lineRangeText && <span className={rowStyles.lineRange}>{lineRangeText}</span>}
            </button>
          </ActivityPathTip>
        </span>
        <button
          type="button"
          className={`${rowStyles.disclosureButton} ${rowStyles.trailingToggle}`}
          data-file-disclosure-zone="trailing"
          aria-label={toggleLabel}
          aria-expanded={expanded}
          aria-controls={detailsId}
        >
          <span className={`${styles.lineCounts} ${rowStyles.countsReveal}`}>
            {!!step.addedLines && <span data-change="add">+{step.addedLines}</span>}
            {!!step.removedLines && <span data-change="remove">−{step.removedLines}</span>}
          </span>
          {elapsed && <span className={styles.stepElapsed}>{elapsed}</span>}
          <IconChevronRight size={13} className={`${styles.chevron} ${rowStyles.openArrow}`} aria-hidden="true" />
        </button>
      </div>
      <FileActivityDetails step={step} path={fullPath} id={detailsId} labels={labels} hidden={!expanded} />
    </>
  );
});
