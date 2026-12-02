# omo-agy

`omo-opencode2`(Oh My OpenAgent / Senpi)의 기본 시스템 프롬프트, 스킬, 서브에이전트, MCP, 훅, 공유 메모리를 **Antigravity CLI (`agy`) 네이티브 플러그인**으로 포팅한 번들입니다.

외부 npm 의존성 없이 **표준 Node.js만으로 동작**하며, `agy plugin validate --strict` 규격을 만족합니다.

## 포함된 구성 요소

| 구성 요소 | 경로 | 내용 |
|---|---|---|
| **모델별 기본 시스템 프롬프트** | `runtime/hooks/session-start.mjs`, `runtime/lib/presets.mjs` | 세션 시작 시 `modelName`에 맞는 Senpi 프리셋(Gemini·Claude·GPT·GLM·DeepSeek·Kimi·Grok 등 34종 + `Gemini 4 Neon`/`auto` 폴백)을 `agy` 툴명으로 치환해 `systemMessage`로 주입 |
| **메인 에이전트 `sisyphus` + 서브에이전트 17개** | `agents/*.md` | `sisyphus`(primary) + 7개 전문 에이전트(`omo-explore`, `omo-librarian`, `omo-plan-consultant`, `omo-plan-reviewer`, `omo-code-reviewer`, `omo-qa-executor`, `omo-gate-reviewer`) + 10개 카테고리 레인(`omo-quick`, `omo-deep-low`, `omo-deep-high`, `omo-unspecified-low`, `omo-unspecified-high`, `omo-ultrabrain`, `omo-visual-engineering`, `omo-writing`, `omo-artistry`, `omo-architect`) |
| **스킬 19개 + `/<스킬>` 슬래시 커맨드** | `skills/*/SKILL.md` | `ultrawork`, `ulw-plan`, `ulw-execute`, `ulw-research`, `hyperplan`, `review-work`, `debugging`, `refactor`, `programming`, `remove-ai-slops`, `git-master`, `ast-grep`, `frontend`, `visual-qa`, `browser`, `ultimate-browsing`, `data-scientist`, `init-deep`, `coding-agent-sessions` (내부 모델 변형 2종은 `prompts/`에 분리) |
| **공통 규칙** | `rules/AGENTS.md` | Exa 우선 웹 리서치 지침, `omo-*` 위임 규칙, LSP/AST-grep 및 메모리 사용 규칙 |
| **내장 MCP 서버 5종** | `mcp_config.json` | `omo-agy_context7`, `omo-agy_grep_app`, `omo-agy_ast_grep`, `omo-agy_lsp`, `omo-agy_memory` (OpenCode 2와 동일한 `~/.omo/memory` git 저장소 공유) |
| **라이프사이클 훅 4종** | `hooks.json`, `runtime/hooks/*.mjs` | • `SessionStart`: 모델별 메인 프롬프트 + `<omo-session-metadata>` + 고정 `<memory>` 블록 주입<br>• `PreInvocation`: `ulw`/`ultrawork` 키워드 감지(최초 전문/재무장 알림, GPT-6 변형 선택), `ulw-plan`·`ulw-research` 포인터, `<memory_notice>`, 편집 후 검사 결과 주입, 세션 중 `/model` 전환 감지<br>• `PostToolUse`: `write_file`/`edit_file` 뒤 주석 검사(`comment-checker`) 및 `lsp-daemon` 진단 실행 후 다음 `PreInvocation` 큐에 적재<br>• `Stop`: `.omo/boulder.json`의 `agy:<conversationId>` 진행 중 계획 자동 이어가기 (최대 8회, 상태 중복 방지) |

## 설치 및 사용

### 1. 검증

```sh
git clone https://github.com/jcwleo/omo-agy.git
cd omo-agy
agy plugin validate --strict "$PWD"
```

### 2. 설치

```sh
agy plugin install "$PWD"
```

설치 확인 및 활성화 상태 확인:

```sh
agy plugin list
```

### 3. 사용

- **기본 세션에서도 자동 적용**: `agy`를 그냥 실행해도 `SessionStart` 훅이 모델별 `omo` 기본 시스템 프롬프트와 `<memory>`를 주입하고, `ulw` 키워드 / `/ulw-plan` / `/review-work` 등 모든 스킬과 MCP가 동작합니다.
- **Sisyphus 에이전트로 실행**:
  ```sh
  agy --agent sisyphus
  ```
  또는 TUI 안에서 `/agents`로 `sisyphus` 선택.
- **스킬 슬래시 커맨드**: `/ultrawork`, `/ulw-plan`, `/ulw-execute`, `/ulw-research`, `/review-work`, `/hyperplan`, `/debugging` 등 19종 모두 사용 가능.

## 환경 변수 토글

필요 시 셸 환경 변수로 개별 기능을 끌 수 있습니다(기본값은 모두 활성화).

| 환경 변수 | 설명 |
|---|---|
| `OMO_AGY_MAIN_PROMPT=0` | `SessionStart`의 모델별 기본 시스템 프롬프트 주입 비활성화 |
| `OMO_AGY_MEMORY=0` | `<memory>` 주입, `<memory_notice>`, `omo-agy_memory` MCP 비활성화 |
| `OMO_AGY_COMMENT_CHECKER=0` | 편집 후 주석 검사 비활성화 |
| `OMO_AGY_COMMENT_CHECKER_DOWNLOAD=1` | 로컬에 `comment-checker` 바이너리가 없을 때 자동 다운로드 허용 |
| `OMO_AGY_LSP_DIAGNOSTICS=0` | 편집 후 LSP 진단 비활성화 |
| `OMO_AGY_ULW_CONTINUATION=0` | `Stop` 훅의 `ulw-execute` 자동 이어가기 비활성화 |
| `OMO_MEMORY_HOME=<경로>` | omo 메모리 저장소 루트 경로 지정 (기본 `~/.omo/memory`) |

## 테스트

```sh
node --test tests/plugin.test.mjs
```
