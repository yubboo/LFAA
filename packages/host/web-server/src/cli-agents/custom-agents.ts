// 自定义 CLI 代理校验与清洗：确保 ~/.lfaa/cli-agents.json 中的自定义记录合法且不与内置官方目录冲突。
// 关联：packages/host/web-server/src/cli-agents/store.ts；运行环境：Node Host。
import { CLI_AGENT_CATALOG, type CustomCliAgentRecord } from "./catalog";

/** 清洗并校验自定义代理 ID；未显式传入时根据名称生成 slug。 */
export function normalizeCustomAgentId(rawId: string | undefined, name: string): string {
  const source = (rawId?.trim() || name.trim())
    .toLowerCase()
    .replace(/[^a-z0-9-]+/gu, "-")
    .replace(/^-+|-+$/gu, "")
    .slice(0, 32);
  if (!source || !/^[a-z0-9][a-z0-9-]{0,31}$/u.test(source)) {
    throw new Error("自定义代理 ID 需由小写字母、数字或连字符组成（长度 1-32）。");
  }
  return source;
}

/** 清洗磁盘上的自定义代理记录，忽略缺字段或与内置冲突的脏条目。 */
export function sanitizeCustomAgents(raw: unknown): CustomCliAgentRecord[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>(CLI_AGENT_CATALOG.map((item) => item.id));
  const result: CustomCliAgentRecord[] = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== "object") continue;
    const rec = entry as Partial<CustomCliAgentRecord>;
    const id = typeof rec.id === "string" ? rec.id.trim().toLowerCase() : "";
    const name = typeof rec.name === "string" ? rec.name.trim() : "";
    const binary = typeof rec.binary === "string" ? rec.binary.trim() : "";
    if (!id || !name || !binary || seen.has(id) || !/^[a-z0-9][a-z0-9-]{0,31}$/u.test(id)) continue;
    seen.add(id);
    const protocol = rec.protocol === "pty-only" ? "pty-only" : "acp";
    const acpArgs = Array.isArray(rec.acpArgs)
      ? rec.acpArgs.map((s) => String(s).trim()).filter(Boolean)
      : undefined;
    result.push({
      id,
      name,
      ...(typeof rec.vendor === "string" && rec.vendor.trim() ? { vendor: rec.vendor.trim() } : {}),
      binary,
      protocol,
      ...(acpArgs && acpArgs.length > 0 ? { acpArgs } : {}),
      ...(typeof rec.terminalCommand === "string" && rec.terminalCommand.trim() ? { terminalCommand: rec.terminalCommand.trim() } : {}),
      ...(typeof rec.loginCommand === "string" && rec.loginCommand.trim() ? { loginCommand: rec.loginCommand.trim() } : {}),
      ...(typeof rec.description === "string" && rec.description.trim() ? { description: rec.description.trim() } : {}),
      createdAt: typeof rec.createdAt === "number" ? rec.createdAt : Date.now(),
    });
  }
  return result;
}
