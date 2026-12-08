// public/assets/js/webmcp.js
// Đăng ký các công cụ WebMCP (navigator.modelContext / document.modelContext) cho AI Agents chạy trên trình duyệt.
(function registerVnItJobsWebMcp() {
  function fetchJsonOrText(url, acceptHeader) {
    return fetch(url, {
      method: "GET",
      headers: { Accept: acceptHeader },
      credentials: "same-origin",
    }).then((response) => {
      if (!response.ok) {
        throw new Error("Request failed with HTTP " + response.status);
      }
      if (acceptHeader.indexOf("application/json") !== -1) {
        return response.json();
      }
      return response.text();
    });
  }

  function buildSearchJobsTool() {
    return {
      name: "search_it_jobs",
      description:
        "Search active IT jobs in Vietnam on VN.ITJobs by keyword, city slug (ha-noi, ho-chi-minh, da-nang, khac), and result limit.",
      inputSchema: {
        type: "object",
        properties: {
          q: {
            type: "string",
            description: "Job title, skill, or company keyword (e.g. Golang, ReactJS, DevOps).",
          },
          city: {
            type: "string",
            enum: ["ha-noi", "ho-chi-minh", "da-nang", "khac"],
            description: "Optional city slug filter.",
          },
          limit: {
            type: "number",
            description: "Maximum number of jobs to return (1-20, default 10).",
          },
        },
      },
      execute: function executeSearchItJobs(params) {
        const input = params && typeof params === "object" ? params : {};
        const qs = new URLSearchParams();
        if (input.q) qs.set("q", String(input.q).slice(0, 100));
        if (input.city) qs.set("city", String(input.city));
        if (input.limit) qs.set("limit", String(input.limit));
        const querySuffix = qs.toString() ? "?" + qs.toString() : "";
        return fetchJsonOrText("/.well-known/search" + querySuffix, "text/markdown");
      },
    };
  }

  function buildSalaryBenchmarkTool() {
    return {
      name: "calculate_it_salary",
      description:
        "Look up Vietnam IT developer salary benchmark by seniority level, tech skill slug, and city.",
      inputSchema: {
        type: "object",
        properties: {
          position: {
            type: "string",
            enum: ["intern", "fresher", "junior", "middle", "senior", "manager"],
            description: "Developer seniority level.",
          },
          skill: {
            type: "string",
            description: "Primary tech skill slug (e.g. reactjs, nodejs, golang, python, devops).",
          },
          city: {
            type: "string",
            enum: ["ha-noi", "ho-chi-minh", "da-nang", "khac"],
            description: "City slug filter.",
          },
        },
      },
      execute: function executeCalculateItSalary(params) {
        const input = params && typeof params === "object" ? params : {};
        const qs = new URLSearchParams();
        if (input.position) qs.set("position", String(input.position));
        if (input.skill) qs.set("skill", String(input.skill));
        if (input.city) qs.set("city", String(input.city));
        return fetchJsonOrText("/api/v1/salary/calculate?" + qs.toString(), "application/json");
      },
    };
  }

  function buildGrossNetTool() {
    return {
      name: "convert_gross_net_salary",
      description:
        "Convert Vietnam IT salary between Gross and Net (VND) including social insurance and personal income tax.",
      inputSchema: {
        type: "object",
        required: ["amount"],
        properties: {
          amount: {
            type: "number",
            description: "Monthly salary amount in VND (e.g. 30000000).",
          },
          mode: {
            type: "string",
            enum: ["gross_to_net", "net_to_gross"],
            description: "Conversion direction (default gross_to_net).",
          },
          dependents: {
            type: "number",
            description: "Number of tax dependents (default 0).",
          },
          region: {
            type: "number",
            enum: [1, 2, 3, 4],
            description: "Vietnam minimum wage region (1-4, default 1).",
          },
        },
      },
      execute: function executeConvertGrossNet(params) {
        const input = params && typeof params === "object" ? params : {};
        const qs = new URLSearchParams();
        if (input.amount !== undefined) qs.set("amount", String(input.amount));
        if (input.mode) qs.set("mode", String(input.mode));
        if (input.dependents !== undefined) qs.set("dependents", String(input.dependents));
        if (input.region !== undefined) qs.set("region", String(input.region));
        return fetchJsonOrText("/api/v1/salary/gross-net?" + qs.toString(), "application/json");
      },
    };
  }

  function resolveModelContexts() {
    const contexts = [];
    if (typeof navigator !== "undefined" && navigator.modelContext) {
      contexts.push(navigator.modelContext);
    }
    if (
      typeof document !== "undefined" &&
      document.modelContext &&
      contexts.indexOf(document.modelContext) === -1
    ) {
      contexts.push(document.modelContext);
    }
    return contexts;
  }

  function registerSingleTool(ctx, tool) {
    try {
      ctx.registerTool(tool);
    } catch (err) {
      if (typeof window !== "undefined") {
        window.__webMcpLastError = err && err.message ? err.message : String(err);
      }
    }
  }

  function registerToolsOnContext(ctx, tools) {
    if (typeof ctx.registerTool !== "function") return;
    for (let j = 0; j < tools.length; j += 1) {
      registerSingleTool(ctx, tools[j]);
    }
  }

  const contexts = resolveModelContexts();
  if (contexts.length === 0) return;

  const tools = [buildSearchJobsTool(), buildSalaryBenchmarkTool(), buildGrossNetTool()];
  for (let i = 0; i < contexts.length; i += 1) {
    registerToolsOnContext(contexts[i], tools);
  }
})();
