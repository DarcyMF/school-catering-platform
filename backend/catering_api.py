"""
Catering Admin API — no-auth adapter for MCP usage.

Thin wrapper around the existing database models, exposing every admin
dashboard feature without the authentication layer so the MCP server
can call these functions directly (in-process) without going over HTTP.

Run standalone:
  python -m uvicorn backend.catering_api:app --port 8002 --reload
"""

from fastapi import FastAPI, HTTPException, Depends
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy.orm import Session
from typing import Optional, List, Any
from datetime import datetime, timedelta
import json, os

from dotenv import load_dotenv
load_dotenv()

try:
    from .database import get_db, SessionLocal
    from .database import (
        School, Student, Caterer, MenuItem,
        Session as DBSession, OnsiteManager, Order, OrderItem,
        Attendance, Exclusion, Absence, MealRating, MealRequest,
        StudentFeedback, WeeklyMenuConfig, CatererRequest,
        EmailTemplate, CatererOutreach, IncomingEmail,
    )
    from .order_generator import distribute_students_to_items, generate_order_summary, menu_item_meets_restrictions
    from .main import (
        session_delivery_time, session_delivery_instructions,
        serialize_order, call_ai, _get_ai_key, send_email, log_email,
        format_meal_order_email, next_order_week_start,
        _week_start_for_date, _student_absent_for_request,
    )
except ImportError:
    from database import get_db, SessionLocal
    from database import (
        School, Student, Caterer, MenuItem,
        Session as DBSession, OnsiteManager, Order, OrderItem,
        Attendance, Exclusion, Absence, MealRating, MealRequest,
        StudentFeedback, WeeklyMenuConfig, CatererRequest,
        EmailTemplate, CatererOutreach, IncomingEmail,
    )
    from order_generator import distribute_students_to_items, generate_order_summary, menu_item_meets_restrictions
    from main import (
        session_delivery_time, session_delivery_instructions,
        serialize_order, call_ai, _get_ai_key, send_email, log_email,
        format_meal_order_email, next_order_week_start,
        _week_start_for_date, _student_absent_for_request,
    )

app = FastAPI(
    title="Catering Admin API (MCP Adapter)",
    version="1.0",
    description="No-auth REST API for the Catering admin dashboard. For use by the MCP server.",
)
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])


# ── Schools ───────────────────────────────────────────────────────────────────

@app.get("/schools")
def list_schools(db: Session = Depends(get_db)):
    return [
        {
            "id": s.id, "name": s.name, "address": s.address or "",
            "suburb": s.suburb or "", "state": s.state or "QLD",
            "postcode": s.postcode or "", "contactName": s.contact_name or "",
            "contactEmail": s.contact_email or "", "contactPhone": s.contact_phone or "",
            "notes": s.notes or "", "latitude": s.latitude, "longitude": s.longitude,
            "isActive": s.is_active,
        }
        for s in db.query(School).filter(School.is_active == True).all()
    ]


@app.get("/schools/{school_id}")
def get_school(school_id: str, db: Session = Depends(get_db)):
    s = db.query(School).filter(School.id == school_id).first()
    if not s:
        raise HTTPException(404, "School not found")
    students = db.query(Student).filter(Student.school_id == school_id, Student.is_active == True).all()
    sessions = db.query(DBSession).filter(DBSession.school_id == school_id, DBSession.is_active == True).all()
    return {
        "id": s.id, "name": s.name, "address": s.address or "",
        "suburb": s.suburb or "", "state": s.state or "QLD",
        "postcode": s.postcode or "", "contactName": s.contact_name or "",
        "contactEmail": s.contact_email or "", "contactPhone": s.contact_phone or "",
        "notes": s.notes or "", "latitude": s.latitude, "longitude": s.longitude,
        "studentCount": len(students),
        "sessions": [{"id": se.id, "dayOfWeek": se.day_of_week, "startTime": se.start_time} for se in sessions],
    }


@app.post("/schools")
def create_school(data: dict, db: Session = Depends(get_db)):
    import uuid
    name = (data.get("name") or "").strip()
    if not name:
        raise HTTPException(400, "School name is required")
    if db.query(School).filter(School.name.ilike(name), School.is_active == True).first():
        raise HTTPException(409, "School already exists")
    s = School(
        id=str(uuid.uuid4()), name=name,
        address=data.get("address", ""), suburb=data.get("suburb", ""),
        state=data.get("state", "QLD"), postcode=data.get("postcode", ""),
        contact_name=data.get("contactName", ""), contact_email=data.get("contactEmail", ""),
        contact_phone=data.get("contactPhone", ""), notes=data.get("notes", ""),
    )
    db.add(s)
    db.commit()
    db.refresh(s)
    return {"id": s.id, "name": s.name}


@app.patch("/schools/{school_id}")
def update_school(school_id: str, data: dict, db: Session = Depends(get_db)):
    s = db.query(School).filter(School.id == school_id).first()
    if not s:
        raise HTTPException(404, "School not found")
    for field in ["name", "address", "suburb", "state", "postcode", "notes"]:
        if field in data:
            setattr(s, field, data[field])
    if "contactName" in data:
        s.contact_name = data["contactName"]
    if "contactEmail" in data:
        s.contact_email = data["contactEmail"]
    if "contactPhone" in data:
        s.contact_phone = data["contactPhone"]
    db.commit()
    return {"id": s.id, "name": s.name}


# ── Students ──────────────────────────────────────────────────────────────────

@app.get("/students")
def list_students(school_id: Optional[str] = None, db: Session = Depends(get_db)):
    q = db.query(Student).filter(Student.is_active == True)
    if school_id:
        q = q.filter(Student.school_id == school_id)
    return [
        {
            "id": s.id, "name": s.name, "schoolId": s.school_id,
            "school": s.school.name if s.school else None,
            "yearLevel": s.year_level,
            "dietaryRestrictions": s.dietary_restrictions or [],
            "tastePreferences": s.taste_preferences or [],
            "notes": s.notes or "",
            "parentName": s.parent_name or "", "parentEmail": s.parent_email or "",
            "parentPhone": s.parent_phone or "", "studentEmail": s.student_email or "",
            "sessions": [{"id": se.id, "dayOfWeek": se.day_of_week} for se in s.sessions],
        }
        for s in q.all()
    ]


@app.get("/students/{student_id}")
def get_student(student_id: str, db: Session = Depends(get_db)):
    s = db.query(Student).filter(Student.id == student_id).first()
    if not s:
        raise HTTPException(404, "Student not found")
    return {
        "id": s.id, "name": s.name, "schoolId": s.school_id,
        "school": s.school.name if s.school else None,
        "yearLevel": s.year_level,
        "dietaryRestrictions": s.dietary_restrictions or [],
        "tastePreferences": s.taste_preferences or [],
        "notes": s.notes or "",
        "parentName": s.parent_name or "", "parentEmail": s.parent_email or "",
        "parentPhone": s.parent_phone or "", "studentEmail": s.student_email or "",
        "sessions": [{"id": se.id, "dayOfWeek": se.day_of_week, "school": se.school.name if se.school else None} for se in s.sessions],
    }


