// 中央聊天标签的锚点启动面板：点击加号后搜索与创建入口由独立内容组件承载。
import { useState } from "react";
import { IconPlus } from "@tabler/icons-react";
import { AnchoredPopover } from "@lfaa/ui-primitives/client";
import type { ChatClientStore } from "../store/chat-store";
import { timelineMessages } from "../locales";
import { ChatNewTabMenuContent } from "./ChatNewTabMenuContent";
import styles from "./ChatNewTabMenu.module.css";

/** 按 Orca 启动器的结构提供搜索、Agent 与工作台新建入口。 */
export function ChatNewTabMenu({
  store,
  isZh,
  newChatLabel,
  collisionBoundary,
  onOpenWorkbenchPanel,
  onOpenAgentSettings,
}: {
  store: ChatClientStore;
  isZh: boolean;
  newChatLabel: string;
  collisionBoundary?: Element | Element[] | { x: number; y: number; width: number; height: number };
  onOpenWorkbenchPanel: (kind: "terminal" | "browser" | "review") => void;
  onOpenAgentSettings: () => void;
}) {
  const [open, setOpen] = useState(false);
  const labels = timelineMessages[isZh ? "zh" : "en"];

  return (
    <AnchoredPopover
      trigger={<button type="button" className={styles.trigger} aria-label={labels.newChatTab} title={labels.newChatTab}><IconPlus size={16} aria-hidden="true" /></button>}
      open={open}
      onOpenChange={setOpen}
      side="bottom"
      align="center"
      sideOffset={8}
      {...(collisionBoundary ? { collisionBoundary } : {})}
      {...(styles.panel ? { popupClassName: styles.panel } : {})}
      label={labels.newTabMenu}
    >
      {open && (
        <ChatNewTabMenuContent
          store={store}
          isZh={isZh}
          newChatLabel={newChatLabel}
          close={() => setOpen(false)}
          onOpenWorkbenchPanel={onOpenWorkbenchPanel}
          onOpenAgentSettings={onOpenAgentSettings}
        />
      )}
    </AnchoredPopover>
  );
}
