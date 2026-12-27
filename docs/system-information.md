# 시스템 정보 수집 및 월드 랭킹 공개 안내

[English](#english) · [월드 랭킹](https://yunjingyu.github.io/TruthBenchmark-Results/) · [등록 및 내리기](community.md)

**랭킹에 등록한 기록은 GitHub 계정과 함께 인터넷에 공개됩니다.** 누구나 로그인 없이 열람하고 복사할 수 있습니다. 공개 목적은 같은 모델을 서로 다른 장비와 설정에서 실행한 결과를 비교하고, 문항별 결과가 순위에 반영된 근거를 확인하는 것입니다.

**개인 벤치마크는 등록 없이 이용할 수 있습니다.** GitHub 로그인만으로 저장된 기록 전체가 올라가지는 않습니다. 시스템 사양도 계정이나 다른 공개 정보와 결합하면 개인이나 조직을 알아보는 단서가 될 수 있습니다. 이 안내는 월드 랭킹을 위한 처리 범위를 설명합니다.

운영자 BaireDon은 랭킹 게시와 검증에 필요한 항목을 정해 그 범위로 처리를 제한합니다. 공개 선택을 존중하고, 정보 보호를 위해 제출 항목을 제한하며, 정정과 철회 요청을 처리합니다.

## 공개 시점과 선택

| 선택 | GitHub에 공개되는 시점과 내용 |
| --- | --- |
| 등록하지 않음 | 벤치 결과와 시스템 정보를 월드 랭킹에 보내지 않습니다. |
| Truth 200 · Challenge 150 완료 후 등록 | 선택한 한 건을 확인하면 공개 Gist와 제출 이슈가 생성됩니다. 실행 당시 저장된 값만 사용합니다. 과거 기록의 빈칸을 현재 PC 사양으로 채우지 않습니다. |
| 문제풀이 자동 등록 | 사용자가 연동을 켠 뒤 대상 전체 실행을 시작하면 계정, 모델, 설정과 공개 대상 환경 정보가 공개 Gist에 먼저 올라갑니다. 완주하면 문항별 결과와 제출 이슈가 추가됩니다. 중단해도 시작 Gist는 남을 수 있습니다. 오프라인 등으로 대기 중인 전송은 연결 후 재시도할 수 있습니다. Challenge 150은 별도로 켭니다. |
| Truth Performance | 선택한 측정을 등록하면 공개 GitHub 이슈에 성능 요약이 게시됩니다. Real Chat 답변은 올리지 않습니다. |

**시스템 정보는 등록할 때 기본 공개입니다.** 1.5.9부터 설정에서 **랭킹 등록 시 시스템 정보 비공개**를 체크하고 저장하면 새 등록에서 아래 표의 시스템 정보가 빠집니다. 이 옵션을 켜면 대기 중인 자동 등록이 취소됩니다. 기존 게시물이나 이미 전송된 내용은 바뀌지 않습니다. 복원하면 원래 공개 내용이 다시 표시됩니다. **1.5.8 등 이 옵션이 없는 버전에서는 시스템 정보 공개를 원하지 않으면 연동을 끄고 등록하지 마세요.** 시스템 정보를 숨겨도 제출자, 모델, 추론 설정과 결과는 공개됩니다.

1.5.9부터 새 문제풀이를 시작하면 자동 등록 여부와 관계없이 확인된 환경을 해당 실행과 함께 PC에 저장합니다. 이 단계만으로 랭킹에 전송하지 않습니다. 기기에서 실행 기록을 제거하면 함께 저장한 환경도 제거됩니다. 내보내는 .truth 파일에는 이 환경 정보를 포함하지 않습니다. 서버가 명시한 추론 적용값은 응답 통계로 기록될 수 있습니다.

## 공개 항목

각 실행에서 확인할 수 있는 항목만 사용합니다. 문제집과 성능 측정에 따라 항목이 다릅니다.

| 구분 | 공개될 수 있는 값 |
| --- | --- |
| 계정과 제출 | GitHub 사용자명과 공개 계정 ID, 제출 번호와 시점, 측정일, 실행 식별값, Gist 주소·버전·검증값, 참조한 제출 번호 |
| 모델 | 공개 모델명, 주 양자화 형식, 구조, 파라미터 수, 크기, bpw, 모델 파일의 SHA-256과 분할 수 |
| 시스템 정보 | GPU 모델·개수·VRAM, 드라이버, CPU 모델, RAM 용량·전송률, OS, CUDA, 엔진 이름·버전·커밋·실행 파일 크기와 해시, KV 캐시 형식, 문맥 길이, 슬롯 수, MTP·DFlash 등 초안 설정 |
| 실행 조건 | 앱과 채점기 버전, 문제집, 평가 방식, 반복·동시 요청 수, 토큰 한도, 시드, 샘플링, 스트리밍, 명시적으로 요청한 추론 강도와 생각 모드 |
| 문제풀이 결과 | 문항·시도 번호, 채점과 종료 상태, 정답률, 최종 답변 해시, 토큰 수와 시간별 진행 표본, 추론 토큰 수, 처리 시간·속도, 캐시 및 초안 통계 |
| 성능 결과 | 작업별 속도, 첫 토큰 지연, 처리량, 초안 수락률, 생성 토큰 수와 글자 수 등 |
| 별도 선택 | 문제풀이 최종 답변은 기본 비공개입니다. 사용자가 공유를 켠 경우 허용된 문항의 최종 답변과 재생 정보가 포함될 수 있습니다. Truth 200의 GPQA 답변과 별도 추론 필드는 제외합니다. |

## 기기에서 확인하는 정보와 공개하지 않는 정보

- 앱은 선택한 OpenAI 호환 서버가 제공하는 모델 정보와 실행 요청 설정을 사용합니다. 지원되는 로컬 서버에서는 해당 포트의 서버 프로세스와 실행 옵션, GPU 사용 관계 및 장비 정보를 대조할 수 있습니다. 사용자가 지정한 공개 프로필이 적용될 수 있습니다. 원격 서버의 장비를 클라이언트 PC 사양으로 추정하지 않습니다. 요청값이 서버가 실제 적용한 값과 다를 수 있습니다.
- macOS에서는 로컬 모델 서버를 확인할 때 같은 사용자 계정의 수신 포트와 해당 프로세스를 대조합니다. Apple Silicon은 통합 메모리로 표시합니다. 원격 모델 서버에 접속한 Mac의 장비 정보는 원격 서버의 사양으로 자동 등록하지 않습니다.

- 프로세스 ID, GPU UUID, 포트, 실행 인수와 파일 경로는 장비 연결이나 파일 확인에 로컬에서 쓰일 수 있습니다. **이 값의 원문, 서버 주소, API 키, 로그인 토큰, 모델 파일 내용, 문제 프롬프트, 분리된 추론 원문은 랭킹 제출 항목에서 제외합니다.** 해시는 파일이나 답변의 일치 여부를 대조하는 값이며 익명성을 보장하지 않습니다.
- 랭킹을 위해 주소록, 브라우저 방문 기록, 개인 문서 내용이나 기기 일련번호를 요구하지 않습니다. 비공개 설정은 랭킹 전송 범위에 적용되며 기기 안의 측정 기록은 유지됩니다.
- 모델 별칭이나 공개 프로필에 실명·내부 프로젝트명 등을 넣지 마세요. 서버가 최종 답변에 민감한 정보나 추론을 섞을 수 있습니다. 안전하게 공개할 수 없는 답변은 공유하지 마세요.
- 벤치 실행 시 선택한 추론 서버로 보내는 요청, 문제집 다운로드, 업데이트 확인과 GitHub 로그인은 랭킹 등록과 별개입니다. 원격 서버 사용 시 해당 운영자의 처리 방침도 확인하세요.

## 보관, 철회와 문의

공개 자료는 GitHub의 Gist·이슈에 게시되고 GitHub Actions가 집계해 GitHub Pages 순위표에 반영합니다. GitHub는 미국 등 여러 국가에서 정보를 처리할 수 있습니다. [GitHub 개인정보 처리방침](https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement)

1. **앞으로의 자동 등록 중지**는 설정에서 월드 랭킹 연동을 끄고 저장하세요. 대기 중인 자동 등록이 취소됩니다. 이미 공개된 기록은 별도로 내리세요.
2. **기존 순위 철회**는 언제든 앱에서 해당 기록의 순위를 눌러 내리기를 확인하세요. 다음 집계에서 순위표에서 빠집니다. 로컬 기록 삭제만으로는 공개가 철회되지 않습니다.
3. **원본 관리**는 별도입니다. 제출에는 자동 만료일이 없습니다. 문제풀이 이슈를 닫아도 [공개 Gist](https://gist.github.com/)는 남습니다. 시작 Gist까지 포함해 본인 계정에서 따로 삭제할 수 있습니다. 일반 성능 제출은 내릴 때 이슈를 닫고 본문을 철회 표시로 바꿉니다. 이슈 이력, 검색 캐시, 포크 및 제3자가 저장한 사본까지 회수할 수는 없습니다. [Gist 공개 범위와 복제](https://docs.github.com/en/get-started/writing-on-github/editing-and-sharing-content-with-gists/creating-gists)
4. **정정·삭제·이용 문의**는 운영자 [BaireDon (@yunjingyu)](https://github.com/yunjingyu)에게 [문의 이슈](https://github.com/yunjingyu/TruthBenchmark/issues/new)로 요청하세요. 이슈도 공개됩니다. 공개된 제출 번호와 요청 종류만 적고, 비공개 상담이 필요하면 연락 방법만 요청하세요. 비밀 정보나 증빙 서류를 게시하지 마세요.

## 제3자의 이용

공개 수치를 비교하거나 인용할 때는 원본 링크와 측정 조건을 함께 밝혀 주세요. 랭킹 등록은 제출자가 광고, 개인 식별, 연락처 수집 또는 계정별 프로파일링에 동의했다는 뜻이 아닙니다. 개인·기업의 계정 단위 대량 수집, 상업 데이터베이스 구축 또는 재판매를 계획한다면 먼저 운영자에게 문의하세요. 운영자는 제출자를 대신해 개인정보 이용을 허락할 수 없습니다. [GitHub 이용약관](https://docs.github.com/en/site-policy/github-terms/github-terms-of-service)과 관계 법령, 원저작자의 권리를 준수해야 합니다.

<a id="english"></a>

## System information and public world rankings

**Publishing a run makes it available on the internet under your GitHub account.** Anyone can read and copy it. The purpose is to compare model behavior under documented conditions and check how reported results contribute to rankings. Device details combined with an account may identify a person or organization.

BaireDon maintains the rankings, limits submissions to designated fields for publication and verification, respects sharing choices and handles correction and withdrawal requests.

You can benchmark without publishing. Signing in alone does not publish your history. A saved benchmark is posted only on confirmation, using the recorded settings. With auto-submit enabled, a full run posts a public Gist at the start and adds results and an issue on completion. A cancelled run can leave its start Gist online. Pending submissions may retry when online. Challenge 150 has a separate opt-in. Truth Performance posts the selected summary in a public issue on confirmation.

**System information is shared by default when publishing.** From 1.5.9, check **Hide system information in ranking submissions** in Settings and save to exclude system details from new submissions. Enabling this option cancels pending auto-submissions. Restoring a submission restores its original public data. On versions without this option, including 1.5.8, disable auto-submit and do not publish if you want to withhold system details.

Starting with 1.5.9, new benchmarks save detected environment details with the run locally even when auto-submit is off. This alone does not publish a run. Removing the local run removes the snapshot. The .truth export excludes that snapshot. Response metrics may include explicitly reported effective reasoning settings.

| Scope | Fields when available |
| --- | --- |
| Public identification | GitHub login and public account ID, submission ID and date, run identifiers, Gist and revision links, checksums, referenced submission |
| Model and conditions | Model name, architecture, weight format, parameter count, size, bpw, file hash and part count. App, grader, question pack, repetitions, concurrency, token limits, sampling, seed, streaming, requested reasoning effort and thinking mode |
| System details | GPU count and model, VRAM, driver, CPU, RAM capacity and rate, OS, CUDA, engine name and version, build, executable size and hash, KV cache, context, slots and draft settings |
| Results | Per-attempt verdicts, accuracy, completion status, answer hashes, token counts including reasoning tokens, progress samples, timings, throughput, cache and draft statistics, performance task metrics and character counts |
| Optional text | Final answers are private by default. Explicit sharing may include eligible benchmark answers and replay data. Truth 200 GPQA answers, separate reasoning text and Performance chat text are excluded. Check for sensitive text mixed into final answers or model aliases. |

On macOS, local discovery checks listeners and server processes owned by the current user. Apple Silicon is shown with unified memory. The app does not automatically attribute the client Mac’s hardware to a remote model server.

The app uses OpenAI-compatible server metadata, the request settings and, when applicable, a matching local inference process or a user-provided profile. Requested options may differ from effective server settings. The app does not substitute client hardware for a remote server. Process IDs, GPU UUIDs, ports, command lines and paths can be used locally for matching. The ranking payload excludes these raw values, server addresses, credentials, model file contents, question prompts and separate reasoning text. Hashes do not guarantee anonymity. Contacts, browsing history, personal documents and device serial numbers are not required for rankings. Inference requests, downloads, updates and GitHub sign-in are separate network activities.

GitHub hosts the submissions. Actions builds the index and Pages displays it. GitHub may process information in the US and other countries. See the [GitHub Privacy Statement](https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement).

- Disable auto-submit and save to cancel pending automatic submissions. Withdraw individual results at any time from their rank buttons. They leave the leaderboard on the next refresh. Local deletion alone does not withdraw them.
- Submissions have no automatic expiry. Closing a benchmark issue leaves the [public Gist](https://gist.github.com/) online. Delete it separately in your account, including any start-only Gists. Ordinary Performance withdrawal closes the issue and replaces its body. History, forks, caches and copies may persist.
- For corrections, removal or reuse questions, contact [BaireDon (@yunjingyu)](https://github.com/yunjingyu/TruthBenchmark/issues/new). Issues are public. Include only a public submission number and request type or ask for a private contact method.
- Cite the original run and conditions. Publication does not imply consent to advertising, identification, contact harvesting or profiling. Please contact the maintainer before account-level bulk collection, commercial database construction or resale. The maintainer cannot authorize personal data use on a contributor’s behalf. Respect applicable law, third-party rights and [GitHub’s terms](https://docs.github.com/en/site-policy/github-terms/github-terms-of-service).
