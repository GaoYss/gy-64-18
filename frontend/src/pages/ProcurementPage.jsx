import { useState } from "react";
import { Plus, AlertTriangle, CheckCircle } from "lucide-react";
import { DataTable } from "../components/DataTable.jsx";
import { StatusBadge } from "../components/StatusBadge.jsx";
import { useAppData } from "../context/AppContext.jsx";
import { procurementFields } from "../modules/forms.js";
import { procurementApi } from "../api/modules.js";

const columns = [
  { key: "project_name", label: "Project" },
  { key: "material", label: "Material" },
  { key: "supplier", label: "Supplier" },
  { key: "quantity", label: "Qty", render: (row) => `${row.quantity} ${row.unit}` },
  { key: "budget", label: "Budget", render: (row) => `CNY ${Number(row.budget).toLocaleString()}` },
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

export function ProcurementPage() {
  const { procurements, createRecord } = useAppData();
  const totalBudget = procurements.reduce((sum, item) => sum + Number(item.budget), 0);

  const [expanded, setExpanded] = useState(false);
  const [saving, setSaving] = useState(false);
  const [values, setValues] = useState(() =>
    procurementFields.reduce((next, field) => ({ ...next, [field.name]: initialValue(field) }), {}),
  );
  const [budgetCheckResult, setBudgetCheckResult] = useState(null);
  const [checking, setChecking] = useState(false);

  async function performBudgetCheck(payload) {
    setChecking(true);
    try {
      const result = await procurementApi.checkBudget({
        project_id: payload.project_id,
        new_procurement_budget: payload.budget,
      });
      setBudgetCheckResult(result);
      return result;
    } catch (err) {
      console.error("Budget check failed:", err);
      return null;
    } finally {
      setChecking(false);
    }
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setSaving(true);
    try {
      const payload = normalize(procurementFields, values);

      let checkResult = budgetCheckResult;
      if (!checkResult || checkResult.project_id !== payload.project_id || checkResult.new_total !== (checkResult.current_total + payload.budget)) {
        checkResult = await performBudgetCheck(payload);
      }

      let proceed = true;
      if (checkResult && checkResult.over_budget) {
        proceed = window.confirm(
          `⚠️ BUDGET WARNING\n\n` +
          `Project: ${checkResult.project_name}\n` +
          `Project Budget: CNY ${Number(checkResult.project_budget).toLocaleString()}\n` +
          `Current Procurement Total: CNY ${Number(checkResult.current_total).toLocaleString()}\n` +
          `New Procurement Budget: CNY ${Number(payload.budget).toLocaleString()}\n\n` +
          `NEW TOTAL: CNY ${Number(checkResult.new_total).toLocaleString()}\n` +
          `EXCESS: CNY ${Number(checkResult.excess_amount).toLocaleString()}\n\n` +
          `This will exceed the project budget.\nPlease confirm with the project manager.\n\n` +
          `Click OK to save anyway, or Cancel to review.`
        );
      }

      if (proceed) {
        await createRecord("procurements", payload);
        setExpanded(false);
        setValues(procurementFields.reduce((next, field) => ({ ...next, [field.name]: initialValue(field) }), {}));
        setBudgetCheckResult(null);
      }
    } finally {
      setSaving(false);
    }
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
                    onChange={(event) => { setValues({ ...values, [field.name]: event.target.value }); setBudgetCheckResult(null); }}
                  >
                    {field.options.map((option) => (
                      <option key={option} value={option}>{option}</option>
                    ))}
                  </select>
                ) : field.type === "textarea" ? (
                  <textarea
                    value={values[field.name]}
                    onChange={(event) => { setValues({ ...values, [field.name]: event.target.value }); setBudgetCheckResult(null); }}
                  />
                ) : (
                  <input
                    type={field.type}
                    value={values[field.name]}
                    onChange={(event) => { setValues({ ...values, [field.name]: event.target.value }); setBudgetCheckResult(null); }}
                    required
                  />
                )}
              </label>
            ))}

            {budgetCheckResult && (
              <div
                className={`budget-check-banner ${budgetCheckResult.over_budget ? "over-budget" : "within-budget"}`}
              >
                {budgetCheckResult.over_budget ? (
                  <AlertTriangle size={20} className="banner-icon" />
                ) : (
                  <CheckCircle size={20} className="banner-icon" />
                )}
                <div className="banner-content">
                  <div className="banner-title">
                    {budgetCheckResult.over_budget ? "Budget Exceeded Warning" : "Budget Check Passed"}
                  </div>
                  <div className="banner-details">
                    <span>Project Budget: CNY {Number(budgetCheckResult.project_budget).toLocaleString()}</span>
                    <span>Current Total: CNY {Number(budgetCheckResult.current_total).toLocaleString()}</span>
                    <span>
                      New Total: <strong>CNY {Number(budgetCheckResult.new_total).toLocaleString()}</strong>
                    </span>
                    {budgetCheckResult.over_budget && (
                      <span className="excess">
                        Excess: <strong>CNY {Number(budgetCheckResult.excess_amount).toLocaleString()}</strong>
                      </span>
                    )}
                    {!budgetCheckResult.over_budget && (
                      <span className="remaining">
                        Remaining: CNY {Number(budgetCheckResult.project_budget - budgetCheckResult.new_total).toLocaleString()}
                      </span>
                    )}
                  </div>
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
              <button className="submit-button" type="submit" disabled={saving}>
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
