# Guía: publicar Mi Agenda gratis e instalarla en el iPhone

Tiempo aproximado: 15 minutos. No hace falta saber programar ni instalar nada.

> **Necesitas un ordenador** (Windows o Mac) para la parte de GitHub, porque hay que arrastrar carpetas y desde el iPhone no se puede. La instalación final se hace en el iPhone.

---

## Parte 1 · Preparar los archivos (ordenador)

1. Descarga el archivo **`mi-agenda.zip`** en el ordenador.
2. Descomprímelo:
   - **Windows:** clic derecho sobre el zip → «Extraer todo…» → «Extraer».
   - **Mac:** doble clic sobre el zip.
3. Se crea una carpeta llamada **`mi-agenda`**. Ábrela. Dentro tienes que ver esto:
   `index.html`, `manifest.json`, `sw.js`, `GUIA.md`, `README.md` y las carpetas `css`, `js`, `icons` y `vendor`.

---

## Parte 2 · Crear tu cuenta de GitHub (gratis)

GitHub es una web donde se guarda código. Su servicio **GitHub Pages** publica páginas web gratis.

1. Entra en **https://github.com** y pulsa **Sign up** (Registrarse).
2. Escribe tu correo, una contraseña y un **nombre de usuario**.
   - El nombre de usuario formará parte de la dirección de tu app: `https://TU-USUARIO.github.io/mi-agenda/`
   - Usa algo corto, en minúsculas y sin espacios (por ejemplo `salvahuerta`).
3. Resuelve el captcha y escribe el código que te llega por correo.
4. Si te pregunta por un plan, elige el **gratuito (Free)**. Si te hace preguntas sobre tu uso, puedes saltarlas («Skip»).

---

## Parte 3 · Crear el repositorio (la "carpeta" de tu app en GitHub)

1. Arriba a la derecha, pulsa el botón **+** → **New repository**.
2. En **Repository name** escribe: `mi-agenda`
3. Marca **Public**. Con la cuenta gratuita, GitHub Pages solo funciona con repositorios públicos.
   - Tranquilo: **solo se publica el código de la app**. Tus gastos, eventos y hábitos se guardan en tu iPhone y nunca se suben a ningún sitio.
4. No marques nada más (ni README, ni .gitignore, ni licencia).
5. Pulsa **Create repository**.

---

## Parte 4 · Subir los archivos

1. En la página del repositorio recién creado verás un texto que dice
   «…or **uploading an existing file**». Pulsa ese enlace.
2. Abre en el ordenador la carpeta `mi-agenda` que descomprimiste.
3. **Selecciona todo lo que hay DENTRO de la carpeta** (Windows: `Ctrl + A`; Mac: `Cmd + A`) y **arrástralo** a la zona punteada de la web.
   - ⚠️ Arrastra el **contenido**, no la carpeta `mi-agenda` entera. El archivo `index.html` tiene que quedar «suelto», no dentro de otra carpeta.
4. Espera a que termine de cargar la lista de archivos (son unos 30).
5. Abajo, pulsa el botón verde **Commit changes**.
6. Comprueba que en la página principal del repositorio ves `index.html` directamente, junto a las carpetas `css`, `js`, `icons` y `vendor`.

---

## Parte 5 · Activar GitHub Pages

1. Dentro del repositorio, pulsa la pestaña **Settings** (⚙️, arriba).
2. En el menú de la izquierda, pulsa **Pages**.
3. En **Build and deployment** → **Source**, elige **Deploy from a branch**.
4. En **Branch**, elige **main** y, a su lado, la carpeta **/ (root)**. Pulsa **Save**.
5. Espera 1 o 2 minutos y recarga la página. Arriba aparecerá:
   **«Your site is live at `https://TU-USUARIO.github.io/mi-agenda/`»**.
   (Si tarda, en la pestaña **Actions** puedes ver el progreso; cuando salga un ✓ verde, ya está.)
6. Abre esa dirección en el ordenador para comprobar que la app carga.

---

## Parte 6 · Instalarla en el iPhone

1. En el iPhone abre **Safari**. Tiene que ser Safari, no Chrome ni otra app.
2. Escribe la dirección `https://TU-USUARIO.github.io/mi-agenda/` y espera a que cargue del todo.
   - En esta primera visita la app se guarda en el iPhone para funcionar sin conexión.
3. Toca el botón **Compartir** (el cuadrado con una flecha hacia arriba).
   - Si no lo ves, toca los **tres puntos (…)** de la barra de Safari y después **Compartir**.
4. Desliza hacia abajo y toca **«Añadir a pantalla de inicio»**.
   - Si aparece la opción **«Abrir como app web»**, déjala activada.
5. Comprueba que el nombre es «Mi Agenda» y toca **Añadir**.
6. Ya tienes el icono verde en tu pantalla de inicio. Ábrela **siempre desde ese icono**: se abre a pantalla completa, sin la barra de Safari.

---

## Parte 7 · Primeros pasos dentro de la app

1. **Ajustes → Borrar datos de ejemplo** cuando ya hayas visto cómo funciona todo.
2. **Finanzas → icono ☰** (arriba a la derecha): ajusta tus categorías y presupuestos.
3. **Finanzas → Fijos**: añade tus suscripciones, la cuota del gimnasio y tu nómina. Se apuntan solos cada mes.
4. **Calendario → +**: crea tus entrenos marcando los días que se repiten (L, M, J…).
5. **Hábitos → +**: crea tus hábitos. «No gastar en caprichos» puede marcarse solo según tus gastos.
6. **Ajustes → PIN al abrir**, si quieres protegerla.

### Pasar eventos al Calendario del iPhone
Abre un evento → **«📤 Añadir al Calendario del iPhone»** (o, en la vista Semana, **«Exportar semana»**).
- Elige **«Añadir al Calendario del iPhone»**. Se abre la vista del evento: toca **Añadir** o **Añadir todo**.
- Si no se abre el Calendario, repite y elige **«Compartir o guardar archivo» → Guardar en Archivos**. Luego abre la app **Archivos**, toca el archivo `.ics` y pulsa **Añadir todo**.
- El evento llega con su aviso (por ejemplo, 1 h antes de un partido). Puedes cambiar los avisos en **Ajustes → Tipos de evento y avisos**.

---

## ⚠️ Importante sobre tus datos

- **Todo se guarda solo en tu iPhone.** No hay servidor ni cuenta.
- **Si borras el icono de la pantalla de inicio, se borran los datos de la app.**
- Lo que hagas en Safari (sin instalar) **no** aparece en la app instalada: son espacios separados.
- **Haz copias de seguridad** de vez en cuando: **Ajustes → Exportar todos mis datos → Guardar en Archivos** (mejor en iCloud Drive). Para recuperarlas: **Ajustes → Importar copia**.
- Si cambias de iPhone: exporta la copia en el viejo, instala la app en el nuevo e impórtala.

---

## Cómo actualizar la app en el futuro

Si te paso una versión nueva:

1. En el repositorio de GitHub pulsa **Add file → Upload files** y arrastra los archivos nuevos (el **contenido** de la carpeta, igual que antes). GitHub sustituye los que tengan el mismo nombre. Pulsa **Commit changes**.
2. Espera 1 o 2 minutos.
3. En el iPhone, abre la app, ciérrala del todo (desliza hacia arriba desde el selector de apps) y vuelve a abrirla. La primera vez descarga la versión nueva y la segunda ya la muestra.

Tus datos no se pierden al actualizar.
