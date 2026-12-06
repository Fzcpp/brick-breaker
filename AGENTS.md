# AGENTS.md

## 硬约束

- 本目录是独立游戏仓库，可单独构建运行。
- 视觉风格为深色低多边形霓虹，使用原生 Canvas 2D，不引入前端框架。
- 运行时 UI 与文案保持中文。
- 构建产物输出到 `site/`，不要提交 `node_modules/`、`dist/`、`site/`。

## 运行与构建

- 安装：`npm install`
- 构建：`npm run build` → `dist/game.js`
- 暂存：`npm run stage` → `site/`
- 校验：`npm run typecheck`

- 本地预览：`npx http-server site` 或任意静态服务器。

## 结构

- `src/main.ts`：入口、UI、输入、主循环
- `src/game.ts`：游戏逻辑、物理、状态机
- `src/levels.ts`：关卡数据、无尽生成
- `src/visuals.ts`：Canvas 渲染
- `src/audio.ts`：WebAudio 程序化音效与音乐
- `src/types.ts`：共享类型
- `src/util.ts`：工具函数

## 机制

- 固定步长物理，球与砖块使用 AABB 碰撞。
- 关卡数据以 ASCII 行列描述砖块布局。
- 闯关为两关制：第一关热身；第二关由 `stages` 驱动「破阵 → 过载 → 核心」，清空当前阶段砖墙后保留分数/lives 进入下一阶段，最后击破首领。
- 支持闯关、无尽、每日三种模式，进度/成就/排行榜保存在 localStorage。
- 胶囊进入三格主动技能槽，由玩家自行释放；连击跨接球保持并可进入过热状态。
- 砖墙剩一半触发关卡第二阶段；无尽每五波出现迷你核心；Boss 分三阶段攻击。
- 修改渲染或数值后需重新构建并做浏览器 smoke test；改动 JS/CSS 必须 bump `index.html` 的 `?v=`。