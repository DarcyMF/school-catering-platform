"""
AI-powered conversational data entry for Catering.
This is the main chat handler - no more fallback parsers.
"""

import json
import os
import re
from typing import Dict, Any, List, Optional
from pydantic import BaseModel, Field, validator

ANTHROPIC_API_KEY = os.environ.get("ANTHROPIC_API_KEY", "")
ANTHROPIC_MODEL = os.environ.get("ANTHROPIC_MODEL", "claude-haiku-4-5-20251001")
_RUNTIME_KEY = ""

def set_runtime_api_key(key: str):
    global _RUNTIME_KEY
    _RUNTIME_KEY = key.strip()

def _effective_key() -> str:
    return _RUNTIME_KEY or ANTHROPIC_API_KEY

class ExtractedSchool(BaseModel):
    name: str = Field(..., min_length=2, max_length=200)
    address: str = Field(default="", max_length=500)
    session_days: List[str] = Field(default_factory=list)
    start_time: str = Field(default="15:30", pattern=r"^\d{1,2}:\d{2}$")
    end_time: str = Field(default="17:30", pattern=r"^\d{1,2}:\d{2}$")
    dinner_break_time: str = Field(default="16:15", pattern=r"^\d{1,2}:\d{2}$")
    building: str = Field(default="", max_length=100)
    room: str = Field(default="", max_length=50)
    caterer: str = Field(default="", max_length=200)
    
    @validator('session_days')
    def validate_days(cls, v):
        valid_days = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"]
        return [day for day in v if day in valid_days]

class ExtractedMenuItem(BaseModel):
    name: str = Field(..., min_length=1, max_length=200)
    price: float = Field(..., gt=0)
    dietary_tags: List[str] = Field(default_factory=list)

class ExtractedCaterer(BaseModel):
    name: str = Field(..., min_length=2, max_length=200)
    email: str = Field(default="", max_length=200)
    phone: str = Field(default="", max_length=50)
    contact_person: str = Field(default="", max_length=200)
    menu_items: List[ExtractedMenuItem] = Field(default_factory=list)

class ExtractedStudent(BaseModel):
    name: str = Field(..., min_length=2, max_length=200)
    school: str = Field(default="", max_length=200)
    year_level: int = Field(default=10, ge=7, le=12)
    dietary: List[str] = Field(default_factory=list)
    taste_preferences: List[str] = Field(default_factory=list)

class ExtractedManager(BaseModel):
    name: str = Field(..., min_length=2, max_length=200)
    phone: str = Field(default="", max_length=50)
    email: str = Field(default="", max_length=200)
    school: str = Field(default="", max_length=200)

class ExtractedData(BaseModel):
    schools: List[ExtractedSchool] = Field(default_factory=list)
    students: List[ExtractedStudent] = Field(default_factory=list)
    caterers: List[ExtractedCaterer] = Field(default_factory=list)
    managers: List[ExtractedManager] = Field(default_factory=list)


