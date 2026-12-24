# SyncDev Roadmap

데일리 노트의 task를 모아 보는 백로그 플러그인(Kanban + Calendar, 새 task에 생성일 자동 기록). 브랜치: `syncdev`

## 핵심 원칙

- **최대한 간단하게**: 필요한 기능만, 새 설정·저장 형식·의존성은 꼭 필요할 때만 추가
- **Obsidian 내장 기능 우선**: 직접 만들기 전에 코어 기능(Daily notes, Canvas, 태그, 폴더, 블록 링크, Bases 등)과 공개 API로 해결할 수 있는지 먼저 확인
- task의 원본은 마크다운 체크박스, 플러그인은 인덱스와 뷰만 담당
- 날짜 표기는 Tasks 플러그인과 호환: `➕` 생성일, `⏳` 예정일(+시간), `📅` 마감일, `✅` 완료일(설정으로 선택, 기본 켬)
- task는 **데일리 노트**에 작성 (코어 Daily notes 설정을 따르고, 플러그인 설정으로 덮어쓰기 가능)
- 다른 플러그인 코드를 복사하지 않고 Obsidian API로 직접 구현

## 진행 상황

| 단계 | 내용 | 상태 |
|---|---|---|
| 1 | parser, TaskIndex, TaskWriter, Backlog 뷰 | ✅ 완료 |
| 1.1 | Backlog를 메인 영역 전용 탭으로 열기 | ✅ 완료 |
| 1.2 | Backlog를 Todo / In progress / Done 보드로, 드래그로 상태 변경 (3.5에서 Todo / Today / Done으로 변경) | ✅ 완료 |
| 2 | Calendar 뷰 (월간 그리드, 날짜별 task 개수, 날짜 클릭 시 그날 task) | ✅ 완료 |
| 2.1 | 하나의 SyncDev 뷰에 Kanban / Calendar / Roadmap 탭 (3.7에서 Roadmap 제거) | ✅ 완료 |
| 2.2 | 프로젝트(폴더 + 태그), 공용 프로젝트 필터, Roadmap 탭 | ❌ 제거 (3.7) |
| 3 | 이벤트 스토밍(Canvas) 연동: 템플릿, 카드 분류·집계, 카드 → task | ❌ 제거 (3.7) |
| 3.1 | 프로젝트 허브(`SyncDev/index.md`)와 공용 프로젝트 메뉴 | ❌ 제거 (3.7) |
| 3.2 | 프로젝트 메뉴에 이름 변경·삭제 추가 | ❌ 제거 (3.7) |
| 3.3 | task 우클릭 "Assign to project…" (백로그 → 프로젝트) | ❌ 제거 (3.7) |
| 3.4 | task 상태 변경 기록(월별 로그 파일) | ❌ 제거 (3.9) |
| 3.5 | In progress 제거 → Todo / Today / Done 보드 | ✅ 완료 |
| 3.6 | 완료 날짜 표기 선택화, 상태 로그 표 형식 | ✅ 완료 |
| 3.7 | 단순화: 프로젝트·DDD(이벤트 스토밍) 기능 제거, 백로그 추적만 유지 | ✅ 완료 |
| 3.8 | 상태 로그 폴더를 설정으로(기본 `SyncDev/logs`, 비우면 끔) | ❌ 제거 (3.9) |
| 3.9 | 상태 로그·Exclude folders 제거, 노트에 직접 쓴 새 task에 `➕ 생성일` 자동 추가 | ✅ 완료 |
| 3.10 | Include folders에 쓴 새 task를 오늘 데일리 노트에 블록 임베드 | ✅ 완료 |
| 3.11 | Kanban을 Todo / Done 두 열로(Today 제거), 툴바에 폴더 필터 | ✅ 완료 |
| 3.12 | 노트에서 직접 체크해도 `✅ 완료일` 추가(해제하면 제거), "Add done date" 기본 켬 | ✅ 완료 |
| 3.13 | 중첩 task: 하위 task 진행률 표시, 하위가 모두 완료되면 상위 완료, 상위를 바꾸면 하위도 함께 | ✅ 완료 |
| 4 | Timeline 뷰 + Backlog → Timeline 드래그로 `⏳ 날짜 시간` 기록 | 보류 (구체화할 때 구현) |
| 5 | 마감 지난 task 강조 강화, 단축키, 설정 검색 API(`getSettingDefinitions`) | 예정 |
| 6 | Obsidian Bases 연동: 프로젝트 index.md에 진행 상황 속성 기록 | ❌ 제거 (프로젝트 기능과 함께) |
| 7 | Kanban 필터에 태그도 입력 (`projects/a, #syncdev`) | ✅ 완료 |
| 8 | Calendar 날짜 칸 Cmd(Ctrl)+클릭·더블클릭으로 그날 데일리 노트 열기 (일반 클릭은 지금처럼 날짜 선택) | ✅ 완료 |
| 9 | Calendar를 오른쪽 사이드바에 표시 (메인 탭과 별도, 좁은 폭에 맞춘 레이아웃) | ✅ 완료 |
| 10 | 고급 정렬: 엑셀처럼 여러 기준을 우선순위대로 (예: 생성일 ↓ → 이름 A-Z) | 예정 |
| 11 | 외부 폴더 연결: vault 밖 폴더를 vault 안에서 함께 보고 편집 (VS Code multi-root workspace처럼) | 아이디어 |

