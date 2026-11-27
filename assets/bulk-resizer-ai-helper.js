(function () {
  "use strict";

  async function solveError(errorContext) {
    try {
      const response = await fetch("/api/ai-agent/solve-error", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(errorContext),
      });

      if (!response.ok) return null;
      return await response.json();
    } catch (_err) {
      return null;
    }
  }

  window.YKBulkResizerAI = {
    solveError,
  };
})();
