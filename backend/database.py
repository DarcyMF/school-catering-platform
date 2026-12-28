"""
Database models and connection for Catering backend.
Uses SQLite for development, can be swapped to PostgreSQL for production.
"""

from sqlalchemy import create_engine, Column, String, Integer, Float, Boolean, DateTime, ForeignKey, Table, JSON, Text, inspect, text
from sqlalchemy.ext.declarative import declarative_base
from sqlalchemy.orm import sessionmaker, relationship
from datetime import datetime
import os

# Database URL - SQLite for now, PostgreSQL in production
DATABASE_URL = os.environ.get("DATABASE_URL", "sqlite:///./catering.db")

engine = create_engine(
    DATABASE_URL,
    connect_args={"check_same_thread": False} if DATABASE_URL.startswith("sqlite") else {},
    echo=False
)

SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
Base = declarative_base()

# Association tables for many-to-many relationships
student_session = Table(
    "student_session",
    Base.metadata,
    Column("student_id", String, ForeignKey("students.id")),
    Column("session_id", String, ForeignKey("sessions.id"))
)

class School(Base):
    __tablename__ = "schools"

    id = Column(String, primary_key=True)
    name = Column(String, nullable=False)
    address = Column(String)
    suburb = Column(String)
    state = Column(String, default="QLD")
    postcode = Column(String)
    campus = Column(String)
    is_active = Column(Boolean, default=True)
    contact_name = Column(String)
    contact_email = Column(String)
    contact_phone = Column(String)
    notes = Column(Text)
    latitude = Column(Float)
    longitude = Column(Float)
    formatted_address = Column(String)
    place_id = Column(String)
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

    default_send_time = Column(String, default="06:00")
    default_lock_deadline = Column(String, default="Wednesday 23:59")

    sessions = relationship("Session", back_populates="school")
    students = relationship("Student", back_populates="school")

class Student(Base):
    __tablename__ = "students"
    
    id = Column(String, primary_key=True)
    name = Column(String, nullable=False)
    school_id = Column(String, ForeignKey("schools.id"))
    year_level = Column(Integer)
    dietary_restrictions = Column(JSON, default=list)
    opted_out_of_catering = Column(Boolean, default=False)
    taste_preferences = Column(JSON, default=list)
    notes = Column(Text)
    parent_name = Column(String)
    parent_email = Column(String)
    parent_phone = Column(String)
    student_email = Column(String)
    is_active = Column(Boolean, default=True)
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)
    
    school = relationship("School", back_populates="students")
    sessions = relationship("Session", secondary=student_session, back_populates="students")
    attendances = relationship("Attendance", back_populates="student")

class Caterer(Base):
    __tablename__ = "caterers"
    
    id = Column(String, primary_key=True)
    name = Column(String, nullable=False)
    email = Column(String)
    phone = Column(String)
    contact_person = Column(String)
    address = Column(String)
    notes = Column(Text)
    quality_rating = Column(Integer, default=3)
    minimum_order_quantity = Column(Integer, default=0)
    cost_per_item = Column(Float, default=0.0)
    delivery_cost = Column(Float, default=0.0)
    is_active = Column(Boolean, default=True)
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)
    
    menu_items = relationship("MenuItem", back_populates="caterer")
    sessions = relationship("Session", back_populates="caterer")
    orders = relationship("Order", back_populates="caterer")

class MenuItem(Base):
    __tablename__ = "menu_items"
    
    id = Column(String, primary_key=True)
    caterer_id = Column(String, ForeignKey("caterers.id"))
    name = Column(String, nullable=False)
    description = Column(String)
    dietary_tags = Column(JSON, default=list)
    contains = Column(JSON, default=list)
    estimated_cost = Column(Float, default=10.0)
    available = Column(Boolean, default=True)
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)
    
    caterer = relationship("Caterer", back_populates="menu_items")
    order_items = relationship("OrderItem", back_populates="menu_item")

