#!/usr/bin/env python3
"""교사 자동화 연구소 — 정적 사이트 빌더.

Python 3 표준 라이브러리만 사용합니다.
content/posts/*.md 를 읽어 dist/ 에 HTML·RSS·sitemap 을 생성합니다.

사용:
    python3 build.py            # dist/ 생성
    python3 build.py --clean    # dist/ 지우고 다시 생성
"""
from __future__ import annotations

import argparse
import hashlib
import html
import json
import re
import shutil
import sys
import unicodedata
from datetime import datetime, timezone, timedelta
from email.utils import format_datetime
from pathlib import Path
from urllib.parse import urlparse

ROOT = Path(__file__).resolve().parent
CONTENT = ROOT / "content"
STATIC = ROOT / "static"
DIST = ROOT / "dist"
KST = timezone(timedelta(hours=9))

CFG = json.loads((ROOT / "site.json").read_text(encoding="utf-8"))
SITE_NAME = CFG["site_name"]
BASE_URL = CFG["base_url"].rstrip("/")
ROOT_PATH = urlparse(BASE_URL).path.rstrip("/")  # 예: /gyosa-auto
CATEGORIES = CFG["categories"]
CAT_BY_SLUG = {c["slug"]: c for c in CATEGORIES}


# --------------------------------------------------------------------------
# 작은 도구들
# --------------------------------------------------------------------------
def esc(text: str) -> str:
    return html.escape(str(text), quote=True)


def abs_url(path: str) -> str:
    """사이트 루트 기준 경로(/posts/..)를 절대 URL로."""
    if path.startswith("http"):
        return path
    return BASE_URL + (path if path != "/" else "/")


def rel(path: str) -> str:
    """사이트 루트 기준 경로에 배포 하위 경로(/gyosa-auto)를 붙임."""
    if path.startswith("http"):
        return path
    if path == "/":
        return ROOT_PATH + "/"
    return ROOT_PATH + path


def slugify(name: str) -> str:
    name = re.sub(r"^\d{4}-\d{2}-\d{2}-", "", name)
    name = unicodedata.normalize("NFC", name)
    name = re.sub(r"[^\w\s-]", "", name, flags=re.UNICODE).strip().lower()
    return re.sub(r"[\s_]+", "-", name)


# --------------------------------------------------------------------------
# front matter (아주 단순한 YAML)
# --------------------------------------------------------------------------
def parse_front_matter(text: str) -> tuple[dict, str]:
    if not text.startswith("---"):
        return {}, text
    parts = text.split("---", 2)
    if len(parts) < 3:
        return {}, text
    raw, body = parts[1], parts[2]
    meta: dict = {}
    key = None
    for line in raw.splitlines():
        if not line.strip() or line.strip().startswith("#"):
            continue
        if re.match(r"^\s+-\s+", line) and key:  # 목록 항목
            meta.setdefault(key, [])
            if isinstance(meta[key], list):
                meta[key].append(_yaml_scalar(line.strip()[1:].strip()))
            continue
        m = re.match(r"^([A-Za-z0-9_-]+)\s*:\s*(.*)$", line)
        if not m:
            continue
        key, value = m.group(1), m.group(2).strip()
        if not value:
            meta[key] = []
        elif value.startswith("[") and value.endswith("]"):
            inner = value[1:-1].strip()
            meta[key] = [_yaml_scalar(v) for v in inner.split(",")] if inner else []
        else:
            meta[key] = _yaml_scalar(value)
    return meta, body.lstrip("\n")


def _yaml_scalar(value: str):
    value = value.strip()
    if len(value) >= 2 and value[0] == value[-1] and value[0] in "\"'":
        return value[1:-1]
    low = value.lower()
    if low in ("true", "yes", "on"):
        return True
    if low in ("false", "no", "off"):
        return False
    if re.fullmatch(r"-?\d+", value):
        return int(value)
    return value


# --------------------------------------------------------------------------
# 마크다운 (제목·문단·목록·표·이미지·인용·코드)
# --------------------------------------------------------------------------
def inline(text: str) -> str:
    codes: list[str] = []

    def keep_code(m):
        codes.append(esc(m.group(1)))
        return f"\x00{len(codes) - 1}\x00"

    text = re.sub(r"`([^`]+)`", keep_code, text)

    imgs: list[str] = []

    def keep_img(m):
        alt, src = m.group(1), m.group(2)
        imgs.append(
            f'<img src="{esc(src)}" alt="{esc(alt)}" loading="lazy">'
        )
        return f"\x01{len(imgs) - 1}\x01"

    text = re.sub(r"!\[([^\]]*)\]\(([^)\s]+)\)", keep_img, text)
    text = esc(text)
    text = re.sub(
        r"\[([^\]]+)\]\(([^)\s]+)\)",
        lambda m: f'<a href="{esc(m.group(2))}">{m.group(1)}</a>',
        text,
    )
    text = re.sub(r"\*\*([^*]+)\*\*", r"<strong>\1</strong>", text)
    text = re.sub(r"(?<!\*)\*([^*\n]+)\*(?!\*)", r"<em>\1</em>", text)
    for i, code in enumerate(codes):
        text = text.replace(f"\x00{i}\x00", f"<code>{code}</code>")
    for i, img in enumerate(imgs):
        text = text.replace(f"\x01{i}\x01", img)
    return text


def render_table(rows: list[str]) -> str:
    def cells(line: str) -> list[str]:
        line = line.strip().strip("|")
        return [c.strip() for c in line.split("|")]

    head = cells(rows[0])
    body = [cells(r) for r in rows[2:]]
    out = ['<div class="table-wrap"><table>', "<thead><tr>"]
    out += [f"<th>{inline(c)}</th>" for c in head]
    out.append("</tr></thead>")
    if body:
        out.append("<tbody>")
        for row in body:
            row = (row + [""] * len(head))[: len(head)]
            out.append("<tr>" + "".join(f"<td>{inline(c)}</td>" for c in row) + "</tr>")
        out.append("</tbody>")
    out.append("</table></div>")
    return "\n".join(out)


def render_markdown(md: str) -> str:
    lines = md.replace("\r\n", "\n").split("\n")
    out: list[str] = []
    i, n = 0, len(lines)
    is_block_start = re.compile(
        r"^(#{1,4}\s|```|>\s?|[-*]\s|\d+\.\s|\||!\[|---\s*$|\*\*\*\s*$)"
    )

    while i < n:
        line = lines[i]
        stripped = line.strip()

        if not stripped:
            i += 1
            continue

        # 코드 블록
        if stripped.startswith("```"):
            lang = stripped[3:].strip()
            i += 1
            buf = []
            while i < n and not lines[i].strip().startswith("```"):
                buf.append(lines[i])
                i += 1
            i += 1
            cls = f' class="language-{esc(lang)}"' if lang else ""
            out.append(
                f'<div class="code-wrap"><pre><code{cls}>'
                f"{esc(chr(10).join(buf))}</code></pre></div>"
            )
            continue

        # 제목
        m = re.match(r"^(#{1,4})\s+(.*)$", stripped)
        if m:
            level = min(len(m.group(1)) + 1, 5)  # 본문 h1은 페이지 제목이므로 h2부터
            out.append(f"<h{level}>{inline(m.group(2).strip())}</h{level}>")
            i += 1
            continue

        # 수평선
        if re.fullmatch(r"(-{3,}|\*{3,})", stripped):
            out.append("<hr>")
            i += 1
            continue

        # 인용
        if stripped.startswith(">"):
            buf = []
            while i < n and lines[i].strip().startswith(">"):
                buf.append(lines[i].strip()[1:].strip())
                i += 1
            out.append(f"<blockquote><p>{inline(' '.join(buf))}</p></blockquote>")
            continue

        # 표
        if stripped.startswith("|") and i + 1 < n and re.match(
            r"^\|?[\s:|-]+\|?$", lines[i + 1].strip()
        ):
            rows = []
            while i < n and lines[i].strip().startswith("|"):
                rows.append(lines[i])
                i += 1
            if len(rows) >= 2:
                out.append(render_table(rows))
            continue

        # 목록
        if re.match(r"^[-*]\s+", stripped):
            buf = []
            while i < n and re.match(r"^[-*]\s+", lines[i].strip()):
                buf.append(re.sub(r"^[-*]\s+", "", lines[i].strip()))
                i += 1
            out.append("<ul>" + "".join(f"<li>{inline(b)}</li>" for b in buf) + "</ul>")
            continue

        if re.match(r"^\d+\.\s+", stripped):
            buf = []
            while i < n and re.match(r"^\d+\.\s+", lines[i].strip()):
                buf.append(re.sub(r"^\d+\.\s+", "", lines[i].strip()))
                i += 1
            out.append("<ol>" + "".join(f"<li>{inline(b)}</li>" for b in buf) + "</ol>")
            continue

        # 이미지 단독 줄
        m = re.fullmatch(r"!\[([^\]]*)\]\(([^)\s]+)\)", stripped)
        if m:
            out.append(
                '<figure><img src="{}" alt="{}" loading="lazy"></figure>'.format(
                    esc(m.group(2)), esc(m.group(1))
                )
            )
            i += 1
            continue

        # 문단
        buf = [stripped]
        i += 1
        while i < n and lines[i].strip() and not is_block_start.match(lines[i].strip()):
            buf.append(lines[i].strip())
            i += 1
        out.append(f"<p>{inline(' '.join(buf))}</p>")

    return "\n".join(out)


