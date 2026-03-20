/**
 * PalomaOS - Frontend Application
 * Alpine.js app logic + SSE streaming (rich events) + memory management
 */

document.addEventListener("alpine:init", () => {
  Alpine.data("palomaOS", () => ({
    // State
    divisions: [],
    selectedAgent: null,
    messages: [],
    inputText: "",
    isStreaming: false,
    sidebarOpen: window.innerWidth >= 768,
    expandedDivisions: {},
    isLoading: true,
    // Memory
    showMemoryPanel: false,
    memoryText: "",
    memoryCategory: "decision",
    memories: [],
    memorySaving: false,
    // Tool pipeline state
    toolPipeline: [],
    thinkingText: "",
    // API base: always empty — Next.js rewrites proxy /api/* directly to PalomaOS
    _apiBase: '',

    // Initialize
    async init() {
      await this.loadAgents();
      this.isLoading = false;
      window.addEventListener("resize", () => {
        if (window.innerWidth >= 768) this.sidebarOpen = true;
      });
      // Auto-select agent from URL param (e.g. ?agent=platform_guide)
      const urlAgent = new URLSearchParams(window.location.search).get('agent');
      if (urlAgent) {
        this.$nextTick(() => this.openAgentById(urlAgent));
      }
    },

    // Load agents from API
    async loadAgents() {
      try {
        const res = await fetch(`${this._apiBase}/api/agents`);
        this.divisions = await res.json();
        if (this.divisions.length > 0) {
          this.expandedDivisions[this.divisions[0].id] = true;
        }
      } catch (e) {
        console.error("Error cargando agentes:", e);
      }
    },

    // Select an agent
    async selectAgent(agent, division) {
      this.selectedAgent = { ...agent, divisionName: division.name };
      this.messages = [];
      this.showMemoryPanel = false;
      this.toolPipeline = [];
      this.thinkingText = "";
      if (window.innerWidth < 768) this.sidebarOpen = false;
      await this.loadMemories();
    },

    // Toggle division collapse
    toggleDivision(divId) {
      this.expandedDivisions[divId] = !this.expandedDivisions[divId];
    },

    // Send message with rich SSE events
    async sendMessage() {
      const text = this.inputText.trim();
      if (!text || !this.selectedAgent || this.isStreaming) return;

      this.messages.push({ role: "user", content: text });
      this.inputText = "";
      this.isStreaming = true;
      this.toolPipeline = [];
      this.thinkingText = "";
      this.$nextTick(() => this.scrollToBottom());

      const history = this.messages.slice(0, -1).slice(-20).map((m) => ({
        role: m.role,
        content: m.content,
      }));

      const agentMsgIndex = this.messages.length;
      this.messages.push({ role: "assistant", content: "", tools: [] });

      try {
        const params = new URLSearchParams({
          agent_id: this.selectedAgent.id,
          message: text,
          history: JSON.stringify(history),
        });

        const eventSource = new EventSource(`${this._apiBase}/api/chat/stream?${params}`);

        // Thinking event - model is processing
        eventSource.addEventListener("thinking", (e) => {
          this.thinkingText = e.data;
          this.scrollToBottom();
        });

        // Tool start - a tool is being called
        eventSource.addEventListener("tool_start", (e) => {
          const data = JSON.parse(e.data);
          this.toolPipeline.push({
            name: data.name,
            label: data.label,
            args: data.args,
            status: "running",
            preview: "",
            chars: 0,
          });
          this.thinkingText = "";
          this.messages[agentMsgIndex].tools = [...this.toolPipeline];
          this.scrollToBottom();
        });

        // Tool result - a tool finished
        eventSource.addEventListener("tool_result", (e) => {
          const data = JSON.parse(e.data);
          const idx = this.toolPipeline.findIndex((t) => t.name === data.name && t.status === "running");
          if (idx !== -1) {
            this.toolPipeline[idx].status = "done";
            this.toolPipeline[idx].preview = data.preview;
            this.toolPipeline[idx].chars = data.chars;
          }
          this.messages[agentMsgIndex].tools = [...this.toolPipeline];
          if (data.name === 'save_memory') {
            this.loadMemories();
          }
          this.scrollToBottom();
        });

        // Token - streaming text
        eventSource.addEventListener("token", (e) => {
          if (this.thinkingText) this.thinkingText = "";
          this.messages[agentMsgIndex].content += e.data;
          this.scrollToBottom();
        });

        // Done
        eventSource.addEventListener("done", () => {
          eventSource.close();
          this.isStreaming = false;
          this.thinkingText = "";
        });

        eventSource.onerror = () => {
          eventSource.close();
          if (!this.messages[agentMsgIndex].content) {
            this.messages[agentMsgIndex].content =
              "Error: no se pudo conectar con el agente. Verifica tu configuracion.";
          }
          this.isStreaming = false;
          this.thinkingText = "";
        };
      } catch (e) {
        this.messages[agentMsgIndex].content = `Error: ${e.message}`;
        this.isStreaming = false;
        this.thinkingText = "";
      }
    },

    // Handle Enter key
    handleKeydown(e) {
      if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        this.sendMessage();
      }
    },

    // Scroll chat to bottom
    scrollToBottom() {
      this.$nextTick(() => {
        const container = document.getElementById("messages-container");
        if (container) container.scrollTop = container.scrollHeight;
      });
    },

    // Render markdown to HTML (with chart-json detection)
    renderMarkdown(text) {
      if (!text) return "";
      let html;
      if (typeof marked !== "undefined") {
        html = marked.parse(text);
      } else {
        html = text
          .replace(/&/g, "&amp;")
          .replace(/</g, "&lt;")
          .replace(/>/g, "&gt;")
          .replace(/\n/g, "<br>");
      }
      // Detect chart-json code blocks rendered by marked and replace with canvas containers
      html = html.replace(
        /<pre><code class="language-chart-json">([\s\S]*?)<\/code><\/pre>/g,
        (match, jsonStr) => {
          try {
            // Decode HTML entities that marked may have introduced
            const decoded = jsonStr
              .replace(/&amp;/g, "&")
              .replace(/&lt;/g, "<")
              .replace(/&gt;/g, ">")
              .replace(/&quot;/g, '"');
            JSON.parse(decoded); // validate JSON
            const chartId = "paloma-chart-" + (window._palomaChartCounter = (window._palomaChartCounter || 0) + 1);
            return `<div class="paloma-chart" data-chart-id="${chartId}" data-chart-config="${encodeURIComponent(decoded)}"><canvas id="${chartId}"></canvas></div>`;
          } catch (e) {
            return match; // JSON incomplete or invalid — keep as code block
          }
        }
      );
      // Schedule chart rendering after DOM update
      this.$nextTick(() => this._renderPendingCharts());
      return html;
    },

    // Initialize Chart.js instances for any unrendered chart containers
    _renderPendingCharts() {
      document.querySelectorAll(".paloma-chart:not([data-rendered])").forEach((el) => {
        const chartId = el.getAttribute("data-chart-id");
        const configStr = decodeURIComponent(el.getAttribute("data-chart-config") || "");
        const canvas = document.getElementById(chartId);
        if (!canvas || !configStr) return;
        try {
          const config = JSON.parse(configStr);
          // Apply dark theme defaults
          if (config.options) {
            config.options.responsive = true;
            config.options.maintainAspectRatio = false;
          } else {
            config.options = { responsive: true, maintainAspectRatio: false };
          }
          // Ensure plugins defaults for dark theme
          config.options.plugins = config.options.plugins || {};
          config.options.plugins.legend = config.options.plugins.legend || {};
          config.options.plugins.legend.labels = { ...{ color: "#E1E7EF" }, ...(config.options.plugins.legend.labels || {}) };
          if (config.options.plugins.title) {
            config.options.plugins.title.color = config.options.plugins.title.color || "#E1E7EF";
          }
          // Scale colors for dark theme
          config.options.scales = config.options.scales || {};
          for (const axis of ["x", "y"]) {
            config.options.scales[axis] = config.options.scales[axis] || {};
            config.options.scales[axis].ticks = { ...{ color: "#7B8CA6" }, ...(config.options.scales[axis].ticks || {}) };
            config.options.scales[axis].grid = { ...{ color: "rgba(123,140,166,0.12)" }, ...(config.options.scales[axis].grid || {}) };
          }
          new Chart(canvas, config);
          el.setAttribute("data-rendered", "true");
        } catch (e) {
          console.warn("Chart render error:", e);
        }
      });
    },

    // Tool icon based on name
    toolIcon(name) {
      const icons = {
        web_search: "M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z",
        read_file: "M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z",
        list_documents: "M4 6h16M4 10h16M4 14h16M4 18h16",
        google_trends: "M3 17l6-6 4 4 8-8M17 7h4v4",
        google_trends_related: "M7 7h10v10M7 17L17 7M3 21l4-4",
        google_trending: "M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-2 15l-5-5 1.41-1.41L10 14.17l7.59-7.59L19 8l-9 9z",
        generate_chart: "M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z",
        save_memory: "M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2",
      };
      return icons[name] || "M13 10V3L4 14h7v7l9-11h-7z";
    },

    // Division SVG icon paths (sidebar icons)
    divisionIcon(divisionId) {
      const icons = {
        // Producto y Estrategia - target/crosshair
        producto_estrategia: "M12 8V4m0 4a4 4 0 100 8 4 4 0 000-8zM12 20v-4M4 12h4m8 0h4",
        // Contexto y Relaciones Publicas - globe/network
        contexto_relaciones: "M12 21a9 9 0 100-18 9 9 0 000 18zM3.6 9h16.8M3.6 15h16.8M12 3a15.3 15.3 0 014 18M12 3a15.3 15.3 0 00-4 18",
        // Paid Media - megaphone/speaker
        paid_media: "M11 5.882V19.24a1.76 1.76 0 01-3.417.592l-2.147-6.15M18 13a3 3 0 100-6M5.436 13.683A4.001 4.001 0 017 6h1.832c4.1 0 7.625-1.234 9.168-3v14c-1.543-1.766-5.067-3-9.168-3H7a3.988 3.988 0 01-1.564-.317z",
        // Soporte y War Room - building/command
        soporte_war_room: "M3 21h18M3 10h18M3 7l9-4 9 4M4 10v11M20 10v11M8 14v3M12 14v3M16 14v3",
        // Crisis y Testing - shield
        crisis_testing: "M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z",
      };
      return icons[divisionId] || "M4 6h16M4 12h16M4 18h16";
    },

    // Agent SVG icon paths (unique per agent)
    agentIcon(agentId) {
      const icons = {
        // Producto y Estrategia
        trend_researcher: "M13 7h8m0 0v8m0-8l-8 8-4-4-6 6",
        feedback_synthesizer: "M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z",
        behavioral_nudge_engine: "M9.663 17h4.673M12 3v1m6.364 1.636l-.707.707M21 12h-1M4 12H3m3.343-5.657l-.707-.707m2.828 9.9a5 5 0 117.072 0l-.548.547A3.374 3.374 0 0014 18.469V19a2 2 0 11-4 0v-.531c0-.895-.356-1.754-.988-2.386l-.548-.547z",
        // Contexto y Relaciones Publicas
        cultural_intelligence_strategist: "M3.055 11H5a2 2 0 012 2v1a2 2 0 002 2 2 2 0 012 2v2.945M8 3.935V5.5A2.5 2.5 0 0010.5 8h.5a2 2 0 012 2 2 2 0 104 0 2 2 0 012-2h1.064M15 20.488V18a2 2 0 012-2h3.064M21 12a9 9 0 11-18 0 9 9 0 0118 0z",
        report_distribution_agent: "M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z",
        // Paid Media
        ad_creative_strategist: "M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z",
        search_query_analyst: "M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z",
        // Soporte y War Room
        executive_summary_generator: "M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-3 7h3m-3 4h3m-6-4h.01M9 16h.01",
        legal_compliance_checker: "M3 6l3 1m0 0l-3 9a5.002 5.002 0 006.001 0M6 7l3 9M6 7l6-2m6 2l3-1m-3 1l-3 9a5.002 5.002 0 006.001 0M18 7l3 9m-3-9l-6-2m0-2v2m0 16V5m0 16H9m3 0h3",
        // Crisis y Testing
        incident_response_commander: "M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z",
        reality_checker: "M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z",
        // Soporte - Asistente de Ayuda
        platform_guide: "M8.228 9c.549-1.165 2.03-2 3.772-2 2.21 0 4 1.343 4 3 0 1.4-1.278 2.575-3.006 2.907-.542.104-.994.54-.994 1.093m0 3h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z",
      };
      return icons[agentId] || "M13 10V3L4 14h7v7l9-11h-7z";
    },

    // ---- Memory ----

    async loadMemories() {
      if (!this.selectedAgent) return;
      try {
        const res = await fetch(`${this._apiBase}/api/memory/${this.selectedAgent.id}`);
        this.memories = await res.json();
      } catch (e) {
        this.memories = [];
      }
    },

    async saveMemory() {
      if (!this.memoryText.trim() || !this.selectedAgent) return;
      this.memorySaving = true;
      try {
        await fetch(`${this._apiBase}/api/memory`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            agent_id: this.selectedAgent.id,
            content: this.memoryText.trim(),
            category: this.memoryCategory,
          }),
        });
        this.memoryText = "";
        await this.loadMemories();
      } catch (e) {
        console.error("Error guardando memoria:", e);
      }
      this.memorySaving = false;
    },

    async clearMemories() {
      if (!this.selectedAgent || !confirm("Eliminar todas las memorias de este agente?")) return;
      try {
        await fetch(`${this._apiBase}/api/memory/${this.selectedAgent.id}`, { method: "DELETE" });
        this.memories = [];
      } catch (e) {
        console.error("Error limpiando memorias:", e);
      }
    },

    // Open any agent by ID (used by URL param ?agent=xxx)
    openAgentById(agentId) {
      for (const division of this.divisions) {
        const agent = division.agents.find(a => a.id === agentId);
        if (agent) {
          this.expandedDivisions[division.id] = true;
          this.selectAgent(agent, division);
          // Auto-send welcome for the guide agent
          if (agentId === 'platform_guide') {
            this.$nextTick(() => {
              if (this.messages.length === 0) {
                this.inputText = 'Hola, soy nuevo en la plataforma. Dame un recorrido general.';
                this.sendMessage();
              }
            });
          }
          return;
        }
      }
    },

    // Open the platform guide agent directly (used by help button)
    openGuide() {
      this.openAgentById('platform_guide');
    },

    get totalAgents() {
      return this.divisions.reduce((sum, d) => sum + d.agents.length, 0);
    },
  }));
});
