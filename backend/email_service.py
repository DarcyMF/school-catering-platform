"""
Catering Email Integration Service
Fetches Catering-tagged emails from Gmail and extracts structured data via Claude.

Setup:
  1. Go to https://console.cloud.google.com/ -> Enable Gmail API
  2. Create OAuth 2.0 credentials -> Download as token.json
  3. Set GMAIL_TOKEN_PATH env var or place token.json in backend/

Usage:
  curl http://localhost:8000/api/emails/check
"""

import os, json, base64, re
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel

router = APIRouter(prefix="/api/emails", tags=["emails"])

class EmailCheckResponse(BaseModel):
    emails_found: int = 0
    extracted_data: dict = {}
    error: str = ""

SCOPES = ["https://www.googleapis.com/auth/gmail.readonly"]

def get_gmail_service():
    try:
        from google.auth.transport.requests import Request
        from google.oauth2.credentials import Credentials
        from google_auth_oauthlib.flow import InstalledAppFlow
        from googleapiclient.discovery import build
    except ImportError:
        return None, "google-api-python-client not installed"

    token_path = os.environ.get("GMAIL_TOKEN_PATH", "token.json")
    creds_path = os.environ.get("GMAIL_CREDS_PATH", "credentials.json")
    creds = None

    if os.path.exists(token_path):
        creds = Credentials.from_authorized_user_file(token_path, SCOPES)

    if not creds or not creds.valid:
        if creds and creds.expired and creds.refresh_token:
            creds.refresh(Request())
        else:
            if not os.path.exists(creds_path):
                return None, f"OAuth credentials not found at {creds_path}. Download from Google Cloud Console."
            flow = InstalledAppFlow.from_client_secrets_file(creds_path, SCOPES)
            creds = flow.run_local_server(port=0)
        with open(token_path, "w") as token:
            token.write(creds.to_json())

    service = build("gmail", "v1", credentials=creds)
    return service, None

@router.get("/check", response_model=EmailCheckResponse)
async def check_catering_emails(max_results: int = 10):
    service, error = get_gmail_service()
    if error:
        return EmailCheckResponse(error=error)

    try:
        # Search for Catering-tagged emails
        query = "from:catering OR subject:catering OR (label:Catering)"
        results = service.users().messages().list(userId="me", q=query, maxResults=max_results).execute()
        messages = results.get("messages", [])

        if not messages:
            return EmailCheckResponse(emails_found=0, extracted_data={"message": "No Catering emails found"})

        email_bodies = []
        for msg in messages:
            msg_data = service.users().messages().get(userId="me", id=msg["id"], format="full").execute()
            payload = msg_data.get("payload", {})
            parts = payload.get("parts", [payload])

            body_text = ""
            for part in parts:
                if part.get("mimeType") == "text/plain":
                    data = part.get("body", {}).get("data", "")
                    if data:
                        body_text += base64.urlsafe_b64decode(data).decode("utf-8", errors="replace")

            if body_text.strip():
                email_bodies.append(body_text)

        combined = "\n---\n".join(email_bodies)

        # Call Claude to extract data
        from .main import call_claude, AUTO_FILL_PROMPT
        result_text = call_claude(AUTO_FILL_PROMPT + combined)

        if "```json" in result_text:
            result_text = result_text.split("```json")[1].split("```")[0]
        elif "```" in result_text:
            result_text = result_text.split("```")[1].split("```")[0]

        extracted = json.loads(result_text.strip())

        return EmailCheckResponse(
            emails_found=len(messages),
            extracted_data=extracted,
        )
    except Exception as e:
        return EmailCheckResponse(error=str(e))
