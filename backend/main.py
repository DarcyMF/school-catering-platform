"""
Catering Auto-Fill Backend
FastAPI service with Pydantic models + Claude API for intelligent data ingestion.

Usage:
  pip install fastapi uvicorn pydantic anthropic python-multipart
  python -m uvicorn backend.main:app --reload --port 8000
"""

from fastapi import FastAPI, HTTPException, Depends, Request
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field
from typing import Optional, List
from sqlalchemy.orm import Session, joinedload
import json, os, sys, hashlib, threading, time as time_mod, smtplib
from email.mime.text import MIMEText
from email.mime.multipart import MIMEMultipart
from datetime import datetime, timedelta
from zoneinfo import ZoneInfo

from dotenv import load_dotenv
load_dotenv()

SMTP_HOST = os.environ.get("SMTP_HOST", "smtp.gmail.com")
SMTP_PORT = int(os.environ.get("SMTP_PORT", "587"))
SMTP_EMAIL = os.environ.get("SMTP_EMAIL", "")
SMTP_PASSWORD = os.environ.get("SMTP_PASSWORD", "")

def send_email(to: str, subject: str, body: str, max_retries: int = 3) -> bool:
    if not SMTP_EMAIL or not SMTP_PASSWORD:
        print(f"[EMAIL:DEV] SMTP not configured. Marking as sent to {to}: {subject}")
        print(body[:1000])
        return True
    last_err = None
    for attempt in range(1, max_retries + 1):
        try:
            msg = MIMEMultipart()
            msg["From"] = SMTP_EMAIL
            msg["To"] = to
            msg["Subject"] = subject
            msg.attach(MIMEText(body, "plain"))
            with smtplib.SMTP(SMTP_HOST, SMTP_PORT) as server:
                server.starttls()
                server.login(SMTP_EMAIL, SMTP_PASSWORD)
                server.send_message(msg)
            print(f"[EMAIL] Sent to {to}: {subject}")
            return True
        except Exception as e:
            last_err = e
            if attempt < max_retries:
                time_mod.sleep(2 ** (attempt - 1))  # 1s, 2s backoff
            print(f"[EMAIL] Attempt {attempt}/{max_retries} failed: {e}")
    print(f"[EMAIL] All {max_retries} attempts failed for {to}: {last_err}")
    return False

def format_meal_order_email(caterer_name: str, school_name: str, session_day: str,
                            session_time: str, student_count: int, items: dict,
                            delivery_time: str, manager_name: str, manager_phone: str,
                            dietary_notes: dict, week_label: str,
                            school_address: str = "", entry_point: str = "",
                            vegetarian_counts: dict = None):
    """
    vegetarian_counts: {dish_name: count} for VO assignments. Each dish that has
    vegetarian versions gets an extra inline line: "Dish (VEGETARIAN VERSION) x N"
    immediately after the standard line.
    """
    veg = vegetarian_counts or {}
    lines = []
    for name, qty in items.items():
        lines.append(f"  {name} x {qty}")
        if name in veg:
            lines.append(f"  {name} (VEGETARIAN VERSION) x {veg[name]}")
    item_list = "\n".join(lines)

    dietary_list = "\n".join([f"  {count} x {tag}" for tag, count in dietary_notes.items()]) if dietary_notes else "  None"
    location_lines = ""
    if school_address:
        location_lines += f"Address:       {school_address}\n"
    if entry_point:
        location_lines += f"Entry point:   {entry_point}\n"

    return f"""Hi {caterer_name} Team,

Please find below the catering order for {school_name} for the week starting {week_label}.

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
DELIVERY DETAILS
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
School:        {school_name}
Session:       {session_day} {session_time}
Delivery time: {delivery_time}
{location_lines}
On-site manager: {manager_name}
Contact:         {manager_phone}

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
MEAL ORDER  ({student_count} students)
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
{item_list}

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
DIETARY REQUIREMENTS
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
{dietary_list}

Please confirm receipt of this order by replying to this email.

Thanks,
Catering Operations"""

def collect_vegetarian_counts(order_items) -> dict:
    """Return {dish_name: count} for VO-assigned vegetarian students."""
    counts: dict = {}
    for oi in order_items:
        notes = getattr(oi, "notes", None) or ""
        if "VEGETARIAN VERSION REQUIRED" in notes:
            dish_name = (oi.menu_item.name if oi.menu_item else None) or "Unknown dish"
            counts[dish_name] = counts.get(dish_name, 0) + 1
    return counts


def session_delivery_time(session):
    if not session:
        return ""
    if getattr(session, "delivery_time", None):
        return session.delivery_time
    break_time = session.dinner_break_time or ""
    try:
        parsed = datetime.strptime(break_time, "%H:%M")
        return (parsed - timedelta(minutes=10)).strftime("%H:%M")
    except Exception:
        return break_time or session.start_time or ""

def session_delivery_instructions(session):
    if not session:
        return ""
    configured = getattr(session, "delivery_instructions", None)
    if configured:
        return configured
    location = " ".join(part for part in [session.building or "", session.room or ""] if part).strip()
    return f"Deliver to {location}" if location else ""

def next_order_week_start(ref: Optional[datetime] = None):
    base = ref or datetime.utcnow()
    days_until_monday = (7 - base.weekday()) % 7
    if days_until_monday == 0:
        days_until_monday = 7
    return (base + timedelta(days=days_until_monday)).date()

def serialize_order(order):
    return {
        "id": order.id,
        "session_id": order.session_id,
        "caterer_id": order.caterer_id,
        "week_start_date": order.week_start_date,
        "status": order.status,
        "delivery_notes": order.delivery_notes or "",
        "total_meals": order.total_meals,
        "total_cost": order.total_cost,
        "created_at": order.created_at.isoformat() if order.created_at else "",
        "items": [{
            "id": item.id,
            "menu_item_id": item.menu_item_id,
            "menu_item_name": item.menu_item.name if item.menu_item else None,
            "student_id": item.student_id,
            "student_name": item.student.name if item.student else None,
            "quantity": item.quantity,
            "unit_price": item.unit_price,
            "dietary_tags": item.dietary_tags or [],
            "notes": item.notes or ""
        } for item in order.items]
    }

def build_order_groups(db, week_start: str):
    """Group approved meal requests by school+caterer with full session/manager/dietary context."""
    requests = db.query(MealRequest).options(
        joinedload(MealRequest.session), joinedload(MealRequest.menu_item)
    ).filter(
        MealRequest.week_start_date == week_start
    ).all()

    groups = {}
    for req in requests:
        mi = req.menu_item
        if not mi: continue
        cat = db.query(Caterer).filter(Caterer.id == mi.caterer_id).first()
        if not cat: continue
        sess = req.session
        if not sess: continue
        school = db.query(School).filter(School.id == sess.school_id).first()
        if not school: continue
        manager = db.query(OnsiteManager).filter(OnsiteManager.school_id == school.id).first()

        key = f"{school.name}|{cat.name}"
        if key not in groups:
            groups[key] = {
                "school_name": school.name,
                "school_address": school.address or "",
                "caterer_name": cat.name,
                "caterer_email": cat.email or "",
                "session_day": sess.day_of_week or "",
                "session_time": f"{sess.start_time or '?'} – {sess.end_time or '?'}",
                "delivery_time": session_delivery_time(sess),
                "manager_name": manager.name if manager else "",
                "manager_phone": manager.phone if manager else "",
                "items": {},
                "student_ids": set(),
                "dietary": {},
            }
        groups[key]["items"][mi.name] = groups[key]["items"].get(mi.name, 0) + 1
        groups[key]["student_ids"].add(req.student_id)
        student = db.query(Student).filter(Student.id == req.student_id).first()
        if student and student.dietary_restrictions:
            for tag in student.dietary_restrictions:
                label = tag.replace("-", " ").title()
                groups[key]["dietary"][label] = groups[key]["dietary"].get(label, 0) + 1

    return list(groups.values())

try:
    from .database import init_db, get_db, SessionLocal
    from .database import School, Student, Caterer, MenuItem, Session as DBSession, OnsiteManager, Order, OrderItem, Attendance, Exclusion, Absence, MealRating, MealRequest, StudentFeedback, WeeklyMenuConfig, CatererRequest, EmailTemplate, CatererOutreach, IncomingEmail, AILog
    from .order_generator import distribute_students_to_items, generate_order_summary, menu_item_meets_restrictions
    from .chat_ai import handle_chat_message, get_or_create_conversation
    from .geocoding_service import get_geocoding_service
except ImportError:
    from database import init_db, get_db, SessionLocal
    from database import School, Student, Caterer, MenuItem, Session as DBSession, OnsiteManager, Order, OrderItem, Attendance, Exclusion, Absence, MealRating, MealRequest, StudentFeedback, WeeklyMenuConfig, CatererRequest, EmailTemplate, CatererOutreach, IncomingEmail, AILog
    from order_generator import distribute_students_to_items, generate_order_summary, menu_item_meets_restrictions
    from chat_ai import handle_chat_message, get_or_create_conversation
    from geocoding_service import get_geocoding_service

init_db()

app = FastAPI(title="Catering Auto-Fill API", version="1.0")
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])

def send_weekly_orders_job(week_start: str, db):
    """
    Core logic for the Thursday 9 pm job.
    For every active session this week:
      - If no order exists → generate one.
      - If order is draft (not yet sent) → send the email.
    Logs every send attempt to the AI log.
    """
    import uuid as _uuid

    try:
        from order_generator import distribute_students_to_items, generate_order_summary
    except ImportError:
        from backend.order_generator import distribute_students_to_items, generate_order_summary

    sessions = db.query(DBSession).filter(DBSession.status == "active").all()
    print(f"[WEEKLY-SEND] Week {week_start} — checking {len(sessions)} active sessions")

    sent_count = 0
    skipped_count = 0
    error_count = 0

    for session in sessions:
        tag = f"session {session.id} ({session.day_of_week})"
        try:
            caterer = session.caterer
            if not caterer:
                print(f"[WEEKLY-SEND] {tag} — no caterer, skipping")
                skipped_count += 1
                continue

            caterer_email = (caterer.email or "").strip()
            if not caterer_email:
                print(f"[WEEKLY-SEND] {tag} — caterer has no email, skipping")
                skipped_count += 1
                continue

            # ── Find or generate the order ────────────────────────────────────
            order = db.query(Order).filter(
                Order.session_id == session.id,
                Order.week_start_date == week_start,
                Order.status != "cancelled",
            ).first()

            if order and order.status not in ("draft", "generated"):
                print(f"[WEEKLY-SEND] {tag} — order {order.id} already {order.status}, skipping")
                skipped_count += 1
                continue

            if not order:
                # Generate a new order
                menu_items = db.query(MenuItem).filter(
                    MenuItem.caterer_id == caterer.id,
                    MenuItem.available == True,
                ).all()
                if not menu_items:
                    print(f"[WEEKLY-SEND] {tag} — no menu items, skipping")
                    skipped_count += 1
                    continue

                active_students = [s for s in session.students if not s.opted_out_of_catering]
                if not active_students:
                    print(f"[WEEKLY-SEND] {tag} — no enrolled students, skipping")
                    skipped_count += 1
                    continue

                # Exclude absences for the specific session date
                day_offsets = {"Monday": 0, "Tuesday": 1, "Wednesday": 2, "Thursday": 3, "Friday": 4}
                try:
                    session_date = (
                        datetime.strptime(week_start, "%Y-%m-%d")
                        + timedelta(days=day_offsets.get(session.day_of_week, 0))
                    ).strftime("%Y-%m-%d")
                except Exception:
                    session_date = None

                absent_ids: set = set()
                if session_date:
                    absent_ids = {
                        a.student_id for a in db.query(Absence).filter(
                            Absence.session_id == session.id,
                            Absence.date == session_date,
                        ).all()
                    }

                student_dicts = [
                    {
                        "id": s.id,
                        "name": s.name,
                        "year_level": s.year_level,
                        "dietary_restrictions": s.dietary_restrictions or [],
                        "opted_out_of_catering": False,
                        "taste_preferences": s.taste_preferences or [],
                    }
                    for s in active_students
                    if s.id not in absent_ids
                ]
                if not student_dicts:
                    print(f"[WEEKLY-SEND] {tag} — all students absent, skipping")
                    skipped_count += 1
                    continue

                menu_item_dicts = [
                    {
                        "id": m.id,
                        "name": m.name,
                        "description": m.description or "",
                        "dietary_tags": m.dietary_tags or [],
                        "contains": m.contains or [],
                        "estimated_cost": m.estimated_cost,
                        "available": True,
                    }
                    for m in menu_items
                ]

                selections = db.query(MealRequest).filter(
                    MealRequest.session_id == session.id,
                    MealRequest.week_start_date == week_start,
                    MealRequest.status.in_(["pending", "approved", "selected"]),
                ).all()
                student_selections = {s.student_id: s.requested_menu_item_id for s in selections}

                order_item_dicts = distribute_students_to_items(
                    student_dicts, menu_item_dicts, session.id, week_start, student_selections
                )

                unassigned = [i for i in order_item_dicts if not i.get("menu_item_id")]
                if unassigned:
                    names = ", ".join(i["student_name"] for i in unassigned)
                    print(f"[WEEKLY-SEND] {tag} — {len(unassigned)} students unassigned ({names}), skipping")
                    skipped_count += 1
                    continue

                summary = generate_order_summary(order_item_dicts)
                order = Order(
                    id=str(_uuid.uuid4()),
                    session_id=session.id,
                    caterer_id=caterer.id,
                    week_start_date=week_start,
                    status="draft",
                    delivery_notes=session_delivery_instructions(session),
                    total_meals=summary["total_meals"],
                    total_cost=summary["total_cost"],
                )
                db.add(order)
                db.flush()
                for item_dict in order_item_dicts:
                    db.add(OrderItem(
                        id=item_dict["id"],
                        order_id=order.id,
                        menu_item_id=item_dict["menu_item_id"],
                        student_id=item_dict["student_id"],
                        quantity=item_dict["quantity"],
                        unit_price=item_dict["unit_price"],
                        dietary_tags=item_dict.get("dietary_tags", []),
                        notes=item_dict.get("notes", ""),
                    ))
                db.commit()
                db.refresh(order)
                print(f"[WEEKLY-SEND] {tag} — generated order {order.id} ({order.total_meals} meals)")

            # ── Build and send the email ───────────────────────────────────────
            school = session.school
            mgr = db.query(OnsiteManager).filter(
                OnsiteManager.school_id == session.school_id,
                OnsiteManager.is_active == True,
            ).first()

            item_counts: dict = {}
            dietary_counts: dict = {}
            for oi in order.items:
                mn = (oi.menu_item.name if oi.menu_item else None) or "Unknown"
                item_counts[mn] = item_counts.get(mn, 0) + oi.quantity
                for dtag in (oi.dietary_tags or []):
                    dietary_counts[str(dtag)] = dietary_counts.get(str(dtag), 0) + 1

            body = format_meal_order_email(
                caterer_name=caterer.name,
                school_name=school.name if school else "School",
                session_day=session.day_of_week or "",
                session_time=f"{session.start_time} – {session.end_time}" if session.start_time else "",
                student_count=order.total_meals or 0,
                items=item_counts,
                delivery_time=session_delivery_time(session),
                manager_name=mgr.name if mgr else "On-site Manager",
                manager_phone=mgr.phone if mgr else "",
                dietary_notes=dietary_counts,
                week_label=week_start,
                school_address=(getattr(school, "formatted_address", None) or school.address or "") if school else "",
                entry_point=session_delivery_instructions(session),
                vegetarian_counts=collect_vegetarian_counts(order.items),
            )

            subject = f"Catering Order – Catering – {school.name if school else 'School'} – Week {week_start}"
            sent = send_email(caterer_email, subject, body)
            ts = datetime.utcnow().isoformat()

            if sent:
                order.status = "sent"
                order.sent_at = datetime.utcnow()
                db.commit()
                log_email(caterer_email, subject, body, "sent")
                _write_ai_log(
                    "send-email", "system",
                    f"[AUTO] {tag} — order {order.id} — week {week_start}",
                    f"Sent to {caterer_email} at {ts}",
                    None, None, "ok",
                )
                print(f"[WEEKLY-SEND] {tag} — sent order {order.id} → {caterer_email} at {ts}")
                sent_count += 1
            else:
                _write_ai_log(
                    "send-email", "system",
                    f"[AUTO] {tag} — order {order.id} — week {week_start}",
                    f"FAILED to send to {caterer_email} at {ts}",
                    None, None, "error",
                    error="SMTP send failed after 3 retries",
                )
                print(f"[WEEKLY-SEND] {tag} — FAILED to send order {order.id} → {caterer_email}")
                error_count += 1

        except Exception as e:
            print(f"[WEEKLY-SEND] {tag} — unexpected error: {e}")
            error_count += 1

    print(f"[WEEKLY-SEND] Done — sent: {sent_count}, skipped: {skipped_count}, errors: {error_count}")


def run_weekly_catering_scheduler():
    """Background thread: Thursday 1:15 AM auto-approves meal requests; Thursday 9 PM auto-sends orders."""
    BRISBANE = ZoneInfo("Australia/Brisbane")

    def approve_meal_requests(db, week_start: str):
        pending = db.query(MealRequest).filter(
            MealRequest.week_start_date == week_start,
            MealRequest.status == "pending",
        ).all()
        for r in pending:
            r.status = "approved"
            r.updated_at = datetime.utcnow()
        db.commit()
        if pending:
            print(f"[AUTO-SCHEDULER] Approved {len(pending)} meal requests for week {week_start}")

    def scheduler_loop():
        last_approve_week = None
        last_send_week = None
        while True:
            try:
                now = datetime.now(BRISBANE)
                current_week = now.strftime("%Y-W%W")
                is_thursday = now.weekday() == 3

                # 1:15 AM Thursday — auto-approve pending meal requests
                if is_thursday and now.hour == 1 and now.minute >= 15 and last_approve_week != current_week:
                    print(f"[AUTO-SCHEDULER] Approve run — Thursday {now.strftime('%H:%M')} Brisbane")
                    db = SessionLocal()
                    try:
                        week_start = next_order_week_start(now).strftime("%Y-%m-%d")
                        approve_meal_requests(db, week_start)
                    finally:
                        db.close()
                    last_approve_week = current_week

                # 9:00 PM Thursday — auto-send unsent orders for the current week
                if is_thursday and now.hour == 21 and now.minute < 30 and last_send_week != current_week:
                    print(f"[AUTO-SCHEDULER] Weekly send run — Thursday {now.strftime('%H:%M')} Brisbane")
                    # Current week started on the Monday just passed
                    days_since_monday = now.weekday()  # Thursday = 3
                    week_start = (now - timedelta(days=days_since_monday)).strftime("%Y-%m-%d")
                    db = SessionLocal()
                    try:
                        send_weekly_orders_job(week_start, db)
                    finally:
                        db.close()
                    last_send_week = current_week

            except Exception as e:
                print(f"[AUTO-SCHEDULER] Loop error: {e}")
            time_mod.sleep(1800)

    t = threading.Thread(target=scheduler_loop, daemon=True)
    t.start()
    print("[AUTO-SCHEDULER] Started — Thursday 1:15 AM approves meal requests; Thursday 9:00 PM sends unsent orders")

START_PROMPT = """Hi! I'm your AI AutoFill Assistant, powered by Fireworks AI.

Just tell me what you need in plain English:
• "Add Park School, sessions Tue & Thu 3:30-5:30pm"
• "Add 3 students: Sarah Y10 veg, Tom Y11, Mia Y9 halal"
• "Add caterer Sushi Kitchen with Teriyaki Salmon $14"

Type done when finished, or back to edit."""

# ==============================
# Pydantic Models
# ==============================

class StudentModel(BaseModel):
    name: str
    school_name: str = Field(description="School name this student belongs to")
    year_level: int = Field(ge=7, le=12)
    dietary_restrictions: list[str] = Field(default_factory=list)
    taste_preferences: list[str] = Field(default_factory=list)
    notes: str = ""
    parent_name: str = ""
    parent_email: str = ""
    parent_phone: str = ""
    student_email: str = ""

class SchoolModel(BaseModel):
    name: str
    address: str = ""

class SessionModel(BaseModel):
    school_name: str
    day_of_week: str = Field(pattern="^(Monday|Tuesday|Wednesday|Thursday|Friday)$")
    start_time: str
    end_time: str
    dinner_break_time: str = "16:15"
    building: str = ""
    room: str = ""
    caterer_name: str = ""
    manager_name: str = ""

class MenuItemModel(BaseModel):
    caterer_name: str
    name: str
    description: str = ""
    dietary_tags: list[str] = Field(default_factory=list)
    contains: list[str] = Field(default_factory=list)
    estimated_cost: float = 10.0
    available: bool = True

class CatererModel(BaseModel):
    name: str
    email: str = ""
    phone: str = ""
    contact_person: str = ""
    address: str = ""
    notes: str = ""
    quality_rating: int = Field(default=0, ge=0, le=5)

class OnsiteManagerModel(BaseModel):
    name: str
    phone: str = ""
    email: str = ""
    school_name: str = ""
    default_day_of_week: str = "Monday"

class ExclusionModel(BaseModel):
    school_name: str
    date: str = ""
    reason: str = ""
    affected_year_levels: str = "All"

class AbsenceModel(BaseModel):
    student_name: str = ""
    school_name: str = ""
    date: str = ""
    reason: str = ""

class MealItem(BaseModel):
    itemName: str
    quantity: int
    dietaryTags: list[str] = Field(default_factory=list)

class DietaryRequirement(BaseModel):
    type: str
    count: int
    notes: str = ""

class ParsedData(BaseModel):
    confidence: float = 0.0
    extractedFields: list[str] = Field(default_factory=list)
    warnings: list[str] = Field(default_factory=list)

class CateringRequestModel(BaseModel):
    id: str = Field(default_factory=lambda: f"req-{os.urandom(4).hex()}")
    emailSubject: str
    emailBody: str
    emailFrom: str
    emailDate: str
    school: str
    sessionDate: str
    sessionDayOfWeek: str = Field(pattern="^(Monday|Tuesday|Wednesday|Thursday|Friday)$")
    sessionTime: str
    caterer: str
    catererEmail: str = ""
    catererPhone: str = ""
    status: str = Field(default="pending", pattern="^(pending|accepted|sent|error)$")
    deliveryTime: str
    createdAt: str = Field(default_factory=lambda: __import__('datetime').datetime.now().isoformat())
    acceptedAt: str = ""
    mealCount: int
    students: list[str] = Field(default_factory=list)
    meals: list[MealItem] = Field(default_factory=list)
    dietaryRequirements: list[DietaryRequirement] = Field(default_factory=list)
    building: str
    room: str
    address: str = ""
    onsiteManagerName: str
    onsiteManagerPhone: str
    onsiteManagerEmail: str
    deliveryInstructions: str = ""
    specialNotes: str = ""
    parsedData: ParsedData = Field(default_factory=ParsedData)
    linkedSessionId: str = ""
    linkedCatererId: str = ""
    linkedSchoolId: str = ""

class AutoFillInput(BaseModel):
    text: str = Field(description="Natural language text to parse into structured data")
    source: str = Field(default="manual", description="manual, email, or file")

class AutoFillOutput(BaseModel):
    students: list[StudentModel] = Field(default_factory=list)
    schools: list[SchoolModel] = Field(default_factory=list)
    sessions: list[SessionModel] = Field(default_factory=list)
    caterers: list[CatererModel] = Field(default_factory=list)
    menu_items: list[MenuItemModel] = Field(default_factory=list)
    managers: list[OnsiteManagerModel] = Field(default_factory=list)
    exclusions: list[ExclusionModel] = Field(default_factory=list)
    absences: list[AbsenceModel] = Field(default_factory=list)

class WeeklyMenuConfigModel(BaseModel):
    session_id: str
    week_start_date: str
    available_item_ids: List[str] = []
    status: str = "open"
    lock_deadline: Optional[str] = None
    send_time_override: Optional[str] = None
    created_by: Optional[str] = None

ANTHROPIC_API_KEY = os.environ.get("ANTHROPIC_API_KEY", "")
ANTHROPIC_MODEL = os.environ.get("ANTHROPIC_MODEL", "claude-haiku-4-5-20251001")
_RUNTIME_AI_KEY = ""  # overridable at runtime via /api/settings

def _get_ai_key() -> str:
    return _RUNTIME_AI_KEY or ANTHROPIC_API_KEY

def _write_ai_log(tag: str, model: str, prompt: str, response: str, input_tokens, output_tokens, status: str, error=None):
    import uuid as _uuid_mod
    entry_id = str(_uuid_mod.uuid4())
    db = SessionLocal()
    try:
        entry = AILog(
            id=entry_id,
            tag=tag or "api",
            model=model,
            prompt_preview=(prompt or "")[:300],
            response_preview=(response or "")[:300],
            input_tokens=input_tokens,
            output_tokens=output_tokens,
            status=status,
            error=error[:200] if error else None,
            called_at=datetime.utcnow(),
        )
        db.add(entry)
        db.commit()
    except Exception as _e:
        print(f"[AILog] write error: {_e}")
        db.rollback()
    finally:
        db.close()
    # Sync to Supabase in background
    try:
        from supabase_client import sync_ai_log as _sb_ai
    except ImportError:
        try:
            from backend.supabase_client import sync_ai_log as _sb_ai
        except ImportError:
            _sb_ai = None
    if _sb_ai:
        _sb_ai(entry_id, tag or "api", model, (prompt or "")[:300], (response or "")[:300],
               input_tokens, output_tokens, status, error[:200] if error else None,
               datetime.utcnow().isoformat())


def log_operation(tag: str, description: str, result: str = "", status: str = "ok", error: str = None):
    """Log a non-Claude backend operation (order gen, email send, etc.) to the AI log."""
    _write_ai_log(tag, "system", description, result, None, None, status, error)

def call_ai(prompt: str, system_prompt: str = "", max_tokens: int = 4096, tag: str = "") -> str:
    key = _get_ai_key()
    if not key:
        _write_ai_log(tag, ANTHROPIC_MODEL, prompt, "(no API key — used regex fallback)", None, None, "fallback")
        return json.dumps(fallback_parse(prompt))

    import anthropic
    client = anthropic.Anthropic(api_key=key)
    kwargs = {"model": ANTHROPIC_MODEL, "max_tokens": max_tokens, "messages": [{"role": "user", "content": prompt}]}
    if system_prompt:
        kwargs["system"] = system_prompt
    try:
        response = client.messages.create(**kwargs)
        text = response.content[0].text
        _write_ai_log(tag, ANTHROPIC_MODEL, prompt, text, response.usage.input_tokens, response.usage.output_tokens, "ok")
        return text
    except Exception as exc:
        _write_ai_log(tag, ANTHROPIC_MODEL, prompt, "", None, None, "error", str(exc))
        raise


def fallback_parse(text: str) -> dict:
    """Regex-based fallback parser when Claude API is not available."""
    import re
    
    result = {"students": [], "schools": [], "sessions": [], "caterers": [], "menu_items": [], "managers": [], "exclusions": [], "absences": []}
    
    # Extract school names
    school_patterns = re.findall(r"([A-Z][a-z]+ (?:College|School|High School|Academy))", text)
    seen = set()
    for sp in school_patterns:
        if sp not in seen:
            seen.add(sp)
            result["schools"].append({"name": sp, "address": ""})
    
    # Extract students: Name (Y12), Name Y11, Name (12)
    student_patterns = re.findall(r"([A-Z][a-z]+ [A-Z][a-z]+)\s*(?:\(?(?:Year|Y)?\s*(\d{1,2})\)?)?", text)
    for name, year in student_patterns:
        if len(name) > 5 and name not in ["Student", "Parent", "Subjects", "Dietary"]:
            result["students"].append({"name": name, "school_name": "", "year_level": int(year) if year and year.isdigit() else 10, "dietary_restrictions": [], "notes": ""})
    
    # Extract dietary info
    diet_patterns = re.findall(r"([A-Z][a-z]+ [A-Z][a-z]+).*?(?:Dietary[:\s]*)?(\w+(?: [A-Z]\w+)*)", text)
    
    # Extract session info
    day_patterns = re.findall(r"(Monday|Tuesday|Wednesday|Thursday|Friday)\s*[-–]\s*(\d{1,2}:\d{2})", text)
    for day, time in day_patterns:
        result["sessions"].append({"school_name": "", "day_of_week": day, "start_time": time, "end_time": "", "dinner_break_time": "16:15"})
    
    # Extract caterers
    caterer_keywords = ["Caterer:", "Catering by", "Menu by", "Serves:"]
    for kw in caterer_keywords:
        matches = re.findall(f"{kw}\\s*([A-Z][a-zA-Z\\s]+)", text)
        for m in matches:
            name = m.strip().rstrip(".")
            if name and len(name) > 3:
                result["caterers"].append({"name": name, "email": "", "phone": "", "contact_person": "", "notes": ""})
    
    # Extract prices
    price_patterns = re.findall(r"\$(\d+\.?\d*)", text)
    
    return result