@app.post("/students")
def create_student(data: dict, db: Session = Depends(get_db)):
    import uuid
    name = (data.get("name") or "").strip()
    school_id = data.get("schoolId") or data.get("school_id")
    if not name:
        raise HTTPException(400, "Student name required")
    if not school_id or not db.query(School).filter(School.id == school_id).first():
        raise HTTPException(400, "Valid schoolId required")
    s = Student(
        id=str(uuid.uuid4()), name=name, school_id=school_id,
        year_level=data.get("yearLevel"), dietary_restrictions=data.get("dietaryRestrictions", []),
        taste_preferences=data.get("tastePreferences", []), notes=data.get("notes", ""),
        parent_name=data.get("parentName", ""), parent_email=data.get("parentEmail", ""),
        parent_phone=data.get("parentPhone", ""), student_email=data.get("studentEmail", ""),
    )
    db.add(s)
    if data.get("sessionIds"):
        sessions = db.query(DBSession).filter(DBSession.id.in_(data["sessionIds"])).all()
        s.sessions = sessions
    db.commit()
    db.refresh(s)
    return {"id": s.id, "name": s.name}


@app.patch("/students/{student_id}")
def update_student(student_id: str, data: dict, db: Session = Depends(get_db)):
    s = db.query(Student).filter(Student.id == student_id).first()
    if not s:
        raise HTTPException(404, "Student not found")
    for field, attr in [
        ("yearLevel", "year_level"), ("notes", "notes"),
        ("parentName", "parent_name"), ("parentEmail", "parent_email"),
        ("parentPhone", "parent_phone"), ("studentEmail", "student_email"),
    ]:
        if field in data:
            setattr(s, attr, data[field])
    if "dietaryRestrictions" in data:
        s.dietary_restrictions = data["dietaryRestrictions"]
    if "tastePreferences" in data:
        s.taste_preferences = data["tastePreferences"]
    if "sessionIds" in data:
        sessions = db.query(DBSession).filter(DBSession.id.in_(data["sessionIds"])).all()
        s.sessions = sessions
    db.commit()
    return {"id": s.id, "name": s.name}


@app.get("/students/{student_id}/week-status")
def get_student_week_status(student_id: str, db: Session = Depends(get_db)):
    from datetime import date as date_cls
    student = db.query(Student).filter(Student.id == student_id).first()
    if not student:
        raise HTTPException(404, "Student not found")
    sessions_list = student.sessions
    if not sessions_list:
        return {"status": "no_session", "message": "Not enrolled in any session."}
    session = next((s for s in sessions_list if getattr(s, "status", "active") == "active"), sessions_list[0])
    today = date_cls.today()
    day_map = {"Monday": 0, "Tuesday": 1, "Wednesday": 2, "Thursday": 3, "Friday": 4}
    session_dow = day_map.get(session.day_of_week, 0)
    today_dow = today.weekday()
    diff = (session_dow - today_dow + 7) % 7
    if diff == 0:
        diff = 7
    if today_dow >= 3:
        diff += 7
    session_date = (today + timedelta(days=diff)).strftime("%Y-%m-%d")
    absence = db.query(Absence).filter(
        Absence.student_id == student_id,
        Absence.session_id == session.id,
        Absence.date == session_date,
    ).first()
    if absence:
        return {"status": "absent", "sessionDate": session_date, "sessionId": session.id}
    return {"status": "active", "sessionDate": session_date, "sessionId": session.id}


# ── Caterers ──────────────────────────────────────────────────────────────────

@app.get("/caterers")
def list_caterers(db: Session = Depends(get_db)):
    return [
        {
            "id": c.id, "name": c.name, "email": c.email or "",
            "phone": c.phone or "", "contactPerson": c.contact_person or "",
            "address": c.address or "", "notes": c.notes or "",
            "qualityRating": c.quality_rating, "costPerItem": c.cost_per_item or 0.0,
            "deliveryCost": c.delivery_cost or 0.0,
            "minimumOrderQuantity": c.minimum_order_quantity or 0,
            "menuItems": [
                {
                    "id": m.id, "name": m.name, "description": m.description or "",
                    "dietaryTags": m.dietary_tags or [], "contains": m.contains or [],
                    "estimatedCost": m.estimated_cost, "available": m.available,
                }
                for m in c.menu_items
            ],
        }
        for c in db.query(Caterer).filter(Caterer.is_active == True).all()
    ]


@app.post("/caterers")
def create_caterer(data: dict, db: Session = Depends(get_db)):
    import uuid
    name = (data.get("name") or "").strip()
    if not name:
        raise HTTPException(400, "Caterer name required")
    if db.query(Caterer).filter(Caterer.name.ilike(name), Caterer.is_active == True).first():
        raise HTTPException(409, "Caterer already exists")
    c = Caterer(
        id=str(uuid.uuid4()), name=name,
        email=data.get("email", ""), phone=data.get("phone", ""),
        contact_person=data.get("contactPerson", ""), address=data.get("address", ""),
        notes=data.get("notes", ""), quality_rating=data.get("qualityRating", 0),
        cost_per_item=float(data.get("costPerItem") or 0),
        delivery_cost=float(data.get("deliveryCost") or 0),
        minimum_order_quantity=int(data.get("minimumOrderQuantity") or 0),
    )
    db.add(c)
    db.commit()
    db.refresh(c)
    return {"id": c.id, "name": c.name}


@app.patch("/caterers/{caterer_id}")
def update_caterer(caterer_id: str, data: dict, db: Session = Depends(get_db)):
    c = db.query(Caterer).filter(Caterer.id == caterer_id).first()
    if not c:
        raise HTTPException(404, "Caterer not found")
    for field, attr in [
        ("email", "email"), ("phone", "phone"), ("address", "address"), ("notes", "notes"),
        ("contactPerson", "contact_person"), ("qualityRating", "quality_rating"),
    ]:
        if field in data:
            setattr(c, attr, data[field])
    if "costPerItem" in data:
        c.cost_per_item = float(data["costPerItem"] or 0)
    if "deliveryCost" in data:
        c.delivery_cost = float(data["deliveryCost"] or 0)
    if "minimumOrderQuantity" in data:
        c.minimum_order_quantity = int(data["minimumOrderQuantity"] or 0)
    db.commit()
    return {"id": c.id, "name": c.name}


@app.post("/menu-items")
def create_menu_item(data: dict, db: Session = Depends(get_db)):
    import uuid
    caterer_id = data.get("catererId") or data.get("caterer_id")
    name = (data.get("name") or "").strip()
    if not caterer_id or not db.query(Caterer).filter(Caterer.id == caterer_id).first():
        raise HTTPException(400, "Valid catererId required")
    if not name:
        raise HTTPException(400, "Menu item name required")
    m = MenuItem(
        id=str(uuid.uuid4()), caterer_id=caterer_id, name=name,
        description=data.get("description", ""),
        dietary_tags=data.get("dietaryTags") or data.get("dietary_tags") or [],
        contains=data.get("contains", []),
        estimated_cost=float(data.get("estimatedCost") or data.get("estimated_cost") or 10),
        available=bool(data.get("available", True)),
    )
    db.add(m)
    db.commit()
    db.refresh(m)
    return {"id": m.id, "name": m.name, "catererId": m.caterer_id}


