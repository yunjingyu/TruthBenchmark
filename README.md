<p align="center">
  <a href="https://github.com/yunjingyu/TruthBenchmark"><picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/truth-dark.svg">
    <img src="assets/truth-light.svg" width="480" alt="Truth Benchmark">
  </picture></a>
</p>

<p align="center">
  <strong>Compare model answers, accuracy and token usage on the same questions.</strong><br>
  <sub>OpenAI-compatible API &nbsp;·&nbsp; English / 한국어 &nbsp;·&nbsp; <a href="https://github.com/yunjingyu">BaireDon</a></sub>
</p>

<p align="center">
  <a href="https://github.com/yunjingyu/TruthBenchmark/releases/latest"><strong>Download the latest release</strong></a><br>
  <a href="#macos">macOS 12+ (Apple Silicon or Intel)</a> &nbsp;·&nbsp;
  <a href="#linux-x64">Linux x64</a> &nbsp;·&nbsp;
  <a href="#windows-x64">Windows x64</a>
</p>

<p align="center">
  <a href="README.ko.md">한국어</a> &nbsp;·&nbsp;
  <a href="#run-a-comparison">Quick start</a> &nbsp;·&nbsp;
  <a href="#world-benchmark-rankings">Rankings</a> &nbsp;·&nbsp;
  <a href="ROADMAP.md">Roadmap</a> &nbsp;·&nbsp;
  <a href="assets/comparison.png">Comparison board</a> &nbsp;·&nbsp;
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


## 1.6.6

To reuse a model server key in Truth Performance or Truth Benchmark, enter it once, check **Save API key on this device**, then save the connection or start a run. **Run again** uses the saved profile without putting the key in the input field. **Forget saved key** removes it. The app uses Windows Credential Manager, macOS Keychain or Linux Secret Service (requires `secret-tool` and an unlocked keyring). Keys stay out of results, exports and rankings.

## 1.6.5

Truth Performance saves multiple server and model profiles again. Choose **Save connection** to keep an address and model for **Run again**. Use **Rename** on a result card to change its local name without changing the ranking name. **Select all shown** selects or clears the measurements matching your search and status filter for comparison.

## 1.6.4

Truth Benchmark and Truth Performance now list every model ID returned by a single API endpoint. Choose a model without losing the rest of the list. Set a local display name separately from the ranking name, and rename saved runs without changing published entries. Linux users can set `TRUTH_NO_LOCAL_TOKEN=1` to open the app without a session token. This allows other local processes to access the app. Token protection stays on by default.

## 1.6.3

Filter world rankings by OS, GPU and engine to find the best run per model in your environment. Expand a model to compare configurations, quantization, run counts and individual results. Reversing the list keeps the same leaders. Preview the environment before you publish a saved run.

## 1.6.2

Fixed a Linux coding grader startup failure on high-core systems and corrected Truth 200 question 184 to require at least six occurrences of the letter o. Existing scores are unchanged. Truth Performance now uses a random seed by default, applies custom temperature to prefill, and makes saved connections easier to manage. Improved live gauges and Ogre K5 hardware reporting.

## 1.6.1

Fixed a stall at “Checking GitHub…” when GitHub CLI copied the one-time code to the clipboard. The app now displays the code and opens the GitHub sign-in page whether or not automatic copying succeeds.

## 1.6.0

Truth Benchmark now runs natively on Apple Silicon and Intel Macs. Each disk image includes a matching Python grader. The app can find local model servers and display unified memory on Apple Silicon.

[Older release notes](https://github.com/yunjingyu/TruthBenchmark/releases)

## [World Benchmark Rankings](https://yunjingyu.github.io/TruthBenchmark-Results/)

Choose an OS, GPU or engine to see the best run from each model series in that environment. Expand a series to compare variants, hardware, engines and quantization. Each group shows its best result and the number of runs with a measurement for the selected metric. Reversing the list keeps the same winners and ranks.

Search by model or quantization and compare accuracy, speed, token use or size. This replay follows two Mistral 5 Nano builds through 200 questions, then switches to decode speed.

<p align="center">
  <a href="https://yunjingyu.github.io/TruthBenchmark-Results/"><img src="assets/world-benchmark-rankings-4f899667.gif" width="100%" alt="Mistral 5 Nano at 4.88 and 4.38 bpw trading places on accuracy and decode speed"></a>
</p>

## Truth Challenge 150

We chose tasks with relatively small recommended token budgets to explore **the balance between problem-solving ability and the time users spend waiting for an answer**. We want to see when extra reasoning helps a model solve a difficult problem and when a short line of reasoning is enough.

Each prompt states the recommended token budget and asks the model to finish within **twice that amount**, counting both reasoning and the final answer. The **hard limit is four times the recommendation** to allow room for further reasoning. For example, a question with a 512-token recommendation has a target of 1,024 tokens and a limit of 2,048.

Repeatedly reconsidering a correct solution can keep users waiting. Overthinking can even leave too few tokens to finish the answer. To make this behavior visible, Truth Challenge 150 leaves the split between reasoning and the final answer to the model and its inference engine. When comparing results, look at generated token counts and generation speed alongside accuracy.

## Install

All three platforms use the same grading rules. Connect to an OpenAI-compatible model server on this computer or another machine.

### macOS

[Apple Silicon (M series)](https://github.com/yunjingyu/TruthBenchmark/releases/download/v1.6.6/Truth-Benchmark-1.6.6-macos-arm64.dmg) · [Intel Mac](https://github.com/yunjingyu/TruthBenchmark/releases/download/v1.6.6/Truth-Benchmark-1.6.6-macos-x64.dmg)

Requires macOS 12 or later. Check the chip or processor in **About This Mac**, open the matching DMG and drag Truth Benchmark to Applications. These builds use ad hoc signatures and have no Apple notarization. macOS may block the first launch.

First launch requires internet access to prepare Truth 200. Python is included. The MP4 encoder downloads with permission on first use. Updates are checked and verified in the app. Open the new disk image to install the update.

### Linux x64

Download the [Linux x64 executable](https://github.com/yunjingyu/TruthBenchmark/releases/download/v1.6.6/Truth-Benchmark-1.6.6-linux-x64) and run these commands in the download folder.

```sh
chmod +x Truth-Benchmark-1.6.6-linux-x64
./Truth-Benchmark-1.6.6-linux-x64
```

The app runs locally and opens in your browser. Choose **Quit** in Projects to stop the local server.

Linux requires glibc 2.35 or later and Python 3.10+. To prepare Truth 200, install `uv` or Python 3.13 with `venv` and `pip`. See the [Linux setup guide](docs/linux.md) for details.

Thanks to [AstroMao](https://github.com/AstroMao/TruthBenchmark/tree/web-linux) for the Linux port.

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

Use the [macOS packaging workflow](.github/workflows/public-macos.yml), run [`bash build-linux.sh`](docs/linux.md#build) on Linux x64 or follow the [Windows x64 build guide](docs/build.md) to run `build-public.cmd`.

AI-assisted PRs are welcome. Review your changes and include what you tested.

[Contributing](CONTRIBUTING.md) · [Security](SECURITY.md) · [Updates](docs/release.md) · [MIT license](LICENSE) · [Notices](NOTICE.txt)

[Community rankings](https://yunjingyu.github.io/TruthBenchmark-Results/) · [Sharing settings and privacy](docs/community.md) · [System information and public rankings](docs/system-information.md#english)
