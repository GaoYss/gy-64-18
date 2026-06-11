import { useState } from "react";
import { Plus, AlertTriangle, CheckCircle, ShieldCheck } from "lucide-react";
import { DataTable } from "../components/DataTable.jsx";
import { StatusBadge } from "../components/StatusBadge.jsx";
import { useAppData } from "../context/AppContext.jsx";
import { procurementFields } from "../modules/forms.js";
import { procurementApi } from "../api/modules.js";
import { ApiError } from "../api/client.js";

const columns = [
  { key: "project_name", label: "Project" },
  { key: "material", label: "Material" },
  { key: "supplier", label: "Supplier" },
  { key: "quantity", label: "Qty", render: (row) => `${row.quantity} ${row.unit}` },
  { key: "budget", label: "Budget", render: (row) => `CNY ${Number(row.budget).toLocaleString()}` },
  { key: "budget_overrun_approved", label: "Approved", render: (row) =>
    row.budget_overrun_approved ? (
      <span className="status-badge status-approved"><ShieldCheck size={12} /> Approved</span>
    ) : null
  },
  { key: "status", label: "Status", render: (row) => <StatusBadge value={row.status} /> },
  { key: "required_date", label: "Required" },
];

function initialValue(field) {
  if (field.type === "number") return 0;
  if (field.type === "select") return field.options[0];
  if (field.type === "date") return new Date().toISOString().slice(0, 10);
  if (field.type === "datetime-local") return new Date().toISOString().slice(0, 16);
  return "";
}

function normalize(fields, values) {
  return fields.reduce((payload, field) => {
    const value = values[field.name];
    payload[field.name] = field.type === "number" ? Number(value) : value;
    return payload;
  }, {});
}

function extractBudgetWarning(data) {
  if (!data) return null;
  const detail = data.detail || data;
  if (detail && detail.code === "BUDGET_EXCEEDED") {
    return {
      project_id: detail.project_id,
      project_name: detail.project_name,
      project_budget: detail.project_budget,
      current_total: detail.current_total,
      new_total: detail.new_total,
      excess_amount: detail.excess_amount,
      over_budget: true,
      message: detail.message,
    };
  }
  return null;
}

