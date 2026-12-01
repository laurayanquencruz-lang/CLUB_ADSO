// ============================================================================
// CONTROLADOR DE ACTIVIDADES (Actividades.js)
// Admin: solo publica actividades y consulta quién se ha inscrito en cada una
// Asociado: visualiza actividades publicadas y pulsa "Inscribirse"
// ============================================================================
document.addEventListener("DOMContentLoaded", () => {
    // --- PARTE 1: Referencias al DOM y validación de sesión/rol ---
    const formularioActividad = document.getElementById("formActividad");
    const botonGuardar = document.getElementById("btnGuardarActividad");
    const botonRecargar = document.getElementById("btnRecargarActividades");
    const contenedorForm = document.getElementById("contenedorFormActividad");
    const mensajeActividad = document.getElementById("mensajeActividad");
    const alertaInscripcion = document.getElementById("alertaInscripcion");
    const tablaActividades = document.getElementById("tablaActividades");
    const colAcciones = document.getElementById("colAccionesActividades");
    const tituloModalInscritos = document.getElementById("tituloModalInscritos");
    const tablaListaInscritos = document.getElementById("tablaListaInscritos");
    const modalInscritosEl = document.getElementById("modalInscritos");
    const modalInscritos = modalInscritosEl && typeof bootstrap !== "undefined"
        ? new bootstrap.Modal(modalInscritosEl)
        : null;

    let esAdministrador = (localStorage.getItem("rol") || "").toLowerCase() === "admin";

    if (localStorage.getItem("logueado") !== "true") {
        window.location.replace("login.html");
        return;
    }

    // Adapta la interfaz según rol: Asociado oculta el formulario y ve columna "Inscripción"
    function aplicarPermisosRol() {
        const contTabla = document.getElementById("contenedorTablaActividad");
        if (!esAdministrador) {
            if (contenedorForm) contenedorForm.classList.add("d-none");
            if (contTabla) contTabla.classList.replace("col-lg-8", "col-lg-12");
            if (colAcciones) colAcciones.textContent = "Inscripción";
        } else {
            if (colAcciones) colAcciones.textContent = "Inscritos";
        }
    }

    aplicarPermisosRol();

    // --- PARTE 2: Mensajes y comunicación con el backend PHP ---
    function mostrarMensajeForm(texto, tipo) {
        if (!mensajeActividad) return;
        const iconos = {
            success: "fa-check-circle",
            danger: "fa-times-circle",
            warning: "fa-exclamation-triangle",
            info: "fa-spinner fa-spin"
        };
        const icono = iconos[tipo] || "fa-info-circle";
        mensajeActividad.className = `alert alert-${tipo} mb-0 fw-semibold`;
        mensajeActividad.innerHTML = `<i class="fas ${icono} me-2"></i>${texto}`;
    }

    function mostrarAlertaTabla(texto, tipo) {
        if (!alertaInscripcion) return;
        alertaInscripcion.className = `alert alert-${tipo} m-3 mb-0 fw-semibold`;
        alertaInscripcion.textContent = texto;
    }

    async function solicitarApi(metodo, datos = null, query = "") {
        const opciones = {
            method: metodo,
            credentials: "same-origin",
            headers: { "Content-Type": "application/json" }
        };
        if (datos !== null) {
            opciones.body = JSON.stringify(datos);
        }

        const respuesta = await fetch(`../Modelo/gestionActividades.php${query}`, opciones);
        const texto = await respuesta.text();
        let resultado;
        try {
            resultado = JSON.parse(texto);
        } catch {
            throw new Error(`Respuesta inválida del servidor (HTTP ${respuesta.status}).`);
        }

        if (respuesta.status === 401) {
            mostrarAlertaTabla(resultado.mensaje || "Tu sesión expiró. Redirigiendo al login...", "danger");
            setTimeout(() => {
                localStorage.clear();
                window.location.replace("login.html");
            }, 1500);
            throw new Error("Sesión expirada.");
        }

        if (!respuesta.ok || !resultado.success) {
            throw new Error(resultado.mensaje || `Error en la solicitud (HTTP ${respuesta.status}).`);
        }

        return resultado;
    }

    function crearCelda(texto, clase = "") {
        const td = document.createElement("td");
        if (clase) td.className = clase;
        td.textContent = texto ?? "-";
        return td;
    }

    // --- PARTE 3: Cargar y dibujar la tabla de actividades ---
    async function cargarActividades() {
        if (!tablaActividades) return;
        try {
            const resultado = await solicitarApi("GET");
            esAdministrador = (resultado.rol || "").toLowerCase() === "admin";
            aplicarPermisosRol();
            const lista = resultado.actividades || [];

            tablaActividades.replaceChildren();

            if (lista.length === 0) {
                tablaActividades.innerHTML = '<tr><td colspan="8" class="text-center py-4 text-muted">No hay actividades publicadas todavía.</td></tr>';
                return;
            }

            lista.forEach((act) => {
                const fila = document.createElement("tr");
                const horaCorta = act.HoraInicio ? String(act.HoraInicio).slice(0, 5) : "-";
                const inscritos = Number(act.totalInscritos || 0);
                const cuposMax = Number(act.Cupos || 0);
                const yaInscrito = Number(act.yaInscrito || 0) > 0;
                const sinCupos = cuposMax > 0 && inscritos >= cuposMax;

                fila.append(
                    crearCelda(act.NombreActividad, "fw-semibold"),
                    crearCelda(act.TipoActividad || "-"),
                    crearCelda(act.FechaEvento || "-", "text-nowrap"),
                    crearCelda(horaCorta, "text-nowrap"),
                    crearCelda(`${inscritos} / ${cuposMax}`, "text-nowrap fw-semibold"),
                    crearCelda(act.Responsable || "-"),
                    crearCelda(act.Descripcion || "-")
                );

                const tdAccion = document.createElement("td");
                tdAccion.className = "text-center text-nowrap";

                if (esAdministrador) {
                    // En Administrador: únicamente ver quién se ha inscrito en cada actividad
                    const btnVer = document.createElement("button");
                    btnVer.type = "button";
                    btnVer.className = "btn btn-sm btn-outline-dark fw-semibold";
                    btnVer.innerHTML = `<i class="bi bi-people-fill me-1"></i> Ver inscritos (${inscritos})`;
                    btnVer.addEventListener("click", () => verInscritos(act));
                    tdAccion.append(btnVer);
                } else {
                    // En Asociado: botón Inscribirse (o estado Inscrito / Sin cupos)
                    if (yaInscrito) {
                        const badgeOk = document.createElement("span");
                        badgeOk.className = "badge rounded-pill bg-success px-3 py-2";
                        badgeOk.innerHTML = '<i class="bi bi-check-circle-fill me-1"></i> Inscrito';
                        tdAccion.append(badgeOk);
                    } else if (sinCupos) {
                        const badgeLleno = document.createElement("span");
                        badgeLleno.className = "badge rounded-pill bg-secondary px-3 py-2";
                        badgeLleno.textContent = "Sin cupos";
                        tdAccion.append(badgeLleno);
                    } else {
                        const btnInscribirse = document.createElement("button");
                        btnInscribirse.type = "button";
                        btnInscribirse.className = "btn btn-sm btn-success fw-semibold";
                        btnInscribirse.innerHTML = '<i class="bi bi-person-plus-fill me-1"></i> Inscribirse';
                        btnInscribirse.addEventListener("click", () => inscribirseActividad(act, btnInscribirse));
                        tdAccion.append(btnInscribirse);
                    }
                }

                fila.append(tdAccion);
                tablaActividades.append(fila);
            });
        } catch (error) {
            console.error("Error al cargar actividades:", error);
            tablaActividades.innerHTML = `<tr><td colspan="8" class="text-center py-4 text-danger">${error.message}</td></tr>`;
        }
    }

    // --- PARTE 4: Inscripción del Asociado y consulta de inscritos del Administrador ---
    async function inscribirseActividad(act, boton) {
        if (!confirm(`¿Deseas inscribirte en la actividad "${act.NombreActividad}"?`)) return;

        boton.disabled = true;
        try {
            const resultado = await solicitarApi("POST", {
                accion: "inscribirse",
                idActividad: Number(act.idActividad)
            });
            mostrarAlertaTabla(resultado.mensaje || "¡Inscripción exitosa!", "success");
            await cargarActividades();
        } catch (error) {
            mostrarAlertaTabla(error.message || "No se pudo completar la inscripción.", "danger");
            boton.disabled = false;
        }
    }

    async function verInscritos(act) {
        if (!modalInscritos || !tablaListaInscritos) return;
        tituloModalInscritos.innerHTML = `<i class="bi bi-people-fill me-2"></i> Inscritos en: ${act.NombreActividad}`;
        tablaListaInscritos.innerHTML = '<tr><td colspan="6" class="text-center py-4 text-muted">Cargando inscritos...</td></tr>';
        modalInscritos.show();

        try {
            const resultado = await solicitarApi("GET", null, `?inscritos=${encodeURIComponent(act.idActividad)}`);
            const inscritos = resultado.inscritos || [];
            tablaListaInscritos.replaceChildren();

            if (inscritos.length === 0) {
                tablaListaInscritos.innerHTML = '<tr><td colspan="6" class="text-center py-4 text-muted">Aún no hay asociados inscritos en esta actividad.</td></tr>';
                return;
            }

            inscritos.forEach((persona, idx) => {
                const fila = document.createElement("tr");
                const nombreCompleto = `${persona.Nombre || ""} ${persona.Apellido || ""}`.trim();
                fila.append(
                    crearCelda(`#${idx + 1}`, "fw-bold"),
                    crearCelda(persona.Documento || "-"),
                    crearCelda(nombreCompleto || "-"),
                    crearCelda(persona.Email || "-"),
                    crearCelda(persona.Telefono || "-"),
                    crearCelda(persona.FechaInscripcion || "-", "text-nowrap")
                );
                tablaListaInscritos.append(fila);
            });
        } catch (error) {
            tablaListaInscritos.innerHTML = `<tr><td colspan="6" class="text-center py-4 text-danger">${error.message}</td></tr>`;
        }
    }

    // --- PARTE 5: Publicar una nueva actividad (solo Administrador) ---
    if (botonRecargar) {
        botonRecargar.addEventListener("click", cargarActividades);
    }

    if (formularioActividad) {
        formularioActividad.addEventListener("submit", async (evento) => {
            evento.preventDefault();
            if (!esAdministrador) return;

            if (!formularioActividad.checkValidity()) {
                formularioActividad.classList.add("was-validated");
                mostrarMensajeForm("Por favor completa todos los campos obligatorios.", "warning");
                return;
            }

            const datos = {
                nombreActividad: document.getElementById("nombreActividad").value.trim(),
                tipoActividad: document.getElementById("tipoActividad").value,
                fechaActividad: document.getElementById("fechaActividad").value,
                horaInicio: document.getElementById("horaInicio").value,
                cupos: Number(document.getElementById("cupos").value),
                responsable: document.getElementById("responsable").value.trim(),
                descripcion: document.getElementById("descripcion").value.trim()
            };

            botonGuardar.disabled = true;
            mostrarMensajeForm("Publicando actividad...", "info");

            try {
                const resultado = await solicitarApi("POST", datos);
                formularioActividad.reset();
                formularioActividad.classList.remove("was-validated");
                mostrarMensajeForm(resultado.mensaje || "Actividad publicada exitosamente.", "success");
                await cargarActividades();
            } catch (error) {
                console.error("Error al publicar actividad:", error);
                mostrarMensajeForm(error.message || "Ocurrió un error al publicar la actividad.", "danger");
            } finally {
                botonGuardar.disabled = false;
            }
        });
    }

    cargarActividades();
});
