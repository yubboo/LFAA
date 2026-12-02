// 统一工作空间截图夹具：所有 API 均由内存数据响应，阻断写请求，绝不访问真实项目。
import type { Page } from "playwright-core";
import { DEFAULT_GENERAL_SETTINGS } from "../packages/client/ui-chat/client/shared/general-settings";

/** 为截图提供项目、两条真实形态的工作树记录和绑定会话。 */
export async function installWorkspaceShotFixture(page: Page, baseUrl: string): Promise<string> {
  const projectId = "shot-workspace-project";
  const sessionId = "shot-workspace-session";
  const mainSessionId = "shot-main-session";
  const now = Date.now();
  const project = {
    id: projectId, name: "示例项目", rootPath: "E:/example/project", rootPaths: ["E:/example/project"],
    locationType: "local", trusted: true, pinned: false, sectionId: null, chatCount: 3, createdAt: now - 10000,
  };
  const worktree = {
    id: "shot-tree-feature", projectId, path: "E:/example/project-worktrees/feature", branch: "feature/ui",
    repositoryRoot: project.rootPath, baseCommit: "abcdef1234567890abcdef1234567890abcdef12", baseRef: "main",
    createdAt: now - 9000, exists: true, dirtyCount: 0, ahead: 1, behind: 0, sessionCount: 1,
  };
  const session = {
    id: sessionId, title: "完善工作区导航", projectId, sectionId: null, worktree,
    pinned: false, archived: false, messageCount: 2, createdAt: now - 8000, updatedAt: now,
  };
  const mainSession = { ...session, id: mainSessionId, title: "检查项目结构", worktree: undefined, updatedAt: now - 1000 };
  const reviewSession = { ...mainSession, id: "shot-main-review", title: "审核最近改动", updatedAt: now - 2000 };
  // 只读假数据覆盖全局默认与单独覆盖，避免访问或修改本机智能体配置。
  const cliAgent = {
    vendor: "", binary: "", descriptionZh: "", descriptionEn: "", supportsChat: true,
    supportsAccounts: false, accountEnvVar: null, loginCommand: "", terminalCommand: "", installHint: "",
    docsUrl: "https://example.com", installed: true, binaryPath: null, version: null,
    systemLoginDetected: false, enabled: true, extraArgs: "", selectedModel: null,
    selectedReasoningEffort: null, selectedServiceTier: null, activeAccountId: null, accounts: [],
  };
  const cliAgents = {
    defaultOpenMode: "chat",
    agents: [
      { ...cliAgent, id: "codex", name: "Codex", binary: "codex", terminalCommand: "codex", openMode: "chat", openModePreference: "inherit" },
      { ...cliAgent, id: "claude", name: "Claude Code", binary: "claude", terminalCommand: "claude", openMode: "terminal", openModePreference: "terminal" },
    ],
  };
  // 每条记录都有自己的消息，切换侧栏会话时可以验证详情归属。
  const details = [
    { session, question: "检查项目导航和工作树。", answer: "已整理项目结构，并在独立工作树中继续处理。" },
    { session: mainSession, question: "检查主工作区的项目结构。", answer: "主工作区的项目结构已检查。" },
    { session: reviewSession, question: "审核主工作区最近的改动。", answer: "最近的改动已审核。" },
  ].map(({ session: item, question, answer }) => ({ ...item, messages: [
    { id: `${item.id}-user`, role: "user", content: question, createdAt: now - 4000 },
    { id: `${item.id}-assistant`, role: "assistant", content: answer, status: "done", createdAt: now - 3000 },
  ] }));

  await page.addInitScript(({ selected, projectKey }) => {
    localStorage.setItem("lfaa:active-chat-session-id", selected);
    localStorage.setItem("lfaa:chat-workspace-tabs", JSON.stringify({ version: 1, tabs: [{ id: `session:${selected}`, kind: "session", sessionId: selected, hasDraft: false }], activeTabId: `session:${selected}` }));
    localStorage.setItem("lfaa:active-route", JSON.stringify({ view: "workspace", projectId: projectKey }));
    localStorage.setItem("lfaa:nav-group-expanded", JSON.stringify({ projects: true, recent: true }));
  }, { selected: mainSessionId, projectKey: projectId });

  await page.route("**/api/**", async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    if (request.method() !== "GET") return route.fulfill({ status: 403, json: { error: "截图夹具禁止写入" } });
    if (path === "/api/workspace/projects") return route.fulfill({ json: { projects: [project] } });
    if (path === "/api/worktrees") return route.fulfill({ json: { worktrees: [worktree, { ...worktree, id: "shot-tree-review", branch: "review/accessibility", path: "E:/example/project-worktrees/review", sessionCount: 0 }] } });
    if (path === "/api/worktrees/repository") return route.fulfill({ json: { repositoryRoot: project.rootPath, targetDirectory: "E:/example/project-worktrees", branch: "main", headCommit: worktree.baseCommit, branches: [{ name: "main", commit: worktree.baseCommit }], dirtyCount: 1 } });
    if (path === "/api/chat/sessions") return route.fulfill({ json: { sessions: [session, mainSession, reviewSession] } });
    const detail = details.find((item) => path === `/api/chat/sessions/${item.id}`);
    if (detail) return route.fulfill({ json: { session: detail } });
    if (path.endsWith("/inspect")) return route.fulfill({ json: { projectId, rootPath: worktree.path, path: worktree.path, exists: true, directoryCount: 1, fileCount: 1, entries: [{ name: "src", kind: "directory" }, { name: "README.md", kind: "file" }] } });
    if (path === "/api/llm/profiles") return route.fulfill({ json: { activeProfileId: "", profiles: [] } });
    if (path === "/api/cli-agents") return route.fulfill({ json: cliAgents });
    if (path === "/api/chat/general-settings") return route.fulfill({ json: { settings: DEFAULT_GENERAL_SETTINGS } });
    if (path === "/api/memory") return route.fulfill({ json: { memories: [] } });
    if (path === "/api/rules") return route.fulfill({ json: { documents: [] } });
    if (path === "/api/agent/active-sessions") return route.fulfill({ json: { sessionIds: [] } });
    if (path === "/api/agent/attention") return route.fulfill({ json: { items: [] } });
    if (path === "/api/agent/trust") return route.fulfill({ json: { counts: {} } });
    if (path === "/api/browser/downloads" || path === "/api/browser/downloads/pending") return route.fulfill({ json: { items: [] } });
    return route.fulfill({ json: {} });
  });
  return baseUrl;
}
