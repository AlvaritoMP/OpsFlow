# Variables de Entorno Requeridas

Esta aplicación requiere las siguientes variables de entorno para funcionar correctamente:

## Variables de Supabase

### `VITE_SUPABASE_URL`
- **Descripción**: La URL de tu proyecto de Supabase
- **Ejemplo**: `https://rlnfehtgspnkyeevduli.supabase.co`
- **Dónde obtenerla**: En el dashboard de Supabase, ve a Settings > API > Project URL

### `VITE_SUPABASE_ANON_KEY`
- **Descripción**: La clave anónima (pública) de tu proyecto de Supabase
- **Ejemplo**: `eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...`
- **Dónde obtenerla**: En el dashboard de Supabase, ve a Settings > API > Project API keys > anon public


## Variables Opcionales

### `GEMINI_API_KEY`
- **Descripción**: Clave API de Google Gemini (opcional, solo si usas funcionalidades de IA)
- **Ejemplo**: `AIzaSy...`
- **Dónde obtenerla**: En Google AI Studio

### `VITE_API_URL`
- **Descripción**: URL base de la API (opcional)
- **Ejemplo**: `https://opalo-opsflow.bouasv.easypanel.host/`

### `VITE_GOOGLE_MAPS_API_KEY`
- **Descripción**: Clave API de Google Maps (requerida para mostrar mapas)
- **Ejemplo**: `AIzaSy...`
- **Dónde obtenerla**: En Google Cloud Console, ve a APIs & Services > Credentials > Create Credentials > API Key
- **APIs necesarias**: Habilita "Maps JavaScript API" y "Geocoding API" en Google Cloud Console

## Cómo Configurar en EasyPanel

1. Ve a tu proyecto en EasyPanel
2. Navega a la sección **"Environment Variables"** o **"Variables de Entorno"**
3. Agrega cada variable con su valor correspondiente:
   - **Key**: `VITE_SUPABASE_URL`
   - **Value**: `https://rlnfehtgspnkyeevduli.supabase.co`
   
   - **Key**: `VITE_SUPABASE_ANON_KEY`
   - **Value**: `eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...` (tu clave anónima)
   
   - **Key**: `GEMINI_API_KEY` (opcional)
   - **Value**: `AIzaSy...` (si usas funcionalidades de IA)
   
   - **Key**: `VITE_API_URL` (opcional)
   - **Value**: `https://opalo-opsflow.bouasv.easypanel.host/`
   
   - **Key**: `VITE_GOOGLE_MAPS_API_KEY` (requerida para mapas)
   - **Value**: `AIzaSy...` (tu API key de Google Maps)

4. Guarda los cambios
5. Redespliega la aplicación para que las variables de entorno surtan efecto

## Notas Importantes

- Las variables que comienzan con `VITE_` son expuestas al frontend durante el build
- **NUNCA** expongas la `SERVICE_ROLE_KEY` en el frontend. Esta clave tiene acceso completo a tu base de datos.
- La aplicación solo usa la clave anónima (`VITE_SUPABASE_ANON_KEY`), que respeta las políticas Row Level Security (RLS) de Supabase.
- Para operaciones administrativas (crear usuarios, cambiar contraseñas de otros usuarios, etc.), debes implementar Supabase Edge Functions que usen la `SERVICE_ROLE_KEY` en el servidor.
- Después de agregar o modificar variables de entorno, siempre redespliega la aplicación

## Recepción ATS (Edge Function — solo servidor)

La ingesta desde Opalo ATS usa la Edge Function `receive-worker-handoff`. **No** expongas estas variables en el frontend:

| Variable | Dónde configurar |
|----------|------------------|
| `OPSFLOW_HANDOFF_INGEST_SECRET` | Secrets de la Edge Function en Supabase OpsFlow |
| `SUPABASE_SERVICE_ROLE_KEY` | Secrets de la Edge Function (ya usada por otras funciones) |

