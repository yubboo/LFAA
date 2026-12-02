// 创建工作树弹窗内的「一键安装未安装 CLI 代理」快捷条：支持直接触发受管安装、监听 SSE 完成后自动启用并选中。
// 关联：packages/client/ui-workspace/client/worktree/WorktreeAgentPicker.tsx；运行环境：浏览器。
import { useEffect, useRef, useState } from "react";
import { IconDownload, IconLoader2 } from "@tabler/icons-react";
import styles from "./WorktreeQuickInstallStrip.module.css";

export interface InstallableCliOption {
  id: string;
  name: string;
  supportsChat: boolean;
}

interface WorktreeQuickInstallStripProps {
  isZh: boolean;
  items: InstallableCliOption[];
  onInstalled: (cliId: string) => void;
}

export function WorktreeQuickInstallStrip({
  isZh,
  items,
  onInstalled,
}: WorktreeQuickInstallStripProps) {
  const [installingId, setInstallingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const sourceRef = useRef<EventSource | null>(null);

  useEffect(() => () => {
    sourceRef.current?.close();
    sourceRef.current = null;
  }, []);

  if (items.length === 0) return null;

  const handleInstall = async (cli: InstallableCliOption) => {
    setError(null);
    setInstallingId(cli.id);
    sourceRef.current?.close();
    try {
      const res = await fetch(`/api/cli-agents/${encodeURIComponent(cli.id)}/install`, { method: "POST" });
      if (!res.ok) throw new Error(isZh ? `启动安装 ${cli.name} 失败` : `Failed to start installing ${cli.name}`);
      const payload = (await res.json()) as { task?: { id: string; status: string; error?: string | null } };
      const taskId = payload.task?.id;
      if (!taskId) throw new Error(isZh ? "未获取到安装任务编号" : "Missing install task id");

      const finishSuccess = async () => {
        await fetch(`/api/cli-agents/${encodeURIComponent(cli.id)}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ enabled: true }),
        }).catch(() => undefined);
        setInstallingId(null);
        onInstalled(cli.id);
      };

      if (payload.task?.status === "succeeded") {
        await finishSuccess();
        return;
      }

      const source = new EventSource(`/api/cli-agents/tasks/${encodeURIComponent(taskId)}/events`);
      sourceRef.current = source;
      source.onmessage = (event) => {
        try {
          const task = JSON.parse(event.data) as { status: string; error?: string | null };
          if (task.status === "running") return;
          source.close();
          sourceRef.current = null;
          if (task.status === "succeeded") {
            void finishSuccess();
          } else {
            setInstallingId(null);
            setError(task.error || (isZh ? `${cli.name} 安装未完成` : `${cli.name} install failed`));
          }
        } catch {
          // 忽略异常事件帧
        }
      };
      source.onerror = () => {
        source.close();
        sourceRef.current = null;
        setInstallingId(null);
        setError(isZh ? "安装进度连接中断，请在设置中心查看。" : "Install stream disconnected.");
      };
    } catch (err) {
      setInstallingId(null);
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  return (
    <div className={styles.strip}>
      <div className={styles.header}>
        <span>{isZh ? "一键安装更多代理" : "Quick install CLI agents"}</span>
      </div>
      <div className={styles.list}>
        {items.slice(0, 4).map((cli) => {
          const busy = installingId === cli.id;
          return (
            <button
              key={cli.id}
              type="button"
              className={styles.chip}
              disabled={installingId !== null}
              onClick={() => void handleInstall(cli)}
            >
              {busy
                ? <IconLoader2 size={12} className={styles.spin} aria-hidden="true" />
                : <IconDownload size={12} aria-hidden="true" />}
              <span>{busy ? (isZh ? `安装 ${cli.name}…` : `Installing ${cli.name}…`) : cli.name}</span>
            </button>
          );
        })}
      </div>
      {error && <p className={styles.error} role="alert">{error}</p>}
    </div>
  );
}
