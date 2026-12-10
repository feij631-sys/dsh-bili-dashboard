# 仓库里有什么

> **当前重点：`dsh-bili-dashboard`（数据看板）和 `dsh-game-hand`（游戏之手）。**
> `nighttalk/`（夜话生成器）**已搁置**，见 `nighttalk/STATUS.md`。

| 目录 | 插件 | 状态 |
| --- | --- | --- |
| 根目录 | `dsh-bili-dashboard` | **在维护**：右侧「数据」把手、可拖/贴边/窄模式/桌面浮窗 |
| `dsh-game-hand/` | `dsh-game-hand` | **在维护**：截屏看画面 + 键鼠/滚轮/拖拽 + 窗口聚焦 + 反作弊闸 |
| `nighttalk/` | `dsh-nighttalk` | **已搁置**：脚本 → 成片（配音/卡片/封面）+ 期数自检 |

## 怎么装数据看板

把**仓库根目录**作为插件目录安装（DSH → 插件 → 添加插件）。

## 怎么装游戏之手

把 `dsh-game-hand/` 这个子目录作为插件目录安装；本地开发也可以直接：

```bash
dsh plugin --profile desktop add link:D:\path\to\dsh-game-hand
```

安全边界见 [`dsh-game-hand/docs/SAFETY.md`](./dsh-game-hand/docs/SAFETY.md)。

## 许可

MIT
