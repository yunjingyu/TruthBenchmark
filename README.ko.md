<p align="center">
  <a href="https://github.com/yunjingyu/TruthBenchmark"><picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/truth-dark.svg">
    <img src="assets/truth-light.svg" width="480" alt="Truth Benchmark">
  </picture></a>
</p>

<p align="center">
  <strong>같은 문항에서 모델별 정답과 토큰 사용량을 비교하세요.</strong><br>
  <sub>Windows x64 + Linux x64 &nbsp;·&nbsp; OpenAI-compatible API &nbsp;·&nbsp; English / 한국어 &nbsp;·&nbsp; <a href="https://github.com/yunjingyu">BaireDon</a></sub>
</p>

<p align="center">
  <a href="README.md">English</a> &nbsp;·&nbsp;
  <a href="https://github.com/yunjingyu/TruthBenchmark/releases/latest"><strong>Windows 다운로드</strong></a> &nbsp;·&nbsp;
  <a href="#설치">한 줄 설치</a> &nbsp;·&nbsp;
  <a href="#월드-벤치마크-랭킹">랭킹</a> &nbsp;·&nbsp;
  <a href="assets/comparison.png">비교 보드</a> &nbsp;·&nbsp;
  <a href="docs/linux.md"><strong>Linux x64</strong></a> &nbsp;·&nbsp;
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


## 1.5.13

Truth Challenge 150의 월드 랭킹과 개인 순위에서 전체, 툴 호출, 상황 추론, 지시 이행, 코딩 순위를 바로 선택할 수 있습니다. 기본은 코딩이며 각 영역의 문항 수로 정답률을 계산합니다.

## 1.5.12

랭킹 비교 MP4에서 모델명과 추론 설정을 분리하고 긴 이름은 가운데를 줄여 표시합니다. 하단 채점표에서 제출 번호와 추론 설정을 확인할 수 있습니다.

## 1.5.11

벤치마크와 퍼포먼스 설정에 서버가 보고한 문맥 한도를 표시합니다. 모델의 이론상 최대치보다 실행 중인 서버 설정을 우선합니다.

## 1.5.10

원격 프리필 입력 길이를 서버 토큰 수로 보정합니다. 허용 범위를 벗어난 경우 최대 두 번 다시 측정합니다. Windows 코딩 실행기 오류 시 발생 시각, Python 버전, 단계, 종료 코드와 오류 분류만 로컬 진단 로그에 기록합니다.

## 1.5.9 · 측정 당시 환경 기록

- 새 벤치마크는 실행 시 확인한 환경을 로컬에 저장합니다. 나중에 등록해도 당시 정보만 사용합니다. 재개할 때 환경이 달라졌다면 변경으로 표시합니다. 기존 제출은 그대로 유지됩니다.
- 랭킹에서 요청한 추론 설정, 서버 기본값, 서버가 명시한 적용값을 구분합니다. GPU를 확인하지 못해도 확인된 CPU·RAM·OS는 표시합니다.
- **설정 → 랭킹 등록 시 시스템 정보 비공개**를 선택하면 새 문제풀이와 성능 등록에서 시스템 정보를 제외합니다. 등록할 때 기본은 시스템 정보 공개이며 자동 등록과 답변 공유는 별도 선택입니다.

## 1.5.8 · 월드 랭킹 비교 화면에 추론 설정 표시

- 제출 번호와 닉네임으로 각 기록을 구분합니다. 대시보드에서 모델 버전과 양자화, 추론 설정, 동시 요청 수를 함께 볼 수 있습니다.
- 채점표와 문항 상세에도 제출 번호를 표시합니다. 저장된 추론 설정이 없으면 ‘미기록’으로 표시합니다. 기존 점수는 그대로 유지됩니다.

## 1.5.7 · 모델 내부 순위

- 원본과 파생판을 함께 정렬해 내부 1위를 메인 카드에 표시합니다. 최고 비트 평균 정답률은 상세에서 확인할 수 있습니다.
- 모델을 펼치면 개별 순위가 보입니다. 원본이나 파생판을 선택하면 해당 기록끼리 다시 순위를 매깁니다. 동점은 공동 순위로 표시하고 비슷한 기록은 제출 번호로 구분합니다.
- 벤치마크와 퍼포먼스 목록에서 월드 순위와 모델 내부 순위를 구분합니다.

