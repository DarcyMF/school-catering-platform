"""
Supabase sync client for Catering.
Keeps Supabase in sync with the SQLite backend.
All calls are fire-and-forget (background threads) so they never block API responses.
"""
import os, threading, uuid as _uuid
from datetime import datetime, timezone

SUPABASE_URL = os.getenv("SUPABASE_URL", "")
SUPABASE_KEY = os.getenv("SUPABASE_KEY", "")


def _now_iso() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def _get_client():
    if not SUPABASE_URL or not SUPABASE_KEY:
        return None
    try:
        from supabase import create_client
        return create_client(SUPABASE_URL, SUPABASE_KEY)
    except Exception as e:
        print(f"[Supabase] client init error: {e}")
        return None


def _upsert(table: str, row: dict):
    sb = _get_client()
    if not sb:
        return
    try:
        sb.table(table).upsert(row).execute()
        print(f"[Supabase] upserted {table} id={row.get('id')}")
    except Exception as e:
        print(f"[Supabase] upsert error ({table}): {e}")


def _run(fn, *args, **kwargs):
    threading.Thread(target=fn, args=args, kwargs=kwargs, daemon=True).start()


# ── Students ──────────────────────────────────────────────────────────────────

def _do_sync_student(student_id: str, name: str, school_id: str, year_level, notes: str, dietary_restrictions: list):
    sb = _get_client()
    if not sb:
        return
    try:
        sb.table("students").upsert({
            "id": student_id,
            "name": name,
            "school_id": school_id,
            "year_level": year_level,
            "notes": notes or "",
        }).execute()
        # Replace dietary restrictions
        sb.table("student_dietary_restrictions").delete().eq("student_id", student_id).execute()
        rows = [
            {"id": str(_uuid.uuid4()), "student_id": student_id, "restriction": r}
            for r in (dietary_restrictions or [])
        ]
        if rows:
            sb.table("student_dietary_restrictions").insert(rows).execute()
        print(f"[Supabase] synced student {student_id} ({name})")
    except Exception as e:
        print(f"[Supabase] sync_student error: {e}")


def sync_student(student_id: str, name: str, school_id: str, year_level=None, notes: str = "", dietary_restrictions: list = None):
    _run(_do_sync_student, student_id, name, school_id, year_level, notes, dietary_restrictions or [])


# ── Caterers ──────────────────────────────────────────────────────────────────

def sync_caterer(caterer_id: str, name: str, email: str = "", phone: str = "",
                 contact_person: str = "", address: str = "", notes: str = "", quality_rating: int = 5):
    row = {
        "id": caterer_id,
        "name": name,
        "email": email or "",
        "phone": phone or "",
        "contact_person": contact_person or "",
        "address": address or "",
        "notes": notes or "",
        "quality_rating": quality_rating,
    }
    _run(_upsert, "caterers", row)


# ── Menu items ────────────────────────────────────────────────────────────────

def _do_sync_menu_item(item_id: str, caterer_id: str, name: str, description: str,
                       estimated_cost: float, available: bool, dietary_tags: list, contains: list):
    sb = _get_client()
    if not sb:
        return
    try:
        sb.table("menu_items").upsert({
            "id": item_id,
            "caterer_id": caterer_id,
            "name": name,
            "description": description or "",
            "estimated_cost": estimated_cost,
            "available": available,
        }).execute()
        sb.table("menu_item_dietary_tags").delete().eq("menu_item_id", item_id).execute()
        tag_rows = [{"id": str(_uuid.uuid4()), "menu_item_id": item_id, "tag": t} for t in (dietary_tags or [])]
        if tag_rows:
            sb.table("menu_item_dietary_tags").insert(tag_rows).execute()
        sb.table("menu_item_contains").delete().eq("menu_item_id", item_id).execute()
        contains_rows = [{"id": str(_uuid.uuid4()), "menu_item_id": item_id, "ingredient": i} for i in (contains or [])]
        if contains_rows:
            sb.table("menu_item_contains").insert(contains_rows).execute()
        print(f"[Supabase] synced menu_item {item_id} ({name})")
    except Exception as e:
        print(f"[Supabase] sync_menu_item error: {e}")


def sync_menu_item(item_id: str, caterer_id: str, name: str, description: str = "",
                   estimated_cost: float = 10.0, available: bool = True,
                   dietary_tags: list = None, contains: list = None):
    _run(_do_sync_menu_item, item_id, caterer_id, name, description, estimated_cost, available,
         dietary_tags or [], contains or [])


# ── Sessions ──────────────────────────────────────────────────────────────────

def sync_session(session_id: str, school_id: str, caterer_id: str, day_of_week: str,
                 start_time: str = "", end_time: str = "", dinner_break_time: str = "",
                 building: str = "", room: str = "", onsite_manager_id: str = "",
                 status: str = "active"):
    row = {
        "id": session_id,
        "school_id": school_id,
        "caterer_id": caterer_id,
        "day_of_week": day_of_week,
        "start_time": start_time or "",
        "end_time": end_time or "",
        "dinner_break_time": dinner_break_time or "",
        "building": building or "",
        "room": room or "",
        "onsite_manager_id": onsite_manager_id or None,
        "status": status,
    }
    row = {k: v for k, v in row.items() if v is not None}
    _run(_upsert, "sessions", row)


# ── AI Log ───────────────────────────────────────────────────────────────────

def sync_ai_log(log_id: str, tag: str, model: str, prompt_preview: str, response_preview: str,
                input_tokens, output_tokens, status: str, error, called_at: str):
    row = {
        "id": log_id,
        "tag": tag,
        "model": model,
        "prompt_preview": prompt_preview or "",
        "response_preview": response_preview or "",
        "input_tokens": input_tokens,
        "output_tokens": output_tokens,
        "status": status,
        "error": error,
        "called_at": called_at,
    }
    row = {k: v for k, v in row.items() if v is not None}
    _run(_upsert, "ai_log", row)


# ── Orders ────────────────────────────────────────────────────────────────────

def sync_order(order_id: str, status: str, caterer_name: str = "", school: str = "",
               week_start: str = "", total_meals: int = 0):
    row = {
        "id": order_id,
        "status": status,
        "caterer_name": caterer_name,
        "school": school,
        "week_start_date": week_start or None,
        "total_meals": total_meals,
        "last_updated": _now_iso(),
    }
    row = {k: v for k, v in row.items() if v is not None}
    _run(_upsert, "orders", row)


def sync_delivery(order_id: str, caterer_name: str = "", school: str = "",
                  arrived_on_time: bool = True, items_correct: bool = True,
                  missing_count: int = 0, quality_issue: bool = False, manager_notes: str = ""):
    row = {
        "id": order_id,
        "status": "arrived",
        "caterer_name": caterer_name,
        "school": school,
        "arrived_on_time": arrived_on_time,
        "items_correct": items_correct,
        "missing_count": missing_count,
        "quality_issue": quality_issue,
        "manager_notes": manager_notes,
        "delivered_at": _now_iso(),
        "last_updated": _now_iso(),
    }
    _run(_upsert, "orders", row)