### 1단계에 들어간 것

- `core/parser.ts`: task 줄 파싱, 체크 토글 (`✅ 날짜` 추가/제거)
- `core/taskIndex.ts`: `metadataCache` changed / vault delete·rename 이벤트로 파일 단위 증분 갱신, 폴더 포함/제외 필터
- `core/taskWriter.ts`: `vault.process`로 해당 줄만 수정, 인덱싱 후 줄이 바뀌었으면 쓰기 거부
- `core/dailyNotes.ts`: 코어 Daily notes 설정(폴더, 형식, 템플릿) 읽기, 데일리 노트 판별·생성
- `views/backlogView.ts`: 미완료 task 평평한 목록, 최신순/오래된순, Dated 토글, 출처 클릭 시 해당 줄로 이동, 오늘 노트에 task 추가 입력
- `views/addTaskModal.ts`: "Add task to today" 명령
- 정렬 기준: `➕` → 데일리 노트 날짜 → 파일 생성일

### 1.2단계에 들어간 것

- 상태는 체크박스 문자로 저장 (Tasks 플러그인 호환): `[ ]` Todo, `[/]` In progress, `[x]` Done. 그 외 문자(`-` 등)는 Done으로 취급
- `parser.setTaskStatus`: 상태 변경 시 Done이면 `✅ 오늘` 추가, 아니면 `✅` 제거
- `views/taskRow.ts`: task 행 렌더링을 분리, HTML5 drag and drop + 우클릭(모바일 길게 누르기) "Move to …" 메뉴
- Done 열은 완료일 최신순으로 최근 30개만 표시 (헤더 숫자는 전체 개수)
- 툴바 "Done" 토글(설정 "Show done column"과 동일 값, 저장됨)로 Done 열 숨기기. 보드·열 스크롤바는 4px
- 컬럼 안 순서 변경(수동 정렬)은 없음. 순서는 정렬 기준(생성일)으로만 결정
- 렌더마다 전용 `Component`를 만들어 이전 보드의 마크다운 자식 컴포넌트를 해제

### 2단계에 들어간 것

- `views/calendarView.ts`: 메인 영역 탭, 6주 고정 월간 그리드(locale 주 시작일), 이전/다음/Today
- task가 놓이는 날짜: 완료 task는 `✅` 날짜, 미완료는 `⏳` → `📅` → 데일리 노트 날짜 순
- 칸마다 미완료 개수 배지 + 완료 `✓N` 배지, 다른 달 날짜 클릭 시 그 달로 이동
- 아래 패널: 선택한 날짜의 task(미완료 먼저), 그날 데일리 노트 열기, 그날 데일리 노트에 task 추가
- `TaskWriter.addToToday` → `addToDaily(text, date)`로 일반화, `openTask`를 taskRow로 공유
- 명령 `open-calendar`, 리본 아이콘 추가

### 2.1단계에 들어간 것

