# 浏览器检查方式

本项目使用独立 Chromium 的 DevTools Protocol（CDP）检查页面。不要依赖 Playwright 启动浏览器，当前环境下 Playwright Chromium 可能无法创建 WebGL 上下文。

## macOS 启动限制

必须从获准的沙箱外进程启动 `/Applications/Chromium.app`。在受限执行环境内启动，即使使用独立用户目录和不同调试端口，也可能在 Chromium 启动时被 macOS LaunchServices 中止。崩溃报告表现为 `SIGABRT`，调用栈包含 `_RegisterApplication` 和 `TransformProcessType`。这是系统应用注册阶段的问题，与站点页面及 SwiftShader 无关。

不要固定复用调试端口。端口被其他 Chromium 实例占用时，新实例可能复用旧实例的调试接口，检查结果会指向旧浏览器。启动后从 Chromium 输出中的 `DevTools listening on ...` 读取实际端口，或使用 `--remote-debugging-port=0` 并读取用户目录里的 `DevToolsActivePort`。

## 启动静态服务

在仓库根目录执行：

```bash
python3 -m http.server 8612 --bind 127.0.0.1
```

## 启动 Chromium 并检查 3D 页面

普通 Chromium 在部分机器上没有可用的 WebGL 上下文。需要检查 3D 页面时使用软件渲染：

```bash
PROFILE="$(mktemp -d /private/tmp/static-tools-cdp.XXXXXXXX)"
echo "$PROFILE"
/Applications/Chromium.app/Contents/MacOS/Chromium \
  --headless \
  --disable-gpu \
  --enable-unsafe-swiftshader \
  --use-angle=swiftshader \
  --no-first-run \
  --no-default-browser-check \
  --disable-breakpad \
  --remote-debugging-address=127.0.0.1 \
  --remote-debugging-port=0 \
  --user-data-dir="$PROFILE" \
  about:blank
```

让 Chromium 在独立终端前台运行，直至截图和检查全部完成。在 Codex 中使用 `tty: true` 并保留命令会话。后台启动后立即退出 shell，可能导致浏览器被回收，即使端口文件仍在也会出现 `ECONNREFUSED`。

在第二个终端用上一步打印的目录替换下方路径。确认版本接口的 WebSocket 路径与端口文件第二行一致，再通过 Node.js WebSocket 连接 CDP。受限环境中，访问回环端口的检查脚本也需要相应权限。

```bash
PROFILE=/private/tmp/static-tools-cdp.XXXXXXXX
PORT="$(head -n 1 "$PROFILE/DevToolsActivePort")"
curl --fail --max-time 5 "http://127.0.0.1:$PORT/json/version"
```

检查时设置 `Network.setCacheDisabled`，等待页面加载及图片解码完成。检查后在启动终端按 Ctrl+C 退出。

检查重点包括统一顶栏、首页卡片数量、页面宽度、控制台异常、资源 404、3D 渲染状态和首页分类/收藏/列表切换。

## 首页游戏截图

游戏卡片从 `shared/game-cards/<游戏目录名>.webp` 读取实机截图。更新时在临时浏览器配置中进入对局，选择有操作或交战的帧，去掉菜单和导航，按约 2.1∶1 横幅取景。WebGL 画布应在渲染完成的同一帧读取，或使用 CDP 截图。打开 `/#game` 检查网格和列表，确认每张图片都能解码且主要内容没有被裁掉。

