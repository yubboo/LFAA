// 解析 Codex app-server 的消息片段、执行轨迹与审批请求，映射到 LFAA Host 契约。
// 关联：codex-session-runner.ts；运行环境：Node Host。
import { randomUUID } from "node:crypto";
import type { ApprovalAnswer, ExternalBackendRunInput } from "@lfaa/agent";
import type { AgentStepTrace } from "@lfaa/memory";

export type CodexJsonObject = Record<string, unknown>;

export interface ParsedCodexArgs {
  model?: string;
  appServerArgs: string[];
}

export interface CodexTurnCompletion {
  turnId: string;
  status: string;
  errorMessage?: string;
}

/** 将可显式覆盖的模型参数转成 turn 参数，其余 Codex 原生启动参数交给 app-server 校验。 */
export function parseCodexArgs(args: string[]): ParsedCodexArgs {
  const appServerArgs: string[] = [];
  let model: string | undefined;
  for (let index = 0; index < args.length; index += 1) {
    const token = args[index]!;
    if (token === "--model" || token === "-m") {
      const next = args[index + 1];
      if (!next || next.startsWith("-")) throw new Error(`Codex 参数 ${token} 缺少模型名。`);
      model = next;
      index += 1;
    } else if (token.startsWith("--model=")) {
      model = token.slice("--model=".length);
      if (!model) throw new Error("Codex 参数 --model 缺少模型名。");
    } else if (token.startsWith("-m=") && token.length > 3) {
      model = token.slice(3);
    } else {
      appServerArgs.push(token);
    }
  }
  return { ...(model ? { model } : {}), appServerArgs };
}

export function asObject(value: unknown): CodexJsonObject {
  return value && typeof value === "object" && !Array.isArray(value) ? value as CodexJsonObject : {};
}