@app.patch("/menu-items/{item_id}")
def update_menu_item(item_id: str, data: dict, db: Session = Depends(get_db)):
    m = db.query(MenuItem).filter(MenuItem.id == item_id).first()
    if not m:
        raise HTTPException(404, "Menu item not found")
    for field, attr in [("name", "name"), ("description", "description")]:
        if field in data:
            setattr(m, attr, data[field])
    if "dietaryTags" in data:
        m.dietary_tags = data["dietaryTags"]
    if "contains" in data:
        m.contains = data["contains"]
    if "estimatedCost" in data:
        m.estimated_cost = float(data["estimatedCost"])
    if "available" in data:
        m.available = bool(data["available"])
    db.commit()
    return {"id": m.id, "name": m.name}


@app.delete("/menu-items/{item_id}")
def delete_menu_item(item_id: str, db: Session = Depends(get_db)):
    m = db.query(MenuItem).filter(MenuItem.id == item_id).first()
    if not m:
        raise HTTPException(404, "Menu item not found")
    m.available = False
    db.commit()
    return {"ok": True}


# ── Sessions ──────────────────────────────────────────────────────────────────

@app.get("/sessions")
def list_sessions(school_id: Optional[str] = None, db: Session = Depends(get_db)):
    q = db.query(DBSession).filter(DBSession.is_active == True)
    if school_id:
        q = q.filter(DBSession.school_id == school_id)
    return [
        {
            "id": s.id, "schoolId": s.school_id,
            "school": s.school.name if s.school else None,
            "dayOfWeek": s.day_of_week, "startTime": s.start_time, "endTime": s.end_time,
            "dinnerBreakTime": s.dinner_break_time,
            "deliveryTime": session_delivery_time(s),
            "deliveryInstructions": session_delivery_instructions(s),
            "building": s.building or "", "room": s.room or "",
            "catererId": s.caterer_id or "",
            "caterer": s.caterer.name if s.caterer else None,
            "studentCount": len(s.students),
        }
        for s in q.all()
    ]


@app.get("/sessions/workflow")
def get_sessions_workflow(db: Session = Depends(get_db)):
    from datetime import date as date_cls
    today = date_cls.today()
    week_start = today - timedelta(days=today.weekday())
    week_start_str = week_start.strftime("%Y-%m-%d")
    day_map = {"Monday": 0, "Tuesday": 1, "Wednesday": 2, "Thursday": 3, "Friday": 4, "Saturday": 5, "Sunday": 6}
    sessions = db.query(DBSession).filter(DBSession.is_active == True).all()
    result = []
    for s in sessions:
        session_date = (week_start + timedelta(days=day_map.get(s.day_of_week, 0))).strftime("%Y-%m-%d")
        absent_ids = {a.student_id for a in db.query(Absence).filter(
            Absence.session_id == s.id, Absence.date == session_date
        ).all()}
        active_student_count = len([st for st in s.students if st.id not in absent_ids])
        meal_count = db.query(MealRequest).filter(
            MealRequest.session_id == s.id,
            MealRequest.week_start_date == week_start_str,
        ).count()
        minimum = (s.caterer.minimum_order_quantity or 0) if s.caterer else 0
        if not s.caterer_id:
            workflow_status = "unassigned"
        elif minimum > 0 and meal_count > 0 and meal_count < minimum:
            workflow_status = "shortfall"
        else:
            workflow_status = "active"
        session_dow = day_map.get(s.day_of_week, 0)
        today_dow = today.weekday()
        diff = (session_dow - today_dow + 7) % 7
        days_until = diff if diff > 0 else 7
        result.append({
            "id": s.id, "school": s.school.name if s.school else None,
            "schoolId": s.school_id, "dayOfWeek": s.day_of_week,
            "startTime": s.start_time, "endTime": s.end_time,
            "deliveryTime": session_delivery_time(s),
            "studentCount": active_student_count, "absentCount": len(absent_ids),
            "daysUntilSession": days_until,
            "catererId": s.caterer_id, "catererName": s.caterer.name if s.caterer else None,
            "currentWeekMeals": meal_count, "workflowStatus": workflow_status,
            "minimumRequired": minimum,
            "students": [{"id": st.id, "name": st.name} for st in s.students if st.is_active],
        })
    STATUS_PRIORITY = {"unassigned": 0, "shortfall": 1, "active": 2}
    result.sort(key=lambda x: STATUS_PRIORITY.get(x["workflowStatus"], 3))
    return {"sessions": result}


@app.post("/sessions")
def create_session(data: dict, db: Session = Depends(get_db)):
    import uuid
    school_id = data.get("schoolId") or data.get("school_id")
    if not school_id or not db.query(School).filter(School.id == school_id).first():
        raise HTTPException(400, "Valid schoolId required")
    s = DBSession(
        id=str(uuid.uuid4()), school_id=school_id,
        caterer_id=data.get("catererId") or data.get("caterer_id"),
        day_of_week=data.get("dayOfWeek") or data.get("day_of_week"),
        start_time=data.get("startTime") or data.get("start_time"),
        end_time=data.get("endTime") or data.get("end_time"),
        dinner_break_time=data.get("dinnerBreakTime", "16:15"),
        delivery_time=data.get("deliveryTime") or "16:45",
        delivery_instructions=data.get("deliveryInstructions"),
        building=data.get("building", ""), room=data.get("room", ""),
        manager_id=data.get("managerId"),
    )
    db.add(s)
    db.commit()
    db.refresh(s)
    return {"id": s.id, "schoolId": s.school_id, "dayOfWeek": s.day_of_week}


@app.patch("/sessions/{session_id}")
def update_session(session_id: str, data: dict, db: Session = Depends(get_db)):
    s = db.query(DBSession).filter(DBSession.id == session_id).first()
    if not s:
        raise HTTPException(404, "Session not found")
    for field, attr in [
        ("catererId", "caterer_id"), ("managerId", "manager_id"),
        ("dayOfWeek", "day_of_week"), ("startTime", "start_time"), ("endTime", "end_time"),
        ("dinnerBreakTime", "dinner_break_time"), ("deliveryTime", "delivery_time"),
        ("deliveryInstructions", "delivery_instructions"),
        ("building", "building"), ("room", "room"),
    ]:
        if field in data:
            setattr(s, attr, data[field] or None)
    db.commit()
    return {"id": session_id, "status": "updated"}


@app.get("/sessions/{session_id}/menu")
def get_session_menu(session_id: str, db: Session = Depends(get_db)):
    s = db.query(DBSession).filter(DBSession.id == session_id).first()
    if not s:
        raise HTTPException(404, "Session not found")
    if not s.caterer_id:
        return {"sessionId": session_id, "catererName": None, "menuItems": []}
    items = db.query(MenuItem).filter(MenuItem.caterer_id == s.caterer_id, MenuItem.available == True).all()
    return {
        "sessionId": session_id, "catererId": s.caterer_id,
        "catererName": s.caterer.name if s.caterer else None,
        "menuItems": [
            {"id": m.id, "name": m.name, "description": m.description or "",
             "dietaryTags": m.dietary_tags or [], "estimatedCost": m.estimated_cost}
            for m in items
        ],
    }


# ── Onsite Managers ───────────────────────────────────────────────────────────

@app.get("/onsite-managers")
def list_onsite_managers(db: Session = Depends(get_db)):
    return [
        {
            "id": m.id, "name": m.name, "phone": m.phone or "",
            "email": m.email or "", "schoolId": m.school_id or "",
            "school": m.school.name if m.school else None,
            "defaultDayOfWeek": m.default_day_of_week or "Monday",
        }
        for m in db.query(OnsiteManager).filter(OnsiteManager.is_active == True).all()
    ]


