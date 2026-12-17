import json
import os

import firebase_admin
from firebase_admin import credentials, firestore

def get_db():
    if not firebase_admin._apps:
        raw = os.getenv("FIREBASE_SERVICE_ACCOUNT")
        path = os.getenv("GOOGLE_APPLICATION_CREDENTIALS")
        if raw:
            cred = credentials.Certificate(json.loads(raw))
        elif path:
            cred = credentials.Certificate(path)
        else:
            raise RuntimeError("Set FIREBASE_SERVICE_ACCOUNT or GOOGLE_APPLICATION_CREDENTIALS.")
        firebase_admin.initialize_app(cred, {
            "projectId": os.getenv("FIREBASE_PROJECT_ID") or None
        })
    return firestore.client()

def is_admin(user_id: int) -> bool:
    allowed = os.getenv("ADMIN_IDS", "").strip()
    if not allowed:
        return True
    return str(user_id) in {item.strip() for item in allowed.split(",") if item.strip()}