AUTO_FILL_PROMPT = """You are a data extraction assistant for Catering Education, a company running after-school tutoring sessions with dinner catering.

Analyze the following text and extract ALL structured data. Return ONLY valid JSON matching this schema:

{
  "students": [{"name": "...", "school_name": "...", "year_level": 10, "dietary_restrictions": [], "taste_preferences": [], "notes": "", "parent_name": "", "parent_email": "", "parent_phone": ""}],
  "schools": [{"name": "...", "address": ""}],
  "sessions": [{"school_name": "...", "day_of_week": "Monday", "start_time": "15:30", "end_time": "17:30", "dinner_break_time": "16:15", "building": "", "room": "", "caterer_name": "", "manager_name": ""}],
  "caterers": [{"name": "...", "email": "", "phone": "", "contact_person": "", "address": "", "notes": "", "quality_rating": 0}],
  "menu_items": [{"caterer_name": "...", "name": "...", "description": "", "dietary_tags": [], "contains": [], "estimated_cost": 10.0, "available": true}],
  "managers": [{"name": "...", "phone": "", "email": "", "school_name": "", "default_day_of_week": "Monday"}],
  "exclusions": [{"school_name": "...", "date": "", "reason": "", "affected_year_levels": "All"}],
  "absences": [{"student_name": "...", "school_name": "...", "date": "", "reason": ""}]
}

Rules:
1. Parse dietary restrictions from text like "Halal", "Vegetarian", "No Beef" into dietary_restrictions array
2. Parse "No Fish", "No Shellfish", "Nut Free" into notes or dietary_restrictions
3. "Opted out of Catering" → notes field
4. Extract school names, session days, times from headers like "School Name - Day"
5. Caterer menus list items with prices - extract all
6. Session exclusions (cancelled dates) → exclusions array  
7. Student absences → absences array
8. Include ALL data found - be comprehensive
9. If unsure about a field, use empty string or empty list
10. OUTPUT ONLY THE JSON - no explanation text

Text to analyze:
"""

@app.post("/api/auto-fill", response_model=AutoFillOutput)
async def auto_fill(input: AutoFillInput):
    try:
        result_text = call_ai(AUTO_FILL_PROMPT + input.text, tag="auto-fill")
        # Extract JSON from response (handle possible markdown)
        if "```json" in result_text:
            result_text = result_text.split("```json")[1].split("```")[0]
        elif "```" in result_text:
            result_text = result_text.split("```")[1].split("```")[0]
        result_text = result_text.strip()
        data = json.loads(result_text)
        return AutoFillOutput(**data)
    except json.JSONDecodeError as e:
        raise HTTPException(status_code=422, detail=f"Failed to parse Claude response: {e}. Response: {result_text[:500]}")
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

async def email_auto_fill(input: AutoFillInput):
    try:
        result_text = call_ai(AUTO_FILL_PROMPT + input.text, tag="email-auto-fill")
        if "```json" in result_text:
            result_text = result_text.split("```json")[1].split("```")[0]
        elif "```" in result_text:
            result_text = result_text.split("```")[1].split("```")[0]
        data = json.loads(result_text.strip())
        return AutoFillOutput(**data)
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

GENERATE_PROMPT = """You are a school operations planner for Catering Education. Generate a complete dataset of Australian schools, students, caterers, menus, and sessions from this request. Output ONLY valid JSON.

Request: """

@app.post("/api/generate", response_model=AutoFillOutput)
async def generate(input: AutoFillInput):
    try:
        result_text = call_ai(GENERATE_PROMPT + input.text, tag="generate")
        if "```json" in result_text:
            result_text = result_text.split("```json")[1].split("```")[0]
        elif "```" in result_text:
            result_text = result_text.split("```")[1].split("```")[0]
        data = json.loads(result_text.strip())
        return AutoFillOutput(**data)
    except:
        return AutoFillOutput()


MENU_PROMPT = "What would you like to add? | 1. School | 2. Caterer | 3. Student | Type a number or 'done'."

def parse_conversation(conversation: str) -> dict:
    import re
    collected = {"schools": [], "sessions": [], "caterers": [], "menu_items": [], "students": [], "managers": []}
    
    lines = conversation.split("\n")
    exchanges = []
    current = {"assistant": "", "user": ""}
    for line in lines:
        line = line.strip()
        if line.startswith("Assistant:"):
            if current["assistant"] or current["user"]:
                exchanges.append(current)
            current = {"assistant": line.replace("Assistant:", "", 1).strip(), "user": ""}
        elif line.startswith("User:"):
            current["user"] = line.replace("User:", "", 1).strip()
    if current["assistant"] or current["user"]:
        exchanges.append(current)
    
    current_school = None
    current_caterer = None
    current_student = None
    
    for ex in exchanges:
        a = ex["assistant"].lower()
        u = ex["user"]
        
        if "name of the school" in a and u:
            current_school = {"name": u, "address": ""}
            collected["schools"].append(current_school)
        elif "address" in a and "school" in a and u and current_school:
            current_school["address"] = u
        elif "day" in a and "week" in a and u:
            days = re.findall(r"(Monday|Tuesday|Wednesday|Thursday|Friday)", u)
            sn = current_school["name"] if current_school else "Unknown"
            for d in (days if days else ["Monday"]):
                collected["sessions"].append({"school_name": sn, "day_of_week": d, "start_time": "15:30", "end_time": "17:30", "dinner_break_time": "16:15", "building": "Main", "room": "101"})
        elif "time" in a and "run" in a and u:
            times = re.findall(r"(\d{1,2}:\d{2})", u)
            if len(times) >= 2:
                for s in collected["sessions"]:
                    if s["start_time"] == "15:30":
                        s["start_time"] = times[0]
                        s["end_time"] = times[1]
        elif ("building" in a or "room" in a) and u:
            room_match = re.findall(r"(?:Room|Rm)\s*(\d+)", u, re.IGNORECASE)
            bldg = u.split(",")[0].strip() if "," in u else u
            for s in collected["sessions"]:
                if s["building"] == "Main":
                    s["building"] = bldg
                    if room_match: s["room"] = room_match[0]
        elif "caterer" in a and "serves" in a and u:
            current_caterer = {"name": u, "email": "", "phone": "", "contact_person": "", "address": "", "notes": "", "quality_rating": 0}
            collected["caterers"].append(current_caterer)
        elif "manager" in a and "on-site" in a and u:
            sn = current_school["name"] if current_school else ""
            collected["managers"].append({"name": u, "phone": "", "email": "", "school_name": sn, "default_day_of_week": "Monday"})
        elif "name of the caterer" in a and u:
            current_caterer = {"name": u, "email": "", "phone": "", "contact_person": "", "address": "", "notes": "", "quality_rating": 0}
            collected["caterers"].append(current_caterer)
        elif "contact" in a and "caterer" in a and u:
            email_match = re.findall(r"([\w.]+@[\w.]+)", u)
            phone_match = re.findall(r"(\d[\d\s-]{7,})", u)
            if current_caterer:
                if email_match: current_caterer["email"] = email_match[0]
                if phone_match: current_caterer["phone"] = phone_match[0].strip()
        elif "menu" in a and u:
            chunks = re.split(r'\s*,\s*(?=[A-Z])|\s*and\s+(?=[A-Z])', u)
            cn = current_caterer["name"] if current_caterer else ""
            for chunk in chunks:
                menu_match = re.findall(r"([A-Z][a-zA-Z\s&]+)\s*[-–]\s*(\d+)", chunk)
                for item, price in menu_match:
                    collected["menu_items"].append({"caterer_name": cn, "name": item.strip(), "description": "", "dietary_tags": [], "contains": [], "estimated_cost": float(price), "available": True})
        elif "student" in a and "full name" in a and u:
            current_student = {"name": u, "school_name": "", "year_level": 10, "dietary_restrictions": [], "notes": ""}
            collected["students"].append(current_student)
        elif "school" in a and "attend" in a and u and current_student:
            current_student["school_name"] = u
        elif "year" in a and "level" in a and "dietary" not in a and u:
            yr_match = re.findall(r"(\d+)", u)
            yr = int(yr_match[0]) if yr_match else 10
            if current_student:
                current_student["year_level"] = yr if 7 <= yr <= 12 else 10
        elif "dietary" in a and u and current_student and u.lower() not in ["done", ""]:
            if "none" not in u.lower():
                dietary_list = []
                for term in ["vegetarian", "vegan", "halal", "kosher", "gluten-free", "dairy-free", "nut-free", "pescatarian", "no-pork", "no-beef"]:
                    if term in u.lower():
                        dietary_list.append(term)
                if dietary_list:
                    current_student["dietary_restrictions"] = dietary_list
                    current_student["notes"] = u
    
    return collected

CHAT_SYSTEM_PROMPT = """You are Catering's AI data entry assistant. Your job is to help users add schools, students, caterers, sessions, and menu items through natural conversation.

CAPABILITIES:
- Extract structured data from free-form text
- Ask for missing required fields
- Confirm what you've understood before saving
- Handle corrections ("change that", "edit", "go back")
- Accept multiple items at once (e.g., "Add 3 students: Sarah Chen Y10, Tom Lee Y11 vegetarian, Mia Park Y9 halal")

RULES:
1. Be conversational and helpful - not robotic
2. When user says "done" or "finish", summarize everything collected and ask for confirmation
3. When user says "back", "edit", or "change", go back to the previous question
4. Extract ALL data from each message - don't ask one question at a time if they give you multiple pieces
5. For schools: need name, address, session days/times, caterer
6. For students: need name, school, year level (7-12), dietary restrictions
7. For caterers: need name, contact info, menu items with prices
8. Dietary restrictions include: vegetarian, vegan, halal, kosher, gluten-free, dairy-free, nut-free, pescatarian, no-pork, no-beef

RESPONSE FORMAT - Return ONLY valid JSON:
{
  "done": false,
  "response": "Your conversational reply to the user",
  "data": {
    "schools": [{"name": "...", "address": "...", "sessionDays": ["Monday"], "startTime": "15:30", "endTime": "17:30", "caterer": "..."}],
    "students": [{"name": "...", "school": "...", "yearLevel": 10, "dietary": []}],
    "caterers": [{"name": "...", "email": "...", "phone": "...", "menuItems": [{"name": "...", "price": 12}]}]
  }
}

When done=true, include ALL collected data in the "data" field. When done=false, include only newly extracted data.
"""

def run_chat_ai(conversation: str) -> dict:
    if not ANTHROPIC_API_KEY:
        return run_chat_fallback(conversation)
    
    try:
        result_text = call_ai(conversation, system_prompt=CHAT_SYSTEM_PROMPT, max_tokens=2048, tag="chat")
        
        if "```json" in result_text:
            result_text = result_text.split("```json")[1].split("```")[0]
        elif "```" in result_text:
            result_text = result_text.split("```")[1].split("```")[0]
        result_text = result_text.strip()
        
        return json.loads(result_text)
    except Exception:
        return run_chat_fallback(conversation)

def run_chat_fallback(conversation: str) -> dict:
    import re
    
    collected = parse_conversation(conversation)
    
    user_text = "\n".join([line.replace("User:", "", 1).strip() for line in conversation.split("\n") if line.strip().startswith("User:")])
    assistant_text = "\n".join([line.replace("Assistant:", "", 1).strip() for line in conversation.split("\n") if line.strip().startswith("Assistant:")])
    
    user_lines = [l.strip() for l in user_text.split("\n") if l.strip()]
    assistant_lines = [l.strip() for l in assistant_text.split("\n") if l.strip()]
    last_user = user_lines[-1] if user_lines else ""
    last_assistant = assistant_lines[-1] if assistant_lines else ""
    lu = last_user.lower().strip()
    
    topic_switch = ["actually", "no wait", "i meant", "change to", "switch to", "not that", "cancel that", "nevermind", "never mind", "scratch that", "instead", "swap to", "do a", "make that a", "no do a"]
    is_switching = any(t in lu for t in topic_switch)
    
    if lu in ["back", "go back", "previous", "undo"]:
        return {"done": False, "response": "Let's start fresh. What would you like to add? (e.g., \"Add a school called...\", \"New student named...\", or \"Add a caterer...\")"}
    
    if lu in ["edit", "change", "change that", "edit that"]:
        return {"done": False, "response": f"Sure, let's change that. {last_assistant}"}
    
    if lu == "done":
        return {"done": True, "data": collected}
    
    wants_school = any(w in lu for w in ["add a school", "new school", "add school", "create school", "do a school", "make a school", "swap to school"])
    wants_student = any(w in lu for w in ["add a student", "new student", "add student", "create student", "student named", "do a student", "make a student", "swap to student"])
    wants_caterer = any(w in lu for w in ["add a caterer", "new caterer", "add caterer", "create caterer", "caterer called", "caterer named", "do a caterer", "make a caterer", "swap to caterer"])
    
    if is_switching and not (wants_school or wants_student or wants_caterer):
        return {"done": False, "response": "No problem! What would you like to do instead? (e.g., \"Add a student named...\", \"Add a school...\", \"Add a caterer...\")"}
    
    if wants_student:
        name_match = re.search(r"(?:student\s+(?:named|called)\s+)?([A-Z][a-z]+(?:\s+[A-Z][a-z]+){1,2})", last_user)
        if not name_match:
            name_match = re.search(r"(?:student\s+)?([A-Z][a-z]+\s+[A-Z][a-z]+)", last_user)
        if name_match:
            name = name_match.group(1)
            yr_match = re.search(r"(?:year|y)\s*(\d{1,2})", lu)
            year = int(yr_match.group(1)) if yr_match else 10
            dietary = []
            for d in ["vegetarian", "vegan", "halal", "kosher", "gluten-free", "dairy-free", "nut-free", "pescatarian", "no-pork", "no-beef"]:
                if d in lu: dietary.append(d)
            collected["students"].append({"name": name, "school_name": "", "year_level": year, "dietary_restrictions": dietary, "notes": ""})
            diet_str = f" ({', '.join(dietary)})" if dietary else ""
            return {"done": False, "response": f"Added student: {name}, Year {year}{diet_str}.\n\nWhich school does {name.split()[0]} attend? Or type 'done' to finish."}
        return {"done": False, "response": "What's the student's full name? (e.g., \"Sarah Chen\")"}
    
    if wants_school:
        name_match = re.search(r"(?:school\s+(?:called|named)\s+)?([A-Z][a-zA-Z\s]+(?:College|School|High|Academy|State))", last_user)
        if not name_match:
            name_match = re.search(r"([A-Z][a-zA-Z\s]{3,})", last_user)
        if name_match:
            name = name_match.group(1).strip()
            collected["schools"].append({"name": name, "address": ""})
            return {"done": False, "response": f"Added school: {name}. What's the address? (e.g., \"1 Example Street, Brisbane QLD 4000\")"}
        return {"done": False, "response": "What's the school name? (e.g., \"Park School\")"}
    
    if wants_caterer:
        name_match = re.search(r"(?:caterer\s+(?:called|named)\s+)?([A-Z][a-zA-Z\s&]+)", last_user)
        if name_match:
            name = name_match.group(1).strip()
            collected["caterers"].append({"name": name, "email": "", "phone": "", "contact_person": "", "notes": ""})
            return {"done": False, "response": f"Added caterer: {name}. What's their contact email and phone? (e.g., \"hello@caterer.com, 0400 000 000\")"}
        return {"done": False, "response": "What's the caterer name? (e.g., \"Noodle Kitchen\")"}
    
    a = last_assistant.lower()
    
    if "name of the school" in a and last_user:
        return {"done": False, "response": f"School '{last_user}' added. What is the address? (e.g., 1 Example Street, Brisbane QLD 4000)"}
    
    if "address" in a and "school" in a and last_user:
        schools = [s for s in collected["schools"] if s["name"] != "Unknown"]
        sn = schools[-1]["name"] if schools else "the school"
        return {"done": False, "response": f"Address saved. What day(s) of the week does {sn} run sessions? (e.g., Tuesday and Wednesday)"}
    
    if "day" in a and "week" in a and last_user:
        return {"done": False, "response": "Sessions saved. What time do sessions run? (e.g., 3:30 PM to 5:30 PM)"}
    
    if "time" in a and "run" in a and last_user:
        return {"done": False, "response": "Times saved. Which building and room? (e.g., Main Building, Room 201)"}
    
    if ("building" in a or "room" in a) and last_user:
        schools = [s for s in collected["schools"] if s["name"] != "Unknown"]
        sn = schools[-1]["name"] if schools else "the school"
        return {"done": False, "response": f"Location saved. Which caterer serves {sn}? (e.g., Noodle Kitchen)"}
    
    if "caterer" in a and "serves" in a and last_user:
        return {"done": False, "response": f"Caterer '{last_user}' added. Who is the on-site manager? (e.g., Sarah Mitchell)"}
    
    if "manager" in a and "on-site" in a and last_user:
        return {"done": False, "response": f"Manager '{last_user}' added. What would you like to add next? (school, student, caterer, or 'done')"}
    
    if "name of the caterer" in a and last_user:
        return {"done": False, "response": f"Caterer '{last_user}' added. What is their contact email and phone? (e.g., hello@caterer.com, 0400 000 000)"}
    
    if "contact" in a and "caterer" in a and last_user:
        caterers = collected["caterers"]
        cn = caterers[-1]["name"] if caterers else "the caterer"
        return {"done": False, "response": f"Contact saved. What menu items does {cn} offer? Include names and prices. (e.g., Spicy Miso Udon - $12, Chicken Katsu - $14)"}
    
    if "menu" in a and last_user:
        return {"done": False, "response": "Menu items saved. What would you like to add next? (school, student, caterer, or 'done')"}
    
    if "student" in a and "full name" in a and last_user:
        return {"done": False, "response": f"Student '{last_user}' added. Which school do they attend? (e.g., Park School)"}
    
    if "school" in a and "attend" in a and last_user:
        return {"done": False, "response": "School saved. What year level? (7-12)"}
    
    if "year" in a and "level" in a and "dietary" not in a and last_user:
        return {"done": False, "response": "Year level saved. Any dietary restrictions? (e.g., vegetarian, halal, nut-free, or 'none')"}
    
    if "dietary" in a and last_user:
        return {"done": False, "response": "Dietary info saved. What would you like to add next? (school, student, caterer, or 'done')"}
    
    if len(user_lines) <= 1:
        return {"done": False, "response": START_PROMPT}
    
    return {"done": False, "response": "I'm not sure what you'd like to add. Try:\n• \"Add a school called Park School\"\n• \"Add a student named Sarah Chen, Year 10, vegetarian\"\n• \"Add a caterer called Noodle Kitchen\"\n\nOr type 'done' to finish."}

@app.post("/api/chat")
async def chat(input: AutoFillInput):
    try:
        conv_id = input.source if input.source and input.source != "manual" else str(hash(input.text[:50]))
        result = handle_chat_message(conv_id, input.text)
        return result
    except Exception as e:
        return {"response": f"I'm having trouble right now. Try describing what you'd like to add, like 'Add a student named Sarah' or 'Add school Park School'. Error: {str(e)[:100]}", "done": False, "data": None}



@app.post("/api/emails/fetch")
async def fetch_emails(input: AutoFillInput):
    import json, imaplib, email, re
    from email.header import decode_header
    result = {"requests": []}
    
    # Try IMAP connection, fall back to demo data
    try:
        imap_user = os.environ.get("IMAP_USER", "")
        imap_pass = os.environ.get("IMAP_PASS", "")
        if not imap_user or not imap_pass:
            raise Exception("IMAP credentials not configured")
        mail = imaplib.IMAP4_SSL("imap.gmail.com")
        mail.login(imap_user, imap_pass)
        mail.select("inbox")
        
        # OR search: match emails containing "catering" OR "catering" anywhere
        status, messages = mail.search(None, 'OR (SUBJECT "catering") OR (SUBJECT "catering") OR (BODY "catering") (BODY "catering")')
        if status == "OK":
            for num in messages[0].split()[:10]:
                status, msg_data = mail.fetch(num, "(RFC822)")
                if status == "OK":
                    msg = email.message_from_bytes(msg_data[0][1])
                    for part in msg.walk():
                        if part.get_content_type() == "text/plain":
                            body = part.get_payload(decode=True).decode("utf-8", errors="replace")
                            result["requests"].append({
                                "subject": str(msg["subject"] or ""),
                                "from": str(msg["from"] or ""),
                                "date": str(msg["date"] or ""),
                                "body": body[:2000],
                                "status": "pending"
                            })
                            break
        mail.logout()
    except Exception as e:
        pass  # Fall through to demo data
    
    # Demo fallback - generate realistic requests if IMAP failed or returned nothing
    if not result["requests"]:
        result["requests"] = [
            {
                "subject": "Catering Order - Catering - Park School - Week 2 June",
                "from": "catering@example.com",
                "date": "Mon, 1 Jun 2026 09:30:00 +1000",
                "body": "Hi Team,\n\nPlease find attached the catering order for Park School for the week starting 2 June.\n\nSchool: Park School\nSession: Tuesday 3:30 PM - 5:30 PM\nStudents attending: 28\n\nMeal Order:\n- Spicy Miso Udon x 10\n- Stir-fry Noodles topped with Chicken x 8\n- Grilled Pork Vermicelli Salad x 5\n- Spaghetti meatballs x 5\n\nCaterer: Noodle Kitchen\nDelivery time: 4:00 PM\nOn-site manager: Sarah Mitchell\nContact: 0400 000 000\n\nDietary notes:\n- 3 x Vegetarian\n- 2 x Gluten Free\n- 1 x Nut Free\n\nPlease confirm receipt.\n\nThanks,\nCatering Operations",
                "status": "pending"
            },
            {
                "subject": "Catering Update - West School - Menu Changes",
                "from": "contact1@example.com",
                "date": "Sun, 31 May 2026 14:15:00 +1000",
                "body": "Hi,\n\nThis is a catering update for West School.\n\nDue to popular demand, please add the following items to next week's order:\n\n- Teriyaki Salmon rice bowl x 12\n- Chicken Karaage ricebowl x 15\n- Japanese Chicken Katsu x 8\n\nSchool: West School\nSessions: Monday, Tuesday, Thursday\nCaterer: Sushi Kitchen\n\nNew total students: 120 across 3 sessions\n\nDietary breakdown:\n- Halal: 8 students\n- Vegetarian: 5 students\n- Nut Free: 12 students\n- No Beef: 3 students\n\nPlease update the order quantity accordingly.\n\nRegards,\nCatering Coordinator",
                "status": "pending"
            },
            {
                "subject": "Catering - New School Onboarding - North School",
                "from": "contacta@example.com",
                "date": "Fri, 29 May 2026 10:00:00 +1000",
                "body": "Hello,\n\nWe have a new school joining the Catering program.\n\nSchool: North School\nAddress: 1 Example Street, Brisbane QLD 4000\nSession days: Monday and Tuesday\nSession time: 3:30 PM - 5:30 PM\nDinner break: 4:15 PM\nLocation: Main Building, Room 201\n\nCaterer assignment: Burrito Kitchen (serves North School and Hill School)\nEstimated students per session: 25-30\n\nOn-site manager: TBC\n\nPlease set up the catering schedule and confirm pricing.\n\nThanks,\nContact A\nCatering Operations",
                "status": "pending"
            }
        ]
    
    return result

_catering_requests: list[dict] = []

def _parse_email_to_request(email_data: dict) -> dict:
    body = email_data.get("body", "")
    subject = email_data.get("subject", "")
    
    school_match = __import__('re').findall(r"School:\s*([A-Za-z\s]+(?:College|School|High School|Academy))", body)
    school = school_match[0].strip() if school_match else "Unknown School"
    
    session_match = __import__('re').findall(r"(Monday|Tuesday|Wednesday|Thursday|Friday).*?(\d{1,2}:\d{2}\s*(?:AM|PM)?)", body, __import__('re').IGNORECASE)
    session_day = session_match[0][0] if session_match else "Monday"
    session_time = session_match[0][1] if session_match else "15:30 - 17:30"
    
    caterer_match = __import__('re').findall(r"Caterer:\s*([A-Za-z\s&]+?)(?:\n|Delivery|Contact|$)", body)
    caterer = caterer_match[0].strip() if caterer_match else "Noodle Kitchen"
    
    delivery_match = __import__('re').findall(r"Delivery\s*time:\s*(\d{1,2}:\d{2}\s*(?:AM|PM)?)", body, __import__('re').IGNORECASE)
    delivery_time = delivery_match[0] if delivery_match else "16:00"
    
    student_match = __import__('re').findall(r"(?:Students? attending|total students?):\s*(\d+)", body, __import__('re').IGNORECASE)
    meal_count = int(student_match[0]) if student_match else 0
    
    meal_lines = [line.strip() for line in body.split('\n') if 'x' in line and any(char.isdigit() for char in line)]
    meals = []
    for line in meal_lines[:5]:
        item_match = __import__('re').findall(r"[-•\*]?\s*(.+?)\s+x\s*(\d+)", line)
        if item_match:
            meals.append({"itemName": item_match[0][0].strip(), "quantity": int(item_match[0][1]), "dietaryTags": []})
    
    dietary = []
    if "vegetarian" in body.lower():
        veg_match = __import__('re').findall(r"(\d+)\s*x\s*vegetarian", body, __import__('re').IGNORECASE)
        dietary.append({"type": "Vegetarian", "count": int(veg_match[0]) if veg_match else 1, "notes": ""})
    if "gluten" in body.lower():
        gf_match = __import__('re').findall(r"(\d+)\s*x\s*gluten", body, __import__('re').IGNORECASE)
        dietary.append({"type": "Gluten Free", "count": int(gf_match[0]) if gf_match else 1, "notes": ""})
    if "nut" in body.lower():
        nf_match = __import__('re').findall(r"(\d+)\s*x\s*nut", body, __import__('re').IGNORECASE)
        dietary.append({"type": "Nut Free", "count": int(nf_match[0]) if nf_match else 1, "notes": ""})
    if "halal" in body.lower():
        halal_match = __import__('re').findall(r"(\d+)\s*x\s*halal", body, __import__('re').IGNORECASE)
        dietary.append({"type": "Halal", "count": int(halal_match[0]) if halal_match else 1, "notes": ""})
    
    manager_match = __import__('re').findall(r"On-site\s*manager:\s*([A-Za-z\s]+?)(?:\n|Contact|$)", body)
    manager_name = manager_match[0].strip() if manager_match else "TBC"
    
    contact_match = __import__('re').findall(r"Contact:\s*(\d[\d\s-]{7,})", body)
    manager_phone = contact_match[0].strip() if contact_match else ""
    
    return {
        "id": f"req-{__import__('os').urandom(4).hex()}",
        "emailSubject": subject,
        "emailBody": body,
        "emailFrom": email_data.get("from", ""),
        "emailDate": email_data.get("date", ""),
        "school": school,
        "sessionDate": "2026-06-02",
        "sessionDayOfWeek": session_day,
        "sessionTime": session_time,
        "caterer": caterer,
        "catererEmail": "",
        "catererPhone": "",
        "status": "pending",
        "deliveryTime": delivery_time,
        "createdAt": __import__('datetime').datetime.now().isoformat(),
        "acceptedAt": "",
        "mealCount": meal_count or sum(m["quantity"] for m in meals) or 28,
        "students": [],
        "meals": meals if meals else [{"itemName": "Standard Meal", "quantity": meal_count or 28, "dietaryTags": []}],
        "dietaryRequirements": dietary,
        "building": "Main",
        "room": "TBC",
        "address": "",
        "onsiteManagerName": manager_name,
        "onsiteManagerPhone": manager_phone,
        "onsiteManagerEmail": "",
        "deliveryInstructions": "Deliver to main reception",
        "specialNotes": "",
        "parsedData": {
            "confidence": 0.85,
            "extractedFields": ["school", "caterer", "deliveryTime", "mealCount", "dietaryRequirements"],
            "warnings": []
        },
        "linkedSessionId": "",
        "linkedCatererId": "",
        "linkedSchoolId": "",
        "archived": False,
        "archivedAt": ""
    }

@app.get("/api/catering-requests")
async def get_catering_requests():
    return {"requests": []}

@app.post("/api/catering-requests")
async def create_catering_request(request: CateringRequestModel):
    request_dict = request.model_dump()
    request_dict["id"] = f"req-{__import__('os').urandom(4).hex()}"
    request_dict["createdAt"] = __import__('datetime').datetime.now().isoformat()
    _catering_requests.append(request_dict)
    return request_dict

@app.patch("/api/catering-requests/{request_id}")
async def update_catering_request(request_id: str, status: str):
    for req in _catering_requests:
        if req["id"] == request_id:
            req["status"] = status
            return req
    raise HTTPException(status_code=404, detail="Catering request not found")

@app.post("/api/catering-requests/{request_id}/accept")
async def accept_catering_request(request_id: str):
    for req in _catering_requests:
        if req["id"] == request_id:
            if req["status"] == "pending":
                req["status"] = "accepted"
                req["acceptedAt"] = __import__('datetime').datetime.now().isoformat()
            return req
    raise HTTPException(status_code=404, detail="Catering request not found")

@app.get("/api/schools")
async def get_schools(db: Session = Depends(get_db)):
    schools = db.query(School).filter(School.is_active == True).all()
    return [{
        "id": s.id,
        "name": s.name,
        "address": s.address or "",
        "suburb": s.suburb or "",
        "state": s.state or "QLD",
        "postcode": s.postcode or "",
        "campus": s.campus or "",
        "contactName": s.contact_name or "",
        "contactEmail": s.contact_email or "",
        "contactPhone": s.contact_phone or "",
        "notes": s.notes or "",
        "latitude": s.latitude,
        "longitude": s.longitude,
        "formattedAddress": s.formatted_address or "",
        "placeId": s.place_id or "",
        "isActive": s.is_active,
        "archived": False
    } for s in schools]

@app.post("/api/schools")
async def create_school(school: dict, db: Session = Depends(get_db)):
    import uuid
    name = (school.get("name") or "").strip()
    if not name:
        raise HTTPException(status_code=400, detail="School name is required")
    duplicate = db.query(School).filter(School.name.ilike(name), School.is_active == True).first()
    if duplicate:
        raise HTTPException(status_code=409, detail="A school with this name already exists")
    db_school = School(
        id=str(uuid.uuid4()),
        name=name,
        address=school.get("address", ""),
        suburb=school.get("suburb", ""),
        state=school.get("state", "QLD"),
        postcode=school.get("postcode", ""),
        campus=school.get("campus", ""),
        contact_name=school.get("contactName", ""),
        contact_email=school.get("contactEmail", ""),
        contact_phone=school.get("contactPhone", ""),
        notes=school.get("notes", ""),
    )
    db.add(db_school)
    db.commit()
    db.refresh(db_school)
    return {"id": db_school.id, "name": db_school.name}