# ── Exclusions ────────────────────────────────────────────────────────────────

@app.get("/exclusions")
def list_exclusions(school_id: Optional[str] = None, db: Session = Depends(get_db)):
    q = db.query(Exclusion)
    if school_id:
        q = q.filter(Exclusion.school_id == school_id)
    return [
        {
            "id": e.id, "schoolId": e.school_id or "",
            "school": e.school.name if hasattr(e, "school") and e.school else "",
            "date": e.date or "", "reason": e.reason or "",
            "affectedYearLevels": e.affected_year_levels or "All",
        }
        for e in q.all()
    ]


@app.post("/exclusions")
def create_exclusion(data: dict, db: Session = Depends(get_db)):
    import uuid
    e = Exclusion(
        id=str(uuid.uuid4()),
        school_id=data.get("schoolId") or data.get("school_id"),
        date=data.get("date", ""),
        reason=data.get("reason", ""),
        affected_year_levels=data.get("affectedYearLevels", "All"),
    )
    db.add(e)
    db.commit()
    db.refresh(e)
    return {"id": e.id}


# ── Absences ──────────────────────────────────────────────────────────────────

@app.get("/absences")
def list_absences(student_id: Optional[str] = None, session_id: Optional[str] = None, db: Session = Depends(get_db)):
    q = db.query(Absence)
    if student_id:
        q = q.filter(Absence.student_id == student_id)
    if session_id:
        q = q.filter(Absence.session_id == session_id)
    return [
        {
            "id": a.id, "studentId": a.student_id, "sessionId": a.session_id,
            "date": a.date or "", "reason": a.reason or "",
        }
        for a in q.order_by(Absence.date.desc()).all()
    ]


@app.post("/absences")
def create_absence(data: dict, db: Session = Depends(get_db)):
    import uuid
    student_id = data.get("studentId") or data.get("student_id")
    session_id = data.get("sessionId") or data.get("session_id")
    date = data.get("date")
    if not student_id or not session_id or not date:
        raise HTTPException(400, "studentId, sessionId, date required")
    existing = db.query(Absence).filter(
        Absence.student_id == student_id, Absence.session_id == session_id, Absence.date == date
    ).first()
    if existing:
        existing.reason = data.get("reason", existing.reason)
        db.commit()
        return {"id": existing.id, "existing": True}
    a = Absence(
        id=f"abs-{uuid.uuid4().hex[:8]}",
        student_id=student_id, session_id=session_id,
        date=date, reason=data.get("reason", "Recorded absence"),
    )
    db.add(a)
    week_start = _week_start_for_date(date)
    for req in db.query(MealRequest).filter(
        MealRequest.student_id == student_id, MealRequest.session_id == session_id,
        MealRequest.week_start_date == week_start,
        MealRequest.status.in_(["pending", "approved", "selected"]),
    ).all():
        req.status = "denied"
        req.updated_at = datetime.utcnow()
    db.commit()
    return {"id": a.id}


@app.delete("/absences/{absence_id}")
def delete_absence(absence_id: str, db: Session = Depends(get_db)):
    a = db.query(Absence).filter(Absence.id == absence_id).first()
    if not a:
        raise HTTPException(404, "Absence not found")
    db.delete(a)
    db.commit()
    return {"ok": True}


# ── Orders ────────────────────────────────────────────────────────────────────

@app.get("/orders")
def list_orders(week_start_date: Optional[str] = None, session_id: Optional[str] = None, db: Session = Depends(get_db)):
    q = db.query(Order)
    if week_start_date:
        q = q.filter(Order.week_start_date == week_start_date)
    if session_id:
        q = q.filter(Order.session_id == session_id)
    return [
        {
            "id": o.id, "sessionId": o.session_id, "catererId": o.caterer_id,
            "caterer": o.caterer.name if o.caterer else None,
            "school": o.session.school.name if o.session and o.session.school else None,
            "weekStartDate": o.week_start_date, "status": o.status,
            "totalMeals": o.total_meals, "totalCost": o.total_cost,
            "createdAt": o.created_at.isoformat() if o.created_at else "",
            "sentAt": o.sent_at.isoformat() if o.sent_at else None,
            "arrivedAt": o.arrived_at.isoformat() if o.arrived_at else None,
            "deliveryIssues": o.delivery_issues or {},
            "managerNotes": o.manager_notes or "",
        }
        for o in q.order_by(Order.created_at.desc()).all()
    ]


@app.post("/orders/generate")
def generate_order(data: dict, db: Session = Depends(get_db)):
    import uuid
    session_id = data.get("sessionId") or data.get("session_id")
    week_start = data.get("weekStartDate") or data.get("week_start_date")
    if not session_id or not week_start:
        raise HTTPException(400, "sessionId and weekStartDate required")
    session = db.query(DBSession).filter(DBSession.id == session_id).first()
    if not session:
        raise HTTPException(404, "Session not found")
    existing = db.query(Order).filter(Order.session_id == session_id, Order.week_start_date == week_start).first()
    if existing:
        return serialize_order(existing)
    students = session.students
    caterer = session.caterer
    if not students:
        raise HTTPException(400, "No students enrolled")
    if not caterer:
        raise HTTPException(400, "No caterer assigned")
    menu_items = db.query(MenuItem).filter(MenuItem.caterer_id == caterer.id, MenuItem.available == True).all()
    if not menu_items:
        raise HTTPException(400, "Caterer has no available menu items")
    student_dicts = [{"id": s.id, "name": s.name, "year_level": s.year_level, "dietary_restrictions": s.dietary_restrictions or [], "taste_preferences": s.taste_preferences or []} for s in students]
    menu_item_dicts = [{"id": m.id, "name": m.name, "description": m.description or "", "dietary_tags": m.dietary_tags or [], "contains": m.contains or [], "estimated_cost": m.estimated_cost} for m in menu_items]
    selections = db.query(MealRequest).filter(MealRequest.session_id == session_id, MealRequest.week_start_date == week_start, MealRequest.status.in_(["pending", "approved", "selected"])).all()
    student_selections = {s.student_id: s.requested_menu_item_id for s in selections}
    order_item_dicts = distribute_students_to_items(student_dicts, menu_item_dicts, session_id, week_start, student_selections)
    summary = generate_order_summary(order_item_dicts)
    order = Order(
        id=str(uuid.uuid4()), session_id=session_id, caterer_id=caterer.id,
        week_start_date=week_start, status="draft",
        delivery_notes=session_delivery_instructions(session),
        total_meals=summary["total_meals"], total_cost=summary["total_cost"],
    )
    db.add(order)
    db.commit()
    db.refresh(order)
    for item_dict in order_item_dicts:
        db.add(OrderItem(
            id=item_dict["id"], order_id=order.id,
            menu_item_id=item_dict["menu_item_id"], student_id=item_dict["student_id"],
            quantity=item_dict["quantity"], unit_price=item_dict["unit_price"],
            dietary_tags=item_dict.get("dietary_tags", []), notes=item_dict.get("notes", ""),
        ))
    db.commit()
    return serialize_order(order)


@app.patch("/orders/{order_id}/status")
def update_order_status(order_id: str, data: dict, db: Session = Depends(get_db)):
    order = db.query(Order).filter(Order.id == order_id).first()
    if not order:
        raise HTTPException(404, "Order not found")
    new_status = data.get("status")
    valid = ["draft", "generated", "sent", "confirmed", "preparing", "out_for_delivery", "arrived", "delivered", "completed", "cancelled"]
    if new_status not in valid:
        raise HTTPException(400, f"Invalid status. Must be one of: {valid}")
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
    return {"id": order.id, "status": order.status}


