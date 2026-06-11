import { useState } from "react";
import { Plus, AlertTriangle, CheckCircle, ShieldCheck, XCircle } from "lucide-react";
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
  const [budgetOverrunWarning, setBudgetOverrunWarning] = useState(null);
  const [budgetCheckResult, setBudgetCheckResult] = useState(null);
  const [checking, setChecking] = useState(false);
  const [budgetCheckError, setBudgetCheckError] = useState("");
  const [saveError, setSaveError] = useState("");

  function resetForm() {
    setExpanded(false);
    setValues(procurementFields.reduce((next, field) => ({ ...next, [field.name]: initialValue(field) }), {}));
    setBudgetOverrunWarning(null);
    setBudgetCheckResult(null);
    setBudgetCheckError("");
    setSaveError("");
  }

  function handleFieldChange(name, value) {
    setValues((prev) => ({ ...prev, [name]: value }));
    setBudgetOverrunWarning(null);
    setBudgetCheckResult(null);
    setBudgetCheckError("");
    setSaveError("");
  }

  async function performBudgetCheck(payload) {
    setChecking(true);
    setBudgetCheckError("");
    try {
      const result = await procurementApi.checkBudget({
        project_id: payload.project_id,
        new_procurement_budget: payload.budget,
      });
      setBudgetCheckResult(result);
      if (result.over_budget) {
        setBudgetOverrunWarning(result);
      }
      return result;
    } catch (err) {
      setBudgetCheckError(err.message || "Unable to verify budget. Please try again.");
      return null;
    } finally {
      setChecking(false);
    }
  }

  async function submitPayload(confirmed = false) {
    setSaving(true);
    setSaveError("");
    setBudgetOverrunWarning(null);
    try {
      const payload = normalize(procurementFields, values);
      if (confirmed) {
        payload.budget_confirmed = true;
      }

      await createRecord("procurements", payload);
      resetForm();
    } catch (err) {
      if (err instanceof ApiError && err.status === 422) {
        const warning = extractBudgetWarning(err.data);
        if (warning) {
          setBudgetOverrunWarning(warning);
        } else {
          setSaveError(err.message || "Server rejected the request.");
        }
      } else {
        setSaveError(err.message || "Failed to save procurement.");
      }
    } finally {
      setSaving(false);
    }
  }

  async function handleSubmit(event) {
    if (event) event.preventDefault();
    submitPayload(false);
  }

  async function handleConfirmAndSave() {
    submitPayload(true);
  }

  function handleCancelConfirm() {
    setBudgetOverrunWarning(null);
  }

  async function handleBudgetPreview() {
    const payload = normalize(procurementFields, values);
    await performBudgetCheck(payload);
  }

  const saveDisabled = saving || checking;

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

            {budgetCheckError && (
              <div className="budget-check-banner error-banner">
                <AlertTriangle size={20} className="banner-icon" />
                <div className="banner-content">
                  <div className="banner-title">Budget Check Failed</div>
                  <div className="banner-details">
                    <span>{budgetCheckError}</span>
                  </div>
                </div>
              </div>
            )}

            {saveError && (
              <div className="budget-check-banner error-banner">
                <XCircle size={20} className="banner-icon" />
                <div className="banner-content">
                  <div className="banner-title">Failed to Save</div>
                  <div className="banner-details">
                    <span>{saveError}</span>
                  </div>
                </div>
              </div>
            )}

            {budgetCheckResult && !budgetCheckResult.over_budget && !budgetOverrunWarning && (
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

            {budgetOverrunWarning && budgetOverrunWarning.over_budget && (
              <div className="budget-check-banner over-budget span-2">
                <AlertTriangle size={20} className="banner-icon" />
                <div className="banner-content">
                  <div className="banner-title">Budget Exceeded — Manager Confirmation Required</div>
                  <div className="banner-details">
                    <span>Project: {budgetOverrunWarning.project_name}</span>
                    <span>Project Budget: CNY {Number(budgetOverrunWarning.project_budget).toLocaleString()}</span>
                    <span>Current Total: CNY {Number(budgetOverrunWarning.current_total).toLocaleString()}</span>
                    <span>New Total: <strong>CNY {Number(budgetOverrunWarning.new_total).toLocaleString()}</strong></span>
                    <span className="excess">
                      Excess: <strong>CNY {Number(budgetOverrunWarning.excess_amount).toLocaleString()}</strong>
                    </span>
                  </div>
                  <div className="confirm-actions">
                    <button
                      type="button"
                      className="confirm-button"
                      onClick={handleConfirmAndSave}
                      disabled={saving}
                    >
                      <ShieldCheck size={16} /> Confirm & Save with Over-Budget Approval
                    </button>
                    <button type="button" className="cancel-button" onClick={handleCancelConfirm}>
                      Cancel
                    </button>
                  </div>
                </div>
              </div>
            )}

            <div className="form-actions">
              <button
                type="button"
                className="secondary-button"
                onClick={handleBudgetPreview}
                disabled={checking || saving}
              >
                {checking ? "Checking..." : "Check Budget"}
              </button>
              <button
                className="submit-button"
                type="submit"
                disabled={saveDisabled}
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