## 1.5.6 · 모델별 랭킹과 비교

- 두 월드 랭킹 모두 Qwen4 같은 메인 모델명으로 묶습니다. 하위 기록에서 크기, 파생판, 양자화, 장비를 구분합니다. 대표값은 정렬 기준에 맞는 원본 구성 중 첫 번째 기록이며 원본이 없으면 파생판을 표시합니다. 정답률은 구성별로 주 가중치가 최고 비트인 기록만 평균을 냅니다.
- 기여자를 선택하고 지표를 한 개 또는 두 개씩 볼 수 있습니다. 퍼포먼스 동시 요청은 합산과 요청당 처리량으로 순위를 나눕니다.
- 스크롤 중에는 비교 바만 상단에 남습니다. 두 랭킹은 앱이나 페이지를 닫기 전까지 비교 선택을 따로 기억합니다.

## 1.5.5 · Truth Performance 랭킹 등록

성능 측정 목록이나 단일 결과 화면에서 **랭킹 등록**을 누르세요. GitHub가 연결돼 있으면 **확인** 한 번으로 해당 기록을 공개합니다. 측정 수치와 장비, 엔진, 실행 설정을 공유하며 답변 원문과 추론 내용, 키, 파일 경로는 제외합니다.

기존 공개 기록에는 평균 디코드 기준 순위가 표시됩니다. **월드 #**는 모델별 최고 기록 순위이고 **개별 #**는 전체 개별 기록 순위입니다. 순위 버튼을 누르고 확인하면 해당 기록만 월드 랭킹에서 내립니다. PC에 저장한 기록은 유지됩니다.

제출 직후에는 **집계 중**으로 표시됩니다. 등록할 수 없는 기록은 버튼에 마우스를 올려 사유를 확인하세요.

## 1.5.4 · Windows 최초 설치 인증서 오류 수정

일부 Windows 환경에서 Truth 200을 받다가 `CERTIFICATE_VERIFY_FAILED: unable to get local issuer certificate` 오류로 설치가 중단됐습니다. 1.5.3에서 내장 Python이 Windows 인증서 저장소를 읽지 못하게 했을 때 같은 오류가 발생했습니다. 같은 PC에서 기본 인증서를 정상적으로 읽을 때는 설치가 완료됐습니다.

