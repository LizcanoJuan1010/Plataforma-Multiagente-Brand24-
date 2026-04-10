"use client";

import { useEffect, useState, useCallback } from "react";
import { apiUrl } from "@/lib/apiBase";
import {
  Plus,
  Trash2,
  RefreshCw,
  Server,
  Terminal,
  CheckCircle2,
  XCircle,
  Play,
  Square,
  Settings,
  Plug,
  ChevronDown,
  ChevronRight,
  Search,
  Download,
  ExternalLink,
  X,
  AlertTriangle,
  Zap,
} from "lucide-react";

interface McpServer {
  id: string;
  name: string;
  description: string;
  command: string;
  args: string[];
  env: Record<string, string>;
  status: "active" | "inactive" | "error";
  createdAt: string;
  lastPing?: string;
}

interface McpTemplate {
  name: string;
  description: string;
  command: string;
  args: string[];
  envKeys: string[];
  installCmd: string;
  docs: string;
  category: string;
}

const MCP_TEMPLATES: McpTemplate[] = [
  {
    name: "Filesystem",
    description: "Acceso a archivos y directorios del sistema local",
    command: "npx",
    args: ["-y", "@modelcontextprotocol/server-filesystem", "/path/to/dir"],
    envKeys: [],
    installCmd: "npm install -g @modelcontextprotocol/server-filesystem",
    docs: "https://github.com/modelcontextprotocol/servers/tree/main/src/filesystem",
    category: "storage",
  },
  {
    name: "PostgreSQL",
    description: "Consultas y esquema de bases de datos PostgreSQL",
    command: "npx",
    args: ["-y", "@modelcontextprotocol/server-postgres", "postgresql://localhost/mydb"],
    envKeys: ["POSTGRES_URL"],
    installCmd: "npm install -g @modelcontextprotocol/server-postgres",
    docs: "https://github.com/modelcontextprotocol/servers/tree/main/src/postgres",
    category: "database",
  },
  {
    name: "SQLite",
    description: "Lectura y consultas a bases de datos SQLite",
    command: "uvx",
    args: ["mcp-server-sqlite", "--db-path", "/path/to/db.sqlite"],
    envKeys: [],
    installCmd: "pip install mcp-server-sqlite",
    docs: "https://github.com/modelcontextprotocol/servers/tree/main/src/sqlite",
    category: "database",
  },
  {
    name: "GitHub",
    description: "Repos, issues, PRs y gestion de codigo en GitHub",
    command: "npx",
    args: ["-y", "@modelcontextprotocol/server-github"],
    envKeys: ["GITHUB_PERSONAL_ACCESS_TOKEN"],
    installCmd: "npm install -g @modelcontextprotocol/server-github",
    docs: "https://github.com/modelcontextprotocol/servers/tree/main/src/github",
    category: "desarrollo",
  },
  {
    name: "GitLab",
    description: "Repos, merge requests y CI/CD de GitLab",
    command: "npx",
    args: ["-y", "@modelcontextprotocol/server-gitlab"],
    envKeys: ["GITLAB_TOKEN", "GITLAB_URL"],
    installCmd: "npm install -g @modelcontextprotocol/server-gitlab",
    docs: "https://github.com/modelcontextprotocol/servers/tree/main/src/gitlab",
    category: "desarrollo",
  },
  {
    name: "Google Drive",
    description: "Busqueda y lectura de archivos en Google Drive",
    command: "npx",
    args: ["-y", "@modelcontextprotocol/server-gdrive"],
    envKeys: ["GDRIVE_CLIENT_ID", "GDRIVE_CLIENT_SECRET"],
    installCmd: "npm install -g @modelcontextprotocol/server-gdrive",
    docs: "https://github.com/modelcontextprotocol/servers/tree/main/src/gdrive",
    category: "storage",
  },
  {
    name: "Google Maps",
    description: "Geocoding, direcciones y busqueda de lugares",
    command: "npx",
    args: ["-y", "@modelcontextprotocol/server-google-maps"],
    envKeys: ["GOOGLE_MAPS_API_KEY"],
    installCmd: "npm install -g @modelcontextprotocol/server-google-maps",
    docs: "https://github.com/modelcontextprotocol/servers/tree/main/src/google-maps",
    category: "herramientas",
  },
  {
    name: "Slack",
    description: "Mensajes, canales y busqueda en Slack",
    command: "npx",
    args: ["-y", "@modelcontextprotocol/server-slack"],
    envKeys: ["SLACK_BOT_TOKEN", "SLACK_TEAM_ID"],
    installCmd: "npm install -g @modelcontextprotocol/server-slack",
    docs: "https://github.com/modelcontextprotocol/servers/tree/main/src/slack",
    category: "comunicacion",
  },
  {
    name: "Brave Search",
    description: "Busqueda web mediante la API de Brave",
    command: "npx",
    args: ["-y", "@modelcontextprotocol/server-brave-search"],
    envKeys: ["BRAVE_API_KEY"],
    installCmd: "npm install -g @modelcontextprotocol/server-brave-search",
    docs: "https://github.com/modelcontextprotocol/servers/tree/main/src/brave-search",
    category: "busqueda",
  },
  {
    name: "Puppeteer",
    description: "Automatizacion de navegador web y scraping",
    command: "npx",
    args: ["-y", "@modelcontextprotocol/server-puppeteer"],
    envKeys: [],
    installCmd: "npm install -g @modelcontextprotocol/server-puppeteer",
    docs: "https://github.com/modelcontextprotocol/servers/tree/main/src/puppeteer",
    category: "herramientas",
  },
  {
    name: "Fetch",
    description: "Obtener y convertir contenido web a markdown",
    command: "uvx",
    args: ["mcp-server-fetch"],
    envKeys: [],
    installCmd: "pip install mcp-server-fetch",
    docs: "https://github.com/modelcontextprotocol/servers/tree/main/src/fetch",
    category: "herramientas",
  },
  {
    name: "Memory",
    description: "Grafo de conocimiento persistente para agentes",
    command: "npx",
    args: ["-y", "@modelcontextprotocol/server-memory"],
    envKeys: [],
    installCmd: "npm install -g @modelcontextprotocol/server-memory",
    docs: "https://github.com/modelcontextprotocol/servers/tree/main/src/memory",
    category: "ai",
  },
  {
    name: "Sentry",
    description: "Consulta de errores y performance en Sentry",
    command: "npx",
    args: ["-y", "@modelcontextprotocol/server-sentry"],
    envKeys: ["SENTRY_AUTH_TOKEN", "SENTRY_ORG"],
    installCmd: "npm install -g @modelcontextprotocol/server-sentry",
    docs: "https://github.com/modelcontextprotocol/servers/tree/main/src/sentry",
    category: "desarrollo",
  },
  {
    name: "Notion",
    description: "Paginas, bases de datos y busqueda en Notion",
    command: "npx",
    args: ["-y", "@notionhq/notion-mcp-server"],
    envKeys: ["NOTION_API_KEY"],
    installCmd: "npm install -g @notionhq/notion-mcp-server",
    docs: "https://github.com/notionhq/notion-mcp-server",
    category: "productividad",
  },
  {
    name: "Everart",
    description: "Generacion de imagenes con IA",
    command: "npx",
    args: ["-y", "@modelcontextprotocol/server-everart"],
    envKeys: ["EVERART_API_KEY"],
    installCmd: "npm install -g @modelcontextprotocol/server-everart",
    docs: "https://github.com/modelcontextprotocol/servers/tree/main/src/everart",
    category: "ai",
  },
  {
    name: "Sequential Thinking",
    description: "Razonamiento paso a paso para problemas complejos",
    command: "npx",
    args: ["-y", "@modelcontextprotocol/server-sequential-thinking"],
    envKeys: [],
    installCmd: "npm install -g @modelcontextprotocol/server-sequential-thinking",
    docs: "https://github.com/modelcontextprotocol/servers/tree/main/src/sequentialthinking",
    category: "ai",
  },
];