class Session(Base):
    __tablename__ = "sessions"
    
    id = Column(String, primary_key=True)
    school_id = Column(String, ForeignKey("schools.id"))
    caterer_id = Column(String, ForeignKey("caterers.id"))
    manager_id = Column(String, ForeignKey("onsite_managers.id"))
    name = Column(String)
    day_of_week = Column(String)
    start_time = Column(String)
    end_time = Column(String)
    dinner_break_time = Column(String, default="16:15")
    delivery_time = Column(String)
    delivery_instructions = Column(Text)
    building = Column(String)
    room = Column(String)
    location_notes = Column(Text)
    student_capacity = Column(Integer, default=30)
    status = Column(String, default="active")  # active, inactive, cancelled
    is_active = Column(Boolean, default=True)
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)
    
    school = relationship("School", back_populates="sessions")
    caterer = relationship("Caterer", back_populates="sessions")
    manager = relationship("OnsiteManager")
    students = relationship("Student", secondary=student_session, back_populates="sessions")
    orders = relationship("Order", back_populates="session")
    attendances = relationship("Attendance", back_populates="session")

class OnsiteManager(Base):
    __tablename__ = "onsite_managers"
    
    id = Column(String, primary_key=True)
    name = Column(String, nullable=False)
    email = Column(String)
    phone = Column(String)
    emergency_phone = Column(String)
    school_id = Column(String, ForeignKey("schools.id"))
    default_day_of_week = Column(String, default="Monday")
    availability_notes = Column(Text)
    is_active = Column(Boolean, default=True)
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

class Order(Base):
    __tablename__ = "orders"
    
    id = Column(String, primary_key=True)
    session_id = Column(String, ForeignKey("sessions.id"))
    caterer_id = Column(String, ForeignKey("caterers.id"))
    week_start_date = Column(String, nullable=False)
    status = Column(String, default="draft")  # draft, generated, sent, confirmed, preparing, out_for_delivery, arrived, delivered, completed, cancelled
    delivery_notes = Column(Text)
    total_meals = Column(Integer, default=0)
    total_cost = Column(Float, default=0.0)
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)
    generated_at = Column(DateTime)
    sent_at = Column(DateTime)
    confirmed_at = Column(DateTime)
    preparing_at = Column(DateTime)
    out_for_delivery_at = Column(DateTime)
    arrived_at = Column(DateTime)
    delivered_at = Column(DateTime)
    completed_at = Column(DateTime)
    cancelled_at = Column(DateTime)
    manager_id = Column(String, ForeignKey("onsite_managers.id"))
    manager_notes = Column(Text)
    delivery_issues = Column(JSON, default=list)
    
    session = relationship("Session", back_populates="orders")
    caterer = relationship("Caterer", back_populates="orders")
    manager = relationship("OnsiteManager")
    items = relationship("OrderItem", back_populates="order", cascade="all, delete-orphan")

class OrderItem(Base):
    __tablename__ = "order_items"
    
    id = Column(String, primary_key=True)
    order_id = Column(String, ForeignKey("orders.id"))
    menu_item_id = Column(String, ForeignKey("menu_items.id"))
    student_id = Column(String, ForeignKey("students.id"))
    quantity = Column(Integer, default=1)
    unit_price = Column(Float, default=0.0)
    dietary_tags = Column(JSON, default=list)
    notes = Column(String)
    created_at = Column(DateTime, default=datetime.utcnow)
    
    order = relationship("Order", back_populates="items")
    menu_item = relationship("MenuItem", back_populates="order_items")
    student = relationship("Student")

class Attendance(Base):
    __tablename__ = "attendance"
    
    id = Column(String, primary_key=True)
    student_id = Column(String, ForeignKey("students.id"))
    session_id = Column(String, ForeignKey("sessions.id"))
    date = Column(String, nullable=False)  # ISO date string
    present = Column(Boolean, default=True)
    notes = Column(String)
    created_at = Column(DateTime, default=datetime.utcnow)
    
    student = relationship("Student", back_populates="attendances")
    session = relationship("Session", back_populates="attendances")

class Exclusion(Base):
    __tablename__ = "exclusions"
    
    id = Column(String, primary_key=True)
    school_id = Column(String, ForeignKey("schools.id"))
    date = Column(String)
    reason = Column(String)
    affected_year_levels = Column(String, default="All")
    created_at = Column(DateTime, default=datetime.utcnow)