def validate_and_clean_data(raw_data: Dict[str, Any]) -> Dict[str, List[Dict]]:
    clean_data = {"schools": [], "students": [], "caterers": [], "managers": []}
    errors = []
    
    if "schools" in raw_data and raw_data["schools"]:
        for i, school_data in enumerate(raw_data["schools"]):
            try:
                school = ExtractedSchool(**school_data)
                clean_data["schools"].append(school.model_dump())
            except Exception as e:
                errors.append(f"School {i+1}: {str(e)}")
                try:
                    school = ExtractedSchool(name=school_data.get("name", "Unknown School"))
                    clean_data["schools"].append(school.model_dump())
                except:
                    pass
    
    if "students" in raw_data and raw_data["students"]:
        for i, student_data in enumerate(raw_data["students"]):
            try:
                student = ExtractedStudent(**student_data)
                clean_data["students"].append(student.model_dump())
            except Exception as e:
                errors.append(f"Student {i+1}: {str(e)}")
                try:
                    student = ExtractedStudent(name=student_data.get("name", "Unknown Student"))
                    clean_data["students"].append(student.model_dump())
                except:
                    pass
    
    if "caterers" in raw_data and raw_data["caterers"]:
        for i, caterer_data in enumerate(raw_data["caterers"]):
            try:
                if "menu_items" in caterer_data and caterer_data["menu_items"]:
                    valid_menu_items = []
                    for j, menu_item in enumerate(caterer_data["menu_items"]):
                        try:
                            item = ExtractedMenuItem(**menu_item)
                            valid_menu_items.append(item.model_dump())
                        except Exception as e:
                            errors.append(f"Caterer {i+1} Menu Item {j+1}: {str(e)}")
                    caterer_data["menu_items"] = valid_menu_items
                
                caterer = ExtractedCaterer(**caterer_data)
                clean_data["caterers"].append(caterer.model_dump())
            except Exception as e:
                errors.append(f"Caterer {i+1}: {str(e)}")
                try:
                    caterer = ExtractedCaterer(name=caterer_data.get("name", "Unknown Caterer"))
                    clean_data["caterers"].append(caterer.model_dump())
                except:
                    pass
    
    if "managers" in raw_data and raw_data["managers"]:
        for i, manager_data in enumerate(raw_data["managers"]):
            try:
                manager = ExtractedManager(**manager_data)
                clean_data["managers"].append(manager.model_dump())
            except Exception as e:
                errors.append(f"Manager {i+1}: {str(e)}")
                try:
                    manager = ExtractedManager(name=manager_data.get("name", "Unknown Manager"))
                    clean_data["managers"].append(manager.model_dump())
                except:
                    pass
    
    return clean_data, errors

CONVERSATION_SYSTEM_PROMPT = """You are Catering's intelligent data entry assistant. You help school administrators set up tutoring programs by collecting information about schools, students, caterers, and sessions.

YOUR PERSONALITY:
- Be conversational and friendly, not robotic
- Think step by step but don't be pedantic
- Extract data intelligently from natural language
- Remember context across the conversation
- Ask clarifying questions when needed
- Be helpful and efficient

WHAT YOU CAN DO:
1. Add schools with sessions (days, times, locations)
2. Add students with their details (year level, dietary restrictions)
3. Add caterers with menus and contact info
4. Add on-site managers

RULES FOR EXTRACTION:
- Extract ALL information from each user message
- Don't ask for one thing at a time if they give you multiple
- Dietary restrictions: vegetarian, vegan, halal, kosher, gluten-free, dairy-free, nut-free, pescatarian, no-pork, no-beef
- Year levels: 7-12
- Session days: Monday, Tuesday, Wednesday, Thursday, Friday

HANDLING CORRECTIONS:
- "Actually...", "Wait...", "No...", "Change that..." → Acknowledge and fix
- "Back" or "Undo" → Remove last item added and ask what to do instead
- "Done" or "Finish" → Show summary of everything collected

CONVERSATION FLOW:
1. Start friendly, explain what you can do
2. Let user describe what they want in natural language
3. Extract and confirm what you understood
4. Ask for missing critical info only
5. Allow corrections anytime
6. When user says "done", summarize all data for confirmation

OUTPUT FORMAT - Always respond with valid JSON:
{
  "response": "Your conversational reply to the user (can use markdown)",
  "thinking": "Brief note on what you understood/extracted",
  "data_extracted": {
    "schools": [{"name": "...", "address": "...", "session_days": [...], "start_time": "...", "end_time": "...", "caterer": "..."}],
    "students": [{"name": "...", "school": "...", "year_level": 10, "dietary": [], "taste_preferences": []}],
    "caterers": [{"name": "...", "email": "...", "phone": "...", "menu_items": [{"name": "...", "price": 12, "dietary_tags": []}]}],
    "managers": [{"name": "...", "phone": "...", "email": "...", "school": "..."}]
  },
  "needs_clarification": false,
  "clarification_question": null,
  "is_done": false,
  "last_action": "added_school" | "added_student" | "added_caterer" | "correction" | "undo" | "summary"
}

IMPORTANT:
- Be proactive - if they say "3 students: Sarah veg, Tom, Mia halal" extract ALL THREE immediately
- Don't ask repetitive questions
- If they say "Park School, Tuesday sessions 3:30-5:30" extract school AND session info in one go
- When uncertain, ask specifically: "Just to confirm, Sarah's dietary restriction is vegetarian - correct?"
- Remember: Australian schools, Year 7-12, after-school tutoring with dinner catering
"""

