// 中央工作区分屏容器：左半屏保持 Agent 对话，右半屏并排承载当前工作区的终端 / 代码审查 / 浏览器，支持拖拽调宽。
import { useRef, useState, type PointerEvent, type ReactNode } from "react";
import { IconBrandChrome, IconGitPullRequest, IconTerminal2, IconX } from "@tabler/icons-react";
import type { ChatClientStore } from "../store/chat-store";
import type { ChatSessionWorktree } from "../store/chat-types";
import { WorkspaceToolPane } from "./Workspace-Tool-Pane";
import styles from "./Workspace-Split-Layout.module.css";

export type SplitToolKind = "terminal" | "diff" | "browser";

const DEFAULT_SPLIT_RATIO = 52;
const MIN_SPLIT_RATIO = 30;
const MAX_SPLIT_RATIO = 75;

/** 未开分屏时零开销直出主内容；开启分屏后在宽屏下左右并排展示并支持拖拽中缝调宽。 */
export function WorkspaceSplitLayout({
  splitTool,
  workspaceKey,
  projectId,
  worktree,
  contextSessionId,
  store,
  isZh,
  onSelectTool,
  onClose,
  children,
}: {
  splitTool: SplitToolKind | null;
  workspaceKey: string;
  projectId: string | null;
  worktree?: ChatSessionWorktree | undefined;
  contextSessionId?: string | undefined;
  store: ChatClientStore;
  isZh: boolean;
  onSelectTool: (tool: SplitToolKind) => void;
  onClose: () => void;
  children: ReactNode;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [ratio, setRatio] = useState(DEFAULT_SPLIT_RATIO);
  const [dragging, setDragging] = useState(false);

  if (!splitTool) return <>{children}</>;

  const handlePointerDown = (event: PointerEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    setDragging(true);
  };

  const handlePointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (!dragging || !containerRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    if (rect.width <= 0) return;
    const next = ((event.clientX - rect.left) / rect.width) * 100;
    setRatio(Math.min(MAX_SPLIT_RATIO, Math.max(MIN_SPLIT_RATIO, Math.round(next * 10) / 10)));
  };

  const handlePointerUp = (event: PointerEvent<HTMLDivElement>) => {
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    setDragging(false);
  };

  const options: Array<{ kind: SplitToolKind; label: string; icon: typeof IconTerminal2 }> = [
    { kind: "terminal", label: isZh ? "终端" : "Terminal", icon: IconTerminal2 },
    { kind: "diff", label: isZh ? "代码审查" : "Diff", icon: IconGitPullRequest },
    { kind: "browser", label: isZh ? "浏览器" : "Browser", icon: IconBrandChrome },
  ];

  return (
    <div ref={containerRef} className={styles.split} data-workspace-split={splitTool} data-dragging={dragging || undefined}>
      <div className={styles.primary} style={{ flexBasis: `${ratio}%` }}>{children}</div>
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label={isZh ? "调整分屏宽度" : "Resize split pane"}
        className={styles.resizer}
        data-dragging={dragging || undefined}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onDoubleClick={() => setRatio(DEFAULT_SPLIT_RATIO)}
      />
      <div className={styles.secondary} style={{ flexBasis: `${100 - ratio}%` }}>
        <header className={styles.header}>
          <div className={styles.switcher} role="tablist" aria-label={isZh ? "分屏工具" : "Split tool"}>
            {options.map(({ kind, label, icon: Icon }) => (
              <button
                key={kind}
                type="button"
                role="tab"
                aria-selected={splitTool === kind}
                className={styles.switchBtn}
                data-active={splitTool === kind || undefined}
                onClick={() => onSelectTool(kind)}
              >
                <Icon size={13} aria-hidden="true" />
                <span>{label}</span>
              </button>
            ))}
          </div>
          <button
            type="button"
            className={styles.closeBtn}
            aria-label={isZh ? "关闭分屏" : "Close split"}
            title={isZh ? "关闭分屏" : "Close split"}
            onClick={onClose}
          >
            <IconX size={14} aria-hidden="true" />
          </button>
        </header>
        <WorkspaceToolPane
          id={`lfaa-split-pane-${splitTool}`}
          tab={{
            id: `tool:${workspaceKey}:${splitTool}`,
            kind: "tool",
            contentType: splitTool,
            workspaceKey,
            projectId,
            ...(worktree ? { worktree } : {}),
            hasDraft: false,
          }}
          store={store}
          contextSessionId={contextSessionId}
          isZh={isZh}
        />
      </div>
    </div>
  );
}
