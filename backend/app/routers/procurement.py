from fastapi import APIRouter, HTTPException, status

from app.data.store import store
from app.schemas.procurement import (
    BudgetCheckRequest,
    BudgetCheckResponse,
    BudgetOverrunDetail,
    Procurement,
    ProcurementCreate,
    ProcurementUpdate,
)
from app.services.procurement import procurement_service

router = APIRouter(prefix="/api/procurements", tags=["procurement"])


def _compute_budget_check(project_id: int, new_budget: float, exclude_id: int | None = None) -> dict:
    projects = store.list_items("projects")
    procurements = store.list_items("procurements")

    project = next((p for p in projects if p["id"] == project_id), None)
    if not project:
        return None

    project_budget = float(project["budget"])
    project_name = project["project_name"]
    manager = project.get("manager", "")

    project_procurements = [
        p for p in procurements
        if p["project_id"] == project_id
        and (exclude_id is None or p["id"] != exclude_id)
    ]

    current_total = sum(float(p["budget"]) for p in project_procurements)
    new_total = current_total + float(new_budget)
    over_budget = new_total > project_budget
    excess_amount = max(0.0, new_total - project_budget)

    if over_budget:
        message = (
            f"Adding this procurement will exceed the project budget. "
            f"Project budget: CNY {project_budget:,.2f}, "
            f"Current total: CNY {current_total:,.2f}, "
            f"New total: CNY {new_total:,.2f}, "
            f"Excess: CNY {excess_amount:,.2f}. "
            f"Please confirm with {manager} (Manager) before proceeding."
        )
    else:
        remaining = project_budget - new_total
        message = (
            f"Budget check passed. "
            f"Project budget: CNY {project_budget:,.2f}, "
            f"New total: CNY {new_total:,.2f}, "
            f"Remaining: CNY {remaining:,.2f}."
        )

    return {
        "project_id": project_id,
        "project_name": project_name,
        "project_budget": project_budget,
        "current_total": current_total,
        "new_total": new_total,
        "over_budget": over_budget,
        "excess_amount": excess_amount,
        "message": message,
    }


def _raise_budget_exceeded(check: dict) -> None:
    raise HTTPException(
        status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
        detail={
            "code": "BUDGET_EXCEEDED",
            "project_id": check["project_id"],
            "project_name": check["project_name"],
            "project_budget": check["project_budget"],
            "current_total": check["current_total"],
            "new_total": check["new_total"],
            "excess_amount": check["excess_amount"],
            "message": check["message"],
        },
    )


@router.get("", response_model=list[Procurement])
def list_procurements() -> list[dict]:
    return procurement_service.list()


@router.post("", response_model=Procurement, status_code=201)
def create_procurement(payload: ProcurementCreate) -> dict:
    check = _compute_budget_check(payload.project_id, payload.budget)
    if check is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Project not found",
        )

    if check["over_budget"] and not payload.budget_confirmed:
        _raise_budget_exceeded(check)

    data = payload.model_dump(mode="json")
    data.pop("budget_confirmed", None)

    if check["over_budget"] and payload.budget_confirmed:
        data["budget_overrun_approved"] = True

    return store.add_item("procurements", data)


@router.patch("/{procurement_id}", response_model=Procurement)
def update_procurement(procurement_id: int, payload: ProcurementUpdate) -> dict:
    existing = None
    for item in store.list_items("procurements"):
        if item["id"] == procurement_id:
            existing = item
            break

    if existing is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Procurement not found",
        )

    update_data = payload.model_dump(exclude_unset=True, mode="json")
    update_data.pop("budget_confirmed", None)

    project_id = update_data.get("project_id", existing["project_id"])
    new_budget = update_data.get("budget", existing["budget"])

    check = _compute_budget_check(project_id, new_budget, exclude_id=procurement_id)
    if check is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Project not found",
        )

    if check["over_budget"] and not payload.budget_confirmed:
        _raise_budget_exceeded(check)

    if check["over_budget"] and payload.budget_confirmed:
        update_data["budget_overrun_approved"] = True

    item = store.update_item("procurements", procurement_id, update_data)
    if item is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Procurement not found",
        )
    return item


@router.post("/check-budget", response_model=BudgetCheckResponse)
def check_budget(payload: BudgetCheckRequest) -> dict:
    check = _compute_budget_check(
        payload.project_id,
        payload.new_procurement_budget,
        exclude_id=payload.existing_procurement_id,
    )
    if check is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Project not found",
        )
    return check
