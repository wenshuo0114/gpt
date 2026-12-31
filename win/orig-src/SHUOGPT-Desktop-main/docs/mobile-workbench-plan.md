# 手机端工作台计划

## 目标

在现有 React 响应式壳上把 **手机（≤640px）** 做到「能完整演示与操作」，桌面客户端另线。

## 已有基础

- `AppShell`：移动抽屉导航 + `bg-black/55` 遮罩  
- `PageFrame`：`safe-area-inset-bottom`、较紧 padding  
- 侧栏折叠 tip portal（桌面）

## 分期

### M1 — 可用（本轮起）

- [x] 统一 `PageFrame` 触控友好 padding  
- [x] 桌面点导航不自动收起；**移动仍关抽屉**  
- [ ] 顶栏按钮 ≥44px 触控热区（Support / API / 主题）  
- [ ] 安全中心 8 卡：手机 2 列可读（已有 `grid-cols-2`）  
- [ ] 登录卡、确认弹窗：全宽、底部安全区、主按钮 sticky  

### M2 — 顺手

- [ ] 可选底部 Tab：工作台 / 翻译 / 安全 / 我的（登录后）  
- [ ] 长列表虚拟滚动（联系人 / 历史）  
- [ ] 字号默认偏大（见设置 `lg`）在手机上再 + 可选  

### M3 — 接近 App

- [ ] PWA manifest  shortcuts + 安装引导  
- [ ] 手势：侧滑关抽屉  
- [ ] 与桌面客户端 deep link 分工文案  

## 不做（本线）

- 不单独做 React Native 双端；先 Web 自适应 + 以后 Tauri/Electron 套壳。
