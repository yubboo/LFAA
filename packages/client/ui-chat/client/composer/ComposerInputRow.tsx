// 输入卡片正文行：承载输入框与触发词/快捷键处理；行内按钮由底部工具条统一排版。
import type { ChangeEvent, ClipboardEvent, KeyboardEvent as ReactKeyboardEvent } from "react";
import type { ChatClientStore } from "../store/chat-store";
import { handleComposerKeydown } from "./composer-keyboard";
import { type ComposerStoreSlice, useChatComposer } from "./useChatComposer";
import styles from "../conversation/ChatWorkspace.composer.module.css";

/** 输入框及其快捷键/触发词处理；行内不放其它控件，保持输入区与工具条分层。 */
export function ComposerInputRow({
  composer,
  store,
  state,
  placeholder,
  rows,
  onPaste,
  searchOverride,
}: {
  composer: ReturnType<typeof useChatComposer>;
  store: ChatClientStore;
  state: ComposerStoreSlice;
  placeholder: string;
  rows: number;
  onPaste: (event: ClipboardEvent<HTMLTextAreaElement>) => void;
  searchOverride?: {
    value: string;
    placeholder: string;
    onChange: (next: string) => void;
    onKeyDown: (event: ReactKeyboardEvent<HTMLTextAreaElement>) => void;
  } | null;
}) {
  const {
    draft, setDraft, textareaRef, syncMentionFromText,
    mentionTrigger, mentionIndex, setMentionTrigger, setMentionIndex, visibleMentionEntries, handleSelectMentionEntry,
    agentDispatchTrigger, agentDispatchIndex, setAgentDispatchTrigger, setAgentDispatchIndex,
    visibleAgentDispatchOptions, handleSelectAgentDispatchOption,
    slashTrigger, slashIndex, setSlashTrigger, setSlashIndex, visibleSlashCommands, handleSelectSlashCommand,
    skillTrigger, skillIndex, setSkillTrigger, setSkillIndex, visibleSkillEntries, handleSelectSkillEntry,
    handleTabCompleteSlashCommand, handleSubmit, undoAttachmentInsert,
  } = composer;

  const field = (
    <textarea
      ref={textareaRef}
      className={styles.textarea}
      placeholder={searchOverride ? searchOverride.placeholder : placeholder}
      value={searchOverride ? searchOverride.value : draft}
      rows={searchOverride ? 1 : rows}
      onChange={(event: ChangeEvent<HTMLTextAreaElement>) => {
        const nextVal = event.target.value;
        if (searchOverride) {
          searchOverride.onChange(nextVal);
          return;
        }
        setDraft(nextVal);
        syncMentionFromText(nextVal, event.target.selectionStart);
      }}
      onClick={(event) => {
        if (!searchOverride) syncMentionFromText(draft, event.currentTarget.selectionStart);
      }}
      onPaste={onPaste}
      onKeyDown={(event: ReactKeyboardEvent<HTMLTextAreaElement>) => {
        if (searchOverride) {
          searchOverride.onKeyDown(event);
          return;
        }
        handleComposerKeydown(event, {
          mention: mentionTrigger ? {
            entries: visibleMentionEntries,
            index: mentionIndex,
            setIndex: setMentionIndex,
            close: () => setMentionTrigger(null),
            pick: handleSelectMentionEntry,
          } : null,
          agentDispatch: agentDispatchTrigger ? {
            entries: visibleAgentDispatchOptions,
            index: agentDispatchIndex,
            setIndex: setAgentDispatchIndex,
            close: () => setAgentDispatchTrigger(null),
            pick: handleSelectAgentDispatchOption,
          } : null,
          slash: slashTrigger ? {
            entries: visibleSlashCommands,
            index: slashIndex,
            setIndex: setSlashIndex,
            close: () => setSlashTrigger(null),
            complete: handleTabCompleteSlashCommand,
            pick: handleSelectSlashCommand,
          } : null,
          skill: skillTrigger ? {
            entries: visibleSkillEntries,
            index: skillIndex,
            setIndex: setSkillIndex,
            close: () => setSkillTrigger(null),
            pick: handleSelectSkillEntry,
          } : null,
          queuedCount: state.queuedMessages.length,
          flushQueue: () => void store.flushQueuedMessages(),
          sendShortcut: state.generalSettings.sendShortcut,
          submit: (invertFollowUp) => void handleSubmit(undefined, invertFollowUp),
          undoAttachment: undoAttachmentInsert,
        });
      }}
    />
  );

  return field;
}