@app.post("/orders/{order_id}/confirm-delivery")
def confirm_delivery(order_id: str, data: dict, db: Session = Depends(get_db)):
    order = db.query(Order).filter(Order.id == order_id).first()
    if not order:
        raise HTTPException(404, "Order not found")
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
    return {"id": order.id, "status": order.status}


@app.post("/orders/{order_id}/send-email")
def send_order_email_to_caterer(order_id: str, db: Session = Depends(get_db)):
    order = db.query(Order).filter(Order.id == order_id).first()
    if not order:
        raise HTTPException(404, "Order not found")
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
        items=item_counts, delivery_time=session_delivery_time(sess),
        manager_name=mgr.name if mgr else "On-site Manager",
        manager_phone=mgr.phone if mgr else "",
        dietary_notes=dietary_counts,
        week_label=order.week_start_date or "",
        school_address=(getattr(school, "formatted_address", None) or school.address or "") if school else "",
        entry_point=session_delivery_instructions(sess) if sess else "",
    )
    caterer_email = (cat.email or "").strip() if cat else ""
    subject = f"Catering Order – Catering – {school.name if school else 'School'} – Week {order.week_start_date or ''}"
    sent = False
    if caterer_email:
        sent = send_email(caterer_email, subject, body)
        if sent:
            log_email(caterer_email, subject, body, "sent")
            order.status = "sent"
            order.sent_at = datetime.utcnow()
            db.commit()
    return {"sent": sent, "catererEmail": caterer_email, "subject": subject, "preview": body[:500]}


# ── Meal Requests ─────────────────────────────────────────────────────────────

@app.get("/meal-requests")
def list_meal_requests(
    student_id: Optional[str] = None,
    session_id: Optional[str] = None,
    week_start_date: Optional[str] = None,
    status: Optional[str] = None,
    db: Session = Depends(get_db),
):
    q = db.query(MealRequest)
    if student_id:
        q = q.filter(MealRequest.student_id == student_id)
    if session_id:
        q = q.filter(MealRequest.session_id == session_id)
    if week_start_date:
        q = q.filter(MealRequest.week_start_date == week_start_date)
    if status:
        q = q.filter(MealRequest.status == status)
    return [
        {
            "id": r.id, "studentId": r.student_id,
            "studentName": r.student.name if r.student else "",
            "sessionId": r.session_id, "weekStartDate": r.week_start_date,
            "requestedMenuItemId": r.requested_menu_item_id,
            "menuItemName": r.menu_item.name if r.menu_item else "",
            "status": r.status, "reason": r.reason or "",
            "createdAt": r.created_at.isoformat() if r.created_at else "",
        }
        for r in q.order_by(MealRequest.created_at.desc()).all()
    ]


@app.post("/meal-requests")
def create_meal_request(data: dict, db: Session = Depends(get_db)):
    import uuid
    student_id = data.get("studentId")
    session_id = data.get("sessionId")
    week_start = data.get("weekStartDate")
    absence = _student_absent_for_request(db, student_id, session_id, week_start)
    if absence:
        raise HTTPException(400, "Student is marked absent for this session")
    existing = db.query(MealRequest).filter(
        MealRequest.student_id == student_id, MealRequest.session_id == session_id,
        MealRequest.week_start_date == week_start, MealRequest.status.in_(["pending", "approved"]),
    ).first()
    if existing:
        raise HTTPException(400, "Active request already exists")
    r = MealRequest(
        id=f"mreq-{uuid.uuid4().hex[:8]}",
        student_id=student_id, session_id=session_id, week_start_date=week_start,
        requested_menu_item_id=data.get("requestedMenuItemId"),
        status="pending", reason=data.get("reason"),
    )
    db.add(r)
    db.commit()
    db.refresh(r)
    return {"id": r.id, "status": r.status}


@app.patch("/meal-requests/{request_id}/status")
def update_meal_request_status(request_id: str, data: dict, db: Session = Depends(get_db)):
    r = db.query(MealRequest).filter(MealRequest.id == request_id).first()
    if not r:
        raise HTTPException(404, "Meal request not found")
    r.status = data.get("status", r.status)
    r.updated_at = datetime.utcnow()
    db.commit()
    return {"id": r.id, "status": r.status}


@app.post("/meal-requests/approve-all")
def approve_all_requests(week_start_date: str, db: Session = Depends(get_db)):
    reqs = db.query(MealRequest).filter(
        MealRequest.week_start_date == week_start_date, MealRequest.status == "pending"
    ).all()
    for r in reqs:
        r.status = "approved"
        r.updated_at = datetime.utcnow()
    db.commit()
    return {"approved": len(reqs)}


# ── Student Selections ────────────────────────────────────────────────────────

@app.get("/student-selections")
def list_student_selections(
    student_id: Optional[str] = None,
    session_id: Optional[str] = None,
    week_start_date: Optional[str] = None,
    db: Session = Depends(get_db),
):
    q = db.query(MealRequest).filter(MealRequest.status.in_(["pending", "approved", "selected"]))
    if student_id:
        q = q.filter(MealRequest.student_id == student_id)
    if session_id:
        q = q.filter(MealRequest.session_id == session_id)
    if week_start_date:
        q = q.filter(MealRequest.week_start_date == week_start_date)
    return [
        {
            "id": r.id, "studentId": r.student_id,
            "studentName": r.student.name if r.student else "",
            "sessionId": r.session_id,
            "weekStartDate": r.week_start_date,
            "requestedMenuItemId": r.requested_menu_item_id,
            "menuItemName": r.menu_item.name if r.menu_item else "",
            "status": r.status,
        }
        for r in q.all()
    ]


@app.post("/student-selections")
def add_student_selection(data: dict, db: Session = Depends(get_db)):
    import uuid
    student_id = data.get("studentId")
    session_id = data.get("sessionId")
    week_start = data.get("weekStartDate")
    menu_item_id = data.get("requestedMenuItemId")
    absence = _student_absent_for_request(db, student_id, session_id, week_start)
    if absence:
        raise HTTPException(400, "Student is marked absent")
    existing = db.query(MealRequest).filter(
        MealRequest.student_id == student_id, MealRequest.session_id == session_id,
        MealRequest.week_start_date == week_start,
        MealRequest.status.in_(["pending", "approved", "selected"]),
    ).first()
    if existing:
        existing.requested_menu_item_id = menu_item_id
        existing.status = "selected"
        existing.updated_at = datetime.utcnow()
        db.commit()
        return {"id": existing.id, "status": existing.status}
    r = MealRequest(
        id=f"mreq-{uuid.uuid4().hex[:8]}", student_id=student_id,
        session_id=session_id, week_start_date=week_start,
        requested_menu_item_id=menu_item_id, status="selected",
        reason="Selected via MCP",
    )
    db.add(r)
    db.commit()
    db.refresh(r)
    return {"id": r.id, "status": r.status}


@app.delete("/student-selections/{selection_id}")
def delete_student_selection(selection_id: str, db: Session = Depends(get_db)):
    r = db.query(MealRequest).filter(MealRequest.id == selection_id).first()
    if not r:
        raise HTTPException(404, "Selection not found")
    db.delete(r)
    db.commit()
    return {"ok": True}


