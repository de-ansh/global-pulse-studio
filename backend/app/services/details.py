"""Detail checks for one statement, without AI: quoted words against its sources, people's roles against
Wikidata, and economic figures against IMF and World Bank data.

Findings are shown next to the AI check for the editor to read; nothing here changes a verdict. Every outside
lookup is best-effort: a failure becomes a line in ``errors`` instead of failing the whole check.
"""
import asyncio
import logging
import re
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional, Tuple

import httpx

from app.services.verifier import _normalize, source_text

logger = logging.getLogger(__name__)

# Wikimedia's policy (https://w.wiki/4wJS): name/version (contact) library/version, or requests get 403.
USER_AGENT = f"GlobalPulseStudio/1.0 (https://pulse.signalworklabs.dev) python-httpx/{httpx.__version__}"
WIKIDATA_API = "https://www.wikidata.org/w/api.php"
IMF_API = "https://www.imf.org/external/datamapper/api/v1/{code}/{iso3}"
WORLD_BANK_API = "https://api.worldbank.org/v2/country/{iso3}/indicator/{code}"
WORLD_BANK_COUNTRIES = "https://api.worldbank.org/v2/country"
MAX_PEOPLE = 4
MAX_COUNTRIES = 2


def client() -> httpx.AsyncClient:
    return httpx.AsyncClient(timeout=15.0, headers={"User-Agent": USER_AGENT}, follow_redirects=True)


# ---------------------------------------------------------------- quotes

# Double quotes, or single quotes where an apostrophe between letters ("haven't", "Trump's") doesn't end the quote.
QUOTE_RE = re.compile(r"[\"“]([^\"“”]{3,400})[\"”]|(?<!\w)['‘]((?:[^'‘’\n]|(?<=\w)['’](?=\w)){3,400})['’](?!\w)")


def quoted_passages(text: str) -> List[str]:
    """Words inside quotation marks, three words or more (shorter ones are usually terms, not quotes)."""
    quotes = [(double or single).strip() for double, single in QUOTE_RE.findall(text or "")]
    return [q for q in quotes if len(q.split()) >= 3]


