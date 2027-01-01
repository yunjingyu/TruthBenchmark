# Truth Benchmark for Linux x64

Download **Truth-Benchmark-1.6.6-linux-x64** from [Releases](https://github.com/yunjingyu/TruthBenchmark/releases/latest). In the download folder, run

```sh
chmod +x Truth-Benchmark-1.6.6-linux-x64
./Truth-Benchmark-1.6.6-linux-x64
```

The app opens in your browser. If it does not, use the full local address printed in the terminal. Keep it private. The server listens on 127.0.0.1 only. To change its port set `TRUTH_PORT`. To skip automatic browser launch set `TRUTH_NO_BROWSER=1`. Use **Quit** in Projects to stop the server and install any pending automatic update. Closing a browser tab leaves the server running. Keep the executable in a writable folder for updates.

To open the address without `#local=…`, set `TRUTH_NO_LOCAL_TOKEN=1` in the environment before launching a build that supports this option. This allows other local processes to call the app without a session token. The server still listens only on 127.0.0.1 and checks Host and Origin. Omit the variable on the next launch to require the token again. Model server API keys are separate. To save one on this device, install libsecret-tools (secret-tool) and unlock your desktop Secret Service keyring. Manual entry works without a keyring.

## Requirements

- x86-64 Linux with glibc 2.35 or newer, Python 3.10+, a modern browser and xdg-open. Built on Ubuntu 22.04.
- For Truth 200 install [uv](https://docs.astral.sh/uv/getting-started/installation/) or Python 3.13 with venv and pip. Initial preparation needs network access. It builds a private grading environment. Model-generated code runs inside the same WASI guest as on Windows.
- Install GitHub CLI (`gh`) for GitHub login and ranking submissions. Use Zenity on the Linux desktop for local file hashes and folder selection. NVIDIA detection uses nvidia-smi. Manual API configuration is always available.
- MP4 export uses FFmpeg with libx264 on PATH or the in-app download with uv. Browser file imports and downloads use the local connection. Projects, grades and exports stay under `$XDG_DATA_HOME/io.bairedon.truthbench.public` (default `~/.local/share/io.bairedon.truthbench.public`).

## Build

Install Node.js 22.12+, npm, a current stable Rust toolchain, Python 3.10+ and a C build toolchain. Run `bash build-linux.sh` in the project root. The output is `linux/target/release/truth-benchmark` unless CARGO_TARGET_DIR is set. To sign the Linux feed, the publisher runs `python scripts/package_linux.py <ELF> <Windows-release-directory>` on Windows after building both targets from the same version.

## Credits

[AstroMao](https://github.com/AstroMao/TruthBenchmark/commit/c4898438e0d520253173cf3a3bbfef2ecde927a6) contributed the Linux setup, process isolation and web bridge in the web-linux fork (MIT). This port connects the browser to the common Rust command implementations and uses the same frontend as Windows.

## 한국어

주소에서 `#local=…`을 빼려면 실행 전에 환경 변수 `TRUTH_NO_LOCAL_TOKEN=1`을 설정하세요. 이때 다른 로컬 프로세스도 세션 토큰 없이 앱에 접근할 수 있습니다. 서버는 127.0.0.1에서만 연결을 받고 Host와 Origin 검사를 유지합니다. 다음 실행 때 환경 변수를 해제하면 다시 토큰이 필요합니다. 모델 서버의 API 키 설정은 그대로 유지됩니다. 키를 저장하려면 libsecret-tools(secret-tool)와 잠금 해제된 데스크톱 Secret Service 키 모음이 필요합니다. 키를 직접 입력할 때는 필요하지 않습니다.

릴리스에서 Linux x64 파일을 내려받아 위 두 줄을 실행하세요. 브라우저가 열리지 않으면 터미널에 표시된 주소 전체를 사용하세요. 프로젝트 화면에서 **종료**를 누르면 서버도 종료되고 준비된 자동 업데이트가 설치됩니다. 탭만 닫으면 서버는 계속 실행됩니다.

Truth 200 준비에는 uv 또는 Python 3.13과 venv, pip가 필요합니다. GitHub 로그인과 랭킹 등록은 gh, 파일 지문 확인과 폴더 선택은 Zenity, 영상 저장은 FFmpeg를 사용합니다. Windows와 동일한 Rust 엔진과 채점 기준을 사용합니다.

