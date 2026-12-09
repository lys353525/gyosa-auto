# 교사 자동화 연구소

학교에서 반복되는 업무를 엑셀과 스크립트로 줄인 기록을 모으는 정적 블로그입니다.
주소: https://lys353525.github.io/gyosa-auto/

- **외부 플랫폼 없음** — WordPress·네이버·블로그스팟 같은 계정을 쓰지 않습니다. 사람이 로그인할 일 없이 `git push`만으로 발행됩니다.
- **Python 3 표준 라이브러리만** 사용합니다. `pip install` 할 것이 없습니다.

## 폴더 구조

```
build.py            정적 사이트 빌더 (마크다운 → HTML·RSS·sitemap)
site.json           사이트 설정: 이름·설명·주소·카테고리·자료실·검색 소유확인 토큰
content/posts/      글 (2026-12-10-start.md 처럼 날짜로 시작하는 파일명)
content/pages/      고정 페이지 (about, downloads)
static/style.css    스타일시트
dist/               빌드 결과 (git에 올리지 않음, gh-pages 브랜치로 배포)
publish.sh          빌드 + main 푸시 + gh-pages 배포를 한 번에
```

## 글 발행 절차 (3줄)

1. `content/posts/2026-12-20-글-슬러그.md` 를 만들고 front matter와 본문을 씁니다.
2. `python3 build.py` 로 `dist/` 를 다시 만듭니다. (초안은 `draft: true`면 빠집니다)
3. `./publish.sh` — main 커밋·푸시 후 `dist/` 를 gh-pages 브랜치로 밀어 배포합니다.

`./publish.sh` 하나로 1~3단계의 2·3번이 같이 돕니다. 글만 쓰고 `./publish.sh` 를 실행해도 됩니다.

## 글 머리말(front matter)

```yaml
---
title: "수능 감독관 배정표, 엑셀로 30분 만에 끝내기"
date: 2026-12-12
category: exam          # site.json의 categories 중 slug
tags: [수능, 감독관, 엑셀]
description: "목록과 검색 결과에 나갈 한두 문장."
draft: true             # false 로 바꾸면 공개
---
```

- 주소는 `/posts/{slug}/` 이고, slug는 파일명에서 날짜(`2026-12-12-`)를 뗀 나머지입니다.
  바꾸고 싶으면 front matter에 `slug: 원하는-주소` 를 넣습니다.
- 카테고리 slug: `exam`(수능·평가), `print`(인쇄·발주), `class`(학급 운영),
  `tools`(엑셀·도구), `news`(연구소 소식)

## 본문에서 쓸 수 있는 마크다운

제목(`##`, `###`), 문단, 목록(`-`, `1.`), 표, 이미지, 인용(`>`), 코드(```), **굵게**(핵심어 강조),
*기울임*, [링크](https://example.com), 구분선(`---`).
표는 모바일에서 자동으로 가로 스크롤됩니다.

## 처음 설정할 것

1. 저장소 `lys353525/gyosa-auto` (public) 를 만들고 이 폴더를 main 에 푸시합니다.
2. `./publish.sh` 로 gh-pages 브랜치를 만듭니다.
3. 저장소 Settings → Pages → Source를 **Deploy from a branch / `gh-pages` / `(root)`** 로 지정합니다.
   (`gh api` 로도 됩니다: `POST /repos/lys353525/gyosa-auto/pages` 에 `{"source":{"branch":"gh-pages","path":"/"}}`)

## 검색 등록 (나중에 토큰만 넣으면 됨)

`site.json` 의 `verification` 에 값을 채우고 다시 발행하면 각 페이지 `<head>` 에 meta 태그가 들어갑니다.

```json
"verification": { "google": "구글 서치콘솔 토큰", "naver": "네이버 서치어드바이저 토큰" }
```

- 구글 서치콘솔: https://search.google.com/search-console → URL 접두어에 사이트 주소 등록
- 네이버 서치어드바이저: https://searchadvisor.naver.com → 사이트 등록
- 등록 후 `sitemap.xml` 을 제출하면 됩니다.

## 익명 운영 원칙

실명·학교명·지역·연락처, 학생 개별 정보와 성적 자료는 싣지 않습니다. 예시의 이름과 학급은 모두 가상입니다.