- `views/syncdevView.ts`: 메인 영역 탭 하나(`syncdev` view type), 위쪽 탭 바로 패널 전환. 선택한 탭은 view state로 workspace에 저장
- Backlog/Calendar 뷰를 `Component` 기반 패널(`kanbanPanel.ts`, `calendarPanel.ts`)로 전환, 탭 전환 시 이전 패널 unload
- 정렬 함수는 `core/sort.ts`로 이동
- 리본 아이콘 하나(Open SyncDev), 명령 ID `open-backlog`/`open-calendar` 유지(이름만 Open kanban)
- 이전 view type(`syncdev-backlog`, `syncdev-calendar`)으로 저장된 탭은 열리지 않으니 닫고 다시 열기

### 3.4단계에 들어간 것

- 목적: 기록 보관. 방식: 볼트 안 월별 로그 `SyncDev/log/YYYY-MM.md`에 덧붙이기만 함
  - 형식: 3.6에서 표로 변경
- 감지: 노트가 다시 인덱싱될 때 이전/이후 task를 비교(`core/statusDiff.ts`). 블록 id로 먼저 짝짓고, 없으면 파일 안에서 내용이 유일하게 같은 task끼리. SyncDev 화면 변경과 노트에서 직접 체크한 변경을 같은 경로로 잡음. 내용이 같은 task가 여럿이면 기록하지 않음
- SyncDev 화면에서 상태를 바꾸면 그 줄에 `^sd-` 블록 id를 함께 붙임. 노트에서 직접 바꾼 경우에는 편집 중인 줄을 건드리지 않으려고 붙이지 않음(로그는 노트 링크 + 내용)
- 버그 수정: 블록 id가 있는 task를 완료하면 `✅ 날짜`가 블록 id 뒤에 붙어 블록 링크가 깨지던 문제. 블록 id를 항상 줄 끝에 유지

### 3.5단계에 들어간 것

- 체크박스는 `[ ]` / `[x]` 두 상태만 사용. `[/]`(Tasks 플러그인의 진행 중)는 기본 Obsidian에서 체크된 것처럼 보여서 제외. 기존 `[/]`는 미완료로 읽고, 다음 변경 때 `[ ]`로 바뀜
- 보드 열(`core/board.ts`): Today = 미완료 + `⏳` 오늘 이하(지난 예정일은 이월), Todo = 그 외 미완료, Done = 완료
- 이동(`TaskWriter.moveTo`, 한 번의 쓰기): Today로 → `⏳ 오늘`, Todo로 → `⏳` 제거, Done으로 → 체크(`⏳` 유지)
- Dated 필터는 Todo 열에만 적용(Today·Done에서 예정일 있는 task가 사라지지 않게)

### 3.6단계에 들어간 것

- 완료 시 `✅ 날짜`를 기본으로 붙이지 않음(설정 "Add done date", 기본 꺼짐). 기존 `✅`는 읽고, 다시 열면 제거. 완료 시점은 상태 로그에 남음
  - 영향: ✅ 없는 완료 task는 Calendar에서 예정일/마감일/데일리 노트 날짜에 놓임. Done 열은 ✅가 없으면 생성일 기준으로 정렬
- 상태 로그를 표로 기록: `| updatedAt | taskId | content | status |`(3.7에서 project 열 제거). 파일 끝이 표가 아니면 헤더부터 새로 시작, 셀 안의 `|`는 `\|`로 이스케이프

### 3.7단계: 단순화

- 프로젝트 관리와 DDD(이벤트 스토밍) 기능은 일단 빼고, 데일리 노트 task의 백로그 추적만 남김
- 제거: 프로젝트(폴더·태그·필터·허브 노트·메뉴·Assign to project), Roadmap 탭, 이벤트 스토밍 Canvas 연동, 관련 설정·스타일
- 유지: Kanban(Todo / Today / Done) + Calendar 탭, 툴바 필터(Dated, Done, 정렬)와 설정의 폴더 포함·제외, 상태 변경 로그(`SyncDev/log/YYYY-MM.md`, 3.8에서 폴더 설정화)
- 이후 아이디어(7): 프로젝트 대신 todo에 폴더 경로를 태그로 붙여 묶어 보기. 제거한 태그 파싱·필터 코드(`ad5cb7b`)를 참고할 수 있음
- 제거한 코드는 `ad5cb7b` 커밋에 남아 있으니 다시 필요하면 거기서 가져오기. 볼트에 이미 만든 `SyncDev/projects/`, 캔버스, 허브 노트는 그대로 둠