# --------------------------------------------------------------------------
# 콘텐츠 읽기
# --------------------------------------------------------------------------
def plain_text(md: str) -> str:
    text = re.sub(r"```.*?```", " ", md, flags=re.S)
    text = re.sub(r"!\[[^\]]*\]\([^)]*\)", " ", text)
    text = re.sub(r"\[([^\]]+)\]\([^)]*\)", r"\1", text)
    text = re.sub(r"[#>*`|-]", " ", text)
    return re.sub(r"\s+", " ", text).strip()


def reading_minutes(md: str) -> int:
    chars = len(re.sub(r"\s", "", plain_text(md)))
    return max(1, round(chars / 450))


def load_posts() -> list[dict]:
    posts = []
    for path in sorted((CONTENT / "posts").glob("*.md")):
        meta, body = parse_front_matter(path.read_text(encoding="utf-8"))
        date_raw = str(meta.get("date", ""))[:10]
        try:
            date = datetime.strptime(date_raw, "%Y-%m-%d").replace(tzinfo=KST)
        except ValueError:
            print(f"  ! 날짜 형식 오류, 건너뜀: {path.name}", file=sys.stderr)
            continue
        cat_slug = str(meta.get("category", "")).strip()
        if cat_slug not in CAT_BY_SLUG:
            print(f"  ! 알 수 없는 카테고리 '{cat_slug}', 기본값 news: {path.name}",
                  file=sys.stderr)
            cat_slug = "news"
        tags = meta.get("tags") or []
        if isinstance(tags, str):
            tags = [tags]
        slug = str(meta.get("slug") or slugify(path.stem))
        posts.append(
            {
                "path": path,
                "slug": slug,
                "title": str(meta.get("title", path.stem)).strip(),
                "date": date,
                "category": cat_slug,
                "category_name": CAT_BY_SLUG[cat_slug]["name"],
                "tags": [str(t).strip() for t in tags if str(t).strip()],
                "description": str(meta.get("description", "")).strip(),
                "draft": bool(meta.get("draft", False)),
                "body_md": body,
                "html": render_markdown(body),
                "minutes": reading_minutes(body),
                "updated": str(meta.get("updated", ""))[:10],
            }
        )
    posts.sort(key=lambda p: (p["date"], p["slug"]), reverse=True)
    return posts


def load_page(name: str) -> dict:
    path = CONTENT / "pages" / f"{name}.md"
    meta, body = parse_front_matter(path.read_text(encoding="utf-8"))
    return {
        "title": str(meta.get("title", name)),
        "description": str(meta.get("description", "")),
        "html": render_markdown(body),
        "body_md": body,
    }


# --------------------------------------------------------------------------
# HTML 조각
# --------------------------------------------------------------------------
def verification_tags() -> str:
    v = CFG.get("verification") or {}
    tags = []
    if v.get("google"):
        tags.append(
            f'<meta name="google-site-verification" content="{esc(v["google"])}">'
        )
    if v.get("naver"):
        tags.append(
            f'<meta name="naver-site-verification" content="{esc(v["naver"])}">'
        )
    return "\n".join(tags)


def category_chips(active: str = "") -> str:
    items = [
        f'<a class="chip{" is-active" if c["slug"] == active else ""}" '
        f'href="{rel("/category/" + c["slug"] + "/")}">{esc(c["name"])}</a>'
        for c in CATEGORIES
    ]
    return "\n".join(items)


def post_card(post: dict, heading: str = "h2") -> str:
    return f"""      <article class="post-item">
        <div class="post-meta">
          <a class="post-cat cat-{esc(post['category'])}" href="{rel('/category/' + post['category'] + '/')}">{esc(post['category_name'])}</a>
          <time datetime="{post['date']:%Y-%m-%d}">{post['date']:%Y년 %-m월 %-d일}</time>
        </div>
        <{heading} class="post-title"><a href="{rel('/posts/' + post['slug'] + '/')}">{esc(post['title'])}</a></{heading}>
        <p class="post-excerpt">{esc(post['description'])}</p>
        <p class="post-foot">약 {post['minutes']}분</p>
      </article>"""


def page_shell(title: str, description: str, canonical: str, body: str,
               og_type: str = "website", head_extra: str = "",
               active_cat: str = "", is_home: bool = False,
               body_class: str = "", full_title: str = "") -> str:
    brand = (
        f'<p class="brand"><a href="{rel("/")}">'
        f'<span class="brand-mark" aria-hidden="true">교</span>{esc(SITE_NAME)}</a></p>'
    )
    og_title = full_title or (title if title == SITE_NAME else f"{title} · {SITE_NAME}")
    body_attr = f' class="{esc(body_class)}"' if body_class else ""
    return f"""<!DOCTYPE html>
<html lang="{esc(CFG.get('lang', 'ko'))}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{esc(og_title)}</title>
<meta name="description" content="{esc(description)}">
<meta name="author" content="{esc(CFG.get('author', SITE_NAME))}">
<link rel="canonical" href="{esc(canonical)}">
<meta name="robots" content="index, follow, max-image-preview:large">
{verification_tags()}
<meta property="og:type" content="{esc(og_type)}">
<meta property="og:site_name" content="{esc(SITE_NAME)}">
<meta property="og:title" content="{esc(og_title)}">
<meta property="og:description" content="{esc(description)}">
<meta property="og:url" content="{esc(canonical)}">
<meta property="og:locale" content="ko_KR">
<meta name="twitter:card" content="summary">
<meta name="twitter:title" content="{esc(og_title)}">
<meta name="twitter:description" content="{esc(description)}">
<link rel="alternate" type="application/rss+xml" title="{esc(SITE_NAME)} RSS" href="{rel('/rss.xml')}">
<link rel="icon" href="{rel('/static/favicon.svg')}" type="image/svg+xml">
<link rel="stylesheet" href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/variable/pretendardvariable-dynamic-subset.min.css" media="print" onload="this.media='all'">
<link rel="stylesheet" href="{rel('/static/tokens.css')}?v={static_ver('tokens.css')}">
<link rel="stylesheet" href="{rel('/static/style.css')}?v={static_ver('style.css')}">
{head_extra}</head>
<body{body_attr}>
<a class="skip" href="#main">본문으로 바로 가기</a>
<header class="site-header">
  <div class="wrap">
    {brand}
    <p class="tagline">{esc(CFG.get('tagline', ''))}</p>
    <nav class="chips" aria-label="메뉴">
      <a class="chip chip-tool" href="{rel('/tools/')}">무료 도구</a>
      <a class="chip" href="{rel('/tools/seat-chart/')}">자리 배치기</a>
{category_chips(active_cat)}
    </nav>
  </div>
</header>
<main id="main" class="wrap">
{body}
</main>
<footer class="site-footer">
  <div class="wrap">
    <nav class="foot-links" aria-label="바닥글">
      <a href="{rel('/tools/')}">무료 도구</a>
      <a href="{rel('/tools/activity-report/')}">활동보고서</a>
      <a href="{rel('/tools/neis-checker/')}">생기부 교정기</a>
      <a href="{rel('/tools/seat-chart/')}">자리 배치기</a>
      <a href="{rel('/tools/career-calculator/')}">경력·정년 계산기</a>
      <a href="{rel('/tools/certificate-printer/')}">상장·증서 만들기</a>
      <a href="{rel('/tools/leave-guide/')}">복무·경조사 가이드</a>
      <a href="{rel('/tools/random-picker/')}">발표·모둠 뽑기</a>
      <a href="{rel('/about/')}">소개</a>
      <a href="{rel('/downloads/')}">자료실</a>
      <a href="{rel('/rss.xml')}">RSS</a>
      <a href="{rel('/sitemap.xml')}">사이트맵</a>
    </nav>
    <p class="foot-note">현직 교사가 익명으로 운영합니다. 학교명·실명·개별 학생 정보는 싣지 않습니다.</p>
    <p class="foot-copy">© {datetime.now(KST).year} {esc(SITE_NAME)}</p>
  </div>
</footer>
</body>
</html>
"""


