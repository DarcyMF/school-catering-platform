"""
Catering Admin MCP Server
======================
Model Context Protocol server exposing every admin dashboard feature as a
callable tool.  Claude (or any MCP client) can use these tools to manage
schools, students, caterers, sessions, orders, absences, meal requests,
caterer pipeline, email templates, delivery quality monitoring, and AI
analysis without ever logging in.

Transport: stdio (standard for local MCP)

Usage
-----
  # Direct (stdio):
  python backend/catering_mcp.py

  # Via MCP CLI:
  mcp dev backend/catering_mcp.py

  # Install in Claude Desktop claude_desktop_config.json:
  {
    "mcpServers": {
      "catering": {
        "command": "python",
        "args": ["/path/to/catering-project/backend/catering_mcp.py"],
        "env": {
          "CATERING_API_BASE": "http://localhost:8001"
        }
      }
    }
  }

Configuration
-------------
  CATERING_API_BASE   Base URL of the running Catering FastAPI backend (default: http://localhost:8001)
"""

import os, json, sys
from typing import Any, Optional
import httpx
from mcp.server.fastmcp import FastMCP

API_BASE = os.environ.get("CATERING_API_BASE", "http://localhost:8001").rstrip("/")

mcp = FastMCP(
    "Catering Admin",
    instructions=(
        "You are connected to the Catering Education admin dashboard. "
        "Use these tools to manage schools, students, caterers, sessions, "
        "catering orders, meal requests, absences, and the caterer onboarding pipeline. "
        "Always prefer reading data before making changes."
    ),
)

# ── HTTP helpers ──────────────────────────────────────────────────────────────

def _get(path: str, params: Optional[dict] = None) -> Any:
    url = f"{API_BASE}{path}"
    r = httpx.get(url, params={k: v for k, v in (params or {}).items() if v is not None}, timeout=30)
    if not r.is_success:
        return {"error": r.text[:300], "status_code": r.status_code}
    return r.json()


def _post(path: str, body: Optional[dict] = None) -> Any:
    url = f"{API_BASE}{path}"
    r = httpx.post(url, json=body or {}, timeout=30)
    if not r.is_success:
        return {"error": r.text[:300], "status_code": r.status_code}
    return r.json()


def _patch(path: str, body: Optional[dict] = None) -> Any:
    url = f"{API_BASE}{path}"
    r = httpx.patch(url, json=body or {}, timeout=30)
    if not r.is_success:
        return {"error": r.text[:300], "status_code": r.status_code}
    return r.json()


def _put(path: str, body: Optional[dict] = None) -> Any:
    url = f"{API_BASE}{path}"
    r = httpx.put(url, json=body or {}, timeout=30)
    if not r.is_success:
        return {"error": r.text[:300], "status_code": r.status_code}
    return r.json()


def _delete(path: str) -> Any:
    url = f"{API_BASE}{path}"
    r = httpx.delete(url, timeout=30)
    if not r.is_success:
        return {"error": r.text[:300], "status_code": r.status_code}
    return r.json()


# ══════════════════════════════════════════════════════════════════════════════
# SCHOOLS
# ══════════════════════════════════════════════════════════════════════════════

@mcp.tool()
def list_schools() -> dict:
    """List all active schools in the Catering program."""
    return _get("/api/schools")


@mcp.tool()
def get_school(school_id: str) -> dict:
    """Get full details for a school including student count and sessions.

    Args:
        school_id: The school UUID
    """
    return _get(f"/api/schools/{school_id}")


@mcp.tool()
def create_school(
    name: str,
    address: str = "",
    suburb: str = "",
    state: str = "QLD",
    postcode: str = "",
    contact_name: str = "",
    contact_email: str = "",
    contact_phone: str = "",
    notes: str = "",
) -> dict:
    """Create a new school record.

    Args:
        name: Full school name (required)
        address: Street address
        suburb: Suburb
        state: State code (default QLD)
        postcode: Postcode
        contact_name: Primary contact name
        contact_email: Contact email
        contact_phone: Contact phone number
        notes: Internal notes
    """
    return _post("/api/schools", {
        "name": name, "address": address, "suburb": suburb, "state": state,
        "postcode": postcode, "contactName": contact_name,
        "contactEmail": contact_email, "contactPhone": contact_phone, "notes": notes,
    })


# ══════════════════════════════════════════════════════════════════════════════
# STUDENTS
# ══════════════════════════════════════════════════════════════════════════════

