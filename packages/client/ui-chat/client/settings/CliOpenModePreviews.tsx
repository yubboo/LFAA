// 智能体打开方式迷你预览画布：分别渲染「聊天」与「终端」两种模式的主题自适应界面示意图。
// 关联：packages/client/ui-chat/client/settings/CliOpenModePicker.tsx；运行环境：浏览器。
import { IconSend } from "@tabler/icons-react";
import styles from "./CliOpenModePreviews.module.css";

/** 迷你聊天界面示意图：纯语义色块呈现富文本对话、流程图与输入框形态。 */
export function ChatModePreview({ isZh }: { isZh: boolean }) {
  const steps = isZh ? ["请求", "校验", "签发", "响应"] : ["Req", "Verify", "Token", "Reply"];

  return (
    <div className={styles.previewWindow} aria-hidden="true">
      <div className={styles.previewTabBar}>
        <span className={styles.previewTabActive}>
          <span className={styles.previewDotAccent} />
          <span>{isZh ? "解释认证流程" : "Explain auth flow"}</span>
          <span className={styles.previewTabClose}>×</span>
        </span>
        <span className={styles.previewTabPlus}>+</span>
      </div>

      <div className={styles.chatBody}>
        <div className={styles.chatUserRow}>
          <span className={styles.chatUserBubble}>
            {isZh ? "解释一下登录是怎么工作的" : "Explain how login works"}
          </span>
        </div>

        <div className={styles.chatMeta}>
          <span className={styles.previewDotMuted} />
          <span>{isZh ? "读取了 auth.ts" : "Read auth.ts"}</span>
        </div>

        <p className={styles.chatText}>
          {isZh
            ? "登录从 auth.ts 开始，校验凭据并签发令牌，流程如下："
            : "Login starts in auth.ts, verifies credentials, and issues a token:"}
        </p>

        <div className={styles.flowRow}>
          {steps.map((label, index) => (
            <span key={label} className={styles.flowItem}>
              {index > 0 && <span className={styles.flowArrow} />}
              <span className={styles.flowNode}>{label}</span>
            </span>
          ))}
        </div>
      </div>

      <div className={styles.chatComposer}>
        <span className={styles.chatComposerHint}>
          {isZh ? "输入消息，@ 引用文件，/ 调用命令" : "Message, @ files, / commands"}
        </span>
        <span className={styles.chatSendBtn}>
          <IconSend size={9} />
        </span>
      </div>
    </div>
  );
}

/** 迷你终端界面示意图：呈现原生终端标签页与交互式 CLI 输出形态。 */
export function TerminalModePreview({ isZh }: { isZh: boolean }) {
  return (
    <div className={`${styles.previewWindow} ${styles.previewTerminal}`} aria-hidden="true">
      <div className={styles.previewTabBar}>
        <span className={styles.previewTabActive}>
          <span className={styles.previewDotWarm} />
          <span>Claude</span>
          <span className={styles.previewTabClose}>×</span>
        </span>
        <span className={styles.previewTabPlus}>+</span>
      </div>

      <div className={styles.termBody}>
        <div className={styles.termBanner}>
          <span className={styles.termGlyph}>▓▒</span>
          <div className={styles.termBannerMeta}>
            <span className={styles.termTitle}>Claude Code</span>
            <span className={styles.termSub}>~/projects/workspace</span>
          </div>
        </div>

        <div className={styles.termLine}>
          <span className={styles.termPrompt}>&gt;</span>
          <span>{isZh ? "解释一下登录是怎么工作的" : "Explain how login works"}</span>
        </div>

        <div className={styles.termTool}>
          <span className={styles.previewDotWarm} />
          <span>Read(src/auth.ts)</span>
        </div>

        <div className={styles.termOutput}>
          {isZh
            ? "登录从 src/auth.ts 开始，校验凭据后签发会话令牌并返回给客户端。"
            : "Starts in src/auth.ts, validates credentials, and returns a session token."}
        </div>

        <div className={styles.termCursorRow}>
          <span className={styles.termPrompt}>&gt;</span>
          <span className={styles.termCursor} />
        </div>
      </div>
    </div>
  );
}