class Absence(Base):
    __tablename__ = "absences"

    id = Column(String, primary_key=True)
    student_id = Column(String, ForeignKey("students.id"))
    session_id = Column(String, ForeignKey("sessions.id"))
    date = Column(String)
    reason = Column(String)
    created_at = Column(DateTime, default=datetime.utcnow)

class MealRating(Base):
    __tablename__ = "meal_ratings"

    id = Column(String, primary_key=True)
    student_id = Column(String, ForeignKey("students.id"), nullable=False)
    session_id = Column(String, ForeignKey("sessions.id"), nullable=False)
    menu_item_id = Column(String, ForeignKey("menu_items.id"), nullable=False)
    order_id = Column(String, nullable=True)
    date = Column(String, nullable=False)
    rating = Column(Integer, nullable=False)
    feedback = Column(Text, nullable=True)
    tags = Column(JSON, default=list)
    created_at = Column(DateTime, default=datetime.utcnow)

    student = relationship("Student")
    session = relationship("Session")
    menu_item = relationship("MenuItem")

class MealRequest(Base):
    __tablename__ = "meal_requests"

    id = Column(String, primary_key=True)
    student_id = Column(String, ForeignKey("students.id"), nullable=False)
    session_id = Column(String, ForeignKey("sessions.id"), nullable=False)
    week_start_date = Column(String, nullable=False)
    requested_menu_item_id = Column(String, ForeignKey("menu_items.id"), nullable=False)
    status = Column(String, default="pending")
    reason = Column(Text, nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, nullable=True)

    student = relationship("Student")
    session = relationship("Session")
    menu_item = relationship("MenuItem")

class StudentFeedback(Base):
    __tablename__ = "student_feedback"

    id = Column(String, primary_key=True)
    student_id = Column(String, ForeignKey("students.id"), nullable=False)
    staff_name = Column(String, nullable=False)
    session_id = Column(String, ForeignKey("sessions.id"), nullable=False)
    week_start_date = Column(String, nullable=False)
    subject = Column(String, nullable=False)
    effort_grade = Column(String, nullable=False)
    feedback_text = Column(Text, nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow)

    student = relationship("Student")
    session = relationship("Session")