const CATALOG_CATEGORIES = [
  "todos",
  "database",
  "storage",
  "desarrollo",
  "comunicacion",
  "busqueda",
  "herramientas",
  "ai",
  "productividad",
];

const CATALOG_CATEGORY_LABELS: Record<string, string> = {
  todos: "Todos",
  database: "Bases de Datos",
  storage: "Almacenamiento",
  desarrollo: "Desarrollo",
  comunicacion: "Comunicacion",
  busqueda: "Busqueda",
  herramientas: "Herramientas",
  ai: "IA / Agentes",
  productividad: "Productividad",
};

// ─── Add / Edit Modal ───────────────────────────────────
function ServerModal({
  initial,
  onClose,
  onSave,
}: {
  initial?: Partial<McpServer>;
  onClose: () => void;
  onSave: (data: { name: string; description: string; command: string; args: string[]; env: Record<string, string> }) => void;
}) {
  const [name, setName] = useState(initial?.name || "");
  const [description, setDescription] = useState(initial?.description || "");
  const [command, setCommand] = useState(initial?.command || "");
  const [argsText, setArgsText] = useState((initial?.args || []).join(" "));
  const [envPairs, setEnvPairs] = useState<{ key: string; value: string }[]>(
    Object.entries(initial?.env || {}).map(([key, value]) => ({ key, value }))
  );
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; message: string } | null>(null);

  const addEnvPair = () => setEnvPairs([...envPairs, { key: "", value: "" }]);
  const removeEnvPair = (i: number) => setEnvPairs(envPairs.filter((_, idx) => idx !== i));
  const updateEnvPair = (i: number, field: "key" | "value", val: string) => {
    const copy = [...envPairs];
    copy[i][field] = val;
    setEnvPairs(copy);
  };

  const handleTest = async () => {
    setTesting(true);
    setTestResult(null);
    try {
      const res = await fetch(apiUrl("/api/mcp-servers/test"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ command, args: argsText.split(/\s+/).filter(Boolean) }),
      });
      const data = await res.json();
      setTestResult({ ok: data.ok, message: data.ok ? "Comando encontrado correctamente" : data.error });
    } catch {
      setTestResult({ ok: false, message: "Error de red al verificar" });
    }
    setTesting(false);
  };

  const handleSave = () => {
    const env: Record<string, string> = {};
    envPairs.forEach((p) => {
      if (p.key.trim()) env[p.key.trim()] = p.value;
    });
    onSave({
      name,
      description,
      command,
      args: argsText.split(/\s+/).filter(Boolean),
      env,
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/40 backdrop-blur-sm sm:p-4">
      <div className="bg-white dark:bg-[#162036] rounded-t-2xl sm:rounded-2xl border border-gray-200 dark:border-[#1e3054] shadow-2xl w-full sm:max-w-lg max-h-[90vh] sm:max-h-[85vh] overflow-y-auto">
        {/* Header */}
        <div className="sticky top-0 z-10 bg-white dark:bg-[#162036] p-4 sm:p-5 border-b border-gray-100 dark:border-[#1e3054] flex items-center justify-between">
          <h3 className="text-sm sm:text-base font-black text-campaign-dark dark:text-[#f1f5f9]">
            {initial?.name ? "Editar Servidor MCP" : "Agregar Servidor MCP"}
          </h3>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-gray-100 dark:hover:bg-[#1e3054] transition-colors">
            <X size={16} className="text-campaign-text-sec" />
          </button>
        </div>

        <div className="p-4 sm:p-5 space-y-4">
          <div>
            <label className="block text-[10px] sm:text-[11px] font-bold uppercase tracking-wider text-campaign-text-sec mb-1.5">Nombre</label>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Mi Servidor MCP"
              className="w-full px-3 py-2.5 rounded-xl bg-gray-50 dark:bg-[#0f1729] border border-gray-200 dark:border-[#1e3054] text-sm text-campaign-dark dark:text-slate-200 focus:ring-2 focus:ring-campaign-primary/30 dark:focus:ring-[#4A7AE5]/30 focus:border-campaign-primary dark:focus:border-[#4A7AE5] outline-none transition-all"
            />
          </div>

          <div>
            <label className="block text-[10px] sm:text-[11px] font-bold uppercase tracking-wider text-campaign-text-sec mb-1.5">Descripcion</label>
            <input
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Que hace este servidor..."
              className="w-full px-3 py-2.5 rounded-xl bg-gray-50 dark:bg-[#0f1729] border border-gray-200 dark:border-[#1e3054] text-sm text-campaign-dark dark:text-slate-200 focus:ring-2 focus:ring-campaign-primary/30 dark:focus:ring-[#4A7AE5]/30 focus:border-campaign-primary dark:focus:border-[#4A7AE5] outline-none transition-all"
            />
          </div>

          <div>
            <label className="block text-[10px] sm:text-[11px] font-bold uppercase tracking-wider text-campaign-text-sec mb-1.5">Comando</label>
            <div className="flex flex-col sm:flex-row gap-2">
              <div className="flex-1 flex items-center bg-gray-50 dark:bg-[#0f1729] rounded-xl border border-gray-200 dark:border-[#1e3054] px-3">
                <Terminal size={14} className="text-campaign-text-sec mr-2 shrink-0" />
                <input
                  value={command}
                  onChange={(e) => setCommand(e.target.value)}
                  placeholder="npx, uvx, node..."
                  className="w-full py-2.5 bg-transparent text-sm text-campaign-dark dark:text-slate-200 outline-none font-mono"
                />
              </div>
              <button
                onClick={handleTest}
                disabled={!command || testing}
                className="px-3 py-2.5 rounded-xl bg-campaign-primary/10 dark:bg-[#4A7AE5]/15 text-campaign-primary dark:text-[#4A7AE5] text-xs font-bold hover:bg-campaign-primary/20 dark:hover:bg-[#4A7AE5]/25 transition-colors disabled:opacity-50 whitespace-nowrap w-full sm:w-auto"
              >
                {testing ? <RefreshCw size={14} className="animate-spin mx-auto" /> : "Probar comando"}
              </button>
            </div>
            {testResult && (
              <p className={`text-[11px] mt-1.5 ${testResult.ok ? "text-emerald-500" : "text-red-500"}`}>
                {testResult.ok ? "✓ " : "✗ "}{testResult.message}
              </p>
            )}
          </div>

          <div>
            <label className="block text-[10px] sm:text-[11px] font-bold uppercase tracking-wider text-campaign-text-sec mb-1.5">Argumentos</label>
            <input
              value={argsText}
              onChange={(e) => setArgsText(e.target.value)}
              placeholder="-y @modelcontextprotocol/server-xxx"
              className="w-full px-3 py-2.5 rounded-xl bg-gray-50 dark:bg-[#0f1729] border border-gray-200 dark:border-[#1e3054] text-sm font-mono text-campaign-dark dark:text-slate-200 focus:ring-2 focus:ring-campaign-primary/30 dark:focus:ring-[#4A7AE5]/30 focus:border-campaign-primary dark:focus:border-[#4A7AE5] outline-none transition-all"
            />
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="block text-[10px] sm:text-[11px] font-bold uppercase tracking-wider text-campaign-text-sec">Variables de entorno</label>
              <button onClick={addEnvPair} className="text-[11px] font-bold text-campaign-primary dark:text-[#4A7AE5] hover:underline">
                + Agregar
              </button>
            </div>
            {envPairs.length === 0 && (
              <p className="text-[11px] text-campaign-text-sec italic">Sin variables de entorno configuradas</p>
            )}
            {envPairs.map((pair, i) => (
              <div key={i} className="flex gap-2 mb-2">
                <input
                  value={pair.key}
                  onChange={(e) => updateEnvPair(i, "key", e.target.value)}
                  placeholder="VARIABLE"
                  className="w-2/5 min-w-0 px-2.5 py-2 rounded-lg bg-gray-50 dark:bg-[#0f1729] border border-gray-200 dark:border-[#1e3054] text-xs font-mono text-campaign-dark dark:text-slate-200 outline-none"
                />
                <input
                  value={pair.value}
                  onChange={(e) => updateEnvPair(i, "value", e.target.value)}
                  placeholder="valor"
                  type="password"
                  className="flex-1 min-w-0 px-2.5 py-2 rounded-lg bg-gray-50 dark:bg-[#0f1729] border border-gray-200 dark:border-[#1e3054] text-xs font-mono text-campaign-dark dark:text-slate-200 outline-none"
                />
                <button onClick={() => removeEnvPair(i)} className="p-2 rounded-lg hover:bg-red-50 dark:hover:bg-red-500/10 text-red-400 transition-colors shrink-0">
                  <Trash2 size={13} />
                </button>
              </div>
            ))}
          </div>
        </div>

        {/* Footer */}
        <div className="sticky bottom-0 bg-white dark:bg-[#162036] p-4 sm:p-5 border-t border-gray-100 dark:border-[#1e3054] flex flex-col-reverse sm:flex-row justify-end gap-2">
          <button
            onClick={onClose}
            className="px-4 py-2.5 rounded-xl text-xs font-bold text-campaign-text-sec hover:bg-gray-100 dark:hover:bg-[#1e3054] transition-colors"
          >
            Cancelar
          </button>
          <button
            onClick={handleSave}
            disabled={!name || !command}
            className="px-4 py-2.5 rounded-xl text-xs font-bold bg-campaign-primary dark:bg-[#4A7AE5] text-white hover:opacity-90 transition-opacity disabled:opacity-50"
          >
            {initial?.name ? "Guardar cambios" : "Agregar servidor"}
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Main Component ─────────────────────────────────────
export function McpServers() {
  const [servers, setServers] = useState<McpServer[]>([]);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [editServer, setEditServer] = useState<McpServer | null>(null);
  const [showCatalog, setShowCatalog] = useState(false);
  const [catalogSearch, setCatalogSearch] = useState("");
  const [catalogCategory, setCatalogCategory] = useState("todos");
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [installing, setInstalling] = useState<string | null>(null);

  const fetchServers = useCallback(async () => {
    try {
      const res = await fetch(apiUrl("/api/mcp-servers"));
      const data = await res.json();
      setServers(data.servers || []);
    } catch {
      // silent
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    fetchServers();
  }, [fetchServers]);

  const handleAdd = async (data: { name: string; description: string; command: string; args: string[]; env: Record<string, string> }) => {
    await fetch(apiUrl("/api/mcp-servers"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(data),
    });
    setShowModal(false);
    setEditServer(null);
    fetchServers();
  };

  const handleUpdate = async (data: { name: string; description: string; command: string; args: string[]; env: Record<string, string> }) => {
    if (!editServer) return;
    await fetch(apiUrl("/api/mcp-servers"), {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: editServer.id, ...data }),
    });
    setShowModal(false);
    setEditServer(null);
    fetchServers();
  };

  const handleDelete = async (id: string) => {
    await fetch(apiUrl(`/api/mcp-servers?id=${id}`), { method: "DELETE" });
    fetchServers();
  };

  const handleToggle = async (server: McpServer) => {
    const newStatus = server.status === "active" ? "inactive" : "active";
    await fetch(apiUrl("/api/mcp-servers"), {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: server.id, status: newStatus, lastPing: new Date().toISOString() }),
    });
    fetchServers();
  };

  const handleInstallTemplate = (tpl: McpTemplate) => {
    setInstalling(tpl.name);
    setEditServer({
      id: "",
      name: tpl.name,
      description: tpl.description,
      command: tpl.command,
      args: tpl.args,
      env: tpl.envKeys.reduce<Record<string, string>>((acc, k) => { acc[k] = ""; return acc; }, {}),
      status: "inactive",
      createdAt: "",
    });
    setShowModal(true);
    setShowCatalog(false);
    setInstalling(null);
  };

  const filteredTemplates = MCP_TEMPLATES.filter((t) => {
    const matchSearch =
      t.name.toLowerCase().includes(catalogSearch.toLowerCase()) ||
      t.description.toLowerCase().includes(catalogSearch.toLowerCase());
    const matchCategory = catalogCategory === "todos" || t.category === catalogCategory;
    return matchSearch && matchCategory;
  });

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <RefreshCw size={24} className="animate-spin text-campaign-primary dark:text-[#4A7AE5]" />
        <span className="ml-3 text-sm text-campaign-text-sec">Cargando servidores MCP...</span>
      </div>
    );
  }

  return (
    <div className="space-y-4 sm:space-y-6">
      {/* Header actions */}
      <div className="flex items-center gap-2 flex-wrap">
        <button
          onClick={() => { setEditServer(null); setShowModal(true); }}
          className="inline-flex items-center gap-1.5 px-3 sm:px-4 py-2 sm:py-2.5 rounded-xl text-[11px] sm:text-xs font-bold bg-campaign-primary dark:bg-[#4A7AE5] text-white hover:opacity-90 transition-opacity"
        >
          <Plus size={14} />
          Agregar servidor
        </button>
        <button
          onClick={() => setShowCatalog(!showCatalog)}
          className="inline-flex items-center gap-1.5 px-3 sm:px-4 py-2 sm:py-2.5 rounded-xl text-[11px] sm:text-xs font-bold bg-campaign-primary/10 dark:bg-[#4A7AE5]/15 text-campaign-primary dark:text-[#4A7AE5] hover:bg-campaign-primary/20 dark:hover:bg-[#4A7AE5]/25 transition-colors"
        >
          <Download size={14} />
          Catalogo MCP
        </button>
      </div>

      {/* Catalog Panel */}
      {showCatalog && (
        <div className="bg-white/80 dark:bg-[#162036] rounded-2xl border border-gray-100 dark:border-[#1e3054] overflow-hidden">
          <div className="p-3 sm:p-4 border-b border-gray-50 dark:border-[#1e3054]">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-xs sm:text-sm font-black text-campaign-dark dark:text-[#f1f5f9] flex items-center gap-2">
                <Zap size={14} className="text-campaign-primary dark:text-[#4A7AE5]" />
                Catalogo de Servidores MCP
              </h3>
              <button onClick={() => setShowCatalog(false)} className="p-1 rounded-lg hover:bg-gray-100 dark:hover:bg-[#1e3054]">
                <X size={14} className="text-campaign-text-sec" />
              </button>
            </div>
            <div className="relative mb-3">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-campaign-text-sec" />
              <input
                value={catalogSearch}
                onChange={(e) => setCatalogSearch(e.target.value)}
                placeholder="Buscar servidores..."
                className="w-full pl-9 pr-3 py-2 rounded-lg bg-gray-50 dark:bg-[#0f1729] border border-gray-200 dark:border-[#1e3054] text-xs text-campaign-dark dark:text-slate-200 outline-none"
              />
            </div>
            {/* Category filter for catalog */}
            <div className="overflow-x-auto -mx-3 sm:mx-0 px-3 sm:px-0 scrollbar-hide">
              <div className="flex gap-1.5 w-max sm:w-auto sm:flex-wrap">
                {CATALOG_CATEGORIES.map((cat) => (
                  <button
                    key={cat}
                    onClick={() => setCatalogCategory(cat)}
                    className={`px-2.5 py-1 rounded-lg text-[10px] sm:text-[11px] font-bold whitespace-nowrap transition-colors ${
                      catalogCategory === cat
                        ? "bg-campaign-primary dark:bg-[#4A7AE5] text-white"
                        : "bg-gray-100 dark:bg-[#0f1729] text-campaign-text-sec hover:bg-gray-200 dark:hover:bg-[#1e3054]"
                    }`}
                  >
                    {CATALOG_CATEGORY_LABELS[cat] || cat}
                  </button>
                ))}
              </div>
            </div>
          </div>
          <div className="p-2 sm:p-3 grid gap-2 max-h-72 sm:max-h-80 overflow-y-auto">
            {filteredTemplates.map((tpl) => (
              <div
                key={tpl.name}
                className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-3 p-3 rounded-xl border border-gray-100 dark:border-[#1e3054] hover:bg-gray-50 dark:hover:bg-[#0f1729] transition-colors"
              >
                <div className="flex items-center gap-3 flex-1 min-w-0">
                  <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-lg bg-campaign-primary/10 dark:bg-[#4A7AE5]/15 flex items-center justify-center shrink-0">
                    <Server size={14} className="text-campaign-primary dark:text-[#4A7AE5] sm:w-4 sm:h-4" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-xs sm:text-sm font-bold text-campaign-dark dark:text-[#f1f5f9]">{tpl.name}</p>
                    <p className="text-[10px] sm:text-[11px] text-campaign-text-sec truncate">{tpl.description}</p>
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0 self-end sm:self-center">
                  <span className="text-[9px] font-bold uppercase px-1.5 py-0.5 rounded bg-gray-100 dark:bg-[#0f1729] text-campaign-text-sec">
                    {CATALOG_CATEGORY_LABELS[tpl.category] || tpl.category}
                  </span>
                  <a
                    href={tpl.docs}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="p-1.5 rounded-lg hover:bg-gray-100 dark:hover:bg-[#1e3054] text-campaign-text-sec transition-colors"
                  >
                    <ExternalLink size={13} />
                  </a>
                  <button
                    onClick={() => handleInstallTemplate(tpl)}
                    disabled={installing === tpl.name}
                    className="px-3 py-1.5 rounded-lg text-[11px] font-bold bg-campaign-primary dark:bg-[#4A7AE5] text-white hover:opacity-90 transition-opacity disabled:opacity-50"
                  >
                    {installing === tpl.name ? "..." : "Instalar"}
                  </button>
                </div>
              </div>
            ))}
            {filteredTemplates.length === 0 && (
              <p className="text-center py-6 text-xs sm:text-sm text-campaign-text-sec">No se encontraron servidores</p>
            )}
          </div>
        </div>
      )}

      {/* Server list */}
      {servers.length === 0 && !showCatalog ? (
        <div className="bg-white/80 dark:bg-[#162036] rounded-2xl border border-gray-100 dark:border-[#1e3054] p-8 sm:p-12 text-center">
          <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-2xl bg-campaign-primary/10 dark:bg-[#4A7AE5]/15 flex items-center justify-center mx-auto mb-4">
            <Plug size={24} className="text-campaign-primary dark:text-[#4A7AE5] sm:w-7 sm:h-7" />
          </div>
          <h3 className="text-sm sm:text-base font-black text-campaign-dark dark:text-[#f1f5f9] mb-2">
            Sin servidores MCP configurados
          </h3>
          <p className="text-xs sm:text-sm text-campaign-text-sec max-w-sm mx-auto mb-4">
            Conecta servidores MCP para extender las capacidades de la plataforma con herramientas externas, bases de datos y servicios.
          </p>
          <button
            onClick={() => setShowCatalog(true)}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-[11px] sm:text-xs font-bold bg-campaign-primary/10 dark:bg-[#4A7AE5]/15 text-campaign-primary dark:text-[#4A7AE5] hover:bg-campaign-primary/20 dark:hover:bg-[#4A7AE5]/25 transition-colors"
          >
            <Download size={14} />
            Explorar catalogo
          </button>
        </div>
      ) : (
        <div className="space-y-2">
          {servers.map((server) => {
            const expanded = expandedId === server.id;
            return (
              <div
                key={server.id}
                className="bg-white/80 dark:bg-[#162036] rounded-xl border border-gray-100 dark:border-[#1e3054] overflow-hidden transition-all"
              >
                <div
                  className="p-3 sm:p-4 flex items-center gap-2 sm:gap-3 cursor-pointer hover:bg-gray-50/50 dark:hover:bg-[#1a2844] transition-colors"
                  onClick={() => setExpandedId(expanded ? null : server.id)}
                >
                  {expanded ? (
                    <ChevronDown size={14} className="text-campaign-text-sec shrink-0" />
                  ) : (
                    <ChevronRight size={14} className="text-campaign-text-sec shrink-0" />
                  )}
                  <div
                    className={`w-8 h-8 sm:w-9 sm:h-9 rounded-lg flex items-center justify-center shrink-0 ${
                      server.status === "active"
                        ? "bg-emerald-50 dark:bg-emerald-500/10"
                        : server.status === "error"
                        ? "bg-red-50 dark:bg-red-500/10"
                        : "bg-gray-50 dark:bg-[#0f1729]"
                    }`}
                  >
                    <Server
                      size={14}
                      className={`sm:w-4 sm:h-4 ${
                        server.status === "active"
                          ? "text-emerald-500"
                          : server.status === "error"
                          ? "text-red-500"
                          : "text-gray-400"
                      }`}
                    />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-xs sm:text-sm font-bold text-campaign-dark dark:text-[#f1f5f9] truncate">{server.name}</p>
                    <p className="text-[10px] sm:text-[11px] text-campaign-text-sec truncate hidden sm:block">{server.description}</p>
                  </div>
                  <span
                    className={`inline-flex items-center gap-1 sm:gap-1.5 px-2 sm:px-2.5 py-0.5 sm:py-1 text-[10px] sm:text-[11px] font-bold rounded-full shrink-0 ${
                      server.status === "active"
                        ? "bg-emerald-50 dark:bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
                        : server.status === "error"
                        ? "bg-red-50 dark:bg-red-500/10 text-red-600 dark:text-red-400"
                        : "bg-gray-100 dark:bg-[#0f1729] text-gray-500 dark:text-gray-400"
                    }`}
                  >
                    {server.status === "active" ? (
                      <><CheckCircle2 size={11} /> <span className="hidden sm:inline">Activo</span></>
                    ) : server.status === "error" ? (
                      <><XCircle size={11} /> <span className="hidden sm:inline">Error</span></>
                    ) : (
                      <><Square size={11} /> <span className="hidden sm:inline">Inactivo</span></>
                    )}
                  </span>
                </div>

                {expanded && (
                  <div className="px-3 sm:px-4 pb-3 sm:pb-4 border-t border-gray-50 dark:border-[#1e3054] pt-3 space-y-3">
                    {/* Description on mobile */}
                    <p className="text-[11px] text-campaign-text-sec sm:hidden">{server.description}</p>

                    <div className="bg-gray-50 dark:bg-[#0f1729] rounded-lg p-3 overflow-x-auto">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-campaign-text-sec mb-1">Comando</p>
                      <code className="text-[11px] sm:text-xs font-mono text-campaign-dark dark:text-slate-300 whitespace-nowrap">
                        {server.command} {server.args.join(" ")}
                      </code>
                    </div>

                    {Object.keys(server.env).length > 0 && (
                      <div className="bg-gray-50 dark:bg-[#0f1729] rounded-lg p-3">
                        <p className="text-[10px] font-bold uppercase tracking-wider text-campaign-text-sec mb-1">Variables de entorno</p>
                        {Object.entries(server.env).map(([key]) => (
                          <div key={key} className="flex items-center gap-2 text-[11px] sm:text-xs font-mono text-campaign-dark dark:text-slate-300">
                            <span className="text-campaign-primary dark:text-[#4A7AE5]">{key}</span>
                            <span className="text-campaign-text-sec">= ••••••</span>
                          </div>
                        ))}
                      </div>
                    )}

                    {server.lastPing && (
                      <p className="text-[10px] text-campaign-text-sec">
                        Ultimo ping: {new Date(server.lastPing).toLocaleString("es-ES")}
                      </p>
                    )}

                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <button
                        onClick={(e) => { e.stopPropagation(); handleToggle(server); }}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] font-bold transition-colors ${
                          server.status === "active"
                            ? "bg-amber-50 dark:bg-amber-500/10 text-amber-600 dark:text-amber-400 hover:bg-amber-100 dark:hover:bg-amber-500/20"
                            : "bg-emerald-50 dark:bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-100 dark:hover:bg-emerald-500/20"
                        }`}
                      >
                        {server.status === "active" ? <><Square size={12} /> Detener</> : <><Play size={12} /> Activar</>}
                      </button>
                      <button
                        onClick={(e) => { e.stopPropagation(); setEditServer(server); setShowModal(true); }}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] font-bold bg-campaign-primary/10 dark:bg-[#4A7AE5]/15 text-campaign-primary dark:text-[#4A7AE5] hover:bg-campaign-primary/20 dark:hover:bg-[#4A7AE5]/25 transition-colors"
                      >
                        <Settings size={12} /> Configurar
                      </button>
                      <button
                        onClick={(e) => { e.stopPropagation(); handleDelete(server.id); }}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] font-bold bg-red-50 dark:bg-red-500/10 text-red-600 dark:text-red-400 hover:bg-red-100 dark:hover:bg-red-500/20 transition-colors"
                      >
                        <Trash2 size={12} /> Eliminar
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Info card */}
      <div className="bg-campaign-primary/5 dark:bg-[#4A7AE5]/10 rounded-xl border border-campaign-primary/10 dark:border-[#4A7AE5]/20 p-3 sm:p-4 flex gap-3">
        <AlertTriangle size={16} className="text-campaign-primary dark:text-[#4A7AE5] shrink-0 mt-0.5" />
        <div>
          <p className="text-[11px] sm:text-xs font-bold text-campaign-dark dark:text-[#f1f5f9]">Sobre los servidores MCP</p>
          <p className="text-[10px] sm:text-[11px] text-campaign-text-sec mt-1">
            El protocolo MCP (Model Context Protocol) permite conectar herramientas externas, bases de datos y servicios para extender las capacidades de los agentes de IA. Los servidores se ejecutan como procesos independientes y se comunican via stdio o HTTP.
          </p>
        </div>
      </div>

      {/* Modal */}
      {showModal && (
        <ServerModal
          initial={editServer || undefined}
          onClose={() => { setShowModal(false); setEditServer(null); }}
          onSave={editServer?.id ? handleUpdate : handleAdd}
        />
      )}
    </div>
  );
}