@mcp.tool()
def list_students(school_id: str = "") -> dict:
    """List all active students, optionally filtered by school.

    Args:
        school_id: Filter to a specific school (optional)
    """
    return _get("/api/students")


@mcp.tool()
def get_student(student_id: str) -> dict:
    """Get full details for a student including sessions and dietary info.

    Args:
        student_id: The student UUID
    """
    students = _get("/api/students")
    if isinstance(students, list):
        match = next((s for s in students if s.get("id") == student_id), None)
        if match:
            return match
    return {"error": "Student not found"}


@mcp.tool()
def create_student(
    name: str,
    school_id: str,
    year_level: int,
    dietary_restrictions: list[str] = [],
    taste_preferences: list[str] = [],
    notes: str = "",
    parent_name: str = "",
    parent_email: str = "",
    parent_phone: str = "",
    student_email: str = "",
    session_ids: list[str] = [],
) -> dict:
    """Create a new student record.

    Args:
        name: Student full name (required)
        school_id: School UUID (required)
        year_level: Year level 7-12 (required)
        dietary_restrictions: e.g. ["halal", "gluten-free", "nut-free"]
        taste_preferences: Preference tags
        notes: Internal notes
        parent_name: Parent/guardian name
        parent_email: Parent email
        parent_phone: Parent phone
        student_email: Student email for portal login
        session_ids: Session UUIDs to enrol in
    """
    return _post("/api/students", {
        "name": name, "school_id": school_id, "year_level": year_level,
        "dietary_restrictions": dietary_restrictions,
        "taste_preferences": taste_preferences, "notes": notes,
        "parent_name": parent_name, "parent_email": parent_email,
        "parent_phone": parent_phone, "student_email": student_email,
        "session_ids": session_ids,
    })


@mcp.tool()
def get_student_week_status(student_id: str) -> dict:
    """Check a student's status for this week (active, absent, or session cancelled).

    Args:
        student_id: The student UUID
    """
    return _get(f"/api/students/{student_id}/week-status")


@mcp.tool()
def get_student_sessions(student_id: str) -> dict:
    """List all sessions a student is enrolled in.

    Args:
        student_id: The student UUID
    """
    return _get(f"/api/students/{student_id}/sessions")


@mcp.tool()
def get_student_available_meals(student_id: str, week_start_date: str) -> dict:
    """Get available meal options for a student for a given week.

    Args:
        student_id: The student UUID
        week_start_date: Week start date in YYYY-MM-DD format (Monday)
    """
    return _get(f"/api/students/{student_id}/available-meals", {"week_start_date": week_start_date})


# ══════════════════════════════════════════════════════════════════════════════
# CATERERS
# ══════════════════════════════════════════════════════════════════════════════

@mcp.tool()
def list_caterers() -> dict:
    """List all active caterers with their menu items."""
    return _get("/api/caterers")


@mcp.tool()
def create_caterer(
    name: str,
    email: str = "",
    phone: str = "",
    contact_person: str = "",
    address: str = "",
    notes: str = "",
    cost_per_item: float = 0.0,
    delivery_cost: float = 0.0,
    minimum_order_quantity: int = 0,
) -> dict:
    """Create a new caterer record.

    Args:
        name: Business name (required)
        email: Contact email
        phone: Contact phone
        contact_person: Primary contact name
        address: Business address
        notes: Internal notes
        cost_per_item: Price per meal item in AUD
        delivery_cost: Delivery fee in AUD
        minimum_order_quantity: Minimum number of meals per order
    """
    return _post("/api/caterers", {
        "name": name, "email": email, "phone": phone,
        "contact_person": contact_person, "address": address, "notes": notes,
        "cost_per_item": cost_per_item, "delivery_cost": delivery_cost,
        "minimum_order_quantity": minimum_order_quantity,
    })


@mcp.tool()
def create_menu_item(
    caterer_id: str,
    name: str,
    description: str = "",
    dietary_tags: list[str] = [],
    contains: list[str] = [],
    estimated_cost: float = 10.0,
    available: bool = True,
) -> dict:
    """Add a menu item to a caterer.

    Args:
        caterer_id: Caterer UUID (required)
        name: Menu item name (required)
        description: Item description
        dietary_tags: e.g. ["halal", "gluten-free", "nut-free", "dairy-free", "vegan"]
        contains: Allergens e.g. ["nuts", "gluten", "dairy"]
        estimated_cost: Price in AUD
        available: Whether the item is currently available
    """
    return _post("/api/menu-items", {
        "caterer_id": caterer_id, "name": name, "description": description,
        "dietary_tags": dietary_tags, "contains": contains,
        "estimated_cost": estimated_cost, "available": available,
    })


