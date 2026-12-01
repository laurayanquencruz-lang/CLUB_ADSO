<?php
// ============================================================================
// API DE ACTIVIDADES E INSCRIPCIONES (gestionActividades.php)
// Admin: publica actividades (POST) y consulta quién se inscribió (GET ?inscritos=ID)
// Asociado: consulta actividades (GET) y se inscribe (POST accion=inscribirse)
// ============================================================================
session_start();

header("Content-Type: application/json; charset=UTF-8");

// --- PARTE 1: Lectura de JSON y validación de datos ---
function leerDatos()
{
    $contenido = file_get_contents("php://input");
    if ($contenido === "" || $contenido === false) {
        return $_POST;
    }

    $datos = json_decode($contenido, true);
    if (!is_array($datos) || json_last_error() !== JSON_ERROR_NONE) {
        http_response_code(400);
        throw new Exception("Error al decodificar JSON: " . json_last_error_msg());
    }
    return $datos;
}

function validarActividad($datos)
{
    $nombre = trim((string)($datos['nombreActividad'] ?? ''));
    $tipo = trim((string)($datos['tipoActividad'] ?? ''));
    $fecha = trim((string)($datos['fechaActividad'] ?? ''));
    $hora = trim((string)($datos['horaInicio'] ?? ''));
    $cupos = filter_var($datos['cupos'] ?? null, FILTER_VALIDATE_INT, ["options" => ["min_range" => 1]]);
    $responsable = trim((string)($datos['responsable'] ?? ''));
    $descripcion = trim((string)($datos['descripcion'] ?? ''));

    if ($nombre === "" || strlen($nombre) > 100) {
        http_response_code(400);
        throw new Exception("Ingrese un nombre de actividad válido (máximo 100 caracteres).");
    }
    if ($tipo === "" || strlen($tipo) > 50) {
        http_response_code(400);
        throw new Exception("Seleccione un tipo de actividad válido.");
    }
    $fechaObj = DateTime::createFromFormat('Y-m-d', $fecha);
    if (!$fechaObj || $fechaObj->format('Y-m-d') !== $fecha) {
        http_response_code(400);
        throw new Exception("Ingrese una fecha válida.");
    }
    if (!preg_match('/^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/', $hora)) {
        http_response_code(400);
        throw new Exception("Ingrese una hora de inicio válida.");
    }
    if ($cupos === false) {
        http_response_code(400);
        throw new Exception("Ingrese una cantidad de cupos válida (mínimo 1).");
    }
    if ($responsable === "" || strlen($responsable) > 100) {
        http_response_code(400);
        throw new Exception("Ingrese un responsable válido (máximo 100 caracteres).");
    }

    return [
        "nombreActividad" => $nombre,
        "tipoActividad"   => $tipo,
        "fechaActividad"  => $fecha,
        "horaInicio"      => $hora,
        "cupos"           => $cupos,
        "responsable"     => $responsable,
        "descripcion"     => $descripcion !== "" ? $descripcion : null
    ];
}

function validarId($id)
{
    $idActividad = filter_var($id, FILTER_VALIDATE_INT, ["options" => ["min_range" => 1]]);
    if ($idActividad === false) {
        http_response_code(400);
        throw new Exception("El identificador de la actividad no es válido.");
    }
    return $idActividad;
}

// --- PARTE 2: Control de sesión, permisos por rol y ejecución de operaciones ---
try {
    if (!isset($_SESSION["documento"], $_SESSION["rol"])) {
        http_response_code(401);
        throw new Exception("Inicia sesión para consultar las actividades.");
    }

    $metodo = $_SERVER["REQUEST_METHOD"];
    $esAdmin = strtolower($_SESSION["rol"]) === "admin";
    $documento = $_SESSION["documento"];

    require_once __DIR__ . "/Actividad.php";
    $actividad = new Actividad();

    switch ($metodo) {
        // GET: listar actividades o (si viene ?inscritos=ID) listar los inscritos de esa actividad
        case "GET":
            if (isset($_GET["inscritos"])) {
                if (!$esAdmin) {
                    http_response_code(403);
                    throw new Exception("Solo el administrador puede ver la lista de inscritos.");
                }
                $idActividad = validarId($_GET["inscritos"]);
                $resultado = [
                    "success"   => true,
                    "inscritos" => $actividad->obtenerInscritos($idActividad)
                ];
                http_response_code(200);
                break;
            }

            $resultado = [
                "success"     => true,
                "rol"         => $_SESSION["rol"],
                "actividades" => $actividad->obtenerActividades($documento)
            ];
            http_response_code(200);
            break;

        // POST: inscribirse (Asociado) o publicar una nueva actividad (Administrador)
        case "POST":
            $datosRaw = leerDatos();

            if (($datosRaw["accion"] ?? "") === "inscribirse") {
                if ($esAdmin) {
                    http_response_code(403);
                    throw new Exception("Solo los asociados pueden inscribirse a las actividades.");
                }
                $idActividad = validarId($datosRaw["idActividad"] ?? null);
                $nombreAct = $actividad->inscribirAsociado($idActividad, $documento);
                $resultado = [
                    "success" => true,
                    "mensaje" => "¡Te has inscrito exitosamente en \"{$nombreAct}\"!"
                ];
                http_response_code(201);
                break;
            }

            // Publicación de una nueva actividad (exclusivo de Administrador)
            if (!$esAdmin) {
                http_response_code(403);
                throw new Exception("Solo el administrador puede publicar actividades.");
            }

            $datos = validarActividad($datosRaw);
            $idCreado = $actividad->guardar($datos);
            $resultado = [
                "success"     => true,
                "idActividad" => (int)$idCreado,
                "mensaje"     => "Actividad publicada exitosamente."
            ];
            http_response_code(201);
            break;

        default:
            http_response_code(405);
            throw new Exception("En este módulo solo se permite publicar actividades e inscribirse.");
    }

    echo json_encode($resultado);
} catch (PDOException $e) {
    if ($e->getCode() == 23000) {
        http_response_code(409);
        echo json_encode(["success" => false, "mensaje" => "Ya estás inscrito en esta actividad."]);
    } else {
        http_response_code(500);
        echo json_encode(["success" => false, "mensaje" => "Error en la base de datos: " . $e->getMessage()]);
    }
} catch (Exception $e) {
    echo json_encode([
        "success" => false,
        "mensaje" => $e->getMessage()
    ]);
}
