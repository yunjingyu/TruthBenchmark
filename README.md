<p align="center">
  <a href="https://github.com/yunjingyu/TruthBenchmark"><picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/truth-dark.svg">
    <img src="assets/truth-light.svg" width="480" alt="Truth Benchmark">
  </picture></a>
</p>

<p align="center">
  <strong>Compare model answers, accuracy and token usage on the same questions.</strong><br>
  <sub>Windows x64 + Linux x64 &nbsp;·&nbsp; OpenAI-compatible API &nbsp;·&nbsp; English / 한국어 &nbsp;·&nbsp; <a href="https://github.com/yunjingyu">BaireDon</a></sub>
</p>

<p align="center">
  <a href="README.ko.md">한국어</a> &nbsp;·&nbsp;
  <a href="https://github.com/yunjingyu/TruthBenchmark/releases/latest"><strong>Download for Windows</strong></a> &nbsp;·&nbsp;
  <a href="#install">One-line install</a> &nbsp;·&nbsp;
  <a href="#world-benchmark-rankings">Rankings</a> &nbsp;·&nbsp;
  <a href="ROADMAP.md">Roadmap</a> &nbsp;·&nbsp;
  <a href="assets/comparison.png">Comparison board</a> &nbsp;·&nbsp;
  <a href="docs/linux.md"><strong>Linux x64</strong></a> &nbsp;·&nbsp;
  <a href="docs/video.md">Video export</a> &nbsp;·&nbsp;
  <a href="CONTRIBUTING.md">Contribute</a> &nbsp;·&nbsp;
  <a href="LICENSE">MIT</a>
</p>

<p align="center">
  <a href="assets/mistral-nano-vs-qwen4.gif"><img src="assets/mistral-nano-vs-qwen4.gif" width="100%" alt="Mistral 5 Nano vs Qwen4 across 200 questions"></a>
</p>

<p align="center">
  <a href="assets/nano-dual-live-26a9bc4e.gif"><img src="assets/nano-dual-live-26a9bc4e.gif" width="100%" alt="Two Mistral 5 Nano packs solve question 51 in parallel. The answer panel follows each Python solution. Both pass all 43 tests."></a>
</p>

**One GPU is enough.** Run one model, switch models on your server and open both records together. If you have several servers, you can run them in parallel and watch each model progress independently.


## 1.5.13

Truth Challenge 150 adds five accuracy leader tabs in World and Personal rankings. Coding opens by default. Overall uses 150 questions, Coding uses 30 and each other section uses 40.

## 1.5.12

Ranking comparison videos now show model names and reasoning settings separately. Long names are shortened in the middle to keep the text readable. The scorecard identifies each run by submission number and reasoning setting.

## 1.5.11

Show the reported context window in Benchmark and Performance settings. Prefer the active server window over the model maximum.

## 1.5.10

Remote prefill uses server token counts and retries out-of-range inputs up to twice. Windows coding runner diagnostics are saved locally in %LOCALAPPDATA%\io.bairedon.truthbench.public\Truth200-v1\grader\wasi-diagnostic.log. The log contains timestamps, Python version, phase, exit status and error categories only.

## 1.5.9 · Record the environment at run time

- New benchmark runs save the detected inference environment locally. Later publication uses that snapshot. Resuming with different details marks the run as changed. Prior submissions remain unchanged.
- Ranking settings distinguish requested values, server defaults and explicitly reported effective values. Missing hardware fields are independent.
- **Settings → Hide system information in ranking submissions** excludes system details from new Benchmark and Performance submissions. When publishing, sharing these details is on by default. This does not enable auto-submit or answer sharing.

## 1.5.8 · Reasoning settings in ranking comparisons

- Match each run by submission number and contributor. The dashboard keeps the model variant and quantization visible alongside its reasoning setting and request count.
- The score sheet and question details identify each submission. Missing reasoning settings are marked as unrecorded. Existing scores stay unchanged.