class WeeklyMenuConfig(Base):
    __tablename__ = "weekly_menu_configs"

    id = Column(String, primary_key=True)
    session_id = Column(String, ForeignKey("sessions.id"), nullable=False)
    week_start_date = Column(String, nullable=False)
    available_item_ids = Column(JSON, default=list)
    status = Column(String, default="open")  # open | locked | closed
    lock_deadline = Column(String, nullable=True)
    send_time_override = Column(String, nullable=True)
    created_by = Column(String, nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

    session = relationship("Session")

class CatererRequest(Base):
    __tablename__ = "caterer_requests"

    id = Column(String, primary_key=True)
    business_name = Column(String, nullable=False)
    contact_name = Column(String)
    email = Column(String)
    phone = Column(String)
    website = Column(String)
    address = Column(String)
    menu_items = Column(JSON, default=list)  # [{name, description, price, dietary_tags, category}]
    menu_categories = Column(JSON, default=list)
    dietary_options = Column(JSON, default=list)
    delivery_suburbs = Column(JSON, default=list)
    delivery_days = Column(JSON, default=list)
    delivery_fees = Column(String)
    minimum_orders = Column(String)
    estimated_price_range = Column(String)
    ai_summary = Column(Text)
    status = Column(String, default="pending")  # pending | approved | rejected | more_info | draft
    outreach_status = Column(String, default="not_contacted")  # not_contacted | contacted | awaiting_response | responded | pending_review
    source = Column(String, default="manual")  # manual | csv | email | ai_parsed
    outreach_attempts = Column(Integer, default=0)
    last_outreach_date = Column(DateTime)
    response_date = Column(DateTime)
    is_draft = Column(Boolean, default=False)
    parsed_by_ai = Column(Boolean, default=False)
    email_body = Column(Text)
    email_subject = Column(String)
    email_from = Column(String)
    email_date = Column(String)
    uploaded_documents = Column(JSON, default=list)
    request_date = Column(DateTime, default=datetime.utcnow)
    reviewed_at = Column(DateTime)
    reviewed_by = Column(String)
    rejection_reason = Column(Text)
    linked_outreach_id = Column(String, nullable=True)
    outreach_sent_at = Column(DateTime, nullable=True)

class EmailTemplate(Base):
    __tablename__ = "email_templates"

    id = Column(String, primary_key=True)
    name = Column(String, nullable=False)
    type = Column(String, default="custom")  # initial_outreach | follow_up | approval | rejection | weekly_order | delivery_reminder | delivery_confirmation | missing_info | custom
    category = Column(String, default="catering")  # catering | general
    description = Column(Text)
    subject = Column(String, nullable=False)
    body = Column(Text, nullable=False)
    variables = Column(JSON, default=list)
    is_active = Column(Boolean, default=True)
    is_default = Column(Boolean, default=False)
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

class CatererOutreach(Base):
    __tablename__ = "caterer_outreach"

    id = Column(String, primary_key=True)
    caterer_request_id = Column(String, ForeignKey("caterer_requests.id"))
    email_template_id = Column(String, ForeignKey("email_templates.id"))
    recipient_email = Column(String, nullable=False)
    recipient_name = Column(String)
    subject = Column(String)
    body = Column(Text)
    status = Column(String, default="sent")  # sent | delivered | failed | bounced
    sent_at = Column(DateTime, default=datetime.utcnow)
    opened_at = Column(DateTime)
    responded_at = Column(DateTime)
    response_detected = Column(Boolean, default=False)
    notes = Column(Text)

class IncomingEmail(Base):
    __tablename__ = "incoming_emails"

    id = Column(String, primary_key=True)
    sender_email = Column(String)
    sender_name = Column(String)
    subject = Column(String)
    body = Column(Text)
    body_text = Column(Text)
    received_at = Column(DateTime, default=datetime.utcnow)
    is_catering_related = Column(Boolean, default=False)
    is_processed = Column(Boolean, default=False)
    caterer_request_id = Column(String, ForeignKey("caterer_requests.id"))
    parsed_data = Column(JSON, default=dict)
    ai_confidence = Column(Float)
    attachments = Column(JSON, default=list)
    status = Column(String, default="unprocessed")  # unprocessed | processing | processed | failed

class AILog(Base):
    __tablename__ = "ai_log"

    id = Column(String, primary_key=True)
    tag = Column(String, default="api")
    model = Column(String)
    prompt_preview = Column(Text)
    response_preview = Column(Text)
    input_tokens = Column(Integer, nullable=True)
    output_tokens = Column(Integer, nullable=True)
    status = Column(String, default="ok")  # ok | error | fallback
    error = Column(Text, nullable=True)
    called_at = Column(DateTime, default=datetime.utcnow)

def _migrate_sqlite_schema():
    """Add model columns missing from an existing SQLite database."""
    if not DATABASE_URL.startswith("sqlite"):
        return

    inspector = inspect(engine)
    existing_tables = set(inspector.get_table_names())

    with engine.begin() as conn:
        for table in Base.metadata.sorted_tables:
            if table.name not in existing_tables:
                continue
            existing_columns = {col["name"] for col in inspector.get_columns(table.name)}
            for column in table.columns:
                if column.name in existing_columns:
                    continue
                column_type = column.type.compile(dialect=engine.dialect)
                conn.execute(text(f'ALTER TABLE "{table.name}" ADD COLUMN "{column.name}" {column_type}'))

def init_db():
    """Initialize the database, creating all tables and migrating local SQLite columns."""
    Base.metadata.create_all(bind=engine)
    _migrate_sqlite_schema()
    with engine.connect() as conn:
        for col, default in [
            ("default_send_time", "'06:00'"),
            ("default_lock_deadline", "'Wednesday 23:59'"),
        ]:
            try:
                conn.execute(text(f"ALTER TABLE schools ADD COLUMN {col} VARCHAR DEFAULT {default}"))
                conn.commit()
            except Exception:
                pass

def get_db():
    """Get a database session."""
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
