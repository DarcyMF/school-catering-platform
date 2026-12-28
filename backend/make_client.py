"""
Make.com webhook client for Catering.
Fires scenario triggers on key events (order status change, delivery confirmed).

Set these in .env:
  MAKE_WEBHOOK_ORDER_URL   = https://hook.eu2.make.com/xxxxxxxxxxxxxxxx
  MAKE_WEBHOOK_DELIVERY_URL = https://hook.eu2.make.com/yyyyyyyyyyyyyyyy
"""
import os, requests, threading

MAKE_ORDER_URL = os.getenv("MAKE_WEBHOOK_ORDER_URL", "")
MAKE_DELIVERY_URL = os.getenv("MAKE_WEBHOOK_DELIVERY_URL", "")


def _fire(url: str, payload: dict):
    if not url:
        print(f"[Make] Webhook URL not configured — skipping event: {payload.get('event', '?')}")
        return
    try:
        r = requests.post(url, json=payload, timeout=10)
        print(f"[Make] {payload.get('event')} → {r.status_code}")
    except Exception as e:
        print(f"[Make] webhook error: {e}")


def trigger_order_status(
    order_id: str,
    status: str,
    caterer_name: str = "",
    caterer_email: str = "",
    school: str = "",
    week_start: str = "",
    total_meals: int = 0,
):
    """Fire Make.com 'order_status_changed' webhook — fire and forget."""
    payload = {
        "event": "order_status_changed",
        "orderId": order_id,
        "status": status,
        "catererName": caterer_name,
        "catererEmail": caterer_email,
        "school": school,
        "weekStart": week_start,
        "totalMeals": total_meals,
    }
    threading.Thread(target=_fire, args=(MAKE_ORDER_URL, payload), daemon=True).start()


def trigger_delivery(
    order_id: str,
    caterer_name: str = "",
    caterer_email: str = "",
    school: str = "",
    arrived_on_time: bool = True,
    items_correct: bool = True,
    missing_count: int = 0,
    quality_issue: bool = False,
    manager_notes: str = "",
):
    """Fire Make.com 'delivery_confirmed' webhook — fire and forget."""
    payload = {
        "event": "delivery_confirmed",
        "orderId": order_id,
        "catererName": caterer_name,
        "catererEmail": caterer_email,
        "school": school,
        "arrivedOnTime": arrived_on_time,
        "itemsCorrect": items_correct,
        "missingCount": missing_count,
        "qualityIssue": quality_issue,
        "managerNotes": manager_notes,
    }
    threading.Thread(target=_fire, args=(MAKE_DELIVERY_URL, payload), daemon=True).start()