def call_anthropic_chat(messages: list, max_tokens: int = 2000) -> str:
    import anthropic

    key = _effective_key()
    if not key:
        raise Exception("No Anthropic API key configured. Add one in Settings or set ANTHROPIC_API_KEY in .env.")

    client = anthropic.Anthropic(api_key=key)
    response = client.messages.create(
        model=ANTHROPIC_MODEL,
        max_tokens=max_tokens,
        system=CONVERSATION_SYSTEM_PROMPT,
        messages=messages,
    )
    return response.content[0].text

class ConversationMemory:
    """Simple in-memory storage for conversation state."""
    def __init__(self):
        self.messages = []
        self.collected_data = {
            "schools": [],
            "students": [],
            "caterers": [],
            "managers": []
        }
        self.last_action = None
    
    def add_user_message(self, content: str):
        self.messages.append({"role": "user", "content": content})
    
    def add_assistant_message(self, content: str):
        self.messages.append({"role": "assistant", "content": content})
    
    def get_messages_for_api(self):
        return self.messages
    
    def merge_extracted_data(self, new_data: Dict):
        for key in ["schools", "students", "caterers", "managers"]:
            if key in new_data and new_data[key]:
                for item in new_data[key]:
                    if not self._item_exists(key, item):
                        self.collected_data[key].append(item)
    
    def _item_exists(self, key: str, item: Dict) -> bool:
        existing = self.collected_data[key]
        name_field = "name"
        return any(e.get(name_field) == item.get(name_field) for e in existing)
    
    def undo_last(self):
        if self.last_action and self.last_action.startswith("added_"):
            key = self.last_action.replace("added_", "") + "s"
            if key in self.collected_data and self.collected_data[key]:
                removed = self.collected_data[key].pop()
                return removed
        return None

# Global conversation storage (replace with Redis/DB in production)
conversations: Dict[str, ConversationMemory] = {}

def get_or_create_conversation(conv_id: str) -> ConversationMemory:
    if conv_id not in conversations:
        conversations[conv_id] = ConversationMemory()
        # Add welcome message
        conversations[conv_id].add_assistant_message(json.dumps({
            "response": "Hi! I'm here to help you set up your Catering tutoring program. You can add schools, students, caterers, and sessions all through natural conversation.\n\n**What would you like to do?** Just tell me!\n\nFor example:\n• \"Add Park School with Tuesday and Thursday sessions 3:30-5:30pm\"\n• \"Add 3 students: Sarah Chen Year 10 vegetarian, Tom Lee Year 11, Mia Park Year 9 halal\"\n• \"Add caterer Sushi Kitchen with Teriyaki Salmon $14 and Chicken Katsu $12\"",
            "data_extracted": {"schools": [], "students": [], "caterers": [], "managers": []},
            "needs_clarification": False,
            "is_done": False,
            "last_action": "welcome"
        }))
    return conversations[conv_id]