export function asString(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

export function getNestedString(value: unknown, ...keys: string[]): string | undefined {
  let current = value;
  for (const key of keys) current = asObject(current)[key];
  return asString(current);
}

function textPreview(value: unknown, limit = 2400): string {
  if (typeof value === "string") return value.slice(0, limit);
  try {
    return JSON.stringify(value).slice(0, limit);
  } catch {
    return "Codex 请求操作系统权限";
  }
}

export function itemText(itemValue: unknown): string {
  const item = asObject(itemValue);
  if (typeof item.text === "string") return item.text;
  if (!Array.isArray(item.content)) return "";
  return item.content
    .map((part) => {
      const block = asObject(part);
      return typeof block.text === "string" ? block.text : "";
    })
    .join("");
}

function itemTitle(item: CodexJsonObject): string {
  const type = asString(item.type) ?? "tool";
  if (type === "commandExecution") return `Codex 命令：${textPreview(item.command ?? "运行命令", 180)}`;
  if (type === "fileChange") return "Codex 修改文件";
  if (type === "mcpToolCall") return `Codex 工具：${asString(item.toolName) ?? "MCP"}`;
  if (type === "webSearch") return "Codex 搜索网页";
  return `Codex ${type}`;
}

function itemPermission(type: string): NonNullable<AgentStepTrace["permissionLevel"]> {
  if (type === "commandExecution") return "exec";
  if (type === "fileChange") return "write";
  return "read";
}

export function createReasoningStep(
  itemId: string,
  status: AgentStepTrace["status"],
  startedAt?: number,
  detail?: string,
): AgentStepTrace {
  return {
    id: `think-${itemId}`,
    iteration: 1,
    phase: "think",
    status,
    title: status === "running" ? "正在思考" : "已分析",
    ...(detail ? { detail: detail.slice(-24_000) } : {}),
    startedAt: startedAt ?? Date.now(),
    timestamp: Date.now(),
  };
}

export function createStep(item: CodexJsonObject, status: AgentStepTrace["status"]): AgentStepTrace | null {
  const id = asString(item.id);
  const type = asString(item.type);
  if (!id || !type || type === "agentMessage" || type === "reasoning" || type === "userMessage") return null;
  const detail = asString(item.cwd) ?? asString(item.reason) ?? asString(item.output);
  const commandText = type === "commandExecution"
    ? (typeof item.command === "string"
        ? item.command.trim()
        : Array.isArray(item.command)
          ? item.command.filter((part): part is string => typeof part === "string").join(" ").trim()
          : textPreview(item.command, 240))
    : undefined;
  const commandOutput = type === "commandExecution"
    ? (asString(item.aggregatedOutput) ?? asString(item.output) ?? asString(item.stdout))
    : undefined;
  const commandTrace = type === "commandExecution" && commandText
    ? {
        command: commandText,
        ...(asString(item.cwd) ? { cwd: asString(item.cwd) } : {}),
        ...(typeof item.exitCode === "number" ? { exitCode: item.exitCode } : {}),
        ...(commandOutput ? { output: commandOutput.slice(-4_000) } : {}),
      }
    : undefined;
  return {
    id: `codex-${id}`,
    iteration: 1,
    phase: "act",
    status,
    title: itemTitle(item),
    toolName: `codex.${type}`,
    permissionLevel: itemPermission(type),
    ...(detail ? { detail: detail.slice(0, 2400) } : {}),
    ...(commandTrace ? { commandTrace } : {}),
    ...(item.command !== undefined ? { argsPreview: textPreview(item.command) } : {}),
    ...(item.exitCode !== undefined ? { resultSummary: `退出码 ${String(item.exitCode)}` } : {}),
    startedAt: typeof item.startedAtMs === "number" ? item.startedAtMs : Date.now(),
    timestamp: Date.now(),
  };
}

export function turnCompletion(params: CodexJsonObject): CodexTurnCompletion | null {
  const turn = asObject(params.turn);
  const turnId = asString(turn.id);
  if (!turnId) return null;
  const status = asString(turn.status) ?? "completed";
  const errorMessage = asString(asObject(turn.error).message);
  return { turnId, status, ...(errorMessage ? { errorMessage } : {}) };
}

function approvalPreview(method: string, params: CodexJsonObject): string {
  const reason = asString(params.reason);
  if (method === "item/commandExecution/requestApproval") {
    const command = textPreview(params.command, 1600);
    return [command, asString(params.cwd) ? `工作目录：${params.cwd}` : "", reason ?? ""]
      .filter(Boolean)
      .join("\n")
      .slice(0, 2400);
  }
  const paths = Object.keys(asObject(params.fileChanges)).slice(0, 12);
  const root = asString(params.grantRoot);
  return [reason ?? "Codex 请求修改文件", ...paths, root ? `授权目录：${root}` : ""]
    .filter(Boolean)
    .join("\n")
    .slice(0, 2400);
}

/** 所有执行/写入审批都必须由 LFAA 当前会话的审批桥明确返回。 */
export async function respondToApproval(
  method: string,
  params: CodexJsonObject,
  input: ExternalBackendRunInput,
): Promise<unknown> {
  const isCommand = method === "item/commandExecution/requestApproval";
  const isFileChange = method === "item/fileChange/requestApproval" || method === "applyPatchApproval";
  if (!isCommand && !isFileChange) throw new Error(`LFAA 尚未支持 Codex 请求类型：${method}`);
  const rawApprovalId = asString(params.approvalId) ?? asString(params.itemId) ?? asString(params.callId) ?? randomUUID();
  let answer: ApprovalAnswer = false;
  try {
    answer = await input.requestApproval({
      approvalId: `codex-${rawApprovalId}`,
      toolName: isCommand ? "Codex CLI 命令" : "Codex CLI 文件修改",
      permissionLevel: isCommand ? "exec" : "write",
      argsPreview: approvalPreview(method, params),
      permissionMode: input.permissionMode,
    }, input.signal);
  } catch {
    answer = false;
  }
  const decision = answer === true ? "accept" : answer === "mode_changed" || input.signal.aborted ? "cancel" : "decline";
  if (method === "applyPatchApproval") return { decision: decision === "accept" ? "approved" : "abort" };
  return { decision };
}
