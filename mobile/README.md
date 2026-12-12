# 手机端（Android WebView 壳）

APK 不内置网页。首次启动联网下载完整版并校验，通过 WebView 打开；以后复用已下载的文件。简版只部署在网页端，App 的兼容入口会打开浏览器里的在线简版。

## 目录

```
mobile/
└─ app/src/main/
   ├─ java/.../MainActivity.kt
   ├─ res/                  # 主题、图标、网络安全配置
   └─ AndroidManifest.xml
```

## 构建（需要 Android Studio 或 Android SDK）

命令行使用 JDK 17 和 Gradle 8.13 或更新的 8.x 版本。`assembleRelease` 会联合裁剪未使用的代码和原生资源，保留中文和默认语言资源。原生依赖的位图优先保留 `xhdpi` 版本，由系统按屏幕密度缩放；仍然生成一个通用 APK，不影响下载后的网页。

1. 用 **Android Studio** 打开 `mobile/` 目录（它会自动补 Gradle Wrapper 与 SDK）；
2. 命令行构建：`cd mobile && gradle assembleDebug`（首次会下载 Gradle 与依赖）；
3. 产物：`app/build/outputs/apk/debug/app-debug.apk`。

> 本仓库不含 Gradle Wrapper 二进制，用 Android Studio 打开时会自动生成；
> 若只用命令行，先执行一次 `gradle wrapper`。

## 网页更新

改完 `docs/` 后，先更新 `docs/version.json` 的网页版本号，再用 `tools/web-manifest.mjs` 生成清单并发布网页。App 会在下次启动时自动更新，不需要同步到 APK 或重新出包。

## 壳里做的处理

**必需的一步**：页面通过 `WebViewAssetLoader` 从
`https://appassets.androidplatform.net/site/index.html` 加载，而不是 `file://`。
因为 `file://` 下 localStorage 与跨域请求会被限制，Supabase 的登录态根本存不住。

**屏蔽 WebView 自带组件**（你要求的部分）：

| 项目 | 处理 |
|---|---|
| 长按图片/链接弹出的系统菜单 | `setOnLongClickListener { true }` + 清空 context menu 监听 |
| 长按震动反馈 | `isHapticFeedbackEnabled = false` |
| 文字选择手柄 | 关闭长按 + CSS `-webkit-touch-callout: none` |
| 图片拖拽 | CSS `-webkit-user-drag: none` |
| 双指缩放与缩放按钮 | `setSupportZoom(false)`、`builtInZoomControls = false` |
| 滚到尽头的边缘光效 | `overScrollMode = OVER_SCROLL_NEVER` |
| 混合内容 | `MIXED_CONTENT_NEVER_ALLOW`，只允许 HTTPS |
| 本地文件访问 | 全部关闭（仅把下载后的站点目录映射到虚拟域名） |

**保留的功能**：返回键优先回退网页历史；富文本「插入图片」会唤起系统文件选择器；
站外链接跳系统浏览器；深色模式跟随系统（`Theme.Material3.DayNight.NoActionBar`）。

## 注意

- 邮件验证链接仍然指向网页端 `https://homework.fucku.top/auth.html`，
  在浏览器里点完后，回到 App 用邮箱密码登录即可；
- 手机端登录态与浏览器相互独立（不同存储空间）。


---

## 应用内更新（已实现）

版本号规则：`年份.大功能.小补丁`，打包号 = `年份×10000 + 大功能×100 + 小补丁`
（例：`26.0.0` → `260000`）。最前面一位每年变，第二位为大功能，第三位为小补丁。

实现文件：

| 文件 | 职责 |
|---|---|
| `UpdateChecker.kt` | 读版本信息（HTTPS 自定义域名 → Supabase 回退）、版本比较、原生 M3 弹窗 |
| `WebUpdater.kt` | 首次下载、增量更新、校验文件并切换完整站点 |
| `ApkUpdater.kt` | 本体更新：按镜像顺序下载 APK、交给系统安装器（FileProvider） |
| `MainActivity.kt` | 开屏检查流程、进度弹窗、把 WebView 指向内部存储的网页 |