## 1.5.7 · Rankings within each model

- Each model card now shows the first run under the current sort, including derivatives. Highest-bit accuracy averages remain in the details.
- Open a model to see ranked runs, then choose an edition to rank just those runs. Ties share a place. Submission numbers distinguish similar entries.
- Benchmark and Performance lists now distinguish world rank from rank within the model.

## 1.5.6 · Model families and comparison controls

- Both world rankings group runs by main model name. Open Qwen4 to see individual sizes, editions, formats and hardware. The card shows the leading original configuration for the current sort, or a derivative if no original qualifies. Accuracy averages runs at the highest primary weight bit width within each configuration.
- Filter by contributor and switch between single and paired metrics. Performance includes separate concurrency rankings by total or per-request throughput.
- The comparison tray stays in reach while the suite switch scrolls away. Each suite remembers its own selections during the session.

## 1.5.5 · Publish from Truth Performance

Select **Publish** in the measurement list or on a single result. With GitHub connected, choose **Confirm** to share that run’s metrics, hardware, engine and settings. Answers, reasoning text, keys and file paths stay private.

Existing public results show their mean decode rank. **World #** ranks the best result per model. **Run #** ranks individual runs. Select the rank and confirm to withdraw only that result. The local copy stays on your PC.

New submissions show **Updating** while rankings refresh. Hover over a disabled button to see why a measurement is ineligible.

## 1.5.4 · Windows first-run certificate fix

On some Windows PCs, setup stopped with `CERTIFICATE_VERIFY_FAILED: unable to get local issuer certificate` while downloading Truth 200. We reproduced this in 1.5.3 by isolating the embedded Python process from Windows certificate stores. With the usual system roots available, setup succeeded on the same PC.

