# Servidor MCP de Mundo CRM

Expone el CRM como herramientas MCP para que clientes como **Claude Desktop**,
**OpenCode** u otro cliente MCP pueda consultar y actualizar leads directamente.

## Herramientas disponibles

| Herramienta    | Qué hace                                                    |
| -------------- | ----------------------------------------------------------- |
| `get_leads`    | Lista leads con filtros (estado, búsqueda, paginación)      |
| `get_lead`     | Detalle de un lead por id                                   |
| `get_stats`    | Totales, conteo por estado y leads de últimos 7/30 días     |
| `create_lead`  | Crea un lead (mismos campos de la landing)                  |
| `update_lead`  | Cambia estado, notas o email de un lead                     |

## Requisitos

- `.env` en la raíz con `DATABASE_URL` (PostgreSQL/Supabase).
- Dependencias instaladas y cliente Prisma generado (`npm install`).

## Probar localmente

```
npm run mcp
```

(Queda esperando mensajes por stdio — así funciona el protocolo.)

## Conectar con Claude Desktop

1. Abrir `claude_desktop_config.json` (`Archivo > Ajustes > Desarrollador > Editar config`).
2. Agregar:

```json
{
  "mcpServers": {
    "mundo-crm": {
      "command": "node",
      "args": ["C:\\ruta\\absoluta\\al\\repo\\mundo-crm\\mcp\\server.mjs"]
    }
  }
}
```

3. Reiniciar Claude Desktop. Aparecerá el conector "mundo-crm" con sus 5 herramientas.

## Conectar con OpenCode

En `opencode.json` (global o del proyecto):

```json
{
  "mcp": {
    "mundo-crm": {
      "type": "local",
      "command": ["node", "C:\\ruta\\absoluta\\al\\repo\\mundo-crm\\mcp\\server.mjs"],
      "enabled": true
    }
  }
}
```

## Seguridad

- El servidor corre en tu máquina y usa la conexión a la base de datos del `.env`.
- No exponer `server.mjs` por HTTP sin autenticación.
- Claude puede escribir en la base de datos (`create_lead`, `update_lead`):
  si se quiere modo solo lectura, comentar los registros de herramientas de escritura.
