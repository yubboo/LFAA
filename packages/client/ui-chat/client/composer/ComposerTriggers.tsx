// 输入框上方触发浮层：@ 提及、# 会话成员、/ 命令与 $ 技能。
import type { ComponentProps } from "react";
import { IconTerminal2, IconUsers } from "@tabler/icons-react";
import type { AgentDispatchOption } from "./composer-context";
import { MentionPopover, SlashCommandPopover } from "./MentionPopover";
import type { ChatLocaleMessages } from "../locales";
import styles from "./MentionPopover.module.css";

type MentionEntry = NonNullable<ComponentProps<typeof MentionPopover>["entries"]>[number];
type SlashEntry = NonNullable<ComponentProps<typeof SlashCommandPopover>["entries"]>[number];

type TriggerState = { query: string; startIndex: number } | null;

export function ComposerTriggers({
  locale,
  mentionTrigger,
  mentionEntries,
  mentionIndex,
  onSelectMention,
  agentDispatchTrigger,
  agentDispatchEntries,
  agentDispatchIndex,
  onSelectAgentDispatch,
  slashTrigger,
  slashCommands,
  slashIndex,
  onSelectSlash,
  skillTrigger,
  skillEntries,
  skillIndex,
  onSelectSkill,
}: {
  locale: ChatLocaleMessages;
  mentionTrigger: TriggerState;
  mentionEntries: MentionEntry[];
  mentionIndex: number;
  onSelectMention: (entry: MentionEntry) => void;
  agentDispatchTrigger: TriggerState;
  agentDispatchEntries: AgentDispatchOption[];
  agentDispatchIndex: number;
  onSelectAgentDispatch: (entry: AgentDispatchOption) => void;
  slashTrigger: TriggerState;
  slashCommands: SlashEntry[];
  slashIndex: number;
  onSelectSlash: (entry: SlashEntry) => void;
  skillTrigger: TriggerState;
  skillEntries: MentionEntry[];
  skillIndex: number;
  onSelectSkill: (entry: MentionEntry) => void;
}) {
  return (
    <>
      {mentionTrigger && (
        <MentionPopover
          locale={locale}
          entries={mentionEntries}
          highlightedIndex={mentionIndex}
          onSelect={onSelectMention}
        />
      )}
      {agentDispatchTrigger && (
        <div className={styles.popover} role="listbox" aria-label={locale.isZh ? "选择会话成员" : "Select conversation member"}>
          <div className={styles.groupTitle}>{locale.isZh ? "选择会话成员" : "Select conversation member"}</div>
          {agentDispatchEntries.length === 0 ? (
            <p className={styles.empty}>{locale.isZh ? "没有匹配的 Agent" : "No matching Agents"}</p>
          ) : agentDispatchEntries.map((entry, index) => (
            <button
              key={entry.id}
              type="button"
              role="option"
              aria-selected={index === agentDispatchIndex}
              className={`${styles.item} ${index === agentDispatchIndex ? styles.itemHighlighted : ""}`}
              onMouseDown={(event) => {
                event.preventDefault();
                onSelectAgentDispatch(entry);
              }}
            >
              <span className={styles.itemMain}>
                {entry.isCli ? <IconTerminal2 size={15} aria-hidden="true" /> : <IconUsers size={15} aria-hidden="true" />}
                <span className={styles.itemTitle}>{entry.name}</span>
              </span>
              {entry.isCli && <span className={styles.rightTag}>CLI</span>}
            </button>
          ))}
        </div>
      )}
      {slashTrigger && (
        <SlashCommandPopover
          isZh={locale.isZh}
          entries={slashCommands}
          highlightedIndex={slashIndex}
          onSelect={onSelectSlash}
        />
      )}
      {skillTrigger && (
        <MentionPopover
          locale={locale}
          entries={skillEntries}
          highlightedIndex={skillIndex}
          onSelect={onSelectSkill}
        />
      )}
    </>
  );
}