# --------------------------------------------------------------------------
# 페이지 생성
# --------------------------------------------------------------------------
# 웹툴 프로덕트 카드 아이콘 (24px stroke SVG, currentColor)
TOOL_ICONS = {
    "emerald": '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M7 3.5h7.5L19 8v10.5a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-13a2 2 0 0 1 2-2Z"/><path d="M14 3.5V8h4.5"/><path d="m8.5 14.5 2 2 4-4.5"/></svg>',
    "blue": '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3.5" y="5" width="17" height="15" rx="3"/><path d="M8 3v4M16 3v4M3.5 10h17"/><path d="m9 14.5 2 2 4-4.5"/></svg>',
    "amber": '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="9" r="5.5"/><path d="m8.6 13.6-1.6 7 5-2.5 5 2.5-1.6-7"/></svg>',
    "violet": '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3.5" y="3.5" width="7" height="7" rx="2"/><rect x="13.5" y="3.5" width="7" height="7" rx="2"/><rect x="3.5" y="13.5" width="7" height="7" rx="2"/><rect x="13.5" y="13.5" width="7" height="7" rx="2"/></svg>',
    "coral": '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="3" width="14" height="18" rx="3"/><path d="M8.5 7.5h7M8.5 12h1M12 12h1M15.5 12h1M8.5 16h1M12 16h1M15.5 16h1"/></svg>',
    "teal": '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="4" width="14" height="17" rx="3"/><path d="M9 4.5h6a1 1 0 0 1 1 1v.5a1 1 0 0 1-1 1H9a1 1 0 0 1-1-1v-.5a1 1 0 0 1 1-1Z"/><path d="M8.5 11.5h7M8.5 15.5h4.5"/></svg>',
    "shuffle": '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 7h3.2c2 0 3.3 1 4.4 2.8l2.8 4.4c1.1 1.8 2.4 2.8 4.4 2.8H21"/><path d="m18 14 3 3-3 3"/><path d="M3 17h3.2c1.4 0 2.5-.5 3.4-1.5"/><path d="M14.2 8.5c.9-1 2-1.5 3.4-1.5H21"/><path d="m18 4 3 3-3 3"/></svg>',
}


def tool_card(spec: dict, desc_key: str = "home_desc") -> str:
    """웹툴 프로덕트 카드 — 컬러 아이콘 배지 + 핵심 태그 칩 + 이름 + 한 줄 효용."""
    url = rel(f"/tools/{spec['slug']}/")
    color = spec.get("color", "emerald")
    icon = TOOL_ICONS.get(spec.get("icon") or color, TOOL_ICONS["emerald"])
    tags = "".join(f'<span class="tool-tag">{esc(t)}</span>' for t in spec.get("tags", []))
    desc = spec.get(desc_key, "") or spec["desc"]
    return (
        f'        <li><a class="tool-card t-{color}" href="{url}">\n'
        f'          <span class="tool-ico" aria-hidden="true">{icon}</span>\n'
        f'          <span class="tool-tags">{tags}</span>\n'
        f'          <span class="tool-name">{esc(spec["name"])}</span>\n'
        f'          <span class="tool-desc">{esc(desc)}</span>\n'
        f'        </a></li>'
    )


def home_widget() -> str:
    """홈 첫 화면 즉석 체험 위젯 (생기부 한 줄 검사 · 경조사 휴가 날짜)."""
    return f'''  <div class="hw" id="hw">
    <div class="hw-tabs" role="tablist" aria-label="바로 써보기">
      <button type="button" class="hw-tab is-on" role="tab" id="hw-tab-neis" aria-controls="hw-panel-neis" aria-selected="true" data-hw-tab="neis">생기부 한 줄 검사</button>
      <button type="button" class="hw-tab" role="tab" id="hw-tab-leave" aria-controls="hw-panel-leave" aria-selected="false" tabindex="-1" data-hw-tab="leave">경조사 휴가 날짜</button>
    </div>

    <section class="hw-panel" id="hw-panel-neis" role="tabpanel" aria-labelledby="hw-tab-neis">
      <label class="hw-label" for="hwNeisText">생기부에 쓰려는 한 줄을 넣어 보세요</label>
      <textarea id="hwNeisText" class="hw-input" rows="2" spellcheck="false">본 학생은 AI를 활용하여 ppt 발표를 잘함</textarea>
      <div class="hw-result" aria-live="polite">
        <div class="hw-metric">
          <span class="hw-big" id="hwNeisBytes">53B</span>
          <span class="hw-sub" id="hwNeisSub">나이스 기준 · 공백 제외 자수</span>
        </div>
        <ul class="hw-counts" aria-label="검사 결과 요약">
          <li class="hw-count is-ban is-zero" id="hwNeisBan"><span class="hw-dot" aria-hidden="true"></span>금지 <b>0</b></li>
          <li class="hw-count is-avoid is-zero" id="hwNeisAvoid"><span class="hw-dot" aria-hidden="true"></span>지양 <b>0</b></li>
          <li class="hw-count is-fix is-zero" id="hwNeisFix"><span class="hw-dot" aria-hidden="true"></span>표기 <b>0</b></li>
        </ul>
      </div>
      <a class="btn hw-cta" href="{rel('/tools/neis-checker/')}">전체 문장 검사하기</a>
    </section>

    <section class="hw-panel" id="hw-panel-leave" role="tabpanel" aria-labelledby="hw-tab-leave" hidden>
      <div class="hw-fields">
        <label class="hw-field" for="hwLeaveType"><span>경조사 종류</span>
          <select id="hwLeaveType">
            <option value="grandparent-death">조부모상 (3일)</option>
            <option value="parent-death">부모상 (5일)</option>
            <option value="self-marriage">본인 결혼 (5일)</option>
          </select>
        </label>
        <label class="hw-field" for="hwLeaveDate"><span>사유 발생일</span>
          <input type="date" id="hwLeaveDate" min="2026-01-01" max="2027-12-31" value="">
        </label>
      </div>
      <div class="hw-result" aria-live="polite">
        <div class="hw-metric">
          <span class="hw-big hw-big-date" id="hwLeaveRange">날짜를 선택해 주세요</span>
          <span class="hw-sub" id="hwLeaveSub"></span>
        </div>
      </div>
      <p class="hw-warn" id="hwLeaveWarn" hidden></p>
      <a class="btn hw-cta" href="{rel('/tools/leave-guide/')}">나이스 가이드 자세히</a>
    </section>
  </div>'''


