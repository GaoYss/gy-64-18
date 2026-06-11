from datetime import date
from typing import Literal

from pydantic import BaseModel, Field


ProcurementStatus = Literal["pending", "ordered", "delivered", "accepted", "returned"]


class ProcurementBase(BaseModel):
    project_id: int
    project_name: str
    material: str
    supplier: str
    quantity: float = Field(gt=0)
    unit: str
    budget: float = Field(ge=0)
    budget_overrun_approved: bool = False
    status: ProcurementStatus = "pending"
    required_date: date


class ProcurementCreate(ProcurementBase):
    budget_confirmed: bool = False


class ProcurementUpdate(BaseModel):
    project_id: int | None = None
    project_name: str | None = None
    material: str | None = None
    supplier: str | None = None
    quantity: float | None = Field(default=None, gt=0)
    unit: str | None = None
    budget: float | None = Field(default=None, ge=0)
    budget_overrun_approved: bool | None = None
    status: ProcurementStatus | None = None
    required_date: date | None = None
    budget_confirmed: bool = False


class Procurement(ProcurementBase):
    id: int


class BudgetCheckRequest(BaseModel):
    project_id: int
    new_procurement_budget: float = Field(ge=0)
    existing_procurement_id: int | None = None


class BudgetCheckResponse(BaseModel):
    project_id: int
    project_name: str
    project_budget: float
    current_total: float
    new_total: float
    over_budget: bool
    excess_amount: float
    message: str


class BudgetOverrunDetail(BaseModel):
    code: str = "BUDGET_EXCEEDED"
    project_id: int
    project_name: str
    project_budget: float
    current_total: float
    new_total: float
    excess_amount: float
    message: str
