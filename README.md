# ShipSolo

ShipSolo 按目标选择做站工作，复用模板完成可验证的网站。主聊天协调专业 Agent、Codex 或 Zcode，在唯一账本 `.shipsolo/INDEX.md` 记录实际成果、结果与确认来源。每个阶段用用途明确的专业文档交接。

## 开始使用

先准备 Python 3.11+、Node.js/npm、Git、`pnpm 10.x`，以及已登录、可访问应用仓库的 `gh`。在模板根目录按做站词创建项目：

```sh
python3 scripts/new_project.py "dragonkind quiz"
```

默认创建模板同级的 `dragonkind-quiz/`：复制模板文件，通过 `gh` 下载 `OPC-Yuanfang/shipany-vinext` 默认分支归档放入 `app/`，安装项目级 `ui-ux-pro-max` 设计 Skill，初始化应用依赖与数据库，最后在项目根目录创建全新 `main` Git 仓库（不继承模板提交与远端，不自动 push）。可附背景 `--background`，或 `--output ../my-project` 指定目录。

多个项目需同时预览时，创建命令分别加 `--dev-port 4311`、`--dev-port 4312` 等未占用端口；它会同步应用 `dev`/`start` 脚本与开发应用 URL。端口由调用方分配，创建时不启动或预占服务；未指定时沿用模板默认。

交互终端会自动打开本地向导页（`127.0.0.1:4319`，仅本机）：项目信息、变现方式、用户套餐设置、数据库、管理员与附件一次填完；浏览器不可用时回退终端问答，`SHIPS_NO_WIZARD=1` 强制终端。数据库默认本地 SQLite；管理员邮箱/密码都填写才创建，凭据保存在 `.shipsolo/private/`（仅本机，已被 Git 忽略）。

创建失败时会保留项目并报告失败步骤，按提示修复后继续；不要对已有目录重跑创建命令。

## 流程模型：账本 + 可选阶段

进入新项目后，在 Codex 打开项目根目录发送：

```text
你担任本项目的 ShipSolo 总控。
读取 AGENTS.md 和 .shipsolo/INDEX.md，基于已有信息选择本轮需要的工作。
在我授权的范围内连续推进，展示实际成果并记账；影响业务范围的关键问题集中问我。
生产部署、付费与对外发布在具体方案准备好后核对动作授权。
```

- 常见路线：明确目标与需求 → 准备文案和设计 → 开发 → 验收 → 发布 → 观察迭代。阶段可以选择、合并、跳过或回访，已有需求、配置与成品直接作输入。
- 总控在账本中链接实际主文档，记录结果、日期、确认/授权来源和必要待办。跳过会影响下游的阶段时，只需说明替代依据及承接方式。
- 内部工作按已有授权推进；需要逐阶段审阅时，在启动时说明。专业完成、用户批准与发布授权分开记录，具体语义以 [AGENTS.md](AGENTS.md) 为准。

## 阶段与专业 Agent

阶段目录、主文件名与交接用途统一列在 [AGENTS.md 的阶段成果表](AGENTS.md#阶段成果与文件名)。例如产品定义直接交 `prd.md`，文案交 `website-copy.md`，设计交 `design-spec.md`，开发和验收分别交 `implementation-report.md`、`qa-report.md`。

各阶段方法在 `.agents/skills/<stage>/SKILL.md`，详细参考和模板按需要取用，执行角色在 `.codex/agents/`。07/08 保留为前后端专业参考，完整开发默认由 0708 承担；09 由未参与该候选开发的执行者独立验收。

## 交付与审核

- 专业文档直接保存到 `docs/shipsolo/<stage>/`，说明输入版本、成果与依据、下游约定和未决问题。已有内容直接链接，章节按需取用，不另补摘要文件。
- 调研多方向并列保存；已批准或被引用的成果修订建立 `revisions/<修订说明>/`，保留基准并写清差异，未变文件直接引用。已有项目的历史入口保持有效。
- 派工使用 [templates/dispatch.md](templates/dispatch.md)，明确实际输出文件和可写范围；简单任务可在消息中给出同等信息。总控按本轮目标审核并记录实际结果。
- 开发与验收从用户实际入口操作到可核对的结果，区分实接、沙箱、模拟和未测；QA 未通过时也交报告，缺陷是否阻碍发布按约定验收判断。
- 发布前准备 `release-review.md`，核对候选版本指纹、目标环境、配置、回滚与动作授权；发布后在 `release-record.md` 记录实际版本和冒烟结果。源码留在 `app/`，交付不自动 commit/push。

## 文件在哪里

```text
项目根目录/
├── AGENTS.md                     项目规则（通用核心）
├── .shipsolo/
│   └── INDEX.md                  唯一流程账本（总控维护）
├── docs/shipsolo/<stage>/         阶段成果；01-research/ 下按方向分类
├── templates/dispatch.md         派工卡：目标、输入、实际输出、范围与验收
├── scripts/                      new_project.py 建项目、shipsolo.py fp 源码指纹
├── .agents/skills/               阶段专业方法（SKILL + references + templates）
├── .codex/agents/                专业角色定义
└── app/                          前后端应用代码
```

根目录 npm 仅管私有工具包（`.npmrc` 华为源 + package-lock.json，重装用 `npm ci --include=dev`）；`app/` 依赖用 pnpm。验证说明见 [docs/verification.md](docs/verification.md)。

公开首页的内容和交互方法见 [首页内容与体验](.agents/skills/05-copy/references/homepage-content.md)，四站实跑的具体问题及改进依据见 [SOP 复盘](docs/sop-retrospective.md)。
