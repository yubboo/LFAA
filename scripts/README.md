# 仓库脚本

此目录只放仓库级维护与启动辅助脚本。

- `lfaa.ps1`：Windows 菜单，供根目录 `lfaa.bat` 调用；选择 `0` 退出菜单时会保留当前终端窗口（双击独立启动时停留在工作区命令行，已有终端内启动则返回原提示符）。菜单顶部显示「分支 · 是否已同步 · 未提交改动数」，按【依赖与运行】【桌面端】【GitHub 同步】【退出】分组；菜单 `1` 直接执行 `pnpm install` 一键下载依赖，菜单 `2` 先做依赖预检（缺才补装，不重下已装依赖）再以 `pnpm lfaa web --open` 启动，Vite 监听成功后自动打开默认浏览器；菜单 `3` 先结束旧桌面端与占用 `5173` 的进程，再以固定端口 `5173` 重启桌面端；推送（`4`/`5`）前显示「当前 HEAD」并列出待推送提交，本地已与 `origin/main` 同步时直接提示，不做空推送。`lfaa.bat <选项>` 会返回所选动作的失败退出码，钩子拒绝提交时保留钩子输出，并提示门禁扫描全仓，错误文件可能不在暂存清单。远程地址固定为 GitHub 的规范名 `https://github.com/yubboo/LFAA.git`（仓库名大写），运行时会把 `origin` 同步改写成该地址，避免每次推送收到 `repository moved` 提示。
- `ensure-dependencies.mjs`：核对 pnpm workspace、lockfile 与已安装依赖（兼容仓库目录或盘符迁移，并忽略仓库与 pnpm 副本间 CRLF/LF 换行差异）；缺依赖时用 `pnpm install --prefer-offline` 只下载本地缓存里还没有的包，已下载的直接复用；根工程或工作区工程缺少依赖链接时，先清掉对应 `node_modules` 再让 pnpm 重建（pnpm 认为「已是最新」时不会补建被删的链接，`--force` 也不补）。首次运行没有 `node_modules` 时直接给出可读原因，读不到 pnpm 状态文件不再抛 ENOENT。换行兼容回归测试：`node --test scripts/ensure-dependencies.test.mjs`。
- `sync-tsconfig.mjs`：按 DSH 模型生成 `tsconfig.base.json`（含 `@lfaa/*` paths 门面）、`tsconfig.json`（兼容壳）、`tsconfig.host.json`（聚合工程）与 27 个包的 `tsconfig.json`。新增或删除包后重跑。
- `sync-manifests.mjs`：写入各包 `main` / `types` / `exports` / `files` / `publishConfig` / `repository`，并移除 `private`。出口形状固定为 `types → lib/types/index.d.ts`、`default → lib/index.js`、`"./src/*": "./src/*"`。
- `build.mjs`：完整构建。清空各包 `lib` → `tsc -b tsconfig.host.json` 产出 `lib/types` → `tsdown` 打包出 `lib/index.js` → 校验产物 → 构建 Web 产物。对应 `pnpm build`；分段可用 `pnpm build:lib` / `pnpm build:bundle` / `pnpm build:web`。
- `check-doc-links.mjs`：检查 `docs/` 下相对链接是否指向真实文件/目录，移动文档后同轮修复；对应 `pnpm check:docs`，已接入 `pnpm check`。
- `check-client-layout.mjs`：界面包内部分区检查。识别 `client/` 下的区域目录，发现区域之间循环依赖、区域反向 import 入口即报告；扁平包顶层业务文件超过 10 个时提示按职责分区。对应 `pnpm check:layout`，已接入 `pnpm check`。
- `check-workspace.mjs`：仓库边界检查（只扫 `packages/` 与 `apps/`；`vendor/` 为上游源码，不套用本仓规范）。校验包名 kebab-case 与 `exports` 存在、禁止 `@lfaa/*/src|client/*` 深层导入、Host 侧禁止 React/DOM/样式、Client 侧禁止 Node 内建模块、**Client 侧禁止用相对路径导入 `src/`（`client-host-relative`）**、依赖必须声明且无循环依赖、插件包必须有默认导出（`plugin-default-export`）、**插件声明的 `inject` 必须覆盖它访问的 `ctx.*` 服务（`plugin-inject`：漏一个就会在服务就绪前构建插件，Host 启动直接抛错）**、`apps/` 只能导入 client 子路径与 boot 包（`app-host-import`）、每个包必须有 README 双语三件套（`readme-pair`）、包必须落在已登记分组（`package-group`）、源码目录不得残留构建产物（`stray-emit`）、**文件规模硬上限（`file-size`：`tsx` 400 / `ts` 500 / `module.css` 400 行）**、**client 样式禁止写死颜色（`css-theme-literal`）**，并把缺少中文首行注释记为警告。检查扫描整个 `packages/` 与 `apps/`，不受暂存文件范围限制；任何错误都会以退出码 1 阻止提交。
- `check-allowlist.json`：上一条规则的棘轮豁免清单，按规则名登记「已存在且已知」的违规文件，只允许减少不允许增加；某条目不再违规时会以 `allowlist-stale` 警告提示删除，写了未登记的规则名会直接报错。拆分/修复后请同轮删除对应条目。
- `gen-repository-map.mjs`：按真实文件系统生成 `docs/architecture/repository-map.md`（快速索引 + 目录总览 + 每个文件的首行职责），快速索引里的路径不存在时生成失败。骨架变动后运行 `pnpm map:sync`；`--check` 供门禁校验文档与骨架一致，已并入 `pnpm check` 与提交前钩子。对应 `pnpm map:sync`。
- `check-logs.mjs`：日志体检。扫描 `docs/dev-log/` 卷内的 `# DEV-000001` 标题编号与 `docs/updata-log/` 文件名编号，同一类日志内不得重号（同一轮两类日志共用编号是允许的）。历史并行会话造成的重号登记在 `log-number-baseline.json`，只减不增：整理好一组就删一条，新增重号直接判错；基线条目不再是重号时给 `stale` 提示。另执行**调研门禁**：自 `DEV-000541` 起每条 dev-log 必须含「## 调研与参考」，段落内要有 `http(s)` 外链或明确写「无外部参考」及原因，否则判错（规则见 `AGENTS.md` §0 与开发规范 §1.1）。已并入 `pnpm check` 与提交前门禁。
- `check-workspace.mjs` 开关：`--root <dir>` 指向任意目录，便于用临时夹具验证规则本身；`--verbose` 展开「处于拆分提示区间」的逐文件明细（默认只汇总成一条警告）；`--no-allowlist` 忽略全部豁免、按「如果现在没有豁免」报告，用于盘点存量债务。
- `css-theme-literal` 判定细节：只扫 `client/**` 样式；阴影/滤镜/玻璃材质（`box-shadow`、`filter`、`--*shadow/sheen/glow*`）与 α ≤ 0.2 的半透明背景/边框属于表面质感，自动放行；`var(--x, #固定色)` 形式回退无论出现在哪一行都算违规。允许写具体色值的只有变量定义层、代码高亮调色板与主题预览样张，登记在 `check-allowlist.json`（当前 5 个文件），只减不增。
- `lint-workspace.mjs`：仓库级 Lint（AST 规则，复用仓库已有的 TypeScript 编译器 API，无需额外依赖或联网）。扫描各包 `src|client|contract` 与 `apps/*/src`，规则：未使用导入、显式 `any`、调试用 `console.log`（`warn`/`error` 允许）、`debugger`、宽松相等（`== null` 放行）、空 `catch`（带注释说明的放行）、`@ts-ignore`/`@ts-nocheck`、无说明的 `@ts-expect-error`。命中即退出码 1；支持 `--root <dir>` 跑临时夹具。对应 `pnpm lint`。
- `lint-allowlist.json`：Lint 的棘轮豁免清单（schema 同 `check-allowlist.json`）。当前为空，表示规则已零违规：以后出现命中应先修代码，而不是登记豁免。
- `check-workspace.test.mjs` / `lint-workspace.test.mjs`：两套规则的回归测试，用 `--root` 临时夹具验证「能拦住 / 豁免生效 / 过期提示 / 未知规则报错」，不往仓库写违规样本。
- `lfaa-launcher.test.mjs`：Windows 启动器集成回归；在临时 Git 仓库和本地模拟远端执行 `lfaa.bat 4`，验证门禁失败时退出码非零且不提交/推送，移除模拟钩子后再验证正常提交与推送。
- `sync-readmes.mjs`：按 DSH 结构为每个包生成 `README.md`（英文）与 `README.zh.md`（中文）；英文摘要登记在脚本的 `META` 中，中文摘要取自 `package.json` 的 `description`。新增包必须先在 `META` 登记。**生成时保留各包手写的 `Dev Note` / `开发说明` 段落**（旧版会覆盖成 `None.`/`无。`，属数据丢失缺陷，已修复）；导出表按 `package.json` 的 `exports` 生成，含 `./contract`。
- `verify-translation-pairing.mjs`：双语配对校验。按英文标题分段计算中英段落哈希并写入 `README.i18n.yaml`；`--write` 生成记录，不带参数则校验，漂移时报错。
- `probe-boot.mjs`：整机启动探针。把 `USERPROFILE`/`HOME` 指到临时目录后装配完整 Host 运行时（沙箱 + bundle + 全部核心服务 + 统一网关），断言接口令牌与 25 条核心路由都在，最后释放运行时并删临时目录；不启动浏览器、不监听端口。专门抓「插件 `inject` 漏声明 / 装配顺序错」这类只在真正装配时才暴露的启动期错误。对应 `pnpm probe:boot`。
- `probe-loader.mjs`：Loader 按包名装载探针。以 `packages/bundle/web/package.json` 为解析基准（该包声明了全部可安装插件包；`apps/web` 只有前端入口依赖，作基准会导致 `@lfaa/tools` 解析失败）。覆盖装载/卸载/重装/并存/二创全链路，需先 `pnpm build`。对应 `pnpm probe:loader`。
- `verify-web.mts`：生产构建产物的浏览器验收。用单进程启动 `@lfaa/web-server` 静态宿主（随机端口），再以本机 Edge/Chrome 无头打开页面，依次检查壳层、资料库（含「图像」分类的媒体网格）、代码审查、设置中心（常规/Git/代码审查）、浅色主题与 390px 窄屏；出现控制台错误或步骤失败即退出码 1，截图与报告写到系统临时目录 `lfaa-verify/`。Web 产物缺失时自动执行 `pnpm build:web`，也可加 `--build` 强制重建；未检测到浏览器时跳过并以 0 退出（CI 可安全调用）。对应 `pnpm verify:web`。
- `install-hooks.mjs`：把当前克隆的 `core.hooksPath` 指向 `.githooks`，启用提交前门禁（空白检查 + `node scripts/check-workspace.mjs` + `node scripts/check-logs.mjs`，约 1-2 秒）。只改本地配置，不影响全局；撤销用 `git config --local --unset core.hooksPath`。对应 `pnpm hooks:install`。
- `verify-canvas-motion.mts`：无限画布的拖拽与缩放手感校验。用路由拦截把 32 节点 / 16 连线的隔离夹具塞进本地 `http://127.0.0.1:5173/` 的画布页，检查拖拽中途不落盘、松手感落盘一次、拖拽与缩放期间连线流光隐藏、缩放后节点数不变、控制台无报错，并把截图写到 `shots/`；加 `--fixed` 才打开数值断言（默认只打印观察值，便于修复前后对比），`--light` 跑浅色主题。对应 `pnpm verify:canvas-motion`（需先起本地服务）。
- `test.mjs`：统一测试入口。枚举 `packages/**/tests/*.test.ts(x)` 与 `scripts/**/*.test.mjs` 后交给 Node 测试运行器（`node:test` + `tsx`）；`tsx` 读取 tsconfig 的 `paths` 门面，因此包测试直接跑源码而不是 `lib`。支持 `--filter <子串>` 与 `--reporter <名称>`。样式模块由下一条的共享加载器注入，用例文件不必各自注册 `registerHooks`。
- `test-css-loader.mjs`：测试期样式桩。Node 无法加载 `*.module.css`，这里用 `module.registerHooks` 把样式模块统一替换成类名代理，并由 `test.mjs` 以 `--import` 注入，全部用例共享；新增 client 组件测试时无需再在文件里塞 8 行 CSS 桩。

