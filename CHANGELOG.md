# Changelog

## v0.2.0 — 2026-12-05

- 新增右侧数据面板：`shell.overlay` 注册一块浮层，点「数据」展开；
- 新增同源只读接口 `GET /dsh-bili-dashboard/api/summary`；
- 宿主侧 `lib/api.js`：总览 + 最近稿件，凭据复用本机登录态；
- 面板四张卡（总播放 / 粉丝 / 点赞 / 投币，带昨日增量）+ 最近六条 + 刷新 / 收起；
- 主题色全部走 `--dsw-alias-*` 变量，跟随深浅色。

## v0.1.0 — 2026-12-04

- 首个可用版本：三个只读工具
  - `bili_dash_overview`：账号总览 + 昨日增量；
  - `bili_dash_videos`：最近 n 条稿件与互动率；
  - `bili_dash_compare`：两条稿件并排对比，标出差距最大项；
- 凭据只读本机 `~/.bili-ai/credentials.json`，插件不保存任何密钥。