@app.post("/api/schools/{school_id}/geocode")
async def geocode_school(school_id: str, db: Session = Depends(get_db)):
    """Geocode a school to get its coordinates and formatted address."""
    school = db.query(School).filter(School.id == school_id).first()
    if not school:
        raise HTTPException(status_code=404, detail="School not found")

    geocoder = get_geocoding_service()
    result = geocoder.geocode_school(school.name, school.suburb)

    if result:
        school.latitude = result.get("latitude")
        school.longitude = result.get("longitude")
        school.formatted_address = result.get("formatted_address")
        school.place_id = result.get("place_id")
        db.commit()
        db.refresh(school)
        return {
            "success": True,
            "schoolId": school_id,
            "latitude": school.latitude,
            "longitude": school.longitude,
            "formattedAddress": school.formatted_address,
            "placeId": school.place_id
        }
    else:
        return {"success": False, "error": "Could not geocode school address"}

@app.post("/api/schools/geocode-all")
async def geocode_all_schools(db: Session = Depends(get_db)):
    """Geocode all schools that don't have coordinates yet."""
    schools = db.query(School).filter(
        School.is_active == True,
        School.latitude.is_(None)
    ).all()

    geocoder = get_geocoding_service()
    results = {"success": [], "failed": []}

    for school in schools:
        result = geocoder.geocode_school(school.name, school.suburb)
        if result:
            school.latitude = result.get("latitude")
            school.longitude = result.get("longitude")
            school.formatted_address = result.get("formatted_address")
            school.place_id = result.get("place_id")
            results["success"].append(school.name)
        else:
            results["failed"].append(school.name)

    db.commit()
    return results

@app.get("/api/students")
async def get_students(db: Session = Depends(get_db)):
    students = db.query(Student).filter(Student.is_active == True).all()
    return [{
        "id": s.id,
        "name": s.name,
        "school_id": s.school_id,
        "school": s.school.name if s.school else None,
        "year_level": s.year_level,
        "dietary_restrictions": s.dietary_restrictions or [],
        "opted_out_of_catering": bool(s.opted_out_of_catering),
        "taste_preferences": s.taste_preferences or [],
        "notes": s.notes or "",
        "parent_name": s.parent_name or "",
        "parent_email": s.parent_email or "",
        "parent_phone": s.parent_phone or "",
        "student_email": s.student_email or "",
        "sessions": [{"id": sess.id, "day_of_week": sess.day_of_week} for sess in s.sessions],
        "is_active": s.is_active,
    } for s in students]

@app.get("/api/onsite-managers")
async def get_onsite_managers(db: Session = Depends(get_db)):
    managers = db.query(OnsiteManager).filter(OnsiteManager.is_active == True).all()
    return [{
        "id": m.id,
        "name": m.name,
        "phone": m.phone or "",
        "email": m.email or "",
        "schoolId": m.school_id or "",
        "school_id": m.school_id or "",
        "defaultDayOfWeek": m.default_day_of_week or "Monday",
        "default_day_of_week": m.default_day_of_week or "Monday",
        "notes": m.availability_notes or "",
        "archived": False,
    } for m in managers]

@app.get("/api/exclusions")
async def get_exclusions(db: Session = Depends(get_db)):
    exclusions = db.query(Exclusion).all()
    return [{
        "id": e.id,
        "studentId": "",
        "student_id": "",
        "menuItemId": "",
        "menu_item_id": "",
        "ingredient": "",
        "reason": e.reason or "",
        "severity": "must-avoid",
        "schoolId": e.school_id or "",
        "school_id": e.school_id or "",
        "date": e.date or "",
        "affectedYearLevels": e.affected_year_levels or "All",
    } for e in exclusions]

@app.get("/api/absences")
async def get_absences(db: Session = Depends(get_db)):
    absences = db.query(Absence).order_by(Absence.date.desc()).all()
    return [{
        "id": a.id,
        "studentId": a.student_id,
        "student_id": a.student_id,
        "sessionId": a.session_id,
        "session_id": a.session_id,
        "date": a.date or "",
        "reason": a.reason or "",
        "confirmed": True,
    } for a in absences]

def _session_date_for_week(session: DBSession, week_start_date: str) -> str:
    week_start = datetime.strptime(week_start_date, "%Y-%m-%d")
    day_offsets = {"Monday": 0, "Tuesday": 1, "Wednesday": 2, "Thursday": 3, "Friday": 4, "Saturday": 5, "Sunday": 6}
    return (week_start + timedelta(days=day_offsets.get(session.day_of_week, 0))).strftime("%Y-%m-%d")

def _week_start_for_date(date_str: str) -> str:
    date_value = datetime.strptime(date_str, "%Y-%m-%d")
    return (date_value - timedelta(days=date_value.weekday())).strftime("%Y-%m-%d")

def _student_absent_for_request(db: Session, student_id: str, session_id: str, week_start_date: str) -> Optional[Absence]:
    if not student_id or not session_id or not week_start_date:
        return None
    session = db.query(DBSession).filter(DBSession.id == session_id).first()
    if not session:
        return None
    session_date = _session_date_for_week(session, week_start_date)
    return db.query(Absence).filter(
        Absence.student_id == student_id,
        Absence.session_id == session_id,
        Absence.date == session_date,
    ).first()

@app.post("/api/absences")
async def create_absence(data: dict, db: Session = Depends(get_db)):
    import uuid
    from datetime import datetime

    student_id = data.get("studentId") or data.get("student_id")
    session_id = data.get("sessionId") or data.get("session_id")
    date = data.get("date")
    reason = data.get("reason") or "Student reported absence"

    if not student_id or not session_id or not date:
        raise HTTPException(status_code=400, detail="studentId, sessionId, and date are required")

    student = db.query(Student).filter(Student.id == student_id).first()
    session = db.query(DBSession).filter(DBSession.id == session_id).first()
    if not student:
        raise HTTPException(status_code=404, detail="Student not found")
    if not session:
        raise HTTPException(status_code=404, detail="Session not found")

    absence = db.query(Absence).filter(
        Absence.student_id == student_id,
        Absence.session_id == session_id,
        Absence.date == date,
    ).first()
    if absence:
        absence.reason = reason
    else:
        absence = Absence(
            id=f"abs-{uuid.uuid4().hex[:8]}",
            student_id=student_id,
            session_id=session_id,
            date=date,
            reason=reason,
        )
        db.add(absence)

    attendance = db.query(Attendance).filter(
        Attendance.student_id == student_id,
        Attendance.session_id == session_id,
        Attendance.date == date,
    ).first()
    if attendance:
        attendance.present = False
        attendance.notes = reason
    else:
        db.add(Attendance(
            id=f"att-{uuid.uuid4().hex[:8]}",
            student_id=student_id,
            session_id=session_id,
            date=date,
            present=False,
            notes=reason,
        ))

    week_start = _week_start_for_date(date)
    active_requests = db.query(MealRequest).filter(
        MealRequest.student_id == student_id,
        MealRequest.session_id == session_id,
        MealRequest.week_start_date == week_start,
        MealRequest.status.in_(["pending", "approved", "selected"]),
    ).all()
    for request in active_requests:
        request.status = "denied"
        request.reason = "Student reported absence"
        request.updated_at = datetime.utcnow()

    db.commit()
    db.refresh(absence)
    return {
        "id": absence.id,
        "studentId": absence.student_id,
        "sessionId": absence.session_id,
        "date": absence.date,
        "reason": absence.reason or "",
        "confirmed": True,
        "cancelledMealRequests": len(active_requests),
    }

@app.delete("/api/absences/{absence_id}")
async def delete_absence(absence_id: str, db: Session = Depends(get_db)):
    absence = db.query(Absence).filter(Absence.id == absence_id).first()
    if not absence:
        raise HTTPException(status_code=404, detail="Absence not found")

    attendance = db.query(Attendance).filter(
        Attendance.student_id == absence.student_id,
        Attendance.session_id == absence.session_id,
        Attendance.date == absence.date,
    ).first()
    if attendance:
        attendance.present = True
        attendance.notes = "Attendance restored"

    db.delete(absence)
    db.commit()
    return {"success": True, "id": absence_id}

@app.post("/api/students")
async def create_student(student: dict, db: Session = Depends(get_db)):
    import uuid
    name = (student.get("name") or "").strip()
    school_id = student.get("school_id")
    if not name:
        raise HTTPException(status_code=400, detail="Student name is required")
    if not school_id or not db.query(School).filter(School.id == school_id, School.is_active == True).first():
        raise HTTPException(status_code=400, detail="Valid school_id is required")
    student_email = (student.get("student_email") or "").strip()
    if student_email:
        duplicate_email = db.query(Student).filter(Student.student_email.ilike(student_email), Student.is_active == True).first()
        if duplicate_email:
            raise HTTPException(status_code=409, detail="A student with this email already exists")
    duplicate = db.query(Student).filter(
        Student.name.ilike(name),
        Student.school_id == school_id,
        Student.is_active == True,
    ).first()
    if duplicate:
        raise HTTPException(status_code=409, detail="A student with this name already exists at this school")
    db_student = Student(
        id=str(uuid.uuid4()),
        name=name,
        school_id=school_id,
        year_level=student.get("year_level"),
        dietary_restrictions=student.get("dietary_restrictions", []),
        opted_out_of_catering=bool(student.get("opted_out_of_catering", False)),
        taste_preferences=student.get("taste_preferences", []),
        notes=student.get("notes", ""),
        parent_name=student.get("parent_name", ""),
        parent_email=student.get("parent_email", ""),
        parent_phone=student.get("parent_phone", ""),
        student_email=student_email
    )
    db.add(db_student)
    
    if student.get("session_ids"):
        sessions = db.query(DBSession).filter(DBSession.id.in_(student["session_ids"])).all()
        db_student.sessions = sessions
    
    db.commit()
    db.refresh(db_student)
    try:
        from supabase_client import sync_student as _sb_student
    except ImportError:
        from backend.supabase_client import sync_student as _sb_student
    _sb_student(db_student.id, db_student.name, db_student.school_id,
                db_student.year_level, db_student.notes or "",
                db_student.dietary_restrictions or [])
    return {"id": db_student.id, "name": db_student.name}

@app.patch("/api/students/{student_id}")
async def update_student(student_id: str, data: dict, db: Session = Depends(get_db)):
    s = db.query(Student).filter(Student.id == student_id, Student.is_active == True).first()
    if not s:
        raise HTTPException(status_code=404, detail="Student not found")
    if "name" in data and data["name"]:
        s.name = data["name"].strip()
    if "year_level" in data:
        s.year_level = data["year_level"]
    if "dietary_restrictions" in data:
        s.dietary_restrictions = data["dietary_restrictions"]
    if "opted_out_of_catering" in data:
        s.opted_out_of_catering = bool(data["opted_out_of_catering"])
    if "taste_preferences" in data:
        s.taste_preferences = data["taste_preferences"]
    if "notes" in data:
        s.notes = data["notes"]
    db.commit()
    db.refresh(s)
    try:
        from supabase_client import sync_student as _sb_student
    except ImportError:
        from backend.supabase_client import sync_student as _sb_student
    _sb_student(s.id, s.name, s.school_id, s.year_level, s.notes or "", s.dietary_restrictions or [])
    return {
        "id": s.id,
        "name": s.name,
        "dietary_restrictions": s.dietary_restrictions or [],
        "opted_out_of_catering": bool(s.opted_out_of_catering),
        "taste_preferences": s.taste_preferences or [],
    }

@app.get("/api/caterers")
async def get_caterers(db: Session = Depends(get_db)):
    approved_names = ["Lakeview Kitchen", "Noodle Kitchen", "Sushi Kitchen", "Burrito Kitchen"]
    caterers = db.query(Caterer).filter(
        Caterer.is_active == True,
        Caterer.name.in_(approved_names),
    ).all()
    return [{
        "id": c.id,
        "name": c.name,
        "email": c.email or "",
        "phone": c.phone or "",
        "contact_person": c.contact_person or "",
        "address": c.address or "",
        "notes": c.notes or "",
        "quality_rating": c.quality_rating,
        "cost_per_item": c.cost_per_item or 0.0,
        "delivery_cost": c.delivery_cost or 0.0,
        "minimum_order_quantity": c.minimum_order_quantity or 0,
        "menu_items": [{
            "id": m.id,
            "caterer_id": c.id,
            "name": m.name,
            "description": m.description or "",
            "dietary_tags": m.dietary_tags or [],
            "contains": m.contains or [],
            "estimated_cost": m.estimated_cost,
            "available": m.available,
        } for m in c.menu_items],
    } for c in caterers]

@app.post("/api/caterers")
async def create_caterer(caterer: dict, db: Session = Depends(get_db)):
    import uuid
    name = (caterer.get("name") or "").strip()
    if not name:
        raise HTTPException(status_code=400, detail="Caterer name is required")
    duplicate = db.query(Caterer).filter(Caterer.name.ilike(name), Caterer.is_active == True).first()
    if duplicate:
        raise HTTPException(status_code=409, detail="A caterer with this name already exists")
    db_caterer = Caterer(
        id=str(uuid.uuid4()),
        name=name,
        email=caterer.get("email", ""),
        phone=caterer.get("phone", ""),
        contact_person=caterer.get("contact_person", ""),
        address=caterer.get("address", ""),
        notes=caterer.get("notes", ""),
        quality_rating=caterer.get("quality_rating", 0),
        cost_per_item=float(caterer.get("cost_per_item") or caterer.get("costPerItem") or 0),
        delivery_cost=float(caterer.get("delivery_cost") or caterer.get("deliveryCost") or 0),
        minimum_order_quantity=int(caterer.get("minimum_order_quantity") or caterer.get("minimumOrderQuantity") or 0),
    )
    db.add(db_caterer)
    db.commit()
    db.refresh(db_caterer)
    try:
        from supabase_client import sync_caterer as _sb_caterer
    except ImportError:
        from backend.supabase_client import sync_caterer as _sb_caterer
    _sb_caterer(db_caterer.id, db_caterer.name, db_caterer.email or "", db_caterer.phone or "",
                db_caterer.contact_person or "", db_caterer.address or "",
                db_caterer.notes or "", db_caterer.quality_rating or 5)
    return {"id": db_caterer.id, "name": db_caterer.name}

@app.post("/api/menu-items")
async def create_menu_item(item: dict, db: Session = Depends(get_db)):
    import uuid
    caterer_id = item.get("caterer_id") or item.get("catererId")
    name = (item.get("name") or "").strip()
    if not caterer_id:
        raise HTTPException(status_code=400, detail="caterer_id is required")
    if not name:
        raise HTTPException(status_code=400, detail="Menu item name is required")
    caterer = db.query(Caterer).filter(Caterer.id == caterer_id, Caterer.is_active == True).first()
    if not caterer:
        raise HTTPException(status_code=404, detail="Caterer not found")
    duplicate = db.query(MenuItem).filter(
        MenuItem.caterer_id == caterer_id,
        MenuItem.name.ilike(name),
    ).first()
    if duplicate:
        raise HTTPException(status_code=409, detail="This caterer already has a menu item with that name")
    db_item = MenuItem(
        id=str(uuid.uuid4()),
        caterer_id=caterer_id,
        name=name,
        description=item.get("description", ""),
        dietary_tags=item.get("dietary_tags") or item.get("dietaryTags") or [],
        contains=item.get("contains", []),
        estimated_cost=float(item.get("estimated_cost") or item.get("estimatedCost") or 10),
        available=bool(item.get("available", True)),
    )
    db.add(db_item)
    db.commit()
    db.refresh(db_item)
    try:
        from supabase_client import sync_menu_item as _sb_menu
    except ImportError:
        from backend.supabase_client import sync_menu_item as _sb_menu
    _sb_menu(db_item.id, db_item.caterer_id, db_item.name, db_item.description or "",
             db_item.estimated_cost, db_item.available,
             db_item.dietary_tags or [], db_item.contains or [])
    return {
        "id": db_item.id,
        "caterer_id": db_item.caterer_id,
        "name": db_item.name,
        "description": db_item.description or "",
        "dietary_tags": db_item.dietary_tags or [],
        "contains": db_item.contains or [],
        "estimated_cost": db_item.estimated_cost,
        "available": db_item.available,
    }

@app.patch("/api/menu-items/{item_id}")
async def update_menu_item(item_id: str, data: dict, db: Session = Depends(get_db)):
    db_item = db.query(MenuItem).filter(MenuItem.id == item_id).first()
    if not db_item:
        raise HTTPException(status_code=404, detail="Menu item not found")
    if "name" in data:
        name = (data.get("name") or "").strip()
        if not name:
            raise HTTPException(status_code=400, detail="Menu item name is required")
        duplicate = db.query(MenuItem).filter(
            MenuItem.caterer_id == db_item.caterer_id,
            MenuItem.name.ilike(name),
            MenuItem.id != item_id,
        ).first()
        if duplicate:
            raise HTTPException(status_code=409, detail="This caterer already has a menu item with that name")
        db_item.name = name
    if "description" in data:
        db_item.description = data.get("description", "")
    if "dietary_tags" in data or "dietaryTags" in data:
        db_item.dietary_tags = data.get("dietary_tags") or data.get("dietaryTags") or []
    if "contains" in data:
        db_item.contains = data.get("contains") or []
    if "estimated_cost" in data or "estimatedCost" in data:
        db_item.estimated_cost = float(data.get("estimated_cost") or data.get("estimatedCost") or 10)
    if "available" in data:
        db_item.available = bool(data.get("available"))
    db_item.updated_at = datetime.utcnow()
    db.commit()
    db.refresh(db_item)
    try:
        from supabase_client import sync_menu_item as _sb_menu
    except ImportError:
        from backend.supabase_client import sync_menu_item as _sb_menu
    _sb_menu(db_item.id, db_item.caterer_id, db_item.name, db_item.description or "",
             db_item.estimated_cost, db_item.available,
             db_item.dietary_tags or [], db_item.contains or [])
    return {
        "id": db_item.id,
        "caterer_id": db_item.caterer_id,
        "name": db_item.name,
        "description": db_item.description or "",
        "dietary_tags": db_item.dietary_tags or [],
        "contains": db_item.contains or [],
        "estimated_cost": db_item.estimated_cost,
        "available": db_item.available,
    }

@app.get("/api/sessions")
async def get_sessions(db: Session = Depends(get_db)):
    sessions = db.query(DBSession).filter(DBSession.is_active == True).all()
    return [{
        "id": s.id,
        "school_id": s.school_id,
        "school": s.school.name if s.school else None,
        "day_of_week": s.day_of_week,
        "start_time": s.start_time,
        "end_time": s.end_time,
        "dinner_break_time": s.dinner_break_time,
        "delivery_time": session_delivery_time(s),
        "delivery_instructions": session_delivery_instructions(s),
        "building": s.building or "",
        "room": s.room or "",
        "caterer_id": s.caterer_id or "",
        "manager_id": s.manager_id or "",
        "caterer": s.caterer.name if s.caterer else None,
        "student_count": len(s.students),
    } for s in sessions]

@app.get("/api/sessions/workflow")
async def get_sessions_workflow(week_start_date: Optional[str] = None, db: Session = Depends(get_db)):
    from datetime import date as date_cls
    today = date_cls.today()
    if week_start_date:
        week_start = datetime.strptime(week_start_date, "%Y-%m-%d").date()
    else:
        week_start = today - timedelta(days=today.weekday())
    week_start_str = week_start.strftime("%Y-%m-%d")

    day_map = {"Monday": 0, "Tuesday": 1, "Wednesday": 2, "Thursday": 3,
               "Friday": 4, "Saturday": 5, "Sunday": 6}
    day_order = list(day_map.keys())

    sessions = db.query(DBSession).filter(DBSession.is_active == True).all()

    result = []
    for s in sessions:
        session_date = (week_start + timedelta(days=day_map.get(s.day_of_week, 0))).strftime("%Y-%m-%d")
        absent_student_ids = {
            a.student_id for a in db.query(Absence).filter(
                Absence.session_id == s.id,
                Absence.date == session_date,
            ).all()
        }
        active_student_count = len([student for student in s.students if student.id not in absent_student_ids])

        meal_count = db.query(MealRequest).filter(
            MealRequest.session_id == s.id,
            MealRequest.week_start_date == week_start_str,
        ).count()

        current_order = db.query(Order).filter(
            Order.session_id == s.id,
            Order.week_start_date == week_start_str,
        ).first()

        # Days until next occurrence of this session's day
        session_dow = day_map.get(s.day_of_week, 0)
        today_dow = today.weekday()
        diff = (session_dow - today_dow + 7) % 7
        days_until = diff if diff > 0 else 7

        # Workflow status
        minimum = (s.caterer.minimum_order_quantity or 0) if s.caterer else 0
        if not s.caterer_id:
            workflow_status = "unassigned"
        elif minimum > 0 and meal_count > 0 and meal_count < minimum:
            workflow_status = "shortfall"
        else:
            workflow_status = "active"

        caterer_rating = None
        if s.caterer:
            ratings = db.query(MealRating).join(MenuItem).filter(MenuItem.caterer_id == s.caterer.id).all()
            if ratings:
                caterer_rating = round(sum(r.rating for r in ratings) / len(ratings), 1)

        result.append({
            "id": s.id,
            "school": s.school.name if s.school else None,
            "school_id": s.school_id,
            "day_of_week": s.day_of_week,
            "start_time": s.start_time,
            "end_time": s.end_time,
            "dinner_break_time": s.dinner_break_time,
            "delivery_time": session_delivery_time(s),
            "delivery_instructions": session_delivery_instructions(s),
            "student_count": active_student_count,
            "absent_count": len(absent_student_ids),
            "days_until_session": days_until,
            "caterer_id": s.caterer_id,
            "caterer_name": s.caterer.name if s.caterer else None,
            "caterer_email": s.caterer.email if s.caterer else None,
            "caterer_phone": s.caterer.phone if s.caterer else None,
            "manager_name": s.manager.name if s.manager else None,
            "manager_phone": s.manager.phone if s.manager else None,
            "manager_email": s.manager.email if s.manager else None,
            "caterer_rating": caterer_rating,
            "caterer_cost_per_item": s.caterer.cost_per_item if s.caterer else None,
            "caterer_delivery_cost": s.caterer.delivery_cost if s.caterer else None,
            "minimum_required": minimum,
            "workflow_status": workflow_status,
            "current_week_meals": meal_count,
            "students": [{"id": st.id, "name": st.name} for st in s.students if st.is_active],
            "current_order": {
                "id": current_order.id,
                "status": current_order.status,
                "total_meals": current_order.total_meals or 0,
                "total_cost": current_order.total_cost or 0.0,
                "sent_at": current_order.sent_at.isoformat() if current_order.sent_at else None,
                "confirmed_at": current_order.confirmed_at.isoformat() if current_order.confirmed_at else None,
                "arrived_at": current_order.arrived_at.isoformat() if current_order.arrived_at else None,
            } if current_order else None,
        })

    STATUS_PRIORITY = {"unassigned": 0, "shortfall": 1, "active": 2}
    result.sort(key=lambda x: (
        STATUS_PRIORITY.get(x["workflow_status"], 3),
        day_order.index(x["day_of_week"]) if x["day_of_week"] in day_order else 99,
    ))
    return {"sessions": result}

@app.patch("/api/sessions/{session_id}")
async def update_session(session_id: str, data: dict, db: Session = Depends(get_db)):
    s = db.query(DBSession).filter(DBSession.id == session_id).first()
    if not s:
        raise HTTPException(status_code=404, detail="Session not found")
    if "caterer_id" in data:
        s.caterer_id = data["caterer_id"] or None
    if "day_of_week" in data:
        s.day_of_week = data["day_of_week"]
    if "start_time" in data:
        s.start_time = data["start_time"]
    if "end_time" in data:
        s.end_time = data["end_time"]
    if "dinner_break_time" in data:
        s.dinner_break_time = data["dinner_break_time"]
    if "delivery_time" in data:
        s.delivery_time = data["delivery_time"] or None
    if "delivery_instructions" in data:
        s.delivery_instructions = data["delivery_instructions"] or None
    if "manager_id" in data:
        s.manager_id = data["manager_id"] or None
    if "building" in data:
        s.building = data["building"]
    if "room" in data:
        s.room = data["room"]
    db.commit()
    try:
        from supabase_client import sync_session as _sb_session
    except ImportError:
        from backend.supabase_client import sync_session as _sb_session
    _sb_session(s.id, s.school_id, s.caterer_id or "", s.day_of_week or "",
                s.start_time or "", s.end_time or "", s.dinner_break_time or "",
                s.building or "", s.room or "", s.manager_id or "", s.status or "active")
    return {"id": session_id, "status": "updated"}

@app.post("/api/sessions")
async def create_session(session: dict, db: Session = Depends(get_db)):
    import uuid
    school_id = session.get("school_id")
    if not school_id or not db.query(School).filter(School.id == school_id, School.is_active == True).first():
        raise HTTPException(status_code=400, detail="Valid school_id is required")
    day_of_week = session.get("day_of_week")
    duplicate = db.query(DBSession).filter(
        DBSession.school_id == school_id,
        DBSession.day_of_week == day_of_week,
        DBSession.start_time == session.get("start_time"),
        DBSession.is_active == True,
    ).first()
    if duplicate:
        raise HTTPException(status_code=409, detail="This school already has a session at that day and time")
    db_session = DBSession(
        id=str(uuid.uuid4()),
        school_id=school_id,
        caterer_id=session.get("caterer_id"),
        day_of_week=day_of_week,
        start_time=session.get("start_time"),
        end_time=session.get("end_time"),
        dinner_break_time=session.get("dinner_break_time", "16:15"),
        delivery_time=session.get("delivery_time") or "16:45",
        delivery_instructions=session.get("delivery_instructions") or None,
        building=session.get("building", ""),
        room=session.get("room", ""),
        manager_id=session.get("manager_id") or None
    )
    db.add(db_session)
    db.commit()
    db.refresh(db_session)
    try:
        from supabase_client import sync_session as _sb_session
    except ImportError:
        from backend.supabase_client import sync_session as _sb_session
    _sb_session(db_session.id, db_session.school_id, db_session.caterer_id or "",
                db_session.day_of_week or "", db_session.start_time or "",
                db_session.end_time or "", db_session.dinner_break_time or "",
                db_session.building or "", db_session.room or "",
                db_session.manager_id or "", db_session.status or "active")
    return {
        "id": db_session.id,
        "school_id": db_session.school_id,
        "day_of_week": db_session.day_of_week,
        "start_time": db_session.start_time,
        "end_time": db_session.end_time,
        "dinner_break_time": db_session.dinner_break_time,
        "delivery_time": session_delivery_time(db_session),
        "delivery_instructions": session_delivery_instructions(db_session),
        "building": db_session.building or "",
        "room": db_session.room or "",
        "caterer_id": db_session.caterer_id or "",
        "manager_id": db_session.manager_id or "",
    }

@app.get("/api/orders")
async def get_orders(week_start_date: Optional[str] = None, db: Session = Depends(get_db)):
    q = db.query(Order)
    if week_start_date:
        q = q.filter(Order.week_start_date == week_start_date)
    orders = q.order_by(Order.created_at.desc()).all()
    return [{
        "id": o.id,
        "session_id": o.session_id,
        "session": o.session.school.name if o.session and o.session.school else None,
        "caterer_id": o.caterer_id,
        "caterer": o.caterer.name if o.caterer else None,
        "week_start_date": o.week_start_date,
        "status": o.status,
        "delivery_notes": o.delivery_notes or "",
        "total_meals": o.total_meals,
        "total_cost": o.total_cost,
        "created_at": o.created_at.isoformat() if o.created_at else "",
        "delivery_issues": o.delivery_issues or {},
        "manager_notes": o.manager_notes or "",
        "arrived_at": o.arrived_at.isoformat() if o.arrived_at else None,
        "items": [{
            "id": item.id,
            "menu_item_id": item.menu_item_id,
            "menu_item_name": item.menu_item.name if item.menu_item else None,
            "student_id": item.student_id,
            "student_name": item.student.name if item.student else None,
            "quantity": item.quantity,
            "unit_price": item.unit_price,
            "dietary_tags": item.dietary_tags or [],
            "notes": item.notes or ""
        } for item in o.items]
    } for o in orders]