export function ProcurementPage() {
  const { procurements, createRecord } = useAppData();
  const totalBudget = procurements.reduce((sum, item) => sum + Number(item.budget), 0);

  const [expanded, setExpanded] = useState(false);
  const [saving, setSaving] = useState(false);
  const [values, setValues] = useState(() =>
    procurementFields.reduce((next, field) => ({ ...next, [field.name]: initialValue(field) }), {}),
  );
  const [budgetWarning, setBudgetWarning] = useState(null);
  const [budgetCheckResult, setBudgetCheckResult] = useState(null);
  const [checking, setChecking] = useState(false);
  const [checkError, setCheckError] = useState("");
  const [confirmed, setConfirmed] = useState(false);

  function resetForm() {
    setExpanded(false);
    setValues(procurementFields.reduce((next, field) => ({ ...next, [field.name]: initialValue(field) }), {}));
    setBudgetWarning(null);
    setBudgetCheckResult(null);
    setCheckError("");
    setConfirmed(false);
  }

  function handleFieldChange(name, value) {
    setValues((prev) => ({ ...prev, [name]: value }));
    setBudgetWarning(null);
    setBudgetCheckResult(null);
    setCheckError("");
    setConfirmed(false);
  }

  async function performBudgetCheck(payload) {
    setChecking(true);
    setCheckError("");
    try {
      const result = await procurementApi.checkBudget({
        project_id: payload.project_id,
        new_procurement_budget: payload.budget,
      });
      setBudgetCheckResult(result);
      if (result.over_budget) {
        setBudgetWarning(result);
      }
      return result;
    } catch (err) {
      setCheckError(err.message || "Budget check failed. Cannot proceed with saving.");
      return null;
    } finally {
      setChecking(false);
    }
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setSaving(true);
    setCheckError("");
    try {
      const payload = normalize(procurementFields, values);

      if (confirmed && budgetWarning) {
        payload.budget_confirmed = true;
      }

      try {
        await createRecord("procurements", payload);
        resetForm();
      } catch (err) {
        if (err instanceof ApiError && err.status === 422) {
          const warning = extractBudgetWarning(err.data);
          if (warning) {
            setBudgetWarning(warning);
            setConfirmed(false);
          } else {
            setCheckError(err.message || "Server rejected the request.");
          }
        } else {
          setCheckError(err.message || "Failed to save procurement.");
        }
      }
    } finally {
      setSaving(false);
    }
  }

  function handleConfirmSave() {
    setConfirmed(true);
  }

  function handleCancelConfirm() {
    setBudgetWarning(null);
    setConfirmed(false);
  }

  async function handleBudgetPreview() {
    const payload = normalize(procurementFields, values);
    await performBudgetCheck(payload);
  }

  return (
    <div className="page-stack">
      <section className="form-panel">
        <button className="primary-action" type="button" onClick={() => setExpanded((current) => !current)}>
          <Plus size={16} />
          <span>Add purchase</span>
        </button>
        {expanded ? (
          <form className="record-form" onSubmit={handleSubmit}>
            {procurementFields.map((field) => (
              <label key={field.name} className={field.type === "textarea" ? "field span-2" : "field"}>
                <span>{field.label}</span>
                {field.type === "select" ? (
                  <select
                    value={values[field.name]}
                    onChange={(event) => handleFieldChange(field.name, event.target.value)}
                  >
                    {field.options.map((option) => (
                      <option key={option} value={option}>{option}</option>
                    ))}
                  </select>
                ) : field.type === "textarea" ? (
                  <textarea
                    value={values[field.name]}
                    onChange={(event) => handleFieldChange(field.name, event.target.value)}
                  />
                ) : (
                  <input
                    type={field.type}
                    value={values[field.name]}
                    onChange={(event) => handleFieldChange(field.name, event.target.value)}
                    required
                  />
                )}
              </label>
            ))}

            {checkError && (
              <div className="budget-check-banner error-banner">
                <AlertTriangle size={20} className="banner-icon" />
                <div className="banner-content">
                  <div className="banner-title">Budget Check Failed</div>
                  <div className="banner-details">
                    <span>{checkError}</span>
                  </div>
                </div>
              </div>
            )}

            {budgetCheckResult && !budgetCheckResult.over_budget && (
              <div className="budget-check-banner within-budget">
                <CheckCircle size={20} className="banner-icon" />
                <div className="banner-content">
                  <div className="banner-title">Budget Check Passed</div>
                  <div className="banner-details">
                    <span>Project Budget: CNY {Number(budgetCheckResult.project_budget).toLocaleString()}</span>
                    <span>New Total: <strong>CNY {Number(budgetCheckResult.new_total).toLocaleString()}</strong></span>
                    <span className="remaining">
                      Remaining: CNY {Number(budgetCheckResult.project_budget - budgetCheckResult.new_total).toLocaleString()}
                    </span>
                  </div>
                </div>
              </div>
            )}

            {budgetWarning && budgetWarning.over_budget && (
              <div className="budget-check-banner over-budget span-2">
                <AlertTriangle size={20} className="banner-icon" />
                <div className="banner-content">
                  <div className="banner-title">Budget Exceeded — Manager Confirmation Required</div>
                  <div className="banner-details">
                    <span>Project: {budgetWarning.project_name}</span>
                    <span>Project Budget: CNY {Number(budgetWarning.project_budget).toLocaleString()}</span>
                    <span>Current Total: CNY {Number(budgetWarning.current_total).toLocaleString()}</span>
                    <span>New Total: <strong>CNY {Number(budgetWarning.new_total).toLocaleString()}</strong></span>
                    <span className="excess">
                      Excess: <strong>CNY {Number(budgetWarning.excess_amount).toLocaleString()}</strong>
                    </span>
                  </div>
                  {!confirmed ? (
                    <div className="confirm-actions">
                      <button type="button" className="confirm-button" onClick={handleConfirmSave}>
                        <ShieldCheck size={16} /> Confirm & Save with Over-Budget Approval
                      </button>
                      <button type="button" className="cancel-button" onClick={handleCancelConfirm}>
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <div className="confirm-info">
                      <CheckCircle size={16} /> Manager has confirmed. Click Save to proceed.
                    </div>
                  )}
                </div>
              </div>
            )}

            <div className="form-actions">
              <button
                type="button"
                className="secondary-button"
                onClick={handleBudgetPreview}
                disabled={checking}
              >
                {checking ? "Checking..." : "Check Budget"}
              </button>
              <button
                className="submit-button"
                type="submit"
                disabled={saving || (checkError !== "" && !confirmed)}
              >
                {saving ? "Saving..." : "Save"}
              </button>
            </div>
          </form>
        ) : null}
      </section>

      <section className="panel">
        <div className="section-heading">
          <h2>Material Procurement</h2>
          <span>CNY {totalBudget.toLocaleString()}</span>
        </div>
        <DataTable columns={columns} rows={procurements} />
      </section>
    </div>
  );
}
