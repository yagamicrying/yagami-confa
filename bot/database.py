from datetime import datetime, timezone
from config import get_db

def _user(uid):
    return get_db().collection("confa_bot_users").document(str(uid))

def create_order(uid, data):
    now = datetime.now(timezone.utc)
    payload = {**data, "status": "active", "created_at": now, "closed_at": None}
    ref = _user(uid).collection("orders").document()
    ref.set(payload)
    return ref.id

def list_orders(uid, status):
    docs = _user(uid).collection("orders").where("status", "==", status).stream()
    rows = [{"id": d.id, **d.to_dict()} for d in docs]
    rows.sort(key=lambda x: x.get("created_at") or datetime.min.replace(tzinfo=timezone.utc), reverse=True)
    return rows

def get_order(uid, order_id):
    snap = _user(uid).collection("orders").document(order_id).get()
    return {"id": snap.id, **snap.to_dict()} if snap.exists else None

def close_order(uid, order_id):
    ref = _user(uid).collection("orders").document(order_id)
    if not ref.get().exists:
        return False
    ref.update({"status": "closed", "closed_at": datetime.now(timezone.utc)})
    return True

def add_expense(uid, data):
    payload = {**data, "created_at": datetime.now(timezone.utc)}
    _user(uid).collection("expenses").document().set(payload)

def list_expenses(uid):
    docs = _user(uid).collection("expenses").stream()
    rows = [d.to_dict() for d in docs]
    rows.sort(key=lambda x: x.get("date", ""), reverse=True)
    return rows