@app.post("/api/orders/generate")
async def generate_order(request: dict, db: Session = Depends(get_db)):
    import uuid
    from datetime import datetime
    
    session_id = request.get("session_id")
    week_start = request.get("week_start_date")
    force_regenerate = bool(request.get("force_regenerate", False))
    if not session_id:
        raise HTTPException(status_code=400, detail="session_id is required")
    if not week_start:
        raise HTTPException(status_code=400, detail="week_start_date is required")
    try:
        datetime.strptime(week_start, "%Y-%m-%d")
    except Exception:
        raise HTTPException(status_code=400, detail="week_start_date must be YYYY-MM-DD")

    session = db.query(DBSession).filter(DBSession.id == session_id).first()
    if not session:
        raise HTTPException(status_code=404, detail="Session not found")

    existing = db.query(Order).filter(
        Order.session_id == session_id,
        Order.week_start_date == week_start,
        Order.status != "cancelled"
    ).first()
    if existing and not force_regenerate:
        # Check if any student's dietary restrictions changed since this order was generated
        restriction_changes = []
        for student in session.students:
            current = set(student.dietary_restrictions or [])
            oi_for_student = [oi for oi in existing.items if oi.student_id == student.id]
            if oi_for_student:
                recorded = set(oi_for_student[0].dietary_tags or [])
                added = sorted(current - recorded)
                removed = sorted(recorded - current)
                if added or removed:
                    restriction_changes.append({
                        "studentId": student.id,
                        "studentName": student.name,
                        "added": added,
                        "removed": removed,
                    })
        result = serialize_order(existing)
        result["existed"] = True
        result["restrictionChanges"] = restriction_changes
        if restriction_changes:
            result["warnings"] = [
                f"{c['studentName']}: dietary restrictions changed — regenerate to update their meal assignment"
                for c in restriction_changes
            ]
        return result
    if existing and force_regenerate:
        for oi in list(existing.items):
            db.delete(oi)
        db.delete(existing)
        db.commit()
    
    students = session.students
    if not students:
        raise HTTPException(status_code=400, detail="No students enrolled in this session")
    
    caterer = session.caterer
    if not caterer:
        raise HTTPException(status_code=400, detail="No caterer assigned to this session")
    
    menu_items = db.query(MenuItem).filter(
        MenuItem.caterer_id == caterer.id,
        MenuItem.available == True
    ).all()
    
    if not menu_items:
        raise HTTPException(status_code=400, detail="Caterer has no available menu items")
    
    opted_out = [s for s in students if s.opted_out_of_catering]
    students  = [s for s in students if not s.opted_out_of_catering]
    student_dicts = [{
        "id": s.id,
        "name": s.name,
        "year_level": s.year_level,
        "dietary_restrictions": s.dietary_restrictions or [],
        "opted_out_of_catering": False,
        "taste_preferences": s.taste_preferences or []
    } for s in students]

    session_date = None
    if week_start and session.day_of_week:
        day_offsets = {"Monday": 0, "Tuesday": 1, "Wednesday": 2, "Thursday": 3, "Friday": 4}
        try:
            week_start_date = datetime.strptime(week_start, "%Y-%m-%d")
            session_date = (week_start_date + timedelta(days=day_offsets.get(session.day_of_week, 0))).strftime("%Y-%m-%d")
        except Exception:
            session_date = None

    if session_date:
        school_exclusions = db.query(Exclusion).filter(
            Exclusion.school_id == session.school_id,
            Exclusion.date == session_date
        ).all()
        cancelled_years = set()
        for exclusion in school_exclusions:
            affected = (exclusion.affected_year_levels or "All").strip()
            if affected.lower() == "all":
                raise HTTPException(status_code=400, detail=f"Session cancelled: {exclusion.reason}")
            for token in affected.replace("Years", "").replace("Year", "").replace("and", ",").split(","):
                token = token.strip()
                if token.isdigit():
                    cancelled_years.add(int(token))

        absent_ids = {
            a.student_id for a in db.query(Absence).filter(
                Absence.session_id == session_id,
                Absence.date == session_date
            ).all()
        }
        student_dicts = [
            s for s in student_dicts
            if s["id"] not in absent_ids and s.get("year_level") not in cancelled_years
        ]

    if not student_dicts:
        raise HTTPException(status_code=400, detail="No attending students for this session and week")

    menu_item_dicts = [{
        "id": m.id,
        "name": m.name,
        "description": m.description or "",
        "dietary_tags": m.dietary_tags or [],
        "contains": m.contains or [],
        "estimated_cost": m.estimated_cost
    } for m in menu_items]

    selections = db.query(MealRequest).filter(
        MealRequest.session_id == session_id,
        MealRequest.week_start_date == week_start,
        MealRequest.status.in_(["pending", "approved", "selected"])
    ).all()
    student_selections = {s.student_id: s.requested_menu_item_id for s in selections}

    order_item_dicts = distribute_students_to_items(student_dicts, menu_item_dicts, session_id, week_start, student_selections)
    unassigned = [item for item in order_item_dicts if not item.get("menu_item_id")]
    if unassigned:
        raise HTTPException(status_code=409, detail={
            "message": "One or more students have no safe meal. Add a compatible menu item or manually resolve before ordering.",
            "unassigned": [{
                "studentId": item["student_id"],
                "studentName": item["student_name"],
                "reason": item["notes"],
                "dietaryTags": item.get("dietary_tags", []),
            } for item in unassigned]
        })
    
    summary = generate_order_summary(order_item_dicts)
    
    order = Order(
        id=str(uuid.uuid4()),
        session_id=session_id,
        caterer_id=caterer.id,
        week_start_date=week_start,
        status="draft",
        delivery_notes=session_delivery_instructions(session),
        total_meals=summary["total_meals"],
        total_cost=summary["total_cost"]
    )
    db.add(order)
    db.commit()
    db.refresh(order)
    
    for item_dict in order_item_dicts:
        order_item = OrderItem(
            id=item_dict["id"],
            order_id=order.id,
            menu_item_id=item_dict["menu_item_id"],
            student_id=item_dict["student_id"],
            quantity=item_dict["quantity"],
            unit_price=item_dict["unit_price"],
            dietary_tags=item_dict.get("dietary_tags", []),
            notes=item_dict.get("notes", "")
        )
        db.add(order_item)
    
    db.commit()

    warnings = []
    if opted_out:
        warnings.append(f"{len(opted_out)} student{'s' if len(opted_out) != 1 else ''} excluded — opted out of catering ({', '.join(s.name for s in opted_out)})")
    if not (caterer.email or "").strip():
        warnings.append(f"Caterer '{caterer.name}' has no email address on file — this order cannot be sent until one is added")

    school_label = session.school.name if session.school else session_id
    caterer_label = caterer.name if caterer else "unknown caterer"
    item_summary = ", ".join(f"{d['menu_item_name']} ×{d['quantity']}" for d in order_item_dicts[:5])
    log_operation(
        "order-gen",
        f"Generate order: {school_label} · {session.day_of_week} · week {week_start}",
        f"{order.total_meals} meals via {caterer_label} — {item_summary}",
    )
    return {
        "id": order.id,
        "session_id": order.session_id,
        "caterer_id": order.caterer_id,
        "week_start_date": order.week_start_date,
        "status": order.status,
        "delivery_notes": order.delivery_notes or "",
        "total_meals": order.total_meals,
        "total_cost": order.total_cost,
        "created_at": order.created_at.isoformat() if order.created_at else "",
        "items": order_item_dicts,
        "existed": False,
        "warnings": warnings,
        "opted_out_count": len(opted_out),
        "opted_out_students": [{"id": s.id, "name": s.name} for s in opted_out],
    }

# Valid forward (and reset) transitions for the order pipeline.
# Sending the email is the only route to "sent" — that happens via POST /send.
# All post-send steps require an explicit manager action.
ORDER_VALID_TRANSITIONS: dict = {
    "draft":            {"sent", "cancelled"},
    "generated":        {"sent", "cancelled"},
    "approved":         {"sent", "cancelled"},
    "sent":             {"preparing", "draft", "cancelled"},
    "preparing":        {"out_for_delivery", "cancelled"},
    "out_for_delivery": {"arrived", "cancelled"},
    "arrived":          {"delivered", "confirmed", "cancelled"},
    "delivered":        {"confirmed", "cancelled"},
    "confirmed":        {"cancelled"},
    "cancelled":        {"draft"},
    "completed":        set(),
    "failed":           {"draft"},
}

# Which statuses each manager-action is allowed to run from.
MANAGER_ACTION_REQUIRES: dict = {
    "preparing":        {"sent"},
    "out_for_delivery": {"preparing"},
    "arrived":          {"out_for_delivery", "sent"},   # caterers may skip preparing/OFD
    "late":             {"out_for_delivery", "sent"},
    "delivered":        {"arrived"},
    "confirmed":        {"arrived", "delivered"},
    "missing":          None,   # None = any status (appends issue, no status change)
    "incorrect":        None,
}


def _check_transition(order, new_status: str):
    """Raise 409 if the transition from order.status → new_status is not permitted."""
    current = order.status or "draft"
    allowed = ORDER_VALID_TRANSITIONS.get(current, set())
    if new_status not in allowed:
        raise HTTPException(
            status_code=409,
            detail=f"Cannot transition order from '{current}' to '{new_status}'. "
                   f"Allowed next states: {sorted(allowed) or ['none']}."
        )


@app.patch("/api/orders/{order_id}/status")
async def update_order_status(order_id: str, request: dict, db: Session = Depends(get_db)):
    from datetime import datetime

    order = db.query(Order).filter(Order.id == order_id).first()
    if not order:
        raise HTTPException(status_code=404, detail="Order not found")

    new_status = request.get("status")
    if new_status not in ORDER_VALID_TRANSITIONS:
        raise HTTPException(
            status_code=400,
            detail=f"Invalid status '{new_status}'. Valid values: {sorted(ORDER_VALID_TRANSITIONS)}"
        )

    _check_transition(order, new_status)

    order.status = new_status
    now = datetime.utcnow()
    if new_status == "sent":
        order.sent_at = now
    elif new_status == "confirmed":
        order.confirmed_at = now
    elif new_status == "delivered":
        order.delivered_at = now
    elif new_status == "cancelled":
        order.cancelled_at = now

    db.commit()
    db.refresh(order)

    # ── Airtable + Make.com sync (fire-and-forget) ──────────────────────────
    try:
        _sess2 = db.query(DBSession).filter(DBSession.id == order.session_id).first() if order.session_id else None
        _cat2 = db.query(Caterer).filter(Caterer.id == order.caterer_id).first() if order.caterer_id else None
        _school2 = db.query(School).filter(School.id == _sess2.school_id).first() if _sess2 else None
        _caterer_name2 = _cat2.name if _cat2 else ""
        _caterer_email2 = getattr(_cat2, "email", "") or ""
        _school_name2 = _school2.name if _school2 else ""
        try:
            from supabase_client import sync_order as _at_sync
        except ImportError:
            from backend.supabase_client import sync_order as _at_sync
        try:
            from make_client import trigger_order_status as _make_trigger
        except ImportError:
            from backend.make_client import trigger_order_status as _make_trigger
        _at_sync(order.id, order.status, _caterer_name2, _school_name2, order.week_start_date or "", order.total_meals or 0)
        _make_trigger(order.id, order.status, _caterer_name2, _caterer_email2, _school_name2, order.week_start_date or "", order.total_meals or 0)
    except Exception as _e:
        print(f"[Sync] non-critical error: {_e}")

    return {"id": order.id, "status": order.status}

@app.post("/api/orders/{order_id}/confirm-delivery")
async def confirm_delivery(order_id: str, req: Request, db: Session = Depends(get_db)):
    from datetime import datetime
    order = db.query(Order).filter(Order.id == order_id).first()
    if not order:
        raise HTTPException(status_code=404, detail="Order not found")
    try:
        data = await req.json()
    except Exception:
        data = {}
    _check_transition(order, "arrived")
    order.status = "arrived"
    order.arrived_at = datetime.utcnow()
    order.delivery_issues = {
        "arrivedOnTime": data.get("arrivedOnTime", True),
        "itemsCorrect": data.get("itemsCorrect", True),
        "missingCount": data.get("missingCount", 0),
        "qualityIssue": data.get("qualityIssue", False),
        "qualityDescription": data.get("qualityDescription", ""),
    }
    order.manager_notes = data.get("notes", "")
    db.commit()
    db.refresh(order)

    # ── Airtable + Make.com sync (fire-and-forget) ──────────────────────────
    try:
        _sess = db.query(DBSession).filter(DBSession.id == order.session_id).first() if order.session_id else None
        _cat = db.query(Caterer).filter(Caterer.id == order.caterer_id).first() if order.caterer_id else None
        _school = db.query(School).filter(School.id == _sess.school_id).first() if _sess else None
        _caterer_name = _cat.name if _cat else ""
        _caterer_email = getattr(_cat, "email", "") or ""
        _school_name = _school.name if _school else ""
        try:
            from supabase_client import sync_delivery as _at_del
        except ImportError:
            from backend.supabase_client import sync_delivery as _at_del
        try:
            from make_client import trigger_delivery as _make_del
        except ImportError:
            from backend.make_client import trigger_delivery as _make_del
        _at_del(order.id, _caterer_name, _school_name,
                data.get("arrivedOnTime", True), data.get("itemsCorrect", True),
                data.get("missingCount", 0), data.get("qualityIssue", False),
                data.get("notes", ""))
        _make_del(order.id, _caterer_name, _caterer_email, _school_name,
                  data.get("arrivedOnTime", True), data.get("itemsCorrect", True),
                  data.get("missingCount", 0), data.get("qualityIssue", False),
                  data.get("notes", ""))
    except Exception as _e:
        print(f"[Sync] non-critical error: {_e}")

    return {"id": order.id, "status": order.status, "arrived_at": order.arrived_at.isoformat() if order.arrived_at else None}

# ─── Meal Ratings ────────────────────────────────────────────────────────────

@app.get("/api/meal-ratings")
async def get_meal_ratings(student_id: Optional[str] = None, db: Session = Depends(get_db)):
    import uuid
    q = db.query(MealRating)
    if student_id:
        q = q.filter(MealRating.student_id == student_id)
    ratings = q.order_by(MealRating.created_at.desc()).all()
    return {"ratings": [{
        "id": r.id,
        "studentId": r.student_id,
        "sessionId": r.session_id,
        "menuItemId": r.menu_item_id,
        "menuItemName": r.menu_item.name if r.menu_item else "",
        "orderId": r.order_id,
        "date": r.date,
        "rating": r.rating,
        "feedback": r.feedback or "",
        "tags": r.tags or [],
        "createdAt": r.created_at.isoformat() if r.created_at else "",
    } for r in ratings]}

@app.post("/api/meal-ratings")
async def add_meal_rating(data: dict, db: Session = Depends(get_db)):
    import uuid
    existing = db.query(MealRating).filter(
        MealRating.student_id == data.get("studentId"),
        MealRating.menu_item_id == data.get("menuItemId"),
        MealRating.order_id == data.get("orderId"),
    ).first()
    if existing:
        existing.rating = data.get("rating", existing.rating)
        existing.feedback = data.get("feedback", existing.feedback)
        existing.tags = data.get("tags", existing.tags)
        db.commit()
        db.refresh(existing)
        r = existing
    else:
        r = MealRating(
            id=f"rating-{uuid.uuid4().hex[:8]}",
            student_id=data.get("studentId"),
            session_id=data.get("sessionId"),
            menu_item_id=data.get("menuItemId"),
            order_id=data.get("orderId"),
            date=data.get("date", ""),
            rating=data.get("rating", 3),
            feedback=data.get("feedback"),
            tags=data.get("tags", []),
        )
        db.add(r)
        db.commit()
        db.refresh(r)
    return {
        "id": r.id, "studentId": r.student_id, "sessionId": r.session_id,
        "menuItemId": r.menu_item_id, "orderId": r.order_id,
        "date": r.date, "rating": r.rating, "feedback": r.feedback or "",
        "tags": r.tags or [], "createdAt": r.created_at.isoformat() if r.created_at else "",
    }

# ─── Meal Requests ────────────────────────────────────────────────────────────

@app.get("/api/meal-requests")
async def get_meal_requests(student_id: Optional[str] = None, session_id: Optional[str] = None, week_start_date: Optional[str] = None, db: Session = Depends(get_db)):
    q = db.query(MealRequest)
    if student_id:
        q = q.filter(MealRequest.student_id == student_id)
    if session_id:
        q = q.filter(MealRequest.session_id == session_id)
    if week_start_date:
        q = q.filter(MealRequest.week_start_date == week_start_date)
    reqs = q.order_by(MealRequest.created_at.desc()).all()
    return {"requests": [{
        "id": r.id,
        "studentId": r.student_id,
        "sessionId": r.session_id,
        "weekStartDate": r.week_start_date,
        "requestedMenuItemId": r.requested_menu_item_id,
        "menuItemName": r.menu_item.name if r.menu_item else "",
        "status": r.status,
        "reason": r.reason or "",
        "createdAt": r.created_at.isoformat() if r.created_at else "",
        "updatedAt": r.updated_at.isoformat() if r.updated_at else None,
    } for r in reqs]}

@app.post("/api/sessions/{session_id}/rollover-week")
async def rollover_week(session_id: str, data: dict, db: Session = Depends(get_db)):
    import uuid, random
    week_start = data.get("week_start_date")
    seed = data.get("seed", False)
    if not week_start:
        raise HTTPException(status_code=400, detail="week_start_date required")
    prev_week = (datetime.strptime(week_start, "%Y-%m-%d") - timedelta(days=7)).strftime("%Y-%m-%d")
    session = db.query(DBSession).filter(DBSession.id == session_id).first()
    if not session:
        raise HTTPException(status_code=404, detail="Session not found")
    existing = db.query(MealRequest).filter(
        MealRequest.session_id == session_id,
        MealRequest.week_start_date == week_start,
        MealRequest.status.in_(["pending", "approved", "selected"])
    ).all()
    existing_student_ids = {r.student_id for r in existing}
    menu_items = db.query(MenuItem).filter(
        MenuItem.caterer_id == session.caterer_id,
        MenuItem.available == True
    ).all()
    available_item_ids = {mi.id for mi in menu_items}
    rolled_over = 0
    for student in session.students:
        if student.id in existing_student_ids:
            continue
        prev_req = db.query(MealRequest).filter(
            MealRequest.student_id == student.id,
            MealRequest.session_id == session_id,
            MealRequest.week_start_date == prev_week,
            MealRequest.status.in_(["pending", "approved", "selected"])
        ).first()
        menu_item_id = None
        reason = None
        if prev_req and prev_req.requested_menu_item_id in available_item_ids:
            menu_item_id = prev_req.requested_menu_item_id
            reason = "Rolled over from previous week"
        elif seed and menu_items:
            compatible = [mi for mi in menu_items if menu_item_meets_restrictions(
                {"id": mi.id, "name": mi.name, "description": mi.description or "",
                 "contains": mi.contains or [], "estimated_cost": mi.estimated_cost},
                student.dietary_restrictions or []
            )]
            if compatible:
                menu_item_id = random.choice(compatible).id
                reason = "Auto-assigned"
        if menu_item_id:
            db.add(MealRequest(
                id=f"mreq-{uuid.uuid4().hex[:8]}",
                student_id=student.id,
                session_id=session_id,
                week_start_date=week_start,
                requested_menu_item_id=menu_item_id,
                status="pending",
                reason=reason,
            ))
            rolled_over += 1
    db.commit()
    return {"rolledOver": rolled_over, "weekStart": week_start, "prevWeek": prev_week}

@app.post("/api/meal-requests")
async def add_meal_request(data: dict, db: Session = Depends(get_db)):
    import uuid
    from datetime import datetime
    student_id = data.get("studentId")
    session_id = data.get("sessionId")
    week_start = data.get("weekStartDate")

    absence = _student_absent_for_request(db, student_id, session_id, week_start)
    if absence:
        raise HTTPException(status_code=400, detail="You are marked absent for this session, so meal ordering is unavailable")

    existing = db.query(MealRequest).filter(
        MealRequest.student_id == student_id,
        MealRequest.session_id == session_id,
        MealRequest.week_start_date == week_start,
        MealRequest.status.in_(["pending", "approved"]),
    ).first()
    if existing:
        raise HTTPException(status_code=400, detail="An active request already exists for this session and week")
    r = MealRequest(
        id=f"mreq-{uuid.uuid4().hex[:8]}",
        student_id=student_id,
        session_id=session_id,
        week_start_date=week_start,
        requested_menu_item_id=data.get("requestedMenuItemId"),
        status="pending",
        reason=data.get("reason"),
    )
    db.add(r)
    db.commit()
    db.refresh(r)
    return {
        "id": r.id, "studentId": r.student_id, "sessionId": r.session_id,
        "weekStartDate": r.week_start_date, "requestedMenuItemId": r.requested_menu_item_id,
        "menuItemName": r.menu_item.name if r.menu_item else "",
        "status": r.status, "reason": r.reason or "",
        "createdAt": r.created_at.isoformat() if r.created_at else "",
        "updatedAt": None,
    }

@app.patch("/api/meal-requests/{request_id}/status")
async def update_meal_request_status(request_id: str, data: dict, db: Session = Depends(get_db)):
    from datetime import datetime
    r = db.query(MealRequest).filter(MealRequest.id == request_id).first()
    if not r:
        raise HTTPException(status_code=404, detail="Meal request not found")
    r.status = data.get("status", r.status)
    r.updated_at = datetime.utcnow()
    db.commit()
    db.refresh(r)
    return {
        "id": r.id, "studentId": r.student_id, "sessionId": r.session_id,
        "weekStartDate": r.week_start_date, "requestedMenuItemId": r.requested_menu_item_id,
        "status": r.status, "reason": r.reason or "",
        "createdAt": r.created_at.isoformat() if r.created_at else "",
        "updatedAt": r.updated_at.isoformat() if r.updated_at else None,
    }

@app.get("/api/sessions/{session_id}/menu")
async def get_session_menu(session_id: str, db: Session = Depends(get_db)):
    session = db.query(DBSession).filter(DBSession.id == session_id).first()
    if not session:
        raise HTTPException(status_code=404, detail="Session not found")
    if not session.caterer_id:
        raise HTTPException(status_code=400, detail="No caterer assigned to this session")

    menu_items = db.query(MenuItem).filter(
        MenuItem.caterer_id == session.caterer_id,
        MenuItem.available == True
    ).all()

    return {
        "sessionId": session_id,
        "catererId": session.caterer_id,
        "catererName": session.caterer.name if session.caterer else None,
        "menuItems": [{
            "id": m.id,
            "name": m.name,
            "description": m.description or "",
            "dietaryTags": m.dietary_tags or [],
            "contains": m.contains or [],
            "estimatedCost": m.estimated_cost,
            "available": m.available,
        } for m in menu_items]
    }

@app.get("/api/students/{student_id}/sessions")
async def get_student_sessions(student_id: str, db: Session = Depends(get_db)):
    student = db.query(Student).filter(Student.id == student_id).first()
    if not student:
        raise HTTPException(status_code=404, detail="Student not found")

    sessions = student.sessions
    return {
        "studentId": student_id,
        "studentName": student.name,
        "sessions": [{
            "id": s.id,
            "schoolId": s.school_id,
            "schoolName": s.school.name if s.school else None,
            "dayOfWeek": s.day_of_week,
            "startTime": s.start_time,
            "endTime": s.end_time,
            "dinnerBreakTime": s.dinner_break_time,
            "building": s.building,
            "room": s.room,
            "catererId": s.caterer_id,
            "catererName": s.caterer.name if s.caterer else None,
        } for s in sessions]
    }

@app.get("/api/students/{student_id}/available-meals")
async def get_student_available_meals(student_id: str, week_start_date: str, db: Session = Depends(get_db)):
    student = db.query(Student).filter(Student.id == student_id).first()
    if not student:
        raise HTTPException(status_code=404, detail="Student not found")

    sessions = student.sessions
    if not sessions:
        return {"studentId": student_id, "meals": []}

    meals = []
    for session in sessions:
        if not session.caterer_id:
            continue
        menu_items = db.query(MenuItem).filter(
            MenuItem.caterer_id == session.caterer_id,
            MenuItem.available == True
        ).all()

        for m in menu_items:
            meals.append({
                "id": m.id,
                "name": m.name,
                "description": m.description or "",
                "dietaryTags": m.dietary_tags or [],
                "contains": m.contains or [],
                "estimatedCost": m.estimated_cost,
                "catererId": session.caterer_id,
                "catererName": session.caterer.name if session.caterer else None,
                "sessionId": session.id,
                "sessionDay": session.day_of_week,
                "schoolName": session.school.name if session.school else None,
            })

    return {"studentId": student_id, "meals": meals}

# ─── Authentication ─────────────────────────────────────────────────────────────

CATERING_PASSWORD_HASHES = {
    # Admin
    "admin@example.com": "0ead2060b65992dca4769af601a1b3a35ef38cfad2c2c465bb160ea764157c5d",
    # Staff / Managers
    "alex@example.com": "0ead2060b65992dca4769af601a1b3a35ef38cfad2c2c465bb160ea764157c5d",
    "blair@example.com": "0ead2060b65992dca4769af601a1b3a35ef38cfad2c2c465bb160ea764157c5d",
    "gray@example.com": "0ead2060b65992dca4769af601a1b3a35ef38cfad2c2c465bb160ea764157c5d",
    "casey@example.com": "0ead2060b65992dca4769af601a1b3a35ef38cfad2c2c465bb160ea764157c5d",
    "drew@example.com": "0ead2060b65992dca4769af601a1b3a35ef38cfad2c2c465bb160ea764157c5d",
    "ellis@example.com": "0ead2060b65992dca4769af601a1b3a35ef38cfad2c2c465bb160ea764157c5d",
    "finley@example.com": "0ead2060b65992dca4769af601a1b3a35ef38cfad2c2c465bb160ea764157c5d",
    # Students
    "student001@example.com": "0ead2060b65992dca4769af601a1b3a35ef38cfad2c2c465bb160ea764157c5d",
    "student002@example.com": "0ead2060b65992dca4769af601a1b3a35ef38cfad2c2c465bb160ea764157c5d",
    "student003@example.com": "0ead2060b65992dca4769af601a1b3a35ef38cfad2c2c465bb160ea764157c5d",
    "student004@example.com": "0ead2060b65992dca4769af601a1b3a35ef38cfad2c2c465bb160ea764157c5d",
    "student006@example.com": "0ead2060b65992dca4769af601a1b3a35ef38cfad2c2c465bb160ea764157c5d",
    "student005@example.com": "0ead2060b65992dca4769af601a1b3a35ef38cfad2c2c465bb160ea764157c5d",
    "student007@example.com": "0ead2060b65992dca4769af601a1b3a35ef38cfad2c2c465bb160ea764157c5d",
    "student008@example.com": "0ead2060b65992dca4769af601a1b3a35ef38cfad2c2c465bb160ea764157c5d",
    "student009@example.com": "0ead2060b65992dca4769af601a1b3a35ef38cfad2c2c465bb160ea764157c5d",
    "student010@example.com": "0ead2060b65992dca4769af601a1b3a35ef38cfad2c2c465bb160ea764157c5d",
    "student011@example.com": "0ead2060b65992dca4769af601a1b3a35ef38cfad2c2c465bb160ea764157c5d",
    "student012@example.com": "0ead2060b65992dca4769af601a1b3a35ef38cfad2c2c465bb160ea764157c5d",
    "student013@example.com": "0ead2060b65992dca4769af601a1b3a35ef38cfad2c2c465bb160ea764157c5d",
    "student014@example.com": "0ead2060b65992dca4769af601a1b3a35ef38cfad2c2c465bb160ea764157c5d",
    "student015@example.com": "0ead2060b65992dca4769af601a1b3a35ef38cfad2c2c465bb160ea764157c5d",
    "student016@example.com": "0ead2060b65992dca4769af601a1b3a35ef38cfad2c2c465bb160ea764157c5d",
    "student017@example.com": "0ead2060b65992dca4769af601a1b3a35ef38cfad2c2c465bb160ea764157c5d",
    "student308@example.com": "0ead2060b65992dca4769af601a1b3a35ef38cfad2c2c465bb160ea764157c5d",
    "student309@example.com": "0ead2060b65992dca4769af601a1b3a35ef38cfad2c2c465bb160ea764157c5d",
    "student310@example.com": "0ead2060b65992dca4769af601a1b3a35ef38cfad2c2c465bb160ea764157c5d",
    "student311@example.com": "0ead2060b65992dca4769af601a1b3a35ef38cfad2c2c465bb160ea764157c5d",
    "student312@example.com": "0ead2060b65992dca4769af601a1b3a35ef38cfad2c2c465bb160ea764157c5d",
    "student313@example.com": "0ead2060b65992dca4769af601a1b3a35ef38cfad2c2c465bb160ea764157c5d",
    "student314@example.com": "0ead2060b65992dca4769af601a1b3a35ef38cfad2c2c465bb160ea764157c5d",
    "student315@example.com": "0ead2060b65992dca4769af601a1b3a35ef38cfad2c2c465bb160ea764157c5d",
    "student316@example.com": "0ead2060b65992dca4769af601a1b3a35ef38cfad2c2c465bb160ea764157c5d",
    "student317@example.com": "0ead2060b65992dca4769af601a1b3a35ef38cfad2c2c465bb160ea764157c5d",
    "student318@example.com": "0ead2060b65992dca4769af601a1b3a35ef38cfad2c2c465bb160ea764157c5d",
    "student106@example.com": "0ead2060b65992dca4769af601a1b3a35ef38cfad2c2c465bb160ea764157c5d",
    "student319@example.com": "0ead2060b65992dca4769af601a1b3a35ef38cfad2c2c465bb160ea764157c5d",
    "student320@example.com": "0ead2060b65992dca4769af601a1b3a35ef38cfad2c2c465bb160ea764157c5d",
    "student321@example.com": "0ead2060b65992dca4769af601a1b3a35ef38cfad2c2c465bb160ea764157c5d",
    "student322@example.com": "0ead2060b65992dca4769af601a1b3a35ef38cfad2c2c465bb160ea764157c5d",
    "student323@example.com": "0ead2060b65992dca4769af601a1b3a35ef38cfad2c2c465bb160ea764157c5d",
    "student324@example.com": "0ead2060b65992dca4769af601a1b3a35ef38cfad2c2c465bb160ea764157c5d",
    "student119@example.com": "0ead2060b65992dca4769af601a1b3a35ef38cfad2c2c465bb160ea764157c5d",
    "student325@example.com": "0ead2060b65992dca4769af601a1b3a35ef38cfad2c2c465bb160ea764157c5d",
    "student326@example.com": "0ead2060b65992dca4769af601a1b3a35ef38cfad2c2c465bb160ea764157c5d",
    "student327@example.com": "0ead2060b65992dca4769af601a1b3a35ef38cfad2c2c465bb160ea764157c5d",
    # East School
    "student328@example.com": "0ead2060b65992dca4769af601a1b3a35ef38cfad2c2c465bb160ea764157c5d",
}

