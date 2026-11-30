// 浏览器面板导航地址与错误页预处理：供 RightBrowserPane 统一展示目标地址及网络错误。

/** 过滤浏览器内部错误页地址，避免覆盖用户输入的真实目标网址。 */
export function isDisplayableBrowserUrl(url: string | undefined): url is string {
  return Boolean(url && url !== "about:blank" && !/^(?:chrome|edge)-error:/iu.test(url));
}

/** 清洗导航异常中的 ANSI 控制符与 Playwright Call log，避免终端转义码直出界面。 */
export function formatBrowserUiError(err: unknown): string {
  const raw = (err instanceof Error ? err.message : String(err))
    .replace(/\u001b\[[0-9;]*m/gu, "")
    .split(/\bCall log:/u)[0]!
    .trim();
  return raw.replace(/^page\.goto:\s*/u, "") || "页面加载失败";
}

/** 网络导航失败时识别 Chromium 是否可能已生成自己的错误文档。 */
export function isBrowserNetworkFailure(err: unknown): boolean {
  const message = err instanceof Error ? err.message : String(err);
  return /连接被拒绝|无法解析地址|超时|ERR_(?:CONNECTION|NAME_NOT_RESOLVED)/iu.test(message);
}

/** 判断当前 URL 是否为 Chromium 内部错误文档。 */
export function isBrowserErrorDocument(url: string | undefined): boolean {
  return Boolean(url && /^(?:chrome|edge)-error:/iu.test(url));
}

/** 与 Host 校验一致：未填写协议时默认按 HTTPS 导航。 */
export function normalizeBrowserTargetUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  return /^https?:\/\//iu.test(trimmed) ? trimmed : `https://${trimmed}`;
}
