# 挖掘小助手 - 抖音视频批量下载 Chrome 扩展

基于 Vue3 + Vite + TypeScript 开发的 Chrome 浏览器扩展，用于批量下载抖音视频。

## 功能特性

- 🎯 支持抖音和快手平台
- 🔍 搜索结果页和博主主页挖掘
- 📊 多种筛选条件（排序、时间、时长等）
- 📥 批量下载视频
- 📈 实时统计已捕获和已下载数量
- 🎨 美观的用户界面

## 开发环境

```bash
# 安装依赖
npm install

# 开发模式
npm run dev

# 构建生产版本
npm run build
```

## 安装使用

1. 运行 `npm run build` 构建扩展
2. 打开 Chrome 浏览器，进入 `chrome://extensions/`
3. 开启"开发者模式"
4. 点击"加载已解压的扩展程序"
5. 选择项目的 `dist` 文件夹

## 使用说明

1. 点击浏览器工具栏中的扩展图标
2. 选择平台（抖音/快手）
3. 选择挖掘类型（搜索结果页/博主主页）
4. 输入搜索关键词
5. 设置筛选条件和下载上限
6. 点击"确定"开始抓取

## 项目结构

```
├── src/
│   ├── components/
│   │   └── PopupApp.vue      # 主界面组件
│   ├── background.ts         # 后台脚本
│   ├── content.ts           # 内容脚本
│   ├── popup.ts             # 弹窗入口
│   └── types.ts             # 类型定义
├── manifest.json            # 扩展清单
├── popup.html              # 弹窗页面
└── vite.config.ts          # Vite配置
```

## 技术栈

- Vue 3 - 渐进式 JavaScript 框架
- TypeScript - 类型安全的 JavaScript
- Vite - 快速的构建工具
- Chrome Extensions API - 浏览器扩展 API

## 注意事项

- 请遵守相关平台的使用条款
- 仅供学习和研究使用
- 下载的内容请勿用于商业用途

## 开发说明

由于抖音的反爬机制，实际的视频 URL 获取需要根据最新的接口情况进行调整。当前版本提供了基础框架，开发者可以根据需要完善视频 URL 解析逻辑。