Ver `INBOUND_WORKER_HANDOFF.md` para URL del endpoint y ejemplo de payload.

## Ficha complementaria pública (Edge Function)

Landing sin login en `/ficha`. El trabajador ingresa su DNI y completa la ficha (máximo 3 aperturas por DNI).

1. Ejecutar `migrations/MIGRATION_PUBLIC_COMPLEMENTARY_FICHA.sql` en el SQL Editor de Supabase.
2. Desplegar la Edge Function `public-complementary-ficha` (`verify_jwt = false`).
3. Secrets de la función: `SUPABASE_URL` y `SUPABASE_SERVICE_ROLE_KEY` (ya usadas por otras funciones).

URL para compartir con trabajadores: `https://<tu-dominio>/ficha`

## Envío Opalosis (Edge Function — solo servidor)

La integración outbound hacia Opalosis usa la Edge Function `hr-opalosis-integration`. **No** expongas estas variables en el frontend.

### Modo recomendado: proxy EasyPanel (evita ECONNRESET Deno→IIS)

Supabase Edge no puede completar el handshake TLS con Onyx (IIS 8.0). EasyPanel sí. Flujo:

```
Edge Function → EasyPanel /api/opalosis-proxy/* → Onyx
```

**Variables en EasyPanel (servicio OpsFlow):**

| Variable | Valor |
|----------|-------|
| `OPALOSIS_API_BASE_URL` | `https://onyx.opaloperu.com/apiempleadoregistro/api/opsflow` |
| `OPALOSIS_API_KEY` | API Key de OpaloSis |
| `OPALOSIS_PROXY_SECRET` | Secret largo compartido (solo servidor) |

**Secrets en Supabase (Edge Function):**

| Variable | Valor |
|----------|-------|
| `OPALOSIS_PROXY_URL` | `https://<tu-host-easypanel>/api/opalosis-proxy` |
| `OPALOSIS_PROXY_SECRET` | El **mismo** secret que en EasyPanel |
| `OPALOSIS_USE_MOCK` | `false` |

Con el proxy configurado, `OPALOSIS_API_KEY` **ya no es necesaria** en Supabase (la key vive solo en EasyPanel).

### Réplica del alta a Know+

El mismo `RegistroIngresoDTO` del POST a Opalosis se envía además a `{KNOWPLUS_API_BASE_URL}/api/opsflow/registro-ingreso`. Si falta la URL o el token, ese segundo POST no se hace y Opalosis sigue igual.

**Secrets en Supabase (Edge Function `hr-opalosis-integration`):**

| Variable | Valor |
|----------|-------|
| `KNOWPLUS_API_BASE_URL` | URL pública de la web Know+, sin slash final. Ejemplo: `https://knowplus.ejemplo.com` |
| `KNOWPLUS_INGRESO_TOKEN` | Token que Know+ espera en `Authorization: Bearer` (el mismo valor que `OPSFLOW_INGRESO_TOKEN` en Know+) |

## Mattermost — faltas de asistencia (`/falta`)

Integración servidor (EasyPanel). **No** uses prefijo `VITE_` (no deben ir al frontend).

Ejecuta en Supabase SQL Editor:

1. `database/migrations/create_payroll_attendance_incidents.sql`
2. (Opcional) `database/storage_policies_attendance_incidents.sql` — si da `42501 must be owner of table objects`, ignóralo: no se puede hacer `ALTER` sobre `storage.objects`. El bucket público del paso 1 + `SUPABASE_SERVICE_ROLE_KEY` bastan. Políticas extra: Dashboard → Storage → `attendance-incident-attachments` → Policies.