@app.post("/sessions/{session_id}/rollover-week")
def rollover_week(session_id: str, data: dict, db: Session = Depends(get_db)):
    import uuid, random
    week_start = data.get("weekStartDate") or data.get("week_start_date")
    if not week_start:
        raise HTTPException(400, "weekStartDate required")
    prev_week = (datetime.strptime(week_start, "%Y-%m-%d") - timedelta(days=7)).strftime("%Y-%m-%d")
    session = db.query(DBSession).filter(DBSession.id == session_id).first()
    if not session:
        raise HTTPException(404, "Session not found")
    existing = db.query(MealRequest).filter(
        MealRequest.session_id == session_id, MealRequest.week_start_date == week_start,
        MealRequest.status.in_(["pending", "approved", "selected"]),
    ).all()
    existing_student_ids = {r.student_id for r in existing}
    menu_items = db.query(MenuItem).filter(MenuItem.caterer_id == session.caterer_id, MenuItem.available == True).all()
    available_item_ids = {mi.id for mi in menu_items}
    rolled_over = 0
    for student in session.students:
        if student.id in existing_student_ids:
            continue
        prev_req = db.query(MealRequest).filter(
            MealRequest.student_id == student.id, MealRequest.session_id == session_id,
            MealRequest.week_start_date == prev_week, MealRequest.status.in_(["pending", "approved", "selected"]),
        ).first()
        menu_item_id = None
        if prev_req and prev_req.requested_menu_item_id in available_item_ids:
            menu_item_id = prev_req.requested_menu_item_id
        elif menu_items:
            compatible = [mi for mi in menu_items if menu_item_meets_restrictions(
                {"id": mi.id, "name": mi.name, "description": mi.description or "", "contains": mi.contains or [], "estimated_cost": mi.estimated_cost},
                student.dietary_restrictions or [],
            )]
            if compatible:
                menu_item_id = random.choice(compatible).id
        if menu_item_id:
            db.add(MealRequest(
                id=f"mreq-{uuid.uuid4().hex[:8]}", student_id=student.id,
                session_id=session_id, week_start_date=week_start,
                requested_menu_item_id=menu_item_id, status="pending",
                reason="Rolled over via MCP",
            ))
            rolled_over += 1
    db.commit()
    return {"rolledOver": rolled_over, "weekStart": week_start, "prevWeek": prev_week}


# ── Meal Ratings ──────────────────────────────────────────────────────────────

@app.get("/meal-ratings")
def list_meal_ratings(student_id: Optional[str] = None, db: Session = Depends(get_db)):
    q = db.query(MealRating)
    if student_id:
        q = q.filter(MealRating.student_id == student_id)
    return [
        {
            "id": r.id, "studentId": r.student_id, "sessionId": r.session_id,
            "menuItemId": r.menu_item_id,
            "menuItemName": r.menu_item.name if r.menu_item else "",
            "orderId": r.order_id, "date": r.date, "rating": r.rating,
            "feedback": r.feedback or "", "tags": r.tags or [],
        }
        for r in q.order_by(MealRating.created_at.desc()).all()
    ]


# ── Student Feedback ──────────────────────────────────────────────────────────

@app.get("/student-feedback")
def list_student_feedback(student_id: Optional[str] = None, db: Session = Depends(get_db)):
    q = db.query(StudentFeedback)
    if student_id:
        q = q.filter(StudentFeedback.student_id == student_id)
    return [
        {
            "id": f.id, "studentId": f.student_id,
            "studentName": f.student.name if f.student else "",
            "staffName": f.staff_name, "sessionId": f.session_id,
            "weekStartDate": f.week_start_date, "subject": f.subject,
            "effortGrade": f.effort_grade, "feedbackText": f.feedback_text or "",
        }
        for f in q.order_by(StudentFeedback.created_at.desc()).all()
    ]


@app.post("/student-feedback")
def create_student_feedback(data: dict, db: Session = Depends(get_db)):
    import uuid
    f = StudentFeedback(
        id=f"fb-{uuid.uuid4().hex[:8]}",
        student_id=data.get("studentId"), staff_name=data.get("staffName"),
        session_id=data.get("sessionId"), week_start_date=data.get("weekStartDate"),
        subject=data.get("subject"), effort_grade=data.get("effortGrade"),
        feedback_text=data.get("feedbackText", ""),
    )
    db.add(f)
    db.commit()
    db.refresh(f)
    return {"id": f.id}


# ── Caterer Quality ───────────────────────────────────────────────────────────

@app.get("/caterer-quality")
def get_caterer_quality(db: Session = Depends(get_db)):
    def _has_issue(o) -> bool:
        issues = o.delivery_issues
        if not isinstance(issues, dict):
            return False
        return issues.get("arrivedOnTime") == False or issues.get("itemsCorrect") == False or issues.get("qualityIssue") == True

    caterers = db.query(Caterer).filter(Caterer.is_active == True).all()
    result = []
    for c in caterers:
        orders = [o for o in db.query(Order).filter(
            Order.caterer_id == c.id, Order.status.in_(["arrived", "delivered", "completed"]),
            Order.delivery_issues != None,
        ).order_by(Order.arrived_at.asc()).all() if isinstance(o.delivery_issues, dict) and o.delivery_issues]
        delivery_count = len(orders)
        issue_count = sum(1 for o in orders if _has_issue(o))
        issue_rate = round(issue_count / delivery_count, 4) if delivery_count else 0.0
        recent_orders = orders[-4:]
        recent_issue_rate = (round(sum(1 for o in recent_orders if _has_issue(o)) / len(recent_orders), 4) if recent_orders else 0.0)
        older_orders = orders[:-4] if len(orders) > 4 else []
        older_issue_rate = (round(sum(1 for o in older_orders if _has_issue(o)) / len(older_orders), 4) if older_orders else 0.0)
        if recent_issue_rate >= 0.25 and recent_issue_rate > older_issue_rate * 1.4:
            trend = "declining"
        elif older_issue_rate > 0 and recent_issue_rate < older_issue_rate * 0.6:
            trend = "improving"
        else:
            trend = "stable"
        ratings = db.query(MealRating).join(MenuItem, MealRating.menu_item_id == MenuItem.id).filter(MenuItem.caterer_id == c.id).all()
        avg_meal_rating = round(sum(r.rating for r in ratings) / len(ratings), 2) if ratings else None
        result.append({
            "id": c.id, "name": c.name, "qualityRating": c.quality_rating,
            "avgMealRating": avg_meal_rating, "ratingCount": len(ratings),
            "deliveryCount": delivery_count, "issueCount": issue_count,
            "issueRate": issue_rate, "recentIssueRate": recent_issue_rate,
            "trend": trend, "alert": trend == "declining",
        })
    return {"caterers": result}