@mcp.tool()
def update_menu_item(
    item_id: str,
    name: str = "",
    description: str = "",
    dietary_tags: list[str] = [],
    estimated_cost: float = 0.0,
    available: bool = True,
) -> dict:
    """Update an existing menu item.

    Args:
        item_id: Menu item UUID (required)
        name: New name (leave empty to keep existing)
        description: New description
        dietary_tags: Updated dietary tags
        estimated_cost: Updated price in AUD (0 = keep existing)
        available: Whether the item is available
    """
    data: dict = {"available": available}
    if name:
        data["name"] = name
    if description:
        data["description"] = description
    if dietary_tags:
        data["dietary_tags"] = dietary_tags
    if estimated_cost > 0:
        data["estimated_cost"] = estimated_cost
    return _patch(f"/api/menu-items/{item_id}", data)


# ══════════════════════════════════════════════════════════════════════════════
# SESSIONS
# ══════════════════════════════════════════════════════════════════════════════

@mcp.tool()
def list_sessions(school_id: str = "") -> list:
    """List all active tutoring sessions.

    Args:
        school_id: Filter to a specific school (optional)
    """
    return _get("/api/sessions")


@mcp.tool()
def get_sessions_workflow() -> dict:
    """Get the current week's session workflow — shows meal counts, caterer status,
    shortfalls, and days until each session. Sorted by urgency."""
    return _get("/api/sessions/workflow")


@mcp.tool()
def create_session(
    school_id: str,
    day_of_week: str,
    start_time: str,
    end_time: str,
    dinner_break_time: str = "16:15",
    caterer_id: str = "",
    manager_id: str = "",
    building: str = "",
    room: str = "",
    delivery_time: str = "16:45",
    delivery_instructions: str = "",
) -> dict:
    """Create a new session for a school.

    Args:
        school_id: School UUID (required)
        day_of_week: One of Monday/Tuesday/Wednesday/Thursday/Friday (required)
        start_time: Session start time HH:MM (required)
        end_time: Session end time HH:MM (required)
        dinner_break_time: Dinner break time HH:MM (default 16:15)
        caterer_id: Assign a caterer now (optional)
        manager_id: Assign an onsite manager (optional)
        building: Building name/number
        room: Room name/number
        delivery_time: Caterer delivery time HH:MM (default 16:45)
        delivery_instructions: Delivery instructions for caterer
    """
    return _post("/api/sessions", {
        "school_id": school_id, "day_of_week": day_of_week,
        "start_time": start_time, "end_time": end_time,
        "dinner_break_time": dinner_break_time, "caterer_id": caterer_id or None,
        "manager_id": manager_id or None, "building": building, "room": room,
        "delivery_time": delivery_time, "delivery_instructions": delivery_instructions or None,
    })


@mcp.tool()
def assign_caterer_to_session(session_id: str, caterer_id: str) -> dict:
    """Assign (or reassign) a caterer to a session.

    Args:
        session_id: Session UUID
        caterer_id: Caterer UUID (pass empty string to unassign)
    """
    return _patch(f"/api/sessions/{session_id}", {"caterer_id": caterer_id or None})


@mcp.tool()
def get_session_menu(session_id: str) -> dict:
    """Get the current menu available for a session (from its assigned caterer).

    Args:
        session_id: Session UUID
    """
    return _get(f"/api/sessions/{session_id}/menu")


@mcp.tool()
def rollover_week(session_id: str, week_start_date: str, seed_missing: bool = True) -> dict:
    """Roll over last week's meal selections to the new week for a session.
    Students without a prior selection get auto-assigned a compatible meal.

    Args:
        session_id: Session UUID
        week_start_date: Target week start date YYYY-MM-DD (Monday)
        seed_missing: Auto-assign meals for students with no prior selection (default True)
    """
    return _post(f"/api/sessions/{session_id}/rollover-week", {
        "week_start_date": week_start_date, "seed": seed_missing,
    })


# ══════════════════════════════════════════════════════════════════════════════
# ONSITE MANAGERS & EXCLUSIONS
# ══════════════════════════════════════════════════════════════════════════════

@mcp.tool()
def list_onsite_managers() -> list:
    """List all onsite session managers."""
    return _get("/api/onsite-managers")


@mcp.tool()
def list_exclusions(school_id: str = "") -> list:
    """List school exclusions (cancelled sessions / school events).

    Args:
        school_id: Filter to a school (optional)
    """
    return _get("/api/exclusions")