## 目录职责

- `packages/`：本仓自研插件包，遵循全部命名与注释规范。
- `vendor/`：内嵌的上游运行时源码，放宽编译选项、单独构建，见 `vendor/README.md`。
- `patches/`：第三方依赖补丁（pnpm patch），见 `patches/README.md`。
- `.githooks/`：仓库级提交钩子，由 `pnpm hooks:install` 启用（空白检查 + `check` + `lint`）。
- `.github/workflows/`：CI。在 `windows-latest` 上按 `install --frozen-lockfile → check → lint → readme:pair → typecheck → test → build → probe:loader` 顺序跑完整门禁（仓库有 Windows 专有实现与测试，暂不套用 Linux runner）。

## 构建与解析模型

```
tsc -b tsconfig.host.json   →  每包 lib/types/*.js + *.d.ts
tsdown                      →  每包 lib/index.js（公开入口）
exports                     →  types: lib/types/index.d.ts，default: lib/index.js
tsconfig paths 门面          →  开发/测试/编辑器解析到 src
```

- 源码直读：`tsx` 与编辑器经 `paths` 读 `src`，因此开发与测试零构建延迟。
- 运行时：裸 Node 与插件走 `lib`，因此新克隆仓库需先执行 `pnpm build`（或 `pnpm build:lib && pnpm build:bundle`）。
- `lib/` 已被 `.gitignore` 忽略。
- 浏览器侧 `./client` 仍指向源码，等待 `client-modules` 立项后改为产物。

菜单选项 `1` 直接执行 `pnpm install` 一键下载依赖（pnpm 只下载本地缓存里没有的包）；选项 `2` 先做依赖预检（首次运行或缺依赖时才补装）与产物构建，再执行 `pnpm lfaa web --open`，Vite 监听成功后自动打开默认浏览器；选项 `3` 会先结束已在运行的 LFAA 桌面端和占用 `5173` 的进程，再让桌面宿主固定监听 `127.0.0.1:5173`（Web 与桌面端共用该端口，同一时间只跑一个入口）；选项 `4` 一键初始化/关联 `https://github.com/yubboo/LFAA.git` 并推送当前工作区到 `main` 分支，选项 `5` 执行强制推送（`git push --force`），两者提交前均会提示上次 commit 信息、支持输入自定义 commit 信息并在提交与推送前自动拦截大文件（>5MB）、依赖构建产物及敏感凭据/明文密钥；选项 `6` 从 `origin/main` 拉取最新源码到本地（拉取前显示远程最新 commit 信息并支持 `[Y/n]` 回车默认确认），同时安全处理未提交改动与历史分叉。