def check_quotes(text: str, sources: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    """Each quote, and the first source that contains it word for word (ignoring case and quote style)."""
    texts = [(s, _normalize(source_text(s))) for s in sources]
    rows = []
    for quote in quoted_passages(text):
        needle = _normalize(quote).strip(" .,;:")
        hit = next((s for s, body in texts if needle and needle in body), None)
        rows.append({"quote": quote, "found_in": {k: hit.get(k) for k in ("id", "title", "outlet", "url")} if hit else None})
    return rows


# ---------------------------------------------------------------- people (Wikidata)

TITLE_WORDS = (
    "President|Prime Minister|Minister|Secretary|Chancellor|King|Queen|Leader|Governor|Ambassador|Senator|"
    "Speaker|Spokesperson|Spokesman|Chairman|Chair|Commander|General|Admiral|Mayor|Envoy|Director"
)
NAME = r"[A-Z][a-zA-Z'’.-]+"
PERSON_RE = re.compile(rf"\b(?P<title>(?:[A-Z][a-z]+ ){{0,2}}(?:{TITLE_WORDS}))\s+(?P<name>{NAME}(?:\s+{NAME}){{0,2}})")


def titled_people(text: str) -> List[Tuple[str, str]]:
    """(title, name) pairs like ("Treasury Secretary", "Scott Bessent"), first mention of each name."""
    seen, out = set(), []
    for m in PERSON_RE.finditer(text or ""):
        name = m.group("name").rstrip(".'’")
        if name not in seen:
            seen.add(name)
            out.append((m.group("title"), name))
    return out[:MAX_PEOPLE]


def _wd_time(snaks: Dict[str, Any], prop: str) -> Optional[str]:
    for snak in snaks.get(prop, []):
        value = ((snak.get("datavalue") or {}).get("value") or {}).get("time")
        if value:
            return value.lstrip("+")[:10]
    return None


def roles_from_claims(claims: Dict[str, Any], today: str) -> List[Dict[str, Any]]:
    """Positions held (P39) with start and end dates; a role with no end date, or one in the future, is current."""
    roles = []
    for c in claims.get("P39", []):
        if c.get("rank") == "deprecated":
            continue
        qid = (((c.get("mainsnak") or {}).get("datavalue") or {}).get("value") or {}).get("id")
        if not qid:
            continue
        quals = c.get("qualifiers") or {}
        end = _wd_time(quals, "P582")
        roles.append({"id": qid, "start": _wd_time(quals, "P580"), "end": end, "current": not end or end > today})
    return roles


def title_matches(title: str, roles: List[Dict[str, Any]]) -> Optional[bool]:
    """Does a current role contain the title's head word ("Secretary" in "Secretary of the Treasury")? None if no roles."""
    current = [r for r in roles if r["current"]]
    if not roles:
        return None
    head = title.split()[-1].lower()
    return any(head in (r.get("label") or "").lower() for r in current)


async def _wikidata(http: httpx.AsyncClient, **params: Any) -> Dict[str, Any]:
    res = await http.get(WIKIDATA_API, params={"format": "json", **params})
    res.raise_for_status()
    return res.json()


async def check_person(http: httpx.AsyncClient, title: str, name: str, today: str) -> Dict[str, Any]:
    found = await _wikidata(http, action="wbsearchentities", search=name, language="en", type="item", limit=5)
    ids = [r["id"] for r in found.get("search", [])]
    row: Dict[str, Any] = {"name": name, "title": title, "wikidata_url": None, "label": None, "roles": [], "matches": None}
    if not ids:
        return row
    entities = (await _wikidata(http, action="wbgetentities", ids="|".join(ids), props="claims|labels", languages="en")).get("entities", {})
    is_human = lambda e: any(((c.get("mainsnak") or {}).get("datavalue") or {}).get("value", {}).get("id") == "Q5" for c in e.get("claims", {}).get("P31", []))
    person = next((entities[i] for i in ids if i in entities and is_human(entities[i])), None)
    if not person:
        return row
    roles = roles_from_claims(person.get("claims", {}), today)
    if roles:
        labels = (await _wikidata(http, action="wbgetentities", ids="|".join({r["id"] for r in roles}), props="labels", languages="en")).get("entities", {})
        for r in roles:
            r["label"] = ((labels.get(r["id"]) or {}).get("labels", {}).get("en") or {}).get("value")
    roles.sort(key=lambda r: r["start"] or "", reverse=True)
    roles.sort(key=lambda r: not r["current"])  # stable: current roles first, each group newest first
    row.update(
        wikidata_url=f"https://www.wikidata.org/wiki/{person['id']}",
        label=(person.get("labels", {}).get("en") or {}).get("value"),
        roles=[r for r in roles if r["label"]][:5],
        matches=title_matches(title, [r for r in roles if r["label"]]),
    )
    return row


# ---------------------------------------------------------------- official statistics (IMF, World Bank)

# (name, pattern, IMF DataMapper code, World Bank code, unit). Population has no IMF series in people.
INDICATORS = [
    ("Inflation", r"\binflation\b", "PCPIPCH", "FP.CPI.TOTL.ZG", "%"),
    ("Unemployment", r"\bunemploy\w*|\bjobless", "LUR", "SL.UEM.TOTL.ZS", "%"),
    ("GDP growth", r"\b(?:gdp|economy|economic)\b[^.]{0,40}\b(?:grew|grow|growth|expand\w*|shr[ai]nk\w*|contract\w*)", "NGDP_RPCH", "NY.GDP.MKTP.KD.ZG", "%"),
    ("Government debt", r"\b(?:public|government|national|sovereign)\s+debt\b", "GGXWDG_NGDP", "GC.DOD.TOTL.GD.ZS", "% of GDP"),
    ("Population", r"\bpopulation\b", None, "SP.POP.TOTL", "people"),
]

# Short names and adjectives the World Bank list spells differently.
COUNTRY_ALIASES = {
    "us": "USA", "u.s.": "USA", "united states": "USA", "america": "USA", "american": "USA",
    "uk": "GBR", "britain": "GBR", "british": "GBR", "russia": "RUS", "russian": "RUS", "iranian": "IRN",
    "chinese": "CHN", "indian": "IND", "pakistani": "PAK", "israeli": "ISR", "ukrainian": "UKR", "turkey": "TUR",
    "turkish": "TUR", "syria": "SYR", "syrian": "SYR", "south korea": "KOR", "north korea": "PRK", "vietnam": "VNM",
    "egypt": "EGY", "egyptian": "EGY", "venezuela": "VEN", "german": "DEU", "french": "FRA", "japanese": "JPN",
    "saudi": "SAU", "saudi arabia": "SAU", "iraqi": "IRQ", "afghan": "AFG", "brazilian": "BRA", "mexican": "MEX",
    "laos": "LAO", "czech republic": "CZE", "taiwan": "TWN", "yemen": "YEM", "yemeni": "YEM", "lebanese": "LBN",
}
_countries: Dict[str, str] = {}
_names: Dict[str, str] = {}  # ISO3 -> short display name

WORD_NUMBERS = {w: i for i, w in enumerate("zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen".split())}
WORD_NUMBERS.update({w: 10 * (i + 2) for i, w in enumerate("twenty thirty forty fifty sixty seventy eighty ninety".split())})
PERCENT_RE = re.compile(r"(\d+(?:\.\d+)?|(?:[a-z]+[- ])?[a-z]+)\s*(?:%|percent\b|per cent\b)", re.IGNORECASE)


def text_percent(text: str) -> Optional[float]:
    """The first percentage in the text, in digits or words ("seventy-five percent")."""
    for m in PERCENT_RE.finditer(text or ""):
        raw = m.group(1).lower()
        try:
            return float(raw)
        except ValueError:
            parts = re.split(r"[- ]", raw)
            if all(p in WORD_NUMBERS for p in parts) and parts:
                return float(sum(WORD_NUMBERS[p] for p in parts))
    return None


async def country_codes(http: httpx.AsyncClient) -> Dict[str, str]:
    """Lower-case country name -> ISO3, from the World Bank list (aggregates dropped), fetched once per process."""
    if not _countries:
        res = await http.get(WORLD_BANK_COUNTRIES, params={"format": "json", "per_page": 400})
        res.raise_for_status()
        for c in res.json()[1]:
            if (c.get("region") or {}).get("id") == "NA":
                continue
            _countries[c["name"].lower()] = c["id"]
            _names[c["id"]] = c["name"].split(",")[0]
            _countries[c["name"].split(",")[0].lower()] = c["id"]  # "Iran, Islamic Rep." -> "iran"
        _countries.update(COUNTRY_ALIASES)
    return _countries


def mentioned_countries(text: str, codes: Dict[str, str]) -> List[Tuple[str, str]]:
    """(name as written, ISO3) in order of first mention, at most MAX_COUNTRIES."""
    text = text or ""
    lower, hits = text.lower(), []
    for name, iso3 in codes.items():
        if len(name) <= 2:  # "US", "UK": only in capitals, so the word "us" doesn't count
            m = re.search(rf"\b{re.escape(name.upper())}\b", text)
        else:
            m = re.search(rf"(?<![a-z]){re.escape(name)}(?![a-z])", lower)
        if m:
            hits.append((m.start(), name, iso3))
    out, seen = [], set()
    for _, name, iso3 in sorted(hits, key=lambda h: (h[0], -len(h[1]))):
        if iso3 not in seen:
            seen.add(iso3)
            out.append((name, iso3))
    return out[:MAX_COUNTRIES]


async def _imf(http: httpx.AsyncClient, code: str, iso3: str) -> List[Tuple[int, float]]:
    res = await http.get(IMF_API.format(code=code, iso3=iso3))
    res.raise_for_status()
    series = ((res.json().get("values") or {}).get(code) or {}).get(iso3) or {}
    return [(int(y), float(v)) for y, v in series.items() if v is not None]


async def _world_bank(http: httpx.AsyncClient, code: str, iso3: str) -> List[Tuple[int, float]]:
    res = await http.get(WORLD_BANK_API.format(iso3=iso3, code=code), params={"format": "json", "mrv": 8})
    res.raise_for_status()
    body = res.json()
    rows = body[1] if isinstance(body, list) and len(body) > 1 and body[1] else []
    return [(int(r["date"]), float(r["value"])) for r in rows if r.get("value") is not None]


def pick_years(series: List[Tuple[int, float]], wanted: List[int], this_year: int) -> List[Tuple[int, float]]:
    """The years the text names, else the latest two up to this year (later IMF years are projections)."""
    by_year = dict(series)
    named = [(y, by_year[y]) for y in wanted if y in by_year]
    return named or sorted([(y, v) for y, v in by_year.items() if y <= this_year], reverse=True)[:2]


def _shared(cache: Dict[Any, Any], key: Any, make) -> "asyncio.Future":
    """One lookup per key per run: lines that name the same person or country share the request."""
    if key not in cache:
        cache[key] = asyncio.ensure_future(make())
    return cache[key]


async def check_stats(http: httpx.AsyncClient, text: str, this_year: int, errors: List[str], cache: Optional[Dict[Any, Any]] = None) -> List[Dict[str, Any]]:
    sentences = re.split(r"(?<=[.!?])\s+", text or "")
    indicators = [(i, [x for x in sentences if re.search(i[1], x, re.IGNORECASE)]) for i in INDICATORS]
    indicators = [(i, found) for i, found in indicators if found]
    if not indicators:
        return []
    codes = await country_codes(http)
    rows = []
    for (name, _, imf_code, wb_code, unit), found in indicators:
        # The country and figure come from the sentence that names the indicator, else from the whole text.
        scope = " ".join(found)
        countries = mentioned_countries(scope, codes) or mentioned_countries(text, codes)
        figure = text_percent(scope)
        years = sorted({int(y) for y in re.findall(r"\b(19[5-9]\d|20[0-4]\d)\b", scope)})
        for written, iso3 in countries:
            values = []
            for source, fetch, code in (("IMF", _imf, imf_code), ("World Bank", _world_bank, wb_code)):
                if not code:
                    continue
                try:
                    series = await _shared(cache if cache is not None else {}, (source, code, iso3), lambda: fetch(http, code, iso3))
                except (httpx.HTTPError, ValueError, KeyError, TypeError):
                    errors.append(f"{source} data for {written.title()} could not be loaded.")
                    continue
                values += [{"source": source, "year": y, "value": round(v, 2), "estimate": source == "IMF" and y >= this_year}
                           for y, v in pick_years(series, years, this_year)]
            text_figure = figure if unit.startswith("%") else None
            close = None
            if text_figure is not None and values:
                close = any(abs(v["value"] - text_figure) <= max(1.0, 0.1 * abs(v["value"])) for v in values)
            rows.append({"indicator": name, "country": _names.get(iso3, written.title()), "iso3": iso3,
                         "unit": unit, "text_figure": text_figure, "close": close, "values": values})
    return rows


# ---------------------------------------------------------------- all together

async def check_details(
    text: str, sources: List[Dict[str, Any]], *, http: Optional[httpx.AsyncClient] = None, cache: Optional[Dict[Any, Any]] = None,
) -> Dict[str, Any]:
    """Quotes, people and statistics for one statement. Never raises for an outside service being down.

    Pass one ``http`` client and ``cache`` dict when checking many lines, so repeated names and countries are looked up once.
    """
    if http is None:
        async with client() as own:
            return await check_details(text, sources, http=own, cache=cache)
    cache = {} if cache is None else cache
    now = datetime.now(timezone.utc)
    errors: List[str] = []

    async def person(title: str, name: str):
        try:
            found = await _shared(cache, ("person", name), lambda: check_person(http, title, name, now.date().isoformat()))
        except (httpx.HTTPError, ValueError, KeyError, TypeError):
            errors.append(f"Wikidata could not be reached for {name}.")
            return None
        # The lookup is shared, but whether the title fits depends on how this line words it.
        return {**found, "title": title, "matches": title_matches(title, found["roles"]) if found["roles"] else found["matches"]}

    async def statistics():
        try:
            return await check_stats(http, text, now.year, errors, cache)
        except (httpx.HTTPError, ValueError, KeyError, TypeError, IndexError):
            errors.append("The country list for official statistics could not be loaded.")
            return []

    found = await asyncio.gather(*(person(t, n) for t, n in titled_people(text)), statistics())
    return {"quotes": check_quotes(text, sources), "people": [p for p in found[:-1] if p], "stats": found[-1], "errors": errors}


def warnings(result: Dict[str, Any]) -> List[str]:
    """Plain-language problems from check_details, for a script line's check. Outside-service errors are left out."""
    out = [f"Quote not found word for word in the cited sources: “{q['quote']}”" for q in result["quotes"] if not q["found_in"]]
    for p in result["people"]:
        if p["matches"] is False:
            current = "; ".join(r["label"] for r in p["roles"] if r["current"]) or "none"
            out.append(f"Wikidata lists no current “{p['title'].split()[-1]}” role for {p['name']} (current: {current}).")
    for st in result["stats"]:
        if st["close"] is False:
            figures = ", ".join(f"{v['value']:g}{st['unit']} ({v['source']} {v['year']}{' est.' if v['estimate'] else ''})" for v in st["values"])
            out.append(f"{st['indicator']} in {st['country']}: the line says {st['text_figure']:g}{st['unit']}; official figures are {figures}.")
    return out


# ---------------------------------------------------------------- web archive

SAVE_URL = "https://web.archive.org/save"
SAVE_STATUS_URL = "https://web.archive.org/save/status/{job}"
CDX_URL = "https://web.archive.org/cdx/search/cdx"


async def latest_snapshot(http: httpx.AsyncClient, url: str) -> Optional[str]:
    """The newest existing Wayback copy of a page that loaded (HTTP 200), or None."""
    res = await http.get(CDX_URL, params={"url": url, "output": "json", "limit": "-1", "filter": "statuscode:200", "fl": "timestamp,original"})
    res.raise_for_status()
    rows = res.json() if res.text.strip() else []
    return f"https://web.archive.org/web/{rows[1][0]}/{rows[1][1]}" if len(rows) > 1 else None


async def save_snapshot(http: httpx.AsyncClient, url: str, keys: str, *, polls: int = 20, wait: float = 3.0) -> Optional[str]:
    """Ask Save Page Now (needs archive.org keys "access:secret") for a fresh copy; None if it fails or times out."""
    auth = {"Accept": "application/json", "Authorization": f"LOW {keys}"}
    res = await http.post(SAVE_URL, data={"url": url}, headers=auth)
    res.raise_for_status()
    job = res.json().get("job_id")
    for _ in range(polls if job else 0):
        await asyncio.sleep(wait)
        status = (await http.get(SAVE_STATUS_URL.format(job=job), headers=auth)).json()
        if status.get("status") == "success":
            return f"https://web.archive.org/web/{status['timestamp']}/{status.get('original_url') or url}"
        if status.get("status") == "error":
            return None
    return None


async def archive_page(url: str, keys: str = "") -> Dict[str, Any]:
    """{archive_url, saved}: a fresh copy when keys are set and saving works, else the newest existing copy."""
    async with client() as http:
        if keys:
            try:
                saved = await save_snapshot(http, url, keys)
                if saved:
                    return {"archive_url": saved, "saved": True}
            except (httpx.HTTPError, ValueError, KeyError):
                logger.warning("Save Page Now failed for an archive request")
        return {"archive_url": await latest_snapshot(http, url), "saved": False}
