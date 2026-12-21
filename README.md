# 取色器（color-pick）

uiauto.dev 插件：截取设备画面，点击或拖动即可取像素颜色，显示并复制 HEX / RGB，支持像素放大镜与取色历史。

![取色器插件截图](docs/screenshot.png)

## 功能

- 打开插件自动截取当前设备画面，可随时「刷新截图」
- 在截图上点击或按住拖动取色，实时显示取色点标记
- 悬停显示 11×11 像素放大镜与当前像素颜色，靠近画面边缘自动翻转
- 显示 HEX、RGB 与像素坐标，支持一键复制
- 按设备保存取色历史（去重，最多 24 条），点击历史项即可复制 HEX，支持一键清空
- 默认以独立标签页（tab）显示，适配浅色 / 深色主题

## 开发

```bash
npm install
npm run dev          # 监听 app.tsx 与 styles.css，实时编译
npm run build        # 编译 app.js 与 app.css
npm run package      # 构建并打包为 dist/<id>-<version>.zip
npm run fetch-types  # 从运行中的 uiauto.dev 拉取类型定义
```

本地调试（在 `plugins` 目录下执行，`-plugin-dir` 指向插件根目录）：

```bash
npx --prefix color-pick uiautodev run -plugin-dir ./color-pick
```

启动后打开 `http://localhost:33299/device/d-demo`，在「取色器」标签页中查看插件。

## 发布

推送 `v*` 形式的 tag 会自动触发 GitHub Actions，构建插件包，发布到 GitHub Release，并上传到 UIAuto.dev 插件市场：

```bash
git tag v1.0.0
git push origin v1.0.0
```

tag 需与 `plugin.json` 中的 `version` 一致（`v` + version）。

上传到 UIAuto.dev 需要在仓库 Actions Secret 中配置 `UIAUTODEV_TOKEN`，且令牌所属的 GitHub 账号必须在服务端 `ADMIN_GITHUB_USERS` 管理员列表中。
