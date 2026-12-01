<?php
// ============================================================================
// MODELO ACTIVIDAD (Actividad.php)
// Consultas SQL de actividades y de inscripciones (tabla "actividades_asociado")
// ============================================================================
require_once __DIR__ . '/../Config/conexion.php';

class Actividad
{
    // --- PARTE 1: Conexión PDO a la base de datos ---
    private $conexion;

    public function __construct()
    {
        $conexion = new Conexion();
        $this->conexion = $conexion->conectar();
    }

    // --- PARTE 2: Consultas de lectura (actividades con conteo de inscritos y lista de inscritos) ---
    public function obtenerActividades($documentoUsuario = null)
    {
        $sql = "SELECT a.*,
                       (SELECT COUNT(*) FROM actividades_asociado aa WHERE aa.idActividades = a.idActividad) AS totalInscritos,
                       (SELECT COUNT(*)
                        FROM actividades_asociado aa2
                        INNER JOIN asociados aso ON aa2.idAsociado = aso.idAsociado
                        WHERE aa2.idActividades = a.idActividad AND aso.Documento = :documento) AS yaInscrito
                FROM actividades a
                ORDER BY a.FechaEvento ASC, a.HoraInicio ASC";
        $consulta = $this->conexion->prepare($sql);
        $consulta->execute([':documento' => $documentoUsuario ?? '']);
        return $consulta->fetchAll();
    }

    // Devuelve la lista de asociados inscritos en una actividad específica (para el Administrador)
    public function obtenerInscritos($idActividad)
    {
        $sql = "SELECT a.Documento, a.Nombre, a.Apellido, a.Email, a.Telefono, aa.FechaInscripcion
                FROM actividades_asociado aa
                INNER JOIN asociados a ON aa.idAsociado = a.idAsociado
                WHERE aa.idActividades = :idActividad
                ORDER BY aa.FechaInscripcion ASC";
        $consulta = $this->conexion->prepare($sql);
        $consulta->execute([':idActividad' => $idActividad]);
        return $consulta->fetchAll();
    }

    // --- PARTE 3: Escritura (publicar actividad e inscribir asociado) ---
    public function guardar($datos)
    {
        $sql = "INSERT INTO actividades
                (NombreActividad, TipoActividad, FechaEvento, HoraInicio, Cupos, Responsable, Descripcion)
                VALUES
                (:NombreActividad, :TipoActividad, :FechaEvento, :HoraInicio, :Cupos, :Responsable, :Descripcion)";

        $consulta = $this->conexion->prepare($sql);
        $consulta->execute([
            ":NombreActividad" => $datos['nombreActividad'],
            ":TipoActividad"   => $datos['tipoActividad'],
            ":FechaEvento"     => $datos['fechaActividad'],
            ":HoraInicio"      => $datos['horaInicio'],
            ":Cupos"           => $datos['cupos'],
            ":Responsable"     => $datos['responsable'],
            ":Descripcion"     => $datos['descripcion']
        ]);

        return $this->conexion->lastInsertId();
    }

    // Inscribe a un asociado (por su Documento) en una actividad validando cupos y duplicados
    public function inscribirAsociado($idActividad, $documento)
    {
        // Busca el idAsociado del usuario autenticado
        $stmtAsoc = $this->conexion->prepare("SELECT idAsociado FROM asociados WHERE Documento = :doc LIMIT 1");
        $stmtAsoc->execute([':doc' => $documento]);
        $idAsociado = $stmtAsoc->fetchColumn();

        if (!$idAsociado) {
            throw new Exception("No se encontró tu cuenta de asociado.");
        }

        // Verifica que la actividad exista y consulta sus cupos máximos
        $stmtAct = $this->conexion->prepare("SELECT NombreActividad, Cupos FROM actividades WHERE idActividad = :id LIMIT 1");
        $stmtAct->execute([':id' => $idActividad]);
        $act = $stmtAct->fetch();

        if (!$act) {
            throw new Exception("La actividad seleccionada no existe.");
        }

        // Verifica si el asociado ya está inscrito en esta actividad
        $stmtDup = $this->conexion->prepare("SELECT 1 FROM actividades_asociado WHERE idAsociado = :asoc AND idActividades = :act LIMIT 1");
        $stmtDup->execute([':asoc' => $idAsociado, ':act' => $idActividad]);
        if ($stmtDup->fetchColumn()) {
            throw new Exception("Ya estás inscrito en esta actividad.");
        }

        // Verifica que todavía haya cupos disponibles
        $stmtCont = $this->conexion->prepare("SELECT COUNT(*) FROM actividades_asociado WHERE idActividades = :act");
        $stmtCont->execute([':act' => $idActividad]);
        $inscritosActuales = (int)$stmtCont->fetchColumn();
        $cuposMax = (int)($act['Cupos'] ?? 0);

        if ($cuposMax > 0 && $inscritosActuales >= $cuposMax) {
            throw new Exception("Lo sentimos, ya no hay cupos disponibles para esta actividad.");
        }

        // Registra la inscripción en actividades_asociado
        $stmtIns = $this->conexion->prepare("INSERT INTO actividades_asociado (idAsociado, idActividades) VALUES (:asoc, :act)");
        $stmtIns->execute([
            ':asoc' => $idAsociado,
            ':act'  => $idActividad
        ]);

        return $act['NombreActividad'];
    }
}
