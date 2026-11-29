// MCP Server de Mundo CRM (transporte stdio)
// Permite que clientes como Claude Desktop u OpenCode consulten
// y modifiquen los leads del CRM usando herramientas MCP.
//
// Uso: node mcp/server.mjs  (requiere .env con DATABASE_URL)

import dotenv from "dotenv";
import { fileURLToPath } from "node:url";
import path from "node:path";

// Cargar .env desde la raíz del repo (Claude Desktop no pasa cwd)
const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, "../.env") });

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

// Estados válidos (mismos que el dashboard)
const STATUSES = [
  "Nuevo",
  "No Contesta",
  "Contactado",
  "En Proceso",
  "Con Factibilidad",
  "Sin Factibilidad",
];

// Sanitización igual que la API pública
const clean = (v, max) => String(v).slice(0, max);

const server = new McpServer({
  name: "mundo-crm",
  version: "1.0.0",
});

// ── Herramientas de lectura ──────────────────────────────────────────────

server.registerTool(
  "get_leads",
  {
    title: "Listar leads",
    description:
      "Lista leads del CRM con filtros opcionales. Devuelve id, nombre, teléfono, email, ciudad, plan, estado y fecha.",
    inputSchema: {
      status: z.enum(STATUSES).optional().describe("Filtrar por estado"),
      search: z
        .string()
        .optional()
        .describe("Buscar texto en nombre, teléfono, email o ciudad"),
      limit: z.number().int().min(1).max(100).default(20),
      skip: z.number().int().min(0).default(0),
    },
  },
  async ({ status, search, limit, skip }) => {
    const where = {};
    if (status) where.status = status;
    if (search) {
      const s = search;
      where.OR = [
        { name: { contains: s, mode: "insensitive" } },
        { phone: { contains: s } },
        { email: { contains: s, mode: "insensitive" } },
        { city: { contains: s, mode: "insensitive" } },
      ];
    }
    const leads = await prisma.lead.findMany({
      where,
      orderBy: { createdAt: "desc" },
      take: limit,
      skip,
    });
    return { content: [{ type: "text", text: JSON.stringify(leads, null, 2) }] };
  }
);

server.registerTool(
  "get_lead",
  {
    title: "Ver un lead",
    description: "Devuelve el detalle completo de un lead por su id.",
    inputSchema: {
      id: z.string().uuid().describe("Id del lead"),
    },
  },
  async ({ id }) => {
    const lead = await prisma.lead.findUnique({ where: { id } });
    if (!lead) return { content: [{ type: "text", text: "Lead no encontrado" }] };
    return { content: [{ type: "text", text: JSON.stringify(lead, null, 2) }] };
  }
);

server.registerTool(
  "get_stats",
  {
    title: "Estadísticas del CRM",
    description:
      "Totales de leads, conteo por estado y leads de los últimos 7 y 30 días.",
    inputSchema: {},
  },
  async () => {
    const [total, byStatusGroups, last7, last30] = await Promise.all([
      prisma.lead.count(),
      prisma.lead.groupBy({ by: ["status"], _count: { _all: true } }),
      prisma.lead.count({
        where: { createdAt: { gte: new Date(Date.now() - 7 * 864e5) } },
      }),
      prisma.lead.count({
        where: { createdAt: { gte: new Date(Date.now() - 30 * 864e5) } },
      }),
    ]);
    const byStatus = Object.fromEntries(
      STATUSES.map((s) => [
        s,
        byStatusGroups.find((g) => g.status === s)?._count._all ?? 0,
      ])
    );
    return {
      content: [
        {
          type: "text",
          text: JSON.stringify({ total, last7, last30, byStatus }, null, 2),
        },
      ],
    };
  }
);

// ── Herramientas de escritura ────────────────────────────────────────────

server.registerTool(
  "create_lead",
  {
    title: "Crear lead",
    description: "Crea un nuevo lead en el CRM (los mismos campos de la landing).",
    inputSchema: {
      name: z.string().min(1).describe("Nombre del cliente"),
      phone: z.string().min(1).describe("Teléfono (formato WhatsApp)"),
      email: z.string().optional(),
      city: z.string().min(1),
      address: z.string().min(1),
      plan: z.string().min(1).describe("Plan de interés, ej: 'Fibra 600 Mbps'"),
    },
  },
  async ({ name, phone, email, city, address, plan }) => {
    const lead = await prisma.lead.create({
      data: {
        name: clean(name, 200),
        phone: clean(phone, 100),
        email: email ? clean(email, 200) : "",
        city: clean(city, 100),
        address: clean(address, 300),
        plan: clean(plan, 100),
      },
    });
    return {
      content: [
        { type: "text", text: `Lead creado: ${JSON.stringify(lead, null, 2)}` },
      ],
    };
  }
);

server.registerTool(
  "update_lead",
  {
    title: "Actualizar lead",
    description: "Cambia el estado o notas de un lead existente.",
    inputSchema: {
      id: z.string().uuid(),
      status: z.enum(STATUSES).optional(),
      notes: z.string().optional().describe("Notas del vendedor"),
      email: z.string().optional(),
    },
  },
  async ({ id, status, notes, email }) => {
    const data = {};
    if (status) data.status = status;
    if (notes !== undefined) data.notes = clean(notes, 2000);
    if (email !== undefined) data.email = clean(email, 200);
    const lead = await prisma.lead.update({ where: { id }, data });
    return {
      content: [{ type: "text", text: JSON.stringify(lead, null, 2) }],
    };
  }
);

// ── Arranque ─────────────────────────────────────────────────────────────

const transport = new StdioServerTransport();
await server.connect(transport);
