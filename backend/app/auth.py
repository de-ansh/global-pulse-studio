"""Google sign-in: OAuth 2.0 Authorization Code flow with PKCE, via OpenID Connect.

The id_token comes straight from Google's token endpoint over TLS, so per OIDC Core 3.1.3.7 its claims are
trusted without a signature check; iss, aud, exp, nonce and email_verified are still validated. Session and
login-state cookies are HMAC-signed JSON, so there is no server-side session store.
shortcut: sign-out only clears the cookie; a copied session cookie stays valid until it expires. Add a
server-side session table if revocation is ever needed.
"""
from __future__ import annotations

import base64
import hashlib
import hmac
import json
import logging
import secrets
import time
from typing import Any, Dict, Optional
from urllib.parse import urlencode

import httpx
from fastapi import APIRouter, HTTPException, Request
from fastapi.responses import RedirectResponse

from app.config import settings

log = logging.getLogger(__name__)

AUTHORIZE_URL = "https://accounts.google.com/o/oauth2/v2/auth"
TOKEN_URL = "https://oauth2.googleapis.com/token"
ISSUERS = {"accounts.google.com", "https://accounts.google.com"}
SESSION_COOKIE = "gps_session"
STATE_COOKIE = "gps_oauth"
STATE_SECONDS = 600

router = APIRouter(prefix="/api/auth", tags=["Auth"])


def enabled() -> bool:
    return bool(settings.GOOGLE_CLIENT_ID)


def check_config() -> None:
    """Refuse to start half-configured, which would otherwise look protected while failing every login."""
    if not enabled():
        # A deployment that relied on the removed Basic auth must not come back up open.
        if settings.AUTH_PASSWORD:
            raise RuntimeError(
                "GPS_AUTH_PASSWORD is set, but HTTP Basic auth was removed. Configure Google sign-in "
                "(GPS_GOOGLE_CLIENT_ID and friends, see README) or remove GPS_AUTH_PASSWORD to run open."
            )
        return
    if settings.AUTH_PASSWORD:
        log.warning("GPS_AUTH_PASSWORD is ignored now that Google sign-in is configured; remove it.")
    missing = [
        name for name, value in (
            ("GPS_GOOGLE_CLIENT_SECRET", settings.GOOGLE_CLIENT_SECRET),
            ("GPS_SESSION_SECRET", settings.SESSION_SECRET),
            ("GPS_AUTH_ALLOWED_EMAILS", settings.AUTH_ALLOWED_EMAILS),
        ) if not value
    ]
    if missing:
        raise RuntimeError(f"Google sign-in is enabled but {', '.join(missing)} is not set.")