Windows setup now ships a pinned [Mozilla CA bundle from curl](https://curl.se/docs/caextract.html) and checks its SHA-256 before use. It supplements Windows certificates only in the setup process. Explicit `SSL_CERT_FILE` or `SSL_CERT_DIR` settings take precedence. Certificate and hostname checks stay enabled. First-time setup still needs internet access.

Thanks to [@jeffscrum](https://github.com/yunjingyu/TruthBenchmark/issues/1) for reporting the error and [@yanir99](https://github.com/yunjingyu/TruthBenchmark/issues/1#issuecomment-7971916816) for finding and testing the workaround.

## 1.5.3 · Publish or withdraw in one confirmation

Select **Publish** or the world rank beside a saved Truth 200 or Truth Challenge 150 run. With GitHub connected, choose **Confirm** or **Cancel**. Saved settings and scores are read automatically, including the original `max` reasoning effort. No model form is required. Answer text stays private by default. Withdrawing a result leaves the Gist and your local run intact.

## 1.5.2 · Manage published benchmark runs

Select **Publish** beside a completed run to submit it later. The project list shows the world accuracy rank for that pack, using the same highest-bit model average as the leaderboard.

In a project's **··· → Manage world rankings** menu, connect GitHub to publish or withdraw individual full Truth 200 and Truth Challenge 150 runs. Deleting a project defaults to removing only the local project. To withdraw results too, select the individual submissions. Runs shared with other projects are marked.

Withdrawal closes the selected submission issue. The next rankings refresh reflects the change. Saved answers and the public GitHub Gist remain available. To delete the public original separately, copy its URL and manage it on GitHub. Deleting that Gist prevents restoration of the original submission.

## 1.5.1 · Truth Challenge 150

Choose a pack and section in Projects or Rankings. Challenge includes 40 tool calls, 40 situational reasoning tasks, 40 instruction-following tasks and 30 coding questions. The prompt targets twice the recommended token budget. The enforced cap is four times the recommendation, with no per-question deadline.

World rankings show section scores from full runs. Section-only runs stay local. Enable automatic Challenge publishing separately in ranking settings. Expand a Truth Performance model to compare quantizations, GPUs and engines. See [dataset credits](NOTICE.txt).


## [World Benchmark Rankings](https://yunjingyu.github.io/TruthBenchmark-Results/)

Search community results by model or quantization and rank them by accuracy, speed, token use or size. This replay follows two Mistral 5 Nano builds through 200 questions, then switches to decode speed.

<p align="center">
  <a href="https://yunjingyu.github.io/TruthBenchmark-Results/"><img src="assets/world-benchmark-rankings-4f899667.gif" width="100%" alt="Mistral 5 Nano at 4.88 and 4.38 bpw trading places on accuracy and decode speed"></a>
</p>

## Install

**[Linux x64 · installation](docs/linux.md)**

Thanks to [AstroMao](https://github.com/AstroMao/TruthBenchmark/tree/web-linux) for the Linux port. Both platforms run and grade benchmarks with the same Rust engine.

### Windows x64

[Download the latest release](https://github.com/yunjingyu/TruthBenchmark/releases/latest) and run the setup EXE, or extract the portable ZIP and open `truth-benchmark.exe`. To choose a folder in **Command Prompt**, change the last path to a new or empty directory.

```bat
curl.exe -fsSL "https://github.com/yunjingyu/TruthBenchmark/releases/latest/download/Install.cmd" -o "%TEMP%\TruthInstall.cmd" && "%TEMP%\TruthInstall.cmd" "D:\Tools\Truth Benchmark"
```

Automatic updates are installed when you quit from Projects. You can turn them off in **About**.

## Run a comparison

<table>
  <tr><th>Prepare Truth 200</th><th>Choose a scoring mode</th><th>Connect a server</th></tr>
  <tr align="center"><td width="33%"><a href="assets/setup.png"><img src="assets/setup.png" width="100%" alt="setup"></a></td><td width="33%"><a href="assets/project.png"><img src="assets/project.png" width="100%" alt="project"></a></td><td width="33%"><a href="assets/connect.png"><img src="assets/connect.png" width="100%" alt="connect"></a></td></tr>
</table>

1. **Prepare from sources** downloads and verifies the question set and grading tools once. You can also import a [custom question pack](docs/packs.md) after setup.
2. Create a project. **Quick** runs each question once. **Standard** requires two correct answers in three attempts. **Custom** lets you set both numbers.
3. Open **Connect & run**. Enter your OpenAI-compatible server's base URL (for example `http://127.0.0.1:8080/v1`) and model ID. Set the reasoning level and concurrency your server supports.
4. Select a question in the grid to review the answers and grading evidence. Switch back to **Live** to follow the current question. You can stop after the current question and resume later.

## Truth 200

<img src="assets/truth-200.svg" width="100%" alt="50 AIME math problems, 50 LiveCodeBench coding tasks, 50 GPQA Diamond science questions and 50 IFEval instructions">

| What to compare | Where to look |
|:--|:--|
| Which questions did the models disagree on? | **Compare answers** shows each answer with its grading evidence. |
| How many tokens did each model use on the same questions? | **Tokens** compares shared questions, including results from other projects. |
| Did the model start responding sooner? | **Metrics** shows time to first token, prefill and decode rates when available. |
| How can I share the comparison? | **Export video** renders the selected questions as a 1080p MP4 in English or Korean. [Video guide](docs/video.md) |

Project records stay on your PC. Questions go to the server you select. Please keep GPQA examples offline. [Data sources and terms](docs/distribution.md)

## Build and contribute

Run `build-public.cmd` on Windows x64 with the [build tools](docs/build.md) installed. AI-assisted PRs are welcome. Review your changes and include what you tested.

[Contributing](CONTRIBUTING.md) · [Security](SECURITY.md) · [Updates](docs/release.md) · [MIT license](LICENSE) · [Notices](NOTICE.txt)

[Community rankings](https://yunjingyu.github.io/TruthBenchmark-Results/) · [Sharing settings and privacy](docs/community.md) · [System information and public rankings](docs/system-information.md#english)
