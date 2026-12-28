"""
Order generation logic for Catering.
Matches students to menu items based on dietary restrictions and preferences.
"""

from typing import List, Dict, Any, Optional
from dataclasses import dataclass
import uuid

# ── Normalisation ─────────────────────────────────────────────────────────────

_RESTRICTION_ALIASES = {
    # spaces → hyphens
    "no beef":          "no-beef",
    "no fish":          "no-fish",
    "no pork":          "no-pork",
    "no shellfish":     "no-shellfish",
    "no red meat":      "no-red-meat",
    "no seafood":       "no-seafood",
    "gluten free":      "gluten-free",
    "dairy free":       "dairy-free",
    "nut free":         "nut-free",
    "egg free":         "egg-free",
    "soy free":         "soy-free",
    "sesame free":      "sesame-free",
    "shellfish free":   "shellfish-free",
    # alternate spellings
    "gf":               "gluten-free",
    "df":               "dairy-free",
    "nf":               "nut-free",
}

def _normalize(restriction: str) -> str:
    r = restriction.lower().strip()
    return _RESTRICTION_ALIASES.get(r, r)

def expand_restrictions(restrictions: list) -> list:
    """Normalize + split comma-separated restriction strings."""
    result = []
    for r in restrictions or []:
        for part in str(r).split(","):
            n = _normalize(part.strip())
            if n:
                result.append(n)
    return result


# ── Conflict map — what ingredients make a dish unsafe per restriction ────────

RESTRICTION_CONFLICTS: Dict[str, List[str]] = {
    "vegetarian":   ["chicken", "beef", "pork", "fish", "salmon", "tuna", "cod",
                     "meat", "bacon", "ham", "sausage", "turkey", "lamb", "prawn",
                     "shrimp", "crab", "lobster"],
    "vegan":        ["chicken", "beef", "pork", "fish", "salmon", "tuna", "meat",
                     "bacon", "ham", "sausage", "turkey", "lamb", "dairy", "egg",
                     "milk", "cheese", "butter", "cream", "honey"],
    "halal":        ["pork", "ham", "bacon", "alcohol", "wine", "beer", "lard"],
    "kosher":       ["pork", "shellfish", "crab", "lobster", "shrimp", "prawn"],
    "pescatarian":  ["chicken", "beef", "pork", "meat", "bacon", "ham",
                     "sausage", "turkey", "lamb"],
    "no-beef":      ["beef", "steak", "brisket", "mince"],
    "no-pork":      ["pork", "ham", "bacon", "salami", "prosciutto", "lard"],
    "no-fish":      ["fish", "salmon", "tuna", "cod", "snapper", "basa",
                     "barramundi", "trout", "tilapia"],
    "no-shellfish": ["shrimp", "prawn", "crab", "lobster", "crayfish",
                     "mussel", "oyster", "clam", "scallop"],
    "no-red-meat":  ["beef", "pork", "lamb", "steak", "mince", "bacon",
                     "ham", "sausage"],
    "no-seafood":   ["fish", "salmon", "tuna", "shrimp", "prawn", "crab",
                     "lobster", "seafood", "squid", "octopus", "mussel",
                     "oyster", "scallop"],
    "gluten-free":  ["gluten", "wheat", "barley", "rye", "pasta", "bread",
                     "noodles", "udon", "ramen", "soy sauce", "flour"],
    "dairy-free":   ["dairy", "milk", "cheese", "butter", "cream",
                     "yogurt", "ice cream", "whey"],
    "nut-free":     ["peanut", "almond", "cashew", "walnut", "pecan",
                     "hazelnut", "pistachio", "macadamia", "pine nut"],
    "egg-free":     ["egg", "mayonnaise"],
    "shellfish-free": ["shrimp", "prawn", "crab", "lobster", "crayfish",
                       "mussel", "oyster", "clam", "scallop"],
    "soy-free":     ["soy", "tofu", "tempeh", "miso", "edamame"],
    "sesame-free":  ["sesame", "tahini"],
}

# Restrictions that require the item to carry a matching dietary tag.
# For everything else a conflict-ingredient check is sufficient.
REQUIRES_POSITIVE_TAG: Dict[str, List[str]] = {
    "vegetarian":  ["vegetarian", "vo", "vegan"],
    "vegan":       ["vegan"],
    "gluten-free": ["gluten-free"],
    "dairy-free":  ["dairy-free"],
    "nut-free":    ["nut-free"],
    "halal":       ["halal"],
    "kosher":      ["kosher"],
}