STAFF_EMAILS = {
    "alex@example.com": {"name": "Alex", "type": "manager"},
    "blair@example.com": {"name": "Blair", "type": "manager"},
    "gray@example.com": {"name": "Gray", "type": "tutor"},
    "casey@example.com": {"name": "Casey", "type": "manager"},
    "drew@example.com": {"name": "Drew", "type": "manager"},
    "ellis@example.com": {"name": "Ellis", "type": "manager"},
    "finley@example.com": {"name": "Finley", "type": "tutor"},
}

STUDENT_PROFILES = {
    # LAKE
    "student001@example.com":        {"name": "Student 001",       "school": "Lake School",         "yearLevel": 11},
    "student002@example.com":       {"name": "Student 002",      "school": "Lake School",         "yearLevel": 11},
    "student003@example.com":            {"name": "Student 003",       "school": "Lake School",         "yearLevel": 12},
    "student004@example.com":  {"name": "Student 004", "school": "Lake School",         "yearLevel": 12},
    "student006@example.com":            {"name": "Student 006",     "school": "Lake School",         "yearLevel": 12},
    "student005@example.com":     {"name": "Student 005",    "school": "Lake School",         "yearLevel": 12},
    "student007@example.com":      {"name": "Student 007",     "school": "Lake School",         "yearLevel": 12},
    "student008@example.com":       {"name": "Student 008",      "school": "Lake School",         "yearLevel": 11},
    "student009@example.com":    {"name": "Student 009",   "school": "Lake School",         "yearLevel": 11},
    "student010@example.com":   {"name": "Student 010",   "school": "Lake School",         "yearLevel": 11},
    "student011@example.com":     {"name": "Student 011",    "school": "Lake School",         "yearLevel": 12},
    "student012@example.com":  {"name": "Student 012", "school": "Lake School",         "yearLevel": 12},
    "student013@example.com":       {"name": "Student 013",      "school": "Lake School",         "yearLevel": 12},
    "student014@example.com":         {"name": "Student 014",  "school": "Lake School",         "yearLevel": 12},
    "student015@example.com":    {"name": "Student 015",   "school": "Lake School",         "yearLevel": 12},
    "student016@example.com":   {"name": "Student 016",  "school": "Lake School",         "yearLevel": 12},
    "student017@example.com":          {"name": "Student 017",         "school": "Lake School",         "yearLevel": 12},
    # PARK
    "student308@example.com":      {"name": "Student 308",    "school": "Park School",                 "yearLevel": 11},
    "student309@example.com":  {"name": "Student 309","school": "Park School",                 "yearLevel": 12},
    "student310@example.com":       {"name": "Student 310",     "school": "Park School",                 "yearLevel": 11},
    "student311@example.com":      {"name": "Student 311",    "school": "Park School",                 "yearLevel": 12},
    "student312@example.com":      {"name": "Student 312",    "school": "Park School",                 "yearLevel": 10},
    # South School
    "student313@example.com":  {"name": "Student 313",  "school": "South School",    "yearLevel": 12},
    "student314@example.com":   {"name": "Student 314",   "school": "South School",    "yearLevel": 11},
    "student315@example.com":     {"name": "Student 315",     "school": "South School",    "yearLevel": 11},
    # West School
    "student316@example.com":  {"name": "Student 316", "school": "West School", "yearLevel": 12},
    "student317@example.com":       {"name": "Student 317",      "school": "West School", "yearLevel": 11},
    "student318@example.com":          {"name": "Student 318",         "school": "West School", "yearLevel": 10},
    "student106@example.com":     {"name": "Student 106",    "school": "West School", "yearLevel": 12},
    "student319@example.com":  {"name": "Student 319", "school": "West School", "yearLevel": 11},
    # North School
    "student320@example.com":  {"name": "Student 320",   "school": "North School",                    "yearLevel": 12},
    "student321@example.com":    {"name": "Student 321",     "school": "North School",                    "yearLevel": 11},
    "student322@example.com":    {"name": "Student 322",     "school": "North School",                    "yearLevel": 10},
    "student323@example.com":   {"name": "Student 323",    "school": "North School",                    "yearLevel": 12},
    # HILL
    "student324@example.com":    {"name": "Student 324",   "school": "Hill School",      "yearLevel": 12},
    "student119@example.com":      {"name": "Student 119",     "school": "Hill School",      "yearLevel": 11},
    "student325@example.com":     {"name": "Student 325",    "school": "Hill School",      "yearLevel": 12},
    "student326@example.com":    {"name": "Student 326",   "school": "Hill School",      "yearLevel": 11},
    "student327@example.com":     {"name": "Student 327",    "school": "Hill School",      "yearLevel": 10},
    # East School
    "student328@example.com":        {"name": "Student 328",      "school": "East School",             "yearLevel": 11},
}

class LoginRequest(BaseModel):
    email: str
    password: str

@app.post("/api/auth/login")
async def auth_login(data: LoginRequest, db: Session = Depends(get_db)):
    email = data.email.lower().strip()
    password = data.password

    # Hash the password
    pw_hash = hashlib.sha256(password.encode()).hexdigest()

    # Check admin
    if email == "admin@example.com":
        if pw_hash == CATERING_PASSWORD_HASHES.get(email):
            return {"role": "admin", "name": "Administrator"}
        raise HTTPException(status_code=401, detail="Invalid credentials")

    # Check staff
    if email in STAFF_EMAILS:
        if pw_hash == CATERING_PASSWORD_HASHES.get(email):
            staff = STAFF_EMAILS[email]
            return {"role": "staff", "name": staff["name"], "staffType": staff["type"]}
        raise HTTPException(status_code=401, detail="Invalid credentials")

    # Check student - verify credentials first, then enrich with DB data
    expected_hash = CATERING_PASSWORD_HASHES.get(email)
    if not expected_hash:
        raise HTTPException(status_code=401, detail="No account found with that email")

    if pw_hash != expected_hash:
        raise HTTPException(status_code=401, detail="Invalid credentials")

    student = db.query(Student).filter(Student.student_email == email).first()
    if not student:
        student = db.query(Student).filter(Student.parent_email == email).first()

    if student:
        school_name = student.school.name if student.school else (student.school_id or "")
        return {
            "role": "student",
            "name": student.name,
            "email": email,
            "school": school_name,
            "yearLevel": student.year_level,
        }

    profile = STUDENT_PROFILES.get(email, {})
    return {
        "role": "student",
        "name": profile.get("name", email.split("@")[0]),
        "email": email,
        "school": profile.get("school", ""),
        "yearLevel": profile.get("yearLevel", 10),
    }

# ─── Student Feedback ───────────────────────────────────────────────────────────

@app.get("/api/student-feedback")
async def get_student_feedback(student_id: Optional[str] = None, staff_name: Optional[str] = None, db: Session = Depends(get_db)):
    q = db.query(StudentFeedback)
    if student_id:
        q = q.filter(StudentFeedback.student_id == student_id)
    if staff_name:
        q = q.filter(StudentFeedback.staff_name == staff_name)
    feedbacks = q.order_by(StudentFeedback.created_at.desc()).all()
    return {"feedback": [{
        "id": f.id,
        "studentId": f.student_id,
        "studentName": f.student.name if f.student else "",
        "staffName": f.staff_name,
        "sessionId": f.session_id,
        "weekStartDate": f.week_start_date,
        "subject": f.subject,
        "effortGrade": f.effort_grade,
        "feedbackText": f.feedback_text or "",
        "createdAt": f.created_at.isoformat() if f.created_at else "",
    } for f in feedbacks]}

class FeedbackInput(BaseModel):
    student_id: str
    staff_name: str
    session_id: str
    week_start_date: str
    subject: str
    effort_grade: str
    feedback_text: str = ""

@app.post("/api/student-feedback")
async def add_student_feedback(data: FeedbackInput, db: Session = Depends(get_db)):
    import uuid
    f = StudentFeedback(
        id=f"fb-{uuid.uuid4().hex[:8]}",
        student_id=data.student_id,
        staff_name=data.staff_name,
        session_id=data.session_id,
        week_start_date=data.week_start_date,
        subject=data.subject,
        effort_grade=data.effort_grade,
        feedback_text=data.feedback_text,
    )
    db.add(f)
    db.commit()
    db.refresh(f)
    return {"id": f.id, "studentId": f.student_id, "studentName": f.student.name if f.student else "", "subject": f.subject, "effortGrade": f.effort_grade, "createdAt": f.created_at.isoformat() if f.created_at else ""}

# ─── Weekly Menu Configs ──────────────────────────────────────────────────────

@app.get("/api/weekly-menu-configs")
def get_weekly_menu_configs(session_id: Optional[str] = None, week_start_date: Optional[str] = None, db: Session = Depends(get_db)):
    q = db.query(WeeklyMenuConfig)
    if session_id:
        q = q.filter(WeeklyMenuConfig.session_id == session_id)
    if week_start_date:
        q = q.filter(WeeklyMenuConfig.week_start_date == week_start_date)
    configs = q.all()
    return {"configs": [
        {
            "id": c.id,
            "sessionId": c.session_id,
            "weekStartDate": c.week_start_date,
            "availableItemIds": c.available_item_ids or [],
            "status": c.status,
            "lockDeadline": c.lock_deadline,
            "sendTimeOverride": c.send_time_override,
            "createdBy": c.created_by,
            "createdAt": c.created_at.isoformat() if c.created_at else None,
            "updatedAt": c.updated_at.isoformat() if c.updated_at else None,
        }
        for c in configs
    ]}

@app.post("/api/weekly-menu-configs")
def create_weekly_menu_config(data: WeeklyMenuConfigModel, db: Session = Depends(get_db)):
    import uuid
    existing = db.query(WeeklyMenuConfig).filter(
        WeeklyMenuConfig.session_id == data.session_id,
        WeeklyMenuConfig.week_start_date == data.week_start_date
    ).first()
    if existing:
        # Update instead of create
        existing.available_item_ids = data.available_item_ids
        existing.status = data.status
        existing.lock_deadline = data.lock_deadline
        existing.send_time_override = data.send_time_override
        existing.updated_at = datetime.utcnow()
        db.commit()
        db.refresh(existing)
        c = existing
    else:
        c = WeeklyMenuConfig(
            id=str(uuid.uuid4()),
            session_id=data.session_id,
            week_start_date=data.week_start_date,
            available_item_ids=data.available_item_ids,
            status=data.status,
            lock_deadline=data.lock_deadline,
            send_time_override=data.send_time_override,
            created_by=data.created_by,
        )
        db.add(c)
        db.commit()
        db.refresh(c)
    return {
        "id": c.id,
        "sessionId": c.session_id,
        "weekStartDate": c.week_start_date,
        "availableItemIds": c.available_item_ids or [],
        "status": c.status,
        "lockDeadline": c.lock_deadline,
        "sendTimeOverride": c.send_time_override,
        "createdBy": c.created_by,
        "createdAt": c.created_at.isoformat() if c.created_at else None,
        "updatedAt": c.updated_at.isoformat() if c.updated_at else None,
    }

@app.patch("/api/weekly-menu-configs/{config_id}")
def update_weekly_menu_config(config_id: str, data: dict, db: Session = Depends(get_db)):
    c = db.query(WeeklyMenuConfig).filter(WeeklyMenuConfig.id == config_id).first()
    if not c:
        raise HTTPException(status_code=404, detail="Config not found")
    if "availableItemIds" in data:
        c.available_item_ids = data["availableItemIds"]
    if "status" in data:
        c.status = data["status"]
    if "lockDeadline" in data:
        c.lock_deadline = data["lockDeadline"]
    if "sendTimeOverride" in data:
        c.send_time_override = data["sendTimeOverride"]
    c.updated_at = datetime.utcnow()
    db.commit()
    db.refresh(c)
    return {
        "id": c.id,
        "sessionId": c.session_id,
        "weekStartDate": c.week_start_date,
        "availableItemIds": c.available_item_ids or [],
        "status": c.status,
        "lockDeadline": c.lock_deadline,
        "sendTimeOverride": c.send_time_override,
        "createdAt": c.created_at.isoformat() if c.created_at else None,
        "updatedAt": c.updated_at.isoformat() if c.updated_at else None,
    }

@app.delete("/api/weekly-menu-configs/{config_id}")
def delete_weekly_menu_config(config_id: str, db: Session = Depends(get_db)):
    c = db.query(WeeklyMenuConfig).filter(WeeklyMenuConfig.id == config_id).first()
    if not c:
        raise HTTPException(status_code=404, detail="Config not found")
    db.delete(c)
    db.commit()
    return {"ok": True}

@app.get("/api/catering-emails/generate")
async def generate_catering_emails(week_start_date: str, db: Session = Depends(get_db)):
    raise HTTPException(status_code=410, detail="Delivery email generation has been removed")

@app.post("/api/meal-requests/approve-all")
async def approve_all_requests(week_start_date: str, db: Session = Depends(get_db)):
    from datetime import datetime
    requests = db.query(MealRequest).filter(
        MealRequest.week_start_date == week_start_date,
        MealRequest.status == "pending"
    ).all()
    for r in requests:
        r.status = "approved"
        r.updated_at = datetime.utcnow()
    db.commit()
    return {"approved": len(requests)}

class AbsenceEmailInput(BaseModel):
    from_email: str
    subject: str
    body: str

@app.post("/api/emails/process-absence")
async def process_absence_email(data: AbsenceEmailInput, db: Session = Depends(get_db)):
    import re, uuid
    from datetime import datetime

    full_text = f"{data.subject} {data.body}".lower()
    results = {"found": False, "studentName": "", "date": "", "sessionDay": "", "actions": []}

    all_students = db.query(Student).all()
    matched_student = None
    for student in all_students:
        name_parts = student.name.lower().split()
        if len(name_parts) >= 2:
            if name_parts[0] in full_text and name_parts[1] in full_text:
                matched_student = student
                break
        if student.name.lower() in full_text:
            matched_student = student
            break

    if not matched_student:
        matched_student = db.query(Student).filter(Student.parent_email == data.from_email).first()

    if not matched_student:
        results["message"] = "Could not identify student from email"
        return results

    results["found"] = True
    results["studentName"] = matched_student.name

    date_match = re.search(r'(\d{1,2}[/-]\d{1,2}[/-]\d{2,4}|\d{4}-\d{2}-\d{2})', data.subject + " " + data.body)
    date_str = None
    if date_match:
        date_str = date_match.group(1)
        try:
            for fmt in ["%d/%m/%Y", "%d-%m-%Y", "%Y-%m-%d", "%d/%m/%y"]:
                try:
                    parsed = datetime.strptime(date_str, fmt)
                    date_str = parsed.strftime("%Y-%m-%d")
                    break
                except ValueError:
                    continue
        except:
            date_str = datetime.now().strftime("%Y-%m-%d")
    else:
        date_str = datetime.now().strftime("%Y-%m-%d")

    results["date"] = date_str

    day_names = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"]
    day_idx = datetime.strptime(date_str, "%Y-%m-%d").weekday()
    session_day = day_names[day_idx]
    results["sessionDay"] = session_day

    sessions = db.query(DBSession).filter(
        DBSession.school_id == matched_student.school_id,
        DBSession.day_of_week == session_day
    ).all()

    for session in sessions:
        existing_absence = db.query(Absence).filter(
            Absence.student_id == matched_student.id,
            Absence.session_id == session.id,
            Absence.date == date_str
        ).first()

        if not existing_absence:
            absence = Absence(
                id=f"abs-{uuid.uuid4().hex[:8]}",
                student_id=matched_student.id,
                session_id=session.id,
                date=date_str,
                reason=f"Parent email: {data.subject[:100]}"
            )
            db.add(absence)
            results["actions"].append(f"Created absence for {matched_student.name} on {date_str} ({session_day})")

        existing_attendance = db.query(Attendance).filter(
            Attendance.student_id == matched_student.id,
            Attendance.session_id == session.id,
            Attendance.date == date_str
        ).first()

        if not existing_attendance:
            attendance = Attendance(
                id=f"att-{uuid.uuid4().hex[:8]}",
                student_id=matched_student.id,
                session_id=session.id,
                date=date_str,
                present=False,
                notes=f"Absent - parent notified via email"
            )
            db.add(attendance)
            results["actions"].append(f"Marked absent in attendance for {matched_student.name}")

    db.commit()
    return results

@app.post("/api/catering-emails/run-now")
async def run_catering_now(db: Session = Depends(get_db)):
    from datetime import datetime
    from zoneinfo import ZoneInfo
    BRISBANE = ZoneInfo("Australia/Brisbane")
    now = datetime.now(BRISBANE)
    week_start = next_order_week_start(now).strftime("%Y-%m-%d")

    pending = db.query(MealRequest).filter(
        MealRequest.week_start_date == week_start,
        MealRequest.status == "pending"
    ).all()
    for r in pending:
        r.status = "approved"
        r.updated_at = datetime.utcnow()
    db.commit()

    return {"approved": len(pending), "weekStartDate": week_start, "emails": [], "sent": 0, "message": "Delivery emails are disabled"}

email_log: list = []

def log_email(recipient: str, subject: str, body: str, status: str):
    email_log.append({
        "id": f"elog-{len(email_log)+1}",
        "recipient": recipient,
        "subject": subject,
        "body": body[:200],
        "status": status,
        "sentAt": datetime.utcnow().isoformat(),
    })

@app.get("/api/email-log")
async def get_email_log():
    return {"logs": list(reversed(email_log[-50:]))}

@app.get("/api/ai-log")
async def get_ai_log(db: Session = Depends(get_db)):
    rows = db.query(AILog).order_by(AILog.called_at.desc()).limit(100).all()
    return {"logs": [
        {
            "id": r.id,
            "tag": r.tag,
            "model": r.model,
            "promptPreview": r.prompt_preview or "",
            "responsePreview": r.response_preview or "",
            "inputTokens": r.input_tokens,
            "outputTokens": r.output_tokens,
            "status": r.status,
            "error": r.error,
            "calledAt": r.called_at.isoformat() if r.called_at else "",
        }
        for r in rows
    ]}

# ─── Student Selections (Session-Based Meal Picking) ───────────────────────────

@app.get("/api/student-selections")
async def get_student_selections(student_id: Optional[str] = None, session_id: Optional[str] = None, week_start_date: Optional[str] = None, db: Session = Depends(get_db)):
    q = db.query(MealRequest).filter(MealRequest.status.in_(["pending", "approved", "selected"]))
    if student_id:
        q = q.filter(MealRequest.student_id == student_id)
    if session_id:
        q = q.filter(MealRequest.session_id == session_id)
    if week_start_date:
        q = q.filter(MealRequest.week_start_date == week_start_date)
    reqs = q.order_by(MealRequest.created_at.desc()).all()
    return {"selections": [{
        "id": r.id,
        "studentId": r.student_id,
        "studentName": r.student.name if r.student else "",
        "sessionId": r.session_id,
        "sessionDay": r.session.day_of_week if r.session else "",
        "weekStartDate": r.week_start_date,
        "requestedMenuItemId": r.requested_menu_item_id,
        "menuItemName": r.menu_item.name if r.menu_item else "",
        "menuItemImage": "",
        "status": r.status,
        "reason": r.reason or "",
        "selectionType": "manual" if r.reason and "auto" not in r.reason.lower() else "auto",
        "createdAt": r.created_at.isoformat() if r.created_at else "",
    } for r in reqs]}

@app.post("/api/student-selections")
async def add_student_selection(data: dict, db: Session = Depends(get_db)):
    import uuid
    from datetime import datetime
    student_id = data.get("studentId")
    session_id = data.get("sessionId")
    week_start = data.get("weekStartDate")
    menu_item_id = data.get("requestedMenuItemId")

    absence = _student_absent_for_request(db, student_id, session_id, week_start)
    if absence:
        raise HTTPException(status_code=400, detail="You are marked absent for this session, so meal ordering is unavailable")

    existing = db.query(MealRequest).filter(
        MealRequest.student_id == student_id,
        MealRequest.session_id == session_id,
        MealRequest.week_start_date == week_start,
        MealRequest.status.in_(["pending", "approved", "selected"])
    ).first()
    if existing:
        existing.requested_menu_item_id = menu_item_id
        existing.status = "selected"
        existing.reason = "Student selected via portal"
        existing.updated_at = datetime.utcnow()
        db.commit()
        db.refresh(existing)
        r = existing
    else:
        r = MealRequest(
            id=f"mreq-{uuid.uuid4().hex[:8]}",
            student_id=student_id,
            session_id=session_id,
            week_start_date=week_start,
            requested_menu_item_id=menu_item_id,
            status="selected",
            reason="Student selected via portal",
        )
        db.add(r)
        db.commit()
        db.refresh(r)
    return {
        "id": r.id, "studentId": r.student_id, "sessionId": r.session_id,
        "weekStartDate": r.week_start_date, "requestedMenuItemId": r.requested_menu_item_id,
        "menuItemName": r.menu_item.name if r.menu_item else "",
        "status": r.status, "reason": r.reason or "",
    }

@app.delete("/api/student-selections/{selection_id}")
async def delete_student_selection(selection_id: str, db: Session = Depends(get_db)):
    r = db.query(MealRequest).filter(MealRequest.id == selection_id).first()
    if not r:
        raise HTTPException(status_code=404, detail="Selection not found")
    db.delete(r)
    db.commit()
    return {"ok": True}

# ─── Smart Order Generator (Compile Student Selections) ─────────────────────

@app.post("/api/orders/generate-from-selections")
async def generate_order_from_selections(request: dict, db: Session = Depends(get_db)):
    import uuid
    from datetime import datetime
    session_id = request.get("session_id")
    week_start = request.get("week_start_date")

    session = db.query(DBSession).filter(DBSession.id == session_id).first()
    if not session:
        raise HTTPException(status_code=404, detail="Session not found")

    existing = db.query(Order).filter(
        Order.session_id == session_id,
        Order.week_start_date == week_start
    ).first()
    if existing:
        raise HTTPException(status_code=400, detail="Order already exists for this session and week")

    selections = db.query(MealRequest).filter(
        MealRequest.session_id == session_id,
        MealRequest.week_start_date == week_start,
        MealRequest.status.in_(["selected", "approved", "pending"])
    ).all()

    all_students = session.students
    selected_student_ids = {s.student_id for s in selections}
    missing_students = [s for s in all_students if s.id not in selected_student_ids]

    menu_items = db.query(MenuItem).filter(
        MenuItem.caterer_id == session.caterer_id,
        MenuItem.available == True
    ).all()

    auto_selections = []
    for student in missing_students:
        # Find compatible menu items
        compatible = []
        for mi in menu_items:
            mi_dict = {
                "id": mi.id,
                "name": mi.name,
                "description": mi.description or "",
                "contains": mi.contains or [],
                "estimated_cost": mi.estimated_cost
            }
            if menu_item_meets_restrictions(mi_dict, student.dietary_restrictions or []):
                compatible.append(mi)
        if not compatible:
            compatible = menu_items
        # Pick the most popular or first
        best = compatible[0] if compatible else None
        if best:
            auto = MealRequest(
                id=f"mreq-{uuid.uuid4().hex[:8]}",
                student_id=student.id,
                session_id=session_id,
                week_start_date=week_start,
                requested_menu_item_id=best.id,
                status="selected",
                reason="Auto-generated selection",
            )
            db.add(auto)
            auto_selections.append(auto)

    db.commit()
    for a in auto_selections:
        db.refresh(a)

    all_selections = db.query(MealRequest).filter(
        MealRequest.session_id == session_id,
        MealRequest.week_start_date == week_start,
        MealRequest.status.in_(["selected", "approved", "pending"])
    ).all()

    item_counts = {}
    dietary_breakdown = {}
    for s in all_selections:
        mi = s.menu_item
        if mi:
            item_counts[mi.id] = item_counts.get(mi.id, {"name": mi.name, "count": 0, "dietary_tags": mi.dietary_tags or [], "estimated_cost": float(mi.estimated_cost or 10.0)})
            item_counts[mi.id]["count"] += 1
        student = s.student
        if student and student.dietary_restrictions:
            for tag in student.dietary_restrictions:
                dietary_breakdown[tag] = dietary_breakdown.get(tag, 0) + 1

    order = Order(
        id=str(uuid.uuid4()),
        session_id=session_id,
        caterer_id=session.caterer_id,
        week_start_date=week_start,
        status="draft",
        total_meals=len(all_selections),
        total_cost=sum(item_counts[k]["count"] * item_counts[k].get("estimated_cost", 10.0) for k in item_counts),
    )
    db.add(order)
    db.commit()
    db.refresh(order)

    for menu_item_id, info in item_counts.items():
        oi = OrderItem(
            id=str(uuid.uuid4()),
            order_id=order.id,
            menu_item_id=menu_item_id,
            quantity=info["count"],
            unit_price=info.get("estimated_cost", 10.0),
            dietary_tags=info["dietary_tags"],
        )
        db.add(oi)

    db.commit()

    return {
        "id": order.id,
        "session_id": order.session_id,
        "session_name": session.school.name if session.school else "",
        "caterer_id": order.caterer_id,
        "caterer_name": session.caterer.name if session.caterer else "",
        "week_start_date": order.week_start_date,
        "status": order.status,
        "total_meals": order.total_meals,
        "total_cost": order.total_cost,
        "manual_count": len(selections),
        "auto_count": len(auto_selections),
        "items": [{"menuItemId": k, "name": v["name"], "quantity": v["count"], "dietaryTags": v["dietary_tags"]} for k, v in item_counts.items()],
        "dietary_breakdown": dietary_breakdown,
    }

# ─── Email Preview ───────────────────────────────────────────────────────────

@app.get("/api/orders/{order_id}/email-preview")
async def preview_order_email(order_id: str, db: Session = Depends(get_db)):
    order = db.query(Order).filter(Order.id == order_id).first()
    if not order:
        raise HTTPException(status_code=404, detail="Order not found")
    sess = db.query(DBSession).filter(DBSession.id == order.session_id).first() if order.session_id else None
    cat = db.query(Caterer).filter(Caterer.id == order.caterer_id).first() if order.caterer_id else None
    school = db.query(School).filter(School.id == sess.school_id).first() if sess else None
    mgr = db.query(OnsiteManager).filter(OnsiteManager.school_id == sess.school_id, OnsiteManager.is_active == True).first() if sess else None
    item_counts: dict = {}
    dietary_counts: dict = {}
    for oi in order.items:
        mn = (oi.menu_item.name if oi.menu_item else None) or "Unknown"
        item_counts[mn] = item_counts.get(mn, 0) + oi.quantity
        for tag in (oi.dietary_tags or []):
            dietary_counts[str(tag)] = dietary_counts.get(str(tag), 0) + 1
    body = format_meal_order_email(
        caterer_name=cat.name if cat else "Team",
        school_name=school.name if school else "School",
        session_day=sess.day_of_week if sess else "",
        session_time=f"{sess.start_time} – {sess.end_time}" if sess and sess.start_time else "",
        student_count=order.total_meals or 0,
        items=item_counts,
        delivery_time=session_delivery_time(sess),
        manager_name=mgr.name if mgr else "On-site Manager",
        manager_phone=mgr.phone if mgr else "",
        dietary_notes=dietary_counts,
        week_label=order.week_start_date or "",
        school_address=(getattr(school, "formatted_address", None) or school.address or "") if school else "",
        entry_point=session_delivery_instructions(sess) if sess else "",
        vegetarian_counts=collect_vegetarian_counts(order.items),
    )
    caterer_email = (cat.email or "").strip() if cat else ""
    subject = f"Catering Order – Catering – {school.name if school else 'School'} – Week {order.week_start_date or ''}"
    return {"subject": subject, "catererEmail": caterer_email, "body": body}

# ─── Caterer Request Queue ───────────────────────────────────────────────────

@app.get("/api/caterer-requests")
async def get_caterer_requests(
    status: Optional[str] = None,
    outreach_status: Optional[str] = None,
    source: Optional[str] = None,
    db: Session = Depends(get_db)
):
    q = db.query(CatererRequest)
    if status:
        q = q.filter(CatererRequest.status == status)
    if outreach_status:
        q = q.filter(CatererRequest.outreach_status == outreach_status)
    if source:
        q = q.filter(CatererRequest.source == source)
    reqs = q.order_by(CatererRequest.request_date.desc()).all()
    return {"requests": [{
        "id": r.id,
        "businessName": r.business_name,
        "contactName": r.contact_name or "",
        "email": r.email or "",
        "phone": r.phone or "",
        "address": r.address or "",
        "menuItems": r.menu_items or [],
        "menuCategories": r.menu_categories or [],
        "dietaryOptions": r.dietary_options or [],
        "deliverySuburbs": r.delivery_suburbs or [],
        "deliveryDays": r.delivery_days or [],
        "estimatedPriceRange": r.estimated_price_range or "",
        "aiSummary": r.ai_summary or "",
        "status": r.status,
        "outreachStatus": r.outreach_status or "not_contacted",
        "source": r.source or "manual",
        "emailBody": r.email_body or "",
        "emailSubject": r.email_subject or "",
        "emailFrom": r.email_from or "",
        "emailDate": r.email_date or "",
        "requestDate": r.request_date.isoformat() if r.request_date else "",
        "reviewedAt": r.reviewed_at.isoformat() if r.reviewed_at else None,
        "reviewedBy": r.reviewed_by or "",
        "rejectionReason": r.rejection_reason or "",
        "linkedOutreachId": r.linked_outreach_id or "",
        "outreachSentAt": r.outreach_sent_at.isoformat() if r.outreach_sent_at else None,
    } for r in reqs]}