# ══════════════════════════════════════════════════════════════════════════════
# ABSENCES
# ══════════════════════════════════════════════════════════════════════════════

@mcp.tool()
def list_absences(student_id: str = "", session_id: str = "") -> list:
    """List student absences.

    Args:
        student_id: Filter to a student (optional)
        session_id: Filter to a session (optional)
    """
    return _get("/api/absences", {"studentId": student_id or None, "sessionId": session_id or None})


@mcp.tool()
def record_absence(
    student_id: str,
    session_id: str,
    date: str,
    reason: str = "Recorded absence",
) -> dict:
    """Record a student absence. Automatically cancels any active meal requests for that session/week.

    Args:
        student_id: Student UUID
        session_id: Session UUID
        date: Absence date YYYY-MM-DD
        reason: Reason for absence
    """
    return _post("/api/absences", {
        "studentId": student_id, "sessionId": session_id, "date": date, "reason": reason,
    })


@mcp.tool()
def remove_absence(absence_id: str) -> dict:
    """Remove a student absence record.

    Args:
        absence_id: Absence record UUID
    """
    return _delete(f"/api/absences/{absence_id}")


# ══════════════════════════════════════════════════════════════════════════════
# ORDERS
# ══════════════════════════════════════════════════════════════════════════════

@mcp.tool()
def list_orders(week_start_date: str = "", session_id: str = "") -> list:
    """List catering orders, optionally filtered by week or session.

    Args:
        week_start_date: Filter to a week YYYY-MM-DD (optional)
        session_id: Filter to a session (optional)
    """
    return _get("/api/orders", {
        "week_start_date": week_start_date or None,
        "session_id": session_id or None,
    })


@mcp.tool()
def generate_order(session_id: str, week_start_date: str) -> dict:
    """Generate a draft catering order for a session and week.
    Distributes students across menu items respecting dietary restrictions.

    Args:
        session_id: Session UUID
        week_start_date: Week start date YYYY-MM-DD (Monday)
    """
    return _post("/api/orders/generate", {
        "session_id": session_id, "week_start_date": week_start_date,
    })


@mcp.tool()
def update_order_status(
    order_id: str,
    status: str,
) -> dict:
    """Update an order's status through the workflow.

    Args:
        order_id: Order UUID
        status: One of: draft | generated | sent | confirmed | preparing |
                out_for_delivery | arrived | delivered | completed | cancelled
    """
    return _patch(f"/api/orders/{order_id}/status", {"status": status})


@mcp.tool()
def confirm_order_delivery(
    order_id: str,
    arrived_on_time: bool = True,
    items_correct: bool = True,
    missing_count: int = 0,
    quality_issue: bool = False,
    quality_description: str = "",
    notes: str = "",
) -> dict:
    """Confirm a catering order has been delivered and record delivery details.

    Args:
        order_id: Order UUID
        arrived_on_time: Did it arrive on time?
        items_correct: Were all items correct?
        missing_count: Number of missing meals (0 if none)
        quality_issue: Was there a quality problem?
        quality_description: Describe the quality issue if any
        notes: Manager notes about the delivery
    """
    return _post(f"/api/orders/{order_id}/confirm-delivery", {
        "arrivedOnTime": arrived_on_time, "itemsCorrect": items_correct,
        "missingCount": missing_count, "qualityIssue": quality_issue,
        "qualityDescription": quality_description, "notes": notes,
    })


@mcp.tool()
def send_order_email(order_id: str) -> dict:
    """Send the catering order email to the caterer and mark the order as sent.

    Args:
        order_id: Order UUID
    """
    return _post(f"/api/orders/{order_id}/send")


@mcp.tool()
def generate_order_from_selections(session_id: str, week_start_date: str) -> dict:
    """Generate an order based on existing student meal selections.
    Students without a selection get auto-assigned a compatible meal.

    Args:
        session_id: Session UUID
        week_start_date: Week start date YYYY-MM-DD
    """
    return _post("/api/orders/generate-from-selections", {
        "session_id": session_id, "week_start_date": week_start_date,
    })


# ══════════════════════════════════════════════════════════════════════════════
# MEAL REQUESTS
# ══════════════════════════════════════════════════════════════════════════════

@mcp.tool()
def list_meal_requests(
    student_id: str = "",
    session_id: str = "",
    week_start_date: str = "",
    status: str = "",
) -> dict:
    """List meal requests with optional filters.

    Args:
        student_id: Filter to a student
        session_id: Filter to a session
        week_start_date: Filter to a week YYYY-MM-DD
        status: Filter by status (pending | approved | denied | selected)
    """
    return _get("/api/meal-requests", {
        "student_id": student_id or None,
        "session_id": session_id or None,
        "week_start_date": week_start_date or None,
    })


