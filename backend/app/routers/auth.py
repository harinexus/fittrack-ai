from fastapi import APIRouter, Depends, status
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.deps import get_current_user
from app.models.user import User
from app.schemas.auth import (
    PasswordUpdateRequest,
    TokenResponse,
    UserAccountResponse,
    UserLoginRequest,
    UserRegisterRequest,
)
from app.services.auth_service import (
    authenticate_user,
    build_user_account_response,
    register_user,
    update_user_password,
)

router = APIRouter(prefix="/auth", tags=["Authentication"])


@router.post("/register", response_model=TokenResponse, status_code=status.HTTP_201_CREATED)
def register(payload: UserRegisterRequest, db: Session = Depends(get_db)) -> TokenResponse:
    """Create a new user account, profile, and baseline fitness goal."""
    return register_user(db, payload)


@router.post("/login", response_model=TokenResponse)
def login(payload: UserLoginRequest, db: Session = Depends(get_db)) -> TokenResponse:
    """Authenticate an existing user and return a Bearer JWT."""
    return authenticate_user(db, payload.email, payload.password)


@router.get("/me", response_model=UserAccountResponse)
def read_current_user(current_user: User = Depends(get_current_user)) -> UserAccountResponse:
    """Return the authenticated user's account, profile, and active goal."""
    return build_user_account_response(current_user)


@router.put("/password")
def change_password(
    payload: PasswordUpdateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict[str, str]:
    """Update the authenticated user's password after verifying the current one."""
    update_user_password(
        db,
        current_user,
        current_password=payload.current_password,
        new_password=payload.new_password,
    )
    return {"message": "Password updated successfully."}


@router.post("/logout")
def logout(current_user: User = Depends(get_current_user)) -> dict[str, str]:
    """Acknowledge client-side logout (JWT tokens are cleared by the client)."""
    return {"message": f"Logged out {current_user.email}."}
