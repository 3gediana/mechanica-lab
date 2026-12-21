# 课堂交付 · 2026-12-22

入口仍是原 `index.html`；旧 `classic.html`、图片与光照资产、原样例、旧交接包均保留。这里列的是本次交付和验收过的演示范围，不把历史用例或固定审题当成在线模型的验证。

## 开课

从仓库根目录运行（Python 3.12；本机服务仅监听 127.0.0.1）：

```sh
python3 -B tools/check_classroom_start.py
python3 -B tools/serve.py 8721
```

同机浏览器打开 `http://127.0.0.1:8721/`。没有模型 Key 时，从「审题建场 → 载入示例演示 → 创建 → 运行」可独立演示真实物理，也可手工搭建、保存与导出。无 Key 不能把任意新文字/图片当成线上模型已解析的题目；固定审题回归仅供测试。不要把密钥写进客户端、仓库或示例文件。用完从原终端停止服务。

### 固定支座和光门 CSV

搭普通弹簧把静止的 1kg 箱车与左固定支座连接。设置弹簧原长 0.48m、刚度 30N/m、阻尼 0；车长 0.36m，最初中心 x=0.62m，车线性阻尼 0，调成「固定端只推」。条件需要光滑直轨，支座尺寸沿 X 为 0.16m、中心 x=0，与小车同高同轴。选择小车并添加非碰撞计时器，位置 (1.00,0.45,0)m，选「车体遮光时长」。过门后暂停，从「曲线 → 光门 CSV」导出本轮。重置且只把车中心 x 改成 0.54m，再做一轮。预压 12cm/20cm 时，可观察约 548.80/329.27ms；记录未完成遮光时不填完整时长或速度，重置后不导出旧观察。

### 平抛和换题

普通水平平板顶面 y=0；0.10m 半径小球的球心初始 x=1.20m、y=0.50m，水平 +X 初速 2.80m/s，竖直初速 0、无空气阻力，g=9.81m/s²。按「运行并生成解释」：讲台展开时直接读实际的板面接触冲量步，约 0.292s、水平位移 0.817m、世界 X 落点 2.017m。球底初始落差为 .40m，与球心高度有区别。量测来自真物理固定步；连续理论另列，不冒称硬件校准或无限精度。

另换一题时，编辑新稿不会自动发送或改场。已发出的旧稿就算晚回也不能抢新确认。只有明确确认换新场才替换正在演示的装置；如果想修改当前场中的单个对象，请先有意重置，再确认该编辑。

## 复验

```sh
sha256sum -c docs/classroom-runtime.sha256
sha256sum -c docs/classroom-workbench-files.sha256
python3 -B tools/check_classroom_start.py
node tools/check_offline_fixtures.mjs
node --test test/unit/*.test.mjs
PLAYWRIGHT_MODULE=本机已有的Playwright包路径 node tools/classroom_release_smoke.cjs
FALLBACK_MATERIALS=1 PLAYWRIGHT_MODULE=本机已有的Playwright包路径 node tools/classroom_release_smoke.cjs
```

Node 26、Python 3.12、本机 Chromium 和 Playwright。若 `tools/ui-test` 已按原 lock 安装，可让 `PLAYWRIGHT_MODULE` 指向其 `node_modules/playwright`，也可使用已能由 Node 解析的 Playwright；安装依赖不是上述本机复验的一部分。可用 CHECK_CLASSIC=1 附带检查原经典入口仍能启动。烟测只开随机回环端口，发有标记的固定审题应答，原 UI、HTTP 校验、资产、Three.js、Rapier、CSV 都实际走。第一轮光门到第二题之间故意倒置审题到达顺序，再通过原确认切换。没有向外部模型发请求，也不做网络时延/线上稳定性结论。缺少可选纹理时原程序材质仍能使用，画面与有纹理时不是像素等价。依赖清单固定仓库内运行时，源清单限本次课堂原入口；切换代码时随验证更新清单，不把临时浏览器产物写入 Git。