def build_home(posts: list[dict]) -> str:
    by_slug = {t["slug"]: t for t in TOOLS}
    tool_cards = "\n".join(
        tool_card(by_slug[s]) for s in HOME_TOOL_ORDER if s in by_slug
    )
    cards = "\n".join(post_card(p, heading="h3") for p in posts) if posts else (
        '      <p class="empty">아직 공개된 글이 없습니다.</p>'
    )
    topic_items = "\n".join(
        f'      <li><a class="cat-{esc(c["slug"])}" href="{rel("/category/" + c["slug"] + "/")}">'
        f'<span class="topic-name">{esc(c["name"])}</span>'
        f'<span class="topic-desc">{esc(c["description"])}</span></a></li>'
        for c in CATEGORIES
    )
    jsonld = json.dumps(
        {
            "@context": "https://schema.org",
            "@type": "WebSite",
            "name": SITE_NAME,
            "url": abs_url("/") ,
            "description": CFG.get("description", ""),
            "inLanguage": "ko",
        },
        ensure_ascii=False,
    )
    body = f"""  <section class="hero" aria-labelledby="hero-title">
    <div class="hero-copy">
      <h1 class="hero-h" id="hero-title">귀찮은 학교 업무,<br><span class="hero-em">10초 만에</span> 끝내세요</h1>
      <p class="hero-sub">설치·로그인 없이 브라우저에서 바로 써요.</p>
      <ul class="hero-points">
        <li>설치·회원가입 없음</li>
        <li>로그인 없음</li>
        <li>입력 내용 서버 전송 0</li>
      </ul>
    </div>
{home_widget()}
  </section>

  <section class="tools-sec" aria-labelledby="tools-title">
    <div class="sec-head">
      <h2 id="tools-title">학교 업무 도구 7가지</h2>
      <p>주소만 열면 바로 써요. 입력한 명단·문장·날짜는 서버로 보내지 않아요.</p>
    </div>
    <ul class="tool-grid">
{tool_cards}
    </ul>
  </section>

  <section class="home-posts" aria-labelledby="posts-title">
    <div class="sec-head">
      <h2 id="posts-title">최근 글</h2>
      <p>학교 업무를 자동화하며 정리한 기록을 모아 뒀어요.</p>
    </div>
    <div class="post-list is-grid">
{cards}
    </div>
  </section>

  <section class="topics" aria-labelledby="topics-title">
    <div class="sec-head">
      <h2 id="topics-title">주제별로 찾기</h2>
    </div>
    <ul class="topic-list">
{topic_items}
    </ul>
  </section>

  <section class="home-cta">
    <div>
      <h2>자료실</h2>
      <p>글에서 설명한 엑셀 서식과 체크리스트를 모아 둡니다. 지금은 준비 중이고, 완성되는 대로 하나씩 올립니다.</p>
    </div>
    <a class="btn" href="{rel('/downloads/')}">자료실 둘러보기</a>
  </section>
"""
    head = f'<script type="application/ld+json">{jsonld}</script>\n'
    head += f'<script defer src="{rel("/static/tools/neis-rules.js")}?v={asset_ver("neis-rules.js")}"></script>\n'
    head += f'<script defer src="{rel("/static/tools/neis-checker.js")}?v={asset_ver("neis-checker.js")}"></script>\n'
    head += f'<script defer src="{rel("/static/tools/leave-core.js")}?v={asset_ver("leave-core.js")}"></script>\n'
    head += f'<script defer src="{rel("/static/home-widget.js")}?v={static_ver("home-widget.js")}"></script>\n'
    return page_shell(
        SITE_NAME,
        CFG.get("description", ""),
        abs_url("/"),
        body,
        head_extra=head,
        is_home=True,
        body_class="page-home page-wide",
    )


def build_post(post: dict, prev: dict | None, nxt: dict | None) -> str:
    canonical = abs_url(f"/posts/{post['slug']}/")
    tags = ""
    if post["tags"]:
        tags = '<ul class="tags">' + "".join(
            f"<li>#{esc(t)}</li>" for t in post["tags"]
        ) + "</ul>"
    nav = []
    if nxt:
        nav.append(
            f'<a class="pn prev" href="{rel("/posts/" + nxt["slug"] + "/")}">'
            f'<span>이전 글</span>{esc(nxt["title"])}</a>'
        )
    if prev:
        nav.append(
            f'<a class="pn next" href="{rel("/posts/" + prev["slug"] + "/")}">'
            f'<span>다음 글</span>{esc(prev["title"])}</a>'
        )
    pn_html = '<nav class="post-nav">' + "".join(nav) + "</nav>" if nav else ""
    updated = post["updated"] or f"{post['date']:%Y-%m-%d}"
    article_ld = {
        "@context": "https://schema.org",
        "@type": "Article",
        "headline": post["title"],
        "description": post["description"],
        "datePublished": f"{post['date']:%Y-%m-%dT%H:%M:00+09:00}",
        "dateModified": f"{updated}T09:00:00+09:00",
        "inLanguage": "ko",
        "articleSection": post["category_name"],
        "author": {"@type": "Organization", "name": SITE_NAME},
        "publisher": {"@type": "Organization", "name": SITE_NAME},
        "mainEntityOfPage": {"@type": "WebPage", "@id": canonical},
        "url": canonical,
    }
    if post["tags"]:
        article_ld["keywords"] = ", ".join(post["tags"])
    jsonld = json.dumps(article_ld, ensure_ascii=False)
    tool_links = "\n".join(
        f'          <a class="cta-tool-link" href="{rel("/tools/" + t["slug"] + "/")}">{esc(t["short"])}</a>'
        for t in ordered_tools()
    )
    body = f"""  <article class="post">
    <header class="post-header">
      <div class="post-meta">
        <a class="post-cat cat-{esc(post['category'])}" href="{rel('/category/' + post['category'] + '/')}">{esc(post['category_name'])}</a>
        <time datetime="{post['date']:%Y-%m-%d}">{post['date']:%Y년 %-m월 %-d일}</time>
        <span class="dot">·</span><span>약 {post['minutes']}분</span>
      </div>
      <h1 class="post-h1">{esc(post['title'])}</h1>
    </header>
    <div class="post-body">
{post['html']}
{tags}
    </div>
    <aside class="post-cta">
      <p class="cta-title">이 글이 도움이 됐다면</p>
      <p class="cta-desc">글에 쓴 엑셀 서식과 체크리스트를 자료실에 모아 두고 있습니다.</p>
      <a class="btn" href="{rel('/downloads/')}">자료실에서 받기</a>
      <div class="cta-tools">
        <p class="cta-tools-title">설치 없이 주소만 열면 바로 쓰는 무료 도구</p>
        <nav class="cta-tool-links" aria-label="무료 도구">
{tool_links}
        </nav>
      </div>
    </aside>
{pn_html}
  </article>
"""
    head = f'<script type="application/ld+json">{jsonld}</script>\n'
    return page_shell(
        post["title"],
        post["description"],
        canonical,
        body,
        og_type="article",
        head_extra=head,
        active_cat=post["category"],
    )


def build_category(cat: dict, posts: list[dict]) -> str:
    slug = cat["slug"]
    cards = "\n".join(post_card(p) for p in posts) or (
        '      <p class="empty">이 분류의 글은 아직 준비 중입니다. '
        '첫 글이 올라오면 이곳에 모아 둡니다.</p>'
    )
    body = f"""  <header class="page-header">
    <p class="kicker">카테고리</p>
    <h1>{esc(cat['name'])}</h1>
    <p class="lead">{esc(cat['description'])}</p>
  </header>
  <section class="post-list">
{cards}
  </section>
"""
    head = "" if posts else '<meta name="robots" content="noindex, follow">\n'
    return page_shell(
        cat["name"],
        cat["description"],
        abs_url(f"/category/{slug}/"),
        body,
        head_extra=head,
        active_cat=slug,
    )


def build_downloads(page: dict) -> str:
    d = CFG.get("downloads", {})

    def card(item: dict, paid: bool) -> str:
        badge = esc(item.get("status", ""))
        link = ""
        if item.get("url"):
            label = item.get("label") or ("유페이퍼에서 보기" if paid else "내려받기")
            link = f'<a class="mini-btn" href="{esc(item["url"])}" rel="noopener"> {label}</a>'
        else:
            link = '<span class="mini-btn is-off">준비 중</span>'
        return f"""      <li class="dl-card{' is-paid' if paid else ''}">
        <p class="dl-title">{esc(item['title'])}</p>
        <p class="dl-desc">{esc(item['desc'])}</p>
        <div class="dl-foot"><span class="badge">{badge}</span>{link}</div>
      </li>"""

    free = "\n".join(card(i, False) for i in d.get("free", []))
    paid = "\n".join(card(i, True) for i in d.get("paid", []))
    body = f"""  <header class="page-header">
    <p class="kicker">자료실</p>
    <h1>{esc(page['title'])}</h1>
  </header>
  <div class="page-body">
{page['html']}
  </div>

  <section class="dl-section">
    <h2>무료 자료</h2>
    <p class="dl-lead">글에서 설명한 서식의 축소판입니다. 로그인 없이 바로 받을 수 있습니다.</p>
    <ul class="dl-list">
{free}
    </ul>
  </section>

  <section class="dl-section">
    <h2>유료 자료</h2>
    <p class="dl-lead">실제 업무에 그대로 쓰는 완성본입니다. 유페이퍼에서 판매할 예정이고, 출간되면 이곳에 링크를 답니다.</p>
    <ul class="dl-list">
{paid}
    </ul>
  </section>
"""
    return page_shell(page["title"], page["description"], abs_url("/downloads/"), body)