@app.post("/api/caterer-requests")
async def create_caterer_request(data: dict, db: Session = Depends(get_db)):
    import uuid
    from datetime import datetime
    r = CatererRequest(
        id=f"creq-{uuid.uuid4().hex[:8]}",
        business_name=data.get("businessName", "Unknown"),
        contact_name=data.get("contactName", ""),
        email=data.get("email", ""),
        phone=data.get("phone", ""),
        address=data.get("address", ""),
        menu_items=data.get("menuItems", []),
        dietary_options=data.get("dietaryOptions", []),
        delivery_suburbs=data.get("deliverySuburbs", []),
        estimated_price_range=data.get("estimatedPriceRange", ""),
        ai_summary=data.get("aiSummary", ""),
        status="pending",
        email_body=data.get("emailBody", ""),
        email_subject=data.get("emailSubject", ""),
        email_from=data.get("emailFrom", ""),
        email_date=data.get("emailDate", ""),
        request_date=datetime.utcnow(),
    )
    db.add(r)
    db.commit()
    db.refresh(r)
    return {"id": r.id, "businessName": r.business_name, "status": r.status}

@app.post("/api/caterer-requests/check-inbox")
async def check_caterer_inbox(db: Session = Depends(get_db)):
    """Fetch caterer reply emails via IMAP and create CatererRequest records."""
    import imaplib, email as emaillib
    imap_user = os.environ.get("IMAP_USER", "")
    imap_pass = os.environ.get("IMAP_PASS", "")
    if not imap_user or not imap_pass:
        raise HTTPException(status_code=400, detail="IMAP credentials not configured. Add IMAP_USER and IMAP_PASS to .env")
    try:
        mail = imaplib.IMAP4_SSL("imap.gmail.com")
        mail.login(imap_user, imap_pass)
        mail.select("inbox")
        status, messages = mail.search(None, 'OR (SUBJECT "catering") OR (SUBJECT "catering") OR (BODY "catering") (BODY "catering")')
        new_count = 0
        if status == "OK":
            for num in messages[0].split()[-20:]:
                s2, msg_data = mail.fetch(num, "(RFC822)")
                if s2 != "OK":
                    continue
                msg = emaillib.message_from_bytes(msg_data[0][1])
                subject = str(msg["subject"] or "")
                from_addr = str(msg["from"] or "")
                date_str = str(msg["date"] or "")
                body = ""
                for part in msg.walk():
                    if part.get_content_type() == "text/plain":
                        body = part.get_payload(decode=True).decode("utf-8", errors="replace")
                        break
                if not body:
                    continue
                # Deduplicate
                existing = db.query(CatererRequest).filter(
                    CatererRequest.email_subject == subject,
                    CatererRequest.email_from == from_addr
                ).first()
                if existing:
                    continue
                parsed = _parse_email_to_request({"subject": subject, "from": from_addr, "date": date_str, "body": body})
                # Extract prices from body lines like "Item Name — $11.50"
                import re as _re
                price_lines = _re.findall(r"[-•*]?\s*(.+?)\s*[—–-]\s*\$?([\d.]+)\s*each", body)
                price_map = {name.strip().lower(): float(price) for name, price in price_lines}
                menu_items = []
                for m in parsed.get("meals", []):
                    name = m.get("itemName", "")
                    price = price_map.get(name.lower())
                    menu_items.append({"name": name, "price": price, "dietaryTags": m.get("dietaryTags", [])})
                from_email = from_addr.split("<")[-1].rstrip(">").strip() if "<" in from_addr else from_addr
                import uuid as _uuid
                # Check if this is a reply to a Catering outreach email
                linked_outreach = db.query(CatererOutreach).filter(
                    CatererOutreach.recipient_email.ilike(from_email)
                ).order_by(CatererOutreach.sent_at.desc()).first()
                is_outreach_reply = linked_outreach is not None
                r = CatererRequest(
                    id=f"creq-{_uuid.uuid4().hex[:8]}",
                    business_name=parsed.get("caterer", "Unknown Caterer"),
                    contact_name="",
                    email=from_email,
                    phone=parsed.get("onsiteManagerPhone", ""),
                    address="",
                    menu_items=menu_items,
                    dietary_options=[d["type"] for d in parsed.get("dietaryRequirements", [])],
                    delivery_suburbs=[],
                    estimated_price_range="",
                    ai_summary="",
                    status="pending",
                    outreach_status="responded" if is_outreach_reply else "not_contacted",
                    source="outreach_reply" if is_outreach_reply else "email",
                    linked_outreach_id=linked_outreach.id if linked_outreach else None,
                    outreach_sent_at=linked_outreach.sent_at if linked_outreach else None,
                    email_body=body[:3000],
                    email_subject=subject,
                    email_from=from_addr,
                    email_date=date_str,
                    request_date=datetime.utcnow(),
                )
                db.add(r)
                if linked_outreach:
                    linked_outreach.response_detected = True
                    linked_outreach.responded_at = datetime.utcnow()
                new_count += 1
        mail.logout()
        db.commit()
        return {"newRequests": new_count, "message": f"Found {new_count} new caterer email{'s' if new_count != 1 else ''}"}
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"IMAP error: {str(e)}")

@app.patch("/api/caterer-requests/{request_id}")
async def update_caterer_request(request_id: str, data: dict, db: Session = Depends(get_db)):
    from datetime import datetime
    r = db.query(CatererRequest).filter(CatererRequest.id == request_id).first()
    if not r:
        raise HTTPException(status_code=404, detail="Caterer request not found")
    if "status" in data:
        r.status = data["status"]
    if "reviewedBy" in data:
        r.reviewed_by = data["reviewedBy"]
    if "rejectionReason" in data:
        r.rejection_reason = data["rejectionReason"]
    r.reviewed_at = datetime.utcnow()
    db.commit()
    db.refresh(r)
    return {"id": r.id, "status": r.status, "reviewedAt": r.reviewed_at.isoformat() if r.reviewed_at else None}

# ─── Email Templates ─────────────────────────────────────────────────────────

@app.get("/api/email-templates")
async def get_email_templates(db: Session = Depends(get_db)):
    templates = db.query(EmailTemplate).filter(EmailTemplate.is_active == True).all()
    return {"templates": [{
        "id": t.id,
        "name": t.name,
        "subject": t.subject,
        "body": t.body,
        "variables": t.variables or [],
        "isActive": t.is_active,
        "createdAt": t.created_at.isoformat() if t.created_at else None,
        "updatedAt": t.updated_at.isoformat() if t.updated_at else None,
    } for t in templates]}

@app.post("/api/email-templates")
async def create_email_template(data: dict, db: Session = Depends(get_db)):
    import uuid
    t = EmailTemplate(
        id=str(uuid.uuid4()),
        name=data.get("name", ""),
        subject=data.get("subject", ""),
        body=data.get("body", ""),
        variables=data.get("variables", []),
        is_active=True,
    )
    db.add(t)
    db.commit()
    db.refresh(t)
    return {"id": t.id, "name": t.name}

@app.patch("/api/email-templates/{template_id}")
async def update_email_template(template_id: str, data: dict, db: Session = Depends(get_db)):
    t = db.query(EmailTemplate).filter(EmailTemplate.id == template_id).first()
    if not t:
        raise HTTPException(status_code=404, detail="Template not found")
    if "name" in data:
        t.name = data["name"]
    if "subject" in data:
        t.subject = data["subject"]
    if "body" in data:
        t.body = data["body"]
    if "variables" in data:
        t.variables = data["variables"]
    if "isActive" in data:
        t.is_active = data["isActive"]
    db.commit()
    db.refresh(t)
    return {"id": t.id, "name": t.name}

# ─── Caterer Quality Monitoring ──────────────────────────────────────────────

@app.get("/api/caterer-quality")
async def get_caterer_quality(db: Session = Depends(get_db)):
    def _order_has_issue(o) -> bool:
        issues = o.delivery_issues
        if not isinstance(issues, dict):
            return False
        return (
            issues.get("arrivedOnTime") == False
            or issues.get("itemsCorrect") == False
            or issues.get("qualityIssue") == True
        )

    caterers = db.query(Caterer).filter(Caterer.is_active == True).all()
    delivered_statuses = ["arrived", "delivered", "completed"]
    result = []
    for c in caterers:
        # Delivered orders with delivery_issues recorded
        orders = (
            db.query(Order)
            .filter(
                Order.caterer_id == c.id,
                Order.status.in_(delivered_statuses),
                Order.delivery_issues != None,
            )
            .order_by(Order.arrived_at.asc())
            .all()
        )
        # Only keep orders where delivery_issues is a non-empty dict
        orders = [o for o in orders if isinstance(o.delivery_issues, dict) and o.delivery_issues]

        delivery_count = len(orders)
        issue_count = sum(1 for o in orders if _order_has_issue(o))
        issue_rate = round(issue_count / delivery_count, 4) if delivery_count else 0.0

        recent_orders = orders[-4:]
        older_orders = orders[:-4] if len(orders) > 4 else []
        recent_issue_rate = (
            round(sum(1 for o in recent_orders if _order_has_issue(o)) / len(recent_orders), 4)
            if recent_orders else 0.0
        )
        older_issue_rate = (
            round(sum(1 for o in older_orders if _order_has_issue(o)) / len(older_orders), 4)
            if older_orders else 0.0
        )

        if recent_issue_rate >= 0.25 and recent_issue_rate > older_issue_rate * 1.4:
            trend = "declining"
        elif older_issue_rate > 0 and recent_issue_rate < older_issue_rate * 0.6:
            trend = "improving"
        else:
            trend = "stable"

        # Meal ratings via MenuItem FK
        ratings = (
            db.query(MealRating)
            .join(MenuItem, MealRating.menu_item_id == MenuItem.id)
            .filter(MenuItem.caterer_id == c.id)
            .all()
        )
        avg_meal_rating = round(sum(r.rating for r in ratings) / len(ratings), 2) if ratings else None
        rating_count = len(ratings)

        # Last 5 orders that have an issue — newest first
        issue_orders = [o for o in reversed(orders) if _order_has_issue(o)][:5]
        recent_issues = []
        for o in issue_orders:
            issues = o.delivery_issues or {}
            school_name = ""
            try:
                school_name = o.session.school.name
            except Exception:
                pass
            recent_issues.append({
                "orderId": o.id,
                "weekStartDate": o.week_start_date,
                "school": school_name,
                "arrivedOnTime": issues.get("arrivedOnTime"),
                "itemsCorrect": issues.get("itemsCorrect"),
                "missingCount": issues.get("missingCount"),
                "qualityIssue": issues.get("qualityIssue"),
                "qualityDescription": issues.get("qualityDescription"),
                "managerNotes": o.manager_notes,
            })

        result.append({
            "id": c.id,
            "name": c.name,
            "qualityRating": c.quality_rating,
            "avgMealRating": avg_meal_rating,
            "ratingCount": rating_count,
            "deliveryCount": delivery_count,
            "issueCount": issue_count,
            "issueRate": issue_rate,
            "recentIssueRate": recent_issue_rate,
            "trend": trend,
            "alert": trend == "declining",
            "recentIssues": recent_issues,
        })

    return {"caterers": result}


@app.get("/api/delivery-reports")
async def get_delivery_reports(limit: int = 20, db: Session = Depends(get_db)):
    orders = (
        db.query(Order)
        .filter(
            Order.status.in_(["arrived", "delivered", "completed"]),
            Order.delivery_issues != None,
        )
        .order_by(Order.arrived_at.desc())
        .limit(limit * 5)  # over-fetch to allow filtering
        .all()
    )

    result = []
    for o in orders:
        issues = o.delivery_issues
        if not isinstance(issues, dict) or not issues:
            continue

        caterer_name = ""
        school_name = ""
        try:
            caterer_name = o.session.caterer.name if hasattr(o.session, "caterer") else ""
        except Exception:
            pass
        if not caterer_name:
            try:
                caterer = db.query(Caterer).filter(Caterer.id == o.caterer_id).first()
                caterer_name = caterer.name if caterer else ""
            except Exception:
                pass
        try:
            school_name = o.session.school.name
        except Exception:
            pass

        result.append({
            "id": o.id,
            "catererName": caterer_name,
            "school": school_name,
            "weekStartDate": o.week_start_date,
            "totalMeals": o.total_meals,
            "status": o.status,
            "arrivedAt": o.arrived_at.isoformat() if o.arrived_at else None,
            "arrivedOnTime": issues.get("arrivedOnTime"),
            "itemsCorrect": issues.get("itemsCorrect"),
            "missingCount": issues.get("missingCount"),
            "qualityIssue": issues.get("qualityIssue"),
            "qualityDescription": issues.get("qualityDescription"),
            "managerNotes": o.manager_notes,
        })

        if len(result) >= limit:
            break

    return {"reports": result}


class QualityAnalysisRequest(BaseModel):
    caterer_id: Optional[str] = None


@app.post("/api/quality/ai-analysis")
async def quality_ai_analysis(body: QualityAnalysisRequest = QualityAnalysisRequest(), db: Session = Depends(get_db)):
    if not _get_ai_key():
        return {
            "flags": [],
            "summary": "No AI key configured",
            "overallHealth": "unknown",
            "analysedCount": 0,
        }

    eight_weeks_ago = datetime.utcnow() - timedelta(weeks=8)
    query = db.query(Order).filter(
        Order.status.in_(["arrived", "delivered", "completed"]),
        Order.delivery_issues != None,
        Order.arrived_at >= eight_weeks_ago,
    )
    if body.caterer_id:
        query = query.filter(Order.caterer_id == body.caterer_id)

    orders = query.order_by(Order.arrived_at.desc()).all()

    # Filter to orders with real dict issues
    orders = [o for o in orders if isinstance(o.delivery_issues, dict) and o.delivery_issues]

    if not orders:
        return {
            "flags": [],
            "summary": "No delivery issue records found for the requested period.",
            "overallHealth": "good",
            "analysedCount": 0,
        }

    lines = []
    for o in orders:
        issues = o.delivery_issues
        caterer_name = ""
        try:
            caterer = db.query(Caterer).filter(Caterer.id == o.caterer_id).first()
            caterer_name = caterer.name if caterer else o.caterer_id
        except Exception:
            caterer_name = o.caterer_id or "Unknown"

        issue_parts = []
        if issues.get("arrivedOnTime") == False:
            issue_parts.append("late arrival")
        if issues.get("itemsCorrect") == False:
            missing = issues.get("missingCount", 0)
            issue_parts.append(f"incorrect items (missing: {missing})")
        if issues.get("qualityIssue") == True:
            desc = issues.get("qualityDescription", "")
            issue_parts.append(f"quality issue: {desc}" if desc else "quality issue")

        if issue_parts:
            date_str = o.week_start_date or (o.arrived_at.strftime("%Y-%m-%d") if o.arrived_at else "unknown date")
            lines.append(f"- {caterer_name} | {date_str} | {', '.join(issue_parts)}")

    if not lines:
        return {
            "flags": [],
            "summary": "No actionable delivery issues found in the last 8 weeks.",
            "overallHealth": "good",
            "analysedCount": len(orders),
        }

    delivery_summary = "\n".join(lines)
    prompt = (
        f"Delivery issue records (last 8 weeks):\n{delivery_summary}\n\n"
        "Analyse these delivery records. Return JSON: "
        '{\"flags\": [{\"caterer\": \"...\", \"severity\": \"critical\"|\"warning\"|\"info\", '
        '\"issue\": \"...\", \"recommendation\": \"...\"}], '
        '\"summary\": \"...\", \"overallHealth\": \"good\"|\"fair\"|\"poor\"}'
    )
    system_prompt = (
        "You are a catering quality analyst. Analyse delivery records and identify patterns, "
        "flag serious issues, and give actionable recommendations. Be concise and direct. Respond in JSON."
    )

    raw = call_ai(prompt, system_prompt=system_prompt, max_tokens=1024, tag="quality-analysis")

    try:
        # Extract JSON even if surrounded by markdown fences
        import re as _re
        json_match = _re.search(r'\{.*\}', raw, _re.DOTALL)
        parsed = json.loads(json_match.group(0)) if json_match else json.loads(raw)
    except Exception:
        parsed = {"flags": [], "summary": raw[:500], "overallHealth": "unknown"}

    return {
        "flags": parsed.get("flags", []),
        "summary": parsed.get("summary", ""),
        "overallHealth": parsed.get("overallHealth", "unknown"),
        "analysedCount": len(orders),
    }


# ─── Order Approval Flow ─────────────────────────────────────────────────────

@app.post("/api/orders/{order_id}/approve")
async def approve_order(order_id: str, db: Session = Depends(get_db)):
    from datetime import datetime
    order = db.query(Order).filter(Order.id == order_id).first()
    if not order:
        raise HTTPException(status_code=404, detail="Order not found")
    if order.status not in ["draft", "confirmed"]:
        raise HTTPException(status_code=400, detail="Order must be in draft or confirmed status")
    order.status = "approved"
    db.commit()
    db.refresh(order)
    return {"id": order.id, "status": order.status}

@app.post("/api/orders/{order_id}/send")
async def send_order_email(order_id: str, db: Session = Depends(get_db)):
    order = db.query(Order).filter(Order.id == order_id).first()
    if not order:
        raise HTTPException(status_code=404, detail="Order not found")
    if order.status == "sent":
        raise HTTPException(
            status_code=409,
            detail=f"Order has already been sent (at {order.sent_at.strftime('%Y-%m-%d %H:%M UTC') if order.sent_at else 'unknown time'}). Reset status to draft to resend."
        )
    sess = db.query(DBSession).filter(DBSession.id == order.session_id).first() if order.session_id else None
    cat = db.query(Caterer).filter(Caterer.id == order.caterer_id).first() if order.caterer_id else None
    school = db.query(School).filter(School.id == sess.school_id).first() if sess else None
    mgr = db.query(OnsiteManager).filter(OnsiteManager.school_id == sess.school_id, OnsiteManager.is_active == True).first() if sess else None
    item_counts: dict = {}
    dietary_counts: dict = {}
    for oi in order.items:
        mn = (oi.menu_item.name if oi.menu_item else None) or "Unknown"
        item_counts[mn] = item_counts.get(mn, 0) + oi.quantity
        for tag in (oi.dietary_tags or []):
            dietary_counts[str(tag)] = dietary_counts.get(str(tag), 0) + 1
    body = format_meal_order_email(
        caterer_name=cat.name if cat else "Team",
        school_name=school.name if school else "School",
        session_day=sess.day_of_week if sess else "",
        session_time=f"{sess.start_time} – {sess.end_time}" if sess and sess.start_time else "",
        student_count=order.total_meals or 0,
        items=item_counts,
        delivery_time=session_delivery_time(sess),
        manager_name=mgr.name if mgr else "On-site Manager",
        manager_phone=mgr.phone if mgr else "",
        dietary_notes=dietary_counts,
        week_label=order.week_start_date or "",
        school_address=(getattr(school, "formatted_address", None) or school.address or "") if school else "",
        entry_point=session_delivery_instructions(sess) if sess else "",
        vegetarian_counts=collect_vegetarian_counts(order.items),
    )
    caterer_email = (cat.email or "").strip() if cat else ""
    if not caterer_email:
        raise HTTPException(
            status_code=422,
            detail=f"Caterer '{cat.name if cat else 'unknown'}' has no email address on file. Add an email in caterer settings before sending."
        )
    subject = f"Catering Order – Catering – {school.name if school else 'School'} – Week {order.week_start_date or ''}"
    sent = send_email(caterer_email, subject, body)
    if sent:
        log_email(caterer_email, subject, body, "sent")
        order.status = "sent"
        order.sent_at = datetime.utcnow()
        db.commit()
        log_operation(
            "send-email",
            f"Order email sent → {caterer_email}",
            f"{subject} · {order.total_meals or 0} meals · week {order.week_start_date or ''}",
        )
    else:
        log_operation(
            "send-email",
            f"Order email FAILED → {caterer_email}",
            subject,
            status="error",
            error="SMTP send failed after 3 retries",
        )
        raise HTTPException(
            status_code=502,
            detail=f"Failed to send email to {caterer_email} after 3 attempts. Check SMTP configuration. Order ID: {order_id}"
        )
    return {"sent": True, "catererEmail": caterer_email, "subject": subject, "preview": body[:500]}

@app.post("/api/orders/{order_id}/manager-action")
async def manager_order_action(order_id: str, data: dict, db: Session = Depends(get_db)):
    from datetime import datetime
    order = db.query(Order).filter(Order.id == order_id).first()
    if not order:
        raise HTTPException(status_code=404, detail="Order not found")
    action = data.get("action")
    notes = data.get("notes", "")
    manager_id = data.get("managerId")
    valid_actions = ["arrived", "late", "delivered", "missing", "incorrect", "preparing", "out_for_delivery", "confirmed"]
    if action not in valid_actions:
        raise HTTPException(status_code=400, detail=f"Invalid action. Must be one of: {valid_actions}")

    # Validate the status transition before applying the action.
    required = MANAGER_ACTION_REQUIRES.get(action)
    if required is not None and order.status not in required:
        raise HTTPException(
            status_code=409,
            detail=f"Cannot perform '{action}' when order is '{order.status}'. "
                   f"Order must be in one of: {sorted(required)}."
        )

    now = datetime.utcnow()
    if action == "arrived":
        order.status = "arrived"
        order.arrived_at = now
    elif action == "late":
        order.status = "arrived"
        order.arrived_at = now
        if not order.delivery_issues:
            order.delivery_issues = []
        order.delivery_issues.append({"type": "late", "notes": notes, "time": now.isoformat()})
    elif action == "delivered":
        order.status = "delivered"
        order.delivered_at = now
    elif action == "missing":
        if not order.delivery_issues:
            order.delivery_issues = []
        order.delivery_issues.append({"type": "missing_items", "notes": notes, "time": now.isoformat()})
    elif action == "incorrect":
        if not order.delivery_issues:
            order.delivery_issues = []
        order.delivery_issues.append({"type": "incorrect_items", "notes": notes, "time": now.isoformat()})
    elif action == "preparing":
        order.status = "preparing"
        order.preparing_at = now
    elif action == "out_for_delivery":
        order.status = "out_for_delivery"
        order.out_for_delivery_at = now
    elif action == "confirmed":
        order.status = "confirmed"
        order.confirmed_at = now
    if manager_id:
        order.manager_id = manager_id
    if notes:
        order.manager_notes = (order.manager_notes or "") + f"\n[{action}] {notes}"
    order.updated_at = now
    db.commit()
    db.refresh(order)
    return {"id": order.id, "status": order.status, "action": action, "issues": order.delivery_issues or []}

@app.post("/api/orders/trigger-weekly-send")
async def trigger_weekly_send(request: dict, db: Session = Depends(get_db)):
    """
    Manually trigger the Thursday 9 PM weekly send job.
    Accepts optional week_start_date (YYYY-MM-DD); defaults to the current week's Monday.
    """
    week_start = request.get("week_start_date")
    if not week_start:
        now = datetime.now(ZoneInfo("Australia/Brisbane"))
        days_since_monday = now.weekday()
        week_start = (now - timedelta(days=days_since_monday)).strftime("%Y-%m-%d")

    def run():
        db2 = SessionLocal()
        try:
            send_weekly_orders_job(week_start, db2)
        finally:
            db2.close()

    threading.Thread(target=run, daemon=True).start()
    return {"status": "started", "week_start_date": week_start}


@app.post("/api/orders/auto-generate-and-send")
async def auto_generate_and_send_order(request: dict, db: Session = Depends(get_db)):
    from datetime import datetime
    import uuid
    session_id = request.get("session_id")
    week_start = request.get("week_start_date")
    auto_send = request.get("auto_send", False)
    session = db.query(DBSession).filter(DBSession.id == session_id).first()
    if not session:
        raise HTTPException(status_code=404, detail="Session not found")
    existing = db.query(Order).filter(
        Order.session_id == session_id,
        Order.week_start_date == week_start
    ).first()
    if existing:
        # Update existing order: add items for students with requests not yet in order
        existing_student_ids = {oi.student_id for oi in existing.items if oi.student_id}
        new_sels = db.query(MealRequest).filter(
            MealRequest.session_id == session_id,
            MealRequest.week_start_date == week_start,
            MealRequest.status.in_(["selected", "approved", "pending"])
        ).all()
        added = 0
        for sel in new_sels:
            if sel.student_id in existing_student_ids or not sel.requested_menu_item_id or not sel.menu_item:
                continue
            mi = sel.menu_item
            db.add(OrderItem(
                id=str(uuid.uuid4()),
                order_id=existing.id,
                menu_item_id=mi.id,
                student_id=sel.student_id,
                quantity=1,
                unit_price=float(mi.estimated_cost or 10.0),
                dietary_tags=sel.student.dietary_restrictions if sel.student else [],
                notes="Meal request",
            ))
            added += 1
        if added:
            db.flush()
            db.refresh(existing)
            existing.total_meals = sum(oi.quantity for oi in existing.items)
            existing.total_cost = sum(oi.quantity * (oi.unit_price or 10.0) for oi in existing.items)
            db.commit()
            db.refresh(existing)
        return {
            "id": existing.id,
            "session_id": existing.session_id,
            "week_start_date": existing.week_start_date,
            "status": existing.status,
            "total_meals": existing.total_meals,
            "total_cost": existing.total_cost,
            "added": added,
        }
    selections = db.query(MealRequest).filter(
        MealRequest.session_id == session_id,
        MealRequest.week_start_date == week_start,
        MealRequest.status.in_(["selected", "approved", "pending"])
    ).all()

    # Exclude absent students from auto-generation
    session_date_auto = None
    if week_start and session.day_of_week:
        _day_off = {"Monday": 0, "Tuesday": 1, "Wednesday": 2, "Thursday": 3, "Friday": 4}
        try:
            session_date_auto = (datetime.strptime(week_start, "%Y-%m-%d") + timedelta(days=_day_off.get(session.day_of_week, 0))).strftime("%Y-%m-%d")
        except Exception:
            pass
    absent_ids_auto: set = set()
    if session_date_auto:
        absent_ids_auto = {a.student_id for a in db.query(Absence).filter(
            Absence.session_id == session_id, Absence.date == session_date_auto
        ).all()}

    all_students = [s for s in session.students if s.id not in absent_ids_auto]
    if not all_students:
        raise HTTPException(status_code=400, detail="No attending students for this session and week (all enrolled students are absent)")

    selected_student_ids = {s.student_id for s in selections}
    missing_students = [s for s in all_students if s.id not in selected_student_ids]
    menu_items = db.query(MenuItem).filter(
        MenuItem.caterer_id == session.caterer_id,
        MenuItem.available == True
    ).all()
    if not menu_items:
        raise HTTPException(status_code=400, detail="Caterer has no available menu items")
    available_item_ids = {mi.id for mi in menu_items}
    prev_week = (datetime.strptime(week_start, "%Y-%m-%d") - timedelta(days=7)).strftime("%Y-%m-%d")
    _auto_unassigned: list = []
    for student in missing_students:
        best = None
        prev_req = db.query(MealRequest).filter(
            MealRequest.student_id == student.id,
            MealRequest.session_id == session_id,
            MealRequest.week_start_date == prev_week,
            MealRequest.status.in_(["pending", "approved", "selected"])
        ).first()
        # Validate previous week's item against current restrictions before reusing
        if prev_req and prev_req.requested_menu_item_id in available_item_ids:
            candidate = next((mi for mi in menu_items if mi.id == prev_req.requested_menu_item_id), None)
            if candidate:
                mi_dict = {"id": candidate.id, "name": candidate.name, "description": candidate.description or "", "contains": candidate.contains or [], "estimated_cost": candidate.estimated_cost}
                if menu_item_meets_restrictions(mi_dict, student.dietary_restrictions or []):
                    best = candidate  # only reuse if still safe under current restrictions
        if not best:
            compatible = []
            for mi in menu_items:
                mi_dict = {
                    "id": mi.id,
                    "name": mi.name,
                    "description": mi.description or "",
                    "contains": mi.contains or [],
                    "estimated_cost": mi.estimated_cost
                }
                if menu_item_meets_restrictions(mi_dict, student.dietary_restrictions or []):
                    compatible.append(mi)
            best = compatible[0] if compatible else None
        if not best:
            # No safe meal — skip student and surface as a warning rather than assigning incompatible food
            _auto_unassigned.append({
                "studentId": student.id,
                "studentName": student.name,
                "dietaryRestrictions": student.dietary_restrictions or [],
                "reason": f"No menu item is compatible with their restrictions: {', '.join(student.dietary_restrictions or [])}",
            })
            continue
        if best:
            auto = MealRequest(
                id=f"mreq-{uuid.uuid4().hex[:8]}",
                student_id=student.id,
                session_id=session_id,
                week_start_date=week_start,
                requested_menu_item_id=best.id,
                status="selected",
                reason="Auto-generated selection",
            )
            db.add(auto)
    db.commit()
    all_selections = db.query(MealRequest).filter(
        MealRequest.session_id == session_id,
        MealRequest.week_start_date == week_start,
        MealRequest.status.in_(["selected", "approved", "pending"])
    ).all()
    item_counts = {}
    dietary_breakdown = {}
    for s in all_selections:
        mi = s.menu_item
        if mi:
            item_counts[mi.id] = item_counts.get(mi.id, {"name": mi.name, "count": 0, "dietary_tags": mi.dietary_tags or [], "estimated_cost": float(mi.estimated_cost or 10.0)})
            item_counts[mi.id]["count"] += 1
        student = s.student
        if student and student.dietary_restrictions:
            for tag in student.dietary_restrictions:
                dietary_breakdown[tag] = dietary_breakdown.get(tag, 0) + 1
    order = Order(
        id=str(uuid.uuid4()),
        session_id=session_id,
        caterer_id=session.caterer_id,
        manager_id=session.manager_id,
        week_start_date=week_start,
        status="generated" if auto_send else "draft",
        delivery_notes=session_delivery_instructions(session),
        total_meals=len(all_selections),
        total_cost=sum(item_counts[k]["count"] * item_counts[k].get("estimated_cost", 10.0) for k in item_counts),
    )
    db.add(order)
    db.commit()
    db.refresh(order)
    for menu_item_id, info in item_counts.items():
        oi = OrderItem(
            id=str(uuid.uuid4()),
            order_id=order.id,
            menu_item_id=menu_item_id,
            quantity=info["count"],
            unit_price=info.get("estimated_cost", 10.0),
            dietary_tags=info["dietary_tags"],
        )
        db.add(oi)
    db.commit()
    result = {
        "id": order.id,
        "session_id": order.session_id,
        "session_name": session.school.name if session.school else "",
        "caterer_id": order.caterer_id,
        "caterer_name": session.caterer.name if session.caterer else "",
        "week_start_date": order.week_start_date,
        "status": order.status,
        "total_meals": order.total_meals,
        "total_cost": order.total_cost,
        "manual_count": len(selections),
        "auto_count": len(missing_students),
        "items": [{"menuItemId": k, "name": v["name"], "quantity": v["count"], "dietaryTags": v["dietary_tags"]} for k, v in item_counts.items()],
        "dietary_breakdown": dietary_breakdown,
        "unassigned": _auto_unassigned,
        "warnings": [
            f"No safe meal for {u['studentName']} ({', '.join(u['dietaryRestrictions'])}) — excluded from order"
            for u in _auto_unassigned
        ],
    }
    if not (session.caterer.email if session.caterer else "").strip():
        result["warnings"].append(f"Caterer '{session.caterer.name if session.caterer else 'unknown'}' has no email address on file — this order cannot be sent until one is added")
    if auto_send:
        result["emailSent"] = False
        result["emailError"] = "Use the Send button to email the caterer"
    return result

