from fastapi import APIRouter

from app.api.v1.endpoints import admin, assistant, auth, images, reports, screenings

api_router = APIRouter()
api_router.include_router(auth.router)
api_router.include_router(assistant.router)
api_router.include_router(admin.router)
api_router.include_router(reports.router)
api_router.include_router(images.router)
api_router.include_router(screenings.router)