@app.get("/delivery-reports")
def get_delivery_reports(limit: int = 20, db: Session = Depends(get_db)):
    orders = db.query(Order).filter(
        Order.status.in_(["arrived", "delivered", "completed"]), Order.delivery_issues != None,
    ).order_by(Order.arrived_at.desc()).limit(limit * 5).all()
    result = []
    for o in orders:
        issues = o.delivery_issues
        if not isinstance(issues, dict) or not issues:
            continue
        caterer_name = ""
        school_name = ""
        try:
            c = db.query(Caterer).filter(Caterer.id == o.caterer_id).first()
            caterer_name = c.name if c else ""
        except Exception:
            pass
        try:
            school_name = o.session.school.name
        except Exception:
            pass
        result.append({
            "id": o.id, "catererName": caterer_name, "school": school_name,
            "weekStartDate": o.week_start_date, "totalMeals": o.total_meals,
            "status": o.status,
            "arrivedAt": o.arrived_at.isoformat() if o.arrived_at else None,
            "arrivedOnTime": issues.get("arrivedOnTime"), "itemsCorrect": issues.get("itemsCorrect"),
            "missingCount": issues.get("missingCount"), "qualityIssue": issues.get("qualityIssue"),
            "qualityDescription": issues.get("qualityDescription"), "managerNotes": o.manager_notes,
        })
        if len(result) >= limit:
            break
    return {"reports": result}


# ── Caterer Request Pipeline ──────────────────────────────────────────────────

@app.get("/caterer-pipeline")
def get_caterer_pipeline(db: Session = Depends(get_db)):
    return {
        "overview": {
            "totalRequests": db.query(CatererRequest).count(),
            "pending": db.query(CatererRequest).filter(CatererRequest.status == "pending").count(),
            "approved": db.query(CatererRequest).filter(CatererRequest.status == "approved").count(),
            "rejected": db.query(CatererRequest).filter(CatererRequest.status == "rejected").count(),
            "moreInfo": db.query(CatererRequest).filter(CatererRequest.status == "more_info").count(),
            "activeCaterers": db.query(Caterer).filter(Caterer.is_active == True).count(),
            "assignedSessions": db.query(DBSession).filter(DBSession.caterer_id != None).count(),
            "totalMenuItems": db.query(MenuItem).filter(MenuItem.available == True).count(),
        },
    }


@app.get("/caterer-requests")
def list_caterer_requests(status: Optional[str] = None, db: Session = Depends(get_db)):
    q = db.query(CatererRequest)
    if status:
        q = q.filter(CatererRequest.status == status)
    return [
        {
            "id": r.id, "businessName": r.business_name,
            "contactName": r.contact_name or "", "email": r.email or "",
            "phone": r.phone or "", "address": r.address or "",
            "menuItems": r.menu_items or [], "dietaryOptions": r.dietary_options or [],
            "aiSummary": r.ai_summary or "", "status": r.status,
            "outreachStatus": r.outreach_status or "not_contacted",
            "source": r.source or "manual",
            "requestDate": r.request_date.isoformat() if r.request_date else "",
        }
        for r in q.order_by(CatererRequest.request_date.desc()).all()
    ]


@app.post("/caterer-requests/{request_id}/approve")
def approve_caterer_request(request_id: str, data: dict, db: Session = Depends(get_db)):
    import uuid
    r = db.query(CatererRequest).filter(CatererRequest.id == request_id).first()
    if not r:
        raise HTTPException(404, "Caterer request not found")
    caterer = Caterer(
        id=str(uuid.uuid4()), name=r.business_name, email=r.email, phone=r.phone,
        contact_person=r.contact_name, address=r.address,
        notes=r.ai_summary or "", is_active=True,
    )
    db.add(caterer)
    db.flush()
    for item in (r.menu_items or []):
        db.add(MenuItem(
            id=str(uuid.uuid4()), caterer_id=caterer.id,
            name=item.get("name", "Unnamed"), description=item.get("description", ""),
            dietary_tags=item.get("dietaryTags") or item.get("dietary_tags") or [],
            estimated_cost=float(item.get("price", 10)), available=True,
        ))
    r.status = "approved"
    r.reviewed_at = datetime.utcnow()
    r.reviewed_by = data.get("reviewedBy", "mcp-admin")
    db.commit()
    return {"success": True, "catererId": caterer.id, "name": caterer.name}


@app.post("/caterer-requests/{request_id}/reject")
def reject_caterer_request(request_id: str, data: dict, db: Session = Depends(get_db)):
    r = db.query(CatererRequest).filter(CatererRequest.id == request_id).first()
    if not r:
        raise HTTPException(404, "Caterer request not found")
    r.status = "rejected"
    r.reviewed_at = datetime.utcnow()
    r.reviewed_by = data.get("reviewedBy", "mcp-admin")
    r.rejection_reason = data.get("reason", "")
    db.commit()
    return {"success": True}


# ── Email Templates ───────────────────────────────────────────────────────────

@app.get("/email-templates")
def list_email_templates(db: Session = Depends(get_db)):
    return [
        {
            "id": t.id, "name": t.name, "type": t.type,
            "subject": t.subject, "body": t.body,
            "variables": t.variables or [], "isActive": t.is_active,
        }
        for t in db.query(EmailTemplate).filter(EmailTemplate.is_active == True).order_by(EmailTemplate.created_at.desc()).all()
    ]


@app.post("/email-templates")
def create_email_template(data: dict, db: Session = Depends(get_db)):
    import uuid
    t = EmailTemplate(
        id=str(uuid.uuid4()), name=data.get("name", ""), type=data.get("type", "custom"),
        subject=data.get("subject", ""), body=data.get("body", ""),
        variables=data.get("variables", []), is_active=True,
    )
    db.add(t)
    db.commit()
    db.refresh(t)
    return {"id": t.id}


@app.put("/email-templates/{template_id}")
def update_email_template(template_id: str, data: dict, db: Session = Depends(get_db)):
    t = db.query(EmailTemplate).filter(EmailTemplate.id == template_id).first()
    if not t:
        raise HTTPException(404, "Template not found")
    for field in ["name", "subject", "body", "type"]:
        if field in data:
            setattr(t, field, data[field])
    if "variables" in data:
        t.variables = data["variables"]
    t.updated_at = datetime.utcnow()
    db.commit()
    return {"id": t.id}


# ── Weekly Menu Configs ───────────────────────────────────────────────────────

@app.get("/weekly-menu-configs")
def list_weekly_menu_configs(session_id: Optional[str] = None, week_start_date: Optional[str] = None, db: Session = Depends(get_db)):
    q = db.query(WeeklyMenuConfig)
    if session_id:
        q = q.filter(WeeklyMenuConfig.session_id == session_id)
    if week_start_date:
        q = q.filter(WeeklyMenuConfig.week_start_date == week_start_date)
    return [
        {
            "id": c.id, "sessionId": c.session_id, "weekStartDate": c.week_start_date,
            "availableItemIds": c.available_item_ids or [], "status": c.status,
            "lockDeadline": c.lock_deadline, "createdBy": c.created_by,
        }
        for c in q.all()
    ]


# ── AI Features ───────────────────────────────────────────────────────────────

@app.post("/ai/auto-fill")
def ai_auto_fill(data: dict):
    try:
        from main import AUTO_FILL_PROMPT, AutoFillOutput
        result_text = call_ai(AUTO_FILL_PROMPT + data.get("text", ""))
        if "```json" in result_text:
            result_text = result_text.split("```json")[1].split("```")[0]
        elif "```" in result_text:
            result_text = result_text.split("```")[1].split("```")[0]
        parsed = json.loads(result_text.strip())
        return parsed
    except Exception as e:
        return {"error": str(e), "students": [], "schools": [], "sessions": [], "caterers": [], "menu_items": []}