GENERIC_PREFERENCE_KEYWORDS = [
    "chicken", "beef", "rice", "pasta", "noodle",
    "burger", "wrap", "sushi", "burrito",
]


# ── Core safety check ─────────────────────────────────────────────────────────

def is_vo_assignment(menu_item: Dict[str, Any], restrictions: List[str]) -> bool:
    """
    Returns True when a vegetarian student is being assigned a VO (Vegetarian Option)
    item — meaning the caterer will provide a vegetarian version of the dish.
    Only applies for "vegetarian" restriction, not "vegan" (which is stricter).
    """
    item_tags = {t.lower() for t in menu_item.get("dietary_tags", []) or []}
    return (
        "vegetarian" in restrictions
        and "vegan" not in restrictions
        and "vo" in item_tags
        and "vegetarian" not in item_tags
        and "vegan" not in item_tags
    )


def menu_item_meets_restrictions(
    menu_item: Dict[str, Any],
    student_restrictions: List[str],
) -> bool:
    """
    Hard filter: returns True only if the item is provably safe for the student.

    Two-stage check:
      1. Positive tag requirement — some restrictions (vegetarian, halal, gluten-free
         etc.) require the item to carry the matching dietary tag.
      2. Ingredient conflict check — the item's name, description, and contains list
         must not include any ingredient that conflicts with the restriction.

    Special case: VO (Vegetarian Option) items pass for vegetarian (not vegan) students.
    The caterer will provide a vegetarian version of the dish, so Stage 2 is skipped —
    the base dish intentionally contains meat.
    """
    if not student_restrictions:
        return True

    restrictions = expand_restrictions(student_restrictions)
    item_tags = {t.lower() for t in menu_item.get("dietary_tags", []) or []}
    item_contains = [c.lower() for c in menu_item.get("contains", []) or []]
    item_name = menu_item.get("name", "").lower()
    item_desc = menu_item.get("description", "").lower()
    searchable = f"{item_name} {item_desc} {' '.join(item_contains)}"

    for restriction in restrictions:
        if restriction == "opted-out-of-catering":
            return False

        # ── Stage 1: positive tag requirement ────────────────────────────────
        required_tags = REQUIRES_POSITIVE_TAG.get(restriction)
        if required_tags:
            if not any(t in item_tags for t in required_tags):
                return False
            # VO items are safe for vegetarian (not vegan) students.
            # The caterer provides a vegetarian version, so skip Stage 2 for this
            # restriction — the meat in the base dish is expected and will be replaced.
            if restriction == "vegetarian" and "vo" in item_tags and "vegan" not in item_tags and "vegetarian" not in item_tags:
                continue

        # ── Stage 2: ingredient conflict check ───────────────────────────────
        conflicts = RESTRICTION_CONFLICTS.get(restriction, [])
        for conflict in conflicts:
            if conflict in item_contains or conflict in searchable:
                return False

    return True


def get_compatible_items(
    menu_items: List[Dict[str, Any]],
    student_restrictions: List[str],
) -> List[Dict[str, Any]]:
    return [
        item for item in menu_items
        if menu_item_meets_restrictions(item, student_restrictions)
    ]


# ── Scoring ───────────────────────────────────────────────────────────────────

def score_menu_item_for_student(
    menu_item: Dict[str, Any],
    student: Dict[str, Any],
    current_usage: int = 0,
) -> float:
    text = f"{menu_item.get('name', '')} {menu_item.get('description', '')}".lower()
    score = 0.0

    for pref in student.get("taste_preferences", []) or []:
        pref_text = str(pref).lower().replace("-", " ").strip()
        if pref_text and pref_text in text:
            score += 5

    tags = {t.lower() for t in menu_item.get("dietary_tags", []) or []}
    expanded = expand_restrictions(student.get("dietary_restrictions", []) or [])
    score += sum(1 for r in expanded if r in tags)

    restrictions = student.get("dietary_restrictions", []) or []
    if not restrictions and any(k in text for k in GENERIC_PREFERENCE_KEYWORDS):
        score += 1

    return score - (current_usage * 0.35)


# ── Distribution ──────────────────────────────────────────────────────────────

