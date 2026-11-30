// 用共享加密存储保护 CLI 连接器配置（环境变量可能带凭据）。
import { readEncryptedJson, writeEncryptedJson } from "@lfaa/storage";
import type { CliConnectorConfig } from "../contract";
import { parseCliConnector } from "./cli-config";

function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Invalid connector configuration.");
  return value as Record<string, unknown>;
}

export class ConnectorStore {
  constructor(private readonly file: string) {}

  async load(): Promise<CliConnectorConfig[]> {
    const data = await readEncryptedJson(this.file, "Invalid connector configuration.");
    if (data === undefined) return [];
    const connectors = record(record(data).connectors);
    return Object.entries(connectors).map(([id, config]) => parseCliConnector(id, config));
  }

  async save(configs: readonly CliConnectorConfig[]): Promise<void> {
    const connectors = Object.fromEntries(configs.map((config) => [config.id, config]));
    await writeEncryptedJson(this.file, { connectors });
  }
}
