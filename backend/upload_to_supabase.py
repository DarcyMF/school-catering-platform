"""
Upload public/data/ dataset to Supabase.
Truncates all tables then uploads fresh from the merged CSVs.

Usage (from backend/ directory):
    arch -arm64 python3 upload_to_supabase.py

Prerequisites:
  1. Run schema_supabase.sql in the Supabase SQL editor first.
  2. Set SUPABASE_URL and SUPABASE_KEY in .env (use the service role key).
"""
import csv, os, sys, time
from dotenv import load_dotenv

load_dotenv()

SUPABASE_URL = os.getenv("SUPABASE_URL", "")
SUPABASE_KEY = os.getenv("SUPABASE_KEY", "")

if not SUPABASE_URL or not SUPABASE_KEY:
    sys.exit("ERROR: SUPABASE_URL and SUPABASE_KEY must be set in .env")

from supabase import create_client
sb = create_client(SUPABASE_URL, SUPABASE_KEY)

MERGED_DIR = os.path.join(os.path.dirname(__file__), "..", "public", "data")

# camelCase CSV header → snake_case Supabase column
REMAP = {
    "schoolId": "school_id",
    "catererId": "caterer_id",
    "sessionId": "session_id",
    "studentId": "student_id",
    "menuItemId": "menu_item_id",
    "orderItemId": "order_item_id",
    "orderId": "order_id",
    "onsiteManagerId": "onsite_manager_id",
    "contactPerson": "contact_person",
    "qualityRating": "quality_rating",
    "defaultDayOfWeek": "default_day_of_week",
    "dayOfWeek": "day_of_week",
    "startTime": "start_time",
    "endTime": "end_time",
    "dinnerBreakTime": "dinner_break_time",
    "weekPattern": "week_pattern",
    "yearLevel": "year_level",
    "estimatedCost": "estimated_cost",
    "weekStartDate": "week_start_date",
    "createdAt": "created_at",
    "deliveryNotes": "delivery_notes",
    "catererName": "caterer_name",
    "totalMeals": "total_meals",
    "lastUpdated": "last_updated",
    "arrivedOnTime": "arrived_on_time",
    "itemsCorrect": "items_correct",
    "missingCount": "missing_count",
    "qualityIssue": "quality_issue",
    "managerNotes": "manager_notes",
    "deliveredAt": "delivered_at",
}

# CSV filename → Supabase table name
TABLE_MAP = {
    "Schools":                    "schools",
    "Caterers":                   "caterers",
    "OnsiteManagers":             "onsite_managers",
    "Sessions":                   "sessions",
    "Students":                   "students",
    "Enrolments":                 "enrolments",
    "StudentDietaryRestrictions": "student_dietary_restrictions",
    "MenuItems":                  "menu_items",
    "MenuItemDietaryTags":        "menu_item_dietary_tags",
    "MenuItemContains":           "menu_item_contains",
    "Exclusions":                 "exclusions",
    "Absences":                   "absences",
    "Orders":                     "orders",
    "OrderItems":                 "order_items",
    "OrderItemAssignments":       "order_item_assignments",
}

# Delete order: child tables first
DELETE_ORDER = [
    "OrderItemAssignments", "OrderItems", "Orders",
    "StudentDietaryRestrictions", "Enrolments", "Exclusions", "Absences",
    "MenuItemContains", "MenuItemDietaryTags", "MenuItems",
    "Sessions", "OnsiteManagers",
    "Students", "Caterers", "Schools",
]

UPLOAD_ORDER = list(TABLE_MAP.keys())

BOOL_FIELDS = {"available", "confirmed", "arrived_on_time", "items_correct", "quality_issue"}
INT_FIELDS  = {"quality_rating", "year_level", "total_meals", "missing_count", "quantity"}
FLOAT_FIELDS = {"estimated_cost"}


def read_csv(name):
    path = os.path.join(MERGED_DIR, f"{name}.csv")
    if not os.path.exists(path):
        return []
    with open(path, newline="", encoding="utf-8") as f:
        return list(csv.DictReader(f))


def clean_row(row: dict) -> dict:
    out = {}
    for k, v in row.items():
        col = REMAP.get(k, k)
        if v == "" or v is None:
            continue
        if col in BOOL_FIELDS:
            out[col] = str(v).strip().upper() in ("TRUE", "1", "YES")
        elif col in INT_FIELDS:
            try:
                out[col] = int(v)
            except (ValueError, TypeError):
                pass
        elif col in FLOAT_FIELDS:
            try:
                out[col] = float(v)
            except (ValueError, TypeError):
                pass
        else:
            out[col] = v
    return out


def truncate_table(table_name: str):
    try:
        # Delete all rows — Supabase doesn't expose TRUNCATE via REST, use delete with a filter that matches all
        sb.table(table_name).delete().neq("id", "__never_matches__impossible__").execute()
        # The above won't match rows with id="__never__" so won't work. Use the real approach:
        # Fetch IDs and delete in batches (Supabase REST doesn't support TRUNCATE directly)
    except Exception:
        pass
    # Proper approach: use delete with a truthy filter
    try:
        sb.table(table_name).delete().gte("id", "").execute()
        print(f"  [{table_name}] cleared")
    except Exception as e:
        print(f"  [{table_name}] clear error: {e}")


def upload_table(csv_name: str):
    table_name = TABLE_MAP[csv_name]
    rows = read_csv(csv_name)
    if not rows:
        print(f"  [{table_name}] skipped (empty or missing)")
        return 0
    cleaned = [clean_row(r) for r in rows]
    cleaned = [r for r in cleaned if r]
    uploaded = 0
    errors = 0
    batch_size = 500
    for i in range(0, len(cleaned), batch_size):
        batch = cleaned[i:i + batch_size]
        try:
            sb.table(table_name).upsert(batch).execute()
            uploaded += len(batch)
        except Exception as e:
            errors += len(batch)
            print(f"  [{table_name}] upload error (batch {i//batch_size + 1}): {e}")
        time.sleep(0.1)
    print(f"  [{table_name}] uploaded {uploaded} / {len(cleaned)} rows" +
          (f"  ({errors} errors)" if errors else ""))
    return uploaded


# ─── Main ────────────────────────────────────────────────────────────────────

print("=" * 60)
print("  Catering Supabase Upload — public/data/")
print("=" * 60)

print("\n▶ Step 1 — Clearing existing rows")
for csv_name in reversed(DELETE_ORDER):
    table_name = TABLE_MAP.get(csv_name)
    if table_name:
        truncate_table(table_name)

print("\n▶ Step 2 — Uploading merged data")
summary = {}
for csv_name in UPLOAD_ORDER:
    n = upload_table(csv_name)
    summary[csv_name] = n

print("\n" + "=" * 60)
print("  Upload complete — summary")
print("=" * 60)
for csv_name in UPLOAD_ORDER:
    n = summary.get(csv_name, 0)
    print(f"  {TABLE_MAP[csv_name]:<36} {n:>5}")
print("=" * 60)
