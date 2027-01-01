<p align="center">
  <a href="https://github.com/yunjingyu/TruthBenchmark"><picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/truth-dark.svg">
    <img src="assets/truth-light.svg" width="480" alt="Truth Benchmark">
  </picture></a>
</p>

<p align="center">
  <strong>같은 문항에서 모델별 정답과 토큰 사용량을 비교하세요.</strong><br>
  <sub>OpenAI 호환 API &nbsp;·&nbsp; English / 한국어 &nbsp;·&nbsp; <a href="https://github.com/yunjingyu">BaireDon</a></sub>
</p>

<p align="center">
  <a href="https://github.com/yunjingyu/TruthBenchmark/releases/latest"><strong>최신 버전 다운로드</strong></a><br>
  <a href="#macos">macOS 12 이상(Apple Silicon·Intel)</a> &nbsp;·&nbsp;
  <a href="#linux-x64">Linux x64</a> &nbsp;·&nbsp;
  <a href="#windows-x64">Windows x64</a>
</p>

<p align="center">
  <a href="README.md">English</a> &nbsp;·&nbsp;
  <a href="#첫-실행">첫 실행</a> &nbsp;·&nbsp;
  <a href="#월드-벤치마크-랭킹">랭킹</a> &nbsp;·&nbsp;
  <a href="assets/comparison.png">비교 보드</a> &nbsp;·&nbsp;
  <a href="docs/video.md">영상 저장</a> &nbsp;·&nbsp;
  <a href="CONTRIBUTING.md">기여</a> &nbsp;·&nbsp;
  <a href="LICENSE">MIT</a>
</p>

<p align="center">
  <a href="assets/mistral-nano-vs-qwen4.gif"><img src="assets/mistral-nano-vs-qwen4.gif" width="100%" alt="Mistral 5 Nano와 Qwen4의 200문항 비교"></a>
</p>

<p align="center">
  <a href="assets/nano-dual-live-26a9bc4e.gif"><img src="assets/nano-dual-live-26a9bc4e.gif" width="100%" alt="Mistral 5 Nano 두 팩이 51번을 동시에 풀고 우측 패널에 각 Python 답변이 표시됩니다. 둘 다 테스트 43개를 통과했습니다."></a>
</p>

**GPU 한 장으로도 비교할 수 있어요.** 모델을 하나씩 실행한 뒤 저장된 기록을 함께 열면 됩니다. 서버가 여러 대라면 동시에 실행할 수 있습니다.


## 1.6.6

Truth Performance와 Truth Benchmark에서 API 키를 한 번 입력하고 **이 기기에 API 키 저장**을 선택한 뒤 연결을 저장하거나 측정을 시작하세요. **다시 측정**할 때는 입력란에 키를 표시하지 않고 저장된 프로필로 인증합니다. **저장된 키 삭제**로 지울 수 있습니다. Windows는 자격 증명 관리자, macOS는 키체인, Linux는 Secret Service(`secret-tool` 및 잠금 해제된 키 모음 필요)를 사용합니다. 결과·내보내기·랭킹에는 키를 포함하지 않습니다.

## 1.6.5

Truth Performance에서 여러 서버와 모델의 연결을 다시 저장할 수 있습니다. **연결 저장**을 선택하면 **다시 측정**할 때 해당 주소와 모델을 불러옵니다. 결과 카드의 **이름 변경**으로 랭킹 등록명을 유지하면서 로컬 관리명을 바꿀 수 있습니다. 비교할 때 **표시된 기록 전체 선택**으로 검색어와 상태 필터에 맞는 기록을 한 번에 선택하거나 해제할 수 있습니다.

## 1.6.4

Truth Benchmark와 Truth Performance에서 한 API 주소가 반환한 모델 ID를 모두 표시합니다. 모델을 선택해도 전체 목록이 유지됩니다. 프로젝트 관리명과 랭킹 등록명을 따로 지정할 수 있고, 저장 기록의 관리명을 바꿔도 이미 공개한 이름은 유지됩니다. Linux에서 `TRUTH_NO_LOCAL_TOKEN=1`을 설정하면 세션 토큰 없이 앱을 열 수 있습니다. 이때 다른 로컬 프로세스도 앱에 접근할 수 있습니다. 기본 설정에서는 계속 토큰을 요구합니다.

## 1.6.3

월드 랭킹에서 OS·GPU·엔진을 선택하면 해당 조건의 모델별 최고 기록을 보여줍니다. 모델을 펼쳐 환경과 양자화별 최고 기록, 측정 건수, 개별 설정을 비교할 수 있습니다. 정렬을 뒤집어도 대표 기록은 유지됩니다. 저장한 기록을 등록하기 전에 공개할 환경을 확인할 수 있습니다.