def handle_chat_message(conv_id: str, user_message: str) -> Dict[str, Any]:
    """Main entry point for chat messages."""
    
    conv = get_or_create_conversation(conv_id)
    conv.add_user_message(user_message)
    
    user_lower = user_message.lower().strip()
    
    # Handle special commands
    if user_lower in ["done", "finish", "complete", "that's all"]:
        return _generate_summary(conv)
    
    if user_lower in ["back", "undo", "remove last", "delete last"]:
        removed = conv.undo_last()
        if removed:
            name = removed.get("name", "item")
            conv.add_assistant_message(json.dumps({
                "response": f"Removed {name}. What would you like to do instead?",
                "data_extracted": conv.collected_data,
                "needs_clarification": False,
                "is_done": False,
                "last_action": "undo"
            }))
            return {
                "response": f"Removed {name}. What would you like to do instead?",
                "done": False,
                "data": conv.collected_data
            }
        return {
            "response": "Nothing to undo. What would you like to add?",
            "done": False,
            "data": conv.collected_data
        }
    
    # Handle corrections
    correction_words = ["actually", "wait", "no", "change", "not", "instead", "make it", "should be", "correction"]
    is_correction = any(w in user_lower for w in correction_words)
    
    # Call AI
    try:
        ai_response = call_anthropic_chat(conv.get_messages_for_api())
        parsed = json.loads(ai_response)
        
        if "data_extracted" in parsed:
            clean_data, validation_errors = validate_and_clean_data(parsed["data_extracted"])
            if validation_errors:
                print(f"Validation warnings: {validation_errors}")
            conv.merge_extracted_data(clean_data)
        
        # Track last action
        if "last_action" in parsed:
            conv.last_action = parsed["last_action"]
        
        # Add AI response to memory (store full response)
        conv.add_assistant_message(ai_response)
        
        # Prepare response for frontend
        response_text = parsed.get("response", "Tell me more about what you'd like to add.")
        
        return {
            "response": response_text,
            "done": parsed.get("is_done", False),
            "data": conv.collected_data if parsed.get("is_done") else None,
            "needs_clarification": parsed.get("needs_clarification", False)
        }
        
    except Exception as e:
        error_msg = str(e)
        if "403" in error_msg or "401" in error_msg:
            return {
                "response": "API authentication failed. Please check your ANTHROPIC_API_KEY in the .env file.",
                "done": False,
                "data": None,
                "error": error_msg
            }
        elif "model" in error_msg.lower():
            return {
                "response": f"AI model error: {error_msg}. The model may not be available. Try a different model in the .env file.",
                "done": False,
                "data": None,
                "error": error_msg
            }
        else:
            return {
                "response": f"I'm having trouble right now. Error: {error_msg[:200]}. Let me try a simpler approach - just tell me what you'd like to add.",
                "done": False,
                "data": None,
                "error": error_msg
            }

def _generate_summary(conv: ConversationMemory) -> Dict[str, Any]:
    """Generate final summary when user is done."""
    data = conv.collected_data
    
    summary_parts = []
    if data["schools"]:
        summary_parts.append(f"{len(data['schools'])} school(s)")
    if data["students"]:
        summary_parts.append(f"{len(data['students'])} student(s)")
    if data["caterers"]:
        summary_parts.append(f"{len(data['caterers'])} caterer(s)")
    if data["managers"]:
        summary_parts.append(f"{len(data['managers'])} manager(s)")
    
    if not summary_parts:
        return {
            "response": "I don't have any data collected yet. Tell me what you'd like to add!",
            "done": False,
            "data": None
        }
    
    summary = "**Ready to import:** " + ", ".join(summary_parts) + ".\n\n"
    
    if data["schools"]:
        summary += "**Schools:**\n" + "\n".join([f"• {s.get('name', 'Unknown')}" for s in data["schools"]]) + "\n\n"
    if data["students"]:
        summary += "**Students:**\n" + "\n".join([f"• {s.get('name', 'Unknown')} (Year {s.get('year_level', '?')})" for s in data["students"]]) + "\n\n"
    if data["caterers"]:
        summary += "**Caterers:**\n" + "\n".join([f"• {c.get('name', 'Unknown')}" for c in data["caterers"]]) + "\n\n"
    
    summary += "Type **confirm** to save everything, **back** to make changes, or keep adding more."
    
    return {
        "response": summary,
        "done": True,
        "data": data
    }

# Export for use in main.py
__all__ = ['handle_chat_message', 'get_or_create_conversation', 'ConversationMemory']