| Variable | Descripción |
|----------|-------------|
| `MATTERMOST_URL` | URL del servidor Mattermost, sin slash final (`https://chat.empresa.com`) |
| `MATTERMOST_BOT_TOKEN` | Token personal del bot (Integrations → Bot Accounts) |
| `MATTERMOST_SLASH_TOKEN` | Token del Slash Command `/falta` |
| `MATTERMOST_OUTGOING_TOKEN` | Token del Outgoing Webhook de adjuntos (opcional si usas el poller) |
| `MATTERMOST_TEAM_NAME` | Slug del equipo, para el permalink del hilo (ej. `operaciones`) |
| `ALLOWED_INCIDENTS_CHANNEL_ID` | Canal único donde funciona `/falta`. Acepta el `channel_id` de Mattermost o el nombre del canal (sin `#`, ej. `novedades`). Fuera de ese canal el comando responde en efímero y no abre el formulario. |
| `DETECTA_MATTERMOST_CHANNEL` | Canal donde se publica cada caso del formulario público de Clinica Detecta. Por defecto `Supervisión Detecta`. Acepta el nombre visible, el slug o el `channel_id`. El bot tiene que estar invitado a ese canal. |
| `DETECTA_UNIT_ID` | UUID de la unidad Clinica Detecta. Si no se define, usa el id actual de esa unidad. |
| `MATTERMOST_THREAD_POLL_MS` | Intervalo de respaldo para recoger adjuntos de hilos `/falta`. Por defecto 5 minutos. El webhook de adjuntos sigue siendo el camino inmediato. |
| `DETECTA_MATTERMOST_RETRY_MS` | Reintento de casos de Detecta que no llegaron a Mattermost. Por defecto 10 minutos. El aviso normal sale al registrar el caso. |
| `APP_BASE_URL` | URL pública absoluta de OpsFlow, **sin slash final**. Se inyecta en `integration.url` del botón Continuar. Ejemplo: `https://opalo-opsflow.bouasv.easypanel.host` |
| `OPS_FLOW_PUBLIC_URL` | Alias de `APP_BASE_URL` (si no defines `APP_BASE_URL`) |
| `SUPABASE_URL` | URL del proyecto (puede repetir `VITE_SUPABASE_URL`) |
| `SUPABASE_SERVICE_ROLE_KEY` | Service role para guardar incidencias y subir archivos |

En Mattermost:

1. **Slash Command** `/falta` → Request URL: `https://<host>/api/webhooks/mattermost/command` (sin slash final)
2. El botón **Continuar** y el select de unidad hacen POST a `https://<host>/api/webhooks/mattermost/action` (URL absoluta; Mattermost no acepta rutas relativas)
3. El modal envía a `https://<host>/api/webhooks/mattermost/dialog-submit` (lo abre OpsFlow con el `trigger_id`)
4. (Opcional) **Outgoing Webhook** del canal → `https://<host>/api/webhooks/mattermost/post-attachment`
5. Invita al bot al canal. El webhook de adjuntos guarda las fotos al momento. El servidor revisa hilos cada 5 minutos solo como respaldo.
6. Invita al bot al canal **Supervisión Detecta**. Cada caso del formulario público de Clinica Detecta se publica al registrarse. Si ese aviso falla, el servidor reintenta cada 10 minutos. Aplica antes `database/migrations/public_incident_mattermost.sql`.
7. En **Supervisión Detecta**, crea un Outgoing Webhook hacia `https://<host>/api/webhooks/mattermost/post-attachment` para que las respuestas del hilo pasen al chat de OpsFlow. Aplica también `database/migrations/request_comments_mattermost.sql`. Si el webhook no está, OpsFlow copia el hilo al abrir Requerimientos.

Prueba de salud: `GET https://<host>/api/webhooks/mattermost/health`

Prueba del proxy (desde cualquier máquina, con el secret):

```powershell
Invoke-RestMethod -Uri "https://<tu-host>/api/opalosis-proxy/tipo-documento" `
  -Headers @{ "X-OpsFlow-Proxy-Secret" = "<secret>" }
