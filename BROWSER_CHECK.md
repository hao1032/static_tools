# 浏览器检查方式

本项目使用独立 Chromium 的 DevTools Protocol（CDP）检查页面。不要依赖 Playwright 启动浏览器，当前环境下 Playwright Chromium 可能无法创建 WebGL 上下文。

## 启动静态服务

在仓库根目录执行：

```bash
python3 -m http.server 8612 --bind 127.0.0.1
```

## 启动普通 Chromium

```bash
/Applications/Chromium.app/Contents/MacOS/Chromium \
  --headless \
  --disable-gpu \
  --no-first-run \
  --no-default-browser-check \
  --remote-debugging-port=9237 \
  --user-data-dir=/private/tmp/static-tools-browser \
  about:blank
```

## 检查 3D 页面

普通 Chromium 在部分机器上没有可用的 WebGL 上下文。需要检查 3D 页面时使用软件渲染：

```bash
/Applications/Chromium.app/Contents/MacOS/Chromium \
  --headless \
  --disable-gpu \
  --enable-unsafe-swiftshader \
  --use-angle=swiftshader \
  --no-sandbox \
  --no-first-run \
  --no-default-browser-check \
  --remote-debugging-port=9238 \
  --user-data-dir=/private/tmp/static-tools-browser-swift \
  about:blank
```

通过 `http://127.0.0.1:9238/json/version` 确认调试端口，然后使用 Node.js WebSocket 连接 CDP。检查时设置 `Network.setCacheDisabled`，并给页面 URL 加查询参数，避免读到旧缓存。

检查重点包括统一顶栏、首页卡片数量、页面宽度、控制台异常、资源 404、3D 渲染状态和首页分类/收藏/列表切换。

