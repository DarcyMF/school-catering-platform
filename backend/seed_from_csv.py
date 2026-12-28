"""
Seed the Catering database from the public/data CSV files.
Run from the project root:
    python3 backend/seed_from_csv.py
"""
import csv
import os
import sys
from datetime import datetime

sys.path.insert(0, os.path.dirname(__file__))

from database import (
    init_db, SessionLocal, student_session,
    School, Student, Caterer, MenuItem,
    Session as DBSession, OnsiteManager,
    Order, OrderItem, Absence, Exclusion,
)

DATA_DIR = os.path.join(os.path.dirname(__file__), "..", "public", "data")


def read_csv(filename):
    path = os.path.join(DATA_DIR, filename)
    with open(path, newline="", encoding="utf-8") as f:
        return list(csv.DictReader(f))


def b(val):
    return val.strip().upper() in ("TRUE", "1", "YES")


def seed():
    init_db()
    db = SessionLocal()

    try:
        # ── Check if already seeded ────────────────────────────────────────────
        if db.query(School).count() > 0:
            print("Database already has data. Clearing existing records...")
            db.execute(student_session.delete())
            db.query(OrderItem).delete()
            db.query(Order).delete()
            db.query(Absence).delete()
            db.query(Exclusion).delete()
            db.query(MenuItem).delete()
            db.query(DBSession).delete()
            db.query(Student).delete()
            db.query(OnsiteManager).delete()
            db.query(Caterer).delete()
            db.query(School).delete()
            db.commit()
            print("Cleared.")

        # ── Schools ────────────────────────────────────────────────────────────
        for r in read_csv("Schools.csv"):
            db.add(School(
                id=r["id"], name=r["name"],
                address=r.get("address", ""),
            ))
        db.commit()
        print(f"Schools: {db.query(School).count()}")

        # ── Caterers ───────────────────────────────────────────────────────────
        for r in read_csv("Caterers.csv"):
            db.add(Caterer(
                id=r["id"], name=r["name"],
                email=r.get("email", ""), phone=r.get("phone", ""),
                contact_person=r.get("contactPerson", ""),
                address=r.get("address", ""), notes=r.get("notes", ""),
                quality_rating=int(r["qualityRating"]) if r.get("qualityRating") else 3,
                is_active=True,
            ))
        db.commit()
        print(f"Caterers: {db.query(Caterer).count()}")

        # ── Menu items ─────────────────────────────────────────────────────────
        tag_map: dict = {}
        for r in read_csv("MenuItemDietaryTags.csv"):
            tag_map.setdefault(r["menuItemId"], []).append(r["tag"])

        contains_map: dict = {}
        for r in read_csv("MenuItemContains.csv"):
            contains_map.setdefault(r["menuItemId"], []).append(r["ingredient"])

        for r in read_csv("MenuItems.csv"):
            db.add(MenuItem(
                id=r["id"], caterer_id=r["catererId"],
                name=r["name"], description=r.get("description", ""),
                estimated_cost=float(r["estimatedCost"]) if r.get("estimatedCost") else 10.0,
                available=b(r.get("available", "TRUE")),
                dietary_tags=tag_map.get(r["id"], []),
                contains=contains_map.get(r["id"], []),
            ))
        db.commit()
        print(f"Menu items: {db.query(MenuItem).count()}")

        # ── Onsite managers ────────────────────────────────────────────────────
        for r in read_csv("OnsiteManagers.csv"):
            db.add(OnsiteManager(
                id=r["id"], name=r["name"],
                phone=r.get("phone", ""), email=r.get("email", ""),
                school_id=r.get("schoolId") or None,
                default_day_of_week=r.get("defaultDayOfWeek", "Monday"),
                is_active=True,
            ))
        db.commit()
        print(f"Onsite managers: {db.query(OnsiteManager).count()}")

        # ── Sessions ───────────────────────────────────────────────────────────
        for r in read_csv("Sessions.csv"):
            db.add(DBSession(
                id=r["id"], school_id=r["schoolId"],
                caterer_id=r.get("catererId") or None,
                manager_id=r.get("onsiteManagerId") or None,
                day_of_week=r.get("dayOfWeek", ""),
                start_time=r.get("startTime", ""),
                end_time=r.get("endTime", ""),
                dinner_break_time=r.get("dinnerBreakTime", "16:15"),
                building=r.get("building", ""),
                room=r.get("room", ""),
                status=r.get("status", "active"),
                is_active=True,
            ))
        db.commit()
        print(f"Sessions: {db.query(DBSession).count()}")

        # ── Students ───────────────────────────────────────────────────────────
        diet_map: dict = {}
        for r in read_csv("StudentDietaryRestrictions.csv"):
            diet_map.setdefault(r["studentId"], []).append(r["restriction"])

        for r in read_csv("Students.csv"):
            db.add(Student(
                id=r["id"], name=r["name"],
                school_id=r.get("schoolId", ""),
                year_level=int(r["yearLevel"]) if r.get("yearLevel") else None,
                notes=r.get("notes", ""),
                dietary_restrictions=diet_map.get(r["id"], []),
                taste_preferences=[],
                is_active=True,
            ))
        db.commit()
        print(f"Students: {db.query(Student).count()}")

        # ── Enrolments (student ↔ session many-to-many) ────────────────────────
        enrolment_rows = read_csv("Enrolments.csv")
        db.execute(
            student_session.insert(),
            [{"student_id": r["studentId"], "session_id": r["sessionId"]} for r in enrolment_rows],
        )
        db.commit()
        print(f"Enrolments: {len(enrolment_rows)}")

        # ── Absences ───────────────────────────────────────────────────────────
        for r in read_csv("Absences.csv"):
            db.add(Absence(
                id=r["id"], student_id=r["studentId"],
                session_id=r["sessionId"], date=r["date"],
                reason=r.get("reason", ""),
            ))
        db.commit()
        print(f"Absences: {db.query(Absence).count()}")

        # ── Orders ─────────────────────────────────────────────────────────────
        order_item_rows = read_csv("OrderItems.csv")
        assignment_map: dict = {}
        for r in read_csv("OrderItemAssignments.csv"):
            assignment_map.setdefault(r["orderItemId"], []).append(r["studentId"])

        for r in read_csv("Orders.csv"):
            has_delivery = r.get("arrivedOnTime") or r.get("itemsCorrect")
            delivery_issues = None
            if has_delivery:
                delivery_issues = {
                    "arrivedOnTime": b(r.get("arrivedOnTime", "True")),
                    "itemsCorrect": b(r.get("itemsCorrect", "True")),
                    "missingCount": int(r["missingCount"]) if r.get("missingCount") else 0,
                    "qualityIssue": b(r.get("qualityIssue", "False")),
                    "qualityDescription": "",
                }
            try:
                created_at = datetime.fromisoformat(r["createdAt"].replace(" ", "T").split(".")[0])
            except Exception:
                created_at = datetime.utcnow()

            db.add(Order(
                id=r["id"], session_id=r["sessionId"],
                caterer_id=r["catererId"],
                week_start_date=r["weekStartDate"],
                status=r.get("status", "draft"),
                created_at=created_at,
                delivery_notes=r.get("deliveryNotes", ""),
                total_meals=int(r["totalMeals"]) if r.get("totalMeals") else 0,
                delivery_issues=delivery_issues,
                manager_notes=r.get("managerNotes") or None,
            ))
        db.commit()

        for r in order_item_rows:
            qty = int(r["quantity"]) if r.get("quantity") else 1
            for student_id in (assignment_map.get(r["id"]) or [None]):
                db.add(OrderItem(
                    id=r["id"] if student_id is None else f"{r['id']}-{student_id[:8]}",
                    order_id=r["orderId"],
                    menu_item_id=r["menuItemId"],
                    student_id=student_id,
                    quantity=qty,
                    unit_price=0.0,
                ))
        db.commit()
        print(f"Orders: {db.query(Order).count()}, Order items: {db.query(OrderItem).count()}")

        # ── Exclusions ─────────────────────────────────────────────────────────
        exclusion_rows = [r for r in read_csv("Exclusions.csv") if r.get("id")]
        for r in exclusion_rows:
            db.add(Exclusion(
                id=r["id"], student_id=r.get("studentId", ""),
                menu_item_id=r.get("menuItemId") or None,
                ingredient=r.get("ingredient") or None,
                reason=r.get("reason", ""),
                severity=r.get("severity", "must-avoid"),
            ))
        db.commit()
        print(f"Exclusions: {db.query(Exclusion).count()}")

        print("\nDatabase seeded successfully.")

    except Exception as e:
        db.rollback()
        print(f"\nERROR: {e}")
        import traceback
        traceback.print_exc()
        sys.exit(1)
    finally:
        db.close()


if __name__ == "__main__":
    seed()
