from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel
from typing import Optional
from api.origins import from_this_computer
from core.auth import LOCAL_ADMIN, AuthManager

router = APIRouter()


class LoginRequest(BaseModel):
    api_key: Optional[str] = None


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    role: str
    user: dict


@router.post("/login", response_model=TokenResponse)
async def login(request: LoginRequest, connection: Request):
    """With an access key. Devices sign in through /identity/login."""
    auth = AuthManager()

    # Login is turned off (ASCH_REQUIRE_AUTH=false): you're the admin.
    # The token isn't a secret, it just tells the dashboard to let you in.
    if not auth.auth_enabled:
        return TokenResponse(
            access_token="local", role="admin", user={"role": "admin"}
        )

    # other devices have to knock, this computer doesn't
    if (
        not request.api_key
        and auth.knocking
        and from_this_computer(connection)
    ):
        token = AuthManager.generate_jwt(LOCAL_ADMIN, "admin", auth.jwt_secret)
        return TokenResponse(
            access_token=token, role="admin", user={"role": "admin"}
        )

    if not request.api_key:
        raise HTTPException(status_code=400, detail="Missing api_key")
    auth_info = auth.verify_api_key(request.api_key)
    if not auth_info:
        raise HTTPException(status_code=401, detail="Invalid API key")
    jwt_token = AuthManager.generate_jwt(
        auth_info["sub"], auth_info["role"], auth.jwt_secret
    )
    return TokenResponse(
        access_token=jwt_token,
        role=auth_info["role"],
        user={"role": auth_info["role"]},
    )


@router.get("/providers")
async def how_to_sign_in(connection: Request):
    auth = AuthManager()
    here = auth.knocking and from_this_computer(connection)
    return {
        "auth_required": auth.auth_enabled and not here,
        "server": auth.server_key(),
        "knock": auth.knocking,
    }