### 3.8단계에 들어간 것

- 설정 "Log folder"(`logFolder`, 기본 `SyncDev/logs`). 비우면 상태 로그를 기록하지 않음
- 숨김 저장(점 폴더 `.syncdev/`, 플러그인 폴더, `data.json`)은 채택 안 함: Obsidian이 인덱싱하지 않아 블록 링크·열람·이름 변경 추적이 깨지고, Obsidian Sync에서도 빠질 수 있음. 로그는 사람이 읽는 기록이라 보이는 폴더 유지
- 그래프·검색에서 숨기려면 코어 **Files and links → Excluded files**에 추가하도록 설정 설명에 안내(플러그인이 코어 설정을 바꾸지 않음)
- 로그 폴더는 task 인덱스 범위에서 자동 제외
- 기본값을 `syncdev/logs`가 아닌 `SyncDev/logs`로: macOS처럼 대소문자를 구분하지 않는 파일 시스템에서 기존 `SyncDev/`와 충돌하지 않게
- 기존 `SyncDev/log/` 파일은 자동 이동하지 않음. 필요하면 직접 옮기기

### 3.9단계에 들어간 것

- 상태 로그(`statusLog.ts`, `statusDiff.ts`)와 `^sd-` 블록 id 자동 추가, 설정 "Log folder"·"Exclude folders" 제거. 실제로 로그 파일이 생기지 않았고, 기록보다 생성일 표기가 필요해서
- 인덱스 범위: Include folders(비우면 볼트 전체) + 데일리 노트(폴더와 상관없이 항상 포함)
- `core/createdStamper.ts`: 노트가 다시 인덱싱될 때 이전보다 늘어난 task(내용 기준) 중 `➕`가 없는 것에 `➕ 오늘` 추가. 설정 "Add created date"를 따름
  - 커서가 있는 줄은 입력 중이라 건너뛰고, 다음 편집이나 다른 창으로 이동할 때 추가
  - 노트가 열려 있으면 에디터로(저장 안 된 입력 보존, Ctrl+Z로 취소 가능), 아니면 `vault.process`로 기록
  - 기존 task에는 붙이지 않음. 다른 기기에서 동기화된 새 task는 받은 날짜로 붙음
- 기존 `SyncDev/logs`(또는 `SyncDev/log`) 파일은 건드리지 않음

### 3.10단계에 들어간 것

- 데일리 노트가 아닌 노트(Include folders)에 새 task를 쓰면 줄 끝에 `^sd-` 블록 id를 붙이고, 오늘 데일리 노트 끝에 `![[노트#^sd-…]]` 임베드 추가(앞에 `- `를 붙이면 빈 글머리표 + 임베드로 보여서 뺌). 설정 "Embed new tasks in daily note"(기본 켬)
- 하위 task는 상위 task가 같은 데일리 노트에 임베드돼 있으면(또는 함께 추가되면) 따로 임베드하지 않음: 상위 임베드가 하위 task까지 보여 주기 때문. 상위가 다른 날짜 노트에만 있으면 임베드함
- 복사 대신 임베드: 체크박스 원본이 하나라 Kanban에 중복되지 않음(임베드 줄은 task가 아님)
- 새 task 판별 보강: 내용으로 먼저 짝짓고, 남은 task가 같은 줄의 기존 task를 고친 것이면 새 task로 보지 않음(입력 중이던 task는 예외). 기존 task 내용을 고쳐도 ➕·임베드가 붙지 않음
- `➕`가 이미 있는 task(붙여 넣기, Add task)는 건너뜀
- 깨진 임베드 정리(`core/embedCleaner.ts`): 임베드된 task가 지워지면(줄 삭제·노트 삭제) 데일리 노트의 임베드 줄도 삭제, 다른 노트로 옮겨졌으면 임베드를 그 노트로 다시 연결. 지운 임베드는 세션 동안 기억해서 실행 취소나 다른 노트에 붙여 넣기로 task가 돌아오면 원래 줄에 복구. 플러그인 시작 때와 Obsidian이 재인덱싱을 마칠 때마다(`resolved`) 데일리 노트 전체를 다시 훑어, Obsidian 밖에서 옮기거나 지운 경우도 정리(아직 인덱싱 안 된 노트가 있으면 삭제는 미룸). 수동 실행은 명령 "Fix broken task embeds in daily notes"
- task의 경로를 누르면 그 노트가 이미 열린 탭이 있을 때 새 탭 대신 그 탭으로 이동
- 데일리 노트에서 다른 노트로 옮긴 task(잘라내기→붙여 넣기)는 `➕`가 있어도 블록 id를 붙이고, 원래 데일리 노트의 빠진 자리에 임베드(오늘 데일리가 아니라 출신 데일리). `➕`가 없으면 그 데일리 날짜로 붙임. 붙여 넣기를 먼저 해도 처리. 잘라낸 뒤 10분 안에 붙여 넣어야 이동으로 봄(`createdStamper.ts`의 `leftDaily`/`arrived`)
- Calendar의 "Open daily note"(더블클릭 포함)도 그 노트가 열린 탭이 있으면 그 탭으로 이동(`openInExistingTab`). 분할·새 창 열기는 그대로