@app.post("/ai/review-order")
def ai_review_order(data: dict):
    key = _get_ai_key()
    if not key:
        return {"summary": None, "issues": [], "ok": True}
    school = data.get("school_name", "")
    caterer = data.get("caterer_name", "")
    day = data.get("day", "")
    count = data.get("student_count", 0)
    items = data.get("items", {})
    dietary = data.get("dietary_notes", {})
    item_lines = "\n".join(f"  {k}: {v}" for k, v in items.items()) or "  (none)"
    diet_lines = "\n".join(f"  {k}: {v}" for k, v in dietary.items()) or "  None"
    prompt = f"""Review this catering order:\nSchool: {school}  Day: {day}  Students: {count}  Caterer: {caterer}\nMeals:\n{item_lines}\nDietary:\n{diet_lines}\nCheck: (1) meal count matches students, (2) dietary needs covered, (3) anything unusual.\nSUMMARY: <one sentence>\nISSUES: <comma-separated or "none">"""
    try:
        result = call_ai(prompt, max_tokens=150)
        summary = result.split("SUMMARY:")[-1].split("ISSUES:")[0].strip() if "SUMMARY:" in result else result[:200]
        issues_raw = result.split("ISSUES:")[-1].strip() if "ISSUES:" in result else ""
        issues = [] if issues_raw.lower().rstrip(".") in ("none", "") else [i.strip() for i in issues_raw.split(",") if i.strip()]
        return {"summary": summary, "issues": issues, "ok": len(issues) == 0}
    except Exception as e:
        return {"summary": None, "issues": [], "ok": True, "error": str(e)[:100]}


@app.post("/ai/quality-analysis")
def ai_quality_analysis(data: dict, db: Session = Depends(get_db)):
    if not _get_ai_key():
        return {"flags": [], "summary": "No AI key configured", "overallHealth": "unknown", "analysedCount": 0}
    eight_weeks_ago = datetime.utcnow() - timedelta(weeks=8)
    q = db.query(Order).filter(
        Order.status.in_(["arrived", "delivered", "completed"]),
        Order.delivery_issues != None, Order.arrived_at >= eight_weeks_ago,
    )
    orders = [o for o in q.order_by(Order.arrived_at.desc()).all() if isinstance(o.delivery_issues, dict) and o.delivery_issues]
    if not orders:
        return {"flags": [], "summary": "No delivery records found.", "overallHealth": "good", "analysedCount": 0}
    lines = []
    for o in orders:
        issues = o.delivery_issues
        caterer_name = ""
        try:
            c = db.query(Caterer).filter(Caterer.id == o.caterer_id).first()
            caterer_name = c.name if c else o.caterer_id
        except Exception:
            caterer_name = o.caterer_id or "Unknown"
        parts = []
        if issues.get("arrivedOnTime") == False:
            parts.append("late arrival")
        if issues.get("itemsCorrect") == False:
            parts.append(f"incorrect items (missing: {issues.get('missingCount', 0)})")
        if issues.get("qualityIssue") == True:
            parts.append(f"quality issue: {issues.get('qualityDescription', '')}")
        if parts:
            lines.append(f"- {caterer_name} | {o.week_start_date or 'unknown'} | {', '.join(parts)}")
    if not lines:
        return {"flags": [], "summary": "No actionable issues found.", "overallHealth": "good", "analysedCount": len(orders)}
    prompt = f"Delivery issues (last 8 weeks):\n{'chr(10)'.join(lines)}\n\nAnalyse and return JSON: {{\"flags\": [{{\"caterer\": \"...\", \"severity\": \"critical\"|\"warning\"|\"info\", \"issue\": \"...\", \"recommendation\": \"...\"}}], \"summary\": \"...\", \"overallHealth\": \"good\"|\"fair\"|\"poor\"}}"
    raw = call_ai(prompt, system_prompt="You are a catering quality analyst. Be concise. Respond in JSON.", max_tokens=1024)
    try:
        import re as _re
        m = _re.search(r'\{.*\}', raw, _re.DOTALL)
        parsed = json.loads(m.group(0)) if m else json.loads(raw)
    except Exception:
        parsed = {"flags": [], "summary": raw[:500], "overallHealth": "unknown"}
    return {"flags": parsed.get("flags", []), "summary": parsed.get("summary", ""), "overallHealth": parsed.get("overallHealth", "unknown"), "analysedCount": len(orders)}


@app.post("/ai/suggest-caterer")
def ai_suggest_caterer(data: dict, db: Session = Depends(get_db)):
    session_id = data.get("session_id", "")
    sess = db.query(DBSession).filter(DBSession.id == session_id).first()
    if not sess:
        raise HTTPException(404, "Session not found")
    school = db.query(School).filter(School.id == sess.school_id).first()
    caterers = db.query(Caterer).filter(Caterer.is_active == True).all()
    if not caterers:
        raise HTTPException(404, "No caterers available")
    restriction_counts: dict = {}
    for st in sess.students:
        for r in (st.dietary_restrictions or []):
            restriction_counts[str(r)] = restriction_counts.get(str(r), 0) + 1
    profiles = []
    for c in caterers:
        tags: set = set()
        for mi in c.menu_items:
            for t in (mi.dietary_tags or []):
                tags.add(str(t).lower())
        profiles.append({"id": c.id, "name": c.name, "rating": c.quality_rating or 0, "tags": sorted(tags)})
    key = _get_ai_key()
    best = sorted(profiles, key=lambda p: p["rating"], reverse=True)[0] if profiles else None
    if not key or not best:
        return {"catererId": best["id"] if best else None, "catererName": best["name"] if best else None, "reason": "Highest rated", "ai": False}
    restrictions_str = ", ".join(f"{v}× {k}" for k, v in restriction_counts.items()) or "none"
    caterers_str = "\n".join(f"- {p['name']} | rating {p['rating']}/5 | covers: {', '.join(p['tags'][:6]) or 'standard'}" for p in profiles)
    prompt = f"""Pick best caterer for: School: {school.name if school else 'Unknown'}  Day: {sess.day_of_week}  Students: {len(sess.students)}\nDietary: {restrictions_str}\n\nCaterers:\n{caterers_str}\n\nReply:\nNAME: <exact name>\nREASON: <one sentence>"""
    try:
        result = call_ai(prompt, max_tokens=80)
        name_line = result.split("NAME:")[-1].split("\n")[0].strip() if "NAME:" in result else ""
        reason_line = result.split("REASON:")[-1].strip() if "REASON:" in result else "Best match"
        matched = next((p for p in profiles if name_line.lower() in p["name"].lower() or p["name"].lower() in name_line.lower()), None)
        if matched:
            return {"catererId": matched["id"], "catererName": matched["name"], "reason": reason_line, "ai": True}
    except Exception:
        pass
    return {"catererId": best["id"], "catererName": best["name"], "reason": "Highest rated caterer", "ai": False}


# ── System ────────────────────────────────────────────────────────────────────

@app.get("/health")
def health():
    return {"status": "ok", "anthropicKeySet": bool(_get_ai_key()), "service": "catering-admin-api"}


@app.get("/email-log")
def get_email_log():
    try:
        from main import email_log
        return {"logs": list(reversed(email_log[-50:]))}
    except Exception:
        return {"logs": []}


@app.get("/ai-log")
def get_ai_log():
    try:
        from main import ai_log
        return {"logs": list(reversed(ai_log[-100:]))}
    except Exception:
        return {"logs": []}


if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8002)
