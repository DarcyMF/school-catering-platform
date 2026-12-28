import json
import os
import sys
import uuid

sys.path.insert(0, os.path.dirname(__file__))

from database import init_db, SessionLocal
from database import School, Student, Caterer, MenuItem, Session as DBSession, OnsiteManager

def seed():
    init_db()
    db = SessionLocal()
    
    data_path = os.path.join(os.path.dirname(__file__), "..", "airtable-import-corrected", "corrected_data.json")
    with open(data_path) as f:
        data = json.load(f)
    
    print(f"Seeding: {len(data.get('schools',[]))} schools, {len(data.get('caterers',[]))} caterers, {len(data.get('sessions',[]))} sessions, {len(data.get('students',[]))} students")
    
    # Schools
    school_map = {}
    for s in data.get("schools", []):
        existing = db.query(School).filter(School.name == s["name"]).first()
        if not existing:
            school = School(id=s.get("id", str(uuid.uuid4())), name=s["name"], address="")
            db.add(school)
            db.flush()
            school_map[s["name"]] = school.id
            print(f"  + School: {s['name']}")
    
    # Caterers
    caterer_map = {}
    for c in data.get("caterers", []):
        existing = db.query(Caterer).filter(Caterer.name == c["name"]).first()
        if not existing:
            caterer = Caterer(
                id=c.get("id", str(uuid.uuid4())),
                name=c["name"],
                email=c.get("email", ""),
                phone=c.get("phone", ""),
                contact_person=c.get("contactPerson", ""),
                address=c.get("address", ""),
                notes=c.get("notes", ""),
                quality_rating=c.get("qualityRating", 3)
            )
            db.add(caterer)
            db.flush()
            caterer_map[c["name"]] = caterer.id
            print(f"  + Caterer: {c['name']}")
    
    # DBSessions
    session_map = {}
    for s in data.get("sessions", []):
        school_name = s.get("school", "")
        school_id = school_map.get(school_name, s.get("school"))
        caterer_id = caterer_map.get(s.get("catererId", ""), s.get("catererId", ""))
        
        existing = db.query(DBSession).filter(
            DBSession.school_id == school_id,
            DBSession.day_of_week == s.get("dayOfWeek", "Monday")
        ).first()
        
        if not existing:
            session = DBSession(
                id=s.get("id", str(uuid.uuid4())),
                school_id=school_id,
                caterer_id=caterer_id if caterer_id else None,
                day_of_week=s.get("dayOfWeek", "Monday"),
                start_time=s.get("startTime", "15:30"),
                end_time=s.get("endTime", "17:30"),
                dinner_break_time=s.get("dinnerBreakTime", "16:15"),
                building=s.get("building", ""),
                room=s.get("room", ""),
                is_active=(s.get("status", "active") == "active")
            )
            db.add(session)
            db.flush()
            session_map[s["id"]] = session.id
            print(f"  + DBSession: {school_name} {s.get('dayOfWeek')}")
    
    # Build school sessions map for linking students
    school_sessions = {}
    for session in db.query(DBSession).all():
        if session.school_id not in school_sessions:
            school_sessions[session.school_id] = []
        school_sessions[session.school_id].append(session)
    
    # Students - link to school's sessions
    count = 0
    for s in data.get("students", []):
        school_name = s.get("school", "")
        school_id = school_map.get(school_name)
        
        existing = db.query(Student).filter(Student.name == s["name"]).first()
        if not existing:
            dietary_raw = s.get("dietaryRestrictions", "")
            dietary = []
            if dietary_raw and dietary_raw.strip():
                for term in ["vegetarian", "vegan", "halal", "kosher", "gluten-free", "dairy-free", "nut-free", "pescatarian", "no-pork", "no-beef", "no-fish"]:
                    if term.lower() in dietary_raw.lower():
                        dietary.append(term)
                if not dietary:
                    dietary = [dietary_raw.strip()]
            
            student = Student(
                id=s.get("id", str(uuid.uuid4())),
                name=s["name"],
                school_id=school_id,
                year_level=s.get("yearLevel", 10),
                dietary_restrictions=dietary,
                taste_preferences=[],
                notes=s.get("notes", ""),
                parent_name=s.get("parent_name", ""),
                parent_email=s.get("student_email", ""),
                parent_phone=s.get("parent_phone", ""),
                is_active=True
            )
            # Link student to all sessions for their school
            if school_id and school_id in school_sessions:
                student.sessions = school_sessions[school_id]
            db.add(student)
            count += 1
    
    db.commit()
    print(f"\nDone! Imported {count} students linked to their school sessions.")
    db.close()

if __name__ == "__main__":
    seed()