def build_simple_page(page: dict, path: str, kicker: str = "") -> str:
    kick = f'<p class="kicker">{esc(kicker)}</p>' if kicker else ""
    body = f"""  <header class="page-header">
    {kick}
    <h1>{esc(page['title'])}</h1>
  </header>
  <div class="page-body">
{page['html']}
  </div>
  <section class="home-cta">
    <p>글에서 다룬 서식은 자료실에 모아 둡니다.</p>
    <a class="btn" href="{rel('/downloads/')}">자료실 보기</a>
  </section>
"""
    return page_shell(page["title"], page["description"], abs_url(path), body)


def static_ver(relpath: str) -> str:
    """static/ 아래 자산의 내용 해시 꼬리표 — 파일을 고치면 브라우저 캐시를 바로 넘긴다."""
    p = STATIC / relpath
    return hashlib.md5(p.read_bytes()).hexdigest()[:8]


def asset_ver(name: str) -> str:
    """도구 자산(static/tools/*) 의 내용 해시 꼬리표."""
    return static_ver("tools/" + name)


def render_faq(faq: list) -> str:
    """FAQ 목록을 <details> 아코디언 HTML 로. 질문·답변 모두 이스케이프한다."""
    items = []
    for q, a in faq:
        items.append(
            '  <details class="faq-item"><summary>' + esc(q) + '</summary><p>' + esc(a) + '</p></details>'
        )
    return '<div class="tool-faq">\n' + "\n".join(items) + "\n</div>"


def build_tool(spec: dict) -> str:
    """도구 페이지 — 정적 HTML + 사이트 공통 껍데기."""
    body = (ROOT / "templates" / spec["template"]).read_text(encoding="utf-8")
    body = body.replace("{{ROOT}}", ROOT_PATH)
    faq = spec.get("faq") or []
    if faq:
        body = body.replace("{{FAQ}}", render_faq(faq))
    tool_url = abs_url(f"/tools/{spec['slug']}/")
    app_ld = {
        "@context": "https://schema.org",
        "@type": "WebApplication",
        "name": spec["name"],
        "url": tool_url,
        "description": spec["desc"],
        "applicationCategory": "EducationalApplication",
        "operatingSystem": "웹 브라우저",
        "inLanguage": "ko",
        "isAccessibleForFree": True,
        "offers": {"@type": "Offer", "price": "0", "priceCurrency": "KRW"},
        "publisher": {"@type": "Organization", "name": SITE_NAME},
    }
    head = ""
    head += f'<link rel="stylesheet" href="{rel("/static/tools/" + spec["css"])}?v={asset_ver(spec["css"])}">\n'
    head += f'<link rel="stylesheet" href="{rel("/static/tools/tool-ui.css")}?v={asset_ver("tool-ui.css")}">\n'
    for js in spec["js"]:
        head += f'<script defer src="{rel("/static/tools/" + js)}?v={asset_ver(js)}"></script>\n'
    head += f'<script type="application/ld+json">{json.dumps(app_ld, ensure_ascii=False)}</script>\n'
    if spec.get("breadcrumb"):
        bc_ld = {
            "@context": "https://schema.org",
            "@type": "BreadcrumbList",
            "itemListElement": [
                {"@type": "ListItem", "position": 1, "name": "홈", "item": abs_url("/")},
                {"@type": "ListItem", "position": 2, "name": "무료 도구", "item": abs_url("/tools/")},
                {"@type": "ListItem", "position": 3, "name": spec["name"], "item": tool_url},
            ],
        }
        head += f'<script type="application/ld+json">{json.dumps(bc_ld, ensure_ascii=False)}</script>\n'
    if faq:
        faq_ld = {
            "@context": "https://schema.org",
            "@type": "FAQPage",
            "mainEntity": [
                {
                    "@type": "Question",
                    "name": q,
                    "acceptedAnswer": {"@type": "Answer", "text": a},
                }
                for q, a in faq
            ],
        }
        head += f'<script type="application/ld+json">{json.dumps(faq_ld, ensure_ascii=False)}</script>\n'
    return page_shell(
        spec["name"],
        spec["desc"],
        tool_url,
        body,
        head_extra=head,
        body_class="page-tool page-wide",
        full_title=spec.get("seo_title", ""),
    )


def build_tools_index() -> str:
    """무료 도구 목록 — 상단 '무료 도구' 칩이 가리키는 페이지. 홈과 같은 프로덕트 카드."""
    cards = "\n".join(tool_card(spec, "desc") for spec in ordered_tools())
    body = f"""  <header class="page-header">
    <p class="kicker">무료 도구</p>
    <h1>설치 없이 브라우저에서 바로 쓰는 학교 업무 도구</h1>
    <p class="lead">주소만 열면 바로 씁니다. 다운로드·설치·로그인·회원가입이 없고, 입력한 내용은 서버로 보내지 않고 브라우저 안에서만 처리합니다.</p>
  </header>
  <ul class="tool-grid">
{cards}
  </ul>
"""
    return page_shell(
        "무료 도구",
        "설치·로그인 없이 브라우저에서 바로 쓰는 교사 업무 도구 모음입니다: 교사·학생 복무·경조사 휴가 계산기(나이스 상신 가이드), 나이스에 없는 상장·증서 만들기(장학증서·감사장·공로상·학급 자체 상장), 교원 근무경력·정년·만기일 계산기, 학급 자리 배치기, 발표·모둠 랜덤 뽑기(교실 TV 크게 보기), 2026 생기부 자동 교정기, 학생 활동보고서 양식 생성기.",
        abs_url("/tools/"),
        body,
        body_class="page-tools page-wide",
    )


