// 用共享加密存储保护 MCP 连接字段。
import { readEncryptedJson, writeEncryptedJson } from "@lfaa/storage";
import { parseServer, record, type ServerConfig } from "./server-config";

export class ConfigStore {
  constructor(private readonly file: string) {}

  async load(): Promise<ServerConfig[]> {
    const data = await readEncryptedJson(this.file, "Invalid MCP configuration.");
    if (data === undefined) return [];
    return Object.entries(record(data)).map(([id, config]) => parseServer(id, config));
  }

  async save(servers: ServerConfig[]): Promise<void> {
    await writeEncryptedJson(this.file, Object.fromEntries(servers.map((server) => [server.id, server])));
  }
}
