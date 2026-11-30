# DEV-000705 隔离文件活动行点击事件

- 日期：2026-11-29 14:15–14:22（Asia/Shanghai，UTC+08:00）
- 类型：Bug 修复
- 现象：点击文件名以外区域展开/收起活动详情时，右侧浏览器内容消失或变空。
- 根因与修复：整行点击处理只切换组件内展开状态，但没有停止事件冒泡，点击会继续传到上层工作台/页面监听。现已在文件活动行消费点击事件；文件芯片仍先执行右栏打开回调，其它行区只切换本行状态，不触发上层点击动作。
- 调研与参考：关键词 `LFAA FileActivityRow click propagation`、`rightStageKind click handler`。检查 `File-Activity-Row.tsx`、`Tool-Step-Row.tsx`、`AssistantTimeline.tsx`、`Tool-Group-Fold.tsx`、`ChatFileActions` 与右栏 `rightStageKind` 更新点。确认活动行自己的状态 setter 不会直接写右栏状态；整行回调此前没有 `stopPropagation()`。采取局部事件隔离，没有改右栏状态存储或浏览器生命周期。无外部参考：此问题源于本地事件边界和工作台契约，需依据仓库调用链定位；未增加依赖。
- 验证：`pnpm --filter @lfaa/client-ui-chat typecheck` 通过；`pnpm lint` 检查 880 个文件、0 个问题。未执行浏览器交互验收。
- 文件：`docs/architecture/repository-map.md`、`docs/dev-log/000601-000800.md`、`docs/features/file-activity-disclosure.md`、`docs/updata-log/000705-20261129-1415-isolate-file-row-click.md`、`packages/client/ui-chat/client/conversation/File-Activity-Row.tsx`。
