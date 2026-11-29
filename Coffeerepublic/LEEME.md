# Prototipo navegable

Primera versión visual y de interacción. No es el sistema de producción y no está publicada en Cofrep.com.

Abrir con un servidor HTTP desde la carpeta superior `cafeteria-app` y visitar `/Coffeerepublic/`. No requiere instalación de dependencias.

Incluye ruso y español, temas oscuro/claro, vaso completo, inicio, cursos de ejemplo con lección y prueba, recetario con búsqueda y tareas guardadas localmente.

La sección Empresa permite revisar las vistas de directora y propietario, con el mismo acceso visual: panel, equipo, fichas y resultados. Se cambia entre empleado → directora → propietario desde el botón superior «Revisar como». Es una simulación de roles, no un control de permisos.

Mensajes: hilos separados por empleado de ejemplo; siete tipos; autoría de directora/propietario; respuesta de Анна desde la vista de empleado; confirmación explícita de recepción; lectura por rol de ejemplo; filtro por tipo; borradores conservados al cambiar idioma o tema. Se guardan únicamente en este navegador bajo `cofrep-company-v1`, no se envían a personas reales ni se sincronizan entre equipos. El idioma del mensaje escrito por alguien no se traduce automáticamente.

Evaluaciones, manual, avisos y configuración tienen pantallas de estructura con estado pendiente; aún no tienen formularios de gestión. Tampoco hay editor de cursos real, carga de adjuntos ni cuentas. Las pruebas se corrigen en el navegador exclusivamente para demostrar el recorrido.

Comprobación de la ampliación: `node company-check.cjs` desde la carpeta superior, usando el Playwright local indicado en el script. Verifica recorridos de roles, perfiles, mensajes, borradores, persistencia, confirmaciones, respuestas, texto seguro, filtros, idiomas, temas y ancho móvil de 360 px. Las capturas de pruebas pueden incluir contenido artificial usado para verificar tratamiento seguro de texto.

Siguiente etapa: arquitectura de producción, autenticación y autorización en servidor, base de datos compartida, editor de contenidos y demás módulos del alcance maestro. Los procedimientos y recetas deben validarse con la cafetería. El prototipo no incluye service worker ni instalación PWA; eso se implementará al preparar el despliegue.

## Carga sencilla de materiales

En Empresa → Contenidos hay cinco botones: Subir reglas, cursos, recetas, procedimientos y videos. El flujo es elegir un archivo, revisar título/contenido/categoría y guardar un borrador. Se puede arrastrar un archivo. Límite local de 20 MB por archivo.

Lectura implementada: texto y Word `.docx` (párrafos y texto de tablas, con límites de tamaño). No conserva el formato ni interpreta semánticamente las cantidades. Los demás formatos admitidos se conservan como original con aviso de que no se interpretan automáticamente. No hay OCR, extracción de PDF, conversión de `.doc`, transcripción de video ni generación de cursos con IA.

Original y texto revisado se guardan en IndexedDB `cofrep-materials-v1` únicamente en este navegador. Los borradores pueden abrirse y el original descargarse; todavía no hay publicación, asignación ni edición posterior guardada del material. No enviar documentos sensibles a esta demostración ni tratarla como repositorio definitivo del negocio.

`node materials-check.cjs` comprueba lectura de Word comprimido con párrafos/tablas, edición antes de guardar, conservación al cambiar idioma/tema, persistencia, descarga del original, aviso de PDF sin extracción, rechazo de extensión no admitida y móvil a 360 px.