### 3.11단계에 들어간 것

- Today 열 제거: 열은 체크박스 상태만 따름(`core/board.ts`). `TaskWriter.moveTo`와 `setScheduled` 제거, 이동은 `setStatus`로. 기존 `⏳`는 읽기만 하고 건드리지 않음
- Dated 필터: 미래(`⏳`/`📅`가 오늘 이후) task만 Todo에서 숨김. 오늘 이하로 잡힌 task는 Today 열이 없어져도 Todo에 보임
- Calendar: 날짜가 `➕`뿐인 task(데일리 노트 밖)도 생성일 칸에 놓음. 놓는 순서 `✅`(완료) → `⏳` → `📅` → 데일리 노트 날짜 → `➕`
- 툴바 폴더 필터(정렬 옆): 경로를 입력, `,`로 여러 폴더(`projects, work/a`). 하위 폴더까지 포함, 비우면 전체. 입력값은 설정(`folderFilter`)에 저장

### 3.12단계에 들어간 것

- `core/doneStamper.ts`: 노트가 다시 인덱싱될 때 같은 줄·같은 내용의 task가 미완료 → 완료로 바뀌었고 `✅`가 없으면 `✅ 오늘` 추가, 완료 → 미완료인데 `✅`가 남아 있으면 제거. SyncDev 화면에서 바꾼 경우는 이미 날짜가 붙어 있어 건너뜀
- 노트가 열려 있으면 에디터로 바뀐 부분만 교체(커서 위치 유지, Ctrl+Z 가능), 아니면 `vault.process`
- "Add done date" 기본값을 켬으로 변경(3.6의 기본 꺼짐을 되돌림). 날짜만 기록(Tasks 플러그인 형식 `✅ YYYY-MM-DD`)

### 3.13단계에 들어간 것

- 계층: `metadataCache.listItems`의 `parent`로 가장 가까운 상위 task(`Task.parentLine`)를 찾음. 사이의 일반 글머리표는 건너뜀
- 진행률(`Task.progress`): 하위의 **말단(leaf) task** 중 완료 수 / 전체 수. 중간 task(예: `node`)는 세지 않아 실제 할 일 기준. SyncDev 행 메타에 작은 막대 + `완료/전체`
- `core/statusSync.ts`(3.12의 `doneStamper.ts` 대체): 사용자가 바꾼 체크박스(노트·SyncDev 모두)에 대해
  - 아래로: 바뀐 task의 하위 task 전부를 같은 상태로
  - 위로: 바뀐 task의 상위 task는 하위가 모두 완료면 완료, 하나라도 미완료면 미완료(완료된 상위의 하위를 해제하면 상위도 다시 열림)
  - 새 하위 task: 완료된 상위 아래에 미완료 task를 추가하면 상위가 다시 열림(입력 시작한 순간 바로). 새 task 판별은 내용 기준이라 위에 줄을 넣어 줄 번호가 밀려도 새 task로 보지 않음
  - `✅`: 완료되는 줄에 오늘 날짜(기존 날짜는 유지), 미완료가 되는 줄에서 제거
- 연쇄 방지: 플러그인이 쓴 줄(줄 번호 + 내용)을 기억했다가 다음 인덱싱 때 사용자 변경으로 보지 않음. 그렇지 않으면 하위 하나를 해제 → 상위 해제 → 상위 해제가 다시 하위 전부를 해제하는 문제가 생김
- 열린 노트는 `editor.transaction` 한 번으로 써서 Ctrl+Z 한 번에 전체 연쇄가 취소됨