def _b64(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode()


def _unb64(text: str) -> bytes:
    return base64.urlsafe_b64decode(text + "=" * (-len(text) % 4))


def _mac(body: str) -> str:
    return _b64(hmac.new(settings.SESSION_SECRET.encode(), body.encode(), hashlib.sha256).digest())


def sign(payload: Dict[str, Any], seconds: float) -> str:
    body = _b64(json.dumps({**payload, "exp": time.time() + seconds}).encode())
    return f"{body}.{_mac(body)}"


def unsign(token: Optional[str]) -> Optional[Dict[str, Any]]:
    """The payload of a cookie this server signed and that has not expired, else None."""
    if not token or "." not in token:
        return None
    body, mac = token.rsplit(".", 1)
    if not hmac.compare_digest(mac.encode(), _mac(body).encode()):
        return None
    try:
        data = json.loads(_unb64(body))
    except ValueError:
        return None
    return data if data.get("exp", 0) > time.time() else None


def _allowed(email: str) -> bool:
    return email.lower() in {e.lower() for e in settings.AUTH_ALLOWED_EMAILS}


def session_email(request: Request) -> Optional[str]:
    data = unsign(request.cookies.get(SESSION_COOKIE))
    email = data.get("email") if data else None
    return email if email and _allowed(email) else None


def _cookie_args(max_age: int) -> Dict[str, Any]:
    secure = settings.OAUTH_REDIRECT_URI.startswith("https://")
    return {"max_age": max_age, "httponly": True, "samesite": "lax", "secure": secure, "path": "/"}


def http_client() -> httpx.AsyncClient:
    return httpx.AsyncClient(timeout=settings.REQUEST_TIMEOUT_SECONDS)


@router.get("/login")
async def login():
    if not enabled():
        raise HTTPException(status_code=404, detail="Sign-in is not configured.")
    state, nonce, verifier = (secrets.token_urlsafe(32) for _ in range(3))
    challenge = _b64(hashlib.sha256(verifier.encode()).digest())
    query = urlencode({
        "client_id": settings.GOOGLE_CLIENT_ID,
        "redirect_uri": settings.OAUTH_REDIRECT_URI,
        "response_type": "code",
        "scope": "openid email",
        "state": state,
        "nonce": nonce,
        "code_challenge": challenge,
        "code_challenge_method": "S256",
        "prompt": "select_account",
    })
    response = RedirectResponse(f"{AUTHORIZE_URL}?{query}", status_code=302)
    response.set_cookie(
        STATE_COOKIE, sign({"state": state, "nonce": nonce, "verifier": verifier}, STATE_SECONDS), **_cookie_args(STATE_SECONDS)
    )
    return response


def _denied(reason: str) -> HTTPException:
    return HTTPException(status_code=403, detail=f"Sign-in refused: {reason}.")


@router.get("/callback")
async def callback(request: Request, code: str = "", state: str = "", error: str = ""):
    if not enabled():
        raise HTTPException(status_code=404, detail="Sign-in is not configured.")
    pending = unsign(request.cookies.get(STATE_COOKIE))
    if error:
        raise _denied(f"Google returned {error[:64]}")
    if not pending or not code or not hmac.compare_digest(state.encode(), pending["state"].encode()):
        raise _denied("login state is missing, expired or does not match; start again from the app")

    try:
        async with http_client() as client:
            res = await client.post(TOKEN_URL, data={
                "code": code,
                "client_id": settings.GOOGLE_CLIENT_ID,
                "client_secret": settings.GOOGLE_CLIENT_SECRET,
                "redirect_uri": settings.OAUTH_REDIRECT_URI,
                "grant_type": "authorization_code",
                "code_verifier": pending["verifier"],
            })
    except httpx.HTTPError:
        raise HTTPException(status_code=502, detail="Could not reach Google to finish sign-in; try again.")
    if res.status_code != 200:
        raise _denied("Google did not accept the authorization code")
    try:
        claims = json.loads(_unb64(res.json()["id_token"].split(".")[1]))
        expires = float(claims["exp"])
    except (KeyError, IndexError, ValueError, TypeError, AttributeError):
        raise _denied("Google returned no usable identity")

    email = str(claims.get("email", "")).lower()
    if claims.get("iss") not in ISSUERS or claims.get("aud") != settings.GOOGLE_CLIENT_ID:
        raise _denied("identity token was not issued for this app")
    if expires < time.time() or not hmac.compare_digest(str(claims.get("nonce", "")).encode(), pending["nonce"].encode()):
        raise _denied("identity token is expired or replayed")
    if claims.get("email_verified") is not True:
        raise _denied("Google account email is not verified")
    if not _allowed(email):
        raise _denied(f"{email} is not on the allowed list")

    seconds = int(settings.SESSION_HOURS * 3600)
    response = RedirectResponse("/", status_code=302)
    response.set_cookie(SESSION_COOKIE, sign({"email": email}, seconds), **_cookie_args(seconds))
    response.delete_cookie(STATE_COOKIE, path="/")
    return response


@router.get("/me")
async def me(request: Request):
    """Who is signed in; auth=false when sign-in is not configured so the UI can hide the sign-out link."""
    return {"auth": enabled(), "email": session_email(request) if enabled() else None}


@router.get("/logout")
async def logout():
    response = RedirectResponse("/", status_code=302)
    response.delete_cookie(SESSION_COOKIE, path="/")
    return response