TOOLS = [
    {
        "slug": "activity-report",
        "template": "activity-report.html",
        "css": "activity-report.css",
        "js": ["activity-report.js"],
        "name": "학생 활동보고서 양식 생성기",
        "short": "활동보고서 양식",
        "color": "teal",
        "tags": ["A4 양식", "활동 유형 9종", "PDF 저장"],
        "home_desc": "활동 유형만 고르면 A4 활동보고서 양식이 만들어집니다",
        "desc": (
            "활동 유형을 고르고 필요한 항목만 체크하면 학생이 직접 채울 A4 활동보고서 "
            "양식이 만들어집니다. 설치와 로그인 없이 브라우저에서 인쇄하거나 PDF로 저장하세요."
        ),
    },
    {
        "slug": "neis-checker",
        "template": "neis-checker.html",
        "css": "neis-checker.css",
        "js": ["neis-rules.js", "neis-checker.js"],
        "name": "2026 생기부 자동 교정기",
        "short": "생기부 교정기",
        "color": "emerald",
        "tags": ["행특 900B", "기재 금지어", "맞춤법"],
        "home_desc": "바이트·기재 금지 표현·맞춤법을 한 번에 검사",
        "desc": (
            "나이스에 붙여 넣을 문장을 넣으면 2026학년도 기재요령 기준으로 나이스 바이트와 "
            "기재 금지 표현, 문체, 맞춤법을 한 번에 검사합니다. 브라우저 안에서만 동작하고 "
            "입력한 문장을 서버로 보내지 않습니다."
        ),
    },
    {
        "slug": "seat-chart",
        "template": "seat-chart.html",
        "css": "seat-chart.css",
        "js": ["seat-core.js", "seat-chart.js"],
        "name": "학급 자리 배치기",
        "short": "자리 배치기",
        "color": "violet",
        "tags": ["TV 크게 보기", "고정석", "A4 인쇄"],
        "home_desc": "조건에 맞춰 자리를 바꾸고 크게 보기·A4 인쇄",
        "seo_title": "학급 자리 배치기 — 조건부 자리 바꾸기·고정석·인쇄·이미지 저장 | 교사 자동화 연구소",
        "desc": (
            "설치·로그인 없이 주소만 열면 바로 쓰는 학급 자리 배치기입니다. 학생 명단을 붙여 넣고 "
            "고정석·앞자리 우선·떨어뜨리기 조건으로 자리를 바꿔 주며, 두 자리 맞바꾸기, "
            "교탁·학생 시점 전환, 크게 보기, A4 인쇄와 PNG 저장까지 브라우저 안에서 처리합니다."
        ),
    },
    {
        "slug": "career-calculator",
        "template": "career-calculator.html",
        "css": "career-calculator.css",
        "js": ["career-core.js", "career-calculator.js"],
        "name": "교원 근무경력·정년·만기일 계산기",
        "short": "경력·정년 계산기",
        "color": "coral",
        "tags": ["정년퇴직일", "전보 만기일", "경력 합산"],
        "home_desc": "근무경력·정년퇴직일·전보 만기일을 바로 계산",
        "seo_title": "교원 근무경력·정년·만기일 계산기 — 날짜 즉시 계산 | 교사 자동화 연구소",
        "desc": (
            "시작일·종료일을 넣으면 근무경력(복수 구간 합산·휴직 빼기), 생년월일을 넣으면 정년퇴직일"
            "(교육공무원법 제47조), 전입일과 만기 연수를 넣으면 학교·지역 전보 만기일을 바로 계산합니다. "
            "다운로드·설치·로그인 없이 주소 접속 즉시 사용하고, 입력한 날짜는 서버로 보내지 않습니다."
        ),
    },
    {
        "slug": "certificate-printer",
        "template": "certificate-printer.html",
        "css": "certificate-printer.css",
        "js": ["certificate-core.js", "certificate-printer.js"],
        "name": "나이스에 없는 상장·증서 만들기",
        "short": "장학·감사·학급상장",
        "color": "amber",
        "tags": ["공식 규격", "A4 일괄 인쇄", "명단 붙여넣기"],
        "home_desc": "명단을 붙여넣으면 장학증서·감사장·학급 상장 인쇄",
        "seo_title": "나이스에 없는 장학증서·감사장·공로상·학급 자체 상장 양식 — 명단 붙여넣고 A4 바로 인쇄 (무설치) | 교사 자동화 연구소",
        "desc": (
            "나이스에서 바로 출력되지 않는 장학증서·감사장·공로상·학생자치회 임명장·학급 자체 상장·동아리·봉사 확인서를 "
            "명단 붙여넣기만으로 A4 한 장씩 바로 인쇄하는 무료 웹 도구입니다. 장학증서 양식, 감사장 양식, 공로상 양식, "
            "학생자치회 상장, 학급 자체 상장(아침등교왕·급식클린상·질문왕·분위기메이커상 같은 학급 칭찬상), 동아리 임명장·"
            "활동 확인서를 제목·본문만 고쳐 바로 쓰고, 행마다 다른 수상명·본문, 세로/가로 A4, 테두리 6종(따뜻한 코랄·민트 포인트 포함), "
            "상단 배지, 글자·이미지 직인, 일련번호(제 2026-001 호)를 자동으로 넣습니다. 다운로드·설치·로그인 없이 주소 접속 "
            "즉시 사용하고, 이름과 명단은 서버로 보내지 않고 브라우저 안에서만 처리합니다."
        ),
        "faq": [
            (
                "나이스 상장과 무엇이 다른가요? 나이스에 없는 상장인가요?",
                "표창장·개근상처럼 나이스에서 바로 출력되는 공식 양식은 나이스에서 출력하세요. 이 도구는 나이스에서는 나오지 않는 "
                "장학증서·감사장·공로상·학생자치회 임명장·학급 자체 상장·동아리·봉사 확인서를 교사가 직접 문구를 정해 A4로 인쇄하는 데 맞췄습니다.",
            ),
            (
                "장학증서 양식은 어떻게 쓰나요?",
                "맨 위 양식 빠르게 고르기에서 장학증서를 누르고 제목·수상명(장학금 이름)·본문·발급인(예: 한빛고 장학회장)을 고친 뒤 "
                "명단에 수상명·학년반·이름·본문을 붙여넣습니다. 행마다 성적우수·모범·성장 장학금처럼 다른 수상명을 적으면 한 번에 여러 장이 나옵니다.",
            ),
            (
                "학급 자체 상장(칭찬상)은 어떻게 만드나요?",
                "학급 자체 상장 프리셋은 아침등교왕·급식클린상·질문왕·분위기메이커상처럼 칭호를 수상명 칸에, 한 줄 이유를 본문 칸에 적어 만듭니다. "
                "칭호가 제목 위 배지로 크게 들어가고, 따뜻한 코랄 테두리와 담임교사 발급인이 기본으로 잡힙니다.",
            ),
            (
                "감사장·공로상은 학부모나 외부 인사에게도 쓸 수 있나요?",
                "네. 감사장 프리셋은 위 분은 으로 시작하는 문구를 쓰고, 명단의 학년반(소속) 칸에 학부모·진로멘토단·지역 강사처럼 소속을 적으면 됩니다. "
                "공로상은 학생자치회·동아리·학교 발전에 공로가 큰 학생에게 쓰고, 학생자치회 임명장은 회장·부회장·부서장 임명에 씁니다.",
            ),
            (
                "테두리와 배지로 디자인을 바꿀 수 있나요?",
                "테두리는 클래식 금색·네이비·따뜻한 코랄·민트 포인트·미니멀·테두리 없음 6종이고, 상단 배지 문구에 {{수상명}}을 넣으면 "
                "행마다 다른 칭호가 띠로 들어갑니다. 세로/가로 A4, 글자 크기, 본문 줄 간격도 조절할 수 있습니다.",
            ),
            (
                "엑셀이나 구글 시트 명단은 어떻게 붙여넣나요?",
                "엑셀·구글 시트에서 명단 범위를 복사해 명단 칸에 그대로 붙여넣으면 한 줄이 상장 한 장이 됩니다. "
                "탭이나 쉼표로 구분한 칸을 읽고, 머리글 줄(수상명, 학년반, 이름, 본문)이 있으면 이름으로 열을 찾습니다. "
                "머리글이 없으면 열 해석에서 1열 이름만, 2열 학년반·이름, 3열, 4열 형식을 고를 수 있습니다.",
            ),
            (
                "설치나 회원가입, 로그인이 필요한가요?",
                "아니요. 주소만 열면 바로 쓸 수 있고 설치·로그인·회원가입이 없습니다. 학생 이름과 명단, 올린 직인 이미지는 "
                "외부 서버로 전송되지 않고 브라우저 안에서만 처리되며, 새로고침하면 모두 사라집니다.",
            ),
            (
                "A4 한 장에 몇 명까지 인쇄되나요? 페이지는 어떻게 나뉘나요?",
                "한 장에 한 명씩 들어가고, 인원수만큼 A4 페이지가 자동으로 나뉩니다. 세로와 가로 방향을 고를 수 있으며, "
                "인쇄 대화상자에서 용지를 A4로, 머리글 및 바닥글은 끄면 여분의 글자 없이 상장만 깔끔하게 나옵니다.",
            ),
            (
                "일련번호 제 2026-001 호는 자동으로 올라가나요?",
                "네. 일련번호 표시를 켜고 연도와 시작 번호를 정하면 명단 순서대로 제 2026-001 호, 제 2026-002 호처럼 자동으로 "
                "올라갑니다. 본문·제목에 일련번호 변수를 넣어 원하는 자리에 표시할 수도 있고, 표시를 끄면 번호 없이 인쇄됩니다.",
            ),
            (
                "직인(도장)은 어떻게 넣나요?",
                "직인 표시를 켜면 발급인 이름 뒤에 인을 붙여 붉은 원형 글자 직인을 그립니다. 직인 이미지 선택으로 학교 직인 "
                "PNG 파일을 고르면 그 이미지가 들어가며, 이미지는 서버로 전송되지 않고 브라우저 메모리에만 머뭅니다.",
            ),
        ],
    },
    {
        "slug": "leave-guide",
        "template": "leave-guide.html",
        "css": "leave-guide.css",
        "js": ["leave-core.js", "leave-guide.js"],
        "name": "교사·학생 복무·경조사 휴가 계산기",
        "short": "복무·경조사 가이드",
        "color": "blue",
        "tags": ["공휴일 제외", "나이스 상신", "학생 출석인정"],
        "home_desc": "경조사 휴가 일수와 나이스 상신 가이드를 한 화면에",
        "seo_title": "교사·학생 경조사 휴가 계산기 — 토·일·공휴일 빼고 일수 계산·나이스 상신 가이드 (무설치) | 교사 자동화 연구소",
        "desc": (
            "경조사 종류와 날짜를 고르면 토요일·일요일·법정공휴일(2026~2027년 대체공휴일 포함)을 빼고 "
            "실제 휴가 기간과 일수를 계산해 주는 교사·학생 복무 가이드입니다. 교사 경조사 특별휴가(별표 2)와 "
            "나이스 상신 경로·사유 문구·증빙 체크리스트, 학생 출석인정 결석(재량휴업일 반영)과 담임 출결 처리·"
            "학부모 안내 문구, 육아시간·모성보호시간·임신검진휴가·배우자 임신검진 동행휴가·육아휴직 2026년 "
            "기준을 한 화면에 정리했습니다. 다운로드·설치·로그인 없이 주소 접속 즉시 사용하고 입력한 날짜는 "
            "서버로 보내지 않습니다."
        ),
        "faq": [
            (
                "경조사휴가에서 토요일·일요일·공휴일도 휴가 일수에 들어가나요?",
                "「국가공무원 복무규정」 제22조에 따라 휴가기간 중의 토요일·공휴일(일요일 포함)은 휴가 일수에 "
                "산입하지 않습니다. 금요일 조부모상(3일)이면 금·월·화로 3일을 쓰는 식입니다. 다만 같은 사유 "
                "특별휴가가 30일 이상 이어지면 토요일·공휴일을 산입합니다.",
            ),
            (
                "사망 경조사휴가는 사망일 다음 날부터 사용할 수 있나요?",
                "네. 사망으로 인한 경조사휴가는 사유가 발생한 날(사망일 또는 장례일) 또는 사망일 다음 날부터 "
                "사용할 수 있습니다. 장례일로 바꾸면 이를 증빙하는 자료를 요구할 수 있습니다.",
            ),
            (
                "원격지 가산은 어떻게 적용되나요?",
                "가장 빠른 교통수단으로도 왕복 8시간 이상 소요되는 원격지이면 실제 왕복에 필요한 일수를 2일 "
                "범위에서 더할 수 있습니다. 입양은 원격지 가산 대상이 아니고, 본인 결혼은 결혼식장을 기준으로 합니다.",
            ),
            (
                "학생 출석인정 결석에서 재량휴업일도 빼고 세나요?",
                "네. 2026학년도 학교생활기록부 기재요령 [별표 8]은 경조사 일수에 재량휴업일과 공휴일 및 "
                "토요일을 산입하지 않도록 정하고 있습니다. 이 도구는 재량휴업일을 직접 추가해 빼고 계산합니다. "
                "출석인정 결석은 결석일수 미산입·개근 영향 없음이며 출결 특기사항에 사유를 적지 않습니다.",
            ),
            (
                "배우자 출산 경조사휴가는 며칠이고 나누어 쓸 수 있나요?",
                "2025.2.11. 개정으로 20일(한 번에 둘 이상 출산하면 25일)입니다. 출산예정일 30일 전부터 출산 후 "
                "120일(다태아 150일) 이내에 3회(다태아 5회)까지 나누어 사용할 수 있습니다.",
            ),
            (
                "육아시간은 만 5세 이하·24개월이 맞나요?",
                "아니요. 2024.7.2. 개정으로 만 8세 이하 또는 초등학교 2학년 이하 자녀를 두면 자녀 1명당 "
                "36개월 범위에서 1일 최대 2시간(유급)의 육아시간을 쓸 수 있습니다. 20일을 쓰면 1개월로 차감하고, "
                "방학 같은 비근무일은 차감되지 않습니다.",
            ),
            (
                "나이스에서 복무 신청은 어디로 들어가나요?",
                "나이스 → 기본메뉴 → 복무 → 개인근무상황관리 → 신청에서 대분류 특별휴가·소분류 경조사휴가를 "
                "고르고 기간·사유를 입력합니다. 결재선은 학교 위임전결규정에 따라 다르며, 화면 이름은 나이스 개편에 "
                "따라 조금 달라질 수 있습니다.",
            ),
            (
                "이 도구의 계산 결과를 그대로 휴가 승인에 써도 되나요?",
                "참고용 안내입니다. 시도교육청 지침과 단위학교 학업성적관리규정·내규, 학교 복무담당·인사담당의 "
                "안내가 우선합니다. 공휴일 데이터는 2026~2027년만 들어 있고 임시공휴일은 포함하지 않았습니다.",
            ),
        ],
    },
    {
        "slug": "random-picker",
        "template": "random-picker.html",
        "css": "random-picker.css",
        "js": ["random-core.js", "random-picker.js"],
        "name": "발표·모둠 랜덤 뽑기",
        "short": "발표·모둠 뽑기",
        "color": "violet",
        "icon": "shuffle",
        "breadcrumb": True,
        "tags": ["교실 TV 크게 보기", "중복 없이 뽑기", "모둠 균등 편성"],
        "home_desc": "발표자 뽑기·순서 정하기·모둠 편성을 교실 TV 크게 보기로",
        "seo_title": "발표·모둠 랜덤 뽑기 — 교실 발표자 뽑기·순서 정하기·모둠 편성 프로그램 (무설치, TV 크게 보기) | 교사 자동화 연구소",
        "desc": (
            "교실 발표자 뽑기, 전체 순서 정하기, 모둠 편성 프로그램을 한 화면에서 쓰는 무설치 랜덤 뽑기 웹툴입니다. "
            "주소만 열면 익명 번호 1번~30번으로 바로 뽑을 수 있고, 뽑힌 사람은 자동으로 빠지며 1~5명까지 한 번에 뽑습니다. "
            "모둠 수(2~10모둠)나 모둠당 인원으로 인원을 고르게 나누고, 남/여·역할 태그가 있으면 균형 있게 배정합니다. "
            "교실 TV·전자칠판에 띄우는 크게 보기(전체화면)와 순서·모둠 복사·텍스트 저장·A4 인쇄까지 지원하며, "
            "입력한 이름은 서버로 전송하지 않고 브라우저 안에서만 처리합니다."
        ),
        "faq": [
            (
                "발표자 뽑기에서 같은 사람이 계속 걸리지 않게 할 수 있나요?",
                "네. '이미 뽑힌 사람은 빼기'가 기본으로 켜져 있어 뽑힌 사람은 다음 뽑기 대상에서 자동으로 빠집니다. "
                "[되돌리기]로 마지막 뽑기를 취소하거나 [기록 초기화]로 전원을 다시 넣을 수 있고, "
                "체크를 끄면 이미 뽑힌 사람도 다시 뽑힐 수 있습니다.",
            ),
            (
                "교실 TV나 전자칠판에 크게 띄워서 보여 줄 수 있나요?",
                "네. [크게 보기]를 누르면 브라우저 전체화면과 함께 초대형 글씨로 결과가 보여 맨 뒷자리에서도 읽을 수 있습니다. "
                "화면을 누르거나 스페이스바로 뽑고, Esc로 빠져나옵니다. 전체화면이 막히는 환경에서도 화면 가득 보기로 동작합니다.",
            ),
            (
                "모둠 편성은 인원이 고르게 나뉘나요? 모둠 수는 몇 개까지 되나요?",
                "모둠 수는 2~10모둠, 또는 모둠당 인원(2~20명) 기준으로 고를 수 있습니다. 30명을 4모둠으로 나누면 8·8·7·7처럼 "
                "모둠 간 인원 차이가 1명을 넘지 않게 균등하게 배정합니다.",
            ),
            (
                "남녀나 역할을 골고루 나누려면 어떻게 입력하나요?",
                "이름 뒤에 남 또는 여를 붙이면(예: 김민준 남) 성별 태그로 읽고, 이름:역할 형식(예: 박도윤:기록)으로 적으면 역할 태그가 됩니다. "
                "모둠 편성에서 [남녀 균형]이나 [역할 균형]을 고르면 각 모둠에 태그가 고르게 퍼지도록 배정합니다. 태그가 없으면 단순 랜덤으로 편성합니다.",
            ),
            (
                "학생 이름을 넣으면 개인정보가 서버로 전송되나요?",
                "아니요. 입력한 이름과 명단은 외부 서버로 전송되지 않고 이 브라우저 안에서만 처리됩니다(서버 전송 0). "
                "[브라우저에 저장]을 누를 때만 이 기기의 localStorage에 남고 다른 기기에서는 보이지 않으며, [저장 삭제]로 바로 지울 수 있습니다.",
            ),
            (
                "설치나 회원가입, 로그인이 필요한가요?",
                "아니요. 주소만 열면 바로 쓸 수 있고 설치·로그인·회원가입이 없습니다. 처음에는 익명 번호 1번~30번이 채워져 있어 "
                "명단을 넣지 않고도 발표자 뽑기·순서 정하기·모둠 편성을 바로 써 볼 수 있습니다.",
            ),
            (
                "뽑은 순서나 모둠 결과를 복사·인쇄해서 나눠 줄 수 있나요?",
                "네. 순서 정하기는 전체 순서를 한 번에 복사하거나 텍스트 파일(.txt)로 저장하고 A4로 인쇄할 수 있습니다. "
                "모둠 편성은 '1모둠: 이름, 이름…' 형식으로 복사하거나 모둠 카드 그대로 A4 한 장에 인쇄하고, "
                "발표자 뽑기 기록도 복사·인쇄할 수 있습니다.",
            ),
            (
                "모둠에서 학생끼리 자리를 바꾸거나 다른 모둠으로 옮길 수 있나요?",
                "네. 학생을 한 번 누른 뒤 바꿀 학생을 누르면 두 학생이 자리를 맞바꿉니다(터치 화면 동작). "
                "마우스로는 학생을 끌어 다른 학생에게 놓아 바꾸거나, 다른 모둠 칸에 끌어다 놓아 옮길 수 있습니다. "
                "뽑기 결과는 무작위(중복 없는 무작위 표본)로 정해지므로 누를 때마다 달라집니다.",
            ),
        ],
    },
]

