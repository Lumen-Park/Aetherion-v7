from fastapi import APIRouter, HTTPException
from pydantic import BaseModel
from typing import Optional
from core.auth import AuthManager

router = APIRouter()


class LoginRequest(BaseModel):
    api_key: Optional[str] = None


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    role: str
    user: dict


@router.post("/login", response_model=TokenResponse)
async def login(request: LoginRequest):
    """With an access key. Devices sign in through /identity/login."""
    auth = AuthManager()

    # Login is turned off (ASCH_REQUIRE_AUTH=false): you're the admin.
    # The token isn't a secret, it just tells the dashboard to let you in.
    if not auth.auth_enabled:
        return TokenResponse(
            access_token="local", role="admin", user={"role": "admin"}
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
async def how_to_sign_in():
    auth = AuthManager()
    return {
        "auth_required": auth.auth_enabled,
        "server": auth.server_key(),
    }