### 检查顺序

1. 开屏先请求一次 `version.json`（**两个更新共用这一份版本信息**）；
2. 优先通过自定义域名直接访问 HTTPS，不走会跳到 HTTP 的 `github.io` 旧地址；拉不到则 **回退 Supabase**（`app_web_release` / `app_releases`）；
3. **两处都失败 → 开屏显示「网络连接失败」+ 重试按钮**，不进主界面；
4. 有本体更新 → 先处理本体更新；选择「稍后」以后才检查网页资源；
5. 本地没有可用网页 → 自动下载并显示进度；本地版本已是最新 → 直接进入主界面。

### 热更新（网页，增量）

- 首次启动联网下载网页，校验通过后保存到 `filesDir/site`。升级 App 时保留这份网页，WebView 一直通过 `/site/` 加载；
- 用 `manifest.json`（GitHub）或 `app_web_manifest`（Supabase）比对本地各文件哈希，**只下载变化的文件**，跳过网页端专属的 `simple/`；
- 每个文件按 `version.json` 的 `sources` 顺序尝试，默认首选 `cdn.gh-proxy.org`；
- 所有文件先在 `filesDir/site.tmp` 校验，之后才切换到正式目录。网页版本随正式清单生效；下载失败时不进入网页，保留原来的站点供重试；
- 清单里已删除的文件会被清掉（改名/下线的页面不会残留）。

### 本体更新（下载安装包）

- 比较 `apkVersionCode`（来自 `version.json` 或 `app_releases`）；
- APK 地址 = `apkUrlTemplate` 替换版本号，镜像前缀按 `apkMirrors` 尝试，默认首选 `cdn.gh-proxy.org`，最后直连（空串）；
- 下到应用专属目录 `Android/data/<包名>/files/apk/`，再用 `FileProvider` 以 `content://`
  交给系统安装器（需要 `REQUEST_INSTALL_PACKAGES` 权限）。

### 弹窗（原生 Android，M3 风格）

- **先处理本体更新**，用户选「稍后」后才检查网页资源；
- 说明文字取自 `apkNotes`，并显示"当前版本 → 最新版本"；
- 可选更新（`apkMandatory = false`）：按钮为「立即更新」+「稍后」；
- **强制更新（本地低于 `apkMandatorySince`）：按钮为「立即更新」+「退出」**
  （没有"稍后"，用户只能更新或退出 App）；
- 下载过程有进度弹窗（百分比 + 第几个文件）。

### 发布约定

- **只有框架程序（APK）更新时才发 Release**，文件名 `HomeworkShower_<版本>.apk`，tag 用版本号（如 `26.0.0`）；
- 网页更新**只**需要：改 `docs/` 和 `docs/version.json` 的 `webVersion/webVersionCode` → `node tools/web-manifest.mjs`（写 `docs/manifest.json` 并同步 Supabase）→ 发布网页；
- Supabase 侧每 10 分钟自动跟随 GitHub，忘记手动同步也不会落后。

### 强制更新的"累积性"（重要）

判定强制与否**不能只看最新一版**，要看**本地版本之后有没有出现过强制版本**：

- `version.json` 里的 `apkMandatorySince` = **历史最高强制版本号**（`0` 表示从未有过强制版本）；
- 判定规则：`本地 version_code < apkMandatorySince` → **强制更新**（弹窗左键为「退出」）；
- 反例说明：用户处于 `1` 版本 → 发布了必须更新的 `2` 版本 → 现在最新是 `3` 版本（本身是可选更新）；
  此时用户的 `1 < apkMandatorySince(=2 的版本号)` → **仍然强制**更新到最新（`3`），不能跳过 `2`；
- 用 Supabase 校验同一规则时：查 `app_releases?mandatory=eq.true&order=version_code.desc&limit=1`，
  取到的 `version_code` 即 `apkMandatorySince`。
