from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
import os

from backend import database
from backend.journey_report import router as journey_router
from backend.export_generator import router as export_router

# Initialize FastAPI App
app = FastAPI(title="ManualMate UX Audit Engine", version="1.0.0")

# Enable CORS for React local development
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],  # Enable all origins for local dev ease
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Initialize SQLite database schema
database.init_db()

# Create static directories
static_dir = os.path.join(os.path.dirname(os.path.abspath(__file__)), "static")
os.makedirs(os.path.join(static_dir, "screenshots"), exist_ok=True)

# Mount static files (screenshots, assets)
app.mount("/static", StaticFiles(directory=static_dir), name="static")

# Include Routers
app.include_router(journey_router)
app.include_router(export_router)

@app.get("/")
def index():
    return {"message": "ManualMate backend server running!"}
