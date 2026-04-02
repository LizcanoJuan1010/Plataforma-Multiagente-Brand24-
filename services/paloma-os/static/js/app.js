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
    loadError: null,
    // Memory
    showMemoryPanel: false,
    memoryText: "",
    memoryCategory: "decision",
    memories: [],
    memorySaving: false,
    // Tool pipeline state
    toolPipeline: [],
    thinkingText: "",
    // Conversation history
    showHistoryPanel: false,
    conversationHistory: [],
    currentConversationId: null,
    // API base (always empty — Next.js rewrites /api/* to backend)
    _apiBase: '',
    // Internal: EventSource ref, scroll debounce, markdown cache
    _activeEventSource: null,
    _scrollTimer: null,
    _mdCache: new Map(),

    // Initialize
    async init() {
      await this.loadAgents();
      this.isLoading = false;

      // Auto-select agent from URL query parameter (?agent=agent_id)
      const urlParams = new URLSearchParams(window.location.search);
      const agentParam = urlParams.get("agent");
      if (agentParam) {
        for (const division of this.divisions) {
          const agent = division.agents.find((a) => a.id === agentParam);
          if (agent) {
            this.expandedDivisions[division.id] = true;
            await this.selectAgent(agent, division);
            break;
          }
        }
      }

      // D4: Debounced resize handler
      let _resizeTimer;
      window.addEventListener("resize", () => {
        clearTimeout(_resizeTimer);
        _resizeTimer = setTimeout(() => {
          if (window.innerWidth >= 768) this.sidebarOpen = true;
        }, 200);
      });
    },

    // Load agents from API
    async loadAgents() {
      this.loadError = null;
      try {
        const res = await fetch(`${this._apiBase}/api/agents`);
        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
        }
        this.divisions = await res.json();
        if (this.divisions.length > 0) {
          this.expandedDivisions[this.divisions[0].id] = true;
        }
      } catch (e) {
        console.error("Error cargando agentes:", e);
        this.loadError = "No se pudieron cargar los agentes. Verifica que el servidor PalomaOS este activo.";
      }
    },

    // Select an agent
    async selectAgent(agent, division) {
      // D3: Close active EventSource if exists
      if (this._activeEventSource) {
        this._activeEventSource.close();
        this._activeEventSource = null;
        this.isStreaming = false;
      }
      this.selectedAgent = { ...agent, divisionName: division.name };
      this.messages = [];
      this.showMemoryPanel = false;
      this.showHistoryPanel = false;
      this.toolPipeline = [];
      this.thinkingText = "";
      this.currentConversationId = null;
      if (window.innerWidth < 768) this.sidebarOpen = false;
      await this.loadMemories();
      await this.loadConversationHistory();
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
      this.$nextTick(() => this.scrollToBottomNow());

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
        this._activeEventSource = eventSource;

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
          this._activeEventSource = null;
          this.isStreaming = false;
          this.thinkingText = "";
          // Auto-save conversation
          this.autoSaveConversation();
        });

        eventSource.onerror = () => {
          eventSource.close();
          this._activeEventSource = null;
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

    // D1: Debounced scroll for SSE token events (80ms), direct for user actions
    scrollToBottom() {
      clearTimeout(this._scrollTimer);
      this._scrollTimer = setTimeout(() => {
        const container = document.getElementById("messages-container");
        if (container) container.scrollTop = container.scrollHeight;
      }, 80);
    },

    // Direct scroll (no debounce) for user-initiated actions
    scrollToBottomNow() {
      this.$nextTick(() => {
        const container = document.getElementById("messages-container");
        if (container) container.scrollTop = container.scrollHeight;
      });
    },

    // D2: Render markdown to HTML with memoization (cache completed messages)
    renderMarkdown(text) {
      if (!text) return "";
      // Check cache for completed messages (not the currently streaming one)
      const isStreaming = this.isStreaming && this.messages.length > 0 &&
        this.messages[this.messages.length - 1].content === text;
      if (!isStreaming && this._mdCache.has(text)) {
        // Always schedule chart rendering for cached messages that may
        // have had their DOM replaced by Alpine re-renders
        this.$nextTick(() => this._renderPendingCharts());
        return this._mdCache.get(text);
      }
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
      // Regex tolerates extra classes (e.g. "hljs language-chart-json")
      html = html.replace(
        /<pre><code[^>]*class="[^"]*language-chart-json[^"]*"[^>]*>([\s\S]*?)<\/code><\/pre>/g,
        (match, jsonStr) => {
          try {
            // Decode all HTML entities that marked may have introduced
            const ta = document.createElement("textarea");
            ta.innerHTML = jsonStr;
            const decoded = ta.value;
            JSON.parse(decoded); // validate JSON
            const chartId = "paloma-chart-" + (window._palomaChartCounter = (window._palomaChartCounter || 0) + 1);
            return `<div class="paloma-chart" data-chart-id="${chartId}" data-chart-config="${encodeURIComponent(decoded)}"><canvas id="${chartId}"></canvas></div>`;
          } catch (e) {
            return match; // JSON incomplete or invalid — keep as code block
          }
        }
      );
      // Detect [REPORT:filename] markers and render download buttons
      html = html.replace(
        /\[REPORT:([^\]]+)\]/g,
        (match, filename) => {
          return `<a href="${this._apiBase}/api/reports/${encodeURIComponent(filename)}" download class="inline-flex items-center gap-2 mt-2 px-4 py-2 bg-emerald-600/20 border border-emerald-500/40 text-emerald-400 rounded-lg hover:bg-emerald-600/30 transition-colors text-sm font-medium"><svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 10v6m0 0l-3-3m3 3l3-3m2 8H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"/></svg>Descargar Reporte</a>`;
        }
      );
      // Schedule chart rendering after DOM update
      this.$nextTick(() => this._renderPendingCharts());
      // Cache completed messages (LRU: limit to 100 entries)
      if (!isStreaming) {
        if (this._mdCache.size >= 100) {
          const firstKey = this._mdCache.keys().next().value;
          this._mdCache.delete(firstKey);
        }
        this._mdCache.set(text, html);
      }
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
        read_google_sheets: "M3 10h18M3 14h18M3 18h18M3 6h18M3 6v12a2 2 0 002 2h14a2 2 0 002-2V6M9 6v14M15 6v14",
        search_news: "M19 20H5a2 2 0 01-2-2V6a2 2 0 012-2h10a2 2 0 012 2v1m2 13a2 2 0 01-2-2V7m2 13a2 2 0 002-2V9a2 2 0 00-2-2h-2m-4-3H9M7 16h6M7 8h6v4H7V8z",
        analyze_actor: "M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z",
        generate_report: "M12 10v6m0 0l-3-3m3 3l3-3m2 8H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z",
        create_alert: "M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9",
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

    // ---- Quick Actions ----

    useQuickAction(action) {
      this.inputText = action.prompt;
      this.$nextTick(() => {
        const textarea = document.querySelector('.chat-input');
        if (textarea) {
          textarea.focus();
          textarea.style.height = 'auto';
          textarea.style.height = Math.min(textarea.scrollHeight, 150) + 'px';
        }
      });
    },

    // ---- Conversation History ----

    async loadConversationHistory() {
      if (!this.selectedAgent) return;
      try {
        const res = await fetch(`${this._apiBase}/api/conversations/${this.selectedAgent.id}`);
        this.conversationHistory = await res.json();
      } catch (e) {
        this.conversationHistory = [];
      }
    },

    async autoSaveConversation() {
      if (!this.selectedAgent || this.messages.length < 2) return;
      const cleanMessages = this.messages.map(m => ({ role: m.role, content: m.content }));
      try {
        const res = await fetch(`${this._apiBase}/api/conversations`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            agent_id: this.selectedAgent.id,
            messages: cleanMessages,
          }),
        });
        const data = await res.json();
        this.currentConversationId = data.id;
        await this.loadConversationHistory();
      } catch (e) {
        console.error("Error guardando conversacion:", e);
      }
    },

    async loadConversation(conv) {
      if (!this.selectedAgent) return;
      try {
        const res = await fetch(`${this._apiBase}/api/conversations/${this.selectedAgent.id}/${conv.id}`);
        const data = await res.json();
        if (data.messages) {
          this.messages = data.messages.map(m => ({ role: m.role, content: m.content, tools: [] }));
          this.currentConversationId = conv.id;
          this.showHistoryPanel = false;
          this.$nextTick(() => this.scrollToBottom());
        }
      } catch (e) {
        console.error("Error cargando conversacion:", e);
      }
    },

    async deleteConversation(conv) {
      if (!this.selectedAgent || !confirm("Eliminar esta conversacion?")) return;
      try {
        await fetch(`${this._apiBase}/api/conversations/${this.selectedAgent.id}/${conv.id}`, { method: "DELETE" });
        await this.loadConversationHistory();
      } catch (e) {
        console.error("Error eliminando conversacion:", e);
      }
    },

    newConversation() {
      this.messages = [];
      this.currentConversationId = null;
      this.toolPipeline = [];
      this.thinkingText = "";
      this.showHistoryPanel = false;
    },

    formatDate(isoStr) {
      if (!isoStr) return "";
      const d = new Date(isoStr);
      return d.toLocaleDateString("es-CO", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
    },

    get totalAgents() {
      return this.divisions.reduce((sum, d) => sum + d.agents.length, 0);
    },
  }));
});