@mcp.tool()
def approve_meal_request(request_id: str) -> dict:
    """Approve a single pending meal request.

    Args:
        request_id: Meal request UUID
    """
    return _patch(f"/api/meal-requests/{request_id}/status", {"status": "approved"})


@mcp.tool()
def approve_all_meal_requests(week_start_date: str) -> dict:
    """Approve all pending meal requests for a given week.

    Args:
        week_start_date: Week start date YYYY-MM-DD
    """
    return _post(f"/api/meal-requests/approve-all?week_start_date={week_start_date}")


@mcp.tool()
def deny_meal_request(request_id: str) -> dict:
    """Deny a meal request.

    Args:
        request_id: Meal request UUID
    """
    return _patch(f"/api/meal-requests/{request_id}/status", {"status": "denied"})


# ══════════════════════════════════════════════════════════════════════════════
# STUDENT SELECTIONS
# ══════════════════════════════════════════════════════════════════════════════

@mcp.tool()
def list_student_selections(
    student_id: str = "",
    session_id: str = "",
    week_start_date: str = "",
) -> dict:
    """List student meal selections (active, approved, or pending).

    Args:
        student_id: Filter to a student
        session_id: Filter to a session
        week_start_date: Filter to a week YYYY-MM-DD
    """
    return _get("/api/student-selections", {
        "student_id": student_id or None,
        "session_id": session_id or None,
        "week_start_date": week_start_date or None,
    })


@mcp.tool()
def set_student_meal_selection(
    student_id: str,
    session_id: str,
    week_start_date: str,
    menu_item_id: str,
) -> dict:
    """Set or update a student's meal selection for a session week.

    Args:
        student_id: Student UUID
        session_id: Session UUID
        week_start_date: Week start date YYYY-MM-DD
        menu_item_id: Menu item UUID
    """
    return _post("/api/student-selections", {
        "studentId": student_id, "sessionId": session_id,
        "weekStartDate": week_start_date, "requestedMenuItemId": menu_item_id,
    })


# ══════════════════════════════════════════════════════════════════════════════
# CATERER QUALITY MONITORING
# ══════════════════════════════════════════════════════════════════════════════

@mcp.tool()
def get_caterer_quality() -> dict:
    """Get quality metrics for all caterers: delivery issue rates, ratings, and trend."""
    return _get("/api/caterer-quality")


@mcp.tool()
def get_delivery_reports(limit: int = 20) -> dict:
    """Get recent delivery reports with issue details.

    Args:
        limit: Maximum number of reports to return (default 20)
    """
    return _get("/api/delivery-reports", {"limit": limit})


@mcp.tool()
def run_ai_quality_analysis(caterer_id: str = "") -> dict:
    """Run AI-powered quality analysis on delivery records from the last 8 weeks.
    Returns flags, severity levels, and recommendations.

    Args:
        caterer_id: Limit analysis to a specific caterer (optional)
    """
    return _post("/api/quality/ai-analysis", {"caterer_id": caterer_id or None})


# ══════════════════════════════════════════════════════════════════════════════
# CATERER PIPELINE (Onboarding)
# ══════════════════════════════════════════════════════════════════════════════

@mcp.tool()
def get_caterer_pipeline_overview() -> dict:
    """Get a summary of the caterer onboarding pipeline: request counts, outreach stats, and active caterers."""
    return _get("/api/caterer-pipeline")


@mcp.tool()
def list_caterer_requests(status: str = "") -> dict:
    """List caterer onboarding requests.

    Args:
        status: Filter by status: pending | approved | rejected | more_info (optional)
    """
    return _get("/api/caterer-requests", {"status": status or None})


@mcp.tool()
def get_caterer_request(request_id: str) -> dict:
    """Get full details of a caterer onboarding request.

    Args:
        request_id: Caterer request UUID
    """
    return _get(f"/api/caterer-requests/{request_id}")


@mcp.tool()
def approve_caterer_request(
    request_id: str,
    reviewed_by: str = "admin",
    send_approval_email: bool = True,
) -> dict:
    """Approve a caterer request: creates the caterer profile and imports their menu items.

    Args:
        request_id: Caterer request UUID
        reviewed_by: Name of reviewer
        send_approval_email: Send an approval email to the caterer (default True)
    """
    return _post(f"/api/caterer-requests/{request_id}/approve", {
        "reviewedBy": reviewed_by, "sendApprovalEmail": send_approval_email,
    })