@app.post("/api/sessions/{session_id}/request-caterer")
async def request_caterer(session_id: str, data: dict, db: Session = Depends(get_db)):
    caterer_email = data.get("catererEmail", "")
    caterer_name = data.get("catererName", "")

    if not caterer_email:
        raise HTTPException(status_code=400, detail="Caterer email is required")

    email_body = f"""Hi {caterer_name or "Team"},

Catering Education is seeking catering partners for our tutoring programs.

Please reply with the following details so we can load your profile and menu without manual re-entry:
- Company name, ABN, primary contact, phone, email, and kitchen address
- Available menu items with descriptions, unit pricing, serving notes, and minimum order quantities
- Dietary tags for each item, including vegetarian, vegan, halal, gluten-free, dairy-free, nut-free, and any known allergens
- Delivery days, delivery windows, cutoff times, fees, and any school access requirements
- Any substitutions, unavailable dates, or operational constraints

Catering reviews all new caterers and menu items before they appear in the platform. Once approved, weekly orders are sent automatically for the following week.

We look forward to hearing from you.

Best regards,
Catering Operations Team
"""

    subject = "Catering Partnership Request - Catering Education"
    
    success = send_email(caterer_email, subject, email_body)
    if success:
        log_email(caterer_email, subject, email_body, "sent")
        return {
            "success": True,
            "message": f"Caterer request sent to {caterer_email}",
            "catererEmail": caterer_email,
        }
    else:
        log_email(caterer_email, subject, email_body, "failed")
        raise HTTPException(status_code=500, detail="Failed to send email")

import csv
import re



@app.get("/api/email-templates")
async def get_email_templates(db: Session = Depends(get_db)):
    templates = db.query(EmailTemplate).filter(EmailTemplate.is_active == True).order_by(EmailTemplate.created_at.desc()).all()
    return {"templates": [{
        "id": t.id,
        "name": t.name,
        "type": t.type,
        "category": t.category,
        "description": t.description,
        "subject": t.subject,
        "body": t.body,
        "variables": t.variables or [],
        "is_active": t.is_active,
        "is_default": t.is_default,
        "created_at": t.created_at.isoformat() if t.created_at else None,
    } for t in templates]}

@app.get("/api/email-templates/{template_id}")
async def get_email_template(template_id: str, db: Session = Depends(get_db)):
    t = db.query(EmailTemplate).filter(EmailTemplate.id == template_id).first()
    if not t:
        raise HTTPException(status_code=404, detail="Template not found")
    return {
        "id": t.id,
        "name": t.name,
        "type": t.type,
        "category": t.category,
        "description": t.description,
        "subject": t.subject,
        "body": t.body,
        "variables": t.variables or [],
        "is_active": t.is_active,
        "is_default": t.is_default,
    }

class EmailTemplateCreate(BaseModel):
    name: str
    type: str = "custom"
    category: str = "catering"
    description: Optional[str] = None
    subject: str
    body: str
    variables: Optional[List[str]] = None
    is_default: Optional[bool] = False

@app.post("/api/email-templates")
async def create_email_template(data: EmailTemplateCreate, db: Session = Depends(get_db)):
    import uuid
    t = EmailTemplate(
        id=str(uuid.uuid4()),
        name=data.name,
        type=data.type,
        category=data.category,
        description=data.description,
        subject=data.subject,
        body=data.body,
        variables=data.variables or [],
        is_default=data.is_default or False,
    )
    db.add(t)
    db.commit()
    db.refresh(t)
    return {"id": t.id, "success": True}

@app.put("/api/email-templates/{template_id}")
async def update_email_template(template_id: str, data: EmailTemplateCreate, db: Session = Depends(get_db)):
    t = db.query(EmailTemplate).filter(EmailTemplate.id == template_id).first()
    if not t:
        raise HTTPException(status_code=404, detail="Template not found")
    t.name = data.name
    t.type = data.type
    t.category = data.category
    t.description = data.description
    t.subject = data.subject
    t.body = data.body
    t.variables = data.variables or []
    t.is_default = data.is_default or False
    t.updated_at = datetime.utcnow()
    db.commit()
    db.refresh(t)
    return {"id": t.id, "success": True}

@app.delete("/api/email-templates/{template_id}")
async def delete_email_template(template_id: str, db: Session = Depends(get_db)):
    t = db.query(EmailTemplate).filter(EmailTemplate.id == template_id).first()
    if not t:
        raise HTTPException(status_code=404, detail="Template not found")
    t.is_active = False
    t.updated_at = datetime.utcnow()
    db.commit()
    return {"success": True}



@app.post("/api/email-templates/seed-defaults")
async def seed_default_templates(db: Session = Depends(get_db)):
    import uuid
    defaults = [
        {
            "name": "Initial Catering Enquiry",
            "type": "initial_outreach",
            "subject": "Catering Request for {{SchoolName}} - {{DayOfWeek}}s",
            "body": """Hello {{ContactName}},

Catering operates after-school tutoring programs and is looking for a catering partner for the following session:

School: {{SchoolName}}
Day: {{DayOfWeek}}
Delivery Time: {{DeliveryTime}}
Location: {{Location}}
Number of Students: {{StudentCount}}

We need the following information to proceed:

1. Can you cater for this session on {{DayOfWeek}}s, delivered by {{DeliveryTime}}?
2. Please provide your menu items with names, descriptions, and prices
3. What dietary options do you offer? (vegan, vegetarian, gluten-free, etc.)
4. What is your minimum order quantity?
5. Do you have any delivery fees?

Please reply with your menu using this format:

Meals:
- Meal Name | Description | Price | Dietary Tags

For example:
- Chicken Rice Bowl | Grilled chicken with rice and vegetables | $12.00 | dairy-free, nut-free
- Vegetable Curry | Mixed vegetable curry with rice | $11.00 | vegan, gluten-free

Kind Regards,
Catering Operations
""",
            "variables": ["BusinessName", "ContactName", "SchoolName", "DayOfWeek", "DeliveryTime", "Location", "StudentCount"],
        },
        {
            "name": "Catering Follow Up",
            "type": "follow_up",
            "subject": "Following Up: Catering Partnership",
            "body": """Hello {{ContactName}},

We reached out recently regarding a catering partnership opportunity with Catering. We wanted to follow up to see if you had any questions or if you'd be interested in providing your menu and pricing.

Our tutoring programs run across multiple schools in Brisbane, and we're looking for reliable catering partners who can provide healthy meals for students.

Please let us know if you're interested.

Kind Regards,
Catering Operations
""",
            "variables": ["BusinessName", "ContactName"],
        },
        {
            "name": "Catering Approval",
            "type": "approval",
            "subject": "Welcome to Catering Partnership",
            "body": """Hello {{ContactName}},

Congratulations! Your catering business has been approved to partner with Catering.

We have created your profile and imported your menu. You will soon receive weekly orders for the following sessions:

{{SessionDetails}}

Our operations team will be in touch with your first order details.

Welcome aboard!

Kind Regards,
Catering Operations
""",
            "variables": ["BusinessName", "ContactName", "SessionDetails"],
        },
        {
            "name": "Catering Rejection",
            "type": "rejection",
            "subject": "Catering Partnership - Update",
            "body": """Hello {{ContactName}},

Thank you for your interest in partnering with Catering.

After careful consideration, we have decided not to proceed with your catering business at this time.

{{RejectionReason}}

We appreciate your time and wish you all the best.

Kind Regards,
Catering Operations
""",
            "variables": ["BusinessName", "ContactName", "RejectionReason"],
        },
        {
            "name": "Weekly Meal Order",
            "type": "weekly_order",
            "subject": "Weekly Meal Order - {{SchoolName}} - {{DeliveryDate}}",
            "body": """Hello {{ContactName}},

Please find below our weekly meal order for {{SchoolName}}.

Delivery Date: {{DeliveryDate}}
Delivery Time: {{DeliveryTime}}
Delivery Location: {{DeliveryLocation}}

Meal Quantities:
{{MealQuantities}}

Dietary Requirements:
{{DietaryRequirements}}

Special Instructions:
{{SpecialInstructions}}

Please confirm receipt of this order.

Kind Regards,
Catering Operations
""",
            "variables": ["BusinessName", "ContactName", "SchoolName", "DeliveryDate", "DeliveryTime", "DeliveryLocation", "MealQuantities", "DietaryRequirements", "SpecialInstructions"],
        },
        {
            "name": "Missing Information Request",
            "type": "missing_info",
            "subject": "Additional Information Needed - Catering Partnership",
            "body": """Hello {{ContactName}},

Thank you for providing your catering information. Before we can proceed with your application, we need some additional details:

{{MissingFields}}

Please reply with the requested information.

Kind Regards,
Catering Operations
""",
            "variables": ["BusinessName", "ContactName", "MissingFields"],
        },
    ]
    created = 0
    for d in defaults:
        existing = db.query(EmailTemplate).filter(EmailTemplate.name == d["name"], EmailTemplate.is_active == True).first()
        if not existing:
            t = EmailTemplate(
                id=str(uuid.uuid4()),
                name=d["name"],
                type=d["type"],
                category="catering",
                subject=d["subject"],
                body=d["body"],
                variables=d["variables"],
                is_active=True,
                is_default=True,
            )
            db.add(t)
            created += 1
    db.commit()
    return {"created": created, "message": f"Created {created} default templates"}


@app.post("/api/caterer-outreach/bulk")
async def bulk_caterer_outreach(data: dict, db: Session = Depends(get_db)):
    import uuid
    csv_path = data.get("csvPath", "")
    template_id = data.get("templateId", "")
    auto_send = data.get("autoSend", False)
    
    if not csv_path:
        for path in ["airtable-import-corrected/Caterers.csv", "airtable-import/Caterers.csv"]:
            if os.path.exists(path):
                csv_path = path
                break
    
    if not csv_path or not os.path.exists(csv_path):
        raise HTTPException(status_code=404, detail="Caterers CSV file not found")
    
    template = None
    if template_id:
        template = db.query(EmailTemplate).filter(EmailTemplate.id == template_id).first()
    if not template:
        template = db.query(EmailTemplate).filter(EmailTemplate.type == "initial_outreach", EmailTemplate.is_active == True).first()
    
    caterers = []
    with open(csv_path, "r") as f:
        reader = csv.DictReader(f)
        for row in reader:
            caterers.append(row)
    
    results = []
    for c in caterers:
        email = c.get("email", "")
        if not email:
            results.append({"name": c.get("name", ""), "status": "skipped", "reason": "No email"})
            continue
        
        existing = db.query(CatererRequest).filter(CatererRequest.email == email, CatererRequest.status != "rejected").first()
        if existing:
            results.append({"name": c.get("name", ""), "status": "skipped", "reason": "Already in system"})
            continue
        
        req = CatererRequest(
            id=str(uuid.uuid4()),
            business_name=c.get("name", ""),
            contact_name=c.get("contactPerson", ""),
            email=email,
            phone=c.get("phone", ""),
            address=c.get("address", ""),
            source="csv",
            outreach_status="contacted",
            outreach_attempts=0,
            status="pending",
        )
        db.add(req)
        db.commit()
        db.refresh(req)
        
        if auto_send and template:
            subject = template.subject.replace("{{ContactName}}", c.get("contactPerson", "Team")).replace("{{BusinessName}}", c.get("name", ""))
            body = template.body.replace("{{ContactName}}", c.get("contactPerson", "Team")).replace("{{BusinessName}}", c.get("name", ""))
            
            success = send_email(email, subject, body)
            
            outreach = CatererOutreach(
                id=str(uuid.uuid4()),
                caterer_request_id=req.id,
                email_template_id=template.id,
                recipient_email=email,
                recipient_name=c.get("contactPerson", ""),
                subject=subject,
                body=body,
                status="sent" if success else "failed",
            )
            db.add(outreach)
            
            req.outreach_attempts = 1
            req.last_outreach_date = datetime.utcnow()
            req.outreach_status = "contacted"
            db.commit()
            
            results.append({"name": c.get("name", ""), "status": "sent" if success else "failed", "email": email})
        else:
            results.append({"name": c.get("name", ""), "status": "created", "email": email})
    
    return {"results": results, "total": len(caterers), "csvPath": csv_path}

@app.post("/api/caterer-requests/{request_id}/send-outreach")
async def send_outreach_to_caterer(request_id: str, data: dict, db: Session = Depends(get_db)):
    import uuid
    req = db.query(CatererRequest).filter(CatererRequest.id == request_id).first()
    if not req:
        raise HTTPException(status_code=404, detail="Caterer request not found")
    
    template_id = data.get("templateId", "")
    template = None
    if template_id:
        template = db.query(EmailTemplate).filter(EmailTemplate.id == template_id).first()
    if not template:
        template = db.query(EmailTemplate).filter(EmailTemplate.type == "initial_outreach", EmailTemplate.is_active == True).first()
    
    if not template:
        raise HTTPException(status_code=404, detail="No suitable email template found")
    
    subject = template.subject.replace("{{ContactName}}", req.contact_name or "Team").replace("{{BusinessName}}", req.business_name or "")
    body = template.body.replace("{{ContactName}}", req.contact_name or "Team").replace("{{BusinessName}}", req.business_name or "")
    
    success = send_email(req.email, subject, body)
    
    outreach = CatererOutreach(
        id=str(uuid.uuid4()),
        caterer_request_id=req.id,
        email_template_id=template.id,
        recipient_email=req.email,
        recipient_name=req.contact_name,
        subject=subject,
        body=body,
        status="sent" if success else "failed",
    )
    db.add(outreach)
    
    req.outreach_attempts = (req.outreach_attempts or 0) + 1
    req.last_outreach_date = datetime.utcnow()
    req.outreach_status = "contacted"
    db.commit()
    
    return {"success": success, "message": f"Email {'sent' if success else 'failed'} to {req.email}", "outreachId": outreach.id}

# (duplicate GET /api/caterer-requests removed — canonical handler is defined earlier)

@app.get("/api/caterer-requests/{request_id}")
async def get_caterer_request(request_id: str, db: Session = Depends(get_db)):
    r = db.query(CatererRequest).filter(CatererRequest.id == request_id).first()
    if not r:
        raise HTTPException(status_code=404, detail="Caterer request not found")
    
    return {
        "id": r.id,
        "businessName": r.business_name,
        "contactName": r.contact_name,
        "email": r.email,
        "phone": r.phone,
        "website": r.website,
        "address": r.address,
        "menuItems": r.menu_items or [],
        "menuCategories": r.menu_categories or [],
        "dietaryOptions": r.dietary_options or [],
        "deliverySuburbs": r.delivery_suburbs or [],
        "deliveryDays": r.delivery_days or [],
        "deliveryFees": r.delivery_fees,
        "minimumOrders": r.minimum_orders,
        "estimatedPriceRange": r.estimated_price_range,
        "aiSummary": r.ai_summary,
        "status": r.status,
        "outreachStatus": r.outreach_status,
        "source": r.source,
        "outreachAttempts": r.outreach_attempts,
        "lastOutreachDate": r.last_outreach_date.isoformat() if r.last_outreach_date else None,
        "responseDate": r.response_date.isoformat() if r.response_date else None,
        "isDraft": r.is_draft,
        "parsedByAi": r.parsed_by_ai,
        "requestDate": r.request_date.isoformat() if r.request_date else None,
        "reviewedAt": r.reviewed_at.isoformat() if r.reviewed_at else None,
        "reviewedBy": r.reviewed_by,
        "rejectionReason": r.rejection_reason,
        "emailSubject": r.email_subject,
        "emailFrom": r.email_from,
        "emailDate": r.email_date,
        "emailBody": r.email_body,
        "uploadedDocuments": r.uploaded_documents or [],
        "linkedOutreachId": r.linked_outreach_id or "",
        "outreachSentAt": r.outreach_sent_at.isoformat() if r.outreach_sent_at else None,
    }

@app.post("/api/caterer-requests/{request_id}/approve")
async def approve_caterer_request(request_id: str, req: Request, db: Session = Depends(get_db)):
    import uuid
    try:
        data = await req.json()
    except Exception:
        data = {}

    r = db.query(CatererRequest).filter(CatererRequest.id == request_id).first()
    if not r:
        raise HTTPException(status_code=404, detail="Caterer request not found")

    caterer = Caterer(
        id=str(uuid.uuid4()),
        name=r.business_name,
        email=r.email,
        phone=r.phone,
        contact_person=r.contact_name,
        address=r.address,
        notes=r.ai_summary or "",
        is_active=True,
    )
    db.add(caterer)
    db.flush()

    menu_items = r.menu_items or []
    for item in menu_items:
        # Handle both snake_case (email-parsed) and camelCase (frontend-entered) keys
        dietary_tags = item.get("dietary_tags") or item.get("dietaryTags") or []
        mi = MenuItem(
            id=str(uuid.uuid4()),
            caterer_id=caterer.id,
            name=item.get("name", "Unnamed Item"),
            description=item.get("description", ""),
            dietary_tags=dietary_tags,
            contains=item.get("contains", []),
            estimated_cost=float(item.get("price", 10)) if item.get("price") else 10.0,
            available=True,
        )
        db.add(mi)

    # Link specified sessions to the new caterer
    for session_id in (data.get("sessionIds") or []):
        s = db.query(DBSession).filter(DBSession.id == session_id).first()
        if s:
            s.caterer_id = caterer.id

    r.status = "approved"
    r.reviewed_at = datetime.utcnow()
    r.reviewed_by = data.get("reviewedBy", "admin")
    db.commit()

    if data.get("sendApprovalEmail", True):
        template = db.query(EmailTemplate).filter(EmailTemplate.type == "approval", EmailTemplate.is_active == True).first()
        if template and r.email:
            subject = template.subject.replace("{{ContactName}}", r.contact_name or "Team").replace("{{BusinessName}}", r.business_name or "")
            body = template.body.replace("{{ContactName}}", r.contact_name or "Team").replace("{{BusinessName}}", r.business_name or "").replace("{{SessionDetails}}", "Sessions will be confirmed shortly.")
            send_email(r.email, subject, body)

    return {
        "success": True,
        "catererId": caterer.id,
        "message": f"Caterer '{r.business_name}' approved and profile created with {len(menu_items)} menu items",
    }

@app.post("/api/caterer-requests/{request_id}/reject")
async def reject_caterer_request(request_id: str, data: dict, db: Session = Depends(get_db)):
    r = db.query(CatererRequest).filter(CatererRequest.id == request_id).first()
    if not r:
        raise HTTPException(status_code=404, detail="Caterer request not found")
    
    r.status = "rejected"
    r.reviewed_at = datetime.utcnow()
    r.reviewed_by = data.get("reviewedBy", "admin")
    r.rejection_reason = data.get("reason", "")
    db.commit()
    
    if data.get("sendRejectionEmail", False):
        template = db.query(EmailTemplate).filter(EmailTemplate.type == "rejection", EmailTemplate.is_active == True).first()
        if template and r.email:
            subject = template.subject.replace("{{ContactName}}", r.contact_name or "Team").replace("{{BusinessName}}", r.business_name or "")
            body = template.body.replace("{{ContactName}}", r.contact_name or "Team").replace("{{BusinessName}}", r.business_name or "").replace("{{RejectionReason}}", r.rejection_reason or "")
            send_email(r.email, subject, body)
    
    return {"success": True, "message": f"Caterer request '{r.business_name}' rejected"}

@app.post("/api/caterer-requests/{request_id}/request-info")
async def request_more_info(request_id: str, data: dict, db: Session = Depends(get_db)):
    r = db.query(CatererRequest).filter(CatererRequest.id == request_id).first()
    if not r:
        raise HTTPException(status_code=404, detail="Caterer request not found")
    
    r.status = "more_info"
    db.commit()
    
    missing_fields = data.get("missingFields", [])
    if missing_fields and r.email:
        template = db.query(EmailTemplate).filter(EmailTemplate.type == "missing_info", EmailTemplate.is_active == True).first()
        if template:
            missing_text = "\n".join([f"- {f}" for f in missing_fields])
            subject = template.subject.replace("{{ContactName}}", r.contact_name or "Team").replace("{{BusinessName}}", r.business_name or "")
            body = template.body.replace("{{ContactName}}", r.contact_name or "Team").replace("{{BusinessName}}", r.business_name or "").replace("{{MissingFields}}", missing_text)
            send_email(r.email, subject, body)
    
    return {"success": True, "message": f"Requested more information from '{r.business_name}'"}

@app.put("/api/caterer-requests/{request_id}")
async def update_caterer_request(request_id: str, data: dict, db: Session = Depends(get_db)):
    r = db.query(CatererRequest).filter(CatererRequest.id == request_id).first()
    if not r:
        raise HTTPException(status_code=404, detail="Caterer request not found")
    
    for field in ["business_name", "contact_name", "email", "phone", "website", "address",
                  "menu_items", "menu_categories", "dietary_options", "delivery_suburbs",
                  "delivery_days", "delivery_fees", "minimum_orders", "estimated_price_range", "ai_summary"]:
        if field in data:
            setattr(r, field, data[field])
    
    r.updated_at = datetime.utcnow()
    db.commit()
    db.refresh(r)
    return {"success": True, "id": r.id}

@app.post("/api/incoming-emails")
async def create_incoming_email(data: dict, db: Session = Depends(get_db)):
    import uuid
    email = IncomingEmail(
        id=str(uuid.uuid4()),
        sender_email=data.get("senderEmail", ""),
        sender_name=data.get("senderName", ""),
        subject=data.get("subject", ""),
        body=data.get("body", ""),
        body_text=data.get("bodyText", data.get("body", "")),
        received_at=datetime.utcnow(),
        is_catering_related=False,
        is_processed=False,
        attachments=data.get("attachments", []),
    )
    db.add(email)
    db.commit()
    db.refresh(email)
    return {"id": email.id, "success": True}

@app.get("/api/incoming-emails")
async def get_incoming_emails(status: Optional[str] = None, db: Session = Depends(get_db)):
    q = db.query(IncomingEmail)
    if status:
        q = q.filter(IncomingEmail.status == status)
    emails = q.order_by(IncomingEmail.received_at.desc()).all()
    return {"emails": [{
        "id": e.id,
        "senderEmail": e.sender_email,
        "senderName": e.sender_name,
        "subject": e.subject,
        "body": e.body,
        "receivedAt": e.received_at.isoformat() if e.received_at else None,
        "isCateringRelated": e.is_catering_related,
        "isProcessed": e.is_processed,
        "catererRequestId": e.caterer_request_id,
        "parsedData": e.parsed_data,
        "aiConfidence": e.ai_confidence,
        "attachments": e.attachments or [],
        "status": e.status,
    } for e in emails]}

def parse_caterer_email(body: str, subject: str) -> dict:
    import re
    
    combined_text = body + " " + subject
    info_extraction_patterns = {
        "business_name": r'(?:Business Name|Company|Restaurant)[:\s]+([^\n]+)',
        "contact_name": r'(?:Contact Person|Manager Name)[:\s]+([^\n]+)',
        "phone": r'(?:Phone|Mobile|Contact Number)[:\s]+([\d\s\-\(\)\+]{8,})',
        "address": r'(?:Address|Location)[:\s]+([^\n]+)',
        "delivery_days": r'(?:Delivery Days|Available Days)[:\s]+([^\n]+)',
        "delivery_time": r'(?:Delivery Time|Can deliver by)[:\s]+([^\n]+)',
    }
    
    extracted = {}
    for field, pattern in info_extraction_patterns.items():
        match = re.search(pattern, body, re.IGNORECASE)
        if match:
            value = match.group(1).strip()
            if field == "delivery_days":
                extracted[field] = [d.strip() for d in value.split(",")]
            else:
                extracted[field] = value
        else:
            extracted[field] = [] if field == "delivery_days" else ""
    
    email_match = re.search(r'[\w\.-]+@[\w\.-]+\.\w+', body)
    extracted["email"] = email_match.group(0) if email_match else ""
    
    extracted["menu_items"] = _extract_menu_items_from_email(body)
    
    dietary_keywords = ["vegan", "vegetarian", "gluten-free", "dairy-free", "nut-free", "halal", "kosher", "pescatarian", "low-fodmap", "no-pork", "no-beef", "no-seafood"]
    extracted["dietary_options"] = [kw for kw in dietary_keywords if kw in combined_text.lower()]
    
    negative_keywords = ["cannot", "can't", "unable", "not available", "not interested", "sorry", "unfortunately"]
    extracted["can_cater"] = not any(kw in combined_text.lower() for kw in negative_keywords)
    
    return extracted


def _extract_menu_items_from_email(body: str) -> list:
    import re
    
    menu_items = []
    seen_names = set()
    
    skip_keywords = ["business", "contact", "phone", "email", "address", "delivery", "notes", "name", "day", "time"]
    
    def is_valid_menu_item(name):
        if not name or len(name) < 3:
            return False
        lower = name.lower()
        return not any(kw in lower for kw in skip_keywords) and name not in seen_names
    
    def add_item(name, desc, price, tags):
        if not is_valid_menu_item(name):
            return
        seen_names.add(name)
        dietary_tags = [t for t in tags if any(d in t.lower() for d in ["vegan", "vegetarian", "gluten", "dairy", "nut", "halal", "kosher", "pescatarian", "fodmap", "no-", "free"])]
        menu_items.append({
            "name": name,
            "description": desc,
            "price": price,
            "dietary_tags": dietary_tags,
            "contains": []
        })
    
    def parse_price(price_str):
        try:
            if price_str:
                cleaned = price_str.replace('$', '').strip()
                return float(cleaned) if cleaned else 10.0
            return 10.0
        except:
            return 10.0
    
    # Pattern 1: Bullet points with pipe separators (e.g., "- Item | Description | $12 | tag1, tag2")
    bullet_pattern = r'^[-\*•]\s*(.+)$'
    for match in re.finditer(bullet_pattern, body, re.MULTILINE):
        line = match.group(1).strip()
        parts = [p.strip() for p in line.split('|')]
        if len(parts) >= 1:
            name = parts[0]
            desc = parts[1] if len(parts) > 1 else ""
            price_str = parts[2] if len(parts) > 2 else ""
            price = parse_price(price_str)
            tags = [t.strip() for t in parts[3].split(",") if t.strip()] if len(parts) > 3 else []
            add_item(name, desc, price, tags)
    
    # Pattern 2: Bullet points with price inline (e.g., "- Item $12")
    if not menu_items:
        price_pattern = r'^[-\*•]\s+([^\n]+?)\s*\$([\d\.]+)$'
        for match in re.finditer(price_pattern, body, re.MULTILINE):
            if match.group(1) and match.group(1).strip() not in seen_names:
                name = match.group(1).strip()
                price = parse_price(match.group(2).strip() if match.group(2) else "")
                if not any(kw in name.lower() for kw in skip_keywords):
                    add_item(name, "", price, [])
    
    # Pattern 3: Numbered list (e.g., "1. Item - $12")
    if not menu_items:
        numbered_pattern = r'^\d+\.\s+([^\n]+?)(?:\s*-\s*\$?([\d\.]+))?$'
        for match in re.finditer(numbered_pattern, body, re.MULTILINE):
            name = match.group(1).strip() if match.group(1) else ""
            price = parse_price(match.group(2).strip() if match.group(2) else "")
            add_item(name, "", price, [])
    
    # Pattern 4: Meal/Item/Dish labels (e.g., "Meal: Item - $12")
    if not menu_items:
        meal_pattern = r'(?:Meal|Item|Dish)[:\s]+([^\n]+?)(?:\s*-\s*\$?([\d\.]+))?$'
        for match in re.finditer(meal_pattern, body, re.IGNORECASE | re.MULTILINE):
            name = match.group(1).strip() if match.group(1) else ""
            price = parse_price(match.group(2).strip() if match.group(2) else "")
            add_item(name, "", price, [])
    
    return menu_items


