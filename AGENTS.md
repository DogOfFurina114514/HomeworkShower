# HomeworkShower 维护说明

用中文沟通，只修改用户指定的功能和对应的发布版本。不要擅自更换签名、改变强制更新规则、执行数据库迁移或发布其他版本。

**推送必须走代理。** 当前本机使用 `http://127.0.0.1:26561`。可用 `git -c http.proxy=http://127.0.0.1:26561 push origin HEAD:main` 显式指定；GitHub Release 上传工具也要单独配置代理，不要假定它会读取 Git 的设置。代理不可用时先告知用户，不要改用直连。

## 项目架构

- `docs/` 是 GitHub Pages 站点和 App 网页资源的唯一发布源，线上地址为 `https://homework.fucku.top/`。完整版使用 M3E，`docs/simple/` 是浏览器简版。共用的 `assets/bootstrap.js` 保持 ES5 语法，负责启动、资源加载和完整版站内切页；开屏样式在 `assets/splash.css`。
- `docs/sw.js` 仅缓存静态资源。`docs/version.json` 分别声明网页版本、资源标签和 APK 版本；`docs/manifest.json` 是生成的文件清单（路径、字节数、SHA-256），不要手改。
- `mobile/` 是 Kotlin Android WebView 壳。`MainActivity.kt` 控制开屏和更新顺序；`UpdateChecker.kt` 优先读网站版本，失败时回退 Supabase；`ApkUpdater.kt` 负责 APK 下载安装，`WebUpdater.kt` 负责首次下载和网页增量校验、切换。APK **不内置网页**，Gradle 排除了旧的 `mobile/app/src/main/assets/site/`，不要向那里同步资源。WebView 从 `https://appassets.androidplatform.net/site/` 读取内部存储的已校验站点。
- `supabase/` 是数据库脚本。发布镜像为 `app_web_release`（网页版本）、`app_web_manifest`（文件清单）、`app_releases`（APK 发布记录）。日常发版不需要重跑建表脚本。

## 当前任务：2027-01-01 开屏与发布

- Android **27.0.0（270000）**：先显示原生「作业」，居中停留 500 ms，移动至左上角后才检查更新。重试不重播；先处理 APK 更新，再处理网页热更新。
- 网页 **53**、资源 **v129**、静态缓存 **hs-static-v2**：浏览器首次开屏和加载并行，500 ms 后标题移到左上角并显示居中加载控件，不等网络完成才移动。检测到 App 虚拟域名时从第一帧直接显示左上角标题和中央加载控件。就绪后整层右移退出，失败显示重试。
- 本版经用户确认启用新签名，不能覆盖安装 26.x。后续必须复用 27.0.0 的签名。发布证书 SHA-256：`3486fe3d6d550b53e3c7d46bd227c03d5e669835f711113dfd32b234e49287cd`。

## 版本与发布

1. **热更新只更新网页**。递增 `docs/version.json` 的 `webVersion`（字符串）和 `webVersionCode`（整数），更新日期和说明。用 `node tools/bump-asset-version.mjs vNN` 设置新的资源标签和所有 HTML 引用。若要求升级缓存版本，保持 `docs/sw.js` 与 `docs/assets/bootstrap.js` 的缓存名一致，并检查旧缓存迁移。
2. **仅改原生壳时才发新 APK**。`mobile/app/build.gradle.kts` 的 `versionName` / `versionCode` 与 `docs/version.json` 的 `apkVersion` / `apkVersionCode` 对齐。用 JDK 17、Gradle 8.13、Android SDK 平台 34、Build Tools 35.0.0，执行 `(cd mobile && gradle :app:assembleRelease)`。签名依赖本机 `mobile/key.properties` 和 `mobile/keystore/homeworkshower.jks`，须一起安全备份，不得提交或打印。缺少配置时构建可能成功但产物未签名，不能发布。
3. 最后执行 `node tools/web-manifest.mjs --dry`（只写本地清单），检查清单和版本，运行 `node --check docs/assets/bootstrap.js`、`node --check docs/sw.js`。验证浏览器快慢网、App 虚拟域名、失败重试、旧缓存升级和离线刷新。
4. 经授权发布时，将对应提交推到 `main`。APK 用 `apksigner verify --verbose --print-certs` 验签并核对证书、包名和版本。在 GitHub Release 草稿中上传 `HomeworkShower_<版本>.apk`，标签为版本号（无 `v`），核对大小和 SHA-256 再公开。GitHub 使用独立的 GitHub 授权，不能用 Supabase Token。确认线上 `version.json`、`manifest.json` 和资源已更新后再同步 Supabase，避免客户端拉到不存在的文件。

## Supabase Token 用法

仓库根目录的 `Supabase.token` 是本机的 **Supabase 管理 API 访问令牌**，不是网页公开的 publishable key，也不是 GitHub 凭据。文件只放令牌本身，已被 Git 忽略。不要打印文件、输出环境变量、把令牌写进命令行参数、日志、提交、网页或 APK。不要开启 shell 跟踪。缺少文件时让用户在本机配置，不要索要明文。

仅在用户要求同步线上版本时，从仓库根目录运行以下命令（Node.js 18+，Bash / Zsh）。使用当前项目 URL 提取 `PROJECT_REF`，Token 只在本次 Node 进程内读取，脚本会重新生成清单并同步三张发布表：

```sh
node --input-type=module <<'NODE'
import { readFileSync } from 'node:fs';
const v = JSON.parse(readFileSync('docs/version.json', 'utf8'));
const host = new URL(v.fallback.supabaseUrl).hostname;
if (host !== 'kmzcebxhewlihgqzfaqw.supabase.co') throw new Error('请先确认 Supabase 项目');
process.env.PROJECT_REF = host.split('.')[0];
process.env.SUPABASE_ACCESS_TOKEN = readFileSync('Supabase.token', 'utf8').trim();
if (!process.env.SUPABASE_ACCESS_TOKEN) throw new Error('未配置 Supabase.token');
await import('./tools/web-manifest.mjs');
NODE
```

核验：不要只看进程退出码。确认脚本报告同步成功，再用项目公开只读接口核对 `app_web_release` 的 `id=1`、`app_web_manifest` 每条路径的哈希和字节数、`app_releases` 对应版本的下载地址。脚本只新增缺失的 APK 记录，不会覆盖同版本已有说明。仅生成本地清单时始终使用 `--dry`。