@mcp.tool()
def reject_caterer_request(
    request_id: str,
    reason: str = "",
    reviewed_by: str = "admin",
    send_rejection_email: bool = False,
) -> dict:
    """Reject a caterer onboarding request.

    Args:
        request_id: Caterer request UUID
        reason: Rejection reason
        reviewed_by: Name of reviewer
        send_rejection_email: Send a rejection email to the caterer
    """
    return _post(f"/api/caterer-requests/{request_id}/reject", {
        "reason": reason, "reviewedBy": reviewed_by,
        "sendRejectionEmail": send_rejection_email,
    })


@mcp.tool()
def request_more_caterer_info(request_id: str, missing_fields: list[str]) -> dict:
    """Request additional information from a caterer before approving.

    Args:
        request_id: Caterer request UUID
        missing_fields: List of missing fields e.g. ["menu pricing", "dietary tags", "ABN"]
    """
    return _post(f"/api/caterer-requests/{request_id}/request-info", {
        "missingFields": missing_fields,
    })


@mcp.tool()
def check_caterer_inbox() -> dict:
    """Fetch new caterer reply emails via IMAP and create CatererRequest records.
    Requires IMAP_USER and IMAP_PASS environment variables to be configured.
    """
    return _post("/api/caterer-requests/check-inbox")


@mcp.tool()
def send_caterer_outreach(request_id: str, template_id: str = "") -> dict:
    """Send an outreach email to a caterer using an email template.

    Args:
        request_id: Caterer request UUID
        template_id: Email template UUID (uses default initial_outreach template if empty)
    """
    return _post(f"/api/caterer-requests/{request_id}/send-outreach", {
        "templateId": template_id or None,
    })


@mcp.tool()
def get_caterer_outreach_log() -> dict:
    """Get the log of all caterer outreach emails sent."""
    return _get("/api/caterer-outreach")


# ══════════════════════════════════════════════════════════════════════════════
# EMAIL TEMPLATES
# ══════════════════════════════════════════════════════════════════════════════

@mcp.tool()
def list_email_templates() -> dict:
    """List all active email templates (caterer outreach, approval, rejection, weekly orders)."""
    return _get("/api/email-templates")


@mcp.tool()
def get_email_template(template_id: str) -> dict:
    """Get a specific email template with full body and variables.

    Args:
        template_id: Template UUID
    """
    return _get(f"/api/email-templates/{template_id}")


@mcp.tool()
def create_email_template(
    name: str,
    subject: str,
    body: str,
    template_type: str = "custom",
    variables: list[str] = [],
) -> dict:
    """Create a new email template.

    Args:
        name: Template name
        subject: Email subject (can use {{Variable}} placeholders)
        body: Email body (can use {{Variable}} placeholders)
        template_type: One of: initial_outreach | follow_up | approval | rejection | weekly_order | missing_info | custom
        variables: List of variable names used in subject/body e.g. ["ContactName", "SchoolName"]
    """
    return _post("/api/email-templates", {
        "name": name, "subject": subject, "body": body,
        "type": template_type, "variables": variables,
    })


@mcp.tool()
def update_email_template(
    template_id: str,
    name: str = "",
    subject: str = "",
    body: str = "",
    variables: list[str] = [],
) -> dict:
    """Update an email template.

    Args:
        template_id: Template UUID
        name: New name (leave empty to keep existing)
        subject: New subject
        body: New body
        variables: Updated variable list
    """
    data: dict = {}
    if name:
        data["name"] = name
    if subject:
        data["subject"] = subject
    if body:
        data["body"] = body
    if variables:
        data["variables"] = variables
    return _put(f"/api/email-templates/{template_id}", data)


@mcp.tool()
def seed_default_email_templates() -> dict:
    """Seed the 6 default Catering email templates (initial outreach, follow-up,
    approval, rejection, weekly order, missing info)."""
    return _post("/api/email-templates/seed-defaults")


# ══════════════════════════════════════════════════════════════════════════════
# WEEKLY MENU CONFIGS
# ══════════════════════════════════════════════════════════════════════════════

@mcp.tool()
def list_weekly_menu_configs(session_id: str = "", week_start_date: str = "") -> dict:
    """List weekly menu configurations (which items are available per session per week).

    Args:
        session_id: Filter to a session
        week_start_date: Filter to a week YYYY-MM-DD
    """
    return _get("/api/weekly-menu-configs", {
        "session_id": session_id or None, "week_start_date": week_start_date or None,
    })


