# Desplegar Posnic en Fly.io con MongoDB Atlas

Archivos añadidos para esto:

| Archivo                  | Para qué                                                                       |
| ------------------------ | ------------------------------------------------------------------------------ |
| `Dockerfile`             | Compila el frontend (gulp), instala la API y la arranca en el puerto 8080       |
| `.dockerignore`          | Deja fuera `node_modules`, `.env`, tests, etc.                                  |
| `fly.toml`               | App, región, volumen para subidas, health check `/api/readyz`, VM de 1 GB       |
| `scripts/fly-secrets.sh` | Genera los secretos (JWT, sesión, cifrado) y guarda la URI de Atlas en Fly      |

## 1. MongoDB Atlas

1. Crea un cluster (el M0 gratuito sirve para empezar). Región cercana a Fly
   `dfw` (Dallas): por ejemplo **AWS us-east-2** o **GCP us-south1**.
2. **Database Access** → crea un usuario con rol `readWriteAnyDatabase`
   (o `dbOwner` sobre la base `Posnic`).
3. **Network Access** → añade `0.0.0.0/0` (Fly no tiene IP de salida fija en el plan
   básico). La seguridad la da el usuario/contraseña.
4. **Connect → Drivers** → copia la URI y **añade el nombre de la base** antes del `?`:

   ```
   mongodb+srv://USUARIO:PASSWORD@cluster0.xxxxx.mongodb.net/Posnic?retryWrites=true&w=majority
   ```

   Si la contraseña tiene caracteres como `@ : / ? #`, codifícalos (URL-encode).

## 2. Fly.io

```bash
fly apps create posnic-pos          # usa otro nombre si ya está ocupado y cámbialo en fly.toml
```

```bash
fly volumes create posnic_data --region dfw --size 1 --yes
```

```bash
./scripts/fly-secrets.sh "mongodb+srv://USUARIO:PASSWORD@cluster0.xxxxx.mongodb.net/Posnic?retryWrites=true&w=majority"
```

```bash
fly deploy
```

El build se hace en los builders remotos de Fly; no hace falta Docker local.

## 3. Primer uso

El asistente de instalación solo existe en la app de escritorio. En el servidor, la
tienda y el usuario dueño se crean con un script que corre dentro de la máquina:

```bash
fly ssh console --pty -a posnic-pos -C "node /app/scripts/create-shop.js"
```

Guarda los códigos de recuperación que muestra al final. Luego entra en
`https://posnic-pos.fly.dev/public/login.html` con tu correo y contraseña.

## Respaldo local de los secretos

Fly no deja leer los secretos desde fuera, pero la máquina sí los tiene. Para guardar
una copia en tu computadora (fuera del repo):

```bash
fly ssh console -a posnic-pos -C "sh -c 'env | grep -E \"^(JWT_SECRET|SESSION_SECRET|ENCRYPTION_KEY|ENCRYPTION_IV|KIOSK_API_KEY|POSNIC_KEY|POSNIC_SECRET|MONGODB_URI)=\"'" > ~/posnic-fly-secrets.env && chmod 600 ~/posnic-fly-secrets.env
```

Para restaurarlos en una app nueva: `fly secrets import -a NOMBRE < ~/posnic-fly-secrets.env`.

## Operación

```bash
fly logs                                   # ver qué hace
fly status                                 # estado de la máquina
fly secrets set MONGODB_URI="..."          # cambiar de cluster (reinicia la app)
fly deploy                                 # publicar cambios
```

## Notas

- **No regeneres** `ENCRYPTION_KEY` / `ENCRYPTION_IV` después del primer uso: los datos
  cifrados dejarían de leerse. Guarda una copia de los secretos (`fly secrets list` solo
  muestra el hash, no el valor; el script no los imprime).
- Las imágenes subidas se guardan en el volumen `/data/uploads`. Un volumen vive en
  **una** máquina: mantén una sola máquina (`fly scale count 1`).
- La app no se apaga sola (`auto_stop_machines = "off"`) porque tiene tareas en segundo
  plano (precios programados, notificaciones).
- WhatsApp Web (whatsapp-web.js) necesita Chromium y **no** está incluido en la imagen
  para mantenerla ligera.
- Backups: Atlas M0 no tiene backups automáticos; usa `mongodump --uri "..."` periódicamente
  o un tier de pago.
- Posnic es AGPL-3.0: si lo modificas y lo ofreces a otros por red, debes ofrecer tu código.
