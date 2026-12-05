/**
 * Admin Dashboard — 30-day registration growth Chart.js renderer.
 */
(function () {
  "use strict";

  function parseChartData() {
    const dataEl = document.getElementById("dashboardChartData");
    if (!dataEl) return null;
    try {
      return JSON.parse(dataEl.textContent || "{}");
    } catch {
      return null;
    }
  }

  function initDashboardChart() {
    const ctx = document.getElementById("registrationChart");
    const chartData = parseChartData();
    if (!ctx || !chartData || typeof window.Chart === "undefined") return;

    new window.Chart(ctx, {
      type: "line",
      data: {
        labels: chartData.labels,
        datasets: [
          {
            label: "Ứng viên",
            data: chartData.candidates,
            borderColor: "#0088FF",
            backgroundColor: "rgba(0, 136, 255, 0.08)",
            fill: true,
            tension: 0.3,
            borderWidth: 2,
            pointRadius: 4,
            pointHoverRadius: 6,
          },
          {
            label: "Nhà tuyển dụng",
            data: chartData.employers,
            borderColor: "#000065",
            backgroundColor: "rgba(0, 0, 101, 0.08)",
            fill: true,
            tension: 0.3,
            borderWidth: 2,
            pointRadius: 4,
            pointHoverRadius: 6,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: {
            display: true,
            position: "top",
            labels: {
              font: { size: 12, family: "Lexend" },
            },
          },
          tooltip: {
            enabled: true,
            mode: "index",
            intersect: false,
          },
        },
        scales: {
          y: {
            beginAtZero: true,
            ticks: { precision: 0 },
          },
        },
      },
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initDashboardChart);
  } else {
    initDashboardChart();
  }
})();
