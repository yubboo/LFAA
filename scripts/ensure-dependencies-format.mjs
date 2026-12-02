// 依赖预检脚本的终端彩色排版与摘要折叠工具：避免大仓缺链接时把几十个包的明细刷满屏幕。
// 关联：scripts/ensure-dependencies.mjs；运行环境：Node.js CLI。

const ANSI = {
  reset: "\x1b[0m",
  bold: "\x1b[1m",
  dim: "\x1b[2m",
  red: "\x1b[31m",
  green: "\x1b[32m",
  yellow: "\x1b[33m",
  cyan: "\x1b[36m",
};

/** 遵循 NO_COLOR / FORCE_COLOR 约定决定是否输出 ANSI 颜色。 */
export function supportsAnsiColor(env = process.env, isTTY = Boolean(process.stdout.isTTY)) {
  if ("NO_COLOR" in env && env.NO_COLOR !== "") return false;
  if (env.FORCE_COLOR && env.FORCE_COLOR !== "0") return true;
  return isTTY;
}

/** 创建带颜色开关的着色函数，非 TTY 或禁用颜色时原样返回纯文本。 */
export function createPalette(enabled = supportsAnsiColor()) {
  const wrap = (code) => (text) => (enabled ? `${code}${text}${ANSI.reset}` : String(text));
  return {
    bold: wrap(ANSI.bold),
    dim: wrap(ANSI.dim),
    red: wrap(ANSI.red),
    green: wrap(ANSI.green),
    yellow: wrap(ANSI.yellow),
    cyan: wrap(ANSI.cyan),
  };
}

/** 把缺失依赖链接列表格式化成紧凑的多行摘要；verbose 模式才展开全部包。 */
export function formatBrokenLinksReport(brokenLinks, options = {}) {
  const { verbose = false, maxPreview = 5, color = supportsAnsiColor() } = options;
  const p = createPalette(color);
  const totalLinks = brokenLinks.reduce((sum, item) => sum + item.names.length, 0);
  const lines = [
    `${p.yellow("!")} ${p.bold(`检测到 ${brokenLinks.length} 个工作区包缺少依赖链接`)} ${p.dim(`（共 ${totalLinks} 项）`)}`,
  ];

  const previewList = verbose ? brokenLinks : brokenLinks.slice(0, maxPreview);
  for (const item of previewList) {
    const sample = verbose
      ? item.names.join("、")
      : item.names.length <= 3
        ? item.names.join("、")
        : `${item.names.slice(0, 3).join("、")} 等 ${item.names.length} 项`;
    lines.push(`  ${p.dim("·")} ${p.cyan(item.path)} ${p.dim(`(${sample})`)}`);
  }

  const remaining = brokenLinks.length - previewList.length;
  if (remaining > 0) {
    lines.push(`  ${p.dim(`· … 另有 ${remaining} 个包（追加 --verbose 查看完整清单）`)}`);
  }
  return lines.join("\n");
}

/** 统一打印依赖预检的成功/提示/错误状态行。 */
export function formatStatusLine(tone, message, color = supportsAnsiColor()) {
  const p = createPalette(color);
  if (tone === "ok") return `${p.green("✓")} ${message}`;
  if (tone === "warn") return `${p.yellow("!")} ${message}`;
  if (tone === "error") return `${p.red("✗")} ${message}`;
  return `${p.cyan("▸")} ${message}`;
}