```

### Modo directo (legacy — falla desde Supabase Edge)

| Variable | Descripción | Ejemplo (pruebas) |
|----------|-------------|-------------------|
| `OPALOSIS_API_BASE_URL` | URL base del API Opalosis | `https://onyx.opaloperu.com/apiempleadoregistro/api/opsflow` |
| `OPALOSIS_API_KEY` | Header `X-Api-Key` | *(entregada por Opalosis)* |
| `OPALOSIS_USE_MOCK` | `true` = simulación; `false` = API real | `false` |

Prueba directa del API (sin Supabase):

```powershell
.\scripts\test-opalosis-registro-ingreso.ps1
```

Despliegue de la Edge Function:

```powershell
$env:OPALOSIS_API_BASE_URL = "https://onyx.opaloperu.com/apiempleadoregistro/api/opsflow"
$env:OPALOSIS_API_KEY = "tu-api-key"
$env:OPALOSIS_USE_MOCK = "false"
.\scripts\deploy-hr-opalosis-integration.ps1
```

Migraciones SQL requeridas:

1. `MIGRATION_HR_OPALOSIS_INTEGRATION.sql`
2. `MIGRATION_HR_OPALOSIS_SOLICITUD_TRACKING.sql`

Ver `HR_OPALOSIS_INTEGRATION.md` para el flujo completo ATS → Opalosis.

## Configuración de Supabase para Crear Usuarios

Para que los administradores puedan crear nuevos usuarios desde la aplicación, necesitas configurar Supabase:

### 1. Habilitar Registro de Usuarios por Email

**IMPORTANTE**: Para que los administradores puedan crear usuarios, debes habilitar el registro por email en Supabase.

1. Ve a tu proyecto en Supabase Dashboard
2. Navega a **Authentication > Settings > Email Auth**
3. **Habilita** "Enable email signups" (debe estar activado)
4. **Opcional**: Desactiva "Enable email confirmations" O configura "Auto Confirm" para permitir registro sin confirmación de email
5. Guarda los cambios

**Nota**: 
- Si "Enable email signups" está deshabilitado, verás el error "Email signups are disabled" al intentar crear usuarios.
- Si prefieres mantener la confirmación de email, los usuarios creados recibirán un email de confirmación antes de poder iniciar sesión.
- Si desactivas la confirmación de email, los usuarios podrán iniciar sesión inmediatamente después de ser creados.

### 2. Configurar Políticas RLS (Row Level Security)

Asegúrate de que las políticas RLS en la tabla `users` permitan a los administradores crear usuarios:

```sql
-- Política para permitir a administradores crear usuarios
CREATE POLICY "Admins can create users"
ON users
FOR INSERT
TO authenticated
WITH CHECK (
  EXISTS (
    SELECT 1 FROM users
    WHERE id = auth.uid()
    AND role = 'ADMIN'
  )
);

-- Política para permitir a usuarios crear su propio registro
CREATE POLICY "Users can create their own record"
ON users
FOR INSERT
TO authenticated
WITH CHECK (id = auth.uid());
```

### 3. Verificar Función de Rol

Asegúrate de tener una función en Supabase que devuelva el rol del usuario actual:

```sql
CREATE OR REPLACE FUNCTION get_current_user_role()
RETURNS text AS $$
  SELECT role::text
  FROM users
  WHERE id = auth.uid();
$$ LANGUAGE sql SECURITY DEFINER;
```

## Sistema de Autenticación

La aplicación usa un sistema de autenticación simple basado en la tabla `users` con passwords hasheados (SHA-256). 

**IMPORTANTE**: Este sistema es adecuado para apps internas con pocos usuarios. No usa Supabase Auth.

### Características:
- Passwords almacenados como hash SHA-256 en la columna `password_hash`
- Sesiones almacenadas en `localStorage` (expiran después de 30 días)
- Solo administradores pueden crear usuarios y cambiar contraseñas de otros
- Los usuarios pueden cambiar su propia contraseña

### Migración:
Si migras desde Supabase Auth, ejecuta el script `database/add_password_hash.sql` en Supabase para agregar la columna `password_hash` a la tabla `users`.
