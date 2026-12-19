from pathlib import Path
from typing import Literal, Optional
import base64
import hashlib
import hmac
import json
import os
import re
import secrets
import shutil
import sqlite3
import sys
from urllib.parse import quote, urlsplit, urlunsplit
from datetime import date, datetime, timedelta, timezone
from decimal import Decimal, ROUND_HALF_UP
from uuid import uuid4
from app.beverage_entitlement import EnrolledDevice, read_beverage_entitlement
from app.licensing_store import open_licensing_store
from app.passwords import verify_password
from app.school_cloud_schema import ensure_school_cloud_schema
from workspace_storage import backup_database, database_file, validate_desktop_database
from sqlalchemy.exc import IntegrityError
from app.subscription_billing import school_billing_router, beverage_billing_router
from fastapi import FastAPI, HTTPException, Request
from fastapi.encoders import jsonable_encoder
from fastapi.middleware.cors import CORSMiddleware
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from pydantic import BaseModel, EmailStr, Field, StrictInt
from sqlalchemy import CheckConstraint, ForeignKey, ForeignKeyConstraint, Index, Integer, String, Text, UniqueConstraint, create_engine, delete, select, inspect, text, or_, func, update
from sqlalchemy.orm import DeclarativeBase, Mapped, Session, mapped_column
from sqlalchemy.pool import StaticPool
from pydantic_settings import BaseSettings, SettingsConfigDict
from yenkasa_telemetry import (
    BranchIdentity,
    CompanyIdentity,
    InstallationIdentity as TelemetryInstallationIdentity,
    TelemetryClient,
    TelemetryConfig,
    FeedbackEvent,
    FeedbackMessage,
    FeedbackAttachment,
    ErrorEvent,
    detect_device_information,
)
from yenkasa_telemetry.exceptions import TelemetryPermanentError

BRANCH_ROLES = {
    'BRANCH_MANAGER', 'STOCK_MANAGER', 'SALES_OFFICER', 'CASHIER', 'SALES_CASHIER',
    'PRODUCTION_MANAGER', 'QUALITY_CONTROL_OFFICER', 'DISPATCH_OFFICER',
    'SCHOOL_OWNER', 'HEADMASTER', 'SCHOOL_ADMINISTRATOR', 'TEACHER', 'ACCOUNTANT',
    'ADMISSIONS_OFFICER', 'EXAMINATION_OFFICER',
}
SCHOOL_SETUP_ROLES = {'BRANCH_MANAGER', 'SCHOOL_OWNER', 'HEADMASTER', 'SCHOOL_ADMINISTRATOR'}
SCHOOL_STAFF_ROLES = SCHOOL_SETUP_ROLES | {'TEACHER', 'CASHIER', 'ACCOUNTANT', 'ADMISSIONS_OFFICER', 'EXAMINATION_OFFICER'}
SALES_ROLES = {'BRANCH_MANAGER', 'SALES_OFFICER', 'SALES_CASHIER'}
CASHIER_ROLES = {'BRANCH_MANAGER', 'CASHIER', 'SALES_CASHIER'}
STOCK_ROLES = {'BRANCH_MANAGER', 'STOCK_MANAGER'}
ASSIGNABLE_PERMISSIONS = {
    'sales', 'quotations', 'invoices', 'customers', 'suppliers', 'inventory_view', 'inventory',
    'stock_receipts', 'purchases', 'stock_adjustments', 'material_release',
    'invoice_view', 'payments', 'receipts', 'payment_reports', 'stock_reports', 'limited_reports',
    'financial_reports', 'system_settings', 'staff_management', 'edit_selling_prices',
    'production_view', 'production_create', 'production_edit', 'production_confirm',
    'formula_view', 'formula_manage', 'quality_view', 'quality_inspect', 'quality_approve',
    'production_history', 'manufacturing_costs', 'block_release', 'delivery_manage',
    'raw_material_view', 'raw_material_manage', 'wip_view', 'finished_goods_view',
    'finished_goods_manage', 'stock_movements_view', 'categories_units_manage',
    'inventory_reports', 'purchase_receiving',
    'school_setup_view', 'school_setup_manage', 'students_view', 'students_manage',
    'admissions_view', 'admissions_manage', 'school_fees_view', 'school_fees_manage',
    'attendance_view', 'attendance_manage', 'examinations_view', 'examinations_manage',
    'timetable_view', 'timetable_manage', 'teachers_view', 'teachers_manage',
}
BRANCH_MANAGER_ASSIGNABLE_PERMISSIONS = {
    'sales', 'quotations', 'invoices', 'customers', 'suppliers', 'inventory_view', 'inventory',
    'stock_receipts', 'purchases', 'stock_adjustments', 'material_release',
    'invoice_view', 'payments', 'receipts', 'payment_reports', 'stock_reports', 'limited_reports',
    'financial_reports', 'edit_selling_prices',
    'production_view', 'production_create', 'production_edit', 'production_confirm',
    'formula_view', 'formula_manage', 'quality_view', 'quality_inspect', 'quality_approve',
    'production_history', 'manufacturing_costs', 'block_release', 'delivery_manage',
    'raw_material_view', 'raw_material_manage', 'wip_view', 'finished_goods_view',
    'finished_goods_manage', 'stock_movements_view', 'categories_units_manage',
    'inventory_reports', 'purchase_receiving',
    'school_setup_view', 'school_setup_manage', 'students_view', 'students_manage',
    'admissions_view', 'admissions_manage', 'school_fees_view', 'school_fees_manage',
    'attendance_view', 'attendance_manage', 'examinations_view', 'examinations_manage',
    'timetable_view', 'timetable_manage', 'teachers_view', 'teachers_manage',
}
ROLE_DEFAULTS = {
    'BRANCH_MANAGER': ['sales', 'quotations', 'invoices', 'payments', 'receipts', 'customers', 'suppliers', 'inventory_view', 'inventory', 'stock_receipts', 'purchases', 'stock_adjustments', 'material_release', 'financial_reports', 'limited_reports', 'system_settings', 'staff_management', 'edit_selling_prices', 'raw_material_view', 'raw_material_manage', 'wip_view', 'finished_goods_view', 'finished_goods_manage', 'stock_movements_view', 'categories_units_manage', 'inventory_reports', 'purchase_receiving', 'production_view', 'production_create', 'production_edit', 'production_confirm', 'formula_view', 'formula_manage', 'production_history', 'manufacturing_costs', 'school_setup_view', 'school_setup_manage'],
    'SALES_OFFICER': ['sales', 'quotations', 'invoices', 'inventory_view', 'limited_reports'],
    'CASHIER': ['invoice_view', 'payments', 'receipts', 'customers', 'payment_reports'],
    'STOCK_MANAGER': ['inventory_view', 'inventory', 'stock_receipts', 'purchases', 'suppliers', 'stock_adjustments', 'material_release', 'stock_reports', 'raw_material_view', 'raw_material_manage', 'wip_view', 'finished_goods_view', 'finished_goods_manage', 'stock_movements_view', 'categories_units_manage', 'inventory_reports', 'purchase_receiving'],
    'SALES_CASHIER': ['sales', 'quotations', 'invoices', 'payments', 'receipts', 'inventory_view', 'payment_reports'],
    'PRODUCTION_MANAGER': ['production_view', 'production_create', 'production_edit', 'production_confirm', 'formula_view', 'formula_manage', 'production_history', 'manufacturing_costs', 'inventory_view', 'stock_receipts', 'raw_material_view', 'wip_view', 'finished_goods_view', 'stock_movements_view'],
    'QUALITY_CONTROL_OFFICER': ['production_view', 'quality_view', 'quality_inspect', 'quality_approve', 'production_history'],
    'DISPATCH_OFFICER': ['invoice_view', 'block_release', 'delivery_manage', 'production_history'],
    'SCHOOL_OWNER': ['school_setup_view', 'school_setup_manage', 'students_view', 'students_manage', 'admissions_view', 'admissions_manage', 'school_fees_view', 'school_fees_manage', 'attendance_view', 'attendance_manage', 'examinations_view', 'examinations_manage', 'timetable_view', 'timetable_manage', 'teachers_view', 'teachers_manage'],
    'HEADMASTER': ['school_setup_view', 'school_setup_manage', 'students_view', 'students_manage', 'admissions_view', 'admissions_manage', 'school_fees_view', 'attendance_view', 'examinations_view', 'examinations_manage', 'timetable_view', 'timetable_manage', 'teachers_view'],
    'SCHOOL_ADMINISTRATOR': ['school_setup_view', 'school_setup_manage', 'students_view', 'students_manage', 'admissions_view', 'admissions_manage', 'school_fees_view', 'attendance_view', 'examinations_view', 'timetable_view', 'teachers_view', 'teachers_manage'],
    'TEACHER': ['students_view', 'attendance_view', 'attendance_manage', 'examinations_view', 'examinations_manage', 'timetable_view'],
    'ACCOUNTANT': ['students_view', 'school_fees_view', 'school_fees_manage'],
    'ADMISSIONS_OFFICER': ['students_view', 'students_manage', 'admissions_view', 'admissions_manage'],
    'EXAMINATION_OFFICER': ['students_view', 'examinations_view', 'examinations_manage', 'timetable_view'],
}
BEVERAGE_ROLES = (
    'BRANCH_MANAGER', 'SALES_OFFICER', 'CASHIER', 'STOCK_MANAGER', 'SALES_CASHIER',
    'PRODUCTION_MANAGER', 'QUALITY_CONTROL_OFFICER', 'DISPATCH_OFFICER',
)
BEVERAGE_PERMISSIONS = frozenset(
    permission for role in BEVERAGE_ROLES for permission in ROLE_DEFAULTS[role]
    if not permission.startswith('school_') and permission != 'block_release'
)
SCHOOL_USER_ROLES = {
    'HEADMASTER',
    'SCHOOL_ADMINISTRATOR',
    'TEACHER',
    'CASHIER',
    'ACCOUNTANT',
    'ADMISSIONS_OFFICER',
}
SCHOOL_PERMISSION_ROLES = SCHOOL_USER_ROLES | {'SCHOOL_OWNER'}
SCHOOL_MODULE_PERMISSIONS = {
    'students': ('students_view', 'students_create', 'students_edit', 'students_delete'),
    'admissions': ('admissions_view', 'admissions_create', 'admissions_edit', 'admissions_delete'),
    'school_fees': ('school_fees_view', 'school_fees_create', 'school_fees_edit', 'school_fees_delete'),
    'attendance': ('attendance_view', 'attendance_create', 'attendance_edit', 'attendance_delete'),
    'examinations': ('examinations_view', 'examinations_create', 'examinations_edit', 'examinations_delete'),
    'timetable': ('timetable_view', 'timetable_create', 'timetable_edit', 'timetable_delete'),
    'teachers': ('teachers_view', 'teachers_create', 'teachers_edit', 'teachers_delete'),
    'classes': ('classes_view', 'classes_create', 'classes_edit', 'classes_delete'),
    'subjects': ('subjects_view', 'subjects_create', 'subjects_edit', 'subjects_delete'),
    'grading': ('grading_view', 'grading_create', 'grading_edit', 'grading_delete'),
}
SCHOOL_SPECIAL_PERMISSIONS = {
    'school_setup_view',
    'school_setup_manage',
    'school_users_manage',
    'school_roles_manage',
    'school_dashboard_view',
    'school_reports_view',
    'school_feedback_access',
    'school_financial_reports',
    'school_academic_records_manage',
    'school_fee_assignments_manage',
    'school_payments_create',
    'school_payments_view',
    'school_payments_reverse',
    'school_receipts_print',
    'examinations_review',
    'examinations_approve',
    'examinations_publish',
    'school_assessment_setup',
    'school_assessment_entry',
    'school_assessment_review',
}
SCHOOL_ASSIGNABLE_PERMISSIONS = SCHOOL_SPECIAL_PERMISSIONS | {
    permission
    for permissions in SCHOOL_MODULE_PERMISSIONS.values()
    for permission in permissions
}
ASSIGNABLE_PERMISSIONS.update(SCHOOL_ASSIGNABLE_PERMISSIONS)
SCHOOL_FULL_ACCESS = SCHOOL_ASSIGNABLE_PERMISSIONS.copy()
SCHOOL_ROLE_DEFAULTS = {
    'SCHOOL_OWNER': sorted(SCHOOL_FULL_ACCESS),
    'HEADMASTER': sorted(SCHOOL_FULL_ACCESS),
    'SCHOOL_ADMINISTRATOR': sorted(SCHOOL_FULL_ACCESS),
    'TEACHER': [
        'school_dashboard_view',
        'school_feedback_access',
        'school_reports_view',
        'school_assessment_entry',
        'students_view',
        'attendance_view',
        'attendance_create',
        'attendance_edit',
        'examinations_view',
        'examinations_create',
        'examinations_edit',
        'timetable_view',
    ],
    'CASHIER': [
        'school_dashboard_view',
        'school_feedback_access',
        'school_fees_view',
        'school_fees_create',
        'school_payments_create',
        'school_payments_view',
        'school_receipts_print',
    ],
    'ACCOUNTANT': [
        'school_dashboard_view',
        'school_feedback_access',
        'school_fees_view',
        'school_fees_create',
        'school_fees_edit',
        'school_fees_delete',
        'school_financial_reports',
        'school_fee_assignments_manage',
        'school_payments_create',
        'school_payments_view',
        'school_receipts_print',
    ],
    'ADMISSIONS_OFFICER': [
        'school_dashboard_view',
        'school_feedback_access',
        'students_view',
        'students_create',
        'students_edit',
        'admissions_view',
        'admissions_create',
        'admissions_edit',
    ],
}
ROLE_LABELS = {
    'BRANCH_MANAGER': ('Branch Manager', 'Branch operations and staff management'),
    'SALES_OFFICER': ('Sales Officer', 'Invoices, quotations and sales preparation'),
    'CASHIER': ('Cashier', 'Payment collection and receipts'),
    'STOCK_MANAGER': ('Stock Manager', 'Inventory, purchasing and material release'),
    'SALES_CASHIER': ('Sales + Cashier', 'Combined sales and payment duties'),
    'PRODUCTION_MANAGER': ('Production Manager', 'Production batches, formulas and manufacturing costs'),
    'QUALITY_CONTROL_OFFICER': ('Quality Control Officer', 'Curing, inspection and quality approval'),
    'DISPATCH_OFFICER': ('Dispatch Officer', 'Block release, delivery and collection records'),
    'SCHOOL_OWNER': ('School Owner', 'School-wide setup and administration'),
    'HEADMASTER': ('Headmaster', 'Academic and school administration'),
    'SCHOOL_ADMINISTRATOR': ('Administrator', 'School records and setup administration'),
    'TEACHER': ('Teacher', 'Teaching, attendance and academic records'),
    'ACCOUNTANT': ('Accountant', 'School fee billing and collection'),
    'ADMISSIONS_OFFICER': ('Admissions Officer', 'Admissions and student registration'),
    'EXAMINATION_OFFICER': ('Examination Officer', 'Examinations and academic records'),
}
INDUSTRY_PROFILES = {
    'BLOCK_FACTORY_MANUFACTURING': 'Block Factory Manufacturing',
    'BUILDERS_STOCK_MANAGEMENT': 'Builders Stock Management',
    'AGRICULTURE_FARMING_STOCK': 'Agricultural and Farming Stock Management',
    'WELDING_METAL_FABRICATION': 'Welding and Metal Fabrication',
    'BEVERAGE_WATER_MANUFACTURING': 'Beverage and Water Manufacturing',
    'SCHOOL_MANAGEMENT': 'School Management',
}

class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file='.env', extra='ignore')
    local_database_url: str = 'sqlite:///./data/yenkasa-local.db'
    app_env: str = 'production'
    device_activation_required: bool = True
    yenkasa_telemetry_api_url: str = ''
    yenkasa_telemetry_enrollment_token: str = ''
    yenkasa_app_version: str = '1.0.0'

settings = Settings()

def device_activation_enforced() -> bool:
    """Fail closed outside an explicitly configured development/test process."""
    environment = settings.app_env.strip().lower()
    return environment not in {'development', 'dev', 'test', 'testing'} or settings.device_activation_required

def device_activation_bypass_enabled() -> bool:
    return not device_activation_enforced()
selected_local_database = None
packaged_data_dir = os.getenv('YENKASA_DATA_DIR', '').strip()
if packaged_data_dir:
    packaged_path = Path(packaged_data_dir)
    packaged_path.mkdir(parents=True, exist_ok=True)
    selected_name = os.getenv('YENKASA_LOCAL_DATABASE_NAME') or None
    selected_local_database = database_file(packaged_path, selected_name, allow_legacy=True)
    settings.local_database_url = f'sqlite:///{selected_local_database}'
if settings.local_database_url.startswith('sqlite:///./'):
    Path('data').mkdir(exist_ok=True)
engine_options = {'connect_args': {'check_same_thread': False} if settings.local_database_url.startswith('sqlite') else {}}
if selected_local_database and os.getenv('YENKASA_LOCAL_DATABASE_NAME'):
    if os.getenv('YENKASA_INITIALIZING_LOCAL_DB') != '1':
        validate_desktop_database(selected_local_database, os.getenv('YENKASA_WORKSPACE_INDUSTRY'))
    # The desktop must explicitly create or adopt a database before launching.
    # mode=rw also protects the gap between validation and opening the file.
    engine_options['creator'] = lambda: sqlite3.connect(
        selected_local_database.as_uri() + '?mode=rw', uri=True, check_same_thread=False)
if settings.local_database_url in {'sqlite://', 'sqlite:///:memory:'}:
    engine_options['poolclass'] = StaticPool
engine = create_engine(settings.local_database_url, **engine_options)
owner_sessions: dict[str, int] = {}
school_user_sessions: dict[str, str] = {}

class Base(DeclarativeBase): pass
class Company(Base):
    __tablename__ = 'companies'
    id: Mapped[int] = mapped_column(primary_key=True)
    workspace_id: Mapped[str] = mapped_column(String(36), default=lambda: os.getenv('YENKASA_WORKSPACE_ID', '').strip() or str(uuid4()), index=True, unique=True)
    registered_name: Mapped[str] = mapped_column(String(200))
    trading_name: Mapped[str] = mapped_column(String(200))
    category: Mapped[str] = mapped_column(String(100))
    email: Mapped[str] = mapped_column(String(320))
    phone: Mapped[str] = mapped_column(String(50))
    country: Mapped[str] = mapped_column(String(100))
    address: Mapped[str] = mapped_column(String(500))
    currency: Mapped[str] = mapped_column(String(20))
    timezone: Mapped[str] = mapped_column(String(100))
    brand_color: Mapped[str] = mapped_column(String(20))
    tagline: Mapped[str] = mapped_column(String(300), default='')
    logo_ref: Mapped[str] = mapped_column(Text, default='')
    secondary_color: Mapped[str] = mapped_column(String(20), default='#F7B500')
    accent_color: Mapped[str] = mapped_column(String(20), default='#D7263D')
    show_logo_receipts: Mapped[bool] = mapped_column(default=True)
    show_logo_invoices: Mapped[bool] = mapped_column(default=True)
    use_brand_colours: Mapped[bool] = mapped_column(default=True)
    ui_theme: Mapped[str] = mapped_column(String(20), default='light')
    workspace_colours_json: Mapped[str] = mapped_column(Text, default='{}')
    ui_font_scale: Mapped[float] = mapped_column(default=1.0)
    ui_icon_scale: Mapped[float] = mapped_column(default=1.0)
    ui_control_scale: Mapped[float] = mapped_column(default=1.0)
    document_templates_json: Mapped[str] = mapped_column(Text, default='{}')
    industry_profile: Mapped[str] = mapped_column(String(60), default='BLOCK_FACTORY_MANUFACTURING')

class IndustrySelection(Base):
    """Industry choice for a new installation, persisted before organization setup."""
    __tablename__ = 'industry_selections'
    id: Mapped[int] = mapped_column(primary_key=True)
    industry_profile: Mapped[str] = mapped_column(String(60), nullable=False, unique=True)
    selected_at: Mapped[str] = mapped_column(String(40), default='')

class SchoolProfile(Base):
    __tablename__ = 'school_profiles'
    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    company_id: Mapped[int] = mapped_column(default=1, unique=True, index=True)
    school_name: Mapped[str] = mapped_column(String(200))
    school_abbreviation: Mapped[str] = mapped_column(String(12), default='')
    school_type: Mapped[str] = mapped_column(String(100))
    school_levels_json: Mapped[str] = mapped_column(Text, default='[]')
    registration_number: Mapped[str] = mapped_column(String(120), default='')
    motto: Mapped[str] = mapped_column(String(300), default='')
    country: Mapped[str] = mapped_column(String(100))
    region: Mapped[str] = mapped_column(String(120))
    district: Mapped[str] = mapped_column(String(120), default='')
    address: Mapped[str] = mapped_column(String(500))
    telephone: Mapped[str] = mapped_column(String(50), default='')
    email: Mapped[str] = mapped_column(String(320), default='')
    logo_ref: Mapped[str] = mapped_column(Text, default='')
    setup_status: Mapped[str] = mapped_column(String(30), default='IN_PROGRESS')
    created_at: Mapped[str] = mapped_column(String(40), default='')
    updated_at: Mapped[str] = mapped_column(String(40), default='')

class StaffIdReservation(Base):
    __tablename__ = 'staff_id_reservations'
    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    company_id: Mapped[int] = mapped_column(index=True)
    registration_year: Mapped[int] = mapped_column(Integer)
    start_number: Mapped[int] = mapped_column(Integer)
    next_number: Mapped[int] = mapped_column(Integer)
    end_number: Mapped[int] = mapped_column(Integer)
    __table_args__ = (
        UniqueConstraint(
            'company_id',
            'registration_year',
            'start_number',
            name='uq_staff_id_reservation_company_year_start',
        ),
    )

class SchoolFeeLegacyBalance(Base):
    __tablename__ = 'school_fee_legacy_balances'
    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    company_id: Mapped[int] = mapped_column(ForeignKey('companies.id'), index=True)
    fee_record_id: Mapped[str] = mapped_column(ForeignKey('school_records.id'), unique=True)
    amount_pesewas: Mapped[int] = mapped_column(Integer)
    created_at: Mapped[str] = mapped_column(String(40), default='')
    __table_args__ = (
        ForeignKeyConstraint(
            ['company_id', 'fee_record_id'],
            ['school_records.company_id', 'school_records.id'],
            name='fk_school_fee_legacy_company_record',
        ),
        CheckConstraint('amount_pesewas >= 0', name='ck_school_fee_legacy_balance_nonnegative'),
    )

class SchoolFeePayment(Base):
    __tablename__ = 'school_fee_payments'
    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    company_id: Mapped[int] = mapped_column(ForeignKey('companies.id'), index=True)
    student_id: Mapped[str] = mapped_column(String(36), index=True)
    academic_year_id: Mapped[str] = mapped_column(String(36), index=True)
    term_id: Mapped[str] = mapped_column(String(36), index=True)
    receipt_number: Mapped[str] = mapped_column(String(160))
    amount_pesewas: Mapped[int] = mapped_column(Integer)
    method: Mapped[str] = mapped_column(String(30))
    transaction_reference: Mapped[str] = mapped_column(String(200), default='')
    notes: Mapped[str] = mapped_column(String(1000), default='')
    cashier_id: Mapped[str] = mapped_column(String(80))
    cashier_name: Mapped[str] = mapped_column(String(200))
    installation_id: Mapped[str] = mapped_column(String(36))
    idempotency_key: Mapped[str] = mapped_column(String(100))
    payload_fingerprint: Mapped[str] = mapped_column(String(64))
    status: Mapped[str] = mapped_column(String(20), default='COMPLETED')
    snapshot_json: Mapped[str] = mapped_column(Text, default='{}')
    created_at: Mapped[str] = mapped_column(String(40))
    __table_args__ = (
        ForeignKeyConstraint(
            ['company_id', 'student_id'],
            ['school_records.company_id', 'school_records.id'],
            name='fk_school_fee_payment_company_student',
        ),
        ForeignKeyConstraint(
            ['company_id', 'academic_year_id'],
            ['academic_years.company_id', 'academic_years.id'],
            name='fk_school_fee_payment_company_year',
        ),
        ForeignKeyConstraint(
            ['company_id', 'term_id'],
            ['academic_terms.company_id', 'academic_terms.id'],
            name='fk_school_fee_payment_company_term',
        ),
        UniqueConstraint('company_id', 'id', name='uq_school_fee_payment_company_id'),
        UniqueConstraint('company_id', 'receipt_number', name='uq_school_fee_payment_company_receipt'),
        UniqueConstraint('company_id', 'idempotency_key', name='uq_school_fee_payment_company_idempotency'),
        CheckConstraint('amount_pesewas > 0', name='ck_school_fee_payment_positive_amount'),
    )

class SchoolFeePaymentAllocation(Base):
    __tablename__ = 'school_fee_payment_allocations'
    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    company_id: Mapped[int] = mapped_column(ForeignKey('companies.id'), index=True)
    payment_id: Mapped[str] = mapped_column(ForeignKey('school_fee_payments.id'), index=True)
    fee_record_id: Mapped[str] = mapped_column(ForeignKey('school_records.id'), index=True)
    amount_pesewas: Mapped[int] = mapped_column(Integer)
    created_at: Mapped[str] = mapped_column(String(40))
    __table_args__ = (
        ForeignKeyConstraint(
            ['company_id', 'payment_id'],
            ['school_fee_payments.company_id', 'school_fee_payments.id'],
            name='fk_school_fee_allocation_company_payment',
        ),
        ForeignKeyConstraint(
            ['company_id', 'fee_record_id'],
            ['school_records.company_id', 'school_records.id'],
            name='fk_school_fee_allocation_company_record',
        ),
        UniqueConstraint('payment_id', 'fee_record_id', name='uq_school_fee_payment_allocation_fee'),
        CheckConstraint('amount_pesewas > 0', name='ck_school_fee_payment_allocation_positive_amount'),
    )

class SchoolFeePaymentReversal(Base):
    __tablename__ = 'school_fee_payment_reversals'
    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    company_id: Mapped[int] = mapped_column(ForeignKey('companies.id'), index=True)
    payment_id: Mapped[str] = mapped_column(ForeignKey('school_fee_payments.id'), unique=True)
    reason: Mapped[str] = mapped_column(String(1000))
    reversed_by: Mapped[str] = mapped_column(String(80))
    reversed_by_name: Mapped[str] = mapped_column(String(200))
    created_at: Mapped[str] = mapped_column(String(40))
    __table_args__ = (
        ForeignKeyConstraint(
            ['company_id', 'payment_id'],
            ['school_fee_payments.company_id', 'school_fee_payments.id'],
            name='fk_school_fee_reversal_company_payment',
        ),
        UniqueConstraint('payment_id', name='uq_school_fee_payment_reversal_once'),
    )

class SchoolFeeReceiptSequence(Base):
    __tablename__ = 'school_fee_receipt_sequences'
    company_id: Mapped[int] = mapped_column(ForeignKey('companies.id'), primary_key=True)
    registration_year: Mapped[int] = mapped_column(Integer, primary_key=True)
    installation_id: Mapped[str] = mapped_column(String(36), primary_key=True)
    next_number: Mapped[int] = mapped_column(Integer, default=1)

class SchoolFeeCollectionAuthority(Base):
    __tablename__ = 'school_fee_collection_authorities'
    company_id: Mapped[int] = mapped_column(ForeignKey('companies.id'), primary_key=True)
    fee_record_id: Mapped[str] = mapped_column(ForeignKey('school_records.id'), primary_key=True)
    installation_id: Mapped[str] = mapped_column(String(36))
    claimed_at: Mapped[str] = mapped_column(String(40))
    __table_args__ = (
        ForeignKeyConstraint(
            ['company_id', 'fee_record_id'],
            ['school_records.company_id', 'school_records.id'],
            name='fk_school_fee_authority_company_record',
        ),
    )

class SchoolFeeAssignmentKey(Base):
    __tablename__ = 'school_fee_assignment_keys'
    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    company_id: Mapped[int] = mapped_column(ForeignKey('companies.id'), index=True)
    fee_record_id: Mapped[str] = mapped_column(ForeignKey('school_records.id'), unique=True)
    assignment_key: Mapped[str] = mapped_column(String(400))
    __table_args__ = (
        UniqueConstraint('company_id', 'assignment_key', name='uq_school_fee_assignment_scope'),
        ForeignKeyConstraint(
            ['company_id', 'fee_record_id'],
            ['school_records.company_id', 'school_records.id'],
            name='fk_school_fee_assignment_key_company_record',
        ),
    )

class SchoolSetupProgress(Base):
    __tablename__ = 'school_setup_progress'
    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    company_id: Mapped[int] = mapped_column(default=1, index=True)
    step_key: Mapped[str] = mapped_column(String(60))
    status: Mapped[str] = mapped_column(String(30), default='NOT_STARTED')
    completed_at: Mapped[str] = mapped_column(String(40), default='')
    updated_at: Mapped[str] = mapped_column(String(40), default='')

class AcademicYear(Base):
    __tablename__ = 'academic_years'
    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    company_id: Mapped[int] = mapped_column(default=1, index=True)
    name: Mapped[str] = mapped_column(String(80))
    start_date: Mapped[str] = mapped_column(String(10))
    end_date: Mapped[str] = mapped_column(String(10))
    period_type: Mapped[str] = mapped_column(String(20), default='TERMS')
    active: Mapped[bool] = mapped_column(default=False)
    created_at: Mapped[str] = mapped_column(String(40), default='')
    updated_at: Mapped[str] = mapped_column(String(40), default='')
    __table_args__ = (
        UniqueConstraint('company_id', 'name', name='uq_academic_year_company_name'),
        UniqueConstraint('company_id', 'id', name='uq_academic_year_company_id'),
    )

class AcademicTerm(Base):
    __tablename__ = 'academic_terms'
    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    company_id: Mapped[int] = mapped_column(default=1, index=True)
    academic_year_id: Mapped[str] = mapped_column(ForeignKey('academic_years.id'), index=True)
    name: Mapped[str] = mapped_column(String(80))
    start_date: Mapped[str] = mapped_column(String(10))
    end_date: Mapped[str] = mapped_column(String(10))
    sort_order: Mapped[int] = mapped_column(default=0)
    active: Mapped[bool] = mapped_column(default=True)
    is_current: Mapped[bool] = mapped_column(default=False)
    created_at: Mapped[str] = mapped_column(String(40), default='')
    updated_at: Mapped[str] = mapped_column(String(40), default='')
    __table_args__ = (
        UniqueConstraint('academic_year_id', 'name', name='uq_academic_term_year_name'),
        UniqueConstraint('company_id', 'id', name='uq_academic_term_company_id'),
        ForeignKeyConstraint(
            ['company_id', 'academic_year_id'],
            ['academic_years.company_id', 'academic_years.id'],
            name='fk_academic_term_company_year',
        ),
    )

class SchoolRecord(Base):
    """Company-scoped, typed school records for the offline-first school workspace."""
    __tablename__ = 'school_records'
    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    company_id: Mapped[int] = mapped_column(default=1, index=True)
    resource: Mapped[str] = mapped_column(String(40), index=True)
    record_key: Mapped[str] = mapped_column(String(160))
    data_json: Mapped[str] = mapped_column(Text)
    active: Mapped[bool] = mapped_column(default=True)
    created_at: Mapped[str] = mapped_column(String(40), default='')
    updated_at: Mapped[str] = mapped_column(String(40), default='')
    __table_args__ = (
        UniqueConstraint('company_id', 'resource', 'record_key', name='uq_school_record_company_resource_key'),
        UniqueConstraint('company_id', 'id', name='uq_school_record_company_id'),
    )

class Owner(Base):
    __tablename__ = 'owners'
    id: Mapped[int] = mapped_column(primary_key=True)
    company_id: Mapped[int] = mapped_column(default=1, index=True)
    full_name: Mapped[str] = mapped_column(String(200))
    role: Mapped[str] = mapped_column(String(100))
    phone: Mapped[str] = mapped_column(String(50))
    email: Mapped[str] = mapped_column(String(320))
    identification_type: Mapped[str] = mapped_column(String(100), default='')
    id_number: Mapped[str] = mapped_column(String(100), default='')
    date_of_birth: Mapped[str] = mapped_column(String(30), default='')
    gender: Mapped[str] = mapped_column(String(30), default='')
    photo_ref: Mapped[str] = mapped_column(Text, default='')
    username: Mapped[str] = mapped_column(String(120), default='brightkofi')
    password_hash: Mapped[str] = mapped_column(Text, default='')
    password_version: Mapped[int] = mapped_column(Integer, default=1)
    two_factor_enabled: Mapped[bool] = mapped_column(default=True)
    email_notifications: Mapped[bool] = mapped_column(default=True)
    sms_notifications: Mapped[bool] = mapped_column(default=False)
    recovery_phone: Mapped[str] = mapped_column(String(50), default='')
    recovery_email: Mapped[str] = mapped_column(String(320), default='')

class Branch(Base):
    __tablename__ = 'branches'
    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    company_id: Mapped[int] = mapped_column(default=1, index=True)
    name: Mapped[str] = mapped_column(String(200))
    code: Mapped[str] = mapped_column(String(30))
    location: Mapped[str] = mapped_column(String(300))
    phone: Mapped[str] = mapped_column(String(50), default='')
    manager: Mapped[str] = mapped_column(String(200))
    status: Mapped[str] = mapped_column(String(30), default='Active')
    users_count: Mapped[int] = mapped_column(default=0)
    branch_type: Mapped[str] = mapped_column(String(100), default='Sales & Warehouse')
    email: Mapped[str] = mapped_column(String(320), default='')
    manager_contact: Mapped[str] = mapped_column(String(50), default='')
    manager_user_id: Mapped[str] = mapped_column(String(36), default='')
    permissions_json: Mapped[str] = mapped_column(Text, default='{}')

class UserAccount(Base):
    __tablename__ = 'user_accounts'
    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    company_id: Mapped[int] = mapped_column(default=1, index=True)
    branch_id: Mapped[str] = mapped_column(String(36), index=True)
    username: Mapped[str] = mapped_column(String(120), index=True)
    email: Mapped[str] = mapped_column(String(320), default='')
    full_name: Mapped[str] = mapped_column(String(200))
    role: Mapped[str] = mapped_column(String(40))
    password_hash: Mapped[str] = mapped_column(Text)
    password_version: Mapped[int] = mapped_column(Integer, default=1)
    active_version: Mapped[int] = mapped_column(Integer, default=1)
    phone: Mapped[str] = mapped_column(String(50), default='')
    staff_record_id: Mapped[str] = mapped_column(String(36), default='')
    staff_id: Mapped[str] = mapped_column(String(120), default='')
    position: Mapped[str] = mapped_column(String(120), default='')
    department: Mapped[str] = mapped_column(String(120), default='')
    active: Mapped[bool] = mapped_column(default=True)
    created_at: Mapped[str] = mapped_column(String(40), default='')
    last_login: Mapped[str] = mapped_column(String(40), default='')
    device_id: Mapped[str] = mapped_column(String(100), default='')
    permissions_json: Mapped[str] = mapped_column(Text, default='[]')
    __table_args__ = (
        Index(
            'uq_school_user_company_username',
            'company_id',
            text('lower(username)'),
            unique=True,
            sqlite_where=text("branch_id = ''"),
            postgresql_where=text("branch_id = ''"),
        ),
    )

class RoleDefinition(Base):
    __tablename__ = 'role_definitions'
    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    company_id: Mapped[int] = mapped_column(default=1, index=True)
    name: Mapped[str] = mapped_column(String(100))
    description: Mapped[str] = mapped_column(String(300), default='')
    permissions_json: Mapped[str] = mapped_column(Text, default='[]')
    system: Mapped[bool] = mapped_column(default=False)
    created_at: Mapped[str] = mapped_column(String(40), default='')
    updated_at: Mapped[str] = mapped_column(String(40), default='')

class Customer(Base):
    __tablename__ = 'customers'
    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    company_id: Mapped[int] = mapped_column(default=1, index=True)
    branch_id: Mapped[str] = mapped_column(String(36), index=True)
    name: Mapped[str] = mapped_column(String(200))
    phone: Mapped[str] = mapped_column(String(50), default='')
    email: Mapped[str] = mapped_column(String(320), default='')
    address: Mapped[str] = mapped_column(String(400), default='')
    customer_type: Mapped[str] = mapped_column(String(30), default='Retail')
    credit_limit: Mapped[float] = mapped_column(default=0)
    active: Mapped[bool] = mapped_column(default=True)
    created_at: Mapped[str] = mapped_column(String(40), default='')
    updated_at: Mapped[str] = mapped_column(String(40), default='')

class AuditLog(Base):
    __tablename__ = 'audit_logs'
    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    company_id: Mapped[int] = mapped_column(default=1, index=True)
    branch_id: Mapped[str] = mapped_column(String(36), default='', index=True)
    actor_user_id: Mapped[str] = mapped_column(String(36), default='')
    action: Mapped[str] = mapped_column(String(120))
    target_user_id: Mapped[str] = mapped_column(String(36), default='')
    created_at: Mapped[str] = mapped_column(String(40), default='')

class PasswordRecoveryRequest(Base):
    __tablename__ = 'password_recovery_requests'
    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    company_id: Mapped[int] = mapped_column(ForeignKey('companies.id'), index=True)
    branch_id: Mapped[str] = mapped_column(String(36), default='', index=True)
    industry_profile: Mapped[str] = mapped_column(String(60), default='SCHOOL_MANAGEMENT')
    user_id: Mapped[str] = mapped_column(String(36), index=True)
    status: Mapped[str] = mapped_column(String(20), default='PENDING', index=True)
    requested_at: Mapped[str] = mapped_column(String(40))
    expires_at: Mapped[str] = mapped_column(String(40))
    installation_id: Mapped[str] = mapped_column(String(36), default='')
    approved_by: Mapped[str] = mapped_column(String(36), default='')
    approved_at: Mapped[str] = mapped_column(String(40), default='')
    rejected_by: Mapped[str] = mapped_column(String(36), default='')
    rejected_at: Mapped[str] = mapped_column(String(40), default='')
    failed_attempts: Mapped[int] = mapped_column(Integer, default=0)

class AccountRecoveryCode(Base):
    __tablename__ = 'account_recovery_codes'
    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    company_id: Mapped[int] = mapped_column(ForeignKey('companies.id'), index=True)
    branch_id: Mapped[str] = mapped_column(String(36), default='', index=True)
    industry_profile: Mapped[str] = mapped_column(String(60), default='SCHOOL_MANAGEMENT')
    account_type: Mapped[str] = mapped_column(String(12), index=True)
    user_id: Mapped[str] = mapped_column(String(36), default='', index=True)
    request_id: Mapped[str] = mapped_column(String(36), default='', index=True)
    code_hash: Mapped[str] = mapped_column(String(64), index=True)
    created_by: Mapped[str] = mapped_column(String(36), default='')
    installation_id: Mapped[str] = mapped_column(String(36), default='')
    created_at: Mapped[str] = mapped_column(String(40))
    expires_at: Mapped[str] = mapped_column(String(40), default='')
    consumed_at: Mapped[str] = mapped_column(String(40), default='')
    revoked_at: Mapped[str] = mapped_column(String(40), default='')
    failed_attempts: Mapped[int] = mapped_column(Integer, default=0)
    __table_args__ = (
        UniqueConstraint('company_id', 'industry_profile', 'code_hash', name='uq_recovery_code_scope_hash'),
    )

class AccountSecurityEvent(Base):
    __tablename__ = 'account_security_events'
    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    company_id: Mapped[int] = mapped_column(ForeignKey('companies.id'), index=True)
    branch_id: Mapped[str] = mapped_column(String(36), default='', index=True)
    industry_profile: Mapped[str] = mapped_column(String(60), default='SCHOOL_MANAGEMENT')
    event_type: Mapped[str] = mapped_column(String(60), index=True)
    user_id: Mapped[str] = mapped_column(String(36), default='', index=True)
    actor_user_id: Mapped[str] = mapped_column(String(36), default='')
    request_id: Mapped[str] = mapped_column(String(36), default='')
    source_hash: Mapped[str] = mapped_column(String(64), default='', index=True)
    created_at: Mapped[str] = mapped_column(String(40), index=True)

class SyncOutboxModel(Base):
    """Durable local hand-off for the future SQLite-to-cloud sync worker.

    Phase 1 creates the structure only. Existing offline workflows remain
    local and no untested automatic synchronization is enabled yet.
    """
    __tablename__ = 'sync_outbox'
    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    company_id: Mapped[int] = mapped_column(default=1, index=True)
    branch_id: Mapped[str] = mapped_column(String(36), default='', index=True)
    entity_type: Mapped[str] = mapped_column(String(100))
    entity_id: Mapped[str] = mapped_column(String(36))
    operation: Mapped[str] = mapped_column(String(20))
    payload_json: Mapped[str] = mapped_column(Text, default='{}')
    idempotency_key: Mapped[str] = mapped_column(String(160), unique=True)
    status: Mapped[str] = mapped_column(String(30), default='PENDING', index=True)
    conflict_status: Mapped[str] = mapped_column(String(30), default='NONE')
    created_at: Mapped[str] = mapped_column(String(40), default='')
    processed_at: Mapped[str] = mapped_column(String(40), default='')
    __table_args__ = (
        Index('ix_sync_outbox_school_queue', 'company_id', 'branch_id', 'status', 'created_at'),
        Index('ix_sync_outbox_entity_history', 'company_id', 'entity_id', 'status', 'created_at'),
    )

class SyncStatusModel(Base):
    """Per-branch sync policy and last-attempt status.

    This records truthful local state. A branch is never marked synced unless a
    configured central sync service confirms the operation.
    """
    __tablename__ = 'sync_status'
    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    company_id: Mapped[int] = mapped_column(default=1, index=True)
    branch_id: Mapped[str] = mapped_column(String(36), index=True, unique=True)
    device_id: Mapped[str] = mapped_column(String(100), default='local-device')
    online_enabled: Mapped[bool] = mapped_column(default=True)
    auto_sync_enabled: Mapped[bool] = mapped_column(default=True)
    interval_minutes: Mapped[int] = mapped_column(default=15)
    sync_state: Mapped[str] = mapped_column(String(40), default='NEVER_SYNCED')
    last_sync_at: Mapped[str] = mapped_column(String(40), default='')
    last_attempt_at: Mapped[str] = mapped_column(String(40), default='')
    last_error: Mapped[str] = mapped_column(Text, default='')
    updated_at: Mapped[str] = mapped_column(String(40), default='')

class DeviceActivation(Base):
    __tablename__ = 'device_activations'
    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    company_id: Mapped[int] = mapped_column(default=1, index=True)
    branch_id: Mapped[str] = mapped_column(String(36), index=True, default='')
    device_scope: Mapped[str] = mapped_column(String(24), default='BRANCH', index=True)
    device_name: Mapped[str] = mapped_column(String(160))
    activation_code: Mapped[str] = mapped_column(String(40), default='')
    device_type: Mapped[str] = mapped_column(String(80), default='Desktop')
    validity: Mapped[str] = mapped_column(String(80), default='Permanent')
    active: Mapped[bool] = mapped_column(default=True)
    created_at: Mapped[str] = mapped_column(String(40), default='')
    installation_id: Mapped[str] = mapped_column(String(36), default='', index=True)
    hostname: Mapped[str] = mapped_column(String(160), default='')
    operating_system: Mapped[str] = mapped_column(String(120), default='')
    operating_system_version: Mapped[str] = mapped_column(String(200), default='')
    architecture: Mapped[str] = mapped_column(String(80), default='')
    network_interface: Mapped[str] = mapped_column(String(120), default='')
    mac_address: Mapped[str] = mapped_column(String(80), default='')
    local_ip_address: Mapped[str] = mapped_column(String(80), default='')
    application_version: Mapped[str] = mapped_column(String(60), default='')
    activated_by_user_id: Mapped[str] = mapped_column(String(80), default='')
    registration_status: Mapped[str] = mapped_column(String(40), default='PENDING')
    registered_at: Mapped[str] = mapped_column(String(40), default='')
    registration_error: Mapped[str] = mapped_column(Text, default='')
    updated_at: Mapped[str] = mapped_column(String(40), default='')

class SchoolDeviceAccount(Base):
    __tablename__ = 'school_device_accounts'
    company_id: Mapped[int] = mapped_column(primary_key=True)
    installation_id: Mapped[str] = mapped_column(String(36), primary_key=True)
    actor_id: Mapped[str] = mapped_column(String(128), primary_key=True)
    role: Mapped[str] = mapped_column(String(80))
    first_login_at: Mapped[str] = mapped_column(String(40))
    last_activity_at: Mapped[str] = mapped_column(String(40))
    pending: Mapped[bool] = mapped_column(default=True, index=True)
    revision: Mapped[str] = mapped_column(String(36), default='')

class IndustryDeviceAccount(Base):
    __tablename__ = 'industry_device_accounts'
    company_id: Mapped[int] = mapped_column(primary_key=True)
    installation_id: Mapped[str] = mapped_column(String(36), primary_key=True)
    actor_id: Mapped[str] = mapped_column(String(128), primary_key=True)
    industry_id: Mapped[str] = mapped_column(String(60), primary_key=True)
    branch_id: Mapped[str] = mapped_column(String(36), default='')
    role: Mapped[str] = mapped_column(String(80))
    first_activated_at: Mapped[str] = mapped_column(String(40))
    last_verified_at: Mapped[str] = mapped_column(String(40))
    pending: Mapped[bool] = mapped_column(default=True, index=True)
    revision: Mapped[str] = mapped_column(String(36))


class InstallationIdentity(Base):
    __tablename__ = 'installation_identity'
    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    installation_id: Mapped[str] = mapped_column(String(36), unique=True, index=True)
    created_at: Mapped[str] = mapped_column(String(40), default='')

class SaleRecordModel(Base):
    __tablename__ = 'sales_records'
    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    company_id: Mapped[int] = mapped_column(default=1, index=True)
    branch_id: Mapped[str] = mapped_column(String(36), index=True)
    actor_user_id: Mapped[str] = mapped_column(String(36), default='')
    sale_number: Mapped[str] = mapped_column(String(60), index=True)
    document_type: Mapped[str] = mapped_column(String(20), default='SALE')
    customer_name: Mapped[str] = mapped_column(String(200), default='Walk-in Customer')
    status: Mapped[str] = mapped_column(String(30), default='DRAFT')
    subtotal: Mapped[float] = mapped_column(default=0)
    discount: Mapped[float] = mapped_column(default=0)
    tax: Mapped[float] = mapped_column(default=0)
    total: Mapped[float] = mapped_column(default=0)
    amount_paid: Mapped[float] = mapped_column(default=0)
    payment_status: Mapped[str] = mapped_column(String(30), default='UNPAID')
    fulfilment_status: Mapped[str] = mapped_column(String(30), default='AWAITING_PAYMENT')
    payload_json: Mapped[str] = mapped_column(Text, default='{}')
    created_at: Mapped[str] = mapped_column(String(40), default='')

class ProductCatalogItem(Base):
    __tablename__ = 'product_catalog_items'
    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    company_id: Mapped[int] = mapped_column(default=1, index=True)
    branch_id: Mapped[str] = mapped_column(String(36), index=True)
    sku: Mapped[str] = mapped_column(String(60), index=True)
    barcode: Mapped[str] = mapped_column(String(80), default='')
    name: Mapped[str] = mapped_column(String(200))
    category: Mapped[str] = mapped_column(String(100), index=True)
    brand: Mapped[str] = mapped_column(String(100), default='')
    product_type: Mapped[str] = mapped_column(String(120), default='')
    variant: Mapped[str] = mapped_column(String(160), default='')
    unit: Mapped[str] = mapped_column(String(40), default='Piece')
    stock: Mapped[float] = mapped_column(default=0)
    selling_price: Mapped[float] = mapped_column(default=0)
    inventory_class: Mapped[str] = mapped_column(String(30), default='FINISHED_GOOD', index=True)
    purchase_cost: Mapped[float] = mapped_column(default=0)
    reorder_level: Mapped[float] = mapped_column(default=0)
    reserved_stock: Mapped[float] = mapped_column(default=0)
    supplier: Mapped[str] = mapped_column(String(200), default='')
    dimensions: Mapped[str] = mapped_column(String(120), default='')
    block_type: Mapped[str] = mapped_column(String(80), default='')
    unit_conversion_json: Mapped[str] = mapped_column(Text, default='{}')
    production_batch_ref: Mapped[str] = mapped_column(String(100), default='')
    production_date: Mapped[str] = mapped_column(String(30), default='')
    processing_stage: Mapped[str] = mapped_column(String(80), default='')
    expected_completion_date: Mapped[str] = mapped_column(String(30), default='')
    damaged_quantity: Mapped[float] = mapped_column(default=0)
    inventory_status: Mapped[str] = mapped_column(String(40), default='AVAILABLE')
    active: Mapped[bool] = mapped_column(default=True)
    created_at: Mapped[str] = mapped_column(String(40), default='')

class StockMovementModel(Base):
    __tablename__ = 'stock_movements'
    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    company_id: Mapped[int] = mapped_column(default=1, index=True)
    branch_id: Mapped[str] = mapped_column(String(36), index=True)
    sku: Mapped[str] = mapped_column(String(60), index=True)
    movement_type: Mapped[str] = mapped_column(String(50), index=True)
    quantity: Mapped[float] = mapped_column(default=0)
    unit: Mapped[str] = mapped_column(String(40), default='Piece')
    previous_balance: Mapped[float] = mapped_column(default=0)
    new_balance: Mapped[float] = mapped_column(default=0)
    source_reference: Mapped[str] = mapped_column(String(120), default='')
    actor_user_id: Mapped[str] = mapped_column(String(36), index=True, default='')
    idempotency_key: Mapped[str] = mapped_column(String(160), unique=True)
    sync_status: Mapped[str] = mapped_column(String(30), default='PENDING')
    created_at: Mapped[str] = mapped_column(String(40), default='')

class InventoryConfigModel(Base):
    __tablename__ = 'inventory_configurations'
    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    company_id: Mapped[int] = mapped_column(default=1, index=True)
    branch_id: Mapped[str] = mapped_column(String(36), index=True)
    config_type: Mapped[str] = mapped_column(String(30), index=True)
    name: Mapped[str] = mapped_column(String(100))
    base_unit: Mapped[str] = mapped_column(String(40), default='')
    conversion_factor: Mapped[float] = mapped_column(default=1)
    active: Mapped[bool] = mapped_column(default=True)
    created_at: Mapped[str] = mapped_column(String(40), default='')

class ProductionFormula(Base):
    __tablename__ = 'production_formulas'
    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    company_id: Mapped[int] = mapped_column(default=1, index=True)
    branch_id: Mapped[str] = mapped_column(String(36), index=True)
    formula_ref: Mapped[str] = mapped_column(String(80), index=True)
    name: Mapped[str] = mapped_column(String(200))
    output_sku: Mapped[str] = mapped_column(String(60), index=True)
    version: Mapped[int] = mapped_column(default=1)
    expected_output: Mapped[float] = mapped_column(default=0)
    output_unit: Mapped[str] = mapped_column(String(40), default='Piece')
    active: Mapped[bool] = mapped_column(default=True)
    created_by: Mapped[str] = mapped_column(String(36), default='')
    created_at: Mapped[str] = mapped_column(String(40), default='')
    updated_at: Mapped[str] = mapped_column(String(40), default='')

class ProductionFormulaItem(Base):
    __tablename__ = 'production_formula_items'
    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    company_id: Mapped[int] = mapped_column(default=1, index=True)
    branch_id: Mapped[str] = mapped_column(String(36), index=True)
    formula_id: Mapped[str] = mapped_column(String(36), index=True)
    material_sku: Mapped[str] = mapped_column(String(60), index=True)
    material_name: Mapped[str] = mapped_column(String(200))
    quantity: Mapped[float] = mapped_column(default=0)
    unit: Mapped[str] = mapped_column(String(40), default='')
    conversion_factor: Mapped[float] = mapped_column(default=1)
    unit_cost_snapshot: Mapped[float] = mapped_column(default=0)

class ProductionBatch(Base):
    __tablename__ = 'production_batches'
    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    company_id: Mapped[int] = mapped_column(default=1, index=True)
    branch_id: Mapped[str] = mapped_column(String(36), index=True)
    batch_number: Mapped[str] = mapped_column(String(100), index=True)
    production_date: Mapped[str] = mapped_column(String(30))
    output_sku: Mapped[str] = mapped_column(String(60), index=True)
    formula_id: Mapped[str] = mapped_column(String(36), index=True)
    formula_version: Mapped[int] = mapped_column(default=1)
    expected_output: Mapped[float] = mapped_column(default=0)
    actual_output: Mapped[float] = mapped_column(default=0)
    rejected_output: Mapped[float] = mapped_column(default=0)
    wip_output: Mapped[float] = mapped_column(default=0)
    responsible_user_id: Mapped[str] = mapped_column(String(36), index=True)
    status: Mapped[str] = mapped_column(String(40), default='DRAFT', index=True)
    planned_items_json: Mapped[str] = mapped_column(Text, default='[]')
    actual_items_json: Mapped[str] = mapped_column(Text, default='[]')
    idempotency_key: Mapped[str] = mapped_column(String(160), unique=True)
    created_at: Mapped[str] = mapped_column(String(40), default='')
    confirmed_at: Mapped[str] = mapped_column(String(40), default='')
    reversed_at: Mapped[str] = mapped_column(String(40), default='')

class ProductionMaterialUsage(Base):
    __tablename__ = 'production_material_usage'
    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    company_id: Mapped[int] = mapped_column(default=1, index=True)
    branch_id: Mapped[str] = mapped_column(String(36), index=True)
    batch_id: Mapped[str] = mapped_column(String(36), index=True)
    material_sku: Mapped[str] = mapped_column(String(60), index=True)
    quantity: Mapped[float] = mapped_column(default=0)
    unit: Mapped[str] = mapped_column(String(40), default='')
    applied_conversion: Mapped[float] = mapped_column(default=1)
    stock_quantity: Mapped[float] = mapped_column(default=0)
    unit_cost: Mapped[float] = mapped_column(default=0)
    total_cost: Mapped[float] = mapped_column(default=0)
    created_at: Mapped[str] = mapped_column(String(40), default='')

class ProductionOutput(Base):
    __tablename__ = 'production_outputs'
    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    company_id: Mapped[int] = mapped_column(default=1, index=True)
    branch_id: Mapped[str] = mapped_column(String(36), index=True)
    batch_id: Mapped[str] = mapped_column(String(36), index=True)
    output_sku: Mapped[str] = mapped_column(String(60), index=True)
    quantity: Mapped[float] = mapped_column(default=0)
    unit: Mapped[str] = mapped_column(String(40), default='Piece')
    output_status: Mapped[str] = mapped_column(String(30), default='WORK_IN_PROGRESS')
    created_at: Mapped[str] = mapped_column(String(40), default='')

class ProductionWastage(Base):
    __tablename__ = 'production_wastage'
    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    company_id: Mapped[int] = mapped_column(default=1, index=True)
    branch_id: Mapped[str] = mapped_column(String(36), index=True)
    batch_id: Mapped[str] = mapped_column(String(36), index=True)
    output_sku: Mapped[str] = mapped_column(String(60), index=True)
    quantity: Mapped[float] = mapped_column(default=0)
    unit: Mapped[str] = mapped_column(String(40), default='Piece')
    reason: Mapped[str] = mapped_column(String(300), default='')
    responsible_user_id: Mapped[str] = mapped_column(String(36), default='')
    created_at: Mapped[str] = mapped_column(String(40), default='')

class PurchaseRecordModel(Base):
    __tablename__ = 'purchase_records'
    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    company_id: Mapped[int] = mapped_column(default=1, index=True)
    branch_id: Mapped[str] = mapped_column(String(36), index=True)
    actor_user_id: Mapped[str] = mapped_column(String(36), index=True)
    purchase_number: Mapped[str] = mapped_column(String(80), index=True)
    supplier: Mapped[str] = mapped_column(String(200))
    purchase_date: Mapped[str] = mapped_column(String(30))
    reference: Mapped[str] = mapped_column(String(120), default='')
    payment_type: Mapped[str] = mapped_column(String(40), default='Cash')
    subtotal: Mapped[float] = mapped_column(default=0)
    discount: Mapped[float] = mapped_column(default=0)
    total: Mapped[float] = mapped_column(default=0)
    payload_json: Mapped[str] = mapped_column(Text, default='{}')
    created_at: Mapped[str] = mapped_column(String(40), default='')

class PaymentRecordModel(Base):
    __tablename__ = 'payment_records'
    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    company_id: Mapped[int] = mapped_column(default=1, index=True)
    branch_id: Mapped[str] = mapped_column(String(36), index=True)
    sale_id: Mapped[str] = mapped_column(String(36), index=True)
    cashier_user_id: Mapped[str] = mapped_column(String(36), index=True)
    amount: Mapped[float] = mapped_column(default=0)
    method: Mapped[str] = mapped_column(String(30))
    reference: Mapped[str] = mapped_column(String(160), default='')
    verification_status: Mapped[str] = mapped_column(String(30), default='PENDING_VERIFICATION')
    evidence_note: Mapped[str] = mapped_column(Text, default='')
    receipt_number: Mapped[str] = mapped_column(String(80), default='', index=True)
    idempotency_key: Mapped[str] = mapped_column(String(120), default='', index=True)
    created_at: Mapped[str] = mapped_column(String(40), default='')

class ReceiptRecordModel(Base):
    __tablename__ = 'receipt_records'
    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    company_id: Mapped[int] = mapped_column(default=1, index=True)
    branch_id: Mapped[str] = mapped_column(String(36), index=True)
    sale_id: Mapped[str] = mapped_column(String(36), index=True)
    payment_id: Mapped[str] = mapped_column(String(36), index=True)
    receipt_number: Mapped[str] = mapped_column(String(80), unique=True, index=True)
    amount: Mapped[float] = mapped_column(default=0)
    created_at: Mapped[str] = mapped_column(String(40), default='')

class MaterialReleaseModel(Base):
    __tablename__ = 'material_releases'
    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    company_id: Mapped[int] = mapped_column(default=1, index=True)
    branch_id: Mapped[str] = mapped_column(String(36), index=True)
    sale_id: Mapped[str] = mapped_column(String(36), index=True)
    storekeeper_user_id: Mapped[str] = mapped_column(String(36), index=True)
    release_number: Mapped[str] = mapped_column(String(80), unique=True, index=True)
    status: Mapped[str] = mapped_column(String(30), default='PARTIALLY_RELEASED')
    payload_json: Mapped[str] = mapped_column(Text, default='{}')
    created_at: Mapped[str] = mapped_column(String(40), default='')

class MaterialReleaseItemModel(Base):
    __tablename__ = 'material_release_items'
    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    company_id: Mapped[int] = mapped_column(default=1, index=True)
    branch_id: Mapped[str] = mapped_column(String(36), index=True)
    release_id: Mapped[str] = mapped_column(String(36), index=True)
    sale_id: Mapped[str] = mapped_column(String(36), index=True)
    sku: Mapped[str] = mapped_column(String(60), index=True)
    name: Mapped[str] = mapped_column(String(200))
    quantity: Mapped[float] = mapped_column(default=0)
    unit: Mapped[str] = mapped_column(String(40), default='Piece')

class CompanyPayload(BaseModel):
    registeredName: str
    tradingName: str
    category: str
    email: EmailStr
    phone: str
    country: str
    address: str
    currency: str
    timezone: str
    brandColor: str
    tagline: str = ''
    logoRef: str = ''
    secondaryColor: str = '#F7B500'
    accentColor: str = '#D7263D'
    showLogoReceipts: bool = True
    showLogoInvoices: bool = True
    useBrandColours: bool = True
    uiTheme: str = 'light'
    workspaceColours: Optional[dict[str, str]] = None
    uiFontScale: float = 1.0
    uiIconScale: float = 1.0
    uiControlScale: float = 1.0
    industryProfile: str = 'BLOCK_FACTORY_MANUFACTURING'
    documentTemplates: dict = {}

class IndustrySelectionPayload(BaseModel):
    industryProfile: str

class SchoolProfilePayload(BaseModel):
    schoolName: str
    schoolAbbreviation: str = ''
    schoolType: str
    schoolLevels: list[str]
    registrationNumber: str = ''
    motto: str = ''
    country: str
    region: str
    district: str = ''
    address: str
    telephone: str = ''
    email: str = ''
    logoRef: str = ''

class AcademicTermPayload(BaseModel):
    id: str = ''
    name: str
    startDate: str
    endDate: str
    isCurrent: bool = False

class AcademicYearPayload(BaseModel):
    name: str
    startDate: str
    endDate: str
    periodType: str
    periods: list[AcademicTermPayload]
    isActive: bool = False

class SchoolRecordPayload(BaseModel):
    recordKey: str = ''
    data: dict
    active: bool = True

class SchoolFeePaymentPayload(BaseModel):
    student_id: str = Field(min_length=1, max_length=36)
    academic_year_id: str = Field(min_length=1, max_length=36)
    term_id: str = Field(min_length=1, max_length=36)
    fee_ids: list[str] = Field(min_length=1, max_length=100)
    amount_pesewas: StrictInt = Field(gt=0)
    method: Literal['cash', 'mobile_money', 'bank_transfer']
    transaction_reference: str | None = Field(default=None, max_length=200)
    notes: str | None = Field(default=None, max_length=1000)
    idempotency_key: str = Field(min_length=16, max_length=100)

class SchoolFeeAssignmentPayload(BaseModel):
    student_id: str = ''
    class_name: str = ''
    academic_year_id: str = Field(min_length=1, max_length=36)
    term_id: str = Field(min_length=1, max_length=36)
    description: str = Field(min_length=1, max_length=160)
    amount_pesewas: StrictInt = Field(gt=0)
    due_date: str = ''
    confirm_class_assignment: bool = False

class SchoolFeePaymentReversalPayload(BaseModel):
    reason: str = Field(min_length=1, max_length=1000)

class AdmissionCompletePayload(BaseModel):
    draftId: str = ''
    data: dict

class OwnerPayload(BaseModel):
    fullName: str
    role: str
    phone: str
    email: EmailStr
    identificationType: str = ''
    idNumber: str = ''
    dateOfBirth: str = ''
    gender: str = ''
    photoRef: str = ''

class OwnerSecurityPayload(BaseModel):
    username: str
    email: EmailStr
    password: str = ''
    twoFactorEnabled: bool = True
    emailNotifications: bool = True
    smsNotifications: bool = False
    recoveryPhone: str = ''
    recoveryEmail: str = ''

class OwnerLoginPayload(BaseModel):
    username: str
    password: str

class StaffRecoveryRequestPayload(BaseModel):
    identifier: str

class PasswordRecoveryResetPayload(BaseModel):
    code: str
    password: str

class OwnerRecoveryCodesPayload(BaseModel):
    revokeExisting: bool = False

class BranchPayload(BaseModel):
    name: str
    code: str
    location: str
    phone: str = ''
    manager: str
    branchType: str = 'Sales & Warehouse'
    email: str = ''
    managerContact: str = ''
    managerUsername: str = ''
    managerPassword: str = ''
    managerRole: str = 'BRANCH_MANAGER'
    deviceName: str = ''
    activateDevice: bool = False
    permissions: dict = {}

class BranchUpdatePayload(BaseModel):
    name: str
    code: str
    location: str
    phone: str = ''
    manager: str
    branchType: str = 'Sales & Warehouse'
    email: str = ''
    managerContact: str = ''
    status: str = 'Active'
    managerUsername: str = ''
    managerPassword: str = ''

class LoginPayload(BaseModel):
    branchId: str
    username: str
    password: str
    loginRole: str
    deviceId: str = ''

class SchoolLoginPayload(BaseModel):
    username: str
    password: str

class SchoolDeviceActivationPayload(BaseModel):
    deviceRole: str = 'School Workstation'
    enrollmentToken: str = ''

class SchoolActivationActor(BaseModel):
    actor_id: str
    company_id: int
    full_name: str
    role: str
class StaffPayload(BaseModel):
    branchId: str = ''
    username: str
    email: str = ''
    fullName: str
    role: str
    password: str
    permissions: Optional[list[str]] = None

class StaffUpdatePayload(BaseModel):
    fullName: Optional[str] = None
    email: Optional[str] = None
    role: Optional[str] = None
    active: Optional[bool] = None
    permissions: Optional[list[str]] = None

class CompanyUserCreatePayload(StaffPayload):
    pass

class SchoolUserCreatePayload(BaseModel):
    fullName: str
    username: str
    email: str = ''
    phone: str = ''
    role: str
    staffRecordId: str = ''
    staffId: str = ''
    position: str = ''
    department: str = ''
    password: str
    active: bool = True

class SchoolUserUpdatePayload(BaseModel):
    fullName: Optional[str] = None
    email: Optional[str] = None
    phone: Optional[str] = None
    role: Optional[str] = None
    staffRecordId: Optional[str] = None
    staffId: Optional[str] = None
    position: Optional[str] = None
    department: Optional[str] = None
    active: Optional[bool] = None

class SchoolUserPasswordPayload(BaseModel):
    password: str

class SchoolRolePermissionsPayload(BaseModel):
    permissions: list[str] = []

class CompanyUserUpdatePayload(BaseModel):
    fullName: Optional[str] = None
    email: Optional[str] = None
    role: Optional[str] = None
    branchId: Optional[str] = None
    active: Optional[bool] = None
    permissions: Optional[list[str]] = None

class RoleDefinitionPayload(BaseModel):
    name: str
    description: str = ''
    permissions: list[str] = []

class CustomerPayload(BaseModel):
    branchId: str
    name: str
    phone: str = ''
    email: str = ''
    address: str = ''
    customerType: str = 'Retail'
    creditLimit: float = 0
    active: bool = True

class PasswordResetPayload(BaseModel):
    password: str

class DevicePayload(BaseModel):
    branchId: str = ''
    deviceName: str = ''
    deviceType: str = 'Desktop'
    validity: str = 'Permanent'
    installationId: str = ''
    deviceRole: str = 'Branch Workstation'
    deviceScope: Literal['HEADQUARTERS', 'BRANCH'] = 'BRANCH'
    enrollmentToken: str = ''

class FeedbackPayload(BaseModel):
    branchId: str = ''
    category: str = 'GENERAL_FEEDBACK'
    subject: str
    description: str
    severity: str = 'LOW'
    module: str = ''
    attachmentName: str = ''
    attachmentType: str = ''
    attachmentData: str = ''

class FeedbackReplyPayload(BaseModel):
    branchId: str
    reportId: str
    message: str

class SchoolFeedbackReplyPayload(BaseModel):
    reportId: str
    message: str

class SchoolDiagnosticPayload(BaseModel):
    title: str = 'School Management application error'
    message: str
    severity: str = 'MEDIUM'
    component: str = 'School Management'

class SaleItemPayload(BaseModel):
    sku: str
    name: str
    quantity: float
    unit: str
    unitPrice: float
    discountPercent: float = 0

class SalePayload(BaseModel):
    branchId: str
    documentType: str = 'SALE'
    customerName: str = 'Walk-in Customer'
    vatPercent: float = 15
    notes: str = ''
    items: list[SaleItemPayload]

class ProductPayload(BaseModel):
    branchId: str
    sku: str
    barcode: str = ''
    name: str
    category: str
    brand: str = ''
    productType: str = ''
    variant: str = ''
    unit: str = 'Piece'
    stock: float = 0
    price: float = 0
    inventoryClass: str = 'FINISHED_GOOD'
    purchaseCost: float = 0
    reorderLevel: float = 0
    reservedStock: float = 0
    supplier: str = ''
    dimensions: str = ''
    blockType: str = ''
    unitConversion: dict[str, float] = {}
    productionBatchRef: str = ''
    productionDate: str = ''
    processingStage: str = ''
    expectedCompletionDate: str = ''
    damagedQuantity: float = 0
    inventoryStatus: str = 'AVAILABLE'

class InventoryConfigPayload(BaseModel):
    branchId: str
    configType: str
    name: str
    baseUnit: str = ''
    conversionFactor: float = 1

class ProductionFormulaItemPayload(BaseModel):
    materialSku: str
    quantity: float
    unit: str

class ProductionFormulaPayload(BaseModel):
    branchId: str
    formulaRef: str = ''
    name: str
    outputSku: str
    version: int = 1
    expectedOutput: float
    outputUnit: str
    items: list[ProductionFormulaItemPayload]
    active: bool = True

class ProductionBatchMaterialPayload(BaseModel):
    materialSku: str
    quantity: float
    unit: str

class ProductionBatchPayload(BaseModel):
    branchId: str
    productionDate: str
    outputSku: str
    formulaId: str
    expectedOutput: float
    actualOutput: float = 0
    rejectedOutput: float = 0
    actualItems: list[ProductionBatchMaterialPayload] = []
    wastageReason: str = ''

class ProductionBatchUpdatePayload(BaseModel):
    productionDate: Optional[str] = None
    expectedOutput: Optional[float] = None
    actualOutput: Optional[float] = None
    rejectedOutput: Optional[float] = None
    actualItems: Optional[list[ProductionBatchMaterialPayload]] = None
    wastageReason: Optional[str] = None

class ProductionReversalPayload(BaseModel):
    reason: str

class StockAdjustmentPayload(BaseModel):
    branchId: str
    quantity: float
    reason: str

class PaymentPayload(BaseModel):
    branchId: str
    saleId: str
    amount: float
    method: str
    reference: str = ''
    evidenceNote: str = ''
    idempotencyKey: str = ''

class PaymentVerificationPayload(BaseModel):
    evidenceNote: str

class MaterialReleaseItemPayload(BaseModel):
    sku: str
    quantity: float

class MaterialReleasePayload(BaseModel):
    branchId: str
    saleId: str
    items: list[MaterialReleaseItemPayload]

class PurchaseItemPayload(BaseModel):
    sku: str
    name: str
    quantity: float
    unit: str
    unitCost: float

class PurchasePayload(BaseModel):
    branchId: str
    supplier: str
    purchaseDate: str
    reference: str = ''
    paymentType: str = 'Cash'
    discount: float = 0
    notes: str = ''
    items: list[PurchaseItemPayload]

class CloudConnectionPayload(BaseModel):
    projectUrl: str
    projectRef: str
    databaseHost: str
    databasePort: int = 5432
    databaseName: str
    databaseUser: str
    databasePassword: str = ''

class SyncSettingsPayload(BaseModel):
    branchId: str
    onlineEnabled: bool = True
    autoSyncEnabled: bool = True
    intervalMinutes: int = 15

class SyncRunPayload(BaseModel):
    branchId: str

app = FastAPI(title='YenkasaBusinessSuite Local API')
app.add_middleware(CORSMiddleware, allow_origins=['null', 'http://localhost:5173', 'http://127.0.0.1:5173', 'http://localhost:5174', 'http://127.0.0.1:5174', 'file://'], allow_methods=['GET', 'PUT', 'POST', 'PATCH', 'DELETE', 'OPTIONS'], allow_headers=['Content-Type', 'X-Role', 'X-Owner-Session', 'X-School-User-Session', 'X-Cloud-Test', 'X-User-Id', 'X-Branch-Id', 'X-Device-Id'])

def backup_sqlite_before_startup_changes() -> None:
    if not settings.local_database_url.startswith('sqlite:///'):
        return
    raw_path = settings.local_database_url.removeprefix('sqlite:///')
    database_path = Path(raw_path).resolve()
    if not database_path.exists() or database_path.name == ':memory:':
        return
    backup_dir = database_path.parent / 'backups'
    backup_dir.mkdir(parents=True, exist_ok=True)
    backup_path = backup_dir / f'{database_path.stem}.pre-startup-{uuid4().hex}.db'
    if os.getenv('YENKASA_INITIALIZING_LOCAL_DB') != '1':
        backup_database(database_path, backup_path)

backup_sqlite_before_startup_changes()
if os.getenv('YENKASA_SKIP_SCHEMA_CREATE', '').strip() != '1':
    Base.metadata.create_all(engine)

def ensure_branch_columns() -> None:
    if not settings.local_database_url.startswith('sqlite') or 'branches' not in inspect(engine).get_table_names():
        return
    columns = {column['name'] for column in inspect(engine).get_columns('branches')}
    additions = {'branch_type': "VARCHAR(100) DEFAULT 'Sales & Warehouse'", 'email': "VARCHAR(320) DEFAULT ''", 'manager_contact': "VARCHAR(50) DEFAULT ''", 'manager_user_id': "VARCHAR(36) DEFAULT ''", 'permissions_json': "TEXT DEFAULT '{}'"}
    with engine.begin() as connection:
        for name, definition in additions.items():
            if name not in columns:
                connection.execute(text(f'ALTER TABLE branches ADD COLUMN {name} {definition}'))

def ensure_device_columns() -> None:
    if not settings.local_database_url.startswith('sqlite') or 'device_activations' not in inspect(engine).get_table_names():
        return
    columns = {column['name'] for column in inspect(engine).get_columns('device_activations')}
    additions = {'branch_id': "VARCHAR(36) DEFAULT ''", 'device_scope': "VARCHAR(24) DEFAULT 'BRANCH'", 'activation_code': "VARCHAR(40) DEFAULT ''", 'device_type': "VARCHAR(80) DEFAULT 'Desktop'", 'validity': "VARCHAR(80) DEFAULT 'Permanent'", 'installation_id': "VARCHAR(36) DEFAULT ''", 'hostname': "VARCHAR(160) DEFAULT ''", 'operating_system': "VARCHAR(120) DEFAULT ''", 'operating_system_version': "VARCHAR(200) DEFAULT ''", 'architecture': "VARCHAR(80) DEFAULT ''", 'network_interface': "VARCHAR(120) DEFAULT ''", 'mac_address': "VARCHAR(80) DEFAULT ''", 'local_ip_address': "VARCHAR(80) DEFAULT ''", 'application_version': "VARCHAR(60) DEFAULT ''", 'activated_by_user_id': "VARCHAR(80) DEFAULT ''", 'registration_status': "VARCHAR(40) DEFAULT 'PENDING'", 'registered_at': "VARCHAR(40) DEFAULT ''", 'registration_error': "TEXT DEFAULT ''", 'updated_at': "VARCHAR(40) DEFAULT ''"}
    with engine.begin() as connection:
        for name, definition in additions.items():
            if name not in columns:
                connection.execute(text(f'ALTER TABLE device_activations ADD COLUMN {name} {definition}'))
        connection.execute(text("""
            UPDATE device_activations SET device_scope = 'HEADQUARTERS'
            WHERE branch_id = '' AND company_id IN (
                SELECT id FROM companies WHERE industry_profile = 'BEVERAGE_WATER_MANUFACTURING'
            )
        """))

def ensure_school_device_account_columns() -> None:
    if not settings.local_database_url.startswith('sqlite') or 'school_device_accounts' not in inspect(engine).get_table_names():
        return
    columns = {column['name'] for column in inspect(engine).get_columns('school_device_accounts')}
    with engine.begin() as connection:
        if 'pending' not in columns:
            connection.execute(text("ALTER TABLE school_device_accounts ADD COLUMN pending BOOLEAN NOT NULL DEFAULT 1"))
        if 'revision' not in columns:
            connection.execute(text("ALTER TABLE school_device_accounts ADD COLUMN revision VARCHAR(36) NOT NULL DEFAULT ''"))

def ensure_user_columns() -> None:
    if not settings.local_database_url.startswith('sqlite') or 'user_accounts' not in inspect(engine).get_table_names():
        return
    columns = {column['name'] for column in inspect(engine).get_columns('user_accounts')}
    additions = {
        'permissions_json': "TEXT DEFAULT '[]'",
        'phone': "VARCHAR(50) DEFAULT ''",
        'staff_record_id': "VARCHAR(36) DEFAULT ''",
        'staff_id': "VARCHAR(120) DEFAULT ''",
        'position': "VARCHAR(120) DEFAULT ''",
        'department': "VARCHAR(120) DEFAULT ''",
        'password_version': 'INTEGER DEFAULT 1',
        'active_version': 'INTEGER DEFAULT 1',
    }
    with engine.begin() as connection:
        for name, definition in additions.items():
            if name not in columns:
                connection.execute(
                    text(f'ALTER TABLE user_accounts ADD COLUMN {name} {definition}')
                )
        connection.execute(text(
            "CREATE UNIQUE INDEX IF NOT EXISTS uq_school_user_company_username "
            "ON user_accounts (company_id, lower(username)) WHERE branch_id = ''"
        ))

def ensure_owner_columns() -> None:
    if not settings.local_database_url.startswith('sqlite') or 'owners' not in inspect(engine).get_table_names():
        return
    columns = {column['name'] for column in inspect(engine).get_columns('owners')}
    additions = {
        'username': "VARCHAR(120) DEFAULT 'brightkofi'",
        'password_hash': "TEXT DEFAULT ''",
        'two_factor_enabled': 'BOOLEAN DEFAULT 1',
        'email_notifications': 'BOOLEAN DEFAULT 1',
        'sms_notifications': 'BOOLEAN DEFAULT 0',
        'recovery_phone': "VARCHAR(50) DEFAULT ''",
        'recovery_email': "VARCHAR(320) DEFAULT ''",
        'password_version': 'INTEGER DEFAULT 1',
    }
    with engine.begin() as connection:
        for name, definition in additions.items():
            if name not in columns:
                connection.execute(text(f'ALTER TABLE owners ADD COLUMN {name} {definition}'))

def ensure_company_columns() -> None:
    if not settings.local_database_url.startswith('sqlite') or 'companies' not in inspect(engine).get_table_names():
        return
    columns = {column['name'] for column in inspect(engine).get_columns('companies')}
    with engine.begin() as connection:
        additions = {
            'workspace_id': 'VARCHAR(36)',
            'ui_theme': "VARCHAR(20) DEFAULT 'light'",
            'workspace_colours_json': "TEXT DEFAULT '{}'",
            'ui_font_scale': 'FLOAT DEFAULT 1.0',
            'ui_icon_scale': 'FLOAT DEFAULT 1.0',
            'ui_control_scale': 'FLOAT DEFAULT 1.0',
            'industry_profile': "VARCHAR(60) DEFAULT 'BLOCK_FACTORY_MANUFACTURING'",
            'document_templates_json': "TEXT DEFAULT '{}'",
        }
        for name, definition in additions.items():
            if name not in columns:
                connection.execute(text(f'ALTER TABLE companies ADD COLUMN {name} {definition}'))
        rows = connection.execute(text("SELECT id FROM companies WHERE workspace_id IS NULL OR workspace_id = ''")).fetchall()
        requested_workspace_id = os.getenv('YENKASA_WORKSPACE_ID', '').strip()
        for row in rows:
            connection.execute(text('UPDATE companies SET workspace_id = :workspace_id WHERE id = :id'), {
                'workspace_id': requested_workspace_id or str(uuid4()), 'id': row[0],
            })
        connection.execute(text('CREATE UNIQUE INDEX IF NOT EXISTS uq_companies_workspace_id ON companies (workspace_id)'))


def ensure_school_fee_schema_keys() -> None:
    if not settings.local_database_url.startswith('sqlite'):
        return

    if os.getenv('YENKASA_WORKSPACE_INDUSTRY', '').strip() != 'SCHOOL_MANAGEMENT':
        with Session(engine) as session:
            industries = set(
                session.scalars(
                    select(Company.industry_profile)
                ).all()
            )

            if industries != {'SCHOOL_MANAGEMENT'}:
                return

    from app.school_sqlite_schema import ensure_school_fee_parent_keys

    with engine.begin() as connection:
        connection.exec_driver_sql('BEGIN IMMEDIATE')

        repaired = ensure_school_fee_parent_keys(
            connection.connection.driver_connection
        )

        if repaired:
            print(
                '[school-schema] Restored parent keys:',
                ', '.join(repaired)
            )


def ensure_school_sync_indexes() -> None:
    if not settings.local_database_url.startswith('sqlite'):
        return
    if 'sync_outbox' not in inspect(engine).get_table_names():
        return
    with engine.begin() as connection:
        connection.exec_driver_sql(
            'CREATE INDEX IF NOT EXISTS ix_sync_outbox_school_queue '
            'ON sync_outbox (company_id, branch_id, status, created_at)'
        )
        connection.exec_driver_sql(
            'CREATE INDEX IF NOT EXISTS ix_sync_outbox_entity_history '
            'ON sync_outbox (company_id, entity_id, status, created_at)'
        )


def ensure_school_profile_columns() -> None:
    if not settings.local_database_url.startswith('sqlite') or 'school_profiles' not in inspect(engine).get_table_names():
        return
    columns = {column['name'] for column in inspect(engine).get_columns('school_profiles')}
    if 'school_abbreviation' not in columns:
        with engine.begin() as connection:
            connection.execute(text("ALTER TABLE school_profiles ADD COLUMN school_abbreviation VARCHAR(12) DEFAULT ''"))

def ensure_sales_columns() -> None:
    if not settings.local_database_url.startswith('sqlite') or 'sales_records' not in inspect(engine).get_table_names():
        return
    columns = {column['name'] for column in inspect(engine).get_columns('sales_records')}
    additions = {
        'amount_paid': 'FLOAT DEFAULT 0',
        'payment_status': "VARCHAR(30) DEFAULT 'UNPAID'",
        'fulfilment_status': "VARCHAR(30) DEFAULT 'AWAITING_PAYMENT'",
    }
    with engine.begin() as connection:
        for name, definition in additions.items():
            if name not in columns:
                connection.execute(text(f'ALTER TABLE sales_records ADD COLUMN {name} {definition}'))

def ensure_product_columns() -> None:
    if not settings.local_database_url.startswith('sqlite') or 'product_catalog_items' not in inspect(engine).get_table_names():
        return
    columns = {column['name'] for column in inspect(engine).get_columns('product_catalog_items')}
    additions = {
        'inventory_class': "VARCHAR(30) DEFAULT 'FINISHED_GOOD'",
        'purchase_cost': 'FLOAT DEFAULT 0',
        'reorder_level': 'FLOAT DEFAULT 0',
        'reserved_stock': 'FLOAT DEFAULT 0',
        'supplier': "VARCHAR(200) DEFAULT ''",
        'dimensions': "VARCHAR(120) DEFAULT ''",
        'block_type': "VARCHAR(80) DEFAULT ''",
        'unit_conversion_json': "TEXT DEFAULT '{}'",
        'production_batch_ref': "VARCHAR(100) DEFAULT ''",
        'production_date': "VARCHAR(30) DEFAULT ''",
        'processing_stage': "VARCHAR(80) DEFAULT ''",
        'expected_completion_date': "VARCHAR(30) DEFAULT ''",
        'damaged_quantity': 'FLOAT DEFAULT 0',
        'inventory_status': "VARCHAR(40) DEFAULT 'AVAILABLE'",
    }
    with engine.begin() as connection:
        for name, definition in additions.items():
            if name not in columns:
                connection.execute(text(f'ALTER TABLE product_catalog_items ADD COLUMN {name} {definition}'))

ensure_branch_columns()
ensure_device_columns()
ensure_school_device_account_columns()
ensure_user_columns()
ensure_owner_columns()
ensure_company_columns()
ensure_school_profile_columns()
ensure_school_fee_schema_keys()
ensure_school_sync_indexes()
ensure_sales_columns()
ensure_product_columns()

# Fail closed if a workspace registry ever points at another industry's database.
workspace_industry = os.getenv('YENKASA_WORKSPACE_INDUSTRY', '').strip()
if workspace_industry:
    with Session(engine) as workspace_session:
        existing_industries = set(workspace_session.scalars(select(Company.industry_profile)).all())
        if existing_industries and existing_industries != {workspace_industry}:
            raise RuntimeError('Workspace database industry mismatch; backend startup refused')

CATALOG_SEED = [
    {'sku': 'CEM-GHA-325N', 'barcode': '615110000001', 'name': 'Ghacem Super Strong 32.5N (50kg)', 'category': 'Cement', 'brand': 'Ghacem', 'product_type': 'General Purpose Cement', 'variant': '32.5N Â· 50kg bag', 'unit': 'Bag', 'stock': 480, 'selling_price': 85},
    {'sku': 'CEM-GHA-425R', 'barcode': '615110000002', 'name': 'Ghacem Super Strong 42.5R (50kg)', 'category': 'Cement', 'brand': 'Ghacem', 'product_type': 'Rapid Strength Cement', 'variant': '42.5R Â· 50kg bag', 'unit': 'Bag', 'stock': 260, 'selling_price': 92},
    {'sku': 'CEM-DAN-425R', 'barcode': '615110000003', 'name': 'Dangote Cement 42.5R (50kg)', 'category': 'Cement', 'brand': 'Dangote', 'product_type': 'Rapid Strength Cement', 'variant': '42.5R Â· 50kg bag', 'unit': 'Bag', 'stock': 320, 'selling_price': 90},
    {'sku': 'CEM-CBI-325N', 'barcode': '615110000004', 'name': 'CBI Ghana 32.5N (50kg)', 'category': 'Cement', 'brand': 'CBI', 'product_type': 'General Purpose Cement', 'variant': '32.5N Â· 50kg bag', 'unit': 'Bag', 'stock': 180, 'selling_price': 83},
    {'sku': 'IRO-TOR-012', 'barcode': '615110000012', 'name': 'Tor Steel Reinforcement Bar 12mm (12m)', 'category': 'Iron Rods', 'brand': 'TOR', 'product_type': 'High Yield Reinforcement Bar', 'variant': '12mm Â· 12m length', 'unit': 'Piece', 'stock': 150, 'selling_price': 185},
    {'sku': 'IRO-TOR-016', 'barcode': '615110000016', 'name': 'Tor Steel Reinforcement Bar 16mm (12m)', 'category': 'Iron Rods', 'brand': 'TOR', 'product_type': 'High Yield Reinforcement Bar', 'variant': '16mm Â· 12m length', 'unit': 'Piece', 'stock': 90, 'selling_price': 320},
    {'sku': 'BLO-HOL-006', 'barcode': '615110000021', 'name': 'Hollow Block 6 inch', 'category': 'Blocks', 'brand': 'Local Manufacture', 'product_type': 'Hollow Concrete Block', 'variant': '6 inch Â· standard', 'unit': 'Piece', 'stock': 4200, 'selling_price': 8.5},
    {'sku': 'PAI-ABC-020', 'barcode': '615110000031', 'name': 'ABC Emulsion Paint 20L - White', 'category': 'Paints', 'brand': 'ABC Paints', 'product_type': 'Emulsion Paint', 'variant': '20L Â· White', 'unit': 'Tin', 'stock': 28, 'selling_price': 460},
    {'sku': 'PVC-WAV-002', 'barcode': '615110000041', 'name': 'WAVIN PVC Pipe 2 inch (6m)', 'category': 'Plumbing', 'brand': 'WAVIN', 'product_type': 'uPVC Pressure Pipe', 'variant': '2 inch Â· 6m length', 'unit': 'Piece', 'stock': 85, 'selling_price': 75},
    {'sku': 'ROO-ALU-035', 'barcode': '615110000051', 'name': 'Aluzinc Roofing Sheet 0.35mm', 'category': 'Roofing', 'brand': 'Aluzinc', 'product_type': 'Corrugated Roofing Sheet', 'variant': '0.35mm Â· 3m length', 'unit': 'Sheet', 'stock': 120, 'selling_price': 230},
    {'sku': 'BWI-LOC-025', 'barcode': '615110000061', 'name': 'Binding Wire 25kg', 'category': 'Hardware', 'brand': 'Local Manufacture', 'product_type': 'Binding Wire', 'variant': '25kg roll', 'unit': 'Roll', 'stock': 42, 'selling_price': 320},
    {'sku': 'TIL-MAX-6060', 'barcode': '615110000071', 'name': 'MaxTile Ceramic Floor Tile', 'category': 'Tiles', 'brand': 'MaxTile', 'product_type': 'Ceramic Floor Tile', 'variant': '60 Ã— 60cm Â· assorted', 'unit': 'Box', 'stock': 310, 'selling_price': 95},
]

def ensure_branch_catalog(session: Session, company_id: int, branch_id: str) -> None:
    if session.scalar(select(ProductCatalogItem.id).where(ProductCatalogItem.company_id == company_id, ProductCatalogItem.branch_id == branch_id).limit(1)) is not None:
        return
    for seed in CATALOG_SEED:
        session.add(ProductCatalogItem(id=str(uuid4()), company_id=company_id, branch_id=branch_id, created_at=now_iso(), **seed))
    session.commit()

@app.exception_handler(HTTPException)
async def http_error(_: Request, exc: HTTPException) -> JSONResponse:
    return JSONResponse(status_code=exc.status_code, content={'error': {'message': exc.detail}})

@app.exception_handler(RequestValidationError)
async def validation_error(_: Request, exc: RequestValidationError) -> JSONResponse:
    return JSONResponse(status_code=422, content=jsonable_encoder({'error': {'message': 'Validation failed', 'fields': exc.errors()}}))

@app.get('/health')
def health() -> dict[str, str]:
    return {'status': 'ok', 'service': 'local-api', 'workspaceId': os.getenv('YENKASA_WORKSPACE_ID', ''), 'industryId': workspace_industry}

@app.get('/api/company')
def get_company() -> Optional[dict]:
    with Session(engine) as session:
        company = session.scalar(select(Company).order_by(Company.id))
        if company is None or is_pending_industry_placeholder(company): return None
        return to_payload(company)

def is_pending_industry_placeholder(company: Company) -> bool:
    """Recognize legacy launcher rows without treating them as registered organizations."""
    placeholders = {
        ('School profile pending', 'School', 'Education', 'SCHOOL_MANAGEMENT'),
        ('Business profile pending', 'Business', 'Building Materials', 'BLOCK_FACTORY_MANUFACTURING'),
    }
    return (
        company.registered_name,
        company.trading_name,
        company.category,
        company.industry_profile,
    ) in placeholders

def organization_setup_complete(session: Session, company: Company) -> bool:
    if is_pending_industry_placeholder(company):
        return False
    if company.industry_profile == 'SCHOOL_MANAGEMENT':
        profile = session.scalar(select(SchoolProfile).where(SchoolProfile.company_id == company.id))
        return profile is not None and profile.setup_status == 'COMPLETED'
    return True

@app.get('/api/industry/selection')
def get_industry_selection() -> dict:
    """Return the organization industry, or the persisted first-run choice."""
    with Session(engine) as session:
        company = session.scalar(select(Company).order_by(Company.id))
        selected = session.scalar(select(IndustrySelection).order_by(IndustrySelection.id))
        profile = company.industry_profile if company is not None else (selected.industry_profile if selected is not None else '')
        return {'industryProfile': profile, 'organizationConfigured': company is not None and organization_setup_complete(session, company)}

@app.put('/api/industry/selection')
def save_industry_selection(payload: IndustrySelectionPayload, request: Request) -> dict:
    profile = payload.industryProfile.strip().upper()
    if workspace_industry and profile != workspace_industry:
        raise HTTPException(409, 'Industry does not match the active workspace')
    selectable = {'BLOCK_FACTORY_MANUFACTURING', 'SCHOOL_MANAGEMENT', 'BUILDERS_STOCK_MANAGEMENT'}
    if profile == 'BEVERAGE_WATER_MANUFACTURING' and workspace_industry == profile:
        _require_industry_authority(request)
        selectable.add(profile)
    if profile not in selectable:
        raise HTTPException(422, 'Choose an available industry package')
    with Session(engine) as session:
        company = session.scalar(select(Company).order_by(Company.id))
        if company is not None and not is_pending_industry_placeholder(company):
            if company.industry_profile != profile:
                raise HTTPException(409, 'This organization is registered to a different industry. Create a separate organization to use another industry.')
            return {'industryProfile': company.industry_profile, 'organizationConfigured': organization_setup_complete(session, company)}
        require_hq(request, allow_initial_setup=True)
        selected = session.scalar(select(IndustrySelection).order_by(IndustrySelection.id))
        if selected is not None and selected.industry_profile != profile:
            raise HTTPException(409, 'An industry has already been selected for this installation.')
        if selected is None:
            selected = IndustrySelection(industry_profile=profile, selected_at=now_iso())
            session.add(selected)
        session.commit()
        return {'industryProfile': profile, 'organizationConfigured': False}

@app.put('/api/company')
def save_company(payload: CompanyPayload, request: Request) -> dict:
    require_hq(request, allow_initial_setup=True)
    if workspace_industry and payload.industryProfile != workspace_industry:
        raise HTTPException(409, 'Industry does not match the active workspace')
    required_fields = {'registeredName': payload.registeredName, 'tradingName': payload.tradingName, 'category': payload.category, 'phone': payload.phone, 'country': payload.country, 'address': payload.address, 'currency': payload.currency, 'timezone': payload.timezone}
    if any(not value.strip() for value in required_fields.values()): raise HTTPException(422, 'All required company details must be provided')
    if payload.logoRef:
        if len(payload.logoRef) > 3_000_000: raise HTTPException(422, 'Logo data is too large')
        if not payload.logoRef.startswith(('data:image/png;base64,', 'data:image/jpeg;base64,', 'data:image/webp;base64,')): raise HTTPException(422, 'Logo must be PNG, JPG or WebP image data')
    if payload.workspaceColours is not None:
        allowed = {'button', 'menu', 'background', 'surface', 'text', 'mutedText', 'heading', 'card1', 'card2', 'card3', 'card4', 'card5'}
        allowed.update({'sidebar', 'header'})
        allowed.update({f'{mode}_{key}' for mode in ('light', 'dark') for key in tuple(allowed)})
        if any(key not in allowed or not re.fullmatch(r'#[0-9a-fA-F]{6}', value) for key, value in payload.workspaceColours.items()):
            raise HTTPException(422, 'Invalid workspace colour configuration')
    if payload.uiTheme not in {'light', 'dark', 'system'}: raise HTTPException(422, 'UI theme must be light, dark or system')
    if not 0.85 <= payload.uiFontScale <= 1.2 or not 0.85 <= payload.uiIconScale <= 1.2 or not 0.85 <= payload.uiControlScale <= 1.2:
        raise HTTPException(422, 'UI scale values must be between 0.85 and 1.2')
    with Session(engine) as session:
        company = session.scalar(select(Company).order_by(Company.id))
        if company is None: company = Company(); session.add(company)
        if payload.industryProfile not in INDUSTRY_PROFILES:
            raise HTTPException(422, 'Select a supported business industry')
        company.registered_name = payload.registeredName.strip(); company.trading_name = payload.tradingName.strip(); company.category = payload.category; company.email = str(payload.email); company.phone = payload.phone; company.country = payload.country; company.address = payload.address; company.currency = payload.currency; company.timezone = payload.timezone; company.brand_color = payload.brandColor; company.industry_profile = payload.industryProfile
        company.tagline = payload.tagline; company.logo_ref = payload.logoRef; company.secondary_color = payload.secondaryColor; company.accent_color = payload.accentColor; company.show_logo_receipts = payload.showLogoReceipts; company.show_logo_invoices = payload.showLogoInvoices; company.use_brand_colours = payload.useBrandColours; company.ui_theme = payload.uiTheme; company.ui_font_scale = payload.uiFontScale; company.ui_icon_scale = payload.uiIconScale; company.ui_control_scale = payload.uiControlScale; company.document_templates_json = json.dumps(payload.documentTemplates)
        if payload.workspaceColours is not None:
            company.workspace_colours_json = json.dumps(payload.workspaceColours)
        installation_id = get_installation_id(session)
        session.commit(); session.refresh(company)
        try:
            info = detect_device_information(settings.yenkasa_app_version, installation_id)
            sync_installation_to_developer_console(company, None, info)
        except Exception as error:
            print(f'[telemetry] company registration deferred: {type(error).__name__}')
        return to_payload(company)

SCHOOL_SETUP_STEPS = [
    ('SCHOOL_PROFILE', 'School Profile'),
    ('ACADEMIC_YEAR_TERMS', 'Academic Year & Terms'),
    ('CLASSES_STREAMS', 'Classes & Streams'),
    ('SUBJECTS', 'Subjects'),
    ('GRADING_ASSESSMENTS', 'Grading & Assessments'),
    ('FINISH', 'Finish'),
]
SUPPORTED_SCHOOL_LEVELS = {'CRECHE', 'NURSERY', 'KINDERGARTEN', 'PRIMARY', 'JUNIOR_HIGH', 'SENIOR_HIGH'}
SUPPORTED_SCHOOL_TYPES = {'CRECHE_AND_NURSERY', 'PRIMARY_SCHOOL', 'JUNIOR_HIGH_SCHOOL', 'SENIOR_HIGH_SCHOOL', 'BASIC_SCHOOL', 'MIXED_SCHOOL'}

def require_school_setup_access(request: Request, permission: str = 'school_setup_manage') -> tuple[int, str]:
    if request.headers.get('x-school-user-session'):
        actor = require_school_actor(request, permission=permission)
        return actor.company_id, ''
    user_id = request.headers.get('x-user-id', '')
    if user_id:
        actor = require_actor(request, SCHOOL_STAFF_ROLES, request.headers.get('x-branch-id', ''), permission)
        return actor.company_id, ''
    require_hq(request, allow_initial_setup=True)
    return 1, ''

def require_school_sync_access(request: Request) -> int:
    if request.headers.get('x-owner-session'):
        require_hq(request)
        return 1
    actor = require_school_actor(request)
    return actor.company_id


SCHOOL_RESOURCE_PERMISSIONS = {
    'classes': SCHOOL_MODULE_PERMISSIONS['classes'],
    'subjects': SCHOOL_MODULE_PERMISSIONS['subjects'],
    'grading': (
        'examinations_edit',
        'grading_create',
        'grading_edit',
        'grading_delete',
    ),
    'class-book-allocations': (
        'classes_view', 'owner_settings', 'owner_settings', 'owner_settings',
    ),
    'prospectus': (
        'admissions_view', 'admissions_create', 'admissions_edit', 'admissions_delete',
    ),
    'school-settings': (
        'school_fees_view', 'owner_settings', 'owner_settings', 'owner_settings',
    ),
    'students': SCHOOL_MODULE_PERMISSIONS['students'],
    'admissions': SCHOOL_MODULE_PERMISSIONS['admissions'],
    'teachers': SCHOOL_MODULE_PERMISSIONS['teachers'],
    'fees': SCHOOL_MODULE_PERMISSIONS['school_fees'],
    'attendance': SCHOOL_MODULE_PERMISSIONS['attendance'],
    'examinations': SCHOOL_MODULE_PERMISSIONS['examinations'],
    'exam-results': SCHOOL_MODULE_PERMISSIONS['examinations'],
    'timetable': SCHOOL_MODULE_PERMISSIONS['timetable'],
}

def validate_school_logo(logo_ref: str) -> None:
    if not logo_ref:
        return
    allowed_prefixes = ('data:image/png;base64,', 'data:image/jpeg;base64,', 'data:image/webp;base64,')
    if not logo_ref.startswith(allowed_prefixes):
        raise HTTPException(422, 'School logo must be PNG, JPEG or WebP image data')
    try:
        encoded = logo_ref.split(',', 1)[1]
        decoded = base64.b64decode(encoded, validate=True)
    except (IndexError, ValueError, base64.binascii.Error):
        raise HTTPException(422, 'School logo data is invalid') from None
    if len(decoded) > 2 * 1024 * 1024:
        raise HTTPException(422, 'School logo must not exceed 2 MB')

def derive_school_abbreviation(school_name: str) -> str:
    words = re.findall(r'[A-Z0-9]+', school_name.upper())
    abbreviation = ''.join(word[0] for word in words) if len(words) > 1 else (words[0][:3] if words else '')
    return abbreviation[:12] or 'SCH'

def to_school_profile_payload(profile: SchoolProfile) -> dict:
    try:
        levels = json.loads(profile.school_levels_json or '[]')
    except json.JSONDecodeError:
        levels = []
    return {
        'id': profile.id, 'companyId': profile.company_id, 'schoolName': profile.school_name,
        'schoolAbbreviation': profile.school_abbreviation or derive_school_abbreviation(profile.school_name),
        'schoolType': profile.school_type, 'schoolLevels': levels if isinstance(levels, list) else [],
        'registrationNumber': profile.registration_number, 'motto': profile.motto,
        'country': profile.country, 'region': profile.region, 'district': profile.district,
        'address': profile.address, 'telephone': profile.telephone, 'email': profile.email,
        'logoRef': profile.logo_ref, 'setupStatus': profile.setup_status,
        'createdAt': profile.created_at, 'updatedAt': profile.updated_at,
    }

def school_setup_progress_payload(session: Session, company_id: int) -> list[dict]:
    rows = {row.step_key: row for row in session.scalars(select(SchoolSetupProgress).where(SchoolSetupProgress.company_id == company_id)).all()}
    return [
        {'key': key, 'label': label, 'status': rows[key].status if key in rows else 'NOT_STARTED', 'completedAt': rows[key].completed_at if key in rows else ''}
        for key, label in SCHOOL_SETUP_STEPS
    ]

@app.get('/api/school/setup')
def get_school_setup(request: Request) -> dict:
    company_id, _ = require_school_setup_access(request, 'school_setup_view')
    with Session(engine) as session:
        profile = session.scalar(select(SchoolProfile).where(SchoolProfile.company_id == company_id))
        valid_profile = False
        if profile is not None:
            try:
                levels = json.loads(profile.school_levels_json or '[]')
            except json.JSONDecodeError:
                levels = []
            valid_profile = bool(profile.school_name.strip() and profile.school_type.strip() and profile.country.strip() and profile.region.strip() and profile.address.strip() and isinstance(levels, list) and levels)
        return {'profile': None if profile is None else to_school_profile_payload(profile), 'progress': school_setup_progress_payload(session, company_id), 'canCompleteProfile': valid_profile}

@app.put('/api/school/profile')
def save_school_profile(payload: SchoolProfilePayload, request: Request) -> dict:
    company_id, branch_id = require_school_setup_access(request)
    required = {'schoolName': payload.schoolName, 'schoolType': payload.schoolType, 'country': payload.country, 'region': payload.region, 'address': payload.address}
    if any(not value.strip() for value in required.values()):
        raise HTTPException(422, 'School name, type, country, region and address are required')
    levels = [level.strip().upper() for level in payload.schoolLevels if level.strip()]
    if not levels or any(level not in SUPPORTED_SCHOOL_LEVELS for level in levels) or len(set(levels)) != len(levels):
        raise HTTPException(422, 'Select one or more valid and unique educational levels')
    if payload.schoolType.strip().upper() not in SUPPORTED_SCHOOL_TYPES:
        raise HTTPException(422, 'Select a supported school type')
    abbreviation = payload.schoolAbbreviation.strip().upper() or derive_school_abbreviation(payload.schoolName)
    if not re.fullmatch(r'[A-Z0-9]{2,12}', abbreviation):
        raise HTTPException(422, 'School abbreviation must contain 2–12 letters or numbers')
    if payload.email.strip() and not re.match(r'^[^\s@]+@[^\s@]+\.[^\s@]+$', payload.email.strip()):
        raise HTTPException(422, 'Enter a valid school email address')
    if payload.telephone.strip() and not re.match(r'^[+0-9][0-9 ()-]{7,}$', payload.telephone.strip()):
        raise HTTPException(422, 'Enter a valid school telephone number')
    validate_school_logo(payload.logoRef)
    with Session(engine) as session:
        company = session.scalar(select(Company).where(Company.id == company_id))
        if company is None:
            # Create the organization from the real school profile, not during
            # industry selection. This keeps a fresh workspace in setup state.
            company = Company(
                id=company_id, registered_name=payload.schoolName.strip(), trading_name=payload.schoolName.strip(),
                category='Education', email=payload.email.strip(), phone=payload.telephone.strip(),
                country=payload.country.strip(), address=payload.address.strip(), currency='GHS',
                timezone='Africa/Accra', brand_color='#123B70', industry_profile='SCHOOL_MANAGEMENT',
            )
            session.add(company)
            session.flush()
        if company.industry_profile != 'SCHOOL_MANAGEMENT':
            raise HTTPException(409, 'Select School Management as the company industry before configuring a school')
        profile = session.scalar(select(SchoolProfile).where(SchoolProfile.company_id == company_id))
        now = now_iso()
        if profile is None:
            profile = SchoolProfile(id=str(uuid4()), company_id=company_id, created_at=now)
            session.add(profile)
        was_completed = profile.setup_status == 'COMPLETED'
        profile.school_name = payload.schoolName.strip(); profile.school_abbreviation = abbreviation; profile.school_type = payload.schoolType.strip().upper(); profile.school_levels_json = json.dumps(levels); profile.registration_number = payload.registrationNumber.strip(); profile.motto = payload.motto.strip(); profile.country = payload.country.strip(); profile.region = payload.region.strip(); profile.district = payload.district.strip(); profile.address = payload.address.strip(); profile.telephone = payload.telephone.strip(); profile.email = payload.email.strip(); profile.logo_ref = payload.logoRef; profile.setup_status = 'COMPLETED' if was_completed else 'IN_PROGRESS'; profile.updated_at = now
        company.logo_ref = payload.logoRef
        company.registered_name = payload.schoolName.strip(); company.trading_name = payload.schoolName.strip()
        company.category = 'Education'; company.email = payload.email.strip(); company.phone = payload.telephone.strip()
        company.country = payload.country.strip(); company.address = payload.address.strip(); company.industry_profile = 'SCHOOL_MANAGEMENT'
        progress = session.scalar(select(SchoolSetupProgress).where(SchoolSetupProgress.company_id == company_id, SchoolSetupProgress.step_key == 'SCHOOL_PROFILE'))
        if progress is None:
            progress = SchoolSetupProgress(id=str(uuid4()), company_id=company_id, step_key='SCHOOL_PROFILE')
            session.add(progress)
        progress.status = 'COMPLETED'; progress.completed_at = now; progress.updated_at = now
        session.flush()
        result = to_school_profile_payload(profile)
        enqueue_outbox(session, company_id=company_id, branch_id=branch_id, entity_type='school_profile', entity_id=profile.id, operation='UPSERT', payload=result, idempotency_key=f'school-profile:{profile.id}:{profile.updated_at}')
        enqueue_outbox(session, company_id=company_id, branch_id=branch_id, entity_type='school_setup_progress', entity_id=progress.id, operation='UPSERT', payload={'companyId': company_id, 'stepKey': progress.step_key, 'status': progress.status, 'completedAt': progress.completed_at, 'updatedAt': progress.updated_at}, idempotency_key=f'school-setup-progress:{company_id}:{progress.step_key}:{progress.updated_at}')
        session.add(AuditLog(id=str(uuid4()), company_id=company_id, branch_id=branch_id, actor_user_id=request.headers.get('x-user-id', 'HQ_OWNER'), action='school_profile_saved', target_user_id=profile.id, created_at=now))
        installation_id = get_installation_id(session)
        session.commit()
        try:
            info = detect_device_information(settings.yenkasa_app_version, installation_id)
            sync_installation_to_developer_console(company, None, info)
        except Exception as error:
            print(f'[telemetry] school registration deferred: {type(error).__name__}')
        return {'profile': result, 'progress': school_setup_progress_payload(session, company_id), 'canCompleteProfile': True}

def parse_academic_date(value: str, label: str) -> date:
    try:
        return date.fromisoformat(value)
    except (TypeError, ValueError):
        raise HTTPException(422, f'{label} must be a valid calendar date') from None

def validate_academic_year_payload(payload: AcademicYearPayload, company_id: int, session: Session, year_id: str = '') -> tuple[date, date, list[tuple[AcademicTermPayload, date, date]]]:
    name = payload.name.strip()
    if not name or len(name) > 80:
        raise HTTPException(422, 'Academic year name is required and must be 80 characters or fewer')
    if payload.periodType not in {'TERMS', 'SEMESTERS'}:
        raise HTTPException(422, 'Choose Terms or Semesters as the academic period structure')
    if not payload.periods or len(payload.periods) > 12:
        raise HTTPException(422, 'Add between 1 and 12 academic periods')
    start = parse_academic_date(payload.startDate, 'Academic year start date')
    end = parse_academic_date(payload.endDate, 'Academic year end date')
    if start > end:
        raise HTTPException(422, 'Academic year start date must be on or before the end date')
    duplicate = session.scalar(select(AcademicYear).where(AcademicYear.company_id == company_id, AcademicYear.name.ilike(name), AcademicYear.id != (year_id or '__new__')))
    if duplicate is not None:
        raise HTTPException(409, 'An academic year with this name already exists')
    years = session.scalars(select(AcademicYear).where(AcademicYear.company_id == company_id, AcademicYear.id != (year_id or '__new__'))).all()
    for existing in years:
        existing_start = parse_academic_date(existing.start_date, 'Saved academic year start date')
        existing_end = parse_academic_date(existing.end_date, 'Saved academic year end date')
        if start <= existing_end and end >= existing_start:
            raise HTTPException(409, f'This date range overlaps academic year {existing.name}')
    seen_names: set[str] = set()
    normalized: list[tuple[AcademicTermPayload, date, date]] = []
    for period in payload.periods:
        period_name = period.name.strip()
        if not period_name or len(period_name) > 80 or period_name.casefold() in seen_names:
            raise HTTPException(422, 'Academic period names must be present and unique')
        seen_names.add(period_name.casefold())
        period_start = parse_academic_date(period.startDate, f'{period_name} start date')
        period_end = parse_academic_date(period.endDate, f'{period_name} end date')
        if period_start > period_end:
            raise HTTPException(422, f'{period_name} start date must be on or before its end date')
        if period_start < start or period_end > end:
            raise HTTPException(422, f'{period_name} dates must fall within the academic year')
        normalized.append((period, period_start, period_end))
    normalized.sort(key=lambda entry: entry[1])
    for previous, current in zip(normalized, normalized[1:]):
        if current[1] <= previous[2]:
            raise HTTPException(422, f'{current[0].name.strip()} overlaps {previous[0].name.strip()}')
    if payload.isActive and sum(1 for period, _, _ in normalized if period.isCurrent) != 1:
        raise HTTPException(422, 'Set exactly one academic period as current before activating this year')
    if not payload.isActive and any(period.isCurrent for period, _, _ in normalized):
        raise HTTPException(422, 'A current academic period can only belong to the active academic year')
    return start, end, normalized

def academic_term_payload(term: AcademicTerm) -> dict:
    return {'id': term.id, 'name': term.name, 'startDate': term.start_date, 'endDate': term.end_date, 'sortOrder': term.sort_order, 'active': term.active, 'isCurrent': term.is_current}

def academic_year_payload(session: Session, year: AcademicYear) -> dict:
    periods = session.scalars(select(AcademicTerm).where(AcademicTerm.company_id == year.company_id, AcademicTerm.academic_year_id == year.id).order_by(AcademicTerm.sort_order, AcademicTerm.start_date)).all()
    return {'id': year.id, 'companyId': year.company_id, 'name': year.name, 'startDate': year.start_date, 'endDate': year.end_date, 'periodType': year.period_type, 'isActive': year.active, 'periods': [academic_term_payload(period) for period in periods], 'createdAt': year.created_at, 'updatedAt': year.updated_at}

def upsert_school_progress(session: Session, company_id: int, step_key: str, now: str, branch_id: str = '') -> None:
    progress = session.scalar(select(SchoolSetupProgress).where(SchoolSetupProgress.company_id == company_id, SchoolSetupProgress.step_key == step_key))
    if progress is None:
        progress = SchoolSetupProgress(id=str(uuid4()), company_id=company_id, step_key=step_key)
        session.add(progress)
    progress.status = 'COMPLETED'; progress.completed_at = now; progress.updated_at = now
    session.flush()
    enqueue_outbox(session, company_id=company_id, branch_id=branch_id, entity_type='school_setup_progress', entity_id=progress.id, operation='UPSERT', payload={'companyId': company_id, 'stepKey': step_key, 'status': progress.status, 'completedAt': progress.completed_at, 'updatedAt': progress.updated_at}, idempotency_key=f'school-setup-progress:{company_id}:{step_key}:{now}')

def refresh_school_record_progress(session: Session, company_id: int, resource: str, now: str) -> None:
    step_key = {'classes': 'CLASSES_STREAMS', 'subjects': 'SUBJECTS', 'grading': 'GRADING_ASSESSMENTS'}.get(resource)
    if not step_key: return
    exists = session.scalar(select(SchoolRecord.id).where(SchoolRecord.company_id == company_id, SchoolRecord.resource == resource, SchoolRecord.active == True).limit(1)) is not None
    if exists:
        upsert_school_progress(session, company_id, step_key, now, '')
        return
    progress = session.scalar(select(SchoolSetupProgress).where(SchoolSetupProgress.company_id == company_id, SchoolSetupProgress.step_key == step_key))
    if progress is None: return
    progress.status = 'NOT_STARTED'; progress.completed_at = ''; progress.updated_at = now
    session.flush()
    enqueue_outbox(session, company_id=company_id, branch_id='', entity_type='school_setup_progress', entity_id=progress.id, operation='UPSERT', payload={'companyId': company_id, 'stepKey': step_key, 'status': progress.status, 'completedAt': '', 'updatedAt': now}, idempotency_key=f'school-setup-progress:{company_id}:{step_key}:{now}')

@app.get('/api/school/academic-years')
def get_academic_years(request: Request) -> dict:
    company_id, _ = require_school_setup_access(request, 'school_setup_view')
    with Session(engine) as session:
        company = session.get(Company, company_id)
        if company is None or company.industry_profile != 'SCHOOL_MANAGEMENT':
            raise HTTPException(409, 'Academic year setup is only available for School Management')
        profile = session.scalar(select(SchoolProfile).where(SchoolProfile.company_id == company_id))
        if profile is None:
            raise HTTPException(409, 'Complete School Profile before configuring academic years')
        years = session.scalars(select(AcademicYear).where(AcademicYear.company_id == company_id).order_by(AcademicYear.start_date.desc(), AcademicYear.name)).all()
        active_year = next((year for year in years if year.active), None)
        active_period = None
        if active_year is not None:
            active_period = session.scalar(select(AcademicTerm).where(AcademicTerm.company_id == company_id, AcademicTerm.academic_year_id == active_year.id, AcademicTerm.active == True, AcademicTerm.is_current == True))
        return {'academicYears': [academic_year_payload(session, year) for year in years], 'activeAcademicYearId': active_year.id if active_year else '', 'activeAcademicPeriodId': active_period.id if active_period else '', 'canComplete': active_year is not None and active_period is not None}

def save_academic_year_record(payload: AcademicYearPayload, request: Request, year_id: str = '') -> dict:
    company_id, branch_id = require_school_setup_access(request)
    with Session(engine) as session:
        company = session.get(Company, company_id)
        if company is None or company.industry_profile != 'SCHOOL_MANAGEMENT':
            raise HTTPException(409, 'Academic year setup is only available for School Management')
        if session.scalar(select(SchoolProfile).where(SchoolProfile.company_id == company_id)) is None:
            raise HTTPException(409, 'Complete School Profile before configuring academic years')
        _, _, normalized = validate_academic_year_payload(payload, company_id, session, year_id)
        now = now_iso()
        year = session.scalar(select(AcademicYear).where(AcademicYear.company_id == company_id, AcademicYear.id == year_id)) if year_id else None
        if year_id and year is None:
            raise HTTPException(404, 'Academic year not found')
        if year is None:
            year = AcademicYear(id=str(uuid4()), company_id=company_id, created_at=now)
            session.add(year)
        year.name = payload.name.strip(); year.start_date = payload.startDate; year.end_date = payload.endDate; year.period_type = payload.periodType; year.active = payload.isActive; year.updated_at = now
        if payload.isActive:
            for previous_year in session.scalars(select(AcademicYear).where(AcademicYear.company_id == company_id, AcademicYear.id != year.id)).all():
                previous_year.active = False; previous_year.updated_at = now
                for period in session.scalars(select(AcademicTerm).where(AcademicTerm.academic_year_id == previous_year.id, AcademicTerm.is_current == True)).all():
                    period.is_current = False; period.updated_at = now
        existing_periods = session.scalars(select(AcademicTerm).where(AcademicTerm.company_id == company_id, AcademicTerm.academic_year_id == year.id)).all()
        by_id = {period.id: period for period in existing_periods}
        by_name = {period.name.casefold(): period for period in existing_periods}
        retained: set[str] = set()
        for order, (period_payload, _, _) in enumerate(normalized, 1):
            period = by_id.get(period_payload.id) if period_payload.id else by_name.get(period_payload.name.strip().casefold())
            if period_payload.id and period is None:
                raise HTTPException(404, 'Academic period does not belong to this academic year')
            if period is None:
                period = AcademicTerm(id=str(uuid4()), company_id=company_id, academic_year_id=year.id, created_at=now)
                session.add(period)
            period.name = period_payload.name.strip(); period.start_date = period_payload.startDate; period.end_date = period_payload.endDate
            period.sort_order = order; period.active = True; period.is_current = bool(payload.isActive and period_payload.isCurrent); period.updated_at = now
            retained.add(period.id)
        for period in existing_periods:
            if period.id not in retained:
                period.active = False; period.is_current = False; period.updated_at = now
        session.flush()
        year_data = academic_year_payload(session, year)
        enqueue_outbox(session, company_id=company_id, branch_id=branch_id, entity_type='academic_year', entity_id=year.id, operation='UPSERT', payload=year_data, idempotency_key=f'academic-year:{year.id}:{now}')
        for period in session.scalars(select(AcademicTerm).where(AcademicTerm.company_id == company_id, AcademicTerm.academic_year_id == year.id)).all():
            period_data = {'id': period.id, 'companyId': company_id, 'academicYearId': year.id, 'name': period.name, 'startDate': period.start_date, 'endDate': period.end_date, 'sortOrder': period.sort_order, 'active': period.active, 'isCurrent': period.is_current, 'updatedAt': period.updated_at}
            enqueue_outbox(session, company_id=company_id, branch_id=branch_id, entity_type='academic_term', entity_id=period.id, operation='UPSERT', payload=period_data, idempotency_key=f'academic-term:{period.id}:{now}')
        years = session.scalars(select(AcademicYear).where(AcademicYear.company_id == company_id)).all()
        # Requeue all tenant academic records so switching the active year and period
        # synchronizes the deactivated history as well as the newly active records.
        for saved_year in years:
            saved_year_data = academic_year_payload(session, saved_year)
            enqueue_outbox(session, company_id=company_id, branch_id=branch_id, entity_type='academic_year', entity_id=saved_year.id, operation='UPSERT', payload=saved_year_data, idempotency_key=f'academic-year:{saved_year.id}:{now}')
            saved_periods = session.scalars(select(AcademicTerm).where(AcademicTerm.company_id == company_id, AcademicTerm.academic_year_id == saved_year.id)).all()
            for saved_period in saved_periods:
                period_data = {'id': saved_period.id, 'companyId': company_id, 'academicYearId': saved_year.id, 'name': saved_period.name, 'startDate': saved_period.start_date, 'endDate': saved_period.end_date, 'sortOrder': saved_period.sort_order, 'active': saved_period.active, 'isCurrent': saved_period.is_current, 'updatedAt': saved_period.updated_at}
                enqueue_outbox(session, company_id=company_id, branch_id=branch_id, entity_type='academic_term', entity_id=saved_period.id, operation='UPSERT', payload=period_data, idempotency_key=f'academic-term:{saved_period.id}:{now}')
        active_year = next((item for item in years if item.active), None)
        active_period = session.scalar(select(AcademicTerm).where(AcademicTerm.company_id == company_id, AcademicTerm.academic_year_id == active_year.id, AcademicTerm.active == True, AcademicTerm.is_current == True)) if active_year else None
        if active_year and active_period:
            upsert_school_progress(session, company_id, 'ACADEMIC_YEAR_TERMS', now, branch_id)
        session.add(AuditLog(id=str(uuid4()), company_id=company_id, branch_id=branch_id, actor_user_id=request.headers.get('x-user-id', 'HQ_OWNER'), action='academic_year_saved', target_user_id=year.id, created_at=now))
        session.commit()
        return {'academicYear': academic_year_payload(session, year), 'academicYears': [academic_year_payload(session, item) for item in session.scalars(select(AcademicYear).where(AcademicYear.company_id == company_id).order_by(AcademicYear.start_date.desc())).all()], 'activeAcademicYearId': active_year.id if active_year else '', 'activeAcademicPeriodId': active_period.id if active_period else '', 'canComplete': active_year is not None and active_period is not None, 'progress': school_setup_progress_payload(session, company_id)}

def require_academic_report_access(request: Request, academic_report: str) -> int:
    if academic_report not in {'exams', 'terminal'}:
        raise HTTPException(422, 'Choose a valid academic report')
    if request.headers.get('x-owner-session'):
        require_hq(request)
        return 1
    user = require_school_actor(request, administrators_only=True, permission='school_reports_view')
    for permission in ('examinations_view', 'attendance_view') if academic_report == 'terminal' else ('examinations_view',):
        if not school_user_has_permission(user, permission):
            raise HTTPException(403, f'Permission {permission} is not assigned to this account')
    return user.company_id


@app.get('/api/school/report-context')
def get_school_report_context(request: Request, academic_report: str = '') -> dict:
    if academic_report:
        company_id = require_academic_report_access(request, academic_report)
    elif request.headers.get('x-owner-session'):
        require_hq(request)
        company_id = 1
    else:
        company_id = require_school_actor(request, permission='school_reports_view').company_id
    with Session(engine) as session:
        company = session.get(Company, company_id)
        if company is None or company.industry_profile != 'SCHOOL_MANAGEMENT':
            raise HTTPException(409, 'School Management must be selected first')
        profile = session.scalar(select(SchoolProfile).where(SchoolProfile.company_id == company_id))
        years = session.scalars(select(AcademicYear).where(
            AcademicYear.company_id == company_id,
        ).order_by(AcademicYear.start_date.desc())).all()
        return {
            'profile': {
                'schoolName': profile.school_name,
                'logoRef': profile.logo_ref,
                'address': profile.address,
                'telephone': profile.telephone,
                'email': profile.email,
            } if profile else None,
            'academicYears': [academic_year_payload(session, year) for year in years],
        }


@app.get('/api/school/examination-options')
def get_examination_options(request: Request) -> dict:
    company_id, _ = require_school_setup_access(request, 'examinations_view')
    with Session(engine) as session:
        rows = session.scalars(select(SchoolRecord).where(
            SchoolRecord.company_id == company_id,
            SchoolRecord.resource.in_(['classes', 'subjects', 'teachers', 'examinations']),
            SchoolRecord.active == True,
        )).all()
        options = {'className': [], 'subject': [], 'invigilator': [], 'title': []}
        for row in rows:
            data = json.loads(row.data_json or '{}')
            key, field = {'classes': ('className', 'name'), 'subjects': ('subject', 'name'),
                          'teachers': ('invigilator', 'fullName'), 'examinations': ('title', 'title')}[row.resource]
            name = str(data.get(field) or row.record_key).strip()
            if name:
                options[key].append(name)
        options['title'].extend(['Class Test', 'Mid-Term Examination', 'End Of Term Exams', 'Mock Exams', 'Final Examination'])
        years = session.scalars(select(AcademicYear).where(AcademicYear.company_id == company_id)).all()
        return {'options': {key: sorted(set(values)) for key, values in options.items()},
                'academicYears': [academic_year_payload(session, year) for year in years]}


@app.post('/api/school/academic-years')
def create_academic_year(payload: AcademicYearPayload, request: Request) -> dict:
    return save_academic_year_record(payload, request)

@app.put('/api/school/academic-years/{year_id}')
def update_academic_year(year_id: str, payload: AcademicYearPayload, request: Request) -> dict:
    return save_academic_year_record(payload, request, year_id)

SCHOOL_RECORD_RESOURCES = {
    'classes', 'subjects', 'grading', 'students', 'admissions', 'teachers',
    'fees', 'attendance', 'examinations', 'exam-results', 'timetable',
    'class-book-allocations', 'prospectus', 'school-settings',
}

def validate_school_record(resource: str, data: dict) -> None:
    if not isinstance(data, dict) or len(json.dumps(data, ensure_ascii=False)) > 15_000_000:
        raise HTTPException(422, 'School record is invalid or too large')
    if resource == 'exam-results' and data.get('submissionType') == 'EXAM_RESULTS_SUBMISSION':
        if not str(data.get('examinationId', '')).strip():
            raise HTTPException(422, 'Choose an examination')
        if not isinstance(data.get('results'), list) or not data['results']:
            raise HTTPException(422, 'Add at least one student result')
        return
    required = {
        'classes': ('name', 'educationalLevel'), 'subjects': ('name', 'code'),
        'students': ('studentNumber', 'firstName', 'lastName', 'className'),
        'admissions': ('applicantName', 'level', 'guardianName'),
        'teachers': ('fullName',), 'fees': ('studentNumber', 'feeName', 'amount'),
        'attendance': ('date', 'studentNumber', 'status'),
        'examinations': ('title', 'className', 'subject', 'date'),
        'exam-results': ('examName', 'studentNumber', 'score'),
        'timetable': ('className', 'subject', 'weekday', 'startTime', 'endTime'),
        'class-book-allocations': ('className', 'subject', 'bookTitle'),
        'prospectus': ('title', 'educationalLevel', 'academicYear', 'description'),
        'school-settings': ('settingsType',),
    }
    if resource == 'grading':
        assessments = data.get('assessments')
        boundaries = data.get('gradeBoundaries')
        if not isinstance(assessments, list) or not assessments:
            raise HTTPException(422, 'Add at least one assessment type')
        weights = []
        for assessment in assessments:
            if not isinstance(assessment, dict) or not str(assessment.get('name', '')).strip():
                raise HTTPException(422, 'Every assessment needs a name')
            try: weight = float(assessment.get('weight'))
            except (TypeError, ValueError): raise HTTPException(422, 'Assessment weights must be numeric') from None
            if weight < 0 or weight > 100: raise HTTPException(422, 'Assessment weights must be between 0 and 100')
            weights.append(weight)
        if round(sum(weights), 2) != 100:
            raise HTTPException(422, 'Assessment weights must total exactly 100% before activation')
        if not isinstance(boundaries, list) or not boundaries:
            raise HTTPException(422, 'Add at least one grade boundary')
        intervals = []
        for boundary in boundaries:
            try: low, high = float(boundary.get('minimum')), float(boundary.get('maximum'))
            except (AttributeError, TypeError, ValueError): raise HTTPException(422, 'Grade boundaries must have numeric minimum and maximum scores') from None
            if low < 0 or high > 100 or low > high or not str(boundary.get('grade', '')).strip():
                raise HTTPException(422, 'Grade boundaries must be valid, named scores between 0 and 100')
            intervals.append((low, high))
        intervals.sort()
        for previous, current in zip(intervals, intervals[1:]):
            if current[0] <= previous[1]: raise HTTPException(422, 'Grade boundaries must not overlap')
        try: pass_mark = float(data.get('passMark'))
        except (TypeError, ValueError): raise HTTPException(422, 'Enter a numeric pass mark') from None
        if not 0 <= pass_mark <= 100: raise HTTPException(422, 'Pass mark must be between 0 and 100')
        return
    missing = [name for name in required.get(resource, ()) if not str(data.get(name, '')).strip()]
    if missing: raise HTTPException(422, f'Required fields missing: {", ".join(missing)}')
    if resource == 'prospectus':
        items = data.get('items', [])
        if not isinstance(items, list):
            raise HTTPException(422, 'Prospectus items must be a list')
        sort_orders = set()
        for index, item in enumerate(items):
            if not isinstance(item, dict):
                raise HTTPException(422, 'Each prospectus item must be an object')
            quantity = item.get('quantity', 1)
            sort_order = item.get('sortOrder', index)
            if isinstance(quantity, bool) or not isinstance(quantity, int) or quantity < 1:
                raise HTTPException(422, 'Prospectus item quantity must be a positive whole number')
            if isinstance(sort_order, bool) or not isinstance(sort_order, int) or sort_order < 0:
                raise HTTPException(422, 'Prospectus item sort order must be a non-negative whole number')
            if sort_order in sort_orders:
                raise HTTPException(422, 'Prospectus item sort orders must be unique')
            sort_orders.add(sort_order)
            if not isinstance(item.get('label', ''), str) or not isinstance(
                item.get('description', item.get('details', '')), str
            ):
                raise HTTPException(422, 'Prospectus item names and descriptions must be text')
    if resource == 'classes':
        if data.get('educationalLevel') not in SUPPORTED_SCHOOL_LEVELS: raise HTTPException(422, 'Choose a valid educational level')
        try: capacity = int(data.get('capacity', 0))
        except (TypeError, ValueError): raise HTTPException(422, 'Class capacity must be a whole number') from None
        if capacity < 1 or capacity > 5000: raise HTTPException(422, 'Class capacity must be between 1 and 5000')
    elif resource == 'class-book-allocations':
        try: copies = int(data.get('copies', 1))
        except (TypeError, ValueError): raise HTTPException(422, 'Book quantity must be a whole number') from None
        if copies < 1 or copies > 100000: raise HTTPException(422, 'Book quantity must be between 1 and 100000')
        price = data.get('unitPricePesewas', 0)
        if type(price) is not int or price < 0 or price > 100000000:
            raise HTTPException(422, 'Book unit price must be a valid amount in pesewas')
        if data.get('allocationType') == 'CONFIGURATION' and not all(
            str(data.get(key) or '').strip() for key in ('academicYearId', 'termId')
        ):
            raise HTTPException(422, 'Choose an academic year and term for the book list')
    elif resource == 'prospectus':
        if data.get('educationalLevel') not in SUPPORTED_SCHOOL_LEVELS:
            raise HTTPException(422, 'Choose a valid educational level')
    elif resource == 'school-settings':
        if data.get('settingsType') == 'FEE_STRUCTURE':
            if not all(isinstance(data.get(k), str) and data[k].strip() for k in ('academicYearId', 'termId', 'className')):
                raise HTTPException(422, 'Choose academic year, term and class')
            stream = data.get('stream', '')
            if not isinstance(stream, str) or len(stream) > 120:
                raise HTTPException(422, 'Invalid fee template stream')
            student_ids = data.get('studentIds', [])
            if (not isinstance(student_ids, list) or len(student_ids) > 1000
                    or any(not isinstance(value, str) or not 1 <= len(value) <= 36 for value in student_ids)
                    or len(set(student_ids)) != len(student_ids)):
                raise HTTPException(422, 'Choose valid students for the fee template')
            items = data.get('items')
            if not isinstance(items, list) or not 1 <= len(items) <= 50:
                raise HTTPException(422, 'Configure between 1 and 50 payment types')
            names = set()
            for item in items:
                if not isinstance(item, dict):
                    raise HTTPException(422, 'Invalid fee structure item')
                name = item.get('description')
                amount = item.get('amountPesewas')
                if not isinstance(name, str) or not name.strip() or len(name.strip()) > 120 or name.strip().casefold() in names:
                    raise HTTPException(422, 'Fee descriptions must be unique and nonempty')
                names.add(name.strip().casefold())
                if type(amount) is not int or not 0 < amount <= 100000000:
                    raise HTTPException(422, 'Enter a valid positive fee amount in pesewas')
                if item.get('frequency') not in {'TERM', 'ADMISSION_ONCE', 'MANUAL'}:
                    raise HTTPException(422, 'Choose a valid billing frequency')
            return
        if data.get('settingsType') != 'RECEIPT_TEMPLATE':
            raise HTTPException(422, 'Unsupported school settings type')
        template = data.get('receiptTemplate')
        if not isinstance(template, dict):
            raise HTTPException(422, 'Receipt template settings are required')
        color = str(template.get('accentColor', ''))
        if not re.fullmatch(r'#[0-9a-fA-F]{6}', color):
            raise HTTPException(422, 'Receipt accent colour must be a six-digit hex value')
        if len(str(template.get('footerMessage', ''))) > 300:
            raise HTTPException(422, 'Receipt footer message must be 300 characters or fewer')
        if template.get('paperSize', 'A5') not in {'A4', 'A5', '80 mm', '58 mm'}:
            raise HTTPException(422, 'Choose a supported receipt paper size')
        if template.get('headerAlignment', 'center') not in {'left', 'center'}:
            raise HTTPException(422, 'Choose a supported receipt header alignment')
        for key, low, high in (('logoSize', 32, 120), ('fontSize', 9, 16), ('marginMm', 2, 20), ('spacingMm', 1, 12)):
            value = template.get(key)
            if value is not None and (type(value) is not int or value < low or value > high):
                raise HTTPException(422, f'Receipt {key} is out of range')
        if len(str(template.get('title', ''))) > 80:
            raise HTTPException(422, 'Receipt title must be 80 characters or fewer')
    elif resource == 'subjects':
        levels = data.get('educationalLevels', [])
        if not isinstance(levels, list) or not levels or any(level not in SUPPORTED_SCHOOL_LEVELS for level in levels):
            raise HTTPException(422, 'Assign the subject to one or more valid educational levels')
    elif resource == 'fees':
        try: amount = float(data['amount'])
        except (TypeError, ValueError): raise HTTPException(422, 'Fee amount must be numeric') from None
        if amount < 0: raise HTTPException(422, 'Fee amount cannot be negative')
    elif resource == 'attendance' and data.get('status') not in {'PRESENT', 'ABSENT', 'LATE', 'EXCUSED'}:
        raise HTTPException(422, 'Choose Present, Absent, Late or Excused')
    elif resource == 'exam-results':
        try: score = float(data['score'])
        except (TypeError, ValueError): raise HTTPException(422, 'Result score must be numeric') from None
        if not 0 <= score <= 100: raise HTTPException(422, 'Result score must be between 0 and 100')

STAFF_ID_RANGE_SIZE = 100

def _staff_number_from_value(value: str, year: int) -> int | None:
    parts = value.strip().upper().split('-')
    if len(parts) < 4 or parts[-3] != 'STF' or parts[-2] != str(year) or not parts[-1].isdigit():
        return None
    return int(parts[-1])

def reserve_cloud_staff_id_range(cloud_url: str, company_id: int, year: int) -> tuple[int, int]:
    import psycopg

    company_key = str(company_id)
    with psycopg.connect(secure_cloud_postgres_url(cloud_url), connect_timeout=10) as connection:
        with connection.cursor() as cursor:
            cursor.execute(
                """
                INSERT INTO staff_id_sequences (company_id, registration_year, next_number)
                VALUES (%s, %s, 1)
                ON CONFLICT (company_id, registration_year) DO NOTHING
                """,
                (company_key, year),
            )
            cursor.execute(
                """
                SELECT next_number FROM staff_id_sequences
                WHERE company_id = %s AND registration_year = %s
                FOR UPDATE
                """,
                (company_key, year),
            )
            start_number = int(cursor.fetchone()[0])
            cursor.execute(
                """
                SELECT record_key, data_json FROM school_records
                WHERE company_id = %s AND resource = 'teachers'
                """,
                (company_key,),
            )
            used_numbers: set[int] = set()
            for record_key, data_json in cursor.fetchall():
                used = _staff_number_from_value(str(record_key or ''), year)
                if used is not None:
                    used_numbers.add(used)
                try:
                    data = json.loads(data_json or '{}')
                except (TypeError, json.JSONDecodeError):
                    data = {}
                if isinstance(data, dict):
                    used = _staff_number_from_value(str(data.get('staffNumber', '')), year)
                    if used is not None:
                        used_numbers.add(used)
            while any(
                number in used_numbers
                for number in range(start_number, start_number + STAFF_ID_RANGE_SIZE)
            ):
                start_number += 1
            end_number = start_number + STAFF_ID_RANGE_SIZE - 1
            cursor.execute(
                """
                UPDATE staff_id_sequences SET next_number = %s
                WHERE company_id = %s AND registration_year = %s
                """,
                (end_number + 1, company_key, year),
            )
            return start_number, end_number

def _local_staff_id_in_use(session: Session, company_id: int, staff_id: str) -> bool:
    records = session.scalars(select(SchoolRecord).where(
        SchoolRecord.company_id == company_id,
        SchoolRecord.resource == 'teachers',
    )).all()
    normalized_id = staff_id.upper()
    for record in records:
        if record.record_key.upper() == normalized_id:
            return True
        try:
            data = json.loads(record.data_json or '{}')
        except json.JSONDecodeError:
            continue
        if isinstance(data, dict) and str(data.get('staffNumber', '')).upper() == normalized_id:
            return True
    return False

def _take_reserved_staff_id(
    session: Session,
    company_id: int,
    year: int,
    abbreviation: str,
) -> str:
    while True:
        allocation = session.execute(text(
            """
            UPDATE staff_id_reservations
               SET next_number = next_number + 1
             WHERE id = (
                 SELECT id FROM staff_id_reservations
                  WHERE company_id = :company_id
                    AND registration_year = :registration_year
                    AND next_number <= end_number
                  ORDER BY start_number
                  LIMIT 1
             )
            RETURNING registration_year, next_number - 1
            """
        ), {'company_id': company_id, 'registration_year': year}).first()
        if allocation is None:
            return ''
        number = int(allocation[1])
        staff_id = f'{abbreviation}-STF-{year}-{number:04d}'
        if not _local_staff_id_in_use(session, company_id, staff_id):
            return staff_id

def allocate_school_staff_id(
    session: Session,
    company_id: int,
    abbreviation: str,
    year: int,
) -> tuple[str, str]:
    staff_id = _take_reserved_staff_id(session, company_id, year, abbreviation)
    if staff_id:
        return staff_id, 'FINAL'

    cloud_url = (
        os.getenv('SYNC_BACKEND_URL', '').strip()
        or os.getenv('DATABASE_URL', '').strip()
        or os.getenv('CLOUD_DATABASE_URL', '').strip()
    )
    if cloud_url:
        import psycopg

        try:
            start_number, end_number = reserve_cloud_staff_id_range(cloud_url, company_id, year)
            session.add(StaffIdReservation(
                id=str(uuid4()),
                company_id=company_id,
                registration_year=year,
                start_number=start_number,
                next_number=start_number,
                end_number=end_number,
            ))
            session.flush()
            staff_id = _take_reserved_staff_id(session, company_id, year, abbreviation)
            if staff_id:
                return staff_id, 'FINAL'
        except (RuntimeError, psycopg.Error) as error:
            print(f'[staff-id] cloud range reservation unavailable: {type(error).__name__}')

    provisional_id = f'PROV-STF-{uuid4().hex.upper()}'
    while _local_staff_id_in_use(session, company_id, provisional_id):
        provisional_id = f'PROV-STF-{uuid4().hex.upper()}'
    return provisional_id, 'PROVISIONAL'

def finalize_provisional_staff_ids(session: Session, company_id: int) -> int:
    profile = session.scalar(select(SchoolProfile).where(SchoolProfile.company_id == company_id))
    abbreviation = (
        profile.school_abbreviation
        if profile and profile.school_abbreviation
        else derive_school_abbreviation(profile.school_name if profile else '')
    )
    records = session.scalars(select(SchoolRecord).where(
        SchoolRecord.company_id == company_id,
        SchoolRecord.resource == 'teachers',
    )).all()
    finalized = 0
    for record in records:
        try:
            data = json.loads(record.data_json or '{}')
        except json.JSONDecodeError:
            continue
        if not isinstance(data, dict) or data.get('staffIdStatus') != 'PROVISIONAL':
            continue
        pending = session.scalars(select(SyncOutboxModel).where(
            SyncOutboxModel.company_id == company_id,
            SyncOutboxModel.entity_id == record.id,
            SyncOutboxModel.status == 'PENDING',
        )).all()
        if any(entry.conflict_status != 'NONE' for entry in pending):
            continue
        try:
            year = int(data.get('staffIdYear'))
        except (TypeError, ValueError):
            year = datetime.fromisoformat(record.created_at.replace('Z', '+00:00')).year if record.created_at else datetime.now(timezone.utc).year
        staff_abbreviation = str(data.get('staffIdAbbreviation') or abbreviation).upper()
        staff_id, status = allocate_school_staff_id(
            session, company_id, staff_abbreviation, year,
        )
        if status != 'FINAL':
            continue
        data['staffNumber'] = staff_id
        data['staffIdStatus'] = 'FINAL'
        data['staffIdYear'] = year
        data['staffIdAbbreviation'] = staff_abbreviation
        record.record_key = staff_id
        record.data_json = json.dumps(data, ensure_ascii=False)
        record.updated_at = now_iso()
        linked_users = session.scalars(select(UserAccount).where(
            UserAccount.company_id == company_id,
            UserAccount.branch_id == '',
            UserAccount.staff_record_id == record.id,
        )).all()
        for user in linked_users:
            user.staff_id = staff_id
            enqueue_school_user_account(session, user)
        result = school_record_payload(record)
        if pending:
            for entry in pending:
                entry.payload_json = json.dumps(result, ensure_ascii=False)
        else:
            enqueue_outbox(
                session,
                company_id=company_id,
                branch_id='',
                entity_type='school_teachers',
                entity_id=record.id,
                operation='UPSERT',
                payload=result,
                idempotency_key=f'school-record:{record.id}:{record.updated_at}',
            )
        finalized += 1
    return finalized

def school_record_payload(record: SchoolRecord) -> dict:
    try: data = json.loads(record.data_json)
    except json.JSONDecodeError: data = {}
    return {'id': record.id, 'resource': record.resource, 'recordKey': record.record_key, 'data': data, 'active': record.active, 'createdAt': record.created_at, 'updatedAt': record.updated_at}

def school_record_key(resource: str, data: dict, supplied: str = '') -> str:
    if supplied.strip(): return supplied.strip()[:160]
    key_field = {'students': 'studentNumber', 'subjects': 'code', 'teachers': 'staffNumber', 'classes': 'name', 'examinations': 'title'}.get(resource)
    if key_field and data.get(key_field): return str(data[key_field]).strip()[:160]
    return str(uuid4())

def validate_school_record_links(session: Session, company_id: int, resource: str, data: dict) -> None:
    def exists(kind: str, predicate) -> bool:
        return session.scalar(select(SchoolRecord.id).where(SchoolRecord.company_id == company_id, SchoolRecord.resource == kind, SchoolRecord.active == True, predicate).limit(1)) is not None
    if resource == 'students' and not exists('classes', SchoolRecord.record_key.ilike(str(data.get('className', '')).strip())):
        raise HTTPException(422, 'Choose an active class configured in School Setup')
    if (
        resource in {'fees', 'attendance'}
        or (
            resource == 'exam-results'
            and data.get('submissionType') != 'EXAM_RESULTS_SUBMISSION'
        )
    ) and not exists('students', SchoolRecord.record_key.ilike(str(data.get('studentNumber', '')).strip())):
        raise HTTPException(422, 'Student number does not match an active student record')
    if resource in {'examinations', 'exam-results'}:
        if resource == 'examinations' and not exists('classes', SchoolRecord.record_key.ilike(str(data.get('className', '')).strip())):
            raise HTTPException(422, 'Choose an active class configured in School Setup')
        if resource == 'examinations' and not exists('subjects', SchoolRecord.record_key.ilike(str(data.get('subject', '')).strip())):
            # A subject code is the stable key; permit the displayed subject name as well.
            if not exists('subjects', SchoolRecord.data_json.ilike(f'%"name": "{str(data.get("subject", "")).replace("%", "")}"%')):
                raise HTTPException(422, 'Choose a subject configured in School Setup')
        if resource == 'exam-results' and data.get('submissionType') != 'EXAM_RESULTS_SUBMISSION' and not exists('examinations', SchoolRecord.record_key.ilike(str(data.get('examName', '')).strip())):
            raise HTTPException(422, 'Choose an examination configured for this school')

def school_exam_actor(request: Request, permission: str) -> dict:
    if request.headers.get('x-school-user-session'):
        user = require_school_actor(request, permission=permission)
        if user.role != 'HEADMASTER' and permission in {'examinations_review', 'examinations_approve', 'examinations_publish'}:
            raise HTTPException(403, 'Only the Headmaster can review, approve or publish examination submissions')
        return {
            'id': user.id,
            'name': user.full_name,
            'staffId': user.staff_id or '',
            'role': user.role,
        }
    if request.headers.get('x-user-id'):
        raise HTTPException(403, 'Use an authenticated school staff session for examination submissions')
    require_hq(request)
    if permission in {'examinations_review', 'examinations_approve', 'examinations_publish'}:
        raise HTTPException(403, 'Only the Headmaster can review, approve or publish examination submissions')
    return {
        'id': 'HQ_OWNER',
        'name': 'School Administrator',
        'role': 'SCHOOL_OWNER',
    }

def validate_school_exam_submission(
    session: Session,
    company_id: int,
    data: dict,
    require_complete: bool,
) -> dict:
    result = dict(data)
    examination = session.scalar(select(SchoolRecord).where(
        SchoolRecord.id == str(result.get('examinationId', '')),
        SchoolRecord.company_id == company_id,
        SchoolRecord.resource == 'examinations',
        SchoolRecord.active == True,
    ))
    if examination is None:
        raise HTTPException(422, 'Choose an active examination')
    exam_data = json.loads(examination.data_json or '{}')
    result['examName'] = str(exam_data.get('title', ''))
    result['className'] = str(exam_data.get('className', ''))
    result['subject'] = str(exam_data.get('subject', ''))
    result['academicYear'] = str(exam_data.get('academicYear', ''))
    result['period'] = str(exam_data.get('period', ''))
    result['date'] = str(exam_data.get('date', ''))
    result['examType'] = str(exam_data.get('examType') or exam_data.get('type') or '')
    result['invigilator'] = str(exam_data.get('invigilator') or '')
    if result.get('assessmentMode') == 'ACADEMIC_REPORTS_V1':
        from .school_assessment_routes import calculate_final_submission
        return calculate_final_submission(session, company_id, result, examination, require_complete)

    configurations = session.scalars(select(SchoolRecord).where(
        SchoolRecord.company_id == company_id,
        SchoolRecord.resource == 'grading',
        SchoolRecord.active == True,
    ).order_by(SchoolRecord.created_at.desc())).all()
    if not configurations:
        raise HTTPException(409, 'Configure grading and assessment weights before entering results')
    grading = json.loads(configurations[0].data_json or '{}')
    assessments = grading.get('assessments')
    if not isinstance(assessments, list) or not assessments:
        raise HTTPException(409, 'Configure assessment types before entering results')
    assessment_names = [str(item.get('name', '')).strip() for item in assessments]
    weights = {}
    for assessment in assessments:
        name = str(assessment.get('name', '')).strip()
        try:
            weights[name] = float(assessment.get('weight'))
        except (AttributeError, TypeError, ValueError):
            raise HTTPException(409, 'Configured assessment weights are invalid') from None
    if len(weights) != len(assessment_names) or any(not name or not 0 < weight <= 100 for name, weight in weights.items()) or abs(sum(weights.values()) - 100) > 0.000001:
        raise HTTPException(409, 'Assessment allocations must be unique, positive and total 100')
    result['scoreCalculation'] = 'ALLOCATED_MARKS_SUM_V1'
    result['assessmentSnapshot'] = [{'name': name, 'weight': weights[name]} for name in assessment_names]
    result['passMarkSnapshot'] = grading.get('passMark')
    result['gradeBoundariesSnapshot'] = grading.get('gradeBoundaries', [])
    students = {}
    for student in session.scalars(select(SchoolRecord).where(
        SchoolRecord.company_id == company_id,
        SchoolRecord.resource == 'students',
        SchoolRecord.active == True,
    )):
        students[student.record_key.casefold()] = json.loads(student.data_json or '{}')

    rows = result.get('results')
    if not isinstance(rows, list) or not rows or len(rows) > 5000:
        raise HTTPException(422, 'Add between 1 and 5000 student results')
    normalized_rows = []
    seen = set()
    for row in rows:
        if not isinstance(row, dict):
            raise HTTPException(422, 'Student results are invalid')
        student_number = str(row.get('studentNumber', '')).strip()
        student = students.get(student_number.casefold())
        if not student or str(student.get('className', '')).casefold() != result['className'].casefold():
            raise HTTPException(422, f'Student {student_number or "(unknown)"} is not active in this examination class')
        if student_number.casefold() in seen:
            raise HTTPException(422, f'Student {student_number} appears more than once')
        seen.add(student_number.casefold())
        absent = bool(row.get('absent', False))
        scores = row.get('scores')
        if not isinstance(scores, dict):
            scores = {}
        normalized_scores = {}
        complete = True
        weighted_score = 0.0
        for name in assessment_names:
            value = scores.get(name)
            if value is None or value == '':
                if not absent:
                    complete = False
                normalized_scores[name] = None
                continue
            try:
                score = float(value)
            except (TypeError, ValueError):
                raise HTTPException(422, f'{name} score for {student_number} must be numeric') from None
            if not 0 <= score <= weights[name]:
                raise HTTPException(422, f'{name} score for {student_number} must be between 0 and {weights[name]:g}')
            normalized_scores[name] = score
            weighted_score += score
        if require_complete and not complete:
            raise HTTPException(422, f'Complete every assessment score or mark {student_number} absent before submission')
        student_name = ' '.join(filter(None, [
            str(student.get('firstName', '')).strip(),
            str(student.get('lastName', '')).strip(),
        ]))
        normalized = {
            'studentNumber': student_number,
            'studentName': student_name,
            'scores': normalized_scores,
            'absent': absent,
        }
        if complete:
            grade = apply_school_grade(session, company_id, {'score': 0 if absent else round(weighted_score, 2)}, grading=grading)
            normalized.update(grade)
            if absent:
                normalized['remark'] = 'Absent'
                normalized['passed'] = False
        else:
            normalized.update({'score': None, 'grade': '', 'remark': '', 'passed': False})
        normalized_rows.append(normalized)
    if require_complete:
        expected_students = {
            student_number
            for student_number, student in students.items()
            if str(student.get('className', '')).casefold() == result['className'].casefold()
        }
        missing_students = expected_students - seen
        if missing_students:
            raise HTTPException(
                422,
                f'Add a result or mark absent for every student in the examination class; missing {len(missing_students)} student(s)',
            )
    result['results'] = normalized_rows
    return result

def apply_school_grade(session: Session, company_id: int, data: dict, grading: Optional[dict] = None) -> dict:
    result = dict(data)
    score = float(result['score'])
    configurations = session.scalars(select(SchoolRecord).where(SchoolRecord.company_id == company_id, SchoolRecord.resource == 'grading', SchoolRecord.active == True)).all()
    grading = grading if grading is not None else (json.loads(configurations[0].data_json) if configurations else {})
    boundary = next((item for item in grading.get('gradeBoundaries', []) if float(item.get('minimum', -1)) <= score <= float(item.get('maximum', -1))), None)
    if boundary is None: raise HTTPException(422, 'The score does not fall within a configured grade boundary')
    result['grade'] = str(boundary.get('grade', ''))
    result['remark'] = str(boundary.get('description') or ('Pass' if score >= float(grading.get('passMark', 0)) else 'Fail'))
    result['passed'] = score >= float(grading.get('passMark', 0))
    return result

def require_completed_school_setup(session: Session, company_id: int, resource: str) -> None:
    if resource in {'classes', 'subjects', 'grading'}: return
    profile = session.scalar(select(SchoolProfile).where(SchoolProfile.company_id == company_id))
    if profile is None or profile.setup_status != 'COMPLETED':
        raise HTTPException(409, 'Complete School Setup before using this operational module')

@app.get('/api/school/admissions/next-student-number')
def next_school_student_number(request: Request) -> dict:
    company_id, _ = require_school_setup_access(request, 'admissions_view')
    with Session(engine) as session:
        require_completed_school_setup(session, company_id, 'admissions')
        year = datetime.now(timezone.utc).year
        prefix = f'STU-{year}-'
        keys = session.scalars(select(SchoolRecord.record_key).where(
            SchoolRecord.company_id == company_id,
            SchoolRecord.resource == 'students',
            SchoolRecord.record_key.like(f'{prefix}%'),
        )).all()
        used = {int(key[len(prefix):]) for key in keys if key[len(prefix):].isdigit()}
        sequence = 1
        while sequence in used: sequence += 1
        return {'studentNumber': f'{prefix}{sequence:04d}'}

def fee_template_matches_student(config: dict, student_id: str, data: dict) -> bool:
    stream = str(config.get('stream') or '').strip().casefold()
    student_ids = config.get('studentIds') or []
    return (
        str(config.get('className') or '').strip().casefold() == str(data.get('className') or '').strip().casefold()
        and (not stream or stream == str(data.get('stream') or '').strip().casefold())
        and (not student_ids or student_id in student_ids)
    )


def assign_admission_template_fees(session: Session, company_id: int, student: SchoolRecord, data: dict, now: str) -> int:
    year = session.scalar(select(AcademicYear).where(AcademicYear.company_id == company_id, AcademicYear.active.is_(True)))
    if year is None:
        return 0
    term = session.scalar(select(AcademicTerm).where(AcademicTerm.company_id == company_id, AcademicTerm.academic_year_id == year.id, AcademicTerm.active.is_(True), AcademicTerm.is_current.is_(True)))
    if term is None:
        return 0
    class_name = str(data.get('className', '')).strip()
    templates = session.scalars(select(SchoolRecord).where(SchoolRecord.company_id == company_id, SchoolRecord.resource == 'school-settings', SchoolRecord.active.is_(True))).all()
    matches = []
    for template in templates:
        config = json.loads(template.data_json or '{}')
        if (config.get('settingsType') == 'FEE_STRUCTURE' and config.get('academicYearId') == year.id
                and config.get('termId') == term.id and fee_template_matches_student(config, student.id, data)):
            matches.append((template, config))
    count = 0
    # Apply targeted categories first when templates overlap. Existing obligations stay fixed.
    matches.sort(key=lambda match: (bool(match[1].get('studentIds')), bool(match[1].get('stream'))), reverse=True)
    for template, config in matches:
        validate_school_record('school-settings', config)
        for item in config['items']:
            if item['frequency'] not in {'TERM', 'ADMISSION_ONCE'}:
                continue
            description = item['description'].strip()
            key = '|'.join((year.id, term.id, student.id, description.casefold()))
            if session.scalar(select(SchoolFeeAssignmentKey.id).where(SchoolFeeAssignmentKey.company_id == company_id, SchoolFeeAssignmentKey.assignment_key == key)):
                continue
            record_id = str(uuid4())
            amount = item['amountPesewas']
            fee_data = {'studentNumber': student.record_key, 'studentRecordId': student.id, 'className': class_name, 'feeName': description, 'amount': amount / 100, 'amountPesewas': amount, 'paidAmount': 0, 'dueDate': '', 'academicYearId': year.id, 'academicYear': year.name, 'termId': term.id, 'term': term.name, 'feeTemplateId': template.id, 'billingFrequency': item['frequency']}
            record = SchoolRecord(id=record_id, company_id=company_id, resource='fees', record_key=f'FEE-{record_id}', data_json=json.dumps(fee_data, ensure_ascii=False), active=True, created_at=now, updated_at=now)
            assignment = SchoolFeeAssignmentKey(id=str(uuid4()), company_id=company_id, fee_record_id=record_id, assignment_key=key)
            session.add(record)
            session.add(assignment)
            session.flush()
            enqueue_outbox(session, company_id=company_id, branch_id='', entity_type='school_fees', entity_id=record_id, operation='UPSERT', payload=school_record_payload(record), idempotency_key=f'school-fee-assignment:{record_id}')
            enqueue_outbox(session, company_id=company_id, branch_id='', entity_type='school_fee_assignment_key', entity_id=assignment.id, operation='UPSERT', payload={'id': assignment.id, 'feeRecordId': record_id, 'assignmentKey': key}, idempotency_key=f'school-fee-assignment-key:{assignment.id}')
            count += 1
    return count

@app.post('/api/school/admissions/complete')
def complete_school_admission(payload: AdmissionCompletePayload, request: Request) -> dict:
    company_id, branch_id = require_school_setup_access(request, 'admissions_create')
    require_school_setup_access(request, 'students_create')
    data = dict(payload.data)
    validate_school_record('students', data)
    student_number = str(data.get('studentNumber', '')).strip().upper()
    full_name = ' '.join(str(data.get('fullName', '')).split())
    date_of_birth = str(data.get('dateOfBirth', '')).strip()
    contacts = data.get('contacts') or []
    if not full_name or not date_of_birth: raise HTTPException(422, 'Student full name and date of birth are required')
    if not isinstance(contacts, list) or not any(str(item.get('fullName', '')).strip() and str(item.get('phone', '')).strip() for item in contacts if isinstance(item, dict)):
        raise HTTPException(422, 'Add at least one parent or guardian with a phone number')
    now = now_iso()
    with Session(engine) as session:
        require_completed_school_setup(session, company_id, 'admissions')
        validate_school_record_links(session, company_id, 'students', data)
        duplicate_number = session.scalar(select(SchoolRecord.id).where(SchoolRecord.company_id == company_id, SchoolRecord.resource == 'students', SchoolRecord.record_key.ilike(student_number)))
        if duplicate_number: raise HTTPException(409, 'This student ID already exists')
        students = session.scalars(select(SchoolRecord).where(SchoolRecord.company_id == company_id, SchoolRecord.resource == 'students', SchoolRecord.active == True)).all()
        for existing in students:
            try: existing_data = json.loads(existing.data_json)
            except json.JSONDecodeError: continue
            if ' '.join(str(existing_data.get('fullName', '')).lower().split()) == full_name.lower() and str(existing_data.get('dateOfBirth', '')) == date_of_birth:
                raise HTTPException(409, 'A student with the same name and date of birth already exists')
        data.update({'status': 'ACTIVE', 'fullName': full_name, 'studentNumber': student_number})
        student = SchoolRecord(id=str(uuid4()), company_id=company_id, resource='students', record_key=student_number, data_json=json.dumps(data, ensure_ascii=False), active=True, created_at=now, updated_at=now)
        session.add(student); session.flush()
        fee_count = assign_admission_template_fees(session, company_id, student, data, now)
        admission_data = dict(data); admission_data.update({'status': 'COMPLETED', 'completedAt': now, 'studentRecordId': student.id, 'applicantName': full_name, 'level': 'ADMITTED', 'guardianName': str(contacts[0].get('fullName', ''))})
        admission = session.scalar(select(SchoolRecord).where(SchoolRecord.id == payload.draftId, SchoolRecord.company_id == company_id, SchoolRecord.resource == 'admissions')) if payload.draftId else None
        if admission is None:
            admission = SchoolRecord(id=str(uuid4()), company_id=company_id, resource='admissions', record_key=f'ADM-{student_number}', created_at=now)
            session.add(admission)
        admission.data_json = json.dumps(admission_data, ensure_ascii=False); admission.active = True; admission.updated_at = now
        session.flush(); student_result = school_record_payload(student); admission_result = school_record_payload(admission)
        enqueue_outbox(session, company_id=company_id, branch_id=branch_id or '', entity_type='school_students', entity_id=student.id, operation='UPSERT', payload=student_result, idempotency_key=f'school-admission-student:{student.id}:{now}')
        enqueue_outbox(session, company_id=company_id, branch_id=branch_id or '', entity_type='school_admissions', entity_id=admission.id, operation='UPSERT', payload=admission_result, idempotency_key=f'school-admission:{admission.id}:{now}')
        session.add(AuditLog(id=str(uuid4()), company_id=company_id, branch_id=branch_id or '', actor_user_id=request.headers.get('x-user-id', 'HQ_OWNER'), action='school_admission_completed', target_user_id=student.id, created_at=now))
        session.commit()
        return {'student': student_result, 'admission': admission_result, 'feeAssignmentsCreated': fee_count}
@app.get('/api/school/attendance-roster')
def get_attendance_roster(request: Request) -> dict:
    company_id, _ = require_school_setup_access(request, 'attendance_view')
    with Session(engine) as session:
        require_completed_school_setup(session, company_id, 'attendance')
        rows = session.scalars(select(SchoolRecord).where(SchoolRecord.company_id == company_id, SchoolRecord.resource.in_(['classes', 'students']), SchoolRecord.active == True)).all()
        return {'classes': [school_record_payload(row) for row in rows if row.resource == 'classes'],
                'students': [{**school_record_payload(row), 'data': {key: json.loads(row.data_json or '{}').get(key, '') for key in ('firstName', 'lastName', 'className', 'stream', 'studentNumber')}} for row in rows if row.resource == 'students']}

@app.get('/api/school/records/{resource}')
def list_school_records(resource: str, request: Request, include_inactive: bool = False, academic_report: str = '') -> dict:
    if resource not in SCHOOL_RECORD_RESOURCES: raise HTTPException(404, 'School record type not found')
    if academic_report:
        require_academic_report_access(request, academic_report)
    company_id, _ = require_school_setup_access(request, SCHOOL_RESOURCE_PERMISSIONS[resource][0])
    with Session(engine) as session:
        company = session.get(Company, company_id)
        if company is None or company.industry_profile != 'SCHOOL_MANAGEMENT': raise HTTPException(409, 'School Management must be selected first')
        require_completed_school_setup(session, company_id, resource)
        query = select(SchoolRecord).where(SchoolRecord.company_id == company_id, SchoolRecord.resource == resource)
        if not include_inactive: query = query.where(SchoolRecord.active == True)
        rows = session.scalars(query.order_by(SchoolRecord.created_at.desc())).all()
        if resource == 'exam-results':
            actor = school_exam_actor(request, 'examinations_view')
            user = require_school_actor(request) if request.headers.get('x-school-user-session') else None
            reviewer = user is None or user.role in {'HEADMASTER', 'SCHOOL_ADMINISTRATOR'}
            if not reviewer:
                # Score entry needs only the actor's own submission, not every
                # published report from other teachers or classes.
                rows = [row for row in rows if (lambda data: data.get('submissionType') != 'EXAM_RESULTS_SUBMISSION' or data.get('createdByUserId') == actor['id'])(json.loads(row.data_json or '{}'))]
        return {'records': [school_record_payload(row) for row in rows]}

@app.post('/api/school/records/{resource}')
def create_school_record(resource: str, payload: SchoolRecordPayload, request: Request) -> dict:
    if resource not in SCHOOL_RECORD_RESOURCES: raise HTTPException(404, 'School record type not found')
    company_id, branch_id = require_school_setup_access(request, SCHOOL_RESOURCE_PERMISSIONS[resource][1])
    if resource == 'fees':
        raise HTTPException(405, 'Use the dedicated school fee assignment endpoint to manage fee records')
    if resource == 'class-book-allocations' and payload.data.get('allocationType') == 'STUDENT_ASSIGNMENT':
        raise HTTPException(405, 'Apply books through the class allocation action')
    validate_school_record(resource, payload.data)
    now = now_iso()
    with Session(engine) as session:
        if resource == 'teachers' and session.get_bind().dialect.name == 'sqlite':
            session.connection().exec_driver_sql('BEGIN IMMEDIATE')
        company = session.get(Company, company_id)
        if company is None or company.industry_profile != 'SCHOOL_MANAGEMENT': raise HTTPException(409, 'School Management must be selected first')
        require_completed_school_setup(session, company_id, resource)
        data = dict(payload.data)
        if resource == 'teachers':
            profile = session.scalar(select(SchoolProfile).where(SchoolProfile.company_id == company_id))
            abbreviation = (
                profile.school_abbreviation
                if profile and profile.school_abbreviation
                else derive_school_abbreviation(profile.school_name if profile else company.trading_name)
            )
            registration_year = datetime.now(timezone.utc).year
            staff_id, staff_id_status = allocate_school_staff_id(
                session, company_id, abbreviation, registration_year,
            )
            data['staffNumber'] = staff_id
            data['staffIdStatus'] = staff_id_status
            data['staffIdYear'] = registration_year
            data['staffIdAbbreviation'] = abbreviation
            key = staff_id
        else:
            key = school_record_key(resource, data, payload.recordKey)
        exam_submission = resource == 'exam-results' and data.get('submissionType') == 'EXAM_RESULTS_SUBMISSION'
        actor = school_exam_actor(request, 'examinations_create') if exam_submission else None
        if exam_submission:
            if actor['role'] == 'TEACHER':
                data['assessmentMode'] = 'ACADEMIC_REPORTS_V1'
            data['createdByUserId'] = actor['id']
            if data.get('status', 'DRAFT') != 'DRAFT':
                raise HTTPException(422, 'New examination submissions must begin as drafts')
            data = validate_school_exam_submission(session, company_id, data, False)
            data.update({
                'status': 'DRAFT',
                'createdByUserId': actor['id'],
                'createdByName': actor['name'],
                'teacherStaffId': actor.get('staffId', ''),
                'createdAt': now,
                'reviewHistory': [{
                    'status': 'DRAFT',
                    'actorUserId': actor['id'],
                    'actorName': actor['name'],
                    'actorRole': actor['role'],
                    'comment': '',
                    'createdAt': now,
                }],
            })
        else:
            data = apply_school_grade(session, company_id, data) if resource == 'exam-results' else data
        validate_school_record(resource, data)
        if resource == 'classes':
            profile = session.scalar(select(SchoolProfile).where(SchoolProfile.company_id == company_id))
            allowed_levels = json.loads(profile.school_levels_json or '[]') if profile else []
            if payload.data.get('educationalLevel') not in allowed_levels: raise HTTPException(422, 'Choose an educational level selected in School Profile')
        validate_school_record_links(session, company_id, resource, data)
        record = session.scalar(select(SchoolRecord).where(SchoolRecord.company_id == company_id, SchoolRecord.resource == resource, SchoolRecord.record_key.ilike(key)))
        if record is not None: raise HTTPException(409, 'A school record with this identifier already exists')
        record = SchoolRecord(id=str(uuid4()), company_id=company_id, resource=resource, record_key=key, data_json=json.dumps(data, ensure_ascii=False), active=payload.active, created_at=now, updated_at=now)
        session.add(record); session.flush()
        result = school_record_payload(record)
        enqueue_outbox(session, company_id=company_id, branch_id='', entity_type=f'school_{resource.replace("-", "_")}', entity_id=record.id, operation='UPSERT', payload=result, idempotency_key=f'school-record:{record.id}:{now}')
        if record.active: refresh_school_record_progress(session, company_id, resource, now)
        session.add(AuditLog(id=str(uuid4()), company_id=company_id, branch_id='', actor_user_id=actor['id'] if actor else request.headers.get('x-user-id', 'HQ_OWNER'), action=f'school_{resource.replace("-", "_")}_created', target_user_id=record.id, created_at=now))
        session.commit()
        return {'record': result}

@app.put('/api/school/records/{resource}/{record_id}')
def update_school_record(resource: str, record_id: str, payload: SchoolRecordPayload, request: Request) -> dict:
    if resource not in SCHOOL_RECORD_RESOURCES: raise HTTPException(404, 'School record type not found')
    company_id, _ = require_school_setup_access(
        request,
        'examinations_view' if resource == 'exam-results' else SCHOOL_RESOURCE_PERMISSIONS[resource][2],
    )
    if resource == 'fees':
        raise HTTPException(405, 'Use the dedicated school fee assignment endpoint to manage fee records')
    validate_school_record(resource, payload.data); now = now_iso()
    with Session(engine) as session:
        require_completed_school_setup(session, company_id, resource)
        record = session.scalar(select(SchoolRecord).where(SchoolRecord.id == record_id, SchoolRecord.company_id == company_id, SchoolRecord.resource == resource))
        if record is None: raise HTTPException(404, 'School record not found')
        try:
            existing_data = json.loads(record.data_json or '{}')
        except json.JSONDecodeError:
            existing_data = {}
        existing_data = existing_data if isinstance(existing_data, dict) else {}
        if resource == 'class-book-allocations' and existing_data.get('allocationType') == 'STUDENT_ASSIGNMENT':
            raise HTTPException(405, 'Historical student book allocations cannot be edited')
        data = dict(payload.data)
        actor = None
        if resource == 'exam-results' and existing_data.get('submissionType') != 'EXAM_RESULTS_SUBMISSION' and data.get('submissionType') == 'EXAM_RESULTS_SUBMISSION':
            raise HTTPException(409, 'Create examination submissions through the draft workflow')
        if resource == 'exam-results' and existing_data.get('submissionType') == 'EXAM_RESULTS_SUBMISSION':
            if existing_data.get('assessmentMode') == 'ACADEMIC_REPORTS_V1':
                data['assessmentMode'] = 'ACADEMIC_REPORTS_V1'
                data['createdByUserId'] = existing_data.get('createdByUserId')
            if data.get('submissionType') != 'EXAM_RESULTS_SUBMISSION':
                raise HTTPException(422, 'Examination submission type cannot be changed')
            if str(data.get('examinationId', '')) != str(existing_data.get('examinationId', '')):
                raise HTTPException(422, 'Examination submission cannot be reassigned')
            old_status = str(existing_data.get('status', 'DRAFT'))
            new_status = str(data.get('status', old_status))
            if old_status == 'PUBLISHED':
                raise HTTPException(409, 'Published examination results are immutable')
            if new_status == old_status:
                actor = school_exam_actor(request, 'examinations_edit')
                if old_status not in {'DRAFT', 'RETURNED'}:
                    raise HTTPException(409, 'Only draft or returned submissions can be edited')
                if actor['role'] == 'TEACHER' and existing_data.get('createdByUserId') != actor['id']:
                    raise HTTPException(403, 'Teachers can edit only their own examination submissions')
                data = validate_school_exam_submission(session, company_id, data, False)
                for field in ('createdByUserId', 'createdByName', 'teacherStaffId', 'createdAt', 'reviewHistory'):
                    data[field] = existing_data.get(field)
                data['status'] = old_status
            else:
                transitions = {
                    ('DRAFT', 'SUBMITTED'): 'examinations_create',
                    ('RETURNED', 'SUBMITTED'): 'examinations_create',
                    ('RETURNED', 'DRAFT'): 'examinations_edit',
                    ('SUBMITTED', 'RETURNED'): 'examinations_review',
                    ('SUBMITTED', 'APPROVED'): 'examinations_approve',
                    ('APPROVED', 'PUBLISHED'): 'examinations_publish',
                }
                permission = transitions.get((old_status, new_status))
                if not permission:
                    raise HTTPException(409, f'Invalid examination result transition: {old_status} to {new_status}')
                actor = school_exam_actor(request, permission)
                if old_status in {'DRAFT', 'RETURNED'} or new_status == 'SUBMITTED':
                    if actor['role'] == 'TEACHER' and existing_data.get('createdByUserId') != actor['id']:
                        raise HTTPException(403, 'Teachers can submit only their own examination results')
                    data = validate_school_exam_submission(
                        session,
                        company_id,
                        data,
                        new_status == 'SUBMITTED',
                    )
                    for field in ('createdByUserId', 'createdByName', 'teacherStaffId', 'createdAt', 'reviewHistory'):
                        data[field] = existing_data.get(field)
                else:
                    data = dict(existing_data)
                    data['reviewerComment'] = str(payload.data.get('reviewerComment', '')).strip()
                    if new_status == 'RETURNED' and not data['reviewerComment']:
                        raise HTTPException(422, 'Add a reviewer comment before returning results')
                data['status'] = new_status
                history = list(existing_data.get('reviewHistory', []))
                history.append({
                    'status': new_status,
                    'actorUserId': actor['id'],
                    'actorName': actor['name'],
                    'actorRole': actor['role'],
                    'comment': str(payload.data.get('reviewerComment', '')).strip(),
                    'createdAt': now,
                })
                data['reviewHistory'] = history
                if new_status == 'SUBMITTED':
                    data['submittedAt'] = now
                    data['submittedByUserId'] = actor['id']
                    data['submittedByName'] = actor['name']
                    data['submittedByStaffId'] = actor.get('staffId', '')
                    if actor['id'] == data.get('createdByUserId'):
                        data['teacherStaffId'] = actor.get('staffId', '')
                elif new_status == 'RETURNED':
                    data['returnedAt'] = now
                    data['returnedByName'] = actor['name']
                elif new_status == 'APPROVED':
                    data['approvedAt'] = now
                    data['approvedByName'] = actor['name']
                elif new_status == 'PUBLISHED':
                    data['publishedAt'] = now
                    data['publishedByName'] = actor['name']
            validate_school_record(resource, data)
        else:
            require_school_setup_access(request, SCHOOL_RESOURCE_PERMISSIONS[resource][2])
            data = apply_school_grade(session, company_id, data) if resource == 'exam-results' else data
            validate_school_record(resource, data)
        if resource == 'teachers':
            data = dict(data)
            data['staffNumber'] = str(existing_data.get('staffNumber') or record.record_key)
            data['staffIdStatus'] = str(existing_data.get('staffIdStatus') or 'FINAL')
            data['staffIdYear'] = existing_data.get('staffIdYear', '')
            data['staffIdAbbreviation'] = existing_data.get('staffIdAbbreviation', '')
            key = record.record_key
        else:
            key = school_record_key(resource, data, payload.recordKey or record.record_key)
        duplicate = session.scalar(select(SchoolRecord).where(SchoolRecord.company_id == company_id, SchoolRecord.resource == resource, SchoolRecord.record_key.ilike(key), SchoolRecord.id != record.id))
        if duplicate is not None: raise HTTPException(409, 'Another record already uses this identifier')
        if resource == 'classes':
            profile = session.scalar(select(SchoolProfile).where(SchoolProfile.company_id == company_id))
            allowed_levels = json.loads(profile.school_levels_json or '[]') if profile else []
            if payload.data.get('educationalLevel') not in allowed_levels: raise HTTPException(422, 'Choose an educational level selected in School Profile')
        validate_school_record_links(session, company_id, resource, data)
        record.record_key = key; record.data_json = json.dumps(data, ensure_ascii=False); record.active = True if actor else payload.active; record.updated_at = now
        session.flush(); result = school_record_payload(record)
        refresh_school_record_progress(session, company_id, resource, now)
        enqueue_outbox(session, company_id=company_id, branch_id='', entity_type=f'school_{resource.replace("-", "_")}', entity_id=record.id, operation='UPSERT', payload=result, idempotency_key=f'school-record:{record.id}:{now}')
        session.add(AuditLog(id=str(uuid4()), company_id=company_id, branch_id='', actor_user_id=actor['id'] if actor else request.headers.get('x-user-id', 'HQ_OWNER'), action=f'school_{resource.replace("-", "_")}_updated', target_user_id=record.id, created_at=now))
        session.commit(); return {'record': result}

@app.delete('/api/school/records/{resource}/{record_id}')
def deactivate_school_record(resource: str, record_id: str, request: Request) -> dict:
    if resource not in SCHOOL_RECORD_RESOURCES: raise HTTPException(404, 'School record type not found')
    company_id, _ = require_school_setup_access(request, SCHOOL_RESOURCE_PERMISSIONS[resource][3])
    if resource == 'fees':
        raise HTTPException(405, 'Fee assignments cannot be deleted; use the authorized financial correction workflow')
    with Session(engine) as session:
        require_completed_school_setup(session, company_id, resource)
        record = session.scalar(select(SchoolRecord).where(SchoolRecord.id == record_id, SchoolRecord.company_id == company_id, SchoolRecord.resource == resource))
        if record is None: raise HTTPException(404, 'School record not found')
        if resource == 'class-book-allocations' and json.loads(record.data_json or '{}').get('allocationType') == 'STUDENT_ASSIGNMENT':
            raise HTTPException(405, 'Historical student book allocations cannot be archived')
        if resource == 'exam-results':
            try:
                data = json.loads(record.data_json or '{}')
            except json.JSONDecodeError:
                data = {}
            if isinstance(data, dict) and data.get('submissionType') == 'EXAM_RESULTS_SUBMISSION':
                actor = school_exam_actor(request, 'examinations_delete')
                if actor['role'] == 'TEACHER' and data.get('createdByUserId') != actor['id']:
                    raise HTTPException(403, 'Teachers can archive only their own examination submissions')
                if data.get('status') not in {'DRAFT', 'RETURNED'}:
                    raise HTTPException(409, 'Submitted examination results cannot be archived')
        if resource == 'classes' and session.scalar(select(SchoolRecord.id).where(SchoolRecord.company_id == company_id, SchoolRecord.resource == 'students', SchoolRecord.active == True, SchoolRecord.data_json.ilike(f'%"className": "{record.record_key}"%')).limit(1)):
            raise HTTPException(409, 'This class has student records and cannot be deactivated')
        record.active = False; record.updated_at = now_iso(); session.flush(); result = school_record_payload(record)
        refresh_school_record_progress(session, company_id, resource, record.updated_at)
        enqueue_outbox(session, company_id=company_id, branch_id='', entity_type=f'school_{resource.replace("-", "_")}', entity_id=record.id, operation='UPSERT', payload=result, idempotency_key=f'school-record:{record.id}:{record.updated_at}')
        session.commit(); return {'record': result}

@app.post('/api/school/books/apply')
def apply_school_books(request: Request, academicYearId: str, termId: str, className: str, stream: str = '') -> dict:
    company_id, _ = require_school_setup_access(request, 'owner_settings')
    if not academicYearId or not termId or not className.strip():
        raise HTTPException(422, 'Choose an academic year, term and class')
    with Session(engine) as session:
        if session.get_bind().dialect.name == 'sqlite':
            session.connection().exec_driver_sql('BEGIN IMMEDIATE')
        year = session.scalar(select(AcademicYear).where(AcademicYear.id == academicYearId, AcademicYear.company_id == company_id))
        term = session.scalar(select(AcademicTerm).where(AcademicTerm.id == termId, AcademicTerm.company_id == company_id, AcademicTerm.academic_year_id == academicYearId))
        if year is None or term is None:
            raise HTTPException(422, 'Choose a valid academic year and term')
        rows = session.scalars(select(SchoolRecord).where(
            SchoolRecord.company_id == company_id,
            SchoolRecord.resource == 'class-book-allocations',
            SchoolRecord.active.is_(True),
        )).all()
        books = []
        for row in rows:
            data = json.loads(row.data_json or '{}')
            if (data.get('allocationType') != 'STUDENT_ASSIGNMENT'
                    and data.get('academicYearId') == academicYearId and data.get('termId') == termId
                    and str(data.get('className', '')).casefold() == className.strip().casefold()
                    and str(data.get('stream') or '').casefold() == stream.strip().casefold()):
                books.append((row, data))
        if not books:
            raise HTTPException(422, 'Configure at least one book for this class and period first')
        students = []
        for row in session.scalars(select(SchoolRecord).where(
            SchoolRecord.company_id == company_id, SchoolRecord.resource == 'students', SchoolRecord.active.is_(True),
        )):
            data = json.loads(row.data_json or '{}')
            if (str(data.get('className') or '').casefold() == className.strip().casefold()
                    and (not stream or str(data.get('stream') or '').casefold() == stream.strip().casefold())
                    and str(data.get('status', 'ACTIVE')).upper() not in {'INACTIVE', 'WITHDRAWN', 'ARCHIVED'}):
                students.append(row)
        created = skipped = 0
        now = now_iso()
        for book, book_data in books:
            for student in students:
                key = f'BOOK:{book.id}:{student.id}'
                if session.scalar(select(SchoolRecord.id).where(
                    SchoolRecord.company_id == company_id,
                    SchoolRecord.resource == 'class-book-allocations',
                    SchoolRecord.record_key == key,
                )):
                    skipped += 1
                    continue
                data = {**book_data, 'allocationType': 'STUDENT_ASSIGNMENT',
                        'bookConfigurationId': book.id, 'studentRecordId': student.id,
                        'studentNumber': student.record_key, 'allocatedAt': now}
                record = SchoolRecord(id=str(uuid4()), company_id=company_id,
                    resource='class-book-allocations', record_key=key,
                    data_json=json.dumps(data, ensure_ascii=False), active=True,
                    created_at=now, updated_at=now)
                session.add(record)
                session.flush()
                enqueue_outbox(session, company_id=company_id, branch_id='',
                    entity_type='school_class_book_allocations', entity_id=record.id,
                    operation='UPSERT', payload=school_record_payload(record),
                    idempotency_key=f'school-book-allocation:{key}')
                created += 1
        session.commit()
        return {'affectedStudents': len(students), 'created': created, 'skipped': skipped}

@app.post('/api/school/setup/complete')
def complete_school_setup(request: Request) -> dict:
    company_id, _ = require_school_setup_access(request)
    with Session(engine) as session:
        company = session.get(Company, company_id)
        if company is None or company.industry_profile != 'SCHOOL_MANAGEMENT': raise HTTPException(409, 'School Management must be selected first')
        profile = session.scalar(select(SchoolProfile).where(SchoolProfile.company_id == company_id))
        if profile is None: raise HTTPException(409, 'Save the school profile before completing setup')
        years = session.scalars(select(AcademicYear).where(AcademicYear.company_id == company_id, AcademicYear.active == True)).all()
        if not years or not any(session.scalar(select(AcademicTerm.id).where(AcademicTerm.academic_year_id == year.id, AcademicTerm.active == True, AcademicTerm.is_current == True)) for year in years):
            raise HTTPException(409, 'Save an active academic year and current period before completing setup')
        for step, resource in [('CLASSES_STREAMS', 'classes'), ('SUBJECTS', 'subjects'), ('GRADING_ASSESSMENTS', 'grading')]:
            if session.scalar(select(SchoolRecord.id).where(SchoolRecord.company_id == company_id, SchoolRecord.resource == resource, SchoolRecord.active == True)) is None:
                raise HTTPException(409, f'Configure {step.replace("_", " ").title()} before completing setup')
        now = now_iso(); profile.setup_status = 'COMPLETED'; profile.updated_at = now
        upsert_school_progress(session, company_id, 'FINISH', now, '')
        profile_payload = to_school_profile_payload(profile)
        enqueue_outbox(session, company_id=company_id, branch_id='', entity_type='school_profile', entity_id=profile.id, operation='UPSERT', payload=profile_payload, idempotency_key=f'school-profile:{profile.id}:{profile.updated_at}')
        session.commit()
        return {'completed': True, 'profile': to_school_profile_payload(profile), 'progress': school_setup_progress_payload(session, company_id)}

@app.get('/api/school/setup/status')
def school_setup_status() -> dict:
    with Session(engine) as session:
        company = session.get(Company, 1)
        profile = session.scalar(select(SchoolProfile).where(SchoolProfile.company_id == 1))
        owner = session.scalar(select(Owner).order_by(Owner.id))
        return {
            'schoolConfigured': bool(company and company.industry_profile == 'SCHOOL_MANAGEMENT'),
            'setupComplete': bool(profile and profile.setup_status == 'COMPLETED'),
            'ownerRequired': bool(owner and owner.password_hash),
        }

def school_sync_record_details(session: Session, company_id: int) -> list[dict]:
    entries = session.scalars(select(SyncOutboxModel).where(
        SyncOutboxModel.company_id == company_id,
        SyncOutboxModel.branch_id == '',
        or_(SyncOutboxModel.status == 'PENDING', SyncOutboxModel.conflict_status != 'NONE'),
    ).order_by(SyncOutboxModel.created_at).limit(100)).all()
    reasons = {
        'REMOTE_NEWER': 'The cloud record changed after this local edit. Review both versions before choosing how to resolve it.',
        'DUPLICATE_FEE_ASSIGNMENT': 'The same fee assignment already exists in the cloud.',
        'PAYMENT_IDENTITY_CONFLICT': 'A cloud payment with this identity has different financial values.',
        'PAYMENT_ALLOCATION_CONFLICT': 'The cloud payment allocation differs from the local allocation.',
        'PAYMENT_REVERSAL_CONFLICT': 'The cloud payment reversal differs from the local reversal.',
        'REMOTE_PAYMENT_ID_COLLISION': 'The same payment identifier refers to different cloud data.',
        'REMOTE_PAYMENT_CONFLICT': 'A cloud payment differs from the local payment.',
        'REMOTE_PAYMENT_REVERSAL': 'The cloud records this payment as reversed.',
        'DUPLICATE_STAFF_ID': 'This Staff ID is already used in the cloud.',
        'ACCOUNT_CREDENTIAL_MISSING': 'The account credential has not committed to cloud.',
        'DUPLICATE_ACCOUNT': 'A different cloud account already uses this username.',
    }
    details = []
    for entry in entries:
        record = session.scalar(select(SchoolRecord).where(
            SchoolRecord.company_id == company_id, SchoolRecord.id == entry.entity_id,
        ))
        details.append({
            'id': entry.id, 'entityType': entry.entity_type,
            'recordKey': record.record_key if record else entry.entity_id,
            'operation': entry.operation, 'status': entry.status,
            'conflictStatus': entry.conflict_status,
            'reason': reasons.get(entry.conflict_status, 'Awaiting cloud upload' if entry.status == 'PENDING' else ''),
            'createdAt': entry.created_at,
        })
    return details

@app.get('/api/school/sync/status')
def school_sync_status(request: Request) -> dict:
    company_id = require_school_sync_access(request)
    with Session(engine) as session:
        pending = session.scalar(select(func.count(SyncOutboxModel.id)).where(SyncOutboxModel.company_id == company_id, SyncOutboxModel.branch_id == '', SyncOutboxModel.status == 'PENDING')) or 0
        synced = session.scalar(select(func.count(SyncOutboxModel.id)).where(SyncOutboxModel.company_id == company_id, SyncOutboxModel.branch_id == '', SyncOutboxModel.status == 'SYNCED')) or 0
        conflicts = session.scalar(select(func.count(SyncOutboxModel.id)).where(SyncOutboxModel.company_id == company_id, SyncOutboxModel.branch_id == '', SyncOutboxModel.conflict_status != 'NONE')) or 0
        sync_record = session.scalar(select(SyncStatusModel).where(
            SyncStatusModel.company_id == company_id, SyncStatusModel.branch_id == '',
        ))
        last_synced = sync_record.last_sync_at if sync_record else ''
        configured = bool((os.getenv('SYNC_BACKEND_URL', '').strip() or os.getenv('DATABASE_URL', '').strip() or os.getenv('CLOUD_DATABASE_URL', '').strip()))
        progress = school_sync_progress if school_sync_lock.locked() and school_sync_progress.get('companyId') == company_id else {}
        failed = bool(sync_record and sync_record.sync_state == 'SYNC_ERROR')
        state = 'SYNCING' if progress else ('SYNC_ERROR' if failed else ('CONFLICT' if conflicts else ('PENDING' if pending else ('READY' if configured else 'CLOUD_NOT_CONFIGURED'))))
        return {'totalCount': int(pending + synced), 'pendingCount': int(pending), 'syncedCount': int(synced), 'committedCount': int(synced), 'failedCount': int(failed), 'conflictCount': int(conflicts), 'lastSyncedAt': last_synced, 'cloudConfigured': configured, 'syncState': state, 'stage': progress.get('stage', 'FAILED' if failed else 'IDLE'), 'uploadTotal': progress.get('uploadTotal', 0), 'uploadCommitted': progress.get('uploadCommitted', 0),
                'uploadProcessed': progress.get('uploadProcessed', 0),
                'currentBatch': progress.get('currentBatch', 0),
                'totalBatches': progress.get('totalBatches', 0),
                'currentEntityType': progress.get('currentEntityType', ''), 'downloadCount': progress.get('downloadCount', 0), 'failureReason': sync_record.last_error if failed else '', 'pendingRecords': school_sync_record_details(session, company_id)}

from threading import Lock

school_sync_lock = Lock()
school_sync_progress: dict[str, object] = {}
school_schema_verified: set[str] = set()


def ensure_school_schema_for_sync(cloud_url: str) -> None:
    """Run migrations once per backend process and configured database."""
    fingerprint = hashlib.sha256(cloud_url.encode('utf-8')).hexdigest()
    if os.getenv('APP_ENV') == 'testing' or fingerprint not in school_schema_verified:
        ensure_school_cloud_schema(cloud_url)
        if os.getenv('APP_ENV') != 'testing':
            school_schema_verified.add(fingerprint)

SCHOOL_SYNC_PRIORITY = {
    'school_account_credentials': 0, 'school_user_account': 1,
    'password_recovery_request': 1,
    'account_recovery_code': 1, 'account_security_event': 1,
    'school_profile': 2, 'academic_year': 3, 'academic_term': 4,
    'school_setup_progress': 5, 'school_students': 6, 'school_fees': 7,
    'school_fee_assignment_key': 8, 'school_fee_payment': 9,
    'school_fee_payment_reversal': 10,
}


def school_sync_batches(entries: list[SyncOutboxModel], size: int) -> list[list[SyncOutboxModel]]:
    """Keep entity revisions and related financial records in one transaction."""
    groups: dict[tuple[int, str, str, str], list[SyncOutboxModel]] = {}
    for entry in sorted(entries, key=lambda item: (
        SCHOOL_SYNC_PRIORITY.get(item.entity_type, 9), item.created_at, item.id,
    )):
        group_type = entry.entity_type
        group_id = entry.entity_id
        if entry.entity_type == 'school_fees':
            group_type = 'fee_assignment'
        elif entry.entity_type == 'school_fee_assignment_key':
            group_type = 'fee_assignment'
            group_id = json.loads(entry.payload_json or '{}').get('feeRecordId', entry.entity_id)
        elif entry.entity_type == 'school_fee_payment_reversal':
            group_type = 'school_fee_payment'
            group_id = json.loads(entry.payload_json or '{}').get('paymentId', entry.entity_id)
        key = (entry.company_id, entry.branch_id, group_type, group_id)
        groups.setdefault(key, []).append(entry)
    batches: list[list[SyncOutboxModel]] = []
    batch: list[SyncOutboxModel] = []
    for group in groups.values():
        if batch and len(batch) + len(group) > size:
            batches.append(batch)
            batch = []
        batch.extend(group)
    if batch:
        batches.append(batch)
    return batches

@app.post('/api/school/sync/run')
def run_school_sync(
    request: Request,
    recover_unqueued: bool = False,
) -> dict:

    require_school_sync_access(request)

    if recover_unqueued:
        require_hq(request)

    if not school_sync_lock.acquire(blocking=False):
        result = school_sync_status(request)
        result.update({
            'syncState': 'SYNCING',
            'message': 'Synchronization already running.',
            'recoveredCount': 0,
        })
        return result

    try:
        school_sync_progress.clear()
        school_sync_progress.update({'companyId': require_school_sync_access(request), 'stage': 'CONNECTING', 'uploadTotal': 0, 'uploadCommitted': 0,
            'uploadProcessed': 0, 'currentBatch': 0,
            'totalBatches': 0, 'currentEntityType': '',
            'downloadCount': 0})
        print('[school-sync] Synchronization started', flush=True)
        return execute_school_sync(request, recover_unqueued)
    finally:
        school_sync_progress.clear()
        school_sync_lock.release()
        print('[school-sync] Synchronization finished', flush=True)


def execute_school_sync(
    request: Request,
    recover_unqueued: bool = False,
) -> dict:
    company_id = require_school_sync_access(request)

    if recover_unqueued:
        if not request.headers.get('x-owner-session'):
            raise HTTPException(403, 'School owner authorization required')
        require_hq(request)
    cloud_url = os.getenv('SYNC_BACKEND_URL', '').strip() or os.getenv('DATABASE_URL', '').strip() or os.getenv('CLOUD_DATABASE_URL', '').strip()
    with Session(engine) as session:
        if not cloud_url:
            pending = session.scalars(select(SyncOutboxModel).where(SyncOutboxModel.company_id == company_id, SyncOutboxModel.branch_id == '', SyncOutboxModel.status == 'PENDING')).all()
            return {'syncedCount': 0, 'pendingCount': len(pending), 'syncState': 'CLOUD_NOT_CONFIGURED', 'message': 'No central PostgreSQL sync endpoint is configured; local data remains saved.'}
        school_types = {
            'school_profile', 'academic_year', 'academic_term', 'school_setup_progress',
            'school_classes', 'school_subjects', 'school_grading', 'school_students',
            'school_admissions', 'school_teachers', 'school_fees', 'school_attendance',
            'school_examinations', 'school_exam_results', 'school_timetable',
            'school_assessment_structures', 'school_assessment_scores',
            'school_assessment_submissions', 'school_assessment_assignments',
            'school_class_book_allocations', 'school_prospectus', 'school_school_settings',
            'school_account_credentials', 'password_recovery_request',
            'school_user_account',
            'account_recovery_code', 'account_security_event',
            'school_fee_assignment_key', 'school_fee_payment',
            'school_fee_payment_reversal',
        }
        synced = 0
        pulled = 0
        try:
            sync_record = ensure_sync_status(session, company_id, '')
            sync_record.last_attempt_at = now_iso()
            sync_record.sync_state = 'SYNCING'
            sync_record.last_error = ''
            session.commit()
            school_sync_progress['stage'] = 'SCHEMA'
            ensure_school_schema_for_sync(cloud_url)

            recovered = (
                queue_untracked_school_people(session, company_id)
                + queue_untracked_school_accounts(session, company_id)
                if recover_unqueued else 0
            )

            school_sync_progress['stage'] = 'DOWNLOADING'
            pulled, conflicts = pull_school_cloud_changes(session, company_id, cloud_url)
            school_sync_progress['downloadCount'] = pulled
            finalized_staff_ids = finalize_provisional_staff_ids(session, company_id)
            # Persist downloaded records before any cloud upload. An upload error
            # cannot roll back changes that were already read and validated.
            session.commit()
            pending = session.scalars(select(SyncOutboxModel).where(
                SyncOutboxModel.company_id == company_id,
                SyncOutboxModel.branch_id == '',
                SyncOutboxModel.status == 'PENDING',
            )).all()
            school_entries = [
                entry for entry in pending
                if entry.entity_type in school_types
                and (
                    entry.conflict_status != 'REMOTE_NEWER'
                    or entry.entity_type == 'school_school_settings'
                    or entry.operation == 'RECOVER_MISSING'
                )
            ]
            batch_size = max(25, min(250, int(os.getenv('SCHOOL_SYNC_BATCH_SIZE', '150'))))
            batches = school_sync_batches(school_entries, batch_size)
            school_sync_progress.update({
                'stage': 'UPLOADING',
                'uploadTotal': len(school_entries),
                'uploadProcessed': 0,
                'totalBatches': len(batches),
            })
            processed_before_batch = 0
            for batch_number, batch in enumerate(batches, 1):
                school_sync_progress.update({
                    'currentBatch': batch_number,
                    'batchOffset': processed_before_batch,
                })
                # The cloud transaction commits inside the delivery function.
                # Only then may the SQLite outbox acknowledge the batch.
                delivered = sync_school_outbox_entries(session, batch, cloud_url)
                session.commit()
                synced += delivered
                processed_before_batch += len(batch)
                school_sync_progress.update({
                    'uploadCommitted': synced,
                    'uploadProcessed': processed_before_batch,
                })
                print(f'[school-sync] Committed batch {batch_number}/{len(batches)}: {delivered} operations', flush=True)
            school_sync_progress['stage'] = 'VERIFYING'
            remaining = session.scalar(select(func.count(SyncOutboxModel.id)).where(SyncOutboxModel.company_id == company_id, SyncOutboxModel.branch_id == '', SyncOutboxModel.status == 'PENDING')) or 0
            persisted_conflicts = session.scalar(
                select(func.count(SyncOutboxModel.id)).where(
                    SyncOutboxModel.company_id == company_id,
                    SyncOutboxModel.branch_id == '',
                    SyncOutboxModel.conflict_status != 'NONE',
                )
            ) or 0
            conflicts = max(conflicts, persisted_conflicts)
            state = 'CONFLICT' if conflicts else ('SYNCED' if remaining == 0 else ('PARTIAL' if synced or pulled else 'PENDING'))
            sync_record = ensure_sync_status(session, company_id, '')
            sync_record.sync_state = state
            if state == 'SYNCED':
                sync_record.last_sync_at = now_iso()
            sync_record.last_error = ''
            sync_record.updated_at = now_iso()
            session.commit()
            return {'syncedCount': synced, 'committedCount': synced, 'pulledCount': pulled, 'conflictCount': conflicts, 'finalizedStaffIds': finalized_staff_ids, 'recoveredCount': recovered, 'pendingCount': int(remaining), 'syncState': state, 'stage': 'COMPLETE', 'uploadTotal': len(school_entries), 'uploadCommitted': synced, 'message': f'{synced} operation(s) committed to cloud, {pulled} cloud change(s) downloaded and {finalized_staff_ids} provisional Staff ID(s) finalized.', 'pendingRecords': school_sync_record_details(session, company_id)}
        except Exception as exc:
            import traceback

            print(
                f'[school-sync] delivery failed: '
                f'{type(exc).__name__}',
                flush=True
            )

            cause = getattr(exc, 'orig', exc)

            if isinstance(cause, KeyError):
                print(
                    '[school-sync] Missing field:',
                    cause.args[0],
                    flush=True
                )

            print(
                '[school-sync] SQLSTATE:',
                getattr(cause, 'sqlstate', None),
                flush=True
            )

            diag = getattr(cause, 'diag', None)

            if diag:
                for field in (
                    'table_name',
                    'column_name',
                    'constraint_name'
                ):
                    print(
                        '[school-sync]',
                        field,
                        getattr(diag, field, None),
                        flush=True
                    )

            for frame in traceback.extract_tb(exc.__traceback__):
                print(
                    '[school-sync] Location:',
                    frame.filename,
                    frame.lineno,
                    frame.name,
                    flush=True
                )
            session.rollback()
            remaining = session.scalar(select(func.count(SyncOutboxModel.id)).where(SyncOutboxModel.company_id == company_id, SyncOutboxModel.branch_id == '', SyncOutboxModel.status == 'PENDING')) or 0
            sqlstate = str(getattr(cause, 'sqlstate', '') or '')
            if sqlstate.startswith('08') or isinstance(cause, (ConnectionError, OSError)):
                failure_reason = 'Cloud connection unavailable; synchronization will retry when connectivity returns.'
            elif sqlstate in {'55P03', '57014'}:
                failure_reason = 'Cloud database was busy or timed out; the remaining queue is safe to retry.'
            elif sqlstate.startswith('23'):
                failure_reason = 'A cloud relationship or unique key rejected this batch; review the queued records.'
            else:
                failure_reason = f'Cloud transaction failed ({type(exc).__name__}); the remaining queue is safe to retry.'
            sync_record = ensure_sync_status(session, company_id, '')
            sync_record.sync_state = 'SYNC_ERROR'
            sync_record.last_error = failure_reason
            sync_record.updated_at = now_iso()
            session.commit()
            return {'syncedCount': synced, 'committedCount': synced, 'pulledCount': pulled, 'pendingCount': int(remaining), 'syncState': 'SYNC_ERROR', 'stage': 'FAILED', 'message': f'Synchronization stopped after {synced} committed operation(s). Remaining local changes are queued for retry.', 'failureReason': failure_reason, 'failedCount': 1, 'pendingRecords': school_sync_record_details(session, company_id)}

@app.get('/api/owner')
def get_owner(request: Request) -> Optional[dict]:
    require_hq(request, allow_initial_setup=True)
    with Session(engine) as session:
        owner = session.scalar(select(Owner).order_by(Owner.id))
        return None if owner is None else to_owner_payload(owner)

@app.put('/api/owner')
def save_owner(payload: OwnerPayload, request: Request) -> dict:
    require_hq(request, allow_initial_setup=True)
    required_fields = {'fullName': payload.fullName, 'role': payload.role, 'phone': payload.phone}
    if any(not value.strip() for value in required_fields.values()): raise HTTPException(422, 'Full name, role and phone are required')
    if payload.photoRef:
        if len(payload.photoRef) > 3_000_000: raise HTTPException(422, 'Profile photo is too large')
        if not payload.photoRef.startswith(('data:image/png;base64,', 'data:image/jpeg;base64,', 'data:image/webp;base64,')): raise HTTPException(422, 'Profile photo must be PNG, JPG or WebP image data')
    with Session(engine) as session:
        owner = session.scalar(select(Owner).order_by(Owner.id))
        if owner is None: owner = Owner(company_id=1); session.add(owner)
        owner.full_name = payload.fullName.strip(); owner.role = payload.role.strip(); owner.phone = payload.phone.strip(); owner.email = str(payload.email).strip(); owner.identification_type = payload.identificationType.strip(); owner.id_number = payload.idNumber.strip(); owner.date_of_birth = payload.dateOfBirth.strip(); owner.gender = payload.gender.strip(); owner.photo_ref = payload.photoRef
        session.add(AuditLog(id=str(uuid4()), company_id=1, branch_id='', actor_user_id='HQ_OWNER', action='owner_profile_updated', target_user_id='', created_at=now_iso()))
        session.commit(); session.refresh(owner); return to_owner_payload(owner)

@app.get('/api/owner/security')
def get_owner_security(request: Request) -> dict:
    require_hq(request, allow_initial_setup=True)
    with Session(engine) as session:
        owner = session.scalar(select(Owner).order_by(Owner.id))
        if owner is None:
            return {'username': 'brightkofi', 'email': '', 'passwordSet': False, 'twoFactorEnabled': True, 'emailNotifications': True, 'smsNotifications': False, 'recoveryPhone': '', 'recoveryEmail': ''}
        return to_owner_security_payload(owner)

@app.put('/api/owner/security')
def save_owner_security(payload: OwnerSecurityPayload, request: Request) -> dict:
    require_hq(request, allow_initial_setup=True)
    if not payload.username.strip():
        raise HTTPException(422, 'Username is required')
    if payload.password and len(payload.password) < 8:
        raise HTTPException(422, 'Password must be at least 8 characters')
    if payload.recoveryEmail.strip() and '@' not in payload.recoveryEmail:
        raise HTTPException(422, 'Recovery email must be valid')
    with Session(engine) as session:
        owner = session.scalar(select(Owner).order_by(Owner.id))
        if owner is None:
            owner = Owner(company_id=1, full_name='Business Owner', role='Business Owner', phone='', email=str(payload.email).strip())
            session.add(owner)
        was_configured = bool(owner.password_hash)
        owner.username = payload.username.strip().lower()
        owner.email = str(payload.email).strip()
        if payload.password:
            owner.password_hash = hash_password(payload.password)
            owner.password_version = (owner.password_version or 0) + 1
        owner.two_factor_enabled = payload.twoFactorEnabled
        owner.email_notifications = payload.emailNotifications
        owner.sms_notifications = payload.smsNotifications
        owner.recovery_phone = payload.recoveryPhone.strip()
        owner.recovery_email = payload.recoveryEmail.strip().lower()
        session.flush()
        if owner.password_hash:
            enqueue_school_credential(
                session,
                company_id=owner.company_id,
                account_type='OWNER',
                account_id=str(owner.id),
                branch_id='',
                role='OWNER',
                password_hash=owner.password_hash,
                password_version=owner.password_version or 1,
                active=True,
                active_version=1,
            )
        session.add(AuditLog(id=str(uuid4()), company_id=1, branch_id='', actor_user_id='HQ_OWNER', action='owner_security_updated', target_user_id='', created_at=now_iso()))
        recovery_codes: list[str] = []
        if not was_configured and owner.password_hash:
            recovery_codes = issue_recovery_codes(
                session,
                company_id=owner.company_id,
                account_type='OWNER',
                user_id=str(owner.id),
                created_by='HQ_OWNER',
                industry_profile=current_industry_profile(session, owner.company_id),
            )
            record_account_security_event(
                session,
                company_id=owner.company_id,
                event_type='OWNER_RECOVERY_CODES_GENERATED',
                industry_profile=current_industry_profile(session, owner.company_id),
                user_id=str(owner.id),
                actor_user_id='HQ_OWNER',
            )
        session.commit(); session.refresh(owner)
        response = to_owner_security_payload(owner)
        if not was_configured and owner.password_hash:
            response['ownerSession'] = create_owner_session(owner)
            response['recoveryCodes'] = recovery_codes
        return response

@app.get('/api/owner/security/recovery-codes')
def owner_recovery_code_status(request: Request) -> dict:
    owner_id = require_authenticated_owner(request)
    with Session(engine) as session:
        owner = session.scalar(select(Owner).where(Owner.id == owner_id, Owner.company_id == 1))
        if owner is None:
            raise HTTPException(401, 'Owner session is no longer valid')
        unused = session.scalar(select(func.count(AccountRecoveryCode.id)).where(
            AccountRecoveryCode.company_id == owner.company_id,
            AccountRecoveryCode.industry_profile == current_industry_profile(session, owner.company_id),
            AccountRecoveryCode.account_type == 'OWNER',
            AccountRecoveryCode.user_id == str(owner.id),
            AccountRecoveryCode.consumed_at == '',
            AccountRecoveryCode.revoked_at == '',
        )) or 0
        latest = session.scalar(select(func.max(AccountRecoveryCode.created_at)).where(
            AccountRecoveryCode.company_id == owner.company_id,
            AccountRecoveryCode.industry_profile == current_industry_profile(session, owner.company_id),
            AccountRecoveryCode.account_type == 'OWNER',
            AccountRecoveryCode.user_id == str(owner.id),
        )) or ''
        return {'remainingCount': int(unused), 'lastGeneratedAt': latest}

@app.post('/api/owner/security/recovery-codes')
def generate_owner_recovery_codes(
    payload: OwnerRecoveryCodesPayload,
    request: Request,
) -> dict:
    owner_id = require_authenticated_owner(request)
    with Session(engine) as session:
        owner = session.scalar(select(Owner).where(Owner.id == owner_id, Owner.company_id == 1))
        if owner is None:
            raise HTTPException(401, 'Owner session is no longer valid')
        industry = current_industry_profile(session, owner.company_id)
        unused = session.scalar(select(func.count(AccountRecoveryCode.id)).where(
            AccountRecoveryCode.company_id == owner.company_id,
            AccountRecoveryCode.industry_profile == industry,
            AccountRecoveryCode.account_type == 'OWNER',
            AccountRecoveryCode.user_id == str(owner.id),
            AccountRecoveryCode.consumed_at == '',
            AccountRecoveryCode.revoked_at == '',
        )) or 0
        if unused and not payload.revokeExisting:
            raise HTTPException(409, 'Unused recovery codes exist. Confirm revocation before generating new codes.')
        now = now_iso()
        if unused:
            revoke_account_recovery_codes(session, select(AccountRecoveryCode).where(
                AccountRecoveryCode.company_id == owner.company_id,
                AccountRecoveryCode.industry_profile == industry,
                AccountRecoveryCode.account_type == 'OWNER',
                AccountRecoveryCode.user_id == str(owner.id),
                AccountRecoveryCode.consumed_at == '',
                AccountRecoveryCode.revoked_at == '',
            ), now)
        codes = issue_recovery_codes(
            session,
            company_id=owner.company_id,
            account_type='OWNER',
            user_id=str(owner.id),
            created_by='HQ_OWNER',
            industry_profile=industry,
        )
        record_account_security_event(
            session,
            company_id=owner.company_id,
            event_type='OWNER_RECOVERY_CODES_REGENERATED' if unused else 'OWNER_RECOVERY_CODES_GENERATED',
            industry_profile=industry,
            user_id=str(owner.id),
            actor_user_id='HQ_OWNER',
        )
        session.commit()
        return {'codes': codes, 'remainingCount': len(codes), 'generatedAt': now}

@app.get('/api/owner/security/recovery-events')
def owner_recovery_security_events(request: Request) -> list[dict]:
    owner_id = require_authenticated_owner(request)
    with Session(engine) as session:
        owner = session.scalar(select(Owner).where(Owner.id == owner_id, Owner.company_id == 1))
        if owner is None:
            raise HTTPException(401, 'Owner session is no longer valid')
        rows = session.scalars(select(AccountSecurityEvent).where(
            AccountSecurityEvent.company_id == owner.company_id,
            AccountSecurityEvent.industry_profile == current_industry_profile(session, owner.company_id),
            AccountSecurityEvent.user_id == str(owner.id),
        ).order_by(AccountSecurityEvent.created_at.desc()).limit(50)).all()
        return [{'eventType': row.event_type, 'createdAt': row.created_at} for row in rows]

@app.get('/api/owner/status')
def owner_status() -> dict:
    """Return only the lock state needed to choose the initial application shell."""
    with Session(engine) as session:
        owner = session.scalar(select(Owner).order_by(Owner.id))
        return {'ownerExists': owner is not None, 'passwordSet': bool(owner and owner.password_hash)}

@app.get('/api/owner/auth/session')
def restore_owner_session(request: Request) -> dict:
    require_hq(request)
    token = request.headers.get('x-owner-session', '').strip()
    owner_id = owner_sessions.get(token)
    with Session(engine) as session:
        owner = session.scalar(select(Owner).where(Owner.id == owner_id, Owner.company_id == 1)) if owner_id else None
        if owner is None or not owner.password_hash:
            owner_sessions.pop(token, None)
            raise HTTPException(401, 'Owner session is no longer valid')
        return {
            'token': token,
            'ownerId': owner.id,
            'companyId': owner.company_id,
            'fullName': owner.full_name,
            'username': owner.username,
            'role': 'OWNER',
        }

@app.post('/api/owner/login')
def owner_login(payload: OwnerLoginPayload, request: Request) -> dict:
    if workspace_industry == 'BEVERAGE_WATER_MANUFACTURING':
        _require_industry_authority(request)
    username = payload.username.strip().lower()
    with Session(engine) as session:
        owner = session.scalar(select(Owner).where((Owner.username == username) | (Owner.email == username)).order_by(Owner.id))
        if owner is None or not owner.password_hash or not verify_password(payload.password, owner.password_hash):
            raise HTTPException(401, 'Incorrect owner username/email or password')
        token = secrets.token_urlsafe(32)
        company = session.get(Company, owner.company_id)
        if company and company.industry_profile == 'SCHOOL_MANAGEMENT':
            installation_id = get_installation_id(session)
            device = session.scalar(select(DeviceActivation).where(
                DeviceActivation.company_id == owner.company_id,
                DeviceActivation.installation_id == installation_id,
            ))
            if school_account_device_authorization(session, device, f'OWNER:{owner.id}')[0]:
                record_school_device_account(session, device, f'OWNER:{owner.id}', 'SCHOOL_OWNER')
        session.add(AuditLog(id=str(uuid4()), company_id=owner.company_id, branch_id='', actor_user_id='HQ_OWNER', action='login_success', target_user_id=str(owner.id), created_at=now_iso()))
        session.commit()
        owner_sessions[token] = owner.id
        return {'token': token, 'ownerId': owner.id, 'companyId': owner.company_id, 'fullName': owner.full_name, 'username': owner.username, 'role': 'OWNER'}

@app.post('/api/owner/auth/recover')
def recover_owner_password(payload: PasswordRecoveryResetPayload, request: Request) -> dict:
    return complete_recovery_password(
        request,
        code=payload.code,
        password=payload.password,
        account_type='OWNER',
    )

@app.post('/api/owner/logout')
def owner_logout(request: Request) -> dict:
    token = request.headers.get('x-owner-session', '')
    owner_id = owner_sessions.pop(token, None)
    if owner_id is not None:
        with Session(engine) as session:
            owner = session.get(Owner, owner_id)
            if owner:
                session.add(AuditLog(id=str(uuid4()), company_id=owner.company_id, branch_id='', actor_user_id='HQ_OWNER', action='logout', target_user_id=str(owner.id), created_at=now_iso()))
                session.commit()
    return {'ok': True}

@app.get('/api/owner/activity')
def owner_activity(request: Request) -> list[dict]:
    require_hq(request)
    labels = {
        'login_success': 'Login', 'logout': 'Logout', 'owner_profile_updated': 'Profile Update',
        'owner_security_updated': 'Security', 'branch_manager_created': 'Branch',
        'staff_created': 'User Management', 'staff_updated': 'User Management',
        'staff_password_reset': 'User Management', 'device_created': 'Device Activation',
        'device_activation_bypassed': 'Device Activation',
    }
    with Session(engine) as session:
        rows = session.scalars(select(AuditLog).where(AuditLog.company_id == 1).order_by(AuditLog.created_at.desc())).all()
        activities = [{'id': row.id, 'activityType': labels.get(row.action, 'System Settings'), 'action': row.action, 'details': row.action.replace('_', ' ').capitalize(), 'createdAt': row.created_at, 'device': 'Local SQLite Â· Electron'} for row in rows]
        branches = session.scalars(select(Branch).where(Branch.company_id == 1).order_by(Branch.name)).all()
        for branch in branches:
            status = session.scalar(select(SyncStatusModel).where(SyncStatusModel.company_id == 1, SyncStatusModel.branch_id == branch.id))
            pending = len(session.scalars(select(SyncOutboxModel).where(SyncOutboxModel.company_id == 1, SyncOutboxModel.branch_id == branch.id, SyncOutboxModel.status == 'PENDING')).all())
            state = status.sync_state if status else 'NEVER_SYNCED'
            activities.append({
                'id': f'sync-status-{branch.id}',
                'activityType': 'Branch Sync',
                'action': 'branch_sync_status',
                'details': f'{branch.name}: {state.replace("_", " ").title()} Â· {pending} pending record(s)',
                'createdAt': (status.last_sync_at or status.last_attempt_at or status.updated_at) if status else '',
                'device': f'{branch.name} Â· {status.device_id if status else "local device"}',
            })
        return sorted(activities, key=lambda item: item['createdAt'] or '', reverse=True)

@app.get('/api/cloud/configuration')
def local_cloud_configuration(request: Request) -> dict:
    configured = bool(os.getenv('CLOUD_DATABASE_URL', '').strip())
    return {
        'projectUrl': os.getenv('SUPABASE_URL', '').strip(),
        'projectRef': os.getenv('SUPABASE_PROJECT_REF', '').strip(),
        'databaseConfigured': configured,
        'passwordConfigured': configured,
        'rendererDatabaseAccess': False,
    }

@app.post('/api/cloud/test')
def test_cloud_connection(payload: CloudConnectionPayload, request: Request) -> dict:
    # This installation operation also initializes or upgrades the Yenkasa
    # School schema using the submitted connection, before credentials are saved.
    if workspace_industry == 'BEVERAGE_WATER_MANUFACTURING':
        _require_industry_authority(request)
    project_url = payload.projectUrl.strip()
    project_ref = payload.projectRef.strip()
    parsed_project_url = urlsplit(project_url)
    if parsed_project_url.scheme != 'https' or not parsed_project_url.netloc:
        raise HTTPException(422, 'Project URL must be the HTTPS project URL, for example https://your-project.supabase.co. Do not paste the /rest/v1 URL or a PostgreSQL connection string.')
    if not project_ref:
        raise HTTPException(422, 'Enter the project reference shown in Supabase Project Settings.')
    project_host = (parsed_project_url.hostname or '').lower()
    if project_host.endswith('.supabase.co') and project_host.removesuffix('.supabase.co') != project_ref.lower():
        raise HTTPException(422, 'The project URL and project reference must belong to the same Supabase project.')
    hostname = payload.databaseHost.strip()
    username = payload.databaseUser.strip()
    database = payload.databaseName.strip()
    if not hostname or not username or not database:
        raise HTTPException(422, 'Database host, database name and database user are required.')
    if payload.databasePort < 1 or payload.databasePort > 65535:
        raise HTTPException(422, 'Database port must be between 1 and 65535.')
    password = payload.databasePassword.strip()
    if not password:
        raise HTTPException(422, 'Database password is required for the connection test.')
    dsn = urlunsplit(('postgresql', f'{quote(username, safe="")}:{quote(password, safe="")}@{hostname}:{payload.databasePort}', f'/{quote(database, safe="")}', 'sslmode=require', ''))
    try:
        import psycopg
        with psycopg.connect(dsn, connect_timeout=10) as connection:
            with connection.cursor() as cursor:
                cursor.execute('SELECT current_database(), current_user, 1')
                row = cursor.fetchone()
    except Exception as exc:
        # Do not return the driver error because it can contain connection details.
        print(f'[cloud-test] Supabase connection failed: {type(exc).__name__}')
        error_text = str(exc).lower()
        if any(term in error_text for term in ('could not translate host name', 'nodename nor servname', 'name or service not known')):
            safe_message = 'Supabase host could not be resolved. Use the exact Session Pooler URI from Supabase Connect.'
        elif any(term in error_text for term in ('timeout', 'timed out')):
            safe_message = 'Supabase connection timed out. Check the exact pooler host, port 5432 for Session Pooler, and network access.'
        elif any(term in error_text for term in ('password authentication failed', 'authentication failed')):
            safe_message = 'Supabase rejected the database credentials. Reset or re-enter the database password.'
        else:
            safe_message = 'Supabase connection failed. Check the project URI, password, network and SSL settings.'
        raise HTTPException(503, safe_message) from None
    if workspace_industry == 'BEVERAGE_WATER_MANUFACTURING':
        return {'ok': True, 'projectRef': project_ref, 'databaseName': row[0],
                'databaseUser': row[1], 'selectOne': row[2], 'schemaAction': 'PENDING_INDUSTRY_MIGRATIONS'}
    try:
        schema_action = ensure_school_cloud_schema(dsn)
    except Exception as exc:
        print(f'[cloud-schema] initialization failed: {type(exc).__name__}')
        raise HTTPException(
            503,
            'PostgreSQL is reachable, but the Yenkasa School schema could not be initialized or upgraded. '
            'Check that this database account can run schema migrations, then retry.',
        ) from None
    return {
        'ok': True, 'projectRef': project_ref, 'databaseName': row[0],
        'databaseUser': row[1], 'selectOne': row[2], 'schemaAction': schema_action,
    }

@app.get('/api/installation/status')
def installation_status() -> dict:
    """Return the non-secret lifecycle state used by the installation gate."""
    cloud_url = os.getenv('CLOUD_DATABASE_URL', '').strip()
    # Local registration is authoritative for an existing offline workspace.
    with Session(engine) as session:
        local_company = session.scalar(select(Company).order_by(Company.id))
        local_registration = None
        if local_company is not None and not is_pending_industry_placeholder(local_company):
            local_registration = {'companyFound': True, 'companyId': local_company.id, 'registeredName': local_company.registered_name, 'tradingName': local_company.trading_name}
    if not cloud_url:
        return {'state': 'COMPANY_REGISTERED' if local_registration else 'DATABASE_NOT_CONFIGURED', 'databaseConfigured': False, 'cloudConnected': False, 'companyFound': False, **(local_registration or {})}
    if os.getenv('YENKASA_LOCAL_DATABASE_NAME') and workspace_industry:
        from cloud_database_admin import inspect_schema
        try:
            import psycopg
            with psycopg.connect(cloud_url.replace('postgresql+psycopg://', 'postgresql://', 1), connect_timeout=7) as connection:
                connection.read_only = True
                assessment = inspect_schema(connection, workspace_industry)
            ready = assessment['compatible']
            return {
                'state': 'COMPANY_REGISTERED' if local_registration else
                    ('COMPANY_NOT_REGISTERED' if ready else 'CLOUD_CONNECTED_SCHEMA_PENDING'),
                'databaseConfigured': True, 'cloudConnected': True, 'schemaReady': ready,
                'companyFound': False, **(local_registration or {}),
            }
        except (ValueError, psycopg.Error):
            return {'state': 'CLOUD_UNAVAILABLE', 'databaseConfigured': True, 'cloudConnected': False,
                    'companyFound': False, 'schemaReady': False, **(local_registration or {})}
    if workspace_industry == 'BEVERAGE_WATER_MANUFACTURING':
        try:
            import psycopg
            with psycopg.connect(cloud_url.replace('postgresql+psycopg://', 'postgresql://', 1), connect_timeout=10) as connection:
                with connection.cursor() as cursor:
                    cursor.execute('SELECT 1')
                    cursor.fetchone()
            return {'state': 'CLOUD_CONNECTED_SCHEMA_PENDING', 'databaseConfigured': True, 'cloudConnected': True,
                    'companyFound': False, 'schemaReady': False, **(local_registration or {})}
        except Exception as exc:
            print(f'[installation-status] Beverage cloud check failed: {type(exc).__name__}')
            return {'state': 'CLOUD_UNAVAILABLE', 'databaseConfigured': True, 'cloudConnected': False,
                    'companyFound': False, 'schemaReady': False, **(local_registration or {})}
    try:
        ensure_school_cloud_schema(cloud_url)
        import psycopg
        with psycopg.connect(cloud_url.replace('postgresql+psycopg://', 'postgresql://', 1), connect_timeout=10) as connection:
            with connection.cursor() as cursor:
                cursor.execute("SELECT to_regclass('public.companies')")
                if cursor.fetchone()[0] is None:
                    return {'state': 'CLOUD_CONNECTED_SCHEMA_PENDING', 'databaseConfigured': True, 'cloudConnected': True, 'companyFound': False, 'schemaReady': False}
                cursor.execute('SELECT id, registered_name, trading_name FROM companies ORDER BY created_at LIMIT 1')
                company = cursor.fetchone()
        if company is None:
            return {'state': 'COMPANY_REGISTERED' if local_registration else 'COMPANY_NOT_REGISTERED', 'databaseConfigured': True, 'cloudConnected': True, 'companyFound': False, 'schemaReady': True, **(local_registration or {})}
        return {'state': 'COMPANY_REGISTERED', 'databaseConfigured': True, 'cloudConnected': True, 'companyFound': True, 'schemaReady': True, 'companyId': company[0], 'registeredName': company[1], 'tradingName': company[2]}
    except Exception as exc:
        print(f'[installation-status] cloud check failed: {type(exc).__name__}')
        return {'state': 'CLOUD_UNAVAILABLE', 'databaseConfigured': True, 'cloudConnected': False, 'companyFound': False, 'schemaReady': False, **(local_registration or {})}

@app.get('/api/sync/status')
def get_sync_status(request: Request, branchId: str = '') -> dict:
    branch_id = branchId or request.headers.get('x-branch-id', '')
    actor = require_actor(request, {'BRANCH_MANAGER'}, branch_id)
    with Session(engine) as session:
        status = ensure_sync_status(session, actor.company_id, actor.branch_id, request.headers.get('x-device-id', '') or 'local-device')
        session.commit()
        return to_sync_status_payload(session, status)

@app.put('/api/sync/settings')
def save_sync_settings(payload: SyncSettingsPayload, request: Request) -> dict:
    actor = require_actor(request, {'BRANCH_MANAGER'}, payload.branchId)
    if payload.intervalMinutes < 5 or payload.intervalMinutes > 1440:
        raise HTTPException(422, 'Sync interval must be between 5 and 1440 minutes')
    with Session(engine) as session:
        status = ensure_sync_status(session, actor.company_id, actor.branch_id, request.headers.get('x-device-id', '') or 'local-device')
        status.online_enabled = payload.onlineEnabled
        status.auto_sync_enabled = payload.autoSyncEnabled
        status.interval_minutes = payload.intervalMinutes
        status.sync_state = 'READY' if payload.onlineEnabled else 'OFFLINE'
        status.last_error = ''
        status.updated_at = now_iso()
        session.add(AuditLog(id=str(uuid4()), company_id=actor.company_id, branch_id=actor.branch_id, actor_user_id=actor.id, action='sync_settings_updated', target_user_id='', created_at=now_iso()))
        session.commit()
        session.refresh(status)
        return to_sync_status_payload(session, status)

@app.post('/api/sync/run')
def run_sync(payload: SyncRunPayload, request: Request) -> dict:
    actor = require_actor(request, {'BRANCH_MANAGER'}, payload.branchId)
    with Session(engine) as session:
        status = ensure_sync_status(session, actor.company_id, actor.branch_id, request.headers.get('x-device-id', '') or 'local-device')
        status.last_attempt_at = now_iso()
        status.updated_at = status.last_attempt_at
        pending = len(session.scalars(select(SyncOutboxModel).where(SyncOutboxModel.company_id == actor.company_id, SyncOutboxModel.branch_id == actor.branch_id, SyncOutboxModel.status == 'PENDING')).all())
        if not status.online_enabled:
            status.sync_state = 'OFFLINE'
            status.last_error = 'Online synchronization is disabled for this branch device.'
            message = 'Sync skipped because online synchronization is disabled.'
        elif not (os.getenv('SYNC_BACKEND_URL', '').strip() or os.getenv('DATABASE_URL', '').strip() or os.getenv('CLOUD_DATABASE_URL', '').strip()):
            status.sync_state = 'CLOUD_NOT_CONFIGURED'
            status.last_error = 'Central synchronization service is not configured on this installation.'
            message = 'No central synchronization service is configured; local data remains safe in SQLite.'
        else:
            cloud_url = os.getenv('SYNC_BACKEND_URL', '').strip() or os.getenv('DATABASE_URL', '').strip() or os.getenv('CLOUD_DATABASE_URL', '').strip()
            school_entity_types = ['school_profile', 'academic_year', 'academic_term', 'school_setup_progress', 'school_classes', 'school_subjects', 'school_grading', 'school_students', 'school_admissions', 'school_teachers', 'school_fees', 'school_attendance', 'school_examinations', 'school_exam_results', 'school_timetable', 'school_class_book_allocations', 'school_prospectus', 'school_school_settings', 'school_assessment_structures', 'school_assessment_scores', 'school_assessment_submissions', 'school_assessment_assignments']
            school_entries = session.scalars(select(SyncOutboxModel).where(SyncOutboxModel.company_id == actor.company_id, or_(SyncOutboxModel.branch_id == actor.branch_id, SyncOutboxModel.branch_id == ''), SyncOutboxModel.status == 'PENDING', SyncOutboxModel.entity_type.in_(school_entity_types))).all()
            if not school_entries:
                status.sync_state = 'CLOUD_READY'
                status.last_error = ''
                message = 'Cloud connection is configured; no School Management setup records are waiting for synchronization.'
            else:
                try:
                    ensure_school_cloud_schema(cloud_url)
                    synced_count = sync_school_outbox_entries(session, school_entries, cloud_url)
                    pending = len(session.scalars(select(SyncOutboxModel).where(SyncOutboxModel.company_id == actor.company_id, or_(SyncOutboxModel.branch_id == actor.branch_id, SyncOutboxModel.branch_id == ''), SyncOutboxModel.status == 'PENDING')).all())
                    status.sync_state = 'SYNCED' if pending == 0 else 'PARTIAL'
                    status.last_sync_at = now_iso() if synced_count else status.last_sync_at
                    status.last_error = ''
                    message = f'{synced_count} School Management setup record(s) synchronized.' if synced_count else 'No School Management setup records were waiting for synchronization.'
                except Exception as error:
                    status.sync_state = 'SYNC_ERROR'
                    status.last_error = 'Central synchronization failed; pending local records were retained.'
                    message = 'Cloud synchronization failed. Local records remain safe and will be retried.'
                    print(f'[sync] school setup delivery failed: {type(error).__name__}')
        session.add(AuditLog(id=str(uuid4()), company_id=actor.company_id, branch_id=actor.branch_id, actor_user_id=actor.id, action='sync_attempted', target_user_id='', created_at=now_iso()))
        session.commit()
        session.refresh(status)
        result = to_sync_status_payload(session, status)
        result.update({'message': message, 'pendingCount': pending, 'synced': status.sync_state == 'SYNCED'})
        return result

@app.get('/api/branches')
def list_branches(request: Request) -> list[dict]:
    require_hq(request)
    with Session(engine) as session:
        return [to_branch_payload(branch) for branch in session.scalars(select(Branch).where(Branch.company_id == 1).order_by(Branch.name))]

@app.get('/api/activated-branches')
def list_activated_branches() -> list[dict]:
    with Session(engine) as session:
        devices = session.scalars(select(DeviceActivation).where(DeviceActivation.company_id == 1, DeviceActivation.active == True).order_by(DeviceActivation.created_at.desc())).all()
        device_by_branch = {device.branch_id: device.id for device in devices}
        query = select(Branch).where(Branch.company_id == 1, Branch.status == 'Active')
        if device_activation_enforced():
            query = query.where(Branch.id.in_(device_by_branch))
        branches = []
        for branch in session.scalars(query.order_by(Branch.name)):
            item = to_branch_payload(branch)
            item['deviceId'] = device_by_branch.get(branch.id, '')
            item['deviceActivationRequired'] = device_activation_enforced()
            branches.append(item)
        return branches

def require_school_actor(
    request: Request,
    administrators_only: bool = False,
    permission: str = '',
    allow_unactivated: bool = False,
) -> UserAccount:
    token = request.headers.get('x-school-user-session', '').strip()
    user_id = school_user_sessions.get(token)
    if not token or not user_id:
        raise HTTPException(401, 'Authenticated school user is required')
    with Session(engine) as session:
        user = session.scalar(select(UserAccount).where(
            UserAccount.id == user_id,
            UserAccount.company_id == 1,
            UserAccount.branch_id == '',
            UserAccount.active == True,
        ))
        company = session.get(Company, 1)
        if user is None or user.role not in SCHOOL_USER_ROLES or company is None or company.industry_profile != 'SCHOOL_MANAGEMENT':
            school_user_sessions.pop(token, None)
            raise HTTPException(403, 'This account is not authorized for School Management')
        if not allow_unactivated and device_activation_enforced():
            installation_id = get_installation_id(session)
            device = session.scalar(select(DeviceActivation).where(
                DeviceActivation.company_id == user.company_id,
                DeviceActivation.installation_id == installation_id,
            ))
            allowed, _, reason = school_account_device_authorization(session, device, user.id)
            if not allowed:
                raise HTTPException(403, f'Device activation required: {reason}')
        if administrators_only and user.role not in {'HEADMASTER', 'SCHOOL_ADMINISTRATOR'}:
            raise HTTPException(403, 'School administrator permission is required')
        if permission and not school_user_has_permission(user, permission):
            raise HTTPException(403, f'Permission {permission} is not assigned to this account')
        session.expunge(user)
        return user

def require_school_activation_actor(
    request: Request,
    administrators_only: bool = False,
) -> SchoolActivationActor:
    """Authorize activation without changing the owner or staff login contracts."""
    owner_token = request.headers.get('x-owner-session', '').strip()
    if owner_token:
        owner_id = owner_sessions.get(owner_token)
        if owner_id is None:
            raise HTTPException(401, 'Authenticated school owner is required')
        with Session(engine) as session:
            owner = session.get(Owner, owner_id)
            company = session.get(Company, owner.company_id) if owner else None
            if owner is None or company is None or company.industry_profile != 'SCHOOL_MANAGEMENT':
                owner_sessions.pop(owner_token, None)
                raise HTTPException(403, 'This owner account is not authorized for School Management')
            return SchoolActivationActor(
                actor_id=f'OWNER:{owner.id}',
                company_id=owner.company_id,
                full_name=owner.full_name,
                role='SCHOOL_OWNER',
            )
    user = require_school_actor(request, administrators_only=administrators_only, allow_unactivated=True)
    return SchoolActivationActor(
        actor_id=user.id,
        company_id=user.company_id,
        full_name=user.full_name,
        role=user.role,
    )


def record_school_device_account(session: Session, device: DeviceActivation, actor_id: str, role: str) -> None:
    from sqlalchemy.dialects.sqlite import insert
    stamp = now_iso()
    statement = insert(SchoolDeviceAccount).values(
        company_id=device.company_id, installation_id=device.installation_id,
        actor_id=actor_id, role=role, first_login_at=stamp,
        last_activity_at=stamp, pending=True, revision=str(uuid4()),
    )
    session.execute(statement.on_conflict_do_update(
        index_elements=['company_id', 'installation_id', 'actor_id'],
        set_={'role': role, 'last_activity_at': stamp, 'pending': True,
              'revision': statement.excluded.revision},
    ))


def school_account_device_authorization(session: Session, device, actor_id: str) -> tuple[bool, bool, str]:
    allowed, revoked, reason = school_device_authorization(device)
    if not allowed:
        return allowed, revoked, reason
    # A local confirmation is required once; remote reporting is not an access grant.
    association = session.get(SchoolDeviceAccount, (device.company_id, device.installation_id, actor_id))
    if association is None:
        return False, False, 'ACCOUNT_CONFIRMATION_REQUIRED'
    return True, False, 'AUTHORIZED'

def school_device_authorization(device: DeviceActivation | None) -> tuple[bool, bool, str]:
    if device is None:
        return False, False, 'INSTALLATION_NOT_ACTIVATED'
    if not device.active or device.registration_status == 'REVOKED':
        return False, True, 'INSTALLATION_REVOKED'
    if device.registration_status != 'REGISTERED':
        return False, False, 'REMOTE_REGISTRATION_PENDING'
    return True, False, 'AUTHORIZED'

@app.post('/api/school/auth/login')
def school_login(payload: SchoolLoginPayload) -> dict:
    identifier = payload.username.strip().lower()
    with Session(engine) as session:
        company = session.get(Company, 1)
        if company is None or company.industry_profile != 'SCHOOL_MANAGEMENT':
            raise HTTPException(409, 'School Management is not configured in this workspace')
        user = session.scalar(select(UserAccount).where(
            UserAccount.company_id == 1,
            UserAccount.branch_id == '',
            UserAccount.role.in_(SCHOOL_USER_ROLES),
            (UserAccount.username == identifier) | (UserAccount.email == identifier),
        ))
        if user is None or not user.active or not verify_password(payload.password, user.password_hash):
            session.add(AuditLog(
                id=str(uuid4()),
                company_id=1,
                branch_id='',
                actor_user_id='ANONYMOUS',
                action='school_login_failed',
                target_user_id=user.id if user is not None else '',
                created_at=now_iso(),
            ))
            session.commit()
            raise HTTPException(401, 'Incorrect username or password')
        installation_id = get_installation_id(session)
        device = session.scalar(select(DeviceActivation).where(DeviceActivation.company_id == 1, DeviceActivation.installation_id == installation_id))
        token = secrets.token_urlsafe(32)
        user.last_login = now_iso()
        if school_account_device_authorization(session, device, user.id)[0]:
            record_school_device_account(session, device, user.id, user.role)
        session.add(AuditLog(id=str(uuid4()), company_id=1, branch_id='', actor_user_id=user.id, action='school_login_success', target_user_id=user.id, created_at=now_iso()))
        session.commit()
        school_user_sessions[token] = user.id
        activated, _, _ = school_account_device_authorization(session, device, user.id)
        return {'token': token, 'userId': user.id, 'companyId': 1, 'branchId': '', 'username': user.username, 'fullName': user.full_name, 'role': user.role, 'permissions': permissions_for_user_record(user), 'installationId': installation_id, 'deviceActivationRequired': not activated, 'device': to_device_payload(device, '') if device else None}

@app.post('/api/school/auth/password-recovery/request')
def request_school_password_recovery(
    payload: StaffRecoveryRequestPayload,
    request: Request,
) -> dict:
    identifier = payload.identifier.strip().lower()
    source_hash = recovery_source_hash(request)
    generic_response = {
        'message': 'If the account is eligible, a recovery request has been sent to an administrator.'
    }
    if not identifier or len(identifier) > 320:
        return generic_response
    with Session(engine) as session:
        company = session.get(Company, 1)
        if company is None or company.industry_profile != 'SCHOOL_MANAGEMENT':
            return generic_response
        industry = company.industry_profile
        if recovery_source_is_limited(
            session,
            company_id=company.id,
            industry_profile=industry,
            source_hash=source_hash,
            event_type='STAFF_RECOVERY_REQUESTED',
        ):
            record_account_security_event(
                session,
                company_id=company.id,
                industry_profile=industry,
                event_type='STAFF_RECOVERY_REQUEST_RATE_LIMITED',
                source_hash=source_hash,
            )
            session.commit()
            return generic_response

        user = session.scalar(select(UserAccount).where(
            UserAccount.company_id == company.id,
            UserAccount.branch_id == '',
            UserAccount.role.in_(SCHOOL_USER_ROLES),
            UserAccount.active == True,
            (func.lower(UserAccount.username) == identifier)
            | (func.lower(UserAccount.email) == identifier),
        ))
        now = now_iso()
        if user is not None:
            existing = session.scalar(select(PasswordRecoveryRequest).where(
                PasswordRecoveryRequest.company_id == company.id,
                PasswordRecoveryRequest.branch_id == '',
                PasswordRecoveryRequest.industry_profile == industry,
                PasswordRecoveryRequest.user_id == user.id,
                PasswordRecoveryRequest.status == 'PENDING',
                PasswordRecoveryRequest.expires_at > now,
            ))
            if existing is None:
                recovery_request = PasswordRecoveryRequest(
                    id=str(uuid4()),
                    company_id=company.id,
                    branch_id='',
                    industry_profile=industry,
                    user_id=user.id,
                    status='PENDING',
                    requested_at=now,
                    expires_at=(datetime.now(timezone.utc) + timedelta(hours=STAFF_RECOVERY_REQUEST_TTL_HOURS)).isoformat(),
                    installation_id=get_installation_id(session),
                    approved_by='',
                    approved_at='',
                    rejected_by='',
                    rejected_at='',
                    failed_attempts=0,
                )
                session.add(recovery_request)
                enqueue_recovery_request(session, recovery_request)
            record_account_security_event(
                session,
                company_id=company.id,
                industry_profile=industry,
                event_type='STAFF_RECOVERY_REQUESTED',
                user_id=user.id,
                source_hash=source_hash,
            )
        else:
            record_account_security_event(
                session,
                company_id=company.id,
                industry_profile=industry,
                event_type='STAFF_RECOVERY_REQUESTED',
                source_hash=source_hash,
            )
        session.commit()
    return generic_response

@app.post('/api/school/auth/password-recovery/reset')
def reset_school_password_with_recovery_code(
    payload: PasswordRecoveryResetPayload,
    request: Request,
) -> dict:
    return complete_recovery_password(
        request,
        code=payload.code,
        password=payload.password,
        account_type='STAFF',
    )

@app.post('/api/school/auth/logout')
def school_logout(request: Request) -> dict:
    token = request.headers.get('x-school-user-session', '').strip()
    school_user_sessions.pop(token, None)
    return {'ok': True}

@app.get('/api/school/auth/session')
def restore_school_session(request: Request) -> dict:
    actor = require_school_actor(request, allow_unactivated=True)
    with Session(engine) as session:
        installation_id = get_installation_id(session)
        device = session.scalar(select(DeviceActivation).where(
            DeviceActivation.company_id == actor.company_id,
            DeviceActivation.installation_id == installation_id,
        ))
        activated, _, _ = school_account_device_authorization(session, device, actor.id)
        return {
            'token': request.headers.get('x-school-user-session', ''),
            'userId': actor.id,
            'companyId': actor.company_id,
            'branchId': '',
            'username': actor.username,
            'fullName': actor.full_name,
            'role': actor.role,
            'permissions': permissions_for_user_record(actor),
            'installationId': installation_id,
            'deviceActivationRequired': not activated,
            'device': to_device_payload(device, '') if device else None,
        }

@app.get('/api/school/device-activation/status')
def school_device_activation_status(request: Request) -> dict:
    actor = require_school_activation_actor(request)
    with Session(engine) as session:
        installation_id = get_installation_id(session)
        device = session.scalar(select(DeviceActivation).where(
            DeviceActivation.company_id == actor.company_id,
            DeviceActivation.installation_id == installation_id,
        ))
        info = detect_device_information(settings.yenkasa_app_version, installation_id)
        dashboard_allowed, revoked, reason = school_account_device_authorization(session, device, actor.actor_id)
        return {
            'installationId': installation_id,
            'activated': bool(device and device.active),
            'registered': bool(device and device.registration_status == 'REGISTERED'),
            'activationRequired': not dashboard_allowed,
            'dashboardAllowed': dashboard_allowed,
            'revoked': revoked,
            'authorizationReason': reason,
            'deviceInformation': info.local_record(),
            'device': to_device_payload(device, '') if device else None,
        }

@app.post('/api/school/device-activation')
def activate_school_device(payload: SchoolDeviceActivationPayload, request: Request) -> dict:
    actor = require_school_activation_actor(request)
    with Session(engine) as session:
        installation_id = get_installation_id(session)
        info = detect_device_information(settings.yenkasa_app_version, installation_id)
        device = session.scalar(select(DeviceActivation).where(
            DeviceActivation.company_id == actor.company_id,
            DeviceActivation.installation_id == installation_id,
        ))
        if device and (not device.active or device.registration_status == 'REVOKED'):
            raise HTTPException(403, 'This installation has been revoked by a school administrator')
        if device is None:
            device = DeviceActivation(
                id=str(uuid4()), company_id=actor.company_id, branch_id='',
                device_name=info.hostname, activation_code=f"YK-{uuid4().hex[:8].upper()}",
                device_type=payload.deviceRole.strip() or 'School Workstation',
                validity='Permanent', active=True, created_at=now_iso(),
                installation_id=installation_id,
            )
            session.add(device)
        device.branch_id = ''
        device.hostname = info.hostname
        device.device_name = info.hostname
        device.operating_system = info.operating_system
        device.operating_system_version = info.operating_system_version
        device.architecture = info.architecture
        device.network_interface = info.network_interface
        device.mac_address = info.mac_address
        device.local_ip_address = info.local_ip_address
        device.application_version = info.application_version
        if not device.activated_by_user_id:
            device.activated_by_user_id = actor.actor_id
        device.updated_at = now_iso()
        company = session.get(Company, actor.company_id)
        try:
            registered = device.registration_status == 'REGISTERED' or bool(company and sync_installation_to_developer_console(company, None, info, payload.enrollmentToken))
            device.registration_status = 'REGISTERED' if registered else 'PENDING'
            device.registered_at = now_iso() if registered else device.registered_at
            device.registration_error = '' if registered else 'Developer Console provisioning is not configured or enrollment is pending'
        except Exception as error:
            registered = False
            device.registration_status = 'PENDING'
            device.registration_error = 'Developer Console registration failed. Check enrollment authorization and connectivity.'
        session.flush()
        dashboard_allowed, _, reason = school_device_authorization(device)
        import logging
        logger = logging.getLogger('uvicorn.error')
        logger.info('School activation: local device decision=%s registered=%s', reason, registered)
        account_registered = False
        if dashboard_allowed:
            record_school_device_account(session, device, actor.actor_id, actor.role)
            session.add(AuditLog(
                id=str(uuid4()), company_id=actor.company_id, branch_id='',
                actor_user_id=actor.actor_id, action='school_device_activation',
                target_user_id=installation_id, created_at=now_iso(),
            ))
        session.commit()
        session.refresh(device)
        return {
            'device': to_device_payload(device, ''),
            'localActivationSaved': True,
            'remoteRegistrationConfirmed': registered,
            'accountRegistrationConfirmed': account_registered,
            'dashboardAllowed': dashboard_allowed,
            'message': 'Device activated. Dashboard access granted.' if dashboard_allowed else 'Installation registration is pending. Connect to the Developer Console and retry activation.',
        }

@app.get('/api/school/devices')
def list_school_devices(request: Request) -> list[dict]:
    actor = require_school_activation_actor(request, administrators_only=True)
    with Session(engine) as session:
        return [
            to_device_payload(device, '')
            for device in session.scalars(
                select(DeviceActivation)
                .where(DeviceActivation.company_id == actor.company_id)
                .order_by(DeviceActivation.created_at.desc())
            )
        ]

@app.patch('/api/school/devices/{device_id}/revoke')
def revoke_school_device(device_id: str, request: Request) -> dict:
    actor = require_school_activation_actor(request, administrators_only=True)
    with Session(engine) as session:
        device = session.scalar(select(DeviceActivation).where(
            DeviceActivation.company_id == actor.company_id,
            DeviceActivation.id == device_id,
        ))
        if device is None:
            raise HTTPException(404, 'Registered device not found')
        device.active = False
        device.registration_status = 'REVOKED'
        device.updated_at = now_iso()
        session.add(AuditLog(
            id=str(uuid4()), company_id=actor.company_id, branch_id='',
            actor_user_id=actor.actor_id, action='school_device_revoked',
            target_user_id=device.id, created_at=now_iso(),
        ))
        session.commit()
        session.refresh(device)
        return to_device_payload(device, '')
@app.get('/api/devices')
def list_devices(request: Request) -> list[dict]:
    require_hq(request)
    with Session(engine) as session:
        branches = {branch.id: branch.name for branch in session.scalars(select(Branch).where(Branch.company_id == 1))}
        return [to_device_payload(device, branches.get(device.branch_id, 'Unknown branch')) for device in session.scalars(select(DeviceActivation).where(DeviceActivation.company_id == 1).order_by(DeviceActivation.created_at.desc()))]

def get_installation_id(session: Session) -> str:
    identity = session.get(InstallationIdentity, 'local-installation')
    if identity is None:
        identity = InstallationIdentity(id='local-installation', installation_id=str(uuid4()), created_at=now_iso())
        session.add(identity)
        session.flush()
    return identity.installation_id

def developer_console_source_company_id(company_id: int) -> str:
    """Use the workspace UUID so two local industry databases cannot collide centrally."""
    workspace_id = os.getenv('YENKASA_WORKSPACE_ID', '').strip()
    return f'{workspace_id}:{company_id}' if workspace_id else str(company_id)

def telemetry_feedback_client(info, enrollment_token_override: str = '') -> TelemetryClient:
    data_root = Path(os.getenv('YENKASA_DATA_DIR', 'data'))
    api_url = (settings.yenkasa_telemetry_api_url or os.getenv('YENKASA_TELEMETRY_API_URL', '')).strip()
    enrollment_token = (settings.yenkasa_telemetry_enrollment_token or os.getenv('YENKASA_TELEMETRY_ENROLLMENT_TOKEN', '')).strip()
    return TelemetryClient(TelemetryConfig(
        api_base_url=api_url,
        application_key='yenkasa-business-suite',
        application_version=info.application_version,
        queue_path=data_root / 'telemetry-outbox.sqlite',
        enrollment_token=enrollment_token_override.strip() or enrollment_token or None,
        require_https=workspace_industry == 'BEVERAGE_WATER_MANUFACTURING',
    ))

def ensure_developer_console_enrollment(client: TelemetryClient, company: Company, branch: Optional[Branch], info) -> bool:
    if not client.config.api_base_url:
        return False
    source_company_id = developer_console_source_company_id(company.id)
    company_identity = CompanyIdentity(source_company_id=source_company_id, company_name=company.trading_name or company.registered_name, country=company.country, industry=company.industry_profile or company.category, contact_email=company.email)
    branch_identity = BranchIdentity(source_branch_id=branch.id, branch_code=branch.code, branch_name=branch.name, location=branch.location) if branch else None
    platform_name = 'macos' if info.operating_system.lower() in {'darwin', 'macos'} else 'windows' if info.operating_system.lower().startswith('win') else info.operating_system.lower()
    installation = TelemetryInstallationIdentity(installation_id=info.installation_id, platform=platform_name, platform_version=info.operating_system_version, company_id=source_company_id, branch_id=branch.id if branch else None, hostname=info.hostname, operating_system=info.operating_system, operating_system_version=info.operating_system_version, architecture=info.architecture, activation_status='ACTIVE')
    if not client.installation_key:
        if not client.config.enrollment_token:
            return False
        client.enroll(company_identity, branch_identity, installation)
    if company.industry_profile == 'BEVERAGE_WATER_MANUFACTURING' and (
        not client.installation_key or client.installation_id != info.installation_id
    ):
        return False
    client.update_company(company_identity)
    if branch_identity:
        client.update_branch(branch_identity)
    return True

def register_school_account_with_developer_console(info, actor: SchoolActivationActor) -> bool:
    import logging
    from urllib.error import HTTPError, URLError
    logger = logging.getLogger('uvicorn.error')
    from urllib.request import Request as UrlRequest, urlopen
    client = telemetry_feedback_client(info)
    if not client.config.api_base_url or not client.installation_key:
        logger.warning('School activation: missing API URL=%s or installation credential=%s', not bool(client.config.api_base_url), not bool(client.installation_key))
        return False
    url = client.config.api_base_url.rstrip('/') + '/v1/installation-account'
    if urlsplit(url).scheme != 'https':
        logger.warning('School activation: non-HTTPS API URL rejected')
        return False
    body = json.dumps({
        'application_key': client.config.application_key,
        'installation_id': info.installation_id,
        'source_account_id': actor.actor_id,
        'account_role': actor.role,
    }).encode('utf-8')
    request = UrlRequest(url, data=body, headers={
        'Authorization': f'Bearer {client.installation_key}',
        'Content-Type': 'application/json',
    }, method='POST')
    try:
        with urlopen(request, timeout=10) as response:
            result = json.loads(response.read(65536))
            logger.info('School activation: remote HTTP %s registered=%s installation_match=%s account_match=%s', response.status, result.get('registered') is True, result.get('installation_id') == info.installation_id, result.get('source_account_id') == actor.actor_id)
    except HTTPError as error:
        logger.warning('School activation: remote HTTP %s', error.code)
        raise
    except URLError as error:
        logger.warning('School activation: transport failure type=%s', type(error.reason).__name__)
        raise
    return (result.get('registered') is True
            and result.get('installation_id') == info.installation_id
            and result.get('source_account_id') == actor.actor_id)

def flush_school_device_accounts(limit: int = 20) -> None:
    # Never hold a database transaction open during a network request.
    with Session(engine) as session:
        installation_id = get_installation_id(session)
        rows = session.scalars(select(SchoolDeviceAccount).join(
            DeviceActivation, (DeviceActivation.company_id == SchoolDeviceAccount.company_id)
            & (DeviceActivation.installation_id == SchoolDeviceAccount.installation_id)
        ).where(
            SchoolDeviceAccount.pending == True,
            SchoolDeviceAccount.installation_id == installation_id,
            DeviceActivation.active == True,
            DeviceActivation.registration_status == 'REGISTERED',
        ).order_by(SchoolDeviceAccount.last_activity_at).limit(limit)).all()
        work = [(row.company_id, row.installation_id, row.actor_id, row.role, row.revision) for row in rows]
        session.commit()
    for company_id, installation_id, actor_id, role, revision in work:
        try:
            info = detect_device_information(settings.yenkasa_app_version, installation_id)
            actor = SchoolActivationActor(actor_id=actor_id, company_id=company_id, full_name='', role=role)
            if not register_school_account_with_developer_console(info, actor):
                break
            with Session(engine) as session:
                session.execute(update(SchoolDeviceAccount).where(
                    SchoolDeviceAccount.company_id == company_id,
                    SchoolDeviceAccount.installation_id == installation_id,
                    SchoolDeviceAccount.actor_id == actor_id,
                    SchoolDeviceAccount.revision == revision,
                ).values(pending=False))
                session.commit()
        except Exception as error:
            import logging
            logging.getLogger('uvicorn.error').warning('Account association sync failed: %s', type(error).__name__)
            break


@app.on_event('startup')
def start_school_account_sync() -> None:
    if settings.app_env.lower() == 'testing':
        return
    import threading
    stop = threading.Event()
    app.state.school_account_sync_stop = stop
    def run():
        while not stop.is_set():
            try:
                flush_school_device_accounts()
            except Exception as error:
                import logging
                logging.getLogger('uvicorn.error').warning('Account association worker failed: %s', type(error).__name__)
            stop.wait(30)
    threading.Thread(target=run, name='school-account-sync', daemon=True).start()


@app.on_event('shutdown')
def stop_school_account_sync() -> None:
    stop = getattr(app.state, 'school_account_sync_stop', None)
    if stop is not None:
        stop.set()


def sync_installation_to_developer_console(company: Company, branch: Optional[Branch], info, enrollment_token: str = '') -> bool:
    if os.getenv('PYTEST_CURRENT_TEST'):
        return False
    client = telemetry_feedback_client(info, enrollment_token)
    if not ensure_developer_console_enrollment(client, company, branch, info):
        return False
    source_company_id = developer_console_source_company_id(company.id)
    platform_name = 'macos' if info.operating_system.lower() in {'darwin', 'macos'} else 'windows' if info.operating_system.lower().startswith('win') else info.operating_system.lower()
    installation = TelemetryInstallationIdentity(installation_id=info.installation_id, platform=platform_name, platform_version=info.operating_system_version, company_id=source_company_id, branch_id=branch.id if branch else None, hostname=info.hostname, operating_system=info.operating_system, operating_system_version=info.operating_system_version, architecture=info.architecture, activation_status='ACTIVE')
    heartbeat = client.send_heartbeat(installation)
    client.flush_pending_events()
    if company.industry_profile == 'BEVERAGE_WATER_MANUFACTURING':
        return client.event_status(heartbeat) == 'SENT'
    return True

@app.get('/api/device-information')
def device_information(request: Request) -> dict:
    require_hq(request)
    with Session(engine) as session:
        installation_id = get_installation_id(session)
        session.commit()
    info = detect_device_information(settings.yenkasa_app_version, installation_id)
    return info.local_record()

def require_beverage_headquarters_registration(session: Session, company_id: int) -> None:
    headquarters = session.scalar(select(DeviceActivation.id).where(
        DeviceActivation.company_id == company_id,
        DeviceActivation.device_scope == 'HEADQUARTERS',
        DeviceActivation.branch_id == '',
        DeviceActivation.active == True,
        DeviceActivation.registration_status == 'REGISTERED',
        DeviceActivation.validity == 'Permanent',
    ).limit(1))
    if headquarters is None:
        raise HTTPException(409, 'Activate the headquarters workstation before activating a branch workstation')


@app.post('/api/devices')
def create_device(payload: DevicePayload, request: Request) -> dict:
    require_hq(request)
    device_scope = payload.deviceScope if workspace_industry == 'BEVERAGE_WATER_MANUFACTURING' else 'BRANCH'
    if workspace_industry == 'BEVERAGE_WATER_MANUFACTURING':
        _require_industry_authority(request)
        if payload.validity.strip() != 'Permanent':
            raise HTTPException(422, 'Permanent installation registration required')
        if device_scope == 'HEADQUARTERS' and payload.branchId.strip():
            raise HTTPException(422, 'Headquarters workstations cannot be assigned to a branch')
        if device_scope == 'BRANCH' and not payload.branchId.strip():
            raise HTTPException(422, 'A branch workstation requires its assigned branch')
    if not payload.deviceRole.strip(): raise HTTPException(422, 'Device role is required')
    with Session(engine) as session:
        if workspace_industry == 'BEVERAGE_WATER_MANUFACTURING' and device_scope == 'BRANCH':
            require_beverage_headquarters_registration(session, 1)
        if device_scope == 'HEADQUARTERS':
            branch = None
            registered_branch_id = ''
            registered_location = 'Headquarters'
        else:
            branch = session.scalar(select(Branch).where(Branch.company_id == 1, Branch.id == payload.branchId, Branch.status == 'Active'))
            if branch is None: raise HTTPException(404, 'Active branch not found')
            registered_branch_id = branch.id
            registered_location = branch.name
        installation_id = get_installation_id(session)
        info = detect_device_information(settings.yenkasa_app_version, installation_id)
        existing = session.scalar(select(DeviceActivation).where(DeviceActivation.company_id == 1, DeviceActivation.installation_id == installation_id))
        if workspace_industry == 'BEVERAGE_WATER_MANUFACTURING' and not payload.enrollmentToken.strip():
            client = telemetry_feedback_client(info)
            has_installation_credential = bool(client.installation_key and client.installation_id == installation_id)
            already_registered = bool(existing and existing.active and existing.registration_status == 'REGISTERED')
            if not (has_installation_credential or already_registered):
                raise HTTPException(422, 'A valid Developer Console enrollment token is required for this installation')
        if existing is not None:
            if existing.device_scope != device_scope or existing.branch_id != registered_branch_id:
                # Recover only an unfinished local branch assignment during owner HQ setup.
                # An issued enrollment credential or account binding requires explicit remote reconciliation.
                recoverable = (
                    workspace_industry == 'BEVERAGE_WATER_MANUFACTURING'
                    and device_scope == 'HEADQUARTERS'
                    and existing.device_scope == 'BRANCH'
                    and existing.active
                    and existing.registration_status == 'PENDING'
                    and not existing.registered_at
                )
                if recoverable:
                    client = telemetry_feedback_client(info)
                    binding = session.scalar(select(IndustryDeviceAccount).where(
                        IndustryDeviceAccount.company_id == 1,
                        IndustryDeviceAccount.installation_id == installation_id,
                    ).limit(1))
                    recoverable = not client.installation_key and binding is None
                if not recoverable:
                    raise HTTPException(409, 'This installation is already registered to a different organization location')
                existing.device_scope = 'HEADQUARTERS'
                existing.branch_id = ''
                existing.registration_error = ''
                existing.validity = 'Permanent'
            if not existing.active or (workspace_industry == 'BEVERAGE_WATER_MANUFACTURING' and existing.registration_status == 'REVOKED'):
                raise HTTPException(409, 'This installation is revoked and must be reactivated by an authorized administrator')
            existing.device_name = info.hostname
            existing.device_type = payload.deviceRole.strip()
            existing.hostname = info.hostname
            existing.operating_system = info.operating_system
            existing.operating_system_version = info.operating_system_version
            existing.architecture = info.architecture
            existing.network_interface = info.network_interface
            existing.mac_address = info.mac_address
            existing.local_ip_address = info.local_ip_address
            existing.application_version = info.application_version
            existing.updated_at = now_iso()
            session.commit(); session.refresh(existing)
            try:
                registered = sync_installation_to_developer_console(session.get(Company, 1), branch, info, payload.enrollmentToken if workspace_industry == 'BEVERAGE_WATER_MANUFACTURING' else '')
            except TelemetryPermanentError:
                raise HTTPException(422, 'Developer Console rejected the enrollment token or installation authorization') from None
            except Exception as error:
                registered = False
                print(f'[telemetry] installation update deferred: {type(error).__name__}')
            if workspace_industry == 'BEVERAGE_WATER_MANUFACTURING':
                existing.registration_status = 'REGISTERED' if registered else 'PENDING'
                existing.registered_at = now_iso() if registered else existing.registered_at
                existing.registration_error = '' if registered else 'Developer Console registration pending'
                if registered and device_scope == 'HEADQUARTERS':
                    owner_id = owner_sessions.get(request.headers.get('x-owner-session', ''))
                    if owner_id is not None:
                        record_industry_device_account(session, 1, installation_id, f'OWNER:{owner_id}', 'OWNER', '')
                session.commit(); session.refresh(existing)
            return to_device_payload(existing, registered_location)
        code = f"YK-{uuid4().hex[:4].upper()}-{uuid4().hex[:4].upper()}"
        device = DeviceActivation(id=str(uuid4()), company_id=1, branch_id=registered_branch_id, device_scope=device_scope, device_name=info.hostname, activation_code=code, device_type=payload.deviceRole.strip(), validity=payload.validity.strip(), active=True, created_at=now_iso(), installation_id=info.installation_id, hostname=info.hostname, operating_system=info.operating_system, operating_system_version=info.operating_system_version, architecture=info.architecture, network_interface=info.network_interface, mac_address=info.mac_address, local_ip_address=info.local_ip_address, application_version=info.application_version, updated_at=now_iso())
        session.add(device); session.commit(); session.refresh(device)
        try:
            registered = sync_installation_to_developer_console(session.get(Company, 1), branch, info, payload.enrollmentToken if workspace_industry == 'BEVERAGE_WATER_MANUFACTURING' else '')
        except TelemetryPermanentError:
            raise HTTPException(422, 'Developer Console rejected the enrollment token or installation authorization') from None
        except Exception as error:
            registered = False
            print(f'[telemetry] installation registration deferred: {type(error).__name__}')
        if workspace_industry == 'BEVERAGE_WATER_MANUFACTURING':
            device.registration_status = 'REGISTERED' if registered else 'PENDING'
            device.registered_at = now_iso() if registered else device.registered_at
            device.registration_error = '' if registered else 'Developer Console registration pending'
            if registered and device_scope == 'HEADQUARTERS':
                owner_id = owner_sessions.get(request.headers.get('x-owner-session', ''))
                if owner_id is not None:
                    device.activated_by_user_id = f'OWNER:{owner_id}'
                    record_industry_device_account(session, 1, installation_id, f'OWNER:{owner_id}', 'OWNER', '')
            session.commit(); session.refresh(device)
        return to_device_payload(device, registered_location)

@app.patch('/api/devices/{device_id}')
def update_device(device_id: str, payload: dict, request: Request) -> dict:
    require_hq(request)
    with Session(engine) as session:
        device = session.scalar(select(DeviceActivation).where(DeviceActivation.id == device_id, DeviceActivation.company_id == 1))
        if device is None: raise HTTPException(404, 'Device not found')
        if 'active' not in payload: raise HTTPException(422, 'Device active status is required')
        device.active = bool(payload['active']); session.commit(); session.refresh(device)
        branch = session.get(Branch, device.branch_id); return to_device_payload(device, branch.name if branch else 'Unknown branch')

def validate_feedback_payload(payload: FeedbackPayload) -> None:
    if payload.category not in {'GENERAL_FEEDBACK', 'BUG', 'FEATURE_REQUEST', 'PERFORMANCE', 'SYSTEM_ERROR'}:
        raise HTTPException(422, 'Choose a supported feedback category')
    if payload.severity not in {'LOW', 'MEDIUM', 'HIGH', 'CRITICAL'}:
        raise HTTPException(422, 'Choose a supported feedback priority')
    if not payload.subject.strip() or not payload.description.strip():
        raise HTTPException(422, 'Enter a subject and describe what happened')
    if len(payload.subject.strip()) > 160 or len(payload.description.strip()) > 2000 or len(payload.module.strip()) > 120:
        raise HTTPException(422, 'Feedback subject, description or module is too long')

def school_feedback_actor(request: Request, session: Session) -> tuple[Company, str, str, str]:
    company = session.scalar(select(Company).where(Company.id == 1))
    if company is None or company.industry_profile != 'SCHOOL_MANAGEMENT':
        raise HTTPException(409, 'School Management workspace is required')
    if request.headers.get('x-school-user-session'):
        actor = require_school_actor(request, permission='school_feedback_access')
        return company, actor.id, actor.full_name, actor.role
    user_id = request.headers.get('x-user-id', '').strip()
    if user_id:
        user = session.scalar(select(UserAccount).where(UserAccount.id == user_id, UserAccount.company_id == company.id, UserAccount.active == True))
        if user is None or user.role not in SCHOOL_STAFF_ROLES or not school_user_has_permission(user, 'school_feedback_access'):
            raise HTTPException(403, 'This school account is not authorized to contact support')
        return company, user.id, user.full_name, user.role
    require_hq(request)
    owner_id = owner_sessions.get(request.headers.get('x-owner-session', ''))
    owner = session.scalar(select(Owner).where(Owner.id == owner_id, Owner.company_id == company.id)) if owner_id else None
    if owner is None:
        raise HTTPException(403, 'School owner authentication is required')
    return company, f'OWNER:{owner.id}', owner.full_name, 'SCHOOL_OWNER'

def queue_feedback_for_developer_console(
    client: TelemetryClient,
    company: Company,
    info,
    installation_id: str,
    actor_id: str,
    actor_name: str,
    actor_role: str,
    payload: FeedbackPayload,
) -> tuple[str, str]:
    source_company_id = developer_console_source_company_id(company.id)
    attachment_data: bytes | None = None
    if payload.attachmentData:
        try:
            attachment_data = base64.b64decode(payload.attachmentData, validate=True)
        except (ValueError, base64.binascii.Error):
            raise HTTPException(422, 'The feedback attachment is invalid') from None
        if payload.attachmentType not in {'image/png', 'image/jpeg', 'image/webp'} or len(attachment_data) > 5 * 1024 * 1024:
            raise HTTPException(422, 'Attachments must be PNG, JPEG or WebP images no larger than 5 MB')
    event_id = client.submit_feedback(FeedbackEvent(
        title=payload.subject.strip(),
        description=payload.description.strip(),
        category=payload.category,
        severity=payload.severity,
        company_id=source_company_id,
        branch_id=None,
        reporting_user_id=actor_id,
        reporting_user_name=actor_name,
        reporting_user_role=actor_role,
        installation_id=installation_id,
        application_module=payload.module.strip() or 'School Management',
        application_version=info.application_version,
        device_metadata=info.telemetry_record(source_company_id, None),
    ))
    if attachment_data is not None:
        client.upload_feedback_attachment(FeedbackAttachment(
            report_id=event_id,
            file_name=Path(payload.attachmentName or 'feedback-image').name,
            content_type=payload.attachmentType,
            data=attachment_data,
        ))
    return event_id, client.event_status(event_id) or 'PENDING'

@app.get('/api/feedback')
def list_feedback(request: Request) -> dict:
    actor = require_actor(request, BRANCH_ROLES, request.headers.get('X-Branch-Id', ''))
    with Session(engine) as session:
        info = detect_device_information(settings.yenkasa_app_version, get_installation_id(session))
    try:
        return telemetry_feedback_client(info).fetch_feedback(actor.id)
    except Exception:
        return {'reports': [], 'stale': True, 'message': 'Feedback history is temporarily unavailable.'}

@app.post('/api/feedback/reply')
def reply_to_feedback(payload: FeedbackReplyPayload, request: Request) -> dict:
    actor = require_actor(request, BRANCH_ROLES, payload.branchId)
    if not payload.message.strip(): raise HTTPException(422, 'Enter a message before sending')
    with Session(engine) as session:
        info = detect_device_information(settings.yenkasa_app_version, get_installation_id(session))
    try:
        client = telemetry_feedback_client(info)
        event_id = client.reply_to_feedback(FeedbackMessage(report_id=payload.reportId, message=payload.message.strip(), author_id=actor.id, author_name=actor.full_name))
        sent = client.flush_pending_events()
        return {'queued': True, 'sent': sent > 0, 'eventId': event_id, 'message': 'Your reply was sent.' if sent else 'Your reply was saved and will be sent when the connection returns.'}
    except Exception:
        return {'queued': True, 'sent': False, 'eventId': '', 'message': 'Your reply was saved and will be sent when the connection returns.'}

@app.post('/api/feedback')
def submit_feedback(payload: FeedbackPayload, request: Request) -> dict:
    actor = require_actor(request, BRANCH_ROLES, payload.branchId)
    validate_feedback_payload(payload)
    with Session(engine) as session:
        company = session.get(Company, actor.company_id)
        branch = session.scalar(select(Branch).where(Branch.id == actor.branch_id, Branch.company_id == actor.company_id))
        if company is None or branch is None:
            raise HTTPException(404, 'The selected company or branch could not be found')
        installation_id = get_installation_id(session)
        session.commit()
        info = detect_device_information(settings.yenkasa_app_version, installation_id)
        try:
            sync_installation_to_developer_console(company, branch, info)
            client = telemetry_feedback_client(info)
            source_company_id = developer_console_source_company_id(company.id)
            event_id = client.submit_feedback(FeedbackEvent(title=payload.subject.strip(), description=payload.description.strip(), category=payload.category, severity=payload.severity, company_id=source_company_id, branch_id=branch.id, reporting_user_id=actor.id, reporting_user_name=actor.full_name, reporting_user_role=actor.role, installation_id=installation_id, application_module=payload.module.strip() or None, application_version=info.application_version, device_metadata=info.telemetry_record(source_company_id, branch.id)))
            if payload.attachmentData:
                client.upload_feedback_attachment(FeedbackAttachment(report_id=event_id, file_name=payload.attachmentName, content_type=payload.attachmentType, data=__import__('base64').b64decode(payload.attachmentData)))
            sent = client.flush_pending_events()
            return {'queued': True, 'sent': sent > 0, 'eventId': event_id, 'message': 'Feedback sent to the Yenkasa development team.' if sent else 'Feedback saved locally. It will be sent automatically when the connection is available.'}
        except Exception as error:
            print(f'[telemetry] feedback queued locally: {type(error).__name__}')
            return {'queued': True, 'sent': False, 'eventId': '', 'message': 'Feedback saved locally. It will be sent automatically when the connection is available.'}

@app.get('/api/school/feedback/status')
def school_feedback_status(request: Request) -> dict:
    with Session(engine) as session:
        company, actor_id, actor_name, actor_role = school_feedback_actor(request, session)
        installation_id = get_installation_id(session)
        session.commit()
        session.refresh(company)
        session.expunge(company)
    info = detect_device_information(settings.yenkasa_app_version, installation_id)
    client = telemetry_feedback_client(info)
    enrolled = bool(client.installation_key)
    if not enrolled:
        try:
            enrolled = ensure_developer_console_enrollment(client, company, None, info)
        except Exception as error:
            print(f'[telemetry] school support enrollment deferred: {type(error).__name__}')
    if enrolled:
        try:
            client.flush_pending_events()
        except Exception as error:
            print(f'[telemetry] school support flush deferred: {type(error).__name__}')
    return {
        'configured': bool(client.config.api_base_url),
        'enrolled': bool(client.installation_key),
        'pendingCount': client.pending_event_count(),
        'state': 'CONNECTED' if client.installation_key else 'NOT_ENROLLED' if client.config.api_base_url else 'NOT_CONFIGURED',
        'reportInformation': {
            'organizationId': str(company.id), 'organizationName': company.trading_name or company.registered_name,
            'industry': 'School Management', 'installationId': installation_id, 'deviceName': info.hostname,
            'operatingSystem': f'{info.operating_system} {info.operating_system_version}'.strip(),
            'applicationVersion': info.application_version, 'userId': actor_id, 'userName': actor_name,
            'userRole': actor_role, 'branchId': None,
        },
    }

@app.get('/api/school/feedback')
def list_school_feedback(request: Request) -> dict:
    with Session(engine) as session:
        company, actor_id, _, _ = school_feedback_actor(request, session)
        installation_id = get_installation_id(session)
        session.commit()
        session.refresh(company)
        session.expunge(company)
    info = detect_device_information(settings.yenkasa_app_version, installation_id)
    client = telemetry_feedback_client(info)
    try:
        if not ensure_developer_console_enrollment(client, company, None, info):
            raise RuntimeError('Developer Console enrollment is not configured')
        client.flush_pending_events()
        result = client.fetch_feedback(actor_id)
        result.update({'stale': False, 'pendingCount': client.pending_event_count()})
        return result
    except Exception as error:
        print(f'[telemetry] school feedback history deferred: {type(error).__name__}')
        return {'reports': [], 'stale': True, 'pendingCount': client.pending_event_count(), 'message': 'Developer Console is temporarily unavailable. Pending reports remain saved on this device.'}

@app.post('/api/school/feedback')
def submit_school_feedback(payload: FeedbackPayload, request: Request) -> dict:
    validate_feedback_payload(payload)
    with Session(engine) as session:
        company, actor_id, actor_name, actor_role = school_feedback_actor(request, session)
        installation_id = get_installation_id(session)
        session.add(AuditLog(id=str(uuid4()), company_id=company.id, branch_id='', actor_user_id=actor_id, action='school_feedback_submitted', target_user_id='', created_at=now_iso()))
        session.commit()
        session.refresh(company)
        session.expunge(company)
    info = detect_device_information(settings.yenkasa_app_version, installation_id)
    client = telemetry_feedback_client(info)
    event_id, _ = queue_feedback_for_developer_console(client, company, info, installation_id, actor_id, actor_name, actor_role, payload)
    try:
        ensure_developer_console_enrollment(client, company, None, info)
        client.flush_pending_events()
    except Exception as error:
        print(f'[telemetry] school feedback retained locally: {type(error).__name__}')
    delivery_status = client.event_status(event_id) or 'PENDING'
    sent = delivery_status == 'SENT'
    return {
        'queued': True,
        'sent': sent,
        'deliveryStatus': delivery_status,
        'pendingCount': client.pending_event_count(),
        'eventId': event_id,
        'message': 'Feedback delivered to the Yenkasa Developer Console.' if sent else 'Feedback saved securely on this device and will retry automatically when the Developer Console is available.',
    }

@app.post('/api/school/feedback/reply')
def reply_to_school_feedback(payload: SchoolFeedbackReplyPayload, request: Request) -> dict:
    if not payload.reportId.strip() or not payload.message.strip() or len(payload.message.strip()) > 2000:
        raise HTTPException(422, 'Select a report and enter a reply no longer than 2,000 characters')
    with Session(engine) as session:
        company, actor_id, actor_name, _ = school_feedback_actor(request, session)
        installation_id = get_installation_id(session)
        session.commit()
        session.refresh(company)
        session.expunge(company)
    info = detect_device_information(settings.yenkasa_app_version, installation_id)
    client = telemetry_feedback_client(info)
    event_id = client.reply_to_feedback(FeedbackMessage(report_id=payload.reportId.strip(), message=payload.message.strip(), author_id=actor_id, author_name=actor_name))
    try:
        ensure_developer_console_enrollment(client, company, None, info)
        client.flush_pending_events()
    except Exception as error:
        print(f'[telemetry] school feedback reply retained locally: {type(error).__name__}')
    delivery_status = client.event_status(event_id) or 'PENDING'
    return {
        'queued': True,
        'sent': delivery_status == 'SENT',
        'deliveryStatus': delivery_status,
        'pendingCount': client.pending_event_count(),
        'eventId': event_id,
        'message': 'Reply delivered to the Yenkasa Developer Console.' if delivery_status == 'SENT' else 'Reply saved on this device and queued for delivery.',
    }

def sanitize_diagnostic_message(value: str) -> str:
    sanitized = re.sub(r'(?i)(password|token|secret|api[_ -]?key)\s*[:=]\s*[^\s,;]+', r'\1=[redacted]', value)
    sanitized = re.sub(r'(?i)(?:postgres(?:ql)?|mysql)://[^\s]+', '[redacted-database-url]', sanitized)
    return sanitized.strip()[:1000]

@app.post('/api/school/diagnostics/report')
def report_school_diagnostic(payload: SchoolDiagnosticPayload, request: Request) -> dict:
    if payload.severity not in {'LOW', 'MEDIUM', 'HIGH', 'CRITICAL'}:
        raise HTTPException(422, 'Choose a supported diagnostic priority')
    message = sanitize_diagnostic_message(payload.message)
    if not message:
        raise HTTPException(422, 'Diagnostic message is required')
    with Session(engine) as session:
        company, actor_id, actor_name, actor_role = school_feedback_actor(request, session)
        installation_id = get_installation_id(session)
        session.commit()
        session.refresh(company)
        session.expunge(company)
    info = detect_device_information(settings.yenkasa_app_version, installation_id)
    client = telemetry_feedback_client(info)
    event_id = client.report_error(ErrorEvent(
        title=payload.title.strip()[:160] or 'School Management application error',
        message=message,
        severity=payload.severity,
        component=payload.component.strip()[:120] or 'School Management',
        company_id=developer_console_source_company_id(company.id),
        branch_id=None,
    ))
    try:
        ensure_developer_console_enrollment(client, company, None, info)
        client.flush_pending_events()
    except Exception as error:
        print(f'[telemetry] school diagnostic retained locally: {type(error).__name__}')
    delivery_status = client.event_status(event_id) or 'PENDING'
    return {'queued': True, 'sent': delivery_status == 'SENT', 'deliveryStatus': delivery_status, 'eventId': event_id}

@app.post('/api/branches')
def create_branch(payload: BranchPayload, request: Request) -> dict:
    require_hq(request)
    required_fields = {'name': payload.name, 'code': payload.code, 'location': payload.location, 'manager': payload.manager}
    if any(not value.strip() for value in required_fields.values()): raise HTTPException(422, 'Branch name, code, location and manager are required')
    with Session(engine) as session:
        duplicate = session.scalar(select(Branch).where(Branch.company_id == 1, Branch.code == payload.code.strip().upper()))
        if duplicate is not None: raise HTTPException(409, 'Branch code already exists')
        if payload.managerRole != 'BRANCH_MANAGER': raise HTTPException(422, 'Only Branch Manager accounts can be created during branch setup')
        if bool(payload.managerUsername) != bool(payload.managerPassword): raise HTTPException(422, 'Manager username and password must be provided together')
        if payload.managerPassword and len(payload.managerPassword) < 8: raise HTTPException(422, 'Manager password must be at least 8 characters')
        branch_id = str(uuid4())
        branch = Branch(id=branch_id, company_id=1, name=payload.name.strip(), code=payload.code.strip().upper(), location=payload.location.strip(), phone=payload.phone.strip(), manager=payload.manager.strip(), status='Active', users_count=0, branch_type=payload.branchType.strip(), email=payload.email.strip(), manager_contact=payload.managerContact.strip(), permissions_json=json.dumps(payload.permissions))
        session.add(branch)
        if payload.managerUsername:
            username = payload.managerUsername.strip().lower()
            if session.scalar(select(UserAccount).where(UserAccount.company_id == 1, UserAccount.username == username)) is not None:
                raise HTTPException(409, 'Username already exists')
            manager_user = UserAccount(id=str(uuid4()), company_id=1, branch_id=branch_id, username=username, email=payload.email.strip(), full_name=payload.manager.strip(), role='BRANCH_MANAGER', password_hash=hash_password(payload.managerPassword), active=True, created_at=now_iso())
            session.add(manager_user)
            branch.manager_user_id = manager_user.id
            session.add(AuditLog(id=str(uuid4()), company_id=1, branch_id=branch_id, actor_user_id='HQ_OWNER', action='branch_manager_created', target_user_id=manager_user.id, created_at=now_iso()))
        if payload.activateDevice and payload.deviceName.strip():
            session.add(DeviceActivation(id=str(uuid4()), company_id=1, branch_id=branch_id, device_name=payload.deviceName.strip(), active=True, created_at=now_iso()))
        session.commit(); session.refresh(branch); return to_branch_payload(branch)

@app.patch('/api/branches/{branch_id}')
def update_branch(branch_id: str, payload: BranchUpdatePayload, request: Request) -> dict:
    require_hq(request)
    required_fields = {'name': payload.name, 'code': payload.code, 'location': payload.location, 'manager': payload.manager}
    if any(not value.strip() for value in required_fields.values()): raise HTTPException(422, 'Branch name, code, location and manager are required')
    if payload.status not in {'Active', 'Suspended'}: raise HTTPException(422, 'Branch status must be Active or Suspended')
    with Session(engine) as session:
        branch = session.scalar(select(Branch).where(Branch.id == branch_id, Branch.company_id == 1))
        if branch is None: raise HTTPException(404, 'Branch not found')
        code = payload.code.strip().upper()
        duplicate = session.scalar(select(Branch).where(Branch.company_id == 1, Branch.code == code, Branch.id != branch_id))
        if duplicate is not None: raise HTTPException(409, 'Branch code already exists')
        branch.name = payload.name.strip(); branch.code = code; branch.location = payload.location.strip(); branch.phone = payload.phone.strip(); branch.manager = payload.manager.strip(); branch.branch_type = payload.branchType.strip(); branch.email = payload.email.strip(); branch.manager_contact = payload.managerContact.strip(); branch.status = payload.status
        manager = session.scalar(select(UserAccount).where(UserAccount.id == branch.manager_user_id, UserAccount.company_id == 1, UserAccount.branch_id == branch.id)) if branch.manager_user_id else None
        manager_username = payload.managerUsername.strip().lower()
        if manager is None:
            if not manager_username or not payload.managerPassword:
                raise HTTPException(422, 'Branch Manager username and password are required because this branch has no manager login account')
            if len(payload.managerPassword) < 8:
                raise HTTPException(422, 'Branch Manager password must be at least 8 characters')
            duplicate_user = session.scalar(select(UserAccount).where(UserAccount.company_id == 1, UserAccount.username == manager_username))
            if duplicate_user is not None:
                raise HTTPException(409, 'Branch Manager username already exists')
            manager = UserAccount(id=str(uuid4()), company_id=1, branch_id=branch.id, username=manager_username, email=branch.email, full_name=branch.manager, role='BRANCH_MANAGER', password_hash=hash_password(payload.managerPassword), active=True, created_at=now_iso())
            session.add(manager)
            branch.manager_user_id = manager.id
            branch.users_count = max(branch.users_count, 1)
            session.add(AuditLog(id=str(uuid4()), company_id=1, branch_id=branch.id, actor_user_id='HQ_OWNER', action='branch_manager_created', target_user_id=manager.id, created_at=now_iso()))
        else:
            if not manager_username:
                raise HTTPException(422, 'Branch Manager username is required')
            duplicate_user = session.scalar(select(UserAccount).where(UserAccount.company_id == 1, UserAccount.username == manager_username, UserAccount.id != manager.id))
            if duplicate_user is not None:
                raise HTTPException(409, 'Branch Manager username already exists')
            credentials_changed = manager.username != manager_username or bool(payload.managerPassword)
            manager.username = manager_username
            manager.full_name = branch.manager
            manager.email = branch.email
            if payload.managerPassword:
                if len(payload.managerPassword) < 8:
                    raise HTTPException(422, 'Branch Manager password must be at least 8 characters')
                manager.password_hash = hash_password(payload.managerPassword)
            if credentials_changed:
                session.add(AuditLog(id=str(uuid4()), company_id=1, branch_id=branch.id, actor_user_id='HQ_OWNER', action='branch_manager_credentials_updated', target_user_id=manager.id, created_at=now_iso()))
        session.add(AuditLog(id=str(uuid4()), company_id=1, branch_id=branch.id, actor_user_id='HQ_OWNER', action='branch_updated', target_user_id=branch.id, created_at=now_iso()))
        session.commit(); session.refresh(branch); return to_branch_payload(branch)

@app.delete('/api/branches/{branch_id}')
def delete_branch(branch_id: str, request: Request) -> dict:
    """Delete an unused branch; historical branches must be suspended instead."""
    require_hq(request)
    with Session(engine) as session:
        branch = session.scalar(select(Branch).where(Branch.id == branch_id, Branch.company_id == 1))
        if branch is None:
            raise HTTPException(404, 'Branch not found')
        historical_count = sum([
            session.scalar(select(SaleRecordModel.id).where(SaleRecordModel.company_id == 1, SaleRecordModel.branch_id == branch_id).limit(1)) is not None,
            session.scalar(select(PurchaseRecordModel.id).where(PurchaseRecordModel.company_id == 1, PurchaseRecordModel.branch_id == branch_id).limit(1)) is not None,
            session.scalar(select(PaymentRecordModel.id).where(PaymentRecordModel.company_id == 1, PaymentRecordModel.branch_id == branch_id).limit(1)) is not None,
            session.scalar(select(ReceiptRecordModel.id).where(ReceiptRecordModel.company_id == 1, ReceiptRecordModel.branch_id == branch_id).limit(1)) is not None,
            session.scalar(select(MaterialReleaseModel.id).where(MaterialReleaseModel.company_id == 1, MaterialReleaseModel.branch_id == branch_id).limit(1)) is not None,
        ])
        if historical_count:
            raise HTTPException(409, 'This branch has transaction history and cannot be deleted. Suspend it instead.')
        session.add(AuditLog(id=str(uuid4()), company_id=1, branch_id=branch_id, actor_user_id='HQ_OWNER', action='branch_deleted', target_user_id=branch_id, created_at=now_iso()))
        for model in (UserAccount, DeviceActivation, ProductCatalogItem, SyncStatusModel, SyncOutboxModel):
            session.execute(delete(model).where(model.company_id == 1, model.branch_id == branch_id))
        session.delete(branch)
        session.commit()
        return {'ok': True, 'id': branch_id}

@app.post('/api/auth/login')
def login(payload: LoginPayload, request: Request) -> dict:
    with Session(engine) as session:
        branch = session.scalar(select(Branch).where(Branch.company_id == 1, Branch.id == payload.branchId, Branch.status == 'Active'))
        if branch is None: raise HTTPException(401, 'This branch is not active or does not exist')
        user = session.scalar(select(UserAccount).where(UserAccount.company_id == 1, UserAccount.branch_id == payload.branchId, (UserAccount.username == payload.username.strip().lower()) | (UserAccount.email == payload.username.strip().lower())))
        if user is None or not user.active or not verify_password(payload.password, user.password_hash): raise HTTPException(401, 'Incorrect username or password')
        if payload.loginRole not in BRANCH_ROLES or payload.loginRole != user.role: raise HTTPException(403, 'Selected login type does not match this account')
        device = None
        if payload.deviceId:
            device = session.scalar(select(DeviceActivation).where(DeviceActivation.company_id == 1, DeviceActivation.branch_id == payload.branchId, DeviceActivation.id == payload.deviceId, DeviceActivation.active == True))
        activation_bypassed = device is None and device_activation_bypass_enabled()
        if device is None and not activation_bypassed:
            raise HTTPException(403, 'This device is not activated for the selected branch')
        user.last_login = now_iso()
        session.add(AuditLog(id=str(uuid4()), company_id=1, branch_id=payload.branchId, actor_user_id=user.id, action='login_success', target_user_id=user.id, created_at=now_iso()))
        if activation_bypassed:
            session.add(AuditLog(id=str(uuid4()), company_id=1, branch_id=payload.branchId, actor_user_id=user.id, action='device_activation_bypassed', target_user_id=payload.deviceId or 'unregistered-device', created_at=now_iso()))
        session.commit()
        return {
            'userId': user.id, 'companyId': user.company_id, 'branchId': branch.id,
            'branchName': branch.name, 'username': user.username, 'fullName': user.full_name,
            'role': user.role, 'permissions': permissions_for(user, branch),
            'deviceActivationBypassed': activation_bypassed,
            'deviceActivationWarning': 'Development mode: this device is not activated. Authentication and permissions remain enforced.' if activation_bypassed else '',
        }

@app.post('/api/auth/logout')
def logout(payload: dict) -> dict:
    with Session(engine) as session:
        user = session.get(UserAccount, payload.get('userId', ''))
        if user: session.add(AuditLog(id=str(uuid4()), company_id=user.company_id, branch_id=user.branch_id, actor_user_id=user.id, action='logout', target_user_id=user.id, created_at=now_iso())); session.commit()
    return {'ok': True}

@app.get('/api/products')
def list_products(branchId: str, request: Request, inventoryClass: str = 'FINISHED_GOOD') -> list[dict]:
    actor = require_actor(request, BRANCH_ROLES, branchId, 'inventory_view')
    with Session(engine) as session:
        ensure_branch_catalog(session, actor.company_id, actor.branch_id)
        query = select(ProductCatalogItem).where(ProductCatalogItem.company_id == actor.company_id, ProductCatalogItem.branch_id == actor.branch_id, ProductCatalogItem.active == True)
        requested_class = inventoryClass.strip().upper()
        if requested_class not in {'', 'ALL'}:
            query = query.where(ProductCatalogItem.inventory_class == requested_class)
        rows = session.scalars(query.order_by(ProductCatalogItem.category, ProductCatalogItem.brand, ProductCatalogItem.name)).all()
        return [to_product_payload(row) for row in rows]

@app.post('/api/products')
def create_product(payload: ProductPayload, request: Request) -> dict:
    actor = require_actor(request, STOCK_ROLES, payload.branchId, 'inventory')
    values = {
        'sku': payload.sku.strip().upper(),
        'barcode': payload.barcode.strip(),
        'name': payload.name.strip(),
        'category': payload.category.strip(),
        'brand': payload.brand.strip(),
        'product_type': payload.productType.strip(),
        'variant': payload.variant.strip(),
        'unit': payload.unit.strip() or 'Piece',
        'inventory_class': payload.inventoryClass.strip().upper() or 'FINISHED_GOOD',
        'purchase_cost': payload.purchaseCost,
        'reorder_level': payload.reorderLevel,
        'reserved_stock': payload.reservedStock,
        'supplier': payload.supplier.strip(),
        'dimensions': payload.dimensions.strip(),
        'block_type': payload.blockType.strip(),
        'unit_conversion_json': json.dumps(payload.unitConversion or {}),
        'production_batch_ref': payload.productionBatchRef.strip(),
        'production_date': payload.productionDate.strip(),
        'processing_stage': payload.processingStage.strip(),
        'expected_completion_date': payload.expectedCompletionDate.strip(),
        'damaged_quantity': payload.damagedQuantity,
        'inventory_status': payload.inventoryStatus.strip().upper() or 'AVAILABLE',
    }
    if values['inventory_class'] not in {'RAW_MATERIAL', 'WORK_IN_PROGRESS', 'FINISHED_GOOD'}:
        raise HTTPException(422, 'Inventory class must be RAW_MATERIAL, WORK_IN_PROGRESS or FINISHED_GOOD')
    if not values['sku'] or not values['name'] or not values['category']:
        raise HTTPException(422, 'SKU, item name and category are required')
    if payload.stock < 0 or payload.price < 0 or payload.purchaseCost < 0 or payload.reorderLevel < 0 or payload.reservedStock < 0 or payload.damagedQuantity < 0:
        raise HTTPException(422, 'Stock, prices, reorder level and quantities cannot be negative')
    with Session(engine) as session:
        duplicate = session.scalar(select(ProductCatalogItem).where(ProductCatalogItem.company_id == actor.company_id, ProductCatalogItem.branch_id == actor.branch_id, ProductCatalogItem.sku == values['sku']))
        if duplicate is not None:
            raise HTTPException(409, 'This SKU already exists in the branch catalogue')
        product = ProductCatalogItem(id=str(uuid4()), company_id=actor.company_id, branch_id=actor.branch_id, stock=payload.stock, selling_price=payload.price, created_at=now_iso(), **values)
        session.add(product)
        if product.stock:
            record_stock_movement(session, product=product, actor_user_id=actor.id, movement_type='OPENING_STOCK', quantity=float(product.stock), source_reference=product.id)
        enqueue_outbox(session, company_id=actor.company_id, branch_id=actor.branch_id, entity_type='product_catalog_item', entity_id=product.id, operation='CREATE', payload=to_product_payload(product), idempotency_key=f'product-create:{product.id}')
        session.add(AuditLog(id=str(uuid4()), company_id=actor.company_id, branch_id=actor.branch_id, actor_user_id=actor.id, action='inventory_item_created', target_user_id=product.id, created_at=now_iso()))
        session.commit(); session.refresh(product)
        return to_product_payload(product)

@app.patch('/api/products/{sku}')
def update_product(sku: str, payload: ProductPayload, request: Request) -> dict:
    actor = require_actor(request, STOCK_ROLES, payload.branchId, 'inventory')
    values = {
        'sku': payload.sku.strip().upper(), 'barcode': payload.barcode.strip(), 'name': payload.name.strip(),
        'category': payload.category.strip(), 'brand': payload.brand.strip(), 'product_type': payload.productType.strip(),
        'variant': payload.variant.strip(), 'unit': payload.unit.strip() or 'Piece',
        'inventory_class': payload.inventoryClass.strip().upper() or 'FINISHED_GOOD',
        'purchase_cost': payload.purchaseCost, 'reorder_level': payload.reorderLevel, 'reserved_stock': payload.reservedStock,
        'supplier': payload.supplier.strip(), 'dimensions': payload.dimensions.strip(), 'block_type': payload.blockType.strip(),
        'unit_conversion_json': json.dumps(payload.unitConversion or {}), 'production_batch_ref': payload.productionBatchRef.strip(),
        'production_date': payload.productionDate.strip(), 'processing_stage': payload.processingStage.strip(),
        'expected_completion_date': payload.expectedCompletionDate.strip(), 'damaged_quantity': payload.damagedQuantity,
        'inventory_status': payload.inventoryStatus.strip().upper() or 'AVAILABLE',
    }
    if values['inventory_class'] not in {'RAW_MATERIAL', 'WORK_IN_PROGRESS', 'FINISHED_GOOD'}:
        raise HTTPException(422, 'Inventory class must be RAW_MATERIAL, WORK_IN_PROGRESS or FINISHED_GOOD')
    if not values['sku'] or not values['name'] or not values['category']:
        raise HTTPException(422, 'SKU, item name and category are required')
    if payload.price < 0 or payload.purchaseCost < 0 or payload.reorderLevel < 0 or payload.reservedStock < 0 or payload.damagedQuantity < 0:
        raise HTTPException(422, 'Prices and quantities cannot be negative')
    with Session(engine) as session:
        product = session.scalar(select(ProductCatalogItem).where(ProductCatalogItem.company_id == actor.company_id, ProductCatalogItem.branch_id == actor.branch_id, ProductCatalogItem.sku == sku.upper()))
        if product is None:
            raise HTTPException(404, 'Inventory item not found in this branch catalogue')
        duplicate = session.scalar(select(ProductCatalogItem).where(ProductCatalogItem.company_id == actor.company_id, ProductCatalogItem.branch_id == actor.branch_id, ProductCatalogItem.sku == values['sku'], ProductCatalogItem.id != product.id))
        if duplicate is not None:
            raise HTTPException(409, 'This SKU already exists in the branch catalogue')
        for key, value in values.items():
            setattr(product, key, value)
        product.selling_price = payload.price
        enqueue_outbox(session, company_id=actor.company_id, branch_id=actor.branch_id, entity_type='product_catalog_item', entity_id=product.id, operation='UPDATE', payload=to_product_payload(product), idempotency_key=f'product-update:{product.id}:{now_iso()}')
        session.add(AuditLog(id=str(uuid4()), company_id=actor.company_id, branch_id=actor.branch_id, actor_user_id=actor.id, action='inventory_item_updated', target_user_id=product.id, created_at=now_iso()))
        session.commit(); session.refresh(product)
        return to_product_payload(product)

@app.delete('/api/products/{sku}')
def deactivate_product(sku: str, branchId: str, request: Request) -> dict:
    actor = require_actor(request, STOCK_ROLES, branchId, 'inventory')
    with Session(engine) as session:
        product = session.scalar(select(ProductCatalogItem).where(ProductCatalogItem.company_id == actor.company_id, ProductCatalogItem.branch_id == actor.branch_id, ProductCatalogItem.sku == sku.upper()))
        if product is None:
            raise HTTPException(404, 'Inventory item not found in this branch catalogue')
        product.active = False
        session.add(AuditLog(id=str(uuid4()), company_id=actor.company_id, branch_id=actor.branch_id, actor_user_id=actor.id, action='inventory_item_deactivated', target_user_id=product.id, created_at=now_iso()))
        session.commit(); session.refresh(product)
        return to_product_payload(product)

@app.patch('/api/products/{sku}/stock')
def adjust_product_stock(sku: str, payload: StockAdjustmentPayload, request: Request) -> dict:
    actor = require_actor(request, STOCK_ROLES, payload.branchId, 'stock_adjustments')
    if payload.quantity == 0 or not payload.reason.strip():
        raise HTTPException(422, 'Enter a non-zero adjustment and a reason')
    with Session(engine) as session:
        product = session.scalar(select(ProductCatalogItem).where(ProductCatalogItem.company_id == actor.company_id, ProductCatalogItem.branch_id == actor.branch_id, ProductCatalogItem.sku == sku, ProductCatalogItem.active == True))
        if product is None:
            raise HTTPException(404, 'Inventory item not found in this branch catalogue')
        next_stock = float(product.stock) + payload.quantity
        if next_stock < 0:
            raise HTTPException(422, f'Adjustment would make {product.name} stock negative')
        product.stock = next_stock
        record_stock_movement(session, product=product, actor_user_id=actor.id, movement_type='STOCK_ADJUSTMENT', quantity=payload.quantity, source_reference=product.id)
        session.add(AuditLog(id=str(uuid4()), company_id=actor.company_id, branch_id=actor.branch_id, actor_user_id=actor.id, action=f'inventory_stock_adjusted:{payload.quantity:g}:{payload.reason.strip()}', target_user_id=product.id, created_at=now_iso()))
        session.commit(); session.refresh(product)
        return to_product_payload(product)

@app.get('/api/purchases')
def list_purchases(branchId: str, request: Request) -> list[dict]:
    actor = require_actor(request, STOCK_ROLES, branchId, 'purchases')
    with Session(engine) as session:
        rows = session.scalars(select(PurchaseRecordModel).where(PurchaseRecordModel.company_id == actor.company_id, PurchaseRecordModel.branch_id == actor.branch_id).order_by(PurchaseRecordModel.created_at.desc())).all()
        return [to_purchase_payload(row) for row in rows]

CUSTOMER_ROLES = {'BRANCH_MANAGER', 'CASHIER', 'SALES_CASHIER'}

@app.get('/api/customers')
def list_customers(branchId: str, request: Request, search: str = '') -> list[dict]:
    actor = require_actor(request, CUSTOMER_ROLES, branchId, 'customers')
    with Session(engine) as session:
        rows = list(session.scalars(select(Customer).where(Customer.company_id == actor.company_id, Customer.branch_id == actor.branch_id).order_by(Customer.name)).all())
        query = search.strip().lower()
        if query:
            rows = [row for row in rows if query in f'{row.name} {row.phone} {row.email} {row.address}'.lower()]
        return [to_customer_payload(row) for row in rows]

@app.post('/api/customers')
def create_customer(payload: CustomerPayload, request: Request) -> dict:
    actor = require_actor(request, CUSTOMER_ROLES, payload.branchId, 'customers')
    if not payload.name.strip():
        raise HTTPException(422, 'Customer name is required')
    if payload.email.strip() and '@' not in payload.email:
        raise HTTPException(422, 'Customer email must be valid')
    if payload.creditLimit < 0:
        raise HTTPException(422, 'Credit limit cannot be negative')
    with Session(engine) as session:
        customer = Customer(id=str(uuid4()), company_id=actor.company_id, branch_id=actor.branch_id, name=payload.name.strip(), phone=payload.phone.strip(), email=payload.email.strip().lower(), address=payload.address.strip(), customer_type=payload.customerType.strip() or 'Retail', credit_limit=round(payload.creditLimit, 2), active=payload.active, created_at=now_iso(), updated_at=now_iso())
        session.add(customer)
        session.add(AuditLog(id=str(uuid4()), company_id=actor.company_id, branch_id=actor.branch_id, actor_user_id=actor.id, action='customer_created', target_user_id=customer.id, created_at=now_iso()))
        session.commit(); session.refresh(customer)
        return to_customer_payload(customer)

@app.patch('/api/customers/{customer_id}')
def update_customer(customer_id: str, payload: CustomerPayload, request: Request) -> dict:
    actor = require_actor(request, CUSTOMER_ROLES, payload.branchId, 'customers')
    if not payload.name.strip():
        raise HTTPException(422, 'Customer name is required')
    if payload.email.strip() and '@' not in payload.email:
        raise HTTPException(422, 'Customer email must be valid')
    if payload.creditLimit < 0:
        raise HTTPException(422, 'Credit limit cannot be negative')
    with Session(engine) as session:
        customer = session.scalar(select(Customer).where(Customer.id == customer_id, Customer.company_id == actor.company_id, Customer.branch_id == actor.branch_id))
        if customer is None:
            raise HTTPException(404, 'Customer not found in this branch')
        customer.name = payload.name.strip(); customer.phone = payload.phone.strip(); customer.email = payload.email.strip().lower(); customer.address = payload.address.strip(); customer.customer_type = payload.customerType.strip() or 'Retail'; customer.credit_limit = round(payload.creditLimit, 2); customer.active = payload.active; customer.updated_at = now_iso()
        session.add(AuditLog(id=str(uuid4()), company_id=actor.company_id, branch_id=actor.branch_id, actor_user_id=actor.id, action='customer_updated', target_user_id=customer.id, created_at=now_iso()))
        session.commit(); session.refresh(customer)
        return to_customer_payload(customer)

@app.delete('/api/customers/{customer_id}')
def deactivate_customer(customer_id: str, branchId: str, request: Request) -> dict:
    actor = require_actor(request, CUSTOMER_ROLES, branchId, 'customers')
    with Session(engine) as session:
        customer = session.scalar(select(Customer).where(Customer.id == customer_id, Customer.company_id == actor.company_id, Customer.branch_id == actor.branch_id))
        if customer is None:
            raise HTTPException(404, 'Customer not found in this branch')
        customer.active = False; customer.updated_at = now_iso()
        session.add(AuditLog(id=str(uuid4()), company_id=actor.company_id, branch_id=actor.branch_id, actor_user_id=actor.id, action='customer_deactivated', target_user_id=customer.id, created_at=now_iso()))
        session.commit(); session.refresh(customer)
        return to_customer_payload(customer)

@app.post('/api/purchases')
def create_purchase(payload: PurchasePayload, request: Request) -> dict:
    actor = require_actor(request, STOCK_ROLES, payload.branchId, 'purchases')
    if not payload.supplier.strip(): raise HTTPException(422, 'Supplier is required')
    if not payload.purchaseDate.strip(): raise HTTPException(422, 'Purchase date is required')
    if not payload.items: raise HTTPException(422, 'Add at least one item to the purchase')
    if payload.discount < 0: raise HTTPException(422, 'Discount cannot be negative')
    with Session(engine) as session:
        subtotal = Decimal('0')
        items: list[dict] = []
        for item in payload.items:
            if item.quantity <= 0 or item.unitCost < 0: raise HTTPException(422, 'Purchase quantities must be greater than zero and unit costs cannot be negative')
            product = session.scalar(select(ProductCatalogItem).where(ProductCatalogItem.company_id == actor.company_id, ProductCatalogItem.branch_id == actor.branch_id, ProductCatalogItem.sku == item.sku.strip(), ProductCatalogItem.active == True))
            if product is None: raise HTTPException(422, f'{item.sku} is not available in this branch catalogue')
            amount = (Decimal(str(item.quantity)) * Decimal(str(item.unitCost))).quantize(Decimal('0.01'), rounding=ROUND_HALF_UP)
            subtotal += amount
            items.append({'sku': product.sku, 'name': product.name, 'quantity': item.quantity, 'unit': item.unit or product.unit, 'unitCost': item.unitCost, 'amount': float(amount)})
        discount = Decimal(str(payload.discount)).quantize(Decimal('0.01'), rounding=ROUND_HALF_UP)
        if discount > subtotal: raise HTTPException(422, 'Discount cannot exceed the purchase subtotal')
        total = (subtotal - discount).quantize(Decimal('0.01'), rounding=ROUND_HALF_UP)
        branch = session.scalar(select(Branch).where(Branch.company_id == actor.company_id, Branch.id == actor.branch_id))
        purchase_number = f'{branch.code if branch else "BR"}-PUR-{uuid4().hex[:6].upper()}'
        record = PurchaseRecordModel(id=str(uuid4()), company_id=actor.company_id, branch_id=actor.branch_id, actor_user_id=actor.id, purchase_number=purchase_number, supplier=payload.supplier.strip(), purchase_date=payload.purchaseDate.strip(), reference=payload.reference.strip(), payment_type=payload.paymentType.strip(), subtotal=float(subtotal), discount=float(discount), total=float(total), payload_json=json.dumps({'items': items, 'notes': payload.notes.strip()}), created_at=now_iso())
        session.add(record)
        for item in items:
            product = session.scalar(select(ProductCatalogItem).where(ProductCatalogItem.company_id == actor.company_id, ProductCatalogItem.branch_id == actor.branch_id, ProductCatalogItem.sku == item['sku'], ProductCatalogItem.active == True))
            product.stock = float(product.stock) + float(item['quantity'])
            product.purchase_cost = float(item['unitCost'])
            if product.inventory_class != 'RAW_MATERIAL':
                product.inventory_class = product.inventory_class or 'FINISHED_GOOD'
            record_stock_movement(session, product=product, actor_user_id=actor.id, movement_type='PURCHASE_RECEIVING', quantity=float(item['quantity']), source_reference=record.purchase_number)
        enqueue_outbox(session, company_id=actor.company_id, branch_id=actor.branch_id, entity_type='purchase_record', entity_id=record.id, operation='CREATE', payload=to_purchase_payload(record), idempotency_key=f'purchase-create:{record.id}')
        session.add(AuditLog(id=str(uuid4()), company_id=actor.company_id, branch_id=actor.branch_id, actor_user_id=actor.id, action='purchase_created', target_user_id=record.id, created_at=now_iso()))
        session.commit(); session.refresh(record)
        return to_purchase_payload(record)

@app.get('/api/inventory/overview')
def inventory_overview(branchId: str, request: Request) -> dict:
    actor = require_actor(request, BRANCH_ROLES, branchId, 'inventory_view')
    with Session(engine) as session:
        ensure_branch_catalog(session, actor.company_id, actor.branch_id)
        rows = session.scalars(select(ProductCatalogItem).where(ProductCatalogItem.company_id == actor.company_id, ProductCatalogItem.branch_id == actor.branch_id, ProductCatalogItem.active == True)).all()
        movements = session.scalars(select(StockMovementModel).where(StockMovementModel.company_id == actor.company_id, StockMovementModel.branch_id == actor.branch_id).order_by(StockMovementModel.created_at.desc()).limit(8)).all()
        raw = [row for row in rows if row.inventory_class == 'RAW_MATERIAL']
        wip = [row for row in rows if row.inventory_class == 'WORK_IN_PROGRESS']
        finished = [row for row in rows if row.inventory_class == 'FINISHED_GOOD']
        return {
            'rawMaterialStockValue': round(sum(float(row.stock) * float(row.purchase_cost) for row in raw), 2),
            'finishedGoodsStockValue': round(sum(float(row.stock) * float(row.purchase_cost or row.selling_price) for row in finished), 2),
            'workInProgress': [{'sku': row.sku, 'name': row.name, 'quantity': row.stock, 'unit': row.unit} for row in wip],
            'lowStockMaterials': [to_product_payload(row) for row in raw if float(row.stock) <= float(row.reorder_level)],
            'availableFinishedGoods': sum(1 for row in finished if float(row.stock) > 0),
            'reservedFinishedGoods': round(sum(float(row.reserved_stock) for row in finished), 3),
            'recentMovements': [to_stock_movement_payload(row) for row in movements],
        }

@app.get('/api/inventory/movements')
def list_stock_movements(branchId: str, request: Request, sku: str = '', movementType: str = '') -> list[dict]:
    actor = require_actor(request, BRANCH_ROLES, branchId, 'stock_movements_view')
    with Session(engine) as session:
        query = select(StockMovementModel).where(StockMovementModel.company_id == actor.company_id, StockMovementModel.branch_id == actor.branch_id)
        if sku.strip(): query = query.where(StockMovementModel.sku == sku.strip().upper())
        if movementType.strip(): query = query.where(StockMovementModel.movement_type == movementType.strip().upper())
        rows = session.scalars(query.order_by(StockMovementModel.created_at.desc()).limit(500)).all()
        return [to_stock_movement_payload(row) for row in rows]

@app.get('/api/inventory/configurations')
def list_inventory_configurations(branchId: str, request: Request) -> list[dict]:
    actor = require_actor(request, BRANCH_ROLES, branchId, 'inventory_view')
    with Session(engine) as session:
        rows = session.scalars(select(InventoryConfigModel).where(InventoryConfigModel.company_id == actor.company_id, InventoryConfigModel.branch_id == actor.branch_id, InventoryConfigModel.active == True).order_by(InventoryConfigModel.config_type, InventoryConfigModel.name)).all()
        return [to_inventory_config_payload(row) for row in rows]

@app.post('/api/inventory/configurations')
def create_inventory_configuration(payload: InventoryConfigPayload, request: Request) -> dict:
    actor = require_actor(request, STOCK_ROLES, payload.branchId, 'categories_units_manage')
    config_type = payload.configType.strip().upper()
    if config_type not in {'CATEGORY', 'UNIT'}:
        raise HTTPException(422, 'Configuration type must be CATEGORY or UNIT')
    if not payload.name.strip():
        raise HTTPException(422, 'Configuration name is required')
    if payload.conversionFactor <= 0:
        raise HTTPException(422, 'Conversion factor must be greater than zero')
    with Session(engine) as session:
        duplicate = session.scalar(select(InventoryConfigModel).where(InventoryConfigModel.company_id == actor.company_id, InventoryConfigModel.branch_id == actor.branch_id, InventoryConfigModel.config_type == config_type, InventoryConfigModel.name == payload.name.strip(), InventoryConfigModel.active == True))
        if duplicate is not None:
            raise HTTPException(409, 'This inventory configuration already exists')
        config = InventoryConfigModel(id=str(uuid4()), company_id=actor.company_id, branch_id=actor.branch_id, config_type=config_type, name=payload.name.strip(), base_unit=payload.baseUnit.strip(), conversion_factor=payload.conversionFactor, active=True, created_at=now_iso())
        session.add(config)
        enqueue_outbox(session, company_id=actor.company_id, branch_id=actor.branch_id, entity_type='inventory_configuration', entity_id=config.id, operation='CREATE', payload=to_inventory_config_payload(config), idempotency_key=f'inventory-config-create:{config.id}')
        session.add(AuditLog(id=str(uuid4()), company_id=actor.company_id, branch_id=actor.branch_id, actor_user_id=actor.id, action='inventory_configuration_created', target_user_id=config.id, created_at=now_iso()))
        session.commit(); session.refresh(config)
        return to_inventory_config_payload(config)

PRODUCTION_ROLES = {'BRANCH_MANAGER', 'PRODUCTION_MANAGER'}

@app.get('/api/production/formulas')
def list_production_formulas(branchId: str, request: Request, search: str = '', activeOnly: bool = False) -> list[dict]:
    actor = require_actor(request, PRODUCTION_ROLES, branchId, 'formula_view')
    with Session(engine) as session:
        query = select(ProductionFormula).where(ProductionFormula.company_id == actor.company_id, ProductionFormula.branch_id == actor.branch_id)
        if activeOnly:
            query = query.where(ProductionFormula.active == True)
        rows = session.scalars(query.order_by(ProductionFormula.created_at.desc())).all()
        needle = search.strip().lower()
        if needle:
            rows = [row for row in rows if needle in row.name.lower() or needle in row.formula_ref.lower() or needle in row.output_sku.lower()]
        return [to_formula_payload(session, row) for row in rows]

@app.get('/api/production/formulas/{formula_id}')
def get_production_formula(formula_id: str, branchId: str, request: Request) -> dict:
    actor = require_actor(request, PRODUCTION_ROLES, branchId, 'formula_view')
    with Session(engine) as session:
        formula = session.scalar(select(ProductionFormula).where(ProductionFormula.id == formula_id, ProductionFormula.company_id == actor.company_id, ProductionFormula.branch_id == actor.branch_id))
        if formula is None:
            raise HTTPException(404, 'Production formula not found')
        return to_formula_payload(session, formula)

@app.post('/api/production/formulas')
def create_production_formula(payload: ProductionFormulaPayload, request: Request) -> dict:
    actor = require_actor(request, PRODUCTION_ROLES, payload.branchId, 'formula_manage')
    with Session(engine) as session:
        output, items = formula_item_snapshot(session, actor, payload)
        formula_ref = payload.formulaRef.strip().upper() or f'FORM-{uuid4().hex[:8].upper()}'
        duplicate = session.scalar(select(ProductionFormula).where(ProductionFormula.company_id == actor.company_id, ProductionFormula.branch_id == actor.branch_id, ProductionFormula.formula_ref == formula_ref, ProductionFormula.version == payload.version))
        if duplicate is not None:
            raise HTTPException(409, 'This formula reference and version already exists')
        formula = ProductionFormula(id=str(uuid4()), company_id=actor.company_id, branch_id=actor.branch_id, formula_ref=formula_ref, name=payload.name.strip(), output_sku=output.sku, version=payload.version, expected_output=payload.expectedOutput, output_unit=payload.outputUnit.strip() or output.unit, active=payload.active, created_by=actor.id, created_at=now_iso(), updated_at=now_iso())
        session.add(formula)
        session.flush()
        for item in items:
            session.add(ProductionFormulaItem(id=str(uuid4()), company_id=actor.company_id, branch_id=actor.branch_id, formula_id=formula.id, material_sku=item['materialSku'], material_name=item['materialName'], quantity=item['quantity'], unit=item['unit'], conversion_factor=item['conversionFactor'], unit_cost_snapshot=item['unitCostSnapshot']))
        payload_out = to_formula_payload(session, formula)
        enqueue_outbox(session, company_id=actor.company_id, branch_id=actor.branch_id, entity_type='production_formula', entity_id=formula.id, operation='CREATE', payload=payload_out, idempotency_key=f'production-formula-create:{formula.id}')
        session.add(AuditLog(id=str(uuid4()), company_id=actor.company_id, branch_id=actor.branch_id, actor_user_id=actor.id, action='production_formula_created', target_user_id=formula.id, created_at=now_iso()))
        session.commit()
        return payload_out

@app.patch('/api/production/formulas/{formula_id}')
def update_production_formula(formula_id: str, payload: ProductionFormulaPayload, request: Request) -> dict:
    actor = require_actor(request, PRODUCTION_ROLES, payload.branchId, 'formula_manage')
    with Session(engine) as session:
        formula = session.scalar(select(ProductionFormula).where(ProductionFormula.id == formula_id, ProductionFormula.company_id == actor.company_id, ProductionFormula.branch_id == actor.branch_id))
        if formula is None:
            raise HTTPException(404, 'Production formula not found')
        referenced = session.scalar(select(ProductionBatch.id).where(ProductionBatch.formula_id == formula.id, ProductionBatch.status != 'DRAFT'))
        if referenced is not None:
            raise HTTPException(409, 'This formula version is historical and cannot be edited; create a new version')
        output, items = formula_item_snapshot(session, actor, payload)
        duplicate = session.scalar(select(ProductionFormula).where(ProductionFormula.id != formula.id, ProductionFormula.company_id == actor.company_id, ProductionFormula.branch_id == actor.branch_id, ProductionFormula.formula_ref == (payload.formulaRef.strip().upper() or formula.formula_ref), ProductionFormula.version == payload.version))
        if duplicate is not None:
            raise HTTPException(409, 'This formula reference and version already exists')
        formula.formula_ref = payload.formulaRef.strip().upper() or formula.formula_ref
        formula.name = payload.name.strip(); formula.output_sku = output.sku; formula.version = payload.version; formula.expected_output = payload.expectedOutput; formula.output_unit = payload.outputUnit.strip() or output.unit; formula.active = payload.active; formula.updated_at = now_iso()
        session.execute(delete(ProductionFormulaItem).where(ProductionFormulaItem.formula_id == formula.id))
        for item in items:
            session.add(ProductionFormulaItem(id=str(uuid4()), company_id=actor.company_id, branch_id=actor.branch_id, formula_id=formula.id, material_sku=item['materialSku'], material_name=item['materialName'], quantity=item['quantity'], unit=item['unit'], conversion_factor=item['conversionFactor'], unit_cost_snapshot=item['unitCostSnapshot']))
        result = to_formula_payload(session, formula)
        enqueue_outbox(session, company_id=actor.company_id, branch_id=actor.branch_id, entity_type='production_formula', entity_id=formula.id, operation='UPDATE', payload=result, idempotency_key=f'production-formula-update:{formula.id}:{formula.updated_at}')
        session.add(AuditLog(id=str(uuid4()), company_id=actor.company_id, branch_id=actor.branch_id, actor_user_id=actor.id, action='production_formula_updated', target_user_id=formula.id, created_at=now_iso()))
        session.commit()
        return result

@app.post('/api/production/formulas/{formula_id}/version')
def create_production_formula_version(formula_id: str, payload: ProductionFormulaPayload, request: Request) -> dict:
    actor = require_actor(request, PRODUCTION_ROLES, payload.branchId, 'formula_manage')
    with Session(engine) as session:
        source = session.scalar(select(ProductionFormula).where(ProductionFormula.id == formula_id, ProductionFormula.company_id == actor.company_id, ProductionFormula.branch_id == actor.branch_id))
        if source is None:
            raise HTTPException(404, 'Source production formula not found')
    return create_production_formula(payload, request)

@app.post('/api/production/formulas/{formula_id}/duplicate')
def duplicate_production_formula(formula_id: str, payload: ProductionFormulaPayload, request: Request) -> dict:
    actor = require_actor(request, PRODUCTION_ROLES, payload.branchId, 'formula_manage')
    with Session(engine) as session:
        source = session.scalar(select(ProductionFormula).where(ProductionFormula.id == formula_id, ProductionFormula.company_id == actor.company_id, ProductionFormula.branch_id == actor.branch_id))
        if source is None:
            raise HTTPException(404, 'Source production formula not found')
    return create_production_formula(payload, request)

@app.get('/api/production/summary')
def production_summary(branchId: str, request: Request) -> dict:
    actor = require_actor(request, PRODUCTION_ROLES, branchId, 'production_view')
    with Session(engine) as session:
        batches = session.scalars(select(ProductionBatch).where(ProductionBatch.company_id == actor.company_id, ProductionBatch.branch_id == actor.branch_id)).all()
        today = datetime.now(timezone.utc).date().isoformat()
        today_rows = [row for row in batches if row.production_date == today]
        grouped: dict[str, float] = {}
        for row in batches:
            grouped[row.output_sku] = grouped.get(row.output_sku, 0) + float(row.wip_output or 0)
        recent = sorted(batches, key=lambda row: row.created_at, reverse=True)[:8]
        return {'todayProduction': round(sum(float(row.wip_output or 0) for row in today_rows), 3), 'activeBatches': sum(row.status == 'IN_PRODUCTION' for row in batches), 'draftBatches': sum(row.status == 'DRAFT' for row in batches), 'completedBatches': sum(row.status == 'WORK_IN_PROGRESS' for row in batches), 'totalRejected': round(sum(float(row.rejected_output or 0) for row in batches), 3), 'outputByProduct': [{'sku': sku, 'quantity': quantity} for sku, quantity in sorted(grouped.items())], 'recentActivity': [to_production_batch_payload(session, row) for row in recent]}

@app.get('/api/production/batches')
def list_production_batches(branchId: str, request: Request, search: str = '', status: str = '', outputSku: str = '', productionDate: str = '') -> list[dict]:
    actor = require_actor(request, PRODUCTION_ROLES, branchId, 'production_history' if (search or status or outputSku or productionDate) else 'production_view')
    with Session(engine) as session:
        query = select(ProductionBatch).where(ProductionBatch.company_id == actor.company_id, ProductionBatch.branch_id == actor.branch_id)
        if status.strip(): query = query.where(ProductionBatch.status == status.strip().upper())
        if outputSku.strip(): query = query.where(ProductionBatch.output_sku == outputSku.strip().upper())
        if productionDate.strip(): query = query.where(ProductionBatch.production_date == productionDate.strip())
        rows = session.scalars(query.order_by(ProductionBatch.created_at.desc())).all()
        needle = search.strip().lower()
        if needle: rows = [row for row in rows if needle in row.batch_number.lower() or needle in row.output_sku.lower()]
        return [to_production_batch_payload(session, row) for row in rows]

@app.get('/api/production/batches/{batch_id}')
def get_production_batch(batch_id: str, branchId: str, request: Request) -> dict:
    actor = require_actor(request, PRODUCTION_ROLES, branchId, 'production_history')
    with Session(engine) as session:
        batch = session.scalar(select(ProductionBatch).where(ProductionBatch.id == batch_id, ProductionBatch.company_id == actor.company_id, ProductionBatch.branch_id == actor.branch_id))
        if batch is None: raise HTTPException(404, 'Production batch not found')
        return to_production_batch_payload(session, batch)

@app.post('/api/production/batches')
def create_production_batch(payload: ProductionBatchPayload, request: Request) -> dict:
    actor = require_actor(request, PRODUCTION_ROLES, payload.branchId, 'production_create')
    if payload.expectedOutput <= 0 or payload.actualOutput < 0 or payload.rejectedOutput < 0 or payload.rejectedOutput > payload.actualOutput:
        raise HTTPException(422, 'Production quantities are invalid')
    with Session(engine) as session:
        formula = session.scalar(select(ProductionFormula).where(ProductionFormula.id == payload.formulaId, ProductionFormula.company_id == actor.company_id, ProductionFormula.branch_id == actor.branch_id, ProductionFormula.active == True))
        if formula is None: raise HTTPException(422, 'Select an active formula from this branch')
        output = session.scalar(select(ProductCatalogItem).where(ProductCatalogItem.company_id == actor.company_id, ProductCatalogItem.branch_id == actor.branch_id, ProductCatalogItem.sku == payload.outputSku.strip().upper(), ProductCatalogItem.inventory_class == 'FINISHED_GOOD', ProductCatalogItem.active == True))
        if output is None or output.sku != formula.output_sku: raise HTTPException(422, 'Batch output must match the selected formula')
        planned = [{'materialSku': item.material_sku, 'materialName': item.material_name, 'quantity': item.quantity, 'unit': item.unit, 'conversionFactor': item.conversion_factor, 'unitCostSnapshot': item.unit_cost_snapshot} for item in production_formula_items(session, formula.id)]
        batch_id = str(uuid4())
        batch_number = f'{(session.scalar(select(Branch.code).where(Branch.id == actor.branch_id)) or "BR").upper()}-PB-{datetime.now(timezone.utc).strftime("%Y%m%d")}-{uuid4().hex[:6].upper()}'
        batch = ProductionBatch(id=batch_id, company_id=actor.company_id, branch_id=actor.branch_id, batch_number=batch_number, production_date=payload.productionDate.strip(), output_sku=output.sku, formula_id=formula.id, formula_version=formula.version, expected_output=payload.expectedOutput, actual_output=payload.actualOutput, rejected_output=payload.rejectedOutput, wip_output=0, responsible_user_id=actor.id, status='DRAFT', planned_items_json=json.dumps(planned), actual_items_json=json.dumps([item.model_dump() for item in payload.actualItems]), idempotency_key=f'production-batch:{batch_id}', created_at=now_iso())
        session.add(batch)
        result = to_production_batch_payload(session, batch)
        enqueue_outbox(session, company_id=actor.company_id, branch_id=actor.branch_id, entity_type='production_batch', entity_id=batch.id, operation='CREATE', payload=result, idempotency_key=f'production-batch-create:{batch.id}')
        session.add(AuditLog(id=str(uuid4()), company_id=actor.company_id, branch_id=actor.branch_id, actor_user_id=actor.id, action='production_batch_created', target_user_id=batch.id, created_at=now_iso()))
        session.commit()
        return result

@app.patch('/api/production/batches/{batch_id}')
def update_production_batch(batch_id: str, payload: ProductionBatchUpdatePayload, branchId: str, request: Request) -> dict:
    actor = require_actor(request, PRODUCTION_ROLES, branchId, 'production_edit')
    with Session(engine) as session:
        batch = session.scalar(select(ProductionBatch).where(ProductionBatch.id == batch_id, ProductionBatch.company_id == actor.company_id, ProductionBatch.branch_id == actor.branch_id))
        if batch is None: raise HTTPException(404, 'Production batch not found')
        if batch.status != 'DRAFT': raise HTTPException(409, 'Only draft production batches can be edited')
        if payload.expectedOutput is not None: batch.expected_output = payload.expectedOutput
        if payload.actualOutput is not None: batch.actual_output = payload.actualOutput
        if payload.rejectedOutput is not None: batch.rejected_output = payload.rejectedOutput
        if batch.expected_output <= 0 or batch.actual_output < 0 or batch.rejected_output < 0 or batch.rejected_output > batch.actual_output: raise HTTPException(422, 'Production quantities are invalid')
        if payload.productionDate is not None: batch.production_date = payload.productionDate.strip()
        if payload.actualItems is not None: batch.actual_items_json = json.dumps([item.model_dump() for item in payload.actualItems])
        result = to_production_batch_payload(session, batch)
        enqueue_outbox(session, company_id=actor.company_id, branch_id=actor.branch_id, entity_type='production_batch', entity_id=batch.id, operation='UPDATE', payload=result, idempotency_key=f'production-batch-update:{batch.id}:{batch.created_at}:{batch.actual_output}:{batch.rejected_output}')
        session.commit()
        return result

@app.post('/api/production/batches/{batch_id}/start')
def start_production_batch(batch_id: str, branchId: str, request: Request) -> dict:
    actor = require_actor(request, PRODUCTION_ROLES, branchId, 'production_edit')
    with Session(engine) as session:
        batch = session.scalar(select(ProductionBatch).where(ProductionBatch.id == batch_id, ProductionBatch.company_id == actor.company_id, ProductionBatch.branch_id == actor.branch_id))
        if batch is None: raise HTTPException(404, 'Production batch not found')
        if batch.status == 'IN_PRODUCTION': return to_production_batch_payload(session, batch)
        if batch.status != 'DRAFT': raise HTTPException(409, 'Only draft production batches can be started')
        batch.status = 'IN_PRODUCTION'
        result = to_production_batch_payload(session, batch)
        enqueue_outbox(session, company_id=actor.company_id, branch_id=actor.branch_id, entity_type='production_batch', entity_id=batch.id, operation='START', payload=result, idempotency_key=f'production-batch-start:{batch.id}')
        session.add(AuditLog(id=str(uuid4()), company_id=actor.company_id, branch_id=actor.branch_id, actor_user_id=actor.id, action='production_batch_started', target_user_id=batch.id, created_at=now_iso()))
        session.commit()
        return result

@app.post('/api/production/batches/{batch_id}/confirm')
def confirm_production_batch(batch_id: str, branchId: str, request: Request) -> dict:
    actor = require_actor(request, PRODUCTION_ROLES, branchId, 'production_confirm')
    with Session(engine) as session:
        batch = session.scalar(select(ProductionBatch).where(ProductionBatch.id == batch_id, ProductionBatch.company_id == actor.company_id, ProductionBatch.branch_id == actor.branch_id))
        if batch is None: raise HTTPException(404, 'Production batch not found')
        if batch.status in {'WORK_IN_PROGRESS', 'PRODUCTION_CONFIRMED'}: return to_production_batch_payload(session, batch)
        if batch.status not in {'DRAFT', 'IN_PRODUCTION'}: raise HTTPException(409, 'This production batch cannot be confirmed')
        formula = session.scalar(select(ProductionFormula).where(ProductionFormula.id == batch.formula_id, ProductionFormula.company_id == actor.company_id, ProductionFormula.branch_id == actor.branch_id))
        if formula is None: raise HTTPException(422, 'The formula version for this batch no longer exists')
        if batch.actual_output <= 0 or batch.rejected_output < 0 or batch.rejected_output > batch.actual_output: raise HTTPException(422, 'Actual and rejected production quantities are invalid')
        try: actual_items = json.loads(batch.actual_items_json or '[]')
        except json.JSONDecodeError: actual_items = []
        if not actual_items: actual_items = [{'materialSku': item.material_sku, 'quantity': item.quantity, 'unit': item.unit} for item in production_formula_items(session, formula.id)]
        formula_items = {item.material_sku: item for item in production_formula_items(session, formula.id)}
        if {str(item.get('materialSku', '')).strip().upper() for item in actual_items} != set(formula_items): raise HTTPException(422, 'Actual material consumption must match the selected formula materials')
        usages: list[dict] = []
        for item in actual_items:
            sku = str(item.get('materialSku', '')).strip().upper(); quantity = float(item.get('quantity', 0) or 0); unit = str(item.get('unit', '')).strip()
            if quantity <= 0: raise HTTPException(422, f'Material {sku} consumption must be greater than zero')
            formula_item = formula_items[sku]
            material = session.scalar(select(ProductCatalogItem).where(ProductCatalogItem.company_id == actor.company_id, ProductCatalogItem.branch_id == actor.branch_id, ProductCatalogItem.sku == sku, ProductCatalogItem.active == True, ProductCatalogItem.inventory_class == 'RAW_MATERIAL'))
            if material is None: raise HTTPException(422, f'Material {sku} is no longer an active raw material in this branch')
            conversion = float(formula_item.conversion_factor) if unit.lower() == formula_item.unit.lower() else production_unit_conversion(session, actor.company_id, actor.branch_id, unit, material.unit)
            stock_quantity = quantity * conversion
            if stock_quantity > float(material.stock): raise HTTPException(409, f'Insufficient {material.name}: required {stock_quantity:g} {material.unit}, available {material.stock:g}')
            usages.append({'sku': sku, 'quantity': quantity, 'unit': unit, 'conversion': conversion, 'stockQuantity': stock_quantity, 'unitCost': float(material.purchase_cost or 0), 'totalCost': round(stock_quantity * float(material.purchase_cost or 0), 2), 'product': material})
        output = session.scalar(select(ProductCatalogItem).where(ProductCatalogItem.company_id == actor.company_id, ProductCatalogItem.branch_id == actor.branch_id, ProductCatalogItem.sku == batch.output_sku, ProductCatalogItem.inventory_class == 'FINISHED_GOOD', ProductCatalogItem.active == True))
        if output is None: raise HTTPException(422, 'Batch output product is no longer available')
        wip_quantity = float(batch.actual_output) - float(batch.rejected_output)
        wip_sku = f'WIP-{batch.batch_number}-{output.sku}'[:60]
        wip = session.scalar(select(ProductCatalogItem).where(ProductCatalogItem.company_id == actor.company_id, ProductCatalogItem.branch_id == actor.branch_id, ProductCatalogItem.sku == wip_sku))
        if wip is None:
            wip = ProductCatalogItem(id=str(uuid4()), company_id=actor.company_id, branch_id=actor.branch_id, sku=wip_sku, barcode='', name=f'{output.name} â€” WIP {batch.batch_number}', category=output.category, brand=output.brand, product_type=output.product_type, variant=output.variant, unit=output.unit, stock=0, selling_price=0, inventory_class='WORK_IN_PROGRESS', purchase_cost=round(sum(item['totalCost'] for item in usages) / wip_quantity, 4) if wip_quantity else 0, reorder_level=0, reserved_stock=0, supplier=output.supplier, dimensions=output.dimensions, block_type=output.block_type, production_batch_ref=batch.batch_number, production_date=batch.production_date, processing_stage='Awaiting Curing', expected_completion_date='', damaged_quantity=batch.rejected_output, inventory_status='WIP', active=True, created_at=now_iso())
            session.add(wip); session.flush()
        for item in usages:
            material = item['product']; material.stock = float(material.stock) - item['stockQuantity']; record_stock_movement(session, product=material, actor_user_id=actor.id, movement_type='PRODUCTION_MATERIAL_CONSUMPTION', quantity=-item['stockQuantity'], source_reference=batch.batch_number)
            session.add(ProductionMaterialUsage(id=str(uuid4()), company_id=actor.company_id, branch_id=actor.branch_id, batch_id=batch.id, material_sku=item['sku'], quantity=item['quantity'], unit=item['unit'], applied_conversion=item['conversion'], stock_quantity=item['stockQuantity'], unit_cost=item['unitCost'], total_cost=item['totalCost'], created_at=now_iso()))
        wip.stock = float(wip.stock) + wip_quantity; wip.damaged_quantity = float(batch.rejected_output); wip.processing_stage = 'Awaiting Curing'; wip.inventory_status = 'WIP'
        if wip_quantity > 0: record_stock_movement(session, product=wip, actor_user_id=actor.id, movement_type='PRODUCTION_OUTPUT_WIP', quantity=wip_quantity, source_reference=batch.batch_number)
        session.add(ProductionOutput(id=str(uuid4()), company_id=actor.company_id, branch_id=actor.branch_id, batch_id=batch.id, output_sku=wip.sku, quantity=wip_quantity, unit=wip.unit, output_status='WORK_IN_PROGRESS', created_at=now_iso()))
        if batch.rejected_output > 0:
            session.add(ProductionWastage(id=str(uuid4()), company_id=actor.company_id, branch_id=actor.branch_id, batch_id=batch.id, output_sku=output.sku, quantity=batch.rejected_output, unit=output.unit, reason='Production rejection', responsible_user_id=actor.id, created_at=now_iso()))
        batch.wip_output = wip_quantity; batch.status = 'WORK_IN_PROGRESS'; batch.confirmed_at = now_iso(); batch.responsible_user_id = actor.id
        result = to_production_batch_payload(session, batch)
        enqueue_outbox(session, company_id=actor.company_id, branch_id=actor.branch_id, entity_type='production_batch', entity_id=batch.id, operation='CONFIRM', payload=result, idempotency_key=f'production-batch-confirm:{batch.id}')
        session.add(AuditLog(id=str(uuid4()), company_id=actor.company_id, branch_id=actor.branch_id, actor_user_id=actor.id, action='production_batch_confirmed', target_user_id=batch.id, created_at=now_iso()))
        session.commit()
        return result

@app.post('/api/production/batches/{batch_id}/reverse')
def reverse_production_batch(batch_id: str, payload: ProductionReversalPayload, branchId: str, request: Request) -> dict:
    actor = require_actor(request, PRODUCTION_ROLES, branchId, 'production_confirm')
    if not payload.reason.strip(): raise HTTPException(422, 'A reversal reason is required')
    with Session(engine) as session:
        batch = session.scalar(select(ProductionBatch).where(ProductionBatch.id == batch_id, ProductionBatch.company_id == actor.company_id, ProductionBatch.branch_id == actor.branch_id))
        if batch is None: raise HTTPException(404, 'Production batch not found')
        if batch.status == 'REVERSED': return to_production_batch_payload(session, batch)
        if batch.status != 'WORK_IN_PROGRESS': raise HTTPException(409, 'Only a confirmed work-in-progress batch can be reversed')
        outputs = session.scalars(select(ProductionOutput).where(ProductionOutput.batch_id == batch.id, ProductionOutput.output_status == 'WORK_IN_PROGRESS')).all()
        for output_row in outputs:
            wip = session.scalar(select(ProductCatalogItem).where(ProductCatalogItem.company_id == actor.company_id, ProductCatalogItem.branch_id == actor.branch_id, ProductCatalogItem.sku == output_row.output_sku))
            if wip is None or float(wip.stock) < float(output_row.quantity): raise HTTPException(409, 'This batch has dependent WIP movements and cannot be safely reversed')
        usages = session.scalars(select(ProductionMaterialUsage).where(ProductionMaterialUsage.batch_id == batch.id)).all()
        for usage in usages:
            material = session.scalar(select(ProductCatalogItem).where(ProductCatalogItem.company_id == actor.company_id, ProductCatalogItem.branch_id == actor.branch_id, ProductCatalogItem.sku == usage.material_sku, ProductCatalogItem.inventory_class == 'RAW_MATERIAL'))
            if material is None: raise HTTPException(409, f'Raw material {usage.material_sku} no longer exists in this branch')
            material.stock = float(material.stock) + float(usage.stock_quantity); record_stock_movement(session, product=material, actor_user_id=actor.id, movement_type='PRODUCTION_REVERSAL_INPUT', quantity=float(usage.stock_quantity), source_reference=batch.batch_number)
        for output_row in outputs:
            wip = session.scalar(select(ProductCatalogItem).where(ProductCatalogItem.company_id == actor.company_id, ProductCatalogItem.branch_id == actor.branch_id, ProductCatalogItem.sku == output_row.output_sku))
            wip.stock = float(wip.stock) - float(output_row.quantity); record_stock_movement(session, product=wip, actor_user_id=actor.id, movement_type='PRODUCTION_REVERSAL_OUTPUT', quantity=-float(output_row.quantity), source_reference=batch.batch_number); output_row.output_status = 'REVERSED'
        batch.status = 'REVERSED'; batch.reversed_at = now_iso()
        result = to_production_batch_payload(session, batch)
        enqueue_outbox(session, company_id=actor.company_id, branch_id=actor.branch_id, entity_type='production_batch', entity_id=batch.id, operation='REVERSE', payload={**result, 'reason': payload.reason.strip()}, idempotency_key=f'production-batch-reverse:{batch.id}')
        session.add(AuditLog(id=str(uuid4()), company_id=actor.company_id, branch_id=actor.branch_id, actor_user_id=actor.id, action=f'production_batch_reversed:{payload.reason.strip()}', target_user_id=batch.id, created_at=now_iso()))
        session.commit()
        return result

@app.get('/api/sales')
def list_sales(branchId: str, request: Request) -> list[dict]:
    actor = require_any_permission(request, BRANCH_ROLES, branchId, {'sales', 'quotations', 'invoices'})
    with Session(engine) as session:
        rows = session.scalars(select(SaleRecordModel).where(SaleRecordModel.company_id == actor.company_id, SaleRecordModel.branch_id == actor.branch_id).order_by(SaleRecordModel.created_at.desc())).all()
        return [to_sale_payload(row) for row in rows]

@app.post('/api/sales')
def create_sale(payload: SalePayload, request: Request) -> dict:
    document_type = payload.documentType.upper()
    action_by_type = {'SALE': 'sales', 'QUOTATION': 'quotations', 'INVOICE': 'invoices'}
    if document_type not in action_by_type:
        raise HTTPException(422, 'Document type must be SALE, QUOTATION or INVOICE')
    actor = require_actor(request, BRANCH_ROLES, payload.branchId, action_by_type[document_type])
    if not payload.items:
        raise HTTPException(422, 'Add at least one item before saving')
    if not payload.customerName.strip():
        raise HTTPException(422, 'Customer is required')
    if payload.vatPercent < 0 or payload.vatPercent > 100:
        raise HTTPException(422, 'VAT must be between 0 and 100 percent')
    line_items: list[dict] = []
    subtotal = Decimal('0')
    undiscounted = Decimal('0')
    with Session(engine) as session:
        ensure_branch_catalog(session, actor.company_id, actor.branch_id)
        catalog = {row.sku: row for row in session.scalars(select(ProductCatalogItem).where(ProductCatalogItem.company_id == actor.company_id, ProductCatalogItem.branch_id == actor.branch_id, ProductCatalogItem.active == True, ProductCatalogItem.inventory_class == 'FINISHED_GOOD')).all()}
    for item in payload.items:
        product = catalog.get(item.sku.strip())
        if product is None:
            raise HTTPException(422, f'Product {item.sku} is not available in this branch catalogue')
        if item.quantity <= 0: raise HTTPException(422, f'{item.name or item.sku} quantity must be greater than zero')
        if item.quantity > product.stock: raise HTTPException(422, f'{product.name} has only {product.stock:g} {product.unit.lower()}(s) available')
        if item.discountPercent < 0 or item.discountPercent > 100: raise HTTPException(422, f'{item.name or item.sku} discount must be between 0 and 100 percent')
        unit_price = Decimal(str(product.selling_price))
        base = Decimal(str(item.quantity)) * unit_price
        amount = (base * (Decimal('1') - Decimal(str(item.discountPercent)) / Decimal('100'))).quantize(Decimal('0.01'), rounding=ROUND_HALF_UP)
        undiscounted += base
        subtotal += amount
        line_items.append({'sku': product.sku, 'name': product.name, 'quantity': item.quantity, 'unit': product.unit, 'unitPrice': round(product.selling_price, 2), 'discountPercent': item.discountPercent, 'amount': float(amount), 'brand': product.brand, 'productType': product.product_type, 'variant': product.variant})
    discount = (undiscounted - subtotal).quantize(Decimal('0.01'), rounding=ROUND_HALF_UP)
    tax = (subtotal * Decimal(str(payload.vatPercent)) / Decimal('100')).quantize(Decimal('0.01'), rounding=ROUND_HALF_UP)
    total = (subtotal + tax).quantize(Decimal('0.01'), rounding=ROUND_HALF_UP)
    with Session(engine) as session:
        branch = session.scalar(select(Branch).where(Branch.company_id == actor.company_id, Branch.id == actor.branch_id))
        company = session.scalar(select(Company).where(Company.id == actor.company_id))
        try:
            document_templates = json.loads(company.document_templates_json or '{}') if company else {}
        except json.JSONDecodeError:
            document_templates = {}
        invoice_template = template_for_document(document_templates, document_type)
        template_meta = {'templateId': invoice_template.get('templateId', 'invoice-classic-default'), 'templateName': invoice_template.get('templateName', 'Classic Invoice'), 'templateVersion': int(invoice_template.get('version', 1) or 1)}
        sale_id = str(uuid4())
        prefix = {'SALE': 'SAL', 'QUOTATION': 'QT', 'INVOICE': 'INV'}[document_type]
        sale_number = f'{branch.code if branch else "BR"}-{prefix}-{uuid4().hex[:6].upper()}'
        record = SaleRecordModel(id=sale_id, company_id=actor.company_id, branch_id=actor.branch_id, actor_user_id=actor.id, sale_number=sale_number, document_type=document_type, customer_name=payload.customerName.strip(), status='DRAFT' if document_type == 'QUOTATION' else 'PENDING_PAYMENT', subtotal=float(subtotal), discount=float(discount), tax=float(tax), total=float(total), amount_paid=0, payment_status='UNPAID', fulfilment_status='AWAITING_PAYMENT', payload_json=json.dumps({'items': line_items, 'vatPercent': payload.vatPercent, 'notes': payload.notes.strip(), 'template': invoice_template, **template_meta}), created_at=now_iso())
        session.add(record)
        session.add(AuditLog(id=str(uuid4()), company_id=actor.company_id, branch_id=actor.branch_id, actor_user_id=actor.id, action=f'{document_type.lower()}_created', target_user_id=sale_id, created_at=now_iso()))
        session.commit(); session.refresh(record)
        return to_sale_payload(record)

@app.get('/api/cashier/invoices')
def cashier_invoices(branchId: str, request: Request, search: str = '') -> list[dict]:
    actor = require_any_permission(request, BRANCH_ROLES, branchId, {'invoice_view', 'invoices'})
    with Session(engine) as session:
        rows = session.scalars(select(SaleRecordModel).where(SaleRecordModel.company_id == actor.company_id, SaleRecordModel.branch_id == actor.branch_id, SaleRecordModel.document_type == 'INVOICE').order_by(SaleRecordModel.created_at.desc())).all()
        query = search.strip().lower()
        if query:
            rows = [row for row in rows if query in row.sale_number.lower() or query in row.customer_name.lower()]
        actor_ids = {row.actor_user_id for row in rows if row.actor_user_id}
        names = {user.id: user.full_name for user in session.scalars(select(UserAccount).where(UserAccount.company_id == actor.company_id, UserAccount.id.in_(actor_ids))).all()}
        return [to_sale_payload(row, names.get(row.actor_user_id, row.actor_user_id)) for row in rows]

@app.get('/api/payments/history')
def payment_history(branchId: str, request: Request) -> list[dict]:
    actor = require_actor(request, BRANCH_ROLES, branchId, 'payments')
    with Session(engine) as session:
        payments = session.scalars(select(PaymentRecordModel).where(PaymentRecordModel.company_id == actor.company_id, PaymentRecordModel.branch_id == actor.branch_id).order_by(PaymentRecordModel.created_at.desc())).all()
        sale_ids = {row.sale_id for row in payments}
        sales = {sale.id: sale for sale in session.scalars(select(SaleRecordModel).where(SaleRecordModel.company_id == actor.company_id, SaleRecordModel.branch_id == actor.branch_id, SaleRecordModel.id.in_(sale_ids))).all()}
        cashier_ids = {row.cashier_user_id for row in payments}
        cashiers = {user.id: user.full_name for user in session.scalars(select(UserAccount).where(UserAccount.company_id == actor.company_id, UserAccount.id.in_(cashier_ids))).all()}
        return [dict(to_payment_payload(row), invoiceNumber=sales[row.sale_id].sale_number if row.sale_id in sales else '', customerName=sales[row.sale_id].customer_name if row.sale_id in sales else '', cashierName=cashiers.get(row.cashier_user_id, 'Unknown cashier'), paymentStatus=sales[row.sale_id].payment_status if row.sale_id in sales else '', invoiceCreatedAt=sales[row.sale_id].created_at if row.sale_id in sales else '') for row in payments]

def report_actor(request: Request, branch_id: str) -> UserAccount:
    actor = require_any_permission(
        request,
        BRANCH_ROLES,
        branch_id,
        {'financial_reports', 'payment_reports'},
    )
    # Cashiers may review their own payment report only. Branch managers retain
    # branch-wide reporting; the restriction is enforced here, not in the UI.
    return actor

def report_date_bounds(start_date: str, end_date: str) -> tuple[str, str]:
    start = start_date.strip() or datetime.now(timezone.utc).date().isoformat()
    end = end_date.strip() or start
    try:
        datetime.fromisoformat(start)
        datetime.fromisoformat(end)
    except ValueError as exc:
        raise HTTPException(422, 'Dates must use YYYY-MM-DD format') from exc
    if end < start:
        raise HTTPException(422, 'End date cannot be before start date')
    return f'{start}T00:00:00', f'{end}T23:59:59.999999'

@app.get('/api/reports/cashier-summary')
def cashier_report_summary(
    branchId: str,
    request: Request,
    startDate: str = '',
    endDate: str = '',
    cashierUserId: str = '',
    paymentMethod: str = '',
) -> dict:
    actor = report_actor(request, branchId)
    start, end = report_date_bounds(startDate, endDate)
    with Session(engine) as session:
        branch = session.scalar(select(Branch).where(Branch.id == actor.branch_id, Branch.company_id == actor.company_id))
        if branch is None:
            raise HTTPException(404, 'Branch not found')
        selected_cashier = cashierUserId.strip()
        if actor.role == 'CASHIER' and 'financial_reports' not in permissions_for(actor, branch):
            selected_cashier = actor.id
        query = select(PaymentRecordModel).where(
            PaymentRecordModel.company_id == actor.company_id,
            PaymentRecordModel.branch_id == actor.branch_id,
            PaymentRecordModel.created_at >= start,
            PaymentRecordModel.created_at <= end,
        ).order_by(PaymentRecordModel.created_at.desc())
        payments = list(session.scalars(query).all())
        if selected_cashier:
            payments = [row for row in payments if row.cashier_user_id == selected_cashier]
        method = paymentMethod.strip().upper().replace(' ', '_')
        if method and method != 'ALL':
            payments = [row for row in payments if row.method == method]
        user_ids = {row.cashier_user_id for row in payments}
        users = {
            user.id: user.full_name
            for user in session.scalars(select(UserAccount).where(UserAccount.company_id == actor.company_id, UserAccount.id.in_(user_ids))).all()
        }
        grouped: dict[str, dict] = {}
        for row in payments:
            day = row.created_at[:10]
            key = f'{day}:{row.cashier_user_id}'
            current = grouped.setdefault(key, {
                'date': day,
                'cashierId': row.cashier_user_id,
                'cashierName': users.get(row.cashier_user_id, 'Unknown cashier'),
                'transactions': 0,
                'salesAmount': 0,
                'paymentMethods': [],
            })
            current['transactions'] += 1
            current['salesAmount'] = round(current['salesAmount'] + float(row.amount), 2)
            if row.method not in current['paymentMethods']:
                current['paymentMethods'].append(row.method)
        cash_total = round(sum(float(row.amount) for row in payments if row.method == 'CASH'), 2)
        electronic_total = round(sum(float(row.amount) for row in payments if row.method in {'MOBILE_MONEY', 'BANK_TRANSFER', 'CARD'}), 2)
        return {
            'branchId': actor.branch_id,
            'startDate': start[:10],
            'endDate': end[:10],
            'totalTransactions': len(payments),
            'totalPaid': round(sum(float(row.amount) for row in payments), 2),
            'cashTotal': cash_total,
            'electronicTotal': electronic_total,
            'rows': sorted(grouped.values(), key=lambda row: (row['date'], row['cashierName']), reverse=True),
        }

@app.get('/api/reports/cashier-transactions')
def cashier_report_transactions(
    branchId: str,
    request: Request,
    date: str,
    cashierUserId: str = '',
    startTime: str = '',
    endTime: str = '',
    paymentMethod: str = '',
) -> dict:
    actor = report_actor(request, branchId)
    start, end = report_date_bounds(date, date)
    with Session(engine) as session:
        branch = session.scalar(select(Branch).where(Branch.id == actor.branch_id, Branch.company_id == actor.company_id))
        selected_cashier = cashierUserId.strip()
        if actor.role == 'CASHIER' and branch and 'financial_reports' not in permissions_for(actor, branch):
            selected_cashier = actor.id
        payments = list(session.scalars(select(PaymentRecordModel).where(
            PaymentRecordModel.company_id == actor.company_id,
            PaymentRecordModel.branch_id == actor.branch_id,
            PaymentRecordModel.created_at >= start,
            PaymentRecordModel.created_at <= end,
        ).order_by(PaymentRecordModel.created_at.asc())).all())
        if selected_cashier:
            payments = [row for row in payments if row.cashier_user_id == selected_cashier]
        method = paymentMethod.strip().upper().replace(' ', '_')
        if method and method != 'ALL':
            payments = [row for row in payments if row.method == method]
        if startTime:
            payments = [row for row in payments if row.created_at[11:16] >= startTime]
        if endTime:
            payments = [row for row in payments if row.created_at[11:16] <= endTime]
        user_ids = {row.cashier_user_id for row in payments}
        users = {user.id: user.full_name for user in session.scalars(select(UserAccount).where(UserAccount.company_id == actor.company_id, UserAccount.id.in_(user_ids))).all()}
        sale_ids = {row.sale_id for row in payments}
        sales = {sale.id: sale for sale in session.scalars(select(SaleRecordModel).where(SaleRecordModel.company_id == actor.company_id, SaleRecordModel.branch_id == actor.branch_id, SaleRecordModel.id.in_(sale_ids))).all()}
        rows = []
        for index, payment in enumerate(payments, start=1):
            sale = sales.get(payment.sale_id)
            rows.append({
                'id': payment.id,
                'transactionNumber': payment.receipt_number or (sale.sale_number if sale else f'TXN-{index:04d}'),
                'time': payment.created_at[11:16],
                'date': payment.created_at[:10],
                'cashierId': payment.cashier_user_id,
                'cashierName': users.get(payment.cashier_user_id, 'Unknown cashier'),
                'saleId': payment.sale_id,
                'customerName': sale.customer_name if sale else 'Unknown customer',
                'items': len((json.loads(sale.payload_json or '{}').get('items', []) if sale else [])),
                'totalAmount': float(payment.amount),
                'paymentMethod': payment.method,
                'verificationStatus': payment.verification_status,
            })
        return {'date': date, 'transactions': rows, 'totalTransactions': len(rows), 'totalPaid': round(sum(row['totalAmount'] for row in rows), 2)}

@app.get('/api/reports/transactions/{payment_id}')
def cashier_transaction_details(payment_id: str, branchId: str, request: Request) -> dict:
    actor = report_actor(request, branchId)
    with Session(engine) as session:
        payment = session.scalar(select(PaymentRecordModel).where(PaymentRecordModel.id == payment_id, PaymentRecordModel.company_id == actor.company_id, PaymentRecordModel.branch_id == actor.branch_id))
        if payment is None:
            raise HTTPException(404, 'Transaction not found in this branch')
        branch = session.scalar(select(Branch).where(Branch.id == actor.branch_id, Branch.company_id == actor.company_id))
        if actor.role == 'CASHIER' and branch and 'financial_reports' not in permissions_for(actor, branch) and payment.cashier_user_id != actor.id:
            raise HTTPException(403, 'Cashiers may only view their own transactions')
        sale = session.scalar(select(SaleRecordModel).where(SaleRecordModel.id == payment.sale_id, SaleRecordModel.company_id == actor.company_id, SaleRecordModel.branch_id == actor.branch_id))
        cashier = session.get(UserAccount, payment.cashier_user_id)
        if sale is None:
            raise HTTPException(404, 'Invoice for this transaction was not found')
        return {
            'payment': to_payment_payload(payment),
            'invoice': to_sale_payload(sale),
            'cashierName': cashier.full_name if cashier else 'Unknown cashier',
            'transactionNumber': payment.receipt_number or sale.sale_number,
        }

@app.post('/api/payments')
def record_payment(payload: PaymentPayload, request: Request) -> dict:
    actor = require_actor(request, BRANCH_ROLES, payload.branchId, 'payments')
    method = payload.method.strip().upper().replace(' ', '_')
    if method not in {'CASH', 'MOBILE_MONEY', 'BANK_TRANSFER', 'CARD'}:
        raise HTTPException(422, 'Payment method must be CASH, MOBILE_MONEY, BANK_TRANSFER or CARD')
    if payload.amount <= 0:
        raise HTTPException(422, 'Payment amount must be greater than zero')
    if method != 'CASH' and not payload.reference.strip():
        raise HTTPException(422, 'Electronic payments require a transaction reference')
    with Session(engine) as session:
        if payload.idempotencyKey.strip():
            existing = session.scalar(select(PaymentRecordModel).where(PaymentRecordModel.company_id == actor.company_id, PaymentRecordModel.branch_id == actor.branch_id, PaymentRecordModel.idempotency_key == payload.idempotencyKey.strip()))
            if existing is not None:
                sale = session.get(SaleRecordModel, existing.sale_id)
                receipt = session.scalar(select(ReceiptRecordModel).where(ReceiptRecordModel.payment_id == existing.id))
                return {'payment': to_payment_payload(existing), 'invoice': to_sale_payload(sale), 'receipt': to_receipt_payload(receipt) if receipt else None}
        sale = session.scalar(select(SaleRecordModel).where(SaleRecordModel.id == payload.saleId, SaleRecordModel.company_id == actor.company_id, SaleRecordModel.branch_id == actor.branch_id, SaleRecordModel.document_type == 'INVOICE'))
        if sale is None:
            raise HTTPException(404, 'Invoice not found in this branch')
        amount = Decimal(str(payload.amount)).quantize(Decimal('0.01'), rounding=ROUND_HALF_UP)
        current_paid = Decimal(str(sale.amount_paid or 0))
        if current_paid >= Decimal(str(sale.total)):
            raise HTTPException(409, 'This invoice is already fully paid')
        if current_paid + amount > Decimal(str(sale.total)):
            raise HTTPException(422, 'Payment amount cannot exceed the outstanding balance')
        verified = method == 'CASH'
        payment_id = str(uuid4())
        receipt_number = ''
        if verified:
            branch = session.scalar(select(Branch).where(Branch.company_id == actor.company_id, Branch.id == actor.branch_id))
            receipt_number = f'{branch.code if branch else "BR"}-RCP-{uuid4().hex[:6].upper()}'
        payment = PaymentRecordModel(id=payment_id, company_id=actor.company_id, branch_id=actor.branch_id, sale_id=sale.id, cashier_user_id=actor.id, amount=float(amount), method=method, reference=payload.reference.strip(), verification_status='VERIFIED' if verified else 'PENDING_VERIFICATION', evidence_note=payload.evidenceNote.strip(), receipt_number=receipt_number, idempotency_key=payload.idempotencyKey.strip(), created_at=now_iso())
        session.add(payment)
        receipt = None
        if verified:
            sale.amount_paid = float(current_paid + amount)
            sale.payment_status = 'PAID' if sale.amount_paid >= sale.total else 'PARTIALLY_PAID'
            sale.fulfilment_status = 'AWAITING_RELEASE' if sale.payment_status == 'PAID' else 'AWAITING_PAYMENT'
            receipt = ReceiptRecordModel(id=str(uuid4()), company_id=actor.company_id, branch_id=actor.branch_id, sale_id=sale.id, payment_id=payment.id, receipt_number=receipt_number, amount=float(amount), created_at=now_iso())
            session.add(receipt)
        session.add(AuditLog(id=str(uuid4()), company_id=actor.company_id, branch_id=actor.branch_id, actor_user_id=actor.id, action='payment_recorded' if verified else 'payment_pending_verification', target_user_id=sale.id, created_at=now_iso()))
        session.commit(); session.refresh(payment); session.refresh(sale)
        return {'payment': to_payment_payload(payment), 'invoice': to_sale_payload(sale), 'receipt': to_receipt_payload(receipt) if receipt else None}

@app.post('/api/payments/{payment_id}/verify')
def verify_payment(payment_id: str, payload: PaymentVerificationPayload, request: Request) -> dict:
    actor = require_actor(request, BRANCH_ROLES, request.headers.get('x-branch-id', ''), 'payments')
    if not payload.evidenceNote.strip():
        raise HTTPException(422, 'Verification evidence is required for manual electronic confirmation')
    with Session(engine) as session:
        payment = session.scalar(select(PaymentRecordModel).where(PaymentRecordModel.id == payment_id, PaymentRecordModel.company_id == actor.company_id, PaymentRecordModel.branch_id == actor.branch_id))
        if payment is None:
            raise HTTPException(404, 'Payment transaction not found')
        if payment.verification_status != 'PENDING_VERIFICATION':
            raise HTTPException(409, 'This payment has already been verified or rejected')
        sale = session.get(SaleRecordModel, payment.sale_id)
        amount = Decimal(str(payment.amount)).quantize(Decimal('0.01'), rounding=ROUND_HALF_UP)
        current_paid = Decimal(str(sale.amount_paid or 0))
        if current_paid + amount > Decimal(str(sale.total)):
            raise HTTPException(422, 'Verified amount would exceed the invoice balance')
        payment.verification_status = 'VERIFIED_MANUAL'
        payment.evidence_note = payload.evidenceNote.strip()
        branch = session.get(Branch, actor.branch_id)
        payment.receipt_number = f'{branch.code if branch else "BR"}-RCP-{uuid4().hex[:6].upper()}'
        sale.amount_paid = float(current_paid + amount)
        sale.payment_status = 'PAID' if sale.amount_paid >= sale.total else 'PARTIALLY_PAID'
        sale.fulfilment_status = 'AWAITING_RELEASE' if sale.payment_status == 'PAID' else 'AWAITING_PAYMENT'
        receipt = ReceiptRecordModel(id=str(uuid4()), company_id=actor.company_id, branch_id=actor.branch_id, sale_id=sale.id, payment_id=payment.id, receipt_number=payment.receipt_number, amount=float(amount), created_at=now_iso())
        session.add(receipt); session.add(AuditLog(id=str(uuid4()), company_id=actor.company_id, branch_id=actor.branch_id, actor_user_id=actor.id, action='payment_manually_verified', target_user_id=sale.id, created_at=now_iso())); session.commit(); session.refresh(payment); session.refresh(sale)
        return {'payment': to_payment_payload(payment), 'invoice': to_sale_payload(sale), 'receipt': to_receipt_payload(receipt)}

def released_quantities(session: Session, sale_id: str, company_id: int, branch_id: str) -> dict[str, float]:
    rows = session.scalars(select(MaterialReleaseItemModel).where(
        MaterialReleaseItemModel.sale_id == sale_id,
        MaterialReleaseItemModel.company_id == company_id,
        MaterialReleaseItemModel.branch_id == branch_id,
    )).all()
    quantities: dict[str, float] = {}
    for row in rows:
        quantities[row.sku] = quantities.get(row.sku, 0) + float(row.quantity)
    return quantities

def releaseable_items(session: Session, sale: SaleRecordModel, company_id: int, branch_id: str) -> list[dict]:
    try:
        details = json.loads(sale.payload_json or '{}')
    except json.JSONDecodeError:
        details = {}
    released = released_quantities(session, sale.id, company_id, branch_id)
    result = []
    for item in details.get('items', []):
        remaining = max(0, float(item.get('quantity', 0)) - released.get(item.get('sku', ''), 0))
        if remaining <= 0:
            continue
        product = session.scalar(select(ProductCatalogItem).where(
            ProductCatalogItem.company_id == company_id,
            ProductCatalogItem.branch_id == branch_id,
            ProductCatalogItem.sku == item.get('sku', ''),
        ))
        result.append({
            'sku': item.get('sku', ''),
            'name': item.get('name', item.get('sku', '')),
            'quantity': float(item.get('quantity', 0)),
            'unit': item.get('unit', 'Piece'),
            'remainingQuantity': remaining,
            'stock': float(product.stock) if product else 0,
        })
    return result

def to_release_payload(record: MaterialReleaseModel) -> dict:
    try:
        details = json.loads(record.payload_json or '{}')
    except json.JSONDecodeError:
        details = {}
    return {
        'id': record.id,
        'saleId': record.sale_id,
        'branchId': record.branch_id,
        'releaseNumber': record.release_number,
        'status': record.status,
        'items': details.get('items', []),
        'createdAt': record.created_at,
    }

@app.get('/api/material-release/invoices')
def material_release_invoices(branchId: str, request: Request, search: str = '') -> list[dict]:
    actor = require_actor(request, BRANCH_ROLES, branchId, 'material_release')
    with Session(engine) as session:
        rows = session.scalars(select(SaleRecordModel).where(
            SaleRecordModel.company_id == actor.company_id,
            SaleRecordModel.branch_id == actor.branch_id,
            SaleRecordModel.document_type == 'INVOICE',
            SaleRecordModel.payment_status == 'PAID',
            SaleRecordModel.fulfilment_status.in_(['AWAITING_RELEASE', 'PARTIALLY_RELEASED']),
        ).order_by(SaleRecordModel.created_at.desc())).all()
        query = search.strip().lower()
        result = []
        for sale in rows:
            receipts = session.scalars(select(ReceiptRecordModel).where(
                ReceiptRecordModel.sale_id == sale.id,
                ReceiptRecordModel.company_id == actor.company_id,
                ReceiptRecordModel.branch_id == actor.branch_id,
            ).order_by(ReceiptRecordModel.created_at.desc())).all()
            receipt_number = receipts[0].receipt_number if receipts else ''
            if query and query not in sale.sale_number.lower() and query not in sale.customer_name.lower() and query not in receipt_number.lower():
                continue
            result.append({**to_sale_payload(sale), 'receiptNumber': receipt_number, 'releaseableItems': releaseable_items(session, sale, actor.company_id, actor.branch_id)})
        return result

@app.post('/api/material-releases')
def create_material_release(payload: MaterialReleasePayload, request: Request) -> dict:
    actor = require_actor(request, BRANCH_ROLES, payload.branchId, 'material_release')
    if not payload.items:
        raise HTTPException(422, 'Select at least one material to release')
    requested: dict[str, float] = {}
    for item in payload.items:
        sku = item.sku.strip()
        if not sku or item.quantity <= 0:
            raise HTTPException(422, 'Release quantities must be greater than zero')
        if sku in requested:
            raise HTTPException(422, 'Each material may appear only once in a release')
        requested[sku] = float(item.quantity)
    with Session(engine) as session:
        sale = session.scalar(select(SaleRecordModel).where(
            SaleRecordModel.id == payload.saleId,
            SaleRecordModel.company_id == actor.company_id,
            SaleRecordModel.branch_id == actor.branch_id,
            SaleRecordModel.document_type == 'INVOICE',
        ))
        if sale is None:
            raise HTTPException(404, 'Invoice not found in this branch')
        if sale.payment_status != 'PAID':
            raise HTTPException(409, 'Materials cannot be released before verified full payment')
        if sale.fulfilment_status == 'RELEASED':
            raise HTTPException(409, 'All materials on this invoice have already been released')
        available = {item['sku']: item for item in releaseable_items(session, sale, actor.company_id, actor.branch_id)}
        release_items = []
        for sku, quantity in requested.items():
            item = available.get(sku)
            if item is None:
                raise HTTPException(422, f'{sku} has no remaining quantity to release')
            if quantity > item['remainingQuantity']:
                raise HTTPException(422, f'{item["name"]} has only {item["remainingQuantity"]:g} remaining on this invoice')
            product = session.scalar(select(ProductCatalogItem).where(
                ProductCatalogItem.company_id == actor.company_id,
                ProductCatalogItem.branch_id == actor.branch_id,
                ProductCatalogItem.sku == sku,
                ProductCatalogItem.inventory_class == 'FINISHED_GOOD',
                ProductCatalogItem.active == True,
            ))
            if product is None:
                raise HTTPException(422, f'{sku} is not available in this branch catalogue')
            if quantity > product.stock:
                raise HTTPException(422, f'{product.name} has only {product.stock:g} {product.unit.lower()}(s) in stock')
            release_items.append({'sku': sku, 'name': item['name'], 'quantity': quantity, 'unit': item['unit']})
        release_id = str(uuid4())
        branch = session.scalar(select(Branch).where(Branch.company_id == actor.company_id, Branch.id == actor.branch_id))
        release_number = f'{branch.code if branch else "BR"}-REL-{uuid4().hex[:6].upper()}'
        remaining_before = released_quantities(session, sale.id, actor.company_id, actor.branch_id)
        for item in release_items:
            remaining_before[item['sku']] = remaining_before.get(item['sku'], 0) + item['quantity']
        complete = True
        try:
            details = json.loads(sale.payload_json or '{}')
        except json.JSONDecodeError:
            details = {}
        for original in details.get('items', []):
            if remaining_before.get(original.get('sku', ''), 0) < float(original.get('quantity', 0)):
                complete = False
                break
        status = 'RELEASED' if complete else 'PARTIALLY_RELEASED'
        record = MaterialReleaseModel(id=release_id, company_id=actor.company_id, branch_id=actor.branch_id, sale_id=sale.id, storekeeper_user_id=actor.id, release_number=release_number, status=status, payload_json=json.dumps({'items': release_items}), created_at=now_iso())
        session.add(record)
        for item in release_items:
            product = session.scalar(select(ProductCatalogItem).where(ProductCatalogItem.company_id == actor.company_id, ProductCatalogItem.branch_id == actor.branch_id, ProductCatalogItem.sku == item['sku'], ProductCatalogItem.active == True))
            product.stock = float(product.stock) - item['quantity']
            record_stock_movement(session, product=product, actor_user_id=actor.id, movement_type='STOCK_RELEASE', quantity=-float(item['quantity']), source_reference=record.release_number)
            session.add(MaterialReleaseItemModel(id=str(uuid4()), company_id=actor.company_id, branch_id=actor.branch_id, release_id=release_id, sale_id=sale.id, sku=item['sku'], name=item['name'], quantity=item['quantity'], unit=item['unit']))
        sale.fulfilment_status = status
        session.add(AuditLog(id=str(uuid4()), company_id=actor.company_id, branch_id=actor.branch_id, actor_user_id=actor.id, action='material_released', target_user_id=sale.id, created_at=now_iso()))
        session.commit(); session.refresh(record); session.refresh(sale)
        return {'release': to_release_payload(record), 'invoice': to_sale_payload(sale), 'remainingItems': releaseable_items(session, sale, actor.company_id, actor.branch_id)}

@app.get('/api/material-releases')
def material_release_history(branchId: str, request: Request, startDate: str = '', endDate: str = '') -> list[dict]:
    actor = require_any_permission(request, BRANCH_ROLES, branchId, {'material_release', 'stock_reports', 'financial_reports'})
    start, end = report_date_bounds(startDate, endDate) if startDate or endDate else ('', '')
    with Session(engine) as session:
        query = select(MaterialReleaseModel).where(
            MaterialReleaseModel.company_id == actor.company_id,
            MaterialReleaseModel.branch_id == actor.branch_id,
        )
        if start:
            query = query.where(MaterialReleaseModel.created_at >= start, MaterialReleaseModel.created_at <= end)
        releases = session.scalars(query.order_by(MaterialReleaseModel.created_at.desc())).all()
        sale_ids = {row.sale_id for row in releases}
        user_ids = {row.storekeeper_user_id for row in releases}
        sales = {row.id: row for row in session.scalars(select(SaleRecordModel).where(
            SaleRecordModel.company_id == actor.company_id,
            SaleRecordModel.branch_id == actor.branch_id,
            SaleRecordModel.id.in_(sale_ids),
        )).all()} if sale_ids else {}
        users = {row.id: row.full_name for row in session.scalars(select(UserAccount).where(
            UserAccount.company_id == actor.company_id,
            UserAccount.branch_id == actor.branch_id,
            UserAccount.id.in_(user_ids),
        )).all()} if user_ids else {}
        receipts = session.scalars(select(ReceiptRecordModel).where(
            ReceiptRecordModel.company_id == actor.company_id,
            ReceiptRecordModel.branch_id == actor.branch_id,
            ReceiptRecordModel.sale_id.in_(sale_ids),
        ).order_by(ReceiptRecordModel.created_at.desc())).all() if sale_ids else []
        receipt_by_sale: dict[str, str] = {}
        for receipt in receipts:
            receipt_by_sale.setdefault(receipt.sale_id, receipt.receipt_number)
        return [dict(
            to_release_payload(row),
            invoiceNumber=sales[row.sale_id].sale_number if row.sale_id in sales else '',
            receiptNumber=receipt_by_sale.get(row.sale_id, ''),
            customerName=sales[row.sale_id].customer_name if row.sale_id in sales else '',
            releasedBy=users.get(row.storekeeper_user_id, 'Unknown user'),
        ) for row in releases]

@app.get('/api/staff')
def list_staff(branchId: str, request: Request) -> list[dict]:
    actor = require_actor(request, {'BRANCH_MANAGER'}, branchId)
    with Session(engine) as session:
        return [to_staff_payload(user) for user in session.scalars(select(UserAccount).where(UserAccount.company_id == actor.company_id, UserAccount.branch_id == branchId, UserAccount.role.in_(['STOCK_MANAGER', 'SALES_OFFICER', 'CASHIER', 'SALES_CASHIER', 'PRODUCTION_MANAGER', 'QUALITY_CONTROL_OFFICER', 'DISPATCH_OFFICER'])).order_by(UserAccount.full_name))]

def to_school_user_payload(user: UserAccount) -> dict:
    return {
        'id': user.id,
        'branchId': user.branch_id,
        'fullName': user.full_name,
        'username': user.username,
        'email': user.email,
        'phone': user.phone or '',
        'role': user.role,
        'staffId': user.staff_id or '',
        'staffRecordId': user.staff_record_id or '',
        'position': user.position or '',
        'department': user.department or '',
        'active': user.active,
        'lastLogin': user.last_login,
        'createdAt': user.created_at,
        'permissions': permissions_for_user_record(user),
    }

def validate_school_user_fields(
    full_name: str,
    username: str,
    email: str,
    phone: str,
    role: str,
    staff_id: str,
    position: str,
    department: str,
) -> tuple[str, str, str]:
    normalized_name = full_name.strip()
    normalized_username = username.strip().lower()
    normalized_email = email.strip().lower()
    if not normalized_name or len(normalized_name) > 200:
        raise HTTPException(422, 'Full name is required and must be 200 characters or fewer')
    if not re.fullmatch(r'[a-zA-Z0-9._-]{3,50}', username.strip()):
        raise HTTPException(422, 'Username must contain 3–50 letters, numbers, dots, underscores or hyphens')
    if normalized_email and (len(normalized_email) > 320 or not re.fullmatch(r'[^\s@]+@[^\s@]+\.[^\s@]+', normalized_email)):
        raise HTTPException(422, 'Enter a valid email address')
    if role not in SCHOOL_USER_ROLES:
        raise HTTPException(422, 'Select a supported school role')
    if len(phone.strip()) > 50 or len(staff_id.strip()) > 120 or len(position.strip()) > 120 or len(department.strip()) > 120:
        raise HTTPException(422, 'Phone, staff ID, position or department exceeds the allowed length')
    return normalized_name, normalized_username, normalized_email

def validate_school_staff_record(session: Session, company_id: int, staff_record_id: str, except_user_id: str = '') -> SchoolRecord | None:
    if not staff_record_id:
        return None
    if len(staff_record_id) > 36:
        raise HTTPException(422, 'Invalid staff record')
    record = session.scalar(select(SchoolRecord).where(
        SchoolRecord.id == staff_record_id,
        SchoolRecord.company_id == company_id,
        SchoolRecord.resource == 'teachers',
        SchoolRecord.active == True,
    ))
    if record is None:
        raise HTTPException(422, 'Select an active existing teacher record')
    linked_user = session.scalar(select(UserAccount).where(
        UserAccount.company_id == company_id,
        UserAccount.branch_id == '',
        UserAccount.staff_record_id == staff_record_id,
        UserAccount.id != except_user_id,
    ))
    if linked_user is not None:
        raise HTTPException(409, 'This staff record is already linked to a user account')
    return record

def school_user_query(company_id: int):
    return select(UserAccount).where(
        UserAccount.company_id == company_id,
        UserAccount.branch_id == '',
        UserAccount.role.in_(SCHOOL_USER_ROLES),
    )

def require_school_user_admin(request: Request) -> tuple[int, str, set[str]]:
    if request.headers.get('x-owner-session'):
        require_hq(request)
        return 1, 'HQ_OWNER', SCHOOL_ASSIGNABLE_PERMISSIONS
    actor = require_school_actor(
        request,
        administrators_only=True,
        permission='school_users_manage',
    )
    return actor.company_id, actor.id, set(permissions_for_user_record(actor))

def require_school_roles_admin(request: Request) -> tuple[int, str, set[str]]:
    if request.headers.get('x-owner-session'):
        require_hq(request)
        return 1, 'HQ_OWNER', SCHOOL_ASSIGNABLE_PERMISSIONS
    actor = require_school_actor(request, permission='school_roles_manage')
    return actor.company_id, actor.id, set(permissions_for_user_record(actor))

def school_role_permissions(session: Session, company_id: int, role_id: str) -> list[str]:
    stored = session.scalar(select(RoleDefinition).where(
        RoleDefinition.company_id == company_id,
        RoleDefinition.id == role_id,
    ))
    if stored is not None:
        configured = set(permissions_for_role(stored))
        normalized = configured & SCHOOL_ASSIGNABLE_PERMISSIONS
        legacy_actions = {
            'students_manage': ('students_create', 'students_edit', 'students_delete'),
            'admissions_manage': ('admissions_create', 'admissions_edit', 'admissions_delete'),
            'school_fees_manage': ('school_fees_create', 'school_fees_edit', 'school_fees_delete'),
            'attendance_manage': ('attendance_create', 'attendance_edit', 'attendance_delete'),
            'examinations_manage': ('examinations_create', 'examinations_edit', 'examinations_delete'),
            'timetable_manage': ('timetable_create', 'timetable_edit', 'timetable_delete'),
            'teachers_manage': ('teachers_create', 'teachers_edit', 'teachers_delete'),
        }
        for legacy, actions in legacy_actions.items():
            if legacy in configured:
                normalized.update(actions)
        if normalized:
            return sorted(normalized)
    return SCHOOL_ROLE_DEFAULTS.get(role_id, [])

@app.get('/api/school/roles')
def list_school_roles(request: Request) -> list[dict]:
    company_id, _, _ = require_school_roles_admin(request)
    with Session(engine) as session:
        company = session.get(Company, company_id)
        if company is None or company.industry_profile != 'SCHOOL_MANAGEMENT':
            raise HTTPException(409, 'School Management is not configured in this workspace')
        return [
            {
                'id': role_id,
                'name': ROLE_LABELS[role_id][0],
                'description': ROLE_LABELS[role_id][1],
                'permissions': school_role_permissions(session, company.id, role_id),
                'system': True,
                'protected': role_id == 'SCHOOL_OWNER',
                'editable': role_id != 'SCHOOL_OWNER',
            }
            for role_id in sorted(SCHOOL_PERMISSION_ROLES)
        ]

@app.put('/api/school/roles/{role_id}/permissions')
def update_school_role_permissions(
    role_id: str,
    payload: SchoolRolePermissionsPayload,
    request: Request,
) -> dict:
    company_id, actor_id, actor_permissions = require_school_roles_admin(request)
    if role_id == 'SCHOOL_OWNER':
        raise HTTPException(403, 'School Owner permissions are protected')
    if role_id not in SCHOOL_USER_ROLES:
        raise HTTPException(404, 'School role not found')
    permissions = sorted(set(payload.permissions))
    if any(permission not in SCHOOL_ASSIGNABLE_PERMISSIONS for permission in permissions):
        raise HTTPException(422, 'One or more school permissions are not supported')
    if actor_id != 'HQ_OWNER' and not set(permissions).issubset(actor_permissions):
        raise HTTPException(403, 'You cannot grant permissions you do not have')
    with Session(engine) as session:
        company = session.get(Company, company_id)
        if company is None or company.industry_profile != 'SCHOOL_MANAGEMENT':
            raise HTTPException(409, 'School Management is not configured in this workspace')
        role = session.scalar(select(RoleDefinition).where(
            RoleDefinition.company_id == company.id,
            RoleDefinition.id == role_id,
        ))
        now = now_iso()
        if role is None:
            label, description = ROLE_LABELS[role_id]
            role = RoleDefinition(
                id=role_id,
                company_id=company.id,
                name=label,
                description=description,
                permissions_json=json.dumps(permissions),
                system=True,
                created_at=now,
                updated_at=now,
            )
            session.add(role)
        else:
            role.permissions_json = json.dumps(permissions)
            role.updated_at = now
        users = session.scalars(select(UserAccount).where(
            UserAccount.company_id == company.id,
            UserAccount.branch_id == '',
            UserAccount.role == role_id,
        )).all()
        for user in users:
            user.permissions_json = json.dumps(permissions)
            enqueue_school_user_account(session, user)
            session.add(AuditLog(
                id=str(uuid4()),
                company_id=company.id,
                branch_id='',
                actor_user_id=actor_id,
                action='school_user_permissions_updated',
                target_user_id=user.id,
                created_at=now,
            ))
        session.add(AuditLog(
            id=str(uuid4()),
            company_id=company.id,
            branch_id='',
            actor_user_id=actor_id,
            action='school_role_permissions_updated',
            target_user_id=role_id,
            created_at=now,
        ))
        session.commit()
        session.refresh(role)
        return {
            'id': role_id,
            'name': role.name,
            'description': role.description,
            'permissions': permissions_for_role(role),
            'system': True,
            'protected': False,
            'editable': True,
        }

@app.get('/api/school/users')
def list_school_users(request: Request) -> list[dict]:
    company_id, _, _ = require_school_user_admin(request)
    with Session(engine) as session:
        company = session.get(Company, company_id)
        if company is None or company.industry_profile != 'SCHOOL_MANAGEMENT':
            raise HTTPException(409, 'School Management is not configured in this workspace')
        return [
            to_school_user_payload(user)
            for user in session.scalars(school_user_query(company.id).order_by(UserAccount.created_at.desc()))
        ]

@app.get('/api/school/users/recovery-requests')
def list_school_password_recovery_requests(request: Request) -> list[dict]:
    company_id, _, _ = require_school_user_admin(request)
    with Session(engine) as session:
        company = session.get(Company, company_id)
        if company is None or company.industry_profile != 'SCHOOL_MANAGEMENT':
            raise HTTPException(409, 'School Management is not configured in this workspace')
        rows = session.scalars(select(PasswordRecoveryRequest).where(
            PasswordRecoveryRequest.company_id == company.id,
            PasswordRecoveryRequest.branch_id == '',
            PasswordRecoveryRequest.industry_profile == company.industry_profile,
        ).order_by(PasswordRecoveryRequest.requested_at.desc()).limit(100)).all()
        user_ids = {row.user_id for row in rows}
        users = {
            user.id: user
            for user in session.scalars(select(UserAccount).where(
                UserAccount.company_id == company.id,
                UserAccount.branch_id == '',
                UserAccount.id.in_(user_ids),
            ))
        } if user_ids else {}
        now = now_iso()
        return [
            {
                'id': row.id,
                'userId': row.user_id,
                'fullName': users[row.user_id].full_name if row.user_id in users else 'Unavailable account',
                'username': users[row.user_id].username if row.user_id in users else '',
                'role': users[row.user_id].role if row.user_id in users else '',
                'status': 'EXPIRED' if row.status == 'PENDING' and row.expires_at <= now else row.status,
                'requestedAt': row.requested_at,
                'expiresAt': row.expires_at,
            }
            for row in rows
        ]

@app.post('/api/school/users/recovery-requests/{request_id}/approve')
def approve_school_password_recovery_request(request_id: str, request: Request) -> dict:
    company_id, actor_id, _ = require_school_user_admin(request)
    with Session(engine) as session:
        company = session.get(Company, company_id)
        if company is None or company.industry_profile != 'SCHOOL_MANAGEMENT':
            raise HTTPException(409, 'School Management is not configured in this workspace')
        now = now_iso()
        recovery_request = session.scalar(select(PasswordRecoveryRequest).where(
            PasswordRecoveryRequest.id == request_id,
            PasswordRecoveryRequest.company_id == company.id,
            PasswordRecoveryRequest.branch_id == '',
            PasswordRecoveryRequest.industry_profile == company.industry_profile,
        ).with_for_update())
        if recovery_request is None or recovery_request.status != 'PENDING' or recovery_request.expires_at <= now:
            raise HTTPException(409, 'This recovery request is no longer pending')
        user = session.scalar(select(UserAccount).where(
            UserAccount.id == recovery_request.user_id,
            UserAccount.company_id == company.id,
            UserAccount.branch_id == '',
            UserAccount.role.in_(SCHOOL_USER_ROLES),
            UserAccount.active == True,
        ))
        if user is None:
            recovery_request.status = 'INVALIDATED'
            session.commit()
            raise HTTPException(409, 'The account is no longer eligible for recovery')
        if actor_id == user.id:
            raise HTTPException(403, 'An administrator cannot approve their own recovery request')
        updated = session.execute(update(PasswordRecoveryRequest).where(
            PasswordRecoveryRequest.id == recovery_request.id,
            PasswordRecoveryRequest.company_id == company.id,
            PasswordRecoveryRequest.industry_profile == company.industry_profile,
            PasswordRecoveryRequest.status == 'PENDING',
            PasswordRecoveryRequest.expires_at > now,
        ).values(status='APPROVED', approved_by=actor_id, approved_at=now))
        if updated.rowcount != 1:
            session.rollback()
            raise HTTPException(409, 'This recovery request is no longer pending')
        recovery_request.status = 'APPROVED'
        recovery_request.approved_by = actor_id
        recovery_request.approved_at = now
        expires_at = (datetime.now(timezone.utc) + timedelta(minutes=STAFF_RECOVERY_CODE_TTL_MINUTES)).isoformat()
        enqueue_recovery_request(session, recovery_request)
        revoke_account_recovery_codes(session, select(AccountRecoveryCode).where(
            AccountRecoveryCode.company_id == company.id,
            AccountRecoveryCode.industry_profile == company.industry_profile,
            AccountRecoveryCode.account_type == 'STAFF',
            AccountRecoveryCode.request_id == recovery_request.id,
            AccountRecoveryCode.consumed_at == '',
            AccountRecoveryCode.revoked_at == '',
        ), now)
        code = issue_staff_recovery_code(
            session,
            company_id=company.id,
            industry_profile=company.industry_profile,
            user_id=user.id,
            request_id=recovery_request.id,
            created_by=actor_id,
            expires_at=expires_at,
        )
        record_account_security_event(
            session,
            company_id=company.id,
            industry_profile=company.industry_profile,
            event_type='STAFF_RECOVERY_REQUEST_APPROVED',
            user_id=user.id,
            actor_user_id=actor_id,
            request_id=recovery_request.id,
        )
        session.add(AuditLog(
            id=str(uuid4()),
            company_id=company.id,
            branch_id='',
            actor_user_id=actor_id,
            action='school_password_recovery_code_issued',
            target_user_id=user.id,
            created_at=now,
        ))
        session.commit()
        return {
            'requestId': recovery_request.id,
            'recoveryCode': code,
            'expiresAt': expires_at,
        }

@app.post('/api/school/users/recovery-requests/{request_id}/reject')
def reject_school_password_recovery_request(request_id: str, request: Request) -> dict:
    company_id, actor_id, _ = require_school_user_admin(request)
    with Session(engine) as session:
        company = session.get(Company, company_id)
        if company is None or company.industry_profile != 'SCHOOL_MANAGEMENT':
            raise HTTPException(409, 'School Management is not configured in this workspace')
        now = now_iso()
        updated = session.execute(update(PasswordRecoveryRequest).where(
            PasswordRecoveryRequest.id == request_id,
            PasswordRecoveryRequest.company_id == company.id,
            PasswordRecoveryRequest.branch_id == '',
            PasswordRecoveryRequest.industry_profile == company.industry_profile,
            PasswordRecoveryRequest.status == 'PENDING',
            PasswordRecoveryRequest.expires_at > now,
        ).values(status='REJECTED', rejected_by=actor_id, rejected_at=now))
        if updated.rowcount != 1:
            session.rollback()
            raise HTTPException(409, 'This recovery request is no longer pending')
        recovery_request = session.get(PasswordRecoveryRequest, request_id)
        if recovery_request is not None:
            recovery_request.status = 'REJECTED'
            recovery_request.rejected_by = actor_id
            recovery_request.rejected_at = now
            enqueue_recovery_request(session, recovery_request)
        record_account_security_event(
            session,
            company_id=company.id,
            industry_profile=company.industry_profile,
            event_type='STAFF_RECOVERY_REQUEST_REJECTED',
            actor_user_id=actor_id,
            request_id=request_id,
        )
        session.commit()
        return {'requestId': request_id, 'status': 'REJECTED'}

@app.get('/api/school/users/activity')
def list_school_user_activity(request: Request) -> list[dict]:
    company_id, _, _ = require_school_user_admin(request)
    actions = {
        'school_user_created',
        'school_user_updated',
        'school_user_role_changed',
        'school_user_activated',
        'school_user_deactivated',
        'school_user_permissions_updated',
        'school_user_password_reset',
        'school_role_permissions_updated',
        'school_login_success',
        'school_login_failed',
    }
    with Session(engine) as session:
        rows = session.scalars(
            select(AuditLog)
            .where(
                AuditLog.company_id == company_id,
                AuditLog.branch_id == '',
                AuditLog.action.in_(actions),
            )
            .order_by(AuditLog.created_at.desc())
            .limit(200)
        ).all()
        user_ids = {row.actor_user_id for row in rows} | {row.target_user_id for row in rows}
        users = {
            user.id: user.full_name
            for user in session.scalars(select(UserAccount).where(UserAccount.company_id == company_id, UserAccount.id.in_(user_ids)))
        } if user_ids else {}
        return [
            {
                'id': row.id,
                'actorUserId': row.actor_user_id,
                'actorName': 'Owner' if row.actor_user_id == 'HQ_OWNER' else 'Unauthenticated' if row.actor_user_id == 'ANONYMOUS' else users.get(row.actor_user_id, 'Unknown user'),
                'targetUserId': row.target_user_id,
                'targetName': users.get(row.target_user_id, 'Unknown account') if row.target_user_id else '',
                'action': row.action,
                'createdAt': row.created_at,
            }
            for row in rows
        ]

@app.get('/api/school/users/{user_id}')
def get_school_user(user_id: str, request: Request) -> dict:
    company_id, _, _ = require_school_user_admin(request)
    with Session(engine) as session:
        company = session.get(Company, company_id)
        if company is None or company.industry_profile != 'SCHOOL_MANAGEMENT':
            raise HTTPException(409, 'School Management is not configured in this workspace')
        user = session.scalar(school_user_query(company.id).where(UserAccount.id == user_id))
        if user is None:
            raise HTTPException(404, 'School user not found')
        return to_school_user_payload(user)

@app.post('/api/school/users')
def create_school_user(payload: SchoolUserCreatePayload, request: Request) -> dict:
    company_id, actor_id, actor_permissions = require_school_user_admin(request)
    if len(payload.password) < 8 or len(payload.password) > 1024:
        raise HTTPException(422, 'Password must be between 8 and 1024 characters')
    full_name, username, email = validate_school_user_fields(
        payload.fullName,
        payload.username,
        payload.email,
        payload.phone,
        payload.role,
        payload.staffId,
        payload.position,
        payload.department,
    )
    with Session(engine) as session:
        company = session.get(Company, company_id)
        if company is None or company.industry_profile != 'SCHOOL_MANAGEMENT':
            raise HTTPException(409, 'School Management is not configured in this workspace')
        if session.scalar(select(UserAccount.id).where(
            UserAccount.company_id == company.id,
            func.lower(UserAccount.username) == username,
        )) is not None:
            raise HTTPException(409, 'Username already exists')
        role_permissions = school_role_permissions(session, company.id, payload.role)
        if actor_id != 'HQ_OWNER' and not set(role_permissions).issubset(actor_permissions):
            raise HTTPException(403, 'You cannot assign permissions you do not have')
        staff_record = validate_school_staff_record(session, company.id, payload.staffRecordId)
        staff_id = ''
        if staff_record is not None:
            try:
                staff_data = json.loads(staff_record.data_json or '{}')
            except json.JSONDecodeError:
                staff_data = {}
            staff_id = str(staff_data.get('staffNumber') or staff_record.record_key)
        now = now_iso()
        user = UserAccount(
            id=str(uuid4()),
            company_id=company.id,
            branch_id='',
            username=username,
            email=email,
            full_name=full_name,
            role=payload.role,
            password_hash=hash_password(payload.password),
            phone=payload.phone.strip(),
            staff_record_id=payload.staffRecordId,
            staff_id=staff_id,
            position=payload.position.strip(),
            department=payload.department.strip(),
            active=payload.active,
            permissions_json=json.dumps(role_permissions),
            created_at=now,
        )
        session.add(user)
        enqueue_school_user_account(session, user)
        enqueue_school_credential(
            session,
            company_id=company.id,
            account_type='STAFF',
            account_id=user.id,
            branch_id='',
            role=user.role,
            password_hash=user.password_hash,
            password_version=user.password_version or 1,
            active=user.active,
            active_version=user.active_version or 1,
        )
        session.add(AuditLog(
            id=str(uuid4()),
            company_id=company.id,
            branch_id='',
            actor_user_id=actor_id,
            action='school_user_created',
            target_user_id=user.id,
            created_at=now,
        ))
        session.commit()
        session.refresh(user)
        return to_school_user_payload(user)

@app.patch('/api/school/users/{user_id}')
def update_school_user(user_id: str, payload: SchoolUserUpdatePayload, request: Request) -> dict:
    company_id, actor_id, actor_permissions = require_school_user_admin(request)
    if payload.role is not None and payload.role not in SCHOOL_USER_ROLES:
        raise HTTPException(422, 'Select a supported school role')
    with Session(engine) as session:
        company = session.get(Company, company_id)
        if company is None or company.industry_profile != 'SCHOOL_MANAGEMENT':
            raise HTTPException(409, 'School Management is not configured in this workspace')
        user = session.scalar(school_user_query(company.id).where(UserAccount.id == user_id))
        if user is None:
            raise HTTPException(404, 'School user not found')
        role_changed = payload.role is not None and payload.role != user.role
        status_changed = payload.active is not None and payload.active != user.active
        profile_changed = any(value is not None for value in (
            payload.fullName,
            payload.email,
            payload.phone,
            payload.staffRecordId,
            payload.position,
            payload.department,
        ))
        full_name = payload.fullName if payload.fullName is not None else user.full_name
        username = user.username
        email = payload.email if payload.email is not None else user.email
        phone = payload.phone if payload.phone is not None else user.phone
        role = payload.role if payload.role is not None else user.role
        staff_id = user.staff_id
        position = payload.position if payload.position is not None else user.position
        department = payload.department if payload.department is not None else user.department
        normalized_name, _, normalized_email = validate_school_user_fields(
            full_name, username, email, phone, role, staff_id, position, department,
        )
        if payload.staffRecordId is not None:
            staff_record = validate_school_staff_record(
                session, company.id, payload.staffRecordId, user.id,
            )
            user.staff_record_id = payload.staffRecordId
            if staff_record is None:
                user.staff_id = ''
            else:
                try:
                    staff_data = json.loads(staff_record.data_json or '{}')
                except json.JSONDecodeError:
                    staff_data = {}
                user.staff_id = str(staff_data.get('staffNumber') or staff_record.record_key)
        if payload.fullName is not None:
            user.full_name = normalized_name
        if payload.email is not None:
            user.email = normalized_email
        if payload.phone is not None:
            user.phone = payload.phone.strip()
        if payload.position is not None:
            user.position = payload.position.strip()
        if payload.department is not None:
            user.department = payload.department.strip()
        if role_changed:
            role_permissions = school_role_permissions(session, company.id, payload.role)
            if actor_id != 'HQ_OWNER' and not set(role_permissions).issubset(actor_permissions):
                raise HTTPException(403, 'You cannot assign permissions you do not have')
            user.role = payload.role
            user.permissions_json = json.dumps(role_permissions)
        if payload.active is not None:
            user.active = payload.active
            if status_changed:
                user.active_version = (user.active_version or 0) + 1
                if not payload.active:
                    invalidate_school_user_sessions(user.id)
                    now = now_iso()
                    revoke_account_recovery_codes(session, select(AccountRecoveryCode).where(
                        AccountRecoveryCode.company_id == company.id,
                        AccountRecoveryCode.industry_profile == company.industry_profile,
                        AccountRecoveryCode.account_type == 'STAFF',
                        AccountRecoveryCode.user_id == user.id,
                        AccountRecoveryCode.consumed_at == '',
                        AccountRecoveryCode.revoked_at == '',
                    ), now)
                    invalidate_account_recovery_requests(session, select(PasswordRecoveryRequest).where(
                        PasswordRecoveryRequest.company_id == company.id,
                        PasswordRecoveryRequest.industry_profile == company.industry_profile,
                        PasswordRecoveryRequest.user_id == user.id,
                        PasswordRecoveryRequest.status.in_(['PENDING', 'APPROVED']),
                    ))
        audit_actions = []
        if profile_changed:
            audit_actions.append('school_user_updated')
        if role_changed:
            audit_actions.append('school_user_role_changed')
        if status_changed:
            audit_actions.append('school_user_activated' if payload.active else 'school_user_deactivated')
        if not audit_actions:
            audit_actions.append('school_user_updated')
        now = now_iso()
        if role_changed or status_changed:
            enqueue_school_credential(
                session,
                company_id=company.id,
                account_type='STAFF',
                account_id=user.id,
                branch_id='',
                role=user.role,
                password_hash=user.password_hash,
                password_version=user.password_version or 1,
                active=user.active,
                active_version=user.active_version or 1,
            )
        enqueue_school_user_account(session, user)
        for action in audit_actions:
            session.add(AuditLog(
                id=str(uuid4()),
                company_id=company.id,
                branch_id='',
                actor_user_id=actor_id,
                action=action,
                target_user_id=user.id,
                created_at=now,
            ))
        session.commit()
        session.refresh(user)
        return to_school_user_payload(user)

@app.post('/api/school/users/{user_id}/reset-password')
def reset_school_user_password(user_id: str, payload: SchoolUserPasswordPayload, request: Request) -> dict:
    company_id, actor_id, _ = require_school_user_admin(request)
    if len(payload.password) < 8 or len(payload.password) > 1024:
        raise HTTPException(422, 'Password must be between 8 and 1024 characters')
    with Session(engine) as session:
        company = session.get(Company, company_id)
        if company is None or company.industry_profile != 'SCHOOL_MANAGEMENT':
            raise HTTPException(409, 'School Management is not configured in this workspace')
        user = session.scalar(school_user_query(company.id).where(UserAccount.id == user_id))
        if user is None:
            raise HTTPException(404, 'School user not found')
        user.password_hash = hash_password(payload.password)
        user.password_version = (user.password_version or 0) + 1
        invalidate_school_user_sessions(user.id)
        now = now_iso()
        revoke_account_recovery_codes(session, select(AccountRecoveryCode).where(
            AccountRecoveryCode.company_id == company.id,
            AccountRecoveryCode.industry_profile == company.industry_profile,
            AccountRecoveryCode.account_type == 'STAFF',
            AccountRecoveryCode.user_id == user.id,
            AccountRecoveryCode.consumed_at == '',
            AccountRecoveryCode.revoked_at == '',
        ), now)
        invalidate_account_recovery_requests(session, select(PasswordRecoveryRequest).where(
            PasswordRecoveryRequest.company_id == company.id,
            PasswordRecoveryRequest.industry_profile == company.industry_profile,
            PasswordRecoveryRequest.user_id == user.id,
            PasswordRecoveryRequest.status.in_(['PENDING', 'APPROVED']),
        ))
        enqueue_school_credential(
            session,
            company_id=company.id,
            account_type='STAFF',
            account_id=user.id,
            branch_id='',
            role=user.role,
            password_hash=user.password_hash,
            password_version=user.password_version or 1,
            active=user.active,
            active_version=user.active_version or 1,
        )
        session.add(AuditLog(
            id=str(uuid4()),
            company_id=company.id,
            branch_id='',
            actor_user_id=actor_id,
            action='school_user_password_reset',
            target_user_id=user.id,
            created_at=now,
        ))
        session.commit()
        session.refresh(user)
        return to_school_user_payload(user)

@app.get('/api/company-users')
def list_company_users(request: Request) -> list[dict]:
    require_hq(request)
    with Session(engine) as session:
        branches = {branch.id: branch.name for branch in session.scalars(select(Branch).where(Branch.company_id == 1))}
        return [dict(to_staff_payload(user), branchName=branches.get(user.branch_id, 'Unassigned')) for user in session.scalars(select(UserAccount).where(UserAccount.company_id == 1).order_by(UserAccount.created_at.desc()))]

@app.post('/api/company-users')
def create_company_user(payload: CompanyUserCreatePayload, request: Request) -> dict:
    require_hq(request)
    if payload.role not in BRANCH_ROLES:
        raise HTTPException(422, 'Select a supported branch role')
    if len(payload.password) < 8:
        raise HTTPException(422, 'Password must be at least 8 characters')
    if payload.permissions is not None and any(permission not in ASSIGNABLE_PERMISSIONS for permission in payload.permissions):
        raise HTTPException(422, 'One or more assigned permissions are not allowed')
    with Session(engine) as session:
        branch = session.scalar(select(Branch).where(Branch.id == payload.branchId, Branch.company_id == 1))
        if branch is None:
            raise HTTPException(422, 'A valid branch is required for this user')
        username = payload.username.strip().lower()
        if session.scalar(select(UserAccount).where(UserAccount.company_id == 1, UserAccount.username == username)) is not None:
            raise HTTPException(409, 'Username already exists')
        permissions = payload.permissions if payload.permissions is not None else ROLE_DEFAULTS.get(payload.role, [])
        user = UserAccount(id=str(uuid4()), company_id=1, branch_id=branch.id, username=username, email=payload.email.strip().lower(), full_name=payload.fullName.strip(), role=payload.role, password_hash=hash_password(payload.password), active=True, permissions_json=json.dumps({'custom': True, 'permissions': sorted(set(permissions))}), created_at=now_iso())
        branch.users_count += 1
        session.add(user)
        session.add(AuditLog(id=str(uuid4()), company_id=1, branch_id=branch.id, actor_user_id='HQ_OWNER', action='company_user_created', target_user_id=user.id, created_at=now_iso()))
        session.commit(); session.refresh(user)
        return dict(to_staff_payload(user), branchName=branch.name)

@app.patch('/api/company-users/{user_id}')
def update_company_user(user_id: str, payload: CompanyUserUpdatePayload, request: Request) -> dict:
    require_hq(request)
    if payload.role is not None and payload.role not in BRANCH_ROLES:
        raise HTTPException(422, 'Select a supported branch role')
    if payload.permissions is not None and any(permission not in ASSIGNABLE_PERMISSIONS for permission in payload.permissions):
        raise HTTPException(422, 'One or more assigned permissions are not allowed')
    with Session(engine) as session:
        user = session.scalar(select(UserAccount).where(UserAccount.id == user_id, UserAccount.company_id == 1))
        if user is None:
            raise HTTPException(404, 'Company user not found')
        previous = {'role': user.role, 'branchId': user.branch_id, 'active': user.active, 'permissions': permissions_for_user_record(user)}
        old_branch_id = user.branch_id
        if payload.fullName is not None:
            user.full_name = payload.fullName.strip()
        if payload.email is not None:
            user.email = payload.email.strip().lower()
        if payload.role is not None:
            user.role = payload.role
        if payload.active is not None:
            user.active = payload.active
        if payload.permissions is not None:
            user.permissions_json = json.dumps({'custom': True, 'permissions': sorted(set(payload.permissions))})
        if payload.branchId is not None:
            branch = session.scalar(select(Branch).where(Branch.id == payload.branchId, Branch.company_id == 1))
            if branch is None:
                raise HTTPException(422, 'A valid branch is required for this user')
            user.branch_id = branch.id
        new_branch = session.scalar(select(Branch).where(Branch.id == user.branch_id, Branch.company_id == 1))
        if new_branch is None:
            raise HTTPException(422, 'User branch could not be resolved')
        if old_branch_id != user.branch_id:
            old_branch = session.scalar(select(Branch).where(Branch.id == old_branch_id, Branch.company_id == 1))
            if old_branch is not None:
                old_branch.users_count = max(0, old_branch.users_count - 1)
            new_branch.users_count += 1
        session.add(AuditLog(id=str(uuid4()), company_id=1, branch_id=user.branch_id, actor_user_id='HQ_OWNER', action='company_user_permissions_updated', target_user_id=user.id, created_at=now_iso()))
        session.commit(); session.refresh(user)
        return dict(to_staff_payload(user), branchName=new_branch.name, previous=previous)

@app.post('/api/company-users/{user_id}/reset-password')
def reset_company_user_password(user_id: str, payload: PasswordResetPayload, request: Request) -> dict:
    require_hq(request)
    if len(payload.password) < 8:
        raise HTTPException(422, 'Password must be at least 8 characters')
    with Session(engine) as session:
        user = session.scalar(select(UserAccount).where(UserAccount.id == user_id, UserAccount.company_id == 1))
        if user is None:
            raise HTTPException(404, 'Company user not found')
        user.password_hash = hash_password(payload.password)
        session.add(AuditLog(id=str(uuid4()), company_id=1, branch_id=user.branch_id, actor_user_id='HQ_OWNER', action='company_user_password_reset', target_user_id=user.id, created_at=now_iso()))
        session.commit(); session.refresh(user)
        return to_staff_payload(user)

@app.get('/api/roles')
def list_roles(request: Request) -> list[dict]:
    require_hq(request)
    with Session(engine) as session:
        custom = session.scalars(select(RoleDefinition).where(RoleDefinition.company_id == 1).order_by(RoleDefinition.name)).all()
        stored = {role.id: role for role in custom}
        result = []
        for name, (label, description) in ROLE_LABELS.items():
            override = stored.get(name)
            result.append(to_role_payload(name, label, description, permissions_for_role(override) if override else ROLE_DEFAULTS[name], True))
        result.extend(to_role_payload(role.id, role.name, role.description, permissions_for_role(role), role.system, role.created_at) for role in custom if role.id not in ROLE_LABELS)
        return result

@app.post('/api/roles')
def create_role(payload: RoleDefinitionPayload, request: Request) -> dict:
    require_hq(request)
    name = payload.name.strip()
    permissions = sorted(set(payload.permissions))
    if not name:
        raise HTTPException(422, 'Role name is required')
    if any(permission not in ASSIGNABLE_PERMISSIONS for permission in permissions):
        raise HTTPException(422, 'One or more role permissions are not supported')
    if name.upper().replace(' ', '_') in ROLE_LABELS:
        raise HTTPException(409, 'This is a protected system role')
    with Session(engine) as session:
        duplicate = session.scalar(select(RoleDefinition).where(RoleDefinition.company_id == 1, RoleDefinition.name == name))
        if duplicate is not None:
            raise HTTPException(409, 'A role with this name already exists')
        role = RoleDefinition(id=str(uuid4()), company_id=1, name=name, description=payload.description.strip(), permissions_json=json.dumps(permissions), system=False, created_at=now_iso(), updated_at=now_iso())
        session.add(role)
        session.add(AuditLog(id=str(uuid4()), company_id=1, branch_id='', actor_user_id='HQ_OWNER', action='role_created', target_user_id=role.id, created_at=now_iso()))
        session.commit(); session.refresh(role)
        return to_role_payload(role.id, role.name, role.description, permissions_for_role(role), role.system, role.created_at)

@app.patch('/api/roles/{role_id}')
def update_role(role_id: str, payload: RoleDefinitionPayload, request: Request) -> dict:
    require_hq(request)
    permissions = sorted(set(payload.permissions))
    if any(permission not in ASSIGNABLE_PERMISSIONS for permission in permissions):
        raise HTTPException(422, 'One or more role permissions are not supported')
    with Session(engine) as session:
        role = session.scalar(select(RoleDefinition).where(RoleDefinition.id == role_id, RoleDefinition.company_id == 1))
        if role is None and role_id in ROLE_LABELS:
            label, description = ROLE_LABELS[role_id]
            role = RoleDefinition(id=role_id, company_id=1, name=label, description=description, system=True, created_at=now_iso())
            session.add(role)
        if role is None:
            raise HTTPException(404, 'Custom role not found')
        role.name = payload.name.strip() or role.name
        role.description = payload.description.strip()
        role.permissions_json = json.dumps(permissions)
        role.updated_at = now_iso()
        session.add(AuditLog(id=str(uuid4()), company_id=1, branch_id='', actor_user_id='HQ_OWNER', action='role_permissions_updated', target_user_id=role.id, created_at=now_iso()))
        session.commit(); session.refresh(role)
        return to_role_payload(role.id, role.name, role.description, permissions_for_role(role), role.system, role.created_at)

@app.post('/api/staff')
def create_staff(payload: StaffPayload, request: Request) -> dict:
    actor = require_actor(request, {'BRANCH_MANAGER'}, payload.branchId)
    if payload.role not in {'STOCK_MANAGER', 'SALES_OFFICER', 'CASHIER', 'SALES_CASHIER', 'PRODUCTION_MANAGER', 'QUALITY_CONTROL_OFFICER', 'DISPATCH_OFFICER'}: raise HTTPException(403, 'Branch Managers may only assign delegated operational roles')
    if len(payload.password) < 8: raise HTTPException(422, 'Password must be at least 8 characters')
    with Session(engine) as session:
        branch = session.scalar(select(Branch).where(Branch.id == actor.branch_id, Branch.company_id == actor.company_id))
        if branch is None:
            raise HTTPException(404, 'Branch not found')
        if payload.permissions is not None:
            requested = set(payload.permissions)
            if not requested.issubset(BRANCH_MANAGER_ASSIGNABLE_PERMISSIONS):
                raise HTTPException(422, 'One or more assigned permissions are not allowed')
            delegated = set(permissions_for(actor, branch)) | set(ROLE_DEFAULTS.get(payload.role, []))
            if not requested.issubset(delegated):
                raise HTTPException(403, 'Branch Manager cannot delegate permissions they do not hold')
        username = payload.username.strip().lower()
        if session.scalar(select(UserAccount).where(UserAccount.company_id == actor.company_id, UserAccount.username == username)) is not None: raise HTTPException(409, 'Username already exists')
        permissions_json = json.dumps({'custom': True, 'permissions': sorted(set(payload.permissions))}) if payload.permissions is not None else '[]'
        user = UserAccount(id=str(uuid4()), company_id=actor.company_id, branch_id=payload.branchId, username=username, email=payload.email.strip().lower(), full_name=payload.fullName.strip(), role=payload.role, password_hash=hash_password(payload.password), active=True, permissions_json=permissions_json, created_at=now_iso())
        session.add(user); session.add(AuditLog(id=str(uuid4()), company_id=actor.company_id, branch_id=payload.branchId, actor_user_id=actor.id, action='staff_created', target_user_id=user.id, created_at=now_iso())); session.commit(); session.refresh(user)
        return to_staff_payload(user)

@app.patch('/api/staff/{user_id}')
def update_staff(user_id: str, payload: StaffUpdatePayload, request: Request) -> dict:
    actor = require_actor(request, {'BRANCH_MANAGER'}, request.headers.get('x-branch-id', ''))
    with Session(engine) as session:
        branch = session.scalar(select(Branch).where(Branch.id == actor.branch_id, Branch.company_id == actor.company_id))
        if branch is None:
            raise HTTPException(404, 'Branch not found')
        user = session.scalar(select(UserAccount).where(UserAccount.id == user_id, UserAccount.company_id == actor.company_id, UserAccount.branch_id == actor.branch_id, UserAccount.role.in_(['STOCK_MANAGER', 'SALES_OFFICER', 'CASHIER', 'SALES_CASHIER', 'PRODUCTION_MANAGER', 'QUALITY_CONTROL_OFFICER', 'DISPATCH_OFFICER'])))
        if user is None: raise HTTPException(404, 'Staff account not found in this branch')
        if payload.permissions is not None:
            requested = set(payload.permissions)
            if not requested.issubset(BRANCH_MANAGER_ASSIGNABLE_PERMISSIONS):
                raise HTTPException(422, 'One or more assigned permissions are not allowed')
            delegated = set(permissions_for(actor, branch)) | set(ROLE_DEFAULTS.get(payload.role or user.role, []))
            if not requested.issubset(delegated):
                raise HTTPException(403, 'Branch Manager cannot delegate permissions they do not hold')
        if payload.role is not None:
            if payload.role not in {'STOCK_MANAGER', 'SALES_OFFICER', 'CASHIER', 'SALES_CASHIER', 'PRODUCTION_MANAGER', 'QUALITY_CONTROL_OFFICER', 'DISPATCH_OFFICER'}:
                raise HTTPException(403, 'Branch Managers may only assign authorized staff roles')
            user.role = payload.role
        if payload.fullName is not None: user.full_name = payload.fullName.strip()
        if payload.email is not None: user.email = payload.email.strip().lower()
        if payload.active is not None: user.active = payload.active
        if payload.permissions is not None:
            if any(permission not in ASSIGNABLE_PERMISSIONS for permission in payload.permissions): raise HTTPException(422, 'One or more assigned permissions are not allowed')
            user.permissions_json = json.dumps({'custom': True, 'permissions': sorted(set(payload.permissions))})
        session.add(AuditLog(id=str(uuid4()), company_id=actor.company_id, branch_id=actor.branch_id, actor_user_id=actor.id, action='staff_updated', target_user_id=user.id, created_at=now_iso())); session.commit(); session.refresh(user); return to_staff_payload(user)

@app.post('/api/staff/{user_id}/reset-password')
def reset_staff_password(user_id: str, payload: PasswordResetPayload, request: Request) -> dict:
    actor = require_actor(request, {'BRANCH_MANAGER'}, request.headers.get('x-branch-id', ''))
    if len(payload.password) < 8: raise HTTPException(422, 'Password must be at least 8 characters')
    with Session(engine) as session:
        user = session.scalar(select(UserAccount).where(UserAccount.id == user_id, UserAccount.company_id == actor.company_id, UserAccount.branch_id == actor.branch_id, UserAccount.role.in_(['STOCK_MANAGER', 'SALES_OFFICER', 'CASHIER', 'SALES_CASHIER', 'PRODUCTION_MANAGER', 'QUALITY_CONTROL_OFFICER', 'DISPATCH_OFFICER'])))
        if user is None: raise HTTPException(404, 'Staff account not found in this branch')
        user.password_hash = hash_password(payload.password); session.add(AuditLog(id=str(uuid4()), company_id=actor.company_id, branch_id=actor.branch_id, actor_user_id=actor.id, action='staff_password_reset', target_user_id=user.id, created_at=now_iso())); session.commit(); session.refresh(user); return to_staff_payload(user)

@app.get('/api/audit-log')
def audit_log(request: Request, branchId: str = '') -> list[dict]:
    actor = require_actor(request, {'BRANCH_MANAGER'}, branchId)
    with Session(engine) as session:
        rows = session.scalars(select(AuditLog).where(AuditLog.company_id == actor.company_id, AuditLog.branch_id == actor.branch_id).order_by(AuditLog.created_at.desc())).all()
        return [{'id': row.id, 'action': row.action, 'actorUserId': row.actor_user_id, 'targetUserId': row.target_user_id, 'createdAt': row.created_at} for row in rows]

@app.get('/api/company-audit-log')
def company_audit_log(request: Request) -> list[dict]:
    require_hq(request)
    with Session(engine) as session:
        rows = session.scalars(select(AuditLog).where(AuditLog.company_id == 1).order_by(AuditLog.created_at.desc())).all()
        return [{'id': row.id, 'action': row.action, 'actorUserId': row.actor_user_id, 'targetUserId': row.target_user_id, 'createdAt': row.created_at} for row in rows]

@app.post('/api/branch-actions/{action}')
def protected_branch_action(action: str, request: Request) -> dict:
    actor = require_actor(request, BRANCH_ROLES, request.headers.get('x-branch-id', ''))
    allowed = {
        'BRANCH_MANAGER': {'sales', 'quotations', 'invoices', 'payments', 'receipts', 'customers', 'suppliers', 'inventory_view', 'inventory', 'raw_material_view', 'raw_material_manage', 'wip_view', 'finished_goods_view', 'finished_goods_manage', 'stock_movements_view', 'categories_units_manage', 'inventory_reports', 'stock_receipts', 'purchase_receiving', 'purchases', 'stock_adjustments', 'material_release', 'financial_reports', 'system_settings', 'staff_management', 'edit_selling_prices', 'production_view', 'production_create', 'production_edit', 'production_confirm', 'formula_view', 'formula_manage', 'production_history', 'manufacturing_costs'},
        'SALES_OFFICER': {'sales', 'quotations', 'invoices', 'inventory_view', 'limited_reports'},
        'CASHIER': {'invoice_view', 'payments', 'receipts', 'customers', 'payment_reports'},
        'STOCK_MANAGER': {'inventory_view', 'inventory', 'raw_material_view', 'raw_material_manage', 'wip_view', 'finished_goods_view', 'finished_goods_manage', 'stock_movements_view', 'categories_units_manage', 'inventory_reports', 'stock_receipts', 'purchase_receiving', 'purchases', 'stock_adjustments', 'material_release', 'stock_reports'},
        # Kept for existing installations; new accounts should use separate roles.
        'SALES_CASHIER': {'sales', 'quotations', 'invoices', 'payments', 'receipts', 'inventory_view'},
        'PRODUCTION_MANAGER': {'production_view', 'production_create', 'production_edit', 'production_confirm', 'formula_view', 'formula_manage', 'production_history', 'manufacturing_costs', 'inventory_view', 'raw_material_view', 'wip_view', 'finished_goods_view', 'stock_movements_view', 'stock_receipts'},
        'QUALITY_CONTROL_OFFICER': {'production_view', 'quality_view', 'quality_inspect', 'quality_approve', 'production_history'},
        'DISPATCH_OFFICER': {'invoice_view', 'block_release', 'delivery_manage', 'production_history'},
    }
    with Session(engine) as session:
        branch = session.scalar(select(Branch).where(Branch.id == actor.branch_id, Branch.company_id == actor.company_id))
    if branch is None or action not in permissions_for(actor, branch):
        raise HTTPException(403, f'Permission {action} is not assigned to this account')
    return {'allowed': True, 'action': action, 'role': actor.role, 'branchId': actor.branch_id}

def to_payload(company: Company) -> dict:
    try: document_templates = json.loads(company.document_templates_json or '{}')
    except json.JSONDecodeError: document_templates = {}
    try: workspace_colours = json.loads(company.workspace_colours_json or '{}')
    except (TypeError, ValueError): workspace_colours = {}
    if not isinstance(workspace_colours, dict): workspace_colours = {}
    return {'workspaceColours': workspace_colours, 'registeredName': company.registered_name, 'tradingName': company.trading_name, 'category': company.category, 'email': company.email, 'phone': company.phone, 'country': company.country, 'address': company.address, 'currency': company.currency, 'timezone': company.timezone, 'brandColor': company.brand_color, 'tagline': company.tagline, 'logoRef': company.logo_ref, 'secondaryColor': company.secondary_color, 'accentColor': company.accent_color, 'showLogoReceipts': company.show_logo_receipts, 'showLogoInvoices': company.show_logo_invoices, 'useBrandColours': company.use_brand_colours, 'uiTheme': company.ui_theme, 'uiFontScale': company.ui_font_scale, 'uiIconScale': company.ui_icon_scale, 'uiControlScale': company.ui_control_scale, 'industryProfile': company.industry_profile or 'BLOCK_FACTORY_MANUFACTURING', 'documentTemplates': document_templates}

def to_owner_payload(owner: Owner) -> dict:
    return {'fullName': owner.full_name, 'role': owner.role, 'phone': owner.phone, 'email': owner.email, 'identificationType': owner.identification_type, 'idNumber': owner.id_number, 'dateOfBirth': owner.date_of_birth, 'gender': owner.gender, 'photoRef': owner.photo_ref}

def to_owner_security_payload(owner: Owner) -> dict:
    return {'username': owner.username, 'email': owner.email, 'passwordSet': bool(owner.password_hash), 'twoFactorEnabled': owner.two_factor_enabled, 'emailNotifications': owner.email_notifications, 'smsNotifications': owner.sms_notifications, 'recoveryPhone': owner.recovery_phone, 'recoveryEmail': owner.recovery_email}

def to_branch_payload(branch: Branch) -> dict:
    manager_username = ''
    with Session(engine) as session:
        if branch.manager_user_id:
            manager = session.scalar(select(UserAccount).where(UserAccount.id == branch.manager_user_id, UserAccount.company_id == branch.company_id, UserAccount.branch_id == branch.id))
            manager_username = manager.username if manager is not None else ''
    return {'id': branch.id, 'name': branch.name, 'code': branch.code, 'location': branch.location, 'phone': branch.phone, 'manager': branch.manager, 'status': branch.status, 'usersCount': branch.users_count, 'branchType': branch.branch_type, 'email': branch.email, 'managerContact': branch.manager_contact, 'managerUsername': manager_username}

def to_staff_payload(user: UserAccount) -> dict:
    try: permissions = json.loads(user.permissions_json or '[]')
    except json.JSONDecodeError: permissions = []
    if isinstance(permissions, dict): permissions = permissions.get('permissions', [])
    return {'id': user.id, 'username': user.username, 'email': user.email, 'fullName': user.full_name, 'role': user.role, 'branchId': user.branch_id, 'active': user.active, 'createdAt': user.created_at, 'lastLogin': user.last_login, 'permissions': permissions if isinstance(permissions, list) else []}

def permissions_for_user_record(user: UserAccount) -> list[str]:
    try:
        configured = json.loads(user.permissions_json or '[]')
    except json.JSONDecodeError:
        configured = []
    if isinstance(configured, dict):
        configured = configured.get('permissions', [])
    if (
        isinstance(configured, list)
        and user.role in {'HEADMASTER', 'SCHOOL_ADMINISTRATOR'}
        and 'school_setup_manage' in configured
        and 'school_users_manage' not in configured
    ):
        configured = [*configured, 'school_users_manage']
    return sorted(set(configured)) if isinstance(configured, list) else []

def school_user_has_permission(user: UserAccount, required: str) -> bool:
    permissions = set(permissions_for_user_record(user))
    if user.role == 'HEADMASTER' and required in {'reports_view', 'examinations_view', 'examinations_review', 'examinations_approve', 'examinations_publish'}:
        return True
    if required in permissions:
        return True
    if (
        required == 'school_users_manage'
        and user.role in {'HEADMASTER', 'SCHOOL_ADMINISTRATOR'}
        and 'school_setup_manage' in permissions
    ):
        return True
    legacy_manage_permissions = {
        'students_create': 'students_manage',
        'students_edit': 'students_manage',
        'students_delete': 'students_manage',
        'admissions_create': 'admissions_manage',
        'admissions_edit': 'admissions_manage',
        'admissions_delete': 'admissions_manage',
        'school_fees_create': 'school_fees_manage',
        'school_fees_edit': 'school_fees_manage',
        'school_fees_delete': 'school_fees_manage',
        'attendance_create': 'attendance_manage',
        'attendance_edit': 'attendance_manage',
        'attendance_delete': 'attendance_manage',
        'examinations_create': 'examinations_manage',
        'examinations_edit': 'examinations_manage',
        'examinations_delete': 'examinations_manage',
        'timetable_create': 'timetable_manage',
        'timetable_edit': 'timetable_manage',
        'timetable_delete': 'timetable_manage',
        'teachers_create': 'teachers_manage',
        'teachers_edit': 'teachers_manage',
        'teachers_delete': 'teachers_manage',
    }
    return legacy_manage_permissions.get(required) in permissions

def permissions_for_role(role: RoleDefinition) -> list[str]:
    try:
        configured = json.loads(role.permissions_json or '[]')
    except json.JSONDecodeError:
        configured = []
    return sorted(set(configured)) if isinstance(configured, list) else []

def to_role_payload(role_id: str, name: str, description: str, permissions: list[str], system: bool, created_at: str = '') -> dict:
    return {'id': role_id, 'name': name, 'description': description, 'permissions': sorted(set(permissions)), 'system': system, 'createdAt': created_at}

def to_customer_payload(customer: Customer) -> dict:
    return {'id': customer.id, 'branchId': customer.branch_id, 'name': customer.name, 'phone': customer.phone, 'email': customer.email, 'address': customer.address, 'customerType': customer.customer_type, 'creditLimit': customer.credit_limit, 'active': customer.active, 'createdAt': customer.created_at, 'updatedAt': customer.updated_at}

def to_product_payload(product: ProductCatalogItem) -> dict:
    try: unit_conversion = json.loads(product.unit_conversion_json or '{}')
    except json.JSONDecodeError: unit_conversion = {}
    return {
        'id': product.id, 'sku': product.sku, 'barcode': product.barcode, 'name': product.name,
        'category': product.category, 'brand': product.brand, 'productType': product.product_type,
        'variant': product.variant, 'stock': product.stock, 'unit': product.unit, 'price': product.selling_price,
        'inventoryClass': product.inventory_class or 'FINISHED_GOOD', 'purchaseCost': product.purchase_cost or 0,
        'reorderLevel': product.reorder_level or 0, 'reservedStock': product.reserved_stock or 0,
        'supplier': product.supplier or '', 'dimensions': product.dimensions or '', 'blockType': product.block_type or '',
        'unitConversion': unit_conversion if isinstance(unit_conversion, dict) else {},
        'productionBatchRef': product.production_batch_ref or '', 'productionDate': product.production_date or '',
        'processingStage': product.processing_stage or '', 'expectedCompletionDate': product.expected_completion_date or '',
        'damagedQuantity': product.damaged_quantity or 0, 'inventoryStatus': product.inventory_status or 'AVAILABLE',
    }

def to_stock_movement_payload(movement: StockMovementModel) -> dict:
    return {
        'id': movement.id, 'companyId': movement.company_id, 'branchId': movement.branch_id,
        'sku': movement.sku, 'movementType': movement.movement_type, 'quantity': movement.quantity,
        'unit': movement.unit, 'previousBalance': movement.previous_balance, 'newBalance': movement.new_balance,
        'sourceReference': movement.source_reference, 'actorUserId': movement.actor_user_id,
        'timestamp': movement.created_at, 'syncStatus': movement.sync_status,
    }

def to_inventory_config_payload(config: InventoryConfigModel) -> dict:
    return {
        'id': config.id, 'branchId': config.branch_id, 'configType': config.config_type,
        'name': config.name, 'baseUnit': config.base_unit, 'conversionFactor': config.conversion_factor,
        'active': config.active, 'createdAt': config.created_at,
    }

def production_formula_items(session: Session, formula_id: str) -> list[ProductionFormulaItem]:
    return session.scalars(select(ProductionFormulaItem).where(ProductionFormulaItem.formula_id == formula_id).order_by(ProductionFormulaItem.material_sku)).all()

def to_formula_payload(session: Session, formula: ProductionFormula) -> dict:
    items = production_formula_items(session, formula.id)
    return {
        'id': formula.id, 'branchId': formula.branch_id, 'formulaRef': formula.formula_ref,
        'name': formula.name, 'outputSku': formula.output_sku, 'version': formula.version,
        'expectedOutput': formula.expected_output, 'outputUnit': formula.output_unit,
        'active': formula.active, 'createdBy': formula.created_by, 'createdAt': formula.created_at,
        'updatedAt': formula.updated_at,
        'items': [{'materialSku': item.material_sku, 'materialName': item.material_name, 'quantity': item.quantity, 'unit': item.unit, 'conversionFactor': item.conversion_factor, 'unitCostSnapshot': item.unit_cost_snapshot} for item in items],
    }

def production_wastage_for_batch(session: Session, batch_id: str) -> list[ProductionWastage]:
    return session.scalars(select(ProductionWastage).where(ProductionWastage.batch_id == batch_id).order_by(ProductionWastage.created_at)).all()

def to_production_batch_payload(session: Session, batch: ProductionBatch) -> dict:
    try: planned = json.loads(batch.planned_items_json or '[]')
    except json.JSONDecodeError: planned = []
    try: actual = json.loads(batch.actual_items_json or '[]')
    except json.JSONDecodeError: actual = []
    employee = session.scalar(select(UserAccount).where(UserAccount.id == batch.responsible_user_id, UserAccount.company_id == batch.company_id))
    usages = session.scalars(select(ProductionMaterialUsage).where(ProductionMaterialUsage.batch_id == batch.id).order_by(ProductionMaterialUsage.material_sku)).all()
    outputs = session.scalars(select(ProductionOutput).where(ProductionOutput.batch_id == batch.id).order_by(ProductionOutput.created_at)).all()
    wastage = production_wastage_for_batch(session, batch.id)
    return {
        'id': batch.id, 'branchId': batch.branch_id, 'batchNumber': batch.batch_number,
        'productionDate': batch.production_date, 'outputSku': batch.output_sku,
        'formulaId': batch.formula_id, 'formulaVersion': batch.formula_version,
        'expectedOutput': batch.expected_output, 'actualOutput': batch.actual_output,
        'rejectedOutput': batch.rejected_output, 'wipOutput': batch.wip_output,
        'responsibleUserId': batch.responsible_user_id,
        'responsibleUserName': employee.full_name if employee else batch.responsible_user_id,
        'status': batch.status, 'plannedItems': planned, 'actualItems': actual,
        'materialUsage': [{'materialSku': item.material_sku, 'quantity': item.quantity, 'unit': item.unit, 'appliedConversion': item.applied_conversion, 'stockQuantity': item.stock_quantity, 'unitCost': item.unit_cost, 'totalCost': item.total_cost} for item in usages],
        'outputs': [{'outputSku': item.output_sku, 'quantity': item.quantity, 'unit': item.unit, 'outputStatus': item.output_status} for item in outputs],
        'wastage': [{'outputSku': item.output_sku, 'quantity': item.quantity, 'unit': item.unit, 'reason': item.reason, 'responsibleUserId': item.responsible_user_id, 'createdAt': item.created_at} for item in wastage],
        'createdAt': batch.created_at, 'confirmedAt': batch.confirmed_at, 'reversedAt': batch.reversed_at,
    }

def production_unit_conversion(session: Session, company_id: int, branch_id: str, source_unit: str, target_unit: str) -> float:
    source = source_unit.strip().lower()
    target = target_unit.strip().lower()
    if not source or not target or source == target:
        return 1.0
    config = session.scalar(select(InventoryConfigModel).where(
        InventoryConfigModel.company_id == company_id,
        InventoryConfigModel.branch_id == branch_id,
        InventoryConfigModel.config_type == 'UNIT',
        InventoryConfigModel.name.ilike(source_unit.strip()),
        InventoryConfigModel.base_unit.ilike(target_unit.strip()),
        InventoryConfigModel.active == True,
    ))
    if config is None or float(config.conversion_factor) <= 0:
        raise HTTPException(422, f'No explicit unit conversion is configured from {source_unit} to {target_unit}')
    return float(config.conversion_factor)

def formula_item_snapshot(session: Session, actor: UserAccount, payload: ProductionFormulaPayload) -> tuple[ProductCatalogItem, list[dict]]:
    if not payload.name.strip() or not payload.items:
        raise HTTPException(422, 'Formula name and at least one raw material are required')
    if payload.expectedOutput <= 0 or payload.version <= 0:
        raise HTTPException(422, 'Formula version and expected output must be greater than zero')
    output = session.scalar(select(ProductCatalogItem).where(ProductCatalogItem.company_id == actor.company_id, ProductCatalogItem.branch_id == actor.branch_id, ProductCatalogItem.sku == payload.outputSku.strip(), ProductCatalogItem.active == True, ProductCatalogItem.inventory_class == 'FINISHED_GOOD'))
    if output is None:
        raise HTTPException(422, 'Formula output must be an active FINISHED_GOOD in this branch catalogue')
    seen: set[str] = set()
    snapshot: list[dict] = []
    for item in payload.items:
        sku = item.materialSku.strip().upper()
        if sku in seen or item.quantity <= 0:
            raise HTTPException(422, 'Formula materials must be unique and have positive quantities')
        seen.add(sku)
        material = session.scalar(select(ProductCatalogItem).where(ProductCatalogItem.company_id == actor.company_id, ProductCatalogItem.branch_id == actor.branch_id, ProductCatalogItem.sku == sku, ProductCatalogItem.active == True, ProductCatalogItem.inventory_class == 'RAW_MATERIAL'))
        if material is None:
            raise HTTPException(422, f'Formula material {sku} must be an active RAW_MATERIAL in this branch catalogue')
        conversion = production_unit_conversion(session, actor.company_id, actor.branch_id, item.unit, material.unit)
        snapshot.append({'materialSku': material.sku, 'materialName': material.name, 'quantity': float(item.quantity), 'unit': item.unit.strip(), 'conversionFactor': conversion, 'unitCostSnapshot': float(material.purchase_cost or 0)})
    return output, snapshot

def to_purchase_payload(record: PurchaseRecordModel) -> dict:
    try: details = json.loads(record.payload_json or '{}')
    except json.JSONDecodeError: details = {}
    return {'id': record.id, 'purchaseNumber': record.purchase_number, 'branchId': record.branch_id, 'supplier': record.supplier, 'purchaseDate': record.purchase_date, 'reference': record.reference, 'paymentType': record.payment_type, 'subtotal': record.subtotal, 'discount': record.discount, 'total': record.total, 'notes': details.get('notes', ''), 'items': details.get('items', []), 'createdAt': record.created_at}

def to_payment_payload(payment: PaymentRecordModel) -> dict:
    return {'id': payment.id, 'saleId': payment.sale_id, 'branchId': payment.branch_id, 'amount': payment.amount, 'method': payment.method, 'reference': payment.reference, 'verificationStatus': payment.verification_status, 'evidenceNote': payment.evidence_note, 'receiptNumber': payment.receipt_number, 'createdAt': payment.created_at}

def to_receipt_payload(receipt: Optional[ReceiptRecordModel]) -> Optional[dict]:
    if receipt is None:
        return None
    return {'id': receipt.id, 'saleId': receipt.sale_id, 'paymentId': receipt.payment_id, 'receiptNumber': receipt.receipt_number, 'amount': receipt.amount, 'createdAt': receipt.created_at, 'branchId': receipt.branch_id}

def template_for_document(document_templates: dict, document_type: str) -> dict:
    if not isinstance(document_templates, dict):
        return {}
    library = document_templates.get('templates') or document_templates.get('library')
    if isinstance(library, dict):
        key = {'INVOICE': 'Invoice Template', 'QUOTATION': 'Quotation Template', 'RECEIPT': 'Receipt Template'}.get(document_type, 'Invoice Template')
        selected = library.get(key) or library.get(key.replace(' Template', '').lower())
        if isinstance(selected, dict):
            return selected
    return document_templates

def to_sale_payload(record: SaleRecordModel, actor_name: str = '') -> dict:
    try: details = json.loads(record.payload_json or '{}')
    except json.JSONDecodeError: details = {}
    return {'id': record.id, 'saleNumber': record.sale_number, 'documentType': record.document_type, 'branchId': record.branch_id, 'actorUserId': record.actor_user_id, 'actorUserName': actor_name or record.actor_user_id, 'customerName': record.customer_name, 'status': record.status, 'subtotal': record.subtotal, 'discount': record.discount, 'tax': record.tax, 'total': record.total, 'amountPaid': record.amount_paid or 0, 'paymentStatus': record.payment_status or 'UNPAID', 'fulfilmentStatus': record.fulfilment_status or 'AWAITING_PAYMENT', 'createdAt': record.created_at, 'items': details.get('items', []), 'vatPercent': details.get('vatPercent', 0), 'notes': details.get('notes', ''), 'templateId': details.get('templateId', ''), 'templateName': details.get('templateName', ''), 'templateVersion': details.get('templateVersion', 0), 'templateSnapshot': details.get('template', {})}

def to_device_payload(device: DeviceActivation, branch_name: str) -> dict:
    return {'id': device.id, 'branchId': device.branch_id, 'branchName': branch_name, 'deviceScope': device.device_scope, 'deviceName': device.device_name, 'activationCode': device.activation_code, 'deviceType': device.device_type, 'validity': device.validity, 'active': device.active, 'createdAt': device.created_at, 'updatedAt': device.updated_at, 'installationId': device.installation_id, 'hostname': device.hostname, 'operatingSystem': device.operating_system, 'operatingSystemVersion': device.operating_system_version, 'architecture': device.architecture, 'networkInterface': device.network_interface, 'macAddress': device.mac_address, 'localIpAddress': device.local_ip_address, 'applicationVersion': device.application_version, 'activatedByUserId': device.activated_by_user_id, 'registrationStatus': device.registration_status, 'registeredAt': device.registered_at, 'registrationError': device.registration_error}

def ensure_sync_status(session: Session, company_id: int, branch_id: str, device_id: str = 'local-device') -> SyncStatusModel:
    status = session.scalar(select(SyncStatusModel).where(SyncStatusModel.company_id == company_id, SyncStatusModel.branch_id == branch_id))
    if status is None:
        status = SyncStatusModel(id=str(uuid4()), company_id=company_id, branch_id=branch_id, device_id=device_id, sync_state='NEVER_SYNCED', updated_at=now_iso())
        session.add(status)
        session.flush()
    elif device_id and status.device_id != device_id:
        status.device_id = device_id
        status.updated_at = now_iso()
    return status

def to_sync_status_payload(session: Session, status: SyncStatusModel) -> dict:
    pending = len(session.scalars(select(SyncOutboxModel).where(SyncOutboxModel.company_id == status.company_id, or_(SyncOutboxModel.branch_id == status.branch_id, SyncOutboxModel.branch_id == ''), SyncOutboxModel.status == 'PENDING')).all())
    return {
        'branchId': status.branch_id,
        'deviceId': status.device_id,
        'onlineEnabled': status.online_enabled,
        'autoSyncEnabled': status.auto_sync_enabled,
        'intervalMinutes': status.interval_minutes,
        'syncState': status.sync_state,
        'lastSyncAt': status.last_sync_at,
        'lastAttemptAt': status.last_attempt_at,
        'lastError': status.last_error,
        'pendingCount': pending,
        'updatedAt': status.updated_at,
    }

def secure_cloud_postgres_url(cloud_url: str) -> str:
    normalized = cloud_url.replace('postgresql+psycopg://', 'postgresql://', 1)
    parts = urlsplit(normalized)
    if parts.scheme not in {'postgresql', 'postgres'} or not parts.hostname:
        raise RuntimeError('The configured cloud sync endpoint is not a PostgreSQL URL')
    local_hosts = {'localhost', '127.0.0.1', '::1'}
    query = parts.query.split('&') if parts.query else []
    ssl_modes = [
        item.partition('=')[2].lower()
        for item in query
        if item.partition('=')[0].lower() == 'sslmode'
    ]
    if parts.hostname.lower() not in local_hosts and (
        not ssl_modes or any(mode not in {'require', 'verify-ca', 'verify-full'} for mode in ssl_modes)
    ):
        query = [item for item in query if item.partition('=')[0].lower() != 'sslmode']
        query.append('sslmode=require')
    return urlunsplit((parts.scheme, parts.netloc, parts.path, '&'.join(query), parts.fragment))

def school_exam_result_sync_decision(current: dict, incoming: dict) -> str:
    """Prevent stale synchronization from regressing authenticated result workflows."""
    current_submission = current.get('submissionType') == 'EXAM_RESULTS_SUBMISSION'
    incoming_submission = incoming.get('submissionType') == 'EXAM_RESULTS_SUBMISSION'
    if current_submission != incoming_submission:
        return 'CONFLICT'
    if not current_submission:
        return 'ALLOW'

    current_status = str(current.get('status', 'DRAFT'))
    incoming_status = str(incoming.get('status', 'DRAFT'))
    if current_status == incoming_status:
        if json.dumps(current, sort_keys=True, ensure_ascii=False) == json.dumps(
            incoming, sort_keys=True, ensure_ascii=False
        ):
            return 'UNCHANGED'
        return 'ALLOW' if current_status in {'DRAFT', 'RETURNED'} else 'CONFLICT'

    allowed_transitions = {
        ('DRAFT', 'SUBMITTED'),
        ('RETURNED', 'DRAFT'),
        ('RETURNED', 'SUBMITTED'),
        ('SUBMITTED', 'RETURNED'),
        ('SUBMITTED', 'APPROVED'),
        ('APPROVED', 'PUBLISHED'),
    }
    return 'ALLOW' if (current_status, incoming_status) in allowed_transitions else 'CONFLICT'

def verify_school_cloud_identity(cursor, company: Company) -> None:
    """Reject unrelated databases before transferring tenant records."""
    if not company.workspace_id or company.industry_profile != 'SCHOOL_MANAGEMENT':
        raise RuntimeError('Local school workspace identity is missing or invalid.')
    cursor.execute("SET LOCAL lock_timeout = '5s'")
    cursor.execute("SET LOCAL statement_timeout = '30s'")
    cursor.execute("SET LOCAL idle_in_transaction_session_timeout = '120s'")
    cursor.execute('SELECT id, workspace_id, industry_profile FROM public.companies LIMIT 2 FOR SHARE')
    rows = cursor.fetchall()
    if rows and (len(rows) != 1 or tuple(str(value or '') for value in rows[0]) != (
        str(company.id), str(company.workspace_id), company.industry_profile
    )):
        raise RuntimeError('Cloud organization, workspace or industry identity does not match.')




def queue_untracked_school_people(session, company_id):
    """Recover imported people without previous upload history."""
    history = select(SyncOutboxModel.id).where(
        SyncOutboxModel.company_id == SchoolRecord.company_id,
        SyncOutboxModel.entity_id == SchoolRecord.id,
    ).exists()

    records = session.scalars(
        select(SchoolRecord).where(
            SchoolRecord.company_id == company_id,
            SchoolRecord.resource.in_(['students', 'teachers']),
            ~history,
        )
    ).all()

    for record in records:
        enqueue_outbox(
            session,
            company_id=company_id,
            branch_id='',
            entity_type='school_' + record.resource,
            entity_id=record.id,
            operation='RECOVER_MISSING',
            payload=school_record_payload(record),
            idempotency_key=f'school-person-recovery:{company_id}:{record.id}',
        )

    session.flush()
    return len(records)


def queue_untracked_school_accounts(session: Session, company_id: int) -> int:
    history = select(SyncOutboxModel.id).where(
        SyncOutboxModel.company_id == UserAccount.company_id,
        SyncOutboxModel.entity_type == 'school_user_account',
        SyncOutboxModel.entity_id == UserAccount.id,
    ).exists()
    accounts = session.scalars(select(UserAccount).where(
        UserAccount.company_id == company_id,
        UserAccount.branch_id == '',
        ~history,
    )).all()
    for account in accounts:
        enqueue_outbox(
            session, company_id=company_id, branch_id='',
            entity_type='school_user_account', entity_id=account.id,
            operation='RECOVER_MISSING', payload=school_user_account_payload(account),
            idempotency_key=f'school-user-recovery:{company_id}:{account.id}',
        )
    session.flush()
    return len(accounts)


def sync_recovered_school_person(session, cursor, entry):
    """Insert missing people without overwriting cloud records."""

    pending = session.scalars(
        select(SyncOutboxModel).where(
            SyncOutboxModel.company_id == entry.company_id,
            SyncOutboxModel.branch_id == entry.branch_id,
            SyncOutboxModel.entity_type == entry.entity_type,
            SyncOutboxModel.entity_id == entry.entity_id,
            SyncOutboxModel.status == 'PENDING',
        ).order_by(
            SyncOutboxModel.created_at,
            SyncOutboxModel.id,
        )
    ).all()

    def conflict():
        for item in pending:
            if item.conflict_status == 'NONE':
                item.conflict_status = 'REMOTE_NEWER'
        return []

    if not pending:
        return []

    if any(
        item.conflict_status not in {'NONE', 'REMOTE_NEWER'}
        for item in pending
    ):
        return conflict()

    local = session.get(SchoolRecord, entry.entity_id)

    if (
        local is None
        or local.company_id != entry.company_id
        or local.resource not in {'students', 'teachers'}
        or entry.entity_type != 'school_' + local.resource
    ):
        return conflict()

    current = school_record_payload(local)

    def snapshot(payload):
        return (
            payload.get('id'),
            payload.get('resource'),
            payload.get('recordKey'),
            payload.get('active'),
            payload.get('data'),
        )

    expected = snapshot(current)

    if snapshot(json.loads(pending[-1].payload_json)) != expected:
        return conflict()

    def read_remote():
        cursor.execute(
            """
            SELECT id, resource, record_key, active, data_json
            FROM public.school_records
            WHERE company_id = %s
              AND (
                id = %s OR
                (resource = %s AND lower(record_key) = lower(%s))
              )
            FOR UPDATE
            """,
            (
                str(entry.company_id),
                local.id,
                local.resource,
                local.record_key,
            ),
        )
        return cursor.fetchall()

    rows = read_remote()

    if not rows:
        cursor.execute(
            """
            INSERT INTO public.school_records
                (id, company_id, resource, record_key,
                 data_json, active, created_at, updated_at,
                 record_version, sync_status, origin_device_id)
            VALUES
                (%s, %s, %s, %s, %s, %s,
                 CURRENT_TIMESTAMP, CURRENT_TIMESTAMP,
                 1, 'SYNCED', 'local-device')
            ON CONFLICT DO NOTHING
            """,
            (
                local.id,
                str(entry.company_id),
                local.resource,
                local.record_key,
                local.data_json,
                local.active,
            ),
        )

        rows = read_remote()

    if len(rows) != 1:
        return conflict()

    row = rows[0]

    remote = (
        str(row[0]),
        row[1],
        row[2],
        bool(row[3]),
        json.loads(row[4]) if isinstance(row[4], str) else row[4],
    )

    if remote != expected:
        return conflict()

    return pending


def fee_template_snapshot(payload):
    """Compare actual record content, excluding transport timestamps."""
    if not isinstance(payload, dict):
        return None
    data = payload.get('data')
    if (
        payload.get('resource') != 'school-settings'
        or not isinstance(data, dict)
        or data.get('settingsType') != 'FEE_STRUCTURE'
        or not payload.get('id')
        or not payload.get('recordKey')
        or not isinstance(payload.get('active'), bool)
    ):
        return None
    return (
        str(payload['id']),
        payload['recordKey'],
        payload['active'],
        data,
    )


def fee_template_sync_decision(current, queued, acknowledged, remote):
    current_snapshot = fee_template_snapshot(current)

    if (
        current_snapshot is None
        or current_snapshot != fee_template_snapshot(queued)
    ):
        return 'CONFLICT'

    if remote is None:
        return 'UPLOAD' if acknowledged is None else 'CONFLICT'

    remote_snapshot = fee_template_snapshot(remote)

    if remote_snapshot == current_snapshot:
        return 'UNCHANGED'

    if (
        remote_snapshot is not None
        and remote_snapshot[:2] == current_snapshot[:2]
        and remote_snapshot == fee_template_snapshot(acknowledged)
    ):
        return 'UPLOAD'

    return 'CONFLICT'


def sync_school_fee_template(session, cursor, entry):
    """Safely deliver the latest queued fee configuration."""
    pending = session.scalars(
        select(SyncOutboxModel).where(
            SyncOutboxModel.company_id == entry.company_id,
            SyncOutboxModel.branch_id == entry.branch_id,
            SyncOutboxModel.entity_type == entry.entity_type,
            SyncOutboxModel.entity_id == entry.entity_id,
            SyncOutboxModel.status == 'PENDING',
        ).order_by(
            SyncOutboxModel.created_at,
            SyncOutboxModel.id,
        )
    ).all()

    def conflict():
        for item in pending:
            if item.conflict_status in {'NONE', 'REMOTE_NEWER'}:
                item.conflict_status = 'REMOTE_NEWER'
        return []

    if not pending:
        return []

    if any(
        item.conflict_status not in {'NONE', 'REMOTE_NEWER'}
        for item in pending
    ):
        return conflict()

    local = session.get(SchoolRecord, entry.entity_id)

    if local is None or local.company_id != entry.company_id:
        return conflict()

    current = school_record_payload(local)
    snapshot = fee_template_snapshot(current)

    if snapshot is None:
        return conflict()

    for item in pending:
        queued_snapshot = fee_template_snapshot(
            json.loads(item.payload_json)
        )
        if (
            item.operation != 'UPSERT'
            or queued_snapshot is None
            or queued_snapshot[:2] != snapshot[:2]
        ):
            return conflict()

    latest = json.loads(pending[-1].payload_json)

    previous = session.scalar(
        select(SyncOutboxModel).where(
            SyncOutboxModel.company_id == entry.company_id,
            SyncOutboxModel.branch_id == entry.branch_id,
            SyncOutboxModel.entity_type == entry.entity_type,
            SyncOutboxModel.entity_id == entry.entity_id,
            SyncOutboxModel.status == 'SYNCED',
        ).order_by(
            SyncOutboxModel.created_at.desc(),
            SyncOutboxModel.id.desc(),
        ).limit(1)
    )

    acknowledged = (
        json.loads(previous.payload_json)
        if previous is not None else None
    )

    cursor.execute(
        """
        SELECT id, resource, record_key, data_json, active
        FROM public.school_records
        WHERE company_id = %s
          AND (
              id = %s OR
              (resource = %s AND record_key = %s)
          )
        FOR UPDATE
        """,
        (
            str(entry.company_id), local.id,
            local.resource, local.record_key,
        ),
    )

    rows = cursor.fetchall()

    if len(rows) > 1:
        return conflict()

    remote = None

    if rows:
        row = rows[0]
        remote = {
            'id': str(row[0]),
            'resource': row[1],
            'recordKey': row[2],
            'data': (
                json.loads(row[3])
                if isinstance(row[3], str) else row[3]
            ),
            'active': bool(row[4]),
        }

    decision = fee_template_sync_decision(
        current, latest, acknowledged, remote
    )

    if decision == 'CONFLICT':
        return conflict()

    if decision == 'UNCHANGED':
        return pending

    if remote is not None:
        cursor.execute(
            """
            UPDATE public.school_records
            SET data_json = %s,
                active = %s,
                updated_at = CURRENT_TIMESTAMP,
                record_version = record_version + 1,
                sync_status = 'SYNCED'
            WHERE company_id = %s AND id = %s
            """,
            (
                local.data_json, local.active,
                str(entry.company_id), local.id,
            ),
        )
        if cursor.rowcount != 1:
            raise RuntimeError('Fee template changed during synchronization')
    else:
        cursor.execute(
            """
            INSERT INTO public.school_records
                (id, company_id, resource, record_key,
                 data_json, active, created_at, updated_at,
                 record_version, sync_status, origin_device_id)
            VALUES
                (%s, %s, %s, %s, %s, %s,
                 CURRENT_TIMESTAMP, CURRENT_TIMESTAMP,
                 1, 'SYNCED', 'local-device')
            """,
            (
                local.id, str(entry.company_id),
                local.resource, local.record_key,
                local.data_json, local.active,
            ),
        )

    return pending


def sync_school_outbox_entries(session: Session, entries: list[SyncOutboxModel], cloud_url: str) -> int:
    """Deliver School Management records and credential-recovery state to PostgreSQL."""
    import psycopg

    synced = 0
    entries = sorted(entries, key=lambda entry: (SCHOOL_SYNC_PRIORITY.get(entry.entity_type, 9), entry.created_at, entry.id))
    committed_entries: list[SyncOutboxModel] = []
    handled_fee_templates = set()
    handled_recoveries = set()

    def cloud_update_decision(entry, payload, remote, fields):
        if remote is None:
            return 'UPLOAD'
        if str(remote.get('id')) != str(entry.entity_id):
            return 'CONFLICT'

        def snapshot(value):
            return tuple(json.dumps(value.get(field), sort_keys=True, default=str)
                         for field in fields)

        if snapshot(remote) == snapshot(payload):
            return 'UNCHANGED'
        prior = next((item for item in reversed(committed_entries)
                      if item.company_id == entry.company_id
                      and item.entity_type == entry.entity_type
                      and item.entity_id == entry.entity_id), None)
        if prior is None:
            prior = session.scalar(select(SyncOutboxModel).where(
                SyncOutboxModel.company_id == entry.company_id,
                SyncOutboxModel.entity_type == entry.entity_type,
                SyncOutboxModel.entity_id == entry.entity_id,
                SyncOutboxModel.status == 'SYNCED',
            ).order_by(SyncOutboxModel.created_at.desc(), SyncOutboxModel.id.desc()).limit(1))
        if prior and snapshot(remote) == snapshot({
            'id': entry.entity_id, **json.loads(prior.payload_json or '{}'),
        }):
            return 'UPLOAD'
        return 'CONFLICT'

    def apply_cloud_update_decision(entry, decision):
        nonlocal synced
        if decision == 'UNCHANGED':
            committed_entries.append(entry)
            synced += 1
            return False
        if decision == 'CONFLICT':
            entry.conflict_status = 'REMOTE_NEWER'
            return False
        return True

    recovery_keys = {
        (entry.company_id, entry.branch_id,
         entry.entity_type, entry.entity_id)
        for entry in entries
        if entry.operation == 'RECOVER_MISSING'
    }
    with psycopg.connect(secure_cloud_postgres_url(cloud_url), connect_timeout=10) as connection:
        with connection.cursor() as cursor:
            if entries:
                company = session.get(Company, int(entries[0].company_id))
                if company is None:
                    raise RuntimeError('The local school organization is missing from SQLite')
                verify_school_cloud_identity(cursor, company)
                cursor.execute(
                    """
                    INSERT INTO companies
                      (id, registered_name, trading_name, category, email, phone, country,
                       address, currency, timezone, brand_color, tagline, logo_ref,
                       secondary_color, accent_color, document_templates_json,
                       workspace_id,
                       created_at, updated_at, record_version, sync_status, origin_device_id)
                    VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s,
                            CURRENT_TIMESTAMP, CURRENT_TIMESTAMP, 1, 'SYNCED', 'local-device')
                    ON CONFLICT (id) DO NOTHING
                    """,
                    (
                        str(company.id), company.registered_name, company.trading_name,
                        company.category, company.email, company.phone, company.country,
                        company.address, company.currency, company.timezone, company.brand_color,
                        company.tagline, company.logo_ref, company.secondary_color,
                        company.accent_color, company.document_templates_json,
                        company.workspace_id,
                    ),
                )
            print(
                f'[school-sync] Upload batch: {len(entries)} operations',
                flush=True
            )

            for position, entry in enumerate(entries, 1):
                if (
                    school_sync_lock.locked()
                    and school_sync_progress.get('stage') == 'UPLOADING'
                    and school_sync_progress.get('companyId') == entry.company_id
                ):
                    school_sync_progress.update({
                        'uploadProcessed': int(
                            school_sync_progress.get('batchOffset', 0)
                        ) + position - 1,
                        'currentEntityType': entry.entity_type,
                    })
                if position == 1 or position % 25 == 0:
                    print(
                        f'[school-sync] Processing {position}/{len(entries)} '
                        f'({entry.entity_type})',
                        flush=True
                    )

                payload = json.loads(entry.payload_json or '{}')

                recovery_key = (
                    entry.company_id, entry.branch_id,
                    entry.entity_type, entry.entity_id,
                )

                if recovery_key in recovery_keys:
                    if recovery_key not in handled_recoveries:
                        handled_recoveries.add(recovery_key)
                        delivered = sync_recovered_school_person(
                            session, cursor, entry
                        )
                        committed_entries.extend(delivered)
                        synced += len(delivered)
                    continue

                if entry.entity_type == 'school_school_settings':
                    local_record = session.get(SchoolRecord, entry.entity_id)
                    local_data = (
                        json.loads(local_record.data_json)
                        if local_record is not None else {}
                    )
                    queued_data = payload.get('data') or {}

                    if (
                        local_data.get('settingsType') == 'FEE_STRUCTURE'
                        or queued_data.get('settingsType') == 'FEE_STRUCTURE'
                    ):
                        key = (
                            entry.company_id,
                            entry.branch_id,
                            entry.entity_id,
                        )

                        if key not in handled_fee_templates:
                            handled_fee_templates.add(key)
                            delivered = sync_school_fee_template(
                                session, cursor, entry
                            )
                            committed_entries.extend(delivered)
                            synced += len(delivered)

                        continue

                if entry.conflict_status == 'REMOTE_NEWER':
                    continue

                if entry.entity_type == 'school_user_account':
                    if str(payload.get('companyId')) != str(entry.company_id) or payload.get('id') != entry.entity_id:
                        raise RuntimeError('School account workspace identity mismatch')
                    cursor.execute(
                        """SELECT 1 FROM school_account_credentials WHERE company_id=%s
                           AND account_type='STAFF' AND account_id=%s""",
                        (str(entry.company_id), entry.entity_id),
                    )
                    if cursor.fetchone() is None:
                        entry.conflict_status = 'ACCOUNT_CREDENTIAL_MISSING'
                        continue
                    account_fields = (
                        'id', 'branchId', 'username', 'email', 'fullName', 'role',
                        'phone', 'staffRecordId', 'staffId', 'position', 'department',
                        'active', 'permissionsJson',
                    )
                    cursor.execute(
                        """SELECT id, branch_id, username, email, full_name, role,
                                  phone, staff_record_id, staff_id, position, department,
                                  active, permissions_json FROM school_user_accounts
                           WHERE company_id=%s AND (id=%s OR lower(username)=lower(%s))
                           FOR UPDATE""",
                        (str(entry.company_id), entry.entity_id, payload['username']),
                    )
                    account_rows = cursor.fetchall()
                    if len(account_rows) > 1 or (account_rows and account_rows[0][0] != entry.entity_id):
                        entry.conflict_status = 'DUPLICATE_ACCOUNT'
                        continue
                    remote_account = dict(zip(account_fields, account_rows[0])) if account_rows else None
                    if not apply_cloud_update_decision(entry, cloud_update_decision(
                        entry, payload, remote_account, account_fields,
                    )):
                        continue
                    cursor.execute(
                        """INSERT INTO school_user_accounts
                           (id, company_id, branch_id, username, email, full_name, role,
                            phone, staff_record_id, staff_id, position, department,
                            active, permissions_json, created_at)
                           VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s::timestamptz)
                           ON CONFLICT (id) DO UPDATE SET
                             branch_id=EXCLUDED.branch_id, username=EXCLUDED.username,
                             email=EXCLUDED.email, full_name=EXCLUDED.full_name,
                             role=EXCLUDED.role, phone=EXCLUDED.phone,
                             staff_record_id=EXCLUDED.staff_record_id,
                             staff_id=EXCLUDED.staff_id, position=EXCLUDED.position,
                             department=EXCLUDED.department, active=EXCLUDED.active,
                             permissions_json=EXCLUDED.permissions_json,
                             updated_at=CURRENT_TIMESTAMP""",
                        (
                            entry.entity_id, str(entry.company_id), payload['branchId'],
                            payload['username'], payload['email'], payload['fullName'],
                            payload['role'], payload['phone'], payload['staffRecordId'],
                            payload['staffId'], payload['position'], payload['department'],
                            bool(payload['active']), payload['permissionsJson'], payload['createdAt'],
                        ),
                    )
                elif entry.entity_type == 'school_account_credentials':
                    credential_company = str(entry.company_id)

                    if (
                        'companyId' in payload
                        and str(payload['companyId']) != credential_company
                    ):
                        raise RuntimeError(
                            'Credential company identity mismatch'
                        )

                    if str(payload.get('accountId', '')) != str(entry.entity_id):
                        raise RuntimeError(
                            'Credential account identity mismatch'
                        )

                    cursor.execute(
                        """
                        INSERT INTO school_account_credentials
                          (company_id, account_type, account_id, branch_id, role,
                           password_hash, password_version, active, active_version,
                           origin_installation_id, updated_at)
                        VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
                        ON CONFLICT (company_id, account_type, account_id) DO UPDATE SET
                          role = CASE WHEN EXCLUDED.updated_at >= school_account_credentials.updated_at
                            THEN EXCLUDED.role ELSE school_account_credentials.role END,
                          password_hash = CASE WHEN EXCLUDED.password_version > school_account_credentials.password_version
                            THEN EXCLUDED.password_hash ELSE school_account_credentials.password_hash END,
                          password_version = GREATEST(school_account_credentials.password_version, EXCLUDED.password_version),
                          active = CASE WHEN EXCLUDED.active_version > school_account_credentials.active_version
                            THEN EXCLUDED.active ELSE school_account_credentials.active END,
                          active_version = GREATEST(school_account_credentials.active_version, EXCLUDED.active_version),
                          origin_installation_id = CASE WHEN EXCLUDED.updated_at >= school_account_credentials.updated_at
                            THEN EXCLUDED.origin_installation_id ELSE school_account_credentials.origin_installation_id END,
                          updated_at = GREATEST(school_account_credentials.updated_at, EXCLUDED.updated_at)
                        """,
                        (
                            credential_company, payload['accountType'], payload['accountId'],
                            payload.get('branchId', ''), payload.get('role', ''),
                            payload['passwordHash'], int(payload['passwordVersion']),
                            bool(payload['active']), int(payload['activeVersion']),
                            payload.get('originInstallationId', ''), payload['updatedAt'],
                        ),
                    )
                elif entry.entity_type == 'password_recovery_request':
                    cursor.execute(
                        """
                        INSERT INTO password_recovery_requests
                          (id, company_id, branch_id, industry_profile, user_id, status,
                           requested_at, expires_at, installation_id, approved_by,
                           approved_at, rejected_by, rejected_at, failed_attempts)
                        VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
                        ON CONFLICT (id) DO UPDATE SET
                          status = CASE
                            WHEN password_recovery_requests.status IN ('CONSUMED', 'INVALIDATED', 'REJECTED')
                              THEN password_recovery_requests.status
                            WHEN password_recovery_requests.status = 'PENDING'
                              THEN EXCLUDED.status
                            WHEN password_recovery_requests.status = 'APPROVED'
                              AND EXCLUDED.status IN ('CONSUMED', 'INVALIDATED')
                              THEN EXCLUDED.status
                            ELSE password_recovery_requests.status END,
                          approved_by = COALESCE(NULLIF(password_recovery_requests.approved_by, ''), EXCLUDED.approved_by),
                          approved_at = COALESCE(password_recovery_requests.approved_at, EXCLUDED.approved_at),
                          rejected_by = COALESCE(NULLIF(password_recovery_requests.rejected_by, ''), EXCLUDED.rejected_by),
                          rejected_at = COALESCE(password_recovery_requests.rejected_at, EXCLUDED.rejected_at),
                          failed_attempts = GREATEST(password_recovery_requests.failed_attempts, EXCLUDED.failed_attempts)
                        """,
                        (
                            payload['id'], payload['companyId'], payload.get('branchId', ''),
                            payload['industryProfile'], payload['userId'], payload['status'],
                            payload['requestedAt'], payload['expiresAt'], payload['installationId'],
                            payload.get('approvedBy', ''), payload.get('approvedAt') or None,
                            payload.get('rejectedBy', ''), payload.get('rejectedAt') or None,
                            int(payload.get('failedAttempts', 0)),
                        ),
                    )
                elif entry.entity_type == 'account_recovery_code':
                    cursor.execute(
                        """
                        INSERT INTO account_recovery_codes
                          (id, company_id, branch_id, industry_profile, account_type, user_id,
                           request_id, code_hash, created_by, installation_id, created_at,
                           expires_at, consumed_at, revoked_at, failed_attempts)
                        VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
                        ON CONFLICT (id) DO UPDATE SET
                          consumed_at = COALESCE(account_recovery_codes.consumed_at, EXCLUDED.consumed_at),
                          revoked_at = COALESCE(account_recovery_codes.revoked_at, EXCLUDED.revoked_at),
                          failed_attempts = GREATEST(account_recovery_codes.failed_attempts, EXCLUDED.failed_attempts)
                        """,
                        (
                            payload['id'], payload['companyId'], payload.get('branchId', ''),
                            payload['industryProfile'], payload['accountType'], payload.get('userId', ''),
                            payload.get('requestId', ''), payload['codeHash'], payload.get('createdBy', ''),
                            payload.get('installationId', ''), payload['createdAt'],
                            payload.get('expiresAt'), payload.get('consumedAt'), payload.get('revokedAt'),
                            int(payload.get('failedAttempts', 0)),
                        ),
                    )
                elif entry.entity_type == 'account_security_event':
                    cursor.execute(
                        """
                        INSERT INTO account_security_events
                          (id, company_id, branch_id, industry_profile, event_type, user_id,
                           actor_user_id, request_id, source_hash, created_at)
                        VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
                        ON CONFLICT (id) DO NOTHING
                        """,
                        (
                            payload['id'], payload['companyId'], payload.get('branchId', ''),
                            payload.get('industryProfile', ''), payload['eventType'],
                            payload.get('userId', ''), payload.get('actorUserId', ''),
                            payload.get('requestId', ''), payload.get('sourceHash', ''),
                            payload['createdAt'],
                        ),
                    )
                elif entry.entity_type == 'school_profile':
                    cursor.execute(
                        """SELECT id, school_name, school_abbreviation, school_type,
                                  school_levels_json, registration_number, motto, country,
                                  region, district, address, telephone, email, logo_ref,
                                  setup_status FROM school_profiles WHERE company_id=%s FOR UPDATE""",
                        (str(entry.company_id),),
                    )
                    profile_row = cursor.fetchone()
                    remote_profile = None
                    if profile_row:
                        remote_profile = dict(zip((
                            'id', 'schoolName', 'schoolAbbreviation', 'schoolType',
                            'schoolLevels', 'registrationNumber', 'motto', 'country',
                            'region', 'district', 'address', 'telephone', 'email',
                            'logoRef', 'setupStatus',
                        ), profile_row))
                        if isinstance(remote_profile['schoolLevels'], str):
                            remote_profile['schoolLevels'] = json.loads(remote_profile['schoolLevels'])
                    profile_fields = (
                        'id', 'schoolName', 'schoolAbbreviation', 'schoolType',
                        'schoolLevels', 'registrationNumber', 'motto', 'country',
                        'region', 'district', 'address', 'telephone', 'email',
                        'logoRef', 'setupStatus',
                    )
                    if not apply_cloud_update_decision(entry, cloud_update_decision(
                        entry, payload, remote_profile, profile_fields,
                    )):
                        continue
                    cursor.execute(
                        """
                        INSERT INTO school_profiles
                          (id, company_id, school_name, school_abbreviation, school_type, school_levels_json,
                           registration_number, motto, country, region, district, address,
                           telephone, email, logo_ref, setup_status, created_at, updated_at,
                           record_version, sync_status, origin_device_id)
                        VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s,
                                CURRENT_TIMESTAMP, CURRENT_TIMESTAMP, 1, 'SYNCED', 'local-device')
                        ON CONFLICT (company_id) DO UPDATE SET
                          school_name = EXCLUDED.school_name,
                          school_abbreviation = EXCLUDED.school_abbreviation,
                          school_type = EXCLUDED.school_type,
                          school_levels_json = EXCLUDED.school_levels_json,
                          registration_number = EXCLUDED.registration_number, motto = EXCLUDED.motto,
                          country = EXCLUDED.country, region = EXCLUDED.region, district = EXCLUDED.district,
                          address = EXCLUDED.address, telephone = EXCLUDED.telephone,
                          email = EXCLUDED.email, logo_ref = EXCLUDED.logo_ref,
                          setup_status = EXCLUDED.setup_status, updated_at = CURRENT_TIMESTAMP,
                          record_version = school_profiles.record_version + 1, sync_status = 'SYNCED'
                        """,
                        (entry.entity_id, str(entry.company_id), payload.get('schoolName', ''), payload.get('schoolAbbreviation', ''), payload.get('schoolType', ''), json.dumps(payload.get('schoolLevels', [])), payload.get('registrationNumber', ''), payload.get('motto', ''), payload.get('country', ''), payload.get('region', ''), payload.get('district', ''), payload.get('address', ''), payload.get('telephone', ''), payload.get('email', ''), payload.get('logoRef', ''), payload.get('setupStatus', 'IN_PROGRESS')),
                    )
                elif entry.entity_type == 'school_setup_progress':
                    cursor.execute(
                        """SELECT id, step_key, status, completed_at
                           FROM school_setup_progress WHERE company_id=%s AND step_key=%s
                           FOR UPDATE""",
                        (str(entry.company_id), payload.get('stepKey', '')),
                    )
                    progress_row = cursor.fetchone()
                    remote_progress = None if progress_row is None else {
                        'id': progress_row[0], 'stepKey': progress_row[1],
                        'status': progress_row[2],
                        'completedAt': progress_row[3].isoformat() if progress_row[3] else '',
                    }
                    if not apply_cloud_update_decision(entry, cloud_update_decision(
                        entry, {'id': entry.entity_id, **payload}, remote_progress,
                        ('id', 'stepKey', 'status', 'completedAt'),
                    )):
                        continue
                    cursor.execute(
                        """
                        INSERT INTO school_setup_progress
                          (id, company_id, step_key, status, completed_at, created_at, updated_at,
                           record_version, sync_status, origin_device_id)
                        VALUES (%s, %s, %s, %s, NULLIF(%s, '')::timestamptz, CURRENT_TIMESTAMP,
                                CURRENT_TIMESTAMP, 1, 'SYNCED', 'local-device')
                        ON CONFLICT (company_id, step_key) DO UPDATE SET
                          status = EXCLUDED.status, completed_at = EXCLUDED.completed_at,
                          updated_at = CURRENT_TIMESTAMP,
                          record_version = school_setup_progress.record_version + 1,
                          sync_status = 'SYNCED'
                        """,
                        (entry.entity_id, str(entry.company_id), payload.get('stepKey', ''), payload.get('status', 'NOT_STARTED'), payload.get('completedAt', '')),
                    )
                elif entry.entity_type == 'academic_year':
                    cursor.execute(
                        """SELECT id, name, start_date, end_date, period_type, active
                           FROM academic_years WHERE id=%s AND company_id=%s FOR UPDATE""",
                        (entry.entity_id, str(entry.company_id)),
                    )
                    year_row = cursor.fetchone()
                    remote_year = None if year_row is None else dict(zip(
                        ('id', 'name', 'startDate', 'endDate', 'periodType', 'isActive'),
                        (year_row[0], year_row[1], str(year_row[2]), str(year_row[3]), year_row[4], bool(year_row[5])),
                    ))
                    if not apply_cloud_update_decision(entry, cloud_update_decision(
                        entry, payload, remote_year,
                        ('id', 'name', 'startDate', 'endDate', 'periodType', 'isActive'),
                    )):
                        continue
                    cursor.execute(
                        """
                        INSERT INTO academic_years
                          (id, company_id, name, start_date, end_date, period_type, active,
                           created_at, updated_at, record_version, sync_status, origin_device_id)
                        VALUES (%s, %s, %s, %s::date, %s::date, %s, %s, CURRENT_TIMESTAMP,
                                CURRENT_TIMESTAMP, 1, 'SYNCED', 'local-device')
                        ON CONFLICT (id) DO UPDATE SET
                          name = EXCLUDED.name, start_date = EXCLUDED.start_date,
                          end_date = EXCLUDED.end_date, period_type = EXCLUDED.period_type,
                          active = EXCLUDED.active, updated_at = CURRENT_TIMESTAMP,
                          record_version = academic_years.record_version + 1, sync_status = 'SYNCED'
                        """,
                        (entry.entity_id, str(entry.company_id), payload.get('name', ''), payload.get('startDate', ''), payload.get('endDate', ''), payload.get('periodType', 'TERMS'), bool(payload.get('isActive', False))),
                    )
                elif entry.entity_type == 'academic_term':
                    cursor.execute(
                        """SELECT id, academic_year_id, name, start_date, end_date,
                                  sort_order, active, is_current
                           FROM academic_terms WHERE id=%s AND company_id=%s FOR UPDATE""",
                        (entry.entity_id, str(entry.company_id)),
                    )
                    term_row = cursor.fetchone()
                    remote_term = None if term_row is None else dict(zip(
                        ('id', 'academicYearId', 'name', 'startDate', 'endDate',
                         'sortOrder', 'active', 'isCurrent'),
                        (term_row[0], term_row[1], term_row[2], str(term_row[3]),
                         str(term_row[4]), term_row[5], bool(term_row[6]), bool(term_row[7])),
                    ))
                    if not apply_cloud_update_decision(entry, cloud_update_decision(
                        entry, payload, remote_term,
                        ('id', 'academicYearId', 'name', 'startDate', 'endDate',
                         'sortOrder', 'active', 'isCurrent'),
                    )):
                        continue
                    cursor.execute(
                        """
                        INSERT INTO academic_terms
                          (id, company_id, academic_year_id, name, start_date, end_date,
                           sort_order, active, is_current, created_at, updated_at,
                           record_version, sync_status, origin_device_id)
                        VALUES (%s, %s, %s, %s, %s::date, %s::date, %s, %s, %s,
                                CURRENT_TIMESTAMP, CURRENT_TIMESTAMP, 1, 'SYNCED', 'local-device')
                        ON CONFLICT (id) DO UPDATE SET
                          academic_year_id = EXCLUDED.academic_year_id, name = EXCLUDED.name,
                          start_date = EXCLUDED.start_date, end_date = EXCLUDED.end_date,
                          sort_order = EXCLUDED.sort_order, active = EXCLUDED.active,
                          is_current = EXCLUDED.is_current, updated_at = CURRENT_TIMESTAMP,
                          record_version = academic_terms.record_version + 1, sync_status = 'SYNCED'
                        """,
                        (entry.entity_id, str(entry.company_id), payload.get('academicYearId', ''), payload.get('name', ''), payload.get('startDate', ''), payload.get('endDate', ''), int(payload.get('sortOrder', 0)), bool(payload.get('active', True)), bool(payload.get('isCurrent', False))),
                    )
                elif entry.entity_type == 'school_fee_assignment_key':
                    cursor.execute(
                        """SELECT fee_record_id FROM school_fee_assignment_keys
                           WHERE company_id=%s AND assignment_key=%s""",
                        (str(entry.company_id), payload['assignmentKey']),
                    )
                    existing_assignment = cursor.fetchone()
                    if (
                        existing_assignment is not None
                        and existing_assignment[0] != payload['feeRecordId']
                    ):
                        entry.conflict_status = 'DUPLICATE_FEE_ASSIGNMENT'
                        continue
                    cursor.execute(
                        """INSERT INTO school_fee_assignment_keys
                           (id, company_id, fee_record_id, assignment_key)
                           VALUES (%s, %s, %s, %s)
                           ON CONFLICT (company_id, fee_record_id)
                           DO UPDATE SET assignment_key=EXCLUDED.assignment_key""",
                        (
                            payload['id'], str(entry.company_id),
                            payload['feeRecordId'], payload['assignmentKey'],
                        ),
                    )
                    cursor.execute(
                        """SELECT assignment_key FROM school_fee_assignment_keys
                           WHERE company_id=%s AND fee_record_id=%s""",
                        (str(entry.company_id), payload['feeRecordId']),
                    )
                    saved_assignment = cursor.fetchone()
                    if (
                        saved_assignment is None
                        or saved_assignment[0] != payload['assignmentKey']
                    ):
                        entry.conflict_status = 'DUPLICATE_FEE_ASSIGNMENT'
                        continue
                elif entry.entity_type == 'school_fee_payment':
                    payment = payload['payment']

                    # Verify the student dependency before uploading payment.
                    student_id = payment['studentId']
                    company_id = str(entry.company_id)

                    cursor.execute(
                        '''
                        SELECT id FROM school_records
                        WHERE company_id=%s AND id=%s
                          AND resource='students'
                        ''',
                        (company_id, student_id),
                    )

                    if cursor.fetchone() is None:
                        student = session.get(SchoolRecord, student_id)

                        if (
                            student is None
                            or str(student.company_id) != company_id
                            or student.resource != 'students'
                        ):
                            raise RuntimeError(
                                'Payment student dependency missing locally'
                            )

                        # Never overwrite an existing cloud identity.
                        cursor.execute(
                            '''
                            INSERT INTO school_records
                              (id, company_id, resource, record_key,
                               data_json, active, created_at, updated_at,
                               record_version, sync_status, origin_device_id)
                            VALUES
                              (%s, %s, %s, %s, %s, %s,
                               CURRENT_TIMESTAMP, CURRENT_TIMESTAMP,
                               1, 'SYNCED', 'local-device')
                            ON CONFLICT DO NOTHING
                            ''',
                            (
                                student.id, company_id,
                                student.resource, student.record_key,
                                student.data_json, student.active,
                            ),
                        )

                        cursor.execute(
                            '''
                            SELECT id FROM school_records
                            WHERE company_id=%s AND resource='students'
                              AND (id=%s OR lower(record_key)=lower(%s))
                            ''',
                            (company_id, student.id, student.record_key),
                        )

                        matches = cursor.fetchall()

                        if len(matches) != 1 or matches[0][0] != student.id:
                            raise RuntimeError(
                                'Payment student cloud identity conflict'
                            )

                        print(
                            '[school-sync] Missing student dependency recovered',
                            flush=True,
                        )

                    cursor.execute('SAVEPOINT school_financial_operation')
                    cursor.execute(
                        """INSERT INTO school_fee_payments
                           (id, company_id, student_id, academic_year_id, term_id,
                            receipt_number, amount_pesewas, method, transaction_reference,
                            notes, cashier_id, cashier_name, installation_id,
                            idempotency_key, payload_fingerprint, status, snapshot_json, created_at)
                           VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s::json, %s)
                           ON CONFLICT (id) DO NOTHING""",
                        (
                            payment['id'], str(entry.company_id), payment['studentId'],
                            payment['snapshot'].get('academicYearId', ''),
                            payment['snapshot'].get('termId', ''),
                            payment['receiptNumber'], int(payment['amountPesewas']),
                            payment['method'], payment.get('transactionReference', ''),
                            payment.get('notes', ''),
                            payment['cashierId'], payment['cashierName'],
                            payment['snapshot'].get('installationId', ''),
                            payment.get('idempotencyKey', payment['id']),
                            payment.get('payloadFingerprint', ''),
                            payment['status'].upper(),
                            json.dumps(payment['snapshot'], ensure_ascii=False),
                            payment['createdAt'],
                        ),
                    )
                    cursor.execute(
                        """SELECT company_id, student_id, receipt_number, amount_pesewas,
                                  method, idempotency_key, payload_fingerprint
                           FROM school_fee_payments WHERE id=%s""",
                        (payment['id'],),
                    )
                    saved_payment = cursor.fetchone()
                    expected_payment = (
                        str(entry.company_id), payment['studentId'], payment['receiptNumber'],
                        int(payment['amountPesewas']), payment['method'],
                        payment.get('idempotencyKey', payment['id']),
                        payment.get('payloadFingerprint', ''),
                    )
                    if saved_payment != expected_payment:
                        entry.conflict_status = 'PAYMENT_IDENTITY_CONFLICT'
                        cursor.execute('ROLLBACK TO SAVEPOINT school_financial_operation')
                        cursor.execute('RELEASE SAVEPOINT school_financial_operation')
                        continue
                    for allocation in payload.get('allocations', []):
                        cursor.execute(
                            """INSERT INTO school_fee_payment_allocations
                               (id, company_id, payment_id, fee_record_id, amount_pesewas, created_at)
                               VALUES (%s, %s, %s, %s, %s, %s)
                               ON CONFLICT (payment_id, fee_record_id) DO NOTHING""",
                            (
                                allocation['id'], str(entry.company_id), payment['id'],
                                allocation['feeRecordId'], int(allocation['amountPesewas']),
                                payment['createdAt'],
                            ),
                        )
                        cursor.execute(
                            """SELECT amount_pesewas FROM school_fee_payment_allocations
                               WHERE payment_id=%s AND fee_record_id=%s""",
                            (payment['id'], allocation['feeRecordId']),
                        )
                        saved_allocation = cursor.fetchone()
                        if saved_allocation is None or int(saved_allocation[0]) != int(allocation['amountPesewas']):
                            entry.conflict_status = 'PAYMENT_ALLOCATION_CONFLICT'
                            break
                    if entry.conflict_status != 'NONE':
                        cursor.execute('ROLLBACK TO SAVEPOINT school_financial_operation')
                        cursor.execute('RELEASE SAVEPOINT school_financial_operation')
                        continue
                    cursor.execute('RELEASE SAVEPOINT school_financial_operation')
                elif entry.entity_type == 'school_fee_payment_reversal':
                    cursor.execute('SAVEPOINT school_financial_operation')
                    cursor.execute(
                        """INSERT INTO school_fee_payment_reversals
                           (id, company_id, payment_id, reason, reversed_by, reversed_by_name, created_at)
                           VALUES (%s, %s, %s, %s, %s, %s, %s)
                           ON CONFLICT (payment_id) DO NOTHING""",
                        (
                            payload['id'], str(entry.company_id), payload['paymentId'],
                            payload['reason'], payload['reversedBy'],
                            payload['reversedByName'], payload['createdAt'],
                        ),
                    )
                    cursor.execute(
                        """SELECT id, reason, reversed_by, created_at
                           FROM school_fee_payment_reversals WHERE payment_id=%s""",
                        (payload['paymentId'],),
                    )
                    saved_reversal = cursor.fetchone()
                    expected_reversal = (
                        payload['id'], payload['reason'], payload['reversedBy'],
                    )
                    saved_created = saved_reversal[3].isoformat() if saved_reversal and hasattr(saved_reversal[3], 'isoformat') else str(saved_reversal[3]) if saved_reversal else ''
                    expected_created = datetime.fromisoformat(payload['createdAt'].replace('Z', '+00:00')).isoformat()
                    if saved_reversal is None or saved_reversal[:3] != expected_reversal or saved_created != expected_created:
                        entry.conflict_status = 'PAYMENT_REVERSAL_CONFLICT'
                        cursor.execute('ROLLBACK TO SAVEPOINT school_financial_operation')
                        cursor.execute('RELEASE SAVEPOINT school_financial_operation')
                        continue
                    cursor.execute(
                        """UPDATE school_fee_payments SET status='REVERSED'
                           WHERE id=%s AND company_id=%s AND status='COMPLETED'""",
                        (payload['paymentId'], str(entry.company_id)),
                    )
                    cursor.execute('RELEASE SAVEPOINT school_financial_operation')
                elif entry.entity_type.startswith('school_'):
                    record = payload if payload.get('resource') else {}
                    resource = str(record.get('resource') or entry.entity_type.removeprefix('school_').replace('_', '-'))
                    record_key = str(record.get('recordKey', entry.entity_id))
                    record_data = record.get('data', {})
                    if resource == 'assessment-structures' and record_data.get('status') == 'ACTIVE':
                        scope = ':'.join(str(record_data.get(field) or '') for field in ('yearId', 'termId', 'classId'))
                        cursor.execute('SELECT pg_advisory_xact_lock(hashtextextended(%s, 0))',
                                       (f'{entry.company_id}:assessment:{scope}',))
                        cursor.execute(
                            """SELECT id FROM school_records WHERE company_id=%s
                               AND resource='assessment-structures' AND active=TRUE
                               AND id<>%s AND data_json::jsonb->>'status'='ACTIVE'
                               AND data_json::jsonb->>'yearId'=%s
                               AND data_json::jsonb->>'termId'=%s
                               AND data_json::jsonb->>'classId'=%s LIMIT 1""",
                            (str(entry.company_id), entry.entity_id,
                             str(record_data.get('yearId') or ''), str(record_data.get('termId') or ''),
                             str(record_data.get('classId') or '')),
                        )
                        if cursor.fetchone():
                            entry.conflict_status = 'ASSESSMENT_STRUCTURE_CONFLICT'
                            continue
                    data_json = json.dumps(record_data, ensure_ascii=False)
                    active = bool(record.get('active', True))
                    cursor.execute(
                        """SELECT id, resource, record_key, data_json, active
                           FROM school_records WHERE company_id=%s AND
                             (id=%s OR (resource=%s AND lower(record_key)=lower(%s)))
                           FOR UPDATE""",
                        (str(entry.company_id), entry.entity_id, resource, record_key),
                    )
                    matching_rows = cursor.fetchall()
                    if len(matching_rows) > 1 or (
                        matching_rows and matching_rows[0][0] != entry.entity_id
                    ):
                        entry.conflict_status = 'DUPLICATE_STAFF_ID' if resource == 'teachers' else 'REMOTE_NEWER'
                        continue
                    if matching_rows:
                        remote_row = matching_rows[0]
                        remote_data = remote_row[3]
                        if isinstance(remote_data, str):
                            remote_data = json.loads(remote_data)
                        remote_snapshot = (remote_row[1], remote_row[2], remote_data, bool(remote_row[4]))
                        incoming_snapshot = (resource, record_key, record_data, active)
                        if remote_snapshot == incoming_snapshot:
                            committed_entries.append(entry)
                            synced += 1
                            continue
                        prior = next((item for item in reversed(committed_entries)
                            if item.company_id == entry.company_id and item.entity_type == entry.entity_type
                            and item.entity_id == entry.entity_id), None)
                        if prior is None:
                            prior = session.scalar(select(SyncOutboxModel).where(
                                SyncOutboxModel.company_id == entry.company_id,
                                SyncOutboxModel.entity_type == entry.entity_type,
                                SyncOutboxModel.entity_id == entry.entity_id,
                                SyncOutboxModel.status == 'SYNCED',
                            ).order_by(SyncOutboxModel.created_at.desc(), SyncOutboxModel.id.desc()).limit(1))
                        if prior is None:
                            entry.conflict_status = 'REMOTE_NEWER'
                            continue
                        prior_payload = json.loads(prior.payload_json or '{}')
                        prior_snapshot = (
                            prior_payload.get('resource'), prior_payload.get('recordKey'),
                            prior_payload.get('data'), bool(prior_payload.get('active', True)),
                        )
                        if remote_snapshot != prior_snapshot:
                            entry.conflict_status = 'REMOTE_NEWER'
                            continue
                    if resource == 'exam-results':
                        cursor.execute(
                            """SELECT id, data_json, active FROM school_records
                               WHERE company_id = %s AND id = %s""",
                            (str(entry.company_id), entry.entity_id),
                        )
                        existing_result = cursor.fetchone()
                        if existing_result is None:
                            cursor.execute(
                                """SELECT id, data_json, active FROM school_records
                                   WHERE company_id = %s AND resource = %s
                                     AND upper(record_key) = upper(%s) LIMIT 1""",
                                (str(entry.company_id), resource, record_key),
                            )
                            existing_result = cursor.fetchone()
                        if existing_result is not None:
                            if existing_result[0] != entry.entity_id:
                                entry.conflict_status = 'REMOTE_NEWER'
                                continue
                            existing_data = existing_result[1]
                            if isinstance(existing_data, str):
                                try:
                                    existing_data = json.loads(existing_data)
                                except json.JSONDecodeError:
                                    existing_data = {}
                            decision = school_exam_result_sync_decision(
                                existing_data if isinstance(existing_data, dict) else {},
                                record_data if isinstance(record_data, dict) else {},
                            )
                            protected_status = (
                                existing_data.get('status')
                                if isinstance(existing_data, dict)
                                else ''
                            )
                            if decision == 'CONFLICT' or (
                                protected_status in {'SUBMITTED', 'APPROVED', 'PUBLISHED'}
                                and bool(existing_result[2]) != active
                            ):
                                entry.conflict_status = 'REMOTE_NEWER'
                                continue
                            if decision == 'UNCHANGED':
                                committed_entries.append(entry)
                                synced += 1
                                continue
                    if resource == 'teachers':
                        cursor.execute(
                            """
                            SELECT id FROM school_records
                            WHERE company_id = %s AND resource = %s
                              AND upper(record_key) = upper(%s) AND id <> %s
                            LIMIT 1
                            """,
                            (str(entry.company_id), resource, record_key, entry.entity_id),
                        )
                        if cursor.fetchone() is not None:
                            entry.conflict_status = 'DUPLICATE_STAFF_ID'
                            continue
                    cursor.execute(
                        """
                        UPDATE school_records SET resource = %s, record_key = %s, data_json = %s,
                          active = %s, updated_at = CURRENT_TIMESTAMP,
                          record_version = record_version + 1, sync_status = 'SYNCED'
                        WHERE company_id = %s AND id = %s
                        """,
                        (resource, record_key, data_json, active, str(entry.company_id), entry.entity_id),
                    )
                    if cursor.rowcount:
                        committed_entries.append(entry)
                        synced += 1
                        continue
                    if resource == 'teachers':
                        cursor.execute(
                            """
                            INSERT INTO school_records
                              (id, company_id, resource, record_key, data_json, active, created_at,
                               updated_at, record_version, sync_status, origin_device_id)
                            VALUES (%s, %s, %s, %s, %s, %s, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP,
                                    1, 'SYNCED', 'local-device')
                            ON CONFLICT (company_id, resource, record_key) DO NOTHING
                            """,
                            (entry.entity_id, str(entry.company_id), resource, record_key, data_json, active),
                        )
                        cursor.execute(
                            """
                            SELECT id FROM school_records
                            WHERE company_id = %s AND resource = %s
                              AND upper(record_key) = upper(%s)
                            LIMIT 1
                            """,
                            (str(entry.company_id), resource, record_key),
                        )
                        existing = cursor.fetchone()
                        if existing is None or existing[0] != entry.entity_id:
                            entry.conflict_status = 'DUPLICATE_STAFF_ID'
                            continue
                    else:
                        cursor.execute(
                            """
                            INSERT INTO school_records
                              (id, company_id, resource, record_key, data_json, active, created_at,
                               updated_at, record_version, sync_status, origin_device_id)
                            VALUES (%s, %s, %s, %s, %s, %s, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP,
                                    1, 'SYNCED', 'local-device')
                            ON CONFLICT DO NOTHING
                            """,
                            (entry.entity_id, str(entry.company_id), resource, record_key, data_json, active),
                        )
                        cursor.execute(
                            """SELECT id, data_json, active FROM school_records
                               WHERE company_id=%s AND resource=%s
                                 AND lower(record_key)=lower(%s)""",
                            (str(entry.company_id), resource, record_key),
                        )
                        saved_row = cursor.fetchone()
                        if saved_row is None or saved_row[0] != entry.entity_id or (
                            json.loads(saved_row[1]) if isinstance(saved_row[1], str)
                            else saved_row[1]
                        ) != record_data or bool(saved_row[2]) != active:
                            entry.conflict_status = 'REMOTE_NEWER'
                            continue
                else:
                    continue
                committed_entries.append(entry)
                synced += 1
        connection.commit()
    processed_at = now_iso()
    for entry in committed_entries:
        entry.status = 'SYNCED'
        entry.conflict_status = 'NONE'
        entry.processed_at = processed_at
    return synced

def pull_school_cloud_changes(session: Session, company_id: int, cloud_url: str) -> tuple[int, int]:
    """Apply newer tenant-scoped cloud records locally without overwriting pending edits."""
    import psycopg

    def cloud_iso(value) -> str:
        return value.isoformat() if hasattr(value, 'isoformat') else str(value or '')

    def remote_is_newer(remote, local: str) -> bool:
        remote_text = cloud_iso(remote)
        if not local: return True
        try:
            return datetime.fromisoformat(remote_text.replace('Z', '+00:00')) > datetime.fromisoformat(local.replace('Z', '+00:00'))
        except ValueError:
            return remote_text > local

    def pending_edit(entity_id: str) -> SyncOutboxModel | None:
        return session.scalar(select(SyncOutboxModel).where(
            SyncOutboxModel.company_id == company_id,
            SyncOutboxModel.entity_id == entity_id,
            SyncOutboxModel.status == 'PENDING',
        ).limit(1))

    pulled = 0
    conflicts = 0
    company_key = str(company_id)
    with psycopg.connect(secure_cloud_postgres_url(cloud_url), connect_timeout=10) as connection:
        with connection.cursor() as cursor:
            company = session.get(Company, company_id)
            if company is None:
                raise RuntimeError('Local school organization is missing.')
            verify_school_cloud_identity(cursor, company)
            cursor.execute('SELECT id, school_name, school_abbreviation, school_type, school_levels_json, registration_number, motto, country, region, district, address, telephone, email, logo_ref, setup_status, created_at, updated_at FROM school_profiles WHERE company_id=%s', (company_key,))
            for row in cursor.fetchall():
                local = session.scalar(select(SchoolProfile).where(SchoolProfile.company_id == company_id))
                if local is not None and not remote_is_newer(row[16], local.updated_at): continue
                pending = pending_edit(local.id if local else row[0])
                if pending:
                    pending.conflict_status = 'REMOTE_NEWER'; conflicts += 1; continue
                if local is None:
                    local = SchoolProfile(id=row[0], company_id=company_id, created_at=cloud_iso(row[15])); session.add(local)
                (local.school_name, local.school_abbreviation, local.school_type, local.school_levels_json, local.registration_number,
                 local.motto, local.country, local.region, local.district, local.address, local.telephone,
                 local.email, local.logo_ref, local.setup_status, local.updated_at) = (*row[1:15], cloud_iso(row[16]))
                company = session.get(Company, company_id)
                if company:
                    company.registered_name = local.school_name; company.trading_name = local.school_name
                    company.category = 'Education'; company.industry_profile = 'SCHOOL_MANAGEMENT'
                pulled += 1

            cursor.execute('SELECT id, step_key, status, completed_at, created_at, updated_at FROM school_setup_progress WHERE company_id=%s ORDER BY created_at', (company_key,))
            for row in cursor.fetchall():
                local = session.scalar(select(SchoolSetupProgress).where(SchoolSetupProgress.company_id == company_id, SchoolSetupProgress.step_key == row[1]))
                if local is not None and not remote_is_newer(row[5], local.updated_at): continue
                pending = pending_edit(local.id if local else row[0])
                if pending:
                    pending.conflict_status = 'REMOTE_NEWER'; conflicts += 1; continue
                if local is None: local = SchoolSetupProgress(id=row[0], company_id=company_id, step_key=row[1]); session.add(local)
                local.status = row[2]; local.completed_at = cloud_iso(row[3]); local.updated_at = cloud_iso(row[5]); pulled += 1

            cursor.execute('SELECT id, name, start_date, end_date, period_type, active, created_at, updated_at FROM academic_years WHERE company_id=%s ORDER BY start_date', (company_key,))
            for row in cursor.fetchall():
                local = session.get(AcademicYear, row[0])
                if local is not None and not remote_is_newer(row[7], local.updated_at): continue
                pending = pending_edit(row[0])
                if pending:
                    pending.conflict_status = 'REMOTE_NEWER'; conflicts += 1; continue
                if local is None: local = AcademicYear(id=row[0], company_id=company_id, created_at=cloud_iso(row[6])); session.add(local)
                local.name = row[1]; local.start_date = row[2].isoformat(); local.end_date = row[3].isoformat()
                local.period_type = row[4]; local.active = row[5]; local.updated_at = cloud_iso(row[7]); pulled += 1

            session.flush()
            cursor.execute('SELECT id, academic_year_id, name, start_date, end_date, sort_order, active, is_current, created_at, updated_at FROM academic_terms WHERE company_id=%s ORDER BY start_date', (company_key,))
            for row in cursor.fetchall():
                if session.get(AcademicYear, row[1]) is None: continue
                local = session.get(AcademicTerm, row[0])
                if local is not None and not remote_is_newer(row[9], local.updated_at): continue
                pending = pending_edit(row[0])
                if pending:
                    pending.conflict_status = 'REMOTE_NEWER'; conflicts += 1; continue
                if local is None: local = AcademicTerm(id=row[0], company_id=company_id, academic_year_id=row[1], created_at=cloud_iso(row[8])); session.add(local)
                local.academic_year_id = row[1]; local.name = row[2]; local.start_date = row[3].isoformat(); local.end_date = row[4].isoformat()
                local.sort_order = row[5]; local.active = row[6]; local.is_current = row[7]; local.updated_at = cloud_iso(row[9]); pulled += 1

            cursor.execute('SELECT id, resource, record_key, data_json, active, created_at, updated_at FROM school_records WHERE company_id=%s ORDER BY created_at', (company_key,))
            for row in cursor.fetchall():
                local = session.get(SchoolRecord, row[0])
                if local is None:
                    local = session.scalar(select(SchoolRecord).where(SchoolRecord.company_id == company_id, SchoolRecord.resource == row[1], SchoolRecord.record_key == row[2]))
                remote_data = row[3]
                if isinstance(remote_data, str):
                    try:
                        remote_data = json.loads(remote_data)
                    except json.JSONDecodeError:
                        remote_data = {}
                if local is not None and local.id == row[0]:
                    try:
                        local_data = json.loads(local.data_json or '{}')
                    except json.JSONDecodeError:
                        local_data = {}
                    if (local.resource, local.record_key, local_data, bool(local.active)) == (
                        row[1], row[2], remote_data, bool(row[4])
                    ):
                        # Equal contents are not a conflict even if cloud and
                        # device clocks disagree about updated_at.
                        continue
                if (
                    local is not None
                    and local.company_id == company_id
                    and local.resource == 'school-settings'
                    and json.loads(local.data_json).get('settingsType')
                        == 'FEE_STRUCTURE'
                    and pending_edit(local.id)
                ):
                    # Defer fee-template conflicts to the locked upload check.
                    continue

                if local is not None and not remote_is_newer(row[6], local.updated_at): continue
                pending = pending_edit(local.id if local else row[0])
                if pending:
                    prior = session.scalar(select(SyncOutboxModel).where(
                        SyncOutboxModel.company_id == company_id,
                        SyncOutboxModel.entity_id == pending.entity_id,
                        SyncOutboxModel.status == 'SYNCED',
                    ).order_by(SyncOutboxModel.created_at.desc(), SyncOutboxModel.id.desc()).limit(1))
                    if prior is not None:
                        acknowledged = json.loads(prior.payload_json or '{}')
                        if (acknowledged.get('resource'), acknowledged.get('recordKey'),
                            acknowledged.get('data'), bool(acknowledged.get('active', True))) == (
                            row[1], row[2], remote_data, bool(row[4])
                        ):
                            continue
                    pending.conflict_status = 'REMOTE_NEWER'; conflicts += 1; continue
                if local is not None and row[1] == 'exam-results':
                    try:
                        local_data = json.loads(local.data_json or '{}')
                    except json.JSONDecodeError:
                        local_data = {}
                    local_data = local_data if isinstance(local_data, dict) else {}
                    remote_record_data = remote_data if isinstance(remote_data, dict) else {}
                    decision = school_exam_result_sync_decision(
                        local_data,
                        remote_record_data,
                    )
                    if decision == 'CONFLICT':
                        conflicts += 1
                        continue
                    if decision == 'UNCHANGED':
                        if (
                            local_data.get('status') in {'SUBMITTED', 'APPROVED', 'PUBLISHED'}
                            and local.active != row[4]
                        ):
                            conflicts += 1
                            continue
                        local.updated_at = cloud_iso(row[6])
                        continue
                if local is None: local = SchoolRecord(id=row[0], company_id=company_id, created_at=cloud_iso(row[5])); session.add(local)
                local.resource = row[1]; local.record_key = row[2]
                local.data_json = json.dumps(remote_data, ensure_ascii=False)
                local.active = row[4]; local.updated_at = cloud_iso(row[6]); pulled += 1

            cursor.execute(
                """SELECT a.id, a.branch_id, a.username, a.email, a.full_name,
                          a.role, a.phone, a.staff_record_id, a.staff_id,
                          a.position, a.department, a.active, a.permissions_json,
                          a.created_at, c.password_hash, c.password_version,
                          c.active_version
                   FROM school_user_accounts a
                   JOIN school_account_credentials c ON c.company_id=a.company_id
                     AND c.account_type='STAFF' AND c.account_id=a.id
                   WHERE a.company_id=%s ORDER BY a.created_at""",
                (company_key,),
            )
            account_fields = (
                'id', 'branchId', 'username', 'email', 'fullName', 'role',
                'phone', 'staffRecordId', 'staffId', 'position', 'department',
                'active', 'permissionsJson', 'createdAt',
            )
            for row in cursor.fetchall():
                remote = dict(zip(account_fields, row[:14]))
                remote['createdAt'] = cloud_iso(remote['createdAt'])
                local_user = session.get(UserAccount, row[0])
                if local_user is None:
                    duplicate = session.scalar(select(UserAccount.id).where(
                        UserAccount.company_id == company_id,
                        func.lower(UserAccount.username) == str(row[2]).lower(),
                    ).limit(1))
                    if duplicate:
                        conflicts += 1
                        continue
                    if row[7] and session.get(SchoolRecord, row[7]) is None:
                        conflicts += 1
                        continue
                    if not row[14]:
                        conflicts += 1
                        continue
                    local_user = UserAccount(
                        id=row[0], company_id=company_id, branch_id=row[1],
                        username=row[2], email=row[3], full_name=row[4], role=row[5],
                        phone=row[6], staff_record_id=row[7], staff_id=row[8],
                        position=row[9], department=row[10], active=bool(row[11]),
                        permissions_json=row[12], created_at=remote['createdAt'],
                        password_hash=row[14], password_version=int(row[15]),
                        active_version=int(row[16]),
                    )
                    session.add(local_user)
                    pulled += 1
                else:
                    current = school_user_account_payload(local_user)
                    if any(current.get(key) != remote.get(key) for key in account_fields if key != 'createdAt'):
                        pending = session.scalar(select(SyncOutboxModel).where(
                            SyncOutboxModel.company_id == company_id,
                            SyncOutboxModel.entity_type == 'school_user_account',
                            SyncOutboxModel.entity_id == row[0],
                            SyncOutboxModel.status == 'PENDING',
                        ).limit(1))
                        if pending:
                            pending.conflict_status = 'REMOTE_NEWER'
                            conflicts += 1
                            continue
                        prior = session.scalar(select(SyncOutboxModel).where(
                            SyncOutboxModel.company_id == company_id,
                            SyncOutboxModel.entity_type == 'school_user_account',
                            SyncOutboxModel.entity_id == row[0],
                            SyncOutboxModel.status == 'SYNCED',
                        ).order_by(SyncOutboxModel.created_at.desc()).limit(1))
                        previous = json.loads(prior.payload_json) if prior else None
                        if previous is None or any(current.get(key) != previous.get(key)
                                                   for key in account_fields if key != 'createdAt'):
                            conflicts += 1
                            continue
                        for field, value in (
                            ('branch_id', row[1]), ('username', row[2]), ('email', row[3]),
                            ('full_name', row[4]), ('role', row[5]), ('phone', row[6]),
                            ('staff_record_id', row[7]), ('staff_id', row[8]),
                            ('position', row[9]), ('department', row[10]),
                            ('active', bool(row[11])), ('permissions_json', row[12]),
                        ):
                            setattr(local_user, field, value)
                        pulled += 1
                    if int(row[15]) > (local_user.password_version or 0):
                        local_user.password_hash = row[14]
                        local_user.password_version = int(row[15])
                    elif int(row[15]) == (local_user.password_version or 0) and row[14] != local_user.password_hash:
                        conflicts += 1
                    if int(row[16]) > (local_user.active_version or 0):
                        local_user.active_version = int(row[16])
                        local_user.active = bool(row[11])
                snapshot = json.dumps(remote, sort_keys=True, ensure_ascii=False)
                enqueue_outbox(session, company_id=company_id, branch_id='',
                    entity_type='school_user_account', entity_id=row[0],
                    operation='REMOTE_APPLIED', payload=remote,
                    idempotency_key='school-user-remote:' + row[0] + ':'
                        + hashlib.sha256(snapshot.encode('utf-8')).hexdigest()[:32])
                session.flush()
                remote_history = session.scalar(select(SyncOutboxModel).where(
                    SyncOutboxModel.idempotency_key == 'school-user-remote:' + row[0] + ':'
                    + hashlib.sha256(snapshot.encode('utf-8')).hexdigest()[:32]
                ))
                if remote_history and remote_history.status == 'PENDING':
                    remote_history.status = 'SYNCED'
                    remote_history.processed_at = now_iso()

            cursor.execute(
                """SELECT id, student_id, academic_year_id, term_id, receipt_number,
                          amount_pesewas, method, transaction_reference, notes, cashier_id,
                          cashier_name, installation_id, idempotency_key, payload_fingerprint,
                          status, snapshot_json, created_at
                   FROM school_fee_payments WHERE company_id=%s ORDER BY created_at""",
                (company_key,),
            )
            for row in cursor.fetchall():
                local = session.get(SchoolFeePayment, row[0])
                if local is None:
                    pending = pending_edit(row[0])
                    if pending:
                        pending.conflict_status = 'REMOTE_PAYMENT_ID_COLLISION'
                        conflicts += 1
                        continue
                    local = SchoolFeePayment(
                        id=row[0],
                        company_id=company_id,
                        student_id=row[1],
                        academic_year_id=row[2],
                        term_id=row[3],
                        receipt_number=row[4],
                        amount_pesewas=int(row[5]),
                        method=row[6],
                        transaction_reference=row[7] or '',
                        notes=row[8] or '',
                        cashier_id=row[9],
                        cashier_name=row[10],
                        installation_id=row[11],
                        idempotency_key=row[12],
                        payload_fingerprint=row[13],
                        status=row[14],
                        snapshot_json=json.dumps(row[15] or {}, ensure_ascii=False),
                        created_at=cloud_iso(row[16]),
                    )
                    session.add(local)
                    pulled += 1
                    continue
                immutable_local = (
                    local.company_id, local.student_id, local.academic_year_id,
                    local.term_id, local.receipt_number, local.amount_pesewas,
                    local.method, local.idempotency_key, local.payload_fingerprint,
                )
                immutable_remote = (
                    company_id, row[1], row[2], row[3], row[4], int(row[5]),
                    row[6], row[12], row[13],
                )
                if immutable_local != immutable_remote:
                    conflicts += 1
                    pending = pending_edit(local.id)
                    if pending:
                        pending.conflict_status = 'REMOTE_PAYMENT_CONFLICT'
                    continue
                if row[14] == 'REVERSED' and local.status != 'REVERSED':
                    pending = pending_edit(local.id)
                    if pending:
                        pending.conflict_status = 'REMOTE_PAYMENT_REVERSAL'
                        conflicts += 1
                    else:
                        local.status = 'REVERSED'
                        pulled += 1

            cursor.execute(
                """SELECT id, payment_id, fee_record_id, amount_pesewas, created_at
                   FROM school_fee_payment_allocations WHERE company_id=%s""",
                (company_key,),
            )
            for row in cursor.fetchall():
                local = session.get(SchoolFeePaymentAllocation, row[0])
                if local is None:
                    existing = session.scalar(select(SchoolFeePaymentAllocation).where(
                        SchoolFeePaymentAllocation.payment_id == row[1],
                        SchoolFeePaymentAllocation.fee_record_id == row[2],
                    ))
                    if existing:
                        if existing.amount_pesewas != int(row[3]):
                            conflicts += 1
                        continue
                    session.add(SchoolFeePaymentAllocation(
                        id=row[0],
                        company_id=company_id,
                        payment_id=row[1],
                        fee_record_id=row[2],
                        amount_pesewas=int(row[3]),
                        created_at=cloud_iso(row[4]),
                    ))
                    pulled += 1

            cursor.execute(
                """SELECT id, payment_id, reason, reversed_by, reversed_by_name, created_at
                   FROM school_fee_payment_reversals WHERE company_id=%s""",
                (company_key,),
            )
            for row in cursor.fetchall():
                local = session.get(SchoolFeePaymentReversal, row[0])
                if local is None:
                    existing = session.scalar(select(SchoolFeePaymentReversal).where(
                        SchoolFeePaymentReversal.payment_id == row[1],
                    ))
                    if existing:
                        if (
                            existing.reason != row[2]
                            or existing.reversed_by != row[3]
                        ):
                            conflicts += 1
                        continue
                    session.add(SchoolFeePaymentReversal(
                        id=row[0],
                        company_id=company_id,
                        payment_id=row[1],
                        reason=row[2],
                        reversed_by=row[3],
                        reversed_by_name=row[4],
                        created_at=cloud_iso(row[5]),
                    ))
                    local_payment = session.get(SchoolFeePayment, row[1])
                    if local_payment:
                        local_payment.status = 'REVERSED'
                    pulled += 1

            cursor.execute(
                """SELECT id, fee_record_id, amount_pesewas, created_at
                   FROM school_fee_legacy_balances WHERE company_id=%s""",
                (company_key,),
            )
            for row in cursor.fetchall():
                local = session.scalar(select(SchoolFeeLegacyBalance).where(
                    SchoolFeeLegacyBalance.company_id == company_id,
                    SchoolFeeLegacyBalance.fee_record_id == row[1],
                ))
                if local is None:
                    session.add(SchoolFeeLegacyBalance(
                        id=row[0],
                        company_id=company_id,
                        fee_record_id=row[1],
                        amount_pesewas=int(row[2]),
                        created_at=cloud_iso(row[3]),
                    ))
                    pulled += 1
                elif local.amount_pesewas != int(row[2]):
                    conflicts += 1

            cursor.execute(
                """SELECT id, fee_record_id, assignment_key
                   FROM school_fee_assignment_keys WHERE company_id=%s""",
                (company_key,),
            )
            for row in cursor.fetchall():
                local = session.scalar(select(SchoolFeeAssignmentKey).where(
                    SchoolFeeAssignmentKey.company_id == company_id,
                    SchoolFeeAssignmentKey.fee_record_id == row[1],
                ))
                if local is None:
                    duplicate = session.scalar(select(SchoolFeeAssignmentKey.id).where(
                        SchoolFeeAssignmentKey.company_id == company_id,
                        SchoolFeeAssignmentKey.assignment_key == row[2],
                    ))
                    if duplicate:
                        conflicts += 1
                        continue
                    session.add(SchoolFeeAssignmentKey(
                        id=row[0],
                        company_id=company_id,
                        fee_record_id=row[1],
                        assignment_key=row[2],
                    ))
                    pulled += 1
                elif local.assignment_key != row[2]:
                    conflicts += 1
    session.commit()
    return pulled, conflicts

def now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()

RECOVERY_CODE_COUNT = 8
STAFF_RECOVERY_CODE_TTL_MINUTES = 15
STAFF_RECOVERY_REQUEST_TTL_HOURS = 24
RECOVERY_CODE_MAX_FAILURES = 5
RECOVERY_SOURCE_MAX_ATTEMPTS = 10
RECOVERY_SOURCE_WINDOW_MINUTES = 15

def normalize_recovery_code(code: str) -> str:
    return re.sub(r'[-\s]', '', code).upper()

def hash_recovery_code(code: str) -> str:
    return hashlib.sha256(normalize_recovery_code(code).encode('utf-8')).hexdigest()

def recovery_source_hash(request: Request, identifier: str = '') -> str:
    client_host = request.client.host if request.client else ''
    user_agent = request.headers.get('user-agent', '')[:200]
    normalized_identifier = identifier.strip().lower()
    value = f'{client_host}|{user_agent}|{normalized_identifier}'
    return hashlib.sha256(value.encode('utf-8')).hexdigest()

def record_account_security_event(
    session: Session,
    *,
    company_id: int,
    event_type: str,
    industry_profile: str = 'SCHOOL_MANAGEMENT',
    user_id: str = '',
    actor_user_id: str = '',
    request_id: str = '',
    source_hash: str = '',
) -> None:
    created_at = now_iso()
    event = AccountSecurityEvent(
        id=str(uuid4()),
        company_id=company_id,
        branch_id='',
        industry_profile=industry_profile,
        event_type=event_type,
        user_id=user_id,
        actor_user_id=actor_user_id,
        request_id=request_id,
        source_hash=source_hash,
        created_at=created_at,
    )
    session.add(event)
    session.add(AuditLog(
        id=str(uuid4()),
        company_id=company_id,
        branch_id='',
        actor_user_id=actor_user_id or 'ANONYMOUS',
        action=f'account_{event_type.lower()}',
        target_user_id=user_id,
        created_at=created_at,
    ))
    enqueue_outbox(
        session,
        company_id=company_id,
        branch_id='',
        entity_type='account_security_event',
        entity_id=event.id,
        operation='UPSERT',
        payload={
            'id': event.id,
            'companyId': str(company_id),
            'branchId': '',
            'industryProfile': industry_profile,
            'eventType': event_type,
            'userId': user_id,
            'actorUserId': actor_user_id,
            'requestId': request_id,
            'sourceHash': source_hash,
            'createdAt': created_at,
        },
        idempotency_key=f'account-security-event:{event.id}',
    )

def recovery_source_is_limited(
    session: Session,
    *,
    company_id: int,
    industry_profile: str,
    source_hash: str,
    event_type: str,
    limit: int = RECOVERY_SOURCE_MAX_ATTEMPTS,
) -> bool:
    threshold = (
        datetime.now(timezone.utc)
        - timedelta(minutes=RECOVERY_SOURCE_WINDOW_MINUTES)
    ).isoformat()
    count = session.scalar(select(func.count(AccountSecurityEvent.id)).where(
        AccountSecurityEvent.company_id == company_id,
        AccountSecurityEvent.industry_profile == industry_profile,
        AccountSecurityEvent.event_type == event_type,
        AccountSecurityEvent.source_hash == source_hash,
        AccountSecurityEvent.created_at >= threshold,
    )) or 0
    return int(count) >= limit

def issue_recovery_codes(
    session: Session,
    *,
    company_id: int,
    account_type: str,
    user_id: str,
    created_by: str,
    request_id: str = '',
    expires_at: str = '',
    industry_profile: str = 'SCHOOL_MANAGEMENT',
) -> list[str]:
    installation_id = get_installation_id(session)
    codes: list[str] = []
    for _ in range(RECOVERY_CODE_COUNT):
        raw_code = secrets.token_hex(16).upper()
        code = '-'.join(raw_code[index:index + 8] for index in range(0, 32, 8))
        codes.append(code)
        recovery = AccountRecoveryCode(
            id=str(uuid4()),
            company_id=company_id,
            branch_id='',
            industry_profile=industry_profile,
            account_type=account_type,
            user_id=user_id,
            request_id=request_id,
            code_hash=hash_recovery_code(code),
            created_by=created_by,
            installation_id=installation_id,
            created_at=now_iso(),
            expires_at=expires_at,
            consumed_at='',
            revoked_at='',
            failed_attempts=0,
        )
        session.add(recovery)
        enqueue_recovery_code(session, recovery)
    return codes

def issue_staff_recovery_code(
    session: Session,
    *,
    company_id: int,
    industry_profile: str,
    user_id: str,
    request_id: str,
    created_by: str,
    expires_at: str,
) -> str:
    installation_id = get_installation_id(session)
    raw_code = secrets.token_hex(16).upper()
    code = '-'.join(raw_code[index:index + 8] for index in range(0, 32, 8))
    recovery = AccountRecoveryCode(
        id=str(uuid4()),
        company_id=company_id,
        branch_id='',
        industry_profile=industry_profile,
        account_type='STAFF',
        user_id=user_id,
        request_id=request_id,
        code_hash=hash_recovery_code(code),
        created_by=created_by,
        installation_id=installation_id,
        created_at=now_iso(),
        expires_at=expires_at,
        consumed_at='',
        revoked_at='',
        failed_attempts=0,
    )
    session.add(recovery)
    enqueue_recovery_code(session, recovery)
    return code

def invalidate_owner_sessions(owner_id: int) -> None:
    for token, session_owner_id in list(owner_sessions.items()):
        if session_owner_id == owner_id:
            owner_sessions.pop(token, None)

def invalidate_school_user_sessions(user_id: str) -> None:
    for token, session_user_id in list(school_user_sessions.items()):
        if session_user_id == user_id:
            school_user_sessions.pop(token, None)

def enqueue_outbox(session: Session, *, company_id: int, branch_id: str, entity_type: str, entity_id: str, operation: str, payload: dict, idempotency_key: str) -> None:
    existing = session.scalar(select(SyncOutboxModel.id).where(SyncOutboxModel.idempotency_key == idempotency_key))
    if existing is None:
        session.add(SyncOutboxModel(
            id=str(uuid4()), company_id=company_id, branch_id=branch_id,
            entity_type=entity_type, entity_id=entity_id, operation=operation,
            payload_json=json.dumps(payload, default=str), idempotency_key=idempotency_key,
            status='PENDING', created_at=now_iso(),
        ))


def school_user_account_payload(user: UserAccount) -> dict:
    return {
        'id': user.id, 'companyId': str(user.company_id), 'branchId': user.branch_id,
        'username': user.username, 'email': user.email, 'fullName': user.full_name,
        'role': user.role, 'phone': user.phone,
        'staffRecordId': user.staff_record_id, 'staffId': user.staff_id,
        'position': user.position, 'department': user.department,
        'active': bool(user.active), 'permissionsJson': user.permissions_json,
        'createdAt': user.created_at,
    }


def enqueue_school_user_account(session: Session, user: UserAccount) -> None:
    enqueue_outbox(
        session, company_id=user.company_id, branch_id='',
        entity_type='school_user_account', entity_id=user.id, operation='UPSERT',
        payload=school_user_account_payload(user),
        idempotency_key=f'school-user-account:{user.id}:{uuid4()}',
    )

def enqueue_school_credential(
    session: Session,
    *,
    company_id: int,
    account_type: str,
    account_id: str,
    branch_id: str,
    role: str,
    password_hash: str,
    password_version: int,
    active: bool,
    active_version: int,
) -> None:
    company = session.get(Company, company_id)
    if company is None or company.industry_profile != 'SCHOOL_MANAGEMENT':
        return
    updated_at = now_iso()
    payload = {
        'companyId': str(company_id),
        'accountType': account_type,
        'accountId': account_id,
        'branchId': branch_id,
        'role': role,
        'passwordHash': password_hash,
        'passwordVersion': password_version,
        'active': active,
        'activeVersion': active_version,
        'originInstallationId': get_installation_id(session),
        'updatedAt': updated_at,
    }
    enqueue_outbox(
        session,
        company_id=company_id,
        branch_id='',
        entity_type='school_account_credentials',
        entity_id=account_id,
        operation='UPSERT',
        payload=payload,
        idempotency_key=f'credential:{account_type}:{account_id}:{password_version}:{active_version}:{updated_at}',
    )

def enqueue_recovery_request(session: Session, recovery: PasswordRecoveryRequest) -> None:
    payload = {
        'id': recovery.id,
        'companyId': str(recovery.company_id),
        'branchId': recovery.branch_id,
        'industryProfile': recovery.industry_profile,
        'userId': recovery.user_id,
        'status': recovery.status,
        'requestedAt': recovery.requested_at,
        'expiresAt': recovery.expires_at,
        'installationId': recovery.installation_id,
        'approvedBy': recovery.approved_by,
        'approvedAt': recovery.approved_at,
        'rejectedBy': recovery.rejected_by,
        'rejectedAt': recovery.rejected_at,
        'failedAttempts': recovery.failed_attempts,
    }
    enqueue_outbox(
        session,
        company_id=recovery.company_id,
        branch_id='',
        entity_type='password_recovery_request',
        entity_id=recovery.id,
        operation='UPSERT',
        payload=payload,
        idempotency_key=f'recovery-request:{recovery.id}:{recovery.status}:{recovery.approved_at}:{recovery.rejected_at}:{recovery.failed_attempts}',
    )

def enqueue_recovery_code(session: Session, recovery: AccountRecoveryCode) -> None:
    payload = {
        'id': recovery.id,
        'companyId': str(recovery.company_id),
        'branchId': recovery.branch_id,
        'industryProfile': recovery.industry_profile,
        'accountType': recovery.account_type,
        'userId': recovery.user_id,
        'requestId': recovery.request_id,
        'codeHash': recovery.code_hash,
        'createdBy': recovery.created_by,
        'installationId': recovery.installation_id,
        'createdAt': recovery.created_at,
        'expiresAt': recovery.expires_at or None,
        'consumedAt': recovery.consumed_at or None,
        'revokedAt': recovery.revoked_at or None,
        'failedAttempts': recovery.failed_attempts,
    }
    enqueue_outbox(
        session,
        company_id=recovery.company_id,
        branch_id='',
        entity_type='account_recovery_code',
        entity_id=recovery.id,
        operation='UPSERT',
        payload=payload,
        idempotency_key=f'recovery-code:{recovery.id}:{recovery.consumed_at}:{recovery.revoked_at}:{recovery.failed_attempts}',
    )

def revoke_account_recovery_codes(
    session: Session,
    statement,
    revoked_at: str,
) -> None:
    for recovery in session.scalars(statement).all():
        recovery.revoked_at = revoked_at
        enqueue_recovery_code(session, recovery)

def invalidate_account_recovery_requests(
    session: Session,
    statement,
) -> None:
    for recovery_request in session.scalars(statement).all():
        recovery_request.status = 'INVALIDATED'
        enqueue_recovery_request(session, recovery_request)

def record_stock_movement(session: Session, *, product: ProductCatalogItem, actor_user_id: str, movement_type: str, quantity: float, source_reference: str = '') -> StockMovementModel:
    previous = float(product.stock) - float(quantity)
    movement_id = str(uuid4())
    idempotency_key = f'stock-movement:{movement_id}'
    movement = StockMovementModel(
        id=movement_id, company_id=product.company_id, branch_id=product.branch_id,
        sku=product.sku, movement_type=movement_type, quantity=float(quantity), unit=product.unit,
        previous_balance=previous, new_balance=float(product.stock), source_reference=source_reference,
        actor_user_id=actor_user_id, idempotency_key=idempotency_key, sync_status='PENDING', created_at=now_iso(),
    )
    session.add(movement)
    enqueue_outbox(
        session, company_id=product.company_id, branch_id=product.branch_id,
        entity_type='stock_movement', entity_id=movement.id, operation='CREATE',
        payload={
            'id': movement.id, 'sku': product.sku, 'movementType': movement_type,
            'quantity': float(quantity), 'unit': product.unit, 'previousBalance': previous,
            'newBalance': float(product.stock), 'sourceReference': source_reference,
            'actorUserId': actor_user_id, 'createdAt': movement.created_at,
        }, idempotency_key=idempotency_key,
    )
    return movement

def hash_password(password: str) -> str:
    salt = os.urandom(16)
    digest = hashlib.pbkdf2_hmac('sha256', password.encode('utf-8'), salt, 210_000)
    return f'pbkdf2_sha256$210000${salt.hex()}${digest.hex()}'

def permissions_for(user: UserAccount, branch: Branch) -> list[str]:
    defaults = ROLE_DEFAULTS
    if user.role != 'BRANCH_MANAGER' and user.permissions_json:
        try:
            configured_user = json.loads(user.permissions_json)
            if isinstance(configured_user, dict) and configured_user.get('custom') is True:
                configured_permissions = configured_user.get('permissions', [])
                return sorted(set(configured_permissions)) if isinstance(configured_permissions, list) else []
            if isinstance(configured_user, list):
                if configured_user:
                    return sorted(set(configured_user))
        except json.JSONDecodeError:
            pass
    with Session(engine) as role_session:
        role_definition = role_session.scalar(select(RoleDefinition).where(RoleDefinition.company_id == user.company_id, RoleDefinition.id == user.role))
        if role_definition is not None:
            return permissions_for_role(role_definition)
    if user.role == 'BRANCH_MANAGER' and branch.permissions_json:
        try:
            configured = json.loads(branch.permissions_json)
            if isinstance(configured, dict):
                enabled = [key for key, value in configured.items() if value]
                if enabled:
                    if user.role == 'BRANCH_MANAGER' and 'staff_management' not in enabled: enabled.append('staff_management')
                    return enabled
        except json.JSONDecodeError:
            pass
    return defaults.get(user.role, [])

def require_any_permission(request: Request, allowed_roles: set[str], branch_id: str, permissions: set[str]) -> UserAccount:
    actor = require_actor(request, allowed_roles, branch_id)
    with Session(engine) as session:
        branch = session.scalar(select(Branch).where(Branch.id == branch_id, Branch.company_id == actor.company_id))
    if branch is None or not permissions.intersection(permissions_for(actor, branch)):
        labels = ', '.join(sorted(permissions))
        raise HTTPException(403, f'One of these permissions is required: {labels}')
    return actor

def require_actor(request: Request, allowed_roles: set[str], branch_id: str, permission: Optional[str] = None) -> UserAccount:
    user_id = request.headers.get('x-user-id', '')
    if not user_id or not branch_id: raise HTTPException(401, 'Authenticated branch user and branch are required')
    with Session(engine) as session:
        user = session.scalar(select(UserAccount).where(UserAccount.id == user_id, UserAccount.company_id == 1, UserAccount.branch_id == branch_id, UserAccount.active == True))
        if user is None: raise HTTPException(403, 'User is not authorized for this branch')
        if user.role not in allowed_roles: raise HTTPException(403, 'This role is not authorized for the requested operation')
        if permission:
            branch = session.scalar(select(Branch).where(Branch.id == branch_id, Branch.company_id == user.company_id))
            if branch is None or permission not in permissions_for(user, branch):
                raise HTTPException(403, f'Permission {permission} is not assigned to this account')
        return user

def create_owner_session(owner: Owner) -> dict:
    token = secrets.token_urlsafe(32)
    owner_sessions[token] = owner.id
    return {
        'token': token,
        'ownerId': owner.id,
        'companyId': owner.company_id,
        'fullName': owner.full_name,
        'username': owner.username,
        'role': 'OWNER',
    }

def require_hq(request: Request, allow_initial_setup: bool = False) -> None:
    if workspace_industry == 'BEVERAGE_WATER_MANUFACTURING':
        _require_industry_authority(request)
    token = request.headers.get('x-owner-session', '')
    owner_id = owner_sessions.get(token)
    if owner_id is not None:
        with Session(engine) as session:
            owner = session.scalar(select(Owner).where(Owner.id == owner_id, Owner.company_id == 1))
            if owner is not None and owner.password_hash:
                company = session.get(Company, owner.company_id)
                if company and company.industry_profile == 'SCHOOL_MANAGEMENT' and device_activation_enforced():
                    profile = session.scalar(select(SchoolProfile).where(SchoolProfile.company_id == owner.company_id))
                    if profile and profile.setup_status == 'COMPLETED':
                        installation_id = get_installation_id(session)
                        device = session.scalar(select(DeviceActivation).where(
                            DeviceActivation.company_id == owner.company_id,
                            DeviceActivation.installation_id == installation_id,
                        ))
                        allowed, _, reason = school_account_device_authorization(session, device, f'OWNER:{owner.id}')
                        if not allowed:
                            raise HTTPException(403, f'Device activation required: {reason}')
                return
        owner_sessions.pop(token, None)
    if allow_initial_setup:
        with Session(engine) as session:
            owner = session.scalar(select(Owner).order_by(Owner.id))
            if owner is None or not owner.password_hash:
                return
    raise HTTPException(403, 'Owner authentication is required to access Company Setup')

def require_authenticated_owner(request: Request) -> int:
    token = request.headers.get('x-owner-session', '').strip()
    owner_id = owner_sessions.get(token)
    if not token or owner_id is None:
        raise HTTPException(401, 'Authenticated owner is required')
    with Session(engine) as session:
        owner = session.scalar(select(Owner).where(Owner.id == owner_id, Owner.company_id == 1))
        if owner is None or not owner.password_hash:
            owner_sessions.pop(token, None)
            raise HTTPException(401, 'Owner session is no longer valid')
        return owner.id

def current_industry_profile(session: Session, company_id: int) -> str:
    company = session.get(Company, company_id)
    return company.industry_profile if company and company.industry_profile else ''

def complete_recovery_password(
    request: Request,
    *,
    code: str,
    password: str,
    account_type: str,
) -> dict:
    if len(password) < 8 or len(password) > 1024:
        raise HTTPException(422, 'Password must be between 8 and 1024 characters')
    normalized_code = normalize_recovery_code(code)
    code_has_valid_format = bool(re.fullmatch(r'[A-F0-9]{32}', normalized_code))

    source_hash = recovery_source_hash(request)
    event_type = (
        'OWNER_RECOVERY_CODE_ATTEMPT'
        if account_type == 'OWNER'
        else 'STAFF_RECOVERY_CODE_ATTEMPT'
    )
    now = now_iso()
    user_id = ''
    owner_id: int | None = None
    with Session(engine) as session:
        company = session.get(Company, 1)
        if company is None:
            raise HTTPException(400, 'Recovery code is invalid or expired')
        industry = current_industry_profile(session, company.id)
        owner = None
        if account_type == 'OWNER':
            owner = session.scalar(select(Owner).where(Owner.company_id == company.id).order_by(Owner.id))
            if owner is not None:
                owner_id = owner.id
                user_id = str(owner.id)
        if recovery_source_is_limited(
            session,
            company_id=company.id,
            industry_profile=industry,
            source_hash=source_hash,
            event_type=event_type,
        ):
            record_account_security_event(
                session,
                company_id=company.id,
                industry_profile=industry,
                event_type=f'{event_type}_RATE_LIMITED',
                source_hash=source_hash,
            )
            session.commit()
            raise HTTPException(429, 'Too many recovery attempts. Try again later.')

        record_account_security_event(
            session,
            company_id=company.id,
            industry_profile=industry,
            event_type=event_type,
            source_hash=source_hash,
        )
        if not code_has_valid_format:
            record_account_security_event(
                session,
                company_id=company.id,
                industry_profile=industry,
                event_type=f'{event_type}_REJECTED',
                source_hash=source_hash,
            )
            session.commit()
            raise HTTPException(400, 'Recovery code is invalid or expired')

        recovery = session.scalar(
            select(AccountRecoveryCode)
            .where(
                AccountRecoveryCode.company_id == company.id,
                AccountRecoveryCode.industry_profile == industry,
                AccountRecoveryCode.branch_id == '',
                AccountRecoveryCode.account_type == account_type,
                AccountRecoveryCode.code_hash == hash_recovery_code(normalized_code),
            )
            .with_for_update()
        )
        installation_id = get_installation_id(session)
        valid = bool(
            recovery
            and recovery.consumed_at == ''
            and recovery.revoked_at == ''
            and recovery.failed_attempts < RECOVERY_CODE_MAX_FAILURES
            and (not recovery.expires_at or recovery.expires_at > now)
            and recovery.installation_id == installation_id
        )
        if valid and recovery:
            user_id = recovery.user_id

        user = None
        if valid and recovery and account_type == 'OWNER':
            try:
                owner_id = int(recovery.user_id)
            except ValueError:
                owner_id = None
            owner = session.scalar(select(Owner).where(
                Owner.id == owner_id,
                Owner.company_id == company.id,
            )) if owner_id is not None else None
            valid = owner is not None and bool(owner.password_hash)
        elif valid and recovery and account_type == 'STAFF':
            user = session.scalar(select(UserAccount).where(
                UserAccount.id == recovery.user_id,
                UserAccount.company_id == company.id,
                UserAccount.branch_id == '',
                UserAccount.role.in_(SCHOOL_USER_ROLES),
            ))
            valid = user is not None and user.active
        else:
            valid = False

        if not valid or recovery is None:
            if recovery is not None:
                recovery.failed_attempts += 1
                if recovery.failed_attempts >= RECOVERY_CODE_MAX_FAILURES:
                    recovery.revoked_at = now
                if account_type == 'STAFF' and recovery.request_id:
                    recovery_request = session.get(PasswordRecoveryRequest, recovery.request_id)
                    if recovery_request is not None:
                        recovery_request.failed_attempts += 1
                        enqueue_recovery_request(session, recovery_request)
                enqueue_recovery_code(session, recovery)
            record_account_security_event(
                session,
                company_id=company.id,
                industry_profile=industry,
                event_type=f'{event_type}_REJECTED',
                user_id=user_id,
                request_id=recovery.request_id if recovery else '',
                source_hash=source_hash,
            )
            session.commit()
            raise HTTPException(400, 'Recovery code is invalid or expired')

        consumed = session.execute(update(AccountRecoveryCode).where(
            AccountRecoveryCode.id == recovery.id,
            AccountRecoveryCode.company_id == company.id,
            AccountRecoveryCode.industry_profile == industry,
            AccountRecoveryCode.consumed_at == '',
            AccountRecoveryCode.revoked_at == '',
            AccountRecoveryCode.failed_attempts < RECOVERY_CODE_MAX_FAILURES,
            or_(AccountRecoveryCode.expires_at == '', AccountRecoveryCode.expires_at > now),
            AccountRecoveryCode.installation_id == installation_id,
        ).values(consumed_at=now))
        if consumed.rowcount != 1:
            session.rollback()
            raise HTTPException(400, 'Recovery code is invalid or expired')
        recovery.consumed_at = now
        enqueue_recovery_code(session, recovery)

        if account_type == 'OWNER' and owner is not None:
            owner.password_hash = hash_password(password)
            owner.password_version = (owner.password_version or 0) + 1
            enqueue_school_credential(
                session,
                company_id=company.id,
                account_type='OWNER',
                account_id=str(owner.id),
                branch_id='',
                role='OWNER',
                password_hash=owner.password_hash,
                password_version=owner.password_version,
                active=True,
                active_version=1,
            )
        elif user is not None:
            user.password_hash = hash_password(password)
            user.password_version = (user.password_version or 0) + 1
            enqueue_school_credential(
                session,
                company_id=company.id,
                account_type='STAFF',
                account_id=user.id,
                branch_id='',
                role=user.role,
                password_hash=user.password_hash,
                password_version=user.password_version,
                active=user.active,
                active_version=user.active_version or 1,
            )
        revoke_account_recovery_codes(session, select(AccountRecoveryCode).where(
            AccountRecoveryCode.company_id == company.id,
            AccountRecoveryCode.industry_profile == industry,
            AccountRecoveryCode.account_type == account_type,
            AccountRecoveryCode.user_id == user_id,
            AccountRecoveryCode.id != recovery.id,
            AccountRecoveryCode.consumed_at == '',
            AccountRecoveryCode.revoked_at == '',
        ), now)
        invalidate_account_recovery_requests(session, select(PasswordRecoveryRequest).where(
            PasswordRecoveryRequest.company_id == company.id,
            PasswordRecoveryRequest.industry_profile == industry,
            PasswordRecoveryRequest.user_id == user_id,
            PasswordRecoveryRequest.id != recovery.request_id,
            PasswordRecoveryRequest.status.in_(['PENDING', 'APPROVED']),
        ))
        if account_type == 'STAFF' and recovery.request_id:
            recovery_request = session.scalar(select(PasswordRecoveryRequest).where(
                PasswordRecoveryRequest.id == recovery.request_id,
                PasswordRecoveryRequest.company_id == company.id,
                PasswordRecoveryRequest.status == 'APPROVED',
            ))
            if recovery_request is not None:
                recovery_request.status = 'CONSUMED'
                enqueue_recovery_request(session, recovery_request)
        record_account_security_event(
            session,
            company_id=company.id,
            industry_profile=industry,
            event_type=f'{account_type}_PASSWORD_RECOVERY_COMPLETED',
            user_id=user_id,
            actor_user_id=user_id,
            request_id=recovery.request_id,
            source_hash=source_hash,
        )
        session.commit()

    if account_type == 'OWNER' and owner_id is not None:
        invalidate_owner_sessions(owner_id)
    elif user_id:
        invalidate_school_user_sessions(user_id)
    return {'message': 'Password updated. Sign in with your new password.'}



def require_school_billing_owner(request: Request) -> None:
    require_hq(request)
    with Session(engine) as session:
        if current_industry_profile(session, 1) != 'SCHOOL_MANAGEMENT':
            raise HTTPException(403, 'School billing requires an active School Management workspace')
    configured_database = os.getenv('YENKASA_BILLING_WORKSPACE_DATABASE')
    database = engine.url.database
    if (
        not configured_database or not database or database == ':memory:'
        or Path(configured_database).resolve() != Path(database).resolve()
    ):
        raise HTTPException(503, 'Billing has not been connected to this school workspace')


app.include_router(school_billing_router(require_school_billing_owner))

from app.school_fees import router as school_fees_router

app.include_router(school_fees_router)

from app.school_dashboard import router as school_dashboard_router

app.include_router(school_dashboard_router)


# Independent industry identity bridge. Disabled unless the trusted desktop host
# supplies a dedicated internal credential and selects the Beverage workspace.
from app.industry_sessions import IndustrySessions
from app.industry_identity import AccountSnapshot, IndustryIdentity

industry_sessions = IndustrySessions()
_industry_authority_token = os.environ.pop('YENKASA_IDENTITY_AUTHORITY_TOKEN', '')

def _require_industry_authority(request: Request) -> str:
    workspace = os.getenv('YENKASA_WORKSPACE_ID', '').strip()
    supplied = request.headers.get('authorization', '')
    if (workspace_industry != 'BEVERAGE_WATER_MANUFACTURING' or not workspace
            or not _industry_authority_token):
        raise HTTPException(503, 'Industry identity authority unavailable')
    if not hmac.compare_digest(supplied.encode(), ('Bearer ' + _industry_authority_token).encode()):
        raise HTTPException(401, 'Internal authority credential required')
    return workspace

def _industry_device_account_allowed(session: Session, company_id: int, installation: str,
                                    account_id: str, branch_id: str) -> bool:
    record = session.get(IndustryDeviceAccount,
        (company_id, installation, account_id, workspace_industry))
    return bool(record and record.branch_id == branch_id)


def record_industry_device_account(session: Session, company_id: int, installation: str,
                                   account_id: str, role: str, branch_id: str) -> None:
    key = (company_id, installation, account_id, workspace_industry)
    record = session.get(IndustryDeviceAccount, key)
    now = now_iso()
    if record is None:
        session.add(IndustryDeviceAccount(
            company_id=company_id, installation_id=installation, actor_id=account_id,
            industry_id=workspace_industry, branch_id=branch_id, role=role,
            first_activated_at=now, last_verified_at=now, pending=True, revision=str(uuid4()),
        ))
    else:
        record.branch_id = branch_id
        record.role = role
        record.last_verified_at = now
        record.pending = True
        record.revision = str(uuid4())


def _industry_account_snapshot(account_id: str, workspace: str, installation: str):
    with Session(engine) as session:
        company = session.get(Company, 1)
        identity = session.get(InstallationIdentity, 'local-installation')
        if account_id.startswith('OWNER:'):
            if company is None or company.industry_profile != workspace_industry or identity is None or identity.installation_id != installation:
                return None
            try:
                owner = session.get(Owner, int(account_id.split(':', 1)[1]))
            except ValueError:
                return None
            if owner is None or owner.company_id != company.id or not owner.password_hash:
                return None
            branches = tuple(session.scalars(select(Branch.id).where(Branch.company_id == company.id, Branch.status == 'Active')).all())
            device = session.scalar(select(DeviceActivation).where(
                DeviceActivation.company_id == company.id, DeviceActivation.installation_id == installation,
                DeviceActivation.device_scope == 'HEADQUARTERS', DeviceActivation.branch_id == '',
                DeviceActivation.active == True, DeviceActivation.registration_status == 'REGISTERED',
                DeviceActivation.validity == 'Permanent'))
            authorized = bool(device and _industry_device_account_allowed(
                session, company.id, installation, account_id, ''))
            return AccountSnapshot(account_id, str(company.id), workspace, installation, workspace_industry,
                                   owner.password_version, 1, True, authorized, branches,
                                   tuple(sorted(BEVERAGE_PERMISSIONS)))
        user = session.get(UserAccount, account_id)
        if (company is None or company.industry_profile != workspace_industry
                or identity is None or identity.installation_id != installation
                or user is None or user.company_id != company.id or not user.active):
            return None
        if user.role in ROLE_DEFAULTS and user.role not in BEVERAGE_ROLES:
            return None
        if not user.branch_id:
            device = session.scalar(select(DeviceActivation).where(
                DeviceActivation.company_id == company.id, DeviceActivation.installation_id == installation,
                DeviceActivation.device_scope == 'HEADQUARTERS', DeviceActivation.branch_id == '',
                DeviceActivation.active == True, DeviceActivation.registration_status == 'REGISTERED',
                DeviceActivation.validity == 'Permanent'))
            authorized = bool(device and _industry_device_account_allowed(
                session, company.id, installation, user.id, ''))
            permissions = tuple(sorted(BEVERAGE_PERMISSIONS.intersection(permissions_for(user, None))))
            branches = tuple(session.scalars(select(Branch.id).where(
                Branch.company_id == company.id, Branch.status == 'Active')).all())
            return AccountSnapshot(user.id, str(company.id), workspace, installation, workspace_industry,
                                   user.password_version, user.active_version, bool(user.active), authorized,
                                   branches, permissions)
        branch = session.scalar(select(Branch).where(
            Branch.id == user.branch_id, Branch.company_id == company.id, Branch.status == 'Active'))
        if branch is None:
            return None
        device = session.scalar(select(DeviceActivation).where(
            DeviceActivation.company_id == company.id, DeviceActivation.branch_id == branch.id,
            DeviceActivation.device_scope == 'BRANCH', DeviceActivation.installation_id == installation, DeviceActivation.active == True,
            DeviceActivation.registration_status == 'REGISTERED', DeviceActivation.validity == 'Permanent'))
        authorized = bool(device and _industry_device_account_allowed(
            session, company.id, installation, user.id, branch.id))
        permissions = tuple(sorted(BEVERAGE_PERMISSIONS.intersection(permissions_for(user, branch))))
        return AccountSnapshot(user.id, str(company.id), workspace, installation, workspace_industry,
                               user.password_version, user.active_version, bool(user.active),
                               authorized, (branch.id,), permissions)

class IndustryIntrospectionPayload(BaseModel):
    token: str = Field(min_length=1, max_length=128)

@app.post('/internal/industry/identity/introspect')
def introspect_industry_session(payload: IndustryIntrospectionPayload, request: Request):
    workspace = _require_industry_authority(request)
    with Session(engine) as session:
        identity = session.get(InstallationIdentity, 'local-installation')
        if identity is None:
            raise HTTPException(503, 'Installation identity unavailable')
        installation = identity.installation_id
    authority = IndustryIdentity(industry_sessions,
        lambda account_id: _industry_account_snapshot(account_id, workspace, installation),
        workspace, installation, workspace_industry)
    return authority.introspect(payload.token)


class IndustryLoginPayload(BaseModel):
    username: str = Field(min_length=1, max_length=320)
    password: str = Field(min_length=1, max_length=1024)
    branchId: str = Field(default='', max_length=36)


class IndustryDeviceActivationPayload(BaseModel):
    token: str = Field(min_length=1, max_length=128)
    enrollmentToken: str = Field(default='', max_length=4096)
    branchId: str = Field(default='', max_length=36)

@app.post('/internal/industry/identity/login')
def login_industry_session(payload: IndustryLoginPayload, request: Request):
    workspace = _require_industry_authority(request)
    with Session(engine) as session:
        identity = session.get(InstallationIdentity, 'local-installation')
        company = session.get(Company, 1)
        if identity is None or company is None or company.industry_profile != workspace_industry:
            raise HTTPException(403, 'Organisation and installation setup required')
        username = payload.username.strip().lower()
        if not username:
            raise HTTPException(401, 'Incorrect credentials')
        if payload.branchId.strip():
            raise HTTPException(422, 'Branch identity is determined by the authenticated account')
        query = select(UserAccount).where(
            UserAccount.company_id == company.id, UserAccount.active == True,
            or_(UserAccount.username == username, UserAccount.email == username))
        users = session.scalars(query).all()
        if len(users) != 1 or not verify_password(payload.password, users[0].password_hash):
            raise HTTPException(401, 'Incorrect credentials')
        user = users[0]
        installation = identity.installation_id
        snapshot = _industry_account_snapshot(user.id, workspace, installation)
        if (snapshot is None or snapshot.password_version != user.password_version or
                snapshot.active_version != user.active_version):
            raise HTTPException(403, 'Account authorization required')
        if not snapshot.device_activated:
            device = session.scalar(select(DeviceActivation).where(
                DeviceActivation.company_id == company.id,
                DeviceActivation.installation_id == installation,
            ))
            if device and (not device.active or device.registration_status == 'REVOKED'):
                raise HTTPException(403, 'This installation has been revoked by a company administrator')
            expected_scope = 'HEADQUARTERS' if not user.branch_id else 'BRANCH'
            if device and (device.device_scope != expected_scope or device.branch_id != user.branch_id):
                raise HTTPException(403, 'This installation is registered to a different organization location')
        try:
            token = industry_sessions.issue(user.id, workspace, installation,
                                            snapshot.password_version, snapshot.active_version)
        except RuntimeError:
            raise HTTPException(503, 'Session capacity reached') from None
        try:
            user.last_login = now_iso()
            session.add(AuditLog(id=str(uuid4()), company_id=company.id, branch_id=user.branch_id,
                                 actor_user_id=user.id, action='login_pending_device_activation' if not snapshot.device_activated else 'login_success',
                                 target_user_id=user.id, created_at=now_iso()))
            session.commit()
        except Exception:
            industry_sessions.revoke(token)
            raise
        branch = session.get(Branch, user.branch_id) if user.branch_id else None
        authorized_branches = session.scalars(select(Branch).where(
            Branch.company_id == company.id, Branch.status == 'Active').order_by(Branch.name)).all() if not user.branch_id else ([branch] if branch else [])
        info = detect_device_information(settings.yenkasa_app_version, installation)
        return {'token': token, 'userId': user.id, 'companyId': company.id,
                'branchId': user.branch_id,
                'deviceScope': 'BRANCH' if user.branch_id else 'HEADQUARTERS', 'role': user.role,
                'activationRequired': not snapshot.device_activated,
                'permissions': list(snapshot.permissions) if snapshot.device_activated else [],
                'organizationName': company.trading_name or company.registered_name,
                'branchName': branch.name if branch else 'Headquarters',
                'authorizedBranches': [{'id': item.id, 'name': item.name, 'location': item.location,
                                        'code': item.code, 'status': item.status} for item in authorized_branches],
                'deviceInformation': info.local_record()}


def _activation_user(payload: IndustryDeviceActivationPayload, workspace: str):
    with Session(engine) as session:
        identity = session.get(InstallationIdentity, 'local-installation')
        company = session.get(Company, 1)
        if identity is None or company is None or company.industry_profile != workspace_industry:
            raise HTTPException(403, 'Organisation and installation setup required')
        binding = industry_sessions.resolve(payload.token, workspace, identity.installation_id)
        if binding is None or binding.account_id.startswith('OWNER:'):
            raise HTTPException(401, 'A valid authenticated staff account is required')
        user = session.get(UserAccount, binding.account_id)
        if (user is None or user.company_id != company.id or not user.active
                or user.role not in BEVERAGE_ROLES
                or (user.password_version, user.active_version) !=
                   (binding.password_version, binding.active_version)):
            industry_sessions.revoke(payload.token)
            raise HTTPException(403, 'Account authorization has changed')
        branch = session.scalar(select(Branch).where(
            Branch.id == user.branch_id, Branch.company_id == company.id, Branch.status == 'Active')) if user.branch_id else None
        if user.branch_id and branch is None:
            industry_sessions.revoke(payload.token)
            raise HTTPException(403, 'The account assigned branch is unavailable')
        scope = 'BRANCH' if branch else 'HEADQUARTERS'
        return (identity.installation_id, company.id, user.id, user.role, user.password_version,
                user.active_version, user.branch_id, user.full_name, company.trading_name or company.registered_name,
                branch.name if branch else 'Headquarters', scope)


@app.post('/internal/industry/identity/logout')
def logout_industry_session(payload: IndustryIntrospectionPayload, request: Request):
    workspace = _require_industry_authority(request)
    with Session(engine) as session:
        identity = session.get(InstallationIdentity, 'local-installation')
        if identity is not None and industry_sessions.resolve(payload.token, workspace, identity.installation_id):
            industry_sessions.revoke(payload.token)
    return {'ok': True}


@app.post('/internal/industry/identity/activation-status')
def beverage_device_activation_status(payload: IndustryIntrospectionPayload, request: Request):
    workspace = _require_industry_authority(request)
    # Review Setup asks for status with an operational owner session. Resolve
    # it through the same authority used by billing and workspace operations.
    with Session(engine) as session:
        identity = session.get(InstallationIdentity, 'local-installation')
    binding = industry_sessions.resolve(payload.token, workspace, identity.installation_id) if identity else None
    owner = None
    if binding and binding.account_id.startswith('OWNER:'):
        owner = introspect_industry_session(payload, request)
        if owner is None:
            raise HTTPException(403, 'Owner device authorization required')
        scope, branch_id, branch_name, role = 'HEADQUARTERS', '', 'Headquarters', 'OWNER'
        installation, company_id, account_id = owner['installation_id'], int(owner['company_id']), owner['account_id']
    else:
        activation_payload = IndustryDeviceActivationPayload(token=payload.token)
        installation, company_id, account_id, role, _, _, branch_id, _, company_name, branch_name, scope = _activation_user(activation_payload, workspace)
    with Session(engine) as session:
        if owner:
            company = session.get(Company, company_id)
            if company is None:
                raise HTTPException(403, 'Organisation and installation setup required')
            company_name = company.trading_name or company.registered_name
        device = session.scalar(select(DeviceActivation).where(
            DeviceActivation.company_id == company_id, DeviceActivation.installation_id == installation))
        account_allowed = _industry_device_account_allowed(session, company_id, installation, account_id, branch_id)
        info = detect_device_information(settings.yenkasa_app_version, installation)
        if scope == 'HEADQUARTERS':
            authorized_branches = [{'id': item.id, 'name': item.name, 'location': item.location,
                                    'code': item.code, 'status': item.status}
                for item in session.scalars(select(Branch).where(
                    Branch.company_id == company_id, Branch.status == 'Active').order_by(Branch.name)).all()
                if owner is None or item.id in owner['branch_ids']]
        else:
            authorized_branches = [{'id': branch_id, 'name': branch_name, 'location': '', 'code': '', 'status': 'Active'}]
        return {'installationId': installation, 'deviceInformation': info.local_record(),
                'organizationName': company_name, 'branchId': branch_id, 'branchName': branch_name,
                'role': role, 'deviceScope': scope, 'registered': bool(device and device.active and device.registration_status == 'REGISTERED'),
                'revoked': bool(device and (not device.active or device.registration_status == 'REVOKED')),
                'accountAuthorized': account_allowed,
                'authorizedBranches': authorized_branches,
                'dashboardAllowed': bool(device and device.active and device.registration_status == 'REGISTERED' and account_allowed
                                         and device.device_scope == scope and device.branch_id == branch_id
                                         and (owner is None or device.validity == 'Permanent'))}


@app.post('/internal/industry/identity/activate-device')
def beverage_activate_branch_device(payload: IndustryDeviceActivationPayload, request: Request):
    workspace = _require_industry_authority(request)
    installation, company_id, account_id, role, password_version, active_version, branch_id, _, _, _, scope = _activation_user(payload, workspace)
    info = detect_device_information(settings.yenkasa_app_version, installation)
    with Session(engine) as session:
        if scope == 'BRANCH':
            require_beverage_headquarters_registration(session, company_id)
        device = session.scalar(select(DeviceActivation).where(
            DeviceActivation.company_id == company_id, DeviceActivation.installation_id == installation))
        if device and (not device.active or device.registration_status == 'REVOKED'):
            raise HTTPException(403, 'This installation has been revoked by a company administrator')
        if device and (device.device_scope != scope or device.branch_id != branch_id):
            raise HTTPException(409, 'This installation is registered to another organization location')
        branch = session.scalar(select(Branch).where(
            Branch.id == branch_id, Branch.company_id == company_id, Branch.status == 'Active')) if branch_id else None
        company = session.get(Company, company_id)
        if company is None or (branch_id and branch is None):
            raise HTTPException(403, 'The account location is unavailable')
        client = telemetry_feedback_client(info, payload.enrollmentToken)
        has_installation_credential = bool(client.installation_key and client.installation_id == installation)
        already_registered = bool(device and device.active and device.registration_status == 'REGISTERED')
        if not payload.enrollmentToken.strip() and not (has_installation_credential and already_registered):
            raise HTTPException(422, 'A valid Developer Console enrollment token is required for this installation')
    try:
        registered = sync_installation_to_developer_console(company, branch, info, payload.enrollmentToken)
    except TelemetryPermanentError:
        raise HTTPException(422, 'Developer Console rejected the enrollment token or installation authorization') from None
    except Exception:
        raise HTTPException(503, 'Developer Console is unavailable. Retry device activation when connected.') from None
    with Session(engine) as session:
        current = session.scalar(select(DeviceActivation).where(
            DeviceActivation.company_id == company_id, DeviceActivation.installation_id == installation))
        if current is None:
            current = DeviceActivation(
                id=str(uuid4()), company_id=company_id, branch_id=branch_id, device_scope=scope,
                device_name=info.hostname, activation_code=f'YK-{uuid4().hex[:8].upper()}',
                device_type='Headquarters Workstation' if scope == 'HEADQUARTERS' else 'Branch Workstation', validity='Permanent', active=True,
                created_at=now_iso(), installation_id=installation, hostname=info.hostname,
                operating_system=info.operating_system, operating_system_version=info.operating_system_version,
                architecture=info.architecture, network_interface=info.network_interface,
                mac_address=info.mac_address, local_ip_address=info.local_ip_address,
                application_version=info.application_version, updated_at=now_iso())
            session.add(current)
        current.device_scope = scope
        current.branch_id = branch_id
        current.registration_status = 'REGISTERED' if registered else 'PENDING'
        current.registration_error = '' if registered else 'Developer Console registration pending'
        current.registered_at = now_iso() if registered else current.registered_at
        current.updated_at = now_iso()
        if registered:
            current.activated_by_user_id = account_id
            record_industry_device_account(session, company_id, installation, account_id, role, branch_id)
            session.add(AuditLog(id=str(uuid4()), company_id=company_id, branch_id=branch_id,
                                 actor_user_id=account_id, action='beverage_device_activated',
                                 target_user_id=installation, created_at=now_iso()))
        session.commit()
    if not registered:
        return {'dashboardAllowed': False, 'registrationStatus': 'PENDING',
                'message': 'Developer Console registration is pending. Connect and retry activation.'}
    snapshot = _industry_account_snapshot(account_id, workspace, installation)
    if snapshot is None or not snapshot.device_activated or snapshot.password_version != password_version or snapshot.active_version != active_version:
        raise HTTPException(403, 'Device activated but account authorization could not be verified')
    try:
        active_token = industry_sessions.issue(account_id, workspace, installation, password_version, active_version)
    except RuntimeError:
        raise HTTPException(503, 'Session capacity reached. Sign in again after device activation.') from None
    return {'token': active_token, 'dashboardAllowed': True, 'registrationStatus': 'REGISTERED',
            'branchId': branch_id, 'deviceScope': scope, 'permissions': list(snapshot.permissions),
            'message': f'This device is authorized for {"Headquarters" if scope == "HEADQUARTERS" else "your assigned branch"}.'}


@app.get('/internal/industry/identity/health')
def industry_identity_health(request: Request):
    workspace = _require_industry_authority(request)
    with Session(engine) as session:
        session.execute(text('SELECT 1'))
    try:
        port = int(os.environ.get('LOCAL_API_PORT', ''))
    except ValueError:
        raise HTTPException(503, 'Authority port unavailable') from None
    if not 1 <= port <= 65535:
        raise HTTPException(503, 'Authority port unavailable')
    return {'port': port, 'workspaceId': workspace, 'industryId': workspace_industry}


@app.post('/internal/industry/identity/owner-login')
def login_industry_owner(payload: OwnerLoginPayload, request: Request):
    workspace = _require_industry_authority(request)
    with Session(engine) as session:
        company = session.get(Company, 1)
        identity = session.get(InstallationIdentity, 'local-installation')
        if company is None or identity is None or company.industry_profile != workspace_industry:
            raise HTTPException(403, 'Organisation and installation setup required')
        username = payload.username.strip().lower()
        owners = session.scalars(select(Owner).where(Owner.company_id == company.id,
            or_(Owner.username == username, Owner.email == username))).all()
        if not username or len(owners) != 1 or not verify_password(payload.password, owners[0].password_hash):
            raise HTTPException(401, 'Incorrect credentials')
        owner = owners[0]
        account_id = f'OWNER:{owner.id}'
        snapshot = _industry_account_snapshot(account_id, workspace, identity.installation_id)
        if snapshot is None or not snapshot.device_activated or snapshot.password_version != owner.password_version:
            raise HTTPException(403, 'Owner device authorization required')
        try:
            token = industry_sessions.issue(account_id, workspace, identity.installation_id, snapshot.password_version, 1)
        except RuntimeError:
            raise HTTPException(503, 'Session capacity reached') from None
        try:
            session.add(AuditLog(id=str(uuid4()), company_id=company.id, branch_id='', actor_user_id='HQ_OWNER',
                                 action='login_success', target_user_id=str(owner.id), created_at=now_iso()))
            session.commit()
        except Exception:
            industry_sessions.revoke(token)
            raise
        return {'token': token, 'ownerId': owner.id, 'companyId': company.id, 'role': 'OWNER',
                'permissions': list(snapshot.permissions)}


@app.get('/internal/industry/setup/status')
def beverage_setup_status(request: Request):
    workspace = _require_industry_authority(request)
    with Session(engine) as session:
        company = session.get(Company, 1)
        identity = session.get(InstallationIdentity, 'local-installation')
        installation_id = identity.installation_id if identity else get_installation_id(session)
        configured = bool(company and company.industry_profile == workspace_industry
                          and not is_pending_industry_placeholder(company))
        branches = session.scalars(select(Branch).where(Branch.company_id == 1, Branch.status == 'Active')).all() if configured else []
        owner = session.scalar(select(Owner).where(Owner.company_id == 1)) if configured else None
        device = session.scalar(select(DeviceActivation).where(
            DeviceActivation.company_id == 1, DeviceActivation.installation_id == installation_id,
        ))
        info = detect_device_information(settings.yenkasa_app_version, installation_id)
        owner_authorized = bool(owner and _industry_device_account_allowed(
            session, owner.company_id, installation_id, f'OWNER:{owner.id}', ''))
        setup_complete = bool(owner_authorized and device and device.active and
            device.registration_status == 'REGISTERED' and session.scalar(select(AuditLog.id).where(
                AuditLog.company_id == 1, AuditLog.action == 'beverage_setup_completed',
                AuditLog.target_user_id == installation_id).limit(1)))
        return {'workspaceId': workspace, 'industryId': workspace_industry,
                'organisationConfigured': configured, 'activeBranchCount': len(branches),
                'ownerConfigured': bool(owner and owner.password_hash),
                'deviceActivated': bool(device and device.device_scope == 'HEADQUARTERS' and device.branch_id == ''
                                        and device.active and device.registration_status == 'REGISTERED'
                                        and device.validity == 'Permanent' and owner_authorized),
                'headquartersAccountAuthorized': owner_authorized,
                'deviceRegistrationStatus': device.registration_status if device and device.active else ('REVOKED' if device else 'NOT_REGISTERED'),
                'deviceInformation': info.local_record(),
                'organizationName': (company.trading_name or company.registered_name) if company else '',
                'activatedBranchId': device.branch_id if device else '',
                'deviceScope': device.device_scope if device else 'HEADQUARTERS',
                'identityConfigured': True,
                'subscriptionVerified': False, 'setupComplete': setup_complete}


def require_beverage_billing_owner(request: Request):
    _require_industry_authority(request)
    token = request.headers.get('x-industry-session', '')
    principal = (introspect_industry_session(IndustryIntrospectionPayload(token=token), request)
                 if 1 <= len(token) <= 128 else None)
    if principal is None or not principal['account_id'].startswith('OWNER:'):
        raise HTTPException(403, 'Owner authentication required')
    return beverage_enrolled_device(principal, request.headers.get('x-branch-id', ''))


def require_beverage_entitlement_device(request: Request):
    _require_industry_authority(request)
    token = request.headers.get('x-industry-session', '')
    principal = (introspect_industry_session(IndustryIntrospectionPayload(token=token), request)
                 if 1 <= len(token) <= 128 else None)
    if principal is None:
        raise HTTPException(401, 'Authorized Beverage account and device required')
    return beverage_enrolled_device(principal, request.headers.get('x-branch-id', ''))


def beverage_enrolled_device(principal, requested_branch_id=''):
    with Session(engine) as session:
        headquarters_account = principal['account_id'].startswith('OWNER:')
        if not headquarters_account:
            user = session.get(UserAccount, principal['account_id'])
            headquarters_account = bool(user and user.company_id == int(principal['company_id']) and not user.branch_id)
        if headquarters_account:
            device = session.scalar(select(DeviceActivation).where(
                DeviceActivation.company_id == int(principal['company_id']),
                DeviceActivation.installation_id == principal['installation_id'],
                DeviceActivation.device_scope == 'HEADQUARTERS', DeviceActivation.branch_id == '',
                DeviceActivation.active == True, DeviceActivation.registration_status == 'REGISTERED',
                DeviceActivation.validity == 'Permanent',
            ))
            entitlement_branch_id = requested_branch_id or next(iter(sorted(principal['branch_ids'])), '')
            if entitlement_branch_id not in principal['branch_ids']:
                raise HTTPException(403, 'The requested branch is outside the Headquarters account scope')
            if device and not _industry_device_account_allowed(session, int(principal['company_id']),
                    principal['installation_id'], principal['account_id'], ''):
                device = None
        else:
            entitlement_branch_id = principal['branch_ids'][0] if len(principal['branch_ids']) == 1 else ''
            if requested_branch_id and requested_branch_id != entitlement_branch_id:
                raise HTTPException(403, 'The requested branch is outside this account scope')
            device = session.scalar(select(DeviceActivation).where(
                DeviceActivation.company_id == int(principal['company_id']),
                DeviceActivation.installation_id == principal['installation_id'],
                DeviceActivation.branch_id == entitlement_branch_id, DeviceActivation.device_scope == 'BRANCH',
                DeviceActivation.active == True, DeviceActivation.registration_status == 'REGISTERED',
                DeviceActivation.validity == 'Permanent',
            ))
        if device is None:
            raise HTTPException(403, 'Verified Developer Console enrollment required')
        if not entitlement_branch_id:
            raise HTTPException(403, 'No active branch is available for subscription verification')
        info = detect_device_information(settings.yenkasa_app_version, principal['installation_id'])
        client = telemetry_feedback_client(info)
        licensing_store = open_licensing_store(Path(os.environ.get('YENKASA_DATA_DIR', 'data')),
                                               os.environ.get('YENKASA_BEVERAGE_STORAGE_KEY', ''))
        return EnrolledDevice(principal['workspace_id'], principal['installation_id'], entitlement_branch_id,
            licensing_store=licensing_store,
            installation_key=(client.installation_key or '') if client.installation_id == principal['installation_id'] else '',
            source_company_id=developer_console_source_company_id(int(principal['company_id'])),
            source_branch_id=None if headquarters_account else entitlement_branch_id)


@app.post('/internal/industry/identity/operation-session')
async def beverage_operation_session(payload: IndustryDeviceActivationPayload, request: Request):
    principal = introspect_industry_session(payload, request)
    if principal is None:
        raise HTTPException(401, 'Invalid Beverage session')
    device = beverage_enrolled_device(principal, payload.branchId)
    entitlement = await read_beverage_entitlement(device)
    if not entitlement['valid']:
        raise HTTPException(403, 'An active Beverage entitlement is required')
    return {**principal, 'branch_ids': [device.branch_id]}

async def complete_beverage_setup(request: Request):
    device = require_beverage_billing_owner(request)
    if device.source_branch_id is not None:
        raise HTTPException(403, 'Use the registered Headquarters workstation to complete setup.')
    entitlement = await read_beverage_entitlement(device)
    if not entitlement['valid']:
        raise HTTPException(403, 'An active Beverage entitlement is required')
    status = beverage_setup_status(request)
    if not (status['ownerConfigured'] and status['organisationConfigured'] and status['activeBranchCount']
            and status['deviceActivated']):
        raise HTTPException(409, 'Complete business, owner, branch and device setup first.')
    from uuid import NAMESPACE_URL, uuid5
    marker = str(uuid5(NAMESPACE_URL, f'yenkasa:beverage:setup:{device.workspace_id}:{device.installation_id}'))
    with Session(engine) as session:
        if session.get(AuditLog, marker) is None:
            session.add(AuditLog(id=marker, company_id=1, action='beverage_setup_completed',
                                 target_user_id=device.installation_id, created_at=now_iso()))
            try:
                session.commit()
            except IntegrityError:
                session.rollback()
                if session.get(AuditLog, marker) is None:
                    raise
    return {**entitlement, 'branchId': device.branch_id}


app.include_router(beverage_billing_router(require_beverage_billing_owner, require_beverage_entitlement_device))
app.add_api_route('/internal/industry/subscription/complete-setup', complete_beverage_setup, methods=['POST'])


# Explicit setup bridge: reuse existing validation, storage and owner bootstrap.
@app.put('/internal/industry/setup/company')
def beverage_setup_company(payload: CompanyPayload, request: Request):
    _require_industry_authority(request)
    return save_company(payload, request)

@app.put('/internal/industry/setup/owner')
def beverage_setup_owner(payload: OwnerPayload, request: Request):
    _require_industry_authority(request)
    return save_owner(payload, request)

@app.put('/internal/industry/setup/owner-security')
def beverage_setup_owner_security(payload: OwnerSecurityPayload, request: Request):
    _require_industry_authority(request)
    return save_owner_security(payload, request)

@app.post('/internal/industry/setup/owner-login')
def beverage_setup_owner_login(payload: OwnerLoginPayload, request: Request):
    _require_industry_authority(request)
    return owner_login(payload, request)

@app.post('/internal/industry/setup/owner-logout')
def beverage_setup_owner_logout(request: Request):
    _require_industry_authority(request)
    return owner_logout(request)

@app.post('/internal/industry/setup/branches')
def beverage_setup_branch(payload: BranchPayload, request: Request):
    _require_industry_authority(request)
    return create_branch(payload, request)

@app.get('/internal/industry/setup/branches')
def beverage_setup_branches(request: Request):
    _require_industry_authority(request)
    return list_branches(request)

@app.post('/internal/industry/setup/devices')
def beverage_setup_device(payload: DevicePayload, request: Request):
    _require_industry_authority(request)
    if payload.deviceScope != 'HEADQUARTERS' or payload.branchId.strip():
        raise HTTPException(422, 'Company setup can register only a Headquarters workstation')
    return create_device(payload, request)


class BeverageDiagnosticPayload(BaseModel):
    event_id: str
    service: str
    code: str

@app.post('/internal/industry/diagnostics')
def beverage_diagnostic(payload: BeverageDiagnosticPayload, request: Request):
    _require_industry_authority(request)
    from uuid import UUID
    from yenkasa_telemetry.models import model_dict
    services = {'gateway', 'supervisor', 'production', 'inventory', 'quality', 'sales', 'distribution', 'finance', 'reporting', 'synchronization', 'business', 'identity'}
    codes = {'START_FAILED', 'HEALTH_FAILED', 'PROCESS_EXITED', 'RESTART_FAILED', 'EVENT_DELIVERY_FAILED', 'DATABASE_UNAVAILABLE', 'AUTHORITY_UNAVAILABLE'}
    try:
        event_id = str(UUID(payload.event_id))
    except ValueError:
        raise HTTPException(422, 'Invalid diagnostic identifier') from None
    if payload.service not in services or payload.code not in codes:
        raise HTTPException(422, 'Unsupported diagnostic')
    with Session(engine) as session:
        identity = session.get(InstallationIdentity, 'local-installation')
        if identity is None:
            raise HTTPException(503, 'Installation enrollment required')
        installation = identity.installation_id
    info = detect_device_information(settings.yenkasa_app_version, installation)
    client = telemetry_feedback_client(info)
    if not client.config.telemetry_enabled or client.installation_id != installation or not client.installation_key:
        raise HTTPException(503, 'Existing telemetry enrollment required')
    client._queue('ERROR', model_dict(ErrorEvent(title=payload.code, message=payload.code, component='beverage.' + payload.service)), event_id)
    if client.event_status(event_id) is None:
        raise HTTPException(503, 'Diagnostic not retained')
    return {'event_id': event_id, 'queued': True}

@app.get('/internal/industry/setup/roles')
def beverage_setup_roles(request: Request):
    _require_industry_authority(request)
    require_hq(request)
    return [{'role': role, 'permissions': [p for p in ROLE_DEFAULTS[role] if p in BEVERAGE_PERMISSIONS]} for role in BEVERAGE_ROLES]


@app.get('/internal/industry/setup/staff')
def beverage_setup_staff(request: Request):
    _require_industry_authority(request)
    require_hq(request)
    with Session(engine) as session:
        branches = {branch.id: branch.name for branch in session.scalars(select(Branch).where(Branch.company_id == 1))}
        users = session.scalars(select(UserAccount).where(UserAccount.company_id == 1).order_by(UserAccount.created_at.desc())).all()
        return [dict(to_staff_payload(user), branchName=branches.get(user.branch_id, 'Headquarters'))
                for user in users if user.role in BEVERAGE_ROLES]


@app.post('/internal/industry/setup/staff')
def beverage_setup_create_staff(payload: CompanyUserCreatePayload, request: Request):
    _require_industry_authority(request)
    require_hq(request)
    if payload.role not in BEVERAGE_ROLES or not payload.username.strip() or not payload.fullName.strip():
        raise HTTPException(422, 'An operational role, username and full name are required')
    with Session(engine) as session:
        branch = session.scalar(select(Branch.id).where(Branch.id == payload.branchId,
            Branch.company_id == 1, Branch.status == 'Active')) if payload.branchId.strip() else None
        if payload.branchId.strip() and branch is None:
            raise HTTPException(422, 'The selected branch is unavailable')
        if branch is None and payload.role == 'BRANCH_MANAGER':
            raise HTTPException(422, 'A Branch Manager account must be assigned to an active branch')
    permissions = payload.permissions if payload.permissions is not None else [
        p for p in ROLE_DEFAULTS[payload.role] if p in BEVERAGE_PERMISSIONS
    ]
    if not BEVERAGE_PERMISSIONS.issuperset(permissions):
        raise HTTPException(422, 'One or more permissions are unavailable to Beverage staff')
    if branch:
        return create_company_user(payload.model_copy(update={'permissions': permissions}), request)
    if len(payload.password) < 8:
        raise HTTPException(422, 'Password must be at least 8 characters')
    with Session(engine) as session:
        username = payload.username.strip().lower()
        if session.scalar(select(UserAccount).where(UserAccount.company_id == 1,
                func.lower(UserAccount.username) == username)) is not None:
            raise HTTPException(409, 'Username already exists')
        user = UserAccount(id=str(uuid4()), company_id=1, branch_id='', username=username,
            email=payload.email.strip().lower(), full_name=payload.fullName.strip(), role=payload.role,
            password_hash=hash_password(payload.password), active=True,
            permissions_json=json.dumps({'custom': True, 'permissions': sorted(set(permissions))}), created_at=now_iso())
        session.add(user)
        session.add(AuditLog(id=str(uuid4()), company_id=1, branch_id='', actor_user_id='HQ_OWNER',
                             action='headquarters_user_created', target_user_id=user.id, created_at=now_iso()))
        session.commit()
        return dict(to_staff_payload(user), branchName='Headquarters')


from .school_assessment_routes import router as school_assessment_router
app.include_router(school_assessment_router)
