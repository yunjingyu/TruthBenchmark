# Community rankings

[시스템 정보 수집 및 월드 랭킹 공개 안내](system-information.md) · [System information and public rankings](system-information.md#english)

[Public rankings](https://yunjingyu.github.io/TruthBenchmark-Results/) · [Collector and scoring](https://github.com/yunjingyu/TruthBenchmark-Results)

You can browse rankings without signing in. Select **Just view rankings** to skip the invitation. After a full run, **Continue → Connect GitHub → Submit this run** publishes only the result you review. An optional checkbox enrolls future runs. Earlier runs use the existing historical format and never report your current PC as their hardware.

**Request schedule** appears on the board, in saved runs and on the leaderboard. **Single** sends one question at a time. **Parallel ×4** allows up to four questions from the same run at once. **Independent ×3** starts three separate runs. The active count can fall as the queue drains. Each schedule has its own ranking group and filter. The number of attempts per question is a separate setting.

The model tree groups recognized quantization suffixes under the base model. Distilled models, model versions and named packs keep their labels. File hashes distinguish separate weight files when available. Unrecognized names stay as submitted.

For a local Basalt or Ogre server, the app can match a streaming request to one active slot. It checks the local server identity, model, prompt length, output limit and timing. When needed, the same local service renders and tokenizes the prompt to determine its length. Live slot values are display-only. Prefill stays pending if the server reports prompt time only at completion. Saved scores and leaderboard metrics use the completed response.

1. For automatic submissions open **Projects → Settings → GitHub → World rankings** and save. If necessary the app downloads a checksum-pinned portable GitHub CLI and opens GitHub device sign-in. Only enter the code on github.com/login/device. An existing authorized CLI account is reused.
2. A new full Truth 200 run or separately opted-in Challenge 150 run uses the server model identifier for its public name. When available, the app reads engine settings, primary weight format and actual model files from a matching local server, and matches its GPU to the serving process. A matched manual profile overrides detection. Older opt-ins stay restricted to listed profiles. Metadata that is unavailable, including remote hardware, is not inferred from the client PC.
3. The first file check can take time. The app caches SHA-256 by path, size and modification time. For shards, it hashes the sorted newline-separated digests. File size is the sum of bytes. File bpw includes headers.
4. A public Gist records the session header at launch. Once all items finish, the app submits compressed per-question data and a GitHub issue linking the revision and checksum. A submission receipt is not a ranking guarantee. A stopped run does not submit partial answers. The public start header remains visible. Offline starts are marked for review. Pending submissions retry while the app runs. Turning off cancels queued submissions. Already public copies persist.

Only enable answer sharing if the generated final text can be published. The client omits GPQA answers, separate reasoning fields, prompts, local filenames, endpoints, API keys and raw extra options. Servers can mix private content into final answers. Check your server before opting in.

Select a model to see each run, move the question and attempt selectors, scrub answer text or regrade a shared final answer with the local grader. Select several models to compare. The 40-second replay is a presentation timeline. Per-answer scrubbing uses recorded samples. Missing counts stay blank. Use settings copies the sampling and schedule into the next new Truth 200 setup. Choose the server, model and matching engine options yourself. Check all settings before starting.


## 1.5.3 · Publish or withdraw in one confirmation

Select **Publish** or the world rank beside a saved Truth 200 or Truth Challenge 150 run. With GitHub connected, choose **Confirm** or **Cancel**. Saved settings and scores are read automatically, including the original `max` reasoning effort. No model form is required. Answer text stays private by default. Withdrawing a result leaves the Gist and your local run intact.

## Compare environments

Choose an OS, GPU or engine to see the best run from each model series in that environment. Expand a series to compare variants, hardware, engines and quantization. Each group shows its best result and the number of runs with a measurement for the selected metric. Reversing the list keeps the same winners and ranks.

Use **Save as mine** to keep the selected environment on this device. If you have no saved selection, **My environment** in the app uses the OS and GPU from the latest eligible local measurement in that benchmark. On the website, select the fields manually. These choices are local filters. They never fill missing fields in a submission.

The main score and its configuration come from the same run. Higher accuracy and throughput rank first. Lower latency, time, token use and size rank first. Equal primary scores share a rank. Check model size, quantization, evaluation mode and reasoning settings before attributing a difference to hardware. For speed, also compare draft method, KV format and concurrency.

OS·GPU·엔진을 선택하면 그 조건에 맞는 기록에서 모델 시리즈별 최고 기록을 뽑습니다. 모델을 펼치면 파생판·OS·GPU·엔진·양자화별 최고 기록과 해당 지표를 측정한 건수를 볼 수 있습니다. 표시 순서를 뒤집어도 대표 기록과 순위는 유지됩니다.

**내 환경으로 저장**을 누르면 선택한 조건이 이 기기에 저장됩니다. 저장한 조건이 없으면 앱의 **내 환경**은 해당 벤치의 최근 로컬 측정 기록에 남은 OS와 GPU를 사용합니다. 웹에서는 조건을 직접 고릅니다. 이 선택은 조회에만 사용하며, 과거 기록에 빠진 정보를 채우지 않습니다.

정답률과 처리량은 높은 값이, 지연 시간·소요 시간·토큰 사용량·용량은 낮은 값이 앞섭니다. 동점은 공동 순위입니다. 같은 GPU라도 모델 크기·양자화·평가 모드·추론 설정이 다를 수 있습니다. 속도를 비교할 때는 초안 방식·KV 형식·동시 요청 수도 확인하세요.

## 1.5.2 · Manage published benchmark runs

Select **Publish** beside a completed run to submit it later. Before confirming, review the environment attached to the submission. The project list shows the unfiltered accuracy rank for that pack or the position within the model series.

In a project's **··· → Manage world rankings** menu, connect GitHub to publish or withdraw individual full Truth 200 and Truth Challenge 150 runs. Deleting a project defaults to removing only the local project. To withdraw results too, select the individual submissions. Runs shared with other projects are marked.

Withdrawal closes the selected submission issue. The next rankings refresh reflects the change. Saved answers and the public GitHub Gist remain available. To delete the public original separately, copy its URL and manage it on GitHub. Deleting that Gist prevents restoration of the original submission.

## 1.5.1 · Truth Challenge 150

새 프로젝트와 순위에서 문제집을 먼저 고르고 전체 또는 한 영역을 선택하세요. 툴 호출 40문항, 상황 추론 40문항, 지시 이행 40문항, 코딩 30문항입니다. 모델에 권장량의 2배를 안내하고 4배에서 생성을 제한합니다. 문항별 시간제한은 없습니다.

월드 랭킹은 문제집별 전체 완주 기록에서 영역별 정답률을 계산합니다. 한 영역만 실행한 기록은 개인 순위에서 볼 수 있습니다. 챌린지 자동 등록은 연동 설정에서 따로 켭니다. Truth Performance에서는 모델 카드를 펼쳐 양자화·GPU·엔진별 기록을 비교할 수 있습니다.


## 한국어

벤치 완료나 랭킹 진입 시 **확인 → GitHub 연동하기 → 이 기록 등록하기**로 한 건만 공개할 수 있습니다. 뒤늦게 등록한 기록에는 지금 쓰는 PC 사양을 소급 적용하지 않습니다. 안내를 건너뛰거나 다시 묻지 않도록 설정할 수 있습니다.

**프로젝트 → 설정 → GitHub 로그인 → 월드 랭킹 연동 → 설정 저장**으로 앞으로 시작할 Truth 200 전체 실행을 자동 등록합니다. GitHub CLI가 없으면 검증한 휴대용 버전을 준비합니다. 서버의 모델 ID에서 공개 이름을 가져옵니다. 로컬 서버에서 확인한 실행 GPU, 엔진 설정, 주 양자화 형식, 용량과 해시를 사용하며 알 수 없는 정보는 생략합니다. 수동 프로필은 자동 감지보다 우선합니다. 이전 버전의 연동 범위는 등록된 프로필로 유지됩니다.

참여 시 시작 정보부터 GitHub 계정과 함께 공개됩니다. 최종 답변 공개는 별도 선택입니다. 전송을 끄면 대기 중인 건은 취소되며 기존 공개본은 남습니다. **랭킹**에서 여러 모델을 선택해 재생하거나 공개 답안을 로컬에서 다시 채점할 수 있습니다. 파일 해시와 통계 검사는 실제 하드웨어를 증명하지 않습니다.

## Publish a previous run (Legacy)

Select **Publish** on a completed Truth 200 or Truth Challenge 150 run in Projects. A linked GitHub account goes straight to **Confirm** or **Cancel**. With no connection, select **Connect GitHub** first. Confirming posts the saved model ID, original app version, allowed settings, per-question metrics and answer hashes. Unknown file hashes and quantization details are omitted. This does not enable automatic publication. Select the world rank to withdraw that submission, or the withdrawn entry to restore it if permitted. Withdrawal leaves the public Gist intact.

Answer sharing remains off by default. To include final answers, open **Settings → Saved runs and answer sharing**, select the run, enable **Include final answers**, review the text and confirm. The app matches the original answer hashes, keeps its scores and attaches text to the same public Gist. Empty responses, GPQA answers, reasoning, local labels and file paths are excluded. Public revisions may persist. Legacy reports have no verified start time and are grouped separately. Missing totals are displayed as a dash.

## Throughput
Total output and total input divide generated and processed prompt tokens respectively by elapsed benchmark seconds, including overlapping requests, waiting and grading. Processed prompt counts use server counts when available or input tokens less reported cache hits. Missing duration or incomplete token counts leave the corresponding rate unranked. Decode and prefill use accumulated request times. Prefill excludes cached requests. The ranking uses the rate from the selected run.

## Model accuracy
The accuracy ranking uses the single best matching run in each model series. Expand a series and select **All runs** to see an additional mean accuracy for each variant. This average uses the matching runs at the highest known primary weight width for that variant, including formats with different BPW values at the same width. It does not affect rank.

## Repetition
A stream stops on an exact repeating suffix within reasoning or answer text (at least six cycles and 768 UTF-8 bytes, 4096 bytes for short or nonverbal units). A repeat is a failed attempt, separate from length limits and user cancellation. Interrupted streams may lack token totals and are not extrapolated. Older scores are unchanged.

## 1.4.13

Truth 200 and Truth Performance share the ranking browser. The default Performance view shows each model’s best result for the selected metric. Select individual runs for side-by-side metrics. Missing measurements are unranked.

The Windows model picker reads local inference process names and listening ports, then requests /v1/models on loopback without credentials. Manual entry remains available. Saved server addresses and model IDs are shared across projects on this PC. You can opt in to store an API key in the operating system’s key store for a specific profile and server address. The profile list stores only a flag. Deleting the profile also removes its saved key. Only incomplete runs owned by the current project can resume. Opening the run library creates a read-only comparison.

## Truth Performance · 랭킹 등록

성능 측정 목록이나 단일 결과에서 **랭킹 등록 → 확인**을 누릅니다. GitHub가 연결되지 않았다면 먼저 연결합니다. 선택한 기록의 성능 수치, 장비, 엔진, 실행 설정이 GitHub 계정과 함께 공개됩니다. 답변, 추론 원문, 키와 파일 경로는 제외됩니다.

- **등록 불가** 또는 **완료 후 등록**에 마우스를 올리면 이유를 확인할 수 있습니다. 공식 기본 설정에서 선택한 항목을 모두 완료해야 합니다. Real Chat을 포함했다면 5,000자 이상이어야 합니다.
- **집계 중**에는 공개 순위표를 1분마다 확인합니다. **월드 #**는 평균 디코드 기준 모델별 최고 기록 순위입니다. 같은 시리즈의 나머지 기록은 **모델 내 #**로 구분합니다. 평균 디코드가 없는 공개 기록은 **등록 완료**로 표시됩니다.
- 순위 버튼에서 **확인**하면 해당 결과만 월드 랭킹에서 내립니다. PC의 측정 기록은 유지됩니다. GitHub 이력에는 공개본이 남을 수 있습니다.

## Publish a Truth Performance measurement

Select **Publish → Confirm** on a measurement in the list or on its single-result screen. Connect GitHub first if prompted. Only the selected run’s metrics, hardware, engine and settings are shared with your account name. Answers, reasoning text, keys and paths are excluded.

Complete all selected tasks using the official defaults. Real Chat requires at least 5,000 characters when included. Hover over a disabled button for the reason. **World #** ranks the best mean decode score per model. **In model #** gives the rank within the same model series. Measurements without a mean decode score show **Published**. Select the rank and confirm to withdraw the result while keeping the local copy. GitHub history may retain previous versions.
