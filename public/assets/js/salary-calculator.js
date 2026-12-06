/**
 * Interactive Vietnam Gross <-> Net Salary Calculator (strict CSP compliant, zero inline handlers).
 */
(function () {
  "use strict";

  function fmtVnd(value) {
    return `${Math.round(Number(value) || 0).toLocaleString("vi-VN")} ₫`;
  }

  function setText(id, text) {
    const el = document.getElementById(id);
    if (el) el.textContent = text;
  }

  function renderPitBrackets(brackets) {
    const tbody = document.getElementById("gnPitTableBody");
    if (!tbody || !Array.isArray(brackets)) return;
    tbody.textContent = "";
    brackets.forEach((b) => {
      const tr = document.createElement("tr");
      tr.className = b.tax > 0 ? "bg-blue-50/40" : "";
      const cols = [
        `Bậc ${b.level} (${b.label})`,
        `${b.ratePercent}%`,
        fmtVnd(b.taxableAmount),
        fmtVnd(b.tax),
      ];
      cols.forEach((txt, idx) => {
        const td = document.createElement("td");
        td.className = idx >= 2 ? "py-[8px] px-[10px] text-right tabular-nums" : "py-[8px] px-[10px]";
        if (idx === 3 && b.tax > 0) td.classList.add("font-[600]", "text-rose-600");
        td.textContent = txt;
        tr.appendChild(td);
      });
      tbody.appendChild(tr);
    });
  }

  function renderResult(result) {
    const panel = document.getElementById("gnResultPanel");
    if (panel) panel.classList.remove("hidden");

    setText("gnResGrossVnd", fmtVnd(result.grossVnd));
    setText("gnResGrossUsd", `≈ $${Number(result.grossUsd || 0).toLocaleString("en-US")}`);
    setText("gnResNetVnd", fmtVnd(result.netVnd));
    setText("gnResNetUsd", `≈ $${Number(result.netUsd || 0).toLocaleString("en-US")}`);
    setText("gnResBhxh", `-${fmtVnd(result.bhxh)}`);
    setText("gnResBhyt", `-${fmtVnd(result.bhyt)}`);
    setText("gnResBhtn", `-${fmtVnd(result.bhtn)}`);
    setText("gnResTotalIns", `-${fmtVnd(result.totalInsurance)}`);
    setText("gnResIncomeBeforeTax", fmtVnd(result.incomeBeforeTax));
    setText("gnResPersonalDed", `-${fmtVnd(result.personalDeduction)}`);
    setText("gnResDependentDed", `-${fmtVnd(result.dependentDeduction)}`);
    setText("gnResTaxableIncome", fmtVnd(result.taxableIncome));
    setText("gnResPit", `-${fmtVnd(result.pit)}`);

    if (result.employerCost) {
      setText("gnResEmpTotal", fmtVnd(result.employerCost.totalCost));
      setText("gnResEmpIns", fmtVnd(result.employerCost.totalInsurance));
    }

    renderPitBrackets(result.pitBrackets);
  }

  function buildGrossNetParams(directionInput) {
    const getVal = (id, def = "") => document.getElementById(id)?.value || def;
    const params = new URLSearchParams();
    params.set("amount", getVal("gnAmount"));
    params.set("currency", getVal("gnCurrency", "VND"));
    params.set("dependents", getVal("gnDependents", "0"));
    params.set("region", getVal("gnRegion", "1"));
    params.set("direction", directionInput?.value || "gross_to_net");
    const ins = getVal("gnInsuranceSalary").trim();
    if (ins) params.set("insuranceSalary", ins);
    return params;
  }

  function showError(errorBox, message) {
    if (!errorBox) return;
    errorBox.textContent = message;
    errorBox.classList.toggle("hidden", !message);
  }

  function initGrossNetCalculator() {
    const form = document.getElementById("grossNetForm");
    if (!form) return;

    const directionInput = document.getElementById("gnDirection");
    const errorBox = document.getElementById("gnErrorBox");
    const btnGrossToNet = document.getElementById("btnModeGrossToNet");
    const btnNetToGross = document.getElementById("btnModeNetToGross");
    const activeCls = "px-[14px] py-[8px] rounded-[8px] text-[13px] font-[600] bg-[#0088FF] text-white cursor-pointer transition";
    const idleCls = "px-[14px] py-[8px] rounded-[8px] text-[13px] font-[600] bg-gray-100 text-gray-700 hover:bg-gray-200 cursor-pointer transition";

    const setMode = (mode) => {
      if (directionInput) directionInput.value = mode;
      const isG2N = mode === "gross_to_net";
      if (btnGrossToNet) btnGrossToNet.className = isG2N ? activeCls : idleCls;
      if (btnNetToGross) btnNetToGross.className = isG2N ? idleCls : activeCls;
    };

    if (btnGrossToNet) btnGrossToNet.addEventListener("click", () => setMode("gross_to_net"));
    if (btnNetToGross) btnNetToGross.addEventListener("click", () => setMode("net_to_gross"));

    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      showError(errorBox, "");
      try {
        const params = buildGrossNetParams(directionInput);
        const res = await fetch(`/api/salary/gross-net?${params.toString()}`, {
          headers: { Accept: "application/json" },
        });
        const data = await res.json();
        if (!res.ok || !data.success) {
          showError(errorBox, data.message || "Không thể tính lương. Vui lòng kiểm tra lại dữ liệu.");
          return;
        }
        renderResult(data.result);
      } catch {
        showError(errorBox, "Lỗi kết nối máy chủ khi tính lương Gross/Net.");
      }
    });
  }

  document.addEventListener("DOMContentLoaded", initGrossNetCalculator);
})();