### 7단계에 들어간 것

- 처음 아이디어(폴더 경로를 태그로 자동 부착)는 채택 안 함: 폴더 필터와 중복되고, 폴더 이름을 바꾸면 태그는 따라가지 않아 어긋남
- 대신 툴바 필터 입력에 태그를 함께 받음: `#`로 시작하면 태그, 아니면 폴더. 쉼표는 OR
- 중첩 태그 포함(`#work` → `#work/syncdev`), 대소문자 무시. 태그는 task 줄에 있는 것만(`metadataCache`의 tags 위치 기준, 코드 안 `#`은 제외)
- 쓰임: 데일리 노트에 바로 쓴 task를 프로젝트별로 묶기(폴더로는 나눌 수 없음). 태그는 직접 입력
- 입력은 칩(badge) 형태(`views/chipInput.ts`): Enter나 `,`로 칩 추가, 빈 칸에서 Backspace로 마지막 칩 삭제, ×로 개별 삭제, 쉼표가 든 텍스트를 붙여 넣으면 나눠서 추가. 태그 칩은 태그 색. 저장은 기존처럼 쉼표로 이은 문자열(`folderFilter`)
- 필터 위치: Kanban 툴바 → 탭 바 위(`syncdevView`)로 옮겨 Kanban·Calendar가 같은 필터를 씀(`core/scope.ts`). Calendar는 칸 배지와 그날 목록 모두 필터 적용
- 데일리 노트(달력 폴더) task는 필터와 상관없이 항상 표시(`matchesScope`에서 `dailyDate`가 있으면 통과). task를 쓰는 곳이 데일리 노트라서
- Kanban 툴바 제거: Done 토글·정렬도 필터 줄로 옮겨 두 탭이 함께 씀. Calendar는 Done을 끄면 완료 task를 숨기고, 그날 목록은 미완료 먼저 + 선택한 정렬. 둘 다 기억(`showDone`, `defaultSort`)하고, 설정 탭의 같은 항목은 제거
- Dated 토글 제거(예정일·마감일이 오늘 이후인 task를 Todo에서 숨기던 기능, 쓰임이 불분명해서)
- 정렬에 Alphabetical / Reverse alphabetical 추가(task 내용 기준, 대소문자 무시, 숫자는 크기순, 같은 내용이면 최신순). Done 열은 완료일 순 유지
- 필터 컨트롤은 탭과 한 줄(오른쪽 끝). 폭이 좁아 겹치면 두 줄로: 위 탭(자체 밑줄), 아래 필터. `ResizeObserver`로 탭·필터 실제 너비 합과 탭 바 너비를 비교해 `is-stacked` 클래스 전환

### 8단계에 들어간 것

- 날짜 칸 Cmd(Ctrl)+클릭: 그날 데일리 노트를 열고(없으면 템플릿으로 생성) 날짜도 선택. Obsidian 관례(`Keymap.isModEvent`)대로 Cmd = 새 탭, Cmd+Alt = 분할, Cmd+Alt+Shift = 새 창
- 날짜 칸 더블클릭: 새 탭으로 데일리 노트 열기. 첫 클릭은 그대로 날짜 선택
- 같은 달 안에서 날짜를 고르면 그리드를 다시 그리지 않고 선택 표시만 바꿈. 다시 그리면 두 번째 클릭이 새 칸에 떨어져 더블클릭이 안 잡힐 수 있어서. 다른 달 날짜를 고르면 지금처럼 그 달로 이동(전체 다시 그림)
- 아래 패널 "Open daily note" 링크도 Cmd+클릭 시 같은 규칙(일반 클릭은 새 탭)

### 9단계에 들어간 것

- `views/calendarSidebarView.ts`: Calendar 패널만 담은 별도 뷰(`syncdev-calendar-sidebar`). 명령 "Open calendar in sidebar"로 오른쪽 사이드바에 열고, 이미 있으면 그 칸을 보여 줌. 위치는 workspace 레이아웃에 저장돼 다시 켜도 유지
  - view type을 옛 `syncdev-calendar`로 재사용하지 않음: 예전 메인 영역 Calendar가 저장된 레이아웃에 남아 있으면 그 자리에 사이드바 뷰가 열리기 때문