@mcp.tool()
def create_weekly_menu_config(
    session_id: str,
    week_start_date: str,
    available_item_ids: list[str],
    status: str = "open",
    lock_deadline: str = "",
) -> dict:
    """Set which menu items are available for a session in a specific week.

    Args:
        session_id: Session UUID
        week_start_date: Week start date YYYY-MM-DD
        available_item_ids: List of menu item UUIDs to make available
        status: 'open' or 'locked'
        lock_deadline: ISO datetime when student selections lock
    """
    return _post("/api/weekly-menu-configs", {
        "session_id": session_id, "week_start_date": week_start_date,
        "available_item_ids": available_item_ids, "status": status,
        "lock_deadline": lock_deadline or None,
    })


# ══════════════════════════════════════════════════════════════════════════════
# AI TOOLS
# ══════════════════════════════════════════════════════════════════════════════

@mcp.tool()
def ai_auto_fill(text: str) -> dict:
    """Parse natural language text and extract structured Catering data
    (schools, students, sessions, caterers, menu items, managers, absences, exclusions).
    Useful for bulk-importing from emails, spreadsheets, or free-form notes.

    Args:
        text: Natural language text to parse
    """
    return _post("/api/auto-fill", {"text": text, "source": "mcp"})


@mcp.tool()
def ai_chat(message: str, conversation_id: str = "mcp-session") -> dict:
    """Chat with the Catering AI data entry assistant. Supports conversational data entry
    for schools, students, caterers, and sessions.

    Args:
        message: Your message to the assistant
        conversation_id: Conversation thread ID (use same ID to continue a conversation)
    """
    return _post("/api/chat", {"text": message, "source": conversation_id})


@mcp.tool()
def ai_review_order(
    school_name: str,
    caterer_name: str,
    day: str,
    student_count: int,
    items: dict,
    dietary_notes: dict,
) -> dict:
    """Use AI to review a catering order for issues before sending.
    Checks meal counts, dietary coverage, and flags anything unusual.

    Args:
        school_name: School name
        caterer_name: Caterer name
        day: Day of week
        student_count: Number of students
        items: Dict of {meal_name: quantity} e.g. {"Spicy Miso Udon": 10, "Stir Fry": 8}
        dietary_notes: Dict of {dietary_tag: count} e.g. {"halal": 3, "gluten-free": 2}
    """
    return _post("/api/ai/review-order", {
        "school_name": school_name, "caterer_name": caterer_name, "day": day,
        "student_count": student_count, "items": items, "dietary_notes": dietary_notes,
    })


@mcp.tool()
def ai_suggest_caterer(session_id: str) -> dict:
    """Use AI to suggest the best available caterer for a session based on
    student dietary requirements, caterer ratings, and menu coverage.

    Args:
        session_id: Session UUID
    """
    return _post("/api/ai/suggest-caterer", {"session_id": session_id})


# ══════════════════════════════════════════════════════════════════════════════
# EMAIL LOG & SYSTEM
# ══════════════════════════════════════════════════════════════════════════════

@mcp.tool()
def get_email_log() -> dict:
    """Get the last 50 sent emails (orders, outreach, approvals)."""
    return _get("/api/email-log")


@mcp.tool()
def get_system_health() -> dict:
    """Check the API server health and AI key status."""
    return _get("/api/health")


@mcp.tool()
def set_ai_api_key(anthropic_api_key: str) -> dict:
    """Set the Anthropic API key at runtime for AI features.

    Args:
        anthropic_api_key: Your Anthropic API key (sk-ant-...)
    """
    return _post("/api/settings", {"anthropic_api_key": anthropic_api_key})


# ══════════════════════════════════════════════════════════════════════════════
# STUDENT FEEDBACK
# ══════════════════════════════════════════════════════════════════════════════

@mcp.tool()
def list_student_feedback(student_id: str = "") -> dict:
    """List student academic feedback records from staff.

    Args:
        student_id: Filter to a specific student (optional)
    """
    return _get("/api/student-feedback", {"student_id": student_id or None})


