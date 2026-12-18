# LYnKUP | Explora. Crece. Conecta.

Prototipo de plataforma para desarrollo académico y profesional. La página principal, Explora y Laboratorio funcionan como experiencias web locales. LYN incorpora una interfaz conversacional y una API Node modular; el modelo y la búsqueda web requieren una clave de OpenAI configurada en el servidor.

## Archivos principales

- `index.html`: página principal con accesos a Explora, Laboratorio y LYN.
- `exploracion.html`, `exploracion.css`, `exploracion.js`: experiencia de exploración vocacional.
- `laboratorio.html`, `laboratorio.css`, `laboratorio-datos.js`, `laboratorio.js`: seis categorías con desafíos prácticos.
- `lyn.html`, `lyn.css`, `lyn.js`: interfaz de conversación de LYN.
- `server/`: API, coordinador, módulos, validación, límites y adaptador de modelo/búsqueda.
- `test/`: pruebas del backend y sus protecciones.
- `.env.example`, `package.json`: plantilla segura de configuración y comandos. No se agregaron paquetes npm externos.

## Tecnologías y arquitectura

Sitio front-end sin framework, con HTML, CSS y JavaScript nativo. Backend Node.js 22.15 o superior, usando módulos integrados y API HTTP. El navegador conserva el contexto solo durante la conversación actual; el servidor no persiste mensajes. El coordinador utiliza un único modelo y seis instrucciones especializadas, y la búsqueda de oportunidades se delega a la herramienta web de Responses API con citas.

## Ejecutar LYnKUP localmente

1. Instala Node.js 22.15 o superior.
2. En esta carpeta, inicia la web con `node --env-file-if-exists=.env server/server.mjs`.
3. Abre `http://localhost:3000`. Mantén esa ventana de terminal abierta mientras uses LYN.

La página principal, Explora y Laboratorio no requieren API. Para conversar con LYN, sigue los pasos siguientes.

## Configurar LYN AI

1. Crea una API key en OpenAI Platform. No la envíes por este chat ni la agregues al código del navegador.
2. Copia `.env.example` a `.env` en la raíz de esta carpeta.
3. Escribe la clave en `OPENAI_API_KEY` y guarda el archivo. El valor predeterminado de `OPENAI_MODEL` es `gpt-6-luna` y se puede cambiar en `.env`.
4. Ejecuta exactamente `node --env-file-if-exists=.env server/server.mjs` desde la carpeta del proyecto y abre `http://localhost:3000/lyn.html`. Si Node no está activo, el chat muestra que no recibió respuesta HTTP; si la API key falta, el backend responde HTTP 503 con el motivo. Al iniciar también imprime una advertencia clara si falta la clave.

El modelo y las búsquedas se facturan según el uso y las tarifas vigentes. Verifica el modelo habilitado para tu cuenta y consulta los [precios oficiales de API](https://openai.com/api/pricing/). La integración está diseñada para que la clave permanezca del lado servidor, siguiendo las [recomendaciones de seguridad de OpenAI](https://developers.openai.com/api/docs/guides/production-best-practices).

## Pruebas

En la carpeta del proyecto ejecuta `node --test test/server.test.mjs`. Los tests cubren los módulos e instrucciones, validación y límite de mensajes, citas HTTPS, solicitud simulada al proveedor, servicio de páginas, ausencia de clave y rechazo de origen ajeno. La prueba del proveedor es mock: no utiliza una clave real ni confirma acceso al modelo, cobros o resultados de búsqueda en vivo.

## Publicación

### Render

Sube el contenido de esta carpeta a la raíz del repositorio. En Render crea un **Blueprint** desde el repositorio para usar `render.yaml`, o crea un **Web Service** con runtime Node, comando de compilación `npm install` y comando de inicio `npm start`. Configura `OPENAI_API_KEY` en las variables de entorno del servicio. Render proporciona `PORT` automáticamente. La URL pública del servicio abre la web y `/api/chat` en el mismo servidor.

El Blueprint propone el plan gratuito. Puedes elegir otro plan en Render. El servicio gratuito puede suspenderse por inactividad y tardar en responder al reactivarse. Consulta la [guía de servicios web de Render](https://render.com/docs/web-services) y la [referencia de Blueprints](https://render.com/docs/blueprint-spec).

Para ejecutar localmente con `.env`, usa `node --env-file-if-exists=.env server/server.mjs`. En Render las variables se configuran desde el panel. Nunca publiques `.env` ni una clave API; `.gitignore` excluye `.env`.

GitHub Pages sirve únicamente archivos estáticos y no ejecuta el backend de LYN.

## Alcance y pendientes

LYN no crea cuentas, no guarda conversaciones de forma permanente y no realiza seguimiento entre visitas. Los CV, perfiles y vacantes de empresa no están conectados a un backend. Las convocatorias deben verificarse en sus enlaces oficiales; la búsqueda actual usa la herramienta web del proveedor y muestra las citas recibidas. La conexión real de modelo y búsqueda queda pendiente de proporcionar una clave API y probarla en el hosting elegido. El rate limit inicial es en memoria por proceso; despliegues con varias instancias deben usar un limitador compartido.
