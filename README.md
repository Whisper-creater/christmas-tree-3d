# Celestial Noel 3D

使用 Vite、JavaScript、Three.js 和 MediaPipe Tasks Vision 构建的 3D 圣诞树，支持鼠标交互和摄像头手势控制。

## 笔记本环境

- Windows 11，安装 Git 和带 npm 的 Node.js。建议使用 Node.js 24 LTS。当前锁定的 Vite 要求 Node.js 20.19.x 或更新的 20.x，或者 Node.js 22.12.0 及以上。桌面机使用 Node.js 26.13.1 和 npm 11.20.0。
- 使用支持 WebGL 2 和 WebAssembly 的 Chrome 或 Edge。手势控制需要摄像头，并需在浏览器中允许本站访问摄像头。
- 克隆私有仓库时，用有仓库访问权限的 GitHub 账号登录。首次安装依赖需要访问 npm registry。

## 本地启动

在 GitHub 仓库页面使用 **Code → HTTPS** 复制克隆地址，执行 `git clone <克隆地址>`，然后进入仓库目录运行：

```sh
npm ci
npm run dev
```

打开终端显示的本地地址，默认是 `http://localhost:5173/`。体验摄像头手势时用 `localhost` 打开页面。PowerShell 若限制 `npm.ps1` 执行，可改用 `npm.cmd ci` 和 `npm.cmd run dev`。

手势识别所需的模型和 WASM 已随仓库提供，运行时从本地 Vite 服务加载，无需访问模型或 WASM CDN。

## 构建与预览

```sh
npm run build
npm run preview
```