# 홈 런처·도구 목록·글 하단 스트립에서 보여 주는 순서 (검색 수요·시즌 우선)
HOME_TOOL_ORDER = [
    "neis-checker",
    "leave-guide",
    "certificate-printer",
    "seat-chart",
    "random-picker",
    "career-calculator",
    "activity-report",
]


def ordered_tools() -> list[dict]:
    """HOME_TOOL_ORDER 순으로 정렬한 TOOLS (목록에 없는 도구는 뒤에 붙인다)."""
    by_slug = {t["slug"]: t for t in TOOLS}
    ordered = [by_slug[slug] for slug in HOME_TOOL_ORDER if slug in by_slug]
    ordered += [t for t in TOOLS if t["slug"] not in HOME_TOOL_ORDER]
    return ordered


def build_404() -> str:
    body = f"""  <section class="notfound">
    <p class="kicker">404</p>
    <h1>찾는 페이지가 없습니다</h1>
    <p>주소가 바뀌었거나 글이 내려갔을 수 있습니다. 아래에서 다시 찾아보세요.</p>
    <p class="nf-links">
      <a class="btn" href="{rel('/')}">홈으로</a>
      <a class="btn ghost" href="{rel('/downloads/')}">자료실</a>
    </p>
  </section>
"""
    return page_shell(
        "페이지를 찾을 수 없습니다", "요청한 페이지가 없습니다.",
        abs_url("/404.html"), body,
    )