@mcp.tool()
def add_student_feedback(
    student_id: str,
    staff_name: str,
    session_id: str,
    week_start_date: str,
    subject: str,
    effort_grade: str,
    feedback_text: str = "",
) -> dict:
    """Record staff feedback for a student.

    Args:
        student_id: Student UUID
        staff_name: Staff member name
        session_id: Session UUID
        week_start_date: Week start date YYYY-MM-DD
        subject: Subject name
        effort_grade: Grade/effort level e.g. "A", "B+", "Excellent"
        feedback_text: Detailed feedback text
    """
    return _post("/api/student-feedback", {
        "student_id": student_id, "staff_name": staff_name,
        "session_id": session_id, "week_start_date": week_start_date,
        "subject": subject, "effort_grade": effort_grade, "feedback_text": feedback_text,
    })


# ══════════════════════════════════════════════════════════════════════════════
# PROCESS ABSENCE EMAILS
# ══════════════════════════════════════════════════════════════════════════════

@mcp.tool()
def process_absence_email(from_email: str, subject: str, body: str) -> dict:
    """Parse an absence notification email and automatically record the absence
    in the system. Identifies the student, date, and session from email content.

    Args:
        from_email: Sender email address (used to match parent)
        subject: Email subject
        body: Email body text
    """
    return _post("/api/emails/process-absence", {
        "from_email": from_email, "subject": subject, "body": body,
    })


# ══════════════════════════════════════════════════════════════════════════════
# RESOURCES
# ══════════════════════════════════════════════════════════════════════════════

@mcp.resource("catering://dashboard/summary")
def get_dashboard_summary() -> str:
    """Current dashboard summary: session workflow, pending requests, quality alerts."""
    workflow = _get("/api/sessions/workflow")
    quality = _get("/api/caterer-quality")
    sessions_data = workflow.get("sessions", []) if isinstance(workflow, dict) else []
    caterers_data = quality.get("caterers", []) if isinstance(quality, dict) else []
    unassigned = [s for s in sessions_data if s.get("workflowStatus") == "unassigned"]
    shortfalls = [s for s in sessions_data if s.get("workflowStatus") == "shortfall"]
    alerts = [c for c in caterers_data if c.get("alert")]
    lines = [
        f"Sessions: {len(sessions_data)} active",
        f"Unassigned caterers: {len(unassigned)}",
        f"Shortfall sessions: {len(shortfalls)}",
        f"Quality alerts: {len(alerts)} caterer(s)",
    ]
    if unassigned:
        lines.append("Unassigned: " + ", ".join(f"{s['school']} ({s['dayOfWeek']})" for s in unassigned[:5]))
    if alerts:
        lines.append("Quality alerts: " + ", ".join(c["name"] for c in alerts))
    return "\n".join(lines)


@mcp.resource("catering://caterers/all")
def get_all_caterers_resource() -> str:
    """All active caterers with their menu items and quality ratings."""
    caterers = _get("/api/caterers")
    if not isinstance(caterers, list):
        return "No caterers found."
    lines = []
    for c in caterers:
        lines.append(f"## {c['name']} (ID: {c['id']})")
        lines.append(f"Email: {c.get('email', '—')} | Phone: {c.get('phone', '—')}")
        lines.append(f"Quality rating: {c.get('qualityRating', 0)}/5 | Cost: ${c.get('costPerItem', 0):.2f}/item")
        items = c.get("menuItems", [])
        if items:
            lines.append(f"Menu ({len(items)} items):")
            for m in items[:8]:
                tags = ", ".join(m.get("dietaryTags", []))
                lines.append(f"  - {m['name']} (${m['estimatedCost']:.2f}) [{tags}]")
        lines.append("")
    return "\n".join(lines)


@mcp.resource("catering://schools/all")
def get_all_schools_resource() -> str:
    """All active schools with student counts and session summaries."""
    schools = _get("/api/schools")
    sessions = _get("/api/sessions")
    if not isinstance(schools, list):
        return "No schools found."
    lines = []
    for s in schools:
        school_sessions = [se for se in (sessions if isinstance(sessions, list) else []) if se.get("schoolId") == s["id"]]
        lines.append(f"## {s['name']} (ID: {s['id']})")
        lines.append(f"Address: {s.get('address', '—')}, {s.get('suburb', '')}")
        lines.append(f"Sessions: {len(school_sessions)} | Contact: {s.get('contactName', '—')}")
        for se in school_sessions:
            lines.append(f"  - {se['dayOfWeek']} {se.get('startTime', '')}–{se.get('endTime', '')} | Caterer: {se.get('caterer', 'Unassigned')} | Students: {se.get('studentCount', 0)}")
        lines.append("")
    return "\n".join(lines)


# ══════════════════════════════════════════════════════════════════════════════
# ENTRY POINT
# ══════════════════════════════════════════════════════════════════════════════

if __name__ == "__main__":
    mcp.run(transport="stdio")