- 필터(폴더·태그, Done, 정렬)는 메인 SyncDev 뷰 것을 그대로 따름. 사이드바에는 필터 UI 없음. 메인에서 필터를 바꾸면 `plugin.refreshViews()`로 열린 SyncDev 뷰 전부 다시 그림
- 좁은 폭 레이아웃은 CSS container query(`.syncdev-calendar` 너비 420px 이하)로: 사이드바뿐 아니라 좁게 분할한 메인 탭에도 적용
  - 칸 높이 축소, 날짜 숫자 가운데, 개수 배지는 점(미완료 = 강조색, 완료 = 흐린 색)으로. 숫자는 칸 툴팁(`3 open, 2 done`)에
  - 날짜 패널 헤더는 줄바꿈 허용
- 날짜 칸 테두리 제거(메인 탭·사이드바 모두). 선택한 날짜만 강조색 테두리(inset), hover는 배경색. 오늘 날짜는 숫자 뒤 채움 대신 강조색 굵은 글자
- 사이드바에서는 날짜 칸을 한 번 클릭하면 날짜 선택과 함께 그날 데일리 노트를 바로 엶(없으면 확인 후 생성, 이미 열린 탭이 있으면 그 탭으로). 더블클릭의 두 번째 클릭은 무시. Cmd 조합과 메인 Calendar 탭은 8단계 규칙 그대로. 데일리 노트·task는 메인 영역 새 탭으로 열림. 클릭으로 바로 열리므로 아래 패널의 "Open daily note" 링크는 사이드바에 없음(메인 탭에만)
- 사이드바의 날짜 테두리는 지금 보고 있는 데일리 노트의 날짜에만 표시. 다른 파일 탭으로 옮기면 사라지고(아래 목록은 유지), 다른 데일리 노트 탭으로 옮기면 테두리와 목록이 그 날짜로 따라감. 메인 Calendar 탭은 선택한 날짜에 표시
- Calendar에서 없는 데일리 노트를 열 때 확인창(`views/confirmModal.ts`)을 띄우고 Create를 눌러야 생성. 설정 "Confirm before creating daily note"(`confirmCreateDaily`, 기본 켬)로 끔. 사이드바·메인 탭·"Open daily note"(메인 탭) 모두 적용, task 추가로 노트가 생길 때는 묻지 않음
- 사이드바에서는 선택한 날짜 목록 아래에 "Unfinished" 목록: 필터에 맞는 미완료 task 전체(위 날짜 목록에 이미 나온 것은 제외), 선택한 정렬 순, 헤더에 개수. 메인 Calendar 탭에는 없음(Kanban Todo와 겹쳐서). `CalendarPanel`의 `inSidebar` 인자로 켬
  - 헤더를 누르면(Enter·Space도) 접고 펼침. 접어도 개수는 보이고, 접힌 동안은 행을 그리지 않음. 상태는 설정(`openCollapsed`)에 저장돼 다시 켜도 유지

- 하위 task 접기(Kanban·Calendar 탭·사이드바, `renderTaskTree`): 목록에는 최상위 task만 나오고, 하위 task는 행 오른쪽 화살표로 펼쳐서 봄(기본 접힘, 여러 단계 중첩 가능). 펼침 상태는 Obsidian을 다시 켤 때까지 유지
  - 하위 task만 그 날짜에 걸려 있으면 최상위 task를 대신 보여 줌. 날짜 칸의 개수는 하위 task까지 센 값 그대로
  - 펼치면 진행률과 맞도록 필터·Done 토글과 상관없이 하위 task 전부 표시. Unfinished 개수는 최상위 task 기준
  - Kanban: 최상위 task의 상태로 열을 정하고 열 개수도 최상위 기준. 완료한 하위 task는 상위가 완료될 때까지 Todo의 상위 아래에 남음. 하위 task는 끌 수 없고 체크박스·우클릭 메뉴로 상태 변경

### 10단계 계획 (고급 정렬)