def build_rss(posts: list[dict]) -> str:
    now = datetime.now(KST)
    items = []
    for p in posts:
        items.append(
            f"""    <item>
      <title>{esc(p['title'])}</title>
      <link>{esc(abs_url('/posts/' + p['slug'] + '/'))}</link>
      <guid isPermaLink="true">{esc(abs_url('/posts/' + p['slug'] + '/'))}</guid>
      <pubDate>{format_datetime(p['date'])}</pubDate>
      <category>{esc(p['category_name'])}</category>
      <description>{esc(p['description'])}</description>
    </item>"""
        )
    return f"""<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>{esc(SITE_NAME)}</title>
    <link>{esc(abs_url('/'))}</link>
    <description>{esc(CFG.get('description', ''))}</description>
    <language>ko</language>
    <lastBuildDate>{format_datetime(now)}</lastBuildDate>
    <atom:link href="{esc(abs_url('/rss.xml'))}" rel="self" type="application/rss+xml"/>
{chr(10).join(items)}
  </channel>
</rss>
"""


def build_sitemap(posts: list[dict]) -> str:
    urls = [("/", None)]
    urls += [("/tools/", None)]
    urls += [(f"/tools/{spec['slug']}/", None) for spec in TOOLS]
    urls += [("/about/", None), ("/downloads/", None)]
    filled = {p["category"] for p in posts}
    urls += [(f"/category/{c['slug']}/", None) for c in CATEGORIES if c["slug"] in filled]
    urls += [(f"/posts/{p['slug']}/", p["date"]) for p in posts]
    entries = []
    for path, date in urls:
        last = f"<lastmod>{date:%Y-%m-%d}</lastmod>" if date else ""
        entries.append(
            f"  <url><loc>{esc(abs_url(path))}</loc>{last}"
            f"<changefreq>{'daily' if path == '/' else 'monthly'}</changefreq>"
            f"<priority>{'1.0' if path == '/' else '0.7'}</priority></url>"
        )
    return (
        '<?xml version="1.0" encoding="UTF-8"?>\n'
        '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
        + "\n".join(entries)
        + "\n</urlset>\n"
    )


def build_robots() -> str:
    return f"User-agent: *\nAllow: /\n\nSitemap: {abs_url('/sitemap.xml')}\n"


FAVICON = """<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
  <rect width="64" height="64" rx="16" fill="#0B8A5B"/>
  <path d="M18 42V22h6l8 13 8-13h6v20h-5V30l-7 11h-4l-7-11v12z" fill="#fff"/>
</svg>
"""


# --------------------------------------------------------------------------
def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--clean", action="store_true", help="dist/ 를 지우고 다시 만듭니다")
    args = ap.parse_args()

    if args.clean and DIST.exists():
        shutil.rmtree(DIST)
    DIST.mkdir(parents=True, exist_ok=True)

    all_posts = load_posts()
    drafts = [p for p in all_posts if p["draft"]]
    posts = [p for p in all_posts if not p["draft"]]

    written = 0

    def write(path: str, text: str) -> None:
        nonlocal written
        target = DIST / path
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(text, encoding="utf-8")
        written += 1

    def copy_asset(src: Path) -> None:
        nonlocal written
        target = DIST / "static" / src.relative_to(STATIC)
        target.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(src, target)
        written += 1

    # 홈
    write("index.html", build_home(posts))

    # 글
    for idx, post in enumerate(posts):
        newer = posts[idx - 1] if idx > 0 else None
        older = posts[idx + 1] if idx + 1 < len(posts) else None
        write(f"posts/{post['slug']}/index.html", build_post(post, newer, older))

    # 카테고리
    for cat in CATEGORIES:
        cat_posts = [p for p in posts if p["category"] == cat["slug"]]
        write(f"category/{cat['slug']}/index.html", build_category(cat, cat_posts))

    # 고정 페이지
    about = load_page("about")
    write("about/index.html", build_simple_page(about, "/about/", "소개"))

    downloads = load_page("downloads")
    write("downloads/index.html", build_downloads(downloads))

    write("tools/index.html", build_tools_index())
    for spec in TOOLS:
        write(f"tools/{spec['slug']}/index.html", build_tool(spec))

    write("404.html", build_404())
    write("rss.xml", build_rss(posts))
    write("sitemap.xml", build_sitemap(posts))
    write("robots.txt", build_robots())
    write("CNAME", urlparse(BASE_URL).netloc + "\n")
    write(".nojekyll", "")
    write("static/favicon.svg", FAVICON)
    for src in sorted(STATIC.rglob("*")):
        if src.is_file():
            copy_asset(src)

    print(f"빌드 완료: {written}개 파일, 공개 글 {len(posts)}편"
          + (f", 초안 {len(drafts)}편(제외)" if drafts else ""))
    for d in drafts:
        print(f"  - 초안: {d['path'].name} ({d['title']})")
    return 0


if __name__ == "__main__":
    sys.exit(main())