## 1.6.2

Linux에서 CPU 스레드가 많을 때 코딩 채점기가 시작되지 않던 문제를 고쳤습니다. Truth 200의 184번은 문자 o가 6회 이상일 때 해당 조건을 통과합니다. 기존 점수는 유지됩니다. Truth Performance는 기본 시드를 무작위로 정하고, 장문 프리필에도 지정한 온도를 적용합니다. 저장된 연결 관리와 실시간 게이지, Ogre K5 장비 정보 표시도 개선했습니다.

## 1.6.1

GitHub CLI가 일회용 인증 코드를 자동 복사할 때 앱이 ‘GitHub 확인 중’에서 멈추던 문제를 수정했습니다. 자동 복사 여부와 관계없이 앱에 코드를 표시하고 브라우저에서 GitHub 인증 페이지를 엽니다.

## 1.6.0

Apple Silicon과 Intel Mac에서 네이티브로 실행할 수 있습니다. 두 설치 파일에 각각 맞는 Python 채점기를 포함했습니다. Mac에서 로컬 모델 서버를 찾고 Apple Silicon의 통합 메모리를 표시합니다.

[이전 버전 패치 노트](https://github.com/yunjingyu/TruthBenchmark/releases)

## [월드 벤치마크 랭킹](https://yunjingyu.github.io/TruthBenchmark-Results/)

OS·GPU·엔진을 선택하면 그 조건에 맞는 기록에서 모델 시리즈별 최고 기록을 뽑습니다. 모델을 펼치면 파생판·OS·GPU·엔진·양자화별 최고 기록과 해당 지표를 측정한 건수를 볼 수 있습니다. 표시 순서를 뒤집어도 대표 기록과 순위는 유지됩니다.

모델명이나 양자화 형식으로 검색하고 정답률, 속도, 토큰 사용량, 용량을 비교할 수 있습니다. 아래는 Mistral 5 Nano 두 팩의 200문항 기록을 재생한 뒤 디코드 속도순으로 전환하는 모습입니다.

<p align="center">
  <a href="https://yunjingyu.github.io/TruthBenchmark-Results/"><img src="assets/world-benchmark-rankings-4f899667.gif" width="100%" alt="Mistral 5 Nano 4.88 bpw와 4.38 bpw의 200문항 정답률과 디코드 순위 변화"></a>
</p>

## Truth Challenge 150

**실제 사용자가 체감하는 응답 속도와 문제 해결 능력의 균형**을 보기 위해 권장 토큰 수가 비교적 적은 문항을 중심으로 구성했습니다. 어려운 문제에 충분히 시간을 들여 정답을 찾는 능력과, 간단한 문제를 짧은 추론으로 정확하게 푸는 능력을 함께 살펴봅니다.

각 문항의 프롬프트에는 권장 토큰 수를 명시하고, **추론과 최종 답변을 합쳐 권장량의 2배 이내**에 마치도록 요청합니다. 추가 추론이 필요한 경우 **최대 4배**까지 허용합니다. 예를 들어 권장량이 512토큰이면 목표는 1,024토큰, 상한은 2,048토큰입니다.

같은 정답이라도 불필요한 재검토가 길어지면 사용자는 더 오래 기다립니다. 과추론으로 최종 답변을 마치지 못하는 경우도 있습니다. 이런 차이를 관찰하기 위해 벤치마크는 추론에 쓸 비율이나 종료 시점을 일괄적으로 강제하지 않습니다. 결과를 비교할 때는 정답률과 함께 생성 토큰 수와 생성 속도도 살펴보세요.

## 설치

세 운영체제 모두 같은 채점 기준을 사용합니다. 이 컴퓨터나 다른 기기에서 실행 중인 OpenAI 호환 모델 서버에 연결하세요.

### macOS

[Apple Silicon (M series)](https://github.com/yunjingyu/TruthBenchmark/releases/download/v1.6.6/Truth-Benchmark-1.6.6-macos-arm64.dmg) · [Intel Mac](https://github.com/yunjingyu/TruthBenchmark/releases/download/v1.6.6/Truth-Benchmark-1.6.6-macos-x64.dmg)

macOS 12 이상에서 **이 Mac에 관하여**의 칩 또는 프로세서를 확인해 DMG를 고르세요. 디스크 이미지를 열고 Truth Benchmark를 응용 프로그램 폴더에 드래그하세요. 이 빌드는 임시 서명을 사용하며 Apple 공증을 받지 않았습니다. 처음 열 때 macOS가 실행을 제한할 수 있습니다.

첫 실행 시 인터넷으로 Truth 200을 준비합니다. Python은 포함되어 있으며 MP4 인코더는 처음 사용할 때 동의하면 내려받습니다. 앱에서 새 버전을 확인하고 검증한 뒤 DMG를 열어 설치할 수 있습니다.

### Linux x64

[Linux x64 실행 파일](https://github.com/yunjingyu/TruthBenchmark/releases/download/v1.6.6/Truth-Benchmark-1.6.6-linux-x64)을 내려받은 폴더에서 다음 두 명령을 실행하세요.

```sh
chmod +x Truth-Benchmark-1.6.6-linux-x64
./Truth-Benchmark-1.6.6-linux-x64
```

앱은 내 컴퓨터에서 실행되고 화면은 브라우저에 열립니다. 로컬 서버까지 종료하려면 프로젝트 화면에서 **종료**를 누르세요.

glibc 2.35 이상과 Python 3.10 이상이 필요합니다. Truth 200을 준비하려면 `uv` 또는 `venv`와 `pip`를 갖춘 Python 3.13을 설치하세요. 자세한 내용은 [Linux 설치 안내](docs/linux.md)를 참고하세요.

Linux 이식에 기여해 주신 [AstroMao](https://github.com/AstroMao/TruthBenchmark/tree/web-linux)님께 감사드립니다.

### Windows x64

설치할 폴더만 바꾸고 명령 프롬프트에서 실행하세요. 처음 설치할 때는 새 폴더를 지정합니다.

```bat
curl.exe -fsSL "https://github.com/yunjingyu/TruthBenchmark/releases/latest/download/Install.cmd" -o "%TEMP%\TruthInstall.cmd" && "%TEMP%\TruthInstall.cmd" "D:\Tools\Truth Benchmark"
```

[최신 릴리스](https://github.com/yunjingyu/TruthBenchmark/releases/latest)에서 설치 EXE나 포터블 ZIP을 직접 받을 수도 있습니다. 자동 업데이트는 프로젝트 홈에서 앱을 종료할 때 적용합니다. [설치 및 업데이트 설정](docs/release.md)

## 첫 실행

<table>
  <tr><th>문제집 준비</th><th>평가 방식 선택</th><th>서버 연결</th></tr>
  <tr align="center"><td width="33%"><a href="assets/setup.png"><img src="assets/setup.png" width="100%" alt="setup"></a></td><td width="33%"><a href="assets/project.png"><img src="assets/project.png" width="100%" alt="project"></a></td><td width="33%"><a href="assets/connect.png"><img src="assets/connect.png" width="100%" alt="connect"></a></td></tr>
</table>

**원본에서 200문항 받기**를 누르면 Hugging Face의 AIME·LiveCodeBench·IFEval과 [GPQA 연구진의 공식 GitHub](https://github.com/idavidrein/gpqa#dataset-download)에서 자료를 받습니다. 앱은 수학·코딩·과학 추론·지시 이행 각 50문항을 지정된 순서로 구성합니다. 문항·정답·시드와 코딩 테스트 1,971개를 포함한 데이터 전체를 SHA-256으로 대조합니다.

이미 원본이 있으면 **기존 Truth 200 열기**에서 `problems-full.json` 또는 `truth200.json.gz`를 선택하세요. 같은 검증을 통과한 파일만 사용할 수 있습니다. 사용자 제작 [JSON·JSONL 문제집](docs/packs.md)은 초기 준비가 끝난 뒤 홈에서 가져옵니다.

- macOS DMG에는 Python과 채점기가 포함되어 있으며, Windows 배포판에는 Python이 들어 있습니다. Linux에서는 [설치 안내](docs/linux.md)에 따라 Python 환경을 준비하세요. Windows와 Linux에서는 기존 문제집을 써도 첫 채점기 준비에 인터넷이 필요합니다. GitHub와 PyPI 등에서 WASI Python, Wasmtime, IFEval과 문장 분리 자료를 받습니다.
- 준비가 끊기면 **다시 받기**를 누르세요. 검증을 마친 분야별 캐시를 재사용합니다. 로컬 파일을 다시 고르려면 **기존 Truth 200 열기**를 누르세요. 준비 후에는 로컬에서 채점할 수 있습니다.
- 실행하면 선택한 모델 서버로 문제가 전송됩니다. [GPQA 연구진의 요청](https://arxiv.org/pdf/2311.12022#page=2)에 따라 예제 원문·보기·이를 드러내는 답변이나 화면 캡처를 온라인에 게시하지 마세요.

## 실행과 비교

<img src="assets/truth-200.svg" width="100%" alt="수학, 코딩, 과학 추론, 지시 이행 각 50문항">

1. 프로젝트에 문제집을 지정합니다. **서버 연결 · 실행**에서 서버 주소와 모델 ID를 입력하고 연결을 확인한 뒤 저장합니다. API 키를 다시 쓰려면 **이 기기에 API 키 저장**을 선택합니다.
2. **평가 방식**은 문항별 판정 기준입니다. Quick은 1회, Standard는 3회 중 2회 이상 정답, Custom은 반복 횟수와 통과 기준을 직접 정합니다.
3. 서버별로 순차 실행과 병렬 실행을 선택합니다. 병렬 실행의 **동시 문항 수**는 기본 3개이며 변경할 수 있습니다. 같은 모델의 독립 벤치 3개를 시작하는 프리셋은 결과를 세 기록으로 나눕니다.
4. 모델별 생성 속도는 `tok/s`로 표시합니다. 병렬 실행 시 모든 활성 요청의 속도를 알면 합계도 표시합니다. 오른쪽에서 문항 번호를 고정하면 새 출력이 와도 그 번호를 기준으로 모델별 답변과 판정을 비교할 수 있습니다. **실시간**을 눌러 진행 위치로 돌아갑니다.
5. 바로 중지하면 미완료 응답은 저장하지 않습니다. **이번 문항 후 중지**는 진행 중인 답변까지만 채점·저장하고 새 요청을 보내지 않습니다. 이어서 실행하면 저장된 판정은 유지하고 미완료 회차부터 다시 요청합니다.
6. **프로젝트 삭제** 후에도 실행 기록은 남습니다. 같은 문제집의 다른 프로젝트에서 **기록 연결**로 다시 사용할 수 있습니다.

## 서버별 추론 설정

**서버 연결 · 실행 → 추론 설정**에서 서버가 지원하는 방식에 따라 `reasoning_effort`로 추론 강도를 정하거나 `chat_template_kwargs.enable_thinking`으로 추론을 켜고 끕니다. `top_k`와 `min_p`도 서버별로 지정할 수 있습니다.

비교 보드의 **실행 설정**에서 기록에 저장된 값을 확인합니다. 이어풀기는 기존 설정을 유지합니다. 설정을 바꿔 비교하려면 새 모델을 추가하고 **설정 가져오기**로 기존 값을 불러와 수정하세요.

## 프로젝트 간 토큰 비교

프로젝트 홈에서 **프로젝트 간 토큰 비교**를 누르고 같은 문제집을 쓴 여러 프로젝트의 모델 기록을 선택하세요. 여러 프로젝트에 연결된 동일 기록은 한 번만 선택할 수 있습니다. 현재 프로젝트 안에서는 비교 보드의 **토큰 비교**를 엽니다.

- 기본 화면인 **한눈에 보기**에서 모델별 누적 생성 토큰 수와 정답률을 차트로 비교합니다. 선택한 모든 모델에 채점 결과와 생성 토큰 수가 있는 공통 문항만 집계합니다. 문항별 채점표에서 칸을 누르면 해당 문항의 모델별 답변을 비교할 수 있습니다.
- **문항별 표** 탭에서는 토큰 수를 평균·합계·개별 회차로 비교합니다. 정답이 갈린 문항이나 모두 맞힌 문항, 한도 초과 문항을 골라 토큰 차이순으로 정렬할 수 있습니다. 토큰 수를 누르면 해당 회차의 채점 근거와 저장된 답변이 열립니다.
- **Quick · Standard · Custom · 원본 기록** 중 하나를 고르면 저장된 회차를 해당 기준으로 다시 집계합니다. 원본 기록은 전체 회차 중 두 번 이상 맞히면 정답입니다.

## 영상과 빌드

채점이 끝난 연속 구간을 선택해 한글·영문 비교 영상을 저장할 수 있습니다. 영상 창의 **FFmpeg 받기**를 누르거나 PATH의 libx264 지원 FFmpeg를 사용합니다. 기본 출력은 MP4 1080p 30fps 40초입니다. [영상 저장](docs/video.md)

소스에서 빌드하려면 macOS는 [GitHub Actions 워크플로](.github/workflows/public-macos.yml)를 사용하고, Linux x64는 [`bash build-linux.sh`](docs/linux.md#build), Windows x64는 [`.\build-public.cmd`](docs/build.md)를 실행합니다. [자료 출처와 배포 조건](docs/distribution.md)도 확인하세요.

© 2026 BaireDon · [MIT](LICENSE) · [기여 및 AI PR](CONTRIBUTING.md) · [보안](SECURITY.md) · [고지](NOTICE.txt)

[커뮤니티 랭킹](https://yunjingyu.github.io/TruthBenchmark-Results/) · [참여 설정과 공개 범위](docs/community.md) · [시스템 정보 수집 및 공개 안내](docs/system-information.md)