- 지금 정렬은 하나만 고름(Newest / Oldest / Alphabetical / Reverse alphabetical). 같은 날짜 안에서는 파일 경로 → 줄 번호 순이라 사실상 경로 가나다순
- 엑셀 "사용자 지정 정렬"처럼 기준을 여러 줄로 쌓고 위에서부터 적용. 각 줄은 기준 + 방향(↑/↓)
- 기준 후보: 생성일(`➕`), 마감일(`📅`), 예정일(`⏳`), 완료일(`✅`), 내용(가나다), 파일 경로, 태그
- 날짜가 없는 task는 맨 뒤(방향과 상관없이)
- UI: 정렬 드롭다운 옆 버튼 → 기준 목록 팝오버(추가·삭제·순서 바꾸기). 저장은 설정에 기준 배열로(`defaultSort` 대체, 기존 값은 1줄짜리 기준으로 옮김)
- Kanban Todo와 Calendar 하루 목록이 같은 기준을 씀

### 11단계 아이디어 (외부 폴더 연결)

- 배경: Obsidian은 창 하나에 vault 하나만 열 수 있다. vault 문서(예: `projects/topology/0.domain`)와 블로그(Quartz) 사본을 따로 두면 두 번 고쳐야 한다
- Obsidian API는 vault 밖 파일을 직접 다루지 못하므로 데스크톱 전용 Node `fs`로 우회(`isDesktopOnly`)
- 방식 후보
  1. 심볼릭 링크 관리: 설정에서 외부 폴더를 고르면 vault 안에 링크를 만들고 지움. 가장 단순하지만 심볼릭 링크 한계(공식 지원 아님, 동기화 도구가 실제 파일처럼 다룸)가 그대로
  2. 복사 + 양방향 감시: 외부 폴더를 vault 안으로 복사하고 양쪽 변경을 맞춤. 복사하면서 변환 가능(`0.index.md` ↔ `index.md`, 상대 `.md` 링크 ↔ 사이트 기준 위키링크, frontmatter·H1). 양쪽 동시 수정 충돌 처리가 어려움
  3. 외부 폴더 전용 뷰: vault에 넣지 않고 사이드바 트리로 보여 주고 열기만. 안전하지만 검색·백링크에 안 잡힘
- SyncDev(데일리 노트 task 추적)와 성격이 달라 별도 플러그인으로 분리할 수도 있음. 핵심 원칙(최대한 간단하게)에 맞는지 구체화할 때 판단

## 남은 이슈 / 메모

- 스크롤바는 SyncDev 뷰 안 어디서나 얇게(보드·열 목록·Calendar 패널·사이드바). Obsidian이 스크롤바를 그리는 방식이 둘이라 규칙도 둘: macOS(네이티브)는 `body`의 `scrollbar-color` 때문에 `::-webkit-scrollbar`가 무시되므로 `scrollbar-width: thin`, Windows·Linux(`body.styled-scrollbars`)는 `::-webkit-scrollbar` 4px. 처음에는 `::-webkit-scrollbar`만 써서 macOS에서 적용되지 않았음

- Kanban 열 목록은 세로로만 스크롤(`overflow-x: hidden`), 긴 노트 경로·URL은 줄바꿈(`overflow-wrap: anywhere`). 전에는 긴 경로가 행을 넓혀 가로 스크롤이 생겼고, task를 열 가장자리로 끌면 목록이 옆으로 밀린 채 남았음

- 리본 아이콘: `icons/E-window-code.svg`(창 + `</>`). `icons/`에 다른 시안(원형 로고, 달력 + 로고, sync 화살표)도 보관

- 저장소: `obsidian-star-graph` fork 안에 `star`(star-graph)와 `syncdev`가 브랜치로 공존. 공개 배포 전에 별도 저장소로 분리 필요 (빈 저장소 생성 후 `git push <remote> syncdev:master`). 지금은 보류
- 폴더명(`obsidian-star-graph`)과 plugin id(`syncdev`)가 다름. 브랜치를 바꾸면 Obsidian에서 플러그인을 다시 활성화해야 함
- 패키지 매니저는 pnpm. 셸 PATH에 pnpm이 없으면 `corepack pnpm <cmd>`
- lint warning 7개: 설정 placeholder sentence case 4개, 'SyncDev' 이름 2개(의도된 값), `getSettingDefinitions` 권고 1개
- Obsidian 안에서 실제 동작 검증은 아직 안 함 (빌드, lint, 파서 스모크 테스트만 통과)