이제 설치 프로그램에 [curl이 배포하는 Mozilla 인증서 묶음](https://curl.se/docs/caextract.html)을 포함하고 사용 전에 SHA-256을 확인합니다. 설치용 Python에서만 Windows 기본 인증서를 보완합니다. 기존 `SSL_CERT_FILE` 또는 `SSL_CERT_DIR` 설정을 우선하며 인증서와 호스트 이름 검증을 유지합니다. 최초 설치에는 인터넷 연결이 필요합니다.

처음 제보해 주신 [@jeffscrum](https://github.com/yunjingyu/TruthBenchmark/issues/1) 님과 해결 방법을 찾아 직접 검증해 주신 [@yanir99](https://github.com/yunjingyu/TruthBenchmark/issues/1#issuecomment-7971916816) 님께 감사드립니다.

## 1.5.3 · 월드 랭킹 등록과 내리기 간소화

프로젝트에서 **랭킹 등록** 또는 **월드 순위**를 누르세요. GitHub가 연결돼 있으면 **확인**과 **취소**만 표시됩니다. Truth 200과 Truth Challenge 150의 모델명, 앱 버전, 실행 설정, 문항별 결과를 저장 기록에서 읽습니다. 추론 강도 `max`도 그대로 지원합니다. 답변 원문은 기본 비공개이며 순위에서 내려도 공개 Gist와 로컬 기록은 유지됩니다.

## 1.5.2 · 문제풀이 공개 관리

완주한 기록 옆의 **랭킹 등록**으로 나중에 공개할 수 있습니다. 등록 후에는 해당 문제집의 월드 정답률 순위를 표시합니다. 모델 통합 순위는 최고 비트 평균을 사용합니다.

프로젝트의 **··· → 월드 랭킹 공개 관리**에서 GitHub를 연결하고 Truth 200과 Truth Challenge 150의 완료 기록을 개별 등록하거나 내릴 수 있습니다. 삭제 창의 기본 동작은 이 PC에서 프로젝트만 삭제하는 것입니다. 공개 철회는 별도로 선택하세요. 다른 프로젝트가 같은 실행을 사용하는 경우 표시됩니다.

월드 랭킹에서 내리면 해당 제출 이슈만 닫힙니다. 집계 갱신 후 반영됩니다. 로컬 답변과 GitHub Gist는 유지됩니다. 공개 원문까지 삭제하려면 주소를 복사해 GitHub에서 별도로 삭제하세요. 원문 삭제 후에는 기존 제출을 복원할 수 없습니다.

## 1.5.1 · Truth Challenge 150

새 프로젝트와 순위에서 문제집을 먼저 고르고 전체 또는 한 영역을 선택하세요. 툴 호출 40문항, 상황 추론 40문항, 지시 이행 40문항, 코딩 30문항입니다. 모델에 권장량의 2배를 안내하고 4배에서 생성을 제한합니다. 문항별 시간제한은 없습니다.

월드 랭킹은 문제집별 전체 완주 기록에서 영역별 정답률을 계산합니다. 한 영역만 실행한 기록은 개인 순위에서 볼 수 있습니다. 챌린지 자동 등록은 연동 설정에서 따로 켭니다. Truth Performance에서는 모델 카드를 펼쳐 양자화·GPU·엔진별 기록을 비교할 수 있습니다.


## [월드 벤치마크 랭킹](https://yunjingyu.github.io/TruthBenchmark-Results/)

모델명이나 양자화 형식으로 기록을 찾고 정답률, 속도, 토큰 사용량, 용량 순으로 비교할 수 있습니다. 아래는 Mistral 5 Nano 두 팩의 200문항 기록을 재생한 뒤 디코드 속도순으로 전환하는 모습입니다.

<p align="center">
  <a href="https://yunjingyu.github.io/TruthBenchmark-Results/"><img src="assets/world-benchmark-rankings-4f899667.gif" width="100%" alt="Mistral 5 Nano 4.88 bpw와 4.38 bpw의 200문항 정답률과 디코드 순위 변화"></a>
</p>

## 설치

**[Linux x64 · 설치와 실행](docs/linux.md)**

Linux 이식에 기여해 주신 [AstroMao](https://github.com/AstroMao/TruthBenchmark/tree/web-linux)님께 감사드립니다. 두 운영체제에서 같은 Rust 엔진으로 실행하고 채점합니다.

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

- Windows용 CPython 3.13.17은 설치판에 들어 있습니다. 기존 파일을 써도 첫 채점기 준비에는 인터넷이 필요합니다. GitHub와 PyPI 등에서 WASI Python, Wasmtime, IFEval과 문장 분리 자료를 받습니다.
- 준비가 끊기면 **다시 받기**를 누르세요. 검증을 마친 분야별 캐시를 재사용합니다. 로컬 파일을 다시 고르려면 **기존 Truth 200 열기**를 누르세요. 준비 후에는 로컬에서 채점할 수 있습니다.
- 실행하면 선택한 모델 서버로 문제가 전송됩니다. [GPQA 연구진의 요청](https://arxiv.org/pdf/2311.12022#page=2)에 따라 예제 원문·보기·이를 드러내는 답변이나 화면 캡처를 온라인에 게시하지 마세요.

## 실행과 비교

<img src="assets/truth-200.svg" width="100%" alt="수학, 코딩, 과학 추론, 지시 이행 각 50문항">

1. 프로젝트에 문제집을 지정합니다. **서버 연결 · 실행**에서 서버 주소와 모델 ID를 입력하고 연결을 확인한 뒤 저장합니다. API 키는 저장하지 않습니다.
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

소스에서 설치판을 만들려면 [Windows 빌드 안내](docs/build.md)에 따라 `.\build-public.cmd`를 실행합니다. [자료 출처와 배포 조건](docs/distribution.md)도 확인하세요.

© 2026 BaireDon · [MIT](LICENSE) · [기여 및 AI PR](CONTRIBUTING.md) · [보안](SECURITY.md) · [고지](NOTICE.txt)

[커뮤니티 랭킹](https://yunjingyu.github.io/TruthBenchmark-Results/) · [참여 설정과 공개 범위](docs/community.md) · [시스템 정보 수집 및 공개 안내](docs/system-information.md)
