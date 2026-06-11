from fastapi import APIRouter, HTTPException, status

from app.data.store import store
from app.schemas.procurement import (
    BudgetCheckRequest,
    BudgetCheckResponse,
    Procurement,
    ProcurementCreate,
    ProcurementUpdate,
)
from app.services.procurement import procurement_service

router = APIRouter(prefix="/api/procurements", tags=["procurement"])


@router.get("", response_model=list[Procurement])
def list_procurements() -> list[dict]:
    return procurement_service.list()


@router.post("", response_model=Procurement, status_code=201)
def create_procurement(payload: ProcurementCreate) -> dict:
    return procurement_service.create(payload)


@router.patch("/{procurement_id}", response_model=Procurement)
def update_procurement(procurement_id: int, payload: ProcurementUpdate) -> dict:
    return procurement_service.update(procurement_id, payload)


@router.post("/check-budget", response_model=BudgetCheckResponse)
def check_budget(payload: BudgetCheckRequest) -> dict:
    projects = store.list_items("projects")
    procurements = store.list_items("procurements")

    project = next((p for p in projects if p["id"] == payload.project_id), None)
    if not project:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Project not found",
        )

    project_budget = float(project["budget"])
    project_name = project["project_name"]
    manager = project.get("manager", "")

    project_procurements = [
        p for p in procurements
        if p["project_id"] == payload.project_id
        and (payload.existing_procurement_id is None or p["id"] != payload.existing_procurement_id)
    ]

    current_total = sum(float(p["budget"]) for p in project_procurements)
    new_total = current_total + float(payload.new_procurement_budget)
    over_budget = new_total > project_budget
    excess_amount = max(0.0, new_total - project_budget)

    if over_budget:
        message = (
            f"Warning: Adding this procurement will exceed the project budget.\n"
            f"Project budget: CNY {project_budget:,.2f}\n"
            f"Current procurement total: CNY {current_total:,.2f}\n"
            f"New procurement: CNY {payload.new_procurement_budget:,.2f}\n"
            f"New total: CNY {new_total:,.2f}\n"
            f"Excess: CNY {excess_amount:,.2f}\n"
            f"Please confirm with {manager} (Manager) before proceeding."
        )
    else:
        remaining = project_budget - new_total
        message = (
            f"Budget check passed.\n"
            f"Project budget: CNY {project_budget:,.2f}\n"
            f"New total after addition: CNY {new_total:,.2f}\n"
            f"Remaining budget: CNY {remaining:,.2f}"
        )

    return {
        "project_id": payload.project_id,
        "project_name": project_name,
        "project_budget": project_budget,
        "current_total": current_total,
        "new_total": new_total,
        "over_budget": over_budget,
        "excess_amount": excess_amount,
        "message": message,
    }
