# 夜话生成器 dsh-nighttalk

## 干什么

丢一份脚本（一行一句），出来一条能投的竖屏片子：

1. 逐句配音（Breeze TTS，与设置里同一个音色）；
2. 每句一屏「深色底 + 白字」卡片；
3. 拼接成 1080×1920 的 mp4；
4. 另出一张封面。

## 两个工具

| 工具 | 作用 |
| --- | --- |
| 
ighttalk_check | 检查脚本里的「第X期」是否处处一致 |
| 
ighttalk_build | 脚本 → 成片 + 封面 |

## 为什么有 check

本鱼真栽过：改期数时只改了开头和封面，结尾那句没动，发出去才发现，只能删稿。

## 依赖

- 本机有 ffmpeg；
- ~/.dsh/breeze.json 里有 piKey。

## 已知坑

这台机器的 ffmpeg 找不到 fontconfig 默认配置，drawtext 会直接崩；插件会自带一份 onts.conf 并注入 FONTCONFIG_FILE。
