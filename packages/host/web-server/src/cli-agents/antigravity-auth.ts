// Antigravity（agy）四种登录方式配置、gcloud ADC 自动探测与运行时参数/环境变量构建。
// 关联：packages/host/web-server/src/cli-agents/store.ts、runner.ts；运行环境：Node Host。
import { readFile, stat } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";

export type AntigravityAuthMethod =
  | "oauth-personal"
  | "oauth-business"
  | "gemini-api-key"
  | "agent-platform";

export interface AntigravityAuthConfig {
  method: AntigravityAuthMethod;
  gcpProject?: string;
  gcpLocation?: string;
  /** 仅保存在服务端本地，不直接明文回传前端。 */
  apiKey?: string;
}

export interface AntigravityAuthSnapshot {
  method: AntigravityAuthMethod;
  gcpProject: string;
  gcpLocation: string;
  hasApiKey: boolean;
  adcDetected: boolean;
  detectedGcpProject: string | null;
}

const DEFAULT_GCP_LOCATION = "global";

export function normalizeAntigravityAuthMethod(raw: unknown): AntigravityAuthMethod {
  if (
    raw === "oauth-personal"
    || raw === "oauth-business"
    || raw === "gemini-api-key"
    || raw === "agent-platform"
  ) {
    return raw;
  }
  return "oauth-personal";
}

function gcloudConfigDirectory(env: NodeJS.ProcessEnv): string {
  if (env.CLOUDSDK_CONFIG?.trim()) return env.CLOUDSDK_CONFIG.trim();
  if (process.platform === "win32" && env.APPDATA?.trim()) {
    return join(env.APPDATA.trim(), "gcloud");
  }
  return join(env.HOME ?? env.USERPROFILE ?? homedir(), ".config", "gcloud");
}

function adcCredentialsFile(env: NodeJS.ProcessEnv): string {
  if (env.GOOGLE_APPLICATION_CREDENTIALS?.trim()) return env.GOOGLE_APPLICATION_CREDENTIALS.trim();
  return join(gcloudConfigDirectory(env), "application_default_credentials.json");
}

async function readAdcProject(filePath: string): Promise<string | null> {
  try {
    const raw = await readFile(filePath, "utf8");
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const quota = typeof parsed.quota_project_id === "string" ? parsed.quota_project_id.trim() : "";
    const project = typeof parsed.project_id === "string" ? parsed.project_id.trim() : "";
    return quota || project || null;
  } catch {
    return null;
  }
}

async function readGcloudActiveProject(configDir: string, env: NodeJS.ProcessEnv): Promise<string | null> {
  try {
    const active = env.CLOUDSDK_ACTIVE_CONFIG_NAME?.trim()
      || (await readFile(join(configDir, "active_config"), "utf8").catch(() => "")).trim()
      || "default";
    const ini = await readFile(join(configDir, "configurations", `config_${active}`), "utf8");
    let inCore = false;
    for (const line of ini.split(/\r?\n/u)) {
      const section = /^\s*\[(.+)\]\s*$/u.exec(line);
      if (section) {
        inCore = section[1] === "core";
        continue;
      }
      if (!inCore) continue;
      const match = /^\s*project\s*=\s*(\S+)\s*$/u.exec(line);
      if (match?.[1]) return match[1];
    }
  } catch {
    // 忽略未安装或未配置 gcloud 的情况
  }
  return null;
}

/** 探测宿主机 gcloud ADC 凭据与默认 GCP 项目（只读）。 */
export async function detectGcloudAdcInfo(env: NodeJS.ProcessEnv = process.env): Promise<{
  adcDetected: boolean;
  adcFile: string;
  detectedGcpProject: string | null;
}> {
  const configDir = gcloudConfigDirectory(env);
  const adcFile = adcCredentialsFile(env);
  const adcDetected = (await stat(adcFile).catch(() => null))?.isFile() === true;
  const detectedGcpProject =
    env.GOOGLE_CLOUD_PROJECT?.trim()
    || (adcDetected ? await readAdcProject(adcFile) : null)
    || env.CLOUDSDK_CORE_PROJECT?.trim()
    || (await readGcloudActiveProject(configDir, env))
    || null;
  return { adcDetected, adcFile, detectedGcpProject };
}

/** 将服务端存储的配置转换为可安全下发前端的脱敏快照。 */
export async function toAntigravityAuthSnapshot(
  config: AntigravityAuthConfig | undefined,
  env: NodeJS.ProcessEnv = process.env,
): Promise<AntigravityAuthSnapshot> {
  const adc = await detectGcloudAdcInfo(env);
  const method = normalizeAntigravityAuthMethod(config?.method);
  return {
    method,
    gcpProject: config?.gcpProject?.trim() ?? "",
    gcpLocation: config?.gcpLocation?.trim() || DEFAULT_GCP_LOCATION,
    hasApiKey: Boolean(config?.apiKey?.trim() || env.GEMINI_API_KEY?.trim()),
    adcDetected: adc.adcDetected,
    detectedGcpProject: adc.detectedGcpProject,
  };
}

/** 为单次 agy 执行构建对应环境变量覆盖（不传递非法 --settings 键，不改动用户全局 ~/.gemini 设置）。 */
export async function buildAntigravityExecutionOverrides(
  config: AntigravityAuthConfig | undefined,
  env: NodeJS.ProcessEnv = process.env,
): Promise<{ extraArgs: string[]; envOverlay: Record<string, string> }> {
  const method = normalizeAntigravityAuthMethod(config?.method);
  const envOverlay: Record<string, string> = {
    AGY_CLI_DISABLE_AUTO_UPDATE: "true",
  };

  if (method === "oauth-business") {
    const project = config?.gcpProject?.trim();
    const location = config?.gcpLocation?.trim() || DEFAULT_GCP_LOCATION;
    if (project) {
      envOverlay.GOOGLE_CLOUD_PROJECT = project;
      envOverlay.GOOGLE_CLOUD_LOCATION = location;
    }
  } else if (method === "gemini-api-key") {
    const key = config?.apiKey?.trim() || env.GEMINI_API_KEY?.trim() || "";
    if (!key) {
      throw new Error("当前 Antigravity 登录方式为 Gemini API 密钥，请先在设置中填写并保存密钥。");
    }
    envOverlay.GEMINI_API_KEY = key;
  } else if (method === "agent-platform") {
    const adc = await detectGcloudAdcInfo(env);
    const project = config?.gcpProject?.trim() || adc.detectedGcpProject;
    const location = config?.gcpLocation?.trim() || env.GOOGLE_CLOUD_LOCATION?.trim() || DEFAULT_GCP_LOCATION;
    if (!project) {
      throw new Error("Google Agent Platform 需要指定 Google Cloud 项目 ID，请先运行 gcloud config set project 或在设置中填写。");
    }
    envOverlay.AGY_ADC_AUTH = "true";
    envOverlay.GOOGLE_CLOUD_PROJECT = project;
    envOverlay.GOOGLE_CLOUD_LOCATION = location;
    if (adc.adcDetected && !env.GOOGLE_APPLICATION_CREDENTIALS) {
      envOverlay.GOOGLE_APPLICATION_CREDENTIALS = adc.adcFile;
    }
  }

  return {
    extraArgs: [],
    envOverlay,
  };
}