@app.post("/api/incoming-emails/{email_id}/process")
async def process_incoming_email(email_id: str, db: Session = Depends(get_db)):
    import uuid
    
    email = db.query(IncomingEmail).filter(IncomingEmail.id == email_id).first()
    if not email:
        raise HTTPException(status_code=404, detail="Email not found")
    
    catering_keywords = ["catering", "menu", "meal", "food", "delivery", "caterer", "lunch", "dinner", "order", "restaurant"]
    is_catering = any(k in (email.subject + " " + email.body).lower() for k in catering_keywords)
    
    email.is_catering_related = is_catering
    
    if not is_catering:
        email.status = "processed"
        email.is_processed = True
        db.commit()
        return {"success": True, "isCateringRelated": False, "message": "Email not catering-related"}
    
    parsed_data = parse_caterer_email(email.body, email.subject)
    
    email.parsed_data = parsed_data
    email.is_processed = True
    email.status = "processed"
    
    existing = db.query(CatererRequest).filter(
        CatererRequest.email == email.sender_email,
        CatererRequest.status.in_(["pending", "more_info"])
    ).first()
    
    if existing:
        for field in ["business_name", "contact_name", "phone", "email", "address", "menu_items", "dietary_options", "delivery_days"]:
            if parsed_data.get(field):
                setattr(existing, field, parsed_data[field])
        if parsed_data.get("delivery_time"):
            existing.delivery_fees = parsed_data["delivery_time"]
        
        existing.response_date = datetime.utcnow()
        existing.outreach_status = "responded"
        existing.email_body = email.body
        existing.email_subject = email.subject
        existing.email_from = email.sender_email
        existing.email_date = email.received_at.isoformat() if email.received_at else ""
        existing.parsed_by_ai = False
        
        email.caterer_request_id = existing.id
        db.commit()
        
        return {
            "success": True,
            "isCateringRelated": True,
            "catererRequestId": existing.id,
            "parsedData": parsed_data,
            "message": "Updated existing caterer request with parsed data",
        }
    else:
        req = CatererRequest(
            id=str(uuid.uuid4()),
            business_name=parsed_data.get("business_name") or email.sender_name or "Unknown Caterer",
            contact_name=parsed_data.get("contact_name", ""),
            email=email.sender_email or parsed_data.get("email", ""),
            phone=parsed_data.get("phone", ""),
            address=parsed_data.get("address", ""),
            menu_items=parsed_data.get("menu_items", []),
            dietary_options=parsed_data.get("dietary_options", []),
            delivery_days=parsed_data.get("delivery_days", []),
            delivery_fees=parsed_data.get("delivery_time", ""),
            source="email",
            outreach_status="responded",
            status="pending",
            response_date=datetime.utcnow(),
            email_body=email.body,
            email_subject=email.subject,
            email_from=email.sender_email,
            email_date=email.received_at.isoformat() if email.received_at else "",
            parsed_by_ai=False,
            is_draft=True,
        )
        db.add(req)
        db.commit()
        db.refresh(req)
        
        email.caterer_request_id = req.id
        db.commit()
        
        return {
            "success": True,
            "isCateringRelated": True,
            "catererRequestId": req.id,
            "parsedData": parsed_data,
            "message": "Created new caterer request from email",
        }

@app.get("/api/caterer-pipeline")
async def get_caterer_pipeline(db: Session = Depends(get_db)):
    # Count by status
    total_requests = db.query(CatererRequest).count()
    pending = db.query(CatererRequest).filter(CatererRequest.status == "pending").count()
    approved = db.query(CatererRequest).filter(CatererRequest.status == "approved").count()
    rejected = db.query(CatererRequest).filter(CatererRequest.status == "rejected").count()
    more_info = db.query(CatererRequest).filter(CatererRequest.status == "more_info").count()
    
    # Outreach status
    not_contacted = db.query(CatererRequest).filter(CatererRequest.outreach_status == "not_contacted").count()
    contacted = db.query(CatererRequest).filter(CatererRequest.outreach_status == "contacted").count()
    awaiting_response = db.query(CatererRequest).filter(CatererRequest.outreach_status == "awaiting_response").count()
    responded = db.query(CatererRequest).filter(CatererRequest.outreach_status == "responded").count()
    
    # Active caterers
    active_caterers = db.query(Caterer).filter(Caterer.is_active == True).count()
    
    # Assigned sessions
    assigned_sessions = db.query(DBSession).filter(DBSession.caterer_id != None).count()
    
    # Total menu items
    total_menu_items = db.query(MenuItem).filter(MenuItem.available == True).count()
    
    # Recent requests
    recent = db.query(CatererRequest).order_by(CatererRequest.request_date.desc()).limit(5).all()
    
    # Outreach stats
    total_outreach = db.query(CatererOutreach).count()
    successful_outreach = db.query(CatererOutreach).filter(CatererOutreach.status == "sent").count()
    failed_outreach = db.query(CatererOutreach).filter(CatererOutreach.status == "failed").count()
    
    # Incoming emails
    total_incoming = db.query(IncomingEmail).count()
    unprocessed = db.query(IncomingEmail).filter(IncomingEmail.status == "unprocessed").count()
    
    return {
        "overview": {
            "totalRequests": total_requests,
            "pending": pending,
            "approved": approved,
            "rejected": rejected,
            "moreInfo": more_info,
            "notContacted": not_contacted,
            "contacted": contacted,
            "awaitingResponse": awaiting_response,
            "responded": responded,
            "activeCaterers": active_caterers,
            "assignedSessions": assigned_sessions,
            "totalMenuItems": total_menu_items,
        },
        "outreach": {
            "total": total_outreach,
            "successful": successful_outreach,
            "failed": failed_outreach,
        },
        "incomingEmails": {
            "total": total_incoming,
            "unprocessed": unprocessed,
        },
        "recentRequests": [{
            "id": r.id,
            "businessName": r.business_name,
            "status": r.status,
            "outreachStatus": r.outreach_status,
            "requestDate": r.request_date.isoformat() if r.request_date else None,
        } for r in recent],
    }

@app.get("/api/caterer-outreach")
async def get_caterer_outreach(db: Session = Depends(get_db)):
    outreaches = db.query(CatererOutreach).order_by(CatererOutreach.sent_at.desc()).limit(100).all()
    return {"outreaches": [{
        "id": o.id,
        "recipientEmail": o.recipient_email,
        "recipientName": o.recipient_name or "",
        "subject": o.subject or "",
        "body": o.body or "",
        "status": o.status or "sent",
        "sentAt": o.sent_at.isoformat() if o.sent_at else None,
        "responseDetected": o.response_detected or False,
    } for o in outreaches]}

@app.get("/api/health")
async def health():
    key = _get_ai_key()
    return {"status": "ok", "anthropic_key_set": bool(key), "model": ANTHROPIC_MODEL}

# ─── Runtime settings ────────────────────────────────────────────────────────

@app.post("/api/settings")
async def update_settings(data: dict):
    global _RUNTIME_AI_KEY
    new_key = data.get("anthropic_api_key", "").strip()
    if new_key:
        _RUNTIME_AI_KEY = new_key
        try:
            from chat_ai import set_runtime_api_key
        except ImportError:
            from backend.chat_ai import set_runtime_api_key
        set_runtime_api_key(new_key)
    return {"ok": True, "key_set": bool(_get_ai_key()), "model": ANTHROPIC_MODEL}

# ─── AI endpoints ────────────────────────────────────────────────────────────

@app.post("/api/ai/test")
async def ai_test_key(data: dict = {}):
    """Validate the current Anthropic API key."""
    api_key = data.get("api_key", "").strip() or _get_ai_key()
    if not api_key:
        return {"valid": False, "error": "No API key configured"}
    try:
        import anthropic
        client = anthropic.Anthropic(api_key=api_key)
        response = client.messages.create(
            model=ANTHROPIC_MODEL,
            max_tokens=5,
            messages=[{"role": "user", "content": "hi"}],
        )
        return {"valid": True, "model": ANTHROPIC_MODEL}
    except Exception as e:
        return {"valid": False, "error": str(e)[:200]}

@app.post("/api/ai/review-order")
async def ai_review_order(data: dict):
    """Claude reviews an order for issues before it is sent."""
    key = _get_ai_key()
    if not key:
        return {"summary": None, "issues": [], "ok": True}

    school    = data.get("school_name", "")
    caterer   = data.get("caterer_name", "")
    day       = data.get("day", "")
    count     = data.get("student_count", 0)
    items     = data.get("items", {})
    dietary   = data.get("dietary_notes", {})

    item_lines   = "\n".join(f"  {k}: {v}" for k, v in items.items()) or "  (none)"
    diet_lines   = "\n".join(f"  {k}: {v}" for k, v in dietary.items()) or "  None"
    total_meals  = sum(items.values())

    prompt = f"""Review this catering order for a school tutoring program. Be brief.

School: {school}  Day: {day}  Students: {count}  Caterer: {caterer}

Meals ordered ({total_meals} total):
{item_lines}

Dietary requirements on file:
{diet_lines}

Check: (1) meal count matches students, (2) dietary needs are covered, (3) anything unusual.
Respond with exactly:
SUMMARY: <one sentence>
ISSUES: <comma-separated issues, or "none">"""

    try:
        result = call_ai(prompt, max_tokens=150, tag="review-order")
        summary = result.split("SUMMARY:")[-1].split("ISSUES:")[0].strip() if "SUMMARY:" in result else result.strip()[:200]
        issues_raw = result.split("ISSUES:")[-1].strip() if "ISSUES:" in result else ""
        issues = [] if issues_raw.lower().rstrip(".") in ("none", "") else [i.strip() for i in issues_raw.split(",") if i.strip()]
        return {"summary": summary, "issues": issues, "ok": len(issues) == 0}
    except Exception as e:
        return {"summary": None, "issues": [], "ok": True, "error": str(e)[:100]}

@app.post("/api/ai/suggest-caterer")
async def ai_suggest_caterer(data: dict, db: Session = Depends(get_db)):
    """Claude suggests the best available caterer for a session."""
    session_id = data.get("session_id", "")
    sess = db.query(DBSession).filter(DBSession.id == session_id).first()
    if not sess:
        raise HTTPException(status_code=404, detail="Session not found")

    school    = db.query(School).filter(School.id == sess.school_id).first()
    caterers  = db.query(Caterer).filter(Caterer.is_active == True).all()
    if not caterers:
        raise HTTPException(status_code=404, detail="No caterers available")

    # Dietary needs from enrolled students
    restriction_counts: dict = {}
    for st in sess.students:
        for r in (st.dietary_restrictions or []):
            restriction_counts[str(r)] = restriction_counts.get(str(r), 0) + 1

    key = _get_ai_key()

    # Build caterer profiles
    profiles = []
    for c in caterers:
        tags: set = set()
        for mi in c.menu_items:
            for t in (mi.dietary_tags or []):
                tags.add(str(t).lower())
        profiles.append({
            "id": c.id,
            "name": c.name,
            "rating": c.quality_rating or 0,
            "cost": c.cost_per_item or 0,
            "tags": sorted(tags),
            "menu_count": len(c.menu_items),
        })

    # Fallback: highest rated caterer (no Claude needed)
    def _best_fallback():
        best = sorted(profiles, key=lambda p: p["rating"], reverse=True)[0]
        return {"caterer_id": best["id"], "caterer_name": best["name"],
                "reason": f"Highest rated caterer ({best['rating']}/5)", "ai": False}

    if not key:
        return _best_fallback()

    restrictions_str = ", ".join(f"{v}× {k}" for k, v in restriction_counts.items()) or "none"
    caterers_str = "\n".join(
        f"- {p['name']} | rating {p['rating']}/5 | ${p['cost']:.2f}/meal | covers: {', '.join(p['tags'][:6]) or 'standard'}"
        for p in profiles
    )

    prompt = f"""Pick the best caterer for this school tutoring session. Reply in the exact format shown.

School: {school.name if school else "Unknown"}  Day: {sess.day_of_week}  Students: {len(sess.students)}
Dietary requirements: {restrictions_str}

Available caterers:
{caterers_str}

Reply format (no other text):
NAME: <exact caterer name>
REASON: <one sentence why>"""

    try:
        result = call_ai(prompt, max_tokens=80, tag="suggest-caterer")
        name_line   = result.split("NAME:")[-1].split("\n")[0].strip() if "NAME:" in result else ""
        reason_line = result.split("REASON:")[-1].strip() if "REASON:" in result else "Best match for requirements"
        matched = next((p for p in profiles if name_line.lower() in p["name"].lower() or p["name"].lower() in name_line.lower()), None)
        if matched:
            return {"caterer_id": matched["id"], "caterer_name": matched["name"], "reason": reason_line, "ai": True}
        return _best_fallback()
    except Exception:
        return _best_fallback()

# ─── Student week status ──────────────────────────────────────────────────────

@app.get("/api/students/{student_id}/week-status")
async def get_student_week_status(student_id: str, db: Session = Depends(get_db)):
    from datetime import date as date_cls
    student = db.query(Student).filter(Student.id == student_id).first()
    if not student:
        raise HTTPException(status_code=404, detail="Student not found")

    sessions_list = student.sessions
    if not sessions_list:
        return {"status": "no_session", "message": "You are not enrolled in any session.", "sessionDate": None, "sessionId": None, "reason": None}

    session = next((s for s in sessions_list if s.status == "active"), None)
    if not session:
        return {"status": "no_session", "message": "No active session found.", "sessionDate": None, "sessionId": None, "reason": None}

    # Calculate next session date — mirrors the frontend ordering-window logic
    today = date_cls.today()
    day_map = {"Monday": 0, "Tuesday": 1, "Wednesday": 2, "Thursday": 3, "Friday": 4, "Saturday": 5, "Sunday": 6}
    session_dow = day_map.get(session.day_of_week, 0)
    today_dow = today.weekday()  # 0=Mon … 6=Sun

    diff = (session_dow - today_dow + 7) % 7
    if diff == 0:
        diff = 7
    if today_dow >= 4:  # Fri/Sat/Sun → ordering window closed, jump a week
        diff += 7

    session_date = (today + timedelta(days=diff)).strftime("%Y-%m-%d")

    # Check for session exclusions
    school_exclusions = db.query(Exclusion).filter(
        Exclusion.school_id == session.school_id,
        Exclusion.date == session_date
    ).all()

    for excl in school_exclusions:
        affected = (excl.affected_year_levels or "All").strip()
        if affected.lower() == "all":
            return {
                "status": "session_cancelled",
                "message": f"Your session this week has been cancelled — {excl.reason}.",
                "sessionDate": session_date,
                "sessionId": session.id,
                "reason": excl.reason,
            }
        cancelled_years = set()
        for token in affected.replace("Years", "").replace("Year", "").replace("and", ",").split(","):
            token = token.strip()
            if token.isdigit():
                cancelled_years.add(int(token))
        if student.year_level and int(student.year_level) in cancelled_years:
            return {
                "status": "year_cancelled",
                "message": f"Your year level session this week has been cancelled — {excl.reason}.",
                "sessionDate": session_date,
                "sessionId": session.id,
                "reason": excl.reason,
            }

    # Check for individual absence
    absence = db.query(Absence).filter(
        Absence.student_id == student_id,
        Absence.session_id == session.id,
        Absence.date == session_date
    ).first()

    if absence:
        return {
            "status": "absent",
            "message": "You have been marked absent this week — no meal selection is available.",
            "sessionDate": session_date,
            "sessionId": session.id,
            "absenceId": absence.id,
            "reason": absence.reason or "Recorded absence",
        }

    return {
        "status": "active",
        "message": "You are attending your session this week.",
        "sessionDate": session_date,
        "sessionId": session.id,
        "reason": None,
    }


@app.post("/api/seed/week-orders")
async def seed_week_orders(db: Session = Depends(get_db)):
    import uuid as uuid_mod
    from datetime import date as date_cls
    today = date_cls.today()
    week_start = today - timedelta(days=today.weekday())
    week_start_str = week_start.strftime("%Y-%m-%d")
    day_map = {"Monday": 0, "Tuesday": 1, "Wednesday": 2, "Thursday": 3,
               "Friday": 4, "Saturday": 5, "Sunday": 6}

    sessions = db.query(DBSession).filter(
        DBSession.is_active == True,
        DBSession.caterer_id.isnot(None)
    ).all()

    created, skipped = 0, 0
    for s in sessions:
        existing = db.query(Order).filter(
            Order.session_id == s.id,
            Order.week_start_date == week_start_str,
        ).first()
        if existing:
            skipped += 1
            continue

        meal_requests = db.query(MealRequest).filter(
            MealRequest.session_id == s.id,
            MealRequest.week_start_date == week_start_str,
            MealRequest.status.in_(["approved", "pending"]),
        ).all()

        total_meals = len(meal_requests)
        total_cost = total_meals * (s.caterer.cost_per_item or 0) if s.caterer else 0

        order = Order(
            id=f"ord-seed-{uuid_mod.uuid4().hex[:8]}",
            session_id=s.id,
            caterer_id=s.caterer_id,
            week_start_date=week_start_str,
            status="sent",
            total_meals=total_meals,
            total_cost=total_cost,
            sent_at=datetime.utcnow(),
        )
        db.add(order)
        db.flush()

        for req in meal_requests:
            item = db.query(MenuItem).filter(
                MenuItem.id == req.requested_menu_item_id
            ).first() if req.requested_menu_item_id else None
            if item:
                oi = OrderItem(
                    id=f"oi-seed-{uuid_mod.uuid4().hex[:8]}",
                    order_id=order.id,
                    menu_item_id=item.id,
                    student_id=req.student_id,
                    quantity=1,
                    unit_price=item.estimated_cost or 0,
                    dietary_tags=item.dietary_tags or [],
                )
                db.add(oi)
        created += 1

    db.commit()
    return {"success": True, "created": created, "skipped": skipped, "week_start": week_start_str}


# ─── Resource data seed ───────────────────────────────────────────────────────

@app.post("/api/seed/resource-data")
async def seed_resource_data(db: Session = Depends(get_db)):
    import uuid as uuid_mod
    from datetime import date as date_cls

    results: dict = {"menu_items": 0, "absences": 0, "exclusions": 0, "errors": []}

    def upcoming_date(day_name: str) -> str:
        today = date_cls.today()
        day_map = {"Monday": 0, "Tuesday": 1, "Wednesday": 2, "Thursday": 3, "Friday": 4, "Saturday": 5, "Sunday": 6}
        session_dow = day_map[day_name]
        today_dow = today.weekday()
        diff = (session_dow - today_dow + 7) % 7
        if diff == 0:
            diff = 7
        if today_dow >= 4:  # Fri/Sat/Sun → jump a week
            diff += 7
        return (today + timedelta(days=diff)).strftime("%Y-%m-%d")

    # ── 0. Patch caterer contacts & delivery costs from resource data ────────
    CATERER_CONTACTS = {
        "cat-1": {"email": "contact51@example.com", "contact_person": "Contact A", "delivery_cost": 0.0,  "cost_per_item": 35.0},
        "cat-2": {"email": "contact51@example.com", "contact_person": "Contact B",      "delivery_cost": 30.0, "cost_per_item": 20.5},
        "cat-3": {"email": "contact51@example.com", "contact_person": "Contact C",           "delivery_cost": 10.0, "cost_per_item": 5.5},
        "cat-4": {"email": "contact51@example.com", "contact_person": "Contact D",       "delivery_cost": 50.0, "cost_per_item": 15.0},
    }
    for cat_id, info in CATERER_CONTACTS.items():
        c = db.query(Caterer).filter(Caterer.id == cat_id).first()
        if c:
            c.email = info["email"]
            c.contact_person = info["contact_person"]
            c.delivery_cost = info["delivery_cost"]
            c.cost_per_item = info["cost_per_item"]
    db.commit()

    # ── 1. Seed menu items (tags use kebab-case; all non-pork = halal) ──────
    # GF=gluten-free  DF=dairy-free  NF=nut-free  VO=VO  halal=halal
    MENUS = {
        "cat-1": {  # Lakeview Kitchen — $35/item, $0 delivery
            "price": 35.0,
            "items": [
                # name, description, tags
                ("Shrimp Fried Rice",              "Fried rice with juicy shrimp, vegetables and soy sauce",                       ["gluten-free","dairy-free","halal"]),
                ("Spaghetti Bolognese + Garlic Bread","Classic beef bolognese with spaghetti and toasted garlic bread",            ["nut-free","halal"]),
                ("Sweet and Sour Chicken",         "Crispy chicken in tangy sweet and sour sauce with steamed rice",               ["gluten-free","dairy-free","nut-free","halal"]),
                ("Classic Cream Pasta",            "Fettuccine in a rich cream sauce with parmesan",                              ["nut-free","halal"]),
                ("Gnocchi in Tomato Sauce",        "Soft potato gnocchi in a slow-cooked napolitana sauce",                       ["nut-free","halal"]),
                ("Chicken, Bacon, Avo Wrap",       "Grilled chicken, crispy bacon, avocado, lettuce and aioli in a wrap",         ["VO"]),
                ("Fried Chicken Burger + Chips",   "Crispy fried chicken fillet with slaw, sauce, and golden chips",              ["nut-free","halal"]),
                ("Fish Taco Bowl",                 "Battered fish, slaw, corn, salsa and lime crema over rice",                   ["nut-free","halal"]),
                ("Korean Beef Bulgogi Rice Bowl",  "Marinated Korean beef bulgogi over steamed jasmine rice",                     ["gluten-free","dairy-free","nut-free","halal"]),
                ("Japanese Chicken Curry",         "Mild Japanese curry with chicken and seasonal vegetables over rice",           ["dairy-free","nut-free","VO","halal"]),
            ]
        },
        "cat-2": {  # Noodle Kitchen — $20.50/item, $30 delivery
            "price": 20.5,
            "items": [
                ("Spicy Miso Udon",                    "Thick udon noodles in a rich spicy miso broth",                           ["dairy-free","halal"]),
                ("Stir-fry Noodles topped with Chicken","Wok-tossed noodles with chicken, beansprouts and Asian greens",          ["gluten-free","dairy-free","nut-free","halal"]),
                ("Grilled Pork Vermicelli Salad",      "Grilled pork with vermicelli noodles, fresh herbs and nuoc cham dressing",["gluten-free","dairy-free","nut-free","VO"]),
                ("Spaghetti meatballs",                "Beef meatballs in tomato sauce over spaghetti",                           ["nut-free","halal"]),
                ("Lemongrass Grilled Beef and Noodles","Fragrant lemongrass beef with rice noodles and fresh herbs",              ["gluten-free","dairy-free","nut-free","VO","halal"]),
                ("Creamy Garlic Beef Noodles",         "Egg noodles tossed in a rich garlic cream sauce with tender beef",        ["VO","halal"]),
                ("Mie Goreng",                         "Indonesian fried noodles with egg, vegetables and kecap manis",            ["gluten-free","dairy-free","nut-free","VO","halal"]),
                ("Beef Pad Thai",                      "Classic Thai stir-fried rice noodles with beef, egg and tamarind sauce",  ["halal"]),
                ("Bacon Carbonara",                    "Creamy Italian carbonara with bacon and parmesan over pasta",              []),
                ("Chinese Honey Soy Noodles",          "Egg noodles wok-tossed in a honey soy glaze with sesame and spring onion",["dairy-free","halal"]),
            ]
        },
        "cat-3": {  # Sushi Kitchen — $5.50/item, $10 delivery
            "price": 5.5,
            "items": [
                ("Lamb wrap",                    "Spiced lamb with tzatziki, salad and hummus in a toasted wrap",                ["nut-free","halal"]),
                ("Chicken Parmi, chips and salad","Crumbed chicken topped with napoli and cheese, with chips and a side salad",  ["dairy-free","nut-free","halal"]),
                ("Japanese Chicken Katsu",       "Panko-crumbed chicken cutlet with katsu curry sauce and rice",                 ["nut-free","VO","halal"]),
                ("Teriyaki Salmon rice bowl",    "Grilled salmon fillet in teriyaki glaze over steamed rice with edamame",       ["gluten-free","dairy-free","nut-free","VO","halal"]),
                ("Chicken Karaage ricebowl",     "Japanese fried chicken with steamed rice, kewpie mayo and pickled ginger",     ["dairy-free","nut-free","VO","halal"]),
                ("Creamy Udon",                  "Thick udon noodles in a rich cream and dashi broth",                          ["halal"]),
                ("Beef Fried Rice",              "Wok-fried jasmine rice with beef, egg and vegetables",                         ["gluten-free","dairy-free","VO","halal"]),
                ("Mongolian Beef and Rice",      "Tender beef strips in a savory Mongolian sauce over steamed rice",             ["halal"]),
                ("Sweet and Sour Chicken",       "Crispy chicken pieces in a tangy sweet and sour sauce over rice",              ["gluten-free","dairy-free","halal"]),
                ("Chinese Honey Soy Noodles",   "Wok-fried noodles in a honey soy glaze with Asian greens",                    ["dairy-free","halal"]),
            ]
        },
        "cat-4": {  # Burrito Kitchen — $15/item, $50 delivery
            "price": 15.0,
            "items": [
                ("Breakfast Tacos",          "Scrambled eggs, cheese, salsa and hot sauce in soft corn tortillas",              ["nut-free","VO","halal"]),
                ("Caesar Salad",             "Crisp romaine, parmesan, croutons and Caesar dressing",                          ["gluten-free","dairy-free","nut-free","VO","halal"]),
                ("Cali Burrito",             "Loaded burrito with rice, beans, cheese, guac, sour cream and salsa",            ["halal"]),
                ("Grilled Chicken Burrito",  "Seasoned grilled chicken, rice, beans, cheese and fresh salsa in a flour tortilla",["halal"]),
                ("Pulled pork burrito bowl", "Slow-cooked pulled pork, rice, black beans, corn salsa and guacamole",           ["gluten-free","nut-free","VO"]),
                ("Nachos",                   "Corn tortilla chips loaded with cheese, jalapeños, salsa and sour cream",         ["gluten-free","VO","halal"]),
                ("Nacho Fries",              "Crispy fries topped with cheese, jalapeños and house salsa",                     ["gluten-free","VO","halal"]),
                ("Chicken Quesadilla",       "Grilled flour tortilla filled with seasoned chicken, cheese and peppers",        ["halal"]),
                ("Chicken Enchilada",        "Corn tortillas filled with chicken in a smoky red sauce, baked with cheese",     ["gluten-free","dairy-free","halal"]),
                ("Crispy Chicken Taco",      "Battered crispy chicken with slaw and chipotle sauce in a corn tortilla",        ["halal"]),
            ]
        },
    }

    for caterer_id in MENUS:
        db.query(MenuItem).filter(MenuItem.caterer_id == caterer_id).delete()
    db.commit()

    counter = 1
    for caterer_id, menu in MENUS.items():
        for item_tuple in menu["items"]:
            name, desc, tags = item_tuple[0], item_tuple[1], item_tuple[2]
            db.add(MenuItem(
                id=f"mi-{counter:03d}",
                caterer_id=caterer_id,
                name=name,
                description=desc,
                dietary_tags=tags,
                contains=[],
                estimated_cost=menu["price"],
                available=True,
            ))
            counter += 1
            results["menu_items"] += 1
    db.commit()

    # ── 2. Seed absences ────────────────────────────────────────────────────
    # school_id → (session_day, session_id) for the PDF-referenced session
    SCHOOL_SESSION = {
        "sch-6": ("Tuesday",   "ses-01"),  # LAKE
        "sch-3": ("Tuesday",   "ses-02"),  # PARK
        "sch-5": ("Thursday",  "ses-04"),  # South School
        "sch-2": ("Tuesday",   "ses-06"),  # WEST
        "sch-4": ("Monday",    "ses-08"),  # North School
        "sch-1": ("Wednesday", "ses-11"),  # Hill School
    }
    ABSENCE_DATA = [
        ("Student 003",      "sch-6"),
        ("Student 030",    "sch-3"),
        ("Student 032",    "sch-3"),
        ("Student 089",      "sch-5"),
        ("Student 130",  "sch-2"),
        ("Student 138",     "sch-2"),
        ("Student 154","sch-2"),
        ("Student 208",      "sch-4"),
        ("Student 147",    "sch-4"),
        ("Student 300",      "sch-1"),
    ]

    db.query(Absence).filter(Absence.id.like("abs-seed-%")).delete(synchronize_session=False)
    db.commit()

    for idx, (student_name, school_id) in enumerate(ABSENCE_DATA, 1):
        student = db.query(Student).filter(
            Student.name.ilike(student_name),
            Student.school_id == school_id
        ).first()
        if not student:
            results["errors"].append(f"Student not found: {student_name} ({school_id})")
            continue
        session_day, session_id = SCHOOL_SESSION[school_id]
        session = db.query(DBSession).filter(DBSession.id == session_id).first()
        if not session:
            results["errors"].append(f"Session not found: {session_id}")
            continue
        abs_date = upcoming_date(session_day)
        db.add(Absence(
            id=f"abs-seed-{idx:03d}",
            student_id=student.id,
            session_id=session.id,
            date=abs_date,
            reason="Recorded absence",
        ))
        results["absences"] += 1
    db.commit()

    # ── 3. Seed exclusions ──────────────────────────────────────────────────
    EXCLUSION_DATA = [
        ("sch-2", "Monday",    "All",   "Open Day"),                  # WEST Mon
        ("sch-4", "Tuesday",   "All",   "Parent Teacher Interviews"), # North School Tue
        ("sch-1", "Wednesday", "10,12", "School Camp"),               # Hill School Wed — Yr 10+12
    ]

    db.query(Exclusion).filter(Exclusion.id.like("excl-seed-%")).delete(synchronize_session=False)
    db.commit()

    for idx, (school_id, day, affected, reason) in enumerate(EXCLUSION_DATA, 1):
        db.add(Exclusion(
            id=f"excl-seed-{idx:03d}",
            school_id=school_id,
            date=upcoming_date(day),
            reason=reason,
            affected_year_levels=affected,
        ))
        results["exclusions"] += 1
    db.commit()

    return {"success": True, "seeded": results}


if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8000)