def distribute_students_to_items(
    students: List[Dict[str, Any]],
    menu_items: List[Dict[str, Any]],
    session_id: str,
    week_start: str,
    student_selections: Optional[Dict[str, str]] = None,
) -> List[Dict[str, Any]]:
    """
    Assign every student a menu item.

    Priority order:
      1. Student's own meal request (if compatible and safe).
      2. Best safe item by score + variety for dietary-restricted students.
      3. Best safe item by score + variety for standard students.

    Students with no safe item are returned as UNASSIGNED (quantity=0).
    Opted-out students must be filtered by the caller before this function.
    """
    if not menu_items:
        return []

    available_items = [i for i in menu_items if i.get("available", True)]
    if not available_items:
        return []

    menu_item_map = {item["id"]: item for item in available_items}
    order_items: List[Dict[str, Any]] = []
    item_usage: Dict[str, int] = {item["id"]: 0 for item in available_items}
    assigned: set = set()

    # ── Phase 1: honour meal requests ────────────────────────────────────────
    if student_selections:
        for student_id, menu_item_id in student_selections.items():
            student = next((s for s in students if s["id"] == student_id), None)
            if not student or student_id in assigned:
                continue
            if student.get("opted_out_of_catering"):
                continue
            selected_item = menu_item_map.get(menu_item_id)
            if not selected_item:
                continue
            restrictions = student.get("dietary_restrictions") or []
            if not menu_item_meets_restrictions(selected_item, restrictions):
                # Request is unsafe — fall through to auto-assign below
                continue
            item_usage[menu_item_id] = item_usage.get(menu_item_id, 0) + 1
            assigned.add(student_id)
            expanded_r = expand_restrictions(restrictions)
            if is_vo_assignment(selected_item, expanded_r):
                sel_note = "VEGETARIAN VERSION REQUIRED — please provide the vegetarian alternative for this dish."
            else:
                sel_note = f"Student selected: {selected_item['name']}"
            order_items.append({
                "id": f"oi-{uuid.uuid4().hex[:8]}",
                "student_id": student_id,
                "student_name": student["name"],
                "menu_item_id": menu_item_id,
                "menu_item_name": selected_item["name"],
                "quantity": 1,
                "unit_price": selected_item.get("estimated_cost", 10.0),
                "dietary_tags": restrictions,
                "notes": sel_note,
            })

    # ── Phase 2: auto-assign remaining students ───────────────────────────────
    remaining = [
        s for s in students
        if s["id"] not in assigned and not s.get("opted_out_of_catering")
    ]

    # Dietary-restricted students first (most constrained → least likely to find a match)
    dietary = [s for s in remaining if s.get("dietary_restrictions")]
    standard = [s for s in remaining if not s.get("dietary_restrictions")]

    for student in dietary + standard:
        restrictions = student.get("dietary_restrictions") or []
        safe_items = get_compatible_items(available_items, restrictions)

        if not safe_items:
            expanded = expand_restrictions(restrictions)
            order_items.append({
                "id": f"unassigned-{uuid.uuid4().hex[:8]}",
                "student_id": student["id"],
                "student_name": student["name"],
                "menu_item_id": None,
                "menu_item_name": "UNASSIGNED",
                "quantity": 0,
                "unit_price": 0.0,
                "dietary_tags": restrictions,
                "notes": (
                    f"NO SAFE MEAL — no menu item is safe for: "
                    f"{', '.join(expanded or restrictions)}"
                ),
            })
            continue

        safe_items.sort(
            key=lambda x: score_menu_item_for_student(x, student, item_usage.get(x["id"], 0)),
            reverse=True,
        )
        chosen = safe_items[0]
        item_usage[chosen["id"]] = item_usage.get(chosen["id"], 0) + 1

        expanded = expand_restrictions(restrictions)
        if is_vo_assignment(chosen, expanded):
            note = "VEGETARIAN VERSION REQUIRED — please provide the vegetarian alternative for this dish."
        elif restrictions:
            note = f"Dietary: {', '.join(expanded)}"
        else:
            note = ""

        order_items.append({
            "id": f"oi-{uuid.uuid4().hex[:8]}",
            "student_id": student["id"],
            "student_name": student["name"],
            "menu_item_id": chosen["id"],
            "menu_item_name": chosen["name"],
            "quantity": 1,
            "unit_price": chosen.get("estimated_cost", 10.0),
            "dietary_tags": restrictions,
            "notes": note,
        })

    return order_items


# ── Summary ───────────────────────────────────────────────────────────────────

def generate_order_summary(order_items: List[Dict[str, Any]]) -> Dict[str, Any]:
    assigned = [oi for oi in order_items if oi.get("quantity", 0) > 0]
    item_counts: Dict[str, int] = {}
    for oi in assigned:
        name = oi["menu_item_name"]
        item_counts[name] = item_counts.get(name, 0) + 1

    total_cost = sum(
        oi["unit_price"] * oi["quantity"]
        for oi in assigned
    )
    return {
        "total_meals": len(assigned),
        "total_cost": round(total_cost, 2),
        "item_counts": item_counts,
    }
